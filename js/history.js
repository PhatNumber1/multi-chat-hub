(function () {
  'use strict';
  // Chat kept across OBS restarts, on this PC only, in OBS's own browser storage.
  // Each message is a small record: time, platform, account, name, color and text.
  // Settings: historyDays (0 = do not save), historyRestore (show the last messages after a restart).
  const DB = 'mch-history', STORE = 'msgs', MAX = 250000;
  const started = Date.now();
  let dbp = null, queue = [], timer = null, broken = false;

  function db() {
    if (broken || !window.indexedDB) return Promise.reject(new Error('no storage'));
    return dbp || (dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true }).createIndex('t', 't');
      r.onsuccess = () => res(r.result);
      r.onerror = () => { broken = true; rej(r.error); };
    }));
  }
  const on = () => (MCH.settings.historyDays | 0) > 0 && !MCH.settings.demo;
  const time = (at) => { const t = new Date(at).getTime(); return t > 0 ? t : Date.now(); };
  const textOf = (m) => m.parts.map((p) => p.text || '').join('');

  // Called for every message that shows in chat.
  function add(m, color) {
    if (!on() || !m || !m.account || m.account.demo) return;
    const x = textOf(m);
    if (!x.trim()) return;
    queue.push({ t: time(m.at), p: m.account.platform, a: m.account.name, n: m.name, l: m.login, c: color || '', x: x.slice(0, 600), e: m.event || '' });
    if (!timer) timer = setTimeout(write, 2000);
  }
  async function write() {
    timer = null;
    const batch = queue;
    queue = [];
    if (!batch.length) return;
    try {
      const d = await db();
      const tx = d.transaction(STORE, 'readwrite');
      const s = tx.objectStore(STORE);
      for (const r of batch) s.add(r);
    } catch { /* storage full or unavailable: chat still works */ }
  }
  addEventListener('beforeunload', write);

  // Removes what is older than the chosen number of days, and the oldest past MAX.
  async function prune() {
    try {
      const d = await db(), days = MCH.settings.historyDays | 0;
      const cut = days > 0 ? Date.now() - days * 864e5 : Infinity;
      await new Promise((res) => {
        const tx = d.transaction(STORE, 'readwrite'), s = tx.objectStore(STORE);
        s.index('t').openCursor(IDBKeyRange.upperBound(cut, true)).onsuccess = (e) => { const c = e.target.result; if (c) { c.delete(); c.continue(); } };
        tx.oncomplete = tx.onerror = res;
      });
      const n = await count();
      if (n > MAX) await new Promise((res) => {
        let left = n - MAX;
        const tx = d.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).openCursor().onsuccess = (e) => { const c = e.target.result; if (c && left-- > 0) { c.delete(); c.continue(); } };
        tx.oncomplete = tx.onerror = res;
      });
    } catch { /* nothing to prune */ }
  }
  async function count() {
    try {
      const d = await db();
      return await new Promise((res) => { const r = d.transaction(STORE).objectStore(STORE).count(); r.onsuccess = () => res(r.result); r.onerror = () => res(0); });
    } catch { return 0; }
  }
  async function clear() {
    queue = [];
    try {
      const d = await db();
      await new Promise((res) => { const tx = d.transaction(STORE, 'readwrite'); tx.objectStore(STORE).clear(); tx.oncomplete = tx.onerror = res; });
    } catch { /* already empty */ }
  }

  // Newest first, until `limit` records pass `test`. Only messages from before this dock opened:
  // the newer ones are already in the live search.
  async function scan(test, limit, before) {
    const out = [];
    try {
      const d = await db();
      await new Promise((res) => {
        const tx = d.transaction(STORE);
        tx.objectStore(STORE).index('t').openCursor(IDBKeyRange.upperBound(before || started, true), 'prev').onsuccess = (e) => {
          const c = e.target.result;
          if (!c) return res();
          if (test(c.value)) out.push(c.value);
          if (out.length >= limit) return res();
          c.continue();
        };
        tx.onerror = res;
      });
    } catch { /* no history */ }
    return out.reverse();
  }
  // As a message the chat search understands.
  const asMsg = (r) => ({ name: r.n, login: r.l, parts: [{ text: r.x }], account: { platform: r.p, name: r.a } });
  function find(query, filter, limit) {
    return scan((r) => MCH.search.matches(asMsg(r), query, filter), limit || 300);
  }
  // The last messages from before a restart, if that was within the last few hours.
  function recent(limit) {
    return scan(() => true, limit).then((list) => (list.length && started - list[list.length - 1].t < 6 * 36e5 ? list : []));
  }

  const day = (t) => new Date(t).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  // A plain, read-only chat row for a saved message.
  function row(r, showDay) {
    const { el } = MCH;
    const n = el('b', { class: 'oName' }, r.n);
    if (r.c) n.style.color = r.c;
    return el('div', { class: 'oldLine', title: day(r.t) + ', ' + MCH.time12(r.t) + ' · ' + (MCH.look.platforms[r.p] || r.p) + ': ' + r.a },
      el('time', {}, (showDay ? day(r.t) + ' ' : '') + MCH.timeChat(r.t) + ' '),
      MCH.app && MCH.app.logo ? MCH.app.logo(r.p) : el('span', { class: 'plat ' + r.p }, (MCH.look.platforms[r.p] || r.p).slice(0, 1)), ' ', n, el('span', { class: 'colon' }, r.e ? ' ' : ': '), el('span', { class: 'body' }, r.x));
  }
  // Rows with a line for each new day.
  function rows(list, showDay) {
    const out = [];
    let last = '';
    for (const r of list) {
      const d = day(r.t);
      if (d !== last) { out.push(MCH.el('div', { class: 'oldDay' }, d)); last = d; }
      out.push(row(r, showDay));
    }
    return out;
  }

  setTimeout(prune, 15000);
  MCH.history = { add, find, recent, rows, count, clear, prune, started, flush: write };
})();
