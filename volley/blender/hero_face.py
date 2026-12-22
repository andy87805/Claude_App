"""高精細臉部：立體五官、會眨的眼瞼、可動的眼球、睫毛、眉毛與表情變形。原創造型，單位公分。"""
import numpy as np
from scipy.interpolate import PchipInterpolator, RegularGridInterpolator

import body as B
from sdf import cone, decimate, ellipsoid, grad_normals, mesh, smax, smin, sstep

MOODS = ["blink", "happy", "focus", "sad"]
EYE = np.array([3.06, 148.65])  # 左眼中心
EW = 1.90                      # 半寬
MOUTH = 143.95
MW = 1.62


def mirror(p):
    q = p.copy()
    q[..., 0] = np.abs(q[..., 0])
    return q


# 臉型截面：高度 → 半寬、正面 z、背面 z
_Y = [140.8, 141.3, 142.2, 143.6, 145.4, 147.4, 149.6, 152.5, 156.0, 159.0]
_A = PchipInterpolator(_Y, [1.0, 1.95, 3.12, 4.62, 5.66, 6.22, 6.68, 7.20, 6.7, 4.6])
_ZF = PchipInterpolator(_Y, [6.8, 7.55, 7.98, 8.28, 8.62, 8.85, 8.95, 9.15, 7.9, 5.2])
_ZB = PchipInterpolator(_Y, [4.4, 3.4, 2.0, -0.4, -3.2, -4.5, -5.0, -5.0, -4.6, -3.0])


def face_loft(q):
    y = np.clip(q[..., 1], _Y[0], _Y[-1])
    a, zf, zb = _A(y), _ZF(y), _ZB(y)
    c, b = (zf + zb) / 2, (zf - zb) / 2
    k = (np.abs(q[..., 0] / a) ** 2.15 + np.abs((q[..., 2] - c) / b) ** 2.15) ** (1 / 2.15)
    d = (k - 1) * np.minimum(a, b)
    return smax(d, np.maximum(_Y[0] - q[..., 1], q[..., 1] - _Y[-1]), 0.9)


def skull(q):
    """沒有眼睛、嘴巴細節的頭形"""
    d = ellipsoid(q, (0, 151.4, -0.4), (7.95, 9.0, 8.9))
    d = smin(d, face_loft(q), 1.2)
    d = smin(d, ellipsoid(q, (3.7, 147.1, 5.7), (2.1, 1.6, 2.0)), 2.6)            # 顴骨
    d = smin(d, ellipsoid(q, (0, 141.9, 7.0), (1.25, 0.95, 1.25)), 1.4)           # 下巴
    d = smin(d, ellipsoid(q, (1.7, 143.9, 6.3), (2.1, 1.9, 2.1)), 1.8)            # 嘴部的弧面
    d = smax(d, -ellipsoid(q, (3.0, 149.1, 11.2), (2.5, 1.35, 2.7)), 1.5)         # 眼窩
    d = smin(d, ellipsoid(q, (3.25, 148.7, 6.25), (2.35, 1.9, 2.2)), 0.7)         # 眼球撐起眼皮
    d = smin(d, cone(q, (0, 150.3, 8.35), (0, 147.6, 9.5), 0.34, 0.32), 1.1)     # 鼻樑
    d = smin(d, ellipsoid(q, (0, 147.0, 9.72), (0.46, 0.43, 0.52)), 0.7)         # 鼻頭
    d = smin(d, ellipsoid(q, (0.58, 146.76, 8.95), (0.38, 0.34, 0.55)), 0.45)      # 鼻翼
    return d


def _front():
    xs, ys, zs = np.arange(0, 8.41, 0.1), np.arange(138, 160.01, 0.1), np.arange(13, -1, -0.1)
    g = np.stack(np.meshgrid(xs, ys, zs, indexing="ij"), -1)
    d = skull(g)
    inside = d < 0
    k = np.argmax(inside, -1)
    k = np.where(inside.any(-1), np.maximum(k, 1), len(zs) - 1)
    a, b = np.take_along_axis(d, k[..., None] - 1, -1)[..., 0], np.take_along_axis(d, k[..., None], -1)[..., 0]
    t = np.clip(a / np.where(np.abs(a - b) < 1e-9, 1e-9, a - b), 0, 1)
    return RegularGridInterpolator((xs, ys), zs[k - 1] - 0.1 * t, bounds_error=False, fill_value=None)


_F = _front()


def front(x, y):
    """臉正面在 (x, y) 的 z"""
    x, y = np.broadcast_arrays(np.abs(x), y)
    return _F(np.stack([np.clip(x, 0, 8.3), np.clip(y, 138.2, 159.8)], -1))


# ── 眼睛開口（u：-1 眼頭 → +1 眼尾）：杏仁形，眼尾微揚 ──
def up(u):
    c = np.clip(np.abs(u), 0, 1)
    a, b = np.where(u < 0, 2.0, 2.3), np.where(u < 0, 0.95, 0.85)
    return 1.20 * (1 - c ** a) ** b + 0.20 * u


def lo(u):
    c = np.clip(np.abs(u), 0, 1)
    return -0.80 * (1 - c ** 2.2) ** 0.90 * (1 + 0.10 * u) + 0.20 * u


def opening(x, y):
    u, v = (x - EYE[0]) / EW, y - EYE[1]
    return np.maximum(np.maximum(v - up(u), lo(u) - v), (np.abs(u) - 1) * EW)


def lip_line(x):
    t = np.abs(x) / MW
    return MOUTH + 0.09 * np.exp(-(t / 0.22) ** 2) * -1 + 0.10 * t ** 2


def head(p):
    q = mirror(p)
    x, y, z = q[..., 0], q[..., 1], q[..., 2]
    d = skull(q)
    zf = front(x, y)
    face = z > zf - 1.0
    # 雙眼皮的淺摺
    u, v = (x - EYE[0]) / EW, y - EYE[1]
    fold = np.exp(-((v - up(u) - 0.36) / 0.10) ** 2) * (1 - sstep(0.6, 1.0, np.abs(u)))
    d = d + np.where(face, 0.05 * fold, 0)
    # 嘴唇：上唇有唇峰、下唇飽滿，嘴角收進去；人中與下唇下方的凹陷
    t, m = np.clip(x / MW, 0, 1.2), y - lip_line(x)
    w = np.clip(1 - t ** 2, 0, 1) ** 0.7
    bow = 1 - 0.30 * np.exp(-(t / 0.12) ** 2)
    lip = 0.24 * bow * np.exp(-((m - 0.26) / 0.26) ** 2) + 0.33 * np.exp(-((m + 0.36) / 0.32) ** 2)
    d = d - np.where(face, lip * w, 0)
    d = d + np.where(face, 0.16 * np.exp(-(x / 1.1) ** 2 - ((m + 1.0) / 0.32) ** 2), 0)
    d = d + np.where(face, 0.06 * np.exp(-(x / 0.24) ** 2 - ((m - 1.1) / 0.5) ** 2), 0)
    d = d + np.where(face, 0.10 * np.exp(-((x - MW * 1.02) / 0.22) ** 2 - (m / 0.28) ** 2), 0)
    # 鼻孔
    d = smax(d, -ellipsoid(q, (0.34, 146.42, 9.25), (0.16, 0.10, 0.26)), 0.14)
    # 耳朵
    ear = ellipsoid(q, (7.75, 149.1, -0.7), (0.85, 2.7, 1.75))
    ear = smax(ear, -ellipsoid(q, (8.7, 149.4, -0.5), (0.7, 1.75, 1.0)), 0.35)
    ear = smin(ear, ellipsoid(q, (7.9, 148.4, 0.7), (0.4, 0.5, 0.4)), 0.3)
    d = smin(d, ear, 0.5)
    # 脖子、胸鎖乳突肌、鎖骨
    d = smin(d, cone(q, (0, 143, -2.4), (0, 130, -3.8), 2.95, 3.35), 1.5)
    d = smin(d, cone(q, (3.6, 145, -2.8), (1.1, 129.6, -0.3), 0.7, 0.5), 1.6)
    d = smin(d, cone(q, (0, 129.5, -3.6), (9, 126.5, -4.6), 4.0, 3.6), 3.6)
    d = smin(d, cone(q, (1.3, 129.3, 0.2), (9.5, 129.4, -3.2), 0.6, 0.6), 1.0)
    # 挖出眼睛與嘴巴的開口
    d = smax(d, -np.maximum(opening(x, y), zf - 1.5 - z), 0.12)
    slit = np.maximum(np.abs(m) - 0.17 * np.sqrt(np.clip(1 - t ** 2, 0, 1)) + 0.02, x - MW)
    d = smax(d, -np.maximum(slit, zf - 1.0 - z), 0.07)
    # 衣服底下的皮膚往內縮，動作再大也不會穿出領口
    r = np.linalg.norm((q - np.array([0, 132.6, -2.4])) / np.array([1, 0.72, 1]), axis=-1)
    hide = np.where(y < 134, B.jersey_solid(q, False) + 0.25 + 1.0 * sstep(5.2, 6.6, r), -9.0)
    return smax(smax(d, hide, 0.3), -(q[..., 1] - 126.5), 0.3)


# ── 嘴型 ──
def mouth_shape(v, mood):
    """回傳移動後的頂點。模型原本嘴巴微張，base＝閉上"""
    x, y, z = v[:, 0], v[:, 1], v[:, 2]
    ax = np.abs(x)
    m = y - lip_line(ax)
    t = np.clip(ax / MW, 0, 1)
    near = sstep(4.5, 6.5, z)
    side = np.where(m > 0, 1.0, -1.0)
    arch = np.sqrt(np.clip(1 - t ** 2, 0, 1))
    wide = np.exp(-(np.maximum(ax - MW, 0) / 1.1) ** 2)
    out = v.copy()
    # 收合
    out[:, 1] -= near * side * 0.15 * arch * wide * np.exp(-(np.maximum(np.abs(m) - 0.17, 0) / 0.45) ** 2)
    corner = np.exp(-((ax - MW * 0.95) / 0.75) ** 2 - (m / 0.9) ** 2) * near
    if mood == "happy":
        fall = np.exp(-(np.maximum(-m - 0.8, 0) / 1.5) ** 2)
        out[:, 1] -= near * (m <= 0) * 1.12 * (1 - t ** 2.4) ** 0.7 * wide * fall
        out[:, 1] += near * (m > 0) * 0.12 * arch * np.exp(-(m / 0.8) ** 2) + 0.42 * corner
        out[:, 0] += np.sign(x) * 0.38 * corner
        out[:, 2] -= 0.22 * corner
        out[:, 1] += 0.16 * np.exp(-((ax - 3.9) / 1.4) ** 2 - ((y - 146.9) / 1.0) ** 2) * near  # 臉頰上推
    elif mood == "focus":
        out[:, 1] -= 0.10 * corner
        out[:, 0] -= np.sign(x) * 0.10 * corner
    elif mood == "sad":
        out[:, 1] -= 0.26 * corner
        out[:, 1] += near * 0.10 * np.exp(-(x / 0.8) ** 2 - (m / 0.6) ** 2)
    else:
        out[:, 1] += 0.22 * corner  # 平常帶一點點笑意
    return out


def _grid_faces(nu, nv, flip=False):
    f = []
    for j in range(nv - 1):
        for i in range(nu - 1):
            a, b, c, d = j * nu + i, j * nu + i + 1, (j + 1) * nu + i, (j + 1) * nu + i + 1
            f += [[a, c, b], [b, c, d]] if not flip else [[a, b, c], [b, d, c]]
    return np.array(f)


def _facing(v, f, n):
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    return f[:, ::-1] if np.sum(fn * n[f[:, 0]]) < 0 else f


def _meet(mood, u):
    """眼瞼的下緣（上眼瞼）與上緣（下眼瞼）位置"""
    U, L = up(u), lo(u)
    arc = np.sqrt(np.clip(1 - u ** 2, 0, 1))
    if mood == "blink":
        m = L + 0.10 * arc
        return m, L
    if mood == "happy":
        m = 0.20 * u + 0.46 * (1 - np.abs(u) ** 2.0) - 0.06
        return m, m - 0.02
    if mood == "focus":
        return U - (0.20 - 0.05 * u) * arc, L + 0.08 * arc
    if mood == "sad":
        return U - (0.15 + 0.12 * u) * arc, L + 0.03 * arc
    return U + 0.0, L


def _pt(x, y, dz, s):
    return np.stack([s * x, y, front(x, y) + dz], -1)


def lids(mood, s):
    """上下眼瞼：貼著眼球滑動的薄片"""
    nu, nv = 25, 6
    u = np.linspace(-1.04, 1.04, nu)
    x = EYE[0] + u * EW
    U, L = up(u), lo(u)
    a, b = _meet(mood, u)
    rows = []
    for top, end in ((U + 0.10, a), (L - 0.10, b)):
        for k in np.linspace(0, 1, nv):
            yy = top + (end - top) * k
            bulge = 0.05 * np.sqrt(np.clip(1 - u ** 2, 0, 1)) * min(1, k * 2.5)
            rows.append(_pt(x, EYE[1] + yy, -0.06 + bulge - 0.12 * (k == 0), s))
    return np.concatenate(rows)


SPIKES = ((0.55, 0.10, 0.7), (0.78, 0.17, 0.95), (1.00, 0.30, 1.22))  # 眼尾的睫毛束：位置、長度、方向


def lashes(mood, s):
    """上睫毛（一條有厚度的弧加幾撮翹起的毛）、下睫毛、雙眼皮線"""
    nu = 33
    u = np.linspace(-1.05, 1.1, nu)
    x = EYE[0] + u * EW
    a, b = _meet(mood, u)
    closed = {"blink": 1.0, "happy": 0.55}.get(mood, 0.0)
    thick = np.interp(u, [-1.05, -0.8, -0.3, 0.4, 0.9, 1.1], [0.02, 0.09, 0.17, 0.24, 0.29, 0.06]) * (1 - 0.35 * closed)
    y0 = EYE[1] + a - 0.05
    lift = np.interp(u, [-1.05, 0.6, 1.1], [0.0, 0.02, 0.20]) * (1 - closed)
    pop = np.interp(u, [-1.05, -0.3], [0.1, 1.0])  # 眼頭貼著臉，側面才不會勾起來
    rows = [_pt(x, y0, 0.02, s), _pt(x, y0 + thick * 0.5 + lift, 0.16 * pop, s), _pt(x, y0 + thick + lift, 0.06 * pop, s)]
    # 睫毛束：每束一個小三角錐
    spikes = []
    for c, ln, dr in SPIKES:
        uu = np.array([c - 0.11, c + 0.09, c])
        xx = EYE[0] + uu * EW
        aa, _ = _meet(mood, np.clip(uu, -1.05, 1.1))
        yy = EYE[1] + aa + np.interp(c, [-1, 0.6, 1.1], [0.05, 0.10, 0.12])
        flip = 1 - 1.5 * closed  # 閉眼時睫毛朝下
        base = _pt(xx[:2], yy[:2], 0.12, s)
        mid = _pt(xx[2:], yy[2:] - 0.10, 0.34, s)
        tip = mid + np.array([[s * ln * np.sin(dr), ln * np.cos(dr) * flip, 0.20]])
        spikes += [base, mid, tip]
    # 下睫毛線
    ul = np.linspace(-0.1, 1.0, 15)
    xl = EYE[0] + ul * EW
    _, bl = _meet(mood, ul)
    w = 0.045 * np.sin(np.linspace(0.15, np.pi - 0.1, 15))
    rows2 = [_pt(xl, EYE[1] + bl + 0.03, 0.05, s), _pt(xl, EYE[1] + bl - w, 0.06, s)]
    # 雙眼皮線
    uc = np.linspace(-0.72, 1.0, 17)
    xc = EYE[0] + uc * EW
    cy = EYE[1] + up(uc) + 0.34 - 0.2 * closed
    wc = 0.0 * (1 - min(1, 2 * closed)) * np.sin(np.linspace(0.1, np.pi - 0.1, 17))
    rows3 = [_pt(xc, cy + wc, 0.03, s), _pt(xc, cy - wc, 0.03, s)]
    return np.concatenate(rows + spikes + rows2 + rows3)


def lash_faces():
    nu = 33
    f = [_grid_faces(nu, 3)]
    o = nu * 3
    for _ in SPIKES:
        a, b, m, t = o, o + 1, o + 2, o + 3
        f.append(np.array([[a, m, t], [m, b, t], [a, t, b]]))
        o += 4
    f.append(_grid_faces(15, 2) + o)
    o += 30
    f.append(_grid_faces(17, 2) + o)
    return np.concatenate(f)


def brow(mood, s):
    nu = 19
    k = np.linspace(-1, 1, nu)
    tilt = {"focus": 0.40, "sad": -0.45, "happy": -0.10}.get(mood, -0.04)
    lift = {"focus": -0.36, "happy": 0.34, "sad": 0.05}.get(mood, 0)
    x = 3.20 + k * 2.10 - (0.18 if mood == "focus" else 0)
    y = 151.35 + 0.30 * (1 - (k - 0.30) ** 2) + tilt * k * 0.75 + lift + 0.10 * k
    w = np.interp(k, [-1, -0.75, 0.1, 1], [0.15, 0.27, 0.23, 0.03])
    return np.concatenate([_pt(x, y - w, 0.0, s), _pt(x, y, 0.08, s), _pt(x, y + w, 0.0, s)])


def teeth(mood):
    """上排牙齒與舌頭；平常縮在嘴裡，張嘴才展開"""
    k = np.linspace(-1, 1, 13)
    happy = mood == "happy"
    x = k * (1.42 if happy else 1.0)
    y = lip_line(np.abs(x)) + (0.10 if happy else 0.0) + (0.36 * np.abs(k) ** 3 if happy else 0)
    h = (0.36 * (1 - 0.55 * np.abs(k) ** 3)) if happy else 0 * k
    z = front(x, y) - (0.42 if happy else 0.85) - 0.25 * k ** 2
    top = np.stack([x, y, z], -1)
    t = np.concatenate([top, top - np.stack([0 * k, h, 0 * k], -1)])
    kt = np.linspace(-1, 1, 11)
    xt = kt * (0.85 if happy else 0.5)
    yt = MOUTH - (1.05 if happy else 0.0) + 0 * kt
    ht = 0.42 * np.sqrt(np.clip(1 - kt ** 2, 0, 1)) if happy else 0 * kt
    zt = front(xt, MOUTH + 0 * kt) - (0.55 if happy else 0.9)
    tg = np.concatenate([np.stack([xt, yt + ht, zt], -1), np.stack([xt, yt - 0.35 * happy, zt + 0.1], -1)])
    return t, tg


def eyeball(s):
    """眼球：開口後方的弧面。uv 存離眼睛中心的公分數（x 以角色左方為正）"""
    n = 21
    a, b = np.meshgrid(np.linspace(-1.12, 1.12, n), np.linspace(-1.25, 1.65, n))
    x, y = EYE[0] + a.ravel() * EW, EYE[1] + b.ravel()
    c = front(np.array([EYE[0]]), np.array([EYE[1]]))[0]
    r2 = (a.ravel() * EW) ** 2 + b.ravel() ** 2
    # 取臉面與球面之間，靠近邊緣時仍在臉皮後面
    z = np.minimum(front(x, y) - 0.20, c - 0.18 - r2 * 0.10)
    v = np.stack([s * x, y, z], -1)
    nn = np.stack([s * a.ravel() * EW * 0.12, b.ravel() * 0.12, np.ones(n * n)], -1)
    nn /= np.linalg.norm(nn, axis=1, keepdims=True)
    f = _facing(v, _grid_faces(n, n), nn)
    return v, nn, f, np.stack([s * a.ravel() * EW, b.ravel()], -1)


def _smooth_n(v, f, hint=(0, 0, 1.0)):
    n = np.zeros_like(v)
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3):
        np.add.at(n, f[:, k], fn)
    ln = np.linalg.norm(n, axis=1, keepdims=True)
    return np.where(ln > 1e-9, n / np.maximum(ln, 1e-9), np.asarray(hint, float))


def on_face(v):
    """0…1：是不是臉的正面（耳朵、脖子、下巴底面不算）"""
    ax = np.abs(v[:, 0])
    return sstep(1.5, 5.0, v[:, 2]) * sstep(140.6, 142.2, v[:, 1]) * (1 - sstep(6.6, 7.6, ax))


def soften(v, n, k=None):
    """臉頰與額頭混入平滑的橢球法線，光影才乾淨；眼、鼻、嘴保留雕塑出來的起伏"""
    p = (v - np.array([0, 148.6, -0.5])) / np.array([7.6, 10.5, 9.0]) ** 2
    p /= np.linalg.norm(p, axis=1, keepdims=True)
    x, y = np.abs(v[:, 0]), v[:, 1]
    keep = np.exp(-(x / 1.5) ** 2 - ((y - 147.4) / 2.2) ** 2) + np.exp(-(x / 2.1) ** 2 - ((y - MOUTH) / 1.3) ** 2) + 0.7 * np.exp(-((x - EYE[0]) / 2.0) ** 2 - ((y - EYE[1] - 0.4) / 1.4) ** 2)
    k = on_face(v) * 0.55 * (1 - 0.9 * np.clip(keep, 0, 1)) if k is None else k * np.ones(len(v))
    out = n * (1 - k)[:, None] + p * k[:, None]
    return out / np.linalg.norm(out, axis=1, keepdims=True)


def build(step=0.15, tris=17000):
    """回傳 (頭部, 五官零件)；每個零件 dict(v, n, f, uv, morph)"""
    v, f = mesh(head, (-9.4, 125.5, -10.2), (9.4, 161.5, 11.6), step)
    v, f = decimate(v, f, tris)
    n = grad_normals(head, v, 0.2)
    ax = np.abs(v[:, 0])
    inner = (v[:, 2] < front(ax, v[:, 1]) - 0.22) & (np.abs(v[:, 1] - lip_line(ax)) < 0.3) & (ax < MW + 0.05) & (v[:, 2] > 4)
    socket = (v[:, 2] < front(ax, v[:, 1]) - 0.35) & (opening(ax, v[:, 1]) < 0.25) & (v[:, 2] > 2)
    n = soften(v, n)
    base = mouth_shape(v, None)
    uv = np.stack([(v[:, 0] + 9) / 18, 1 - (v[:, 1] - 140.5) / 18], 1)
    # 後腦與脖子只用膚色：越往後取樣點越往下滑到貼圖底邊，沒有接縫也不會投影到五官
    uv[:, 1] = np.clip(uv[:, 1] + np.maximum(0, 2.5 - v[:, 2]) * 0.28, 0, 0.998)
    head_part = dict(v=base, n=n, f=f, uv=uv, inner=inner, socket=socket, morph={m: mouth_shape(v, m if m != "blink" else None) - base for m in MOODS})

    def part(fn, faces):
        b = fn(None)
        ff = _facing(b, faces, np.tile([0, 0, 1.0], (len(b), 1)))
        return dict(v=b, n=_smooth_n(b, ff), f=ff, uv=np.zeros((len(b), 2)), morph={m: fn(m) - b for m in MOODS})

    def both(fn, faces):
        a, b = part(lambda m: fn(m, 1), faces), part(lambda m: fn(m, -1), faces)
        return join([a, b])

    lid_f = np.concatenate([_grid_faces(25, 6), _grid_faces(25, 6, True) + 150])
    lid = both(lids, lid_f)
    # 眼瞼的明暗跟著臉走，不要用薄片自己的法線
    lid["n"] = soften(lid["v"], lid["n"], 0.8)
    out = {
        "Lid": lid,
        "Lash": both(lashes, lash_faces()),
        "Brow": both(brow, _grid_faces(19, 3)),
        "Teeth": part(lambda m: teeth(m)[0], _grid_faces(13, 2)),
        "Tongue": part(lambda m: teeth(m)[1], _grid_faces(11, 2)),
    }
    eyes = [eyeball(1), eyeball(-1)]
    e = join([dict(v=a, n=b, f=c, uv=d, morph={}) for a, b, c, d in eyes])
    return head_part, out, e


def join(parts):
    off = np.cumsum([0] + [len(p["v"]) for p in parts[:-1]])
    out = {k: np.concatenate([p[k] for p in parts]) for k in ("v", "n", "uv")}
    out["f"] = np.concatenate([p["f"] + o for p, o in zip(parts, off)])
    out["morph"] = {m: np.concatenate([p["morph"][m] for p in parts]) for m in parts[0]["morph"]}
    return out


if __name__ == "__main__":
    import time
    t = time.time()
    h, parts, e = build()
    print("頭", len(h["v"]), len(h["f"]), "嘴內", h["inner"].sum(), "眼窩", h["socket"].sum(), {k: len(p["f"]) for k, p in parts.items()}, f"{time.time() - t:.0f}s")
    print("臉正面 z：鼻尖", front(np.array([0.0]), np.array([146.95])), "眼", front(np.array([3.4]), np.array([149.0])), "嘴", front(np.array([0.0]), np.array([144.3])))
