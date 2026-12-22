"""細節零件：halo（含中央整流罩）、後照鏡、翼型截面懸吊、天線與空速管。安全帽、方向盤與座艙內裝在 car_cockpit.py。"""
import math

import numpy as np

import geom
from car_common import make

FRONT_Y, REAR_Y = 1.80, -1.80
FRONT_TRACK, REAR_TRACK = 0.80, 0.78


def halo(m):
    # 左右兩臂從前方支柱往後繞過頭部，後端收進座艙後方的車身
    keys = [(0.0, 1.085, 0.900), (0.10, 1.065, 0.902), (0.19, 0.995, 0.900), (0.250, 0.87, 0.893), (0.276, 0.71, 0.880),
            (0.284, 0.53, 0.858), (0.290, 0.37, 0.822), (0.300, 0.22, 0.765), (0.300, 0.10, 0.690), (0.290, 0.03, 0.620)]
    arm = geom.catmull(keys, 7)
    rad = np.interp(np.linspace(0, 1, len(arm)), [0, 0.6, 1], [0.024, 0.024, 0.034])
    parts = [geom.tube(arm, rad, 20, flatten=0.82), geom.tube([(-x, y, z) for x, y, z in arm], rad, 20, flatten=0.82)]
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


def build(m):
    """m 需要 primary、metal、carbon。"""
    halo(m)
    mirrors(m)
    suspension(m)
    antennas(m)
    return None
