"""把 Spielberg 的公開路線與地形整理成 blender/data/spielberg.json（出處見 blender/data/README.md）。

    python3 racing/tools/fetch_spielberg.py <racetrack-database>/tracks/Spielberg.csv

路線檔是以公尺為單位的平面座標（x 東、y 北），沒有附經緯度；原點的位置是讓「沿路線取樣的地形」最平順的地方，
也就是真正的路面（山坡上鋪路的地方會被整平，偏離幾十公尺就會變崎嶇）。需要 numpy、pillow 與網路。
"""
import io
import json
import math
import os
import sys
import urllib.request

import numpy as np
from PIL import Image

LAT, LON, Z = 47.2197, 14.7647, 14
XS, YS = range(8861, 8866), range(5745, 5750)
URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
MARGIN, CELL = 900.0, 20.0
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "blender", "data", "spielberg.json")


def tiles():
    m = np.zeros((256 * len(YS), 256 * len(XS)))
    for i, x in enumerate(XS):
        for j, y in enumerate(YS):
            with urllib.request.urlopen(URL.format(z=Z, x=x, y=y), timeout=30) as r:
                a = np.asarray(Image.open(io.BytesIO(r.read())).convert("RGB")).astype(float)
            m[j * 256:j * 256 + 256, i * 256:i * 256 + 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    return m


def main(path):
    M = tiles()
    n = 2 ** Z * 256
    X0 = (LON + 180) / 360 * n - XS[0] * 256
    Y0 = (1 - math.asinh(math.tan(math.radians(LAT))) / math.pi) / 2 * n - YS[0] * 256
    mpp = 40075016.7 * math.cos(math.radians(LAT)) / n

    def height(x, y):
        u, v = X0 + np.asarray(x) / mpp, Y0 - np.asarray(y) / mpp
        i, j = u.astype(int), v.astype(int)
        a, b = u - i, v - j
        return (M[j, i] * (1 - a) + M[j, i + 1] * a) * (1 - b) + (M[j + 1, i] * (1 - a) + M[j + 1, i + 1] * a) * b

    raw = np.loadtxt(path, delimiter=",")[:, :2]
    seg = np.linalg.norm(np.diff(np.vstack([raw, raw[:1]]), axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    t = np.arange(0, s[-1], 5.0)
    closed = np.vstack([raw, raw[:1]])
    xy = np.stack([np.interp(t, s, closed[:, i]) for i in (0, 1)], 1)

    k = np.hanning(19)
    k /= k.sum()

    def rough(ox, oy):
        z = height(xy[:, 0] + ox, xy[:, 1] + oy)
        return np.std(z - np.convolve(np.r_[z[-9:], z, z[:9]], k, "valid"))

    best = min((rough(ox, oy), ox, oy) for ox in range(100, 181, 5) for oy in range(60, 141, 5))
    _, ox, oy = best
    z = height(xy[:, 0] + ox, xy[:, 1] + oy)
    print("平移", ox, oy, "粗糙度", round(best[0], 3), "高度", z.min().round(1), z.max().round(1))

    mn, mx = xy.min(0) - MARGIN, xy.max(0) + MARGIN
    nx, ny = (int(np.ceil((mx[i] - mn[i]) / CELL)) + 1 for i in (0, 1))
    gx, gy = np.meshgrid(mn[0] + np.arange(nx) * CELL, mn[1] + np.arange(ny) * CELL)
    h = height(gx + ox, gy + oy)
    data = {
        "xy": np.round(xy, 2).ravel().tolist(),
        "z": np.round(z, 2).tolist(),
        "dem": {"x0": round(float(mn[0]), 2), "y0": round(float(mn[1]), 2), "cell": CELL, "nx": nx, "ny": ny,
                "h": np.round(h * 10).astype(int).ravel().tolist()},
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w") as fp:
        json.dump(data, fp, separators=(",", ":"))
    print(OUT, os.path.getsize(OUT) // 1024, "KB")


if __name__ == "__main__":
    main(sys.argv[1])
