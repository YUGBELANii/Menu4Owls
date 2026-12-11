# Admin Refinement Checklist

## Findings (before changes)
- Branch: `migration/nextjs-app-router` (clean except pre-existing untracked `CREATE_ORDER_INVESTIGATION.md`).
- New admin uses `components/admin/AdminShell.tsx` + per-page files under `app/admin/*`.
- Theme was near-black (`#0b0a09` / `#151311`) with gold accents; legacy theme is warm espresso (`#1c1a17` bg, `#242019` surfaces, `#e8a33d` accent, `#a89d8c` muted, `#3a3226` borders) per `legacy/style.css` and `legacy/admin-ui.css`.
- Legacy `admin.html` contained a "Business dashboard" (orders/products/finance/notification-preference metrics) that was lost in migration.
- Legacy admin navigation included Overview/Orders/Products/Category management/Notifications/Banners/Store status/Finance; new nav missed Dashboard.
- Mobile pain points in migrated UI: 2-column form grids too tight on 320px (manual order source/fulfillment, promotions schedule/theme), products table forced horizontal scroll, finance currency could overflow, some hardcoded near-black backgrounds remained.

## Changes made
- [x] Restored warm Owl'z Corner palette via shared CSS variables in `app/globals.css` and aligned Tailwind tokens (`tailwind.config.ts`).
- [x] Kept new admin nav structure but made it sticky, horizontally scrollable on mobile, active tab auto-visible, compact header on small screens, and added Dashboard link.
- [x] Rebuilt Dashboard (`/admin`) using real Supabase data (orders total/pending/completed/cancelled+rejected, products total/available, completed revenue + average completed order, notification preferences accepted/refused/subscribed). Per-metric error handling; no dummy data.
- [x] Orders: stacked source/fulfillment on small screens; made item selection denser/tappable with +/- controls; collapsible items section; responsive filter row; preserved manual-order RPC/validation.
- [x] Products: mobile card list (no forced table overflow) + desktop table; responsive form grid; preserved CRUD/image upload/category management.
- [x] Promotions: responsive grids for theme/order/schedule; preserved banner scheduling/themes/VyapiOne (blood) support.
- [x] Store status: responsive existing layout kept; warm surface colors.
- [x] Notifications: warm surface colors; existing controls preserved.
- [x] Finance: preserved structure/calculations/IST logic; improved currency wrapping, mobile source-row layout, date input min-width, warm surfaces.
- [x] Replaced remaining hardcoded near-black admin surfaces with warm theme tokens.

## Verification
- [x] `npx tsc --noEmit` passed
- [x] `npm run lint` passed (warnings only: existing `<img>` / font-link warnings)
- [x] `npm run build` passed
- [x] `npm run test:checkout-regression` passed (3/3)
- [~] No interactive browser/device emulation run in this environment (no browser tool). Mobile fixes were applied to the reported problem areas and verified by responsive code inspection + successful build.

## Remaining / follow-up
- [ ] Manual QA on a real phone (320/360/390/412px) for touch scrolling, keyboard overlap, and modal/sheet behavior.
- [ ] Consider replacing `<img>` with `next/image` where safe (separate perf pass).
- [ ] Consider extracting shared AdminCard/Metric primitives if more admin pages are added.
