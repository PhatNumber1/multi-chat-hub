const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = { MCH: {}, URLSearchParams };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/watch.js'), 'utf8'), ctx);
const W = ctx.MCH.watchCore;
const plain = (x) => JSON.parse(JSON.stringify(x));

test('viewer counts and live time read well', () => {
  assert.equal(W.short(96), '96');
  assert.equal(W.short(1840), '1.8K');
  assert.equal(W.short(2000), '2K');
  assert.equal(W.short(25400), '25K');
  assert.equal(W.short(1250000), '1.3M');
  assert.equal(W.short(null), '');
  const now = Date.parse('2026-12-20T12:00:00Z');
  assert.equal(W.since('2026-12-20T09:46:00Z', now), '2h 14m');
  assert.equal(W.since('2026-12-20T11:38:00Z', now), '22m');
  assert.equal(W.since('nope', now), '');
});

test('Twitch and Kick streams become one shape', () => {
  const t = plain(W.fromTwitch({ user_id: '1', user_login: 'novaplays', user_name: 'NovaPlays', title: 'ranked', game_name: 'VALORANT', viewer_count: 1840, started_at: '2026-12-20T10:00:00Z', thumbnail_url: 'https://static-cdn.jtvnw.net/previews-ttv/live_user_novaplays-{width}x{height}.jpg', is_mature: true }));
  assert.equal(t.key, 'twitch:novaplays');
  assert.equal(t.viewers, 1840);
  assert.equal(t.thumb, 'https://static-cdn.jtvnw.net/previews-ttv/live_user_novaplays-320x180.jpg');
  assert.equal(t.mature, true);
  assert.equal(W.fromTwitch(null), null);
  const k = plain(W.fromKick({ slug: 'grimmtv', user: { username: 'GrimmTV', profile_pic: 'https://files.kick.com/images/user/1/profile_image/x.webp' }, livestream: { is_live: true, viewer_count: 640, session_title: 'day 3', start_time: '2026-12-19 09:00:00', categories: [{ name: 'Just Chatting' }], thumbnail: { url: 'javascript:alert(1)' } } }, 'GrimmTV'));
  assert.equal(k.key, 'kick:grimmtv');
  assert.equal(k.viewers, 640);
  assert.equal(k.game, 'Just Chatting');
  assert.equal(k.started, '2026-12-19T09:00:00Z');
  assert.equal(k.thumb, '', 'only https pictures');
  assert.equal(W.fromKick({ slug: 'x', livestream: null }, 'x'), null);
});

test('YouTube and TikTok are live only while they really are', () => {
  const v = { id: 'abc', snippet: { title: 'painting', channelTitle: 'Studio Mia', thumbnails: { medium: { url: 'https://i.ytimg.com/vi/abc/mq.jpg' } } }, liveStreamingDetails: { actualStartTime: '2026-12-20T10:00:00Z', concurrentViewers: '410' } };
  const y = plain(W.fromYouTube(v, 'StudioMia'));
  assert.equal(y.viewers, 410);
  assert.equal(y.video, 'abc');
  assert.equal(W.fromYouTube({ ...v, liveStreamingDetails: { ...v.liveStreamingDetails, actualEndTime: 'x' } }, 'a'), null);
  assert.equal(W.fromYouTube({ ...v, liveStreamingDetails: { scheduledStartTime: 'x' } }, 'a'), null);
  const t = plain(W.fromTikTok({ code: 200, user: { unique_id: 'kayla.live', nickname: 'Kayla', room_id: '7450123456789', avatar: { medium: 'https://p16-sign.tiktokcdn-us.com/a.jpg' } } }, 'kayla.live'));
  assert.equal(t.key, 'tiktok:kayla.live');
  assert.equal(t.viewers, null);
  assert.equal(t.name, 'Kayla');
  assert.equal(t.pic, 'https://p16-sign.tiktokcdn-us.com/a.jpg');
  assert.equal(W.fromTikTok({ user: { room_id: '' } }, 'x'), null);
  assert.equal(W.fromTikTok({ user: { room_id: '0' } }, 'x'), null);
  assert.equal(W.fromTikTok(null, 'x'), null);
});

test('pinned first, then most viewers; names typed by hand are cleaned', () => {
  const l = [{ key: 'a', name: 'a', viewers: 10 }, { key: 'b', name: 'b', viewers: 500 }, { key: 'c', name: 'c', viewers: 50 }];
  assert.deepEqual(W.order(l, new Set()).map((s) => s.key), ['b', 'c', 'a']);
  assert.deepEqual(W.order(l, new Set(['a'])).map((s) => s.key), ['a', 'b', 'c']);
  assert.equal(W.cleanName('twitch', 'https://www.twitch.tv/NovaPlays/'), 'NovaPlays');
  assert.equal(W.cleanName('tiktok', 'https://www.tiktok.com/@kayla.live/live'), 'kayla.live');
  assert.equal(W.cleanName('kick', '@grimm-tv'), 'grimm-tv');
  assert.equal(W.cleanName('youtube', 'https://www.youtube.com/@StudioMia?si=x'), 'StudioMia');
  assert.equal(W.cleanName('twitch', 'no spaces please'), null);
  assert.equal(W.cleanName('nope', 'x'), null);
  assert.match(W.watchUrl({ p: 'twitch', login: 'novaplays' }), /^https:\/\/player\.twitch\.tv\/\?channel=novaplays&/);
  assert.equal(W.pageUrl({ p: 'kick', login: 'grimmtv' }), 'https://kick.com/grimmtv');
});
