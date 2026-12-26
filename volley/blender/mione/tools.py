"""澪音各步驟共用的工具：網格整理、骨架權重、借用的手與袖口。單位公分、Y 向上、面向 +Z"""
import json
import os
import struct

import numpy as np
import scipy.sparse as sp
import scipy.sparse.csgraph
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
SCULPT = os.path.join(HERE, "..", "sculpt")
ASSETS = os.path.join(HERE, "..", "..", "assets")


def _skeleton(path):
    """大家共用的骨架直接從 player.glb 讀：名稱、上層、位置、方向"""
    b = open(path, "rb").read()
    n = struct.unpack("<I", b[12:16])[0]
    d, data = json.loads(b[20:20 + n]), b[28 + n:]
    joints = d["skins"][0]["joints"]
    nodes, parent = [d["nodes"][j] for j in joints], [-1] * len(joints)
    for i, q in enumerate(nodes):
        for c in q.get("children", []):
            if c in joints:
                parent[joints.index(c)] = i
    a = d["accessors"][d["skins"][0]["inverseBindMatrices"]]
    v = d["bufferViews"][a["bufferView"]]
    m = np.frombuffer(data, "<f4", a["count"] * 16, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, 4, 4)
    w = np.linalg.inv(m.transpose(0, 2, 1).astype(float))
    return [q["name"] for q in nodes], parent, w[:, :3, 3] * 100, w[:, :3, :3]


NAMES, PARENT, POS, ROT = _skeleton(os.path.join(ASSETS, "models", "player.glb"))
J = {n: i for i, n in enumerate(NAMES)}


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


C = 0.1567
ARM = np.radians(36.0)
BB, HB, FB = (112, 205, 640, 920), (214, 64, 436, 436), (372, 138, 120)
# 她自己的骨架比例（名稱、方向與大家相同，所以動作通用）
REST = POS.copy()


def _set(name, p):
    REST[J[name]] = p


for n, p in {"Neck": (0, 129.0, -3.0), "Head": (0, 136.5, -1.5)}.items():
    _set(n, p)
for s, S in ((1, "Left"), (-1, "Right")):
    old = POS[J[S + "Hand"]].copy()
    for n, p in {"Shoulder": (4, 122.0, -2.4), "Arm": (13.0, 120.0, -0.6), "ForeArm": (36.4, 120.0, -0.6), "Hand": (58.4, 120.0, -0.4)}.items():
        _set(S + n, (p[0] * s, p[1], p[2]))
    for i, n in enumerate(NAMES):
        if n.startswith(S + "Hand") and n != S + "Hand":
            REST[i] = POS[i] - old + REST[J[S + "Hand"]]
CHAINS = {
    "LooseB": [(0, 140, -11), (0, 131, -14), (0, 122, -15.5), (0, 113, -16.5), (0, 104, -17)],
    "LooseL": [(10.5, 141, -5), (14, 132, -6.5), (18.5, 123, -7), (23, 114, -6.5), (26, 105, -6)],
    "LooseR": [(-10.5, 141, -5), (-14, 132, -6.5), (-18.5, 123, -7), (-23, 114, -6.5), (-26, 105, -6)],
    "LockL": [(8.5, 141, 6), (8.8, 131, 10), (9.0, 119, 14)],
    "LockR": [(-8.5, 141, 6), (-8.8, 131, 10), (-9.0, 119, 14)],
}
for _t, _p in CHAINS.items():
    for _k, _q in enumerate(_p[:-1]):
        _set(f"Tail{_t}{_k}", _q)


def adjacency(n, f):
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    a = sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(n, n)).tocsr()
    return ((a + a.T) > 0).astype(float)


def normals(v, f):
    t = v[f]
    c = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    n = np.zeros_like(v)
    for k in range(3):
        np.add.at(n, f[:, k], c)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def compact(f, *arrays):
    u, i = np.unique(f, return_inverse=True)
    return (i.reshape(-1, 3), *[a[u] for a in arrays])


def depth(v, sign, r=0.35):
    """從前（+1）或後（-1）看過去，每個點的位置最靠外的 z"""
    ij = np.floor((v[:, :2] - v[:, :2].min(0)) / r).astype(int)
    m = np.full(ij.max(0) + 1, -1e3)
    np.maximum.at(m, tuple(ij.T), sign * v[:, 2])
    return sign * m[tuple(ij.T)]


def drop_islets(f, n, least):
    """去掉面數少於 least 的碎塊"""
    lab = sp.csgraph.connected_components(adjacency(n, f), False)[1]
    return f[np.bincount(lab[f[:, 0]], minlength=lab.max() + 1)[lab[f[:, 0]]] >= least]


def smooth_border(v, f, rounds=12):
    """把裁切過的邊緣沿著邊線抹順"""
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1)
    u, c = np.unique(e, axis=0, return_counts=True)
    b = u[c == 1]
    a = sp.coo_matrix((np.ones(len(b)), (b[:, 0], b[:, 1])), shape=(len(v),) * 2).tocsr()
    a = a + a.T
    d = np.asarray(a.sum(1)).ravel()
    on = d > 0
    v = v.copy()
    for _ in range(rounds):
        v[on] = 0.4 * v[on] + 0.6 * (a @ v)[on] / d[on, None]
    return v


def tail_weights(v, chain):
    w = np.zeros((len(v), len(NAMES)))
    ys = [p[1] for p in CHAINS[chain]][:-1]
    for k in range(len(ys)):
        lo = np.ones(len(v)) if k == 0 else 1 - sstep(ys[k] - 2.5, ys[k] + 2.5, v[:, 1])
        hi = 0 if k == len(ys) - 1 else 1 - sstep(ys[k + 1] - 2.5, ys[k + 1] + 2.5, v[:, 1])
        w[:, J[f"Tail{chain}{k}"]] = lo - hi
    return w


def hair_weights(v, lock):
    w = np.zeros((len(v), len(NAMES)))
    w[:, J["Head"]] = 1
    l, r = sstep(3, 15, v[:, 0]), sstep(3, 15, -v[:, 0])
    t = tail_weights(v, "LooseL") * l[:, None] + tail_weights(v, "LooseR") * r[:, None] + tail_weights(v, "LooseB") * (1 - l - r)[:, None]
    f = np.where((v[:, 0] > 0)[:, None], tail_weights(v, "LockL"), tail_weights(v, "LockR"))
    t = t * (1 - lock)[:, None] + f * lock[:, None]
    k = (1 - sstep(134, 145, v[:, 1]))[:, None]
    return w * (1 - k) + t * k


def arm_field(v, f):
    """手臂的歸屬 0…1：袖子固定為 1、軀幹固定為 0，中間用平滑內插，抬手時腋下才不會破"""
    side = np.where(v[:, 0] >= 0, 1.0, -1.0)
    d = np.stack([np.abs(v[:, 0]) - 13.0, v[:, 1] - 120.0], 1)
    t = d[:, 0] * np.cos(ARM) - d[:, 1] * np.sin(ARM)
    p = d[:, 0] * np.sin(ARM) + d[:, 1] * np.cos(ARM)
    one = (t > 8.5) & (p > -9.0) & (np.abs(v[:, 0]) > 17.5) & (v[:, 1] < 122)
    zero = (np.abs(v[:, 0]) < 11.5) | ((p < -11.5) & (t < 26)) | (v[:, 1] > 126)
    a = adjacency(len(v), f)
    lap = sp.diags(np.asarray(a.sum(1)).ravel() + 1e-4) - a
    free = ~(one | zero)
    x = one.astype(float)
    x[free] = spsolve(lap[free][:, free].tocsc(), -(lap[free][:, one] @ np.ones(one.sum())))
    return np.clip(x, 0, 1), t, side


def body_weights(v, f, leg):
    w = np.zeros((len(v), len(NAMES)))
    y = v[:, 1]
    chain, knots = ["Hips", "Spine", "Spine1", "Spine2"], [94, 102, 110, 118]
    for i, n in enumerate(chain):
        lo = 1.0 if i == 0 else sstep(knots[i - 1], knots[i], y)
        hi = 0.0 if i == 3 else sstep(knots[i], knots[i + 1], y)
        w[:, J[n]] = lo - hi if i else 1 - hi
    neck = sstep(128.5, 135, y) * (np.hypot(v[:, 0], v[:, 2] + 1.5) < 7.5)
    head = sstep(134.5, 138, y) * neck
    w *= (1 - neck)[:, None]
    w[:, J["Neck"]] += neck - head
    w[:, J["Head"]] += head
    arm, t, side = arm_field(v, f)
    fore, hand = sstep(19.5, 27.0, t), sstep(42.5, 47.5, t)
    sh = sstep(4.5, 12, np.abs(v[:, 0])) * sstep(112, 121, y) * 0.55
    for S, s in (("Left", 1), ("Right", -1)):
        m = side == s
        w *= (1 - sh * m)[:, None]
        w[:, J[S + "Shoulder"]] += sh * m
        k = arm * m
        w *= (1 - k)[:, None]
        w[:, J[S + "Arm"]] += k * (1 - fore)
        w[:, J[S + "ForeArm"]] += k * fore * (1 - hand)
        w[:, J[S + "Hand"]] += k * hand
    # 裙子與外套下襬跟著大腿走，兩腿之間平滑過渡；褲襪與靴子才分左右、彎膝蓋
    skirt = (1 - sstep(76, 93, y)) * (1 - arm)  # 和大腿幾乎同步，深蹲與坐下時才蓋得住腿
    # 前面正中間少跟一點：兩腿張開時布會垂在中間，不會被撐成一片往上翻
    skirt *= 1 - 0.72 * np.exp(-(v[:, 0] / 5.0) ** 2) * sstep(1.0, 6.0, v[:, 2]) * (1 - sstep(70, 86, y))
    legs = np.where(leg, 1 - sstep(78, 92, y), skirt)
    half = np.where(leg, (v[:, 0] > 0).astype(float), sstep(-5.5, 5.5, v[:, 0]))
    knee = np.where(leg, 1 - sstep(42.5, 52, y), 0)
    foot = np.where(leg, 1 - sstep(8, 15, y), 0)
    toe = np.where(leg, sstep(3.0, 8.0, v[:, 2]) * (1 - sstep(7.5, 11.5, y)), 0)
    w *= (1 - legs)[:, None]
    for S, h in (("Left", half), ("Right", 1 - half)):
        k = legs * h
        w[:, J[S + "UpLeg"]] += k * (1 - knee)
        w[:, J[S + "Leg"]] += k * knee * (1 - foot)
        w[:, J[S + "Foot"]] += k * knee * foot * (1 - toe)
        w[:, J[S + "ToeBase"]] += k * knee * foot * toe
    return w


def unpose(v, w):
    """把雕刻時斜放的手臂轉回水平：反向蒙皮"""
    m = np.tile(np.eye(4), (len(NAMES), 1, 1))
    for S, s in (("Left", 1), ("Right", -1)):
        c, k = np.cos(ARM), np.sin(ARM) * -s
        r = np.array([[c, -k, 0], [k, c, 0], [0, 0, 1.0]])
        o = REST[J[S + "Arm"]]
        for i, n in enumerate(NAMES):
            if n.startswith((S + "Arm", S + "ForeArm", S + "Hand")):
                m[i, :3, :3], m[i, :3, 3] = r, o - r @ o
    b = np.einsum("vj,jab->vab", w, m)
    return np.einsum("vab,vb->va", np.linalg.inv(b[:, :3, :3]), v - b[:, :3, 3])


def read_glb(path):
    with open(path, "rb") as fh:
        b = fh.read()
    n = struct.unpack("<I", b[12:16])[0]
    doc, data = json.loads(b[20:20 + n]), b[28 + n:]
    kind = {5126: "<f4", 5121: "u1", 5123: "<u2", 5125: "<u4"}
    size = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}

    def get(i):
        a = doc["accessors"][i]
        v = doc["bufferViews"][a["bufferView"]]
        q = np.frombuffer(data, kind[a["componentType"]], a["count"] * size[a["type"]], v.get("byteOffset", 0) + a.get("byteOffset", 0))
        return q.reshape(a["count"], -1)
    return doc, get


def hands():
    """手沿用另一位精細角色的手（有手指骨頭），移到她的手腕，前臂藏在袖子裡"""
    doc, get = read_glb(os.path.join(ASSETS, "models", "hero_aoi.glb"))
    out = []
    names = [doc["nodes"][j]["name"] for j in doc["skins"][0]["joints"]]
    for p in (p for m in doc["meshes"] for p in m["primitives"]):
        mat = doc["materials"][p["material"]]["name"]
        if mat not in ("Arms", "Nails"):
            continue
        a = p["attributes"]
        v, n, f = get(a["POSITION"]).astype(float) * 100, get(a["NORMAL"]), get(p["indices"]).reshape(-1, 3).astype(int)
        w = np.zeros((len(v), len(NAMES)))
        jj, ww = get(a["JOINTS_0"]).astype(int), get(a["WEIGHTS_0"]) / 255
        for k in range(4):
            np.add.at(w, (np.arange(len(v)), [J[names[q]] for q in jj[:, k]]), ww[:, k])
        f = f[(np.abs(v[f][:, :, 0]) > 50).all(1)]
        f, v, n, w = compact(f, v, n, w)
        s = np.where(v[:, 0] > 0, 1, -1)
        off = np.where((s > 0)[:, None], REST[J["LeftHand"]] - POS[J["LeftHand"]], REST[J["RightHand"]] - POS[J["RightHand"]])
        out.append(dict(name=mat, v=v + off, n=n, f=f, w=w, ao=np.ones(len(v))))
    return out


def cuffs():
    """大衣的白色反折袖口：外翻的一圈＋裡面看得到的厚度，加一顆銅釦"""
    white, gold = np.array([902, 438]) / [2880, 1380], np.array([549, 317]) / [2880, 1380]
    #         沿手臂  半徑
    ring = [(46.6, 4.3), (46.1, 5.4), (46.5, 5.8), (49.5, 5.9), (52.5, 5.95), (54.6, 6.0), (55.1, 5.75), (55.0, 5.2), (53.5, 4.7), (50.0, 4.3)]
    k, m = len(ring), 29
    a = np.linspace(0, 2 * np.pi, m)
    R, A = np.meshgrid(np.arange(k), a, indexing="ij")
    x, r = np.array(ring)[R, 0], np.array(ring)[R, 1] * (1 + 0.012 * np.sin(3 * A + 1))
    v = np.stack([x, 119.0 + r * 0.95 * np.cos(A), -0.2 + r * 0.92 * np.sin(A)], -1).reshape(-1, 3)
    g = np.arange(k * m).reshape(k, m)
    q, b, c, d = g[:-1, :-1].ravel(), g[:-1, 1:].ravel(), g[1:, :-1].ravel(), g[1:, 1:].ravel()
    f = np.concatenate([np.stack([q, b, c], 1), np.stack([b, d, c], 1)])
    n = normals(v, f)
    n = n.reshape(k, m, 3)
    n[:, 0] = n[:, -1] = n[:, 0] + n[:, -1]
    n = (n / np.linalg.norm(n, axis=-1, keepdims=True)).reshape(-1, 3)
    if np.sum(n[3 * m:4 * m, 1:] * (v[3 * m:4 * m, 1:] - [119.0, -0.2])) < 0:
        f, n = f[:, ::-1], -n
    ao = np.where(R < 7, 1.0, 0.55).ravel()
    ao[:m] = 0.6
    # 釦子：朝前的小圓餅
    t = np.linspace(0, 2 * np.pi, 13)[:-1]
    o = np.array([51.4, 119.6, 5.25])
    rim = np.stack([0.85 * np.cos(t), 0.85 * np.sin(t), np.zeros(12)], 1)
    bv = np.concatenate([o + rim, o + rim * 0.85 + [0, 0, 0.35], [o + [0, 0, 0.3]]])
    i = np.arange(12)
    j = (i + 1) % 12
    bf = np.concatenate([np.stack([i, j, i + 12], 1), np.stack([j, j + 12, i + 12], 1), np.stack([i + 12, j + 12, np.full(12, 24)], 1)])
    bn = np.concatenate([rim / 0.85 * 0.9 + [0, 0, 0.4], rim * 0.4 + [0, 0, 1], [[0, 0, 1.0]]])
    bn /= np.linalg.norm(bn, axis=1, keepdims=True)
    out = []
    for s, S in ((1, "Left"), (-1, "Right")):
        vv, nn = np.concatenate([v, bv]) * [s, 1, 1], np.concatenate([n, bn]) * [s, 1, 1]
        ff = np.concatenate([f, bf + len(v)])
        w = np.zeros((len(vv), len(NAMES)))
        w[:, J[S + "ForeArm"]] = 1
        uv = np.concatenate([np.tile(white, (len(v), 1)), np.tile(gold, (len(bv), 1))])
        out.append(dict(v=vv, n=nn, f=ff if s > 0 else ff[:, ::-1], uv=uv, w=w, ao=np.concatenate([ao, np.ones(len(bv))])))
    return join(out)


def join(parts):
    o = np.cumsum([0] + [len(p["v"]) for p in parts[:-1]])
    q = {k: np.concatenate([p[k] for p in parts]) for k in ("v", "n", "uv", "w", "ao")}
    q["f"] = np.concatenate([p["f"] + k for p, k in zip(parts, o)])
    return q
