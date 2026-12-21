(function () {
  'use strict';
  // The Help page: a setup checklist that ticks itself, then how everything works.
  const { el, settings } = MCH;
  const { openPage, openPanel, head, section, toast, accounts } = MCH.app;

  const LINKS = {
    twitchApps: ['Twitch developer console', 'https://dev.twitch.tv/console/apps/create'],
    activate: ['twitch.tv/activate', 'https://www.twitch.tv/activate'],
    ytApi: ['YouTube Data API v3 in Google Cloud', 'https://console.cloud.google.com/apis/library/youtube.googleapis.com'],
    ytKeys: ['Google Cloud credentials', 'https://console.cloud.google.com/apis/credentials'],
    ytDocs: ['YouTube API getting started', 'https://developers.google.com/youtube/data/getting-started'],
    euler: ['Euler Stream', 'https://www.eulerstream.com/'],
    eulerPrice: ['Euler Stream plans', 'https://www.eulerstream.com/pricing'],
    metaApps: ['Meta for Developers: your apps', 'https://developers.facebook.com/apps/'],
    metaExplorer: ['Graph API Explorer', 'https://developers.facebook.com/tools/explorer/'],
    metaDebug: ['Access Token Debugger', 'https://developers.facebook.com/tools/debug/accesstoken/'],
    igPro: ['How to switch Instagram to a professional account', 'https://help.instagram.com/502981923235522'],
    igLink: ['How to link Instagram to a Facebook Page', 'https://www.facebook.com/help/1148909221857370'],
    rumbleApi: ['Rumble Live Stream API', 'https://rumble.com/account/livestream-api'],
    obsRemote: ['OBS remote control guide', 'https://obsproject.com/kb/remote-control-guide'],
    aitum: ['Aitum', 'https://aitum.tv/'],
    releases: ['Multi Chat Hub downloads', 'https://github.com/PhatNumber1/multi-chat-hub/releases'],
    versions: ['All versions (download any of them)', 'https://github.com/PhatNumber1/multi-chat-hub#all-versions'],
    readme: ['Multi Chat Hub on GitHub', 'https://github.com/PhatNumber1/multi-chat-hub'],
    issues: ['Report a problem', 'https://github.com/PhatNumber1/multi-chat-hub/issues'],
  };
  // May open inside OBS or in the normal browser. Copy is there to choose.
  function link(id) {
    const [text, href] = LINKS[id];
    return el('span', { class: 'helpLink' }, el('a', { href, target: '_blank', rel: 'noopener' }, text),
      el('button', { type: 'button', class: 'copyBtn', 'aria-label': 'Copy the link to ' + text, on: { click: async () => toast(await MCH.copy(href) ? 'Link copied' : 'Could not copy') } }, 'Copy'));
  }
  const go = (text, fn) => el('button', { type: 'button', class: 'primary', on: { click: fn } }, text);
  const row = (...kids) => el('div', { class: 'row left' }, ...kids);
  const steps = (...list) => el('ol', { class: 'steps' }, ...list.map((s) => el('li', {}, ...[].concat(s))));
  const points = (...list) => el('ul', { class: 'steps' }, ...list.map((s) => el('li', {}, ...[].concat(s))));
  const p = (...kids) => el('p', {}, ...kids);
  const b = (t) => el('b', {}, t);
  const keyed = (icon, name, text) => el('div', { class: 'helpKey' }, MCH.icon(icon), el('span', {}, b(name), ' ', text));
  const goLive = () => openPanel('Go Live'), add = (platform) => MCH.accounts.add(platform);

  function checklist() {
    const real = settings.demo ? [] : settings.accounts, obs = MCH.live.state();
    const list = [
      ['Add a stream account', real.length > 0, 'Add account', () => add()],
      ['See one connect', real.some((c) => accounts.some((a) => a.id === c.id && a.status === 'ok' && !a.link)), 'Connections', () => MCH.conn.open()],
      ['Connect OBS for the Go Live buttons', !settings.demo && obs.state === 'ok', 'Go Live settings', goLive],
      ['Pick your look', !!settings.helpLook, 'Look settings', () => { settings.helpLook = true; MCH.saveSettings(); openPanel('Colors'); }],
    ];
    const done = list.filter((x) => x[1]).length;
    return el('div', { class: 'card' }, el('b', {}, done === list.length ? 'You are all set up.' : done + ' of ' + list.length + ' done'),
      ...list.map(([text, ok, label, fn], i) => el('div', { class: 'todo' + (ok ? ' ok' : '') }, ok ? MCH.icon('ok') : el('span', { class: 'num' }, String(i + 1)), el('span', {}, text), el('button', { type: 'button', on: { click: fn } }, label))),
      settings.demo ? el('p', { class: 'warn' }, 'Demo chat is on. Turn it off at the bottom of Settings to use your real accounts.') : '');
  }

  function page() {
    const s = (title, ...kids) => section(title, ...kids);
    return [head('Help', MCH.icon('help')),
      MCH.bot.box,
      p('Viewers never see any of this.'),
      el('h3', {}, 'Set it up'), checklist(),

      el('h3', {}, 'Step by step'),
      s('1. Connect OBS',
        p('This makes the Go Live buttons work. Connecting does not start anything.'),
        p(b('By itself: '), 'close OBS, run the installer from ', link('releases'), ' and leave ', b('Connect to OBS by itself'), ' ticked. Open OBS and the light turns green. Run it again if you ever change the WebSocket password.'),
        p(b('By hand:')),
        steps(['In OBS, open ', b('Tools > WebSocket Server Settings'), '.'],
          ['Tick ', b('Enable WebSocket server'), ' and check that ', b('Server Port'), ' is ', b('4455'), '.'],
          ['Choose ', b('Show Connect Info'), ', then ', b('Copy'), ' beside ', b('Server Password'), '.'],
          ['Open the Go Live settings with the button below, click the password box and press ', b('Ctrl+V'), '.'],
          ['Choose ', b('Connect to OBS'), '. The light turns green with a check and says ', b('Connected'), '.'],
          'Close the password window in OBS. Keep it off your stream.'),
        row(go('Open Go Live settings', goLive)), p('More: ', link('obsRemote'))),
      s('2. Add Twitch',
        steps(['Choose ', b('Add account > Twitch'), ' and ', b('Sign in to Twitch'), '.'],
          ['Open ', link('activate'), ', enter the code the dock shows and choose ', b('Authorize'), '.']),
        p('There is nothing to make or paste first. To use your own Twitch app instead, choose ', b('Use my own Client ID'), ' on the sign-in page (', link('twitchApps'), ', client type ', b('Public'), ').'),
        p(b('A second Twitch account: '), 'log in to that account in your browser first, then add Twitch again.'),
        row(go('Add Twitch', () => add('twitch')))),
      s('3. Add Kick',
        steps(['Choose ', b('Add account > Kick'), '.'], 'Type the channel name or paste its link.', 'That is all. There is no sign-in.'),
        row(go('Add Kick', () => add('kick')))),
      s('4. Add TikTok',
        p('TikTok has no chat for apps, so this uses a free outside service called Euler Stream. It is read-only.'),
        steps(['Open ', link('euler'), ' and make a free account. The free plan is called ', b('Community'), ' (', link('eulerPrice'), ').'],
          'Make an API key on its dashboard and copy it.',
          ['Choose ', b('Add account > TikTok'), ', type your TikTok name and paste the key.'],
          'Until you are live it says Not live and checks every 3 minutes. Connect now, in its settings, checks at once.'),
        row(go('Add TikTok', () => add('tiktok')))),
      s('5. Add YouTube',
        p('This uses your own free key from Google. It is read-only.'),
        steps(['Open ', link('ytApi'), '. If Google asks, make a project. Any name is fine.'],
          ['Choose ', b('Enable'), '.'],
          ['Open ', link('ytKeys'), ' and choose ', b('Create credentials > API key'), '. Copy the key.'],
          ['Do not choose ', b('Try this API'), '. It is only a help page.'],
          ['If Google offers restrictions, limit it to ', b('YouTube Data API v3'), '. Leave website restrictions off, because the dock is not a website.'],
          ['Choose ', b('Add account > YouTube'), ', type your @handle and paste the key.']),
        p('The free daily limit lasts about 5.4 hours of chat. The slider in the account’s settings makes it last longer. More: ', link('ytDocs')),
        row(go('Add YouTube', () => add('youtube')))),
      s('6. Add Facebook and Instagram',
        p('Both use one free token from your own Meta app. Only you use the app, so Meta does not need to review it. Facebook works for lives on a Facebook Page, not a personal profile. Instagram needs a professional account (Creator or Business) linked to that Page.'),
        steps(['If Instagram is personal, switch it: ', link('igPro'), '. Then link it to your Facebook Page: ', link('igLink'), '.'],
          ['Open ', link('metaApps'), ', choose ', b('Create app'), ', and pick ', b('Other'), ' then ', b('Business'), '. Any name is fine.'],
          ['Open ', link('metaExplorer'), '. At the top right, pick your new app.'],
          ['Under ', b('Permissions'), ', add ', b('pages_show_list'), ', ', b('pages_read_engagement'), ', ', b('pages_read_user_content'), ', ', b('instagram_basic'), ' and ', b('instagram_manage_comments'), '.'],
          ['Choose ', b('Generate Access Token'), ' and allow it for your Page (and Instagram).'],
          ['Copy the token, open ', link('metaDebug'), ', paste it, choose ', b('Debug'), ', then ', b('Extend Access Token'), ' at the bottom. Copy the long token it shows.'],
          ['Choose ', b('Add account > Facebook'), ' (or Instagram), type your Page name (or Instagram username) and paste the long token.']),
        p('Comments arrive a few seconds late, because Meta has to be asked for them. Instagram does not share its viewer count or Badges. The dock keeps your Page’s own token, so it keeps working after the long token’s 60 days are up.'),
        row(go('Add Facebook', () => add('facebook')), go('Add Instagram', () => add('instagram')))),
      s('7. Add Rumble',
        p('Rumble gives you a private link with your chat, Rants, follows and subs. Rumble does not let OBS docks read it directly, so a tiny helper that setup installs reads it for the dock. It runs only on this PC and only ever reads that link.'),
        steps(['Open ', link('rumbleApi'), ' (sign in to Rumble if it asks).'],
          ['Make a key and copy its whole link. It looks like rumble.com/-livestream-api/get-data?key=…'],
          ['Choose ', b('Add account > Rumble'), ', type your channel name and paste the link.']),
        p('Chat checks every 4 seconds while you are live. If it says the helper is needed, run setup again and choose Update.'),
        row(go('Add Rumble', () => add('rumble')))),
      s('8. X and other pages',
        p('X does not let apps read live chat, so you get a box that opens the page in your browser. Other works for any link, such as a pop-out chat.'),
        row(go('Add account', () => add()))),

      el('h3', {}, 'How everything works'),
      s('The buttons at the top',
        keyed('search', 'Search', 'finds words in chat. Ctrl+F works too.'),
        keyed('help', 'Help', 'opens this page.'), keyed('chart', 'Stats mode', 'shows your numbers and chat, nothing else.'), keyed('clean', 'Clean mode', 'shows only chat. The small corner button brings it all back.'), keyed('gear', 'Settings', 'has everything else.')),
      s('The tabs',
        keyed('chat', 'Chat', 'is the chat.'), keyed('bell', 'Activity', 'lists follows, subs, gifts and raids from every platform.'), keyed('pencil', 'Stream', 'changes your title, category, tags and more.'), keyed('bang', 'Commands', 'lists and changes your chat commands.'), keyed('shield', 'Mod', 'opens every Twitch action.')),
      s('Live now and the watch list',
        p('The Live now tab shows who is live right now, with their viewer count, title and game. Everyone you follow on Twitch and everyone you subscribe to on YouTube (if your subscriptions are public) shows up by itself. TikTok does not let apps see who you follow, so press Choose who and add TikTok (or Kick) people; TikTok shows LIVE without a viewer count. Tabs pick a platform; Everyone, Following and My list pick who.'),
        p('Click a stream for Watch (its own small window, never on your stream), Open page, Raid, Shoutout, Pin to the top or Hide. The watch list on the main screen shows the same people as pictures with viewer counts. Hold ⠿ and drag it right, left, above or below chat and it snaps there; ⇔ shows names, ✕ hides it. Settings > Layout and tabs > Live now has the rest.'),
        p('Seeing who you follow on Twitch needs one new Twitch sign-in after updating to 0.19.2. YouTube and TikTok names use your own YouTube and Euler Stream keys.')),
      s('Profile pictures',
        p('Click a profile picture in chat to see it big, with their name, platform and how many messages they sent today. Small, Big and Full change the size. From there you can open their profile, @ mention them, copy their name or see their messages.')),
      s('Account rows',
        keyed('eye', 'Watching', 'at the top is everyone watching. The number on each row is that account. Click a row for its settings.'),
        keyed('chat', 'Chat bubble', 'shows or hides that account’s chat.'), keyed('plus', 'Add account', 'adds another one.'),
        p('In an account’s settings you can change its nickname, turn it on or off, pick its name color, move it or remove it.')),
      s('Connection lights',
        keyed('ok', 'Green check', 'means connected, and since when.'), keyed('wait', 'Yellow', 'means it dropped and is reconnecting by itself.'), keyed('bad', 'Red', 'means it needs you, such as a new sign-in.'),
        p('If something drops, a bar appears at the top with the time, even in clean mode. It clears itself when the connection is back.'),
        row(go('See all connections', () => MCH.conn.open()))),
      s('Clicking a name',
        points('The card shows who they are: follow date, sub, account age, and how many messages they sent here.', 'Moderator and VIP switch on and off. Twitch allows one or the other, so it offers to swap.', 'It has timeouts, bans, reply, delete, pin, announce, block a word, warn, monitor, restrict, block, shoutout, raid, mention and whisper.', 'It asks before roles, bans, blocks and raids.', 'Greyed-out options say why when you point at them. If one says sign out and in again, do that once.'),
        p('Choose which options show under the gear, in Viewer card. On Kick, YouTube and TikTok it only shows copying, searching and their profile.')),
      s('Profiles',
        points('The menu at the top left switches your whole setup: layout, tabs, colors, sounds and what shows.', 'Whatever you change saves to the profile you are in.', 'New profile starts as a copy of the one you are in. The pencil renames one.', 'Accounts, sign-ins, commands and chat history are the same in all of them.')),
      s('Tabs in their own window',
        points('Drag one tab off the tab row, or point at it and click the small arrow. Only that tab opens as its own window.', 'Close the window to put the tab back. The next time OBS starts, the windows that were open come back in the same place.', 'Settings > Layout and tabs > Tabs in their own window has a button for each tab and the options.')),
      s('Move things',
        points('Drag any box or the totals right where it is. The text bar goes along with Chat. The tab row, Chat, Activity, Clips and the watch list have a small handle at the top when you point at them.', 'Drop it on a side of another piece, or on an edge of the window, and it snaps there.', 'Drop it on the middle of another piece and they become tabs, like docks in OBS. Drag a tab to pull it out.', 'Drag the space between two moved pieces to resize.', 'Click a handle to hide a piece, bring one back, undo, lock everything, or go back to the normal layout.', 'Each profile keeps its own.')),
      s('Your own tabs',
        points('Press + beside the tabs to make one.', 'Fill it with buttons: any Twitch action, clips, timers, OBS scenes, mute, chat messages, commands and links.', 'Name, color and order each button in Layout and tabs > My tabs.'),
        p('Timers show only here, never on stream.')),
      s('Clips',
        points('Clip, by the message box, saves the last part of your stream as a video.', 'Pick how long, what to clip and which folder in Go Live, Raid and Ads > Clips.', 'It uses OBS’s own Replay Buffer, which turns on by itself when you go live. You can turn that off.', 'It can make a Twitch clip at the same time, and your mods can type !clip if you allow it.')),
      s('Activity feed',
        points('New things show up by themselves, newest first. The number on the tab counts what you have not seen.', 'The tabs at the top split it by platform. Click several tabs or kinds to combine them, such as All and Gifts for every gift everywhere. All clears that row.', 'The two small buttons at the top show Activity beside chat, or pull it out. In OBS, Docks > Multi Chat Hub Activity keeps it as its own dock.', 'Click a name for that person’s card.', 'They can show in chat too. Turn that off under the gear, in Activity feed.'),
        p('TikTok shows gifts, follows, shares, likes and joins. Likes and joins start hidden because there are so many.')),
      s('Gift alerts',
        points('A gift, bits, gifted subs or a Super Chat plays a short sound and an animation over the whole dock. Only you see and hear it.', 'Match the gift picks the animation by the gift’s name, such as a Jet flying across. Or pick one of 10 for everything.', 'Gifts at or over your amounts (1,000 TikTok diamonds or 2 gifted subs to start) play a longer sound. Change the amounts and both sounds under Sound.', 'Each account can have its own animation and sounds, or have any of them turned off, under Each account.'),
        p('Both are under the gear, in Activity and alerts.')),
      s('Stream info',
        points('On Twitch, change the title, category, tags, language, content labels and branded content, then press Save to Twitch.', 'Save your settings as a preset for each kind of stream.', 'The Go live notification can only be changed on Twitch, so that button opens it.', 'TikTok, YouTube and Kick are changed on their own pages. Those buttons open them.'),
        row(go('Open Stream info', () => MCH.stream.open()))),
      s('Commands',
        points('My commands are answered by the dock, as you, while OBS is open. Pick who can use each one and how often.', 'StreamElements lists the commands it answers in your chat. Paste your JWT token once to change them here.', 'If both answer the same command, turn one off.'),
        row(go('Open Commands', () => MCH.commands.open()))),
      s('Shop',
        points('The bag beside Send opens your Channel Points rewards and Power-ups, and a link to your own store.', 'Twitch lets the dock change only rewards you add here. Others are changed on Twitch.'),
        row(go('Open Shop', () => MCH.shop.open()))),
      s('Text bar',
        points('Type at the bottom and press Enter. It sends to Twitch as you.', 'To reply, point at a message and click the arrow, or right-click it and choose Reply. A reply goes only to the chat it came from.', 'The button on the left picks which chats it goes to. Tick as many as you want.', 'Up and down bring back what you sent before.', 'Kick, YouTube and TikTok are read-only in this dock, so it cannot send there.'),
        p('If it asks you to sign out and in again, that lets Twitch allow typing. You only do it once.')),
      s('Chat',
        points('Click a name for every option. Right-click a message for the quick ones.', 'Links work. The full address is shown before one opens, and you can turn that off under the gear.', 'Scroll up to pause. Jump to latest goes back to live.', 'Green lines are moderators. You can turn that off.'),
        p(b('Search: '), 'several words find messages with all of them. "Quotes" find an exact phrase. from:name finds one person. It covers messages since the dock opened.')),
      s('Go Live buttons',
        points('Go Live asks where, then starts the main stream first. Your choice is remembered.', 'Each small button starts or ends one stream.', 'The arrow opens every output: recording, clips, chapters, file splits, virtual cameras, and start or stop everything.', 'End stream always works, even while something is still starting.'),
        p('Outputs you made in Aitum Stream Suite show up by themselves (', link('aitum'), '). Add outputs and change stream keys in OBS or Aitum. The dock never reads stream keys.'),
        p('Rename, hide or tag outputs in the Go Live settings.'), row(go('Open Go Live settings', goLive))),
      s('Raid Random',
        points('The button at the bottom finds a live channel like yours: same category, about your size, your language first.', 'You see their picture, numbers and stream title. Click their name to open their Twitch page, then approve it or pick another.', 'Once Twitch confirms the raid, your stream ends after 5 seconds, and you can press Keep streaming.', 'If anything is unclear, your stream keeps running and it asks you.'),
        p('Under the gear, in Go Live, Raid and Ads > Raid Random, choose viewer and follower ranges, category, language, how long they have been live, mature streams, names to try first or never raid, and the speed: a goodbye countdown, a Raid Now button, and how soon your stream ends. Twitch holds every raid for up to 90 seconds; its own Raid Now button, at the top of your Twitch chat, sends it sooner.'),
        p('Raid history (the people button in the Activity tab, or in Raid Random settings) lists everyone you raided, with viewers sent and quick Try these first / Never raid.'),
        p('Each account’s box has its own small buttons: Start while it is off, End, Marker and Ad while it is live. Start and End ask Yes / No first and only touch that account’s OBS stream. Pick which show, and which stream belongs to which account, in Go Live, Raid and Ads > Account buttons.'),
        p('Raids made here do not use the Raid Random website or its network.')),
      s('TikTok’s new key every time',
        p('TikTok gives a new stream key for each LIVE, and has no way for an app to fetch it. The TikTok Go Live helper does the rest.'),
        steps(['Open the Windows Start menu and type ', b('TikTok Go Live'), '. The installer adds it when Aitum has a TikTok output.'],
          ['Choose ', b('Open TikTok Live Center'), ', set up your LIVE there and copy the stream key.'],
          'Come back to the helper. The key fills in by itself, hidden.',
          ['Choose ', b('Next'), '. It waits for OBS to close, saves the key in Aitum and opens OBS again.'],
          'The dock counts down 15 seconds and goes live on TikTok. You can cancel.'),
        p('If the server address changed, copy that too. The helper closes when it is done.')),
      s('Moderator page',
        points('There is a tab for each Twitch account.', 'Greyed-out actions say why, such as only while live.', 'Choose what shows picks which actions you see.'),
        row(go('Open Moderator page', () => document.getElementById('mod').click()))),
      s('Look and clean mode',
        points('Change colors, font, size and what shows. Save your colors as themes.', 'Each chat can have its own background, such as black for TikTok and white for Twitch. It is under the gear, in Colors, or in one account’s settings.', 'The dock picks the biggest of four sizes that leaves room for chat.', 'You choose what clean mode and Stats mode hide, which numbers Stats mode shows, and a color for each.'),
        row(go('Open look settings', () => openPanel('Colors')))),

      el('h3', {}, 'Fix a problem'),
      s('OBS will not connect',
        points('“Did not accept that WebSocket password”: copy it again with the Copy button in OBS and paste it again.', 'It keeps saying reconnecting: check that Enable WebSocket server is ticked and the port matches.', 'Aitum outputs are missing: make sure Aitum Stream Suite is installed, then restart OBS.')),
      s('Twitch problems',
        points('It asks you to sign in again: open the account’s box and sign in. This also happens after about 30 days without use.', 'Actions are greyed out: sign out and in once so Twitch allows the newer ones.', '“Does not recognise that Client ID”: copy it again, and check the app’s Client Type is Public.')),
      s('Kick, TikTok or YouTube problems',
        points('“Update Multi Chat Hub” on Kick: Kick changed something. Get the newest version below.', '“Did not accept the key”: copy the key again and save it in the account’s settings.', 'TikTok says Not live but you are: choose Connect now in its settings, and check the name.', 'YouTube’s daily limit is used up: it resets at midnight Pacific time.')),
      s('A link does not open', p('Links can open in a window inside OBS. To use your normal browser, choose Copy beside the link and paste it there.')),
      s('Try it safely', p('Demo chat, at the bottom of Settings, uses made-up chat and a made-up OBS. Nothing real happens.')),

      el('h3', {}, 'Privacy and updates'),
      s('Where your sign-ins are kept', p('On this PC, encrypted, inside OBS’s own browser storage. Passwords and keys are never in the files on GitHub. This stops casual reading, not malware running as you.')),
      s('Updates and links', p('You have version ' + MCH.version + '.'), p(link('releases')), p(link('versions')), p(link('readme')), p(link('issues')))];
  }

  // Finds one section, for the helper's answers.
  function find(title) {
    const d = page().find((n) => n.matches && n.matches('details') && n.querySelector('summary').textContent === title);
    if (!d) return null;
    const first = d.querySelector('p, li, .helpKey'), list = [...d.querySelectorAll('li')].slice(0, 2).map((n) => n.textContent.replace(/Copy(?= |$|\.)/g, '').trim());
    return { text: first && first.tagName === 'P' ? first.textContent.replace(/Copy(?= |$|\.)/g, '').trim() : first && first.tagName === 'LI' ? list.join(' ') : [...d.querySelectorAll('.helpKey')].map((n) => n.textContent).join(' ') };
  }
  function show(title) {
    MCH.app.openSections.add(title);
    openPage(page);
    const d = [...document.querySelectorAll('#panel details')].find((n) => n.querySelector('summary').textContent === title);
    if (d) d.scrollIntoView({ block: 'start' });
  }
  function open() { openPage(page); MCH.bot.focus(); }
  document.getElementById('help').addEventListener('click', open);
  MCH.help = { open, show, section: find, LINKS };
})();
