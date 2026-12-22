"""高精細身體：有指節與指甲的手、分片的球鞋與鞋帶、羅紋襪、護膝、布料模擬的球衣球褲。單位公分。"""
import numpy as np

import body as B
from sdf import cone, decimate, ellipsoid, grad_normals, loft, mesh, rbox, smax, smin, sstep
from skeleton import J, POS

P = lambda n: POS[J[n]]


# ── 手臂與手（只做左半邊，再鏡射） ──
def arm(q):
    d = cone(q, (13, 127.2, -5.2), (24, 127.3, -5.2), 3.7, 3.5)
    d = smin(d, cone(q, (24, 127.3, -5.2), (36.5, 127.3, -5.2), 3.45, 2.7), 1.5)
    d = smin(d, ellipsoid(q, (27.5, 127.6, -4.0), (6.5, 2.7, 2.6)), 1.6)      # 二頭肌
    d = smin(d, ellipsoid(q, (28.0, 127.0, -6.6), (6.5, 2.5, 2.3)), 1.6)      # 三頭肌
    d = smin(d, cone(q, (36.5, 127.3, -5.2), (45, 127.2, -5.2), 2.6, 2.7), 1.5)
    d = smin(d, ellipsoid(q, (37.2, 127.0, -7.2), (1.4, 1.1, 0.9)), 1.2)      # 手肘
    d = smin(d, ellipsoid(q, (43.0, 127.7, -4.3), (6.0, 2.5, 2.5)), 1.6)      # 前臂
    d = smin(d, cone(q, (45, 127.2, -5.2), (58, 127.3, -5.1), 2.65, 1.72), 1.6)
    d = smin(d, ellipsoid(q, (57.4, 128.4, -6.4), (0.9, 0.6, 0.7)), 0.8)      # 尺骨突起
    return d


FING = (("Index", 0.80), ("Middle", 0.84), ("Ring", 0.79), ("Pinky", 0.68))


def finger_pts(f):
    a, b, c = (P(f"LeftHand{f}{k}") for k in (1, 2, 3))
    return a, b, c, c + (c - b) * (0.92 if f != "Thumb" else 0.85)


def hand(q):
    # 手掌：手腕窄、指根寬
    x = q[..., 0]
    s = np.interp(x, [58, 61, 65, 69], [0.60, 0.82, 1.0, 1.05])
    pq = np.stack([x, 127.1 + (q[..., 1] - 127.1) / np.interp(x, [58, 62, 69], [1.05, 1.0, 0.82]), -5.0 + (q[..., 2] + 5.0) / s], -1)
    d = rbox(pq, (63.4, 127.1, -5.0), (5.1, 1.42, 3.65), 1.3) * 0.82
    d = smin(d, ellipsoid(q, (62.6, 126.3, -2.6), (3.0, 1.35, 1.5)), 0.9)     # 拇指球
    d = smin(d, ellipsoid(q, (62.5, 126.3, -7.2), (3.0, 1.2, 1.3)), 0.9)      # 小指側
    d = smax(d, -ellipsoid(q, (64.6, 125.2, -4.9), (2.3, 0.75, 1.7)), 0.7)    # 掌心
    fingers = None
    for f, r in FING:
        a, b, c, t = finger_pts(f)
        fd = smin(cone(q, a, b, r * 1.04, r * 0.93), cone(q, b, c, r * 0.95, r * 0.86), 0.12)
        fd = smin(fd, cone(q, c, t, r * 0.87, r * 0.70), 0.12)
        up = np.array([0, 1.0, 0])
        for j, k in ((a, 0.30), (b, 0.42), (c, 0.34)):                        # 指節
            fd = smin(fd, ellipsoid(q, j + up * r * 0.52, (0.52, r * 0.62, r * 0.80)), 0.25)
        for m, L in (((a * 0.42 + b * 0.58), 0.9), ((b + c) / 2, 0.62), ((c + t) / 2, 0.62)):  # 指腹
            fd = smin(fd, ellipsoid(q, m - up * r * 0.34, (L, r * 0.74, r * 0.82)), 0.25)
        for j in (b, c):                                                       # 指節上的細紋
            for o in (-0.16, 0.0, 0.16):
                fd = fd + 0.035 * np.exp(-((q[..., 0] - j[0] - o) / 0.05) ** 2) * (q[..., 1] > j[1]) * (np.abs(q[..., 2] - j[2]) < 0.8)
        fingers = fd if fingers is None else np.minimum(fingers, fd)
        d = smin(d, cone(q, np.array([60.5, 128.0, -5.0 + (a[2] + 5.0) * 0.55]), a + up * 0.35, 0.35, 0.42), 0.8)  # 手背筋
    d = smin(d, fingers, 0.42)
    a, b, c, t = finger_pts("Thumb")
    th = smin(cone(q, a, b, 1.35, 1.02), cone(q, b, c, 0.98, 0.90), 0.3)
    th = smin(th, cone(q, c, t, 0.92, 0.70), 0.2)
    th = smin(th, ellipsoid(q, b, (1.05, 1.05, 1.05)), 0.4)
    return smin(d, th, 0.85)


def arm_hand(p):
    q = B.mirror(p)
    d = smin(arm(q), hand(q), 1.1)
    return smax(d, -(q[..., 0] - 17.5), 0.2)


def nails():
    """指甲：指尖背面微微拱起的小片"""
    vs, ns, fs, off = [], [], [], 0
    for f, r in (*FING, ("Thumb", 0.90)):
        a, b, c, t = finger_pts(f)
        ax = (t - c) / np.linalg.norm(t - c)
        up = np.array([0, 1.0, 0.0]) if f != "Thumb" else np.array([-0.25, 0.75, 0.62])
        up = up - ax * (up @ ax)
        up /= np.linalg.norm(up)
        sd = np.cross(ax, up)
        w, L = r * 0.66, r * 0.86
        cen = c + (t - c) * 0.80
        rr = r * 0.80
        n = 9
        g = np.linspace(-1, 1, n)
        base = off
        for i in g:           # 沿手指
            for j in g:       # 橫向
                ww = w * (1 - 0.35 * max(0, -i) ** 3 - 0.45 * max(0, i) ** 4)
                ang = j * 0.95 * ww / rr
                drop = 0.10 * max(0, i) ** 2 + 0.05 * i ** 2
                vv = cen + ax * (i * L) + sd * np.sin(ang) * rr + up * (np.cos(ang) * rr + 0.075 - drop - 0.07 * (abs(j) > 0.99) - 0.09 * (i < -0.99))
                vs.append(vv), ns.append(sd * np.sin(ang) + up * np.cos(ang) + ax * 0.25 * i)
        for i in range(n - 1):
            for j in range(n - 1):
                k = base + i * n + j
                fs += [[k, k + n, k + 1], [k + 1, k + n, k + n + 1]]
        off += n * n
    v, n, f = np.array(vs), np.array(ns), np.array(fs)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    bad = np.sum(fn * n[f[:, 0]], 1) < 0
    f[bad] = f[bad][:, ::-1]
    return v, n, f


# ── 腿、護膝、襪子 ──
def leg_core(q):
    d = B.leg_core(q)
    d = smin(d, ellipsoid(q, (6.6, 35.5, -3.9), (2.7, 8.0, 2.7)), 2.0)   # 小腿內側
    d = smin(d, ellipsoid(q, (8.9, 36.5, -3.8), (2.5, 7.5, 2.5)), 2.0)
    d = smin(d, ellipsoid(q, (7.6, 66, 2.0), (4.6, 12, 4.2)), 3.0)       # 股四頭肌
    return d


def legs(p):
    q = B.mirror(p)
    return smax(smax(leg_core(q), q[..., 1] - 80, 0.3), 24 - q[..., 1], 0.3)


def kneepad(p):
    q = B.mirror(p)
    x, y, z = q[..., 0] - 7.6, q[..., 1], q[..., 2]
    d = leg_core(q) - 0.62
    a = np.arctan2(x, z + 1.0)
    front = np.exp(-(a / 0.85) ** 2)
    rib = 0.06 * np.cos(y * 5.2) * sstep(4.3, 4.9, np.abs(y - 47.8))
    d = d + rib + 0.035 * np.sin(a * 46) * (1 - front) * (np.abs(y - 47.8) < 4.6)
    pad = ellipsoid(q, (7.6, 47.8, 2.9), (3.85, 5.0, 2.9))
    d = smin(d, pad, 0.7)
    for k in (-2.2, 0.0, 2.2):                                              # 護墊的分格溝
        d = d + 0.13 * front * np.exp(-((y - 47.8 - k - 0.10 * x ** 2 * np.sign(k + 1e-9) * 0.4) / 0.16) ** 2)
    # 後膝的皺摺
    back = np.exp(-((np.abs(a) - np.pi) / 0.9) ** 2)
    d = d + 0.16 * back * np.sin(y * 2.3 + 0.6 * x) * (np.abs(y - 47.8) < 4)
    return smax(d, np.abs(y - 47.8) - 7.0, 0.5)


def socks(p):
    q = B.mirror(p)
    x, y, z = q[..., 0] - 7.6, q[..., 1], q[..., 2]
    d = leg_core(q) - 0.55
    d = smin(d, cone(q, (7.6, 9, -3.6), (7.6, 5, -2.0), 3.5, 3.5), 1.5)
    a = np.arctan2(x, z + 2.6)
    d = d + 0.05 * np.sin(a * 44) * sstep(22.6, 23.0, y)                     # 羅紋襪口
    d = d - 0.10 * sstep(22.8, 23.3, y)
    d = d + 0.13 * np.sin(y * 1.9 + 1.2 * np.sin(a)) * (1 - sstep(13, 17, y)) * sstep(8, 10, y)  # 腳踝堆疊
    d = smax(d, y - 28.5, 0.45)
    return smax(d, 3.5 - y, 0.3)


def sock_band(p, y0, y1):
    q = B.mirror(p)
    return smax(np.abs(socks(p) - 0.02) - 0.07, np.maximum(y0 - q[..., 1], q[..., 1] - y1), 0.04)


# ── 球鞋 ──
def last(q):
    """鞋楦"""
    d = ellipsoid(q, (7.6, 4.7, -4.0), (3.75, 4.9, 4.9))
    d = smin(d, ellipsoid(q, (7.75, 3.3, 5.0), (4.35, 3.1, 8.0)), 2.6)
    d = smin(d, cone(q, (7.65, 5.6, 1.0), (7.7, 4.2, 5.8), 3.2, 2.7), 1.8)
    return smin(d, cone(q, (7.6, 5, -3.9), (7.6, 10.3, -4.1), 3.75, 3.95), 1.5)


def _cut(q):
    return smax(1.8 - q[..., 1], q[..., 1] - 10.2 - 0.10 * q[..., 2] - 0.012 * (q[..., 2] + 3.5) ** 2, 0.3)


def shoe(p):
    q = B.mirror(p)
    d = last(q)
    # 透氣網布的細格
    d = d + 0.028 * np.sin(q[..., 0] * 9) * np.sin(q[..., 2] * 9) * sstep(3.5, 6, q[..., 2])
    collar = 0.35 * np.exp(-((q[..., 1] - 9.4 - 0.1 * q[..., 2]) / 0.8) ** 2)   # 鼓起的鞋口
    return smax(d - collar, _cut(q), 0.35)


def _panel(q, off, region):
    return smax(np.abs(last(q) - off + 0.12) - 0.16, region, 0.08)


def toe_guard(p):
    q = B.mirror(p)
    z, y = q[..., 2], q[..., 1]
    return _panel(q, 0.10, smax(smax(8.7 + 0.22 * (q[..., 0] - 7.7) ** 2 * -0.35 - z, 1.8 - y, 0.1), y - 5.2, 0.2))


def heel_guard(p):
    q = B.mirror(p)
    z, y = q[..., 2], q[..., 1]
    return _panel(q, 0.12, smax(smax(z + 4.2 + 0.30 * (y - 5), 1.8 - y, 0.1), y - 8.8, 0.2))


def wave(p):
    """側面的飾條：一道霧氣般上揚的曲線（原創圖樣）"""
    q = B.mirror(p)
    x, y, z = q[..., 0], q[..., 1], q[..., 2]
    c = 3.6 + 2.5 * sstep(6.5, -4.0, z) + 0.45 * np.sin(z * 0.75)
    w = 0.34 + 0.055 * np.clip(6.5 - z, 0, 9)
    r = np.maximum(np.abs(y - c) - w, np.maximum(z - 7.2, -4.0 - z))
    c2 = c - 1.35
    r2 = np.maximum(np.abs(y - c2) - w * 0.42, np.maximum(z - 5.8, -2.6 - z))
    return smax(_panel(q, 0.13, np.minimum(r, r2)), 1.6 - np.abs(x - 7.65), 0.1)


def eyestay(p):
    """鞋帶孔片"""
    q = B.mirror(p)
    x, y, z = q[..., 0] - 7.7, q[..., 1], q[..., 2]
    r = np.maximum(np.abs(np.abs(x) - 1.72) - 0.55, np.maximum(z - 6.0, -0.6 - z))
    return smax(_panel(q, 0.16, r), 4.2 - y, 0.1)


def tongue(p):
    q = B.mirror(p)
    x, y, z = q[..., 0] - 7.7, q[..., 1], q[..., 2]
    d = np.abs(last(q) - 0.18) - 0.2
    top = cone(q, (7.65, 8.8, 0.6), (7.65, 11.6, 0.0), 0.5, 0.42, (4.0, 1, 1))
    d = smax(d, np.maximum(np.abs(x) - 1.35, np.maximum(z - 6.2, 6.0 - y)), 0.12)
    return smin(d, top, 0.6)


def sole(p):
    q = B.mirror(p)
    f = q.copy()
    f[..., 1] = 3.2
    z, y = q[..., 2], q[..., 1]
    d = last(f) - 0.38
    top = 2.35 + 0.75 * sstep(6, 13, z) + 0.75 * sstep(-3, -9, z)
    d = smax(d, y - top, 0.3)
    d = d + 0.12 * np.exp(-((y - 1.35) / 0.12) ** 2)                           # 中底分線
    d = d + 0.07 * (np.sin(z * 4.0) > 0.4) * (y < 1.2)
    return smax(d, 0.75 - y, 0.12)


def outsole(p):
    q = B.mirror(p)
    f = q.copy()
    f[..., 1] = 3.2
    d = last(f) - 0.30
    tread = 0.10 * np.sin(q[..., 2] * 3.2 + 0.9 * np.abs(q[..., 0] - 7.7))
    return smax(smax(d, q[..., 1] - 0.95, 0.1), 0.08 + tread * 0.5 - q[..., 1], 0.08)


def tube(path, r, ring=7, up=(0, 1.0, 0)):
    """沿 path 的圓管"""
    c = np.asarray(path, float)
    t = np.gradient(c, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    s = np.cross(t, np.asarray(up, float))
    s /= np.maximum(np.linalg.norm(s, axis=1, keepdims=True), 1e-6)
    u = np.cross(s, t)
    a = np.arange(ring) / ring * 2 * np.pi
    rr = np.broadcast_to(np.asarray(r, float), (len(c),))
    n = s[:, None] * np.cos(a)[None, :, None] + u[:, None] * np.sin(a)[None, :, None]
    v = c[:, None] + n * rr[:, None, None] * np.array([1.0, 1.0, 1.0])
    f = []
    for i in range(len(c) - 1):
        for j in range(ring):
            p, q = i * ring + j, i * ring + (j + 1) % ring
            f += [[p, q, p + ring], [q, q + ring, p + ring]]
    v, n, f = v.reshape(-1, 3), n.reshape(-1, 3), np.array(f)
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    return (v, n, f if np.sum(fn * n[f[:, 0]]) > 0 else f[:, ::-1])


def surface_y(x, z, off):
    """鞋面在 (x, z) 的高度"""
    ys = np.arange(13, 2, -0.05)
    p = np.stack(np.broadcast_arrays(np.asarray(x)[:, None], ys[None], np.asarray(z)[:, None]), -1)
    d = last(p) - off
    k = np.argmax(d < 0, 1)
    return ys[k]


def laces():
    """交叉的鞋帶與蝴蝶結"""
    out = []
    zs = np.linspace(5.3, 0.1, 6)
    for i in range(5):
        for s in (-1, 1):
            t = np.linspace(-1, 1, 9)
            x = 7.7 + s * t * 1.75
            z = zs[i] + (zs[i + 1] - zs[i]) * (t + 1) / 2
            y = surface_y(x, z, 0.42 + (0.10 if s > 0 else 0.0)) + 0.12 * (1 - t ** 2)
            out.append(tube(np.stack([x, y, z], 1), 0.2))
    k = np.array([7.7, surface_y([7.7], [0.6], 0.6)[0] + 0.15, 0.8])
    for s in (-1, 1):                                                          # 圈
        a = np.linspace(0, 2 * np.pi, 17)
        lp = np.stack([k[0] + s * (1.25 - 1.25 * np.cos(a)), k[1] + 0.20 * np.sin(a / 2) * 2 - 0.5 * ((1 - np.cos(a)) / 2) ** 2, k[2] + 0.62 * np.sin(a) + 0.7 * (1 - np.cos(a)) / 2], 1)
        out.append(tube(lp, 0.17))
        t = np.linspace(0, 1, 8)
        out.append(tube(np.stack([k[0] + s * 1.7 * t, k[1] + 0.1 - 1.15 * t ** 2, k[2] + 0.9 * t + 0.4 * t ** 2], 1), 0.15))
    out.append(tube(np.stack([k[0] + np.linspace(-0.35, 0.35, 5), np.full(5, k[1] + 0.12), np.full(5, k[2])], 1), 0.32))
    return merge(out)


def merge(parts):
    off = np.cumsum([0] + [len(p[0]) for p in parts[:-1]])
    return (np.concatenate([p[0] for p in parts]), np.concatenate([p[1] for p in parts]), np.concatenate([p[2] + o for p, o in zip(parts, off)]))


def both_sides(part):
    v, n, f = part
    m = np.array([-1, 1, 1])
    return merge([(v, n, f), (v * m, n * m, f[:, ::-1])])


# ── 布料 ──
def torso_solid(q):
    """衣服底下的身體（只當布料模擬的碰撞體，不會畫出來）"""
    d = loft(q, B._JY, np.array(B._JX) - 1.5, np.array(B._JZ) - 1.4, B._JC, 2.2)
    d = smin(d, cone(q, (9.0, 125.6, -4.4), (27.5, 126.6, -5.2), 4.4, 3.9), 4.0)
    return smin(d, cone(q, (0, 124, -3.4), (0, 134, -3.4), 4.0, 4.0), 2.0)


def cloth(garment, collider, cut, pin, lo, hi, voxel=0.9, grow=0.05, frames=34, seed=3):
    """把 garment 的表面當成布，放大 grow 後落在 collider 上，自然形成皺褶。cut(v) < 0 的部分留下，布邊會貼齊 cut = 0。回傳 (v, f)，單位公分"""
    import bpy
    sc = bpy.context.scene
    sc.frame_start, sc.frame_end = 1, frames
    sc.gravity = (0, -9.81, 0)  # 模型是 Y 向上
    objs = []

    def obj(name, v, f):
        me = bpy.data.meshes.new(name)
        me.from_pydata((np.asarray(v) * 0.01).tolist(), [], np.asarray(f).tolist())
        ob = bpy.data.objects.new(name, me)
        sc.collection.objects.link(ob)
        objs.append(ob)
        return ob

    cv, cf = mesh(collider, lo, hi, 1.0)
    col = obj("col", cv, cf)
    cm = col.modifiers.new("c", "COLLISION")
    col.collision.thickness_outer = 0.0035
    col.collision.cloth_friction = 6
    gv, gf = mesh(garment, lo, hi, 0.8)
    g = obj("cloth", gv, gf)
    rm = g.modifiers.new("r", "REMESH")
    rm.mode, rm.voxel_size = "VOXEL", voxel * 0.01
    ev = g.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = bpy.data.meshes.new_from_object(ev)
    v = np.array([x.co[:] for x in me.vertices]) * 100
    polys = [list(p.vertices) for p in me.polygons]
    # 貼回原本的距離場（體素重建會縮一點）
    for _ in range(3):
        v = v - grad_normals(garment, v, 0.3) * garment(v)[:, None]
    cen = np.array([v[p].mean(0) for p in polys])
    ok = cut(cen) < 0
    polys = [p for p, k in zip(polys, ok) if k]
    used = np.unique(np.concatenate(polys))
    remap = -np.ones(len(v), int)
    remap[used] = np.arange(len(used))
    v = v[used]
    polys = [[int(remap[i]) for i in p] for p in polys]
    # 布邊沿切線拉齊，不留鋸齒
    count = {}
    for p in polys:
        for a, b in zip(p, p[1:] + p[:1]):
            count[(min(a, b), max(a, b))] = count.get((min(a, b), max(a, b)), 0) + 1
    rim = [e for e, c in count.items() if c == 1]
    nb = {}
    for a, b in rim:
        nb.setdefault(a, []).append(b), nb.setdefault(b, []).append(a)
    idx = np.array(list(nb))
    for _ in range(6):
        v[idx] -= grad_normals(cut, v[idx], 0.2) * cut(v[idx])[:, None]
        v[idx] = 0.5 * v[idx] + 0.5 * np.array([np.mean(v[nb[i]], 0) for i in idx])
    v[idx] -= grad_normals(cut, v[idx], 0.2) * cut(v[idx])[:, None]
    bpy.data.objects.remove(g)
    objs.pop()
    me = bpy.data.meshes.new("cloth")
    rng = np.random.default_rng(seed)
    me.from_pydata(((v + rng.normal(0, 0.03, v.shape)) * 0.01).tolist(), [], polys)
    g = bpy.data.objects.new("cloth", me)
    sc.collection.objects.link(g)
    objs.append(g)
    vg = g.vertex_groups.new(name="pin")
    w = pin(v)
    for i in np.where(w > 0)[0]:
        vg.add([int(i)], float(w[i]), "REPLACE")
    m = g.modifiers.new("cloth", "CLOTH")
    s = m.settings
    s.quality, s.mass, s.air_damping = 6, 0.18, 2.0
    s.tension_stiffness = s.compression_stiffness = 18
    s.shear_stiffness, s.bending_stiffness = 6, 0.12
    s.vertex_group_mass = "pin"
    s.shrink_min = -grow
    m.collision_settings.collision_quality = 3
    m.collision_settings.distance_min = 0.003
    m.collision_settings.use_self_collision = False
    m.point_cache.frame_end = frames
    for fr in range(1, frames + 1):
        sc.frame_set(fr)
    ev = g.evaluated_get(bpy.context.evaluated_depsgraph_get())
    out = ev.to_mesh()
    out.calc_loop_triangles()
    nv = np.array([x.co[:] for x in out.vertices]) * 100
    nf = np.array([t.vertices[:] for t in out.loop_triangles])
    ev.to_mesh_clear()
    for o in objs:
        bpy.data.objects.remove(o)
    move = np.linalg.norm(nv - v, axis=1)
    print(f"布料 {len(nv)} 點，平均移動 {move.mean():.2f} 公分、最大 {move.max():.2f}")
    if not np.isfinite(nv).all() or move.max() > 9:
        raise RuntimeError("布料模擬不穩定")
    # 朝外
    fn = np.cross(nv[nf[:, 1]] - nv[nf[:, 0]], nv[nf[:, 2]] - nv[nf[:, 0]])
    if np.mean(np.sum(fn * grad_normals(garment, nv[nf].mean(1), 0.5), 1)) < 0:
        nf = nf[:, ::-1]
    return nv, nf


def subdivide(v, f, times=1, thick=0.0):
    """Loop 細分讓皺褶平滑；thick 給布邊厚度（往內）"""
    import bpy
    me = bpy.data.meshes.new("s")
    me.from_pydata(v.tolist(), [], f.tolist())
    ob = bpy.data.objects.new("s", me)
    bpy.context.scene.collection.objects.link(ob)
    if thick:
        m = ob.modifiers.new("t", "SOLIDIFY")
        m.thickness, m.offset, m.use_rim_only = thick, -1, True
    if times:
        m = ob.modifiers.new("d", "SUBSURF")
        m.levels = times
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    out = ev.to_mesh()
    out.calc_loop_triangles()
    nv = np.array([x.co[:] for x in out.vertices])
    nf = np.array([t.vertices[:] for t in out.loop_triangles])
    ev.to_mesh_clear()
    bpy.data.objects.remove(ob)
    return nv, nf


def vertex_normals(v, f):
    n = np.zeros_like(v)
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3):
        np.add.at(n, f[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def jersey_cloth():
    def g(p):  # 上下與袖口先封起來，體素重建才有封閉的體積
        q = B.mirror(p)
        return np.maximum(B.jersey_solid(q, False) - 0.15, np.maximum(np.maximum(80.5 - q[..., 1], q[..., 1] - 138), q[..., 0] - 30))

    c = lambda p: torso_solid(B.mirror(p))

    def neck(v):
        return np.linalg.norm((v - [0, 132.6, -2.4]) / [1, 0.72, 1], axis=-1) - 6.4

    def cut(v):  # 下襬兩側略高、袖口、領口（領口以上整段拿掉）
        hem = 86.2 + 0.010 * v[..., 0] ** 2 - v[..., 1]
        top = np.maximum(-neck(v), np.where(np.abs(v[..., 0]) < 7, v[..., 1] - 131.5, -9))
        return np.maximum(np.maximum(hem, np.abs(v[..., 0]) - 25.4), top)

    # 肩膀大致固定、往下漸漸放鬆，皺褶才會落在腋下與腰
    pin = lambda v: np.clip(np.maximum(1.15 - neck(v) / 3.0, 0.55 * sstep(120, 127, v[:, 1])), 0, 1)
    return cloth(g, c, cut, pin, (-37, 76, -19), (37, 142, 17), voxel=0.85, grow=0.055)


def shorts_solid(q):
    d = loft(q, [80, 86, 92, 98, 101], [15.6, 15.7, 14.6, 12.9, 12.3], [10.9, 10.9, 9.9, 8.7, 8.3], [-0.9] * 5, 2.2)
    d = smax(d, q[..., 1] - 100, 0.3)
    d = smax(d, 80 - q[..., 1], 4.0)
    return smin(d, cone(q, (7.8, 84, -0.9), (8.5, 62, -0.6), 8.8, 9.2), 3.0)


def shorts(p):
    q = B.mirror(p)
    d = shorts_solid(q)
    x, y, z = q[..., 0], q[..., 1], q[..., 2]
    a = np.arctan2(x - 8.4, z)
    low = 1 - sstep(72, 90, y)
    # 褲管的垂墜摺＋髖側的斜摺
    d = d + low * (0.30 * np.sin(a * 6 + y * 0.10 + 0.8 * np.sin(y * 0.17)) + 0.12 * np.sin(a * 13 - y * 0.21))
    d = d + 0.20 * np.exp(-((y - 85) / 5.0) ** 2) * np.sin(y * 0.85 - x * 0.55 + 1.2) * sstep(3, 9, x)
    d = d + 1.5 * sstep(81.5, 87.5, y)                                          # 上衣底下收進去，才不會穿出下襬
    d = d - 0.10 * (1 - sstep(68.2, 68.6, y - 0.05 * x))                       # 摺起的褲口
    d = d + 0.10 * np.exp(-((y - 0.05 * x - 68.5) / 0.14) ** 2)
    return smax(d, 66.0 - y - 0.05 * x, 0.3)


def collar(segs=96, ring=8):
    """羅紋圓領：沿著領口掃一圈扁帶子，前低後高，內緣往脖子收"""
    a = np.arange(segs) / segs * 2 * np.pi
    r = np.stack([np.sin(a), 0 * a, np.cos(a)], -1)
    y = np.interp(np.abs(np.where(a > np.pi, a - 2 * np.pi, a)), np.radians([0, 25, 50, 75, 100, 130, 180]), [129.2, 129.4, 130.1, 131.1, 131.7, 131.7, 131.3])
    for _ in range(3):
        y = (np.roll(y, 1) + 2 * y + np.roll(y, -1)) / 4
    c = np.stack([6.35 * np.sin(a), y, -3.05 + 5.45 * np.cos(a)], -1)
    along = -0.72 * r + np.array([0, 0.69, 0])       # 帶子的寬度方向：往內往上
    out = 0.69 * r + np.array([0, 0.72, 0])
    t = np.cross(along, out)
    rib = np.where(np.arange(segs) % 2, 0.22, -0.22)[:, None]
    v, n = [], []
    for k in range(ring):
        b = k / ring * 2 * np.pi
        v.append(c + along * (0.15 + 0.95 * np.cos(b)) + out * (0.16 + 0.34 * np.sin(b)))
        m = along * np.cos(b) * 0.36 + out * np.sin(b) + t * rib
        n.append(m / np.linalg.norm(m, axis=1, keepdims=True))
    v, n = np.concatenate(v), np.concatenate(n)
    f = []
    for k in range(ring):
        for i in range(segs):
            p, q, u, w = k * segs + i, k * segs + (i + 1) % segs, (k + 1) % ring * segs + i, (k + 1) % ring * segs + (i + 1) % segs
            f += [[p, q, u], [q, w, u]]
    f = np.array(f)
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    return v, n, f if np.sum(fn * n[f[:, 0]]) > 0 else f[:, ::-1]
