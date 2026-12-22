# Multi Chat Hub

A private chat dock for OBS. It runs inside OBS: no server, no extra app, no browser tab.

**Status: test build 0.20.4.** Twitch, Kick, YouTube, TikTok, Facebook, Instagram and Rumble in one chat, with each account's numbers at the top, an Activity feed for follows, subs, gifts and raids, Twitch-style chat, Quick Actions, Go Live buttons and Raid Random. Twitch sign-in and the automatic OBS connection work inside OBS. Kick chat was tested live. YouTube and TikTok have not been tried with a real key yet.

![Chat](docs/chat.png)

## Install

1. Close OBS.
2. Run `MultiChatHub-Setup-0.20.4.exe` from the Releases page and pick **First time setup**. A bar shows the install, then you add your accounts one at a time (Twitch with a code, TikTok, Kick, YouTube, Facebook, Instagram, Rumble, X or any link, each with a How to get the key guide), put them in order and pick a style, so the dock is ready the first time OBS opens. Every step can be skipped. Older versions are under [All versions](#all-versions).
3. Open OBS. If the dock is not showing, tick **Docks > Multi Chat Hub**. **Docks > Multi Chat Hub Activity** is your alerts in a dock of their own.

The installer copies the dock to `C:\ProgramData\obs-studio\plugins\MultiChatHub`, backs up OBS's settings, adds two entries to OBS's dock list and exits. Run it again and pick **Update** (just a progress bar, everything kept) or **Uninstall** (removes everything: the files, both docks, and the dock's saved sign-ins, keys and chat history; your other docks are not touched). It is not signed yet, so Windows may show a warning.

After updating from 0.9.0 or older, sign out of Twitch in the dock and in again once, so Twitch allows the new features (emotes, hype trains, ads and charity).

## All versions

Every version can still be downloaded. Newest first. To go back to an older one, close OBS and run its installer: it replaces the version you have. Each version's full notes are on the [Releases page](https://github.com/PhatNumber1/multi-chat-hub/releases).

| Version | Date | What's new | Download |
|---|---|---|---|
| 0.20.4 | 2026-12-21 | Every new follower gets their own row in Activity | [MultiChatHub-Setup-0.20.4.exe](https://github.com/PhatNumber1/multi-chat-hub/releases/download/v0.20.4/MultiChatHub-Setup-0.20.4.exe) |
| 0.20.3 | 2026-12-21 | Pop any single tab out as its own window, the text bar is part of Chat | [MultiChatHub-Setup-0.20.3.exe](https://github.com/PhatNumber1/multi-chat-hub/releases/download/v0.20.3/MultiChatHub-Setup-0.20.3.exe) |
| 0.20.2 | 2026-12-21 | Two TikTok accounts stay separate, vertical clips, clip settings button, simpler Settings, only your platforms show | [MultiChatHub-Setup-0.20.2.exe](https://github.com/PhatNumber1/multi-chat-hub/releases/download/v0.20.2/MultiChatHub-Setup-0.20.2.exe) |
| 0.20.1 | 2026-12-21 | Drag anything right where it is, with no Move button; the layout stays the same; Update force quits OBS | [MultiChatHub-Setup-0.20.1.exe](https://github.com/PhatNumber1/multi-chat-hub/releases/download/v0.20.1/MultiChatHub-Setup-0.20.1.exe) |
| 0.20.0 | 2026-12-21 | Profiles; Move things (drag, snap, stack as tabs); your own button tabs and timers; Clips; buttons in each account's box | [MultiChatHub-Setup-0.20.0.exe](https://github.com/PhatNumber1/multi-chat-hub/releases/download/v0.20.0/MultiChatHub-Setup-0.20.0.exe) |
| 0.19.4 | 2026-12-20 | YouTube subscriptions in Live now; TikTok live checks fixed; only your platforms show | [MultiChatHub-Setup-0.19.4.exe](https://github.com/PhatNumber1/multi-chat-hub/releases/download/v0.19.4/MultiChatHub-Setup-0.19.4.exe) |
| 0.19.3 | 2026-12-20 | Drag and snap the watch list around chat; demo streams, page position and see-through Sounds fixes | [MultiChatHub-Setup-0.19.3.exe](https://github.com/PhatNumber1/multi-chat-hub/releases/download/v0.19.3/MultiChatHub-Setup-0.19.3.exe) |
| 0.19.2 | 2026-12-20 | Live now tab and watch list with viewer counts; bigger profile pictures; guided setup (accounts, order, style); TikTok Go Live for several accounts; cleaner Activity bar with sounds per kind and platform; Facebook, Instagram and Rumble chat; Trovo removed (it shut down) | [MultiChatHub-Setup-0.19.2.exe](https://github.com/PhatNumber1/multi-chat-hub/releases/download/v0.19.2/MultiChatHub-Setup-0.19.2.exe) |
| 0.18.0 | 2026-12-04 | New setup: install bar and sign in to every account during setup; the dock no longer shifts by itself; Dock size slider | [MultiChatHub-Setup-0.18.0.exe](https://github.com/PhatNumber1/multi-chat-hub/releases/download/v0.18.0/MultiChatHub-Setup-0.18.0.exe) |
| 0.17.2 | 2026-12-04 | Effects slow down while live and pause by themselves if OBS misses frames | [MultiChatHub-Setup-0.17.2.exe](https://github.com/PhatNumber1/multi-chat-hub/releases/download/v0.17.2/MultiChatHub-Setup-0.17.2.exe) |
| 0.17.1 | 2026-12-04 | Long sound for bigger gifts, sounds per account, Activity platform tabs, 16 new themes | [MultiChatHub-Setup-0.17.1.exe](https://github.com/PhatNumber1/multi-chat-hub/releases/download/v0.17.1/MultiChatHub-Setup-0.17.1.exe) |
| 0.17.0 | 2026-12-04 | Gift alerts: a sound and a full-dock animation for every gift | [MultiChatHub-Setup-0.17.0.exe](https://github.com/PhatNumber1/multi-chat-hub/releases/download/v0.17.0/MultiChatHub-Setup-0.17.0.exe) |
| 0.16.0 | 2026-12-04 | Raid history, small red End button on each live account | [MultiChatHub-Setup-0.16.0.exe](https://github.com/PhatNumber1/multi-chat-hub/releases/download/v0.16.0/MultiChatHub-Setup-0.16.0.exe) |
| 0.15.0 | 2026-12-04 | Profile pictures in chat, Raid Random settings and speed | [MultiChatHub-Setup-0.15.0.exe](https://github.com/PhatNumber1/multi-chat-hub/releases/download/v0.15.0/MultiChatHub-Setup-0.15.0.exe) |
| 0.14.0 | 2026-11-29 | Five moving themes | [MultiChatHub-Setup-0.14.0.exe](https://github.com/PhatNumber1/multi-chat-hub/releases/download/v0.14.0/MultiChatHub-Setup-0.14.0.exe) |
| 0.13.0 | 2026-11-29 | Themes, palette button, Theme studio | [MultiChatHub-Setup-0.13.0.exe](https://github.com/PhatNumber1/multi-chat-hub/releases/download/v0.13.0/MultiChatHub-Setup-0.13.0.exe) |
| 0.12.0 | 2026-11-29 | One-click Twitch sign-in, chat history, stream recaps | [MultiChatHub-Setup-0.12.0.exe](https://github.com/PhatNumber1/multi-chat-hub/releases/download/v0.12.0/MultiChatHub-Setup-0.12.0.exe) |
| 0.11.8 | 2026-11-29 | Twitch-style chat, account numbers, Activity, Quick Actions | [MultiChatHub-Setup-0.11.8.exe](https://github.com/PhatNumber1/multi-chat-hub/releases/download/v0.11.8/MultiChatHub-Setup-0.11.8.exe) |
| 0.7.0 | 2026-11-25 | Connects to OBS by itself | [MultiChatHub-Setup-0.7.0.exe](https://github.com/PhatNumber1/multi-chat-hub/releases/download/v0.7.0/MultiChatHub-Setup-0.7.0.exe) |
| 0.6.0 | 2026-11-25 | Connection lights, Help and the Helper | [MultiChatHub-Setup-0.6.0.exe](https://github.com/PhatNumber1/multi-chat-hub/releases/download/v0.6.0/MultiChatHub-Setup-0.6.0.exe) |
| 0.5.0 | 2026-11-25 | Several accounts and a new look | [MultiChatHub-Setup-0.5.0.exe](https://github.com/PhatNumber1/multi-chat-hub/releases/download/v0.5.0/MultiChatHub-Setup-0.5.0.exe) |
| 0.4.0 | 2026-11-25 | First installer | [MultiChatHub-Setup-0.4.0.exe](https://github.com/PhatNumber1/multi-chat-hub/releases/download/v0.4.0/MultiChatHub-Setup-0.4.0.exe) |

Versions 0.8 to 0.11.7 were test builds that were never released.

## The top

Everything added together, then each account with its own numbers. Pick one of four layouts in **Settings > Layout and tabs > Top layout**:

| Layout | What it looks like |
|---|---|
| Boxes | A box with all accounts together, then a box per account |
| Scoreboard | One big viewer number, then a table with a row per account |
| Switcher | A row of totals, then pick an account to see all its numbers in big tiles |
| Folding rows | A ring split by platform, then a slim row per account that opens |

| Platform | Numbers |
|---|---|
| Twitch | Watching now, peak today, new followers, followers, new subs, subscribers, bits today |
| TikTok | Watching now, total views, likes, new followers, followers, gifts, diamonds, top gifter. Offline: followers, video likes, following |
| Kick | Watching now, peak today, new followers, followers, new subs, gifts |
| YouTube | Watching now, peak today, subscribers, likes, new members, Super Chats |

Pick the numbers in **Settings > Numbers**. Gifts, bits and subs are counted while the dock is open. TikTok's LIVE numbers carry on if OBS restarts during a LIVE.

## Add your accounts

Choose **+** at the top of the dock.

| Platform | What you get | What it needs |
|---|---|---|
| Twitch | Chat, viewers, sending, moderation | Sign in (see below) |
| Kick | Chat and viewers, read-only | The channel name |
| YouTube | Chat and viewers, read-only | Your own free YouTube API key |
| TikTok | Chat, viewers and profile numbers, read-only | Your own free Euler Stream key |
| Facebook | Comments and viewers from your Page, read-only | Your own free Meta token |
| Instagram | Live comments, read-only | A professional account linked to a Facebook Page, and the same Meta token |
| Rumble | Chat, Rants, follows and subs, read-only | Your Rumble Live Stream API link (the setup's small helper reads it) |
| X, other | A box that opens the page | A name or link |

- The **chat bubble** on a box shows or hides that account's chat.
- Click an account's name for its own settings: nickname, colors, background and hidden words.
- Facebook and Instagram use your own Meta app, which only you use, so Meta does not need to review it. Comments arrive a few seconds late. Help in the dock has every step.
- Rumble does not let OBS docks read its Live Stream API, so setup installs a tiny helper (MultiChatHubHelper.exe) that starts with Windows, listens only on this PC, and only ever reads that one Rumble link for the dock. Uninstall removes it.
- Trovo shut down its live streaming in June 2026, so it is gone from the list.
- Kick and TikTok use unofficial connections. They can stop working when those sites change something.

### Twitch

Choose **+ > Twitch > Sign in to Twitch**, then enter the code it shows at twitch.tv/activate and choose **Authorize**. There is nothing to make or paste first.

The dock has its own public Twitch Client ID built in (a Client ID is not a password). To use your own Twitch app instead, choose **Use my own Client ID** on the sign-in page: make the app at https://dev.twitch.tv/console/apps with OAuth Redirect URL `http://localhost` and **Client Type: Public**.

To try the dock without signing in, turn on **Demo chat** in **Settings > Help and more**.

## Chat

- **Profile pictures** before each name. YouTube and TikTok send them with each message; Twitch's are looked up once per person. Kick sends none, so Kick names show their first letter. Small or large, or off, in **Settings > Layout > Show / hide**.
- It looks like Twitch's own chat: real Twitch and Kick badges, times like 1:04, "Replying to @name", your own name highlighted.
- New messages can come in at the bottom (like Twitch) or at the top: **Settings > Chat > Chat direction**.
- The **pinned message** shows at the top. Point at a Twitch message and click the pin to pin it for 30 seconds to 30 minutes, until the stream ends, or kept pinned until you unpin it.
- Click a name for the **viewer card** with every moderation option. TikTok names have Ban and Mute, which open TikTok LIVE Producer for that account.
- The **word filter** hides messages with your words, for every account or one account.
- Links open after showing the full address. Each chat can have its own background.

## Chat history

Chat is kept on this PC, so it is still there after OBS restarts: the last messages from before show dimmed above the new ones. **Search** finds matches from past streams too, under **Past streams** with their date. Choose how long to keep it (1 day to 1 year, or not at all) or delete it in **Settings > History and recaps**. Messages hidden by the word filter are not saved.

## Stream recap

When a stream ends, its recap opens: how long it ran, peak and average viewers, chat messages and chatters, new followers, subs, gifts, bits, diamonds, top supporters and who chatted most, for every account together and each one on its own. **Copy as text** copies it. Past recaps are in the Activity tab (the chart button) and in **Settings > History and recaps**. A stream counts from when any account goes live until none has been live for 3 minutes.

## Typing

The box at the bottom works like Twitch's: your badges on the left (click for every badge on each Twitch account), emotes, and announcements. Under it: the chat picker, Bits and points (opens your rewards and Power-ups), End Stream / Raid Random, Quick Actions, settings and **Chat**.

Only Twitch can be typed into from the dock. In the chat picker, TikTok, Kick and YouTube open their own chat to type in, signed in as you.

## Profiles

The menu at the top left (**Default**, **Profile 1**, **2**, **3**, and as many as you add) switches the whole setup: layout, tabs, colors, sounds and what shows. Changes save to the profile you are in. Accounts, sign-ins, commands and history are shared by all of them.

## Tabs in their own window

Drag one tab off the tab row, or point at it and click the small arrow. Only that tab moves out, and closing its window puts it back. The windows open again in the same place the next time OBS starts. Options are in Settings > Layout and tabs > Tabs in their own window.

## Move things

Drag any part of the dock right where it is: account boxes, the totals, the Go Live buttons. The text bar goes along with Chat. The tab row, Chat, Activity, Clips and the watch list have a small handle at the top when you point at them. A piece snaps to the side of another or to an edge of the window; everything else stays as it was. Drop it on the middle of another piece to stack them as tabs, like docks in OBS. Drag the space between moved pieces to resize. Click a handle to hide a piece, bring one back, undo, go back to the normal layout or lock everything in place.

## Activity

Follows, subs, gifts, bits, raids, Channel Points and more from every account, in one feed:

- Today's totals and your top 3 supporters across all platforms.
- Filters with counts, search, and cards with the amount, a quick **Thank** and **Shout out**.
- Follows that come in together are one row. Big alerts glow and can play a sound only you hear.
- Show it in its own tab, **beside chat**, or in its own OBS dock (**Docks > Multi Chat Hub Activity**). Then alerts stop repeating in chat.
- **Platform tabs** at the top (All, Twitch, TikTok, Kick, YouTube) split it up. Click several tabs, or several kinds such as Gifts, to combine them: All + Gifts is every gift from every platform.
- With a moving theme, its light shows behind Activity too.
- Everything is chosen in **Settings > Activity and alerts**: look, what shows per platform, big-alert limits, the Thank message, sound and how long to keep alerts.

### Gift alerts

- When someone sends a gift, bits, gifted subs or a Super Chat, a short sound plays (bleep, bloop, coin, chime, bell or pop) and an animation covers the whole dock. Only you see and hear it.
- Pick from 10 animations, or **Match the gift**, which picks one by itself from the gift's name (a Jet flies across, a Whale splashes, a Lion gets the spotlight). Nothing to set up per gift. Sending the same gift again counts up (×5) instead of starting over.
- **Long sound for bigger gifts:** at or over your amounts (1,000 TikTok diamonds, 2 gifted subs, 1,000 bits, $20 to start) a longer sound plays: Fanfare, Level up, Jackpot, Sparkle or Big bell. Smaller gifts get the short sound.
- **Each account** can have its own animation, short sound and long sound, or have any of them turned off.
- All in **Settings > Activity and alerts > Gift alerts**.

![Activity](docs/activity.png)
![Beside chat](docs/beside-chat.png)

## Tabs

**Chat**, **Activity**, **Stream** (title, category, tags, language and labels for Twitch, with presets), **Commands** (your own chat commands, and your StreamElements ones) and **Actions**. Reorder, rename, hide or move the tab row in **Settings > Layout and tabs > Tabs**.

**Your own tabs:** press **+** beside the tabs and fill it with buttons: any Twitch action, a clip, timers (start, end, add time), OBS scenes, mute, show or hide a source, record, go live, a chat message, a command or a link. Name, color and order each one in **Settings > Layout and tabs > My tabs**.

## Clips

**Clip**, by the message box, saves the last 15 seconds to 5 minutes as a video, using OBS's own Replay Buffer. In **Settings > Go Live, Raid and Ads > Clips** you pick the length, what to clip (the main screen, Aitum's vertical screen, a Twitch clip), the folder and how clips are sorted. Mods can type `!clip` if you allow it. The **Clips** tab lists recent ones with Play and Folder. The dock's helper on your PC moves the file; nothing is uploaded except the Twitch clip.

## Quick Actions

The **Actions** tab is every Twitch action the dock can do, in Twitch's colors: Stream, Community, Chat, Monetize, Safety and People. Press **Edit** to add or remove them, like Twitch's own quick actions. Actions Twitch keeps to its own site are marked "Opens Twitch".

![Quick Actions](docs/quick-actions.png)

## Go Live, Raid and Ads

The Go Live button controls OBS itself: its stream, recording, replay buffer and virtual camera, plus every output in Aitum Stream Suite. **The installer connects it by itself**, with no password to copy. If OBS refuses the connection or restarts, the dock tries the installer's saved connection again, and **Reconnect** puts OBS and every account back in one click.

- **Raid Random** finds a live channel like yours, you approve it, and your stream ends once Twitch confirms the raid. You see their picture, viewers, followers, category, language, time live and stream title, and their name opens their Twitch page.
- **Raid Random settings** (Settings > Go Live, Raid and Ads > Raid Random): a viewer range or close to yours, a follower range, category and language (only yours, yours first, or any), how long they have been live, skip mature streams, don't repeat a raid for 7 or 30 days, random or closest to your size, a **Try these first** list and a **Never raid** list.
- **Raid speed:** a goodbye countdown before the raid starts (up to 1 minute), a **Raid Now on Twitch** button, and how soon your stream ends after the raid. Twitch holds every raid for up to 90 seconds and lets no app skip that; the button opens your Twitch chat, where Twitch's own Raid Now sends it at once.
- **Today's numbers** under your accounts are chosen in Settings > Numbers.
- **Live now:** a tab with everyone live that you follow on Twitch plus the people you pick on Twitch, Kick, YouTube and TikTok, with viewer counts. A slim **watch list** beside chat shows the same people as pictures with viewer counts. Watch opens their stream in its own window, never on your stream.
- **Profile pictures:** click one in chat to see it big, with quick buttons.
- **Raid history:** everyone you raided, newest first, with their picture, how many viewers you sent, how many they had, their category, and whether it went through, was cancelled or was not accepted. Totals at the top, Raided / Not raided, search, and a menu on each to open their page, add them to Try these first or Never raid, or copy the name. Open it from the Activity tab, the Raid Random settings or right after a raid. The last 500 raids stay on this PC; raids you start on Twitch itself are added while the dock is open.
- **Account buttons:** each account's box has its own **Start** while it is off, and **End**, **Marker** and **Ad** (Twitch) while it is live. Start and End ask "Yes / No" in the same row (or ends at once if "Ask before starting or ending one stream" is off) and starts or stops only that account's OBS stream. Which stream belongs to each account is found from the stream's name and can be changed in Settings > Go Live, Raid and Ads > Account buttons.
- **Ads** (Settings > Go Live, Raid and Ads): a length slider for ads you run yourself, your next automatic ad with snoozes left, and Snooze. Twitch's own ad schedule is changed in its Creator Dashboard.
- **TikTok Go Live** in your Start menu handles TikTok's new key each time, for one TikTok account or several. Each account has its own Live Center window (Edge or Chrome) so sign-ins never mix, and streams to an Aitum Stream Suite output or OBS's own stream. Copy each key, and the dock starts every stream after one countdown. Keys are never saved.

![Ads](docs/ads.png)

## Themes

The **palette button** at the top changes the whole dock in one click, even mid-stream. **Settings > Colors and text > Themes** shows them all as cards. The palette menu groups them into Still, Light, Fancy and Moving.

| Theme | Looks like |
|---|---|
| Classic | Your own colors from Settings |
| Neon Night | Deep navy with cyan and pink |
| Ember | Warm charcoal with orange and gold |
| Forest | Dark green with mint and yellow |
| Aurora Glass | A gradient sky, frosted see-through boxes, chat bubbles and glowing big alerts |
| Retro Arcade | Neon borders, glowing numbers, scanlines, square corners and a mono font |
| Daylight | A light theme for daytime |
| Midnight Blue | Dark navy with indigo and sky blue |
| Rose Gold | Warm dark with rose and gold |
| Candy | Grape purple with pink and lime |
| Black and White | Plain black, white and greys |
| Sunset | A dusk gradient with frosted glass and glow |
| Royal | Deep purple and gold, with glow |
| Toxic | Black and acid green, neon borders |
| Ice | A cool light theme |
| Peach | A warm light theme |
| Spotlight (moving) | A warm light that follows your mouse |
| Galaxy (moving) | Twinkling stars, shooting stars and a sparkle trail behind your mouse |
| Lava Lamp (moving) | Glowing blobs that float behind glass and lean toward your mouse |
| Synthwave (moving) | A striped sun and a rolling neon grid; your mouse steers the horizon |
| Fireflies (moving) | Fireflies that wander and gather around your mouse |
| Snowfall (moving) | Snow that drifts down and blows away from your mouse |
| Northern Lights (moving) | Green and purple ribbons of light that bend toward your mouse |
| Deep Sea (moving) | Light rays and bubbles that rise and slip around your mouse |
| Campfire (moving) | Sparks that rise from a warm glow, with heat around your mouse |
| Cherry Blossom (moving) | Petals that fall and swirl away from your mouse |
| City Lights (moving) | Big soft lights that float and shift with your mouse |
| Code Rain (moving) | Falling green code that speeds up near your mouse |
| My theme | Your own, made in the Theme studio |

- **Theme studio:** every color, a solid or gradient background, corners, spacing, font, name style, box see-through, and effects (frosted glass, glow, chat bubbles, neon borders, scanlines, shaded lines). Start from any theme. The dock changes as you go.
- **Share codes:** copy a theme as one line starting `MCH-THEME:` and paste one in. It holds only colors and choices.
- **Moving themes** sit behind the chat and react to gifts, subs and raids. They draw about 30 times a second, stop while the dock is hidden, and can be turned off in **Themes** (the theme stays, without the motion). The Theme studio can add any of the twelve to My theme.
- **Your FPS comes first:** while OBS streams or records, moving effects draw 15 times a second (Light) instead of 30, or not at all (Still). If OBS starts missing frames, every effect pauses by itself for 3 minutes. The dock reads OBS's own numbers every 5 seconds and shows them in **Themes > Effects and your FPS**.
- **While live:** pick a theme to switch to when any account goes live, and back when none is.

## Settings

Ten pages in four groups, with a search box: **Your accounts**; **How it looks** (Layout and tabs, Colors and text); **Chat** (Chat, History and recaps); **While you stream** (Activity and alerts, Numbers, Go Live Raid and Ads, Moderation); and Help. Each page lists its parts at the top, a row of pages moves between them (a column on the left in a wide dock), and a search result opens its page. Stats mode and clean mode hide everything but chat and your numbers.

**Size and layout** (Colors and text): a **Dock size** slider that stays exactly where you put it, how much room Activity gets beside chat, and whether they sit side by side or stacked. With **Pick the size by itself** on, the dock only resizes when you resize it.

![Settings](docs/settings.png)

## Help and the Helper

The **?** button opens Help: a setup checklist, step-by-step guides with links, and the **Helper**. Type what you want, such as "add kick somename" or "make the text bigger", and it does it. It asks before anything goes live, bans or deletes. It is a list of rules, not an online AI, so nothing you type leaves your PC.

## Where your sign-in is kept

On your PC, encrypted, inside OBS's own browser storage. Saved chat and stream recaps stay on your PC too. The OBS WebSocket password and your YouTube, TikTok and StreamElements keys are kept the same way. The installer's saved OBS connection is locked in `connect.js`, and accounts typed into the installer in `accounts.js` (added once, the first time the dock opens), and the key that opens it is only in OBS's own settings, in your Windows user folder. Nothing readable is ever in this folder. This stops casual reading, not malware running as you.

## For developers

Plain HTML and JavaScript. Only the installer needs building: `installer\build.ps1` uses the compiler that comes with Windows. Run the tests with `node --test tests/*.test.js`.
