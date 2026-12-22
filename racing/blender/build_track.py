"""程序化建出整條賽道並匯出模型 + 賽道資料 JSON。

    blender -b -P racing/blender/build_track.py [-- apex|spielberg]

預設是第一條賽道 apex（網頁與 Unity 共用）；spielberg 只給網頁版用，輸出到 web/assets/track_spielberg.json
與 out/Track_spielberg.blend，不會動到 Unity 的檔案。

產出：
    Assets/Art/Models/Track.fbx      路面、路緣石、緩衝區、護牆、地形、看台、維修區建築、門架、樹木模板
    Assets/Resources/track.json      中心線、牆的位置、起跑格、樹木位置、DRS 區、電視攝影機位置
物件名稱 = 路面種類（Road / Kerb / Apron / Grass / Gravel / Wall / TyreWall / Terrain…），
Unity 端依照名稱掛上碰撞體與「抓地力 / 滾動阻力」設定。
Marker_O / Marker_X / Marker_Y / Marker_Z 四個空物件讓 Unity 算出 Blender→Unity 的座標轉換。
"""
import json
import math
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import geom  # noqa: E402
import buildings  # noqa: E402
import props  # noqa: E402
WHICH = "spielberg" if "spielberg" in sys.argv else "apex"
if WHICH == "spielberg":
    import layout_spielberg as TL  # noqa: E402
else:
    import track_layout as TL  # noqa: E402
from common import OUT_DATA, OUT_MODELS, RACING, export_fbx, material, mesh_object, reset_scene  # noqa: E402

HALF = TL.ROAD_WIDTH / 2
KERB_W = 1.2
APRON_W = 2.5
RNG = np.random.default_rng(42)


def smooth(a, w):
    return TL.smooth_closed(np.asarray(a, float)[:, None], w)[:, 0]


def dilate(mask, before, after):
    n = len(mask)
    out = np.zeros(n, bool)
    idx = np.nonzero(mask)[0]
    for i in idx:
        out[np.arange(i - before, i + after + 1) % n] = True
    return out


class Track:
    def __init__(self):
        c = TL.build_centerline()
        self.c = c
        self.P = c["points"]
        self.n = len(self.P)
        self.left = np.column_stack([c["left"], np.zeros(self.n)])
        self.k = c["curvature"]
        self.tanb = np.tan(c["bank"])
        self.s = c["s"]
        self.L = c["length"]
        n = self.n
        R = 1.0 / np.maximum(np.abs(self.k), 1e-6)
        corner = np.abs(self.k) > 1 / 220
        # 路緣石：彎道兩側（前後延伸）
        self.kerb = dilate(corner, 10, 12)
        # 每側的緩衝區寬度與種類
        self.zone = {}
        self.wall = {}
        for side in (1, -1):  # 1 = 左、-1 = 右
            outside = np.sign(self.k) == -side
            heavy = (np.abs(self.k) > 1 / 160) & outside
            gravel = dilate(heavy, 10, 30)          # 外側、彎道出口方向延伸碎石區
            width = np.where(gravel, 22.0, 11.0)
            # 彎道內側不能超過轉彎半徑，避免網格反折
            inside = np.sign(self.k) == side
            limit = np.where(inside, 0.8 * R - HALF, 999.0)
            limit = -np.convolve(np.concatenate([-limit[-15:], -limit, -limit[:15]]), np.ones(31) / 31, "valid")
            limit = np.minimum.reduce([np.roll(limit, d) for d in range(-15, 16)])
            width = np.minimum(width, np.maximum(limit, KERB_W + APRON_W + 2.5))
            width = smooth(width, 12)
            if TL.terrain_height is not None:
                # 真實路線的彎沒有固定半徑：再用當地的半徑限制一次，內側護牆不能碰到轉彎圓心
                cap = np.where(inside, R - HALF - 2.0, 999.0)
                cap = np.minimum.reduce([np.roll(cap, d) for d in range(-22, 23)])
                width = smooth(np.minimum(width, np.maximum(cap, KERB_W + APRON_W + 2.3)), 10)
            self.zone[side] = gravel
            self.wall[side] = HALF + width
        self.start_index = int(round(250 / TL.STEP))

    # 中心線第 i 點、橫向 d 公尺、額外高度 dz 的位置（含傾斜）
    def pos(self, i, d, dz=0.0):
        i = np.asarray(i) % self.n
        d = np.asarray(d, float)
        return (self.P[i] + self.left[i] * d[..., None]
                + np.array([0, 0, 1.0]) * (dz - d * self.tanb[i])[..., None])

    def ribbon(self, name, cols, mask, mats, uv_fn, flip=False, smooth_shade=True):
        """cols：每一欄為 (d 陣列, dz 陣列)，長度 n；mask[i]：第 i→i+1 段是否要產生面。
        多產生一圈收尾點（i = n）讓 UV 在接縫處連續。"""
        n = self.n
        m = len(cols)
        idx = np.arange(n + 1)
        verts = []
        for i in idx:
            for d, dz in cols:
                verts.append(self.pos(i, d[i % n], dz[i % n]))
        verts = np.array(verts)
        faces, uvs = [], []
        for i in range(n):
            if not mask[i]:
                continue
            for j in range(m - 1):
                a, b = i * m + j, (i + 1) * m + j
                f = [a, b, b + 1, a + 1]
                corners = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
                if flip:
                    f = f[::-1]
                    corners = corners[::-1]
                faces.append(f)
                uvs.append([uv_fn(ii, jj, verts[ii * m + jj]) for ii, jj in corners])
        if not faces:
            return None
        return mesh_object(name, verts, faces, mats=mats, uvs=uvs, smooth=smooth_shade)


def face_up(verts, faces):
    """讓平放的面都朝上（Unity 會剔除背面）。"""
    out = []
    for f in faces:
        a, b, c = (np.asarray(verts[i]) for i in f[:3])
        out.append(tuple(f) if np.cross(b - a, c - a)[2] >= 0 else tuple(reversed(f)))
    return out


def const(v, n):
    return np.full(n, float(v))


def build_surfaces(t):
    n = t.n
    M = {
        "road": material("Road", (0.2, 0.2, 0.2), 0, 0.7, tex="road"),
        "kerb": material("Kerb", (0.8, 0.2, 0.2), 0, 0.5, tex="kerb"),
        "apron": material("Apron", (0.16, 0.16, 0.16), 0, 0.8),
        "grass": material("Grass", (0.1, 0.2, 0.05), 0, 0.9, tex="grass"),
        "gravel": material("Gravel", (0.4, 0.37, 0.33), 0, 0.9, tex="gravel"),
        "line": material("LinePaint", (0.9, 0.9, 0.88), 0, 0.5),
    }
    road_rep = t.L / round(t.L / TL.ROAD_WIDTH)
    kerb_rep = t.L / round(t.L / 2.0)
    zeros = np.zeros(n)
    s_ext = np.append(t.s, t.L)

    # 路面：7 欄（有路拱），U 橫跨路寬，V 沿賽道
    ds = np.linspace(-HALF, HALF, 7)
    crown = 0.06 * (1 - (ds / HALF) ** 2)
    cols = [(const(d, n), const(z, n)) for d, z in zip(ds, crown)]
    t.ribbon("Road", cols, np.ones(n, bool), [M["road"]],
             lambda i, j, v: ((ds[j] + HALF) / TL.ROAD_WIDTH, s_ext[i] / road_rep))

    # 路緣石（兩側），外緣略微墊高
    for side in (1, -1):
        d0, d1, d2 = HALF * side, (HALF + KERB_W * 0.7) * side, (HALF + KERB_W) * side
        cols = [(const(d0, n), zeros), (const(d1, n), const(0.04, n)), (const(d2, n), const(0.05, n))]
        if side < 0:
            cols = cols[::-1]
        uvf = (lambda i, j, v, side=side: ((j if side > 0 else 2 - j) / 2.0, s_ext[i] / kerb_rep))
        t.ribbon(f"Kerb_{'L' if side > 0 else 'R'}", cols, t.kerb, [M["kerb"]], uvf, smooth_shade=False)

    # 沒有路緣石的地方，柏油緩衝帶直接接到路邊
    for side in (1, -1):
        sname = "L" if side > 0 else "R"
        inner = np.where(t.kerb, HALF + KERB_W, HALF) * side
        inner_z = np.where(t.kerb, 0.05, 0.0)
        apron_end = (HALF + KERB_W + APRON_W) * side
        cols = [(inner, inner_z), (const(apron_end, n), zeros)]
        if side < 0:
            cols = cols[::-1]
        planar = lambda i, j, v: (v[0] / 2.0, v[1] / 2.0)  # noqa: E731
        t.ribbon(f"Apron_{sname}", cols, np.ones(n, bool), [M["apron"]], planar, smooth_shade=False)

        # 碎石或草地（碎石略低 5 cm）
        wall = t.wall[side] * side
        for kind, mask, dz in (("Gravel", t.zone[side], -0.05), ("Grass", ~t.zone[side], -0.02)):
            seg_mask = mask | np.roll(mask, -1) if kind == "Gravel" else mask & np.roll(mask, -1)
            cols = [(const(apron_end, n), zeros), (apron_end + (wall - apron_end) * 0.15, const(dz, n)),
                    (wall, const(dz, n))]
            if side < 0:
                cols = cols[::-1]
            tile = 3.0 if kind == "Gravel" else 4.0
            t.ribbon(f"{kind}_{sname}", cols, seg_mask, [M[kind.lower()]],
                     lambda i, j, v, tile=tile: (v[0] / tile, v[1] / tile))

    # 起終點線（貼著路拱）與起跑格
    i0 = t.start_index
    fwd = (t.P[(i0 + 1) % n] - t.P[i0 - 1]) / np.linalg.norm(t.P[(i0 + 1) % n] - t.P[i0 - 1])
    verts, faces = [], []
    for k, d in enumerate(ds):
        c = t.pos(i0, d, crown[k] + 0.012)[()]
        verts += [c - fwd * 0.4, c + fwd * 0.4]
    for k in range(len(ds) - 1):
        a = k * 2
        faces.append((a, a + 1, a + 3, a + 2))
    mesh_object("StartLine", verts, faces, mats=[M["line"]], smooth=False)

    grid = []
    for slot in range(10):
        back = 8 + slot * 8.0
        idx = i0 - int(round(back / TL.STEP))
        side = 1 if slot % 2 == 0 else -1
        d = 3.0 * side
        center = t.pos(idx, d, 0.06 * (1 - (d / HALF) ** 2) + 0.012)[()]
        f = t.P[(idx + 1) % n] - t.P[(idx - 1) % n]
        f /= np.linalg.norm(f)
        l = t.left[idx % n]
        heading = math.degrees(math.atan2(f[1], f[0]))
        grid.append([*map(float, center), heading])
        # 白色 ㄇ 形格線
        w, ln = 2.2, 0.15
        bars = [
            (center + f * 0.5 - l * w / 2, center + f * 0.5 + l * w / 2, 0.15),
        ]
        verts, faces = [], []
        for a, b, th in bars:
            o = len(verts)
            verts += [a, b, b + f * th, a + f * th]
            faces.append((o, o + 1, o + 2, o + 3))
        for sgn in (-1, 1):
            a = center + l * sgn * w / 2 + f * 0.5
            o = len(verts)
            verts += [a, a - l * sgn * ln, a - l * sgn * ln - f * 1.4, a - f * 1.4]
            faces.append((o, o + 1, o + 2, o + 3) if sgn > 0 else (o + 3, o + 2, o + 1, o))
        mesh_object(f"GridBox_{slot}", verts, face_up(verts, faces), mats=[M["line"]], smooth=False)
    return grid


def build_walls(t):
    n = t.n
    M = {
        "concrete": material("Concrete", (0.6, 0.6, 0.58), 0, 0.85, tex="concrete"),
        "tyre": material("TyreWall", (0.7, 0.1, 0.1), 0, 0.7, tex="tyrewall"),
        "fence": material("Fence", (0.5, 0.5, 0.5), 0.8, 0.4, alpha=0.5),
        "post": material("Metal", (0.5, 0.5, 0.52), 1.0, 0.4),
    }
    s_ext = np.append(t.s, t.L)
    for side in (1, -1):
        sname = "L" if side > 0 else "R"
        d = t.wall[side] * side
        th = 0.6 * side
        # 混凝土牆：正面、頂面、背面
        cols = [(d, const(-1.2, n)), (d, const(1.05, n)), (d + th, const(1.05, n)), (d + th, const(-1.2, n))]
        uv = lambda i, j, v: (s_ext[i] / 4.0, [0, 0.56, 0.7, 1.26][j])  # noqa: E731
        t.ribbon(f"Wall_{sname}", cols, np.ones(n, bool), [M["concrete"]], uv, flip=(side < 0), smooth_shade=False)
        # 鐵絲網
        cols = [(d + th * 0.5, const(1.05, n)), (d + th * 0.5, const(4.0, n))]
        t.ribbon(f"Fence_{sname}", cols, np.ones(n, bool), [M["fence"]],
                 lambda i, j, v: (s_ext[i] / 3.0, j * 1.0), flip=(side < 0), smooth_shade=False)
        # 輪胎牆（碎石區後方）
        gz = t.zone[side]
        cols = [(d - 1.0 * side, const(-0.1, n)), (d - 1.0 * side, const(1.0, n)), (d, const(1.0, n))]
        t.ribbon(f"TyreWall_{sname}", cols, gz & np.roll(gz, -1), [M["tyre"]],
                 lambda i, j, v: (s_ext[i] / 2.0, [0, 1, 1.3][j]), flip=(side < 0), smooth_shade=False)
    # 鐵絲網柱子：每 6 m 一根（合併成一個物件）
    parts = []
    for side in (1, -1):
        d = (t.wall[side] + 0.3) * side
        for i in range(0, n, 3):
            p = t.pos(i, d[i], 1.0)[()]
            parts.append(geom.box(p[0], p[1], p[2] + 1.5, 0.08, 0.08, 3.0))
    mesh_object("FencePosts", *geom.merge(*parts), mats=[M["post"]], smooth=False)


def build_terrain(t):
    """地形高度場：賽道附近貼齊賽道高度（略低），遠處漸變成起伏的丘陵。"""
    P = t.P
    margin = 450.0
    mn = P[:, :2].min(0) - margin
    mx = P[:, :2].max(0) + margin
    cell = 10.0
    nx = int((mx[0] - mn[0]) / cell) + 1
    ny = int((mx[1] - mn[1]) / cell) + 1
    xs = mn[0] + np.arange(nx) * cell
    ys = mn[1] + np.arange(ny) * cell
    X, Y = np.meshgrid(xs, ys)
    G = np.column_stack([X.ravel(), Y.ravel()])
    dist = np.full(len(G), 1e9)
    near_z = np.zeros(len(G))
    soft_z = np.zeros(len(G))
    wall_d = np.zeros(len(G))
    near_bank = np.zeros(len(G))
    wmax = np.maximum(t.wall[1], t.wall[-1])
    for a in range(0, len(G), 4000):
        d = np.linalg.norm(G[a:a + 4000, None, :] - P[None, :, :2], axis=2)
        j = np.argmin(d, 1)
        r = np.arange(len(j))
        dist[a:a + 4000] = d[r, j]
        near_z[a:a + 4000] = P[j, 2]
        wall_d[a:a + 4000] = wmax[j]
        # 彎道傾斜時，內側的地面跟著降低（否則山坡會從內側草地冒出來）
        off = ((G[a:a + 4000] - P[j, :2]) * t.left[j, :2]).sum(1)
        near_bank[a:a + 4000] = -np.clip(off, -30, 30) * t.tanb[j]
        # 柔性加權：避免兩段不同高度的賽道之間出現斷崖
        w = np.exp(-(d - d[r, j][:, None]) / 120.0)
        soft_z[a:a + 4000] = (w * P[None, :, 2]).sum(1) / w.sum(1)
    # 遠處的丘陵（低頻雜訊）
    hills = np.zeros(len(G))
    for f, amp in ((1 / 900, 22), (1 / 400, 8), (1 / 150, 2)):
        ph = RNG.random(4) * 10
        hills += amp * np.sin(G[:, 0] * f * 2 * math.pi + ph[0]) * np.cos(G[:, 1] * f * 2 * math.pi + ph[1])
    # 地平線上的幾座大山丘（固定位置，不用亂數，避免影響樹木位置）
    pmn, pmx = P[:, :2].min(0), P[:, :2].max(0)
    for hx, hy, h, r in ((pmn[0] - 260, pmn[1] - 200, 70, 190), (pmx[0] + 250, pmn[1] + 100, 55, 170),
                         (pmx[0] + 150, pmx[1] + 260, 85, 210), (pmn[0] - 200, pmx[1] + 180, 60, 180),
                         ((pmn[0] + pmx[0]) / 2, pmx[1] + 380, 95, 230)):
        d2 = (G[:, 0] - hx) ** 2 + (G[:, 1] - hy) ** 2
        hills += h * np.exp(-d2 / (2 * r * r))
    hills_w = np.clip((dist - 120) / 250, 0, 1)
    far = soft_z - 0.7 + hills * hills_w
    near = near_z - 0.7
    if TL.terrain_height is not None:
        far = TL.terrain_height(G[:, 0], G[:, 1]) - 0.7
        near = near + near_bank
    blend = np.clip((dist - wall_d - 4) / 60, 0, 1)
    blend = blend * blend * (3 - 2 * blend)
    H = near * (1 - blend) + far * blend
    if TL.terrain_height is not None:
        for c, along, half_l, half_w, z in pads(t):  # 看台與維修區底下整成平地，四周 40 m 內接回山坡
            u = np.abs((G - c[:2]) @ along) - half_l
            v = np.abs((G - c[:2]) @ np.array([-along[1], along[0]])) - half_w
            w = np.clip(1 - np.hypot(np.maximum(u, 0), np.maximum(v, 0)) / 40, 0, 1)
            w = w * w * (3 - 2 * w) * np.clip((dist - wall_d - 1) / 6, 0, 1)
            H = H + (z - 0.7 - H) * w
    H = H.reshape(ny, nx)
    if TL.terrain_height is not None:
        mountains(mn, mx, H, xs, ys, nx, ny)
    verts = np.column_stack([G, H.ravel()])
    faces, uvs = [], []
    for j in range(ny - 1):
        for i in range(nx - 1):
            a = j * nx + i
            f = (a, a + 1, a + nx + 1, a + nx)
            faces.append(f)
            uvs.append([(verts[k][0] / 6.0, verts[k][1] / 6.0) for k in f])
    m = material("Terrain", (0.12, 0.2, 0.06), 0, 0.95, tex="grass")
    mesh_object("Terrain", verts, faces, mats=[m], uvs=uvs, smooth=True)
    return dist.reshape(ny, nx), H, xs, ys


def stand_place(t, offset, side):
    """看台的位置：（前緣中心, 沿賽道方向, 面向賽道的方向）"""
    n = t.n
    idx = (t.start_index + int(offset / TL.STEP)) % n
    fk = t.P[(idx + 1) % n] - t.P[idx - 1]
    wall = t.wall[side][idx]
    if TL.terrain_height is not None:  # 山坡上：看台保持水平，並退到整段護牆之外
        fk[2] = 0.0
        half = int(buildings.LEN / 2 / TL.STEP) + 2
        wall = t.wall[side][np.arange(idx - half, idx + half + 1) % n].max()
    fk /= np.linalg.norm(fk)
    return t.pos(idx, (wall + 6.0) * side, 0.0)[()], -fk * side, -t.left[idx] * side


def pads(t):
    """看台與維修區的地基：（中心, 沿賽道的單位向量, 半長, 半寬, 高度）"""
    out = []
    for offset, side in TL.GRANDSTANDS:
        base, along, toward = stand_place(t, offset, side)
        a = along[:2] / np.linalg.norm(along[:2])
        out.append((base - toward * 8, a, buildings.LEN / 2 + 4, 14, base[2]))
    i0 = t.start_index
    f = t.P[(i0 + 1) % t.n] - t.P[i0 - 1]
    a = f[:2] / np.linalg.norm(f[:2])
    idx = (i0 + int(-20 / TL.STEP)) % t.n
    base = t.pos(idx, -(t.wall[-1][idx] + 5.0), 0.0)[()]
    out.append((base - t.left[idx] * 14, a, 75, 24, base[2]))
    return out


def mountains(mn, mx, H, xs, ys, nx, ny):
    """地形範圍外的遠山：60 m 一格的外圈，只當背景（不參與碰撞，網頁端看到 Mountains 這個名稱會跳過）。"""
    cell, reach = 60.0, 2700.0
    gx = np.arange(mn[0] - reach, mx[0] + reach + cell, cell)
    gy = np.arange(mn[1] - reach, mx[1] + reach + cell, cell)
    X, Y = np.meshgrid(gx, gy)
    # 離內圈邊緣的距離；邊緣內 90 m 沉到內圈地形底下，接縫就看不到
    out = np.maximum.reduce([xs[0] - X, X - xs[-1], ys[0] - Y, Y - ys[-1]])
    ci = np.clip(np.round((X - xs[0]) / 10).astype(int), 0, nx - 1)
    cj = np.clip(np.round((Y - ys[0]) / 10).astype(int), 0, ny - 1)
    Z = H[cj, ci] - np.where(out < 0, 12.0, 0.0)
    ramp = np.clip(out / 1500, 0, 1)
    ramp = ramp * ramp * (3 - 2 * ramp)
    rng = np.random.default_rng(11)
    ridge = np.zeros_like(X)
    for wave, amp in ((2600, 1.0), (1300, 0.5), (620, 0.22), (300, 0.09)):
        a, p1, p2 = rng.random(3) * 2 * math.pi
        u = (X * math.cos(a) + Y * math.sin(a)) / wave * 2 * math.pi
        v = (-X * math.sin(a) + Y * math.cos(a)) / wave * 2 * math.pi
        ridge += amp * (1 - np.abs(np.sin(u + p1 + 0.6 * np.sin(v * 0.7)) * np.cos(v * 0.8 + p2)))
    Z += ramp * (60 + 300 * np.clip(ridge / 1.81, 0, 1) ** 1.4)
    m, k = X.shape[1], X.shape[0]
    keep = out > -90
    idx = np.arange(m * k).reshape(k, m)
    faces = []
    for j in range(k - 1):
        for i in range(m - 1):
            if keep[j:j + 2, i:i + 2].any():
                faces.append((idx[j, i], idx[j, i + 1], idx[j + 1, i + 1], idx[j + 1, i]))
    used = np.unique(np.array(faces))
    remap = np.full(m * k, -1)
    remap[used] = np.arange(len(used))
    verts = np.column_stack([X.ravel(), Y.ravel(), Z.ravel()])
    faces = [tuple(remap[list(f)]) for f in faces]
    uvs = [[(verts[used[q]][0] / 6.0, verts[used[q]][1] / 6.0) for q in f] for f in faces]
    mesh_object("Mountains", verts[used], faces, mats=[material("Terrain")], uvs=uvs, smooth=True)


def build_buildings(t):
    n = t.n
    M = {
        "concrete": material("Concrete", (0.6, 0.6, 0.58), 0, 0.85, tex="concrete"),
        "roof": material("Roof", (0.85, 0.86, 0.88), 0.6, 0.35),
        "glass": material("Glass", (0.03, 0.05, 0.07), 0.9, 0.05),
        "white": material("BuildingWhite", (0.8, 0.8, 0.8), 0, 0.5),
        "gantry": material("Gantry", (0.15, 0.15, 0.17), 0.8, 0.35),
    }
    i0 = t.start_index
    f = t.P[(i0 + 1) % n] - t.P[i0 - 1]
    f /= np.linalg.norm(f)
    l = t.left[i0]
    up = np.array([0, 0, 1.0])

    def oriented_box(center, sx, sy, sz):
        """以賽道方向為準的方盒：sx = 沿賽道、sy = 橫向、sz = 高。"""
        v, fc = geom.box(0, 0, 0, sx, sy, sz)
        out = [center + f * x + l * y + up * z for x, y, z in v]
        return out, fc

    m = props.mats()
    prng = np.random.default_rng(7)  # 設施用自己的亂數，不影響樹木位置
    # 主看台（賽道外側 = 左側），三座：前緣在護牆外 6 m，面向賽道
    people = []
    for k, (offset, side) in enumerate(TL.GRANDSTANDS):
        people += buildings.grandstand(m, f"Grandstand_{k}", *stand_place(t, offset, side), prng)

    # 維修區（賽道內側 = 右側）：12 間車庫，門口朝賽道
    idx = (i0 + int(-20 / TL.STEP)) % n
    base = t.pos(idx, -(t.wall[-1][idx] + 5.0), 0.0)[()]
    people += buildings.pit_complex(m, base, f, l, prng)

    # 計時塔：起跑線後方 10 m、兩座看台之間
    idx = (i0 + int(10 / TL.STEP)) % n
    props.timing_tower(m, t.pos(idx, t.wall[1][idx] + 5.0, 0.0)[()], -f, -l)

    # 拱門：起跑線後 300 m
    idx = (i0 + int(300 / TL.STEP)) % n
    fa = t.P[(idx + 1) % n] - t.P[idx - 1]
    fa /= np.linalg.norm(fa)
    props.arch(m, t.pos(idx, t.wall[1][idx] + 1.5, 0.0)[()], t.pos(idx, -(t.wall[-1][idx] + 1.5), 0.0)[()], fa)

    # 起跑門架 + 燈號位置
    gpos = t.pos(i0, 0.0, 0.0)[()] + f * 1.0
    parts = []
    for side in (1, -1):
        parts.append(oriented_box(gpos + l * side * (HALF + 1.6) + up * 3.5, 0.5, 0.5, 7.0))
    parts.append(oriented_box(gpos + up * 6.4, 0.6, TL.ROAD_WIDTH + 3.8, 1.2))
    v, fc = geom.merge(*parts)
    mesh_object("Gantry", v, fc, mats=[M["gantry"]], smooth=False)
    return list(map(float, gpos + up * 6.4 - f * 0.35)), list(map(float, -f)), people


def build_tree_template():
    bark = material("Bark", (0.18, 0.12, 0.07), 0, 0.9)
    leaf = material("Foliage", (0.06, 0.16, 0.05), 0, 0.85)
    parts = [geom.tube([(0, 0, -0.5), (0, 0, 4.0)], 0.25, 8)]
    cone_parts = []
    for k, (z, r, h) in enumerate(((2.5, 3.2, 5.0), (5.0, 2.5, 4.5), (7.5, 1.7, 3.8))):
        ring = [(r * math.cos(a), r * math.sin(a), z) for a in np.linspace(0, 2 * math.pi, 11)[:-1]]
        v = ring + [(0, 0, z + h), (0, 0, z)]
        fc = [(i, (i + 1) % 10, 10) for i in range(10)] + [((i + 1) % 10, i, 11) for i in range(10)]
        cone_parts.append((v, fc))
    tv, tf = geom.merge(*parts)
    cv, cf = geom.merge(*cone_parts)
    v, f = geom.merge((tv, tf), (cv, cf))
    mi = [0] * len(tf) + [1] * len(cf)
    obj = mesh_object("TreeTemplate", v, f, mats=[bark, leaf], face_mats=mi, smooth=True)
    import bmesh

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    return obj


def scatter_trees(t, dist, H, xs, ys, count=900):
    trees = []
    ny, nx = dist.shape
    tries = 0
    while len(trees) < count and tries < count * 40:
        tries += 1
        i = RNG.integers(1, nx - 1)
        j = RNG.integers(1, ny - 1)
        if dist[j, i] < TL.TREE_MIN_DIST + RNG.random() * 40:
            continue
        x = xs[i] + RNG.uniform(-5, 5)
        y = ys[j] + RNG.uniform(-5, 5)
        z = H[j, i] - 0.3
        trees.append([float(x), float(y), float(z), float(RNG.uniform(0.7, 1.5)), float(RNG.uniform(0, 360))])
    return trees


def markers():
    for name, loc in (("Marker_O", (0, 0, 0)), ("Marker_X", (100, 0, 0)), ("Marker_Y", (0, 100, 0)),
                      ("Marker_Z", (0, 0, 100))):
        e = bpy.data.objects.new(name, None)
        e.location = loc
        bpy.context.scene.collection.objects.link(e)


def track_data(t, grid, lights, lights_fwd, trees, people):
    n = t.n
    names = t.c["names"]

    def idx_of(sv):
        return int(round(sv / TL.STEP)) % n

    i0 = t.start_index
    sec = TL.sections(names)
    sectors = [i0] + [idx_of(v) for v in sec["sectors"]]
    drs = [[idx_of(a), idx_of(b)] for a, b in sec["drs"]]
    tv = []
    for i in range(0, n, 150):
        side = 1 if t.k[i] <= 0 else -1  # 攝影機放在彎道外側
        d = (t.wall[side][i] + 10) * side
        p = t.pos(i, d, 7.0)[()]
        tv.append(list(map(float, p)))
    # Unity 的 JsonUtility 不支援巢狀陣列，所以全部攤平成一維陣列
    flat = lambda rows: [float(v) for r in rows for v in r]  # noqa: E731
    corner_names = [k for k in names if k.startswith("T")]
    extra = {k: v for k, v in (("line", TL.RACING_LINE), ("treeCover", TL.TREE_COVER)) if v}
    return {
        **extra,
        "name": TL.NAME,
        "length": float(t.L),
        "step": TL.STEP,
        "roadHalfWidth": HALF,
        "points": flat(t.P),
        "left": flat(t.left[:, :2]),
        "bank": [float(math.atan(b)) for b in t.tanb],
        "wallLeft": [float(w) for w in t.wall[1]],
        "wallRight": [float(w) for w in t.wall[-1]],
        # 實際擋住車子的位置（碎石區後方有輪胎牆，比混凝土牆近 1 m）
        "barrierLeft": [float(w - (1.0 if z else 0.0)) for w, z in zip(t.wall[1], t.zone[1])],
        "barrierRight": [float(w - (1.0 if z else 0.0)) for w, z in zip(t.wall[-1], t.zone[-1])],
        "kerb": [bool(k) for k in t.kerb],
        "startIndex": i0,
        "sectors": sectors,
        "drsZones": [i for z in drs for i in z],
        "grid": flat(grid),
        "startLights": lights,
        "startLightsForward": lights_fwd,
        "tvCameras": flat(tv),
        "trees": flat(trees),
        # 觀眾與工作人員：每 6 個數字一人（見 buildings.py），取到公釐就夠
        "people": [round(v, 3) for v in flat(people)],
        "cornerNames": corner_names,
        "cornerIndices": [idx_of(sum(names[k]) / 2) for k in corner_names],
    }


def build():
    reset_scene()
    t = Track()
    grid = build_surfaces(t)
    build_walls(t)
    dist, H, xs, ys = build_terrain(t)
    lights, lights_fwd, people = build_buildings(t)
    props.build_templates()
    tree = build_tree_template()
    tree.location = (0, 0, -50)
    trees = scatter_trees(t, dist, H, xs, ys)
    markers()
    data = track_data(t, grid, lights, lights_fwd, trees, people)
    print(f"[track] length={t.L:.0f} m, objects={len(bpy.context.scene.objects)}, trees={len(trees)}, people={len(people)}")
    return data


def keep_numbers(data, path):
    """不同版本的 numpy 會差在 1e-11 公尺；賽道沒變就沿用舊數值，物理測試的結果才能逐位元重現。"""
    if not os.path.exists(path):
        return
    with open(path) as fp:
        old = json.load(fp)
    for k, v in data.items():
        o = old.get(k)
        if k == "people" or np.shape(o) != np.shape(v) or np.asarray(v).dtype.kind not in "fi":
            continue
        if np.abs(np.asarray(o, float) - np.asarray(v, float)).max(initial=0) < 1e-6:
            data[k] = o


if __name__ == "__main__":
    data = build()
    unity = WHICH == "apex"
    path = os.path.join(OUT_DATA, "track.json") if unity else os.path.join(RACING, "web", "assets", f"track_{WHICH}.json")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    keep_numbers(data, path)
    if not unity:  # 只給網頁用：取到 0.1 公釐，檔案小一半
        data = {k: [round(x, 5 if k in ("left", "bank", "startLightsForward") else 4) for x in v]
                if isinstance(v, list) and v and isinstance(v[0], float) else v for k, v in data.items()}
    with open(path, "w") as fp:
        json.dump(data, fp, separators=(",", ":"))
    if unity:
        export_fbx(os.path.join(OUT_MODELS, "Track.fbx"))
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
    os.makedirs(out, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, "Track.blend" if unity else f"Track_{WHICH}.blend"))
