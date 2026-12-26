// AozoraVolley.exe：遊戲檔案全部包在裡面，用自己的視窗開啟（畫面由 Windows 內建的 WebView2 畫），並強制使用獨立顯示卡。
// 視窗與按鍵的部分在 window.cs；沒有 WebView2 的電腦才退回用 Edge／Chrome 的視窗。
// 用 Windows 內建的編譯器就能編：tools/build-exe.ps1（所以只用 C# 5 的語法）
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("青空排球")]
[assembly: AssemblyProduct("AOZORA VOLLEY")]
[assembly: AssemblyVersion("2.2.0.0")]

static class Launcher {
  static readonly Dictionary<string, byte[]> Files = new Dictionary<string, byte[]>();
  static readonly Dictionary<string, string> Mime = new Dictionary<string, string> {
    { ".html", "text/html; charset=utf-8" }, { ".js", "text/javascript; charset=utf-8" }, { ".css", "text/css; charset=utf-8" },
    { ".json", "application/json" }, { ".glb", "model/gltf-binary" }, { ".webp", "image/webp" }, { ".png", "image/png" }, { ".jpg", "image/jpeg" },
  };
  static Process browser;

  [STAThread]
  static int Main(string[] args) {
    AppDomain.CurrentDomain.AssemblyResolve += (o, e) => {
      byte[] dll = Resource(new AssemblyName(e.Name).Name + ".dll");
      return dll == null ? null : Assembly.Load(dll);
    };
    bool first;
    using (new Mutex(true, "AozoraVolley", out first)) {
      if (!first) { Tell("遊戲已經開著了。"); return 1; }
      try { return Run(args); } catch (Exception e) { Tell("遊戲啟動失敗：\n" + e.Message); return 1; }
    }
  }
  static byte[] Resource(string name) {
    using (var from = Assembly.GetExecutingAssembly().GetManifestResourceStream(name)) {
      if (from == null) return null;
      using (var to = new MemoryStream()) { from.CopyTo(to); return to.ToArray(); }
    }
  }
  static void Tell(string text) { MessageBox.Show(text, "青空排球", MessageBoxButtons.OK, MessageBoxIcon.Information); }

  static int Run(string[] args) {
    using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("game.zip"))
    using (var zip = new ZipArchive(s))
      foreach (var e in zip.Entries)
        using (var from = e.Open()) using (var to = new MemoryStream()) { from.CopyTo(to); Files["/" + e.FullName.Replace('\\', '/')] = to.ToArray(); }

    // 紀錄與設定跟著網址走，所以盡量用同一個埠（和「開始遊戲.cmd」的 8765 錯開）
    HttpListener server = null; int port = 0;
    for (port = 8775; port <= 8780 && server == null; port++) {
      var l = new HttpListener();
      l.Prefixes.Add("http://localhost:" + port + "/");
      try { l.Start(); server = l; break; } catch (HttpListenerException) { l.Close(); }
    }
    if (server == null) { Tell("找不到可用的埠（8775～8780 都被佔用）。"); return 1; }
    var loop = new Thread(() => Serve(server)) { IsBackground = true };
    loop.Start();

    string url = "http://localhost:" + port + "/?app", profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "AozoraVolley");
    if (GameWindow.Ready(profile, Resource("WebView2Loader.dll"))) {
      string mine = Path.Combine(profile, "EBWebView");
      KeepRecords(Path.Combine(profile, "Default"), Path.Combine(mine, "Default"));
      DropOldShaders(mine);
      int code = GameWindow.Play(url, profile, args);
      server.Close();
      return code;
    }
    string exe = Find("msedge.exe") ?? Find("chrome.exe");
    if (exe == null) { Tell("需要 WebView2、Microsoft Edge 或 Google Chrome 才能執行。"); return 1; }
    DropOldShaders(profile);
    // 自己一份設定檔：平常開著的瀏覽器不受影響，下面的參數也才會生效
    browser = Process.Start(new ProcessStartInfo(exe, "--app=" + url + " --user-data-dir=\"" + profile + "\" --force_high_performance_gpu --start-maximized --no-first-run --no-default-browser-check --disable-background-mode --autoplay-policy=no-user-gesture-required " + string.Join(" ", args)) { UseShellExecute = false });
    browser.WaitForExit();
    server.Close();
    return 0;
  }

  // 舊版用 Edge 的視窗，紀錄與設定存在那邊；第一次改用自己的視窗時搬過來
  static void KeepRecords(string old, string now) {
    try {
      string from = Path.Combine(old, "Local Storage", "leveldb"), to = Path.Combine(now, "Local Storage", "leveldb");
      if (Directory.Exists(now) || !Directory.Exists(from)) return;
      Directory.CreateDirectory(to);
      foreach (var f in Directory.GetFiles(from)) if (Path.GetFileName(f) != "LOCK") File.Copy(f, Path.Combine(to, Path.GetFileName(f)), true);
    } catch (IOException) { } catch (UnauthorizedAccessException) { } // 搬不過來就從頭記，不影響遊戲
  }

  // 瀏覽器一次只讀得進固定大小的著色器快取。舊版遊戲留下的會佔掉位置，新版的就每次開都要重新編譯（多等 7 秒），所以換版本時清掉
  static void DropOldShaders(string profile) {
    try {
      string mark = Path.Combine(profile, "game-version.txt"), now = Assembly.GetExecutingAssembly().ManifestModule.ModuleVersionId.ToString();
      if (File.Exists(mark) && File.ReadAllText(mark) == now) return;
      string cache = Path.Combine(profile, "Default", "DawnWebGPUCache");
      if (Directory.Exists(cache)) Directory.Delete(cache, true);
      Directory.CreateDirectory(profile);
      File.WriteAllText(mark, now);
    } catch (IOException) { } catch (UnauthorizedAccessException) { } // 清不掉只是開得慢，不影響遊戲
  }

  static string Find(string name) {
    foreach (var root in new[] { Registry.CurrentUser, Registry.LocalMachine })
      using (var k = root.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + name)) {
        var p = k == null ? null : k.GetValue(null) as string;
        if (p != null && File.Exists(p.Trim('"'))) return p.Trim('"');
      }
    return null;
  }

  static void Serve(HttpListener server) {
    while (server.IsListening) {
      HttpListenerContext c;
      try { c = server.GetContext(); } catch { return; }
      ThreadPool.QueueUserWorkItem(_ => { try { Answer(c); } catch { try { c.Response.Abort(); } catch { } } });
    }
  }
  static void Answer(HttpListenerContext c) {
    var res = c.Response;
    string p = Uri.UnescapeDataString(c.Request.Url.AbsolutePath);
    if (p == "/quit" && c.Request.HttpMethod == "POST" && c.Request.Headers["Origin"] == "http://" + c.Request.UserHostName) { res.StatusCode = 204; res.Close(); Quit(); return; }
    byte[] body;
    if (!Files.TryGetValue(p == "/" ? "/index.html" : p, out body)) { res.StatusCode = 404; res.Close(); return; }
    string type;
    res.ContentType = Mime.TryGetValue(Path.GetExtension(p == "/" ? ".html" : p).ToLowerInvariant(), out type) ? type : "application/octet-stream";
    res.Headers["Cache-Control"] = "no-cache"; // 換新版 exe 之後不會讀到舊檔
    res.ContentLength64 = body.Length;
    res.OutputStream.Write(body, 0, body.Length);
    res.Close();
  }
  static void Quit() {
    if (browser == null) return;
    Thread.Sleep(150);
    browser.Refresh();
    if (!browser.CloseMainWindow() || !browser.WaitForExit(4000)) browser.Kill();
  }
}
