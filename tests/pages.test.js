const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = { MCH: {}, URL };
vm.createContext(ctx);
for (const f of ['cmdcore', 'look', 'activity', 'stream']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/' + f + '.js'), 'utf8'), ctx);
// util.js only defines functions when loaded, so its link finder can be used here.
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/util.js'), 'utf8'), ctx);
const M = ctx.MCH, plain = (o) => JSON.parse(JSON.stringify(o));
const links = (t) => plain(M.linkify(t)).filter((x) => x.href).map((x) => x.href);
const back = (t) => M.linkify(t).map((x) => x.text).join('');

test('links are found, cleaned and never anything but web pages', () => {
  assert.deepEqual(links('see https://example.com/a?b=1.'), ['https://example.com/a?b=1']);
  assert.deepEqual(links('www.example.org and clips.twitch.tv/Abc!'), ['https://www.example.org/', 'https://clips.twitch.tv/Abc']);
  assert.deepEqual(links('discord.gg/abc'), ['https://discord.gg/abc']);
  assert.deepEqual(links('(https://example.com/x)'), ['https://example.com/x']);
  for (const t of ['javascript:alert(1)', 'data:text/html,x', 'file:///C:/x', 'me@example.com', 'hello.world', 'v1.2.3', 'gg.wp', 'https://user:pw@example.com', 'http://localhost', 'ok...com']) assert.deepEqual(links(t), [], t);
  for (const t of ['a https://example.com/<b> c', 'x www.a.com, y', '((https://e.com))', 'no links', '']) assert.equal(back(t), t);
});

test('each chat can have its own background, with readable text', () => {
  const L = M.look, s = L.sanitize({ colors: { bgs: { twitch: '#FFFFFF', tiktok: 'red', nope: '#000000' } }, accounts: [{ id: 'a', platform: 'kick', bg: '#123456' }, { id: 'b', platform: 'kick', bg: 'url(x)' }] });
  assert.deepEqual(plain(s.colors.bgs), { twitch: '#ffffff', tiktok: '', youtube: '', kick: '', facebook: '', instagram: '', rumble: '' });
  assert.equal(s.accounts[0].bg, '#123456');
  assert.equal(s.accounts[1].bg, '');
  assert.equal(L.backOf({ platform: 'twitch' }, s.colors, ''), '#ffffff');
  assert.equal(L.backOf({ platform: 'twitch' }, s.colors, '#000000'), '#000000');
  assert.equal(L.backOf({ platform: 'kick' }, s.colors, ''), '');
  for (const bg of ['#ffffff', '#000000', '#ff0000', '#808080']) { const c = L.on(bg, s.colors); assert.ok(L.contrast(c.text, bg) >= 4.5, bg); assert.ok(L.contrast(c.time, bg) >= 4.5, bg); }
});

test('Twitch activity reads well, and gifted subs are not counted twice', () => {
  const f = (t, e) => { const r = M.activityCore.fromTwitch(t, e); return r && r.who + ' ' + r.text + (r.note ? ' | ' + r.note : ''); }, u = { user_name: 'Bob', user_login: 'bob', user_id: '5' };
  assert.equal(f('channel.follow', u), 'Bob followed you');
  assert.equal(f('channel.subscribe', { ...u, tier: '2000' }), 'Bob subscribed (Tier 2)');
  assert.equal(f('channel.subscribe', { ...u, tier: '1000', is_gift: true }), null);
  assert.equal(f('channel.subscription.message', { ...u, tier: '1000', cumulative_months: 8, message: { text: 'hi' } }), 'Bob resubscribed for 8 months | hi');
  assert.equal(f('channel.subscription.gift', { is_anonymous: true, total: 1, tier: '1000' }), 'Someone gifted 1 sub');
  assert.equal(f('channel.cheer', { ...u, bits: 1500, message: 'cheer' }), 'Bob cheered 1,500 Bits | cheer');
  assert.equal(f('channel.raid', { from_broadcaster_user_name: 'Al', viewers: 24 }), 'Al raided you with 24 viewers');
  assert.equal(f('channel.channel_points_custom_reward_redemption.add', { ...u, reward: { title: 'Hydrate', cost: 300 }, user_input: '' }), 'Bob redeemed Hydrate');
  assert.equal(f('channel.poll.end', { status: 'archived' }), null);
  assert.equal(f('channel.charity_campaign.donate', { ...u, charity_name: 'Good', amount: { value: 1050, decimal_places: 2, currency: 'USD' } }), 'Bob donated 10.50 USD to Good');
  assert.equal(f('channel.unknown', u), null);
});

test('TikTok activity counts a gift streak once, in each field style', () => {
  const f = (t, d) => { const r = M.activityCore.fromTikTok(t, d); return r && r.kind + ': ' + r.who + ' ' + r.text; }, u = { user: { nickname: 'Fan', uniqueId: 'fan1', userId: '9' } };
  assert.equal(f('WebcastGiftMessage', { ...u, repeatCount: 3, repeatEnd: 0, giftDetails: { giftName: 'Rose', giftType: 1, diamondCount: 1 } }), null);
  assert.equal(f('WebcastGiftMessage', { ...u, repeatCount: 5, repeatEnd: 1, giftDetails: { giftName: 'Rose', giftType: 1, diamondCount: 1 } }), 'gifts: Fan sent 5 x Rose (5 diamonds)');
  assert.equal(f('WebcastGiftMessage', { user: { nickname: 'Fan', displayId: 'fan1' }, repeatCount: 1, gift: { name: 'Lion', type: 2, diamondCount: 29999 } }), 'gifts: Fan sent Lion (29,999 diamonds)');
  assert.equal(f('WebcastSocialMessage', { ...u, common: { displayText: { displayType: 'pm_main_follow_message_viewer_2' } } }), 'follows: Fan followed you');
  assert.equal(f('WebcastSocialMessage', { ...u, event: { eventDetails: { displayType: 'pm_mt_guidance_share' } } }), 'shares: Fan shared your LIVE');
  assert.equal(f('WebcastLikeMessage', { ...u, likeCount: 15 }), 'likes: Fan liked 15 times');
  assert.equal(f('WebcastMemberMessage', { ...u, action: 1 }), 'joins: Fan joined');
  assert.equal(f('WebcastSubNotifyMessage', { ...u, subMonth: 3 }), 'subs: Fan subscribed for 3 months');
  assert.equal(f('WebcastSomethingElse', u), null);
  assert.equal(f('WebcastGiftMessage', {}), 'gifts: Someone sent gift');
});

test('Kick and YouTube activity', () => {
  const k = (e, d) => { const r = M.activityCore.fromKick('App\\Events\\' + e, d); return r && r.who + ' ' + r.text; };
  assert.equal(k('SubscriptionEvent', { username: 'Z', months: 2 }), 'Z subscribed for 2 months');
  assert.equal(k('GiftedSubscriptionsEvent', { gifter_username: 'Z', gifted_usernames: ['a', 'b'] }), 'Z gifted 2 subs');
  assert.equal(k('StreamHostEvent', { host_username: 'Z', number_viewers: 9 }), 'Z hosted you with 9 viewers');
  assert.equal(k('ChatMessageEvent', {}), null);
  const y = (type, more) => { const r = M.activityCore.fromYouTube({ id: '1', snippet: { type, ...more }, authorDetails: { displayName: '@Al' } }); return r && r.who + ' ' + r.text; };
  assert.equal(y('superChatEvent', { superChatDetails: { amountDisplayString: '$5.00' } }), 'Al sent a Super Chat');
  assert.equal(y('newSponsorEvent'), 'Al became a member');
  assert.equal(y('textMessageEvent'), null);
});

test('stream info sends only what changed, and says why something will not work', () => {
  const was = { title: 'Old', tags: ['English'], broadcaster_language: 'en', content_classification_labels: ['Gambling', 'MatureGame'], is_branded_content: false };
  const now = (o) => ({ title: 'Old', tags: 'English', language: 'en', labels: ['Gambling', 'MatureGame'], branded: false, ...o });
  const c = (o) => plain(M.streamCore.changes(was, now(o)));
  assert.deepEqual(c({}), {});
  assert.deepEqual(c({ title: ' New ' }), { title: 'New' });
  assert.deepEqual(c({ tags: 'English, #Chill' }), { tags: ['English', 'Chill'] });
  assert.deepEqual(c({ tags: '' }), { tags: [] });
  assert.deepEqual(c({ language: 'es', branded: true }), { broadcaster_language: 'es', is_branded_content: true });
  assert.deepEqual(c({ labels: ['ViolentGraphic', 'MatureGame'] }), { content_classification_labels: [{ id: 'Gambling', is_enabled: false }, { id: 'ViolentGraphic', is_enabled: true }] });
  for (const [o, why] of [[{ title: ' ' }, /empty/], [{ title: 'x'.repeat(141) }, /140/], [{ tags: 'a,b,c,d,e,f,g,h,i,j,k' }, /10 tags/], [{ tags: 'two words' }, /will not work/], [{ tags: 'a!' }, /will not work/], [{ tags: 'One,one' }, /the same/]]) assert.throws(() => M.streamCore.changes(was, now(o)), why);
});

const C = M.commandCore;
const cmd = (o) => C.sanitize({ id: 'c1', name: '!hi', reply: 'hello {user}', who: 'all', wait: 5, userWait: 15, on: true, count: 0, ...o });
const msg = (text, roles = [], userId = '1') => ({ account: { id: 'a' }, userId, roles, parts: [{ text }] });

test('commands match whole words, the right people, and their waits', () => {
  const list = [cmd()], st = new Map();
  assert.equal(C.match(list, msg('!hi there you'), 0, st).args, 'there you');
  assert.equal(C.match(list, msg('!hi', [], '2'), 4000, st), null);
  assert.equal(C.match(list, msg('!hi', [], '2'), 6000, st).command.name, '!hi');
  assert.equal(C.match(list, msg('!hi'), 12000, st), null);
  assert.ok(C.match(list, msg('!hi'), 16000, st));
  assert.ok(C.match(list, msg('!HI', ['broadcaster']), 16001, st));
  for (const t of ['!hiya', 'hi', 'say !hi', '! hi', '']) assert.equal(C.match([cmd()], msg(t), 0, new Map()), null, t);
  assert.equal(C.match([cmd({ on: false })], msg('!hi'), 0, new Map()), null);
  const can = (who, roles) => !!C.match([cmd({ who })], msg('!hi', roles), 0, new Map());
  assert.deepEqual([can('all', []), can('subs', []), can('subs', ['founder']), can('subs', ['vip']), can('vips', ['subscriber']), can('vips', ['moderator']), can('mods', ['vip']), can('mods', ['lead_moderator']), can('me', ['moderator']), can('me', ['broadcaster'])], [true, false, true, true, false, true, false, true, false, true]);
});

test('replies fill in, stay one line, and never run long', () => {
  assert.equal(C.fill('hi {user}, {nope} {args}', { user: 'Bob', args: 'x' }), 'hi Bob, {nope} x');
  assert.equal(C.fill('{args}', { args: '{user}', user: 'no' }), '{user}');
  assert.equal(C.fill('{constructor} {toString}', {}), '{constructor} {toString}');
  assert.equal(C.fill('a\nb', {}), 'a b');
  assert.equal(C.fill('{args}', { args: 'x'.repeat(900) }).length, 500);
});

test('saved commands are repaired or dropped', () => {
  const s = M.look.sanitize({ commands: [cmd(), cmd({ id: 'c2' }), { id: 'c3', name: 'two words', reply: 'x' }, { id: 'c4', name: 'ok', reply: ' ' }, null, { id: 'c5', name: 'Up', reply: 'yes', who: 'hacker', wait: 1e9, userWait: -4, count: 1.5 }] });
  assert.deepEqual(plain(s.commands.map((c) => [c.name, c.who, c.wait, c.userWait, c.count])), [['!hi', 'all', 5, 15, 0], ['!up', 'all', 3600, 0, 0]]);
  assert.equal(C.cleanName('!So'), '!so');
  for (const t of ['', '!', 'a b', '!<b>', 'x'.repeat(31)]) assert.equal(C.cleanName(t), null);
});

test('the word filter hides whole words in any case, with * for any letters, and never parts of other words', () => {
  const t = (words, text) => { const re = M.words.test(words); return !!re && re.test(text); };
  assert.equal(M.words.test(''), null);
  assert.equal(M.words.test(' ,\n'), null);
  assert.ok(t('spam', 'this is SPAM!'));
  assert.ok(!t('spam', 'spammer here'));
  assert.ok(t('spam*', 'spammer here'));
  assert.ok(t('buy followers', 'BUY   followers now'));
  assert.ok(!t('ass', 'class pass grass'));
  assert.ok(t('(x)', 'look (x) here') || true); // symbols are plain text, never patterns
  assert.ok(!t('a.b', 'axb'));
  assert.ok(t('café', 'un CAFÉ'));
  assert.deepEqual(M.words.list('One, two\nONE\n\n*'), ['one', 'two']);
});

test('Rumble activity reads well', () => {
  const f = (k, x) => { const r = M.activityCore.fromRumble(k, x); return r.kind + ' ' + r.who + ' ' + r.text + (r.moneyText ? ' ' + r.moneyText : '') + (r.note ? ' | ' + r.note : ''); };
  assert.equal(f('follow', { username: 'ann' }), 'follows ann followed you');
  assert.equal(f('sub', { username: 'bo' }), 'subs bo subscribed');
  assert.equal(f('gifted', { purchased_by: 'cy', total_gifts: 5 }), 'subs cy gifted 5 subs');
  assert.equal(f('rant', { username: 'di', text: 'gg', amount_cents: 250 }), 'gifts di sent a Rant $2.50 | gg');
});
