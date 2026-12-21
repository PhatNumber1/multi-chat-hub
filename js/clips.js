(function () {
  'use strict';
  // Clips: saves the last bit of your stream as a video, through OBS's own Replay Buffer (and Aitum's
  // Backtrack for the vertical canvas), and can make a Twitch clip at the same time.
  // The dock's helper on this PC moves the file where you want it. Nothing is uploaded except the Twitch clip.
  const LENS = [15, 30, 60, 120, 300];
  const words = (s) => (s < 60 ? s + ' sec' : s % 60 ? Math.floor(s / 60) + ' min ' + (s % 60) + ' sec' : s / 60 + ' min');
  const safe = (t) => String(t || '').replace(/[<>:"/\\|?*\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).replace(/[. ]+$/, '');
  const two = (n) => String(n).padStart(2, '0');
  const dayOf = (d) => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  const nameOf = (d) => 'Clip ' + (d.getHours() % 12 || 12) + '-' + two(d.getMinutes()) + ' ' + (d.getHours() < 12 ? 'AM' : 'PM');
  const subOf = (sort, d, game) => (sort === 'day' ? dayOf(d) : sort === 'game' ? safe(game) || 'No game' : '');
  // Only a moderator or you, and only the command by itself.
  const isAsk = (m) => /^!clip$/i.test(m.parts.map((p) => p.text).join('').trim()) && m.roles.some((r) => ['broadcaster', 'moderator', 'lead_moderator'].includes(r));
  MCH.clipCore = { LENS, words, safe, dayOf, nameOf, subOf, isAsk };
  if (typeof document === 'undefined') return;

  const { el, settings } = MCH;
  const { accounts, toast, openPage, head, section } = MCH.app;
  const KEY = 'mch.clips', HELP = 'http://127.0.0.1:47823/clips/';
  const cfg = () => settings.clip;
  const main = () => MCH.live.find('main:backtrack');
  const verts = () => MCH.live.outputs().filter((o) => o.kind === 'backtrack' && !o.main);
  let obsLen = 0, cat = '', since = 0, busy = false, waiting = null, note = '', wasLive = false, lastAsk = 0, recent = [];
  try { recent = (JSON.parse(localStorage.getItem(KEY) || '[]') || []).filter((c) => c && Number.isFinite(c.at)).slice(0, 30); } catch { recent = []; }
  const keep = () => { recent = recent.slice(0, 30); if (!settings.demo) { try { localStorage.setItem(KEY, JSON.stringify(recent)); } catch { /* not kept */ } } };
  const len = () => cfg().len || obsLen || 0;
  const twitch = () => accounts.find((a) => a.platform === 'twitch' && a.viewers != null && (a.demo || (a.user && typeof a.clip === 'function' && a.can('clips:edit'))));

  /* ---------- the helper: moves files and opens them ---------- */
  // Its key is a small file next to this dock, written fresh by the helper. Web pages cannot read it.
  let key = null;
  function loadKey() {
    return new Promise((res) => {
      const s = document.createElement('script');
      s.src = 'helper.js?' + Date.now();
      s.onload = s.onerror = () => { s.remove(); const v = window.MCH_HELPER; delete window.MCH_HELPER; key = typeof v === 'string' && /^[0-9a-f]{64}$/.test(v) ? v : null; res(key); };
      document.head.append(s);
    });
  }
  async function helper(what, args, long) {
    for (let i = 0; i < 2; i++) {
      if (!key && !await loadKey()) return null;
      try {
        const r = await fetch(HELP + what + '?' + new URLSearchParams(Object.assign({ t: key }, args)), { signal: AbortSignal.timeout(long || 60000) });
        if (r.status === 403) { key = null; continue; } // the helper started again with a new key
        return await r.json();
      } catch { return null; }
    }
    return null;
  }

  /* ---------- OBS's Replay Buffer ---------- */
  const param = async (parameterCategory, parameterName) => (await MCH.live.obs('GetProfileParameter', { parameterCategory, parameterName })).parameterValue;
  const setParam = (parameterCategory, parameterName, parameterValue) => MCH.live.obs('SetProfileParameter', { parameterCategory, parameterName, parameterValue });
  async function readLen() {
    try {
      cat = await param('Output', 'Mode') === 'Advanced' ? 'AdvOut' : 'SimpleOutput';
      obsLen = Number(await param(cat, 'RecRBTime')) || 20;
    } catch { /* OBS is not connected yet */ }
  }
  // Turns the Replay Buffer on, at your length. False when it cannot run yet.
  async function ready() {
    const o = main();
    if (!o) return false;
    await readLen();
    if (o.off) {
      if (cat) { try { await setParam(cat, 'RecRB', 'true'); if (cfg().len) await setParam(cat, 'RecRBTime', String(cfg().len)); } catch { /* the note says what to do */ } }
      note = 'Clips are switched on in OBS now. Close OBS and open it again once, then they work.';
      return false;
    }
    note = '';
    if (cfg().len && cfg().len !== obsLen) {
      await setParam(cat, 'RecRBTime', String(cfg().len));
      if (o.active) await MCH.live.set(o.id, false);
      obsLen = cfg().len;
    }
    const now = main();
    if (now && !now.active) { if (!await MCH.live.set(now.id, true)) return false; since = Date.now(); }
    return true;
  }
  async function readyAll() {
    let ok = true;
    if (cfg().main) ok = await ready();
    if (cfg().vert) for (const o of verts()) if (!o.active) await MCH.live.set(o.id, true);
    draw();
    return ok;
  }
  function setLen(n) {
    cfg().len = n;
    MCH.saveSettings();
    const o = main();
    draw();
    if (o && (o.active || o.off)) readyAll().catch((e) => toast('Could not change the clip length: ' + e.message));
  }

  /* ---------- making one ---------- */
  function savedFile() {
    return new Promise((res) => {
      const t = setTimeout(() => { waiting = null; res(''); }, 20000);
      waiting = (path) => { clearTimeout(t); waiting = null; res(path); };
    });
  }
  function onObs(d) {
    if (d && d.eventType === 'ReplayBufferSaved' && waiting) waiting((d.eventData && d.eventData.savedReplayPath) || '');
  }
  async function saveMain(at, bad) {
    const o = main();
    if (!o || !o.active) {
      const ok = await ready();
      throw new Error(ok ? 'Clips were off, so nothing was saved yet. They are on now: press Clip again after the next good moment' : (note || 'OBS is not ready to clip').replace(/\.$/, ''));
    }
    const got = savedFile();
    try { await MCH.live.save(o); } catch (e) { if (waiting) waiting(''); throw e; }
    const from = await got;
    if (!from) throw new Error('OBS did not say it saved the clip. Check your recordings folder');
    if (settings.demo) return from;
    let game = '';
    if (cfg().sort === 'game') { const a = twitch(); try { game = a ? (await a.channelInfo()).game_name : ''; } catch { /* no game */ } }
    const r = await helper('save', { from, dir: cfg().dir, sub: subOf(cfg().sort, at, game), name: nameOf(at) }, 300000);
    if (r && typeof r.path === 'string') return r.path;
    bad.push('It stayed in your recordings folder: ' + (r ? 'it could not be moved' : 'the dock’s helper did not answer. Running the installer again fixes that'));
    return from;
  }
  async function clip(only) {
    if (busy) return;
    const c = Object.assign({}, cfg(), only || {}), at = new Date(), a = c.twitch ? twitch() : null, bad = [], did = { at: +at, len: len(), path: '', url: '' };
    if (!c.main && !c.vert && !c.twitch) { toast('Pick what to clip in Settings > Clips.'); return; }
    if (c.main && !main()) { toast('Connect OBS first, so there is something to clip.'); return; }
    if (!c.main && !c.vert && !a) { toast('Twitch clips only work while you are live on Twitch.'); return; }
    busy = true;
    draw();
    const jobs = [];
    if (c.main) jobs.push(saveMain(at, bad).then((p) => { did.path = p; }, (e) => bad.push(e.message)));
    if (a) jobs.push(Promise.resolve().then(() => (a.demo ? { edit_url: '' } : a.clip())).then((x) => { did.tw = true; if (x && /^https:\/\/([a-z]+\.)*twitch\.tv\//.test(x.edit_url || '')) did.url = x.edit_url; }, (e) => bad.push('Twitch: ' + e.message)));
    if (c.vert) {
      jobs.push((async () => {
        const list = verts();
        if (!list.length) throw new Error('no vertical Backtrack was found in Aitum');
        for (const o of list) { if (o.active) { await MCH.live.save(o); did.vert = true; } else { await MCH.live.set(o.id, true); throw new Error('was off. It is on now, so try again in a bit'); } }
      })().catch((e) => bad.push('Vertical: ' + e.message)));
    }
    await Promise.all(jobs);
    busy = false;
    if (did.path || did.url || did.tw || did.vert) {
      recent.unshift(did);
      keep();
      if (c.sound) MCH.activity.tone('pop', 80);
      pop(did, bad);
    } else toast((bad[0] || 'Nothing was clipped') + '.');
    draw();
  }
  let popTimer = null;
  function pop(c, bad) {
    const old = document.getElementById('clipPop');
    if (old) old.remove();
    const b = (t, fn) => el('button', { type: 'button', on: { click: fn } }, t), shut = () => p.remove();
    const p = el('div', { id: 'clipPop', role: 'status' }, el('b', {}, MCH.icon('ok'), c.path ? 'Clip saved' + (c.len ? ', last ' + words(c.len) : '') : 'Clip made'),
      c.path ? el('small', {}, c.path) : '', c.vert ? el('small', {}, 'Vertical clip saved in its Aitum folder') : '', c.tw ? el('small', {}, 'Twitch clip made too') : '', ...bad.map((t) => el('small', { class: 'warnText' }, t + '.')),
      el('div', { class: 'row left' }, c.path && !settings.demo ? b('Play', () => openFile(c, 'play')) : '', c.path && !settings.demo ? b('Open folder', () => openFile(c, 'folder')) : '',
        c.url ? b('Edit Twitch clip', () => window.open(c.url, '_blank', 'noopener')) : '', b('Close', shut)));
    document.body.append(p);
    clearTimeout(popTimer);
    popTimer = setTimeout(shut, 9000);
  }
  async function openFile(c, how) {
    const r = await helper('open', { path: c.path, how });
    if (!r) toast('The dock’s helper is not running. Run the installer again to fix that. The clip is at ' + c.path);
    else if (r.error) toast('That clip is not there any more. It was at ' + c.path);
  }
  // Mods can type !clip in Twitch chat. A command of yours with that name comes first.
  function onMessage(m) {
    if (!cfg().on || !cfg().mods || m.event || m.account.platform !== 'twitch' || !isAsk(m) || Date.now() - lastAsk < 15000) return;
    if (m.account.viewers == null || (settings.commandsOn && settings.commands.some((c) => c.on && c.name === '!clip'))) return;
    lastAsk = Date.now();
    clip();
  }
  // Called every couple of seconds by the OBS part of the dock.
  function tick() {
    const o = main(), on = MCH.live.onAir();
    if (o && !obsLen) readLen().then(draw);
    if (o && o.active && !since) since = Date.now();
    if (!o || !o.active) since = 0;
    // Only when a stream starts, and only once, so it never starts work on its own at other times.
    if (on && !wasLive && o && cfg().on && cfg().auto && (cfg().main || cfg().vert)) readyAll().catch(() => {});
    if (o) wasLive = on;
    draw();
  }

  /* ---------- the Clips tab, and the same thing as a piece on the main screen ---------- */
  const hosts = new Set();
  let drawn = '';
  function status() {
    const o = main();
    if (!cfg().main) return ['', cfg().twitch ? 'Makes a Twitch clip while you are live there.' : cfg().vert ? 'Clips your vertical screen.' : 'Pick what to clip in the settings.'];
    if (note) return ['bad', note];
    if (!o) return ['bad', 'Waiting for OBS.'];
    if (o.off) return ['bad', 'Clips need OBS’s Replay Buffer. Press Get ready to switch it on.'];
    if (!o.active) return ['', cfg().auto ? 'Off for now. Gets ready by itself when you go live.' : 'Off for now.'];
    const have = since ? Math.floor((Date.now() - since) / 15000) * 15 : 0;
    return ['ok', (len() && have < len() ? 'Ready. Still filling up: has about the last ' + words(Math.max(15, have)) + '.' : 'Ready.') + ' Saves to ' + (cfg().dir || 'a Clips folder in your recordings folder') + '.'];
  }
  const when = (t) => { const d = new Date(t), today = dayOf(d) === dayOf(new Date()); return (today ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ', ') + MCH.time12(d); };
  function parts() {
    const [st, text] = status(), o = main(), L = len();
    const big = el('button', { type: 'button', class: 'primary clipBig', disabled: busy, on: { click: () => clip() } }, MCH.icon('clip'), busy ? 'Saving…' : 'Clip' + (cfg().main && L ? ' the last ' + words(L) : ' it'));
    const pick = (n) => { const b = el('button', { type: 'button', class: L === n ? 'on' : '', on: { click: () => setLen(n) } }, words(n)); b.setAttribute('aria-pressed', String(L === n)); return b; };
    const left = el('div', { class: 'clipNow' }, big, cfg().main ? el('div', { class: 'clipLens', role: 'group', 'aria-label': 'How long' }, ...LENS.map(pick), L && !LENS.includes(L) ? pick(L) : '') : '',
      el('p', { class: 'clipSt ' + st }, el('i', {}), text),
      el('div', { class: 'row left' }, o && !o.active && cfg().main ? el('button', { type: 'button', on: { click: () => readyAll().catch((e) => toast(e.message)) } }, 'Get ready') : '', el('button', { type: 'button', on: { click: () => MCH.app.openPanel('Clips') } }, 'Clip settings')));
    const list = recent.slice(0, 12).map((c) => el('div', { class: 'clipRow' }, el('span', {}, el('b', {}, 'Clip ' + when(c.at)), el('small', {}, [c.path && c.len ? words(c.len) : '', c.vert ? 'Vertical' : '', c.tw ? 'Twitch' : ''].filter(Boolean).join(' · '))),
      c.path && !settings.demo ? el('button', { type: 'button', on: { click: () => openFile(c, 'play') } }, 'Play') : '', c.path && !settings.demo ? el('button', { type: 'button', on: { click: () => openFile(c, 'folder') } }, 'Folder') : '',
      c.url && Date.now() - c.at < 86400000 ? el('button', { type: 'button', on: { click: () => window.open(c.url, '_blank', 'noopener') } }, 'Edit on Twitch') : ''));
    return [left, el('div', { class: 'clipList' }, el('h3', {}, 'Recent clips'), ...(list.length ? list : [el('p', { class: 'dim' }, 'Your clips show here.')]))];
  }
  function draw() {
    for (const h of hosts) if (!h.isConnected && !h.dataset.keep) hosts.delete(h);
    const o = main(), k = JSON.stringify([status(), busy, len(), cfg(), recent.length, recent[0] && recent[0].at, o && o.active]);
    if (k !== drawn) { drawn = k; for (const h of hosts) h.replaceChildren(...parts()); }
    const b = document.getElementById('clipBtn');
    b.hidden = !cfg().on || !cfg().bar;
    b.disabled = busy;
    b.title = cfg().main && len() ? 'Clip the last ' + words(len()) : 'Make a clip';
  }
  function panel(stay) {
    const h = el('div', { class: 'clipBox' }, ...parts());
    if (stay) h.dataset.keep = '1';
    hosts.add(h);
    return h;
  }
  const openTab = () => openPage(() => [head('Clips'), panel()], 'clips');

  /* ---------- settings ---------- */
  function settingsSection() {
    const c = cfg(), save = () => { MCH.saveSettings(); drawn = ''; draw(); };
    const check = (label, k, after) => { const b = el('input', { type: 'checkbox', checked: c[k] }); b.addEventListener('change', () => { cfg()[k] = b.checked; save(); if (after) after(); }); return el('label', { class: 'check' }, b, label); };
    const sel = (label, k, opts) => { const s = el('select', { 'aria-label': label }, ...opts.map(([v, t]) => el('option', { value: v, selected: String(c[k]) === String(v) }, t))); s.addEventListener('change', () => { if (k === 'len') setLen(Number(s.value)); else { cfg()[k] = s.value; save(); } MCH.app.renderPanel(); }); return el('label', { class: 'pickRow' }, el('span', {}, label), s); };
    const dir = el('input', { type: 'text', value: c.dir, placeholder: 'A Clips folder in your recordings folder', spellcheck: false, 'aria-label': 'Folder for clips' });
    const setDir = (v) => {
      const t = v.trim().replace(/^"|"$/g, '').replace(/\//g, '\\');
      const s = MCH.look.sanitize(Object.assign({}, settings, { clip: Object.assign({}, cfg(), { dir: t }) })).clip.dir;
      if (t && !s) { toast('Use a full folder on this PC, such as E:\\Clips'); dir.value = cfg().dir; return; }
      cfg().dir = dir.value = s;
      save();
    };
    dir.addEventListener('change', () => setDir(dir.value));
    const browse = el('button', { type: 'button', on: { click: async () => {
      browse.disabled = true;
      const r = await helper('pick', {}, 600000);
      browse.disabled = false;
      if (!r) toast('The dock’s helper is not running, so type the folder instead.');
      else if (r.dir) { setDir(r.dir); MCH.app.renderPanel(); }
    } } }, 'Choose folder');
    const now = new Date(), sub = subOf(c.sort, now, 'Just Chatting'), ex = (c.dir || '…\\Clips') + '\\' + (sub ? sub + '\\' : '') + nameOf(now) + '.mp4';
    return section('Clips', el('p', { class: 'dim' }, 'Press Clip and the last bit of your stream is saved as a video. The dock sets up OBS for you.'),
      check('Use clips', 'on', () => MCH.app.arrangeTabs()),
      el('h4', {}, 'What to clip'), check('Main screen: a video file of what your viewers saw', 'main'), check('Vertical screen, from Aitum', 'vert'), check('A Twitch clip too, while you are live there', 'twitch'),
      el('h4', {}, 'How long'), sel('Clip the last', 'len', [...(c.len ? [] : [[0, 'What OBS has now' + (obsLen ? ' (' + words(obsLen) + ')' : '')]]), ...LENS.map((n) => [n, words(n)])]),
      el('p', { class: 'dim' }, 'A new length starts counting from when you change it. Longer clips use more of your PC’s memory. Twitch makes its own clips about 30 seconds long, and Aitum has its own length for the vertical screen.'),
      el('h4', {}, 'Where it goes'), el('div', { class: 'clipDir' }, dir, browse), sel('Sort into folders', 'sort', [['day', 'By day'], ['game', 'By game'], ['none', 'All together']]), el('p', { class: 'dim' }, 'Example: ' + ex),
      el('h4', {}, 'When you clip'), check('Play a short sound (only you hear it)', 'sound'), check('Show a Clip button by the text bar', 'bar'), check('Get clips ready by itself when you go live', 'auto'), check('Let your Twitch mods clip by typing !clip', 'mods'),
      el('div', { class: 'row left' }, el('button', { type: 'button', on: { click: openTab } }, 'Open Clips')));
  }

  document.getElementById('tabClips').addEventListener('click', openTab);
  document.getElementById('clipBtn').addEventListener('click', () => clip());
  MCH.clips = { clip, tick, onObs, onMessage, draw, panel, settingsSection, open: openTab };
  draw();
})();
