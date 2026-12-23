# 圖片轉 3D（免費、在 CPU 上執行）

把 `art/source.jpg` 的澪音變成立體雕刻，做為遊戲球員精細模型的底稿。

- 模型：騰訊 Hunyuan3D-2mini Turbo（權重約 3.8 GB，不放進版本庫）。授權為 Tencent Hunyuan 3D 2.0 Community License，不適用於歐盟、英國、南韓。
- 程式：`tencent/Hunyuan3D-2` 的 `hy3dgen/shapegen`（從 Hugging Face 下載，放在工作資料夾的 `code/`，權重放 `w/`）。
- 套件：torch 2.7.1（CPU）、transformers 4.49、diffusers 0.32.2、trimesh、scikit-image、scipy、pymeshlab。`preview.py`、`reduce.py` 用 bpy。

工作資料夾內另需 `in/`（方形輸入圖 `bust.png`、`full.png`）與 `out/`。順序：
`cut.py` 去背 → `shape.py in/bust2_rgba.png out/bust.glb 1 5`（約 6 分鐘）→ `decode.py out/bust.glb.latent.pt out/bust.glb 256`（約 8 分鐘）→ `paint.py` 投影原圖顏色 → `reduce.py` 減面 → `preview.py` 預覽。

`sample/` 是第一個結果。`bust.latent.pt` 可直接從 `decode.py` 開始，不必重算。

已知問題：背後頭髮是模型猜的，有破洞；側面有投影拉長的色塊（髮夾光束、白斑）；毛衣有小破洞；臉部只有顏色，沒有眼睛的立體結構。
