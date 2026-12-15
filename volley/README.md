# 青空排球（AOZORA VOLLEY）

在瀏覽器裡玩的 3D 排球遊戲，跟電腦對打，只在本機玩。
畫面用 three.js（WebGPU，不支援時自動改用 WebGL2），卡通渲染、描邊、泛光。

> 目前的角色是原創的替代角色（膠囊與球體組成）。第二部分會換成 VRoid 官方範例模型與 Mixamo 動作，並加上「載入自訂角色（VRM）」功能。

## 怎麼開

遊戲是純網頁檔案，但瀏覽器不允許直接用 `file://` 開 ES 模組，所以需要一個本機小伺服器：

- **Windows**：雙擊 `開始遊戲.cmd`。它會在 `http://localhost:8765` 開一個只給本機用的伺服器並自動打開瀏覽器。關掉黑色視窗就結束。
- **Mac／Linux**：
  ```bash
  cd volley && python3 -m http.server 8765
  ```
  然後用瀏覽器開 `http://localhost:8765`。

建議用最新版 Chrome 或 Edge（支援 WebGPU）。只支援電腦（鍵盤＋滑鼠）。

## 操作

| 動作 | 按鍵 |
|---|---|
| 移動 | W A S D（依鏡頭方向） |
| 衝刺 | 按住 Shift（消耗體力） |
| 瞄準 | 滑鼠指到地上的位置（白色準星） |
| 擊球（接球／舉球／扣球／攔網） | 左鍵。依球的高度和你是否在空中自動判斷動作；時機越準評價越高（完美！／不錯／勉強） |
| 發球 | 按住左鍵蓄力、放開發球；蓄力時按空白鍵＝跳發。發球前可用 A／D 沿底線移動 |
| 起跳 | 空白鍵 |
| 魚躍 | 右鍵（消耗體力） |
| 暫停 | Esc |

紅色虛線圈是球預計的落點。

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
| `?debug` | 提供 `window.__volleyDebug.setMatchPoint(隊伍)` 測試結算畫面 |

## 開發

```bash
cd volley
npm test                         # 模擬與 AI 的單元測試（Node 22）
node tools/smoke.mjs out.png     # 瀏覽器煙霧測試（AI 對打、比分有變）
node tools/smoke.mjs --play out.png   # 真人操作：移動、發球
node tools/smoke.mjs --menu out.png   # 選單 → 比賽 → 結算
```

- `src/sim/`：純邏輯模擬（固定 60 Hz、可重現的亂數），不碰畫面。
- `src/ai/`：電腦球員。
- `src/render/`：場景、卡通材質、角色、鏡頭、特效。
- `src/ui/`、`src/input/`：選單、HUD、鍵盤滑鼠。
- `vendor/three/`：three.js 0.186.1（用 `tools/vendor.sh` 更新）。

## 素材授權

| 素材 | 來源 | 授權 |
|---|---|---|
| three.js 0.186.1 | https://threejs.org | MIT（見 `vendor/three/LICENSE`） |
| 體育館、角色、球、特效 | 本專案以程式產生 | 本專案 |

第二部分加入 VRoid 範例模型與 Mixamo 動作時會補上它們的授權說明。
