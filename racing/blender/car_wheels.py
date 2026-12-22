"""車輪：低扁平比輪胎（胎壁另有一組 UV 給字樣用）、18 吋輪圈與外側輪蓋、煞車碟；卡鉗＋煞車導風罩（跟著轉向、不跟著輪子轉）。

物件：Wheel_FL/FR/RL/RR（原點在輪轂中心）、Caliper_FL/…（同一個原點）。
UV：
    UVMap        輪胎橡膠紋路（圓柱投影，會重複）
    SidewallUV   只有外側胎壁有效：u = 角度 / 2π、v = (半徑 − 0.235) / (0.36 − 0.235)；其他面 v = −1
"""
import math

import bmesh
import numpy as np

import geom
from car_common import make
from common import mesh_object

WHEEL_R = 0.36
RIM_R = 0.229
SIDEWALL_IN = 0.235  # 胎壁字樣區的內緣半徑
SEG = 160


def _tyre_profile(hw, r, rr):
    """輪胎剖面（x 軸向、由內側到外側）。肩部用圓弧，看起來比較飽滿。"""
    pts = [(-hw + 0.012, rr + 0.004), (-hw - 0.004, rr + 0.03), (-hw - 0.006, rr + 0.06)]
    for a in np.linspace(math.pi, math.pi / 2, 12):  # 內側肩部
        pts.append((-hw + 0.045 + 0.05 * math.cos(a), r - 0.05 + 0.05 * math.sin(a)))
    for a in np.linspace(math.pi / 2, 0, 12)[1:]:  # 外側肩部
        pts.append((hw - 0.045 + 0.05 * math.cos(a), r - 0.05 + 0.05 * math.sin(a)))
    pts += [(hw + 0.006, rr + 0.06), (hw + 0.004, rr + 0.03), (hw - 0.012, rr + 0.004)]
    return pts


def _inward(part, sx):
    """端面（最外側的面）是否朝車內：是的話要反轉。"""
    v, f = part
    a, b, c = (np.array(v[i]) for i in f[-1][:3])
    return np.cross(b - a, c - a)[0] * sx < 0


def wheel(m, name, x, y, width):
    sx = 1 if x > 0 else -1  # 外側方向
    hw = width / 2
    r, rr = WHEEL_R, RIM_R

    def oriented(prof):
        """剖面以「外側 = +x」、由內往外寫。geom.revolve_x 的面朝向是「沿剖面前進方向 × 旋轉方向」，
        剖面往 +x 走時面朝內；所以右輪要反轉順序，左輪鏡射後方向已經反過來，不用再反轉。"""
        p = [(px * sx, pr) for px, pr in prof]
        return p[::-1] if sx > 0 else p

    tyre = geom.revolve_x(oriented(_tyre_profile(hw, r, rr)), SEG)
    rim = geom.revolve_x(oriented([(-hw, rr + 0.003), (-hw * 0.9, rr - 0.012), (hw * 0.55, rr - 0.022),
                                   (hw * 0.86, rr - 0.006), (hw * 0.97, rr + 0.004)]), SEG)
    # 外側輪圈唇邊（接住胎唇，看不到車內側）、碳纖維輪蓋（兩道階差＋中央凹槽）
    lip = geom.revolve_x(oriented([(hw * 0.90, rr + 0.012), (hw * 0.985, rr + 0.004), (hw * 1.0, rr - 0.004), (hw * 0.985, rr - 0.012),
                                   (hw * 0.90, rr - 0.016), (hw * 0.885, rr - 0.024)]), SEG)
    cover = geom.revolve_x(oriented([(hw * 0.885, rr - 0.024), (hw * 0.90, rr - 0.030), (hw * 0.865, rr - 0.055), (hw * 0.80, 0.135),
                                     (hw * 0.785, 0.128), (hw * 0.77, 0.082), (hw * 0.72, 0.074), (hw * 0.70, 0.045)]), SEG)
    # 輪圈螺帽：六角座＋錐形中央孔
    hexr = lambda k: 0.034 + 0.0045 * math.cos(6 * k)  # noqa: E731
    rings = []
    for px, scale in ((0.70, 1.0), (0.93, 1.0), (0.965, 0.90), (0.965, 0.62), (0.86, 0.50), (0.86, 0.02)):
        rings.append([(hw * px * sx, hexr(a) * scale * math.cos(a), hexr(a) * scale * math.sin(a))
                      for a in np.linspace(0, 2 * math.pi, 48, endpoint=False)])
    nut = geom.loft(rings, cap_start=False)
    if _inward(nut, sx):
        nut = (nut[0], [tuple(reversed(fc)) for fc in nut[1]])
    disc = geom.revolve_x(oriented([(-hw * 0.40, 0.09), (-hw * 0.40, 0.17), (-hw * 0.25, 0.17), (-hw * 0.25, 0.09)]),
                          96)
    # 輪蓋上的 10 條放射狀細肋
    ribs = []
    for k in range(10):
        a = 2 * math.pi * k / 10
        ca, sa = math.cos(a), math.sin(a)
        for rad0, rad1 in ((0.090, 0.172),):
            p0 = (hw * 0.775 * sx, rad0 * ca, rad0 * sa)
            p1 = (hw * 0.865 * sx, rad1 * ca, rad1 * sa)
            ribs.append(geom.tube([p0, p1], [0.0035, 0.0055], 10, flatten=0.6))
    ribs = geom.merge(*ribs)

    pieces = [tyre, rim, lip, cover, nut, disc, ribs]
    mats_idx = [0, 1, 1, 2, 3, 4, 2]
    v, f = geom.merge(*pieces)
    face_mats = []
    for piece, mi in zip(pieces, mats_idx):
        face_mats += [mi] * len(piece[1])
    obj = mesh_object(name, v, f, mats=[m["tyre"], m["rim"], m["carbon"], m["metal"], m["disc"]], face_mats=face_mats)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bm.to_mesh(obj.data)
    bm.free()
    if hasattr(obj.data, "set_sharp_from_angle"):
        obj.data.set_sharp_from_angle(angle=math.radians(50))
    obj.location = (x, y, WHEEL_R)

    # UV：橡膠紋路（圓柱投影）＋ 外側胎壁字樣
    me = obj.data
    uv = me.uv_layers.new(name="UVMap")
    sw = me.uv_layers.new(name="SidewallUV")
    n_tyre = len(tyre[1])
    for poly in me.polygons:
        side_ok = poly.index < n_tyre and poly.normal.x * sx > 0.85
        for li in poly.loop_indices:
            vx, vy, vz = me.vertices[me.loops[li].vertex_index].co
            rad = math.hypot(vy, vz)
            ang = math.atan2(vz, vy)
            uv.data[li].uv = (ang / (2 * math.pi) * 6, vx * 4 + rad * 2)
            if side_ok and rad >= SIDEWALL_IN - 1e-4:
                sw.data[li].uv = ((ang / (2 * math.pi)) % 1.0 if sx > 0 else (-ang / (2 * math.pi)) % 1.0,
                                  (rad - SIDEWALL_IN) / (WHEEL_R - SIDEWALL_IN))
            else:
                sw.data[li].uv = (0.0, -1.0)
    uv.active = True
    uv.active_render = True
    # 角度接縫（u 從 1 跳回 0）的面：把小於 0.5 的 u 加 1，避免整圈字樣被壓扁
    for poly in me.polygons:
        us = [sw.data[li].uv[0] for li in poly.loop_indices]
        if max(us) - min(us) > 0.5:
            for li in poly.loop_indices:
                if sw.data[li].uv[0] < 0.5:
                    sw.data[li].uv = (sw.data[li].uv[0] + 1.0, sw.data[li].uv[1])

    caliper(m, name[-2:], x, y, hw, sx, front=name[-2] == "F")
    return obj


def caliper(m, tag, x, y, hw, sx, front):
    """卡鉗＋煞車導風罩（輪內側），原點在輪轂中心。"""
    xin = -sx  # 往車內的方向
    parts = [geom.box(-hw * sx * 0.32, -0.14, 0.05, 0.07, 0.07, 0.14)]
    # 導風罩鼓：輪圈內側到立柱
    drum = geom.revolve_x([(xin * (hw - 0.02), 0.205), (xin * (hw + 0.02), 0.20), (xin * (hw + 0.09), 0.17),
                           (xin * (hw + 0.10), 0.10)] if xin > 0 else
                          [(xin * (hw + 0.10), 0.10), (xin * (hw + 0.09), 0.17), (xin * (hw + 0.02), 0.20),
                           (xin * (hw - 0.02), 0.205)], 32)
    parts.append(drum)
    # 前方下緣的進氣口
    scoop_x = xin * (hw + 0.05)
    parts.append(geom.box(scoop_x, 0.17, -0.11, 0.08, 0.10, 0.07))
    # 上方翼片：前輪 1 片、後輪 3 片疊在一起
    for k in range(1 if front else 3):
        z = 0.21 + 0.035 * k
        parts.append(geom.wing(np.linspace(xin * (hw + 0.10), xin * (hw - 0.01), 4) if xin < 0 else
                               np.linspace(xin * (hw - 0.01), xin * (hw + 0.10), 4),
                               lambda _x, k=k: 0.16 - 0.03 * k, lambda _x, z=z: (0.08 - 0.02 * k, z),
                               lambda _x, k=k: math.radians(10 + 8 * k), thickness=0.10, camber=0.05, n=14))
    obj = make("Caliper_" + tag, geom.merge(*parts), [m["caliper"]], smooth=True)
    # 導風罩是碳纖維、卡鉗本體是金屬色：依離輪轂中心的位置分
    obj.data.materials.append(m["carbon"])
    for poly in obj.data.polygons:
        c = poly.center
        if abs(c.x - (-hw * sx * 0.32)) > 0.05 or c.z > 0.13 or c.z < -0.06:
            poly.material_index = 1
    obj.location = (x, y, WHEEL_R)
    return obj
