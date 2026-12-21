// Multi Chat Hub installer. Copies the dock's files and adds one entry to OBS's
// Custom Browser Docks, then exits. Nothing is downloaded. Only the small Rumble
// helper stays running (see Helper.cs and RumbleHelper below).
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

// Starts the Rumble helper when Windows starts, and stops it.
static class RumbleHelper
{
    const string Run = @"Software\Microsoft\Windows\CurrentVersion\Run", Name = "MultiChatHubHelper";
    static string Exe { get { return Path.Combine(Core.Target, "MultiChatHubHelper.exe"); } }
    public static void Stop()
    {
        foreach (var p in Process.GetProcessesByName("MultiChatHubHelper"))
            try { if (Core.SkipObsCheck && !string.Equals(p.MainModule.FileName, Exe, StringComparison.OrdinalIgnoreCase)) continue; p.Kill(); p.WaitForExit(3000); } catch (Exception) { } // a test never stops the real one
    }
    public static void Turn(bool on)
    {
        try
        {
            using (var k = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(Run))
            {
                if (on) k.SetValue(Name, "\"" + Exe + "\"");
                else if (k.GetValue(Name) != null) k.DeleteValue(Name);
            }
            // Started through Explorer so it runs as you, not as the installer's admin.
            if (on && File.Exists(Exe)) Process.Start("explorer.exe", "\"" + Exe + "\"");
        }
        catch (Exception) { }
    }
}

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

    // OBS itself: from where its installer says it is, else the usual place.
    public static string ObsExe()
    {
        string dir = null;
        try { using (var k = Microsoft.Win32.RegistryKey.OpenBaseKey(Microsoft.Win32.RegistryHive.LocalMachine, Microsoft.Win32.RegistryView.Registry64).OpenSubKey(@"SOFTWARE\OBS Studio")) if (k != null) dir = Convert.ToString(k.GetValue(null)); } catch (Exception) { }
        if (string.IsNullOrEmpty(dir)) dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "obs-studio");
        return Path.Combine(dir, @"bin\64bit\obs64.exe");
    }
    public static void OpenObs()
    {
        var exe = ObsExe();
        if (SkipObsCheck || !File.Exists(exe)) return;
        try { Process.Start(new ProcessStartInfo(exe) { WorkingDirectory = Path.GetDirectoryName(exe), UseShellExecute = true }); } catch (Exception) { }
    }
    // Asks OBS to close the normal way first, so it saves your scenes. If it has not closed in a few
    // seconds (it is asking something, stuck, or in the tray), it is force quit.
    public static bool CloseObs(Action<string> say)
    {
        if (!ObsOpen) return true;
        if (say != null) say("Closing OBS");
        foreach (var p in Process.GetProcessesByName("obs64")) try { p.CloseMainWindow(); } catch (Exception) { }
        for (int i = 0; i < 16 && ObsOpen; i++) Thread.Sleep(500);
        if (!ObsOpen) return true;
        if (say != null) say("Force quitting OBS");
        foreach (var p in Process.GetProcessesByName("obs64")) try { p.Kill(); p.WaitForExit(5000); } catch (Exception) { }
        for (int i = 0; i < 10 && ObsOpen; i++) Thread.Sleep(500);
        if (ObsOpen) return false;
        // OBS leaves this empty note while it runs. Left behind, OBS would ask about Safe Mode when it opens again.
        try { foreach (var f in Directory.GetFiles(Path.Combine(Config, ".sentinel"), "run_*")) File.Delete(f); } catch (Exception) { }
        return true;
    }

    // Files an older version had that this one does not: gone, so nothing old is left behind in OBS.
    // Only the dock's own folders; files the dock writes itself (connect.js and the like) are kept.
    const string ListFile = "files.txt";
    static readonly string[] OwnDirs = { "js", "css", "docs", "img", "sounds" };
    static void RemoveOld()
    {
        var now = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var n in Files()) now.Add(n.Substring(Prefix.Length).Replace('/', '\\'));
        var old = new List<string>();
        var list = Path.Combine(Target, ListFile);
        if (File.Exists(list)) old.AddRange(File.ReadAllLines(list));
        foreach (var d in OwnDirs)
        {
            var dir = Path.Combine(Target, d);
            if (Directory.Exists(dir)) foreach (var f in Directory.GetFiles(dir, "*", SearchOption.AllDirectories)) old.Add(f.Substring(Target.Length + 1));
        }
        foreach (var f in Directory.GetFiles(Target, "*.html")) old.Add(Path.GetFileName(f));
        foreach (var rel in old)
        {
            if (rel.Length == 0 || rel.Contains("..") || Path.IsPathRooted(rel) || now.Contains(rel)) continue;
            try { var f = Path.Combine(Target, rel); if (File.Exists(f)) File.Delete(f); } catch (Exception) { }
        }
        foreach (var d in OwnDirs)
        {
            var dir = Path.Combine(Target, d);
            if (!Directory.Exists(dir)) continue;
            var subs = new List<string>(Directory.GetDirectories(dir, "*", SearchOption.AllDirectories));
            subs.Sort((a, b) => b.Length - a.Length); subs.Add(dir);
            foreach (var x in subs) try { if (Directory.GetFileSystemEntries(x).Length == 0) Directory.Delete(x); } catch (Exception) { }
        }
    }
    static void WriteList()
    {
        var l = new List<string>();
        foreach (var n in Files()) l.Add(n.Substring(Prefix.Length).Replace('/', '\\'));
        try { File.WriteAllLines(Path.Combine(Target, ListFile), l.ToArray()); } catch (Exception) { }
    }
    // OBS's browser keeps a copy of pages it loaded. Emptying it makes OBS load the new version.
    // Only its cache: sign-ins, settings and saved data are not touched.
    static void ClearCache()
    {
        foreach (var d in new[] { "Cache", "Code Cache", "GPUCache", @"Default\Cache", @"Default\Code Cache", @"Default\GPUCache" })
            try { var p = Path.Combine(Browser, d); if (Directory.Exists(p)) Directory.Delete(p, true); } catch (Exception) { }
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
        var listF = Path.Combine(Target, ListFile);
        if (File.Exists(listF)) File.Delete(listF);
        var ask = Path.Combine(Target, "golive.js");
        if (File.Exists(ask)) File.Delete(ask);
        var clips = Path.Combine(Target, "helper.js"); // the helper's key for clips
        if (File.Exists(clips)) File.Delete(clips);
        if (!SkipObsCheck && File.Exists(Shortcut)) File.Delete(Shortcut);
        // TikTok Go Live's accounts, and each one's own Live Center sign-in.
        if (File.Exists(GoLiveStore.File_)) File.Delete(GoLiveStore.File_);
        if (!SkipObsCheck) try { if (Directory.Exists(GoLiveStore.Profiles)) Directory.Delete(GoLiveStore.Profiles, true); } catch (Exception) { }
        dirs.Add(Target);
        var list = new List<string>(dirs);
        list.Sort((a, b) => b.Length - a.Length);
        foreach (var d in list)
            if (Directory.Exists(d) && Directory.GetFileSystemEntries(d).Length == 0) Directory.Delete(d);
    }

    // TikTok Go Live in the Start menu, for people with a TikTok output in Aitum or a TikTok account added in setup.
    static string Shortcut { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "TikTok Go Live.lnk"); } }
    static bool HasTikTok()
    {
        if (File.Exists(GoLiveStore.File_)) return true;
        var dir = Path.Combine(Config, @"basic\profiles");
        if (!Directory.Exists(dir)) return false;
        foreach (var f in Directory.GetFiles(dir, "aitum.json", SearchOption.AllDirectories))
            if (File.ReadAllText(f).IndexOf("tiktok", StringComparison.OrdinalIgnoreCase) >= 0) return true;
        return false;
    }
    public static string AddShortcut()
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
        RumbleHelper.Stop(); // an older helper would keep its file locked
        if (was) { say(2, "Taking out the old version"); RemoveOld(); }
        CopyFiles(p => say(5 + p * 65 / 100, was ? "Putting in the new version" : "Copying the dock's files"));
        WriteList();
        if (was && !SkipObsCheck) ClearCache();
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
        if (!SkipObsCheck) RumbleHelper.Turn(true);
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
        if (!SkipObsCheck) RumbleHelper.Turn(false);
        RumbleHelper.Stop();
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

// The accounts added in setup, in the order picked, with one key per kind and the style picked.
// They are locked into accounts.js with the same key as the OBS connection, and the dock adds
// them the first time it opens.
class Acct
{
    public string P = "", Name = "", Out = "";
    public Dictionary<string, object> Twitch;
}
static class Accounts
{
    public static string File_ { get { return Path.Combine(Core.Target, "accounts.js"); } }
    public static readonly List<Acct> List = new List<Acct>();
    public static readonly Dictionary<string, string> Keys = new Dictionary<string, string>();
    public static string Theme = "classic", Layout = "boxes";
    public static bool Split = true, LookPicked = false;

    public static bool Any { get { return List.Count > 0 || Keys.Count > 0 || LookPicked; } }
    // Returns a line for the Done page.
    public static string Save()
    {
        if (!Any) { if (File.Exists(File_)) File.Delete(File_); return ""; }
        if (Core.DockKey == null) return "\n\nYour accounts could not be saved. Add them in the dock.";
        var list = new List<object>();
        var tw = new List<object>();
        foreach (var a in List)
        {
            if (a.P == "twitch") { var d = new Dictionary<string, object>(a.Twitch); d["p"] = "twitch"; list.Add(d); tw.Add(a.Twitch); }
            else list.Add(new Dictionary<string, object> { { "p", a.P }, { "name", a.Name } });
        }
        object look = null;
        if (LookPicked) look = new Dictionary<string, object> { { "theme", Theme }, { "layout", Layout }, { "split", Split } };
        AutoConnect.Write(File_, "MCH_ACCOUNTS", AutoConnect.Bytes(Core.DockKey), new Dictionary<string, object> {
            { "twitch", tw }, { "list", list }, { "keys", Keys }, { "look", look } });
        string note = List.Count > 0 ? "\n\nYour accounts are added the first time the dock opens." : "";
        if (LookPicked) note += (note.Length > 0 ? " Your style too." : "\n\nYour style is used the first time the dock opens.");
        if (GoLiveStore.Add(List.FindAll(a => a.P == "tiktok"))) note += "\n\nYour TikTok accounts are in TikTok Go Live, each with its own Live Center window." + Core.AddShortcut();
        return note;
    }
}

// TikTok Go Live's list of accounts (names and where each streams, never keys). Setup adds to it.
static class GoLiveStore
{
    public static string File_ { get { return Path.Combine(Core.Config, @"plugin_config\multi-chat-hub\tiktok-golive.json"); } }
    public static string Profiles { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"MultiChatHub\TikTok Live Center"); } }
    public static bool Add(List<Acct> tiktok)
    {
        if (tiktok.Count == 0) return false;
        try
        {
            var js = new JavaScriptSerializer();
            Dictionary<string, object> d = null;
            try { if (File.Exists(File_)) d = js.Deserialize<Dictionary<string, object>>(File.ReadAllText(File_, Encoding.UTF8)); } catch (Exception) { }
            if (d == null) d = new Dictionary<string, object>();
            var list = new List<object>();
            var had = d.ContainsKey("accounts") ? d["accounts"] as System.Collections.IList : null;
            if (had != null) foreach (var x in had) list.Add(x);
            foreach (var a in tiktok)
            {
                bool there = false;
                foreach (var x in list) { var o = x as Dictionary<string, object>; if (o != null && o.ContainsKey("name") && string.Equals(Convert.ToString(o["name"]), a.Name, StringComparison.OrdinalIgnoreCase)) there = true; }
                if (!there) list.Add(new Dictionary<string, object> { { "id", Guid.NewGuid().ToString("N").Substring(0, 12) }, { "name", a.Name }, { "out", a.Out.Length > 0 ? a.Out : "obs" }, { "on", true } });
            }
            d["accounts"] = list;
            Directory.CreateDirectory(Path.GetDirectoryName(File_));
            File.WriteAllText(File_, js.Serialize(d), new UTF8Encoding(false));
            return true;
        }
        catch (Exception) { return false; }
    }
    // Aitum's stream outputs in the OBS profile in use, for "Streams to".
    public static List<string> AitumOutputs()
    {
        var names = new List<string>();
        try
        {
            foreach (var n in new[] { "user.ini", "global.ini" })
            {
                var ini = Path.Combine(Core.Config, n);
                if (!File.Exists(ini)) continue;
                var m = Regex.Match(File.ReadAllText(ini, Encoding.UTF8), "(?m)^ProfileDir=([^\\r\\n]+)");
                if (!m.Success) continue;
                var p = Path.Combine(Core.Config, @"basic\profiles", m.Groups[1].Value.Trim(), "aitum.json");
                if (!File.Exists(p)) continue;
                var d = new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 500 }.Deserialize<Dictionary<string, object>>(File.ReadAllText(p, Encoding.UTF8));
                var outs = d.ContainsKey("outputs") ? d["outputs"] as System.Collections.IList : null;
                if (outs != null) foreach (var x in outs)
                {
                    var o = x as Dictionary<string, object>;
                    if (o != null && o.ContainsKey("type") && Convert.ToString(o["type"]) == "stream" && o.ContainsKey("name")) names.Add(Convert.ToString(o["name"]));
                }
                break;
            }
        }
        catch (Exception) { }
        return names;
    }
}

// Twitch's device sign-in, the same one the dock uses. The person types a code at
// twitch.tv/activate in their own browser; no password ever comes near this window.
static class TwitchLogin
{
    public const string ClientId = "wjjipwoapx8bnn2vkcg4w8rtwwdq3s";
    const string Scopes = "user:read:chat user:write:chat user:read:emotes moderator:manage:banned_users moderator:manage:chat_messages moderator:manage:chat_settings moderator:manage:shield_mode moderator:manage:announcements moderator:manage:shoutouts channel:manage:broadcast channel:manage:raids channel:edit:commercial channel:manage:ads channel:manage:polls channel:manage:predictions channel:read:goals clips:edit moderator:manage:automod_settings moderator:manage:blocked_terms moderator:manage:unban_requests moderator:manage:warnings moderator:manage:suspicious_users channel:manage:moderators channel:manage:vips moderator:read:followers channel:read:subscriptions user:manage:blocked_users user:manage:whispers channel:manage:redemptions bits:read channel:read:hype_train channel:read:ads channel:read:charity user:read:follows";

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
    public static void Meta(IWin32Window owner) { using (var g = MakeMeta()) g.ShowDialog(owner); }
    public static void Rumble(IWin32Window owner) { using (var g = MakeRumble()) g.ShowDialog(owner); }
    public static Guide MakeMeta()
    {
        return new Guide("How to get your Meta token",
            "One Meta token lets the dock read the live comments on your Facebook Page and your Instagram. It takes about five minutes.",
            new[] {
                new[] { "Make a free Meta app: open My Apps, click Create app and pick Other, then Business. Any name works.", "https://developers.facebook.com/apps", "developers.facebook.com/apps" },
                new[] { "Open the Graph API Explorer and pick your app at the top right.", "https://developers.facebook.com/tools/explorer/", "Graph API Explorer" },
                new[] { "Under Permissions add pages_show_list, pages_read_engagement and pages_read_user_content. For Instagram also add instagram_basic and instagram_manage_comments." },
                new[] { "Click Generate Access Token and approve it for your Page." },
                new[] { "Open the Access Token Debugger, paste the token, and click Extend Access Token so it lasts longer.", "https://developers.facebook.com/tools/debug/accesstoken/", "Access Token Debugger" },
                new[] { "Copy the long token and paste it into the Meta token box here." },
                new[] { "Instagram must be a Professional account linked to your Page.", "https://help.instagram.com/502981923235522", "How to switch to Professional" },
            },
            "The token stays locked on this PC and is only sent to Meta.");
    }
    public static Guide MakeRumble()
    {
        return new Guide("How to get your Rumble link",
            "Rumble gives you a private link that lets the dock read your live chat, rants and follows.",
            new[] {
                new[] { "Sign in to Rumble and open the Live Stream API page.", "https://rumble.com/account/livestream-api", "rumble.com/account/livestream-api" },
                new[] { "Copy the link shown there. It starts with https://rumble.com/-livestream-api/" },
                new[] { "Paste it into the Live Stream API link box here." },
            },
            "Keep this link private. It stays locked on this PC and is only sent to Rumble.");
    }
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

// Its own window, one step at a time, with the steps listed down the side.
// First time: welcome, install, your accounts (added one at a time), order, style, all set.
class Setup : Form
{
    public static readonly Color Purple = Color.FromArgb(0x5B, 0x2F, 0xC4), Ink = Color.FromArgb(0x1C, 0x1C, 0x1F), Line = Color.FromArgb(0xDD, 0xDD, 0xE3), Dim = Color.FromArgb(0x6A, 0x66, 0x7A), Good = Color.FromArgb(0x1A, 0x8A, 0x4C), Bad = Color.FromArgb(0xB0, 0x20, 0x20), Soft = Color.FromArgb(0xF5, 0xF3, 0xFB);
    const int W = 780, H = 600, Rail = 196, X0 = Rail + 26, CW = W - X0 - 26, Foot = H - 58;
    readonly Panel rail = new Panel();
    readonly Label head = new Label(), sub = new Label(), body = new Label(), now = new Label(), pct = new Label(), count = new Label();
    readonly RadioButton first = new RadioButton(), update = new RadioButton(), uninstall = new RadioButton();
    readonly Label firstNote = new Label(), updateNote = new Label(), uninstallNote = new Label();
    readonly CheckBox auto = new CheckBox(), openObs = new CheckBox();
    readonly Button back = new Button(), next = new Button();
    readonly Panel bar = new Panel(), fill = new Panel();
    readonly Panel accts = new Panel(), pickP = new Panel(), formP = new Panel(), order = new Panel(), style = new Panel();
    readonly FlowLayoutPanel cards = new FlowLayoutPanel();
    readonly Label empty = new Label();
    readonly ListBox orderList = new ListBox();
    readonly Panel preview = new Panel();
    readonly Label twStatus = new Label();
    readonly Button twButton = new Button();
    readonly System.Windows.Forms.Timer watch = new System.Windows.Forms.Timer();
    readonly List<string> outputs = new List<string>();
    readonly List<Panel> themeTiles = new List<Panel>();
    readonly List<Button> layoutButtons = new List<Button>(), splitButtons = new List<Button>();
    int step = 0;
    bool done = false, installing = false;
    string result = "";
    volatile bool twCancel = false;
    int twRun = 0;

    // Every place you can add: id, name, colour, and the letter on its tile.
    static readonly string[][] PLACES = {
        new[] { "twitch", "Twitch", "9146FF", "T" }, new[] { "tiktok", "TikTok", "FE2C55", "♪" }, new[] { "kick", "Kick", "3AC014", "K" }, new[] { "youtube", "YouTube", "FF0000", "▶" },
        new[] { "facebook", "Facebook", "1877F2", "f" }, new[] { "instagram", "Instagram", "E1306C", "◎" }, new[] { "rumble", "Rumble", "85C742", "R" }, new[] { "x", "X", "111111", "X" }, new[] { "other", "Other link", "6A667A", "↗" } };
    static string[] Place(string p) { foreach (var x in PLACES) if (x[0] == p) return x; return PLACES[8]; }
    static Color Hex(string h) { return Color.FromArgb(Convert.ToInt32(h.Substring(0, 2), 16), Convert.ToInt32(h.Substring(2, 2), 16), Convert.ToInt32(h.Substring(4, 2), 16)); }

    // Some of the dock's themes: id, name, group, background, box, accent. Light ones use dark text.
    static readonly string[][] THEMES = {
        new[] { "classic", "Classic", "Still", "1f2126", "2b2d35", "7b4fe0" }, new[] { "neon", "Neon Night", "Still", "0a0e1a", "111a2e", "22d3ee" }, new[] { "ember", "Ember", "Still", "1a1310", "261b16", "ff7a1a" },
        new[] { "forest", "Forest", "Still", "0e1915", "15241e", "34d399" }, new[] { "midnight", "Midnight Blue", "Still", "0b1020", "141b33", "6366f1" }, new[] { "rosegold", "Rose Gold", "Still", "1a1416", "271d20", "e8a0a8" },
        new[] { "daylight", "Daylight", "Light", "f6f3ee", "ffffff", "5b4bd6" }, new[] { "ice", "Ice", "Light", "eef6fb", "ffffff", "0284c7" }, new[] { "peach", "Peach", "Light", "fff4ee", "ffffff", "ea580c" },
        new[] { "galaxy", "Galaxy", "Moving", "05060f", "10122a", "8b5cf6" }, new[] { "synth", "Synthwave", "Moving", "0d0221", "1a0b3a", "ff2bd6" }, new[] { "borealis", "Northern Lights", "Moving", "050b14", "0e1a26", "34d399" } };
    static string[] ThemeOf(string id) { foreach (var t in THEMES) if (t[0] == id) return t; return THEMES[0]; }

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
        // The side: logo, name, and the steps.
        rail.SetBounds(0, 0, Rail, H);
        rail.BackColor = Soft;
        var logo = new PictureBox { SizeMode = PictureBoxSizeMode.Zoom };
        using (var st = Assembly.GetExecutingAssembly().GetManifestResourceStream("logo.png")) logo.Image = new Bitmap(st);
        logo.SetBounds(18, 20, 36, 36);
        var title = new Label { Text = "Multi Chat Hub", Font = new Font("Segoe UI", 11f, FontStyle.Bold), Location = new Point(62, 18), AutoSize = true, BackColor = Color.Transparent };
        var ver = new Label { Text = Core.Version, ForeColor = Dim, Location = new Point(63, 38), AutoSize = true, BackColor = Color.Transparent };
        rail.Controls.AddRange(new Control[] { logo, title, ver });
        rail.Paint += (s, e) => PaintRail(e.Graphics);
        Buffer(rail);
        var edge = new Label { BackColor = Line };
        edge.SetBounds(Rail, 0, 1, H);

        head.Font = new Font("Segoe UI", 15f, FontStyle.Bold);
        head.SetBounds(X0, 24, CW, 34);
        sub.ForeColor = Dim;
        sub.SetBounds(X0, 60, CW, 24);
        body.SetBounds(X0, 100, CW, 300);
        // Each choice: a bold name and one line under it saying what happens.
        int cy = 102;
        foreach (var c in new[] { Tuple.Create(first, firstNote, "First time setup", "Installs it, then helps you add your accounts, put them in order and pick a style."),
                                  Tuple.Create(update, updateNote, "Update to " + Core.Version, "Just updates. Your accounts and settings are kept."),
                                  Tuple.Create(uninstall, uninstallNote, "Uninstall", "Removes everything: the dock, its docks in OBS, saved sign-ins, keys and chat history.") })
        {
            c.Item1.Text = c.Item3;
            c.Item1.Font = new Font("Segoe UI", 10.5f, FontStyle.Bold);
            c.Item1.SetBounds(X0 + 2, cy, CW, 26);
            c.Item2.Text = c.Item4;
            c.Item2.ForeColor = Dim;
            c.Item2.SetBounds(X0 + 22, cy + 26, CW - 22, 40);
            c.Item1.CheckedChanged += delegate { Show(step); };
            cy += 76;
        }
        if (Core.Installed) update.Checked = true; else first.Checked = true;
        update.Enabled = uninstall.Enabled = Core.Installed;
        if (!Core.Installed) { updateNote.Text = "Not installed yet."; uninstallNote.Text = "Not installed yet."; }
        auto.Text = "Connect to OBS by itself, with no password to copy";
        auto.Checked = true;
        auto.SetBounds(X0 + 2, cy + 8, CW, 26);
        auto.CheckedChanged += delegate { AutoConnect.Wanted = auto.Checked; };
        openObs.Text = "Open OBS now";
        openObs.Checked = true;
        openObs.SetBounds(X0 + 2, Foot - 48, 400, 26);
        bar.SetBounds(X0, 112, CW, 18);
        bar.BackColor = Color.FromArgb(0xEB, 0xE8, 0xF2);
        fill.BackColor = Purple;
        fill.SetBounds(0, 0, 0, 18);
        bar.Controls.Add(fill);
        now.SetBounds(X0, 140, CW - 110, 22);
        now.ForeColor = Dim;
        pct.SetBounds(X0 + CW - 100, 140, 100, 22);
        pct.TextAlign = ContentAlignment.TopRight;
        pct.ForeColor = Dim;
        count.SetBounds(X0, Foot + 8, 200, 22);
        count.ForeColor = Dim;
        outputs.AddRange(GoLiveStore.AitumOutputs());
        BuildAccounts();
        BuildOrder();
        BuildStyle();
        Style(back, W - 26 - 108 - 12 - 108, false);
        Style(next, W - 26 - 108, true);
        back.Text = "Back";
        back.Click += delegate { Show(step == 5 && Accounts.List.Count < 2 ? 3 : step == 6 ? 1 : step - 1); };
        next.Click += delegate { Next(); };
        AcceptButton = next;
        watch.Interval = 1000;
        watch.Tick += delegate { if (step == 1) Show(1); };
        FormClosing += (s, e) => { if (installing) e.Cancel = true; twCancel = true; };
        var footLine = new Label { BackColor = Line };
        footLine.SetBounds(Rail + 1, Foot - 14, W - Rail, 1);
        Controls.AddRange(new Control[] { rail, edge, head, sub, first, firstNote, update, updateNote, uninstall, uninstallNote, auto, openObs, bar, now, pct, accts, order, style, body, footLine, count, back, next });
        Show(0);
    }
    static void Buffer(Control c) { typeof(Control).InvokeMember("DoubleBuffered", BindingFlags.SetProperty | BindingFlags.Instance | BindingFlags.NonPublic, null, c, new object[] { true }); }
    static TextBox Box(string hint, bool secret)
    {
        var b = new TextBox { BorderStyle = BorderStyle.FixedSingle, UseSystemPasswordChar = secret };
        b.HandleCreated += delegate { SendMessage(b.Handle, 0x1501, (IntPtr)1, hint); }; // grey hint text
        return b;
    }
    [System.Runtime.InteropServices.DllImport("user32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)]
    static extern IntPtr SendMessage(IntPtr h, int msg, IntPtr w, string l);

    /* ---------- the steps down the side ---------- */
    string[] RailSteps()
    {
        if (first.Checked) return new[] { "Welcome", "Install", "Your accounts", "Order", "Style", "All set" };
        return new[] { "Welcome", update.Checked ? "Update" : "Remove", "Done" };
    }
    int RailAt()
    {
        if (step == 0) return 0;
        if (step <= 2) return 1;
        if (!first.Checked) return 2;
        return step - 1;
    }
    void PaintRail(Graphics g)
    {
        g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
        var steps = RailSteps();
        int at = RailAt();
        using (var f = new Font("Segoe UI", 10f)) using (var fb = new Font("Segoe UI", 10f, FontStyle.Bold)) using (var small = new Font("Segoe UI", 8.5f, FontStyle.Bold))
            for (int i = 0; i < steps.Length; i++)
            {
                int y = 84 + i * 40;
                bool past = i < at || (i == at && step == 6 && done);
                if (i == at && !past) using (var b = new SolidBrush(Color.FromArgb(0xE7, 0xE0, 0xFA))) g.FillRectangle(b, 0, y - 5, Rail, 34);
                var circle = new Rectangle(18, y, 24, 24);
                if (past) { using (var b = new SolidBrush(Good)) g.FillEllipse(b, circle); TextRenderer.DrawText(g, "✓", small, circle, Color.White, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter); }
                else if (i == at) { using (var b = new SolidBrush(Purple)) g.FillEllipse(b, circle); TextRenderer.DrawText(g, (i + 1).ToString(), small, circle, Color.White, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter); }
                else { using (var p = new Pen(Color.FromArgb(0xC4, 0xC0, 0xD0), 1.5f)) g.DrawEllipse(p, circle); TextRenderer.DrawText(g, (i + 1).ToString(), small, circle, Dim, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter); }
                TextRenderer.DrawText(g, steps[i], i == at ? fb : f, new Point(52, y + 2), i > at ? Dim : Ink);
            }
    }

    /* ---------- your accounts ---------- */
    void BuildAccounts()
    {
        accts.SetBounds(X0, 92, CW, Foot - 14 - 92 - 8);
        cards.SetBounds(0, 0, CW, 150);
        cards.FlowDirection = FlowDirection.TopDown;
        cards.WrapContents = false;
        cards.AutoScroll = true;
        empty.Text = "Nothing added yet. Pick a place below to add your first account.";
        empty.ForeColor = Dim;
        empty.SetBounds(0, 8, CW, 24);
        pickP.SetBounds(0, 160, CW, accts.Height - 160);
        formP.BackColor = Soft;
        formP.Visible = false;
        var addHead = new Label { Text = "Add an account", Font = new Font("Segoe UI", 10f, FontStyle.Bold), AutoSize = true, Location = new Point(0, 0) };
        pickP.Controls.Add(addHead);
        int x = 0, bw = (CW - 24) / 4;
        for (int i = 0; i < 4; i++) { pickP.Controls.Add(PlaceButton(PLACES[i], x, 28, bw, 44)); x += bw + 8; }
        var more = new Label { Text = "More places", Font = new Font("Segoe UI", 9.5f, FontStyle.Bold), ForeColor = Dim, AutoSize = true, Location = new Point(0, 86) };
        pickP.Controls.Add(more);
        x = 0; bw = (CW - 32) / 5;
        for (int i = 4; i < PLACES.Length; i++) { pickP.Controls.Add(PlaceButton(PLACES[i], x, 112, bw, 38)); x += bw + 8; }
        var note = new Label { Text = "Even two of the same is fine: each keeps its own sign-in, and each TikTok gets its own Live Center window. Nothing is saved until the end, and then only on this PC, locked.", ForeColor = Dim };
        note.SetBounds(0, 166, CW, 66);
        pickP.Controls.Add(note);
        twButton.Text = "Sign in with Twitch";
        twButton.FlatStyle = FlatStyle.Flat;
        twButton.FlatAppearance.BorderColor = Purple;
        twButton.ForeColor = Purple;
        twButton.BackColor = Color.White;
        twButton.Click += delegate { TwitchStart(); };
        twStatus.ForeColor = Dim;
        accts.Controls.AddRange(new Control[] { empty, cards, pickP, formP });
    }
    Button PlaceButton(string[] p, int x, int y, int w, int h)
    {
        var b = new Button { Text = "  " + p[1], TextAlign = ContentAlignment.MiddleLeft, FlatStyle = FlatStyle.Flat, BackColor = Color.White, Font = new Font("Segoe UI", h > 40 ? 10f : 9f, FontStyle.Bold) };
        b.FlatAppearance.BorderColor = Line;
        b.SetBounds(x, y, w, h);
        var c = Hex(p[2]);
        b.Paint += (s, e) => { using (var br = new SolidBrush(c)) e.Graphics.FillRectangle(br, 0, 0, 5, b.Height); };
        b.Click += delegate { OpenForm(p[0]); };
        return b;
    }
    void DrawCards()
    {
        cards.SuspendLayout();
        cards.Controls.Clear();
        foreach (var a in Accounts.List) cards.Controls.Add(Card(a));
        cards.ResumeLayout();
        empty.Visible = Accounts.List.Count == 0;
        count.Text = Accounts.List.Count == 0 ? "" : Accounts.List.Count + " added";
    }
    string SubOf(Acct a)
    {
        if (a.P == "twitch") return "Signed in with Twitch";
        if (a.P == "tiktok") return "TikTok · streams to " + (a.Out == "obs" || a.Out.Length == 0 ? "OBS's own stream" : "Aitum: " + a.Out) + (Accounts.Keys.ContainsKey("tiktok") ? " · key saved" : "");
        if (a.P == "youtube") return "YouTube" + (Accounts.Keys.ContainsKey("youtube") ? " · key saved" : " · add the key later in the dock");
        if (a.P == "facebook" || a.P == "instagram") return Place(a.P)[1] + (Accounts.Keys.ContainsKey("meta") ? " · token saved" : " · add the token later in the dock");
        if (a.P == "rumble") return "Rumble" + (Accounts.Keys.ContainsKey("rumble") ? " · link saved" : " · add the link later in the dock");
        if (a.P == "x" || a.P == "other") return "Link only";
        return Place(a.P)[1];
    }
    Control Card(Acct a)
    {
        var p = Place(a.P);
        var c = new Panel { Width = CW - 24, Height = 46, BackColor = Color.White, Margin = new Padding(0, 0, 0, 6) };
        c.Paint += (s, e) => { using (var pen = new Pen(Line)) e.Graphics.DrawRectangle(pen, 0, 0, c.Width - 1, c.Height - 1); };
        var tile = new Label { Text = p[3], BackColor = Hex(p[2]), ForeColor = Color.White, TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Segoe UI", 10f, FontStyle.Bold) };
        tile.SetBounds(10, 10, 26, 26);
        var n = new Label { Text = a.Name.Length == 0 ? p[1] : a.Name, Font = new Font("Segoe UI", 10f, FontStyle.Bold), AutoEllipsis = true };
        n.SetBounds(46, 4, c.Width - 110, 20);
        var s2 = new Label { Text = SubOf(a), ForeColor = Dim, Font = new Font("Segoe UI", 8.5f), AutoEllipsis = true };
        s2.SetBounds(46, 24, c.Width - 110, 18);
        var ok = new Label { Text = "✓", ForeColor = Good, Font = new Font("Segoe UI", 11f, FontStyle.Bold), TextAlign = ContentAlignment.MiddleCenter };
        ok.SetBounds(c.Width - 64, 10, 24, 26);
        var rm = new Button { Text = "✕", FlatStyle = FlatStyle.Flat, ForeColor = Dim, AccessibleName = "Remove " + n.Text };
        rm.FlatAppearance.BorderSize = 0;
        rm.SetBounds(c.Width - 36, 9, 28, 28);
        rm.Click += delegate { Accounts.List.Remove(a); DrawCards(); };
        c.Controls.AddRange(new Control[] { tile, n, s2, ok, rm });
        return c;
    }

    // The form for one place. A key is shared by every account of its kind, as in the dock.
    void OpenForm(string place)
    {
        var p = Place(place);
        formP.SuspendLayout();
        formP.Controls.Clear();
        int fy = 12;
        var title = new Label { Text = place == "other" ? "Add a link" : place == "x" ? "Add your X page" : "Add a " + p[1] + " account", Font = new Font("Segoe UI", 10.5f, FontStyle.Bold), AutoSize = true, Location = new Point(14, fy) };
        formP.Controls.Add(title);
        fy += 36;
        TextBox name = null, key = null;
        ComboBox to = null;
        Func<string, Control, Control> row = (label, ctl) =>
        {
            var l = new Label { Text = label, Location = new Point(14, fy + 4), Size = new Size(140, 22) };
            ctl.SetBounds(160, fy, CW - 180, 26);
            formP.Controls.Add(l);
            formP.Controls.Add(ctl);
            fy += 36;
            return ctl;
        };
        int lx = 14;
        Action<string, Action> link = (text, go) =>
        {
            var l = new LinkLabel { Text = text, AutoSize = true, LinkColor = Purple, Location = new Point(lx, fy) };
            l.LinkClicked += delegate { go(); };
            formP.Controls.Add(l);
            lx += TextRenderer.MeasureText(text, Font).Width + 18;
        };
        Action<string> note = (text) =>
        {
            var l = new Label { Text = text, ForeColor = Dim, Font = new Font("Segoe UI", 9f) };
            l.SetBounds(14, fy, CW - 34, 36);
            formP.Controls.Add(l);
            fy += 38;
        };
        Func<string, string> keyHint = (k) => Accounts.Keys.ContainsKey(k) ? "saved; leave empty to keep it" : "optional";
        if (place == "twitch")
        {
            twButton.SetBounds(14, fy, 190, 32);
            twButton.Enabled = true;
            formP.Controls.Add(twButton);
            fy += 40;
            twStatus.SetBounds(14, fy, CW - 34, 44);
            twStatus.ForeColor = Dim;
            twStatus.Text = "Opens twitch.tv/activate in your browser. You approve it there; no password is typed here.";
            formP.Controls.Add(twStatus);
            fy += 48;
            note("For a second Twitch account, sign out of Twitch in your browser first, then sign in again here.");
        }
        else if (place == "tiktok")
        {
            name = (TextBox)row("Username", Box("@username", false));
            key = (TextBox)row("Euler Stream key", Box(keyHint("tiktok"), true));
            to = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList };
            foreach (var o in outputs) to.Items.Add("Aitum: " + o);
            to.Items.Add("OBS's own stream (Settings, Stream)");
            int pick = -1;
            for (int i = 0; i < outputs.Count && pick < 0; i++) { var o = outputs[i]; if (o.IndexOf("tiktok", StringComparison.OrdinalIgnoreCase) >= 0 && !Accounts.List.Exists(a => a.Out == o)) pick = i; }
            to.SelectedIndex = pick >= 0 ? pick : outputs.Count;
            row("Streams to", to);
            note("TikTok Go Live opens its own Live Center window for this account, so it never mixes with your other TikTok. You sign in there yourself the first time.");
            link("How to get the key", () => Guide.TikTok(this));
            link("eulerstream.com", () => OpenLink("https://www.eulerstream.com"));
            fy += 28;
        }
        else if (place == "kick") { name = (TextBox)row("Channel name", Box("your Kick name", false)); note("Kick only needs your name."); }
        else if (place == "youtube")
        {
            name = (TextBox)row("Channel", Box("@handle", false));
            key = (TextBox)row("YouTube API key", Box(keyHint("youtube"), true));
            link("How to get the key", () => Guide.YouTube(this));
            link("Find my @handle", () => OpenLink("https://www.youtube.com/account_advanced"));
            fy += 28;
        }
        else if (place == "facebook" || place == "instagram")
        {
            name = (TextBox)row(place == "facebook" ? "Page name" : "Username", Box(place == "facebook" ? "your Facebook Page's name" : "@username", false));
            key = (TextBox)row("Meta token", Box(keyHint("meta"), true));
            note(place == "facebook" ? "Reads the live chat of your Facebook Page. One token works for Facebook and Instagram." : "Needs a Professional account linked to a Facebook Page. One token works for Facebook and Instagram.");
            link("How to get the token", () => Guide.Meta(this));
            fy += 28;
        }
        else if (place == "rumble")
        {
            name = (TextBox)row("Channel name", Box("your Rumble name", false));
            key = (TextBox)row("Live Stream API link", Box(keyHint("rumble"), true));
            link("How to get the link", () => Guide.Rumble(this));
            fy += 28;
        }
        else
        {
            name = (TextBox)row(place == "x" ? "Your X page" : "Link", Box(place == "x" ? "https://x.com/yourname" : "https://...", false));
            note(place == "x" ? "Link only. X does not let apps read live chat, so this opens your X page from the dock." : "Any page, such as a pop-out chat. It opens from the dock.");
        }
        var problem = new Label { ForeColor = Bad };
        problem.SetBounds(14, fy, CW - 34, 22);
        formP.Controls.Add(problem);
        fy += 26;
        var cancel = new Button { Text = place == "twitch" ? "Close" : "Cancel", FlatStyle = FlatStyle.Flat, BackColor = Color.White };
        cancel.FlatAppearance.BorderColor = Line;
        cancel.Click += delegate { twCancel = true; twRun++; CloseForm(); };
        if (place != "twitch")
        {
            var add = new Button { Text = "Add", FlatStyle = FlatStyle.Flat, BackColor = Purple, ForeColor = Color.White };
            add.FlatAppearance.BorderColor = Purple;
            add.SetBounds(14, fy, 84, 32);
            add.Click += delegate
            {
                var bad = TryAdd(place, name.Text.Trim(), key == null ? "" : key.Text.Trim(), to == null ? "" : to.SelectedIndex >= outputs.Count ? "obs" : outputs[to.SelectedIndex]);
                if (bad != null) { problem.Text = bad; return; }
                CloseForm();
            };
            formP.Controls.Add(add);
            AcceptButton = add;
            cancel.SetBounds(106, fy, 84, 32);
        }
        else cancel.SetBounds(14, fy, 84, 32);
        formP.Controls.Add(cancel);
        int fh = Math.Min(accts.Height - 60, fy + 46);
        formP.SetBounds(0, accts.Height - fh, CW, fh);
        cards.Height = formP.Top - 8;
        formP.ResumeLayout();
        pickP.Visible = false;
        formP.Visible = true;
        if (name != null) name.Focus();
    }
    void CloseForm()
    {
        formP.Visible = false;
        pickP.Visible = true;
        cards.Height = 150;
        AcceptButton = next;
        DrawCards();
    }
    static string HandleOf(string t)
    {
        t = t.Trim().TrimEnd('/');
        int q = t.IndexOf('?'); if (q >= 0) t = t.Substring(0, q);
        if (t.Contains("/")) t = t.Substring(t.LastIndexOf('/') + 1);
        return t.TrimStart('@');
    }
    // Returns a problem to show, or null once it is added.
    string TryAdd(string place, string text, string key, string output)
    {
        string name = text;
        if (place == "tiktok" || place == "instagram") { name = HandleOf(text); if (!Regex.IsMatch(name, "^[\\w.]{1,40}$")) return "That does not look like a username."; }
        else if (place == "kick" || place == "rumble") { name = HandleOf(text); if (!Regex.IsMatch(name, "^[\\w-]{1,40}$")) return "That does not look like a channel name."; }
        else if (place == "youtube") { if (text.Length == 0 || text.Length > 200 || Regex.IsMatch(text, "\\s")) return "Type your @handle or channel link."; }
        else if (place == "facebook") { if (text.Length == 0 || text.Length > 75) return "Type your Page's name."; }
        else
        {
            if (place == "x" && Regex.IsMatch(text, "^@?\\w{1,15}$")) name = "https://x.com/" + text.TrimStart('@');
            if (!Regex.IsMatch(name, "^https://[^\\s\"<>]{3,300}$", RegexOptions.IgnoreCase)) return "Type a link that starts with https://";
        }
        if (Accounts.List.Exists(a => a.P == place && string.Equals(a.Name, name, StringComparison.OrdinalIgnoreCase))) return "This one is already added.";
        if (place == "tiktok" && output != "obs" && Accounts.List.Exists(a => a.P == "tiktok" && a.Out == output)) return "Another TikTok account streams to " + output + ". Pick a different one.";
        string kind = place == "facebook" || place == "instagram" ? "meta" : place;
        if (key.Length > 0)
        {
            if (key.Length < 8 || key.Length > 600 || Regex.IsMatch(key, "\\s")) return "That key does not look right. Copy it again.";
            if (place == "rumble" && key.StartsWith("http", StringComparison.OrdinalIgnoreCase) && !key.StartsWith("https://rumble.com/", StringComparison.OrdinalIgnoreCase)) return "The Rumble link starts with https://rumble.com/";
            Accounts.Keys[kind] = key;
        }
        Accounts.List.Add(new Acct { P = place, Name = name, Out = output });
        return null;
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
                    if (run != twRun) return;
                    var name = Convert.ToString(t["name"]);
                    Accounts.List.RemoveAll(x => x.P == "twitch" && name.Length > 0 && string.Equals(x.Name, name, StringComparison.OrdinalIgnoreCase));
                    Accounts.List.Add(new Acct { P = "twitch", Name = name, Twitch = t });
                    CloseForm();
                });
            }
            catch (Exception e)
            {
                var msg = e.Message;
                BeginInvoke((Action)delegate { if (run != twRun) return; twStatus.ForeColor = Bad; twStatus.Text = msg; twButton.Enabled = true; });
            }
        });
        th.IsBackground = true;
        th.Start();
    }

    /* ---------- order ---------- */
    void BuildOrder()
    {
        order.SetBounds(X0, 92, CW, 400);
        orderList.SetBounds(0, 0, CW - 130, 300);
        orderList.DrawMode = DrawMode.OwnerDrawFixed;
        orderList.ItemHeight = 40;
        orderList.BorderStyle = BorderStyle.FixedSingle;
        orderList.DrawItem += (s, e) =>
        {
            if (e.Index < 0 || e.Index >= Accounts.List.Count) return;
            var a = Accounts.List[e.Index];
            bool sel = (e.State & DrawItemState.Selected) != 0;
            using (var b = new SolidBrush(sel ? Color.FromArgb(0xEE, 0xE9, 0xFC) : Color.White)) e.Graphics.FillRectangle(b, e.Bounds);
            var p = Place(a.P);
            var r = new Rectangle(e.Bounds.X + 10, e.Bounds.Y + 8, 24, 24);
            using (var b = new SolidBrush(Hex(p[2]))) e.Graphics.FillRectangle(b, r);
            using (var f = new Font("Segoe UI", 9.5f, FontStyle.Bold)) TextRenderer.DrawText(e.Graphics, p[3], f, r, Color.White, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
            TextRenderer.DrawText(e.Graphics, (e.Index + 1) + ".  " + (a.Name.Length > 0 ? a.Name : p[1]) + "   ·   " + p[1], Font, new Point(e.Bounds.X + 44, e.Bounds.Y + 10), Ink);
            using (var pen = new Pen(Line)) e.Graphics.DrawLine(pen, e.Bounds.Left, e.Bounds.Bottom - 1, e.Bounds.Right, e.Bounds.Bottom - 1);
        };
        var up = new Button { Text = "▲  Up", FlatStyle = FlatStyle.Flat, BackColor = Color.White };
        var down = new Button { Text = "▼  Down", FlatStyle = FlatStyle.Flat, BackColor = Color.White };
        up.FlatAppearance.BorderColor = Line;
        down.FlatAppearance.BorderColor = Line;
        up.SetBounds(CW - 116, 0, 116, 34);
        down.SetBounds(CW - 116, 42, 116, 34);
        up.Click += delegate { MoveBy(-1); };
        down.Click += delegate { MoveBy(1); };
        var n = new Label { Text = "This is the order of the boxes at the top of the dock. Pick one and move it up or down. You can change it any time in the dock.", ForeColor = Dim };
        n.SetBounds(0, 310, CW, 44);
        order.Controls.AddRange(new Control[] { orderList, up, down, n });
    }
    void FillOrder()
    {
        orderList.Items.Clear();
        foreach (var a in Accounts.List) orderList.Items.Add(a.Name);
        if (Accounts.List.Count > 0) orderList.SelectedIndex = 0;
    }
    void MoveBy(int by)
    {
        int i = orderList.SelectedIndex, j = i + by;
        if (i < 0 || j < 0 || j >= Accounts.List.Count) return;
        var a = Accounts.List[i];
        Accounts.List.RemoveAt(i);
        Accounts.List.Insert(j, a);
        FillOrder();
        orderList.SelectedIndex = j;
    }

    /* ---------- style ---------- */
    void BuildStyle()
    {
        style.SetBounds(X0, 92, CW, Foot - 14 - 92 - 6);
        var left = new Panel { AutoScroll = true };
        left.SetBounds(0, 0, 344, style.Height);
        int y = 0, col = 0;
        string group = null;
        foreach (var t in THEMES)
        {
            if (t[2] != group)
            {
                if (group != null) y += 58;
                group = t[2];
                left.Controls.Add(new Label { Text = group, Font = new Font("Segoe UI", 9f, FontStyle.Bold), ForeColor = Dim, Location = new Point(0, y), AutoSize = true });
                y += 22;
                col = 0;
            }
            else if (col == 3) { col = 0; y += 58; }
            left.Controls.Add(ThemeTile(t, col * 106, y));
            col++;
        }
        y += 66;
        left.Controls.Add(new Label { Text = "Top of the dock", Font = new Font("Segoe UI", 9f, FontStyle.Bold), ForeColor = Dim, Location = new Point(0, y), AutoSize = true });
        y += 22;
        var lays = new[] { new[] { "boxes", "Boxes" }, new[] { "scoreboard", "Scoreboard" }, new[] { "switcher", "Switcher" }, new[] { "rows", "Folding rows" } };
        for (int i = 0; i < 4; i++)
        {
            var id = lays[i][0];
            var b = Toggle(lays[i][1], (i % 2) * 160, y + (i / 2) * 40, 152, 34);
            b.Tag = id;
            b.Click += delegate { Accounts.Layout = id; Accounts.LookPicked = true; Restyle(); };
            layoutButtons.Add(b);
            left.Controls.Add(b);
        }
        y += 88;
        left.Controls.Add(new Label { Text = "Chat and Activity", Font = new Font("Segoe UI", 9f, FontStyle.Bold), ForeColor = Dim, Location = new Point(0, y), AutoSize = true });
        y += 22;
        for (int i = 0; i < 2; i++)
        {
            bool on = i == 0;
            var b = Toggle(on ? "Side by side" : "Activity in its own tab", i * 160, y, 152, 40);
            b.Tag = on;
            b.Click += delegate { Accounts.Split = on; Accounts.LookPicked = true; Restyle(); };
            splitButtons.Add(b);
            left.Controls.Add(b);
        }
        left.Controls.Add(new Label { Location = new Point(0, y + 48), Size = new Size(1, 10) }); // room at the bottom
        preview.SetBounds(360, 0, CW - 360, 330);
        preview.Paint += (s, e) => PaintPreview(e.Graphics);
        Buffer(preview);
        var pn = new Label { Text = "A preview. You can change all of it later in Settings.", ForeColor = Dim, Font = new Font("Segoe UI", 8.5f) };
        pn.SetBounds(360, 336, CW - 360, 36);
        style.Controls.AddRange(new Control[] { left, preview, pn });
        Restyle();
    }
    static Button Toggle(string text, int x, int y, int w, int h)
    {
        var b = new Button { Text = text, FlatStyle = FlatStyle.Flat, BackColor = Color.White };
        b.SetBounds(x, y, w, h);
        return b;
    }
    Panel ThemeTile(string[] t, int x, int y)
    {
        var p = new Panel { Tag = t[0], Cursor = Cursors.Hand };
        p.SetBounds(x, y, 100, 52);
        p.Paint += (s, e) =>
        {
            var g = e.Graphics;
            bool sel = Accounts.Theme == t[0];
            using (var b = new SolidBrush(Hex(t[3]))) g.FillRectangle(b, 4, 4, 30, 22);
            using (var b = new SolidBrush(Hex(t[4]))) g.FillRectangle(b, 34, 4, 31, 22);
            using (var b = new SolidBrush(Hex(t[5]))) g.FillRectangle(b, 65, 4, 31, 22);
            TextRenderer.DrawText(g, t[1], Font, new Rectangle(4, 28, 94, 20), Ink, TextFormatFlags.Left | TextFormatFlags.EndEllipsis);
            using (var pen = new Pen(sel ? Purple : Line, sel ? 2f : 1f)) g.DrawRectangle(pen, sel ? 1 : 0, sel ? 1 : 0, p.Width - (sel ? 3 : 1), p.Height - (sel ? 3 : 1));
        };
        p.Click += delegate { Accounts.Theme = t[0]; Accounts.LookPicked = true; Restyle(); };
        themeTiles.Add(p);
        return p;
    }
    void Restyle()
    {
        foreach (var t in themeTiles) t.Invalidate();
        foreach (var b in layoutButtons) Pick(b, (string)b.Tag == Accounts.Layout);
        foreach (var b in splitButtons) Pick(b, (bool)b.Tag == Accounts.Split);
        preview.Invalidate();
    }
    static void Pick(Button b, bool on)
    {
        b.BackColor = on ? Color.FromArgb(0xF1, 0xEC, 0xFF) : Color.White;
        b.FlatAppearance.BorderColor = on ? Purple : Line;
        b.FlatAppearance.BorderSize = on ? 2 : 1;
        b.Font = new Font("Segoe UI", 9.5f, on ? FontStyle.Bold : FontStyle.Regular);
    }
    // A small picture of the dock in the theme, layout and split picked.
    void PaintPreview(Graphics g)
    {
        var t = ThemeOf(Accounts.Theme);
        bool light = t[2] == "Light";
        Color bg = Hex(t[3]), box = Hex(t[4]), acc = Hex(t[5]), text = light ? Color.FromArgb(0x24, 0x21, 0x1D) : Color.FromArgb(0xF1, 0xF1, 0xF4), dim = light ? Color.FromArgb(0x6F, 0x67, 0x5C) : Color.FromArgb(0xA5, 0xA6, 0xB1);
        g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
        int w = preview.Width, h = preview.Height;
        using (var b = new SolidBrush(bg)) g.FillRectangle(b, 0, 0, w, h);
        if (t[2] == "Moving") using (var b = new System.Drawing.Drawing2D.LinearGradientBrush(new Rectangle(0, 0, w, h), Color.FromArgb(70, acc), Color.FromArgb(0, acc), 60f)) g.FillRectangle(b, 0, 0, w, h);
        using (var f = new Font("Segoe UI", 8f)) using (var fb = new Font("Segoe UI", 8f, FontStyle.Bold)) using (var bx = new SolidBrush(box))
        {
            g.FillRectangle(bx, 8, 8, w - 16, 22);
            TextRenderer.DrawText(g, "All accounts", fb, new Point(14, 12), text);
            TextRenderer.DrawText(g, "128 watching", f, new Rectangle(w - 100, 12, 86, 14), acc, TextFormatFlags.Right);
            int y = 36;
            var shown = new List<Acct>();
            foreach (var a in Accounts.List) if (a.P != "x" && a.P != "other" && shown.Count < 3) shown.Add(a);
            if (shown.Count == 0) { shown.Add(new Acct { P = "twitch", Name = "You" }); shown.Add(new Acct { P = "tiktok", Name = "You" }); }
            if (Accounts.Layout == "switcher") shown = shown.GetRange(0, 1);
            if (Accounts.Layout == "scoreboard")
            {
                int cw = (w - 16 - 4 * (shown.Count - 1)) / shown.Count;
                for (int i = 0; i < shown.Count; i++)
                {
                    int x = 8 + i * (cw + 4);
                    g.FillRectangle(bx, x, y, cw, 34);
                    using (var b = new SolidBrush(Hex(Place(shown[i].P)[2]))) g.FillRectangle(b, x, y, cw, 3);
                    TextRenderer.DrawText(g, (40 + i * 22).ToString(), fb, new Rectangle(x, y + 5, cw, 14), text, TextFormatFlags.HorizontalCenter);
                    TextRenderer.DrawText(g, Place(shown[i].P)[1], f, new Rectangle(x, y + 19, cw, 14), dim, TextFormatFlags.HorizontalCenter | TextFormatFlags.EndEllipsis);
                }
                y += 40;
            }
            else
            {
                int rh = Accounts.Layout == "rows" ? 18 : 26;
                foreach (var a in shown)
                {
                    g.FillRectangle(bx, 8, y, w - 16, rh);
                    using (var b = new SolidBrush(Hex(Place(a.P)[2]))) g.FillRectangle(b, 8, y, 3, rh);
                    var label = (Accounts.Layout == "switcher" ? "‹  " : "") + (a.Name.Length > 0 ? a.Name : Place(a.P)[1]);
                    TextRenderer.DrawText(g, label, fb, new Rectangle(16, y + (rh - 14) / 2, w - 96, 14), text, TextFormatFlags.EndEllipsis);
                    TextRenderer.DrawText(g, Place(a.P)[1] + (Accounts.Layout == "switcher" ? "  ›" : ""), f, new Rectangle(w - 84, y + (rh - 14) / 2, 70, 14), dim, TextFormatFlags.Right);
                    y += rh + 4;
                }
            }
            y += 4;
            string[] tabs = Accounts.Split ? new[] { "Chat", "Stream" } : new[] { "Chat", "Activity", "Stream" };
            int tx = 10;
            for (int i = 0; i < tabs.Length; i++)
            {
                TextRenderer.DrawText(g, tabs[i], i == 0 ? fb : f, new Point(tx, y), i == 0 ? text : dim);
                if (i == 0) using (var b = new SolidBrush(acc)) g.FillRectangle(b, tx, y + 16, TextRenderer.MeasureText(tabs[i], fb).Width - 4, 2);
                tx += TextRenderer.MeasureText(tabs[i], f).Width + 8;
            }
            y += 26;
            int chatW = Accounts.Split ? (w - 16) * 56 / 100 : w - 16;
            var lines = new[] { new[] { "mia", " hi chat!" }, new[] { "kayla", " love this" }, new[] { "Grimm", " gg" }, new[] { "jj", " lets go" } };
            var cols = new[] { acc, Color.FromArgb(0xFE, 0x2C, 0x55), Color.FromArgb(0x91, 0x46, 0xFF), Color.FromArgb(0x3A, 0xC0, 0x14) };
            for (int i = 0; i < lines.Length && y + i * 20 < h - 16; i++)
            {
                int nw = TextRenderer.MeasureText(lines[i][0], fb).Width - 6;
                TextRenderer.DrawText(g, lines[i][0], fb, new Point(10, y + i * 20), cols[i]);
                TextRenderer.DrawText(g, lines[i][1], f, new Rectangle(10 + nw, y + i * 20, chatW - nw - 4, 16), text, TextFormatFlags.EndEllipsis);
            }
            if (Accounts.Split)
            {
                int ax = 8 + chatW + 6, aw = w - ax - 8;
                var acts = new[] { "mia sent Rose", "Grimm subscribed", "kayla followed" };
                for (int i = 0; i < acts.Length; i++)
                {
                    g.FillRectangle(bx, ax, y + i * 34, aw, 30);
                    using (var b = new SolidBrush(acc)) g.FillRectangle(b, ax, y + i * 34, 2, 30);
                    TextRenderer.DrawText(g, acts[i], f, new Rectangle(ax + 6, y + i * 34 + 2, aw - 8, 26), text, TextFormatFlags.WordBreak | TextFormatFlags.EndEllipsis);
                }
            }
        }
        using (var pen = new Pen(Line)) g.DrawRectangle(pen, 0, 0, w - 1, h - 1);
    }

    /* ---------- moving between steps ---------- */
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

    bool Removing { get { return Core.Installed && uninstall.Checked; } }
    bool Updating { get { return Core.Installed && update.Checked; } }
    // 0 welcome, 1 close OBS, 2 installing, 3 your accounts, 4 order, 5 style, 6 done
    void Show(int to)
    {
        step = to;
        foreach (Control c in new Control[] { first, firstNote, update, updateNote, uninstall, uninstallNote }) c.Visible = step == 0;
        auto.Visible = step == 0 && !Removing;
        bar.Visible = now.Visible = pct.Visible = step == 2;
        accts.Visible = step == 3;
        order.Visible = step == 4;
        style.Visible = step == 5;
        count.Visible = step == 3;
        openObs.Visible = step == 6 && done && !uninstall.Checked && File.Exists(Core.ObsExe()) && !Core.ObsOpen;
        body.Visible = step == 1 || step == 2 || step == 6;
        back.Visible = step == 1 || step == 4 || step == 5 || (step == 6 && !done);
        next.Enabled = true;
        body.Top = 100;
        body.ForeColor = Ink;
        sub.Text = "";
        if (step == 0)
        {
            head.Text = "Welcome";
            sub.Text = "What would you like to do?";
            next.Text = "Next";
        }
        else if (step == 1)
        {
            bool open = Core.ObsOpen;
            body.Height = 200;
            head.Text = open && !Updating ? "Close OBS" : "Ready";
            body.Text = open && Updating ? "OBS is open. Update closes OBS for you, takes out the old version, puts in " + Core.Version + " and opens OBS again, ready to go.\n\nIf OBS does not close in a few seconds, it is force quit. That ends any stream or recording, so finish those first. Your accounts and settings are kept."
                : open ? "OBS is open. Close it to continue. Check the system tray too.\n\nWaiting for OBS to close..."
                : Removing ? "This removes everything Multi Chat Hub put on this PC: the dock, both of its docks in OBS, its saved sign-ins, keys, TikTok Go Live's accounts and chat history.\n\nYour other docks and OBS's settings are not changed. It cannot be undone."
                : Updating ? "OBS is closed. Your accounts and settings are kept."
                : "OBS is closed. After it installs you add your accounts, put them in order and pick a style." + (auto.Checked ? "\n\nOBS's WebSocket server will be turned on if it is off. Its password stays on and is saved locked, on this PC only." : "");
            next.Text = Removing ? "Uninstall" : Updating ? (open ? "Close OBS and update" : "Update") : "Install";
            next.Enabled = !open || Updating;
        }
        else if (step == 2)
        {
            head.Text = Removing ? "Removing" : Updating ? "Updating" : "Installing";
            body.Top = 178;
            body.Height = 200;
            body.Text = "";
            next.Text = "Next";
            next.Enabled = false;
        }
        else if (step == 3)
        {
            head.Text = "Your accounts";
            sub.Text = "Add each account you stream on, one at a time. You can skip this.";
            next.Text = "Next";
            DrawCards();
        }
        else if (step == 4)
        {
            head.Text = "Put them in order";
            sub.Text = "First is on top.";
            next.Text = "Next";
            FillOrder();
        }
        else if (step == 5)
        {
            head.Text = "Pick your style";
            sub.Text = "You can change all of it later in Settings.";
            next.Text = "Finish";
            Restyle();
        }
        else
        {
            body.Height = 330;
            head.Text = !done ? "Not done" : uninstall.Checked ? "Removed" : "All set";
            body.Text = result;
            next.Text = "Close";
        }
        watch.Enabled = step == 1;
        rail.Invalidate();
    }

    void Next()
    {
        if (step == 0) Show(1);
        else if (step == 1) Run();
        else if (step == 2) Show(3);
        else if (step == 3) { twCancel = true; twRun++; if (formP.Visible) CloseForm(); Show(Accounts.List.Count > 1 ? 4 : 5); }
        else if (step == 4) Show(5);
        else if (step == 5)
        {
            try { result += Accounts.Save(); }
            catch (Exception e) { result += "\n\nYour accounts could not be saved (" + e.Message + "). Add them in the dock."; }
            Show(6);
        }
        else
        {
            if (openObs.Visible && openObs.Checked && !Core.ObsOpen) Core.OpenObs();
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
            string r; bool ok = false, reopen = false;
            try
            {
                if (updating && Core.ObsOpen)
                {
                    Say(1, "Closing OBS");
                    if (!Core.CloseObs(what => Say(1, what))) throw new InvalidOperationException("Windows did not let OBS be closed. Close it yourself, then press Update again.");
                    reopen = true;
                    Thread.Sleep(800); // OBS lets go of its files
                }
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
                if (!ok || removing) { Show(6); return; }
                if (updating)
                {
                    // An update keeps every account, so it goes straight to the end, and OBS opens again if it was open.
                    if (reopen) { Core.OpenObs(); result = "Updated to " + Core.Version + ". The old version is gone and OBS is opening with the new one, ready to go. Your accounts and settings are kept."; }
                    body.Text = "Your accounts and settings are kept.";
                    var t = new System.Windows.Forms.Timer { Interval = 700 };
                    t.Tick += delegate { t.Stop(); t.Dispose(); Show(6); };
                    t.Start();
                    return;
                }
                body.Text = "✓ Files copied\n✓ Added to OBS" + (AutoConnect.Wanted && File.Exists(AutoConnect.File_) ? "\n✓ OBS connection saved" : "") + "\n\nNext: add your accounts.";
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

    // Developer options: /install or /uninstall with no window, /target:folder, /config:folder, /noconnect,
    // and with /config, /page:n to look at one page with pretend accounts (MCH_FORM opens an add form on page 3).
    [STAThread]
    static int Main(string[] args)
    {
        ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
        string run = null;
        int page = -1;
        foreach (var a in args)
        {
            if (a.StartsWith("/target:")) Core.Target = Path.GetFullPath(a.Substring(8));
            else if (a.StartsWith("/config:")) { Core.Config = Path.GetFullPath(a.Substring(8)); Core.SkipObsCheck = true; }
            else if (a == "/noconnect") AutoConnect.Wanted = false;
            else if (a == "/install" || a == "/uninstall") run = a;
            else if (a.StartsWith("/page:")) int.TryParse(a.Substring(6), out page);
        }
        if (run != null)
        {
            try { Console.WriteLine(run == "/install" ? Core.Install() : Core.Uninstall()); return 0; }
            catch (Exception e) { Console.WriteLine("FAILED: " + e.Message); return 1; }
        }
        Application.EnableVisualStyles();
        var f = new Setup();
        if (page >= 0 && Core.SkipObsCheck)
        {
            f.first.Checked = true;
            if (page >= 3)
            {
                Accounts.List.Add(new Acct { P = "twitch", Name = "PhatNumber1", Twitch = new Dictionary<string, object>() });
                Accounts.List.Add(new Acct { P = "tiktok", Name = "PhatNumber1", Out = "obs" });
                Accounts.List.Add(new Acct { P = "tiktok", Name = "PhatNumber2", Out = "obs" });
            }
            f.done = page == 6;
            f.result = "Installed. Open OBS and tick Docks > Multi Chat Hub if it is not showing.\n\nYour accounts are added the first time the dock opens. Your style too.";
            var form = Environment.GetEnvironmentVariable("MCH_FORM");
            f.Shown += delegate { f.Show(page); if (page == 3 && !string.IsNullOrEmpty(form)) f.OpenForm(form); };
        }
        Application.Run(f);
        return 0;
    }
}
