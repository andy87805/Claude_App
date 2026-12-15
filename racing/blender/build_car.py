"""程序化建模一台現代開輪式方程式賽車（原創設計 "AF-26"），匯出 FBX 給 Unity。

    blender -b -P racing/blender/build_car.py

座標（Blender）：X = 右、Y = 車頭方向、Z = 上，地面 z = 0，單位公尺。
物件命名是 Unity 端 ApexSceneBuilder 的約定：
    Body                 車身（所有不動的零件合併）
    Wheel_FL/FR/RL/RR    車輪（原點在輪轂中心，會旋轉）
    Caliper_FL/...       卡鉗（跟著轉向，不跟著輪子轉）
    DRS_Flap             尾翼活動翼片（原點在轉軸）
    SteeringWheel        方向盤
材質名稱也會在 Unity 端對應到 URP 材質（Paint_Primary 等可換隊伍顏色）。
"""
import math
import os
import sys

import bpy  # 先載入 bpy（以 Python 模組執行時 bmesh 由它提供）
import bmesh  # noqa: E402
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import geom  # noqa: E402
from common import OUT_MODELS, export_fbx, material, mesh_object, reset_scene  # noqa: E402
from car_common import assign_by, bake, join, make  # noqa: E402
import car_body  # noqa: E402

# ---------------------------------------------------------------- 尺寸（接近現代規格）
WHEEL_R = 0.36          # 18 吋輪圈 + 低扁平比輪胎，外徑約 720 mm
RIM_R = 0.229
FRONT_W, REAR_W = 0.30, 0.40   # 胎寬
FRONT_Y, REAR_Y = 1.80, -1.80  # 軸距 3.6 m
FRONT_TRACK, REAR_TRACK = 0.80, 0.78  # 輪胎中心到中線的距離


def mats():
    return {
        "primary": material("Paint_Primary", (0.015, 0.045, 0.16), 0.35, 0.3, clearcoat=1.0),
        "accent": material("Paint_Accent", (1.0, 0.32, 0.02), 0.2, 0.32, clearcoat=1.0),
        "white": material("Paint_White", (0.85, 0.85, 0.85), 0.0, 0.35, clearcoat=1.0),
        "carbon": material("Carbon", (0.025, 0.025, 0.03), 0.0, 0.38, tex="carbon"),
        "matte": material("Black_Matte", (0.015, 0.015, 0.015), 0.0, 0.7),
        "inlet": material("Inlet_Dark", (0.0, 0.0, 0.0), 0.0, 0.9),
        "tyre": material("Tyre", (0.035, 0.035, 0.035), 0.0, 0.75, tex="rubber"),
        "band": material("TyreBand", (0.9, 0.05, 0.05), 0.0, 0.6),
        "rim": material("Rim", (0.05, 0.05, 0.055), 0.9, 0.35),
        "disc": material("BrakeDisc", (0.12, 0.11, 0.10), 0.3, 0.6),
        "caliper": material("Caliper", (0.6, 0.6, 0.62), 0.9, 0.3),
        "metal": material("Metal", (0.7, 0.7, 0.72), 1.0, 0.25),
        "helmet": material("Helmet", (0.95, 0.85, 0.05), 0.1, 0.2, clearcoat=1.0),
        "visor": material("Visor", (0.01, 0.01, 0.015), 0.8, 0.05),
        "light": material("RainLight", (0.3, 0.0, 0.0), 0.0, 0.3, emission=(1.0, 0.02, 0.02)),
        "tcam": material("TCam", (1.0, 0.85, 0.0), 0.0, 0.4),
    }


def front_wing(m):
    parts = []
    # 四片主翼，越後面越高、攻角越大；中段 (|x|<0.25) 為標準中性段
    elements = [  # (前緣 y, z, 弦長, 攻角°)
        (3.42, 0.085, 0.28, 2),
        (3.18, 0.125, 0.20, 14),
        (3.01, 0.175, 0.16, 26),
        (2.88, 0.230, 0.13, 38),
    ]
    span = np.concatenate([np.linspace(-1.0, -0.25, 10), np.linspace(0.25, 1.0, 10)])
    for k, (yl, z, c, aoa) in enumerate(elements):
        for side in (span[:10], span[10:]):
            def pos(x, yl=yl, z=z, k=k):
                r = (abs(x) - 0.25) / 0.75
                # 往外側翼片稍微後掠、抬高
                return yl - 0.12 * r * r + 0.01 * k * r, z + 0.05 * r * r * (k / 3)

            def chord(x, c=c):
                r = (abs(x) - 0.25) / 0.75
                return c * (1.0 - 0.25 * r)

            def angle(x, aoa=aoa):
                r = (abs(x) - 0.25) / 0.75
                return math.radians(aoa * (0.6 + 0.4 * (1 - r)))

            parts.append(geom.wing(side, chord, pos, angle, thickness=0.09, camber=0.05))
    # 中段
    parts.append(geom.wing(np.linspace(-0.25, 0.25, 4), lambda x: 0.30, lambda x: (3.42, 0.085),
                           lambda x: math.radians(1), thickness=0.07, camber=0.0))
    obj = make("FrontWing", geom.merge(*parts), [m["carbon"], m["accent"]], subsurf=0)
    # 端板
    ep = []
    for sx in (1, -1):
        x = 1.0 * sx
        ep.append(geom.loft([
            [(x - 0.006, 3.45, 0.06), (x + 0.006, 3.45, 0.06), (x + 0.006, 3.45, 0.14), (x - 0.006, 3.45, 0.14)],
            [(x - 0.006, 2.88, 0.06), (x + 0.006, 2.88, 0.06), (x + 0.006, 2.88, 0.27), (x - 0.006, 2.88, 0.27)],
        ]))
    make("FrontEndplates", geom.merge(*ep), [m["carbon"]], smooth=False)
    # 鼻錐到前翼的支架
    pylon = []
    for sx in (1, -1):
        pylon.append(geom.box(0.09 * sx, 3.2, 0.13, 0.012, 0.3, 0.1))
    make("NosePylons", geom.merge(*pylon), [m["carbon"]], smooth=False)
    return obj


def rear_wing(m):
    span = np.linspace(-0.50, 0.50, 12)
    main = geom.wing(span, lambda x: 0.36, lambda x: (-2.05, 0.82 - 0.02 * (x / 0.5) ** 2),
                     lambda x: math.radians(8), thickness=0.10, camber=0.07)
    beam = geom.wing(span, lambda x: 0.18, lambda x: (-1.95, 0.40), lambda x: math.radians(10),
                     thickness=0.10, camber=0.05)
    make("RearWingMain", geom.merge(main, beam), [m["carbon"]])
    # 端板：有弧度的側板 + 強調色上緣
    ep = []
    for sx in (1, -1):
        x = 0.51 * sx
        sec = []
        for y in np.linspace(-1.90, -2.50, 8):
            zt = 1.00 - 0.06 * ((y + 2.2) / 0.3) ** 2
            zb = 0.55 + 0.25 * ((y + 1.90) / -0.6)
            sec.append([(x - 0.007, y, zb), (x + 0.007, y, zb), (x + 0.007, y, zt), (x - 0.007, y, zt)])
        ep.append(geom.loft(sec))
    make("RearEndplates", geom.merge(*ep), [m["primary"]], smooth=False)
    # 天鵝頸支柱
    neck = geom.tube([(0, -1.75, 0.45), (0, -1.95, 0.70), (0, -2.15, 0.92), (0, -2.22, 0.95)], 0.018, 8,
                     flatten=0.35)
    make("SwanNeck", neck, [m["carbon"]])
    # DRS 活動翼片：原點放在轉軸（翼片前緣）
    flap = geom.wing(span, lambda x: 0.21, lambda x: (0.0, 0.0), lambda x: math.radians(28),
                     thickness=0.09, camber=0.06)
    obj = make("DRS_Flap", flap, [m["carbon"], m["accent"]])
    obj.location = (0.0, -2.30, 0.92)
    assign_by(obj, lambda c, n: 1 if n.z > 0.5 and abs(c[0]) < 0.45 else None)
    # 雨燈
    make("RainLight", geom.box(0, -2.18, 0.34, 0.12, 0.02, 0.06), [m["light"]], smooth=False)
    return obj


def halo(m):
    pts = []
    # 中央支柱 → 環形 → 兩側後方固定點
    pts_center = [(0, 1.27, 0.62), (0, 1.20, 0.80), (0, 1.08, 0.90)]
    ring = []
    for t in np.linspace(0, 1, 18):
        a = math.pi * t
        ring.append((0.27 * math.sin(a), 1.08 - 0.62 * (1 - math.cos(a)) / 2 - 0.02, 0.90 - 0.04 * t))
    right = pts_center + ring[1:]
    left = [(-x, y, z) for x, y, z in ring[1:]]
    right.append((0.30, 0.38, 0.72))
    left.append((-0.30, 0.38, 0.72))
    parts = [geom.tube(right, 0.022, 12), geom.tube([ring[0]] + left, 0.022, 12)]
    return make("Halo", geom.merge(*parts), [m["primary"]])


def mirrors(m):
    parts = []
    for sx in (1, -1):
        parts.append(geom.tube([(0.30 * sx, 0.95, 0.62), (0.46 * sx, 0.92, 0.72)], 0.008, 6))
        parts.append(geom.box(0.50 * sx, 0.90, 0.73, 0.14, 0.05, 0.06))
    make("Mirrors", geom.merge(*parts), [m["primary"]], smooth=False)
    # 鏡面
    glass = [geom.box(0.50 * sx, 0.873, 0.73, 0.12, 0.004, 0.045) for sx in (1, -1)]
    make("MirrorGlass", geom.merge(*glass), [m["metal"]], smooth=False)


def suspension(m):
    parts = []
    for ay, track, zu, zl in ((FRONT_Y, FRONT_TRACK, 0.46, 0.22), (REAR_Y, REAR_TRACK, 0.48, 0.24)):
        hub_in = track - 0.16
        for sx in (1, -1):
            for z_hub, z_ch, spread in ((zu, zu + 0.06, 0.24), (zl, zl - 0.03, 0.30)):
                for dy in (spread, -spread):
                    parts.append(geom.tube([(0.16 * sx, ay + dy, z_ch), (hub_in * sx, ay, z_hub)], 0.012, 6,
                                           flatten=0.4))
            # 轉向拉桿 / 推桿
            parts.append(geom.tube([(0.17 * sx, ay + 0.08, 0.30), (hub_in * sx, ay + 0.08, 0.30)], 0.01, 6))
            parts.append(geom.tube([(0.16 * sx, ay - 0.05, 0.52), (hub_in * sx, ay - 0.02, 0.24)], 0.011, 6))
            # 立柱
            parts.append(geom.box(hub_in * sx, ay, 0.36, 0.05, 0.10, 0.30))
    return make("Suspension", geom.merge(*parts), [m["carbon"]])


def helmet(m):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=0.125, location=(0, 0.48, 0.76))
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
    return h


def steering_wheel(m):
    sw = make("SteeringWheel", geom.merge(
        geom.box(0, 0, 0, 0.26, 0.04, 0.13),
        geom.box(0.13, 0, 0.02, 0.04, 0.05, 0.12),
        geom.box(-0.13, 0, 0.02, 0.04, 0.05, 0.12),
    ), [m["matte"]], smooth=False)
    screen = make("SteeringScreen", geom.box(0, -0.021, 0.01, 0.1, 0.004, 0.05),
                  [material("Screen", (0.0, 0.05, 0.08), 0.0, 0.1, emission=(0.0, 0.25, 0.35))], smooth=False)
    screen.parent = sw
    sw.location = (0, 0.90, 0.58)
    sw.rotation_euler = (math.radians(-20), 0, 0)
    return sw


# ---------------------------------------------------------------- 車輪
def wheel(m, name, x, y, width):
    sx = 1 if x > 0 else -1
    hw = width / 2
    r, rr = WHEEL_R, RIM_R
    # 輪胎剖面（x 為軸向，從內側到外側）
    prof = [(-hw + 0.01, rr + 0.005), (-hw - 0.005, rr + 0.04), (-hw, r - 0.05), (-hw + 0.03, r - 0.008),
            (-hw + 0.06, r), (hw - 0.06, r), (hw - 0.03, r - 0.008), (hw, r - 0.05),
            (hw + 0.005, rr + 0.04), (hw - 0.01, rr + 0.005)]
    prof = [(px * sx, pr) for px, pr in prof] if sx > 0 else [(px * sx, pr) for px, pr in prof][::-1]
    tyre = geom.revolve_x(prof, 72)
    # 輪圈：外緣 + 內凹輪蓋
    rim_prof = [(-hw * sx, rr + 0.003), (-hw * sx * 0.9, rr - 0.01), (hw * sx * 0.6, rr - 0.02),
                (hw * sx * 0.85, rr - 0.005), (hw * sx * 0.95, rr + 0.004)]
    if sx < 0:
        rim_prof = rim_prof[::-1]
    rim = geom.revolve_x(rim_prof, 48)
    cover_prof = [(hw * sx * 0.80, 0.03), (hw * sx * 0.78, 0.10), (hw * sx * 0.82, rr - 0.02)]
    if sx < 0:
        cover_prof = cover_prof[::-1]
    cover = geom.revolve_x(cover_prof, 48)
    nut = geom.revolve_x([(hw * sx * 0.95, 0.0), (hw * sx * 0.95, 0.03), (hw * sx * 0.80, 0.035)]
                         if sx > 0 else [(hw * sx * 0.80, 0.035), (hw * sx * 0.95, 0.03), (hw * sx * 0.95, 0.0)], 16)
    disc = geom.revolve_x([(-hw * sx * 0.4, 0.09), (-hw * sx * 0.4, 0.17), (-hw * sx * 0.25, 0.17),
                           (-hw * sx * 0.25, 0.09)] if sx > 0 else
                          [(-hw * sx * 0.25, 0.09), (-hw * sx * 0.25, 0.17), (-hw * sx * 0.4, 0.17),
                           (-hw * sx * 0.4, 0.09)], 32)
    # 胎側色環（軟胎紅色）
    band_prof = [(hw * sx * 1.004, r - 0.075), (hw * sx * 1.006, r - 0.055)]
    if sx < 0:
        band_prof = band_prof[::-1]
    band = geom.revolve_x(band_prof, 72)

    v, f = geom.merge(tyre, rim, cover, nut, disc, band)
    counts = [len(tyre[1]), len(rim[1]), len(cover[1]), len(nut[1]), len(disc[1]), len(band[1])]
    mat_idx = [0] * counts[0] + [1] * counts[1] + [1] * counts[2] + [2] * counts[3] + [3] * counts[4] + [4] * counts[5]
    obj = mesh_object(name, v, f, mats=[m["tyre"], m["rim"], m["metal"], m["disc"], m["band"]], face_mats=mat_idx)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bm.to_mesh(obj.data)
    bm.free()
    if hasattr(obj.data, "set_sharp_from_angle"):
        obj.data.set_sharp_from_angle(angle=math.radians(50))
    # 原點放在輪轂中心
    obj.location = (x, y, WHEEL_R)

    # UV：輪胎用圓柱投影，讓橡膠貼圖有東西可貼
    uv = obj.data.uv_layers.new(name="UVMap")
    for poly in obj.data.polygons:
        for li in poly.loop_indices:
            vx, vy, vz = obj.data.vertices[obj.data.loops[li].vertex_index].co
            uv.data[li].uv = (math.atan2(vz, vy) / (2 * math.pi) * 6, vx * 4 + math.hypot(vy, vz) * 2)

    cal = make("Caliper_" + name[-2:], geom.box(-hw * sx * 0.32, -0.14, 0.05, 0.07, 0.07, 0.14), [m["caliper"]],
               smooth=False)
    cal.location = (x, y, WHEEL_R)
    return obj


def build(reset=True):
    if reset:
        reset_scene()
    existing = set(bpy.context.scene.objects)
    m = mats()
    car_body.build(m)
    front_wing(m)
    rear_wing(m)
    halo(m)
    mirrors(m)
    suspension(m)
    helmet(m)
    steering_wheel(m)
    for name, x, y, w in (("Wheel_FL", -FRONT_TRACK, FRONT_Y, FRONT_W), ("Wheel_FR", FRONT_TRACK, FRONT_Y, FRONT_W),
                          ("Wheel_RL", -REAR_TRACK, REAR_Y, REAR_W), ("Wheel_RR", REAR_TRACK, REAR_Y, REAR_W)):
        wheel(m, name, x, y, w)

    keep = {"DRS_Flap", "SteeringWheel", "SteeringScreen"}
    static = [o for o in bpy.context.scene.objects
              if o.type == "MESH" and o not in existing and o.name not in keep
              and not o.name.startswith(("Wheel_", "Caliper_"))]
    body = join(static, "Body")
    # 立方體投影 UV（約 1 單位 = 1 公尺），讓碳纖維紋路比例一致
    for o in (body, bpy.data.objects.get("DRS_Flap"), bpy.data.objects.get("SteeringWheel")):
        if o is None:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.cube_project(cube_size=1.0, scale_to_bounds=False)
        bpy.ops.object.mode_set(mode="OBJECT")
    tris = sum(len(p.vertices) - 2 for o in bpy.context.scene.objects
               if o.type == "MESH" and o not in existing for p in o.data.polygons)
    print(f"[car] objects={len(bpy.context.scene.objects)} triangles≈{tris}")
    return body


if __name__ == "__main__":
    build()
    export_fbx(os.path.join(OUT_MODELS, "FormulaCar.fbx"))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)), "out",
                                                      "FormulaCar.blend"))
