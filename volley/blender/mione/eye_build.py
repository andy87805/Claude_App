"""照澪音 Live2D 原始圖層的輪廓做眼睛：切掉 D.Mon 的杏眼，換上她的眼眶、眼白、睫毛與雙眼皮線。單位公分、Y 向上。

輪廓的座標抄自角色模型分支 live2d-mione/art/face.js（x 往臉外側為正、y 往下為正，原點在眼睛中心）。
"""
import numpy as np

C = .1567 / 14.222 * .88         # 描圖座標 → 公分；立體的臉會往兩側彎，整組縮小一點眼尾才不會超出臉
CX, CY = 4.15, 145.25            # 眼睛中心
CUT = (4.05, 145.0, 2.72, 2.56)  # 切掉的橢圓：中心與半徑
UP = [[312, -10], [262, -32], [224, -76], [162, -140], [82, -169], [-8, -173], [-90, -156], [-148, -116], [-178, -72]]
LOW = [[-179, -62], [-132, -86], [-83, -114], [-8, -129], [72, -115], [142, -76], [194, -20], [206, 22], [188, 102]]
TAIL = [[188, 102], [222, 45], [262, 6], [312, -10]]
OPEN_UP = [[212, 20], [150, -92], [72, -140], [-8, -150], [-90, -132], [-140, -84]]
OPEN_LOW = [[-140, -84], [-152, 10], [-128, 100], [-70, 154], [10, 166], [96, 163], [150, 146], [188, 98], [212, 20]]
CLOSED = [[-172, 24], [-60, 82], [70, 92], [180, 62], [262, 10]]
CREASE = [[136, -172], [70, -202], [-18, -213], [-112, -197], [-174, -154]]
LASH, EDGE, GLOW, FOLD = (80, 14, 30), (46, 5, 18), (116, 36, 48), (150, 60, 68)
MOODS = {'blink': (1, 1), 'happy': (.10, .34), 'focus': (.17, .10), 'sad': (.13, 0)}  # 上、下眼皮各闔多少


def curve(p, n):
    """通過各點的平滑曲線，等距取 n 點"""
    p = np.asarray(p, float); q = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]]); o = []
    t = np.linspace(0, 1, 24, endpoint=False)[:, None]
    for a, b, c, d in zip(q, q[1:], q[2:], q[3:]):
        k = [0]
        for u, v in ((a, b), (b, c), (c, d)): k.append(k[-1] + max(1e-3, np.sqrt(np.linalg.norm(v - u))))
        x = k[1] + (k[2] - k[1]) * t; mix = lambda u, v, i, j: (u * (k[j] - x) + v * (x - k[i])) / (k[j] - k[i])
        e, f, g = mix(a, b, 0, 1), mix(b, c, 1, 2), mix(c, d, 2, 3); o.append(mix(mix(e, f, 0, 2), mix(f, g, 1, 3), 1, 2))
    o = np.concatenate([*o, p[-1:]]); s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(o, axis=0), axis=1))]); x = np.linspace(0, s[-1], n)
    return np.stack([np.interp(x, s, o[:, k]) for k in (0, 1)], 1)


_c = curve(CLOSED, 200)
def shut(x): return np.interp(x, _c[:, 0], _c[:, 1]) + np.where(x < -172, (x + 172) * .5, 0)
def lid(p, k):
    """上下眼皮往閉眼線移動的比例 → 新位置"""
    up, lo = MOODS[k]; y = shut(p[:, 0]); g = np.where(p[:, 1] < y, up, lo); return np.stack([p[:, 0], p[:, 1] + (y - p[:, 1]) * g], 1)
def grid(m, n):
    i = np.arange((m - 1) * (n - 1)).reshape(m - 1, n - 1); a = np.arange(m * n).reshape(m, n)
    a, b, c, d = (x.ravel() for x in (a[:-1, :-1], a[:-1, 1:], a[1:, 1:], a[1:, :-1])); return np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])
def stroke(p, w, a, b, n=18, low=.05):
    """兩頭收細的線條：中心線、粗細、頭尾各用多長收細 → n×3 的點"""
    p = curve(p, n); t = np.linspace(0, 1, n); s = lambda x: (lambda y: y * y * (3 - 2 * y))(np.clip(x, 0, 1))
    d = np.gradient(p, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); k = np.maximum(low, np.minimum(s(t / a) if a else 1, s((1 - t) / b) if b else 1)) * w / 2
    return p[:, None] + np.stack([-d[:, 1], d[:, 0]], 1)[:, None] * k[:, None, None] * np.array([-1, 0, 1])[None, :, None]


def lashes():
    """[(平常的點, 閉眼的點, 顏色, 面)]，全部在描圖座標"""
    n, vs = 44, np.array([0, .10, .22, .45, .68, .86, 1])
    top, low = curve(UP, n)[::-1], curve(LOW, n); tail = curve(TAIL, 60); m = len(vs)
    tail = np.stack([np.interp(vs, np.linspace(0, 1, 60), tail[::-1, k]) for k in (0, 1)], 1); u = np.linspace(0, 1, n)[:, None, None]; v = vs[None, :, None]
    side = top[:1] * (1 - vs[:, None]) + low[:1] * vs[:, None]
    a = top[:, None] * (1 - v) + low[:, None] * v + side[None] * (1 - u) + tail[None] * u - (top[0] * (1 - u) * (1 - v) + top[-1] * u * (1 - v) + low[0] * (1 - u) * v + low[-1] * u * v)
    x = curve(CLOSED, n); t = u[:, 0, 0]; s = lambda y: (lambda z: z * z * (3 - 2 * z))(np.clip(y, 0, 1)); d = np.gradient(x, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True)
    half = np.maximum(.1, np.minimum(s(t / .4), s((1 - t) / .35))) * 24; b = x[:, None] + np.stack([-d[:, 1], d[:, 0]], 1)[:, None] * half[:, None, None] * (v * 2 - 1)
    col = np.tile(np.float64(LASH), (n, m, 1)); col[:, [0, 1, m - 1]] = EDGE; col[[0, -1]] = EDGE; col[-3:] = EDGE
    g = np.exp(-((t - .42) / .2) ** 2)[:, None]; col[:, 2] = col[:, 2] * (1 - g) + np.float64(GLOW) * g
    out = [(a, b, col)]
    for p, q, w, c in (([[190, -92], [222, -98], [240, -122]], [[186, 58], [226, 72], [262, 92]], 28, LASH), ([[262, -14], [300, -6], [332, -14]], [[214, 40], [270, 24], [320, 18]], 24, EDGE), ([[150, -120], [154, -122], [158, -124]], [[116, 84], [140, 104], [160, 128]], 20, LASH)):
        i, j = stroke(p, w, 0, .95, 7), stroke(q, w, .3, .95, 7); out.append((i, j, np.tile(np.float64(c), (7, 3, 1))))
    for p, w, h, t_, c in (([[186, 100], [150, 140], [118, 158]], 9, .3, .3, (168, 80, 82)), ([[92, 163], [30, 168], [-40, 163], [-92, 142]], 16, .35, .35, EDGE)):
        i = stroke(p, w, h, t_); j = i.copy(); y = shut(i[..., 0]); j[..., 1] = y + (i[..., 1] - i[:, 1:2, 1]) * .4; out.append((i, j, np.tile(np.float64(c), (len(i), 3, 1)), 'low'))
    i = stroke(CREASE, 13, .45, .35, 24, .06); j = i + [0, 118]; out.append((i, j, np.tile(np.float64(FOLD), (24, 3, 1)), 'fold'))
    return out


def surface(v):
    """眼睛周圍的臉面：z = f(x, y)，太靠外側的地方改用切線延伸"""
    x, y = np.abs(v[:, 0]), v[:, 1]; e = np.hypot((x - CUT[0]) / CUT[2], (y - CUT[1]) / CUT[3]); k = (e > 1.0) & (x > 1.0) & (x < 6.9) & (y > 141) & (y < 149.5) & (v[:, 2] > 4)
    X = lambda x, y: np.stack([np.ones_like(x), a := (x - 4) / 3, b := (y - 145) / 4, a * a, a * b, b * b, a ** 3, a * a * b, a * b * b, b ** 3, a ** 4], -1)
    c = np.linalg.lstsq(X(x[k], y[k]), v[k, 2], rcond=None)[0]; print('眼眶曲面誤差', np.abs(X(x[k], y[k]) @ c - v[k, 2]).mean().round(3), k.sum()); E = 6.35
    def f(x, y):
        s = lambda q: X(q, y) @ c
        return np.where(x > E, s(np.full_like(x, E)) + (x - E) * np.minimum(0, (s(np.full_like(x, E)) - s(np.full_like(x, E - .1))) / .1), s(x))
    return f


def build(head, colour):
    """head：頭的零件（v n f uv 與四種表情的位移）；colour：貼圖座標 → 顏色。傳回 (切好的頭, 眼皮, 睫毛, 眼球)"""
    v, f = head['v'], head['f']; F = surface(v[np.unique(f[(head['n'][f][:, :, 2].mean(1) > .1)])]); c = v[f].mean(1)
    inside = (np.hypot((np.abs(v[:, 0]) - CUT[0]) / CUT[2], (v[:, 1] - CUT[1]) / CUT[3]) < 1) & (v[:, 2] > 1); keep = ~inside[f].any(1)
    f2 = f[keep]; comp = np.arange(len(v))                      # 眼窩內側的碎片一起丟掉：只留最大的一塊
    while True:
        m = comp[f2].min(1); new = comp.copy(); np.minimum.at(new, f2.ravel(), np.repeat(m, 3)); new = new[new]
        if (new == comp).all(): break
        comp = new
    main = np.bincount(comp[f2[:, 0]]).argmax(); good = comp[f2[:, 0]] == main; idx = np.where(keep)[0][good]
    # 眼睛附近的法線改用平滑臉面的，新舊皮膚交界才不會看起來皺皺的
    def slope(x, y): d = .05; n = np.stack([-(F(x + d, y) - F(x - d, y)) / (2 * d), -(F(x, y + d) - F(x, y - d)) / (2 * d), np.ones_like(x)], -1); return n / np.linalg.norm(n, axis=-1, keepdims=True)
    ax, sgn = np.abs(v[:, 0]), np.where(v[:, 0] < 0, -1., 1.); e = np.hypot((ax - CUT[0]) / CUT[2], (v[:, 1] - CUT[1]) / CUT[3]); t = np.clip((1.55 - e) / .5, 0, 1) * np.clip((ax - 1.) / .8, 0, 1) * (v[:, 2] > 3) * np.clip((7.0 - ax) / .5, 0, 1)
    hn = head['n'] * (1 - t[:, None]) + slope(ax, v[:, 1]) * np.stack([sgn, np.ones_like(sgn), np.ones_like(sgn)], 1) * t[:, None]; hn /= np.linalg.norm(hn, axis=1, keepdims=True); head = {**head, 'n': hn}
    out = dict(head); out['f'], out['uv'] = f[idx], head['uv'][idx]; f2 = out['f']; lids, lash, eyes = [], [], []
    e = np.concatenate([f2[:, [0, 1]], f2[:, [1, 2]], f2[:, [2, 0]]]); key = np.sort(e, 1); u, inv, cnt = np.unique(key, axis=0, return_inverse=True, return_counts=True); bd = np.unique(e[cnt[inv.ravel()] == 1])
    uvv = np.zeros((len(v), 2)); uvv[f2.ravel()] = out['uv'].reshape(-1, 2)
    for sg in (1, -1):
        L = np.array([i for i in bd if v[i, 0] * sg > 0 and v[i, 1] > 140 and v[i, 2] > 2]); L = walk(L, e[cnt[inv.ravel()] == 1]); an = np.unwrap(np.arctan2(v[L, 1] - CY, v[L, 0] * sg - CX))
        if an[-1] < an[0]: L, an = L[::-1], an[::-1]
        k = int(np.argmin((an + np.pi) % (2 * np.pi))); an = np.concatenate([an[k:], an[:k] + 2 * np.pi]); L = np.roll(L, -k); an -= 2 * np.pi * np.floor((an[0] + np.pi) / (2 * np.pi)); an = np.maximum.accumulate(an) + np.arange(len(an)) * 1e-6; print('眼眶外圈', len(L))
        # 眼眶：平均角度取點，外圈照原本的頂點內插
        n, m = 96, 9; op = np.concatenate([curve(OPEN_UP, 300), curve(OPEN_LOW, 400)[1:-1]]); w = lambda p: np.stack([p[..., 0] * C + CX, CY - p[..., 1] * C], -1)
        a0 = np.arctan2(w(op)[:, 1] - CY, w(op)[:, 0] - CX); o = np.argsort(a0); th = np.linspace(-np.pi, np.pi, n, endpoint=False); per = lambda x, xp, y: np.stack([np.interp(x, xp, y[:, k], period=2 * np.pi) for k in range(y.shape[1])], 1)
        rim = per(th, a0[o], op[o]); O = v[L] * [sg, 1, 1]; ring = per(th, an, O); rc = per(th, an, colour(uvv[L])); rn = per(th, an, head['n'][L] * [sg, 1, 1])
        s = np.linspace(0, 1, m) ** 1.25; ease = lambda x: x * x * (3 - 2 * x)
        def lidpos(p, outer):
            q = w(p); xy = q[None] * (1 - s[:, None, None]) + outer[None, :, :2] * s[:, None, None]; z = F(xy[..., 0], xy[..., 1]); dz = outer[:, 2] - F(outer[:, 0], outer[:, 1])
            z = z + dz * ease(s)[:, None]; a = np.concatenate([xy, z[..., None]], -1); lip = a[0] - [0, 0, .42]; lip[:, :2] += (np.array([CX, CY]) - lip[:, :2]) * -.02; return np.concatenate([lip[None], a])
        B = lidpos(rim, ring); col = rc[None] * s[:, None, None] + (np.float64([251, 222, 207]) * (1 - s[:, None, None])); shade = np.clip((w(rim)[:, 1] - CY) / 1.5, 0, 1)[:, None] * np.exp(-(s / .35) ** 2)[:, None, None]; col = col * (1 - shade * np.float64([.03, .12, .13])); col = np.concatenate([col[:1] * [.80, .62, .60], col])
        q = dict(v=B.reshape(-1, 3)); I = np.arange((m + 1) * n).reshape(m + 1, n); a, b, c_, d = I[:-1], np.roll(I[:-1], -1, 1), np.roll(I[1:], -1, 1), I[1:]
        T = [np.stack([a.ravel(), c_.ravel(), b.ravel()], 1), np.stack([a.ravel(), d.ravel(), c_.ravel()], 1)]
        last = len(q['v']); q['v'] = np.concatenate([q['v'], O]); col = np.concatenate([col.reshape(-1, 3), colour(uvv[L])])
        i = j = 0; X = np.concatenate([th, [np.pi]]); Y = np.concatenate([an, [an[0] + 2 * np.pi]]); base = I[-1]; tri = []  # 最外圈縫到原本的頂點
        i0 = int(np.argmin(np.abs(th - an[0]))); st = 0
        while i < n or j < len(L):
            ta = th[(i0 + i + 1) % n] + 2 * np.pi * ((i0 + i + 1) // n); tb = an[(j + 1) % len(L)] + 2 * np.pi * ((j + 1) // len(L)); A_, B_ = base[(i0 + i) % n], last + j % len(L)
            if j >= len(L) or (i < n and ta <= tb): tri.append([A_, B_, base[(i0 + i + 1) % n]]); i += 1
            else: tri.append([A_, B_, last + (j + 1) % len(L)]); j += 1
        q['f'] = np.concatenate([*T, np.array(tri)]); q['col'] = col
        for k in MOODS:
            dv = head[k][L] * [sg, 1, 1]; r2 = per(th, an, O + dv); q[k] = np.concatenate([lidpos(lid(rim, k), r2).reshape(-1, 3), O + dv]) - q['v']
        nn = slope(q['v'][:, 0], q['v'][:, 1]); y = np.tile(ease(s)[:, None, None] ** 2, (1, n, 1)); nn[n:last] = nn[n:last] * (1 - y.reshape(-1, 1)) + np.tile(rn, (m, 1)) * y.reshape(-1, 1); nn[last:] = head['n'][L] * [sg, 1, 1]; nn[I[-1]] = rn; q['n'] = nn / np.linalg.norm(nn, axis=1, keepdims=True); lids.append(turn(q, sg))
        # 睫毛：浮在臉面前一點點
        for p, p1, cc, *tag in lashes():
            h = {'low': .05, 'fold': .035}.get(tag[0] if tag else '', .11); mm, nn_ = p.shape[:2]; bump = np.sin(np.linspace(0, np.pi, nn_))[None, :, None] * (.05 if not tag else .01)
            def at(x, up=1): t = w(x); return np.concatenate([t, F(t[..., 0], t[..., 1])[..., None] + h + bump], -1).reshape(-1, 3)
            q = dict(v=at(p), f=grid(mm, nn_), col=cc.reshape(-1, 3))
            for k, (a_, b_) in MOODS.items(): g = b_ if tag and tag[0] == 'low' else a_; q[k] = at(p + (p1 - p) * g) - q['v']
            z = np.cross(*(q['v'][q['f'][:, t]] - q['v'][q['f'][:, 0]] for t in (1, 2)))[:, 2].sum(); q['f'] = q['f'] if z > 0 else q['f'][:, ::-1]; q['n'] = np.tile([0., .25, 1.], (len(q['v']), 1)) / np.hypot(.25, 1); lash.append(turn(q, sg))
        # 眼球：貼著臉面往後縮的一片，虹膜的寬高照立繪
        r = np.array([0, .4, .75, 1, 1.12]); half = n // 2; p = rim[None, ::2] * r[:, None, None]; xy = w(p); z = F(xy[..., 0], xy[..., 1]) - .30 - .10 * (1 - np.minimum(r, 1) ** 2)[:, None]; I = np.arange(len(r) * half).reshape(len(r), half); a, b, c_, d = I[:-1], np.roll(I[:-1], -1, 1), np.roll(I[1:], -1, 1), I[1:]
        uv = np.stack([.5 + (p[..., 0] - 3.5) / 134 * .325, .5 - (p[..., 1] - 17) / 161 * .325], -1).reshape(-1, 2); q = dict(v=np.concatenate([xy, z[..., None]], -1).reshape(-1, 3), f=np.concatenate([np.stack([a.ravel(), c_.ravel(), b.ravel()], 1), np.stack([a.ravel(), d.ravel(), c_.ravel()], 1)])); q['uvv'] = uv
        q['n'] = np.tile([0., 0., 1.], (len(q['v']), 1)); q = turn(q, sg); q['uv'] = q.pop('uvv')[q['f']]; eyes.append(q)
    return out, join(lids), join(lash), join(eyes)


def walk(L, edges):
    """把洞口的頂點沿著邊排成一圈（眼尾附近的點很密，用角度排會跳號而破洞）"""
    inside, near = set(L.tolist()), {}
    for a, b in edges.tolist():
        if a in inside and b in inside: near.setdefault(a, []).append(b); near.setdefault(b, []).append(a)
    o = [int(L[0])]; seen = {o[0]}
    while True:
        n = [x for x in near[o[-1]] if x not in seen]
        if not n: break
        o.append(n[0]); seen.add(n[0])
    assert len(o) == len(L), '眼眶外圈不是一整圈'; return np.array(o)
def normals(v, f):
    n = np.zeros_like(v); c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], c)
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9)
def turn(q, sg):
    """面朝外；另一眼左右鏡射"""
    z = np.cross(q['v'][q['f'][:, 1]] - q['v'][q['f'][:, 0]], q['v'][q['f'][:, 2]] - q['v'][q['f'][:, 0]])[:, 2].sum()
    if z < 0: q['f'] = q['f'][:, ::-1]
    if 'n' in q and (q['n'][:, 2] < 0).mean() > .5: q['n'] = -q['n']
    if sg < 0:
        for k in ('v', 'n', *MOODS):
            if k in q: q[k] = q[k] * [-1, 1, 1]
        q['f'] = q['f'][:, ::-1]
    return q
def join(qs):
    o = np.cumsum([0] + [len(q['v']) for q in qs[:-1]]); return {k: np.concatenate([q[k] + i if k == 'f' else q[k] for q, i in zip(qs, o)]) for k in qs[0]}
