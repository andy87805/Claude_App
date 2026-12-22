"""純 numpy 的幾何工具：斷面放樣（loft）、管狀物、旋轉體、翼型。

所有函式回傳 (verts, faces)，再交給 common.mesh_object 建成 Blender 物件。
"""
import math

import numpy as np


def superellipse(hw, zb, zt, n=32, exp_top=2.6, exp_bot=4.0, cx=0.0):
    """圓角矩形斷面（上半部較圓、下半部較平），回傳 [(x, z)]，逆時針、從右側中點開始。"""
    zc = (zb + zt) * 0.5
    hh = (zt - zb) * 0.5
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        c, s = math.cos(t), math.sin(t)
        e = exp_top if s >= 0 else exp_bot
        x = hw * math.copysign(abs(c) ** (2 / e), c)
        z = hh * math.copysign(abs(s) ** (2 / e), s)
        pts.append((cx + x, zc + z))
    return pts


def loft(sections, cap_start=True, cap_end=True, closed=True):
    """sections：list of list of 3D points（每圈點數相同）。依序連成管狀網格。"""
    n = len(sections[0])
    verts = [p for sec in sections for p in sec]
    faces = []
    for s in range(len(sections) - 1):
        a, b = s * n, (s + 1) * n
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            faces.append((a + i, a + j, b + j, b + i))
    if closed:
        if cap_start:
            c = len(verts)
            verts.append(tuple(np.mean(sections[0], axis=0)))
            faces += [(c, (i + 1) % n, i) for i in range(n)]
        if cap_end:
            c = len(verts)
            verts.append(tuple(np.mean(sections[-1], axis=0)))
            base = (len(sections) - 1) * n
            faces += [(c, base + i, base + (i + 1) % n) for i in range(n)]
    return verts, faces


def catmull(points, n):
    """通過所有控制點的平滑曲線（Catmull-Rom），每段 n 個點。"""
    p = np.asarray(points, float)
    q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(1, len(q) - 2):
        a, b, c, d = q[i - 1:i + 3]
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(p[-1])
    return [tuple(x) for x in out]


def interp_profile(keys, y):
    """keys：[(y, dict)] 依 y 排序（遞減或遞增皆可）；對 dict 的每個值做平滑內插。"""
    ys = [k[0] for k in keys]
    if ys[0] > ys[-1]:
        keys = keys[::-1]
        ys = ys[::-1]
    y = min(max(y, ys[0]), ys[-1])
    for i in range(len(keys) - 1):
        if ys[i] <= y <= ys[i + 1]:
            t = (y - ys[i]) / max(ys[i + 1] - ys[i], 1e-9)
            t = t * t * (3 - 2 * t)
            a, b = keys[i][1], keys[i + 1][1]
            return {k: a[k] * (1 - t) + b[k] * t for k in a}
    return dict(keys[-1][1])


def frames_along(points):
    """平行傳輸座標系：回傳每點的 (切線, 法線, 副法線)。"""
    p = np.asarray(points, float)
    t = np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    ref = np.array([0, 0, 1.0]) if abs(t[0][2]) < 0.9 else np.array([1.0, 0, 0])
    n = np.cross(t[0], ref)
    n /= np.linalg.norm(n)
    ns = [n]
    for i in range(1, len(p)):
        n = n - t[i] * np.dot(n, t[i])
        n /= np.linalg.norm(n)
        ns.append(n)
    ns = np.array(ns)
    bs = np.cross(t, ns)
    return t, ns, bs


def tube(points, radius, sides=12, cap=True, flatten=1.0):
    """沿著點列產生管子。radius 可為常數或與 points 等長的列表；flatten<1 會壓扁成翼型截面。"""
    p = np.asarray(points, float)
    radii = np.broadcast_to(np.asarray(radius, float), (len(p),))
    _, ns, bs = frames_along(p)
    secs = []
    for i in range(len(p)):
        ring = []
        for k in range(sides):
            a = 2 * math.pi * k / sides
            ring.append(tuple(p[i] + radii[i] * (math.cos(a) * ns[i] + flatten * math.sin(a) * bs[i])))
        secs.append(ring)
    return loft(secs, cap, cap)


def revolve_x(profile, segments=64, center=(0, 0, 0)):
    """把 (x, r) 剖面繞 X 軸旋轉一圈（用於輪胎、輪圈）。profile 不需要封閉。"""
    verts, faces = [], []
    m = len(profile)
    for s in range(segments):
        a = 2 * math.pi * s / segments
        ca, sa = math.cos(a), math.sin(a)
        for x, r in profile:
            verts.append((center[0] + x, center[1] + r * ca, center[2] + r * sa))
    for s in range(segments):
        s2 = (s + 1) % segments
        for i in range(m - 1):
            a = s * m + i
            b = s2 * m + i
            faces.append((a, a + 1, b + 1, b))
    return verts, faces


def naca(chord, thickness=0.12, camber=0.04, camber_pos=0.4, n=24):
    """NACA 4 位數翼型，回傳 [(u, v)]：u 從前緣(0)到後緣(chord)，v 為上下。順時針封閉環。"""
    xs = 0.5 * (1 - np.cos(np.linspace(0, math.pi, n)))
    yt = 5 * thickness * (0.2969 * np.sqrt(xs) - 0.1260 * xs - 0.3516 * xs ** 2 + 0.2843 * xs ** 3 - 0.1036 * xs ** 4)
    m, p = camber, camber_pos
    yc = np.where(xs < p, m / p ** 2 * (2 * p * xs - xs ** 2), m / (1 - p) ** 2 * ((1 - 2 * p) + 2 * p * xs - xs ** 2))
    upper = [(x * chord, (c + t) * chord) for x, c, t in zip(xs, yc, yt)]
    lower = [(x * chord, (c - t) * chord) for x, c, t in zip(xs, yc, yt)]
    return upper[::-1] + lower[1:-1]


def wing(span_stations, chord_fn, pos_fn, angle_fn, thickness=0.10, camber=0.06, n=20):
    """翼面：沿翼展 x 的各站，翼型位於 Y-Z 平面，前緣朝 +Y。
    chord_fn(x)、pos_fn(x)->(y_lead, z)、angle_fn(x)->攻角(弧度，正 = 後緣向上，產生下壓力)。"""
    secs = []
    for x in span_stations:
        c = chord_fn(x)
        yl, z = pos_fn(x)
        a = angle_fn(x)
        ring = []
        for u, v in naca(c, thickness, camber, 0.4, n):
            # 翼型倒過來裝（下壓力）：v 取負號
            uu, vv = u, -v
            # 繞前緣旋轉：後緣 (u=c) 落在 y = -c·cos a、z = +c·sin a
            ry = -uu * math.cos(a) + vv * math.sin(a)
            rz = uu * math.sin(a) + vv * math.cos(a)
            ring.append((x, yl + ry, z + rz))
        secs.append(ring)
    return loft(secs)


def box(cx, cy, cz, sx, sy, sz):
    hx, hy, hz = sx / 2, sy / 2, sz / 2
    v = [(cx + dx * hx, cy + dy * hy, cz + dz * hz) for dz in (-1, 1) for dy in (-1, 1) for dx in (-1, 1)]
    f = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    return v, f


def merge(*parts):
    """合併多個 (verts, faces)。"""
    verts, faces = [], []
    for v, f in parts:
        o = len(verts)
        verts += list(v)
        faces += [tuple(i + o for i in face) for face in f]
    return verts, faces


def mirror_x(part):
    v, f = part
    return [(-x, y, z) for x, y, z in v], [tuple(reversed(face)) for face in f]


def spline_profile(keys, y):
    """跟 interp_profile 一樣，但用 Catmull-Rom（非等距）樣條：經過每個關鍵斷面、而且斜率連續，
    不會在關鍵斷面處出現「平台」造成的波浪。"""
    ys = [k[0] for k in keys]
    if ys[0] > ys[-1]:
        keys = keys[::-1]
        ys = ys[::-1]
    y = min(max(y, ys[0]), ys[-1])
    n = len(keys)
    i = max(0, min(n - 2, int(np.searchsorted(ys, y)) - 1))
    y0, y1 = ys[i], ys[i + 1]
    h = max(y1 - y0, 1e-9)
    t = (y - y0) / h
    out = {}
    for k in keys[0][1]:
        v = [kk[1][k] for kk in keys]

        def slope(j):
            if j == 0:
                return (v[1] - v[0]) / (ys[1] - ys[0])
            if j == n - 1:
                return (v[-1] - v[-2]) / (ys[-1] - ys[-2])
            return (v[j + 1] - v[j - 1]) / (ys[j + 1] - ys[j - 1])

        m0, m1 = slope(i) * h, slope(i + 1) * h
        t2, t3 = t * t, t * t * t
        out[k] = ((2 * t3 - 3 * t2 + 1) * v[i] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * v[i + 1]
                  + (t3 - t2) * m1)
    return out
