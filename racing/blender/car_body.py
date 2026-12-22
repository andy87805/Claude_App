"""賽車主結構：單體殼＋鼻錐、側箱（進氣口唇邊、下緣內縮、散熱百葉）、引擎蓋與進氣口、底板與擴散器。

座標（Blender）：X = 右、Y = 車頭方向、Z = 上，地面 z = 0，單位公尺。
塗裝不在這裡做：上漆的面一律用 Paint_Primary，色塊與標誌由網頁端的著色器投影上去。
"""
import math

import numpy as np

import geom
from car_common import assign_by, bake, make

# 單體殼＋鼻錐＋引擎蓋的斷面（y：半寬、底、頂），比照近年地面效應世代的比例：鼻錐低而寬、駕駛艙兩側高
CHASSIS = [
    (3.02, dict(hw=0.055, zb=0.165, zt=0.255)),
    (2.85, dict(hw=0.085, zb=0.150, zt=0.300)),
    (2.40, dict(hw=0.125, zb=0.135, zt=0.410)),
    (1.85, dict(hw=0.175, zb=0.120, zt=0.545)),
    (1.30, dict(hw=0.265, zb=0.085, zt=0.630)),
    (0.70, dict(hw=0.345, zb=0.055, zt=0.665)),
    (0.10, dict(hw=0.370, zb=0.050, zt=0.690)),
    (-0.45, dict(hw=0.300, zb=0.065, zt=0.800)),
    (-1.00, dict(hw=0.205, zb=0.115, zt=0.655)),
    (-1.55, dict(hw=0.130, zb=0.170, zt=0.505)),
    (-2.00, dict(hw=0.080, zb=0.225, zt=0.420)),
    (-2.20, dict(hw=0.060, zb=0.250, zt=0.380)),
]

# 側箱：cx = 斷面中心離中線距離。下緣指數小 → 下半部往內收（undercut）
SIDEPOD = [
    (1.04, dict(cx=0.500, hw=0.255, zb=0.370, zt=0.580, eb=3.0)),
    (0.86, dict(cx=0.505, hw=0.275, zb=0.300, zt=0.610, eb=2.2)),
    (0.40, dict(cx=0.485, hw=0.295, zb=0.215, zt=0.620, eb=1.7)),
    (-0.20, dict(cx=0.425, hw=0.275, zb=0.160, zt=0.580, eb=1.8)),
    (-0.80, dict(cx=0.320, hw=0.205, zb=0.130, zt=0.470, eb=2.2)),
    (-1.40, dict(cx=0.200, hw=0.115, zb=0.140, zt=0.310, eb=2.6)),
]


def _profile_loft(keys, ys, n, exp_top, exp_bot_key=None, exp_bot=4.0):
    secs = []
    for y in ys:
        p = geom.spline_profile(keys, y)
        eb = p.get(exp_bot_key, exp_bot) if exp_bot_key else exp_bot
        ring = geom.superellipse(p["hw"], p["zb"], p["zt"], n=n, exp_top=exp_top, exp_bot=eb, cx=p.get("cx", 0.0))
        secs.append([(x, y, z) for x, z in ring])
    return secs


def chassis(m):
    secs = _profile_loft(CHASSIS, np.linspace(3.02, -2.20, 84), 56, 2.4, exp_bot=5.0)
    obj = make("Chassis", geom.loft(secs), [m["primary"], m["matte"], m["carbon"]], subsurf=1)
    bake(obj)
    # 駕駛艙開口（布林減去圓角盒）
    cut_v, cut_f = geom.loft([[(x, y, z) for x, z in geom.superellipse(0.245, 0.30, 1.2, n=32, exp_top=6, exp_bot=6)]
                              for y in np.linspace(1.16, 0.04, 12)])
    cutter = make("CockpitCut", (cut_v, cut_f), [m["matte"]], smooth=False)
    mod = obj.modifiers.new("Cockpit", "BOOLEAN")
    mod.object = cutter
    mod.operation = "DIFFERENCE"
    mod.solver = "EXACT"
    bake(obj)
    import bpy
    bpy.data.objects.remove(cutter)

    def livery(c, n):
        x, y, z = c
        if 0.03 < y < 1.17 and abs(x) < 0.25 and (z < 0.62 or x * n.x < -0.02 or abs(n.y) > 0.8):
            return 1  # 駕駛艙內部霧黑
        if z < 0.14 or n.z < -0.6:
            return 2  # 底部碳纖維
        return 0

    assign_by(obj, livery)

    # 鼻錐兩側的攝影機整流罩
    pods = []
    for sx in (1, -1):
        pods.append(geom.tube([(0.115 * sx, 2.42, 0.36), (0.125 * sx, 2.30, 0.37), (0.125 * sx, 2.12, 0.37),
                               (0.118 * sx, 2.02, 0.365)], [0.004, 0.022, 0.022, 0.006], 12, flatten=0.55))
    make("NoseCameraPods", geom.merge(*pods), [m["primary"]])
    return obj


def sidepods(m):
    secs = _profile_loft(SIDEPOD, np.linspace(1.04, -1.40, 34), 40, 4.0, exp_bot_key="eb")
    # 進氣口：前緣往內凹成風道，底部是散熱器
    front = np.asarray(secs[0])
    mid = front.mean(axis=0)
    duct = [[tuple(mid + (p - mid) * k + np.array([0, dy, 0])) for p in front]
            for dy, k in ((-0.26, 0.74), (-0.10, 0.86), (0.012, 0.93), (0.022, 0.965))]
    right = geom.loft(duct + secs)
    obj = make("Sidepods", geom.merge(right, geom.mirror_x(right)), [m["primary"], m["inlet"], m["carbon"]], subsurf=1)
    bake(obj)

    def livery(c, n):
        x, y, z = c
        px = geom.spline_profile(SIDEPOD, min(y, 1.04))
        if y > 0.74 and (abs(x) - px["cx"]) * math.copysign(1, x) * n.x + (z - (px["zb"] + px["zt"]) / 2) * n.z < 0 and y < 1.055:
            return 1  # 進氣口內部
        if z < 0.13:
            return 2
        return 0

    assign_by(obj, livery)

    # 進氣口唇邊：前緣外擴一圈的薄殼
    p0 = geom.spline_profile(SIDEPOD, 1.04)
    lips = []
    for sx in (1, -1):
        outer = geom.superellipse(p0["hw"] * 1.07, p0["zb"] - 0.012, p0["zt"] + 0.012, n=40, exp_top=4.0, exp_bot=3.0,
                                  cx=p0["cx"])
        inner = geom.superellipse(p0["hw"] * 0.93, p0["zb"] + 0.010, p0["zt"] - 0.010, n=40, exp_top=4.0, exp_bot=3.0,
                                  cx=p0["cx"])
        sec = [[(x * sx, 1.075, z) for x, z in outer], [(x * sx, 1.035, z) for x, z in inner]]
        if sx < 0:
            sec = [s[::-1] for s in sec]
        lips.append(geom.loft(sec, cap_start=False, cap_end=False))
    make("SidepodLips", geom.merge(*lips), [m["primary"]], subsurf=1)

    # 側箱上方的散熱百葉：三組、每組 6 片
    slats = []
    for sx in (1, -1):
        for y0 in (-0.15, -0.45, -0.75):
            p = geom.spline_profile(SIDEPOD, y0)
            for k in range(6):
                y = y0 - k * 0.035
                pk = geom.spline_profile(SIDEPOD, y)
                z = pk["zt"] - 0.004
                slats.append(geom.box((pk["cx"] - 0.02) * sx, y, z + 0.008, p["hw"] * 0.9, 0.012, 0.022))
    make("Louvres", geom.merge(*slats), [m["carbon"]], smooth=False)
    # 百葉下方的深色開口
    holes = []
    for sx in (1, -1):
        for y0 in (-0.15, -0.45, -0.75):
            p = geom.spline_profile(SIDEPOD, y0 - 0.09)
            holes.append(geom.box((p["cx"] - 0.02) * sx, y0 - 0.09, p["zt"] - 0.001, p["hw"] * 0.92, 0.22, 0.006))
    make("LouvreHoles", geom.merge(*holes), [m["inlet"]], smooth=False)
    return obj


def engine_cover(m):
    # 防滾架進氣口：上下兩個開口
    keys = [
        (0.06, dict(hw=0.120, zb=0.66, zt=0.985)),
        (-0.25, dict(hw=0.150, zb=0.65, zt=0.975)),
        (-0.70, dict(hw=0.110, zb=0.64, zt=0.870)),
        (-1.10, dict(hw=0.060, zb=0.62, zt=0.700)),
    ]
    secs = _profile_loft(keys, np.linspace(0.06, -1.10, 18), 32, 1.7, exp_bot=3.0)
    front = np.asarray(secs[0])
    mid = front.mean(axis=0) + np.array([0, 0, 0.02])
    duct = [[tuple(mid + (p - mid) * k + np.array([0, dy, 0])) for p in front]
            for dy, k in ((-0.20, 0.55), (-0.08, 0.74), (0.008, 0.86), (0.020, 0.92), (0.014, 0.97))]
    airbox = make("Airbox", geom.loft(duct + secs), [m["primary"], m["inlet"]], subsurf=1)
    bake(airbox)
    assign_by(airbox, lambda c, n: 1 if c[1] > -0.21 and c[1] < 0.066 and (c[0] * n.x + (c[2] - 0.83) * n.z < 0) else None)
    # 上下開口之間的分隔條（主進氣口分成兩格）
    make("AirboxSplitter", geom.tube([(-0.112, 0.045, 0.80), (0, 0.055, 0.80), (0.112, 0.045, 0.80)], 0.013, 14, flatten=0.6), [m["primary"]])
    # 鯊魚鰭（矮）
    fin = geom.loft([
        [(-0.005, -0.70, 0.84), (0.005, -0.70, 0.84), (0.005, -0.70, 0.88), (-0.005, -0.70, 0.88)],
        [(-0.005, -1.95, 0.55), (0.005, -1.95, 0.55), (0.005, -1.95, 0.80), (-0.005, -1.95, 0.80)],
    ])
    make("Fin", fin, [m["primary"]], smooth=False)
    # T 型攝影機
    make("TCam", geom.merge(
        geom.tube([(-0.105, 0.02, 1.012), (-0.098, 0.02, 1.012), (0.098, 0.02, 1.012), (0.105, 0.02, 1.012)],
                  [0.010, 0.024, 0.024, 0.010], 16, flatten=0.62),
        geom.tube([(0, 0.015, 0.965), (0, 0.02, 1.01)], 0.018, 12, flatten=0.5)), [m["tcam"]])
    # 引擎蓋尾端的散熱出口（砲管）
    ring = [(0.0, -2.05, 0.43), (0.0, -2.20, 0.42), (0.0, -2.26, 0.418)]
    make("CoolingExit", geom.tube(ring, [0.07, 0.062, 0.058], 20, cap=False), [m["primary"]])
    make("CoolingExitInner", geom.tube([(0.0, -2.10, 0.425), (0.0, -2.255, 0.418)], 0.055, 20), [m["inlet"]])
    # 排氣管
    make("Exhaust", geom.tube([(0.0, -1.95, 0.36), (0.0, -2.30, 0.34)], 0.045, 20, cap=False), [m["metal"]])
    make("ExhaustInner", geom.tube([(0.0, -2.0, 0.36), (0.0, -2.29, 0.34)], 0.038, 20), [m["inlet"]])
    return airbox


def floor_and_diffuser(m):
    parts = []
    # 底板外形（俯視）：y → 半寬
    outline = [(1.25, 0.30), (1.05, 0.70), (0.80, 0.80), (-0.90, 0.80), (-1.30, 0.70), (-1.50, 0.58)]
    ys = np.array([o[0] for o in outline])[::-1]
    ws = np.array([o[1] for o in outline])[::-1]
    stations = np.linspace(1.25, -1.50, 40)
    top, bot = 0.055, 0.03
    secs = []
    for y in stations:
        w = float(np.interp(y, ys, ws))
        secs.append([(w, y, bot), (w, y, top + 0.015), (0.0, y, top), (0.0, y, bot)])
    parts += [geom.loft(secs), geom.mirror_x(geom.loft(secs))]
    # 底板邊緣上翹的翼片（edge wing）與邊緣捲邊
    for sx in (1, -1):
        span = np.linspace(0.45, -0.75, 10)
        ew = geom.wing(span, lambda x: 0.10, lambda x: (0.0, 0.0), lambda x: math.radians(12), thickness=0.10,
                       camber=0.05)
        # wing() 的翼展沿 X；轉成沿 Y：交換座標
        v, f = ew
        v = [(sx * (0.835 - vy), vx, 0.085 + vz) for vx, vy, vz in v]  # 翼展沿車身、弦長往外
        parts.append((v, f))
        curl = []
        for y in np.linspace(0.75, -1.25, 16):
            w = float(np.interp(y, ys, ws))
            curl.append([(w * sx - 0.004, y, 0.06), (w * sx + 0.004, y, 0.06), (w * sx + 0.004, y, 0.105),
                         (w * sx - 0.004, y, 0.105)])
        parts.append(geom.loft(curl))
    # 文氏管入口的導流片（每側 4 片，往外彎）
    for k, x0 in enumerate((0.22, 0.32, 0.42, 0.52)):
        pts = []
        for t in np.linspace(0, 1, 10):
            y = 1.25 - 0.55 * t
            x = x0 + 0.10 * t * t + 0.02 * k * t
            h = 0.06 + (0.20 - 0.03 * k) * (1 - t) ** 1.5
            pts.append((x, y, h))
        fence = geom.loft([[(x - 0.003, y, 0.035), (x + 0.003, y, 0.035), (x + 0.003, y, h), (x - 0.003, y, h)]
                           for x, y, h in pts])
        parts += [fence, geom.mirror_x(fence)]
    # 擴散器斜面＋ 8 片導流片
    diff = []
    for t in np.linspace(0, 1, 12):
        y = -1.50 - 0.72 * t
        z = 0.03 + 0.30 * t ** 1.6
        diff.append([(0.55, y, z), (0.55, y, z + 0.02), (-0.55, y, z + 0.02), (-0.55, y, z)])
    parts.append(geom.loft(diff))
    for x in np.linspace(-0.55, 0.55, 8):
        parts.append(geom.loft([
            [(x - 0.004, -1.50, 0.03), (x + 0.004, -1.50, 0.03), (x + 0.004, -1.50, 0.06), (x - 0.004, -1.50, 0.06)],
            [(x - 0.004, -2.22, 0.03), (x + 0.004, -2.22, 0.03), (x + 0.004, -2.22, 0.37), (x - 0.004, -2.22, 0.37)],
        ]))
    # 前方 T 型底盤托架與底下的木條
    parts.append(geom.box(0, 1.45, 0.045, 0.34, 0.45, 0.03))
    parts.append(geom.box(0, -0.15, 0.022, 0.30, 2.5, 0.012))
    return make("Floor", geom.merge(*parts), [m["carbon"]], smooth=False)


def build(m):
    """建立車身主結構，回傳建立的物件。m：build_car.mats() 的材質表（需要 primary、matte、carbon、inlet、tcam、metal）。"""
    return [chassis(m), sidepods(m), engine_cover(m), floor_and_diffuser(m)]
