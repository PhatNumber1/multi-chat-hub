**Test build.** Twitch sign-in and the automatic OBS connection work inside a real OBS. Kick chat was tested live. YouTube and TikTok have not been tried with a real key yet.

1. Close OBS.
2. Download and run the `.exe` below and follow the steps.
3. Open OBS and tick **Docks > Multi Chat Hub** if it is not showing.
4. Coming from 0.9.0 or older: sign out of Twitch in the dock and in again once.

The installer is not signed, so Windows may show a warning. It was built by GitHub from the source in this repository.

New in 0.20.4:

- **Every new follower gets their own row** in Activity, instead of being grouped together. You can turn grouping back on in Settings, Activity and alerts.

New in 0.20.3:

- **Tabs in their own window:** drag one tab off the tab row, or point at it and click the small arrow. Only that tab moves out. Close its window to put it back. They open again in the same place next time (Settings, Layout and tabs, Tabs in their own window).
- **The text bar is part of Chat:** it always sits with chat and moves with it. Layouts that had it somewhere else fix themselves.
- Moving a piece past its neighbour keeps every size, with no empty space left over.

New in 0.20.2:

- **Two TikTok accounts stay separate:** the dock used to give OBS's one TikTok output to both accounts, so Start on one could start the other. Each account now has its own stream. One without its own says **Set up stream** instead.
- TikTok Go Live never puts a TikTok key in OBS's own stream when that is set to another platform, such as Twitch.
- **Vertical clips:** a Vertical button next to Clip saves your Aitum vertical screen, into your own folder.
- **Clip settings button** right beside the Clip buttons: length and folder for the main and the vertical clips. Aitum takes a new vertical length the next time OBS opens.
- **Settings open right away** on a page, with the other pages in a list beside it.
- Only platforms you have added show as Go Live buttons. You can turn that off in Settings, Go Live.
- The live list shows just the number of viewers.

New in 0.20.1:

- **Drag things right where they are:** the Move button is gone. Drag any account box, the totals, the tabs or the text bar. Chat, Activity, Clips and the watch list have a small handle at the top when you point at them.
- **Your layout stays the same:** only the piece you drag moves. The watch list, the Activity and Live now tabs and three boxes across all stay put.
- Click a handle to hide a piece, bring one back, undo, lock everything in place or go back to the normal layout.
- **Update closes OBS for real:** it asks OBS to close first, then force quits it if it has not closed in a few seconds. That ends a stream or recording, so finish those first.

New in 0.20.0:

- **Profiles:** a menu at the top left with Default and Profile 1, 2 and 3. Each keeps its own layout, tabs, colors and sounds, and saves by itself. Your accounts stay the same in all of them.
- **Move things:** press the four-way arrow, then drag any piece anywhere. It snaps into place, resizes by the lines between pieces, and stacks as tabs when you drop one on another, like docks in OBS.
- **Your own tabs:** press + beside the tabs and fill it with buttons you name and color: any Twitch action, ads, clips, timers, OBS scenes, mute, messages and links.
- **Clips:** a Clip button by the message box saves the last 15 seconds to 5 minutes from OBS, into the folder you pick. It can make a Twitch clip too. If Clips asks for it, close and open OBS once so OBS's Replay Buffer switches on.
- **Buttons in each account's box:** Start while it is off, and End, Marker and Ad while it is live.
- Fixed: the Activity filters were cut off in narrow docks. No scrollbars anywhere.

New in 0.19.4:

- **YouTube in Following:** everyone you subscribe to on YouTube who is live now shows in Live now and the watch list, with viewer counts. It needs your subscriptions to be public (YouTube > Settings > Privacy). It checks for free through the dock's helper on your PC and uses only a few units of your YouTube key's daily limit, at most every 5 minutes.
- **TikTok fixed:** people on My list now show when they are live. It uses Euler Stream's free profile check, so TikTok shows LIVE without a viewer count. TikTok does not let apps see who you follow, so add TikTok people with Choose who.
- Live now only shows platforms you added (or picked someone on), so no Kick if you do not use Kick.

New in 0.19.3:

- **Updating does it all for you:** if OBS is open, Update closes it (OBS asks first if you are live or recording), takes out the old version's files, clears OBS's saved copy of the old dock, puts in the new one and opens OBS again, ready to go. Your accounts and settings are kept.
- **Drag the watch list where you want it:** hold ⠿ at its top and drop it right, left, above or below chat. It snaps there. Also in Live now and Settings > Layout and tabs > Live now, with picture size, names, viewer counts and keep it showing when nobody is live.
- Fixed: made-up demo streams could show in Live now after your real accounts loaded.
- Fixed: with your own dock size set, the Live now, Stream and Commands pages opened too far down.
- Fixed: the Activity Sounds box was see-through with some themes. Pop-ups are always solid now.
- Activity Sounds and the Activity table only list the platforms you added.
- Bigger, easier to read buttons on the watch list and in Live now.

New in 0.19.2:

- **Live now tab:** who is live right now, with their viewer count, how long they have been live, title and game. Everyone you follow on Twitch shows up by itself; add anyone on Twitch, Kick, YouTube or TikTok with **Choose who**. Tabs for each platform, and Everyone, Following or My list. Click a stream to **Watch** it in its own small window (never on your stream), open their page, raid, shout out, pin them to the top or hide them.
- **Watch list beside chat:** everyone who is live as a slim column of pictures with viewer counts, biggest first. Click someone for what they are streaming. ⇔ makes it wide with names, « hides it. Left or right side in Settings > Layout and tabs > Live now.
- **Bigger profile pictures:** click a picture in chat to see it big, with their name, platform and messages today, plus Open profile, @ Mention, Copy name and Their messages.
- Seeing who you follow on Twitch needs **one new Twitch sign-in** (sign out and in again in Settings > Accounts).
- Demo chat shows made-up live streams so you can try it all.
- **New guided setup:** the steps are listed down the side. Add your accounts one at a time (Twitch, TikTok, Kick, YouTube, Facebook, Instagram, Rumble, X or any link), even two of the same, then put them in order and pick a theme, the top layout, and Chat and Activity side by side or in tabs, with a live preview. Open OBS and it is all there.
- **TikTok Go Live for several accounts:** each TikTok account gets its own card and **its own Live Center window**, so signing in to one never links to the other. Tick who goes live today, copy each key, and the dock starts all of them after one countdown. Each account streams to an Aitum output **or OBS's own stream** (no Aitum needed), and OBS's own stream takes a new key while OBS stays open. Options: Edge or Chrome, countdown length, go live by itself or just save the keys, and open OBS. TikTok accounts added in setup show up there.
- **Cleaner Activity bar:** a tab for each platform with its count, the main kinds as chips (the rest under More), and a summary line with Show all. Tools moved next to the search.
- **Sounds for each kind and each platform:** the speaker button opens Sounds: turn each kind on or off, pick its tone (8 of them) and volume, for all platforms or just one. Also in Settings > Activity > Sound.
- **Facebook:** comments and viewers from your Facebook Page, right in the chat.
- **Instagram:** live comments from a professional account. Instagram does not share its viewer count or Badges.
- Both use one free token from your own Meta app. **Help > 6. Add Facebook and Instagram** has every step with links. The dock keeps your Page's own token, so it keeps working after the 60 days are up.
- **Rumble:** chat, Rants, follows, subs and gifted subs, with Rants and follows in Activity. Paste the link from Rumble's Live Stream API page.
- Rumble does not let OBS docks read it, so setup now installs a **tiny helper** that reads it for the dock. It starts with Windows, has no window, listens only on this PC, refuses websites, and only ever reads Rumble's Live Stream API. Uninstall removes it.
- Facebook, Instagram and Rumble boxes from before turn into real connections once you add the token or link.
- **Trovo is gone:** it shut down its live streaming in June 2026.

New in 0.18.0:

- **New setup:** a progress bar while it installs. First time setup then shows **Your accounts**: sign in to Twitch with a code at twitch.tv/activate (no password in the installer), and type your TikTok, Kick and YouTube names and keys. Open OBS and they are already there. Each one can be skipped. Updates just show the bar and finish, keeping every account.
- **Three choices when it opens:** First time setup (install plus help signing in), Update (just the bar, everything kept) and Uninstall.
- **Uninstall removes everything:** the files, both docks, and the dock's saved sign-ins, keys and chat history. Twitch and your other docks stay signed in.
- **How to get the key** guides with the links for the TikTok key (Euler Stream) and the YouTube key (Google Cloud), plus where to find your YouTube @handle.
- Accounts from setup are saved locked on this PC and added once, the first time the dock opens.
- **The dock no longer shifts by itself.** It used to re-pick its size whenever a number or status refreshed, which made everything jump for a split second. Now it only re-picks when you resize the dock. Digits keep the same width, scrollbars keep their room, and the edges where the layout switches have a little give.
- **Size and layout settings** (Colors and text): a **Dock size** slider (60% to 150%) that stays exactly where you put it, an Activity size slider, and Chat and Activity side by side, stacked, or by the dock's shape.

New in 0.17.2:

- **Effects never cost you frames:** while OBS streams or records, moving themes draw 15 times a second instead of 30 and gift animations use half the bits (or pick Full or Still). If OBS starts missing frames, all effects pause by themselves for 3 minutes. The dock reads OBS's own frame numbers every 5 seconds. Settings > Colors and text > Themes > Effects and your FPS.
- The Activity Sound settings point to where gift sounds are.

New in 0.17.1:

- **Gift alerts for each account:** give each account its own animation and sound, or turn either off for that account.
- The TikTok LIVE window is gone. The dock's own gift animations and sounds cover TikTok too.
- **Long sound for bigger gifts:** 1,000+ TikTok diamonds, 2+ gifted subs, 1,000+ bits or $20+ play a longer sound (Fanfare, Level up, Jackpot, Sparkle or Big bell). Smaller gifts play the short one. All amounts and sounds can be changed, also per account.
- Test it and Test a big one buttons.
- **Activity platform tabs:** All, Twitch, TikTok, Kick and YouTube at the top. Click several tabs or kinds to combine them, such as every gift from every platform. A fresh look, and moving themes now light up Activity too. All of it in Activity look.
- **16 new themes:** Snowfall, Northern Lights, Deep Sea, Campfire, Cherry Blossom, City Lights and Code Rain (moving), plus Midnight Blue, Rose Gold, Candy, Black and White, Sunset, Royal, Toxic, Ice and Peach. The theme menu is now grouped and scrolls.
- **No empty space beside the account boxes:** they split into even rows (4 boxes: 2 and 2), or as many as fit with the last row stretched. Set in Top layout.

New in 0.17.0:

- **Gift alerts:** a sound and a full-dock animation whenever anyone sends a gift, bits, gifted subs or a Super Chat. 10 animations plus Match the gift, 6 sounds, volume, and which gifts count.

New in 0.16.0:

- **Raid history:** everyone you raided, with viewers sent, their numbers, totals, search, and quick Try these first / Never raid.
- **End buttons:** a small red End on each live account, with End? Yes / No right in the row, that stops only that account's OBS stream.

New in 0.15.0:

- **Profile pictures in chat**, small or large, or off in Show / hide. Kick names show a first letter, since Kick sends no pictures.
- **Raid Random links to the channel:** their picture, numbers and stream title, and their name opens their Twitch page.
- **Raid Random settings:** viewer and follower ranges, category, language, time live, mature streams, repeat days, a Try these first list and a Never raid list.
- **Raid speed:** a goodbye countdown, a Raid Now on Twitch button, and how soon your stream ends.

New in 0.14.0:

- **Five moving themes:** Spotlight, Galaxy, Lava Lamp, Synthwave and Fireflies. They follow your mouse and react to gifts, subs and raids.
- **Moving effects** can be switched off in Settings > Colors and text > Themes, and My theme can use any of the five.

New in 0.13.0:

- **Themes:** Neon Night, Ember, Forest, Aurora Glass, Retro Arcade and Daylight, plus your own Classic colors.
- **Palette button** at the top to change theme in one click, even mid-stream.
- **Theme studio:** make your own with colors, gradients, corners, fonts and effects, and share it as a code.
- **Switch theme when you go live**, and back when you end.

New in 0.12.0:

- **One-click Twitch sign-in:** no Client ID to make or paste. Your own is still an option.
- **Chat history:** chat is still there after OBS restarts, and search finds past streams with their date.
- **Stream recap** after every stream: viewers, chat, followers, subs, gifts and top supporters, per account.
- **Settings** in four groups with a page row, the parts of each page at the top, and Previous / Next.
- **Links** to the right pages in each account's settings.

Since 0.7.0:

- **The top:** all accounts together, then each account's own numbers (Twitch, TikTok, Kick and YouTube), in one of four layouts.
- **Chat like Twitch's:** real badges, pinned messages with a chosen time or kept pinned, newest at the bottom or the top, a word filter, working links and a background per chat.
- **Typing like Twitch's:** your badges, an emote picker, announcements, Bits and points, and a chat picker that opens TikTok, Kick and YouTube chat to type in.
- **Activity:** today's totals, top supporters, filters, Thank and Shout out buttons, big alerts with sound, beside chat or in its own OBS dock.
- **Tabs:** Stream info, Commands (with StreamElements) and Quick Actions in Twitch's style. Reorder and rename them.
- **TikTok:** a LIVE panel with every number, followers while offline, and Ban or Mute through LIVE Producer.
- **Go Live:** Reconnect puts OBS and every account back in one click, and Ads has a length slider and snooze.
- **Raid Random** built in, the viewer card and Stats mode.

These have been tested on pretend data, not on a real stream yet.
