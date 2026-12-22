"""觀眾與工作人員貼片：程序化的人（25 種）× 8 個角度，輸出兩張圖集。

    python tools/real/bake_people.py <輸出資料夾>

people_d.webp：底色 × 環境遮蔽，alpha = 輪廓。people_n.webp：R、G = 朝鏡頭座標的法線 x、y，B = 上衣遮罩（遊戲裡換顏色）。
每格 96 × 128 px = 1.5 × 2.0 m，底部是腳踩的地面。第 v 欄角度 = 45° × v（0 = 正面，俯視逆時針）。
排列：每列 16 格（2 種人 × 8 個角度）。種類順序要和 web/js/real/people.js 的 KIND 一致。
"""
import math
import os
import random
import sys
import tempfile

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "blender"))
import geom  # noqa: E402

CW, CH, SS, W, H, VIEWS = 96, 128, 2, 1.5, 2.0, 8
SEATED, STANDING = 14, 6  # 之後依序：賽道人員 ×2、維修人員 ×2、空椅 ×1
N = SEATED + STANDING + 5
SKIN = [(0.56, 0.33, 0.22), (0.62, 0.38, 0.27), (0.42, 0.22, 0.13), (0.17, 0.08, 0.05), (0.50, 0.30, 0.19)]
HAIR = [(0.02, 0.014, 0.01), (0.06, 0.03, 0.015), (0.22, 0.13, 0.05), (0.25, 0.24, 0.23), (0.10, 0.04, 0.015)]
PANTS = [(0.045, 0.06, 0.11), (0.02, 0.022, 0.028), (0.22, 0.17, 0.11), (0.07, 0.09, 0.14), (0.12, 0.12, 0.12)]
CAPS = [(0.45, 0.03, 0.02), (0.02, 0.03, 0.08), (0.55, 0.54, 0.5), (0.015, 0.015, 0.015), (0.55, 0.2, 0.02)]

_mats = {}


def mat(rgb, idx=0):
    key = (tuple(rgb), idx)
    if key not in _mats:
        m = bpy.data.materials.new("m")
        m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*rgb, 1)
        b.inputs["Roughness"].default_value = 0.9
        b.inputs["Specular IOR Level"].default_value = 0.15
        m.pass_index = idx
        _mats[key] = m
    return _mats[key]


def ell(c, r, n=20, z0=-1.0, z1=1.0):
    """橢球（可只取一段高度）"""
    secs = []
    for t in np.linspace(math.asin(z0), math.asin(z1), n):
        k = max(1e-3, math.cos(t))
        secs.append([(c[0] + r[0] * k * math.cos(a), c[1] + r[1] * k * math.sin(a), c[2] + r[2] * math.sin(t))
                     for a in np.linspace(0, 2 * math.pi, 24, endpoint=False)])
    return geom.loft(secs)


class Person:
    def __init__(self, parent):
        self.parent = parent

    def add(self, part, rgb, idx=0):
        me = bpy.data.meshes.new("p")
        me.from_pydata([tuple(map(float, v)) for v in part[0]], [], [tuple(f) for f in part[1]])
        me.materials.append(mat(rgb, idx))
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        o = bpy.data.objects.new("p", me)
        bpy.context.scene.collection.objects.link(o)
        o.parent = self.parent

    def limb(self, pts, r, rgb, idx=0):
        self.add(geom.tube(geom.catmull(pts, 6), np.interp(np.linspace(0, 1, 6 * (len(pts) - 1) + 1), np.linspace(0, 1, len(r)), r), 14), rgb, idx)

    def torso(self, keys, rgb, idx):
        """keys：(y, z, 半寬, 半厚)"""
        n = 28
        secs = [[(hw * math.copysign(abs(math.cos(a)) ** 0.8, math.cos(a)), y + hd * math.sin(a), z)
                 for a in np.linspace(0, 2 * math.pi, n, endpoint=False)] for y, z, hw, hd in keys]
        self.add(geom.loft(secs), rgb, idx)

    def head(self, c, rng, hat):
        skin = self.skin
        x, y, z = c
        self.limb([(0, y - 0.03, z - 0.20), (x, y - 0.012, z - 0.06)], [0.055, 0.05], skin)
        self.add(ell(c, (0.076, 0.094, 0.118)), skin)
        self.add(ell((x, y + 0.092, z - 0.012), (0.014, 0.020, 0.024), 8), skin)
        for s in (1, -1):
            self.add(ell((x + 0.078 * s, y - 0.004, z - 0.005), (0.012, 0.022, 0.032), 8), skin)
        hair = rng.choice(HAIR)
        if hat == "cap":
            col = rng.choice(CAPS)
            self.add(ell((x, y - 0.004, z + 0.030), (0.088, 0.106, 0.098), 14, 0.0, 1.0), col)
            self.add(ell((x, y + 0.115, z + 0.036), (0.072, 0.075, 0.010), 6), col)
            self.add(ell((x, y - 0.022, z - 0.005), (0.081, 0.090, 0.10), 10, -0.6, 0.5), hair)
        elif hat == "sun":
            col = (0.50, 0.42, 0.28)
            self.add(ell((x, y, z + 0.045), (0.088, 0.104, 0.090), 12, 0.0, 1.0), col)
            self.add(ell((x, y, z + 0.052), (0.175, 0.185, 0.012), 6), col)
        elif hat == "long":
            self.add(ell((x, y - 0.018, z + 0.016), (0.088, 0.100, 0.120), 14, -0.1, 1.0), hair)
            self.add(ell((x, y - 0.055, z - 0.075), (0.090, 0.055, 0.15), 14), hair)
        elif hat == "helmet":
            self.add(ell((x, y, z + 0.012), (0.118, 0.140, 0.140)), self.kit)
            self.add(ell((x, y + 0.035, z + 0.015), (0.108, 0.115, 0.050)), (0.01, 0.01, 0.012))
        else:
            self.add(ell((x, y - 0.016, z + 0.018), (0.083, 0.095, 0.114), 14, -0.05, 1.0), hair)
            self.add(ell((x, y - 0.034, z - 0.010), (0.080, 0.076, 0.095), 12), hair)
        if hat != "helmet" and rng.random() < 0.45:  # 太陽眼鏡
            self.add(ell((x, y + 0.066, z + 0.016), (0.070, 0.036, 0.017), 8), (0.01, 0.01, 0.012))


def seat(p, col=(0.035, 0.05, 0.085)):
    p.add(geom.loft([[(x, y, z + 0.012 * (x / 0.22) ** 2) for x, y, z in
                      ((-0.22, yy, zz), (0.22, yy, zz), (0.22, yy - 0.02, zz - 0.012), (-0.22, yy - 0.02, zz - 0.012))]
                     for yy, zz in geom.catmull([(0.20, 0.42), (0.10, 0.425), (-0.12, 0.41), (-0.21, 0.47), (-0.25, 0.68), (-0.28, 0.84)], 5)]), col)
    p.add(geom.box(0, -0.10, 0.20, 0.05, 0.10, 0.40), (0.05, 0.05, 0.05))


def person(k, rng, parent):
    p = Person(parent)
    p.skin = rng.choice(SKIN)
    shirt, si = (0.62, 0.62, 0.62), 1
    pants = rng.choice(PANTS)
    if k == N - 1:
        return seat(p)
    if k < SEATED:
        seat(p)
        ln = rng.uniform(-0.04, 0.12)
        sh = np.array([0, -0.09 + ln, 1.00])
        fat = rng.uniform(0.92, 1.18)
        p.torso([(-0.08, 0.42, 0.16 * fat, 0.12), (-0.09, 0.54, 0.165 * fat, 0.125 * fat), (-0.09 + ln * 0.4, 0.72, 0.170 * fat, 0.12 * fat),
                 (-0.09 + ln * 0.8, 0.88, 0.195, 0.115), (sh[1], 0.975, 0.180, 0.09), (sh[1], 1.02, 0.10, 0.065), (sh[1], 1.04, 0.055, 0.05)], shirt, si)
        short = rng.random() < 0.4
        for s in (1, -1):
            kx = 0.11 + rng.uniform(0, 0.07)
            fy = 0.36 + rng.uniform(-0.08, 0.06)
            p.limb([(0.09 * s, -0.06, 0.49), (0.10 * s, 0.18, 0.52), (kx * s, 0.37, 0.50)], [0.092, 0.080, 0.062], pants)
            p.limb([(kx * s, 0.37, 0.50), (kx * s, 0.38, 0.28), (kx * s, fy, 0.08)], [0.060, 0.052, 0.040], p.skin if short else pants)
            p.add(ell((kx * s, fy + 0.055, 0.045), (0.048, 0.13, 0.05), 10), rng.choice([(0.5, 0.5, 0.48), (0.02, 0.02, 0.02), (0.15, 0.08, 0.04)]))
        pose = ["lap", "lap", "lap", "cross", "clap", "phone", "up", "lap", "point", "clap", "lap", "drink", "up2", "lean"][k]
    else:
        sh = np.array([0, 0.0, 1.46])
        kit = {SEATED + STANDING: (0.80, 0.20, 0.02), SEATED + STANDING + 1: (0.80, 0.20, 0.02)}.get(k)
        crew = k >= SEATED + STANDING + 2
        if kit:
            shirt, si, pants = kit, 0, kit
        if crew:
            pants = (0.02, 0.025, 0.045)
        p.kit = (0.62, 0.62, 0.62)
        fat = rng.uniform(0.92, 1.15)
        p.torso([(0, 0.88, 0.165 * fat, 0.115), (0, 1.00, 0.165 * fat, 0.12 * fat), (0, 1.16, 0.168 * fat, 0.118 * fat), (0, 1.33, 0.200, 0.115),
                 (0, 1.435, 0.180, 0.09), (0, 1.48, 0.10, 0.065), (0, 1.50, 0.055, 0.05)], shirt, si)
        short = not kit and not crew and rng.random() < 0.45
        for s in (1, -1):
            fx = 0.11 + rng.uniform(0, 0.05)
            fy = rng.uniform(-0.08, 0.08)
            p.limb([(0.085 * s, 0, 0.93), (0.095 * s, 0.01, 0.70), (0.10 * s, 0.02, 0.50)], [0.095, 0.080, 0.060], pants)
            p.limb([(0.10 * s, 0.02, 0.50), (0.105 * s, 0.01, 0.30), (fx * s, fy, 0.08)], [0.058, 0.054, 0.040], p.skin if short else pants)
            p.add(ell((fx * s, fy + 0.055, 0.045), (0.048, 0.13, 0.05), 10), (0.03, 0.03, 0.03) if rng.random() < 0.6 else (0.5, 0.5, 0.48))
        if kit:  # 反光條
            p.torso([(0, 1.10, 0.176 * fat, 0.126 * fat), (0, 1.15, 0.177 * fat, 0.127 * fat)], (0.75, 0.75, 0.70), 0)
        pose = ["fold", "hang", "up", "photo", "hip", "clap", "hang", "wave", "fold", "hang"][k - SEATED]
    sy, sz = sh[1], sh[2] - 0.045
    A = {  # (肘, 手)，相對肩膀中心，x 為外側
        "lap": ((0.25, 0.04, -0.27), (0.10, 0.24, -0.42)), "cross": ((0.24, 0.10, -0.24), (-0.04, 0.22, -0.20)),
        "clap": ((0.24, 0.16, -0.20), (0.03, 0.34, -0.06)), "phone": ((0.22, 0.14, -0.22), (0.045, 0.30, 0.02)),
        "up": ((0.27, 0.06, 0.16), (0.24, 0.10, 0.44)), "up2": ((0.30, 0.05, 0.10), (0.36, 0.06, 0.38)),
        "lean": ((0.22, 0.20, -0.26), (0.05, 0.34, -0.22)), "fold": ((0.25, 0.08, -0.25), (-0.06, 0.18, -0.19)),
        "hang": ((0.235, -0.01, -0.28), (0.22, 0.06, -0.52)), "photo": ((0.24, 0.12, -0.18), (0.07, 0.22, 0.10)),
        "hip": ((0.33, -0.05, -0.24), (0.19, 0.02, -0.42)),
    }
    for s in (1, -1):
        q = pose
        if pose in ("point", "wave"):
            q = "up" if s > 0 else ("lap" if k < SEATED else "hang")
        if pose == "drink":
            q = "phone" if s > 0 else "lap"
        e, h = A[q]
        jit = lambda v: v + rng.uniform(-0.02, 0.02)  # noqa: E731
        S = (0.185 * s, sy, sz)
        E = (jit(e[0]) * s, sy + jit(e[1]), sz + jit(e[2]))
        P = (jit(h[0]) * s, sy + jit(h[1]), sz + jit(h[2]))
        long_ = k >= SEATED + STANDING or rng.random() < 0.3
        p.add(ell((0.168 * s, sy, sz - 0.004), (0.078, 0.080, 0.074), 12), shirt, si)
        p.limb([S, tuple((np.array(S) + E) / 2 + np.array([0.012 * s, 0, 0])), E], [0.062, 0.054, 0.046], shirt, si)
        p.limb([E, tuple((np.array(E) + P) / 2), P], [0.043, 0.038, 0.029], shirt if long_ else p.skin, si if long_ else 0)
        p.add(ell(P, (0.036, 0.042, 0.050), 10), p.skin)
    hx = rng.uniform(-0.02, 0.02)
    hat = "helmet" if k == N - 2 else rng.choice(["cap", "cap", "sun", "long", "long", "short", "short"])
    if k in (SEATED + STANDING, SEATED + STANDING + 1):
        hat = "cap"
    head = (hx, sy + 0.045, sh[2] + 0.185)
    p.head(head, rng, hat)
    if pose == "phone":
        p.add(geom.box(0, sy + 0.33, sz + 0.06, 0.15, 0.012, 0.078), (0.01, 0.01, 0.012))
    if pose == "photo":  # 長鏡頭相機
        p.add(geom.box(0, sy + 0.18, sz + 0.20, 0.14, 0.07, 0.10), (0.012, 0.012, 0.012))
        p.add(geom.tube([(0, sy + 0.2, sz + 0.20), (0, sy + 0.44, sz + 0.20)], [0.045, 0.055], 16), (0.35, 0.35, 0.33))
    if k == 1:  # 背包放腿上
        p.add(ell((0, 0.17, 0.66), (0.15, 0.11, 0.15)), (0.04, 0.05, 0.04))


def main(out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    roots = []
    for k in range(N):
        e = bpy.data.objects.new(f"r{k}", None)
        e.location = ((N - 1) / 2 * W - k * W, 0, 0)  # 鏡頭在 +Y 往 −Y 看，畫面右邊是 −X
        s.collection.objects.link(e)
        person(k, random.Random(100 + k), e)
        roots.append(e)
    bpy.ops.mesh.primitive_plane_add(size=80)
    g = bpy.context.object
    g.visible_camera = False
    g.data.materials.append(mat((0.18, 0.18, 0.17)))
    w = bpy.data.worlds.new("w")
    s.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
    c = bpy.data.cameras.new("c")
    c.type = "ORTHO"
    c.ortho_scale = N * W
    cam = bpy.data.objects.new("c", c)
    cam.location = (0, 20, H / 2)
    cam.rotation_euler = (math.pi / 2, 0, math.pi)
    s.collection.objects.link(cam)
    s.camera = cam
    s.render.resolution_x, s.render.resolution_y = N * CW * SS, CH * SS
    s.render.engine = "CYCLES"
    s.cycles.samples = 12
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 3
    s.render.film_transparent = True
    vl = s.view_layers[0]
    vl.use_pass_normal = vl.use_pass_material_index = True
    tmp = tempfile.mkdtemp()
    s.render.image_settings.media_type = "MULTI_LAYER_IMAGE"
    s.render.image_settings.file_format = "OPEN_EXR_MULTILAYER"
    s.render.image_settings.color_depth = "16"
    s.render.image_settings.exr_codec = "NONE"
    cols = 16
    rows = math.ceil(N * VIEWS / cols)
    D = np.zeros((rows * CH, cols * CW, 4), np.float32)
    M = np.zeros((rows * CH, cols * CW, 4), np.float32)
    for v in range(VIEWS):
        for r in roots:
            r.rotation_euler = (0, 0, -2 * math.pi * v / VIEWS)
        s.render.filepath = os.path.join(tmp, f"v{v}.exr")
        bpy.ops.render.render(write_still=True)
        ch = read_exr(s.render.filepath)
        get = lambda n: next(a for k, a in ch.items() if k.endswith(n))  # noqa: E731
        rgba = np.stack([get("Combined." + x) for x in "RGBA"], -1)
        nx, ny, nz = (get("Normal." + x) for x in "XYZ")
        idx = (next(a for k, a in ch.items() if "Index" in k or "IndexMA" in k)) == 1
        a = rgba[..., 3]
        nm = np.stack([-nx * a, nz * a, idx * a, a], -1)
        for img, dst in ((rgba, D), (nm, M)):
            sm = img.reshape(CH, SS, N * CW, SS, 4).mean((1, 3))
            for k in range(N):
                cell = k * VIEWS + v
                y, x = cell // cols * CH, cell % cols * CW
                dst[y:y + CH, x:x + CW] = sm[:, k * CW:(k + 1) * CW]
        print("view", v, flush=True)
    save(D, M, out)


def read_exr(path):
    """未壓縮的 EXR（單一或多部分、半精度或單精度）→ {部分名.通道名: 陣列}"""
    import struct
    b = open(path, "rb").read()
    multi = bool(struct.unpack_from("<I", b, 4)[0] & 0x1000)
    p = 8

    def cstr():
        nonlocal p
        e = b.index(b"\0", p)
        t = b[p:e].decode()
        p = e + 1
        return t
    parts = []
    while b[p]:
        at = {}
        while b[p]:
            name = cstr()
            cstr()
            n = struct.unpack_from("<i", b, p)[0]
            at[name] = b[p + 4:p + 4 + n]
            p += 4 + n
        p += 1
        parts.append(at)
        if not multi:
            break
    if multi:
        p += 1
    out = {}
    tables = []
    for at in parts:
        y0, y1 = struct.unpack_from("<i", at["dataWindow"], 4)[0], struct.unpack_from("<i", at["dataWindow"], 12)[0]
        h = y1 - y0 + 1
        tables.append((at, h, y0, struct.unpack_from(f"<{h}Q", b, p)))
        p += 8 * h
    for at, h, y0, off in tables:
        w = struct.unpack_from("<i", at["dataWindow"], 8)[0] + 1
        c, q, chans = at["channels"], 0, []
        while c[q]:
            e = c.index(b"\0", q)
            chans.append((c[q:e].decode(), struct.unpack_from("<i", c, e + 1)[0]))
            q = e + 17
        pre = at["name"][:].decode(errors="ignore") + "." if "name" in at else ""
        arr = {n: np.zeros((h, w), np.float32) for n, _ in chans}
        for o in off:
            o += 4 if multi else 0
            y = struct.unpack_from("<i", b, o)[0] - y0
            o += 8
            for n, t in chans:
                dt, sz = ("<f2", 2) if t == 1 else ("<f4", 4)
                arr[n][y] = np.frombuffer(b, dt, w, o)
                o += w * sz
        out.update({pre + n: a for n, a in arr.items()})
    return out


def save(D, M, out):
    from PIL import Image

    def bleed(t):
        """預乘 → 直通色，並把顏色往透明處擴散，縮小貼圖時邊緣才不會發黑"""
        lv = [t]
        while min(lv[-1].shape[:2]) > 8:
            a = lv[-1]
            a = a[:a.shape[0] // 2 * 2, :a.shape[1] // 2 * 2]
            lv.append((a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4)
        cur = lv[-1][..., :3] / np.maximum(lv[-1][..., 3:], 1e-4)
        for l in lv[-2::-1]:
            up = np.repeat(np.repeat(cur, 2, 0), 2, 1)
            h, w = l.shape[:2]
            up = np.pad(up, ((0, max(0, h - up.shape[0])), (0, max(0, w - up.shape[1])), (0, 0)), "edge")[:h, :w]
            k = np.clip(l[..., 3:] * 4, 0, 1)
            cur = (l[..., :3] / np.maximum(l[..., 3:], 1e-4)) * k + up * (1 - k)
        return cur
    c = np.clip(bleed(D), 0, 1)
    c = np.where(c <= .0031308, 12.92 * c, 1.055 * c ** (1 / 2.4) - .055)
    al = np.clip(D[..., 3:], 0, 1)
    n = bleed(M)
    n[..., :2] = n[..., :2] * 0.5 + 0.5
    for arr, name, q in ((np.concatenate([c, al], 2), "people_d.webp", 90), (np.clip(n, 0, 1), "people_n.webp", 90)):
        p = os.path.join(out, name)
        Image.fromarray((arr * 255 + .5).astype("uint8")).save(p, quality=q, method=6, exact=True)
        print(name, arr.shape, os.path.getsize(p) // 1024, "KB")


main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "..", "web", "assets", "real"))
