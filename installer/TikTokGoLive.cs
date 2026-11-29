// TikTok Go Live. TikTok gives a new stream key every time. You copy it in TikTok Live Center;
// this puts it into Aitum Stream Suite, opens OBS, and the dock goes live after a countdown.
// It does not sign in to TikTok, sends nothing anywhere, and closes when it is done.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("TikTok Go Live")]
[assembly: AssemblyProduct("Multi Chat Hub")]
[assembly: AssemblyDescription("Puts a new TikTok stream key into Aitum Stream Suite")]

class Output { public string Name; public int Index; public bool TikTok; }

static class Aitum
{
    public static string Config = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "obs-studio");
    public static string Target = AppDomain.CurrentDomain.BaseDirectory;
    public static bool SkipObsCheck = false; // set only with /config, for testing
    public static bool ObsOpen { get { return !SkipObsCheck && Process.GetProcessesByName("obs64").Length > 0; } }

    // The OBS profile in use, and Aitum's settings inside it.
    public static string FilePath()
    {
        foreach (var n in new[] { "user.ini", "global.ini" })
        {
            var ini = Path.Combine(Config, n);
            if (!File.Exists(ini)) continue;
            var m = Regex.Match(File.ReadAllText(ini, Encoding.UTF8), "(?m)^ProfileDir=([^\\r\\n]+)");
            if (!m.Success) continue;
            var p = Path.Combine(Config, @"basic\profiles", m.Groups[1].Value.Trim(), "aitum.json");
            if (File.Exists(p)) return p;
        }
        throw new FileNotFoundException("Aitum Stream Suite's settings were not found for your current OBS profile.");
    }
    static Dictionary<string, object> Parse(string text)
    {
        // The reader's own error would repeat the file's contents, keys included, so it is not shown.
        try { return new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 500 }.Deserialize<Dictionary<string, object>>(text); }
        catch (Exception) { throw new InvalidDataException("Aitum's settings could not be read, so nothing was changed."); }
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
    static Dictionary<string, int[]> Spans(string s)
    {
        var found = new Dictionary<string, int[]>();
        int i = 0;
        Value(s, ref i, "", found);
        return found;
    }
    static void Space(string s, ref int i) { while (i < s.Length && (char.IsWhiteSpace(s[i]) || s[i] == '﻿')) i++; }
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
            i++;
        }
        else while (i < s.Length && ",]}".IndexOf(s[i]) < 0 && !char.IsWhiteSpace(s[i])) i++;
    }
    static string Quote(string t) { return "\"" + t.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\""; }

    public static string CheckKey(string key)
    {
        if (key.Length == 0) return "Paste your stream key first.";
        if (key.Length < 8 || key.Length > 600 || Regex.IsMatch(key, "[\\s\\x00-\\x1f\\x7f]")) return "That does not look like a stream key. Copy it again in Live Center.";
        if (Regex.IsMatch(key, "^(rtmps?|https?)://", RegexOptions.IgnoreCase)) return "That is a link, not the stream key. The key is the other one.";
        return null;
    }
    public static string CheckServer(string server)
    {
        return server.Length == 0 || Regex.IsMatch(server, "^rtmps?://[^\\s\"\\\\]{4,300}$", RegexOptions.IgnoreCase) ? null : "The server should start with rtmp:// or rtmps://. Leave it empty to keep the saved one.";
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
        if (ObsOpen) throw new InvalidOperationException("OBS was opened. Close it and try again.");
        File.Copy(path, path + ".multi-chat-hub.bak", true); // one backup only, so old keys do not pile up
        var tmp = path + ".multi-chat-hub.tmp";
        File.WriteAllText(tmp, now, new UTF8Encoding(false));
        File.Replace(tmp, path, null);
    }
    static string Put(string text, Dictionary<string, int[]> at, string output, string field, string value)
    {
        int[] p;
        if (at.TryGetValue(output + "/" + field, out p)) return text.Substring(0, p[0]) + Quote(value) + text.Substring(p[1]);
        p = at[output + "/name"];
        return text.Substring(0, p[1]) + ", " + Quote(field) + ": " + Quote(value) + text.Substring(p[1]);
    }

    // Tells the dock to go live on this output. The dock uses it once, and only for a few minutes.
    public static void AskDock(string name, bool go)
    {
        var f = Path.Combine(Target, "golive.js");
        if (!go) { if (File.Exists(f)) File.Delete(f); return; }
        long ms = (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
        var js = new JavaScriptSerializer().Serialize(new Dictionary<string, object> { { "id", Guid.NewGuid().ToString("N") }, { "at", ms }, { "output", name } });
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

class GoLive : Form
{
    static readonly Color Purple = Color.FromArgb(0x5B, 0x2F, 0xC4), Ink = Color.FromArgb(0x1C, 0x1C, 0x1F), Line = Color.FromArgb(0xDD, 0xDD, 0xE3);
    readonly Label head = new Label(), body = new Label(), keyText = new Label(), serverText = new Label(), outText = new Label(), problem = new Label();
    readonly TextBox key = new TextBox(), server = new TextBox();
    readonly ComboBox pick = new ComboBox();
    readonly CheckBox auto = new CheckBox();
    readonly Button open = new Button(), back = new Button(), next = new Button();
    readonly Timer watch = new Timer();
    int step = 0;
    string result = "";
    bool done = false;

    GoLive(List<Output> outputs)
    {
        Text = "TikTok Go Live";
        Font = new Font("Segoe UI", 10f);
        AutoScaleMode = AutoScaleMode.Dpi;
        ClientSize = new Size(500, 452);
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
        head.Font = new Font("Segoe UI", 11f, FontStyle.Bold);
        head.SetBounds(24, 98, 452, 24);
        body.SetBounds(24, 124, 452, 44);
        open.Text = "Open TikTok Live Center";
        Style(open, 24, 172, 200, false);
        open.Click += delegate { try { Process.Start(new ProcessStartInfo("https://livecenter.tiktok.com/producer") { UseShellExecute = true }); } catch (Exception) { Say("The page could not be opened."); } };
        keyText.Text = "Stream key";
        keyText.SetBounds(24, 216, 120, 22);
        key.UseSystemPasswordChar = true;
        key.SetBounds(150, 213, 326, 26);
        serverText.Text = "Server (optional)";
        serverText.SetBounds(24, 250, 126, 22);
        server.SetBounds(150, 247, 326, 26);
        outText.Text = "Aitum output";
        outText.SetBounds(24, 284, 120, 22);
        pick.DropDownStyle = ComboBoxStyle.DropDownList;
        pick.SetBounds(150, 281, 326, 26);
        foreach (var o in outputs) pick.Items.Add(o.Name);
        pick.SelectedIndex = Math.Max(0, outputs.FindIndex(o => o.TikTok));
        auto.Text = "Go live on TikTok by itself when OBS opens";
        auto.Checked = true;
        auto.SetBounds(26, 316, 450, 26);
        problem.ForeColor = Color.FromArgb(0xB3, 0x26, 0x1E);
        problem.SetBounds(24, 346, 452, 34);
        Style(back, 252, 396, 104, false);
        Style(next, 372, 396, 104, true);
        back.Text = "Back";
        back.Click += delegate { Go(step - 1); };
        next.Click += delegate { Next(); };
        AcceptButton = next;
        watch.Interval = 1000;
        watch.Tick += delegate { if (step == 1) Go(1); };
        Activated += delegate { FromClipboard(); };
        Controls.AddRange(new Control[] { logo, title, Rule(82), head, body, open, keyText, key, serverText, server, outText, pick, auto, problem, Rule(384), back, next });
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
    static Control Rule(int y) { var l = new Label { BackColor = Line }; l.SetBounds(24, y, 452, 1); return l; }
    void Say(string t) { problem.Text = t; }

    // Copying in Live Center is enough: coming back here picks it up. Only text that looks
    // like TikTok's own key or server is taken, and it is never shown.
    void FromClipboard()
    {
        if (step != 0) return;
        string t;
        try { t = Clipboard.ContainsText() ? Clipboard.GetText().Trim() : ""; } catch (Exception) { return; }
        if (Regex.IsMatch(t, "^stream-\\S+[?&]\\S*sign=\\S+$") && Aitum.CheckKey(t) == null && key.Text != t) { key.Text = t; Say(""); body.Text = "Got the new key from your clipboard. Copy the server too if TikTok changed it, then press Next."; }
        else if (Regex.IsMatch(t, "^rtmps?://\\S*tiktok\\S*$", RegexOptions.IgnoreCase) && Aitum.CheckServer(t) == null) server.Text = t;
    }
    void Go(int to)
    {
        step = to;
        foreach (Control c in new Control[] { open, keyText, key, serverText, server, outText, pick, auto }) c.Visible = step == 0;
        back.Visible = step == 1 || (step == 2 && !done);
        next.Enabled = true;
        if (step != 0) Say("");
        if (step == 0)
        {
            head.Text = "Copy your new key";
            body.Text = "In Live Center, set up your LIVE and copy the stream key. Come back here and it fills in by itself.";
            next.Text = "Next";
        }
        else if (step == 1)
        {
            bool isOpen = Aitum.ObsOpen;
            head.Text = isOpen ? "Close OBS" : "Ready";
            body.Text = isOpen ? "OBS is open. Close it to continue, and it opens again by itself." : auto.Checked ? "OBS will open, and the dock goes live on TikTok after a 15 second countdown you can cancel." : "The key will be saved and OBS will open.";
            next.Text = auto.Checked ? "Go live" : "Save key";
            next.Enabled = !isOpen;
        }
        else
        {
            head.Text = done ? "Done" : "Not done";
            body.Text = result;
            next.Text = "Close";
        }
        watch.Enabled = step == 1;
    }
    void Next()
    {
        if (step == 0)
        {
            var bad = Aitum.CheckKey(key.Text.Trim()) ?? Aitum.CheckServer(server.Text.Trim());
            if (bad != null) { Say(bad); return; }
            Go(1);
        }
        else if (step == 2) Close();
        else
        {
            var k = key.Text.Trim();
            try
            {
                var name = Convert.ToString(pick.SelectedItem);
                Aitum.Save(name, k, server.Text.Trim());
                string note = "";
                try { Aitum.AskDock(name, auto.Checked); } catch (Exception) { note = "\n\nThe dock could not be told to go live, so start TikTok yourself."; }
                done = true;
                try { if (Clipboard.ContainsText() && Clipboard.GetText().Trim() == k) Clipboard.Clear(); } catch (Exception) { }
                key.Text = "";
                result = (Aitum.OpenObs() ? "The new key is saved and OBS is opening." : "The new key is saved. Open OBS yourself.") + note;
            }
            catch (UnauthorizedAccessException) { result = "Windows did not allow the change. Right-click this app and choose Run as administrator."; }
            catch (Exception e) { result = e.Message; }
            Go(2);
        }
    }

    // Developer options, for testing on pretend folders: /config:folder /target:folder /save:output (key and server from MCH_TEST_KEY and MCH_TEST_SERVER)
    [STAThread]
    static int Main(string[] args)
    {
        string save = null;
        foreach (var a in args)
        {
            if (a.StartsWith("/config:")) { Aitum.Config = Path.GetFullPath(a.Substring(8)); Aitum.SkipObsCheck = true; }
            else if (a.StartsWith("/target:")) Aitum.Target = Path.GetFullPath(a.Substring(8));
            else if (a.StartsWith("/save:")) save = a.Substring(6);
        }
        if (save != null)
        {
            if (!Aitum.SkipObsCheck) return 2;
            try { Aitum.Save(save, Environment.GetEnvironmentVariable("MCH_TEST_KEY") ?? "", Environment.GetEnvironmentVariable("MCH_TEST_SERVER") ?? ""); Aitum.AskDock(save, true); Console.WriteLine("saved"); return 0; }
            catch (Exception e) { Console.WriteLine("FAILED: " + e.Message); return 1; }
        }
        Application.EnableVisualStyles();
        List<Output> outputs;
        try { outputs = Aitum.Streams(); if (outputs.Count == 0) throw new InvalidDataException("Aitum Stream Suite has no stream outputs yet. Add a TikTok output there first."); }
        catch (Exception e) { MessageBox.Show(e.Message, "TikTok Go Live"); return 1; }
        Application.Run(new GoLive(outputs));
        return 0;
    }
}
