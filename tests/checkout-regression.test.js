const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const storefront = read('index.html');
const orderApi = read('api/create-order.js');

test('production checkout contains no temporary 48-hour QA simulator', () => {
  const forbidden = [
    'checkout-failure-test.html',
    'owlz_checkout_qa_started_at',
    'WINDOW_MS = 48 * 60 * 60 * 1000'
  ];

  for (const marker of forbidden) {
    assert.equal(storefront.includes(marker), false, `Unexpected QA marker in index.html: ${marker}`);
    assert.equal(orderApi.includes(marker), false, `Unexpected QA marker in api/create-order.js: ${marker}`);
  }
});

test('storefront still sends checkout to the production order API', () => {
  assert.match(storefront, /async function checkoutWhatsapp\s*\(/);
  assert.match(storefront, /fetch\(["']\/api\/create-order["']/);
  assert.match(storefront, /result\?\.token/);
  assert.match(storefront, /https:\/\/wa\.me\//);
});

test('order API still creates orders through the idempotent database function', () => {
  assert.match(orderApi, /create_order_with_token/);
  assert.match(orderApi, /p_request_id:\s*request_id/);
  assert.match(orderApi, /res\.status\(200\)\.json\(\{\s*order_id:/);
});
