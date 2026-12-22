"""距離場小工具：基本形、平滑聯集、轉成網格並減面。單位：公分。"""
import numpy as np
from skimage.measure import marching_cubes


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def ellipsoid(p, c, r):
    q = (p - np.asarray(c, float)) / np.asarray(r, float)
    k0 = np.linalg.norm(q, axis=-1)
    k1 = np.linalg.norm(q / np.asarray(r, float), axis=-1)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-6)


def cone(p, a, b, ra, rb, sq=(1, 1, 1)):
    """兩端半徑不同的膠囊；sq 可把截面壓扁。"""
    s = np.asarray(sq, float)
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = b - a
    t = np.clip(((p - a) @ d) / (d @ d), 0, 1)
    q = (p - (a + t[..., None] * d)) / s
    return (np.linalg.norm(q, axis=-1) - (ra + (rb - ra) * t)) * min(s)


def rbox(p, c, half, r):
    q = np.abs(p - np.asarray(c, float)) - (np.asarray(half, float) - r)
    return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(axis=-1), 0) - r


def loft(p, ys, ax, az, cz, power=2.0):
    """沿 y 變化的橢圓柱：ys 為節點高度，ax/az 為半徑，cz 為中心 z。"""
    y = p[..., 1]
    a, b, c = np.interp(y, ys, ax), np.interp(y, ys, az), np.interp(y, ys, cz)
    k = (np.abs(p[..., 0] / a) ** power + np.abs((p[..., 2] - c) / b) ** power) ** (1 / power)
    return (k - 1) * np.minimum(a, b)


def mesh(fn, lo, hi, step):
    """回傳 (verts, faces)，外側法線朝外。"""
    lo, hi = np.asarray(lo, float), np.asarray(hi, float)
    n = np.ceil((hi - lo) / step).astype(int) + 1
    axes = [lo[i] + np.arange(n[i]) * step for i in range(3)]
    grid = np.stack(np.meshgrid(*axes, indexing="ij"), -1)
    vals = np.empty(n)
    for i in range(0, n[0], 24):
        vals[i:i + 24] = fn(grid[i:i + 24])
    v, f, _, _ = marching_cubes(vals, 0.0, spacing=(step,) * 3)
    v = v + lo
    # 確認方向：面的法線應該指向距離場變大的方向
    tri = v[f]
    nrm = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    ok = np.linalg.norm(nrm, axis=1) > 1e-9
    f, nrm, tri = f[ok], nrm[ok], tri[ok]
    c = tri.mean(1)
    u = nrm / np.linalg.norm(nrm, axis=1, keepdims=True)
    if np.mean(fn(c + u * step) > fn(c - u * step)) < 0.5:
        f = f[:, ::-1]
    return v, f


def decimate(v, f, target):
    """用 Blender 的減面修改器，保留輪廓。"""
    import bpy
    me = bpy.data.meshes.new("tmp")
    me.from_pydata(v.tolist(), [], f.tolist())
    ob = bpy.data.objects.new("tmp", me)
    bpy.context.scene.collection.objects.link(ob)
    m = ob.modifiers.new("d", "DECIMATE")
    m.ratio = min(1.0, target / len(f))
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    out = ev.to_mesh()
    out.calc_loop_triangles()
    nv = np.array([x.co[:] for x in out.vertices])
    nf = np.array([t.vertices[:] for t in out.loop_triangles])
    ev.to_mesh_clear()
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    return nv, nf


def grad_normals(fn, v, e=0.25):
    """用距離場的梯度當法線，比三角形平均更平滑。"""
    n = np.stack([fn(v + d) - fn(v - d) for d in np.eye(3) * e], -1)
    return n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-9)
