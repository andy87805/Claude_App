# 青空排球（AOZORA VOLLEY）

在瀏覽器裡玩的 3D 排球遊戲，跟電腦對打，只在本機玩。
玩法、場地、畫面風格、介面與特效以 Steam 上的 *just volleyball* 為範本，全部由本專案的程式重新畫出來，沒有使用原作的檔案、字型或商標；和原作者無關。
角色是自己的：大部分原創，例外是朝霧 5 號 D.Mon：她是《鬥陣特攻》的角色，模型由 dzooworks 製作（見〈素材授權〉）。
畫面用 three.js（WebGPU，不支援時自動改用 WebGL2）；球員由 `blender/` 的腳本產生，場地在執行時由程式產生。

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

操作、球的物理與鏡頭看公開遊玩影片量測（見〈手感數值〉）。畫面右下角是按鍵表，現在能用的才會亮。

| 動作 | 按鍵 |
|---|---|
| 移動 | W A S D 或方向鍵（依鏡頭方向；注音輸入法開著也能用） |
| 衝刺 | 按住 Ctrl，或連按兩下方向鍵（消耗體力） |
| 側移 | 按住 Shift：身體一直面向準星。跳躍蓄力中按 Shift＝取消 |
| 瞄準 | 滑鼠指到地上的位置。準星粉紅＝對方場內、綠＝自己場內、白＝界外 |
| 跳躍 | 空白鍵按住蓄力、放開起跳。蓄滿後再按住約 0.7 秒，量表會發白光，這時放開＝BAM（跳更高，用光體力，體力要有六成）；太晚放就只是普通跳 |
| 接球 | 地上按左鍵（可以按著等） |
| 扣球 | 空中按住左鍵蓄力、放開出手；輕點＝吊球。出手時按 W 更低更快、S 放慢、A／D 彎球 |
| 舉球 | E 按住蓄力、放開；越滿越快越平。可以先按好，球到了自動出手。空中按著 W＝二次進攻 |
| 攔網 | 跳起來後按住右鍵舉手，A／D 移手，滑鼠決定手的朝向 |
| 魚躍 | 地上按右鍵，會自動撲向球：球就在身邊是翻滾、馬上站起來，遠的是撲倒。用掉一半體力；體力不夠會撲得比較近，而且累倒約 4 秒。撞到站著的隊友會把她撞倒 |
| 發球 | 在綠色發球區按住左鍵蓄力，放開把球拋出去；助跑起跳，在空中按住再放開左鍵＝跳發（S＝飄球、W＝上旋、A／D＝彎球）。不跳直接按左鍵＝低手發球。R＝取消重來 |
| 喊隊友 | 數字鍵 1–9。「我來」「交給你」「傳給我」「快球」「舉高一點」電腦隊友會照做 |
| 鏡頭 | C 切換 動態／近身／轉播／固定，滾輪縮放 |
| 跳過重播 | 空白鍵 |
| 暫停 | Esc |

球的正下方有黃白圈，落點有青色倒三角與光柱，快落地時由綠轉黃、再轉橘；腳下的弧線是體力（紅＝太低，身體會閃紅）；球進到碰得到的範圍時，球上會出現準星。最後碰到球的人有隊伍色描邊（我方綠、對手桃紅）。

自己這隊發球時（隊友發球也是），鏡頭會到發球的人背後。強打得分有一小段慢動作，來回過的球得分後會播即時重播；發球直接得分或失誤則直接接下一球。

選單：
- **play**：local（和電腦比賽）、practice（自由練習，場邊的圓圈踩上去可以開打、開無限體力或關掉球路提示）、system settings、how to play。
- **locker** 選隊伍與球員，**profile** 看自己的紀錄，右上角齒輪是設定（準星、鏡頭、按鍵提示、畫質、音量、語言）。
- 介面預設英文（和原作一樣），在 settings → system → language 可換中文。

場地：全國競技場、體育館（紅／藍／綠／黃）、公園、沙灘、天空、月球、白色與藍色虛空。

畫面不順時會自動降低解析度，還是不順就把畫質調低。

## 規則

- 模式：1v1／2v2／3v3，難度：簡單／普通／困難。
- 賽制：一局 7 分，或三戰兩勝、每局 14 分，都要贏 2 分以上。
- 每隊最多 3 觸；同一人不能連續觸球（攔網不算觸球）。
- 失分：球出界、打到標誌桿外、從網下穿過、發球踩線、拋了球沒打到。
- 身體碰網不失分，但在空中高速撞上去會撞暈倒地。

### 手感數值

全部在 `src/sim/constants.js`，每個都標了「量測」或「估計」。長度以球場 18×9 為準。

- 從影片量到的：重力 7、沒有空氣阻力、球半徑 0.19、網高 1.39、跑 3.3／衝刺 4.9、跳高 0.8～1.43（BAM 1.85）、滿跳滯空 1.1 秒、跳躍蓄滿 0.74 秒（滿格維持 0.7 秒後發白光 0.2 秒）、舉球蓄滿 0.8 秒、拋球 0.83 秒、扣球 0.4 秒、翻滾 0.6 秒與撲倒 1.05 秒起身、累倒約 4 秒、體力每秒回 14、得分到下一球 2.7 秒（強打多 0.5 秒慢動作）、接球最高點 4.6、舉球 1.5 秒（滿量表 0.37 秒）、滿力助跑強打水平 28、彎球側向 15、飄球 8.5、強打定格 0.23 秒、發球站位、即時重播與轉場的時間、動態鏡頭的位置、轉向與跟隨快慢。
- 有量到但比較粗的：跑步的加速度（六次起跑落在 18～67，取 36）、地板的反彈。
- 影片量不到、只能估計的：衝刺與 BAM 需要的體力、多近算翻滾、暈眩時間、網子的反彈、輕按拋球的距離、外圍護罩的大小、飄球晃動幅度、近身／轉播／固定鏡頭的位置。

## 網址參數（開發用）

| 參數 | 作用 |
|---|---|
| `?demo` | 只看兩支電腦隊伍對打 |
| `?quickstart` | 跳過選單，直接用預設設定開打 |
| `?free` | 直接進自由練習 |
| `?stage=park` | 指定場地（`arena`／`gym`／`gymBlue`／`gymGreen`／`gymGold`／`park`／`beach`／`sky`／`moon`／`void`／`night`），不影響存檔的設定 |
| `?lang=zh` | 指定語言（`en`／`zh`），不影響存檔的設定 |
| `?quality=low` | 指定畫質（`low`／`medium`／`high`），不影響存檔的設定 |
| `?debug` | 提供 `window.__volleyDebug` 給測試工具用 |

## 開發

```bash
cd volley
npm test                         # 模擬與 AI 的單元測試（Node 22）
node tools/smoke.mjs out.png     # 瀏覽器煙霧測試（AI 對打、比分有變）
node tools/smoke.mjs --play out.png   # 真人操作：移動、拋球發球、換鏡頭
node tools/smoke.mjs --menu out.png   # 選單 → 比賽 → 結算
node tools/shots.mjs 輸出資料夾 high [畫面名,…]   # 固定機位截圖，並檢查繪圖量（≤250 次、≤80 萬三角形）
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
```

- `src/sim/`：純邏輯模擬（固定 60 Hz、可重現的亂數），不碰畫面。
- `src/ai/`：電腦球員。
- `src/render/`：卡通材質、角色與動畫、鏡頭、特效、畫質設定。
  - `stages/`：場地，一個檔一種；`kit.js` 是共用的零件（地板、天空、觀眾、彩帶）。`marks.js` 是地上與球上的標記。
  - 新增平常隱藏的特效時，要放進 `effects.js` 的 `hidden`：載入時會先把裡面的東西畫過一次。著色器第一次用到才編譯會讓比賽停 40 毫秒以上。
  - 全螢幕的 2D 特效用畫布先畫好，不要用 CSS 漸層加遮罩（第一次出現要停約 80 毫秒）。
- `src/audio/`：音效合成（執行期用程式算出來，沒有錄音檔）。
- `src/data/`：隊伍與球員、場地清單、兩隊的介面顏色。
- `src/ui/text.js`：介面文字（英文、中文）。
- `blender/`：產生球員的腳本。
- 精細角色：`src/render/hero*.js` 與 `blender/hero_*.py`。靠近鏡頭時自動換上，遠處用一般模型；目前 7 號、21 號與 5 號有（`roster.js` 的 `hero` 欄位）。骨架改動後，`build_player.py`、`build_hero.py`、`build_mione.py`、`build_dmon.py` 要一起重跑。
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
| 球員模型、髮型、排球動作、場地、球、貼圖、音效 | 本專案以程式產生 | 本專案 |
| 跑步、衝刺、側移、待命、歡呼、沮喪動作 | Adobe Mixamo（由使用者自己的帳號下載） | Mixamo 條款：可用在自己的作品裡，但不能把動作檔單獨散布 |

`assets/incoming/` 是 Mixamo 的原始動作檔。如果要公開這個專案，先把這個資料夾移掉（遊戲執行時用不到）。
