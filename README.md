# 每週行程

自己用的行程月曆：一眼看完一個月或一個禮拜。

| 部分 | 做什麼 | 在哪裡 |
|---|---|---|
| 網頁 App（PWA） | 月／週檢視、新增、修改、拖曳改日期、重複行程、生日、搜尋、篩選、最近刪除、自訂分類和主題、國定假日、匯出備份；沒有網路也能新增 | `src/` |
| 行程提醒 | 到時間就通知手機（推播） | `src/lib/push.ts`、`src/app/api/remind`、`public/sw.js` |
| 桌面小工具（Scriptable） | 大＝一個月、中＝一個禮拜、小＝接下來三個，點了打開 PWA | `public/widget.js` |
| Claude 連接器 | 給 Claude App 的桌面小工具讀行程；把海報或課表丟給 Claude，它可以加進行事曆（只能新增，不能改或刪）；看提醒事項和打勾 | `src/app/api/mcp` |
| 行事曆訂閱 | 用專屬網址在 iPhone 內建行事曆看，只能看 | `src/app/api/calendar` |
| 桌面小工具（Claude App） | 大＝一個月、中＝一個禮拜、小＝接下來的行程，不用裝別的 App | `claude-widget/` |
| 提醒事項 | App 裡的待辦清單，打一句話就能加，到時間會通知 | `src/lib/todos.ts`、`src/components/Todos.tsx` |
| 提醒事項小工具（Claude App） | 外觀照 iPhone 內建的「提醒事項」小工具，點一下就打勾 | `claude-todo-widget/` |
| Siri | 「嘿 Siri，加行程」→「下週一下午三點看牙醫」 | `src/lib/speech.ts`、`src/app/api/siri`；捷徑檔用 `scripts/shortcut.mjs` 產生 |
| 資料庫 | Supabase，所有讀寫都經過檢查憑證的函式 | `supabase/migrations` |

手機上的安裝步驟在 App 右上角的齒輪裡。為什麼這樣做，見 [docs/設計.md](docs/設計.md)。

## 開發

```sh
npm install
cp .env.example .env.local   # 填入 Supabase 網址和 publishable key
npm run dev
```

檢查（都不需要網路，也不會碰到正式資料）：

```sh
npm run typecheck
npm test                          # 日期、語音、資料庫權限、推播、Claude 連接器
npm run build && npm run test:e2e # 用瀏覽器走完整套流程，截圖在 test-results/
```

## 更新網站

推送程式碼**不會**自動更新網站，因為 Vercel 沒有連接 GitHub。更新時先推送，再到 Vercel 的 `weekly-schedule` 專案建立一次正式部署：只上傳 `package.json` 和 `vercel.json`，安裝指令改成下載這個公開儲存庫的指定 commit 後執行 `npm ci`。

有新的 `supabase/migrations/` 時，先更新資料庫，再更新網站。環境變數見 `.env.example`。

## 更新 Claude App 小工具

實際在用的是 Claude 裡名為「每週行程」的私人小工具，「提醒事項」也一樣，`claude-widget/` 和 `claude-todo-widget/` 是原始碼備份：網址換成了 `example.com`，`replies.json` 是檢查用的假資料。要改時請 Claude 從線上那份改起，改完再更新這裡。

## 忘記密碼

在 Supabase 的 SQL Editor 執行下面這段，會顯示一組一次性的代碼。打開 `https://網址/#setup=代碼` 就能設定新密碼，行程和金鑰都不受影響。

```sql
with c as (select encode(extensions.gen_random_bytes(16), 'hex') as code),
     saved as (insert into private.setup select private.hash(code) from c)
select code from c;
```
