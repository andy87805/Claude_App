"""把 build_car.py / build_track.py 存好的 .blend 匯出成網頁版（Three.js）用的模型（Draco 壓縮的 glTF）。

    blender -b -P racing/blender/export_web.py [-- car|track|track_spielberg]
    python3 racing/blender/export_web.py --convert x.glb   # 只把現成 GLB 轉成 .gltf.json

材質只輸出名稱與基本參數，貼圖由網頁端依名稱指定（跟 Unity 版的做法一樣）。
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), "web", "assets", "models")


def export(blend, glb):
    import bpy

    bpy.ops.wm.open_mainfile(filepath=os.path.join(HERE, "out", blend))
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, glb)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_image_format="NONE",
        export_materials="EXPORT",
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_extras=False,
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=False,
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=7,
        export_draco_position_quantization=20,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
    )
    out = glb_to_json(path)
    os.remove(path)
    print("[web]", out, f"{os.path.getsize(out) / 1e6:.2f} MB")


def glb_to_json(path):
    """GLB → 內嵌 buffer 的 glTF JSON（*.gltf.json）。

    有些靜態主機（例如 Claude 的 artifact）不提供 .glb 類型，JSON 則到處都能放。
    網頁端讀進來後會在記憶體裡組回 GLB 再交給 GLTFLoader（見 main.js 的 gltfJsonToGlb）。
    """
    import base64
    import json
    import struct
    with open(path, "rb") as f:
        data = f.read()
    magic, _ver, _length = struct.unpack_from("<4sII", data, 0)
    assert magic == b"glTF"
    off, doc, binary = 12, None, b""
    while off < len(data):
        clen, ctype = struct.unpack_from("<II", data, off)
        chunk = data[off + 8: off + 8 + clen]
        if ctype == 0x4E4F534A:
            doc = json.loads(chunk.decode("utf-8"))
        elif ctype == 0x004E4942:
            binary = chunk
        off += 8 + clen
    doc["buffers"][0]["uri"] = "data:application/octet-stream;base64," + base64.b64encode(binary).decode("ascii")
    out = path[:-4] + ".gltf.json"
    with open(out, "w", encoding="utf-8") as f:
        json.dump(doc, f, separators=(",", ":"))
    return out


if __name__ == "__main__" and "--convert" in sys.argv:
    # 只轉換現有的 GLB：python3 export_web.py --convert a.glb b.glb
    for p in sys.argv[sys.argv.index("--convert") + 1:]:
        print(glb_to_json(p))
else:
    # 預設全部匯出；也可以只指定其中幾個
    ALL = ["car", "track", "track_spielberg"]
    which = [a for a in sys.argv[1:] if a in ALL] or ALL
    if "car" in which:
        export("FormulaCar.blend", "car.glb")
    if "track" in which:
        export("Track.blend", "track.glb")
    if "track_spielberg" in which:
        export("Track_spielberg.blend", "track_spielberg.glb")
