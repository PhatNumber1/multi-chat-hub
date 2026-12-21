// Aitum's vertical Backtrack, for the dock's clips: reads its length and folder, and changes the length.
// Aitum only reads its settings when OBS opens and writes them back when OBS closes, so a new length
// waits here until OBS is closed. Only that one number is replaced, and it is checked before it is saved.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

static class AitumClips
{
    public static string Config = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "obs-studio");
    public static string Obs = "obs64";
    static readonly object gate = new object();
    static string Wait { get { return Path.Combine(Config, @"plugin_config\multi-chat-hub\vertical-length.txt"); } }
    static bool ObsOpen { get { var l = Process.GetProcessesByName(Obs); foreach (var p in l) p.Dispose(); return l.Length > 0; } }

    static string File_()
    {
        foreach (var n in new[] { "user.ini", "global.ini" })
        {
            var ini = Path.Combine(Config, n);
            if (!File.Exists(ini)) continue;
            var m = Regex.Match(File.ReadAllText(ini, Encoding.UTF8), "(?m)^ProfileDir=([^\\r\\n]+)");
            if (!m.Success) continue;
            var p = Path.Combine(Config, @"basic\profiles", m.Groups[1].Value.Trim(), "aitum.json");
            return File.Exists(p) ? p : null;
        }
        return null;
    }
    static JavaScriptSerializer Js { get { return new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 500 }; } }
    static IList Outputs(string text)
    {
        var d = Js.DeserializeObject(text.TrimStart('\uFEFF')) as Dictionary<string, object>;
        return d != null && d.ContainsKey("outputs") ? d["outputs"] as IList : null;
    }
    // The first Backtrack in the list, as the dock uses.
    static int Find(IList all, out Dictionary<string, object> found)
    {
        found = null;
        for (int i = 0; all != null && i < all.Count; i++)
        {
            var o = all[i] as Dictionary<string, object>;
            if (o != null && o.ContainsKey("type") && Convert.ToString(o["type"]) == "backtrack") { found = o; return i; }
        }
        return -1;
    }
    static int Asked()
    {
        int n;
        try { return File.Exists(Wait) && int.TryParse(File.ReadAllText(Wait).Trim(), out n) && n >= 5 && n <= 600 ? n : 0; } catch (Exception) { return 0; }
    }

    public static string Folder()
    {
        try { Dictionary<string, object> o; var p = File_(); if (p == null || Find(Outputs(File.ReadAllText(p, Encoding.UTF8)), out o) < 0) return null; return o.ContainsKey("path") ? Convert.ToString(o["path"]).Replace('/', '\\') : null; }
        catch (Exception) { return null; }
    }
    public static string Info()
    {
        try
        {
            Dictionary<string, object> o;
            var p = File_();
            if (p == null || Find(Outputs(File.ReadAllText(p, Encoding.UTF8)), out o) < 0) return "{\"error\":\"none\"}";
            return Js.Serialize(new Dictionary<string, object> { { "len", o.ContainsKey("max_time_sec") ? Convert.ToInt64(o["max_time_sec"]) : 0 }, { "dir", o.ContainsKey("path") ? Convert.ToString(o["path"]).Replace('/', '\\') : "" }, { "next", Asked() } });
        }
        catch (Exception) { return "{\"error\":\"could not read it\"}"; }
    }
    public static string Ask(string len)
    {
        int n;
        if (!int.TryParse(len, out n) || n < 5 || n > 600) return "{\"error\":\"bad length\"}";
        try
        {
            lock (gate) { Directory.CreateDirectory(Path.GetDirectoryName(Wait)); File.WriteAllText(Wait, n.ToString()); }
            Watch();
            return Info();
        }
        catch (Exception) { return "{\"error\":\"could not save it\"}"; }
    }
    // Waits for OBS to close, then puts the length in. Runs only while one is waiting.
    static int watching = 0;
    public static void Watch()
    {
        if (Asked() == 0 || Interlocked.Exchange(ref watching, 1) == 1) return;
        var t = new Thread(() =>
        {
            int tries = 0;
            try { while (Asked() > 0 && tries < 20) { if (!ObsOpen) { if (Apply()) break; tries++; } Thread.Sleep(700); } }
            finally { watching = 0; }
        });
        t.IsBackground = true;
        t.Start();
    }
    static bool Apply()
    {
        lock (gate)
        {
            string tmp = null;
            try
            {
                int n = Asked();
                var path = File_();
                if (n == 0) return true;
                if (path == null) return false;
                var text = File.ReadAllText(path, Encoding.UTF8);
                Dictionary<string, object> o, o2;
                var before = Outputs(text);
                int at = Find(before, out o);
                if (at < 0) return false;
                if (!o.ContainsKey("max_time_sec") || Convert.ToInt64(o["max_time_sec"]) != n)
                {
                    var spans = Spans(text);
                    int[] p;
                    string now;
                    if (spans.TryGetValue("outputs/" + at + "/max_time_sec", out p)) now = text.Substring(0, p[0]) + n + text.Substring(p[1]);
                    else { p = spans["outputs/" + at + "/name"]; now = text.Substring(0, p[1]) + ", \"max_time_sec\": " + n + text.Substring(p[1]); }
                    // Read it back: the new length is there and everything else is as it was.
                    var after = Outputs(now);
                    if (after == null || Find(after, out o2) != at || Convert.ToInt64(o2["max_time_sec"]) != n) return false;
                    o["max_time_sec"] = o2["max_time_sec"] = 0;
                    var a = Js.DeserializeObject(text.TrimStart('\uFEFF')) as Dictionary<string, object>;
                    var b = Js.DeserializeObject(now.TrimStart('\uFEFF')) as Dictionary<string, object>;
                    a["outputs"] = before; b["outputs"] = after;
                    if (Js.Serialize(a) != Js.Serialize(b)) return false;
                    tmp = path + ".multi-chat-hub.tmp";
                    File.WriteAllText(tmp, now, new UTF8Encoding(false));
                    if (ObsOpen) return false; // opened again meanwhile: next time
                    File.Copy(path, path + ".multi-chat-hub.bak", true);
                    File.Replace(tmp, path, null);
                }
                File.Delete(Wait);
                return true;
            }
            catch (Exception) { return false; }
            finally { try { if (tmp != null && File.Exists(tmp)) File.Delete(tmp); } catch (Exception) { } }
        }
    }

    // Where each value sits, such as "outputs/5/max_time_sec", so only that text is replaced.
    static Dictionary<string, int[]> Spans(string s) { var f = new Dictionary<string, int[]>(); int i = 0; Value(s, ref i, "", f); return f; }
    static void Space(string s, ref int i) { while (i < s.Length && (char.IsWhiteSpace(s[i]) || s[i] == '\uFEFF')) i++; }
    static void Skip(string s, ref int i) { i++; while (s[i] != '"') i += s[i] == '\\' ? 2 : 1; i++; }
    static void Value(string s, ref int i, string path, Dictionary<string, int[]> found)
    {
        Space(s, ref i);
        char c = s[i];
        int from = i;
        if (c == '"') Skip(s, ref i);
        else if (c == '{' || c == '[')
        {
            char end = c == '{' ? '}' : ']';
            int n = 0;
            i++;
            Space(s, ref i);
            while (s[i] != end)
            {
                string key = n.ToString();
                if (c == '{') { int k = i; Skip(s, ref i); key = s.Substring(k + 1, i - k - 2); Space(s, ref i); if (s[i++] != ':') throw new FormatException(); }
                Value(s, ref i, path.Length == 0 ? key : path + "/" + key, found);
                n++;
                Space(s, ref i);
                if (s[i] == ',') { i++; Space(s, ref i); }
            }
            i++;
        }
        else while (i < s.Length && ",]}".IndexOf(s[i]) < 0 && !char.IsWhiteSpace(s[i])) i++;
        found[path] = new[] { from, i };
    }
}
