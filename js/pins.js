(function () {
  'use strict';
  // The message pinned at the top of each chat, shown the way Twitch shows it.
  const { el } = MCH;
  const { accounts, ask, act, label, logo, words, badges, canPin, cfgOf } = MCH.app;
  const box = document.getElementById('pins');
  const HIDDEN = 'mch.pinsHidden', EVERY = 15000; // Twitch does not announce pins, so it is asked
  const now = new Map();  // account -> its pin
  const opened = new Set();
  let hidden = [];
  try { const v = JSON.parse(localStorage.getItem(HIDDEN)); if (Array.isArray(v)) hidden = v.filter((x) => typeof x === 'string').slice(-30); } catch { /* start empty */ }

  const keyOf = (a, p) => a.id + ' ' + p.id;
  function left(ends) {
    const ms = new Date(ends) - Date.now();
    if (!(ms > 0)) return '';
    const min = Math.ceil(ms / 60000);
    return min > 1 ? min + ' min left' : 'Under a minute left';
  }
  function card(a, p) {
    const key = keyOf(a, p), open = opened.has(key);
    const from = MCH.app.history().find((m) => m.account === a && m.id === p.id);
    const who = from || { account: a, roles: [], badges: [], name: p.name, login: p.login, userId: p.userId, id: p.id, parts: p.parts, color: '', at: p.at };
    const name = el('button', { type: 'button', class: 'name', title: 'Actions for ' + p.name, on: { click: () => MCH.card.open(who) } }, p.name || 'Someone');
    name.style.color = MCH.look.nameColor(who, Object.assign({}, MCH.themes ? MCH.themes.colors() : MCH.settings.colors, { auto: true }), cfgOf(a).color);
    const tool = (icon, text, run, pressed) => { const b = el('button', { type: 'button', title: text, 'aria-label': text, on: { click: run } }, MCH.icon(icon)); if (pressed != null) b.setAttribute('aria-expanded', String(pressed)); return b; };
    const many = accounts.filter((x) => !x.link).length > 1;
    const foot = el('div', { class: 'pinFoot' }, badges(who), name, el('span', {}, (from ? 'Sent at ' + MCH.time12(from.at) : 'Pinned at ' + MCH.time12(p.at)) + (kept(a) === p.id ? ' · kept pinned' : left(p.ends) ? ' · ' + left(p.ends) : ' · until the stream ends')),
      canPin(a) && a.setPinTime ? el('button', { type: 'button', class: 'unpin', on: { click: () => retime(a, p) } }, 'Change time') : null,
      canPin(a) ? el('button', { type: 'button', class: 'unpin', on: { click: () => unpin(a, p) } }, 'Unpin') : null);
    return el('div', { class: 'pin' + (open ? ' open' : '') },
      el('div', { class: 'pinHead' }, MCH.icon('pin'), many ? logo(a.platform) : null,
        el('span', { title: 'Pinned in ' + label(a) }, 'Pinned', p.by ? ' by ' : '', p.by ? el('b', {}, p.by) : '', many ? ' in ' + label(a) : ''),
        tool(open ? 'up' : 'down', open ? 'Show less' : 'Show more', () => { if (open) opened.delete(key); else opened.add(key); draw(true); }, open),
        tool('close', 'Hide until the next pinned message', () => { hidden = hidden.filter((x) => x !== key).concat(key).slice(-30); try { localStorage.setItem(HIDDEN, JSON.stringify(hidden)); } catch { /* not kept */ } draw(); })),
      el('div', { class: 'pinText' }, p.parts.length ? words(p.parts) : 'This message can no longer be shown.'), foot);
  }
  let last = '';
  function draw(force) {
    const list = accounts.filter((a) => now.get(a) && cfgOf(a).chat !== false && !hidden.includes(keyOf(a, now.get(a))));
    const key = JSON.stringify(list.map((a) => [a.id, label(a), now.get(a), opened.has(keyOf(a, now.get(a))), left(now.get(a).ends)])) + accounts.length + JSON.stringify(MCH.settings.colors.names);
    if (!force && key === last) return; // a click is never lost to a redraw
    last = key;
    const f = box.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') || document.activeElement.textContent : null;
    box.replaceChildren(...list.map((a) => card(a, now.get(a))));
    box.hidden = !list.length;
    if (f) { const b = [...box.querySelectorAll('button')].find((x) => [x.getAttribute('aria-label') || x.textContent, f].every((t) => t === f || /^Show (more|less)$/.test(t) && /^Show/.test(f))); if (b) b.focus(); }
  }
  function set(a, p) { if (p) now.set(a, p); else now.delete(a); draw(); }

  // How long a pin stays up. Twitch allows 30 seconds to 30 minutes, or until the stream ends.
  // "Keep it pinned" pins it again by itself whenever it ends, until you unpin it.
  const TIMES = [['stream', 'Until the stream ends'], ['keep', 'Keep it pinned until I unpin it'], ['30', '30 seconds'], ['60', '1 minute'], ['120', '2 minutes'], ['300', '5 minutes'], ['600', '10 minutes'], ['900', '15 minutes'], ['1200', '20 minutes'], ['1800', '30 minutes']];
  const secs = (t) => (/^\d+$/.test(t) ? Number(t) : 0);
  const say = (t) => ({ stream: 'until the stream ends', keep: 'until you unpin it' })[t] || 'for ' + (TIMES.find((x) => x[0] === t) || TIMES[0])[1];
  const kept = (a) => MCH.settings.pinKeep[a.id];
  function keep(a, id) { if (id) MCH.settings.pinKeep[a.id] = id; else delete MCH.settings.pinKeep[a.id]; MCH.saveSettings(); }
  async function pickTime(title, okText) {
    const v = await MCH.app.form(title, [{ key: 't', label: 'How long', type: 'select', value: MCH.settings.pinTime, options: TIMES }, { key: 'same', label: 'Use this every time without asking', type: 'check', value: false }], okText);
    if (!v) return null;
    MCH.settings.pinTime = v.t;
    if (v.same) MCH.settings.pinAsk = false;
    MCH.saveSettings();
    return v.t;
  }
  const tried = new Map(); // account -> when a kept pin was last put back
  async function check(a) {
    if (a.stopped || a.status !== 'ok' && !MCH.settings.demo || !canPin(a) || cfgOf(a).chat === false) return;
    let p;
    try { p = await a.pinned(); } catch { return; } // keep what is shown
    if (a.stopped || !accounts.includes(a)) return;
    const live = p && (!p.ends || new Date(p.ends) > Date.now()) ? p : null, k = kept(a);
    if (live && k && live.id !== k) keep(a, null); // someone pinned something else, so that one wins
    if (!live && k && Date.now() - (tried.get(a) || 0) > 60000) {
      tried.set(a, Date.now());
      try { await a.pin(k); return check(a); } catch { keep(a, null); MCH.app.toast('The kept pin could not go back up. The message may be gone, or the stream ended.'); }
    }
    set(a, live);
  }
  async function pin(m) {
    if (now.get(m.account) && now.get(m.account).id !== m.id && !await ask('Pin this message? It replaces the one pinned now.', 'Pin')) return;
    const t = MCH.settings.pinAsk ? await pickTime('Pin the message from ' + m.name, 'Pin') : MCH.settings.pinTime;
    if (!t) return;
    if (await act(() => m.account.pin(m.id, secs(t)), 'Pinned ' + say(t))) keep(m.account, t === 'keep' ? m.id : null);
    check(m.account);
  }
  async function retime(a, p) {
    const t = await pickTime('Change how long it stays pinned', 'Save');
    if (!t) return;
    if (await act(() => a.setPinTime(p.id, secs(t)), 'Now pinned ' + say(t))) keep(a, t === 'keep' ? p.id : null);
    check(a);
  }
  async function unpin(a, p) {
    if (!await ask('Unpin this message for everyone?', 'Unpin')) return;
    keep(a, null);
    await act(() => a.unpin(p.id), 'Unpinned');
    check(a);
  }
  function settingsSection() {
    const s2 = el('select', { 'aria-label': 'How long pins stay up' }, ...TIMES.map(([v, t]) => el('option', { value: v, selected: MCH.settings.pinTime === v }, t)));
    s2.addEventListener('change', () => { MCH.settings.pinTime = s2.value; MCH.saveSettings(); });
    const c = el('input', { type: 'checkbox', checked: MCH.settings.pinAsk });
    c.addEventListener('change', () => { MCH.settings.pinAsk = c.checked; MCH.saveSettings(); });
    return MCH.app.section('Pinned messages', el('label', { class: 'pickRow' }, el('span', {}, 'How long'), s2), el('label', { class: 'check' }, c, 'Ask each time I pin'),
      el('p', { class: 'dim' }, 'Twitch keeps a pin up for 30 seconds to 30 minutes, or until the stream ends. Keep it pinned puts it back by itself whenever it ends, while the dock is open, until you unpin it. Change the time on a pin with its Change time button.'));
  }
  function reset() { now.clear(); opened.clear(); draw(); }
  function all() {
    for (const a of [...now.keys()]) if (!accounts.includes(a) || (now.get(a).ends && new Date(now.get(a).ends) <= Date.now())) now.delete(a);
    draw();
    if (!document.body.classList.contains('no-pins')) accounts.forEach(check);
  }
  setInterval(all, EVERY);
  // The first look, as soon as an account is connected.
  const ready = new WeakSet();
  setInterval(() => { for (const a of accounts) if (!ready.has(a) && (a.status === 'ok' || MCH.settings.demo)) { ready.add(a); check(a); } }, 1000);

  MCH.pins = { set, draw, pin, unpin, retime, check, reset, settingsSection, TIMES };
})();
