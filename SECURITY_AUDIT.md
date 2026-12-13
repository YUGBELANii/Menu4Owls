# Security Audit (Migration Stabilization)

**Scope:** Next.js migration on `migration/nextjs-app-router` (code inspection) + known live DB observations from prior audit notes.  
**No production DB changes applied. No secrets exposed.**

## Findings

### HIGH — Checkout pricing used unsafe RPC-total assumption (FIXED in migration)
- **Affected:** `app/api/create-order/route.ts` (previous migration version)
- **Issue:** RPC `create_order_with_token` returns only `order_id/token/status` (not subtotal/discount/total). Migration computed total from missing `result.total` and a fragile `-20 + deliveryFee` adjustment; on idempotent retry this could corrupt takeout totals.
- **Impact:** Wrong persisted total / customer confusion on retries.
- **Fix:** Ported main fix pattern: read persisted `subtotal/discount` from `orders`, compute `total = max(0, subtotal - discount + deliveryFee)`, patch idempotently, use verified total for push/response. No browser-trusted total.
- **Status:** Fixed in code (commit `a6d0483`). Needs live integration test.

### HIGH — Public admin-content endpoints depended on service-role env (FIXED)
- **Affected:** `app/api/admin-content/route.ts`, `lib/supabase/admin.ts`
- **Issue:** Handler instantiated service-role client for all GETs (including public store-status/banners), causing 500 when service role env missing and unnecessarily coupling public reads to privileged credentials.
- **Impact:** Storefront outage (500s); over-broad credential requirement.
- **Fix:** Public GETs (`store-status`, `type=banners`) use anon/public server client under existing RLS/RPC grants. Privileged reads/mutations still require admin auth + service role.
- **Status:** Fixed.

### HIGH — Cart persistence wipe on hydration (FIXED)
- **Affected:** `components/storefront/Storefront.tsx`, `app/cart/page.tsx`
- **Issue:** Save effect wrote initial empty cart before hydration completed; Strict Mode/remount could erase persisted cart.
- **Impact:** Customers lose cart when navigating to `/cart`.
- **Fix:** Shared `lib/use-cart.ts` with hydration guard; persist only after load.
- **Status:** Fixed.

### MEDIUM — Categories table assumed but absent in live schema (FIXED for storefront)
- **Affected:** storefront/admin product loading
- **Issue:** Queried non-existent `public.categories` (PGRST205).
- **Impact:** 404 console/network error; brittle category UX.
- **Fix:** Derive categories from `products.category` (matches live schema). Admin category table CRUD will error clearly if table absent.
- **Status:** Fixed for runtime; schema decision documented.

### MEDIUM — VyapiOne theme rejected by migration API (FIXED)
- **Affected:** `app/api/admin-content/route.ts`, admin promotions UI, types
- **Issue:** API allowed only gold/blood/dark while live DB/banner uses `vyapione`.
- **Impact:** Could break editing/rendering VyapiOne banner.
- **Fix:** Allow `vyapione` consistently.
- **Status:** Fixed.

### MEDIUM — No server-side rate limiting on checkout (OPEN)
- **Affected:** `app/api/create-order/route.ts`
- **Issue:** Unauthenticated endpoint can be spammed (idempotency exists per request_id but new UUIDs create new orders).
- **Impact:** Order spam / abuse.
- **Recommendation:** Add platform/WAF rate limit; consider server-side throttle keyed by IP+time window; keep idempotency.
- **Status:** Open (no DB change required for WAF option).

### MEDIUM — Admin allowlist duplication (KNOWN / OPEN)
- **Affected:** env `ADMIN_NOTIFICATION_EMAILS`, DB RPC `create_manual_order_with_token` hardcoded allowlist (per prior investigation)
- **Issue:** Two sources of truth for admin identity.
- **Impact:** Drift/unauthorized retention risk.
- **Recommendation:** Unify via server-side admin API using env allowlist + service role; or versioned DB config. Requires careful migration.
- **Status:** Open; not changed.

### MEDIUM — Live DB tables with RLS disabled: `offers`, `offer_rewards` (NOT CHANGED)
- **Affected:** Supabase public schema (reported by audit)
- **Evidence in code:** No references found in `app/`, `components/`, `lib/`, or `legacy/api/` (code search).
- **Impact:** Unknown until grants/policies inspected; if anon/authenticated have table grants, data exposure/modification possible.
- **Recommendation (do not apply automatically):** inspect `grants` for anon/authenticated; if unused, revoke public grants; if used, enable RLS and add minimal policies matching intended access. Confirm with live SQL first.
- **Status:** BLOCKED on live DB grant/policy inspection (no service-role DB access in this env).

### LOW — Public Supabase anon key/URL fallback in code (ACCEPTED RISK)
- **Affected:** `lib/config.ts`, server env fallback
- **Issue:** Public anon key is embedded (already public in legacy). 
- **Impact:** Low (anon key is designed to be public; RLS must protect data).
- **Recommendation:** Prefer env vars in deployments; keep fallback only if needed for compatibility.
- **Status:** Accepted/unchanged.

### LOW — Product image uploads are client-direct to Supabase Storage (MITIGATED)
- **Affected:** admin products page / Supabase Storage
- **Issue:** No app API upload endpoint; direct storage writes rely on bucket policies.
- **Fix:** Product image feature flag disables app upload UI/logic by default.
- **Recommendation:** Review `menu-images` bucket insert/update/delete policies; restrict to authorized admin users if not already.
- **Status:** Mitigated by flag; policy review blocked without DB console access.

## No secrets / no RLS weakening
- No service-role key added to browser code.
- No RLS disabled.
- No DB policies applied.

## Hardening pass (migration/nextjs-app-router, code-level)

### HIGH — Admin push subscription endpoint allowed any authenticated user (FIXED)
- **Affected:** `app/api/push-subscribe/route.ts`, `lib/server/admin-auth.ts`
- **Issue:** Endpoint verified a valid Supabase session but did not verify admin allowlist before upserting into `admin_push_subscriptions`.
- **Impact:** Any authenticated non-admin could register a device to receive admin order notifications.
- **Fix:** Require server-side admin authorization (`getAdminUser()` / allowlist + confirmed email + token verification). No service-role write before auth. Payload validation tightened.
- **Status:** Fixed in code. Live auth/integration test blocked.

### HIGH — Customer push unsubscribe allowed endpoint-only deletion (FIXED)
- **Affected:** `app/api/push-unsubscribe/route.ts`
- **Issue:** Any caller could deactivate any customer `push_subscriptions` row by supplying only an endpoint.
- **Impact:** Unauthorized subscription removal / denial of notifications.
- **Fix:** Require endpoint + matching `p256dh` + `auth` keys; only deactivate matching row. Invalid payload => 400; no match => 404.
- **Status:** Fixed in code.

### MEDIUM — Customer push registration payload validation too loose (HARDENED)
- **Affected:** `app/api/push-register/route.ts`
- **Fix:** Strict subscription payload validation (HTTPS endpoint, bounded key lengths). Public endpoint remains available (no admin auth) to avoid blocking legitimate customer subscriptions.

### HIGH — Manual takeout order creation was non-atomic (FIXED with migration dependency)
- **Affected:** `app/admin/orders/page.tsx`, `supabase/migrations/20261111000200_manual_orders.sql` (historical reference)
- **Issue:** Client created manual order via RPC (hardcoded delivery fee/total) then patched fulfillment to takeout in a second request; failure left wrong fulfillment/fee/total persisted.
- **Fix:** Added additive RPC migration `supabase/migrations/20261212000200_manual_order_atomic_fulfillment.sql` (`create_manual_order_with_token_v2`) that accepts `p_fulfillment_type` and computes/persists delivery fee + total atomically. Admin UI now calls v2 once.
- **Status:** Code + migration file ready. **Migration NOT applied.** Live DB still has only old RPC unless v2 is applied.

### HIGH — Admin fulfillment pricing ignored discount (FIXED)
- **Affected:** `app/api/admin-content/route.ts`
- **Issue:** Fulfillment update computed `subtotal + deliveryFee`, ignoring persisted `discount` and using weak validation.
- **Fix:** Shared server-side pricing rule (`lib/order-pricing.ts`): `Math.max(0, subtotal - discount + deliveryFee)` with persisted-value validation. Delivery ₹20, takeout ₹0.
- **Status:** Fixed in code.

### HIGH — Banner theme app/DB mismatch for `vyapione` (MIGRATION PROPOSED)
- **Affected:** `supabase/migrations/20261119000100_banner_scheduling_and_order_status.sql` (historical), app/API already accept `vyapione`
- **Issue:** DB constraint allows only `gold/blood/dark`; app allows `vyapione`.
- **Fix:** Added additive migration `supabase/migrations/20261212000100_banner_theme_vyapione.sql` to allow `gold,blood,dark,vyapione`.
- **Status:** Migration file created, **NOT applied**. Live DB constraint unverified.

### MEDIUM — Admin category management queried missing `public.categories` table (FIXED)
- **Affected:** `app/admin/products/page.tsx`
- **Issue:** Page still read/insert/delete `public.categories` (table missing in live schema).
- **Fix:** Derive categories from `products.category` only; no categories-table CRUD. UI adds suggestions; real category assignment happens via product category field.
- **Status:** Fixed in code.

### MEDIUM — Checkout rate limiting absent (PARTIALLY MITIGATED)
- **Affected:** `app/api/create-order/route.ts`, `lib/server/rate-limit.ts`
- **Fix:** Best-effort per-instance in-memory IP throttle (20 requests / 5 min) returning 429 + `Retry-After`.
- **Limitation:** **Not distributed/global** across serverless instances/cold starts. For production-grade protection configure Vercel WAF/Edge rate limiting or a shared store (Upstash Redis/Vercel KV) with credentials.
- **Status:** Partial mitigation in code; distributed limiter not configured.

### Remaining / blocked
- Live Supabase integration tests (real auth, RPC v2, banner constraint, RLS/grants, push tables) blocked by missing credentials/live access.
- `offers`/`offer_rewards` RLS/grants still unverified (no code refs).
- Admin allowlist duplication (env vs DB manual-order RPC) remains.

## Final security pass (read-only audit + code hardening)

### HIGH — Admin dashboard/finance direct browser Supabase reads (FIXED in app)
- **Affected:** `app/admin/page.tsx`, `app/admin/finance/page.tsx`
- **Issue:** Dashboard and finance pages read `orders`/metrics directly via browser Supabase client, relying on live RLS (not demonstrable in repo).
- **Fix:** Added protected server endpoints in `app/api/admin-content/route.ts` (`GET type=dashboard-metrics`, `GET type=finance-report`) using shared `isAdminRequest()` and service-role reads only after auth. Pages now call these endpoints with bearer token.
- **Status:** Fixed in code. Live RLS still unverified.

### HIGH — Product image upload was browser-direct to Storage (FIXED in app)
- **Affected:** `app/admin/products/page.tsx`
- **Issue:** Browser uploaded directly to `menu-images` bucket; depended on Storage policies not present in repo.
- **Fix:** Added protected `POST /api/admin-upload` (`app/api/admin-upload/route.ts`) requiring shared admin auth, validating MIME/size, uploading via service role, returning public URL. Admin UI now uploads through API.
- **Status:** Fixed in app. Live bucket/policy config still unverified.

### MEDIUM — Storage/orders/products RLS policies not demonstrable in repo (MIGRATIONS PROPOSED)
- **Repo evidence:** no storage policy migrations; no orders/products RLS policy migrations (`manual_orders` comment references existing policies not in repo).
- **Prepared (NOT applied):** `supabase/migrations/20261212000300_storage_menu_images_admin_policies.sql` (admin-only storage writes, public read), `supabase/migrations/20261212000400_rls_orders_products_admin_hardening.sql` (public product read; admin-only product writes; admin-only order select/update; no anon order insert). Both require live review.

### Remaining live dependencies
- Live Supabase RLS/grants for orders/products/customer_notification_preferences/push_subscriptions/storage objects.
- Live bucket visibility/config for `menu-images`.
- Apply/review proposed migrations before relying on DB-level enforcement.
