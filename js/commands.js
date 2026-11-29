(function () {
  'use strict';
  // Chat commands. My commands are answered by this dock, as you, while OBS is open.
  // StreamElements commands are listed from StreamElements, and changed there with your own token.
  const { WHO, LEVELS, cleanName, match, fill, sanitize } = MCH.commandCore;

  const { el, settings } = MCH;
  const { accounts, ask, toast, form, label, openPage, renderPanel, head, boxes } = MCH.app;
  const button = (t, fn, cls) => el('button', { type: 'button', class: cls || '', on: { click: fn } }, t);
  const newId = () => [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const twitch = () => accounts.filter((a) => a.platform === 'twitch' && (a.user || a.demo) && !a.stopped);
  const able = (a) => a.demo || (!!a.scopes && a.scopes.includes('user:write:chat'));

  /* ---------- answering ---------- */

  const state = new Map(), mine = new Set(), info = new Map(), queue = [];
  let working = false;
  const DONE = 'mch.cmd.done';
  // With two docks open, only one answers.
  function claim(id) {
    return MCH.withLock('mch.cmd', async () => {
      let d = [];
      try { d = JSON.parse(localStorage.getItem(DONE) || '[]'); } catch { /* start again */ }
      if (!Array.isArray(d)) d = [];
      if (d.includes(id)) return false;
      d.push(id);
      try { localStorage.setItem(DONE, JSON.stringify(d.slice(-60))); } catch { /* storage unavailable */ }
      return true;
    });
  }
  async function facts(a) {
    const old = info.get(a.id);
    if (old && Date.now() - old.at < 60000) return old.v;
    let v = {};
    try { const i = await a.channelInfo(); v = { title: i.title || '', game: i.game_name || '' }; } catch { /* left empty */ }
    info.set(a.id, { at: Date.now(), v });
    return v;
  }
  async function onMessage(m) {
    if (!settings.commandsOn || m.event || m.account.platform !== 'twitch' || settings.commandsOff.includes(m.account.id) || !able(m.account)) return;
    const text = m.parts.map((p) => p.text).join('').trim();
    if (mine.has(text) && (m.account.demo || (m.account.user && m.userId === m.account.user.id))) return; // never answers itself
    const hit = match(settings.commands, m, Date.now(), state);
    if (!hit || queue.length >= 10) return;
    if (!m.account.demo && !await claim(m.id)) return;
    queue.push({ m, hit });
    if (!working) work();
  }
  async function work() {
    working = true;
    while (queue.length) {
      const { m, hit } = queue.shift(), a = m.account, c = hit.command;
      try {
        c.count = (c.count || 0) + 1;
        MCH.saveSettings();
        const f = /\{(title|game)\}/.test(c.reply) ? await facts(a) : {}, up = a.viewers != null && a.startedAt ? Date.now() - Date.parse(a.startedAt) : null;
        const h = up == null ? 0 : Math.floor(up / 3600000), min = up == null ? 0 : Math.floor(up / 60000) % 60;
        const reply = fill(c.reply, { user: m.name, touser: (hit.args.split(/\s+/)[0] || m.name).replace(/^@/, ''), args: hit.args, channel: a.name, count: c.count, viewers: a.viewers == null ? 0 : a.viewers, uptime: up == null ? 'offline' : (h ? h + 'h ' : '') + min + 'm', title: f.title || '', game: f.game || '', commands: settings.commands.filter((x) => x.on && x.who === 'all').map((x) => x.name).join(', ') });
        if (reply) { mine.add(reply); if (mine.size > 50) mine.delete(mine.values().next().value); await a.say(reply); }
      } catch (e) { toast(c.name + ' was not answered: ' + e.message); }
      await MCH.sleep(1500); // Twitch limits how fast anyone may chat
    }
    working = false;
  }

  /* ---------- StreamElements ---------- */

  const SE = 'https://api.streamelements.com/kappa/v2/';
  let se = null, seLoad = 0; // { channel, name, list, token, problem }
  const seName = () => settings.seChannel || (twitch().find((a) => a.user) || { user: {} }).user.login || '';
  async function seCall(path, token, method, body) {
    const r = await fetch(SE + path, { method: method || 'GET', credentials: 'omit', headers: Object.assign(token ? { Authorization: 'Bearer ' + token } : {}, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? 'StreamElements did not accept the token' : r.status === 404 ? 'not found on StreamElements' : (j && typeof j.message === 'string' && j.message) || 'StreamElements error ' + r.status);
    return j;
  }
  async function seRefresh() {
    const id = ++seLoad, token = await MCH.secrets.get('streamelements');
    if (!settings.seOn) { se = null; return; }
    se = { list: null };
    renderPanel();
    try {
      const ch = token ? await seCall('channels/me', token) : await seCall('channels/' + encodeURIComponent(seName()));
      if (!/^[0-9a-f]{24}$/.test(ch._id || '')) throw new Error('that channel is not on StreamElements');
      const list = await seCall('bot/commands/' + ch._id, token);
      if (id !== seLoad) return;
      se = { channel: ch._id, name: ch.displayName || ch.username, token, list: (Array.isArray(list) ? list : []).filter((c) => c && typeof c.command === 'string').sort((a, b) => a.command.localeCompare(b.command)) };
    } catch (e) { if (id !== seLoad) return; se = { list: [], token, problem: e instanceof TypeError ? 'Could not reach StreamElements.' : 'Could not read it: ' + e.message + '.' }; }
    renderPanel();
  }
  async function seChange(fn, done) {
    try { await fn(); toast(done); } catch (e) { toast('Not done: ' + e.message); }
    seRefresh();
  }
  const seFields = (c) => [{ key: 'n', label: 'Command', value: c ? '!' + c.command : '!', max: 31 }, { key: 'r', label: 'Reply', value: c ? c.reply : '', max: 500 }, { key: 'w', label: 'Who can use it', type: 'select', value: String(c ? c.accessLevel : 100), options: Object.entries(LEVELS) },
    { key: 'g', label: 'Seconds before anyone can use it again', value: String(c && c.cooldown ? c.cooldown.global : 5), max: 5 }, { key: 'u', label: 'Seconds before the same person can', value: String(c && c.cooldown ? c.cooldown.user : 15), max: 5 }, { key: 'e', label: 'On', type: 'check', value: c ? c.enabled : true }];
  async function seEdit(c) {
    const v = await form(c ? 'Change !' + c.command + ' on StreamElements' : 'New StreamElements command', seFields(c), 'Save');
    if (!v) return;
    const name = cleanName(v.n), g = Number(v.g), u = Number(v.u);
    if (!name || !v.r.trim() || !Number.isInteger(g) || !Number.isInteger(u) || g < 0 || u < 0) { toast('It needs a one-word command, a reply, and whole seconds.'); return; }
    const body = { command: name.slice(1), reply: v.r.trim(), accessLevel: Number(v.w), enabled: v.e, cooldown: { global: g, user: u } };
    const keep = c ? Object.fromEntries(['aliases', 'keywords', 'titleKeywords', 'enabledOnline', 'enabledOffline', 'hidden', 'cost', 'type', 'regex'].filter((k) => c[k] !== undefined).map((k) => [k, c[k]])) : { type: 'say', enabledOnline: true, enabledOffline: true, hidden: false, cost: 0, aliases: [], keywords: [] };
    seChange(() => seCall('bot/commands/' + se.channel + (c ? '/' + encodeURIComponent(c._id) : ''), se.token, c ? 'PUT' : 'POST', Object.assign(keep, body)), 'Saved on StreamElements');
  }
  async function seDelete(c) {
    if (await ask('Delete !' + c.command + ' from StreamElements? This cannot be undone.', 'Delete')) seChange(() => seCall('bot/commands/' + se.channel + '/' + encodeURIComponent(c._id), se.token, 'DELETE'), 'Deleted');
  }

  /* ---------- the page ---------- */

  let tab = 'mine', find = '';
  async function edit(c) {
    const v = await form(c ? 'Change ' + c.name : 'New command', [{ key: 'n', label: 'Command', value: c ? c.name : '!', max: 31 }, { key: 'r', label: 'Reply', value: c ? c.reply : '', max: 500 }, { key: 'w', label: 'Who can use it', type: 'select', value: c ? c.who : 'all', options: Object.entries(WHO) },
      { key: 'g', label: 'Seconds before anyone can use it again', value: String(c ? c.wait : 5), max: 5 }, { key: 'u', label: 'Seconds before the same person can', value: String(c ? c.userWait : 15), max: 5 }, { key: 'e', label: 'On', type: 'check', value: c ? c.on : true }], 'Save');
    if (!v) return;
    const next = sanitize({ id: c ? c.id : newId(), name: v.n, reply: v.r, who: v.w, wait: Number(v.g), userWait: Number(v.u), on: v.e, count: c ? c.count : 0 });
    if (!next) { toast('It needs a one-word command and a reply.'); return; }
    if (settings.commands.some((x) => x.name === next.name && x.id !== next.id)) { toast(next.name + ' already exists.'); return; }
    if (!c && settings.commands.length >= 200) { toast('You have 200 commands. Delete one first.'); return; }
    settings.commands = (c ? settings.commands.map((x) => (x.id === c.id ? next : x)) : settings.commands.concat(next)).sort((a, b) => a.name.localeCompare(b.name));
    MCH.saveSettings();
    renderPanel();
    toast('Saved ' + next.name);
  }
  const hit = (a, b) => !find || (a + ' ' + b).toLowerCase().includes(find.toLowerCase());
  function row(name, reply, small, on, ...btns) { return el('div', { class: 'cmdRow' + (on ? '' : ' off') }, el('div', { class: 'cmdText' }, el('b', {}, name), el('span', {}, reply), el('small', {}, small)), el('div', { class: 'cmdBtns' }, ...btns)); }
  function myPage() {
    const kids = [], on = el('input', { type: 'checkbox', checked: settings.commandsOn });
    on.addEventListener('change', () => { settings.commandsOn = on.checked; MCH.saveSettings(); renderPanel(); });
    kids.push(el('p', { class: 'dim' }, 'The dock answers these as you, while OBS is open.'), el('label', { class: 'check' }, on, 'Answer commands'));
    for (const a of boxes().filter((x) => x.platform === 'twitch')) {
      const c = el('input', { type: 'checkbox', checked: !settings.commandsOff.includes(a.id) });
      c.addEventListener('change', () => { settings.commandsOff = settings.commandsOff.filter((x) => x !== a.id).concat(c.checked ? [] : [a.id]); MCH.saveSettings(); });
      kids.push(el('label', { class: 'check sub' }, c, 'In ' + label(a)));
    }
    if (twitch().length && !twitch().some(able)) kids.push(el('p', { class: 'warn' }, 'Sign out of Twitch and in again once, so the dock may answer.'));
    kids.push(el('div', { class: 'row left' }, button('Add a command', () => edit(null), 'primary'), settings.commands.length ? '' : button('Add some to start', () => {
      settings.commands = [['!commands', 'Commands: {commands}'], ['!uptime', '{channel} has been live for {uptime}'], ['!title', '{title}'], ['!game', 'Playing {game}'], ['!so', 'Go follow {touser} at twitch.tv/{touser}']].map(([name, reply], i) => sanitize({ id: newId(), name, reply, who: i === 4 ? 'mods' : 'all', wait: 5, userWait: 15, on: true, count: 0 })).sort((a, b) => a.name.localeCompare(b.name));
      MCH.saveSettings();
      renderPanel();
    })));
    const twins = new Set(se && se.list ? se.list.filter((c) => c.enabled).map((c) => '!' + c.command.toLowerCase()) : []);
    const list = settings.commands.filter((c) => hit(c.name, c.reply));
    if (!list.length) kids.push(el('p', { class: 'dim' }, settings.commands.length ? 'Nothing matches.' : 'None yet.'));
    kids.push(...list.map((c) => row(c.name, c.reply, WHO[c.who] + ' · ' + c.wait + ' s, ' + c.userWait + ' s each · used ' + (c.count || 0).toLocaleString() + (c.on && twins.has(c.name) ? ' · StreamElements answers this too' : ''), c.on,
      button(c.on ? 'On' : 'Off', () => { c.on = !c.on; MCH.saveSettings(); renderPanel(); }, c.on ? 'tog on' : 'tog'), button('Edit', () => edit(c)),
      button('Delete', async () => { if (await ask('Delete ' + c.name + '?', 'Delete')) { settings.commands = settings.commands.filter((x) => x.id !== c.id); MCH.saveSettings(); renderPanel(); } }, 'danger'))));
    kids.push(el('p', { class: 'dim' }, 'In a reply you can use {user}, {touser}, {args}, {channel}, {uptime}, {title}, {game}, {viewers}, {count} and {commands}.'));
    return kids;
  }
  function sePage() {
    const kids = [];
    if (!settings.seOn) {
      const n = el('input', { type: 'text', value: seName(), placeholder: 'Your Twitch name', 'aria-label': 'StreamElements channel', maxLength: 40, spellcheck: false });
      return [el('p', {}, 'See the commands StreamElements answers in your chat.'), el('label', {}, 'Channel', n), el('div', { class: 'row left' }, button('Show my StreamElements commands', () => {
        const v = n.value.trim().replace(/^@/, '').toLowerCase();
        if (!/^\w{2,40}$/.test(v)) { toast('Type your Twitch name.'); return; }
        settings.seChannel = v;
        settings.seOn = true;
        MCH.saveSettings();
        seRefresh();
      }, 'primary')), el('p', { class: 'dim' }, 'This asks StreamElements for that channel’s command list.')];
    }
    if (!se || !se.list) return [el('p', { class: 'dim' }, 'Reading from StreamElements…')];
    if (se.problem) kids.push(el('p', { class: 'warn' }, se.problem));
    else kids.push(el('p', { class: 'dim' }, se.list.length + ' commands on ' + se.name + '. ' + se.list.filter((c) => c.enabled).length + ' are on.'));
    if (se.token && !se.problem) kids.push(el('div', { class: 'row left' }, button('Add a command', () => seEdit(null), 'primary'), button('Refresh', seRefresh), button('Forget token', async () => { await MCH.secrets.del('streamelements'); seRefresh(); })));
    else {
      const t = el('input', { type: 'password', placeholder: 'JWT token', 'aria-label': 'StreamElements JWT token', autocomplete: 'off' });
      kids.push(el('div', { class: 'card' }, el('p', {}, 'To change them here, paste your JWT token once. In StreamElements open ', el('a', { href: 'https://streamelements.com/dashboard/account/channels', target: '_blank', rel: 'noopener' }, 'Account > Channels'), ', choose Show secrets and copy JWT Token. It is kept encrypted on this PC and sent only to StreamElements. Treat it like a password.'), t,
        el('div', { class: 'row left' }, button('Save token', async () => { const v = t.value.trim(); if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(v)) { toast('That does not look like a JWT token.'); return; } t.value = ''; await MCH.secrets.set('streamelements', v); seRefresh(); }, 'primary'), button('Refresh', seRefresh), button('Stop showing', () => { settings.seOn = false; MCH.saveSettings(); se = null; renderPanel(); }))));
    }
    const list = se.list.filter((c) => hit('!' + c.command, c.reply || ''));
    kids.push(...list.slice(0, 400).map((c) => row('!' + c.command, c.reply || '', (LEVELS[c.accessLevel] || 'Level ' + c.accessLevel) + (c.cooldown ? ' · ' + c.cooldown.global + ' s, ' + c.cooldown.user + ' s each' : '') + ((c.aliases || []).length ? ' · also ' + c.aliases.map((x) => '!' + x).join(', ') : ''), c.enabled,
      ...(se.token && !se.problem ? [button(c.enabled ? 'On' : 'Off', () => seChange(() => seCall('bot/commands/' + se.channel + '/' + encodeURIComponent(c._id), se.token, 'PUT', Object.assign({}, c, { enabled: !c.enabled })), '!' + c.command + ' is ' + (c.enabled ? 'off' : 'on')), c.enabled ? 'tog on' : 'tog'), button('Edit', () => seEdit(c)), button('Delete', () => seDelete(c), 'danger')] : [el('small', { class: 'dim' }, c.enabled ? 'On' : 'Off')]))));
    return kids;
  }
  function page() {
    const b = (id, t) => { const x = button(t, () => { tab = id; renderPanel(); if (id === 'se' && settings.seOn && !se) seRefresh(); }, tab === id ? 'sel' : ''); x.setAttribute('aria-pressed', String(tab === id)); return x; };
    const search = el('input', { type: 'text', value: find, placeholder: 'Find a command', 'aria-label': 'Find a command', spellcheck: false, class: 'cmdFind' });
    search.addEventListener('input', () => { find = search.value; const p = search.selectionStart; renderPanel(); const n = document.querySelector('.cmdFind'); if (n) { n.focus(); n.setSelectionRange(p, p); } });
    return [head('Commands', MCH.icon('bang')), el('div', { class: 'tabs' }, b('mine', 'My commands'), b('se', 'StreamElements')), search, ...(tab === 'mine' ? myPage() : sePage())];
  }
  function open() { openPage(page, 'commands'); if (settings.seOn && !se) seRefresh(); }
  MCH.commands = { open, onMessage };
})();
