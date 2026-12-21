(function () {
  'use strict';
  // Live now: who is live right now. Everyone you follow on Twitch (Twitch finds them), plus the
  // people you picked on Twitch, Kick, YouTube and TikTok (the dock checks each one).
  // Shown as the Live now tab and as a slim watch list beside chat. Watching opens its own window,
  // so nothing ever shows on your stream. It only checks while the tab or the watch list is showing.

  // "2h 14m" from a start time.
  function since(iso, now) {
    const t = Date.parse(iso || '');
    if (!Number.isFinite(t)) return '';
    const m = Math.max(0, Math.floor((now - t) / 60000)), h = Math.floor(m / 60);
    return h ? h + 'h ' + (m % 60) + 'm' : m + 'm';
  }
  // 1840 -> "1.8K"
  function short(v) {
    if (v == null || !Number.isFinite(v)) return '';
    if (v >= 1e6) return (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (v >= 1000) return (v / 1000).toFixed(v >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'K';
    return String(v);
  }
  const HTTPS = /^https:\/\/[^\s"<>\\]{8,600}$/;
  const pic = (u) => (typeof u === 'string' && HTTPS.test(u) ? u : '');
  const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null);
  // One shape for every platform: { key, p, login, name, title, game, viewers, started, thumb, pic, mature }
  function fromTwitch(s) {
    if (!s || !s.user_login) return null;
    return { key: 'twitch:' + s.user_login.toLowerCase(), p: 'twitch', login: s.user_login, id: s.user_id, name: s.user_name || s.user_login, title: String(s.title || ''), game: String(s.game_name || ''),
      viewers: num(s.viewer_count), started: s.started_at || '', thumb: pic(String(s.thumbnail_url || '').replace('{width}', '320').replace('{height}', '180')), pic: '', mature: !!s.is_mature };
  }
  function fromKick(j, asked) {
    const l = j && j.livestream;
    if (!l || !l.is_live) return null;
    const slug = String(j.slug || asked);
    const cat = (l.categories && l.categories[0] && l.categories[0].name) || '';
    return { key: 'kick:' + slug.toLowerCase(), p: 'kick', login: slug, name: (j.user && j.user.username) || slug, title: String(l.session_title || ''), game: String(cat),
      viewers: num(l.viewer_count), started: String(l.start_time || l.created_at || '').replace(' ', 'T').replace(/(\d)$/, '$1Z'), thumb: pic(l.thumbnail && l.thumbnail.url), pic: pic(j.user && j.user.profile_pic), mature: !!l.is_mature };
  }
  function fromYouTube(v, handle) {
    const d = v && v.liveStreamingDetails, s = v && v.snippet;
    if (!d || !s || d.actualEndTime || !d.actualStartTime) return null;
    const th = s.thumbnails || {};
    return { key: 'youtube:' + String(handle).toLowerCase(), p: 'youtube', login: handle, video: v.id, name: s.channelTitle || handle, title: String(s.title || ''), game: '',
      viewers: num(d.concurrentViewers), started: d.actualStartTime, thumb: pic((th.medium || th.default || {}).url), pic: '', mature: false };
  }
  // Euler Stream's free profile: a room_id while they are live. It has no viewer count or title.
  function fromTikTok(j, name) {
    const u = j && j.user;
    const room = u && u.room_id != null ? String(u.room_id) : '';
    if (!u || !room || room === '0') return null;
    const av = u.avatar || {};
    return { key: 'tiktok:' + name.toLowerCase(), p: 'tiktok', login: name, name: u.nickname || name, title: '', game: 'TikTok LIVE',
      viewers: null, started: '', thumb: '', pic: pic(av.medium || av.thumb || ''), mature: false };
  }
  // Pinned first, then the most viewers.
  function order(list, pins) {
    return [...list].sort((a, b) => (pins.has(b.key) - pins.has(a.key)) || ((b.viewers || 0) - (a.viewers || 0)) || a.name.localeCompare(b.name));
  }
  // Where Watch opens: their own player page, muted at first where the platform allows it.
  function watchUrl(s) {
    const n = encodeURIComponent(s.login);
    if (s.p === 'twitch') return 'https://player.twitch.tv/?channel=' + n + '&parent=player.twitch.tv&muted=true';
    if (s.p === 'kick') return 'https://player.kick.com/' + n + '?muted=true';
    if (s.p === 'youtube') return s.video ? 'https://www.youtube.com/watch?v=' + encodeURIComponent(s.video) : 'https://www.youtube.com/@' + n + '/live';
    return 'https://www.tiktok.com/@' + n + '/live';
  }
  function pageUrl(s) {
    const n = encodeURIComponent(s.login);
    return { twitch: 'https://www.twitch.tv/' + n, kick: 'https://kick.com/' + n, youtube: s.video ? 'https://www.youtube.com/watch?v=' + encodeURIComponent(s.video) : 'https://www.youtube.com/@' + n, tiktok: 'https://www.tiktok.com/@' + n + '/live' }[s.p];
  }
  // A name typed by hand: "@Name", a link, or just the name.
  function cleanName(p, text) {
    let t = String(text || '').trim().replace(/[?#].*$/, '').replace(/\/+$/, '');
    if (/^https?:\/\//i.test(t)) { const parts = t.split('/'); t = parts[parts.length - 1] === 'live' ? parts[parts.length - 2] : parts[parts.length - 1]; }
    t = t.replace(/^@/, '');
    const ok = { twitch: /^\w{3,25}$/, kick: /^[\w-]{2,40}$/, youtube: /^[\w.-]{3,40}$/, tiktok: /^[\w.]{2,40}$/ }[p];
    return ok && ok.test(t) ? t : null;
  }
  MCH.watchCore = { since, short, fromTwitch, fromKick, fromYouTube, fromTikTok, order, watchUrl, pageUrl, cleanName };
  if (typeof document === 'undefined') return;

  const { el, settings } = MCH;
  const { accounts, toast, openPage, head, section, setTab } = MCH.app;
  const P = { twitch: 'Twitch', kick: 'Kick', youtube: 'YouTube', tiktok: 'TikTok' };
  const COLOR = { twitch: '#9146ff', kick: '#53fc18', youtube: '#ff0000', tiktok: '#fe2c55' };
  const tabBtn = document.getElementById('tabLive'), box = document.getElementById('chatBox');
  const strip = el('aside', { id: 'watch', 'aria-label': 'Watch list' });
  box.append(strip);

  const streams = new Map(); // key -> stream, with .follow and .mine
  const pics = new Map();
  const ytCache = new Map(); // handle -> { uploads }
  const ttSeen = new Map(); // TikTok name -> { at, s }
  let plat = 'all', find = '', open = null, flyKey = null, picking = false, checking = false, lastCheck = 0, note = '', timer = null, tabOpen = false, seenLive = new Set(), firstDone = false;

  const keyOf = (w) => w.p + ':' + w.name.toLowerCase();
  const twitchAcct = () => accounts.find((a) => a.platform === 'twitch' && a.user && typeof a.api === 'function' && !a.demo && !a.stopped);
  const keyFor = async (p) => MCH.secrets.get('key.' + p);
  const pins = () => new Set(settings.watchList.filter((w) => w.pin).map(keyOf));
  const mineKeys = () => new Set(settings.watchList.map(keyOf));
  const go = (url) => window.open(url, '_blank', 'noopener');
  const watch = (s) => window.open(watchUrl(s), 'mchWatch' + s.key.replace(/\W/g, ''), 'popup,width=640,height=380');

  // Only platforms you added an account for, or picked someone on.
  function used() {
    const l = Object.keys(P).filter((p) => accounts.some((a) => a.platform === p && !a.link) || settings.watchList.some((w) => w.p === p) || [...streams.values()].some((s) => s.p === p));
    return l.length ? l : Object.keys(P);
  }
  function shown() {
    const show = settings.watchShow, hide = new Set(settings.watchHide), q = find.trim().toLowerCase();
    return order([...streams.values()].filter((s) => (show === 'all' || (show === 'following' ? s.follow : s.mine))
      && !hide.has(s.key) && (settings.watchMature || !s.mature) && (!q || (s.name + ' ' + s.login + ' ' + s.game).toLowerCase().includes(q))), pins());
  }

  /* ---------- checking ---------- */
  // With Move things the list can be a piece of its own instead of a side of chat.
  const piece = () => !!MCH.layout && MCH.layout.on() && MCH.layout.has('watch');
  const out = () => !!MCH.pop && MCH.pop.has('live'); // Live now in its own window
  const wanted = () => (settings.watchOn && out()) || !document.hidden && settings.watchOn && (tabOpen || settings.watchStrip !== 'off' || piece());
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(tick, ms); }
  function tick() { if (wanted()) check(); schedule(settings.watchEvery * 60000); }
  // Demo chat shows made-up streams, so the tab and the watch list can be tried.
  const DEMO = [['NovaPlays', 'twitch', 1840, 'ranked grind until diamond', 'VALORANT', 134, 1], ['kayla.live', 'tiktok', 2200, 'q&a + gifts goal', 'TikTok LIVE', 35, 0], ['GrimmTV', 'kick', 640, 'no sleep stream day 3', 'Just Chatting', 1620, 0],
    ['Studio Mia', 'youtube', 410, 'painting live, ask me anything', 'Art', 65, 0], ['chef_rory', 'twitch', 312, 'making ramen from scratch', 'Food & Drink', 48, 1], ['pixelpaws', 'twitch', 96, 'cozy farming sunday', 'Stardew Valley', 182, 1]];
  function demo() {
    dataDemo = true;
    streams.clear();
    for (const [n, p, v, t, g, mins, follow] of DEMO) streams.set(p + ':' + n.toLowerCase(), { key: p + ':' + n.toLowerCase(), p, login: n, name: n, title: t, game: g, viewers: v, started: new Date(Date.now() - mins * 60000).toISOString(), thumb: '', pic: '', mature: false, follow: !!follow, mine: !follow || n === 'NovaPlays' });
    lastCheck = Date.now();
    note = '';
    draw();
  }
  // Made-up streams only while the demo chat is really running, never once your accounts are in.
  const isDemo = () => !!settings.demo && accounts.some((a) => a.demo);
  let dataDemo = false;
  function sameMode() {
    if (dataDemo === isDemo()) return;
    streams.clear(); seenLive = new Set(); firstDone = false; lastCheck = 0; dataDemo = isDemo(); draw();
  }
  async function check() {
    sameMode();
    if (isDemo()) { demo(); return; }
    if (checking) return;
    checking = true;
    const got = new Map(), notes = [];
    const tw = twitchAcct();
    try {
      // Twitch: everyone you follow who is live, then the people you picked.
      if (tw) {
        if (tw.scopes && !tw.can('user:read:follows')) notes.push('follows');
        else {
          let cursor = '';
          for (let i = 0; i < 3; i++) {
            const r = await tw.api('GET', '/streams/followed', Object.assign({ user_id: tw.user.id, first: 100 }, cursor ? { after: cursor } : {}));
            for (const x of r.data || []) { const s = fromTwitch(x); if (s) { s.follow = true; got.set(s.key, s); } }
            cursor = r.pagination && r.pagination.cursor;
            if (!cursor) break;
          }
        }
        const mine = settings.watchList.filter((w) => w.p === 'twitch').map((w) => w.name);
        for (let i = 0; i < mine.length; i += 100) {
          const q = new URLSearchParams(); for (const n of mine.slice(i, i + 100)) q.append('user_login', n.toLowerCase());
          const r = await tw.api('GET', '/streams?' + q);
          for (const x of r.data || []) { const s = fromTwitch(x); if (s) got.set(s.key, Object.assign(got.get(s.key) || s, { mine: true })); }
        }
      } else if (settings.watchList.some((w) => w.p === 'twitch') || settings.watchShow !== 'mine') notes.push('twitch');
    } catch { notes.push('twitchErr'); }
    // Kick: free, one name at a time.
    for (const w of settings.watchList.filter((x) => x.p === 'kick')) {
      try {
        const r = await fetch('https://kick.com/api/v2/channels/' + encodeURIComponent(w.name.toLowerCase().replace(/_/g, '-')), { credentials: 'omit' });
        if (r.ok) { const s = fromKick(await r.json(), w.name); if (s) { s.mine = true; got.set(s.key, s); } }
      } catch { /* checked next time */ }
    }
    // YouTube: the people you subscribe to (free, through the helper), and the ones you picked.
    const ytList = settings.watchList.filter((x) => x.p === 'youtube');
    const yt = accounts.find((a) => a.platform === 'youtube' && a.channelId && !a.demo);
    if (ytList.length || yt) {
      const key = await keyFor('youtube');
      if (!key) notes.push('youtubeKey');
      else {
        if (yt) { try { for (const s of await youtubeFollowing(key, yt.channelId, notes)) got.set(s.key, Object.assign(got.get(s.key) || s, { follow: true })); } catch { /* checked next time */ } }
        for (const w of ytList) {
          try { const s = await youtubeLive(key, w.name); if (s) { s.mine = true; got.set(s.key, s); } } catch { /* checked next time */ }
        }
      }
    }
    // TikTok: TikTok does not let apps see who you follow, so it is the names you pick, checked with your
    // Euler Stream key. The free plan has a daily limit, so each name is checked at most every 10 minutes.
    const ttList = settings.watchList.filter((x) => x.p === 'tiktok');
    if (ttList.length) {
      const key = await keyFor('tiktok');
      if (!key) notes.push('tiktokKey');
      else for (const w of ttList) {
        const k = 'tiktok:' + w.name.toLowerCase(), last = ttSeen.get(k);
        if (last && Date.now() - last.at < 600000) { if (last.s) got.set(k, Object.assign({}, last.s)); continue; }
        try {
          const r = await fetch('https://tiktok.eulerstream.com/tiktok/users/' + encodeURIComponent(w.name) + '/profile', { headers: { 'x-api-key': key }, credentials: 'omit' });
          if (r.status === 429) { notes.push('tiktokLimit'); break; }
          if (r.status === 401 || r.status === 403) { notes.push('tiktokKeyBad'); break; }
          if (r.ok) {
            const s = fromTikTok(await r.json(), w.name);
            const before = last && last.s;
            if (s) { s.mine = true; s.started = before && before.started ? before.started : new Date().toISOString(); got.set(k, s); }
            ttSeen.set(k, { at: Date.now(), s });
          }
        } catch { /* checked next time */ }
      }
    }
    const keys = mineKeys();
    for (const s of got.values()) if (keys.has(s.key)) s.mine = true;
    // Someone on your list just went live: a short glow when they slide in.
    for (const s of got.values()) s.fresh = firstDone && s.mine && !seenLive.has(s.key);
    seenLive = new Set(got.keys());
    firstDone = true;
    if (isDemo()) { checking = false; return; }
    dataDemo = false;
    streams.clear();
    for (const [k, v] of got) streams.set(k, v);
    note = notes[0] || '';
    lastCheck = Date.now();
    checking = false;
    await twitchPics(tw);
    draw();
  }
  // Everyone you subscribe to on YouTube (if your subscriptions are public). Their newest videos come from
  // YouTube's free feed through the dock's helper on this PC, then one YouTube call per 50 videos says who is live.
  // That keeps it to a few units of your daily YouTube limit, checked at most every 5 minutes.
  const ytSubs = { at: 0, list: [] }, ytFollow = { at: 0, list: [] };
  async function youtubeFollowing(key, me, notes) {
    if (Date.now() - ytFollow.at < 300000) return ytFollow.list.map((s) => Object.assign({}, s));
    const api = async (path, q) => { const r = await fetch('https://www.googleapis.com/youtube/v3/' + path + '?' + new URLSearchParams(q), { headers: { 'X-Goog-Api-Key': key }, credentials: 'omit' }); const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(); e.reason = ((j.error || {}).errors || [{}])[0].reason || ''; throw e; } return j; };
    if (Date.now() - ytSubs.at > 6 * 3600000) {
      const list = [];
      try {
        let page = '';
        for (let i = 0; i < 10; i++) {
          const j = await api('subscriptions', Object.assign({ part: 'snippet', channelId: me, maxResults: 50 }, page ? { pageToken: page } : {}));
          for (const x of j.items || []) { const sn = x.snippet || {}, id = sn.resourceId && sn.resourceId.channelId; if (/^UC[\w-]{22}$/.test(id || '')) list.push({ id, name: sn.title || id, pic: pic(((sn.thumbnails || {}).default || {}).url) }); }
          page = j.nextPageToken; if (!page) break;
        }
      } catch (e) { notes.push(/subscriptionForbidden/.test(e.reason || '') ? 'youtubeSubsPrivate' : 'youtubeErr'); return []; }
      ytSubs.at = Date.now(); ytSubs.list = list;
    }
    const ids = [], chanOf = new Map();
    let helperOk = true;
    const queue = ytSubs.list.slice();
    const one = async () => {
      while (queue.length && helperOk) {
        const c = queue.shift();
        try {
          const r = await fetch('http://127.0.0.1:47823/ytfeed?channel=' + c.id, { credentials: 'omit' });
          if (!r.ok) continue;
          for (const v of ((await r.json()).ids || []).slice(0, 4)) { ids.push(v); chanOf.set(v, c); }
        } catch { helperOk = false; }
      }
    };
    await Promise.all([one(), one(), one(), one(), one(), one()]);
    if (!helperOk) { notes.push('helper'); return []; }
    const out = [];
    for (let i = 0; i < ids.length; i += 50) {
      const j = await api('videos', { part: 'snippet,liveStreamingDetails', id: ids.slice(i, i + 50).join(',') });
      for (const v of j.items || []) {
        const c = chanOf.get(v.id);
        const s = c && fromYouTube(v, c.id);
        if (s && !out.some((x) => x.key === s.key)) { s.pic = c.pic; s.name = c.name; s.follow = true; out.push(s); }
      }
    }
    ytFollow.at = Date.now(); ytFollow.list = out;
    return out.map((s) => Object.assign({}, s));
  }
  async function youtubeLive(key, handle) {
    const api = async (path, q) => { const r = await fetch('https://www.googleapis.com/youtube/v3/' + path + '?' + new URLSearchParams(q), { headers: { 'X-Goog-Api-Key': key }, credentials: 'omit' }); if (!r.ok) throw new Error(); return r.json(); };
    let c = ytCache.get(handle);
    if (!c) {
      const q = { part: 'snippet,contentDetails' };
      if (/^UC[\w-]{22}$/.test(handle)) q.id = handle; else q.forHandle = '@' + handle;
      const ch = ((await api('channels', q)).items || [])[0];
      if (!ch) return null;
      c = { uploads: ch.contentDetails.relatedPlaylists.uploads, pic: pic(((ch.snippet.thumbnails || {}).default || {}).url) };
      ytCache.set(handle, c);
    }
    const ids = ((await api('playlistItems', { part: 'contentDetails', playlistId: c.uploads, maxResults: 5 })).items || []).map((x) => x.contentDetails.videoId);
    if (!ids.length) return null;
    const v = ((await api('videos', { part: 'snippet,liveStreamingDetails', id: ids.join(',') })).items || []).map((x) => fromYouTube(x, handle)).find(Boolean);
    if (v) v.pic = c.pic;
    return v || null;
  }
  async function twitchPics(tw) {
    const need = [...streams.values()].filter((s) => s.p === 'twitch' && !pics.has(s.id) && s.id);
    for (let i = 0; tw && i < need.length; i += 100) {
      try {
        const q = new URLSearchParams(); for (const s of need.slice(i, i + 100)) q.append('id', s.id);
        const r = await tw.api('GET', '/users?' + q);
        for (const u of r.data || []) pics.set(u.id, pic(String(u.profile_image_url || '').replace('-300x300.', '-70x70.')));
      } catch { break; }
    }
    for (const s of streams.values()) if (s.p === 'twitch') s.pic = pics.get(s.id) || '';
  }

  /* ---------- pieces ---------- */
  const ini = (n) => (String(n).match(/[\p{L}\p{N}]/gu) || ['?']).slice(0, 2).join('').toUpperCase();
  function face(s, cls) {
    const letter = () => { const l = el('span', { class: 'wAv letter ' + (cls || '') }, ini(s.name)); l.style.background = 'color-mix(in srgb, ' + COLOR[s.p] + ' 45%, var(--plain))'; return l; };
    if (!s.pic) return letter();
    return el('img', { class: 'wAv ' + (cls || ''), alt: '', loading: 'lazy', src: s.pic, on: { error: (e) => e.target.replaceWith(letter()) } });
  }
  const mark = (p) => el('i', { class: 'wMk', style: 'background:' + COLOR[p], title: P[p] });
  const viewers = (s, long) => el('span', { class: 'wVc' }, '● ' + (s.viewers == null ? 'live' : (long ? s.viewers.toLocaleString() : short(s.viewers))));
  function actions(s, close) {
    const b = (t, fn) => el('button', { type: 'button', on: { click: () => { fn(); if (close) close(); } } }, t);
    const onList = settings.watchList.find((w) => keyOf(w) === s.key);
    const list = [b('▶ Watch', () => watch(s)), b('↗ Open page', () => go(pageUrl(s)))];
    const tw = twitchAcct();
    if (s.p === 'twitch' && tw && s.id && s.id !== tw.user.id) {
      list.push(b('⤳ Raid them', async () => { if (await MCH.app.ask('Raid ' + s.name + ' from ' + tw.name + '?', 'Raid')) MCH.app.act(() => tw.raid(s.id), 'Raiding ' + s.name + '. Twitch starts it within 90 seconds.'); }));
      if (typeof tw.shoutout === 'function') list.push(b('📣 Shoutout', () => MCH.app.act(() => tw.shoutout(s.id), s.name + ' got a shoutout')));
    }
    list.push(b(onList && onList.pin ? 'Unpin' : '📌 Pin to the top', () => pin(s)));
    list.push(b(onList ? '☆ Take off My list' : '★ Add to My list', () => (onList ? removeMine(s.key) : addMine(s.p, s.login))));
    list.push(b('Hide from Live now', () => { settings.watchHide.push(s.key); MCH.saveSettings(); draw(); }));
    return list;
  }
  function pin(s) {
    let w = settings.watchList.find((x) => keyOf(x) === s.key);
    if (!w) { w = { p: s.p, name: s.login, pin: false }; settings.watchList.push(w); }
    w.pin = !w.pin;
    MCH.saveSettings();
    draw();
  }
  function addMine(p, text) {
    const n = cleanName(p, text);
    if (!n) { toast('That does not look like a ' + P[p] + ' name.'); return false; }
    const k = p + ':' + n.toLowerCase();
    if (settings.watchList.some((w) => keyOf(w) === k)) { toast(n + ' is already on your list.'); return false; }
    settings.watchList.push({ p, name: n, pin: false });
    settings.watchHide = settings.watchHide.filter((x) => x !== k);
    MCH.saveSettings();
    const s = streams.get(k); if (s) s.mine = true;
    draw();
    schedule(800);
    return true;
  }
  function removeMine(k) {
    settings.watchList = settings.watchList.filter((w) => keyOf(w) !== k);
    MCH.saveSettings();
    const s = streams.get(k); if (s) { s.mine = false; if (!s.follow) streams.delete(k); }
    draw();
  }
  function noteText() {
    return { follows: 'Sign out of Twitch and in again (Settings > Accounts) so Twitch shows who you follow.', twitch: 'Add your Twitch account to see who you follow.', twitchErr: 'Twitch did not answer. Trying again soon.',
      youtubeKey: 'YouTube needs your YouTube key. Add it with your YouTube account.', tiktokKey: 'TikTok names need your Euler Stream key. Add it with your TikTok account.', tiktokKeyBad: 'Euler Stream did not accept your TikTok key, so TikTok names were not checked.', youtubeSubsPrivate: 'Your YouTube subscriptions are private, so YouTube cannot say who you follow. Make them public in YouTube > Settings > Privacy, or add people with Choose who.', youtubeErr: 'YouTube did not answer about your subscriptions. Trying again soon.', helper: 'The Multi Chat Hub helper is not running, so YouTube subscriptions were not checked. Run setup again and pick Update.', tiktokLimit: 'Euler Stream’s free plan limit is used up for now, so some TikTok names were not checked.' }[note] || '';
  }

  /* ---------- the Live now tab ---------- */
  function page(body) {
    const list = shown(), base = [...streams.values()].filter((s) => settings.watchShow === 'all' || (settings.watchShow === 'following' ? s.follow : s.mine));
    const chips = el('div', { class: 'wChips' }, ...['all', ...used()].map((p) => {
      const n = base.filter((s) => p === 'all' || s.p === p).length;
      const c = el('button', { type: 'button', class: 'wChip' + (plat === p ? ' on' : ''), on: { click: () => { plat = p; open = null; draw(); } } }, p === 'all' ? '' : mark(p), p === 'all' ? 'All' : P[p], el('span', { class: 'n' }, String(n)));
      c.setAttribute('aria-pressed', String(plat === p));
      return c;
    }));
    const seg = el('div', { class: 'wSeg', role: 'group', 'aria-label': 'Who' }, ...[['all', 'Everyone'], ['following', 'Following'], ['mine', 'My list']].map(([v, t]) => {
      const b = el('button', { type: 'button', class: settings.watchShow === v ? 'on' : '', on: { click: () => { settings.watchShow = v; MCH.saveSettings(); draw(); } } }, t);
      b.setAttribute('aria-pressed', String(settings.watchShow === v));
      return b;
    }));
    const f = el('input', { type: 'search', class: 'wFind', placeholder: 'Find a streamer', value: find, 'aria-label': 'Find a streamer' });
    f.addEventListener('input', () => { find = f.value; drawList(); });
    const items = el('div', { class: 'wList' });
    const drawList = () => {
      const l = shown().filter((s) => plat === 'all' || s.p === plat);
      items.replaceChildren(...(l.length ? l.map(card) : [el('p', { class: 'wEmpty' }, checking && !lastCheck ? 'Checking who is live…' : streams.size ? 'Nobody here is live right now.' : 'Nobody you follow or picked is live right now.')]));
    };
    drawList();
    const n = noteText();
    const where = el('select', { 'aria-label': 'Watch list on the main screen' }, ...[['right', 'Right of chat'], ['left', 'Left of chat'], ['top', 'Above chat'], ['bottom', 'Below chat'], ['off', 'Off']].map(([v, t]) => el('option', { value: v, selected: settings.watchStrip === v }, t)));
    where.addEventListener('change', () => { settings.watchStrip = where.value; MCH.saveSettings(); drawStrip(); });
    body.append(el('label', { class: 'wWhere' }, el('span', {}, 'Watch list on the main screen'), where));
    body.append(chips, el('div', { class: 'wTools' }, seg, el('button', { type: 'button', class: 'wPickBtn', on: { click: () => { picking = true; draw(); } } }, 'Choose who')),
      el('div', { class: 'wTools' }, f, el('button', { type: 'button', title: 'Check now', 'aria-label': 'Check now', on: { click: () => check() } }, '↻')),
      n ? el('p', { class: 'warn wNote' }, n) : '', items,
      el('p', { class: 'dim wFoot' }, lastCheck ? 'Checked ' + new Date(lastCheck).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '. Checks every ' + settings.watchEvery + ' min while this or the watch list shows.' : ''));
    if (picking) body.append(picker());
    void list;
  }
  function card(s) {
    const isOpen = open === s.key, onList = settings.watchList.find((w) => keyOf(w) === s.key);
    const thumb = el('div', { class: 'wThumb', style: 'background:' + COLOR[s.p] + '33' }, s.thumb ? el('img', { alt: '', loading: 'lazy', src: s.thumb + (s.p === 'twitch' ? '?t=' + Math.floor(lastCheck / 300000) : ''), on: { error: (e) => e.target.remove() } }) : '', el('span', { class: 'wLive' }, 'LIVE'), s.started ? el('span', { class: 'wUp' }, since(s.started, Date.now())) : '');
    const c = el('div', { class: 'wCard' + (isOpen ? ' open' : '') + (s.fresh ? ' fresh' : '') },
      el('button', { type: 'button', class: 'wMain', 'aria-expanded': String(isOpen), on: { click: () => { open = isOpen ? null : s.key; draw(); } } }, thumb,
        el('span', { class: 'wInfo' }, el('span', { class: 'wWho' }, face(s), el('b', {}, s.name), mark(s.p), onList && onList.pin ? el('span', { class: 'wPin', title: 'Pinned' }, '📌') : onList ? el('span', { class: 'wStar', title: 'On My list' }, '★') : ''),
          el('span', { class: 'wVcLine' }, viewers(s, true), s.started ? ' · ' + since(s.started, Date.now()) : ''), el('span', { class: 'wTi' }, s.title), s.game ? el('span', { class: 'wGame' }, s.game) : '')),
      isOpen ? el('div', { class: 'wActs' }, ...actions(s, () => { open = null; draw(); })) : '');
    return c;
  }
  function picker() {
    const sel = el('select', { 'aria-label': 'Platform' }, ...used().map((v) => el('option', { value: v }, P[v])));
    const name = el('input', { type: 'text', placeholder: '@name or link', 'aria-label': 'Name or link', spellcheck: 'false' });
    const add = () => { if (addMine(sel.value, name.value)) name.value = ''; };
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
    const hidden = settings.watchHide.map((k) => el('div', { class: 'wRow' }, el('span', {}, k.split(':').slice(1).join(':')), el('small', {}, P[k.split(':')[0]] || ''), el('button', { type: 'button', on: { click: () => { settings.watchHide = settings.watchHide.filter((x) => x !== k); MCH.saveSettings(); draw(); } } }, 'Show again')));
    return el('div', { class: 'wPick' },
      el('div', { class: 'row head' }, el('h3', {}, 'Choose who shows'), el('button', { type: 'button', class: 'primary', on: { click: () => { picking = false; draw(); } } }, 'Done')),
      el('p', { class: 'dim' }, 'My list is the people you pick. Following comes by itself from Twitch and from your YouTube subscriptions (if they are public). TikTok does not let apps see who you follow, so add TikTok people here; they are checked with your Euler Stream key and show as LIVE without a viewer count.'),
      el('div', { class: 'wAdd' }, sel, name, el('button', { type: 'button', on: { click: add } }, 'Add')),
      ...settings.watchList.map((w) => {
        const c = el('input', { type: 'checkbox', checked: w.pin, 'aria-label': 'Pin ' + w.name });
        c.addEventListener('change', () => { w.pin = c.checked; MCH.saveSettings(); });
        return el('div', { class: 'wRow' }, mark(w.p), el('span', {}, w.name), el('label', { class: 'check' }, c, 'Pinned'), el('button', { type: 'button', 'aria-label': 'Remove ' + w.name, on: { click: () => removeMine(keyOf(w)) } }, '✕'));
      }),
      settings.watchList.length ? '' : el('p', { class: 'dim' }, 'Nobody added yet.'),
      hidden.length ? el('h4', {}, 'Hidden') : '', ...hidden);
  }
  function openTab() {
    sameMode();
    tabOpen = true;
    openPage(() => { const body = el('div', { class: 'wPage' }); page(body); return [head('Live now'), body]; }, 'live');
    if (!lastCheck || Date.now() - lastCheck > 60000) check();
  }

  /* ---------- the watch list beside chat ---------- */
  const SPOTS = { right: 'Right of chat', left: 'Left of chat', top: 'Above chat', bottom: 'Below chat' };
  const AV = { small: 28, medium: 36, large: 48 };
  function drawStrip() {
    const own = piece(), on = settings.watchOn && (own || settings.watchStrip !== 'off') && !document.body.classList.contains('activityOnly');
    const l = on ? shown() : [];
    const showIt = on && (own || l.length > 0 || settings.watchEmpty);
    const spot = settings.watchStrip, flat = spot === 'top' || spot === 'bottom';
    document.body.classList.toggle('watching', showIt && !own);
    document.body.classList.toggle('watchFlat', showIt && flat && !own);
    strip.className = (own ? 'at-piece' : 'at-' + spot) + (settings.watchWide || own ? ' wide' : '') + (settings.watchCounts ? '' : ' noCounts');
    strip.style.setProperty('--ws', AV[settings.watchSize] + 'px');
    if (!showIt) { strip.replaceChildren(); flyKey = null; return; }
    const btn = (icon, label, fn, extra) => el('button', Object.assign({ type: 'button', title: label, 'aria-label': label, on: { click: fn } }, extra || {}), icon);
    const grip = btn('⠿', 'Drag to move the watch list', () => toast('Hold and drag ⠿ where you want it.'), { class: 'wsGrip' });
    grip.addEventListener('pointerdown', (e) => { if (!MCH.layout || !MCH.layout.can()) dragStart(e); }); // js/arrange.js moves it anywhere
    const wide = btn(settings.watchWide ? '⇥' : '⇔', settings.watchWide ? 'Hide names' : 'Show names', () => { settings.watchWide = !settings.watchWide; MCH.saveSettings(); drawStrip(); });
    const hide = btn('✕', 'Hide the watch list', () => { if (own) { MCH.layout.hide('watch'); return; } settings.watchStrip = 'off'; MCH.saveSettings(); drawStrip(); toast('Watch list hidden. Turn it back on in Live now or in Settings > Layout and tabs > Live now.'); });
    const fly = flyKey && l.find((s) => s.key === flyKey);
    strip.replaceChildren(
      el('div', { class: 'wsHead' }, el('button', { type: 'button', class: 'wsTitle', title: 'Open Live now', on: { click: openTab } }, el('i', { class: 'wsDot' }), 'LIVE ', el('b', {}, String(l.length))), el('span', { class: 'wsBtns' }, grip, own ? '' : wide, hide)),
      el('div', { class: 'wsList' }, ...(l.length ? l.map((s) => el('button', { type: 'button', class: 'wsItem' + (s.key === flyKey ? ' on' : '') + (s.fresh ? ' fresh' : ''), title: s.name + ' · ' + (s.viewers == null ? 'live' : s.viewers.toLocaleString() + ' viewers'), on: { click: () => { flyKey = flyKey === s.key ? null : s.key; drawStrip(); } } },
        el('span', { class: 'wsRing' }, face(s), mark(s.p)), el('span', { class: 'wsVc' }, short(s.viewers) || 'live'),
        el('span', { class: 'wsName' }, el('b', {}, s.name), viewers(s, true)))) : [el('p', { class: 'wsNone' }, 'Nobody live')])),
      fly ? el('div', { class: 'wsFly', role: 'dialog', 'aria-label': fly.name },
        el('div', { class: 'wWho' }, face(fly), el('b', {}, fly.name), mark(fly.p)),
        el('div', { class: 'wVcLine' }, viewers(fly, true), fly.started ? ' · live ' + since(fly.started, Date.now()) : ''),
        el('div', { class: 'wTi' }, fly.title), el('div', { class: 'wGame' }, P[fly.p] + (fly.game ? ' · ' + fly.game : '')),
        el('div', { class: 'wActs' }, ...actions(fly, () => { flyKey = null; drawStrip(); }))) : '');
  }
  // Drag ⠿ and let go near a side of chat: it snaps there.
  function dragStart(e) {
    if (e.button !== 0) return;
    e.preventDefault();
    const h = e.currentTarget;
    h.setPointerCapture(e.pointerId);
    flyKey = null;
    const zones = el('div', { class: 'wsZones' }, ...Object.entries(SPOTS).map(([k, t]) => el('div', { class: 'wsZone z-' + k, 'data-spot': k }, el('span', {}, t))));
    box.append(zones);
    document.body.classList.add('wsDragging');
    let pick = settings.watchStrip;
    const near = (ev) => {
      const r = box.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height;
      const d = { left: x, right: 1 - x, top: y * 1.6, bottom: (1 - y) * 1.6 };
      return Object.keys(d).reduce((a, b) => (d[b] < d[a] ? b : a));
    };
    const show = (k) => zones.querySelectorAll('.wsZone').forEach((z) => z.classList.toggle('on', z.dataset.spot === k));
    show(pick);
    const move = (ev) => { pick = near(ev); show(pick); };
    const up = () => {
      h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up);
      zones.remove(); document.body.classList.remove('wsDragging');
      if (pick !== settings.watchStrip) { settings.watchStrip = pick; MCH.saveSettings(); toast('Watch list moved: ' + SPOTS[pick].toLowerCase() + '.'); }
      drawStrip();
    };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  }
  document.addEventListener('click', (e) => { if (flyKey && e.target.isConnected && !strip.contains(e.target)) { flyKey = null; drawStrip(); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && flyKey) { flyKey = null; drawStrip(); } });

  function draw() {
    tabBtn.querySelector('b').textContent = streams.size ? String(shown().length || '') : '';
    tabBtn.classList.toggle('wDot', settings.watchDot && [...streams.values()].some((s) => s.fresh));
    drawStrip();
    if (tabOpen && MCH.app.pageIs && MCH.app.pageIs('live')) MCH.app.renderPanel();
  }

  /* ---------- settings ---------- */
  function settingsSection() {
    const choose = (label, key, opts, after) => {
      const s = el('select', { 'aria-label': label }, ...opts.map(([v, t]) => el('option', { value: v, selected: settings[key] === v }, t)));
      s.addEventListener('change', () => { settings[key] = typeof settings[key] === 'number' ? Number(s.value) : s.value; MCH.saveSettings(); if (after) after(); draw(); });
      return el('label', { class: 'pickRow' }, el('span', {}, label), s);
    };
    const check = (label, key, after) => { const c = el('input', { type: 'checkbox', checked: settings[key] }); c.addEventListener('change', () => { settings[key] = c.checked; MCH.saveSettings(); if (after) after(); draw(); }); return el('label', { class: 'check' }, c, label); };
    return section('Live now',
      el('p', { class: 'dim' }, 'Who is live right now: everyone you follow on Twitch, and the people you pick on Twitch, Kick, YouTube and TikTok. Watch opens their stream in its own window, so it never shows on your stream.'),
      check('Show the Live now tab', 'watchOn', () => MCH.app.arrangeTabs()),
      el('h4', {}, 'Watch list on the main screen'),
      choose('Where', 'watchStrip', [['right', 'Right of chat'], ['left', 'Left of chat'], ['top', 'Above chat'], ['bottom', 'Below chat'], ['off', 'Off']]),
      el('p', { class: 'dim' }, 'Or hold ⠿ at the top of the watch list and drag it to a side of chat. It snaps there.'),
      choose('Picture size', 'watchSize', [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']]),
      check('Show names next to the pictures', 'watchWide'),
      check('Show viewer counts', 'watchCounts'),
      check('Keep it showing when nobody is live', 'watchEmpty'),
      el('h4', {}, 'Who shows'),
      choose('Start on', 'watchShow', [['all', 'Everyone'], ['following', 'Following'], ['mine', 'My list']]),
      check('Show mature streams', 'watchMature'),
      check('A dot on the tab when someone on My list goes live', 'watchDot'),
      el('button', { type: 'button', on: { click: () => { picking = true; openTab(); } } }, 'Choose who…'),
      el('h4', {}, 'Checking'),
      choose('Check every', 'watchEvery', [[1, '1 minute'], [2, '2 minutes'], [5, '5 minutes']], () => schedule(1000)),
      el('p', { class: 'dim' }, 'It only checks while the tab or the watch list shows, and loads nothing until you press Watch. Seeing who you follow on Twitch needs one new Twitch sign-in from version 0.19.2.'));
  }

  tabBtn.addEventListener('click', openTab);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && wanted() && Date.now() - lastCheck > settings.watchEvery * 60000) check(); });
  MCH.watch = { open: openTab, settingsSection, draw, close: () => { tabOpen = out(); }, check };
  schedule(6000);
  const was = MCH.onSettings;
  MCH.onSettings = (...a) => { if (was) was(...a); if (dataDemo !== isDemo()) { sameMode(); schedule(500); } };
  draw();
})();
