(function () {
  'use strict';
  // Moving theme backgrounds: one canvas behind everything, about 30 frames a second,
  // nothing drawn while the dock is hidden, and off entirely when moving effects are switched off.
  const KINDS = ['spotlight', 'galaxy', 'lava', 'synth', 'fireflies', 'snow', 'borealis', 'ocean', 'embers', 'sakura', 'bokeh', 'coderain'];
  let kind = '', spec = null, cv = null, g = null, W = 0, H = 0, raf = 0, last = 0, t0 = performance.now();
  let mx = null, my = null, lastMove = 0, sparks = [], flash = 0, pulse = -1, shoot = null, nextShoot = 2000;
  const rnd = (a, b) => a + Math.random() * (b - a);
  let lastK = '', lastS = null;
  let stars = [], blobs = [], flies = [], bits = [], lanes = [];
  const GLYPHS = '0123456789ABCDEF<>/{}[]=+*#$%&';

  function layer() {
    if (cv) return;
    cv = document.createElement('canvas');
    cv.id = 'fxLayer';
    cv.setAttribute('aria-hidden', 'true');
    document.body.prepend(cv);
    g = cv.getContext('2d');
    size();
  }
  function size() { if (!cv) return; W = cv.width = innerWidth; H = cv.height = innerHeight; if (spec && kind) seed(); }
  addEventListener('resize', size);
  addEventListener('pointermove', (e) => {
    mx = e.clientX; my = e.clientY; lastMove = performance.now();
    if (kind === 'galaxy' && raf) for (let i = 0; i < 2; i++) sparks.push({ x: mx, y: my, vx: rnd(-0.6, 0.6), vy: rnd(-0.6, 0.6), life: 1, s: rnd(1.5, 3.2), c: Math.random() < 0.5 ? spec.accent : '#ffffff' });
  }, { passive: true });
  document.addEventListener('pointerleave', () => { mx = my = null; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else if (kind) start(); });

  function seed() {
    stars = Array.from({ length: 120 }, () => ({ x: Math.random(), y: Math.random(), z: rnd(0.2, 1), p: rnd(0, 6.3), s: rnd(0.4, 1.6) }));
    const cols = [spec.g1, spec.accent, spec.g2, spec.accent2, spec.g3, spec.accent];
    blobs = Array.from({ length: 6 }, (_, i) => ({ ax: rnd(0.15, 0.85), ay: rnd(0.15, 0.85), fx: rnd(0.05, 0.12), fy: rnd(0.04, 0.1), ph: rnd(0, 6.3), r: Math.min(W, H) * rnd(0.32, 0.5), base: 0, c: cols[i], ox: 0, oy: 0 }));
    blobs.forEach((b) => { b.base = b.r; });
    flies = Array.from({ length: 36 }, () => ({ x: rnd(0, W), y: rnd(0, H), vx: rnd(-0.3, 0.3), vy: rnd(-0.3, 0.3), ph: rnd(0, 6.3) }));
    // One list of moving bits, shaped for each kind.
    const n = { snow: 110, ocean: 46, embers: 70, sakura: 38, bokeh: 22 }[kind] || 0;
    const C = [spec.accent, spec.accent2, spec.g1 || spec.accent, spec.g2 || spec.accent2, spec.g3 || spec.accent];
    bits = Array.from({ length: n }, (_, i) => ({ x: rnd(0, W), y: rnd(0, H), r: kind === 'bokeh' ? rnd(18, 60) : kind === 'snow' ? rnd(0.8, 3.2) : rnd(2, 6), vx: 0, vy: kind === 'snow' ? rnd(0.3, 1.1) : kind === 'sakura' ? rnd(0.5, 1.2) : rnd(0.3, 1),
      ph: rnd(0, 6.3), spin: rnd(-0.04, 0.04), a: rnd(0, 6.3), c: C[i % C.length], z: rnd(0.3, 1), life: rnd(0, 1) }));
    lanes = Array.from({ length: Math.ceil(W / 14) }, () => ({ y: rnd(0, H * 1.2), v: rnd(2, 5), len: Math.floor(rnd(8, 22)) }));
  }
  function glow(x, y, r, c, a) {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, c); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = Math.max(0, Math.min(1, a)); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); g.globalAlpha = 1;
  }
  function star4(x, y, s, c, a) {
    g.globalAlpha = a; g.fillStyle = c; g.beginPath();
    g.moveTo(x, y - s * 2); g.lineTo(x + s * 0.5, y - s * 0.5); g.lineTo(x + s * 2, y); g.lineTo(x + s * 0.5, y + s * 0.5);
    g.lineTo(x, y + s * 2); g.lineTo(x - s * 0.5, y + s * 0.5); g.lineTo(x - s * 2, y); g.lineTo(x - s * 0.5, y - s * 0.5);
    g.closePath(); g.fill(); g.globalAlpha = 1;
  }

  function draw(now) {
    const t = (now - t0) / 1000, idle = mx == null || now - lastMove > 2500, A = spec.accent, B = spec.accent2;
    g.clearRect(0, 0, W, H);
    if (kind === 'spotlight') {
      const x = idle ? W / 2 + Math.sin(t * 0.4) * W * 0.32 : mx, y = idle ? H * 0.45 + Math.sin(t * 0.27) * H * 0.3 : my;
      glow(x, y, 240, flash > 0 ? B : A, 0.26 + flash * 0.3);
      glow(x, y, 90, '#ffffff', 0.08);
      glow(W * 0.5, -60, 280, A, 0.1);
    } else if (kind === 'galaxy') {
      const px = mx == null ? 0 : mx - W / 2, py = my == null ? 0 : my - H / 2;
      g.fillStyle = '#ffffff';
      for (const s of stars) { g.globalAlpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2 * s.z + s.p)); g.fillRect(s.x * W - px * 0.04 * s.z, s.y * H - py * 0.04 * s.z, s.s * s.z + 0.4, s.s * s.z + 0.4); }
      g.globalAlpha = 1;
      glow(W * 0.8, H * 0.2, 220, spec.g1, 0.45); glow(W * 0.15, H * 0.75, 240, spec.g2, 0.35);
      nextShoot -= 33;
      if (!shoot && nextShoot < 0) { shoot = { x: rnd(W * 0.2, W), y: rnd(0, H * 0.4), life: 1 }; nextShoot = rnd(3500, 7000); }
      if (shoot) { g.strokeStyle = 'rgba(255,255,255,' + shoot.life + ')'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(shoot.x, shoot.y); g.lineTo(shoot.x + 60, shoot.y - 25); g.stroke(); shoot.x -= 9; shoot.y += 3.7; shoot.life -= 0.03; if (shoot.life <= 0) shoot = null; }
    } else if (kind === 'lava') {
      g.globalCompositeOperation = 'lighter';
      let near = null, best = 1e9;
      for (const b of blobs) {
        b.cx = b.ax * W + Math.sin(t * b.fx * 6 + b.ph) * W * 0.25; b.cy = b.ay * H + Math.cos(t * b.fy * 6 + b.ph) * H * 0.22;
        if (mx != null) { const d = Math.hypot(mx - b.cx, my - b.cy); if (d < best) { best = d; near = b; } }
      }
      for (const b of blobs) {
        const tx = b === near ? (mx - b.cx) * 0.35 : 0, ty = b === near ? (my - b.cy) * 0.35 : 0;
        b.ox += (tx - b.ox) * 0.04; b.oy += (ty - b.oy) * 0.04; b.r += (b.base - b.r) * 0.01;
        glow(b.cx + b.ox, b.cy + b.oy, b.r * (1 + 0.12 * Math.sin(t + b.ph)), b.c, 0.7);
      }
      g.globalCompositeOperation = 'source-over';
    } else if (kind === 'synth') {
      const hz = H * 0.62, vx = W / 2 + (mx == null ? 0 : (mx - W / 2) * 0.35);
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 40; i++) { g.globalAlpha = 0.3 + 0.5 * Math.abs(Math.sin(t + i)); g.fillRect((i * 97) % W, (i * 53) % Math.max(1, hz - 40), 1.2, 1.2); }
      g.globalAlpha = 1;
      const sr = Math.min(80, W * 0.22), sy = hz - 18;
      g.save(); g.beginPath(); g.arc(vx, sy, sr, Math.PI, 0); g.closePath(); g.clip();
      const sg = g.createLinearGradient(0, sy - sr, 0, sy); sg.addColorStop(0, '#ffd319'); sg.addColorStop(0.5, '#ff6a3d'); sg.addColorStop(1, A); g.fillStyle = sg; g.fillRect(vx - sr, sy - sr, sr * 2, sr);
      g.fillStyle = spec.bg; for (let i = 0; i < 6; i++) g.fillRect(vx - sr, sy - 8 - i * 9 + ((t * 10) % 9), sr * 2, 2 + i * 0.6);
      g.restore();
      glow(vx, sy - 20, 170, A, 0.25);
      g.strokeStyle = A; g.lineWidth = 1; g.globalAlpha = 0.7;
      for (let i = -14; i <= 14; i++) { g.beginPath(); g.moveTo(vx + i * 8, hz); g.lineTo(W / 2 + i * 70, H); g.stroke(); }
      const off = (t * 0.9) % 1;
      for (let i = 0; i < 14; i++) {
        const k = (i + off) / 14, y = hz + (H - hz) * k * k, p = pulse >= 0 && Math.abs(k - pulse) < 0.06;
        g.strokeStyle = p ? B : A; g.globalAlpha = p ? 0.95 : 0.25 + k * 0.55; g.lineWidth = p ? 2.4 : 1; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
      }
      g.globalAlpha = 1;
      if (pulse >= 0) { pulse += 0.025; if (pulse > 1) pulse = -1; }
      g.strokeStyle = A; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, hz); g.lineTo(W, hz); g.stroke();
    } else if (kind === 'fireflies') {
      glow(W * 0.3, H, 280, spec.g1, 0.5);
      const follow = mx != null && now - lastMove < 2500;
      for (const f of flies) {
        f.vx += rnd(-0.05, 0.05); f.vy += rnd(-0.05, 0.05);
        if (follow) { const dx = mx - f.x, dy = my - f.y, d = Math.hypot(dx, dy) || 1; if (d < 220) { const pull = d > 40 ? 0.035 : -0.05; f.vx += dx / d * pull; f.vy += dy / d * pull; } }
        const sp = Math.hypot(f.vx, f.vy), cap = follow ? 1.6 : 0.7; if (sp > cap) { f.vx *= cap / sp; f.vy *= cap / sp; }
        f.x += f.vx; f.y += f.vy;
        if (f.x < -10) f.x = W + 10; if (f.x > W + 10) f.x = -10; if (f.y < -10) f.y = H + 10; if (f.y > H + 10) f.y = -10;
        const a = Math.max(0, Math.sin(t * 1.6 + f.ph)) * 0.8 + 0.15 + flash;
        glow(f.x, f.y, 14, A, a * 0.55); g.globalAlpha = Math.min(1, a); g.fillStyle = '#f7fee7'; g.fillRect(f.x - 1, f.y - 1, 2, 2); g.globalAlpha = 1;
      }
    } else if (kind === 'snow') {
      glow(W * 0.5, -40, Math.max(W, H) * 0.6, spec.g1, 0.35);
      g.fillStyle = '#ffffff';
      for (const b of bits) {
        b.y += b.vy * (1 + flash); b.x += Math.sin(t * 0.8 + b.ph) * 0.35 * b.r + b.vx; b.vx *= 0.94;
        if (mx != null) { const dx = b.x - mx, dy = b.y - my, d = Math.hypot(dx, dy); if (d < 90 && d > 0) { b.vx += dx / d * 0.6; b.y += dy / d * 0.4; } }
        if (b.y > H + 5) { b.y = -5; b.x = rnd(0, W); } if (b.x < -5) b.x = W + 5; if (b.x > W + 5) b.x = -5;
        g.globalAlpha = 0.35 + b.r * 0.18; g.beginPath(); g.arc(b.x, b.y, b.r, 0, 6.29); g.fill();
      }
      g.globalAlpha = 1;
    } else if (kind === 'borealis') {
      g.fillStyle = '#ffffff';
      for (const s of stars) { g.globalAlpha = 0.2 + 0.4 * (0.5 + 0.5 * Math.sin(t * 1.5 * s.z + s.p)); g.fillRect(s.x * W, s.y * H, s.s * 0.8, s.s * 0.8); }
      g.globalCompositeOperation = 'lighter';
      const C = [A, B, spec.g1 || A];
      for (let i = 0; i < 3; i++) {
        const base = H * (0.14 + i * 0.1), amp = 26 + i * 10, gr = g.createLinearGradient(0, base - amp, 0, base + 170);
        gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.25, C[i]); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.globalAlpha = 0.42 + flash * 0.3; g.fillStyle = gr; g.beginPath();
        const yAt = (x) => base + Math.sin(x * 0.006 + t * (0.35 + i * 0.12) + i * 2) * amp + Math.sin(x * 0.017 - t * 0.6) * 10 + (mx == null ? 0 : Math.exp(-(((x - mx) / 140) ** 2)) * ((my - base) * 0.25));
        g.moveTo(0, yAt(0)); for (let x = 0; x <= W + 12; x += 12) g.lineTo(x, yAt(x));
        for (let x = W + 12; x >= 0; x -= 12) g.lineTo(x, yAt(x) + 170 + Math.sin(x * 0.01 + t) * 30);
        g.closePath(); g.fill();
      }
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    } else if (kind === 'ocean') {
      glow(W * 0.5, H + 40, Math.max(W, H) * 0.7, spec.g1, 0.45);
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        const x = W * (0.15 + i * 0.25) + Math.sin(t * 0.3 + i) * 40 + (mx == null ? 0 : (mx - W / 2) * 0.08);
        const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, A); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.globalAlpha = 0.06 + 0.03 * Math.sin(t * 0.7 + i * 2); g.fillStyle = gr; g.beginPath(); g.moveTo(x - 20, 0); g.lineTo(x + 30, 0); g.lineTo(x + 140, H); g.lineTo(x + 40, H); g.closePath(); g.fill();
      }
      g.globalCompositeOperation = 'source-over';
      g.strokeStyle = B; g.lineWidth = 1;
      for (const b of bits) {
        b.y -= b.vy * (1.4 + flash * 2); b.x += Math.sin(t * 2 + b.ph) * 0.4;
        if (mx != null) { const dx = b.x - mx, dy = b.y - my, d = Math.hypot(dx, dy); if (d < 80 && d > 0) b.x += dx / d * 1.2; }
        if (b.y < -10) { b.y = H + 10; b.x = rnd(0, W); }
        g.globalAlpha = 0.45; g.beginPath(); g.arc(b.x, b.y, b.r, 0, 6.29); g.stroke();
        g.globalAlpha = 0.6; g.fillStyle = '#ffffff'; g.fillRect(b.x - b.r * 0.4, b.y - b.r * 0.5, 1.4, 1.4);
      }
      g.globalAlpha = 1;
    } else if (kind === 'embers') {
      glow(W * 0.5, H + 60, Math.max(W, H) * 0.55, spec.g1, 0.55 + 0.08 * Math.sin(t * 3) + flash * 0.3);
      if (mx != null && now - lastMove < 2500) glow(mx, my, 110, A, 0.18);
      g.globalCompositeOperation = 'lighter';
      for (const b of bits) {
        b.life -= 0.004 + b.vy * 0.003; b.y -= b.vy * (1.6 + flash * 3); b.x += Math.sin(t * 2.2 + b.ph) * 0.7;
        if (mx != null) { const dx = b.x - mx, dy = b.y - my, d = Math.hypot(dx, dy); if (d < 100 && d > 0) b.x += dx / d * 0.9; }
        if (b.life <= 0 || b.y < -10) { b.life = 1; b.y = H + rnd(0, 30); b.x = rnd(W * 0.1, W * 0.9); }
        const a = b.life * (0.6 + 0.4 * Math.sin(t * 9 + b.ph));
        glow(b.x, b.y, b.r * 3, b.life > 0.5 ? B : A, a * 0.8); g.globalAlpha = Math.max(0, a); g.fillStyle = '#fff7ed'; g.fillRect(b.x - 0.8, b.y - 0.8, 1.6, 1.6);
      }
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    } else if (kind === 'sakura') {
      glow(W * 0.85, H * 0.1, 260, spec.g1, 0.4);
      for (const b of bits) {
        b.y += b.vy * (1 + flash); b.x += 0.5 + Math.sin(t + b.ph) * 0.6 + b.vx; b.vx *= 0.95; b.a += b.spin;
        if (mx != null) { const dx = b.x - mx, dy = b.y - my, d = Math.hypot(dx, dy); if (d < 110 && d > 0) { b.vx += dx / d * 0.5; b.a += 0.05; } }
        if (b.y > H + 10 || b.x > W + 10) { b.y = rnd(-40, -5); b.x = rnd(-W * 0.3, W); }
        g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.globalAlpha = 0.75; g.fillStyle = b.c === B ? '#fdf2f8' : A;
        g.beginPath(); g.ellipse(0, 0, b.r * 1.3, b.r * 0.7 * Math.abs(Math.sin(t * 2 + b.ph)) + 0.8, 0, 0, 6.29); g.fill(); g.restore();
      }
      g.globalAlpha = 1;
    } else if (kind === 'bokeh') {
      g.globalCompositeOperation = 'lighter';
      const px = mx == null ? 0 : mx - W / 2, py = my == null ? 0 : my - H / 2;
      for (const b of bits) {
        b.x += Math.sin(t * 0.2 + b.ph) * 0.25 * b.z; b.y += Math.cos(t * 0.17 + b.ph) * 0.2 * b.z;
        if (b.x < -80) b.x = W + 80; if (b.x > W + 80) b.x = -80; if (b.y < -80) b.y = H + 80; if (b.y > H + 80) b.y = -80;
        glow(b.x - px * 0.05 * b.z, b.y - py * 0.05 * b.z, b.r * (1 + flash * 0.4), b.c, (0.16 + 0.1 * Math.sin(t * 0.9 + b.ph)) * (0.6 + b.z * 0.6));
      }
      g.globalCompositeOperation = 'source-over';
    } else if (kind === 'coderain') {
      g.font = '13px Consolas, monospace';
      for (let i = 0; i < lanes.length; i++) {
        const c = lanes[i], x = i * 14 + 2, near = mx != null && Math.abs(x - mx) < 50;
        c.y += c.v * (near ? 1.8 : 1) * (1 + flash * 2);
        if (c.y - c.len * 15 > H) { c.y = rnd(-200, 0); c.v = rnd(2, 5); c.len = Math.floor(rnd(8, 22)); }
        for (let j = 0; j < c.len; j++) {
          const y = c.y - j * 15; if (y < -15 || y > H + 15) continue;
          g.globalAlpha = j === 0 ? 0.95 : (1 - j / c.len) * (near ? 0.85 : 0.55);
          g.fillStyle = j === 0 ? '#ecfdf5' : near ? B : A;
          g.fillText(GLYPHS[(Math.floor(t * 8) + i * 7 + j * 3) % GLYPHS.length], x, y);
        }
      }
      g.globalAlpha = 1;
    }
    for (const s of sparks) { s.x += s.vx; s.y += s.vy; s.vy += s.g || 0; s.life -= 0.022; if (s.life > 0) star4(s.x, s.y, s.s * s.life + 0.3, s.c, s.life); }
    if (sparks.length > 400) sparks.splice(0, sparks.length - 400);
    sparks = sparks.filter((s) => s.life > 0);
    if (flash > 0) flash = Math.max(0, flash - 0.02);
  }
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (now - last < perf.gap()) return;
    last = now;
    draw(now);
  }
  function start() { if (!raf && kind && !document.hidden) { last = 0; raf = requestAnimationFrame(loop); } }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }

  // Called whenever the theme is applied. k: the theme's moving background, or '' for none.
  function set(k, s) {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    lastK = k; lastS = s;
    const want = KINDS.includes(k) && MCH.settings.themeMotion !== false && !reduce && perf.allowed() ? k : '';
    document.body.classList.toggle('fx-motion', !!want);
    if (!want) { stop(); kind = ''; if (cv) { g.clearRect(0, 0, W, H); cv.hidden = true; } return; }
    layer();
    cv.hidden = false;
    const fresh = want !== kind || !spec || spec.accent !== s.accent || spec.g1 !== s.g1;
    kind = want; spec = s;
    if (fresh) { sparks = []; seed(); }
    start();
  }
  // A gift, sub or raid: a burst in the theme's own way.
  function alert() {
    if (!raf) return;
    flash = 1;
    if (kind === 'synth') pulse = 0;
    if (kind === 'lava' && blobs.length) { const b = blobs[Math.floor(Math.random() * blobs.length)]; b.r = b.base * 1.6; }
    const ax = W / 2, ay = H * 0.7;
    for (let i = 0; i < 46; i++) { const a = rnd(0, 6.3), v = rnd(1.5, 5); sparks.push({ x: ax, y: ay, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.5, g: 0.07, life: 1, s: rnd(1.5, 3.4), c: i % 3 ? spec.accent2 : spec.accent }); }
  }

  // Keeps the dock's effects from costing OBS frames. While you stream or record they run lighter (or not at all),
  // and if OBS starts missing frames they pause by themselves for 3 minutes. OBS's own numbers decide, every 5 seconds.
  const perf = (() => {
    let pausedUntil = 0, last = null, info = null, state = '';
    const busy = () => !!(MCH.live && MCH.live.busy && MCH.live.busy());
    const mode = () => (busy() ? MCH.settings.fxLive || 'light' : 'full');
    const paused = () => Date.now() < pausedUntil;
    const allowed = () => !paused() && mode() !== 'off';
    const gap = () => (mode() === 'light' ? 66 : 32);
    const particles = () => (!allowed() ? 0 : mode() === 'light' ? 0.5 : 1); // for gift animations
    const effectsOn = () => !!lastK || MCH.settings.giftFx === 'all';
    function refresh() {
      const now = allowed() + mode();
      if (now !== state) { state = now; set(lastK, lastS); }
    }
    async function check() {
      let st = null;
      try { st = MCH.live && MCH.live.stats ? await MCH.live.stats() : null; } catch { st = null; }
      if (!st) { last = null; info = null; refresh(); return; }
      const cur = { r: Number(st.renderSkippedFrames) || 0, o: Number(st.outputSkippedFrames) || 0 };
      const missed = last ? Math.max(0, cur.r - last.r) + Math.max(0, cur.o - last.o) : 0;
      info = { fps: Math.round(Number(st.activeFps) || 0), cpu: Math.round(Number(st.cpuUsage) || 0), missed, at: Date.now() };
      last = cur;
      // A few frames in 5 seconds can be a scene change; more than that while live, and the effects step aside.
      if (missed > 2 && busy() && effectsOn() && MCH.settings.fxGuard !== false && !paused()) {
        pausedUntil = Date.now() + 180000;
        if (MCH.app && MCH.app.toast) MCH.app.toast('Effects paused for 3 minutes: OBS missed ' + missed + ' frames. Your stream comes first.');
      }
      refresh();
    }
    setInterval(check, 5000);
    return { allowed, gap, particles, mode, busy, paused, info: () => info, check, pauseFor: (ms) => { pausedUntil = Date.now() + ms; refresh(); }, resume: () => { pausedUntil = 0; refresh(); } };
  })();
  MCH.perf = perf;

  MCH.motion = { set, alert, KINDS, running: () => !!raf, kind: () => kind };
})();
