(function () {
  'use strict';
  // After TikTok Go Live saved a new key and opened OBS: counts down, then starts that one output.
  // The request is used once, only within 10 minutes, and can be cancelled.
  const MAX_AGE = 600000, WAIT = 90000, COUNT = 15;

  // Returns the output's name, or null when the request is missing, old, used or not well formed.
  function accept(v, now, used) {
    if (!v || typeof v !== 'object' || !/^[0-9a-f]{32}$/.test(v.id || '') || typeof v.output !== 'string' || !v.output || v.output.length > 100 || !Number.isFinite(v.at)) return null;
    if (v.id === used || now - v.at > MAX_AGE || v.at - now > 60000) return null;
    return v.output;
  }
  MCH.acceptGoLive = accept;
  if (typeof document === 'undefined') return;

  const { el, settings } = MCH;
  const { toast } = MCH.app;
  const dialog = document.getElementById('dialog');

  function load() {
    return new Promise((res) => {
      const s = document.createElement('script');
      s.src = 'golive.js';
      s.onload = s.onerror = () => { s.remove(); const v = window.MCH_GOLIVE; delete window.MCH_GOLIVE; res(v || null); };
      document.head.append(s);
    });
  }
  function countdown(name) {
    return new Promise((res) => {
      let left = COUNT, yes = false;
      const n = el('span', {}, String(left));
      const now = el('button', { type: 'button', class: 'primary', on: { click: () => { yes = true; dialog.close(); } } }, 'Go live now');
      const cancel = el('button', { type: 'button', on: { click: () => dialog.close() } }, 'Cancel');
      dialog.replaceChildren(el('p', {}, el('b', {}, 'Going live on ' + name)), el('p', {}, 'Starts in ', n, ' seconds.'), el('div', { class: 'row' }, cancel, now));
      const t = setInterval(() => { left--; n.textContent = left; if (left <= 0) { yes = true; dialog.close(); } }, 1000);
      dialog.onclose = () => { clearInterval(t); res(yes); };
      dialog.showModal();
      cancel.focus();
    });
  }
  async function run() {
    const v = await load(), name = accept(v, Date.now(), settings.goLiveUsed);
    if (!name || settings.demo) return;
    settings.goLiveUsed = v.id; // used up now, so a refresh can never start it again
    MCH.saveSettings();
    toast('Getting ready to go live on ' + name);
    const until = Date.now() + WAIT;
    let o = null;
    while (Date.now() < until && !(o = MCH.live.findOutput(name))) await MCH.sleep(500);
    if (!o) { toast(name + ' was not found in OBS, so nothing was started.'); return; }
    if (o.active) { toast(name + ' is already live.'); return; }
    while (dialog.open) await MCH.sleep(500); // another question first
    if (!await countdown(name)) { toast('Okay, not going live on ' + name + '.'); return; }
    toast(await MCH.live.startOutput(name) ? 'Live on ' + name : name + ' did not start. The key may have expired. Copy a new one and try again.');
  }
  run();
})();
