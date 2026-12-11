# Production Cutover (Next.js Migration)

## Preconditions (must be true before deploy)
- Work on `migration/nextjs-app-router` only; do **not** merge/deploy automatically.
- No DB reset, no destructive SQL, no RLS weakening.
- `npm run build`, `npx tsc --noEmit`, `npm run lint`, checkout regression tests pass.
- Live staging verification completed with real Supabase env (see blocked items).

## Required environment variables (Vercel / runtime)
### Public
- `NEXT_PUBLIC_SUPABASE_URL` (or `SUPABASE_URL`)
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `SUPABASE_ANON_KEY`)
- `NEXT_PUBLIC_ENABLE_PRODUCT_IMAGES` (`false` by default; set `true` only when image workflow is intentionally re-enabled)

### Server-only
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY` (for admin user verification)
- `SUPABASE_SERVICE_ROLE_KEY` (required for privileged admin/order operations)
- `ADMIN_NOTIFICATION_EMAILS` (comma-separated)

### Push/notifications (optional but required for push features)
- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY`
- `VAPID_SUBJECT`
- `NOTIFICATION_CRON_SECRET`

## Database / migrations
- No new production migrations required by this stabilization pass.
- Do **not** apply migrations blindly. Existing repo migrations are historical; core order RPC/tables are external/pre-existing.
- Before rollout, confirm live RPC signatures match expectations:
  - `get_store_status()`
  - `create_order_with_token(p_request_id, p_items, p_policy_accepted)` returns at least order_id/token/status
  - `create_manual_order_with_token(...)`
- Inspect live grants/RLS for `offers` and `offer_rewards` (reported RLS-disabled) before production signoff.

## Pre-deployment smoke tests (staging)
1. Homepage loads products, categories (derived), banners, store status.
2. Add 1+ products, navigate to `/cart`, refresh, new tab - cart persists.
3. Delivery checkout creates order (controlled test) and WhatsApp handoff opens with token; no duplicate on retry same request.
4. Takeout checkout calculates total without delivery fee.
5. Store-closed checkout blocked with clear message.
6. Admin login works; unauthorized admin API returns 403.
7. Admin orders/products/promotions/store-status/notifications/finance load.
8. Banner create/edit/hide/schedule (including `vyapione` theme) works.
9. Product create/edit without images works when `NEXT_PUBLIC_ENABLE_PRODUCT_IMAGES=false`.
10. No service-role key in browser bundle/network responses.

## Deployment steps (controlled)
1. Create/verify Vercel preview deployment from `migration/nextjs-app-router`.
2. Set env vars in Preview; run smoke tests.
3. Verify production env vars match required set.
4. Promote/deploy during low-traffic window.
5. Run post-deploy smoke tests immediately.

## Rollback
- Keep previous Vercel deployment available for instant rollback.
- Do not run destructive DB migrations during cutover.
- If checkout fails: rollback frontend deployment immediately; orders already created in DB remain valid (idempotent design). Communicate using order token.
- If admin API fails due to env: fix env vars or rollback.

## Manual actions required from user
- Provide/confirm production Supabase service-role env in Vercel (server-only).
- Confirm `ADMIN_NOTIFICATION_EMAILS`.
- Confirm VAPID/cron secrets if push enabled.
- Perform real-browser/mobile QA and controlled staging checkout.
- Review `offers`/`offer_rewards` grants/RLS in Supabase.
