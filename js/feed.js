(function () {
  'use strict';
  // Activity in its own window or dock. The Multi Chat Hub dock does the connecting;
  // this only shows what it saved, so nothing is connected twice.
  const { el, settings } = MCH;
  let open = false;
  const label = (a) => a.nick || a.name || a.channel || MCH.look.platforms[a.platform] || a.platform;
  MCH.activityOnly = true;
  MCH.app = {
    accounts: [], label, logo: MCH.logo, boxes: () => settings.accounts, cfgOf: (a) => a,
    section: (t, ...kids) => el('div', { class: 'sect' }, el('b', {}, t), ...kids),
    renderPanel() {},
    openPanel() { open = !open; MCH.activity.seen(); },
    choosing: () => open,
    ask: async (q) => window.confirm(q),
    act: async (fn, done) => { try { await fn(); MCH.app.toast(done); } catch (e) { MCH.app.toast('Not done: ' + e.message); } },
    toast(text) {
      let t = document.getElementById('toast');
      if (!t) { t = el('div', { id: 'toast', role: 'status' }); document.body.append(t); }
      t.textContent = text;
      t.hidden = false;
      clearTimeout(t.timer);
      t.timer = setTimeout(() => { t.hidden = true; }, 4000);
    },
  };
  MCH.onSettings = () => { if (MCH.themes) MCH.themes.apply(); MCH.activity.seen(); };
  if (MCH.themes) MCH.themes.apply();
  // Lets the dock know alerts have their own place, so they are not repeated in chat.
  const here = () => { try { localStorage.setItem('mch.activityOut', String(Date.now())); } catch { /* storage unavailable */ } };
  here();
  setInterval(here, 5000);
  addEventListener('pagehide', () => { try { localStorage.removeItem('mch.activityOut'); } catch { /* nothing to clear */ } });
  setInterval(() => MCH.activity.sync(), 2000);
})();
