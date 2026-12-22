(function () {
  'use strict';
  const HEX = /^#[0-9a-f]{6}$/i;
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  function lum(c) {
    const l = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
  }
  // WCAG contrast ratio, 1 to 21.
  function contrast(a, b) {
    const x = lum(rgb(a)), y = lum(rgb(b));
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  // Moves a colour toward black or white only as far as needed to be readable on bg.
  function fit(color, bg, min) {
    if (contrast(color, bg) >= min) return color;
    const end = contrast('#ffffff', bg) >= contrast('#000000', bg) ? '#ffffff' : '#000000';
    for (let t = 0.05; t < 1; t += 0.05) {
      const c = hex(mix(rgb(color), rgb(end), t));
      if (contrast(c, bg) >= min) return c;
    }
    return end;
  }

  // Activity sounds: one per kind for every platform, and any platform can have its own ('same' follows All).
  const SOUND_KINDS = { follows: 'chime', subs: 'bell', gifts: 'coin', raids: 'fanfare', points: 'pop', shares: 'bloop', likes: '', joins: '', other: 'ding' };
  const TONES = ['chime', 'bell', 'pop', 'bloop', 'coin', 'ding', 'twinkle', 'fanfare'];
  const SOUND_PLATS = ['twitch', 'tiktok', 'kick', 'youtube', 'rumble'];
  const sounds0 = () => {
    const all = {}, same = {};
    for (const [k, t] of Object.entries(SOUND_KINDS)) { all[k] = { on: !!t, tone: t || 'pop', vol: 70 }; same[k] = { on: true, tone: 'same', vol: 70 }; }
    return Object.assign({ all }, ...SOUND_PLATS.map((p) => ({ [p]: JSON.parse(JSON.stringify(same)) })));
  };
  const defaults = {
    lookVersion: 2, twitchClientId: '', historyDays: 30, historyRestore: true, recapAuto: true, theme: 'classic', themeLive: '', themeMotion: true, fxLive: 'light', fxGuard: true, studio: { bg: '#1f2126', box: '#2b2d35', field: '#16171b', line: '#454854', text: '#f1f1f4', dim: '#a5a6b1', accent: '#7b4fe0', accent2: '#ffd479', live: '#ff7a7a', mod: '#2ecc71', num: '#ffffff', onAccent: '#ffffff', names: { twitch: '#bf94ff', tiktok: '#4dd0e1', youtube: '#ff8a80', kick: '#7ee06a' }, bgMode: 'solid', g1: '#4c1d95', g2: '#0e7490', g3: '#831843', see: 0, radius: 8, density: 'cozy', font: '', nameStyle: 'bold', nameMode: 'platform', fx: { glass: false, glow: false, bubbles: false, scan: false, stripes: false, neon: false }, motion: '' }, confirmBans: true, demo: false, clean: false, statsMode: false, askLinks: true, eventsInChat: true, actLook: 'cards', actTotals: true, boxFit: 'even', actPlatTabs: true, actLight: true, actMulti: 'many', actTop: true, actJoin: false, actNew: true, actOrder: 'top', actOff: ['tiktok.likes', 'tiktok.joins'], actBig: { bits: 500, diamonds: 100, gifted: 5, raid: 10, money: 5, subs: true }, actThank: true, actThankText: 'Thanks {name} for the {thing}! 💜', actShout: true, actAsk: false, actSound: false, actVolume: 60, actSoundFor: 'big', actTone: 'chime', actSounds: sounds0(), actDays: 7, modNewDone: false, adLength: 90, pinTime: 'stream', pinAsk: true, pinKeep: {}, pointsName: 'Channel Points', chatDir: 'bottom', sendSide: true, boxLayout: 'boxes', boxPick: '', boxHide: [], boxOpen: [], tabs: { order: ['chat', 'activity', 'clips', 'live', 'stream', 'commands', 'mod'], hide: [], names: {}, style: 'both', where: 'top', start: 'chat' }, tiktokSlim: false, filterWords: '', filterPeek: false, split: false, splitSize: 36, uiAuto: true, uiZoom: 100, splitDir: 'auto', commandsOn: true, seOn: false, seChannel: '', liveChips: false, liveMine: true, helpLook: false, obsAuto: '', acctAuto: '', goLiveUsed: '', raidEnd: 'main', giftFx: 'all', giftStyle: 'match', giftWhich: 'all', giftKinds: 'all', giftLen: 'short', giftSound: true, giftSoundFor: 'all', giftTone: 'bleep', giftLongTone: 'fanfare', giftLong: { diamonds: 1000, gifted: 2, bits: 1000, money: 20 }, giftVolume: 60, giftPer: {}, endButtons: true, endMap: {}, raidPrefs: { viewers: 'near', vMin: 0, vMax: 0, fMin: 0, fMax: 0, category: 'first', language: 'first', minLive: 0, mature: false, repeatDays: 0, pick: 'random', before: 0, wait: 'button', endAfter: 5 }, raidFirst: [], raidNever: [], todayFrom: '', shopUrl: '', obsPort: 4455, confirmLive: true, watchOn: true, watchStrip: 'right', watchWide: false, watchSize: 'medium', watchCounts: true, watchEmpty: true, watchShow: 'all', watchEvery: 2, watchMature: true, watchDot: true, watchList: [], watchHide: [], boards: [], layout: { on: false, t: null, hide: [], lock: false },
    quick: { start: true, marker: true, ad: true }, pop: { again: true, place: true, hover: true, hide: true }, clip: { on: true, main: true, vert: false, twitch: true, len: 0, dir: '', sort: 'day', sound: true, auto: true, mods: true, bar: true, vbar: true, vdir: '' },
    show: { viewers: true, total: true, live: true, today: true, send: true, raid: true, mod: true, labels: true, timestamps: true, logos: true, badges: true, pins: true, emotes: true, replies: true, modHighlight: true, avatars: true }, avatarSize: 'small',
    cleanHide: { accounts: true, total: true, search: true, live: true, today: true, send: true, raid: true, mod: true, gear: true, timestamps: false, logos: false, badges: false, pins: true, activity: true, replies: false },
    // Stats mode: the numbers and chat. Anything here can be brought back.
    statsHide: { accounts: true, total: true, search: true, live: true, today: false, send: true, raid: true, mod: true, gear: true, timestamps: true, logos: false, badges: false, pins: true, activity: false, replies: true },
    statColors: { viewers: '#ffffff', peak: '#ffffff', newFollowers: '#ffffff', subsGained: '#ffffff', uptime: '#ffffff', totalFollowers: '#ffffff', totalSubs: '#ffffff' },
    colors: { bg: '#1f2126', auto: true, text: '#f1f1f4', time: '#a5a6b1', mod: '#2ecc71', ownNames: false, names: { twitch: '#bf94ff', tiktok: '#4dd0e1', youtube: '#ff8a80', kick: '#7ee06a', facebook: '#8ab4ff', instagram: '#ff8fb8', rumble: '#a6e070' }, bgs: { twitch: '', tiktok: '', youtube: '', kick: '', facebook: '', instagram: '', rumble: '' }, stats: { viewers: '#ffffff', total: '#ffffff' } },
    font: 'Segoe UI', size: 14, themes: [], livePick: [], liveHidden: [], liveNames: {}, liveTags: {}, modLinks: [], modHidden: [], accounts: [], todayShow: ['peak', 'newFollowers', 'subsGained'], cardHidden: [], sendTo: [], tiktokHide: [], activityHide: ['likes', 'joins'], commands: [], commandsOff: [], infoPresets: [], statsShow: ['viewers', 'peak', 'newFollowers', 'subsGained', 'uptime', 'totalFollowers', 'totalSubs'],
  };
  // One entry per account box. Sign-ins and keys are never kept here.
  const account = { id: '', platform: '', channel: '', nick: '', on: true, chat: true, viewers: true, total: true, color: '', bg: '', words: '', every: 10 };
  const fonts = ['Segoe UI', 'Arial', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Georgia', 'Consolas', 'Comic Sans MS'];
  const platforms = { twitch: 'Twitch', tiktok: 'TikTok', youtube: 'YouTube', kick: 'Kick', facebook: 'Facebook', instagram: 'Instagram', rumble: 'Rumble' };
  const kinds = [...Object.keys(platforms), 'x', 'other'];
  const copy = (o) => JSON.parse(JSON.stringify(o));
  const obj = (v) => (v && typeof v === 'object' ? v : {});

  // Takes the known keys of `def`, keeping a saved value only when it is the right kind.
  function pick(def, saved) {
    const out = {};
    for (const [k, d] of Object.entries(def)) {
      const v = obj(saved)[k];
      if (typeof d === 'object') out[k] = pick(d, v);
      else if (typeof v !== typeof d) out[k] = d;
      else if (typeof d === 'string' && HEX.test(d)) out[k] = HEX.test(v) ? v.toLowerCase() : d;
      else out[k] = v;
    }
    return out;
  }
  const OLD = { bg: '#16171b', text: '#e8e9ec', time: '#9a9ea8' }; // defaults before 0.5.0
  const BOX = '#2b2d35'; // the box a stat number sits on
  function oneAccount(v) {
    const a = pick(account, v);
    if (!/^[\w-]{1,40}$/.test(a.id) || !kinds.includes(a.platform)) return null;
    if (!platforms[a.platform] && !/^https:\/\//i.test(a.channel)) return null;
    a.channel = a.channel.slice(0, 300);
    a.nick = a.nick.trim().slice(0, 40);
    a.words = a.words.slice(0, 4000);
    if (!HEX.test(a.color)) a.color = '';
    if (!HEX.test(a.bg)) a.bg = '';
    a.every = Math.min(60, Math.max(5, Math.round(a.every) || account.every));
    return a;
  }
  const raw0 = (v) => (v && typeof v === 'object' ? v : {});
  // Saved settings can be old, partial or damaged; this always returns a complete set.
  function sanitize(saved) {
    const { layout, boards, pinKeep, actOff, boxHide, boxOpen, tabs, themes, livePick, liveHidden, liveNames, liveTags, modLinks, modHidden, accounts, todayShow, cardHidden, raidFirst, raidNever, watchList, watchHide, giftPer, giftLong, sendTo, tiktokHide, statsShow, activityHide, commands, commandsOff, infoPresets, ...plain } = defaults;
    const s = pick(plain, saved);
    // Once, move colors nobody changed to the new defaults. Chosen colors stay.
    if (obj(saved).lookVersion !== 2) for (const [k, v] of Object.entries(OLD)) if (s.colors[k] === v) s.colors[k] = defaults.colors[k];
    s.lookVersion = 2;
    if (!/^https:\/\/[^\s"<>\\]{3,290}$/i.test(s.shopUrl)) s.shopUrl = '';
    if (!['main', 'all'].includes(s.raidEnd)) s.raidEnd = 'main';
    if (!['small', 'big'].includes(s.avatarSize)) s.avatarSize = 'small';
    { // gift alerts: each choice from its own list
      const one = (k, list) => { if (!list.includes(s[k])) s[k] = defaults[k]; };
      one('giftFx', ['all', 'off']); one('actMulti', ['many', 'one']); one('boxFit', ['even', 'fill']); one('fxLive', ['light', 'full', 'off']); one('splitDir', ['auto', 'side', 'stack']); s.uiZoom = Math.min(150, Math.max(60, Math.round(Number(s.uiZoom) / 5) * 5 || 100)); s.uiAuto = s.uiAuto !== false; one('giftStyle', ['match', 'burst', 'spot', 'rain', 'fireworks', 'fly', 'splash', 'hearts', 'balloons', 'shock', 'warp']);
      one('giftWhich', ['all', 'big']); one('giftKinds', ['all', 'tiktok']); one('giftLen', ['short', 'long']); one('giftSoundFor', ['all', 'big']);
      one('giftTone', ['bleep', 'bloop', 'coin', 'chime', 'bell', 'pop']); one('giftLongTone', ['fanfare', 'levelup', 'jackpot', 'sparkle', 'bigbell', 'twice']);
      s.giftVolume = Math.min(100, Math.max(0, Math.round(s.giftVolume) || 0));
      // Gift alerts per account: { accountId: { fx: '' | 'off' | style, tone: '' | 'off' | sound } }. '' means the same as the main setting.
      s.giftLong = {};
      for (const k of Object.keys(giftLong)) { const v = Number(obj(obj(saved).giftLong)[k]); s.giftLong[k] = Number.isFinite(v) ? Math.max(0, Math.min(1000000, Math.round(v))) : giftLong[k]; }
      s.giftPer = {};
      for (const [id, v] of Object.entries(obj(obj(saved).giftPer)).slice(0, 50)) {
        if (id.length > 100) continue;
        const w = obj(v), word = (x) => (typeof x === 'string' && /^[a-z]{0,12}$/.test(x) ? x : '');
        const fx = word(w.fx), tone = word(w.tone), long = word(w.long);
        if (fx || tone || long) s.giftPer[id] = { fx, tone, long };
      }
    }
    { // Live now and the watch list: people picked by hand, { p, name, pin }
      const W = ['twitch', 'kick', 'youtube', 'tiktok'], one = (k, list) => { if (!list.includes(s[k])) s[k] = defaults[k]; };
      one('watchStrip', ['off', 'left', 'right', 'top', 'bottom']); one('watchSize', ['small', 'medium', 'large']); one('watchShow', ['all', 'following', 'mine']); one('watchEvery', [1, 2, 5]);
      const seen = new Set();
      s.watchList = (Array.isArray(obj(saved).watchList) ? obj(saved).watchList : []).map(obj)
        .filter((w) => W.includes(w.p) && typeof w.name === 'string' && /^[^\s<>"]{1,100}$/.test(w.name.trim()))
        .map((w) => ({ p: w.p, name: w.name.trim(), pin: w.pin === true }))
        .filter((w) => { const k = w.p + ':' + w.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 100);
      s.watchHide = (Array.isArray(obj(saved).watchHide) ? obj(saved).watchHide : []).filter((k) => typeof k === 'string' && /^[a-z]+:[^\s]{1,100}$/.test(k)).slice(0, 200);
    }
    { const m = obj(obj(saved).endMap); s.endMap = {}; for (const [k, v] of Object.entries(m).slice(0, 40)) if (typeof v === 'string' && k.length < 100 && v.length < 200) s.endMap[k] = v; }
    { // Raid Random: every choice from its own list, numbers whole and not negative
      const r = s.raidPrefs, d = defaults.raidPrefs, one = (k, list) => { if (!list.includes(r[k])) r[k] = d[k]; };
      one('viewers', ['near', 'range']); one('category', ['first', 'mine', 'any']); one('language', ['first', 'mine', 'any']);
      one('minLive', [0, 15, 30, 60]); one('repeatDays', [0, 7, 30]); one('pick', ['random', 'closest']);
      one('before', [0, 10, 30, 60]); one('wait', ['wait', 'button']); one('endAfter', [0, 5, 15, 30]);
      for (const k of ['vMin', 'vMax', 'fMin', 'fMax']) r[k] = Math.min(1e9, Math.max(0, Math.round(r[k]) || 0));
      const names = (v) => [...new Set((Array.isArray(v) ? v : []).filter((x) => typeof x === 'string').map((x) => x.trim().toLowerCase().replace(/^@/, '')).filter((x) => /^[a-z0-9_]{1,25}$/.test(x)))].slice(0, 50);
      s.raidFirst = names(obj(saved).raidFirst); s.raidNever = names(obj(saved).raidNever);
    }
    if (!['boxes', 'scoreboard', 'switcher', 'rows'].includes(s.boxLayout)) s.boxLayout = 'boxes';
    if (!['bottom', 'top'].includes(s.chatDir)) s.chatDir = 'bottom';
    s.pointsName = s.pointsName.trim().slice(0, 30) || 'Channel Points';
    if (![0, 1, 7, 30, 90, 365].includes(s.historyDays)) s.historyDays = 30;
    { const T = ['classic', 'neon', 'ember', 'forest', 'aurora', 'arcade', 'daylight', 'spotlight', 'galaxy', 'lava', 'synth', 'fireflies', 'midnight', 'rosegold', 'candy', 'mono', 'sunset', 'royal', 'toxic', 'ice', 'peach', 'snow', 'borealis', 'ocean', 'embers', 'sakura', 'bokeh', 'coderain', 'mine']; if (!T.includes(s.theme)) s.theme = 'classic'; if (!T.includes(s.themeLive)) s.themeLive = ''; }
    s.adLength = Math.min(180, Math.max(30, Math.round(s.adLength / 30) * 30 || 90));
    if (!['stream', 'keep', '30', '60', '120', '300', '600', '900', '1200', '1800'].includes(s.pinTime)) s.pinTime = 'stream';
    { const k = obj(obj(saved).pinKeep); s.pinKeep = {}; for (const [id, m] of Object.entries(k).slice(0, 20)) if (typeof m === 'string' && m.length < 100) s.pinKeep[id] = m; }
    s.todayShow = Array.isArray(obj(saved).todayShow) ? saved.todayShow.filter((x) => typeof x === 'string').slice(0, 10) : [...todayShow];
    if (!fonts.includes(s.font)) s.font = defaults.font;
    s.filterWords = s.filterWords.slice(0, 4000);
    { // tabs: every known tab once, in the saved order; chat can never be hidden
      s.boards = MCH.layCore ? MCH.layCore.boards(obj(saved).boards) : [];
      s.layout = MCH.layCore ? MCH.layCore.sanitize(obj(saved).layout) : { on: false, t: null, hide: [], lock: false };
      s.clip.len = [0, 15, 30, 60, 120, 300].includes(s.clip.len) ? s.clip.len : 0;
      s.clip.vdir = /^[a-z]:\\[^<>"|?*\u0000-\u001f]{0,220}$/i.test(s.clip.vdir) && !/(^|\\)\.\.(\\|$)/.test(s.clip.vdir) ? s.clip.vdir : '';
      if (!['day', 'game', 'none'].includes(s.clip.sort)) s.clip.sort = 'day';
      s.clip.dir = /^[a-z]:\\[^<>"|?*\u0000-\u001f]{0,220}$/i.test(s.clip.dir) && !/(^|\\)\.\.(\\|$)/.test(s.clip.dir) ? s.clip.dir : '';
      const base = defaults.tabs.order, all = [...base, ...s.boards.map((b) => b.id)], t = obj(raw0(saved).tabs);
      const order = (Array.isArray(t.order) ? t.order : []).filter((k) => all.includes(k));
      s.tabs = { order: [...new Set(order.concat(all))], hide: (Array.isArray(t.hide) ? t.hide : []).filter((k) => all.includes(k) && k !== 'chat'), names: {}, style: ['both', 'icons', 'text'].includes(t.style) ? t.style : 'both', where: ['top', 'bottom'].includes(t.where) ? t.where : 'top', start: ['chat', 'activity'].includes(t.start) ? t.start : 'chat' };
      for (const k of base) { const n = obj(t.names)[k]; if (typeof n === 'string' && n.trim()) s.tabs.names[k] = n.trim().slice(0, 16); }
    }
    s.size = Math.min(28, Math.max(10, Math.round(s.size) || defaults.size));
    s.obsPort = Number.isInteger(s.obsPort) && s.obsPort > 0 && s.obsPort < 65536 ? s.obsPort : defaults.obsPort;
    const raw = obj(saved);
    const names = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 100) : []);
    const texts = (v) => Object.fromEntries(Object.entries(Array.isArray(v) ? {} : obj(v)).filter(([, t]) => typeof t === 'string' && t.trim()).slice(0, 100).map(([k, t]) => [k, t.trim().slice(0, 40)]));
    Object.assign(s, { livePick: names(raw.livePick), liveHidden: names(raw.liveHidden), liveNames: texts(raw.liveNames), liveTags: texts(raw.liveTags), modHidden: names(raw.modHidden), boxHide: names(raw.boxHide), boxOpen: names(raw.boxOpen), tiktokHide: names(raw.tiktokHide), cardHidden: names(raw.cardHidden), sendTo: names(raw.sendTo), commandsOff: names(raw.commandsOff) });
    s.activityHide = Array.isArray(raw.activityHide) ? names(raw.activityHide) : [...activityHide];
    // Activity per platform. Before 0.11.1 kinds were hidden for every platform at once.
    s.actOff = Array.isArray(raw.actOff) ? names(raw.actOff) : s.activityHide.flatMap((k) => Object.entries({ twitch: 'follows subs gifts raids points other', tiktok: 'follows subs gifts shares likes joins', kick: 'follows subs gifts raids points', youtube: 'follows subs gifts' }).filter(([, kinds]) => kinds.split(' ').includes(k)).map(([p]) => p + '.' + k));
    if (!['cards', 'compact', 'big'].includes(s.actLook)) s.actLook = 'cards';
    if (!['top', 'bottom'].includes(s.actOrder)) s.actOrder = 'top';
    if (!['big', 'all'].includes(s.actSoundFor)) s.actSoundFor = 'big';
    if (!['chime', 'bell', 'pop'].includes(s.actTone)) s.actTone = 'chime';
    s.actVolume = Math.min(100, Math.max(0, Math.round(s.actVolume)));
    for (const [p, kinds] of Object.entries(s.actSounds)) for (const v of Object.values(kinds)) {
      if (!(TONES.includes(v.tone) || (p !== 'all' && v.tone === 'same'))) v.tone = p === 'all' ? 'chime' : 'same';
      v.vol = Math.min(100, Math.max(0, Math.round(v.vol) || 0));
    }
    s.actDays = [1, 3, 7, 14, 30].includes(s.actDays) ? s.actDays : 7;
    s.actThankText = (s.actThankText.trim() || defaults.actThankText).slice(0, 300);
    for (const k of ['bits', 'diamonds', 'gifted', 'raid', 'money']) s.actBig[k] = Math.max(0, Math.min(1000000, Math.round(s.actBig[k])));
    const seen = new Set();
    s.commands = (Array.isArray(raw.commands) && MCH.commandCore ? raw.commands : []).map((x) => MCH.commandCore.sanitize(x)).filter((x) => x && !seen.has(x.name) && seen.add(x.name)).slice(0, 200);
    s.infoPresets = (Array.isArray(raw.infoPresets) ? raw.infoPresets : []).filter((p) => p && ['name', 'title', 'tags', 'language', 'game', 'gameId'].every((k) => typeof p[k] === 'string') && p.name.trim()).slice(0, 20).map((p) => ({ name: p.name.trim().slice(0, 40), title: p.title.slice(0, 140), tags: p.tags.slice(0, 300), language: p.language.slice(0, 10), game: p.game.slice(0, 100), gameId: p.gameId.slice(0, 20), branded: !!p.branded, labels: names(p.labels) }));
    for (const k of Object.keys(s.colors.bgs)) s.colors.bgs[k] = HEX.test(s.colors.bgs[k]) ? s.colors.bgs[k].toLowerCase() : '';
    s.statsShow = Array.isArray(raw.statsShow) ? names(raw.statsShow) : [...statsShow];
    s.modLinks = (Array.isArray(raw.modLinks) ? raw.modLinks : []).filter((l) => l && typeof l.name === 'string' && l.name.trim() && typeof l.url === 'string' && /^https:\/\//i.test(l.url))
      .slice(0, 20).map((l) => ({ name: l.name.trim().slice(0, 40), url: l.url }));
    const ids = new Set();
    s.accounts = (Array.isArray(raw.accounts) ? raw.accounts : []).map(oneAccount).filter((a) => a && !ids.has(a.id) && ids.add(a.id)).slice(0, 40);
    const list = Array.isArray(obj(saved).themes) ? saved.themes : themes;
    s.themes = list.filter((t) => t && typeof t.name === 'string' && t.name.trim())
      .slice(0, 30).map((t) => ({ name: t.name.trim().slice(0, 40), colors: pick(defaults.colors, t.colors) }));
    return s;
  }

  // mine: the color picked for this one account, if any
  // The background behind one account's messages, or '' for the chat's own.
  const backOf = (acct, c, mine) => (HEX.test(mine || '') ? mine : (c.bgs && c.bgs[acct.platform]) || '');
  // Text colors that stay readable on it.
  function on(bg, c) { return c.auto ? { text: fit(c.text, bg, 9), time: fit(c.time, bg, 4.5) } : { text: c.text, time: c.time }; }
  function nameColor(m, c, mine) {
    const own = c.ownNames && HEX.test(m.color || '') ? m.color : null;
    const base = own || (HEX.test(mine || '') ? mine : null) || c.names[m.account.platform] || c.text;
    return c.auto ? fit(base, c.bg, 4.5) : base;
  }
  function resolved(c) {
    if (!c.auto) return { bg: c.bg, text: c.text, time: c.time, mod: c.mod };
    return { bg: c.bg, text: fit(c.text, c.bg, 9), time: fit(c.time, c.bg, 4.5), mod: c.mod };
  }
  // Stat numbers are lightened until they are readable on their box.
  const statColor = (c, k) => fit(c.stats[k], BOX, 4.5);
  const onBox = (color) => fit(color, BOX, 4.5);
  // What is on screen right now: a part must be on, and not hidden by clean mode.
  function visible(s) {
    const out = Object.assign({ accounts: true, search: true, gear: true, activity: true }, s.show);
    if (s.statsMode) out.today = true;
    if (s.clean) for (const [k, hide] of Object.entries(s.statsMode ? s.statsHide : s.cleanHide)) if (hide) out[k] = false;
    return out;
  }

  MCH.look = { TONES, SOUND_KINDS, SOUND_PLATS, HEX, contrast, fit, defaults, fonts, platforms, sanitize, nameColor, statColor, onBox, backOf, on, oneAccount, resolved, visible, copy };
})();
