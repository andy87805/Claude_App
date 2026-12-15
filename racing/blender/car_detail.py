"""細節零件：halo（含中央整流罩）、後照鏡、翼型截面懸吊、天線與空速管、頭盔（含 HANS）、頭枕、方向盤（按鍵、旋鈕、撥片、螢幕）。

SteeringWheel 的原點在方向盤中心；子物件 SteeringScreen 的 UV 鋪滿 0–1（u 往駕駛右手邊、v 往上），網頁端拿來顯示即時資訊。
"""
import math

import bpy
import numpy as np

import geom
from car_common import make
from common import material, mesh_object

FRONT_Y, REAR_Y = 1.80, -1.80
FRONT_TRACK, REAR_TRACK = 0.80, 0.78


def halo(m):
    ring = []
    for t in np.linspace(0, 1, 24):
        a = math.pi * t
        ring.append((0.27 * math.sin(a), 1.08 - 0.62 * (1 - math.cos(a)) / 2 - 0.02, 0.90 - 0.04 * t))
    right = [(0, 1.20, 0.80), (0, 1.08, 0.90)] + ring[1:] + [(0.30, 0.38, 0.72)]
    left = [ring[0]] + [(-x, y, z) for x, y, z in ring[1:]] + [(-0.30, 0.38, 0.72)]
    parts = [geom.tube(right, 0.022, 16), geom.tube(left, 0.022, 16)]
    # 中央支柱的整流罩（前寬後窄的翼型）
    parts.append(geom.tube([(0, 1.30, 0.60), (0, 1.24, 0.72), (0, 1.15, 0.84), (0, 1.07, 0.905)],
                           [0.03, 0.034, 0.03, 0.024], 16, flatten=0.45))
    # 上方的小整流片
    parts.append(geom.wing(np.linspace(-0.22, 0.22, 10), lambda x: 0.06, lambda x: (0.98 - 0.25 * (x / 0.22) ** 2,
                                                                                  0.915), lambda x: math.radians(6),
                           thickness=0.12, camber=0.04, n=14))
    return make("Halo", geom.merge(*parts), [m["primary"]])


def mirrors(m):
    parts, glass = [], []
    for sx in (1, -1):
        # 支架：從側箱上方斜上去
        parts.append(geom.tube([(0.32 * sx, 0.95, 0.60), (0.42 * sx, 0.93, 0.68), (0.49 * sx, 0.91, 0.71)], 0.008, 8,
                               flatten=0.5))
        # 鏡殼：前圓後平的殼
        secs = []
        for y, s in ((0.95, 0.4), (0.93, 0.85), (0.905, 1.0), (0.885, 1.0)):
            secs.append([(0.50 * sx + x * s, y, 0.73 + z * s) for x, z in geom.superellipse(0.075, -0.03, 0.03, n=20,
                                                                                            exp_top=3, exp_bot=3)])
        parts.append(geom.loft(secs))
        # 鏡殼上方的小翼片
        parts.append(geom.box(0.50 * sx, 0.915, 0.772, 0.15, 0.05, 0.006))
        glass.append(geom.box(0.50 * sx, 0.883, 0.73, 0.13, 0.003, 0.05))
    make("Mirrors", geom.merge(*parts), [m["primary"]])
    make("MirrorGlass", geom.merge(*glass), [m["metal"]], smooth=False)


def suspension(m):
    parts = []
    for ay, track, zu, zl in ((FRONT_Y, FRONT_TRACK, 0.46, 0.22), (REAR_Y, REAR_TRACK, 0.48, 0.24)):
        hub_in = track - 0.17
        for sx in (1, -1):
            for z_hub, z_ch, spread in ((zu, zu + 0.06, 0.24), (zl, zl - 0.03, 0.30)):
                for dy in (spread, -spread):
                    parts.append(geom.tube([(0.16 * sx, ay + dy, z_ch), (hub_in * sx, ay + dy * 0.1, z_hub)], 0.016,
                                           16, flatten=0.3))
            # 轉向拉桿／推桿（前）或拉桿（後）
            parts.append(geom.tube([(0.17 * sx, ay + 0.08, 0.30), (hub_in * sx, ay + 0.09, 0.30)], 0.012, 14,
                                   flatten=0.4))
            parts.append(geom.tube([(0.16 * sx, ay - 0.05, 0.52), (hub_in * sx, ay - 0.02, 0.24)], 0.013, 14,
                                   flatten=0.4))
    return make("Suspension", geom.merge(*parts), [m["carbon"]])


def antennas(m):
    parts = [
        geom.tube([(0.0, 2.55, 0.37), (0.0, 2.56, 0.44)], 0.004, 6),          # 鼻錐上的天線
        geom.tube([(0.0, -0.95, 0.70), (0.0, -0.97, 0.78)], 0.004, 6),        # 引擎蓋上的天線
        geom.tube([(0.0, 2.10, 0.50), (0.0, 2.45, 0.52)], 0.005, 6),          # 空速管
    ]
    make("Antennas", geom.merge(*parts), [m["metal"]])


def helmet(m):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=40, ring_count=20, radius=0.125, location=(0, 0.48, 0.76))
    h = bpy.context.active_object
    h.name = "Helmet"
    h.scale = (0.95, 1.12, 1.0)
    h.data.materials.append(m["helmet"])
    h.data.materials.append(m["visor"])
    for p in h.data.polygons:
        c = p.center
        if c.y > 0.07 and -0.02 < c.z < 0.05:
            p.material_index = 1
    bpy.ops.object.shade_smooth()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # HANS 頸部保護：肩上的 U 形墊
    u = [(0.12 * math.sin(a), 0.40 - 0.05 * math.cos(a), 0.66) for a in np.linspace(-1.9, 1.9, 14)]
    make("HANS", geom.tube(u, 0.025, 10, flatten=0.6), [m["matte"]])
    # 頭枕：駕駛艙開口後緣兩側與後方的護墊
    pad = [geom.tube([(0.215 * sx, 0.75, 0.635), (0.215 * sx, 0.40, 0.645), (0.12 * sx, 0.12, 0.65), (0.0, 0.08, 0.65)],
                     0.03, 10, flatten=0.7) for sx in (1, -1)]
    make("Headrest", geom.merge(*pad), [m["matte"]])
    return h


def steering_wheel(m):
    parts = [
        # 本體：圓角盒（沿 y 放樣）
        geom.loft([[(x, y, z) for x, z in geom.superellipse(0.12, -0.065, 0.065, n=24, exp_top=4, exp_bot=4)]
                   for y in (0.018, -0.018)]),
    ]
    for sx in (1, -1):
        parts.append(geom.tube([(0.125 * sx, 0.0, -0.07), (0.14 * sx, 0.0, 0.0), (0.13 * sx, 0.0, 0.07)], 0.022, 12))
        # 換檔撥片（方向盤後方）
        parts.append(geom.box(0.10 * sx, 0.03, 0.01, 0.07, 0.006, 0.06))
    sw = make("SteeringWheel", geom.merge(*parts), [m["matte"]])
    # 按鍵與旋鈕（面向駕駛的那面，y < 0）
    knobs = []
    for i, (x, z) in enumerate([(-0.085, 0.035), (0.085, 0.035), (-0.085, -0.005), (0.085, -0.005), (-0.06, -0.045),
                                (0.06, -0.045)]):
        knobs.append(geom.tube([(x, -0.018, z), (x, -0.026, z)], 0.008, 10))
    for x in (-0.03, 0.0, 0.03):
        knobs.append(geom.tube([(x, -0.018, -0.045), (x, -0.032, -0.045)], 0.011, 12))
    buttons = make("SteeringButtons", geom.merge(*knobs), [material("SteeringButton", (0.8, 0.12, 0.05), 0.0, 0.5)])
    buttons.parent = sw
    # 螢幕：面向駕駛（法線 −y），UV 0–1
    w, h = 0.05, 0.028
    verts = [(-w, -0.0185, -h + 0.01), (w, -0.0185, -h + 0.01), (w, -0.0185, h + 0.01), (-w, -0.0185, h + 0.01)]
    screen = mesh_object("SteeringScreen", verts, [(0, 1, 2, 3)],
                         mats=[material("Screen", (0.0, 0.05, 0.08), 0.0, 0.1, emission=(0.0, 0.25, 0.35))],
                         uvs=[[(0, 0), (1, 0), (1, 1), (0, 1)]], smooth=False)
    screen.parent = sw
    sw.location = (0, 0.90, 0.58)
    sw.rotation_euler = (math.radians(-20), 0, 0)
    return sw


def build(m):
    """細節零件。m 需要 primary、metal、carbon、matte、helmet、visor。回傳 SteeringWheel。"""
    halo(m)
    mirrors(m)
    suspension(m)
    antennas(m)
    helmet(m)
    return steering_wheel(m)
