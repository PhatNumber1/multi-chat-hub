(function () {
  'use strict';
  // Any tab in a window of its own. The real part is moved there, never copied, so nothing connects twice.
  // Closing the window puts it back. The dock does all the work; these windows only show it.
  const { el, settings } = MCH;
  const { toast, section, arrangeTabs, closePanel } = MCH.app;
  const gid = document.getElementById.bind(document), one = document.querySelector.bind(document), all = document.querySelectorAll.bind(document);
  const body = document.body, nav = gid('tabs'), STORE = 'mch.pops';
  const wins = new Map(); // tab -> { key, w, doc, host, page, nodes }
  const has = (k) => wins.has(k);
  const cfg = () => settings.pop;
  const idOf = { activity: 'tabActivity', clips: 'tabClips', live: 'tabLive', stream: 'tabStream', commands: 'tabCommands', mod: 'mod', chat: 'tabChat' };
  const keyOf = (b) => Object.keys(idOf).find((k) => idOf[k] === b.id) || (b.id.startsWith('tab-') ? b.id.slice(4) : '');
  const known = (k) => !!idOf[k] || settings.boards.some((b) => b.id === k);
  const nameOf = (k) => { const b = gid(idOf[k] || 'tab-' + k); return (b && b.title) || 'Tab'; };

  /* ---------- finding parts that are in another window ---------- */
  const docs = () => [...wins.values()].filter((o) => !o.w.closed).map((o) => o.doc);
  const first = (own, fn) => { if (own || !wins.size) return own; for (const d of docs()) { const n = fn(d); if (n) return n; } return null; };
  document.getElementById = (id) => first(gid(id), (d) => d.getElementById(id));
  document.querySelector = (s) => first(one(s), (d) => d.querySelector(s));
  document.querySelectorAll = (s) => (wins.size ? [...all(s), ...docs().flatMap((d) => [...d.querySelectorAll(s)])] : all(s));
  const active = Object.getOwnPropertyDescriptor(Document.prototype, 'activeElement').get;
  Object.defineProperty(document, 'activeElement', { configurable: true, get() { const d = wins.size && !document.hasFocus() ? docs().find((x) => x.hasFocus()) : null; return active.call(d || document); } });

  /* ---------- what is remembered ---------- */
  const mem = { open: [], at: {} };
  try {
    const o = JSON.parse(localStorage.getItem(STORE)) || {};
    if (Array.isArray(o.open)) mem.open = o.open.filter((k) => typeof k === 'string').slice(0, 30);
    if (o.at && typeof o.at === 'object') for (const [k, v] of Object.entries(o.at).slice(0, 60)) if (Array.isArray(v) && v.length === 4 && v.every(Number.isFinite)) mem.at[k] = v;
  } catch { /* nothing saved, or damaged */ }
  let kept = JSON.stringify(mem), leaving = false;
  function keep() { const s = JSON.stringify(mem); if (s === kept) return; kept = s; try { localStorage.setItem(STORE, s); } catch { /* storage unavailable */ } }
  function where(k, w) { if (!w.closed && w.innerWidth > 60 && w.innerHeight > 60) mem.at[k] = [w.screenX, w.screenY, w.innerWidth, w.innerHeight].map(Math.round); }

  /* ---------- the windows look like the dock ---------- */
  const NOT = ['moved', 'split', 'sideways', 'sendSide', 'sendTop', 'tab-activity', 'tabsBottom', 'statsMode', 'clean', 'fx-motion', 'grab', 'gfShake', 'actPiece', 'watchPiece', 'layLock'];
  function dress(o) {
    const d = o.doc;
    d.documentElement.style.cssText = document.documentElement.style.cssText;
    d.body.style.cssText = body.style.cssText;
    d.body.className = [...body.classList].filter((c) => !NOT.includes(c)).join(' ') + ' popWin';
    d.title = nameOf(o.key) + ' - Multi Chat Hub';
  }
  const same = new MutationObserver(() => { for (const o of wins.values()) if (!o.w.closed) dress(o); });
  same.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
  same.observe(body, { attributes: true, attributeFilter: ['style', 'class'] });

  // Messages, questions and viewer menus show in the window you last clicked in.
  let at = body;
  function floats(to) {
    if (at === to) return;
    for (const id of ['toast', 'menu', 'card', 'dialog']) { const n = document.getElementById(id); if (n && n.parentNode !== to && !n.open) to.append(n); }
    at = to;
  }
  document.addEventListener('pointerdown', () => floats(body), true);

  /* ---------- out ---------- */
  const note = el('div', { id: 'popNote', class: 'popNote' }, el('p', {}, 'Chat is in its own window.'),
    el('div', { class: 'row' }, el('button', { type: 'button', class: 'primary', on: { click: () => focus('chat') } }, 'Show it'), el('button', { type: 'button', on: { click: () => close('chat') } }, 'Bring it back')));
  function focus(k) { const o = wins.get(k); if (o) try { o.w.focus(); } catch { /* the window is going away */ } }
  function open(k, spot) {
    if (has(k)) { focus(k); return true; }
    if (!known(k)) return false;
    const size = k === 'chat' ? [460, 720] : k === 'mod' || k === 'stream' ? [520, 720] : [420, 640], old = cfg().place ? mem.at[k] : null;
    const r = old ? [...old] : [window.screenX + 60 + wins.size * 30, window.screenY + 60 + wins.size * 30, ...size];
    if (spot) { r[0] = Math.round(spot[0]); r[1] = Math.round(spot[1]); }
    const w = window.open('about:blank', 'mchPop_' + k, 'popup,left=' + r[0] + ',top=' + r[1] + ',width=' + r[2] + ',height=' + r[3]);
    let d = null;
    try { d = w && w.document; } catch { /* not ours to use */ }
    if (!d) { toast('A window for ' + nameOf(k) + ' could not open.'); return false; }
    // If its page is open in the dock now, that closes first.
    if (MCH.app.pageIs(k)) closePanel();
    if (k === 'mod') MCH.mod.close();
    const stay = k === 'chat' && MCH.app.isFollowing();
    const o = { key: k, w, doc: d, host: null, page: null, piece: k === 'activity' && !!MCH.layout && MCH.layout.has('act'), nodes: [] };
    d.documentElement.lang = 'en';
    d.head.replaceChildren();
    d.body.replaceChildren();
    const css = d.createElement('link');
    css.rel = 'stylesheet';
    css.href = new URL('css/dock.css', location.href).href;
    css.onload = () => { if (k === 'chat') MCH.app.bottom(stay); };
    d.head.append(css);
    MCH.layout.leave(k);
    if (k === 'chat') {
      const col = gid('chatCol'), raid = gid('raid');
      o.nodes = [col, gid('send'), raid];
      col.before(note);
      d.body.append(col, o.nodes[1]);
      if (raid.parentNode.id !== 'raidSlot') d.body.append(raid);
    } else if (k === 'activity' || k === 'mod') {
      o.nodes = [gid(k === 'mod' ? 'modPage' : 'activity')];
      d.body.append(o.nodes[0]);
    } else {
      o.host = el('section', { id: 'panel', 'aria-label': nameOf(k) });
      d.body.append(o.host);
    }
    wins.set(k, o);
    dress(o);
    MCH.onDoc(d);
    if (k === 'mod') MCH.mod.show();
    if (o.host) ({ live: () => MCH.watch.open(), stream: () => MCH.stream.open(), commands: () => MCH.commands.open(), clips: () => MCH.clips.open() }[k] || (() => MCH.boards.open(k)))();
    d.addEventListener('pointerdown', () => floats(d.body), true);
    w.addEventListener('resize', () => { if (k === 'chat') MCH.app.bottom(); });
    w.addEventListener('pagehide', () => home(k, w));
    if (!mem.open.includes(k)) mem.open.push(k);
    keep();
    refresh();
    if (k === 'chat') MCH.app.bottom(stay);
    return true;
  }
  /* ---------- and back ---------- */
  function home(k, w) {
    const o = wins.get(k);
    if (!o || (w && o.w !== w) || leaving) return;
    if (at.ownerDocument === o.doc) { const q = document.getElementById('dialog'); if (q && q.open) q.close(); floats(body); }
    const stay = k === 'chat' && MCH.app.isFollowing(), n = o.nodes;
    wins.delete(k);
    if (k === 'chat') { note.replaceWith(n[0]); for (const x of n.slice(1)) if (x.parentNode.id !== 'raidSlot') body.append(x); } else if (n[0]) body.append(n[0]);
    if (k === 'mod') { n[0].hidden = true; MCH.mod.close(); }
    if (k === 'live') MCH.watch.close();
    MCH.layout.back(k, o.piece);
    refresh();
    if (k === 'chat') MCH.app.bottom(stay);
    // OBS closes these windows too when it quits. Then they should open again next time, so forgetting waits a moment.
    setTimeout(() => { if (!leaving && !has(k)) { mem.open = mem.open.filter((x) => x !== k); keep(); } }, 2500);
  }
  function close(k) { const o = wins.get(k); if (!o) return; if (cfg().place) where(k, o.w); home(k); try { o.w.close(); } catch { /* already gone */ } }
  function refresh() {
    MCH.layout.redo();
    MCH.app.relayout();
    MCH.watch.draw();
    MCH.activity.seen();
    tip.hidden = true;
  }
  setInterval(() => {
    for (const [k, o] of [...wins]) { if (o.w.closed) home(k); else if (cfg().place) where(k, o.w); }
    if (wins.size) keep();
  }, 2000);
  addEventListener('pagehide', () => { leaving = true; for (const o of wins.values()) try { o.w.close(); } catch { /* already gone */ } });

  /* ---------- pages (Stream, Commands, Live now, Clips, your own tabs) ---------- */
  function page(k, fn) { const o = wins.get(k); o.page = fn; draw(o); focus(k); }
  function draw(o) {
    if (!o.page || o.w.closed) return;
    const h = o.host, y = h.scrollTop, a = active.call(o.doc), typing = h.contains(a) ? a : null;
    h.replaceChildren(...o.page());
    h.scrollTop = y;
    if (typing && h.contains(typing)) typing.focus();
  }
  const render = () => { for (const o of wins.values()) draw(o); };
  // The tab whose window this part is in, or ''.
  const of = (n) => { for (const [k, o] of wins) if (n && n.ownerDocument === o.doc) return k; return ''; };

  /* ---------- the tab row ---------- */
  // A tab that is out only brings its window to the front.
  nav.addEventListener('click', (e) => {
    const b = e.target.closest('.tab'), k = b && keyOf(b);
    if (k && k !== 'chat' && has(k)) { e.stopPropagation(); focus(k); }
  }, true);
  const tip = el('button', { type: 'button', id: 'tabPop', hidden: true, tabIndex: -1 }, MCH.icon('popout'));
  body.append(tip);
  let hot = '', off = 0;
  tip.addEventListener('click', () => { const k = hot; tip.hidden = true; if (k) open(k); });
  body.addEventListener('pointerover', (e) => {
    clearTimeout(off);
    if (e.target.closest('#tabPop')) return;
    const b = e.target.closest('#tabs .tab'), k = b && cfg().hover && !e.buttons ? keyOf(b) : '';
    if (!k || has(k)) { off = setTimeout(() => { tip.hidden = true; }, 250); return; }
    hot = k;
    const r = b.getBoundingClientRect(), z = parseFloat(body.style.zoom) || 1;
    tip.hidden = false;
    tip.title = 'Open ' + nameOf(k) + ' in its own window';
    tip.setAttribute('aria-label', tip.title);
    tip.style.left = Math.max(0, Math.min(innerWidth / z - 22, r.right / z - 20)) + 'px';
    tip.style.top = (r.top + r.height / 2) / z - 11 + 'px';
  });
  document.documentElement.addEventListener('pointerleave', () => { tip.hidden = true; });
  // Dragging one tab off the row opens just that tab as a window, where you let go.
  nav.addEventListener('pointerdown', (ev) => {
    const b = ev.button === 0 && ev.target.closest('.tab'), k = b && keyOf(b);
    if (!k || has(k) || settings.layout.lock) return;
    const x0 = ev.clientX, y0 = ev.clientY, z = parseFloat(body.style.zoom) || 1;
    let ghost = null, out = false;
    const mv = (e) => {
      if (!ghost) {
        if (Math.hypot(e.clientX - x0, e.clientY - y0) < 10) return;
        try { b.setPointerCapture(ev.pointerId); } catch { /* the pointer is gone */ }
        ghost = el('div', { id: 'layGhost' });
        body.append(ghost);
        b.classList.add('lift');
        tip.hidden = true;
      }
      const r = nav.getBoundingClientRect();
      out = e.clientY < r.top - 18 || e.clientY > r.bottom + 18 || e.clientX < r.left - 18 || e.clientX > r.right + 18;
      ghost.textContent = nameOf(k) + (out ? ': let go for its own window' : ': drag it off the row');
      ghost.style.left = Math.max(4, Math.min(innerWidth - ghost.offsetWidth * z - 4, e.clientX + 12)) / z + 'px';
      ghost.style.top = Math.max(4, Math.min(innerHeight - 40, e.clientY + 10)) / z + 'px';
    };
    const end = (e) => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); removeEventListener('keydown', esc, true);
      if (!ghost) return;
      ghost.remove();
      b.classList.remove('lift');
      // Letting go of a drag is not a click on whatever is there.
      const eat = (c) => { c.stopPropagation(); c.preventDefault(); };
      addEventListener('click', eat, true);
      setTimeout(() => removeEventListener('click', eat, true), 0);
      if (out && e && e.type === 'pointerup') open(k, [e.screenX - 40, e.screenY - 12]);
    };
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); end(); } };
    addEventListener('pointermove', mv); addEventListener('pointerup', end); addEventListener('pointercancel', end); addEventListener('keydown', esc, true);
  });

  /* ---------- settings ---------- */
  function settingsSection() {
    const check = (key, text) => { const c = el('input', { type: 'checkbox', checked: cfg()[key] }); c.addEventListener('change', () => { cfg()[key] = c.checked; MCH.saveSettings(); arrangeTabs(); }); return el('label', { class: 'check' }, c, text); };
    return section('Tabs in their own window',
      el('p', { class: 'dim' }, 'Drag one tab off the tab row, or point at it and click the small arrow. Only that tab moves out. Close its window to put it back.'),
      ...settings.tabs.order.filter(known).map((k) => el('div', { class: 'popRow' }, el('span', {}, nameOf(k)), el('button', { type: 'button', on: { click: () => { if (has(k)) close(k); else open(k); MCH.app.renderPanel(); } } }, has(k) ? 'Bring it back' : 'Open as a window'))),
      check('again', 'Open the same windows again when OBS starts'), check('place', 'Remember where each window was and how big'),
      check('hover', 'Show the arrow when I point at a tab'), check('hide', 'Hide a tab from the row while it is in its own window'));
  }
  MCH.pop = { has, open, close, focus, page, render, of, settingsSection, body: () => at, hides: (k) => has(k) && k !== 'chat' && cfg().hide };
  if (cfg().again && mem.open.length) setTimeout(() => { for (const k of [...mem.open]) if (known(k) && !open(k)) break; }, 1500);
})();
