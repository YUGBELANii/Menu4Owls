const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const ts = require('typescript');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

function transpileToTemp(tsPath, outPath, replacements = []) {
  let source = fs.readFileSync(tsPath, 'utf8');
  for (const [from, to] of replacements) source = source.replaceAll(from, to);
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    fileName: path.basename(tsPath),
  }).outputText;
  fs.writeFileSync(outPath, js);
  return outPath;
}

function makeTmp() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'owlz-hardening-'));
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tmp, 'node_modules'), 'dir');
  const write = (name, content) => { const p = path.join(tmp, name); fs.writeFileSync(p, content); return p; };
  return { tmp, write };
}

function loadRoute(tsRelPath, replacementsBuilder) {
  const { tmp, write } = makeTmp();
  write('next-server.js', `
class MockNextResponse {
  constructor(body, init = {}) { this.status = init.status || 200; this._body = body; this.headers = new Map(Object.entries(init.headers || {})); }
  async json() { return JSON.parse(this._body); }
  static json(obj, init = {}) { return new MockNextResponse(JSON.stringify(obj), init); }
}
exports.NextResponse = MockNextResponse;
`);
  const replacements = replacementsBuilder({ tmp, write });
  const out = path.join(tmp, 'route.js');
  transpileToTemp(path.join(ROOT, tsRelPath), out, [['next/server', './next-server.js'], ...replacements]);
  for (const k of Object.keys(require.cache)) if (k.startsWith(tmp)) delete require.cache[k];
  const mod = require(out);
  const cleanup = () => { for (const k of Object.keys(require.cache)) if (k.startsWith(tmp)) delete require.cache[k]; fs.rmSync(tmp, { recursive: true, force: true }); };
  return { mod, tmp, write, cleanup };
}

function req(body, headers = {}) {
  return { method: 'POST', headers: { get: (k) => headers[k.toLowerCase()] || headers[k] || null }, async json() { return body; } };
}

function envBackup() {
  const keys = ['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','SUPABASE_ANON_KEY','NEXT_PUBLIC_SUPABASE_URL','NEXT_PUBLIC_SUPABASE_ANON_KEY','ADMIN_NOTIFICATION_EMAILS'];
  const prev = {}; for (const k of keys) prev[k] = process.env[k];
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key';
  process.env.SUPABASE_ANON_KEY = 'anon-test-key';
  process.env.ADMIN_NOTIFICATION_EMAILS = 'admin@example.com';
  return () => { for (const k of keys) { if (prev[k] === undefined) delete process.env[k]; else process.env[k] = prev[k]; } };
}

// Issue 1: admin push notification authorization
test('push-subscribe rejects unauthenticated requests', async () => {
  const restore = envBackup();
  const { mod, cleanup } = loadRoute('app/api/push-subscribe/route.ts', ({ write }) => {
    write('admin-auth.js', 'exports.getAdminUser = async () => null;');
    write('admin.js', "exports.getServiceSupabase = () => { throw new Error('should not be called'); }; exports.getServerEnv = () => ({ url: '', anonKey: '', serviceKey: '' });");
    return [['@/lib/server/admin-auth', './admin-auth.js'], ['@/lib/supabase/admin', './admin.js']];
  });
  try {
    const res = await mod.POST(req({ subscription: { endpoint: 'https://example.com/p', keys: { p256dh: 'p', auth: 'a' } } }));
    assert.equal(res.status, 403);
  } finally { cleanup(); restore(); }
});

test('push-subscribe rejects authenticated non-admin', async () => {
  const restore = envBackup();
  const { mod, cleanup } = loadRoute('app/api/push-subscribe/route.ts', ({ write }) => {
    write('admin-auth.js', 'exports.getAdminUser = async () => null;'); // non-admin => null
    write('admin.js', "exports.getServiceSupabase = () => { throw new Error('should not be called'); };");
    return [['@/lib/server/admin-auth', './admin-auth.js'], ['@/lib/supabase/admin', './admin.js']];
  });
  try {
    const res = await mod.POST(req({ subscription: { endpoint: 'https://example.com/p', keys: { p256dh: 'p', auth: 'a' } } }, { authorization: 'Bearer user-token' }));
    assert.equal(res.status, 403);
  } finally { cleanup(); restore(); }
});

test('push-subscribe allows authorized admin and stores subscription', async () => {
  const restore = envBackup();
  const calls = [];
  const { mod, cleanup } = loadRoute('app/api/push-subscribe/route.ts', ({ write }) => {
    write('admin-auth.js', "exports.getAdminUser = async () => ({ id: 'admin-1', email: 'admin@example.com' });");
    write('admin.js', `exports.getServiceSupabase = () => ({ from: (table) => ({ upsert: async (payload, opts) => { globalThis.__pushSubCalls.push({ table, payload, opts }); return { error: null }; } }) });`);
    return [['@/lib/server/admin-auth', './admin-auth.js'], ['@/lib/supabase/admin', './admin.js']];
  });
  globalThis.__pushSubCalls = calls;
  try {
    const res = await mod.POST(req({ subscription: { endpoint: 'https://example.com/push/1', keys: { p256dh: 'p256', auth: 'authv' } } }, { authorization: 'Bearer admin-token' }));
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.ok, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].table, 'admin_push_subscriptions');
    assert.equal(calls[0].payload.user_id, 'admin-1');
    assert.equal(calls[0].payload.endpoint, 'https://example.com/push/1');
  } finally { delete globalThis.__pushSubCalls; cleanup(); restore(); }
});

test('push-subscribe rejects invalid subscription payload', async () => {
  const restore = envBackup();
  const { mod, cleanup } = loadRoute('app/api/push-subscribe/route.ts', ({ write }) => {
    write('admin-auth.js', "exports.getAdminUser = async () => ({ id: 'admin-1', email: 'admin@example.com' });");
    write('admin.js', "exports.getServiceSupabase = () => { throw new Error('should not be called'); };");
    return [['@/lib/server/admin-auth', './admin-auth.js'], ['@/lib/supabase/admin', './admin.js']];
  });
  try {
    const res = await mod.POST(req({ subscription: { endpoint: 'http://insecure.com', keys: { p256dh: 'p', auth: 'a' } } }, { authorization: 'Bearer admin-token' }));
    assert.equal(res.status, 400);
  } finally { cleanup(); restore(); }
});

// Customer push unsubscribe isolation
test('push-unsubscribe rejects request without subscription keys (prevents endpoint-only deletion)', async () => {
  const restore = envBackup();
  const { mod, cleanup } = loadRoute('app/api/push-unsubscribe/route.ts', ({ write }) => {
    write('admin.js', "exports.getServiceSupabase = () => { throw new Error('should not be called'); };");
    return [['@/lib/supabase/admin', './admin.js']];
  });
  try {
    const res = await mod.POST(req({ endpoint: 'https://example.com/push/1' }));
    assert.equal(res.status, 400);
  } finally { cleanup(); restore(); }
});

test('push-unsubscribe only deactivates matching endpoint+keys', async () => {
  const restore = envBackup();
  const calls = [];
  const { mod, cleanup } = loadRoute('app/api/push-unsubscribe/route.ts', ({ write }) => {
    write('admin.js', `exports.getServiceSupabase = () => ({ from: (table) => ({ update: (payload) => ({ eq: (col, val) => { const c = { table, payload, filters: [[col,val]] }; const chain = { eq: (col2,val2) => { c.filters.push([col2,val2]); return chain; }, select: async () => { globalThis.__unsubCalls.push(c); return { data: [{ id: 'sub-1' }], error: null }; } }; return chain; } }) }) });`);
    return [['@/lib/supabase/admin', './admin.js']];
  });
  globalThis.__unsubCalls = calls;
  try {
    const res = await mod.POST(req({ endpoint: 'https://example.com/push/1', keys: { p256dh: 'p256', auth: 'authv' } }));
    assert.equal(res.status, 200);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].filters, [['endpoint','https://example.com/push/1'], ['p256dh','p256'], ['auth','authv']]);
  } finally { delete globalThis.__unsubCalls; cleanup(); restore(); }
});

test('push-unsubscribe returns 404 when keys do not match (customer isolation)', async () => {
  const restore = envBackup();
  const { mod, cleanup } = loadRoute('app/api/push-unsubscribe/route.ts', ({ write }) => {
    write('admin.js', `exports.getServiceSupabase = () => ({ from: () => ({ update: () => ({ eq: () => { const chain = { eq: () => chain, select: async () => ({ data: [], error: null }) }; return chain; } }) }) });`);
    return [['@/lib/supabase/admin', './admin.js']];
  });
  try {
    const res = await mod.POST(req({ endpoint: 'https://example.com/push/1', keys: { p256dh: 'wrong', auth: 'wrong' } }));
    assert.equal(res.status, 404);
  } finally { cleanup(); restore(); }
});

test('push-register validates payload and does not require admin auth', async () => {
  const restore = envBackup();
  const calls = [];
  const { mod, cleanup } = loadRoute('app/api/push-register/route.ts', ({ write }) => {
    write('admin.js', `exports.getServiceSupabase = () => ({ from: (table) => ({ upsert: async (payload) => { globalThis.__regCalls.push({ table, payload }); return { error: null }; } }) });`);
    return [['@/lib/supabase/admin', './admin.js']];
  });
  globalThis.__regCalls = calls;
  try {
    const bad = await mod.POST(req({ endpoint: 'javascript:alert(1)' }));
    assert.equal(bad.status, 400);
    const ok = await mod.POST(req({ subscription: { endpoint: 'https://push.example.com/sub/1', keys: { p256dh: 'p', auth: 'a' } } }));
    assert.equal(ok.status, 200);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].table, 'push_subscriptions');
  } finally { delete globalThis.__regCalls; cleanup(); restore(); }
});

// Issue 2: VyapiOne banner theme DB constraint mismatch
test('banner theme validation supports vyapione and migration exists', () => {
  const route = read('app/api/admin-content/route.ts');
  assert.match(route, /\["gold", "blood", "dark", "vyapione"\]/);
  const migration = read('supabase/migrations/20261212000100_banner_theme_vyapione.sql');
  assert.match(migration, /banners_theme_allowed/);
  assert.match(migration, /'vyapione'/);
  assert.match(migration, /drop constraint banners_theme_allowed/i);
  // original migration confirms the mismatch existed
  const original = read('supabase/migrations/20261119000100_banner_scheduling_and_order_status.sql');
  assert.match(original, /check \(theme in \('gold','blood','dark'\)\)/);
});

// Issue 3: Manual takeout order must be atomic
test('manual order UI uses atomic RPC and no two-step fulfillment patch', () => {
  const page = read('app/admin/orders/page.tsx');
  assert.match(page, /create_manual_order_with_token_v2/);
  assert.match(page, /p_fulfillment_type: mFulfillment/);
  assert.doesNotMatch(page, /create_manual_order_with_token"\s*,/);
  // no follow-up patch to set takeout after create
  assert.doesNotMatch(page, /Order created but fulfillment could not be set to takeout/);
});
test('manual order v2 migration is additive and computes fulfillment atomically', () => {
  const sql = read('supabase/migrations/20261212000200_manual_order_atomic_fulfillment.sql');
  assert.match(sql, /create or replace function public\.create_manual_order_with_token_v2/);
  assert.match(sql, /p_fulfillment_type text default 'delivery'/);
  assert.match(sql, /v_fulfillment_type not in \('delivery','takeout'\)/);
  assert.match(sql, /v_delivery_fee := case when v_fulfillment_type = 'delivery' then 20 else 0 end/);
  assert.match(sql, /greatest\(0, v_subtotal - v_discount \+ v_delivery_fee\)/);
  assert.match(sql, /insert into public\.orders[\s\S]*fulfillment_type/);
  assert.match(sql, /grant execute on function public\.create_manual_order_with_token_v2/);
  // does not rewrite historical migration
  const old = read('supabase/migrations/20261111000200_manual_orders.sql');
  assert.match(old, /create_manual_order_with_token\(/);
});

// Issue 4: Admin fulfillment pricing consistency
test('admin fulfillment update uses shared pricing rule (subtotal-discount+fee)', () => {
  const route = read('app/api/admin-content/route.ts');
  assert.match(route, /computeOrderTotal/);
  assert.match(route, /select\("id,subtotal,discount"\)/);
  assert.doesNotMatch(route, /Number\(\(current as any\)\.subtotal \|\| 0\) \+ deliveryFee/);
  const pricing = read('lib/order-pricing.ts');
  assert.match(pricing, /Math\.max\(0, subtotal - discountParsed \+ deliveryFee\)/);
  assert.match(pricing, /DELIVERY_FEE_RUPEES = 20/);
});

// Issue 5: Admin category management references missing table
test('admin products page does not query nonexistent categories table', () => {
  const page = read('app/admin/products/page.tsx');
  assert.doesNotMatch(page, /from\("categories"\)/);
  assert.match(page, /deriveCategories/);
  assert.match(page, /no separate categories table/i);
  assert.match(page, /addCategorySuggestion/);
});

// Issue 6: Checkout order-spam protection
test('rate limiter blocks after configured max and provides retryAfterSeconds', () => {
  // Load TS module via transpile
  const { tmp, write } = makeTmp();
  const out = path.join(tmp, 'rate-limit.js');
  transpileToTemp(path.join(ROOT, 'lib/server/rate-limit.ts'), out, []);
  for (const k of Object.keys(require.cache)) if (k.startsWith(tmp)) delete require.cache[k];
  const { checkRateLimit } = require(out);
  try {
    const opts = { key: 'test-ip-1', windowMs: 60_000, max: 2 };
    assert.deepEqual(checkRateLimit(opts, 1000).ok, true);
    assert.deepEqual(checkRateLimit(opts, 1001).ok, true);
    const blocked = checkRateLimit(opts, 1002);
    assert.equal(blocked.ok, false);
    assert.equal(blocked.remaining, 0);
    assert.ok(blocked.retryAfterSeconds >= 1);
  } finally {
    for (const k of Object.keys(require.cache)) if (k.startsWith(tmp)) delete require.cache[k];
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('create-order route returns 429 with Retry-After when rate limited', async () => {
  const restore = envBackup();
  const { mod, cleanup } = loadRoute('app/api/create-order/route.ts', ({ write }) => {
    // minimal deps; route should rate-limit before using them for this test
    write('order-validation.js', "exports.createOrderSchema = { safeParse: (v) => ({ success: true, data: v }) };");
    write('admin.js', "exports.getServerEnv = () => ({ url: 'https://example.supabase.co', serviceKey: 'service-role-test-key', anonKey: 'anon' });");
    write('order-pricing.js', "exports.getDeliveryFee = () => 20; exports.computeOrderTotal = () => ({ total: 1, deliveryFee: 20, subtotal: 1, discount: 0 });");
    write('rate-limit.js', "exports.getClientIp = () => '1.2.3.4'; exports.checkRateLimit = () => ({ ok: false, remaining: 0, resetAt: Date.now()+60000, retryAfterSeconds: 42 });");
    return [
      ['@/lib/validation/order', './order-validation.js'],
      ['@/lib/supabase/admin', './admin.js'],
      ['@/lib/order-pricing', './order-pricing.js'],
      ['@/lib/server/rate-limit', './rate-limit.js'],
    ];
  });
  try {
    const res = await mod.POST(req({ request_id: '11111111-1111-4111-8111-111111111111', items: [{ id: '22222222-2222-4222-8222-222222222222', qty: 1 }], fulfillment_type: 'delivery', policy_accepted: true }, { 'x-forwarded-for': '1.2.3.4' }));
    const json = await res.json();
    assert.equal(res.status, 429);
    assert.match(json.error, /Too many checkout attempts/i);
    assert.equal(res.headers.get('Retry-After'), '42');
  } finally { cleanup(); restore(); }
});

test('storefront banner theme mapping supports gold/blood/dark/vyapione', () => {
  const storefront = read('components/storefront/Storefront.tsx');
  const css = read('components/storefront/storefront.css');
  const admin = read('app/admin/promotions/page.tsx');

  // all four themes selectable/supported
  assert.match(admin, /"gold"\s*\|\s*"blood"\s*\|\s*"dark"\s*\|\s*"vyapione"/);
  assert.match(admin, /<option value="vyapione">/);

  // storefront maps all non-default themes
  assert.match(storefront, /b\.theme === "blood" \? "blood"/);
  assert.match(storefront, /b\.theme === "dark" \? "dark"/);
  assert.match(storefront, /b\.theme === "vyapione" \? "vyapione"/);

  // css has theme rules (gold uses base .announcement)
  assert.match(css, /\.storefront-legacy \.announcement\.blood\s*\{/);
  assert.match(css, /\.storefront-legacy \.announcement\.dark\s*\{/);
  assert.match(css, /\.storefront-legacy \.announcement\.vyapione\s*\{/);
  assert.match(css, /\.storefront-legacy \.announcement\.vyapione \.ann-kicker/);
  assert.match(css, /#91e6ad/);
});
