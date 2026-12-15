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
import car_aero  # noqa: E402
import car_body  # noqa: E402
import car_detail  # noqa: E402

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
    car_aero.build(m)
    car_detail.build(m)
    for name, x, y, w in (("Wheel_FL", -FRONT_TRACK, FRONT_Y, FRONT_W), ("Wheel_FR", FRONT_TRACK, FRONT_Y, FRONT_W),
                          ("Wheel_RL", -REAR_TRACK, REAR_Y, REAR_W), ("Wheel_RR", REAR_TRACK, REAR_Y, REAR_W)):
        wheel(m, name, x, y, w)

    keep = {"DRS_Flap", "SteeringWheel", "SteeringScreen", "SteeringButtons"}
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
