"""產生高精細球員 assets/models/hero_aoi.glb（森澤 葵衣）。骨架與 player.glb 相同，動作沿用那邊的。

    python build_hero.py          # 約 1 分鐘
"""
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context

import numpy as np
from scipy.spatial import cKDTree

import body as B
import hero_body as H
import hero_face as F
import hero_hair
from glb import Glb
from sdf import decimate, grad_normals, mesh, sstep
from skeleton import J, NAMES, PARENT, POS, ROT, quat, world_rest

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "assets", "models", "hero_aoi.glb")

# 描邊外殼：部位 → 顏色群組，以及各群組的面數
OUTLINED = {"Arms": "Skin", "Legs": "Skin", "Jersey": "Jersey", "Shorts": "Shorts", "Kneepad": "Kneepad", "Socks": "Socks", "Shoe": "Socks", "Sole": "Socks", "Collar": "Socks"}
SHELL = {"Skin": 6500, "Jersey": 2600, "Shorts": 1300, "Kneepad": 700, "Socks": 2400}
NECK = 3.4  # 頭往下移幾公分

# 部位：(函式, 取樣框（只做左半）, 間距, 單邊面數, 法線柔化)
SIDES = {
    "Arms": (H.arm_hand, (16, 119, -13), (80, 133, 5), 0.2, 4300, 0.14),
    "Legs": (H.legs, (0.4, 22, -12), (18, 82, 10), 0.5, 1500, 0.6),
    "Kneepad": (H.kneepad, (0.6, 39, -11), (16, 57, 9), 0.24, 1900, 0.14),
    "Socks": (H.socks, (0.6, 2, -11), (15, 30, 5), 0.24, 1300, 0.16),
    "Shoe": (H.shoe, (0.6, 0, -11), (15, 13.5, 15), 0.24, 1700, 0.2),
    "ToeGuard": (H.toe_guard, (0.6, 0, 4), (15, 7, 15), 0.16, 700, 0.12),
    "HeelGuard": (H.heel_guard, (0.6, 0, -11), (15, 11, 0), 0.16, 700, 0.12),
    "Wave": (H.wave, (0.6, 0, -8), (15, 10, 9), 0.13, 700, 0.1),
    "Eyestay": (H.eyestay, (3, 3, -3), (13, 12, 8), 0.14, 600, 0.12),
    "ShoeTongue": (H.tongue, (3, 5, -4), (13, 14, 8), 0.2, 500, 0.15),
    "Sole": (H.sole, (0.6, 0, -11), (15, 5, 15), 0.2, 1200, 0.12),
    "Outsole": (H.outsole, (0.6, -0.5, -11), (15, 2, 15), 0.2, 500, 0.12),
}


def make_side(name):
    fn, lo, hi, step, tris, soft = SIDES[name]
    v, f = mesh(fn, lo, hi, step)
    v, f = decimate(v, f, tris)
    return name, H.both_sides((v, grad_normals(fn, v, soft), f))


def make_whole(name):
    fn, lo, hi, step, tris, soft = {
        "Shorts": (H.shorts, (-22, 62, -16), (22, 103, 14), 0.32, 5200, 1.6),
    }[name]
    v, f = mesh(fn, lo, hi, step)
    v, f = decimate(v, f, tris)
    return name, (v, grad_normals(fn, v, soft), f)


def make_bands(_):
    out = []
    for y0, y1 in ((24.2, 25.0), (25.8, 26.6)):
        fn = lambda p: H.sock_band(p, y0, y1)
        v, f = mesh(fn, (0.6, 23.4, -11), (15, 27.4, 5), 0.13)
        v, f = decimate(v, f, 400)
        out.append(H.both_sides((v, grad_normals(H.socks, v, 0.3), f)))
    return "SockBand", H.merge(out)


def make_jersey(_):
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    v, f = H.jersey_cloth()
    v, f = H.subdivide(v, f, 0, thick=0.32)
    v, f = H.subdivide(v, f, 1)
    v = relax(v, f, v, 2)
    v, f = decimate(v, f, 11500)
    n = relax(v, f, H.vertex_normals(v, f), 4)  # 法線再抹平一點：留下大皺褶，去掉碎影
    return "Jersey", (v, n / np.linalg.norm(n, axis=1, keepdims=True), f)


def relax(v, f, x, times):
    """把每點的值 x 與鄰點平均混合；布邊（v 的邊界）因厚度面而自然保留"""
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    e = np.concatenate([e, e[:, ::-1]])
    c = np.bincount(e[:, 0], minlength=len(v))[:, None]
    for _ in range(times):
        s = np.stack([np.bincount(e[:, 0], x[e[:, 1], k], minlength=len(v)) for k in range(x.shape[1])], 1)
        x = 0.5 * x + 0.5 * s / np.maximum(c, 1)
    return x


def make_face(_):
    return "Face", F.build(0.15, 9600)


def job(a):
    kind, name = a
    t = time.time()
    r = {"side": make_side, "whole": make_whole, "bands": make_bands, "jersey": make_jersey, "face": make_face}[kind](name)
    print(f"  {r[0]:9s} {time.time() - t:5.1f} 秒", flush=True)
    return r


# ── 環境遮蔽：沿法線往外走，離其他表面太近就變暗 ──
def solid(p):
    q = B.mirror(p)
    d = F.head(p)
    d = np.minimum(d, H.arm(q))
    d = np.minimum(d, H.hand(q))
    # 球衣的距離場上下無限延伸，要截在下襬與領口，否則腿和脖子會被當成埋在裡面
    d = np.minimum(d, np.maximum(B.jersey_solid(q, False) + 0.25, np.maximum(86.5 - q[..., 1], q[..., 1] - 132)))
    d = np.minimum(d, np.maximum(H.shorts_solid(q) + 0.25, 66 - q[..., 1]))
    d = np.minimum(d, H.leg_core(q) + 0.05)
    d = np.minimum(d, np.maximum(H.last(q), q[..., 1] - 10.5))
    return d


def occlusion(v, n, fn=solid, k=1.0):
    o = np.zeros(len(v))
    for h, w in ((0.35, 0.34), (0.9, 0.28), (2.0, 0.22), (4.5, 0.16)):
        d = np.concatenate([fn(c) for c in np.array_split(v + n * h, max(1, len(v) // 20000))])
        o += w * np.clip(1 - d / h, 0, 1)
    return np.clip(1 - k * o, 0, 1)


def cavity(v, n, f):
    """皺褶的凹凸：鄰點平均與自己的高度差（凹為負）"""
    s, c = np.zeros_like(v), np.zeros(len(v))
    for a, b in ((0, 1), (1, 2), (2, 0)):
        for i, j in ((a, b), (b, a)):
            np.add.at(s, f[:, i], v[f[:, j]]), np.add.at(c, f[:, i], 1)
    h = np.sum((v - s / np.maximum(c, 1)[:, None]) * n, 1)
    for _ in range(2):  # 稍微抹平
        s1 = np.zeros(len(v))
        for a, b in ((0, 1), (1, 2), (2, 0)):
            for i, j in ((a, b), (b, a)):
                np.add.at(s1, f[:, i], h[f[:, j]])
        h = 0.5 * h + 0.5 * s1 / np.maximum(c, 1)
    return h


def main():
    t0 = time.time()
    jobs = [("jersey", "Jersey"), ("face", "Face"), ("side", "Arms"), ("whole", "Shorts"), ("bands", "")]
    jobs += [("side", n) for n in SIDES if n != "Arms"]
    with ProcessPoolExecutor(4, mp_context=get_context("spawn")) as ex:
        res = dict(ex.map(job, jobs))
    head, bits, eyes = res.pop("Face")
    res["Collar"] = H.collar()
    res["Nails"] = H.both_sides(H.nails())
    res["Laces"] = H.both_sides(H.laces())
    (hv, hn, hf, huv, hw, thin), ties = hero_hair.side_tail()
    res["Tie"] = H.merge([t[:3] for t in ties])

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

    def skinned(name, prims):
        g.doc["nodes"][root]["children"].append(g.node(name=name, mesh=g.mesh(name, prims, F.MOODS if prims[0].get("targets") else None), skin=0))

    total = 0

    def shift(v, w):
        """整顆頭（含頭髮）往下收，脖子比例比較自然；脖子跟著平滑壓縮"""
        on_head = w[:, [i for i, n in enumerate(NAMES) if n == "Head" or n.startswith("Tail")]].sum(1) > 0.999
        return -NECK * np.where(on_head, 1.0, sstep(132.5, 141, v[:, 1]))[:, None]

    def prim(mat, v, n, f, w, uv=None, ao=None, flag=None, morph=None, thin=None):
        nonlocal total
        total += len(f)
        v = v + shift(v, w) * np.array([0, 1.0, 0])
        j, q = B.pack(w)
        ao = np.ones(len(v)) if ao is None else ao
        c = np.stack([ao, np.zeros(len(v)) if flag is None else flag, np.zeros(len(v)) if thin is None else thin, np.ones(len(v))], 1)
        return g.primitive(g.material(mat), v / 100, n, f, uv=np.zeros((len(v), 2)) if uv is None else uv, joints=j, weights=q, color=c,
                           morph=[morph[m] / 100 for m in F.MOODS] if morph else None)

    shells = {}

    def shell(key, v, n, f, w):
        shells.setdefault(key, []).append((v, n, f, w))

    def head_w(n):
        w = np.zeros((n, len(NAMES)))
        w[:, J["Head"]] = 1
        return w

    hair_tree = cKDTree(hv)

    def under_hair(v, n):
        """瀏海與鬢髮落在臉上的影子"""
        k = np.ones(len(v))
        for h, s in ((0.8, 0.30), (1.8, 0.28)):
            d, _ = hair_tree.query(v + (n * 0.6 + np.array([0, 0.75, 0.25])) * h)
            k -= s * np.clip(1.25 - d / (0.9 * h + 0.3), 0, 1)
        return np.clip(k, 0, 1)

    # 臉與五官（會變形）
    v, n, f = head["v"], head["n"], head["f"]
    ao = occlusion(v, n, k=0.85) * under_hair(v, n)
    # 臉的正面不要髒髒的遮蔽，只留瀏海淡淡的影子
    k = F.on_face(v)
    ao = ao * (1 - k) + (1 - 0.35 * (1 - under_hair(v, n))) * k
    ao = np.where(head["inner"], 0.55, np.where(head["socket"], 0.96, ao))
    shell("Skin", v, n, f, B.weights(v))
    skinned("Head", [prim("Head", v, n, f, B.weights(v), head["uv"], ao, head["inner"] * 1.0 + head["socket"] * 0.5, head["morph"])])
    prims = []
    for k, p in bits.items():
        a = 1 - 0.35 * (1 - under_hair(p["v"], p["n"])) if k == "Lid" else None
        prims.append(prim(k, p["v"], p["n"], p["f"], head_w(len(p["v"])), ao=a, morph=p["morph"]))
    skinned("Bits", prims)
    skinned("Eyes", [prim("Eyes", eyes["v"], eyes["n"], eyes["f"], head_w(len(eyes["v"])), eyes["uv"])])

    # 身體與裝備
    prims = []
    for k, (v, n, f) in res.items():
        loose = 1.5 if k in ("Shorts", "Jersey") else 0.0
        if k == "Tie":
            w = head_w(len(v))
        else:
            w = B.weights(v, loose, k in ("Jersey", "Collar"))
        if k in OUTLINED:
            shell(OUTLINED[k], v, n, f, w)
        cloth_like = k in ("Jersey", "Shorts")
        ao = occlusion(v, n, k=0.8 if cloth_like else 0.95)
        if cloth_like:
            ao = np.clip(ao * (1 + np.clip(cavity(v, n, f) * (2.6 if k == "Jersey" else 1.6), -0.30, 0.06)), 0, 1)
            ao = relax(v, f, ao[:, None], 3)[:, 0]
        if k in ("Jersey", "Shorts"):
            fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
            keep = {"Jersey": (27, 84, 133), "Shorts": (20, 62, 101)}[k]
            col = np.concatenate([ao[:, None], w], 1)
            vs, ns, fs, us, cs, off = [], [], [], [], [], 0
            # 前後片以法線方向分，讓側縫落在身體側面
            for back in (0, 1):
                ff = f[(n[f].mean(1)[:, 2] < 0) == bool(back)]
                used, inv = np.unique(ff, return_inverse=True)
                vs.append(v[used]), ns.append(n[used]), cs.append(col[used]), fs.append(inv.reshape(-1, 3) + off)
                us.append(B.planar(v[used], back, *keep))
                off += len(used)
            c = np.concatenate(cs)
            skinned(k, [prim(k, np.concatenate(vs), np.concatenate(ns), np.concatenate(fs), c[:, 1:], np.concatenate(us), c[:, 0])])
        else:
            prims.append(prim(k, v, n, f, w, ao=ao))
    skinned("Gear", prims)

    # 頭髮：越靠內層越暗
    depth = np.linalg.norm((hv - B.HC) / (B.HR + 1.2), axis=1)
    ao = np.clip(0.55 + (depth - 0.93) * 2.6, 0.5, 1)
    skinned("Hair", [prim("Hair", hv, hn, hf, hw, huv, ao, thin=thin)])
    wide = thin[hf[:, 0]] < 0.5
    shell("Hair", hv, hn, hf[wide], hw)
    # 描邊外殼：減面後的替身，權重與法線取最近的原始頂點
    prims = []
    for k, parts in shells.items():
        off = np.cumsum([0] + [len(p[0]) for p in parts[:-1]])
        v, n, w = (np.concatenate([p[i] for p in parts]) for i in (0, 1, 3))
        f = np.concatenate([p[2] + o for p, o in zip(parts, off)])
        if k in SHELL:
            lv, lf = decimate(v, f, SHELL[k])
        else:  # 頭髮不減面：外殼一歪就會從髮絲間冒出黑斑
            used, inv = np.unique(f, return_inverse=True)
            lv, lf = v[used], inv.reshape(-1, 3)
        i = cKDTree(v).query(lv)[1]
        prims.append(prim("Shell" + k, lv, n[i], lf, w[i]))
    skinned("Shell", prims)
    g.save(OUT)
    print(f"輸出 {os.path.normpath(OUT)} {os.path.getsize(OUT) / 1e6:.2f} MB，{total} 三角形，頭髮 {len(hf)}，{time.time() - t0:.0f} 秒")


if __name__ == "__main__":
    main()
