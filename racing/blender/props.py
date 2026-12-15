"""賽道周邊設施：可重複擺放的模板（Prop_*，網頁端用 InstancedMesh 沿賽道擺放）與大型建築。

模板：原點在地面中心，+Y 朝向賽道，+Z 向上（Blender 座標）。尺寸寫在 SIZES，網頁端用來算間距。
大型建築：Grandstand_0..2（鋼構、屋頂、8 排座位；觀眾位置另外輸出給網頁端畫立體觀眾）、
PitComplex（12 間車庫）、TimingTower（10 格名次螢幕）、Arch（跨越賽道的拱門）。
需要由網頁端貼上即時內容的面，UV 鋪滿 0–1：AdBoard、DistanceBoard、LightPanel、TowerScreen、ArchBanner。
"""
import math

import numpy as np

import geom
from common import material, mesh_object

# 長（沿賽道）× 寬（往賽道）× 高，公尺
SIZES = {
    "Prop_Billboard": (6.0, 0.3, 1.2),
    "Prop_MarshalPost": (2.5, 2.0, 3.0),
    "Prop_TyreStack": (2.0, 0.8, 1.0),
    "Prop_TecPro": (1.5, 1.0, 1.1),
    "Prop_FencePanel": (4.0, 0.6, 4.0),
    "Prop_CameraTower": (2.0, 2.0, 8.0),
    "Prop_DistanceBoard": (0.9, 0.1, 1.6),
    "Prop_LightPanel": (0.8, 0.2, 1.2),
    "Prop_SausageKerb": (3.0, 0.5, 0.15),
}

GS_ROWS, GS_DEPTH, GS_RISE, GS_BASE, GS_LEN = 8, 0.85, 0.42, 1.6, 70.0
QUAD_UV = ((0, 0), (1, 0), (1, 1), (0, 1))


def mats():
    return {
        "gantry": material("Gantry", (0.15, 0.15, 0.17), 0.8, 0.35),
        "metal": material("Metal", (0.5, 0.5, 0.52), 1.0, 0.4),
        "concrete": material("Concrete", (0.6, 0.6, 0.58), 0, 0.85, tex="concrete"),
        "white": material("BuildingWhite", (0.8, 0.8, 0.8), 0, 0.5),
        "glass": material("Glass", (0.03, 0.05, 0.07), 0.9, 0.05),
        "roof": material("Roof", (0.85, 0.86, 0.88), 0.6, 0.35),
        "fence": material("Fence", (0.5, 0.5, 0.5), 0.8, 0.4, alpha=0.5),
        "tyre": material("Tyre", (0.05, 0.05, 0.05), 0, 0.8, tex="rubber"),
        "tyrewall": material("TyreWall", (0.7, 0.1, 0.1), 0, 0.7, tex="tyrewall"),
        "black": material("Black_Matte", (0.02, 0.02, 0.02), 0, 0.75),
        "ad": material("AdBoard", (0.9, 0.9, 0.9), 0, 0.6),
        "dist": material("DistanceBoard", (0.95, 0.95, 0.95), 0, 0.6),
        "panel": material("LightPanel", (0.02, 0.02, 0.02), 0, 0.4, emission=(0.1, 0.9, 0.2)),
        "orange": material("MarshalOrange", (0.95, 0.4, 0.05), 0, 0.6),
        "tecpro": material("TecProBlue", (0.05, 0.2, 0.6), 0, 0.55),
        "kerb_y": material("KerbYellow", (0.95, 0.78, 0.05), 0, 0.55),
        "seat": material("Seat", (0.1, 0.25, 0.6), 0, 0.6),
        "garage": material("GarageLight", (0.85, 0.87, 0.9), 0, 0.5, emission=(0.9, 0.92, 1.0)),
        "floor": material("GarageFloor", (0.35, 0.36, 0.38), 0, 0.4),
        "screen": material("TowerScreen", (0.02, 0.02, 0.03), 0, 0.3, emission=(0.2, 0.2, 0.25)),
        "banner": material("ArchBanner", (0.9, 0.9, 0.9), 0, 0.6),
    }


def _box_uv(pts):
    """依面的主要法線方向做平面投影（1 單位 = 1 公尺）。"""
    a, b, c = (np.asarray(p, float) for p in pts[:3])
    n = np.abs(np.cross(b - a, c - a))
    ax = int(np.argmax(n))
    keep = [k for k in range(3) if k != ax]
    return [(float(p[keep[0]]), float(p[keep[1]])) for p in pts]


class Builder:
    """累積 (頂點, 面, 材質, UV)，最後建成一個物件。"""

    def __init__(self, mat_list):
        self.mats = list(mat_list)
        self.v, self.f, self.fm, self.uv = [], [], [], []

    def add(self, part, mi=0, uv=None):
        v, f = part
        o = len(self.v)
        self.v += [tuple(map(float, p)) for p in v]
        for k, face in enumerate(f):
            self.f.append(tuple(i + o for i in face))
            self.fm.append(mi)
            self.uv.append(uv[k] if uv is not None else _box_uv([v[i] for i in face]))

    def quad(self, p0, p1, p2, p3, mi, uv=QUAD_UV):
        """p0..p3 逆時針（從正面看）：左下、右下、右上、左上。"""
        self.add(([p0, p1, p2, p3], [(0, 1, 2, 3)]), mi, [uv])

    def box(self, cx, cy, cz, sx, sy, sz, mi=0):
        self.add(geom.box(cx, cy, cz, sx, sy, sz), mi)

    def transform(self, fn):
        self.v = [tuple(map(float, fn(np.asarray(p)))) for p in self.v]

    def build(self, name, location=None, smooth=False):
        obj = mesh_object(name, self.v, self.f, mats=self.mats, face_mats=self.fm, uvs=self.uv, smooth=smooth)
        if location is not None:
            obj.location = location
        return obj


def _cyl(cx, cy, z0, z1, r, sides=10, cap_top=True):
    ring = lambda z: [(cx + r * math.cos(2 * math.pi * k / sides), cy + r * math.sin(2 * math.pi * k / sides), z)  # noqa: E731
                      for k in range(sides)]
    v = ring(z0) + ring(z1)
    f = [(k, (k + 1) % sides, sides + (k + 1) % sides, sides + k) for k in range(sides)]
    if cap_top:
        v.append((cx, cy, z1))
        c = len(v) - 1
        f += [(sides + k, sides + (k + 1) % sides, c) for k in range(sides)]
    return v, f


# ---------------------------------------------------------------- 模板
def billboard(m, loc):
    b = Builder([m["gantry"], m["ad"]])
    for x in (-2.6, 2.6):
        b.box(x, 0, 0.15, 0.08, 0.08, 0.3)
        b.box(x, -0.05, 0.02, 0.1, 0.3, 0.04)
    b.box(0, -0.01, 0.75, 6.0, 0.1, 0.9)
    b.quad((-2.97, 0.041, 0.32), (2.97, 0.041, 0.32), (2.97, 0.041, 1.18), (-2.97, 0.041, 1.18), 1)
    return b.build("Prop_Billboard", loc)


def marshal_post(m, loc):
    b = Builder([m["concrete"], m["orange"], m["glass"], m["roof"], m["metal"]])
    b.box(0, 0, 0.15, 2.5, 2.0, 0.3, 0)
    b.box(0, -0.25, 0.3 + 0.55, 1.6, 1.3, 1.1, 1)        # 下半部橘色
    b.box(0, -0.25, 1.4 + 0.5, 1.6, 1.3, 1.0, 2)         # 上半部玻璃
    b.box(0, -0.1, 2.94, 2.5, 2.0, 0.12, 3)              # 屋頂
    for x in (-1.15, 1.15):
        b.add(_cyl(x, 0.9, 0.3, 2.9, 0.04, 6, False), 4)
    b.add(_cyl(0.9, 0.85, 0.3, 1.3, 0.025, 6), 4)       # 旗架
    return b.build("Prop_MarshalPost", loc)


def tyre_stack(m, loc):
    b = Builder([m["tyre"], m["tyrewall"]])
    for x in (-0.66, 0.0, 0.66):
        for k in range(4):
            b.add(_cyl(x, -0.05, k * 0.24, k * 0.24 + 0.235, 0.32, 10, k == 3), 0)
    b.box(0, 0.30, 0.5, 2.0, 0.04, 1.0, 1)               # 前方的輸送帶
    return b.build("Prop_TyreStack", loc)


def tecpro(m, loc):
    b = Builder([m["tecpro"], m["white"]])
    prof = [(-0.5, 0.0), (0.5, 0.0), (0.5, 0.95), (0.4, 1.1), (-0.4, 1.1), (-0.5, 0.95)]
    secs = [[(x, y, z) for y, z in prof] for x in (-0.73, 0.73)]
    b.add(geom.loft(secs), 0)
    b.box(0, 0.0, 0.62, 1.46, 1.02, 0.14, 1)
    return b.build("Prop_TecPro", loc)


def fence_panel(m, loc):
    b = Builder([m["metal"], m["fence"]])
    b.add(geom.tube([(-2.0, 0, 0), (-2.0, 0, 3.6), (-2.0, 0.5, 4.2)], 0.06, 6), 0)
    uv = lambda p: (p[0] / 3.0 + 0.7, p[2] / 3.0)  # noqa: E731
    lo = [(-2, 0, 0), (2, 0, 0), (2, 0, 3.6), (-2, 0, 3.6)]
    hi = [(-2, 0, 3.6), (2, 0, 3.6), (2, 0.5, 4.2), (-2, 0.5, 4.2)]
    for q in (lo, hi):
        b.quad(*q, 1, uv=[uv(p) for p in q])
    for z in (1.0, 2.2, 3.4):
        b.box(0, -0.02, z, 4.0, 0.015, 0.015, 0)
    return b.build("Prop_FencePanel", loc)


def camera_tower(m, loc):
    b = Builder([m["gantry"], m["metal"], m["black"]])
    for x in (-0.9, 0.9):
        for y in (-0.9, 0.9):
            b.add(_cyl(x, y, 0, 7.0, 0.05, 6, False), 0)
    for z in (1.75, 3.5, 5.25):
        b.box(0, 0.9, z, 1.8, 0.04, 0.04, 0)
        b.box(0, -0.9, z, 1.8, 0.04, 0.04, 0)
        b.box(0.9, 0, z, 0.04, 1.8, 0.04, 0)
        b.box(-0.9, 0, z, 0.04, 1.8, 0.04, 0)
    b.box(0, 0, 7.05, 2.0, 2.0, 0.12, 1)
    for s in (-1, 1):
        b.box(0, s * 0.98, 7.55, 2.0, 0.04, 0.04, 1)
        b.box(s * 0.98, 0, 7.55, 0.04, 2.0, 0.04, 1)
    b.box(0, 0.2, 7.45, 0.3, 0.55, 0.35, 2)              # 攝影機
    b.add(geom.tube([(0, 0.47, 7.5), (0, 0.75, 7.5)], 0.09, 10), 2)
    b.add(_cyl(0, 0.2, 7.1, 7.28, 0.12, 8), 1)          # 雲台
    return b.build("Prop_CameraTower", loc)


def distance_board(m, loc):
    b = Builder([m["gantry"], m["dist"]])
    b.box(0, -0.02, 0.5, 0.1, 0.06, 1.0, 0)
    b.box(0, -0.02, 1.25, 0.9, 0.04, 0.7, 0)
    b.quad((-0.44, 0.001, 0.91), (0.44, 0.001, 0.91), (0.44, 0.001, 1.59), (-0.44, 0.001, 1.59), 1)
    return b.build("Prop_DistanceBoard", loc)


def light_panel(m, loc):
    b = Builder([m["gantry"], m["panel"]])
    b.box(0, -0.05, 0.3, 0.08, 0.08, 0.6, 0)
    b.box(0, -0.03, 0.9, 0.8, 0.14, 0.6, 0)
    b.quad((-0.36, 0.041, 0.64), (0.36, 0.041, 0.64), (0.36, 0.041, 1.16), (-0.36, 0.041, 1.16), 1)
    return b.build("Prop_LightPanel", loc)


def sausage_kerb(m, loc):
    b = Builder([m["kerb_y"]])
    secs = []
    for x in np.linspace(-1.5, 1.5, 13):
        taper = min(1.0, (1.5 - abs(x)) / 0.4)          # 兩端做成斜坡
        h = 0.15 * max(0.05, taper)
        ring = [(x, 0.25 * math.cos(a), h * math.sin(a)) for a in np.linspace(0, math.pi, 9)]
        secs.append(ring)
    b.add(geom.loft(secs, closed=False), 0)
    return b.build("Prop_SausageKerb", loc, smooth=True)


TEMPLATE_FNS = [billboard, marshal_post, tyre_stack, tecpro, fence_panel, camera_tower, distance_board, light_panel,
                sausage_kerb]


def build_templates():
    """模板放在地底下（網頁端讀出幾何後移除；Unity 端看不到）。"""
    m = mats()
    return [fn(m, (k * 12.0, 0.0, -60.0)) for k, fn in enumerate(TEMPLATE_FNS)]


# ---------------------------------------------------------------- 大型建築
def _placer(origin, along, toward):
    """區域座標 (x 沿長邊, y 朝賽道, z 上) → 世界座標。along × toward 必須 = 上，面的方向才不會反。"""
    up = np.array([0.0, 0.0, 1.0])
    o, a, t = (np.asarray(v, float) for v in (origin, along, toward))
    return lambda p: o + a * p[0] + t * p[1] + up * p[2]


def grandstand(m, name, origin, along, toward, rng, seat_mat):
    """8 排看台：前緣在 y = 0，往後（y 負）逐排升高。回傳觀眾位置（世界座標 + 面向角度）。"""
    b = Builder([m["concrete"], seat_mat, m["gantry"], m["roof"], m["white"], m["ad"]])
    L = GS_LEN
    back = -GS_ROWS * GS_DEPTH
    top = GS_BASE + GS_ROWS * GS_RISE
    for k in range(GS_ROWS):
        y0 = -k * GS_DEPTH
        z = GS_BASE + k * GS_RISE
        b.box(0, y0 - GS_DEPTH / 2, z / 2, L, GS_DEPTH, z, 0)                         # 階梯
        b.box(0, y0 - GS_DEPTH + 0.18, z + 0.22, L - 0.4, 0.12, 0.44, 1)              # 椅背
        b.box(0, y0 - GS_DEPTH + 0.45, z + 0.2, L - 0.4, 0.4, 0.06, 1)                # 椅面
    for ax in (-L / 4, 0, L / 4):                                                      # 走道（白色）
        for k in range(GS_ROWS):
            b.box(ax, -k * GS_DEPTH - GS_DEPTH / 2, GS_BASE + k * GS_RISE + 0.01, 1.2, GS_DEPTH, 0.03, 4)
    b.box(0, 0.1, (GS_BASE + 1.0) / 2, L, 0.2, GS_BASE + 1.0, 0)                       # 前方矮牆
    b.quad((-L / 2, 0.201, GS_BASE - 0.55), (L / 2, 0.201, GS_BASE - 0.55), (L / 2, 0.201, GS_BASE + 0.35),
           (-L / 2, 0.201, GS_BASE + 0.35), 5, uv=((0, 0), (L / 6, 0), (L / 6, 1), (0, 1)))  # 廣告橫幅
    roof_z = top + 3.6
    b.box(0, back - 0.15, roof_z / 2, L + 0.4, 0.3, roof_z, 0)                         # 後牆
    for sx in (-1, 1):                                                                 # 兩側牆
        b.box(sx * (L / 2 + 0.1), back / 2, top / 2, 0.2, -back, top, 0)
    # 懸臂屋頂：往前微微上揚，下方桁架
    b.add(geom.loft([[(x, back - 0.4, roof_z), (x, 2.0, roof_z + 0.8), (x, 2.0, roof_z + 1.05),
                      (x, back - 0.4, roof_z + 0.25)] for x in (-L / 2 - 1, L / 2 + 1)]), 3)
    for x in np.linspace(-L / 2, L / 2, 8):
        b.add(geom.tube([(x, back - 0.1, 0.0), (x, back - 0.1, roof_z)], 0.18, 8, cap=False), 2)
        b.add(geom.tube([(x, back - 0.1, roof_z - 2.2), (x, 1.8, roof_z + 0.75)], 0.09, 6), 2)
        b.add(geom.tube([(x, back - 0.1, roof_z), (x, 1.8, roof_z + 0.78)], 0.07, 6), 2)
    place = _placer(origin, along, toward)
    b.transform(place)
    b.build(name)
    # 觀眾：每排每 0.6 m 一個位置，避開走道，約八成有人
    yaw = math.atan2(toward[1], toward[0])
    crowd = []
    for k in range(GS_ROWS):
        for x in np.arange(-L / 2 + 0.6, L / 2 - 0.5, 0.6):
            if min(abs(x - a) for a in (-L / 4, 0, L / 4)) < 0.8 or rng.random() > 0.8:
                continue
            p = place((x + rng.uniform(-0.08, 0.08), -k * GS_DEPTH - GS_DEPTH + 0.45, GS_BASE + k * GS_RISE + 0.23))
            crowd.append([float(p[0]), float(p[1]), float(p[2]), float(yaw + rng.uniform(-0.25, 0.25)),
                          float(rng.integers(0, 8))])
    return crowd


def pit_complex(m, origin, along, toward):
    """12 間車庫：門口朝賽道（y 正），車庫內有燈光材質，二樓玻璃帷幕，屋頂外伸。"""
    b = Builder([m["white"], m["garage"], m["floor"], m["glass"], m["roof"], m["concrete"]])
    L, n_gar, depth, door_h = 220.0, 12, 6.0, 4.2
    pitch = L / n_gar
    for g in range(n_gar + 1):                                                         # 車庫之間的柱子
        b.box(-L / 2 + g * pitch, -depth / 2, 2.5, 1.4, depth, 5.0, 0)
    for g in range(n_gar):
        x0, x1 = -L / 2 + g * pitch + 0.7, -L / 2 + (g + 1) * pitch - 0.7
        b.quad((x0, -depth, 0.02), (x1, -depth, 0.02), (x1, -depth, door_h), (x0, -depth, door_h), 1)       # 後牆燈箱
        b.quad((x0, 0, 0.02), (x1, 0, 0.02), (x1, -depth, 0.02), (x0, -depth, 0.02), 2,
               uv=((0, 0), (x1 - x0, 0), (x1 - x0, depth), (0, depth)))                                     # 地板
        b.quad((x0, -depth, door_h), (x1, -depth, door_h), (x1, 0, door_h), (x0, 0, door_h), 1)             # 天花板燈
        b.box((x0 + x1) / 2, -0.25, (door_h + 5.0) / 2, x1 - x0, 0.5, 5.0 - door_h, 0)                     # 門楣
    b.box(0, -depth - 6.0, 2.5, L, 12.0, 5.0, 5)                                        # 後棟
    b.box(0, -10.0, 7.0, L, 16.0, 4.0, 3)                                               # 二樓玻璃
    b.box(0, -10.0, 5.1, L + 1, 17.0, 0.2, 0)                                           # 樓板
    b.box(0, -8.5, 9.3, L + 4, 21.0, 0.6, 4)                                            # 屋頂外伸
    b.transform(_placer(origin, along, toward))
    return b.build("PitComplex")


def timing_tower(m, origin, along, toward):
    b = Builder([m["gantry"], m["screen"], m["white"]])
    b.box(0, -1.2, 11.0, 2.0, 2.0, 22.0, 0)
    b.box(0, -0.2, 14.0, 3.4, 0.4, 12.6, 0)
    b.quad((-1.6, 0.001, 8.0), (1.6, 0.001, 8.0), (1.6, 0.001, 20.0), (-1.6, 0.001, 20.0), 1)
    b.box(0, -0.2, 21.2, 3.4, 0.5, 1.6, 2)                                              # 頂部標誌
    b.transform(_placer(origin, along, toward))
    return b.build("TimingTower")


def arch(m, left_foot, right_foot, along):
    """跨越賽道的拱門：兩根柱子在護牆外，橫樑上兩面都有橫幅（朝來車方向與離去方向）。"""
    b = Builder([m["gantry"], m["banner"], m["white"]])
    L = np.asarray(left_foot, float)
    R = np.asarray(right_foot, float)
    span = R - L
    width = float(np.linalg.norm(span))
    side = span / width  # 指向右側：右 × 前 = 上，面的方向才正確
    a = np.asarray(along, float)
    up = np.array([0.0, 0.0, 1.0])
    base_z = max(L[2], R[2])
    mid = (L + R) / 2
    mid[2] = base_z
    # 區域座標：x 沿橫樑（左 → 右）、y 沿賽道方向、z 上
    place = lambda p: mid + side * p[0] + a * p[1] + up * p[2]  # noqa: E731
    for sx, foot in ((-1, L), (1, R)):
        drop = base_z - foot[2]  # 低的那一側柱子往下延伸到地面
        b.box(sx * width / 2, 0, (10.5 - drop) / 2, 2.0, 2.0, 10.5 + drop, 2)
    b.box(0, 0, 9.0, width + 2.0, 1.6, 3.0, 0)
    hw = width / 2 - 1.0
    for s in (-1, 1):  # s = −1：朝來車（−y），s = 1：朝離去方向
        y = s * 0.801
        if s < 0:
            b.quad((-hw, y, 7.7), (hw, y, 7.7), (hw, y, 10.3), (-hw, y, 10.3), 1)
        else:
            b.quad((hw, y, 7.7), (-hw, y, 7.7), (-hw, y, 10.3), (hw, y, 10.3), 1)
    b.transform(place)
    return b.build("Arch")
