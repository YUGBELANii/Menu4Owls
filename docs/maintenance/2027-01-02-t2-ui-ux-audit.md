# T2 UI/UX consistency audit and fixes

Date: 2027-01-02  
Scope: Active Next.js storefront, shared storefront/checkout styles, and admin panel.

## Scope and method

Reviewed the active UI entry points and shared components/styles in:
- Storefront: `components/storefront/Storefront.tsx`, `SiteHeader.tsx`, and `storefront.css`
- Shared layout and typography: `app/globals.css`
- Admin shell and dashboard: `components/admin/AdminShell.tsx`, `app/admin/page.tsx`
- Admin sections: products, combos, orders, promotions, notifications, store status, business operations, and finance
- Customer-facing checkout and contact pages

This was a source-level responsive/layout review. It is not a substitute for device/browser visual QA; the final section records what still needs real viewport verification.

## Findings

### 1. Checkout header could force horizontal overflow
- The checkout page heading used `whitespace-nowrap`, which prevented it from shrinking on narrow screens.
- The store-status pill also forced a single line, despite being allowed to occupy the full available width.
- The fixed bottom checkout action used a percentage minimum width alongside the total-price block. On very narrow screens, those competing minimum widths could squeeze the layout.

### 2. Admin forms and content needed shared shrink/wrap protection
- Admin pages use responsive grids and flex rows, but the shared admin shell did not consistently enforce `min-width: 0` on nested grid/flex children.
- Long customer-provided values, banner text, category names, order tokens, and generated status messages could force individual cards or rows wider than their parent.
- Date/time and other native form controls need explicit width constraints on mobile browsers. Their intrinsic sizing can exceed a narrow grid column.
- The admin heading scale was fixed at a desktop-oriented size rather than clamped for smaller screens.

### 3. Storefront text needed safer wrapping
- Announcement/banner titles and content are database-driven and can be longer than the current sample copy.
- Long product descriptions and names should be allowed to wrap without widening their menu row.
- The storefront and shared header needed small-screen width guardrails while retaining the existing colors, typefaces, and visual treatment.

### 4. Existing safeguards retained
- The product desktop table already sits inside an `overflow-x-auto` wrapper, and the mobile product-card layout is separate. That behavior was retained.
- The admin navigation already scrolls horizontally within its own tab strip; it was not changed.
- Existing combo-specific and banner-specific responsive rules were preserved.

## Changes made

### Shared styles — `app/globals.css`
- Added responsive shrink constraints for admin pages, sections, forms, grid/flex children, and native form controls.
- Kept checkbox/radio controls at their natural size instead of stretching them to full width.
- Added long-content wrapping for admin headings, labels, messages, table cells, and code/preformatted content.
- Added a fluid admin page-heading size and consistent heading line-height without changing the existing font family or palette.
- Added storefront image and text wrapping guardrails.
- Tightened shared header spacing on very narrow screens.
- Added reduced-motion handling for storefront/admin transitions and animations.

### Checkout — `app/cart/page.tsx`
- Removed the no-wrap constraint from the checkout heading.
- Allowed the store-status pill to wrap instead of forcing overflow.
- Changed the bottom checkout action to use the available flex space rather than reserving a fixed percentage minimum width on mobile. The desktop minimum width remains.

## Intentionally unchanged

- No business logic, order creation, pricing, delivery fee calculation, authentication, database schema, or API behavior was changed.
- No colors, theme, branding, font families, page structure, or feature behavior were intentionally redesigned.
- No existing admin/storefront feature was removed.

## Validation status

- Reviewed the active UI source files and shared styles.
- Changes are limited to responsive CSS guardrails and checkout layout classes.
- Automated lint, TypeScript, build, and browser/device viewport checks have not yet been run in this environment.
- Before merging, verify at minimum 320px, 375px, 390px, 430px, tablet, and desktop widths. Check the product table horizontal scroll, admin date/time controls, banner cards, checkout bottom action, and admin navigation.


## Follow-up correction after mobile screenshot review

A 393px-wide iPhone screenshot exposed two regressions in the first pass:
1. The broad `.admin-page .flex > * { min-width: 0 }` rule overrode the intrinsic sizing behavior of the horizontally scrollable admin navigation. Its tab labels visually collided instead of remaining separate scrollable tabs.
2. Finance date inputs still exceeded the inner panel content width on the tested mobile browser.

Corrective changes:
- Removed the global flex-child shrink rule.
- Explicitly set admin navigation links to intrinsic-width, non-shrinking tabs so the strip scrolls horizontally without overlapping labels.
- Strengthened date/select/text input sizing with block layout and both physical/logical width constraints.
- Changed the finance grid to use `minmax(0,...)` tracks and constrained its panels and date fields to the available width.

This screenshot-driven correction is part of T2. The navigation and finance filters must be rechecked on the same iPhone viewport before merge. No data or business logic was changed.


## Second screenshot review — remaining native input overflow

The next iPhone screenshots confirm the admin navigation fix is holding, but Store Status time/date-time controls and Finance date controls still extend beyond their panels.

Root cause narrowed to native mobile date/time input intrinsic sizing combined with form/grid wrappers that were not consistently shrinkable. This is separate from the navigation issue.

Additional changes:
- Added explicit min/max width and box-sizing constraints to input controls, including logical inline-size constraints.
- Constrained direct form wrappers and nested grid field wrappers.
- Reduced horizontal padding on native date/time inputs while retaining the native picker UI and 16px text sizing.
- Changed Store Status grids to explicit single-column mobile tracks and minmax(0,...) desktop tracks.
- Constrained Store Status panels, form and all time/date-time/text inputs.
- Confirmed both Finance date inputs now have the same explicit sizing classes.

Status: source changes committed; must be verified against the same iPhone viewport after the staging deployment completes. Do not merge until the fields are visually contained.


## Third screenshot review — restore the inner panel gutter

The latest Finance screenshot shows that the controls no longer extend beyond the card border, but they sit flush against the right edge instead of matching the panel's left/right inner spacing. This is still a visual defect.

Correction:
- Added an explicit right-side inner gutter to the Finance filter field stack.
- Added the same inner gutter to the Store Status form so date/time controls do not sit against the panel edge.
- Kept existing input sizing constraints and native control behavior; no data or business logic changed.

This remains pending visual confirmation on the deployed iPhone preview. The target is symmetric panel padding, not merely preventing the input from crossing the outer border.


## Fourth review — apply field containment across all admin sections

The remaining reports indicate the same field-to-panel spacing issue appears outside Finance and Store Status. Expanded the correction to the complete admin surface:

- Shared admin CSS now constrains every panel and nested grid/flex child.
- Added a consistent inner right gutter to panel field wrappers containing `.input` controls, so native iOS date/time/number/text controls no longer rely on intrinsic width at the panel edge.
- Applied `min-w-0` / `max-w-full` panel constraints to Business Operations, Combos, Notifications, Products, Promotions, Orders, and Dashboard panels.
- Converted remaining fixed/implicit admin grid tracks to zero-minimum tracks where applicable.
- Kept the navigation's intrinsic-width scroll tabs unchanged.
- No API, data, pricing, order, auth, or notification behavior changed.

The latest staging build must be checked across every admin section on the same iPhone viewport. The shared fix is source-level complete, but visual confirmation remains required before merge.
