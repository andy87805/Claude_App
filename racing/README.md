# Apex Formula — 寫實方程式賽車（Unity + Blender，瀏覽器執行）

原創的開輪式方程式賽車遊戲：車輛 **AF-26**、賽道 **Apex Valley Circuit**（4.16 km、13 個彎、17 m 高低差）。
所有模型、貼圖、音效都是用程式產生的（Blender 腳本＋Python 合成），不含任何真實車隊、車手或賽道的名稱與商標。

| 車輛 | 起跑格視角 | 賽道鳥瞰 |
|---|---|---|
| ![](docs/preview_car.png) | ![](docs/preview_onboard.png) | ![](docs/preview_track.png) |

（以上是 Blender Cycles 算的預覽圖；遊戲內是 Unity URP 即時渲染，另外還有樹林、天空、後製特效。）

## 目錄

```
racing/
├── build_assets.sh          一鍵用 Blender 重新產生所有資源
├── blender/                 Blender 腳本（bpy + numpy，無介面模式執行）
│   ├── textures.py          程序化 PBR 貼圖：柏油、路緣石、草、碎石、碳纖維、輪胎、看台觀眾…
│   ├── build_car.py         賽車模型（約 5 萬三角面，含可動 DRS 襟翼、方向盤、四輪）
│   ├── track_layout.py      賽道中心線（自動閉合、平滑、高低差、坡度）
│   ├── build_track.py       賽道模型＋track.json（賽車線、DRS 區、起跑格、計時段）
│   └── render_preview.py    預覽圖
├── tools/gen_engine_audio.py  合成 V6 渦輪混動引擎聲（可無縫循環）、輪胎尖叫、風切、換檔聲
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

### 2. 用 Unity 建場景

1. 安裝 **Unity 6.3 LTS（6000.3.30f1）**，並勾選 **WebGL Build Support** 模組。
2. Unity Hub ▸ Add ▸ 選 `racing/unity` 資料夾開啟（第一次匯入會花幾分鐘）。
3. 執行選單 **Apex ▸ Build Everything**。它會自動：
   - 建立 URP 設定（WebGL2、線性色彩、Brotli 壓縮＋解壓備援，可直接放 GitHub Pages）
   - 設定貼圖與模型匯入、建立所有材質
   - 組裝賽車 Prefab（輪子樞軸、DRS、碰撞體、音效、輪胎煙）
   - 建立賽道場景（碰撞＋路面種類、900 棵樹依區塊合併成少量網格、太陽、霧、ACES 色調、Bloom、動態模糊）
   - 存成 `Assets/Scenes/Race.unity`
4. 按 Play 就能在編輯器裡玩。

### 3. 輸出成網頁版

- 選單 **Apex ▸ Build WebGL**，輸出在 `racing/unity/Build/WebGL`。
- 本機測試：`cd racing/unity/Build/WebGL && python3 -m http.server 8000`，開 <http://localhost:8000>。
- 也可以用 GitHub Actions 自動建置（`.github/workflows/racing-webgl.yml`）：在 repo 設定
  `UNITY_LICENSE`、`UNITY_EMAIL`、`UNITY_PASSWORD` 三個 Secrets 後，推到 master 就會建置並發佈到
  GitHub Pages 的 `/racing/`。沒設定 Secrets 時這個流程會自動略過。

建議用桌機 Chrome／Edge／Firefox 玩（需要 WebGL2）。

## 操作

| 動作 | 鍵盤 | 手把 |
|---|---|---|
| 油門／煞車 | W／S 或 ↑／↓ | RT／LT（類比） |
| 轉向 | A／D 或 ←／→ | 左搖桿 |
| 升檔／降檔（手排時） | E／Q 或 右 Shift／右 Ctrl | RB／LB |
| DRS | 空白鍵 | X（左側按鍵） |
| 切換視角（追車、遠追車、T 型攝影機、座艙、轉播） | C | Y（上方按鍵） |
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

**實測數據**（用遊戲裡同一份物理程式碼離線模擬）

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

**畫面**：URP、線性色彩、PBR 材質（含法線與粗糙度貼圖）、軟陰影、ACES、Bloom、暗角、動態模糊、高畫質時開 SMAA；
胎痕、輪胎煙、相機震動。

## 限制（老實說）

- **這個 repo 的開發環境沒有 Unity 授權**，所以 Unity 場景與 WebGL 檔案沒有在這裡實際建置過。
  C# 程式碼已經用 Unity 6.3 的實際組件（UnityEngine DLL、URP 17.3.0 原始碼）編譯檢查過、可以通過，
  物理也用同一份程式碼離線模擬過，但第一次在 Unity 裡執行時仍可能需要微調（例如材質亮度、攝影機位置）。
- 瀏覽器版用的是 URP（WebGL 不支援 HDRP），沒有即時光線追蹤；「極度寫實」主要在物理與駕駛手感。
- 遊戲內介面用英文，因為 Unity 內建的網頁字型沒有中文字。
- 天氣固定晴天、沒有進站與輪胎策略、沒有車損。
- 模型與貼圖都是程式產生的，細節比不上專業美術手工製作的賽車遊戲。
