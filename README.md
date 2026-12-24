# 家庭旅遊規劃

全家一起排行程，每個人的修改會即時出現在其他人的手機上。每個地點都能用 Google 地圖打開和導航。

設計文件在 `docs/superpowers/specs/`，施工計畫在 `docs/superpowers/plans/`。

## 在自己的電腦啟動

需要 Node.js 22 以上和 Docker。

```bash
npm install
npx supabase start
```

把 `npx supabase status` 顯示的網址和 publishable key 填進 `.env.local`（格式見 `.env.example`），然後：

```bash
npm run dev
```

## 測試

```bash
npm run typecheck
npm run test:unit
```

以下兩個要先執行 `npx supabase start`：

```bash
npm run test:db
npm run test:e2e
```

- `test:db`：權限、家庭密碼、客人連結、兩人同時修改、復原
- `test:e2e`：用瀏覽器模擬兩支手機。每項測試各自建立一個家庭，所以只能測本機

## 部署

1. 建立 Supabase 專案，執行 `npx supabase link` 和 `npx supabase db push` 套用 `supabase/migrations/`。
2. Supabase 後台 → Authentication → Sign In / Providers：開啟「Allow anonymous sign-ins」。
3. Supabase 後台 → Realtime → Settings：關閉「Allow public access」。沒關的話，知道旅程編號的人可以收到「有人修改了」的通知（看不到內容）。
4. Vercel 專案只設定兩個環境變數：`NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`。不要放 service_role 金鑰。
5. 要用「查路況和開車時間」時，到 [TomTom](https://my.tomtom.com/) 免費申請金鑰（不用信用卡），在 Vercel 加上環境變數 `TOMTOM_KEY`，再重新部署一次。沒有設定時，按了會說還沒開通，其他功能不受影響。

## 家庭和密碼

家人的名字、大頭貼和密碼只存在資料庫。沒有建立家庭的畫面，第一次由管理資料庫的人執行：

```sql
select private.create_family('家庭密碼', array['第一位', '第二位']);
```

之後名字、大頭貼和密碼都在 app 的「家人」頁修改。全家都忘記密碼、也沒有手機還登入著時，才需要改資料庫：

```sql
update public.families set password_hash = private.new_password_hash('新密碼');
```

## 更新網站

推送程式碼**不會**自動更新網站。更新時先推送，再到 Vercel 建立一次正式部署：只上傳 `package.json` 和 `vercel.json`（排程寫在裡面），安裝指令改成下載這個公開儲存庫的指定 commit 後執行 `npm ci`。在 Vercel 連接 GitHub 之後，就能改成推送後自動更新。

有新的 `supabase/migrations/` 時，**先更新資料庫，再更新網站**。

免費的 Supabase 專案一週沒人用會暫停。`vercel.json` 的排程每天三次打開 `/api/awake`，讓資料庫保持使用中。如果還是被暫停，到後台按「Restore」就會恢復，資料不會不見。

## 程式怎麼分

- `supabase/migrations/`：資料表、權限，以及所有寫入用的函式。前端不能直接改資料表。
- `src/lib/ops.ts`：把一個操作套用到行程上。畫面先套用，伺服器確認後再以伺服器為準。
- `src/lib/tripStore.ts`：送出、重試、離線快取、收到通知後重讀。
- `src/lib/api.ts`：唯一呼叫 Supabase 的檔案。
- `src/lib/weather.ts`、`src/lib/places.ts`：天氣由每支手機直接向 [Open-Meteo](https://open-meteo.com/) 查，不經過伺服器；常去的城市內建座標。
- `src/lib/geo.ts`、`src/components/trip/PlacePicker.tsx`、`src/lib/useLeaflet.ts`：地圖和地點位置來自 [OpenStreetMap](https://www.openstreetmap.org/copyright)。加地點時由人從清單挑選（或拖動地圖對準），不會自動猜；挑好的位置存進資料庫，全家共用。請遵守它的[查詢規定](https://operations.osmfoundation.org/policies/nominatim/)和[地圖規定](https://operations.osmfoundation.org/policies/tiles/)：每秒最多 1 次、不能邊打字邊查、要標出處、不能預先下載。
- `src/lib/kinds.ts`、`src/lib/stays.ts`：行程的種類；住宿只存一筆，再算出每一天。
- `src/lib/photos.ts`：照片來自[維基共享資源](https://commons.wikimedia.org/)和觀光署的旅宿資料，都由手機直接讀，只存網址和出處。`public/tw-hotels.json` 用 `node scripts/tw-hotels.mjs` 更新。
- `src/app/api/photo/`、`src/lib/safeGet.ts`：讀使用者貼的網頁，找裡面的照片。
- `src/art/landmarks.ts`：每個國家的背景顏色和三個代表物。`src/lib/zones.ts` 加新的國家時，這裡也要加。
- `src/app/api/traffic/`、`src/lib/traffic.ts`：路況。按了按鈕才查，金鑰只在伺服器。
- `src/components/trip/`：旅程頁的各個區塊。
