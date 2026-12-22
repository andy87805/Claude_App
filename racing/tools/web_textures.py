"""把 Unity 用的貼圖轉成網頁版（Three.js）用的格式，檔案小很多。

- *_albedo → JPG（有透明的保留 PNG）
- *_normal → JPG
- *_mask（R 金屬、G 環境光遮蔽、A 光滑度）→ *_orm.jpg（R 遮蔽、G 粗糙度、B 金屬，Three.js 的慣例）
"""
import os

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "..", "unity", "Assets", "Art", "Textures")
DST = os.path.join(HERE, "..", "web", "assets", "textures")
os.makedirs(DST, exist_ok=True)

# 這些在網頁版改用實拍素材（assets/real），不用輸出
SKIP = ("road", "asphalt", "grass", "gravel", "concrete", "crowd")

for f in sorted(os.listdir(SRC)):
    name, ext = os.path.splitext(f)
    if name.startswith(SKIP):
        continue
    im = Image.open(os.path.join(SRC, f))
    if name.endswith("_mask"):
        r, g, b, a = im.convert("RGBA").split()
        rough = a.point(lambda v: 255 - v)
        im = Image.merge("RGB", (g, rough, r))
        name = name[:-5] + "_orm"
    if im.mode == "RGBA" and not name.endswith("_normal"):
        out = os.path.join(DST, name + ".png")
        im.save(out, optimize=True)
    else:
        out = os.path.join(DST, name + ".jpg")
        im.convert("RGB").save(out, quality=88 if name.endswith("_normal") else 85, optimize=True)
    print(f"{os.path.basename(out):28s} {os.path.getsize(out) // 1024:5d} KB")
