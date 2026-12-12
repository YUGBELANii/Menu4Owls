# Migration Checklist (Owl'z Corner -> Next.js)

## Status legend
- [x] completed
- [~] partial / needs external verification
- [ ] not done

## Discovery / safety
- [x] Inspected repo structure, pages, APIs, Supabase usage, migrations, tests
- [x] Reviewed git history/branch/status and preserved pending work (kept `CREATE_ORDER_INVESTIGATION.md` untracked)
- [x] Confirmed working branch: `migration/nextjs-app-router` (no main merge, no force push)

## Foundation
- [x] Scaffolded Next.js (App Router) + React + TypeScript
- [x] Added Tailwind CSS + PostCSS config
- [x] Added ESLint config (`next/core-web-vitals`, `next/typescript`)
- [x] Preserved env var names; added `.env.example` (no secrets)
- [x] Moved legacy static site into `legacy/` for reference (no functionality deleted)

## Storefront migration
- [x] Home/menu page (`/`) with product listing
- [x] Category filter
- [x] Search filter
- [x] Product availability/stock-out display
- [x] Cart management (add/increment/decrement/remove)
- [x] Persistent cart (localStorage) across navigation/refresh
- [x] Dedicated cart page (`/cart`) with full checkout experience
- [x] Delivery/takeout selection
- [x] Subtotal/delivery fee/total calculations
- [x] Policy acceptance checkbox (links to policy)
- [x] Store status display (authoritative API/DB status)
- [x] WhatsApp handoff with order token
- [x] Admin-managed banner display (themes incl. VyapiOne/blood)
- [x] Contact page (`/contact`)
- [x] Refund & order policy page (`/refund-policy`)
- [x] Dark-only UI (no light mode/toggle)

## Checkout / backend
- [x] Next.js Route Handler for `POST /api/create-order`
- [x] Server-side Zod validation
- [x] Store-status gate via existing `get_store_status()` RPC
- [x] Order creation via existing `create_order_with_token` RPC
- [x] Idempotency via `request_id` preserved
- [x] Fulfillment patch persisted server-side with retry-safe behavior
- [x] Trusted total returned to client (uses RPC total; fallback read)
- [x] No service-role key exposure to browser
- [x] Best-effort new-order push preserved

## Admin migration
- [x] Admin login/session (Supabase Auth, client-side session)
- [x] Orders page: list, filter, status update, fulfillment change
- [x] Manual order creation via existing `create_manual_order_with_token` RPC
- [x] Products CRUD (create/edit/delete)
- [x] Product image upload to Supabase Storage (`menu-images` bucket)
- [x] Product availability toggle
- [x] Category management
- [x] Promotions/banners admin (create/edit/delete, visibility, schedule, themes)
- [x] Store status/settings admin (schedule/override/messages)
- [x] Notifications admin (summary, templates, settings, manual campaign send, admin device subscribe)
- [x] Finance report (date range, completed revenue, source grouping)

## API routes migrated
- [x] `/api/create-order`
- [x] `/api/admin-content` (GET/POST/PATCH/DELETE)
- [x] `/api/push-public-key`
- [x] `/api/push-register`
- [x] `/api/push-unsubscribe`
- [x] `/api/push-subscribe`
- [x] `/api/customer-notification-preference` (GET/POST)
- [x] `/api/notifications-admin`

## Quality / verification
- [x] `npm run build` passes
- [x] `npm run lint` passes (warnings only)
- [x] `npx tsc --noEmit` passes
- [x] `npm run test:checkout-regression` passes (updated to migrated paths)
- [~] Legacy CJS tests (`admin-content-security`, `checkout-sequence`, `customer-notification-preference-api`) updated for moved legacy paths; they still fail in this environment but also fail on original `main` (11 pass / 15 fail observed on HEAD snapshot). Failures appear pre-existing and not caused by migration.
- [~] Live Supabase end-to-end checkout/admin mutation not executed (no production credentials/service-role in env; would create real data).

## Remaining / external
- [ ] Deploy to Vercel and set env vars in Vercel project
- [ ] Run real checkout against production/staging Supabase (creates order) - manual verification required
- [ ] Verify admin push subscription in a real browser (requires VAPID + HTTPS)
- [ ] Consider moving hardcoded public Supabase URL/anon key fully to env-only (fallback kept for compatibility)
- [ ] Consider adding server-side rate limiting for checkout endpoint
- [ ] Consider returning/displaying authoritative totals everywhere (partially addressed)

## Stabilization pass (current)
- [x] Inspected git status/branch/commits and preserved unrelated untracked `CREATE_ORDER_INVESTIGATION.md`.
- [x] Identified 15 commits on `origin/main` not in migration (see `SECURITY_AUDIT.md`/report) and ported critical checkout pricing fix.
- [x] Cart persistence: shared hydration-safe `useCart()` hook; no empty-state overwrite before hydration.
- [x] Checkout pricing: read persisted `subtotal/discount` from DB; compute `max(0, subtotal-discount+deliveryFee)`; idempotent; no RPC total assumption.
- [x] Categories 404: removed nonexistent `categories` table query; derive from `products.category`.
- [x] VyapiOne theme: API/admin/type accept `vyapione`.
- [x] Product images: gated behind `NEXT_PUBLIC_ENABLE_PRODUCT_IMAGES` (default off); no app upload/render when off; DB/storage preserved.
- [x] Admin-content public reads use anon client; privileged ops still require admin + service role.
- [x] Build/tsc/lint/checkout-regression pass after fixes.
- [ ] BLOCKED: real Supabase integration checkout/admin mutation tests (missing service-role env in this environment).
- [ ] BLOCKED: browser/mobile manual QA and push subscription real-device test.
- [ ] BLOCKED: live DB grants/RLS inspection for `offers`/`offer_rewards`.

## Hardening pass (not committed/pushed unless approved)
- [x] Backup branch created before implementation: `backup/pre-hardening-20261212-bf7ce68`.
- [x] Push-subscribe requires server-side admin allowlist auth (no any-auth-user registration).
- [x] Push-unsubscribe requires endpoint+keys match; endpoint-only deletion blocked.
- [x] Push-register payload validation hardened; public customer subscription flow preserved.
- [x] Checkout uses shared pricing rule `max(0, subtotal-discount+deliveryFee)`.
- [x] Admin fulfillment update uses shared pricing rule and validates persisted pricing.
- [x] Manual order creation moved to atomic RPC v2 call (single step) in UI.
- [x] Admin categories no longer query missing `public.categories` table; derived from products.
- [x] Checkout best-effort rate limit added (429 + Retry-After).
- [x] Regression tests added/updated (`tests/migration-hardening.test.js`, checkout regression harness updated).
- [x] tsc/lint/checkout-regression/hardening tests/build pass.
- [ ] BLOCKED: apply/review `20261212000100_banner_theme_vyapione.sql` on live DB.
- [ ] BLOCKED: apply/review `20261212000200_manual_order_atomic_fulfillment.sql` on live DB (required before manual order v2 UI works against live DB).
- [ ] BLOCKED: live Supabase integration tests (admin auth, push tables, RPC v2, banner constraint).
- [ ] BLOCKED: distributed rate-limit infrastructure (Vercel WAF/Edge or Upstash/Vercel KV).
- [ ] BLOCKED: live grants/RLS inspection for `offers`/`offer_rewards`.
- [x] Dashboard/finance admin reads moved behind protected server API.
- [x] Product image upload moved behind protected server API (admin auth + validation).
- [x] New targeted tests for admin data access/upload pass.
- [ ] BLOCKED: review/apply storage RLS proposal migration on live Supabase.
- [ ] BLOCKED: review/apply orders/products RLS proposal migration on live Supabase.
- [ ] BLOCKED: verify live bucket `menu-images` policies/config.
