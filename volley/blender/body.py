"""球員身體、球衣、鞋襪的造型（距離場）、UV 與骨頭權重。單位：公分，T 字姿勢。"""
import numpy as np

from sdf import cone, decimate, ellipsoid, grad_normals, loft, mesh, rbox, smax, smin, sstep
from skeleton import J, NAMES, POS

HC = np.array([0, 151.0, 0.2])  # 頭顱中心
HR = np.array([8.2, 9.5, 9.0])


def mirror(p):
    q = p.copy()
    q[..., 0] = np.abs(q[..., 0])
    return q


# ── 皮膚 ──
def head(p):
    q = mirror(p)
    d = ellipsoid(q, HC, HR)
    # 臉：往下收成小巧的下巴
    d = smin(d, ellipsoid(q, (0, 147.2, 2.3), (6.9, 6.2, 6.6)), 3.0)
    d = smin(d, ellipsoid(q, (0, 142.9, 5.4), (2.5, 2.1, 2.7)), 4.2)
    d = smin(d, ellipsoid(q, (3.7, 146.4, 5.0), (2.7, 2.6, 2.6)), 2.5)
    # 眼窩稍微內凹、鼻尖小小的
    d = smax(d, -ellipsoid(q, (3.5, 149.4, 11.4), (3.1, 2.1, 2.5)), 1.6)
    d = smin(d, cone(q, (0, 148.6, 8.6), (0, 146.5, 9.45), 0.35, 0.55), 1.1)
    d = smin(d, ellipsoid(q, (7.9, 149.0, -0.6), (1.0, 2.6, 1.7)), 0.7)  # 耳朵
    d = smin(d, cone(q, (0, 143, -2.2), (0, 130, -3.6), 4.1, 4.5), 1.6)  # 脖子
    d = smin(d, cone(q, (0, 129.5, -3.6), (9, 126.5, -4.6), 4.0, 3.6), 4.0)
    return smax(d, -(q[..., 1] - 126.5), 0.3)


def arms(p):
    q = mirror(p)
    d = cone(q, (13, 127.2, -5.2), (24, 127.3, -5.2), 3.7, 3.55)
    d = smin(d, cone(q, (24, 127.3, -5.2), (37, 127.3, -5.2), 3.55, 2.85), 1.5)
    d = smin(d, cone(q, (37, 127.3, -5.2), (45, 127.2, -5.2), 2.8, 2.95), 1.5)
    d = smin(d, cone(q, (45, 127.2, -5.2), (59, 127.3, -5.2), 2.95, 1.95), 1.5)
    palm = rbox(q, (63.6, 127.1, -5.0), (4.9, 1.45, 3.7), 1.4)
    d = smin(d, palm, 1.4)
    for f, r in (("Index", 0.82), ("Middle", 0.86), ("Ring", 0.82), ("Pinky", 0.7)):
        a, b, c = (POS[J[f"LeftHand{f}{k}"]] for k in (1, 2, 3))
        tip = c + (c - b) * 0.95
        fd = np.minimum(cone(q, a, b, r, r * 0.95), np.minimum(cone(q, b, c, r * 0.95, r * 0.88), cone(q, c, tip, r * 0.88, r * 0.72)))
        d = smin(d, fd, 0.35)
    a, b, c = (POS[J[f"LeftHandThumb{k}"]] for k in (1, 2, 3))
    th = np.minimum(cone(q, a, b, 1.35, 1.0), np.minimum(cone(q, b, c, 1.0, 0.92), cone(q, c, c + (c - b) * 0.8, 0.92, 0.72)))
    d = smin(d, th, 0.7)
    return smax(d, -(q[..., 0] - 17.5), 0.2)


def leg_core(q):
    d = cone(q, (7.6, 86, -1.0), (7.6, 62, -0.6), 7.6, 6.1)
    d = smin(d, cone(q, (7.6, 62, -0.6), (7.6, 48, -0.9), 6.1, 4.6), 2)
    d = smin(d, cone(q, (7.6, 48, -0.7), (7.6, 40, -1.6), 4.4, 4.2), 2)
    d = smin(d, ellipsoid(q, (7.8, 34.5, -3.0), (4.2, 10, 4.3)), 3)
    return smin(d, cone(q, (7.6, 34, -2.0), (7.6, 9, -3.7), 3.8, 2.7), 2)


def legs(p):
    q = mirror(p)
    d = leg_core(q)
    d = smax(d, q[..., 1] - 80, 0.3)
    return smax(d, 24 - q[..., 1], 0.3)  # 襪子以下不用皮膚


# ── 球衣：寬鬆的上衣 ──
_JY = [84, 90, 97, 104, 111, 118, 123, 127, 130.5]
_JX = [16.6, 16.1, 14.0, 12.5, 12.9, 13.7, 13.6, 10.8, 6.0]
_JZ = [11.8, 11.5, 10.0, 9.0, 9.7, 10.0, 8.8, 6.8, 5.0]
_JC = [-0.6, -0.6, -0.6, -0.8, -0.8, -1.2, -2.2, -3.0, -3.4]


def jersey_solid(q, wrinkle=True):
    d = loft(q, _JY, _JX, _JZ, _JC, 2.25)
    d = smin(d, cone(q, (9.0, 125.6, -4.4), (27.5, 126.6, -5.2), 5.5, 6.2), 5.0)
    if wrinkle:
        x, y, z = q[..., 0], q[..., 1], q[..., 2]
        low = 1 - sstep(96, 112, y)
        d = d + 0.42 * low * np.sin(np.arctan2(x, z + 0.6) * 7 + y * 0.12)
        d = d + 0.22 * sstep(90, 98, y) * (1 - sstep(104, 114, y)) * np.sin(y * 0.7 + x * 0.35 + 1.3 * np.tanh(z))
        arm = sstep(13, 18, x)
        d = d + 0.24 * arm * np.sin(x * 1.25 + z * 0.55)
    return d


def jersey(p):
    q = mirror(p)
    d = jersey_solid(q)
    d = smax(d, 86.5 - q[..., 1] + 0.10 * np.abs(q[..., 2]), 0.45)
    d = smax(d, q[..., 0] - 25.6, 0.45)
    # 圓領
    neck = np.linalg.norm((q - np.array([0, 132.6, -2.4])) / np.array([1, 0.72, 1]), axis=-1) - 6.4
    return smax(d, -neck, 0.5)


def collar(p):
    q = mirror(p)
    d = np.abs(np.linalg.norm((q - np.array([0, 132.6, -2.4])) / np.array([1, 0.72, 1]), axis=-1) - 6.5) - 0.42
    body = jersey_solid(q, False)
    return smax(d, np.abs(body + 0.1) - 0.55, 0.3)


def shorts_solid(q):
    d = loft(q, [80, 86, 92, 98, 101], [15.6, 15.7, 14.6, 12.9, 12.3], [10.9, 10.9, 9.9, 8.7, 8.3], [-0.9] * 5, 2.2)
    d = smax(d, q[..., 1] - 100, 0.3)
    d = smax(d, 80 - q[..., 1], 4.0)
    leg = cone(q, (7.8, 84, -0.9), (8.5, 62, -0.6), 8.8, 9.2)
    d = smin(d, leg, 3.0)
    x, y, z = q[..., 0], q[..., 1], q[..., 2]
    return d + 0.26 * (1 - sstep(74, 90, y)) * np.sin(np.arctan2(x - 8.4, z) * 7 + y * 0.2)


def shorts(p):
    q = mirror(p)
    d = shorts_solid(q)
    return smax(d, 66.0 - q[..., 1] - 0.05 * q[..., 0], 0.45)


def kneepad(p):
    q = mirror(p)
    d = leg_core(q) - 0.7
    d = smin(d, ellipsoid(q, (7.6, 47.6, 3.2), (3.7, 5.2, 2.5)), 1.4)
    d = smax(d, np.abs(q[..., 1] - 47.8) - 7.0, 0.8)
    return d


def socks(p):
    q = mirror(p)
    d = leg_core(q) - 0.6
    d = smin(d, cone(q, (7.6, 9, -3.6), (7.6, 5, -2.0), 3.6, 3.6), 1.5)
    d = smax(d, q[..., 1] - 28.5, 0.7)
    return smax(d, 3.5 - q[..., 1], 0.3)


def shoe_solid(q):
    d = ellipsoid(q, (7.6, 4.6, -3.6), (4.1, 4.9, 5.2))
    d = smin(d, ellipsoid(q, (7.7, 3.4, 4.5), (4.5, 3.4, 8.6)), 2.6)
    d = smin(d, cone(q, (7.6, 5, -3.8), (7.6, 10.2, -3.9), 4.0, 4.2), 1.6)
    return d


def shoe(p):
    q = mirror(p)
    d = shoe_solid(q)
    d = smax(d, q[..., 1] - 10.4 - 0.12 * q[..., 2], 0.4)
    return smax(d, 1.9 - q[..., 1], 0.2)


def sole(p):
    q = mirror(p)
    f = q.copy()
    f[..., 1] = 3.0
    d = shoe_solid(f) - 0.35
    top = 2.7 + 0.5 * sstep(4, 12, q[..., 2]) + 0.5 * sstep(-3, -9, q[..., 2])
    d = smax(d, q[..., 1] - top, 0.35)
    return smax(d, 0.05 - q[..., 1], 0.35)


# ── 權重 ──
def weights(v, loose=0.0, stiff_neck=False):
    w = np.zeros((len(v), len(NAMES)))
    x, y, z = np.abs(v[:, 0]), v[:, 1], v[:, 2]
    left = v[:, 0] >= 0
    # 軀幹沿高度分給脊椎
    chain = ["Hips", "Spine", "Spine1", "Spine2"]
    knots = [96, 104, 112, 120]
    for i, n in enumerate(chain):
        lo = 1.0 if i == 0 else sstep(knots[i - 1], knots[i], y)
        hi = 0.0 if i == 3 else sstep(knots[i], knots[i + 1], y)
        w[:, J[n]] = lo - hi if i else 1 - hi
    neck = sstep(128.5, 134, y) * (1 - sstep(6, 10, x))
    hd = sstep(137, 142.5, y + 0.25 * (z + 2)) * (x < 12)
    neck = np.maximum(neck, hd)
    if stiff_neck:  # 衣領不跟著脖子轉
        neck, hd = neck * 0.15, hd * 0
    w *= (1 - neck)[:, None]
    w[:, J["Neck"]] += neck * (1 - hd)
    w[:, J["Head"]] += neck * hd
    up = sstep(110, 121, y) * (1 - sstep(133.5, 137, y))
    sh = sstep(4.5, 11.5, x) * sstep(119, 127, y) * 0.65 * (1 - sstep(132, 136, y))
    arm = sstep(10.8, 17.2, x + (y - 127) * 0.28) * up
    fore = sstep(33.6, 40.4, x)
    hand = sstep(56.6, 61.0, x)
    hips_leg = 1 - sstep(79 - loose, 93 - loose, y)
    knee = 1 - sstep(42.5, 52, y)
    foot = 1 - sstep(6.5, 11.5, y - 0.2 * np.maximum(0, z))
    toe = sstep(2.5, 7.5, z) * (y < 8)
    for S, m in (("Left", left), ("Right", ~left)):
        s = m.astype(float)
        k = s * sh
        w *= (1 - k)[:, None]
        w[:, J[S + "Shoulder"]] += k
        k = s * arm
        w *= (1 - k)[:, None]
        w[:, J[S + "Arm"]] += k * (1 - fore)
        w[:, J[S + "ForeArm"]] += k * fore * (1 - hand)
        w[:, J[S + "Hand"]] += k * hand
    # 腿：胯部中間左右各半
    r = sstep(-2.2, 2.2, v[:, 0])
    w *= (1 - hips_leg)[:, None]
    for S, side in (("Left", r), ("Right", 1 - r)):
        k = hips_leg * side
        w[:, J[S + "UpLeg"]] += k * (1 - knee)
        w[:, J[S + "Leg"]] += k * knee * (1 - foot)
        w[:, J[S + "Foot"]] += k * knee * foot * (1 - toe)
        w[:, J[S + "ToeBase"]] += k * knee * foot * toe
    # 手指
    far = np.where(x > 64)[0]
    if len(far):
        q = np.abs(v[far, 0:1]) * [1, 0, 0] + v[far] * [0, 1, 1]
        segs, ids = [], []
        for f in ("Thumb", "Index", "Middle", "Ring", "Pinky"):
            pts = [POS[J[f"LeftHand{f}{k}"]] for k in (1, 2, 3)]
            pts.append(pts[2] + (pts[2] - pts[1]))
            for k in range(3):
                segs.append((pts[k], pts[k + 1])), ids.append(f"Hand{f}{k + 1}")
        d = np.stack([cone(q, a, b, 0.01, 0.01) for a, b in segs], 1)
        inv = 1 / np.maximum(d, 0.05) ** 5
        inv /= inv.sum(1, keepdims=True)
        base = np.array([POS[J["LeftHandIndex1"]][0]] * len(far))
        amt = sstep(-1.6, 1.0, q[:, 0] - base)
        thumb = d[:, :3].min(1) < d[:, 3:].min(1)
        amt = np.where(thumb, sstep(0, 1.6, q[:, 2] - POS[J["LeftHandThumb1"]][2] + 1.0), amt)
        w[far] *= (1 - amt)[:, None]
        for c, n in enumerate(ids):
            for S, m in (("Left", left[far]), ("Right", ~left[far])):
                w[far[m], J[S + n]] += (amt * inv[:, c])[m]
    return w


def pack(w):
    """每點取最大的 4 根骨頭，量化成總和 255。"""
    idx = np.argsort(-w, 1)[:, :4]
    val = np.take_along_axis(w, idx, 1)
    val /= val.sum(1, keepdims=True)
    q = np.floor(val * 255).astype(int)
    q[:, 0] += 255 - q.sum(1)
    idx[q == 0] = 0
    return idx, q


def split(v, n, f, key):
    """依面的分類 key 把共用頂點拆開。回傳 [(v, n, f), ...]"""
    out = []
    for k in np.unique(key):
        ff = f[key == k]
        used, inv = np.unique(ff, return_inverse=True)
        out.append((int(k), v[used], n[used], inv.reshape(-1, 3)))
    return out


def planar(v, back, x_half, y0, y1):
    """前後兩半的平面投影：前面放左半、後面放右半。"""
    u = (v[:, 0] + x_half) / (2 * x_half)
    u = 0.5 + (1 - u) / 2 if back else u / 2
    return np.stack([u, 1 - (v[:, 1] - y0) / (y1 - y0)], 1)


def build(fast=False):
    """回傳 {材質名: (v, n, f, uv, w)}"""
    s = 1.8 if fast else 1.0
    parts = {}

    def make(name, fn, lo, hi, step, tris, loose=0.0, uv=None, soft=0.5):
        v, f = mesh(fn, lo, hi, step * s)
        v, f = decimate(v, f, tris)
        n = grad_normals(fn, v, soft)  # soft 越大，卡通陰影的邊界越乾淨
        chunks = [(0, v, n, f)]
        if uv:
            fn_n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
            chunks = split(v, n, f, (fn_n[:, 2] < 0).astype(int))
        vs, ns, fs, us, off = [], [], [], [], 0
        for back, cv, cn, cf in chunks:
            vs.append(cv), ns.append(cn), fs.append(cf + off)
            us.append(planar(cv, back, *uv) if uv else np.zeros((len(cv), 2)))
            off += len(cv)
        v = np.concatenate(vs)
        parts[name] = (v, np.concatenate(ns), np.concatenate(fs), np.concatenate(us), weights(v, loose, name in ("Jersey", "Collar")))
        print(f"{name:8s} {len(v):6d} 點 {off and sum(len(a) for a in fs):6d} 面")

    make("Head", head, (-13, 125, -12), (13, 163, 13), 0.42, 5600)
    make("Arms", arms, (-79, 118, -13), (79, 134, 8), 0.42, 5600, soft=0.7)
    make("Legs", legs, (-20, 10, -12), (20, 82, 10), 0.6, 2400, soft=1.0)
    make("Jersey", jersey, (-30, 82, -16), (30, 136, 14), 0.5, 5000, uv=(27, 84, 133), soft=2.2)
    make("Collar", collar, (-11, 122, -13), (11, 134, 8), 0.32, 900)
    make("Shorts", shorts, (-22, 62, -16), (22, 103, 14), 0.5, 2600, loose=1.5, uv=(20, 62, 101), soft=1.8)
    make("Kneepad", kneepad, (-16, 38, -10), (16, 57, 9), 0.5, 1400)
    make("Socks", socks, (-14, 2, -10), (14, 31, 5), 0.42, 1300, soft=0.9)
    make("Shoe", shoe, (-14, 0, -11), (14, 12.5, 15), 0.42, 1900)
    make("Sole", sole, (-14, -1, -11), (14, 5, 15), 0.42, 800)
    # 臉：頭部正面拆成自己的材質，方便執行期畫眼睛與表情
    v, n, f, _, w = parts.pop("Head")
    c, fnn = v[f].mean(1), n[f].mean(1)
    face = (fnn[:, 2] > 0.12) & (c[:, 1] > 141.2) & (c[:, 1] < 158) & (c[:, 2] > 2.0) & (np.abs(c[:, 0]) < 7.6)
    for name, m in (("Face", face), ("Head", ~face)):
        used, inv = np.unique(f[m], return_inverse=True)
        uv = np.stack([(v[used][:, 0] + 9) / 18, 1 - (v[used][:, 1] - 140.5) / 18], 1)
        parts[name] = (v[used], n[used], inv.reshape(-1, 3), uv, w[used])
    return parts
