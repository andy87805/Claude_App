# 青空排球（AOZORA VOLLEY）

在瀏覽器裡玩的 3D 排球遊戲，跟電腦對打，只在本機玩。
隊伍、場館、球、介面、音效和大部分角色都是原創。例外是朝霧 5 號 D.Mon：她是《鬥陣特攻》的角色，模型由 dzooworks 製作（見〈素材授權〉）。
畫面用 three.js（WebGPU，不支援時自動改用 WebGL2）；球員與體育館由 `blender/` 的腳本產生，場館光照用 Cycles 預先烘焙。

> 還沒做：載入自訂角色（VRM）、連線對戰。

## 怎麼開

遊戲是純網頁檔案，但瀏覽器不允許直接用 `file://` 開 ES 模組，所以需要一個本機小伺服器：

- **Windows**：雙擊 `開始遊戲.cmd`。它會在 `http://localhost:8765` 開一個只給本機用的伺服器並自動打開瀏覽器。關掉黑色視窗就結束。
- **Mac／Linux**：
  ```bash
  cd volley && python3 -m http.server 8765 --bind 127.0.0.1
  ```
  然後用瀏覽器開 `http://127.0.0.1:8765`。（`--bind 127.0.0.1` 讓伺服器只給本機用，區網裡的其他電腦連不到。）

建議用最新版 Chrome 或 Edge（支援 WebGPU）。只支援電腦（鍵盤＋滑鼠）。

## 操作

| 動作 | 按鍵 |
|---|---|
| 移動 | W A S D 或方向鍵（依鏡頭方向；注音輸入法開著也能用） |
| 衝刺 | 按住 Shift（消耗體力） |
| 瞄準 | 滑鼠指到地上的位置（白色準星） |
| 擊球（接球／舉球／扣球／攔網） | 左鍵。依球的高度和你是否在空中自動判斷動作；時機越準評價越高（完美！／不錯／勉強） |
| 發球 | 按住左鍵蓄力、放開發球；蓄力時按空白鍵＝跳發，要在蓄力條的亮區放開才會又快又準，放早放晚容易失誤。發球前可用 A／D 沿底線移動 |
| 起跳 | 空白鍵 |
| 魚躍 | 右鍵（消耗體力）。撞到站著的隊友會把她撞倒 |
| 暫停 | Esc |

紅色虛線圈是球預計的落點。完美的扣球、攔網、跳發會有慢動作特寫。

選單的「設定」可以調畫質（高／中／低）與音量。畫面不順時會自動降低解析度，還是不順就把畫質調低。

## 規則

- 模式：1v1／2v2／3v3，難度：簡單／普通／困難。
- 賽制：快速（一局 15 分）或標準（25 分三戰兩勝，第三局 15 分），都要贏 2 分以上。
- 每隊最多 3 觸；同一人不能連續觸球（攔網不算觸球）。球打到標誌桿外、出界、觸網都會失分。
- 女子網高 2.24 公尺。

## 網址參數（開發用）

| 參數 | 作用 |
|---|---|
| `?demo` | 只看兩支電腦隊伍對打 |
| `?quickstart` | 跳過選單，直接用預設設定開打 |
| `?quality=low` | 指定畫質（`low`／`medium`／`high`），不影響存檔的設定 |
| `?debug` | 提供 `window.__volleyDebug` 給測試工具用 |

## 開發

```bash
cd volley
npm test                         # 模擬與 AI 的單元測試（Node 22）
node tools/smoke.mjs out.png     # 瀏覽器煙霧測試（AI 對打、比分有變）
node tools/smoke.mjs --play out.png   # 真人操作：移動、發球
node tools/smoke.mjs --menu out.png   # 選單 → 比賽 → 結算
node tools/shots.mjs 輸出資料夾 high   # 固定機位截圖，並檢查繪圖量（≤250 次、≤80 萬三角形）
node tools/view.mjs out.png "view=lineup"   # 單看角色或動作（view=hero&who=aoi|mione|dmon 看精細版）
```

重新產生模型（需要 Python 3.13 與 `pip install bpy==5.3.1 numpy scipy scikit-image pillow`）：

```bash
cd volley/blender
python sample_mixamo.py   # 只有 Mixamo 動作檔有變時才需要
python build_player.py    # → assets/models/player.glb
python build_hero.py      # → assets/models/hero_aoi.glb（森澤 葵衣的精細版，約 30 秒）
python build_mione.py     # → assets/models/hero_mione.glb與 mione_body/hair.webp（汐暮 澪音全身，約 15 秒；手取自 hero_aoi.glb，要先產生它）
blender --background --factory-startup --disable-autoexec D.Mon-1.1.3-Cloudrig.blend --python build_dmon.py   # → hero_dmon.glb 與 dmon_*.webp（約 1 分鐘，要 Blender 5.3、NVIDIA 顯示卡和原始模型檔；原始檔不在專案裡。加 -- --geo 只重做模型）
python build_arena.py     # → assets/models/arena.glb 與光照貼圖（約 5～10 分鐘；--quick 為試看品質）
```

- `src/sim/`：純邏輯模擬（固定 60 Hz、可重現的亂數），不碰畫面。
- `src/ai/`：電腦球員。
- `src/render/`：場館、卡通材質、角色與動畫、鏡頭、特效、畫質設定。
- `src/audio/`：音效合成（執行期用程式算出來，沒有錄音檔）。
- `src/data/roster.js`：隊伍與球員資料。
- `blender/`：產生球員與體育館的腳本。
- 精細角色：`src/render/hero*.js` 與 `blender/hero_*.py`。靠近鏡頭時自動換上，遠處與地板倒影用一般模型；目前 7 號、21 號與 5 號有（`roster.js` 的 `hero` 欄位）。骨架改動後，`build_player.py`、`build_hero.py`、`build_mione.py`、`build_dmon.py` 要一起重跑。
- 21 號汐暮 澪音穿自己的衣服，不用共用的球衣身體：近看、遠看、影子與倒影都來自 `hero_mione.glb`（`…Far` 是遠看版），有自己的身材，骨頭名稱與方向和大家相同所以動作通用。上色在 `src/render/hero-art.js`。
  - 身體、頭頂的形狀來自 `blender/sculpt/`，由 `角色模型` 分支的 `live2d-mione/model3d/` 從她的立繪算出；臉、瀏海、袖口與髮夾由 `blender/build_mione.py` 產生。
  - 長髮是 `blender/mione_tress.py`：照四視圖的輪廓彎出曲面，貼上四視圖與立繪畫的髮絲（`sculpt/mione_tress_*.png`），髮尾沿畫好的捲度裁切。大衣、裙子、褲襪與靴子的背面也取自四視圖。這些素材由 `角色模型` 分支的 `model3d/game/sheet_*.py` 切出來。
  - 五官是程式畫的貼圖（`mione_face.webp`、`mione_mask.webp`）：`node tools/face-paint.mjs`，所以表情和視線都會動。
- 5 號 D.Mon 也穿自己的衣服，只用預設的戰鬥服造型。`blender/build_dmon.py` 把原模型的材質烘焙成貼圖（顏色、遮蔽與光澤、法線）、刪掉被盔甲蓋住的面，再綁到遊戲的骨架；上色在 `src/render/hero-dmon.js`。
- `src/ui/`、`src/input/`：選單、HUD、鍵盤滑鼠。
- `vendor/three/`：three.js 0.186.1（用 `tools/vendor.sh` 更新）。

## 素材授權

| 素材 | 來源 | 授權 |
|---|---|---|
| 汐暮 澪音的身體與頭頂形狀 | 以 Hunyuan3D-2mini 從本專案的立繪算出 | Tencent Hunyuan 3D 2.0 Community License（不適用於歐盟、英國、南韓） |
| D.Mon 的模型與貼圖（`hero_dmon.glb`、`dmon_*.webp`） | dzooworks 製作的 D.Mon 1.1.3，本專案轉檔 | 專案擁有者向作者確認可以自由使用。角色與名稱屬於 Blizzard Entertainment（《鬥陣特攻》），本專案是非官方的同人作品，與 Blizzard 無關 |
| three.js 0.186.1 | https://threejs.org | MIT（見 `vendor/three/LICENSE`） |
| 球員模型、髮型、排球動作、體育館、球、貼圖、音效 | 本專案以程式產生 | 本專案 |
| 跑步、衝刺、側移、待命、歡呼、沮喪動作 | Adobe Mixamo（由使用者自己的帳號下載） | Mixamo 條款：可用在自己的作品裡，但不能把動作檔單獨散布 |

`assets/incoming/` 是 Mixamo 的原始動作檔。如果要公開這個專案，先把這個資料夾移掉（遊戲執行時用不到）。
