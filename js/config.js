// The Twitch Client ID is public (it is not a password), so it is safe to ship.
// Register the app as client type "Public": no client secret exists or is needed.
// This is the dock's own app, so signing in is one click. Users can still use their own on the sign-in page.
// Kick's own public chat key. Kick replaces it now and then.
window.MCH = { version: '0.17.2', twitchClientId: 'wjjipwoapx8bnn2vkcg4w8rtwwdq3s', kickChatKey: '34bf7a0ff419a2a775b9' };
