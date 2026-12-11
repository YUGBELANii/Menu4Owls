# Storefront UX Restoration

## Scope
Restore the original legacy storefront menu UX while keeping the new dedicated `/cart` page.

## Legacy reference (source of truth for menu UX)
- `legacy/index.html` (markup/JS)
- `legacy/style.css` (hero/search/category/product/cart styling)

## Current Next.js (before this pass)
- `components/storefront/Storefront.tsx` used a redesigned hero ("How it works"), card-grid menu, and a cart drawer that auto-opened on add.
- `app/cart/page.tsx` already provided the new dedicated cart/checkout page (kept).

## Differences identified
- Homepage hero/layout was redesigned (not legacy).
- "How it works" onboarding section existed (not in legacy).
- Product cards were grid cards instead of legacy `.item-row` list rows (image + name/leader/price + Add to Cart + description).
- Add-to-cart opened the cart drawer automatically (wrong).
- Floating cart was not the original bottom-right cart button linking to cart; it was a header/drawer pattern.
- Category nav styling/behavior differed from legacy.

## Changes made
- Rewrote `components/storefront/Storefront.tsx` to restore legacy-style structure:
  - Legacy-like nav, hero ("Today's Menu / What we're serving"), timings, store status.
  - Admin-managed announcement banners preserved in hero area.
  - Legacy search bar + sticky category chips + category blocks.
  - Legacy product row markup/classes (`item-row`, `item-image-wrap`, `item-name-row`, leader, price, `order-btn`, description).
  - Optional weekly leaderboard section retained as best-effort (matches legacy; fails silently if RPC unavailable).
- Removed the "How it works" section entirely.
- Restored product interaction:
  - **Add to Cart** button is the only add action.
  - Add updates cart count/state only; **no navigation**, **no drawer/popup open**.
  - Clicking product image/title/card does not navigate.
- Restored floating bottom-right cart button:
  - Fixed bottom-right, gold accent, cart icon + count badge, safe-area inset.
  - Links to `/cart` (explicit navigation only).
- Kept new dedicated cart page (`/cart`) unchanged in flow/logic; it remains the checkout experience.
- Added scoped legacy-derived storefront styles in `components/storefront/storefront.css`.

## Cart navigation (explicit only)
- Floating bottom-right cart button -> `/cart`
- Nav "Cart" link -> `/cart`
- Add to cart / product clicks -> no navigation

## Verification
- `npx tsc --noEmit` PASS
- `npm run test:checkout-regression` PASS (3/3)
- `npm run build` PASS
- `npm run lint` not run separately (build already lint/type-checked; previous passes clean with warnings only)

## Manual QA recommended (no browser emulator in this environment)
- Add one/multiple/same product: count updates, stays on homepage.
- Click image/title: no navigation.
- Click floating cart / nav cart: goes to `/cart`.
- Refresh homepage: cart persists.
- Cart page checkout flow unchanged.
- Mobile widths 320/360/375/390/412 + desktop for overflow/tap targets.
