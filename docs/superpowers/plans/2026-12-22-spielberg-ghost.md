# Spielberg 賽道、計時賽幽靈車、手機傾斜轉向 實作計畫

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal：** 加上第二條賽道 Spielberg（真實路線與高低差）、計時賽自己最快圈的幽靈車，以及手機傾斜轉向。

**Architecture：**
- 賽道產生程式把「路線」抽成可替換的模組，Spielberg 用處理過的真實資料，場邊零件沿用現有的。網頁端用一份賽道目錄，只載入選中的那條，換賽道＝存設定後重新載入頁面。
- 幽靈車的紀錄、編碼、播放是不碰畫面的純邏輯，掛在 `Race` 的物理步上；畫面另外一個檔案。
- 傾斜轉向由「重力方向」算出，與手把一樣走類比輸入；感應器的狀態自己管理，任何失敗都回到按鈕。

**Tech Stack：** Blender Python（bpy 5.0.1，`BPY=/tmp/claude-0/s/489529906935/scratchpad/bpyenv/bin/python`）、numpy、Three.js r187、Node 22 測試、Playwright。

**Spec：** `docs/superpowers/specs/2026-12-22-spielberg-ghost-design.md`

## Global Constraints
- 不出現官方賽道名稱、贊助商、著名地標；選單只寫 `Spielberg`。
- 第一條賽道不變：`web/assets/track.json` sha256 開頭 `fb8739a77257f237`、`web/assets/models/track.gltf.json` 開頭 `619c1fde4fc5b106`；賽車線 `lineOffset`（`toFixed(3)` 以逗號相連）的 sha256 前 16 碼 `a941b69a24510c2d`。Unity 版不更動。
- 路寬 14 公尺；最急的彎中心線半徑 ≥ 15 公尺；最大坡度約 12%；高低差約 67 公尺；一圈約 4.31 公里、10 個彎、順時針；三段 DRS。
- 新賽道兩個檔案合計 ≤ 4 MB；`web/assets` ≤ 26 MB；中畫質 ≤ 560 次繪製。
- 每一圈都算紀錄，包括出界或按 R 重置過的圈；最快圈紀錄只收計時賽。
- 幽靈車每秒 20 次取樣；單圈超過 4 分鐘不記錄；約 6 公尺內淡出。
- 傾斜預設關（按鈕）；靈敏度 50%–200%，100% 時約 30 度打滿；1 秒收不到資料就回到按鈕。
- 介面用繁體中文；程式註解沿用現有的中文風格。
- 所有工作在分支 `寫實賽車遊戲`；不推其他分支，不開 PR。

## Review Focus
1. **倒車過線**：在起終點線倒退再前進，現在會產生一圈幾秒的「最快圈」，會變成永遠追不到的幽靈車。那不是一圈，不能算。→ Task 5 測試。
2. **瀏覽器不能存檔**（無痕、空間滿）：換賽道後不能又回到原本那條，幽靈車寫入失敗不能中斷比賽。→ Task 4、5 測試。
3. **手機拿穩不動**：Android 的 Chrome 在角度沒變時不送 `deviceorientation`，不能誤判成感應器壞了而突然切回按鈕。→ Task 7 測試。
4. **切到別的 App 再回來、或暫停**：感應器中斷一陣子是正常的，回來後要繼續用傾斜。→ Task 7 測試。
5. **換車隊、改設定、重新開始**：會重建比賽，幽靈車、紀錄與畫面上的舊物件都要正確重置，不能留兩台。→ Task 6 測試。

---

### Task 1：Spielberg 路線與高度資料

**Files:**
- Create: `racing/tools/fetch_spielberg.py`、`racing/blender/data/spielberg.json`、`racing/blender/data/README.md`、`racing/blender/layout_spielberg.py`
- Test: `racing/blender/test_layouts.py`（只需要 numpy）

**Interfaces:**
- Consumes: `track_layout.py` 的 `resample_closed(pts, step) -> (pts, L)`、`smooth_closed(arr, window)`、`self_clearance(pts)`。
- Produces: `layout_spielberg` 模組，介面與 `track_layout` 相同：`STEP = 2.0`、`ROAD_WIDTH = 14.0`、`smooth_closed`、`build_centerline() -> dict`（`points,left,curvature,bank,s,length,names`；`names` 有 `T1`…`T10`，值為 `(起,迄)` 公尺），另加 `terrain_height(X, Y) -> ndarray`（公尺，與 `points` 的 z 同一基準）。

- [ ] **Step 1：寫失敗的測試** `test_layouts.py`
```python
c = LS.build_centerline(); P = c["points"]; z = P[:, 2]; n = len(P)
assert 4270 < c["length"] < 4350
assert 60 < np.ptp(z) < 72
grade = np.abs(np.roll(z, -1) - np.roll(z, 1)) / 4.0
assert grade.max() <= 0.125
assert 1 / np.abs(c["curvature"]).max() >= 15
assert abs(np.degrees(c["curvature"].sum() * 2.0) + 360) < 3          # 順時針
assert list(c["names"]) == [f"T{i}" for i in range(1, 11)]           # 而且照順序、不重疊
i0 = 125; assert np.ptp(z[i0-60:i0+30]) < 2.0                        # 發車格、看台、維修區近乎平坦（−120～+60 m）
assert TL.self_clearance(P)[0] > 60
assert np.abs(LS.terrain_height(P[:, 0], P[:, 1]) - z).max() < 6     # 地形和路線是同一份高度
# 第一條賽道的產生結果不變：與 web/assets/track.json 的 points 誤差 < 1e-6
```
- [ ] **Step 2：** Run `$BPY racing/blender/test_layouts.py`，Expected: `ModuleNotFoundError: layout_spielberg`
- [ ] **Step 3：寫 `fetch_spielberg.py`**：讀 TUMFTM `tracks/Spielberg.csv`（路徑為參數）；下載 `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/14/{x}/{y}.png`，x 8862–8864、y 5746–5748，高度 = R×256+G+B/256−32768。原點對應北緯 47.2197、東經 14.7647 再平移 (+140, +100) 公尺（已用最小粗糙度核對；在 ±40 公尺內以 5 公尺細搜一次）。輸出 `spielberg.json`：`{"xy": [...每 5 m], "z": [...], "dem": {"x0","y0","cell":20,"nx","ny","h":[...整數公寸]}}`，地形範圍含路線外 900 公尺。小於 300 KB。
- [ ] **Step 4：寫 `layout_spielberg.py`**：旋轉起點，使起終點線落在 s = 250（與第一條一樣 `start_index = 125`）；曲率過大的地方反覆局部平滑到半徑 ≥ 15；高度平滑後限制坡度，起跑區壓平並平順接回；`bank` 用第一條的公式。彎道範圍以曲率決定，彎心（離原始起點）約：T1 450、T2 為 T1–T3 直線中的左折、T3 1398、T4 2214、T5 2468、T6 2700、T7 3065、T8 為 T7–T9 之間的彎、T9 3786、T10 3986 公尺。
- [ ] **Step 5：** 重跑 Step 2 的指令，Expected: `全部通過`
- [ ] **Step 6：** `data/README.md` 寫出處：TUMFTM racetrack-database（LGPL-3.0）、© OpenStreetMap contributors（ODbL）、Terrain Tiles（依其官方 attribution 頁，奧地利部分為 offene Daten Österreichs DGM）。Commit。

### Task 2：產生程式支援多條賽道，輸出 Spielberg

**Files:**
- Modify: `racing/blender/build_track.py`、`racing/blender/export_web.py`、`racing/blender/track_layout.py`（只加常數）、`racing/build_assets.sh`、`racing/web/test/assets-test.mjs`、`.gitignore`（`out/*.blend*`）
- Create: `racing/web/assets/track_spielberg.json`、`racing/web/assets/models/track_spielberg.gltf.json`
- Test: `racing/web/test/track-test.mjs`

**Interfaces:**
- Consumes: Task 1 的模組。
- Produces:
  - 指令 `build_track.py -- spielberg`（預設 `apex`）、`export_web.py -- track_spielberg`。Spielberg 不寫入 Unity 資料夾。
  - 兩個 layout 模組都有：`NAME`、`GRANDSTANDS`（`[(離起點線公尺, 側邊)]`）、`sections(names) -> {"sectors": [s2, s3], "drs": [[a, b], …]}`、`TREE_MIN_DIST`、`terrain_height`（第一條為 `None`，走原本公式）。
  - JSON 與第一條同格式，Spielberg 多 `"line": "mincurv"`。

- [ ] **Step 1：寫失敗的測試** `track-test.mjs`，對兩條賽道都檢查：首尾相接（相鄰點距 1.9–2.1 m）；10 個發車格都在路面內且朝前進方向；`people` 每人離任一段中心線 ≥ 該處護牆距離；內側護牆距離 < 該處曲率半徑（網格不反折）；兩段不相鄰的路，護牆區不重疊。Spielberg 另外檢查：`count*step` 4270–4350、`roadHalfWidth === 7`、`cornerNames.length === 10`、`drsZones.length === 6`、`line === 'mincurv'`、兩檔合計 ≤ 4e6 bytes、模型含 `Grandstand_0`…`Grandstand_5` 與全部 `Prop_*`。第一條檢查 Global Constraints 的兩個 sha256。
- [ ] **Step 2：** Run `node racing/web/test/track-test.mjs`，Expected: 找不到 `track_spielberg.json`
- [ ] **Step 3：改產生程式**。`GRANDSTANDS`：第一條 `[(-110,1),(-30,1),(50,1)]`；Spielberg 同樣三座，加 T1、T3、T9 外側各一座（位置以不蓋到其他路段、站得住地形為準）。內側護牆距離加上「小於半徑 − 1.5 m」的限制，只對 Spielberg 生效。Spielberg 的 DRS：T10 出口 +60 → T1 −90、T1 出口 +60 → T3 −90、T3 出口 +60 → T4 −90；分段點在 T3 出口與 T7 入口。遠山高度為第一條的 3 倍、範圍外推，`TREE_MIN_DIST` 加大讓近處是草坡。
- [ ] **Step 4：產生並匯出**：
```bash
$BPY racing/blender/build_track.py -- spielberg && $BPY racing/blender/export_web.py -- track_spielberg
$BPY racing/blender/build_track.py && git diff --exit-code racing/unity/Assets/Resources/track.json
```
Expected: 兩個新檔出現；第一條的 `track.json` 沒有差異。`Track.fbx` 若只有時間戳改變就還原，第一條的 gltf 不重新匯出。
- [ ] **Step 5：** 跑 `track-test.mjs`、`assets-test.mjs`、`test_layouts.py`，Expected: `全部通過`。Commit。

### Task 3：外－內－外賽車線，對手跑 Spielberg

**Files:**
- Modify: `racing/web/js/track.js`、`racing/web/test/util.mjs`、`racing/web/test/handling-test.mjs`、`racing/web/test/physics-test.mjs`、`racing/web/test/trackside-test.mjs`

**Interfaces:**
- Produces: `Track.lineMode`（`j.line || 'legacy'`）；`util.mjs` 匯出 `loadTrack(id = 'apex') -> Track`；三個測試接受 `--track=spielberg`。

- [ ] **Step 1：寫失敗的測試**（加在 `track-test.mjs`）：第一條 `lineOffset` 雜湊等於 `a941b69a24510c2d`；Spielberg 的 T3 最低 `lineSpeed` ≥ 55 km/h（現在約 33）；T1、T3、T4、T9、T10 入彎前 60 公尺的 `lineOffset` 與彎心異號（外進內切）；全線 `|lineOffset| ≤ 5.3`。
- [ ] **Step 2：** 執行，Expected: Spielberg 的兩項 FAIL，第一條 ok
- [ ] **Step 3：** `computeRacingLine` 在 `mincurv` 時沿用原本的多尺度迴圈，只把目標點由相鄰兩點中點改成最小彎度的解：
  `P*_i = (4(P_{i−k} + P_{i+k}) − (P_{i−2k} + P_{i+2k})) / 6`，投影到 `left` 後夾在 ±(半路寬 − margin)。
- [ ] **Step 4：** `physics-test.mjs --track=spielberg` 新增：實力 0.88／0.92／0.95／0.99 各跑 3 圈；`resets === 0`、不翻車、都完賽；平均圈速嚴格遞減；0.95 的飛行圈 70–85 秒。不符時調整的是賽道的線與速度計算，不動車輛物理與 AI 參數。
- [ ] **Step 5：** 並行執行 `physics-test.mjs 6`、`handling-test.mjs 2`、兩者加 `--track=spielberg`、`trackside-test.mjs` 與加 `--track=spielberg`、`stability-test.mjs`，Expected: 全部通過，且第一條的輸出與改之前相同。Commit。

### Task 4：遊戲裡選賽道

**Files:**
- Create: `racing/web/js/tracks.js`
- Modify: `racing/web/js/main.js`、`racing/web/js/menu.js`、`racing/web/index.html`、`racing/web/css/style.css`
- Test: `racing/web/test/track-test.mjs`、`racing/web/test/menu-ui.cjs`

**Interfaces:**
- Produces:
  - `TRACKS = [{ id, name, data, model, info, outline }]`，id 為 `'apex'`、`'spielberg'`；name 為 `Apex Valley`、`Spielberg`；`info` 為 `4.16 公里，13 個彎，高低差 17 公尺`、`4.31 公里，10 個彎，高低差 67 公尺`；`outline` 是 SVG path 字串（每條 ≤ 1.5 KB）。
  - `pickTrack(settings, hash) -> 項目`：依序看 `settings.track`、`#id`、第一條；不認得的 id 用第一條。
  - `settings.track`（預設 `'apex'`）；`Menu` 選項新增 `tracks`、`trackId`、`pickTrack(id)`；DOM `#track-pick`（按鈕 `data-track`、`aria-pressed`）、`#track-info`。

- [ ] **Step 1：寫失敗的測試**。`track-test.mjs`：`outline` 的外框長寬比與賽道資料誤差 < 2%；`info` 的公里數、彎數、高低差與資料算出的一致；`pickTrack({track:'x'}, '')` 回第一條，`pickTrack({}, '#spielberg')` 回 Spielberg。`menu-ui.cjs`：五種尺寸下兩個賽道按鈕都在畫面內、可點；點 Spielberg → 重新載入後 `__apex.track.length` 在 4270–4350、`#track-info` 是 Spielberg、圈數等其他設定保留；只下載 `track_spielberg*`，沒有下載第一條的檔案；`Storage.prototype.setItem` 丟錯時仍能換過去；方向鍵可以選到。
- [ ] **Step 2：** 執行兩個測試，Expected: 找不到 `tracks.js`／`#track-pick`
- [ ] **Step 3：** 實作。`.circuit` 換成 spec「三、選賽道」的樣式；高度 ≤ 640 px 時只留文字按鈕，不可隱藏。換賽道：寫設定，讀回不符就改設 `location.hash = id`，然後 `location.reload()`。
- [ ] **Step 4：** 重跑，加上 `menu-test.mjs`、`drawcalls.cjs`（兩條賽道，≤ 560），Expected: 全部通過。Commit。
- [ ] **Step 5：場景檢查與修整**。用固定鏡頭對 Spielberg 截圖：10 個彎、起跑直線、維修區、最高點、空拍，畫質 1；T1、T3 另拍畫質 0、2。逐張檢查破面、浮空、樹或觀眾在路上、看台埋進山坡、遠山接縫。問題修在 Task 2 的產生程式或植被參數（`plants.js` 依 `track` 的 `treeDensity` 欄位，第一條缺省 = 現況），修完重跑 Task 2–4 的測試。把 T1、T3、起跑直線三張存到 `racing/docs/screens/real/`。Commit。

### Task 5：幽靈車的紀錄與播放（純邏輯）

**Files:**
- Create: `racing/web/js/ghost.js`
- Modify: `racing/web/js/race.js`
- Test: `racing/web/test/ghost-test.mjs`

**Interfaces:**
- Produces:
  - 圈資料 `lap = { time, team, n, data: Float32Array(n * 7) }`，第 k 筆在 k/20 秒，內容為 `rootPos` xyz 與四元數 xyzw。
  - `class GhostRecorder { begin(now); sample(now, pos, q); end(now, time, team) -> lap | null }`（超過 240 秒回 `null`）
  - `encodeGhost(lap) -> string`、`decodeGhost(str) -> lap | null`（含版本號；位置與四元數量化成 int16、base64）
  - `poseAt(lap, t, out) -> boolean`（`out = { p, q }`；`t < 0` 或 `t > time` 回 `false`）
  - `ghostTrace(lap, track) -> Float32Array`（與 `Race` 的 `lapTrace` 同格式，每 10 公尺的秒數）
  - `class GhostStore { constructor(storage, trackId); best; ghost; submit(lap, time) -> { record, ghost } }`，鍵 `apex-formula-best-<id>`、`apex-formula-ghost-<id>`；`apex` 沒有新鍵時讀舊鍵 `apex-formula-best`。
  - `Race`：屬性 `ghost`（lap 或 null，建構後指定）、`ghostTime`（本圈經過秒數，還沒過線為 −1）；回呼 `onGhostLap(lap, time)` 只在計時賽觸發；`liveDelta` 有幽靈車時跟幽靈車比。

- [ ] **Step 1：寫失敗的測試** `ghost-test.mjs`（用 AI 在兩條賽道各跑 2 圈計時賽）：
```js
// 重播誤差：錄製時另存每步的真實位置
check(maxError < 0.5, '重播位置誤差 < 0.5 公尺');            // 編碼、解碼之後再比
check(encodeGhost(lap).length < 40000, '一圈約 30 KB');
check(['', 'x', '{}', enc.slice(0, 50), enc.replace(/^./, '9')].every((s) => decodeGhost(s) === null), '壞資料回 null');
check(poseAt(lap, -0.01, o) === false && poseAt(lap, lap.time + 0.01, o) === false);
// GhostStore：舊紀錄 71.604 → best 71.604、ghost null；交 73 秒 → { record:false, ghost:true }；交 72 → ghost 換掉；交 71 → { record:true, ghost:true }
// 兩條賽道互不影響；setItem 丟錯時 submit 不丟錯、這次開啟期間仍有 ghost
// 倒車過線再前進：st.lapsDone 不增加、bestLap 不變、不觸發 onGhostLap；之後完整跑一圈照常計
// 出界、呼叫 resetCarToTrack 的圈：照常觸發 onGhostLap
// 正式比賽不觸發 onGhostLap；有 ghost 時同一圈重跑，liveDelta 全程 |值| < 0.05
```
- [ ] **Step 2：** Run `node racing/web/test/ghost-test.mjs`，Expected: 找不到 `ghost.js`
- [ ] **Step 3：** 實作。倒車過線：`backwards` 時標記該車，下一次過線只開新圈、不計時；所有車輛都適用。
- [ ] **Step 4：** 重跑，加上 `physics-test.mjs 6`，Expected: 全部通過、圈速輸出不變。Commit。

### Task 6：幽靈車的畫面與介面

**Files:**
- Create: `racing/web/js/ghostview.js`
- Modify: `racing/web/js/main.js`、`racing/web/js/menu.js`、`racing/web/index.html`、`racing/web/test/menu-test.mjs`
- Test: `racing/web/test/ghost-ui.cjs`

**Interfaces:**
- Consumes: Task 5 全部。
- Produces: `class GhostView { constructor(template, team); root; update(pose | null, playerPos); dispose() }`；`ghostOpacity(d) -> 0..0.4`（d ≤ 2 公尺為 0，≥ 6 公尺為 0.4，中間平滑；放在 `ghost.js` 供 Node 測試）；`settings.ghost`（預設 `true`）；`#opt-ghost`。

- [ ] **Step 1：寫失敗的測試**。`ghost-test.mjs` 加 `ghostOpacity`；`menu-test.mjs` 的清單加 `ghost`；`ghost-ui.cjs`（gated clock，先把合成的 lap 寫進 localStorage）：計時賽過線後場景只有一個 `Ghost` 且位置等於 `poseAt`；過線前與播完後 `visible === false`；不投影、不在 `race.cars` 裡；換車隊、重新開始、回主選單各一次後仍只有一個；關掉設定後沒有；正式比賽沒有；重新整理後還在；跑完更快的一圈顯示 `新的幽靈車`；繪製次數比沒有幽靈車最多多 4。
- [ ] **Step 2：** 執行三個測試，Expected: 新項目 FAIL
- [ ] **Step 3：** 實作：用 `CarLOD` 網格、錄下那圈時的車隊（`lap.team`）主色調淡；先只寫深度再半透明，避免看到內部零件；接在 `veg.userData.update` 附近更新。`main.js` 的 `bestLapRecord` 全部改用 `GhostStore`；正式比賽不再存紀錄。設定文字：「幽靈車」「計時賽時顯示你的最快圈」。
- [ ] **Step 4：** 重跑，加 `menu-ui.cjs`（設定項目數改成 12），Expected: 全部通過。追車與座艙視角各截一張，確認靠近時不擋視線。Commit。

### Task 7：傾斜轉向的計算與感應器狀態

**Files:**
- Create: `racing/web/js/tilt.js`
- Test: `racing/web/test/tilt-test.mjs`

**Interfaces:**
- Produces:
  - `tiltAngle(beta, gamma, screenAngle) -> 度`（右轉為正）
  - `tiltSteer(deg, sens = 1) -> −1..1`（死區 1.5 度，`30 / sens` 度打滿，中間線性）
  - `class TiltSensor { constructor({ win, claude, now }); state: 'off'|'waiting'|'on'|'denied'|'silent'; sens; steer; start(): Promise<state>; stop(); tick(active); onChange }`

重力方向（裝置座標，朝上）：`u = (−cosβ·sinγ, sinβ, cosβ·cosγ)`；螢幕右方分量 `x = u.x·cosθ − u.y·sinθ`；角度 = `asin(−x)`。

- [ ] **Step 1：寫失敗的測試** `tilt-test.mjs`：
```js
near(tiltAngle(90, 0, 0), 0);    near(tiltAngle(0, 30, 0), 30);        // 直拿：立著＝直走；右側往下 30 度
near(tiltAngle(0, -90, 90), 0);  near(tiltAngle(30, -90, 90), 30);     // 橫拿（頂端朝左）
near(tiltAngle(0, 90, 270), 0);  near(tiltAngle(-30, 90, 270), 30);    // 橫拿（頂端朝右）
near(tiltAngle(0, 0, 90), 0);                                          // 平放在桌上
check(tiltSteer(1) === 0 && tiltSteer(30) === 1 && tiltSteer(-30) === -1 && tiltSteer(15, 2) === 1 && tiltSteer(45, 0.5) < 1);
// TiltSensor（假的 window、時鐘）：
// 拒絕權限 → 'denied'；1 秒沒有事件 → 'silent'；事件值是 null（桌機）→ 'silent'
// 有 deviceorientation 後只剩 devicemotion 持續送（手機拿穩）5 秒 → 仍是 'on'
// 兩種事件都停 1 秒且 tick(true) → 'silent'、steer 0、onChange 呼叫一次；tick(false)（暫停、切走）10 秒 → 仍是 'on'
// 'silent' 之後事件恢復 → 回到 'on'
// claude.use('permissions') 回 null、丟錯、或 1 秒沒回應 → 照樣繼續用瀏覽器的權限；iOS 的 requestPermission 在 start() 的同一個呼叫堆疊內被呼叫
```
- [ ] **Step 2：** Run `node racing/web/test/tilt-test.mjs`，Expected: 找不到 `tilt.js`
- [ ] **Step 3：** 實作。`steer` 用 60 毫秒的一階平滑。`DeviceMotionEvent` 與 `DeviceOrientationEvent` 有 `requestPermission` 的都要呼叫，並在任何 `await` 之前。
- [ ] **Step 4：** 重跑，Expected: `全部通過`。Commit。

### Task 8：手機操作介面

**Files:**
- Modify: `racing/web/js/input.js`、`racing/web/js/main.js`、`racing/web/js/menu.js`、`racing/web/index.html`、`racing/web/css/style.css`、`racing/web/test/menu-test.mjs`
- Test: `racing/web/test/tilt-ui.cjs`

**Interfaces:**
- Consumes: Task 7 的 `TiltSensor`、`tiltSteer`。
- Produces: `settings.touchSteer`（`'buttons'` 預設／`'tilt'`）、`settings.tiltSens`（1）；`Input.tilt = null | TiltSensor`；`#group-phone`、`#opt-touchSteer`、`#opt-tiltsens`、`#phone-note`；`#touch.tilt` class。

- [ ] **Step 1：寫失敗的測試** `tilt-ui.cjs`（Playwright 觸控裝置 844×390，用合成事件）：桌機看不到「手機」組，手機看得到；預設左右按鈕在；選「傾斜手機」並持續送事件 → 開賽後左右按鈕隱藏、煞車在左半邊、油門在右半邊，三個按鈕不重疊；右傾 30 度時 `race.player.driver` 的轉向 > 0.9、放平為 0，`digitalInput === false`；按住油門時油門為 1；停止送事件 1 秒 → 左右按鈕回來並顯示訊息；完全沒有事件時選「傾斜手機」→ 選項跳回「按鈕」並顯示 `#phone-note`；重新載入後選擇還在，按「正式比賽」就啟動感應器；390×844 也不重疊。
- [ ] **Step 2：** 執行，Expected: 找不到 `#group-phone`
- [ ] **Step 3：** 實作。`Input.axes()`：傾斜為 `'on'` 時 `analog = true`，轉向取傾斜值，油門煞車用觸控按鈕並保留原本的按壓平滑。啟動感應器只在點選選項、開始比賽、繼續比賽這三種點按內。文字：
  - 選項說明「像握方向盤一樣左右轉動手機」；靈敏度說明「越高，微微傾斜就轉越多」
  - 收不到資料：「這裡讀不到手機的感應器，已改回按鈕。請用 Safari 或 Chrome 開遊戲連結。」
  - 拒絕權限：「沒有取得感應器權限，已改回按鈕。」
- [ ] **Step 4：** 重跑，加 `menu-ui.cjs`、`menu-test.mjs`（清單加 `touchSteer`、`tiltsens`），Expected: 全部通過。Commit。

### Task 9：文件、整合驗證、更新線上版

**Files:**
- Modify: `racing/README.md`、`racing/web/index.html`（操作方式頁尾）、`.github/workflows/racing-web.yml`

- [ ] **Step 1：** 操作方式表加「手機」說明；頁尾加「Spielberg 路線：TUMFTM、© OpenStreetMap contributors；地形：Terrain Tiles」。README 更新賽道、幽靈車、傾斜轉向、測試清單、「限制」一節（傾斜在 Claude App 內不能用；沒有在實體手機測過）。CI 加 `track-test`、`ghost-test`、`tilt-test`，以及物理、操控、設施測試的 `--track=spielberg`。
- [ ] **Step 2：** 全部 Node 測試並行跑一次，再跑瀏覽器測試（`menu-ui`、`ghost-ui`、`tilt-ui`、`menu-audio`、`wheel-normals`、`drawcalls` × 2 條賽道），以及三種畫質 × 兩條賽道從選單起步加速。Expected: 全部通過、沒有頁面錯誤。
- [ ] **Step 3：** 在 `sandbox="allow-scripts allow-same-origin"` 的 iframe 裡測換賽道與重新載入（模擬 claude.ai 的頁框）。Expected: 換得過去，紀錄還在。
- [ ] **Step 4：** Commit、`git push -u origin 寫實賽車遊戲`，等 CI 成功。
- [ ] **Step 5：** 更新線上頁面 `3225ce73-fbae-40fa-a433-1cadfacea7fe`：先 `declare_capabilities` 宣告 `{motion: {}}`，再用 `publish_files` 更新改過的檔案（`base_version` 取當下版本，其他檔案保留）。如果宣告後需要較新的執行版本，照工具回覆設定，並確認頁面仍能載入。
- [ ] **Step 6：** 回報使用者：請在手機的 Safari 或 Chrome 試傾斜手感、在 claude.ai 實際換一次賽道，並提供按 F 看到的 fps。
