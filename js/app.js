(function () {
  'use strict';
  const { el, settings } = MCH;
  const $ = (id) => document.getElementById(id);
  const chat = $('chat'), jump = $('jump'), menu = $('menu'), panel = $('panel'), dialog = $('dialog');
  const KEEP = 1000;        // lines kept while following chat
  const KEEP_PAUSED = 3000; // hard limit while scrolled up

  const accounts = [];

  /* ---------- accounts and header ---------- */

  const logo = MCH.logo;
  // The saved settings of one account. Demo accounts keep theirs only while open.
  const cfgOf = (a) => settings.accounts.find((c) => c.id === a.id) || a.cfg || {};
  const label = (a) => cfgOf(a).nick || a.name;
  const shows = (a) => cfgOf(a).chat !== false;
  const cols = () => (MCH.themes ? MCH.themes.colors() : settings.colors);
  const backOf = (a) => MCH.look.backOf(a, cols(), cfgOf(a).bg);
  const nameColor = (m) => { const bg = backOf(m.account), c = cols(); return MCH.look.nameColor(m, bg ? Object.assign({}, c, { bg }) : c, cfgOf(m.account).color); };
  // Each chat can have its own background, with text that stays readable on it.
  function paintRow(row) {
    const bg = backOf(row.msg.account), n = row.querySelector('.name');
    if (n) n.style.color = nameColor(row.msg);
    const c = bg ? MCH.look.on(bg, cols()) : null;
    row.style.background = bg;
    row.style.color = c ? c.text : '';
    if (c) row.style.setProperty('--chat-time', c.time); else row.style.removeProperty('--chat-time');
  }

  // Every account box, in the saved order, including ones that are turned off.
  function boxes() {
    if (settings.demo) return accounts;
    return settings.accounts.map((c) => accounts.find((a) => a.id === c.id) || { id: c.id, platform: c.platform, name: c.channel || MCH.platforms.INFO[c.platform].name, status: 'off', note: 'Turned off', viewers: null, off: true });
  }
  // One slim row per account: logo, name, viewers, chat switch.
  function box(a) {
    const c = cfgOf(a), name = label(a);
    const text = a.link ? 'Open' : a.off ? 'Off' : a.viewers == null ? 'Offline' : a.viewers.toLocaleString();
    const main = el('button', { type: 'button', class: 'statMain', title: name + ': ' + a.note + '. Click for its settings', on: { click: () => MCH.accounts.open(a.id) } },
      logo(a.platform), el('span', { class: 'acctName' }, name), el('span', { class: 'dot ' + a.status }), c.viewers === false ? null : el('b', { class: a.viewers == null ? 'none' : '' }, text));
    let side = null;
    if (a.link) side = el('button', { type: 'button', class: 'chatBtn', title: 'Open ' + name + ' in your browser', 'aria-label': 'Open ' + name, on: { click: () => window.open(a.link, '_blank', 'noopener') } }, MCH.icon('link'));
    else {
      const on = c.chat !== false;
      side = el('button', { type: 'button', class: 'chatBtn', title: on ? 'Hide chat from ' + name : 'Show chat from ' + name, 'aria-label': 'Chat from ' + name, on: { click: () => MCH.accounts.setChat(a, !on) } }, MCH.icon(on ? 'chat' : 'chatOff'));
      side.setAttribute('aria-pressed', String(on));
    }
    const row = el('span', { class: 'acct stat' + (a.off || c.chat === false ? ' quiet' : '') }, main, side), bg = backOf(a);
    if (bg && !a.link) { row.classList.add('tinted'); row.style.setProperty('--tint', bg); }
    return row;
  }
  let lastBoxes = '';
  function renderTop() {
    const list = boxes();
    // Skip identical redraws so a click is never lost to a rebuild.
    const key = JSON.stringify([settings.demo, list.map((a) => [a.id, a.status, a.note, a.viewers, a.name, a.off, a.link, cfgOf(a)]), settings.colors.bgs]);
    if (key !== lastBoxes) {
      lastBoxes = key;
      const f = document.activeElement && $('accounts').contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') || document.activeElement.title : null;
      if (MCH.boxes) MCH.boxes.draw(true); else $('accounts').replaceChildren(...list.map(box));
      if (f) { const b = [...$('accounts').querySelectorAll('button')].find((n) => (n.getAttribute('aria-label') || n.title) === f); if (b) b.focus(); }
      const live = accounts.filter((a) => a.viewers != null && cfgOf(a).total !== false);
      $('total').replaceChildren(...(live.length ? [MCH.icon('eye'), el('b', {}, live.reduce((n, a) => n + a.viewers, 0).toLocaleString()), el('span', {}, 'watching')] : []));
    }
    // Clean mode can hide the status dots, so the corner button carries trouble.
    const bad = ['error', 'reconnecting'].find((s) => accounts.some((a) => a.status === s));
    $('corner').className = bad || '';
    if (MCH.mod) MCH.mod.update();
    $('corner').title = bad ? 'Show everything (a connection needs attention)' : 'Show everything';
    status();
  }

  // The middle of the top row: Live, Offline, or what it is waiting for.
  function status() {
    const on = accounts.some((a) => a.viewers != null) || !!(MCH.live && MCH.live.onAir());
    const waiting = !on && accounts.length > 0 && accounts.every((a) => a.status === 'reconnecting');
    const s = $('status'), text = on ? 'Live' : waiting ? 'Connecting' : boxes().length ? 'Offline' : 'No accounts yet';
    if (s.textContent !== text) s.textContent = text;
    s.className = on ? 'live' : waiting ? 'warnText' : '';
    $('demoTag').hidden = !settings.demo;
    if (MCH.conn) MCH.conn.check();
    fit();
  }
  // Uses the biggest of four sizes that leaves most of the dock for chat. It only picks again when the dock itself
  // changes size (or accounts are added), never just because a number changed, so nothing jumps on its own.
  // With Pick the size by itself off, the size is yours (Settings > Size and layout) and never changes.
  let fitKey = '', fitTimer = 0;
  function fit(force) {
    place();
    const root = document.documentElement;
    document.body.style.zoom = settings.uiAuto ? '' : String(settings.uiZoom / 100);
    if (moved()) { root.className = ''; fitKey = ''; return; } // js/arrange.js fits its own pieces
    if (!settings.uiAuto) { root.className = ''; fitKey = ''; return; }
    const key = [innerWidth, innerHeight, accounts.length, settings.boxLayout, settings.boxFit, document.body.classList.contains('statsMode'), $('today').hidden].join('|');
    if (!force && key === fitKey) return;
    fitKey = key;
    const room = innerHeight * 0.5;
    for (const s of ['', 'snug', 'tinySize', 'mini']) {
      root.className = s;
      const strip = $('today');
      strip.classList.remove('short');
      if (!strip.hidden && !document.body.classList.contains('statsMode') && strip.lastElementChild && strip.lastElementChild.offsetTop > strip.firstElementChild.offsetTop) strip.classList.add('short');
      const cut = [...document.querySelectorAll('#top .statMain .bxView, #top .statMain > b')].some((b) => b.getBoundingClientRect().right > b.closest('.statMain').getBoundingClientRect().right + 1);
      if (!cut && $('top').offsetHeight + $('alert').offsetHeight + $('tabs').offsetHeight <= room) break;
    }
  }
  addEventListener('resize', () => { clearTimeout(fitTimer); fitTimer = setTimeout(() => fit(true), 200); });

  function emit(event, data) {
    if (event === 'message') { if (hidden(data)) return; queue(data); if (MCH.commands) MCH.commands.onMessage(data); if (MCH.clips) MCH.clips.onMessage(data); }
    else if (event === 'remove') remove(data);
    else if (event === 'status') { if (accounts.includes(data)) { renderTop(); MCH.accounts.changed(data); } }
    else if (event === 'badges') redrawBadges(data);
    else if (event === 'pin') { if (MCH.pins) MCH.pins.set(data.account, data.pin); }
    else if (event === 'authLost') MCH.accounts.lost(data);
    else if (event === 'news') { if (MCH.raid) MCH.raid.onEvent(data.account, data.type, data.event); if (MCH.activity) MCH.activity.add(data.account, MCH.activityCore.fromTwitch(data.type, data.event)); } else if (event === 'activity') { if (MCH.activity) MCH.activity.add(data.account, data.event); }
  }

  // The word filter: each account's own words, plus words hidden for every account.
  const filters = new Map();
  function filterOf(a) {
    const key = settings.filterWords + '\u0000' + (cfgOf(a).words || '');
    let f = filters.get(a.id);
    if (!f || f.key !== key) { f = { key, re: MCH.words.test(settings.filterWords + '\n' + (cfgOf(a).words || '')) }; filters.set(a.id, f); }
    return f.re;
  }
  function hidden(m) {
    const re = filterOf(m.account);
    if (!re || m.roles.includes('broadcaster') || !re.test(m.parts.map((p) => p.text).join(''))) return false;
    m.account.hiddenCount = (m.account.hiddenCount || 0) + 1;
    if (!settings.filterPeek) return true;
    m.filtered = true;
    return false;
  }
  // Moderating a TikTok viewer happens in TikTok's own LIVE Producer, signed in as that account.
  async function tiktokMod(m, what) {
    const acct = label(m.account), handle = '@' + ((m.account.cfg && m.account.cfg.channel) || m.account.name);
    const copied = await MCH.copy(m.login);
    if (!await ask(what + ' ' + m.name + ' (@' + m.login + ')\nThis came from ' + acct + ' (' + handle + ').\n\nTikTok only lets you do this itself, so LIVE Producer opens. Make sure it is signed in as ' + handle + ', then click their name in its chat.' + (copied ? '\n\n@' + m.login + ' is copied, so you can paste it to find them.' : ''), 'Open LIVE Producer')) return;
    window.open(TT_PRODUCER, '_blank', 'noopener');
  }
  const TT_PRODUCER = 'https://livecenter.tiktok.com/producer';

  function add(a) { accounts.push(a); renderTop(); a.start(); }
  function drop(a) { a.stop(); const i = accounts.indexOf(a); if (i >= 0) accounts.splice(i, 1); renderTop(); }

  let booting = 0;
  async function boot() {
    const mine = ++booting;
    if (MCH.live) MCH.live.start();
    accounts.slice().forEach(drop);
    pending = [];
    log = [];
    logAccounts.clear();
    detached = false;
    following = true;
    missed = 0;
    chat.replaceChildren();
    if (MCH.card) MCH.card.close();
    closeSearch();
    showJump();
    if (MCH.activity) MCH.activity.reset();
    if (MCH.pins) MCH.pins.reset();
    if (MCH.accounts && await MCH.accounts.importSaved()) { if (mine !== booting) return; settings.demo = false; MCH.saveSettings(); }
    if (settings.demo) { add(new MCH.DemoAccount(emit)); add(new MCH.DemoAccount(emit, 'tiktok')); return; }
    restoreOld(mine);
    await MCH.accounts.connectAll(() => mine === booting && !settings.demo);
  }
  // Chat from before OBS restarted, read-only and dimmed, above the new messages.
  let restored = false;
  async function restoreOld(mine) {
    if (restored || !settings.historyRestore || !MCH.history) return;
    restored = true;
    const list = await MCH.history.recent(60);
    if (!list.length || mine !== booting || settings.demo) return;
    const was = following;
    chat.prepend(...MCH.history.rows(list), el('div', { class: 'oldDay now' }, 'Above: chat from before OBS restarted'));
    if (was) toBottom();
  }
  // After an account's chat is switched on or off.
  function applyShown() {
    for (const row of document.querySelectorAll('#chat .line')) if (row.msg) row.hidden = !shows(row.msg.account);
    if (query && !sBar.hidden) runSearch();
    if (MCH.pins) MCH.pins.draw();
    if (following) toBottom();
  }

  /* ---------- chat ---------- */

  const LOG_MAX = 30000; // messages kept for search since the dock opened
  const CHUNK = 150;     // lines added at a time when reading back
  let pending = [], flushTimer = null, following = true, missed = 0;
  let log = [], seq = 0, detached = false; // detached: showing an older part of chat
  const logAccounts = new Map();

  function queue(m) {
    m.seq = seq++;
    if (MCH.history) MCH.history.add(m, nameColor(m));
    if (MCH.recap) MCH.recap.onMessage(m);
    log.push(m);
    if (log.length > LOG_MAX + 1000) log.splice(0, log.length - LOG_MAX);
    logAccounts.set(MCH.search.accountKey(m.account), { platform: m.account.platform, name: m.account.name });
    pending.push(m);
    if (pending.length > KEEP) pending.shift();
    if (!flushTimer) flushTimer = setTimeout(flush, 60);
  }

  function flush() {
    flushTimer = null;
    const batch = pending;
    pending = [];
    if (!batch.length) return;
    // The scroll event can arrive after this, so check for a scroll up here too.
    if (following && chat.scrollTop < lastTop - 5 && !atBottom()) following = false;
    if (detached) { missed += batch.length; showJump(); searchBatch(batch, []); return; }
    const rows = batch.map(line);
    chat.append(...rows);
    const max = following ? KEEP : KEEP_PAUSED;
    while (chat.childElementCount > max) chat.firstElementChild.remove();
    if (following) toBottom();
    else { missed += batch.filter((m) => shows(m.account)).length; showJump(); }
    searchBatch(batch, rows);
  }

  // Rebuilds chat around one message, when it has scrolled out of the live feed.
  function renderAround(m) {
    const i = m.seq - log[0].seq, end = Math.min(log.length, i + CHUNK);
    chat.replaceChildren(...log.slice(Math.max(0, i - CHUNK), end).map(line));
    detached = end < log.length;
  }
  function renderLatest() {
    flush();
    detached = false;
    chat.replaceChildren(...log.slice(-KEEP).map(line));
    markAll();
  }
  // Reading past either end of what is drawn brings in more of the log.
  function readOn() {
    const top = chat.querySelector('.line');
    if (!log.length || !top) return;
    const first = top.msg.seq - log[0].seq;
    if (chat.scrollTop < 30 && first > 0 && chat.childElementCount < KEEP_PAUSED - CHUNK) {
      const rows = log.slice(Math.max(0, first - CHUNK), first).map(line);
      const h = chat.scrollHeight, t = chat.scrollTop;
      top.before(...rows);
      chat.scrollTop = t + chat.scrollHeight - h;
      rows.forEach(markRow);
    } else if (detached && atBottom()) {
      flush();
      const from = chat.lastElementChild.msg.seq - log[0].seq + 1;
      const rows = log.slice(from, from + CHUNK).map(line);
      const t = chat.scrollTop;
      chat.append(...rows);
      chat.scrollTop = t;
      rows.forEach(markRow);
      detached = chat.lastElementChild.msg !== log[log.length - 1];
      if (!detached) missed = 0;
    }
  }

  function line(m) {
    const name = el('button', { class: 'name', type: 'button', title: 'Actions for ' + m.name }, m.name);
    name.style.color = nameColor(m);
    const same = m.name.toLowerCase() === m.login;
    if (!same) name.append(el('small', {}, ' (' + m.login + ')'));
    const body = words(m.replyTo ? unmention(m.parts) : m.parts);
    if (m.style) body.classList.add(m.style);
    const isMod = m.roles.includes('moderator') || m.roles.includes('lead_moderator');
    const row = el('div', { class: 'line' + (m.filtered ? ' filtered' : '') + (m.event ? ' event' : '') + (isMod ? ' isMod' : '') + (m.removed ? ' removed' : '') },
      m.replyTo ? el('div', { class: 'reply' }, MCH.icon('bubble'), 'Replying to ', mention('@' + m.replyTo.name), ': ' + m.replyTo.text) : null,
      el('time', { title: MCH.time12(m.at) }, MCH.timeChat(m.at) + ' '), logo(m.account.platform), picButton(m), badges(m),
      m.event ? MCH.icon(m.event) : '', name, el('span', { class: 'colon' }, m.event ? ' ' : ': '), body);
    if (m.id && typeof m.account.say === 'function' && !m.account.readOnly) {
      const r = el('button', { type: 'button', class: 'replyBtn', title: 'Reply to ' + m.name, 'aria-label': 'Reply to ' + m.name, tabIndex: -1, on: { click: (e) => { e.stopPropagation(); MCH.send.reply(m); } } }, MCH.icon('reply'));
      row.append(r);
      if (canPin(m.account)) row.append(el('button', { type: 'button', class: 'replyBtn pinBtn', title: 'Pin this message', 'aria-label': 'Pin the message from ' + m.name, tabIndex: -1, on: { click: (e) => { e.stopPropagation(); MCH.pins.pin(m); } } }, MCH.icon('pin')));
    }
    row.msg = m;
    row.hidden = !shows(m.account);
    paintRow(row);
    name.addEventListener('click', (e) => { e.stopPropagation(); closeMenu(); MCH.card.open(m); });
    row.addEventListener('contextmenu', (e) => { e.preventDefault(); openMenu(m, e.clientX, e.clientY); });
    return row;
  }

  /* ---------- profile pictures ---------- */
  // YouTube and TikTok send a picture with each message. Twitch's are looked up, up to 100 people at a time,
  // and kept for this session. Kick sends none, so Kick names get their first letter.
  const pics = new Map(), picWant = new Map();
  let picTimer = null;
  const TWITCH_PIC = /^https:\/\/static-cdn\.jtvnw\.net\/[^\s"<>\\]+$/, ANY_PIC = /^https:\/\/[^\s"<>\\]{8,600}$/;
  function picOf(m) {
    if (m.avatar && ANY_PIC.test(m.avatar)) return m.avatar;
    const a = m.account;
    if (a.platform !== 'twitch' || !m.userId || a.demo || !a.user || typeof a.api !== 'function') return '';
    const k = 'twitch:' + m.userId;
    if (pics.has(k)) return pics.get(k) || '';
    if (settings.show.avatars !== false) {
      if (!picWant.has(a)) picWant.set(a, new Set());
      picWant.get(a).add(m.userId);
      if (!picTimer) picTimer = setTimeout(lookUpPics, 400);
    }
    return '';
  }
  async function lookUpPics() {
    picTimer = null;
    const jobs = [...picWant.entries()];
    picWant.clear();
    for (const [a, ids] of jobs) {
      const list = [...ids].filter((id) => !pics.has('twitch:' + id));
      for (let i = 0; i < list.length; i += 100) {
        const part = list.slice(i, i + 100);
        for (const id of part) pics.set('twitch:' + id, ''); // asked once, even if Twitch does not answer
        try {
          const r = await a.api('GET', '/users?' + part.map((id) => 'id=' + encodeURIComponent(id)).join('&'));
          for (const u of r.data || []) if (TWITCH_PIC.test(u.profile_image_url || '')) pics.set('twitch:' + u.id, u.profile_image_url.replace('-300x300.', '-70x70.'));
        } catch { /* letters stay */ }
        const got = new Set(part.filter((id) => pics.get('twitch:' + id)));
        if (!got.size) continue;
        for (const row of document.querySelectorAll('#chat .line, #results .line')) {
          if (row.msg && row.msg.account === a && got.has(row.msg.userId)) { const old = row.querySelector('.av'); if (old) old.replaceWith(avatar(row.msg)); }
        }
      }
    }
  }
  function letterPic(m) {
    const s = el('span', { class: 'av letter', 'aria-hidden': 'true' }, (String(m.name || '?').trim().match(/[\p{L}\p{N}]/u) || ['?'])[0].toUpperCase());
    s.style.background = 'color-mix(in srgb, ' + nameColor(m) + ' 38%, var(--plain))';
    return s;
  }
  function avatar(m) {
    const url = picOf(m);
    if (!url) return letterPic(m);
    return el('img', { class: 'av', alt: '', loading: 'lazy', src: url, on: { error: (e) => e.target.replaceWith(letterPic(m)) } });
  }

  // Click a picture to see it big: who it is, and a few quick buttons.
  function picButton(m) {
    return el('button', { type: 'button', class: 'avBtn', title: 'See ' + m.name + '’s picture', 'aria-label': 'See ' + m.name + '’s picture', tabIndex: -1, on: { click: (e) => { e.stopPropagation(); showPic(m, e.currentTarget); } } }, avatar(m));
  }
  let bigPicSize = 'big';
  function showPic(m, from) {
    const old = document.getElementById('picPop');
    if (old) old.remove();
    let url = picOf(m);
    if (url) url = url.replace('-70x70.', '-300x300.').replace(/=s\d{2,3}(-|$)/, '=s300$1');
    const letter = () => { const s = el('span', { class: 'ppImg letter', 'aria-hidden': 'true' }, (String(m.name || '?').trim().match(/[\p{L}\p{N}]/u) || ['?'])[0].toUpperCase()); s.style.background = 'color-mix(in srgb, ' + nameColor(m) + ' 45%, var(--plain))'; return s; };
    const pic = url ? el('img', { class: 'ppImg', alt: m.name + '’s profile picture', src: url, on: { error: (e) => e.target.replaceWith(letter()) } }) : letter();
    const day = new Date(); day.setHours(0, 0, 0, 0);
    const same = (x) => x.account.platform === m.account.platform && (m.userId ? x.userId === m.userId : x.login === m.login);
    const today = log.filter((x) => same(x) && !x.event && +new Date(x.at) >= +day).length;
    const close = () => { pop.remove(); document.removeEventListener('keydown', esc); if (from && from.isConnected) from.focus(); };
    const esc = (e) => { if (e.key === 'Escape') close(); };
    const btn = (t, fn) => el('button', { type: 'button', on: { click: () => { close(); fn(); } } }, t);
    const sizes = el('div', { class: 'ppSizes', role: 'group', 'aria-label': 'Picture size' }, ...[['small', 'Small'], ['big', 'Big'], ['full', 'Full']].map(([v, t]) => {
      const b = el('button', { type: 'button', class: bigPicSize === v ? 'on' : '', on: { click: () => { bigPicSize = v; card.dataset.size = v; sizes.querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }); } } }, t);
      b.setAttribute('aria-pressed', String(bigPicSize === v));
      return b;
    }));
    const acts = [];
    if (typeof m.account.profileUrl === 'function') acts.push(btn('Open profile', () => window.open(m.account.profileUrl(m.login), '_blank', 'noopener')));
    if (MCH.send && MCH.send.mention && typeof m.account.say === 'function' && !m.account.readOnly) acts.push(btn('@ Mention', () => MCH.send.mention(m.name)));
    acts.push(btn('Copy name', () => navigator.clipboard.writeText(m.name).then(() => toast('Copied ' + m.name), () => toast('Could not copy'))));
    acts.push(btn('Their messages', () => searchFor('from:' + m.login)));
    if (MCH.card && m.account.platform === 'twitch') acts.push(btn('More', () => MCH.card.open(m)));
    const shut = el('button', { type: 'button', class: 'ppClose', 'aria-label': 'Close', on: { click: close } }, '✕');
    const card = el('div', { class: 'ppCard', role: 'dialog', 'aria-label': m.name, 'data-size': bigPicSize },
      shut, pic, sizes, el('div', { class: 'ppName' }, m.name, m.name.toLowerCase() !== m.login ? el('small', {}, ' (' + m.login + ')') : ''),
      el('div', { class: 'ppMeta' }, logo(m.account.platform), ' ', MCH.look.platforms[m.account.platform] || m.account.platform, ' · ', today === 1 ? '1 message today' : today + ' messages today'),
      el('div', { class: 'ppActs' }, ...acts));
    const pop = el('div', { id: 'picPop', on: { click: (e) => { if (e.target === pop) close(); } } }, card);
    document.body.append(pop);
    document.addEventListener('keydown', esc);
    shut.focus();
  }

  // The text of a message: emotes, mentions, cheers and links.
  function words(parts) {
    const body = el('span', { class: 'body' });
    for (const p of parts) {
      if (p.emote || p.img) {
        const at = (n) => 'https://static-cdn.jtvnw.net/emoticons/v2/' + encodeURIComponent(p.emote) + '/default/dark/' + n + '.0';
        const i = el('img', { class: 'emote', loading: 'lazy', alt: p.text, title: p.text, src: p.img || at(1) });
        if (!p.img) i.srcset = at(1) + ' 1x, ' + at(2) + ' 2x';
        body.append(i, el('span', { class: 'emoteText' }, p.text));
      } else if (p.mention) body.append(mention(p.text));
      else if (p.cheer) body.append(el('b', { class: 'cheer t' + p.cheer }, p.text));
      else for (const x of MCH.linkify(p.text)) body.append(x.href ? el('a', { href: x.href, class: 'chatLink', rel: 'noopener noreferrer', target: '_blank', title: x.href, on: { click: (e) => openLink(e, x.href) } }, x.text) : x.text);
    }
    return body;
  }
  // Your own name stands out, as it does on Twitch.
  function mention(text) {
    const who = text.replace(/^@/, '').trim().toLowerCase();
    const me = accounts.some((a) => !a.link && [a.name, a.user && a.user.login, a.user && a.user.display_name].some((n) => n && String(n).toLowerCase() === who));
    return el('span', { class: 'mention' + (me ? ' me' : '') }, text);
  }
  // Twitch repeats the name at the start of a reply. The line above already shows it.
  function unmention(parts) {
    if (!parts.length || !parts[0].mention) return parts;
    const rest = parts.slice(1);
    if (rest.length && !rest[0].emote && !rest[0].img) rest[0] = Object.assign({}, rest[0], { text: rest[0].text.replace(/^\s+/, '') });
    return rest.length ? rest : parts;
  }
  const canPin = (a) => typeof a.pinned === 'function' && !a.readOnly && a.can('moderator:manage:chat_messages');

  // Drawn badges, for when a platform has no picture to give.
  const DRAWN = {
    host: ['Broadcaster', { d: 'M2.5 5.5A1.5 1.5 0 0 1 4 4h6a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 10 14H4a1.5 1.5 0 0 1-1.5-1.5zM12.5 8l3-2v6l-3-2z' }],
    mod: ['Moderator', { d: 'M14.8 3.2v3.2l-6 5.4 1 1-1.2 1.2-1.7-1.7-2.5 2.5-1.3-1.3 2.5-2.5-1.7-1.7L5.1 8.1l1 1 5.5-5.9z' }],
    vip: ['VIP', { d: 'M5.3 4h7.4L15.5 7.3 9 14.5 2.5 7.3z' }],
  };
  const ROLE = { broadcaster: 'host', moderator: 'mod', lead_moderator: 'mod', vip: 'vip' };
  function drawnBadge(kind, title) {
    const b = MCH.svg('0 0 18 18', 'badge drawn ' + kind, DRAWN[kind][1]);
    b.removeAttribute('aria-hidden');
    b.setAttribute('role', 'img');
    b.setAttribute('aria-label', title || DRAWN[kind][0]);
    const t = document.createElementNS('http://www.w3.org/2000/svg', 'title');
    t.textContent = title || DRAWN[kind][0];
    b.prepend(t);
    return b;
  }
  function badges(m) {
    const list = m.badges || m.roles.map((r) => ({ set: r }));
    return el('span', { class: 'badges' }, ...list.map((b) => {
      const p = m.account.badge && m.account.badge(b), kind = ROLE[b.set];
      if (!p) return kind ? drawnBadge(kind) : null;
      const i = el('img', { class: 'badge', alt: p.title, title: p.title, src: p.src, on: { error: () => { if (kind) i.replaceWith(drawnBadge(kind)); else i.remove(); } } });
      if (p.big) i.srcset = p.src + ' 1x, ' + p.big + ' 2x';
      return i;
    }).filter(Boolean));
  }
  function redrawBadges(a) {
    for (const row of document.querySelectorAll('.line')) if (row.msg && row.msg.account === a) { const b = row.querySelector('.badges'); if (b) b.replaceWith(badges(row.msg)); }
    if (following) toBottom();
  }

  // Links from viewers are shown in full before they open.
  async function openLink(e, href) {
    e.stopPropagation();
    if (!settings.askLinks) return; // opens by itself
    e.preventDefault();
    if (await ask('Open this link?\n' + href, 'Open link')) window.open(href, '_blank', 'noopener');
  }
  // Something from the activity feed, shown in chat too.
  function event(a, e) {
    queue({ account: a, id: '', at: new Date(e.at), userId: e.userId, login: e.login || e.who.toLowerCase(), name: e.who, color: '', roles: [], parts: [{ text: e.text + (e.moneyText ? ' of ' + e.moneyText : e.cost ? ' (' + e.cost.toLocaleString() + ' points)' : '') + (e.note ? ': ' + e.note : '') }], event: MCH.activity.KINDS[e.kind][0] });
  }
  function remove(r) {
    flush(); // so a message still waiting to be drawn is marked too
    for (const m of log) {
      if (m.account === r.account && (r.all || (r.id && m.id === r.id) || (r.userId && m.userId === r.userId))) m.removed = true;
    }
    for (const row of document.querySelectorAll('#chat .line, #results .line')) row.classList.toggle('removed', !!row.msg.removed);
    if (MCH.card) MCH.card.draw();
  }

  let lastTop = 0; // where we last put the scroll position ourselves
  function atBottom() { return chat.scrollHeight - chat.scrollTop - chat.clientHeight < 40; }
  function toBottom() { chat.scrollTop = chat.scrollHeight; lastTop = chat.scrollTop; }
  function showJump() { jump.hidden = following; jump.textContent = missed ? 'Jump to latest (' + missed + ' new)' : 'Jump to latest'; }
  chat.addEventListener('scroll', () => {
    following = !detached && atBottom();
    if (following) { missed = 0; lastTop = chat.scrollTop; }
    else readOn();
    showJump();
  });
  // An emote finishing loading must not push the newest line out of view.
  chat.addEventListener('load', () => { if (following) toBottom(); }, true);
  // Newest at the top: the chat box is drawn upside down and each line the right way up,
  // so scrolling and catching up work the same. The wheel is turned round to match.
  chat.addEventListener('wheel', (e) => {
    if (settings.chatDir !== 'top' || e.ctrlKey) return;
    e.preventDefault();
    chat.scrollTop -= e.deltaMode === 1 ? e.deltaY * 20 : e.deltaY;
  }, { passive: false });
  new ResizeObserver(() => { if (following) toBottom(); }).observe(chat);
  jump.addEventListener('click', () => { if (detached) renderLatest(); following = true; missed = 0; toBottom(); showJump(); });

  /* ---------- search ---------- */

  const sBar = $('search'), sBox = $('sText'), sList = $('results');
  const SHOWN = 200; // result rows drawn at once
  let query = null, results = [], current = null, drawn = [], ran = null;
  const marks = window.Highlight && CSS.highlights ? new Highlight() : null;
  if (marks) CSS.highlights.set('mch-search', marks);

  const filter = () => ({ platform: $('sPlatform').value, account: $('sAccount').value });
  const isHit = (m) => !!query && shows(m.account) && MCH.search.matches(m, query, filter());

  // Highlights are drawn over the text, so the chat itself is not rebuilt.
  function markRow(row) {
    if (!isHit(row.msg)) return;
    row.classList.add('hit');
    if (!marks) return;
    for (const [sel, re] of [['.name', query.inName], ['.body', query.inText]]) {
      if (!re) continue;
      const walk = document.createTreeWalker(row.querySelector(sel), NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        for (const f of n.data.matchAll(re)) {
          const r = new Range();
          r.setStart(n, f.index);
          r.setEnd(n, f.index + f[0].length);
          marks.add(r);
        }
      }
    }
  }
  function markAll() {
    if (marks) marks.clear();
    for (const row of document.querySelectorAll('#chat .line, #results .line')) {
      row.classList.remove('hit');
      row.classList.toggle('current', row.msg === current);
      markRow(row);
    }
  }

  function fillFilters() {
    const keep = filter();
    const opt = (v, t) => el('option', { value: v }, t);
    const plats = [...new Set([...logAccounts.values()].map((a) => a.platform))];
    $('sPlatform').replaceChildren(opt('', 'All platforms'), ...plats.map((p) => opt(p, MCH.look.platforms[p])));
    if (plats.includes(keep.platform)) $('sPlatform').value = keep.platform;
    const list = [...logAccounts].filter(([, a]) => !$('sPlatform').value || a.platform === $('sPlatform').value);
    $('sAccount').replaceChildren(opt('', 'All accounts'), ...list.map(([k, a]) => opt(k, MCH.look.platforms[a.platform] + ': ' + a.name)));
    if (list.some(([k]) => k === keep.account)) $('sAccount').value = keep.account;
  }

  function runSearch() {
    ran = sBox.value;
    query = MCH.search.parse(ran);
    results = query ? log.filter(isHit) : [];
    current = null;
    past = [];
    drawResults();
    markAll();
    findPast();
  }
  // Matches from past streams, kept on this PC. They sit above today's matches.
  let past = [], pastAsk = 0;
  async function findPast() {
    const mine = ++pastAsk;
    if (!query || !MCH.history || (settings.historyDays | 0) === 0) return;
    const list = await MCH.history.find(query, filter(), 300);
    if (mine !== pastAsk || sBar.hidden) return;
    past = list;
    drawResults();
    markAll();
  }

  function drawResults() {
    let end = results.length;
    const at = results.indexOf(current);
    if (at >= 0 && at < end - SHOWN) end = Math.min(end, at + SHOWN / 2);
    drawn = results.slice(Math.max(0, end - SHOWN), end);
    const old = past.length && (!drawn.length || drawn[0] === results[0]) ? [el('div', { class: 'oldDay head' }, 'Past streams'), ...MCH.history.rows(past, false), el('div', { class: 'oldDay now' }, results.length ? 'Since OBS opened' : 'Nothing since OBS opened')] : [];
    sList.replaceChildren(...old, ...drawn.map(resultRow));
    sList.hidden = !drawn.length && !old.length;
    const row = [...sList.children].find((r) => r.msg === current);
    if (row) row.scrollIntoView({ block: 'nearest' });
    else sList.scrollTop = sList.scrollHeight;
    showCount();
  }
  function resultRow(m) {
    const row = line(m);
    row.tabIndex = 0;
    row.title = 'Show in chat';
    row.addEventListener('click', (e) => { if (!e.target.closest('.name')) goTo(m); });
    row.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === row) goTo(m); });
    return row;
  }
  function showCount() {
    const i = results.indexOf(current), n = results.length.toLocaleString();
    const more = past.length ? ' · ' + (past.length >= 300 ? '300+' : past.length) + ' earlier' : '';
    $('sCount').textContent = !query ? '' : !results.length ? (past.length ? 'None today' + more : 'No matches') : (i < 0 ? n + ' found' : (i + 1).toLocaleString() + ' of ' + n) + more;
    $('sUp').disabled = $('sDown').disabled = !results.length;
  }

  // New messages join the results while search is open.
  function searchBatch(batch, rows) {
    if (sBar.hidden || !query) return;
    if (results.length && results[0].seq < log[0].seq) results = results.filter((m) => m.seq >= log[0].seq);
    const fresh = batch.filter(isHit);
    rows.forEach(markRow);
    if (!fresh.length) return;
    const atEnd = sList.hidden || sList.scrollHeight - sList.scrollTop - sList.clientHeight < 30;
    const showsNewest = !drawn.length || drawn[drawn.length - 1] === results[results.length - 1];
    results.push(...fresh);
    if (showsNewest && atEnd) {
      const added = fresh.map(resultRow);
      sList.append(...added);
      drawn.push(...fresh);
      while (drawn.length > SHOWN) { sList.querySelector('.line').remove(); drawn.shift(); }
      sList.hidden = false;
      added.forEach(markRow);
      sList.scrollTop = sList.scrollHeight;
    }
    showCount();
  }

  function goTo(m) {
    flush();
    if (m.seq < log[0].seq) { toast('That message is too old to show.'); return; }
    current = m;
    let row = [...chat.children].find((r) => r.msg === m);
    following = false;
    if (!row) { renderAround(m); row = [...chat.children].find((r) => r.msg === m); }
    if (!drawn.includes(m)) drawResults();
    markAll();
    showCount();
    row.scrollIntoView({ block: 'center' });
    lastTop = chat.scrollTop;
    const inList = [...sList.children].find((r) => r.msg === m);
    if (inList) inList.scrollIntoView({ block: 'nearest' });
    following = !detached && atBottom();
    showJump();
  }
  function move(dir) { const m = MCH.search.step(results, current, dir); if (m) goTo(m); }

  function openSearch() {
    if (!panel.hidden || dialog.open) return;
    const was = following;
    flush();
    sBar.hidden = false;
    fillFilters();
    runSearch();
    sBox.focus();
    sBox.select();
    if (was) toBottom();
  }
  function searchFor(text) { closePanel(); sBox.value = text; openSearch(); }
  function closeSearch() {
    const was = following;
    sBar.hidden = sList.hidden = true;
    query = current = null;
    results = [];
    past = [];
    pastAsk++;
    drawn = [];
    sList.replaceChildren();
    markAll();
    if (was) toBottom();
  }
  $('find').addEventListener('click', () => (sBar.hidden ? openSearch() : closeSearch()));
  $('sClose').addEventListener('click', closeSearch);
  $('sUp').addEventListener('click', () => move(-1));
  $('sDown').addEventListener('click', () => move(1));
  let typing = null;
  sBox.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { if (!sBar.hidden) runSearch(); }, 120); });
  sBox.addEventListener('keydown', (e) => {
    if (e.isComposing || !['Enter', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    clearTimeout(typing);
    if (sBox.value !== ran) runSearch();
    move(e.key === 'ArrowDown' || (e.key === 'Enter' && e.shiftKey) ? 1 : -1);
  });
  $('sPlatform').addEventListener('change', () => { fillFilters(); runSearch(); });
  $('sAccount').addEventListener('change', runSearch);
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); openSearch(); }
    else if (e.key === 'Escape' && !sBar.hidden && menu.hidden && panel.hidden && !dialog.open) closeSearch();
  }, true);

  /* ---------- actions ---------- */

  function openMenu(m, x, y) {
    const locked = m.account.readOnly;
    const tk = m.account.platform === 'tiktok';
    const item = (label, fn, cls) => el('button', { type: 'button', role: 'menuitem', class: cls || '', disabled: !!(locked && !/^(Copy|View|Ban on|Mute on)/.test(label)), on: { click: () => { closeMenu(); fn(); } } }, label);
    menu.replaceChildren(
      el('div', { class: 'menuHead' }, m.name),
      locked && !tk ? el('div', { class: 'menuNote' }, locked) : '',
      ...(tk ? [item('Mute on TikTok…', () => tiktokMod(m, 'Mute')), item('Ban on TikTok…', () => tiktokMod(m, 'Ban'), 'danger')] : [
        item('Reply', () => MCH.send.reply(m)),
        item('Timeout 1 minute', () => punish(m, 60, '1 minute')),
        item('Timeout 10 minutes', () => punish(m, 600, '10 minutes')),
        item('Timeout 1 hour', () => punish(m, 3600, '1 hour')),
        item('Timeout custom…', () => customTimeout(m)),
        item('Ban', () => punish(m, 0), 'danger'),
        item('Unban / end timeout', () => act(() => m.account.unban(m.userId), m.name + ' can chat again')),
        item('Delete message', () => act(() => m.account.deleteMessage(m.id), 'Message deleted'))]),
      item('Copy username', async () => toast(await MCH.copy(m.login) ? 'Copied ' + m.login : 'Could not copy')),
      item('View profile', () => window.open(m.account.profileUrl(m.login), '_blank', 'noopener')),
      item('View all options', () => MCH.card.open(m)));
    menu.hidden = false;
    menu.style.left = Math.max(4, Math.min(x, innerWidth - menu.offsetWidth - 4)) + 'px';
    menu.style.top = Math.max(4, Math.min(y, innerHeight - menu.offsetHeight - 4)) + 'px';
  }
  function closeMenu() { menu.hidden = true; }
  document.addEventListener('click', (e) => { if (!menu.contains(e.target)) closeMenu(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });

  async function act(fn, done, undo) {
    try { await fn(); toast(done, undo); return true; } catch (e) {
      toast('Not done: ' + (e.message || 'could not reach the platform'));
      return false;
    }
  }

  async function punish(m, seconds, label) { // label: the length in words
    if (!seconds && settings.confirmBans) {
      const yes = await ask('Ban ' + m.name + ' from ' + m.account.name + '?', 'Ban');
      if (!yes) return;
    }
    const text = seconds ? m.name + ' timed out for ' + label : m.name + ' banned';
    await act(() => m.account.ban(m.userId, seconds), text,
      () => act(() => m.account.unban(m.userId), m.name + ' can chat again'));
  }

  async function customTimeout(m) {
    const text = await ask('Time out ' + m.name + ' for how long? Examples: 30s, 5m, 2h, 1d (up to 14d)', 'Timeout', true);
    if (text == null) return;
    const secs = MCH.parseDuration(text);
    if (!secs) { toast('Not a valid length. Use something like 30s, 5m, 2h or 1d.'); return; }
    punish(m, secs, /[smhd]\s*$/i.test(text) ? text.trim() : text.trim() + 'm');
  }

  // Resolves true (or the typed text), or false/null when cancelled.
  function ask(text, okLabel, input) {
    return new Promise((res) => {
      const box = input ? el('input', { type: 'text', value: '5m', 'aria-label': 'Length' }) : null;
      let result = input ? null : false;
      const ok = () => { result = input ? box.value : true; dialog.close(); };
      const cancel = el('button', { type: 'button', on: { click: () => dialog.close() } }, 'Cancel');
      dialog.replaceChildren(el('p', { class: 'askText' }, text), ...(box ? [box] : []),
        el('div', { class: 'row' }, cancel, el('button', { type: 'button', class: 'primary', on: { click: ok } }, okLabel)));
      if (box) box.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
      dialog.onclose = () => res(result);
      dialog.showModal();
      if (box) { box.focus(); box.select(); } else cancel.focus(); // a stray Enter never bans anyone
    });
  }

  // Asks for several values at once. Resolves { key: value }, or null when cancelled.
  function form(title, fields, okLabel) {
    return new Promise((res) => {
      let result = null;
      const inputs = fields.map((f) => {
        if (f.type === 'select') return el('select', { 'aria-label': f.label }, ...f.options.map(([v, t]) => el('option', { value: v, selected: v === f.value }, t)));
        if (f.type === 'check') return el('input', { type: 'checkbox', checked: !!f.value, disabled: !!f.disabled });
        return el('input', Object.assign({ type: 'text', value: f.value || '', 'aria-label': f.label, spellcheck: false }, f.max ? { maxLength: f.max } : {}));
      });
      const ok = () => { result = Object.fromEntries(fields.map((f, i) => [f.key, f.type === 'check' ? inputs[i].checked : inputs[i].value])); dialog.close(); };
      const cancel = el('button', { type: 'button', on: { click: () => dialog.close() } }, 'Cancel');
      dialog.replaceChildren(el('p', { class: 'askText' }, el('b', {}, title)),
        ...fields.map((f, i) => (f.type === 'check' ? el('label', { class: 'check' }, inputs[i], f.label) : el('label', { class: 'field' }, f.label, inputs[i]))),
        el('div', { class: 'row' }, cancel, el('button', { type: 'button', class: 'primary', on: { click: ok } }, okLabel)));
      inputs.forEach((x) => { if (x.type === 'text') x.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); ok(); } }); });
      dialog.onclose = () => res(result);
      dialog.showModal();
      const first = inputs.find((x) => x.type === 'text');
      (first || cancel).focus();
    });
  }

  let toastTimer;
  function toast(text, undo) {
    const t = $('toast');
    t.replaceChildren(el('span', {}, text));
    if (undo) t.append(el('button', { type: 'button', on: { click: () => { t.hidden = true; undo(); } } }, 'Undo'));
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, undo ? 8000 : 4500);
  }

  /* ---------- settings ---------- */

  // The panel shows Settings, or one of the account pages from accounts.js.
  let page = null;
  function openPanel(sect) { if (MCH.mod) MCH.mod.close(); group = sect ? SECTION_GROUP[sect] || null : null; if (sect) openSections.add(sect); findText = ''; page = null; setTab('chat'); panel.hidden = false; panel.scrollTop = 0; renderPanel(); if (sect && !group) return; if (sect) jumpTo(sect); }
  // t: the tab this page belongs to, if any
  function openPage(fn, t) { if (MCH.mod) MCH.mod.close(); page = fn; setTab(t || 'chat'); panel.hidden = false; panel.scrollTop = 0; renderPanel(); }
  function closePanel() { panel.hidden = true; page = null; if (MCH.watch) MCH.watch.close(); if (isPage(tab)) setTab('chat'); }
  const pageIs = (t) => !panel.hidden && !!page && tab === t;
  /* tabs: Chat and Activity share the chat area; the others are pages below the tabs */
  const TABS = { chat: 'tabChat', activity: 'tabActivity', clips: 'tabClips', live: 'tabLive', stream: 'tabStream', commands: 'tabCommands', mod: 'mod' };
  // Tabs you made have a button of their own, made when needed.
  const boardOf = (k) => settings.boards.find((b) => b.id === k);
  const tabBtn = (k) => {
    if (TABS[k]) return $(TABS[k]);
    let b = $('tab-' + k);
    if (!b) { b = el('button', { type: 'button', class: 'tab mine', id: 'tab-' + k, on: { click: () => MCH.boards.open(k) } }, MCH.icon('star'), el('span', {})); $('tabs').append(b); }
    return b;
  };
  const isPage = (t) => !['chat', 'activity', 'mod'].includes(t);
  const moved = () => !!MCH.layout && MCH.layout.on();
  let tab = 'chat';
  // The tab row as chosen in Settings: order, names, icons or words, top or bottom.
  const TAB_INFO = { chat: 'Chat', activity: 'Activity', clips: 'Clips', live: 'Live now', stream: 'Stream', commands: 'Commands', mod: 'Actions' };
  function arrangeTabs() {
    const T = settings.tabs, nav = $('tabs');
    for (const b of nav.querySelectorAll('.tab.mine')) if (!boardOf(b.id.slice(4))) b.remove();
    // A piece of its own on the main screen (Move things) needs no tab as well.
    const own = moved() ? { activity: 'act', clips: 'clips' } : {};
    for (const k of T.order) {
      const mine = !TABS[k] && boardOf(k);
      if (!TABS[k] && !mine) continue;
      const b = tabBtn(k), name = mine ? mine.name : T.names[k] || TAB_INFO[k];
      nav.append(b);
      b.hidden = k !== 'chat' && (T.hide.includes(k) || (k === 'live' && !settings.watchOn) || (k === 'clips' && !settings.clip.on) || (moved() && MCH.layout.has(own[k] || k)));
      b.querySelector('span').textContent = name;
      b.title = name;
      b.setAttribute('aria-label', name);
    }
    nav.append($('tabPlus'));
    nav.className = 'tabs-' + T.style;
    tightTabs();
    const bottom = T.where === 'bottom';
    document.body.classList.toggle('tabsBottom', bottom && !moved());
    if (tab !== 'chat' && (!TABS[tab] && !boardOf(tab) || tabBtn(tab).hidden)) setTab('chat');
    if (moved()) return;
    if (bottom && nav.nextElementSibling !== $('send')) $('send').before(nav);
    if (!bottom && nav.previousElementSibling !== $('outputs')) $('outputs').after(nav);
  }
  // When the names do not all fit, only the tab you are on keeps its name; the others show their icon.
  let tabsWide = 0;
  function tightTabs() {
    const nav = $('tabs');
    tabsWide = nav.clientWidth;
    nav.classList.remove('tight');
    if (settings.tabs.style === 'icons' || !tabsWide) return;
    if ([...nav.querySelectorAll('.tab:not([hidden]) span')].some((s) => s.offsetWidth && s.scrollWidth > s.clientWidth + 1)) nav.classList.add('tight');
  }
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if ($('tabs').clientWidth !== tabsWide) requestAnimationFrame(tightTabs); }).observe($('tabs'));
  function setTab(t) {
    tab = t;
    for (const b of $('tabs').querySelectorAll('.tab')) b.setAttribute('aria-pressed', String(b === tabBtn(t)));
    layout();
    if (MCH.activity) MCH.activity.seen();
    place();
  }
  // Anything above the tabs that grows or shrinks moves where tab pages start.
  if (typeof ResizeObserver === 'function') { const ro = new ResizeObserver(() => place()); for (const id of ['top', 'alert', 'tabs']) if ($(id)) ro.observe($(id)); }
  // Chat and Activity together: side by side in a wide dock, one above the other in a tall one.
  const splitOn = () => settings.split && !document.body.classList.contains('no-activity');
  function layout() {
    // A little give either way, so a dock right at the edge does not flip back and forth.
    const wrap = $('chatWrap'), w = wrap.clientWidth, h = wrap.clientHeight, was = document.body.classList.contains('split'), wasSide = document.body.classList.contains('sideways');
    const side = settings.splitDir === 'side' ? true : settings.splitDir === 'stack' ? false : was ? (wasSide ? w >= 540 : w >= 580) : w >= 560;
    const fits = side ? h >= (was ? 110 : 130) : h >= (was ? 245 : 275);
    const own = moved() && MCH.layout.has('act'), on = !moved() && splitOn() && fits && tab !== 'activity';
    document.body.classList.toggle('split', on);
    document.body.classList.toggle('tab-activity', tab === 'activity' && !on && !own);
    document.body.classList.toggle('sideways', on && side);
    wrap.style.setProperty('--split', Math.min(75, Math.max(20, settings.splitSize)) + '%');
    $('splitBar').hidden = !on;
    $('splitBar').setAttribute('aria-orientation', side ? 'vertical' : 'horizontal');
    $('activity').hidden = tab !== 'activity' && !on && !own;
    placeSend();
  }
  // The text bar sits under chat. With Activity beside chat it goes under the chat side only,
  // so Activity runs to the bottom. With newest messages at the top it can go above chat.
  function placeSend() {
    const bar = $('send'), wrap = $('chatWrap'), col = $('chatCol'), up = settings.chatDir === 'top' && settings.sendSide;
    const side = document.body.classList.contains('sideways');
    document.body.classList.toggle('sendSide', side);
    if (moved()) return;
    document.body.classList.toggle('sendTop', up);
    if (side) {
      if (up ? col.firstElementChild !== bar : col.lastElementChild !== bar) { if (up) col.prepend(bar); else col.append(bar); }
    } else if (up ? bar.nextElementSibling !== wrap : wrap.nextElementSibling !== bar) { if (up) wrap.before(bar); else wrap.after(bar); }
    const raid = $('raid');
    if (raid.parentNode !== $('raidSlot') && raid.previousElementSibling !== bar) bar.after(raid);
  }
  // Settings > Colors and text > Size and layout: the size is yours, and it stays put.
  function sizeSection() {
    const save = () => { MCH.saveSettings(); fit(true); layout(); };
    const zoomText = el('b', {}, settings.uiZoom + '%');
    const zoom = el('input', { type: 'range', min: 60, max: 150, step: 5, value: settings.uiZoom, 'aria-label': 'Dock size' });
    const auto = el('input', { type: 'checkbox', checked: settings.uiAuto });
    zoom.addEventListener('input', () => { settings.uiAuto = false; auto.checked = false; settings.uiZoom = Number(zoom.value); zoomText.textContent = settings.uiZoom + '%'; fit(true); });
    zoom.addEventListener('change', save);
    auto.addEventListener('change', () => { settings.uiAuto = auto.checked; save(); });
    const splitText = el('b', {}, settings.splitSize + '%');
    const split = el('input', { type: 'range', min: 20, max: 75, step: 1, value: settings.splitSize, 'aria-label': 'Activity size beside chat' });
    split.addEventListener('input', () => { settings.splitSize = Number(split.value); splitText.textContent = settings.splitSize + '%'; layout(); });
    split.addEventListener('change', () => MCH.saveSettings());
    const dir = el('select', { 'aria-label': 'Chat and Activity' }, ...Object.entries({ auto: 'By the dock’s shape', side: 'Always side by side', stack: 'Always one above the other' }).map(([v, t]) => el('option', { value: v, selected: settings.splitDir === v }, t)));
    dir.addEventListener('change', () => { settings.splitDir = dir.value; save(); });
    return section('Size and layout',
      el('label', { class: 'pickRow' }, el('span', {}, 'Dock size ', zoomText), zoom),
      el('label', { class: 'check' }, auto, 'Pick the size by itself'),
      el('p', { class: 'dim' }, 'Moving the slider makes the size yours: it never changes on its own. With Pick the size by itself on, it only changes when you resize the dock.'),
      el('label', { class: 'pickRow' }, el('span', {}, 'Activity beside chat ', splitText), split),
      el('label', { class: 'pickRow' }, el('span', {}, 'Chat and Activity'), dir),
      el('p', { class: 'dim' }, 'Activity beside chat is set in the Activity tab’s two small buttons. You can also drag the line between them.'));
  }
  function setSplit(on) {
    settings.split = on;
    MCH.saveSettings();
    if (moved()) { MCH.layout.piece('act', on); if (following) toBottom(); return; }
    setTab(on || tab !== 'activity' ? 'chat' : tab);
    if (on && !document.body.classList.contains('split')) toast('Make the dock bigger to see both at once.');
    if (following) toBottom();
  }
  {
    const barEl = $('splitBar');
    const size = (v) => { settings.splitSize = Math.round(Math.min(75, Math.max(20, v))); layout(); };
    barEl.addEventListener('pointerdown', (e) => {
      const r = $('chatWrap').getBoundingClientRect(), side = document.body.classList.contains('sideways');
      barEl.setPointerCapture(e.pointerId);
      const move = (x) => size(side ? (r.right - x.clientX) / r.width * 100 : (x.clientY - r.top) / r.height * 100);
      const end = () => { barEl.removeEventListener('pointermove', move); MCH.saveSettings(); if (following) toBottom(); };
      barEl.addEventListener('pointermove', move);
      barEl.addEventListener('lostpointercapture', end, { once: true });
    });
    barEl.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: 4, ArrowDown: 4, ArrowRight: -4, ArrowUp: -4 }[e.key];
      if (d) { e.preventDefault(); size(settings.splitSize + d); MCH.saveSettings(); }
    });
    new ResizeObserver(layout).observe($('chatWrap'));
  }
  // Tab pages start under the tabs when there is room, so the tabs stay in reach.
  function place() {
    // In the dock's own units: with a size picked in Settings the whole dock is zoomed, and a screen position would be zoomed twice.
    if (moved()) {
      const h = $('modPage').hidden && !isPage(tab) ? null : MCH.layout.pageHost();
      for (const [n, want] of [[panel, isPage(tab)], [$('modPage'), true]]) {
        const home = want && h ? h : document.body;
        if (n.parentNode !== home) home.append(n);
        n.style.top = want && !h ? $('lay').offsetTop + 'px' : '';
      }
      return;
    }
    const t = $('tabs'), zoom = parseFloat(document.body.style.zoom) || 1, b = t.offsetTop + t.offsetHeight, room = innerHeight / zoom - b > 280 && !settings.clean ? b : 0;
    panel.style.top = isPage(tab) ? room + 'px' : '';
    $('modPage').style.top = room + 'px';
  }
  for (const t of ['chat', 'activity']) $(TABS[t]).addEventListener('click', () => { closePanel(); if (MCH.mod) MCH.mod.close(); if (MCH.card) MCH.card.close(); setTab(t); if (moved()) MCH.layout.show(t === 'activity' ? 'act' : t); });
  $('addAcct').addEventListener('click', () => MCH.accounts.add());
  $('tabStream').addEventListener('click', () => MCH.stream.open());
  $('tabCommands').addEventListener('click', () => MCH.commands.open());
  $('gear').addEventListener('click', () => (panel.hidden || page ? openPanel() : closePanel()));

  function check(label, key, after) {
    const c = el('input', { type: 'checkbox', checked: settings[key] });
    c.addEventListener('change', () => { settings[key] = c.checked; MCH.saveSettings(); if (after) after(); });
    return el('label', { class: 'check' }, c, label);
  }

  function head(title, mark) {
    return el('div', { class: 'row head' }, el('h2', {}, mark, title), el('button', { type: 'button', on: { click: closePanel } }, 'Close'));
  }
  // Settings: a home page of groups, each opening its own page. A find box searches every page.
  let group = null, findText = '';
  // [id, icon, title, what is in it, short name for the page row]
  const GROUPS = [
    ['accounts', 'person', 'Accounts', 'Add and set up Twitch, TikTok, Kick and YouTube', 'Accounts'],
    ['layout', 'split', 'Layout and tabs', 'The top, tabs, what shows, clean and stats mode', 'Layout'],
    ['look', 'pencil', 'Colors and text', 'Backgrounds, name colors, themes and font', 'Colors'],
    ['chat', 'chat', 'Chat', 'Direction, pinned messages, word filter and links', 'Chat'],
    ['history', 'clock', 'History and recaps', 'Chat kept across restarts and stream recaps', 'History'],
    ['alerts', 'bell', 'Activity and alerts', 'The Activity feed, big alerts, Thank buttons and sound', 'Activity'],
    ['numbers', 'line', 'Numbers', 'The numbers each account shows at the top', 'Numbers'],
    ['live', 'stream', 'Go Live, Raid and Ads', 'OBS outputs, Go Live buttons, Raid Random and ads', 'Go Live'],
    ['mod', 'shield', 'Moderation', 'Quick actions, viewer card and bans', 'Moderation'],
    ['about', 'help', 'Help and more', 'Demo chat, help and version', 'Help'],
  ];
  // How the Settings home groups the pages.
  const SHELVES = [['Your accounts', ['accounts']], ['How it looks', ['layout', 'look']], ['Chat', ['chat', 'history']], ['While you stream', ['alerts', 'numbers', 'live', 'mod']], ['', ['about']]];
  const SECTION_GROUP = { Profiles: 'layout', 'Move things': 'layout', 'My tabs': 'layout', Clips: 'live', 'Account buttons': 'live', 'Live now': 'layout', 'Go Live': 'live', 'Raid Random': 'live', Ads: 'live', 'Moderator page': 'mod', 'Viewer card': 'mod', 'Word filter': 'chat', 'Pinned messages': 'chat', 'Chat direction': 'chat', 'Chat options': 'chat', 'Activity feed': 'alerts', 'Activity look': 'alerts', 'What shows, per platform': 'alerts', 'Big alerts': 'alerts', 'Quick buttons': 'alerts', Sound: 'alerts', 'Keep and clear': 'alerts', 'Account numbers': 'numbers', 'Today’s numbers': 'numbers', 'End buttons': 'live', 'Raid history': 'live', 'Gift alerts': 'alerts', Themes: 'look', 'Saved colors': 'look', 'Chat history': 'history', 'Stream recaps': 'history', 'Top layout': 'layout', 'TikTok numbers': 'numbers', 'Tabs': 'layout', 'Show / hide': 'layout', 'Clean mode hides': 'layout', 'Stats mode': 'layout', Colors: 'look', Themes: 'look', Font: 'look', 'Size and layout': 'look', 'Moderation options': 'mod', 'More': 'about' };
  function wordFilterSection() {
    const box = el('textarea', { rows: 4, maxLength: 4000, spellcheck: false, 'aria-label': 'Words hidden from every account' }, settings.filterWords);
    box.addEventListener('change', () => { settings.filterWords = box.value; MCH.saveSettings(); renderPanel(); });
    const peek = el('input', { type: 'checkbox', checked: settings.filterPeek });
    peek.addEventListener('change', () => { settings.filterPeek = peek.checked; MCH.saveSettings(); });
    const n = MCH.words.list(settings.filterWords).length, counts = accounts.filter((a) => a.hiddenCount).map((a) => label(a) + ': ' + a.hiddenCount).join(', ');
    return section('Word filter', el('p', { class: 'dim' }, 'Messages with these words are hidden in this dock. Put one word or phrase on each line. A * matches any letters, so spam* hides spammer too. Each account also has its own list in its settings.'),
      el('label', {}, 'Hide on every account' + (n ? ' (' + n + ')' : ''), box), el('label', { class: 'check' }, peek, 'Show hidden messages faded instead, to check the filter'),
      el('p', { class: 'dim' }, counts ? 'Hidden since the dock opened: ' + counts + '.' : 'Nothing hidden yet. Your own messages are never hidden.'), el('p', { class: 'dim' }, 'This hides them here only. To stop them on TikTok, use TikTok’s own keyword filter in LIVE settings.'));
  }
  function tabsSection() {
    const T = settings.tabs, save = () => { MCH.saveSettings(); arrangeTabs(); renderPanel(); };
    const move = (k, d) => { const o = T.order, i = o.indexOf(k), j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; save(); };
    const icons = { chat: 'chat', activity: 'bell', clips: 'clip', live: 'stream', stream: 'pencil', commands: 'bang', mod: 'shield' };
    const rows = T.order.map((k, i) => {
      const mine = !TABS[k] && boardOf(k), title = mine ? mine.name : TAB_INFO[k];
      if (!title) return '';
      const on = el('input', { type: 'checkbox', checked: k === 'chat' || (k === 'mod' ? settings.show.mod !== false && !T.hide.includes(k) : !T.hide.includes(k)), disabled: k === 'chat', 'aria-label': 'Show the ' + title + ' tab' });
      on.addEventListener('change', () => { T.hide = T.hide.filter((x) => x !== k).concat(on.checked ? [] : [k]); if (k === 'mod') settings.show.mod = on.checked; save(); applyLook(); });
      const name = el('input', { type: 'text', value: mine ? title : T.names[k] || '', placeholder: title, maxLength: mine ? 24 : 16, spellcheck: false, 'aria-label': 'Name for the ' + title + ' tab' });
      name.addEventListener('change', () => { if (mine) mine.name = name.value.trim().slice(0, 24) || mine.name; else if (name.value.trim()) T.names[k] = name.value.trim().slice(0, 16); else delete T.names[k]; save(); });
      const arrow = (d, icon, t) => el('button', { type: 'button', class: 'icon', title: t, 'aria-label': t + ': ' + title, disabled: d < 0 ? i === 0 : i === T.order.length - 1, on: { click: () => move(k, d) } }, MCH.icon(icon));
      return el('div', { class: 'tabRow' + (on.checked ? '' : ' off') }, on, MCH.icon(icons[k] || 'star'), name, arrow(-1, 'up', 'Move left'), arrow(1, 'down', 'Move right'));
    });
    const pick = (key, label, opts) => { const s = el('select', { 'aria-label': label }, ...Object.entries(opts).map(([v, t]) => el('option', { value: v, selected: T[key] === v }, t))); s.addEventListener('change', () => { T[key] = s.value; save(); }); return el('label', { class: 'pickRow' }, el('span', {}, label), s); };
    return section('Tabs', el('p', { class: 'dim' }, 'Tick the tabs to show, rename them, and use the arrows to change the order. Chat is always there.'), ...rows,
      pick('style', 'Show', { both: 'Icons and names', icons: 'Icons only', text: 'Names only' }), pick('where', 'Tab row', { top: 'Under the top', bottom: 'Above the text bar' }), pick('start', 'Open on', { chat: 'Chat', activity: 'Activity' }),
      el('div', { class: 'row left' }, btn('Reset tabs', () => { settings.tabs = MCH.look.copy(MCH.look.defaults.tabs); settings.tabs.order.push(...settings.boards.map((b) => b.id)); settings.show.mod = true; save(); applyLook(); })));
  }
  // Ads: run one now at the length you pick, see when the next automatic one comes, and snooze it.
  // Twitch's own ad schedule (minutes per hour) can only be changed in its Creator Dashboard.
  function adsSection() {
    const tw = accounts.filter((a) => a.platform === 'twitch' && (a.user || a.demo) && !a.stopped);
    const len = (n) => { const m = Math.floor(n / 60), x = n % 60; return [m ? m + (m === 1 ? ' minute' : ' minutes') : '', x ? x + ' seconds' : ''].filter(Boolean).join(' '); };
    const val = el('b', {}, len(settings.adLength));
    const slide = el('input', { type: 'range', min: 30, max: 180, step: 30, value: settings.adLength, 'aria-label': 'Ad length' });
    slide.addEventListener('input', () => { settings.adLength = Number(slide.value); val.textContent = len(settings.adLength); });
    slide.addEventListener('change', () => MCH.saveSettings());
    const info = el('div', { class: 'adInfo' }, el('p', { class: 'dim' }, tw.length ? 'Reading your ad schedule…' : 'Sign in to Twitch to use ads.'));
    const when = (t) => { const m = Math.round((t * 1000 - Date.now()) / 60000); return m <= 0 ? 'any moment' : m < 60 ? 'in ' + m + ' min' : 'in ' + Math.floor(m / 60) + 'h ' + (m % 60) + 'm'; };
    async function readSchedule() {
      const rows = [];
      for (const a of tw) {
        let s = null, why = '';
        try { s = a.can('channel:read:ads') ? await a.adSchedule() : null; if (!a.can('channel:read:ads')) why = 'Sign out of Twitch and in again to see this'; } catch (e) { why = e.status === 400 || e.status === 403 ? 'Ads are not available on this channel' : e.message; }
        const snooze = el('button', { type: 'button', disabled: !s || !s.snooze_count || a.viewers == null, title: a.viewers == null ? 'Only while live' : '', on: { click: async () => { if (await MCH.app.act(() => a.snoozeAd(), 'Next ad pushed back 5 minutes')) readSchedule(); } } }, 'Snooze 5 min');
        rows.push(el('div', { class: 'adRow' }, el('div', { class: 'adHead' }, logo('twitch'), el('b', {}, label(a))),
          el('p', {}, s && s.next_ad_at ? 'Next automatic ad ' + when(s.next_ad_at) + (s.duration ? ', ' + len(s.duration) : '') : why || (a.viewers == null ? 'No ad is planned while you are offline.' : 'No automatic ad is planned.')),
          s ? el('p', { class: 'dim' }, (s.snooze_count ?? 0) + ' snoozes left' + (s.snooze_refresh_at ? ', one more ' + when(s.snooze_refresh_at) : '') + (s.preroll_free_time ? '. No pre-rolls for new viewers for ' + Math.round(s.preroll_free_time / 60) + ' min' : '') + '.') : '',
          el('div', { class: 'row left' }, snooze)));
      }
      info.replaceChildren(...rows);
    }
    const runNow = el('button', { type: 'button', class: 'primary', on: { click: async () => {
      const live = tw.filter((a) => a.viewers != null);
      if (!live.length) { toast('Ads can only run while you are live on Twitch.'); return; }
      const a = live.length === 1 ? live[0] : live.find((x) => x.id === settings.todayFrom) || live[0];
      if (!await ask('Run a ' + len(settings.adLength) + ' ad on ' + label(a) + ' now? Your viewers will see it.', 'Run ad')) return;
      if (await MCH.app.act(() => a.commercial(settings.adLength), len(settings.adLength) + ' ad started')) readSchedule();
    } } }, 'Run ad now');
    const login = tw[0] && tw[0].user ? tw[0].user.login : '';
    const s = section('Ads', el('label', { class: 'pickRow' }, el('span', {}, 'Ad length'), slide), el('p', { class: 'adLen' }, 'Ads you run yourself last ', val, '.'), el('div', { class: 'row left' }, runNow, el('button', { type: 'button', on: { click: readSchedule } }, 'Refresh')), info,
      el('p', { class: 'dim' }, 'Twitch’s own ad schedule, how many ad minutes run each hour, is set in your Creator Dashboard under Ads Manager. Twitch does not let apps change it.'),
      el('div', { class: 'row left' }, el('button', { type: 'button', on: { click: () => window.open('https://dashboard.twitch.tv/' + (login ? 'u/' + encodeURIComponent(login) + '/' : '') + 'home', '_blank', 'noopener') } }, 'Open Creator Dashboard')));
    // Twitch is only asked when the section is open.
    let read = false;
    const look = () => { if (s.open && tw.length && !read) { read = true; readSchedule(); } };
    s.addEventListener('toggle', look);
    look();
    return s;
  }
  // Chat kept on this PC across OBS restarts, searchable from the search button.
  function historySection() {
    if (!MCH.history) return null;
    const keep = el('select', { 'aria-label': 'Keep chat for' }, ...[[0, 'Do not save chat'], [1, '1 day'], [7, '7 days'], [30, '30 days'], [90, '90 days'], [365, '1 year']].map(([v, t]) => el('option', { value: v, selected: settings.historyDays === v }, t)));
    keep.addEventListener('change', () => { settings.historyDays = Number(keep.value); MCH.saveSettings(); MCH.history.prune(); renderPanel(); });
    const saved = el('span', { class: 'dim' }, '...');
    MCH.history.flush().then(() => MCH.history.count()).then((n) => { saved.textContent = n.toLocaleString() + ' messages saved'; });
    return section('Chat history', el('p', { class: 'dim' }, 'Chat is kept on this PC so you can search past streams. In search, older matches show under Past streams with their date.'),
      el('label', { class: 'pickRow' }, el('span', {}, 'Keep chat for'), keep),
      check('After OBS restarts, show the last messages from before', 'historyRestore'),
      el('div', { class: 'row left' }, saved, btn('Delete saved chat', async () => { if (await ask('Delete all saved chat on this PC? This cannot be undone.', 'Delete')) { await MCH.history.clear(); toast('Saved chat deleted'); renderPanel(); } })),
      el('p', { class: 'dim' }, 'Only what showed in the dock is kept: names, colors and text. Messages hidden by the word filter are not saved.'));
  }
  // Every section, labelled with its group. Built fresh each time so it always shows the current state.
  function allSections() {
    const out = [];
    const put = (g, node) => { if (node) out.push([g, node]); };
    put('accounts', el('div', { class: 'sectPlain', 'data-title': 'Accounts' }, ...MCH.accounts.list()));
    if (MCH.profiles) put('layout', MCH.profiles.settingsSection());
    if (MCH.layout) put('layout', MCH.layout.settingsSection());
    if (MCH.boxes) put('layout', MCH.boxes.layoutSection());
    if (MCH.boards) put('layout', MCH.boards.settingsSection());
    put('layout', tabsSection());
    if (MCH.watch) put('layout', MCH.watch.settingsSection());
    for (const s of lookSections()) put(SECTION_GROUP[s.dataset.title] || 'look', s);
    if (MCH.pins) put('chat', MCH.pins.settingsSection());
    put('chat', wordFilterSection());
    {
      const pickDir = (v, t, n) => { const on = settings.chatDir === v, b = el('button', { type: 'button', class: 'layPick' + (on ? ' sel' : ''), on: { click: () => { settings.chatDir = v; MCH.saveSettings(); applyLook(); toBottom(); renderPanel(); } } }, el('span', { class: 'layDot' }), el('span', {}, el('b', {}, t), el('small', {}, n))); b.setAttribute('aria-pressed', String(on)); return b; };
      const prev = (top) => el('div', { class: 'dirMini' }, ...(top ? [el('div', { class: 'dirBar' }, 'text bar'), el('b', {}, 'newest message'), el('div', {}, 'older message'), el('div', {}, 'older message'), el('small', {}, '↓ moves down')] : [el('div', {}, 'older message'), el('div', {}, 'older message'), el('b', {}, 'newest message'), el('div', { class: 'dirBar' }, 'text bar'), el('small', {}, '↑ moves up')]));
      put('chat', section('Chat direction', el('p', { class: 'dim' }, 'Where new messages appear.'), pickDir('bottom', 'New messages at the bottom', 'Like Twitch. Chat moves up as people talk'), pickDir('top', 'New messages at the top', 'Newest first. Chat moves down'),
        el('div', { class: 'dirPrev' }, prev(false), prev(true)), check('Put the text bar on the same side as new messages', 'sendSide', applyLook), el('p', { class: 'dim' }, 'So you always type next to the newest message.')));
    }
    {
      const pn = el('input', { type: 'text', value: settings.pointsName, maxLength: 30, 'aria-label': 'Your channel points name' });
      pn.addEventListener('change', () => { settings.pointsName = pn.value.trim() || 'Channel Points'; pn.value = settings.pointsName; MCH.saveSettings(); });
      put('chat', section('Chat options', check('Show a link in full before opening it', 'askLinks'), el('label', {}, 'Your channel points name', pn), el('p', { class: 'dim' }, 'Shown on the Bits and points button by the text bar. Twitch does not tell apps this name, so type it as it is on your channel.')));
    }
    put('history', historySection());
    if (MCH.recap) put('history', section('Stream recaps', el('p', { class: 'dim' }, 'After each stream: how long it ran, peak and average viewers, chat messages and chatters, new followers, subs, gifts, bits, diamonds, and your top supporters, for every account.'),
      check('Show the recap when a stream ends', 'recapAuto'),
      el('div', { class: 'row left' }, el('button', { type: 'button', class: 'primary', on: { click: () => MCH.recap.open() } }, 'Open recaps (' + MCH.recap.count() + ')'),
        btn('Delete all recaps', async () => { if (await ask('Delete every stream recap? This cannot be undone.', 'Delete')) { MCH.recap.clearAll(); renderPanel(); } })),
      el('p', { class: 'dim' }, 'A stream counts from when any account goes live until none has been live for 3 minutes. Streams under 5 minutes are skipped. Also in the Activity tab: the chart button.')));
    if (MCH.activity) for (const n of [].concat(MCH.activity.settingsSection())) put('alerts', n);
    if (MCH.gifts) for (const n of MCH.gifts.sections()) put('alerts', n);
    if (MCH.raid) for (const n of [].concat(MCH.raid.settingsSection())) put(SECTION_GROUP[n.dataset.title] || 'live', n);
    if (MCH.boxes) put('numbers', MCH.boxes.numbersSection());
    if (MCH.live) put('live', MCH.live.settingsSection());
    if (MCH.clips) put('live', MCH.clips.settingsSection());
    if (MCH.live) put('live', MCH.live.endSection(accounts));
    put('live', adsSection());
    put('live', section('More Go Live options', check('Show a button for every output under Go Live', 'liveChips', () => MCH.live.draw(true))));
    if (MCH.mod) put('mod', MCH.mod.settingsSection());
    if (MCH.card) put('mod', MCH.card.settingsSection());
    put('mod', section('Moderation options', check('Ask before banning', 'confirmBans')));
    put('about', section('More', check('Demo chat (made-up messages)', 'demo', () => { MCH.accounts.cancel(); boot().then(renderPanel); }),
      el('div', { class: 'row left' }, btn('Open Help', () => { closePanel(); document.getElementById('help').click(); }), btn('Connections', () => MCH.conn.open())),
      el('p', { class: 'dim' }, 'Multi Chat Hub ' + MCH.version + '. Your settings and sign-ins stay on this PC.')));
    return out;
  }
  // Opens a page, and one part of it, scrolled into view.
  function goPage(g, title) {
    group = g;
    if (title) openSections.add(title);
    panel.scrollTop = 0;
    renderPanel();
    if (!title) return;
    jumpTo(title);
  }
  function jumpTo(title) {
    const d = [...panel.querySelectorAll('[data-title]')].find((n) => n.dataset.title === title);
    if (d) { if (d.tagName === 'DETAILS') d.open = true; panel.scrollTop = Math.max(0, d.offsetTop - 8); }
  }
  const groupOf = (id) => GROUPS.find((x) => x[0] === id);
  function settingsHome() {
    const find = el('input', { type: 'search', class: 'setFind', placeholder: 'Find a setting', value: findText, 'aria-label': 'Find a setting', spellcheck: false });
    find.addEventListener('input', () => { findText = find.value; renderPanel(); const f = panel.querySelector('.setFind'); f.focus(); f.setSelectionRange(f.value.length, f.value.length); });
    const kids = [head('Settings', MCH.brand()), find];
    const q = findText.trim().toLowerCase();
    const all = allSections();
    if (q) {
      const hits = all.filter(([, n]) => n.textContent.toLowerCase().includes(q) || (n.dataset.title || '').toLowerCase().includes(q));
      hits.forEach(([, n]) => { if (n.tagName === 'DETAILS') n.open = true; });
      if (hits.some(([g]) => g === 'look' || g === 'layout')) kids.push(sample());
      kids.push(...(hits.length ? hits.map(([g, n]) => el('div', { class: 'setHit' }, el('button', { type: 'button', class: 'setWhere', title: 'Open this page', on: { click: () => { findText = ''; goPage(g, n.dataset.title); } } }, MCH.icon(groupOf(g)[1]), groupOf(g)[2]), n)) : [el('p', { class: 'dim' }, 'Nothing matches. Try another word.')]));
      return kids;
    }
    const parts = (id) => all.filter(([g, n]) => g === id && n.tagName === 'DETAILS').map(([, n]) => n.dataset.title);
    const tile = (id) => {
      const [, icon, title, note] = groupOf(id), p = parts(id);
      return el('div', { class: 'setTile' },
        el('button', { type: 'button', class: 'setGroup', on: { click: () => goPage(id) } }, MCH.icon(icon), el('span', {}, el('b', {}, title), el('small', {}, note)), MCH.icon('down')),
        p.length > 1 ? el('div', { class: 'setParts' }, ...p.map((t) => el('button', { type: 'button', on: { click: () => goPage(id, t) } }, t))) : '');
    };
    for (const [name, ids] of SHELVES) kids.push(el('div', { class: 'setShelf' }, name ? el('h3', {}, name) : '', el('div', { class: 'setGroups' }, ...ids.map(tile))));
    return kids;
  }
  // The row of pages, to move between them without going back.
  function pageRow() {
    return el('nav', { class: 'setNav', 'aria-label': 'Settings pages' },
      el('button', { type: 'button', class: 'setNavHome', title: 'All settings', on: { click: () => { group = null; panel.scrollTop = 0; renderPanel(); } } }, MCH.icon('up'), 'All'),
      ...GROUPS.map(([id, icon, title, , short]) => el('button', { type: 'button', class: id === group ? 'sel' : '', title, 'aria-current': id === group ? 'page' : null, on: { click: () => goPage(id) } }, MCH.icon(icon), short)));
  }
  function groupPage() {
    const g = groupOf(group), i = GROUPS.indexOf(g);
    const kids = [el('div', { class: 'row head' }, el('h2', {}, MCH.icon(g[1]), g[2]), el('button', { type: 'button', on: { click: closePanel } }, 'Close'))];
    if (group === 'look') kids.push(sample());
    if (group === 'accounts') kids.push(el('p', { class: 'dim' }, 'Click an account for its own settings: nickname, colors, background and hidden words.'));
    const mine = allSections().filter(([x]) => x === group).map(([, n]) => n), folds = mine.filter((n) => n.tagName === 'DETAILS');
    // A short page shows everything. A long one opens the first part, and any part opened before.
    if (folds.length <= 2) folds.forEach((n) => { n.open = true; });
    else {
      if (!folds.some((n) => n.open)) folds[0].open = true;
      kids.push(el('div', { class: 'setOn' }, el('small', {}, 'On this page'), ...folds.map((n) => el('button', { type: 'button', class: n.open ? 'sel' : '', on: { click: () => goPage(group, n.dataset.title) } }, n.dataset.title)),
        el('button', { type: 'button', class: 'setAll', on: { click: () => { folds.forEach((n) => openSections.add(n.dataset.title)); renderPanel(); } } }, 'Open all')));
    }
    kids.push(...mine);
    const step = (j, dir) => { const x = GROUPS[j]; return x ? el('button', { type: 'button', class: 'setStep ' + dir, on: { click: () => goPage(x[0]) } }, el('small', {}, dir === 'prev' ? 'Previous' : 'Next'), el('b', {}, x[2])) : el('span'); };
    kids.push(el('div', { class: 'setSteps' }, step(i - 1, 'prev'), step(i + 1, 'next')));
    return [el('div', { class: 'setWrap' }, pageRow(), el('div', { class: 'setBody' }, ...kids))];
  }
  function renderPanel() {
    if (panel.hidden) return;
    const at = panel.scrollTop, typing = panel.contains(document.activeElement) ? document.activeElement : null;
    if (page) {
      panel.replaceChildren(...page());
      panel.scrollTop = at;
      if (typing && panel.contains(typing)) typing.focus(); // the helper's box is kept, so typing goes on
      return;
    }
    panel.replaceChildren(...(group ? groupPage() : settingsHome()));
    panel.scrollTop = at;
    const nav = panel.querySelector('.setNav'), sel = nav && nav.querySelector('.sel');
    if (sel && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = sel.offsetLeft - nav.offsetLeft - nav.clientWidth / 2 + sel.offsetWidth / 2;
  }

  /* ---------- look and clean mode ---------- */

  const SHOW = { viewers: 'Viewer counts', total: 'All accounts together', live: 'Go Live buttons', today: 'Numbers under each account', send: 'Text bar', raid: 'Raid Random button', labels: 'Account names', timestamps: 'Timestamps', logos: 'Platform logos', badges: 'Badges', pins: 'Pinned messages', emotes: 'Emotes as pictures', replies: 'Reply previews', modHighlight: 'Highlight mods', avatars: 'Profile pictures' };
  const CLEAN = { accounts: 'Accounts and viewer counts', total: 'All accounts together', search: 'Search button', live: 'Go Live buttons', today: 'Today’s numbers', send: 'Text bar', raid: 'Raid Random button', mod: 'Moderator button', gear: 'Settings gear', timestamps: 'Timestamps', logos: 'Platform logos', badges: 'Badges', pins: 'Pinned messages', activity: 'Activity beside chat', replies: 'Reply previews' };
  const PRESETS = { Twitch: '#18181b', Black: '#000000', White: '#ffffff', 'Dark gray': '#1f2126' };
  const openSections = new Set();

  function applyLook() {
    const theme = MCH.themes ? MCH.themes.apply() : null;
    const vis = MCH.look.visible(settings), c = MCH.look.resolved(cols()), root = document.documentElement.style;
    for (const [k, on] of Object.entries(vis)) document.body.classList.toggle('no-' + k, !on);
    document.body.classList.toggle('clean', settings.clean);
    document.body.classList.toggle('av-big', settings.avatarSize === 'big');
    document.body.classList.toggle('statsMode', settings.clean && settings.statsMode);
    for (const k of ['bg', 'text', 'time', 'mod']) root.setProperty('--chat-' + k, c[k]);
    for (const k of ['viewers', 'total']) root.setProperty('--stat-' + k, theme ? theme.num : MCH.look.statColor(settings.colors, k));
    // A gradient or see-through theme shows through the chat.
    if (theme && (theme.bgMode === 'gradient' || theme.fx.glass)) root.setProperty('--chat-bg', 'transparent');
    // A moving theme shows through a light shade, so chat stays easy to read.
    else if (theme && document.body.classList.contains('fx-motion')) root.setProperty('--chat-bg', 'color-mix(in srgb, ' + theme.bg + ' 38%, transparent)');
    root.setProperty('--chat-font', '"' + (theme && theme.font ? theme.font : settings.font) + '", "Segoe UI", sans-serif');
    document.body.style.fontFamily = theme && theme.font ? '"' + theme.font + '", "Segoe UI", sans-serif' : '';
    root.setProperty('--chat-size', settings.size + 'px');
    for (const row of document.querySelectorAll('.line')) if (row.msg) paintRow(row);
    $('live').hidden = !vis.live;
    for (const k of ['today', 'raid', 'send']) $(k).dataset.off = vis[k] ? '' : '1';
    document.body.classList.toggle('newestTop', settings.chatDir === 'top');
    if (MCH.layout) MCH.layout.apply();
    placeSend();
    if (MCH.raid) { MCH.raid.draw(); MCH.raid.drawToday(); }
    layout();
    if (MCH.activity) MCH.activity.seen();
    arrangeTabs();
    if (MCH.send) MCH.send.draw();
    if (MCH.pins) MCH.pins.draw();
    if (MCH.profiles) MCH.profiles.draw();
    if (MCH.boards) MCH.boards.draw();
    if (MCH.clips) MCH.clips.draw();
    if (MCH.boxes) MCH.boxes.draw(true);
    if (MCH.live) MCH.live.draw(true);
    renderTop();
    if (following) toBottom();
  }
  let saveTimer = null;
  function changed() {
    applyLook();
    clearTimeout(saveTimer); // dragging a colour picker fires many changes
    saveTimer = setTimeout(flushSave, 200);
  }
  function flushSave() { if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; MCH.saveSettings(); } }
  addEventListener('pagehide', flushSave);
  MCH.onSettings = () => { applyLook(); applyShown(); if (!settings.demo) MCH.accounts.sync(); if (!panel.hidden) renderPanel(); };

  // stats: keep the numbers on screen too
  function setClean(on, stats) { setTab('chat'); settings.clean = on; settings.statsMode = on && !!stats; MCH.saveSettings(); closeMenu(); applyLook(); }
  $('hide').addEventListener('click', () => setClean(true));
  $('statsBtn').addEventListener('click', () => setClean(true, true));
  $('corner').addEventListener('click', () => setClean(false));

  function section(title, ...kids) {
    const d = el('details', { class: 'sect', open: openSections.has(title), 'data-title': title }, el('summary', {}, title), ...kids);
    d.addEventListener('toggle', () => { if (d.open) openSections.add(title); else openSections.delete(title); });
    return d;
  }
  // Small or large profile pictures in chat.
  function picSize() {
    const s = el('select', { 'aria-label': 'Profile picture size' }, el('option', { value: 'small', selected: settings.avatarSize !== 'big' }, 'Small'), el('option', { value: 'big', selected: settings.avatarSize === 'big' }, 'Large'));
    s.addEventListener('change', () => { settings.avatarSize = s.value; MCH.saveSettings(); applyLook(); });
    return el('label', {}, 'Profile picture size', s);
  }
  function toggles(labels, group) {
    return Object.entries(labels).map(([k, label]) => {
      const box = el('input', { type: 'checkbox', checked: settings[group][k] });
      box.addEventListener('change', () => { settings[group][k] = box.checked; changed(); });
      return el('label', { class: 'check' }, box, label);
    });
  }
  // A picker plus a typed code, in case the pop-up picker does not open in a dock.
  function color(label, target, k) {
    const pick = el('input', { type: 'color', value: target[k], 'aria-label': label });
    const code = el('input', { type: 'text', class: 'hex', value: target[k], maxLength: 7, spellcheck: false, 'aria-label': label + ' code' });
    pick.addEventListener('input', () => { target[k] = code.value = pick.value; changed(); });
    code.addEventListener('change', () => {
      let v = code.value.trim().toLowerCase();
      if (v[0] !== '#') v = '#' + v;
      if (!MCH.look.HEX.test(v)) { code.value = target[k]; toast('Use a color code like #1a2b3c.'); return; }
      target[k] = pick.value = code.value = v;
      changed();
    });
    return el('div', { class: 'colorRow' }, el('span', {}, label), pick, code);
  }
  // A tick, then a color, for a background that may be off.
  function backRow(text, target, k, done) {
    const t = el('input', { type: 'checkbox', checked: !!target[k] });
    t.addEventListener('change', () => { target[k] = t.checked ? (/TikTok/.test(text) ? '#000000' : /Twitch/.test(text) ? '#ffffff' : '#1f2126') : ''; changed(); renderPanel(); });
    return [el('label', { class: 'check' }, t, text), ...(target[k] ? [color(text + ' background', target, k)] : [])];
  }
  const btn = (label, fn) => el('button', { type: 'button', on: { click: fn } }, label);
  function refreshLook() { changed(); renderPanel(); }

  function sample() {
    const tw = { platform: 'twitch' }, tk = { platform: 'tiktok' }, at = new Date();
    const rows = [
      { account: tw, at, login: 'novapixel', name: 'NovaPixel', color: '#ff4d6d', roles: [], parts: [{ text: 'this is how chat will look ' }, { emote: '25', text: 'Kappa' }] },
      { account: tw, at, login: 'modmaple', name: 'ModMaple', color: '#2ecc71', roles: ['moderator'], parts: [{ text: 'a mod message' }], replyTo: { name: 'NovaPixel', text: 'this is how chat will look' } },
      { account: tk, at, login: 'tiktokfan', name: 'TikTokFan', color: '', roles: [], parts: [{ text: 'hello from TikTok' }] },
    ].map(line);
    return el('div', { id: 'sample', class: 'chatLook', inert: true, 'aria-hidden': 'true' }, ...rows);
  }

  function lookSections() {
    const c = settings.colors;
    const auto = el('input', { type: 'checkbox', checked: c.auto });
    auto.addEventListener('change', () => { c.auto = auto.checked; changed(); });
    const own = el('input', { type: 'checkbox', checked: c.ownNames });
    own.addEventListener('change', () => { c.ownNames = own.checked; changed(); });
    const font = el('select', { 'aria-label': 'Font' }, ...MCH.look.fonts.map((f) => el('option', { value: f, selected: f === settings.font }, f)));
    font.addEventListener('change', () => { settings.font = font.value; changed(); });
    const sizeText = el('span', {}, settings.size + ' px');
    const size = el('input', { type: 'range', min: 10, max: 28, step: 1, value: settings.size, 'aria-label': 'Font size' });
    size.addEventListener('input', () => { settings.size = Number(size.value); sizeText.textContent = settings.size + ' px'; changed(); });
    const name = el('input', { type: 'text', placeholder: 'Theme name', maxLength: 40, 'aria-label': 'Theme name' });
    const saveTheme = () => {
      const n = name.value.trim();
      if (!n) { toast('Type a name for the theme first.'); return; }
      const at = settings.themes.findIndex((t) => t.name.toLowerCase() === n.toLowerCase());
      if (at < 0 && settings.themes.length >= 30) { toast('You have 30 themes. Delete one first.'); return; }
      const t = { name: n, colors: MCH.look.copy(settings.colors) };
      if (at < 0) settings.themes.push(t); else settings.themes[at] = t;
      refreshLook();
      toast((at < 0 ? 'Saved ' : 'Updated ') + n);
    };
    const themes = settings.themes.map((t) => el('div', { class: 'themeRow' }, el('span', {}, t.name),
      btn('Load', () => { settings.colors = MCH.look.copy(t.colors); refreshLook(); }),
      btn('Delete', async () => {
        if (!await ask('Delete the theme ' + t.name + '?', 'Delete')) return;
        settings.themes = settings.themes.filter((x) => x.name !== t.name);
        refreshLook();
      })));
    return [
      section('Show / hide', ...toggles(SHOW, 'show'), picSize()),
      section('Colors',
        MCH.themes && settings.theme !== 'classic' ? el('p', { class: 'warn' }, 'A theme is on, so these colors are not used. They are your Classic colors. ', el('button', { type: 'button', class: 'link', on: { click: () => MCH.themes.use('classic') } }, 'Switch to Classic')) : '',
        color('Chat background', c, 'bg'),
        el('div', { class: 'row left' }, ...Object.entries(PRESETS).map(([n, v]) => btn(n, () => { c.bg = v; refreshLook(); }))),
        el('label', { class: 'check' }, auto, 'Keep text readable automatically'),
        el('p', { class: 'dim' }, 'Turn this off to use your exact colors.'),
        color('Message text', c, 'text'), color('Timestamp', c, 'time'), color('Mod highlight', c, 'mod'),
        ...Object.entries(MCH.look.platforms).map(([p, label]) => color(label + ' names', c.names, p)),
        el('label', { class: 'check' }, own, 'Use each viewer’s own Twitch color'),
        el('h4', {}, 'Background for each chat'), ...Object.entries(MCH.look.platforms).flatMap(([p, name]) => backRow(name + ' chat', c.bgs, p)),
        el('p', { class: 'dim' }, 'One account can have its own too, in its settings.'),
        color('Viewer numbers', c.stats, 'viewers'), color('Total number', c.stats, 'total'),
        btn('Reset colors to default', () => { settings.colors = MCH.look.copy(MCH.look.defaults.colors); refreshLook(); })),
      MCH.themes ? MCH.themes.section() : '',
      section('Saved colors', el('p', { class: 'dim' }, 'Your own color sets for Classic: save the colors above under a name and load them later.'), ...themes, name, btn('Save current colors', saveTheme)),
      section('Font', font, el('div', { class: 'colorRow' }, size, sizeText)),
      sizeSection(),
      section('Clean mode hides', ...toggles(CLEAN, 'cleanHide')),
      ...(MCH.raid ? [section('Stats mode', el('p', { class: 'dim' }, 'Your numbers and chat, nothing else. Pick the numbers, and a color for each. Dark colors are lightened so they stay readable.'), ...MCH.raid.statsSettings(color), el('h4', {}, 'Stats mode hides'), ...toggles(Object.fromEntries(Object.entries(CLEAN).filter(([k]) => k !== 'today')), 'statsHide'))] : []),
    ];
  }

  arrangeTabs();
  setTab(settings.tabs.start);
  // Moving or refitting chat never loses your place at the newest message.
  const stick = (fn) => { const was = following; fn(); if (was) { following = true; toBottom(); showJump(); } };
  MCH.app = { stick, place, relayout: () => { layout(); arrangeTabs(); fit(true); }, pageIs, sample, form, arrangeTabs, tiktokMod, TT_PRODUCER, filterOf, setSplit, words, badges, canPin, accounts, ask, toast, form, act, openPanel, openPage, closePanel, renderPanel, renderTop, head, logo, section, openSections, color, backRow, setTab, event, status, boot, add, drop, emit, cfgOf, label, boxes, setClean, punish, customTimeout, history: () => log, searchFor, applyShown, applyLook };
})();
