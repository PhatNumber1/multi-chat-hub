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
  const FRESH = 120000, REMEMBER = 50;

  function range(viewers, tier) {
    const base = Math.max(1, viewers);
    return [Math.max(0, Math.ceil(base * (1 - tier))), Math.floor(base * (1 + tier))];
  }
  const inside = (s, [low, high]) => s.viewer_count >= low && s.viewer_count <= high;
  const nearest = (list, v) => [...list].sort((a, b) => Math.abs(a.viewer_count - v) - Math.abs(b.viewer_count - v)).slice(0, NEAR);

  // Reads from the biggest channel down, until it is past the best size.
  async function collect(api, filter, viewers, pages = MAX_PAGES) {
    const [low] = range(viewers, TIERS[0]), found = new Map();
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
  async function findCandidates(api, mine, me) {
    const v = mine.viewer_count, keep = (list) => list.filter((s) => s.user_id !== me);
    const same = mine.language ? keep(await collect(api, { gameId: mine.game_id, language: mine.language }, v)).map((s) => Object.assign({}, s, { same: true })) : [];
    if (same.some((s) => inside(s, range(v, TIERS[0])))) return same;
    const known = new Set(same.map((s) => s.user_id));
    return [...same, ...keep(await collect(api, { gameId: mine.game_id }, v)).filter((s) => !known.has(s.user_id))];
  }
  function forStage(list, viewers, stage) {
    const [, most] = range(viewers, TIERS[2]);
    return nearest(stage === 1 ? list.filter((s) => s.viewer_count <= most) : list, viewers);
  }
  // The last resort: a few random other categories.
  async function findElsewhere(api, mine, me, rng) {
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
      const filter = Object.assign({ gameId: g.id }, mine.language ? { language: mine.language } : {});
      found.push(...(await collect(api, filter, mine.viewer_count, ELSEWHERE_PAGES)).filter((s) => s.user_id !== me));
      if (found.some((s) => inside(s, range(mine.viewer_count, TIERS[0])))) break;
    }
    return found;
  }
  function choose(list, viewers, rng, stage = 1, tiers = TIERS.length) {
    const one = (some) => { const same = some.filter((s) => s.same), from = same.length ? same : some; return from[Math.floor(rng() * from.length)]; };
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
    constructor({ api, me, obs, lineReady, history, save, changed = () => {}, now = Date.now, rng = Math.random, countdownMs = 90000, giveUpMs = 180000, graceMs = 5000, pauseMs = 3000 }) {
      Object.assign(this, { api, me, obs, lineReady, history, save, changed, now, rng, countdownMs, giveUpMs, graceMs, pauseMs, step: 0, skipped: new Set(), candidates: null });
      this.set('idle');
    }
    set(state, extra = {}) { this.state = state; this.info = extra; this.step++; this.changed(); return this.step; }
    get busy() { return ['starting', 'countdown', 'stopping', 'ask'].includes(this.state); }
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
    remember(target, result) {
      const h = this.history().filter((r) => !(r.id === target.user_id && r.result === 'started'));
      h.push({ id: target.user_id, login: target.user_login, at: this.now(), result });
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
        const steps = this.searchSteps(mine), last = this.history().filter((h) => ['started', 'confirmed'].includes(h.result)).pop();
        for (const [i, s] of steps.entries()) {
          this.info = { message: s.text, part: i + 1, parts: steps.length };
          this.changed();
          const list = await this.streamsFor(s.stage, mine);
          if (step !== this.step) return;
          const target = choose(list.filter((x) => !this.skipped.has(x.user_id) && !(last && x.user_id === last.id)), mine.viewer_count, this.rng, s.stage, s.tiers);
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
    searchSteps(mine) {
      const game = mine.game_name || 'your category', r = TIERS.map((t) => range(mine.viewer_count, t));
      const steps = TIERS.map((t, i) => ({ stage: 1, tiers: i + 1, text: 'Searching ' + game + ' for ' + r[i][0] + ' to ' + r[i][1] + ' viewers...', none: 'Nobody with ' + r[i][0] + ' to ' + r[i][1] + ' viewers in ' + game + '.', next: r[i + 1] ? 'Widening to ' + r[i + 1][0] + ' to ' + r[i + 1][1] + ' viewers' : 'Widening to any size' }));
      return [...steps,
        { stage: 2, text: 'Searching ' + game + ', any size...', none: 'Nobody to raid in ' + game + '.', next: 'Widening to other categories', wider: 'Nobody your size in your category. This is one of the closest.' },
        { stage: 3, text: 'Searching other categories...', wider: 'Nobody found in your category. This is a different one.' }];
    }
    async streamsFor(stage, mine) {
      const c = this.candidates && this.candidates.game === mine.game_id && this.now() - this.candidates.at < FRESH ? this.candidates : (this.candidates = { game: mine.game_id, at: this.now(), near: null, far: null });
      if (stage === 3) { if (!c.far) c.far = await findElsewhere(this.api, mine, this.me, this.rng); return forStage(c.far, mine.viewer_count, 3); }
      if (!c.near) c.near = await findCandidates(this.api, mine, this.me);
      return forStage(c.near, mine.viewer_count, stage);
    }
    async endAnyway() { this.need('nobody'); await this.stop(null); }
    // targetId must be the channel you were actually shown.
    async go(targetId) {
      this.need('confirm');
      const { target } = this.info;
      if (target.user_id !== targetId) throw new UserError('The suggestion changed. Please check the name again.');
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
        if (sent && e.status === 400) { await this.another(step, target, target.user_name + ' is not accepting this raid.'); return; }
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
      this.need('searching', 'confirm', 'nobody', 'error', 'stopped', 'countdown');
      if (this.state !== 'countdown') { this.set('idle'); return; }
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
      this.remember(target, 'confirmed');
      if (this.cancelling) { this.set('ask', { target, message: 'The raid went through before it could be cancelled. Your stream is still running.' }); return; }
      const step = this.set('stopping', { target, endsAt: this.now() + this.graceMs }); // a few seconds to change your mind
      this.later(this.graceMs, step, () => this.stop(target));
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
  MCH.raidCore = { Raid, UserError, range, choose, findCandidates, findElsewhere, forStage, TIERS };
  if (typeof document === 'undefined') return;

  /* ---------- connecting it to Twitch and OBS ---------- */

  const { el, settings } = MCH;
  const { accounts, toast, label, section, applyLook } = MCH.app;
  const box = document.getElementById('raid'), strip = document.getElementById('today');
  const HIST = 'mch.raids';
  const history = () => { try { const h = JSON.parse(localStorage.getItem(HIST) || '[]'); return Array.isArray(h) ? h : []; } catch { return []; } };
  const save = (h) => { try { localStorage.setItem(HIST, JSON.stringify(h)); } catch { /* storage unavailable */ } };
  const twitch = () => accounts.filter((a) => a.platform === 'twitch' && (a.user || a.demo) && !a.stopped);

  function realApi(a) {
    const drop = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== ''));
    const call = async (fn) => { try { return await fn(); } catch (e) { if (e instanceof MCH.twitch.AuthError) e.signedOut = true; throw e; } };
    return {
      stream: (id) => call(async () => (await a.api('GET', '/streams', { user_id: id })).data[0] || null),
      liveStreams: (f) => call(async () => { const r = await a.api('GET', '/streams', drop({ first: 100, type: 'live', game_id: f.gameId, language: f.language, after: f.after })); return { data: r.data, cursor: r.pagination && r.pagination.cursor }; }),
      topGames: (f) => call(async () => { const r = await a.api('GET', '/games/top', drop({ first: 100, after: f.after })); return { data: r.data, cursor: r.pagination && r.pagination.cursor }; }),
      startRaid: (to) => call(() => a.raid(to)),
      cancelRaid: () => call(() => a.cancelRaid()),
    };
  }
  let flow = null, flowAccount = null;
  function make(a) {
    flowAccount = a;
    flow = new Raid({
      api: a.demo ? a.raidApi((e) => { if (flow) flow.onRaid(e); }) : realApi(a), me: a.demo ? 'me' : a.user.id, lineReady: () => a.demo || a.raidReady === true,
      obs: { isStreaming: async () => MCH.live.streamingNow(settings.raidEnd), stop: () => MCH.live.endFor(settings.raidEnd) },
      history: a.demo ? () => [] : history, save: a.demo ? () => {} : save, changed: () => draw(),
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
    const key = JSON.stringify([st, i.target && i.target.user_id, i.message, i.note, i.part, !!i.endsAt, i.sent, live.map((a) => a.id), tw.map((a) => a.id), settings.raidEnd, choosing]);
    if (key !== drawn) { drawn = key; build(st, i, tw, live); MCH.app.status(); }
    // Waiting, it is a small button beside the chat picker. Once it has something to say it gets its own space.
    const bar = document.getElementById('send'), slot = document.getElementById('raidSlot'), small = !!slot && !bar.hidden && st === 'idle' && !choosing && !i.note;
    if (slot && (box.parentNode === slot) !== small) { if (small) slot.append(box); else bar.after(box); MCH.app.status(); }
    const n = document.getElementById('raidSec');
    if (n && flow && flow.secondsLeft() != null) n.textContent = flow.secondsLeft();
  }
  let choosing = false;
  function build(st, i, tw, live) {
    const p = (t, c) => el('p', { class: c || '' }, t);
    const b = (t, fn, main) => el('button', { type: 'button', class: main ? 'primary wide' : 'wide', on: { click: fn } }, t);
    const pair = (...k) => el('div', { class: 'pair' }, ...k);
    const count = (before, after) => el('p', {}, before, el('span', { id: 'raidSec' }), after);
    const name = () => p(i.target.user_name, 'raidName');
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
      kids.push(p('You’re about to raid'), name(), p(i.target.viewer_count.toLocaleString() + ' viewers, ' + (i.target.game_name || 'no category'), 'dim'), p(ends, 'dim'),
        b('Raid and end stream', go(() => flow.go(i.target.user_id)), true), pair(b('Pick another', go(() => flow.find())), b('Cancel', go(() => flow.cancel()))));
    } else if (st === 'starting') kids.push(p('Starting the raid...'), name());
    else if (st === 'countdown') kids.push(p('Raiding'), name(), count('Goes through in about ', ' seconds, or when you press Raid Now on Twitch.'), b('Cancel raid', go(() => flow.cancel())));
    else if (st === 'stopping') {
      if (i.target) kids.push(p('Raid complete!'));
      if (i.sent) kids.push(p('Stopping your stream...'));
      else kids.push(count('Your stream ends in ', ' seconds.'), b('Keep streaming', go(() => flow.keepStreaming())));
    } else if (st === 'stopped') kids.push(p(i.target ? 'You raided ' + i.target.user_name + '. Your stream has ended.' : 'Your stream has ended. Nobody was raided.'), b('OK', go(() => flow.cancel())));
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
    if (type === 'channel.subscribe') { today(a).subs++; keepDay(); drawToday(); }
  }
  function settingsSection() {
    const check = (text, on, fn) => { const c = el('input', { type: 'checkbox', checked: on }); c.addEventListener('change', () => { fn(c.checked); MCH.saveSettings(); drawToday(); draw(); }); return el('label', { class: 'check' }, c, text); };
    const tw = twitch();
    const from = el('select', { 'aria-label': 'Numbers from' }, ...tw.map((a) => el('option', { value: a.id, selected: a === main() }, label(a))));
    from.addEventListener('change', () => { settings.todayFrom = from.value; MCH.saveSettings(); drawToday(); pollNumbers(true); });
    return section('Raid Random', el('p', { class: 'dim' }, 'Finds a live channel like yours, raids it, and ends your stream once Twitch confirms the raid. You approve every name first.'),
      check('End every stream, not only the main one', settings.raidEnd === 'all', (on) => { settings.raidEnd = on ? 'all' : 'main'; }),
      el('h4', {}, 'Today’s numbers'), tw.length > 1 ? from : '',
      ...Object.entries(STATS).filter(([k]) => k !== 'viewers').map(([k, s]) => check(s[1], settings.todayShow.includes(k), (on) => { settings.todayShow = Object.keys(STATS).filter((x) => (x === k ? on : settings.todayShow.includes(x))); pollNumbers(true); })),
      el('p', { class: 'dim' }, 'Followers and subs need a Twitch sign-in from 0.8.0 or newer. Raids made here do not use the Raid Random website or network.'));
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
  MCH.raid = { draw, drawToday, onEvent, settingsSection, statsSettings, view: () => (flow ? flow.state : 'idle'), busy: () => !!(flow && flow.busy) };
  applyLook();
  setInterval(() => { draw(); drawToday(); pollNumbers(); }, 1000);
  draw();
  drawToday();
})();
