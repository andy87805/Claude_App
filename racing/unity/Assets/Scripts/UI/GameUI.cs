using UnityEngine;

namespace Apex
{
    /// <summary>
    /// 全部介面（IMGUI，WebGL 相容、不需額外資源）：主選單、HUD、小地圖、名次表、暫停、成績。
    /// 介面以 1920×1080 為基準自動縮放。內建字型沒有中文字，所以遊戲內文字用英文。
    /// </summary>
    public class GameUI : MonoBehaviour
    {
        public static bool AutoStart;  // 重新載入場景後直接開始比賽

        RaceManager rm;
        GameSettings settings;
        bool paused, styled;
        GUIStyle big, huge, mid, small, tiny, label, title, button, panelStyle, rightAlign, center;
        GUIStyle smallCenter, smallCenterBold, tinyCenter, bigCenter;
        Texture2D white, panel, dot, mapTex;
        Rect mapRect;
        Vector2 mapMin, mapMax;
        float goFlash, uiScale = 1f;
        const float W = 1920f, H = 1080f;

        static readonly Color Accent = new Color(1f, 0.36f, 0.05f);
        static readonly Color Good = new Color(0.25f, 0.9f, 0.35f);
        static readonly Color Bad = new Color(1f, 0.25f, 0.25f);
        static readonly Color Purple = new Color(0.75f, 0.35f, 1f);

        void Start()
        {
            rm = RaceManager.Instance;
            settings = GameSettings.Load();
            UrpQuality.Apply(settings.quality);
            if (AutoStart)
            {
                AutoStart = false;
                rm.BeginCountdown();
            }
        }

        void Update()
        {
            if (rm == null) return;
            if (rm.phase == RaceManager.Phase.Menu && GameInput.Confirm) StartRace();
            if ((rm.phase == RaceManager.Phase.Racing || rm.phase == RaceManager.Phase.Countdown) && GameInput.Pause)
                SetPaused(!paused);
            if (rm.phase == RaceManager.Phase.Racing && rm.RaceTime < 2f) goFlash = 1f - rm.RaceTime / 2f;
            else goFlash = 0f;
        }

        void SetPaused(bool p)
        {
            paused = p;
            Time.timeScale = p ? 0f : 1f;
            AudioListener.pause = p;
        }

        void StartRace()
        {
            settings.Save();
            bool respawn = (settings.timeTrial ? RaceManager.Mode.TimeTrial : RaceManager.Mode.Race) != rm.mode
                           || settings.aiCount != rm.aiCount || settings.laps != rm.laps
                           || !Mathf.Approximately(settings.aiSkill, rm.aiSkill)
                           || teamChanged;
            if (respawn)
            {
                AutoStart = true;
                rm.Restart();
                return;
            }
            ApplyAssists();
            rm.BeginCountdown();
        }

        bool teamChanged;

        void ApplyAssists()
        {
            var p = rm.Player;
            if (!p) return;
            p.tractionControl = settings.tc;
            p.abs = settings.abs;
            p.autoGearbox = settings.autoGears;
            p.steeringAssist = settings.steerAssist;
        }

        // ------------------------------------------------------------ 樣式
        void BuildStyles()
        {
            styled = true;
            white = Tex(Color.white);
            panel = Tex(new Color(0.04f, 0.045f, 0.06f, 0.82f));
            dot = Circle(32);
            GUIStyle S(int size, FontStyle fs = FontStyle.Normal, TextAnchor a = TextAnchor.MiddleLeft)
            {
                var st = new GUIStyle(GUI.skin.label) { fontSize = size, fontStyle = fs, alignment = a };
                st.normal.textColor = Color.white;
                st.clipping = TextClipping.Overflow;
                st.wordWrap = false;
                st.richText = true;
                return st;
            }
            huge = S(96, FontStyle.Bold, TextAnchor.MiddleCenter);
            big = S(56, FontStyle.Bold);
            mid = S(32, FontStyle.Bold);
            small = S(24);
            tiny = S(18);
            label = S(22);
            title = S(120, FontStyle.BoldAndItalic, TextAnchor.MiddleCenter);
            rightAlign = S(24, FontStyle.Normal, TextAnchor.MiddleRight);
            center = S(24, FontStyle.Normal, TextAnchor.MiddleCenter);
            smallCenter = S(24, FontStyle.Normal, TextAnchor.MiddleCenter);
            smallCenterBold = S(24, FontStyle.Bold, TextAnchor.MiddleCenter);
            tinyCenter = S(18, FontStyle.Normal, TextAnchor.MiddleCenter);
            bigCenter = S(56, FontStyle.Bold, TextAnchor.MiddleCenter);
            button = new GUIStyle(GUI.skin.button) { fontSize = 26, fontStyle = FontStyle.Bold };
            button.normal.background = Tex(new Color(0.16f, 0.17f, 0.2f, 0.95f));
            button.hover.background = Tex(new Color(0.95f, 0.36f, 0.05f, 1f));
            button.active.background = Tex(new Color(0.75f, 0.25f, 0.02f, 1f));
            button.normal.textColor = button.hover.textColor = button.active.textColor = Color.white;
            panelStyle = new GUIStyle { normal = { background = panel } };
        }

        static Texture2D Tex(Color c)
        {
            var t = new Texture2D(1, 1) { hideFlags = HideFlags.DontSave };
            t.SetPixel(0, 0, c);
            t.Apply();
            return t;
        }

        static Texture2D Circle(int size)
        {
            var t = new Texture2D(size, size, TextureFormat.RGBA32, false) { hideFlags = HideFlags.DontSave };
            for (int y = 0; y < size; y++)
            for (int x = 0; x < size; x++)
            {
                float d = Vector2.Distance(new Vector2(x + 0.5f, y + 0.5f), new Vector2(size / 2f, size / 2f)) / (size / 2f);
                t.SetPixel(x, y, new Color(1, 1, 1, Mathf.Clamp01((1f - d) * size / 2f)));
            }
            t.Apply();
            return t;
        }

        void Fill(Rect r, Color c)
        {
            var old = GUI.color;
            GUI.color = c;
            GUI.DrawTexture(r, white);
            GUI.color = old;
        }

        void Text(Rect r, string s, GUIStyle st, Color c)
        {
            var old = st.normal.textColor;
            st.normal.textColor = c;
            GUI.Label(r, s, st);
            st.normal.textColor = old;
        }

        // ------------------------------------------------------------ 主繪製
        void OnGUI()
        {
            if (rm == null || rm.Track == null) return;
            if (!styled) BuildStyles();
            uiScale = Screen.height / H;
            float virtualW = Screen.width / uiScale;
            GUI.matrix = Matrix4x4.Scale(new Vector3(uiScale, uiScale, 1f));
            float ox = (virtualW - W) * 0.5f;  // 寬螢幕時置中

            switch (rm.phase)
            {
                case RaceManager.Phase.Menu: DrawMenu(virtualW); break;
                case RaceManager.Phase.Countdown:
                case RaceManager.Phase.Racing:
                    DrawHud(virtualW, ox);
                    if (paused) DrawPause(virtualW);
                    break;
                case RaceManager.Phase.Finished:
                    DrawHud(virtualW, ox);
                    DrawResults(virtualW);
                    break;
            }
        }

        // ------------------------------------------------------------ 主選單
        void DrawMenu(float vw)
        {
            Fill(new Rect(0, 0, vw, H), new Color(0, 0, 0, 0.25f));
            Text(new Rect(0, 70, vw, 140), "APEX FORMULA", title, Color.white);
            Text(new Rect(0, 190, vw, 50), $"{rm.Track.name}  ·  {rm.Track.length / 1000f:0.00} km  ·  13 corners", center,
                new Color(1, 1, 1, 0.8f));

            float pw = 760, px = (vw - pw) * 0.5f, py = 270;
            GUI.Box(new Rect(px, py, pw, 690), GUIContent.none, panelStyle);
            float x = px + 40, y = py + 30, lw = 260, cw = pw - 80 - lw;

            Text(new Rect(x, y, lw, 44), "Mode", label, Color.white);
            int m = GUI.Toolbar(new Rect(x + lw, y, cw, 44), settings.timeTrial ? 1 : 0, new[] { "Race", "Time Trial" }, button);
            settings.timeTrial = m == 1;
            y += 62;
            if (!settings.timeTrial)
            {
                Text(new Rect(x, y, lw, 40), $"Laps: {settings.laps}", label, Color.white);
                settings.laps = Mathf.RoundToInt(GUI.HorizontalSlider(new Rect(x + lw, y + 14, cw, 30), settings.laps, 1, 20));
                y += 50;
                Text(new Rect(x, y, lw, 40), $"Opponents: {settings.aiCount}", label, Color.white);
                settings.aiCount = Mathf.RoundToInt(GUI.HorizontalSlider(new Rect(x + lw, y + 14, cw, 30), settings.aiCount, 0, 9));
                y += 50;
                Text(new Rect(x, y, lw, 40), $"AI pace: {Mathf.RoundToInt((settings.aiSkill - 0.85f) / 0.17f * 100)}%", label, Color.white);
                settings.aiSkill = GUI.HorizontalSlider(new Rect(x + lw, y + 14, cw, 30), settings.aiSkill, 0.85f, 1.02f);
                y += 56;
            }
            else y += 156;

            Text(new Rect(x, y, lw, 44), "Livery", label, Color.white);
            for (int i = 0; i < RaceManager.TeamPrimary.Length; i++)
            {
                var r = new Rect(x + lw + i * 44, y + 2, 38, 38);
                Fill(new Rect(r.x - 3, r.y - 3, r.width + 6, r.height + 6), i == settings.playerTeam ? Color.white : new Color(0, 0, 0, 0));
                Fill(new Rect(r.x, r.y, r.width, r.height * 0.6f), RaceManager.TeamPrimary[i]);
                Fill(new Rect(r.x, r.y + r.height * 0.6f, r.width, r.height * 0.4f), RaceManager.TeamAccent[i]);
                if (GUI.Button(r, GUIContent.none, GUIStyle.none) && settings.playerTeam != i) { settings.playerTeam = i; teamChanged = true; }
            }
            y += 62;

            Text(new Rect(x, y, lw, 40), "Assists", label, Color.white);
            float bw = cw / 4f;
            settings.tc = GUI.Toggle(new Rect(x + lw, y, bw - 6, 44), settings.tc, "TC", button);
            settings.abs = GUI.Toggle(new Rect(x + lw + bw, y, bw - 6, 44), settings.abs, "ABS", button);
            settings.autoGears = GUI.Toggle(new Rect(x + lw + bw * 2, y, bw - 6, 44), settings.autoGears, "Auto", button);
            settings.steerAssist = GUI.Toggle(new Rect(x + lw + bw * 3, y, bw - 6, 44), settings.steerAssist, "Steer", button);
            y += 62;

            Text(new Rect(x, y, lw, 44), "Graphics", label, Color.white);
            int q = GUI.Toolbar(new Rect(x + lw, y, cw, 44), settings.quality, new[] { "Low", "Medium", "High" }, button);
            if (q != settings.quality) { settings.quality = q; UrpQuality.Apply(q); }
            y += 62;
            Text(new Rect(x, y, lw, 40), $"Volume: {Mathf.RoundToInt(settings.volume * 100)}%", label, Color.white);
            settings.volume = GUI.HorizontalSlider(new Rect(x + lw, y + 14, cw, 30), settings.volume, 0f, 1f);
            y += 60;

            if (GUI.Button(new Rect(px + 40, y + 10, pw - 80, 70), "START  (Enter)", button)) StartRace();

            Text(new Rect(0, H - 70, vw, 40),
                "W/S throttle & brake   A/D steer   E/Q shift   SPACE DRS   C camera   B look back   R reset   ESC pause   ·   Gamepad supported",
                center, new Color(1, 1, 1, 0.75f));
        }

        // ------------------------------------------------------------ HUD
        void DrawHud(float vw, float ox)
        {
            var car = rm.Player;
            var st = rm.PlayerState;
            if (!car || st == null) return;

            // 起跑燈號
            if (rm.phase == RaceManager.Phase.Countdown || goFlash > 0f)
            {
                float lx = vw * 0.5f - 5 * 60;
                for (int i = 0; i < 5; i++)
                {
                    var r = new Rect(lx + i * 120 + 20, 120, 80, 80);
                    Fill(new Rect(r.x - 8, r.y - 8, 96, 96), new Color(0.05f, 0.05f, 0.05f, 0.85f));
                    var old = GUI.color;
                    GUI.color = i < rm.LightsOn ? new Color(1f, 0.08f, 0.05f) : new Color(0.2f, 0.05f, 0.05f);
                    GUI.DrawTexture(r, dot);
                    GUI.color = old;
                }
                if (goFlash > 0f) Text(new Rect(0, 230, vw, 120), "GO!", huge, new Color(Good.r, Good.g, Good.b, goFlash));
            }

            // 左上：名次、圈數、時間
            float x = 40, y = 30;
            GUI.Box(new Rect(x - 16, y - 10, 420, 300), GUIContent.none, panelStyle);
            if (rm.mode == RaceManager.Mode.Race)
            {
                Text(new Rect(x, y, 400, 70), $"P{st.position}<size=30>/{rm.States.Count}</size>", big, Color.white);
                int lap = Mathf.Clamp(st.lap, 1, rm.laps);
                Text(new Rect(x + 230, y + 10, 200, 50), $"LAP {lap}/{rm.laps}", mid, Color.white);
            }
            else
            {
                Text(new Rect(x, y, 400, 70), "TIME TRIAL", mid, Color.white);
                Text(new Rect(x + 260, y + 10, 140, 50), $"LAP {Mathf.Max(st.lap, 1)}", small, Color.white);
            }
            y += 80;
            float cur = st.lap >= 1 && rm.phase != RaceManager.Phase.Countdown ? Time.time - st.lapStart : 0f;
            Text(new Rect(x, y, 400, 50), rm.FormatTime(cur), mid, Color.white);
            if (rm.HasDelta)
            {
                float d = rm.LiveDelta;
                Text(new Rect(x + 230, y, 170, 50), (d >= 0 ? "+" : "−") + Mathf.Abs(d).ToString("0.00"), mid, d <= 0 ? Good : Bad);
            }
            y += 54;
            Text(new Rect(x, y, 200, 36), "LAST", tiny, new Color(1, 1, 1, 0.6f));
            Text(new Rect(x + 90, y, 300, 36), rm.FormatTime(st.lastLap), small, Color.white);
            y += 36;
            Text(new Rect(x, y, 200, 36), "BEST", tiny, new Color(1, 1, 1, 0.6f));
            Text(new Rect(x + 90, y, 300, 36), rm.FormatTime(st.bestLap < float.MaxValue ? st.bestLap : 0f), small, Purple);
            y += 44;
            for (int s = 0; s < 3; s++)
            {
                bool done = s < st.sector || (st.lastSectors[s] > 0 && s >= st.sector && st.lap > 1);
                Color c = new Color(1, 1, 1, 0.15f);
                if (s < st.sector) c = st.lastSectors[s] <= st.bestSectors[s] + 0.001f ? Purple : Good;
                else if (s == st.sector) c = Accent;
                Fill(new Rect(x + s * 128, y, 120, 10), c);
                if (done && s < st.sector) Text(new Rect(x + s * 128, y + 12, 120, 30), st.lastSectors[s].ToString("0.000"), tiny, Color.white);
            }

            DrawStandings(vw);
            DrawMinimap(vw);
            DrawDash(vw, car);
            DrawTyres(car);

            Text(new Rect(vw - 520, H - 44, 500, 36), $"Camera: {CameraRig.ModeNames[(int)FindCameraMode()]}   [C]", rightAlign,
                new Color(1, 1, 1, 0.55f));
        }

        CameraRig.Mode FindCameraMode() => rm.cameraRig ? rm.cameraRig.CurrentMode : CameraRig.Mode.Chase;

        void DrawStandings(float vw)
        {
            if (rm.mode != RaceManager.Mode.Race) return;
            float x = vw - 340, y = 330;
            int n = Mathf.Min(rm.States.Count, 10);
            GUI.Box(new Rect(x - 12, y - 8, 320, n * 34 + 16), GUIContent.none, panelStyle);
            var leader = rm.States[0];
            for (int i = 0; i < n; i++)
            {
                var s = rm.States[i];
                bool me = s.car == rm.Player;
                if (me) Fill(new Rect(x - 12, y + i * 34, 320, 34), new Color(Accent.r, Accent.g, Accent.b, 0.35f));
                Text(new Rect(x, y + i * 34, 40, 34), (i + 1).ToString(), small, Color.white);
                int team = TeamOf(s.car);
                Fill(new Rect(x + 40, y + i * 34 + 7, 6, 20), RaceManager.TeamPrimary[team]);
                Text(new Rect(x + 56, y + i * 34, 160, 34), s.car ? s.car.driverName : "-", small, Color.white);
                string gap = i == 0 ? "Leader" : s.finished ? "FIN" :
                    "+" + ((leader.progress - s.progress) / Mathf.Max(s.car.ForwardSpeed, 20f)).ToString("0.0");
                Text(new Rect(x + 190, y + i * 34, 110, 34), gap, rightAlign, new Color(1, 1, 1, 0.75f));
            }
        }

        int TeamOf(CarController c)
        {
            if (!c) return 0;
            foreach (var r in c.GetComponentsInChildren<Renderer>())
                foreach (var m in r.sharedMaterials)
                    if (m && m.name.StartsWith("Paint_Primary_") && int.TryParse(m.name.Substring(14), out int t)) return t;
            return 0;
        }

        void DrawMinimap(float vw)
        {
            if (!mapTex) BuildMinimap();
            mapRect = new Rect(vw - 330, 20, 300, 300);
            GUI.Box(new Rect(mapRect.x - 10, mapRect.y - 10, 320, 320), GUIContent.none, panelStyle);
            GUI.DrawTexture(mapRect, mapTex);
            foreach (var s in rm.States)
            {
                if (!s.car) continue;
                Vector2 p = MapPoint(s.car.transform.position);
                bool me = s.car == rm.Player;
                float size = me ? 16 : 11;
                var old = GUI.color;
                GUI.color = me ? Accent : RaceManager.TeamPrimary[TeamOf(s.car)] * 1.4f + new Color(0.2f, 0.2f, 0.2f);
                GUI.DrawTexture(new Rect(p.x - size / 2, p.y - size / 2, size, size), dot);
                GUI.color = old;
            }
        }

        Vector2 MapPoint(Vector3 w)
        {
            float u = Mathf.InverseLerp(mapMin.x, mapMax.x, w.x);
            float v = Mathf.InverseLerp(mapMin.y, mapMax.y, w.z);
            return new Vector2(mapRect.x + u * mapRect.width, mapRect.y + (1 - v) * mapRect.height);
        }

        void BuildMinimap()
        {
            var t = rm.Track;
            Vector2 mn = new Vector2(float.MaxValue, float.MaxValue), mx = new Vector2(float.MinValue, float.MinValue);
            foreach (var p in t.center)
            {
                mn = Vector2.Min(mn, new Vector2(p.x, p.z));
                mx = Vector2.Max(mx, new Vector2(p.x, p.z));
            }
            float span = Mathf.Max(mx.x - mn.x, mx.y - mn.y) * 1.08f;
            Vector2 c = (mn + mx) * 0.5f;
            mapMin = c - Vector2.one * span * 0.5f;
            mapMax = c + Vector2.one * span * 0.5f;
            const int size = 256;
            mapTex = new Texture2D(size, size, TextureFormat.RGBA32, false) { hideFlags = HideFlags.DontSave };
            var px = new Color32[size * size];
            for (int i = 0; i < t.count; i++)
            {
                Vector3 p = t.center[i];
                int cx = Mathf.RoundToInt(Mathf.InverseLerp(mapMin.x, mapMax.x, p.x) * (size - 1));
                int cy = Mathf.RoundToInt(Mathf.InverseLerp(mapMin.y, mapMax.y, p.z) * (size - 1));
                bool start = Mathf.Abs(t.Wrap(i - t.startIndex)) < 3;
                for (int dy = -2; dy <= 2; dy++)
                for (int dx = -2; dx <= 2; dx++)
                {
                    int x = cx + dx, y = cy + dy;
                    if (x < 0 || y < 0 || x >= size || y >= size) continue;
                    px[y * size + x] = start ? new Color32(255, 255, 255, 255) : new Color32(210, 215, 225, 230);
                }
            }
            mapTex.SetPixels32(px);
            mapTex.Apply();
        }

        void DrawDash(float vw, CarController car)
        {
            float cx = vw * 0.5f, by = H - 40;
            var pt = car.Powertrain;
            // 轉速燈（15 顆：綠 5、紅 5、藍 5）
            float rpm = pt.rpm;
            int lit = Mathf.Clamp(Mathf.FloorToInt(Mathf.InverseLerp(8500f, car.spec.autoUpshiftRpm, rpm) * 15f), 0, 15);
            bool flash = rpm > car.spec.autoUpshiftRpm && (Time.time * 8f % 1f) > 0.5f;
            GUI.Box(new Rect(cx - 330, by - 250, 660, 250), GUIContent.none, panelStyle);
            for (int i = 0; i < 15; i++)
            {
                Color c = i < 5 ? Good : i < 10 ? Bad : new Color(0.3f, 0.5f, 1f);
                if (i >= lit && !flash) c = new Color(c.r * 0.18f, c.g * 0.18f, c.b * 0.18f);
                var old = GUI.color;
                GUI.color = c;
                GUI.DrawTexture(new Rect(cx - 300 + i * 40, by - 238, 30, 30), dot);
                GUI.color = old;
            }
            // 速度與檔位
            Text(new Rect(cx - 320, by - 200, 260, 120), Mathf.RoundToInt(car.SpeedKmh).ToString(), huge, Color.white);
            Text(new Rect(cx - 320, by - 95, 260, 40), "KM/H", center, new Color(1, 1, 1, 0.6f));
            string g = pt.gear < 0 ? "R" : pt.gear == 0 ? "N" : pt.gear.ToString();
            Fill(new Rect(cx - 50, by - 195, 100, 130), new Color(1, 1, 1, 0.08f));
            Text(new Rect(cx - 50, by - 195, 100, 130), g, huge, pt.limiter ? Bad : Color.white);
            Text(new Rect(cx - 50, by - 70, 100, 30), $"{Mathf.RoundToInt(rpm)}", tinyCenter, new Color(1, 1, 1, 0.6f));

            // 油門/煞車條
            float bx = cx + 80;
            Fill(new Rect(bx, by - 195, 22, 150), new Color(1, 1, 1, 0.1f));
            Fill(new Rect(bx, by - 45 - 150 * car.Throttle, 22, 150 * car.Throttle), Good);
            Fill(new Rect(bx + 30, by - 195, 22, 150), new Color(1, 1, 1, 0.1f));
            Fill(new Rect(bx + 30, by - 45 - 150 * car.BrakeInput, 22, 150 * car.BrakeInput), Bad);

            // ERS
            float ex = bx + 80;
            Text(new Rect(ex, by - 200, 160, 30), "ERS", tiny, new Color(1, 1, 1, 0.7f));
            Fill(new Rect(ex, by - 170, 170, 18), new Color(1, 1, 1, 0.1f));
            Fill(new Rect(ex, by - 170, 170 * car.ErsFraction, 18), pt.ersDeploying ? new Color(1f, 0.85f, 0.1f) :
                pt.ersHarvesting ? new Color(0.3f, 0.8f, 1f) : new Color(0.9f, 0.9f, 0.9f));
            // DRS
            var drsRect = new Rect(ex, by - 140, 80, 40);
            Color drsC = car.DrsOpen ? Good : car.drsAvailable ? new Color(Good.r, Good.g, Good.b, 0.45f) : new Color(1, 1, 1, 0.12f);
            Fill(drsRect, drsC);
            Text(drsRect, "DRS", smallCenterBold,
                car.DrsOpen ? Color.black : Color.white);
            // TC / ABS
            var tcR = new Rect(ex + 90, by - 140, 80, 40);
            Fill(tcR, car.TcActivity > 0.05f ? new Color(1f, 0.75f, 0.1f) : new Color(1, 1, 1, car.tractionControl ? 0.12f : 0.03f));
            Text(tcR, "TC", smallCenter, Color.white);
            var absR = new Rect(ex, by - 92, 80, 40);
            Fill(absR, car.AbsActivity > 0.05f ? new Color(1f, 0.75f, 0.1f) : new Color(1, 1, 1, car.abs ? 0.12f : 0.03f));
            Text(absR, "ABS", smallCenter, Color.white);
            var slR = new Rect(ex + 90, by - 92, 80, 40);
            Fill(slR, new Color(0.3f, 0.6f, 1f, car.SlipstreamFactor * 0.9f + 0.05f));
            Text(slR, "TOW", smallCenter, Color.white);
        }

        void DrawTyres(CarController car)
        {
            float x = 40, y = H - 260;
            GUI.Box(new Rect(x - 16, y - 16, 260, 240), GUIContent.none, panelStyle);
            Text(new Rect(x, y - 8, 220, 30), "TYRES  ·  BRAKES", tiny, new Color(1, 1, 1, 0.7f));
            for (int i = 0; i < 4; i++)
            {
                int col = i % 2, row = i / 2;
                var r = new Rect(x + col * 120, y + 30 + row * 95, 46, 80);
                float t = car.TireTemp(i);
                Fill(r, TempColor(t, 60f, 100f, 130f));
                Text(new Rect(r.x, r.y + 2, 46, 30), Mathf.RoundToInt(t).ToString(), tinyCenter,
                    Color.black);
                Text(new Rect(r.x, r.y + 44, 46, 30), $"{Mathf.RoundToInt((1 - car.TireWear(i)) * 100)}%",
                    tinyCenter, Color.black);
                var b = new Rect(r.x + (col == 0 ? 52 : -16), r.y + 15, 10, 50);
                Fill(b, TempColor(car.BrakeTemp(i), 250f, 650f, 1000f));
            }
        }

        static Color TempColor(float t, float cold, float ok, float hot)
        {
            if (t < ok) return Color.Lerp(new Color(0.3f, 0.55f, 1f), new Color(0.35f, 0.9f, 0.4f), Mathf.InverseLerp(cold, ok, t));
            return Color.Lerp(new Color(0.35f, 0.9f, 0.4f), new Color(1f, 0.2f, 0.15f), Mathf.InverseLerp(ok, hot, t));
        }

        // ------------------------------------------------------------ 暫停/成績
        void DrawPause(float vw)
        {
            Fill(new Rect(0, 0, vw, H), new Color(0, 0, 0, 0.55f));
            float pw = 560, px = (vw - pw) * 0.5f, py = 230;
            GUI.Box(new Rect(px, py, pw, 600), GUIContent.none, panelStyle);
            Text(new Rect(px, py + 20, pw, 70), "PAUSED", bigCenter, Color.white);
            float y = py + 120;
            if (GUI.Button(new Rect(px + 40, y, pw - 80, 60), "Resume", button)) SetPaused(false);
            y += 75;
            if (GUI.Button(new Rect(px + 40, y, pw - 80, 60), "Restart", button)) { SetPaused(false); AutoStart = true; rm.Restart(); }
            y += 75;
            if (GUI.Button(new Rect(px + 40, y, pw - 80, 60), "Camera: " + CameraRig.ModeNames[(int)FindCameraMode()], button))
                rm.cameraRig?.NextMode();
            y += 80;
            float bw = (pw - 80) / 4f;
            bool tc = GUI.Toggle(new Rect(px + 40, y, bw - 6, 50), settings.tc, "TC", button);
            bool ab = GUI.Toggle(new Rect(px + 40 + bw, y, bw - 6, 50), settings.abs, "ABS", button);
            bool au = GUI.Toggle(new Rect(px + 40 + bw * 2, y, bw - 6, 50), settings.autoGears, "Auto", button);
            bool sa = GUI.Toggle(new Rect(px + 40 + bw * 3, y, bw - 6, 50), settings.steerAssist, "Steer", button);
            if (tc != settings.tc || ab != settings.abs || au != settings.autoGears || sa != settings.steerAssist)
            {
                settings.tc = tc; settings.abs = ab; settings.autoGears = au; settings.steerAssist = sa;
                settings.Save();
                ApplyAssists();
            }
            y += 75;
            if (GUI.Button(new Rect(px + 40, y, pw - 80, 60), "Main Menu", button)) { SetPaused(false); rm.Restart(); }
        }

        void DrawResults(float vw)
        {
            float pw = 760, px = (vw - pw) * 0.5f, py = 200;
            int n = rm.States.Count;
            GUI.Box(new Rect(px, py, pw, 170 + n * 44), GUIContent.none, panelStyle);
            Text(new Rect(px, py + 15, pw, 70), "RESULTS", bigCenter, Color.white);
            float y = py + 100;
            for (int i = 0; i < n; i++)
            {
                var s = rm.States[i];
                bool me = s.car == rm.Player;
                if (me) Fill(new Rect(px + 20, y + i * 44, pw - 40, 42), new Color(Accent.r, Accent.g, Accent.b, 0.35f));
                Text(new Rect(px + 40, y + i * 44, 60, 42), $"{i + 1}", small, Color.white);
                Text(new Rect(px + 100, y + i * 44, 260, 42), s.car ? s.car.driverName : "-", small, Color.white);
                Text(new Rect(px + 360, y + i * 44, 180, 42), s.finished ? rm.FormatTime(s.totalTime) : "running", small, Color.white);
                Text(new Rect(px + 540, y + i * 44, 180, 42), "best " + rm.FormatTime(s.bestLap < float.MaxValue ? s.bestLap : 0f), small,
                    new Color(1, 1, 1, 0.7f));
            }
            if (GUI.Button(new Rect(px + 40, y + n * 44 + 10, (pw - 100) / 2, 56), "Race Again", button)) { AutoStart = true; rm.Restart(); }
            if (GUI.Button(new Rect(px + 60 + (pw - 100) / 2, y + n * 44 + 10, (pw - 100) / 2, 56), "Main Menu", button)) rm.Restart();
        }
    }
}
