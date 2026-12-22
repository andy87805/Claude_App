"""自製排球動作：用「髖、軀幹、手腕、腳踝」的關鍵姿勢加上兩骨 IK 求出每根骨頭的旋轉。
單位：公分、度。角色面向 +Z，左手在 +X。pitch 正值＝往前傾。"""
import numpy as np

from skeleton import J, NAMES, PARENT, POS, ROT

FPS = 30


def E(p=0, y=0, r=0):
    p, y, r = np.radians([p, y, r])
    cp, sp, cy, sy, cr, sr = np.cos(p), np.sin(p), np.cos(y), np.sin(y), np.cos(r), np.sin(r)
    X = np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]])
    Y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Z = np.array([[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]])
    return Y @ X @ Z


def unit(v):
    return v / max(np.linalg.norm(v), 1e-9)


def frame(d, f):
    d = unit(d)
    f = unit(f - (f @ d) * d)
    return np.stack([d, f, np.cross(d, f)], 1)


# 預設姿勢（站立準備）
BASE = {
    "hips": (0, 86, 0), "hipr": (8, 0, 0), "chest": (10, 0, 0), "head": (-14, 0, 0),
    "hl": (20, 96, 24), "hr": (-20, 96, 24), "el": (0.7, -0.5, -0.6), "er": (-0.7, -0.5, -0.6),
    "hdl": (0, 0.1, 1), "hdr": (0, 0.1, 1), "pl": (-0.8, -0.5, 0), "pr": (0.8, -0.5, 0),
    "fl": (15, 8, 4), "fr": (-15, 8, -6), "kl": (0.25, 0, 1), "kr": (-0.25, 0, 1),
    "ftl": (0, 14, 0), "ftr": (0, -14, 0), "curl": (18,), "shrug": (0,),
}


def pose(**kw):
    return {k: np.array(kw.get(k, v), float) for k, v in BASE.items()}


def two_bone(root, target, l1, l2, pole):
    d = target - root
    L = np.clip(np.linalg.norm(d), abs(l1 - l2) + 0.5, (l1 + l2) * 0.998)
    u = unit(d)
    a = (l1 * l1 - l2 * l2 + L * L) / (2 * L)
    h = np.sqrt(max(l1 * l1 - a * a, 0))
    n = unit(pole - (pole @ u) * u)
    return root + u * a + n * h, root + u * L


def solve(ps):
    """姿勢參數 → 每根骨頭的世界旋轉與髖部位置。"""
    n = len(NAMES)
    dl = np.tile(np.eye(3), (n, 1, 1))
    pos = np.zeros((n, 3))
    done = {}
    hip = E(*ps["hipr"])
    dl[J["Hips"]], pos[J["Hips"]] = hip, ps["hips"]

    def child(name, delta=None):
        i = J[name]
        p = PARENT[i]
        pos[i] = pos[p] + dl[p] @ (POS[i] - POS[p])
        dl[i] = dl[p] if delta is None else delta
        done[name] = True
        return i

    c = E(*(ps["chest"] / 3))
    for b in ("Spine", "Spine1", "Spine2"):
        child(b, dl[PARENT[J[b]]] @ c)
    h = E(*(ps["head"] / 2))
    for b in ("Neck", "Head"):
        child(b, dl[PARENT[J[b]]] @ h)
    for S, s, w, e, hd, pn in (("Left", 1, "hl", "el", "hdl", "pl"), ("Right", -1, "hr", "er", "hdr", "pr")):
        sh = J[S + "Shoulder"]
        pos[sh] = pos[J["Spine2"]] + dl[J["Spine2"]] @ (POS[sh] - POS[J["Spine2"]])
        # 手舉高時肩膀跟著抬
        up = np.clip((ps[w][1] - pos[sh][1]) / 55, 0, 1)
        fw = np.clip(ps[w][2] / 90, -0.5, 1)
        dl[sh] = dl[J["Spine2"]] @ E(0, -s * 16 * fw, s * (22 * up + ps["shrug"][0]))
        a, f, d = J[S + "Arm"], J[S + "ForeArm"], J[S + "Hand"]
        root = pos[sh] + dl[sh] @ (POS[a] - POS[sh])
        l1, l2 = np.linalg.norm(POS[f] - POS[a]), np.linalg.norm(POS[d] - POS[f])
        el, wr = two_bone(root, ps[w], l1, l2, ps[e])
        rest = frame(np.array([s, 0, 0.0]), np.array([0, 0, 1.0]))
        flex = -(ps[e])
        pos[a], pos[f], pos[d] = root, el, wr
        dl[a] = frame(el - root, flex) @ rest.T
        fore = frame(wr - el, flex) @ rest.T
        hr = frame(np.array([s, 0, 0.0]), np.array([0, -1.0, 0]))
        hand = frame(ps[hd], ps[pn]) @ hr.T
        # 前臂分攤一半的手腕扭轉
        ax = unit(wr - el)
        rel = hand @ fore.T
        tw = np.arctan2(ax @ np.array([rel[2, 1] - rel[1, 2], rel[0, 2] - rel[2, 0], rel[1, 0] - rel[0, 1]]), np.trace(rel) - 1 + 1e-9)
        tw = np.clip(tw, -2.0, 2.0) * 0.5
        K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]])
        dl[f] = (np.eye(3) + np.sin(tw) * K + (1 - np.cos(tw)) * K @ K) @ fore
        dl[d] = hand
        for F in ("Thumb", "Index", "Middle", "Ring", "Pinky"):
            for k in (1, 2, 3):
                ang = ps["curl"][0] * (0.35 if F == "Thumb" else 1) * (0.7 if k == 1 else 1)
                child(f"{S}Hand{F}{k}")
                i = J[f"{S}Hand{F}{k}"]
                dl[i] = dl[PARENT[i]] @ E(0, 0, -s * ang)
    for S, s, an, kn, ft in (("Left", 1, "fl", "kl", "ftl"), ("Right", -1, "fr", "kr", "ftr")):
        a, f, d = J[S + "UpLeg"], J[S + "Leg"], J[S + "Foot"]
        root = pos[J["Hips"]] + hip @ (POS[a] - POS[J["Hips"]])
        l1, l2 = np.linalg.norm(POS[f] - POS[a]), np.linalg.norm(POS[d] - POS[f])
        kp, ap = two_bone(root, ps[an], l1, l2, ps[kn])
        rest1 = frame(POS[f] - POS[a], np.array([0, 0, -1.0]))
        rest2 = frame(POS[d] - POS[f], np.array([0, 0, -1.0]))
        pos[a], pos[f], pos[d] = root, kp, ap
        dl[a] = frame(kp - root, -ps[kn]) @ rest1.T
        dl[f] = frame(ap - kp, -ps[kn]) @ rest2.T
        dl[d] = E(*ps[ft])
        child(S + "ToeBase")
    head = J["Head"]
    for i, nm in enumerate(NAMES):
        if nm.startswith("Tail"):
            dl[i] = dl[head]
    return dl @ ROT, pos[J["Hips"]].copy()


def clip(keys, ease=True):
    """keys: [(秒, 姿勢), ...] → (世界旋轉, 髖部位置)。以 30 fps 取樣。"""
    T = np.array([k[0] for k in keys])
    n = int(round(T[-1] * FPS)) + 1
    rw, hp = [], []
    for i in range(n):
        t = min(i / FPS, T[-1])
        k = max(0, min(np.searchsorted(T, t, side="right") - 1, len(T) - 2))
        u = (t - T[k]) / (T[k + 1] - T[k])
        if ease:
            u = u * u * (3 - 2 * u)
        a, b = keys[k][1], keys[k + 1][1]
        r, h = solve({q: a[q] * (1 - u) + b[q] * u for q in a})
        rw.append(r), hp.append(h)
    return np.array(rw), np.array(hp)


def with_(p, **kw):
    q = dict(p)
    q.update({k: np.array(v, float) for k, v in kw.items()})
    return q


# ── 關鍵姿勢 ──
READY = pose(hips=(0, 72, -4), hipr=(26, 0, 0), chest=(14, 0, 0), head=(-34, 0, 0), hl=(22, 78, 36), hr=(-22, 78, 36),
             hdl=(-0.2, 0.2, 1), hdr=(0.2, 0.2, 1), pl=(-0.6, 0.6, 0.2), pr=(0.6, 0.6, 0.2), fl=(24, 8, 6), fr=(-24, 8, -4), kl=(0.45, 0, 1), kr=(-0.45, 0, 1))
PLAT = with_(READY, hips=(0, 70, -8), hipr=(22, 0, 0), chest=(6, 0, 0), hl=(3.4, 76, 44), hr=(-3.4, 76, 44), el=(0.5, -1, -0.1), er=(-0.5, -1, -0.1),
             hdl=(-0.12, -0.45, 1), hdr=(0.12, -0.45, 1), pl=(-0.25, 1, 0.4), pr=(0.25, 1, 0.4), curl=(48,), shrug=(4,))
PLAT_UP = with_(PLAT, hips=(0, 80, -3), hipr=(12, 0, 0), hl=(3.4, 104, 50), hr=(-3.4, 104, 50), hdl=(-0.12, 0.1, 1), hdr=(0.12, 0.1, 1))
SET_H = pose(hips=(0, 80, -2), hipr=(4, 0, 0), chest=(-8, 0, 0), head=(-28, 0, 0), hl=(9.5, 160, 13), hr=(-9.5, 160, 13), el=(1, -0.35, 0.35), er=(-1, -0.35, 0.35),
             hdl=(0.25, 1, -0.25), hdr=(-0.25, 1, -0.25), pl=(-0.65, 0.35, 0.8), pr=(0.65, 0.35, 0.8), fl=(13, 8, 7), fr=(-13, 8, -7), curl=(24,))
SET_UP = with_(SET_H, hips=(0, 92, 1), chest=(-5, 0, 0), hl=(12, 180, 17), hr=(-12, 180, 17), hdl=(0.35, 1, 0.45), hdr=(-0.35, 1, 0.45), curl=(6,),
               fl=(13, 11, 7), fr=(-13, 11, -7), ftl=(18, 14, 0), ftr=(18, -14, 0))
AIR = pose(hips=(0, 93, 0), hipr=(2, 0, 0), chest=(0, 0, 0), head=(-10, 0, 0), hl=(26, 122, 20), hr=(-26, 122, 20), fl=(9, 14, -8), fr=(-9, 18, -16),
           ftl=(48, 6, 0), ftr=(52, -6, 0))
COCK = pose(hips=(0, 93, 0), hipr=(-8, -34, 0), chest=(-24, -34, 0), head=(4, 52, 0), hl=(16, 176, 34), hr=(-26, 156, -22), el=(1, -0.3, 0), er=(-1, 0.35, -0.5),
            hdl=(0, 1, 0.3), hdr=(0.25, 0.75, -0.6), pl=(0, -0.3, 1), pr=(0.4, 0.5, 0.9), fl=(10, 26, -28), fr=(-12, 34, -38), kl=(0.15, -0.2, 1), kr=(-0.2, -0.2, 1),
            ftl=(62, 4, 0), ftr=(70, -6, 0), curl=(10,))
HIT = with_(COCK, hipr=(4, 14, 0), chest=(8, 16, -10), head=(-14, -20, 0), hl=(18, 104, 14), hr=(-10, 191, 26), er=(-1, 0.1, -0.3), hdl=(0.1, -0.5, 1), hdr=(0.05, 0.75, 0.75),
            pr=(0.05, -0.7, 0.75), pl=(-1, -0.2, 0), fl=(11, 18, -4), fr=(-10, 20, -14), ftl=(44, 6, 0), ftr=(48, -6, 0), curl=(4,))
FOLLOW = with_(HIT, hipr=(16, 26, 0), chest=(34, 26, -4), head=(-30, -30, 0), hr=(14, 84, 40), hdr=(0.5, -0.8, 0.5), pr=(0.6, -0.1, -0.7), hl=(28, 100, -12),
               fl=(12, 16, 6), fr=(-11, 18, -4), er=(-1, 0.2, 0.2))
LAND = with_(READY, hips=(0, 74, 0), hipr=(20, 0, 0), hl=(28, 92, 22), hr=(-28, 92, 22))
BLOCK = pose(hips=(0, 93, 0), hipr=(4, 0, 0), chest=(4, 0, 0), head=(-12, 0, 0), hl=(14, 184, 22), hr=(-14, 184, 22), el=(1, 0, -0.2), er=(-1, 0, -0.2), hdl=(0.15, 1, 0.3), hdr=(-0.15, 1, 0.3),
             pl=(-0.15, -0.3, 1), pr=(0.15, -0.3, 1), fl=(9, 12, 0), fr=(-9, 12, 0), ftl=(46, 6, 0), ftr=(46, -6, 0), curl=(2,), shrug=(10,))
SERVE = pose(hips=(0, 89, -2), hipr=(2, -22, 0), chest=(6, -8, 0), head=(2, 26, 0), hl=(12, 107, 34), hr=(-14, 112, 30), hdl=(-0.35, 0.05, 1), hdr=(0.5, 0.1, 0.8), pl=(-0.1, 1, 0.1),
             pr=(0.5, -0.8, 0.1), fl=(8, 8, 18), fr=(-11, 8, -18), kl=(0.05, 0, 1), kr=(-0.4, 0, 1), ftl=(0, 0, 0), ftr=(0, -38, 0), curl=(22,))
SERVE_UP = with_(SERVE, hips=(0, 88, -8), hipr=(-6, -34, 0), chest=(-18, -26, 0), head=(-6, 50, 0), hl=(12, 160, 40), hr=(-28, 148, -22), er=(-1, 0.3, -0.5), hdl=(0, 0.6, 1),
                 pl=(0, 1, -0.4), hdr=(0.2, 0.8, -0.55), pr=(0.4, 0.5, 0.9), curl=(14,))
SERVE_HIT = with_(SERVE, hips=(0, 91, 8), hipr=(6, 12, 0), chest=(6, 14, -8), head=(-10, -18, 0), hl=(18, 100, 16), hr=(-10, 188, 28), er=(-1, 0.1, -0.3), hdr=(0.05, 0.8, 0.7),
                  pr=(0.05, -0.6, 0.8), hdl=(0, -0.5, 1), pl=(-1, 0, 0), fr=(-10, 14, -20), ftr=(42, -20, 0), curl=(4,))
SERVE_END = with_(SERVE_HIT, hips=(0, 86, 18), hipr=(14, 24, 0), chest=(26, 22, 0), head=(-26, -28, 0), hr=(12, 82, 52), hdr=(0.4, -0.8, 0.5), pr=(0.6, 0, -0.7), fr=(-8, 8, 38), ftr=(0, -8, 0), fl=(9, 10, 0), ftl=(20, 0, 0))
DIVE1 = pose(hips=(0, 62, 18), hipr=(52, 0, 0), chest=(8, 0, 0), head=(-46, 0, 0), hl=(9, 66, 84), hr=(-9, 66, 84), el=(1, -0.2, 0), er=(-1, -0.2, 0), hdl=(-0.1, 0, 1), hdr=(0.1, 0, 1),
             pl=(-0.2, 1, 0), pr=(0.2, 1, 0), fl=(10, 26, -34), fr=(-10, 10, -48), kl=(0.2, -0.6, 1), kr=(-0.2, -0.6, 1), ftl=(80, 0, 0), ftr=(60, 0, 0), curl=(8,))
DIVE2 = with_(DIVE1, hips=(0, 38, 30), hipr=(84, 0, 0), chest=(-10, 0, 0), head=(-58, 0, 0), hl=(8, 34, 122), hr=(-8, 34, 122), fl=(10, 38, -52), fr=(-10, 46, -48), kl=(0.2, -1, 0.1), kr=(-0.2, -1, 0.1),
              ftl=(150, 0, 0), ftr=(155, 0, 0))
DIVE3 = with_(DIVE2, hips=(0, 13.5, 34), hipr=(88, 0, 0), chest=(-22, 0, 0), head=(-52, 0, 0), hl=(10, 9, 126), hr=(-10, 9, 126), pl=(0, -1, 0), pr=(0, -1, 0), fl=(11, 22, -48), fr=(-11, 30, -44))
PUSH = pose(hips=(0, 36, 20), hipr=(62, 0, 0), chest=(4, 0, 0), head=(-50, 0, 0), hl=(24, 8, 66), hr=(-24, 8, 66), el=(1, 0.3, -0.4), er=(-1, 0.3, -0.4), hdl=(0, 0, 1), hdr=(0, 0, 1),
            pl=(0, -1, 0), pr=(0, -1, 0), fl=(12, 9, 22), fr=(-12, 10, -26), ftl=(0, 8, 0), ftr=(56, 0, 0), kl=(0.5, 0.2, 1), kr=(-0.4, -0.5, 1), curl=(4,))
SIT = pose(hips=(0, 15, -22), hipr=(-22, 0, 0), chest=(20, 0, 0), head=(6, 0, 0), hl=(30, 8, -44), hr=(-30, 8, -44), el=(1, 0, -0.6), er=(-1, 0, -0.6), hdl=(0.4, 0, -1), hdr=(-0.4, 0, -1),
           pl=(0, -1, 0), pr=(0, -1, 0), fl=(17, 9, 38), fr=(-17, 9, 32), kl=(0.3, 1, 0.3), kr=(-0.3, 1, 0.3), curl=(4,))
STAND = pose(hips=(0, 92, 0), hipr=(0, 0, 0), chest=(2, 0, 0), head=(-2, 0, 0), hl=(20, 74, 6), hr=(-20, 74, 6), hdl=(0, -1, 0.1), hdr=(0, -1, 0.1), pl=(-1, 0, 0), pr=(1, 0, 0),
             fl=(9, 8, 0), fr=(-9, 8, 0), ftl=(0, 8, 0), ftr=(0, -8, 0))
REF_L = with_(STAND, hl=(66, 132, 8), hdl=(1, 0, 0.1), pl=(0, 0, 1), chest=(0, 6, 0), head=(0, 18, 0), curl=(3,))
REF_R = with_(STAND, hr=(-66, 132, 8), hdr=(-1, 0, 0.1), pr=(0, 0, 1), chest=(0, -6, 0), head=(0, -18, 0), curl=(3,))
BENCH = pose(hips=(0, 52, -8), hipr=(-6, 0, 0), chest=(14, 0, 0), head=(-8, 0, 0), hl=(11, 60, 26), hr=(-11, 60, 26), hdl=(-0.2, -0.3, 1), hdr=(0.2, -0.3, 1), pl=(0, -1, 0), pr=(0, -1, 0),
             fl=(12, 8, 34), fr=(-12, 8, 34), kl=(0.1, 1, 0.6), kr=(-0.1, 1, 0.6), ftl=(0, 8, 0), ftr=(0, -8, 0))


def breathe(p, dy=1.0, T=2.0):
    q = with_(p, hips=p["hips"] - [0, dy, 0], hl=p["hl"] - [0, dy * 1.4, 0], hr=p["hr"] - [0, dy * 1.4, 0], chest=p["chest"] + [1.5, 0, 0])
    return [(0, p), (T / 2, q), (T, p)]


CLIPS = {
    "ready": (breathe(READY), True), "receive_hold": (breathe(PLAT, 0.8), True),
    "receive": ([(0, PLAT), (0.1, PLAT_UP), (0.28, PLAT_UP), (0.55, READY)], False),
    "set_hold": (breathe(SET_H, 0.8), True), "set": ([(0, SET_H), (0.09, SET_UP), (0.3, SET_UP), (0.55, READY)], False),
    "air": ([(0, LAND), (0.16, AIR), (0.7, AIR)], False), "spike_hold": ([(0, LAND), (0.2, COCK), (0.7, COCK)], False),
    "spike": ([(0, COCK), (0.05, HIT), (0.12, HIT), (0.3, FOLLOW), (0.55, FOLLOW)], False),
    "block": ([(0, with_(BLOCK, hl=(18, 140, 26), hr=(-18, 140, 26))), (0.12, BLOCK), (0.7, BLOCK)], False),
    "serve_hold": (breathe(SERVE, 0.6), True), "serve_charge": ([(0, SERVE), (1.0, SERVE_UP)], False),
    "serve": ([(0, SERVE_UP), (0.06, SERVE_HIT), (0.12, SERVE_HIT), (0.36, SERVE_END), (0.75, READY)], False),
    "dive": ([(0, LAND), (0.12, DIVE1), (0.3, DIVE2), (0.45, DIVE3), (0.75, DIVE3), (1.05, PUSH), (1.35, READY)], False),
    "knocked": ([(0, LAND), (0.16, SIT), (0.5, SIT), (0.9, READY)], False),
    "stand": (breathe(STAND, 0.5, 3.0), True), "bench": (breathe(BENCH, 0.5, 3.0), True),
    "ref_left": ([(0, STAND), (0.25, REF_L), (1.5, REF_L), (1.8, STAND)], False), "ref_right": ([(0, STAND), (0.25, REF_R), (1.5, REF_R), (1.8, STAND)], False),
}
