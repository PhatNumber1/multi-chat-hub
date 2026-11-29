(function () {
  'use strict';
  // Moving theme backgrounds: one canvas behind everything, about 30 frames a second,
  // nothing drawn while the dock is hidden, and off entirely when moving effects are switched off.
  const KINDS = ['spotlight', 'galaxy', 'lava', 'synth', 'fireflies'];
  let kind = '', spec = null, cv = null, g = null, W = 0, H = 0, raf = 0, last = 0, t0 = performance.now();
  let mx = null, my = null, lastMove = 0, sparks = [], flash = 0, pulse = -1, shoot = null, nextShoot = 2000;
  const rnd = (a, b) => a + Math.random() * (b - a);
  let stars = [], blobs = [], flies = [];

  function layer() {
    if (cv) return;
    cv = document.createElement('canvas');
    cv.id = 'fxLayer';
    cv.setAttribute('aria-hidden', 'true');
    document.body.prepend(cv);
    g = cv.getContext('2d');
    size();
  }
  function size() { if (!cv) return; W = cv.width = innerWidth; H = cv.height = innerHeight; }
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
    }
    for (const s of sparks) { s.x += s.vx; s.y += s.vy; s.vy += s.g || 0; s.life -= 0.022; if (s.life > 0) star4(s.x, s.y, s.s * s.life + 0.3, s.c, s.life); }
    if (sparks.length > 400) sparks.splice(0, sparks.length - 400);
    sparks = sparks.filter((s) => s.life > 0);
    if (flash > 0) flash = Math.max(0, flash - 0.02);
  }
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (now - last < 32) return;
    last = now;
    draw(now);
  }
  function start() { if (!raf && kind && !document.hidden) { last = 0; raf = requestAnimationFrame(loop); } }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }

  // Called whenever the theme is applied. k: the theme's moving background, or '' for none.
  function set(k, s) {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const want = KINDS.includes(k) && MCH.settings.themeMotion !== false && !reduce ? k : '';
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

  MCH.motion = { set, alert, KINDS, running: () => !!raf, kind: () => kind };
})();
