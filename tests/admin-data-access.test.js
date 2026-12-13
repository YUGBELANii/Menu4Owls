const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const ts = require('typescript');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

function loadRoute(tsRelPath, replacementsBuilder) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'owlz-admin-data-'));
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tmp, 'node_modules'), 'dir');
  const write = (name, content) => { const p = path.join(tmp, name); fs.writeFileSync(p, content); return p; };
  write('next-server.js', `class MockNextResponse { constructor(body, init = {}) { this.status = init.status || 200; this._body = body; this.headers = new Map(Object.entries(init.headers || {})); } async json(){return JSON.parse(this._body);} static json(obj, init={}){return new MockNextResponse(JSON.stringify(obj), init);} } exports.NextResponse = MockNextResponse;`);
  const replacements = replacementsBuilder({ tmp, write });
  let source = fs.readFileSync(path.join(ROOT, tsRelPath), 'utf8');
  for (const [from,to] of [['next/server','./next-server.js'], ...replacements]) source = source.replaceAll(from,to);
  const out = path.join(tmp, 'route.js');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true }, fileName: path.basename(tsRelPath) }).outputText;
  fs.writeFileSync(out, js);
  for (const k of Object.keys(require.cache)) if (k.startsWith(tmp)) delete require.cache[k];
  return { mod: require(out), cleanup() { for (const k of Object.keys(require.cache)) if (k.startsWith(tmp)) delete require.cache[k]; fs.rmSync(tmp,{recursive:true,force:true}); } };
}

function makeGet(url, headers = {}) {
  return { method: 'GET', url, headers: { get: (k) => headers[k.toLowerCase()] || headers[k] || null } };
}

test('dashboard and finance endpoints reject unauthorized users', async () => {
  const { mod, cleanup } = loadRoute('app/api/admin-content/route.ts', ({ write }) => {
    write('admin-auth.js', 'exports.isAdminRequest = async () => false; exports.getAdminUser = async () => null;');
    write('admin.js', "exports.getServiceSupabase = () => { throw new Error('no db'); }; exports.getAnonServerSupabase = () => { throw new Error('no db'); }; exports.getServerEnv = () => ({ url: 'https://example.supabase.co', anonKey: 'anon', serviceKey: 'service' });");
    write('order-pricing.js', "exports.computeOrderTotal = () => ({ total: 0, deliveryFee: 0, subtotal: 0, discount: 0 });");
    return [['@/lib/server/admin-auth','./admin-auth.js'], ['@/lib/supabase/admin','./admin.js'], ['@/lib/order-pricing','./order-pricing.js']];
  });
  try {
    for (const url of [
      'https://x.test/api/admin-content?type=dashboard-metrics',
      'https://x.test/api/admin-content?type=finance-report&from=2026-01-01&to=2026-01-31',
    ]) {
      const res = await mod.GET(makeGet(url));
      assert.equal(res.status, 403, url);
    }
  } finally { cleanup(); }
});

test('authorized admin receives dashboard metrics and client identity is not trusted', async () => {
  const calls = [];
  const { mod, cleanup } = loadRoute('app/api/admin-content/route.ts', ({ write }) => {
    write('admin-auth.js', "exports.isAdminRequest = async (req) => req.headers.get('authorization') === 'Bearer good-token'; exports.getAdminUser = async () => null;");
    write('admin.js', `
exports.getServerEnv = () => ({ url: 'https://example.supabase.co', anonKey: 'anon', serviceKey: 'service' });
exports.getAnonServerSupabase = () => ({});
exports.getServiceSupabase = () => {
  function table(name) {
    const q = { _table:name, _filters:[], _select:null, select(cols, opts){ q._select={cols,opts}; return q; }, eq(col,val){ q._filters.push(['eq',col,val]); return q; }, in(col,val){ q._filters.push(['in',col,val]); return q; }, order(){ return q; }, range(from,to){
      globalThis.__dbCalls.push({ table:name, from, to, filters:[...q._filters], select:q._select });
      if (name === 'orders' && q._select?.cols === 'total') {
        // revenue query
        return Promise.resolve({ data: from === 0 ? [{total:100},{total:50}] : [], error: null });
      }
      return Promise.resolve({ data: [], error: null });
    } };
    // count queries resolve via awaited select() with head:true
    q.then = (resolve) => {
      globalThis.__dbCalls.push({ table:name, filters:[...q._filters], select:q._select, count:true });
      const counts = { orders: 10, products: 5, customer_notification_preferences: 3, push_subscriptions: 2 };
      let count = counts[name] ?? 0;
      // adjust by filter
      const statusEq = q._filters.find(f=>f[0]==='eq'&&f[1]==='status');
      const pref = q._filters.find(f=>f[0]==='eq'&&f[1]==='preference');
      const avail = q._filters.find(f=>f[0]==='eq'&&f[1]==='available');
      const active = q._filters.find(f=>f[0]==='eq'&&f[1]==='active');
      const inStatus = q._filters.find(f=>f[0]==='in'&&f[1]==='status');
      if (statusEq?.[2]==='pending') count=2;
      if (statusEq?.[2]==='completed') count=4;
      if (inStatus) count=1;
      if (avail) count=4;
      if (pref?.[2]==='accepted') count=7;
      if (pref?.[2]==='refused') count=2;
      if (active) count=3;
      return Promise.resolve({ count, error: null }).then(resolve);
    };
    return q;
  }
  return { from: table };
}
`);
    write('order-pricing.js', "exports.computeOrderTotal = () => ({ total: 0, deliveryFee: 0, subtotal: 0, discount: 0 });");
    return [['@/lib/server/admin-auth','./admin-auth.js'], ['@/lib/supabase/admin','./admin.js'], ['@/lib/order-pricing','./order-pricing.js']];
  });
  globalThis.__dbCalls = calls;
  try {
    // client-provided identity is ignored; only bearer token matters
    const res = await mod.GET(makeGet('https://x.test/api/admin-content?type=dashboard-metrics&email=hacker@example.com&role=admin', { authorization: 'Bearer good-token' }));
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.metrics.ordersTotal, 10);
    assert.equal(json.metrics.pending, 2);
    assert.equal(json.metrics.completed, 4);
    assert.equal(json.metrics.cancelled, 1);
    assert.equal(json.metrics.productsTotal, 5);
    assert.equal(json.metrics.productsAvailable, 4);
    assert.equal(json.metrics.revenue, 150);
    assert.equal(json.metrics.avgOrder, 75);
    assert.equal(json.metrics.notifAccepted, 7);
    assert.equal(json.metrics.notifRefused, 2);
    assert.equal(json.metrics.notifSubscribed, 3);
  } finally { delete globalThis.__dbCalls; cleanup(); }
});

test('authorized admin receives finance report and date filters are validated', async () => {
  const { mod, cleanup } = loadRoute('app/api/admin-content/route.ts', ({ write }) => {
    write('admin-auth.js', "exports.isAdminRequest = async () => true;");
    write('admin.js', `
exports.getServerEnv = () => ({ url: 'https://example.supabase.co', anonKey: 'anon', serviceKey: 'service' });
exports.getAnonServerSupabase = () => ({});
exports.getServiceSupabase = () => ({
  from(name) {
    const q = { _filters:[], select(){ return q; }, order(){ return q; }, gte(col,val){ q._filters.push(['gte',col,val]); return q; }, lt(col,val){ q._filters.push(['lt',col,val]); return q; }, range(from){
      globalThis.__financeQuery = q;
      if (from === 0) return Promise.resolve({ data: [
        { id:'1', status:'completed', total:100, source:'whatsapp', created_at:'2026-01-02T00:00:00Z' },
        { id:'2', status:'pending', total:999, source:'phone', created_at:'2026-01-02T00:00:00Z' },
        { id:'3', status:'completed', total:50, source:'whatsapp', created_at:'2026-01-03T00:00:00Z' },
      ], error:null });
      return Promise.resolve({ data: [], error: null });
    }};
    return q;
  }
});
`);
    write('order-pricing.js', "exports.computeOrderTotal = () => ({ total: 0, deliveryFee: 0, subtotal: 0, discount: 0 });");
    return [['@/lib/server/admin-auth','./admin-auth.js'], ['@/lib/supabase/admin','./admin.js'], ['@/lib/order-pricing','./order-pricing.js']];
  });
  try {
    const bad = await mod.GET(makeGet('https://x.test/api/admin-content?type=finance-report&from=2026-13-40'));
    assert.equal(bad.status, 400);

    const badRange = await mod.GET(makeGet('https://x.test/api/admin-content?type=finance-report&from=2026-02-01&to=2026-01-01'));
    assert.equal(badRange.status, 400);

    const res = await mod.GET(makeGet('https://x.test/api/admin-content?type=finance-report&from=2026-01-01&to=2026-01-31', { authorization: 'Bearer good-token' }));
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.report.completedCount, 2);
    assert.equal(json.report.totalCount, 3);
    assert.equal(json.report.revenue, 150);
    assert.deepEqual(json.report.sources, [{ label: 'whatsapp', total: 150 }]);
    const q = globalThis.__financeQuery;
    assert.ok(q._filters.some(f => f[0] === 'gte' && f[1] === 'created_at'));
    assert.ok(q._filters.some(f => f[0] === 'lt' && f[1] === 'created_at'));
  } finally { delete globalThis.__financeQuery; cleanup(); }
});

test('product image upload rejects unauthorized users and invalid files', async () => {
  const { mod, cleanup } = loadRoute('app/api/admin-upload/route.ts', ({ write }) => {
    write('admin-auth.js', "exports.getAdminUser = async (req) => req.headers.get('authorization') === 'Bearer good-token' ? { id:'u1', email:'rajbelani449@gmail.com' } : null;");
    write('admin.js', "exports.getServiceSupabase = () => ({ storage: { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: () => ({ data: { publicUrl: 'https://example.supabase.co/storage/v1/object/public/menu-images/x.jpg' } }) }) } });");
    return [['@/lib/server/admin-auth','./admin-auth.js'], ['@/lib/supabase/admin','./admin.js']];
  });
  try {
    const fdBad = new FormData();
    fdBad.append('file', new Blob(['hello'], { type: 'text/plain' }), 'x.txt');
    const noAuth = await mod.POST({ headers: { get: () => null }, formData: async () => fdBad });
    assert.equal(noAuth.status, 403);

    const badType = await mod.POST({ headers: { get: (k) => k.toLowerCase()==='authorization' ? 'Bearer good-token' : null }, formData: async () => fdBad });
    assert.equal(badType.status, 400);

    const big = new FormData();
    big.append('file', new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' }));
    const tooBig = await mod.POST({ headers: { get: (k) => k.toLowerCase()==='authorization' ? 'Bearer good-token' : null }, formData: async () => big });
    assert.equal(tooBig.status, 400);

    const okFd = new FormData();
    okFd.append('file', new File([new Uint8Array([1,2,3])], 'ok.png', { type: 'image/png' }));
    const ok = await mod.POST({ headers: { get: (k) => k.toLowerCase()==='authorization' ? 'Bearer good-token' : null }, formData: async () => okFd });
    const json = await ok.json();
    assert.equal(ok.status, 200);
    assert.match(json.url, /menu-images/);
  } finally { cleanup(); }
});

test('storefront image rendering remains public-url based (no auth-gated image proxy)', () => {
  const storefront = read('components/storefront/Storefront.tsx');
  assert.match(storefront, /product\.image_url/);
  assert.match(storefront, /safeImageUrl/);
  assert.doesNotMatch(storefront, /\/api\/admin-upload/);
});
