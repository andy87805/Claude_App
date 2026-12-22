# 寫實畫面素材的產生方式

成品已經在 `web/assets/real`，平常不需要重跑。要改太陽角度、植物種類或人物時才用。

| 腳本 | 產出 | 需要 |
|---|---|---|
| `bake_people.py` | `people_d.webp`、`people_n.webp`（25 種人 × 8 個角度） | `bpy`、`numpy`、`pillow`，不用下載素材 |
| `bake_plants.py` | `bake/*.exr`（植物 × 16 或 8 個角度，已打光） | 下面的 Poly Haven 模型與天空 |
| `pack.py veg sky tex` | `trees1/2.webp`、`sky.webp`、地面貼圖 | 上面的烘焙結果與下面的貼圖 |

`bake_plants.py` 與 `pack.py` 要在一個工作資料夾裡執行，素材放在它的 `dl/`：

- `dl/<名稱>/<名稱>.blend`（Poly Haven 模型）：fir_tree_01、fir_sapling_medium、tree_small_02、island_tree_01、shrub_02、grass_medium_01、grass_medium_02
- `dl/hdri/kloofendal_48d_partly_cloudy_puresky.hdr`（Poly Haven）
- `dl/tex/<名稱>_Diffuse.jpg`、`_nor_gl.jpg`（Poly Haven）：asphalt_track、asphalt_04、leafy_grass、gravel_stones、concrete_wall_008
- `dl/acg/Grass004/`（ambientCG，2K JPG）

以上素材都是 CC0。太陽角度寫在三個地方：`web/js/real/sun.js`、`bake_plants.py`、`blender/buildings.py`，
`web/test/real-test.mjs` 會檢查它們一致；改了就要重新烘焙植物並重建賽道。
