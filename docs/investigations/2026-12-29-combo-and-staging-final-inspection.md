# Final investigation — combo offers and staging changes

**Date:** 29 December 2026  
**Inspected branch:** `migration/nextjs-app-router`  
**Inspected head:** `b99e20e56a4181825441a1c40476b6c60b191c4a`  
**Staging deployment:** Ready — [Vercel deployment](https://vercel.com/yug-belanis-projects/menu4owls-staging/BijZHrseqSW85tdaN8RFgbZSPxq9)  
**Production deployment:** Ignored by the configured build step; no production deployment was performed.

## Decision

**DO NOT MERGE.** The current branch has a confirmed checkout validation defect in the replacement order RPC, and it is substantially behind/diverged from `main`. The staging deployment being Ready confirms deployment completion, not correctness of checkout or database behaviour.

## Findings

### [High] Order RPC does not validate item quantities

File: `supabase/migrations/20261229000200_include_combo_contents_in_orders.sql`  
Function: `public.create_order_with_token(uuid, jsonb, boolean)`

The function validates that `p_items` is a non-empty JSON array with at most 50 entries, but it does not validate each entry's `qty` as a positive bounded integer before calculating the subtotal and inserting the order.

The function casts `e.item->>'qty'` to integer and multiplies it by the product price. As written, zero or negative quantities are not rejected by an explicit validation guard. This can produce zero/negative line quantities and incorrect order totals if the RPC receives malformed or manipulated input.

**Required before merge:** validate every item object, UUID product id, and quantity (positive integer with a sensible upper bound) before token generation/subtotal calculation; reject malformed entries. Add SQL-level regression tests for missing, zero, negative, non-integer, and over-limit quantities.

### [Medium] Order RPC does not enforce active collection state

The public combo read endpoint filters active collections, and the UI only displays an assigned active collection. However, the order RPC validates that the combo row is active and has available components, but does not join/check that its parent `combo_collections.active` is true.

A stale cart or direct RPC request could therefore submit a combo whose collection has been deactivated, as long as the combo itself remains active.

**Required before merge:** include the parent collection active check in the RPC validation and cover it with a regression test.

### [High] Branch is diverged from current main

GitHub compare result:

- Base: `main` at `9cc605ac5ed35b8a60a4fef66a39635baac8355c`
- Head: `migration/nextjs-app-router` at `b99e20e56a4181825441a1c40476b6c60b191c4a`
- Head is **30 commits ahead and 40 commits behind**.
- GitHub reports the branches as diverged.

This makes a direct merge unsafe without reconciling the branch against current `main` and re-running validation. Do not force-merge or assume the deployment preview resolves source-branch divergence.

### [Info] Latest existing PR is already merged

The latest PR found was [PR #27 — Restore Next.js migration feature parity](https://github.com/YUGBELANii/Menu4Owls/pull/27). It was merged into `main` on 25 December 2026. It does not contain the combo work added afterward. There were no open PRs at the time of inspection.

This investigation is therefore attached to a new draft PR for the current branch, rather than modifying the already-merged PR #27.

## Checks performed

- Confirmed current branch head and GitHub commit statuses.
- Confirmed Vercel staging status is **success / Deployment has completed** for the inspected head.
- Confirmed the production Vercel check is **Canceled by Ignored Build Step**; this is not a production deployment.
- Inspected combo table migration, order RPC migration, admin combo API, public combo API, combo admin page, cart code, and admin orders page.
- Queried the staging database and confirmed the deployed `create_order_with_token` definition matches the migration.
- Confirmed staging currently contains two combo records.

## Not verified

- No end-to-end checkout was executed against staging during this inspection.
- No malformed-quantity RPC tests were run; the missing validation is visible directly in the deployed function definition.
- No complete mobile regression suite was run as part of this final inspection.
- No merge was performed.

## Merge gate

Do not merge until:
1. The quantity validation defect is fixed and regression-tested at the database/RPC layer.
2. The active parent collection check is added to order validation.
3. The feature branch is reconciled with current `main` without losing intended changes.
4. Typecheck, lint, relevant automated tests, staging checkout, and mobile smoke checks pass on the reconciled head.
5. The final PR diff is reviewed again for unrelated or risky changes.


## Follow-up fixes — 29 December 2026

The two database blockers above have now been addressed on `migration/nextjs-app-router` in migration `20261229000300_harden_combo_order_validation.sql`.

- Cart lines are validated before token generation and numeric casts: each line must be an object, product ID must be a UUID, and quantity must be a whole number from 1 through 99.
- Combo order validation now requires the combo and its parent collection to both be active.
- Combo component availability now requires `available = true`; null availability is not treated as available.
- Applied the migration to the **staging** Supabase project only.
- Ran a rollback-only database regression block against staging. It verified rejection of quantities `0`, `-1`, `1.5`, `100`, nonnumeric and missing quantity, and verified that a combo in an inactive collection is rejected. The test transaction was rolled back, so it did not create orders or leave the collection inactive.

The original branch divergence finding remains a separate merge blocker. These fixes do not authorize merging until the branch is reconciled with current `main` and the full PR is re-inspected.
