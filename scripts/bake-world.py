"""把世界地圖烘成一張灰階圖 public/world.webp，給首頁的地球用。需要 numpy、scipy、Pillow。
用法：python3 scripts/bake-world.py land-50m.json public/world.webp
land-50m.json 來自 npm 的 world-atlas（Natural Earth，公共領域）。

上半 1024x512：離海岸多遠（球面距離，128 是海岸，越亮越裡面，±0.09 弧度到底）
下半四格 512x256：左上城市燈光、右上雲、左下沙漠、右下冰雪
"""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy.spatial import cKDTree

src, out = sys.argv[1:]
rng = np.random.default_rng(7)
topo = json.load(open(src))
sx, sy = topo['transform']['scale']; tx, ty = topo['transform']['translate']
arcs = [np.cumsum(np.array(a), axis=0) * [sx, sy] + [tx, ty] for a in topo['arcs']]

def ring(ids):
    parts = [arcs[i] if i >= 0 else arcs[~i][::-1] for i in ids]
    r = np.vstack([parts[0]] + [p[1:] for p in parts[1:]])
    x = np.unwrap(r[:, 0], period=360)  # 跨過換日線的接起來
    r = np.stack([x, r[:, 1]], -1)
    if abs(x[-1] - x[0]) > 180: r = np.vstack([r, [x[-1], -90], [x[0], -90]])  # 南極洲繞一整圈
    return r

BW, BH = 4096, 2048
big = Image.new('L', (BW, BH)); pen = ImageDraw.Draw(big)
def fill(r, v):
    for turn in (-360, 0, 360): pen.polygon([((x + turn + 180) / 360 * BW, (90 - y) / 180 * BH) for x, y in r], fill=v)
def area(r):  # 平方度，乘上緯度的縮小
    x, y = r[:, 0], r[:, 1]
    return abs(np.dot(x[:-1], y[1:]) - np.dot(x[1:], y[:-1])) / 2 * np.cos(np.radians(y.mean()))
polys = [p for g in topo['objects']['land']['geometries'] for p in (g['arcs'] if g['type'] == 'MultiPolygon' else [g['arcs']])]
for p in polys:
    rings = [ring(r) for r in p]
    if area(rings[0]) < 0.35: continue
    fill(rings[0], 255)
    for hole in rings[1:]: fill(hole, 0)
land = np.array(big) > 127

def sphere(w, h):
    lon = (np.arange(w) + .5) / w * 2 * np.pi - np.pi; lat = np.pi / 2 - (np.arange(h) + .5) / h * np.pi
    lon, lat = np.meshgrid(lon, lat)
    return np.stack([np.cos(lat) * np.sin(lon), np.sin(lat), np.cos(lat) * np.cos(lon)], -1)
def spot(lat, lon):
    lat, lon = np.radians(lat), np.radians(lon)
    return np.array([np.cos(lat) * np.sin(lon), np.sin(lat), np.cos(lat) * np.cos(lon)])

edge = np.zeros_like(land)
edge[:, :-1] |= land[:, :-1] != land[:, 1:]; edge[:-1] |= land[:-1] != land[1:]
W, H = 1024, 512
at = sphere(W, H)
far, _ = cKDTree(sphere(BW, BH)[edge]).query(at.reshape(-1, 3))
far = far.reshape(H, W) * np.where(land[2::4, 2::4], 1, -1)
sdf = np.clip(128 + far / .09 * 127, 0, 255)

w, h = 512, 256
low = sphere(w, h)
def noise(p, octaves, first, seed):  # 球面上接得起來的雜訊
    r = np.random.default_rng(seed); total = np.zeros(p.shape[:-1]); size = 0
    for o in range(octaves):
        g = r.random((40, 40, 40)); q = p * first * 2 ** o + 19.5
        i = np.floor(q).astype(int); f = q - i; f = f * f * (3 - 2 * f)
        v = 0
        for c in np.ndindex(2, 2, 2):
            k = np.prod(np.where(c, f, 1 - f), -1)
            v = v + k * g[tuple(((i[..., n] + c[n]) % 40) for n in range(3))]
        total += v / 2 ** o; size += 1 / 2 ** o
    return total / size

CITIES = '''25 121.5 3;22.6 120.3 2;24.1 120.7 1;35.7 139.7 4;34.7 135.5 3;35.2 137 2;33.6 130.4 1;43 141.3 1;37.5 127 3;35.2 129 1;31.2 121.5 4;39.9 116.4 3;23.1 113.3 3;22.3 114.2 3;30.6 104 2;30.6 114.3 2;29.5 106.5 2;34.3 109 1;41.8 123.4 1;14.6 121 2;10.8 106.7 2;21 105.8 1;13.7 100.5 3;3.1 101.7 2;1.3 103.8 3;-6.2 106.8 3;-7.3 112.7 1;28.6 77.2 3;19 72.9 3;13 77.6 2;13.1 80.3 2;22.6 88.4 2;23.8 90.4 2;24.9 67 2;31.5 74.3 2;25.2 55.3 2;24.7 46.7 1;35.7 51.4 2;33.3 44.4 1;41 29 3;30 31.2 3;32.1 34.8 1;55.8 37.6 3;59.9 30.3 1;50.5 30.5 1;52.2 21 1;52.5 13.4 2;50.1 8.7 2;48.1 11.6 1;48.2 16.4 1;47.5 19 1;48.9 2.3 3;51.5 -.1 3;53.5 -2.2 2;52.4 4.9 2;50.8 4.4 1;45.5 9.2 2;41.9 12.5 2;40.4 -3.7 2;41.4 2.2 2;38.7 -9.1 1;37.9 23.7 1;59.3 18 1;6.5 3.4 2;-26.2 28 2;-33.9 18.4 1;-1.3 36.8 1;9 38.7 1;5.6 -.2 1;33.6 -7.6 1;-4.3 15.3 1;40.7 -74 4;42.4 -71 2;38.9 -77 2;33.7 -84.4 2;25.8 -80.2 2;41.9 -87.6 3;42.3 -83 1;43.7 -79.4 2;45.5 -73.6 1;29.8 -95.4 2;32.8 -96.8 2;39.7 -105 1;33.4 -112 1;34 -118.2 4;37.8 -122.3 3;47.6 -122.3 2;49.3 -123.1 1;19.4 -99.1 3;20.7 -103.3 1;4.7 -74.1 2;10.5 -66.9 1;-12 -77 2;-33.4 -70.7 2;-34.6 -58.4 3;-23.5 -46.6 4;-22.9 -43.2 3;-19.9 -43.9 1;-15.8 -47.9 1;-8 -34.9 1;-33.9 151.2 3;-37.8 145 3;-27.5 153 2;-32 115.9 1;-36.8 174.8 1'''
lights = np.zeros((h, w)); small = land[4::8, 4::8]
for c in CITIES.split(';'):
    la, lo, big_ = map(float, c.split())
    for k in range(int(3 + big_ * 4)):
        away = 0 if k == 0 else rng.uniform(1.4, 2 + big_ * 1.9); turn = rng.uniform(0, 6.28)
        p = spot(la + away * np.sin(turn), lo + away * np.cos(turn) / np.cos(np.radians(la)))
        d = np.linalg.norm(low - p, axis=-1); r = (.012 + .004 * big_) if k == 0 else .0085
        lights = np.maximum(lights, np.exp(-(d / r) ** 2) * (1 if k == 0 else rng.uniform(.5, .9)))
near_land = far[::2, ::2] > -.012
lights *= near_land

clouds = noise(low * [1, 1.7, 1], 4, 3.1, 3)
clouds = np.clip((clouds - .3) / .4, 0, 1)

def blobs(items):
    v = np.zeros((h, w))
    for la, lo, r in items: v = np.maximum(v, 1 - np.linalg.norm(low - spot(la, lo), axis=-1) / np.radians(r))
    return np.clip(v, 0, 1)
rough = noise(low, 3, 6, 11) - .5
desert = blobs([(23, -8, 17), (24, 6, 17), (23, 18, 17), (22, 29, 15), (23, 45, 14), (30, 55, 11), (42, 62, 11), (43, 103, 12), (39, 84, 10), (-25, 122, 13), (-25, 133, 13), (-28, 140, 9), (-24, 17, 9), (33, -112, 11), (27, -105, 8), (-24, -69, 6), (28, 71, 7), (-46, -69, 7)])
desert = np.clip(desert * 1.6 + rough * .5, 0, 1)
lat = np.degrees(np.arcsin(low[..., 1]))
ice = np.maximum.reduce([np.clip((lat - 66) / 16, 0, 1), np.clip((-lat - 56) / 12, 0, 1), blobs([(73, -40, 20), (67, -45, 12)]) * 1.6, blobs([(33, 80, 8), (31, 88, 9), (46, 9, 3.5), (61, -148, 7), (62, 150, 12)]) * .9])
ice = np.clip(ice + rough * .5, 0, 1)

atlas = np.zeros((1024, 1024))
atlas[:512] = sdf
for (y, x), v in {(512, 0): lights, (512, 512): clouds, (768, 0): desert, (768, 512): ice}.items(): atlas[y:y + h, x:x + w] = v * 255
Image.fromarray(atlas.round().astype('uint8'), 'L').convert('RGB').save(out, quality=88, method=6)
print(Path(out).stat().st_size)
