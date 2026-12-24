"""D.Mon（作者 dzooworks 的 Blender 模型）→ 遊戲用的 hero_dmon.glb 與貼圖。

原始 .blend 不放進專案（近 200 MB），自己下載後用 Blender 5.3 執行：

  blender --background --factory-startup --disable-autoexec D.Mon-1.1.3-Cloudrig.blend --python build_dmon.py
  （後面加 -- --geo 只重做模型，沿用上次烘焙的貼圖座標與貼圖）

只取預設戰鬥服造型。被衣服或盔甲蓋住的身體內側會刪掉，不會進到輸出檔。
骨頭名稱與方向讀自 player.glb，所以 26 個動作直接通用；身材（關節位置）用她自己的。
網格維持原本雙手斜放的姿勢來綁定：手放下與舉高的變形量剛好各半。
"""
import json
import math
import os
import re
import struct
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from glb import Glb  # noqa: E402

ASSETS = os.path.join(HERE, "..", "assets")
OUT = os.path.join(HERE, "out")
GEO_ONLY = "--geo" in sys.argv
BODY_PX, HAIR_PX = 4096, 1024
MORPHS = ["blink", "happy", "focus", "sad"]  # 與 src/render/hero-logic.js 同順序

ARMOR = ["Armor_Back", "Armor_Boots", "Armor_BootsUpperPart", "Armor_Chest", "Armor_Chest_Middle", "Armor_Hand", "Armor_LowerArm", "Armor_Neck", "Armor_Neck_Chest",
         "Armor_Shoulder", "Armor_ShoulderGuard", "Armor_UpperArm", "Armor_Vest", "Body_Glass", "Body_Kneepad", "Bodysuit_Cover_Bottom", "Headset", "Headset_Glass"]
BODY = ["Nude_Body", *ARMOR, "Default_Eye"]
HAIR = ["Default_Hair_Long", "Default_Hair_Connect", "Default_Eyebrows"]
rig = bpy.data.objects["RIG-DMon"]
scene = bpy.context.scene


# ── 造型與表情 ─────────────────────────────────────────

def dress():
    """切到預設戰鬥服，並確定緊身衣完整。背景模式不會更新材質群組裡的驅動值，所以直接寫死。"""
    p = rig.pose.bones["Properties"]
    p["Skin"], p["Futa"] = 0, False
    rig.update_tag()
    scene.frame_set(1)
    bpy.context.view_layer.update()
    nt = bpy.data.node_groups["DMon_Default_Outfit"]
    for d in list(nt.animation_data.drivers):
        nt.driver_remove(d.data_path)
    for n in nt.nodes:
        n.mute = False
        if n.type == "VALUE":
            n.outputs[0].default_value = 0  # 0＝保留這個部位的衣服
    for k in (0, 2, 4, 7, 8, 9, 10, 11, 12, 13, 24):  # 破損與透視全部關掉
        nt.nodes["Math" if k == 0 else f"Math.{k:03d}"].inputs[1].default_value = 0
    nt.nodes["Mix.005"].inputs[0].default_value = 0
    for n in bpy.data.materials["DMon_Body_Bodysuit"].node_tree.nodes:
        if n.mute:
            n.driver_remove("mute")
            n.mute = False


def move(name, x=0, y=0, z=0):
    """把控制骨往世界座標移動（公釐；y 負值朝前）"""
    b = rig.pose.bones[name]
    b.location = b.bone.matrix_local.to_3x3().inverted() @ (Vector((x, y, z)) / 1000)


def pose_face(mood):
    for b in rig.pose.bones:
        if re.match(r"(?i)(eye|lips|cheek|jaw)", b.name):
            b.location = (0, 0, 0)
    for s, k in (("l", 1), ("r", -1)):
        S = s.upper()
        if mood == "blink":
            move(f"Eyelid_Top.{S}", z=-20)
        elif mood == "happy":
            move(f"lips_smile.{s}", x=6.5 * k, y=2.6, z=6.5)
            move(f"Cheek_Smile.{S}", x=1.0 * k, y=-1.4, z=3.4)
            move(f"Eyelid_Bot.{S}", z=2.0)
            move(f"Eyebrow_full.{s}", z=1.5)
        elif mood == "focus":
            move(f"Eyebrow_01.{s}", x=-1.6 * k, z=-3.4)
            move(f"Eyebrow_01_end.{s}", x=-1.0 * k, z=-3.4)
            move(f"Eyebrow_02.{s}", z=-1.8)
            move(f"Eyelid_Top.{S}", z=-0.9)
            move(f"Eyelid_Bot.{S}", z=2.5)
        elif mood == "sad":
            move(f"Eyebrow_01.{s}", z=3.6)
            move(f"Eyebrow_01_end.{s}", z=3.6)
            move(f"Eyebrow_03.{s}", z=-2.0)
            move(f"Eyelid_Top.{S}", z=-1.2)
            move(f"lips_smile.{s}", x=0.6 * k, z=-3.4)
    rig.update_tag()
    bpy.context.view_layer.update()


def evaluated(o):
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    v = np.empty(len(e.data.vertices) * 3)
    e.data.vertices.foreach_get("co", v)
    return v.reshape(-1, 3)


def capture(names):
    """依現在的造型複製出獨立網格：形態鍵已套用，並帶著各表情的位移"""
    src = [bpy.data.objects[f"DMon_{n}"] for n in names]
    for o in src:
        o.hide_viewport = False
        for m in list(o.modifiers):
            if m.type != "ARMATURE":
                o.modifiers.remove(m)
    pose_face("normal")
    base = [evaluated(o) for o in src]
    delta = {}
    for m in MORPHS:
        pose_face(m)
        delta[m] = [evaluated(o) - b for o, b in zip(src, base)]
    pose_face("normal")
    made = []
    for i, o in enumerate(src):
        me = o.data.copy()
        n = bpy.data.objects.new(f"G_{names[i]}", me)
        scene.collection.objects.link(n)
        if me.shape_keys:
            n.shape_key_clear()
        for g in o.vertex_groups:
            n.vertex_groups.new(name=g.name)
        me.vertices.foreach_set("co", base[i].ravel())
        for m in MORPHS:
            a = me.attributes.new(f"m_{m}", "FLOAT_VECTOR", "POINT")
            d = delta[m][i]
            a.data.foreach_set("vector", np.where(np.linalg.norm(d, axis=1, keepdims=True) > 5e-5, d, 0).ravel())
        a = me.attributes.new("part", "INT", "FACE")
        a.data.foreach_set("value", np.full(len(me.polygons), BODY.index(names[i]) if names is BODY else i))
        for u in ("Noise1", "Noise2", "Noise3", "Pubes", "Stockings"):  # 只影響皮膚細紋；一個網格最多 8 組 UV，要空出位置
            if u in me.uv_layers:
                me.uv_layers.remove(me.uv_layers[u])
        me.update()
        made.append(n)
    return made


def drop_hidden(body, others):
    """刪掉永遠看不到的面：被衣服、盔甲蓋住的身體，以及盔甲貼著身體的內側（留著會讓描邊穿出來）"""
    verts, faces = [], []
    for o in [body, *others]:
        if any(k in o.name for k in ("Shoulder", "Headset", "Eye")):  # 會相對身體移動的不算遮蔽
            continue
        k = len(verts)
        verts += [v.co.copy() for v in o.data.vertices]
        faces += [[k + i for i in p.vertices] for p in o.data.polygons]
    tree = BVHTree.FromPolygons(verts, faces)
    for o in [body, *[x for x in others if x.name.startswith("G_Armor")]]:
        cull(o, tree, ring=o is body)


def cull(body, tree, ring):
    me = body.data
    rng = np.random.default_rng(1)
    dirs = rng.normal(size=(70, 3))
    dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
    dirs = [Vector(d) for d in dirs]
    seen = np.zeros(len(me.polygons), bool)
    for p in me.polygons:
        n, c = p.normal, p.center + p.normal * 0.002  # 曲面的中心點會陷在表面下，要往外退一點
        seen[p.index] = any(tree.ray_cast(c, d, 0.09)[0] is None for d in dirs if d.dot(n) > 0.12)
    # 往外多留一圈，動作變形時才不會露出破洞；胯下除外，那裡只留外層
    near = np.zeros(len(me.vertices), bool)
    for p in me.polygons:
        if seen[p.index]:
            near[list(p.vertices)] = True
    keep = seen.copy()
    for p in me.polygons:
        c = p.center
        if ring and not (0.82 < c.z < 1.0 and abs(c.x) < 0.05):
            keep[p.index] |= bool(near[list(p.vertices)].any())
        keep[p.index] |= ring and abs(c.x) < 0.03 and c.y < -0.035 and 1.44 < c.z < 1.49  # 嘴巴內側留著，唇縫才不會透光
    side = {}
    for p in me.polygons:
        for e in p.edge_keys:
            side.setdefault(e, []).append(p.index)
    for _ in range(3):  # 四周都留著的單獨一格是誤判，補回來
        k = np.array([sum(any(keep[j] for j in side[e] if j != p.index) for e in p.edge_keys) >= len(p.edge_keys) - 1 for p in me.polygons])
        keep |= k
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep[f.index]], context="FACES")
    bm.to_mesh(me)
    bm.free()
    print(f"{body.name} {len(keep)} 面，留下 {int(keep.sum())} 面")


def seat_cover(cover, body):
    """胯下的補片邊緣貼齊緊身衣（原模型用透明度淡出，遊戲裡不透明）；回傳每個頂點要用的法線"""
    tree = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    me = cover.data
    count = {}
    for p in me.polygons:
        for e in p.edge_keys:
            count[e] = count.get(e, 0) + 1
    ring = {i for e, c in count.items() if c == 1 for i in e}
    depth = {i: 0 for i in ring}
    for d in range(1, 4):
        for a, b in count:
            for i, j in ((a, b), (b, a)):
                if depth.get(i) == d - 1 and j not in depth:
                    depth[j] = d
    for v in me.vertices:
        k = [0, .45, .8, 1][min(3, depth.get(v.index, 3))]
        q, n, _, _ = tree.find_nearest(v.co)
        v.co = q.lerp(v.co, k) + n * 0.0003
    me.update()
    out = []
    for v in me.vertices:
        k = [0, .45, .8, 1][min(3, depth.get(v.index, 3))]
        q, n, i, _ = tree.find_nearest(v.co)
        f = body.data.polygons[i]
        w = np.array([1 / (1e-5 + (body.data.vertices[j].co - q).length) for j in f.vertices])
        smooth = sum((body.data.vertices[j].normal * float(x) for j, x in zip(f.vertices, w / w.sum())), Vector())
        out.append(smooth.lerp(v.normal, k).normalized())
    return out


def join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
        o.hide_render = False
        o.data.uv_layers.active = o.data.uv_layers["UVMap"]
        o.data.uv_layers["UVMap"].active_render = True
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    m = o.modifiers.new("tri", "TRIANGULATE")
    m.keep_custom_normals = True
    bpy.ops.object.modifier_apply(modifier="tri")
    return o


# ── 貼圖 ─────────────────────────────────────────

def unwrap(o, cache):
    """沿用原本的 UV 島，重新排進一張圖；臉放大一點，近看才清楚"""
    me = o.data
    lay = me.uv_layers.new(name="Atlas")
    me.uv_layers.active = lay
    path = os.path.join(OUT, cache)
    if GEO_ONLY and os.path.exists(path):
        lay.data.foreach_set("uv", np.load(path))
        return
    uv = np.empty(len(me.loops) * 2)
    me.uv_layers["UVMap"].data.foreach_get("uv", uv)
    lay.data.foreach_set("uv", uv)
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")
    if o.name == "BodyGame":
        me.uv_layers["Atlas"].data.foreach_get("uv", uv)
        u = uv.reshape(-1, 2)
        face = np.array([p.center.z > 1.43 for p in me.polygons]) & (part(me) == 0)
        k = np.repeat(face, 3)
        u[k] *= 2.0
        me.uv_layers["Atlas"].data.foreach_set("uv", u.ravel())
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=0.0015, shape_method="CONCAVE")
    bpy.ops.object.mode_set(mode="OBJECT")
    me.uv_layers["Atlas"].data.foreach_get("uv", uv)
    assert uv.min() > -1e-4 and uv.max() < 1.0001, "UV 超出範圍"
    np.save(path, uv)


def part(me):
    a = np.empty(len(me.polygons), int)
    me.attributes["part"].data.foreach_get("value", a)
    return a


def emit(mt, what):
    """把材質改成直接發出某個數值，方便烘焙"""
    nt = mt.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output)
    e = nt.nodes.get("GAME") or nt.nodes.new("ShaderNodeEmission")
    e.name = "GAME"

    def feed(sock, to):
        if sock.is_linked:
            nt.links.new(sock.links[0].from_socket, to)
        else:
            v = sock.default_value
            to.default_value = v if not hasattr(to.default_value, "__len__") or hasattr(v, "__len__") else (v, v, v, 1)
    for link in list(e.inputs[0].links):
        nt.links.remove(link)
    if what == "color":
        feed(bsdf.inputs["Base Color"], e.inputs[0])
    elif what == "alpha":
        feed(bsdf.inputs["Alpha"], e.inputs[0])
    elif what == "thin":  # 紅＝胯下補片、綠＝耳機天線
        e.inputs[0].default_value = (mt.name.startswith("DMon_Body_Bodysuit"), mt.name.startswith("DMon_Body_Glass"), 0, 1)
    elif what == "suit":  # 身體上有沒有緊身衣；沒有的地方就是皮膚
        e.inputs[0].default_value = (1, 1, 1, 1)
        if mt.name.startswith("DMon_Body_Nude"):
            t = nt.nodes.get("GAME_S") or nt.nodes.new("ShaderNodeTexImage")
            t.name, t.image = "GAME_S", bpy.data.node_groups["DMon_Default_Outfit"].nodes["Image Texture"].image
            nt.links.new(t.outputs["Alpha"], e.inputs[0])
    else:
        c = nt.nodes.get("GAME_C") or nt.nodes.new("ShaderNodeCombineColor")
        c.name = "GAME_C"
        for name, i in (("Roughness", 0), ("Metallic", 1), ("Emission Strength", 2)):
            for link in list(c.inputs[i].links):
                nt.links.remove(link)
            feed(bsdf.inputs[name], c.inputs[i])
        nt.links.new(c.outputs[0], e.inputs[0])
    nt.links.new(e.outputs[0], out.inputs["Surface"])


def restore(mt):
    nt = mt.node_tree
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output)
    nt.links.new(nt.nodes["Principled BSDF"].outputs[0], out.inputs["Surface"])


def bake(o, px, kind, data=True, samples=1):
    im = bpy.data.images.new(f"bake_{o.name}_{kind}", px, px, alpha=False, float_buffer=data, is_data=data)
    mats = [s.material for s in o.material_slots if s.material]
    for mt in mats:
        if kind in ("color", "alpha", "prop", "suit", "thin"):
            emit(mt, kind)
        else:
            restore(mt)
        t = mt.node_tree.nodes.get("GAME_T") or mt.node_tree.nodes.new("ShaderNodeTexImage")
        t.name, t.image = "GAME_T", im
        for n in mt.node_tree.nodes:
            n.select = False
        t.select = True
        mt.node_tree.nodes.active = t
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    o.data.uv_layers.active = o.data.uv_layers["Atlas"]
    o.data.uv_layers["UVMap"].active_render = True
    scene.cycles.samples = samples
    t0 = time.time()
    bpy.ops.object.bake(type={"ao": "AO", "normal": "NORMAL"}.get(kind, "EMIT"), margin=10, use_clear=True)
    a = np.empty(px * px * 4, np.float32)
    im.pixels.foreach_get(a)
    print(f"烘焙 {o.name} {kind} {time.time() - t0:.0f} 秒")
    return a.reshape(px, px, 4)[..., :3]


def shrink(a, px):
    k = a.shape[0] // px
    return a if k == 1 else a.reshape(px, k, px, k, -1).mean((1, 3))


def srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)


def webp(a, name, quality):
    """a：高×寬×3 或 4，0～1，已是要存的數值；第 0 列是圖的下緣"""
    h, w, c = a.shape
    im = bpy.data.images.new(name, w, h, alpha=c == 4)
    im.colorspace_settings.name = "sRGB"
    full = np.ones((h, w, 4), np.float32)
    full[..., :c] = np.clip(a, 0, 1)
    im.alpha_mode = "CHANNEL_PACKED"
    im.pixels.foreach_set(full.ravel())
    path = os.path.join(ASSETS, "textures", name)
    im.filepath_raw, im.file_format = path, "WEBP"
    im.save(quality=quality)
    print(name, f"{os.path.getsize(path) / 1e6:.2f} MB")


def around_cover(body):
    """補片外圍 3 公分內，身體表面的貼圖座標"""
    me = body.data
    kind = part(me)
    rim = np.array([p.center for p in me.polygons])
    patch = rim[kind == BODY.index("Bodysuit_Cover_Bottom")]
    skin = np.flatnonzero((kind == 0) & (np.abs(rim[:, 0]) < 0.09) & (rim[:, 1] < 0) & (rim[:, 2] > 0.85) & (rim[:, 2] < 1.02))
    d = np.linalg.norm(rim[skin][:, None] - patch[None], axis=2).min(1)
    uv = np.empty(len(me.loops) * 2)
    me.uv_layers["Atlas"].data.foreach_get("uv", uv)
    return uv.reshape(-1, 3, 2).mean(1)[skin[(d > 0.008) & (d < 0.03)]]


def textures(body, hair):
    scene.render.engine = "CYCLES"
    p = bpy.context.preferences.addons["cycles"].preferences
    p.compute_device_type = "OPTIX"
    p.get_devices()
    for d in p.devices:
        d.use = d.type == "OPTIX"
    scene.cycles.device = "GPU"
    for o in bpy.data.objects:
        o.hide_render = o not in (body, hair)
    # Cycles 烘焙的顏色是線性值
    col = bake(body, BODY_PX, "color")
    prop = bake(body, BODY_PX // 2, "prop")
    nrm = bake(body, BODY_PX // 2, "normal", samples=4)
    ao = bake(body, BODY_PX // 2, "ao", samples=64)
    # 補片的底色換成四周緊身衣的顏色；太薄的天線內外互相遮蔽，遮蔽值沒有意義
    thin = bake(body, BODY_PX // 2, "thin") > 0.5
    at = around_cover(body)
    for a in (col, prop):
        px = (at * a.shape[0]).astype(int).clip(0, a.shape[0] - 1)
        m = thin[..., 0].repeat(a.shape[0] // thin.shape[0], 0).repeat(a.shape[0] // thin.shape[0], 1)
        a[m] = np.median(a[px[:, 1], px[:, 0]], 0)
    ao[thin[..., 1]] = 1
    ao[thin[..., 0]] = 0.85
    webp(srgb(col), "dmon_body.webp", 88)
    mask = np.stack([ao[..., 0], (1 - prop[..., 0]) * (0.6 + 0.4 * prop[..., 1]), np.clip(prop[..., 2], 0, 1)], -1)
    webp(shrink(mask, 2048), "dmon_mask.webp", 85)
    # 法線的藍色可以由紅、綠算回來，空出來放「是不是皮膚」
    nrm[..., 2] = 1 - bake(body, BODY_PX // 2, "suit")[..., 0]
    webp(nrm, "dmon_normal.webp", 90)
    hc, ha = bake(hair, HAIR_PX, "color"), bake(hair, HAIR_PX, "alpha")
    webp(np.concatenate([srgb(hc), ha[..., :1]], -1), "dmon_hair.webp", 90)
    src = bpy.data.images["DMon_Eye_Diffuse.png"]
    a = np.empty(src.size[0] * src.size[1] * 4, np.float32)
    src.pixels.foreach_get(a)
    webp(a.reshape(src.size[1], src.size[0], 4)[..., :3], "dmon_eye.webp", 92)


# ── 骨架 ─────────────────────────────────────────

def game_skeleton():
    """讀 player.glb：名稱、父骨、綁定姿勢的世界旋轉與位置（公尺，Y 向上，面向 +Z）"""
    b = open(os.path.join(ASSETS, "models", "player.glb"), "rb").read()
    doc = json.loads(b[20:20 + struct.unpack_from("<I", b, 12)[0]])
    joints = doc["skins"][0]["joints"]
    names = [doc["nodes"][j]["name"] for j in joints]
    parent = [-1] * len(joints)
    for i, j in enumerate(joints):
        for c in doc["nodes"][j].get("children", []):
            if c in joints:
                parent[joints.index(c)] = i
    quats = [doc["nodes"][j].get("rotation", [0, 0, 0, 1]) for j in joints]
    W = []
    for i, j in enumerate(joints):
        x, y, z, w = quats[i]
        q = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                      [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                      [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
        m = np.eye(4)
        m[:3, :3], m[:3, 3] = q, doc["nodes"][j].get("translation", [0, 0, 0])
        W.append(m if parent[i] < 0 else W[parent[i]] @ m)
    W = np.array(W)
    return names, parent, quats, W[:, :3, :3], W[:, :3, 3]


NAMES, PARENT, QUAT, ROT, POS = game_skeleton()
J = {n: i for i, n in enumerate(NAMES)}
FINGERS = ["Thumb", "Index", "Middle", "Ring", "Pinky"]


def g3(v):
    """Blender 座標 → 遊戲座標"""
    v = np.asarray(v, float)
    return np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1)


# 長髮的彈簧骨：起點、各節、髮尾（Blender 座標，公尺）
CHAINS = {
    "LooseB": [(0, .100, 1.490), (0, .130, 1.420), (0, .150, 1.350), (0, .160, 1.300), (0, .165, 1.255)],
    "LooseL": [(.062, .055, 1.490), (.080, .080, 1.425), (.085, .108, 1.365), (.075, .130, 1.315), (.066, .140, 1.270)],
    "LooseR": [(-.062, .055, 1.490), (-.080, .080, 1.425), (-.085, .108, 1.365), (-.075, .130, 1.315), (-.066, .140, 1.270)],
    "LockL": [(.060, .005, 1.470), (.054, .002, 1.430), (.045, -.012, 1.390)],
    "LockR": [(-.075, -.030, 1.480), (-.078, -.025, 1.415), (-.058, -.075, 1.340)],
}


def turn(a, b):
    """把 a 方向轉到 b 方向的最小旋轉"""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v, c = np.cross(a, b), float(a @ b)
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def frame(x, y):
    x = x / np.linalg.norm(x)
    y = y - x * (x @ y)
    y /= np.linalg.norm(y)
    return np.stack([x, y, np.cross(x, y)], 1)


def fit_skeleton(low):
    """她的關節位置 → 遊戲骨架。回傳 (縮放, 節點位移, 綁定矩陣)；low 是鞋底高度"""
    head = {b.name: g3(b.head_local) for b in rig.data.bones}
    tail = {b.name: g3(b.tail_local) for b in rig.data.bones}
    P = {"Spine": head["DEF-Spine"], "Spine1": head["DEF-Spine"] * .45 + head["DEF-Chest"] * .55, "Neck": head["DEF-Neck"], "Head": head["DEF-Head"]}
    P["Spine2"] = head["DEF-Chest"] * .75 + head["DEF-Neck"] * .25
    for s, S in (("L", "Left"), ("R", "Right")):
        for a, b in (("Shoulder", "Shoulder"), ("Arm", "UpperArm_1"), ("ForeArm", "Forearm_1"), ("Hand", "Hand"), ("UpLeg", "Thigh_1"), ("Leg", "Knee_1"), ("Foot", "Foot"), ("ToeBase", "Toes")):
            P[S + a] = head[f"DEF-{b}.{s}"]
        for f in FINGERS:
            for k in (1, 2, 3):
                P[f"{S}Hand{f}{k}"] = head[f"DEF-Finger_{f}{k}.{s}"]
    for c, pts in CHAINS.items():
        for k, p in enumerate(pts[:-1]):
            P[f"Tail{c}{k}"] = g3(p)
    for n in NAMES:  # 用不到的髮型骨頭放在頭上
        if n not in P and n.startswith("Tail"):
            P[n] = P["Head"] + POS[J[n]] - POS[J["Head"]]
    hip = (P["LeftUpLeg"] + P["RightUpLeg"]) / 2
    # Q：她的站姿 → 遊戲綁定姿勢（手平舉、腿併攏）的旋轉；軀幹、頭、腳掌不用轉
    Q = {n: np.eye(3) for n in NAMES}
    for S, s in (("Left", "L"), ("Right", "R")):
        d = lambda a, b: POS[J[S + b]] - POS[J[S + a]]
        e = lambda a, b: P[S + b] - P[S + a]
        for a, b in (("Arm", "ForeArm"), ("ForeArm", "Hand"), ("UpLeg", "Leg"), ("Leg", "Foot")):
            Q[S + a] = turn(e(a, b), d(a, b))
        Q[S + "Hand"] = frame(d("Hand", "HandMiddle1"), d("HandIndex1", "HandPinky1")) @ frame(e("Hand", "HandMiddle1"), e("HandIndex1", "HandPinky1")).T
        for f in FINGERS:
            q = Q[S + "Hand"]
            for k in (1, 2, 3):
                n = f"Hand{f}{k}"
                src = P[f"{S}Hand{f}{k + 1}"] - P[S + n] if k < 3 else tail[f"DEF-Finger_{f}3.{s}"] - P[S + n]
                dst = d(n, f"Hand{f}{k + 1}") if k < 3 else d(f"Hand{f}2", n)
                q = turn(q @ src, dst) @ q
                Q[S + n] = q
    leg = Q["LeftUpLeg"] @ (P["LeftLeg"] - P["LeftUpLeg"]) + Q["LeftLeg"] @ (P["LeftFoot"] - P["LeftLeg"])
    lift = -leg[1] + P["LeftFoot"][1] - low  # 站直後，髖關節離地的高度
    # 動作裡的骨盆高度是絕對值，骨盆骨擺在比髖關節低 3 公分處，腿長才對得上
    P["Hips"] = np.array([0, hip[1] - 0.03, hip[2] + 0.013])
    scale = POS[J["Hips"]][1] / (lift - 0.03)
    S0 = {n: Q[n].T @ ROT[J[n]] for n in NAMES}  # 每根骨頭在她的站姿裡的方向
    local, bind = [], np.tile(np.eye(4), (len(NAMES), 1, 1))
    for i, n in enumerate(NAMES):
        if PARENT[i] < 0:
            local.append(POS[i])
        else:
            q = NAMES[PARENT[i]]
            local.append(S0[q].T @ (P[n] - P[q]) * scale)
        bind[i, :3, :3], bind[i, :3, 3] = S0[n], P[n] * scale
    print(f"縮放 {scale:.3f}")
    return scale, np.array(local), bind


def ramp(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def share(name):
    """原本的變形骨 → 遊戲骨頭與比例；None 表示交給頭"""
    n, s = re.sub(r"^DEF-", "", name), ""
    m = re.match(r"(.*)\.([LRlr])$", n)
    if m:
        n, s = m[1], "Left" if m[2] in "Ll" else "Right"
    f = re.match(r"Finger_(Thumb|Index|Middle|Ring|Pinky)(_Carpal|\d)", n)
    if f:
        return {f"{s}Hand" + ("" if f[2] == "_Carpal" else f[1] + f[2]): 1}
    for pat, to in (
        (r"Thigh_", {"UpLeg": 1}), (r"Knee_\d", {"Leg": 1}), (r"Knee(Cap|Middle)", {"UpLeg": .5, "Leg": .5}), (r"Foot", {"Foot": 1}), (r"Toe", {"ToeBase": 1}),
        (r"UpperArm_", {"Arm": 1}), (r"Forearm_", {"ForeArm": 1}), (r"Elbow", {"Arm": .5, "ForeArm": .5}), (r"Hand$", {"Hand": 1}), (r"Shoulder$", {"Shoulder": 1}),
        (r"Armpit", {"Arm": .4, "Shoulder": .2, "*Chest": .4}), (r"(Pec|CollarBone|BackCollar)", {"Shoulder": .35, "*Chest": .65}),
        (r"(HipInner|Hip$|AssLower|HipUpper)", {"UpLeg": .5, "*Hips": .5}), (r"Ass$", {"UpLeg": .25, "*Hips": .75}),
    ):
        if re.match(pat, n):
            return {(k if k[0] == "*" else s + k): v for k, v in to.items()}
    if re.match(r"(Ribs|Breasts|Chest)", n):
        return {"*Chest": 1}
    if re.match(r"(Spine|Belly)", n):
        return {"*Spine": 1}
    if re.match(r"(Hips|HipSide|Ass_M|Bulge|Anus|Puss)", n):
        return {"*Hips": 1}
    if re.match(r"(Neck|Throat)", n):
        return {"Neck": 1}
    return {"Head": 1}


def weights(o):
    """每個頂點對遊戲骨頭的權重（頂點 × 骨頭）"""
    me = o.data
    deform = {b.name for b in rig.data.bones if b.use_deform}
    slot = {k: len(NAMES) + i for i, k in enumerate(("*Chest", "*Spine", "*Hips"))}
    plan = {g.index: [(J.get(k, slot.get(k)), w) for k, w in share(g.name).items()] for g in o.vertex_groups if g.name in deform}
    W = np.zeros((len(me.vertices), len(NAMES) + 3))
    for v in me.vertices:
        for g in v.groups:
            for j, w in plan.get(g.group, ()):
                W[v.index, j] += w * g.weight
    z = np.array([v.co.z for v in me.vertices])
    a, b = ramp(z, 1.04, 1.14), ramp(z, 1.14, 1.26)
    sp, ch, hp = W[:, slot["*Spine"]], W[:, slot["*Chest"]], W[:, slot["*Hips"]]
    W[:, J["Hips"]] += hp
    W[:, J["Spine"]] += sp * (1 - a)
    W[:, J["Spine1"]] += sp * a + ch * (1 - b)
    W[:, J["Spine2"]] += ch * b
    W = W[:, :len(NAMES)]
    return W / np.maximum(W.sum(1, keepdims=True), 1e-9)


def hair_weights(v):
    """耳朵以上跟著頭，往下漸漸交給最近的髮束"""
    names = list(CHAINS)
    dist, at = [], []
    for c in names:
        pts = np.array(CHAINS[c])
        best, pos = np.full(len(v), 9.0), np.zeros(len(v))
        for k in range(len(pts) - 1):
            d = pts[k + 1] - pts[k]
            t = np.clip(((v - pts[k]) @ d) / (d @ d), 0, 1)
            r = np.linalg.norm(v - pts[k] - t[:, None] * d, axis=1)
            hit = r < best
            best[hit], pos[hit] = r[hit], k + t[hit]
        dist.append(best)
        at.append(pos)
    dist, at = np.array(dist).T, np.array(at).T
    near = np.exp(-(dist - dist.min(1, keepdims=True)) / 0.012)
    near /= near.sum(1, keepdims=True)
    W = np.zeros((len(v), len(NAMES)))
    for c, name in enumerate(names):
        n = len(CHAINS[name]) - 1
        s = np.clip(at[:, c] - 0.5, 0, n - 1)  # 節與節之間平均分攤
        k = np.minimum(s.astype(int), n - 1)
        f = s - k
        for i in range(n):
            W[:, J[f"Tail{name}{i}"]] += near[:, c] * (np.where(k == i, 1 - f, 0) + np.where(k + 1 == i, f, 0))
    free = 1 - ramp(v[:, 2], 1.40, 1.50)
    W *= free[:, None]
    W[:, J["Head"]] += 1 - free
    return W


def pack(W):
    j = np.argsort(-W, axis=1)[:, :4]
    w = np.take_along_axis(W, j, 1)
    w = np.floor(w / w.sum(1, keepdims=True) * 255).astype(int)
    w[:, 0] += 255 - w.sum(1)
    j[w == 0] = 0
    return j, w


# ── 輸出 ─────────────────────────────────────────

def arrays(o, uv="Atlas"):
    """網格 → 每個面角的資料"""
    me = o.data
    n = len(me.loops)
    out = {"vi": np.empty(n, int), "n": np.empty(n * 3), "uv": np.empty(n * 2)}
    me.loops.foreach_get("vertex_index", out["vi"])
    me.corner_normals.foreach_get("vector", out["n"])
    me.uv_layers[uv].data.foreach_get("uv", out["uv"])
    out["n"], out["uv"] = out["n"].reshape(-1, 3), out["uv"].reshape(-1, 2)
    v = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", v)
    out["v"] = v.reshape(-1, 3)
    for m in MORPHS:
        d = np.empty(len(me.vertices) * 3)
        me.attributes[f"m_{m}"].data.foreach_get("vector", d)
        out[m] = d.reshape(-1, 3)
    return out


def main():
    t0 = time.time()
    os.makedirs(OUT, exist_ok=True)
    dress()
    made = capture(BODY)
    cover = made[BODY.index("Bodysuit_Cover_Bottom")]
    cover_n = seat_cover(cover, made[0])
    a = cover.data.attributes.new("cn", "FLOAT_VECTOR", "POINT")
    a.data.foreach_set("vector", np.array(cover_n).ravel())
    drop_hidden(made[0], made[1:])
    hair_parts = capture(HAIR)
    body, hair = join(made, "BodyGame"), join(hair_parts, "HairGame")
    me = body.data
    n = np.empty(len(me.loops) * 3)
    me.corner_normals.foreach_get("vector", n)
    vi = np.empty(len(me.loops), int)
    me.loops.foreach_get("vertex_index", vi)
    cn = np.empty(len(me.vertices) * 3)
    me.attributes["cn"].data.foreach_get("vector", cn)
    patch = np.repeat(part(me) == BODY.index("Bodysuit_Cover_Bottom"), 3)
    me.normals_split_custom_set(np.where(patch[:, None], cn.reshape(-1, 3)[vi], n.reshape(-1, 3)).tolist())
    for o in list(bpy.data.objects):  # 原本的網格會和複本疊在一起，烘焙遮蔽時互相擋光
        if o.type == "MESH" and o not in (body, hair):
            bpy.data.objects.remove(o)
    unwrap(body, "dmon_body_uv.npy")
    unwrap(hair, "dmon_hair_uv.npy")
    if not (GEO_ONLY and os.path.exists(os.path.join(ASSETS, "textures", "dmon_body.webp"))):
        textures(body, hair)

    A, H = arrays(body), arrays(hair)
    scale, local, bind = fit_skeleton(A["v"][:, 2].min())
    g = Glb()
    root = g.node(root=True, name="Hero")
    first = len(g.doc["nodes"])
    for i, n in enumerate(NAMES):
        g.node(name=n, translation=local[i].round(6).tolist(), rotation=QUAT[i])
    for i, p in enumerate(PARENT):
        g.doc["nodes"][root if p < 0 else first + p].setdefault("children", []).append(first + i)
    ibm = np.linalg.inv(bind).transpose(0, 2, 1).reshape(-1, 16).astype(np.float32)
    g.doc["skins"] = [{"joints": [first + i for i in range(len(NAMES))], "skeleton": first, "inverseBindMatrices": g.accessor(ibm)}]
    count = {}

    def add(name, a, W, faces, morph=False, line=None):
        loops = np.repeat(faces, 3) * 3 + np.tile([0, 1, 2], len(faces))
        vi = a["vi"][loops]
        key = np.concatenate([vi[:, None], (a["n"][loops] * 500).round(), (a["uv"][loops] * 16384).round()], 1)
        _, idx, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        v = vi[idx]
        j, w = pack(W[v])
        uv = a["uv"][loops][idx] * [1, -1] + [0, 1]
        deltas = [g3(a[m][v]) * scale for m in MORPHS] if morph else None
        # 頂點顏色的紅色＝要不要描邊：太薄的部位描邊會從另一面穿出來
        color = None if line is None else np.repeat(np.repeat(line[faces], 3)[idx, None], 4, 1).astype(float)
        prim = g.primitive(g.material(name), g3(a["v"][v]) * scale, g3(a["n"][loops][idx]), inv.reshape(-1, 3), uv=uv, joints=j, weights=w, color=color, morph=deltas)
        g.doc["nodes"][root]["children"].append(g.node(name=name, mesh=g.mesh(name, [prim], MORPHS if morph else None), skin=0))
        count[name] = len(faces)

    Wb, Wh = weights(body), hair_weights(H["v"])
    kind, hk = part(body.data), part(hair.data)
    eye = kind == BODY.index("Default_Eye")
    lively = np.zeros(len(A["v"]), bool)
    for m in MORPHS:
        lively |= np.abs(A[m]).max(1) > 0
    lively = lively[A["vi"]].reshape(-1, 3).any(1) & (kind == 0)
    Wb[A["vi"].reshape(-1, 3)[eye].ravel()] = np.eye(len(NAMES))[J["Head"]]
    brow = hk == HAIR.index("Default_Eyebrows")
    Wh[H["vi"].reshape(-1, 3)[brow].ravel()] = np.eye(len(NAMES))[J["Head"]]
    ids = lambda k: np.flatnonzero(k)
    add("Head", A, Wb, ids(lively), morph=True)
    add("Outfit", A, Wb, ids(~lively & ~eye), line=~np.isin(kind, [BODY.index(x) for x in ("Headset_Glass", "Bodysuit_Cover_Bottom")]))
    add("Eyes", {**A, "uv": arrays(body, "UVMap")["uv"]}, Wb, ids(eye))
    add("Hair", H, Wh, ids(~brow))
    add("Brows", H, Wh, ids(brow), morph=True)

    # 遠看用的低面數版（影子與倒影也用它）
    def reduce(o, target, name, W):
        c = o.copy()
        c.data = o.data.copy()
        scene.collection.objects.link(c)
        c.vertex_groups.clear()
        used = [j for j in range(len(NAMES)) if W[:, j].max() > 0]
        for j in used:
            vg = c.vertex_groups.new(name=NAMES[j])
            for i in np.flatnonzero(W[:, j] > 0.004):
                vg.add([int(i)], float(W[i, j]), "REPLACE")
        m = c.modifiers.new("d", "DECIMATE")
        m.ratio = target / len(o.data.polygons)
        m.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = c
        bpy.ops.object.modifier_apply(modifier="d")
        w = np.zeros((len(c.data.vertices), len(NAMES)))
        names = [J[x.name] for x in c.vertex_groups]
        for v in c.data.vertices:
            for q in v.groups:
                w[v.index, names[q.group]] = q.weight
        w[w.sum(1) == 0, J["Head"]] = 1
        add(name, arrays(c), w / w.sum(1, keepdims=True), np.arange(len(c.data.polygons)))
    reduce(body, 11000, "OutfitFar", Wb)
    reduce(hair, 1500, "HairFar", Wh)
    out = os.path.join(ASSETS, "models", "hero_dmon.glb")
    g.save(out)
    print(f"輸出 {os.path.normpath(out)} {os.path.getsize(out) / 1e6:.2f} MB，{count}，{time.time() - t0:.0f} 秒")


main()
