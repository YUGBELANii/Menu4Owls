const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const ts = require('typescript');

const ROOT = path.join(__dirname, '..');

function loadProductDrop() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'owlz-product-drop-'));
  const source = fs.readFileSync(path.join(ROOT, 'lib/product-drop.ts'), 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: 'product-drop.ts',
  }).outputText;
  const output = path.join(tmp, 'product-drop.js');
  fs.writeFileSync(output, js);
  return {
    ...require(output),
    cleanup() {
      for (const key of Object.keys(require.cache)) {
        if (key.startsWith(tmp)) delete require.cache[key];
      }
      fs.rmSync(tmp, { recursive: true, force: true });
    },
  };
}

test('Today's Drop includes products created inside the 48-hour window', () => {
  const drop = loadProductDrop();
  const now = Date.parse('2026-12-14T18:00:00.000Z');
  try {
    const products = [
      { id: 'new', created_at: '2026-12-13T18:00:00.000Z' },
      { id: 'almost-expired', created_at: '2026-12-12T18:00:00.001Z' },
    ];
    assert.deepEqual(drop.getTodaysDropProducts(products, now).map((p) => p.id), ['new', 'almost-expired']);
  } finally {
    drop.cleanup();
  }
});

test('a product expires at exactly 48 hours after creation', () => {
  const drop = loadProductDrop();
  const now = Date.parse('2026-12-14T18:00:00.000Z');
  try {
    const products = [
      { id: 'expires-now', created_at: '2026-12-12T18:00:00.000Z' },
      { id: 'still-active', created_at: '2026-12-12T18:00:00.001Z' },
    ];
    assert.deepEqual(drop.getTodaysDropProducts(products, now).map((p) => p.id), ['still-active']);
  } finally {
    drop.cleanup();
  }
});

test('future, missing, and invalid creation timestamps are not featured', () => {
  const drop = loadProductDrop();
  const now = Date.parse('2026-12-14T18:00:00.000Z');
  try {
    const products = [
      { id: 'future', created_at: '2026-12-14T18:00:01.000Z' },
      { id: 'missing' },
      { id: 'invalid', created_at: 'not-a-date' },
      { id: 'old', created_at: '2026-12-12T17:59:59.999Z' },
    ];
    assert.deepEqual(drop.getTodaysDropProducts(products, now), []);
  } finally {
    drop.cleanup();
  }
});

test('Today's Drop orders active products newest first', () => {
  const drop = loadProductDrop();
  const now = Date.parse('2026-12-14T18:00:00.000Z');
  try {
    const products = [
      { id: 'older', created_at: '2026-12-13T10:00:00.000Z' },
      { id: 'newest', created_at: '2026-12-14T17:00:00.000Z' },
      { id: 'middle', created_at: '2026-12-14T12:00:00.000Z' },
    ];
    assert.deepEqual(drop.getTodaysDropProducts(products, now).map((p) => p.id), ['newest', 'middle', 'older']);
  } finally {
    drop.cleanup();
  }
});
