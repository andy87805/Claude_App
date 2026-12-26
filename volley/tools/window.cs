// 遊戲視窗：全螢幕、無邊框、一般視窗，以及遊玩時擋下會打斷比賽的系統快速鍵。
// 網頁那一頭在 src/app-window.js，兩邊用短字串傳話：display:…、playing:0|1、quit ←→ pause、space:0|1
using System;
using System.Drawing;
using System.IO;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

sealed class GameWindow : Form {
  /** 這台電腦能不能用 WebView2（Windows 11 內建）。Loader 是原生 DLL，不能直接從 exe 裡載入，要先放到資料夾 */
  public static bool Ready(string folder, byte[] loader) {
    if (loader == null) return false;
    try { return Check(folder, loader); } catch (Exception) { return false; }
  }
  [MethodImpl(MethodImplOptions.NoInlining)]
  static bool Check(string folder, byte[] loader) {
    string path = Path.Combine(folder, "WebView2Loader.dll");
    Directory.CreateDirectory(folder);
    if (!File.Exists(path) || new FileInfo(path).Length != loader.Length) File.WriteAllBytes(path, loader);
    CoreWebView2Environment.SetLoaderDllFolderPath(folder);
    return !string.IsNullOrEmpty(CoreWebView2Environment.GetAvailableBrowserVersionString());
  }

  public static int Play(string url, string folder, string[] args) {
    try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) { } // 每個螢幕用自己的縮放，全螢幕才會剛好蓋滿
    Application.EnableVisualStyles();
    var w = new GameWindow(url, folder, string.Join(" ", args));
    try { Application.Run(w); } finally { w.Guard(false); }
    return w.failed ? 1 : 0;
  }

  readonly WebView2 web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.Black };
  readonly string url, folder, memo, extra;
  readonly Timer watch = new Timer { Interval = 300 };
  string mode = "fullscreen";
  Rectangle normal; // 一般視窗時的位置與大小
  bool wasMax, playing, front, failed, switching, closing;

  GameWindow(string url, string folder, string extra) {
    this.url = url; this.folder = folder; this.extra = extra;
    memo = Path.Combine(folder, "window.txt");
    Text = "青空排球"; BackColor = Color.Black; KeyPreview = true;
    AutoScaleMode = AutoScaleMode.None;
    StartPosition = FormStartPosition.Manual;
    MinimumSize = new Size(640, 400);
    Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
    var area = Screen.FromPoint(Cursor.Position).WorkingArea;
    normal = new Rectangle(area.X + area.Width / 10, area.Y + area.Height / 10, area.Width * 8 / 10, area.Height * 8 / 10);
    Recall();
    Bounds = normal;
    Controls.Add(web);
    Display(mode);
    watch.Tick += (o, e) => Confine();
  }

  // 上次的顯示方式與視窗位置：網頁還沒載入前就要知道，才不會先閃一下別的大小
  void Recall() {
    try {
      var v = File.ReadAllText(memo).Split(' ');
      var r = new Rectangle(int.Parse(v[1]), int.Parse(v[2]), int.Parse(v[3]), int.Parse(v[4]));
      foreach (var s in Screen.AllScreens) if (s.WorkingArea.IntersectsWith(r) && r.Width >= 640 && r.Height >= 400) { normal = r; break; }
      wasMax = v[5] == "1";
      if (v[0] == "borderless" || v[0] == "window") mode = v[0];
    } catch (Exception) { } // 第一次開，或檔案壞了：用預設
  }
  void Remember() {
    try { File.WriteAllText(memo, string.Join(" ", mode, normal.X, normal.Y, normal.Width, normal.Height, wasMax ? 1 : 0)); } catch (IOException) { } catch (UnauthorizedAccessException) { }
  }

  /** 全螢幕：蓋滿整個螢幕、在最上層，切走就縮到工作列。無邊框：一樣蓋滿，但切走時留在原地。視窗：有標題列，可以拉大小 */
  void Display(string next) {
    if (next != "fullscreen" && next != "borderless" && next != "window") return;
    switching = true;
    var screen = Screen.FromRectangle(Bounds);
    mode = next;
    if (next == "window") {
      TopMost = false;
      FormBorderStyle = FormBorderStyle.Sizable;
      WindowState = FormWindowState.Normal;
      Bounds = normal;
      if (wasMax) WindowState = FormWindowState.Maximized;
    } else {
      WindowState = FormWindowState.Normal; // 最大化的視窗會留下工作列的空間，要先還原
      FormBorderStyle = FormBorderStyle.None;
      Bounds = screen.Bounds;
      TopMost = next == "fullscreen" && front;
    }
    switching = false;
    Remember();
    Confine();
  }
  protected override void OnResizeEnd(EventArgs e) { base.OnResizeEnd(e); KeepNormal(); }
  protected override void OnSizeChanged(EventArgs e) { base.OnSizeChanged(e); KeepNormal(); }
  void KeepNormal() {
    if (switching || mode != "window" || WindowState == FormWindowState.Minimized || !Visible) return;
    wasMax = WindowState == FormWindowState.Maximized;
    if (!wasMax) normal = Bounds;
  }

  protected override async void OnShown(EventArgs e) {
    base.OnShown(e);
    try {
      var options = new CoreWebView2EnvironmentOptions("--force_high_performance_gpu --autoplay-policy=no-user-gesture-required " + extra);
      await web.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, folder, options));
      var core = web.CoreWebView2;
      var s = core.Settings;
      s.AreBrowserAcceleratorKeysEnabled = false; // Ctrl+W、Ctrl+R、Ctrl+P、F5… 全部只送給遊戲
      s.AreDefaultContextMenusEnabled = s.AreDevToolsEnabled = s.IsStatusBarEnabled = s.IsZoomControlEnabled = false;
      s.IsPinchZoomEnabled = s.IsSwipeNavigationEnabled = s.IsGeneralAutofillEnabled = s.IsPasswordAutosaveEnabled = false;
      core.WebMessageReceived += (o, m) => Hear(m.TryGetWebMessageAsString());
      core.NewWindowRequested += (o, n) => n.Handled = true;
      core.ProcessFailed += (o, p) => {
        if (p.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited) { failed = true; Close(); }
        else if (p.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) { Playing(false); core.Reload(); }
      };
      core.Navigate(url);
      web.Focus();
    } catch (Exception x) {
      failed = true;
      TopMost = false;
      MessageBox.Show(this, "遊戲啟動失敗：\n" + x.Message, Text);
      Close();
    }
  }
  void Hear(string text) {
    if (text == null) return;
    if (text.StartsWith("display:")) { if (text.Substring(8) != mode) Display(text.Substring(8)); }
    else if (text.StartsWith("playing:")) Playing(text == "playing:1");
    else if (text == "quit") Close();
  }
  void Playing(bool on) { playing = on; Guard(playing && front); Confine(); }
  void Tell(string text) { if (!closing && web.CoreWebView2 != null) web.CoreWebView2.PostWebMessageAsString(text); }

  protected override void OnActivated(EventArgs e) {
    base.OnActivated(e);
    front = true;
    if (mode == "fullscreen") { if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal; TopMost = true; }
    web.Focus();
    Guard(playing); Confine();
  }
  protected override void OnDeactivate(EventArgs e) {
    base.OnDeactivate(e);
    front = false;
    Guard(false); Confine();
    if (closing) return;
    Tell("pause");
    if (mode == "fullscreen" && web.CoreWebView2 != null) { TopMost = false; WindowState = FormWindowState.Minimized; }
  }
  DateTime shieldUntil; // 剛擋過 Alt+F4：還按著沒放時的連續輸入不算第二次
  protected override void OnFormClosing(FormClosingEventArgs e) {
    if (e.CloseReason == CloseReason.UserClosing && DateTime.UtcNow < shieldUntil) { e.Cancel = true; return; }
    closing = true; Guard(false); front = playing = false; Confine(); Remember(); base.OnFormClosing(e);
  }

  // 比賽中滑鼠留在遊戲畫面裡，才不會甩到第二個螢幕上，一點就切走
  bool caged;
  void Confine() {
    bool want = playing && front && mode != "window" && WindowState != FormWindowState.Minimized;
    if (want) { var r = new RECT { L = Bounds.Left, T = Bounds.Top, R = Bounds.Right, B = Bounds.Bottom }; ClipCursor(ref r); }
    else if (caged) ClipCursor(IntPtr.Zero);
    caged = watch.Enabled = want;
  }

  // Alt、F10 不要叫出系統選單（會卡住畫面，直到再按一次）
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x112 && ((int)m.WParam & 0xFFF0) == 0xF100) return;
    base.WndProc(ref m);
  }

  // ── 比賽中的系統快速鍵 ──
  // 微軟建議遊戲這樣做：Win 鍵用低階鍵盤掛鉤擋掉，相黏鍵、篩選鍵的快速鍵暫時關掉，離開遊玩就還原
  IntPtr hook = IntPtr.Zero;
  HookProc keep; // 要留著參考，不然會被回收
  STICKY sticky; FILTER filter;
  bool stickyOff, filterOff;
  bool leftWin, rightWin, esc, f4, space; // 哪些鍵的「按下」被擋過，放開時也要擋

  void Guard(bool on) {
    if (on == (hook != IntPtr.Zero)) return;
    if (on) {
      keep = OnKey;
      hook = SetWindowsHookEx(13, keep, GetModuleHandle(null), 0);
      sticky.size = 8; filter.size = 24;
      if (SystemParametersInfo(0x3A, 8, ref sticky, 0) && (sticky.flags & 5) == 4) { var s = sticky; s.flags &= ~12u; stickyOff = SystemParametersInfo(0x3B, 8, ref s, 0); }
      if (SystemParametersInfo(0x32, 24, ref filter, 0) && (filter.flags & 5) == 4) { var f = filter; f.flags &= ~12u; filterOff = SystemParametersInfo(0x33, 24, ref f, 0); }
    } else {
      UnhookWindowsHookEx(hook); hook = IntPtr.Zero;
      leftWin = rightWin = esc = f4 = space = false;
      if (stickyOff) SystemParametersInfo(0x3B, 8, ref sticky, 0);
      if (filterOff) SystemParametersInfo(0x33, 24, ref filter, 0);
      stickyOff = filterOff = false;
    }
  }
  IntPtr OnKey(int code, IntPtr message, IntPtr data) {
    if (code == 0) {
      int key = Marshal.ReadInt32(data); bool up = ((int)message & 1) == 1; // 0x101、0x105 是放開
      if (key == 0x5B && Hold(ref leftWin, !up, true, null)) return new IntPtr(1);
      if (key == 0x5C && Hold(ref rightWin, !up, true, null)) return new IntPtr(1);
      if (key == 0x1B && Hold(ref esc, !up, Down(0x11) || Down(0x12), "pause")) return new IntPtr(1); // Ctrl+Esc、Alt+Esc 當成 Esc：暫停
      if (key == 0x73 && Hold(ref f4, !up, Down(0x12), "pause")) { shieldUntil = DateTime.UtcNow.AddSeconds(1); return new IntPtr(1); } // Alt+F4 先暫停；放開再按一次才會關
      // Alt+空白鍵是視窗選單，瀏覽器不會交給網頁；把衝刺改成 Alt 的人會跳不起來，所以由這裡轉告
      bool was = space;
      if (key == 0x20 && Hold(ref space, !up, Down(0x12), "space:1")) { if (was && up) BeginInvoke(new Action(() => Tell("space:0"))); return new IntPtr(1); }
    }
    return CallNextHookEx(hook, code, message, data);
  }
  bool Hold(ref bool held, bool down, bool block, string say) {
    if (!down) { bool was = held; held = false; return was; }
    if (held || !block) return held;
    held = true;
    if (say != null) BeginInvoke(new Action(() => Tell(say))); // 掛鉤要馬上回傳，不能在裡面做事
    return true;
  }
  static bool Down(int key) { return (GetAsyncKeyState(key) & 0x8000) != 0; }

  delegate IntPtr HookProc(int code, IntPtr message, IntPtr data);
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct STICKY { public uint size, flags; }
  [StructLayout(LayoutKind.Sequential)] struct FILTER { public uint size, flags, wait, delay, repeat, bounce; }
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] static extern IntPtr SetWindowsHookEx(int id, HookProc fn, IntPtr module, uint thread);
  [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h, int code, IntPtr message, IntPtr data);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
  [DllImport("user32.dll")] static extern bool ClipCursor(ref RECT r);
  [DllImport("user32.dll")] static extern bool ClipCursor(IntPtr none);
  [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint what, uint size, ref STICKY v, uint save);
  [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint what, uint size, ref FILTER v, uint save);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);
}
