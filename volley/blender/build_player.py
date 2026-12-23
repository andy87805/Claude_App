"""產生球員模型 assets/models/player.glb：身體、6 種髮型、骨架、所有動作。

    python sample_mixamo.py && python build_player.py [--fast]
"""
import os
import sys

import bpy
import numpy as np
from scipy.spatial import cKDTree

import body
import hair
import mione_head
import moves
from glb import Glb
from sdf import decimate
from skeleton import J, NAMES, PARENT, POS, ROT, continuous, local_from_world, mixamo_clip, quat, world_rest

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "assets", "models", "player.glb")

# Mixamo 動作：(來源, 起訖幀, 是否循環)
MIXAMO = {
    "idle": ("idle", 0, 299, True), "run": ("run_inplace", 0, None, True), "sprint": ("sprint_inplace", 0, None, True),
    "back": ("run_backward_inplace", 0, None, True), "left": ("strafe_left_inplace", 0, None, True), "right": ("strafe_right_inplace", 0, None, True),
    "cheer": ("cheering", 0, None, True), "sad": ("defeated", 0, 150, True),
}


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    g = Glb()
    root = g.node(root=True, name="Player")
    # 骨頭節點
    rest = world_rest()
    first = len(g.doc["nodes"])
    for i, n in enumerate(NAMES):
        p = PARENT[i]
        if p < 0:
            t, r = POS[i], ROT[i]
        else:
            t, r = ROT[p].T @ (POS[i] - POS[p]), ROT[p].T @ ROT[i]
        g.node(name=n, translation=(np.asarray(t) / 100).round(6).tolist(), rotation=quat(r).round(7).tolist())
    for i, p in enumerate(PARENT):
        (g.doc["nodes"][root if p < 0 else first + p]).setdefault("children", []).append(first + i)
    m = rest.copy()
    m[:, :3, 3] /= 100
    ibm = np.linalg.inv(m).transpose(0, 2, 1).reshape(-1, 16).astype(np.float32)
    g.doc["skins"] = [{"joints": [first + i for i in range(len(NAMES))], "skeleton": first, "inverseBindMatrices": g.accessor(ibm)}]

    def skinned(name, prims):
        node = g.node(name=name, mesh=g.mesh(name, prims), skin=0)
        g.doc["nodes"][root]["children"].append(node)

    def prim(mat, part):
        v, n, f, uv, w = part
        j, q = body.pack(w)
        return g.primitive(g.material(mat), v / 100, n, f, uv=uv, joints=j, weights=q)

    def shadow(src, tris):
        """影子專用的低面數替身：把幾個部位併起來減面，權重取最近的原始頂點。"""
        v = np.concatenate([p[0] for p in src])
        w = np.concatenate([p[4] for p in src])
        off = np.cumsum([0] + [len(p[0]) for p in src[:-1]])
        f = np.concatenate([p[2] + o for p, o in zip(src, off)])
        lv, lf = decimate(v, f, tris)
        i = cKDTree(v).query(lv)[1]
        return lv, None, lf, np.zeros((len(lv), 2)), w[i]

    parts = body.build("--fast" in sys.argv)
    low = shadow([p for k, p in parts.items() if k not in ("Collar", "Sole")], 3600)
    skinned("Body", [prim(k, p) for k, p in parts.items()] + [prim("Shadow", low)])
    st, ties = hair.styles()
    st["wave"], ties["wave"] = mione_head.hair(False), []
    for k, h in st.items():
        prims = [prim("Hair", h)]
        if ties[k]:
            off, acc = 0, [[], [], [], [], []]
            for t in ties[k]:
                for a, b in zip(acc, (t[0], t[1], t[2] + off, t[3], t[4])):
                    a.append(b)
                off += len(t[0])
            prims.append(prim("Tie", tuple(np.concatenate(a) for a in acc)))
        prims.append(prim("Shadow", shadow([h], 1100)))
        skinned("Hair_" + k, prims)
        print("髮型", k, len(h[2]), "面")

    # 動作：尾巴骨頭不寫進動畫，由執行期的彈簧控制
    bones = [i for i, n in enumerate(NAMES) if not n.startswith("Tail")]

    def anim(name, rw, hp, loop):
        if loop:  # 讓最後幾幀接回第一幀
            k = min(5, len(rw) // 4)
            for i in range(k):
                u = (i + 1) / k
                a, b = quat(rw[-k + i]), quat(rw[0])
                b = np.where((a * b).sum(-1, keepdims=True) < 0, -b, b)
                q = a * (1 - u) + b * u
                q /= np.linalg.norm(q, axis=-1, keepdims=True)
                x, y, z, w = q.T
                rw[-k + i] = np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
                                       2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], -1).reshape(-1, 3, 3)
                hp[-k + i] = hp[-k + i] * (1 - u) + hp[0] * u
        q = continuous(quat(local_from_world(rw)))
        t = np.arange(len(rw)) / 30
        tracks = [(first + J["Hips"], "translation", hp / 100)] + [(first + i, "rotation", q[:, i]) for i in bones]
        g.animation(name, t, tracks)

    for name, (src, a, b, loop) in MIXAMO.items():
        rw, hp = mixamo_clip(src, a, b)
        hp[:, 0] -= hp[:, 0].mean()
        hp[:, 2] = 0 if src.startswith("sprint") else hp[:, 2] - hp[:, 2].mean()
        if name == "idle":  # 只取前 5 秒，省檔案
            rw, hp = rw[:150], hp[:150]
        anim(name, rw, hp, loop)
    for name, (keys, loop) in moves.CLIPS.items():
        anim(name, *moves.clip(keys), False)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    g.save(OUT)
    print("輸出", os.path.normpath(OUT), f"{os.path.getsize(OUT) / 1e6:.2f} MB，{len(g.doc['animations'])} 個動作")


main()
