# 共用行程與即時同步 Implementation Plan（第 1 份，共 4 份）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 家人點連結、選「我是誰」就能加入同一趟旅程，任何人改行程，其他手機 2 秒內看到。

**Architecture:** 瀏覽器直接連 Supabase。所有寫入都走資料庫函式，讀取受 RLS 保護。每次修改是一個「操作」（Op）：前端先用純函式 `applyOp` 套在畫面上，再送到伺服器的 `apply_op`；伺服器寫入一筆修改紀錄並廣播版本號，其他手機收到後重新讀整份行程，所以大家最後一定一致。

**Tech Stack:** Next.js 16、React 19、TypeScript、Supabase（Postgres 17＋匿名登入＋Realtime）、fractional-indexing、Vitest、Playwright。

**Spec:** `docs/superpowers/specs/2026-12-24-family-trip-planner-design.md`

## 四份計畫

| 份 | 內容 | 做完看得到什麼 |
|---|---|---|
| **1（本份）** | 旅程、成員、行程編輯、同步、復原、離線 | 能真的一起排行程，畫面先求整齊好用 |
| 2 | 樣稿的畫面與動效、手機加到主畫面 | 布偶貓、翻牌看板、貼紙小卡 |
| 3 | 打包清單、天氣、蓋章護照 | 第二、三塊功能 |
| 4 | Google 搜尋、地圖、路線、幫我排順、用量上限 | 用 Demo Key 測試；綁不綁卡由使用者決定 |

後面三份在前一份完成後才寫，這樣能依實際程式調整。

## Global Constraints

- 介面文字一律繁體中文。家人輸入的文字只當純文字顯示，不得使用 `dangerouslySetInnerHTML`。
- 不用註冊、不用密碼。從點連結到看到行程不超過 3 個步驟。
- 所有服務都用免費方案；本份不使用任何 Google API，只產生 Google 地圖連結。
- 家人的圖和名字不放進儲存庫，測試資料用「甲、乙、丙」。
- 金鑰只放環境變數。`service_role` 金鑰不得出現在前端程式或儲存庫。
- 一趟旅程最多 10 位成員、30 天。名稱最多 40 字，備註最多 500 字。
- 360、390、1280 寬度沒有橫向捲動；所有操作都能用鍵盤完成；觸控目標至少 44px。
- 離線時可看不可改。
- 時間以「當天 0 點起的分鐘數」存成整數，日期存 `YYYY-MM-DD`，不做時區換算。

## Review Focus

1. 手機鎖屏幾小時後再打開：要自動拿到最新行程，不能停在舊畫面。→ Task 6
2. 網路不穩，同一個操作送了兩次：只能生效一次，不能多出一個地點。→ Task 4
3. 行程排過半夜：顯示「次日 00:20」，不能變成 24:20 或當天 00:20。→ Task 5
4. 用注音選字時按 Enter：不能把打到一半的字送出。→ Task 8
5. 已加入的人又點一次邀請連結：直接進旅程，不能變成第二個人。→ Task 2、Task 7

## 檔案

| 檔案 | 負責 |
|---|---|
| `supabase/migrations/0001_trips.sql` | 資料表、RLS、建立旅程、讀取 |
| `supabase/migrations/0002_members.sql` | 邀請、加入、救援、成員管理、版本號廣播 |
| `supabase/migrations/0003_ops.sql` | 套用操作、紀錄、復原 |
| `src/lib/types.ts` | 共用型別 |
| `src/lib/rank.ts` | 排序鍵 |
| `src/lib/ops.ts` | 前端套用操作 |
| `src/lib/schedule.ts` | 推算抵達時間 |
| `src/lib/gmaps.ts` | Google 地圖連結 |
| `src/lib/api.ts` | 呼叫 Supabase（唯一接觸 supabase-js 的檔案） |
| `src/lib/tripStore.ts` | 同步、佇列、離線快取 |
| `src/lib/avatar.ts`、`src/lib/useAvatars.ts` | 大頭貼縮圖；依 `avatarRev` 只重抓有變的 |
| `src/app/{page,new/page,join/page,trip/page}.tsx` | 四個頁面 |
| `src/components/trip/*.tsx` | 旅程頁的各區塊 |
| `tests/{unit,db,e2e}/` | 純函式／資料庫／兩支手機 |

## 共用型別（Task 1 建立，所有任務使用）

```ts
// src/lib/types.ts
export type Mode = 'drive' | 'transit' | 'walk'
export type Day = { id: string; date: string; title: string; city: string; startMin: number; mode: Mode }
export type Stop = { id: string; dayId: string; rank: string; name: string; placeId: string | null
  stayMin: number; fixedMin: number | null; sticker: string; note: string; deleted: boolean }
export type Leg = { fromStop: string; toStop: string; mode: Mode; minutes: number | null }
export type Member = { id: string; name: string; isOwner: boolean; joined: boolean; avatarRev: number }
export type Change = { id: string; rev: number; memberId: string; at: string; op: Op
  label: string; undone: boolean; undoOf: string | null } // label：修改當時的地點或日期名稱
export type Trip = { id: string; name: string; startDate: string; endDate: string; tz: string; rev: number }
export type Snapshot = { trip: Trip; me: string; days: Day[]; stops: Stop[]; legs: Leg[]
  members: Member[]; changes: Change[] } // changes：新到舊，最多 50 筆

export type Op =
  | { t: 'stop.add'; stop: Omit<Stop, 'deleted'> }
  | { t: 'stop.update'; id: string; patch: Partial<Pick<Stop, 'name' | 'placeId' | 'stayMin' | 'fixedMin' | 'sticker' | 'note'>> }
  | { t: 'stop.move'; id: string; dayId: string; rank: string }
  | { t: 'stop.remove'; id: string }
  | { t: 'stop.restore'; id: string }
  | { t: 'day.update'; id: string; patch: Partial<Pick<Day, 'title' | 'city' | 'startMin' | 'mode'>> }
  | { t: 'leg.set'; fromStop: string; toStop: string; mode: Mode; minutes: number | null }
```

資料庫欄位用 snake_case，`get_trip` 回傳時轉成上面的名稱。錯誤一律 `raise exception '<代碼>'`，代碼只有：`not_member`、`not_owner`、`invite_invalid`、`recovery_required`、`recovery_invalid`、`trip_full`、`invalid_input`、`gone`、`undo_conflict`。

---

### Task 1: 專案骨架、資料表與存取權限

**Files:**
- Create: `package.json`、`tsconfig.json`、`next.config.ts`、`vitest.config.ts`、`src/lib/types.ts`、`src/app/layout.tsx`、`src/app/page.tsx`、`.gitignore`、`.env.example`、`supabase/config.toml`、`supabase/migrations/0001_trips.sql`、`tests/db/helpers.ts`
- Test: `tests/db/access.test.ts`

**Interfaces:**
- Produces（SQL）：
  - `create_trip(p_name text, p_start date, p_end date, p_tz text, p_my_name text, p_others text[]) returns jsonb` → `{ tripId, inviteCode, recoveryCode }`
  - `get_trip(p_trip uuid) returns jsonb` → `Snapshot`
  - `my_trips() returns jsonb` → `{ id, name, startDate, endDate }[]`，依 `startDate` 排序
  - `my_member(p_trip uuid) returns uuid`：目前登入者在該旅程的成員編號，沒有則 null
- Produces（測試）：`helpers.ts` 匯出 `newUser(): Promise<SupabaseClient>`（匿名登入）、`newTrip(user, others?: string[]): Promise<{ tripId; inviteCode; recoveryCode }>`

資料表：`trips`、`invites(trip_id, code_hash, active)`、`trip_recovery(trip_id, code_hash)`、`members(id, trip_id, name, is_owner, removed)`、`member_sessions(user_id, member_id)`、`member_avatars(member_id, data, rev)`、`days`、`stops`、`legs`（主鍵 `from_stop, to_stop`）、`changes`。`stops.rank` 用 `collate "C"`。所有表開啟 RLS，只有 `select` 政策且條件為 `my_member(trip_id) is not null`；`invites` 和 `trip_recovery` 沒有任何政策。前端角色沒有寫入權限，寫入只能走 `security definer` 函式，並固定 `set search_path = ''`。

代碼的產生：邀請碼為 32 位十六進位；救援碼為 16 位大寫十六進位，顯示成 `XXXX-XXXX-XXXX-XXXX`。資料庫只存 SHA-256。

- [ ] **Step 1: 建立骨架並安裝套件**

套件：`next react react-dom @supabase/supabase-js fractional-indexing`；開發用 `typescript vitest supabase @playwright/test @types/react @types/node jsdom @testing-library/react`。`package.json` 指令：`dev`、`build`、`typecheck`（`tsc --noEmit`）、`test:unit`（`vitest run tests/unit`）、`test:db`（`vitest run tests/db`）、`test:e2e`（`playwright test`）。`supabase/config.toml` 設 `enable_anonymous_sign_ins = true`，測試用的匿名登入上限設 1000。

Run: `npx supabase start && npm run typecheck`（需要 Docker；雲端環境先執行 `dockerd &`）
Expected: 印出本機 API 網址；型別檢查無錯誤

- [ ] **Step 2: 寫失敗的測試 `tests/db/access.test.ts`**

```ts
test('建立旅程後，每一天和成員都在', async () => {
  const a = await newUser()
  const { tripId } = await newTrip(a, ['乙', '丙']) // 2027-02-10 到 2027-02-12
  const { data } = await a.rpc('get_trip', { p_trip: tripId })
  expect(data.days.map((d: Day) => d.date)).toEqual(['2027-02-10', '2027-02-11', '2027-02-12'])
  expect(data.days[0]).toMatchObject({ startMin: 540, mode: 'drive' })
  expect(data.members.map((m: Member) => [m.name, m.isOwner, m.joined])).toEqual([['甲', true, true], ['乙', false, false], ['丙', false, false]])
})
test('外人讀不到任何資料', async () => {
  const { tripId } = await newTrip(await newUser()); const x = await newUser()
  expect((await x.rpc('get_trip', { p_trip: tripId })).error?.message).toBe('not_member')
  for (const t of ['trips', 'members', 'days', 'stops', 'legs', 'changes', 'member_avatars', 'invites', 'trip_recovery'])
    expect((await x.from(t).select('*')).data ?? []).toEqual([])
})
test('成員也不能繞過函式直接寫入', async () => {
  const a = await newUser(); const { tripId } = await newTrip(a)
  await a.from('trips').update({ name: '被改了' }).eq('id', tripId)
  expect((await a.rpc('get_trip', { p_trip: tripId })).data.trip.name).toBe('測試旅程')
})
test.each([['31 天', '2027-02-01', '2027-03-03'], ['結束早於開始', '2027-02-10', '2027-02-09']])('拒絕 %s', async (_, s, e) => {
  const r = await (await newUser()).rpc('create_trip', { p_name: 'x', p_start: s, p_end: e, p_tz: 'Asia/Taipei', p_my_name: '甲', p_others: [] })
  expect(r.error?.message).toBe('invalid_input')
})
```

- [ ] **Step 3: 確認失敗** — Run: `npm run test:db` Expected: FAIL，找不到函式 `create_trip`
- [ ] **Step 4: 寫 `0001_trips.sql`**，照上面的資料表與函式簽名
- [ ] **Step 5: 確認通過** — Run: `npx supabase db reset && npm run test:db` Expected: PASS
- [ ] **Step 6: Commit** — `git commit -m "建立專案骨架、旅程資料表與存取權限"`

---

### Task 2: 邀請、加入與成員管理

**Files:**
- Create: `supabase/migrations/0002_members.sql`
- Test: `tests/db/members.test.ts`

**Interfaces:**
- Consumes: Task 1 的資料表、`my_member`、`newUser`、`newTrip`
- Produces（SQL）：
  - `peek_invite(p_code text) returns jsonb` → `{ tripId, tripName, alreadyMember: boolean, members: { id, name, isOwner, avatar: string | null }[] }`
  - `join_trip(p_code text, p_member uuid, p_new_name text, p_recovery text) returns uuid`：`p_member` 和 `p_new_name` 擇一；已是成員者直接回傳原成員編號
  - `rotate_invite(p_trip uuid) returns text`（新邀請碼）、`remove_member(p_trip uuid, p_member uuid)`、`delete_trip(p_trip uuid)`：只有建立者
  - `save_member(p_trip uuid, p_member uuid, p_name text, p_avatar text)`：建立者可改所有人，其他人只能改自己；`p_member` 為 null 時新增（只有建立者）；`p_avatar` 為 null 表示不變，上限 120,000 字元，必須以 `data:image/` 開頭
  - `get_avatars(p_trip uuid) returns jsonb` → `{ [memberId]: { rev, data } }`

  - 廣播：`trips.rev` 改變時，由觸發器呼叫 `realtime.send(jsonb_build_object('rev', new.rev), 'change', 'trip:' || new.id, true)`。只送版本號，不送內容，被移除的人就算還連著也看不到資料。會改到成員的函式都要把 `rev` 加 1；`delete_trip` 先加 1 再刪除
  - `realtime.messages` 政策：只有成員能加入 `trip:<id>` 頻道（broadcast 可收，presence 可收可送）。不要對這張表執行 `alter table`，官方文件說明會失敗

- [ ] **Step 1: 寫失敗的測試**，每個 `test` 斷言如下

```ts
test('選「我是乙」就加入，換手機可以再選一次', …)   // 兩個不同使用者用同一碼選乙，都回傳乙的 id，成員數仍為 3
test('已加入的人再點連結，不會變成第二個人', …)       // 第二次 join_trip(p_new_name:'丁') 回傳原 id；peek_invite.alreadyMember === true
test('不在名單上可以輸入名字加入', …)                // 成員數 +1，joined === true
test('第 11 位被拒絕', …)                           // error 'trip_full'
test('冒用建立者要救援碼', …)                       // 不給碼 'recovery_required'；給錯 'recovery_invalid'；給對則成功（小寫、沒有連字號也接受）
test('換新連結後舊的失效，已加入的人不受影響', …)      // 舊碼 'invite_invalid'；乙仍能 get_trip
test('被移除的人立刻讀不到，也不出現在名單', …)        // 乙 get_trip 'not_member'；不能移除建立者 → 'invalid_input'
test('非建立者不能換連結、移除別人、刪除旅程、改別人的名字', …) // 全部 'not_owner'
test('大頭貼：太大或不是圖片被拒絕，存入後 avatarRev 加 1', …)
test('乙加入、改名字時，甲 2 秒內收到廣播，內容只有 { rev }；外人加入頻道得到 CHANNEL_ERROR', …)
```

- [ ] **Step 2: 確認失敗** — Run: `npm run test:db -- members` Expected: FAIL，找不到函式 `peek_invite`
- [ ] **Step 3: 寫 `0002_members.sql`**。被移除的成員保留資料列（`removed = true`）供修改紀錄顯示名字，並刪除其 `member_sessions`
- [ ] **Step 4: 確認通過** — Run: `npx supabase db reset && npm run test:db` Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "加入邀請連結、認領身分與成員管理"`

---

### Task 3: 排序鍵與前端套用操作

**Files:**
- Create: `src/lib/rank.ts`、`src/lib/ops.ts`
- Test: `tests/unit/rank.test.ts`、`tests/unit/ops.test.ts`

**Interfaces:**
- Consumes: `src/lib/types.ts`
- Produces:
  - `rankBetween(a: string | null, b: string | null): string`
  - `rankAt(stops: Stop[], index: number): string`：`stops` 為已排序且不含被移動者；回傳插在 `index` 位置的鍵
  - `dayStops(s: Snapshot, dayId: string): Stop[]`：去掉已刪除的，依 `rank`、再依 `id` 排序（用 `<` 比較，不用 `localeCompare`）
  - `applyOp(s: Snapshot, op: Op): Snapshot`：不改動傳入的物件；目標不存在或已刪除時原樣回傳

兩支手機同時插在同一處時，鍵不能相同，所以取中點後隨機往左右縮 8 次：

```ts
export function rankBetween(a: string | null, b: string | null): string {
  let lo = a, hi = b, k = generateKeyBetween(lo, hi)
  for (let i = 0; i < 8; i++) {
    if (Math.random() < 0.5) lo = k; else hi = k
    k = generateKeyBetween(lo, hi)
  }
  return k
}
```

- [ ] **Step 1: 寫失敗的測試**

```ts
test('連續插在同一處 200 次，順序仍正確且長度小於 200', …)
test('同一處產生 50 個鍵，至少 40 個不同', …)
test('前後鍵相同時，rankAt 仍能產生可用的鍵', () => {
  const s = [stop('a', 'a1'), stop('b', 'a1'), stop('c', 'a2')]
  const r = rankAt(s, 1); expect(r > 'a1' && r < 'a2').toBe(true) // 排到相同鍵的後面
})
test.each(allOps)('applyOp %s：結果正確且原物件不變', …) // 七種 Op 各一，先 structuredClone 再比對
test('移動已刪除的地點沒有作用', …)
test('leg.set 第二次會取代同一段，不會重複', …)
```

- [ ] **Step 2: 確認失敗** — Run: `npm run test:unit` Expected: FAIL，找不到模組
- [ ] **Step 3: 實作兩個檔案**
- [ ] **Step 4: 確認通過** — Run: `npm run test:unit` Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "加入排序鍵與前端套用操作"`

---

### Task 4: 伺服器套用操作、紀錄與復原

**Files:**
- Create: `supabase/migrations/0003_ops.sql`
- Test: `tests/db/ops.test.ts`

**Interfaces:**
- Consumes: Task 1、2 的資料表；`Op` 型別；Task 3 的 `applyOp`、`dayStops`、`rankBetween`
- Produces（SQL）：
  - `apply_op(p_trip uuid, p_id uuid, p_op jsonb) returns bigint`：`p_id` 由前端產生；同一個 `p_id` 再送一次直接回傳第一次的版本號
  - `undo_change(p_trip uuid, p_change uuid, p_id uuid, p_force boolean) returns bigint`：做出反向操作並記成一筆新紀錄，原紀錄標 `undone`

規則：在同一個交易裡先 `select … for update` 鎖住 `trips` 該列，再把 `rev` 加 1，所以版本號連續且不重複。`changes` 存 `before` 和 `after`，只包含被改的欄位。對已刪除的地點做 `update` 或 `move` 回 `gone`。復原時若目前值和 `after` 不同，且 `p_force` 為 false，回 `undo_conflict`。`patch` 出現未列出的欄位、名稱空白、超過長度、`stayMin` 不在 0–1440、`dayId` 不屬於該旅程，都回 `invalid_input`。

- [ ] **Step 1: 寫失敗的測試**

```ts
test('同一操作送兩次只生效一次', …)                 // 相同 p_id 的 stop.add 送兩次，回傳版本相同，地點只有 1 個
test('前端與伺服器結果一致', …)                     // 七種 Op 依序執行，每步 applyOp 的 days/stops/legs 與 get_trip 相同
test('兩人同時改不同欄位，都保留', …)                // Promise.all：甲改 note、乙改 stayMin
test('兩人同時移動不同地點，兩邊順序相同且沒有地點消失', …) // 6 站，兩個 client 各移 1 站，重複 20 次
test('兩人同時插在同一處，兩個都在，順序一致', …)
test('刪除優先：別人已刪除的地點改不了，但可以救回', …)  // update → 'gone'；undo 刪除 → 回到原本的日、順序和備註
test('復原後來又被改過的項目要先確認', …)             // 'undo_conflict'；p_force=true 後成功
test('非成員、別趟旅程的地點、未知欄位都被拒絕', …)      // 'not_member'、'invalid_input'、'invalid_input'
test('修改行程後，其他成員 2 秒內收到廣播', …)
test('紀錄只回傳最近 50 筆，新的在前', …)
```

- [ ] **Step 2: 確認失敗** — Run: `npm run test:db -- ops` Expected: FAIL，找不到函式 `apply_op`
- [ ] **Step 3: 寫 `0003_ops.sql`**。`label` 在寫入紀錄時存下當時的名稱
- [ ] **Step 4: 確認通過** — Run: `npx supabase db reset && npm run test:db` Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "加入伺服器端操作、修改紀錄與復原"`

---

### Task 5: 推算時間與 Google 地圖連結

**Files:**
- Create: `src/lib/schedule.ts`、`src/lib/gmaps.ts`
- Test: `tests/unit/schedule.test.ts`、`tests/unit/gmaps.test.ts`

**Interfaces:**
- Produces:
  - `type Timed = { stop: Stop; arrive: number | null; leave: number | null; lateBy: number; leg: Leg | null }`（`leg` 為從上一站過來的路段）
  - `schedule(day: Day, stops: Stop[], legs: Leg[]): Timed[]`
  - `clock(min: number | null): string` → `'09:05'`、`'次日 00:20'`、`'—'`
  - `placeUrl(stop: Stop): string`、`legUrl(from: Stop, to: Stop, mode: Mode): string`、`dayUrls(stops: Stop[], mode: Mode): string[]`

規則：路段沒有分鐘數時，之後的抵達為 null，直到遇到固定時間的站。固定時間的站：提早到就等到固定時間，晚到則 `arrive` 用實際時間並設 `lateBy`。沒有路段資料時，交通方式用當天預設。

- [ ] **Step 1: 寫失敗的測試**

```ts
test('09:30 出發，停 30 分，路上 20 分 → 10:20 到第二站', …)
test('缺少路段時間：後面顯示 —，固定 18:00 的站之後恢復推算', …)
test('應該 18:00 到卻 18:25 才到：lateBy 25，之後從 18:25 推算', …)
test('clock', () => { expect([clock(545), clock(1440 + 20), clock(null)]).toEqual(['09:05', '次日 00:20', '—']) })
test('placeUrl 有地點代碼時帶 query_place_id，名稱含 & 和空白時正確編碼', …)
  // https://www.google.com/maps/search/?api=1&query=…&query_place_id=…
test('legUrl 的 travelmode 是 driving、transit、walking', …)
test('dayUrls：6 站開車分成 2 條，每條最多 3 個中途點，第 2 條從第 1 條的終點開始', …)
test('dayUrls：大眾運輸回傳空陣列；少於 2 站回傳空陣列', …)
```

- [ ] **Step 2: 確認失敗** — Run: `npm run test:unit` Expected: FAIL，找不到模組
- [ ] **Step 3: 實作兩個檔案**
- [ ] **Step 4: 確認通過** — Run: `npm run test:unit` Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "加入時間推算與 Google 地圖連結"`

---

### Task 6: 同步核心

**Files:**
- Create: `src/lib/api.ts`、`src/lib/tripStore.ts`
- Test: `tests/unit/tripStore.test.ts`

**Interfaces:**
- Consumes: `applyOp`；Task 1、2、4 的資料庫函式
- Produces:
  - `api.ts`：`ensureSignedIn(): Promise<void>`，以及每個資料庫函式的同名駝峰包裝（`createTrip`、`getTrip`、`myTrips`、`peekInvite`、`joinTrip`、`rotateInvite`、`removeMember`、`deleteTrip`、`saveMember`、`getAvatars`、`applyOp` 命名為 `sendOp`、`undoChange`）；失敗丟出 `ApiError { code: string }`，連不上時 `code` 為 `'network'`
  - `subscribeTrip(tripId, me, cb: { onChange(rev: number): void; onOnline(memberIds: string[]): void; onStatus(up: boolean): void }): () => void`
  - `createTripStore(tripId: string, deps: Pick<Api, 'getTrip' | 'sendOp' | 'undoChange' | 'subscribeTrip'> & { storage: Storage }): TripStore`
  - `TripStore`：`start()`、`stop()`、`dispatch(op: Op): void`、`undo(changeId: string, force?: boolean): Promise<'ok' | 'conflict'>`、`getState(): TripState`、`subscribe(fn): () => void`
  - `type TripState = { view: Snapshot | null; status: 'loading' | 'live' | 'offline' | 'gone' | 'unavailable'; savedAt: string | null; online: string[]; notice: string | null }`

規則：`view` ＝ 伺服器快照依序套上尚未確認的操作。操作一次送一個，依順序。成功後，等快照的 `rev` 追上回傳的版本才移除該操作，畫面才不會閃回。`network` 錯誤重試 3 次（1、2、4 秒），`p_id` 不變；仍失敗就退回並設 `notice` 為「剛才的修改沒有存到，請再試一次」。其他錯誤立即退回。離線時 `dispatch` 不生效，`notice` 為「目前離線，連上網路後才能修改」。重新讀取的時機：啟動、收到較新的 `rev`、頻道重新連上、`visibilitychange` 變可見、`online` 事件；同時間只跑一個讀取，期間又有要求就再讀一次。快照存在 `localStorage` 的 `trip:<id>`。`not_member` 時狀態為 `gone` 並清掉快取。

- [ ] **Step 1: 寫失敗的測試**（假的 deps＋vitest 假計時器）

```ts
test('修改立刻出現在畫面，確認後不會閃回舊資料', …)      // 記錄每次 view，地點出現後不再消失
test('送出後斷線：用同一個 id 重試，成功後只有一筆', …)
test('重試 3 次都失敗：退回並顯示通知', …)
test('伺服器說 gone：退回該操作，後面排隊的照送', …)
test('等待確認時收到家人的修改，兩者都在畫面上', …)
test('手機鎖屏後再打開會重新讀取', …)               // 觸發 visibilitychange，getTrip 多呼叫 1 次
test('讀取中又收到 5 次通知，只再讀 1 次', …)
test('舊的讀取結果晚到，不會蓋掉較新的 rev', …)
test('離線啟動：顯示快取與存檔時間，dispatch 不改畫面', …)
test('被移除後狀態為 gone，快取已清除', …)
test('有網路但伺服器連不上：狀態為 unavailable，仍顯示快取', …)  // 畫面文字「行程暫時打不開」
```

- [ ] **Step 2: 確認失敗** — Run: `npm run test:unit -- tripStore` Expected: FAIL，找不到模組
- [ ] **Step 3: 實作兩個檔案**
- [ ] **Step 4: 確認通過** — Run: `npm run test:unit && npm run typecheck` Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "加入同步核心、重試與離線快取"`

---

### Task 7: 首頁、建立旅程、加入旅程

**Files:**
- Create: `src/app/new/page.tsx`、`src/app/join/page.tsx`、`src/lib/avatar.ts`、`src/lib/useAvatars.ts`、`src/app/globals.css`、`src/components/{Avatar,ShareLink}.tsx`、`playwright.config.ts`
- Modify: `src/app/page.tsx`、`src/app/layout.tsx`
- Test: `tests/e2e/join.spec.ts`

**Interfaces:**
- Consumes: `api.ts`
- Produces: 網址 `/`、`/new`、`/join#<邀請碼>`、`/trip?id=<旅程編號>`；`shrinkAvatar(file: File): Promise<string>`（192×192 PNG 的 data URL，保留透明）；`<Avatar memberId name size />`（沒有圖時用名字第一個字和固定顏色）

邀請碼放在 `#` 後面，不會送到伺服器記錄。建立完成頁顯示邀請連結（複製、手機分享）和救援碼，並寫明「換手機時要用，請截圖保存」。建立者可以一次選多張家人大頭貼，再逐一配上名字。顏色與字型沿用樣稿的變數（`--ink #14161d`、`--or #ff6a2b`、`--ye #ffc93a`、`--sk #bfe3ff`、`--pk #ff9ebc`、`--gr #3dbb83`、Chiron GoRound TC），完整動效留到第 2 份。

- [ ] **Step 1: 寫失敗的測試**

```ts
test('建立旅程 → 家人點連結 → 選我是乙 → 看到行程', …)  // 家人端點擊次數 ≤ 2（選人、進入）
test('已加入的人再點連結，直接進到行程', …)
test('舊連結顯示「這條連結已經換新了，請家人再傳一次」', …)
test('選建立者的名字會要求救援碼，輸入正確後進入', …)
test('名字是 <img src=x onerror=alert(1)> 時照字面顯示', …)
test.each([360, 390, 1280])('寬度 %i 沒有橫向捲動', …)   // 四個網址都檢查
```

- [ ] **Step 2: 確認失敗** — Run: `npm run test:e2e -- join --trace off` Expected: FAIL
- [ ] **Step 3: 實作頁面**
- [ ] **Step 4: 確認通過** — Run: `npm run test:e2e -- join --trace off` Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "加入首頁、建立旅程與加入旅程"`

---

### Task 8: 行程編輯頁

**Files:**
- Create: `src/app/trip/page.tsx`、`src/components/trip/{TripScreen,DayTabs,DayHeader,StopList,StopCard,AddStop,LegRow}.tsx`、`src/lib/stickers.ts`、`src/lib/useTrip.ts`
- Test: `tests/e2e/edit.spec.ts`、`tests/unit/addStop.test.tsx`

**Interfaces:**
- Consumes: `createTripStore`、`schedule`、`clock`、`gmaps.ts`、`rankAt`、`dayStops`
- Produces: `useTrip(tripId): TripState & Pick<TripStore, 'dispatch' | 'undo'>`；`guessSticker(name: string): string`；`STICKERS: { id: string; label: string; match: RegExp }[]`，24 種：station、airport、hsr、temple、historic、museum、beach、mountain、park、garden、nightmarket、restaurant、cafe、hotel、shopping、themepark、zoo、aquarium、hotspring、lake、island、church、theater、pin（預設）

畫面：日期分頁 → 當天標題／城市／出發時間／預設交通 → 地點清單（點開顯示抵達、離開、停留、固定時間、貼紙、備註、Google 地圖、從上一站導航、移到別天、刪除）→ 新增地點。路段列可換交通方式並手動填分鐘，按鈕標示「填入時間」。本份貼紙先用文字標籤，圖在第 2 份。拖曳用 pointer events，把手可用上下鍵移動，移動後焦點留在同一個把手上。

- [ ] **Step 1: 寫失敗的測試**

```ts
// addStop.test.tsx
test('注音選字中按 Enter 不送出，選完字再按才送出', …)   // isComposing: true 與 keyCode 229
test('只輸入空白不送出', …)
// edit.spec.ts
test('新增三站、填路段時間，抵達時間正確推算', …)
test('拖曳把第三站移到第一', …); test('用鍵盤上移、移到第 2 天', …)
test('固定 18:00 趕不上時顯示「會晚到 25 分」', …)
test('Google 地圖按鈕的網址正確並另開分頁', …)          // rel 含 noopener
test('備註打到一半時收到家人的修改，打的字不會不見', …)
test.each([360, 390, 1280])('寬度 %i 沒有橫向捲動', …)   // 地點名稱 40 字
```

- [ ] **Step 2: 確認失敗** — Run: `npm run test:unit -- addStop; npm run test:e2e -- edit --trace off` Expected: FAIL
- [ ] **Step 3: 實作**。文字欄位用本地草稿，離開欄位或停止輸入 800ms 才送出
- [ ] **Step 4: 確認通過** — 同 Step 2 指令 Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "加入行程編輯頁"`

---

### Task 9: 最近修改、在線狀態與旅程設定

**Files:**
- Create: `src/components/trip/{RecentChanges,OnlineBar,StatusBanner,TripSettings}.tsx`、`src/lib/describe.ts`
- Modify: `src/components/trip/TripScreen.tsx`
- Test: `tests/unit/describe.test.ts`、`tests/e2e/together.spec.ts`

**Interfaces:**
- Consumes: `TripState`、`TripStore.undo`、`api.ts`
- Produces: `describe(change: Change, s: Snapshot): string`，例如 `乙把「安平古堡」移到第 2 天`、`甲刪除「赤崁樓」`、`乙把「安平古堡」停留改成 90 分`、`甲復原了一項修改`

- [ ] **Step 1: 寫失敗的測試**（`together.spec.ts` 用兩個獨立的瀏覽器環境）

```ts
test('describe：七種操作與復原各有一句正確的說明，名字用當時的地點名稱', …)
test('甲新增地點，乙 2 秒內看到', …)                  // expect(...).toBeVisible({ timeout: 2000 })
test('甲乙同時拖曳不同地點，5 秒後兩邊順序相同，站數不變', …)
test('乙刪除地點，甲從最近修改復原，兩邊都回來', …)
test('復原後來又被改過的項目，先跳出確認', …)
test('斷線時顯示「離線」與存檔時間、按鈕停用；恢復後看到這段期間的修改', …) // context.setOffline
test('乙進來時甲看到乙在線，乙離開後消失', …)
test('建立者移除乙，乙的畫面顯示「你已經不在這趟旅程」', …)
test('換新連結、改名字、換大頭貼、刪除旅程可以操作；非建立者看不到這些按鈕', …)
```

- [ ] **Step 2: 確認失敗** — Run: `npm run test:unit -- describe; npm run test:e2e -- together --trace off` Expected: FAIL
- [ ] **Step 3: 實作**
- [ ] **Step 4: 確認通過** — 同 Step 2 指令 Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "加入修改紀錄、在線狀態與旅程設定"`

---

### Task 10: 上線給手機試用

**Files:**
- Create: `README.md`（啟動、測試、部署方式）、`.github/workflows/test.yml`（型別檢查、單元測試）
- Modify: `.env.example`

- [ ] **Step 1: 全部測試** — Run: `npm run typecheck && npm run build && npm run test:unit && npm run test:db && npm run test:e2e -- --trace off` Expected: 全部 PASS
- [ ] **Step 2: 建立雲端專案**。先請使用者同意，再建立免費的 Supabase 專案（區域選東京 `ap-northeast-1`），確認費用顯示為 0 元，套用三個 migration
- [ ] **Step 3: 請使用者做一件事**：到 Supabase 後台開啟「Allow anonymous sign-ins」，並關閉 Realtime 的「Allow public access」。附上直接連結
- [ ] **Step 4: 檢查安全建議** — 用 Supabase 的 advisors 查 security，Expected: 沒有 ERROR 等級
- [ ] **Step 5: 部署到 Vercel**，環境變數只有 `NEXT_PUBLIC_SUPABASE_URL` 和 `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- [ ] **Step 6: 對正式網址跑一次 `together.spec.ts` 的前兩項**（用 `BASE_URL` 指定），完成後刪除測試旅程
- [ ] **Step 7: 請使用者用一支 iPhone 和一支 Android 各開一次**，確認互相看得到修改
- [ ] **Step 8: Commit** — `git commit -m "加入部署說明與自動測試"`

---

## 本份沒做、留給後面的設計項目

- 第 2 份：第 3 節的畫面與動效、貼紙圖、加到主畫面。
- 第 3 份：打包清單、天氣、蓋章、「下一站」、每日排程（維持資料庫不被暫停）。
- 第 4 份：Google 搜尋、地圖、自動查路段時間、幫我排順、用量上限。在那之前，路段時間由家人自己填。
