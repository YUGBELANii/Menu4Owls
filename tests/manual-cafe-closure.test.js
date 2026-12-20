const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("manual cafe closure is enforced by the authoritative store-status RPC", () => {
  const migration = read("supabase/migrations/20261220000100_manual_cafe_closure_owner_reopen.sql");
  const checkout = read("app/api/create-order/route.ts");
  assert.match(migration, /manual_closed boolean not null default false/);
  assert.match(migration, /set manual_closed = true/);
  assert.match(migration, /if s\.manual_closed then[\s\S]*?is_open := false/);
  assert.match(checkout, /rpc\/get_store_status/);
  assert.match(checkout, /if \(!storeStatus\.is_open\)/);
});

test("only the designated owner can clear the manual cafe closure", () => {
  const route = read("app/api/admin-content/route.ts");
  assert.match(route, /const adminUser = await getAdminUser\(req\)/);
  assert.match(route, /body\.action === "open" && adminUser\.email !== "rajbelani449@gmail\.com"/);
  assert.match(route, /update\(\{ manual_closed: manualClosed/);
});

test("admin UI only offers reopening to the designated owner", () => {
  const page = read("app/admin/store-status/page.tsx");
  assert.match(page, /sessionEmail\.trim\(\)\.toLowerCase\(\) === "rajbelani449@gmail\.com"/);
  assert.match(page, /setManualStoreState\("open"\)/);
  assert.match(page, /Only the designated owner can reopen the cafe/);
});
