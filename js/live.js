(function () {
  'use strict';
  const { el, settings } = MCH;
  const { ask, toast, form, openPanel, renderPanel, logo, section } = MCH.app;
  const { KINDS, Outputs, ObsClient, DemoObs, platformOf, startOrder, stopOrder, owners } = MCH.obs;
  const bar = document.getElementById('live'), drawer = document.getElementById('outputs');
  const BADGE = { instagram: 'IG', facebook: 'FB', trovo: 'TR', x: 'X' };
  let triedSaved = false, autoTried = false, autoUsed = null, usedAuto = false, listed = false, client = null, outs = null, open = false, run = 0, hasPassword = false, polling = false, again = false;
  const busy = new Map(); // output id -> 'Starting…' or 'Stopping…'

  const label = (o) => settings.liveNames[o.id] || o.name;
  // Your accounts, for telling which stream is whose.
  const mine = () => (settings.demo ? MCH.app.accounts.map((a) => ({ id: a.id, platform: a.platform, names: [a.name] })) : settings.accounts.map((c) => ({ id: c.id, platform: c.platform, names: [c.channel, c.nick] })));
  // A stream for a platform you have not added an account for. One that is running always shows, so it can be ended.
  const CAN_ADD = ['twitch', 'tiktok', 'kick', 'youtube', 'facebook', 'instagram', 'rumble'];
  const notMine = (o) => { const p = o.kind === 'stream' && !o.main ? platformOf(label(o)) : ''; return CAN_ADD.includes(p) && !mine().some((a) => a.platform === p); };
  const shown = () => (outs ? outs.list.filter((o) => !settings.liveHidden.includes(o.id) && (!settings.liveMine || o.active || busy.has(o.id) || !notMine(o))) : []);
  const ready = () => !!client && client.state === 'ok' && !!outs && outs.list.length > 0;
  const clock = (ms) => {
    const s = Math.floor(ms / 1000), p = (n) => String(n).padStart(2, '0');
    return Math.floor(s / 3600) + ':' + p(Math.floor(s / 60) % 60) + ':' + p(s % 60);
  };
  function icon(o) {
    const p = platformOf(label(o));
    if (MCH.look.platforms[p]) return logo(p);
    return BADGE[p] ? el('span', { class: 'pf', 'aria-hidden': 'true' }, BADGE[p]) : MCH.icon(o.kind);
  }
  const button = (text, cls, fn, title) => el('button', { type: 'button', class: cls, title: title || '', on: { click: fn } }, text);

  /* ---------- actions ---------- */

  async function drive(o, want) {
    if (busy.has(o.id)) return false;
    const mine = outs;
    busy.set(o.id, want ? 'Starting…' : 'Stopping…');
    draw();
    try { await mine.drive(o, want); return true; } catch (e) {
      if (mine === outs) toast(label(o) + ': ' + e.message + '.');
      return false;
    } finally { busy.delete(o.id); if (mine === outs) draw(); }
  }
  async function toggle(o) {
    if (busy.has(o.id)) return;
    const want = !o.active;
    if (o.kind === 'stream' && settings.confirmLive) {
      if (!await ask(want ? 'Go live on ' + label(o) + '?' : 'End the stream on ' + label(o) + '?', want ? 'Go live' : 'End stream')) return;
    }
    const now = outs && outs.find(o.id);
    if (now && now.active !== want) drive(now, want);
  }
  let starting = 0; // a newer start, or any stop, cancels what is left of an older start
  async function startMany(list) {
    const mine = ++starting;
    for (const o of startOrder(list)) {
      if (mine !== starting) return;
      const now = outs && outs.find(o.id);
      if (!now || now.active || now.off || busy.has(o.id)) continue;
      const ok = await drive(now, true);
      if (!ok && mine === starting && o.id === 'main:stream') { toast('Main stream did not start, so nothing else was started.'); return; }
    }
  }
  async function stopMany(list) {
    starting++;
    for (const o of stopOrder(list)) {
      // One still starting cannot be stopped yet, so wait for it to settle first.
      for (let i = 0; i < 100 && busy.has(o.id); i++) await MCH.sleep(250);
      const now = outs && outs.find(o.id);
      if (now && now.active && !busy.has(o.id)) await drive(now, false);
    }
  }
  async function goLive() {
    const streams = shown().filter((o) => o.kind === 'stream');
    const picked = settings.livePick.length ? settings.livePick : ['main:stream'];
    const v = await form('Go live on', streams.map((o) => ({ key: o.id, label: label(o) + (o.active ? ' (already live)' : ''), type: 'check', value: o.active || picked.includes(o.id), disabled: o.active })), 'Go live');
    if (!v) return;
    const list = streams.filter((o) => v[o.id]);
    if (!list.length) { toast('Nothing was ticked, so nothing was started.'); return; }
    settings.livePick = list.map((o) => o.id);
    MCH.saveSettings();
    startMany(list);
  }
  async function endStream() {
    const running = () => outs.list.filter((o) => o.kind === 'stream' && (o.active || busy.has(o.id))); // hidden ones too
    const on = running();
    if (!on.length) return;
    if (settings.confirmLive && !await ask('End the stream on ' + on.map(label).join(', ') + '?', 'End stream')) return;
    stopMany(outs ? running() : on); // another may have started while you were asked
  }
  async function startAll(kind) {
    const list = shown().filter((o) => !kind || o.kind === kind);
    const cam = list.find((o) => o.kind === 'virtual_cam'); // only one can run
    const pick = list.filter((o) => !o.active && !o.off && (o.kind !== 'virtual_cam' || o === cam));
    if (!pick.length) { toast('Nothing left to start.'); return; }
    if (await ask('Start ' + pick.map(label).join(', ') + '?', 'Start')) startMany(pick);
  }
  async function stopAll() {
    const running = () => outs.list.filter((o) => o.active || busy.has(o.id)), on = running();
    if (!on.length) { toast('Nothing is running.'); return; }
    if (await ask('Stop ' + on.map(label).join(', ') + '?', 'Stop all')) stopMany(outs ? running() : on);
  }
  async function quick(fn, done) {
    try { await fn(); toast(done); } catch (e) { toast('Not done: ' + e.message); }
    poll();
  }

  /* ---------- drawing ---------- */

  function chip(o) {
    const b = busy.get(o.id);
    const state = b || (o.active ? (o.reconnecting ? 'Reconnecting' : 'Live') : 'Off');
    return el('button', { type: 'button', class: 'chip' + (o.active ? ' on' : '') + (o.reconnecting ? ' warnOn' : ''), disabled: !!b || !!(o.off && !o.active), title: label(o) + ': ' + (o.off && !o.active ? o.off : state) + (b ? '' : o.active ? '. Click to end.' : '. Click to go live.'), on: { click: () => toggle(o) } },
      icon(o), el('span', { class: 'chipName' }, label(o).replace(/ output$/i, '') || label(o)), el('span', { class: 'sr' }, state));
  }
  function row(o) {
    const b = busy.get(o.id), tag = settings.liveTags[o.id] || (o.main ? 'Main canvas' : '');
    const kids = [];
    if (o.active && !b) {
      if (o.kind === 'backtrack') kids.push(button('Save clip', '', () => quick(() => outs.saveClip(o), 'Clip saved')));
      if (o.kind === 'record') {
        if (o.main) kids.push(button(o.paused ? 'Resume' : 'Pause', '', () => quick(() => outs.pause(), o.paused ? 'Recording resumed' : 'Recording paused')));
        kids.push(button('Chapter', '', () => quick(() => outs.chapter(o), 'Chapter added'), 'Add a chapter marker'),
          button('Split', '', () => quick(() => outs.split(o), 'Split requested'), 'Start a new file'));
      }
    }
    const main = button(b || (o.active ? 'Stop' : 'Start'), 'go' + (o.active ? ' danger' : ''), () => toggle(o));
    main.disabled = !!b || !!(o.off && !o.active);
    main.setAttribute('aria-label', (o.active ? 'Stop ' : 'Start ') + label(o));
    const state = o.active ? (o.paused ? 'Paused ' : o.reconnecting ? 'Reconnecting ' : '') + clock(o.ms) : o.off || '';
    return el('div', { class: 'outRow' + (o.active ? ' on' : '') }, icon(o),
      el('div', { class: 'outName' }, el('span', {}, label(o)), el('small', {}, [tag, state].filter(Boolean).join(' · '))), ...kids, main);
  }
  function drawDrawer() {
    drawer.hidden = !open || !ready() || bar.hidden;
    if (drawer.hidden) return;
    const at = drawer.scrollTop, focus = document.activeElement && drawer.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') : null;
    const kids = [];
    for (const [kind, title] of Object.entries(KINDS)) {
      const list = shown().filter((o) => o.kind === kind);
      if (list.length) kids.push(el('h4', {}, title), ...list.map(row));
    }
    kids.push(el('h4', {}, 'All at once'), el('div', { class: 'allRow' },
      button('Start all streams', '', () => startAll('stream')), button('Start all recordings', '', () => startAll('record')),
      button('Start everything', '', () => startAll()), button('Stop everything', 'danger', stopAll)));
    if (outs.hasSuite === false) kids.push(el('p', { class: 'dim' }, 'Aitum Stream Suite was not found, so only OBS’s own outputs are listed.'));
    drawer.replaceChildren(...kids);
    drawer.scrollTop = at;
    if (focus) { const f = [...drawer.querySelectorAll('button')].find((x) => x.getAttribute('aria-label') === focus); if (f) f.focus(); }
  }
  let lastDraw = '';
  function draw(force) {
    // Skip identical redraws so a click is never lost to a rebuild.
    const key = JSON.stringify([client && client.state, client && client.note, open, hasPassword, outs && outs.list.map((o) => [o.id, o.active, o.off, o.reconnecting, o.paused]), [...busy], settings.liveHidden, settings.liveNames, settings.liveTags, settings.liveChips, settings.liveMine, mine().map((a) => a.platform), outs && outs.hasSuite]);
    if (key !== lastDraw || force) {
      lastDraw = key;
      if (!client) {
        bar.replaceChildren(el('div', { class: 'liveMain' }, button('Set up Go Live', 'goLive', () => openPanel('Go Live'), 'Connect to OBS')));
      } else if (!ready()) {
        bar.replaceChildren(el('div', { class: 'liveMain note' }, MCH.icon(client.state === 'error' ? 'bad' : client.state === 'ok' ? 'ok' : 'wait'), el('span', { class: 'obsNote ' + (client.state === 'ok' ? 'dim' : 'warn') }, client.state === 'ok' ? 'Reading outputs…' : client.note), button('Reconnect', 'primary', () => reconnect()), button('Settings', '', () => openPanel('Go Live'))));
      } else {
        const on = outs.list.some((o) => o.kind === 'stream' && o.active), working = outs.list.some((o) => o.kind === 'stream' && busy.has(o.id));
        const main = button('', 'goLive' + (on ? ' on' : ''), on ? endStream : goLive, on ? 'End every running stream' : 'Choose where to go live');
        main.append(el('span', {}, on ? 'End stream' : working ? 'Working…' : 'Go Live'), el('b', { id: 'liveTime' }));
        main.disabled = working && !on; // ending is always possible
        const more = button('', 'more', () => { open = !open; draw(true); }, 'All outputs');
        more.append(MCH.icon(open ? 'up' : 'down'));
        more.setAttribute('aria-expanded', String(open));
        more.setAttribute('aria-label', 'All outputs');
        const extra = outs.list.filter((o) => o.kind !== 'stream' && o.active).map((o) => el('span', { class: 'tiny', title: label(o) + ' is running' }, icon(o)));
        const obsLight = el('button', { type: 'button', class: 'obsLight', title: client.note + '. Click to see every connection', 'aria-label': 'OBS connected', on: { click: () => MCH.conn.open() } }, MCH.icon('ok'), el('span', {}, 'OBS'));
        bar.replaceChildren(el('div', { class: 'liveMain' }, main, ...extra, obsLight, more), el('div', { class: 'chips' }, ...shown().filter((o) => o.kind === 'stream' && (settings.liveChips || o.active || busy.has(o.id))).map(chip)));
      }
      drawDrawer();
      MCH.app.status();
    } else if (open && ready()) {
      // Only the clocks changed.
      const rows = [...drawer.querySelectorAll('.outRow small')];
      let i = 0;
      for (const kind of Object.keys(KINDS)) for (const o of shown().filter((x) => x.kind === kind)) {
        const tag = settings.liveTags[o.id] || (o.main ? 'Main canvas' : ''), s = rows[i++];
        if (s && o.active) s.textContent = [tag, (o.paused ? 'Paused ' : o.reconnecting ? 'Reconnecting ' : '') + clock(o.ms)].filter(Boolean).join(' · ');
      }
    }
    const t = document.getElementById('liveTime');
    if (t && outs) { const ms = Math.max(0, ...outs.list.filter((o) => o.kind === 'stream' && o.active).map((o) => o.ms)); t.textContent = ms ? clock(ms) : ''; }
  }

  async function poll() {
    if (!outs || client.state !== 'ok') return;
    if (polling) { again = true; return; }
    polling = true;
    const mine = outs;
    try { await mine.refresh(); } catch { /* the next poll tries again */ }
    polling = false;
    if (mine === outs) {
      draw();
      if (MCH.clips) MCH.clips.tick();
      // The list of outputs arrives after the settings were drawn; add it unless a password is being typed.
      const typed = document.querySelector('#panel input[type=password]');
      if (!listed && mine.list.length) { listed = true; if (!typed || !typed.value) renderPanel(); }
    }
    if (again) { again = false; poll(); }
  }

  // One click: take the installer's saved connection again, forget any wait, and connect now.
  let healing = false;
  async function reconnect(quiet) {
    if (healing) return;
    healing = true;
    try {
      const fresh = await MCH.auto.use(true);
      if (fresh) usedAuto = true;
      await start();
      const n = quiet ? 0 : MCH.accounts.reconnectDown();
      if (!quiet) MCH.app.toast((fresh ? 'Reconnecting to OBS with the connection the installer saved' : MCH.auto.has ? 'Reconnecting to OBS' : 'Reconnecting to OBS. If it still fails, run the installer again with OBS closed.') + (n ? ', and ' + n + (n === 1 ? ' account' : ' accounts') : ''));
    } finally { healing = false; }
  }
  async function start() {
    const id = ++run;
    if (client) client.stop();
    client = outs = null;
    listed = false;
    busy.clear();
    if (!autoTried) { autoTried = true; autoUsed = MCH.auto.use(); }
    if (await autoUsed) usedAuto = true;
    const password = await MCH.secrets.get('obs');
    if (id !== run) return;
    hasPassword = password != null;
    let wasDown = false;
    // When OBS comes back, for example after an update or a restart, the accounts that dropped with it come back too.
    const onState = () => { if (id === run) { if (client && client.state === 'ok') { triedSaved = false; if (wasDown) { wasDown = false; MCH.accounts.reconnectDown(); } } else if (client && client.state === 'reconnecting' && client.reached) wasDown = true; draw(); poll(); } };
    const onEvent = (d) => { if (id !== run) return; if (MCH.clips) MCH.clips.onObs(d); poll(); };
    if (settings.demo) client = new DemoObs(onState, onEvent);
    else if (hasPassword) client = new ObsClient(settings.obsPort, password, onState, onEvent);
    else if (MCH.auto.has && await MCH.auto.use(true) && id === run) { usedAuto = true; return start(); }
    if (client && client.constructor === ObsClient) client.onRefused = () => { if (id === run && !triedSaved) { triedSaved = true; reconnect(true); } };
    if (client) { outs = new Outputs(client); client.start(); }
    draw(true);
  }

  // password: null keeps the saved one
  async function connect(password, port) {
    settings.obsPort = port;
    MCH.saveSettings();
    if (password != null) await MCH.secrets.set('obs', password);
    await start();
  }

  /* ---------- for the helper: each returns why it cannot, or '' ---------- */

  // For Raid Random. mode: 'main' or 'all'
  const raidList = (mode) => (ready() ? outs.list.filter((o) => o.kind === 'stream' && o.active && (mode === 'all' || o.id === 'main:stream')) : []);
  const streamingNow = (mode) => raidList(mode).length > 0;
  async function endFor(mode) {
    if (!ready()) throw new Error('OBS is not connected.');
    const list = raidList(mode);
    await stopMany(list);
    for (let i = 0; i < 40 && outs && list.some((o) => { const n = outs.find(o.id); return n && n.active; }); i++) await MCH.sleep(250);
    const left = outs ? list.filter((o) => { const n = outs.find(o.id); return n && n.active; }) : list;
    if (left.length) throw new Error(left.map(label).join(', ') + ' is still live.');
  }
  /* ---------- End buttons on each live account ---------- */

  // Which OBS stream belongs to an account: your choice in Settings, or found from the stream's name.
  // Two accounts on one platform never share one, see owners() in obs.js.
  const streams = () => (ready() ? outs.list.filter((o) => o.kind === 'stream') : []);
  const ownerMap = () => owners(mine(), streams().map((o) => ({ id: o.id, name: label(o) })), settings.endMap);
  function outputFor(a) {
    if (!a || a.link || !ready()) return null;
    const id = ownerMap()[a.id];
    return (id && streams().find((o) => o.id === id)) || null;
  }
  // An account without a stream of its own, because another account on that platform has the only one.
  function shares(a) {
    if (!a || a.link || !ready() || settings.endMap[a.id] === 'none') return null;
    const map = ownerMap();
    if (map[a.id]) return null;
    const other = mine().find((x) => x.id !== a.id && x.platform === a.platform && map[x.id]), o = other && streams().find((x) => x.id === map[other.id]);
    return o ? { who: other.names[1] || other.names[0] || MCH.look.platforms[other.platform], out: label(o) } : null;
  }
  // Which stream a Start button starts. Stricter than End: only one you picked, one named for the platform,
  // or OBS's own stream for your first Twitch account. It never guesses for anyone else.
  function startFor(a) {
    if (!a || a.link || a.off || !ready()) return null;
    const o = outputFor(a);
    if (!o || settings.endMap[a.id] || platformOf(label(o)) === a.platform) return o;
    const first = settings.demo ? MCH.app.accounts.find((x) => x.platform === 'twitch') : settings.accounts.find((x) => x.platform === 'twitch');
    return first && first.id === a.id ? o : null;
  }
  // For buttons: switches one output on or off. True when OBS says it did.
  async function set(id, want) { const o = ready() && outs.find(id); return !!o && (o.active === want || await drive(o, want)); }
  // Ends just that one stream. True when OBS says it stopped.
  async function endOne(id) {
    const o = ready() && outs.find(id);
    if (!o || !o.active) return false;
    return drive(o, false);
  }
  function endSection(accounts) {
    const c = el('input', { type: 'checkbox', checked: settings.endButtons });
    c.addEventListener('change', () => { settings.endButtons = c.checked; MCH.saveSettings(); if (MCH.boxes) MCH.boxes.draw(true); });
    const tick = (key, text) => { const b = el('input', { type: 'checkbox', checked: settings.quick[key] }); b.addEventListener('change', () => { settings.quick[key] = b.checked; MCH.saveSettings(); if (MCH.boxes) MCH.boxes.draw(true); }); return el('label', { class: 'check' }, b, text); };
    const kids = [el('p', { class: 'dim' }, 'Small buttons in each account’s own box. They never show on your stream.'), tick('start', 'Start: goes live on that account while it is offline'), el('label', { class: 'check' }, c, 'End: ends the stream on that account while it is live'),
      tick('marker', 'Marker: marks this moment in your Twitch video'), tick('ad', 'Ad: runs ads on Twitch, as long as you picked under Ads'),
      el('p', { class: 'dim' }, settings.confirmLive ? 'It asks “End? Yes / No” first. Turn off “Ask before starting or ending one stream” in Go Live to end in one click.' : 'It ends in one click, since “Ask before starting or ending one stream” is off in Go Live.')];
    const real = accounts.filter((a) => !a.link);
    if (!ready()) kids.push(el('p', { class: 'dim' }, 'Connect OBS to choose which stream each account ends.'));
    else if (real.length) {
      kids.push(el('p', { class: 'dim' }, 'Which OBS stream each account starts and ends. Each account has its own: two accounts on one platform never share a stream.'));
      for (const a of real) {
        const g = outputFor(a), map = ownerMap(), now = settings.endMap[a.id] || '', sh = shares(a);
        const user = (o) => { const x = mine().find((m) => m.id !== a.id && m.platform === a.platform && map[m.id] === o.id); return x ? ' (used by ' + (x.names[1] || x.names[0]) + ')' : ''; };
        const s = el('select', { 'aria-label': 'Stream of ' + MCH.app.label(a) },
          el('option', { value: '', selected: !now }, 'Found by itself: ' + (g && !now ? label(g) : 'none of its own')),
          ...streams().map((o) => el('option', { value: o.id, selected: now === o.id }, label(o) + user(o))),
          el('option', { value: 'none', selected: now === 'none' }, 'No Start or End button'));
        s.addEventListener('change', () => { if (s.value && s.value !== 'none') for (const m of mine()) if (m.id !== a.id && m.platform === a.platform && settings.endMap[m.id] === s.value) delete settings.endMap[m.id]; if (s.value) settings.endMap[a.id] = s.value; else delete settings.endMap[a.id]; MCH.saveSettings(); if (MCH.boxes) MCH.boxes.draw(true); renderPanel(); });
        kids.push(el('label', {}, MCH.look.platforms[a.platform] + ' · ' + MCH.app.label(a), s));
        if (sh) kids.push(el('p', { class: 'warn' }, MCH.app.label(a) + ' has no stream of its own yet: ' + sh.out + ' belongs to ' + sh.who + '. To go live on both, add another output in Aitum Stream Suite and name it “' + MCH.look.platforms[a.platform] + ' ' + a.name + '”.' + (a.platform === 'tiktok' ? ' Then put this account’s own key in it with TikTok Go Live (Windows Start menu).' : ' Then put this account’s own stream key in it.')));
      }
    }
    return MCH.app.section('Account buttons', ...kids);
  }
  // For TikTok Go Live: an Aitum output by its own name.
  const findOutput = (name) => (ready() ? outs.list.find((o) => o.kind === 'stream' && !o.main && o.name === name) || null : null);
  async function startOutput(name) { const o = findOutput(name); return !!o && (o.active || await drive(o, true)); }
  // OBS's own stream (Settings > Stream), for a TikTok account that streams there.
  const mainOutput = () => (ready() ? outs.list.find((o) => o.id === 'main:stream') || null : null);
  async function startMain() { const o = mainOutput(); return !!o && (o.active || await drive(o, true)); }
  const notReady = () => (ready() ? '' : 'OBS is not connected yet. Say Connect OBS first.');
  const askGoLive = () => { const no = notReady(); if (!no) goLive(); return no; };
  async function askEnd() {
    const no = notReady();
    if (no) return no;
    const on = outs.list.filter((o) => o.kind === 'stream' && (o.active || busy.has(o.id)));
    if (!on.length) return 'Nothing is streaming.';
    if (!await ask('End the stream on ' + on.map(label).join(', ') + '?', 'End stream')) return 'Okay, still streaming.';
    stopMany(on);
    return 'Ending the stream on ' + on.map(label).join(', ') + '.';
  }
  async function askRecord(want) {
    const no = notReady();
    if (no) return no;
    const o = outs.find('main:record');
    if (!o) return 'OBS did not offer a recording.';
    if (o.active === want) return want ? 'It is already recording.' : 'Nothing is recording.';
    if (!await ask((want ? 'Start ' : 'Stop ') + label(o) + '?', want ? 'Start recording' : 'Stop recording')) return 'Okay, nothing was changed.';
    const now = outs && outs.find(o.id);
    if (!now || now.active === want) return 'It had already changed.';
    return await drive(now, want) ? (want ? 'Recording.' : 'Recording stopped. The file is in your usual recordings folder.') : 'OBS did not do it. Check OBS for a message.';
  }

  /* ---------- settings ---------- */

  function settingsSection() {
    const kids = [MCH.conn ? MCH.conn.light('obs', 'OBS') : '', el('p', { class: 'dim' }, usedAuto || (settings.obsAuto && hasPassword) ? 'The installer connected this by itself. If you change the WebSocket password in OBS, run the installer again.' : 'Easiest: close OBS and run the installer again with Connect to OBS by itself ticked. Or by hand, in OBS: Tools > WebSocket Server Settings > Show Connect Info. Copy the Server Password and paste it here. It is kept encrypted on this PC and only used to reach OBS on this PC.')];
    const pass = el('input', { type: 'password', placeholder: hasPassword ? 'Saved. Paste to replace' : 'Server Password', autocomplete: 'off', 'aria-label': 'OBS WebSocket password' });
    const port = el('input', { type: 'text', value: String(settings.obsPort), 'aria-label': 'OBS WebSocket port' });
    const save = async () => {
      const n = Number(port.value.trim());
      if (!Number.isInteger(n) || n < 1 || n > 65535) { toast('The port must be a number. OBS uses 4455.'); return; }
      await connect(pass.value || !hasPassword ? pass.value.trim() : null, n);
      renderPanel();
    };
    kids.push(pass, el('label', {}, 'Port', port), el('div', { class: 'row left' }, button(hasPassword ? 'Save and reconnect' : 'Connect to OBS', 'primary', save),
      button('Help', '', () => MCH.help.open()), hasPassword ? button('Forget password', '', async () => { await MCH.secrets.del('obs'); await start(); renderPanel(); }) : ''));
    const c = el('input', { type: 'checkbox', checked: settings.confirmLive });
    c.addEventListener('change', () => { settings.confirmLive = c.checked; MCH.saveSettings(); });
    kids.push(el('label', { class: 'check' }, c, 'Ask before starting or ending one stream'));
    const only = el('input', { type: 'checkbox', checked: settings.liveMine });
    only.addEventListener('change', () => { settings.liveMine = only.checked; MCH.saveSettings(); draw(true); renderPanel(); });
    kids.push(el('label', { class: 'check' }, only, 'Only show platforms I have added an account for'));
    if (outs && outs.list.length) {
      kids.push(el('p', { class: 'dim' }, 'Outputs: untick to hide. You can rename each one and note its canvas.'));
      for (const o of outs.list) {
        if (settings.liveMine && notMine(o)) continue;
        const on = el('input', { type: 'checkbox', checked: !settings.liveHidden.includes(o.id), 'aria-label': 'Show ' + o.name });
        on.addEventListener('change', () => { settings.liveHidden = settings.liveHidden.filter((x) => x !== o.id).concat(on.checked ? [] : [o.id]); MCH.saveSettings(); draw(true); });
        const text = (group, hint, value) => {
          const t = el('input', { type: 'text', value: settings[group][o.id] || '', placeholder: value, maxLength: 40, 'aria-label': hint + ' for ' + o.name });
          t.addEventListener('change', () => { const v = t.value.trim(); if (v) settings[group][o.id] = v; else delete settings[group][o.id]; MCH.saveSettings(); draw(true); });
          return t;
        };
        kids.push(el('div', { class: 'outSet' }, on, text('liveNames', 'Name', o.name), text('liveTags', 'Canvas', 'Canvas')));
      }
    }
    return section('Go Live', ...kids);
  }

  const onAir = () => !!outs && outs.list.some((o) => o.kind === 'stream' && o.active);
  // Streaming or recording: OBS is making frames that count.
  const making = () => !!outs && outs.list.some((o) => (o.kind === 'stream' || o.kind === 'record') && o.active);
  // OBS's own numbers: frames per second, CPU, frames it missed. Nothing about stream settings or keys.
  const stats = async () => (client && client.state === 'ok' ? client.request('GetStats') : null);
  const state = () => (client ? { state: client.state, note: client.note } : { state: 'off', note: 'Not set up' });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && client && client.state !== 'ok' && !settings.demo) reconnect(true); });
  MCH.live = { busy: making, stats, reconnect, start, settingsSection, endSection, draw, onAir, state, connect, askGoLive, askEnd, askRecord, streamingNow, endFor, findOutput, mainOutput, startMain, startOutput, outputFor, startFor, shares, endOne, label,
    set, find: (id) => (ready() ? outs.find(id) || null : null), outputs: () => (ready() ? shown() : []), working: (id) => busy.get(id) || '', save: (o) => outs.saveClip(o),
    obs: (type, data) => (client ? client.request(type, data) : Promise.reject(new Error('OBS is not connected'))) };
  setInterval(poll, 2000);
  start();
})();
