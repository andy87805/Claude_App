"""用 Cycles 算一張賽車預覽圖（確認模型長相用）。

    blender -b -P racing/blender/render_preview.py -- [car|track] [輸出.png]
"""
import math
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import PREVIEW_DIR, material  # noqa: E402


def setup_world(strength=1.0):
    world = bpy.data.worlds.new("Sky")
    bpy.context.scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes["Background"]
    sky = nt.nodes.new("ShaderNodeTexSky")
    sky.sky_type = "NISHITA"
    sky.sun_elevation = math.radians(35)
    sky.sun_rotation = math.radians(140)
    nt.links.new(sky.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.25 * strength
    bpy.ops.object.light_add(type="SUN", rotation=(math.radians(55), 0, math.radians(140)))
    sun = bpy.context.active_object
    sun.data.energy = 4.0 * strength
    sun.data.angle = math.radians(1.0)


def camera(loc, target, lens=50):
    bpy.ops.object.camera_add(location=loc)
    cam = bpy.context.active_object
    cam.data.lens = lens
    cam.data.clip_start = 0.05
    cam.data.clip_end = 20000
    d = [target[i] - loc[i] for i in range(3)]
    import mathutils

    cam.rotation_euler = mathutils.Vector(d).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam
    return cam


def render(out, w=1280, h=720, samples=48):
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.render.resolution_x = w
    s.render.resolution_y = h
    s.view_settings.view_transform = "AgX"
    s.view_settings.look = "AgX - Medium High Contrast"
    s.render.filepath = out
    s.render.image_settings.file_format = "PNG"
    os.makedirs(os.path.dirname(out), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print("[preview]", out)


def preview_car(out):
    import build_car

    build_car.build()
    bpy.ops.mesh.primitive_plane_add(size=60)
    bpy.context.active_object.data.materials.append(material("PreviewGround", (0.09, 0.09, 0.095), 0, 0.6,
                                                             tex="road"))
    setup_world()
    camera((5.2, 5.6, 1.9), (0, 0.3, 0.35), lens=42)
    render(out)


def preview_track(out):
    import build_track

    data = build_track.build()
    setup_world(1.2)
    import numpy as np

    pts = np.array(data["points"]).reshape(-1, 3)
    cx, cy = pts[:, 0].mean(), pts[:, 1].mean()
    span = max(np.ptp(pts[:, 0]), np.ptp(pts[:, 1]))
    camera((cx, cy - span * 1.0, span * 1.9), (cx, cy + span * 0.04, 0), lens=36)
    render(out, samples=16)


def preview_onboard(out):
    """從起跑格往前看（確認路面、路緣石、護牆、看台比例）。"""
    import build_track
    import numpy as np

    data = build_track.build()
    import build_car

    setup_world(1.2)
    pts = np.array(data["points"]).reshape(-1, 3)
    grid = np.array(data["grid"]).reshape(-1, 4)
    i0 = data["startIndex"]
    g = grid[1]
    h = math.radians(g[3])
    f = np.array([math.cos(h), math.sin(h), 0])
    eye = np.array(g[:3]) - f * 9 + np.array([0, 0, 2.2])
    tgt = pts[(i0 + 40) % len(pts)] + np.array([0, 0, 1.0])
    camera(tuple(eye), tuple(tgt), lens=28)
    # 在第 1 格放一台車（車頭朝 +Y，所以要轉 heading - 90°）
    before = set(bpy.context.scene.objects)
    build_car.build(reset=False)
    pivot = bpy.data.objects.new("CarPivot", None)
    bpy.context.scene.collection.objects.link(pivot)
    for o in bpy.context.scene.objects:
        if o not in before and o is not pivot and o.parent is None:
            o.parent = pivot
    g0 = grid[0]
    pivot.location = (g0[0], g0[1], g0[2] - 0.06)
    pivot.rotation_euler = (0, 0, math.radians(g0[3] - 90))
    render(out, samples=24)


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    what = argv[0] if argv else "car"
    out = argv[1] if len(argv) > 1 else os.path.join(PREVIEW_DIR, f"preview_{what}.png")
    {"car": preview_car, "track": preview_track, "onboard": preview_onboard}[what](out)
