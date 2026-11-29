(function () {
  'use strict';
  // The viewer card: click a name in chat for everything you can do about that person.
  const { el, settings } = MCH;
  const { accounts, ask, toast, form, act, punish, customTimeout, label, logo, section, renderPanel, history, searchFor } = MCH.app;
  const sheet = document.getElementById('card');
  let m = null, info = null, load = 0, opener = null, showLines = false;

  const copyText = (t) => t.parts.map((p) => p.text).join('');
  const go = (url) => window.open(url, '_blank', 'noopener');
  const text = (key, name, max, value) => ({ key, label: name, max, value });
  const twitch = () => accounts.filter((a) => a.platform === 'twitch' && (a.user || a.demo) && !a.stopped);
  const me = () => m && (m.account.demo ? m.login === m.account.name.toLowerCase() : m.account.user && m.userId === m.account.user.id);
  const isMod = () => (info ? info.mod : m.roles.includes('moderator') || m.roles.includes('lead_moderator'));
  const isVip = () => (info ? info.vip : m.roles.includes('vip'));
  const SCOPE = { bans: 'moderator:manage:banned_users', msgs: 'moderator:manage:chat_messages', mods: 'channel:manage:moderators', vips: 'channel:manage:vips', warn: 'moderator:manage:warnings', watch: 'moderator:manage:suspicious_users', block: 'user:manage:blocked_users', whisper: 'user:manage:whispers', write: 'user:write:chat', shout: 'moderator:manage:shoutouts', raid: 'channel:manage:raids', terms: 'moderator:manage:blocked_terms', announce: 'moderator:manage:announcements' };

  async function after(ok) { if (ok) await refresh(); }
  const time = (secs, words) => async () => { if (await modFirst('time out')) { await punish(m, secs, words); refresh(); } };
  // Timing out or banning a moderator is unusual, so it asks.
  async function modFirst(what) { return !isMod() || ask(m.name + ' is a moderator. Still ' + what + '?', 'Continue'); }

  async function setMod(on) {
    const a = m.account, n = m.name, id = m.userId;
    if (on && isVip()) {
      if (!await ask(n + ' is a VIP. Twitch allows one or the other.\nRemove VIP and make them a moderator?', 'Make moderator')) return;
      if (!await act(() => a.removeVip(id), n + ' is no longer a VIP')) return;
    } else if (!await ask(on ? 'Make ' + n + ' a moderator of ' + a.name + '?' : 'Remove ' + n + ' as a moderator of ' + a.name + '?', on ? 'Make moderator' : 'Remove')) return;
    after(await act(() => (on ? a.addMod(id) : a.removeMod(id)), n + (on ? ' is now a moderator' : ' is no longer a moderator')));
  }
  async function setVip(on) {
    const a = m.account, n = m.name, id = m.userId;
    if (on && isMod()) {
      if (!await ask(n + ' is a moderator. Twitch allows one or the other.\nRemove moderator and make them a VIP?', 'Make VIP')) return;
      if (!await act(() => a.removeMod(id), n + ' is no longer a moderator')) return;
    } else if (!await ask(on ? 'Make ' + n + ' a VIP of ' + a.name + '?' : 'Remove ' + n + ' as a VIP of ' + a.name + '?', on ? 'Make VIP' : 'Remove')) return;
    after(await act(() => (on ? a.addVip(id) : a.removeVip(id)), n + (on ? ' is now a VIP' : ' is no longer a VIP')));
  }
  async function banReason() {
    if (!await modFirst('ban')) return;
    const x = m, v = await form('Ban ' + x.name + ' from ' + x.account.name, [text('r', 'Reason (optional, they may see it)', 500)], 'Ban');
    if (v) after(await act(() => x.account.ban(x.userId, 0, v.r.trim()), x.name + ' banned', () => act(() => x.account.unban(x.userId), x.name + ' can chat again')));
  }
  async function banAll() {
    const x = m, list = twitch().filter((a) => a.can(SCOPE.bans));
    if (!await ask('Ban ' + x.name + ' on all your Twitch accounts?\n' + list.map(label).join(', '), 'Ban on all')) return;
    const done = [], bad = [];
    for (const a of list) { try { await a.ban(x.userId, 0, ''); done.push(a); } catch (e) { bad.push(label(a) + ': ' + e.message); } }
    toast(done.length ? x.name + ' banned on ' + done.map(label).join(', ') + (bad.length ? '. Not on ' + bad.join(' ') : '') : 'Not done. ' + bad.join(' '),
      done.length ? () => act(async () => { for (const a of done) await a.unban(x.userId); }, x.name + ' can chat again') : null);
    refresh();
  }
  async function one(title, fields, ok, fn, done) {
    const x = m, v = await form(title, fields, ok);
    if (!v) return;
    if (fields[0] && !v[fields[0].key].trim()) { toast('Nothing was typed, so nothing was done.'); return; }
    after(await act(() => fn(x, v), done(x)));
  }

  // Every option. scope: what the sign-in needs. msg: needs the message itself. any: works on read-only platforms.
  const GROUPS = [
    ['Roles', {
      mod: { name: 'Moderator', scope: SCOPE.mods, on: isMod, run: () => setMod(!isMod()) },
      vip: { name: 'VIP', scope: SCOPE.vips, on: isVip, run: () => setVip(!isVip()) },
    }],
    ['Timeout', {
      purge: { name: 'Clear their messages', scope: SCOPE.bans, run: async () => { const x = m; if (await modFirst('clear messages from')) after(await act(() => x.account.ban(x.userId, 1), 'Cleared messages from ' + x.name)); } },
      t10s: { name: '10 sec', scope: SCOPE.bans, run: time(10, '10 seconds') }, t1m: { name: '1 min', scope: SCOPE.bans, run: time(60, '1 minute') }, t5m: { name: '5 min', scope: SCOPE.bans, run: time(300, '5 minutes') },
      t10m: { name: '10 min', scope: SCOPE.bans, run: time(600, '10 minutes') }, t30m: { name: '30 min', scope: SCOPE.bans, run: time(1800, '30 minutes') }, t1h: { name: '1 hour', scope: SCOPE.bans, run: time(3600, '1 hour') },
      t4h: { name: '4 hours', scope: SCOPE.bans, run: time(14400, '4 hours') }, t1d: { name: '1 day', scope: SCOPE.bans, run: time(86400, '1 day') }, t1w: { name: '1 week', scope: SCOPE.bans, run: time(604800, '1 week') }, t2w: { name: '2 weeks', scope: SCOPE.bans, run: time(1209600, '2 weeks') },
      custom: { name: 'Custom', scope: SCOPE.bans, run: async () => { if (await modFirst('time out')) { await customTimeout(m); refresh(); } } },
    }],
    ['Ban', {
      ban: { name: 'Ban', red: true, scope: SCOPE.bans, run: async () => { if (await modFirst('ban')) { await punish(m, 0); refresh(); } } },
      banWhy: { name: 'Ban with reason', red: true, scope: SCOPE.bans, run: banReason },
      banAll: { name: 'Ban on all my accounts', red: true, scope: SCOPE.bans, show: () => twitch().length > 1, run: banAll },
      unban: { name: 'Unban / end timeout', scope: SCOPE.bans, run: async () => { const x = m; after(await act(() => x.account.unban(x.userId), x.name + ' can chat again')); } },
    }],
    ['This message', {
      reply: { name: 'Reply', scope: SCOPE.write, msg: true, run: () => { const x = m; close(); MCH.send.reply(x); } },
      del: { name: 'Delete message', red: true, scope: SCOPE.msgs, msg: true, run: async () => { const x = m; await act(() => x.account.deleteMessage(x.id), 'Message deleted'); } },
      pin: { name: 'Pin message', scope: SCOPE.msgs, msg: true, run: () => MCH.pins.pin(m) },
      unpin: { name: 'Unpin message', scope: SCOPE.msgs, msg: true, run: async () => { const x = m; await act(() => x.account.unpin(x.id), 'Unpinned'); MCH.pins.check(x.account); } },
      announce: { name: 'Announce it', scope: SCOPE.announce, msg: true, run: async () => { const x = m, t = (x.name + ': ' + copyText(x)).slice(0, 500); if (await ask('Post this as an announcement?\n' + t, 'Announce')) await act(() => x.account.announce(t, 'primary'), 'Announced'); } },
      phrase: { name: 'Block a word from it', scope: SCOPE.terms, msg: true, run: () => one('Block a word or phrase', [text('t', 'Nobody can say this in your chat', 500, copyText(m).trim().slice(0, 500))], 'Block', (x, v) => x.account.blockTerm(v.t.trim()), () => 'Blocked') },
      copy: { name: 'Copy message', msg: true, any: true, run: async () => toast(await MCH.copy(copyText(m)) ? 'Message copied' : 'Could not copy') },
    }],
    ['Safety', {
      warn: { name: 'Warn', scope: SCOPE.warn, run: () => one('Warn ' + m.name, [text('t', 'Reason (they must accept it to chat)', 500)], 'Warn', (x, v) => x.account.warn(x.userId, v.t.trim()), (x) => x.name + ' warned') },
      monitor: { name: 'Monitor', scope: SCOPE.watch, run: async () => { const x = m; after(await act(() => x.account.suspicious(x.userId, 'ACTIVE_MONITORING'), 'Monitoring ' + x.name)); } },
      restrict: { name: 'Restrict', scope: SCOPE.watch, run: async () => { const x = m; if (await ask('Restrict ' + x.name + '? Viewers will not see their messages, but mods will.', 'Restrict')) after(await act(() => x.account.suspicious(x.userId, 'RESTRICTED'), x.name + ' restricted')); } },
      trust: { name: 'Stop monitoring', scope: SCOPE.watch, run: async () => { const x = m; after(await act(() => x.account.suspicious(x.userId, ''), x.name + ' is not marked any more')); } },
      block: { name: 'Block on my account', red: true, scope: SCOPE.block, run: async () => { const x = m; if (await ask('Block ' + x.name + ' on ' + x.account.name + '? They cannot whisper, follow or host you.', 'Block')) await act(() => x.account.block(x.userId), x.name + ' blocked', () => act(() => x.account.unblock(x.userId), x.name + ' unblocked')); } },
      unblock: { name: 'Unblock', scope: SCOPE.block, run: async () => { const x = m; await act(() => x.account.unblock(x.userId), x.name + ' unblocked'); } },
    }],
    ['Community', {
      shout: { name: 'Shoutout', scope: SCOPE.shout, live: true, run: async () => { const x = m; await act(() => x.account.shoutout(x.userId), x.name + ' got a shoutout'); } },
      raid: { name: 'Raid them', scope: SCOPE.raid, live: true, run: async () => { const x = m; if (await ask('Send ' + x.account.name + '’s viewers to ' + x.name + '? Twitch starts a countdown you can cancel.', 'Raid')) await act(() => x.account.raid(x.userId), 'Raid on ' + x.name + ' starting'); } },
      mention: { name: 'Mention in chat', scope: SCOPE.write, run: () => one('Message to @' + m.name, [text('t', 'Message', 480)], 'Send', (x, v) => x.account.say('@' + x.login + ' ' + v.t.trim()), () => 'Sent') },
      whisper: { name: 'Whisper', scope: SCOPE.whisper, run: () => one('Whisper to ' + m.name, [text('t', 'Only they see it. Needs a verified phone on your account.', 500)], 'Send', (x, v) => x.account.whisper(x.userId, v.t.trim()), () => 'Whisper sent, if Twitch allowed it') },
    }],
    ['TikTok', {
      ttMute: { name: 'Mute on TikTok', any: true, show: () => m.account.platform === 'tiktok', run: () => MCH.app.tiktokMod(m, 'Mute') },
      ttBan: { name: 'Ban on TikTok', red: true, any: true, show: () => m.account.platform === 'tiktok', run: () => MCH.app.tiktokMod(m, 'Ban') },
    }],
    ['More', {
      find: { name: 'Their messages', any: true, run: () => { const n = m.login; close(); searchFor('from:' + n); } },
      profile: { name: 'Profile', any: true, run: () => go(m.account.profileUrl(m.login)) },
      twitchCard: { name: 'Twitch’s own card', run: () => go('https://www.twitch.tv/popout/' + encodeURIComponent(m.account.user ? m.account.user.login : m.account.name.toLowerCase()) + '/viewercard/' + encodeURIComponent(m.login)) },
      report: { name: 'Report on Twitch', run: () => go('https://www.twitch.tv/' + encodeURIComponent(m.login) + '/report') },
      copyName: { name: 'Copy username', any: true, run: async () => toast(await MCH.copy(m.login) ? 'Copied ' + m.login : 'Could not copy') },
    }],
  ];
  const SELF = ['find', 'profile', 'copyName', 'copy', 'del', 'pin', 'unpin', 'announce', 'phrase', 'twitchCard'];

  function whyNot(id, t) {
    const a = m.account;
    if (a.readOnly) return t.any ? '' : a.readOnly;
    if (a.stopped) return 'This account is not connected';
    if (me() && !SELF.includes(id)) return 'This is you';
    if (t.scope && !a.can(t.scope)) return 'Sign out of Twitch and in again to allow this';
    if (t.live && a.viewers == null) return 'Only works while this channel is live';
    return '';
  }
  function ago(iso) {
    const d = Math.floor((Date.now() - Date.parse(iso)) / 86400000);
    if (!Number.isFinite(d)) return '';
    if (d < 1) return 'today';
    if (d < 60) return d + (d === 1 ? ' day ago' : ' days ago');
    if (d < 730) return Math.floor(d / 30.4) + ' months ago';
    return Math.floor(d / 365.25) + ' years ago';
  }
  function facts() {
    const lines = history().filter((x) => x.account === m.account && x.userId === m.userId), out = [];
    const fact = (k, v, cls) => out.push(el('span', { class: 'fact ' + (cls || '') }, el('small', {}, k), v));
    if (m.account.readOnly) fact('Status', m.account.readOnly);
    else if (!info) fact('Twitch', 'Reading…');
    else {
      if (info.banned) fact('Status', info.banEnds ? 'Timed out until ' + MCH.time12(info.banEnds) : 'Banned', 'bad');
      if (info.followKnown) fact('Follows you', info.followed ? ago(info.followed) : 'No');
      if (info.sub) fact('Sub', info.sub);
      if (info.created) fact('Account made', ago(info.created));
    }
    fact('Messages here', lines.length.toLocaleString());
    return [el('div', { class: 'facts' }, ...out), lines];
  }
  function draw() {
    if (!m || sheet.hidden) return;
    const at = sheet.scrollTop, f = sheet.contains(document.activeElement) ? document.activeElement.textContent : null;
    // Their chat badges, with the moderator and VIP ones kept up to date.
    const was = (m.badges || m.roles.map((r) => ({ set: r }))).filter((b) => !['moderator', 'lead_moderator', 'vip'].includes(b.set) || (b.set === 'vip' ? isVip() : isMod()));
    for (const [on, set] of [[isMod(), 'moderator'], [isVip(), 'vip']]) if (on && !was.some((b) => b.set === set || (set === 'moderator' && b.set === 'lead_moderator'))) was.unshift({ set, id: '1' });
    const shown = { account: m.account, roles: [], badges: was };
    const name = el('b', { class: 'cardName' }, m.name);
    name.style.color = MCH.look.nameColor(m, Object.assign({}, MCH.themes ? MCH.themes.colors() : settings.colors, { auto: true }));
    const [factRow, lines] = facts();
    const kids = [el('div', { class: 'cardHead' }, info && info.avatar ? el('img', { class: 'avatar', alt: '', src: info.avatar, on: { error: (e) => e.target.replaceWith(MCH.icon('person')) } }) : MCH.icon('person'),
      el('span', { class: 'cardWho' }, el('span', {}, logo(m.account.platform), ' ', name, ' ', MCH.app.badges(shown)), el('small', {}, (m.name.toLowerCase() === m.login ? '' : m.login + ' · ') + 'in ' + label(m.account))),
      el('button', { type: 'button', on: { click: close } }, 'Close')), factRow];
    if (copyText(m)) kids.push(el('p', { class: 'cardMsg' + (m.removed ? ' gone' : '') }, copyText(m)));
    for (const [title, items] of GROUPS) {
      const show = Object.entries(items).filter(([id, t]) => !settings.cardHidden.includes(id) && (!t.show || t.show()) && !(t.msg && !m.id));
      if (!show.length || (m.account.readOnly && !show.some(([, t]) => t.any))) continue;
      kids.push(el('h4', {}, title), el('div', { class: 'opts' }, ...show.filter(([, t]) => !m.account.readOnly || t.any).map(([id, t]) => {
        const why = whyNot(id, t), on = t.on && !why ? !!t.on() : null;
        const b = el('button', { type: 'button', class: 'opt' + (t.red ? ' red' : '') + (on ? ' isOn' : ''), disabled: !!why, title: why, on: { click: () => t.run() } }, t.name, on == null ? '' : el('span', { class: 'sw' }, on ? 'On' : 'Off'));
        if (on != null) b.setAttribute('aria-pressed', String(on));
        return b;
      })));
    }
    if (lines.length > 1) {
      const last = lines.slice(-30);
      kids.push(el('button', { type: 'button', class: 'wide', on: { click: () => { showLines = !showLines; draw(); } } }, (showLines ? 'Hide' : 'Show') + ' their last ' + last.length + ' messages'));
      if (showLines) kids.push(el('div', { class: 'cardLines' }, ...last.map((x) => el('p', { class: x.removed ? 'gone' : '' }, el('small', {}, MCH.time12(x.at) + ' '), copyText(x)))));
    }
    sheet.replaceChildren(...kids);
    sheet.scrollTop = at;
    if (f) { const b = [...sheet.querySelectorAll('button')].find((x) => x.textContent === f && !x.disabled); if (b) b.focus(); }
  }
  async function refresh() {
    if (!m || sheet.hidden) return;
    const x = m, id = ++load;
    if (x.account.readOnly || x.account.stopped) { info = null; draw(); return; }
    let got = null;
    try { got = await x.account.viewer(x.userId, x.roles); } catch { got = { mod: x.roles.includes('moderator') || x.roles.includes('lead_moderator'), vip: x.roles.includes('vip') }; }
    if (id !== load || m !== x) return;
    info = got;
    draw();
  }
  function open(message) {
    opener = document.activeElement;
    m = message;
    info = null;
    showLines = false;
    sheet.hidden = false;
    sheet.scrollTop = 0;
    draw();
    const b = sheet.querySelector('.cardHead button');
    if (b) b.focus(); // a stray Enter only closes it
    refresh();
  }
  function close() {
    if (sheet.hidden) return;
    sheet.hidden = true;
    m = info = null;
    load++;
    if (opener && opener.isConnected) opener.focus();
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden && !document.getElementById('dialog').open) { e.stopPropagation(); close(); } }, true);
  // Clicking chat beside the card closes it.
  document.getElementById('chatWrap').addEventListener('click', (e) => { if (!sheet.hidden && !e.target.closest('.name')) close(); });

  function settingsSection() {
    const all = GROUPS.flatMap(([, t]) => Object.keys(t));
    const set = (hidden) => { settings.cardHidden = hidden; MCH.saveSettings(); draw(); };
    const b = (t, fn) => el('button', { type: 'button', on: { click: fn } }, t);
    const kids = [el('p', { class: 'dim' }, 'Tick the options you want when you click a name.'), el('div', { class: 'row left' }, b('Show all', () => { set([]); renderPanel(); }), b('Hide all', () => { set(all); renderPanel(); }))];
    for (const [title, items] of GROUPS) {
      kids.push(el('h4', {}, title));
      for (const [id, t] of Object.entries(items)) {
        const c = el('input', { type: 'checkbox', checked: !settings.cardHidden.includes(id) });
        c.addEventListener('change', () => set(settings.cardHidden.filter((x) => x !== id).concat(c.checked ? [] : [id])));
        kids.push(el('label', { class: 'check' }, c, t.name));
      }
    }
    return section('Viewer card', ...kids);
  }
  MCH.card = { open, close, settingsSection, draw, is: (x) => m === x, groups: GROUPS };
})();
