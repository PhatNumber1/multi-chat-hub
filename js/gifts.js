(function () {
  'use strict';
  // Gift alerts: a sound and an animation over the whole dock. Only you see any of it; nothing reaches the stream.
  const { el, settings } = MCH;
  const { accounts, label, section, toast } = MCH.app;

  /* ---------- which animation ---------- */

  const STYLES = {
    match: ['Match the gift', 'Picks the one that fits each gift'], burst: ['Gift burst', 'Glow and confetti from the middle'], spot: ['Spotlight', 'The dock dims, their name in lights'],
    rain: ['Coin rain', 'Gold coins pour down'], fireworks: ['Fireworks', 'Rockets go up and burst'], fly: ['Fly-by', 'The gift zooms across with a trail'],
    splash: ['Splash', 'A wave rises and the gift jumps out'], hearts: ['Hearts', 'Hearts float up everywhere'], balloons: ['Balloons', 'A bunch of balloons rise'],
    shock: ['Shockwave', 'Rings blast out and the dock shakes'], warp: ['Warp speed', 'Stars streak past into space'],
  };
  const MATCH = [[/jet|plane|rocket|airplane|helicopter|ufo/i, 'fly'], [/whale|dolphin|fish|shark|ocean|mermaid|swan|duck/i, 'splash'], [/rose|heart|love|kiss|hug/i, 'hearts'],
    [/lion|crown|king|queen|throne|castle|trophy/i, 'spot'], [/universe|galaxy|planet|star|meteor|space|moon/i, 'warp'], [/firework|party|celebrat|confetti|cake/i, 'fireworks'],
    [/balloon/i, 'balloons'], [/coin|money|gold|treasure|diamond|gem|bits?\b|super chat|sticker/i, 'rain'], [/lightning|thunder|dragon|car\b|motorcycle|bomb/i, 'shock']];
  // This account's own choices, or the main ones. fx/tone: '' = same as the main setting, 'off', or a style/sound.
  const per = (a) => (a && settings.giftPer && settings.giftPer[a.id]) || { fx: '', tone: '' };
  function kindFor(e, big, a) {
    const own = per(a).fx, s = own && own !== 'off' && STYLES[own] ? own : settings.giftStyle;
    if (s !== 'match' && STYLES[s]) return s;
    if (e.kind === 'subs') return 'balloons';
    const hit = MATCH.find(([re]) => re.test(String(e.thing || e.text || '')));
    return hit ? hit[1] : big ? 'fireworks' : 'burst';
  }
  // Over your amounts, a gift gets the long sound.
  function isLong(e) {
    const L = settings.giftLong || {}, over = (v, at) => at > 0 && (Number(v) || 0) >= at;
    return over(e.coins, L.diamonds) || over(e.bits, L.bits) || over(e.subs, L.gifted) || over(e.money, L.money);
  }
  const isGift = (e) => e.kind === 'gifts' || (e.kind === 'subs' && /^gifted/.test(e.text || ''));
  const PIC = /^https:\/\/[^\s"<>\\]{8,800}$/;
  const emojiFor = (e) => e.emoji || (e.kind === 'subs' ? '⭐' : e.bits ? '💎' : e.money ? '💸' : '🎁');

  /* ---------- sound ---------- */

  let ac = null;
  const TONES = { bleep: ['Bleep', [[1046, 0, 'square', 0.09], [1568, 0.07, 'square', 0.12]]], bloop: ['Bloop', [[330, 0, 'sine', 0.25], [196, 0.12, 'sine', 0.3]]], coin: ['Coin', [[988, 0, 'square', 0.08], [1319, 0.08, 'square', 0.3]]],
    chime: ['Soft chime', [[880, 0, 'sine', 0.5], [1320, 0.12, 'sine', 0.5]]], bell: ['Bell', [[660, 0, 'sine', 1.2], [990, 0, 'sine', 1.2], [1320, 0.02, 'sine', 1.2]]], pop: ['Pop', [[520, 0, 'triangle', 0.4], [780, 0.06, 'triangle', 0.4]]] };
  // Longer sounds, for gifts over your amounts (such as 1,000 diamonds or 2 gifted subs).
  const note = (list, type, step, last) => list.map((f, i) => [f, i * step, type, i === list.length - 1 ? last : step + 0.04]);
  const LONGS = { fanfare: ['Fanfare', note([523, 659, 784, 1047], 'triangle', 0.15, 0.8)], levelup: ['Level up', note([523, 659, 784, 1047, 1319, 1568], 'square', 0.09, 0.5)],
    jackpot: ['Jackpot', note([988, 1319, 988, 1319, 988, 1319, 1568], 'square', 0.1, 0.6)], sparkle: ['Sparkle', note([1760, 1568, 1319, 1568, 1760, 2093], 'sine', 0.1, 0.9)],
    bigbell: ['Big bell', [[440, 0, 'sine', 2.2], [660, 0, 'sine', 2.2], [880, 0.01, 'sine', 2], [1320, 0.02, 'sine', 1.6]]], twice: ['Short sound twice, higher', null] };
  // long: a gift over your amounts. pickTone / pickLong: this account's own sounds, if it has them.
  function beep(long, pickTone, pickLong) {
    try {
      ac = ac || new AudioContext();
      if (ac.state === 'suspended') ac.resume();
      const vol = Math.min(1, Math.max(0, settings.giftVolume / 100));
      if (!vol) return;
      const tone = TONES[pickTone] ? pickTone : settings.giftTone;
      const L = long ? LONGS[LONGS[pickLong] ? pickLong : settings.giftLongTone] || LONGS.fanfare : null;
      const notes = L && L[1] ? L[1] : (TONES[tone] || TONES.bleep)[1];
      const repeats = L && !L[1] ? [0, 0.32] : [0];
      for (const r of repeats) for (const [f, at, type, len] of notes) {
        const o = ac.createOscillator(), g = ac.createGain(), s = ac.currentTime + r + at;
        o.type = type;
        o.frequency.setValueAtTime(f * (r ? 1.26 : 1), s);
        if (tone === 'bloop' && !(L && L[1])) o.frequency.exponentialRampToValueAtTime(f * 1.9, s + len);
        g.gain.setValueAtTime(0.0001, s);
        g.gain.exponentialRampToValueAtTime((type === 'square' ? 0.08 : 0.25) * vol, s + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, s + len);
        o.connect(g).connect(ac.destination);
        o.start(s);
        o.stop(s + len + 0.05);
      }
    } catch { /* no sound here */ }
  }

  /* ---------- the animation over the whole dock ---------- */

  const layer = el('div', { id: 'giftFx', 'aria-hidden': 'true', hidden: true });
  const cv = el('canvas'), flash = el('div', { class: 'gfFlash' }), icon = el('div', { class: 'gfGift' }), who = el('div', { class: 'gfWho' }), what = el('div', { class: 'gfWhat' }), from = el('div', { class: 'gfFrom' });
  const card = el('div', { class: 'gfCard' }, icon, who, what, from);
  layer.append(cv, flash, card);
  document.body.append(layer);
  const ctx = cv.getContext('2d');
  const FLASH = { burst: 'f-burst', spot: 'f-spot', rain: 'f-gold', fireworks: 'f-night', fly: 'f-sky', splash: 'f-sea', hearts: 'f-pink', balloons: 'f-sky', shock: 'f-white', warp: 'f-space' };
  const MOVE = { fly: 'm-fly', splash: 'm-rise', balloons: 'm-rise' };
  const COLORS = ['#ffd479', '#fe2c55', '#25f4ee', '#a78bfa', '#86efac', '#fff'];
  const rnd = (a, b) => a + Math.random() * (b - a);
  let parts = [], raf = 0, endAt = 0, t0 = 0, len = 2600, kind = 'burst', now0 = null;
  // Fewer bits while you stream or record, none if OBS was missing frames (MCH.perf in motion.js).
  const fewer = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.3 : 1) * (MCH.perf ? MCH.perf.particles() : 1);

  function spawn(k, big) {
    const W = cv.width, H = cv.height, n = (big ? 2 : 1) * fewer(), cx = W / 2, cy = H * 0.42;
    const add = (o) => { if (parts.length < 900) parts.push(Object.assign({ vx: 0, vy: 0, g: 0, fade: 0.006, life: 1, rot: 0, vr: 0, r: 5, c: '#fff', d: 'rect' }, o)); };
    const many = (count, fn) => { for (let i = 0; i < Math.round(count * n); i++) fn(i); };
    if (k === 'burst') many(120, (i) => { const a = rnd(0, 6.3), s = rnd(3, 9 + 4 * n); add({ x: cx, y: cy, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 3, g: 0.22, r: rnd(3, 7), c: COLORS[i % 6], vr: rnd(-0.3, 0.3) }); });
    if (k === 'spot') many(40, () => { const a = rnd(0, 6.3), d = rnd(60, 150); add({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, vx: Math.cos(a) * 0.4, vy: Math.sin(a) * 0.4, r: rnd(1.5, 3.5), c: '#fff7c2', d: 'dot', fade: 0.008, tw: rnd(0, 6) }); });
    if (k === 'rain') many(90, () => add({ x: rnd(0, W), y: rnd(-H, 0), vy: rnd(3, 7), r: rnd(6, 11), d: 'coin', fade: 0 }));
    if (k === 'fireworks') many(3, (i) => add({ x: rnd(W * 0.15, W * 0.85), y: H + 10, vy: -rnd(H / 70, H / 55), r: 2.5, c: COLORS[i % 5], d: 'dot', fade: 0, rocket: rnd(H * 0.15, H * 0.45), delay: i * 14 }));
    if (k === 'fly') add({ d: 'trail', fade: 0 });
    if (k === 'splash') { add({ d: 'wave', fade: 0 }); many(70, (i) => add({ x: cx + rnd(-60, 60), y: H * 0.62, vx: rnd(-4, 4), vy: -rnd(5, 12), g: 0.3, r: rnd(2, 5), c: i % 2 ? '#7dd3fc' : '#e0f2fe', d: 'dot', fade: 0.008, delay: 22 })); }
    if (k === 'hearts') many(45, (i) => add({ x: rnd(0, W), y: H + rnd(0, H * 0.6), vy: -rnd(1.5, 3.5), r: rnd(9, 18), c: ['#fb7185', '#f472b6', '#fda4af', '#e11d48'][i % 4], d: 'heart', fade: 0.004, wob: rnd(0, 6) }));
    if (k === 'balloons') many(14, (i) => add({ x: rnd(20, W - 20), y: H + rnd(20, 260), vy: -rnd(2.2, 3.6), r: rnd(16, 24), c: ['#f87171', '#facc15', '#60a5fa', '#34d399', '#c084fc'][i % 5], d: 'balloon', fade: 0, wob: rnd(0, 6) }));
    if (k === 'shock') { many(3, (i) => add({ x: cx, y: cy, r: 10, d: 'ring', fade: 0.016, grow: 9 + i * 2, delay: i * 9, c: i % 2 ? '#ffd479' : '#fff' })); many(50, () => { const a = rnd(0, 6.3), s = rnd(6, 14); add({ x: cx, y: cy, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: rnd(2, 4), c: '#fff', d: 'dot', fade: 0.02 }); }); }
    if (k === 'warp') many(160, (i) => add({ x: cx, y: cy, a: rnd(0, 6.3), s: rnd(0.5, 2), dist: rnd(0, 40), d: 'streak', fade: 0, c: i % 7 ? '#e0e7ff' : '#a78bfa' }));
  }
  function heart(x, y, r) { ctx.beginPath(); ctx.moveTo(x, y + r * 0.35); ctx.bezierCurveTo(x - r, y - r * 0.4, x - r * 0.5, y - r, x, y - r * 0.45); ctx.bezierCurveTo(x + r * 0.5, y - r, x + r, y - r * 0.4, x, y + r * 0.35); ctx.fill(); }
  function frame(now) {
    const W = cv.width, H = cv.height, p01 = Math.min(1, (now - t0) / len), born = [];
    ctx.clearRect(0, 0, W, H);
    for (const p of parts) {
      if (p.delay > 0) { p.delay--; continue; }
      if (p.d === 'streak') { p.s *= 1.06; p.dist += p.s; p.x = W / 2 + Math.cos(p.a) * p.dist; p.y = H * 0.42 + Math.sin(p.a) * p.dist; if (p.dist > Math.max(W, H)) p.life = 0; } else { p.x += p.vx; p.y += p.vy; p.vy += p.g; p.rot += p.vr; }
      if (p.rocket && p.y <= p.rocket) { p.life = 0; for (let i = 0; i < 60; i++) { const a = rnd(0, 6.3), s = rnd(1.5, 5); born.push({ x: p.x, y: p.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: 0.07, r: 2.2, c: p.c, d: 'dot', fade: 0.012, life: 1, rot: 0, vr: 0 }); } }
      if (p.wob != null) { p.wob += 0.05; p.x += Math.sin(p.wob) * 0.6; }
      if (p.d === 'ring') { p.r += p.grow; p.grow *= 0.96; }
      p.life -= p.fade;
      if (p.d === 'coin' && p.y > H + 20) p.life = 0;
      if ((p.d === 'heart' || p.d === 'balloon') && p.y < -60) p.life = 0;
      if (p.d === 'wave' || p.d === 'trail') p.life = p01 < 1 ? 1 : 0;
      const al = Math.max(0, Math.min(1, p.life));
      ctx.save();
      ctx.globalAlpha = al; ctx.fillStyle = p.c; ctx.strokeStyle = p.c;
      if (p.d === 'rect') { ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); }
      else if (p.d === 'dot') { if (p.tw != null) ctx.globalAlpha = al * (0.5 + 0.5 * Math.sin(now / 120 + p.tw)); ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); }
      else if (p.d === 'coin') { ctx.translate(p.x, p.y); ctx.fillStyle = '#ffc93c'; ctx.beginPath(); ctx.ellipse(0, 0, p.r, p.r * Math.abs(Math.cos(now / 160 + p.x)) + 1, 0, 0, 7); ctx.fill(); ctx.strokeStyle = '#b8860b'; ctx.stroke(); }
      else if (p.d === 'heart') heart(p.x, p.y, p.r);
      else if (p.d === 'balloon') { ctx.beginPath(); ctx.ellipse(p.x, p.y, p.r * 0.8, p.r, 0, 0, 7); ctx.fill(); ctx.globalAlpha = al * 0.5; ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.moveTo(p.x, p.y + p.r); ctx.quadraticCurveTo(p.x + 6, p.y + p.r + 20, p.x, p.y + p.r + 40); ctx.stroke(); ctx.globalAlpha = al * 0.6; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(p.x - p.r * 0.3, p.y - p.r * 0.4, p.r * 0.15, p.r * 0.25, -0.5, 0, 7); ctx.fill(); }
      else if (p.d === 'ring') { ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.stroke(); }
      else if (p.d === 'streak') { ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(W / 2 + Math.cos(p.a) * (p.dist - p.s * 4), H * 0.42 + Math.sin(p.a) * (p.dist - p.s * 4)); ctx.stroke(); }
      else if (p.d === 'wave') { const top = H - (p01 < 0.5 ? p01 * 2 : 2 - p01 * 2) * H * 0.45; ctx.globalAlpha = 0.75; const gr = ctx.createLinearGradient(0, top, 0, H); gr.addColorStop(0, '#38bdf8'); gr.addColorStop(1, '#0c4a6e'); ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(0, H); for (let x = 0; x <= W; x += 8) ctx.lineTo(x, top + Math.sin(x / 30 + now / 180) * 10); ctx.lineTo(W, H); ctx.fill(); }
      else if (p.d === 'trail') { const r = icon.getBoundingClientRect(); for (let i = 0; i < 4; i++) born.push({ x: r.left + r.width / 2 + rnd(-10, 10), y: r.top + r.height / 2 + rnd(-10, 10), vx: rnd(-1, 1), vy: rnd(-1, 1), g: 0, r: rnd(2, 4), c: COLORS[i], d: 'dot', fade: 0.025, life: 1, rot: 0, vr: 0 }); }
      ctx.restore();
    }
    parts = parts.filter((p) => p.life > 0).concat(born);
    if (document.hidden) { stop(); return; }
    if (now < endAt || (parts.length && now < endAt + 2500)) raf = requestAnimationFrame(frame); else stop();
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; parts = []; ctx.clearRect(0, 0, cv.width, cv.height); layer.hidden = true; layer.className = ''; now0 = null; }
  function setWhat(text, x) { what.replaceChildren(text, x > 1 ? el('span', { class: 'gfX' }, '×' + x) : ''); }
  function setIcon(e) {
    const emoji = () => el('span', {}, emojiFor(e));
    icon.replaceChildren(PIC.test(e.pic || '') ? el('img', { alt: '', src: e.pic, on: { error: (ev) => ev.target.replaceWith(emoji()) } }) : emoji());
  }
  // Shows one gift. The same person sending the same gift again within a few seconds counts up instead.
  function show(e, a, big) {
    const key = [e.acct, e.who, e.thing || e.text].join('|'), t = performance.now();
    if (now0 && now0.key === key && t < endAt) {
      now0.x += Number(e.gifts) > 1 ? Number(e.gifts) : 1;
      setWhat('sent ' + (e.thing || 'gifts').replace(/^\d+ x /, ''), now0.x);
      spawn(kind, false);
      endAt = t + Math.min(len, 2200);
      return false;
    }
    len = settings.giftLen === 'long' ? 4000 : 2600;
    kind = kindFor(e, big, a);
    cv.width = innerWidth; cv.height = innerHeight;
    now0 = { key, x: 1 };
    setIcon(e);
    who.textContent = e.who || 'Someone';
    setWhat(e.text || 'sent a gift', 1);
    from.textContent = (MCH.look.platforms[a.platform] || a.platform) + ' · ' + label(a);
    flash.className = 'gfFlash ' + FLASH[kind];
    layer.hidden = false;
    layer.style.setProperty('--len', len + 'ms');
    layer.className = '';
    void layer.offsetWidth;
    layer.className = 'run ' + (MOVE[kind] || '');
    if (kind === 'shock') { document.body.classList.remove('gfShake'); void document.body.offsetWidth; document.body.classList.add('gfShake'); setTimeout(() => document.body.classList.remove('gfShake'), 600); }
    parts = []; t0 = t; endAt = t + len;
    spawn(kind, big);
    if (!raf) raf = requestAnimationFrame(frame);
    return true;
  }

  /* ---------- deciding, for each gift ---------- */

  // From the Activity feed, for every new alert. Returns true when it played the gift sound.
  function onEvent(a, e, big) {
    if (!isGift(e) || !a) return false;
    if (settings.giftKinds === 'tiktok' && a.platform !== 'tiktok') return false;
    let fresh = true;
    const animate = settings.giftFx === 'all';
    const own = per(a);
    if (animate && own.fx !== 'off' && (settings.giftWhich === 'all' || big) && !document.hidden) fresh = show(e, a, big);
    if (own.tone === 'off') return true; // sound off for this account: no gift sound, and no Activity sound either
    const long = isLong(e);
    if (settings.giftSound && (settings.giftSoundFor === 'all' || long)) { if (fresh) beep(long, own.tone, own.long); return true; }
    return false;
  }

  /* ---------- settings ---------- */

  function sections() {
    const save = () => MCH.saveSettings();
    const pick = (text, k, opts, after) => {
      const s = el('select', { 'aria-label': text }, ...Object.entries(opts).map(([v, t]) => el('option', { value: v, selected: String(settings[k]) === v }, Array.isArray(t) ? t[0] : t)));
      s.addEventListener('change', () => { settings[k] = s.value; save(); if (after) after(); });
      return el('label', {}, text, s);
    };
    const check = (text, k, after) => { const c = el('input', { type: 'checkbox', checked: !!settings[k] }); c.addEventListener('change', () => { settings[k] = c.checked; save(); if (after) after(); }); return el('label', { class: 'check' }, c, text); };
    const vol = el('input', { type: 'range', min: 0, max: 100, value: settings.giftVolume, 'aria-label': 'Gift sound volume' });
    vol.addEventListener('change', () => { settings.giftVolume = Number(vol.value); save(); beep(false); });
    // Each account can have its own animation and sound, or none.
    const setPer = (a, k, v) => {
      const cur = { ...per(a), [k]: v };
      if (cur.fx || cur.tone || cur.long) settings.giftPer = { ...settings.giftPer, [a.id]: cur };
      else { const rest = { ...settings.giftPer }; delete rest[a.id]; settings.giftPer = rest; }
      save();
    };
    const perPick = (a, k, text, opts, after) => {
      const s = el('select', { 'aria-label': text + ' for ' + label(a) }, el('option', { value: '', selected: !per(a)[k] }, 'Same as above'), el('option', { value: 'off', selected: per(a)[k] === 'off' }, 'Off'),
        ...Object.entries(opts).map(([v, t]) => el('option', { value: v, selected: per(a)[k] === v }, t[0])));
      s.addEventListener('change', () => { setPer(a, k, s.value); if (after) after(s.value); });
      return el('label', {}, text, s);
    };
    const acctRow = (a) => el('div', { class: 'gfAcct' }, el('div', { class: 'gfAcctName' }, MCH.app.logo(a.platform), el('b', {}, label(a))),
      el('div', { class: 'gfAcctPicks' }, perPick(a, 'fx', 'Animation', STYLES), perPick(a, 'tone', 'Short sound', TONES, (v) => { if (v !== 'off') beep(false, v); }),
        perPick(a, 'long', 'Long sound', LONGS, (v) => { if (v !== 'off') beep(true, per(a).tone, v); })));
    const amount = (text, k, step) => {
      const i = el('input', { type: 'number', min: 0, max: 1000000, step, value: settings.giftLong[k], 'aria-label': text });
      i.addEventListener('change', () => { settings.giftLong = { ...settings.giftLong, [k]: Math.max(0, Math.min(1000000, Math.round(Number(i.value) || 0))) }; i.value = settings.giftLong[k]; save(); });
      return el('label', {}, text, i);
    };
    const sample = (name, thing, coins, big, emoji) => el('button', { type: 'button', on: { click: () => { const a = accounts.find((x) => x.platform === 'tiktok') || accounts[0] || { platform: 'tiktok', id: 'test', name: 'TikTok' }; const e = { kind: 'gifts', acct: a.id + 'test', who: 'Test viewer', thing, text: 'sent ' + thing + (coins ? ' (' + coins.toLocaleString() + ' coins)' : ''), coins, emoji }; now0 = null; show(e, a, big); if (settings.giftSound) beep(big); } } }, name);
    const testLong = el('button', { type: 'button', on: { click: () => beep(true) } }, 'Hear long sound');
    const gift = section('Gift alerts',
      el('p', { class: 'dim' }, 'When someone sends a gift, bits, gifted subs or a Super Chat: a sound so you know to look, and an animation over the whole dock. Only you see it.'),
      pick('Animation', 'giftFx', { all: 'On', off: 'Off' }),
      pick('Style', 'giftStyle', STYLES),
      el('p', { class: 'dim' }, 'Match the gift picks by name: Jet and Rocket fly by, Whale splashes, Rose and Heart float hearts, Lion gets the spotlight, Universe goes to warp speed, coins and bits rain, and big gifts get fireworks.'),
      pick('For', 'giftWhich', { all: 'Every gift', big: 'Only big gifts (your Big alerts numbers)' }),
      pick('Counts as a gift', 'giftKinds', { all: 'TikTok and Kick gifts, gifted subs, bits, Super Chats', tiktok: 'Only TikTok gifts' }),
      pick('How long', 'giftLen', { short: 'Short (2.5 seconds)', long: 'Long (4 seconds)' }),
      el('div', { class: 'row left' }, sample('Test it', 'Rose', 1, false, '🎁'), sample('Test a big one', 'Lion', 29999, true, '🦁')),
      el('h4', {}, 'Sound'),
      check('Play a sound for gifts', 'giftSound'),
      pick('Sound for', 'giftSoundFor', { all: 'Every gift', big: 'Only gifts over the amounts below' }),
      pick('Short sound', 'giftTone', TONES, () => beep(false)),
      pick('Long sound', 'giftLongTone', LONGS, () => beep(true)),
      el('label', {}, 'Volume', vol),
      el('p', { class: 'dim' }, 'Gifts at or over these amounts play the long sound. Smaller ones play the short sound. Gifted subs counts Twitch, Kick and YouTube. 0 means never long.'),
      el('div', { class: 'gfAmounts' }, amount('TikTok diamonds', 'diamonds', 100), amount('Gifted subs', 'gifted', 1), amount('Twitch bits', 'bits', 100), amount('Super Chat / Kicks ($)', 'money', 1)),
      el('div', { class: 'row left' }, testLong),
      el('p', { class: 'dim' }, 'Gift spam stacks into one animation that counts up, with one sound. The Activity sound still covers follows, subs and raids.'),
      el('h4', {}, 'Each account'),
      ...(accounts.length ? accounts.map(acctRow) : [el('p', { class: 'dim' }, 'Add an account first.')]),
      el('p', { class: 'dim' }, 'Give each account its own animation and sounds, or turn any of them off for that account. Same as above uses the choices at the top. The gift still shows in Activity either way.'));

    return [gift];
  }

  MCH.gifts = { onEvent, sections, show, beep, kindFor, isLong, STYLES, TONES, LONGS };
})();
