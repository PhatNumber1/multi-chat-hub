(function () {
  'use strict';
  // After Uninstall removed everything, a new install brings reset.js once: clear what the
  // uninstaller could not reach (settings, totals) before anything reads them.
  try {
    const id = typeof window !== 'undefined' && window.MCH_RESET;
    if (typeof id === 'string' && /^[0-9a-f]{1,64}$/.test(id) && localStorage.getItem('mch.reset') !== id) {
      for (const k of Object.keys(localStorage)) if (k.startsWith('mch.')) localStorage.removeItem(k);
      for (const db of ['mch-secrets', 'mch-history', 'mch-search']) indexedDB.deleteDatabase(db);
      localStorage.setItem('mch.reset', id);
    }
  } catch { /* storage unavailable */ }
  // Clicks and keys that parts of the dock listen for everywhere also count in a tab's own window (js/popout.js).
  if (typeof document !== 'undefined' && document.addEventListener) {
    const heard = new Set(), more = new Set(), add = document.addEventListener.bind(document), drop = document.removeEventListener.bind(document);
    const each = (fn) => { for (const d of more) { if (d.defaultView) fn(d); else more.delete(d); } };
    document.addEventListener = (t, fn, o) => { add(t, fn, o); if (t === 'click' || t === 'keydown') { heard.add([t, fn, o]); each((d) => d.addEventListener(t, fn, o)); } };
    document.removeEventListener = (t, fn, o) => { drop(t, fn, o); for (const h of heard) if (h[0] === t && h[1] === fn) heard.delete(h); each((d) => d.removeEventListener(t, fn, o)); };
    MCH.onDoc = (d) => { more.add(d); for (const [t, fn, o] of heard) d.addEventListener(t, fn, o); };
  }
  // All chat text goes in through textContent, never as HTML.
  MCH.el = function (tag, props, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === 'class') n.className = v;
      else if (k === 'on') for (const [ev, fn] of Object.entries(v)) n.addEventListener(ev, fn);
      else if (k in n) n[k] = v;
      else n.setAttribute(k, v);
    }
    n.append(...kids.filter((x) => x != null));
    return n;
  };

  // Simple rounded line drawings, all on a 24 by 24 grid.
  const ICONS = {
    eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    people: 'M16 20v-1.5a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4V20M9 3.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM22 20v-1.5a4 4 0 0 0-3-3.9M15.5 3.7a3.5 3.5 0 0 1 0 6.6',
    stream: 'M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM7.8 16.2a6 6 0 0 1 0-8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 19.1a10 10 0 0 1 0-14.2M19.1 4.9a10 10 0 0 1 0 14.2',
    record: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    backtrack: 'M3 4v5h5M3.5 9a9 9 0 1 1-.4 4M12 8v4.5l3 2',
    virtual_cam: 'M4 6h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM15 10.5l6-3.5v10l-6-3.5',
    heart: 'M12 20.5 4.2 12.7a5 5 0 0 1 7.1-7l.7.7.7-.7a5 5 0 0 1 7.1 7z',
    chat: 'M21 11.5a8 8 0 0 1-8 8H4.5l1.7-3.3A8 8 0 1 1 21 11.5z',
    chatOff: 'M9 4.6A8 8 0 0 1 20 15.4M17.2 18.4a8 8 0 0 1-4.2 1.1H4.5l1.7-3.3A8 8 0 0 1 5.8 7.6M3 3l18 18',
    shield: 'M12 2.5 20 5.5v6c0 4.7-3.2 8.3-8 10-4.8-1.7-8-5.3-8-10v-6z',
    person: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.5 21v-1a5 5 0 0 1 5-5h5a5 5 0 0 1 5 5v1',
    link: 'M10 14a4 4 0 0 0 5.7 0l3.5-3.5a4 4 0 0 0-5.7-5.7L12 6.3M14 10a4 4 0 0 0-5.7 0l-3.5 3.5a4 4 0 0 0 5.7 5.7L12 17.7',
    ok: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12.3l2.7 2.7L16 9.6',
    wait: 'M20 12a8 8 0 1 1-2.5-5.8M20 3v5h-5',
    bad: 'M12 3.5 2.5 20h19zM12 10v4.5M12 17.2v.1',
    help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.3 9.4a2.8 2.8 0 1 1 4.1 2.4c-.9.5-1.4 1.1-1.4 2.1M12 17v.1',
    search: 'M10.5 3.5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM15.7 15.7 21 21',
    clean: 'M9 3.5H3.5V9M15 3.5h5.5V9M9 20.5H3.5V15M15 20.5h5.5V15',
    gear: 'M12 8.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4zM12 5.4a6.6 6.6 0 1 0 0 13.2 6.6 6.6 0 0 0 0-13.2zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1',
    line: 'M3 17l6-6 4 4 8-8M15 7h6v6',
    personPlus: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M19 8v6M16 11h6',
    star: 'M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2-5.6-3.1L6.4 20l1.2-6.2L3 9.5l6.3-.8z',
    clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2',
    heartSolid: 'M12 20.5S3 15 3 8.8A4.8 4.8 0 0 1 12 6.5a4.8 4.8 0 0 1 9 2.3C21 15 12 20.5 12 20.5z',
    crown: 'M3 8l4.5 4L12 5l4.5 7L21 8l-2 10H5z',
    chart: 'M4 20V11M10 20V5M16 20v-6M21 20H3',
    bag: 'M5 8h14l1 13H4zM8.5 8V6.5a3.5 3.5 0 0 1 7 0V8',
    reply: 'M10 5 4 11l6 6M4 11h9a7 7 0 0 1 7 7v1',
    bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4',
    pencil: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
    gift: 'M4 9h16v4H4zM6 13v7h12v-7M12 9v11M12 9c-3 0-5-1-5-3s3-2 5 3c2-5 5-5 5-3s-2 3-5 3',
    bang: 'M8 4v10M8 19v.1M14 8h6M14 13h6M14 18h4',
    smile: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8.5 10v.1M15.5 10v.1M8 14.2a4.6 4.6 0 0 0 8 0z', popper: 'M9 8.5 4 20l11.5-5zM9 8.5c.4 3 3 6 6.5 6.5M12.5 7.5c1.8-1 1.8-2.6 1-4M16.5 11c1.4-1.5 3-1.6 4.5-.8M16 7.5l2.5-2.5M19.5 15.5h.1M8 4.5h.1',
    gem: 'M6 4h12l3.5 5L12 20.5 2.5 9zM2.5 9h19M9 4l3 5 3-5M12 9v11.5', bits: 'M12 2.5 19 9l-7 12.5L5 9zM5 9l7 3 7-3', follow: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6 1.5 0 2.8.4 3.9 1.1M15 18l2 2 4.5-4.5',
    pts: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 8h4a2.5 2.5 0 0 1 0 5H9V8zM9 13v4', mega: 'M3 10v4h3l6 4V6L6 10zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11', vol: 'M3 10v4h4l5 4V6L7 10zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11', volOff: 'M3 10v4h4l5 4V6L7 10zM16 9l5 6M21 9l-5 6', pause: 'M8 5v14M16 5v14', trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3', play: 'M7 4.5v15l12-7.5z',
    split: 'M3.5 5h17v14h-17zM13 5v14', popout: 'M10 5H4v15h15v-6M14 4h6v6M20 4l-9 9',
    phone: 'M8 2.5h8a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20V4A1.5 1.5 0 0 1 8 2.5zM11 18.5h2',
    clip: 'M4 9h16v11H4zM4 9l1-4.5h15.5L20 9M9.5 4.6 8 9M14.5 4.6 13 9', move: 'M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3', flag: 'M5 21V4h13l-3 4.5 3 4.5H5', play: 'M7 4.5v15l12-7.5z', stop: 'M6.5 6.5h11v11h-11z', ad: 'M3 6h18v12H3zM7 15l2-6 2 6M7.7 13h2.6M14 9v6h1.2a2.2 2.2 0 0 0 2.2-2.2v-1.6A2.2 2.2 0 0 0 15.2 9z',
    pin: 'M9 3.5h6l-.8 6.5 3.3 3.5h-11L9.8 10zM12 13.5V21', close: 'M6 6l12 12M18 6 6 18', bubble: 'M4 4.5h16v11.5h-6L9.5 20v-4H4zM8.2 10.3h.1M12 10.3h.1M15.8 10.3h.1',
    plus: 'M12 5v14M5 12h14', up: 'M5 15l7-7 7 7', down: 'M5 9l7 7 7-7',
  };
  MCH.svg = function (box, cls, ...paths) {
    const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg');
    for (const [k, v] of Object.entries({ viewBox: box, class: cls, 'aria-hidden': 'true' })) s.setAttribute(k, v);
    for (const p of paths) {
      const n = document.createElementNS(ns, 'path');
      for (const [k, v] of Object.entries(p)) n.setAttribute(k, v);
      s.append(n);
    }
    return s;
  };
  MCH.icon = (name) => MCH.svg('0 0 24 24', 'ico' + (name === 'star' || name === 'heartSolid' ? ' solid' : ''), { d: ICONS[name] });
  const LOGOS = {
    twitch: 'M3 1 1 4v9h3v2h2l2-2h3l4-4V1H3zm11 7-2 2H9l-2 2v-2H4V2h10v6zM11 4h1.3v3.5H11V4zM7.5 4h1.3v3.5H7.5V4z',
    tiktok: 'M8.5 1H11c.2 1.9 1.4 3.2 3.2 3.4v2.4c-1.2 0-2.3-.4-3.2-1v4.7A4.4 4.4 0 1 1 6.6 6.1c.3 0 .5 0 .8.1v2.5a2 2 0 1 0 1.2 1.8V1z',
    youtube: 'M2.5 3h11A1.5 1.5 0 0 1 15 4.5v7a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 1 11.5v-7A1.5 1.5 0 0 1 2.5 3zM6.5 5.5v5l4-2.5z',
    kick: 'M2 1h4v4h1V3.5h1.5V1H14v5h-2v1.5h-1v1h1V10h2v5H8.5v-2.5H7V11H6v4H2z',
    facebook: 'M9.2 15V9.3h1.9l.3-2.3H9.2V5.6c0-.7.2-1.1 1.1-1.1h1.2V2.4c-.2 0-.9-.1-1.7-.1-1.7 0-2.9 1-2.9 3v1.7H5v2.3h1.9V15z',
    instagram: 'M4.5 1h7A3.5 3.5 0 0 1 15 4.5v7a3.5 3.5 0 0 1-3.5 3.5h-7A3.5 3.5 0 0 1 1 11.5v-7A3.5 3.5 0 0 1 4.5 1zm0 1.5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2zM8 4.8a3.2 3.2 0 1 1 0 6.4 3.2 3.2 0 0 1 0-6.4zm0 1.5a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4zm3.8-2.9a.8.8 0 1 1 0 1.6.8.8 0 0 1 0-1.6z',
    rumble: 'M4 3.2C4 1.9 5.4 1.1 6.6 1.8l6.3 4c1.5.9 1.5 3.1 0 4l-6.3 4c-1.2.7-2.6-.1-2.6-1.4zm2.6 2.2v5.2L10.7 8z',
  };
  const LETTERS = { x: 'X', other: '↗' };
  MCH.logo = function (platform) {
    if (!LOGOS[platform]) return MCH.el('span', { class: 'pf', 'aria-hidden': 'true' }, LETTERS[platform] || '?');
    const s = MCH.svg('0 0 16 16', 'logo ' + platform, { d: LOGOS[platform], 'fill-rule': 'evenodd' });
    s.removeAttribute('aria-hidden');
    s.setAttribute('role', 'img');
    s.setAttribute('aria-label', MCH.look.platforms[platform]);
    return s;
  };
  const pen = { fill: 'none', stroke: '#fff', 'stroke-width': 20, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  MCH.brand = () => MCH.svg('0 0 256 256', 'brand', { d: 'M58 0h140a58 58 0 0 1 58 58v140a58 58 0 0 1-58 58H58a58 58 0 0 1-58-58V58A58 58 0 0 1 58 0z', fill: '#5B2FC4' },
    { d: 'M166 76a28 28 0 0 0-28-28H72a28 28 0 0 0-28 28v82l28-26', ...pen }, { d: 'M124 98h60a28 28 0 0 1 28 28v82l-28-26h-60a28 28 0 0 1-28-28v-28a28 28 0 0 1 28-28z', ...pen });

  MCH.time12 = (d) => new Date(d).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });

  // Chat lines show the time the way Twitch does, such as 1:04.
  MCH.timeChat = (d) => MCH.time12(d).replace(/\s*[AP]M$/i, '');

  // "45", "30s", "5m", "2h", "1d" -> seconds. A bare number is minutes. Null when invalid.
  MCH.parseDuration = function (text) {
    const m = /^\s*(\d+)\s*([smhd]?)\s*$/i.exec(text || '');
    if (!m) return null;
    const secs = Number(m[1]) * { s: 1, m: 60, h: 3600, d: 86400 }[(m[2] || 'm').toLowerCase()];
    return secs >= 1 && secs <= 1209600 ? secs : null; // Twitch's limit is two weeks
  };

  MCH.copy = async function (text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* blocked in some docks */ }
    const t = MCH.el('textarea', { value: text });
    document.body.append(t);
    t.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* leave ok false */ }
    t.remove();
    return ok;
  };

  // Splits text into plain parts and web links. Only http and https are ever links.
  MCH.linkify = function (text) {
    const out = [], re = /\b(?:https?:\/\/|www\.)[^\s<>"'`]+|\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|net|org|tv|gg|io|co|me|live|link|app|dev|shop|store|xyz|us|uk|ca|de|fr|be|ly|to|fm|ai|info|news|games|stream)(?:\/[^\s<>"'`]*)?(?![\w@])/gi;
    let at = 0;
    for (const m of text.matchAll(re)) {
      if (m.index > 0 && /[@\w]/.test(text[m.index - 1])) continue; // part of an e-mail address
      const raw = m[0].replace(/[.,!?;:]+$/, '').replace(/\)+$/, (p) => (m[0].includes('(') ? p : ''));
      let u;
      try { u = new URL(/^https?:/i.test(raw) ? raw : 'https://' + raw); } catch { continue; }
      if (!/^https?:$/.test(u.protocol) || u.username || u.password || !u.hostname.includes('.')) continue;
      if (m.index > at) out.push({ text: text.slice(at, m.index) });
      out.push({ text: raw, href: u.href });
      at = m.index + raw.length;
    }
    if (at < text.length) out.push({ text: text.slice(at) });
    return out;
  };

  MCH.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
})();
