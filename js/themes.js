(function () {
  'use strict';
  // Themes change the whole dock at once. Classic is your own colors from Settings > Colors and text.
  // A theme is a small set of colors plus shape and effects; everything else is worked out from it.
  const { el } = MCH;
  const settings = MCH.settings;
  const HEX = /^#[0-9a-f]{6}$/i;

  // The one a new "My theme" starts from, and what every theme fills its gaps with.
  const BASE = {
    bg: '#1f2126', box: '#2b2d35', field: '#16171b', line: '#454854', text: '#f1f1f4', dim: '#a5a6b1',
    accent: '#7b4fe0', accent2: '#ffd479', live: '#ff7a7a', mod: '#2ecc71', num: '#ffffff', onAccent: '#ffffff',
    names: { twitch: '#bf94ff', tiktok: '#4dd0e1', youtube: '#ff8a80', kick: '#7ee06a', facebook: '#8ab4ff', instagram: '#ff8fb8', rumble: '#a6e070' },
    bgMode: 'solid', g1: '#4c1d95', g2: '#0e7490', g3: '#831843', see: 0,
    radius: 8, density: 'cozy', font: '', nameStyle: 'bold', nameMode: 'platform',
    fx: { glass: false, glow: false, bubbles: false, scan: false, stripes: false, neon: false }, motion: '',
  };
  const BUILT = {
    classic: { name: 'Classic', kind: 'Your colors' },
    neon: { name: 'Neon Night', kind: 'Color', bg: '#0a0e1a', box: '#111a2e', field: '#060912', line: '#1e2c4d', text: '#e6f0ff', dim: '#7d8db3', accent: '#22d3ee', accent2: '#f472b6', live: '#ff4d8d', mod: '#22d3ee', num: '#7df0ff', onAccent: '#001018',
      names: { twitch: '#c084fc', tiktok: '#22d3ee', youtube: '#ff6b9a', kick: '#84ff7a' } },
    ember: { name: 'Ember', kind: 'Color', bg: '#1a1310', box: '#261b16', field: '#110c0a', line: '#43302a', text: '#faeee6', dim: '#bca192', accent: '#ff7a1a', accent2: '#ffc857', live: '#ff5a3c', mod: '#ffc857', num: '#ffd9a8', onAccent: '#1a0a00',
      names: { twitch: '#e0a3ff', tiktok: '#6ee7e0', youtube: '#ff8f73', kick: '#b9f27c' } },
    forest: { name: 'Forest', kind: 'Color', bg: '#0e1915', box: '#15241e', field: '#09110e', line: '#24392f', text: '#e8f5ee', dim: '#8fb3a2', accent: '#34d399', accent2: '#fcd34d', live: '#fb7185', mod: '#a7f3d0', num: '#b7f7dc', onAccent: '#03140d',
      names: { twitch: '#c4a7ff', tiktok: '#67e8f9', youtube: '#fda4af', kick: '#bef264' } },
    aurora: { name: 'Aurora Glass', kind: 'Advanced', bg: '#0b0b1e', box: '#2a2550', field: '#07071a', line: '#4a4580', text: '#f4f2ff', dim: '#b3b0d6', accent: '#a78bfa', accent2: '#5eead4', live: '#f472b6', mod: '#5eead4', num: '#ffffff', onAccent: '#140a33',
      names: { twitch: '#c4b5fd', tiktok: '#5eead4', youtube: '#fda4af', kick: '#bef264' }, bgMode: 'gradient', g1: '#4c1d95', g2: '#0e7490', g3: '#831843', see: 55, radius: 14,
      fx: { glass: true, glow: true, bubbles: true } },
    arcade: { name: 'Retro Arcade', kind: 'Advanced', bg: '#07040f', box: '#120a24', field: '#05030b', line: '#ff2bd6', text: '#fdfbff', dim: '#b18cff', accent: '#ff2bd6', accent2: '#ffe600', live: '#ff2b2b', mod: '#00ffa3', num: '#00f0ff', onAccent: '#ffffff',
      names: { twitch: '#b26bff', tiktok: '#00f0ff', youtube: '#ff4d4d', kick: '#66ff00' }, radius: 2, font: 'Consolas', nameStyle: 'caps', fx: { glow: true, scan: true, neon: true } },
    daylight: { name: 'Daylight', kind: 'Light', bg: '#f6f3ee', box: '#ffffff', field: '#ece7df', line: '#ddd5c9', text: '#24211d', dim: '#6f675c', accent: '#5b4bd6', accent2: '#c2610c', live: '#dc2626', mod: '#059669', num: '#24211d', onAccent: '#ffffff',
      names: { twitch: '#7c3aed', tiktok: '#0e7490', youtube: '#dc2626', kick: '#4d7c0f' }, radius: 10 },
    midnight: { name: 'Midnight Blue', kind: 'Color', bg: '#0b1020', box: '#141b33', field: '#080c18', line: '#26304f', text: '#e8ecff', dim: '#98a2c8', accent: '#6366f1', accent2: '#38bdf8', live: '#f43f5e', mod: '#38bdf8', num: '#c7d2fe', onAccent: '#ffffff',
      names: { twitch: '#c4b5fd', tiktok: '#67e8f9', youtube: '#fda4af', kick: '#bef264' }, radius: 10 },
    rosegold: { name: 'Rose Gold', kind: 'Color', bg: '#1a1416', box: '#271d20', field: '#120d0f', line: '#45343a', text: '#fbeff1', dim: '#c9a9b0', accent: '#e8a0a8', accent2: '#f2c38b', live: '#f43f5e', mod: '#f2c38b', num: '#ffd9de', onAccent: '#2a1014',
      names: { twitch: '#d8b4fe', tiktok: '#7dd3fc', youtube: '#fda4af', kick: '#d9f99d' }, radius: 12 },
    candy: { name: 'Candy', kind: 'Color', bg: '#1b1024', box: '#2a1838', field: '#140b1b', line: '#4b2d63', text: '#fff5fd', dim: '#d9b3e6', accent: '#f472b6', accent2: '#a3e635', live: '#fb7185', mod: '#67e8f9', num: '#fbcfe8', onAccent: '#2a0018',
      names: { twitch: '#d8b4fe', tiktok: '#67e8f9', youtube: '#fda4af', kick: '#bef264' }, radius: 16 },
    mono: { name: 'Black and White', kind: 'Color', bg: '#0a0a0a', box: '#161616', field: '#050505', line: '#2e2e2e', text: '#f5f5f5', dim: '#9a9a9a', accent: '#f5f5f5', accent2: '#bdbdbd', live: '#ef4444', mod: '#d4d4d4', num: '#ffffff', onAccent: '#0a0a0a',
      names: { twitch: '#d4d4d4', tiktok: '#e5e5e5', youtube: '#f5f5f5', kick: '#bdbdbd' }, radius: 6 },
    sunset: { name: 'Sunset', kind: 'Advanced', bg: '#1a0b1e', box: '#2a1530', field: '#12071a', line: '#55305e', text: '#fff1eb', dim: '#d7aebd', accent: '#fb7185', accent2: '#fbbf24', live: '#ef4444', mod: '#fbbf24', num: '#ffe4cc', onAccent: '#2a0010',
      names: { twitch: '#d8b4fe', tiktok: '#67e8f9', youtube: '#fda4af', kick: '#d9f99d' }, bgMode: 'gradient', g1: '#7c2d12', g2: '#9d174d', g3: '#4c1d95', see: 50, radius: 12, fx: { glass: true, glow: true } },
    royal: { name: 'Royal', kind: 'Advanced', bg: '#120a24', box: '#1f1238', field: '#0c0618', line: '#3d2670', text: '#f7f1ff', dim: '#b9a6dc', accent: '#a855f7', accent2: '#facc15', live: '#f43f5e', mod: '#facc15', num: '#fde68a', onAccent: '#ffffff',
      names: { twitch: '#d8b4fe', tiktok: '#67e8f9', youtube: '#fda4af', kick: '#d9f99d' }, radius: 10, fx: { glow: true } },
    toxic: { name: 'Toxic', kind: 'Advanced', bg: '#0a0f05', box: '#141d0a', field: '#060a03', line: '#3f6212', text: '#f7fee7', dim: '#a3b78a', accent: '#a3e635', accent2: '#facc15', live: '#f43f5e', mod: '#bef264', num: '#d9f99d', onAccent: '#0a1400',
      names: { twitch: '#c4b5fd', tiktok: '#67e8f9', youtube: '#fda4af', kick: '#d9f99d' }, radius: 4, fx: { glow: true, neon: true } },
    ice: { name: 'Ice', kind: 'Light', bg: '#eef6fb', box: '#ffffff', field: '#e2eef6', line: '#c9dce8', text: '#0f2433', dim: '#5a7487', accent: '#0284c7', accent2: '#7c3aed', live: '#dc2626', mod: '#0d9488', num: '#0f2433', onAccent: '#ffffff',
      names: { twitch: '#7c3aed', tiktok: '#0e7490', youtube: '#dc2626', kick: '#4d7c0f' }, radius: 10 },
    peach: { name: 'Peach', kind: 'Light', bg: '#fff4ee', box: '#ffffff', field: '#fbe7dc', line: '#f1d3c3', text: '#2b1a12', dim: '#7a5b4c', accent: '#ea580c', accent2: '#db2777', live: '#dc2626', mod: '#059669', num: '#2b1a12', onAccent: '#ffffff',
      names: { twitch: '#7c3aed', tiktok: '#0e7490', youtube: '#dc2626', kick: '#4d7c0f' }, radius: 14 },
    spotlight: { name: 'Spotlight', kind: 'Moving', bg: '#0c0c10', box: '#17171f', field: '#08080b', line: '#2c2c3a', text: '#f2f2f7', dim: '#a2a2b6', accent: '#fbbf24', accent2: '#f472b6', live: '#fb7185', mod: '#fde68a', num: '#fde68a', onAccent: '#1a1000',
      names: { twitch: '#c4b5fd', tiktok: '#67e8f9', youtube: '#fda4af', kick: '#bef264' }, see: 28, radius: 10, motion: 'spotlight' },
    galaxy: { name: 'Galaxy', kind: 'Moving', bg: '#05060f', box: '#10122a', field: '#04050c', line: '#2a2f63', text: '#eef0ff', dim: '#a3a9d8', accent: '#8b5cf6', accent2: '#facc15', live: '#f472b6', mod: '#a5b4fc', num: '#e0d4ff', onAccent: '#ffffff',
      names: { twitch: '#c4b5fd', tiktok: '#67e8f9', youtube: '#fda4af', kick: '#bef264' }, g1: '#4c1d95', g2: '#1e3a8a', g3: '#831843', see: 38, radius: 12, motion: 'galaxy', fx: { glass: true } },
    lava: { name: 'Lava Lamp', kind: 'Moving', bg: '#12071a', box: '#24112e', field: '#12071a', line: '#5a2c74', text: '#fff0fb', dim: '#d6b2dc', accent: '#ff4fa3', accent2: '#ffb347', live: '#ff6b6b', mod: '#ffb347', num: '#ffe0f0', onAccent: '#2a0016',
      names: { twitch: '#d8b4fe', tiktok: '#67e8f9', youtube: '#fda4af', kick: '#d9f99d' }, g1: '#ff8a3d', g2: '#8b5cf6', g3: '#f43f5e', see: 45, radius: 16, motion: 'lava', fx: { glass: true } },
    synth: { name: 'Synthwave', kind: 'Moving', bg: '#0d0221', box: '#1a0b3a', field: '#090218', line: '#7b2fbf', text: '#fdf4ff', dim: '#cfa8f0', accent: '#ff2bd6', accent2: '#00e5ff', live: '#ff4d6d', mod: '#00e5ff', num: '#7ff6ff', onAccent: '#ffffff',
      names: { twitch: '#d8b4fe', tiktok: '#00e5ff', youtube: '#ff8fab', kick: '#a3ff7a' }, see: 34, radius: 6, motion: 'synth', fx: { neon: true } },
    fireflies: { name: 'Fireflies', kind: 'Moving', bg: '#06110c', box: '#0f2119', field: '#06110c', line: '#24473a', text: '#eaf7ee', dim: '#9ec2ad', accent: '#d9f99d', accent2: '#fde68a', live: '#fb7185', mod: '#86efac', num: '#ecfccb', onAccent: '#0b1a0f',
      names: { twitch: '#c4b5fd', tiktok: '#67e8f9', youtube: '#fda4af', kick: '#d9f99d' }, g1: '#14532d', see: 38, radius: 12, motion: 'fireflies' },
    snow: { name: 'Snowfall', kind: 'Moving', bg: '#0a1220', box: '#132036', field: '#08101c', line: '#2a3d5c', text: '#eef6ff', dim: '#9fb4d0', accent: '#7dd3fc', accent2: '#e0f2fe', live: '#fb7185', mod: '#bae6fd', num: '#e0f2fe', onAccent: '#04121f',
      names: { twitch: '#c4b5fd', tiktok: '#67e8f9', youtube: '#fda4af', kick: '#bef264' }, g1: '#1e3a8a', see: 34, radius: 12, motion: 'snow', fx: { glass: true } },
    borealis: { name: 'Northern Lights', kind: 'Moving', bg: '#050b14', box: '#0e1a26', field: '#040910', line: '#1f3a44', text: '#ecfdf5', dim: '#94c7b8', accent: '#34d399', accent2: '#a78bfa', live: '#f472b6', mod: '#5eead4', num: '#a7f3d0', onAccent: '#02140c',
      names: { twitch: '#c4b5fd', tiktok: '#67e8f9', youtube: '#fda4af', kick: '#bef264' }, g1: '#22d3ee', see: 50, radius: 12, motion: 'borealis', fx: { glass: true } },
    ocean: { name: 'Deep Sea', kind: 'Moving', bg: '#03111c', box: '#082233', field: '#020c14', line: '#164b63', text: '#e6f9ff', dim: '#8bbfd1', accent: '#22d3ee', accent2: '#5eead4', live: '#fb7185', mod: '#67e8f9', num: '#a5f3fc', onAccent: '#00141c',
      names: { twitch: '#c4b5fd', tiktok: '#67e8f9', youtube: '#fda4af', kick: '#bef264' }, g1: '#0e7490', see: 40, radius: 14, motion: 'ocean', fx: { glass: true } },
    embers: { name: 'Campfire', kind: 'Moving', bg: '#140a06', box: '#24130b', field: '#0e0704', line: '#4a2614', text: '#fff3e8', dim: '#d0a88c', accent: '#fb923c', accent2: '#fde047', live: '#ef4444', mod: '#fdba74', num: '#fed7aa', onAccent: '#1f0a00',
      names: { twitch: '#d8b4fe', tiktok: '#67e8f9', youtube: '#fda4af', kick: '#d9f99d' }, g1: '#9a3412', see: 44, radius: 10, motion: 'embers' },
    sakura: { name: 'Cherry Blossom', kind: 'Moving', bg: '#1a0f17', box: '#2a1825', field: '#130a11', line: '#4d2a44', text: '#fff0f6', dim: '#d8a9c2', accent: '#f9a8d4', accent2: '#fde68a', live: '#fb7185', mod: '#fbcfe8', num: '#fce7f3', onAccent: '#2a0a1a',
      names: { twitch: '#d8b4fe', tiktok: '#67e8f9', youtube: '#fda4af', kick: '#d9f99d' }, g1: '#831843', see: 36, radius: 16, motion: 'sakura', fx: { glass: true } },
    bokeh: { name: 'City Lights', kind: 'Moving', bg: '#0b0a14', box: '#16152a', field: '#08070f', line: '#2e2b52', text: '#f5f3ff', dim: '#a9a5cf', accent: '#f59e0b', accent2: '#38bdf8', live: '#f43f5e', mod: '#fcd34d', num: '#fde68a', onAccent: '#1a0f00',
      names: { twitch: '#c4b5fd', tiktok: '#67e8f9', youtube: '#fda4af', kick: '#bef264' }, g1: '#7c3aed', g2: '#0ea5e9', g3: '#f43f5e', see: 40, radius: 12, motion: 'bokeh', fx: { glass: true } },
    coderain: { name: 'Code Rain', kind: 'Moving', bg: '#020a05', box: '#06160c', field: '#010603', line: '#0f3d1f', text: '#d1fae5', dim: '#6fb58b', accent: '#22c55e', accent2: '#a3e635', live: '#f43f5e', mod: '#4ade80', num: '#86efac', onAccent: '#001a08',
      names: { twitch: '#c4b5fd', tiktok: '#67e8f9', youtube: '#fda4af', kick: '#bef264' }, see: 30, radius: 4, font: 'Consolas', motion: 'coderain' },
    mine: { name: 'My theme', kind: 'Theme studio' },
  };
  const IDS = Object.keys(BUILT);
  const FONTS = { '': 'From Font', 'Segoe UI': 'Segoe UI', Bahnschrift: 'Bahnschrift', Consolas: 'Mono' };

  /* ---------- colors ---------- */
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const hex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t));
  const lum = (h) => { const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const alpha = (h, a) => 'rgba(' + rgb(h).join(',') + ',' + a + ')';

  // Keeps only what a theme may hold, so a pasted code or damaged setting is always safe.
  function clean(t) {
    const o = t && typeof t === 'object' ? t : {}, out = {};
    for (const [k, d] of Object.entries(BASE)) {
      const v = o[k];
      if (k === 'names' || k === 'fx') { out[k] = {}; for (const [n, dv] of Object.entries(d)) { const x = v && v[n]; out[k][n] = typeof dv === 'boolean' ? !!x : HEX.test(x || '') ? x.toLowerCase() : dv; } }
      else if (typeof d === 'number') out[k] = Number.isFinite(Number(v)) ? Math.round(Number(v)) : d;
      else if (HEX.test(d)) out[k] = HEX.test(v || '') ? v.toLowerCase() : d;
      else out[k] = typeof v === 'string' ? v : d;
    }
    out.see = Math.min(70, Math.max(0, out.see));
    out.radius = Math.min(18, Math.max(0, out.radius));
    if (!['solid', 'gradient'].includes(out.bgMode)) out.bgMode = 'solid';
    if (!['compact', 'cozy', 'roomy'].includes(out.density)) out.density = 'cozy';
    if (!(out.font in FONTS)) out.font = '';
    if (!['bold', 'caps', 'plain'].includes(out.nameStyle)) out.nameStyle = 'bold';
    if (!['', 'spotlight', 'galaxy', 'lava', 'synth', 'fireflies', 'snow', 'borealis', 'ocean', 'embers', 'sakura', 'bokeh', 'coderain'].includes(out.motion)) out.motion = '';
    if (!['platform', 'theme', 'own'].includes(out.nameMode)) out.nameMode = 'platform';
    return out;
  }
  function spec(id) {
    if (id === 'mine') return clean(settings.studio);
    const b = BUILT[id];
    return clean(Object.assign({}, BASE, b, { names: Object.assign({}, BASE.names, b.names), fx: Object.assign({}, BASE.fx, b.fx) }));
  }

  /* ---------- which one is on ---------- */
  const anyLive = () => !!(MCH.app && MCH.app.accounts && MCH.app.accounts.some((a) => !a.link && a.viewers != null));
  const active = () => (settings.themeLive && settings.themeLive !== settings.theme && anyLive() ? settings.themeLive : settings.theme);
  let shown = null;
  setInterval(() => { if (active() !== shown && MCH.app) { if (MCH.app.applyLook) MCH.app.applyLook(); else apply(); } }, 10000);

  const VARS = ['--bg', '--box', '--field', '--line', '--plain', '--plain-hover', '--hover', '--text', '--hi', '--text2', '--dim', '--dim2', '--purple', '--purple-hover', '--lilac',
    '--on-accent', '--accent2', '--live', '--line2', '--sel', '--sel2', '--box2', '--r', '--grad', '--glass'];
  const CLASSES = ['th-on', 'th-light', 'fx-gradient', 'fx-glass', 'fx-glow', 'fx-bubbles', 'fx-scan', 'fx-stripes', 'fx-neon', 'names-caps', 'names-plain', 'dense-compact', 'dense-roomy', 'corners'];

  // Sets the dock's colors and effects. Returns the theme, or null for Classic.
  function apply() {
    const id = shown = active(), root = document.documentElement.style, body = document.body.classList;
    for (const c of CLASSES) body.remove(c);
    if (id === 'classic' || !BUILT[id]) { for (const v of VARS) root.removeProperty(v); if (MCH.motion) MCH.motion.set(''); return null; }
    const t = spec(id), light = lum(t.bg) > 0.4, toward = light ? '#000000' : '#ffffff';
    const set = (k, v) => root.setProperty(k, v);
    set('--bg', t.bg); set('--field', t.field); set('--line', t.line); set('--text', t.text); set('--hi', t.text); set('--dim', t.dim);
    set('--box', t.see ? alpha(t.box, (100 - t.see) / 100) : t.box);
    set('--box2', mix(t.box, t.bg, 0.5)); set('--plain', mix(t.box, t.text, 0.1)); set('--plain-hover', mix(t.box, t.text, 0.17)); set('--hover', mix(t.box, t.text, 0.12));
    set('--text2', mix(t.text, t.dim, 0.35)); set('--dim2', mix(t.dim, t.bg, 0.25)); set('--line2', mix(t.line, t.text, 0.25));
    set('--purple', t.accent); set('--purple-hover', mix(t.accent, toward, 0.15)); set('--lilac', light ? mix(t.accent, '#000000', 0.2) : mix(t.accent, '#ffffff', 0.45));
    set('--on-accent', t.onAccent); set('--accent2', t.accent2); set('--live', t.live);
    set('--sel', mix(t.box, t.accent, light ? 0.14 : 0.25)); set('--sel2', mix(t.box, t.accent, 0.5));
    set('--r', t.radius + 'px');
    set('--grad', 'radial-gradient(120% 60% at 0% 0%, ' + t.g1 + ' 0%, transparent 55%), radial-gradient(90% 60% at 100% 30%, ' + t.g2 + ' 0%, transparent 60%), radial-gradient(100% 70% at 30% 110%, ' + t.g3 + ' 0%, transparent 60%), ' + t.bg);
    set('--glass', light ? 'rgba(0,0,0,.045)' : 'rgba(255,255,255,.06)');
    body.add('th-on');
    if (light) body.add('th-light');
    if (t.bgMode === 'gradient') body.add('fx-gradient');
    for (const [k, on] of Object.entries(t.fx)) if (on) body.add('fx-' + k);
    if (t.nameStyle !== 'bold') body.add('names-' + t.nameStyle);
    if (t.density !== 'cozy') body.add('dense-' + t.density);
    if (t.radius !== 8) body.add('corners');
    if (MCH.motion) MCH.motion.set(t.motion, t);
    return t;
  }
  // The chat colors to use: the theme's, or your own under Classic.
  function colors() {
    const id = active();
    if (id === 'classic' || !BUILT[id]) return settings.colors;
    const t = spec(id), c = settings.colors;
    const names = t.nameMode === 'theme' ? Object.fromEntries(Object.keys(t.names).map((k) => [k, t.accent])) : t.names;
    return Object.assign({}, c, { bg: t.bg, text: t.text, time: t.dim, mod: t.mod, names, ownNames: t.nameMode === 'own', auto: true, stats: { viewers: t.num, total: t.num } });
  }
  const current = () => { const id = active(); return id === 'classic' || !BUILT[id] ? null : spec(id); };

  /* ---------- choosing one ---------- */
  function use(id) {
    if (!BUILT[id]) return;
    settings.theme = id;
    MCH.saveSettings();
    MCH.app.applyLook();
    if (!document.getElementById('panel').hidden) MCH.app.renderPanel();
    if (settings.themeLive && settings.themeLive !== id && anyLive()) MCH.app.toast('You are live, so ' + BUILT[settings.themeLive].name + ' stays on until you end. ' + BUILT[id].name + ' is your theme when offline.');
  }
  const swatch = (id) => {
    const t = id === 'classic' ? Object.assign({}, BASE, { bg: settings.colors.bg }) : spec(id);
    const back = t.bgMode === 'gradient' ? 'linear-gradient(135deg,' + t.g1 + ',' + t.g2 + ')' : t.bg;
    return el('span', { class: 'thSw', style: 'background:' + back }, el('i', { style: 'background:' + t.accent }), el('i', { style: 'background:' + t.accent2 }));
  };

  // The palette button at the top: one click to change, mid-stream.
  // The menu, in groups, so a long list stays easy to scan.
  const GROUPS = [['Still', IDS.filter((id) => ['Your colors', 'Color'].includes(BUILT[id].kind))], ['Light', IDS.filter((id) => BUILT[id].kind === 'Light')],
    ['Fancy', IDS.filter((id) => BUILT[id].kind === 'Advanced')], ['Moving', IDS.filter((id) => BUILT[id].kind === 'Moving')], ['Yours', IDS.filter((id) => BUILT[id].kind === 'Theme studio')]].filter(([, ids]) => ids.length);
  let pop = null;
  function closePop() { if (pop) { pop.remove(); pop = null; } }
  function togglePop(btn) {
    if (pop) { closePop(); return; }
    const on = settings.theme;
    pop = el('div', { class: 'thPop', role: 'menu', 'aria-label': 'Theme' }, el('h4', {}, 'Theme'),
      el('div', { class: 'thList' }, ...GROUPS.flatMap(([title, ids]) => [el('h5', {}, title), ...ids.map((id) => el('button', { type: 'button', role: 'menuitemradio', 'aria-checked': String(id === on), class: 'thOpt' + (id === on ? ' sel' : ''), on: { click: () => { use(id); closePop(); } } }, swatch(id), el('span', {}, BUILT[id].name), id === on ? el('small', {}, 'on') : ''))])),
      el('div', { class: 'thFoot' }, el('button', { type: 'button', on: { click: () => { closePop(); openStudio(); } } }, 'Theme studio'), el('button', { type: 'button', on: { click: () => { closePop(); MCH.app.openPanel('Themes'); } } }, 'All in Settings')));
    document.body.append(pop);
    const r = btn.getBoundingClientRect();
    pop.style.top = Math.round(r.bottom + 4) + 'px';
    pop.style.maxHeight = Math.max(200, innerHeight - r.bottom - 12) + 'px';
    pop.style.left = Math.max(6, Math.min(innerWidth - pop.offsetWidth - 6, Math.round(r.right - pop.offsetWidth))) + 'px';
    const first = pop.querySelector('.thOpt.sel') || pop.querySelector('.thOpt');
    if (first) first.focus();
  }
  document.addEventListener('pointerdown', (e) => { if (pop && !pop.contains(e.target) && !e.target.closest('#themeBtn')) closePop(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pop) closePop(); });
  const btn = document.getElementById('themeBtn');
  if (btn) btn.addEventListener('click', () => togglePop(btn));

  /* ---------- Settings > Colors and text > Themes ---------- */
  function liveRow() {
    const s = el('select', { 'aria-label': 'Theme while live' }, el('option', { value: '' }, 'Keep the same theme'), ...IDS.map((id) => el('option', { value: id, selected: settings.themeLive === id }, BUILT[id].name)));
    s.addEventListener('change', () => { settings.themeLive = s.value; MCH.saveSettings(); MCH.app.applyLook(); });
    return el('label', { class: 'pickRow' }, el('span', {}, 'While I am live'), s);
  }
  // Moving themes can be calmed down to a still background, for a slow PC or less distraction.
  function motionRow() {
    const c = el('input', { type: 'checkbox', checked: settings.themeMotion !== false });
    c.addEventListener('change', () => { settings.themeMotion = c.checked; MCH.saveSettings(); MCH.app.applyLook(); });
    return el('label', { class: 'check' }, c, 'Moving effects in moving themes');
  }
  // Effects while OBS is streaming or recording, and the automatic pause.
  function fpsRows() {
    const save = () => { MCH.saveSettings(); MCH.app.applyLook(); };
    const d = el('select', { 'aria-label': 'Effects while streaming or recording' }, ...Object.entries({ light: 'Light (15 fps)', full: 'Full (30 fps)', off: 'Still (no motion)' })
      .map(([v, t]) => el('option', { value: v, selected: (settings.fxLive || 'light') === v }, t)));
    d.addEventListener('change', () => { settings.fxLive = d.value; save(); });
    const g = el('input', { type: 'checkbox', checked: settings.fxGuard !== false });
    g.addEventListener('change', () => { settings.fxGuard = g.checked; MCH.saveSettings(); });
    const P = MCH.perf, i = P && P.info();
    const now = !i ? 'Not connected to OBS yet, so the automatic pause waits until it is.'
      : 'OBS right now: ' + i.fps + ' fps, CPU ' + i.cpu + '%, ' + (i.missed ? i.missed + ' frames missed in the last 5 seconds.' : 'no frames missed.') + (P.paused() ? ' Effects are paused.' : '');
    return [el('label', { class: 'pickRow' }, el('span', {}, 'While streaming or recording'), d),
      el('label', { class: 'check' }, g, 'Pause all effects by themselves if OBS starts missing frames'),
      el('p', { class: 'dim' }, 'Light draws 15 times a second with half the gift bits. Still shows no motion, only the gift card. The dock checks OBS’s own numbers every 5 seconds. If OBS misses frames while you are live or recording, moving backgrounds and gift animations stop for 3 minutes. Effects never show on stream, and they stop whenever the dock is hidden.'),
      el('p', { class: 'dim' }, now, P && P.paused() ? el('button', { type: 'button', on: { click: () => { P.resume(); MCH.app.renderPanel(); } } }, 'Turn back on now') : '')];
  }
  function cards() {
    return el('div', { class: 'thCards' }, ...IDS.map((id) => {
      const t = id === 'classic' ? Object.assign({}, BASE, { bg: settings.colors.bg, text: settings.colors.text }) : spec(id);
      const back = t.bgMode === 'gradient' ? 'linear-gradient(135deg,' + t.g1 + ',' + t.g2 + ' 60%,' + t.g3 + ')' : t.bg;
      return el('button', { type: 'button', class: 'thCard' + (settings.theme === id ? ' sel' : ''), 'aria-pressed': String(settings.theme === id), on: { click: () => use(id) } },
        el('span', { class: 'thPrev', style: 'background:' + back },
          el('i', { style: 'background:' + t.accent + ';width:70%' }), el('i', { style: 'background:' + t.accent2 + ';width:45%' }), el('i', { style: 'background:' + alpha(t.text, 0.25) + ';width:85%' })),
        el('b', {}, BUILT[id].name, el('small', {}, settings.theme === id ? 'On now' : BUILT[id].kind)));
    }));
  }
  function section() {
    return MCH.app.section('Themes',
      el('p', { class: 'dim' }, 'Click one and the whole dock changes. Classic uses your own colors below. The palette button at the top switches too, without opening Settings.'),
      cards(), liveRow(),
      el('p', { class: 'dim' }, 'Switches when any account goes live, and back when none is.'),
      el('h4', {}, 'Effects and your FPS'), motionRow(), ...fpsRows(),
      el('div', { class: 'row left' }, el('button', { type: 'button', class: 'primary', on: { click: openStudio } }, 'Open Theme studio')));
  }

  /* ---------- Theme studio ---------- */
  function edit(fn) {
    settings.studio = clean(settings.studio);
    fn(settings.studio);
    settings.studio = clean(settings.studio);
    if (settings.theme !== 'mine') settings.theme = 'mine';
    MCH.app.applyLook();
    clearTimeout(edit.t);
    edit.t = setTimeout(() => MCH.saveSettings(), 250);
  }
  const color = (label, get, put) => {
    const i = el('input', { type: 'color', value: get(), 'aria-label': label });
    i.addEventListener('input', () => edit((s) => put(s, i.value)));
    return el('label', { class: 'stRow' }, el('span', {}, label), i);
  };
  const seg = (label, key, opts) => el('div', { class: 'stRow' }, el('span', {}, label), el('span', { class: 'stSeg' }, ...Object.entries(opts).map(([v, t]) => el('button', { type: 'button', class: clean(settings.studio)[key] === v ? 'on' : '', 'aria-pressed': String(clean(settings.studio)[key] === v), on: { click: () => { edit((s) => { s[key] = v; }); MCH.app.renderPanel(); } } }, t))));
  // A dropdown, for lists too long for a row of buttons.
  const drop = (label, key, opts) => { const d = el('select', { 'aria-label': label }, ...Object.entries(opts).map(([v, t]) => el('option', { value: v, selected: clean(settings.studio)[key] === v }, t))); d.addEventListener('change', () => { edit((st) => { st[key] = d.value; }); }); return el('div', { class: 'stRow' }, el('span', {}, label), d); };
  const range = (label, key, min, max, unit) => {
    const v = el('small', {}, clean(settings.studio)[key] + unit);
    const r = el('input', { type: 'range', min, max, value: clean(settings.studio)[key], 'aria-label': label });
    r.addEventListener('input', () => { v.textContent = r.value + unit; edit((s) => { s[key] = Number(r.value); }); });
    return el('label', { class: 'stRow' }, el('span', {}, label), el('span', { class: 'stRange' }, r, v));
  };
  const toggle = (label, k) => {
    const c = el('input', { type: 'checkbox', checked: clean(settings.studio).fx[k] });
    c.addEventListener('change', () => edit((s) => { s.fx[k] = c.checked; }));
    return el('label', { class: 'check' }, c, label);
  };
  const code = (t) => 'MCH-THEME:' + btoa(unescape(encodeURIComponent(JSON.stringify(clean(t)))));
  function fromCode(text) {
    const m = /MCH-THEME:([A-Za-z0-9+/=]+)/.exec(text || '');
    if (!m) return null;
    try { return clean(JSON.parse(decodeURIComponent(escape(atob(m[1]))))); } catch { return null; }
  }
  function studioPage() {
    const A = MCH.app, s = clean(settings.studio);
    const startFrom = el('div', { class: 'thStart' }, el('small', {}, 'Start from'), ...IDS.filter((id) => id !== 'mine').map((id) => el('button', { type: 'button', class: 'thChip', on: { click: async () => {
      if (!await A.ask('Start My theme from ' + BUILT[id].name + '? This replaces what is in the studio now.', 'Start from it')) return;
      edit((x) => Object.assign(x, id === 'classic' ? Object.assign({}, BASE, { bg: settings.colors.bg, text: settings.colors.text, names: Object.assign({}, settings.colors.names), mod: settings.colors.mod }) : spec(id)));
      A.renderPanel();
    } } }, swatch(id), BUILT[id].name)));
    const paste = el('input', { type: 'text', placeholder: 'Paste a theme code', 'aria-label': 'Theme code', spellcheck: false });
    const usePaste = async () => {
      const t = fromCode(paste.value);
      if (!t) { A.toast('That is not a theme code. It starts with MCH-THEME:'); return; }
      if (!await A.ask('Put this theme in the studio? It replaces what is there now.', 'Use it')) return;
      edit((x) => Object.assign(x, t));
      A.renderPanel();
      A.toast('Theme loaded');
    };
    return [A.head('Theme studio'),
      el('p', { class: 'dim' }, 'Everything here changes the dock right away, as "My theme". Close the studio to see it on your chat.'),
      settings.theme !== 'mine' ? el('p', { class: 'warn' }, 'My theme is not on. Change anything here, or ', el('button', { type: 'button', class: 'link', on: { click: () => use('mine') } }, 'turn it on now'), '.') : '',
      startFrom, A.sample(),
      el('div', { class: 'stGrid' },
        el('div', { class: 'stCard' }, el('h3', {}, 'Colors'),
          color('Accent', () => s.accent, (x, v) => { x.accent = v; }), color('Alert color', () => s.accent2, (x, v) => { x.accent2 = v; }),
          color('Background', () => s.bg, (x, v) => { x.bg = v; }), color('Boxes', () => s.box, (x, v) => { x.box = v; }),
          color('Text', () => s.text, (x, v) => { x.text = v; }), color('Faint text', () => s.dim, (x, v) => { x.dim = v; }),
          color('Lines', () => s.line, (x, v) => { x.line = v; }), color('Numbers', () => s.num, (x, v) => { x.num = v; }),
          color('Text on buttons', () => s.onAccent, (x, v) => { x.onAccent = v; })),
        el('div', { class: 'stCard' }, el('h3', {}, 'Background and names'),
          seg('Background', 'bgMode', { solid: 'Solid', gradient: 'Gradient' }),
          ...(s.bgMode === 'gradient' ? [color('Gradient 1', () => s.g1, (x, v) => { x.g1 = v; }), color('Gradient 2', () => s.g2, (x, v) => { x.g2 = v; }), color('Gradient 3', () => s.g3, (x, v) => { x.g3 = v; })] : []),
          seg('Name colors', 'nameMode', { platform: 'Platform', theme: 'Accent', own: 'Viewer’s own' }),
          ...(s.nameMode === 'platform' ? Object.entries(MCH.look.platforms).map(([p, n]) => color(n + ' names', () => s.names[p], (x, v) => { x.names[p] = v; })) : []),
          color('Mod highlight', () => s.mod, (x, v) => { x.mod = v; })),
        el('div', { class: 'stCard' }, el('h3', {}, 'Shape and text'),
          range('Corners', 'radius', 0, 18, ' px'), seg('Spacing', 'density', { compact: 'Compact', cozy: 'Cozy', roomy: 'Roomy' }),
          drop('Moving background', 'motion', { '': 'None', spotlight: 'Spotlight', galaxy: 'Galaxy', lava: 'Lava', synth: 'Synthwave', fireflies: 'Fireflies', snow: 'Snowfall', borealis: 'Northern Lights', ocean: 'Deep Sea', embers: 'Campfire', sakura: 'Cherry Blossom', bokeh: 'City Lights', coderain: 'Code Rain' }),
          seg('Font', 'font', FONTS), seg('Names', 'nameStyle', { bold: 'Bold', caps: 'CAPS', plain: 'Plain' }), range('Box see-through', 'see', 0, 70, '%')),
        el('div', { class: 'stCard' }, el('h3', {}, 'Effects'),
          toggle('Frosted glass boxes', 'glass'), toggle('Glow on big alerts', 'glow'), toggle('Chat bubbles', 'bubbles'),
          toggle('Neon borders', 'neon'), toggle('Scanlines', 'scan'), toggle('Every other line shaded', 'stripes'),
          el('p', { class: 'dim' }, 'Frosted glass shows best with a gradient and some see-through.'))),
      el('div', { class: 'stCard' }, el('h3', {}, 'Share'),
        el('p', { class: 'dim' }, 'A share code is the whole theme in one line. It holds only colors and choices, nothing about your accounts.'),
        el('div', { class: 'row left' }, el('button', { type: 'button', class: 'primary', on: { click: async () => A.toast(await MCH.copy(code(settings.studio)) ? 'Theme code copied' : 'Could not copy') } }, 'Copy share code')),
        el('div', { class: 'row left' }, paste, el('button', { type: 'button', on: { click: usePaste } }, 'Use code'))),
      el('div', { class: 'row left' },
        el('button', { type: 'button', on: { click: async () => { if (await A.ask('Reset My theme to the starting colors?', 'Reset')) { settings.studio = clean(BASE); MCH.saveSettings(); MCH.app.applyLook(); A.renderPanel(); } } } }, 'Reset'),
        el('button', { type: 'button', on: { click: () => A.openPanel('Themes') } }, 'Back to Themes'))];
  }
  function openStudio() { MCH.app.openPage(studioPage); }

  MCH.themes = { apply, colors, current, use, section, openStudio, spec, clean, IDS, BUILT, BASE, code, fromCode, active };
})();
