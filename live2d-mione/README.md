# 汐暮澪音（Shiogure Mione）

原創的 2D 可動角色：海邊燈塔的見習守燈人，21 歲。47 張透明圖層，全部用程式畫成，綁定後可以轉頭、眨眼、說話、換八種表情，頭髮和提燈會自己晃動。

製作步驟參考 [LangCore Live2D Studio](https://github.com/Misakago/langcore-live2d-studio)（分層、補畫被遮住的部分、綁定、檢查、展示），沒有使用它的角色圖、圖層或綁定檔。

| 位置 | 內容 |
| --- | --- |
| `art/` | 畫圖程式、軸心、網格與表情 |
| `character/mione/` | 成品：`rig.json` 與 `parts/*.png` |
| `viewer/` | 展示頁 |
| `tools/build.mjs` | 重新產生圖層與 `rig.json` |
| `tools/site.mjs` | 組出展示頁 `dist/site/` |
| `tools/pose.mjs`、`tools/peek.mjs` | 截姿勢圖、看疊圖 |

需要 Node 22 以上與 Playwright 的 Chromium。

    pnpm install --ignore-scripts
    pnpm build && pnpm site && pnpm test

## 授權

- 程式碼：AGPL-3.0-only，全文在 `LICENSE`。動畫引擎是未修改的 [banana-live2d-player 0.18.0](https://github.com/banana-live2d/banana-live2d-player)，同為 AGPL-3.0-only；公開展示頁時要保留授權與原始碼連結。
- 角色設計、`character/mione/` 的圖層與綁定資料：原創，權利屬於這個專案的擁有者。
