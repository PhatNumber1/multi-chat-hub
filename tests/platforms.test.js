const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// A pretend browser: scripted fetch replies, sockets the test drives, and a clock that only moves by hand.
function world(reply) {
  const w = { calls: [], sockets: [], timers: new Map(), events: [], n: 0 };
  class Sock {
    constructor(url) { this.url = url; this.sent = []; this.readyState = 1; w.sockets.push(this); }
    send(t) { this.sent.push(JSON.parse(t)); }
    close() { this.readyState = 3; }
    push(o) { this.onmessage({ data: typeof o === 'string' ? o : JSON.stringify(o) }); }
  }
  const ctx = {
    MCH: { kickChatKey: 'KEY' }, URL, URLSearchParams, WebSocket: Sock,
    setTimeout: (fn, ms) => { w.timers.set(++w.n, { fn, ms }); return w.n; }, clearTimeout: (id) => w.timers.delete(id),
    fetch: async (url, o) => { w.calls.push({ url, o }); const [status, body] = reply(new URL(url), w); if (status === 0) throw new TypeError('offline'); return { ok: status < 300, status, json: async () => body }; },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/platforms.js'), 'utf8'), ctx);
  w.P = ctx.MCH.platforms;
  w.ctx = ctx;
  w.emit = (e, d) => w.events.push([e, d]);
  w.of = (e) => w.events.filter((x) => x[0] === e).map((x) => x[1]);
  w.fire = async (ms) => { for (const [id, t] of [...w.timers]) if (t.ms === ms) { w.timers.delete(id); t.fn(); } await w.settle(); };
  w.settle = () => new Promise((r) => setImmediate(() => setImmediate(r)));
  return w;
}
const waits = (w) => [...w.timers.values()].map((t) => t.ms);

test('names, links and IDs are understood, and nonsense is refused', () => {
  const { clean, youtubeTarget, linkUrl } = world(() => [200, {}]).P;
  for (const t of ['xqc', '@xqc', 'https://kick.com/xqc', 'kick.com/xqc?a=1']) assert.equal(clean('kick', t), 'xqc');
  for (const t of ['Some.User', '@Some.User', 'https://www.tiktok.com/@Some.User/live']) assert.equal(clean('tiktok', t), 'Some.User');
  for (const t of ['', 'two words', 'a/b', '<script>']) { assert.equal(clean('kick', t), null); assert.equal(clean('tiktok', t), null); }
  assert.equal(clean('youtube', 'https://www.youtube.com/@Some.Name/streams'), '@Some.Name');
  assert.equal(clean('youtube', 'https://www.youtube.com/watch?v=abcdefghijk&t=1'), 'https://youtu.be/abcdefghijk');
  assert.equal(clean('youtube', 'https://www.youtube.com/live/abcdefghijk'), 'https://youtu.be/abcdefghijk');
  assert.equal(youtubeTarget('UC' + 'a'.repeat(22)).channel, 'UC' + 'a'.repeat(22));
  assert.equal(youtubeTarget('https://www.youtube.com/channel/UC' + 'a'.repeat(22)).channel, 'UC' + 'a'.repeat(22));
  assert.equal(clean('youtube', ''), null);
  assert.equal(linkUrl('x', '@me.too'), 'https://x.com/me.too');
  assert.equal(clean('instagram', 'https://www.instagram.com/me.too/'), 'me.too');
  assert.equal(clean('facebook', 'My Cool Page'), 'My Cool Page');
  assert.equal(clean('facebook', 'https://www.facebook.com/mycoolpage'), 'mycoolpage');
  assert.equal(clean('rumble', 'https://rumble.com/c/Some-One'), 'Some-One');
  assert.equal(clean('rumble', 'two words'), null);
  assert.equal(linkUrl('other', 'me'), null);
  assert.equal(linkUrl('other', 'javascript:alert(1)'), null);
  assert.equal(linkUrl('other', 'http://plain.example'), null);
});

const kickReply = (u) => (u.hostname === 'kick.com' ? [200, { id: 1, user: { username: 'Some_One' }, chatroom: { id: 668 }, livestream: { is_live: true, viewer_count: 12 } }] : [500, {}]);
test('Kick joins the chat room, reads messages once, and removes deleted ones', async () => {
  const w = world(kickReply), a = new w.P.KickAccount({ id: 'k', platform: 'kick', channel: 'Some_One' }, w.emit);
  a.start();
  await w.settle();
  assert.equal(w.calls[0].url, 'https://kick.com/api/v2/channels/some-one');
  assert.equal(a.viewers, 12);
  const s = w.sockets[0];
  assert.match(s.url, /\/app\/KEY\?/);
  s.push({ event: 'pusher:connection_established', data: '{}' });
  assert.equal(s.sent[0].data.channel, 'chatrooms.668.v2');
  s.push({ event: 'pusher_internal:subscription_succeeded', data: '{}' });
  assert.equal(a.status, 'ok');
  const msg = { id: 'm1', content: 'hi [emote:37226:KEKW]!', type: 'reply', created_at: '2026-11-25T14:11:18+00:00', sender: { id: 5, username: 'Vip_Guy', slug: 'vip-guy', identity: { color: '#FFAE76', badges: [{ type: 'moderator' }] } }, metadata: { original_sender: { username: 'Bob' }, original_message: { content: 'yo [emote:1:LUL]' } } };
  for (let i = 0; i < 2; i++) s.push({ event: 'App\\Events\\ChatMessageEvent', data: JSON.stringify(msg) });
  const [m] = w.of('message');
  assert.equal(w.of('message').length, 1);
  assert.equal(m.name, 'Vip_Guy');
  assert.equal(m.login, 'vip_guy');
  assert.equal(a.profileUrl(m.login), 'https://kick.com/vip-guy');
  assert.equal(m.userId, '5');
  assert.equal(m.roles[0], 'moderator');
  assert.equal(m.parts.map((p) => p.text).join('|'), 'hi |KEKW|!');
  assert.equal(m.parts[1].img, 'https://files.kick.com/emotes/37226/fullsize');
  assert.equal(m.replyTo.text, 'yo LUL');
  s.push({ event: 'App\\Events\\MessageDeletedEvent', data: JSON.stringify({ message: { id: 'm1' } }) });
  s.push({ event: 'App\\Events\\UserBannedEvent', data: JSON.stringify({ user: { id: 5 } }) });
  s.push({ event: 'App\\Events\\ChatroomClearEvent', data: '{}' });
  s.push('not json');
  assert.equal(w.of('remove').map((r) => r.id || r.userId || r.all).join(), 'm1,5,true');
  s.push({ event: 'pusher:ping', data: '{}' });
  assert.equal(s.sent.at(-1).event, 'pusher:pong');
});

test('Kick reconnects after a drop, and says so when Kick changes its key', async () => {
  const w = world(kickReply), a = new w.P.KickAccount({ id: 'k', platform: 'kick', channel: 'x' }, w.emit);
  a.start();
  await w.settle();
  w.sockets[0].onclose({});
  assert.equal(a.status, 'reconnecting');
  [...w.timers.values()].find((t) => t.ms >= 2000 && t.ms < 3000).fn();
  assert.equal(w.sockets.length, 2);
  w.sockets[1].push({ event: 'pusher:error', data: { code: 4001, message: 'no' } });
  assert.equal(a.status, 'error');
  assert.match(a.note, /Update Multi Chat Hub/);
  // The half-open connection's own watchdog must not hide the reason.
  for (const t of [...w.timers.values()].filter((x) => x.ms === 150000)) t.fn();
  assert.equal(a.status, 'error');
});

test('Kick: an unknown name is an error, and no network is a retry', async () => {
  let mode = 404;
  const w = world(() => [mode, {}]), a = new w.P.KickAccount({ id: 'k', platform: 'kick', channel: 'x' }, w.emit);
  a.start();
  await w.settle();
  assert.equal(a.status, 'error');
  assert.equal(w.timers.size, 0);
  mode = 0;
  a.find();
  await w.settle();
  assert.equal(a.status, 'reconnecting');
  assert.equal(w.timers.size, 1);
});

function ytReply(state) {
  return (u) => {
    if (state.error) return state.error;
    const p = u.pathname.split('/v3/')[1];
    if (p === 'channels') return [200, { items: [{ snippet: { title: 'My Channel' }, contentDetails: { relatedPlaylists: { uploads: 'UU1' } } }] }];
    if (p === 'playlistItems') return [200, { items: [{ contentDetails: { videoId: 'old' } }, { contentDetails: { videoId: 'now' } }] }];
    if (p === 'videos') return [200, { items: state.live ? [{ id: 'old', snippet: {}, liveStreamingDetails: { actualEndTime: 'x' } }, { id: 'now', snippet: { channelTitle: 'My Channel' }, liveStreamingDetails: { activeLiveChatId: 'CHAT', actualStartTime: 'x', concurrentViewers: '34' } }] : [] }];
    return state.chatError || [200, { nextPageToken: 'P' + ++state.page, pollingIntervalMillis: 3000, offlineAt: state.off, items: state.items }];
  };
}
const ytItem = (id, type, text) => ({ id, snippet: { type, publishedAt: '2026-11-25T00:00:00Z', displayMessage: text, userBannedDetails: { bannedUserDetails: { channelId: 'UCbad' } } }, authorDetails: { channelId: 'UC9', displayName: '@Mod.Person', isChatModerator: true } });
const yt = (w, ch = '@me') => new w.P.YouTubeAccount({ id: 'y', platform: 'youtube', channel: ch, every: 10 }, w.emit, 'SECRET');

test('YouTube finds the live chat, keeps the key out of the address, and reads each message once', async () => {
  const st = { live: true, page: 0, items: [ytItem('1', 'textMessageEvent', 'hello'), ytItem('2', 'superChatEvent', '$5 from x'), ytItem('3', 'userBannedEvent', 'gone'), ytItem('4', 'tombstone')] };
  const w = world(ytReply(st)), a = yt(w);
  a.start();
  await w.settle();
  assert.equal(a.name, 'My Channel');
  assert.equal(a.viewers, 34);
  assert.equal(a.status, 'ok');
  assert.ok(w.calls.every((c) => !c.url.includes('SECRET') && c.o.headers['X-Goog-Api-Key'] === 'SECRET'));
  assert.equal(w.of('message').map((m) => m.parts[0].text).join('|'), 'hello|$5 from x');
  assert.equal(w.of('message')[0].name, 'Mod.Person');
  assert.equal(w.of('message')[0].roles.join(), 'moderator');
  assert.equal(w.of('remove').map((r) => r.userId || r.id).join(), 'UCbad,4');
  assert.ok(waits(w).includes(10000), 'waits for the chosen pace, not a faster one');
  await w.fire(10000);
  assert.equal(w.of('message').length, 2);
  assert.match(w.calls.at(-1).url, /pageToken=P1/);
});

test('YouTube waits while not live, and goes back to waiting when the stream ends', async () => {
  const st = { live: false, page: 0, items: [] }, w = world(ytReply(st)), a = yt(w);
  a.start();
  await w.settle();
  assert.match(a.note, /Not live/);
  assert.equal(a.viewers, null);
  st.live = true;
  await w.fire(120000);
  assert.equal(a.viewers, 34);
  assert.equal(w.calls.filter((c) => c.url.includes('/channels')).length, 1, 'the channel is looked up once');
  st.chatError = [403, { error: { message: 'ended', errors: [{ reason: 'liveChatEnded' }] } }];
  await w.fire(10000);
  assert.equal(a.viewers, null);
  assert.match(a.note, /Not live/);
  assert.equal(waits(w).join(), '120000');
});

test('YouTube says when the key is wrong or the daily limit is used up', async () => {
  const st = { error: [400, { error: { message: 'API key not valid. Please pass a valid API key.', errors: [{ reason: 'badRequest' }] } }] };
  let w = world(ytReply(st)), a = yt(w);
  a.start();
  await w.settle();
  assert.match(a.note, /did not accept the key/);
  assert.equal(w.timers.size, 0);
  st.error = [403, { error: { message: 'over', errors: [{ reason: 'quotaExceeded' }] } }];
  w = world(ytReply(st));
  a = yt(w);
  a.start();
  await w.settle();
  assert.match(a.note, /daily limit/);
  assert.equal(waits(w).join(), '1800000');
});

test('YouTube keeps reading the same chat after a short network loss', async () => {
  const st = { live: true, page: 0, items: [] }, w = world(ytReply(st)), a = yt(w);
  a.start();
  await w.settle();
  st.error = [0];
  await w.fire(10000);
  assert.equal(a.status, 'reconnecting');
  st.error = null;
  const t = [...w.timers].find(([, x]) => x.ms >= 2000 && x.ms < 3000);
  w.timers.delete(t[0]);
  t[1].fn();
  await w.settle();
  assert.equal(a.status, 'ok');
  assert.match(w.calls.at(-1).url, /pageToken=P1/);
});

test('TikTok reads chat and viewers in either field style, and waits when not live', () => {
  const w = world(() => [500, {}]), a = new w.P.TikTokAccount({ id: 't', platform: 'tiktok', channel: 'me' }, w.emit, 'EULER');
  a.start();
  const s = w.sockets[0], u = new URL(s.url);
  assert.equal(u.host, 'ws.eulerstream.com');
  assert.equal(u.searchParams.get('uniqueId'), 'me');
  const chat = { type: 'WebcastChatMessage', data: { common: { msgId: '9' }, user: { userId: '1', uniqueId: 'Fan_1', nickname: 'A Fan' }, comment: 'hey', userIdentity: { isModeratorOfAnchor: true } } };
  s.push({ messages: [{ type: 'roomInfo', data: {} }, chat, chat, { type: 'WebcastRoomUserSeqMessage', data: { viewerCount: 77 } }, { type: 'WebcastChatMessage', data: { common: { msgId: '10' }, user: { id: '2', displayId: 'two', nickname: '' }, content: 'new style' } }] });
  assert.equal(w.of('message').map((m) => m.name + ':' + m.parts[0].text).join('|'), 'A Fan:hey|two:new style');
  assert.equal(w.of('message')[0].roles.join(), 'moderator');
  assert.equal(a.viewers, 77);
  assert.equal(a.status, 'ok');
  s.onclose({ code: 4005 });
  assert.match(a.note, /Not live/);
  assert.equal(a.viewers, null);
  assert.equal(waits(w).filter((x) => x !== 1500).join(), '180000');
});

test('TikTok stops on a refused key and backs off on the rest', () => {
  for (const [code, status, retry] of [[4401, 'error', 0], [4403, 'error', 0], [4429, 'error', 600000], [4404, 'ok', 180000], [4500, 'reconnecting', 10000], [1006, 'reconnecting', 10000]]) {
    const w = world(() => [500, {}]), a = new w.P.TikTokAccount({ id: 't', platform: 'tiktok', channel: 'me' }, w.emit, 'K');
    a.start();
    w.sockets[0].onclose({ code });
    assert.equal(a.status, status, code);
    assert.equal(waits(w).filter((x) => x !== 1500)[0] || 0, retry, code);
  }
});

test('removing an account stops everything it was doing', async () => {
  const w = world(ytReply({ live: true, page: 0, items: [] })), a = yt(w);
  a.start();
  await w.settle();
  a.stop();
  assert.equal(w.timers.size, 0);
  const n = w.events.length;
  a.setStatus('ok', 'x');
  a.message({});
  assert.equal(w.events.length, n);
});

test('TikTok profile numbers come from the streamer’s own key, and LIVE numbers are counted once', async () => {
  let status = 200;
  const w = world(() => [status, { code: status, message: 'Nope', user: { stats: { follower_count: 1200, following_count: 10, like_count: 5000, video_count: 7 } } }]);
  const a = new w.P.TikTokAccount({ id: 't', platform: 'tiktok', channel: 'me' }, w.emit, 'EULER');
  a.start();
  await w.fire(1500);
  const c = w.calls[0];
  assert.equal(c.url, 'https://tiktok.eulerstream.com/tiktok/users/me/profile');
  assert.equal(c.o.headers['x-api-key'], 'EULER');
  assert.equal([a.profile.followers, a.profile.following, a.profile.likes, a.profile.videos].join(), '1200,10,5000,7');
  assert.ok(waits(w).includes(1800000));
  a.count('WebcastRoomUserSeqMessage', { viewerCount: 5, totalUser: 40 });
  a.count('WebcastRoomUserSeqMessage', { viewerCount: 3, totalUser: 44 });
  a.count('WebcastLikeMessage', { totalLikeCount: 90 }, { kind: 'likes' });
  a.count('WebcastSocialMessage', { followCount: 1201 }, { kind: 'follows' });
  a.count('WebcastGiftMessage', {}, { kind: 'gifts', gifts: 5, coins: 25 });
  assert.equal([a.live.peak, a.live.visits, a.live.likes, a.live.follows, a.profile.followers, a.live.gifts, a.live.coins].join(), '5,44,90,1,1201,5,25');
  w.sockets[0].onclose({ code: 1006 });
  assert.equal(a.live.coins, 25); // a dropped line is the same LIVE
  w.sockets[0].onclose = null;
  a.closed(4404);
  assert.equal(a.live.coins, 0);
  status = 401;
  await a.readProfile();
  assert.match(a.profileNote, /cannot read the profile: Nope/);
  assert.equal(a.profile.followers, 1201); // the last numbers stay
  status = 429;
  await a.readProfile();
  assert.ok(waits(w).includes(3600000));
  assert.equal(w.P.tiktokProfile({ user: {} }), null);
});

test('one TikTok LIVE is followed through drops, restarts and a late start, and a new LIVE starts at zero', async () => {
  const store = {};
  const make = () => {
    const w = world(() => [200, { user: { stats: { follower_count: 100 } } }]);
    const a = new w.P.TikTokAccount({ id: 't', platform: 'tiktok', channel: 'Me' }, w.emit, 'K');
    w.ctx.localStorage = { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } };
    a.start();
    return [w, a];
  };
  const room = (id) => ({ common: { roomId: id } }), now = Math.floor(Date.now() / 1000);
  let [w, a] = make();
  w.sockets[0].push({ messages: [{ type: 'roomInfo', data: { id_str: '7001234', title: 'Hi', create_time: now - 600, user_count: 12, like_count: 400, stats: { total_user: 90 }, owner: { follow_info: { follower_count: 1500 } } } }] });
  assert.equal([a.viewers, a.live.visits, a.live.likes, a.profile.followers, a.live.start === (now - 600) * 1000].join(), '12,90,400,1500,true');
  a.count('WebcastGiftMessage', room('7001234'), { kind: 'gifts', gifts: 2, coins: 10 });
  a.count('WebcastChatMessage', room('7001234'));
  a.count('WebcastRoomUserSeqMessage', Object.assign(room('7001234'), { viewerCount: 20, totalUser: 95, ranksList: [{ coinCount: 4, user: { nickname: 'B' } }, { coinCount: 10, user: { nickname: 'Top' } }] }));
  a.count('WebcastLikeMessage', Object.assign(room('7001234'), { totalLikeCount: 390 }), { kind: 'likes' });
  assert.equal(a.live.likes, 400); // never goes down
  assert.equal(a.live.top.name + a.live.top.coins, 'Top10');
  await w.fire(3000);
  a.stop();
  [w, a] = make(); // OBS restarted in the middle
  a.count('WebcastGiftMessage', room('7001234'), { kind: 'gifts', gifts: 1, coins: 5 });
  assert.equal([a.live.gifts, a.live.coins, a.live.comments, a.live.peak, a.live.visits].join(), '3,15,1,20,95');
  a.count('WebcastChatMessage', room('8002345')); // the next LIVE
  assert.equal([a.live.room, a.live.coins, a.live.comments, a.live.likes].join(), '8002345,0,1,');
  a.count('WebcastChatMessage', room('<bad>'));
  assert.equal(a.live.room, '8002345');
});

const page = { id: '77', name: 'My Page', access_token: 'PAGE', instagram_business_account: { id: '99', username: 'me.ig' } };
test('Facebook finds the Page, its live video, and reads each comment once', async () => {
  let comments = [{ id: 'c1', message: 'hi', created_time: '2026-01-01T00:00:01+0000', from: { id: 'u1', name: 'Ann' } }];
  const w = world((u) => {
    if (u.pathname.endsWith('/me/accounts')) return [200, { data: [page] }];
    if (u.pathname.endsWith('/77/live_videos')) return [200, { data: [{ id: 'v1', live_views: 31, title: 'Hello' }] }];
    if (u.pathname.endsWith('/v1/comments')) return [200, { data: comments }];
    return [500, {}];
  });
  let kept = null;
  const a = new w.P.MetaAccount({ id: 'f', platform: 'facebook', channel: 'my page' }, w.emit, { token: 'USER', pages: [], keep: (p) => { kept = p; } });
  a.start();
  await w.settle(); await w.settle();
  assert.equal(a.status, 'ok');
  assert.equal(a.viewers, 31);
  assert.equal(a.name, 'My Page');
  assert.equal(kept[0].token, 'PAGE');
  assert.ok(w.calls.some((c) => /access_token=PAGE/.test(c.url) && /live_videos/.test(c.url)));
  assert.deepEqual(w.of('message').map((m) => m.name + ': ' + m.parts[0].text), ['Ann: hi']);
  comments = comments.concat([{ id: 'c2', message: 'yo', created_time: '2026-01-01T00:00:05+0000', from: { id: 'u2', name: 'Bo' } }]);
  await w.fire(3000);
  assert.deepEqual(w.of('message').map((m) => m.parts[0].text), ['hi', 'yo']);
});

test('Facebook keeps working on saved Page tokens when the long token runs out, and says when the token is bad', async () => {
  const w = world((u) => (u.pathname.endsWith('/me/accounts') ? [400, { error: { code: 190, message: 'expired' } }] : u.pathname.endsWith('/live_videos') ? [200, { data: [] }] : [500, {}]));
  const a = new w.P.MetaAccount({ id: 'f', platform: 'facebook', channel: 'My Page' }, w.emit, { token: 'OLD', pages: [{ id: '77', name: 'My Page', token: 'PAGE', ig: null }] });
  a.start();
  await w.settle(); await w.settle();
  assert.equal(a.status, 'ok');
  assert.match(a.note, /Not live/);
  const b = new w.P.MetaAccount({ id: 'g', platform: 'facebook', channel: 'My Page' }, w.emit, { token: 'OLD', pages: [] });
  b.start();
  await w.settle();
  assert.equal(b.status, 'error');
  assert.match(b.note, /did not accept the token/);
});

test('Instagram reads live comments through the linked Page, with no viewer count', async () => {
  const w = world((u) => {
    if (u.pathname.endsWith('/me/accounts')) return [200, { data: [page] }];
    if (u.pathname.endsWith('/99/live_media')) return [200, { data: [{ id: 'm1' }] }];
    if (u.pathname.endsWith('/m1/comments')) return [200, { data: [{ id: 'k2', text: 'second', username: 'zed', timestamp: '2026-01-01T00:00:09+0000' }, { id: 'k1', text: 'first', username: 'amy', timestamp: '2026-01-01T00:00:02+0000' }] }];
    return [500, {}];
  });
  const a = new w.P.MetaAccount({ id: 'i', platform: 'instagram', channel: '@me.ig' }, w.emit, { token: 'USER', pages: [] });
  a.start();
  await w.settle(); await w.settle();
  assert.equal(a.status, 'ok');
  assert.equal(a.viewers, null);
  assert.equal(a.noViewers, true);
  assert.deepEqual(w.of('message').map((m) => m.name + ': ' + m.parts[0].text), ['amy: first', 'zed: second']);
  assert.ok(waits(w).includes(5000));
});

test('Rumble uses the helper when Rumble blocks the dock, shows chat, and turns Rants and follows into activity', async () => {
  let data = { username: 'Me', livestreams: [{ is_live: true, watching_now: 8, chat: { recent_messages: [{ username: 'old', text: 'before', created_on: '2026-01-01T00:00:00' }], recent_rants: [] } }], followers: { recent_followers: [{ username: 'f0', followed_on: '2026-01-01T00:00:00' }] } };
  const w = world((u) => (u.hostname === 'rumble.com' ? [0] : u.hostname === '127.0.0.1' ? [200, data] : [500, {}]));
  w.ctx.MCH.activityCore = { fromRumble: (k, x) => ({ kind: k, who: x.username }) };
  const a = new w.P.RumbleAccount({ id: 'r', platform: 'rumble', channel: 'Me' }, w.emit, 'https://rumble.com/-livestream-api/get-data?key=ABCdef123_-');
  a.start();
  await w.settle(); await w.settle();
  assert.equal(a.via, 'helper');
  assert.match(w.calls.at(-1).url, /^http:\/\/127\.0\.0\.1:47823\/rumble\?key=ABCdef123_-$/);
  assert.equal(a.viewers, 8);
  assert.match(a.note, /helper/);
  assert.deepEqual(w.of('message').map((m) => m.parts[0].text), ['before']);
  assert.equal(w.of('activity').length, 0); // what was there before is not replayed
  data = JSON.parse(JSON.stringify(data));
  data.livestreams[0].chat.recent_rants = [{ username: 'rich', text: 'take my money', amount_dollars: 5, created_on: '2026-01-01T00:01:00' }];
  data.livestreams[0].chat.recent_messages.push({ username: 'rich', text: 'take my money', created_on: '2026-01-01T00:01:00' }, { username: 'ann', text: 'hello', created_on: '2026-01-01T00:01:01' });
  data.followers.recent_followers.push({ username: 'f1', followed_on: '2026-01-01T00:01:02' });
  await w.fire(4000);
  assert.deepEqual(w.of('message').map((m) => m.parts[0].text), ['before', 'take my money', 'hello']);
  assert.deepEqual(w.of('activity').map((x) => x.event.kind + ' ' + x.event.who), ['follow f1', 'rant rich']);
});

test('Rumble says what is wrong when neither way works, and refuses a bad link', async () => {
  const w = world(() => [0]);
  const a = new w.P.RumbleAccount({ id: 'r', platform: 'rumble', channel: 'Me' }, w.emit, 'ABCdef123');
  a.start();
  await w.settle();
  assert.equal(a.status, 'error');
  assert.match(a.note, /helper/);
  const b = new w.P.RumbleAccount({ id: 's', platform: 'rumble', channel: 'Me' }, w.emit, 'not a key!');
  b.start();
  assert.equal(b.status, 'error');
});
