"""賽車建模共用工具：建物件、套修改器、依面位置指定材質、合併物件。"""
import math

import bpy  # noqa: F401  （以模組執行時要先載入 bpy）
import bmesh

from common import add_bevel_subsurf, mesh_object


def fix_normals(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def make(name, part, mat_list, smooth=True, subsurf=0, sharp_angle=40):
    obj = mesh_object(name, part[0], part[1], mats=mat_list, smooth=smooth)
    fix_normals(obj)
    if subsurf:
        add_bevel_subsurf(obj, levels=subsurf, weighted=False)
    if smooth and hasattr(obj.data, "set_sharp_from_angle"):
        obj.data.set_sharp_from_angle(angle=math.radians(sharp_angle))
    return obj


def assign_by(obj, fn):
    """依照面中心位置/法線指定材質 index：fn(center, normal) -> index 或 None。"""
    me = obj.data
    for poly in me.polygons:
        idx = fn(poly.center, poly.normal)
        if idx is not None:
            poly.material_index = idx


def bake(obj):
    """套用所有修改器（細分、倒角…）。"""
    bpy.context.view_layer.objects.active = obj
    for o in bpy.context.view_layer.objects:
        o.select_set(o == obj)
    for mod in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)


def join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    for o in objs:
        if o.modifiers:
            bake(o)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    objs[0].name = name
    objs[0].data.name = name
    return objs[0]
