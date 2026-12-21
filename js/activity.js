(function () {
  'use strict';
  // The activity feed: follows, subs, gifts, raids and more from every platform, newest first.
  const KEEP = 300, DAYS = 7;
  const s = (n, one, many) => Number(n).toLocaleString() + ' ' + (Number(n) === 1 ? one : many || one + 's');
  const tier = (t) => (t && t !== '1000' ? ' (Tier ' + Number(t) / 1000 + ')' : '');
  const text = (v) => String(v == null ? '' : v).slice(0, 300);

  // kind: which filter it belongs to. Returns null when it should not be shown.
  function fromTwitch(type, e) {
    const who = (x) => ({ who: text(x.user_name || 'Someone'), login: text(x.user_login), userId: text(x.user_id) });
    switch (type) {
      case 'channel.follow': return { kind: 'follows', ...who(e), text: 'followed you' };
      case 'channel.subscribe': return e.is_gift ? null : { kind: 'subs', ...who(e), text: 'subscribed' + tier(e.tier) };
      case 'channel.subscription.message': return { kind: 'subs', ...who(e), text: 'resubscribed for ' + s(e.cumulative_months || 1, 'month') + tier(e.tier), note: text(e.message && e.message.text) };
      case 'channel.subscription.gift': return { kind: 'subs', ...(e.is_anonymous ? { who: 'Someone' } : who(e)), text: 'gifted ' + s(e.total, 'sub') + tier(e.tier), subs: Number(e.total) || 1, big: e.total >= 5 };
      case 'channel.cheer': return { kind: 'gifts', ...(e.is_anonymous ? { who: 'Someone' } : who(e)), text: 'cheered ' + s(e.bits, 'Bit'), note: text(e.message), bits: Number(e.bits) || 0, big: e.bits >= 500 };
      case 'channel.custom_power_up_redemption.add': return { kind: 'gifts', ...who(e), text: 'used ' + text(e.custom_power_up && e.custom_power_up.title) + ' (' + s(e.custom_power_up ? e.custom_power_up.bits : 0, 'Bit') + ')', note: text(e.user_input), bits: Number(e.custom_power_up && e.custom_power_up.bits) || 0, thing: text(e.custom_power_up && e.custom_power_up.title) };
      case 'channel.channel_points_custom_reward_redemption.add': return { kind: 'points', ...who(e), text: 'redeemed ' + text(e.reward && e.reward.title), note: text(e.user_input), cost: Number(e.reward && e.reward.cost) || 0, thing: 'redeeming ' + text(e.reward && e.reward.title) };
      case 'channel.raid': return { kind: 'raids', who: text(e.from_broadcaster_user_name), login: text(e.from_broadcaster_user_login), userId: text(e.from_broadcaster_user_id), text: 'raided you with ' + s(e.viewers, 'viewer'), viewers: Number(e.viewers) || 0, big: true };
      case 'channel.shoutout.receive': return { kind: 'raids', who: text(e.from_broadcaster_user_name), login: text(e.from_broadcaster_user_login), userId: text(e.from_broadcaster_user_id), text: 'gave you a shoutout to ' + s(e.viewer_count, 'viewer') };
      case 'channel.hype_train.begin': return { kind: 'other', who: 'Hype Train', text: 'started at level ' + (e.level || 1), big: true };
      case 'channel.hype_train.end': return { kind: 'other', who: 'Hype Train', text: 'ended at level ' + (e.level || 1) };
      case 'channel.goal.end': return { kind: 'other', who: 'Goal', text: (e.is_achieved ? 'reached: ' : 'ended: ') + text(e.description || String(e.type || '').replace(/_/g, ' ')) + ' (' + e.current_amount + ' of ' + e.target_amount + ')', big: !!e.is_achieved };
      case 'channel.poll.end': {
        if (e.status === 'archived') return null;
        const top = [...(e.choices || [])].sort((a, b) => (b.votes || 0) - (a.votes || 0))[0];
        return { kind: 'other', who: 'Poll', text: 'ended: ' + text(e.title) + (top ? '. Top answer: ' + text(top.title) : '') };
      }
      case 'channel.prediction.end': {
        const win = (e.outcomes || []).find((o) => o.id === e.winning_outcome_id);
        return { kind: 'other', who: 'Prediction', text: e.status === 'canceled' ? 'cancelled: ' + text(e.title) : 'ended: ' + text(e.title) + (win ? '. Winner: ' + text(win.title) : '') };
      }
      case 'channel.ad_break.begin': return { kind: 'other', who: 'Ads', text: 'started for ' + s(e.duration_seconds, 'second') };
      case 'channel.charity_campaign.donate': { const a = e.amount || {}; return { kind: 'gifts', ...who(e), text: 'donated ' + (a.value / 10 ** (a.decimal_places || 0)).toFixed(a.decimal_places || 0) + ' ' + text(a.currency) + ' to ' + text(e.charity_name), big: true }; }
    }
    return null;
  }
  // Field names differ a little between Euler Stream's message versions, so each is read.
  function fromTikTok(type, d) {
    const u = d.user || {}, login = text(u.uniqueId || u.displayId), who = { who: text(u.nickname || login || 'Someone'), login, userId: text(u.userId || u.id || login) };
    const c = d.common || d.event || {}, id = text(c.msgId);
    if (type === 'WebcastGiftMessage') {
      const g = d.giftDetails || d.gift || {}, n = Number(d.repeatCount || d.comboCount || 1), combo = Number(g.giftType != null ? g.giftType : g.type) === 1;
      if (combo && !Number(d.repeatEnd)) return null; // still counting up
      const name = text(g.giftName || g.name || 'gift'), coins = Number(g.diamondCount || 0) * n;
      const img = g.giftPictureUrl || (g.giftImage && g.giftImage.giftPictureUrl) || [].concat((g.image && (g.image.url || g.image.urlList || g.image.url_list)) || (g.icon && (g.icon.url || g.icon.urlList || g.icon.url_list)) || [])[0] || '';
      const pic = /^https:\/\/[^\s"<>\\]{8,800}$/.test(String(img)) ? String(img) : '';
      return { id, thing: (n > 1 ? n + ' x ' : '') + name, kind: 'gifts', ...who, text: 'sent ' + (n > 1 ? n + ' x ' : '') + name + (coins ? ' (' + s(coins, 'diamond') + ')' : ''), coins, gifts: n, pic, big: coins >= 100 };
    }
    if (type === 'WebcastSocialMessage') {
      const t = String((c.displayText && (c.displayText.displayType || c.displayText.key)) || (c.eventDetails && c.eventDetails.displayType) || '');
      if (/follow/.test(t) || (!t && String(d.action) === '1')) return { id, kind: 'follows', ...who, text: 'followed you' };
      if (/share/.test(t) || (!t && String(d.action) === '3')) return { id, kind: 'shares', ...who, text: 'shared your LIVE' };
      return null;
    }
    if (type === 'WebcastLikeMessage') { const n = Number(d.likeCount != null ? d.likeCount : d.count) || 1; return { id, kind: 'likes', ...who, n, text: 'liked ' + s(n, 'time') }; }
    if (type === 'WebcastMemberMessage') { const a = d.action != null ? d.action : d.actionId; return a == null || /^(1|JOINED|.*_JOINED)$/.test(String(a)) || Number(a) === 1 ? { id, kind: 'joins', ...who, text: 'joined' } : null; }
    if (type === 'WebcastSubNotifyMessage') return { id, kind: 'subs', ...who, text: 'subscribed' + (Number(d.subMonth) > 1 ? ' for ' + s(d.subMonth, 'month') : ''), big: true };
    return null;
  }
  function fromKick(event, d) {
    const name = String(event).split('\\').pop();
    if (name === 'SubscriptionEvent') return { kind: 'subs', who: text(d.username || 'Someone'), text: 'subscribed' + (Number(d.months) > 1 ? ' for ' + s(d.months, 'month') : '') };
    if (name === 'GiftedSubscriptionsEvent') { const n = (d.gifted_usernames || []).length || 1; return { kind: 'subs', who: text(d.gifter_username || 'Someone'), text: 'gifted ' + s(n, 'sub'), subs: n, big: n >= 5 }; }
    if (name === 'StreamHostEvent') return { kind: 'raids', who: text(d.host_username || 'Someone'), text: 'hosted you with ' + s(d.number_viewers || 0, 'viewer'), viewers: Number(d.number_viewers) || 0, thing: 'host', big: true };
    if (name === 'RewardRedeemedEvent') return { kind: 'points', who: text(d.username || 'Someone'), text: 'redeemed ' + text(d.reward_title), note: text(d.user_input), thing: 'redeeming ' + text(d.reward_title) };
    if (name === 'KicksGifted') return { kind: 'gifts', who: text((d.sender || {}).username || 'Someone'), text: 'sent ' + text((d.gift || {}).name || 'a gift') + ((d.gift || {}).amount ? ' (' + s(d.gift.amount, 'Kick') + ')' : ''), money: (Number((d.gift || {}).amount) || 0) / 100, thing: text((d.gift || {}).name || 'gift') };
    return null;
  }
  function fromYouTube(x) {
    const t = x.snippet && x.snippet.type, a = x.authorDetails || {}, who = { who: text(a.displayName || 'Someone').replace(/^@/, ''), login: text(a.displayName).replace(/^@/, '').toLowerCase(), userId: text(a.channelId) }, d = x.snippet || {};
    if (t === 'superChatEvent') return { id: x.id, kind: 'gifts', ...who, text: 'sent a Super Chat', moneyText: text((d.superChatDetails || {}).amountDisplayString), money: (Number((d.superChatDetails || {}).amountMicros) || 0) / 1e6, thing: 'Super Chat', note: text((d.superChatDetails || {}).userComment), big: true };
    if (t === 'superStickerEvent') return { id: x.id, kind: 'gifts', ...who, text: 'sent a Super Sticker', moneyText: text((d.superStickerDetails || {}).amountDisplayString), money: (Number((d.superStickerDetails || {}).amountMicros) || 0) / 1e6, thing: 'Super Sticker', big: true };
    if (t === 'newSponsorEvent') return { id: x.id, kind: 'subs', ...who, text: 'became a member' };
    if (t === 'memberMilestoneChatEvent') return { id: x.id, kind: 'subs', ...who, text: 'has been a member for ' + s((d.memberMilestoneChatDetails || {}).memberMonth || 1, 'month') };
    if (t === 'membershipGiftingEvent') return { id: x.id, kind: 'subs', ...who, text: 'gifted ' + s((d.membershipGiftingDetails || {}).giftMembershipsCount || 1, 'membership'), subs: Number((d.membershipGiftingDetails || {}).giftMembershipsCount) || 1, big: true };
    return null;
  }
  // Rumble's Live Stream API: kind is follow, sub, gifted or rant.
  function fromRumble(kind, x) {
    const name = text(x.username || x.purchased_by || x.user || 'Someone'), who = { who: name, login: name.toLowerCase(), userId: name };
    const dollars = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
    if (kind === 'follow') return { kind: 'follows', ...who, text: 'followed you' };
    if (kind === 'sub') return { kind: 'subs', ...who, text: 'subscribed', big: true };
    if (kind === 'gifted') { const n = Number(x.total_gifts) || 1; return { kind: 'subs', ...who, text: 'gifted ' + s(n, 'sub'), subs: n, big: n >= 5 }; }
    if (kind === 'rant') { const m = x.amount_dollars != null ? dollars(x.amount_dollars) : dollars(x.amount_cents) / 100; return { kind: 'gifts', ...who, text: 'sent a Rant', moneyText: '$' + m.toFixed(2), money: m, thing: 'Rant', note: text(x.text), big: true }; }
    return null;
  }
  MCH.activityCore = { fromTwitch, fromTikTok, fromKick, fromYouTube, fromRumble };
  if (typeof document === 'undefined') return;

  const { el, settings } = MCH;
  const { accounts, label, logo, boxes, section, renderPanel, openPanel } = MCH.app;
  // Only the platforms you are signed in to (or have added), so the lists stay short.
  const yours = () => { const l = Object.keys(SENDS).filter((p) => accounts.some((a) => a.platform === p && !a.link)); return l.length ? l : Object.keys(SENDS); };
  const alone = !!MCH.activityOnly; // pulled out into its own dock or window
  const view = document.getElementById('activity');
  const KINDS = { follows: ['personPlus', 'Follows'], subs: ['star', 'Subs and members'], gifts: ['gift', 'Gifts, bits, Super Chats'], raids: ['people', 'Raids and hosts'], points: ['pts', 'Channel Points'], shares: ['reply', 'Shares'], likes: ['heart', 'Likes'], joins: ['person', 'People joining'], other: ['line', 'Hype trains, goals, polls, ads'] };
  const CHIP = { follows: 'Follows', subs: 'Subs', gifts: 'Gifts', raids: 'Raids', points: 'Points', shares: 'Shares', likes: 'Likes', joins: 'Joins', other: 'Other' };
  // Which platform sends which kind. Anything else shows a dash in Settings.
  const SENDS = { twitch: ['follows', 'subs', 'gifts', 'raids', 'points', 'other'], tiktok: ['follows', 'subs', 'gifts', 'shares', 'likes', 'joins'], kick: ['follows', 'subs', 'gifts', 'raids', 'points'], youtube: ['follows', 'subs', 'gifts'], rumble: ['follows', 'subs', 'gifts'] };
  const store = () => (settings.demo ? 'mch.activityDemo' : 'mch.activity'); // demo alerts never mix with real ones
  const days = () => Math.min(30, Math.max(1, settings.actDays || 7));
  let list = [], acctOnly = '', find = '', unseen = 0, drawn = '', saveTimer = null, paused = false, held = 0, openGroups = new Set(), seenAt = new Map();

  function read() {
    try {
      const v = JSON.parse(localStorage.getItem(store()) || '[]'), from = Date.now() - days() * 86400000;
      return (Array.isArray(v) ? v : []).filter((e) => e && typeof e.who === 'string' && typeof e.text === 'string' && KINDS[e.kind] && e.at > from).slice(0, 600);
    } catch { return []; }
  }
  function save() { clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { localStorage.setItem(store(), JSON.stringify(list)); } catch { /* storage unavailable */ } }, 250); }
  function reset() { list = settings.demo ? [] : read(); unseen = 0; acctOnly = find = ''; pick.plats.clear(); pick.kinds.clear(); pick.save(); draw(true); }
  // Which platforms and kinds show. Empty means all. Several can be picked at once, such as gifts from TikTok and Twitch.
  const pick = (() => {
    let v = {};
    try { v = JSON.parse(localStorage.getItem('mch.actView') || '{}') || {}; } catch { v = {}; }
    const ok = (x, re) => (Array.isArray(x) ? x : []).filter((y) => typeof y === 'string' && re.test(y)).slice(0, 12);
    const plats = new Set(ok(v.plats, /^(twitch|tiktok|kick|youtube|rumble)$/)), kinds = new Set(ok(v.kinds, /^[a-z]{1,12}$/));
    const save = () => { try { localStorage.setItem('mch.actView', JSON.stringify({ plats: [...plats], kinds: [...kinds] })); } catch { /* full */ } };
    // Several at once, or one at a time (Activity look > Filters).
    const flip = (set, k) => { if (!k) set.clear(); else if (set.has(k)) set.delete(k); else { if (settings.actMulti === 'one') set.clear(); set.add(k); } save(); };
    return { plats, kinds, save, flip };
  })();
  // Pulled out or beside chat, alerts already have a place of their own.
  const out = () => { try { return Date.now() - Number(localStorage.getItem('mch.activityOut') || 0) < 90000; } catch { return false; } };
  const apart = () => ['split', 'actPiece'].some((c) => document.body.classList.contains(c)) || out();
  const hiddenKind = (e) => settings.actOff.includes(e.platform + '.' + e.kind);

  /* ---------- big alerts and sound ---------- */

  function isBig(e) {
    const B = settings.actBig;
    if (e.kind === 'raids') return (e.viewers || 0) >= B.raid;
    if (e.kind === 'subs') return B.subs ? !/^(resubscribed|has been)/.test(e.text) : (e.subs || 1) >= B.gifted;
    if (e.kind === 'gifts') return (e.bits || 0) >= B.bits || (e.coins || 0) >= B.diamonds || (e.money || 0) >= B.money || (e.subs || 0) >= B.gifted;
    return !!e.big;
  }
  let ctx = null, lastSound = 0;
  // Short tones made here, so no sound file is needed. Only the streamer hears them.
  const NOTES = { chime: [[880, 0], [1320, 0.12]], bell: [[660, 0], [990, 0], [1320, 0.02]], pop: [[520, 0], [780, 0.06]], bloop: [[300, 0], [200, 0.08]], coin: [[988, 0], [1319, 0.08]], ding: [[1046, 0]], twinkle: [[1568, 0], [2093, 0.07], [2637, 0.14]], fanfare: [[523, 0], [659, 0.12], [784, 0.24], [1046, 0.36]] };
  const TONE_NAMES = { chime: 'Soft chime', bell: 'Bell', pop: 'Pop', bloop: 'Bloop', coin: 'Coin', ding: 'Ding', twinkle: 'Twinkle', fanfare: 'Fanfare' };
  function tone(name, vol) {
    try {
      ctx = ctx || new AudioContext();
      const v = Math.min(1, Math.max(0, settings.actVolume / 100)) * Math.min(1, Math.max(0, (vol == null ? 70 : vol) / 100)) * 0.25, t0 = ctx.currentTime;
      for (const [f, at] of NOTES[name] || NOTES.chime) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = name === 'pop' || name === 'bloop' ? 'triangle' : 'sine';
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0 + at);
        g.gain.exponentialRampToValueAtTime(Math.max(v, 0.0002), t0 + at + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + (name === 'bell' ? 1.1 : 0.45));
        o.connect(g).connect(ctx.destination);
        o.start(t0 + at);
        o.stop(t0 + at + 1.3);
      }
    } catch { /* no sound here */ }
  }
  // The sound for one kind on one platform: its own, or the one for All.
  function soundOf(p, k) {
    const S = settings.actSounds, all = S.all[k] || { on: false, tone: 'pop', vol: 70 }, own = S[p] && S[p][k];
    return own && own.tone !== 'same' ? own : all;
  }
  function ring(e) {
    if (!settings.actSound || Date.now() - lastSound < 1500) return;
    const s = soundOf(e.platform, e.kind);
    if (!s.on) return;
    lastSound = Date.now();
    tone(s.tone, s.vol);
  }
  function play() { const s = settings.actSounds.all.follows; tone(s.tone, s.vol); } // a test
  const wantsSound = (e) => !hiddenKind(e);

  function add(a, e) {
    if (!e || !KINDS[e.kind]) return;
    if (e.id && list.some((x) => x.id === e.id && x.acct === a.id)) return;
    const now = Date.now(), last = list[0];
    // One person tapping like over and over is one line.
    if (e.kind === 'likes') {
      const same = list.find((x) => x.kind === 'likes' && x.acct === a.id && x.userId === e.userId && now - x.at < 60000);
      if (same) { same.n = (same.n || 1) + e.n; same.text = 'liked ' + s(same.n, 'time'); same.at = now; save(); draw(); return; }
    }
    if (last && last.kind === 'joins' && e.kind === 'joins' && last.userId === e.userId && last.acct === a.id) return;
    if (MCH.boxes && e.kind !== 'likes' && e.kind !== 'joins' && !(e.kind === 'subs' && /^(resubscribed|has been a member)/.test(e.text))) MCH.boxes.count(a, e);
    const item = { id: e.id || '', acct: a.id, platform: a.platform, from: label(a), kind: e.kind, who: e.who, login: e.login || '', userId: e.userId || '', text: e.text, note: e.note || '', n: e.n || 0, big: !!e.big, at: now };
    for (const k of ['bits', 'coins', 'subs', 'gifts', 'viewers', 'cost', 'money', 'moneyText', 'thing', 'pic']) if (e[k] != null && e[k] !== '') item[k] = e[k];
    list.unshift(item);
    if (MCH.recap) MCH.recap.onEvent(a, item);
    if (MCH.motion && (['gifts', 'subs', 'raids'].includes(item.kind) || item.big)) MCH.motion.alert();
    const from = now - days() * 86400000;
    list = list.filter((x) => x.at > from).slice(0, 600);
    save();
    if (hiddenKind(item)) return;
    if (view.hidden && !out()) unseen++;
    if (paused) held++;
    if (settings.eventsInChat && !apart()) MCH.app.event(a, item);
    const giftSound = MCH.gifts ? MCH.gifts.onEvent(a, item, isBig(item)) : false; // gifts have their own sound and animation
    if (!out() && !giftSound && wantsSound(item)) ring(item);
    draw();
  }
  const nameOf = (e) => { const b = boxes().find((x) => x.id === e.acct); return b ? label(b) : e.from || MCH.look.platforms[e.platform] || e.platform; };
  function ago(at) {
    const m = Math.floor((Date.now() - at) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + 'm ago';
    const d = new Date(at);
    return (d.toDateString() === new Date().toDateString() ? '' : d.toLocaleDateString('en-US', { weekday: 'short' }) + ' ') + MCH.time12(at);
  }
  function person(e) {
    const a = accounts.find((x) => x.id === e.acct);
    if (!a || !e.userId) return null;
    return { account: a, id: '', at: e.at, userId: e.userId, login: e.login || e.who.toLowerCase(), name: e.who, color: '', roles: [], parts: [] };
  }

  /* ---------- today: totals and top supporters ---------- */

  const midnight = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const short = (v) => (v < 100000 ? v.toLocaleString() : v < 1000000 ? (v / 1000).toFixed(1).replace(/\.0$/, '') + 'K' : (v / 1000000).toFixed(2).replace(/\.?0+$/, '') + 'M');
  function today() {
    const t = list.filter((e) => e.at >= midnight() && !hiddenKind(e));
    const sum = (f) => t.reduce((n, e) => n + (Number(f(e)) || 0), 0);
    return {
      t, follows: t.filter((e) => e.kind === 'follows').length, subs: sum((e) => (e.kind === 'subs' && !/^(resubscribed|has been)/.test(e.text) ? e.subs || 1 : 0)),
      gifts: sum((e) => (e.kind === 'gifts' && !e.bits ? e.gifts || 1 : 0)), bits: sum((e) => e.bits), coins: sum((e) => e.coins), raids: t.filter((e) => e.kind === 'raids').length,
    };
  }
  // Ranked by roughly what each gave, in dollars, so bits, diamonds and subs compare.
  function supporters(t, n) {
    const by = new Map();
    for (const e of t) {
      if (!['gifts', 'subs', 'raids'].includes(e.kind) || e.who === 'Someone') continue;
      const k = e.platform + ':' + (e.userId || e.who.toLowerCase()), p = by.get(k) || { who: e.who, platform: e.platform, score: 0, bits: 0, coins: 0, subs: 0, money: 0, raid: 0, gifts: 0 };
      if (e.kind === 'raids') { p.raid = Math.max(p.raid, e.viewers || 0); p.score += (e.viewers || 0) * 0.05; } else if (e.kind === 'subs') { const n = /^(resubscribed|has been)/.test(e.text) ? 0 : e.subs || 1; p.subs += n; p.score += n * 5; } else {
        p.bits += e.bits || 0; p.coins += e.coins || 0; p.money += e.money || 0; p.gifts += e.bits || e.coins ? 0 : e.gifts || 1;
        p.score += (e.bits || 0) / 100 + (e.coins || 0) * 0.013 + (e.money || 0) + (e.bits || e.coins || e.money ? 0 : 0.5);
      }
      by.set(k, p);
    }
    return [...by.values()].filter((p) => p.score > 0).sort((x, y) => y.score - x.score).slice(0, n || 3).map((p) => ({ ...p,
      what: [p.bits && short(p.bits) + ' bits', p.coins && short(p.coins) + ' diamonds', p.subs && (p.subs === 1 ? '1 sub' : p.subs + ' subs'), p.money && '$' + p.money.toFixed(2), p.gifts && !p.coins && !p.bits && !p.money && p.gifts + ' gifts', p.raid && 'raid with ' + p.raid].filter(Boolean).join(' · ') }));
  }

  /* ---------- quick buttons ---------- */

  function thing(e) {
    if (e.thing) return e.thing;
    if (e.bits) return e.bits + ' bits';
    if (e.kind === 'raids') return 'raid';
    if (e.kind === 'follows') return 'follow';
    if (e.kind === 'subs') return e.subs > 1 ? e.subs + ' gifted subs' : /^resub/.test(e.text) ? 'resub' : 'sub';
    if (e.kind === 'points') return 'redeem';
    if (e.kind === 'shares') return 'share';
    return /^sent /.test(e.text) ? e.text.slice(5).replace(/\s*\(.*\)$/, '') : 'support';
  }
  async function thank(e) {
    const a = accounts.find((x) => x.id === e.acct), text = settings.actThankText.replace(/\{name\}/g, e.who).replace(/\{thing\}/g, thing(e)).slice(0, 480);
    if (a && typeof a.say === 'function' && !a.readOnly && !a.stopped) {
      if (settings.actAsk && !await MCH.app.ask('Send this in ' + label(a) + '?\n' + text, 'Send')) return;
      try { await a.say(text); MCH.app.toast('Sent in ' + label(a)); } catch (x) { MCH.app.toast('Not sent: ' + x.message); }
      return;
    }
    const ok = await MCH.copy(text);
    (MCH.app.toast || (() => {}))(ok ? 'Copied. ' + (MCH.look.platforms[e.platform] || 'That platform') + ' cannot be typed into from here, so paste it there.' : 'Could not copy');
  }
  async function shout(e) {
    const a = accounts.find((x) => x.id === e.acct);
    if (!a || !e.userId || typeof a.shoutout !== 'function') return;
    if (settings.actAsk && !await MCH.app.ask('Shout out ' + e.who + ' in ' + label(a) + '?', 'Shout out')) return;
    await MCH.app.act(() => a.shoutout(e.userId), e.who + ' got a shoutout');
  }

  /* ---------- drawing ---------- */

  const tool = (icon, t, run, on, word) => { const b = el('button', { type: 'button', class: 'actTool' + (word ? ' word' : ''), title: t, 'aria-label': t, on: { click: run } }, MCH.icon(icon), word ? el('span', {}, word) : ''); if (on != null) b.setAttribute('aria-pressed', String(on)); return b; };
  function badge(e) {
    if (e.bits) return ['gold', short(e.bits) + ' bits'];
    if (e.coins) return ['lilac', short(e.coins) + ' 💎'];
    if (e.moneyText) return ['gold', e.moneyText];
    if (e.kind === 'raids') return ['red', e.viewers ? 'RAID ' + e.viewers : 'RAID'];
    if (e.kind === 'subs') return ['green', e.subs > 1 ? e.subs + ' SUBS' : 'SUB'];
    if (e.kind === 'points' && e.cost) return ['lilac', short(e.cost) + ' pts'];
    return null;
  }
  const COLOR = { twitch: '#a970ff', tiktok: '#2bb8c4', kick: '#53d72f', youtube: '#ff5c5c', facebook: '#4c8dff', instagram: '#e1306c', rumble: '#85c742' };
  const PNAME = { twitch: 'Twitch', tiktok: 'TikTok', kick: 'Kick', youtube: 'YouTube', rumble: 'Rumble' };
  const MAIN = ['follows', 'subs', 'gifts', 'raids'], REST = ['points', 'shares', 'likes', 'joins', 'other'];
  const andList = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  let moreOpen = false, soundsOpen = false, soundFor = 'all', lastF = null;
  function card(e) {
    const p = person(e), name = p ? el('button', { type: 'button', class: 'name', on: { click: () => MCH.card.open(p) } }, e.who) : el('b', {}, e.who);
    const bd = badge(e), big = isBig(e), fresh = settings.actNew && isFresh(e), compact = settings.actLook === 'compact';
    const acts = [];
    if (!compact && settings.actThank && ['gifts', 'subs', 'raids', 'follows', 'points'].includes(e.kind) && e.who !== 'Someone') acts.push(el('button', { type: 'button', class: 'actAct', on: { click: () => thank(e) } }, MCH.icon('chat'), 'Thank'));
    if (!compact && settings.actShout && e.platform === 'twitch' && e.kind === 'raids' && e.userId && !alone) acts.push(el('button', { type: 'button', class: 'actAct', on: { click: () => shout(e) } }, MCH.icon('mega'), 'Shout out'));
    if (compact) return el('div', { class: 'actRow compact' + (big ? ' big' : ''), style: '--c:' + (COLOR[e.platform] || '#7b7d89'), title: nameOf(e) + ' · ' + ago(e.at) }, MCH.icon(KINDS[e.kind][0]), el('span', { class: 'actText' }, name, ' ', e.text), bd ? el('span', { class: 'actAmt ' + bd[0] }, bd[1]) : '', el('small', { class: 'actAgo' }, ago(e.at)));
    return el('div', { class: 'actRow card' + (big ? ' big' : '') + (fresh ? ' fresh' : ''), style: '--c:' + (COLOR[e.platform] || '#7b7d89') },
      el('span', { class: 'actAv' }, (e.who.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 1) || '?').toUpperCase(), MCH.icon(KINDS[e.kind][0])),
      el('span', { class: 'actText' }, el('span', {}, name, ' ', e.text), e.note ? el('em', {}, '“' + e.note + '”') : '', el('small', {}, logo(e.platform), ' ', nameOf(e), ' · ', ago(e.at)), acts.length ? el('span', { class: 'actActs' }, ...acts) : ''),
      bd ? el('span', { class: 'actAmt ' + bd[0] }, bd[1]) : '');
  }
  function isFresh(e) {
    if (view.hidden) return true;
    const k = e.acct + e.at + e.who;
    if (!seenAt.has(k)) seenAt.set(k, Date.now());
    return Date.now() - seenAt.get(k) < 10000;
  }
  // Follows that come in together, on one account, within 2 minutes, are one row.
  function grouped(rows) {
    if (!settings.actGroup) return rows.map((e) => [e]);
    const out = [];
    for (const e of rows) {
      const g = out[out.length - 1];
      if (g && e.kind === 'follows' && g[0].kind === 'follows' && g[0].acct === e.acct && Math.abs(g[g.length - 1].at - e.at) < 120000) g.push(e);
      else out.push([e]);
    }
    return out;
  }
  function groupRow(g) {
    const k = g[0].acct + ':' + g[0].at, open = openGroups.has(k), names = g.map((e) => e.who);
    const row = el('div', { class: 'actGroup', style: '--c:' + (COLOR[g[0].platform] || '#7b7d89') }, MCH.icon('personPlus'), el('span', { class: 'actText' }, el('b', {}, g.length + ' new followers'), ' on ' + nameOf(g[0]) + ' · ' + names.slice(0, 3).join(', ') + (names.length > 3 ? ' +' + (names.length - 3) : '')),
      el('button', { type: 'button', class: 'actMore', on: { click: () => { if (open) openGroups.delete(k); else openGroups.add(k); draw(true); } } }, open ? 'Show less' : 'Show all'));
    return open ? [row, ...g.map(card)] : [row];
  }
  function label2(at) {
    const m = (Date.now() - at) / 60000;
    if (m < 15) return 'Now';
    if (at >= midnight()) return 'Earlier today';
    if (at >= midnight() - 86400000) return 'Yesterday';
    return new Date(at).toLocaleDateString('en-US', { weekday: 'long' });
  }
  function draw(force) {
    const countEl = document.getElementById('activityCount');
    if (countEl) countEl.textContent = unseen > 99 ? '99+' : unseen || '';
    if (view.hidden) return;
    unseen = 0;
    if (countEl) countEl.textContent = '';
    const q = find.trim().toLowerCase();
    const base0 = list.filter((e) => !hiddenKind(e) && (!acctOnly || e.acct === acctOnly) && (!q || (e.who + ' ' + e.text + ' ' + e.note).toLowerCase().includes(q)) && (settings.actLook !== 'big' || isBig(e)));
    if (!settings.actPlatTabs && pick.plats.size) { pick.plats.clear(); pick.save(); }
    document.body.classList.toggle('actLight', !!settings.actLight);
    const platOk = (e) => !pick.plats.size || pick.plats.has(e.platform), kindOk = (e) => !pick.kinds.size || pick.kinds.has(e.kind);
    const base = base0.filter(platOk); // the kind chips count what the platform tabs leave
    const shown = base.filter(kindOk);
    const T = today(), tops = settings.actTop ? supporters(T.t) : [];
    const key = JSON.stringify([[...pick.plats], [...pick.kinds], acctOnly, q, paused, held, moreOpen, soundsOpen, soundFor, shown.length, shown.slice(0, 40).map((e) => [e.at, e.text, isFresh(e)]), settings, [...openGroups], Math.floor(Date.now() / 30000)]);
    if (key === drawn && !force) return;
    drawn = key;
    const focus = view.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') || document.activeElement.textContent : null;
    const oldFeed = view.querySelector('.actFeed'), at = oldFeed ? oldFeed.scrollTop : 0, kids = [];
    const stick = settings.actOrder === 'bottom' && (!oldFeed || oldFeed.scrollHeight - oldFeed.scrollTop - oldFeed.clientHeight < 40);
    const pull = alone ? [] : [tool('split', settings.split ? 'Show Activity only in its own tab' : 'Show Activity beside chat', () => MCH.app.setSplit(!settings.split), settings.split, 'Beside chat'), tool('popout', 'Pull Activity out into its own window', pullOut, null, 'Pull out')];
    if (settings.actTotals) {
      kids.push(el('div', { class: 'actToday' }, el('div', { class: 'actTodayHead' }, MCH.icon('clock'), el('span', {}, 'Today on every account'), el('span', { class: 'actPull' }, ...pull)),
        el('div', { class: 'actTiles' }, ...[['personPlus', T.follows, 'new followers'], ['star', T.subs, 'new subs'], ['gift', T.gifts, 'gifts'], ['bits', T.bits, 'bits'], ['gem', T.coins, 'diamonds'], ['people', T.raids, 'raids']].map(([i, v, w]) => el('span', { class: 'bxTile' }, MCH.icon(i), el('b', {}, short(v)), el('small', {}, w))))));
    }
    if (tops.length) {
      const C = ['#ffd479', '#d7c9ff', '#7ee0a0'];
      kids.push(el('div', { class: 'actTop' }, ...tops.map((p, i) => el('span', { class: 'actSup', title: 'Ranked by roughly what they gave today' }, el('span', { class: 'actAv', style: 'background:' + C[i] }, p.who.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase() || '?'),
        el('span', { class: 'actSupText' }, el('b', {}, el('span', { class: 'actRank' }, '#' + (i + 1)), ' ', p.who), el('small', {}, logo(p.platform), ' ', p.what))))));
    }
    const counts = {};
    for (const e of base) counts[e.kind] = (counts[e.kind] || 0) + 1;
    // Platform tabs: All, or any mix of platforms.
    const pCount = {};
    for (const e of base0) if (kindOk(e)) pCount[e.platform] = (pCount[e.platform] || 0) + 1;
    const plats = ['twitch', 'tiktok', 'kick', 'youtube', 'rumble'].filter((p) => pCount[p] || pick.plats.has(p) || accounts.some((a) => a.platform === p));
    const ptab = (p, t, n) => { const on = p ? pick.plats.has(p) : !pick.plats.size; const b = el('button', { type: 'button', class: 'actPlat' + (p ? '' : ' all') + (on ? ' sel' : ''), style: p ? '--c:' + (COLOR[p] || '#7b7d89') : '', title: p ? (on ? 'Hide ' : 'Add ') + t + (pick.plats.size && !on ? ' to what shows' : '') : 'Every platform', on: { click: () => { pick.flip(pick.plats, p); draw(true); } } }, p ? el('span', { class: 'actMk' }, logo(p)) : '', el('span', { class: 'nm' }, t), el('i', {}, String(n))); b.setAttribute('aria-pressed', String(on)); return b; };
    if (settings.actPlatTabs && plats.length > 1) kids.push(el('div', { class: 'actPlats', role: 'group', 'aria-label': 'Platforms' }, ptab('', 'All', Object.values(pCount).reduce((x, y) => x + y, 0)), ...plats.map((p) => ptab(p, PNAME[p], pCount[p] || 0))));
    const one = pick.plats.size === 1 ? [...pick.plats][0] : 'all';
    const chip = (k, t, n) => {
      const on = k ? pick.kinds.has(k) : !pick.kinds.size, quiet = k && settings.actSound && !soundOf(one, k).on;
      const b = el('button', { type: 'button', class: 'actFilter' + (on ? ' sel' : '') + (k && !n && !on ? ' zero' : ''), on: { click: () => { pick.flip(pick.kinds, k); moreOpen = false; draw(true); } } }, k && KINDS[k] ? MCH.icon(KINDS[k][0]) : '', t, quiet ? el('span', { class: 'actQuiet', title: 'No sound' }, MCH.icon('volOff')) : '', el('i', {}, String(n)));
      b.setAttribute('aria-pressed', String(on));
      return b;
    };
    const restPicked = REST.filter((k) => pick.kinds.has(k)).length, restCount = REST.reduce((n, k) => n + (counts[k] || 0), 0);
    const moreBtn = el('button', { type: 'button', class: 'actFilter actMoreBtn' + (restPicked ? ' sel' : ''), 'aria-expanded': String(moreOpen), on: { click: (ev) => { ev.stopPropagation(); moreOpen = !moreOpen; draw(true); } } }, 'More', el('i', {}, restPicked ? restPicked + ' picked' : String(restCount)), ' ▾');
    const spk = el('button', { type: 'button', class: 'actSpk' + (soundsOpen ? ' on' : ''), title: 'Sounds', 'aria-label': 'Sounds', 'aria-expanded': String(soundsOpen), on: { click: () => { soundsOpen = !soundsOpen; moreOpen = false; draw(true); } } }, MCH.icon(settings.actSound ? 'vol' : 'volOff'));
    kids.push(el('div', { class: 'actBar' }, el('div', { class: 'actKinds' }, chip('', 'All', base.length), ...MAIN.map((k) => chip(k, CHIP[k], counts[k] || 0))),
      el('div', { class: 'actMore' + (moreOpen ? ' open' : '') }, moreBtn, moreOpen ? el('div', { class: 'actMenu', role: 'menu' }, ...REST.map((k) => chip(k, CHIP[k], counts[k] || 0))) : ''), spk));
    const kn = [...MAIN, ...REST].filter((k) => pick.kinds.has(k)).map((k) => CHIP[k]), pn = plats.filter((p) => pick.plats.has(p)).map((p) => PNAME[p]);
    kids.push(el('div', { class: 'actSum' }, el('span', {}, shown.length + ' · ', el('b', {}, kn.length ? andList(kn) : 'Everything'), ' from ', el('b', {}, pn.length ? andList(pn) : 'all platforms')),
      kn.length || pn.length ? el('button', { type: 'button', on: { click: () => { pick.plats.clear(); pick.kinds.clear(); pick.save(); draw(true); } } }, 'Show all') : ''));
    if (soundsOpen) kids.push(el('div', { class: 'actPop' }, el('h3', {}, 'Sounds', el('button', { type: 'button', class: 'actTool', 'aria-label': 'Close sounds', on: { click: () => { soundsOpen = false; draw(true); } } }, MCH.icon('x'))), ...soundPanel(() => draw(true))));
    const tools = el('span', { class: 'actTools' }, ...(settings.actTotals ? [] : pull), MCH.recap && !alone ? tool('line', 'Stream recaps', () => MCH.recap.open()) : '', MCH.raid && !alone ? tool('people', 'Raid history', () => MCH.raid.openHistory()) : '', tool('trash', 'Clear the feed', clearAll), tool(paused ? 'play' : 'pause', paused ? 'Show new alerts again' : 'Hold new alerts while you read', () => { paused = !paused; held = 0; draw(true); }, paused), tool('gear', 'Activity settings', () => openPanel('Activity look')));
    const box = el('input', { type: 'search', class: 'actFind', placeholder: 'Find', title: 'Find a name or message', value: find, 'aria-label': 'Find a name or message in Activity', spellcheck: false });
    box.addEventListener('input', () => { find = box.value; draw(true); const f = view.querySelector('.actFind'); f.focus(); f.setSelectionRange(f.value.length, f.value.length); });
    const ids = [...new Set(list.map((e) => e.acct))];
    const acctPick = el('select', { class: 'actAcct', 'aria-label': 'Which account' }, el('option', { value: '' }, 'All accounts'), ...ids.map((i) => el('option', { value: i, selected: acctOnly === i }, nameOf(list.find((x) => x.acct === i)))));
    acctPick.addEventListener('change', () => { acctOnly = acctPick.value; draw(true); });
    kids.push(el('div', { class: 'actFindRow' }, box, ids.length > 1 ? acctPick : '', tools));
    if (paused && held) kids.push(el('button', { type: 'button', class: 'actPill', on: { click: () => { paused = false; held = 0; draw(true); const f = view.querySelector('.actFeed'); if (f) f.scrollTop = settings.actOrder === 'bottom' ? f.scrollHeight : 0; } } }, (settings.actOrder === 'bottom' ? '↓ ' : '↑ ') + held + ' new'));
    if (alone && MCH.app.choosing()) kids.push(settingsSection());
    if (!shown.length) kids.push(el('p', { class: 'dim actNone' }, list.length ? 'Nothing matches.' : alone ? 'Nothing yet. Keep the Multi Chat Hub dock open: it collects your follows, subs, gifts and raids.' : 'Nothing yet. Follows, subs, gifts and raids show up here by themselves.'));
    const visible = (paused ? shown.filter((e) => !held || shown.indexOf(e) >= held) : shown).slice(0, 250);
    let lastLabel = '';
    const rows = [];
    for (const g of grouped(visible)) {
      const l = label2(g[0].at);
      if (l !== lastLabel) { rows.push(el('div', { class: 'actDay' }, l)); lastLabel = l; }
      rows.push(...(g.length > 1 ? groupRow(g) : [card(g[0])]));
    }
    if (settings.actOrder === 'bottom') rows.reverse();
    const fkey = JSON.stringify([[...pick.plats], [...pick.kinds], acctOnly, q]), anim = lastF !== null && fkey !== lastF;
    lastF = fkey;
    const feed = el('div', { class: 'actFeed' + (settings.actOrder === 'bottom' ? ' up' : '') + (anim ? ' anim' : '') }, ...rows);
    // Everything above the list stays put; only the list scrolls.
    view.replaceChildren(el('div', { class: 'actHead' }, ...kids), feed);
    feed.scrollTop = stick ? feed.scrollHeight : at;
    // Short on room: a slimmer top, so the list keeps most of the space.
    snug();
    if (focus) { const b = [...view.querySelectorAll('button, input, select')].find((x) => (x.getAttribute('aria-label') || x.textContent) === focus); if (b && b.className !== 'actFind') b.focus(); }
  }
  async function clearAll() {
    if (!list.length) return;
    const ask = MCH.app.ask || (async (q) => window.confirm(q));
    if (!await ask('Clear every alert in the feed? This cannot be undone. Your numbers for today stay.', 'Clear')) return;
    list = [];
    openGroups.clear();
    save();
    draw(true);
    if (MCH.app.toast) MCH.app.toast('Activity cleared');
  }
  function pullOut() {
    const w = window.open('activity.html', 'mchActivity', 'popup,width=420,height=720');
    MCH.app.toast(w ? 'Activity is in its own window. To keep it in OBS, use Docks > Multi Chat Hub Activity.' : 'In OBS, open the Docks menu and tick Multi Chat Hub Activity.');
  }
  // Another window changed the saved feed.
  let newest = '';
  function sync() {
    if (!alone) return;
    const now = read();
    if (JSON.stringify(now.slice(0, 20)) === JSON.stringify(list.slice(0, 20)) && now.length === list.length) return;
    const top = now[0] ? now[0].at + now[0].who : '';
    if (newest && top !== newest && now[0] && wantsSound(now[0])) ring(now[0]); // the pulled-out window plays the sound instead
    newest = top;
    list = now;
    draw(true);
  }
  addEventListener('storage', (e) => {
    if (e.key !== store()) return;
    if (alone) sync();
    else if (e.newValue === '[]') { clearTimeout(saveTimer); list = []; draw(true); } // cleared from the other window
  });

  /* ---------- settings ---------- */

  // Each kind: on or off, its sound, its volume and a test button. For all platforms, or one platform on its own.
  function soundPanel(after) {
    const S = settings.actSounds, save3 = () => { MCH.saveSettings(); drawn = ''; after(); };
    const master = el('input', { type: 'checkbox', checked: settings.actSound, class: 'sw' });
    master.addEventListener('change', () => { settings.actSound = master.checked; save3(); });
    const vol = el('input', { type: 'range', min: 0, max: 100, value: settings.actVolume, 'aria-label': 'All sounds volume' });
    vol.addEventListener('change', () => { settings.actVolume = Number(vol.value); MCH.saveSettings(); play(); });
    const fors = ['all', ...new Set([...yours(), ...(soundFor === 'all' ? [] : [soundFor])])].map((p) => { const on = soundFor === p, b = el('button', { type: 'button', class: 'actPlat' + (p === 'all' ? ' all' : '') + (on ? ' sel' : ''), style: p === 'all' ? '' : '--c:' + COLOR[p], on: { click: () => { soundFor = p; drawn = ''; after(); } } }, p === 'all' ? '' : el('span', { class: 'actMk' }, logo(p)), el('span', { class: 'nm' }, p === 'all' ? 'All platforms' : PNAME[p])); b.setAttribute('aria-pressed', String(on)); return b; });
    const kinds = soundFor === 'all' ? Object.keys(KINDS) : SENDS[soundFor];
    const rows = kinds.map((k) => {
      const name = CHIP[k], own = soundFor === 'all' || S[soundFor][k].tone !== 'same', cur = soundOf(soundFor, k);
      const mine = () => { if (soundFor === 'all') return S.all[k]; const o = S[soundFor][k]; if (o.tone === 'same') Object.assign(o, S.all[k]); return o; };
      const sw = el('input', { type: 'checkbox', class: 'sw', checked: cur.on, 'aria-label': name + ' sound on' });
      sw.addEventListener('change', () => { mine().on = sw.checked; save3(); });
      const pickT = el('select', { 'aria-label': name + ' sound' }, ...(soundFor === 'all' ? [] : [el('option', { value: 'same', selected: !own }, 'Same as All')]), ...Object.entries(TONE_NAMES).map(([v, t]) => el('option', { value: v, selected: own && cur.tone === v }, t)));
      pickT.addEventListener('change', () => { if (pickT.value === 'same') S[soundFor][k].tone = 'same'; else { mine().tone = pickT.value; tone(pickT.value, soundOf(soundFor, k).vol); } save3(); });
      const v = el('input', { type: 'range', min: 0, max: 100, value: cur.vol, 'aria-label': name + ' volume' });
      v.addEventListener('change', () => { mine().vol = Number(v.value); save3(); const c = soundOf(soundFor, k); tone(c.tone, c.vol); });
      return el('div', { class: 'actSRow' + (cur.on ? '' : ' off') }, MCH.icon(KINDS[k][0]), el('label', { class: 'nm' }, sw, name), pickT, v,
        el('button', { type: 'button', class: 'actTool', 'aria-label': 'Play the ' + name + ' sound', on: { click: () => { const c = soundOf(soundFor, k); tone(c.tone, c.vol); } } }, MCH.icon('play')));
    });
    return [el('label', { class: 'actSMaster' }, master, el('b', {}, 'Play sounds'), el('span', { class: 'dim' }, 'All sounds'), vol),
      el('p', { class: 'dim' }, 'Each kind gets its own sound. Pick a platform to give it its own.'), el('div', { class: 'actFor' }, ...fors), ...rows,
      el('p', { class: 'dim actSNote' }, 'Big gifts play the long sound from Gift alerts. Only you hear these. Nothing goes on stream.')];
  }
  function settingsSection() {
    const save2 = () => { MCH.saveSettings(); drawn = ''; draw(true); };
    const check = (t, key, note) => { const c = el('input', { type: 'checkbox', checked: !!settings[key] }); c.addEventListener('change', () => { settings[key] = c.checked; save2(); }); return el('label', { class: 'check' }, c, el('span', {}, t, note ? el('small', { class: 'dim' }, note) : '')); };
    const pickLook = (v, t, n) => { const on = settings.actLook === v, b = el('button', { type: 'button', class: 'layPick' + (on ? ' sel' : ''), on: { click: () => { settings.actLook = v; save2(); renderPanel(); } } }, el('span', { class: 'layDot' }), el('span', {}, el('b', {}, t), el('small', {}, n))); b.setAttribute('aria-pressed', String(on)); return b; };
    const select = (label, key, opts, after) => { const s2 = el('select', { 'aria-label': label }, ...Object.entries(opts).map(([v, t]) => el('option', { value: v, selected: String(settings[key]) === v }, t))); s2.addEventListener('change', () => { settings[key] = /^\d+$/.test(s2.value) ? Number(s2.value) : s2.value; save2(); if (after) after(); }); return el('label', { class: 'pickRow' }, el('span', {}, label), s2); };
    const num = (label, k) => { const i = el('input', { type: 'number', min: 0, max: 1000000, value: settings.actBig[k], 'aria-label': label, class: 'numBox' }); i.addEventListener('change', () => { const v = Math.max(0, Math.round(Number(i.value) || 0)); settings.actBig[k] = v; i.value = v; save2(); }); return el('label', { class: 'numRow' }, el('span', {}, label), i); };
    const look = section('Activity look', pickLook('cards', 'Cards', 'Big rows with the amount on the right and quick buttons'), pickLook('compact', 'Compact list', 'One line each, fits the most'), pickLook('big', 'Big alerts only', 'Only gifts, subs and raids over your limits below'),
      check('Today’s totals at the top', 'actTotals'), check('Top supporters (3 people)', 'actTop'), check('Group follows that come in together', 'actGroup', 'Within 2 minutes, as one row'), check('Mark new ones with NEW', 'actNew'),
      select('Newest', 'actOrder', { top: 'At the top', bottom: 'At the bottom' }),
      check('Platform tabs at the top', 'actPlatTabs', 'All, Twitch, TikTok, Kick and YouTube, to split Activity up by platform.'),
      select('Filters', 'actMulti', { many: 'Click several to combine them', one: 'One at a time' }),
      check('Theme light shows through Activity', 'actLight', 'With a moving theme, its light and effects show behind Activity too.'), ...(alone ? [] : [check('Show these in chat too', 'eventsInChat', 'Not while Activity is beside chat or pulled out, so alerts stay in one place.'), check('Show Activity beside chat', 'split')]));
    const plats = yours();
    const grid = el('table', { class: 'actGrid' }, el('tr', {}, el('th', {}, 'Show'), ...plats.map((p) => el('th', { title: MCH.look.platforms[p] }, logo(p)))), ...Object.entries(KINDS).map(([k, [, name]]) => el('tr', {}, el('td', {}, name), ...plats.map((p) => {
      if (!SENDS[p].includes(k)) return el('td', { class: 'dim', title: MCH.look.platforms[p] + ' does not send this' }, '–');
      const c = el('input', { type: 'checkbox', checked: !settings.actOff.includes(p + '.' + k), 'aria-label': name + ' on ' + MCH.look.platforms[p] });
      c.addEventListener('change', () => { settings.actOff = settings.actOff.filter((x) => x !== p + '.' + k).concat(c.checked ? [] : [p + '.' + k]); save2(); });
      return el('td', {}, c);
    }))));
    const what = section('What shows, per platform', grid, el('p', { class: 'dim' }, 'A dash means that platform does not send it.'));
    const bigS = section('Big alerts', el('p', { class: 'dim' }, 'These get the purple glow, and the sound if it is on.'), num('Bits, at least', 'bits'), num('TikTok diamonds, at least', 'diamonds'), num('Gifted subs, at least', 'gifted'), num('Raid viewers, at least', 'raid'), num('Super Chat, at least ($)', 'money'),
      (() => { const c = el('input', { type: 'checkbox', checked: settings.actBig.subs }); c.addEventListener('change', () => { settings.actBig.subs = c.checked; save2(); }); return el('label', { class: 'check' }, c, 'Every new sub is big'); })());
    const txt = el('input', { type: 'text', value: settings.actThankText, maxLength: 300, 'aria-label': 'Thank you message', spellcheck: true });
    txt.addEventListener('change', () => { settings.actThankText = txt.value.trim() || MCH.look.defaults.actThankText; txt.value = settings.actThankText; save2(); });
    const quick = section('Quick buttons', check('Thank', 'actThank'), txt, el('p', { class: 'dim' }, '{name} and {thing} fill themselves in. It goes to the chat it came from. TikTok, Kick and YouTube cannot be typed into, so Thank copies it instead.'), check('Shout out (Twitch raids)', 'actShout'), check('Ask before sending', 'actAsk'));
    const sound = section('Sound', ...soundPanel(() => renderPanel()));
    const keepS = section('Keep and clear', select('Keep alerts for', 'actDays', { 1: '1 day', 3: '3 days', 7: '7 days', 14: '14 days', 30: '30 days' }),
      el('div', { class: 'row left' }, el('button', { type: 'button', class: 'danger', on: { click: async () => { if (MCH.app.ask && !await MCH.app.ask('Clear every alert in the feed? This cannot be undone.', 'Clear')) return; list = []; save(); draw(true); renderPanel(); } } }, 'Clear the feed')),
      el('p', { class: 'dim' }, 'Kept on this PC only. Twitch needs a sign-in from 0.10.0 or newer for all of these.'));
    return alone ? el('div', { class: 'actSettings' }, look, what, bigS, quick, sound, keepS) : [look, what, bigS, quick, sound, keepS];
  }
  list = read();
  MCH.activity = { tone, add, draw, reset, settingsSection, KINDS, sync, play, isBig, supporters, seen: () => draw(true) };
  setInterval(() => { if (!view.hidden) draw(); }, 5000);
  // Slimmer top when short on room, with a little give so it does not flip back and forth.
  function snug() {
    const h = view.clientHeight, has = (c) => view.classList.contains(c);
    view.classList.toggle('tight', has('tight') ? h < 580 : h < 540);
    view.classList.toggle('tighter', has('tighter') ? h < 400 : h < 360);
  }
  new ResizeObserver(snug).observe(view);
  document.addEventListener('click', (e) => { if (moreOpen && !e.target.closest('.actMore')) { moreOpen = false; draw(true); } });
  draw();
})();
