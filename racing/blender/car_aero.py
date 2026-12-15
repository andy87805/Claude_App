"""空力件：多片式前翼（往外側上捲、與端板相接）、端板與底板、鼻錐支架；尾翼（主翼、DRS 翼片、下層翼片、端板、致動器）。

DRS_Flap 的原點放在轉軸 (0, −2.30, 0.92)，網頁端與 Unity 端都依此旋轉翼片。
"""
import math

import numpy as np

import geom
from car_common import assign_by, make

FW_SPAN = 0.985  # 前翼半寬（端板內側）
# 前翼四片：(前緣 y, 中段高度 z, 弦長, 攻角°)。越後面越高、攻角越大
FW_ELEMENTS = [
    (3.14, 0.075, 0.30, 3),
    (2.88, 0.112, 0.20, 15),
    (2.72, 0.158, 0.16, 27),
    (2.60, 0.208, 0.13, 38),
]


def _fw_shape(k, yl, z, c, aoa):
    """回傳第 k 片的 (chord(x), pos(x), angle(x))；r = 0 在鼻錐旁、1 在端板。外側往後掠、往上捲。"""
    def r_of(x):
        return min(1.0, max(0.0, (abs(x) - 0.22) / (FW_SPAN - 0.22)))

    def chord(x):
        r = r_of(x)
        return c * (1.0 - 0.18 * r)

    def pos(x):
        r = r_of(x)
        lift = (0.015 + 0.045 * k) * r ** 3  # 外側上捲，越上層捲越多
        return yl - 0.10 * r * r - 0.012 * k * r, z + lift

    def angle(x):
        r = r_of(x)
        return math.radians(aoa * (0.75 + 0.45 * (1 - r) ** 2))

    return chord, pos, angle


def front_wing(m):
    parts, painted = [], []
    for k, (yl, z, c, aoa) in enumerate(FW_ELEMENTS):
        chord, pos, angle = _fw_shape(k, yl, z, c, aoa)
        for side in (np.linspace(0.22, FW_SPAN, 24), np.linspace(-FW_SPAN, -0.22, 24)):
            # 上面兩片上漆（色塊由著色器決定），下面兩片碳纖維
            (painted if k >= 2 else parts).append(geom.wing(side, chord, pos, angle, thickness=0.085, camber=0.055,
                                                            n=26))
    # 鼻錐下方的中段（標準中性翼段）
    parts.append(geom.wing(np.linspace(-0.22, 0.22, 6), lambda x: 0.30, lambda x: (3.14, 0.075),
                           lambda x: math.radians(2), thickness=0.07, camber=0.0, n=26))
    obj = make("FrontWing", geom.merge(*parts), [m["carbon"]])
    make("FrontWingFlaps", geom.merge(*painted), [m["primary"]])

    # 端板：外形是一片有弧度的板子，上緣往內捲接住上層翼片；底部有往外的腳板
    ep = []
    for sx in (1, -1):
        secs = []
        for y in np.linspace(3.18, 2.42, 20):
            t = (3.18 - y) / 0.76
            zb = 0.035 + 0.02 * t
            zt = 0.11 + 0.26 * math.sin(min(1.0, t * 1.15) * math.pi / 2) ** 1.4 - 0.05 * max(0.0, t - 0.85) / 0.15
            x = (FW_SPAN + 0.004 + 0.012 * math.sin(t * math.pi)) * sx  # 微微外凸
            secs.append([(x - 0.005, y, zb), (x + 0.005, y, zb), (x + 0.005, y, zt), (x - 0.005, y, zt)])
        ep.append(geom.loft(secs))
        # 腳板
        ep.append(geom.loft([
            [(FW_SPAN * sx, 3.16, 0.035), (FW_SPAN * sx + 0.06 * sx, 3.12, 0.035),
             (FW_SPAN * sx + 0.06 * sx, 3.12, 0.045), (FW_SPAN * sx, 3.16, 0.045)],
            [(FW_SPAN * sx, 2.50, 0.05), (FW_SPAN * sx + 0.05 * sx, 2.55, 0.05),
             (FW_SPAN * sx + 0.05 * sx, 2.55, 0.06), (FW_SPAN * sx, 2.50, 0.06)],
        ]))
    make("FrontEndplates", geom.merge(*ep), [m["carbon"]], smooth=False)

    # 鼻錐到主翼的支架（翼型截面）
    pylons = [geom.tube([(0.07 * sx, 3.02, 0.17), (0.075 * sx, 2.98, 0.10)], 0.018, 10, flatten=0.3)
              for sx in (1, -1)]
    make("NosePylons", geom.merge(*pylons), [m["carbon"]])
    return obj


RW_SPAN = 0.50


def rear_wing(m):
    span = np.linspace(-RW_SPAN, RW_SPAN, 28)
    # 主翼：中段略低（湯匙形）
    main = geom.wing(span, lambda x: 0.36 - 0.04 * (x / RW_SPAN) ** 2,
                     lambda x: (-2.06, 0.80 + 0.035 * (x / RW_SPAN) ** 2), lambda x: math.radians(8),
                     thickness=0.10, camber=0.07, n=26)
    # 下層翼片（beam wing）兩片
    beam1 = geom.wing(np.linspace(-0.46, 0.46, 20), lambda x: 0.16, lambda x: (-1.98, 0.40),
                      lambda x: math.radians(6), thickness=0.10, camber=0.05, n=22)
    beam2 = geom.wing(np.linspace(-0.46, 0.46, 20), lambda x: 0.12, lambda x: (-2.10, 0.455),
                      lambda x: math.radians(22), thickness=0.10, camber=0.05, n=22)
    make("RearWingMain", geom.merge(main, beam1, beam2), [m["carbon"]])

    # 端板：前緣圓弧、上緣往內捲到翼尖，下緣接到擴散器側
    ep = []
    for sx in (1, -1):
        secs, top = [], []
        for y in np.linspace(-2.00, -2.52, 22):
            t = (-2.00 - y) / 0.52
            zt = 0.90 + 0.11 * math.sin(min(1.0, t * 1.4) * math.pi / 2) - 0.06 * max(0.0, t - 0.8) / 0.2
            zb = 0.72 - 0.10 * t
            x = (RW_SPAN + 0.008) * sx
            secs.append([(x - 0.006, y, zb), (x + 0.006, y, zb), (x + 0.006, y, zt), (x - 0.006, y, zt)])
            top.append((x - 0.012 * sx, y, zt))
        ep.append(geom.loft(secs))
        ep.append(geom.tube(top, 0.014, 10, flatten=0.5))  # 上緣往內捲的圓邊
    make("RearEndplates", geom.merge(*ep), [m["primary"]], smooth=False)

    # 天鵝頸支柱（兩支，掛在主翼下方）
    necks = [geom.tube([(0.06 * sx, -1.80, 0.44), (0.06 * sx, -1.98, 0.66), (0.06 * sx, -2.14, 0.84),
                        (0.06 * sx, -2.20, 0.87)], 0.016, 10, flatten=0.35) for sx in (1, -1)]
    make("SwanNeck", geom.merge(*necks), [m["carbon"]])
    # DRS 致動器外殼（主翼與翼片之間的中央小罩）
    make("DRSActuator", geom.tube([(0, -2.20, 0.90), (0, -2.30, 0.955), (0, -2.36, 0.97)], [0.012, 0.022, 0.01], 12,
                                  flatten=0.6), [m["carbon"]])

    # DRS 活動翼片：原點放在轉軸（翼片前緣）
    flap = geom.wing(np.linspace(-RW_SPAN + 0.01, RW_SPAN - 0.01, 28), lambda x: 0.21,
                     lambda x: (0.0, 0.035 * (x / RW_SPAN) ** 2), lambda x: math.radians(28),
                     thickness=0.09, camber=0.06, n=26)
    obj = make("DRS_Flap", flap, [m["carbon"], m["primary"]])
    obj.location = (0.0, -2.30, 0.92)
    assign_by(obj, lambda c, n: 1 if n.z > 0.5 and abs(c[0]) < 0.45 else None)

    # 雨燈與後防撞結構
    make("RearCrash", geom.tube([(0, -1.95, 0.30), (0, -2.15, 0.31)], [0.06, 0.05], 16), [m["carbon"]])
    make("RainLight", geom.box(0, -2.165, 0.31, 0.10, 0.02, 0.05), [m["light"]], smooth=False)
    return obj


def build(m):
    """回傳 [前翼, DRS_Flap]。m 需要 carbon、primary、light。"""
    return [front_wing(m), rear_wing(m)]
