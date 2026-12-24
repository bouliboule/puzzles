// Every puzzle in a real browser: it opens, draws, takes a move, undoes it and is solved by the menu. Needs ./build.sh first.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { open } from './browser.mjs';
import { ORDER, PUZZLES } from '../web/js/puzzles.js';

let site;
before(async () => { site = await open({ root: new URL('../web/', import.meta.url) }); });
after(() => site?.close());

const phone = (path = '/', options = {}) => site.page({ path, width: 390, height: 844, touch: true, ...options });
const ready = (page) => page.until(() => document.getElementById('busy').hidden && window.pzDebug.cur?.meta.label, 'the puzzle');
const menu = async (page, label) => {
  await page.click('#menu-btn');
  await page.run((label) => { [...document.querySelectorAll('.menu-item')].find((b) => b.textContent.trim().startsWith(label)).id = 'wanted'; }, label);
  await page.click('#wanted');
};
// How many different colours the board shows.
const colours = (page) => page.run(() => {
  const c = document.getElementById('board'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = new Set();
  for (let i = 0; i < d.length; i += 4) seen.add(d[i] << 16 | d[i + 1] << 8 | d[i + 2]);
  return seen.size;
});
// The app doesn't scroll sideways, it cuts off: so look at the elements themselves.
const cutOff = (page) => page.run(() => [...document.querySelectorAll('#board, .bar *, .card, .statusline')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).map((e) => e.id || e.className));
const canUndo = (page) => page.run(() => !document.getElementById('undo').disabled);
// Taps, then drags, from points all over the board until one of them is a move.
const move = async (page) => {
  const b = await page.run(() => { const r = document.getElementById('board').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  for (let i = 0; i < 60; i++) {
    const x = b.x + b.w * (0.12 + 0.76 * ((i * 0.618) % 1)), y = b.y + b.h * (0.12 + 0.76 * ((i * 0.414) % 1));
    await page.tap(x, y);
    if (await canUndo(page)) return;
    if (await page.run(() => !document.getElementById('keypad').hidden)) await page.click('#keypad button');
    if (await canUndo(page)) return;
    for (const [dx, dy] of [[70, 0], [0, 70]]) { await page.tap(x, y, x + dx, y + dy); if (await canUndo(page)) return; }
  }
  assert.fail('no tap or drag was a move');
};

for (const name of ORDER) {
  test(`${PUZZLES[name].title}: open, move, undo, solve`, async () => {
    const page = await phone(`/#${name}`);
    await ready(page);
    assert.equal(await page.text('#game-title'), PUZZLES[name].title);
    assert.ok(await colours(page) > 2, 'the board is drawn');
    assert.deepEqual(await cutOff(page), []);
    await move(page);
    await page.click('#undo');
    assert.equal(await page.run(() => document.getElementById('redo').disabled), false);
    if (await page.run(() => window.pzDebug.cur.engine.api.canSolve())) {
      await menu(page, 'Solve');
      await page.until(() => !document.getElementById('banner').hidden, 'the solved banner');
      assert.equal(await page.text('#banner-text'), 'Solved (with help)');
    }
    assert.deepEqual(page.errors, []);
    await page.close();
  });
}

test('a game is kept, and the list offers to continue it', async () => {
  const name = ORDER[0], page = await phone(), id = () => page.run(() => window.pzDebug.cur.engine.api.getId());
  assert.equal(await page.run(() => document.querySelectorAll('.card').length), ORDER.length);
  assert.deepEqual(await cutOff(page), []);
  await page.click(`[data-name=${name}]`);
  await ready(page);
  const game = await id();
  await move(page);
  await page.click('#back');
  await page.until(() => !document.getElementById('home').hidden, 'the list');
  assert.match(await page.text(`[data-name=${name}] .state`), /^Continue/);
  await page.reload();
  await page.click(`[data-name=${name}]`);
  await ready(page);
  assert.equal(await id(), game);
  assert.equal(await canUndo(page), true, 'the move is still there');
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('the three themes draw a different board', async () => {
  const page = await phone(`/#${ORDER[0]}`), backs = new Set();
  await ready(page);
  await menu(page, 'App settings');
  for (const theme of ['light', 'dark', 'eink']) {
    await page.choose('#s-theme', theme);
    assert.equal(await page.run(() => document.documentElement.dataset.theme), theme);
    backs.add(await page.run(() => document.getElementById('viewport').style.background));
    assert.ok(await colours(page) > 1, theme);
  }
  assert.equal(backs.size, 3);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('another size, and a game shared by its ID', async () => {
  const name = ORDER[0], page = await phone(`/#${name}`);
  await ready(page);
  const before = await page.run(() => window.pzDebug.cur.meta.params);
  await page.click('#title-btn');
  await page.run(() => { [...document.querySelectorAll('.menu-item')].find((b) => !b.querySelector('.check') && !/Custom/.test(b.textContent)).id = 'other'; });
  await page.click('#other');
  await page.until((p) => window.pzDebug.cur.meta.params != p && document.getElementById('busy').hidden, 'the other size', before);
  const id = await page.run(() => window.pzDebug.cur.engine.api.getId());
  const friend = await phone(`/#${name}`);
  await ready(friend);
  await menu(friend, 'Game ID');
  await friend.type('#gid-in', id, null);
  await friend.click('#gid-load');
  await friend.until((id) => window.pzDebug.cur.engine.api.getId() == id, 'the same game', id);
  assert.deepEqual([...page.errors, ...friend.errors], []);
  await Promise.all([page.close(), friend.close()]);
});

test('an update waits for a tap, also on the page of a first visit', async () => {
  const page = await phone();
  await page.run(() => { window.sameVisit = true; });
  await page.until(() => navigator.serviceWorker.controller, 'the service worker');
  site.changed['/sw.js'] = readFileSync(new URL('../web/sw.js', import.meta.url), 'utf8').replace("'dev'", "'next'");
  try {
    await page.run(() => navigator.serviceWorker.ready.then((r) => r.update()).then(() => true));
    await page.until(() => /tap to reload/.test(document.getElementById('toast').textContent), 'the offer');
    assert.equal(await page.run(() => window.sameVisit), true, 'nothing reloads before the tap');
    await page.click('#toast');
    await page.until(() => !window.sameVisit && document.readyState == 'complete', 'the reload');
    assert.deepEqual(await page.run(() => caches.keys()), ['puzzles-next']);
  } finally { site.changed = {}; }
  await page.close();
});

test('without a network, the app opens and makes a new game', async () => {
  const page = await phone();
  await page.run(() => { window.sameVisit = true; });
  await page.until(() => navigator.serviceWorker.controller, 'the service worker');
  await new Promise((done) => setTimeout(done, 300));
  assert.equal(await page.run(() => window.sameVisit), true, 'a first visit does not reload the page under a game');
  site.offline = true;
  try {
    await page.reload();
    await page.click(`[data-name=${ORDER[1]}]`);
    await ready(page);
    assert.ok(await colours(page) > 2);
  } finally { site.offline = false; }
  await page.close();
});
