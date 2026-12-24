// The compiled puzzles (run ./build.sh first) through the page's own Engine, with a stand-in canvas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Engine } from '../web/js/engine.js';
import { ICONS, ORDER, PUZZLES } from '../web/js/puzzles.js';

const web = new URL('../web/', import.meta.url);
const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'measureText' ? () => ({ width: 10 }) : k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8Array(4 * w * h) }) : () => {}) });
const canvas = () => ({ width: 0, height: 0, getContext: () => ctx });
globalThis.document = { createElement: canvas };
globalThis.window = globalThis; // the puzzles are compiled for the web only, and fetch their .wasm
globalThis.fetch = async (url) => new Response(readFileSync(new URL(url)), { headers: { 'Content-Type': 'application/wasm' } });

async function start(name) {
  const make = (await import(new URL(`wasm/${name}.js`, web))).default;
  const M = await make({});
  const e = new Engine(name, M, canvas(), {});
  e.instantAnim = true;
  return e;
}

for (const name of ORDER) {
  test(name, async (t) => {
    const e = await start(name);
    const small = e.presets()[0];

    await t.test('its default size is one it accepts', () => assert.equal(e.api.setId(PUZZLES[name].defaultParams), ''));
    await t.test('makes a game, and the same game again from its id', async () => {
      assert.equal(e.api.setId(small.params), '');
      e.api.newGame();
      const id = e.api.getId();
      assert.match(id, /^\d[^:]*:./);
      const other = await start(name);
      assert.equal(other.api.setId(id), '');
      other.api.newGame();
      assert.equal(other.api.getId(), id);
    });
    await t.test('draws, and solves', () => {
      e.loadColours((rgb) => rgb);
      e.api.size(400, 400, 1);
      e.api.redraw();
      assert.ok(e.off.width > 0);
      assert.equal(e.api.status(), 0);
      assert.equal(e.api.solve(), '');
      assert.equal(e.api.status(), 1);
      assert.equal(e.api.canUndo(), 1);
    });
    await t.test('a saved game comes back as it was', async () => {
      const saved = e.api.save(), other = await start(name);
      assert.equal(other.api.load(saved), '');
      assert.equal(other.api.getId(), e.api.getId());
      assert.equal(other.api.status(), 1);
      assert.notEqual(other.api.load('not a saved game'), '');
    });
    e.deactivateTimer();
  });
}

test('every puzzle has what the home screen shows', () => {
  assert.deepEqual([...ORDER].sort(), Object.keys(PUZZLES).sort());
  for (const name of ORDER) for (const x of [ICONS[name], PUZZLES[name].title, PUZZLES[name].tagline, PUZZLES[name].help]) assert.ok(x, name);
});

test('every file kept for offline use exists', () => {
  const src = readFileSync(new URL('sw.js', web), 'utf8');
  const files = new Function(`${src.slice(src.indexOf('const PUZZLES'), src.indexOf("self.addEventListener('install'"))}; return FILES;`)();
  assert.ok(files.length > 15);
  for (const f of files) assert.ok(existsSync(new URL(f, web)), f);
  for (const name of ORDER) assert.ok(files.includes(`wasm/${name}.wasm`), name);
  for (const f of files.filter((f) => f.startsWith('js/'))) {
    for (const [, dep] of readFileSync(new URL(f, web), 'utf8').matchAll(/(?:from |new URL\(|new Worker\()'\.\/([\w-]+\.js)'/g)) assert.ok(files.includes(`js/${dep}`), `${dep}, needed by ${f}, is not kept`);
  }
});
