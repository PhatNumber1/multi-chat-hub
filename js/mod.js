(function () {
  'use strict';
  const { el, settings } = MCH;
  const { accounts, ask, toast, form, act, openPanel, renderPanel, section, label } = MCH.app;
  const page = document.getElementById('modPage'), btn = document.getElementById('mod');
  let current = null, chat = null, shield = null, timer = null, load = 0, problem = '';

  const twitch = () => accounts.filter((a) => a.platform === 'twitch' && (a.user || a.demo) && !a.stopped);
  const base = (a) => 'https://dashboard.twitch.tv/u/' + encodeURIComponent(a.user ? a.user.login : a.name.toLowerCase());
  const go = (url) => window.open(url, '_blank', 'noopener');
  const manager = (a) => go(base(a) + '/stream-manager');

  async function refresh() {
    const a = current, id = ++load;
    if (!a || page.hidden) return;
    const [c, s] = await Promise.allSettled([a.can('moderator:manage:chat_settings') ? a.chatSettings() : null, a.can('moderator:manage:shield_mode') ? a.shield() : null]);
    if (id !== load || a !== current) return;
    if (c.status === 'fulfilled') chat = c.value;
    if (s.status === 'fulfilled') shield = s.value;
    problem = c.status === 'rejected' ? 'Could not read chat settings: ' + c.reason.message : '';
    draw();
  }
  // Runs a Twitch call, says how it went, then shows Twitch's real state.
  async function run(fn, done) { const ok = await act(fn, done); refresh(); return ok; }
  const mode = (a, text, patch) => run(() => a.setChatSettings(patch), text);
  async function read(fn) { try { return await fn(); } catch (e) { toast('Could not read from Twitch: ' + e.message); return undefined; } }
  async function findUser(a, login) {
    const u = await a.findUser(login.trim().replace(/^@/, '').toLowerCase());
    if (!u) throw new Error('no Twitch account called ' + login.trim());
    return u;
  }
  const text = (key, label, max, value) => ({ key, label, type: 'text', value: value || '', max });
  const select = (key, label, options, value) => ({ key, label, type: 'select', options, value: value || options[0][0] });
  // Asks for a username (and maybe more), finds that person, then acts on them.
  async function person(a, title, okLabel, fn, done, extra) {
    const v = await form(title, [text('who', 'Username', 25), ...(extra || [])], okLabel);
    if (!v || !v.who.trim()) return;
    let u;
    try { u = await findUser(a, v.who); } catch (e) { toast('Not done: ' + e.message); return; }
    if (okLabel === 'Ban' && settings.confirmBans && !await ask('Ban ' + u.display_name + ' from ' + a.name + '?', 'Ban')) return;
    await run(() => fn(u, v), u.display_name + ' ' + done);
  }
  // Pick one from a list, shown as a drop-down.
  async function pick(title, label, list, okLabel, none) {
    if (!list) return null;
    if (!list.length) { toast(none); return null; }
    const v = await form(title, [select('id', label, list.map((x) => [x.id, x.label]))], okLabel);
    return v ? list.find((x) => x.id === v.id) : null;
  }
  const toggle = (key, name) => (a, c) => mode(a, name + ' is ' + (c[key] ? 'off' : 'on'), { [key]: !c[key] });

  async function poll(a) {
    const list = await read(() => a.polls());
    if (!list) return;
    const on = list.find((p) => p.status === 'ACTIVE');
    if (on) {
      const counts = on.choices.map((c) => c.title + ': ' + (c.votes || 0)).join('\n');
      if (await ask(on.title + '\n' + counts + '\n\nEnd this poll now? Viewers will see the result.', 'End poll')) await run(() => a.endPoll(on.id), 'Poll ended');
      return;
    }
    const v = await form('Start a poll', [text('t', 'Question', 60), ...[1, 2, 3, 4, 5].map((n) => text('c' + n, 'Answer ' + n + (n > 2 ? ' (optional)' : ''), 25)),
      select('d', 'Runs for', [['60', '1 minute'], ['120', '2 minutes'], ['180', '3 minutes'], ['300', '5 minutes'], ['600', '10 minutes'], ['1800', '30 minutes']], '120')], 'Start poll');
    if (!v) return;
    const choices = [1, 2, 3, 4, 5].map((n) => v['c' + n].trim()).filter(Boolean);
    if (!v.t.trim() || choices.length < 2) { toast('A poll needs a question and at least 2 answers.'); return; }
    await run(() => a.startPoll(v.t.trim(), choices, Number(v.d)), 'Poll started');
  }
  async function predict(a) {
    const list = await read(() => a.predictions());
    if (!list) return;
    const on = list.find((p) => p.status === 'ACTIVE' || p.status === 'LOCKED');
    if (on) {
      const opts = [...(on.status === 'ACTIVE' ? [['LOCKED', 'Lock it (no more guesses)']] : []), ...on.outcomes.map((o) => ['win:' + o.id, 'Winner: ' + o.title]), ['CANCELED', 'Cancel and refund everyone']];
      const v = await form(on.title, [select('what', 'What should happen?', opts)], 'Next');
      if (!v) return;
      const win = v.what.startsWith('win:') ? v.what.slice(4) : null, name = opts.find((o) => o[0] === v.what)[1];
      if (!await ask(name + '? ' + (v.what === 'LOCKED' ? '' : 'This cannot be undone.'), 'Confirm')) return;
      await run(() => a.endPrediction(on.id, win ? 'RESOLVED' : v.what, win), 'Prediction updated');
      return;
    }
    const n = [1, 2, 3, 4, 5];
    const v = await form('Start a prediction', [text('t', 'Question', 45), ...n.map((i) => text('o' + i, 'Outcome ' + i + (i > 2 ? ' (optional)' : ''), 25)),
      select('d', 'Guessing is open for', [['60', '1 minute'], ['120', '2 minutes'], ['300', '5 minutes'], ['600', '10 minutes'], ['1800', '30 minutes']], '120')], 'Start prediction');
    if (!v) return;
    const outs = n.map((i) => v['o' + i].trim()).filter(Boolean);
    if (!v.t.trim() || outs.length < 2) { toast('A prediction needs a question and at least 2 outcomes.'); return; }
    await run(() => a.startPrediction(v.t.trim(), outs, Number(v.d)), 'Prediction started');
  }
  async function goals(a) {
    const g = await read(() => a.goals());
    if (!g) return;
    const names = { follower: 'Followers', subscription: 'Sub points', subscription_count: 'Subs', new_subscription: 'New sub points', new_subscription_count: 'New subs', new_bit: 'Bits', new_cheerer: 'Cheerers' };
    const body = g.length ? g.map((x) => (names[x.type] || x.type) + (x.description ? ' (' + x.description + ')' : '') + ': ' + x.current_amount.toLocaleString() + ' of ' + x.target_amount.toLocaleString()).join('\n') : 'No goals are running.';
    if (await ask(body + '\n\nTwitch only lets goals be changed on its own page.', 'Open Twitch')) manager(a);
  }
  async function unbanRequests(a) {
    const list = await read(() => a.unbanRequests());
    const r = await pick('Unban requests', 'Choose one to answer', list && list.map((x) => ({ id: x.id, label: x.user_name, x })), 'Open', 'No unban requests are waiting.');
    if (!r) return;
    const v = await form(r.x.user_name + ' wrote: ' + (r.x.text || '(nothing)'), [select('s', 'Answer', [['approved', 'Approve: let them back in'], ['denied', 'Deny: keep them banned']]), text('t', 'Reply (optional)', 500)], 'Send answer');
    if (v) await run(() => a.resolveUnban(r.id, v.s, v.t.trim()), 'Request ' + v.s);
  }
  async function blockedTerms(a) {
    const list = await read(() => a.blockedTerms());
    if (!list) return;
    const v = await form('Blocked words', [text('add', 'Block a new word or phrase', 500), select('del', 'Or unblock one', [['', '(none)'], ...list.map((t) => [t.id, t.text])])], 'Save');
    if (!v || (!v.add.trim() && !v.del)) return;
    await run(async () => { if (v.add.trim()) await a.blockTerm(v.add.trim()); if (v.del) await a.unblockTerm(v.del); }, 'Blocked words updated');
  }
  async function automod(a) {
    const s = await read(() => a.automod());
    if (!s) return;
    const now = s.overall_level == null ? 'custom' : String(s.overall_level);
    const v = await form('AutoMod level (now: ' + now + ')', [select('l', 'New level', [['0', '0: off'], ['1', '1: a little'], ['2', '2: some'], ['3', '3: more'], ['4', '4: strictest']], now)], 'Next');
    if (v && v.l !== now && await ask('Set AutoMod to level ' + v.l + '? This replaces any custom levels you set for each category.', 'Set level')) await run(() => a.setAutomod(Number(v.l)), 'AutoMod set to level ' + v.l);
  }
  async function followers(a, c) {
    if (c.follower_mode) { mode(a, 'Follower-only chat is off', { follower_mode: false }); return; }
    const v = await form('Follower-only chat', [select('m', 'Must have followed for', [['0', 'Any time'], ['10', '10 minutes'], ['60', '1 hour'], ['1440', '1 day'], ['10080', '1 week'], ['43200', '30 days']])], 'Turn on');
    if (v) mode(a, 'Follower-only chat is on', { follower_mode: true, follower_mode_duration: Number(v.m) });
  }
  async function slow(a, c) {
    if (c.slow_mode) { mode(a, 'Slow mode is off', { slow_mode: false }); return; }
    const v = await form('Slow mode', [select('s', 'One message every', [['3', '3 seconds'], ['5', '5 seconds'], ['10', '10 seconds'], ['30', '30 seconds'], ['60', '1 minute'], ['120', '2 minutes']], '30')], 'Turn on');
    if (v) mode(a, 'Slow mode is on', { slow_mode: true, slow_mode_wait_time: Number(v.s) });
  }
  async function delay(a, c) {
    if (c.non_moderator_chat_delay) { mode(a, 'Chat delay is off', { non_moderator_chat_delay: false }); return; }
    const v = await form('Chat delay', [select('s', 'Hold messages from viewers for', [['2', '2 seconds'], ['4', '4 seconds'], ['6', '6 seconds']])], 'Turn on');
    if (v) mode(a, 'Chat delay is on', { non_moderator_chat_delay: true, non_moderator_chat_delay_duration: Number(v.s) });
  }
  async function shieldMode(a) {
    const on = !shield;
    if (on && !await ask('Turn on Shield Mode for ' + a.name + '? It applies the strict rules you set up on Twitch.', 'Turn on')) return;
    await run(() => a.setShield(on), 'Shield Mode is ' + (on ? 'on' : 'off'));
  }
  async function announce(a) {
    const v = await form('Send an announcement to ' + a.name + '’s chat', [text('m', 'Message', 500), select('c', 'Color', [['primary', 'Channel color'], ['blue', 'Blue'], ['green', 'Green'], ['orange', 'Orange'], ['purple', 'Purple']])], 'Send');
    if (v && v.m.trim()) await run(() => a.announce(v.m.trim(), v.c), 'Announcement sent');
  }
  async function raid(a) {
    const v = await form('Raid a channel', [text('who', 'Channel name', 25)], 'Next');
    if (!v || !v.who.trim()) return;
    let u;
    try { u = await findUser(a, v.who); } catch (e) { toast('Not done: ' + e.message); return; }
    if (await ask('Send ' + a.name + '’s viewers to ' + u.display_name + '? Twitch starts a countdown you can cancel.', 'Raid')) await run(() => a.raid(u.id), 'Raid on ' + u.display_name + ' starting');
  }
  async function clip(a) {
    await run(async () => { const c = await a.clip(); if (c && /^https:\/\/([a-z]+\.)*twitch\.tv\//.test(c.edit_url || '')) go(c.edit_url); }, 'Clip made');
  }
  async function addLink() {
    const v = await form('Add a shortcut', [text('n', 'Name', 40), text('u', 'Web address', 0, 'https://')], 'Add');
    if (!v) return;
    let u;
    try { u = new URL(v.u.trim()); } catch { u = null; }
    if (!v.n.trim() || !u || u.protocol !== 'https:' || u.username) { toast('Give it a name and an address starting with https://'); return; }
    if (settings.modLinks.length >= 20) { toast('You have 20 shortcuts. Remove one first.'); return; }
    settings.modLinks.push({ name: v.n.trim(), url: u.href });
    MCH.saveSettings();
    draw();
  }
  async function dropLink(l) {
    if (!await ask('Remove the shortcut ' + l.name + '?', 'Remove')) return;
    settings.modLinks = settings.modLinks.filter((x) => x !== l);
    MCH.saveSettings();
    draw();
  }
  const opens = (name) => ({ name, run: manager, note: () => 'Opens Twitch' });
  async function adBreak(a, n) {
    const t = n % 60 ? (n >= 60 ? Math.floor(n / 60) + 'm ' : '') + (n % 60) + 's' : n / 60 + 'm';
    if (await ask('Run a ' + t + ' ad break on ' + a.name + ' now? Your viewers will see it.', 'Run ad')) await run(() => a.commercial(n), t + ' ad break started');
  }
  // What each quick action does, shown when choosing them, like Twitch's own list.
  const DESC = { info: 'Update the title, category, tags and more', clip: 'Save that shareworthy moment', marker: 'Mark a moment to find it later', ad: 'Pick a length, then run ads',
    ad30: 'Run up to 30 seconds of ads', ad60: 'Run up to 60 seconds of ads', ad90: 'Run up to 90 seconds of ads', ad120: 'Run up to 120 seconds of ads', ad150: 'Run up to 150 seconds of ads', ad180: 'Run up to 180 seconds of ads',
    snooze: 'Push your next ad back 5 minutes', sponsor: 'Your sponsored campaigns', discount: 'Start a subscription discount', raid: 'Send your viewers to another channel', stopraids: 'Turn off incoming raids for an hour',
    queue: 'Channel Points requests waiting for you', unraid: 'Stop a raid during its countdown', poll: 'Ask your viewers a question', predict: 'Viewers guess how something turns out', shout: 'Point your viewers at another channel',
    announce: 'A highlighted message in chat', goals: 'Your follower and sub goals', together: 'Bring guests onto your stream', shared: 'Share chat with other channels', rewards: 'Your Channel Points rewards', hype: 'See your Hype Train', charity: 'Your charity campaign',
    follow: 'Only followers can chat', subs: 'Only subs and mods can chat', emote: 'No words, just emotes', slow: 'Limit how often people can send', unique: 'No copy-paste spam', delay: 'Hold messages a moment before they show', clear: 'Clear chat history in one click', verify: 'Only verified accounts can chat',
    shield: 'Defend your channel in one click', automod: 'How strict AutoMod is', terms: 'Words nobody can say', unbans: 'People asking to be unbanned', ban: 'Ban someone by name', timeout: 'Time someone out by name', unban: 'Let someone chat again',
    warn: 'Warn someone before banning', watch: 'Watch or restrict someone', mod: 'Make someone a moderator', unmod: 'Take moderator away', vip: 'Make someone a VIP', unvip: 'Take VIP away', manager: 'Twitch Stream Manager', channel: 'Your Twitch channel', popout: 'Twitch chat in its own window', addLink: 'Add any page as a shortcut' };
  const COLOR = { Stream: '#7b4fe0', Community: '#b31a8f', Chat: '#2266e0', Monetize: '#0f8a5f', Safety: '#d6332d', People: '#14818f', Shortcuts: '#5b5e6b' };
  const ICON = { info: 'pencil', clip: 'record', marker: 'pin', ad: 'bag', ad30: 'bag', ad60: 'bag', ad90: 'bag', ad120: 'bag', ad150: 'bag', ad180: 'bag', snooze: 'clock', sponsor: 'star', discount: 'gift', raid: 'people', stopraids: 'shield', queue: 'pts', unraid: 'close', poll: 'chart', predict: 'line',
    shout: 'mega', announce: 'popper', goals: 'star', together: 'personPlus', shared: 'chat', rewards: 'pts', hype: 'line', charity: 'heart', follow: 'heart', subs: 'star', emote: 'smile', slow: 'clock', unique: 'chat', delay: 'clock', clear: 'trash', verify: 'ok', shield: 'shield', automod: 'gear', terms: 'bang',
    unbans: 'person', ban: 'bad', timeout: 'clock', unban: 'ok', warn: 'bad', watch: 'eye', mod: 'shield', unmod: 'person', vip: 'gem', unvip: 'person', manager: 'link', channel: 'link', popout: 'popout', addLink: 'plus' };
  let editing = false, kind = '', find = '';
  const CHAT = 'moderator:manage:chat_settings', BANS = 'moderator:manage:banned_users';

  // Every action. scope: the permission it needs. live: the channel must be live.
  // on: for switches, whether it is on. off: why it can never work from here.
  const GROUPS = [
    ['Stream', 'stream', {
      info: { name: 'Edit stream info', scope: 'channel:manage:broadcast', run: (a) => MCH.stream.open(a.id) },
      clip: { name: 'Make a clip', scope: 'clips:edit', live: true, run: clip },
      marker: { name: 'Add a marker', scope: 'channel:manage:broadcast', live: true, run: async (a) => { const v = await form('Add a stream marker', [text('d', 'Note (optional)', 140)], 'Add'); if (v) await run(() => a.marker(v.d.trim()), 'Marker added'); } },
    }],
    ['Community', 'heart', {
      raid: { name: 'Raid a channel', scope: 'channel:manage:raids', run: raid },
      stopraids: opens('Stop raids for 1 hour'),
      queue: { name: 'Reward requests', note: () => 'Opens Twitch', run: (a) => go('https://www.twitch.tv/popout/' + encodeURIComponent(a.user ? a.user.login : a.name.toLowerCase()) + '/reward-queue') },
      unraid: { name: 'Cancel raid', scope: 'channel:manage:raids', run: (a) => run(() => a.cancelRaid(), 'Raid cancelled') },
      poll: { name: 'Poll', scope: 'channel:manage:polls', run: poll },
      predict: { name: 'Prediction', scope: 'channel:manage:predictions', run: predict },
      shout: { name: 'Shoutout', scope: 'moderator:manage:shoutouts', live: true, run: (a) => person(a, 'Give a shoutout', 'Shout out', (u) => a.shoutout(u.id), 'got a shoutout') },
      announce: { name: 'Announcement', scope: 'moderator:manage:announcements', run: announce },
      goals: { name: 'Goals', scope: 'channel:read:goals', run: goals },
      together: opens('Stream Together'),
      shared: { name: 'Start shared chat', off: 'Twitch does not let apps start this', run: () => {} },
      rewards: opens('Channel Points'),
      hype: opens('Hype Train'),
      charity: opens('Charity'),
    }],
    ['Chat', 'chat', {
      follow: { name: 'Follower-only chat', scope: CHAT, on: (c) => c.follower_mode, note: (c) => (c.follower_mode && c.follower_mode_duration ? c.follower_mode_duration + ' min' : ''), run: followers },
      subs: { name: 'Subscriber-only chat', scope: CHAT, on: (c) => c.subscriber_mode, run: toggle('subscriber_mode', 'Subscriber-only chat') },
      emote: { name: 'Emote-only chat', scope: CHAT, on: (c) => c.emote_mode, run: toggle('emote_mode', 'Emote-only chat') },
      slow: { name: 'Slow mode', scope: CHAT, on: (c) => c.slow_mode, note: (c) => (c.slow_mode ? c.slow_mode_wait_time + ' s' : ''), run: slow },
      unique: { name: 'Unique messages only', scope: CHAT, on: (c) => c.unique_chat_mode, run: toggle('unique_chat_mode', 'Unique messages only') },
      delay: { name: 'Chat delay', scope: CHAT, on: (c) => c.non_moderator_chat_delay, note: (c) => (c.non_moderator_chat_delay ? c.non_moderator_chat_delay_duration + ' s' : ''), run: delay },
      clear: { name: 'Clear chat', red: true, scope: 'moderator:manage:chat_messages', run: async (a) => { if (await ask('Clear all of ' + a.name + '’s chat? This cannot be undone.', 'Clear chat')) await run(() => a.clearChat(), 'Chat cleared'); } },
    }],
    ['Monetize', 'bag', {
      ad: { name: 'Run an ad', scope: 'channel:edit:commercial', live: true, run: async (a) => { const v = await form('Run an ad on ' + a.name, [select('s', 'Length', [['30', '30 seconds'], ['60', '1 minute'], ['90', '1.5 minutes'], ['120', '2 minutes'], ['150', '2.5 minutes'], ['180', '3 minutes']], String(MCH.settings.adLength))], 'Run ad'); if (v) { MCH.settings.adLength = Number(v.s); MCH.saveSettings(); await run(() => a.commercial(Number(v.s)), 'Ad starting'); } } },
      ad30: { name: 'Run 30s ad break', scope: 'channel:edit:commercial', live: true, run: (a) => adBreak(a, 30) },
      ad60: { name: 'Run 1m ad break', scope: 'channel:edit:commercial', live: true, run: (a) => adBreak(a, 60) },
      ad90: { name: 'Run 1m 30s ad break', scope: 'channel:edit:commercial', live: true, run: (a) => adBreak(a, 90) },
      ad120: { name: 'Run 2m ad break', scope: 'channel:edit:commercial', live: true, run: (a) => adBreak(a, 120) },
      ad150: { name: 'Run 2m 30s ad break', scope: 'channel:edit:commercial', live: true, run: (a) => adBreak(a, 150) },
      ad180: { name: 'Run 3m ad break', scope: 'channel:edit:commercial', live: true, run: (a) => adBreak(a, 180) },
      snooze: { name: 'Snooze next ad', scope: 'channel:manage:ads', live: true, run: (a) => run(() => a.snoozeAd(), 'Next ad pushed back 5 minutes') },
      sponsor: opens('Sponsorship tools'),
      discount: opens('Start a discount'),
    }],
    ['Safety', 'shield', {
      shield: { name: 'Shield Mode', scope: 'moderator:manage:shield_mode', shield: true, on: () => shield, run: shieldMode },
      automod: { name: 'AutoMod level', scope: 'moderator:manage:automod_settings', run: automod },
      terms: { name: 'Blocked words', scope: 'moderator:manage:blocked_terms', run: blockedTerms },
      unbans: { name: 'Unban requests', scope: 'moderator:manage:unban_requests', run: unbanRequests },
      verify: opens('Verified-only chat'),
    }],
    ['People', 'person', {
      ban: { name: 'Ban someone', scope: BANS, run: (a) => person(a, 'Ban someone from ' + a.name, 'Ban', (u) => a.ban(u.id, 0), 'banned') },
      timeout: { name: 'Time someone out', scope: BANS, run: (a) => person(a, 'Time someone out', 'Time out', (u, v) => a.ban(u.id, Number(v.s)), 'timed out', [select('s', 'For', [['60', '1 minute'], ['600', '10 minutes'], ['3600', '1 hour'], ['86400', '1 day'], ['604800', '1 week'], ['1209600', '2 weeks']], '600')]) },
      unban: { name: 'Unban someone', scope: BANS, run: (a) => person(a, 'Unban or end a timeout', 'Unban', (u) => a.unban(u.id), 'can chat again') },
      warn: { name: 'Warn someone', scope: 'moderator:manage:warnings', run: (a) => person(a, 'Warn someone', 'Warn', (u, v) => { if (!v.r.trim()) throw new Error('a warning needs a reason'); return a.warn(u.id, v.r.trim()); }, 'warned', [text('r', 'Reason (they must accept it to chat)', 500)]) },
      watch: { name: 'Suspicious user', scope: 'moderator:manage:suspicious_users', run: (a) => person(a, 'Suspicious user', 'Save', (u, v) => a.suspicious(u.id, v.s), 'updated', [select('s', 'Set to', [['ACTIVE_MONITORING', 'Monitor their messages'], ['RESTRICTED', 'Restrict: hide from viewers'], ['', 'Not suspicious']])]) },
      mod: { name: 'Add a moderator', scope: 'channel:manage:moderators', run: (a) => person(a, 'Add a moderator', 'Add', (u) => a.addMod(u.id), 'is now a moderator') },
      unmod: { name: 'Remove a moderator', scope: 'channel:manage:moderators', run: (a) => person(a, 'Remove a moderator', 'Remove', (u) => a.removeMod(u.id), 'is no longer a moderator') },
      vip: { name: 'Add a VIP', scope: 'channel:manage:vips', run: (a) => person(a, 'Add a VIP', 'Add', (u) => a.addVip(u.id), 'is now a VIP') },
      unvip: { name: 'Remove a VIP', scope: 'channel:manage:vips', run: (a) => person(a, 'Remove a VIP', 'Remove', (u) => a.removeVip(u.id), 'is no longer a VIP') },
    }],
    ['Shortcuts', 'link', {
      manager: opens('Stream Manager'),
      channel: { name: 'My channel page', note: () => 'Opens Twitch', run: (a) => go('https://www.twitch.tv/' + encodeURIComponent(a.user ? a.user.login : a.name.toLowerCase())) },
      popout: { name: 'Pop-out chat', note: () => 'Opens Twitch', run: (a) => go('https://www.twitch.tv/popout/' + encodeURIComponent(a.user ? a.user.login : a.name.toLowerCase()) + '/chat') },
      addLink: { name: '+ Add a shortcut', add: true, run: addLink },
    }],
  ];

  function whyNot(t, a) {
    if (t.off) return t.off;
    if (t.scope && !a.can(t.scope)) return 'Sign in to Twitch again to allow this';
    if (t.live && a.viewers == null) return 'Only works while this channel is live';
    if ((t.scope === CHAT && !chat) || (t.shield && shield == null)) return 'Reading from Twitch…';
    return '';
  }
  // For the helper. Opens the page on that account, then does one action. Returns what happened.
  const ASKS_ITSELF = ['info', 'marker', 'ad', 'raid', 'poll', 'predict', 'shout', 'announce', 'goals', 'clear', 'automod', 'terms', 'unbans', 'ban', 'timeout', 'unban', 'warn', 'mod', 'unmod', 'vip', 'unvip'];
  async function runTile(id, accountId, want) {
    const t = GROUPS.map(([, , x]) => x[id]).find(Boolean), a = twitch().find((x) => x.id === accountId);
    if (!t) return 'I do not know that action.';
    if (!a) return 'That Twitch account is not signed in.';
    if (current !== a) { current = a; chat = shield = null; }
    show();
    await refresh();
    if (current !== a) return 'The account changed, so nothing was done.';
    const why = whyNot(t, a);
    if (why) return t.name + ': ' + (problem || why) + '.';
    const on = t.on ? !!t.on(chat || {}) : null;
    if (on != null && want != null && on === want) return t.name + ' is already ' + (on ? 'on' : 'off') + '.';
    if (!ASKS_ITSELF.includes(id) && !(on === false && ['follow', 'slow', 'delay', 'shield'].includes(id))) {
      if (!await ask((on == null ? t.name : 'Turn ' + (on ? 'off ' : 'on ') + t.name) + ' for ' + a.name + '?', on == null ? t.name : on ? 'Turn off' : 'Turn on')) return 'Okay, nothing was changed.';
    }
    if (current !== a) return 'The account changed, so nothing was done.';
    await t.run(a, chat || {});
    return t.name + ': done, or cancelled by you. The message at the bottom says which.';
  }
  function tile(t, id, group) {
    const a = current, c = chat || {}, why = whyNot(t, a);
    const on = t.on && !why ? !!t.on(c) : null, note = why || (t.note ? t.note(c) : '');
    const b = el('button', { type: 'button', class: 'qaTile' + (on ? ' isOn' : '') + (t.add ? ' add' : ''), style: '--c:' + (t.red ? '#d6332d' : COLOR[group] || '#5b5e6b'), disabled: !!why, title: (DESC[id] || '') + (note ? '. ' + note : ''), on: { click: () => t.run(a, c) } },
      el('span', { class: 'qaTop' }, MCH.icon(ICON[id] || 'line'), on == null ? '' : el('small', { class: 'sw' }, on ? 'On' : 'Off')), el('b', {}, t.name), note && note !== 'Opens Twitch' ? el('small', { class: 'qaNote' }, note) : '');
    if (on != null) b.setAttribute('aria-pressed', String(on));
    return b;
  }
  // Choosing which quick actions show: each with what it does, and Add or Remove.
  function card(t, id, group) {
    const shown = !settings.modHidden.includes(id);
    return el('div', { class: 'qaCard' }, el('span', { class: 'qaTile still', style: '--c:' + (t.red ? '#d6332d' : COLOR[group] || '#5b5e6b') }, el('span', { class: 'qaTop' }, MCH.icon(ICON[id] || 'line')), el('b', {}, t.name)),
      el('p', {}, DESC[id] || ''), t.off ? el('small', { class: 'dim' }, t.off) : '',
      el('button', { type: 'button', class: shown ? '' : 'primary', on: { click: () => { settings.modHidden = shown ? settings.modHidden.concat(id) : settings.modHidden.filter((x) => x !== id); MCH.saveSettings(); draw(); } } }, shown ? 'Remove' : '+ Add'));
  }

  function draw() {
    if (page.hidden) return;
    const list = twitch();
    if (!list.includes(current)) { current = list[0] || null; chat = shield = null; if (current) refresh(); }
    const at = page.scrollTop, typing = document.activeElement && document.activeElement.classList.contains('qaFind');
    const kids = [el('div', { class: 'row head' }, el('h2', {}, editing ? 'Add quick actions' : 'Quick actions'), el('span', { class: 'headBtns' },
      el('button', { type: 'button', class: editing ? 'primary' : '', on: { click: () => { editing = !editing; draw(); } } }, editing ? 'Done' : 'Edit'), el('button', { type: 'button', on: { click: () => { if (out()) MCH.pop.close('mod'); else close(); } } }, 'Close')))];
    if (!current) {
      kids.push(el('p', {}, 'Sign in to Twitch to use this page.'), el('button', { type: 'button', class: 'primary', on: { click: () => openPanel() } }, 'Open settings'));
      page.replaceChildren(...kids);
      return;
    }
    const a = current;
    if (list.length > 1 || !editing) kids.push(el('div', { class: 'tabs', role: 'group', 'aria-label': 'Twitch account' }, ...list.map((x) => {
      const b = el('button', { type: 'button', class: x === a ? 'sel' : '', on: { click: () => { current = x; chat = shield = null; draw(); refresh(); } } }, el('span', { class: 'dot ' + x.status }), label(x), el('small', {}, x.viewers == null ? 'offline' : x.viewers.toLocaleString()));
      b.setAttribute('aria-pressed', String(x === a));
      return b;
    })));
    if (!a.demo && a.scopes && MCH.twitch.SCOPES.split(' ').some((sc) => sc !== 'user:read:follows' && !a.can(sc))) kids.push(el('p', { class: 'warn' }, 'This sign-in is from an older version. In Settings, sign out and sign in again to use the greyed-out actions.'));
    if (problem) kids.push(el('p', { class: 'warn' }, problem));
    const chip = (k, t) => { const b = el('button', { type: 'button', class: 'qaChip' + (kind === k ? ' sel' : ''), on: { click: () => { kind = k; draw(); } } }, t); b.setAttribute('aria-pressed', String(kind === k)); return b; };
    const box = el('input', { type: 'search', class: 'qaFind', placeholder: 'Search quick actions', value: find, 'aria-label': 'Search quick actions', spellcheck: false });
    box.addEventListener('input', () => { find = box.value; draw(); });
    kids.push(el('div', { class: 'qaBar' }, chip('', 'All'), ...GROUPS.map(([g]) => chip(g, g)), box));
    const q = find.trim().toLowerCase();
    let any = false;
    for (const [title, symbol, tiles] of GROUPS) {
      if (kind && kind !== title) continue;
      const match = Object.entries(tiles).filter(([id, t]) => !q || (t.name + ' ' + (DESC[id] || '')).toLowerCase().includes(q));
      const show = editing ? match.map(([id, t]) => card(t, id, title)) : match.filter(([id]) => !settings.modHidden.includes(id)).map(([id, t]) => tile(t, id, title));
      if (!editing && title === 'Shortcuts') show.unshift(...settings.modLinks.filter((l) => !q || l.name.toLowerCase().includes(q)).map((l) => el('div', { class: 'linkTile' }, el('button', { type: 'button', class: 'qaTile', style: '--c:' + COLOR.Shortcuts, title: l.url, on: { click: () => go(l.url) } }, el('span', { class: 'qaTop' }, MCH.icon('link')), el('b', {}, l.name)),
        el('button', { type: 'button', class: 'x', 'aria-label': 'Remove ' + l.name, on: { click: () => dropLink(l) } }, '✕'))));
      if (show.length) { any = true; kids.push(el('h3', {}, MCH.icon(symbol), title), el('div', { class: editing ? 'qaCards' : 'qaGrid' }, ...show)); }
    }
    if (!any) kids.push(el('p', { class: 'dim' }, q ? 'No quick action matches.' : 'Nothing added yet. Press Edit to add quick actions.'));
    const f = page.contains(document.activeElement) ? document.activeElement.textContent : null;
    page.replaceChildren(...kids);
    page.scrollTop = at;
    if (typing) { const b = page.querySelector('.qaFind'); b.focus(); b.setSelectionRange(b.value.length, b.value.length); } else if (f) { const b = [...page.querySelectorAll('button')].find((x) => x.textContent === f); if (b) b.focus(); }
  }

  // Settings: one checkbox for each action.
  function settingsSection() {
    const ids = GROUPS.flatMap(([, , t]) => Object.keys(t));
    const set = (hidden) => { settings.modHidden = hidden; MCH.saveSettings(); draw(); };
    const b = (label, fn) => el('button', { type: 'button', on: { click: fn } }, label);
    const kids = [el('p', { class: 'dim' }, 'Tick the quick actions you want. You can also press Edit on the Actions tab.'),
      el('div', { class: 'row left' }, b('Show all', () => { set([]); renderPanel(); }), b('Hide all', () => { set(ids); renderPanel(); }), b('Open quick actions', show))];
    for (const [title, , tiles] of GROUPS) {
      kids.push(el('h4', {}, title));
      for (const [id, t] of Object.entries(tiles)) {
        const c = el('input', { type: 'checkbox', checked: !settings.modHidden.includes(id) });
        c.addEventListener('change', () => set(settings.modHidden.filter((x) => x !== id).concat(c.checked ? [] : [id])));
        kids.push(el('label', { class: 'check' }, c, t.name));
      }
    }
    return section('Moderator page', ...kids);
  }

  const out = () => !!MCH.pop && MCH.pop.has('mod'); // in its own window
  function show() {
    if (!out()) { document.getElementById('panel').hidden = true; MCH.app.setTab('mod'); }
    page.hidden = false;
    draw();
    refresh();
    clearInterval(timer);
    timer = setInterval(refresh, 15000); // only while the page is open
  }
  function close() { if (out()) return; if (!page.hidden) MCH.app.setTab('chat'); page.hidden = true; clearInterval(timer); load++; }
  if (!settings.modNewDone) { settings.modHidden = [...new Set(settings.modHidden.concat(['ad30', 'ad60', 'ad120', 'ad150', 'ad180', 'sponsor', 'discount', 'stopraids', 'queue']))]; settings.modNewDone = true; MCH.saveSettings(); }
  btn.addEventListener('click', () => (out() ? MCH.pop.focus('mod') : page.hidden ? show() : close()));
  // A connection can report status often; redraw only when something shown here changed.
  let sig = '';
  function update() {
    const s = JSON.stringify(twitch().map((a) => [label(a), a.status, a.viewers, a.scopes]));
    if (s !== sig) { sig = s; draw(); }
  }
  // One action straight from a button of yours, without opening the Actions page. acct: '' for the account that is live.
  async function direct(id, acct, opt) {
    const t = GROUPS.map(([, , x]) => x[id]).find(Boolean), list = twitch();
    const a = list.find((x) => x.id === acct) || list.find((x) => x.viewers != null) || list[0];
    if (!t) return;
    if (!a) { toast('Sign in to Twitch to use this.'); return; }
    if (current !== a) { current = a; chat = shield = null; }
    if (t.scope === CHAT && a.can(CHAT)) chat = await a.chatSettings();
    if (t.shield && a.can(t.scope)) shield = await a.shield();
    if (current !== a) return;
    const why = whyNot(t, a), c = chat || {};
    if (why) { toast(t.name + ': ' + why + '.'); return; }
    if (id === 'ad' && Number(opt)) { if (settings.confirmLive) await adBreak(a, Number(opt)); else await run(() => a.commercial(Number(opt)), 'Ad break started'); return; }
    if (id === 'marker') { await run(() => a.marker(String(opt || '').slice(0, 140)), 'Marker added'); return; }
    if (id === 'slow' && Number(opt) && !c.slow_mode) { await mode(a, 'Slow mode is on', { slow_mode: true, slow_mode_wait_time: Number(opt) }); return; }
    await t.run(a, c);
  }
  MCH.mod = { update, show, close, settingsSection, runTile, direct, groups: GROUPS };
})();
