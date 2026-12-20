const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = { MCH: {}, setTimeout: (fn, ms) => ctx.clock(fn, ms), clearTimeout: (id) => ctx.timers.delete(id), Date };
ctx.timers = new Map();
let n = 0;
ctx.clock = (fn, ms) => { ctx.timers.set(++n, { fn, ms }); if (ms === 1) setImmediate(() => { const t = ctx.timers.get(n); if (t) { ctx.timers.delete(n); t.fn(); } }); return n; };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/raid.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/golive.js'), 'utf8'), ctx);
const { Raid, range, choose } = ctx.MCH.raidCore, accept = ctx.MCH.acceptGoLive;

const ch = (id, viewers, more) => Object.assign({ user_id: id, user_login: id, user_name: id.toUpperCase(), viewer_count: viewers, game_id: 'g1', game_name: 'Chess', language: 'en', type: 'live' }, more);
function setup(o = {}) {
  ctx.timers.clear();
  const w = { calls: [], saved: [], stops: 0, time: 1000000, mine: ch('me', 20), live: o.live || [ch('a', 22)], line: true, streaming: true };
  const api = {
    stream: async (id) => (id === 'me' ? w.mine : w.live.find((s) => s.user_id === id) || null),
    liveStreams: async (f) => { if (w.searchError) throw new Error(w.searchError); w.calls.push(f); return { data: f.gameId === 'g1' ? w.live.filter((s) => !f.language || s.language === f.language).sort((a, b) => b.viewer_count - a.viewer_count) : (o.far || []), cursor: null }; },
    topGames: async () => ({ data: [{ id: 'g1' }, { id: 'g2' }], cursor: null }),
    startRaid: async (to) => { w.raided = to; if (w.raidError) throw Object.assign(new Error('no'), w.raidError); },
    cancelRaid: async () => { w.cancelled = true; if (w.cancelError) throw Object.assign(new Error('no'), w.cancelError); },
  };
  Object.assign(api, o.api || {});
  w.prefs = o.prefs || {};
  w.r = new Raid({ prefs: () => w.prefs, api, me: 'me', obs: { isStreaming: async () => w.streaming, stop: async () => { w.stops++; if (w.stopError) throw new Error(w.stopError); } }, lineReady: () => w.line, history: () => w.saved, save: (h) => { w.saved = h; }, now: () => w.time, rng: () => 0, pauseMs: 1 });
  w.fire = async (ms) => { for (const [id, t] of [...ctx.timers]) if (t.ms === ms) { ctx.timers.delete(id); t.fn(); } await new Promise((r) => setImmediate(r)); };
  w.news = (to) => w.r.onRaid({ from_broadcaster_user_id: 'me', to_broadcaster_user_id: to, to_broadcaster_user_name: to.toUpperCase() });
  return w;
}

test('sizes and choosing', () => {
  assert.deepEqual([...range(20, 0.5)], [10, 30]);
  assert.deepEqual([...range(0, 1)], [0, 2]);
  const list = [ch('far', 500), ch('near', 25), ch('same', 28, { same: true })];
  assert.equal(choose(list, 20, () => 0).user_id, 'same');
  assert.equal(choose([ch('far', 500)], 20, () => 0), null);
  assert.equal(choose([ch('far', 500)], 20, () => 0, 2).user_id, 'far');
});

test('find shows a name and raids nobody until you approve exactly that name', async () => {
  const w = setup({ live: [ch('me', 20), ch('a', 22), ch('b', 24)] });
  await w.r.find();
  assert.equal(w.r.state, 'confirm');
  assert.ok(['a', 'b'].includes(w.r.info.target.user_id));
  assert.equal(w.raided, undefined);
  await assert.rejects(w.r.go('someone-else'), /suggestion changed/);
  assert.equal(w.raided, undefined);
});

test('the stream stops only after Twitch confirms this raid, and a grace time', async () => {
  const w = setup();
  await w.r.find();
  await w.r.go('a');
  assert.equal(w.r.state, 'countdown');
  assert.equal(w.stops, 0);
  w.r.onRaid({ from_broadcaster_user_id: 'other', to_broadcaster_user_id: 'a' });
  assert.equal(w.r.state, 'countdown');
  w.news('a');
  assert.equal(w.r.state, 'stopping');
  assert.equal(w.stops, 0);
  await w.fire(5000);
  assert.equal(w.stops, 1);
  assert.equal(w.r.state, 'stopped');
  assert.equal(w.saved.at(-1).result, 'confirmed');
});

test('keep streaming during the grace time, and cancel during the countdown', async () => {
  let w = setup();
  await w.r.find();
  await w.r.go('a');
  w.news('a');
  w.r.keepStreaming();
  await w.fire(5000);
  assert.equal(w.stops, 0);
  assert.equal(w.r.state, 'idle');
  w = setup();
  await w.r.find();
  await w.r.go('a');
  await w.r.cancel();
  assert.ok(w.cancelled);
  assert.equal(w.r.state, 'idle');
  w.news('a');
  assert.equal(w.stops, 0);
});

test('not sure means ask: no confirmation, another channel, or a failed cancel', async () => {
  let w = setup();
  await w.r.find();
  await w.r.go('a');
  await w.fire(180000);
  assert.equal(w.r.state, 'ask');
  assert.equal(w.stops, 0);
  await w.r.stopNow();
  assert.equal(w.stops, 1);
  w = setup();
  await w.r.find();
  await w.r.go('a');
  w.news('z');
  assert.equal(w.r.state, 'ask');
  assert.equal(w.stops, 0);
  w = setup();
  w.cancelError = { status: 404 };
  await w.r.find();
  await w.r.go('a');
  await w.r.cancel();
  assert.equal(w.r.state, 'ask');
  assert.equal(w.stops, 0);
});

test('a confirmation that beats the cancel asks instead of stopping', async () => {
  const w = setup();
  await w.r.find();
  await w.r.go('a');
  w.r.cancelling = true;
  w.news('a');
  assert.equal(w.r.state, 'ask');
  await w.fire(5000);
  assert.equal(w.stops, 0);
});

test('Twitch problems: refused picks another, busy and limits say so, unclear keeps watching', async () => {
  let w = setup({ live: [ch('a', 22), ch('b', 23)] });
  await w.r.find();
  const first = w.r.info.target.user_id;
  w.raidError = { status: 400 };
  await w.r.go(first);
  assert.equal(w.r.state, 'confirm');
  assert.notEqual(w.r.info.target.user_id, first);
  for (const [status, words] of [[409, /already running/], [429, /10 raid tries/], [403, /no/]]) {
    w = setup();
    await w.r.find();
    w.raidError = { status };
    await w.r.go('a');
    assert.equal(w.r.state, 'error');
    assert.match(w.r.info.message, words);
  }
  w = setup();
  await w.r.find();
  w.raidError = { status: 503 };
  await w.r.go('a');
  assert.equal(w.r.state, 'countdown');
  w.news('a');
  await w.fire(5000);
  assert.equal(w.stops, 1);
});

test('a channel that went offline is never raided', async () => {
  const w = setup({ live: [ch('a', 22), ch('b', 23)] });
  await w.r.find();
  const t = w.r.info.target.user_id;
  w.live = w.live.filter((s) => s.user_id !== t);
  await w.r.go(t);
  assert.equal(w.raided, undefined);
});

test('nothing starts when you are not live, OBS is not streaming, or Twitch is not connected', async () => {
  for (const change of [(w) => { w.mine = null; }, (w) => { w.mine = ch('me', 5, { game_id: '' }); }, (w) => { w.streaming = false; }, (w) => { w.line = false; }]) {
    const w = setup();
    change(w);
    await w.r.find();
    assert.equal(w.r.state, 'error');
    assert.equal(w.calls.length, 0);
  }
});

test('it widens step by step, then offers other categories, then asks', async () => {
  let w = setup({ live: [ch('big', 5000)] });
  await w.r.find();
  assert.equal(w.r.info.target.user_id, 'big');
  assert.match(w.r.info.note, /Nobody your size/);
  w = setup({ live: [ch('me', 20)], far: [ch('x', 18, { game_id: 'g2' })] });
  await w.r.find();
  assert.equal(w.r.info.target.user_id, 'x');
  assert.match(w.r.info.note, /different one/);
  w = setup({ live: [ch('me', 20)] });
  await w.r.find();
  assert.equal(w.r.state, 'nobody');
  assert.equal(w.stops, 0);
  await w.r.endAnyway();
  assert.equal(w.stops, 1);
  w = setup();
  w.searchError = 'down';
  await w.r.find();
  assert.equal(w.r.state, 'nobody');
  assert.equal(w.stops, 0);
});

test('pick another never repeats, and the last raid is not offered again', async () => {
  const w = setup({ live: [ch('a', 22), ch('b', 23), ch('c', 24)] });
  w.saved = [{ id: 'a', result: 'confirmed' }];
  const seen = [];
  await w.r.find();
  seen.push(w.r.info.target.user_id);
  await w.r.find();
  seen.push(w.r.info.target.user_id);
  assert.deepEqual(seen.sort(), ['b', 'c']);
});

test('if OBS does not stop, it asks', async () => {
  const w = setup();
  w.stopError = 'stuck.';
  await w.r.find();
  await w.r.go('a');
  w.news('a');
  await w.fire(5000);
  assert.equal(w.r.state, 'ask');
  assert.match(w.r.info.message, /did not stop/);
});

test('a go-live request works once, only when fresh, and only when well formed', () => {
  const ok = { id: 'a'.repeat(32), at: 1000000, output: 'TikTok Output' };
  assert.equal(accept(ok, 1000000 + 5000, ''), 'TikTok Output');
  assert.equal(accept(ok, 1000000 + 5000, ok.id), null);
  assert.equal(accept(ok, 1000000 + 601000, ''), null);
  assert.equal(accept(ok, 1000000 - 120000, ''), null);
  for (const bad of [null, {}, 'x', { ...ok, id: 'nope' }, { ...ok, output: '' }, { ...ok, output: 5 }, { ...ok, at: 'now' }]) assert.equal(accept(bad, 1000000, ''), null);
});

test('your settings: viewer range, followers, never list, mature and language', async () => {
  const live = [ch('small', 4), ch('mid', 40), ch('mature', 50, { is_mature: true }), ch('big', 900), ch('es', 60, { language: 'es' }), ch('hated', 45)];
  const follows = { mid: 100, mature: 5000, es: 5000, hated: 5000 };
  const w = setup({ live, api: { followers: async (id) => follows[id] ?? 0, user: async (id) => ({ profile_image_url: 'https://static-cdn.jtvnw.net/' + id }) },
    prefs: { viewers: 'range', vMin: 30, vMax: 100, fMin: 1000, mature: true, language: 'mine', never: ['hated'], category: 'mine' } });
  await w.r.find();
  assert.equal(w.r.state, 'nobody'); // mid has too few followers, the rest are excluded
  w.prefs.language = 'any';
  w.r.candidates = null;
  await w.r.find();
  assert.equal(w.r.state, 'confirm');
  assert.equal(w.r.info.target.user_id, 'es');
  assert.equal(w.r.info.target.followers, 5000);
  assert.equal(w.r.info.target.picture, 'https://static-cdn.jtvnw.net/es');
});

test('your settings: try these first, and closest to your size', async () => {
  const live = [ch('a', 21), ch('b', 26), ch('fav', 300)];
  const w = setup({ live, api: { byLogins: async (l) => live.filter((s) => l.includes(s.user_login)) }, prefs: { first: ['fav'] } });
  await w.r.find();
  assert.equal(w.r.info.target.user_id, 'fav');
  assert.match(w.r.info.note, /Try these first/);
  const v = setup({ live: [ch('b', 29), ch('a', 21)], prefs: { pick: 'closest' } });
  v.r.rng = () => 0.99;
  await v.r.find();
  assert.equal(v.r.info.target.user_id, 'a');
});

test('your settings: a goodbye countdown, and how soon the stream ends', async () => {
  const w = setup({ prefs: { before: 10, endAfter: 0 } });
  await w.r.find();
  await w.r.go('a');
  assert.equal(w.r.state, 'waiting');
  assert.equal(w.raided, undefined);
  await w.r.cancel();
  assert.equal(w.r.state, 'idle');
  assert.equal(w.raided, undefined);
  await w.r.find();
  await w.r.go('a');
  await w.fire(10000);
  assert.equal(w.raided, 'a');
  assert.equal(w.r.state, 'countdown');
  w.news('a');
  await new Promise((r) => setImmediate(r));
  assert.equal(w.stops, 1);
  const u = setup({ prefs: { before: 30 } });
  await u.r.find();
  await u.r.go('a');
  await u.r.startNow();
  assert.equal(u.raided, 'a');
});

test('your settings: a channel raided in the last days is skipped', async () => {
  const w = setup({ live: [ch('a', 22), ch('b', 23)], prefs: { repeatDays: 7 } });
  w.saved = [{ id: 'a', at: w.time - 86400000, result: 'confirmed' }, { id: 'b', at: w.time - 2 * 86400000, result: 'confirmed' }];
  await w.r.find();
  assert.equal(w.r.state, 'nobody');
  w.prefs.repeatDays = 0;
  await w.r.find();
  assert.equal(w.r.info.target.user_id, 'a'); // only the last raid (b) is skipped
});

test('raid history keeps who, how many you sent, and refusals', async () => {
  const w = setup({ live: [ch('a', 22, { game_name: 'Chess' })] });
  await w.r.find();
  await w.r.go('a');
  w.r.onRaid({ from_broadcaster_user_id: 'me', to_broadcaster_user_id: 'a', to_broadcaster_user_name: 'A', viewers: 31 });
  const last = w.saved.at(-1);
  assert.equal(last.result, 'confirmed');
  assert.equal(last.name, 'A');
  assert.equal(last.sent, 31);
  assert.equal(last.game, 'Chess');
  assert.equal(w.saved.filter((r) => r.id === 'a').length, 1);
  const v = setup({ live: [ch('a', 22), ch('b', 23)] });
  v.raidError = { status: 400 };
  await v.r.find();
  await v.r.go(v.r.info.target.user_id);
  assert.equal(v.saved[0].result, 'refused');
});

test('TikTok Go Live can start several accounts after one countdown', () => {
  const read = ctx.MCH.readGoLive, v = { id: 'a'.repeat(32), at: 1000000, outputs: ['TikTok 1', 'main', 'TikTok 1'], count: 5 };
  assert.deepEqual(JSON.parse(JSON.stringify(read(v, 1000500, ''))), { outputs: ['TikTok 1', 'main'], count: 5 });
  assert.equal(accept(v, 1000500, ''), 'TikTok 1');
  assert.equal(read({ ...v, count: 99 }, 1000500, '').count, 15);
  assert.equal(read({ ...v, count: 0 }, 1000500, '').count, 0);
  for (const bad of [{ ...v, outputs: [] }, { ...v, outputs: ['ok', 5] }, { ...v, outputs: Array(9).fill('x').map((x, i) => x + i) }]) assert.equal(read(bad, 1000500, ''), null);
});
