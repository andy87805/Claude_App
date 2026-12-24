# 第 3 份：打包清單、天氣、護照 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 每個人有自己的打包清單，看得到每天的天氣，到一站蓋一個章，而且免費的資料庫不會因為沒人用而被暫停。

**Architecture:** 蓋章是地點的一個欄位（走現有的 `stop.update`，所以同步、復原、最近修改都直接可用）。打包是新的資料表，修改也走現有的 `apply_op`，但紀錄標成 `merged`，不出現在「最近修改」。天氣由每支手機直接向 Open-Meteo 查，存在手機裡 3 小時。

**Tech Stack:** 現有的 Next.js 16、React 19、TypeScript、Supabase；不加套件。

**Spec:** `docs/superpowers/specs/2026-12-24-family-trip-planner-design.md` 第 3 節（打包頁、動效表）、第 4 節（天氣、打包清單、蓋章護照）、第 6、7、8 節

## Global Constraints

- 白底貼紙小卡風格，沿用 `globals.css` 變數和 `motion.ts`；360、390、1280 沒有橫向捲動；按鈕至少 44px；`prefers-reduced-motion` 全部直接切換。
- 資料先更新，動畫只是演出；離線時可以看、不能改。
- 自己的清單：新增、刪除、打勾，內容自訂；家人的清單看得到、改不了，直接呼叫資料庫也一樣。
- 資料庫只新增 `0004_*.sql`，不改 0001–0003；已經存在的旅程、行程和手機上的舊快取都要照常能用。
- 不花錢、不綁卡、不用金鑰。天氣資料標示「Open-Meteo」並附連結。
- 家人的圖和名字不進儲存庫；測試用甲乙丙。e2e 不連真的天氣服務，用攔截回應。
- 部署順序：先套用資料庫，再更新網站。

## 和規格不同的地方（查過後決定）

- **天氣由手機直接查，不經過自己的伺服器。** 免費額度按網路位址計算；雲端主機的位址是大家共用的，實測在共用位址上第一次查就被拒絕（`Daily API request limit exceeded`）。快取 3 小時改存在各自的手機。
- **城市座標先查內建表，再查 Open-Meteo。** 實測「台南、高雄、台北、墾丁、花蓮」都查不到，不限國家時「台南」會變成中國的村子。內建台灣各縣市與常見景點、日韓等熱門城市；其他才用查詢服務，並用時區限制國家。畫面標出用的是哪裡的天氣。
- **每日排程只負責維持資料庫。** 官方說「每天幾次資料庫請求」通常足夠，所以一天三次（Vercel 免費版每個排程一天一次、最多 100 個）。
- **打包圖示不存資料庫**，依名稱即時挑；不做排序，依加入順序。

## Review Focus

1. 上線前就建立的旅程、手機裡的舊快取（沒有 `packs`、`stamped`）→ 打開不會壞，離線也一樣。（Task 1、2）
2. 天氣服務被拒、逾時、離線、城市寫錯字或沒填 → 其他功能照常，不出現空白溫度或 `NaN`。（Task 5）
3. 連按打勾、連續加好幾樣、另一支手機同時開著同一個人的清單 → 最後結果一致，沒有重複。（Task 2、4）
4. 旅程還沒開始、當天全部蓋完、已經結束 → 主角卡的文字和按鈕合理，不會叫人去蓋未來的章。（Task 3）
5. 清單 0 樣、60 樣、名稱 40 字 → 打包頁不破版。（Task 4）

---

### Task 1: 資料庫：蓋章與打包

**Files:**
- Create: `supabase/migrations/0004_pack_stamps.sql`、`tests/db/pack.test.ts`
- Modify: `src/lib/types.ts`

**Interfaces:**
- Produces: `Stop.stamped?: boolean`（舊快取沒有）；`StopPatch` 加 `stamped`；`type PackItem = { id: string; memberId: string; name: string; done: boolean }`；`Snapshot.packs?: PackItem[]`（依加入順序，不含已移除的成員）；`Op` 加 `{ t: 'pack.add'; id: string; name: string }`、`{ t: 'pack.set'; id: string; done: boolean }`、`{ t: 'pack.remove'; id: string }`
- 資料表 `pack_items(id, trip_id, member_id, seq, name, done)`；RLS：同旅程可讀，前端不能直接寫
- 函式 `awake()`：只查一次 `trips` 是否有資料，給 `anon` 執行，不回傳任何內容

- [ ] **Step 1: 失敗測試**
  - 「新成員的清單有三樣」：建立者、預先放好的家人、連結加入的新人，各有 `證件、充電器、換洗衣物`，都沒勾
  - 「自己可以加、勾、刪」：`apply_op` 三種操作後 `get_trip().packs` 正確；`rev` 每次加 1；`changes` 沒有多出任何一筆
  - 「家人改不了」：乙對甲的項目 `pack.set`、`pack.remove` 都是 `not_yours`，內容不變；直接 `from('pack_items').update/insert/delete` 都是 `42501`；外人讀不到
  - 「同一個操作重送只算一次」：同 `p_id` 送兩次 `pack.add`，只有一樣
  - 「限制」：名稱空白、41 字、第 101 樣 → `invalid_input`；勾一個已刪除的 → `gone`
  - 「蓋章」：`stop.update {stamped:true}` 後 `stops[0].stamped === true`，`undo_change` 後回到 `false`；`stamped: 'x'` → `invalid_input`
  - 「anon 可以呼叫 `awake`，其他函式不行」
- [ ] **Step 2: 執行確認失敗** — `npm run test:db`，Expected: 新測試 FAIL（沒有 `packs`）
- [ ] **Step 3: 實作** — `stops` 加 `stamped boolean not null default false`；重建 `stop_json`、`write_stop`、`run_op`、`commit_op`、`get_trip`（其餘內容照原樣）。`members` 新增後的 trigger 放三樣預設物品，並替現有未移除的成員補上。`commit_op` 對 `pack.%` 寫入紀錄時 `merged = true`。`apiError.ts` 認得 `not_yours`
- [ ] **Step 4: 全部資料庫測試通過**，並確認從 0003 升級：先套 0001–0003、放入一趟旅程，再套 0004，旅程讀得到且每人三樣
- [ ] **Step 5: Commit** — `資料庫：蓋章和打包清單`

### Task 2: 前端套用打包與蓋章操作

**Files:**
- Create: `src/lib/pack.ts`、`tests/unit/pack.test.ts`
- Modify: `src/lib/ops.ts`、`src/lib/describe.ts`、`src/lib/board.ts`、`src/lib/useNews.ts`、`src/lib/tripStore.ts`
- Test: `tests/unit/{ops,describe,tripStore}.test.ts`

**Interfaces:**
- Produces: `packOf(view: Snapshot, memberId: string): PackItem[]`；`packIcon(name: string): string`（認不出來是 `box`）；`COMMON: string[]`；`isRainGear(name: string): boolean`

- [ ] **Step 1: 失敗測試**
  - `applyOp` 三種打包操作、對舊快照（沒有 `packs`）也不丟例外；勾已不存在的項目維持原樣
  - `packIcon`：`手機充電器→charger`、`護照→passport`、`摺疊傘→umbrella`、`防曬乳→sunscreen`、`牙刷→toothbrush`、`外套→clothes`、`感冒藥→medicine`、`神奇小物→box`
  - `isRainGear`：`雨傘`、`雨衣`、`摺疊傘` 為真；`雨刷俠公仔`、`傘兵` 不強求，只驗 `防曬乳` 為假
  - `describe`：蓋章是「乙在「安平古堡」蓋章了」，取消是「乙取消了「安平古堡」的蓋章」；看板 `news` 為 `乙蓋章安平古堡`
- [ ] **Step 2: 確認失敗** — `npx vitest run --project unit`
- [ ] **Step 3: 實作** — 常帶的東西：牙刷、防曬乳、雨傘、水壺、帽子、墨鏡、泳衣、毛巾、外套、藥品、行動電源、耳機、拖鞋、零食
- [ ] **Step 4: 通過，型別檢查 0 錯**
- [ ] **Step 5: Commit** — `打包和蓋章的操作`

### Task 3: 蓋章、護照與下一站

**Files:**
- Create: `src/components/trip/PassportTile.tsx`、`src/components/trip/StampButton.tsx`、`tests/e2e/passport.spec.ts`
- Modify: `src/lib/next.ts`、`HeroTile.tsx`、`StopCard.tsx`、`TripScreen.tsx`、`globals.css`
- Test: `tests/unit/next.test.ts`

**Interfaces:**
- Produces: `nextStop(timed: Timed[]): Timed | null`（第一個沒蓋章的；都蓋了或沒有地點為 null，取代原本依時間的版本）；`canStamp(dayDate: string, today: string): boolean`（`dayDate <= today`）

- [ ] **Step 1: 失敗測試**
  - 單元：`nextStop` 0 站、都沒蓋、蓋了第一站、跳著蓋（1、3 蓋了 → 2）、全蓋；`canStamp` 昨天／今天為真、明天為假
  - e2e（用昨天到明天的旅程）：今天按「到了，蓋章」→ 主角換到下一站、護照「1 / 2」、另一支手機 2 秒內看到、看板說明；全部蓋完顯示「今天都走完了」且沒有蓋章按鈕；行程卡展開可以「取消蓋章」，護照數字跟著減；明天那一天沒有蓋章按鈕；還沒開始的旅程顯示倒數、沒有蓋章按鈕；減少動態效果時功能相同
- [ ] **Step 2: 確認失敗**
- [ ] **Step 3: 實作** — 護照：全旅程的地點依天排列，蓋過的是歪斜的圓章（貼紙＋日期），沒蓋的是淡色虛線圓；每站可點，換到那天並打開那張卡。印章動畫：從上方落下壓到主角卡，再縮小飛進護照（護照不在畫面上就只壓一下），落地時那一格彈一下
- [ ] **Step 4: 通過，360／390／1280 截圖親眼看過**
- [ ] **Step 5: Commit** — `到了就蓋章，收進護照`

### Task 4: 打包頁

**Files:**
- Create: `src/art/pack.ts`、`src/components/PackIcon.tsx`、`src/components/trip/PackPage.tsx`、`tests/e2e/pack.spec.ts`
- Modify: `DayTabs.tsx`（最後加「打包」）、`TripScreen.tsx`、`globals.css`
- Test: `tests/unit/sticker.test.tsx`

**Interfaces:**
- Consumes: `packOf`、`packIcon`、`COMMON`、`CatInCase`、`flyTo`
- Produces: `<PackPage rain={{ day: number }[]} />`，`rain` 由 Task 5 提供，本 task 先傳空陣列；`<DayTabs … pack={boolean} onPack={() => void} />`

- [ ] **Step 1: 失敗測試**
  - 單元：`packIcon` 會回傳的每個圖示都有圖
  - e2e：底部按「打包」→ 看板「打包行李／還有3樣沒裝」，貓在行李箱裡，「0 / 3」；勾一樣 → `1 / 3` 且重新整理後還在；加「泳鏡」→ 第 4 樣；按常用的「雨傘」→ 加入後從常用清單消失；刪除；加同名的 → 不重複，並提示已經有了
  - e2e：另一支手機的乙看得到甲的 `1 / 4`，點甲只能看，沒有打勾、刪除、輸入框；甲再勾一樣，乙 2 秒內更新；從打包按日期回到行程
  - e2e：連按 5 樣，全部裝好，只送 5 次且結果正確；60 樣和 40 字名稱不會橫向捲動；離線時看得到、按鈕停用；減少動態效果
- [ ] **Step 2: 確認失敗**
- [ ] **Step 3: 實作** — 勾選是整列一顆 `role="checkbox"` 的按鈕；裝好時圖示飛進行李箱、箱子縮一下、貓縮頭再探出來；全部裝好看板「全部裝好了」。切到打包時離開行程不影響在線狀態；切回來停在原本那一天
- [ ] **Step 4: 通過，截圖親眼看過**
- [ ] **Step 5: Commit** — `每個人自己的打包清單`

### Task 5: 天氣

**Files:**
- Create: `src/lib/places.ts`、`src/lib/weather.ts`、`src/lib/useWeather.ts`、`src/components/trip/WeatherTile.tsx`、`tests/unit/weather.test.ts`、`tests/e2e/weather.spec.ts`
- Modify: `Scene.tsx`、`HeroTile.tsx`、`TripScreen.tsx`、`PackPage.tsx`、`globals.css`、`tests/e2e/helpers.ts`（預設攔截天氣網址）

**Interfaces:**
- Produces: `type Spot = { name: string; lat: number; lon: number }`；`knownPlace(city: string, tz: string): Spot | null`；`type Sky = 'sun' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm'`；`skyOf(code: number): Sky`；`type DayWeather = { date: string; sky: Sky; high: number; low: number; rain: number | null }`；`willRain(w: DayWeather): boolean`（天空是雨、雷雨，或降雨機率 ≥ 50）；`useWeather(view: Snapshot): Record<dayId, WeatherInfo>`，`WeatherInfo = { spot: string | null; day: DayWeather | null; at: string | null; why: 'ok' | 'no-city' | 'not-found' | 'too-far' | 'past' | 'failed' | 'loading' }`

- [ ] **Step 1: 失敗測試**
  - 單元：`knownPlace` 認得 `台南`、`臺南市`、`台南安平`、` 台南 `、`墾丁`、`東京`；不認得回 null；`skyOf` 0、3、45、61、75、95；`willRain` 三種情況；讀回應時缺值、數量不符不會產生 `NaN`
  - e2e（攔截回應、旅程從今天開始）：填城市「台南」→ 天氣卡「27° / 21°」「降雨 70%」「台南」，主角場景 `data-sky="rain"`；第 2 天沒填城市 → 沿用台南並標出；60 天後的旅程 → 「出發前 16 天會有預報」、場景晴天；服務回 429 → 有舊資料就顯示並標更新時間，沒有就說「現在查不到天氣」；找不到城市 → 「找不到這個城市」；3 小時內重開不再送請求；打包頁雨傘旁有「第 1 天會下雨」，沒有雨具時出現「第 1 天會下雨，加入雨傘」；頁面有 Open-Meteo 連結
- [ ] **Step 2: 確認失敗**
- [ ] **Step 3: 實作** — 請求 `https://api.open-meteo.com/v1/forecast?latitude&longitude&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone&forecast_days=16`；座標四捨五入到 0.01 度；逾時 8 秒；同一座標同時只送一次；快取 `weather:<lat>,<lon>`。查詢城市 `https://geocoding-api.open-meteo.com/v1/search?name&count=1&language=zh&countryCode`，結果（含找不到）也快取。國家由旅程時區決定，對應多國的時區不限制國家。城市空白時沿用前面最近一天的城市，再沒有就請家人填。場景：雨和雷雨變暗並落雨、雪落雪、陰天多雲、霧加薄霧
- [ ] **Step 4: 通過，雨天和晴天截圖親眼看過**
- [ ] **Step 5: Commit** — `每天的天氣和雨天場景`

### Task 6: 維持資料庫、收尾與上線

**Files:**
- Create: `src/app/api/awake/route.ts`、`vercel.json`
- Modify: `README.md`
- Test: `tests/e2e/join.spec.ts`（`/api/awake` 回 204，連不到資料庫時回 502）

- [ ] **Step 1: 失敗測試** — `GET /api/awake` 狀態 204、沒有內容、`cache-control: no-store`
- [ ] **Step 2: 實作** — 呼叫 `rpc/awake`；`vercel.json` 三個排程 `0 1 * * *`、`0 9 * * *`、`0 17 * * *`。README 寫明部署方式、排程和更新資料庫的順序
- [ ] **Step 3: 全部檢查** — typecheck 0 錯；unit、db、e2e 全過；CPU 降速 4 倍時勾打包、蓋章期間 >50ms 的長工作 ≤ 2；360／390／1280 看過行程、打包、雨天、離線
- [ ] **Step 4: 獨立審查**，Critical／Important 修完
- [ ] **Step 5: 上線** — 套用 0004 到雲端、看安全檢查建議、推送、部署到同一個網址（上傳檔案要包含 `vercel.json`，排程才會建立）、確認網站與排程、打開 `/api/awake`
