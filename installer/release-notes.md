**Test build.** Twitch sign-in and the automatic OBS connection work inside a real OBS. Kick chat was tested live. YouTube and TikTok have not been tried with a real key yet.

1. Close OBS.
2. Download and run the `.exe` below and follow the steps.
3. Open OBS and tick **Docks > Multi Chat Hub** if it is not showing.
4. Coming from 0.9.0 or older: sign out of Twitch in the dock and in again once.

The installer is not signed, so Windows may show a warning. It was built by GitHub from the source in this repository.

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
