(function () {
  'use strict';
  // Adding, connecting and setting up stream accounts.
  const { el, settings } = MCH;
  const { accounts, ask, toast, openPage, closePanel, renderPanel, renderTop, head, logo, color, backRow, boot, add: start, drop, emit, cfgOf, label, applyShown, applyLook } = MCH.app;
  const { INFO, KickAccount, YouTubeAccount, TikTokAccount, MetaAccount, RumbleAccount, StillAccount, clean, youtubeHours } = MCH.platforms;
  let login = null; // Twitch sign-in in progress: { id, cancelled, code, uri, error }
  let openId = null, adding = null;

  const secretOf = (c) => (c.id === 'twitch' ? 'twitch' : 'acct.' + c.id); // 'twitch' is the sign-in from before 0.5.0
  const keyName = (p) => 'key.' + ((INFO[p] && INFO[p].keyAs) || p); // Facebook and Instagram share one Meta token
  const sameKey = (a, b) => keyName(a) === keyName(b);
  const newId = () => [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const save = () => MCH.saveSettings();
  const find = (id) => settings.accounts.find((c) => c.id === id);
  const button = (text, fn, cls) => el('button', { type: 'button', class: cls || '', on: { click: fn } }, text);

  /* ---------- connecting ---------- */

  async function make(c) {
    const kind = INFO[c.platform].kind;
    if (kind === 'link') return new StillAccount(c, 'ok', 'Opens its page');
    if (kind === 'open') return new KickAccount(c, emit);
    if (kind === 'signin') {
      const token = await MCH.secrets.get(secretOf(c));
      if (!token) return new StillAccount(c, 'error', 'Sign in again');
      const a = new MCH.twitch.TwitchAccount(token, emit, secretOf(c));
      return Object.assign(a, { id: c.id, cfg: c, name: c.channel || 'Twitch' });
    }
    // Boxes from before 0.19.0 kept a link here, when these were link only.
    if (/^https:\/\//i.test(c.channel) && c.platform !== 'youtube') { const v = clean(c.platform, c.channel); if (v) { c.channel = v; save(); } }
    const key = await MCH.secrets.get(keyName(c.platform));
    if (!key) return new StillAccount(c, 'error', 'Add your ' + INFO[c.platform].key);
    if (c.platform === 'youtube') return new YouTubeAccount(c, emit, key);
    if (c.platform === 'rumble') return new RumbleAccount(c, emit, key);
    if (INFO[c.platform].keyAs === 'meta') {
      // Page tokens made from a person's token keep working after that token runs out, so they are kept too.
      const pages = await MCH.secrets.get('key.metaPages');
      const keep = (list) => { const v = list.map((x) => ({ id: x.id, name: x.name, username: x.username, token: x.token, ig: x.ig })); if (JSON.stringify(v) !== JSON.stringify(pages)) MCH.secrets.set('key.metaPages', v); };
      return new MetaAccount(c, emit, { token: key, pages: Array.isArray(pages) ? pages : [], keep });
    }
    return new TikTokAccount(c, emit, key);
  }
  const tries = new Map(); // a newer connect or disconnect cancels an older one
  async function connect(c, still) {
    const n = (tries.get(c.id) || 0) + 1;
    tries.set(c.id, n);
    const a = await make(c);
    if (tries.get(c.id) !== n || settings.demo || !find(c.id) || !find(c.id).on || (still && !still())) return;
    accounts.filter((x) => x.id === c.id).forEach(drop);
    start(a);
    if (c.id === openId) renderPanel();
  }
  function disconnect(id) {
    tries.set(id, (tries.get(id) || 0) + 1);
    accounts.filter((x) => x.id === id).forEach(drop);
  }
  async function connectAll(still) {
    // The one Twitch sign-in from before 0.5.0 becomes the first account box.
    if (!find('twitch') && await MCH.secrets.get('twitch') && still()) {
      settings.accounts.unshift(MCH.look.oneAccount({ id: 'twitch', platform: 'twitch' }));
      save();
    }
    if (!still()) return;
    renderTop();
    await Promise.all(settings.accounts.filter((c) => c.on).map((c) => connect(c, still)));
    if (still() && !settings.accounts.length) add();
  }
  // Another open dock added, removed or switched accounts.
  function sync() {
    for (const a of accounts.slice()) { const c = find(a.id); if (!c || !c.on || (a.platform !== 'twitch' && c.channel !== a.cfg.channel)) disconnect(a.id); else a.cfg = c; }
    for (const c of settings.accounts) if (c.on && !accounts.some((a) => a.id === c.id)) connect(c);
    renderTop();
  }
  function setChat(a, on) {
    cfgOf(a).chat = on;
    save();
    applyShown();
    renderTop();
    if (openId === a.id) renderPanel();
    toast((on ? 'Showing' : 'Hiding') + ' chat from ' + label(a));
  }
  function newAccount(platform, channel) {
    const c = MCH.look.oneAccount({ id: newId(), platform, channel });
    settings.accounts.push(c);
    return c;
  }
  // Adding a real account ends the made-up demo chat.
  async function added(c) {
    save();
    if (settings.demo) { settings.demo = false; save(); await boot(); } else await connect(c);
    renderTop();
    open(c.id);
  }

  /* ---------- add an account ---------- */

  // platform: go straight to that one's page
  function add(platform) { cancel(); adding = { step: INFO[platform] ? platform : 'pick' }; openId = null; openPage(addPage); }
  function addPage() {
    if (adding.step === 'pick') {
      const rows = (kind) => Object.entries(INFO).filter(([, i]) => (i.kind === 'link') === kind).map(([p, i]) => el('button', { type: 'button', class: 'acctRow', on: { click: () => { adding = { step: p }; renderPanel(); } } },
        logo(p), el('span', {}, i.name, el('small', {}, i.note))));
      return [head('Add account', MCH.brand()), el('p', {}, 'Where do you stream?'), ...rows(false), el('h3', {}, 'Link only'), ...rows(true)];
    }
    const p = adding.step, i = INFO[p], kids = [head('Add ' + i.name, logo(p))];
    if (i.kind === 'signin') kids.push(...twitchSignIn(null));
    else kids.push(...channelForm(p, i));
    kids.push(el('div', { class: 'row left' }, button('Back', () => add()), button('Help', () => MCH.help.open())));
    return kids;
  }
  function channelForm(p, i) {
    const box = el('input', { type: 'text', value: adding.text || '', placeholder: i.kind === 'link' ? (i.url ? 'Name or https link' : 'https link') : i.ask, 'aria-label': i.kind === 'link' ? i.name + ' name or link' : i.ask, spellcheck: false, maxLength: 300 });
    box.addEventListener('input', () => { adding.text = box.value; });
    const key = el('input', { type: 'password', placeholder: i.key || '', 'aria-label': i.key || 'Key', autocomplete: 'off' });
    const go = async () => {
      const channel = clean(p, box.value);
      if (!channel) { toast(i.kind === 'link' ? 'Type a name or a link that starts with https.' : 'That does not look like a ' + i.name + ' account.'); return; }
      if (settings.accounts.some((c) => c.platform === p && c.channel.toLowerCase() === channel.toLowerCase())) { toast('This account is already added.'); return; }
      if (i.kind === 'key') {
        if (key.value.trim()) await MCH.secrets.set(keyName(p), key.value.trim());
        else if (!adding.hasKey) { toast('Paste your ' + i.key + ' first.'); return; }
      }
      added(newAccount(p, channel));
    };
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    const kids = [el('p', {}, i.note + '.'), el('label', {}, i.kind === 'link' ? 'Name or link' : i.ask, box)];
    if (i.kind === 'key') {
      if (adding.hasKey === undefined) { const mine = adding; MCH.secrets.get(keyName(p)).then((k) => { mine.hasKey = !!k; if (adding === mine) renderPanel(); }); }
      kids.push(el('label', {}, i.key, key), el('p', { class: 'dim' }, adding.hasKey ? 'Your key is already saved. Leave this empty to keep it.' : i.how + ' It is kept encrypted on this PC.'), el('p', {}, el('a', { href: i.get, target: '_blank', rel: 'noopener' }, 'Open ' + new URL(i.get).hostname)));
    }
    kids.push(el('div', { class: 'row left' }, button('Add ' + i.name, go, 'primary')));
    return kids;
  }

  /* ---------- Twitch sign-in ---------- */

  let twitchOwn = false;
  function cancel() { if (login) login.cancelled = true; login = null; }
  function twitchSignIn(id) {
    if (login && login.code) {
      return [el('p', {}, 'Open this page in your browser and enter the code:'),
        el('p', {}, el('a', { href: login.uri, target: '_blank', rel: 'noopener' }, 'twitch.tv/activate')),
        el('div', { class: 'code' }, login.code),
        el('p', { class: 'dim' }, 'To add a different Twitch account, log in to that account in your browser first.'),
        el('div', { class: 'row left' }, button('Copy link', async () => toast(await MCH.copy(login.uri) ? 'Link copied' : 'Could not copy')), button('Cancel', () => { cancel(); renderPanel(); }))];
    }
    const own = !MCH.twitchClientId || (!!settings.twitchClientId && settings.twitchClientId !== MCH.twitchClientId) || twitchOwn;
    const box = el('input', { type: 'text', value: settings.twitchClientId || '', placeholder: 'Twitch Client ID', 'aria-label': 'Twitch Client ID', spellcheck: false });
    box.addEventListener('change', () => { settings.twitchClientId = box.value.trim(); save(); });
    const busy = login && !login.error;
    const b = button(busy ? 'Contacting Twitch…' : 'Sign in to Twitch', () => signIn(own ? box.value.trim() || MCH.twitchClientId : MCH.twitchClientId, id), 'primary');
    b.disabled = !!busy;
    const mine = own
      ? [el('label', {}, 'Your own Client ID (a Twitch app with client type Public)', box),
        MCH.twitchClientId ? el('p', { class: 'dim' }, button('Use the built-in one', () => { settings.twitchClientId = ''; twitchOwn = false; save(); renderPanel(); }, 'link')) : '']
      : [el('p', { class: 'dim' }, 'One click: Twitch shows a code, you enter it at twitch.tv/activate and choose Authorize.'),
        el('p', { class: 'dim' }, button('Use my own Client ID', () => { twitchOwn = true; renderPanel(); }, 'link'))];
    return [login && login.error ? el('p', { class: 'warn' }, login.error) : '', el('div', { class: 'row left' }, b), ...mine];
  }
  // id: the account to sign in again, or null for a new one.
  async function signIn(clientId, id) {
    if (!clientId) { toast('Paste your Twitch Client ID first.'); return; }
    if (clientId !== MCH.twitchClientId) settings.twitchClientId = clientId;
    save();
    cancel();
    const mine = login = { cancelled: false };
    const target = id || newId(), secret = secretOf({ id: target });
    const old = id ? await MCH.secrets.get(secret) : null;
    renderPanel();
    try {
      const token = await MCH.twitch.deviceLogin(clientId, (c) => {
        mine.code = c.user_code;
        mine.uri = /^https:\/\/www\.twitch\.tv\//.test(c.verification_uri) ? c.verification_uri : 'https://www.twitch.tv/activate';
        if (login === mine) renderPanel();
      }, mine, secret);
      if (!token || login !== mine) return;
      const who = await whoIs(token);
      if (login !== mine) { await undo(secret, old); return; }
      login = null;
      const twin = settings.accounts.find((c) => c.id !== target && c.platform === 'twitch' && who && c.channel.toLowerCase() === who.toLowerCase());
      if (twin) {
        await undo(secret, old);
        toast(who + ' is already added. Log in to the other account in your browser, then try again.');
        renderPanel();
        return;
      }
      let c = find(target);
      if (!c) { c = MCH.look.oneAccount({ id: target, platform: 'twitch', channel: who || '' }); settings.accounts.push(c); } else { c.on = true; if (who) c.channel = who; }
      await added(c);
    } catch (e) {
      if (login !== mine) return;
      mine.code = null;
      mine.error = e instanceof TypeError ? 'Could not reach Twitch. Check your connection.' : e.message;
      renderPanel();
    }
  }
  const undo = (secret, old) => (old ? MCH.secrets.set(secret, old) : MCH.secrets.del(secret));
  async function whoIs(token) {
    try {
      const r = await fetch('https://api.twitch.tv/helix/users', { headers: { Authorization: 'Bearer ' + token.access, 'Client-Id': token.clientId } });
      return (await r.json()).data[0].display_name;
    } catch { return ''; }
  }

  /* ---------- one account's settings ---------- */

  function open(id) { if (id !== openId) cancel(); openId = id; adding = null; openPage(acctPage); }
  function acctPage() {
    const a = accounts.find((x) => x.id === openId), c = find(openId) || (a && a.cfg);
    if (!c) { openId = null; adding = { step: 'pick' }; return addPage(); }
    const info = INFO[c.platform], link = info.kind === 'link', demo = !!(a && a.demo);
    const title = c.nick || (a && a.name) || c.channel || info.name;
    const kids = [head(title, logo(c.platform))];
    kids.push(el('p', { class: a && a.status === 'error' ? 'warn' : 'dim', id: 'acctNote' }, info.name + '. ' + (a ? a.note : 'Turned off') + '.'));
    if (!link && MCH.conn) kids.push(MCH.conn.light(c.id));
    // A missing key says where to get one and where to paste it, right away.
    if (info.kind === 'key' && a && a.status === 'error' && /^Add your/.test(a.note || '')) {
      kids.push(el('div', { class: 'keyNeeded' }, el('p', {}, 'Every ' + info.name + ' account here shares one key. Copy yours from ' + (c.platform === 'tiktok' ? 'Euler Stream' : 'Google Cloud') + ', paste it in the ' + info.key + ' box below and choose Save key.'),
        el('div', { class: 'row left' }, button('Get your free key', () => window.open(KEY_PAGE[c.platform], '_blank', 'noopener'), 'primary'), button('Paste it below', () => { const k = document.querySelector('#panel input[type=password]'); if (k) { k.scrollIntoView({ block: 'center' }); k.focus(); } }))));
    }

    if (!demo && info.kind === 'signin' && a instanceof StillAccount) kids.push(...twitchSignIn(c.id));
    const tick = (text, key, after) => {
      const box = el('input', { type: 'checkbox', checked: c[key] });
      box.addEventListener('change', () => { c[key] = box.checked; save(); if (after) after(box.checked); renderTop(); });
      return el('label', { class: 'check' }, box, text);
    };
    const nick = el('input', { type: 'text', value: c.nick, placeholder: 'Nickname (optional)', maxLength: 40, 'aria-label': 'Nickname' });
    nick.addEventListener('change', () => { c.nick = nick.value.trim(); save(); renderTop(); renderPanel(); });
    const card = [el('label', {}, 'Nickname', nick)];
    if (!demo) card.push(tick(link ? 'Show this box' : 'Turn this account on', 'on', (on) => { if (on) connect(c); else disconnect(c.id); renderPanel(); }));
    if (!link) {
      card.push(tick('Show its chat', 'chat', applyShown), tick('Show its viewer count', 'viewers'), tick('Count it in the total', 'total'));
      const own = el('input', { type: 'checkbox', checked: !!c.color });
      own.addEventListener('change', () => { c.color = own.checked ? settings.colors.names[c.platform] : ''; save(); applyLook(); renderPanel(); });
      card.push(el('label', { class: 'check' }, own, 'Use its own name color'));
      if (c.color) card.push(color('Name color', c, 'color'));
      card.push(...backRow('Its own chat background', c, 'bg'));
      const words = el('textarea', { rows: 3, maxLength: 4000, spellcheck: false, 'aria-label': 'Words hidden from this account' }, c.words);
      words.addEventListener('change', () => { c.words = words.value; save(); renderPanel(); });
      const n = MCH.words.list(c.words).length, live = a && a.hiddenCount;
      card.push(el('label', {}, 'Hide messages with these words' + (n ? ' (' + n + ')' : ''), words), el('p', { class: 'dim' }, 'Only for this account. One word or phrase on each line, * matches any letters.' + (live ? ' Hidden since the dock opened: ' + live + '.' : '')));
      if (c.platform === 'tiktok') card.push(el('div', { class: 'row left' }, button('Open LIVE Producer to ban or mute', () => window.open(MCH.app.TT_PRODUCER, '_blank', 'noopener'))), el('p', { class: 'dim' }, 'Sign it in as @' + c.channel + '. To ban someone, right-click them in chat or open their card.'));
    }
    kids.push(el('h3', {}, 'This account'), el('div', { class: 'card' }, ...card));

    // The places on each platform that go with this account: its page, its dashboard, where to get its key.
    const places = linksFor(c, a);
    if (places.length) kids.push(el('h3', {}, 'Links'), el('div', { class: 'card acctLinks' }, ...places.map(([t, u, n]) => el('button', { type: 'button', class: 'linkBtn', title: u, on: { click: () => window.open(u, '_blank', 'noopener') } }, MCH.icon('popout'), el('span', {}, t, n ? el('small', {}, n) : '')))));
    if (!demo && info.kind !== 'signin') {
      const ch = el('input', { type: 'text', value: c.channel, maxLength: 300, spellcheck: false, 'aria-label': 'Channel' });
      ch.addEventListener('change', () => {
        const v = clean(c.platform, ch.value);
        if (!v) { toast('That does not look like a ' + info.name + ' account.'); ch.value = c.channel; return; }
        c.channel = v;
        save();
        if (c.on) connect(c);
        renderTop();
      });
      const more = [el('label', {}, link ? 'Link' : 'Channel', ch)];
      if (info.kind === 'key') {
        const key = el('input', { type: 'password', placeholder: 'Paste to replace your key', autocomplete: 'off', 'aria-label': info.key });
        more.push(el('label', {}, info.key, key), el('p', { class: 'dim keyHelp' }, info.how + ' ', el('a', { href: KEY_PAGE[c.platform], on: { click: (e) => { e.preventDefault(); window.open(KEY_PAGE[c.platform], '_blank', 'noopener'); } } }, 'Get your free key')), el('div', { class: 'row left' }, button('Save key', async () => {
          if (!key.value.trim()) { toast('Paste the key first.'); return; }
          await MCH.secrets.set(keyName(c.platform), key.value.trim());
          if (info.keyAs === 'meta') await MCH.secrets.del('key.metaPages');
          for (const x of settings.accounts) if (sameKey(x.platform, c.platform) && x.on) connect(x);
          toast(info.keyAs === 'meta' ? 'Token saved for every Facebook and Instagram account' : 'Key saved for every ' + info.name + ' account');
          renderPanel();
        })));
      }
      if (c.platform === 'youtube') {
        const say = () => 'Check chat every ' + c.every + ' seconds. The free daily limit lasts about ' + youtubeHours(c.every).toFixed(1) + ' hours, shared by every YouTube account.';
        const text = el('p', { class: 'dim' }, say());
        const r = el('input', { type: 'range', min: 5, max: 60, step: 1, value: c.every, 'aria-label': 'Seconds between checks' });
        r.addEventListener('input', () => { c.every = Number(r.value); text.textContent = say(); });
        r.addEventListener('change', save);
        more.push(text, el('div', { class: 'colorRow' }, r));
      }
      if (!link && a && a.status !== 'reconnecting') more.push(el('div', { class: 'row left' }, button('Connect now', () => { connect(c); toast('Connecting'); })));
      kids.push(el('h3', {}, info.name), el('div', { class: 'card' }, ...more));
    }
    if (c.platform === 'twitch' && !demo && !(a instanceof StillAccount) && !MCH.secrets.persistent) kids.push(el('p', { class: 'warn' }, 'This sign-in could not be saved, so it lasts until OBS closes.'));

    if (!demo) {
      const at = settings.accounts.indexOf(c);
      const move = (d) => { settings.accounts.splice(at, 1); settings.accounts.splice(at + d, 0, c); save(); renderTop(); renderPanel(); };
      const up = button('Move up', () => move(-1)), down = button('Move down', () => move(1));
      up.disabled = at <= 0;
      down.disabled = at === settings.accounts.length - 1;
      kids.push(el('div', { class: 'row left' }, up, down, info.kind === 'signin' && a && !(a instanceof StillAccount) ? button('Sign out', () => signOut(c)) : '', button('Remove account', () => remove(c), 'danger')));
    }
    return kids;
  }
  const KEY_PAGE = { tiktok: 'https://www.eulerstream.com/dashboard', youtube: 'https://console.cloud.google.com/apis/credentials', facebook: 'https://developers.facebook.com/tools/explorer/', instagram: 'https://developers.facebook.com/tools/explorer/', rumble: 'https://rumble.com/account/livestream-api' };
  function linksFor(c, a) {
    const ch = (c.channel || '').trim(), enc = encodeURIComponent;
    switch (c.platform) {
      case 'twitch': {
        const login = (a && a.user && a.user.login) || ch.toLowerCase();
        return [
          ...(login ? [['Your Twitch channel', 'https://www.twitch.tv/' + enc(login)], ['Creator Dashboard', 'https://dashboard.twitch.tv/u/' + enc(login) + '/home', 'Stats, ads, rewards and settings'], ['Stream Manager', 'https://dashboard.twitch.tv/u/' + enc(login) + '/stream-manager']] : []),
          ['Your Twitch app (Client ID)', 'https://dev.twitch.tv/console/apps', 'Only needed if you use your own Client ID'],
        ];
      }
      case 'tiktok': return [
        ...(ch ? [['Your TikTok profile', 'https://www.tiktok.com/@' + enc(ch)]] : []),
        ['TikTok LIVE Producer', 'https://livecenter.tiktok.com/producer', 'Stream key, LIVE settings, ban and mute'],
        ['Euler Stream dashboard', KEY_PAGE.tiktok, 'Your free key and its limits'],
      ];
      case 'youtube': {
        const t = MCH.platforms.youtubeTarget(ch) || {};
        const page = t.video ? 'https://www.youtube.com/watch?v=' + enc(t.video) : t.channel ? 'https://www.youtube.com/channel/' + enc(t.channel) : t.handle ? 'https://www.youtube.com/' + enc(t.handle) : '';
        return [
          ...(page ? [['Your YouTube channel', page]] : []),
          ['YouTube Studio', 'https://studio.youtube.com/', 'Go live, stream settings and chat'],
          ['Google Cloud keys', KEY_PAGE.youtube, 'Make or copy your YouTube API key'],
          ['Turn on YouTube Data API', MCH.platforms.INFO.youtube.get, 'Needed once for the key to work'],
        ];
      }
      case 'facebook': return [
        ...(ch ? [['Your Facebook Page', 'https://www.facebook.com/' + enc(ch.replace(/\s+/g, ''))]] : []),
        ['Live Producer', 'https://www.facebook.com/live/producer', 'Go live and see your stream key'],
        ['Graph API Explorer', KEY_PAGE.facebook, 'Make a new Meta token'],
        ['Your Meta apps', 'https://developers.facebook.com/apps/', 'The free app the token comes from'],
      ];
      case 'instagram': return [
        ...(ch ? [['Your Instagram', 'https://www.instagram.com/' + enc(ch)]] : []),
        ['Instagram Live Producer', 'https://www.instagram.com/live/producer/', 'Stream key for going live from OBS'],
        ['Graph API Explorer', KEY_PAGE.instagram, 'Make a new Meta token'],
      ];
      case 'rumble': return [
        ...(ch ? [['Your Rumble channel', 'https://rumble.com/c/' + enc(ch)]] : []),
        ['Rumble Live Stream API', KEY_PAGE.rumble, 'Make or copy your link'],
      ];
      case 'kick': return [
        ...(ch ? [['Your Kick channel', 'https://kick.com/' + enc(ch.toLowerCase().replace(/_/g, '-'))]] : []),
        ['Kick dashboard', 'https://dashboard.kick.com/', 'Stream key and stream settings'],
      ];
    }
    return [];
  }
  async function signOut(c) {
    disconnect(c.id);
    await MCH.secrets.del(secretOf(c));
    if (c.on) await connect(c);
    renderPanel();
  }
  // Twitch ended the sign-in by itself.
  async function lost(a) {
    const c = find(a.id);
    if (!c) return;
    await MCH.secrets.del(secretOf(c));
    await connect(c);
    open(c.id);
    toast('Twitch signed ' + label(a) + ' out. Sign in again.');
  }
  async function remove(c, stay) {
    if (!await ask('Remove ' + (c.nick || c.channel || INFO[c.platform].name) + ' from this dock?' + (INFO[c.platform].kind === 'signin' ? '\nYou can sign in again later.' : ''), 'Remove')) return;
    disconnect(c.id);
    settings.accounts = settings.accounts.filter((x) => x.id !== c.id);
    save();
    if (INFO[c.platform].kind === 'signin') await MCH.secrets.del(secretOf(c));
    // A key is shared, so it goes when the last account using it goes.
    if (INFO[c.platform].kind === 'key' && !settings.accounts.some((x) => sameKey(x.platform, c.platform))) { await MCH.secrets.del(keyName(c.platform)); if (INFO[c.platform].keyAs === 'meta') await MCH.secrets.del('key.metaPages'); }
    renderTop();
    if (stay) return;
    closePanel();
    toast('Account removed');
  }

  /* ---------- from the installer ---------- */

  // Adds the accounts typed into the installer, once. Returns true when any were added.
  async function importSaved() {
    const got = MCH.auto && await MCH.auto.accounts();
    if (!got) return false;
    settings.acctAuto = got.id; // used up now, even if some were already here
    const have = (p, ch) => settings.accounts.some((c) => c.platform === p && c.channel.toLowerCase() === ch.toLowerCase());
    let n = 0;
    for (const t of got.twitch) {
      if (t.name && have('twitch', t.name)) continue;
      const c = MCH.look.oneAccount({ id: newId(), platform: 'twitch', channel: t.name });
      await MCH.secrets.set(secretOf(c), { clientId: t.clientId, access: t.access, refresh: t.refresh });
      settings.accounts.push(c); n++;
    }
    for (const p of ['tiktok', 'kick', 'youtube']) {
      const ch = got[p] && clean(p, got[p]);
      const key = got[p + 'Key'];
      if (key && INFO[p].kind === 'key') await MCH.secrets.set(keyName(p), key);
      if (!ch || have(p, ch)) continue;
      settings.accounts.push(MCH.look.oneAccount({ id: newId(), platform: p, channel: ch })); n++;
    }
    // Setup 0.19.0 and later: the rest of the accounts, in the order picked there.
    for (const a of got.list || []) {
      if (a.p === 'twitch') continue;
      const ch = clean(a.p, a.name);
      if (!ch || have(a.p, ch)) continue;
      settings.accounts.push(MCH.look.oneAccount({ id: newId(), platform: a.p, channel: ch })); n++;
    }
    for (const [k, v] of Object.entries(got.keys || {})) await MCH.secrets.set('key.' + k, v);
    if (got.list) {
      const at = (c) => { const i = got.list.findIndex((a) => a.p === c.platform && (a.p === 'twitch' ? a.name : clean(a.p, a.name) || '').toLowerCase() === c.channel.toLowerCase()); return i < 0 ? 999 : i; };
      settings.accounts.sort((a, b) => at(a) - at(b));
    }
    const look = got.look;
    if (look) {
      if (look.theme && MCH.themes && MCH.themes.BUILT[look.theme]) settings.theme = look.theme;
      if (['boxes', 'scoreboard', 'switcher', 'rows'].includes(look.layout)) settings.boxLayout = look.layout;
      if (typeof look.split === 'boolean') settings.split = look.split;
      applyLook();
    }
    save();
    if (n) toast(n === 1 ? 'Added the account from setup' : 'Added ' + n + ' accounts from setup');
    return n > 0;
  }

  /* ---------- for the helper ---------- */

  const hasKey = async (p) => !!await MCH.secrets.get(keyName(p));
  // Adds without opening a page. Returns { account } or { error }.
  async function quickAdd(platform, text, key) {
    const channel = clean(platform, text);
    if (!channel) return { error: INFO[platform].kind === 'link' ? 'I need a name, or a link that starts with https.' : 'That does not look like a ' + INFO[platform].name + ' account.' };
    if (settings.accounts.some((c) => c.platform === platform && c.channel.toLowerCase() === channel.toLowerCase())) return { error: 'This account is already added.' };
    if (key) await MCH.secrets.set(keyName(platform), key);
    const c = newAccount(platform, channel);
    save();
    await connect(c);
    renderTop();
    return { account: c };
  }
  function setOn(id, on) { const c = find(id); if (!c) return; c.on = on; save(); if (on) connect(c); else disconnect(id); renderTop(); }
  function reconnect(id) { const c = find(id); if (c && c.on) connect(c); }
  // Everything that is not plainly fine connects again now: dropped, refused, or not seen live.
  function reconnectDown() {
    if (settings.demo) return 0;
    let n = 0;
    for (const c of settings.accounts) {
      if (!c.on || MCH.platforms.INFO[c.platform].kind === 'link') continue;
      const a = accounts.find((x) => x.id === c.id);
      if (!a || a.status !== 'ok' || (c.platform !== 'twitch' && !a.noViewers && a.viewers == null)) { connect(c); n++; }
    }
    return n;
  }
  async function removeById(id) { const c = find(id); if (c) await remove(c, true); return !find(id); }

  /* ---------- in Settings ---------- */

  function list() {
    const rows = (settings.demo ? accounts.map((a) => a.cfg) : settings.accounts).map((c) => {
      const a = accounts.find((x) => x.id === c.id);
      return el('button', { type: 'button', class: 'acctRow', on: { click: () => open(c.id) } }, el('span', { class: 'dot ' + (a ? a.status : '') }), logo(c.platform),
        el('span', {}, c.nick || (a && a.name) || c.channel || INFO[c.platform].name, el('small', {}, a ? a.note : 'Turned off')));
    });
    return [...rows, el('div', { class: 'row left' }, button('Add account', () => add(), 'primary'), button('Connections', () => MCH.conn.open()))];
  }
  // Keeps the open page's status line current without rebuilding what is being typed.
  function changed(a) {
    const n = document.getElementById('acctNote');
    if (a.id !== openId || !n) return;
    n.textContent = INFO[a.platform].name + '. ' + a.note + '.';
    n.className = a.status === 'error' ? 'warn' : 'dim';
    if (a.platform === 'twitch' && a.user && cfgOf(a).channel !== a.name && find(a.id)) { find(a.id).channel = a.name; save(); }
  }

  MCH.accounts = { importSaved, add, open, setChat, list, changed, cancel, sync, connectAll, lost, hasKey, quickAdd, setOn, reconnect, reconnectDown, removeById };
  applyLook();
  boot();
})();
