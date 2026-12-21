(function () {
  'use strict';
  // Your own tabs: pages of buttons you pick, name, color and put in order.
  const { el, settings } = MCH;
  const { accounts, toast, openPage, section, ask, label } = MCH.app;

  /* ---------- the timer: one, kept across restarts, seen only here ---------- */
  const TKEY = 'mch.timer';
  let T = null, did = '';
  try { const v = JSON.parse(localStorage.getItem(TKEY) || 'null'); if (v && Number.isFinite(v.at)) T = { at: v.at, end: Number.isFinite(v.end) ? v.end : 0 }; } catch { T = null; }
  const saveT = () => { try { if (T) localStorage.setItem(TKEY, JSON.stringify(T)); else localStorage.removeItem(TKEY); } catch { /* not kept */ } };
  const clock = () => { const s = Math.max(0, T.end ? Math.ceil((T.end - Date.now()) / 1000) : Math.floor((Date.now() - T.at) / 1000)), h = Math.floor(s / 3600), p = (n) => String(n).padStart(2, '0'); return h ? h + ':' + p(Math.floor(s / 60) % 60) + ':' + p(s % 60) : Math.floor(s / 60) + ':' + p(s % 60); };
  const mins = (o, d) => { const n = Number(String(o).replace(',', '.')); return String(o).trim() && Number.isFinite(n) && n >= 0 ? Math.min(1440, n) : d; };
  const minText = (n) => n + (n === 1 ? ' minute' : ' minutes');
  function endTimer(text) { did = text; T = null; saveT(); draw(true); }
  setInterval(() => {
    if (!T) return;
    if (T.end && Date.now() >= T.end) { MCH.activity.tone('fanfare', 90); toast('Time is up!'); endTimer('Time is up!'); return; }
    for (const e of document.querySelectorAll('.brdClock')) e.textContent = clock();
  }, 500);

  /* ---------- what a button can do ---------- */
  const obs = (t, d) => MCH.live.obs(t, d);
  const AD = [['30', '30 sec'], ['60', '1 min'], ['90', '1 min 30'], ['120', '2 min'], ['150', '2 min 30'], ['180', '3 min']];
  const SLOW = [['3', '3 sec'], ['10', '10 sec'], ['30', '30 sec'], ['60', '1 min'], ['120', '2 min']];
  let found = { scenes: [], inputs: [], sources: [] }, asked = 0;
  // Names of your scenes and sources, for the lists in Settings. Only read while Settings is open.
  async function look() {
    if (Date.now() - asked < 15000) return;
    asked = Date.now();
    try {
      const sc = await obs('GetSceneList'), inp = await obs('GetInputList');
      const next = { scenes: (sc.scenes || []).map((x) => x.sceneName).reverse(), inputs: (inp.inputs || []).map((x) => x.inputName), sources: [] };
      const items = await obs('GetSceneItemList', { sceneName: sc.currentProgramSceneName }).catch(() => ({}));
      next.sources = [...new Set([...(items.sceneItems || []).map((x) => x.sourceName), ...next.inputs])];
      if (JSON.stringify(next) !== JSON.stringify(found)) { found = next; MCH.app.renderPanel(); }
    } catch { /* OBS is not connected */ }
  }
  const list = (a) => a.filter((x) => typeof x === 'string').map((x) => [x, x]);
  const need = (b, what) => { if (!b.o.trim()) throw new Error('pick ' + what + ' for this button in Settings > My tabs'); return b.o.trim(); };
  // key: [name, group, { option label, choices, default, run }]
  const DO = {
    clip: ['Clip', 'Twitch', { opt: 'What', of: () => [['', 'As in Clips settings'], ['file', 'Video file only'], ['twitch', 'Twitch clip only'], ['vert', 'Vertical clip only (Aitum)']], run: (b) => b.o === 'vert' ? MCH.clips.vertical() : MCH.clips.clip(b.o === 'file' ? { main: true, vert: false, twitch: false } : b.o === 'twitch' ? { main: false, vert: false, twitch: true } : null) }],
    tstart: ['Start timer', 'Timers', { opt: 'Minutes (0 counts up)', def: '10', run: (b) => { const n = mins(b.o, 10); T = { at: Date.now(), end: n ? Date.now() + n * 60000 : 0 }; saveT(); did = n ? 'Timer started: ' + minText(n) + '.' : 'Timer started.'; } }],
    tend: ['End timer', 'Timers', { run: () => { if (T) endTimer('Timer ended at ' + clock() + '.'); else did = 'No timer is running.'; } }],
    tplus: ['Add time', 'Timers', { opt: 'Minutes', def: '5', run: (b) => { const n = mins(b.o, 5); if (T && T.end) { T.end += n * 60000; saveT(); did = 'Added ' + minText(n) + '.'; } else did = 'No countdown is running.'; } }],
    scene: ['Switch scene', 'OBS', { opt: 'Scene', of: () => list(found.scenes), run: async (b) => { await obs('SetCurrentProgramScene', { sceneName: need(b, 'a scene') }); did = 'Scene: ' + b.o; } }],
    mute: ['Mute / unmute', 'OBS', { opt: 'Mic or sound', of: () => list(found.inputs), run: async (b) => { const r = await obs('ToggleInputMute', { inputName: need(b, 'a mic or sound') }); did = b.o + (r.inputMuted ? ' is muted.' : ' is on.'); } }],
    src: ['Show / hide a source', 'OBS', { opt: 'Source', of: () => list(found.sources), run: async (b) => {
      const sourceName = need(b, 'a source'), sceneName = (await obs('GetCurrentProgramScene')).currentProgramSceneName;
      const sceneItemId = (await obs('GetSceneItemId', { sceneName, sourceName })).sceneItemId, on = !(await obs('GetSceneItemEnabled', { sceneName, sceneItemId })).sceneItemEnabled;
      await obs('SetSceneItemEnabled', { sceneName, sceneItemId, sceneItemEnabled: on });
      did = sourceName + (on ? ' shows.' : ' is hidden.');
    } }],
    rec: ['Start / stop recording', 'OBS', { run: async () => { const o = MCH.live.find('main:record'); if (!o) throw new Error('OBS is not connected'); const want = !o.active; if (await MCH.live.set(o.id, want)) did = want ? 'Recording.' : 'Recording stopped.'; } }],
    live: ['Start / end stream', 'OBS', { opt: 'Where', of: () => [['', 'Everything (asks where)'], ...MCH.live.outputs().filter((o) => o.kind === 'stream').map((o) => [o.id, MCH.live.label(o)])], run: async (b) => {
      if (!b.o) { const no = MCH.live.onAir() ? await MCH.live.askEnd() : await MCH.live.askGoLive(); if (typeof no === 'string' && no) did = no; return; }
      const o = MCH.live.find(b.o);
      if (!o) throw new Error('that stream is not in OBS right now');
      const want = !o.active;
      if (settings.confirmLive && !await ask((want ? 'Go live on ' : 'End ') + MCH.live.label(o) + '?', want ? 'Go live' : 'End stream')) return;
      if (await MCH.live.set(o.id, want)) did = MCH.live.label(o) + (want ? ' is live.' : ' ended.');
    } }],
    say: ['Send a chat message', 'Chat and links', { opt: 'Message', run: async (b) => { did = await MCH.send.say(need(b, 'a message')); } }],
    cmd: ['Run a command', 'Chat and links', { opt: 'Command, such as !discord', run: async (b) => { const t = need(b, 'a command'); did = await MCH.send.say(t.startsWith('!') ? t : '!' + t); } }],
    link: ['Open a link', 'Chat and links', { opt: 'Link', def: 'https://', run: (b) => { let u; try { u = new URL(b.o.trim()); } catch { u = null; } if (!u || u.protocol !== 'https:' || u.username || !u.hostname.includes('.')) throw new Error('that link needs to start with https://'); window.open(u.href, '_blank', 'noopener'); } }],
  };
  // Every Twitch quick action the dock knows, by the same names as the Actions tab.
  for (const [group, , tiles] of MCH.mod.groups) {
    if (group === 'Shortcuts') continue;
    for (const [id, t] of Object.entries(tiles)) {
      if (t.off || id === 'clip' || /^ad\d/.test(id)) continue;
      DO['tw:' + id] = [id === 'ad' ? 'Run ads' : t.name, 'Twitch', { tw: true, opt: id === 'ad' ? 'Length' : id === 'slow' ? 'Wait' : id === 'marker' ? 'Note' : '', of: id === 'ad' ? () => AD.slice() : id === 'slow' ? () => SLOW.slice() : null, def: id === 'ad' ? '60' : id === 'slow' ? '10' : '',
        run: (b) => MCH.mod.direct(id, b.a, b.o) }];
    }
  }
  const TINT = { 'tw:ad': '#6d3fd0', clip: '#b0386f', tstart: '#24794a', tend: '#8f2c33' };
  const fresh = (k) => ({ k, l: '', o: DO[k][2].def || '', c: TINT[k] || '', a: '' });
  const nameOf = (b) => b.l || (DO[b.k] ? DO[b.k][0] : 'Not known');
  function optText(b) {
    const d = DO[b.k] && DO[b.k][2];
    if (!d || !d.opt || !b.o || b.k === 'link' || b.k === 'say') return '';
    if (b.k === 'tstart') return mins(b.o, 10) ? mins(b.o, 10) + ' min' : 'counts up';
    if (b.k === 'tplus') return '+' + mins(b.o, 5) + ' min';
    const c = d.of && d.of().find(([v]) => v === b.o), t = c ? c[1] : b.k === 'live' ? '' : b.o;
    return t === nameOf(b) ? '' : t;
  }
  let busy = '';
  async function press(m, i) {
    const b = m.b[i], d = DO[b.k], id = m.id + i;
    if (!d || busy === id) return;
    busy = id;
    did = '';
    try { await d[2].run(b); } catch (e) { did = nameOf(b) + ': ' + (e.message || 'did not work') + '.'; toast(did); }
    if (busy === id) busy = '';
    draw(true);
  }

  /* ---------- drawing ---------- */
  const hosts = new Map(); // element -> tab id
  function parts(m) {
    if (!m) return [el('p', { class: 'dim' }, 'This tab was deleted.')];
    return [el('div', { class: 'brd' }, ...m.b.map((b, i) => {
      const run = b.k === 'tstart' && T, sub = run ? (T.end ? 'left' : 'so far') : optText(b);
      const n = el('button', { type: 'button', class: 'brdBtn' + (run ? ' run' : ''), disabled: !DO[b.k], title: DO[b.k] ? DO[b.k][0] : 'This button is from a newer version', on: { click: () => press(m, i) } },
        run ? el('b', { class: 'brdClock' }, clock()) : el('b', {}, nameOf(b)), sub ? el('small', {}, sub) : '');
      if (b.c) n.style.setProperty('--k', b.c);
      return n;
    })), m.b.length ? '' : el('p', { class: 'dim' }, 'No buttons yet.'),
    el('div', { class: 'brdFoot' }, el('span', { role: 'status' }, did), el('button', { type: 'button', on: { click: () => edit(m.id) } }, m.b.length ? 'Edit buttons' : 'Add buttons'))];
  }
  function draw(force) {
    for (const [h, id] of hosts) {
      if (!h.isConnected && !h.dataset.keep) { hosts.delete(h); continue; }
      const m = settings.boards.find((x) => x.id === id), k = JSON.stringify([m, !!T, did]);
      if (!force && h.dataset.was === k) continue;
      h.dataset.was = k;
      const f = h.contains(document.activeElement) ? [...h.querySelectorAll('button')].indexOf(document.activeElement) : -1;
      h.replaceChildren(...parts(m));
      const n = f >= 0 && h.querySelectorAll('button')[f];
      if (n) n.focus();
    }
  }
  function panel(id, stay) {
    const h = el('div', { class: 'brdBox' }, ...parts(settings.boards.find((x) => x.id === id)));
    if (stay) h.dataset.keep = '1';
    hosts.set(h, id);
    return h;
  }
  const open = (id) => openPage(() => [...(document.body.classList.contains('moved') ? [MCH.app.head((settings.boards.find((x) => x.id === id) || { name: '' }).name)] : []), panel(id)], id);

  /* ---------- Settings > My tabs ---------- */
  let now = '';
  const edit = (id) => { now = id; MCH.app.openPanel('My tabs'); };
  function add() {
    if (settings.boards.length >= 20) { toast('You have 20 tabs of your own. Delete one first.'); return; }
    const first = !settings.boards.length, id = 'b' + Date.now().toString(36);
    let n = 1;
    while (settings.boards.some((b) => b.name === 'My tab ' + n)) n++;
    settings.boards.push({ id, name: first ? 'My buttons' : 'My tab ' + n, b: first ? ['tw:ad', 'clip', 'tstart', 'tend', 'tw:marker', 'tw:shout'].filter((k) => DO[k]).map(fresh) : [] });
    settings.tabs.order.push(id);
    after();
    edit(id);
  }
  function after() { MCH.saveSettings(); MCH.app.arrangeTabs(); if (MCH.layout) MCH.layout.apply(); draw(true); }
  function settingsSection() {
    const m = settings.boards.find((x) => x.id === now) || settings.boards[0], redo = () => { after(); MCH.app.renderPanel(); };
    if (m) now = m.id;
    const bt = (t, fn, cls) => el('button', { type: 'button', class: cls || '', on: { click: fn } }, t);
    const kids = [el('p', { class: 'dim' }, 'Make as many tabs as you like, each with the buttons you pick. With Move things you can also keep one on the main screen all the time.'),
      el('div', { class: 'brdTabs' }, ...settings.boards.map((x) => bt(x.name, () => { now = x.id; MCH.app.renderPanel(); }, x === m ? 'on' : '')), bt('+ New tab', add, 'primary'))];
    if (m) {
      if (m.b.some((b) => ['scene', 'mute', 'src'].includes(b.k))) look();
      const name = el('input', { type: 'text', value: m.name, maxLength: 24, spellcheck: false, 'aria-label': 'Tab name' });
      name.addEventListener('change', () => { m.name = name.value.trim().slice(0, 24) || 'My tab'; redo(); });
      const tw = accounts.filter((a) => a.platform === 'twitch' && !a.stopped);
      const rows = m.b.map((b, i) => {
        const d = DO[b.k] || ['Not known', '', {}], ch = d[2].of ? d[2].of() : null, set = (k, v) => { b[k] = v; after(); };
        const nm = el('input', { type: 'text', value: b.l, placeholder: d[0], maxLength: 24, spellcheck: false, 'aria-label': 'Button name' });
        nm.addEventListener('change', () => set('l', nm.value.trim()));
        let opt = el('span', {});
        if (ch) {
          if (!ch.some(([v]) => v === b.o)) ch.unshift([b.o, b.o || 'Pick one']);
          opt = el('select', { 'aria-label': d[2].opt }, ...ch.map(([v, t]) => el('option', { value: v, selected: v === b.o }, t)));
        } else if (d[2].opt) opt = el('input', { type: 'text', value: b.o, placeholder: d[2].opt, title: d[2].opt, maxLength: 500, spellcheck: false, 'aria-label': d[2].opt });
        if (d[2].opt) opt.addEventListener('change', () => set('o', opt.value));
        const col = el('input', { type: 'color', value: b.c || '#3a3c46', title: 'Color', 'aria-label': 'Color' });
        col.addEventListener('change', () => set('c', col.value));
        let who = '';
        if (d[2].tw && tw.length > 1) { who = el('select', { 'aria-label': 'Twitch account' }, el('option', { value: '', selected: !b.a }, 'The one that is live'), ...tw.map((a) => el('option', { value: a.id, selected: a.id === b.a }, label(a)))); who.addEventListener('change', () => set('a', who.value)); }
        const ic = (icon, t, fn, off) => el('button', { type: 'button', class: 'icon', title: t, 'aria-label': t + ': ' + nameOf(b), disabled: !!off, on: { click: fn } }, MCH.icon(icon));
        const swap = (j) => { [m.b[i], m.b[j]] = [m.b[j], m.b[i]]; redo(); };
        return el('div', { class: 'brdRow' }, el('span', { class: 'brdWhat' }, d[0]), nm, opt, who, el('span', { class: 'brdEnd' }, col, ic('up', 'Move up', () => swap(i - 1), !i), ic('down', 'Move down', () => swap(i + 1), i === m.b.length - 1), ic('close', 'Remove', () => { m.b.splice(i, 1); redo(); })));
      });
      const more = (k) => { if (m.b.length >= 80) { toast('This tab is full.'); return; } m.b.push(fresh(k)); if (['scene', 'mute', 'src'].includes(k)) asked = 0; redo(); };
      const drop = async () => {
        if (!await ask('Delete the tab ' + m.name + ' and its buttons?', 'Delete')) return;
        settings.boards = settings.boards.filter((x) => x.id !== m.id);
        settings.tabs.order = settings.tabs.order.filter((x) => x !== m.id);
        if (MCH.layout) MCH.layout.forget(m.id);
        redo();
      };
      kids.push(el('div', { class: 'brdName' }, name, bt('Open it', () => open(m.id)), bt('Delete tab', drop, 'danger')),
        el('h4', {}, 'Its buttons'), ...(rows.length ? rows : [el('p', { class: 'dim' }, 'None yet. Click any button below to add it.')]), el('h4', {}, 'Add a button'));
      for (const g of [...new Set(Object.values(DO).map((d) => d[1]))]) {
        kids.push(el('div', { class: 'brdAdd' }, el('b', {}, g), el('div', {}, ...Object.entries(DO).filter(([, d]) => d[1] === g).map(([k, d]) => bt('+ ' + d[0], () => more(k))),
          g === 'Twitch' ? bt('Add all Twitch actions', () => { for (const [k, d] of Object.entries(DO)) if (d[1] === 'Twitch' && m.b.length < 80 && !m.b.some((b) => b.k === k)) m.b.push(fresh(k)); redo(); }, 'primary') : '')));
      }
    }
    return section('My tabs', ...kids);
  }
  document.getElementById('tabPlus').addEventListener('click', add);
  MCH.boards = { open, panel, draw, settingsSection, add };
})();
