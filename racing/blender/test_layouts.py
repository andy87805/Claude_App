"""賽道路線測試（只需要 numpy，不需要 Blender）：python3 racing/blender/test_layouts.py"""
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import track_layout as TL  # noqa: E402
import layout_spielberg as LS  # noqa: E402

fails = 0


def check(ok, msg):
    global fails
    print(("  ok   " if ok else "  FAIL ") + msg)
    fails += not ok


c = LS.build_centerline()
P, k = c["points"], c["curvature"]
z, n, L = P[:, 2], len(P), c["length"]
check(4270 < L < 4350, f"一圈 {L:.0f} 公尺")
gap = np.linalg.norm((np.roll(P, -1, 0) - P)[:, :2], axis=1)
check(1.9 < gap.min() and gap.max() < 2.1, f"取樣間距 {gap.min():.2f}–{gap.max():.2f} 公尺，首尾相接")
check(60 < np.ptp(z) < 72, f"高低差 {np.ptp(z):.1f} 公尺")
grade = np.abs(np.roll(z, -1) - np.roll(z, 1)) / 4.0
check(grade.max() <= 0.125, f"最大坡度 {grade.max() * 100:.1f}%")
check(1 / np.abs(k).max() >= 15, f"最急的彎半徑 {1 / np.abs(k).max():.1f} 公尺")
warp = np.abs((np.roll(z, -1) - np.roll(z, 1)) / 4.0 * k).max()
check(warp < 0.0023, f"急彎的坡度放緩（坡度 × 曲率最大 {warp:.4f}）")
crest = np.abs(np.roll(z, -3) + np.roll(z, 3) - 2 * z).max() / 36
check(crest < 1 / 450, f"坡頂與谷底夠平順（最小半徑 {1 / crest:.0f} 公尺）")
turn = np.degrees(k.sum() * 2.0)
check(abs(turn + 360) < 3, f"順時針一圈（轉了 {turn:.1f} 度）")
names = c["names"]
check(list(names) == [f"T{i}" for i in range(1, 11)], "10 個彎，照順序命名")
v = [names[f"T{i}"] for i in range(1, 11)]
check(all(a < b for a, b in v) and all(v[i][1] <= v[i + 1][0] for i in range(9)) and v[-1][1] < L, "彎道範圍不重疊")
i0 = 125
check(np.ptp(z[i0 - 60:i0 + 30]) < 2.0, f"發車格到看台幾乎是平的（差 {np.ptp(z[i0 - 60:i0 + 30]):.2f} 公尺）")
check(np.abs(k[i0 - 60:i0 + 60]).max() < 1 / 400, "發車格在直線上")
d = TL.self_clearance(P)[0]
check(d > 60, f"不相鄰的路段最近 {d:.0f} 公尺")
t = LS.terrain_height(P[:, 0], P[:, 1])
check(np.abs(t - z).max() < 6, f"地形和路線高度一致（最多差 {np.abs(t - z).max():.1f} 公尺）")

with open(os.path.join(HERE, "..", "web", "assets", "track.json")) as fp:
    old = np.array(json.load(fp)["points"]).reshape(-1, 3)
new = TL.build_centerline()["points"]
check(new.shape == old.shape and np.abs(new - old).max() < 1e-6, "第一條賽道的路線沒有變")

print(f"\n{fails} 項失敗" if fails else "\n全部通過")
sys.exit(1 if fails else 0)
