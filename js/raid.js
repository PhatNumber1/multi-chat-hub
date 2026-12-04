(function () {
  'use strict';
  // Raid Random, built in. The raid button is a list of states:
  //   idle -> searching -> confirm -> starting -> countdown -> stopping -> stopped
  //   ask    = we are not sure, so the stream keeps running and you decide
  //   nobody = no one to raid: you decide whether the stream ends anyway
  //   error  = something went wrong before any raid began
  // A stream is stopped in exactly two cases: Twitch confirmed THIS raid, or you pressed the button.
  const MAX_PAGES = 50, ELSEWHERE_GAMES = 8, ELSEWHERE_PAGES = 6, CLOSEST = 10, NEAR = 150;
  const TIERS = [0.5, 1, 2]; // within 50%, 100%, 200% of your viewers
  const FRESH = 120000, REMEMBER = 500, FOLLOW_TRIES = 12;
  // Who to raid, from Settings. These defaults are how Raid Random always worked.
  const PREFS = { viewers: 'near', vMin: 0, vMax: 0, fMin: 0, fMax: 0, category: 'first', language: 'first', minLive: 0, mature: false, repeatDays: 0, pick: 'random', first: [], never: [] };
  const sizeOk = (s, p) => s.viewer_count >= p.vMin && (!p.vMax || s.viewer_count <= p.vMax);
  const goodSize = (s, v, p) => (p.viewers === 'range' ? sizeOk(s, p) : inside(s, range(v, TIERS[0])));
  const lowOf = (p) => (p.viewers === 'range' ? p.vMin : undefined);
  // Everything about a channel except its followers, which cost one request each and are checked last.
  function fits(s, mine, p, recent, now) {
    if (recent.has(s.user_id)) return false;
    if (p.never.includes(String(s.user_login || '').toLowerCase())) return false;
    if (p.mature && s.is_mature) return false;
    if (p.minLive && s.started_at && now - Date.parse(s.started_at) < p.minLive * 60000) return false;
    if (p.language === 'mine' && mine.language && s.language !== mine.language) return false;
    if (p.viewers === 'range' && !sizeOk(s, p)) return false;
    return true;
  }
  const followersOk = (n, p) => n == null || (n >= p.fMin && (!p.fMax || n <= p.fMax));
  // One of them: your language first, at random.
  function oneOf(some, rng) { const same = some.filter((s) => s.same), from = same.length ? same : some; return from[Math.floor(rng() * from.length)]; }

  function range(viewers, tier) {
    const base = Math.max(1, viewers);
    return [Math.max(0, Math.ceil(base * (1 - tier))), Math.floor(base * (1 + tier))];
  }
  const inside = (s, [low, high]) => s.viewer_count >= low && s.viewer_count <= high;
  const nearest = (list, v) => [...list].sort((a, b) => Math.abs(a.viewer_count - v) - Math.abs(b.viewer_count - v)).slice(0, NEAR);

  // Reads from the biggest channel down, until it is past the best size.
  async function collect(api, filter, viewers, pages = MAX_PAGES, least) {
    const low = least != null ? least : range(viewers, TIERS[0])[0], found = new Map();
    let after;
    for (let page = 0; page < pages; page++) {
      const { data, cursor } = await api.liveStreams(Object.assign({ after }, filter));
      for (const s of data) if (s.type === 'live') found.set(s.user_id, s);
      after = cursor;
      if (!after || !data.length || data[data.length - 1].viewer_count < low) break;
    }
    return [...found.values()];
  }
  // Same category. Your language first; others only if nobody fits 50%.
  async function findCandidates(api, mine, me, p = PREFS) {
    const v = mine.viewer_count, keep = (list) => list.filter((s) => s.user_id !== me), low = lowOf(p);
    if (p.language === 'any') return keep(await collect(api, { gameId: mine.game_id }, v, MAX_PAGES, low));
    const same = mine.language ? keep(await collect(api, { gameId: mine.game_id, language: mine.language }, v, MAX_PAGES, low)).map((s) => Object.assign({}, s, { same: true })) : [];
    if (p.language === 'mine' && mine.language) return same;
    if (same.some((s) => goodSize(s, v, p))) return same;
    const known = new Set(same.map((s) => s.user_id));
    return [...same, ...keep(await collect(api, { gameId: mine.game_id }, v, MAX_PAGES, low)).filter((s) => !known.has(s.user_id))];
  }
  function forStage(list, viewers, stage) {
    const [, most] = range(viewers, TIERS[2]);
    return nearest(stage === 1 ? list.filter((s) => s.viewer_count <= most) : list, viewers);
  }
  // The last resort: a few random other categories.
  async function findElsewhere(api, mine, me, rng, p = PREFS) {
    const games = [];
    let after;
    for (let page = 0; page < 3; page++) {
      const { data, cursor } = await api.topGames({ after });
      games.push(...data.filter((g) => g.id !== mine.game_id));
      after = cursor;
      if (!after) break;
    }
    for (let k = games.length - 1; k > 0; k--) { const r = Math.floor(rng() * (k + 1)); [games[k], games[r]] = [games[r], games[k]]; }
    const found = [];
    for (const g of games.slice(0, ELSEWHERE_GAMES)) {
      const filter = Object.assign({ gameId: g.id }, mine.language && p.language !== 'any' ? { language: mine.language } : {});
      found.push(...(await collect(api, filter, mine.viewer_count, ELSEWHERE_PAGES, lowOf(p))).filter((s) => s.user_id !== me));
      if (found.some((s) => goodSize(s, mine.viewer_count, p))) break;
    }
    return found;
  }
  function choose(list, viewers, rng, stage = 1, tiers = TIERS.length) {
    const one = (some) => oneOf(some, rng);
    if (stage === 2) return list.length ? one(nearest(list, viewers).slice(0, CLOSEST)) : null;
    for (const tier of stage === 1 ? TIERS.slice(0, tiers) : TIERS) {
      const fits = list.filter((s) => inside(s, range(viewers, tier)));
      if (fits.length) return one(fits);
    }
    return stage === 3 && list.length ? one(list) : null;
  }

  class UserError extends Error { constructor(m) { super(m); this.userError = true; } }

  class Raid {
    // obs: { isStreaming(), stop() }. me: your Twitch user ID. lineReady: hearing raid news from Twitch.
    // prefs: what Settings says, read fresh for every search. before / endAfter: seconds.
    constructor({ api, me, obs, lineReady, history, save, changed = () => {}, now = Date.now, rng = Math.random, countdownMs = 90000, giveUpMs = 180000, graceMs = 5000, pauseMs = 3000, prefs = () => ({}) }) {
      Object.assign(this, { api, me, obs, lineReady, history, save, changed, now, rng, countdownMs, giveUpMs, graceMs, pauseMs, prefs, step: 0, skipped: new Set(), candidates: null });
      this.set('idle');
    }
    set(state, extra = {}) { this.state = state; this.info = extra; this.step++; this.changed(); return this.step; }
    get busy() { return ['waiting', 'starting', 'countdown', 'stopping', 'ask'].includes(this.state); }
    get p() { const p = Object.assign({}, PREFS, this.prefs()); p.first = [].concat(p.first || []); p.never = [].concat(p.never || []); return p; }
    // Who was raided lately: only the last one, or everyone in the last few days.
    recent(p) {
      const h = this.history().filter((r) => ['started', 'confirmed'].includes(r.result));
      if (!p.repeatDays) { const last = h.pop(); return new Set(last ? [last.id] : []); }
      const since = this.now() - p.repeatDays * 86400000;
      return new Set(h.filter((r) => r.at >= since).map((r) => r.id));
    }
    async extra(fn) { try { return await fn(); } catch { return null; } }
    // Takes suggestions from the list until one has the followers you asked for, then adds its picture.
    async settle(list, p, step, chooser) {
      let left = list;
      for (let k = 0; k < FOLLOW_TRIES; k++) {
        const t = chooser(left);
        if (!t) return null;
        const followers = this.api.followers ? await this.extra(() => this.api.followers(t.user_id)) : null;
        if (step !== this.step) return null;
        if (!followersOk(followers, p)) { left = left.filter((s) => s.user_id !== t.user_id); continue; }
        const user = this.api.user ? await this.extra(() => this.api.user(t.user_id)) : null;
        return Object.assign({}, t, { followers, picture: (user && user.profile_image_url) || '' });
      }
      return null;
    }
    secondsLeft() { return this.info.endsAt ? Math.max(0, Math.ceil((this.info.endsAt - this.now()) / 1000)) : null; }
    need(...states) { if (!states.includes(this.state)) throw new UserError('That is not possible right now.'); }

    async ready() {
      if (!this.lineReady()) throw new UserError('Still connecting to Twitch. Try again in a moment.');
      const mine = await this.api.stream(this.me);
      if (!mine) throw new UserError('You are not live on Twitch.');
      if (!mine.game_id) throw new UserError('Set a category on Twitch first, so we can find similar channels.');
      if (!await this.obs.isStreaming()) throw new UserError('OBS is not streaming, so there is nothing to end.');
      return mine;
    }
    // Raid history: who, when, how it ended, and their numbers then.
    remember(target, result, more) {
      const h = this.history().filter((r) => !(r.id === target.user_id && r.result === 'started'));
      h.push(Object.assign({ id: target.user_id, login: target.user_login, name: target.user_name, at: this.now(), result, viewers: target.viewer_count, game: target.game_name || '', picture: target.picture || '' }, more || {}));
      this.save(h.slice(-REMEMBER));
    }
    async find(note) {
      this.need('idle', 'confirm', 'nobody', 'error', 'stopped');
      if (this.state === 'confirm') this.skipped.add(this.info.target.user_id);
      else { this.skipped.clear(); this.candidates = null; }
      const step = this.set('searching', { message: 'Looking for a channel...' });
      let passed = false;
      try {
        const mine = await this.ready();
        passed = true;
        if (step !== this.step) return;
        const p = this.p, v = mine.viewer_count, recent = this.recent(p), now = this.now();
        const ok = (x) => !this.skipped.has(x.user_id) && x.user_id !== this.me && fits(x, mine, p, recent, now);
        const rng = p.pick === 'closest' ? () => 0 : this.rng;
        const order = (list) => (p.pick === 'closest' ? [...list].sort((a, b) => Math.abs(a.viewer_count - v) - Math.abs(b.viewer_count - v)) : list);
        // Your Try these first list comes before everyone else.
        if (p.first.length && this.api.byLogins) {
          this.info = { message: 'Checking your Try these first list...' };
          this.changed();
          const fav = (await this.extra(() => this.api.byLogins(p.first)) || []).filter((x) => x.type === 'live' && ok(x));
          if (step !== this.step) return;
          const target = await this.settle(fav, p, step, (l) => (l.length ? oneOf(order(l), rng) : null));
          if (step !== this.step) return;
          if (target) { this.set('confirm', { target, note: [note, 'From your Try these first list.'].filter(Boolean).join(' ') }); return; }
        }
        const steps = this.searchSteps(mine, p);
        for (const [i, s] of steps.entries()) {
          this.info = { message: s.text, part: i + 1, parts: steps.length };
          this.changed();
          const list = (await this.streamsFor(s.stage, mine, p)).filter(ok);
          if (step !== this.step) return;
          const chooser = p.viewers === 'range' ? (l) => (l.length ? oneOf(order(l), rng) : null) : (l) => choose(order(l), v, rng, s.stage, s.tiers);
          const target = await this.settle(list, p, step, chooser);
          if (step !== this.step) return;
          if (target) { this.set('confirm', { target, note: [note, s.wider].filter(Boolean).join(' ') }); return; }
          if (i === steps.length - 1) break;
          this.info = { message: s.none, note: steps[i].next, part: i + 1, parts: steps.length, endsAt: this.now() + this.pauseMs };
          this.changed();
          await new Promise((done) => setTimeout(done, this.pauseMs)); // time to read it, and to press Cancel
          if (step !== this.step) return;
        }
        throw new UserError((this.skipped.size ? 'Nobody else fits right now.' : 'No live channel was found.') + ' Nobody was raided.');
      } catch (e) {
        if (step !== this.step) return;
        if (passed) this.set('nobody', { message: e.userError ? e.message : 'Twitch could not be searched: ' + e.message + '. Nobody was raided.' });
        else this.set('error', { message: e.message });
      }
    }
    searchSteps(mine, p = this.p) {
      const game = p.category === 'any' ? 'every category' : mine.game_name || 'your category', r = TIERS.map((t) => range(mine.viewer_count, t));
      if (p.viewers === 'range') {
        const size = p.vMax ? p.vMin + ' to ' + p.vMax + ' viewers' : p.vMin + ' or more viewers';
        const first = { stage: 1, text: 'Searching ' + game + ' for ' + size + '...', none: 'Nobody with ' + size + ' in ' + game + '.', next: 'Widening to other categories' };
        return p.category === 'first' ? [first, { stage: 3, text: 'Searching other categories for ' + size + '...', wider: 'Nobody found in your category. This is a different one.' }] : [first];
      }
      const steps = TIERS.map((t, i) => ({ stage: 1, tiers: i + 1, text: 'Searching ' + game + ' for ' + r[i][0] + ' to ' + r[i][1] + ' viewers...', none: 'Nobody with ' + r[i][0] + ' to ' + r[i][1] + ' viewers in ' + game + '.', next: r[i + 1] ? 'Widening to ' + r[i + 1][0] + ' to ' + r[i + 1][1] + ' viewers' : 'Widening to any size' }));
      const any = { stage: 2, text: 'Searching ' + game + ', any size...', none: 'Nobody to raid in ' + game + '.', next: 'Widening to other categories', wider: 'Nobody your size' + (p.category === 'any' ? '' : ' in your category') + '. This is one of the closest.' };
      return p.category === 'first' ? [...steps, any, { stage: 3, text: 'Searching other categories...', wider: 'Nobody found in your category. This is a different one.' }] : [...steps, any];
    }
    async streamsFor(stage, mine, p = this.p) {
      const key = JSON.stringify([mine.game_id, p.language, p.viewers, p.vMin]);
      const c = this.candidates && this.candidates.key === key && this.now() - this.candidates.at < FRESH ? this.candidates : (this.candidates = { key, at: this.now(), near: null, far: null });
      const far = async () => { if (!c.far) c.far = await findElsewhere(this.api, mine, this.me, this.rng, p); return c.far; };
      const sized = (list, st) => (p.viewers === 'range' ? list : forStage(list, mine.viewer_count, st));
      if (stage === 3) return sized(await far(), 3);
      if (!c.near) c.near = await findCandidates(this.api, mine, this.me, p);
      if (p.category !== 'any') return sized(c.near, stage);
      const known = new Set(c.near.map((s) => s.user_id));
      return sized([...c.near, ...(await far()).filter((s) => !known.has(s.user_id))], stage);
    }
    async endAnyway() { this.need('nobody'); await this.stop(null); }
    // targetId must be the channel you were actually shown.
    async go(targetId) {
      this.need('confirm');
      const { target } = this.info;
      if (target.user_id !== targetId) throw new UserError('The suggestion changed. Please check the name again.');
      const wait = (Number(this.prefs().before) || 0) * 1000;
      if (wait > 0) { // time to say goodbye first
        const step = this.set('waiting', { target, endsAt: this.now() + wait });
        this.later(wait, step, () => { this.launch(target).catch(() => {}); });
        return;
      }
      await this.launch(target);
    }
    async startNow() { this.need('waiting'); clearTimeout(this.timer); await this.launch(this.info.target); }
    async launch(target) {
      const step = this.set('starting', { target });
      this.cancelling = false;
      let sent = false;
      try {
        await this.ready();
        if (!await this.api.stream(target.user_id)) { await this.another(step, target, target.user_name + ' just went offline.'); return; }
        if (step !== this.step) return;
        if (!this.lineReady()) throw new UserError('The connection to Twitch dropped. Please try again.');
        sent = true;
        this.watchFrom = this.now();
        await this.api.startRaid(target.user_id);
      } catch (e) {
        if (step !== this.step) return;
        if (sent && e.status === 400) { this.remember(target, 'refused'); await this.another(step, target, target.user_name + ' is not accepting this raid.'); return; }
        if (sent && e.status === 409) { this.set('error', { message: 'A raid is already running on Twitch. Finish or cancel it there first.' }); return; }
        if (sent && e.status === 429) { this.set('error', { message: 'Twitch allows 10 raid tries per 10 minutes. Please wait a little.' }); return; }
        if (sent && !e.signedOut && (!e.status || e.status >= 500)) { // no clear answer: watch as if it had begun
          this.remember(target, 'started');
          this.startCountdown(target, 'Twitch did not answer clearly. Check Twitch to see if the raid is running.');
          return;
        }
        this.set(sent ? 'error' : 'nobody', { message: e.message });
        return;
      }
      this.remember(target, 'started');
      if (step !== this.step) return; // the confirmation was faster than the reply
      this.startCountdown(target);
    }
    startCountdown(target, note) {
      const step = this.set('countdown', { target, note, endsAt: this.watchFrom + this.countdownMs });
      this.later(this.watchFrom + this.giveUpMs - this.now(), step, () => this.set('ask', { target, message: 'Twitch has not confirmed the raid, so your stream is still running. Check Twitch, then choose.' }));
    }
    later(ms, step, work) { clearTimeout(this.timer); this.timer = setTimeout(() => { if (step === this.step) work(); }, Math.max(0, ms)); }
    async another(step, target, note) {
      if (step !== this.step) return;
      this.set('confirm', { target });
      await this.find(note); // never raids by itself: you confirm the new name
    }
    async cancel() {
      this.need('searching', 'confirm', 'nobody', 'error', 'stopped', 'countdown', 'waiting');
      if (this.state !== 'countdown') { clearTimeout(this.timer); this.set('idle'); return; }
      const step = this.step, { target } = this.info;
      this.cancelling = true;
      try {
        await this.api.cancelRaid();
        if (step === this.step) { clearTimeout(this.timer); this.remember(target, 'cancelled'); this.set('idle'); }
      } catch (e) {
        if (step !== this.step) return;
        clearTimeout(this.timer);
        this.set('ask', { target, message: e.status === 404 ? 'Twitch says no raid is waiting. It may have gone through already. Your stream is still running.' : 'Could not cancel the raid. Cancel it on Twitch. Your stream will not be stopped.' });
      }
    }
    async stopNow() { this.need('ask'); await this.stop(this.info.target); }
    keepStreaming() {
      this.need('ask', 'stopping');
      if (this.info.sent) throw new UserError('OBS is already stopping.');
      clearTimeout(this.timer);
      this.set('idle');
    }
    // Twitch says a raid went out from someone.
    onRaid(e) {
      if (!['starting', 'countdown'].includes(this.state) || e.from_broadcaster_user_id !== this.me) return;
      const { target } = this.info;
      clearTimeout(this.timer);
      if (e.to_broadcaster_user_id !== target.user_id) { this.set('ask', { target, message: 'You raided ' + e.to_broadcaster_user_name + ' instead. Your stream is still running.' }); return; }
      this.remember(target, 'confirmed', Number.isFinite(e.viewers) ? { sent: e.viewers } : {});
      if (this.cancelling) { this.set('ask', { target, message: 'The raid went through before it could be cancelled. Your stream is still running.' }); return; }
      const pr = this.prefs(), grace = pr.endAfter != null ? Number(pr.endAfter) * 1000 : this.graceMs;
      if (!grace) { this.stop(target); return; }
      const step = this.set('stopping', { target, endsAt: this.now() + grace }); // a few seconds to change your mind
      this.later(grace, step, () => this.stop(target));
    }
    async stop(target) {
      const step = this.set('stopping', { target, sent: true });
      try {
        await this.obs.stop();
        if (step === this.step) this.set('stopped', { target });
      } catch (e) {
        if (step === this.step) this.set('ask', { target, message: 'OBS did not stop: ' + e.message + ' Please stop the stream in OBS, or try again.' });
      }
    }
  }
  MCH.raidCore = { Raid, UserError, range, choose, findCandidates, findElsewhere, forStage, fits, TIERS, PREFS };
  if (typeof document === 'undefined') return;

  /* ---------- connecting it to Twitch and OBS ---------- */

  const { el, settings } = MCH;
  const { accounts, toast, label, section, applyLook } = MCH.app;
  const box = document.getElementById('raid'), strip = document.getElementById('today');
  const HIST = 'mch.raids';
  const history = () => { try { const h = JSON.parse(localStorage.getItem(HIST) || '[]'); return Array.isArray(h) ? h : []; } catch { return []; } };
  const save = (h) => { try { localStorage.setItem(HIST, JSON.stringify(h)); } catch { /* storage unavailable */ } };
  const twitch = () => accounts.filter((a) => a.platform === 'twitch' && (a.user || a.demo) && !a.stopped);
  let demoHist = null; // demo raids are kept in memory only
  const demoHistory = () => demoHist || (demoHist = [
    { id: 'd1', login: 'latenightlou', name: 'LateNightLou', at: Date.now() - 2 * 86400000, result: 'confirmed', viewers: 61, game: 'Just Chatting', sent: 47 },
    { id: 'd0', login: 'cozypixel', name: 'CozyPixel', at: Date.now() - 2 * 86400000 - 180000, result: 'cancelled', viewers: 30, game: 'Just Chatting' },
    { id: 'd2', login: 'speedysam', name: 'SpeedySam', at: Date.now() - 4 * 86400000, result: 'refused', viewers: 44, game: 'Celeste' },
    { id: 'd3', login: 'artbyada', name: 'ArtByAda', at: Date.now() - 4 * 86400000 - 1700000, result: 'confirmed', viewers: 51, game: 'Art', sent: 44 }].reverse());
  const histOf = (a) => (a && a.demo ? demoHistory : history), keepOf = (a) => (a && a.demo ? (h) => { demoHist = h; } : save);

  function realApi(a) {
    const drop = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== ''));
    const call = async (fn) => { try { return await fn(); } catch (e) { if (e instanceof MCH.twitch.AuthError) e.signedOut = true; throw e; } };
    return {
      stream: (id) => call(async () => (await a.api('GET', '/streams', { user_id: id })).data[0] || null),
      liveStreams: (f) => call(async () => { const r = await a.api('GET', '/streams', drop({ first: 100, type: 'live', game_id: f.gameId, language: f.language, after: f.after })); return { data: r.data, cursor: r.pagination && r.pagination.cursor }; }),
      topGames: (f) => call(async () => { const r = await a.api('GET', '/games/top', drop({ first: 100, after: f.after })); return { data: r.data, cursor: r.pagination && r.pagination.cursor }; }),
      startRaid: (to) => call(() => a.raid(to)),
      cancelRaid: () => call(() => a.cancelRaid()),
      // Twitch gives anyone the follower total of a channel.
      followers: (id) => call(async () => { const r = await a.api('GET', '/channels/followers', { broadcaster_id: id, first: 1 }); return Number.isFinite(r.total) ? r.total : null; }),
      user: (id) => call(async () => (await a.api('GET', '/users', { id })).data[0] || null),
      byLogins: (logins) => call(async () => (await a.api('GET', '/streams?type=live&first=100&' + logins.slice(0, 100).map((l) => 'user_login=' + encodeURIComponent(l)).join('&'))).data || []),
    };
  }
  let flow = null, flowAccount = null;
  function make(a) {
    flowAccount = a;
    flow = new Raid({
      api: a.demo ? a.raidApi((e) => { if (flow) flow.onRaid(e); }) : realApi(a), me: a.demo ? 'me' : a.user.id, lineReady: () => a.demo || a.raidReady === true,
      obs: { isStreaming: async () => MCH.live.streamingNow(settings.raidEnd), stop: () => MCH.live.endFor(settings.raidEnd) },
      history: histOf(a), save: keepOf(a), changed: () => draw(),
      prefs: () => Object.assign({}, settings.raidPrefs, { first: settings.raidFirst, never: settings.raidNever }),
    });
  }
  async function act(fn) { try { await fn(); } catch (e) { toast(e.message); } draw(); }
  function begin(a) { make(a); act(() => flow.find()); }

  let drawn = '';
  function draw() {
    if (!MCH.live) return;
    const tw = twitch(), hidden = box.dataset.off === '1' || (!tw.length && !(flow && flow.busy));
    box.hidden = hidden && !(flow && flow.busy); // a running raid is never hidden
    const live = tw.filter((a) => a.viewers != null);
    const st = flow ? flow.state : 'idle', i = flow ? flow.info : {};
    const key = JSON.stringify([st, i.target && i.target.user_id, i.message, i.note, i.part, !!i.endsAt, i.sent, live.map((a) => a.id), tw.map((a) => a.id), settings.raidEnd, settings.raidPrefs.wait, choosing]);
    if (key !== drawn) { drawn = key; build(st, i, tw, live); MCH.app.status(); }
    // Waiting, it is a small button beside the chat picker. Once it has something to say it gets its own space.
    const bar = document.getElementById('send'), slot = document.getElementById('raidSlot'), small = !!slot && !bar.hidden && st === 'idle' && !choosing && !i.note;
    if (slot && (box.parentNode === slot) !== small) { if (small) slot.append(box); else bar.after(box); MCH.app.status(); }
    const n = document.getElementById('raidSec');
    if (n && flow && flow.secondsLeft() != null) n.textContent = flow.secondsLeft();
  }
  let choosing = false;
  // Their Twitch page, in your browser, so you can look before you raid.
  const pageOf = (t) => 'https://www.twitch.tv/' + encodeURIComponent(t.user_login || t.user_name || '');
  const openOut = (href) => (e) => { e.preventDefault(); e.stopPropagation(); window.open(href, '_blank', 'noopener'); };
  const PIC = /^https:\/\/static-cdn\.jtvnw\.net\/[^\s"<>\\]+$/;
  function who(t, big) {
    const href = pageOf(t), letter = () => el('span', { class: 'raidPic letter', 'aria-hidden': 'true' }, String(t.user_name || '?').charAt(0).toUpperCase());
    const pic = PIC.test(t.picture || '') ? el('img', { class: 'raidPic', alt: '', src: t.picture, on: { error: (e) => e.target.replaceWith(letter()) } }) : letter();
    return el('div', { class: 'raidWho' + (big ? ' big' : '') },
      el('a', { href, class: 'raidPicLink', title: 'Open ' + t.user_name + '’s Twitch page', tabIndex: -1, on: { click: openOut(href) } }, pic),
      el('div', { class: 'raidWhoText' },
        el('a', { href, class: 'raidName', title: 'Open ' + t.user_name + '’s Twitch page', on: { click: openOut(href) } }, t.user_name, MCH.icon('link')),
        big ? el('div', { class: 'dim raidLogin' }, 'twitch.tv/' + (t.user_login || '')) : null));
  }
  const language = (c) => { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(c); } catch { return c; } };
  function facts(t) {
    const rows = [['Viewers', Number(t.viewer_count || 0).toLocaleString()], t.followers != null ? ['Followers', t.followers.toLocaleString()] : null,
      ['Category', t.game_name || 'No category'], t.language && t.language !== 'other' ? ['Language', language(t.language)] : null,
      t.started_at && Date.parse(t.started_at) ? ['Live for', clock(Date.now() - Date.parse(t.started_at))] : null].filter(Boolean);
    return el('div', { class: 'raidFacts' }, ...rows.flatMap(([k, v]) => [el('span', {}, k), el('b', {}, v)]));
  }
  // Twitch's own Raid Now button is at the top of your chat while a raid waits.
  function raidNow() {
    const me = flowAccount && (flowAccount.user ? flowAccount.user.login : flowAccount.name);
    if (!me) return null;
    const href = 'https://www.twitch.tv/popout/' + encodeURIComponent(String(me).toLowerCase()) + '/chat';
    return [el('button', { type: 'button', class: 'primary wide', title: 'Opens your Twitch chat, where Twitch’s Raid Now button is', on: { click: openOut(href) } }, 'Raid Now on Twitch ', MCH.icon('link')),
      el('p', { class: 'dim raidHint' }, 'Opens your Twitch chat. Press Raid Now at the top of it.')];
  }
  function build(st, i, tw, live) {
    const p = (t, c) => el('p', { class: c || '' }, t);
    const b = (t, fn, main) => el('button', { type: 'button', class: main ? 'primary wide' : 'wide', on: { click: fn } }, t);
    const pair = (...k) => el('div', { class: 'pair' }, ...k);
    const count = (before, after) => el('p', {}, before, el('span', { id: 'raidSec' }), after);
    const name = () => who(i.target);
    const go = (fn) => () => act(fn);
    const ends = settings.raidEnd === 'all' ? 'Every stream ends after the raid goes through.' : 'Your main stream ends after the raid goes through.';
    const kids = [];
    if (i.note && st !== 'searching') kids.push(p(i.note, 'dim'));
    if (st === 'idle') {
      const list = live.length ? live : tw;
      if (choosing && list.length > 1) kids.push(p('Raid from which account?'), ...list.map((a) => b(label(a), () => { choosing = false; begin(a); }, true)), b('Cancel', () => { choosing = false; draw(); }));
      else {
        const start = el('button', { type: 'button', class: 'primary wide raidGo', title: 'End your stream and raid a random channel', on: { click: () => { if (list.length > 1) { choosing = true; draw(); } else if (list.length) begin(list[0]); } } }, el('span', {}, 'End Stream / Raid Random'));
        kids.push(start);
      }
    } else if (st === 'searching') {
      if (i.parts > 1) kids.push(p('Step ' + i.part + ' of ' + i.parts, 'dim'));
      kids.push(p(i.message || 'Looking for a channel...'));
      if (i.note) kids.push(count(i.note + ' in ', ' s'));
      kids.push(b('Cancel', go(() => flow.cancel())));
    } else if (st === 'confirm') {
      kids.push(p('You’re about to raid', 'dim'), who(i.target, true), i.target.title ? p('“' + i.target.title + '”', 'raidTitle') : '', facts(i.target), p(ends, 'dim'),
        b('Raid and end stream', go(() => flow.go(i.target.user_id)), true), pair(b('Pick another', go(() => flow.find())), b('Cancel', go(() => flow.cancel()))));
    } else if (st === 'waiting') kids.push(p('Raid starts soon', 'dim'), name(), count('The raid starts in ', ' seconds. Time to say goodbye.'), b('Start now', go(() => flow.startNow()), true), b('Cancel', go(() => flow.cancel())));
    else if (st === 'starting') kids.push(p('Starting the raid...'), name());
    else if (st === 'countdown') kids.push(p('Raiding', 'dim'), name(), count('Goes through in about ', ' seconds, or now if you press Raid Now.'), ...(settings.raidPrefs.wait === 'button' ? raidNow() || [] : []), b('Cancel raid', go(() => flow.cancel())));
    else if (st === 'stopping') {
      if (i.target) kids.push(p('Raid complete!'));
      if (i.sent) kids.push(p('Stopping your stream...'));
      else kids.push(count('Your stream ends in ', ' seconds.'), b('Keep streaming', go(() => flow.keepStreaming())));
    } else if (st === 'stopped') kids.push(...(i.target ? [p('You raided', 'dim'), name(), p('Your stream has ended.')] : [p('Your stream has ended. Nobody was raided.')]), b('OK', go(() => flow.cancel())), el('button', { type: 'button', class: 'link', on: { click: () => openHistory() } }, 'Raid history'));
    else if (st === 'ask') kids.push(p(i.message), b('End stream now', go(() => flow.stopNow()), true), b('Keep streaming', go(() => flow.keepStreaming())));
    else if (st === 'nobody') kids.push(p('Could not find anybody. End stream?', 'raidName'), p(i.message, 'dim'), b('End stream', go(() => flow.endAnyway()), true), pair(b('Try again', go(() => flow.find())), b('Keep streaming', go(() => flow.cancel()))));
    else if (st === 'error') kids.push(p(i.message), b('Try again', go(() => flow.find()), true), b('Close', go(() => flow.cancel())));
    box.className = st === 'idle' && !choosing ? 'idle' : '';
    box.replaceChildren(...kids);
  }

  /* ---------- today's numbers ---------- */

  const STATS = {
    viewers: ['eye', 'Current viewers', 'viewers'],
    peak: ['line', 'Peak viewers today', 'peak'], newFollowers: ['personPlus', 'New followers today', 'new follows'], subsGained: ['star', 'Subs gained today', 'new subs'],
    uptime: ['clock', 'Stream time', 'live'], totalFollowers: ['heartSolid', 'Total followers', 'followers'], totalSubs: ['crown', 'Total subs', 'subs'],
  };
  const DAY = 'mch.today';
  const midnight = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
  let day = {}, polled = new Map(), busyPoll = false;
  function today(a) {
    const id = a.demo ? 'demo' : a.user.id;
    if (!day.at) { try { day = JSON.parse(localStorage.getItem(DAY) || '{}') || {}; } catch { day = {}; } }
    if (day.at !== midnight()) { day = { at: midnight(), by: {} }; polled.clear(); }
    if (!day.by || typeof day.by !== 'object') day.by = {};
    return day.by[id] || (day.by[id] = { peak: null, subs: 0 });
  }
  function keepDay() { if (!settings.demo) { try { localStorage.setItem(DAY, JSON.stringify(day)); } catch { /* storage unavailable */ } } }
  const main = () => twitch().find((a) => a.id === settings.todayFrom) || twitch()[0] || null;

  async function pollNumbers(force) {
    const a = main();
    if (!a || busyPoll || a.demo) return;
    const want = new Set(shownKeys()), p = polled.get(a.id) || { at: 0 };
    if (!force && Date.now() - p.at < 60000) return;
    busyPoll = true;
    p.at = Date.now();
    polled.set(a.id, p);
    if (want.has('newFollowers') || want.has('totalFollowers')) {
      try {
        if (!a.can('moderator:read:followers')) throw new Error('Sign out and in again to allow this');
        const from = midnight();
        let after, n = 0, more = true, total = null;
        for (let page = 0; page < 10 && more; page++) {
          const r = await a.api('GET', '/channels/followers', Object.assign({ broadcaster_id: a.user.id, first: 100 }, after ? { after } : {}));
          total = r.total;
          const fresh = r.data.filter((x) => Date.parse(x.followed_at) >= from);
          n += fresh.length;
          after = r.pagination && r.pagination.cursor;
          more = fresh.length === r.data.length && !!after && r.data.length > 0;
        }
        Object.assign(p, { follows: n, followsMore: more, followers: total, followProblem: '' });
      } catch (e) { p.followProblem = e.message; }
    }
    if (want.has('totalSubs')) {
      try {
        if (!a.can('channel:read:subscriptions')) throw new Error('Sign out and in again to allow this');
        p.subs = (await a.api('GET', '/subscriptions', { broadcaster_id: a.user.id, first: 1 })).total;
        p.subProblem = '';
      } catch (e) { p.subs = null; p.subProblem = [400, 403].includes(e.status) ? 'Not available for this channel' : e.message; }
    }
    busyPoll = false;
    drawToday();
  }
  function clock(ms) { const m = Math.max(0, Math.floor(ms / 60000)); return Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm'; }
  function value(k, a) {
    const d = today(a), p = a.demo ? { follows: 3, followers: 1284, subs: 46 } : polled.get(a.id) || {};
    const num = (n, plus) => (n == null ? '–' : n.toLocaleString() + (plus ? '+' : ''));
    if (k === 'viewers') {
      const on = accounts.filter((x) => x.viewers != null && MCH.app.cfgOf(x).total !== false);
      return on.length ? [on.reduce((n, x) => n + x.viewers, 0).toLocaleString(), on.map((x) => label(x) + ' ' + x.viewers.toLocaleString()).join(', ')] : ['Offline', ''];
    }
    if (k === 'peak') return [num(d.peak), 'Counted while the dock is open'];
    if (k === 'newFollowers') return [num(p.follows, p.followsMore), p.followProblem || ''];
    if (k === 'subsGained') return [a.subsReady === false ? '–' : num(d.subs), a.subsReady === false ? 'Sign out and in again to allow this, or not available for this channel' : 'New and gifted subs, counted while the dock is open'];
    if (k === 'uptime') return [a.viewers != null && a.startedAt ? clock(Date.now() - Date.parse(a.startedAt)) : 'Offline', ''];
    if (k === 'totalFollowers') return [num(p.followers), p.followProblem || ''];
    return [num(p.subs), p.subProblem || ''];
  }
  // Stats mode has its own choice of numbers.
  const inStats = () => settings.clean && settings.statsMode;
  const shownKeys = () => (inStats() ? settings.statsShow : settings.todayShow).filter((k) => STATS[k]);
  let drawnToday = '', wasStats = false;
  function drawToday() {
    if (inStats() !== wasStats) { wasStats = inStats(); pollNumbers(true); } // its numbers may not have been read yet
    // Without a Twitch account only the viewer count can be shown.
    const a = main(), keys = shownKeys().filter((k) => a || (k === 'viewers' && accounts.length));
    strip.hidden = strip.dataset.off === '1' || !keys.length;
    if (strip.hidden) { if (drawnToday) { drawnToday = ''; MCH.app.status(); } return; }
    const d = a ? today(a) : {};
    if (a && a.viewers != null && a.viewers > (d.peak == null ? -1 : d.peak)) { d.peak = a.viewers; keepDay(); }
    const vals = keys.map((k) => [k, ...value(k, a)]), key = JSON.stringify([a && label(a), vals, inStats(), settings.statColors]);
    if (key === drawnToday) return;
    drawnToday = key;
    strip.replaceChildren(...vals.map(([k, v, why]) => {
      const b = el('b', { class: /^[–O]/.test(v) ? 'none' : '' }, v);
      b.style.color = MCH.look.onBox(settings.statColors[k]);
      return el('span', { class: 'todayBox', title: (a && k !== 'viewers' ? label(a) + ': ' : '') + STATS[k][1] + (why ? '. ' + why : '') }, MCH.icon(STATS[k][0]), el('span', { class: 'todayText' }, b, el('span', {}, inStats() ? ({ viewers: 'Viewers', peak: 'Peak today', newFollowers: 'New followers', subsGained: 'New subs' }[k] || STATS[k][1]) : STATS[k][2])));
    }));
    MCH.app.status();
  }
  // From a Twitch account: { type, event }
  function onEvent(a, type, e) {
    if (type === 'channel.raid' && flow && flowAccount === a) flow.onRaid(e);
    if (type === 'channel.raid' && a.user && e.from_broadcaster_user_id === a.user.id) outsideRaid(a, e);
    if (type === 'channel.subscribe') { today(a).subs++; keepDay(); drawToday(); }
  }
  const check = (text, on, fn) => { const c = el('input', { type: 'checkbox', checked: on }); c.addEventListener('change', () => { fn(c.checked); MCH.saveSettings(); drawToday(); draw(); }); return el('label', { class: 'check' }, c, text); };
  // Raid Random has its own page; today's numbers live with the other numbers.
  function settingsSection() { return [raidSection(), todaySection()]; }

  /* ---------- raid history ---------- */

  // A raid you started on Twitch itself, heard while the dock is open.
  function outsideRaid(a, e) {
    const h = history(), to = e.to_broadcaster_user_id;
    if (h.some((r) => r.id === to && r.result === 'confirmed' && Date.now() - r.at < 600000)) return; // the dock's own raid
    h.push({ id: to, login: e.to_broadcaster_user_login || '', name: e.to_broadcaster_user_name || e.to_broadcaster_user_login || '', at: Date.now(), result: 'confirmed', sent: Number.isFinite(e.viewers) ? e.viewers : null, onTwitch: true });
    save(h.slice(-REMEMBER_UI));
  }
  const REMEMBER_UI = 500;
  const view = { show: 'all', find: '', open: null };
  const ord = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  const RESULT = { confirmed: ['Raided', 'ok'], started: ['Not confirmed', 'no'], cancelled: ['Cancelled', 'cx'], refused: ['Not accepted', 'no'] };
  function dayOf(t) {
    const d = new Date(t), today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((today - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
    return diff === 0 ? 'Today' : diff === 1 ? 'Yesterday' : d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
  }
  function historyPage() {
    const A = MCH.app, a = flowAccount && flowAccount.demo ? flowAccount : twitch()[0], h = (a ? histOf(a) : history)().filter((r) => r && r.id), put = a ? keepOf(a) : save;
    const done = h.filter((r) => r.result === 'confirmed');
    const count = new Map(), nth = new Map();
    for (const r of h) if (r.result === 'confirmed') { count.set(r.id, (count.get(r.id) || 0) + 1); nth.set(r, count.get(r.id)); }
    const sent = done.reduce((n, r) => n + (Number.isFinite(r.sent) ? r.sent : 0), 0);
    const tile = (v, w) => el('div', { class: 'rhTile' }, el('b', {}, v.toLocaleString()), el('span', {}, w));
    const seg = el('div', { class: 'rhSeg', role: 'group', 'aria-label': 'Show' }, ...[['all', 'All'], ['done', 'Raided'], ['not', 'Not raided']].map(([k, t]) => {
      const x = el('button', { type: 'button', class: view.show === k ? 'on' : '', on: { click: () => { view.show = k; A.renderPanel(); } } }, t);
      x.setAttribute('aria-pressed', String(view.show === k));
      return x;
    }));
    const find = el('input', { type: 'search', class: 'rhFind', placeholder: 'Search names', value: view.find, 'aria-label': 'Search names' });
    const listBox = el('div', { class: 'rhList' });
    const page = (r) => 'https://www.twitch.tv/' + encodeURIComponent(r.login || r.name || '');
    const addTo = (key, r) => {
      const n = String(r.login || '').toLowerCase();
      if (!/^[a-z0-9_]{1,25}$/.test(n)) { toast('This raid has no Twitch name saved.'); return; }
      const other = key === 'raidFirst' ? 'raidNever' : 'raidFirst';
      settings[other] = settings[other].filter((x) => x !== n);
      if (!settings[key].includes(n)) settings[key] = settings[key].concat(n).slice(0, 50);
      MCH.saveSettings();
      toast(r.name + (key === 'raidFirst' ? ' is in Try these first.' : ' is in Never raid.'));
      A.renderPanel();
    };
    function row(r) {
      const [word, cls] = RESULT[r.result] || ['Unknown', 'cx'], href = page(r), name = r.name || r.login || 'Unknown';
      const letter = () => el('span', { class: 'rhPic letter', 'aria-hidden': 'true' }, name.charAt(0).toUpperCase());
      const pic = PIC.test(r.picture || '') ? el('img', { class: 'rhPic', alt: '', src: r.picture, loading: 'lazy', on: { error: (e) => e.target.replaceWith(letter()) } }) : letter();
      const meta = [new Date(r.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
        r.result === 'confirmed' && Number.isFinite(r.sent) ? 'sent ' + r.sent.toLocaleString() + ' viewers' : '',
        r.result === 'cancelled' ? 'you cancelled' : r.result === 'refused' ? 'they don’t allow raids from you' : r.result === 'started' ? 'Twitch did not confirm it' : '',
        Number.isFinite(r.viewers) ? 'they had ' + r.viewers.toLocaleString() : '', r.game || '', r.onTwitch ? 'started on Twitch' : ''].filter(Boolean).join(' · ');
      const open = view.open === r;
      const more = el('button', { type: 'button', class: 'rhMore', title: 'More for ' + name, 'aria-label': 'More for ' + name, on: { click: () => { view.open = open ? null : r; A.renderPanel(); } } }, '⋯');
      more.setAttribute('aria-expanded', String(open));
      const n = nth.get(r) || 0;
      const kids = [el('div', { class: 'rhRow' }, el('a', { href, class: 'rhPicLink', tabIndex: -1, title: 'Open ' + name + '’s Twitch page', on: { click: openOut(href) } }, pic),
        el('div', { class: 'rhText' }, el('div', {}, el('a', { href, class: 'rhName', title: 'Open ' + name + '’s Twitch page', on: { click: openOut(href) } }, name), n > 1 ? el('span', { class: 'rhNth' }, ord(n) + ' raid') : ''), el('div', { class: 'rhMeta' }, meta)),
        el('span', { class: 'rhRes ' + cls }, word), more)];
      if (open) {
        const login = String(r.login || '').toLowerCase();
        kids.push(el('div', { class: 'rhMenu' },
          el('button', { type: 'button', on: { click: openOut(href) } }, 'Open Twitch page'),
          settings.raidFirst.includes(login) ? el('span', { class: 'dim' }, 'In Try these first') : el('button', { type: 'button', on: { click: () => addTo('raidFirst', r) } }, 'Add to Try these first'),
          settings.raidNever.includes(login) ? el('span', { class: 'dim' }, 'In Never raid') : el('button', { type: 'button', on: { click: () => addTo('raidNever', r) } }, 'Add to Never raid'),
          el('button', { type: 'button', on: { click: async () => toast(await MCH.copy(r.login || name) ? 'Copied ' + (r.login || name) + '.' : 'Could not copy.') } }, 'Copy name')));
      }
      return kids;
    }
    function fill() {
      const q = view.find.trim().toLowerCase();
      const shown = h.slice().reverse().filter((r) => (view.show === 'all' || (view.show === 'done') === (r.result === 'confirmed')) && (!q || String(r.name || '').toLowerCase().includes(q) || String(r.login || '').toLowerCase().includes(q)));
      const out = [];
      let day = '';
      for (const r of shown) { const d = dayOf(r.at); if (d !== day) { day = d; out.push(el('div', { class: 'rhDay' }, d)); } out.push(...row(r)); }
      listBox.replaceChildren(...(out.length ? out : [el('p', { class: 'dim' }, h.length ? 'No raids match.' : 'No raids yet. Raids you start with Raid Random show here, and raids you start on Twitch while the dock is open.')]));
    }
    find.addEventListener('input', () => { view.find = find.value; fill(); });
    fill();
    const asText = () => h.slice().reverse().map((r) => new Date(r.at).toLocaleString() + '  ' + (r.name || r.login) + '  ' + (RESULT[r.result] || ['?'])[0] + (Number.isFinite(r.sent) ? ', sent ' + r.sent : '') + (r.game ? ', ' + r.game : '')).join('\n');
    return [A.head('Raid history'),
      el('div', { class: 'rhTiles' }, tile(done.length, done.length === 1 ? 'raid' : 'raids'), tile(sent, 'viewers sent'), tile(new Set(done.map((r) => r.id)).size, 'channels')),
      el('div', { class: 'rhTools' }, seg, find), listBox,
      el('div', { class: 'row left' },
        el('button', { type: 'button', disabled: !h.length, on: { click: async () => toast(await MCH.copy(asText()) ? 'Raid history copied.' : 'Could not copy.') } }, 'Copy as text'),
        el('button', { type: 'button', class: 'danger', disabled: !h.length, on: { click: async () => { if (!await A.ask('Delete your raid history? This cannot be undone. “Don’t raid the same channel again” starts over too.', 'Delete')) return; put([]); view.open = null; A.renderPanel(); } } }, 'Delete history')),
      el('p', { class: 'dim' }, 'Your last ' + REMEMBER_UI + ' raids are kept on this PC only. Raids from before 0.16.0 show only a name and date.')];
  }
  function openHistory() { view.open = null; view.find = ''; view.show = 'all'; MCH.app.openPage(historyPage); }
  function todaySection() {
    const tw = twitch();
    const from = el('select', { 'aria-label': 'Numbers from' }, ...tw.map((a) => el('option', { value: a.id, selected: a === main() }, label(a))));
    from.addEventListener('change', () => { settings.todayFrom = from.value; MCH.saveSettings(); drawToday(); pollNumbers(true); });
    return section('Today’s numbers', el('p', { class: 'dim' }, 'The numbers under your accounts, from your Twitch account.'), tw.length > 1 ? el('label', {}, 'Numbers from', from) : '',
      ...Object.entries(STATS).filter(([k]) => k !== 'viewers').map(([k, s]) => check(s[1], settings.todayShow.includes(k), (on) => { settings.todayShow = Object.keys(STATS).filter((x) => (x === k ? on : settings.todayShow.includes(x))); pollNumbers(true); })),
      el('p', { class: 'dim' }, 'Followers and subs need a Twitch sign-in from 0.8.0 or newer.'));
  }
  function raidSection() {
    const P = settings.raidPrefs, D = MCH.look.defaults.raidPrefs, note = (t) => el('p', { class: 'dim' }, t);
    const sum = el('p', { class: 'raidSum' });
    const changed = () => { MCH.saveSettings(); draw(); summary(); };
    const pick = (text, k, opts) => {
      const s = el('select', { 'aria-label': text }, ...Object.entries(opts).map(([v, t]) => el('option', { value: v, selected: String(P[k]) === v }, t)));
      s.addEventListener('change', () => { P[k] = typeof D[k] === 'number' ? Number(s.value) : s.value; changed(); sizeRow.hidden = P.viewers !== 'range'; });
      return el('label', {}, text, s);
    };
    const num = (k, aria, blank) => {
      const n = el('input', { type: 'number', min: 0, step: 1, value: P[k] || '', placeholder: blank, 'aria-label': aria });
      n.addEventListener('change', () => { P[k] = Math.min(1e9, Math.max(0, Math.round(Number(n.value)) || 0)); n.value = P[k] || ''; changed(); });
      return n;
    };
    const both = (...k) => el('div', { class: 'raidRange' }, k[0], el('span', { class: 'dim' }, 'to'), k[1]);
    const sizeRow = el('div', {}, both(num('vMin', 'Fewest viewers', '0'), num('vMax', 'Most viewers', 'any')));
    sizeRow.hidden = P.viewers !== 'range';
    function names(key, title, about) {
      const box = el('div', { class: 'raidChips' }), inp = el('input', { type: 'text', placeholder: 'Twitch name', maxLength: 60, 'aria-label': title + ': a Twitch name' });
      const show = () => box.replaceChildren(...(settings[key].length ? settings[key].map((n) => el('span', { class: 'raidChip' }, n, el('button', { type: 'button', class: 'link', title: 'Remove ' + n, 'aria-label': 'Remove ' + n, on: { click: () => { settings[key] = settings[key].filter((x) => x !== n); MCH.saveSettings(); show(); summary(); } } }, '✕'))) : [el('span', { class: 'dim' }, 'Nobody yet')]));
      const add = () => {
        const n = inp.value.trim().toLowerCase().replace(/^@/, '').replace(/^(https?:\/\/)?(www\.)?twitch\.tv\//, '').split(/[/?#\s]/)[0];
        if (!/^[a-z0-9_]{1,25}$/.test(n)) { toast('That is not a Twitch name.'); return; }
        const other = key === 'raidFirst' ? 'raidNever' : 'raidFirst';
        settings[other] = settings[other].filter((x) => x !== n);
        if (!settings[key].includes(n)) settings[key] = settings[key].concat(n).slice(0, 50);
        inp.value = '';
        MCH.saveSettings(); show(); summary();
      };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
      show();
      return [el('h4', {}, title), about ? note(about) : '', box, el('div', { class: 'raidAdd' }, inp, el('button', { type: 'button', on: { click: add } }, 'Add'))];
    }
    function summary() {
      const size = P.viewers === 'range' ? (P.vMax ? P.vMin.toLocaleString() + ' to ' + P.vMax.toLocaleString() : P.vMin.toLocaleString() + ' or more') + ' viewers' : 'viewers close to yours';
      const fol = P.fMin || P.fMax ? (P.fMax ? P.fMin.toLocaleString() + ' to ' + P.fMax.toLocaleString() : P.fMin.toLocaleString() + ' or more') + ' followers' : 'any number of followers';
      const where = { first: 'your category first', mine: 'only your category', any: 'any category' }[P.category];
      const lang = { first: 'your language first', mine: 'only your language', any: 'any language' }[P.language];
      const bits = [size, fol, where, lang, P.minLive ? 'live ' + (P.minLive === 60 ? '1 hour' : P.minLive + ' minutes') + ' or more' : '', P.mature ? 'no mature streams' : '',
        P.repeatDays ? 'nobody raided in the last ' + P.repeatDays + ' days' : 'not the channel you raided last', settings.raidNever.length ? 'never ' + settings.raidNever.join(', ') : ''].filter(Boolean);
      const when = (P.before ? 'Starts after ' + (P.before === 60 ? '1 minute' : P.before + ' seconds') : 'Starts right away') + (P.wait === 'button' ? ', with a Raid Now button' : '') + '. Your stream ends ' + (P.endAfter ? P.endAfter + ' seconds after' : 'as soon as') + ' the raid goes through.';
      sum.replaceChildren('With these settings: ', el('b', {}, bits.join(', ')), '. ', settings.raidFirst.length ? 'Tries ' + settings.raidFirst.join(', ') + ' first. ' : '', when, ' If nobody fits, Raid Random says so and asks before ending your stream.');
    }
    summary();
    const d = section('Raid Random', note('Finds a live channel, shows it to you, raids it once you agree, and ends your stream when Twitch confirms the raid. Blank boxes mean any.'),
      el('h4', {}, 'Size'),
      pick('Viewers', 'viewers', { near: 'Close to mine (widens 50%, 100%, 200%)', range: 'Between these numbers' }), sizeRow,
      el('label', {}, 'Followers', both(num('fMin', 'Fewest followers', '0'), num('fMax', 'Most followers', 'any'))),
      note('Followers are checked only for the channel about to be suggested, so searches stay quick.'),
      el('h4', {}, 'Where'),
      pick('Category', 'category', { first: 'Mine first, then others', mine: 'Only my category', any: 'Any category' }),
      pick('Language', 'language', { first: 'Mine first, then any', mine: 'Only my language', any: 'Any language' }),
      pick('Live for at least', 'minLive', { 0: 'Any time', 15: '15 minutes', 30: '30 minutes', 60: '1 hour' }),
      el('h4', {}, 'Who'),
      check('Skip channels marked for mature audiences', P.mature, (on) => { P.mature = on; summary(); }),
      pick('Don’t raid the same channel again for', 'repeatDays', { 0: 'Only the last raid', 7: '7 days', 30: '30 days' }),
      pick('Pick', 'pick', { random: 'Randomly from those that fit', closest: 'The closest to my size' }),
      ...names('raidFirst', 'Try these first', 'If one of them is live and fits, Raid Random suggests them before anyone else.'),
      ...names('raidNever', 'Never raid', ''),
      el('h4', {}, 'Speed'),
      pick('Before the raid starts', 'before', { 0: 'Right away', 10: '10 seconds', 30: '30 seconds', 60: '1 minute' }),
      note('Time to say goodbye. A countdown with Cancel shows in the dock, then the raid starts.'),
      pick('Twitch’s wait', 'wait', { wait: 'Wait for Twitch (up to 90 seconds)', button: 'Show a Raid Now button' }),
      note('Twitch holds every raid for up to 90 seconds, and no app is allowed to skip that. Raid Now opens your Twitch chat, where Twitch’s own Raid Now button sends it at once.'),
      pick('Then end my stream', 'endAfter', { 0: 'Right away', 5: 'After 5 seconds', 15: 'After 15 seconds', 30: 'After 30 seconds' }),
      el('h4', {}, 'After the raid'),
      check('End every stream, not only the main one', settings.raidEnd === 'all', (on) => { settings.raidEnd = on ? 'all' : 'main'; }),
      sum,
      el('div', { class: 'row left' }, el('button', { type: 'button', on: { click: openHistory } }, 'Raid history (' + history().filter((r) => r.result === 'confirmed').length + ')'), el('button', { type: 'button', on: { click: () => { settings.raidPrefs = MCH.look.copy(D); MCH.saveSettings(); draw(); d.replaceWith(raidSection()); toast('Raid Random works as it always did. Your name lists stay.'); } } }, 'Reset to how it always worked')),
      note('Raids made here do not use the Raid Random website or network.'));
    return d;
  }

  // For Stats mode in the look settings: a tick and a color for each number.
  function statsSettings(color) {
    return Object.entries(STATS).flatMap(([k, s]) => {
      const c = el('input', { type: 'checkbox', checked: settings.statsShow.includes(k) });
      c.addEventListener('change', () => {
        const next = Object.keys(STATS).filter((x) => (x === k ? c.checked : settings.statsShow.includes(x)));
        if (!next.length) { c.checked = true; toast('Keep at least one.'); return; }
        settings.statsShow = next;
        MCH.saveSettings();
        drawToday();
        pollNumbers(true);
      });
      const row = color(s[1], settings.statColors, k);
      row.firstElementChild.replaceWith(el('label', { class: 'check statPick' }, c, MCH.icon(s[0]), s[1]));
      return [row];
    });
  }
  MCH.raid = { draw, drawToday, onEvent, settingsSection, statsSettings, openHistory, view: () => (flow ? flow.state : 'idle'), busy: () => !!(flow && flow.busy) };
  applyLook();
  setInterval(() => { draw(); drawToday(); pollNumbers(); }, 1000);
  draw();
  drawToday();
})();
