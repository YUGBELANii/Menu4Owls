const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const ts = require('typescript');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

function loadTsModule(relPath) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'owlz-auth-'));
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tmp, 'node_modules'), 'dir');
  const out = path.join(tmp, 'mod.js');
  const source = fs.readFileSync(path.join(ROOT, relPath), 'utf8').replaceAll('@/lib/supabase/admin', './admin.js');
  fs.writeFileSync(path.join(tmp, 'admin.js'), `exports.getServerEnv = () => ({ url: process.env.SUPABASE_URL || 'https://example.supabase.co', anonKey: process.env.SUPABASE_ANON_KEY || 'anon', serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || 'service' });`);
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true }, fileName: path.basename(relPath) }).outputText;
  fs.writeFileSync(out, js);
  for (const k of Object.keys(require.cache)) if (k.startsWith(tmp)) delete require.cache[k];
  const mod = require(out);
  return { mod, cleanup() { for (const k of Object.keys(require.cache)) if (k.startsWith(tmp)) delete require.cache[k]; fs.rmSync(tmp, { recursive: true, force: true }); } };
}

function envBackup() {
  const keys = ['SUPABASE_URL','SUPABASE_ANON_KEY','SUPABASE_SERVICE_ROLE_KEY','ADMIN_NOTIFICATION_EMAILS'];
  const prev = {}; for (const k of keys) prev[k] = process.env[k];
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_ANON_KEY = 'anon-key';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key';
  process.env.ADMIN_NOTIFICATION_EMAILS = 'rajbelani449@gmail.com,yashbelani8777@gmail.com';
  return () => { for (const k of keys) { if (prev[k] === undefined) delete process.env[k]; else process.env[k] = prev[k]; } };
}

function makeReq(token) {
  return { headers: { get: (k) => k.toLowerCase() === 'authorization' ? `Bearer ${token}` : null } };
}

async function withMockedFetch(userPayload, status = 200, fn) {
  const old = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: status >= 200 && status < 300, status, async json() { return userPayload; } });
  try { return await fn(); } finally { globalThis.fetch = old; }
}

test('admin-auth accepts both authorized emails (confirmed)', async () => {
  const restore = envBackup();
  const { mod, cleanup } = loadTsModule('lib/server/admin-auth.ts');
  try {
    await withMockedFetch({ id: 'u1', email: 'rajbelani449@gmail.com', email_confirmed_at: '2026-01-01T00:00:00Z' }, 200, async () => {
      const user = await mod.getAdminUser(makeReq('token-1'));
      assert.deepEqual(user, { id: 'u1', email: 'rajbelani449@gmail.com' });
    });
    await withMockedFetch({ id: 'u2', email: 'YASHBELANI8777@GMAIL.COM', email_confirmed_at: '2026-01-01T00:00:00Z' }, 200, async () => {
      const user = await mod.getAdminUser(makeReq('token-2'));
      assert.deepEqual(user, { id: 'u2', email: 'yashbelani8777@gmail.com' });
    });
  } finally { cleanup(); restore(); }
});

test('admin-auth rejects any other email', async () => {
  const restore = envBackup();
  const { mod, cleanup } = loadTsModule('lib/server/admin-auth.ts');
  try {
    await withMockedFetch({ id: 'u3', email: 'someoneelse@example.com', email_confirmed_at: '2026-01-01T00:00:00Z' }, 200, async () => {
      const user = await mod.getAdminUser(makeReq('token-3'));
      assert.equal(user, null);
    });
  } finally { cleanup(); restore(); }
});

test('admin-auth rejects unconfirmed account', async () => {
  const restore = envBackup();
  const { mod, cleanup } = loadTsModule('lib/server/admin-auth.ts');
  try {
    await withMockedFetch({ id: 'u1', email: 'rajbelani449@gmail.com', email_confirmed_at: null }, 200, async () => {
      const user = await mod.getAdminUser(makeReq('token-1'));
      assert.equal(user, null);
    });
  } finally { cleanup(); restore(); }
});

test('admin-auth fails closed when authorization env is missing or arbitrary', async () => {
  const { mod, cleanup } = loadTsModule('lib/server/admin-auth.ts');
  try {
    await withMockedFetch({ id: 'u1', email: 'rajbelani449@gmail.com', email_confirmed_at: '2026-01-01T00:00:00Z' }, 200, async () => {
      process.env.SUPABASE_URL = 'https://example.supabase.co';
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      delete process.env.ADMIN_NOTIFICATION_EMAILS;
      assert.equal(await mod.getAdminUser(makeReq('token-1')), null);

      process.env.ADMIN_NOTIFICATION_EMAILS = 'someoneelse@example.com';
      assert.equal(await mod.getAdminUser(makeReq('token-1')), null);

      process.env.ADMIN_NOTIFICATION_EMAILS = 'rajbelani449@gmail.com,yashbelani8777@gmail.com,extra@example.com';
      assert.equal(await mod.getAdminUser(makeReq('token-1')), null);
    });
  } finally { cleanup(); delete process.env.SUPABASE_URL; delete process.env.SUPABASE_ANON_KEY; delete process.env.ADMIN_NOTIFICATION_EMAILS; }
});

test('admin-auth rejects missing/invalid token', async () => {
  const restore = envBackup();
  const { mod, cleanup } = loadTsModule('lib/server/admin-auth.ts');
  try {
    const noToken = await mod.getAdminUser({ headers: { get: () => '' } });
    assert.equal(noToken, null);
    await withMockedFetch({ message: 'invalid' }, 401, async () => {
      const user = await mod.getAdminUser(makeReq('bad-token'));
      assert.equal(user, null);
    });
  } finally { cleanup(); restore(); }
});

test('shared AdminAuthGate verifies admin access and AdminShell remains presentational', () => {
  const gate = read('components/admin/AdminAuthGate.tsx');
  const shell = read('components/admin/AdminShell.tsx');
  const layout = read('app/admin/layout.tsx');
  assert.match(gate, /\\/api\\/admin-content\\?type=settings/);
  assert.match(gate, /Access denied/);
  assert.match(gate, /if \\(authState === "loading"\\)/);
  assert.match(gate, /onAuthStateChange/);
  assert.match(layout, /AdminAuthGate/);
  assert.match(shell, /useAdminAuth/);
  assert.doesNotMatch(shell, /getSession|onAuthStateChange|Loading admin/);
});

test('notifications-admin uses shared getAdminUser and keeps cron secret separate/fail-closed', () => {
  const route = read('app/api/notifications-admin/route.ts');
  assert.match(route, /import \{ getAdminUser \} from "@\/lib\/server\/admin-auth"/);
  assert.match(route, /hasValidCronSecret/);
  assert.match(route, /timingSafeEqual/);
  assert.match(route, /const automatic = hasValidCronSecret\(req\)/);
  assert.match(route, /if \(!automatic\) \{[\s\S]*getAdminUser\(req\)/);
  assert.doesNotMatch(route, /async function authorize\(req: Request\)/);
  assert.doesNotMatch(route, /process\.env\.ADMIN_NOTIFICATION_EMAILS\.split/);
});

function loadRoute(tsRelPath, replacementsBuilder) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'owlz-admin-'));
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

test('protected admin-content operations reject unauthorized requests', async () => {
  const restore = envBackup();
  const { mod, cleanup } = loadRoute('app/api/admin-content/route.ts', ({ write }) => {
    write('admin-auth.js', 'exports.isAdminRequest = async () => false; exports.getAdminUser = async () => null;');
    write('admin.js', "exports.getServiceSupabase = () => { throw new Error('no db'); }; exports.getAnonServerSupabase = () => { throw new Error('no db'); }; exports.getServerEnv = () => ({ url: 'https://example.supabase.co', anonKey: 'anon', serviceKey: 'service' });");
    write('order-pricing.js', "exports.computeOrderTotal = () => ({ total: 0, deliveryFee: 0, subtotal: 0, discount: 0 });");
    return [['@/lib/server/admin-auth','./admin-auth.js'], ['@/lib/supabase/admin','./admin.js'], ['@/lib/order-pricing','./order-pricing.js']];
  });
  try {
    const getReq = (url) => ({ method: 'GET', headers: { get: () => null }, url });
    const postReq = (body) => ({ method: 'POST', headers: { get: () => null }, json: async () => body });
    for (const url of ['https://x.test/api/admin-content?type=orders','https://x.test/api/admin-content?type=products','https://x.test/api/admin-content?type=settings','https://x.test/api/admin-content?type=manage-banners']) {
      const res = await mod.GET(getReq(url));
      assert.equal(res.status, 403, url);
    }
    const mut = await mod.POST(postReq({ type: 'product', name: 'X', price: 1 }));
    assert.equal(mut.status, 403);
  } finally { cleanup(); restore(); }
});
