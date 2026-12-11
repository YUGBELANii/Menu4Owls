const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

// Migration note: storefront moved from static index.html to Next.js components,
// and the order API moved from Vercel function api/create-order.js to a Next.js
// route handler. This test preserves the original regression intent.
const storefront = [
  'components/storefront/Storefront.tsx',
  'app/cart/page.tsx',
  'lib/cart.ts',
].map(read).join('\n');
const orderApi = read('app/api/create-order/route.ts');

test('production checkout contains no temporary 48-hour QA simulator', () => {
  const forbidden = [
    'checkout-failure-test.html',
    'owlz_checkout_qa_started_at',
    'WINDOW_MS = 48 * 60 * 60 * 1000'
  ];

  for (const marker of forbidden) {
    assert.equal(storefront.includes(marker), false, `Unexpected QA marker in storefront: ${marker}`);
    assert.equal(orderApi.includes(marker), false, `Unexpected QA marker in order API: ${marker}`);
  }
});

test('storefront still sends checkout to the production order API', () => {
  // migrated: checkout is implemented in Storefront/cart page using fetch to /api/create-order
  assert.match(storefront, /\/api\/create-order/);
  assert.match(storefront, /token/);
  assert.match(storefront, /https:\/\/wa\.me\//);
});

test('order API still creates orders through the idempotent database function', () => {
  assert.match(orderApi, /create_order_with_token/);
  assert.match(orderApi, /p_request_id/);
  assert.match(orderApi, /order_id/);
});
