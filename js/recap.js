(function () {
  'use strict';
  // Stream recap: from the moment any account goes live until none has been live for 3 minutes.
  // Counted while the dock is open, kept on this PC. If OBS restarts during a stream, it carries on.
  const { el } = MCH;
  const settings = MCH.settings;
  const NOW = 'mch.recapNow', ALL = 'mch.recaps', KEEP = 40, GRACE = 3 * 60000, MIN = 5 * 60000, TICK = 20000;
  let cur = null, demoList = [], viewing = null, saveTimer = null;

  const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* not kept */ } };
  const past = () => (settings.demo ? demoList : (Array.isArray(read(ALL, [])) ? read(ALL, []) : []));
  const accts = () => (MCH.app && MCH.app.accounts ? MCH.app.accounts : []);
  const liveNow = () => accts().filter((a) => !a.link && a.viewers != null && !!a.demo === !!settings.demo);
  const label = (a) => (MCH.app && MCH.app.label ? MCH.app.label(a) : a.name);

  function slot(a) {
    const b = cur.by[a.id] || (cur.by[a.id] = { platform: a.platform, name: label(a), peak: 0, sum: 0, n: 0, msgs: 0, follows: 0, subs: 0, gifts: 0, bits: 0, coins: 0, money: 0, raids: 0, likes: 0 });
    b.name = label(a);
    return b;
  }
  function keep() {
    if (settings.demo || !cur) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => write(NOW, cur), 3000);
  }

  function tick() {
    const live = liveNow(), now = Date.now();
    if (live.length) {
      if (!cur) {
        const old = settings.demo ? null : read(NOW, null);
        cur = old && old.start && now - (old.lastLive || 0) < 30 * 60000 ? old : { start: now, by: {}, chat: {}, events: [], peak: 0, sum: 0, n: 0, msgs: 0 };
      }
      cur.lastLive = now;
      let total = 0;
      for (const a of live) {
        const b = slot(a), v = Math.max(0, Number(a.viewers) || 0);
        b.peak = Math.max(b.peak, v); b.sum += v; b.n++; total += v;
        if (a.platform === 'tiktok' && a.live && Number.isFinite(Number(a.live.likes))) b.likes = Math.max(b.likes, Number(a.live.likes));
      }
      cur.peak = Math.max(cur.peak, total); cur.sum += total; cur.n++;
      keep();
    } else if (cur && now - (cur.lastLive || 0) > GRACE) end();
  }

  function onMessage(m) {
    if (!cur || !m || !m.account || m.event || !!m.account.demo !== !!settings.demo) return;
    const b = cur.by[m.account.id];
    if (!b) return;
    b.msgs++; cur.msgs++;
    const k = m.account.platform + ':' + (m.login || m.name);
    const c = cur.chat[k];
    if (c) c[1]++;
    else if (Object.keys(cur.chat).length < 8000) cur.chat[k] = [m.name, 1, m.account.platform];
    keep();
  }
  // item: an Activity item (platform, kind, who, bits, coins, gifts, subs, money, viewers).
  function onEvent(a, e) {
    if (!cur || !e || !!a.demo !== !!settings.demo || ['likes', 'joins'].includes(e.kind)) return;
    const b = cur.by[a.id] || slot(a), resub = e.kind === 'subs' && /^(resubscribed|has been)/.test(e.text || '');
    if (e.kind === 'follows') b.follows++;
    else if (e.kind === 'subs') { if (!resub) b.subs += e.subs || 1; }
    else if (e.kind === 'gifts') { b.bits += e.bits || 0; b.coins += e.coins || 0; b.money += e.money || 0; if (!e.bits) b.gifts += e.gifts || 1; }
    else if (e.kind === 'raids') b.raids++;
    if (['gifts', 'subs', 'raids'].includes(e.kind) && cur.events.length < 3000) {
      const x = {};
      for (const k of ['platform', 'kind', 'who', 'userId', 'text', 'bits', 'coins', 'gifts', 'subs', 'money', 'viewers']) if (e[k] != null) x[k] = e[k];
      cur.events.push(x);
    }
    keep();
  }

  // Turns the running counts into a finished recap.
  function summary(c, end) {
    const by = Object.values(c.by).map((b) => ({ platform: b.platform, name: b.name, peak: b.peak, avg: b.n ? Math.round(b.sum / b.n) : 0, msgs: b.msgs, follows: b.follows, subs: b.subs, gifts: b.gifts, bits: b.bits, coins: b.coins, money: Math.round(b.money * 100) / 100, raids: b.raids, likes: b.likes }));
    const sum = (k) => by.reduce((s, b) => s + (b[k] || 0), 0);
    const chat = Object.values(c.chat);
    return {
      start: c.start, end, peak: c.peak, avg: c.n ? Math.round(c.sum / c.n) : 0, msgs: c.msgs, chatters: chat.length, by,
      follows: sum('follows'), subs: sum('subs'), gifts: sum('gifts'), bits: sum('bits'), coins: sum('coins'), money: Math.round(sum('money') * 100) / 100, raids: sum('raids'), likes: sum('likes'),
      supporters: MCH.activity && MCH.activity.supporters ? MCH.activity.supporters(c.events, 5).map((p) => ({ who: p.who, platform: p.platform, what: p.what })) : [],
      talkers: chat.sort((x, y) => y[1] - x[1]).slice(0, 5).map(([who, n, platform]) => ({ who, n, platform })),
    };
  }
  function end() {
    const c = cur, endAt = c.lastLive || Date.now();
    cur = null;
    clearTimeout(saveTimer);
    if (!settings.demo) { try { localStorage.removeItem(NOW); } catch { /* fine */ } }
    if (endAt - c.start < MIN) return;
    const r = summary(c, endAt);
    const list = past();
    list.unshift(r);
    if (settings.demo) demoList = list.slice(0, KEEP); else write(ALL, list.slice(0, KEEP));
    if (settings.recapAuto) open(r);
  }

  /* ---------- the page ---------- */

  const n = (v) => (v || 0).toLocaleString();
  const day = (t) => new Date(t).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const clock = (ms) => { const m = Math.max(0, Math.round(ms / 60000)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
  const logo = (p) => (MCH.app && MCH.app.logo ? MCH.app.logo(p) : '');

  function tiles(r) {
    const t = [['eye', r.peak, 'peak viewers'], ['line', r.avg, 'average viewers'], ['chat', r.msgs, 'chat messages'], ['people', r.chatters, 'chatters'], ['personPlus', r.follows, 'new followers'], ['star', r.subs, 'new subs'],
      ['gift', r.gifts, 'gifts'], ['bits', r.bits, 'bits'], ['gem', r.coins, 'diamonds'], ['heart', r.likes, 'TikTok likes'], ['people', r.raids, 'raids']];
    return el('div', { class: 'rcTiles' }, ...t.filter(([, v], i) => i < 6 || v).map(([i, v, w]) => el('span', { class: 'rcTile' }, MCH.icon(i), el('b', {}, n(v)), el('small', {}, w))),
      r.money ? el('span', { class: 'rcTile' }, MCH.icon('gift'), el('b', {}, '$' + r.money.toFixed(2)), el('small', {}, 'tips and Super Chats')) : '');
  }
  function table(r) {
    if (!r.by.length) return '';
    const cols = [['peak', 'Peak'], ['avg', 'Avg'], ['msgs', 'Chat'], ['follows', 'Follows'], ['subs', 'Subs'], ['gifts', 'Gifts']];
    return el('table', { class: 'rcTable' }, el('tr', {}, el('th', {}, 'Account'), ...cols.map(([, h]) => el('th', {}, h))),
      ...r.by.map((b) => el('tr', {}, el('td', {}, logo(b.platform), ' ', b.name), ...cols.map(([k]) => el('td', {}, n(b[k]))))));
  }
  function people(title, list, what) {
    if (!list.length) return '';
    return el('div', { class: 'rcPeople' }, el('h3', {}, title), ...list.map((p, i) => el('div', { class: 'rcPerson' }, el('span', { class: 'rcRank' }, '#' + (i + 1)), logo(p.platform), el('b', {}, p.who), el('small', {}, what(p)))));
  }
  function asText(r) {
    const L = ['Stream recap, ' + day(r.start) + ', ' + clock(r.end - r.start),
      'Peak ' + n(r.peak) + ' · average ' + n(r.avg) + ' · ' + n(r.msgs) + ' messages from ' + n(r.chatters) + ' chatters',
      n(r.follows) + ' new followers · ' + n(r.subs) + ' subs · ' + n(r.gifts) + ' gifts · ' + n(r.bits) + ' bits · ' + n(r.coins) + ' diamonds'];
    for (const b of r.by) L.push(b.name + ': peak ' + n(b.peak) + ', average ' + n(b.avg) + ', ' + n(b.msgs) + ' messages, ' + n(b.follows) + ' follows, ' + n(b.subs) + ' subs');
    if (r.supporters.length) L.push('Top supporters: ' + r.supporters.map((p) => p.who + ' (' + p.what + ')').join(', '));
    if (r.talkers.length) L.push('Most chat: ' + r.talkers.map((p) => p.who + ' (' + p.n + ')').join(', '));
    return L.join('\n');
  }

  function one(r, live) {
    const A = MCH.app;
    const time = MCH.time12(r.start) + ' to ' + (live ? 'now' : MCH.time12(r.end)) + ' · ' + clock((live ? Date.now() : r.end) - r.start);
    return [A.head(live ? 'This stream so far' : 'Stream recap'),
      el('p', { class: 'rcWhen' }, el('b', {}, day(r.start)), el('br'), time),
      tiles(r), table(r),
      el('div', { class: 'rcTwo' }, people('Top supporters', r.supporters, (p) => p.what), people('Most chat', r.talkers, (p) => n(p.n) + (p.n === 1 ? ' message' : ' messages'))),
      el('div', { class: 'row left' },
        el('button', { type: 'button', class: 'primary', on: { click: async () => A.toast(await MCH.copy(asText(r)) ? 'Recap copied' : 'Could not copy') } }, 'Copy as text'),
        el('button', { type: 'button', on: { click: () => { viewing = null; A.renderPanel(); } } }, 'Every recap'),
        live ? '' : el('button', { type: 'button', class: 'danger', on: { click: () => remove(r) } }, 'Delete')),
      el('p', { class: 'dim' }, 'Counted while the dock was open. Kept on this PC only.')];
  }
  function index() {
    const A = MCH.app, list = past();
    const rows = list.map((r) => el('button', { type: 'button', class: 'rcRow', on: { click: () => { viewing = r; A.renderPanel(); } } },
      el('span', {}, el('b', {}, day(r.start)), el('small', {}, MCH.time12(r.start) + ' · ' + clock(r.end - r.start))),
      el('span', { class: 'rcRowNums' }, MCH.icon('eye'), n(r.peak), MCH.icon('personPlus'), n(r.follows), MCH.icon('chat'), n(r.msgs))));
    return [A.head('Stream recaps'),
      cur ? el('button', { type: 'button', class: 'rcRow live', on: { click: () => { viewing = 'live'; A.renderPanel(); } } }, el('span', {}, el('b', {}, 'Live now'), el('small', {}, 'Started ' + MCH.time12(cur.start))), el('span', { class: 'rcRowNums' }, MCH.icon('eye'), n(cur.peak), MCH.icon('chat'), n(cur.msgs))) : '',
      ...(rows.length ? rows : [el('p', { class: 'dim' }, 'No recaps yet. When a stream ends, its recap shows here: peak and average viewers, chat, new followers, subs, gifts and your top supporters.')]),
      el('p', { class: 'dim' }, 'The last ' + KEEP + ' streams are kept. Settings > History and recaps.')];
  }
  function page() {
    if (viewing === 'live') return cur ? one(summary(cur, Date.now()), true) : (viewing = null, index());
    return viewing ? one(viewing, false) : index();
  }
  function open(r) { viewing = r || null; MCH.app.openPage(page); }
  async function remove(r) {
    if (!await MCH.app.ask('Delete the recap from ' + day(r.start) + '?', 'Delete')) return;
    const list = past().filter((x) => !(x.start === r.start && x.end === r.end));
    if (settings.demo) demoList = list; else write(ALL, list);
    viewing = null;
    MCH.app.renderPanel();
  }
  function clearAll() { demoList = []; if (!settings.demo) { try { localStorage.removeItem(ALL); } catch { /* fine */ } } }

  setInterval(tick, TICK);
  setTimeout(tick, 5000);
  MCH.recap = { onMessage, onEvent, open, count: () => past().length, clearAll, tick, live: () => !!cur, _now: () => cur, _end: end };
})();
