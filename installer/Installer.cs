// Multi Chat Hub installer. Copies the dock's files and adds one entry to OBS's
// Custom Browser Docks, then exits. Nothing stays running and nothing is downloaded.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Net;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

[assembly: AssemblyTitle("Multi Chat Hub Setup")]
[assembly: AssemblyProduct("Multi Chat Hub")]
[assembly: AssemblyDescription("Installs the Multi Chat Hub dock for OBS")]

static class Core
{
    const string Prefix = "app/";
    public const string Key = "ExtraBrowserDocks=";
    public static string Target = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), @"obs-studio\plugins\MultiChatHub");
    public static string Config = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "obs-studio");
    public static bool SkipObsCheck = false; // set only with /config, for testing

    public static string Url { get { return "file:///" + Uri.EscapeUriString(Path.Combine(Target, "dock.html").Replace('\\', '/')); } }
    public static string ActivityUrl { get { return Url.Substring(0, Url.Length - "dock.html".Length) + "activity.html"; } }
    public static bool ObsOpen { get { return !SkipObsCheck && Process.GetProcessesByName("obs64").Length > 0; } }
    public static bool Installed { get { return File.Exists(Path.Combine(Target, "dock.html")); } }
    public static string Version { get { var v = Assembly.GetExecutingAssembly().GetName().Version; return v.Major + "." + v.Minor + "." + v.Build; } }

    static IEnumerable<string> Files()
    {
        foreach (var n in Assembly.GetExecutingAssembly().GetManifestResourceNames())
            if (n.StartsWith(Prefix)) yield return n;
    }

    // OBS 31 and newer keep docks in user.ini, older versions in global.ini.
    static string Ini()
    {
        foreach (var n in new[] { "user.ini", "global.ini" })
        {
            var p = Path.Combine(Config, n);
            if (File.Exists(p)) return p;
        }
        return null;
    }

    public static void CopyFiles(Action<int> done)
    {
        var all = new List<string>(Files());
        int i = 0;
        foreach (var n in all)
        {
            var to = Path.Combine(Target, n.Substring(Prefix.Length).Replace('/', '\\'));
            Directory.CreateDirectory(Path.GetDirectoryName(to));
            using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream(n))
            using (var f = File.Create(to)) s.CopyTo(f);
            if (done != null) done(++i * 100 / all.Count);
        }
    }

    // Removes only files this installer put there, then folders that are empty.
    public static void RemoveFiles()
    {
        var dirs = new HashSet<string>();
        foreach (var n in Files())
        {
            var p = Path.Combine(Target, n.Substring(Prefix.Length).Replace('/', '\\'));
            if (File.Exists(p)) File.Delete(p);
            dirs.Add(Path.GetDirectoryName(p));
        }
        if (File.Exists(AutoConnect.File_)) File.Delete(AutoConnect.File_);
        if (File.Exists(Accounts.File_)) File.Delete(Accounts.File_);
        var reset = Path.Combine(Target, "reset.js");
        if (File.Exists(reset)) File.Delete(reset);
        var ask = Path.Combine(Target, "golive.js");
        if (File.Exists(ask)) File.Delete(ask);
        if (!SkipObsCheck && File.Exists(Shortcut)) File.Delete(Shortcut);
        dirs.Add(Target);
        var list = new List<string>(dirs);
        list.Sort((a, b) => b.Length - a.Length);
        foreach (var d in list)
            if (Directory.Exists(d) && Directory.GetFileSystemEntries(d).Length == 0) Directory.Delete(d);
    }

    // TikTok Go Live in the Start menu, only for people with a TikTok output in Aitum.
    static string Shortcut { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "TikTok Go Live.lnk"); } }
    static bool HasTikTok()
    {
        var dir = Path.Combine(Config, @"basic\profiles");
        if (!Directory.Exists(dir)) return false;
        foreach (var f in Directory.GetFiles(dir, "aitum.json", SearchOption.AllDirectories))
            if (File.ReadAllText(f).IndexOf("tiktok", StringComparison.OrdinalIgnoreCase) >= 0) return true;
        return false;
    }
    static string AddShortcut()
    {
        if (SkipObsCheck || !HasTikTok()) return "";
        try
        {
            var type = Type.GetTypeFromProgID("WScript.Shell");
            var shell = Activator.CreateInstance(type);
            var link = type.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { Shortcut });
            var t = link.GetType();
            t.InvokeMember("TargetPath", BindingFlags.SetProperty, null, link, new object[] { Path.Combine(Target, "TikTokGoLive.exe") });
            t.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, link, new object[] { Target });
            t.InvokeMember("Description", BindingFlags.SetProperty, null, link, new object[] { "Puts a new TikTok stream key into Aitum and goes live" });
            t.InvokeMember("Save", BindingFlags.InvokeMethod, null, link, null);
            return "\n\nTikTok Go Live is in your Start menu.";
        }
        catch (Exception) { return "\n\nTikTok Go Live is in " + Target + "."; }
    }
    // Returns the new line value with our dock added, or the same value if it is already there.
    // key: goes after # in the address, so the dock can unlock the saved OBS connection. Null leaves it as it is.
    public static string AddDock(string json, string url, string key, string title)
    {
        json = json.Trim();
        if (json.Length == 0) json = "[]";
        if (!json.StartsWith("[") || !json.EndsWith("]")) throw new InvalidDataException("OBS's dock list is in a form this installer does not know, so it was left alone.");
        var old = FindDock(json, url);
        if (old.Success)
        {
            if (key == null) return json;
            var changed = new Regex(UrlPattern(url), RegexOptions.IgnoreCase).Replace(old.Value.Replace("\\/", "/"), x => "\"" + url + "#k=" + key + "\"", 1);
            return changed == old.Value ? json : json.Substring(0, old.Index) + changed + json.Substring(old.Index + old.Length);
        }
        var item = "{\"title\": \"" + title + "\", \"url\": \"" + url + (key == null ? "" : "#k=" + key) + "\", \"uuid\": \"" + Guid.NewGuid().ToString("N") + "\"}";
        var body = json.Substring(1, json.Length - 2).Trim();
        return "[" + (body.Length == 0 ? item : body + ", " + item) + "]";
    }
    static string AddBoth(string json, string key, bool second)
    {
        if (second) json = AddDock(json, ActivityUrl, null, "Multi Chat Hub Activity");
        return AddDock(json, Url, key, "Multi Chat Hub");
    }
    public static string RemoveDock(string json, string url)
    {
        var m = FindDock(json, url);
        if (!m.Success) return json;
        var before = json.Substring(0, m.Index).TrimEnd();
        var after = json.Substring(m.Index + m.Length).TrimStart();
        if (after.StartsWith(",")) after = after.Substring(1).TrimStart();
        else if (before.EndsWith(",")) before = before.Substring(0, before.Length - 1);
        else return before + after;
        return before + (before.EndsWith(",") ? " " : "") + after;
    }
    // One dock is one flat object. Quoted text is skipped so braces inside it do not matter.
    static Match FindDock(string json, string url)
    {
        for (var m = Regex.Match(json, "\\{(?:[^{}\"]|\"(?:[^\"\\\\]|\\\\.)*\")*\\}"); m.Success; m = m.NextMatch())
            if (Regex.IsMatch(m.Value.Replace("\\/", "/"), UrlPattern(url), RegexOptions.IgnoreCase)) return m;
        return Match.Empty;
    }
    static string UrlPattern(string url) { return "\"" + Regex.Escape(url) + "(?:#[^\"\\\\]*)?\""; }
    // The key already in OBS's dock list, so an update does not need a new one.
    public static string SavedKey()
    {
        var path = Ini();
        if (path == null) return null;
        var line = Regex.Match(Encoding.UTF8.GetString(File.ReadAllBytes(path)), "(?m)^" + Key + "([^\\r\\n]*)");
        var dock = line.Success ? FindDock(line.Groups[1].Value, Url) : Match.Empty;
        var k = dock.Success ? Regex.Match(dock.Value, "#k=([0-9a-f]{64})\"") : Match.Empty;
        return k.Success ? k.Groups[1].Value : null;
    }

    // Changes only the dock line, and backs the file up first. Returns the backup's name, or null if nothing changed.
    // second: also adds the Activity dock, which is done once so removing it in OBS sticks.
    public static string EditIni(bool add, string key, bool second)
    {
        var path = Ini();
        if (path == null)
        {
            if (!add) return null;
            throw new FileNotFoundException("OBS's settings were not found. Open OBS once, close it, then run this again.");
        }
        var enc = new UTF8Encoding(false);
        var text = enc.GetString(File.ReadAllBytes(path));
        var nl = text.Contains("\r\n") ? "\r\n" : "\n";
        var m = Regex.Match(text, "(?m)^" + Key + "([^\\r\\n]*)");
        string now;
        if (m.Success)
        {
            var value = add ? AddBoth(m.Groups[1].Value, key, second) : RemoveDock(RemoveDock(m.Groups[1].Value, Url), ActivityUrl);
            if (value == m.Groups[1].Value.Trim()) return null;
            now = text.Substring(0, m.Index) + Key + value + text.Substring(m.Index + m.Length);
        }
        else
        {
            if (!add) return null;
            var sec = Regex.Match(text, "(?m)^\\[BasicWindow\\][^\\r\\n]*(\\r?\\n)?");
            var line = Key + AddBoth("[]", key, second) + nl;
            if (sec.Success) now = text.Insert(sec.Index + sec.Length, (sec.Value.EndsWith("\n") ? "" : nl) + line);
            else now = text + (text.Length == 0 || text.EndsWith("\n") ? "" : nl) + "[BasicWindow]" + nl + line;
        }
        if (ObsOpen) throw new InvalidOperationException("OBS was opened. Close it and try again.");
        var backup = path + ".multi-chat-hub-" + DateTime.Now.ToString("yyyyMMddTHHmmssfff") + ".bak";
        File.Copy(path, backup, false);
        var tmp = path + ".multi-chat-hub.tmp";
        File.WriteAllBytes(tmp, enc.GetBytes(now));
        File.Replace(tmp, path, null);
        return Path.GetFileName(backup);
    }

    // The key in the dock's address. It opens connect.js and accounts.js.
    public static string DockKey;
    public static string Install() { return Install(null); }
    // report: (percent, what is happening now)
    public static string Install(Action<int, string> report)
    {
        Action<int, string> say = report ?? new Action<int, string>(delegate { });
        if (ObsOpen) throw new InvalidOperationException("Close OBS first (check the system tray too), then try again.");
        var second = !File.Exists(Path.Combine(Target, "activity.html")); var was = Installed;
        say(0, "Copying the dock's files");
        CopyFiles(p => say(p * 70 / 100, "Copying the dock's files"));
        string note = "";
        DockKey = SavedKey() ?? AutoConnect.NewKey();
        if (AutoConnect.Wanted)
        {
            say(75, "Saving the OBS connection");
            // The dock still works without this, so a problem here never stops the install.
            try { note = AutoConnect.Prepare(DockKey) == null ? "\n\nOBS's connection settings were not found. Open OBS once, close it, and run this again to connect by itself." : "\n\nThe dock will connect to OBS by itself."; }
            catch (Exception e) { note = "\n\nIt could not set up the OBS connection: " + e.Message; }
        }
        PassReset();
        say(85, "Adding the dock to OBS");
        var b = EditIni(true, DockKey, second);
        say(95, "Finishing up");
        note += AddShortcut();
        say(100, "Done");
        return (was ? "Updated. Your accounts and settings are kept. Open OBS" : "Installed. Open OBS") + " and tick Docks > Multi Chat Hub if it is not showing. Docks > Multi Chat Hub Activity is your alerts on their own." + note + (b == null ? "" : "\n\nOBS's settings were backed up as " + b + ".");
    }
    public static string Uninstall() { return Uninstall(null); }
    // Removes everything: the files, both docks in OBS, and the dock's saved sign-ins, keys and chat history.
    public static string Uninstall(Action<int, string> report)
    {
        Action<int, string> say = report ?? new Action<int, string>(delegate { });
        if (ObsOpen) throw new InvalidOperationException("Close OBS first (check the system tray too), then try again.");
        say(10, "Removing the docks from OBS");
        var b = EditIni(false, null, false);
        say(40, "Removing the dock's files");
        RemoveFiles();
        say(70, "Deleting saved sign-ins, keys and chat history");
        var left = Wipe();
        say(100, "Done");
        return "Removed. Multi Chat Hub, its two docks, its saved sign-ins, keys and chat history are gone from this PC."
            + (left ? "\n\nSome saved data could not be deleted. Close OBS fully and run Uninstall again." : "")
            + (b == null ? "" : "\n\nOBS's settings were backed up as " + b + ".");
    }
    // OBS's browser keeps what local pages save in a folder of its own (file__0). Only local
    // pages like this dock use it, so web docks such as Twitch stay signed in. Look settings sit in
    // storage those share, so a note asks the dock to clear them if it is ever installed again.
    static string Browser { get { return Path.Combine(Config, @"plugin_config\obs-browser"); } }
    public static string ResetNote { get { return Path.Combine(Config, @"plugin_config\multi-chat-hub-reset.txt"); } }
    static bool Wipe()
    {
        bool left = false;
        foreach (var d in new[] { @"IndexedDB\file__0.indexeddb.leveldb", @"Default\IndexedDB\file__0.indexeddb.leveldb", @"IndexedDB\file__0.indexeddb.blob", @"Default\IndexedDB\file__0.indexeddb.blob" })
        {
            var p = Path.Combine(Browser, d);
            try { if (Directory.Exists(p)) Directory.Delete(p, true); } catch (Exception) { left = true; }
        }
        try
        {
            if (Directory.Exists(Path.GetDirectoryName(ResetNote))) File.WriteAllText(ResetNote, AutoConnect.NewKey().Substring(0, 16));
        }
        catch (Exception) { }
        return left;
    }
    // After an uninstall, the next install tells the dock to clear what was left (once).
    static void PassReset()
    {
        if (!File.Exists(ResetNote)) return;
        var id = Regex.Replace(File.ReadAllText(ResetNote), "[^0-9a-f]", "");
        if (id.Length > 0) File.WriteAllText(Path.Combine(Target, "reset.js"), "window.MCH_RESET = '" + id + "';\n", new UTF8Encoding(false));
        File.Delete(ResetNote);
    }
}

// Lets the dock connect to OBS without anyone copying a password. OBS's own WebSocket
// password is locked (AES-256 + HMAC-SHA256) in connect.js next to the dock. The key that
// opens it is only in OBS's settings, in this Windows user's folder, where the password
// already is. Nothing is sent anywhere.
static class AutoConnect
{
    public static bool Wanted = true;
    public static string File_ { get { return Path.Combine(Core.Target, "connect.js"); } }
    static string ObsFile { get { return Path.Combine(Core.Config, @"plugin_config\obs-websocket\config.json"); } }

    // Returns the key for the dock's address, or null when OBS has no connection settings yet.
    public static string Prepare(string savedKey)
    {
        if (!File.Exists(ObsFile)) return null;
        var text = Encoding.UTF8.GetString(File.ReadAllBytes(ObsFile)).TrimStart('\uFEFF');
        // The reader's own error would repeat the file's contents, password included, so it is not shown.
        Dictionary<string, object> c = null;
        try { c = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(text); } catch (Exception) { }
        if (c == null) throw new InvalidDataException("OBS's connection settings could not be read.");
        int port = c.ContainsKey("server_port") ? Convert.ToInt32(c["server_port"]) : 4455;
        bool auth = !c.ContainsKey("auth_required") || Convert.ToBoolean(c["auth_required"]);
        var password = auth && c.ContainsKey("server_password") ? Convert.ToString(c["server_password"]) : "";
        if (port < 1 || port > 65535) throw new InvalidDataException("OBS's port number is not usable.");
        if (auth && password.Length == 0) throw new InvalidDataException("OBS has no WebSocket password yet. Set one in Tools > WebSocket Server Settings.");
        if (!c.ContainsKey("server_enabled") || !Convert.ToBoolean(c["server_enabled"])) TurnOn(text);

        var key = savedKey == null ? Random(32) : Bytes(savedKey);
        Write(File_, "MCH_CONNECT", key, new Dictionary<string, object> { { "port", port }, { "password", password } });
        return BitConverter.ToString(key).Replace("-", "").ToLowerInvariant();
    }
    public static string NewKey() { return BitConverter.ToString(Random(32)).Replace("-", "").ToLowerInvariant(); }
    // Locks the values with the key (AES-256 + HMAC-SHA256) into a small script the dock loads.
    public static void Write(string file, string name, byte[] key, object values)
    {
        var iv = Random(16);
        byte[] box;
        using (var aes = new AesCryptoServiceProvider { KeySize = 256, Mode = CipherMode.CBC, Padding = PaddingMode.PKCS7, Key = Mac(key, Encoding.ASCII.GetBytes("lock")), IV = iv })
        using (var e = aes.CreateEncryptor())
        {
            var plain = Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(values));
            box = e.TransformFinalBlock(plain, 0, plain.Length);
        }
        var both = new byte[iv.Length + box.Length];
        iv.CopyTo(both, 0);
        box.CopyTo(both, iv.Length);
        var tag = Mac(Mac(key, Encoding.ASCII.GetBytes("check")), both);
        File.WriteAllText(file, "window." + name + " = { box: '" + Convert.ToBase64String(both) + "', tag: '" + Convert.ToBase64String(tag) + "' };\n", new UTF8Encoding(false));
    }
    // Changes only whether the server is on, and backs the file up first. The password stays on.
    static void TurnOn(string text)
    {
        var now = Regex.Replace(text, "(\"server_enabled\"\\s*:\\s*)false", "$1true");
        if (now == text) throw new InvalidDataException("Turn on Tools > WebSocket Server Settings > Enable WebSocket server in OBS.");
        if (Core.ObsOpen) throw new InvalidOperationException("OBS was opened. Close it and try again.");
        File.Copy(ObsFile, ObsFile + ".multi-chat-hub-" + DateTime.Now.ToString("yyyyMMddTHHmmssfff") + ".bak", false);
        File.WriteAllText(ObsFile, now, new UTF8Encoding(false));
    }
    static byte[] Random(int n) { var b = new byte[n]; using (var r = new RNGCryptoServiceProvider()) r.GetBytes(b); return b; }
    static byte[] Mac(byte[] key, byte[] data) { using (var h = new HMACSHA256(key)) return h.ComputeHash(data); }
    public static byte[] Bytes(string hex) { var b = new byte[hex.Length / 2]; for (int i = 0; i < b.Length; i++) b[i] = Convert.ToByte(hex.Substring(i * 2, 2), 16); return b; }
}

// The accounts typed on the Your accounts page. They are locked into accounts.js with the
// same key as the OBS connection, and the dock adds them the first time it opens.
static class Accounts
{
    public static string File_ { get { return Path.Combine(Core.Target, "accounts.js"); } }
    public static readonly List<Dictionary<string, object>> Twitch = new List<Dictionary<string, object>>();
    public static string TikTok = "", TikTokKey = "", Kick = "", YouTube = "", YouTubeKey = "";

    public static bool Any { get { return Twitch.Count > 0 || TikTok.Length + Kick.Length + YouTube.Length + TikTokKey.Length + YouTubeKey.Length > 0; } }
    // Returns a line for the Done page.
    public static string Save()
    {
        if (!Any) { if (File.Exists(File_)) File.Delete(File_); return ""; }
        if (Core.DockKey == null) return "\n\nYour accounts could not be saved. Add them in the dock.";
        AutoConnect.Write(File_, "MCH_ACCOUNTS", AutoConnect.Bytes(Core.DockKey), new Dictionary<string, object> {
            { "twitch", Twitch }, { "tiktok", TikTok }, { "tiktokKey", TikTokKey }, { "kick", Kick }, { "youtube", YouTube }, { "youtubeKey", YouTubeKey } });
        return "\n\nYour accounts are added the first time the dock opens.";
    }
}

// Twitch's device sign-in, the same one the dock uses. The person types a code at
// twitch.tv/activate in their own browser; no password ever comes near this window.
static class TwitchLogin
{
    public const string ClientId = "wjjipwoapx8bnn2vkcg4w8rtwwdq3s";
    const string Scopes = "user:read:chat user:write:chat user:read:emotes moderator:manage:banned_users moderator:manage:chat_messages moderator:manage:chat_settings moderator:manage:shield_mode moderator:manage:announcements moderator:manage:shoutouts channel:manage:broadcast channel:manage:raids channel:edit:commercial channel:manage:ads channel:manage:polls channel:manage:predictions channel:read:goals clips:edit moderator:manage:automod_settings moderator:manage:blocked_terms moderator:manage:unban_requests moderator:manage:warnings moderator:manage:suspicious_users channel:manage:moderators channel:manage:vips moderator:read:followers channel:read:subscriptions user:manage:blocked_users user:manage:whispers channel:manage:redemptions bits:read channel:read:hype_train channel:read:ads channel:read:charity";

    static Dictionary<string, object> Call(string url, string form, string token, out int status)
    {
        var r = (HttpWebRequest)WebRequest.Create(url);
        r.Timeout = 15000;
        if (form != null)
        {
            r.Method = "POST";
            r.ContentType = "application/x-www-form-urlencoded";
            var b = Encoding.UTF8.GetBytes(form);
            using (var s = r.GetRequestStream()) s.Write(b, 0, b.Length);
        }
        if (token != null) { r.Headers["Authorization"] = "Bearer " + token; r.Headers["Client-Id"] = ClientId; }
        HttpWebResponse res;
        try { res = (HttpWebResponse)r.GetResponse(); }
        catch (WebException e) { res = e.Response as HttpWebResponse; if (res == null) throw new Exception("Could not reach Twitch. Check your internet connection."); }
        using (res)
        using (var rd = new StreamReader(res.GetResponseStream()))
        {
            status = (int)res.StatusCode;
            try { return new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(rd.ReadToEnd()) ?? new Dictionary<string, object>(); }
            catch (Exception) { return new Dictionary<string, object>(); }
        }
    }
    static string Str(Dictionary<string, object> d, string k) { return d.ContainsKey(k) && d[k] != null ? Convert.ToString(d[k]) : ""; }
    static string Enc(string v) { return Uri.EscapeDataString(v); }

    // Runs on its own thread. onCode(code, link) once; returns { clientId, access, refresh, name }, or null when cancelled.
    public static Dictionary<string, object> Run(Action<string, string> onCode, Func<bool> cancelled)
    {
        int st;
        var start = Call("https://id.twitch.tv/oauth2/device", "client_id=" + ClientId + "&scopes=" + Enc(Scopes), null, out st);
        if (st != 200) throw new Exception(Str(start, "message").Length > 0 ? "Twitch: " + Str(start, "message") : "Twitch would not start the sign-in.");
        var link = Str(start, "verification_uri");
        if (!link.StartsWith("https://www.twitch.tv/")) link = "https://www.twitch.tv/activate";
        onCode(Str(start, "user_code"), link);
        var until = DateTime.Now.AddSeconds(Convert.ToInt32(start["expires_in"]));
        int wait = Math.Max(1, start.ContainsKey("interval") ? Convert.ToInt32(start["interval"]) : 5) * 1000;
        while (DateTime.Now < until)
        {
            for (int t = 0; t < wait; t += 250) { if (cancelled()) return null; Thread.Sleep(250); }
            Dictionary<string, object> r;
            try { r = Call("https://id.twitch.tv/oauth2/token", "client_id=" + ClientId + "&scopes=" + Enc(Scopes) + "&device_code=" + Enc(Str(start, "device_code")) + "&grant_type=" + Enc("urn:ietf:params:oauth:grant-type:device_code"), null, out st); }
            catch (Exception) { continue; } // brief network loss
            if (cancelled()) return null;
            if (st == 200)
            {
                var access = Str(r, "access_token");
                var name = "";
                try
                {
                    var u = Call("https://api.twitch.tv/helix/users", null, access, out st);
                    var list = u.ContainsKey("data") ? u["data"] as System.Collections.ArrayList : null;
                    if (list != null && list.Count > 0) name = Str((Dictionary<string, object>)list[0], "display_name");
                }
                catch (Exception) { }
                return new Dictionary<string, object> { { "clientId", ClientId }, { "access", access }, { "refresh", Str(r, "refresh_token") }, { "name", name } };
            }
            var m = Str(r, "message");
            if (m == "slow_down") wait += 5000;
            else if (m != "authorization_pending" && st < 500) throw new Exception(m.Length > 0 ? "Twitch: " + m : "The sign-in did not go through.");
        }
        throw new Exception("The code ran out. Click Sign in to get a new one.");
    }
}

// A small how-to window: numbered steps, each with the page to open.
class Guide : Form
{
    public Guide(string title, string intro, string[][] steps, string note)
    {
        Text = title;
        Font = new Font("Segoe UI", 10f);
        AutoScaleMode = AutoScaleMode.Dpi;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = MinimizeBox = false;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.CenterParent;
        BackColor = Color.White;
        int y = 18;
        var top = new Label { Text = intro, MaximumSize = new Size(440, 0), AutoSize = true, Location = new Point(20, y) };
        Controls.Add(top);
        y += top.PreferredHeight + 14;
        for (int i = 0; i < steps.Length; i++)
        {
            var n = new Label { Text = (i + 1).ToString(), Font = new Font("Segoe UI", 10f, FontStyle.Bold), ForeColor = Color.White, BackColor = Setup.Purple, TextAlign = ContentAlignment.MiddleCenter };
            n.SetBounds(20, y, 24, 24);
            var t = new Label { Text = steps[i][0], MaximumSize = new Size(404, 0), AutoSize = true, Location = new Point(54, y + 2) };
            Controls.Add(n);
            Controls.Add(t);
            y += Math.Max(26, t.PreferredHeight + 4);
            if (steps[i].Length > 1)
            {
                var url = steps[i][1];
                var l = new LinkLabel { Text = steps[i].Length > 2 ? steps[i][2] : url, AutoSize = true, Location = new Point(54, y), LinkColor = Setup.Purple };
                l.LinkClicked += delegate { Setup.OpenLink(url); };
                Controls.Add(l);
                y += 24;
            }
            y += 8;
        }
        if (note != null)
        {
            var nl = new Label { Text = note, ForeColor = Color.FromArgb(0x6A, 0x66, 0x7A), MaximumSize = new Size(440, 0), AutoSize = true, Location = new Point(20, y + 2) };
            Controls.Add(nl);
            y += nl.PreferredHeight + 10;
        }
        var ok = new Button { Text = "Got it", DialogResult = DialogResult.OK, FlatStyle = FlatStyle.Flat, BackColor = Setup.Purple, ForeColor = Color.White };
        ok.FlatAppearance.BorderColor = Setup.Purple;
        ok.SetBounds(376, y + 10, 84, 32);
        Controls.Add(ok);
        AcceptButton = CancelButton = ok;
        ClientSize = new Size(480, y + 56);
    }

    public static void TikTok(IWin32Window owner) { using (var g = MakeTikTok()) g.ShowDialog(owner); }
    public static void YouTube(IWin32Window owner) { using (var g = MakeYouTube()) g.ShowDialog(owner); }
    public static Guide MakeTikTok()
    {
        return new Guide("How to get your TikTok key",
            "TikTok has no official way to read LIVE chat, so the dock uses Euler Stream. It has a free plan. The key lets the dock read your TikTok LIVE chat, gifts and viewers.",
            new[] {
                new[] { "Make a free Euler Stream account.", "https://www.eulerstream.com", "eulerstream.com" },
                new[] { "Sign in and open your dashboard.", "https://www.eulerstream.com/dashboard", "eulerstream.com/dashboard" },
                new[] { "Find API keys and make a new key." },
                new[] { "Copy the key and paste it into the TikTok key box here." },
            },
            "Euler Stream is not made by TikTok. Your key stays locked on this PC and is only sent to Euler Stream.");
    }
    public static Guide MakeYouTube()
    {
        return new Guide("How to get your YouTube key",
            "A free Google key lets the dock read your YouTube live chat and viewers. It takes about two minutes.",
            new[] {
                new[] { "Sign in to Google Cloud with your Google account and make a project. Any name works, such as Multi Chat Hub.", "https://console.cloud.google.com/projectcreate", "Make a project" },
                new[] { "Turn on YouTube Data API v3: open this page and click Enable.", "https://console.cloud.google.com/apis/library/youtube.googleapis.com", "YouTube Data API v3" },
                new[] { "Open Credentials, click Create credentials, then API key.", "https://console.cloud.google.com/apis/credentials", "Credentials" },
                new[] { "Copy the key and paste it into the YouTube key box here." },
                new[] { "Not sure of your @handle? It is on this page.", "https://www.youtube.com/account_advanced", "youtube.com/account_advanced" },
            },
            "Optional: on the key's page, set API restrictions to YouTube Data API v3 only. Google gives a daily amount for free, enough for the dock.");
    }
}

// Its own little window, one step at a time: welcome, close OBS, installing, your accounts, done.
class Setup : Form
{
    public static readonly Color Purple = Color.FromArgb(0x5B, 0x2F, 0xC4), Ink = Color.FromArgb(0x1C, 0x1C, 0x1F), Line = Color.FromArgb(0xDD, 0xDD, 0xE3), Dim = Color.FromArgb(0x6A, 0x66, 0x7A), Good = Color.FromArgb(0x1A, 0x8A, 0x4C);
    const int W = 520, H = 540, Foot = 486;
    readonly Label head = new Label(), body = new Label(), now = new Label(), pct = new Label();
    readonly RadioButton first = new RadioButton(), update = new RadioButton(), uninstall = new RadioButton();
    readonly Label firstNote = new Label(), updateNote = new Label(), uninstallNote = new Label();
    readonly CheckBox auto = new CheckBox(), openObs = new CheckBox();
    readonly Button back = new Button(), next = new Button();
    readonly Panel bar = new Panel(), fill = new Panel();
    readonly Panel accts = new Panel();
    readonly Label twStatus = new Label();
    readonly Button twButton = new Button();
    readonly TextBox tt = Box("@username"), ttKey = Box("Euler Stream key (optional)"), kick = Box("Channel name"), yt = Box("@handle"), ytKey = Box("YouTube API key (optional)");
    readonly System.Windows.Forms.Timer watch = new System.Windows.Forms.Timer();
    int step = 0;
    bool done = false, installing = false;
    string result = "";
    volatile bool twCancel = false;
    int twRun = 0;

    Setup()
    {
        Text = "Multi Chat Hub Setup";
        Font = new Font("Segoe UI", 10f);
        AutoScaleMode = AutoScaleMode.Dpi;
        ClientSize = new Size(W, H);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.White;
        ForeColor = Ink;
        Icon = Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location);
        var logo = new PictureBox { SizeMode = PictureBoxSizeMode.Zoom };
        using (var st = Assembly.GetExecutingAssembly().GetManifestResourceStream("logo.png")) logo.Image = new Bitmap(st);
        logo.SetBounds(24, 18, 46, 46);
        var title = new Label { Text = "Multi Chat Hub " + Core.Version, Font = new Font("Segoe UI", 15f, FontStyle.Bold), Location = new Point(82, 26), AutoSize = true };
        head.Font = new Font("Segoe UI", 12f, FontStyle.Bold);
        head.SetBounds(24, 98, W - 48, 28);
        body.SetBounds(24, 130, W - 48, 120);
        // Each choice: a bold name and one line under it saying what happens.
        int cy = 136;
        foreach (var c in new[] { Tuple.Create(first, firstNote, "First time setup", "Installs it, then helps you sign in to Twitch, TikTok, Kick and YouTube."),
                                  Tuple.Create(update, updateNote, "Update to " + Core.Version, "Just updates. Your accounts and settings are kept."),
                                  Tuple.Create(uninstall, uninstallNote, "Uninstall", "Removes everything: the dock, its docks in OBS, saved sign-ins, keys and chat history.") })
        {
            c.Item1.Text = c.Item3;
            c.Item1.Font = new Font("Segoe UI", 10.5f, FontStyle.Bold);
            c.Item1.SetBounds(26, cy, 460, 26);
            c.Item2.Text = c.Item4;
            c.Item2.ForeColor = Dim;
            c.Item2.SetBounds(46, cy + 26, W - 70, 40);
            c.Item1.CheckedChanged += delegate { Show(step); };
            cy += 74;
        }
        if (Core.Installed) update.Checked = true; else first.Checked = true;
        update.Enabled = uninstall.Enabled = Core.Installed;
        if (!Core.Installed) { updateNote.Text = "Not installed yet."; uninstallNote.Text = "Not installed yet."; }
        auto.Text = "Connect to OBS by itself, with no password to copy";
        auto.Checked = true;
        auto.SetBounds(26, 368, 460, 26);
        auto.CheckedChanged += delegate { AutoConnect.Wanted = auto.Checked; };
        openObs.Text = "Open OBS now";
        openObs.Checked = true;
        openObs.SetBounds(26, 430, 400, 26);
        bar.SetBounds(24, 150, W - 48, 18);
        bar.BackColor = Color.FromArgb(0xEB, 0xE8, 0xF2);
        fill.BackColor = Purple;
        fill.SetBounds(0, 0, 0, 18);
        bar.Controls.Add(fill);
        now.SetBounds(24, 178, 360, 22);
        now.ForeColor = Dim;
        pct.SetBounds(W - 124, 178, 100, 22);
        pct.TextAlign = ContentAlignment.TopRight;
        pct.ForeColor = Dim;
        BuildAccounts();
        Style(back, W - 256, false);
        Style(next, W - 140, true);
        back.Text = "Back";
        back.Click += delegate { Show(step == 4 ? 3 : step - 1); };
        next.Click += delegate { Next(); };
        AcceptButton = next;
        watch.Interval = 1000;
        watch.Tick += delegate { if (step == 1) Show(1); };
        FormClosing += (s, e) => { if (installing) e.Cancel = true; twCancel = true; };
        Controls.AddRange(new Control[] { logo, title, Rule(82), head, first, firstNote, update, updateNote, uninstall, uninstallNote, auto, openObs, bar, now, pct, accts, body, Rule(Foot - 16), back, next });
        Show(0);
    }
    static TextBox Box(string hint)
    {
        var b = new TextBox { BorderStyle = BorderStyle.FixedSingle };
        b.HandleCreated += delegate { SendMessage(b.Handle, 0x1501, (IntPtr)1, hint); }; // grey hint text
        return b;
    }
    [System.Runtime.InteropServices.DllImport("user32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)]
    static extern IntPtr SendMessage(IntPtr h, int msg, IntPtr w, string l);

    // One row per platform: a coloured name, then its boxes and links.
    void BuildAccounts()
    {
        accts.SetBounds(24, 156, W - 48, 316);
        int y = 0;
        Func<string, Color, Label> tag = (name, c) =>
        {
            var dot = new Label { BackColor = c };
            dot.SetBounds(0, y + 7, 10, 10);
            var l = new Label { Text = name, Font = new Font("Segoe UI", 10f, FontStyle.Bold), AutoSize = true, Location = new Point(16, y + 2) };
            accts.Controls.Add(dot);
            accts.Controls.Add(l);
            return l;
        };
        Action<int> line = (at) => { var r = new Label { BackColor = Line }; r.SetBounds(0, at, W - 48, 1); accts.Controls.Add(r); };
        Func<string, string, LinkLabel> link = (text, url) =>
        {
            var l = new LinkLabel { Text = text, AutoSize = true, LinkColor = Purple };
            if (url != null) l.LinkClicked += delegate { OpenLink(url); };
            accts.Controls.Add(l);
            return l;
        };
        const int X = 100, FW = W - 48 - X;

        tag("Twitch", Color.FromArgb(0x91, 0x46, 0xFF));
        twButton.Text = "Sign in with Twitch";
        twButton.FlatStyle = FlatStyle.Flat;
        twButton.FlatAppearance.BorderColor = Purple;
        twButton.ForeColor = Purple;
        twButton.SetBounds(X, y, 170, 30);
        twButton.Click += delegate { TwitchStart(); };
        twStatus.SetBounds(X, y + 34, FW, 40);
        twStatus.ForeColor = Dim;
        twStatus.Text = "Opens twitch.tv/activate in your browser. You approve it there.";
        accts.Controls.Add(twButton);
        accts.Controls.Add(twStatus);
        y += 80; line(y - 6);

        tag("TikTok", Color.FromArgb(0xFE, 0x2C, 0x55));
        tt.SetBounds(X, y, FW / 2 - 4, 26);
        ttKey.SetBounds(X + FW / 2 + 4, y, FW / 2 - 4, 26);
        accts.Controls.Add(tt);
        accts.Controls.Add(ttKey);
        var a1 = link("How to get the key", null); a1.Location = new Point(X, y + 30); a1.LinkClicked += delegate { Guide.TikTok(this); };
        var a2 = link("eulerstream.com", "https://www.eulerstream.com"); a2.Location = new Point(X + 150, y + 30);
        y += 62; line(y - 6);

        tag("Kick", Color.FromArgb(0x3A, 0xC0, 0x14));
        kick.SetBounds(X, y, FW / 2 - 4, 26);
        accts.Controls.Add(kick);
        var kn = new Label { Text = "Kick only needs your name.", ForeColor = Dim, AutoSize = true, Location = new Point(X + FW / 2 + 4, y + 4) };
        accts.Controls.Add(kn);
        y += 42; line(y - 6);

        tag("YouTube", Color.FromArgb(0xFF, 0x00, 0x00));
        yt.SetBounds(X, y, FW / 2 - 4, 26);
        ytKey.SetBounds(X + FW / 2 + 4, y, FW / 2 - 4, 26);
        accts.Controls.Add(yt);
        accts.Controls.Add(ytKey);
        var b1 = link("How to get the key", null); b1.Location = new Point(X, y + 30); b1.LinkClicked += delegate { Guide.YouTube(this); };
        var b2 = link("Google Cloud", "https://console.cloud.google.com/apis/library/youtube.googleapis.com"); b2.Location = new Point(X + 150, y + 30);
        var b3 = link("Find my @handle", "https://www.youtube.com/account_advanced"); b3.Location = new Point(X + 260, y + 30);
        y += 62;

        var skip = new Label { Text = "Everything here is optional, and the keys can be added later in the dock too. Nothing is saved until you click Finish, and then only on this PC, locked.", ForeColor = Dim, Location = new Point(0, y + 2) };
        skip.SetBounds(0, y + 2, W - 48, 44);
        accts.Controls.Add(skip);
    }
    public static void OpenLink(string url)
    {
        try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); }
        catch (Exception) { MessageBox.Show("Open this in your browser:\n" + url, "Multi Chat Hub"); }
    }

    void TwitchStart()
    {
        twCancel = false;
        var run = ++twRun;
        twButton.Enabled = false;
        twStatus.ForeColor = Dim;
        twStatus.Text = "Contacting Twitch...";
        var th = new Thread(() =>
        {
            try
            {
                var t = TwitchLogin.Run((code, link) => BeginInvoke((Action)delegate
                {
                    if (run != twRun) return;
                    twStatus.ForeColor = Ink;
                    twStatus.Text = "Enter this code at twitch.tv/activate:  " + code + "\nWaiting for you to approve it in your browser...";
                    OpenLink(link);
                }), () => twCancel || run != twRun);
                if (t == null) return;
                BeginInvoke((Action)delegate
                {
                    var name = Convert.ToString(t["name"]);
                    Accounts.Twitch.RemoveAll(x => name.Length > 0 && string.Equals(Convert.ToString(x["name"]), name, StringComparison.OrdinalIgnoreCase));
                    Accounts.Twitch.Add(t);
                    twStatus.ForeColor = Good;
                    var names = new List<string>();
                    foreach (var x in Accounts.Twitch) names.Add(Convert.ToString(x["name"]).Length > 0 ? Convert.ToString(x["name"]) : "Twitch");
                    twStatus.Text = "✓ Signed in as " + string.Join(", ", names.ToArray()) + "\nTo add another, sign out of Twitch in your browser first.";
                    twButton.Text = "Add another";
                    twButton.Enabled = true;
                });
            }
            catch (Exception e)
            {
                var msg = e.Message;
                BeginInvoke((Action)delegate { if (run != twRun) return; twStatus.ForeColor = Color.FromArgb(0xB0, 0x20, 0x20); twStatus.Text = msg; twButton.Enabled = true; });
            }
        });
        th.IsBackground = true;
        th.Start();
    }

    static void Style(Button b, int x, bool main)
    {
        b.SetBounds(x, Foot, 108, 36);
        b.FlatStyle = FlatStyle.Flat;
        b.FlatAppearance.BorderColor = main ? Purple : Line;
        b.EnabledChanged += delegate { Tint(b, main); };
        Tint(b, main);
    }
    static void Tint(Button b, bool main)
    {
        b.BackColor = !main ? Color.White : b.Enabled ? Purple : Color.FromArgb(0xC9, 0xC9, 0xD2);
        b.FlatAppearance.BorderColor = main ? b.BackColor : Line;
        b.ForeColor = main ? Color.White : Ink;
    }
    static Control Rule(int y) { var l = new Label { BackColor = Line }; l.SetBounds(24, y, W - 48, 1); return l; }

    bool Removing { get { return Core.Installed && uninstall.Checked; } }
    bool Updating { get { return Core.Installed && update.Checked; } }
    // 0 welcome, 1 close OBS, 2 installing, 3 your accounts, 4 done
    void Show(int to)
    {
        step = to;
        foreach (Control c in new Control[] { first, firstNote, update, updateNote, uninstall, uninstallNote }) c.Visible = step == 0;
        auto.Visible = step == 0 && !Removing;
        bar.Visible = now.Visible = pct.Visible = step == 2;
        accts.Visible = step == 3;
        openObs.Visible = step == 4 && done && !uninstall.Checked && File.Exists(ObsExe());
        body.Visible = step != 3;
        back.Visible = step == 1 || step == 3 || (step == 4 && !done);
        next.Enabled = true;
        body.Top = 130;
        body.ForeColor = Ink;
        if (step == 0)
        {
            head.Text = "What would you like to do?";
            body.Visible = false;
            next.Text = "Next";
        }
        else if (step == 1)
        {
            bool open = Core.ObsOpen;
            body.Height = 150;
            head.Text = open ? "Close OBS" : "Ready";
            body.Text = open ? "OBS is open. Close it to continue. Check the system tray too.\n\nWaiting for OBS to close..."
                : Removing ? "This removes everything Multi Chat Hub put on this PC: the dock, both of its docks in OBS, its saved sign-ins, keys and chat history.\n\nYour other docks and OBS's settings are not changed. It cannot be undone."
                : Updating ? "OBS is closed. Your accounts and settings are kept."
                : "OBS is closed. After it installs you can sign in to your accounts." + (auto.Checked ? "\n\nOBS's WebSocket server will be turned on if it is off. Its password stays on and is saved locked, on this PC only." : "");
            next.Text = Removing ? "Uninstall" : Updating ? "Update" : "Install";
            next.Enabled = !open;
        }
        else if (step == 2)
        {
            head.Text = Removing ? "Removing" : Updating ? "Updating" : "Installing";
            body.Top = 214;
            body.Height = 200;
            body.Text = "";
            next.Text = "Next";
            next.Enabled = false;
        }
        else if (step == 3)
        {
            head.Text = "Your accounts";
            next.Text = "Finish";
            SetSub("Sign in now so the dock is ready when OBS opens. You can skip any of these.");
        }
        else
        {
            body.Height = 280;
            head.Text = !done ? "Not done" : uninstall.Checked ? "Removed" : "All set";
            body.Text = result;
            next.Text = "Close";
        }
        if (step != 3) SetSub(null);
        watch.Enabled = step == 1;
    }
    Label sub;
    void SetSub(string text)
    {
        if (sub == null) { sub = new Label { ForeColor = Dim }; sub.SetBounds(24, 126, W - 48, 24); Controls.Add(sub); }
        sub.Visible = text != null;
        sub.Text = text ?? "";
    }
    static string ObsExe() { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"obs-studio\bin\64bit\obs64.exe"); }

    void Next()
    {
        if (step == 0) Show(1);
        else if (step == 1) Run();
        else if (step == 2) Show(3);
        else if (step == 3)
        {
            twCancel = true;
            Accounts.TikTok = tt.Text.Trim(); Accounts.TikTokKey = ttKey.Text.Trim();
            Accounts.Kick = kick.Text.Trim();
            Accounts.YouTube = yt.Text.Trim(); Accounts.YouTubeKey = ytKey.Text.Trim();
            try { result += Accounts.Save(); }
            catch (Exception e) { result += "\n\nYour accounts could not be saved (" + e.Message + "). Add them in the dock."; }
            Show(4);
        }
        else
        {
            if (openObs.Visible && openObs.Checked)
                try { Process.Start(new ProcessStartInfo(ObsExe()) { WorkingDirectory = Path.GetDirectoryName(ObsExe()), UseShellExecute = true }); } catch (Exception) { }
            Close();
        }
    }
    // Installs on its own thread so the bar can move.
    void Run()
    {
        bool removing = Removing, updating = Updating;
        installing = true;
        Show(2);
        back.Visible = false;
        fill.Width = 0;
        var th = new Thread(() =>
        {
            string r; bool ok = false;
            try
            {
                if (removing) r = Core.Uninstall((p, what) => { Say(p, what); Thread.Sleep(150); });
                else r = Core.Install((p, what) => { Say(p, what); Thread.Sleep(15); });
                ok = true;
            }
            catch (UnauthorizedAccessException) { r = "Windows did not allow changes in:\n" + Core.Target + "\n\nRight-click this installer and choose Run as administrator."; }
            catch (Exception e) { r = e.Message; }
            BeginInvoke((Action)delegate
            {
                installing = false;
                result = r;
                done = ok;
                if (!ok || removing) { Show(4); return; }
                if (updating)
                {
                    // An update keeps every account, so it goes straight to the end.
                    body.Text = "Your accounts and settings are kept.";
                    var t = new System.Windows.Forms.Timer { Interval = 700 };
                    t.Tick += delegate { t.Stop(); t.Dispose(); Show(4); };
                    t.Start();
                    return;
                }
                body.Text = "✓ Files copied\n✓ Added to OBS" + (AutoConnect.Wanted && File.Exists(AutoConnect.File_) ? "\n✓ OBS connection saved" : "") + "\n\nNext: sign in to your accounts.";
                body.ForeColor = Good;
                next.Enabled = true;
                AcceptButton = next;
            });
        });
        th.IsBackground = true;
        th.Start();
    }
    void Say(int p, string what)
    {
        BeginInvoke((Action)delegate { fill.Width = bar.Width * Math.Max(0, Math.Min(100, p)) / 100; now.Text = what + (p < 100 ? "..." : ""); pct.Text = p + "%"; });
    }

    // Developer options: /install or /uninstall with no window, /target:folder, /config:folder, /noconnect
    [STAThread]
    static int Main(string[] args)
    {
        ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
        string run = null;
        foreach (var a in args)
        {
            if (a.StartsWith("/target:")) Core.Target = Path.GetFullPath(a.Substring(8));
            else if (a.StartsWith("/config:")) { Core.Config = Path.GetFullPath(a.Substring(8)); Core.SkipObsCheck = true; }
            else if (a == "/noconnect") AutoConnect.Wanted = false;
            else if (a == "/install" || a == "/uninstall") run = a;
        }
        if (run != null)
        {
            try { Console.WriteLine(run == "/install" ? Core.Install() : Core.Uninstall()); return 0; }
            catch (Exception e) { Console.WriteLine("FAILED: " + e.Message); return 1; }
        }
        Application.EnableVisualStyles();
        Application.Run(new Setup());
        return 0;
    }
}
