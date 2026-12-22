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
        n = n * 0.55 + base * 0.8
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

    def j(self, s=1.0):
        return self.r.uniform(-s, s)


def side_tail():
    """葵衣：側分斜瀏海、單邊側馬尾"""
    h = Fine(11)
    r = h.r
    h.cap(0.5, lambda az: np.interp(abs(az), [0, 50, 66, 80, 98, 112, 126, 145, 180], [24, 18, 8, 0, -1, -10, -26, -33, -34]), 64)
    knot = np.array(TAILS["Side"][0], float)
    # 所有頭髮沿頭皮弧線收向髮圈：髮根 → 後腦的轉折點 → 髮圈
    unit = lambda p: p / np.linalg.norm(p)
    direc = lambda az, el: unit((scalp(az, el, 0) - HC) / HR)
    goal = unit((knot - HC) / HR)

    def sweep(az, el, off, wd, th, ring):
        a = direc(az, el)
        far = np.arccos(np.clip(a @ goal, -1, 1)) / np.pi
        w = unit(a + goal + direc(182, 6 + 0.62 * el) * 2.6 * far ** 1.5)
        path = []
        for t in np.linspace(0, 1, 8):
            d = unit(a * (1 - t) ** 2 + w * 2 * t * (1 - t) + goal * t * t)
            path.append(HC + d * (HR + off + 0.55 * np.sin(np.pi * t) * min(1, far * 2)))
        path[-1] = knot + r.normal(0, 0.18, 3)
        h.clump(path, wd, th, taper=0.38, seg=9, ring=ring, root=0.08)

    # 髮際線：太陽穴 → 耳朵上緣 → 頸後
    line_az = np.array([-70, -84, -100, -114, -128, -150, -180, -205, -222, -236, -250, -262, -276, -290.0])
    line_el = np.array([12, 3, 0, -9, -25, -32, -33, -32, -26, -12, -1, 2, 8, 16.0])
    for n, wd, th, off, lift, ring in ((22, 1.55, 0.30, 0.75, 0, 6), (17, 1.6, 0.26, 1.0, 26, 6), (26, 0.8, 0.18, 1.2, 9, 6), (14, 0.16, 0.10, 1.38, 4, 3)):
        for k in range(n):
            u = (k + 0.5 + h.j(0.25)) / n * (len(line_az) - 1)
            az = np.interp(u, np.arange(len(line_az)), line_az)
            sweep(az, np.interp(u, np.arange(len(line_az)), line_el) + lift + h.j(1.5), off, wd, th, ring)
    # 頭頂：分線往後
    for n, wd, th, off, el, ring in ((11, 1.8, 0.30, 1.0, 60, 6), (13, 1.5, 0.26, 1.2, 76, 6), (18, 0.8, 0.18, 1.4, 68, 6), (10, 0.16, 0.10, 1.55, 66, 3)):
        for k in range(n):
            sweep(-85 + 170 * (k + 0.5) / n + h.j(3), el + h.j(4), off, wd, th, ring)
    # 瀏海三層：底層寬、中層細、表層是零星的髮絲
    az0 = np.array([-52, -40, -27, -14, 0, 15, 32, 50.0])
    ln0 = np.array([7.2, 5.4, 3.7, 2.6, 2.0, 2.0, 2.9, 4.8])
    length = lambda a: np.interp(a, az0, ln0)
    clumps = np.array([-47, -33, -20, -6, 9, 25, 43.0])
    for n, wd, th, off, ex in ((9, 1.70, 0.30, 1.15, 0.0), (18, 0.95, 0.20, 1.5, 0.25), (9, 0.16, 0.10, 1.72, 0.5)):
        for k in range(n):
            az = -55 + 108 * (k + 0.5) / n + h.j(2.2)
            ln = length(az) + ex * h.j() + 0.15
            p = [scalp(az - 26 * (1 - t) ** 1.5, 80 + (24 + h.j(2) - 80) * t, off + 0.45 * np.sin(t * np.pi)) for t in np.linspace(0, 1, 5)]
            a = np.radians(az)
            d, s = np.array([np.sin(a), 0, np.cos(a)]), np.array([np.cos(a), 0, -np.sin(a)])
            # 往最近的一撮收攏，瀏海才會一撮一撮而不是一排梳子
            near = clumps[np.argmin(np.abs(clumps - az))]
            sw = 0.70 + h.j(0.2) + (near - az) * 0.105
            ln = ln * (1.12 - 0.055 * abs(near - az))
            p += [p[-1] + d * 0.42 - UP * ln * 0.5 + s * sw * 0.35, p[-1] + d * (0.35 + h.j(0.25)) - UP * ln + s * sw]
            h.clump(p, wd * r.uniform(0.85, 1.12), th, seg=12, ring=8 if wd > 1 else 6 if wd > 0.5 else 4, taper=0.55)
    # 兩側鬢髮
    for az, ln, wd in ((-66, 13.8, 1.05), (-71, 12.2, 0.8), (-62, 11.0, 0.55), (-68, 15.0, 0.22), (64, 8.5, 0.8), (69, 10.0, 0.6), (60, 7.2, 0.35), (66, 11.0, 0.2)):
        p = [scalp(az, e, 1.35) for e in (64, 40, 14)]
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
