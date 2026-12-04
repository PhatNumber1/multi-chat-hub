(function () {
  'use strict';
  // Gift alerts: a sound, an animation over the whole dock, and TikTok's own LIVE page in a window,
  // where TikTok plays its real gift animations. Only you see any of it; nothing reaches the stream.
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
  function kindFor(e, big) {
    const s = settings.giftStyle;
    if (s !== 'match' && STYLES[s]) return s;
    if (e.kind === 'subs') return 'balloons';
    const hit = MATCH.find(([re]) => re.test(String(e.thing || e.text || '')));
    return hit ? hit[1] : big ? 'fireworks' : 'burst';
  }
  const isGift = (e) => e.kind === 'gifts' || (e.kind === 'subs' && /^gifted/.test(e.text || ''));
  const PIC = /^https:\/\/[^\s"<>\\]{8,800}$/;
  const emojiFor = (e) => e.emoji || (e.kind === 'subs' ? '⭐' : e.bits ? '💎' : e.money ? '💸' : '🎁');

  /* ---------- sound ---------- */

  let ac = null;
  const TONES = { bleep: ['Bleep', [[1046, 0, 'square', 0.09], [1568, 0.07, 'square', 0.12]]], bloop: ['Bloop', [[330, 0, 'sine', 0.25], [196, 0.12, 'sine', 0.3]]], coin: ['Coin', [[988, 0, 'square', 0.08], [1319, 0.08, 'square', 0.3]]],
    chime: ['Soft chime', [[880, 0, 'sine', 0.5], [1320, 0.12, 'sine', 0.5]]], bell: ['Bell', [[660, 0, 'sine', 1.2], [990, 0, 'sine', 1.2], [1320, 0.02, 'sine', 1.2]]], pop: ['Pop', [[520, 0, 'triangle', 0.4], [780, 0.06, 'triangle', 0.4]]] };
  function beep(big) {
    try {
      ac = ac || new AudioContext();
      if (ac.state === 'suspended') ac.resume();
      const vol = Math.min(1, Math.max(0, settings.giftVolume / 100));
      if (!vol) return;
      const tone = settings.giftTone, notes = (TONES[tone] || TONES.bleep)[1];
      for (const r of big ? [0, 0.32] : [0]) for (const [f, at, type, len] of notes) {
        const o = ac.createOscillator(), g = ac.createGain(), s = ac.currentTime + r + at;
        o.type = type;
        o.frequency.setValueAtTime(f * (r ? 1.26 : 1), s);
        if (tone === 'bloop') o.frequency.exponentialRampToValueAtTime(f * 1.9, s + len);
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
  const fewer = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.3 : 1);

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
    kind = kindFor(e, big);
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
    const animate = settings.giftFx === 'all' || (settings.giftFx === 'others' && !(a.platform === 'tiktok' && win.isOpen(a)));
    if (animate && (settings.giftWhich === 'all' || big) && !document.hidden) fresh = show(e, a, big);
    if (settings.giftSound && (settings.giftSoundFor === 'all' || big)) { if (fresh) beep(big); return true; }
    return false;
  }

  /* ---------- TikTok's own LIVE page in a window ---------- */

  // TikTok draws its real gift animations on its LIVE page, so this opens that page in its own window.
  const win = (() => {
    const open = new Map(), was = new Map();
    const handle = (a) => String((a.cfg && a.cfg.channel) || a.name || '').trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?tiktok\.com\/@?/i, '').split(/[/?#\s]/)[0];
    const urlOf = (a) => 'https://www.tiktok.com/@' + encodeURIComponent(handle(a)) + '/live';
    const mine = () => accounts.filter((a) => a.platform === 'tiktok' && !a.link && handle(a));
    const wanted = (a) => !settings.ttWinSkip.includes(a.id);
    const isOpen = (a) => { const w = open.get(a.id); return !!(w && !w.closed); };
    function show(a) {
      if (isOpen(a)) { try { open.get(a.id).focus(); } catch { /* fine */ } return true; }
      // Kept linked to the dock, so the dock can close it again when the stream ends.
      const w = window.open(urlOf(a), 'mchTikTokLive' + String(a.id).replace(/\W/g, ''), 'width=430,height=780');
      if (!w) return false;
      open.set(a.id, w);
      return true;
    }
    function hide(a) { const w = open.get(a.id); try { if (w && !w.closed) w.close(); } catch { /* fine */ } open.delete(a.id); }
    function hideAll() { for (const a of mine()) hide(a); }
    // By itself: opens when that TikTok account goes live, closes when it ends.
    function tick() {
      for (const a of mine()) {
        const live = a.viewers != null, before = was.get(a.id);
        was.set(a.id, live);
        if (settings.ttWindow !== 'auto' || !wanted(a) || a.demo) continue; // demo accounts are made up
        if (live && !before) show(a);
        if (!live && before) hide(a);
      }
    }
    setInterval(tick, 3000);
    return { show, hide, hideAll, isOpen, mine, handle, urlOf, wanted, tick };
  })();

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
    const sample = (name, thing, coins, big, emoji) => el('button', { type: 'button', on: { click: () => { const a = accounts.find((x) => x.platform === 'tiktok') || accounts[0] || { platform: 'tiktok', id: 'test', name: 'TikTok' }; const e = { kind: 'gifts', acct: a.id + 'test', who: 'Test viewer', thing, text: 'sent ' + thing + (coins ? ' (' + coins.toLocaleString() + ' coins)' : ''), coins, emoji }; now0 = null; show(e, a, big); if (settings.giftSound) beep(big); } } }, emoji + ' ' + name);
    const gift = section('Gift alerts',
      el('p', { class: 'dim' }, 'When someone sends a gift, bits, gifted subs or a Super Chat: a sound so you know to look, and an animation over the whole dock. Only you see it.'),
      pick('Animation', 'giftFx', { others: 'Every account, except TikTok while its LIVE window is open', all: 'Every account, TikTok too', off: 'Off' }),
      pick('Style', 'giftStyle', STYLES),
      el('p', { class: 'dim' }, 'Match the gift picks by name: Jet and Rocket fly by, Whale splashes, Rose and Heart float hearts, Lion gets the spotlight, Universe goes to warp speed, coins and bits rain, and big gifts get fireworks.'),
      pick('For', 'giftWhich', { all: 'Every gift', big: 'Only big gifts (your Big alerts numbers)' }),
      pick('Counts as a gift', 'giftKinds', { all: 'TikTok and Kick gifts, gifted subs, bits, Super Chats', tiktok: 'Only TikTok gifts' }),
      pick('How long', 'giftLen', { short: 'Short (2.5 seconds)', long: 'Long (4 seconds)' }),
      el('div', { class: 'row left' }, sample('Rose', 'Rose', 1, false, '🌹'), sample('Jet', 'Jet', 4888, true, '✈️'), sample('Whale', 'Whale diving', 2150, true, '🐋'), sample('Lion', 'Lion', 29999, true, '🦁'), sample('Universe', 'Universe', 44999, true, '🪐')),
      el('h4', {}, 'Sound'),
      check('Play a sound for gifts', 'giftSound'),
      pick('Sound for', 'giftSoundFor', { all: 'Every gift', big: 'Only big gifts' }),
      pick('Sound', 'giftTone', Object.fromEntries(Object.entries(TONES).map(([k, v]) => [k, v[0]])), () => beep(false)),
      el('label', {}, 'Volume', vol),
      el('p', { class: 'dim' }, 'Big gifts play it twice, a little higher. Gift spam stacks into one animation that counts up, with one sound. The Activity sound still covers follows, subs and raids.'));

    const list = win.mine();
    const rows = list.map((a) => {
      const c = el('input', { type: 'checkbox', checked: win.wanted(a) });
      c.addEventListener('change', () => { settings.ttWinSkip = settings.ttWinSkip.filter((x) => x !== a.id).concat(c.checked ? [] : [a.id]); save(); if (!c.checked) win.hide(a); });
      return el('div', { class: 'ttwRow' }, el('label', { class: 'check' }, c, label(a) + ' (@' + win.handle(a) + ')'),
        el('button', { type: 'button', on: { click: () => { if (win.isOpen(a)) win.hide(a); else if (!win.show(a)) toast('OBS did not open the window.'); MCH.app.renderPanel(); } } }, win.isOpen(a) ? 'Close' : 'Open now'));
    });
    const tt = section('TikTok LIVE window',
      el('p', { class: 'dim' }, 'TikTok’s own LIVE page in a window of its own, where TikTok plays its real gift animations, the same ones your viewers see. The dock cannot copy those animations, so this shows TikTok’s page itself.'),
      pick('Open', 'ttWindow', { auto: 'By itself when a TikTok account goes live, and close when it ends', manual: 'Only when I press Open now', off: 'Never (saves computer power)' }, () => { if (settings.ttWindow === 'off') win.hideAll(); MCH.app.renderPanel(); }),
      ...(list.length ? rows : [el('p', { class: 'dim' }, 'Add a TikTok account first.')]),
      el('p', { class: 'dim' }, 'While it is open it plays your stream’s video, so it uses extra internet and computer power: set Open to Never to turn it off. It runs a few seconds behind. Click the speaker on TikTok’s page once so you do not hear yourself. If TikTok asks, sign in there yourself.'));
    return [gift, tt];
  }

  MCH.gifts = { onEvent, sections, show, beep, kindFor, win, STYLES, TONES };
})();
