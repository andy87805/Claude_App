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
import car_cockpit  # noqa: E402
import car_detail  # noqa: E402
import car_wheels  # noqa: E402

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
        "suit": material("Suit", (0.02, 0.03, 0.07), 0.0, 0.9),
        "belt": material("Belt", (0.75, 0.20, 0.02), 0.0, 0.8),
        "foam": material("Foam", (0.03, 0.03, 0.032), 0.0, 0.95),
        "glove": material("Glove", (0.02, 0.022, 0.028), 0.0, 0.85),
        "tcam": material("TCam", (1.0, 0.85, 0.0), 0.0, 0.4),
    }


# ---------------------------------------------------------------- LOD
# 網頁端的調色盤順序（carview.js 的 PALETTE）：簡化版只用一個材質，每個面的 UV 指到調色盤的格子
PALETTE = ["Paint_Primary", "Paint_Accent", "Paint_White", "Helmet", "Black_Matte", "Inlet_Dark", "TCam", "Metal", "Visor",
           "Rim", "BrakeDisc", "TyreBand", "Caliper", "Carbon", "Tyre", "RainLight", "Screen",
           "Suit", "Belt", "Foam", "Glove"]
MID_MAX, LOD_MAX = 45000, 12000


def tri_count(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def decimate(obj, target):
    n = tri_count(obj)
    if n <= target:
        return obj
    mod = obj.modifiers.new("Decimate", "DECIMATE")
    mod.ratio = target / n * 0.97
    mod.use_collapse_triangulate = True
    bake(obj)
    return obj


def duplicate(objs):
    out = []
    for o in objs:
        c = o.copy()
        c.data = o.data.copy()
        c.parent = None
        c.matrix_world = o.matrix_world.copy()
        bpy.context.scene.collection.objects.link(c)
        out.append(c)
    return out


def bake_ao(objs, samples=96, distance=0.55):
    """用 Cycles 把環境遮蔽算進頂點顏色 AO（凹處、零件交界與車底會自然變暗）；網頁端 carview.js 讀取。"""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.world = scene.world or bpy.data.worlds.new("AO")
    scene.world.light_settings.distance = distance
    ground = make("AOGround", geom.box(0, 0, -0.01, 12, 12, 0.02), [material("AOGround")], smooth=False)
    for o in objs:
        attr = o.data.color_attributes.new("AO", "BYTE_COLOR", "POINT")
        o.data.color_attributes.active_color = attr
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    bpy.data.objects.remove(ground)


def make_mid(body):
    """CarMid：靜態車身的減面版（保留材質）。"""
    mid = duplicate([body])[0]
    mid.name = mid.data.name = "CarMid"
    return decimate(mid, MID_MAX)


def make_lod(objs):
    """CarLOD：全部零件合併、減面，只留一個材質；UV 指到調色盤格子（網頁端用隊伍調色盤上色）。"""
    lod = join(duplicate(objs), "CarLOD")
    me = lod.data
    names = [(mt.name.split(".")[0] if mt else "") for mt in me.materials]
    for nm in [u.name for u in me.uv_layers if not u.name.startswith(".")]:
        if me.uv_layers.get(nm) is not None:
            me.uv_layers.remove(me.uv_layers[nm])
    uv = me.uv_layers.new(name="UVMap")
    for poly in me.polygons:
        name = names[poly.material_index] if poly.material_index < len(names) else ""
        c = poly.center
        if name == "Helmet" and c.y > 0.53 and abs(c.z - 0.775) < 0.034:
            name = "Visor"  # 完整版的鏡片由著色器畫，遠景版直接上色
        idx = PALETTE.index(name) if name in PALETTE else PALETTE.index("Black_Matte")
        for li in poly.loop_indices:
            uv.data[li].uv = ((idx + 0.5) / len(PALETTE), 0.5)
    me.materials.clear()
    me.materials.append(material("CarLOD", (0.5, 0.5, 0.5), 0.0, 0.5))
    for poly in me.polygons:
        poly.material_index = 0
    return decimate(lod, LOD_MAX)


def build(reset=True):
    if reset:
        reset_scene()
    existing = set(bpy.context.scene.objects)
    m = mats()
    car_body.build(m)
    car_aero.build(m)
    car_detail.build(m)
    car_cockpit.build(m)
    for name, x, y, w in (("Wheel_FL", -FRONT_TRACK, FRONT_Y, FRONT_W), ("Wheel_FR", FRONT_TRACK, FRONT_Y, FRONT_W),
                          ("Wheel_RL", -REAR_TRACK, REAR_Y, REAR_W), ("Wheel_RR", REAR_TRACK, REAR_Y, REAR_W)):
        car_wheels.wheel(m, name, x, y, w)

    keep = {"DRS_Flap", "SteeringWheel", "SteeringScreen", "SteeringButtons", "DriverArms"}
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
    parts = [o for o in bpy.context.scene.objects if o.type == "MESH" and o not in existing]
    bake_ao([o for o in parts if o.name in ("Body", "DRS_Flap", "SteeringWheel", "DriverArms") or o.name.startswith("Caliper_")])
    make_mid(body)
    make_lod(parts)
    tris = sum(len(p.vertices) - 2 for o in bpy.context.scene.objects
               if o.type == "MESH" and o not in existing for p in o.data.polygons)
    print(f"[car] objects={len(bpy.context.scene.objects)} triangles≈{tris}")
    return body


if __name__ == "__main__":
    build()
    export_fbx(os.path.join(OUT_MODELS, "FormulaCar.fbx"))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)), "out",
                                                      "FormulaCar.blend"))
