"""高精細髮型：多層細髮束。uv.x ＝ 髮束編號 ＋ 截面位置，讓著色器給每一束不同的深淺與高光。"""
import numpy as np

from hair import Hair, UP, scalp, tie
from body import HC, HR
from skeleton import J, TAILS


class Fine(Hair):
    def __init__(self, seed):
        super().__init__(seed)
        self.id = 0
        self.thin = []

    def add(self, v, f, uv, n, w):
        uv = uv.copy()
        uv[:, 0] = self.id + np.clip(uv[:, 0], 0, 0.999)
        self.id += 1
        # 法線混入整體的弧面：遠看是一整片頭髮，近看才分得出髮束
        tail = w[:, J["Head"]] < 0.5
        base = np.where(tail[:, None], v - self.axis(v), (v - HC) / HR ** 2 * 70)
        base /= np.maximum(np.linalg.norm(base, axis=1, keepdims=True), 1e-6)
        n = n * 0.34 + base * 0.9
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
        super().add(v, f, uv, n, w)

    def axis(self, v):
        p = np.array(TAILS["Side"], float)
        t = np.linspace(0, 1, 40)[:, None]
        c = np.concatenate([a + (b - a) * t for a, b in zip(p[:-1], p[1:])] + [p[-1] + (p[-1] - p[-2]) * t])
        return c[np.argmin(np.linalg.norm(v[:, None] - c[None], axis=2), 1)]

    def clump(self, path, width, thick=0.45, **kw):
        n = self.count
        super().clump(path, width, thick, **kw)
        self.thin.append((n, self.count, width < 1.3))

    def thin_mask(self):
        m = np.zeros(self.count)
        for a, b, t in self.thin:
            m[a:b] = t
        return m

    def sheet(self, paths, bundles, depth=0.06, v1=0.4, seg=24):
        """一整片往後梳的頭髮。paths：(nt, k, 3)，每一列是一根髮絲的路徑；細溝沿著髮流方向"""
        P = np.asarray(paths, float)
        nt, k = P.shape[:2]
        E = np.concatenate([2 * P[:, :1] - P[:, 1:2], P, 2 * P[:, -1:] - P[:, -2:-1]], 1)
        c = []
        for u in np.linspace(0, k - 1, seg + 1):
            a = min(int(u), k - 2)
            x = u - a
            p0, p1, p2, p3 = E[:, a], E[:, a + 1], E[:, a + 2], E[:, a + 3]
            c.append(0.5 * (2 * p1 + (p2 - p0) * x + (2 * p0 - 5 * p1 + 4 * p2 - p3) * x ** 2 + (3 * p1 - p0 - 3 * p2 + p3) * x ** 3))
        c = np.stack(c, 1)
        t, s = np.linspace(0, 1, nt)[:, None], np.linspace(0, 1, seg + 1)[None]
        f = lambda n, a: np.sin(2 * np.pi * (n * t + a + 0.05 * np.sin(5 * s + 9 * t)))
        a = self.r.uniform(0, 1, 4)
        g = 0.5 * f(bundles * 0.29, a[0]) + 0.8 * np.abs(f(bundles * 0.5, a[1])) + 0.35 * f(bundles * 1.7, a[2])
        o = c - HC
        o /= np.linalg.norm(o, axis=2, keepdims=True)
        c = c + o * (depth * g * np.interp(s, [0, 0.12, 0.85, 1], [0.3, 1, 1, 0.6]))[..., None]
        c[0] -= o[0] * 0.75  # 最前緣往頭皮收，看起來有厚度
        f = np.array([[[i * (seg + 1) + j, i * (seg + 1) + j + 1, (i + 1) * (seg + 1) + j], [(i + 1) * (seg + 1) + j, i * (seg + 1) + j + 1, (i + 1) * (seg + 1) + j + 1]] for i in range(nt - 1) for j in range(seg)]).reshape(-1, 3)
        v, o = c.reshape(-1, 3), o.reshape(-1, 3)
        fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        flip = np.sum(fn * o[f[:, 0]], 1) < 0
        f[flip] = f[flip][:, ::-1]
        fn[flip] *= -1
        n = np.zeros_like(v)
        for m in range(3):
            np.add.at(n, f[:, m], fn)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        n = n * 0.38 + o * 0.70  # 細溝只留一點點，遠看才不會變成雜紋
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        uv = np.stack([self.id + (t * bundles * 0.999 + 0 * s).ravel(), (0 * t + s * v1).ravel()], 1)
        self.id += bundles
        Hair.add(self, v, f, uv, n, self.head_w(len(v)))

    def j(self, s=1.0):
        return self.r.uniform(-s, s)


def side_tail():
    """葵衣：側分斜瀏海、單邊側馬尾"""
    h = Fine(11)
    r = h.r
    h.cap(0.5, lambda az: np.interp(abs(az), [0, 45, 66, 80, 98, 112, 126, 145, 180], [32, 25, 14, 8, 1, -10, -26, -33, -34]), 64)
    knot = np.array(TAILS["Side"][0], float)
    # 所有頭髮沿頭皮弧線收向髮圈：髮根 → 後腦的轉折點 → 髮圈
    unit = lambda p: p / np.linalg.norm(p)
    direc = lambda az, el: unit((scalp(az, el, 0) - HC) / HR)
    goal = unit((knot - HC) / HR)

    ring = lambda a: knot + 1.15 * np.array([0.35 * np.cos(a), np.sin(a), np.cos(a)])  # 髮絲收進髮圈的位置

    def nape(az, el, a):
        """從髮際線沿著頭皮弧線收向髮圈"""
        d0 = direc(az, el)
        far = np.arccos(np.clip(d0 @ goal, -1, 1)) / np.pi
        w = unit(d0 + goal + direc(182, 6 + 0.62 * el) * 2.6 * far ** 1.5)
        path = []
        for t in np.linspace(0, 1, 8):
            d = unit(d0 * (1 - t) ** 2 + w * 2 * t * (1 - t) + goal * t * t)
            path.append(HC + d * (HR + 0.55 + 0.35 * min(1, 5 * t) + 0.4 * np.sin(np.pi * t) * min(1, far * 2)))
        path[-1] = ring(a)
        return path

    # 後腦與兩側：髮際線 → 髮圈
    line_az = np.array([-70, -84, -100, -114, -128, -150, -180, -205, -222, -236, -250, -262, -276, -290.0])
    line_el = np.array([10, 3, 0, -9, -25, -32, -33, -32, -26, -12, -1, 2, 6, 12.0])
    u = np.linspace(0, len(line_az) - 1, 120)
    k = np.arange(len(line_az))
    h.sheet([nape(np.interp(x, k, line_az), np.interp(x, k, line_el), 1.2 + x * 0.36) for x in u], 44, seg=16)
    # 旁分的前髮：從分線往兩側梳，繞過耳上收到髮圈；t＝0 是最靠近額頭的一根
    part = 20
    lift = [0.85, 1.15, 1.35, 1.35, 1.35, 1.3]
    big = [([part, -22, -66, -110, -155, -200], [27, 21, 7, 4, 1, 0], [86, 82, 72, 63, 52, 38]), ([part, 42, 66, 86], [27, 20, 9, 6], [86, 78, 64, 46])]
    for (azs, lo, hi), nt, b, sg in ((big[0], 130, 46, 30), (big[1], 80, 28, 18)):
        rows = []
        for t in np.linspace(0, 1, nt):
            rows.append([scalp(a, l + (m - l) * t, o) for a, l, m, o in zip(azs, lo, hi, lift)] + [ring((3.6 if azs[1] < 0 else 0.4) + 1.8 * t * (1 if azs[1] < 0 else -1))])
        h.sheet(rows, b, seg=sg)
    # 額前自然垂落的幾縷
    for az1, e, drop, wd, out in ((-50, 24, 6.4, 1.15, 1.75), (-46, 27, 4.6, 0.7, 1.95), (-55, 22, 7.8, 0.55, 1.6), (-38, 25, 3.2, 0.32, 2.05), (53, 24, 5.2, 0.9, 1.7), (49, 26, 3.6, 0.45, 1.9)):
        sd = np.sign(az1)
        a = np.radians(az1)
        d, s = np.array([np.sin(a), 0, np.cos(a)]), np.array([np.cos(a), 0, -np.sin(a)])
        q = scalp(az1, 5, out)
        p = [scalp(part + sd * 2, e + 6, 0.8), scalp(part + (az1 - part) * 0.3, e + 3, out - 0.1), scalp(part + (az1 - part) * 0.7, 16, out + 0.15), q, q - UP * drop * 0.5 + s * sd * 0.75, q - UP * drop - s * sd * 0.1 - d * 0.5]
        h.clump(p, wd, 0.26 if wd > 0.6 else 0.14, seg=18, ring=6, taper=0.55, root=0.15)
    # 兩側鬢髮
    for az, ln, wd in ((-66, 12.4, 0.72), (-71, 10.8, 0.6), (-62, 10.0, 0.42), (-68, 15.0, 0.22), (64, 8.5, 0.8), (69, 10.0, 0.6), (60, 7.2, 0.35), (66, 11.0, 0.2)):
        p = [scalp(az, e, o) for e, o in ((34, 0.2), (18, 1.25), (6, 1.75))]
        a = np.radians(az)
        d, s = np.array([np.sin(a), 0, np.cos(a)]), np.array([np.cos(a), 0, -np.sin(a)])
        q = p[-1]
        for t in (0.35, 0.7, 1.0):
            p.append(q - UP * ln * t + d * (0.5 * np.sin(t * 3.0) - 0.7 * t) + s * 0.5 * np.sin(t * 4 + az))
        h.clump(p, wd, 0.42 if wd > 0.5 else 0.18, seg=13, ring=7 if wd > 0.5 else 4, taper=0.5)
    # 馬尾：內層蓬、外層細束與飛散的髮絲
    pts = np.array(TAILS["Side"], float)
    end = pts[-1] - pts[-2]
    end /= np.linalg.norm(end)
    for n, sp, wd, th, ex, ring in ((9, 1.5, 1.9, 0.8, 5.5, 8), (16, 2.45, 1.25, 0.34, 7.5, 6), (12, 2.85, 0.22, 0.14, 9.0, 4)):
        for k in range(n):
            a = k / n * 2 * np.pi + h.j(0.12)
            tw = 0.55  # 整束微微扭轉
            path = []
            for i, p in enumerate(pts):
                d = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
                d /= np.linalg.norm(d)
                x = np.cross(d, [0, 0, 1.0])
                x /= np.linalg.norm(x)
                y = np.cross(d, x)
                rad = sp * [0.30, 1.0, 1.12, 0.92][i] * r.uniform(0.86, 1.10)
                path.append(p + (x * np.cos(a + tw * i) + y * np.sin(a + tw * i)) * rad)
            ln = r.uniform(0.35, 1.0) * ex
            curl = np.array([h.j(0.8), 0, h.j(0.8)])
            path += [path[-1] * 0.985 + pts[-1] * 0.015 + end * ln * 0.5 + curl * 0.4, path[-1] * 0.9 + pts[-1] * 0.1 + end * ln + curl]
            h.clump(path, wd, th, out=path[2] - pts[2], tail="Side", taper=0.5, seg=12, ring=ring)
    # 髮際的碎髮
    for k in range(8):
        az = r.choice([-1, 1]) * r.uniform(135, 178)
        a = scalp(az, r.uniform(-31, -26), 0.75)
        d = (a - HC) / np.linalg.norm(a - HC)
        h.clump([a + UP * 1.2, a, a - UP * 1.1 + d * 0.35, a - UP * r.uniform(1.6, 2.6) + d * r.uniform(0.1, 0.5)], 0.11, 0.09, seg=6, ring=4)
    return h.out() + (h.thin_mask(),), [tie("Side", 1.55), tie("Side", 1.35)]
