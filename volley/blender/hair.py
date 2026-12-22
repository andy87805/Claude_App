"""原創髮型：沿頭顱掃掠的髮束。每個髮型回傳 (v, n, f, uv, w)；uv.v 為髮根 0 → 髮尾 1。"""
import numpy as np

from body import HC, HR
from sdf import sstep
from skeleton import J, NAMES, TAILS

UP = np.array([0, 1.0, 0])


def scalp(az, el, off=1.0):
    """az：0＝正前方、+90＝左側（+x）；el：90＝頭頂。"""
    a, e = np.radians(az), np.radians(el)
    d = np.array([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)])
    return HC + d * (HR + off)


class Hair:
    def __init__(self, seed):
        self.r = np.random.default_rng(seed)
        self.v, self.f, self.uv, self.n, self.w = [], [], [], [], []
        self.count = 0

    def add(self, v, f, uv, n, w):
        self.v.append(v), self.f.append(f + self.count), self.uv.append(uv), self.n.append(n), self.w.append(w)
        self.count += len(v)

    def head_w(self, n):
        w = np.zeros((n, len(NAMES)))
        w[:, J["Head"]] = 1
        return w

    def cap(self, off=0.55, edge=None, nu=40):
        """貼著頭皮的底層，避免髮束之間露出頭皮。edge(az) 給髮際線的仰角"""
        nv = 18
        v, uv = [], []
        for i in range(nv + 1):
            for j in range(nu):
                az = j / nu * 360 - 180
                front = np.clip(1 - abs(az) / 75, 0, 1)
                bottom = edge(az) if edge else -38 + 62 * sstep(0, 0.45, front)
                el = 90 + (bottom - 90) * (i / nv)
                v.append(scalp(az, el, off))
                uv.append([j / nu, 0.35 * i / nv])
        v = np.array(v)
        f = []
        for i in range(nv):
            for j in range(nu):
                a, b = i * nu + j, i * nu + (j + 1) % nu
                f += [[a, a + nu, b], [b, a + nu, b + nu]]
        n = (v - HC) / HR ** 2
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        self.add(v, np.array(f), np.array(uv), n, self.head_w(len(v)))

    def clump(self, path, width, thick=0.45, out=None, tail=None, taper=0.62, seg=8, ring=6, v0=0.0, root=0.55):
        """沿 path 掃掠扁橢圓截面；中段最寬、尾端收尖。"""
        path = np.asarray(path, float)
        t = np.linspace(0, 1, len(path))
        ts = np.linspace(0, 1, seg + 1)
        # Catmull-Rom 平滑
        P = np.vstack([2 * path[0] - path[1], path, 2 * path[-1] - path[-2]])
        c = []
        for u in ts:
            k = min(int(u * (len(path) - 1)), len(path) - 2)
            s = u * (len(path) - 1) - k
            a, b, d, e = P[k:k + 4]
            c.append(0.5 * (2 * b + (d - a) * s + (2 * a - 5 * b + 4 * d - e) * s * s + (3 * b - a - 3 * d + e) * s ** 3))
        c = np.array(c)
        tan = np.gradient(c, axis=0)
        tan /= np.linalg.norm(tan, axis=1, keepdims=True)
        v, n, uv = [], [], []
        for i, u in enumerate(ts):
            o = (c[i] - HC) if out is None else np.asarray(out, float)
            o = o / np.linalg.norm(o)
            side = np.cross(tan[i], o)
            side /= max(np.linalg.norm(side), 1e-6)
            o = np.cross(side, tan[i])
            prof = np.interp(u, [0, 0.15, taper, 0.86, 1], [root, 0.9, 1.0, 0.55, 0.02])
            for j in range(ring):
                a = j / ring * 2 * np.pi
                cs, sn = np.cos(a), np.sin(a)
                v.append(c[i] + side * cs * width * prof + o * sn * thick * (0.35 + 0.65 * prof) * (1 if u < 0.99 else 0.05))
                nn = side * cs * 0.55 + o * sn
                n.append(nn / np.linalg.norm(nn))
                uv.append([j / ring, v0 + (1 - v0) * u])
        f = []
        for i in range(seg):
            for j in range(ring):
                a, b = i * ring + j, i * ring + (j + 1) % ring
                f += [[a, b, a + ring], [b, b + ring, a + ring]]
        v = np.array(v)
        # 面的方向朝外
        f = np.array(f)
        fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        if np.mean(np.sum(fn * np.array(n)[f[:, 0]], 1)) < 0:
            f = f[:, ::-1]
        w = self.tail_w(v, tail) if tail else self.head_w(len(v))
        self.add(v, f, np.array(uv), np.array(n), w)

    def tail_w(self, v, tail):
        pts = np.array(TAILS[tail], float)
        w = np.zeros((len(v), len(NAMES)))
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
        best, dist = np.zeros(len(v)), np.full(len(v), 1e9)
        for k in range(len(pts) - 1):
            d = pts[k + 1] - pts[k]
            t = ((v - pts[k]) @ d) / (d @ d)
            t = np.clip(t, 0, 1) if k < len(pts) - 2 else np.maximum(t, 0)
            dd = np.linalg.norm(v - pts[k] - np.minimum(t, 1)[:, None] * d, axis=1)
            m = dd < dist
            dist[m], best[m] = dd[m], (L[k] + t * (L[k + 1] - L[k]))[m]
        seg = np.interp(best, L, np.arange(len(L)))
        n = len(pts) - 1
        for k in range(n):
            centre = k + 0.5
            w[:, J[f"Tail{tail}{k}"]] = np.clip(1 - np.abs(np.clip(seg, 0.5, n - 0.5) - centre), 0, 1)
        return w

    # ── 組件 ──
    def fall(self, az, el0, el1, length, width, flick=0.6, off=1.3, thick=0.5, sway=0.0, swirl=0.0):
        """從頭頂附近沿頭皮往下，離開頭皮後垂下 length 公分。"""
        p = [scalp(az + swirl * (1 - k) ** 1.5, el0 + (el1 - el0) * k, off + 0.5 * np.sin(k * np.pi)) for k in np.linspace(0, 1, 4)]
        a = np.radians(az)
        d = np.array([np.sin(a), 0, np.cos(a)])
        s = np.array([np.cos(a), 0, -np.sin(a)])
        e = p[-1]
        p.append(e + d * 0.35 - UP * length * 0.5 + s * sway * 0.4)
        p.append(e + d * flick - UP * length + s * sway)
        self.clump(p, width, thick)

    def bangs(self, azs, lens, width=1.75, flick=0.7, swirl=0.0, el=24):
        for az, ln in zip(azs, lens):
            j = self.r.uniform(-1, 1)
            self.fall(az + j * 1.5, 78, el + j * 2, ln, width * self.r.uniform(0.9, 1.1), flick, off=1.5, sway=j * 0.5 + np.sign(swirl) * 0.8, swirl=swirl)

    def back(self, length, lo=100, hi=260, n=13, width=2.5, flick=0.8, layers=2, el=-18):
        for L in range(layers):
            for k in range(n - L * 2):
                az = lo + (hi - lo) * (k + 0.5 * (L % 2)) / (n - L * 2 - 1 + 0.5 * (L % 2) + 1e-6)
                self.fall(az, 74 + 8 * L, el + 14 * L, length * (1 - 0.22 * L) * self.r.uniform(0.88, 1.12), width * self.r.uniform(0.9, 1.1),
                          flick * self.r.uniform(0.5, 1.4), off=1.1 + 0.55 * L, sway=self.r.uniform(-0.8, 0.8))

    def gathered(self, knot, lo=70, hi=290, n=15, front_el=30):
        """往髮束綁點收攏的頭髮（馬尾用）。"""
        knot = np.asarray(knot, float)
        for k in range(n):
            az = lo + (hi - lo) * k / (n - 1)
            dn = -26 if 110 < az < 250 else -4
            a, b = scalp(az, dn, 0.9), scalp(az, (dn + front_el) / 2 + 12, 1.35)
            mid = knot * 0.45 + b * 0.55
            r = (mid - HC) / (HR + 1.5)
            mid = HC + (mid - HC) / max(np.linalg.norm(r), 1e-6)
            self.clump([a, b, mid, knot], 2.3, 0.5, taper=0.4)

    def top(self, knot, n=9, spread=70):
        knot = np.asarray(knot, float)
        for k in range(n):
            az = -spread + 2 * spread * k / (n - 1)
            a = scalp(az, 40, 1.0)
            b = scalp(az * 0.8, 70, 1.6)
            c = scalp(180 - az * 0.5, 68, 1.4) * 0.5 + knot * 0.5
            self.clump([a, b, scalp(az * 0.3, 88, 1.6), c, knot], 2.4, 0.5, taper=0.5)

    def tail_bundle(self, tail, n=13, spread=2.6, width=2.1, extra=5.0):
        pts = np.array(TAILS[tail], float)
        end = pts[-1] - pts[-2]
        end /= np.linalg.norm(end)
        for k in range(n):
            a = k / n * 2 * np.pi
            ln = self.r.uniform(0.2, 1.0) * extra
            path = []
            for i, p in enumerate(pts):
                d = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
                d /= np.linalg.norm(d)
                x = np.cross(d, [0, 0, 1.0]) if abs(d[2]) < 0.9 else np.cross(d, [1.0, 0, 0])
                x /= np.linalg.norm(x)
                y = np.cross(d, x)
                rad = spread * [0.25, 0.95, 1.1, 0.95, 0.6][min(i, 4)] * self.r.uniform(0.85, 1.1)
                path.append(p + x * np.cos(a) * rad + y * np.sin(a) * rad)
            path.append(path[-1] + end * ln)
            c = pts[len(pts) // 2]
            self.clump(path, width, 0.75, out=path[2] - c, tail=tail, taper=0.55, seg=11)

    def out(self):
        return tuple(np.concatenate(a) for a in (self.v, self.n, self.f, self.uv, self.w))


def tie(tail, r=1.7):
    """髮圈。"""
    pts = np.array(TAILS[tail], float)
    c = pts[0] * 0.75 + pts[1] * 0.25
    ax = (pts[1] - pts[0]) / np.linalg.norm(pts[1] - pts[0])
    x = np.cross(ax, [0.3, 1, 0.2])
    x /= np.linalg.norm(x)
    y = np.cross(ax, x)
    v, n, f = [], [], []
    A, B = 18, 8
    for i in range(A):
        a = i / A * 2 * np.pi
        d = x * np.cos(a) + y * np.sin(a)
        for j in range(B):
            b = j / B * 2 * np.pi
            nn = d * np.cos(b) + ax * np.sin(b)
            v.append(c + d * r + nn * 0.75), n.append(nn)
    for i in range(A):
        for j in range(B):
            p, q = i * B + j, i * B + (j + 1) % B
            r1, s1 = ((i + 1) % A) * B + j, ((i + 1) % A) * B + (j + 1) % B
            f += [[p, r1, q], [q, r1, s1]]
    v, n, f = np.array(v), np.array(n), np.array(f)
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    if np.mean(np.sum(fn * n[f[:, 0]], 1)) < 0:
        f = f[:, ::-1]
    w = np.zeros((len(v), len(NAMES)))
    w[:, J["Head"]] = 1
    return v, n, f, np.zeros((len(v), 2)), w


def styles():
    out, ties = {}, {}
    # 1. 高馬尾、斜瀏海
    h = Hair(1); h.cap()
    h.gathered(TAILS["Pony"][0]); h.top(TAILS["Pony"][0])
    h.bangs([-46, -33, -20, -8, 6, 20, 34, 48], [5.4, 4.0, 3.4, 3.0, 3.3, 3.9, 4.8, 6.0], swirl=22)
    h.bangs([-66, 66], [11.5, 12.5], width=1.35, el=14); h.tail_bundle("Pony", 14, 3.0, 2.3, 6)
    out["pony"] = h.out(); ties["pony"] = [tie("Pony")]
    # 2. 齊下巴鮑伯頭、齊瀏海
    h = Hair(2); h.cap()
    h.bangs([-52, -38, -25, -12, 0, 12, 25, 38, 52], [4.9, 4.2, 3.9, 3.7, 3.6, 3.7, 3.9, 4.2, 4.9], width=1.7, flick=0.3)
    h.bangs([-72, 72, -62, 62], [13, 13, 11.5, 11.5], width=2.1, flick=-0.6, el=8); h.back(10.5, 84, 276, 15, 2.6, -0.4)
    out["bob"] = h.out(); ties["bob"] = []
    # 3. 雙馬尾
    h = Hair(3); h.cap()
    h.gathered(TAILS["TwinL"][0], 60, 180, 9); h.gathered(TAILS["TwinR"][0], 180, 300, 9)
    h.top((0, 159, -5), 9, 78)
    h.bangs([-50, -35, -21, -8, 8, 21, 35, 50], [5.6, 4.4, 3.5, 4.6, 4.6, 3.5, 4.4, 5.6], width=1.65)
    h.tail_bundle("TwinL", 10, 2.3, 1.9, 5); h.tail_bundle("TwinR", 10, 2.3, 1.9, 5)
    out["twin"] = h.out(); ties["twin"] = [tie("TwinL", 1.4), tie("TwinR", 1.4)]
    # 4. 長直髮側分、單邊側馬尾
    h = Hair(4); h.cap()
    h.gathered(TAILS["Side"][0], 60, 300, 15); h.top((0, 159, -5), 9, 78)
    h.bangs([-52, -40, -27, -14, 0, 15, 32, 50], [7.6, 6.2, 5.0, 4.0, 3.2, 3.0, 3.8, 5.4], swirl=-26, width=1.8)
    h.bangs([-68], [14], width=1.6, el=10); h.tail_bundle("Side", 12, 2.6, 2.1, 7)
    out["side"] = h.out(); ties["side"] = [tie("Side", 1.5)]
    # 5. 狼尾層次短髮
    h = Hair(5); h.cap()
    h.bangs([-54, -40, -27, -13, 2, 17, 32, 48], [6.0, 4.4, 4.6, 3.2, 4.4, 3.4, 4.8, 6.2], width=1.55, flick=1.5)
    h.bangs([-74, 74, -64, 64], [9, 9, 7.5, 7.5], width=1.7, flick=1.8, el=10)
    h.back(6.0, 86, 274, 14, 2.2, 2.2, 3, el=4); h.back(13, 125, 235, 9, 1.8, 1.2, 1, el=-26)
    out["wolf"] = h.out(); ties["wolf"] = []
    # 6. 丸子頭、中分瀏海
    h = Hair(6); h.cap()
    knot = np.array([0, 161.5, -6.0]); h.gathered(knot, 58, 302, 17); h.top(knot, 9, 72)
    h.bangs([-54, -42, -30, -17, 17, 30, 42, 54], [9.0, 7.4, 5.4, 3.6, 3.6, 5.4, 7.4, 9.0], width=1.5, flick=1.0)
    bun = knot + [0, 2.6, -1.2]
    for k in range(12):
        a = k / 12 * 2 * np.pi
        ring = [bun + np.array([np.cos(a + s) * 3.3 * np.cos(e), 3.3 * np.sin(e), np.sin(a + s) * 3.3 * np.cos(e)]) for s, e in ((0, -1.0), (0.5, -0.3), (1.0, 0.4), (1.5, 1.1), (1.9, 1.45))]
        c = Hair.clump
        c(h, ring, 1.5, 0.7, out=ring[2] - bun, taper=0.5)
    out["bun"] = h.out(); ties["bun"] = []
    return out, ties
