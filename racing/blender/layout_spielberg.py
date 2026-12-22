"""Spielberg 的路線與地形（不需要 Blender，可單獨測試）。

中心線與高度來自公開資料（出處見 data/README.md），介面與 track_layout 相同。
真實的高度圖每格約 6 公尺，路面會被旁邊的山坡影響，直接使用會坑坑洞洞、坡度到 21%，
所以路線的高度要平滑、限制坡度，並把發車格與維修區壓平（看台與車庫是整排的平地基）。
"""
import json
import math
import os

import numpy as np

import track_layout as TL
from track_layout import resample_closed, self_clearance, smooth_closed  # noqa: F401

STEP = TL.STEP
ROAD_WIDTH = TL.ROAD_WIDTH
NAME = "Spielberg"
# 主直線三座；T1、T3 出口與 T9 之前各一座。這些地方路面平、又在彎道外側，看台不會斜一邊或被山坡埋住
GRANDSTANDS = [(-110, 1), (-30, 1), (50, 1), (535, 1), (1485, 1), (3655, 1)]
TREE_MIN_DIST = 110.0
RACING_LINE = "mincurv"
TREE_COVER = 0.35        # 賽道旁大約三分之一有樹林，其餘是開闊的草坡

START_S = 250.0      # 起終點線在第 250 公尺（build_track 的約定）
MIN_RADIUS = 18.0    # 髮夾彎的中心線半徑；再小的話內側路緣石與緩衝帶會擠在一起，車速也會低得不像賽車
MAX_GRADE = 0.116
MAX_WARP = 0.0021    # 坡度 × 曲率的上限（1/公尺）：急彎又陡的路面是扭曲的，懸吊很硬的賽車會有輪子懸空
# 彎心離起終點線的距離（公尺）與方向（-1 右、1 左），用來在曲率裡找出每個彎的範圍
CORNERS = [(450, -1), (1060, 1), (1398, -1), (2200, -1), (2468, -1), (2715, 1), (3070, 1), (3165, -1),
           (3775, -1), (3975, -1)]

_data = None


def _load():
    global _data
    if _data is None:
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "spielberg.json")) as fp:
            d = json.load(fp)
        dem = d["dem"]
        _data = dict(xy=np.array(d["xy"]).reshape(-1, 2), z=np.array(d["z"]),
                     h=np.array(dem["h"], float).reshape(dem["ny"], dem["nx"]) / 10, dem=dem)
        _data["base"] = float(np.floor(_data["z"].min()))
    return _data


def terrain_height(X, Y):
    """真實地形的高度（公尺），0 = 賽道最低點附近；超出資料範圍時沿用邊緣的高度。"""
    d = _load()
    dem, h = d["dem"], d["h"]
    u = np.clip((np.asarray(X, float) - dem["x0"]) / dem["cell"], 0, dem["nx"] - 1.001)
    v = np.clip((np.asarray(Y, float) - dem["y0"]) / dem["cell"], 0, dem["ny"] - 1.001)
    i, j = u.astype(int), v.astype(int)
    a, b = u - i, v - j
    return ((h[j, i] * (1 - a) + h[j, i + 1] * a) * (1 - b)
            + (h[j + 1, i] * (1 - a) + h[j + 1, i + 1] * a) * b) - d["base"]


def sections(names):
    """計時分段點與 DRS 區（與 track_layout.sections 相同格式）：主直線、T1 → T3、T3 → T4。"""
    return {
        "sectors": [names["T3"][1], names["T7"][0]],
        "drs": [[names["T10"][1] + 60, names["T1"][0] - 90], [names["T1"][1] + 60, names["T3"][0] - 90],
                [names["T3"][1] + 60, names["T4"][0] - 90]],
    }


def _heading(pts):
    tan = np.roll(pts, -1, 0) - np.roll(pts, 1, 0)
    tan /= np.linalg.norm(tan, axis=1, keepdims=True)
    h = np.arctan2(tan[:, 1], tan[:, 0])
    dh = (np.roll(h, -1) - np.roll(h, 1) + math.pi) % (2 * math.pi) - math.pi
    return tan, smooth_closed((dh / (2 * STEP))[:, None], 3)[:, 0]


def _relax(values, excess, window=6, spread=8):
    """只在超標的地方附近平滑：excess[i] > 0 代表第 i 點超標。"""
    w = smooth_closed(np.clip(excess * 4, 0, 1)[:, None], spread)
    w = np.clip(w * 2, 0, 1)
    return values + (smooth_closed(values, window) - values) * w


def _limit_grade(z0, limit, iters=1500):
    """在相鄰兩點高度差不超過 limit 的條件下，找最接近 z0 又平順的高度（ADMM；環形所以用 FFT 解）。"""
    n = len(z0)
    w = 2 * np.pi * np.fft.fftfreq(n)
    D = np.exp(1j * w) - 1
    d2 = np.abs(D) ** 2
    lam, smoothness, rho = 1e-3, 40.0, 1.0
    den = lam + smoothness * d2 ** 2 + rho * d2
    v = np.zeros(n)
    u = np.zeros(n)
    for _ in range(iters):
        z = np.fft.ifft((lam * np.fft.fft(z0) + rho * np.conj(D) * np.fft.fft(v - u)) / den).real
        g = np.roll(z, -1) - z
        v = np.clip(g + u, -limit, limit)
        u += g - v
    return z


def _along(s, at, L):
    """沿賽道到某個位置的有向距離（−L/2～L/2）"""
    return (s - at + L / 2) % L - L / 2


def build_centerline():
    d = _load()
    raw, L = resample_closed(np.column_stack([d["xy"], d["z"] - d["base"]]), STEP)
    raw = np.roll(raw, int(round(START_S / STEP)), axis=0)
    pts, z = smooth_closed(raw[:, :2], 4), raw[:, 2]

    # 太急的彎放大一點
    for _ in range(400):
        pts, L = resample_closed(pts, STEP)
        _, k = _heading(pts)
        over = np.abs(k) * MIN_RADIUS - 1
        if over.max() <= 0:
            break
        pts = _relax(pts, over)
    n = len(pts)
    s = np.arange(n) * L / n
    z = np.interp(s / L, np.arange(len(z)) / len(z), z, period=1)

    # 高度：平滑 → 起跑區壓成緩坡 → 限制坡度
    z = smooth_closed(z[:, None], 14)
    at = _along(s, START_S, L)
    flat = 1 - np.clip(np.maximum(-150 - at, at - 90) / 130, 0, 1)
    flat = (flat * flat * (3 - 2 * flat))[:, None]
    level = z[np.abs(at) < 100].mean()
    z = z + (level + (z - level) * 0.35 - z) * flat
    tan, k = _heading(pts)
    tight = np.maximum.reduce([np.roll(np.abs(k), d) for d in range(-6, 7)])
    limit = np.minimum(MAX_GRADE, MAX_WARP / np.maximum(tight, 1e-6))
    limit = smooth_closed(np.minimum.reduce([np.roll(limit, d) for d in range(-14, 15)])[:, None], 8)[:, 0]
    z = smooth_closed(_limit_grade(z[:, 0], limit * STEP * 0.97)[:, None], 16)
    z -= z.min()

    left = np.column_stack([-tan[:, 1], tan[:, 0]])
    bank = np.clip(k * 120, -1, 1) * math.radians(3)
    bank = smooth_closed(bank[:, None], 18)[:, 0]
    return dict(points=np.column_stack([pts, z]), left=left, curvature=k, bank=bank, s=s, length=L, names=_corners(k, L))


def _corners(k, L):
    n = len(k)
    names, prev = {}, 0
    for q, (at, sign) in enumerate(CORNERS):
        c = int(round((at + START_S) / STEP))
        near = np.arange(c - 30, c + 31) % n
        i = int(near[np.argmax(k[near] * sign)])
        limit = 0.35 * k[i] * sign
        a = b = i
        while a > max(prev, i - 45) and k[a - 1] * sign > limit:
            a -= 1
        while b < min(n - 1, i + 45) and k[b + 1] * sign > limit:
            b += 1
        names[f"T{q + 1}"] = (a * L / n, b * L / n)
        prev = b
    return names


if __name__ == "__main__":
    c = build_centerline()
    print("length", round(c["length"]), "m  points", len(c["points"]))
    print("clearance", self_clearance(c["points"]))
    print("elev range", c["points"][:, 2].min(), c["points"][:, 2].max())
    print("sections", {k: (round(a), round(b)) for k, (a, b) in c["names"].items()})
