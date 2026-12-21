(function () {
  'use strict';
  // Every part of the dock can be dragged where it is, snapped, resized and stacked as tabs, like OBS's own docks.
  // The normal layout stays exactly as it is until something is dropped somewhere else. The real parts are moved, never copied.
  const { el, settings } = MCH;
  const { toast, label, section, boxes } = MCH.app;
  const core = MCH.layCore, $ = (id) => document.getElementById(id), body = document.body;
  const lay = $('lay'), park = $('park'), panel = $('panel'), modPage = $('modPage');
  const NAMES = { live: 'Go Live buttons', all: 'Totals', accts: 'All accounts in one piece', tabs: 'Tabs', chat: 'Chat', act: 'Activity', watch: 'Watch list', clips: 'Clips' };
  const PARTS = { live: ['live', 'outputs'], all: ['overall'], accts: ['stats'], tabs: ['tabs'], chat: ['search', 'results', 'chatWrap', 'send', 'raid'], act: ['activity'], watch: ['watch'] };
  const LIST = ['chat', 'act', 'watch', 'clips']; // these fill the space left and move with the mouse wheel; the rest are as tall as they need
  const MIN = 0.55, LOW = 0.4;
  const HOME = ['live', 'act', 'watch']; // until you move these they stay in their usual place
  const copy = (x) => JSON.parse(JSON.stringify(x));
  let V = null, was = false, dragging = false, drawn = '', hist = [], busy = false;
  const can = () => !settings.layout.lock && !settings.clean && !body.classList.contains('statsMode') && !!MCH.clips && !!MCH.boards;

  const nameOf = (id) => (id[0] === 'a' && id[1] === ':' ? (() => { const a = boxes().find((x) => x.id === id.slice(2)); return a ? label(a) : 'Account'; })() : NAMES[id] || (settings.boards.find((b) => b.id === id) || { name: 'My tab' }).name);
  const flat = (n) => (n.id ? !LIST.includes(n.id) : n.g ? n.g.every((i) => !LIST.includes(i)) : n.k.every(flat));
  const on = () => was;
  const ids = () => (was && V ? core.leaves(V) : []);
  const has = (id) => ids().includes(id);
  // Parts that are in a window of their own right now (js/popout.js). The text bar goes along with chat.
  const popped = (k) => !!MCH.pop && MCH.pop.has(k);
  const gone = (name) => (name === 'activity' && popped('activity')) || ((name === 'send' || name === 'raid') && popped('chat'));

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
    if (gone(name)) return null;
    if (name === 'raid' && n.parentNode && n.parentNode.id === 'raidSlot') return null; // it goes with the text bar
    if (!homes.has(name)) { const m = document.createComment(name); n.before(m); homes.set(name, m); }
    return n;
  }
  function back(name) { if (gone(name)) return; const m = homes.get(name), n = find(name); if (m && n) { m.replaceWith(n); homes.delete(name); } }
  function nodes(id) {
    if (!PARTS[id]) return [host(id)];
    const l = PARTS[id].map(take).filter(Boolean), bar = l.indexOf(REF.send);
    if (bar > 0 && settings.chatDir === 'top' && settings.sendSide) l.unshift(...l.splice(bar)); // newest at the top: the text bar can go above chat
    return l;
  }
  function pagesHome() { for (const p of [panel, modPage]) if (lay.contains(p)) body.append(p); }
  function restore() {
    pagesHome();
    for (const [name, m] of homes) { if (gone(name)) continue; const n = find(name); if (n && !(name === 'raid' && n.parentNode && n.parentNode.id === 'raidSlot')) m.replaceWith(n); else m.remove(); }
    for (const name of [...homes.keys()]) if (!gone(name)) homes.delete(name);
    lay.replaceChildren();
    lay.hidden = true;
    body.classList.remove('moved', 'actPiece', 'watchPiece');
    was = false;
    V = null;
    drawn = '';
  }

  /* ---------- which pieces there are ---------- */
  // The first layout is measured from what is on the screen now, so nothing else changes when one piece is moved.
  const seen = (n) => !!n && n.getClientRects().length > 0 && n.offsetHeight > 4;
  function startTree() {
    const L = core.L, box = (n) => n.getBoundingClientRect(), out = [], mid = [], away = popped('chat'), col = away ? $('popNote') : $('chatCol'), chat = away ? col : $('chatBox'), act = find('activity');
    const cards = [...document.querySelectorAll('#stats .bxCards > [data-acct]')].filter(seen);
    if (seen(find('overall'))) out.push([box(find('overall')).top, L('all')]);
    if (cards.length) {
      const rows = new Map();
      for (const c of cards) { const y = c.offsetTop; if (!rows.has(y)) rows.set(y, []); rows.get(y).push(c); }
      for (const r of rows.values()) { const k = r.map((c) => L('a:' + c.dataset.acct)); out.push([box(r[0]).top, k.length > 1 ? { d: 'row', k } : k[0]]); }
    } else if (seen(find('stats'))) out.push([box(find('stats')).top, L('accts')]);
    else settings.layout.hide = boxes().map((x) => 'a:' + x.id);
    const split = body.classList.contains('split') && seen(act), side = split && body.classList.contains('sideways');
    mid.push([box(chat).top, L('chat')]);
    if (seen($('tabs'))) (side && col.contains($('tabs')) ? mid : out).push([box($('tabs')).top, L('tabs')]);
    const sort = (l) => l.sort((x, y) => x[0] - y[0]).map((x) => x[1]);
    let main = mid.length > 1 ? { d: 'col', k: sort(mid) } : mid[0][1];
    if (split) {
      const A = L('act'), c = box(side ? col : chat), r = box(act);
      main.s = (side ? c.width : c.height) / 100;
      A.s = (side ? r.width : r.height) / 100;
      main = { d: side ? 'row' : 'col', k: (side ? c.left <= r.left : c.top <= r.top) ? [main, A] : [A, main] };
    }
    out.push([box(chat).top, main]);
    return core.clean({ d: 'col', k: sort(out) });
  }
  // Before the first change: the normal layout, as pieces.
  function base() {
    if (was && V) return;
    MCH.app.setTab('chat');
    settings.layout.hide = [];
    settings.layout.z = { c: document.documentElement.className, w: innerWidth, h: innerHeight };
    V = startTree();
  }
  // The dock keeps the slim or full look it had, as long as it is about the same size.
  function dense() { const z = settings.layout.z; return z && settings.uiAuto && Math.abs(innerWidth / z.w - 1) < 0.15 && Math.abs(innerHeight / z.h - 1) < 0.15 ? z.c : ''; }
  // The saved layout with today's accounts: gone ones out, new ones in beside the others.
  function view() {
    let t = copy(settings.layout.t);
    const bs = boxes(), known = (id) => (id.startsWith('a:') ? bs.some((a) => a.id === id.slice(2)) : NAMES[id] || settings.boards.some((b) => b.id === id));
    // The text bar was a piece of its own once. It is part of Chat now.
    for (const id of core.leaves(t)) if (!known(id) || (id === 'act' && popped('activity'))) t = core.cut(t, id);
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
  function keep() { hist.push(copy({ l: settings.layout, split: settings.split, strip: settings.watchStrip })); if (hist.length > 40) hist.shift(); }
  function store() { settings.layout.t = copy(V); settings.layout.on = true; MCH.saveSettings(); drawn = ''; apply(); }

  /* ---------- drawing ---------- */
  function pane(n) {
    const id = n.id || n.on, all = n.g || [n.id], p = el('section', { class: 'pane' + (LIST.includes(id) ? ' list' : '') + (flat(n) ? ' flat' : ''), 'aria-label': nameOf(id) });
    p.dataset.id = id;
    p.dataset.g = all.join(' ');
    const inside = el('div', { class: 'in in-' + id.split(':')[0] });
    inside.append(...nodes(id));
    for (const x of all) if (x !== id) park.append(...nodes(x));
    p.append(inside);
    if (n.g) {
      p.append(el('div', { class: 'stk', role: 'group', 'aria-label': 'Tabs in this spot' }, ...n.g.map((x) => {
        const b = el('button', { type: 'button', class: x === id ? 'on' : '', on: { click: () => { show(x); } } }, nameOf(x));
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
    // Shares that add up to less than one would leave a gap.
    const sum = n.k.reduce((t, k) => t + (k.s || 1), 0), up = sum < 1 ? 1 / sum : 1;
    n.k.forEach((k, i) => {
      if (i) { const v = el('div', { class: 'div' }); v.addEventListener('pointerdown', (e) => size(e, n, i, box)); box.append(v); }
      const c = render(k);
      if (k.px && n.d === 'col') c.dataset.fx = c.style.flex = '0 1 ' + k.px + 'px';
      else if (k.s && (n.d === 'row' || !flat(k))) c.style.flex = k.s * up + ' 1 0';
      box.append(c);
    });
    return box;
  }
  const SCROLL = ['#chat', '#activity', '#activity .actFeed', '.wsList', '.in-clips', '#panel', '#modPage'];
  function apply() {
    if (busy) return;
    const want = settings.layout.on && !!settings.layout.t && !settings.clean && MCH.clips && MCH.boards;
    if (!want) { if (was) { busy = true; restore(); busy = false; MCH.app.applyLook(); } return; }
    const next = view(), l = core.leaves(next), key = JSON.stringify([next, settings.layout.hide, l.map(nameOf)]);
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
    body.classList.toggle('actPiece', l.includes('act'));
    body.classList.toggle('watchPiece', l.includes('watch'));
    lay.hidden = false;
    pagesHome();
    for (const id of Object.keys(PARTS)) if (!l.includes(id)) { if (HOME.includes(id) && (id !== 'live' || !settings.layout.hide.includes(id))) PARTS[id].forEach(back); else park.append(...nodes(id)); }
    for (const [id, h] of hosts) if (!l.includes(id)) h.remove();
    lay.replaceChildren(render(V));
    busy = false;
    MCH.app.relayout();
    MCH.boxes.draw(true);
    MCH.watch.draw();
    MCH.boards.draw(true);
    fit();
    // The text bar's lists open away from the edge it is near.
    if (lay.contains(REF.send)) { const r = REF.send.getBoundingClientRect(); body.classList.toggle('sendTop', r.top + r.height / 2 < innerHeight / 2); }
    MCH.app.place();
    for (const [s, y] of at) { const n = document.querySelector(s); if (n) n.scrollTop = y; }
    if (f && f.isConnected && f !== document.activeElement) f.focus({ preventScroll: true });
  }

  /* ---------- never a scrollbar: shrink until it all fits ---------- */
  const big = (e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1;
  // An account's box keeps its overflow to itself, so it is asked separately.
  const over = (e) => big(e) || (e !== lay && [...e.querySelectorAll('.bxCard, .bxCardHead, form')].some(big));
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
  const insides = () => [...lay.querySelectorAll('.pane:not(.list) > .in, .in-chat > #send')];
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
  }
  let fitTimer = 0;
  new ResizeObserver(() => { cancelAnimationFrame(fitTimer); fitTimer = requestAnimationFrame(fit); }).observe(lay);
  // Between resizes nothing changes size by itself, unless something new would be cut off.
  setInterval(() => {
    if (!was || dragging || document.hidden || Z <= LOW || lay.querySelector('.pickList:not([hidden]), .emoteBox:not([hidden]), .wsFly')) return;
    lay.classList.add('measure');
    const cut = over(lay) || insides().some(over);
    lay.classList.remove('measure');
    if (cut) fit();
  }, 2000);

  /* ---------- moving ---------- */
  function undo() {
    const h = hist.pop();
    if (!h) return;
    settings.layout = h.l;
    settings.split = h.split;
    settings.watchStrip = h.strip;
    MCH.saveSettings();
    drawn = '';
    apply();
    MCH.app.arrangeTabs();
    MCH.app.setTab('chat');
    MCH.watch.draw();
  }
  function normal() {
    keep();
    settings.layout = { on: false, t: null, hide: [], lock: !!settings.layout.lock };
    MCH.saveSettings();
    apply();
    MCH.app.arrangeTabs();
    MCH.watch.draw();
    toast('Back to the normal layout.', undo);
  }
  function hide(id) {
    if (id === 'chat') { toast('Chat has to stay on the screen.'); return; }
    keep();
    // Not moved yet: these two have a switch of their own, so the layout stays as it is.
    if (!was && id === 'act') { MCH.app.setSplit(false); toast('Activity is in its tab now.', undo); return; }
    if (id === 'watch') settings.watchStrip = 'off';
    if (!has(id) && id === 'watch') { MCH.saveSettings(); MCH.watch.draw(); toast('Watch list hidden.', undo); return; }
    base();
    V = core.clean(core.cut(V, id)) || core.L('chat');
    if (!settings.layout.hide.includes(id)) settings.layout.hide.push(id);
    if (id === 'act') settings.split = false;
    store();
    MCH.app.arrangeTabs();
    toast(nameOf(id) + ' hidden.', undo);
  }
  function add(id) {
    if (has(id)) { show(id); return; }
    keep();
    base();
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
  // From its tab: brings a piece to the front of its stack and points it out.
  function pointAt(id) {
    if (!has(id)) return;
    show(id);
    const p = [...lay.querySelectorAll('.pane')].find((n) => n.dataset.id === id);
    if (p) { p.classList.remove('hey'); void p.offsetWidth; p.classList.add('hey'); }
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
  function missing() {
    const l = core.leaves(was ? V : startTree()), here = { live: !settings.layout.hide.includes('live'), watch: body.classList.contains('watching') };
    return [...Object.keys(NAMES), ...boxes().map((x) => 'a:' + x.id), ...settings.boards.map((b) => b.id)]
      .filter((id) => !l.includes(id) && !here[id] && !(id === 'act' && popped('activity')) && !(id.startsWith('a:') && l.includes('accts')));
  }
  // A click on the little handle: what else can be done with that piece.
  function openMenu(p) {
    if (menu) { menuOff(); return; }
    const b = (t, fn) => el('button', { type: 'button', role: 'menuitem', on: { click: () => { menuOff(); gripOff(); fn(); } } }, t), more = missing();
    menu = el('div', { id: 'layMenu', role: 'menu' }, el('p', { class: 'dim' }, p.ids.map(nameOf).join(' + ')),
      p.id !== 'chat' ? b('Hide ' + nameOf(p.id), () => hide(p.id)) : '', hist.length ? b('Undo the last change', undo) : '', was ? b('Back to the normal layout', normal) : '',
      b('Lock everything in place', () => { lock(true); toast('Locked. Unlock it in Settings > Layout and tabs > Move things.', () => lock(false)); }),
      more.length ? el('p', { class: 'dim' }, 'Add to the screen') : '', ...more.map((id) => b('+ ' + nameOf(id), () => add(id))));
    body.append(menu);
    const r = grip.getBoundingClientRect(), z = parseFloat(body.style.zoom) || 1, m = menu.getBoundingClientRect();
    menu.style.left = Math.max(4, Math.min(innerWidth - m.width - 4, r.left)) / z + 'px';
    menu.style.top = Math.max(4, Math.min(innerHeight - m.height - 4, r.bottom + 4)) / z + 'px';
  }
  function lock(v) { settings.layout.lock = v; MCH.saveSettings(); body.classList.toggle('layLock', v); gripOff(); }
  document.addEventListener('pointerdown', (e) => { if (menu && !menu.contains(e.target) && e.target !== grip) menuOff(); }, true);
  document.addEventListener('keydown', (e) => { if (menu && e.key === 'Escape') menuOff(); });

  /* ---------- which piece is under the pointer ---------- */
  const NORMAL = [['#overall', 'all'], ['#tabs', 'tabs'], ['#activity', 'act'], ['#chatBox, #pins, #send, #popNote', 'chat'], ['#stats', 'accts']];
  const one = (id, n) => ({ id, ids: [id], n });
  function at(t) {
    if (!t || !t.closest || t.ownerDocument !== document || t.closest('#panel, #modPage, #card, #dialog, #layMenu')) return null;
    let q = t.closest('#watch');
    if (q && !has('watch')) return one('watch', q);
    q = t.closest('#live, #outputs');
    if (q && !has('live')) return one('live', $('live').querySelector('.liveMain') || q);
    if (was) { q = t.closest('#lay .pane'); return q ? { id: q.dataset.id, ids: q.dataset.g.split(' '), n: q } : null; }
    q = t.closest('#stats .bxCards > [data-acct]');
    if (q) return one('a:' + q.dataset.acct, q);
    for (const [s, id] of NORMAL) if ((q = t.closest(s)) && !(id === 'accts' && q.querySelector('.bxCards'))) return one(id, id === 'chat' ? popped('chat') ? $('popNote') : $('chatBox') : q);
    return null;
  }
  function targets() {
    if (was) return [...lay.querySelectorAll('.pane')].map((n) => ({ id: n.dataset.id, ids: n.dataset.g.split(' '), n }));
    const cards = [...document.querySelectorAll('#stats .bxCards > [data-acct]')].map((n) => one('a:' + n.dataset.acct, n));
    return [...cards, ...NORMAL.filter(([, id]) => id !== 'accts' || !cards.length).map(([s, id]) => one(id, id === 'chat' && popped('chat') ? $('popNote') : document.querySelector(s.split(',')[0])))].filter((p) => p.n && p.n.ownerDocument === document && seen(p.n));
  }
  function area() {
    if (was) return lay.getBoundingClientRect();
    const top = Math.min(...targets().map((p) => p.n.getBoundingClientRect().top));
    return { left: 0, right: innerWidth, top, bottom: innerHeight, width: innerWidth, height: innerHeight - top };
  }

  // A small handle on the piece you point at. Drag it, or click it for more.
  const grip = el('button', { type: 'button', id: 'layGrip', hidden: true, tabIndex: -1, 'aria-label': 'Drag to move, click for more' }, '⠿⠿');
  body.append(grip);
  let hot = null, hotTimer = 0;
  function gripOff() { grip.hidden = true; hot = null; }
  document.addEventListener('pointerover', (e) => {
    if (dragging || menu) return;
    clearTimeout(hotTimer);
    if (e.target === grip) return;
    const p = can() ? at(e.target) : null;
    if (!p) { hotTimer = setTimeout(() => { if (!menu && !dragging) gripOff(); }, 300); return; }
    if (hot && hot.n === p.n && !grip.hidden) return;
    hot = p;
    const r = p.n.getBoundingClientRect(), z = parseFloat(body.style.zoom) || 1;
    grip.hidden = false;
    grip.title = p.ids.map(nameOf).join(' + ') + ': drag to move, click for more';
    grip.style.left = (r.left + r.width / 2) / z - 20 + 'px';
    grip.style.top = Math.max(0, r.top / z - 6) + 'px';
  });
  document.documentElement.addEventListener('pointerleave', () => { if (!menu && !dragging) gripOff(); });

  // Drag a line between two pieces. What is in them is fitted while you drag.
  function size(ev, n, i, box) {
    if (!can() || ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    dragging = true;
    gripOff();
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
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); dragging = false; store(); };
    addEventListener('pointermove', mv);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }

  // Drag a piece: it snaps to the nearest side of the piece under the pointer, to a whole side of the dock, or stacks as tabs.
  const SIDE = { left: 'Left', right: 'Right', top: 'Above', bottom: 'Below', tabs: 'Stack as tabs' };
  function spot(x, y, list, W, all) {
    const near = (o) => Object.keys(o).reduce((p, q) => (o[q] < o[p] ? q : p));
    if (x < W.left - 20 || x > W.right + 20 || y < W.top - 60 || y > W.bottom + 20) return null;
    const ed = { left: x - W.left, right: W.right - x, top: y - W.top, bottom: W.bottom - y }, m = near(ed);
    if (ed[m] < 12) return { to: '', side: m, r: W };
    const o = all.find((p) => { const r = p.n.getBoundingClientRect(); return x >= r.left - 4 && x <= r.right + 4 && y >= r.top - 4 && y <= r.bottom + 4; });
    if (!o) return null;
    const own = o.ids.some((i) => list.includes(i)), to = own ? o.ids.find((i) => !list.includes(i)) : o.id;
    if (!to) return null;
    const r = o.n.getBoundingClientRect(), f = { left: (x - r.left) / r.width, right: (r.right - x) / r.width, top: (y - r.top) / r.height, bottom: (r.bottom - y) / r.height };
    let side = near(f);
    if (f[side] > 0.27) { if (own) return null; side = 'tabs'; }
    return { to, side, r };
  }
  // Boxes, totals, tabs and buttons can be dragged by any part of them. Chat and lists only by the handle, so text can still be picked.
  const NOT = 'input, select, textarea, a, label, .div, .pickList, .emoteBox, #raid, [role=slider], [role=dialog], #tabs .tab, #tabPop'; // a tab drags out by itself (js/popout.js)
  document.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 || !can() || dragging || !ev.target.closest) return;
    const t = ev.target, tb = t.closest('[data-stk]'), handle = t === grip || !!t.closest('.wsGrip'), p = t === grip ? hot : at(t);
    if (!p || (!handle && !tb && (LIST.includes(p.id) || t.closest(NOT)))) return;
    if (handle) ev.preventDefault();
    const list = tb ? [tb.dataset.stk] : p.ids, x0 = ev.clientX, y0 = ev.clientY, lift = tb || p.n;
    let far = false, drop = null, W = null, all = null;
    const ghost = el('div', { id: 'layGhost' }, list.map(nameOf).join(' + ')), hint = el('div', { id: 'layHint', hidden: true });
    const zoom = parseFloat(body.style.zoom) || 1;
    const mv = (e) => {
      if (!far) {
        if (Math.hypot(e.clientX - x0, e.clientY - y0) < (handle ? 5 : 10)) return;
        far = dragging = true;
        menuOff();
        grip.hidden = true;
        W = area();
        all = targets();
        body.append(hint, ghost);
        lift.classList.add('lift');
        body.classList.add('grab');
        getSelection().removeAllRanges();
      }
      ghost.style.left = Math.min(innerWidth - ghost.offsetWidth * zoom - 4, e.clientX + 12) / zoom + 'px';
      ghost.style.top = (e.clientY + 10) / zoom + 'px';
      drop = spot(e.clientX, e.clientY, list, W, all);
      hint.hidden = !drop;
      if (!drop) return;
      const q = drop.to ? 0.5 : 0.25, b = { l: drop.r.left, t: drop.r.top, w: drop.r.width, h: drop.r.height };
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
      lift.classList.remove('lift');
      dragging = false;
      if (!far) { if (t === grip && e) openMenu(p); return; }
      // Letting go of a drag is not a click on whatever is there.
      const eat = (c) => { c.stopPropagation(); c.preventDefault(); };
      addEventListener('click', eat, true);
      setTimeout(() => removeEventListener('click', eat, true), 0);
      gripOff();
      if (drop) put(list, drop, p.id);
    };
    const cancel = () => { drop = null; end(); };
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); cancel(); } };
    addEventListener('pointermove', mv); addEventListener('pointerup', end); addEventListener('pointercancel', cancel); addEventListener('keydown', esc, true);
  });
  document.addEventListener('dragstart', (e) => { if (dragging) e.preventDefault(); });
  function put(list, drop, front) {
    keep();
    const name = list.map(nameOf).join(' + ');
    // The watch list has its own place on each side of chat, so nothing else has to change.
    if (list[0] === 'watch' && !has('watch') && drop.to === 'chat' && drop.side !== 'tabs') { settings.watchStrip = drop.side; MCH.saveSettings(); MCH.watch.draw(); toast('Watch list moved.', undo); return; }
    base();
    settings.layout.hide = settings.layout.hide.filter((x) => !list.includes(x));
    if (list.includes('act')) settings.split = true;
    V = core.move(V, list, drop.to === 'act' && !core.leaves(V).includes('act') ? 'chat' : drop.to, drop.side, front, list[0] === 'watch' ? 0.28 : 0);
    store();
    MCH.app.arrangeTabs();
    toast(name + ' moved.', undo);
  }

  /* ---------- a tab goes to its own window, and comes back ---------- */
  const PARTOF = { chat: ['send', 'raid'], activity: ['activity'] };
  function leave(k) { for (const n of PARTOF[k] || []) take(n); } // leaves a marker, so it can come back
  function comeBack(k, piece) {
    for (const n of PARTOF[k] || []) back(n);
    if (k === 'activity' && piece && settings.layout.on && !core.leaves(settings.layout.t).includes('act')) { redo(); add('act'); }
  }
  function redo() { drawn = ''; apply(); }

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
    const c = el('input', { type: 'checkbox', checked: !!settings.layout.lock });
    c.addEventListener('change', () => lock(c.checked));
    const redo = (fn) => () => { fn(); MCH.app.renderPanel(); };
    return section('Move things', el('p', { class: 'dim' }, 'Drag any part of the dock right where it is, and it snaps into its new place. Chat and lists have a small handle at the top when you point at them. Drop one on the middle of another and they become tabs, like OBS’s own docks. Drag the space between moved pieces to resize. It saves to the profile you are in.'),
      el('label', { class: 'check' }, c, 'Lock everything in place'),
      el('div', { class: 'row left' }, hist.length ? b('Undo the last change', redo(undo)) : '', was || settings.layout.on ? b('Back to the normal layout', redo(normal)) : ''),
      el('p', { class: 'dim' }, 'To hide a part or bring one back, click its handle.'));
  }
  MCH.layout = { leave, back: comeBack, redo, on, has, host, apply, fit, can, dense, normal, show, pointAt, piece, hide, forget, pageHost, settingsSection, tree: () => copy(V) };
  body.classList.toggle('layLock', !!settings.layout.lock);
  apply();
  MCH.app.arrangeTabs();
})();
