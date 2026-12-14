"""Blender 腳本共用工具：路徑、存圖、材質、網格建構。"""
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
RACING = os.path.dirname(HERE)
UNITY_ASSETS = os.path.join(RACING, "unity", "Assets")
OUT_TEX = os.path.join(UNITY_ASSETS, "Art", "Textures")
OUT_MODELS = os.path.join(UNITY_ASSETS, "Art", "Models")
OUT_DATA = os.path.join(UNITY_ASSETS, "Resources")
PREVIEW_DIR = os.path.join(RACING, "docs")


def save_image(name, data, fmt="PNG"):
    """把 HxWx{1,3,4} 的 0..1 陣列存成圖檔（Blender 的 bpy 影像 API）。"""
    import bpy

    data = np.asarray(data, np.float32)
    if data.ndim == 2:
        data = np.repeat(data[..., None], 3, -1)
    h, w, c = data.shape
    if c == 3:
        data = np.concatenate([data, np.ones((h, w, 1), np.float32)], -1)
    ext = ".jpg" if fmt == "JPEG" else ".png"
    path = os.path.join(OUT_TEX, name + ext)
    img = bpy.data.images.new(name, w, h, alpha=(fmt == "PNG"))
    # bpy 的像素從左下角開始，所以上下翻轉
    img.pixels.foreach_set(np.ascontiguousarray(np.clip(data[::-1], 0, 1)).ravel())
    img.filepath_raw = path
    img.file_format = fmt
    if fmt == "JPEG":
        bpy.context.scene.render.image_settings.quality = 92
    img.save()
    bpy.data.images.remove(img)
    return path


def reset_scene():
    import bpy

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    return scene


# ---------------------------------------------------------------- 材質
_MATS = {}


def material(name, color=(0.8, 0.8, 0.8), metallic=0.0, roughness=0.5, emission=None,
             clearcoat=0.0, tex=None, alpha=1.0):
    """建立 Principled BSDF 材質。名稱在 Unity 端會用來對應 URP 材質與貼圖。"""
    import bpy

    if name in _MATS:
        return _MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = clearcoat
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 4.0
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        m.blend_method = "BLEND"
    if tex:
        path = os.path.join(OUT_TEX, tex + "_albedo.jpg")
        if os.path.exists(path):
            node = m.node_tree.nodes.new("ShaderNodeTexImage")
            node.image = bpy.data.images.load(path, check_existing=True)
            m.node_tree.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
    m.diffuse_color = (*color, 1.0)
    _MATS[name] = m
    return m


def clear_material_cache():
    _MATS.clear()


# ---------------------------------------------------------------- 網格
def mesh_object(name, verts, faces, mats=None, face_mats=None, uvs=None, smooth=True, parent=None,
                collection=None):
    """由頂點/面建立物件。uvs：與 faces 對應的 per-corner UV 列表。"""
    import bpy

    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(map(int, f)) for f in faces])
    me.update()
    if uvs is not None:
        layer = me.uv_layers.new(name="UVMap")
        flat = [uv for face in uvs for uv in face]
        layer.data.foreach_set("uv", np.asarray(flat, np.float32).ravel())
    if mats:
        for mat in mats:
            me.materials.append(mat)
        if face_mats is not None:
            me.polygons.foreach_set("material_index", np.asarray(face_mats, np.int32))
    if smooth:
        me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool))
    obj = bpy.data.objects.new(name, me)
    (collection or bpy.context.scene.collection).objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def link(obj, collection=None):
    import bpy

    (collection or bpy.context.scene.collection).objects.link(obj)
    return obj


def apply_modifiers(obj):
    import bpy

    bpy.context.view_layer.objects.active = obj
    for o in bpy.context.selected_objects:
        o.select_set(False)
    obj.select_set(True)
    for mod in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)


def add_bevel_subsurf(obj, levels=2, bevel=0.0, weighted=True):
    if bevel > 0:
        b = obj.modifiers.new("Bevel", "BEVEL")
        b.width = bevel
        b.segments = 2
        b.limit_method = "ANGLE"
    s = obj.modifiers.new("Subsurf", "SUBSURF")
    s.levels = levels
    s.render_levels = levels
    if weighted:
        obj.modifiers.new("WN", "WEIGHTED_NORMAL")
    return obj


def export_fbx(path, objects=None):
    """匯出 FBX 給 Unity。軸向轉換交給 Unity 端用標記物件自動校正。"""
    import bpy

    os.makedirs(os.path.dirname(path), exist_ok=True)
    if objects is not None:
        for o in bpy.context.scene.objects:
            o.select_set(o in objects)
    bpy.ops.export_scene.fbx(
        filepath=path,
        use_selection=objects is not None,
        apply_unit_scale=True,
        apply_scale_options="FBX_SCALE_ALL",
        axis_forward="-Z",
        axis_up="Y",
        bake_space_transform=False,
        object_types={"MESH", "EMPTY"},
        use_mesh_modifiers=True,
        mesh_smooth_type="FACE",
        use_tspace=True,
        add_leaf_bones=False,
        path_mode="STRIP",
        embed_textures=False,
    )
    print("[export]", path, f"{os.path.getsize(path) / 1e6:.1f} MB")
