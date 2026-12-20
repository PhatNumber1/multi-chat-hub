// Multi Chat Hub helper. Rumble does not let an OBS dock read its Live Stream API, so this
// small program reads it for the dock and hands it over on this PC only (127.0.0.1).
// It has no window, answers only the dock, and can only ever fetch Rumble's Live Stream API
// and YouTube's public video feed of a channel (to see who you subscribe to is live, for free).
using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

[assembly: AssemblyTitle("Multi Chat Hub Helper")]
[assembly: AssemblyProduct("Multi Chat Hub")]
[assembly: AssemblyDescription("Reads Rumble chat for the Multi Chat Hub dock")]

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
