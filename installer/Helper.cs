// Multi Chat Hub helper. Rumble does not let an OBS dock read its Live Stream API, so this
// small program reads it for the dock and hands it over on this PC only (127.0.0.1).
// It has no window, answers only the dock, and can only ever fetch Rumble's Live Stream API
// and YouTube's public video feed of a channel (to see who you subscribe to is live, for free).
// It also puts the clips OBS just saved in the folder you picked, and opens them. That part needs
// a key made fresh each time it starts and kept in a file next to the dock, so no web page can use it.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Multi Chat Hub Helper")]
[assembly: AssemblyProduct("Multi Chat Hub")]
[assembly: AssemblyDescription("Reads Rumble chat and moves clips for the Multi Chat Hub dock")]

static class Helper
{
    public const int Port = 47823;
    static readonly Regex KeyRe = new Regex(@"^/rumble\?key=([A-Za-z0-9_-]{8,200})$");
    static readonly Regex FeedRe = new Regex(@"^/ytfeed\?channel=(UC[A-Za-z0-9_-]{22})$");
    static readonly Regex VideoRe = new Regex(@"<yt:videoId>([A-Za-z0-9_-]{11})</yt:videoId>");
    const int MaxBody = 4 * 1024 * 1024;

    static void Main()
    {
        bool mine;
        using (var one = new Mutex(true, @"Local\MultiChatHubHelper", out mine))
        {
            if (!mine) return; // already running
            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            TcpListener l;
            try { l = new TcpListener(IPAddress.Loopback, Port); l.Start(); }
            catch (SocketException) { return; }
            Clips.MakeKey();
            AitumClips.Watch(); // a vertical clip length still waiting for OBS to close
            while (true)
            {
                TcpClient c;
                try { c = l.AcceptTcpClient(); } catch (SocketException) { Thread.Sleep(500); continue; }
                ThreadPool.QueueUserWorkItem(Serve, c);
            }
        }
    }

    static void Serve(object o)
    {
        using (var c = (TcpClient)o)
        {
            try
            {
                c.ReceiveTimeout = 5000; c.SendTimeout = 10000;
                var s = c.GetStream();
                var head = ReadHead(s);
                if (head == null) return;
                var lines = head.Split(new[] { "\r\n" }, StringSplitOptions.None);
                var first = lines[0].Split(' ');
                string origin = null, host = null;
                foreach (var h in lines)
                {
                    if (h.StartsWith("Origin:", StringComparison.OrdinalIgnoreCase)) origin = h.Substring(7).Trim();
                    if (h.StartsWith("Host:", StringComparison.OrdinalIgnoreCase)) host = h.Substring(5).Trim();
                }
                // Stops a website from reaching it under another name (DNS rebinding).
                if (host != "127.0.0.1:" + Port && host != "localhost:" + Port) { Send(s, 403, "{\"error\":\"not allowed\"}"); return; }
                // Only the dock (a local file page, origin "null") or no origin at all. Websites are refused.
                if (origin != null && origin != "null" && !origin.StartsWith("file://")) { Send(s, 403, "{\"error\":\"not allowed\"}"); return; }
                if (first.Length < 2) return;
                if (first[0] == "OPTIONS") { Send(s, 204, ""); return; }
                if (first[0] != "GET") { Send(s, 405, ""); return; }
                if (first[1] == "/ping") { Send(s, 200, "{\"ok\":true}"); return; }
                if (first[1].StartsWith("/clips/"))
                {
                    c.SendTimeout = 60000;
                    int cs; var cb = Clips.Answer(first[1], out cs);
                    Send(s, cs, cb);
                    return;
                }
                var f = FeedRe.Match(first[1]);
                if (f.Success)
                {
                    int fs; string fb;
                    Fetch("https://www.youtube.com/feeds/videos.xml?channel_id=" + f.Groups[1].Value, out fs, out fb);
                    // Only the newest video IDs go back to the dock.
                    var ids = new StringBuilder();
                    if (fs == 200) foreach (Match v in VideoRe.Matches(fb)) { if (ids.Length > 0) ids.Append(','); ids.Append('"').Append(v.Groups[1].Value).Append('"'); if (ids.Length > 160) break; }
                    Send(s, fs == 200 ? 200 : 502, "{\"ids\":[" + ids + "]}");
                    return;
                }
                var m = KeyRe.Match(first[1]);
                if (!m.Success) { Send(s, 404, "{\"error\":\"not found\"}"); return; }
                int status; string body;
                Fetch("https://rumble.com/-livestream-api/get-data?key=" + m.Groups[1].Value, out status, out body);
                Send(s, status, body);
            }
            catch (Exception) { }
        }
    }

    static string ReadHead(Stream s)
    {
        var buf = new byte[8192]; int n = 0;
        while (n < buf.Length)
        {
            int r = s.Read(buf, n, buf.Length - n);
            if (r <= 0) return null;
            n += r;
            var t = Encoding.ASCII.GetString(buf, 0, n);
            int end = t.IndexOf("\r\n\r\n");
            if (end >= 0) return t.Substring(0, end);
        }
        return null;
    }

    static void Fetch(string url, out int status, out string body)
    {
        try
        {
            var q = (HttpWebRequest)WebRequest.Create(url);
            q.UserAgent = "MultiChatHubHelper/1";
            q.Accept = url.Contains("/feeds/") ? "application/atom+xml" : "application/json";
            q.Timeout = 10000; q.ReadWriteTimeout = 10000;
            q.AllowAutoRedirect = false;
            using (var r = (HttpWebResponse)q.GetResponse()) { status = (int)r.StatusCode; body = Read(r); }
        }
        catch (WebException e)
        {
            var r = e.Response as HttpWebResponse;
            if (r == null) { status = 502; body = "{\"error\":\"cannot reach rumble\"}"; return; }
            using (r) { status = (int)r.StatusCode; body = Read(r); }
        }
    }

    static string Read(HttpWebResponse r)
    {
        using (var s = r.GetResponseStream())
        using (var m = new MemoryStream())
        {
            var b = new byte[16384]; int n;
            while ((n = s.Read(b, 0, b.Length)) > 0) { m.Write(b, 0, n); if (m.Length > MaxBody) break; }
            return Encoding.UTF8.GetString(m.ToArray());
        }
    }

    static void Send(Stream s, int status, string body)
    {
        var b = Encoding.UTF8.GetBytes(body);
        var h = "HTTP/1.1 " + status + " " + (status == 200 ? "OK" : "Status") + "\r\n" +
            "Content-Type: application/json; charset=utf-8\r\n" +
            "Access-Control-Allow-Origin: *\r\n" +
            "Access-Control-Allow-Private-Network: true\r\n" +
            "Access-Control-Allow-Methods: GET\r\n" +
            "Cache-Control: no-store\r\n" +
            "Content-Length: " + b.Length + "\r\n" +
            "Connection: close\r\n\r\n";
        var hb = Encoding.ASCII.GetBytes(h);
        s.Write(hb, 0, hb.Length);
        s.Write(b, 0, b.Length);
    }
}

// Moves the clip OBS just saved into your clips folder, and opens clips.
static class Clips
{
    static string key = "";
    static readonly object one = new object();
    static readonly Regex Full = new Regex(@"^[A-Za-z]:\\[^<>:""/|?*\x00-\x1f]{0,240}$");
    static readonly Regex Video = new Regex(@"\.(mp4|mkv|mov|flv|ts|m4v)$", RegexOptions.IgnoreCase);
    static readonly Regex Device = new Regex(@"^(con|prn|aux|nul|com\d|lpt\d)$", RegexOptions.IgnoreCase);

    static string KeyFile { get { return Path.Combine(Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location), "helper.js"); } }

    public static void MakeKey()
    {
        try
        {
            var b = new byte[32];
            using (var r = RandomNumberGenerator.Create()) r.GetBytes(b);
            var k = BitConverter.ToString(b).Replace("-", "").ToLowerInvariant();
            File.WriteAllText(KeyFile, "window.MCH_HELPER = '" + k + "';\n", new UTF8Encoding(false));
            key = k;
        }
        catch (Exception) { key = ""; } // clips then stay where OBS saves them
    }
    static bool Fits(string t)
    {
        if (key.Length != 64 || t == null || t.Length != 64) return false;
        int d = 0;
        for (int i = 0; i < 64; i++) d |= t[i] ^ key[i];
        return d == 0;
    }
    static string Json(string name, string v) { return "{\"" + name + "\":\"" + v.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"}"; }
    // A plain path on this PC: a drive letter, no .. parts, nothing odd in it.
    static string Safe(string p)
    {
        if (p == null || !Full.IsMatch(p)) return null;
        foreach (var part in p.Substring(3).Split('\\')) if (part == ".." || part == "." || Device.IsMatch(part.Split('.')[0])) return null;
        return Path.GetFullPath(p);
    }
    static string Name(string t)
    {
        t = Regex.Replace(t ?? "", @"[<>:""/\\|?*\x00-\x1f]+", " ").Trim().TrimEnd('.', ' ');
        if (t.Length > 60) t = t.Substring(0, 60).TrimEnd('.', ' ');
        return Device.IsMatch(t.Split('.')[0].Trim()) ? "_" + t : t;
    }

    public static string Answer(string url, out int status)
    {
        status = 200;
        int q = url.IndexOf('?');
        var a = new Dictionary<string, string>();
        if (q > 0)
            foreach (var x in url.Substring(q + 1).Split('&'))
            {
                int e = x.IndexOf('=');
                if (e > 0) a[x.Substring(0, e)] = Uri.UnescapeDataString(x.Substring(e + 1).Replace('+', ' '));
            }
        Func<string, string> get = k => a.ContainsKey(k) ? a[k] : "";
        if (q < 0 || !Fits(get("t"))) { status = 403; return Json("error", "not allowed"); }
        switch (url.Substring(0, q))
        {
            case "/clips/save": lock (one) return Save(get("from"), get("dir"), get("sub"), get("name"));
            case "/clips/open": return Open(get("path"), get("how") == "play");
            case "/clips/pick": return Pick();
            case "/clips/vert": return AitumClips.Info();
            case "/clips/vertlen": return AitumClips.Ask(get("len"));
            case "/clips/vertsave": return SaveVertical(get("since"), get("dir"), get("sub"), get("name"));
        }
        status = 404;
        return Json("error", "not found");
    }

    // Aitum does not say where it saved, so this waits for the new video in its Backtrack folder.
    // since: when Clip was pressed. The dock asks after the main clip has been moved away.
    static string SaveVertical(string since, string dir, string sub, string name)
    {
        long ms;
        var folder = Safe(AitumClips.Folder() ?? "");
        if (folder == null || !Directory.Exists(folder) || !long.TryParse(since, out ms)) return Json("error", "no folder");
        var at = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc).AddMilliseconds(ms).AddSeconds(-1);
        if (DateTime.UtcNow - at > TimeSpan.FromMinutes(5) || at > DateTime.UtcNow.AddMinutes(1)) return Json("error", "too old");
        string got = null; int same = 0; long size = -1;
        for (int i = 0; i < 80; i++, Thread.Sleep(250))
        {
            var found = new List<string>();
            try { foreach (var f in Directory.GetFiles(folder)) if (Video.IsMatch(f) && File.GetCreationTimeUtc(f) >= at) found.Add(f); } catch (Exception) { continue; }
            if (found.Count > 1) return Json("error", "more than one"); // never guesses
            if (found.Count == 0) { got = null; continue; }
            long now;
            try { now = new FileInfo(found[0]).Length; } catch (Exception) { continue; }
            same = found[0] == got && now == size && now > 0 ? same + 1 : 0;
            got = found[0]; size = now;
            if (same >= 3) lock (one) return Save(got, dir, sub, name);
        }
        return Json("error", "not found");
    }
    static string Save(string from, string dir, string sub, string name)
    {
        // Only a video that was written just now, which is what OBS does when it saves a clip.
        var f = Safe(from.Replace('/', '\\'));
        if (f == null || !Video.IsMatch(f) || !File.Exists(f) || DateTime.UtcNow - File.GetLastWriteTimeUtc(f) > TimeSpan.FromMinutes(5)) return Json("error", "no such clip");
        var to = dir.Length > 0 ? Safe(dir) : Path.Combine(Path.GetDirectoryName(f), "Clips");
        if (to == null) return Json("error", "bad folder");
        try
        {
            sub = Name(sub);
            if (sub.Length > 0) to = Path.Combine(to, sub);
            Directory.CreateDirectory(to);
            // OBS can take a moment to finish the file.
            for (int i = 0; ; i++)
            {
                try { using (File.Open(f, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { } break; }
                catch (IOException) { if (i > 80) throw; Thread.Sleep(250); }
            }
            name = Name(name);
            if (name.Length == 0) name = "Clip";
            var ext = Path.GetExtension(f);
            var end = Path.Combine(to, name + ext);
            for (int i = 2; File.Exists(end); i++) end = Path.Combine(to, name + " (" + i + ")" + ext);
            File.Move(f, end);
            return Json("path", end);
        }
        catch (Exception) { return Json("error", "could not move it"); }
    }
    // Shows a clip in its folder, or plays it in your own video player.
    static string Open(string path, bool play)
    {
        var f = Safe(path.Replace('/', '\\'));
        if (f == null || !Video.IsMatch(f) || !File.Exists(f)) return Json("error", "gone");
        try { Process.Start("explorer.exe", play ? "\"" + f + "\"" : "/select,\"" + f + "\""); return Json("ok", "yes"); }
        catch (Exception) { return Json("error", "could not open it"); }
    }
    static int picking = 0;
    static string Pick()
    {
        if (Interlocked.Exchange(ref picking, 1) == 1) return Json("dir", "");
        string got = "";
        var t = new Thread(() =>
        {
            try
            {
                using (var top = new Form { TopMost = true, ShowInTaskbar = false, StartPosition = FormStartPosition.CenterScreen, Width = 1, Height = 1, Opacity = 0 })
                using (var d = new FolderBrowserDialog { Description = "Choose where your clips go" })
                {
                    top.Show();
                    top.Activate();
                    if (d.ShowDialog(top) == DialogResult.OK) got = d.SelectedPath;
                }
            }
            catch (Exception) { }
        });
        t.SetApartmentState(ApartmentState.STA);
        t.Start();
        t.Join();
        picking = 0;
        return Json("dir", got);
    }
}
