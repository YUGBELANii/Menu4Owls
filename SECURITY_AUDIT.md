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
