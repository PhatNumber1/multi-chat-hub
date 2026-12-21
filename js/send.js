(function () {
  'use strict';
  // The text bar at the bottom. Pick which chats it goes to. Only Twitch can be sent to;
  // the other platforms are listed with the reason.
  const { el, settings } = MCH;
  const { accounts, ask, toast, label, boxes, logo, badges, openPanel } = MCH.app;
  const bar = document.getElementById('send');
  const SCOPE = 'user:write:chat', MAX = 500;
  const box = el('input', { type: 'text', maxLength: MAX, spellcheck: true, autocomplete: 'off', 'aria-label': 'Message' });
  const pick = el('button', { type: 'button', class: 'pickBtn', title: 'Choose which chats to send to', 'aria-haspopup': 'true' });
  const list = el('div', { class: 'pickList', hidden: true, role: 'group', 'aria-label': 'Send to' });
  const go = el('button', { type: 'submit', class: 'primary chatGo' }, 'Chat');
  const tool = (icon, text, run, cls) => el('button', { type: 'button', class: 'msgTool ' + (cls || ''), title: text, 'aria-label': text, on: { click: run } }, MCH.icon(icon));
  const who = el('button', { type: 'button', class: 'msgBadge', title: 'Your badges', 'aria-label': 'Your badges', 'aria-haspopup': 'true', on: { click: (e) => { e.stopPropagation(); showBadges(badgeBox.hidden); } } });
  const badgeBox = el('div', { class: 'pickList badgeList', hidden: true, role: 'group', 'aria-label': 'Your badges' });
  const loud = tool('popper', 'Send as an announcement', () => announce());
  const smile = tool('smile', 'Emotes', (e) => { e.stopPropagation(); showEmotes(emoteBox.hidden); });
  const msgBox = el('div', { class: 'msgBox' }, who, box, loud, smile);
  const emoteBox = el('div', { class: 'emoteBox', hidden: true, role: 'group', 'aria-label': 'Emotes' });
  const fix = el('button', { type: 'button', class: 'wide' });
  // Like Twitch's own: Bits on one side, channel points on the other. Twitch does not tell apps
  // your Bits balance, so it counts the Bits cheered to you today. Your own points never run out.
  const bitsN = el('b', {}, '0'), ptsName = () => settings.pointsName || 'Channel Points';
  const coins = el('button', { type: 'button', class: 'coinPill', on: { click: () => MCH.shop.open() } }, MCH.icon('bits'), bitsN, MCH.icon('pts'), el('b', {}, '∞'));
  function drawCoins() {
    const a = chosen()[0] || twitch()[0];
    const n = a && MCH.boxes ? MCH.boxes.value(a, 'bits') || 0 : 0;
    bitsN.textContent = n.toLocaleString();
    coins.title = n.toLocaleString() + ' Bits cheered to you today, ∞ ' + ptsName() + '. Click for your rewards and Power-ups';
    coins.setAttribute('aria-label', coins.title);
    coins.hidden = !twitch().length;
  }
  const pill = el('div', { class: 'msgPill' }, pick);
  const form = el('form', {}, msgBox, fix, el('div', { class: 'msgRow' }, pill, coins, el('span', { id: 'raidSlot' }), el('span', { class: 'msgGap' }),
    tool('shield', 'Moderator page', () => document.getElementById('mod').click(), 'extra'), tool('gear', 'Chat settings', () => openPanel('Show / hide'), 'extra'), el('span', { id: 'clipGroup', class: 'clipGroup', hidden: true },
      el('button', { type: 'button', id: 'clipBtn', class: 'msgTool clipBtn', 'aria-label': 'Clip' }, MCH.icon('clip'), el('span', {}, 'Clip')),
      el('button', { type: 'button', id: 'clipVert', class: 'msgTool clipBtn', 'aria-label': 'Vertical clip', hidden: true }, MCH.icon('phone'), el('span', {}, 'Vertical')),
      el('button', { type: 'button', id: 'clipSet', class: 'msgTool clipBtn', title: 'Clip settings: length, folder and what to clip', 'aria-label': 'Clip settings' }, MCH.icon('gear'))), go));
  const quote = el('div', { class: 'quote', hidden: true });
  let answering = null; // the message being replied to
  const sent = [];
  let busy = false, at = -1, drawn = '', fixFn = () => {};
  fix.addEventListener('click', () => fixFn());
  bar.append(list, badgeBox, quote, form, emoteBox);

  const twitch = () => accounts.filter((a) => a.platform === 'twitch' && (a.user || a.demo) && !a.stopped);
  const able = (a) => a.demo || (!!a.scopes && a.scopes.includes(SCOPE));
  const ready = () => twitch().filter(able);
  // The chosen chats that can be sent to now. Nothing chosen yet means the first one, never everyone.
  function chosen() {
    const ok = ready(), want = ok.filter((a) => settings.sendTo.includes(a.id));
    return want.length || settings.sendTo.some((id) => boxes().some((x) => x.id === id)) ? want : ok.slice(0, 1);
  }
  function why(a) {
    if (a.off) return 'Turned off';
    if (a.readOnly) return 'Read-only here';
    if (a.platform === 'twitch') return able(a) && !a.stopped && (a.user || a.demo) ? '' : a.user && a.scopes ? 'Sign out and in again to allow typing' : 'Not signed in';
    return 'Read-only here';
  }
  // Your own badges: the ones Twitch showed on your last message here, or the broadcaster badge.
  const mine = (a) => (a.myBadges && a.myBadges.length ? a.myBadges : [{ set: 'broadcaster', id: '1' }]);
  function showBadges(show) {
    badgeBox.hidden = !show;
    if (!show) return;
    list.hidden = emoteBox.hidden = true;
    const tw = twitch();
    badgeBox.replaceChildren(el('b', {}, 'Your badges'), ...tw.map((a) => {
      const set = mine(a), names = set.map((b) => { const p = a.badge && a.badge(b); return p ? p.title : { broadcaster: 'Broadcaster', moderator: 'Moderator', vip: 'VIP' }[b.set] || b.set; });
      const login = (a.user && a.user.login) || label(a).toLowerCase();
      return el('div', { class: 'badgeRow' }, el('div', { class: 'badgeHead' }, logo('twitch'), el('span', {}, label(a)), badges({ account: a, roles: [], badges: set })),
        el('small', {}, names.join(', ') + (a.myBadges ? '' : '. Say something in this chat and the rest of your badges show here too.')),
        el('button', { type: 'button', on: { click: () => window.open('https://www.twitch.tv/popout/' + encodeURIComponent(login) + '/chat', '_blank', 'noopener') } }, 'Change them on Twitch'));
    }), el('p', { class: 'dim' }, 'Twitch decides which badges show and does not let apps change them. In Twitch’s chat, click your badge next to the text box to pick them.'));
  }
  // Where to type in a chat this dock can only read.
  function typeIn(a) {
    const c = (a.cfg && a.cfg.channel) || '';
    if (a.platform === 'tiktok') return ['TikTok LIVE Producer', MCH.app.TT_PRODUCER || 'https://livecenter.tiktok.com/producer'];
    if (a.platform === 'kick') return ['Kick chat', 'https://kick.com/' + encodeURIComponent(c.toLowerCase().replace(/_/g, '-')) + '/chatroom'];
    if (a.platform === 'youtube') return ['YouTube chat', a.video ? 'https://www.youtube.com/live_chat?is_popout=1&v=' + encodeURIComponent(a.video) : 'https://studio.youtube.com/'];
    return null;
  }
  function drawList() {
    if (list.hidden) return;
    const on = chosen().map((a) => a.id);
    list.replaceChildren(el('b', {}, 'Send to'), ...boxes().filter((a) => !a.link).map((a) => {
      const no = why(a), t = no && !a.off && a.platform !== 'twitch' ? typeIn(a) : null;
      if (t) {
        return el('button', { type: 'button', class: 'pickOut', title: 'Apps cannot type into ' + (MCH.look.platforms[a.platform] || a.platform) + ' chat. This opens ' + t[0] + ', signed in as you', on: { click: () => { toggle(false); window.open(t[1], '_blank', 'noopener'); } } },
          logo(a.platform), el('span', {}, label(a), el('small', {}, 'Type in ' + t[0])), MCH.icon('popout'));
      }
      const c = el('input', { type: 'checkbox', checked: on.includes(a.id), disabled: !!no });
      c.addEventListener('change', () => {
        const next = on.filter((id) => id !== a.id).concat(c.checked ? [a.id] : []);
        if (!next.length) { toast('Keep at least one.'); drawList(); return; }
        settings.sendTo = next;
        MCH.saveSettings();
        drawn = '';
        draw();
        drawList();
      });
      return el('label', { class: 'check' + (no ? ' no' : ''), title: no }, c, logo(a.platform), el('span', {}, label(a), no ? el('small', {}, no) : ''));
    }));
  }
  function draw() {
    const all = boxes().filter((a) => !a.link), tw = twitch(), ok = ready(), to = chosen();
    if (answering && answering.account.stopped) { answering = null; toast('That account is not connected any more.'); }
    bar.hidden = (bar.dataset.off === '1' && !answering) || !all.length;
    const key = JSON.stringify([answering && answering.id, bar.hidden, all.map((a) => [a.id, label(a), why(a)]), to.map((a) => [a.id, !!a.badgeSets]), tw.map((a) => a.scopes === null)]);
    if (key === drawn) return;
    drawn = key;
    msgBox.hidden = go.hidden = !ok.length;
    fix.hidden = !!ok.length;
    if (!ok.length) list.hidden = emoteBox.hidden = true;
    quote.hidden = !answering;
    pick.hidden = !!answering || !ok.length; // a reply goes only to the chat the message came from
    if (answering) quote.replaceChildren(MCH.icon('reply'), el('span', {}, el('b', {}, 'Replying to ' + answering.name + ' in ' + label(answering.account) + ': '), answering.parts.map((p) => p.text).join('')), el('button', { type: 'button', 'aria-label': 'Cancel reply', title: 'Cancel reply', on: { click: () => reply(null) } }, '✕'));
    const names = to.map(label);
    pick.replaceChildren(...(to.length === 1 ? [logo(to[0].platform), el('span', {}, names[0])] : [MCH.icon('chat'), el('span', {}, to.length ? to.length + ' chats' : 'Pick')]), MCH.icon(list.hidden ? 'up' : 'down'));
    pick.setAttribute('aria-expanded', String(!list.hidden));
    pick.title = 'Sends to ' + (names.join(', ') || 'nobody') + '. Click to change';
    box.placeholder = answering ? 'Reply to ' + answering.name : to.length ? 'Send a message' : 'Pick a chat first';
    const as = answering ? answering.account : to[0];
    who.replaceChildren(as ? badges({ account: as, roles: [], badges: mine(as) }) : '');
    who.hidden = !as;
    loud.hidden = !!answering || !to.some((a) => typeof a.announce === 'function');
    if (!ok.length) {
      const a = tw[0], c = a || settings.accounts.find((x) => x.platform === 'twitch');
      fix.textContent = !c ? 'Add Twitch to type here. Your other chats are read-only' : a && a.scopes === null ? 'Checking what Twitch allows…' : a ? 'To type here, sign out of Twitch and in again' : 'Sign in to Twitch to type here';
      fixFn = () => (c ? MCH.accounts.open(c.id) : MCH.accounts.add('twitch'));
    }
    drawList();
    MCH.app.status();
  }
  function reply(m) {
    if (m && !able(m.account)) { toast(why(m.account) + ', so you cannot reply yet.'); return; }
    if (m && (m.account.stopped || !twitch().includes(m.account))) { toast('That account is not connected.'); return; }
    answering = m;
    if (m) list.hidden = true;
    drawn = '';
    draw();
    box.focus();
  }
  function toggle(show) { if (show) emoteBox.hidden = badgeBox.hidden = true; list.hidden = !show; drawn = ''; draw(); drawList(); }
  pick.addEventListener('click', (e) => { e.stopPropagation(); toggle(list.hidden); });
  document.addEventListener('click', (e) => { if (!list.hidden && !list.contains(e.target) && e.target.isConnected) toggle(false); });
  bar.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !list.hidden) { e.stopPropagation(); toggle(false); pick.focus(); } else if (e.key === 'Escape' && !emoteBox.hidden) { e.stopPropagation(); showEmotes(false); box.focus(); } });
  document.addEventListener('click', (e) => { if (!emoteBox.hidden && !emoteBox.contains(e.target) && e.target.isConnected) showEmotes(false); if (!badgeBox.hidden && !badgeBox.contains(e.target) && e.target.isConnected) showBadges(false); });

  /* ---------- emotes ---------- */

  const EMOJI = '😀 😂 🤣 😊 😍 😎 😭 😡 😱 🤔 🙄 😴 👍 👎 👏 🙏 💪 🔥 💯 ❤️ 💜 🎉 🎮 👀'.split(' ');
  const cache = new Map(); // account -> its emotes, kept 10 minutes
  let find = '', ask0 = 0;
  function put(text) {
    const s = box.selectionStart == null ? box.value.length : box.selectionStart, e = box.selectionEnd == null ? s : box.selectionEnd;
    const before = box.value.slice(0, s), after = box.value.slice(e);
    const add = (before && !/\s$/.test(before) ? ' ' : '') + text + (/^\s/.test(after) ? '' : ' ');
    if (before.length + add.length + after.length > MAX) { toast('That message is full.'); return; }
    box.value = before + add + after;
    box.setSelectionRange(before.length + add.length, before.length + add.length);
  }
  async function showEmotes(show) {
    emoteBox.hidden = !show;
    smile.setAttribute('aria-expanded', String(!!show));
    if (!show) { find = ''; return; }
    toggle(false);
    const a = answering ? answering.account : chosen()[0], mine = ++ask0;
    if (!a) { emoteBox.hidden = true; return; }
    let got = cache.get(a), bad = '';
    if (!got || Date.now() - got.at > 600000) {
      drawEmotes(null, 'Reading your emotes…');
      try { got = { at: Date.now(), groups: await a.emotes() }; cache.set(a, got); } catch (e) { bad = 'Not read: ' + e.message; }
      if (mine !== ask0 || emoteBox.hidden) return;
    }
    const more = !a.demo && a.scopes && !a.scopes.includes('user:read:emotes') ? 'Sign out of Twitch and in again to see emotes from other channels.' : '';
    drawEmotes(got ? got.groups : [], bad || more);
    const i = emoteBox.querySelector('input');
    if (i) i.focus();
  }
  function drawEmotes(groups, note) {
    const i = el('input', { type: 'search', placeholder: 'Find an emote', 'aria-label': 'Find an emote', value: find }), body = el('div', { class: 'emoteBody' });
    const fill = () => {
      const q = find.trim().toLowerCase(), kids = [];
      for (const [name, l] of groups || []) {
        const hit = l.filter((e) => e.name.toLowerCase().includes(q));
        if (hit.length) kids.push(el('h4', {}, name), el('div', { class: 'emoteGrid' }, ...hit.slice(0, 400).map((e) => el('button', { type: 'button', title: e.name, 'aria-label': e.name, on: { click: () => put(e.name) } }, el('img', { alt: e.name, loading: 'lazy', src: 'https://static-cdn.jtvnw.net/emoticons/v2/' + encodeURIComponent(e.id) + '/static/dark/1.0' })))));
      }
      if (groups && !q) kids.push(el('h4', {}, 'Emoji'), el('div', { class: 'emoteGrid' }, ...EMOJI.map((x) => el('button', { type: 'button', 'aria-label': 'Emoji ' + x, on: { click: () => put(x) } }, x))));
      if (groups && !kids.length) kids.push(el('p', { class: 'dim' }, 'No emote with that name.'));
      if (note) kids.push(el('p', { class: 'dim' }, note));
      body.replaceChildren(...kids);
    };
    i.addEventListener('input', () => { find = i.value; fill(); });
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const f = body.querySelector('.emoteGrid button'); if (f && find.trim()) f.click(); } });
    emoteBox.replaceChildren(i, body);
    fill();
  }
  async function announce() {
    const text = box.value.trim();
    if (!text) { toast('Type your announcement first.'); box.focus(); return; }
    const to = chosen().filter((a) => typeof a.announce === 'function');
    if (!to.length || busy || !await ask('Send this as an announcement in ' + to.map(label).join(', ') + '?\n' + text, 'Announce')) return;
    const bad = [];
    for (const a of to) { try { await a.announce(text, 'primary'); } catch (e) { bad.push((to.length > 1 ? label(a) + ': ' : '') + e.message); } }
    if (bad.length < to.length && box.value.trim() === text) box.value = '';
    toast(bad.length ? 'Not sent. ' + bad.join(' ') : 'Announced');
    box.focus();
  }

  async function send() {
    const text = box.value.trim();
    if (!text || busy) return;
    if (/^\/(?!me\s)[a-z]/i.test(text)) { toast('Commands like that do not work here. Click a name, or use the Moderator page.'); return; }
    const to = answering ? [answering.account] : chosen(), at0 = answering;
    if (!to.length) { toast('Pick a chat that is signed in.'); toggle(true); return; }
    busy = true;
    go.disabled = true;
    const bad = [];
    for (const a of to) {
      try { if (at0) { a.lastSaid = { name: at0.name, text: at0.parts.map((p) => p.text).join('') }; await a.say(text, at0.id); } else await a.say(text); } catch (e) { bad.push((to.length > 1 ? label(a) + ': ' : '') + e.message); }
    }
    busy = false;
    go.disabled = false;
    if (bad.length < to.length) { // sent somewhere, so it is not sent again by mistake
      if (box.value.trim() === text) box.value = '';
      if (sent[0] !== text) { sent.unshift(text); sent.length = Math.min(sent.length, 20); }
    }
    at = -1;
    if (at0 && !bad.length && answering === at0) reply(null);
    if (bad.length) toast('Not sent. ' + bad.join(' '));
    box.focus();
  }
  form.addEventListener('submit', (e) => { e.preventDefault(); send(); });
  // Up and down bring back what you sent before.
  box.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'ArrowUp' && (at >= 0 || !box.value) && at + 1 < sent.length) { e.preventDefault(); box.value = sent[++at]; } else if (e.key === 'ArrowDown' && at >= 0) { e.preventDefault(); box.value = --at >= 0 ? sent[at] : ''; } else if (e.key === 'Escape' && list.hidden) { if (answering) reply(null); else { box.value = ''; at = -1; } }
  });
  // For a button of yours: sends one message to the chats the text bar sends to. Says where it went.
  async function say(text) {
    const to = chosen(), bad = [];
    if (!to.length) throw new Error('sign in to Twitch to send messages');
    for (const a of to) { try { await a.say(text.slice(0, 500)); } catch (e) { bad.push(label(a) + ': ' + e.message); } }
    if (bad.length) throw new Error('not sent. ' + bad.join(' '));
    return 'Sent to ' + to.map(label).join(', ') + '.';
  }
  MCH.send = { draw, reply, say, focus: () => box.focus(), mention: (n) => { box.value = (box.value.trim() ? box.value.trimEnd() + ' ' : '') + '@' + n + ' '; box.focus(); } };
  MCH.app.applyLook();
  setInterval(() => { draw(); drawCoins(); }, 1000);
  drawCoins();
  draw();
})();
