"""汐暮 澪音的長捲髮：把她四視圖與立繪上畫的頭髮，貼到照輪廓彎出來的曲面上，髮尾沿畫好的捲度裁切。

後髮與兩側是一片連續曲面（背面圖＋側面圖拼成一張展開圖），內層是正面看到的長捲髮，
胸前兩束照正面圖的輪廓鼓成有厚度的髮束。
"""
import os

import numpy as np
from PIL import Image, ImageDraw
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import distance_transform_edt, gaussian_filter, gaussian_filter1d, label, map_coordinates, maximum_filter
from scipy.spatial import cKDTree

from sdf import sstep

SCULPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sculpt")
C = 0.1567                                     # 立繪畫布 1 像素＝幾公分
P = 0.2395                                     # 四視圖 1 像素＝幾公分
TOP = 163.6
SIZE = (3300, 1100)                            # 這幾片在頭髮貼圖下半部的範圍
SLOT = {"shell": (0, 0, 1800, 1100), "inner": (1800, 0, 1005, 992), "sideR": (2810, 0, 189, 878), "sideL": (3004, 0, 177, 874)}
YS = (163.45, 92.5)                            # 展開圖由上到下的高度


def load(name):
    a = np.array(Image.open(os.path.join(SCULPT, f"mione_tress_{name}.png")).convert("RGBA")).astype(float)
    return a[..., :3], a[..., 3] / 255


def curve(*k):
    k = np.array(sorted(k), float)
    return lambda y: PchipInterpolator(k[:, 0], k[:, 1], extrapolate=True)(np.clip(y, k[0, 0], k[-1, 0]))


# 圖上的寬度、厚度量到的是「站著不動、頭髮很蓬」；往下收一些，手臂活動才不會一直撞到
squeeze = curve((163.6, 1), (138, 1), (122, 0.88), (92, 0.80))
half = curve((163.6, 0.5), (163.0, 3.2), (161.5, 6.4), (159, 9.0), (156, 11.0), (152, 12.5), (147, 13.2), (142, 13.6), (138, 14.6), (134, 16.2), (130, 19.0), (126, 22.6), (122, 24.8), (118, 26.6), (112, 29.8), (104, 30.8), (92, 30.8))
back_tex = curve((163.6, -2.2), (163.0, 4.0), (161.5, 7.2), (159, 10.2), (156, 12.3), (152, 14.2), (147, 15.3), (142, 15.7), (138, 16.3), (134, 17.6), (130, 19.4), (126, 21.6), (122, 25.0), (118, 26.6), (112, 28.6), (104, 30.4), (92, 30.4))
back_geo = curve((163.6, -1.8), (163.0, 3.4), (161.5, 6.4), (159, 9.4), (156, 11.4), (152, 13.2), (147, 14.2), (142, 14.6), (138, 15.0), (134, 15.8), (130, 17.0), (126, 18.6), (122, 20.0), (118, 21.0), (112, 21.8), (104, 22.0), (92, 21.6))
centre = curve((163.6, -1.6), (150, -1.0), (138, -1.6), (130, -4.0), (122, -7.5), (112, -9.0), (92, -9.0))
wrap = curve((163.6, 122), (150, 120), (140, 118), (134, 108), (129.5, 82), (126.5, 66), (122, 63), (92, 66))
full = curve((163.6, 84), (134, 84), (126, 74), (120, 66), (92, 68))   # 背面圖攤到多大的角度
inset = curve((163.6, 0.93), (126, 0.93), (114, 1.0), (92, 1.0))      # 背面圖避開最外圈的描線
# 側面圖上，頭髮前緣與肩上下緣的輪廓（四視圖像素）
EDGE = [(806, 40), (802, 56), (803, 66), (807, 78), (810, 95), (811, 108), (814, 120), (817, 130), (817, 136), (815, 142), (821, 140), (822, 150), (823, 160), (827, 168), (832, 160), (838, 153), (843, 160), (849, 156), (855, 168), (862, 178), (872, 190), (884, 203), (889, 215), (886, 232), (880, 250), (876, 350), (990, 350), (990, 40)]


def section(t, y, clear=None):
    """t：-1（她的右側前緣）→ 0（正後方）→ 1。回傳位置與貼圖上的 x、z（公分）"""
    phi = np.radians(wrap(y)) * t
    a, zc, b = half(y), centre(y), back_geo(y)
    b = np.maximum(b, clear(y)) if clear is not None else b
    s, c = np.sin(phi), np.cos(phi)
    depth = np.where(c > 0, b + zc, 12.0)                                # 往後的半徑；前半圈用頭的寬度
    x, z = a * squeeze(y) * s, zc - depth * c
    bt = back_tex(y) + zc
    return np.stack([x, y, z], -1), a * inset(y) * np.clip(np.abs(phi) / np.radians(full(y)), 0, 1) ** 0.92 * np.sign(t), zc - np.where(c > 0, bt * 0.97, 12.0) * c


def sample(img, x, y):
    f = lambda ch: map_coordinates(ch, [y, x], order=1, mode="nearest")
    return np.stack([f(img[..., i]) for i in range(3)], -1) if img.ndim == 3 else f(img)


def bake():
    """展開圖：背面圖和側面圖沿著顏色最接近的一條線接起來"""
    w, h = SLOT["shell"][2:]
    t, y = np.meshgrid(np.linspace(-1, 1, w), np.linspace(*YS, h))
    _, xt, zt = section(t, y)
    py = 47 + (TOP - y) / P
    bc, ba = load("back")
    lc, la = load("left")
    u, v = (1147.5 - xt / P - 1012) * 5, (py - 40) * 5
    q = (824 - zt / P - 760) * 5
    B, Ba = sample(bc, u, v), sample(ba, u, v)
    L, La = sample(lc, q, v), sample(la, q, v)
    phi = np.radians(wrap(y)) * np.abs(t)
    low = sstep(128, 136, y)                                             # 肩膀以下側面被外套擋住，全部用背面圖
    cost = np.abs(gaussian_filter(B, (3, 3, 0)) - gaussian_filter(L, (3, 3, 0))).sum(-1) / 60 + 3 * np.abs(Ba - La) + 6 * np.abs(np.degrees(phi) - 62) / 20
    side = np.zeros_like(t)
    for sgn in (1, -1):
        c = cost[:, ::1 if sgn > 0 else -1][:, w // 2:]
        acc, step = c.copy(), 3
        for r in range(1, h):
            m = np.min([np.roll(acc[r - 1], k) + abs(k) * 0.05 for k in range(-step, step + 1)], 0)
            m[:4] = m[-4:] = 1e9
            acc[r] += m
        path = np.zeros(h, int)
        path[-1] = np.argmin(acc[-1])
        for r in range(h - 2, -1, -1):
            lo = max(path[r + 1] - step, 0)
            path[r] = lo + np.argmin(acc[r, lo:path[r + 1] + step + 1])
        k = 1 / (1 + np.exp(-(np.arange(c.shape[1])[None] - path[:, None]) / 5.0))
        side[:, w // 2:] += k if sgn > 0 else 0
        if sgn < 0:
            side[:, :w - w // 2] += k[:, ::-1]
    side *= low
    rgb = B * (1 - side[..., None]) + L * side[..., None]
    m = Image.new("L", (400 * 4, 400 * 4))
    ImageDraw.Draw(m).polygon([((a - 700) * 4, b * 4) for a, b in EDGE], fill=255)
    m = gaussian_filter(np.array(m).astype(float) / 255, 2.5)
    out = sample(m, (824 - zt / P - 700) * 4, py * 4)
    top = sstep(126, 131, y)
    al = np.where(np.abs(t) > 0.957, 0, np.minimum(np.where(phi > np.radians(50), out, 1), top + (1 - top) * Ba))
    ok = al > 0.55
    i = distance_transform_edt(~ok, return_indices=True)[1]
    return rgb[i[0], i[1]], al


def sheet(pos, tex, slot, alpha, bulge=0.0, detail=None, rim=True, inset=0.05):
    """規則格子曲面 pos[r, c] 沿 alpha 的輪廓裁切。tex[r, c]＝在自己那塊貼圖裡的像素"""
    x0, y0, w, h = SLOT[slot]
    px = 1.0
    m = alpha > 0.5
    sd = gaussian_filter(distance_transform_edt(m) - distance_transform_edt(~m), 1.6)
    f0 = sample(sd, tex[..., 0], tex[..., 1]) - 2.0
    edge = (tex[..., 0] < 1) | (tex[..., 0] > w - 2) | (tex[..., 1] < 0) | (tex[..., 1] > h - 1)
    F = np.where(edge, np.minimum(f0, -px), f0).ravel()
    V, T = [tuple(p) for p in pos.reshape(-1, 3)], [tuple(p) for p in tex.reshape(-1, 2)]
    R, K = pos.shape[:2]
    g = np.arange(R * K).reshape(R, K)
    a, b, c, d = g[:-1, :-1].ravel(), g[:-1, 1:].ravel(), g[1:, :-1].ravel(), g[1:, 1:].ravel()
    tri = np.concatenate([np.stack([a, c, b], 1), np.stack([b, c, d], 1)])
    s = F[tri] > 0
    out = [tuple(q) for q in tri[s.all(1)]]
    made, border = {}, []
    pv, pt = pos.reshape(-1, 3), tex.reshape(-1, 2)
    for q in tri[s.any(1) & ~s.all(1)]:
        poly, cut = [], []
        for k in range(3):
            i, j = q[k], q[(k + 1) % 3]
            if F[i] > 0:
                poly.append(i)
            if (F[i] > 0) != (F[j] > 0):
                key = (min(i, j), max(i, j))
                if key not in made:
                    e = F[i] / (F[i] - F[j])
                    made[key] = len(V)
                    V.append(tuple(pv[i] + (pv[j] - pv[i]) * e)), T.append(tuple(pt[i] + (pt[j] - pt[i]) * e))
                cut.append(made[key]), poly.append(made[key])
        out += [(poly[0], poly[k], poly[k + 1]) for k in range(1, len(poly) - 1)]
        border.append(cut)
    v, f, t = np.array(V), np.array(out), np.array(T)
    used, inv = np.unique(f, return_inverse=True)
    v, t, f = v[used], t[used], inv.reshape(-1, 3)
    uv = np.stack([(x0 + np.clip(t[:, 0], 1, w - 2)) / SIZE[0], (y0 + np.clip(t[:, 1], 1, h - 2)) / SIZE[1]], 1)
    return v, f, uv


def relief(rgb, amount, fine, broad):
    """畫上去的亮暗 → 起伏：亮的髮束高、暗的縫隙低"""
    g = rgb.mean(-1)
    d = gaussian_filter(g, fine) - gaussian_filter(g, broad)
    return np.clip(d / 22, -1, 1) * amount


def vertex_normals(v, f):
    n = np.zeros_like(v)
    c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3):
        np.add.at(n, f[:, k], c)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def finish(v, f, uv, guide, lock, ao):
    """guide：這片應該朝哪裡。法線一半照起伏、一半照整體，陰影才乾淨"""
    n = vertex_normals(v, f)
    if np.sum(n * guide) < 0:
        f, n = f[:, ::-1], -n
    n = n * 0.35 + guide / np.maximum(np.linalg.norm(guide, axis=1, keepdims=True), 1e-6) * 0.65
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    return dict(v=v, n=n, f=f, uv=uv, lock=np.full(len(v), float(lock)), ao=np.full(len(v), float(ao)))


def build(solid, cap, far=False):
    """solid：身體的頂點（公分），頭髮要在它外面；cap：頭頂雕刻與瀏海的頂點，側片要蓋在它外面。回傳各片的 list 與貼圖下半部"""
    q = solid[(np.abs(solid[:, 0]) < 15) & (solid[:, 1] > 90) & (solid[:, 1] < 140)]
    ky = np.arange(90, 141, 1.0)
    need = np.array([-(q[np.abs(q[:, 1] - k) < 1.2][:, 2].min(initial=0)) for k in ky]) + 1.3
    clear = lambda y: np.interp(y, ky, gaussian_filter1d(need, 1.5)) * (np.asarray(y) < 140)
    rgb, al = bake()
    W, H = SLOT["shell"][2:]
    out = []
    # ── 後髮與兩側 ──
    rows, cols = (26, 30) if far else (74, 94)
    y = YS[0] + (YS[1] - YS[0]) * np.linspace(0, 1, rows) ** 1.25
    T, Y = np.meshgrid(np.linspace(-1, 1, cols), y)
    p, _, _ = section(T, Y, clear)
    tex = np.stack([(T + 1) / 2 * (W - 1), (YS[0] - Y) / (YS[0] - YS[1]) * (H - 1)], -1)
    # 側片往外推到瀏海雕刻外面
    zs, hs = np.arange(-14, 9, 0.5), np.arange(140, 166, 0.5)
    for s in (1, -1):
        q = cap[(cap[:, 0] * s > 3) & (cap[:, 2] > -14) & (cap[:, 2] < 8.4) & (cap[:, 1] > 140)]
        g = np.zeros((len(hs), len(zs)))
        np.maximum.at(g, (((q[:, 1] - 140) / 0.5).astype(int).clip(0, len(hs) - 1), ((q[:, 2] + 14) / 0.5).astype(int).clip(0, len(zs) - 1)), q[:, 0] * s)
        g = gaussian_filter(maximum_filter(g, 3), 1.3)
        push = map_coordinates(g, [(Y - 140) / 0.5, (p[..., 2] + 14) / 0.5], order=1, mode="nearest") + 0.35
        k = sstep(0.35, 0.6, np.abs(T)) * (1 - sstep(157, 162, Y)) * sstep(140, 143, Y) * (T * s > 0)
        p[..., 0] = np.where((k > 0) & (p[..., 0] * s < push), p[..., 0] * (1 - k) + push * s * k, p[..., 0])
    guide = p - np.array([0, 0, 1.0]) * centre(Y)[..., None]
    guide[..., 1] = np.maximum(Y - 148, 0) * 0.9 - (Y < 148) * 1.5
    unit = guide / np.linalg.norm(guide, axis=-1, keepdims=True)
    lift = sample(relief(rgb, 0.9, 17, 48), tex[..., 0], tex[..., 1]) * (1 - sstep(152, 160, Y)) * (1 - 0.7 * sstep(0.5, 0.65, np.abs(T)) * sstep(122, 130, Y))
    wave = 0.7 * (1 - sstep(116, 136, Y)) * np.sin(T * 17 + Y * 0.21)
    v, f, uv = sheet(p + unit * (lift + wave)[..., None], tex, "shell", al)
    gd = v - np.stack([np.zeros(len(v)), np.zeros(len(v)), centre(v[:, 1])], 1)
    gd[:, 1] = np.maximum(v[:, 1] - 148, 0) * 0.9 - 1.0
    out.append(finish(v, f, uv, gd, 0, 1))
    # 底下再墊一層：往旁邊錯開，髮尾之間才不會空空的
    if not far:
        low = Y[:, 0] < 128
        p2, _, _ = section(T * 0.86, Y, clear)
        t2 = tex.copy()
        t2[..., 0] = (T * 0.86 + 1) / 2 * (W - 1)
        shift = 130 * (1 - sstep(118, 134, Y))
        t2[..., 0], t2[..., 1] = t2[..., 0] + shift, np.minimum(t2[..., 1] + shift * 0.35, H - 1)
        g2 = p2 - np.array([0, 0, 1.0]) * centre(Y)[..., None]
        g2[..., 1] = 0
        g2 /= np.linalg.norm(g2, axis=-1, keepdims=True)
        v, f, uv = sheet((p2 - g2 * 1.5)[low][:, ::2], t2[low][:, ::2], "shell", al)
        out.append(finish(v, f, uv, v - [0, 0, -9], 0, 0.62))
    # ── 內層：從正面看到的長捲髮 ──
    ic, ia = load("inner")
    b = (229.6, 71.6, 402, 396.8)
    rows, cols = (22, 26) if far else (34, 44)
    X, Y = np.meshgrid(np.linspace(b[0], b[0] + b[2], cols), np.linspace(b[1], b[1] + b[3], rows))
    xt, y = (X - 432) * C, (1114 - Y) * C
    r = np.clip(np.abs(xt) / np.maximum(half(y) * 0.98, 1), 0, 1)
    z = centre(y) - (np.maximum(back_geo(y), clear(y)) + centre(y) - 1.6) * np.sqrt(1 - r ** 2)
    tex = np.stack([(X - b[0]) / b[2] * (ia.shape[1] - 1), (Y - b[1]) / b[3] * (ia.shape[0] - 1)], -1)
    z = z + sample(relief(ic, 0.6, 10, 30), tex[..., 0], tex[..., 1]) * sstep(8, 12, np.abs(xt))
    hy = 1114 * C - (b[1] + np.arange(ia.shape[0]) / ia.shape[0] * b[3]) * C
    hx = np.abs((b[0] + np.arange(ia.shape[1]) / ia.shape[1] * b[2] - 432) * C)
    ia = ia * (hx[None] < 0.84 * half(hy)[:, None]) * ((hy > 119) & (hy < 157))[:, None]   # 只補脖子後面，不從側面露出來
    v, f, uv = sheet(np.stack([xt * squeeze(y) * 0.97, y, z], -1), tex, "inner", ia)
    out.append(finish(v, f, uv, np.stack([-v[:, 0] * 0.02, np.full(len(v), 0.25), np.ones(len(v))], 1), 0, 0.95))
    # ── 兩側的大捲髮：正面看得到的輪廓，鼓成有厚度的髮束，掛在手臂後面 ──
    rows_, cols_ = np.arange(ic.shape[0]), np.arange(ic.shape[1])
    hy = 1114 * C - (b[1] + rows_ / ic.shape[0] * b[3]) * C
    hx = (b[0] + cols_ / ic.shape[1] * b[2] - 432) * C
    k = C * b[2] / ic.shape[1]
    raw = load("inner")[1]
    for s in (1, -1):
        a1 = raw * (hx * s > curve((150, 14), (140, 13.6), (133, 14.6), (126, 17.0), (118, 20), (110, 22), (92, 22))(hy)[:, None]) * (hy < 128.5)[:, None]
        part, _ = label(a1 > 0.5)
        a1 = a1 * (part == np.bincount(part.ravel())[1:].argmax() + 1)   # 只留連在一起的主體
        sd = distance_transform_edt(a1 > 0.5) * k
        puff = gaussian_filter(np.sqrt(np.clip(1 - (1 - np.minimum(sd / 1.5, 1)) ** 2, 0, 1)) * np.minimum(sd * 1.5, 1.5), 3.0)
        rows, cols = (18, 9) if far else (58, 29)
        X, Y = np.meshgrid(np.linspace(b[0], b[0] + b[2] * 0.46, cols) if s < 0 else np.linspace(b[0] + b[2] * 0.54, b[0] + b[2], cols), np.linspace(b[1] + 170, b[1] + b[3], rows))
        x, y = (X - 432) * C, (1114 - Y) * C
        tex = np.stack([(X - b[0]) / b[2] * (raw.shape[1] - 1), (Y - b[1]) / b[3] * (raw.shape[0] - 1)], -1)
        h = sample(puff, tex[..., 0], tex[..., 1])
        base = curve((140, -6), (133, -9.5), (127, -13.0), (120, -15.0), (108, -15.5), (92, -14.0))(y) + 1.2 * np.sin(y * 0.22 + s) * (1 - sstep(118, 130, y))
        for side_ in ((1,) if far else (1, -1)):
            v, f, uv = sheet(np.stack([x * 0.94, y, base + side_ * h], -1), tex, "inner", a1)
            out.append(finish(v, f, uv, np.stack([np.full(len(v), s * 0.35), np.full(len(v), 0.15), np.full(len(v), side_ * 0.9)], 1), 0, 1))
    # ── 胸前兩束 ──
    ground = solid[(solid[:, 2] > 0) & (np.abs(solid[:, 0]) < 22) & (solid[:, 1] > 105)]
    tree = cKDTree(ground[:, :2])
    rest = curve((146, -1.0), (139, -0.8), (135, 0.0), (130, 2.2), (125, 3.0), (120, 3.2), (112, 4.2))

    def chest(x, y, above):
        near = tree.query_ball_point(np.stack([np.ravel(x), np.ravel(y)], 1), 1.6)
        top = np.array([np.percentile(ground[i, 2], 70) if len(i) else -99 for i in near]).reshape(np.shape(x))
        return np.maximum(rest(y), top + above)
    for s, name, box in ((-1, "sideR", (346.78, 130.5, 53.16, 246.93)), (1, "sideL", (465.46, 130.5, 49.78, 245.81))):
        c1, a1 = load(name)
        hh = 1114 * C - (box[1] + np.arange(a1.shape[0]) / a1.shape[0] * box[3]) * C      # 每一列的高度
        xx = (box[0] + np.arange(a1.shape[1]) / a1.shape[1] * box[2] - 432) * C * s
        a1 = a1 * (hh < 144.5)[:, None] * (np.abs(xx[None] - 9.4) < 1.2 + 0.75 * np.maximum(144.5 - hh, 0)[:, None])
        k = C * box[2] / a1.shape[1]
        sd = distance_transform_edt(a1 > 0.5) * k
        wide = gaussian_filter1d(np.maximum(sd.max(1), 0.3), 25)[:, None]
        puff = gaussian_filter(np.sqrt(np.clip(1 - (1 - np.minimum(sd / wide, 1)) ** 2, 0, 1)) * wide * 1.2, 2.0)
        rows, cols = (18, 6) if far else (62, 16)
        X, Y = np.meshgrid(np.linspace(box[0], box[0] + box[2], cols), np.linspace(box[1] + 58, box[1] + box[3], rows))
        x, y = (X - 432) * C, (1114 - Y) * C
        tex = np.stack([(X - box[0]) / box[2] * (a1.shape[1] - 1), (Y - box[1]) / box[3] * (a1.shape[0] - 1)], -1)
        mid = (a1 * xx[None]).sum(1) / np.maximum(a1.sum(1), 1)
        mid = np.interp(-y[:, 0], -hh[a1.sum(1) > 3], mid[a1.sum(1) > 3])
        h = sample(puff, tex[..., 0], tex[..., 1])
        base = gaussian_filter1d(chest(mid * s, y[:, 0], 0.1), 0.05 * rows)[:, None] + h.max(1, keepdims=True) * 0.45
        for side_ in ((1,) if far else (1, -1)):
            v, f, uv = sheet(np.stack([x, y, base + side_ * h * (1 if side_ > 0 else 0.7)], -1), tex, name, a1)
            c = np.interp(-v[:, 1], -y[:, 0], mid) * s
            g = np.stack([(v[:, 0] - c) * 0.45, np.full(len(v), 0.1), np.full(len(v), side_ * 0.8)], 1)
            out.append(finish(v, f, uv, g, 1, 1))
    atlas = np.zeros((SIZE[1], SIZE[0], 3))
    atlas[:] = (228, 143, 128)
    for name, img in (("shell", rgb), ("inner", ic), ("sideR", load("sideR")[0]), ("sideL", load("sideL")[0])):
        x0, y0, w, h = SLOT[name]
        atlas[y0:y0 + h, x0:x0 + w] = img[:h, :w]
    return out, atlas
