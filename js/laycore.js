(function () {
  'use strict';
  // The layout made with Move things, as plain data. A node is one of:
  //   { id, s, px }        one piece
  //   { g: [ids], on, s }  pieces stacked in one spot, with tabs
  //   { d: 'row' | 'col', k: [nodes], s }  pieces side by side, or one above the other
  // s: its share of the space. px: a height set by hand. Nothing here touches the page, so it can be tested.
  const PIECE = /^(live|all|accts|tabs|chat|act|send|watch|clips|a:[\w-]{1,40}|b[0-9a-z]{1,12})$/;
  const L = (id, s) => (s ? { id, s } : { id });
  const node = (ids, on) => (ids.length > 1 ? { g: [...ids], on: ids.includes(on) ? on : ids[0] } : L(ids[0]));
  const leaves = (n) => (!n ? [] : n.id ? [n.id] : n.g ? [...n.g] : n.k.flatMap(leaves));
  const bare = (n) => { const o = Object.assign({}, n); delete o.s; delete o.px; return o; };

  // Tidies after a change: empty groups go, a group of one becomes that one, rows in rows join up.
  function clean(n) {
    if (!n || n.id) return n || null;
    const keep = (x) => { const o = bare(x); if (n.s) o.s = n.s; if (n.px) o.px = n.px; return o; };
    if (n.g) {
      if (!n.g.length) return null;
      if (n.g.length === 1) return keep(L(n.g[0]));
      if (!n.g.includes(n.on)) n.on = n.g[0];
      return n;
    }
    // A row inside a row joins it, and its pieces share the space it had.
    n.k = n.k.map(clean).filter(Boolean).flatMap((k) => {
      if (!k.k || k.d !== n.d) return [k];
      const sum = k.k.reduce((t, x) => t + (x.s || 1), 0), sized = !!k.s || k.k.some((x) => x.s);
      return k.k.map((x) => { const o = Object.assign({}, x); delete o.s; if (sized) o.s = (k.s || 1) * (x.s || 1) / sum; return o; });
    });
    if (!n.k.length) return null;
    return n.k.length === 1 ? keep(n.k[0]) : n;
  }
  function cut(n, id) {
    if (!n) return null;
    if (n.id) return n.id === id ? null : n;
    if (n.g) {
      const i = n.g.indexOf(id);
      if (i >= 0) { n.g.splice(i, 1); if (n.on === id) n.on = n.g[Math.max(0, i - 1)]; }
      return n.g.length ? n : null;
    }
    n.k = n.k.map((k) => cut(k, id)).filter(Boolean);
    return n.k.length ? n : null;
  }
  // Puts x beside the piece `to`, or on a side of the whole window when `to` is empty. side 'tabs' stacks them.
  function put(n, to, side, x, share) {
    if (!n) return x;
    const d = side === 'left' || side === 'right' ? 'row' : 'col', first = side === 'left' || side === 'top';
    if (!to) {
      if (d === 'row') { x = Object.assign({}, x, { s: 0.25 }); n = Object.assign({}, n, { s: 0.75 }); }
      return { d, k: first ? [x, n] : [n, x] };
    }
    if (n.id === to || (n.g && n.g.includes(to))) {
      const size = n.s ? { s: n.s } : {};
      if (side === 'tabs') { const more = leaves(x); return Object.assign({ g: [...leaves(n), ...more], on: x.on || more[0] }, size, n.px ? { px: n.px } : {}); }
      const m = bare(n);
      if (share && d === 'row') { x = Object.assign({}, x, { s: share }); m.s = 1 - share; }
      return Object.assign({ d, k: first ? [x, m] : [m, x] }, size);
    }
    if (n.k) n.k = n.k.map((k) => put(k, to, side, x, share));
    return n;
  }
  // Moves pieces: takes them out, then puts them down together.
  // Past a neighbour in the same row or column it only changes places, so every piece keeps its size.
  function swap(n, ids, to, side) {
    if (!n || !n.k) return false;
    const d = side === 'left' || side === 'right' ? 'row' : side === 'top' || side === 'bottom' ? 'col' : '', is = (k, id) => k.id === id || (!!k.g && k.g.includes(id));
    const i = n.k.findIndex((k) => leaves(k).length === ids.length && !k.k && ids.every((id) => is(k, id))), j = n.k.findIndex((k) => is(k, to));
    if (n.d !== d || i < 0 || j < 0 || i === j) return n.k.some((k) => swap(k, ids, to, side));
    const [x] = n.k.splice(i, 1), at = n.k.findIndex((k) => is(k, to));
    n.k.splice(at + (side === 'right' || side === 'bottom' ? 1 : 0), 0, x);
    return true;
  }
  function move(tree, ids, to, side, on, share) {
    if (to && swap(tree, ids, to, side)) return clean(tree);
    let t = tree;
    for (const id of ids) t = cut(t, id);
    t = clean(t);
    const at = to && leaves(t).includes(to) ? to : '';
    return clean(put(t, at, !at && side === 'tabs' ? 'bottom' : side, node(ids, on), share));
  }
  // Shows one tab of a stack. True when the piece was in one.
  function show(n, id) {
    if (!n || n.id) return false;
    if (n.g) { if (!n.g.includes(id)) return false; n.on = id; return true; }
    return n.k.some((k) => show(k, id));
  }
  // Saved layouts can be old or damaged: every piece once, known names only, sizes in range.
  function sanitize(v) {
    const seen = new Set();
    const ok = (id) => typeof id === 'string' && PIECE.test(id) && !seen.has(id) && seen.size < 80 && !!seen.add(id);
    const size = (a, o) => { if (Number.isFinite(a.s) && a.s > 0) o.s = Math.min(100, Math.max(0.05, a.s)); if (Number.isFinite(a.px) && a.px > 0) o.px = Math.min(4000, Math.max(30, a.px)); return o; };
    const walk = (a, deep) => {
      if (!a || typeof a !== 'object' || deep > 12) return null;
      if (typeof a.id === 'string') return ok(a.id) ? size(a, { id: a.id }) : null;
      if (Array.isArray(a.g)) { const g = a.g.filter(ok); return g.length ? size(a, { g, on: g.includes(a.on) ? a.on : g[0] }) : null; }
      if (Array.isArray(a.k) && (a.d === 'row' || a.d === 'col')) { const k = a.k.slice(0, 40).map((x) => walk(x, deep + 1)).filter(Boolean); return k.length ? size(a, { d: a.d, k }) : null; }
      return null;
    };
    const o = v && typeof v === 'object' ? v : {}, t = clean(walk(o.t, 0)), z = o.z;
    const look = z && typeof z === 'object' && ['', 'snug', 'tinySize', 'mini'].includes(z.c) && z.w > 0 && z.h > 0 ? { z: { c: z.c, w: Number(z.w), h: Number(z.h) } } : {};
    return { ...look, on: o.on === true && !!t, t, hide: [...new Set((Array.isArray(o.hide) ? o.hide : []).filter((x) => typeof x === 'string' && PIECE.test(x)))].slice(0, 80), lock: o.lock === true };
  }
  // Tabs you made: { id, name, b: [{ k: what it does, l: its name, o: its option, c: color, a: account }] }
  const HEX = /^#[0-9a-f]{6}$/i;
  function boards(v) {
    const ids = new Set();
    return (Array.isArray(v) ? v : []).filter((x) => x && typeof x === 'object' && /^b[0-9a-z]{1,12}$/.test(x.id) && !ids.has(x.id) && ids.add(x.id)).slice(0, 20).map((x) => ({
      id: x.id, name: (typeof x.name === 'string' && x.name.trim() ? x.name.trim() : 'My tab').slice(0, 24),
      b: (Array.isArray(x.b) ? x.b : []).filter((b) => b && typeof b === 'object' && typeof b.k === 'string' && /^[a-z]{2,8}(:[a-zA-Z0-9]{1,20})?$/.test(b.k)).slice(0, 80)
        .map((b) => ({ k: b.k, l: typeof b.l === 'string' ? b.l.slice(0, 24) : '', o: typeof b.o === 'string' ? b.o.slice(0, 500) : '', c: HEX.test(b.c || '') ? b.c.toLowerCase() : '', a: typeof b.a === 'string' && /^[\w-]{1,40}$/.test(b.a) ? b.a : '' })),
    }));
  }

  /* ---------- profiles ---------- */
  // These are about you and this PC, not about how the dock looks, so every profile shares them.
  const SHARED = ['lookVersion', 'accounts', 'twitchClientId', 'historyDays', 'historyRestore', 'recapAuto', 'demo', 'themes', 'filterWords', 'filterPeek', 'commands', 'commandsOn', 'commandsOff', 'seOn', 'seChannel',
    'infoPresets', 'modLinks', 'endMap', 'liveNames', 'liveTags', 'goLiveUsed', 'raidFirst', 'raidNever', 'todayFrom', 'shopUrl', 'obsPort', 'obsAuto', 'acctAuto', 'pinKeep', 'pointsName', 'watchList', 'watchHide', 'modNewDone', 'clip', 'confirmLive', 'confirmBans', 'askLinks'];
  const own = (s) => { const o = JSON.parse(JSON.stringify(s)); for (const k of SHARED) delete o[k]; delete o.clean; delete o.statsMode; return o; };
  // The settings after switching: the profile's own, with everything shared kept as it is now.
  function mix(now, saved) {
    const o = Object.assign({}, now, saved && typeof saved === 'object' ? own(saved) : {});
    for (const k of SHARED) if (k in now) o[k] = now[k];
    o.clean = o.statsMode = false;
    return o;
  }
  const cleanName = (n) => (typeof n === 'string' ? n.replace(/\s+/g, ' ').trim().slice(0, 30) : '');
  function book(v) {
    const o = v && typeof v === 'object' ? v : {}, ids = new Set();
    const list = (Array.isArray(o.list) ? o.list : []).filter((p) => p && typeof p === 'object' && /^p[0-9a-z]{1,12}$/.test(p.id) && cleanName(p.name) && !ids.has(p.id) && ids.add(p.id)).slice(0, 30)
      .map((p) => ({ id: p.id, name: cleanName(p.name), data: p.data && typeof p.data === 'object' ? p.data : null }));
    // The first time: Default is what you have now, and three more to change as you like.
    if (!list.some((p) => p.id === 'p0')) list.unshift({ id: 'p0', name: 'Default', data: null });
    if (!Array.isArray(o.list)) for (const n of [1, 2, 3]) list.push({ id: 'p' + n, name: 'Profile ' + n, data: null });
    return { cur: list.some((p) => p.id === o.cur) ? o.cur : 'p0', list };
  }

  MCH.layCore = { L, node, leaves, clean, cut, put, move, show, sanitize, boards, SHARED, own, mix, book, cleanName, PIECE };
})();
