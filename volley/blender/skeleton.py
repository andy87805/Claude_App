"""球員骨架：沿用 Mixamo 的骨頭名稱與綁定方向，比例換成動漫風。單位：公分，Y 向上，面向 +Z。"""
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
D = np.load(os.path.join(HERE, "out", "mixamo.npz"))
_names = [str(n) for n in D["names"]]
_parents = D["parents"]
_rest = D["rest"]
DROP = {n for n in _names if n.endswith("4") or n.endswith("_End")}
SRC = [i for i, n in enumerate(_names) if n not in DROP]
NAMES = [_names[i] for i in SRC]
PARENT = [NAMES.index(_names[_parents[i]]) if _parents[i] >= 0 else -1 for i in SRC]
ROT = np.array([_rest[i][:3, :3] for i in SRC])  # 綁定姿勢的世界旋轉
OLD = np.array([_rest[i][:3, 3] for i in SRC]) * 100
HIP_SCALE = 93.0 / OLD[0][1]

_MAIN = {
    "Hips": (0, 93, 0), "Spine": (0, 101, 0.1), "Spine1": (0, 108.5, -1), "Spine2": (0, 116, -2),
    "Neck": (0, 131.5, -3.4), "Head": (0, 139.5, -2),
    "Shoulder": (4, 127.8, -3.6), "Arm": (13.2, 127.3, -5.2), "ForeArm": (37, 127.3, -5.2), "Hand": (59, 127.3, -5.2),
    "UpLeg": (7.6, 87.5, -1.3), "Leg": (7.6, 47.5, -1.1), "Foot": (7.6, 8, -3.8), "ToeBase": (7.6, 1.5, 5.5),
}


def _place():
    pos = np.zeros((len(NAMES), 3))
    for i, n in enumerate(NAMES):
        side = 1 if n.startswith("Left") else -1 if n.startswith("Right") else 0
        base = n.replace("Left", "").replace("Right", "")
        if base in _MAIN:
            p = np.array(_MAIN[base], float)
            if side:
                p[0] *= side
            pos[i] = p
        else:  # 手指：以手腕為中心縮小
            h = NAMES.index(("Left" if side > 0 else "Right") + "Hand")
            pos[i] = np.array(_MAIN["Hand"], float) * [side, 1, 1] + (OLD[i] - OLD[h]) * 0.84
    return pos


POS = _place()

# 頭髮的彈性骨（執行期用彈簧模擬），掛在 Head 底下。髮型 → 每條鏈的關節位置
TAILS = {
    "Pony": [(0, 156.5, -11), (0, 152, -17), (0, 143, -19.5), (0, 133, -20), (0, 124, -19)],
    "Side": [(8.2, 149, -6), (12.5, 145, -6.5), (14, 137, -5), (14, 129, -3.5)],
    "TwinL": [(8.6, 151, -5), (14.5, 148, -7), (17, 139, -8), (17.5, 129, -8)],
    "TwinR": [(-8.6, 151, -5), (-14.5, 148, -7), (-17, 139, -8), (-17.5, 129, -8)],
    # 放下來的長髮：背後三條、臉旁兩條
    "LooseB": [(0, 147, -10.5), (0, 138, -13.5), (0, 129, -15), (0, 120, -15), (0, 112, -14.5)],
    "LooseL": [(8, 147, -7), (9.2, 138, -11), (10, 129, -14.5), (10.5, 120, -15.5), (11, 112, -15)],
    "LooseR": [(-8, 147, -7), (-9.2, 138, -11), (-10, 129, -14.5), (-10.5, 120, -15.5), (-11, 112, -15)],
    "LockL": [(8, 146, 3.5), (8.2, 137, 5), (7.4, 127, 7)],
    "LockR": [(-8, 146, 3.5), (-8.2, 137, 5), (-7.4, 127, 7)],
}
for _t, _pts in TAILS.items():
    _par = NAMES.index("Head")
    for _k, _p in enumerate(_pts[:-1]):
        NAMES.append(f"Tail{_t}{_k}")
        PARENT.append(_par)
        _par = len(NAMES) - 1
        POS = np.vstack([POS, _p])
        ROT = np.concatenate([ROT, np.eye(3)[None]])
        SRC.append(-1)
J = {n: i for i, n in enumerate(NAMES)}


def world_rest():
    m = np.tile(np.eye(4), (len(NAMES), 1, 1))
    m[:, :3, :3], m[:, :3, 3] = ROT, POS
    return m


def quat(m):
    """旋轉矩陣 → 四元數 (x, y, z, w)，支援批次。"""
    m = np.asarray(m)
    w = np.sqrt(np.maximum(0, 1 + m[..., 0, 0] + m[..., 1, 1] + m[..., 2, 2])) / 2
    x = np.sqrt(np.maximum(0, 1 + m[..., 0, 0] - m[..., 1, 1] - m[..., 2, 2])) / 2
    y = np.sqrt(np.maximum(0, 1 - m[..., 0, 0] + m[..., 1, 1] - m[..., 2, 2])) / 2
    z = np.sqrt(np.maximum(0, 1 - m[..., 0, 0] - m[..., 1, 1] + m[..., 2, 2])) / 2
    x = np.copysign(x, m[..., 2, 1] - m[..., 1, 2])
    y = np.copysign(y, m[..., 0, 2] - m[..., 2, 0])
    z = np.copysign(z, m[..., 1, 0] - m[..., 0, 1])
    q = np.stack([x, y, z, w], -1)
    return q / np.linalg.norm(q, axis=-1, keepdims=True)


def continuous(q):
    q = q.copy()
    for i in range(1, len(q)):
        flip = np.sum(q[i] * q[i - 1], -1) < 0
        q[i][flip] *= -1
    return q


def local_from_world(rw):
    """世界旋轉 (幀, 骨, 3, 3) → 相對父骨的旋轉。"""
    out = rw.copy()
    for i, p in enumerate(PARENT):
        if p >= 0:
            out[:, i] = np.einsum("fji,fjk->fik", rw[:, p], rw[:, i])
    return out


def mixamo_clip(name, start=0, end=None):
    """回傳 (世界旋轉, 髖部位置公分)；比例已換成本專案骨架。尾巴骨頭先跟著頭。"""
    c = D["clip_" + name][start:end]
    n = len(c)
    rw = np.zeros((n, len(NAMES), 3, 3))
    for i, s in enumerate(SRC):
        rw[:, i] = c[:, s, :3, :3] if s >= 0 else 0
    # Mixamo 矩陣可能帶縮放，正規化
    k = [i for i, s in enumerate(SRC) if s >= 0]
    u, _, vt = np.linalg.svd(rw[:, k])
    rw[:, k] = u @ vt
    head = J["Head"]
    for i, s in enumerate(SRC):
        if s < 0:
            rw[:, i] = rw[:, head] @ ROT[head].T
    return rw, c[:, 0, :3, 3] * 100 * HIP_SCALE
