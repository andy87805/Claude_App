# 青空排球 第一部分：可玩的遊戲本體 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在本機瀏覽器上可以和電腦打 1v1／2v2／3v3 排球，操作、規則、電腦 AI、賽璐璐畫面都到位，角色先用程式產生的原創替代模型。

**Architecture:** `volley/src/sim/` 是不依賴 Three.js 的純邏輯比賽模擬，以 60 Hz 固定步長運算、用種子亂數，所有球員（真人、電腦）都只送 `Command` 給模擬。`volley/src/render/` 讀模擬狀態畫圖；`volley/src/input/`、`volley/src/ai/` 產生 `Command`。這樣第二部分換 VRM 角色、未來加連線都不必動模擬。

**Tech Stack:** Three.js 0.186.1（`three/webgpu` 的 WebGPURenderer，自動退回 WebGL2；TSL 後製泛光）、純 ES 模組不打包、`node --test` 單元測試、Playwright（容器已預裝）做瀏覽器煙霧測試、Windows PowerShell 本機伺服器。

**Spec:** `docs/superpowers/specs/2026-12-15-volleyball-game-design.md`

**範圍說明：** 設計文件拆成兩份計畫。本計畫是第一部分（遊戲本體，用替代模型）。第二部分（VRoid 角色重新上色與球衣、Mixamo 動作重新對應、選角畫面、載入自訂角色、角色描邊與動作特效細修）等使用者上傳素材後另寫計畫。

## Global Constraints

- 所有遊戲檔案都在 `volley/`；不得修改 `web/`、`.github/workflows/pages.yml`、`mediaconv/`。
- 不從 CDN 載入任何東西：套件放 `volley/vendor/` 並鎖定版本（three 0.186.1）。
- 只在本機遊玩：`volley/開始遊戲.cmd` 雙擊啟動，伺服器只聽 `localhost`。
- 角色、隊名、隊徽全部原創：隊伍「朝霧」（綠白，主色 `#2f9e6b`）、「紫電」（紫金，主色 `#7a46c2`、副色 `#ffd23d`）。不得出現任何現有作品的角色或《just volleyball》的名稱、美術、介面。
- 場地 9×18 公尺（x ∈ [-9, 9] 為長邊、網在 x = 0；z ∈ [-4.5, 4.5]），女子網高 2.24 公尺，y 朝上。隊伍 0 在 x < 0，隊伍 1 在 x > 0。
- 規則：每邊最多三次觸球（攔網不算），同一人不可連續觸球（攔網後可再觸球），觸網、出界、從標誌桿外過網都失分，每球得分；預設一局 15 分、領先 2 分；「標準」格式為 25 分三戰兩勝、決勝局 15 分。
- 操作：WASD 移動、Shift 衝刺（耗體力）、滑鼠游標瞄準（游標射線打到地面的點）、左鍵擊球（球低＝接球、球在頭上＝舉球、人在空中＝扣球）、空白鍵起跳（網前起跳＝攔網）、右鍵魚躍、發球按住左鍵蓄力放開發出。
- 介面文字一律繁體中文。程式註解用繁體中文（與現有專案一致）。
- 測試：`cd volley && npm test`（即 `node --test tests/`）。commit 訊息以「排球遊戲：」開頭，結尾附上 session 規定的 Co-Authored-By 與 Claude-Session 兩行。
- 效能目標：一般筆電 60 fps。

## Review Focus

1. **高速扣球穿網**：球一步可移動 0.4 公尺以上，網是薄平面；球必須用「這一步前後位置」判斷是否穿越 x = 0，不能穿過網子。→ Task 2 `ball does not tunnel through the net at 30 m/s`。
2. **沒有 WebGPU 的瀏覽器**（Firefox 舊版、無頭 Chromium）：要自動退回 WebGL2 並正常顯示，不可白屏。→ Task 1、8 的 Playwright 煙霧測試在無 WebGPU 的無頭瀏覽器上跑，並斷言沒有 console error。
3. **切換視窗或卡頓後回來**（一幀 2 秒）：固定步長累加器每幀最多跑 5 步，不能一次狂跑幾百步或讓球瞬移。→ Task 6 `advanceFixed clamps to 5 steps`。
4. **不該擊球的時候按左鍵**（球在對面、死球、對手持球）：直接忽略，不能判犯規也不能把球打回來。→ Task 6 `hit pressed while ball is on the other side is ignored`。
5. **體力用完**：不能再衝刺或魚躍，體力不會變負數。→ Task 5 `no sprint or dive with empty stamina`。

---

## File Structure

```
volley/
  package.json              {"type":"module","private":true,"scripts":{"test":"node --test tests/"}}
  index.html                畫布、HUD/選單 DOM、import map（three → ./vendor/three/…）
  開始遊戲.cmd               雙擊：呼叫 tools/serve.ps1
  README.md                 怎麼開、怎麼玩、素材授權表
  tools/serve.ps1           PowerShell HttpListener，localhost:8765，開瀏覽器
  tools/vendor.sh           npm pack three@0.186.1 → 複製需要的檔案到 vendor/
  tools/smoke.mjs           Playwright：開頁面、截圖、收集 console error
  vendor/three/             three.webgpu.js、three.tsl.js、three.core.js、addons 需要的檔、LICENSE
  src/sim/constants.js      所有數值常數
  src/sim/vec.js            小型向量工具（純物件 {x,y,z}）
  src/sim/rng.js            mulberry32 種子亂數
  src/sim/ball.js           球的物理、落點預測、網與標誌桿
  src/sim/hit.js            觸球判定、時機評價、擊球速度求解
  src/sim/rules.js          觸球次數、犯規、得分、局與比賽
  src/sim/player.js         移動、衝刺、體力、起跳、魚躍
  src/sim/match.js          整場比賽狀態機、發球流程、事件、固定步長
  src/ai/ai.js              電腦球員決策
  src/input/keyboard-mouse.js
  src/render/scene.js       渲染器、體育館、場地、網、燈光、卡通材質、泛光
  src/render/toon.js        卡通材質與描邊工具
  src/render/characters.js  原創替代角色（程式產生）與姿勢
  src/render/camera.js      跟隨鏡頭
  src/render/effects.js     落點圈、速度線、效果字、慢動作
  src/ui/hud.js             比分、局數、體力條、時機評價
  src/ui/menu.js            模式／難度／格式／隊伍選單、結算畫面
  src/main.js               主迴圈：固定步長模擬＋插值畫面
  tests/*.test.js
```

## 共用資料形狀（所有 Task 都用這些名稱）

```js
// Vec3: { x, y, z }（公尺）
// Command（每位球員每一步一個）:
{ move: { x, z },        // 世界座標方向，長度 0~1
  sprint: false, jump: false /* 按下那一步為 true */,
  hit: false /* 按下那一步 */, hitHeld: false /* 發球蓄力用 */,
  dive: false /* 按下那一步 */, aim: { x, z } /* 地面瞄準點 */ }
// Ball: { pos: Vec3, vel: Vec3 }
// Player: { id, team: 0|1, number, isHuman, pos: Vec3, vel: Vec3, facing /* 弧度 */,
//           onGround, stamina, state: 'idle'|'run'|'jump'|'dive'|'down'|'serve', stateTime,
//           hitKind /* 最近一次擊球種類，畫面用 */, hitTime, serveCharge /* 0~1 */ }
// MatchConfig: { mode: '1v1'|'2v2'|'3v3', difficulty: 'easy'|'normal'|'hard',
//                format: 'quick'|'standard', humanTeam: 0|1, seed: number }
// 事件 Event: {type:'hit', playerId, kind:'serve'|'receive'|'set'|'spike'|'block', quality}
//            {type:'point', team, reason:'in'|'out'|'net'|'antenna'|'four-hits'|'double-contact'}
//            {type:'set-end', winner} {type:'match-end', winner} {type:'serve-ready', playerId}
```

---

### Task 1: 專案骨架、套件、本機啟動器、煙霧測試

**Files:**
- Create: `volley/package.json`, `volley/index.html`, `volley/src/main.js`（暫時只畫一個旋轉方塊）, `volley/tools/vendor.sh`, `volley/vendor/three/*`, `volley/tools/serve.ps1`, `volley/開始遊戲.cmd`, `volley/tools/smoke.mjs`, `volley/tests/sanity.test.js`

**Interfaces:**
- Produces: import map 名稱 `three`（→ `./vendor/three/three.webgpu.js`）、`three/tsl`（→ `./vendor/three/three.tsl.js`）、`three/addons/`（→ `./vendor/three/addons/`）。`node tools/smoke.mjs [輸出截圖路徑]`：自己用 `python3 -m http.server` 起伺服器，開 `http://localhost:<port>/index.html`，等 `window.__volleyReady === true`，截圖，console error 數不為 0 時以非 0 結束碼退出並印出錯誤。

- [ ] **Step 1:** 寫 `tools/vendor.sh`：在暫存資料夾 `npm pack three@0.186.1`，解開後複製 `build/three.webgpu.js`、`build/three.tsl.js`、`build/three.core.js`、`LICENSE`，以及 `examples/jsm/tsl/display/BloomNode.js` 和它 import 到的 addons 檔（保持 `addons/` 下的相對路徑）到 `vendor/three/`。執行它。
- [ ] **Step 2:** 寫 `tests/sanity.test.js`（`assert.equal(1+1, 2)`）與 `package.json`；`cd volley && npm test` → PASS。
- [ ] **Step 3:** 寫 `index.html`（全螢幕 `<canvas id="game">`、`<div id="ui">`、import map）與 `src/main.js`：`new WebGPURenderer({ antialias: true })`、`await renderer.init()`，畫一個 `MeshToonMaterial` 方塊，第一次 render 後設 `window.__volleyReady = true`，並在 `#ui` 顯示目前後端（`renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2'`）。
- [ ] **Step 4:** 寫 `tools/smoke.mjs`，執行 `node volley/tools/smoke.mjs /tmp/…/t1.png`。Expected：結束碼 0、截圖看得到方塊（無頭 Chromium 多半走 WebGL2，這正是 Review Focus 2 要的路徑）。
- [ ] **Step 5:** 寫 `tools/serve.ps1`：`System.Net.HttpListener` 聽 `http://localhost:8765/`，根目錄為腳本上一層的 `volley/`；MIME 對照至少 `.html .js .mjs .css .json .png .jpg .webp .glb .vrm(model/gltf-binary) .fbx(application/octet-stream) .wasm`；拒絕含 `..` 的路徑；啟動後 `Start-Process http://localhost:8765/`；埠被佔用時改試 8766~8770。`開始遊戲.cmd`：`powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\serve.ps1"`（檔案存成 UTF-8 with BOM 以免中文亂碼；`.cmd` 內只放 ASCII）。容器沒有 Windows：若能 `apt-get install powershell` 或下載 pwsh，就用 pwsh 跑 serve.ps1 並 `curl` 一個 `.js` 檢查 MIME；否則在 commit 訊息註明「未在 Windows 實測」。
- [ ] **Step 6:** Commit `排球遊戲：專案骨架、three 0.186.1、本機啟動器`。

### Task 2: 球的物理（`sim/constants.js`、`vec.js`、`rng.js`、`ball.js`）

**Files:** Create `volley/src/sim/{constants,vec,rng,ball}.js`; Test `volley/tests/ball.test.js`

**Interfaces:**
- Produces（`constants.js`，具名匯出）：`FIXED_DT = 1/60`, `GRAVITY = 9.81`, `BALL_RADIUS = 0.105`, `AIR_DRAG = 0.05`（速度乘 `1 - AIR_DRAG*dt`）, `COURT_HALF_LEN = 9`, `COURT_HALF_WID = 4.5`, `NET_HEIGHT = 2.24`, `ATTACK_LINE = 3`, `NET_BOUNCE = 0.3`。
- Produces：`rng.js` `createRng(seed) → () => number`（[0,1)，mulberry32）。`vec.js` `v3(x,y,z)`, `add`, `sub`, `scale`, `len`, `lenXZ`, `clone`（都回傳新物件）。
- Produces（`ball.js`）：`createBall(pos: Vec3) → Ball`；`stepBall(ball, dt) → { crossedNet: {z, toTeam}|null, hitNet: boolean, landed: {x, z}|null }`（就地修改 ball）；`predictLanding(ball, maxT = 6) → { x, z, t } | null`（不修改 ball，複製後反覆 `stepBall`）；`isIn(x, z) → boolean`（壓線算界內：`|x| <= 9 + BALL_RADIUS && |z| <= 4.5 + BALL_RADIUS`）。
- 穿網判定：這一步前後 x 正負號不同時，用線性內插求穿越點的 y、z；`|z| > COURT_HALF_WID` → 回報 `crossedNet` 並帶 z（由 rules 判標誌桿犯規）；`y - BALL_RADIUS < NET_HEIGHT` → 撞網：x 拉回原側、`vel.x *= -NET_BOUNCE`、`hitNet = true`；否則回報 `crossedNet.toTeam`（進入 x>0 為隊伍 1）。

- [ ] **Step 1: 寫失敗測試** `tests/ball.test.js`：
  - `free fall lands after ~sqrt(2h/g)`：從 (−5, 3, 0) 靜止落下，反覆 `stepBall`，`landed` 出現時的時間 ≈ 0.78 s（±0.03）。
  - `predictLanding matches stepping`：給斜拋初速，`predictLanding` 的 x、z 與實際逐步模擬落點差 < 0.01。
  - `ball does not tunnel through the net at 30 m/s`：從 (−0.3, 1.5, 0) 以 vel (30, 0, 0) 走一步 → `hitNet === true`、`pos.x < 0`。
  - `ball over the net crosses`：從 (−0.3, 3.0, 0) vel (10,0,0) → `crossedNet.toTeam === 1`。
  - `line ball is in`：`isIn(9.05, 0) === true`、`isIn(9.2, 0) === false`。
- [ ] **Step 2:** `cd volley && npm test` → FAIL（模組不存在）。
- [ ] **Step 3:** 實作上述檔案。
- [ ] **Step 4:** `npm test` → PASS。
- [ ] **Step 5:** Commit `排球遊戲：球的物理與落點預測`。

### Task 3: 觸球與擊球（`sim/hit.js`）

**Files:** Create `volley/src/sim/hit.js`; Test `volley/tests/hit.test.js`

**Interfaces:**
- Consumes：Task 2 的常數與 vec。
- Produces（加到 `constants.js`）：`REACH = 1.1`（水平觸球距離）, `SET_HEIGHT = 1.6`（站著時球高於此＝舉球）, `HEAD_TOP = 1.7`（站立時頭頂高度）, `ARM_REACH_UP = 1.0`（頭頂以上手搆得到的高度）, `RECEIVE_APEX = 4.5`, `SET_APEX = 4.0`, `SPIKE_SPEED = [16, 26]`（依 quality 內插）, `SERVE_SPEED = [11, 20]`, `HIT_ERROR = { receive: 2.5, set: 1.5, spike: 2.0, serve: 2.0 }`（quality 0 時的最大落點誤差，公尺）。
- Produces（`hit.js`）：
  - `classifyContact(player, ball, isNearNet) → 'receive'|'set'|'spike'|'block'|null`：水平距離 > `REACH` → null；空中且 `isNearNet`（|x| < 1.0）且球在網上方 → `'block'`；空中且球高在 [`player.pos.y + HEAD_TOP`, `player.pos.y + HEAD_TOP + ARM_REACH_UP`] → `'spike'`；站著且球高 ≥ `SET_HEIGHT` → `'set'`；否則 `'receive'`。
  - `contactQuality(player, ball, kind) → number`（0~1）：`1 - 水平距離/REACH` 與「球高離該動作理想高度（receive 0.9、set 2.2、spike 頭頂＋0.6）的差」各占一半。
  - `solveArc(from, to, apexY) → Vec3`：忽略空氣阻力的拋物線，最高點為 `apexY`（若 `apexY <= from.y` 則用 `from.y + 0.5`）。
  - `solveDrive(from, to, speed) → Vec3`：飛行時間 `t = 水平距離/speed`，垂直速度補重力。
  - `resolveHit(player, ball, kind, aim, quality, rng) → Vec3`：在 `aim` 周圍加上 `(1 - quality) * HIT_ERROR[kind]` 半徑內的隨機誤差，`receive`/`set` 用 `solveArc`，`spike`/`serve` 用 `solveDrive`（speed 依 quality 在範圍內內插），`block` 回傳把球往對方場地壓下的速度（`vel.x` 反向、`vel.y = -2`）。

- [ ] **Step 1: 寫失敗測試** `tests/hit.test.js`：
  - `solveArc reaches target`：(−6, 1, 0) → (−1, 0.105, 1)、apex 4.5，以 AIR_DRAG=0 模擬（測試內自己積分）落點誤差 < 0.05，最高點 ≈ 4.5（±0.05）。
  - `solveDrive reaches target`：從網前 (−0.5, 3.0, 0) 打向 (6, 0.105, 2)，speed 20，落點誤差 < 0.05。
  - `classify`：站著、球在 1.0 m → `'receive'`；站著、球在 2.0 m → `'set'`；空中（pos.y 0.8）、球在 3.2 m → `'spike'`；空中、|x| 0.4、球在網上方 → `'block'`；水平 1.5 m → `null`。
  - `perfect contact has no error`：quality 1 時 `resolveHit` 的落點 = aim（±0.05）。
- [ ] **Step 2:** `npm test` → FAIL。
- [ ] **Step 3:** 實作 `hit.js`、補常數。
- [ ] **Step 4:** `npm test` → PASS。
- [ ] **Step 5:** Commit `排球遊戲：觸球判定與擊球軌跡`。

### Task 4: 規則與計分（`sim/rules.js`）

**Files:** Create `volley/src/sim/rules.js`; Test `volley/tests/rules.test.js`

**Interfaces:**
- Produces：
  - `createRally(servingTeam) → Rally`（`{ possession: team, touches: 0, lastToucherId: null, lastTeam: servingTeam, blockTouched: false }`）。
  - `registerTouch(rally, player, kind) → { fault: null|'four-hits'|'double-contact' }`：`block` 不計次數、也不算連續觸球的「上一個人」；換邊觸球時 `touches` 重設。
  - `registerNetCross(rally, z, toTeam) → { fault: null|'antenna' }`：`|z| > 4.5` → `'antenna'`；否則 `possession = toTeam`、`touches = 0`。
  - `judgeLanding(rally, x, z) → { winner: 0|1, reason: 'in'|'out' }`：界內 → 落在哪邊、另一隊得分；界外 → 最後觸球隊伍的對手得分。
  - `faultWinner(rally, faultingTeam) → 0|1`（另一隊）。
  - `createScore(format) → Score`（`{ points:[0,0], sets:[0,0], setIndex:0, format }`）；`awardPoint(score, team) → { setWon: null|0|1, matchWon: null|0|1 }`：quick＝一局 15 分領先 2；standard＝25 分、三戰兩勝、第三局 15 分；局結束時 points 歸零、setIndex+1。

- [ ] **Step 1: 寫失敗測試** `tests/rules.test.js`：
  - `fourth touch is a fault`、`same player twice is double-contact`、`block does not count and blocker may touch again`、`crossing resets touches`、`crossing outside antenna is a fault`。
  - `ball landing in on team 1 side gives team 0 the point`、`ball landing out gives point to the team that did not touch last`。
  - `quick: 15-13 wins, 15-14 does not, 17-15 wins`；`standard: 25-23 wins set, match is best of three, third set ends at 15`。
- [ ] **Step 2:** `npm test` → FAIL。
- [ ] **Step 3:** 實作 `rules.js`。
- [ ] **Step 4:** `npm test` → PASS。
- [ ] **Step 5:** Commit `排球遊戲：觸球規則與計分`。

### Task 5: 球員移動（`sim/player.js`）

**Files:** Create `volley/src/sim/player.js`; Test `volley/tests/player.test.js`

**Interfaces:**
- Produces（加到 `constants.js`）：`RUN_SPEED = 4.5`, `SPRINT_SPEED = 7.0`, `ACCEL = 30`, `STAMINA_MAX = 100`, `SPRINT_COST = 22`（每秒）, `STAMINA_REGEN = 12`（每秒，沒衝刺且在地上時）, `JUMP_SPEED = 4.2`, `DIVE_COST = 30`, `DIVE_SPEED = 6.5`, `DIVE_TIME = 0.45`, `DOWN_TIME = 0.9`。
- Produces：`createPlayer({ id, team, number, isHuman, pos }) → Player`；`stepPlayer(p, cmd, dt) → void`：
  - 在地上才接受移動、起跳、魚躍；`state` 為 `'dive'`／`'down'` 時忽略輸入。
  - 體力 < `SPRINT_COST*dt` 時不能衝刺；體力 < `DIVE_COST` 時不能魚躍；體力夾在 [0, MAX]。
  - 魚躍：朝 `cmd.move`（若為零則朝 `facing`）以 `DIVE_SPEED` 衝 `DIVE_TIME` 秒，然後 `'down'` 持續 `DOWN_TIME`。
  - 不能越過網：隊伍 0 的 `pos.x <= -0.2`、隊伍 1 的 `pos.x >= 0.2`；可以跑出場外到 `|x| <= 12`、`|z| <= 7`。
  - `facing` 朝移動方向轉。

- [ ] **Step 1: 寫失敗測試** `tests/player.test.js`：`runs at RUN_SPEED`、`sprint is faster and drains stamina`、`no sprint or dive with empty stamina`（體力 0 時衝刺速度＝跑步速度、`dive` 不進入 `'dive'` 且體力仍 ≥ 0）、`jump lands back on ground`、`dive then down then idle`、`cannot cross the net`。
- [ ] **Step 2:** `npm test` → FAIL。
- [ ] **Step 3:** 實作 `player.js`、補常數。
- [ ] **Step 4:** `npm test` → PASS。
- [ ] **Step 5:** Commit `排球遊戲：球員移動、衝刺、起跳、魚躍`。

### Task 6: 比賽狀態機（`sim/match.js`）

**Files:** Create `volley/src/sim/match.js`; Test `volley/tests/match.test.js`

**Interfaces:**
- Consumes：Task 2~5 全部。
- Produces：
  - `createMatch(config: MatchConfig) → Match`：依 mode 建立每隊 1/2/3 人（id `'t0p0'`、`'t0p1'`…），人類是 `humanTeam` 的第 0 位，背號：朝霧 7、4、10；紫電 3、8、11。初始站位依人數平均分散在己方半場。`serveOrder[team]` 為該隊 id 陣列。
  - `stepMatch(m, commands: Record<id, Command>, dt = FIXED_DT) → void`；`takeEvents(m) → Event[]`（取出並清空）。
  - 階段 `m.phase`：`'pre-serve'`（1 秒，發球員就位於底線後 x = ±9.6）→ `'serving'`（發球員按住 `hitHeld` 蓄力，`serveCharge` 每秒 +1 封頂 1；放開時用 `resolveHit(…, 'serve', aim, quality=serveCharge, rng)`，球從發球員頭上 2.4 m 出手；有 `jump` 時為跳發：出手點 3.0 m、速度 ×1.15）→ `'rally'` → `'point-pause'`（2 秒，發出 point 事件後）→ 下一球或 `'match-over'`。
  - 擊球：球員 `cmd.hit` 為 true 時開一個 0.25 秒的緩衝；緩衝內第一個 `classifyContact` 非 null 的步驟觸球。只有在 `phase === 'rally'` 且球目前在自己這側（`possession === team`，或 kind 為 `'block'`）時才可能觸球，否則忽略（不犯規）。
  - 觸網：空中球員 `|pos.x| < 0.25` 且 `pos.y > 0` → 犯規 `'net'`。
  - 換發球：得分隊伍若不是發球隊，`serveIdx[team]` 前進一位。
  - `advanceFixed(acc, frameDt, step) → acc`：`acc += min(frameDt, 0.25)`；最多呼叫 `step()` 5 次，每次 `acc -= FIXED_DT`；超過 5 次時把 `acc` 夾到 `< FIXED_DT`。
- 亂數一律用 `m.rng = createRng(config.seed)`，同一種子、同一串指令要得到完全相同的結果（未來連線用）。

- [ ] **Step 1: 寫失敗測試** `tests/match.test.js`：
  - `serve that lands untouched in the other court scores for the server`：1v1，發球員對準 (6, 0, 0) 蓄滿力放開，其他人不動，跑到 `point` 事件 → `team === 發球隊`、`reason === 'in'`。
  - `hit pressed while ball is on the other side is ignored`：rally 中球在對面，對這邊球員送 `hit` → 沒有 `hit` 事件、沒有犯規。
  - `deterministic`：兩場同種子、同指令序列跑 600 步，`ball.pos` 完全相等。
  - `advanceFixed clamps to 5 steps`：`frameDt = 2` → `step` 只被呼叫 5 次，回傳 `acc < FIXED_DT`。
  - `side-out rotates the server`：讓接發球隊得分兩次，`serveOrder` 前進且發球員換人。
- [ ] **Step 2:** `npm test` → FAIL。
- [ ] **Step 3:** 實作 `match.js`。
- [ ] **Step 4:** `npm test` → PASS。
- [ ] **Step 5:** Commit `排球遊戲：比賽流程、發球、固定步長`。

### Task 7: 電腦 AI（`ai/ai.js`）

**Files:** Create `volley/src/ai/ai.js`; Test `volley/tests/ai.test.js`

**Interfaces:**
- Consumes：`predictLanding`、`classifyContact`、Match 狀態。
- Produces：`DIFFICULTY = { easy: { reaction: 0.45, aimError: 1.5, perfectChance: 0.15 }, normal: { reaction: 0.25, aimError: 0.8, perfectChance: 0.35 }, hard: { reaction: 0.12, aimError: 0.3, perfectChance: 0.6 } }`；`createBrain(playerId, difficulty) → Brain`；`brainCommand(brain, m) → Command`（亂數用 `m.rng`）。
- 決策（每隊同時只派一人去處理球）：
  - 負責人：球往己方來時，`predictLanding` 落點最近者負責第 1 觸；第 2 觸由隊上「舉球位置」（網前 |x| = 1、z = 0）最近者；第 3 觸由第 2 觸以外最近者。1v1 時全是自己。
  - 移動到落點後方 0.3 m；球進入反應延遲後才開始動；不負責的人回到基本站位。
  - 擊球時機：當 `classifyContact` 非 null 時送 `hit`；扣球：第 3 觸時，球被舉起後在球到達最高點前 0.35 秒送 `jump`，空中再送 `hit`。
  - 瞄準：第 1 觸 → 舉球位置；第 2 觸 → 攻擊位置（網前 1.5 m、z = ±2）；第 3 觸／發球 → 對方場上離對手球員最遠的點（在對方半場 7×5 公尺格點中選），再加 `aimError` 隨機誤差。
  - 攔網：對方攻擊手起跳且自己在網前 1.5 m 內 → 移到對方攻擊手 z、起跳。
  - 發球：輪到自己時蓄力到隨機 0.6~1.0 放開。

- [ ] **Step 1: 寫失敗測試** `tests/ai.test.js`：
  - `AI moves toward the predicted landing`：球飛向 AI 那側，數步後 AI 與落點距離變小。
  - `first touch aims at the setter spot`：攔截 AI 的第 1 觸 `Command.aim` 在 (±1, ·, 0) 附近 1 m 內。
  - `AI vs AI 1v1 hard finishes a quick match`：兩邊都是 hard AI，最多模擬 20 分鐘遊戲時間，出現 `match-end` 事件且過程無例外；並且至少一半的分數來自 `reason: 'in'`（代表 AI 真的在打球而不是一直犯規）。
- [ ] **Step 2:** `npm test` → FAIL。
- [ ] **Step 3:** 實作 `ai.js`。
- [ ] **Step 4:** `npm test` → PASS（AI 對打測試若太弱，調整 AI 而非放寬斷言）。
- [ ] **Step 5:** Commit `排球遊戲：電腦 AI`。

### Task 8: 畫面：體育館、卡通材質、替代角色、鏡頭（AI 對打展示）

**Files:** Create `volley/src/render/{scene,toon,characters,camera}.js`; Modify `volley/src/main.js`

**Interfaces:**
- Produces：
  - `toon.js`：`toonMaterial(color) → MeshToonMaterial`（共用 3 階 gradientMap，`NearestFilter`）；`addOutline(mesh, thickness = 0.02)`（反向外殼：`BackSide` 黑色材質，頂點沿法線外推）。
  - `scene.js`：`async createView(canvas) → { renderer, scene, camera, render(), resize() }`：WebGPURenderer＋`PostProcessing`＋TSL `bloom`（強度 0.4）；體育館：明亮暖色地板（木紋可用 CanvasTexture 畫線）、白色場線、網（半透明網格材質＋白色上緣帶）、柱子、標誌桿（紅白）、牆面與觀眾席的簡單色塊、主光＋半球光＋陰影。
  - `characters.js`：`createCharacter({ team, number, hairColor }) → { root, update(player, ball, dt) }`：由膠囊／球體組成的原創女生角色（約 7 頭身的卡通比例、馬尾或短髮、隊服用隊色並用 CanvasTexture 印背號），全部描邊。`update` 依 `player.state`／`hitKind` 擺姿勢：待機、跑（腿手擺動）、起跳、接球（雙臂前伸低位）、舉球（雙手舉高）、扣球（揮臂）、攔網（雙手上舉）、魚躍（身體水平）、倒地。
  - `camera.js`：`createFollowCamera(camera) → { update(player, team, dt) }`：在人類球員身後 6 m、高 3.2 m，看向網的方向，平滑跟隨。
  - `main.js`：此階段以兩支 AI（normal）打 2v2，用 `advanceFixed` 推進、以前後兩步狀態插值畫面，`window.__volleyReady` 在第一幀後設為 true，`window.__volleyMatch` 暴露目前 Match 供煙霧測試讀取。

- [ ] **Step 1:** 實作上述檔案。
- [ ] **Step 2:** 執行 `node volley/tools/smoke.mjs <scratchpad>/t8.png`。Expected：結束碼 0、無 console error；擴充 smoke 讓它等 10 秒後讀 `window.__volleyMatch.score`，確認比分有變（代表 AI 真的在打）。
- [ ] **Step 3:** 看截圖：場地、網、四名角色、球都看得到，角色有描邊、卡通色階陰影。不對就修。
- [ ] **Step 4:** `npm test` → PASS（模擬沒被改壞）。
- [ ] **Step 5:** Commit `排球遊戲：體育館、卡通材質、替代角色`。

### Task 9: 真人操作、HUD、特效（可以打）

**Files:** Create `volley/src/input/keyboard-mouse.js`, `volley/src/ui/hud.js`, `volley/src/render/effects.js`; Modify `volley/src/main.js`, `volley/index.html`

**Interfaces:**
- Produces：
  - `createInput(canvas) → { sample(camera, player) → Command, dispose() }`：WASD 依鏡頭水平朝向轉成世界方向；滑鼠位置投射到 y = 0 平面得到 `aim`；左鍵按下那一刻 `hit`、按住 `hitHeld`；空白鍵 `jump`；右鍵 `dive`（攔掉 `contextmenu`）；Shift `sprint`；邊緣觸發（edge）只在下一次 `sample` 回報一次。視窗失焦時清空所有按鍵。
  - `createHud(root) → { update(m), flash(text) }`：左上比分（隊名＋分數＋局數）、下方體力條、中間時機評價字（「完美！」「不錯」「勉強」，依 quality ≥ 0.8／≥ 0.5／其餘）、發球時的蓄力條。
  - `createEffects(scene, overlay) → { onEvent(e, m), update(m, dt), timeScale }`：地上落點圈（rally 中顯示 `predictLanding`，紅色虛線圈、隨高度縮放）、扣球速度線（擊球點放射狀線段 0.3 秒淡出）、效果字（DOM 大字「咚！」，扣球 quality ≥ 0.8 時）、慢動作（真人 quality ≥ 0.9 的扣球：`timeScale = 0.3` 持續 0.4 秒真實時間，main 用它縮放 `frameDt`）。
- `main.js`：人類球員（`humanTeam` 第 0 位）用 `createInput`，其他人用 AI；先固定 2v2、normal、quick、朝霧，直到 Task 10 的選單接上。

- [ ] **Step 1:** 實作上述檔案。
- [ ] **Step 2:** 擴充 `smoke.mjs` 加 `--play` 模式：開始後用 Playwright 按住 D 鍵 1 秒、移動滑鼠到畫面中央、按住左鍵 1 秒放開（發球），截圖；斷言人類球員 `pos` 有改變、出現 `hit` 事件（透過 `window.__volleyEvents` 記錄最近 50 筆事件）。
- [ ] **Step 3:** 執行 `node volley/tools/smoke.mjs --play <scratchpad>/t9.png` → 結束碼 0；看截圖確認 HUD、落點圈、體力條都在。
- [ ] **Step 4:** Commit `排球遊戲：真人操作、HUD、擊球特效`。

### Task 10: 選單、結算、說明文件

**Files:** Create `volley/src/ui/menu.js`, `volley/README.md`; Modify `volley/src/main.js`, `volley/index.html`

**Interfaces:**
- Produces：`showMenu(root) → Promise<MatchConfig>`：標題「青空排球」、模式（1v1／2v2／3v3，預設 2v2）、難度（簡單／普通／困難，預設普通）、賽制（快速：一局 15 分／標準：25 分三戰兩勝）、隊伍（朝霧／紫電）、「開始比賽」；上次選擇記在 `localStorage`（讀寫包 try/catch）。`showResult(root, m) → Promise<'again'|'menu'>`：勝負、各局比分、「再來一場」「回選單」。按 Esc 暫停並顯示「繼續／回選單」。
- `main.js`：選單 → 比賽 → 結算的流程；`seed` 用 `Date.now()`。選單畫面背景是 AI 對打展示（沿用 Task 8）。
- `README.md`：怎麼開（Windows 雙擊 `開始遊戲.cmd`；Mac/Linux `cd volley && python3 -m http.server 8765` 後開 `http://localhost:8765`）、操作表、素材授權表（three.js MIT；第二部分再補 VRoid 與 Mixamo）。

- [ ] **Step 1:** 實作上述檔案。
- [ ] **Step 2:** 擴充 `smoke.mjs` 加 `--menu` 模式：在選單點「1v1」「困難」「開始比賽」，確認 `window.__volleyMatch.config` 是 `{mode:'1v1', difficulty:'hard'}`；再把比分直接設成賽末點（測試用 `window.__volleyDebug.setScore`，只在網址帶 `?debug` 時存在）並讓一球落地，確認結算畫面出現；截圖。
- [ ] **Step 3:** 執行 `node volley/tools/smoke.mjs --menu <scratchpad>/t10.png` → 結束碼 0；`npm test` → PASS。
- [ ] **Step 4:** Commit `排球遊戲：選單、結算、說明`，推送 `排球遊戲` 分支。
