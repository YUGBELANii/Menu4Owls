const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const ts = require('typescript');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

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

// --- Behavioral pricing/idempotency tests (mocked fetch, no real DB/notifications) ---

function transpileToTemp(tsPath, outPath, replacements = []) {
  let source = fs.readFileSync(tsPath, 'utf8');
  for (const [from, to] of replacements) source = source.replaceAll(from, to);
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: path.basename(tsPath),
  }).outputText;
  fs.writeFileSync(outPath, js);
  return outPath;
}

function loadCreateOrderRoute() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'owlz-checkout-test-'));
  // Allow transpiled deps to resolve packages (e.g. zod) from this repo.
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tmp, 'node_modules'), 'dir');
  const write = (name, content) => { const p = path.join(tmp, name); fs.writeFileSync(p, content); return p; };

  // Mock next/server
  write('next-server.js', `
class MockNextResponse {
  constructor(body, init = {}) {
    this.status = init.status || 200;
    this._body = body;
    this.headers = init.headers || {};
  }
  async json() { return JSON.parse(this._body); }
  static json(obj, init = {}) {
    return new MockNextResponse(JSON.stringify(obj), init);
  }
}
exports.NextResponse = MockNextResponse;
`);

  // Mock server push (must never send real notifications)
  write('push.js', `
exports.sendNewOrderPush = async (...args) => {
  globalThis.__pushCalls = globalThis.__pushCalls || [];
  globalThis.__pushCalls.push(args);
  return { ok: true };
};
`);

  // Transpile real local deps with rewritten imports
  transpileToTemp(
    path.join(ROOT, 'lib/validation/order.ts'),
    path.join(tmp, 'order-validation.js'),
    []
  );
  transpileToTemp(
    path.join(ROOT, 'lib/supabase/admin.ts'),
    path.join(tmp, 'admin.js'),
    [["@/lib/config", "./config.js"]]
  );
  transpileToTemp(
    path.join(ROOT, 'lib/order-pricing.ts'),
    path.join(tmp, 'order-pricing.js'),
    []
  );
  // Minimal config (getServerEnv reads these as fallback; tests set env vars)
  write('config.js', `
exports.SUPABASE_URL = 'https://example.supabase.co';
exports.SUPABASE_ANON_KEY = 'anon-test-key';
`);
  // Rate limit mock (generous by default; tests can override via globalThis.__rateLimitResult)
  write('rate-limit.js', `
exports.getClientIp = () => '127.0.0.1';
exports.checkRateLimit = () => globalThis.__rateLimitResult || { ok: true, remaining: 99, resetAt: Date.now() + 60000 };
`);

  // Transpile route with rewritten imports
  transpileToTemp(
    path.join(ROOT, 'app/api/create-order/route.ts'),
    path.join(tmp, 'create-order.js'),
    [
      ['next/server', './next-server.js'],
      ['@/lib/validation/order', './order-validation.js'],
      ['@/lib/supabase/admin', './admin.js'],
      ['@/lib/server/push', './push.js'],
      ['@/lib/order-pricing', './order-pricing.js'],
      ['@/lib/server/rate-limit', './rate-limit.js'],
    ]
  );

  // Clear require cache for temp modules
  for (const k of Object.keys(require.cache)) {
    if (k.startsWith(tmp)) delete require.cache[k];
  }
  return { route: require(path.join(tmp, 'create-order.js')), tmp };
}

function makeRequest(body) {
  return {
    method: 'POST',
    async json() { return body; },
  };
}

function jsonResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() { return data; },
    async text() { return JSON.stringify(data); },
  };
}

const VALID_BODY = {
  request_id: '11111111-1111-4111-8111-111111111111',
  items: [{ id: '22222222-2222-4222-8222-222222222222', qty: 2 }],
  fulfillment_type: 'delivery',
  policy_accepted: true,
};

function setupHappyFetch({ subtotal = 200, discount = 0, rpcResult, rpcStatus = 200, patchStatus = 200, lookupStatus = 200, lookupBody, deliverySettings = {} } = {}) {
  const calls = [];
  globalThis.__pushCalls = [];
  globalThis.fetch = async (url, options = {}) => {
    const entry = { url: String(url), method: options.method || 'GET', options };
    calls.push(entry);

    if (url.includes('/rest/v1/store_settings?')) {
      return jsonResponse([{
        delivery_fee_default: 20,
        delivery_fee_temporary: null,
        delivery_fee_temporary_enabled: false,
        delivery_fee_starts_at: null,
        delivery_fee_expires_at: null,
        ...deliverySettings,
      }]);
    }
    if (url.includes('/rest/v1/rpc/get_store_status')) {
      return jsonResponse({ is_open: true, message: 'Open' });
    }
    if (url.includes('/rest/v1/rpc/create_order_with_token')) {
      return jsonResponse(rpcResult || { order_id: 'order-1', token: 'OWLZ-001', status: 'pending' }, rpcStatus);
    }
    if (url.includes('/rest/v1/orders?') && (options.method || 'GET') === 'GET') {
      if (lookupBody !== undefined) return jsonResponse(lookupBody, lookupStatus);
      return jsonResponse([{ id: 'order-1', subtotal, discount }], lookupStatus);
    }
    if (url.includes('/rest/v1/orders?') && options.method === 'PATCH') {
      entry.body = JSON.parse(options.body);
      return jsonResponse({}, patchStatus);
    }
    throw new Error(`Unexpected fetch: ${options.method || 'GET'} ${url}`);
  };
  return calls;
}

function envBackup() {
  const keys = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_ANON_KEY', 'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'];
  const prev = {};
  for (const k of keys) prev[k] = process.env[k];
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key';
  process.env.SUPABASE_ANON_KEY = 'anon-test-key';
  return () => { for (const k of keys) { if (prev[k] === undefined) delete process.env[k]; else process.env[k] = prev[k]; } };
}

async function runCase(overrides = {}) {
  const restore = envBackup();
  const { route, tmp } = loadCreateOrderRoute();
  const calls = setupHappyFetch(overrides.fetch || {});
  try {
    const body = { ...VALID_BODY, ...(overrides.body || {}) };
    const res = await route.POST(makeRequest(body));
    const json = await res.json();
    return { res, json, calls, pushCalls: globalThis.__pushCalls || [] };
  } finally {
    restore();
    delete globalThis.fetch;
    delete globalThis.__pushCalls;
    delete globalThis.__rateLimitResult;
    for (const k of Object.keys(require.cache)) { if (k.startsWith(tmp)) delete require.cache[k]; }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function getPatchCall(calls) {
  return calls.find(c => c.url.includes('/rest/v1/orders?') && c.method === 'PATCH');
}
function getRpcCall(calls) {
  return calls.find(c => c.url.includes('/rest/v1/rpc/create_order_with_token'));
}
function getLookupCall(calls) {
  return calls.find(c => c.url.includes('/rest/v1/orders?') && c.method === 'GET');
}

test('delivery with no discount computes subtotal + 20', async () => {
  const { res, json, calls, pushCalls } = await runCase({
    body: { fulfillment_type: 'delivery' },
    fetch: { subtotal: 200, discount: 0 },
  });
  assert.equal(res.status, 200);
  assert.equal(json.total, 220);
  assert.equal(json.delivery_fee, 20);
  assert.equal(json.fulfillment_type, 'delivery');
  const patch = getPatchCall(calls);
  assert.deepEqual(patch.body, { fulfillment_type: 'delivery', delivery_fee: 20, total: 220 });
  assert.equal(getRpcCall(calls).options.method, 'POST');
  assert.equal(pushCalls.length, 1);
  assert.equal(pushCalls[0][0].total, 220);
});


test('active temporary delivery rate is used for checkout', async () => {
  const now = Date.now();
  const { res, json, calls } = await runCase({ body: { fulfillment_type: 'delivery' }, fetch: { subtotal: 200, discount: 0, deliverySettings: {
    delivery_fee_default: 20, delivery_fee_temporary: 0, delivery_fee_temporary_enabled: true,
    delivery_fee_starts_at: new Date(now - 60000).toISOString(), delivery_fee_expires_at: new Date(now + 60000).toISOString(),
  } } });
  assert.equal(res.status, 200);
  assert.equal(json.delivery_fee, 0);
  assert.equal(json.total, 200);
  assert.deepEqual(getPatchCall(calls).body, { fulfillment_type: 'delivery', delivery_fee: 0, total: 200 });
});

test('expired temporary delivery rate falls back to the configured default', async () => {
  const now = Date.now();
  const { res, json } = await runCase({ body: { fulfillment_type: 'delivery' }, fetch: { subtotal: 200, discount: 0, deliverySettings: {
    delivery_fee_default: 27, delivery_fee_temporary: 0, delivery_fee_temporary_enabled: true,
    delivery_fee_starts_at: new Date(now - 120000).toISOString(), delivery_fee_expires_at: new Date(now - 60000).toISOString(),
  } } });
  assert.equal(res.status, 200);
  assert.equal(json.delivery_fee, 27);
  assert.equal(json.total, 227);
});

test('takeout with no discount computes subtotal + 0', async () => {
  const { res, json, calls } = await runCase({
    body: { fulfillment_type: 'takeout' },
    fetch: { subtotal: 200, discount: 0 },
  });
  assert.equal(res.status, 200);
  assert.equal(json.total, 200);
  assert.equal(json.delivery_fee, 0);
  assert.equal(json.fulfillment_type, 'takeout');
  assert.deepEqual(getPatchCall(calls).body, { fulfillment_type: 'takeout', delivery_fee: 0, total: 200 });
});

test('delivery with discount computes subtotal - discount + 20', async () => {
  const { res, json, calls } = await runCase({
    body: { fulfillment_type: 'delivery' },
    fetch: { subtotal: 200, discount: 50 },
  });
  assert.equal(res.status, 200);
  assert.equal(json.total, 170);
  assert.equal(json.delivery_fee, 20);
  assert.deepEqual(getPatchCall(calls).body, { fulfillment_type: 'delivery', delivery_fee: 20, total: 170 });
});

test('takeout with discount computes subtotal - discount + 0', async () => {
  const { res, json, calls } = await runCase({
    body: { fulfillment_type: 'takeout' },
    fetch: { subtotal: 200, discount: 50 },
  });
  assert.equal(res.status, 200);
  assert.equal(json.total, 150);
  assert.equal(json.delivery_fee, 0);
  assert.deepEqual(getPatchCall(calls).body, { fulfillment_type: 'takeout', delivery_fee: 0, total: 150 });
});

test('discount greater than subtotal clamps total to 0', async () => {
  const { res, json, calls } = await runCase({
    body: { fulfillment_type: 'delivery' },
    fetch: { subtotal: 100, discount: 150 },
  });
  assert.equal(res.status, 200);
  assert.equal(json.total, 0);
  assert.equal(json.delivery_fee, 20);
  assert.deepEqual(getPatchCall(calls).body, { fulfillment_type: 'delivery', delivery_fee: 20, total: 0 });
});

test('repeated request ID / idempotent retry uses persisted order and does not duplicate RPC work', async () => {
  const requestId = '33333333-3333-4333-8333-333333333333';
  const rpcResult = { order_id: 'order-existing', token: 'OWLZ-EXISTING', status: 'pending' };

  const first = await runCase({
    body: { request_id: requestId, fulfillment_type: 'takeout' },
    fetch: { subtotal: 180, discount: 30, rpcResult },
  });
  const second = await runCase({
    body: { request_id: requestId, fulfillment_type: 'takeout' },
    fetch: { subtotal: 180, discount: 30, rpcResult },
  });

  for (const outcome of [first, second]) {
    assert.equal(outcome.res.status, 200);
    assert.equal(outcome.json.order_id, 'order-existing');
    assert.equal(outcome.json.token, 'OWLZ-EXISTING');
    assert.equal(outcome.json.total, 150); // 180 - 30 + 0
    assert.equal(outcome.json.delivery_fee, 0);
    // Only one RPC create call per request attempt; route never creates a second order itself.
    const rpcCalls = outcome.calls.filter(c => c.url.includes('/rest/v1/rpc/create_order_with_token'));
    assert.equal(rpcCalls.length, 1);
    assert.equal(JSON.parse(rpcCalls[0].options.body).p_request_id, requestId);
    assert.deepEqual(getPatchCall(outcome.calls).body, { fulfillment_type: 'takeout', delivery_fee: 0, total: 150 });
  }
});

test('missing or invalid persisted pricing values return 502 and do not patch order', async () => {
  const scenarios = [
    { name: 'missing order row', fetch: { lookupBody: [] } },
    { name: 'subtotal missing', fetch: { lookupBody: [{ id: 'order-1', subtotal: null, discount: 0 }] } },
    { name: 'subtotal invalid', fetch: { lookupBody: [{ id: 'order-1', subtotal: 'abc', discount: 0 }] } },
    { name: 'discount invalid', fetch: { lookupBody: [{ id: 'order-1', subtotal: 100, discount: 'oops' }] } },
    { name: 'negative subtotal', fetch: { lookupBody: [{ id: 'order-1', subtotal: -1, discount: 0 }] } },
    { name: 'negative discount', fetch: { lookupBody: [{ id: 'order-1', subtotal: 100, discount: -5 }] } },
    { name: 'lookup http failure', fetch: { lookupStatus: 500, lookupBody: { message: 'db error' } } },
  ];

  for (const scenario of scenarios) {
    const { res, json, calls, pushCalls } = await runCase({
      body: { fulfillment_type: 'delivery' },
      fetch: scenario.fetch,
    });
    assert.equal(res.status, 502, scenario.name);
    assert.match(json.error, /pricing could not be verified/i, scenario.name);
    assert.equal(json.order_id, 'order-1', scenario.name);
    assert.equal(getPatchCall(calls), undefined, `${scenario.name} should not patch`);
    assert.equal(pushCalls.length, 0, `${scenario.name} should not push`);
  }
});

test('failed order update returns 502 and does not send push', async () => {
  const { res, json, calls, pushCalls } = await runCase({
    body: { fulfillment_type: 'delivery' },
    fetch: { subtotal: 200, discount: 0, patchStatus: 500 },
  });
  assert.equal(res.status, 502);
  assert.match(json.error, /fulfillment details could not be saved/i);
  assert.equal(json.order_id, 'order-1');
  assert.ok(getPatchCall(calls), 'patch attempted');
  assert.equal(pushCalls.length, 0);
});
