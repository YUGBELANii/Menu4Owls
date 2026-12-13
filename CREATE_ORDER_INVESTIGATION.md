# Create Order Function — Technical Investigation Report

**Investigation date:** 2026-11-17
**Scope:** Customer checkout ("Create Order") and the related admin manual-order path, from UI through Vercel Function to Supabase/Postgres.
**Important:** This was an investigation only. No application code, SQL, configuration, or database data was modified. A temporary probe harness was written **outside the repository** at `/tmp/opencode/probe-create-order.cjs`. The only file created inside the repository is this report.

> **Evidence legend**
> - **CONFIRMED** — directly supported by source code and/or an executed read-only probe in this investigation.
> - **VERIFIED LIVE** — confirmed against the live Supabase project using a public anon key, read-only requests only.
> - **UNVERIFIED / RISK** — suspicious but not provable with the evidence available; must not be stated as a root cause.

---

## A. Executive Summary

The project has exactly **two** order-creation entry points:

| Path | UI | Server layer | Database RPC |
| --- | --- | --- | --- |
| Customer checkout (the primary "Create Order") | `index.html` → `checkoutWhatsapp()` (lines 3153–3329) | `POST /api/create-order` → `api/create-order.js` | `public.create_order_with_token` (**not present in this repository**) |
| Admin manual order | `admin-orders.html` → `submitManualOrder()` (lines 249–293) | none — direct Supabase client call | `public.create_manual_order_with_token` (defined in `supabase/migrations/20261111000200_manual_orders.sql`, lines 27–123) |

Current condition:

- **No single, universally fatal code defect was confirmed.** The runnable test suite passes **23/23** (`node --test tests/*.test.cjs`), and a read-only live probe confirms that `get_store_status()` — the newest hard dependency added to the API in commit `1448e90` — **exists and currently returns `is_open: true`**.
- **A confirmed functional bug exists in the store-hours gate.** `checkoutWhatsapp()` enforces a hardcoded 18:00–03:00 Asia/Kolkata rule while the rest of the application (UI status badge, cart button state, and the API) uses the database-driven `get_store_status()` evaluator, which supports admin overrides (`open`, `closed`, `late`, `closed_today`) and custom hours. These two definitions of "open" disagree by design. The page already loads the authoritative status into `sharedStoreStatus` and uses it to enable/disable the checkout button (`index.html:3037`), but `checkoutWhatsapp()` ignores it.
- **A confirmed data-consistency bug exists in the order total shown to the customer.** The API receives the server-computed total but never returns it; the WhatsApp message is built from client-cached `cart[].price` values.
- **Duplicate/abuse safeguards are client-controlled only.** The idempotency key (`request_id`) is generated in the browser and stored in `sessionStorage`; the API accepts any well-formed UUID, has no authentication, and no rate limiting.
- **The actual customer order-creation RPC is not version-controlled in this repository.** Its body — pricing, validation, atomicity, token allocation, RLS — cannot be inspected or tested here. This is the single largest evidence gap and prevents a definitive conclusion about partial writes, stock behaviour, and server-side business-rule enforcement.

The most likely explanation for an observed total failure is **environment/deployment** (static server instead of Vercel Dev → 404/405, or missing `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` → 500). The most likely explanation for an **intermittent/conditional** failure is the confirmed store-status mismatch described above.

---

## B. Execution Flow

### B.1 Customer checkout (primary flow)

1. **Page load** — `index.html:2213` calls `loadSharedStoreStatus()`; `GET /api/admin-content` (no `type`) returns `get_store_status()` data (`api/admin-content.js:42-44`). Result is stored in `sharedStoreStatus` (`index.html:2193`). It is refreshed every 60 s (`index.html:2215`) and used by `isOwlzOpen()` (`index.html:2156`).
2. **Menu/cart** — `products` are loaded with the public anon key (`index.html:2237-2249`). `addToCart()` copies `id`, `name`, `price`, `qty` into the in-memory `cart` (`index.html:2545-2594`). `renderCart()` disables the checkout button when the store is closed per `isOwlzOpen()` or chai quantity is invalid (`index.html:2946-2948`, `3037`).
3. **Click handler** — `document.getElementById('checkout-whatsapp')?.addEventListener('click', checkoutWhatsapp)` (`index.html:3427`). A module-level boolean `owlzzCheckoutAttemptInProgress` guards double clicks (`index.html:3151`, `3154-3155`).
4. **`checkoutWhatsapp()`** (`index.html:3153-3329`), in order:
   - awaits the push-notification opt-in (`3166-3169` → `customer-push.js:205-238`);
   - validates policy checkbox (`3171-3176`), non-empty cart (`3178-3181`), chai minimum (`3183-3189`), and **hardcoded** store hours (`3191-3201`);
   - builds `orderItems = [{id, qty}]`, derives a cart-key, and gets/creates a `request_id` in `sessionStorage` (`3203-3216`);
   - `POST /api/create-order` with `{request_id, items, policy_accepted:true}` (`3220-3230`);
   - requires `response.ok`, `token`, and `order_id` (`3232-3239`);
   - builds the WhatsApp text using **client-side** prices (`3244-3300`) and navigates to `https://wa.me/...` (`3302-3310`);
   - `finally` clears the in-progress flag and re-enables the button (`3321-3328`).
5. **API handler** (`api/create-order.js`):
   - 405 for non-POST (`3-6`); 500 if env missing (`7-12`);
   - validates `request_id` UUID format, 1–50 items, integer `qty` 1–99, `policy_accepted === true` (`13-22`);
   - calls RPC `get_store_status()` and returns 503 on RPC failure or 403 with the DB message when closed (`24-29`);
   - calls RPC `create_order_with_token` with `{p_request_id, p_items:[{id, qty: String(qty)}], p_policy_accepted:true}` using the **service role key** (`30-33`);
   - maps upstream 4xx→400, 5xx→502, and logs bounded diagnostics (`34-47`);
   - requires `token` and `order_id` (`48`);
   - fires new-order web push best-effort (`49-54` → `lib/send-push.js`);
   - returns `{order_id, token, status}` — **not `total`** (`55`).
6. **Database (not in repo)** — `create_order_with_token` is assumed to own the advisory lock, idempotency reservation (`order_token_reservations`), sequence allocation (`order_token_seq`), server re-pricing, and the `orders` insert. This is inferred from comments in `supabase/migrations/20261111000200_manual_orders.sql:1-3, 67-68` and from `LOCAL-DEVELOPMENT.md:19, 35`; it was **not verified**.

### B.2 Admin manual order (secondary flow)

`admin-orders.html:249-293` validates quantity (1–99) and groups items, derives a `request_id` from a `sessionStorage` key built from the **entire payload**, and calls `supabaseClient.rpc('create_manual_order_with_token', …)` with the signed-in admin's JWT. The SQL function (`migration ...0002:27-123`) checks a hardcoded two-email allowlist (`50-53`), validates customer fields and source (`55-65`), builds `{id, quantity}` items and calls `generate_order_token` (`67-73`), checks idempotency (`75-88`), re-prices from `products` while ignoring client prices (`90-100`), inserts the order with a hardcoded delivery fee of 20 (`102-110`), and links the token reservation (`112-115`). Execute is granted only to `authenticated` (`121-122`).

> Note: the admin function is `security definer` and uses the admin's JWT email for authorization, so it bypasses table RLS intentionally. That is acceptable only if the allowlist and grants stay in sync (see Finding 6).

---

## C. Confirmed Bugs

### C.1 — Checkout uses a hardcoded store-hours rule that contradicts the authoritative store status

- **Description:** `checkoutWhatsapp()` blocks ordering with a fixed 18:00–03:00 Asia/Kolkata window, while the rest of the app and the API use `get_store_status()` (DB schedule + overrides + custom messages).
- **Relevant file/function:** `index.html` → `checkoutWhatsapp()`; `api/create-order.js` handler; `supabase/migrations/20261111000100_admin_store_and_banners.sql` → `get_store_status()`.
- **Exact locations:**
  - `index.html:3191-3201` — hardcoded `indiaHour >= 18 || indiaHour < 3` gate.
  - `index.html:2155-2156`, `2189-2199`, `2948`, `3037` — authoritative status is loaded and used to enable the button.
  - `api/create-order.js:24-29` — server gate using `get_store_status()`.
  - `supabase/migrations/20261111000100_admin_store_and_banners.sql:122-152` — DB evaluator with override support.
  - `admin-store-status.html:4`, `17-18` — admins can set overrides and click "reopen now".
- **Root cause:** When the store-status feature was introduced (commit `1448e90`), a new server-side gate was added but the pre-existing client-side hardcoded gate was left in place. Two independent sources of truth now exist.
- **Evidence:**
  - Source: the two checks are visibly different rules (`index.html:3198` vs `...sql:131-148`).
  - `index.html:3037` disables the button using `!storeOpen` while `checkoutWhatsapp()` re-checks a different condition — the UI and the function can disagree for the same click.
  - **VERIFIED LIVE:** `POST /rest/v1/rpc/get_store_status` (anon key) → HTTP 200 `{"is_late": false, "is_open": true, "message": "🟢 OPEN — Orders accepted"}`. Custom messages and overrides are therefore real, changeable values, not placeholders.
- **User/business impact:**
  - **Order loss:** With an "Immediate reopen" or any `open` override outside 18:00–03:00, the DB/API says open but the customer is told "Owlz Corner is currently closed… 6 PM to 3 AM" and no order is created.
  - **Confusing failures:** With a `closed`/`closed_today`/`late` override during normal hours, the button is disabled by the UI; if reached, the API returns 403 with the admin's message, so the customer sees two different explanations.
  - Custom opening/closing hours saved by admins are silently ignored at checkout.

### C.2 — Server-computed order total is never returned to the client; WhatsApp message uses stale client prices

- **Description:** The DB result contains `total`, and the API uses it for push, but the HTTP response omits it. The customer-facing message computes totals from `cart[].price`, which was fetched at page load.
- **Relevant file/function:** `api/create-order.js` handler; `index.html` → `checkoutWhatsapp()`.
- **Exact locations:**
  - `api/create-order.js:52` — `total: result.total` is read for push.
  - `api/create-order.js:55` — response is only `{ order_id, token, status }`.
  - `index.html:3244-3250` — `subtotal`/`total` computed from `item.price`.
  - `index.html:3252-3256` — per-line message uses `Number(item.price) * item.qty`.
  - `index.html:3274-3277` — message prints client subtotal/delivery/total.
- **Root cause:** The handler was written to expose only token/status; the client was never updated to consume the authoritative total.
- **Evidence:** Direct source comparison of lines above. **Executed harness case F** confirmed the handler returns exactly `{"order_id":"ord-1","token":"T001","status":"pending"}` even when the mocked RPC returned `total: 120`.
- **User/business impact:** If a product price changes after page load, or the DB re-pricing differs from the client's cached price, the customer confirms and pays an amount that disagrees with the persisted `orders.total`; leads to disputes and incorrect revenue expectations. The delivery fee is also duplicated as a magic number (`DELIVERY_CHARGE = 20` at `index.html:2043`, hardcoded `20` in `migration ...0002:107`).

### C.3 — Duplicate-submission / idempotency protection is entirely client-controlled

- **Description:** Any caller can choose the idempotency key. The API accepts any syntactically valid UUID as `request_id`; there is no authentication, no server-derived key, and no rate limiting anywhere in the flow.
- **Relevant file/function:** `api/create-order.js` (handler); `index.html` → `checkoutWhatsapp()`.
- **Exact locations:**
  - `api/create-order.js:13-22` — only format/range validation; no identity, session, or rate-limit check.
  - `index.html:3203-3216` — `request_id` generated with `crypto.randomUUID()` and kept in `sessionStorage`.
  - No rate-limiting or auth code exists in the handler (full file, 60 lines).
- **Root cause:** Idempotency was implemented as a client convenience rather than a server-enforced invariant. DB-level dedup may exist for a *repeated* `request_id`, but different IDs are always distinct orders.
- **Evidence:** Source; **executed harness case G** confirms invalid input is rejected but no case exists that binds a request to a user/session. Harness case F shows a single well-formed arbitrary UUID is accepted.
- **User/business impact:** Unauthenticated users can create unlimited orders with distinct UUIDs (order spam, token/sequence inflation, admin noise). Two browser tabs produce two different `request_id`s for the same cart → two orders.

### C.4 — `request_id` is never cleared after a successful customer checkout (and is per-tab)

- **Description:** Unlike the admin flow, the customer flow keeps the request ID in `sessionStorage` after success and scopes it to a single tab.
- **Relevant file/function:** `index.html` → `checkoutWhatsapp()`.
- **Exact locations:**
  - `index.html:3205-3216` — get/create `request_id`; no `removeItem` anywhere in `checkoutWhatsapp()`.
  - Contrast `admin-orders.html:284` — `sessionStorage.removeItem(requestKey)` on success.
- **Root cause:** Copy/paste divergence between the two checkout implementations.
- **Evidence:** Direct source comparison. `sessionStorage` is per-tab by definition.
- **User/business impact:** A customer who wants to place the same cart again in the same tab gets the *same* order/token returned (idempotent replay) instead of a new order; two tabs can place duplicate orders. Combined with C.3, duplicate prevention cannot be relied upon.

### C.5 — "Minimum 5 chai cups" rule is enforced only in the browser

- **Description:** The chai minimum exists solely in `checkoutWhatsapp()`; neither the API handler nor any SQL in this repository enforces it.
- **Relevant file/function:** `index.html` → `checkoutWhatsapp()`.
- **Exact locations:**
  - `index.html:3183-3189` — client-side regex on `item.name` and minimum of 5.
  - `api/create-order.js:13-22` — no product-name/business-rule check.
  - `supabase/migrations/20261111000200_manual_orders.sql:90-100` — admin function has no such check either.
- **Root cause:** Business rule placed in the presentation layer.
- **Evidence:** Source scan of all order-creation code (grep for `chai`/business rules). **Note:** the private `create_order_with_token` RPC cannot be inspected, so it is *possible* (but unverified) that it enforces the rule server-side. The confirmed statement is limited to the application layer under review.
- **User/business impact:** A direct `POST /api/create-order` bypasses the rule, producing orders the business considers invalid. Also affects admin-created orders.

### C.6 — Two independent administrator allowlists

- **Description:** Manual-order authorization is hardcoded to two email addresses inside the SQL function, while every other admin endpoint uses the `ADMIN_NOTIFICATION_EMAILS` environment allowlist.
- **Relevant file/function:** `supabase/migrations/20261111000200_manual_orders.sql` → `create_manual_order_with_token`; `api/admin-content.js` → `isAdmin()`.
- **Exact locations:**
  - `migration ...0002:50-53` — hardcoded `'rajbelani449@gmail.com','yashbelani8777@gmail.com'`.
  - `api/admin-content.js:3-14`, `26`, `32`, `46` — `ADMIN_NOTIFICATION_EMAILS` based check.
  - `SUPABASE-DEPLOYMENT.md:64` — documentation acknowledges "two existing administrator email identities".
- **Root cause:** Authorization logic duplicated at two layers with different configuration sources.
- **Evidence:** Direct source comparison.
- **User/business impact:** Adding/removing an admin in `ADMIN_NOTIFICATION_EMAILS` does not change their ability to create manual orders. A departing admin whose email remains in the SQL function retains order-creation rights; a newly appointed admin may be unable to create orders. Hardcoded addresses are also PII committed to source.

---

## D. Potential Risks (require further verification — do not treat as confirmed root causes)

1. **Core `create_order_with_token` RPC is absent from the repository.** `LOCAL-DEVELOPMENT.md:35` and `SUPABASE-DEPLOYMENT.md:10` explicitly state the project repository did not contain migrations for the pre-existing order infrastructure (`orders`, `products`, `order_token_reservations`, `order_token_seq`, `generate_order_token`, `create_order_with_token`). Consequences: cannot verify atomicity, re-pricing correctness, stock handling, validation, RLS, or whether errors leave a token reservation linked to a missing order. **Highest-priority evidence gap.**
2. **No inventory/stock deduction found anywhere.** A full scan for `stock`, `inventory`, `decrement` found no stock column or update; only the `products.available` boolean is used (`index.html:2556`, `migration ...0002:96`). If the business expects stock tracking, none exists. If not, this is by design — must be confirmed.
3. **Hard dependency on `get_store_status()`.** If an environment (staging, fresh project) has not applied `migration ...0001`, every checkout fails with 503. **Executed harness case B** confirmed the exact response: `HTTP 503 {"error":"Store status is temporarily unavailable. Please try again shortly."}`. Production currently *does* have the function (verified live), so this is an environment risk, not a current production bug.
4. **No authenticated customer / rate limiting.** Guest checkout is likely intentional, but combined with C.3 it enables abuse; a WAF/function-level limit should be considered.
5. **Order is persisted before WhatsApp confirmation.** The API creates the DB row and token as soon as the button is clicked (`api/create-order.js:30-33`), before the customer sends the WhatsApp message (`index.html:3302-3310`). Abandoned checkouts leave `pending` orders; the admin UI even labels `pendingCount` as "historical pending record(s)" (`admin-orders.html:304-305`).
6. **Push opt-in can delay checkout.** `askCustomerPushOptIn()` (`customer-push.js:205-238`) has timeouts on its `fetch` calls but **none** on `navigator.serviceWorker.register('/sw.js')` or `pushManager.subscribe()` (`customer-push.js:183-196`). If either hangs, `checkoutWhatsapp()` remains blocked at `index.html:3167` and the in-progress guard stays set.
7. **Manual-order RPC lacks server-side quantity validation.** `migration ...0002:91-96` casts `qty` to integer with no 1–99 range check; only the admin UI validates (`admin-orders.html:260`). An authenticated caller could submit `qty = 0` or negative values.
8. **Manual-order RPC does not check store status.** Probably intentional for phone/WhatsApp orders, but it means manual orders can be created while the customer API reports closed.
9. **Local reproduction limits.** `.env.local` contains only `VERCEL_OIDC_TOKEN` — no `SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY` — and `node_modules` is absent. **Executed harness case A** confirmed the handler then returns `HTTP 500 {"error":"Order service is not configured."}`. A static file server returns 404/405 for `/api/create-order` (`LOCAL-DEVELOPMENT.md:5`); `index.html:3235-3237` has a dedicated message for this.
10. **Misleading 400 mapping.** `api/create-order.js:35-46` maps every upstream 4xx to a generic "check your cart" message, which can hide authorization or configuration errors from the user (though details are logged at lines 36-42).
11. **Price snapshot consistency in the manual function.** `migration ...0002:90-100` re-prices from `products` but does not lock the product rows; concurrent price changes could produce mixed-price snapshots. Low likelihood, unverified.
12. **Cursor/pagination ambiguity in the customer RPC.** Unknown; the RPC body is unavailable. Specifically unverified: whether it validates `p_policy_accepted`, re-prices from `products`, uses an advisory lock, and links the reservation atomically.

---

## E. Why It Failed

**Primary code-level root cause of inconsistent failures (CONFIRMED):** the duplicated store-hours gate in `checkoutWhatsapp()` (`index.html:3191-3201`). The checkout function refuses orders using a hardcoded local-time rule even though the page has already loaded the authoritative, database-driven status (`sharedStoreStatus`/`isOwlzOpen`, `index.html:2155-2156`, `2189-2199`, `3037`) and the API uses that same authoritative status (`api/create-order.js:24-29`). Any admin override or custom schedule makes the two disagree. This was introduced when commit `1448e90` added the server-side status check without removing the original client-side check.

**Why the customer-facing amount can be wrong (CONFIRMED):** `api/create-order.js:55` does not return `result.total`, so `index.html:3244-3277` must use the client's cached prices.

**Why a *total* failure would occur (environmental, CONFIRMED as possible, not confirmed as your specific incident):**
- `/api/create-order` not routed (static server) → 404/405 (`LOCAL-DEVELOPMENT.md:5`; harness case H confirms the handler's own 405).
- Missing server env → 500 (`api/create-order.js:7-12`; harness case A reproduced).
- `get_store_status()` not deployed in that environment → 503 (harness case B reproduced; **production was verified to have it**).
- Store genuinely closed or an override active → 403 with the DB message (harness case C reproduced).

**What was explicitly ruled out by execution/read-only probes:**
- `get_store_status()` is present and returning `is_open: true` in the live project (HTTP 200 at 2026-11-16 ~21:28 UTC / 2026-11-17 ~02:58 IST).
- Live product IDs are valid RFC-4122 v4 UUIDs (e.g. `f4eb6e90-ea43-4525-8292-177505ed6717`), so `api/create-order.js:19` does not reject real products; products query returned 26 rows.
- Anonymous users cannot read `orders` via REST: `HEAD /rest/v1/orders` returned `content-range: */0` (RLS blocks), so no anonymous customer-PII exposure through that route.
- No syntax/runtime error in the front-end sequence: all 23 repository tests pass.

**Limitation:** I did **not** call the live `create_order_with_token` RPC. It is a write-capable function whose source is unavailable, and invoking it could allocate a token or create a reservation. Doing so would risk altering production data, so the final database stage of the customer flow remains unverified.

---

## F. Required Fixes

> All proposals are minimal and preserve the existing architecture (static front end + Vercel Functions + Supabase RPCs). None were implemented.

### F.1 Use one source of truth for store status at checkout

- **Change:** Replace the hardcoded `indiaHour` block at `index.html:3191-3201` with a check of `isOwlzOpen()` / `sharedStoreStatus?.message`; optionally refresh `loadSharedStoreStatus()` immediately before the check. Keep the API gate at `api/create-order.js:24-29` as the authoritative one.
- **Why:** Eliminates the confirmed contradiction that blocks legitimate orders and produces two different "closed" messages.
- **Approach:** Minimal edit in `checkoutWhatsapp()` only; fall back to the API's 403 message if `sharedStoreStatus` is null.
- **Dependencies/migrations:** None.
- **Regression risk:** `tests/checkout-sequence.test.cjs` stubs `Intl.DateTimeFormat` (line 138) and injects no `sharedStoreStatus`; its `makeBrowser()` context (lines 103-156) must be updated to provide `isOwlzOpen`/`sharedStoreStatus` when this changes. Low risk otherwise.

### F.2 Return and display the server-computed total

- **Change:** In `api/create-order.js:55`, add `total: result.total`; in `index.html:3244-3277`, prefer `result.total` for the displayed total (and derive the delivery/subtotal split from the server response if available). Consider returning `total` from the RPC response for admin orders too (it already is at `migration ...0002:117`).
- **Why:** Prevents customer/persisted total mismatches and disputes.
- **Approach:** One-line API change plus a small message-building change.
- **Dependencies/migrations:** Requires `create_order_with_token` to return `total` (strongly implied by `api/create-order.js:52` using it, but not verified).
- **Regression risk:** `tests/checkout-sequence.test.cjs:97` mock response lacks `total`; update the mock. Low risk.

### F.3 Enforce business rules server-side

- **Change:** Move the chai-minimum rule (`index.html:3183-3189`) into `create_order_with_token` (it has product names) or into the API with a server-side product lookup. Keep the client check as fast feedback only.
- **Why:** Client-only rules are trivially bypassed.
- **Approach:** Prefer the DB RPC to avoid an extra client price/name trust path.
- **Dependencies/migrations:** **Requires access to the private RPC source**, which is not in this repository — a blocking dependency for this fix.
- **Regression risk:** Must not reject historically valid orders; add explicit tests before rollout.

### F.4 Strengthen duplicate/abuse protection

- **Change:**
  - Clear the stored `request_id` after a confirmed successful order (`index.html` after line 3310), mirroring `admin-orders.html:284`.
  - Bind the idempotency key to something server-controlled or add a lightweight per-IP/per-session rate limit in `api/create-order.js`.
  - Consider deriving the request key from an authenticated customer identity if guest checkout is not a hard requirement.
- **Why:** C.3/C.4 allow duplicate orders and unauthenticated order spam.
- **Approach:** Start with `removeItem` + rate limiting (minimal); larger identity changes need product decision.
- **Dependencies/migrations:** Rate limiting may need a storage mechanism (in-memory insufficient on serverless); consider Supabase table or platform-level rate limiting.
- **Regression risk:** Removing the request ID on success changes retry semantics — a network error after order creation but before response could then create a second order. Keep the key until the success response is fully processed and consider a short grace window.

### F.5 Unify administrator authorization

- **Change:** Either (a) route manual order creation through a server API that uses the existing `isAdmin()` check (`api/admin-content.js:3-14`) and the service role, with `create_manual_order_with_token` granted only to `service_role`; or (b) if keeping the direct RPC, document and version the email allowlist and make it configurable through a DB settings table readable by the function.
- **Why:** Two independent allowlists drift and can leave ex-admins with order-creation rights.
- **Approach:** (a) is preferable and mirrors existing architecture; it also removes hardcoded PII from source.
- **Dependencies/migrations:** New Vercel Function + grant/revoke migration for the RPC (`revoke … from authenticated; grant execute … to service_role`).
- **Regression risk:** Admin pages must be updated to call the new endpoint; verify non-admin rejection and that `auth.jwt()`-based checks still behave under service role.

### F.6 Bring core order infrastructure under version control

- **Change:** Add the definitions of `create_order_with_token`, `generate_order_token`, `order_token_seq`, `order_token_reservations`, and the base `orders`/`products` schema (or at minimum export them as reviewed SQL) to `supabase/migrations/`.
- **Why:** Without it, the most important part of "Create Order" cannot be audited, tested, or safely changed — including atomicity and stock questions.
- **Approach:** Non-destructive `create or replace`/`create table if not exists` migration that matches the live project exactly; do **not** reset `order_token_seq` (`SUPABASE-DEPLOYMENT.md:12`).
- **Dependencies/migrations:** Requires read access to the live schema; coordinate with deployment.
- **Regression risk:** High if the exported definition does not match the live one; diff carefully before applying.

### F.7 Add server-side quantity validation in the manual RPC

- **Change:** In `migration ...0002:64-71`, validate each `qty` is an integer in 1–99 before casting/aggregating.
- **Why:** Prevents zero/negative/excessive quantities from authenticated callers.
- **Approach:** Add a `jsonb` validation using `jsonb_array_elements` and `(item->>'qty') ~ '^\d+$'` plus range checks; raise a clear exception.
- **Dependencies/migrations:** One migration redefining the function.
- **Regression risk:** Low; all current admin UI values are 1–99.

---

## G. Testing Requirements

The current suite (`tests/checkout-sequence.test.cjs`, `tests/customer-notification-preference-api.test.cjs`, `tests/admin-content-security.test.cjs`) passes **23/23**, but `checkout-sequence.test.cjs:89-99` **mocks `/api/create-order` entirely** — `api/create-order.js`, the store-status gate, and the database RPC have **no automated coverage**. Required test cases:

1. **Successful order creation**
   - Real handler with mocked Supabase: status RPC `is_open:true`, order RPC returns `{order_id, token, total}` → HTTP 200 with all three fields (including `total` after F.2).
   - Verify the exact RPC body sent: `p_items` shaped as `{id, qty: "2"}` (string qty), `p_policy_accepted:true`.
   - Verify front end opens WhatsApp only after a valid response.

2. **Missing/invalid inputs**
   - Non-POST method → 405 + `Allow: POST`.
   - Missing `request_id`, malformed UUID, `items` empty / >50, `policy_accepted` false, non-integer or out-of-range `qty` → 400 (already partially covered by handler code, not by tests).
   - Missing `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` → 500.
   - Policy checkbox unchecked / empty cart / chai <5 in the UI → no API call.

3. **Invalid product or quantity**
   - Product id well-formed but nonexistent → DB error surfaces as a user-facing 400/502 as designed.
   - Product `available = false` → rejected.
   - Direct API call with 0/negative qty → rejected by API **and** by RPC (after F.7).
   - Chai minimum bypass attempted via direct API → rejected server-side (after F.3).

4. **Insufficient stock**
   - Currently **no stock system exists** (Risk D.2). Once stock is defined: test `qty > available` rejects, no order row, no token consumed. Until then this test must be marked as blocked/pending, not written against an assumed schema.

5. **Unauthorized requests**
   - `create_manual_order_with_token` called by anon → authorization error (`42501`).
   - Signed-in non-allowlisted user → authorization error.
   - Signed-in allowlisted user → success.
   - Ensure anon cannot read `orders` (live probe already confirmed `content-range: */0`).
   - After F.5, verify service-role-only execution and non-admin rejection at the new API.

6. **Duplicate submissions**
   - Same `request_id` + same items twice → one order, same token returned (idempotency).
   - Different `request_id` + same cart → define and test the intended behaviour (currently two orders).
   - Two tabs / concurrent identical clicks → expected order count must be explicitly decided and asserted.
   - After F.4, verify `request_id` is cleared after success and that retry-after-network-error does not double-create.

7. **Database failures**
   - `get_store_status()` 404/5xx → 503 (harness case B).
   - `create_order_with_token` 4xx → 400; 5xx → 502 (harness cases D/E).
   - Malformed/non-JSON RPC response → 502 "Unexpected response…".
   - Push failure (missing VAPID/deps) must not fail an already-created order (harness case F demonstrated this works).

8. **Concurrent order creation**
   - Two concurrent requests with the same `request_id` → one token, one order (advisory lock behaviour of `generate_order_token` must be verified once source is available).
   - Two concurrent requests with different `request_id`s for the last unit of a limited item → define expected outcome.
   - Sequence `order_token_seq` must not produce duplicate tokens under concurrency.

9. **Partial failure and rollback**
   - Force failure after token allocation but before order insert → no orphan reservation, no consumed token (requires RPC source).
   - Force failure after order insert but before reservation link → no orphan order (requires RPC source).
   - Verify the whole RPC executes in one transaction (exception rolls back all writes).

10. **Correct order and inventory consistency**
    - Verify `orders.items`, `subtotal`, `delivery_fee`, `total` equal the server re-pricing of the submitted IDs/quantities.
    - Verify client-sent prices are ignored (admin RPC already does this at `migration ...0002:90-96`).
    - Verify the token in the response equals `orders.order_token` and the reservation's `order_id` equals `orders.id`.
    - Verify the WhatsApp message total matches `result.total` after F.2.
    - If/when stock exists, verify stock decrements exactly once per successful order and not at all on failure.

**Test-harness requirement:** extract and test `api/create-order.js` directly with a mocked `global.fetch`/`require` (as done in `/tmp/opencode/probe-create-order.cjs`), rather than relying only on the browser-level mock.

---

## H. Final Assessment

### Severity classification

| # | Finding | Status | Severity |
| --- | --- | --- | --- |
| C.1 | Hardcoded checkout hours contradict DB store status/overrides | **CONFIRMED BUG** | **High** |
| C.2 | Server total not returned; WhatsApp totals use stale client prices | **CONFIRMED BUG** | **Medium** |
| C.3 | Client-controlled idempotency key; no auth/rate limiting | **CONFIRMED BUG** | **High** (security/abuse) |
| C.4 | Request ID never cleared / per-tab | **CONFIRMED BUG** | **Medium** |
| C.5 | Chai minimum enforced only client-side | **CONFIRMED (app layer)** | **Medium** |
| C.6 | Two independent admin allowlists | **CONFIRMED BUG** | **Medium** |
| D.1 | Core `create_order_with_token` not version-controlled | **UNVERIFIED — critical evidence gap** | **High** |
| D.2 | No stock/inventory handling found | **RISK / unclear requirement** | Medium (if stock expected) |
| D.3 | Missing `get_store_status()` in an environment → all orders 503 | **RISK (production verified OK)** | Medium |
| D.5 | Order persisted before WhatsApp confirmation | **RISK / design question** | Medium |
| D.6 | Push opt-in can hang checkout | **RISK** | Low–Medium |
| D.7 | Manual RPC quantity not validated server-side | **CONFIRMED in inspected SQL** | Low–Medium |
| D.9 | Local env/static server prevents reproduction | **CONFIRMED limitation** | Low |
| D.10 | Generic 400 mapping hides diagnostics | **CONFIRMED (by design)** | Low |

### Confirmed bugs vs recommendations

- **Confirmed bugs (must fix):** C.1, C.2, C.3, C.4, C.5, C.6, D.7.
- **Recommendations / hardening (should fix):** F.4 rate limiting, F.5 allowlist unification, F.7 quantity validation hardening, F.1 test updates.
- **Blocking prerequisite:** F.6 (obtain/version the real customer order RPC) before any claim about atomicity, stock, or DB-level business rules can be made.

### Final statement

The Create Order function is **not broken by a single confirmed fatal defect**. Its primary confirmed defect is a **split-brain store-hours check** that can reject valid orders, compounded by a **client/server total mismatch** and **weak duplicate/abuse protection**. The most important remaining unknown is the **unavailable source of `create_order_with_token`**, without which no conclusion about stock deduction, transactional rollback, or server-side validation is defensible. All production-affecting probes in this investigation were read-only; no database data or application code was changed.

**Awaiting your approval before implementing any fix.**
