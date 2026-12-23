# Apex Formula — 寫實方程式賽車（Blender + Three.js／Unity，瀏覽器執行）

原創的開輪式方程式賽車遊戲：車輛 **AF-26**，兩條賽道：原創的 **Apex Valley**（4.16 km、13 個彎、高低差 17 m）與
照真實路線和地形做的 **Spielberg**（4.30 km、10 個彎、高低差 65 m；只有網頁版有）。
所有模型、貼圖、音效由程式產生（Blender 腳本＋Python 合成），網頁版的天空、植物與地面另外使用 CC0 實拍素材；不含任何真實車隊、車手、贊助商或賽道的商標（Spielberg 只用地名，場邊建築是原創的）。

| 車輛 | 起跑格視角 | 賽道鳥瞰 |
|---|---|---|
| ![](docs/preview_car.png) | ![](docs/preview_onboard.png) | ![](docs/preview_track.png) |

（以上是 Blender Cycles 算的預覽圖。下面是網頁版的遊戲內即時畫面。）

| 座艙 | 車頭 | 看台 | 彎道 |
|---|---|---|---|
| ![](docs/screens/real/cock.jpg) | ![](docs/screens/real/front.jpg) | ![](docs/screens/real/stand.jpg) | ![](docs/screens/real/corner.jpg) |

有兩個版本，共用同一套 Blender 模型、貼圖、賽道資料、音效與同一套物理規則：

| | **網頁版（Three.js）** `racing/web` | **Unity 版** `racing/unity` |
|---|---|---|
| 怎麼玩 | 放到任何靜態網站即可，不需要建置 | 要用 Unity 6.3 建置成 WebGL |
| 下載量 | 約 17 MB（一次只下載選中的賽道） | 約 30–50 MB（視壓縮） |
| 介面語言 | 中文 | 英文（Unity 網頁字型沒有中文字） |
| 狀態 | 在這個 repo 實際跑過、測過 | 程式碼已編譯檢查，但沒有 Unity 授權實際建置 |

## 網頁版（Three.js）

本機遊玩（需要本機伺服器，直接雙擊 index.html 會因為瀏覽器安全限制讀不到模型）：

```bash
cd racing/web && python3 -m http.server 8000
# 開 http://localhost:8000
```

推到 master 時，`.github/workflows/racing-web.yml` 會先跑物理測試，再把 `racing/web` 發佈到 GitHub Pages
（第一次要到 repo 的 Settings ▸ Pages 把 Source 設成 GitHub Actions）。

- **Three.js r187**（放在 `web/vendor`，不依賴外部 CDN），模型是 Blender 匯出的 Draco 壓縮 glTF（存成 `.gltf.json`，車 2.6 MB、賽道 1.9 MB；瀏覽器不能編譯 WebAssembly 時自動改用純 JS 解碼器）。
- **兩條賽道**：在主選單切換，會重新載入一次（`js/tracks.js`）。Spielberg 的路線取自公開的賽道資料庫、高度取自公開地形資料，
  路寬 14 m、最陡約 12%；對手走外－內－外的最小曲率賽車線。來源與授權見 `blender/data/README.md`。
- **計時賽幽靈車**：每條賽道各記一份最快圈，存在瀏覽器裡（約 30 KB），下一圈起會有一台半透明的車照著跑，右上角的差距也跟它比。
  靠近時自動淡出、不會碰撞；可在「設定」關掉。倒車退過起跑線再前進不算一圈；出界或按 R 的圈照算。（`js/ghost.js`、`js/ghostview.js`）
- **手機傾斜轉向**：「設定」▸「手機」可以選「傾斜手機」，像握方向盤一樣轉動手機，30 度打滿、靈敏度 50%–200%；煞車在左、油門在右。
  以地平線為準，不需要校正；讀不到感應器時自動改回按鈕。（`js/tilt.js`）
- **物理**：把 Unity 版的 C# 物理逐行移植成 JavaScript（輪胎、懸吊、動力、空力、ERS、DRS、尾流、TC/ABS），
  另外自己寫了剛體積分、對賽道三角網格的射線檢測（網格加速）、護牆與車對車碰撞，一樣是 240 Hz 固定步長＋畫面內插。
  10 台車的物理約佔一個 CPU 核心的 5%。
- **畫面（寫實改版，`js/real/`）**：實拍天空與地面素材、預先用 Cycles 打好光的植物貼片（16 個角度，光照方向和遊戲同一顆太陽）、
  兩層陰影（座艙近處與整個彎道分開算）＋車底接觸陰影、HDR 自動曝光、動態模糊（快門約 1/100 秒）、環境遮蔽、AgX 色調、底片顆粒、4× MSAA。
  座艙視角有會跟著方向盤動的手臂、可用的後照鏡與頭盔視野。
- **雨夜**：受燈光照亮的車尾水霧與水花細絲、濕地倒影、雨絲與鏡頭水珠、暖色燈光的看台；自己開車時水霧有遮蔽上限，跟在別台車後面也看得到賽道；選單的「看轉播」由電腦開車、導播自動切鏡頭。
- **賽道兩旁**：整圈的林木、灌木與路邊長草；三座 14 排鋼桁架看台、12 間有內裝的車庫、觀景台與維修牆指揮台；
  約 5,300 名觀眾與工作人員（25 種人、8 個角度的貼片，衣服顏色隨機、日照即時計算），12 座彎道土坡上另有約 4,800 名站票觀眾。
- **素材來源**：天空、植物、地面與混凝土貼圖來自 Poly Haven 與 ambientCG（皆為 CC0）；產生方式見 `tools/real/README.md`。
- **賽車模型（以 F1 25 的精細度為目標，內容全部原創）**：完整版約 21 萬三角面（碳纖維單體殼、多層前翼、側箱導流、
  底板邊緣渦流產生器、擴散器葉片、懸吊連桿、煞車導風、halo、方向盤與按鈕）、輪胎有胎壁字樣與配方色環。
  三層 LOD：18 m（回切 15 m）外換成中距離版（≤ 4.5 萬面）、60 m（回切 52 m）外換成遠距離版（≤ 1.2 萬面、單一網格與材質），玩家車永遠是完整版。
- **塗裝**：10 支虛構車隊各有主色／輔色／第三色、5 種色塊圖案、贊助商、車號與 3 字母代碼。
  塗裝在著色器裡依車身座標投影（不需要 UV 展開），贊助商字樣、車號從執行期用 canvas 畫好的貼花圖集取用；
  方向盤螢幕是即時更新的小 canvas（檔位、速度、差距、ERS、轉速燈）。
- **賽道設施**：計時塔（顯示即時名次）、起終點拱門；
  直線上的廣告看板、煞車點前 300／200／100 m 距離牌、崗亭與燈號板、攝影機塔、逐片圍網、TecPro 防撞塊與輪胎牆、香腸路緣石；
  路面有賽車線膠痕、煞車痕、磨損的路邊白線、彎道外側紅白緩衝區條紋。位置都依賽車線速度與曲率自動計算（`js/trackplan.js`）。
- **衝線**：終點線後方的低機位、慢動作、方格旗與名次字幕，約 5 秒後出成績；按 Enter 或點畫面可以跳過。
- **介面**：轉播風格的原創設計：左上名次塔（名次、隊色細條、代碼、與前車差距）、右上計時、右下整合儀表（轉速燈、檔位、速度、ERS、DRS）。
- **效能（避免卡頓）**：純色零件合併成一個網格、顏色改從調色盤貼圖讀，52 m 外的車換成一次 draw call 的簡化版
  （無貼圖的設施零件合成一個網格、靜態建築的影子合成一個只畫進陰影貼圖的網格、遠處對手車的影子與鏡中的車用簡化版；中畫質發車格約 400 次、座艙含後照鏡約 530 次）；
  比賽中低於約 51 fps 會自動分級降低解析度（`js/adaptive.js`），順了再升回來；載入時先把所有著色器編譯好、貼圖上傳好；介面只在數值改變時才更新 DOM；
  胎痕只上傳有變動的區段；比賽中不配置新物件（減少垃圾回收停頓）。按 **F** 可以看幀率、最慢一格與各部分花的時間。
- **操控**：預設開「轉向／穩定輔助」：依前軸實際行進方向限制轉向角（不讓前輪超過抓地極限）、後輪側滑過大時對單一前輪點煞（ESC）、
  鍵盤輸入依車速平滑；TC 也看合成滑移、ABS 改成連續調節。要原汁原味可以在選單關掉。
- **聲音**：Web Audio，引擎聲依轉速在三組錄音間交叉淡入淡出，AI 車有 3D 定位與都卜勒效應。
- 主選單漆成所選車隊的顏色（`js/menu.js`、`js/menutheme.js`）；首頁只有正式比賽、計時賽、設定、操作方式和一排車隊號碼牌，圈數、對手、輔助、畫質、音量、手把都在「設定」裡。左下角選賽道。鍵盤方向鍵可以操作。車號字體 Anybody（SIL OFL，`assets/fonts`）。
- 支援鍵盤、手把（標準配置）與觸控（手機會出現虛擬按鍵，自動用低畫質）。手把的轉向靈敏度（50%–200%）與搖桿死區（0–20%）可在「設定」調整。

離線測試（不需要瀏覽器）：`node racing/web/test/physics-test.mjs 6`（物理數據、AI 跑圈）、
`node racing/web/test/handling-test.mjs 2`（模擬鍵盤玩家，每種強度用 8 組亂數各跑兩圈，有打滑失控或需要重置就算失敗；加 `--legacy` 看舊鍵盤平滑的結果）、
`node racing/web/test/stability-test.mjs`（360 種車速 × 路面 × 按鍵的情境，開著輔助不可以打轉）、
`node racing/web/test/assets-test.mjs`（車輛面數、LOD、物件命名、下載量上限）、
`node racing/web/test/livery-test.mjs`（隊色、投影權重、貼花圖集）、
`node racing/web/test/trackside-test.mjs`（看板只在直線、距離牌順序、崗亭間距、攝影機塔在彎外、低畫質數量）、
`node racing/web/test/input-test.mjs`（手把靈敏度與死區曲線）、
`node racing/web/test/real-test.mjs`（太陽角度一致、觀眾位置、自動解析度）、
`node racing/web/test/track-test.mjs`（兩條賽道的長度、坡度、賽車線、選單輪廓）、
`node racing/web/test/ghost-test.mjs`（幽靈車錄製、存檔、差距，以及倒車過線的計時規則）、
`node racing/web/test/tilt-test.mjs`（傾斜角度、感應器權限與斷線）、
`node racing/web/test/garbage-test.mjs`（物理每個畫面產生的記憶體垃圾上限，太多會不定時卡頓）。
`physics-test`、`handling-test`、`trackside-test` 加 `--track=spielberg` 會改測第二條賽道。

需要瀏覽器的檢查（先在 `racing/web` 開 `python3 -m http.server 8765`）：
`node racing/web/test/hitch.cjs 1 rain apex 40 drive`（卡頓檢查：比賽中不可以臨時編譯著色器，單格三角形、上傳量、記憶體垃圾都有上限；最後一個參數可用 `watch`、`finish` 衝線、`trial` 幽靈車，後兩者要跑 86 秒）、
`node racing/web/test/screenshots.cjs 1 <資料夾>`（固定機位截圖，改前／改後對照在 `docs/screens/before`、`docs/screens/after`）、
`node racing/web/test/drawcalls.cjs 1 560`（發車格 draw calls 上限；第三個參數給網址，加 `#spielberg` 測第二條賽道）、
`node racing/web/test/menu-ui.cjs`、`ghost-ui.cjs`、`tilt-ui.cjs`、`weather-ui.cjs`（選單與換賽道、幽靈車、手機傾斜轉向、雨夜與看轉播）、`cine.cjs`（固定時間步進拍轉播畫面）、`follow-view.cjs`（雨夜緊跟前車時賽道看不看得到）、`finish-shot.cjs`（衝線流程）、
`node racing/web/test/wheel-normals.cjs`（輪胎面朝外，不會看起來透過去）、`node racing/web/test/menu-audio.cjs`（主畫面不播引擎聲）。

| 項目 | 網頁版結果 |
|---|---|
| 0–100／0–200／0–300 km/h | 2.40／4.48／9.17 秒 |
| 極速（70 秒、ERS 用完） | 330 km/h |
| 300→0 km/h 煞車 | 3.25 秒、116 m |
| 最大側向 G | 80 km/h 1.85 G／150 km/h 2.50 G／250 km/h 4.02 G |
| AI 圈速（理論最快 1:07.9） | 約 1:09.7–1:11 |

（網頁版是完整的六自由度剛體，Unity 版下面那張表是簡化模擬的結果，所以數字略有不同。）

## 目錄

```
racing/
├── build_assets.sh          一鍵用 Blender 重新產生所有資源
├── blender/                 Blender 腳本（bpy + numpy，無介面模式執行）
│   ├── textures.py          程序化 PBR 貼圖：柏油、路緣石、草、碎石、碳纖維、輪胎、看台觀眾…
│   ├── build_car.py         賽車模型（約 21 萬三角面＋中／遠距離 LOD，含可動 DRS 襟翼、方向盤、四輪）
│   ├── car_body.py car_aero.py car_detail.py car_wheels.py car_cockpit.py driver_hands.py   車體、空力件、懸吊、輪胎與輪框、座艙與車手、手臂（build_car.py 會載入）
│   ├── props.py             賽道設施模板（Prop_*：看板、崗亭、防撞塊、圍網…）與計時塔、拱門（build_track.py 會載入）
│   ├── buildings.py         看台、維修大樓，以及每個觀眾與工作人員的位置與日照
│   ├── track_layout.py      賽道中心線（自動閉合、平滑、高低差、坡度）
│   ├── layout_spielberg.py  Spielberg 的路線與高度（資料在 blender/data，由 tools/fetch_spielberg.py 下載）
│   ├── build_track.py       賽道模型＋track.json（賽車線、DRS 區、起跑格、計時段）
│   └── render_preview.py    預覽圖
│   └── export_web.py        匯出網頁版用的 GLB（Draco 壓縮）
├── tools/
│   ├── gen_engine_audio.py  合成 V6 渦輪混動引擎聲（可無縫循環）、輪胎尖叫、風切、換檔聲
│   ├── web_textures.py      把貼圖轉成網頁版用的 JPG／ORM 格式
│   └── real/                寫實素材的烘焙腳本（植物、人物貼片）與說明
├── web/                     網頁版（Three.js）
│   ├── index.html  css/  assets/（GLB、貼圖、音效、track.json）  vendor/（three.js）
│   ├── js/physics/          物理（從 Unity 版移植）：tire、powertrain、car、body、ground、collisions
│   ├── js/                  比賽流程、AI、賽道、場景、攝影機、聲音、特效、輸入、介面
│   ├── js/livery.js trackplan.js trackside.js wheelscreen.js   塗裝、設施擺放計算、設施繪製、方向盤螢幕
│   ├── js/real/             寫實畫面：天空、地面、植物、人物、車漆細節、座艙手臂與後照鏡、底片後製
│   └── test/                physics、handling、stability、menu、assets、livery、trackside 測試；menu-ui、screenshots、drawcalls（瀏覽器）
└── unity/                   Unity 6.3 LTS 專案（URP、WebGL2）
    └── Assets/
        ├── Editor/ApexSceneBuilder.cs   選單 Apex ▸ Build Everything／Build WebGL
        └── Scripts/
            ├── Vehicle/   物理：輪胎、懸吊、動力系統、空力
            ├── Race/      比賽流程、AI、賽道資料
            ├── Camera/ Audio/ VFX/ UI/ Core/
```

## 怎麼建置

### 1. 產生美術資源（可略過，repo 裡已經有產好的檔案）

需要 Blender 4.2 以上（測試版本 4.2.9）與 Python 3 + numpy：

```bash
BLENDER=/path/to/blender ./racing/build_assets.sh
```

### 2. 用 Unity 建場景（只有 Unity 版需要）

1. 安裝 **Unity 6.3 LTS（6000.3.30f1）**，並勾選 **WebGL Build Support** 模組。
2. Unity Hub ▸ Add ▸ 選 `racing/unity` 資料夾開啟（第一次匯入會花幾分鐘）。
3. 執行選單 **Apex ▸ Build Everything**。它會自動：
   - 建立 URP 設定（WebGL2、線性色彩、Brotli 壓縮＋解壓備援，可直接放 GitHub Pages）
   - 設定貼圖與模型匯入、建立所有材質
   - 組裝賽車 Prefab（輪子樞軸、DRS、碰撞體、音效、輪胎煙）
   - 建立賽道場景（碰撞＋路面種類、900 棵樹依區塊合併成少量網格、太陽、霧、ACES 色調、Bloom、動態模糊）
   - 存成 `Assets/Scenes/Race.unity`
4. 按 Play 就能在編輯器裡玩。

### 3. 把 Unity 版輸出成網頁

- 選單 **Apex ▸ Build WebGL**，輸出在 `racing/unity/Build/WebGL`。
- 本機測試：`cd racing/unity/Build/WebGL && python3 -m http.server 8000`，開 <http://localhost:8000>。
- 也可以用 GitHub Actions 自動建置（`.github/workflows/racing-webgl.yml`）：在 repo 設定
  `UNITY_LICENSE`、`UNITY_EMAIL`、`UNITY_PASSWORD` 三個 Secrets 後，推送就會建置，結果在 Actions 的成品
  （artifact）`apex-formula-webgl` 下載。沒設定 Secrets 時這個流程會自動略過。GitHub Pages 發佈的是 Three.js 網頁版。

建議用桌機 Chrome／Edge／Firefox 玩（需要 WebGL2）。

## 操作

| 動作 | 鍵盤 | 手把 |
|---|---|---|
| 油門／煞車 | W／S 或 ↑／↓ | RT／LT（類比） |
| 轉向 | A／D 或 ←／→ | 左搖桿 |
| 升檔／降檔（手排時） | E／Q 或 右 Shift／右 Ctrl | RB／LB |
| DRS | 空白鍵 | X（左側按鍵） |
| 切換視角（追車、遠追車、T 型攝影機、座艙、轉播、導播） | C | Y（上方按鍵） |
| 顯示幀率／效能計 | F | |
| 回頭看 | 按住 B | 按下右搖桿 |
| 把車放回賽道 | R | Select／View |
| 暫停 | Esc 或 P | Start／Menu |

主選單可以選：正式比賽（0–9 台 AI 對手、圈數、AI 強度）或計時賽；循跡控制、ABS、自動換檔、轉向輔助；畫質（低／中／高）；音量。

## 寫實度：做了哪些事

**車輛物理（240 Hz 固定步長）**
- 輪胎：簡化 Pacejka 曲線＋合成滑移（縱向、側向同時用力會互相搶抓地力）、載重敏感度（重壓的輪胎摩擦係數會下降）、
  鬆弛長度、**胎溫視窗**（太冷太熱都會掉抓地力）、胎面磨耗
- 懸吊：射線懸吊、彈簧／阻尼（壓縮、回彈分開）、防傾桿、行程極限
- 動力：真實形狀的扭力曲線、離合器、8 速無縫換檔、限滑差速器、**ERS**（MGU-K 120 kW、電池 4 MJ，煞車時回收）
- 煞車：碳纖維煞車溫度模型、前後配比、ABS（可關）
- 空力：下壓力與阻力隨速度平方成長、**地面效應**（車身高度影響下壓力）、前後平衡、**DRS**、
  **尾流**（跟車時阻力下降、但前翼會因亂流掉下壓力）
- 路面：路緣石、草地、碎石的摩擦力與滾動阻力各不相同

**實測數據（Unity 版）**（用 Unity 版同一份物理程式碼離線模擬）

| 項目 | 結果 | 真實 F1 大約 |
|---|---|---|
| 0–100 km/h | 2.35 秒 | 2.5 秒左右 |
| 0–200 km/h | 4.43 秒 | 4.5 秒左右 |
| 0–300 km/h | 9.11 秒 | 9–10 秒 |
| 極速 | 347 km/h（ERS 用完後約 330） | 330–350 km/h |
| 300→0 km/h 煞車 | 3.12 秒、99 m，初段約 4.3 G | 約 100 m、4–5 G |
| 最大側向 G | 80 km/h 2.2 G／150 km/h 2.9 G／250 km/h 4.4 G | 高速彎 4–5 G |

**AI**：先用「彈性帶」演算法算出最小曲率賽車線，再用前後兩次掃描算出每一點的極限速度；AI 用純追蹤法循線，
會依強度留安全餘裕、會閃避前車與嘗試超車。

**比賽**：五燈起跑、計時三段、即時差距（與最佳圈比較）、名次、DRS 規則（第 2 圈起、與前車差距 1 秒內、在 DRS 區才能開）。

**畫面（Unity 版）**：URP、線性色彩、PBR 材質（含法線與粗糙度貼圖）、軟陰影、ACES、Bloom、暗角、動態模糊、高畫質時開 SMAA；
胎痕、輪胎煙、相機震動。

## 限制（老實說）

- **網頁版只在沒有顯示卡的雲端環境用軟體繪圖（SwiftShader）測過**：功能、畫面、操作都確認過，
  但實際幀率要看你的電腦；跑不順時把畫質調到「低」。車對車碰撞用球體近似，比 Unity 的碰撞體簡單。
- **這個 repo 的開發環境沒有 Unity 授權**，所以 Unity 場景與 WebGL 檔案沒有在這裡實際建置過。
  C# 程式碼已經用 Unity 6.3 的實際組件（UnityEngine DLL、URP 17.3.0 原始碼）編譯檢查過、可以通過，
  物理也用同一份程式碼離線模擬過，但第一次在 Unity 裡執行時仍可能需要微調（例如材質亮度、攝影機位置）。
- 瀏覽器版用的是 URP（WebGL 不支援 HDRP），沒有即時光線追蹤；「極度寫實」主要在物理與駕駛手感。
- Unity 版的遊戲內介面用英文，因為 Unity 內建的網頁字型沒有中文字（網頁版是中文）。
- **傾斜手機轉向只用模擬的感應器資料測過，沒有在實體手機上試過**。要用 Safari 或 Chrome 開遊戲連結；在 Claude App 裡讀不到感應器，會自動改回按鈕。
- 幽靈車和最快圈存在你的瀏覽器裡，換裝置或清除網站資料就沒有了。
- 天氣在選單選（晴天／雨夜），比賽中不會變；雨夜只改畫面與聲音，抓地力和晴天一樣。沒有進站與輪胎策略、沒有車損。
- 模型與貼圖都是程式產生的。面數與零件已接近現代賽車遊戲，但造型的細膩度、貼圖的手繪質感仍比不上專業美術團隊手工製作的作品。
