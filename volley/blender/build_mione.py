"""產生汐暮 澪音的完整模型 assets/models/hero_mione.glb 與貼圖 mione_body.webp、mione_hair.webp。
素材在 sculpt/（由「角色模型」分支 live2d-mione/model3d 從她的立繪算出來）。她穿自己的衣服，不用共用的球衣身體。

    python build_mione.py          # 約 1 分鐘
"""
import json
import os
import struct
import time

import numpy as np
import scipy.sparse as sp
import scipy.sparse.csgraph
from PIL import Image
from scipy.interpolate import CubicSpline, PchipInterpolator, RegularGridInterpolator
from scipy.ndimage import distance_transform_edt, gaussian_filter, gaussian_filter1d, map_coordinates
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree

import body as B
import mione_tress
from glb import Glb
from sdf import decimate, sstep
from skeleton import J, NAMES, PARENT, POS, ROT, quat

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, "..", "assets")
SCULPT = os.path.join(HERE, "sculpt")
C = 0.1567                       # 立繪畫布 1 像素＝幾公分
ARM = np.radians(36.0)           # 雕刻時手臂往下斜的角度；綁定姿勢是水平
BB, HB, FB = (112, 205, 640, 920), (214, 64, 436, 436), (372, 138, 120)  # 貼圖取自畫布的哪一塊

# ── 她自己的骨架比例（名稱、方向與大家相同，所以動作通用） ──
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


# ── 小工具 ──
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


def reduce_to(v, f, n, *attrs):
    """減面；屬性取最近的原始頂點"""
    rv, rf = decimate(v, f, n)
    i = cKDTree(v).query(rv)[1]
    return (rv, rf, *[a[i] for a in attrs])


def smooth_faces(x, f, n, rounds):
    """把每面的 0/1 選擇和鄰居取平均，去掉零星的碎片"""
    m = sp.coo_matrix((np.ones(f.size), (np.repeat(np.arange(len(f)), 3), f.ravel())), shape=(len(f), n)).tocsr()
    up, down = sp.diags(1 / np.maximum(np.asarray(m.sum(0)).ravel(), 1)) @ m.T, m / 3
    x = x.astype(float)
    for _ in range(rounds):
        x = down @ (up @ x)
    return x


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


def corner_uv(v, f, sets, pick):
    """每個面各選一塊貼圖：sets[k] 是第 k 塊的 uv，pick 是每面的 k。回傳拆開後的頂點索引、面、uv"""
    key = f * len(sets) + pick[:, None]
    u, i = np.unique(key, return_inverse=True)
    src, k = u // len(sets), u % len(sets)
    return src, i.reshape(-1, 3), np.stack(sets)[k, src]


# ── 權重 ──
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
    toe = np.where(leg, sstep(3.0, 8.0, v[:, 2]) * (y < 9), 0)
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


# ── 各部位 ──
def body(tris):
    d = np.load(os.path.join(SCULPT, "mione_body.npz"))
    v, f, ao = d["v"].astype(float), d["f"], d["ao"].astype(float)
    # 手換成有手指骨頭的，雕刻的手只留到袖口
    skin = np.array(Image.open(os.path.join(SCULPT, "mione_body.png")).convert("RGB"))[:, :960].astype(float)
    px, py = (v[:, 0] + 0.9) / C + 432, 1114 - v[:, 1] / C
    col = skin[np.clip((py - BB[1]) * 1.5, 0, 1379).astype(int), np.clip((px - BB[0]) * 1.5, 0, 959).astype(int)]
    t = (np.abs(v[:, 0]) - 13) * np.cos(ARM) - (v[:, 1] - 120) * np.sin(ARM)
    hand = t > 34.6  # 雕刻的袖口很碎，換成 cuffs()
    hand &= (np.abs(v[:, 0]) > 30) & (v[:, 1] > 70)
    # 雕刻把兩隻鞋底連成一片，中間剪開
    nape = (v[:, 1] > np.where(np.hypot(v[:, 0], v[:, 2] + 1) < 5.0, 134.4, 135.6)) & (np.hypot(v[:, 0], v[:, 2] + 1) < 7.6)  # 雕刻的脖子很碎，換成 neck()
    sole = (v[:, 1] < 12) & (np.abs(v[:, 0]) < 1.3)
    split = (v[f][:, :, 1].max(1) < 45) & (np.ptp(np.sign(v[f][:, :, 0]), axis=1) > 0)
    f = drop_islets(f[~(hand | sole | nape)[f].any(1) & ~split], len(v), 60)
    f, v, ao = compact(f, v, ao)
    v, f, ao = reduce_to(v, f, tris, ao)
    # 褲襪、靴子與裙子分開：離腿的中心線夠近，或在裙襬以下
    cx = np.interp(v[:, 1], [0, 15, 30, 50, 90], [5.0, 6.3, 7.4, 7.2, 7.0])
    leg = (v[:, 1] < 54) | ((v[:, 1] < 84) & (np.hypot(np.abs(v[:, 0]) - cx, v[:, 2] + 0.3) < np.interp(v[:, 1], [54, 84], [6.4, 7.4])))
    leg &= np.abs(v[:, 0]) < 16
    w = body_weights(v, f, leg)
    n = normals(v, f)
    px, py = (v[:, 0] + 0.9) / C + 432, 1114 - v[:, 1] / C
    neck = sstep(126, 128, v[:, 1]) * (1 - sstep(6.0, 7.5, np.hypot(v[:, 0], v[:, 2] + 2)))
    px = px - (px - 432) * 0.45 * neck  # 高領只取正中間的花紋，不要沾到帽子的顏色
    uv = np.stack([(px - BB[0]) / BB[2], (py - BB[1]) / BB[3]], 1)
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-9)
    c = v[f].mean(1)
    zf, zb = depth(c, 1, 0.6), depth(c, -1, 0.6)
    lapel = (np.abs(c[:, 0]) < 13.5) & (c[:, 2] > 3.5) & (c[:, 1] > 88) & (c[:, 1] < 131)  # 帽子內裡與領片翻得很側，仍取正面的顏色
    front = smooth_faces(lapel | (fn[:, 2] > np.where(c[:, 1] < 16, 0.0, np.where((c[:, 1] > 54) & (c[:, 1] < 78) & (np.abs(c[:, 0]) > 13), 0.62, 0.28))), f, len(v), 3) > 0.5
    outward = c[:, 0] * fn[:, 0] + c[:, 2] * fn[:, 2] > 0
    gap = np.where(c[:, 1] < 74, 1.0, 2.2)
    hidden = np.where(front, c[:, 2] < zf - gap, c[:, 2] > zb + gap) & outward & (np.abs(c[:, 0]) < np.where(c[:, 1] < 74, 17, 10.5)) & (c[:, 1] > 54) & (c[:, 1] < 124)
    hidden = smooth_faces(hidden, f, len(v), 14) > 0.5
    lining = ~outward & (c[:, 1] > 70) & (c[:, 1] < 124) & (c[:, 2] < 3.5)  # 外套內側：深藍
    front &= ~lining
    front |= ~outward & (c[:, 1] > 122)  # 帽子內裡：橘色
    pick = np.where(hidden, 2, np.where(front, 0, 1))
    r = unpose(v, w)
    rn = normals(r, f)
    # 腰以下分三種：外套、裙子（被外套蓋住的部分取裙子的圖）、裡面看不到的地方（單一深色）
    low = (c[:, 1] > 50) & (c[:, 1] < 98) & (np.abs(c[:, 0]) < 23)
    ang, rad = np.arctan2(c[:, 0], c[:, 2]), np.hypot(c[:, 0], c[:, 2])
    i, j = np.clip(c[:, 1] - 48, 0, 51).astype(int), ((ang + np.pi) / (2 * np.pi) * 60).astype(int) % 60
    far = np.zeros((52, 60))
    np.maximum.at(far, (i[low], j[low]), rad[low])
    under = rad < far[i, j] - 1.0
    pick = np.where(low & outward & under, np.where(front | (c[:, 1] > 68), 2, 1), pick)   # 背面的裙子就畫在背面那一格
    thigh = leg[f].all(1) & (c[:, 1] > 53)
    pick = np.where((low & ~outward & ((c[:, 1] < 64) | under)) | thigh, 3, pick)
    spot = lambda x, y: np.array([((x + 0.9) / C + 432 - BB[0]) / BB[2], (1114 - y / C - BB[1]) / BB[3]])
    ring = np.hypot(c[:, 0], c[:, 2] + 2)
    pick = np.where((c[:, 1] > 126) & (ring < 7.2), 0, pick)                                   # 高領一圈都是毛衣的顏色
    pick = np.where((c[:, 1] > 129) & (ring > 8) & (np.abs(c[:, 0]) < 12) & ~outward & (pick == 1), 3, pick)  # 帽子內裡
    plain = np.where(leg[:, None], spot(7.0, 51), np.where(v[:, 1:2] > 110, spot(-9.0, 126), spot(-9.0, 60)))  # 褲襪的顏色／裙子暗處的顏色
    src, f, uv = corner_uv(r, f, [(q + [k, 0]) / [3, 1] for q, k in ((uv, 0), (uv, 1), (uv, 2), (plain, 0))], pick)
    shade = 1 - sstep(0.52, 0.86, ao)
    return dict(v=r[src], n=rn[src], f=f, uv=uv, w=w[src], ao=0.35 + 0.65 * shade[src])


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


def hair_mask():
    """瀏海與側髮在立繪上的輪廓，換算成離邊緣幾公分（裡面是正的）"""
    m = np.array(Image.open(os.path.join(SCULPT, "mione_bangs.png"))) > 128
    px = HB[2] / 1100 * C
    sd = gaussian_filter((distance_transform_edt(m) - distance_transform_edt(~m)) * px, 1.5)
    return lambda x, y: map_coordinates(sd, [(1114 - y / C - HB[1]) / HB[3] * 1100, (x / C + 432 - HB[0]) / HB[2] * 1100], order=1, mode="nearest")


def bangs(fc, step=0.3):
    """瀏海：輪廓照立繪精確裁切，深度取自雕刻並抹順，保證浮在額頭和臉頰前面；邊緣往後包出厚度"""
    d = np.load(os.path.join(SCULPT, "mione_hair.npz"))
    v, xy = d["v"].astype(float), d["xy"].astype(float)
    sd = hair_mask()
    keep = (sd(xy[:, 0], xy[:, 1]) > 0.15) & (v[:, 2] > 0)
    xs, ys = np.arange(-12.0, 12.01, step), np.arange(136.5, 158.01, step)
    X, Y = np.meshgrid(xs, ys)
    top = np.full(X.shape, -99.0)
    i, j = np.rint((xy[:, 1] - ys[0]) / step).astype(int), np.rint((xy[:, 0] - xs[0]) / step).astype(int)
    ok = keep & (i >= 0) & (i < len(ys)) & (j >= 0) & (j < len(xs))
    np.maximum.at(top, (i[ok], j[ok]), v[ok, 2])
    have = (top > -50).astype(float)

    def blur(r):
        w = gaussian_filter(have, r / step) + 1e-4 * gaussian_filter(have, 3 / step) + 1e-12
        return (gaussian_filter(np.where(have > 0, top, 0), r / step) + 1e-4 * gaussian_filter(np.where(have > 0, top, 0), 3 / step)) / w
    Z = blur(0.9)
    Z += 0.7 * np.clip(blur(0.32) - Z, -0.4, 0.4) * (1 - sstep(6.5, 8.5, np.abs(X)))  # 側面不留細紋，不然會變成凸塊
    S = sd(X, Y)
    near, idx = cKDTree(fc["v"][:, :2]).query(np.stack([X.ravel(), Y.ravel()], 1))
    skin = fc["v"][idx, 2].reshape(X.shape)
    lift = skin + 0.4 + 0.5 * np.clip(S / 1.2, 0, 1)
    over = near.reshape(X.shape) < 0.5
    Z = np.where(over, np.maximum(Z, lift), Z)
    Z = np.where(over, np.maximum(gaussian_filter(Z, 1.2), skin + 0.35), gaussian_filter(Z, 1.2))
    # 瀏海不可以像帽簷一樣凸出去：離額頭的距離有上限，越往頭頂越寬鬆
    cap = gaussian_filter(skin, 1.5) + 0.9 + 0.10 * np.maximum(Y - 147, 0)
    soft = 1 - sstep(152.5, 157.5, Y)
    Z = Z - np.maximum(Z - cap, 0) * soft
    # 鬢角貼著臉頰走，不然從側面看會擋住眼睛
    hug = sstep(5.5, 7.5, np.abs(X)) * (1 - sstep(145.5, 149.8, Y))
    Z = Z * (1 - hug) + (gaussian_filter(skin, 1.5) + 0.3 + 0.35 * np.clip(S / 1.0, 0, 1)) * hug
    saw = 140.2 + 3.4 * np.abs(((np.abs(X) - 6.1) / 1.7) % 1 - 0.5)  # 髮尾分成一撮一撮的尖端
    edge = np.minimum(S, (Y - saw) * 0.5)
    limit = lambda y: 11.2 + 0 * y  # 太陽穴以上交給往後梳的髮束
    rim = np.minimum(158 - Y, limit(Y) - np.abs(X)) - 0.05               # 和頭頂、側髮的接縫：沉進去
    Z = Z + 0.15 - 0.6 * (1 - sstep(0.0, 1.2, rim))
    field = np.minimum(edge, rim)
    # 三角形沿著 field=0 裁切
    P = np.stack([X, Y, Z], -1).reshape(-1, 3)
    F0 = field.ravel()
    g = np.arange(len(P)).reshape(X.shape)
    a, b, c, e = g[:-1, :-1].ravel(), g[:-1, 1:].ravel(), g[1:, :-1].ravel(), g[1:, 1:].ravel()
    tri = np.concatenate([np.stack([a, b, c], 1), np.stack([b, e, c], 1)])
    verts, made, out, border = list(P), {}, [], []

    def cross(p, q):
        k = (min(p, q), max(p, q))
        if k not in made:
            t = F0[p] / (F0[p] - F0[q])
            made[k] = len(verts)
            verts.append(P[p] + (P[q] - P[p]) * t)
        return made[k]
    for t in tri:
        inside = [F0[k] > 0 for k in t]
        if all(inside):
            out.append(t)
        elif any(inside):
            poly, cut = [], []
            for k in range(3):
                p, q = t[k], t[(k + 1) % 3]
                if F0[p] > 0:
                    poly.append(p)
                if (F0[p] > 0) != (F0[q] > 0):
                    cut.append(cross(p, q))
                    poly.append(cut[-1])
            out += [(poly[0], poly[k], poly[k + 1]) for k in range(1, len(poly) - 1)]
            border.append(cut)
    f, verts = np.array(out), np.array(verts)
    n = normals(verts, f)
    q = (verts - np.array([0, 147, 0])) / np.array([13, 17, 13.0]) ** 2
    q /= np.linalg.norm(q, axis=1, keepdims=True)
    n = 0.5 * n + 0.6 * q
    # 邊緣往後包
    b = np.array([k for k in border if len(k) == 2])
    mid = verts[b].mean(1)
    b = b[np.minimum(158 - mid[:, 1], limit(mid[:, 1]) - np.abs(mid[:, 0])) > 0.25]
    u, k = np.unique(b, return_inverse=True)
    k = k.reshape(-1, 2) + len(verts)
    m = len(u)
    h = 0.7  # 取寬一點，方向才不會跟著像素抖動
    out_dir = -np.stack([sd(verts[u, 0] + h, verts[u, 1]) - sd(verts[u, 0] - h, verts[u, 1]), sd(verts[u, 0], verts[u, 1] + h) - sd(verts[u, 0], verts[u, 1] - h), np.zeros(len(u))], 1)
    out_dir /= np.maximum(np.linalg.norm(out_dir, axis=1, keepdims=True), 1e-6)
    v = np.concatenate([verts, verts[u], verts[u] - out_dir * 0.25 - [0, 0, 0.55]])
    f = np.concatenate([f, np.stack([k[:, 0], k[:, 1], k[:, 0] + m], 1), np.stack([k[:, 1], k[:, 1] + m, k[:, 0] + m], 1)])
    n = np.concatenate([n, out_dir * 0.4 + [0, 0, 0.6], out_dir * 0.7 + [0, 0, 0.3]])
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    flip = np.sum(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]) * n[f].mean(1), 1) < 0
    f[flip] = f[flip][:, ::-1]  # 正反面要一致，不然雙面材質的打光會一明一暗
    uv = np.stack([(v[:, 0] / C + 432 - HB[0]) / HB[2] / 3, (1114 - v[:, 1] / C - HB[1]) / HB[3]], 1)
    uv[len(verts):] = np.tile(np.stack([np.full(m, (2 + 0.375) / 3), (163.5 - verts[u, 1]) / 66], 1), (2, 1))  # 邊緣用髮束的漸層色，不沾到描線
    ao = np.concatenate([np.ones(len(verts) + m), np.full(m, 0.5)])
    # 太陽穴一帶是側面，正面的線條投影過去會拉長成色塊：改用去掉描線的那一格
    far = (np.abs(v[f][:, :, 0]).mean(1) > 7.6) & (f.max(1) < len(verts))
    pick, inv = np.unique(f[far], return_inverse=True)
    f[far] = inv.reshape(-1, 3) + len(v)
    v, n, uv, ao = np.concatenate([v, v[pick]]), np.concatenate([n, n[pick]]), np.concatenate([uv, uv[pick] + [1 / 3, 0]]), np.concatenate([ao, ao[pick]])
    f, v, n, uv, ao = compact(f, v, n, uv, ao)
    return dict(v=v, n=n, f=f, uv=uv, w=hair_weights(np.maximum(v, [-99, 146, -99]), np.zeros(len(v))), ao=ao)


def hairpin(sheet):
    """燈塔髮夾，別在她左側的瀏海上"""
    import mione_head
    parts = mione_head.pin()
    body_ = parts["Pin"][0]
    old = body_.mean(0)
    at = np.array([8.7, 150.6])
    z = sheet["v"][cKDTree(sheet["v"][:, :2]).query_ball_point(at, 1.8), 2].max()  # 取附近最高的地方，底座才不會陷進頭髮
    turn = np.radians(-14)
    r = np.array([[np.cos(turn), 0, np.sin(turn)], [0, 1, 0], [-np.sin(turn), 0, np.cos(turn)]])
    out = []
    for name, (v, n, f) in parts.items():
        w = np.zeros((len(v), len(NAMES)))
        w[:, J["Head"]] = 1
        out.append((name, dict(v=(v - old) @ r.T * 1.2 + [at[0], at[1], z + 0.55], n=n @ r.T, f=f, uv=np.zeros((len(v), 2)), w=w, ao=np.ones(len(v)))))
    return out


def front_hair(tris):
    """瀏海、側髮、臉旁兩束與髮夾：直接用雕刻。臉的皮膚由 face() 另外做，這裡只留下巴底下"""
    d = np.load(os.path.join(SCULPT, "mione_hair.npz"))
    v, xy, f, ao = d["v"].astype(float), d["xy"].astype(float), d["f"], d["ao"].astype(float)
    mask = np.array(Image.open(os.path.join(SCULPT, "mione_skin.png"))) > 128
    look = lambda q: mask[np.clip((1114 - q[:, 1] / C - HB[1]) / HB[3] * 1100, 0, 1099).astype(int), np.clip((q[:, 0] / C + 432 - HB[0]) / HB[2] * 1100, 0, 1099).astype(int)]
    # 臉的皮膚往後沉，讓 face() 的臉遮住它：交界是兩個曲面的交線，比剪開平順
    soft = gaussian_filter(mask.astype(float), 5)
    sink = map_coordinates(soft, [(1114 - xy[:, 1] / C - HB[1]) / HB[3] * 1100, (xy[:, 0] / C + 432 - HB[0]) / HB[2] * 1100], order=1) * sstep(1.5, 4.0, v[:, 2])
    front = depth(v, 1) - v[:, 2] < 1.5
    v[:, 2] -= 7.5 * sink * front
    skin = look(xy) & (sink > 0.97) & front
    skin |= (v[:, 1] < 141) & (np.abs(v[:, 0]) < 6.0) & (v[:, 2] < 8.6) & (v[:, 2] > -7)
    # 瀏海由 bangs() 接手、側面往下由 side_hair() 接手，雕刻只留頭頂
    skin |= (v[:, 2] < -1.5) | (v[:, 1] < 147) | ((np.abs(v[:, 0]) > 7.5) & (v[:, 1] < 154.5)) | ((np.abs(v[:, 0]) < 11.0) & (v[:, 1] < 157) & (v[:, 2] > 2))
    f = drop_islets(f[~skin[f].any(1)], len(v), 260)
    f, v, xy, ao = compact(f, v, xy, ao)
    v = smooth_border(v, f)
    v, f, xy, ao = reduce_to(v, f, tris, xy, ao)
    v[:, 0] *= 1 - 0.09 * (1 - sstep(2.0, 4.5, v[:, 2])) * (1 - sstep(150, 156, v[:, 1]))  # 太陽穴收進側髮底下
    tuck = (np.abs(v[:, 0]) > 7) & (v[:, 1] < 157.5)   # 切口往裡收，不露出碎邊
    v[tuck, 0] *= 1 - 0.2 * (1 - sstep(154, 157.5, v[tuck, 1]))
    beam = (v[:, 1] > 149.5) & (v[:, 1] < 156) & (v[:, 0] > 9.6)  # 髮夾的光束被雕成小突起，壓回去
    v[beam, 0] = 9.6 + (v[beam, 0] - 9.6) * 0.35
    lock = sstep(8.5, 11.5, v[:, 2] + (138 - v[:, 1]) * 0.12) * (np.abs(v[:, 0]) < 15.5) * (v[:, 1] < 141)
    base = np.stack([(xy[:, 0] / C + 432 - HB[0]) / HB[2], (1114 - xy[:, 1] / C - HB[1]) / HB[3]], 1)
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-9)
    c = v[f].mean(1)
    seen = smooth_faces((fn[:, 2] > 0.42) & (depth(c, 1, 0.5) - c[:, 2] < 1.5), f, len(v), 2) > 0.5
    n = normals(v, f)
    src, f, uv = corner_uv(v, f, [base / [3, 1], (base + [1, 0]) / [3, 1]], np.where(seen, 0, 1))
    return dict(v=v[src], n=n[src], f=f, uv=uv, w=hair_weights(v, lock)[src], ao=0.55 + 0.45 * (1 - sstep(0.55, 0.92, ao[src])))


def face(step=0.42, cols=51):
    """臉：側面看有額頭、眉心、鼻樑、嘴唇、下巴的起伏，往兩側是圓的，一路彎到耳朵前面。
    五官是從正面投影的貼圖，所以只改深度，正面看起來不變。起伏的高度對準貼圖上畫好的位置"""
    # 下顎線：直接量立繪的臉部圖層（高度、半寬）
    side = np.array([(134.75, 0.75), (135.0, 1.35), (135.5, 2.15), (136, 2.85), (136.5, 3.5), (137, 4.12), (137.5, 4.68), (138, 5.2), (139, 6.03), (140, 6.68), (141, 7.12), (142, 7.47), (143, 7.82), (145, 8.25), (147, 8.47), (150, 8.5), (155.2, 8.0)])
    # 正中央的側面線（還沒加鼻子和嘴唇）：下巴底、下巴尖、嘴、鼻底、眉心、額頭、髮際
    prof = np.array([(134.75, 6.9), (135.1, 7.65), (135.6, 8.05), (136.3, 8.25), (137.5, 8.4), (139, 8.7), (141, 8.95), (143.5, 9.15), (146.3, 9.2), (149.4, 9.8), (152, 9.75), (155.2, 8.7)])
    # 從正中央往兩側各退後多少公分：每個高度一條。眼睛那條在鼻樑旁先陷進去，眼睛本身緩，過了眼尾才急轉
    wide = np.array([0, 0.12, 0.24, 0.41, 0.59, 0.77, 0.89, 1])
    bend = [(134.75, [0, 0.02, 0.05, 0.1, 0.2, 0.3, 0.45, 0.6]), (135.5, [0, 0.05, 0.12, 0.3, 0.6, 1.1, 1.8, 3.0]), (136.5, [0, 0.1, 0.3, 0.8, 1.6, 3.0, 4.6, 7.0]),
            (139, [0, 0.12, 0.45, 1.3, 2.7, 4.8, 6.8, 9.6]), (142, [0, 0.15, 0.5, 1.1, 2.1, 3.8, 5.7, 9.6]), (145, [0, 0.45, 1.45, 1.72, 2.2, 3.1, 4.4, 9.4]), (147, [0, 0.4, 1.2, 1.55, 2.1, 3.1, 4.4, 9.2]), (150, [0, 0.12, 0.4, 0.9, 1.7, 3.1, 4.9, 8.9]), (155.2, [0, 0.12, 0.4, 0.9, 1.7, 3.1, 4.9, 8.2])]
    ys = np.concatenate([np.linspace(134.75, 137, 10), np.arange(137 + step, 155.2, step)])
    a = np.linspace(-1, 1, cols)
    u = np.sin(a * np.pi / 2) * 0.65 + a * 0.35
    X = PchipInterpolator(side[:, 0], side[:, 1])(ys)[:, None] * u
    Y = np.broadcast_to(ys[:, None], X.shape)
    across = np.stack([PchipInterpolator(wide, d)(np.abs(u)) for _, d in bend])
    Z = PchipInterpolator(prof[:, 0], prof[:, 1])(ys)[:, None] - PchipInterpolator([y for y, _ in bend], across)(ys)
    bump = lambda x, y, sx, sy: np.exp(-((np.abs(X) - x) / sx) ** 2 - ((Y - y) / sy) ** 2)
    # 鼻子：鼻尖對準立繪畫鼻子的高度，鼻樑微凹、鼻尖圓而略翹、底下很快收回
    tip = 141.7

    def nose(y):
        up = np.clip((y - tip) / 4.6, 0, 1)
        return np.where(y > tip, (1 - up) ** 1.5, np.exp(-(np.maximum(tip - y, 0) / 0.75) ** 2))
    up = np.clip((Y - tip) / 4.6, 0, 1)
    ridge = 1.85 * np.mean([nose(Y + d) for d in (-0.4, -0.2, 0, 0.2, 0.4)], 0)
    Z = Z + ridge * np.exp(-(np.abs(X) / (0.62 + 0.3 * (1 - up))) ** 2)
    Z = Z + 0.2 * bump(0.85, 141.3, 0.42, 0.45)                                       # 鼻翼
    # 嘴唇只在中央隆起，往嘴角消失；嘴縫、唇下凹
    Z = Z + 0.42 * bump(0, 139.35, 1.5, 0.42) + 0.42 * bump(0, 138.1, 1.3, 0.45) - 0.10 * bump(0, 138.75, 1.8, 0.2) - 0.22 * bump(0, 137.1, 1.5, 0.5)
    Z = Z + 0.3 * bump(4.6, 141.6, 2.0, 1.7) + 0.2 * bump(3.4, 149.6, 2.6, 0.9)        # 臉頰、眉骨
    # 額頭不可以超出瀏海
    d = np.load(os.path.join(SCULPT, "mione_hair.npz"))
    v, xy = d["v"].astype(float), d["xy"].astype(float)
    mask = np.array(Image.open(os.path.join(SCULPT, "mione_skin.png"))) > 128
    iy, ix = np.clip((1114 - xy[:, 1] / C - HB[1]) / HB[3] * 1100, 0, 1099).astype(int), np.clip((xy[:, 0] / C + 432 - HB[0]) / HB[2] * 1100, 0, 1099).astype(int)
    hair = (v[:, 2] > 5) & ~mask[iy, ix]
    near = cKDTree(xy[hair]).query(np.stack([X.ravel(), Y.ravel()], 1), k=24)[1]
    lim = np.percentile(v[hair, 2][near], 60, axis=1).reshape(X.shape) - 1.0
    lim = gaussian_filter(np.where(Y > 149, lim, 99.0).clip(0, 13), (3, 3))
    Z = np.where(Y > 149, np.minimum(Z, lim), Z)
    w = sstep(148, 151, Y)
    Z = gaussian_filter(Z, (2.0, 1.0)) * w + Z * (1 - w)
    p = np.stack([X - 0.1, Y, Z], -1).reshape(-1, 3)
    g = np.arange(len(p)).reshape(X.shape)
    a0, b0, c0, d0 = g[:-1, :-1].ravel(), g[:-1, 1:].ravel(), g[1:, :-1].ravel(), g[1:, 1:].ravel()
    f = np.concatenate([np.stack([a0, b0, c0], 1), np.stack([b0, d0, c0], 1)])
    # 打光用的法線：一半照實際起伏、一半照圓滑的臉型，陰影才不會碎
    q = (p - np.array([-0.1, 145.5, 0])) / np.array([8.8, 13, 10.5]) ** 2
    q /= np.linalg.norm(q, axis=1, keepdims=True)
    n = normals(p, f) * 0.35 + q * 0.65
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    uv = np.stack([(p[:, 0] / C + 432 - FB[0]) / FB[2], (1114 - p[:, 1] / C - FB[1]) / FB[2]], 1)
    d1 = cKDTree(v[hair]).query(p + np.array([0, 0.9, 1.1]))[0]
    w = np.zeros((len(p), len(NAMES)))
    w[:, J["Head"]] = 1
    return dict(v=p, n=n, f=f, uv=uv, w=w, ao=gaussian_filter(np.where(p[:, 1] > 143, sstep(0.45, 1.0, d1), 1.0).reshape(X.shape), 1.3).ravel(), mask=1 - sstep(7.7, 8.35, np.abs(p[:, 0])), cols=cols)


def lower_face(fc):
    """下巴底下到脖子：接在臉的邊緣往後收"""
    n, up = fc["cols"], 20
    g = fc["v"].reshape(-1, n, 3)
    edge = np.concatenate([g[up:0:-1, 0], g[0], g[1:up + 1, -1]])  # 左臉頰 → 下巴 → 右臉頰
    c = np.array([0, 137.5, -2.0])
    rows = [edge]
    for k, t in enumerate((0.35, 0.7, 1.0)):
        q = edge * (1 - t) + (c + (edge - c) * [0.50, 0.0, 0.10]) * t
        q[:, 1] = edge[:, 1] * (1 - t) + np.minimum(edge[:, 1], 137.6) * t + 0.35 * np.sin(np.pi * t)
        rows.append(q)
    p = np.stack(rows)
    m, w_ = p.shape[:2]
    g = np.arange(m * w_).reshape(m, w_)
    a, b, cc, d = g[:-1, :-1].ravel(), g[:-1, 1:].ravel(), g[1:, :-1].ravel(), g[1:, 1:].ravel()
    f = np.concatenate([np.stack([a, cc, b], 1), np.stack([b, cc, d], 1)])
    p = p.reshape(-1, 3)
    nn = normals(p, f)
    if (nn[:, 1].mean()) > 0:
        f, nn = f[:, ::-1], -nn
    w = np.zeros((len(p), len(NAMES)))
    w[:, J["Head"]] = 1
    return dict(name="Skin", v=p, n=nn, f=f, w=w, ao=np.full(len(p), 0.8))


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


def neck():
    """脖子：從高領裡面到下顎後面的一段圓柱，蓋掉雕刻在這裡的碎面"""
    a, ys = np.linspace(0, 2 * np.pi, 25), np.array([131.0, 133, 135, 137.5, 140.5])
    r = np.array([3.6, 3.9, 4.2, 4.4, 4.6])[:, None]
    z = np.array([-1.4, -1.0, -0.7, -0.7, -1.0])[:, None]
    p = np.stack([r * np.sin(a), np.broadcast_to(ys[:, None], (5, 25)), z + r * np.cos(a)], -1).reshape(-1, 3)
    n = np.stack([np.sin(a), np.zeros(25), np.cos(a)], 1)[None].repeat(5, 0).reshape(-1, 3)
    g = np.arange(125).reshape(5, 25)
    q, b, c, d = g[:-1, :-1].ravel(), g[:-1, 1:].ravel(), g[1:, :-1].ravel(), g[1:, 1:].ravel()
    w = np.zeros((125, len(NAMES)))
    t = sstep(130, 137, p[:, 1])
    w[:, J["Neck"]], w[:, J["Head"]] = 1 - t, t
    return dict(v=p, n=n, f=np.concatenate([np.stack([q, b, c], 1), np.stack([b, d, c], 1)]), w=w, ao=np.full(125, 0.5), uv=np.zeros((125, 2)))


# ── 貼圖 ──
def lock_texture(n=1100):
    """髮束貼圖：四種花樣，直向是高度。顏色取自立繪同高度的頭髮"""
    src = np.array(Image.open(os.path.join(SCULPT, "mione_hair.png")).convert("RGB")).astype(float)[:, :1100]
    y = 163.5 - np.arange(n) / n * 66
    key = [(163.5, (240, 156, 126)), (158, (246, 176, 138)), (153, (243, 168, 134)), (148, (233, 150, 128)), (142, (228, 143, 128)), (134, (228, 143, 131)), (127, (222, 140, 134)), (121, (204, 138, 144)), (115, (190, 146, 166)), (109, (170, 150, 184)), (103, (170, 166, 204)), (97.5, (176, 178, 214))]
    ky = np.array([k[0] for k in key])[::-1]
    base = np.stack([np.interp(y, ky, np.array([k[1][c] for k in key])[::-1]) for c in range(3)], 1)
    rng = np.random.default_rng(7)
    out = np.zeros((n, n, 3))
    w = n // 4
    for k in range(4):
        u = np.linspace(-1, 1, w)
        warp = gaussian_filter1d(rng.normal(size=n + 400), 90)[200:-200] * 14
        noise = gaussian_filter1d(rng.normal(size=w * 3), 5) * 3.2 + gaussian_filter1d(rng.normal(size=w * 3), 1.6) * 0.9
        strand = map_coordinates(noise, [(np.arange(w)[None] + w + warp[:, None] * 6)], order=1)
        img = base[:, None] * (1 + 0.075 * np.clip(strand, -1.6, 1.6))[..., None]
        # 頭頂一圈淺金色高光，邊緣一絲一絲
        band = y[:, None] + strand * 1.5 + 2.2 * u[None] ** 2
        shine = sstep(148.5, 150.5, band) * (1 - sstep(154.0, 156.5, band)) + 0.35 * sstep(129, 131, band) * (1 - sstep(133, 136, band))
        img = img + (np.array([255, 222, 180]) - img) * (0.34 * np.clip(shine, 0, 1))[..., None]
        # 邊線：立繪的深莓紅
        line = sstep(0.86, 0.985, np.abs(u))[None] * 0.75
        soft = sstep(0.35, 1.0, np.abs(u))[None] * 0.22
        dark = base[:, None] * np.array([0.58, 0.40, 0.52])
        img = img * (1 - soft[..., None]) + base[:, None] * np.array([0.86, 0.72, 0.80]) * soft[..., None]
        img = img * (1 - line[..., None]) + dark * line[..., None]
        out[:, k * w:(k + 1) * w] = img
    return src, out


def textures(tress):
    body_png = Image.open(os.path.join(SCULPT, "mione_body.png")).convert("RGB")
    body_png.save(os.path.join(ASSETS, "textures", "mione_body.webp"), quality=90, method=6)
    hair = np.array(Image.open(os.path.join(SCULPT, "mione_hair.png")).convert("RGB")).astype(float)
    _, locks = lock_texture(hair.shape[0])
    # 太陽穴的底色：瀏海和頭頂兩片在這裡交接，用同一個漸層才看不出接縫
    y = 163.5 - np.arange(hair.shape[0]) / hair.shape[0] * 66
    k = (0.85 * sstep(136, 140, y) * (1 - sstep(153, 158, y)))[:, None] * sstep(6.8, 9.2, np.abs(((np.arange(1100) / 1100) * HB[2] + HB[0] - 432) * C))[None]
    k = k[..., None]
    tone = gaussian_filter1d(np.median(locks[:, 60:220], 1), 20, axis=0)[:, None]
    hair[:, 1100:2200] = hair[:, 1100:2200] * (1 - k) + tone * k
    Image.fromarray(np.vstack([np.hstack([hair, locks]), tress]).clip(0, 255).astype(np.uint8)).save(os.path.join(ASSETS, "textures", "mione_hair.webp"), quality=90, method=6)


def join(parts):
    o = np.cumsum([0] + [len(p["v"]) for p in parts[:-1]])
    q = {k: np.concatenate([p[k] for p in parts]) for k in ("v", "n", "uv", "w", "ao")}
    q["f"] = np.concatenate([p["f"] + k for p, k in zip(parts, o)])
    return q


def main():
    t0 = time.time()
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    g = Glb()
    root = g.node(root=True, name="Hero")
    first = len(g.doc["nodes"])
    for i, n in enumerate(NAMES):
        p = PARENT[i]
        t, r = (REST[i], ROT[i]) if p < 0 else (ROT[p].T @ (REST[i] - REST[p]), ROT[p].T @ ROT[i])
        g.node(name=n, translation=(np.asarray(t) / 100).round(6).tolist(), rotation=quat(r).round(7).tolist())
    for i, p in enumerate(PARENT):
        g.doc["nodes"][root if p < 0 else first + p].setdefault("children", []).append(first + i)
    m = np.tile(np.eye(4), (len(NAMES), 1, 1))
    m[:, :3, :3], m[:, :3, 3] = ROT, REST / 100
    ibm = np.linalg.inv(m).transpose(0, 2, 1).reshape(-1, 16).astype(np.float32)
    g.doc["skins"] = [{"joints": [first + i for i in range(len(NAMES))], "skeleton": first, "inverseBindMatrices": g.accessor(ibm)}]
    count = {}

    def add(mat, p):
        count[mat] = len(p["f"])
        j, q = B.pack(p["w"])
        c = np.stack([p["ao"], p.get("mask", np.zeros(len(p["v"]))), np.zeros(len(p["v"])), np.ones(len(p["v"]))], 1)
        uv = p.get("uv", np.zeros((len(p["v"]), 2)))
        g.doc["nodes"][root]["children"].append(g.node(name=mat, mesh=g.mesh(mat, [g.primitive(g.material(mat), p["v"] / 100, p["n"], p["f"], uv=uv, joints=j, weights=q, color=c)]), skin=0))

    solid = np.load(os.path.join(SCULPT, "mione_body.npz"))["v"].astype(float)

    def mane(far, *others):
        """整頭頭髮：貼圖上半是瀏海與頭頂，下半是長髮"""
        parts, atlas = mione_tress.build(solid, np.concatenate([q["v"] for q in others]), far)
        for q in others:
            q["uv"] = q["uv"] * [1, 0.5]
        for q in parts:
            q["uv"] = q["uv"] * [1, 0.5] + [0, 0.5]
            q["w"] = hair_weights(q["v"], q["lock"])
        return join([*others, *parts]), atlas
    fc = face()
    add("Face", fc)
    sheet = bangs(fc)
    for name, p in hairpin(sheet):
        add(name, p)
    add("Outfit", join([body(23000), cuffs()]))
    hair, tress = mane(False, front_hair(4000), sheet)
    add("Hair", hair)
    skin = {p["name"]: p for p in hands()}
    for p in skin.values():
        p["uv"] = np.zeros((len(p["v"]), 2))
    chin = lower_face(fc)
    chin["uv"] = np.zeros((len(chin["v"]), 2))
    add("Arms", join([skin["Arms"], chin, neck()]))
    add("Nails", skin["Nails"])
    # 遠看用的低面數版（影子與倒影也用它）
    add("OutfitFar", join([body(4600), cuffs()]))
    add("HairFar", mane(True, front_hair(1400), bangs(fc, 0.6))[0])
    add("FaceFar", face(1.3, 13))
    a = skin["Arms"]
    v, f, w = reduce_to(a["v"], a["f"], 1100, a["w"])
    add("ArmsFar", join([dict(v=v, n=normals(v, f), f=f, uv=np.zeros((len(v), 2)), w=w, ao=np.ones(len(v))), chin, neck()]))
    textures(tress)
    out = os.path.join(ASSETS, "models", "hero_mione.glb")
    g.save(out)
    print(f"輸出 {os.path.normpath(out)} {os.path.getsize(out) / 1e6:.2f} MB，{count}，{time.time() - t0:.0f} 秒")


if __name__ == "__main__":
    main()
