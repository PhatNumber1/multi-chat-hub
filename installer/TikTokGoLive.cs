// TikTok Go Live. TikTok gives a new stream key every time. For each TikTok account you go live
// on, you copy the key in that account's own Live Center window; this puts each key where that
// account streams (an Aitum Stream Suite output, or OBS's own stream), opens OBS, and the dock
// starts the streams after one countdown. It never signs in to TikTok and sends nothing anywhere.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net.WebSockets;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("TikTok Go Live")]
[assembly: AssemblyProduct("Multi Chat Hub")]
[assembly: AssemblyDescription("Puts new TikTok stream keys where each TikTok account streams")]

class Output { public string Name; public int Index; public bool TikTok; }

// One TikTok account, remembered between runs. Keys are never saved.
class Account
{
    public string Id = Guid.NewGuid().ToString("N").Substring(0, 12);
    public string Name = "";
    public string Out = ""; // an Aitum output's name, or "obs" for OBS's own stream
    public bool On = true;
    public string Key = "", Server = "", KeyFrom = "";
}

static class Aitum
{
    public static string Config = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "obs-studio");
    public static string Target = AppDomain.CurrentDomain.BaseDirectory;
    public static bool SkipObsCheck = false; // set only with /config, for testing
    public static bool ObsOpen { get { return !SkipObsCheck && Process.GetProcessesByName("obs64").Length > 0; } }

    // The OBS profile in use.
    public static string ProfileDir()
    {
        foreach (var n in new[] { "user.ini", "global.ini" })
        {
            var ini = Path.Combine(Config, n);
            if (!File.Exists(ini)) continue;
            var m = Regex.Match(File.ReadAllText(ini, Encoding.UTF8), "(?m)^ProfileDir=([^\\r\\n]+)");
            if (m.Success) return Path.Combine(Config, @"basic\profiles", m.Groups[1].Value.Trim());
        }
        throw new FileNotFoundException("OBS's settings were not found. Open OBS once, close it, and try again.");
    }
    public static string FilePath()
    {
        var p = Path.Combine(ProfileDir(), "aitum.json");
        if (File.Exists(p)) return p;
        throw new FileNotFoundException("Aitum Stream Suite's settings were not found for your current OBS profile.");
    }
    public static bool Has { get { try { FilePath(); return true; } catch (Exception) { return false; } } }
    static Dictionary<string, object> Parse(string text)
    {
        // The reader's own error would repeat the file's contents, keys included, so it is not shown.
        try { return new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 500 }.Deserialize<Dictionary<string, object>>(text); }
        catch (Exception) { throw new InvalidDataException("The settings could not be read, so nothing was changed."); }
    }
    static System.Collections.IList Outputs(string text)
    {
        var d = Parse(text);
        return d.ContainsKey("outputs") ? d["outputs"] as System.Collections.IList : null;
    }
    static string Get(Dictionary<string, object> o, string k) { return o.ContainsKey(k) ? Convert.ToString(o[k]) : ""; }
    public static List<Output> Streams()
    {
        var list = new List<Output>();
        if (!Has) return list;
        var all = Outputs(File.ReadAllText(FilePath(), Encoding.UTF8));
        for (int i = 0; all != null && i < all.Count; i++)
        {
            var o = all[i] as Dictionary<string, object>;
            if (o == null || Get(o, "type") != "stream") continue;
            var name = Get(o, "name");
            list.Add(new Output { Name = name, Index = i, TikTok = (name + Get(o, "stream_server")).IndexOf("tiktok", StringComparison.OrdinalIgnoreCase) >= 0 });
        }
        return list;
    }

    // Where each text value sits, such as "outputs/5/stream_key", so only that text is replaced.
    public static Dictionary<string, int[]> Spans(string s)
    {
        var found = new Dictionary<string, int[]>();
        int i = 0;
        Value(s, ref i, "", found);
        return found;
    }
    static void Space(string s, ref int i) { while (i < s.Length && (char.IsWhiteSpace(s[i]) || s[i] == '\uFEFF')) i++; }
    static void Skip(string s, ref int i) { i++; while (s[i] != '"') i += s[i] == '\\' ? 2 : 1; i++; }
    static void Value(string s, ref int i, string path, Dictionary<string, int[]> found)
    {
        Space(s, ref i);
        char c = s[i];
        if (c == '"') { int from = i; Skip(s, ref i); found[path] = new[] { from, i }; }
        else if (c == '{' || c == '[')
        {
            char end = c == '{' ? '}' : ']';
            int n = 0;
            int open = i;
            i++;
            Space(s, ref i);
            while (s[i] != end)
            {
                string key = n.ToString();
                if (c == '{')
                {
                    int from = i;
                    Skip(s, ref i);
                    key = s.Substring(from + 1, i - from - 2);
                    Space(s, ref i);
                    if (s[i++] != ':') throw new FormatException();
                }
                Value(s, ref i, path.Length == 0 ? key : path + "/" + key, found);
                n++;
                Space(s, ref i);
                if (s[i] == ',') { i++; Space(s, ref i); }
            }
            found["{" + path] = new[] { open, i };
            i++;
        }
        else while (i < s.Length && ",]}".IndexOf(s[i]) < 0 && !char.IsWhiteSpace(s[i])) i++;
    }
    public static string Quote(string t) { return "\"" + t.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\""; }

    public static string CheckKey(string key)
    {
        if (key.Length == 0) return "Paste your stream key first.";
        if (key.Length < 8 || key.Length > 600 || Regex.IsMatch(key, "[\\s\\x00-\\x1f\\x7f]")) return "That does not look like a stream key. Copy it again in Live Center.";
        if (Regex.IsMatch(key, "^(rtmps?|https?)://", RegexOptions.IgnoreCase)) return "That is a link, not the stream key. The key is the other one.";
        return null;
    }
    public static string CheckServer(string server)
    {
        return server.Length == 0 || Regex.IsMatch(server, "^rtmps?://[^\\s\"\\\\]{4,300}$", RegexOptions.IgnoreCase) ? null : "The server should start with rtmp:// or rtmps://.";
    }
    static void Write(string path, string now)
    {
        if (ObsOpen) throw new InvalidOperationException("OBS was opened. Close it and try again.");
        File.Copy(path, path + ".multi-chat-hub.bak", true); // one backup only, so old keys do not pile up
        var tmp = path + ".multi-chat-hub.tmp";
        File.WriteAllText(tmp, now, new UTF8Encoding(false));
        File.Replace(tmp, path, null);
    }
    public static void Save(string name, string key, string server)
    {
        var bad = CheckKey(key) ?? CheckServer(server);
        if (bad != null) throw new InvalidDataException(bad);
        if (ObsOpen) throw new InvalidOperationException("OBS is open. Close it first, because it would put the old key back.");
        var path = FilePath();
        var text = File.ReadAllText(path, Encoding.UTF8);
        Output target = null;
        foreach (var o in Streams()) if (o.Name == name) { if (target != null) throw new InvalidDataException("Two outputs are called " + name + ". Rename one in Aitum first."); target = o; }
        if (target == null) throw new InvalidDataException("The output " + name + " is not in Aitum any more.");
        Dictionary<string, int[]> at;
        try { at = Spans(text); } catch (Exception) { throw new InvalidDataException("Aitum's settings are in a form this does not know, so nothing was changed."); }
        var now = Put(text, at, "outputs/" + target.Index, "stream_key", key);
        if (server.Length > 0) now = Put(now, Spans(now), "outputs/" + target.Index, "stream_server", server);
        // Read it back: the new key is there, and every other output is as it was.
        var before = Outputs(text);
        var after = Outputs(now);
        var js = new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 500 };
        bool ok = after != null && after.Count == before.Count && Get((Dictionary<string, object>)after[target.Index], "stream_key") == key;
        for (int i = 0; ok && i < before.Count; i++) if (i != target.Index && js.Serialize(before[i]) != js.Serialize(after[i])) ok = false;
        if (!ok) throw new InvalidDataException("The change did not check out, so nothing was changed.");
        Write(path, now);
    }
    static string Put(string text, Dictionary<string, int[]> at, string output, string field, string value)
    {
        int[] p;
        if (at.TryGetValue(output + "/" + field, out p)) return text.Substring(0, p[0]) + Quote(value) + text.Substring(p[1]);
        p = at[output + "/name"];
        return text.Substring(0, p[1]) + ", " + Quote(field) + ": " + Quote(value) + text.Substring(p[1]);
    }

    // OBS's own stream, while OBS is closed: the key in the profile's service.json.
    public static void SaveService(string key, string server)
    {
        var bad = CheckKey(key) ?? CheckServer(server);
        if (bad != null) throw new InvalidDataException(bad);
        if (ObsOpen) throw new InvalidOperationException("OBS is open. Close it first.");
        var path = Path.Combine(ProfileDir(), "service.json");
        if (!File.Exists(path)) throw new FileNotFoundException("OBS's stream is not set up yet. In OBS open Settings > Stream, pick Custom or TikTok once, then try again.");
        var text = File.ReadAllText(path, Encoding.UTF8);
        Dictionary<string, int[]> at;
        try { at = Spans(text); } catch (Exception) { throw new InvalidDataException("OBS's stream settings are in a form this does not know, so nothing was changed."); }
        if (!at.ContainsKey("{settings")) throw new InvalidDataException("OBS's stream is not set up yet. In OBS open Settings > Stream, pick Custom or TikTok once, then try again.");
        var now = Set(text, at, "key", key);
        if (server.Length > 0) now = Set(now, Spans(now), "server", server);
        var d = Parse(now);
        var st = d.ContainsKey("settings") ? d["settings"] as Dictionary<string, object> : null;
        if (st == null || Get(st, "key") != key) throw new InvalidDataException("The change did not check out, so nothing was changed.");
        Write(path, now);
    }
    // The platform OBS's own stream is set to, when that is not TikTok: its key must never be replaced by a TikTok one.
    public static string OtherService()
    {
        try
        {
            var d = Parse(File.ReadAllText(Path.Combine(ProfileDir(), "service.json"), Encoding.UTF8));
            var st = d.ContainsKey("settings") ? d["settings"] as Dictionary<string, object> : null;
            var name = st == null ? "" : Get(st, "service") ?? "";
            return Get(d, "type") == "rtmp_custom" || name.Length == 0 || name.IndexOf("tiktok", StringComparison.OrdinalIgnoreCase) >= 0 ? "" : name;
        }
        catch (Exception) { return ""; }
    }
    static string Set(string text, Dictionary<string, int[]> at, string field, string value)
    {
        int[] p;
        if (at.TryGetValue("settings/" + field, out p)) return text.Substring(0, p[0]) + Quote(value) + text.Substring(p[1]);
        p = at["{settings"];
        bool empty = text.Substring(p[0] + 1, p[1] - p[0] - 1).Trim().Length == 0;
        return text.Substring(0, p[0] + 1) + Quote(field) + ": " + Quote(value) + (empty ? "" : ", ") + text.Substring(p[0] + 1);
    }

    // Tells the dock which streams to start, and how long to count down. It uses this once, within 10 minutes.
    public static void AskDock(List<string> outputs, int count)
    {
        var f = Path.Combine(Target, "golive.js");
        if (outputs.Count == 0) { if (File.Exists(f)) File.Delete(f); return; }
        long ms = (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
        var js = new JavaScriptSerializer().Serialize(new Dictionary<string, object> { { "id", Guid.NewGuid().ToString("N") }, { "at", ms }, { "output", outputs[0] }, { "outputs", outputs }, { "count", count } });
        File.WriteAllText(f, "window.MCH_GOLIVE = " + js + ";\n", new UTF8Encoding(false));
    }
    public static bool OpenObs()
    {
        string dir = null;
        using (var k = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64).OpenSubKey(@"SOFTWARE\OBS Studio")) if (k != null) dir = Convert.ToString(k.GetValue(null));
        if (string.IsNullOrEmpty(dir)) dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "obs-studio");
        var exe = Path.Combine(dir, @"bin\64bit\obs64.exe");
        if (!File.Exists(exe)) return false;
        try { Process.Start(new ProcessStartInfo(exe) { WorkingDirectory = Path.GetDirectoryName(exe), UseShellExecute = true }); return true; }
        catch (Exception) { return false; } // such as choosing No when Windows asks
    }
}

// OBS's own stream while OBS stays open: the new key goes in through OBS's WebSocket server, on this PC only.
static class ObsSocket
{
    static string ConfigFile { get { return Path.Combine(Aitum.Config, @"plugin_config\obs-websocket\config.json"); } }
    public static void SetKey(string key, string server)
    {
        if (!File.Exists(ConfigFile)) throw new InvalidOperationException("OBS's WebSocket server is not set up. Close OBS and try again.");
        var c = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(ConfigFile, Encoding.UTF8));
        if (c.ContainsKey("server_enabled") && !Convert.ToBoolean(c["server_enabled"])) throw new InvalidOperationException("OBS's WebSocket server is off. Close OBS and try again.");
        int port = c.ContainsKey("server_port") ? Convert.ToInt32(c["server_port"]) : 4455;
        bool auth = !c.ContainsKey("auth_required") || Convert.ToBoolean(c["auth_required"]);
        var password = auth && c.ContainsKey("server_password") ? Convert.ToString(c["server_password"]) : "";
        var js = new JavaScriptSerializer();
        using (var ws = new ClientWebSocket())
        {
            ws.Options.AddSubProtocol("obswebsocket.json");
            var cts = new CancellationTokenSource(10000);
            ws.ConnectAsync(new Uri("ws://127.0.0.1:" + port), cts.Token).Wait();
            var hello = js.Deserialize<Dictionary<string, object>>(Receive(ws, cts.Token));
            var d = hello["d"] as Dictionary<string, object>;
            var id = new Dictionary<string, object> { { "rpcVersion", 1 } };
            if (d != null && d.ContainsKey("authentication"))
            {
                var a = d["authentication"] as Dictionary<string, object>;
                using (var sha = SHA256.Create())
                {
                    var secret = Convert.ToBase64String(sha.ComputeHash(Encoding.UTF8.GetBytes(password + a["salt"])));
                    id["authentication"] = Convert.ToBase64String(sha.ComputeHash(Encoding.UTF8.GetBytes(secret + a["challenge"])));
                }
            }
            Send(ws, js.Serialize(new Dictionary<string, object> { { "op", 1 }, { "d", id } }), cts.Token);
            var ok = js.Deserialize<Dictionary<string, object>>(Receive(ws, cts.Token));
            if (Convert.ToInt32(ok["op"]) != 2) throw new InvalidOperationException("OBS did not accept the connection.");
            var type = Request(ws, js, "GetStreamServiceSettings", new Dictionary<string, object>(), cts.Token);
            var settings = new Dictionary<string, object> { { "key", key } };
            if (server.Length > 0) settings["server"] = server;
            Request(ws, js, "SetStreamServiceSettings", new Dictionary<string, object> { { "streamServiceType", type["streamServiceType"] }, { "streamServiceSettings", settings } }, cts.Token);
            try { ws.CloseAsync(WebSocketCloseStatus.NormalClosure, "", CancellationToken.None).Wait(3000); } catch (Exception) { }
        }
    }
    static Dictionary<string, object> Request(ClientWebSocket ws, JavaScriptSerializer js, string type, Dictionary<string, object> data, CancellationToken t)
    {
        var rid = Guid.NewGuid().ToString("N");
        Send(ws, js.Serialize(new Dictionary<string, object> { { "op", 6 }, { "d", new Dictionary<string, object> { { "requestType", type }, { "requestId", rid }, { "requestData", data } } } }), t);
        while (true)
        {
            var m = js.Deserialize<Dictionary<string, object>>(Receive(ws, t));
            if (Convert.ToInt32(m["op"]) != 7) continue;
            var d = (Dictionary<string, object>)m["d"];
            if (Convert.ToString(d["requestId"]) != rid) continue;
            var st = (Dictionary<string, object>)d["requestStatus"];
            if (!Convert.ToBoolean(st["result"])) throw new InvalidOperationException("OBS refused: " + (st.ContainsKey("comment") ? Convert.ToString(st["comment"]) : type));
            return d.ContainsKey("responseData") && d["responseData"] != null ? (Dictionary<string, object>)d["responseData"] : new Dictionary<string, object>();
        }
    }
    static void Send(ClientWebSocket ws, string text, CancellationToken t)
    {
        ws.SendAsync(new ArraySegment<byte>(Encoding.UTF8.GetBytes(text)), WebSocketMessageType.Text, true, t).Wait();
    }
    static string Receive(ClientWebSocket ws, CancellationToken t)
    {
        var buf = new byte[65536];
        using (var m = new MemoryStream())
        {
            WebSocketReceiveResult r;
            do { r = ws.ReceiveAsync(new ArraySegment<byte>(buf), t).Result; m.Write(buf, 0, r.Count); } while (!r.EndOfMessage);
            return Encoding.UTF8.GetString(m.ToArray());
        }
    }
}

// Remembers the accounts and options (never keys), and opens each account's own Live Center window.
static class Store
{
    public static string File_ = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), @"obs-studio\plugin_config\multi-chat-hub\tiktok-golive.json");
    public static List<Account> Accounts = new List<Account>();
    public static string Browser = "auto";
    public static int Count = 15;
    public static bool Auto = true, OpenObs = true;
    public static void Load()
    {
        try
        {
            var d = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(File_, Encoding.UTF8));
            if (d.ContainsKey("browser")) Browser = Convert.ToString(d["browser"]);
            if (d.ContainsKey("count")) Count = Math.Max(0, Math.Min(60, Convert.ToInt32(d["count"])));
            if (d.ContainsKey("auto")) Auto = Convert.ToBoolean(d["auto"]);
            if (d.ContainsKey("openObs")) OpenObs = Convert.ToBoolean(d["openObs"]);
            var list = d.ContainsKey("accounts") ? d["accounts"] as System.Collections.IList : null;
            if (list != null) foreach (var x in list)
            {
                var a = x as Dictionary<string, object>;
                if (a == null) continue;
                var id = a.ContainsKey("id") ? Convert.ToString(a["id"]) : "";
                Accounts.Add(new Account { Id = Regex.IsMatch(id, "^[0-9a-f]{12}$") ? id : Guid.NewGuid().ToString("N").Substring(0, 12), Name = a.ContainsKey("name") ? Convert.ToString(a["name"]) : "", Out = a.ContainsKey("out") ? Convert.ToString(a["out"]) : "", On = !a.ContainsKey("on") || Convert.ToBoolean(a["on"]) });
            }
        }
        catch (Exception) { }
    }
    public static void Save()
    {
        try
        {
            var list = new List<object>();
            foreach (var a in Accounts) list.Add(new Dictionary<string, object> { { "id", a.Id }, { "name", a.Name }, { "out", a.Out }, { "on", a.On } });
            Directory.CreateDirectory(Path.GetDirectoryName(File_));
            File.WriteAllText(File_, new JavaScriptSerializer().Serialize(new Dictionary<string, object> { { "accounts", list }, { "browser", Browser }, { "count", Count }, { "auto", Auto }, { "openObs", OpenObs } }), new UTF8Encoding(false));
        }
        catch (Exception) { }
    }
    // Each account's Live Center keeps its own sign-in in its own folder, so two accounts never mix.
    public static string ProfileOf(Account a) { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"MultiChatHub\TikTok Live Center", a.Id); }
    static string Find(string exe)
    {
        foreach (var hive in new[] { Registry.CurrentUser, Registry.LocalMachine })
            using (var k = hive.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + exe))
                if (k != null) { var p = Convert.ToString(k.GetValue(null)); if (!string.IsNullOrEmpty(p) && File.Exists(p.Trim('"'))) return p.Trim('"'); }
        foreach (var root in new[] { Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData) })
        {
            var p = Path.Combine(root, exe == "msedge.exe" ? @"Microsoft\Edge\Application\msedge.exe" : @"Google\Chrome\Application\chrome.exe");
            if (File.Exists(p)) return p;
        }
        return null;
    }
    public static string OpenLiveCenter(Account a)
    {
        string exe = null;
        if (Browser == "chrome") exe = Find("chrome.exe");
        else if (Browser == "edge") exe = Find("msedge.exe");
        else exe = Find("msedge.exe") ?? Find("chrome.exe");
        if (exe == null) return Browser == "chrome" ? "Google Chrome was not found. Pick Edge in Options." : "Neither Edge nor Chrome was found.";
        var dir = ProfileOf(a);
        Directory.CreateDirectory(dir);
        try
        {
            Process.Start(new ProcessStartInfo(exe, "--user-data-dir=\"" + dir + "\" --no-first-run --no-default-browser-check --app=https://livecenter.tiktok.com/producer") { UseShellExecute = false });
            return null;
        }
        catch (Exception) { return "The browser could not be opened."; }
    }
    public static void Forget(Account a)
    {
        try { var d = ProfileOf(a); if (Directory.Exists(d)) Directory.Delete(d, true); } catch (Exception) { } // in use: it goes next time
    }
}

class GoLive : Form
{
    static readonly Color Purple = Color.FromArgb(0x5B, 0x2F, 0xC4), Ink = Color.FromArgb(0x1C, 0x1C, 0x1F), Line = Color.FromArgb(0xDD, 0xDD, 0xE3), Dim = Color.FromArgb(0x6A, 0x65, 0x7C), Ok = Color.FromArgb(0x1A, 0x8A, 0x4C), Bad = Color.FromArgb(0xB3, 0x26, 0x1E);
    readonly Label head = new Label(), body = new Label(), problem = new Label();
    readonly FlowLayoutPanel cards = new FlowLayoutPanel();
    readonly LinkLabel addLink = new LinkLabel();
    readonly Panel options = new Panel();
    readonly ComboBox browser = new ComboBox(), count = new ComboBox();
    readonly CheckBox auto = new CheckBox(), openObs = new CheckBox();
    readonly Button gear = new Button(), back = new Button(), next = new Button();
    readonly System.Windows.Forms.Timer watch = new System.Windows.Forms.Timer();
    readonly List<Output> outputs;
    int step = 0, last = -1;
    bool showOptions = false, done = false;
    string result = "";

    GoLive(List<Output> outs)
    {
        outputs = outs;
        Text = "TikTok Go Live";
        Font = new Font("Segoe UI", 10f);
        AutoScaleMode = AutoScaleMode.Dpi;
        ClientSize = new Size(540, 600);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.White;
        ForeColor = Ink;
        Icon = Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location);
        var logo = new PictureBox { SizeMode = PictureBoxSizeMode.Zoom };
        using (var st = Assembly.GetExecutingAssembly().GetManifestResourceStream("logo.png")) logo.Image = new Bitmap(st);
        logo.SetBounds(24, 18, 46, 46);
        var title = new Label { Text = "TikTok Go Live", Font = new Font("Segoe UI", 15f, FontStyle.Bold), Location = new Point(82, 26), AutoSize = true };
        Style(gear, 412, 24, 104, false);
        gear.Text = "Options";
        gear.Click += delegate { showOptions = !showOptions; Go(0); };
        head.Font = new Font("Segoe UI", 11f, FontStyle.Bold);
        head.SetBounds(24, 92, 492, 24);
        body.SetBounds(24, 118, 492, 44);
        body.ForeColor = Dim;
        cards.SetBounds(20, 166, 500, 300);
        cards.FlowDirection = FlowDirection.TopDown;
        cards.WrapContents = false;
        cards.AutoScroll = true;
        addLink.Text = "+ Add a TikTok account";
        addLink.LinkColor = Purple;
        addLink.SetBounds(24, 472, 300, 22);
        addLink.LinkClicked += delegate { Store.Accounts.Add(new Account { Name = "TikTok " + (Store.Accounts.Count + 1), Out = FreeOutput() }); Draw(); };
        problem.ForeColor = Bad;
        problem.SetBounds(24, 498, 492, 40);
        // Options
        options.SetBounds(24, 120, 492, 360);
        options.Visible = false;
        var bl = new Label { Text = "Open Live Center in", AutoSize = false };
        bl.SetBounds(0, 6, 170, 24);
        browser.DropDownStyle = ComboBoxStyle.DropDownList;
        browser.Items.AddRange(new object[] { "Whichever I have (Edge first)", "Microsoft Edge", "Google Chrome" });
        browser.SetBounds(180, 2, 300, 26);
        var cl = new Label { Text = "Countdown" };
        cl.SetBounds(0, 44, 170, 24);
        count.DropDownStyle = ComboBoxStyle.DropDownList;
        count.Items.AddRange(new object[] { "15 seconds", "5 seconds", "30 seconds", "Start right away" });
        count.SetBounds(180, 40, 300, 26);
        auto.Text = "Go live by itself (off: just save the keys)";
        auto.SetBounds(2, 80, 470, 26);
        openObs.Text = "Open OBS when done";
        openObs.SetBounds(2, 110, 470, 26);
        var ol = new Label { Text = "Each account's Live Center window keeps its own sign-in in its own folder on this PC. Remove an account to forget its sign-in too. Keys are never saved.", ForeColor = Dim };
        ol.SetBounds(0, 150, 480, 60);
        options.Controls.AddRange(new Control[] { bl, browser, cl, count, auto, openObs, ol });
        browser.SelectedIndex = Store.Browser == "edge" ? 1 : Store.Browser == "chrome" ? 2 : 0;
        count.SelectedIndex = Store.Count == 5 ? 1 : Store.Count == 30 ? 2 : Store.Count == 0 ? 3 : 0;
        auto.Checked = Store.Auto;
        openObs.Checked = Store.OpenObs;
        Style(back, 296, 550, 104, false);
        Style(next, 412, 550, 104, true);
        back.Text = "Back";
        back.Click += delegate { Go(0); };
        next.Click += delegate { Next(); };
        AcceptButton = next;
        watch.Interval = 1000;
        watch.Tick += delegate { if (step == 1) Go(1); };
        Activated += delegate { FromClipboard(); };
        FormClosing += delegate { Keep(); Store.Save(); };
        Controls.AddRange(new Control[] { logo, title, gear, Rule(80), head, body, cards, addLink, options, problem, Rule(538), back, next });
        if (Store.Accounts.Count == 0) Store.Accounts.Add(new Account { Name = "", Out = FreeOutput() });
        foreach (var a in Store.Accounts) if (!Valid(a.Out)) a.Out = FreeOutput();
        Go(0);
    }
    static void Style(Button b, int x, int y, int w, bool main)
    {
        b.SetBounds(x, y, w, 34);
        b.FlatStyle = FlatStyle.Flat;
        b.EnabledChanged += delegate { Tint(b, main); };
        Tint(b, main);
    }
    static void Tint(Button b, bool main)
    {
        b.BackColor = !main ? Color.White : b.Enabled ? Purple : Color.FromArgb(0xC9, 0xC9, 0xD2);
        b.FlatAppearance.BorderColor = main ? b.BackColor : Line;
        b.ForeColor = main ? Color.White : Ink;
    }
    static Control Rule(int y) { var l = new Label { BackColor = Line }; l.SetBounds(24, y, 492, 1); return l; }
    void Say(string t) { problem.Text = t; }
    static string Where(string o) { return o.Length == 0 ? "nowhere yet" : o == "obs" ? "OBS's own stream" : "Aitum: " + o; }
    bool Valid(string o) { return (o == "obs" && Aitum.OtherService().Length == 0) || outputs.Exists(x => x.Name == o); }
    // A TikTok output no other account uses yet, or OBS's own stream when that is free for TikTok. "" when there is none.
    string FreeOutput()
    {
        foreach (var o in outputs) if (o.TikTok && !Store.Accounts.Exists(a => a.Out == o.Name)) return o.Name;
        return Aitum.OtherService().Length == 0 && !Store.Accounts.Exists(a => a.Out == "obs") ? "obs" : "";
    }
    // Options and names typed into the cards go back into the store.
    void Keep()
    {
        Store.Browser = browser.SelectedIndex == 1 ? "edge" : browser.SelectedIndex == 2 ? "chrome" : "auto";
        Store.Count = count.SelectedIndex == 1 ? 5 : count.SelectedIndex == 2 ? 30 : count.SelectedIndex == 3 ? 0 : 15;
        Store.Auto = auto.Checked;
        Store.OpenObs = openObs.Checked;
    }

    // One card per account: going live today, its name, where it streams, and its own Live Center.
    void Draw()
    {
        cards.SuspendLayout();
        cards.Controls.Clear();
        for (int i = 0; i < Store.Accounts.Count; i++) cards.Controls.Add(Card(i));
        cards.ResumeLayout();
    }
    Control Card(int i)
    {
        var a = Store.Accounts[i];
        var p = new Panel { Width = 474, Height = 104, BackColor = a.On ? Color.FromArgb(0xFA, 0xF8, 0xFF) : Color.FromArgb(0xF4, 0xF4, 0xF6), Margin = new Padding(0, 0, 0, 8) };
        p.Paint += (s, e) => { using (var pen = new Pen(a.On ? Color.FromArgb(0xD9, 0xD0, 0xF5) : Line)) e.Graphics.DrawRectangle(pen, 0, 0, p.Width - 1, p.Height - 1); };
        var on = new CheckBox { Checked = a.On, AccessibleName = "Going live today" };
        on.SetBounds(10, 9, 20, 22);
        on.CheckedChanged += delegate { a.On = on.Checked; Draw(); };
        var name = new TextBox { Text = a.Name, AccessibleName = "Account name" };
        name.SetBounds(34, 7, 170, 26);
        name.TextChanged += delegate { a.Name = name.Text.Trim(); };
        name.Leave += delegate { Draw(); };
        var st = new Label { AutoSize = false, TextAlign = ContentAlignment.MiddleLeft };
        st.SetBounds(212, 8, 222, 24);
        if (!a.On) { st.Text = "Not today"; st.ForeColor = Dim; }
        else if (a.Key.Length > 0) { st.Text = "✓ Key from " + Nm(a.KeyFrom) + "'s window"; st.ForeColor = Ok; }
        else { st.Text = "No key yet"; st.ForeColor = Dim; }
        var rm = new Button { Text = "✕", FlatStyle = FlatStyle.Flat, AccessibleName = "Remove " + Nm(a.Name) };
        rm.FlatAppearance.BorderSize = 0;
        rm.SetBounds(440, 6, 28, 28);
        rm.Click += delegate
        {
            if (MessageBox.Show("Remove " + Nm(a.Name) + "? Its Live Center sign-in on this PC is forgotten too.", "TikTok Go Live", MessageBoxButtons.OKCancel) != DialogResult.OK) return;
            Store.Forget(a);
            Store.Accounts.Remove(a);
            if (last >= Store.Accounts.Count) last = -1;
            Draw();
        };
        var tl = new Label { Text = "Streams to", ForeColor = Dim };
        tl.SetBounds(10, 42, 80, 22);
        var to = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, AccessibleName = "Streams to" };
        to.SetBounds(94, 39, 250, 26);
        foreach (var o in outputs) to.Items.Add("Aitum: " + o.Name);
        to.Items.Add("OBS's own stream (Settings, Stream)");
        int at = a.Out == "obs" ? outputs.Count : outputs.FindIndex(o => o.Name == a.Out);
        to.SelectedIndex = at;
        to.SelectedIndexChanged += delegate { if (to.SelectedIndex < 0) return; a.Out = to.SelectedIndex >= outputs.Count ? "obs" : outputs[to.SelectedIndex].Name; Draw(); };
        var hint = new Label { Text = a.Out.Length == 0 ? "Needs an output of its own" : a.Out == "obs" ? "The key can go in while OBS is open." : "", ForeColor = Dim, Font = new Font("Segoe UI", 8.5f) };
        hint.SetBounds(350, 42, 120, 34);
        var lc = new Button { Text = "Open Live Center as " + Nm(a.Name), FlatStyle = FlatStyle.Flat, ForeColor = Purple, BackColor = Color.White };
        lc.FlatAppearance.BorderColor = Purple;
        lc.SetBounds(10, 70, 334, 28);
        lc.Click += delegate
        {
            if (a.Name.Length == 0) { Say("Type the account's name first, so its window is easy to tell apart."); return; }
            var bad = Store.OpenLiveCenter(a);
            if (bad != null) { Say(bad); return; }
            last = Store.Accounts.IndexOf(a);
            Say("");
            body.Text = "Sign in as " + a.Name + " in that window (only the first time), set up the LIVE and copy the stream key. Come back here and it fills in.";
        };
        p.Controls.AddRange(new Control[] { on, name, st, rm, tl, to, hint, lc });
        return p;
    }
    static string Nm(string n) { return n.Length > 0 ? n : "this account"; }

    // Copying a key fills in the account whose Live Center was opened last, and says whose window it came from.
    void FromClipboard()
    {
        if (step != 0 || showOptions) return;
        string t;
        try { t = Clipboard.ContainsText() ? Clipboard.GetText().Trim() : ""; } catch (Exception) { return; }
        Account to = last >= 0 && last < Store.Accounts.Count ? Store.Accounts[last] : null;
        if (to == null) { var waiting = Store.Accounts.FindAll(x => x.On && x.Key.Length == 0); if (waiting.Count == 1) to = waiting[0]; }
        if (to == null) return;
        if (Regex.IsMatch(t, "^stream-\\S+[?&]\\S*sign=\\S+$") && Aitum.CheckKey(t) == null && to.Key != t)
        {
            foreach (var x in Store.Accounts) if (x != to && x.Key == t) return; // already used for another account
            to.Key = t; to.KeyFrom = to.Name; to.On = true;
            Say("");
            Draw();
        }
        else if (Regex.IsMatch(t, "^rtmps?://\\S*tiktok\\S*$", RegexOptions.IgnoreCase) && Aitum.CheckServer(t) == null) to.Server = t;
    }

    void Go(int to)
    {
        step = to;
        bool list = step == 0 && !showOptions;
        cards.Visible = addLink.Visible = list;
        options.Visible = step == 0 && showOptions;
        gear.Visible = step == 0;
        back.Visible = step == 1 || (step == 2 && !done);
        next.Enabled = true;
        if (step != 0) Say("");
        if (showOptions && step == 0)
        {
            head.Text = "Options";
            body.Text = "";
            next.Text = "Done";
        }
        else if (step == 0)
        {
            head.Text = "Copy your new keys";
            body.Text = "Tick who is going live, open each one's Live Center, set up the LIVE and copy the stream key. Come back here and it fills in by itself.";
            next.Text = "Next";
            Draw();
        }
        else if (step == 1)
        {
            var on = Store.Accounts.FindAll(a => a.On);
            bool isOpen = Aitum.ObsOpen, needClose = isOpen && on.Exists(a => a.Out != "obs");
            head.Text = needClose ? "Close OBS" : "Ready";
            var sb = new StringBuilder();
            if (needClose) sb.Append("Aitum outputs only take a new key while OBS is closed. If you are live now, closing OBS ends that stream; put this account on OBS's own stream to keep it going.\n\n");
            sb.Append(Store.Auto ? (Store.Count == 0 ? "The dock starts these right away:" : "The dock counts down " + Store.Count + " seconds you can cancel, then starts:") : "These keys get saved:");
            foreach (var a in on) sb.Append("\n  •  " + a.Name + "  →  " + Where(a.Out));
            if (isOpen && !needClose) sb.Append("\n\nOBS stays open. Nothing that is live now is touched.");
            body.Text = sb.ToString();
            next.Text = Store.Auto ? "Go live" : "Save keys";
            next.Enabled = !needClose;
        }
        else
        {
            head.Text = done ? "Done" : "Not done";
            body.Text = result;
            next.Text = "Close";
        }
        body.Height = step == 0 ? 44 : 380;
        watch.Enabled = step == 1;
    }
    void Next()
    {
        if (step == 0 && showOptions) { Keep(); Store.Save(); showOptions = false; Go(0); return; }
        if (step == 0)
        {
            var on = Store.Accounts.FindAll(a => a.On);
            if (on.Count == 0) { Say("Tick at least one account."); return; }
            var noName = on.Find(a => a.Name.Length == 0);
            if (noName != null) { Say("Give each account a name."); return; }
            var miss = on.FindAll(a => a.Key.Length == 0);
            if (miss.Count > 0) { Say("Copy the key for " + string.Join(" and ", miss.ConvertAll(a => a.Name).ToArray()) + " first."); return; }
            var none = on.Find(a => a.Out.Length == 0);
            if (none != null) { Say(none.Name + " needs a stream of its own. In Aitum, add an output called TikTok " + none.Name + ", then open this again."); return; }
            var other = Aitum.OtherService();
            var main = on.Find(a => a.Out == "obs");
            if (main != null && other.Length > 0) { Say("OBS's own stream is set to " + other + ", so a TikTok key can't go there. Pick another output for " + main.Name + "."); return; }
            foreach (var a in on) if (Store.Accounts.FindAll(b => b.Out == a.Out).Count > 1) { Say("Two accounts stream to " + Where(a.Out) + ". Pick a different one for each."); return; }
            Keep();
            Go(1);
        }
        else if (step == 2) Close();
        else Run();
    }
    void Run()
    {
        var on = Store.Accounts.FindAll(a => a.On);
        var saved = new List<string>();
        var starts = new List<string>();
        var errors = new StringBuilder();
        bool obsOpen = Aitum.ObsOpen;
        foreach (var a in on)
        {
            try
            {
                if (a.Out == "obs") { if (obsOpen) ObsSocket.SetKey(a.Key, a.Server); else Aitum.SaveService(a.Key, a.Server); }
                else Aitum.Save(a.Out, a.Key, a.Server);
                saved.Add(a.Name);
                starts.Add(a.Out == "obs" ? "main" : a.Out);
                a.Key = ""; a.Server = ""; a.KeyFrom = "";
            }
            catch (UnauthorizedAccessException) { errors.Append("\n" + a.Name + ": Windows did not allow the change. Right-click TikTok Go Live and choose Run as administrator."); }
            catch (Exception e) { var m = e is AggregateException && e.InnerException != null ? e.InnerException.Message : e.Message; errors.Append("\n" + a.Name + ": " + m); }
        }
        string note = "";
        try { Aitum.AskDock(Store.Auto ? starts : new List<string>(), Store.Count); } catch (Exception) { if (Store.Auto && starts.Count > 0) note = "\n\nThe dock could not be told to go live, so start the streams yourself."; }
        try { if (Clipboard.ContainsText() && Regex.IsMatch(Clipboard.GetText().Trim(), "^stream-")) Clipboard.Clear(); } catch (Exception) { }
        Store.Save();
        done = saved.Count > 0;
        var sb = new StringBuilder();
        if (done)
        {
            sb.Append("✓ New keys saved for " + string.Join(", ", saved.ToArray()) + ".\n\n");
            sb.Append(Store.Auto ? "The dock goes live on " + (saved.Count > 1 ? "each of them" : "it") + (Store.Count == 0 ? " right away." : " after the countdown.") : "Start the streams when you are ready.");
            if (!obsOpen && Store.OpenObs) sb.Append(Aitum.OpenObs() ? "\n\nOBS is opening." : "\n\nOpen OBS yourself.");
        }
        if (errors.Length > 0) sb.Append((done ? "\n\nNot saved:" : "Nothing was saved:") + errors);
        result = sb.ToString() + note;
        last = -1;
        Go(2);
    }

    // Developer options, for testing on pretend folders: /config:folder /target:folder /save:output (key and server from MCH_TEST_KEY and MCH_TEST_SERVER; output "obs" is OBS's own stream)
    [STAThread]
    static int Main(string[] args)
    {
        string save = null;
        foreach (var a in args)
        {
            if (a.StartsWith("/config:")) { Aitum.Config = Path.GetFullPath(a.Substring(8)); Aitum.SkipObsCheck = true; Store.File_ = Path.Combine(Aitum.Config, "tiktok-golive.json"); }
            else if (a.StartsWith("/target:")) Aitum.Target = Path.GetFullPath(a.Substring(8));
            else if (a.StartsWith("/save:")) save = a.Substring(6);
        }
        if (save != null)
        {
            if (!Aitum.SkipObsCheck) return 2;
            try
            {
                var k = Environment.GetEnvironmentVariable("MCH_TEST_KEY") ?? "";
                var s = Environment.GetEnvironmentVariable("MCH_TEST_SERVER") ?? "";
                var names = new List<string>();
                foreach (var one in save.Split('|'))
                {
                    if (one == "obs") { Aitum.SaveService(k, s); names.Add("main"); }
                    else { Aitum.Save(one, k, s); names.Add(one); }
                }
                Aitum.AskDock(names, 15);
                Console.WriteLine("saved");
                return 0;
            }
            catch (Exception e) { Console.WriteLine("FAILED: " + e.Message); return 1; }
        }
        Application.EnableVisualStyles();
        System.Net.ServicePointManager.SecurityProtocol |= System.Net.SecurityProtocolType.Tls12;
        List<Output> outputs;
        try { Aitum.ProfileDir(); outputs = Aitum.Streams(); }
        catch (Exception e) { MessageBox.Show(e.Message, "TikTok Go Live"); return 1; }
        Store.Load();
        Application.Run(new GoLive(outputs));
        return 0;
    }
}
