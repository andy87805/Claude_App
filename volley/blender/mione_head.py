"""汐暮 澪音的頭：臉型照主圖的輪廓、五官用貼圖，長捲髮與燈塔髮夾。原創角色，單位公分。"""
import numpy as np
from scipy.interpolate import PchipInterpolator, RegularGridInterpolator

import body as B
from hair import Hair, UP, scalp
from sdf import cone, decimate, ellipsoid, grad_normals, mesh, smax, smin, sstep
from skeleton import J, NAMES, TAILS

HC, HR = B.HC, B.HR
U = 0.122                      # 主圖 1 像素＝幾公分
FEAT = 1.08                    # 五官相對於臉的大小
EYE_Y, EYE_PX = 149.25, 187.0  # 眼睛高度：公分、主圖像素
BOX = (372.0, 138.0, 120.0)    # 臉部貼圖取自主圖的哪一塊（x, y, 邊長），與 face-atlas.mjs 相同


def cm(px, py):
    """主圖像素 → 公分"""
    return (px - 431.3) * U, EYE_Y - (py - EYE_PX) * U


# 臉的半寬（主圖量出來的）、正面與背面的 z
_Y = [140.7, 141.1, 141.8, 142.5, 143.2, 143.9, 144.6, 145.3, 146.0, 147.4, 148.7, 150.7, 152.8, 154.9, 157.0, 159.0]
_A = PchipInterpolator(_Y, [0.5, 1.0, 1.75, 2.70, 3.62, 4.38, 4.98, 5.42, 5.76, 6.26, 6.62, 6.90, 6.88, 6.5, 5.5, 4.0])
_ZF = PchipInterpolator(_Y, [6.9, 7.5, 7.85, 8.0, 8.1, 8.2, 8.32, 8.42, 8.48, 8.42, 8.32, 8.55, 8.72, 8.45, 7.4, 5.4])
_ZB = PchipInterpolator(_Y, [5.6, 4.9, 3.6, 2.2, 0.8, -0.6, -1.8, -2.8, -3.5, -4.4, -4.8, -5.0, -5.0, -4.8, -4.2, -3.0])


def skull(q):
    y = np.clip(q[..., 1], _Y[0], _Y[-1])
    a, zf, zb = _A(y), _ZF(y), _ZB(y)
    c, b = (zf + zb) / 2, (zf - zb) / 2
    k = (np.abs(q[..., 0] / a) ** 2.35 + np.abs((q[..., 2] - c) / b) ** 2.35) ** (1 / 2.35)
    face = smax((k - 1) * np.minimum(a, b), np.maximum(_Y[0] - q[..., 1], q[..., 1] - _Y[-1]), 0.5)
    d = smin(ellipsoid(q, (0, 152.2, -0.7), (7.3, 8.3, 8.5)), face, 1.0)
    return smin(d, ellipsoid(q, (0, 146.35, 8.55), (0.42, 0.40, 0.52)), 0.9)  # 小小的鼻尖


def head(p):
    q = B.mirror(p)
    d = skull(q)
    d = smin(d, cone(q, (0, 143.5, -2.2), (0, 130, -3.8), 2.75, 3.2), 0.9)  # 脖子
    d = smin(d, cone(q, (0, 129.5, -3.6), (9, 126.5, -4.6), 4.0, 3.6), 3.6)
    r = np.linalg.norm((q - np.array([0, 132.6, -2.4])) / np.array([1, 0.72, 1]), axis=-1)
    hide = np.where(q[..., 1] < 134, B.jersey_solid(q, False) + 0.25 + 1.0 * sstep(5.2, 6.6, r), -9.0)
    return smax(smax(d, hide, 0.3), -(q[..., 1] - 126.5), 0.3)


def _front():
    xs, ys, zs = np.arange(0, 9.01, 0.15), np.arange(138, 162.01, 0.15), np.arange(12, -4, -0.1)
    d = skull(np.stack(np.meshgrid(xs, ys, zs, indexing="ij"), -1)) < 0
    return RegularGridInterpolator((xs, ys), zs[np.where(d.any(-1), np.argmax(d, -1), len(zs) - 1)], bounds_error=False, fill_value=None)


_F = _front()
front = lambda x, y: float(_F([[min(abs(x), 9), np.clip(y, 138, 162)]])[0])


def face(tris=9000, step=0.17):
    """回傳 dict(v, n, f, uv, mask)；mask：1＝貼五官的正面"""
    v, f = mesh(head, (-9, 125.5, -10), (9, 161.5, 10.5), step)
    v, f = decimate(v, f, tris)
    n = grad_normals(head, v, 0.35)
    # 臉的明暗要乾淨：正面混入平滑的蛋形法線
    p = (v - np.array([0, 149.2, -1.5])) / np.array([7.4, 11.0, 9.0]) ** 2
    p /= np.linalg.norm(p, axis=1, keepdims=True)
    k = (sstep(0.5, 4.5, v[:, 2]) * sstep(140.9, 142.4, v[:, 1]))[:, None] * 0.85
    n = n * (1 - k) + p * k
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    px = 431.3 + v[:, 0] / (U * FEAT)
    py = EYE_PX + 6 - (v[:, 1] - (EYE_Y - 6 * U)) / (U * FEAT)
    uv = np.stack([(px - BOX[0]) / BOX[2], (py - BOX[1]) / BOX[2]], 1)
    return dict(v=v, n=n, f=f, uv=uv, mask=sstep(1.0, 3.0, v[:, 2]))


# ── 頭髮 ──
class Wave(Hair):
    """大片、乾淨的髮束。fine 決定面數。顏色跟著高度走，所以 uv.v 由高度算"""

    def __init__(self, fine):
        super().__init__(21)
        self.fine = fine

    def lock(self, path, width, thick=0.5, kind="head", taper=0.55, root=0.5, out=None, k=1.0):
        seg = max(5, int(round((15 if self.fine else 9) * k)))
        self.kind = kind
        self.clump(path, width, thick, out=out, taper=taper, root=root, seg=seg, ring=7 if self.fine else 5)

    def add(self, v, f, uv, n, w):
        w = self.bind(v, getattr(self, "kind", "head"))
        uv = uv.copy()
        uv[:, 0] = np.floor(len(self.v)) + np.clip(uv[:, 0], 0, 0.999)  # 整數部分＝第幾束
        uv[:, 1] = np.clip((151 - v[:, 1]) / (151 - 113), 0, 1)
        d = (v - HC) / HR ** 2 * 70
        d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)
        k = (0.55 * sstep(138, 148, v[:, 1]))[:, None]
        n = n * (1 - k) + d * k
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
        super().add(v, f, uv, n, w)

    def bind(self, v, kind):
        w = self.head_w(len(v))
        if kind == "head":
            return w
        if kind == "back":
            l, r = sstep(1.5, 9.5, v[:, 0]), sstep(1.5, 9.5, -v[:, 0])
            t = self.tail_w(v, "LooseL") * l[:, None] + self.tail_w(v, "LooseR") * r[:, None] + self.tail_w(v, "LooseB") * (1 - l - r)[:, None]
        else:
            t = self.tail_w(v, kind)
        k = (1 - sstep(139.5, 148.5, v[:, 1]))[:, None]
        return w * (1 - k) + t * k


def _clear(p, gap, dz=-0.25):
    """往後（或往前）推到球衣外面，長髮才不會插進身體裡"""
    p = np.array(p, float)
    for _ in range(80):
        if B.jersey_solid(B.mirror(p[None]), False)[0] > gap or p[1] > 137:
            break
        p[2] += dz
    return p


def tip_path(az0, x, y, lift=1.0, off=2.0, el0=80):
    """瀏海：從頭頂沿著髮頂弧面到指定的髮尾"""
    z = front(x, min(y, 153)) + lift
    az1 = np.degrees(np.arctan2(x, z))
    p = [scalp(az0 + (az1 - az0) * t, e, off + o) for t, e, o in ((0, el0, -0.3), (0.45, 60, 0.35), (0.8, 40, 0.35), (0.97, 22, 0.0))]
    m = p[-1] * 0.45 + np.array([x, y, z]) * 0.55
    m[2] = max(m[2], front(m[0], min(m[1], 153)) + lift + 0.15)
    return p + [m, np.array([x, y, z])]


def hair(fine=True):
    h = Wave(fine)
    r = h.r
    # 頭皮底層
    h.kind = "head"
    h.cap(0.9, lambda az: np.interp(abs(az), [0, 38, 52, 70, 90, 180], [34, 28, 8, -8, -18, -30]), 48 if fine else 26)
    # 後髮：內層補滿、外層成束，一路捲到背中間。手放下時袖子會佔住兩側，所以越往下越往背後收
    for L, (n, lo, hi, wd, off, y_end) in enumerate(((11, 98, 262, 3.0, 1.0, 118.5), (15, 84, 276, 2.0, 2.0, 114.5))):
        for i in range(n):
            az = lo + (hi - lo) * i / (n - 1)
            a = np.radians(az)
            side = np.sin(a)
            j = r.uniform(-1, 1, 4)
            end = y_end + 2.6 * j[0] - 2.0 * (1 - abs(side))
            p = [scalp(az * 0.9 + 18, 84, off - 0.2), scalp(az, 56, off + 0.4), scalp(az, 24, off + 0.35), scalp(az, -4, off + 0.1)]
            ys = np.linspace(p[-1][1] - 3.6, end, 9)
            sg = np.sign(side) if abs(side) > 0.2 else (1 if i % 2 else -1)
            for m, y in enumerate(ys):
                t = (m + 1) / 9
                ph = t * 10.5 + 0.7 * j[1] + 0.4
                amp = 0.25 + 1.15 * t
                x = side * (9.8 + off * 0.5 + 1.0 * np.sin(np.pi * t)) + sg * np.sin(ph) * amp
                z = -1.0 + np.cos(a) * (9.4 + off) * (1 - 0.05 * t) - 9.5 * abs(side) ** 1.5 * sstep(0.12, 0.62, t) + 0.45 * np.cos(ph) * amp
                p.append(_clear((x, y, z), 0.8 + 0.8 * L))
            p.append(p[-1] + np.array([sg * (1.7 + 0.8 * j[2]), 0.9 + 0.5 * j[3], -0.3]))  # 髮尾往外翹
            h.lock(p, wd * r.uniform(0.9, 1.08), 0.62, "back", taper=0.7, k=1.4)
    # 後面飛出來的細髮
    for az, y1 in ((103, 121), (114, 113.5), (130, 112), (152, 113), (205, 112), (232, 111.5), (246, 114), (257, 121)):
        a = np.radians(az)
        s = np.sign(np.sin(a))
        p = [scalp(az, 40, 2.4), scalp(az, 10, 2.8), scalp(az, -14, 2.8)]
        for t in (0.15, 0.3, 0.45, 0.6, 0.75, 0.88, 1.0):
            y = 142 + (y1 - 142) * t
            p.append(_clear((np.sin(a) * 11.4 + s * (0.4 + 1.3 * t) * np.sin(t * 9 + az), y, -1 + np.cos(a) * 11.5 - 8.5 * abs(np.sin(a)) * sstep(0.1, 0.6, t)), 1.9))
        p.append(p[-1] + np.array([s * 2.2, 1.6, 0]))
        h.lock(p, 0.6, 0.3, "back", taper=0.55, k=1.2)
    # 頭頂往兩側蓋下來的大片，髮尾貼著臉側往下，不往外翹
    for s in (-1, 1):
        for az, y1, wd, off in ((94, 138.5, 2.3, 2.2), (78, 139.5, 2.2, 2.3), (62, 141.5, 1.9, 2.25), (49, 144.0, 1.75, 1.95)):
            a = np.radians(s * az)
            d = np.array([np.sin(a), 0, np.cos(a)])
            p = [scalp(s * 16, 86, 1.7), scalp(s * az * 0.72, 62, off + 0.4), scalp(s * az, 34, off + 0.45), scalp(s * az, 6, off + 0.25)]
            q = p[-1]
            for t in (0.35, 0.7, 1.0):
                p.append(q + UP * (y1 - q[1]) * t - d * (0.2 + 0.9 * t * t) + np.array([0, 0, -0.9 * t]))
            h.lock(p, wd, 0.6, taper=0.6, k=1.1)
        # 臉旁的長髮：從鬢角垂到胸前，微捲
        for x0, dx, y1, wd, z0, ph in ((8.0, 0.0, 125.5, 1.35, 4.3, 0.3), (8.7, 0.5, 128.5, 1.0, 3.2, 1.0), (7.3, -0.3, 132.5, 0.55, 5.0, 0.0)):
            p = [scalp(s * 50, 58, 1.9), scalp(s * 62, 28, 2.25), np.array([s * (x0 + 0.6), 148.5, z0 + 0.4])]
            for t in (0.14, 0.28, 0.42, 0.56, 0.7, 0.85, 1.0):
                y = 146.5 + (y1 - 146.5) * t
                k = 0.3 + 0.95 * t
                p.append(_clear((s * (x0 + dx * t + np.sin(t * 8.2 + ph) * k), y, z0 + 1.6 * t + 0.4 * np.cos(t * 8.2 + ph) * k), 0.75, 0.25))
            p.append(p[-1] + np.array([-s * 1.3, 0.2, 0.2]))
            h.lock(p, wd, 0.5, "LockL" if s > 0 else "LockR", taper=0.66, k=1.4)
        # 蓋住鬢角的短束，髮尾向內收在臉頰旁
        for az, px, py, wd, off in ((27, 48.5, 216, 1.15, 2.1), (35, 52.5, 212, 1.5, 2.2), (43, 57, 204, 1.7, 2.25)):
            x, y = cm(431.3 + s * px, py)
            h.lock(tip_path(s * az, x, y, 0.6, off), wd, 0.42, taper=0.55)
    # 瀏海：髮尾的位置照主圖
    for az, px, py, wd, th, off in (
        (-17, 389, 168, 1.05, 0.34, 2.15), (-11, 403, 150, 1.25, 0.34, 2.2), (-6, 421, 168, 1.05, 0.34, 2.25), (1, 434, 178, 1.0, 0.34, 2.35),
        (7, 445, 171, 0.9, 0.32, 2.3), (12, 456, 154, 1.0, 0.3, 2.2), (18, 468, 157, 1.05, 0.34, 2.2), (24, 479, 168, 1.05, 0.34, 2.15), (-24, 379, 176, 1.0, 0.34, 2.15),
        (-3, 428, 173, 0.36, 0.2, 2.6), (14, 463, 164, 0.32, 0.18, 2.5),
    ):
        x, y = cm(px, py)
        h.lock(tip_path(az, x, y, 1.0, off - 0.2), wd, th, taper=0.62, root=0.7)
    # 頭頂翹起的一小撮
    for s, ln in ((1, 2.2), (-1, 1.7)):
        q = scalp(s * 30, 86, 1.6)
        h.lock([q, q + np.array([s * 0.9, 1.0, 0.4]), q + np.array([s * (0.8 + ln), 0.9, 0.7])], 0.28, 0.18, taper=0.4, k=0.5)
    return h.out()


# ── 燈塔髮夾 ──
def _lathe(prof, sides=12):
    """prof：[(半徑, 高)]，繞 y 軸一圈"""
    prof = np.array(prof, float)
    v, n, f = [], [], []
    for i in range(len(prof) - 1):  # 每一段自己的頂點，稜線才利
        (r0, y0), (r1, y1) = prof[i], prof[i + 1]
        o = len(v)
        for k in range(sides):
            a = 2 * np.pi * k / sides
            c, s = np.cos(a), np.sin(a)
            nn = np.array([c * (y1 - y0), r0 - r1, s * (y1 - y0)])
            nn /= max(np.linalg.norm(nn), 1e-9)
            v += [[c * r0, y0, s * r0], [c * r1, y1, s * r1]]
            n += [nn, nn]
        for k in range(sides):
            a, b = o + 2 * k, o + 2 * ((k + 1) % sides)
            f += [[a, a + 1, b], [b, a + 1, b + 1]]
    return np.array(v), np.array(n), np.array(f)


def pin():
    """回傳 {部位: (v, n, f)}，別在她的左側瀏海上"""
    x, y = cm(491, 152)
    d = scalp(np.degrees(np.arctan2(x, 7.0)), 14, 0) - HC
    d /= np.linalg.norm(d)
    pos = scalp(np.degrees(np.arctan2(x, 7.0)), 14, 3.15)
    tilt = np.radians(-9)
    up = UP - d * (UP @ d)
    up /= np.linalg.norm(up)
    rt = np.cross(up, d)
    up, rt = up * np.cos(tilt) + rt * np.sin(tilt), rt * np.cos(tilt) - up * np.sin(tilt)
    M = np.stack([rt, up, d * 0.62], 1)  # 壓扁一點，像髮夾
    place = lambda p: (p[0] @ M.T + pos, (lambda n: n / np.linalg.norm(n, axis=1, keepdims=True))(p[1] @ np.linalg.inv(M)), p[2])
    tower = _lathe([(0.78, -1.5), (0.52, 1.0)])
    gold = [_lathe([(0, -1.95), (1.15, -1.95), (1.15, -1.62), (0.8, -1.5)]), _lathe([(0.52, 1.0), (0.86, 1.05), (0.86, 1.28), (0.5, 1.3)]), _lathe([(0.72, 2.05), (0.0, 2.95)]), _lathe([(0.0, 2.02), (0.72, 2.05)])]
    band = [_lathe([(0.735, -0.75), (0.68, -0.15)]), _lathe([(0.625, 0.35), (0.585, 0.75)])]
    lamp = _lathe([(0.44, 1.3), (0.44, 2.05)])
    # 射向外側的光
    b = np.array([[0.4, 1.85, 0.12], [0.4, 1.5, 0.12], [3.3, 2.75, 0.12], [3.3, 0.95, 0.12]])
    beam = (np.concatenate([b, b]), np.concatenate([np.tile([0, 0, 1.0], (4, 1)), np.tile([0, 0, -1.0], (4, 1))]), np.array([[0, 1, 2], [2, 1, 3], [4, 6, 5], [6, 7, 5]]))

    def merge(ps):
        off = np.cumsum([0] + [len(p[0]) for p in ps[:-1]])
        return np.concatenate([p[0] for p in ps]), np.concatenate([p[1] for p in ps]), np.concatenate([p[2] + o for p, o in zip(ps, off)])

    out = {"Pin": place(tower), "PinGold": place(merge(gold)), "PinBand": place(merge([(v * [1.03, 1, 1.03], n, f) for v, n, f in band])), "PinLight": place(merge([lamp, beam]))}
    fixed = {}
    for k, (v, n, f) in out.items():  # 面朝外
        fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        flip = np.sum(fn * n[f[:, 0]], 1) < 0
        f = f.copy()
        f[flip] = f[flip][:, ::-1]
        fixed[k] = (v, n, f)
    return fixed
