(function () {
  'use strict';
  // How chat commands are matched and filled in. No page parts in here.
  const WHO = { all: 'Everyone', subs: 'Subscribers', vips: 'VIPs', mods: 'Moderators', me: 'Only me' };
  const LEVELS = { 100: 'Everyone', 250: 'Subscribers', 300: 'Regulars', 400: 'VIPs', 500: 'Moderators', 1000: 'Super moderators', 1500: 'Only me' };
  const cleanName = (t) => { const n = String(t || '').trim().toLowerCase(); return /^!?[\p{L}\p{N}_-]{1,30}$/u.test(n) ? '!' + n.replace(/^!/, '') : null; };
  function allowed(who, roles) {
    if (roles.includes('broadcaster')) return true;
    const mod = roles.includes('moderator') || roles.includes('lead_moderator');
    if (who === 'me') return false;
    if (mod) return true;
    if (who === 'mods') return false;
    if (roles.includes('vip')) return true;
    if (who === 'vips') return false;
    return who === 'all' || roles.includes('subscriber') || roles.includes('founder');
  }
  // Which command a message uses, if it may run now. state remembers the waits.
  function match(list, m, now, state) {
    const t = m.parts.map((p) => p.text).join('').trim(), word = t.split(/\s+/)[0].toLowerCase();
    if (word[0] !== '!') return null;
    const c = list.find((x) => x.on && x.name === word);
    if (!c || !allowed(c.who, m.roles)) return null;
    const free = m.roles.includes('broadcaster'), k = m.account.id + ' ' + c.id, u = k + ' ' + m.userId;
    if (!free && (now - (state.get(k) ?? -1e12) < c.wait * 1000 || now - (state.get(u) ?? -1e12) < c.userWait * 1000)) return null;
    state.set(k, now);
    state.set(u, now);
    return { command: c, args: t.slice(word.length).trim() };
  }
  function fill(reply, v) { return reply.replace(/\{(\w+)\}/g, (all, k) => (Object.hasOwn(v, k) ? String(v[k]) : all)).replace(/[\r\n]+/g, ' ').trim().slice(0, 500); }
  function sanitize(x) {
    if (!x || typeof x !== 'object') return null;
    const name = cleanName(x.name), num = (v, d) => (Number.isFinite(v) ? Math.min(3600, Math.max(0, Math.round(v))) : d);
    if (!name || typeof x.reply !== 'string' || !x.reply.trim() || !/^[\w-]{1,40}$/.test(x.id || '')) return null;
    return { id: x.id, name, reply: x.reply.trim().slice(0, 500), who: WHO[x.who] ? x.who : 'all', wait: num(x.wait, 5), userWait: num(x.userWait, 15), on: x.on !== false, count: num(x.count, 0) >= 0 && Number.isInteger(x.count) ? Math.max(0, x.count) : 0 };
  }
  // Hidden words: a list typed by the streamer. Each entry is a word or phrase; * stands for any letters.
  function wordList(text) {
    return [...new Set(String(text || '').split(/[\n,]+/).map((w) => w.trim().toLowerCase()).filter((w) => w && w.replace(/\*/g, '').length >= 1))].slice(0, 300);
  }
  function wordTest(text) {
    const list = wordList(text);
    if (!list.length) return null;
    const esc = (w) => w.split('*').map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')).join('[\\p{L}\\p{N}_]*');
    return new RegExp('(?<![\\p{L}\\p{N}_])(?:' + list.map(esc).join('|') + ')(?![\\p{L}\\p{N}_])', 'iu');
  }
  MCH.words = { list: wordList, test: wordTest };
  MCH.commandCore = { WHO, LEVELS, cleanName, allowed, match, fill, sanitize };
})();
