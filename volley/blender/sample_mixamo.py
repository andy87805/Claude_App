"""把 assets/incoming/*.fbx 的 Mixamo 動作取樣成 numpy（每根骨頭相對父骨的旋轉＋髖部位移）。

    python sample_mixamo.py        # 需要 bpy（pip install bpy）

輸出 out/mixamo.npz：骨頭名稱、父子關係、綁定姿勢矩陣、各動作的取樣結果。
座標：公尺、Y 向上、角色面向 +Z。
"""
import glob
import os

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "..", "assets", "incoming")
OUT = os.path.join(HERE, "out")


def main():
    os.makedirs(OUT, exist_ok=True)
    data = {}
    names = parents = None
    for path in sorted(glob.glob(os.path.join(SRC, "*.fbx"))):
        clip = os.path.splitext(os.path.basename(path))[0]
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.fbx(filepath=path)
        arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
        bones = list(arm.data.bones)
        nm = [b.name.split(":")[-1] for b in bones]
        idx = {b.name: i for i, b in enumerate(bones)}
        pr = [idx[b.parent.name] if b.parent else -1 for b in bones]
        if names is None:
            names, parents = nm, pr
            rest = np.array([np.array(b.matrix_local) for b in bones])
            rest[:, :3, 3] *= 0.01
            data["rest"] = rest
        assert nm == names and pr == parents, clip
        act = arm.animation_data.action
        f0, f1 = (int(round(v)) for v in act.frame_range)
        scene = bpy.context.scene
        frames = []
        for f in range(f0, f1 + 1):
            scene.frame_set(f)
            m = np.array([np.array(arm.pose.bones[b.name].matrix) for b in bones])
            m[:, :3, 3] *= 0.01
            frames.append(m)
        data["clip_" + clip] = np.array(frames, np.float64)
        print(clip, len(frames), "幀")
    np.savez_compressed(os.path.join(OUT, "mixamo.npz"), names=np.array(names), parents=np.array(parents), **data)


main()
