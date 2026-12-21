(function () {
  'use strict';
  // Profiles: whole setups of this dock (layout, theme, tabs, what shows, sounds) to switch between.
  // The one in use lives in the normal settings, so every change saves to it by itself.
  // Accounts, sign-ins, commands and chat history are the same in all of them.
  const { el, settings } = MCH;
  const { toast, ask, form, section } = MCH.app;
  const { own, mix, book, cleanName } = MCH.layCore;
  const KEY = 'mch.profiles', btn = document.getElementById('profBtn'), menu = document.getElementById('profMenu');
  const read = () => { try { return book(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch { return book(null); } };
  let B = read();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(B)); return true; } catch { toast('There is no room left to save this profile.'); return false; } }
  const cur = () => B.list.find((p) => p.id === B.cur) || B.list[0];

  function draw() {
    btn.querySelector('span').textContent = cur().name;
    btn.title = 'Profile: ' + cur().name + '. Click to switch';
    btn.setAttribute('aria-label', btn.title);
    btn.setAttribute('aria-expanded', String(!menu.hidden));
    if (!menu.hidden) menu.replaceChildren(...items());
  }
  function load(p) {
    const next = MCH.look.sanitize(mix(settings, p.data));
    Object.assign(settings, next);
    MCH.saveSettings();
    if (MCH.onSettings) MCH.onSettings();
    MCH.app.setTab(settings.tabs.start);
  }
  function use(id) {
    const p = B.list.find((x) => x.id === id);
    menu.hidden = true;
    if (!p || p.id === B.cur) { draw(); return; }
    if (MCH.layout) MCH.layout.done();
    const was = B.cur, old = cur(), oldData = old.data;
    old.data = own(settings);
    B.cur = p.id;
    if (!save()) { B.cur = was; old.data = oldData; draw(); return; }
    MCH.app.closePanel();
    load(p);
    draw();
    toast('Profile: ' + p.name);
  }
  async function add() {
    if (B.list.length >= 30) { toast('You have 30 profiles. Delete one first.'); return; }
    menu.hidden = true;
    let n = 1;
    while (B.list.some((p) => p.name === 'Profile ' + n)) n++;
    const v = await form('New profile', [{ key: 'n', label: 'Name', type: 'text', value: 'Profile ' + n, max: 30 }], 'Make it');
    const name = v && cleanName(v.n);
    if (!name) { draw(); return; }
    // It starts as a copy of the one you are in.
    cur().data = own(settings);
    const id = 'p' + Date.now().toString(36);
    B.list.push({ id, name, data: own(settings) });
    B.cur = id;
    if (!save()) { B = read(); draw(); return; }
    draw();
    MCH.app.renderPanel();
    toast('You are in ' + cur().name + '. What you change now stays in it.');
  }
  async function rename(p) {
    menu.hidden = true;
    const v = await form('Rename ' + p.name, [{ key: 'n', label: 'Name', type: 'text', value: p.name, max: 30 }], 'Save');
    const name = v && cleanName(v.n);
    if (name) { p.name = name; save(); }
    draw();
    MCH.app.renderPanel();
  }
  async function remove(p) {
    menu.hidden = true;
    if (p.id !== 'p0' && await ask('Delete the profile ' + p.name + '? Its layout and look are gone for good. Your accounts stay.', 'Delete')) {
      if (p.id === B.cur) use('p0');
      B.list = B.list.filter((x) => x.id !== p.id);
      save();
    }
    draw();
    MCH.app.renderPanel();
  }
  const small = (icon, label, fn) => el('button', { type: 'button', class: 'icon', title: label, 'aria-label': label, on: { click: fn } }, MCH.icon(icon));
  function row(p) {
    const on = p.id === B.cur;
    const pick = el('button', { type: 'button', class: 'pfPick', on: { click: () => use(p.id) } }, el('i', {}, on ? '✓' : ''), el('span', {}, p.name));
    pick.setAttribute('aria-current', String(on));
    return el('div', { class: 'pfRow' + (on ? ' on' : '') }, pick, small('pencil', 'Rename ' + p.name, () => rename(p)), p.id === 'p0' ? '' : small('close', 'Delete ' + p.name, () => remove(p)));
  }
  const items = () => [...B.list.map(row), el('button', { type: 'button', class: 'pfNew', on: { click: add } }, MCH.icon('plus'), 'New profile (copy of this one)'), el('p', { class: 'dim' }, 'What you change saves to the profile you are in. Your accounts and sign-ins are the same in all of them.')];

  btn.addEventListener('click', () => {
    menu.hidden = !menu.hidden;
    draw();
    if (menu.hidden) return;
    menu.style.left = Math.max(4, btn.offsetLeft) + 'px';
    menu.style.top = btn.offsetTop + btn.offsetHeight + 4 + 'px';
  });
  document.addEventListener('click', (e) => { if (!menu.hidden && e.target.isConnected && !menu.contains(e.target) && !btn.contains(e.target)) { menu.hidden = true; draw(); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { menu.hidden = true; draw(); btn.focus(); } });
  // A second open dock switched profiles: the settings follow by themselves, this follows the name.
  addEventListener('storage', (e) => { if (e.key === KEY) { B = read(); draw(); } });
  function settingsSection() {
    return section('Profiles', el('p', { class: 'dim' }, 'Different setups of this dock to switch between: layout, theme, tabs, your own buttons, sounds and what shows. Also at the top left of the dock.'),
      el('div', { class: 'pfList' }, ...B.list.map(row)), el('div', { class: 'row left' }, el('button', { type: 'button', class: 'primary', on: { click: add } }, 'New profile (copy of this one)')),
      el('p', { class: 'dim' }, 'Accounts, sign-ins, commands, the word filter, clips and chat history are the same in every profile.'));
  }
  if (!localStorage.getItem(KEY)) save();
  MCH.profiles = { use, settingsSection, draw, current: () => cur().name };
  draw();
})();
