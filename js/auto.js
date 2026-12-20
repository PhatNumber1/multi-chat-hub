(function () {
  'use strict';
  // Opens the OBS connection the installer saved. connect.js is locked; the key is in this
  // dock's own address, which only OBS knows. Without both, this does nothing.
  const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const hex = (h) => Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16));
  const text = (t) => new TextEncoder().encode(t);
  async function mac(key, data) {
    const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
  }
  // Returns what was locked, or null when the key does not fit or anything was changed.
  async function open(keyHex, saved) {
    try {
      const key = hex(keyHex), both = bytes(saved.box), tag = bytes(saved.tag);
      const k = await crypto.subtle.importKey('raw', await mac(key, text('check')), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
      if (!await crypto.subtle.verify('HMAC', k, tag, both)) return null;
      const aes = await crypto.subtle.importKey('raw', await mac(key, text('lock')), 'AES-CBC', false, ['decrypt']);
      return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-CBC', iv: both.slice(0, 16) }, aes, both.slice(16))));
    } catch { return null; }
  }
  // Returns { id, port, password }, or null.
  async function unlock(keyHex, saved) {
    const o = await open(keyHex, saved);
    if (!o || !Number.isInteger(o.port) || o.port < 1 || o.port > 65535 || typeof o.password !== 'string') return null;
    return { id: saved.tag, port: o.port, password: o.password };
  }
  // The accounts typed into the installer: { twitch: [{ clientId, access, refresh, name }], tiktok, tiktokKey, kick, youtube, youtubeKey }.
  async function unlockAccounts(keyHex, saved) {
    const o = await open(keyHex, saved);
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    const str = (v) => (typeof v === 'string' ? v.trim().slice(0, 200) : '');
    const tw = (Array.isArray(o.twitch) ? o.twitch : []).filter((t) => t && typeof t.access === 'string' && typeof t.refresh === 'string' && typeof t.clientId === 'string')
      .map((t) => ({ clientId: t.clientId, access: t.access, refresh: t.refresh, name: str(t.name) }));
    const out = { id: saved.tag, twitch: tw, tiktok: str(o.tiktok), tiktokKey: str(o.tiktokKey), kick: str(o.kick), youtube: str(o.youtube), youtubeKey: str(o.youtubeKey) };
    // Setup 0.19.0 and later: every account in the order picked, one key per kind, and the style picked.
    if (Array.isArray(o.list)) {
      const PL = ['twitch', 'tiktok', 'kick', 'youtube', 'facebook', 'instagram', 'rumble', 'x', 'other'];
      out.list = o.list.filter((a) => a && PL.includes(a.p) && typeof a.name === 'string').slice(0, 40).map((a) => (a.p === 'twitch'
        ? (typeof a.access === 'string' && typeof a.refresh === 'string' && typeof a.clientId === 'string' ? { p: 'twitch', name: str(a.name), clientId: a.clientId, access: a.access, refresh: a.refresh } : null)
        : { p: a.p, name: str(a.name) })).filter((a) => a && (a.p === 'twitch' || a.name));
      const k = o.keys && typeof o.keys === 'object' ? o.keys : {};
      out.keys = Object.fromEntries(['tiktok', 'youtube', 'meta', 'rumble'].map((n) => [n, typeof k[n] === 'string' ? k[n].trim().slice(0, 600) : '']).filter(([, v]) => v));
      const l = o.look && typeof o.look === 'object' ? o.look : {};
      out.look = { theme: str(l.theme), layout: str(l.layout), split: typeof l.split === 'boolean' ? l.split : null };
    }
    return out;
  }
  MCH.unlockConnect = unlock;
  MCH.unlockAccounts = unlockAccounts;
  if (typeof document === 'undefined') return;

  const m = /[#&]k=([0-9a-f]{64})\b/.exec(location.hash);
  function load(file = 'connect.js', name = 'MCH_CONNECT') {
    return new Promise((res) => {
      const s = document.createElement('script');
      s.src = file;
      s.onload = s.onerror = () => { s.remove(); const v = window[name]; delete window[name]; res(v && typeof v.box === 'string' && typeof v.tag === 'string' ? v : null); };
      document.head.append(s);
    });
  }
  MCH.auto = {
    has: !!m,
    // Each saved connection is used once, so Forget password and typed changes stick.
    async use(force) {
      if (!m) return false;
      const saved = await load();
      if (!saved || (!force && saved.tag === MCH.settings.obsAuto)) return false;
      const o = await unlock(m[1], saved);
      if (!o) return false;
      await MCH.secrets.set('obs', o.password);
      MCH.settings.obsPort = o.port;
      MCH.settings.obsAuto = o.id;
      MCH.saveSettings();
      return true;
    },
    // Accounts from the installer, once. Null when there are none new.
    async accounts() {
      if (!m) return null;
      const saved = await load('accounts.js', 'MCH_ACCOUNTS');
      if (!saved || saved.tag === MCH.settings.acctAuto) return null;
      return unlockAccounts(m[1], saved);
    },
  };
})();
