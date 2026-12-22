"""座艙與駕駛：安全帽、上半身與安全帶、頭枕泡棉、手臂（對手車用）、方向盤。

SteeringWheel 的原點在方向盤中心；子物件：
    SteeringScreen   UV 鋪滿 0–1（u 往駕駛右手邊、v 往上），網頁端顯示即時資訊
    SteeringButtons  面板貼紙＋按鍵＋旋鈕，共用材質 WheelFace（貼圖由網頁端 wheelface.js 畫）
                     面板 UV 佔 v 0.25–1；最下面 0.25 是 8 格色塊給按鍵用
DriverArms 是對手車用的手臂；玩家車在網頁端換成會動的手臂（driver_hands.py）。
"""
import math

import numpy as np

import geom
from car_common import assign_by, make
from common import material, mesh_object

HEAD = (0.0, 0.475, 0.762)
FACE_X, FACE_Z0, FACE_Z1 = 0.112, -0.086, 0.082  # 面板 UV 對應的範圍（公尺）
SWATCH = dict(black=0, red=1, green=2, blue=3, yellow=4, white=5, orange=6, grey=7)


def _helmet_point(th, ph):
    """th：方位（0 = 正前方）、ph：仰角；回傳相對頭部中心的位置。"""
    cp, sp = math.cos(ph), math.sin(ph)
    e = 0.92
    x = 0.121 * math.copysign(abs(math.sin(th)) ** e, math.sin(th)) * cp
    y = 0.146 * math.copysign(abs(math.cos(th)) ** e, math.cos(th)) * cp
    z = 0.132 * math.copysign(abs(sp) ** 0.96, sp)
    front = max(0.0, math.cos(th))
    if z < 0:  # 下巴往前突、下緣收窄
        k = min(1.0, -z / 0.09)
        y += 0.020 * front ** 2 * k
        x *= 1.0 - 0.10 * k * (1 - front)
    # 後上方的小擾流
    back = max(0.0, -math.cos(th))
    y -= 0.016 * back ** 3 * math.exp(-((sp - 0.42) / 0.16) ** 2)
    # 鏡片開口（角度座標的圓角矩形）：外面一圈凹槽，裡面略微凸起
    q = (abs(th) / 1.36) ** 5 + (abs(ph - 0.10) / 0.25) ** 5
    d = q ** 0.2 - 1.0
    push = -0.0045 * math.exp(-(d / 0.045) ** 2) + (0.0022 if d < 0 else 0.0)
    r = math.sqrt(x * x + y * y + z * z)
    s = (r + push) / r
    return x * s, y * s, z * s


def helmet(m):
    nu, nv = 144, 72
    verts = []
    phs = np.linspace(-1.12, math.pi / 2 - 0.02, nv)
    for ph in phs:
        for i in range(nu):
            p = _helmet_point(2 * math.pi * i / nu - math.pi, ph)
            verts.append(tuple(p[k] + HEAD[k] for k in range(3)))
    faces, fm = [], []
    for j in range(nv - 1):
        for i in range(nu):
            a, b = j * nu + i, j * nu + (i + 1) % nu
            faces.append((a, a + nu, b + nu, b))
            fm.append(0)  # 鏡片與花色由著色器畫（livery.js），邊緣才會平滑
    top = len(verts)
    verts.append((HEAD[0], HEAD[1], HEAD[2] + 0.1322))
    base = (nv - 1) * nu
    for i in range(nu):
        faces.append((base + i, top, base + (i + 1) % nu))
        fm.append(0)
    obj = make("Helmet", (verts, faces), [m["helmet"], m["visor"], m["matte"]])
    if len(obj.data.polygons) == len(fm):
        obj.data.polygons.foreach_set("material_index", np.asarray(fm, np.int32))
    return obj


def driver(m):
    # 上半身：半躺在座艙裡
    secs = []
    for y, z, hw, hh in ((0.86, 0.30, 0.150, 0.10), (0.74, 0.40, 0.172, 0.115), (0.60, 0.49, 0.196, 0.12),
                         (0.48, 0.555, 0.205, 0.105), (0.40, 0.60, 0.165, 0.075), (0.40, 0.635, 0.085, 0.060),
                         (0.42, 0.665, 0.068, 0.055)):
        t = np.array([0, -0.83, 0.56])
        u = np.array([0, 0.56, 0.83])
        ring = []
        for a, b in geom.superellipse(hw, -hh, hh, n=36, exp_top=2.6, exp_bot=2.6):
            p = np.array([a, y, z]) + u * b
            ring.append(tuple(p))
        secs.append(ring)
        del t
    make("DriverTorso", geom.loft(secs), [m["suit"]], subsurf=1)
    # 肩帶與胸前扣具
    belts = []
    for sx in (1, -1):
        belts.append(geom.tube([(0.085 * sx, 0.36, 0.665), (0.082 * sx, 0.44, 0.678), (0.075 * sx, 0.56, 0.615),
                                (0.055 * sx, 0.70, 0.525), (0.020 * sx, 0.84, 0.425)], 0.027, 14, flatten=0.16))
    make("Belts", geom.merge(*belts), [m["belt"]])
    # HANS
    u = [(0.125 * math.sin(a), 0.41 - 0.055 * math.cos(a), 0.672) for a in np.linspace(-1.9, 1.9, 24)]
    make("HANS", geom.tube(u, 0.026, 14, flatten=0.55), [m["matte"]])


def headrest(m):
    # 馬蹄形頭枕泡棉：方中帶圓的截面，前端收尖；中間壓一條縫線
    path = [(0.222, 0.98, 0.640), (0.220, 0.86, 0.660), (0.214, 0.70, 0.674), (0.208, 0.52, 0.684), (0.196, 0.36, 0.692),
            (0.160, 0.215, 0.698), (0.085, 0.135, 0.700), (0.0, 0.115, 0.700)]
    full = path + [(-x, y, z) for x, y, z in path[-2::-1]]
    rad = [0.012, 0.026, 0.036, 0.040, 0.042, 0.044, 0.046, 0.046]
    rad = rad + rad[-2::-1]
    make("Headrest", geom.tube(full, rad, 20, flatten=0.85), [m["foam"]], subsurf=1)


def arms(m):
    parts, gloves = [], []
    for sx in (1, -1):
        parts.append(geom.tube([(0.165 * sx, 0.43, 0.585), (0.222 * sx, 0.50, 0.520), (0.236 * sx, 0.60, 0.478),
                                (0.205 * sx, 0.72, 0.500), (0.165 * sx, 0.82, 0.545)],
                               [0.058, 0.056, 0.052, 0.045, 0.036], 18))
        gloves.append(geom.tube([(0.170 * sx, 0.80, 0.538), (0.158 * sx, 0.86, 0.572), (0.146 * sx, 0.905, 0.600),
                                 (0.120 * sx, 0.915, 0.606)], [0.036, 0.040, 0.034, 0.018], 16))
    rim = [geom.tube([(0.125 * sx, 0.90 + 0.024, 0.514), (0.14 * sx, 0.90, 0.58), (0.13 * sx, 0.90 - 0.024, 0.646)], 0.02, 10)
           for sx in (1, -1)]
    rim.append(geom.box(0, 0.905, 0.585, 0.21, 0.025, 0.13))
    obj = make("DriverArms", geom.merge(*parts, *gloves, *rim), [m["suit"], m["glove"], m["matte"]])
    na, ng = sum(len(p[1]) for p in parts), sum(len(p[1]) for p in gloves)
    for poly in obj.data.polygons:
        poly.material_index = 0 if poly.index < na else 1 if poly.index < na + ng else 2
    return obj


# ---------------------------------------------------------------- 方向盤
def _outline(inset, y, n=64):
    """面板外形：上緣較平、兩側在握把處內收。"""
    pts = []
    for x, z in geom.superellipse(0.108 - inset, -0.082 + inset, 0.078 - inset, n=n, exp_top=5.5, exp_bot=3.6):
        waist = 0.010 * math.exp(-((z + 0.002) / 0.032) ** 2)
        pts.append((x - math.copysign(waist, x) * min(1.0, abs(x) / 0.08), y, z))
    return pts


def _face_uv(x, z):
    return (x / (2 * FACE_X) + 0.5, 0.25 + 0.75 * (z - FACE_Z0) / (FACE_Z1 - FACE_Z0))


def _swatch(name):
    return ((SWATCH[name] + 0.5) / 8, 0.125)


def _knob(x, z, r, depth, teeth, y0=-0.0125):
    """旋鈕：邊緣有滾花，朝駕駛（−y）。"""
    n = teeth * 4 if teeth else 24
    rings = []
    for y, k in ((y0, 1.0), (y0 - depth * 0.86, 0.94), (y0 - depth, 0.84)):
        ring = []
        for i in range(n):
            a = 2 * math.pi * i / n
            rr = r * k * (1.0 - (0.09 if teeth and (i % 4) in (2, 3) else 0.0))
            ring.append((x + rr * math.cos(a), y, z + rr * math.sin(a)))
        rings.append(ring)
    return geom.loft(rings, cap_start=False)


BUTTONS = [  # x, z, 顏色
    (-0.090, 0.058, "red"), (0.090, 0.058, "green"), (-0.088, 0.036, "blue"), (0.088, 0.036, "yellow"),
    (-0.072, 0.010, "white"), (0.072, 0.010, "orange"), (-0.052, -0.012, "yellow"), (0.052, -0.012, "blue"),
    (-0.026, -0.016, "grey"), (0.026, -0.016, "red"), (-0.030, -0.066, "green"), (0.030, -0.066, "white"),
]
ROTARIES = [(-0.056, -0.043, 0.0135, "red"), (0.0, -0.043, 0.0150, "white"), (0.056, -0.043, 0.0135, "yellow")]


def steering_wheel(m):
    face = material("WheelFace", (0.05, 0.05, 0.05), 0.0, 0.5)
    body = [geom.loft([_outline(0.004, 0.016), _outline(0.0, 0.011), _outline(0.0, -0.008), _outline(0.0028, -0.0115)])]
    for sx in (1, -1):  # 上下連到握把的橋
        body.append(geom.tube([(0.088 * sx, 0.002, 0.064), (0.112 * sx, 0.001, 0.071), (0.130 * sx, 0.0, 0.066)],
                              [0.013, 0.013, 0.016], 14))
        body.append(geom.tube([(0.082 * sx, 0.002, -0.066), (0.106 * sx, 0.001, -0.074), (0.126 * sx, 0.0, -0.068)],
                              [0.013, 0.013, 0.016], 14))
        body.append(geom.box(0.098 * sx, 0.033, 0.012, 0.070, 0.004, 0.058))   # 換檔撥片
        body.append(geom.box(0.092 * sx, 0.036, -0.044, 0.060, 0.004, 0.030))  # 離合器撥片
    body.append(geom.tube([(0, 0.014, 0.0), (0, 0.055, 0.0), (0, 0.11, 0.0)], [0.036, 0.030, 0.026], 24))  # 快拆座
    grips = []
    for sx in (1, -1):
        zs = np.linspace(-0.072, 0.072, 15)
        grips.append(geom.tube([((0.140 - 1.9 * z * z) * sx, 0.0, z) for z in zs],
                               [0.0205 + 0.0016 * math.cos(z * 170) for z in zs], 20))
    # 螢幕外框
    sz, sw_, sh = 0.040, 0.054, 0.0305
    bezel = [geom.box(0, -0.0140, sz + s * (sh + 0.003), 2 * sw_ + 0.012, 0.006, 0.006) for s in (1, -1)]
    bezel += [geom.box(s * (sw_ + 0.003), -0.0140, sz, 0.006, 0.006, 2 * sh) for s in (1, -1)]
    obj = make("SteeringWheel", geom.merge(*body, *grips, *bezel), [m["carbon"], m["matte"]])
    # 依位置分材質：握把與螢幕框用霧面黑
    assign_by(obj, lambda c, n: 1 if abs(c[0]) > 0.114 or (c[1] < -0.0117 and c[2] > 0.0) else 0)

    # 面板貼紙、按鍵、旋鈕：共用一張貼圖
    V, F, U = [], [], []

    def add(part, uv):
        v, f = part
        o = len(V)
        V.extend(v)
        for fc in f:
            F.append(tuple(i + o for i in fc))
            U.append([uv(*v[i]) for i in fc])

    ring = _outline(0.0045, -0.0118)
    c = (0.0, -0.0118, -0.002)
    add((ring + [c], [((i + 1) % len(ring), i, len(ring)) for i in range(len(ring))]), lambda x, y, z: _face_uv(x, z))
    for x, z, col in BUTTONS:
        add(_knob(x, z, 0.0082, 0.0032, 0), lambda *_: _swatch("black"))
        add(_knob(x, z, 0.0062, 0.0062, 0), lambda *_, col=col: _swatch(col))
    for x, z, r, col in ROTARIES:
        add(_knob(x, z, r, 0.0115, 14), lambda *_: _swatch("black"))
        add(geom.box(x, -0.0241, z + r * 0.42, 0.0022, 0.001, r * 0.75), lambda *_, col=col: _swatch(col))
    for sx in (1, -1):  # 拇指滾輪
        add(_knob(0.090 * sx, -0.022, 0.0088, 0.0085, 10), lambda *_: _swatch("grey"))
    btn = mesh_object("SteeringButtons", V, F, mats=[face], uvs=U, smooth=False)
    btn.parent = obj

    y = -0.0128
    verts = [(-sw_, y, sz - sh), (sw_, y, sz - sh), (sw_, y, sz + sh), (-sw_, y, sz + sh)]
    screen = mesh_object("SteeringScreen", verts, [(0, 1, 2, 3)],
                         mats=[material("Screen", (0.0, 0.05, 0.08), 0.0, 0.1, emission=(0.0, 0.25, 0.35))],
                         uvs=[[(0, 0), (1, 0), (1, 1), (0, 1)]], smooth=False)
    screen.parent = obj
    obj.location = (0, 0.90, 0.58)
    obj.rotation_euler = (math.radians(-20), 0, 0)
    return obj


def build(m):
    helmet(m)
    driver(m)
    headrest(m)
    arms(m)
    return steering_wheel(m)
