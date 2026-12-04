(function () {
  'use strict';
  // Made-up chat for trying the dock without signing in. Never moderates anyone.
  const people = [
    ['1', 'NovaPixel', '#FF4D6D', []],
    ['2', 'quietlurker', '#0000FF', []],
    ['3', 'ModMaple', '#2ECC71', ['moderator']],
    ['4', 'VioletVIP', '', ['vip']],
    ['5', 'rude_dude_77', '#8A2BE2', []],
  ];
  const lines = [
    'hello from the demo',
    'that was a great play',
    'what game is next?',
    'lol',
    'this is a much longer message so you can see how a wrapped line looks in a narrow dock',
    'good evening everyone',
  ];
  MCH.DemoAccount = class {
    constructor(emit, platform) {
      const tiktok = platform === 'tiktok';
      Object.assign(this, { id: 'demo-' + (platform || 'twitch'), cfg: MCH.look.oneAccount({ id: 'demo-' + (platform || 'twitch'), platform: platform || 'twitch' }), platform: platform || 'twitch', emit, name: tiktok ? 'DemoTikTok' : 'DemoChannel', status: 'ok', note: 'Demo: made-up chat', viewers: tiktok ? 118 : 42, startedAt: new Date(Date.now() - 4380000).toISOString(), n: 0, demo: true });
      if (tiktok) this.readOnly = 'TikTok is read-only in this dock';
    }
    start() {
      if (this.readOnly) Object.assign(this, { profile: { followers: 12840, following: 310, likes: 256300, videos: 94 }, live: { start: Date.now() - 4380000, top: { name: 'NovaPixel', coins: 120 }, peak: 131, visits: 2210, likes: 5400, follows: 12, shares: 7, gifts: 9, coins: 240, subs: 1, comments: 86 } });
      this.emit('status', this);
      for (let i = 0; i < 12; i++) this.one();
      this.t = setInterval(() => this.one(), this.readOnly ? 2300 : 1500);
      const ev = (e) => this.emit('activity', { account: this, event: Object.assign({ userId: '1', login: e.who.toLowerCase() }, e) });
      const evs = this.readOnly ? [{ kind: 'follows', who: 'TikTokFan', text: 'followed you' }, { kind: 'gifts', who: 'NovaPixel', text: 'sent 5 x Rose (5 diamonds)' }, { kind: 'shares', who: 'quietlurker', text: 'shared your LIVE' }] : [{ kind: 'follows', who: 'quietlurker', text: 'followed you' }, { kind: 'subs', who: 'VioletVIP', text: 'resubscribed for 8 months', note: 'love the stream' }, { kind: 'gifts', who: 'NovaPixel', text: 'cheered 500 Bits', note: 'lets go', big: true }, { kind: 'raids', who: 'CozyPixel', text: 'raided you with 24 viewers', big: true }, { kind: 'points', who: 'ModMaple', text: 'redeemed Hydrate (300 points)' }];
      evs.forEach((e, i) => setTimeout(() => { if (this.t) ev(e); }, 300 + i * 120));
    }
    stop() { clearInterval(this.t); this.t = null; }
    one() {
      const p = people[this.n % people.length];
      const text = lines[(this.n * 7 + Math.floor(this.n / 3)) % lines.length];
      const parts = !this.readOnly && this.n % 6 === 2 ? [{ text: text + ' ' }, { emote: '25', text: 'Kappa' }] : [{ text }];
      this.emit('message', { account: this, id: this.platform + this.n++, at: new Date(), userId: p[0], login: p[1].toLowerCase(), name: p[1], color: this.readOnly ? '' : p[2], roles: p[3], parts });
    }
    profileUrl(login) { return (this.readOnly ? 'https://www.tiktok.com/@' : 'https://www.twitch.tv/') + encodeURIComponent(login); }
    async ban(userId, seconds) { this.emit('remove', { account: this, userId }); if (seconds !== 1) this.state(userId).banned = seconds || true; }
    async unban(userId) { if (userId) this.state(userId).banned = false; }
    state(id, roles) { this.people = this.people || {}; return this.people[id] || (this.people[id] = { mod: !!roles && roles.includes('moderator'), vip: !!roles && roles.includes('vip') }); }
    async viewer(id, roles) { const s = this.state(id, roles); return { created: '2019-05-01T00:00:00Z', avatar: '', mod: s.mod, vip: s.vip, banned: !!s.banned, banEnds: s.banned > 1 ? new Date(Date.now() + s.banned * 1000).toISOString() : '', followKnown: true, followed: '2025-03-01T00:00:00Z', sub: s.vip ? 'Tier 1' : '' }; }
    async rewards() { return this.shop || (this.shop = [{ id: '1', title: 'Hydrate', cost: 300, background_color: '#00C7AC', is_enabled: true, is_in_stock: true, mine: true }, { id: '2', title: 'Pick my loadout', cost: 5000, background_color: '#FF7A7A', is_enabled: false, mine: false }]); }
    async powerUps() { return [{ id: '3', title: 'Confetti', bits: 50, background_color: '#7B4FE0', is_enabled: true, is_in_stock: true }]; }
    async addReward(b) { (await this.rewards()).push(Object.assign({ id: 'r' + this.n++, mine: true, is_in_stock: true }, b)); }
    async setReward(id, b) { Object.assign((await this.rewards()).find((r) => r.id === id), b); }
    async dropReward(id) { this.shop = (await this.rewards()).filter((r) => r.id !== id); }
    async adSchedule() { return { next_ad_at: Math.floor(Date.now() / 1000) + 754, last_ad_at: Math.floor(Date.now() / 1000) - 1800, duration: 90, preroll_free_time: 1200, snooze_count: this.snoozes ?? 3, snooze_refresh_at: Math.floor(Date.now() / 1000) + 3600 }; }
    async snoozeAd() { this.snoozes = Math.max(0, (this.snoozes ?? 3) - 1); }
    async commercial(n) { this.ranAd = n; }
    async pin(id, seconds) { const x = MCH.app.history().find((h) => h.id === id && h.account === this); if (!x) throw new Error('That message is gone'); this.pin_ = { id, by: this.name, name: x.name, login: x.login, userId: x.userId, at: new Date().toISOString(), ends: seconds ? new Date(Date.now() + seconds * 1000).toISOString() : '', parts: x.parts }; }
    async setPinTime(id, seconds) { if (this.pin_ && this.pin_.id === id) this.pin_.ends = seconds ? new Date(Date.now() + seconds * 1000).toISOString() : ''; }
    async emotes() { return [['Your channel', []], ['Others you can use', []], ['Twitch', [['25', 'Kappa'], ['425618', 'LUL'], ['305954156', 'PogChamp'], ['41', 'Kreygasm'], ['354', '4Head'], ['245', 'ResidentSleeper'], ['1902', 'Keepo']].map(([id, name]) => ({ id, name }))]]; }
    async unpin() { this.pin_ = null; }
    async pinned() { return this.pin_ === undefined ? { id: 'demoPin', by: this.name, name: 'ModMaple', login: 'modmaple', userId: '3', at: new Date().toISOString(), ends: '', parts: [{ text: 'Welcome! Giveaway is at 9 PM, type !enter in chat.' }] } : this.pin_; }
    async block() {}
    async unblock() {}
    async whisper() {}
    // Moderator page: kept in memory only, so nothing reaches Twitch.
    can() { return true; }
    async chatSettings() { return Object.assign({}, this.chat); }
    async setChatSettings(patch) { this.chat = Object.assign({}, this.chat, patch); }
    async clearChat() { this.emit('remove', { account: this, all: true }); }
    async shield() { return !!this.shieldOn; }
    async setShield(on) { this.shieldOn = on; }
    async channelInfo() { return Object.assign({ title: 'Demo stream', game_name: 'Just Chatting', tags: ['English'] }, this.info); }
    async setChannelInfo(body) { this.info = Object.assign({}, this.info, body); }
    async findCategory(name) { return { id: '1', name }; }
    async findUser(login) { return { id: '99', display_name: login }; }
    // Made-up channels for trying Raid Random. Nothing reaches Twitch.
    raidApi(news) {
      const mk = (i, n) => ({ user_id: 'd' + i, user_login: n.toLowerCase(), user_name: n, viewer_count: 30 + i * 7, game_id: 'g', game_name: 'Just Chatting', language: 'en', type: 'live', title: ['cozy chats and coffee', 'late night games, come hang out', 'speedruns until I win', 'drawing your ideas live'][i], started_at: new Date(Date.now() - (40 + i * 35) * 60000).toISOString(), is_mature: i === 2 });
      const all = ['CozyPixel', 'LateNightLou', 'SpeedySam', 'ArtByAda'].map((n, i) => mk(i, n));
      let t = null;
      return {
        stream: async (id) => (id === 'me' ? { user_id: 'me', viewer_count: this.viewers || 0, game_id: 'g', game_name: 'Just Chatting', language: 'en' } : all.find((s) => s.user_id === id) || null),
        liveStreams: async () => ({ data: all, cursor: null }), topGames: async () => ({ data: [], cursor: null }),
        startRaid: async (to) => { const c = all.find((s) => s.user_id === to); t = setTimeout(() => news({ from_broadcaster_user_id: 'me', to_broadcaster_user_id: to, to_broadcaster_user_name: c.user_name }), 6000); },
        cancelRaid: async () => clearTimeout(t),
        followers: async (id) => [820, 2140, 15400, 460][Number(String(id).slice(1))] || null,
        user: async () => null,
        byLogins: async (logins) => all.filter((s) => logins.includes(s.user_login)),
      };
    }
    async searchCategories(q) { return ['Just Chatting', 'Grand Theft Auto V', 'Minecraft', 'Fortnite'].filter((n) => n.toLowerCase().includes(q.toLowerCase())).map((name, i) => ({ id: String(i + 1), name })); }
    async say(text, replyTo) { this.emit('message', { account: this, replyTo: replyTo ? this.lastSaid : null, id: this.platform + 'me' + this.n++, at: new Date(), userId: 'me', login: this.name.toLowerCase(), name: this.name, color: '', roles: ['broadcaster'], parts: [{ text }] }); }
    async raid() {}
    async cancelRaid() {}
    async clip() { return {}; }
    async marker() {}
    async announce() {}
    async shoutout() {}
    async commercial() {}
    async snoozeAd() {}
    async polls() { return this.poll ? [this.poll] : []; }
    async startPoll(title, choices) { this.poll = { id: '1', status: 'ACTIVE', title, choices: choices.map((t) => ({ title: t, votes: 3 })) }; }
    async endPoll() { this.poll = null; }
    async predictions() { return this.guess ? [this.guess] : []; }
    async startPrediction(title, outs) { this.guess = { id: '1', status: 'ACTIVE', title, outcomes: outs.map((t, i) => ({ id: 'o' + i, title: t })) }; }
    async endPrediction(id, status) { if (status === 'LOCKED') this.guess.status = status; else this.guess = null; }
    async automod() { return { overall_level: this.level || 0 }; }
    async setAutomod(level) { this.level = level; }
    async blockedTerms() { return this.terms || (this.terms = []); }
    async blockTerm(text) { this.terms.push({ id: 't' + this.n++, text }); }
    async unblockTerm(id) { this.terms = this.terms.filter((t) => t.id !== id); }
    async unbanRequests() { return this.asked ? [] : [{ id: '1', user_name: 'SorryViewer', text: 'sorry, can I come back?' }]; }
    async resolveUnban() { this.asked = true; }
    async warn() {}
    async suspicious() {}
    async addMod(id) { this.state(id).mod = true; }
    async removeMod(id) { this.state(id).mod = false; }
    async addVip(id) { this.state(id).vip = true; }
    async removeVip(id) { this.state(id).vip = false; }
    async goals() { return [{ type: 'follower', description: '', current_amount: 42, target_amount: 100 }]; }
    async deleteMessage(id) { this.emit('remove', { account: this, id }); }
  };
})();
