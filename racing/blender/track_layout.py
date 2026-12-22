"""原創賽道「Apex Valley Circuit」的中心線計算（不需要 Blender，可單獨測試）。

用「海龜繪圖」描述直線與彎道，再自動調整直線長度讓賽道剛好閉合，
最後平滑化（產生緩和曲線）並加上高低起伏、路寬與傾斜角。
"""
import math

import numpy as np

# ('S', 長度) 直線；('C', 角度°, 半徑) 彎道，角度正 = 左彎、負 = 右彎（順時針賽道）
LAYOUT = [
    ("S", 450, "main"),          # 主直線（起終點，向東）
    ("C", -95, 30, "T1"),        # 東北角：重煞車右彎
    ("S", 120),
    ("C", 40, 90, "T2"),
    ("S", 100),
    ("C", -35, 110, "T3"),
    ("S", 380),                  # 東側往南
    ("C", 35, 45, "T4"),         # 減速彎
    ("S", 25),
    ("C", -35, 45, "T5"),
    ("S", 200),
    ("C", -60, 120, "T6"),       # 東南角
    ("S", 150),
    ("C", -30, 200, "T7"),
    ("S", 800, "back"),          # 後直線（往西，DRS）
    ("C", -150, 25, "T8"),       # 髮夾彎
    ("S", 120),
    ("C", 60, 85, "T9"),
    ("S", 200),                  # 西側往北
    ("C", -50, 150, "T10"),      # S 彎
    ("S", 20),
    ("C", 50, 150, "T11"),
    ("S", 350),
    ("C", -60, 65, "T12"),       # 西北角
    ("S", 60),
    ("C", None, 200, "T13"),     # 最後一彎：角度自動算到剛好轉滿一圈
    ("S", 150),
]

STEP = 2.0          # 取樣間距（公尺）
ROAD_WIDTH = 14.0   # 路寬（公尺）

# 給 build_track.py 用的場地設定（每條賽道各自一份）
NAME = "Apex Valley Circuit"
GRANDSTANDS = [(-110, 1), (-30, 1), (50, 1)]  # （離起終點線的公尺數，1 左／-1 右）
TREE_MIN_DIST = 70.0    # 遠處的樹離賽道至少多遠
TREE_COVER = None       # None = 整圈都有樹林
RACING_LINE = None      # None = 網頁端原本的賽車線算法
terrain_height = None   # None = 用公式產生丘陵


def sections(names):
    """計時分段點（第 2、3 段的起點）與 DRS 區的起訖，單位都是沿賽道的公尺數。"""
    return {
        "sectors": [names["T7"][0], names["T11"][1]],
        "drs": [[names["back"][0] + 60, names["back"][1] - 90], [names["T13"][1] + 30, names["main"][1] - 90]],
    }


def _turtle(layout, lengths):
    x = y = 0.0
    h = 0.0
    pts = [(x, y)]
    total_turn = sum(seg[1] for seg in layout if seg[0] == "C" and seg[1] is not None)
    si = 0
    for seg in layout:
        if seg[0] == "S":
            L = lengths[si]
            si += 1
            n = max(1, int(round(L)))
            for k in range(n):
                x += math.cos(h) * L / n
                y += math.sin(h) * L / n
                pts.append((x, y))
        else:
            ang = seg[1] if seg[1] is not None else (-360 - total_turn)
            R = seg[2]
            arc = abs(math.radians(ang)) * R
            n = max(2, int(round(arc)))
            dh = math.radians(ang) / n
            for k in range(n):
                h += dh
                x += math.cos(h - dh / 2) * arc / n
                y += math.sin(h - dh / 2) * arc / n
                pts.append((x, y))
    return np.array(pts), h


def closed_centerline():
    straights = [seg for seg in LAYOUT if seg[0] == "S"]
    lengths = np.array([s[1] for s in straights], float)
    # 每條直線的方向（只與彎道角度有關，與長度無關）
    dirs = []
    h = 0.0
    total_turn = sum(seg[1] for seg in LAYOUT if seg[0] == "C" and seg[1] is not None)
    for seg in LAYOUT:
        if seg[0] == "S":
            dirs.append((math.cos(h), math.sin(h)))
        else:
            ang = seg[1] if seg[1] is not None else (-360 - total_turn)
            h += math.radians(ang)
    D = np.array(dirs).T  # 2 x n
    # 解最小修正量：讓終點回到起點
    for _ in range(3):
        pts, _ = _turtle(LAYOUT, lengths)
        err = pts[-1] - pts[0]
        W = np.diag(lengths / lengths.max())  # 長直線多改一點
        delta = -W @ D.T @ np.linalg.solve(D @ W @ D.T, err)
        lengths = lengths + delta
    if (lengths < 15).any():
        raise ValueError(f"賽道無法閉合（直線長度變成負的）：{np.round(lengths, 1)}")
    pts, _ = _turtle(LAYOUT, lengths)
    return pts[:-1], lengths


def resample_closed(pts, step):
    seg = np.linalg.norm(np.diff(np.vstack([pts, pts[:1]]), axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    L = s[-1]
    n = int(round(L / step))
    t = np.linspace(0, L, n, endpoint=False)
    closed = np.vstack([pts, pts[:1]])
    out = np.stack([np.interp(t, s, closed[:, i]) for i in range(pts.shape[1])], 1)
    return out, L


def smooth_closed(arr, window):
    k = np.hanning(window * 2 + 1)
    k /= k.sum()
    pad = np.concatenate([arr[-window:], arr, arr[:window]])
    return np.stack([np.convolve(pad[:, i], k, "valid") for i in range(arr.shape[1])], 1)


def build_centerline():
    raw, lengths = closed_centerline()
    pts, L = resample_closed(raw, 1.0)
    pts = smooth_closed(pts, 9)            # 約 ±9 m 的緩和曲線
    pts, L = resample_closed(pts, STEP)
    n = len(pts)
    s = np.arange(n) * L / n
    # 高低起伏（主直線附近保持平坦）
    u = s / L
    z = 7.0 * np.sin(2 * math.pi * u - 0.6) + 3.0 * np.sin(6 * math.pi * u + 1.3) + 1.5 * np.sin(10 * math.pi * u)
    flat = np.exp(-((np.minimum(u, 1 - u)) / 0.06) ** 2)
    z = z * (1 - flat) + z[0] * flat
    z -= z.min()
    z = smooth_closed(z[:, None], 20)[:, 0]

    p3 = np.column_stack([pts, z])
    # 切線、水平法向、曲率
    tan = np.roll(pts, -1, 0) - np.roll(pts, 1, 0)
    tan /= np.linalg.norm(tan, axis=1, keepdims=True)
    left = np.column_stack([-tan[:, 1], tan[:, 0]])
    heading = np.unwrap(np.arctan2(tan[:, 1], tan[:, 0]))
    dh = np.roll(heading, -1) - np.roll(heading, 1)
    dh = (dh + math.pi) % (2 * math.pi) - math.pi
    curvature = dh / (2 * STEP)            # 正 = 左彎
    curvature = smooth_closed(curvature[:, None], 3)[:, 0]
    # 彎道微傾斜（外高內低，最多約 3°）
    bank = np.clip(curvature * 120, -1, 1) * math.radians(3)
    bank = smooth_closed(bank[:, None], 10)[:, 0]

    # 區段資訊
    names = {}
    acc = 0.0
    si = 0
    total_turn = sum(seg[1] for seg in LAYOUT if seg[0] == "C" and seg[1] is not None)
    for seg in LAYOUT:
        if seg[0] == "S":
            ln = lengths[si]
            si += 1
        else:
            ang = seg[1] if seg[1] is not None else (-360 - total_turn)
            ln = abs(math.radians(ang)) * seg[2]
        label = seg[-1] if isinstance(seg[-1], str) else None
        if label:
            names[label] = (acc, acc + ln)
        acc += ln
    scale = L / acc
    names = {k: (a * scale, b * scale) for k, (a, b) in names.items()}
    return dict(points=p3, left=left, curvature=curvature, bank=bank, s=s, length=L, names=names)


def self_clearance(pts, min_sep_s=150.0):
    """不相鄰路段之間的最小距離（檢查賽道有沒有太靠近或交叉）。"""
    P = pts[:, :2]
    n = len(P)
    best = (1e9, 0, 0)
    for i in range(0, n, 2):
        d = np.linalg.norm(P - P[i], axis=1)
        idx = np.arange(n)
        sep = np.minimum(np.abs(idx - i), n - np.abs(idx - i)) * STEP
        d[sep < min_sep_s] = 1e9
        j = int(np.argmin(d))
        if d[j] < best[0]:
            best = (float(d[j]), i, j)
    return best


if __name__ == "__main__":
    c = build_centerline()
    print("length", round(c["length"]), "m  points", len(c["points"]))
    print("clearance", self_clearance(c["points"]))
    print("elev range", c["points"][:, 2].min(), c["points"][:, 2].max())
    print("sections", {k: (round(a), round(b)) for k, (a, b) in c["names"].items()})
