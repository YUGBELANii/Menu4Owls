# Owl'z Corner migration polish — 26 December 2026

## What we investigated

The customer notification opt-in popup and the Contact page Share / QR popup appeared translucent, allowing the page behind each popup to show through.

The root cause was CSS scope, not a missing modal overlay: the storefront design tokens (`--surface`, `--text`, `--border`, `--gradient-accent`, and related variables) are declared under `.storefront-legacy`. Native HTML `<dialog>` elements opened with `showModal()` are rendered in the browser's top layer, outside the normal ancestor tree. The dialogs therefore do not inherit custom properties declared only on `.storefront-legacy`. Their background declarations depended on unresolved variables and the dialog fell back to a transparent/default appearance.

## What we changed

### 1. Made both dialogs self-contained and opaque

File: `components/storefront/storefront.css`

- Defined the dark/amber theme tokens directly on `.push-opt-in-dialog` and `.share-dialog`.
- Set an explicit opaque dark background and foreground color rather than relying on inherited variables.
- Applied a stronger dimmed backdrop with blur, including the WebKit-prefixed backdrop-filter.
- Added explicit dark backgrounds and readable text colors to the inner cards, descriptions, statuses, and secondary controls.
- Kept the existing amber primary action styling.

This is deliberately scoped to the two dialogs; it does not change the rest of the storefront theme.

### 2. Kept the notification prompt behavior and share workflow intact

- Customer notification prompt remains checkout-triggered. The heading and description can be loaded from the read-only customer prompt endpoint; the action labels remain fixed.
- Contact page Share remains in the header beside Menu. Its dialog still supports QR generation, QR download, native sharing (with clipboard fallback), and copying the site link.

### 3. Removed the customer review box from the storefront

- `components/storefront/Storefront.tsx` no longer imports or renders `CustomerEngagement`.
- The review UI is therefore not shown to customers for now. The component/API files and related styling remain in the branch as dormant code; they were not deleted as part of this focused removal.

### 4. Corrected an earlier Vercel TypeScript handler issue

In `app/admin/orders/page.tsx`, the Refresh button now calls `load()` through a zero-argument click callback:

```tsx
<button className="btn-secondary" onClick={() => void load()}>Refresh</button>
```

This avoids passing a function that accepts an optional options object directly as a React mouse-event handler.

## Related migration work included in PR #27

The broader PR also restores migration feature parity, including Today's Drop (48-hour window), customer notification prompt copy controls, contact-message handling, website sharing, analytics loading, admin order search/date filtering/pagination/polling, and admin category rename. See the PR diff for the full implementation history.

## Verification and deployment notes

- The dialog CSS was committed in `29d0bf4a3d7206bf05f0e05c5c934303331ccbba`.
- GitHub reported successful Vercel status checks for both `owlzmenu` and `menu4owls-staging` on that commit. The staging deployment was marked Ready.
- No GitHub Actions workflow runs were returned for that commit; the repository did not provide a GitHub Actions test run in this check.
- A successful deployment status is not a substitute for manually opening both dialogs in the deployed browser. Confirm opacity, text contrast, QR rendering/download, and notification prompt behavior on staging.
- `supabase-customer-notification-prompt.sql` is an additive database migration. It must be applied to each target Supabase environment before the admin-edited prompt heading/description can persist; until then the public endpoint uses its fallback copy and the admin save can fail because the new columns do not exist.
- The contact-message migration is separate: the PR description records that it was applied to staging and production. Do not rerun unrelated legacy notification SQL as a workaround.

## Scope decisions

- Customer review box stays hidden for now.
- Notification button labels remain hardcoded; only heading and description are editable.
- No additional storefront section was added for sharing; Share stays in the Contact page header.
- No database migration was executed as part of this CSS polish.
