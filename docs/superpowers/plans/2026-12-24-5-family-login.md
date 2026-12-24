# 第 5 份：家庭密碼、固定家人、客人連結

設計：`docs/superpowers/specs/2026-12-24-family-login-design.md`

- [x] **1 資料庫**：`supabase/migrations/0006_family.sql`；測試 `tests/db/{family,access,members}.test.ts`
- [x] **2 前端資料**：`src/lib/{types,api,apiError,text,faces}.ts`、`useFaces`、`useFamily`
- [x] **3 畫面**：`FamilyGate`（密碼、選自己）、首頁、`/family`（換人、名字、大頭貼、換密碼）、`/new`、`/join`、旅程設定
- [x] **4 測試**：`tests/e2e/{family,join}.spec.ts`，其餘測試改用新的登入
- [x] **5 上線**：套用 0006、放入家人資料與密碼、部署、在正式網址確認
