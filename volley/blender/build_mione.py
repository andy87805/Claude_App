"""產生汐暮 澪音的頭 assets/models/hero_mione.glb（臉、頭髮、髮夾）。身體與球衣共用 hero_aoi.glb。

    python build_mione.py          # 約 15 秒
"""
import os
import time

import numpy as np
from scipy.spatial import cKDTree

import body as B
import mione_head as M
from build_hero import NECK
from glb import Glb
from sdf import sstep
from skeleton import J, NAMES, PARENT, POS, ROT, quat, world_rest

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "models", "hero_mione.glb")
SCALE = 1.10  # 頭身比：比一般球員的頭再大一點
PIVOT = np.array([0, 141.0, -1.5])


def main():
    t0 = time.time()
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    g = Glb()
    root = g.node(root=True, name="Hero")
    first = len(g.doc["nodes"])
    for i, n in enumerate(NAMES):
        p = PARENT[i]
        t, r = (POS[i], ROT[i]) if p < 0 else (ROT[p].T @ (POS[i] - POS[p]), ROT[p].T @ ROT[i])
        g.node(name=n, translation=(np.asarray(t) / 100).round(6).tolist(), rotation=quat(r).round(7).tolist())
    for i, p in enumerate(PARENT):
        g.doc["nodes"][root if p < 0 else first + p].setdefault("children", []).append(first + i)
    m = world_rest().copy()
    m[:, :3, 3] /= 100
    ibm = np.linalg.inv(m).transpose(0, 2, 1).reshape(-1, 16).astype(np.float32)
    g.doc["skins"] = [{"joints": [first + i for i in range(len(NAMES))], "skeleton": first, "inverseBindMatrices": g.accessor(ibm)}]
    total = 0

    def prim(mat, v, n, f, w, uv=None, ao=None, flag=None):
        nonlocal total
        total += len(f)
        # 頭放大一點、往下收，脖子跟著平滑壓縮；垂到肩膀以下的頭髮不放大
        k = (sstep(139.5, 143, v[:, 1]) if mat == "Head" else sstep(128, 143, v[:, 1]))[:, None]
        v = PIVOT + (v - PIVOT) * (1 + (SCALE - 1) * k)
        v = v - NECK * (sstep(132.5, 141, v[:, 1]) if mat == "Head" else np.ones(len(v)))[:, None] * np.array([0, 1.0, 0])
        j, q = B.pack(w)
        one = np.ones(len(v))
        c = np.stack([one if ao is None else ao, one * 0 if flag is None else flag, one * 0, one], 1)
        return g.primitive(g.material(mat), v / 100, n, f, uv=np.zeros((len(v), 2)) if uv is None else uv, joints=j, weights=q, color=c)

    def skinned(name, prims):
        g.doc["nodes"][root]["children"].append(g.node(name=name, mesh=g.mesh(name, prims), skin=0))

    head = M.face()
    hv, hn, hf, huv, hw = M.hair(True)
    tree = cKDTree(hv[hw[:, J["Head"]] > 0.5])
    # 瀏海落在額頭上的影子：往光源（上前方）走一小段，離髮束太近就在影子裡
    v = head["v"]
    d, _ = tree.query(v + np.array([0, 0.55, 0.75]))
    ao = np.where(v[:, 2] > 1, sstep(0.45, 0.95, d), 1.0)
    skinned("Head", [prim("Head", v, head["n"], head["f"], B.weights(v), head["uv"], ao, head["mask"])])
    depth = np.linalg.norm((hv - B.HC) / (B.HR + 1.6), axis=1)
    skinned("Hair", [prim("Hair", hv, hn, hf, hw, huv, np.where(hv[:, 1] > 143, np.clip(0.4 + (depth - 0.9) * 4, 0.35, 1), 1))])
    wh = lambda n: np.eye(len(NAMES))[[J["Head"]] * n]
    skinned("Gear", [prim(k, *p, wh(len(p[0]))) for k, p in M.pin().items()])
    g.save(OUT)
    print(f"輸出 {os.path.normpath(OUT)} {os.path.getsize(OUT) / 1e6:.2f} MB，{total} 三角形（頭髮 {len(hf)}），{time.time() - t0:.0f} 秒")


if __name__ == "__main__":
    main()
