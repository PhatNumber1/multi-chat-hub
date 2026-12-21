// Profiles, Move things, your own tabs and clips: the parts that work without a page.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = { MCH: {} };
vm.createContext(ctx);
for (const f of ['laycore', 'look', 'clips']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/' + f + '.js'), 'utf8'), ctx);
const { layCore: C, look: K, clipCore: Q } = ctx.MCH;
const plain = (o) => JSON.parse(JSON.stringify(o));
const start = () => ({ d: 'col', k: [{ id: 'live' }, { d: 'row', k: [{ id: 'chat', s: 0.6 }, { id: 'act', s: 0.4 }] }, { id: 'send' }] });

test('a piece snaps beside another, to a window edge, and stacks', () => {
  assert.deepEqual(plain(C.leaves(C.move(start(), ['live'], 'chat', 'bottom'))), ['chat', 'live', 'act', 'send']);
  const edge = plain(C.move(start(), ['act'], '', 'left'));
  assert.equal(edge.d, 'row');
  assert.equal(edge.k[0].id, 'act');
  const st = plain(C.move(start(), ['act'], 'chat', 'tabs'));
  assert.deepEqual(st.k[1].g, ['chat', 'act']);
  assert.equal(st.k[1].on, 'act');
  const out = plain(C.move(st, ['chat'], 'send', 'top'));
  assert.deepEqual(C.leaves(out).slice().sort(), ['act', 'chat', 'live', 'send']);
  assert.ok(!JSON.stringify(out).includes('"g"'));
});

test('no piece is ever lost or doubled, whatever is dragged where', () => {
  let t = start(), n = 7;
  const all = ['act', 'chat', 'live', 'send'], rnd = (k) => (n = (n * 16807) % 2147483647) % k;
  for (let i = 0; i < 500; i++) {
    const id = all[rnd(4)], to = ['', ...all.filter((x) => x !== id)][rnd(4)];
    t = C.move(t, [id], to, ['left', 'right', 'top', 'bottom', 'tabs'][rnd(5)]);
    assert.deepEqual(plain(C.leaves(t)).sort(), all);
  }
});

test('a damaged layout or tab never gets through', () => {
  for (const layout of [null, 5, { on: true, t: 'x' }, { on: true, t: { id: '<b>' } }, { on: true, t: { d: 'row', k: [{ id: 'chat' }, { id: 'chat' }] } }]) {
    const s = K.sanitize({ layout }), l = s.layout.t ? plain(C.leaves(s.layout.t)) : [];
    assert.equal(new Set(l).size, l.length);
    assert.ok(l.every((x) => C.PIECE.test(x)));
  }
  const s = plain(K.sanitize({ boards: [{ id: 'b1', name: 'Mine', b: [{ k: 'clip', l: 'Go', o: '', c: 'red;}' }] }, { id: 'nope!', name: 'x' }, null] }));
  assert.equal(s.boards.length, 1);
  assert.equal(s.boards[0].b[0].c, '');
});

test('profiles: three to start with, and shared things stay shared', () => {
  const b = plain(C.book(null));
  assert.deepEqual(b.list.map((p) => p.name), ['Default', 'Profile 1', 'Profile 2', 'Profile 3']);
  assert.equal(C.book({ cur: 'zz', list: [{ id: 'p0', name: 'A' }, { id: 'p0', name: 'B' }, { id: '../x', name: 'C' }] }).list.length, 1);
  const now = K.sanitize({ accounts: [], size: 14, demo: true }), saved = K.sanitize({ size: 20, demo: false });
  const m = C.mix(now, saved);
  assert.equal(m.size, 20);
  assert.equal(m.demo, true);
  assert.ok(!('accounts' in C.own(now)));
});

test('clip names and folders are safe file names', () => {
  const d = new Date(2026, 11, 5, 16, 7);
  assert.equal(Q.nameOf(d), 'Clip 4-07 PM');
  assert.equal(Q.nameOf(new Date(2026, 0, 1, 0, 3)), 'Clip 12-03 AM');
  assert.equal(Q.subOf('day', d), '2026-12-05');
  assert.equal(Q.subOf('game', d, 'Half-Life: Alyx / VR?..'), 'Half-Life Alyx VR');
  assert.equal(Q.subOf('game', d, ''), 'No game');
  assert.equal(Q.subOf('none', d, 'x'), '');
  assert.equal(Q.words(90), '1 min 30 sec');
  assert.equal(K.sanitize({ clip: { dir: '\\\\server\\x' } }).clip.dir, '');
  assert.equal(K.sanitize({ clip: { dir: 'E:\\Clips' } }).clip.dir, 'E:\\Clips');
});

test('only mods and you can ask for a clip in chat', () => {
  const m = (text, ...roles) => ({ parts: [{ text }], roles });
  assert.equal(Q.isAsk(m('!clip', 'moderator')), true);
  assert.equal(Q.isAsk(m(' !CLIP ', 'broadcaster')), true);
  assert.equal(Q.isAsk(m('!clip', 'vip')), false);
  assert.equal(Q.isAsk(m('!clips', 'moderator')), false);
});

test('a row dropped into a row keeps the sizes of the others', () => {
  const t = plain(C.move({ d: 'row', k: [{ id: 'chat', s: 7 }, { id: 'act', s: 3 }] }, ['watch'], 'act', 'right', 'watch', 0.28));
  assert.deepEqual(t.k.map((k) => k.id), ['chat', 'act', 'watch']);
  assert.equal(t.k[0].s, 7);
  assert.ok(Math.abs(t.k[1].s + t.k[2].s - 3) < 1e-9);
});
test('moving past a neighbour in the same row keeps every size', () => {
  const row = { d: 'row', k: [{ id: 'watch', s: 0.28 }, { id: 'chat', s: 0.36 }, { id: 'act', s: 0.36 }] };
  assert.deepEqual(plain(C.move(row, ['chat'], 'act', 'right')), { d: 'row', k: [{ id: 'watch', s: 0.28 }, { id: 'act', s: 0.36 }, { id: 'chat', s: 0.36 }] });
});
