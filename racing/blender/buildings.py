"""大型建築：主看台（14 排、鋼桁架屋頂、走道與扶手）與維修大樓（12 間車庫、觀景台、控制塔、維修牆指揮台）。

人不在這裡建模，只輸出位置：每人 [x, y, z, 面向角度（Blender XY 平面的弧度）, 種類, 有沒有曬到太陽 0/1]。
種類對應 tools/real/bake_people.py 的順序（0–13 坐著、14–19 站著、20–21 賽道人員、22–23 維修人員、24 空椅）。
"""
import math

import numpy as np

import geom
from props import Builder, _placer

SUN = (math.cos(math.radians(36)) * math.sin(math.radians(62)), -math.cos(math.radians(36)) * math.cos(math.radians(62)),
       math.sin(math.radians(36)))  # 和 web/js/real/sun.js 同一顆太陽（轉成 Blender 座標）
ROWS, DEPTH, RISE, BASE, LEN, SEAT_W = 14, 0.82, 0.41, 1.8, 74.0, 0.54
AISLES = (-LEN / 2 + 1.0, -LEN / 4, 0.0, LEN / 4, LEN / 2 - 1.0)


def _tube(b, pts, r, mi, sides=8):
    b.add(geom.tube(pts, r, sides), mi)


def _sunlit(b, people):
    """從頭部往太陽方向射線：被屋頂或牆擋住的人在陰影裡。"""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    tree = BVHTree.FromPolygons(b.v, b.f)
    for p in people:
        o = Vector((p[0], p[1], p[2] + 1.0)) + Vector(SUN) * 0.3
        p.append(0.0 if tree.ray_cast(o, Vector(SUN))[0] is not None else 1.0)
    return people


def grandstand(m, name, origin, along, toward, rng):
    """前緣在 y = 0，往後（y 負）逐排升高。回傳觀眾。"""
    b = Builder([m["concrete"], m["kerb_y"], m["gantry"], m["roof"], m["white"], m["ad"], m["metal"]])
    L, back, top = LEN, -ROWS * DEPTH - 1.6, BASE + ROWS * RISE
    # 階梯：預鑄混凝土踏面，底下懸空看得到斜樑
    for k in range(ROWS):
        z, y0 = BASE + k * RISE, -1.6 - k * DEPTH
        b.box(0, y0 - DEPTH / 2, z - 0.09, L, DEPTH, 0.18, 0)
        b.box(0, y0 - 0.05, z - RISE / 2 - 0.05, L, 0.10, RISE + 0.1, 0)
        for ax in AISLES:  # 走道：半階＋黃色止滑條
            b.box(ax, y0 - DEPTH * 0.75, z + RISE / 4, 1.1, DEPTH / 2, RISE / 2, 0)
            b.box(ax, y0 - 0.03, z + 0.006, 1.1, 0.06, 0.012, 1)
            b.box(ax, y0 - DEPTH / 2 - 0.03, z + RISE / 2 + 0.006, 1.1, 0.06, 0.012, 1)
    b.box(0, -0.8, BASE - 0.09, L, 1.6, 0.18, 0)                                        # 前方通道
    b.box(0, -0.10, (BASE + 0.25) / 2 - 1.5, L, 0.2, BASE + 3.25, 0)                      # 前牆（往下延伸到地形裡）
    b.face_y(-L / 2, L / 2, 0.012, BASE - 0.85, BASE + 0.15, 5, u_max=L / 6)              # 廣告橫幅（每 6 m 一則）
    rail = lambda pts, r=0.022: _tube(b, pts, r, 6, 6)  # noqa: E731
    for h in (0.65, 1.0):
        rail([(-L / 2, -0.10, BASE + h + 0.2), (L / 2, -0.10, BASE + h + 0.2)])
    for x in np.arange(-L / 2, L / 2 + 0.1, 2.0):
        rail([(x, -0.10, BASE + 0.2), (x, -0.10, BASE + 1.2)])
    zs = lambda y: BASE + (-1.6 - y) / DEPTH * RISE  # noqa: E731
    for ax in AISLES:  # 走道中央扶手
        for k in range(1, ROWS, 2):
            y = -1.6 - k * DEPTH - 0.2
            rail([(ax, y, zs(y) + 0.1), (ax, y, zs(y) + 0.95), (ax, y - DEPTH, zs(y - DEPTH) + 0.95), (ax, y - DEPTH, zs(y - DEPTH) + 0.1)])
    for sx in (-1, 1):  # 兩側：斜牆與扶手
        x = sx * (L / 2 + 0.08)
        b.add(geom.loft([[(x + dx, -1.6, zs(-1.6) - 0.3), (x + dx, -1.6, zs(-1.6) + 0.35), (x + dx, back, top + 0.35), (x + dx, back, top - 0.5)]
                         for dx in (-0.06, 0.06)]), 4)
        for h in (0.75, 1.15):
            rail([(x, -1.6, zs(-1.6) + h), (x, back, top + h)])
        for y in np.linspace(-1.6, back, 8):
            rail([(x, y, zs(y) + 0.3), (x, y, zs(y) + 1.15)])
    # 屋頂：鋼桁架每 9 m 一榀，浪板屋面，底下看得到檁條
    rz, front = top + 4.4, 1.2
    lo = lambda y: rz + (y - back) / (front - back) * 1.7  # noqa: E731
    hi = lambda y: lo(y) + 0.35 + 1.15 * (1 - (y - back) / (front - back))  # noqa: E731
    xs = np.linspace(-L / 2 + 1, L / 2 - 1, 9)
    for x in xs:
        _tube(b, [(x, back - 0.35, -3.0), (x, back - 0.35, hi(back))], 0.17, 2, 10)
        _tube(b, [(x, back - 0.35, 1.0), (x, -2.2, BASE - 0.35)], 0.13, 2)                 # 斜樑下的支撐
        _tube(b, [(x, -1.7, BASE - 0.3), (x, back, top - 0.45)], 0.12, 2)
        _tube(b, [(x, -6.0, -3.0), (x, -6.0, zs(-6.0) - 0.3)], 0.12, 2)
        _tube(b, [(x, back - 0.35, lo(back)), (x, front, lo(front))], 0.075, 2)
        _tube(b, [(x, back - 0.35, hi(back)), (x, front, hi(front))], 0.075, 2)
        ys = np.linspace(back, front, 9)
        for i in range(8):  # 桁架腹桿
            a, c = ((lo, hi) if i % 2 == 0 else (hi, lo))
            _tube(b, [(x, ys[i], a(ys[i])), (x, ys[i + 1], c(ys[i + 1]))], 0.04, 2, 6)
        _tube(b, [(x, back - 0.35, top + 1.4), (x, back + 3.6, lo(back + 3.6))], 0.06, 2, 6)
    for y in np.linspace(back, front, 10):  # 檁條
        b.box(0, y, hi(y) + 0.06, L + 1.0, 0.08, 0.14, 2)
    b.add(geom.loft([[(x, back - 0.9, hi(back) + 0.10), (x, front + 0.5, hi(front) + 0.13), (x, front + 0.5, hi(front) + 0.18),
                      (x, back - 0.9, hi(back) + 0.15)] for x in (-L / 2 - 0.8, L / 2 + 0.8)]), 3)
    b.box(0, front + 0.52, hi(front) - 0.02, L + 1.6, 0.05, 0.50, 4)                     # 封簷板
    for x in (xs[:-1] + xs[1:]) / 2:  # 喇叭與投光燈
        b.box(x, front - 0.3, lo(front) - 0.15, 0.45, 0.40, 0.42, 2)
    # 後牆：下半浪板、上半留空透光
    b.box(0, back - 0.10, (top + 1.1) / 2 - 1.0, L, 0.08, top + 3.1, 3)
    rail([(-L / 2, back - 0.1, top + 1.35), (L / 2, back - 0.1, top + 1.35)], 0.03)
    place = _placer(origin, along, toward)
    b.transform(place)
    b.build(name)

    yaw = math.atan2(toward[1], toward[0])
    people = []
    fill = 0.90 + 0.05 * rng.random()
    for k in range(ROWS):
        for x in np.arange(-L / 2 + 0.4, L / 2 - 0.3, SEAT_W):
            if min(abs(x - a) for a in AISLES) < 0.8:
                continue
            busy = rng.random() < fill - 0.25 * (abs(x) > L * 0.44)
            p = place((x, -1.6 - k * DEPTH - 0.50, BASE + k * RISE))
            kind = int(rng.integers(0, 14)) if busy else 24
            if busy and rng.random() < 0.05:
                kind = int(rng.integers(14, 20))
            people.append([float(p[0]), float(p[1]), float(p[2]), float(yaw + (rng.uniform(-0.35, 0.35) if busy else 0)), float(kind)])
    return _sunlit(b, people)


def pit_complex(m, origin, along, toward, rng):
    """門口朝賽道（y 正）。回傳維修人員與觀景台上的來賓。"""
    b = Builder([m["white"], m["garage"], m["floor"], m["glass"], m["roof"], m["concrete"], m["gantry"], m["metal"], m["black"], m["ad"], m["orange"],
                 m["tyre"], m["screen"], m["gwall"], m["tecpro"]])
    WHITE, LIGHT, FLOOR, GLASS, ROOF, CONC, STEEL, METAL, BLACK, AD, ORANGE, TYRE, SCREEN, GWALL, BLUE = range(15)
    L, n_gar, depth, door = 220.0, 12, 8.0, 3.7
    pitch = L / n_gar
    people = []

    def who(x, y, z, face, kind):
        people.append([x, y, z, face, float(kind)])

    b.box(0, 1.2, -0.05, L + 6, 6.5, 0.12, CONC)                                         # 門前水泥地
    for g in range(n_gar + 1):
        x = -L / 2 + g * pitch
        b.box(x, -depth / 2, 2.4, 0.9, depth, 4.8, WHITE)
        b.box(x, 0.10, 2.4, 0.55, 0.25, 4.8, STEEL)
    for g in range(n_gar):
        x0, x1 = -L / 2 + g * pitch + 0.45, -L / 2 + (g + 1) * pitch - 0.45
        xm, w = (x0 + x1) / 2, x1 - x0
        band = (ORANGE, BLUE, BLACK, METAL)[g % 4]                                         # 每隊自己的牆面色帶
        b.box(xm, -depth - 0.05, 2.4, w, 0.1, 4.8, GWALL)                                  # 後隔板
        b.box(xm, -depth + 0.02, 0.6, w, 0.05, 1.2, band)
        b.box(xm, -depth + 0.02, 3.2, w, 0.05, 0.35, band)
        for sx in (-1, 1):  # 兩側隔間牆：上白下色，門柱內側收邊
            b.box(xm + sx * (w / 2 - 0.02), -depth / 2 - 0.3, 2.4, 0.05, depth - 0.8, 4.8, GWALL)
            b.box(xm + sx * (w / 2 - 0.05), -depth / 2 - 0.3, 0.6, 0.05, depth - 0.8, 1.2, band)
        b.box(xm + 0.18 * w, -depth + 0.10, 1.15, 1.3, 0.10, 2.3, METAL)                    # 後門
        b.box(xm, -depth / 2, -0.04, w, depth, 0.12, FLOOR)
        b.box(xm, -depth / 2, door + 0.65, w, depth, 0.1, BLACK)                           # 天花板與燈條
        for y in (-1.6, -4.0, -6.4):
            for sx in (-0.27, 0.27):
                b.box(xm + sx * w, y, door + 0.56, w * 0.36, 0.14, 0.05, LIGHT)
        b.box(xm, -0.20, door + 0.55, w, 0.35, 1.1, WHITE)                                 # 門楣與捲門盒
        b.box(xm, -0.42, door - 0.12, w, 0.10, 0.35, METAL)
        b.face_y(x0 + 1.2, x1 - 1.2, 0.0, door + 0.14, door + 0.94, AD, u_max=(w - 2.4) / 6)  # 車隊看板
        for sx in (-1, 1):  # 工具櫃、螢幕牆、輪胎架
            for j in range(4):
                b.box(xm + sx * (w / 2 - 0.42), -1.5 - j * 1.25, 0.52, 0.65, 1.12, 0.92, BLACK if (j + g) % 3 else ORANGE)
                b.box(xm + sx * (w / 2 - 0.42), -1.5 - j * 1.25, 1.0, 0.68, 1.15, 0.05, METAL)
            b.box(xm + sx * (w / 2 - 0.12), -3.4, 2.1, 0.06, 4.6, 1.0, BLACK)
        for j in range(5):
            sx = xm - 3.0 + j * 1.5
            b.box(sx, -depth + 0.12, 2.0, 1.25, 0.08, 0.72, BLACK)
            if j in (1, 3):
                b.face_y(sx - 0.58, sx + 0.58, -depth + 0.165, 1.68, 2.32, SCREEN)
        for sx in (-0.30, 0.32):  # 疊好的備胎
            for j in range(3):
                ring = [(0.36 * math.cos(a), 0.36 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 18, endpoint=False)]
                zb = 0.02 + j * 0.31
                b.add(geom.loft([[(xm + sx * w + px * k, -0.9 + py * k, zb + z) for px, py in ring] for z, k in ((0.0, 0.9), (0.04, 1.0), (0.26, 1.0), (0.30, 0.9))]), TYRE)
        for _ in range(int(rng.integers(3, 7))):
            who(xm + rng.uniform(-0.42, 0.42) * w, rng.uniform(-3.5, 1.9), 0.02, rng.uniform(-math.pi, math.pi), 22 + int(rng.random() < 0.3))
    # 二樓：玻璃退縮，前面是有欄杆的觀景台
    z2 = 5.0
    b.box(0, -6.5, z2 - 0.05, L + 1.5, 16.0, 0.35, WHITE)
    b.box(0, 1.55, z2 + 0.02, L + 1.5, 0.12, 0.65, WHITE)
    b.box(0, -8.6, z2 + 1.75, L - 1, 10.0, 3.2, GLASS)
    for x in np.arange(-L / 2 + 0.5, L / 2, 2.4):
        b.box(x, -3.55, z2 + 1.75, 0.07, 0.10, 3.2, STEEL)
    b.box(0, -3.55, z2 + 2.6, L - 1, 0.10, 0.07, STEEL)
    for h in (0.45, 0.8, 1.12):
        _tube(b, [(-L / 2 - 0.6, 1.45, z2 + 0.13 + h), (L / 2 + 0.6, 1.45, z2 + 0.13 + h)], 0.022, METAL, 6)
    for x in np.arange(-L / 2 - 0.6, L / 2 + 0.7, 2.2):
        _tube(b, [(x, 1.45, z2 + 0.1), (x, 1.45, z2 + 1.25)], 0.025, METAL, 6)
    for x in np.arange(-L / 2 + 1, L / 2 - 1, 0.75):
        if rng.random() < 0.55 + 0.3 * math.sin(x * 0.11):
            who(x + rng.uniform(-0.2, 0.2), 1.1 - rng.random() ** 2 * 2.5, z2 + 0.13, math.pi / 2 + rng.uniform(-0.5, 0.5), 14 + int(rng.integers(0, 6)))
    # 屋頂：薄板外挑，細柱與斜撐
    z3 = z2 + 3.75
    b.add(geom.loft([[(x, -15.0, z3 + 0.1), (x, 3.0, z3 + 0.75), (x, 3.0, z3 + 0.95), (x, -15.0, z3 + 0.35)] for x in (-L / 2 - 2, L / 2 + 2)]), ROOF)
    b.box(0, 3.02, z3 + 0.80, L + 4, 0.06, 0.42, STEEL)
    for x in np.linspace(-L / 2, L / 2, 25):
        _tube(b, [(x, 1.3, z2 + 0.1), (x, 1.3, z3 + 0.68)], 0.06, STEEL)
        _tube(b, [(x, 1.3, z3 - 0.4), (x, 2.8, z3 + 0.72)], 0.035, STEEL, 6)
        b.box(x, -4.0, z3 + 0.32, 0.12, 13.0, 0.22, STEEL)
    for x in np.arange(-L / 2 + 8, L / 2, 17.0):  # 屋頂空調機
        b.box(x, -11.0, z3 + 1.0, 3.2, 2.0, 1.2, METAL)
    b.box(0, -depth - 4.0, 1.0, L, 7.8, 7.6, CONC)                                       # 後棟
    # 控制塔（靠起跑線那一端）
    cx = L / 2 - 9
    b.box(cx, -7.5, z3 + 1.9, 15.0, 9.0, 3.4, WHITE)
    b.box(cx, -7.0, z3 + 4.6, 16.5, 10.5, 2.3, GLASS)
    for x in np.arange(cx - 8.2, cx + 8.3, 2.05):
        b.box(x, -1.73, z3 + 4.6, 0.08, 0.08, 2.3, STEEL)
    b.box(cx, -6.8, z3 + 5.95, 18.0, 12.0, 0.4, ROOF)
    for k, x in enumerate((cx - 5, cx, cx + 4)):
        _tube(b, [(x, -8, z3 + 6.1), (x, -8, z3 + 9.5 + k)], 0.05, METAL, 6)
    # 維修牆指揮台：背對車庫、面向賽道
    for g in range(0, n_gar, 2):
        x = -L / 2 + (g + 1) * pitch
        y = 3.75
        b.box(x, y, 2.55, 5.4, 1.35, 0.10, BLACK)
        for sx in (-2.55, 2.55):
            _tube(b, [(x + sx, y - 0.55, 0.0), (x + sx, y - 0.55, 2.5)], 0.045, STEEL, 6)
        b.box(x, y + 0.45, 1.05, 5.2, 0.45, 0.08, BLACK)
        for j in range(6):
            b.box(x - 2.1 + j * 0.84, y + 0.48, 1.55, 0.72, 0.05, 0.44, BLACK)
            b.quad((x - 2.1 + j * 0.84 - 0.33, y + 0.45, 1.36), (x - 2.1 + j * 0.84 + 0.33, y + 0.45, 1.36),
                   (x - 2.1 + j * 0.84 + 0.33, y + 0.45, 1.74), (x - 2.1 + j * 0.84 - 0.33, y + 0.45, 1.74), SCREEN)
        for j in range(5):
            who(x - 1.9 + j * 0.95, y - 0.15, 0.25, math.pi / 2, int(rng.integers(0, 4)))
    place = _placer(origin, along, toward)
    b.transform(place)
    b.build("PitComplex")
    ax = math.atan2(along[1], along[0])
    out = []
    for x, y, z, f, k in people:
        p = place((x, y, z))
        out.append([float(p[0]), float(p[1]), float(p[2]), float(ax + f), k])
    return _sunlit(b, out)
