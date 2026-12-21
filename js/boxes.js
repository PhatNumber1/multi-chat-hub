(function () {
  'use strict';
  // Account boxes: balanced rows, so a lone box never leaves a hole beside it (4 boxes: 2 and 2, not 3 and 1).
  let lastMost = 0;
  const fit = new ResizeObserver((es) => {
    for (const { target: box } of es) {
      const n = box.children.length;
      if (!n) continue;
      const min = parseFloat(getComputedStyle(box).getPropertyValue('--bxMin')) || 270;
      // More per row only with 12px to spare, so a box never flips back and forth at the edge.
      const fitsIn = (slack) => Math.max(1, Math.min(n, Math.floor((box.clientWidth + 6 - slack) / (min + 6))));
      const most = fitsIn(0) > lastMost ? fitsIn(12) : fitsIn(0);
      lastMost = most;
      // even: rows of the same size. fill: as many as fit, and the last row stretches to the edge.
      box.style.setProperty('--cols', String(MCH.settings.boxFit === 'fill' ? most : Math.ceil(n / Math.ceil(n / most))));
    }
  });
  // The top of the dock: everything added together, then each account with its own numbers.
  // Four layouts show the same numbers: Boxes, Scoreboard, Switcher and Folding rows.
  const { el, settings } = MCH;
  const { accounts, label, logo, cfgOf } = MCH.app;
  const $ = (id) => document.getElementById(id);
  const all = $('overall'), list = $('accounts');

  /* ---------- numbers: counted today, per account, kept on this PC ---------- */

  const DAY = 'mch.counts', midnight = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
  let day = null, saveTimer = null;
  function today() {
    if (!day) { try { day = JSON.parse(localStorage.getItem(DAY) || 'null'); } catch { day = null; } }
    if (!day || typeof day !== 'object' || day.at !== midnight() || typeof day.by !== 'object') day = { at: midnight(), by: {}, peak: 0 };
    return day;
  }
  function bucket(a) {
    const d = today(), id = (settings.demo ? 'demo:' : '') + a.id;
    const b = d.by[id] || (d.by[id] = {});
    for (const k of ['peak', 'follows', 'subs', 'gifts', 'bits', 'diamonds']) if (!Number.isFinite(b[k])) b[k] = 0;
    return b;
  }
  function keep() {
    if (settings.demo) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { try { localStorage.setItem(DAY, JSON.stringify(today())); } catch { /* not kept */ } }, 2000);
  }
  // Called for every new activity item, once.
  function count(a, e) {
    if (!a || !e) return;
    const b = bucket(a);
    if (e.kind === 'follows') b.follows++;
    else if (e.kind === 'subs') b.subs += Number(e.subs) > 0 ? Number(e.subs) : 1;
    else if (e.kind === 'gifts') { b.gifts += Number(e.gifts) > 0 ? Number(e.gifts) : 1; b.bits += Number(e.bits) || 0; b.diamonds += Number(e.coins) || 0; }
    keep();
  }

  // Twitch totals come from Twitch every few minutes, for every Twitch account.
  const polls = new Map();
  async function pollTwitch(a) {
    if (!a.user || a.demo || a.stopped || typeof a.api !== 'function') return;
    const p = polls.get(a.id) || { at: 0 };
    if (Date.now() - p.at < 300000 || p.busy) return;
    p.at = Date.now();
    p.busy = true;
    polls.set(a.id, p);
    try {
      if (!a.can('moderator:read:followers')) p.why = 'Sign out of Twitch and in again to allow this';
      else {
        const from = midnight();
        let after, n = 0, more = true;
        for (let page = 0; page < 10 && more; page++) {
          const r = await a.api('GET', '/channels/followers', Object.assign({ broadcaster_id: a.user.id, first: 100 }, after ? { after } : {}));
          p.followers = r.total;
          const fresh = r.data.filter((x) => Date.parse(x.followed_at) >= from);
          n += fresh.length;
          after = r.pagination && r.pagination.cursor;
          more = fresh.length === r.data.length && !!after && r.data.length > 0;
        }
        p.newToday = n;
        p.why = '';
      }
      if (a.can('channel:read:subscriptions')) { try { p.subs = (await a.api('GET', '/subscriptions', { broadcaster_id: a.user.id, first: 1 })).total; } catch { p.subs = null; } }
    } catch (e) { p.why = e.message || 'Twitch did not answer'; }
    p.busy = false;
  }

  // Kick and YouTube only give totals, so today's new ones are the change since the first look today.
  function since(a, total) {
    if (total == null) return null;
    const b = bucket(a);
    if (!Number.isFinite(b.start)) { b.start = total; keep(); }
    return Math.max(0, total - b.start);
  }

  // key: [icon, label, full name, platforms, shown by default]
  const STAT = {
    watching: ['eye', 'watching now', 'Watching right now'],
    peak: ['line', 'peak today', 'Most people watching at once today'],
    views: ['eye', 'total views', 'Everyone who came to this LIVE'],
    likes: ['heart', 'likes', 'Likes'],
    newFollowers: ['personPlus', 'new followers', 'New followers'],
    followers: ['people', 'followers', 'Followers'],
    newSubs: ['star', 'new subs', 'New subs today'],
    subscribers: ['crown', 'subscribers', 'Subscribers'],
    bits: ['bits', 'bits today', 'Bits cheered today'],
    gifts: ['gift', 'gifts', 'Gifts'],
    diamonds: ['gem', 'diamonds', 'What the gifts are worth, the way TikTok counts them (a Rose is 1). Your payout is less'],
    shares: ['reply', 'shares', 'Shares this LIVE'],
    comments: ['chat', 'comments', 'Comments this LIVE'],
    following: ['follow', 'following', 'Accounts you follow'],
    videoLikes: ['heart', 'video likes', 'Likes on your videos'],
    videos: ['stream', 'videos', 'Videos'],
    members: ['star', 'new members', 'New members today'],
    superChats: ['gift', 'Super Chats', 'Super Chats and Super Stickers today'],
  };
  // What each platform can show, in order, live and offline. A leading ! means hidden until ticked.
  const PLATFORM = {
    twitch: { live: ['watching', 'peak', 'newFollowers', 'followers', 'newSubs', 'subscribers', 'bits'], off: ['followers', 'subscribers', 'newFollowers'] },
    tiktok: { live: ['watching', 'views', 'likes', 'newFollowers', 'followers', 'gifts', 'diamonds', '!shares', '!comments', '!newSubs', '!peak'], off: ['followers', 'videoLikes', 'following', '!videos'] },
    kick: { live: ['watching', 'peak', 'newFollowers', 'followers', 'newSubs', 'gifts'], off: ['followers', 'newFollowers'] },
    youtube: { live: ['watching', 'peak', 'subscribers', 'likes', 'members', 'superChats'], off: ['subscribers'] },
  };
  const choices = (p) => [...new Set([...(PLATFORM[p] ? PLATFORM[p].live : []), ...(PLATFORM[p] ? PLATFORM[p].off : [])].map((k) => k.replace('!', '')))];
  function shown(p, k) {
    const h = settings.boxHide;
    if (h.includes(p + '.' + k)) return false;
    if (h.includes(p + '.+' + k)) return true;
    const def = PLATFORM[p] && [...PLATFORM[p].live, ...PLATFORM[p].off].find((x) => x.replace('!', '') === k);
    return !!def && def[0] !== '!';
  }
  const isLive = (a) => a.viewers != null;
  function value(a, k) {
    const b = bucket(a), L = a.live || {}, pr = a.profile || {}, tw = polls.get(a.id) || {}, demo = a.demo || settings.demo;
    const n = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
    if (k === 'watching') return a.link ? null : a.viewers == null ? 0 : a.viewers;
    switch (a.platform) {
      case 'twitch':
        return { peak: b.peak || null, newFollowers: Math.max(b.follows, n(tw.newToday) || 0, demo ? 3 : 0), followers: n(tw.followers) ?? (demo ? 1284 : null), newSubs: b.subs, subscribers: n(tw.subs) ?? (demo ? 46 : null), bits: b.bits }[k];
      case 'tiktok':
        if (!isLive(a) && ['views', 'likes', 'newFollowers', 'gifts', 'diamonds', 'shares', 'comments', 'newSubs', 'peak'].includes(k)) return 0; // nothing counted while offline
        return { views: n(L.visits), likes: n(L.likes), newFollowers: n(L.follows), followers: n(pr.followers), gifts: n(L.gifts), diamonds: n(L.coins), shares: n(L.shares), comments: n(L.comments), newSubs: n(L.subs), peak: n(L.peak), following: n(pr.following), videoLikes: n(pr.likes), videos: n(pr.videos) }[k];
      case 'kick':
        return { peak: b.peak || null, newFollowers: since(a, n(a.followers)), followers: n(a.followers), newSubs: b.subs, gifts: b.gifts }[k];
      case 'youtube':
        return { peak: b.peak || null, subscribers: n(a.subscribers), likes: n(a.likes), members: b.subs, superChats: b.gifts }[k];
    }
    return null;
  }
  const keysFor = (a) => (PLATFORM[a.platform] && !a.link ? choices(a.platform).filter((k) => shown(a.platform, k)) : []);
  const short = (v) => (v == null ? '–' : v < 100000 ? v.toLocaleString() : v < 1000000 ? (v / 1000).toFixed(1).replace(/\.0$/, '') + 'K' : (v / 1000000).toFixed(2).replace(/\.?0+$/, '') + 'M');
  function started(a) {
    const t = a.platform === 'tiktok' ? a.live && a.live.start : a.startedAt;
    const ms = typeof t === 'number' ? t : Date.parse(t || '');
    return isLive(a) && ms > 0 ? ms : null;
  }
  const clock = (ms) => { const m = Math.max(0, Math.floor(ms / 60000)); return m < 60 ? m + 'm' : Math.floor(m / 60) + 'h ' + (m % 60) + 'm'; };

  // Everything added together. Followers count each platform's own kind (YouTube subscribers too).
  function totals() {
    const real = accounts.filter((a) => !a.link && cfgOf(a).total !== false), live = real.filter(isLive), d = today();
    const watching = live.reduce((s, a) => s + a.viewers, 0);
    if (live.length && watching > (d.peak || 0)) { d.peak = watching; keep(); }
    for (const a of live) { const b = bucket(a); const v = a.platform === 'tiktok' ? 0 : a.viewers; if (v > b.peak) { b.peak = v; keep(); } }
    const sum = (f) => { let any = false; const s = real.reduce((t, a) => { const v = f(a); if (v != null) any = true; return t + (v || 0); }, 0); return any ? s : null; };
    const followers = sum((a) => (a.platform === 'youtube' ? value(a, 'subscribers') : value(a, 'followers')));
    const starts = live.map(started).filter(Boolean);
    return {
      live: live.length, watching: live.length ? watching : null, peak: d.peak || null, followers,
      newFollowers: sum((a) => (a.platform === 'tiktok' ? bucket(a).follows : value(a, 'newFollowers'))),
      gifts: sum((a) => { const b = bucket(a); return b.gifts || null; }) ?? 0, newSubs: sum((a) => bucket(a).subs) ?? 0,
      since: starts.length ? Math.min(...starts) : null, split: live.map((a) => [a.platform, a.viewers]),
    };
  }
  const TOTALS = [['watching', 'eye', 'watching now'], ['peak', 'line', 'peak today'], ['newFollowers', 'personPlus', 'new followers'], ['followers', 'people', 'followers'], ['gifts', 'gift', 'gifts today'], ['newSubs', 'star', 'new subs']];

  /* ---------- shared pieces ---------- */

  const COLOR = { twitch: '#a970ff', tiktok: '#2bb8c4', kick: '#53d72f', youtube: '#ff5c5c', facebook: '#4c8dff', instagram: '#e1306c', rumble: '#85c742' };
  const real = () => MCH.app.boxes();
  const chatBtn = (a) => {
    if (a.link) return el('button', { type: 'button', class: 'chatBtn', title: 'Open ' + label(a), 'aria-label': 'Open ' + label(a), on: { click: () => window.open(a.link, '_blank', 'noopener') } }, MCH.icon('link'));
    const on = cfgOf(a).chat !== false, b = el('button', { type: 'button', class: 'chatBtn', title: on ? 'Hide chat from ' + label(a) : 'Show chat from ' + label(a), 'aria-label': 'Chat from ' + label(a), on: { click: (e) => { e.stopPropagation(); MCH.accounts.setChat(a, !on); } } }, MCH.icon(on ? 'chat' : 'chatOff'));
    b.setAttribute('aria-pressed', String(on));
    return b;
  };
  // A small red End on each live account. With “ask first” on, it turns into End? Yes / No.
  const sure = new Set();
  const endOut = (a) => (settings.endButtons && isLive(a) && MCH.live && MCH.live.outputFor ? MCH.live.outputFor(a) : null);
  function endBtn(a) {
    const o = endOut(a);
    if (!o || !o.active) { sure.delete(a.id); return ''; }
    const name = MCH.live.label(o), stop = (e) => e.stopPropagation();
    const go = async (e) => { stop(e); sure.delete(a.id); draw(true); await MCH.live.endOne(o.id); draw(true); };
    if (sure.has(a.id)) {
      return el('span', { class: 'endSure', on: { click: stop } }, el('span', { title: 'Ends ' + name + ' in OBS' }, 'End?'),
        el('button', { type: 'button', class: 'endBtn', 'aria-label': 'Yes, end ' + name, on: { click: go } }, 'Yes'),
        el('button', { type: 'button', class: 'endNo', 'aria-label': 'No, keep streaming', on: { click: (e) => { stop(e); sure.delete(a.id); draw(true); } } }, 'No'));
    }
    return el('button', { type: 'button', class: 'endBtn', title: 'End ' + name + ' in OBS', 'aria-label': 'End the stream on ' + label(a), on: { click: (e) => { if (settings.confirmLive) { stop(e); sure.add(a.id); draw(true); } else go(e); } } }, el('i', { class: 'endSq', 'aria-hidden': 'true' }), 'End');
  }
  const endKey = (a) => { const o = endOut(a), s = startOut(a); return [o ? [o.id, o.active] : 0, s ? [s.id, MCH.live.working(s.id)] : 0, sure.has(a.id), settings.quick, !o && !s && MCH.live && MCH.live.shares && MCH.live.shares(a)]; };
  // Start, on an account that is offline. Only when it is sure which OBS stream is this account's.
  const startOut = (a) => { const o = settings.quick.start && !isLive(a) && MCH.live && MCH.live.startFor ? MCH.live.startFor(a) : null; return o && !o.active && !o.off ? o : null; };
  function quick(a) {
    const kids = [], stop = (e) => e.stopPropagation(), s = startOut(a);
    const btn = (icon, text, title, fn, cls) => el('button', { type: 'button', class: 'qBtn ' + (cls || ''), title, 'aria-label': title, on: { click: (e) => { stop(e); fn(); } } }, MCH.icon(icon), el('span', {}, text));
    if (a.platform === 'twitch' && isLive(a) && (a.user || a.demo)) {
      if (settings.quick.marker) kids.push(btn('flag', 'Marker', 'Add a marker on ' + label(a), () => MCH.mod.direct('marker', a.id, '')));
      if (settings.quick.ad) kids.push(btn('ad', 'Ad', 'Run ads on ' + label(a), () => MCH.mod.direct('ad', a.id, String(settings.adLength))));
    }
    if (s) {
      const name = MCH.live.label(s), work = MCH.live.working(s.id);
      const go = async () => { sure.delete(a.id); MCH.live.set(s.id, true); draw(true); };
      if (work) kids.push(el('span', { class: 'endSure go' }, work));
      else if (sure.has(a.id)) {
        kids.push(el('span', { class: 'endSure go', on: { click: stop } }, el('span', { title: 'Starts ' + name + ' in OBS' }, 'Go live?'),
          el('button', { type: 'button', class: 'endBtn goBtn', 'aria-label': 'Yes, start ' + name, on: { click: (e) => { stop(e); go(); } } }, 'Yes'),
          el('button', { type: 'button', class: 'endNo', 'aria-label': 'No, stay offline', on: { click: (e) => { stop(e); sure.delete(a.id); draw(true); } } }, 'No')));
      } else kids.push(btn('play', 'Start', 'Start ' + name + ' in OBS', () => { if (settings.confirmLive) { sure.add(a.id); draw(true); } else go(); }, 'goBtn'));
    }
    const sh = !s && !isLive(a) && settings.quick.start && MCH.live && MCH.live.shares ? MCH.live.shares(a) : null;
    if (sh) kids.push(btn('gear', 'Set up stream', label(a) + ' has no stream of its own yet. ' + sh.out + ' belongs to ' + sh.who, () => MCH.app.openPanel('Account buttons')));
    const end = isLive(a) ? endBtn(a) : '';
    if (end) kids.push(end);
    return kids.length ? el('span', { class: 'bxQuick' }, ...kids) : '';
  }
  const tag = (a) => (a.link ? '' : a.off ? el('span', { class: 'bxTag off' }, 'OFF') : isLive(a) ? el('span', { class: 'bxTag' }, 'LIVE') : el('span', { class: 'bxTag off' }, 'OFFLINE'));
  const nameBtn = (a, ...more) => el('button', { type: 'button', class: 'statMain', title: label(a) + ': ' + a.note + '. Click for its settings', on: { click: () => MCH.accounts.open(a.id) } }, logo(a.platform), el('span', { class: 'acctName' }, label(a)), el('span', { class: 'dot ' + a.status }), tag(a), ...more);
  const viewers = (a, word) => (a.link || cfgOf(a).viewers === false ? '' : el('b', { class: 'bxView' + (isLive(a) ? '' : ' none') }, ...(isLive(a) ? [MCH.icon('eye'), ' ' + a.viewers.toLocaleString()] : [a.off ? 'off' : 'not live']), isLive(a) && word ? el('small', {}, ' watching') : ''));
  const stat = (a, k, cls) => { const v = value(a, k); return el('span', { class: cls || 'bxStat', title: label(a) + ': ' + STAT[k][2] }, MCH.icon(STAT[k][0]), el('b', { class: v == null ? 'none' : '' }, short(v)), el('small', {}, STAT[k][1])); };
  const tile = (icon, v, word, title) => el('span', { class: 'bxTile', title: title || word }, MCH.icon(icon), el('b', { class: v == null ? 'none' : '' }, short(v)), el('small', {}, word));
  function tikFoot(a) {
    if (a.platform !== 'tiktok' || !isLive(a)) return '';
    const top = a.live && a.live.top;
    return el('div', { class: 'bxFoot' }, top && top.name ? el('span', { class: 'bxTop', title: 'Top gifter this LIVE' }, MCH.icon('crown'), 'Top gifter: ', el('b', {}, top.name), ' (' + short(top.coins) + ')') : el('span', {}, ''),
      el('button', { type: 'button', class: 'bxMod', title: 'Ban or mute: opens LIVE Producer. Sign it in as @' + ((a.cfg && a.cfg.channel) || a.name), on: { click: () => window.open(MCH.app.TT_PRODUCER, '_blank', 'noopener') } }, MCH.icon('shield'), el('span', {}, 'Moderate')));
  }
  const wide = () => list.clientWidth >= 560 || innerWidth >= 580;
  function head(t) {
    return el('div', { class: 'bxHead' }, MCH.icon('clock'), el('span', {}, 'All accounts together' + (t.since ? ' · live for ' + clock(Date.now() - t.since) : t.live ? '' : ' · offline')));
  }

  /* ---------- the four layouts ---------- */

  const LAYOUTS = {
    boxes: ['Boxes', 'A box with everything added together, then a box for each account with its own numbers.'],
    scoreboard: ['Scoreboard', 'One big viewer number, then a table with a row for each account. The shortest.'],
    switcher: ['Switcher', 'A slim row of totals, then pick an account to see all of its numbers in big tiles.'],
    rows: ['Folding rows', 'A ring split by platform, then a slim row per account that opens for its numbers.'],
  };
  function boxes(t, accts) {
    const o = el('div', { class: 'bxAll' }, head(t), el('div', { class: 'bxTiles' }, ...TOTALS.map(([k, i, w]) => tile(i, t[k], w))));
    const wrap = el('div', { class: 'bxCards' }, ...accts.map(card));
    fit.disconnect(); fit.observe(wrap);
    return [[o], [wrap]];
  }
  function card(a) {
    const c = el('div', { class: 'acct stat bxCard' + (a.off || cfgOf(a).chat === false ? ' quiet' : '') + (isLive(a) ? '' : ' offline'), style: '--c:' + (COLOR[a.platform] || '#7b7d89') },
      el('div', { class: 'bxCardHead' }, nameBtn(a, viewers(a, !wide() && !(MCH.layout && MCH.layout.on()))), quick(a), chatBtn(a)));
    const ks = keysFor(a);
    c.dataset.acct = a.id; // so it can be dragged on its own
    if (ks.length) c.append(el('div', { class: 'bxGrid' }, ...ks.map((k) => stat(a, k))));
    c.append(tikFoot(a));
    return c;
  }
  function scoreboard(t, accts) {
    const o = el('div', { class: 'sbHero' }, el('div', { class: 'sbBig', title: 'Watching now on every account' }, MCH.icon('eye'), el('b', {}, short(t.watching)), el('small', {}, t.since ? 'watching · ' + clock(Date.now() - t.since) : 'watching now')),
      el('div', { class: 'sbMinis' }, ...TOTALS.slice(1).map(([k, i, w]) => tile(i, t[k], w))));
    const extra = { twitch: 'bits', tiktok: 'diamonds', kick: 'gifts', youtube: 'likes' };
    const rows = accts.map((a) => {
      const ks = keysFor(a), fk = a.platform === 'youtube' ? 'subscribers' : 'followers', xk = extra[a.platform];
      const cell = (k) => (k && PLATFORM[a.platform] && !a.link ? (() => { const v = value(a, k); return el('td', { title: STAT[k] ? STAT[k][2] : '' }, el('b', { class: v == null ? 'none' : '' }, short(v))); })() : el('td', {}, ''));
      const tr = el('tr', { class: 'acct' + (isLive(a) ? '' : ' offline') + (a.off || cfgOf(a).chat === false ? ' quiet' : ''), style: '--c:' + (COLOR[a.platform] || '#7b7d89') },
        el('td', { class: 'sbName' }, nameBtn(a), quick(a), chatBtn(a)), el('td', {}, a.link ? '' : isLive(a) ? el('b', {}, a.viewers.toLocaleString()) : el('span', { class: 'bxTag off' }, 'OFF')),
        cell(fk), cell(a.platform === 'youtube' ? 'members' : 'newFollowers'),
        el('td', { class: 'sbExtra' }, ...(xk && ks.includes(xk) && isLive(a) ? [el('b', {}, short(value(a, xk))), ' ' + STAT[xk][1]] : !isLive(a) && a.platform === 'tiktok' ? [el('b', {}, short(value(a, 'videoLikes'))), ' video likes'] : [])));
      return tr;
    });
    const th = (i, w, cls) => el('th', { class: cls || '' }, i ? MCH.icon(i) : '', w);
    return [[o], [el('table', { class: 'sbTable' }, el('tr', {}, th('', 'Account'), th('eye', 'Live'), th('people', 'Followers'), th('personPlus', 'New'), th('', 'Other', 'sbExtra')), ...rows)]];
  }
  function switcher(t, accts) {
    const o = el('div', { class: 'swSum' }, ...TOTALS.map(([k, i, w]) => el('span', { title: w }, MCH.icon(i), el('b', {}, short(t[k])), ' ' + w)));
    const pickId = accts.some((a) => a.id === settings.boxPick) ? settings.boxPick : (accts.find(isLive) || accts[0] || {}).id;
    const chips = accts.map((a) => {
      const b = el('button', { type: 'button', class: 'acct swChip' + (a.id === pickId ? ' sel' : '') + (isLive(a) ? '' : ' offline'), style: '--c:' + (COLOR[a.platform] || '#7b7d89'), title: label(a), on: { click: () => { settings.boxPick = a.id; MCH.saveSettings(); draw(true); } } },
        logo(a.platform), el('span', { class: 'acctName' }, label(a)), a.link ? '' : el('b', {}, isLive(a) ? a.viewers.toLocaleString() : 'off'));
      b.setAttribute('aria-pressed', String(a.id === pickId));
      return b;
    });
    const a = accts.find((x) => x.id === pickId);
    const kids = [el('div', { class: 'swChips' }, ...chips)];
    if (a) {
      const s = started(a), ks = keysFor(a);
      kids.push(el('div', { class: 'swPanel stat', style: '--c:' + (COLOR[a.platform] || '#7b7d89') },
        el('div', { class: 'bxCardHead' }, nameBtn(a, s ? el('small', { class: 'swTime' }, clock(Date.now() - s)) : ''), quick(a), chatBtn(a)),
        el('div', { class: 'swTiles' }, ...ks.map((k) => tile(STAT[k][0], value(a, k), STAT[k][1], STAT[k][2]))), tikFoot(a)));
    }
    return [[o], kids];
  }
  function rows(t, accts) {
    const total = t.split.reduce((s, x) => s + x[1], 0);
    let at = 0;
    const ring = total ? 'conic-gradient(' + t.split.map(([p, v]) => { const a0 = at; at += v / total * 100; return (COLOR[p] || '#7b7d89') + ' ' + a0 + '% ' + at + '%'; }).join(',') + ')' : 'conic-gradient(#3b3d46 0 100%)';
    const byPlat = {};
    for (const [p, v] of t.split) byPlat[p] = (byPlat[p] || 0) + v;
    const o = el('div', { class: 'rwTop' }, el('div', { class: 'rwRing', style: 'background:' + ring, title: 'Watching now, colored by platform' }, el('b', {}, short(t.watching)), el('small', {}, t.since ? clock(Date.now() - t.since) : 'watching')),
      el('div', { class: 'rwSums' }, ...TOTALS.slice(1).map(([k, i, w]) => el('span', { title: w }, MCH.icon(i), el('b', {}, short(t[k])), ' ' + w)),
        el('div', { class: 'rwKey' }, ...Object.entries(byPlat).map(([p, v]) => el('span', {}, el('i', { style: 'background:' + COLOR[p] }), MCH.look.platforms[p] + ' ' + v.toLocaleString())))));
    const rowsEl = accts.map((a) => {
      const open = settings.boxOpen.includes(a.id), ks = keysFor(a), fk = a.platform === 'youtube' ? 'subscribers' : 'followers', fv = PLATFORM[a.platform] && !a.link ? value(a, fk) : null;
      const toggle = el('button', { type: 'button', class: 'rwOpen', title: open ? 'Show less' : 'Show its numbers', 'aria-label': (open ? 'Fold ' : 'Open ') + label(a), on: { click: () => { settings.boxOpen = settings.boxOpen.filter((x) => x !== a.id).concat(open ? [] : [a.id]); MCH.saveSettings(); draw(true); } } }, MCH.icon(open ? 'up' : 'down'));
      toggle.setAttribute('aria-expanded', String(open));
      const r = el('div', { class: 'acct stat rwRow' + (open ? ' open' : '') + (isLive(a) ? '' : ' offline') + (a.off || cfgOf(a).chat === false ? ' quiet' : ''), style: '--c:' + (COLOR[a.platform] || '#7b7d89') },
        el('div', { class: 'bxCardHead' }, nameBtn(a, el('span', { class: 'rwQuick' }, viewers(a), fv != null ? el('span', { title: STAT[fk][2] }, MCH.icon('people'), ' ' + short(fv)) : '')), quick(a), chatBtn(a), ks.length ? toggle : ''));
      if (open && ks.length) r.append(el('div', { class: 'bxGrid three' }, ...ks.map((k) => stat(a, k))), tikFoot(a));
      return r;
    });
    return [[o], rowsEl];
  }
  const BUILD = { boxes, scoreboard, switcher, rows };

  /* ---------- drawing ---------- */

  let last = '';
  function draw(force) {
    if (MCH.layout) MCH.layout.apply();
    // With Move things an account can have a piece of its own, away from the others.
    const accts = real(), t = totals(), moved = !!MCH.layout && MCH.layout.on(), apart = moved ? accts.filter((a) => MCH.layout.has('a:' + a.id)) : [];
    for (const a of accounts) if (a.platform === 'twitch') pollTwitch(a);
    const kind = BUILD[settings.boxLayout] ? settings.boxLayout : 'boxes';
    const key = JSON.stringify([kind, apart.map((a) => a.id), wide(), settings.boxHide, settings.boxPick, settings.boxOpen, Math.floor(Date.now() / 60000), t, accts.map((a) => [a.id, label(a), a.status, a.note, a.viewers, a.off, a.link, cfgOf(a), keysFor(a).map((k) => value(a, k)), a.live && a.live.top, endKey(a)]), settings.endButtons, settings.confirmLive]);
    if (key === last && !force) return;
    last = key;
    const area = moved ? $('lay') : $('top'), f = document.activeElement && area.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') || document.activeElement.title : null;
    const [top, below] = BUILD[kind](t, accts.filter((a) => !apart.includes(a)));
    for (const a of apart) MCH.layout.host('a:' + a.id).replaceChildren(card(a));
    all.replaceChildren(...top);
    all.className = 'lay-' + kind;
    all.hidden = !accts.length;
    list.replaceChildren(...below);
    list.className = 'lay-' + kind;
    document.body.dataset.layout = kind;
    if (f) { const b = [...area.querySelectorAll('button')].find((n) => (n.getAttribute('aria-label') || n.title) === f); if (b) b.focus(); }
    MCH.app.status();
  }

  // Settings: which layout, and which numbers each platform shows.
  function layoutSection() {
    const cards = Object.entries(LAYOUTS).map(([id, [name, note]]) => {
      const on = (BUILD[settings.boxLayout] ? settings.boxLayout : 'boxes') === id;
      const b = el('button', { type: 'button', class: 'layPick' + (on ? ' sel' : ''), on: { click: () => { settings.boxLayout = id; MCH.saveSettings(); draw(true); MCH.app.renderPanel(); } } }, el('span', { class: 'layDot' }), el('span', {}, el('b', {}, name), el('small', {}, note)));
      b.setAttribute('aria-pressed', String(on));
      return b;
    });
    const fitPick = el('select', { 'aria-label': 'Boxes in each row' }, ...Object.entries({ even: 'Even rows (4 boxes: 2 and 2)', fill: 'As many as fit (the last row stretches)' }).map(([v, t]) => el('option', { value: v, selected: settings.boxFit === v }, t)));
    fitPick.addEventListener('change', () => { settings.boxFit = fitPick.value; MCH.saveSettings(); draw(true); });
    return MCH.app.section('Top layout', el('p', { class: 'dim' }, 'How your accounts and numbers look at the top. You can change this any time.'), ...cards,
      el('label', {}, 'Boxes in each row, in a wide dock', fitPick), el('p', { class: 'dim' }, 'Either way the boxes fill the whole width, with no empty space.'));
  }
  function numbersSection() {
    const kids = [el('p', { class: 'dim' }, 'Pick the numbers each account shows. They show all the time; ones that only count during a LIVE read 0 or – while offline.')];
    for (const [p, def] of Object.entries(PLATFORM)) {
      kids.push(el('h4', {}, MCH.look.platforms[p]));
      for (const k of choices(p)) {
        const c = el('input', { type: 'checkbox', checked: shown(p, k) });
        c.addEventListener('change', () => {
          settings.boxHide = settings.boxHide.filter((x) => x !== p + '.' + k && x !== p + '.+' + k).concat(c.checked ? ([...def.live, ...def.off].includes('!' + k) ? [p + '.+' + k] : []) : [p + '.' + k]);
          MCH.saveSettings();
          draw(true);
        });
        kids.push(el('label', { class: 'check' }, c, STAT[k][2] === STAT[k][1] ? STAT[k][1] : STAT[k][1][0].toUpperCase() + STAT[k][1].slice(1)));
      }
    }
    kids.push(el('p', { class: 'dim' }, 'Twitch numbers are read from Twitch every 5 minutes. TikTok profile numbers use your Euler Stream key. Gifts, bits and subs are counted while the dock is open.'));
    return MCH.app.section('Account numbers', ...kids);
  }

  MCH.boxes = { draw, count, totals, value, layoutSection, numbersSection, LAYOUTS, STAT, PLATFORM };
  setInterval(draw, 1000);
  draw(true);
})();
