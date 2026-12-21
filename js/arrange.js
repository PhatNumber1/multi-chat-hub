(function () {
  'use strict';
  // Move things: every part of the dock can be dragged, snapped, resized and stacked as tabs, like OBS's own docks.
  // Off until you use it, so the normal layout is untouched. The real parts are moved, never copied.
  const { el, settings } = MCH;
  const { toast, label, section, boxes } = MCH.app;
  const core = MCH.layCore, $ = (id) => document.getElementById(id), body = document.body;
  const lay = $('lay'), park = $('park'), bar = $('layBar'), panel = $('panel'), modPage = $('modPage');
  const NAMES = { live: 'Go Live buttons', all: 'Totals', accts: 'All accounts in one piece', tabs: 'Tabs', chat: 'Chat', act: 'Activity', send: 'Text bar', watch: 'Watch list', clips: 'Clips' };
  const PARTS = { live: ['live', 'outputs'], all: ['overall'], accts: ['stats'], tabs: ['tabs'], chat: ['search', 'results', 'chatWrap'], act: ['activity'], send: ['send', 'raid'], watch: ['watch'] };
  const LIST = ['chat', 'act', 'watch', 'clips']; // these fill the space left and move with the mouse wheel; the rest are as tall as they need
  const MIN = 0.55, LOW = 0.4;
  const TIP = 'Drag a title to move it. Drop it on the middle of another piece to make tabs. Drag a line to resize.', TIGHT = 'Getting tight in here. Drop pieces on top of each other to make tabs.';
  const copy = (x) => JSON.parse(JSON.stringify(x));
  let V = null, was = false, moving = false, drawn = '', hist = [], fresh = false, busy = false;

  const nameOf = (id) => (id[0] === 'a' && id[1] === ':' ? (() => { const a = boxes().find((x) => x.id === id.slice(2)); return a ? label(a) : 'Account'; })() : NAMES[id] || (settings.boards.find((b) => b.id === id) || { name: 'My tab' }).name);
  const flat = (n) => (n.id ? !LIST.includes(n.id) : n.g ? n.g.every((i) => !LIST.includes(i)) : n.k.every(flat));
  const on = () => was;
  const ids = () => (was && V ? core.leaves(V) : []);
  const has = (id) => ids().includes(id);

  /* ---------- the parts ---------- */
  const homes = new Map(), hosts = new Map();
  // Kept here, since a part that is being moved is not in the page for a moment.
  const REF = Object.fromEntries(Object.values(PARTS).flat().map((n) => [n, $(n)]));
  const find = (n) => REF[n];
  function host(id) {
    if (!hosts.has(id)) hosts.set(id, id[0] === 'a' ? el('div', { class: 'acctHost' }) : id === 'clips' ? MCH.clips.panel(true) : MCH.boards.panel(id, true));
    return hosts.get(id);
  }
  // Each part leaves a marker where it was, so it can go straight back.
  function take(name) {
    const n = find(name);
    if (name === 'raid' && n.parentNode && n.parentNode.id === 'raidSlot') return null; // it goes with the text bar
    if (!homes.has(name)) { const m = document.createComment(name); n.before(m); homes.set(name, m); }
    return n;
  }
  const nodes = (id) => (PARTS[id] ? PARTS[id].map(take).filter(Boolean) : [host(id)]);
  function pagesHome() { for (const p of [panel, modPage]) if (lay.contains(p)) body.append(p); }
  function restore() {
    pagesHome();
    for (const [name, m] of homes) { const n = find(name); if (n && !(name === 'raid' && n.parentNode && n.parentNode.id === 'raidSlot')) m.replaceWith(n); else m.remove(); }
    homes.clear();
    lay.replaceChildren();
    lay.hidden = bar.hidden = true;
    body.classList.remove('moved', 'actPiece', 'watchPiece', 'moving');
    was = moving = false;
    V = null;
    drawn = '';
  }

  /* ---------- which pieces there are ---------- */
  // The first layout is what is on the screen now.
  function startTree() {
    const show = (k) => settings.show[k] !== false, k = [], L = core.L, bs = boxes();
    if (show('live')) k.push(L('live'));
    if (show('total')) k.push(L('all'));
    if (['scoreboard', 'switcher'].includes(settings.boxLayout) || !bs.length) k.push(L('accts'));
    else {
      const per = Math.min(bs.length, innerWidth >= 1150 ? 4 : innerWidth >= 560 ? 2 : 1), rows = Math.ceil(bs.length / per);
      const each = Math.ceil(bs.length / rows);
      for (let i = 0; i < bs.length; i += each) { const r = bs.slice(i, i + each).map((a) => L('a:' + a.id)); k.push(r.length > 1 ? { d: 'row', k: r } : r[0]); }
    }
    const tabs = L('tabs');
    if (settings.tabs.where !== 'bottom') k.push(tabs);
    const s = Math.min(75, Math.max(20, settings.splitSize)) / 100, side = settings.splitDir === 'side' || (settings.splitDir !== 'stack' && innerWidth >= 560);
    if (settings.split) k.push(side ? { d: 'row', k: [L('chat', 1 - s), L('act', s)] } : { d: 'col', s: 1, k: [L('act', s), L('chat', 1 - s)] });
    else k.push(L('chat'));
    if (settings.tabs.where === 'bottom') k.push(tabs);
    if (show('send')) k.push(L('send'));
    return core.clean({ d: 'col', k });
  }
  // The saved layout with today's accounts: gone ones out, new ones in beside the others.
  function view() {
    let t = copy(settings.layout.t);
    const bs = boxes(), known = (id) => (id.startsWith('a:') ? bs.some((a) => a.id === id.slice(2)) : NAMES[id] || settings.boards.some((b) => b.id === id));
    for (const id of core.leaves(t)) if (!known(id)) t = core.cut(t, id);
    t = core.clean(t);
    let l = core.leaves(t);
    if (!l.includes('accts')) {
      for (const a of bs) {
        const id = 'a:' + a.id;
        if (l.includes(id) || settings.layout.hide.includes(id)) continue;
        const near = l.filter((x) => x.startsWith('a:')).pop();
        t = near ? core.put(t, near, innerWidth >= 560 ? 'right' : 'bottom', core.L(id)) : l.includes('all') ? core.put(t, 'all', 'bottom', core.L(id)) : core.put(t, '', 'top', core.L(id));
        t = core.clean(t);
        l = core.leaves(t);
      }
    }
    return t || core.L('chat');
  }
  function keep() { hist.push(copy(settings.layout)); if (hist.length > 40) hist.shift(); }
  function store() { settings.layout.t = copy(V); settings.layout.on = true; MCH.saveSettings(); drawn = ''; apply(); }

  /* ---------- drawing ---------- */
  function pane(n) {
    const id = n.id || n.on, all = n.g || [n.id], p = el('section', { class: 'pane' + (LIST.includes(id) ? ' list' : '') + (flat(n) ? ' flat' : ''), 'aria-label': nameOf(id) });
    p.dataset.id = id;
    p.dataset.g = all.join(' ');
    const inside = el('div', { class: 'in in-' + id.split(':')[0] });
    inside.append(...nodes(id));
    for (const x of all) if (x !== id) park.append(...nodes(x));
    if (moving) p.append(el('div', { class: 'grip' }, el('span', {}, '⠿ ' + (n.g ? 'All ' + n.g.length + ' tabs' : nameOf(id))), el('button', { type: 'button', title: 'Take it off the screen', 'aria-label': 'Take ' + nameOf(id) + ' off the screen', on: { click: () => hide(id) } }, '✕')));
    p.append(inside);
    if (n.g) {
      p.append(el('div', { class: 'stk', role: 'group', 'aria-label': 'Tabs in this spot' }, ...n.g.map((x) => {
        const b = el('button', { type: 'button', class: x === id ? 'on' : '', on: { click: () => { if (!moving) show(x); } } }, nameOf(x));
        b.dataset.stk = x;
        b.setAttribute('aria-pressed', String(x === id));
        return b;
      })));
    }
    return p;
  }
  function render(n) {
    if (!n.k) return pane(n);
    const box = el('div', { class: 'n ' + n.d + (flat(n) ? ' fix' : '') });
    n.k.forEach((k, i) => {
      if (i) { const v = el('div', { class: 'div' }); v.addEventListener('pointerdown', (e) => size(e, n, i, box)); box.append(v); }
      const c = render(k);
      if (k.px && n.d === 'col') c.dataset.fx = c.style.flex = '0 1 ' + k.px + 'px';
      else if (k.s && (n.d === 'row' || !flat(k))) c.style.flex = k.s + ' 1 0';
      box.append(c);
    });
    return box;
  }
  const SCROLL = ['#chat', '#activity', '#activity .actFeed', '.wsList', '.in-clips', '#panel', '#modPage'];
  function apply() {
    if (busy) return;
    const want = settings.layout.on && !!settings.layout.t && !settings.clean && MCH.clips && MCH.boards;
    if (!want) { if (was) { busy = true; restore(); busy = false; MCH.app.applyLook(); } return; }
    const next = view(), l = core.leaves(next), key = JSON.stringify([next, moving, l.map(nameOf)]);
    if (key === drawn && was) return; // what is on the screen keeps its own tree
    V = next;
    MCH.app.stick(() => rebuild(l, key));
  }
  function rebuild(l, key) {
    busy = true;
    const at = SCROLL.map((s) => [s, document.querySelector(s)]).filter(([, n]) => n).map(([s, n]) => [s, n.scrollTop]);
    const f = document.activeElement && lay.contains(document.activeElement) && document.activeElement !== body ? document.activeElement : null;
    drawn = key;
    was = true;
    body.classList.add('moved');
    body.classList.toggle('moving', moving);
    body.classList.toggle('actPiece', l.includes('act'));
    body.classList.toggle('watchPiece', l.includes('watch'));
    lay.hidden = false;
    pagesHome();
    for (const id of Object.keys(PARTS)) if (!l.includes(id)) park.append(...nodes(id));
    for (const [id, h] of hosts) if (!l.includes(id)) h.remove();
    lay.replaceChildren(render(V));
    // The text bar's lists open away from the edge it is near.
    const sp = lay.querySelector('.pane[data-id=send]');
    drawBar();
    busy = false;
    MCH.app.relayout();
    MCH.boxes.draw(true);
    MCH.watch.draw();
    MCH.boards.draw(true);
    fit();
    if (sp) { const r = sp.getBoundingClientRect(); body.classList.toggle('sendTop', r.top + r.height / 2 < innerHeight / 2); }
    MCH.app.place();
    for (const [s, y] of at) { const n = document.querySelector(s); if (n) n.scrollTop = y; }
    if (f && f.isConnected && f !== document.activeElement) f.focus({ preventScroll: true });
  }

  /* ---------- never a scrollbar: shrink until it all fits ---------- */
  const big = (e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1;
  // An account's box keeps its overflow to itself, so it is asked separately.
  const over = (e) => big(e) || (e !== lay && [...e.querySelectorAll('.bxCard, .bxCardHead, #send > form')].some(big));
  function best(set, bad, lo) {
    set(1);
    if (!bad()) return 1;
    set(lo);
    if (bad()) return lo;
    let a = lo, b = 1;
    for (let i = 0; i < 6; i++) { const m = (a + b) / 2; set(m); if (bad()) b = m; else a = m; }
    set(a);
    return a;
  }
  const insides = () => [...lay.querySelectorAll('.pane:not(.list) > .in')];
  function inner() {
    let ok = true;
    for (const e of insides()) { best((z) => { e.style.zoom = z === 1 ? '' : z; }, () => over(e), MIN); if (over(e)) ok = false; }
    return ok;
  }
  let Z = 1;
  function whole() {
    for (const e of insides()) e.style.zoom = '';
    const t = lay.firstElementChild;
    const set = (z) => { Z = z; t.style.zoom = z === 1 ? '' : z; };
    set(best(set, () => over(lay), LOW));
    let ok = inner();
    // Still something cut off: everything gets a little smaller until nothing is.
    while (!ok && Z > LOW) { for (const e of insides()) e.style.zoom = ''; set(Math.max(LOW, Z * 0.9)); ok = inner(); }
    return ok;
  }
  function fit() {
    if (!was || !lay.firstElementChild || !lay.clientHeight) return;
    lay.classList.add('measure');
    MCH.app.stick(fitNow);
    lay.classList.remove('measure');
  }
  function fitNow() {
    for (const e of lay.querySelectorAll('[data-fx]')) e.style.flex = e.dataset.fx;
    let ok = whole();
    // Heights set by hand give way when there is no room for them any more.
    if (!ok && lay.querySelector('[data-fx]')) { for (const e of lay.querySelectorAll('[data-fx]')) e.style.flex = ''; ok = whole(); }
    const tip = $('layTip');
    if (tip) tip.textContent = ok && Z > 0.72 ? TIP : TIGHT;
  }
  let fitTimer = 0;
  new ResizeObserver(() => { cancelAnimationFrame(fitTimer); fitTimer = requestAnimationFrame(fit); }).observe(lay);
  // Between resizes nothing changes size by itself, unless something new would be cut off.
  setInterval(() => {
    if (!was || moving || document.hidden || Z <= LOW || lay.querySelector('.pickList:not([hidden]), .emoteBox:not([hidden]), .wsFly')) return;
    lay.classList.add('measure');
    const cut = over(lay) || insides().some(over);
    lay.classList.remove('measure');
    if (cut) fit();
  }, 2000);

  /* ---------- moving ---------- */
  function drawBar() {
    bar.hidden = !moving;
    if (!moving) return;
    const b = (t, fn, cls, off) => el('button', { type: 'button', class: cls || '', disabled: !!off, on: { click: fn } }, t);
    bar.replaceChildren(el('span', { id: 'layTip' }, TIP), b('+ Add a piece', addMenu), b('Undo', undo, '', !hist.length), b('Start over', () => { keep(); settings.layout.hide = []; V = startTree(); store(); }), b('Done', done, 'primary'));
  }
  function start() {
    MCH.app.closePanel();
    if (MCH.mod) MCH.mod.close();
    if (settings.clean) MCH.app.setClean(false);
    MCH.app.setTab('chat');
    fresh = !settings.layout.on || !settings.layout.t;
    hist = [];
    if (fresh) { settings.layout.t = startTree(); settings.layout.hide = []; settings.layout.on = true; }
    moving = true;
    drawn = '';
    apply();
  }
  function done() {
    if (!moving) return;
    moving = false;
    // Nothing was changed: stay with the normal layout.
    if (fresh && !hist.length) settings.layout.on = false;
    fresh = false;
    hist = [];
    MCH.saveSettings();
    drawn = '';
    menuOff();
    apply();
  }
  function undo() {
    const h = hist.pop();
    if (!h) return;
    settings.layout = h;
    settings.split = core.leaves(h.t).includes('act');
    MCH.saveSettings();
    drawn = '';
    apply();
  }
  function normal() {
    moving = false;
    settings.layout = { on: false, t: null, hide: [] };
    hist = [];
    MCH.saveSettings();
    apply();
  }
  function hide(id) {
    if (core.leaves(V).length < 2) { toast('Something has to stay on the screen.'); return; }
    keep();
    V = core.clean(core.cut(V, id));
    if (!settings.layout.hide.includes(id)) settings.layout.hide.push(id);
    if (id === 'act') settings.split = false;
    store();
  }
  function add(id) {
    if (has(id)) { show(id); return; }
    keep();
    settings.layout.hide = settings.layout.hide.filter((x) => x !== id);
    if (id === 'accts') for (const x of core.leaves(V)) if (x.startsWith('a:')) V = core.cut(V, x);
    V = core.clean(V);
    const near = id.startsWith('a:') && V ? core.leaves(V).filter((x) => x.startsWith('a:')).pop() : '';
    const chat = V && core.leaves(V).includes('chat');
    if (id === 'act') settings.split = true;
    if (near) V = core.put(V, near, 'right', core.L(id));
    else if (LIST.includes(id) && chat) V = core.put(V, 'chat', innerWidth >= 480 ? 'right' : 'bottom', core.L(id));
    else V = core.put(V, chat ? 'chat' : '', 'top', core.L(id));
    V = core.clean(V);
    store();
  }
  function show(id) {
    if (!has(id)) return;
    if (core.show(V, id)) { core.show(settings.layout.t, id); MCH.saveSettings(); drawn = ''; apply(); }
  }
  // Activity beside chat: the button in Activity, and Settings.
  const piece = (id, want) => { if (want && !has(id)) add(id); else if (!want && has(id)) hide(id); };
  function forget(id) {
    if (hosts.has(id)) { hosts.get(id).remove(); hosts.delete(id); }
    if (settings.layout.t && core.leaves(settings.layout.t).includes(id)) { settings.layout.t = core.clean(core.cut(settings.layout.t, id)) || core.L('chat'); MCH.saveSettings(); }
  }
  let menu = null;
  function menuOff() { if (menu) { menu.remove(); menu = null; } }
  function addMenu() {
    if (menu) { menuOff(); return; }
    const l = core.leaves(V), can = [...Object.keys(NAMES), ...boxes().map((a) => 'a:' + a.id), ...settings.boards.map((b) => b.id)].filter((id) => !l.includes(id));
    menu = el('div', { id: 'layAdd', role: 'menu' }, ...(can.length ? can.map((id) => el('button', { type: 'button', role: 'menuitem', on: { click: () => { menuOff(); add(id); } } }, '+ ' + nameOf(id))) : [el('p', { class: 'dim' }, 'Everything is already on the screen.')]));
    bar.append(menu);
  }
  document.addEventListener('click', (e) => { if (menu && e.target.isConnected && !bar.contains(e.target)) menuOff(); });

  // Drag a line between two pieces. What is in them is fitted while you drag.
  function size(ev, n, i, box) {
    if (!moving || ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    keep();
    const kids = [...box.children].filter((x) => !x.classList.contains('div')), R = n.d === 'row', z = parseFloat(lay.firstElementChild.style.zoom) || 1, page = (parseFloat(body.style.zoom) || 1) * z;
    const long = (x) => { const q = x.getBoundingClientRect(); return (R ? q.width : q.height) / page; };
    const ws = kids.map(long), A = ws[i - 1], B = ws[i], p0 = R ? ev.clientX : ev.clientY, lo = R ? 110 : 40;
    const set = (g) => n.k.forEach((k, j) => {
      const h = j === i - 1 ? A + g : j === i ? B - g : ws[j];
      if (R) { k.s = h / 100; kids[j].style.flex = k.s + ' 1 0'; return; }
      if (j !== i && j !== i - 1) return;
      if (flat(k) || n.k.every(flat)) { k.px = h; kids[j].dataset.fx = kids[j].style.flex = '0 1 ' + h + 'px'; }
    });
    // In a column the pieces that fill share what is left, by weight.
    const fills = R ? [] : n.k.map((k, j) => j).filter((j) => !flat(n.k[j]));
    const both = !R && !flat(n.k[i]) && !flat(n.k[i - 1]);
    const setCol = (g) => { for (const j of fills) { const h = j === i - 1 ? A + g : j === i ? B - g : ws[j]; n.k[j].s = h / 100; delete n.k[j].px; kids[j].style.flex = n.k[j].s + ' 1 0'; } };
    const put = (g) => { if (both) setCol(g); else set(g); };
    const mv = (e) => {
      const g = Math.max(Math.min(0, lo - A), Math.min(Math.max(0, B - lo), ((R ? e.clientX : e.clientY) - p0) / page));
      put(g);
      cancelAnimationFrame(fitTimer);
      fitTimer = requestAnimationFrame(fit);
    };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); store(); };
    addEventListener('pointermove', mv);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }

  // Drag a piece: it snaps to the nearest side of the piece under the pointer, to a whole side of the dock, or stacks as tabs.
  const SIDE = { left: 'Left', right: 'Right', top: 'Above', bottom: 'Below', tabs: 'Stack as tabs' };
  function spot(x, y, from, tb, ids) {
    const W = lay.getBoundingClientRect(), near = (o) => Object.keys(o).reduce((a, b) => (o[b] < o[a] ? b : a));
    if (x < W.left - 20 || x > W.right + 20 || y < W.top - 60 || y > W.bottom + 20) return null;
    const ed = { left: x - W.left, right: W.right - x, top: y - W.top, bottom: W.bottom - y }, m = near(ed);
    if (ed[m] < 12) return { to: '', side: m, r: W };
    const o = [...lay.querySelectorAll('.pane')].find((q) => { const r = q.getBoundingClientRect(); return x >= r.left - 4 && x <= r.right + 4 && y >= r.top - 4 && y <= r.bottom + 4; });
    if (!o || (o === from && !tb)) return null;
    const to = o === from ? o.dataset.g.split(' ').find((i) => i !== ids[0]) : o.dataset.id, r = o.getBoundingClientRect();
    const f = { left: (x - r.left) / r.width, right: (r.right - x) / r.width, top: (y - r.top) / r.height, bottom: (r.bottom - y) / r.height };
    let side = near(f);
    if (f[side] > 0.27) { if (o === from) return null; side = 'tabs'; }
    return { to, side, r };
  }
  lay.addEventListener('pointerdown', (ev) => {
    if (!moving || ev.button !== 0) return;
    const tb = ev.target.closest('[data-stk]'), g = tb || ev.target.closest('.grip');
    if (!g || (!tb && ev.target.closest('button'))) return;
    ev.preventDefault();
    const from = g.closest('.pane'), list = tb ? [tb.dataset.stk] : from.dataset.g.split(' '), x0 = ev.clientX, y0 = ev.clientY;
    let far = false, drop = null;
    const ghost = el('div', { id: 'layGhost' }, list.map(nameOf).join(' + ')), hint = el('div', { id: 'layHint', hidden: true });
    const zoom = parseFloat(body.style.zoom) || 1;
    const mv = (e) => {
      if (!far) {
        if (Math.hypot(e.clientX - x0, e.clientY - y0) < 6) return;
        far = true;
        body.append(hint, ghost);
        (tb || from).classList.add('lift');
        body.classList.add('grab');
      }
      ghost.style.left = Math.min(innerWidth - ghost.offsetWidth * zoom - 4, e.clientX + 12) / zoom + 'px';
      ghost.style.top = (e.clientY + 10) / zoom + 'px';
      drop = core.leaves(V).length > list.length ? spot(e.clientX, e.clientY, from, tb, list) : null;
      hint.hidden = !drop;
      if (!drop) return;
      const q = drop.to ? 0.5 : 0.22, b = { l: drop.r.left, t: drop.r.top, w: drop.r.width, h: drop.r.height };
      if (drop.side === 'left') b.w *= q;
      if (drop.side === 'right') { b.l += b.w * (1 - q); b.w *= q; }
      if (drop.side === 'top') b.h *= q;
      if (drop.side === 'bottom') { b.t += b.h * (1 - q); b.h *= q; }
      Object.assign(hint.style, { left: b.l / zoom + 'px', top: b.t / zoom + 'px', width: b.w / zoom + 'px', height: b.h / zoom + 'px' });
      hint.textContent = drop.to ? SIDE[drop.side] : 'Whole ' + (drop.side === 'left' || drop.side === 'right' ? drop.side + ' side' : drop.side);
    };
    const end = (e) => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', end); removeEventListener('pointercancel', cancel); removeEventListener('keydown', esc, true);
      ghost.remove(); hint.remove(); body.classList.remove('grab');
      (tb || from).classList.remove('lift');
      if (!far) { if (tb && e) show(tb.dataset.stk); return; }
      if (!drop) return;
      keep();
      V = core.move(V, list, drop.to, drop.side, from.dataset.id);
      store();
    };
    const cancel = () => { drop = null; end(); };
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); cancel(); } };
    addEventListener('pointermove', mv); addEventListener('pointerup', end); addEventListener('pointercancel', cancel); addEventListener('keydown', esc, true);
  });

  /* ---------- pages, settings ---------- */
  // Tab pages open where Chat is, when there is room for them. Otherwise they cover the pieces.
  function pageHost() {
    if (!was || !has('chat')) return null;
    show('chat');
    const h = lay.querySelector('.in-chat');
    return h && h.clientWidth >= 240 && h.clientHeight >= 220 ? h : null;
  }
  function settingsSection() {
    const b = (t, fn, cls) => el('button', { type: 'button', class: cls || '', on: { click: fn } }, t);
    return section('Move things', el('p', { class: 'dim' }, 'Drag any part of the dock where you want it and it snaps in place. Drop one on the middle of another and they become tabs, like OBS’s own docks. Drag the lines between them to resize. It saves to the profile you are in.'),
      el('div', { class: 'row left' }, b('Move things', start, 'primary'), was || settings.layout.on ? b('Back to the normal layout', () => { normal(); MCH.app.renderPanel(); }) : ''),
      el('p', { class: 'dim' }, 'Also at the top: the four-way arrow.'));
  }
  $('moveBtn').addEventListener('click', () => (moving ? done() : start()));
  MCH.layout = { on, has, host, apply, fit, start, done, normal, show, piece, hide, forget, pageHost, settingsSection, moving: () => moving, tree: () => copy(V) };
  apply();
  MCH.app.arrangeTabs();
})();
