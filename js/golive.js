(function () {
  'use strict';
  // After TikTok Go Live saved new keys: one countdown, then each account's stream starts.
  // 'main' means OBS's own stream (Settings > Stream); anything else is an Aitum output.
  // The request is used once, only within 10 minutes, and can be cancelled.
  const MAX_AGE = 600000, WAIT = 90000;

  // Returns the outputs to start, or null when the request is missing, old, used or not well formed.
  // Older versions of TikTok Go Live sent one output; newer ones send a list and the countdown.
  function read(v, now, used) {
    if (!v || typeof v !== 'object' || !/^[0-9a-f]{32}$/.test(v.id || '') || !Number.isFinite(v.at)) return null;
    if (v.id === used || now - v.at > MAX_AGE || v.at - now > 60000) return null;
    const list = Array.isArray(v.outputs) ? v.outputs : [v.output];
    const ok = list.filter((o) => typeof o === 'string' && o && o.length <= 100);
    if (!ok.length || ok.length !== list.length || ok.length > 8) return null;
    const count = Number.isInteger(v.count) && v.count >= 0 && v.count <= 60 ? v.count : 15;
    return { outputs: [...new Set(ok)], count };
  }
  // The first output's name, for older callers.
  function accept(v, now, used) { const r = read(v, now, used); return r ? r.outputs[0] : null; }
  MCH.acceptGoLive = accept;
  MCH.readGoLive = read;
  if (typeof document === 'undefined') return;

  const { el, settings } = MCH;
  const { toast } = MCH.app;
  const dialog = document.getElementById('dialog');
  const nice = (n) => (n === 'main' ? 'your main stream' : n);
  const andList = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

  function load() {
    return new Promise((res) => {
      const s = document.createElement('script');
      s.src = 'golive.js?' + Date.now();
      s.onload = s.onerror = () => { s.remove(); const v = window.MCH_GOLIVE; delete window.MCH_GOLIVE; res(v || null); };
      document.head.append(s);
    });
  }
  function countdown(what, count) {
    return new Promise((res) => {
      if (count <= 0) { res(true); return; }
      let left = count, yes = false;
      const n = el('span', {}, String(left));
      const now = el('button', { type: 'button', class: 'primary', on: { click: () => { yes = true; dialog.close(); } } }, 'Go live now');
      const cancel = el('button', { type: 'button', on: { click: () => dialog.close() } }, 'Cancel');
      dialog.replaceChildren(el('p', {}, el('b', {}, 'Going live on ' + what)), el('p', {}, 'Starts in ', n, ' seconds.'), el('div', { class: 'row' }, cancel, now));
      const t = setInterval(() => { left--; n.textContent = left; if (left <= 0) { yes = true; dialog.close(); } }, 1000);
      dialog.onclose = () => { clearInterval(t); res(yes); };
      dialog.showModal();
      cancel.focus();
    });
  }
  const find = (name) => (name === 'main' ? MCH.live.mainOutput() : MCH.live.findOutput(name));
  let busy = false;
  async function check() {
    if (busy || settings.demo) return;
    busy = true;
    try {
      const v = await load(), r = read(v, Date.now(), settings.goLiveUsed);
      if (!r) return;
      settings.goLiveUsed = v.id; // used up now, so a refresh can never start it again
      MCH.saveSettings();
      const what = andList(r.outputs.map(nice));
      toast('Getting ready to go live on ' + what);
      const until = Date.now() + WAIT;
      let found = [];
      while (Date.now() < until && (found = r.outputs.filter(find)).length < r.outputs.length) await MCH.sleep(500);
      const missing = r.outputs.filter((n) => !find(n));
      if (missing.length) toast(andList(missing.map(nice)) + ' was not found in OBS, so ' + (missing.length > 1 ? 'they were' : 'it was') + ' not started.');
      const todo = r.outputs.filter((n) => { const o = find(n); return o && !o.active; });
      if (!todo.length) { if (!missing.length) toast('Already live on ' + what + '.'); return; }
      while (dialog.open) await MCH.sleep(500); // another question first
      if (!await countdown(andList(todo.map(nice)), r.count)) { toast('Okay, not going live.'); return; }
      // The main stream first, as the Go Live button does.
      todo.sort((a, b) => (b === 'main') - (a === 'main'));
      for (const n of todo) {
        const ok = n === 'main' ? await MCH.live.startMain() : await MCH.live.startOutput(n);
        toast(ok ? 'Live on ' + nice(n) : nice(n) + ' did not start. The key may have expired. Copy a new one and try again.');
      }
    } finally { busy = false; }
  }
  // Checked again now and then, so a key saved while OBS stays open is picked up too.
  check();
  setInterval(check, 5000);
})();
