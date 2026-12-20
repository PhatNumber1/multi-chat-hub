(function () {
  'use strict';
  // Read-only chat from Kick, YouTube, TikTok, Facebook, Instagram and Rumble, plus plain
  // links for platforms whose chat cannot be read from inside OBS. Each class looks the same to the
  // dock as TwitchAccount: start, stop, status, note, name, viewers.

  // "https://kick.com/Name", "@Name" or "Name" -> "Name"
  function handle(text) {
    let t = String(text || '').trim();
    const m = /^(?:https?:\/\/)?(?:www\.|m\.)?[a-z0-9-]+\.[a-z.]+\/(.+)$/i.exec(t);
    if (m) t = m[1].split(/[?#]/)[0].replace(/^(?:s|c|user)\//i, '').split('/')[0];
    return t.replace(/^@/, '');
  }
  // What a YouTube box holds: a video, a channel ID or a handle.
  function youtubeTarget(text) {
    const t = String(text || '').trim();
    const v = /(?:[?&]v=|youtu\.be\/|\/live\/|\/video\/|\/shorts\/)([\w-]{11})/.exec(t);
    if (v) return { video: v[1] };
    const c = /(?:^|\/channel\/)(UC[\w-]{22})(?:$|[/?#])/.exec(t);
    if (c) return { channel: c[1] };
    const h = handle(t);
    return /^[^\s/]{2,60}$/.test(h) ? { handle: '@' + h } : null;
  }

  class Base {
    constructor(cfg, emit) {
      Object.assign(this, { id: cfg.id, platform: cfg.platform, name: cfg.channel, cfg, emit, status: 'reconnecting', note: 'Connecting', viewers: null, backoff: 2000, stopped: false, seen: new Set(), timers: new Map() });
    }
    setStatus(status, note) { if (this.stopped) return; this.status = status; this.note = note || ''; this.emit('status', this); }
    setViewers(n) { const v = Number.isFinite(n) ? n : null; if (v !== this.viewers && !this.stopped) { this.viewers = v; this.emit('status', this); } }
    later(name, ms, fn) { clearTimeout(this.timers.get(name)); if (!this.stopped) this.timers.set(name, setTimeout(fn, ms)); }
    nextDelay() { const d = this.backoff + Math.random() * 500; this.backoff = Math.min(this.backoff * 2, 120000); return d; }
    once(id) {
      if (this.seen.has(id)) return false;
      this.seen.add(id);
      if (this.seen.size > 3000) this.seen.delete(this.seen.values().next().value);
      return true;
    }
    closeSocket() { for (const t of ['alive', 'ping']) { clearTimeout(this.timers.get(t)); this.timers.delete(t); } const w = this.ws; this.ws = null; if (w) { w.onclose = w.onmessage = w.onerror = null; w.close(); } }
    stop() { this.stopped = true; for (const t of this.timers.values()) clearTimeout(t); this.closeSocket(); }
    activity(e) { if (e && !this.stopped) this.emit('activity', { account: this, event: e }); }
    message(m) { if (!this.stopped) this.emit('message', Object.assign({ account: this, roles: [], color: '', replyTo: null }, m)); }
  }

  /* ---------- Kick: the chat kick.com itself shows, no sign-in. Unofficial. ---------- */

  function kickParts(text) {
    const out = [];
    let at = 0;
    for (const m of text.matchAll(/\[emote:(\d+):([^\]]*)\]/g)) {
      if (m.index > at) out.push({ text: text.slice(at, m.index) });
      out.push({ img: 'https://files.kick.com/emotes/' + m[1] + '/fullsize', text: m[2] || 'emote' });
      at = m.index + m[0].length;
    }
    if (at < text.length) out.push({ text: text.slice(at) });
    return out;
  }
  // Kick sends its own badge pictures with each message.
  function kickBadges(id, subs) {
    const ok = (u) => (/^https:\/\/(files|ext\.cdn)\.kick\.com\//.test(u || '') ? u : ''), list = (x) => (Array.isArray(x) ? x : []);
    const plain = list(id.badges).map((b) => {
      const best = b.type === 'subscriber' && list(subs).filter((s) => s.months <= (b.count || 1)).sort((x, y) => y.months - x.months)[0];
      return { set: b.type, title: b.text || b.type, src: ok(best && best.badge_image && best.badge_image.src) };
    });
    const extra = list(id.badges_v2).filter((b) => b.selected !== false && ok(b.image_url) && !plain.some((p) => p.set === b.name)).map((b) => ({ set: String(b.name), title: String(b.name), src: b.image_url }));
    return plain.concat(extra);
  }
  function kickPin(d) {
    const m = d && (d.message || d.pinned_message), by = d && (d.pinned_by || d.pinnedBy) || {};
    if (!m || !m.id) return null;
    const x = kickMessage(m);
    return { id: x.id, by: String(by.username || ''), name: x.name, login: x.login, userId: x.userId, at: x.at, ends: String(d.finish_at || ''), parts: x.parts };
  }
  function kickMessage(d, subs) {
    const s = d.sender || {}, id = s.identity || {}, meta = d.metadata || {};
    const plain = (t) => kickParts(String(t || '')).map((p) => p.text).join('');
    return {
      id: d.id, at: d.created_at, userId: String(s.id), login: String(s.username || '').toLowerCase(), name: String(s.username || '?'), color: id.color || '',
      roles: (Array.isArray(id.badges) ? id.badges : []).map((b) => b.type), badges: kickBadges(id, subs), parts: kickParts(String(d.content || '')),
      replyTo: d.type === 'reply' && meta.original_sender ? { name: meta.original_sender.username, text: plain(meta.original_message && meta.original_message.content) } : null,
    };
  }
  class KickAccount extends Base {
    constructor(cfg, emit) { super(cfg, emit); this.readOnly = 'Kick is read-only in this dock'; }
    start() { this.emit('status', this); this.find(); }
    async find() {
      let j;
      try {
        const slug = this.cfg.channel.toLowerCase().replace(/_/g, '-');
        const r = await fetch('https://kick.com/api/v2/channels/' + encodeURIComponent(slug), { credentials: 'omit' });
        if (r.status === 404) { this.setStatus('error', 'Kick has no channel with this name'); return; }
        if (!r.ok) throw new Error();
        j = await r.json();
        if (!j.chatroom || !j.chatroom.id) throw new Error();
      } catch {
        if (this.stopped) return;
        this.setStatus('reconnecting', 'Cannot reach Kick, retrying');
        this.later('find', this.nextDelay(), () => this.find());
        return;
      }
      if (this.stopped) return;
      if (j.user && j.user.username) this.name = j.user.username;
      this.room = j.chatroom.id;
      this.channelId = j.id;
      this.subBadges = j.subscriber_badges;
      this.readPin();
      this.live(j);
      this.later('views', 45000, () => this.poll());
      this.open();
    }
    live(j) {
      const l = j.livestream && j.livestream.is_live ? j.livestream : null, cat = l && Array.isArray(l.categories) && l.categories[0];
      this.info = l ? { title: String(l.session_title || ''), category: cat ? String(cat.name || '') : '' } : null;
      if (Number.isFinite(Number(j.followers_count)) && j.followers_count !== null) this.followers = Number(j.followers_count);
      this.startedAt = l ? String(l.start_time || l.created_at || '').replace(' ', 'T').replace(/(\d)$/, '$1Z') : null;
      this.setViewers(j.livestream && j.livestream.is_live ? j.livestream.viewer_count : null);
    }
    async poll() {
      try {
        const r = await fetch('https://kick.com/api/v2/channels/' + encodeURIComponent(this.cfg.channel.toLowerCase().replace(/_/g, '-')), { credentials: 'omit' });
        if (r.ok) this.live(await r.json());
      } catch { /* keep the last count */ }
      this.later('views', 45000, () => this.poll());
    }
    badge(b) { return b.src ? { src: b.src, big: '', title: b.title } : null; }
    setPin(p) { if (!this.stopped) { this.emit('pin', { account: this, pin: p }); } }
    async readPin() {
      try {
        const r = await fetch('https://kick.com/api/v2/channels/' + encodeURIComponent(this.channelId) + '/messages', { credentials: 'omit' });
        const j = r.ok ? await r.json() : {}, d = j.data || j;
        if (!this.stopped) this.setPin(kickPin(d.pinned_message));
      } catch { /* the next pin still arrives by itself */ }
    }
    open() {
      if (this.stopped) return;
      this.closeSocket();
      const ws = this.ws = new WebSocket('wss://ws-us2.pusher.com/app/' + MCH.kickChatKey + '?protocol=7&client=js&version=8.4.0&flash=false');
      let quiet = 150000;
      const touch = () => this.later('alive', quiet, () => this.lost());
      touch();
      ws.onmessage = (e) => {
        if (ws !== this.ws) return;
        let m, d;
        try { m = JSON.parse(e.data); d = typeof m.data === 'string' && m.data ? JSON.parse(m.data) : m.data || {}; } catch { return; }
        touch();
        switch (m.event) {
          case 'pusher:connection_established':
            ws.send(JSON.stringify({ event: 'pusher:subscribe', data: { auth: '', channel: 'chatrooms.' + this.room + '.v2' } }));
            if (this.channelId) ws.send(JSON.stringify({ event: 'pusher:subscribe', data: { auth: '', channel: 'channel.' + this.channelId } }));
            this.later('ping', 60000, () => this.ping(ws));
            break;
          case 'pusher:ping': ws.send(JSON.stringify({ event: 'pusher:pong', data: {} })); break;
          case 'pusher_internal:subscription_succeeded': this.backoff = 2000; this.setStatus('ok', 'Connected, read-only'); break;
          case 'pusher:error':
            if (d.code === 4001) { // Kick replaces this key now and then
              this.closeSocket();
              this.setStatus('error', 'Kick changed how its chat connects. Update Multi Chat Hub');
              this.later('retry', 900000, () => this.open());
            }
            break;
          case 'App\\Events\\ChatMessageEvent': if (d.id && this.once(d.id)) this.message(kickMessage(d, this.subBadges)); break;
          case 'App\\Events\\PinnedMessageCreatedEvent': this.setPin(kickPin(d)); break;
          case 'App\\Events\\PinnedMessageDeletedEvent': this.setPin(null); break;
          case 'App\\Events\\MessageDeletedEvent': if (d.message) this.emit('remove', { account: this, id: d.message.id }); break;
          case 'App\\Events\\UserBannedEvent': if (d.user) this.emit('remove', { account: this, userId: String(d.user.id) }); break;
          case 'App\\Events\\ChatroomClearEvent': this.emit('remove', { account: this, all: true }); break;
          default: if (MCH.activityCore) this.activity(MCH.activityCore.fromKick(m.event, d));
        }
      };
      ws.onclose = () => { if (ws === this.ws) this.lost(); };
    }
    ping(ws) {
      if (ws !== this.ws || ws.readyState !== 1) return;
      ws.send(JSON.stringify({ event: 'pusher:ping', data: {} }));
      this.later('ping', 60000, () => this.ping(ws));
    }
    lost() {
      if (this.stopped) return;
      this.closeSocket();
      this.setStatus('reconnecting', 'Reconnecting');
      this.later('retry', this.nextDelay(), () => this.open());
    }
    profileUrl(login) { return 'https://kick.com/' + encodeURIComponent(login.replace(/_/g, '-')); }
  }

  /* ---------- YouTube: the official Data API with the streamer's own free key ---------- */

  const YT = 'https://www.googleapis.com/youtube/v3/';
  class YtError extends Error { constructor(status, reason, msg) { super(msg); this.status = status; this.reason = reason; } }
  // Hours of chat the free daily limit (10,000 units) allows at this pace.
  const youtubeHours = (seconds) => 10000 / (3600 / seconds * 5 + 60);
  function youtubeMessage(x) {
    const s = x.snippet || {}, a = x.authorDetails || {}, roles = [];
    if (a.isChatOwner) roles.push('broadcaster');
    if (a.isChatModerator) roles.push('moderator');
    const name = String(a.displayName || '?');
    return { id: x.id, at: s.publishedAt, userId: a.channelId, login: name.replace(/^@/, '').toLowerCase(), name: name.replace(/^@/, ''), avatar: String(a.profileImageUrl || ''), roles, parts: [{ text: String(s.displayMessage || '') }] };
  }
  class YouTubeAccount extends Base {
    constructor(cfg, emit, key) { super(cfg, emit); this.key = key; this.target = youtubeTarget(cfg.channel); this.readOnly = 'YouTube is read-only in this dock'; }
    async api(path, query) {
      const r = await fetch(YT + path + '?' + new URLSearchParams(query), { headers: { 'X-Goog-Api-Key': this.key }, credentials: 'omit' });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        const e = j.error || {}, first = (e.errors || [])[0] || {};
        throw new YtError(r.status, first.reason || '', e.message || 'YouTube error ' + r.status);
      }
      return j;
    }
    start() { this.emit('status', this); if (!this.target) this.setStatus('error', 'This is not a YouTube channel or video'); else this.find(); }
    // Says what went wrong and returns how long to wait, or null to stop trying.
    trouble(e) {
      if (this.stopped) return null;
      if (e instanceof YtError) {
        if (/quota|dailyLimit/i.test(e.reason)) { this.setStatus('error', 'YouTube’s free daily limit is used up. It resets at midnight Pacific time'); return 1800000; }
        if (/rateLimit/i.test(e.reason)) return 20000;
        if (e.status === 400 && /api key/i.test(e.message)) { this.setStatus('error', 'YouTube did not accept the key'); return null; }
        if (e.status === 403 && !/liveChat/.test(e.reason)) { this.setStatus('error', 'YouTube refused: ' + e.message); return 600000; }
      }
      this.setStatus('reconnecting', 'Cannot reach YouTube, retrying');
      return this.nextDelay();
    }
    async find() {
      try {
        let ids;
        if (this.target.video) ids = [this.target.video];
        else {
          if (!this.uploads) {
            const q = { part: 'snippet,contentDetails,statistics' };
            if (this.target.channel) q.id = this.target.channel; else q.forHandle = this.target.handle;
            const c = ((await this.api('channels', q)).items || [])[0];
            if (this.stopped) return;
            if (!c) { this.setStatus('error', 'YouTube has no channel with this name'); return; }
            this.uploads = c.contentDetails.relatedPlaylists.uploads;
            this.channelId = c.id;
            if (c.statistics && !c.statistics.hiddenSubscriberCount && c.statistics.subscriberCount != null) this.subscribers = Number(c.statistics.subscriberCount);
            this.name = c.snippet.title;
          }
          const p = await this.api('playlistItems', { part: 'contentDetails', playlistId: this.uploads, maxResults: 8 });
          ids = (p.items || []).map((x) => x.contentDetails.videoId);
        }
        const v = ids.length ? (await this.api('videos', { part: 'snippet,liveStreamingDetails,statistics', id: ids.join(',') })).items || [] : [];
        if (this.stopped) return;
        const open = v.filter((x) => x.liveStreamingDetails && x.liveStreamingDetails.activeLiveChatId && !x.liveStreamingDetails.actualEndTime);
        const now = open.find((x) => x.liveStreamingDetails.actualStartTime) || open[0];
        if (this.target.video && v[0]) this.name = v[0].snippet.channelTitle;
        this.backoff = 2000;
        if (!now) {
          this.setViewers(null);
          this.setStatus('ok', 'Not live. Checks every 2 minutes');
          this.later('find', 120000, () => this.find());
          return;
        }
        this.video = now.id;
        this.info = { title: String((now.snippet || {}).title || '') };
        this.chat = now.liveStreamingDetails.activeLiveChatId;
        this.page = null;
        this.count(now);
        this.setStatus('ok', 'Connected, read-only');
        this.later('views', 60000, () => this.poll());
        this.read();
      } catch (e) {
        const wait = this.trouble(e);
        if (wait != null) this.later('find', wait, () => this.find());
      }
    }
    count(v) {
      const d = v.liveStreamingDetails;
      this.startedAt = d.actualStartTime || null;
      if (v.statistics && v.statistics.likeCount != null) this.likes = Number(v.statistics.likeCount);
      this.setViewers(d.actualStartTime ? Number(d.concurrentViewers || 0) : null);
    }
    async poll() {
      try {
        const v = ((await this.api('videos', { part: 'liveStreamingDetails,statistics', id: this.video })).items || [])[0];
        if (v && v.liveStreamingDetails && !v.liveStreamingDetails.actualEndTime) this.count(v);
      } catch { /* keep the last count */ }
      this.later('views', 60000, () => this.poll());
    }
    ended() {
      clearTimeout(this.timers.get('views'));
      this.setViewers(null);
      this.setStatus('ok', 'Not live. Checks every 2 minutes');
      this.later('find', 120000, () => this.find());
    }
    async read() {
      try {
        const q = { part: 'id,snippet,authorDetails', liveChatId: this.chat, maxResults: 500 };
        if (this.page) q.pageToken = this.page;
        const j = await this.api('liveChat/messages', q);
        if (this.stopped) return;
        this.page = j.nextPageToken;
        for (const x of j.items || []) {
          const t = x.snippet && x.snippet.type;
          if (t === 'userBannedEvent') { const u = (x.snippet.userBannedDetails || {}).bannedUserDetails; if (u) this.emit('remove', { account: this, userId: u.channelId }); } else if (t === 'tombstone') this.emit('remove', { account: this, id: x.id });
          else if (x.snippet && x.snippet.displayMessage && this.once(x.id)) {
            const e = MCH.activityCore && MCH.activityCore.fromYouTube(x);
            if (e) this.activity(e);
            if (!e || t === 'superChatEvent') this.message(youtubeMessage(x));
          }
        }
        if (j.offlineAt) { this.ended(); return; }
        this.backoff = 2000;
        if (this.status !== 'ok') this.setStatus('ok', 'Connected, read-only');
        this.later('read', Math.max(j.pollingIntervalMillis || 0, this.cfg.every * 1000), () => this.read());
      } catch (e) {
        if (this.stopped) return;
        if (e instanceof YtError && /liveChatEnded|liveChatNotFound|liveChatDisabled|notFound/.test(e.reason)) { this.ended(); return; }
        const wait = this.trouble(e);
        if (wait != null) this.later('read', wait, () => this.read());
      }
    }
    profileUrl(login) { return 'https://www.youtube.com/@' + encodeURIComponent(login); }
  }

  /* ---------- TikTok: Euler Stream's free plan with the streamer's own key. Unofficial. ---------- */

  // Field names differ a little between their message versions, so both are read.
  function tiktokMessage(d) {
    const u = d.user || {}, who = d.userIdentity || {}, login = String(u.uniqueId || u.displayId || ''), roles = [];
    if (who.isAnchor) roles.push('broadcaster');
    if (who.isModeratorOfAnchor) roles.push('moderator');
    const c = d.common || d.event || {}, t = Number(c.createTime || 0);
    const pic = u.profilePictureUrl || (u.profilePicture && [].concat(u.profilePicture.urls || u.profilePicture.url || u.profilePicture.urlList || [])[0]) || '';
    return { id: String(c.msgId || ''), at: t > 1e12 ? t : Date.now(), userId: String(u.userId || u.id || login), login: login.toLowerCase(), name: String(u.nickname || login || '?'), avatar: String(pic || ''), roles, parts: [{ text: String(d.comment || d.content || '') }] };
  }
  const tiktokViewers = (d) => { const n = Number(d.viewerCount != null ? d.viewerCount : d.total); return Number.isFinite(n) ? n : null; };
  // Followers and likes of a TikTok profile, or null when the answer is not one.
  function tiktokProfile(j) {
    const s = j && j.user && j.user.stats, n = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null);
    return s ? { followers: n(s.follower_count), following: n(s.following_count), likes: n(s.like_count), videos: n(s.video_count) } : null;
  }
  const TT_SAVED = 'mch.tiktokStats', TT_LIVE = 'mch.tiktokLive', TT_EVERY = 1800000; // how often the profile is read
  class TikTokAccount extends Base {
    constructor(cfg, emit, key) { super(cfg, emit); this.key = key; this.readOnly = 'TikTok is read-only in this dock'; this.live = this.fresh(); this.profile = null; this.profileNote = ''; }
    start() {
      this.emit('status', this);
      try { const v = JSON.parse(localStorage.getItem(TT_SAVED) || '{}')[this.cfg.channel.toLowerCase()]; if (v && typeof v === 'object') this.profile = v; } catch { /* read again below */ }
      this.later('profile', 1500, () => this.readProfile());
      this.open();
    }
    // Counted from zero for each LIVE. TikTok itself sends the whole LIVE's likes, views and followers.
    fresh(room) { return { room: room || '', start: 0, peak: null, visits: null, likes: null, follows: 0, shares: 0, gifts: 0, coins: 0, subs: 0, comments: 0, top: null }; }
    // Every message names its LIVE. The same LIVE after a restart carries on from what was counted.
    inRoom(room) {
      room = /^\d{5,30}$/.test(String(room || '')) && String(room) !== '0' ? String(room) : '';
      if (!room || room === this.live.room) return;
      const had = this.live.room;
      let old = null;
      try { old = (JSON.parse(localStorage.getItem(TT_LIVE) || '{}') || {})[this.cfg.channel.toLowerCase()]; } catch { /* starts at zero */ }
      if (old && typeof old === 'object' && old.room === room) {
        const now = this.live;
        this.live = this.fresh(room);
        for (const k of ['start', 'peak', 'visits', 'likes']) this.live[k] = Number(now[k]) || (Number.isFinite(old[k]) ? old[k] : this.live[k]);
        for (const k of ['follows', 'shares', 'gifts', 'coins', 'subs', 'comments']) this.live[k] = (Number(old[k]) || 0) + now[k];
        this.live.peak = Math.max(Number(old.peak) || 0, now.peak || 0) || null;
        this.live.top = now.top || (old.top && typeof old.top.name === 'string' ? { name: old.top.name.slice(0, 60), coins: Number(old.top.coins) || 0 } : null);
      } else if (had) this.live = this.fresh(room);
      else this.live.room = room;
    }
    keepLive() {
      if (!this.live.room || this.keepTimer) return;
      this.keepTimer = true;
      this.later('keep', 3000, () => {
        this.keepTimer = false;
        try { const all = JSON.parse(localStorage.getItem(TT_LIVE) || '{}') || {}; all[this.cfg.channel.toLowerCase()] = this.live; localStorage.setItem(TT_LIVE, JSON.stringify(all)); } catch { /* not kept */ }
      });
    }
    // The first message describes the LIVE. Its layout differs between versions, so known names are looked for.
    roomInfo(d) {
      const r = d.roomInfo || d.room_info || d.data || d, st = (r && r.stats) || {}, o = (r && r.owner) || d.user || {};
      if (!r || typeof r !== 'object') return;
      if (typeof r.title === 'string') this.info = { title: r.title.slice(0, 200) };
      this.inRoom(r.id_str || r.roomId || r.room_id || r.id);
      const first = (...v) => { for (const x of v) if (Number(x) > 0) return Number(x); return null; }, L = this.live;
      const t = first(r.create_time, r.createTime, r.start_time, r.startTime);
      if (t) { const ms = t > 1e12 ? t : t * 1000; if (ms < Date.now() + 60000 && Date.now() - ms < 172800000) L.start = ms; }
      const views = first(st.total_user, st.totalUser, r.total_user, r.totalViewers), likes = first(r.like_count, r.likeCount, st.like_count, st.likeCount, r.totalLikes);
      L.visits = Math.max(L.visits || 0, views || 0) || null;
      L.likes = Math.max(L.likes || 0, likes || 0) || null;
      const f = first(o.follow_info && o.follow_info.follower_count, o.followInfo && o.followInfo.followerCount, o.followers);
      if (f) this.profile = Object.assign({}, this.profile, { followers: f });
      const v = first(r.user_count, r.userCount, r.currentViewers);
      if (v && this.viewers == null) { L.peak = Math.max(L.peak || 0, v); this.setViewers(v); }
    }
    async readProfile() {
      if (this.stopped) return;
      this.readAt = Date.now();
      let wait = TT_EVERY;
      try {
        const r = await fetch('https://tiktok.eulerstream.com/tiktok/users/' + encodeURIComponent(this.cfg.channel) + '/profile', { headers: { 'x-api-key': this.key }, credentials: 'omit' });
        const j = await r.json().catch(() => null), p = r.ok ? tiktokProfile(j) : null;
        if (this.stopped) return;
        if (p) {
          this.profile = Object.assign(p, { at: Date.now() });
          this.profileNote = '';
          try { const all = JSON.parse(localStorage.getItem(TT_SAVED) || '{}') || {}; all[this.cfg.channel.toLowerCase()] = this.profile; localStorage.setItem(TT_SAVED, JSON.stringify(all)); } catch { /* not kept */ }
        } else if (r.status === 429) { this.profileNote = 'The free plan’s limit is used up for now'; wait = 3600000; }
        else if (r.status === 401 || r.status === 403) this.profileNote = 'This Euler Stream key cannot read the profile' + (j && j.message ? ': ' + String(j.message).slice(0, 120) : '');
        else this.profileNote = r.status === 404 ? 'TikTok has no account with this name' : 'TikTok did not answer';
      } catch { if (this.stopped) return; this.profileNote = 'Could not reach Euler Stream'; wait = 300000; }
      this.later('profile', wait, () => this.readProfile());
    }
    count(type, d, e) {
      this.inRoom((d.common || d.event || {}).roomId);
      const L = this.live, n = (v) => (Number(v) > 0 ? Number(v) : null), up = (k, v) => { if (v) L[k] = Math.max(L[k] || 0, v); };
      if (!L.start) L.start = Date.now();
      if (type === 'WebcastRoomUserSeqMessage') {
        up('peak', tiktokViewers(d));
        up('visits', n(d.totalUser));
        const best = (d.ranksList || d.ranks || d.topViewers || []).filter((x) => x && x.user && n(x.coinCount)).sort((x, y) => y.coinCount - x.coinCount)[0];
        if (best) L.top = { name: String(best.user.nickname || best.user.uniqueId || best.user.displayId || '').slice(0, 60), coins: Number(best.coinCount) };
      } else if (type === 'WebcastLikeMessage') up('likes', n(d.totalLikeCount) || n(d.total));
      else if (type === 'WebcastChatMessage') L.comments++;
      if (e) {
        if (e.kind === 'follows') { L.follows++; const f = n(d.followCount); if (f && this.profile) this.profile.followers = f; } else if (e.kind === 'shares') L.shares++; else if (e.kind === 'subs') L.subs++; else if (e.kind === 'gifts') { L.gifts += e.gifts || 1; L.coins += e.coins || 0; }
      }
      this.keepLive();
    }
    open() {
      if (this.stopped) return;
      this.closeSocket();
      const ws = this.ws = new WebSocket('wss://ws.eulerstream.com?' + new URLSearchParams({ uniqueId: this.cfg.channel, apiKey: this.key, 'features.schemaVersion': 'v2' }));
      ws.onmessage = (e) => {
        if (ws !== this.ws) return;
        let j;
        try { j = JSON.parse(e.data); } catch { return; }
        this.backoff = 2000;
        // A LIVE sends something every few seconds, so a long silence means the line is dead.
        this.later('alive', 120000, () => { this.closeSocket(); this.closed(0); });
        if (this.status !== 'ok' || this.note !== 'Connected, read-only') this.setStatus('ok', 'Connected, read-only');
        for (const m of Array.isArray(j.messages) ? j.messages : [j]) {
          const d = m.data || {};
          if (m.type === 'WebcastChatMessage') { const x = tiktokMessage(d); if (x.parts[0].text && (!x.id || this.once(x.id))) { this.count(m.type, d); this.message(x); } } else if (m.type === 'WebcastRoomUserSeqMessage') { this.count(m.type, d); this.setViewers(tiktokViewers(d)); }
          else if (m.type === 'roomInfo') this.roomInfo(d); else if (MCH.activityCore) {
            if (m.type === 'WebcastLikeMessage') this.info = Object.assign({}, this.info, { likes: Number(d.totalLikeCount || d.total) || 0 });
            const e = MCH.activityCore.fromTikTok(m.type, d);
            if (!e || !e.id || this.once(m.type + e.id)) { this.count(m.type, d, e); this.activity(e); }
          }
        }
      };
      ws.onclose = (e) => { if (ws === this.ws) { this.closeSocket(); this.closed(e.code); } };
    }
    closed(code) {
      if (this.stopped) return;
      this.setViewers(null);
      const wait = (status, note, ms) => { this.setStatus(status, note); if (ms) this.later('retry', ms, () => this.open()); };
      // Each try counts toward the free daily limit, so waiting for a LIVE is slow on purpose.
      if (code === 4404 || code === 4005) this.live = this.fresh(); // that LIVE is over
      if (code === 4404 || code === 4005) wait('ok', 'Not live. Checks every 3 minutes', 180000);
      else if (code === 4401) wait('error', 'Euler Stream did not accept the key');
      else if (code === 4403) wait('error', 'This key is not allowed to read this account');
      else if (code === 4400) wait('error', 'TikTok has no account with this name');
      else if (code === 4429) wait('error', 'Too many connections for the free plan. Tries again in 10 minutes', 600000);
      else wait('reconnecting', 'Reconnecting', Math.max(10000, this.nextDelay()));
    }
    profileUrl(login) { return 'https://www.tiktok.com/@' + encodeURIComponent(login); }
  }

  /* ---------- Facebook and Instagram: Meta's Graph API with the streamer's own token ---------- */

  const GRAPH = 'https://graph.facebook.com/v21.0/';
  class MetaError extends Error { constructor(status, code, msg) { super(msg); this.status = status; this.code = code; } }
  async function graph(path, query, token) {
    const r = await fetch(GRAPH + path + '?' + new URLSearchParams(Object.assign({}, query, { access_token: token })), { credentials: 'omit' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) { const e = j.error || {}; throw new MetaError(r.status, Number(e.code) || 0, String(e.message || 'Meta error ' + r.status)); }
    return j;
  }
  const PAGE_FIELDS = 'id,name,username,access_token,instagram_business_account{id,username}';
  const pageOf = (p, token) => ({ id: String(p.id), name: String(p.name || ''), username: String(p.username || ''), token: String(p.access_token || token), ig: p.instagram_business_account ? { id: String(p.instagram_business_account.id), username: String(p.instagram_business_account.username || '') } : null });
  // The Pages a token can read, each with its own Page token. Works with a person's token or a Page's own token.
  const pageCache = new Map();
  async function metaPages(token) {
    const hit = pageCache.get(token);
    if (hit && Date.now() - hit.at < 600000) return hit.pages;
    let pages;
    try {
      const j = await graph('me/accounts', { fields: PAGE_FIELDS, limit: 100 }, token);
      pages = (j.data || []).map((p) => pageOf(p));
    } catch (e) {
      if (!(e instanceof MetaError) || e.code !== 100) throw e;
      pages = [pageOf(await graph('me', { fields: PAGE_FIELDS.replace('access_token,', '') }, token), token)]; // a Page's own token
    }
    pageCache.set(token, { at: Date.now(), pages });
    return pages;
  }
  const squash = (t) => String(t || '').toLowerCase().replace(/[\s._@-]/g, '');
  function findPage(pages, platform, channel) {
    const want = squash(channel);
    if (platform === 'instagram') return pages.find((p) => p.ig && squash(p.ig.username) === want) || null;
    return pages.find((p) => p.id === channel || squash(p.username) === want || squash(p.name) === want) || null;
  }
  function facebookMessage(x) {
    const f = x.from || {}, name = String(f.name || 'Facebook user');
    const pic = f.picture && f.picture.data && f.picture.data.url;
    return { id: 'fb' + x.id, at: x.created_time, userId: String(f.id || name), login: name.toLowerCase(), name, avatar: /^https:\/\//.test(pic || '') ? pic : '', roles: [], parts: [{ text: String(x.message || '') }] };
  }
  function instagramMessage(x) {
    const f = x.from || {}, name = String(x.username || f.username || 'instagram user');
    return { id: 'ig' + x.id, at: x.timestamp, userId: String(f.id || name), login: name.toLowerCase(), name, roles: [], parts: [{ text: String(x.text || '') }] };
  }

  class MetaAccount extends Base {
    // meta: { token, pages (saved Page tokens), keep(pages) }
    constructor(cfg, emit, meta) {
      super(cfg, emit);
      this.meta = meta;
      this.readOnly = INFO[cfg.platform].name + ' is read-only in this dock';
      if (cfg.platform === 'instagram') this.noViewers = true; // Instagram does not share how many are watching
    }
    start() { this.emit('status', this); this.find(); }
    trouble(e) {
      if (this.stopped) return null;
      if (e instanceof MetaError) {
        if (e.code === 190) { this.setStatus('error', 'Meta did not accept the token. Make a new one (Help has the steps)'); return null; }
        if ([4, 17, 32, 613, 80001, 80002].includes(e.code)) { this.setStatus('reconnecting', 'Meta asked the dock to slow down. Trying again in a minute'); return 60000; }
        if (e.code === 10 || e.code === 200 || (e.code >= 200 && e.code < 300)) { this.setStatus('error', 'The token is missing a permission. ' + e.message); return 600000; }
      }
      this.setStatus('reconnecting', 'Cannot reach ' + INFO[this.platform].name + ', retrying');
      return this.nextDelay();
    }
    async pages() {
      try {
        const p = await metaPages(this.meta.token);
        if (p.length && this.meta.keep) this.meta.keep(p);
        return p;
      } catch (e) {
        // A person's token runs out after 60 days, but the Page tokens made from it do not.
        if (e instanceof MetaError && e.code === 190 && this.meta.pages && this.meta.pages.length) return this.meta.pages;
        throw e;
      }
    }
    async find() {
      try {
        const page = findPage(await this.pages(), this.platform, this.cfg.channel);
        if (this.stopped) return;
        if (!page) {
          this.setStatus('error', this.platform === 'instagram' ? 'None of your Facebook Pages is linked to an Instagram professional account called ' + this.cfg.channel : 'The token cannot read a Facebook Page called ' + this.cfg.channel);
          this.later('find', 600000, () => this.find());
          return;
        }
        this.page = page;
        this.name = this.platform === 'instagram' ? page.ig.username : page.name;
        const live = this.platform === 'instagram'
          ? ((await graph(page.ig.id + '/live_media', { fields: 'id,timestamp', limit: 1 }, page.token)).data || [])[0]
          : ((await graph(page.id + '/live_videos', { broadcast_status: '["LIVE"]', fields: 'id,title,live_views,creation_time', limit: 1 }, page.token)).data || [])[0];
        if (this.stopped) return;
        this.backoff = 2000;
        if (!live) { this.ended(); return; }
        this.video = live.id;
        this.startedAt = live.creation_time || live.timestamp || null;
        if (live.title) this.info = { title: String(live.title) };
        if (!this.noViewers) this.setViewers(Number(live.live_views) || 0);
        this.first = true;
        this.setStatus('ok', 'Connected, read-only');
        if (!this.noViewers) this.later('views', 30000, () => this.poll());
        this.read();
      } catch (e) {
        const wait = this.trouble(e);
        if (wait != null) this.later('find', wait, () => this.find());
      }
    }
    async poll() {
      try {
        const v = await graph(this.video, { fields: 'live_views,status' }, this.page.token);
        if (this.stopped) return;
        if (v.status && v.status !== 'LIVE') { this.ended(); return; }
        this.setViewers(Number(v.live_views) || 0);
      } catch { /* keep the last count */ }
      this.later('views', 30000, () => this.poll());
    }
    ended() {
      clearTimeout(this.timers.get('views'));
      clearTimeout(this.timers.get('read'));
      this.video = null;
      this.setViewers(null);
      this.setStatus('ok', 'Not live. Checks every minute');
      this.later('find', 60000, () => this.find());
    }
    async read() {
      try {
        const ig = this.platform === 'instagram';
        const j = ig
          ? await graph(this.video + '/comments', { fields: 'id,text,username,timestamp,from{id,username}', limit: 50 }, this.page.token)
          : await graph(this.video + '/comments', { fields: 'id,message,created_time,from{id,name,picture}', order: 'reverse_chronological', filter: 'stream', live_filter: 'no_filter', limit: 50 }, this.page.token);
        if (this.stopped) return;
        const at = (x) => Date.parse(ig ? x.timestamp : x.created_time) || 0;
        let list = (j.data || []).slice().sort((a, b) => at(a) - at(b));
        if (this.first) { list = list.slice(-20); this.first = false; }
        for (const x of list) if (this.once(x.id)) this.message(ig ? instagramMessage(x) : facebookMessage(x));
        this.backoff = 2000;
        if (this.status !== 'ok') this.setStatus('ok', 'Connected, read-only');
        this.later('read', ig ? 5000 : 3000, () => this.read());
      } catch (e) {
        if (this.stopped) return;
        if (e instanceof MetaError && e.code === 100) { this.ended(); return; } // the live video is gone
        const wait = this.trouble(e);
        if (wait != null) this.later('read', wait, () => this.read());
      }
    }
    profileUrl(login) { return this.platform === 'instagram' ? 'https://www.instagram.com/' + encodeURIComponent(login) : 'https://www.facebook.com/' + encodeURIComponent(login); }
  }

  /* ---------- Rumble: the streamer's own Live Stream API link ---------- */
  // Rumble does not let a dock read it directly, so the small helper that setup
  // installs reads it and hands it over. Reading it directly is tried first.

  const RELAY = 'http://127.0.0.1:47823/rumble?key=';
  // The key from what was pasted: the whole link or just the key.
  function rumbleKey(text) {
    const t = String(text || '').trim(), m = /[?&]key=([\w-]{8,200})/.exec(t);
    const k = m ? m[1] : t;
    return /^[\w-]{8,200}$/.test(k) ? k : null;
  }
  const rumbleId = (kind, x) => kind + '|' + String(x.username || x.purchased_by || x.user || '') + '|' + String(x.created_on || x.followed_on || x.subscribed_on || '') + '|' + String(x.text || x.total_gifts || '');
  function rumbleMessage(x, rant) {
    const name = String(x.username || 'rumble user'), badges = Array.isArray(x.badges) ? x.badges.map(String) : [], roles = [];
    if (badges.includes('admin') || badges.includes('owner')) roles.push('broadcaster');
    if (badges.includes('moderator')) roles.push('moderator');
    return { id: rumbleId(rant ? 'r' : 'm', x), at: x.created_on, userId: name, login: name.toLowerCase(), name, roles, parts: [{ text: String(x.text || '') }] };
  }
  class RumbleAccount extends Base {
    constructor(cfg, emit, key) { super(cfg, emit); this.key = rumbleKey(key); this.readOnly = 'Rumble is read-only in this dock'; this.via = null; this.first = true; }
    start() { this.emit('status', this); if (!this.key) this.setStatus('error', 'That is not a Rumble Live Stream API link'); else this.read(); }
    async get() {
      const direct = 'https://rumble.com/-livestream-api/get-data?key=' + encodeURIComponent(this.key);
      const ways = this.via ? [this.via] : ['direct', 'helper'];
      let last;
      for (const w of ways) {
        try {
          const r = await fetch(w === 'direct' ? direct : RELAY + encodeURIComponent(this.key), { credentials: 'omit', cache: 'no-store' });
          if (r.status === 403 || r.status === 401) { const e = new Error('refused'); e.refused = true; throw e; }
          if (r.status === 429) { const e = new Error('slow'); e.slow = true; throw e; }
          if (!r.ok) throw new Error('Rumble error ' + r.status);
          const j = await r.json();
          this.via = w;
          return j;
        } catch (e) { last = e; if (e.refused || e.slow) throw e; }
      }
      this.via = null;
      last = new Error('blocked');
      last.blocked = true;
      throw last;
    }
    async read() {
      try {
        const j = await this.get();
        if (this.stopped) return;
        this.take(j);
        this.backoff = 2000;
        this.later('read', this.live ? 4000 : 15000, () => this.read());
      } catch (e) {
        if (this.stopped) return;
        if (e.refused) { this.setStatus('error', 'Rumble did not accept the link. Make a new one in Rumble’s Live Stream API page'); this.later('read', 600000, () => this.read()); return; }
        if (e.slow) { this.setStatus('reconnecting', 'Rumble asked the dock to slow down. Trying again in a minute'); this.later('read', 60000, () => this.read()); return; }
        if (e.blocked) { this.setStatus('error', 'Rumble needs the Multi Chat Hub helper. Run setup again (Update) to turn it back on'); this.later('read', 30000, () => this.read()); return; }
        this.setStatus('reconnecting', 'Cannot reach Rumble, retrying');
        this.later('read', this.nextDelay(), () => this.read());
      }
    }
    take(j) {
      if (j.username || j.channel_name) this.name = String(j.channel_name || j.username);
      const live = (Array.isArray(j.livestreams) ? j.livestreams : []).find((s) => s && s.is_live) || null;
      this.live = !!live;
      if (live) {
        if (!this.startedAt) this.startedAt = live.created_on || null;
        if (live.title) this.info = { title: String(live.title) };
        this.setViewers(Number(live.watching_now) || 0);
      } else { this.setViewers(null); this.startedAt = null; }
      const seed = this.first;
      this.first = false;
      const core = MCH.activityCore;
      const fresh = (kind, list) => (Array.isArray(list) ? list : []).filter((x) => x && this.once(rumbleId(kind, x)) && !seed);
      const ago = (list) => (Array.isArray(list) ? list : []).slice().sort((a, b) => (Date.parse(a.created_on || a.followed_on || a.subscribed_on) || 0) - (Date.parse(b.created_on || b.followed_on || b.subscribed_on) || 0));
      for (const x of fresh('f', ago((j.followers || {}).recent_followers))) this.activity(core && core.fromRumble('follow', x));
      for (const x of fresh('s', ago((j.subscribers || {}).recent_subscribers))) this.activity(core && core.fromRumble('sub', x));
      for (const x of fresh('g', ago((j.gifted_subs || {}).recent_gifted_subs))) this.activity(core && core.fromRumble('gifted', x));
      const chat = (live && live.chat) || {};
      // Rants also show up as chat lines, so a Rant marks its chat line as seen.
      for (const x of ago(chat.recent_rants)) {
        this.once(rumbleId('m', x));
        if (this.once(rumbleId('r', x)) && !seed) { this.activity(core && core.fromRumble('rant', x)); this.message(rumbleMessage(x, true)); }
      }
      let msgs = ago(chat.recent_messages).filter((x) => this.once(rumbleId('m', x)));
      if (seed) msgs = msgs.slice(-20);
      for (const x of msgs) this.message(rumbleMessage(x));
      const fine = this.via === 'helper' ? 'Connected through the helper, read-only' : 'Connected, read-only';
      this.setStatus('ok', live ? fine : 'Not live. Checks every 15 seconds');
    }
    profileUrl(login) { return 'https://rumble.com/user/' + encodeURIComponent(login); }
  }

  /* ---------- the list of platforms ---------- */

  // kind: signin, key, open (no sign-in needed) or link (opens the page, no chat).
  const INFO = {
    twitch: { kind: 'signin', name: 'Twitch', note: 'Chat, viewers and moderation' },
    youtube: { kind: 'key', name: 'YouTube', note: 'Chat and viewers, read-only. Needs your free key', ask: 'Channel @handle, channel ID or stream link', key: 'YouTube API key', get: 'https://console.cloud.google.com/apis/library/youtube.googleapis.com', how: 'Make a free key in Google Cloud with YouTube Data API v3 turned on.' },
    kick: { kind: 'open', name: 'Kick', note: 'Chat and viewers, read-only. No sign-in', ask: 'Kick channel name' },
    tiktok: { kind: 'key', name: 'TikTok', note: 'Chat and viewers, read-only. Needs your free key', ask: 'TikTok username', key: 'Euler Stream API key', get: 'https://www.eulerstream.com', how: 'Make a free key at Euler Stream. It is an unofficial service.' },
    facebook: { kind: 'key', keyAs: 'meta', name: 'Facebook', note: 'Comments and viewers from your Facebook Page, read-only. Needs your free Meta token', ask: 'Facebook Page name or link', key: 'Meta token', get: 'https://developers.facebook.com/tools/explorer/', how: 'Make a free Meta app, then copy a token from Graph API Explorer. Help has every step.' },
    instagram: { kind: 'key', keyAs: 'meta', name: 'Instagram', note: 'Live comments, read-only. Needs a professional account linked to a Facebook Page, and your free Meta token', ask: 'Instagram username', key: 'Meta token', get: 'https://developers.facebook.com/tools/explorer/', how: 'The same token as Facebook. Help has every step.' },
    rumble: { kind: 'key', name: 'Rumble', note: 'Chat, Rants, follows and subs, read-only. Needs your Rumble Live Stream API link', ask: 'Rumble channel name', key: 'Live Stream API link', get: 'https://rumble.com/account/livestream-api', how: 'On Rumble open Account, then Live Stream API, make a key and copy its link.' },
    x: { kind: 'link', name: 'X', note: 'Link only. X does not let apps read live chat', url: 'https://x.com/' },
    other: { kind: 'link', name: 'Other', note: 'Any page, such as a pop-out chat', url: '' },
  };
  function linkUrl(platform, text) {
    const t = String(text || '').trim();
    if (/^https:\/\/\S+$/i.test(t)) return t;
    const h = handle(t);
    return INFO[platform].url && /^[\w.-]{1,60}$/.test(h) ? INFO[platform].url + h : null;
  }
  // Checks what was typed. Returns the value to keep, or null.
  function clean(platform, text) {
    if (INFO[platform].kind === 'link') return linkUrl(platform, text);
    if (platform === 'youtube') { const t = youtubeTarget(text); return t && (t.video ? 'https://youtu.be/' + t.video : t.channel || t.handle); }
    const h = handle(text);
    if (platform === 'facebook') { const n = String(text || '').trim(); return /^https?:\/\//i.test(n) ? (/^[\w.-]{1,60}$/.test(h) ? h : null) : /^[^\s/][^/]{0,74}$/.test(n.replace(/^@/, '')) ? n.replace(/^@/, '') : null; }
    return (platform === 'kick' || platform === 'rumble' ? /^[\w-]{1,40}$/ : /^[\w.]{1,40}$/).test(h) ? h : null;
  }
  // Stands in for an account that cannot connect yet, or has no chat.
  class StillAccount {
    constructor(cfg, status, note) {
      Object.assign(this, { id: cfg.id, platform: cfg.platform, cfg, status, note, viewers: null, name: cfg.channel || INFO[cfg.platform].name });
      if (INFO[cfg.platform].kind === 'link') { this.link = cfg.channel; this.name = INFO[cfg.platform].name; }
    }
    start() {}
    stop() {}
  }

  MCH.platforms = { INFO, KickAccount, YouTubeAccount, TikTokAccount, MetaAccount, RumbleAccount, StillAccount, metaPages, findPage, facebookMessage, instagramMessage, rumbleKey, rumbleMessage, handle, youtubeTarget, kickMessage, kickPin, youtubeMessage, tiktokMessage, tiktokViewers, tiktokProfile, youtubeHours, linkUrl, clean };
})();
