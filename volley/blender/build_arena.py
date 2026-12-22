"""產生體育館 assets/models/arena.glb 與光照貼圖、木地板貼圖。

    python build_arena.py [--quick]     # --quick：低取樣，試看用

遊戲座標：x 為球場長邊、y 向上、z 為寬邊。Blender 端換成 (x, -z, y)。
光照用 Cycles 烘焙（窗外夕陽＋天光＋頂燈），執行期不必再算燈光。
"""
import os
import sys

import bpy
import numpy as np
from scipy.ndimage import gaussian_filter

from glb import Glb

HERE = os.path.dirname(os.path.abspath(__file__))
MODELS = os.path.join(HERE, "..", "assets", "models")
TEX = os.path.join(HERE, "..", "assets", "textures")
QUICK = "--quick" in sys.argv
RNG = np.random.default_rng(5)

HX, HZ, WALL_H = 18.0, 13.5, 8.6  # 館內半長、半寬、牆高
WIN_Y0, WIN_Y1 = 5.6, 8.1  # 側牆高窗
SUN_POWER, WIN_POWER, LAMP_POWER = 6.0, 9.0, 24.0


def lin(h):
    c = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


class Mesh:
    def __init__(self):
        self.v, self.f, self.c, self.n = [], [], [], 0

    def quad(self, a, b, c, d, col):
        self.v += [a, b, c, d]
        self.f.append([self.n, self.n + 1, self.n + 2, self.n + 3])
        self.c.append(lin(col) if isinstance(col, str) else col)
        self.n += 4

    def box(self, c, s, col, top=None, skip=""):
        x, y, z = c
        a, b, d = s[0] / 2, s[1] / 2, s[2] / 2
        P = lambda i, j, k: (x + i * a, y + j * b, z + k * d)
        faces = {"t": [(-1, 1, 1), (1, 1, 1), (1, 1, -1), (-1, 1, -1)], "b": [(-1, -1, -1), (1, -1, -1), (1, -1, 1), (-1, -1, 1)],
                 "f": [(-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)], "k": [(1, -1, -1), (-1, -1, -1), (-1, 1, -1), (1, 1, -1)],
                 "r": [(1, -1, 1), (1, -1, -1), (1, 1, -1), (1, 1, 1)], "l": [(-1, -1, -1), (-1, -1, 1), (-1, 1, 1), (-1, 1, -1)]}
        for k, q in faces.items():
            if k not in skip:
                self.quad(*[P(*p) for p in q], top if (top and k == "t") else col)

    def tube(self, a, b, r, col, n=8, caps=False):
        a, b = np.array(a, float), np.array(b, float)
        if np.linalg.norm(b - a) < 1e-3:
            return
        d = (b - a) / np.linalg.norm(b - a)
        u = np.cross(d, [0, 1, 0.01] if abs(d[1]) < 0.95 else [1, 0, 0])
        u /= np.linalg.norm(u)
        w = np.cross(d, u)
        ring = [u * np.cos(t) * r + w * np.sin(t) * r for t in np.arange(n) / n * 2 * np.pi]
        for i in range(n):
            j = (i + 1) % n
            self.quad(tuple(a + ring[i]), tuple(a + ring[j]), tuple(b + ring[j]), tuple(b + ring[i]), col)
        if caps:
            for i in range(1, n - 1, 2):
                self.quad(tuple(b + ring[0]), tuple(b + ring[i]), tuple(b + ring[i + 1]), tuple(b + ring[min(i + 2, n - 1)]), col)


def roof_y(z):
    """拱形屋頂。"""
    return WALL_H + 3.0 * (1 - (abs(z) / HZ) ** 2)


def structure():
    m = Mesh()
    wood, cream, steel, dark = "#dcb585", "#f3ede0", "#e9edf2", "#46505f"
    # ── 側牆：下半木板、中段白牆、上半窗帶（窗本身在發光物件裡）──
    for s in (-1, 1):
        z = s * HZ
        for i in range(18):
            x0, x1 = -HX + i * 2, -HX + (i + 1) * 2
            q = lambda y0, y1, col, zz=z: m.quad(*([(x0, y0, zz), (x1, y0, zz), (x1, y1, zz), (x0, y1, zz)][::-s]), col)
            q(0, 3.6, wood if i % 2 else "#d5ac7a")
            q(3.6, WIN_Y0, cream)
            q(WIN_Y1, WALL_H, cream)
        for i in range(10):  # 柱子
            x = -HX + i * 4
            m.box((x, WALL_H / 2, z - s * 0.2), (0.42, WALL_H, 0.4), "#e4d4b2")
        for i in range(37):  # 窗框
            m.box((-HX + i, (WIN_Y0 + WIN_Y1) / 2, z - s * 0.02), (0.07, WIN_Y1 - WIN_Y0, 0.08), steel)
        for y in (WIN_Y0, (WIN_Y0 + WIN_Y1) / 2, WIN_Y1):
            m.box((0, y, z - s * 0.03), (2 * HX, 0.08, 0.1), steel)
        # 二樓走道與欄杆
        m.box((0, 4.3, z - s * 0.75), (2 * HX, 0.16, 1.5), "#d8dde4", top="#b98a55")
        for y in (4.75, 5.1, 5.4):
            m.tube((-HX, y, z - s * 1.45), (HX, y, z - s * 1.45), 0.022, steel, 6)
        for i in range(25):
            x = -HX + i * 1.5
            m.tube((x, 4.35, z - s * 1.45), (x, 5.42, z - s * 1.45), 0.02, steel, 6)
    # ── 端牆 ──
    for s in (-1, 1):
        x = s * HX
        for i in range(14):
            z0, z1 = -HZ + i * HZ / 7, -HZ + (i + 1) * HZ / 7
            q = lambda y0, y1a, y1b, col: m.quad(*([(x, y0, z0), (x, y0, z1), (x, y1b, z1), (x, y1a, z0)][::s]), col)
            q(0, 2.2, 2.2, "#3f6f9f" if abs(i - 6.5) < 4 else (wood if i % 2 else "#d5ac7a"))  # 球門側的防撞墊
            q(2.2, 3.6, 3.6, wood if i % 2 else "#d5ac7a")
            q(3.6, roof_y(z0), roof_y(z1), cream)
        for z in (-10.8, 10.8):  # 門
            m.box((x - s * 0.05, 1.15, z), (0.1, 2.3, 1.9), "#7b4f2c")
            m.box((x - s * 0.11, 1.15, z), (0.03, 2.2, 0.04), dark)
            m.box((x - s * 0.13, 1.05, z - 0.12), (0.05, 0.3, 0.04), "#d9b23c"), m.box((x - s * 0.13, 1.05, z + 0.12), (0.05, 0.3, 0.04), "#d9b23c")
        m.box((x - s * 0.12, 6.4, 0), (0.24, 3.1, 7.4), "#20283a")  # 記分板外框
        for z in (-6.6, 6.6):  # 收起來的籃框
            m.box((x - s * 1.0, 6.2, z), (0.06, 1.05, 1.8), "#f4f6f8")
            for dy in (-0.4, 0.4):
                m.tube((x, 6.9 + dy, z + dy), (x - s * 1.0, 6.2 + dy, z + dy), 0.035, dark, 6)
            m.tube((x - s * 1.05, 5.85, z - 0.22), (x - s * 1.45, 5.85, z - 0.22), 0.015, "#e2622b", 6), m.tube((x - s * 1.05, 5.85, z + 0.22), (x - s * 1.45, 5.85, z + 0.22), 0.015, "#e2622b", 6)
    # ── 屋頂與桁架 ──
    N = 14
    zs = np.linspace(-HZ, HZ, N + 1)
    for i in range(N):
        a, b = zs[i], zs[i + 1]
        for k in range(9):
            x0, x1 = -HX + k * 4, -HX + (k + 1) * 4
            m.quad((x0, roof_y(a), a), (x1, roof_y(a), a), (x1, roof_y(b), b), (x0, roof_y(b), b), "#cfd6de" if (i + k) % 2 else "#c6ced8")
    for z in zs[1:-1:1]:
        m.box((0, roof_y(z) - 0.12, z), (2 * HX, 0.16, 0.1), "#aab4c0", skip="t")
    for k in range(1, 9):
        x = -HX + k * 4
        for i in range(N):
            a, b = zs[i], zs[i + 1]
            ta, tb = (x, roof_y(a) - 0.25, a), (x, roof_y(b) - 0.25, b)
            la, lb = (x, roof_y(a) * 0.55 + 3.55, a), (x, roof_y(b) * 0.55 + 3.55, b)
            m.tube(ta, tb, 0.07, "#5d86b8", 6), m.tube(la, lb, 0.06, "#5d86b8", 6)
            m.tube(la if i % 2 else ta, tb if i % 2 else lb, 0.035, "#86a6cb", 5)
            m.tube(lb, tb, 0.035, "#86a6cb", 5)
    # 燈具外殼
    for x, z in lamps():
        m.box((x, 8.02, z), (1.9, 0.12, 0.62), "#dfe5ec", skip="b")
        for dx in (-0.7, 0.7):
            m.tube((x + dx, 8.05, z), (x + dx, roof_y(z) - 0.3, z), 0.012, dark, 4)
    # ── 看台 ──
    for s in (-1, 1):
        for r in range(5):
            y, z = 0.42 * (r + 1), s * (8.9 + 0.82 * r)
            m.box((0, y / 2, z), (28, y, 0.82), "#e6ded0", top="#cbb694", skip="b")
            for k in range(-13, 14):  # 椅墊
                if k in (-7, 0, 7):
                    continue
                m.box((k * 1.0, y + 0.2, z + s * 0.14), (0.86, 0.09, 0.4), "#2f7f68" if k < 0 else "#6b4aa8", skip="b")
                m.box((k * 1.0, y + 0.42, z + s * 0.33), (0.86, 0.38, 0.06), "#2a7560" if k < 0 else "#5f3f9b", skip="b")
        for x in (-7, 0, 7):  # 走道階梯
            for r in range(10):
                m.box((x, 0.21 * (r + 1) / 2, s * (8.52 + 0.41 * r)), (0.9, 0.21 * (r + 1), 0.41), "#f3c94a" if r % 2 == 0 else "#efe6d6", skip="b")
        for x in (-14.05, 14.05):
            for y in (0.9, 1.5):
                m.tube((x, y, s * 8.6), (x, y + 1.7, s * 12.3), 0.025, steel, 6)
            for r in range(5):
                m.tube((x, 0.42 * r, s * (8.6 + 0.82 * r)), (x, 0.42 * r + 1.5, s * (8.6 + 0.82 * r)), 0.025, steel, 6)
    # ── 廣告看板底座（板面在執行期畫）──
    for s in (-1, 1):
        for x in np.arange(-12, 12.1, 3.0):
            m.box((x, 0.46, s * 7.95), (2.92, 0.92, 0.09), "#2b3446", skip="b")
        for z in np.arange(-5.4, 5.5, 2.7):
            m.box((s * 15.6, 0.46, z), (0.09, 0.92, 2.62), "#2b3446", skip="b")
    # ── 網柱護墊、裁判台 ──
    for s in (-1, 1):
        m.tube((0, 0, s * 5.5), (0, 2.5, s * 5.5), 0.055, "#d8dee6", 14, True)
        m.box((0, 0.95, s * 5.5), (0.26, 1.9, 0.26), "#2c5c94", skip="b")
        m.box((0, 0.04, s * 5.5), (0.5, 0.08, 0.5), dark, skip="b")
    for dx in (-0.36, 0.36):
        for dz in (-0.3, 0.3):
            m.tube((dx * 1.35, 0, -6.35 + dz * 1.4), (dx, 1.15, -6.35 + dz), 0.028, "#f2f4f7", 8)
            m.tube((dx, 1.15, -6.35 + dz), (dx, 2.05 if dz < 0 else 1.15, -6.35 + dz), 0.025, "#f2f4f7", 8)
    m.box((0, 1.17, -6.35), (0.85, 0.06, 0.72), "#2c5c94")
    for y in (0.35, 0.7):
        m.box((0, y, -6.85 + 0.05 * y), (0.7, 0.04, 0.12), "#f2f4f7")
    for y in (1.55, 2.05):
        m.tube((-0.36, y, -6.65), (0.36, y, -6.65), 0.022, "#f2f4f7", 6)
    # ── 記錄台、球員席 ──
    m.box((0, 0.74, 7.0), (2.6, 0.05, 0.62), "#f4f1ea")
    m.box((0, 0.4, 6.72), (2.6, 0.68, 0.03), "#2c5c94", skip="b")
    for x in (-1.2, 1.2):
        m.box((x, 0.36, 7.1), (0.05, 0.72, 0.5), dark, skip="b")
    for x in (-0.6, 0.6):
        m.box((x, 0.86, 6.95), (0.36, 0.24, 0.03), "#262c38")
    for s, col in ((-1, "#1f8f63"), (1, "#6a3bbd")):
        for k in range(4):
            x = s * (4.2 + k * 0.95)
            m.box((x, 0.44, 7.0), (0.48, 0.06, 0.46), col)
            m.box((x, 0.74, 7.24), (0.48, 0.5, 0.05), col)
            for dx in (-0.2, 0.2):
                for dz in (-0.18, 0.2):
                    m.tube((x + dx, 0, 7.0 + dz), (x + dx, 0.42, 7.0 + dz), 0.014, "#c9d0d8", 6)
        for k in range(3):  # 水壺與毛巾
            x = s * (8.3 + 0.22 * k)
            m.tube((x, 0, 6.95), (x, 0.24, 6.95), 0.045, ["#e8f2fb", "#7fc4ea", "#f3d25a"][k], 10, True)
        m.box((s * 8.55, 0.12, 7.3), (0.75, 0.24, 0.34), col, skip="b")
    # 球車
    for cx in (-11.4, 11.4):
        for dx in (-0.4, 0.4):
            for dz in (-0.28, 0.28):
                m.tube((cx + dx, 0.05, 6.6 + dz), (cx + dx, 1.0, 6.6 + dz), 0.016, "#c9d0d8", 6)
        for y in (0.42, 1.0):
            for dz in (-0.28, 0.28):
                m.tube((cx - 0.4, y, 6.6 + dz), (cx + 0.4, y, 6.6 + dz), 0.016, "#c9d0d8", 6)
            for dx in (-0.4, 0.4):
                m.tube((cx + dx, y, 6.32), (cx + dx, y, 6.88), 0.016, "#c9d0d8", 6)
        m.box((cx, 0.42, 6.6), (0.8, 0.02, 0.56), "#3a4458")
    return m


def lamps():
    return [(x, z) for x in (-13.5, -8.1, -2.7, 2.7, 8.1, 13.5) for z in (-6.0, 0.0, 6.0)]


def glow():
    """發光物件：窗、燈管。執行期用不受光的材質。"""
    win, lamp = Mesh(), Mesh()
    for s in (-1, 1):
        q = [(-HX, WIN_Y0, s * HZ), (HX, WIN_Y0, s * HZ), (HX, WIN_Y1, s * HZ), (-HX, WIN_Y1, s * HZ)]
        win.quad(*q[::-s], "#ffffff")
    for x, z in lamps():
        lamp.quad((x - 0.9, 7.95, z - 0.27), (x + 0.9, 7.95, z - 0.27), (x + 0.9, 7.95, z + 0.27), (x - 0.9, 7.95, z + 0.27), "#ffffff")
    return win, lamp


def pack_quads(m, size):
    """每個四邊形一塊矩形，依高度分層排進光照貼圖；自動找放得下的最大密度。"""
    v = np.array(m.v, float).reshape(-1, 4, 3)
    w = np.maximum(np.linalg.norm(v[:, 1] - v[:, 0], axis=1), np.linalg.norm(v[:, 2] - v[:, 3], axis=1))
    h = np.maximum(np.linalg.norm(v[:, 3] - v[:, 0], axis=1), np.linalg.norm(v[:, 2] - v[:, 1], axis=1))
    PAD = 2

    def layout(d):
        pw = np.clip(np.ceil(w * d), 1, size - 2 * PAD).astype(int) + PAD
        ph = np.clip(np.ceil(h * d), 1, size - 2 * PAD).astype(int) + PAD
        swap = ph > pw
        a, b = np.where(swap, ph, pw), np.where(swap, pw, ph)
        pos = np.zeros((len(w), 2), int)
        x = y = shelf = 0
        for i in np.lexsort((-a, -b)):
            if x + a[i] > size:
                x, y, shelf = 0, y + shelf, 0
            if shelf == 0:
                shelf = b[i]
            if y + shelf > size:
                return None
            pos[i] = x, y
            x += a[i]
        return pos, a - PAD, b - PAD, swap

    lo, hi, best = 1.0, 200.0, None
    for _ in range(18):
        mid = (lo + hi) / 2
        r = layout(mid)
        if r:
            lo, best = mid, r
        else:
            hi = mid
    pos, a, b, swap = best
    print(f"光照貼圖 {size}：{len(w)} 個面，每公尺 {lo:.1f} 像素")
    o = np.array([[0, 0], [1, 0], [1, 1], [0, 1]], float)
    uv = np.where(swap[:, None, None], o[None, :, ::-1], o[None])
    uv = pos[:, None, :] + 1 + uv * np.stack([a, b], 1)[:, None, :]
    return (uv / size).reshape(-1, 2), np.c_[pos, a, b], lo


# ── Blender 端 ──
def to_blender(m, name):
    me = bpy.data.meshes.new(name)
    v = np.array(m.v, float)
    me.from_pydata(np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).tolist(), [], m.f)
    col = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
    col.data.foreach_set("color", np.repeat(np.c_[np.array(m.c), np.ones(len(m.c))], 4, 0).astype(np.float32).ravel())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def vcol_material(img):
    mt = bpy.data.materials.new("Struct")
    mt.use_nodes = True
    nt = mt.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = 0.85
    a = nt.nodes.new("ShaderNodeVertexColor")
    a.layer_name = "Col"
    nt.links.new(a.outputs["Color"], b.inputs["Base Color"])
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = img
    nt.nodes.active = t
    return mt


def emit(name, col, power):
    mt = bpy.data.materials.new(name)
    mt.use_nodes = True
    nt = mt.node_tree
    nt.nodes.clear()
    e, o = nt.nodes.new("ShaderNodeEmission"), nt.nodes.new("ShaderNodeOutputMaterial")
    e.inputs["Color"].default_value = (*lin(col), 1)
    e.inputs["Strength"].default_value = power
    nt.links.new(e.outputs[0], o.inputs[0])
    return mt


def bake(ob, img, samples, *passes):
    sc = bpy.context.scene
    sc.cycles.samples = samples
    for o in bpy.data.objects:
        o.select_set(o is ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type="DIFFUSE", pass_filter=set(passes), margin=6, use_clear=True)
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    return px.reshape(h, w, 4)[..., :3]


def save_jpg(name, arr, q=90):
    from PIL import Image
    p = os.path.join(TEX, name)
    Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)).save(p, quality=q, subsampling=0)
    print("貼圖", name, f"{os.path.getsize(p) / 1e3:.0f} KB")


def srgb(a):
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * np.maximum(a, 1e-6) ** (1 / 2.4) - 0.055)


LM_SCALE = 3.0  # 光照貼圖的最大亮度；執行期乘回來（scene 端同值）


def smooth_quads(img, rects, sigma):
    """每個面各自高斯平滑，不會糊到隔壁的面。"""
    out = img.copy()
    for x, y, w, h in rects:
        s = np.s_[y:y + h + 2, x:x + w + 2]
        out[s] = gaussian_filter(img[s], (sigma, sigma, 0), mode="nearest")
    return out


def wood_tile(S=1024):
    """可重複的楓木地板，4 公尺見方；法線不需要，光澤由執行期反射負責。"""
    rows = 32
    h = S // rows
    img = np.zeros((S, S, 3))
    edge = np.ones((S, S))
    base = lin("#e3b878")
    grain = gaussian_filter(RNG.standard_normal((S, S)), (0.7, 26), mode="wrap")
    grain /= grain.std()
    wave = gaussian_filter(RNG.standard_normal((S, S)), (5, 90), mode="wrap")
    wave /= wave.std()
    for r in range(rows):
        cuts = sorted(RNG.choice(np.arange(0, S, 32), 3, replace=False))
        y0 = r * h
        for i, c in enumerate(cuts):
            n = (cuts[(i + 1) % 3] - c) % S or S
            idx = (c + np.arange(n)) % S
            tone = 1 + RNG.normal(0, 0.075)
            warm = RNG.normal(0, 0.03)
            sh = RNG.integers(0, S)
            g = np.roll(grain, sh, 0)[y0:y0 + h][:, idx] * 0.045 + np.roll(wave, sh, 0)[y0:y0 + h][:, idx] * 0.05
            img[y0:y0 + h, idx] = base * (tone + g[..., None]) * [1 + warm, 1, 1 - warm * 1.5]
            edge[y0:y0 + h, c] *= 0.55
        edge[y0] *= 0.62
    return img * edge[..., None]


def main():
    os.makedirs(TEX, exist_ok=True)
    save_jpg("wood.jpg", srgb(wood_tile()), 90)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.max_bounces = 6
    sc.cycles.sample_clamp_indirect = 6
    sc.world = bpy.data.worlds.new("w")
    sc.world.use_nodes = True
    sc.world.node_tree.nodes["Background"].inputs[0].default_value = (0, 0, 0, 1)

    st = structure()
    ob = to_blender(st, "Struct")
    size = 1024 if QUICK else 2048
    img = bpy.data.images.new("lm", size, size, float_buffer=True)
    ob.data.materials.append(vcol_material(img))
    uv = ob.data.uv_layers.new(name="LM")
    lmuv, rects, density = pack_quads(st, size)
    uv.data.foreach_set("uv", np.c_[lmuv[:, 0], lmuv[:, 1]].astype(np.float32).ravel())

    fl = Mesh()
    fl.quad((-HX, 0, HZ), (HX, 0, HZ), (HX, 0, -HZ), (-HX, 0, -HZ), "#cfa068")
    fob = to_blender(fl, "Floor")
    fw = 512 if QUICK else 1024
    fimg = bpy.data.images.new("fl", fw, fw * 3 // 4, float_buffer=True)
    fob.data.materials.append(vcol_material(fimg))
    fuv = fob.data.uv_layers.new(name="LM")
    fuv.data.foreach_set("uv", np.array([0, 0, 1, 0, 1, 1, 0, 1], np.float32))

    win, lamp = glow()
    w, l = to_blender(win, "Win"), to_blender(lamp, "Lamp")
    w.data.materials.append(emit("we", "#d6e8ff", WIN_POWER))
    l.data.materials.append(emit("le", "#fff8ea", LAMP_POWER))
    # 夕陽從 +z 側高窗斜射進來
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.color = tuple(lin("#ffe9c8"))
    sun.data.angle = 0.012
    from mathutils import Vector
    d = Vector((0.42, 1.0, -0.62))  # Blender 座標；y 正 = 遊戲 -z
    sun.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(sun)
    # 太陽只從窗戶進來：窗面本身會擋光，改成對陰影不可見；屋頂和牆會擋其餘
    w.visible_shadow = False
    glow_mats = [(w.data.materials[0], WIN_POWER), (l.data.materials[0], LAMP_POWER)]

    def lights(sun_on, glow_on):
        sun.data.energy = SUN_POWER if sun_on else 0
        for mt, p in glow_mats:
            mt.node_tree.nodes["Emission"].inputs["Strength"].default_value = p if glow_on else 0

    def full_bake(o, im, smooth, samples):
        """日光直射（邊界銳利、幾乎沒有雜訊）＋ 燈具與反彈光（柔和，可以放心平滑）。"""
        lights(True, False)
        a = bake(o, im, max(8, samples // 3), "DIRECT")
        lights(False, True)
        b = bake(o, im, samples, "DIRECT")
        lights(True, True)
        return a, smooth(b + bake(o, im, samples, "INDIRECT"))

    sc.render.bake.use_selected_to_active = False
    a, b = full_bake(ob, img, lambda x: smooth_quads(x, rects, 0.3 * density), 16 if QUICK else 40)
    lm = a + b
    a, b = full_bake(fob, fimg, lambda x: gaussian_filter(x, (0.3 * fw / 36,) * 2 + (0,), mode="nearest"), 32 if QUICK else 96)
    flm = gaussian_filter(a, (0.7, 0.7, 0)) + b
    print("亮度：結構", np.percentile(lm[lm.sum(-1) > 0], [5, 50, 95, 99]).round(2), "地板", np.percentile(flm, [5, 50, 95, 99]).round(2))
    save_jpg("arena_light.jpg", srgb(lm[::-1] / LM_SCALE), 88)
    save_jpg("floor_light.jpg", srgb(flm[::-1] / LM_SCALE), 92)

    # 輸出 GLB：每個面四個獨立頂點；uv 放光照座標（glTF 的 v 由上往下）
    g = Glb()
    uvs = lmuv.copy()
    uvs[:, 1] = 1 - uvs[:, 1]
    f = np.array(st.f)
    tri = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
    c = np.repeat(np.c_[np.sqrt(np.array(st.c)), np.ones(len(st.c))], 4, 0)  # 開根號存，8 位元暗部才夠
    v = np.array(st.v, float)
    p = g.primitive(g.material("Struct"), v, None, tri, uv=uvs, color=c)
    g.node(root=True, name="Struct", mesh=g.mesh("Struct", [p]))
    for nm, mm in (("Window", win), ("Lamp", lamp)):
        ff = np.array(mm.f)
        p = g.primitive(g.material(nm), np.array(mm.v, float), None, np.concatenate([ff[:, [0, 1, 2]], ff[:, [0, 2, 3]]]))
        g.node(root=True, name=nm, mesh=g.mesh(nm, [p]))
    out = os.path.join(MODELS, "arena.glb")
    g.save(out)
    print("輸出 arena.glb", f"{os.path.getsize(out) / 1e6:.2f} MB，{len(tri)} 三角形")


main()
