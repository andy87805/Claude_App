"""程序化產生寫實 PBR 貼圖（柏油、路緣石、草地、碎石、混凝土、碳纖維…）。

在 Blender 內執行（使用 Blender 內建的 numpy 與影像存檔功能）：
    blender -b -P racing/blender/textures.py

輸出到 racing/unity/Assets/Art/Textures/。所有貼圖都是無縫（可平鋪）的。
命名規則：
    *_albedo.jpg   基本色（sRGB）
    *_normal.png   法線貼圖（OpenGL / Unity 慣例，綠色朝上）
    *_mask.png     R=金屬度、G=環境光遮蔽、A=光滑度（Unity URP Lit 的 Metallic 貼圖格式）
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import OUT_TEX, save_image  # noqa: E402

RNG = np.random.default_rng(20261214)


# ---------------------------------------------------------------- 雜訊工具
def value_noise(size, freq, rng=RNG):
    """無縫 value noise，freq = 每邊格數。回傳 0..1。"""
    g = rng.random((freq, freq)).astype(np.float32)
    coords = np.arange(size, dtype=np.float32) * freq / size
    i0 = np.floor(coords).astype(int)
    f = coords - i0
    f = f * f * (3 - 2 * f)
    i0 %= freq
    i1 = (i0 + 1) % freq
    # 先沿 x，再沿 y 內插
    a = g[i0][:, i0] * (1 - f)[None, :] + g[i0][:, i1] * f[None, :]
    b = g[i1][:, i0] * (1 - f)[None, :] + g[i1][:, i1] * f[None, :]
    return a * (1 - f)[:, None] + b * f[:, None]


def fbm(size, base_freq, octaves=5, gain=0.5, rng=RNG):
    total = np.zeros((size, size), np.float32)
    amp, norm, freq = 1.0, 0.0, base_freq
    for _ in range(octaves):
        if freq > size:
            break
        total += value_noise(size, freq, rng) * amp
        norm += amp
        amp *= gain
        freq *= 2
    return total / norm


def blur(img, radius=1):
    """無縫的方框模糊（重複數次接近高斯）。"""
    out = img.astype(np.float32)
    for _ in range(2):
        acc = np.zeros_like(out)
        n = 0
        for dy in range(-radius, radius + 1):
            for dx in range(-radius, radius + 1):
                acc += np.roll(np.roll(out, dy, 0), dx, 1)
                n += 1
        out = acc / n
    return out


def normal_from_height(h, strength):
    """從高度圖算法線（無縫）。strength 越大越凹凸。"""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * strength
    n = np.stack([-dx, dy, np.ones_like(h)], -1)  # OpenGL：+Y 向上
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def speckles(size, density, radius_px, rng=RNG):
    """隨機小顆粒（碎石骨材）。回傳 0..1 遮罩。"""
    count = int(size * size * density)
    img = np.zeros((size, size), np.float32)
    ys = rng.integers(0, size, count)
    xs = rng.integers(0, size, count)
    vals = rng.random(count).astype(np.float32)
    np.maximum.at(img, (ys, xs), vals)
    if radius_px > 0:
        img = blur(img, radius_px) * (2 * radius_px + 1) ** 2 * 0.6
    return np.clip(img, 0, 1)


def mask(metal, ao, smooth):
    """組出 URP Metallic 貼圖：R=金屬度 G=AO B=0 A=光滑度。"""
    shape = np.broadcast_shapes(np.shape(metal), np.shape(ao), np.shape(smooth))
    m = np.zeros(shape + (4,), np.float32)
    m[..., 0] = metal
    m[..., 1] = ao
    m[..., 3] = smooth
    return m


def srgb(rgb):
    return np.asarray(rgb, np.float32) / 255.0


def colorize(t, c0, c1):
    t = np.clip(t, 0, 1)[..., None]
    return srgb(c0) * (1 - t) + srgb(c1) * t


# ---------------------------------------------------------------- 各種材質
def asphalt_detail(size=1024):
    """柏油骨材細節（平鋪約 1.5 m），作為 Detail Map 疊在主路面上。"""
    stones = speckles(size, 0.06, 1)
    fine = fbm(size, 64, 4)
    h = stones * 0.7 + fine * 0.3
    pits = (value_noise(size, 256) > 0.82).astype(np.float32)
    h -= pits * 0.25
    # Detail albedo 以 0.5 為中性灰
    albedo = 0.5 + (stones - 0.35) * 0.35 + (fine - 0.5) * 0.15
    albedo = np.repeat(np.clip(albedo, 0, 1)[..., None], 3, -1)
    save_image("asphalt_detail_albedo", albedo, "JPEG")
    save_image("asphalt_detail_normal", normal_from_height(h, 6.0), "PNG")


def road(size=1024, width_m=14.0):
    """主路面：U 橫跨整個路寬（含兩側白線），V 沿著賽道方向每 width_m 公尺重複一次。"""
    u = (np.arange(size) + 0.5) / size
    U = np.broadcast_to(u[None, :], (size, size))

    large = fbm(size, 4, 4)
    patches = fbm(size, 8, 3)
    # 兩條車輪壓過的深色膠痕 + 中央較乾淨
    rubber = np.exp(-((U - 0.40) / 0.12) ** 2) * 0.9 + np.exp(-((U - 0.60) / 0.12) ** 2) * 0.7
    rubber *= 0.65 + 0.35 * fbm(size, 16, 3)
    # 補修過的柏油塊（顏色較深、邊緣較直）
    repair = ((value_noise(size, 10) > 0.83) & (np.abs(U - 0.5) < 0.3)).astype(np.float32)
    repair = blur(repair, 2)
    # 細裂縫
    crack = np.abs(fbm(size, 24, 4) - 0.5) < 0.006
    crack = blur(crack.astype(np.float32), 1)

    base = 0.30 + (large - 0.5) * 0.10 + (patches - 0.5) * 0.06
    base -= rubber * 0.13 + repair * 0.025 + crack * 0.08
    base = np.clip(base, 0.05, 1)
    albedo = np.stack([base * 1.00, base * 1.00, base * 1.03], -1)

    # 兩側白線（寬約 0.2 m）
    line_w = 0.2 / width_m
    edge = 0.012
    line = ((U > edge) & (U < edge + line_w)) | ((U < 1 - edge) & (U > 1 - edge - line_w))
    line = blur(line.astype(np.float32), 1)
    wear = fbm(size, 32, 3)
    line *= np.clip(0.75 + wear * 0.4, 0, 1)
    paint = srgb((228, 228, 222))
    albedo = albedo * (1 - line[..., None]) + paint * line[..., None]

    h = large * 0.3 + patches * 0.2 - crack * 0.6 + line * 0.15
    # 有膠痕的地方比較亮滑；白漆更滑
    smooth = 0.22 + rubber * 0.18 + line * 0.18 - crack * 0.1
    save_image("road_albedo", albedo, "JPEG")
    save_image("road_normal", normal_from_height(h, 3.0), "PNG")
    save_image("road_mask", mask(0.0, 1 - crack * 0.5, np.clip(smooth, 0, 1)), "PNG")


def kerb(size=512):
    """紅白路緣石：V 方向每格一個顏色區塊（一張貼圖 = 紅 + 白各一塊），U 跨路緣石寬度。"""
    v = (np.arange(size) + 0.5) / size
    V = np.broadcast_to(v[:, None], (size, size))
    u = (np.arange(size) + 0.5) / size
    U = np.broadcast_to(u[None, :], (size, size))
    red = V < 0.5
    col = np.where(red[..., None], srgb((196, 24, 28)), srgb((235, 235, 230)))
    dirt = fbm(size, 16, 5)
    tyre = np.exp(-((U - 0.35) / 0.2) ** 2) * fbm(size, 8, 3)
    col = col * (0.85 + dirt[..., None] * 0.2) * (1 - tyre[..., None] * 0.45)
    # 隆起的波浪（法線）＋ 外側斜面
    ridge = np.sin(V * np.pi * 4) * 0.5 + 0.5
    h = ridge * 0.6 + U * 0.8 + dirt * 0.2
    save_image("kerb_albedo", np.clip(col, 0, 1), "JPEG")
    save_image("kerb_normal", normal_from_height(h, 2.5), "PNG")
    save_image("kerb_mask", mask(0.0, 1.0, 0.45 - dirt * 0.2), "PNG")


def grass(size=1024):
    blades = fbm(size, 128, 3)
    clumps = fbm(size, 8, 4)
    dry = fbm(size, 4, 3)
    t = np.clip(blades * 0.6 + clumps * 0.6 - 0.2, 0, 1)
    dark = srgb((38, 62, 22))
    light = srgb((96, 120, 48))
    straw = srgb((128, 118, 66))
    col = dark * (1 - t[..., None]) + light * t[..., None]
    d = np.clip((dry - 0.55) * 3, 0, 1)[..., None] * 0.5
    col = col * (1 - d) + straw * d
    h = blades * 0.7 + clumps * 0.3
    save_image("grass_albedo", col, "JPEG")
    save_image("grass_normal", normal_from_height(h, 4.0), "PNG")
    save_image("grass_mask", mask(0.0, 0.6 + blades * 0.4, 0.12 + blades * 0.06), "PNG")


def gravel(size=1024):
    rng = np.random.default_rng(7)
    h = np.zeros((size, size), np.float32)
    col = np.broadcast_to(srgb((92, 86, 78)), (size, size, 3)).copy()
    # 用許多小圓石疊出來
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    palette = srgb([(150, 140, 125), (120, 112, 100), (175, 165, 148), (95, 90, 84)])
    cell = 16
    for cy in range(0, size, cell):
        for cx in range(0, size, cell):
            for _ in range(5):
                px = cx + rng.random() * cell
                py = cy + rng.random() * cell
                r = 3 + rng.random() * 5
                x0, x1 = int(px - r - 1), int(px + r + 2)
                y0, y1 = int(py - r - 1), int(py + r + 2)
                ys = np.arange(y0, y1) % size
                xs = np.arange(x0, x1) % size
                dy = (np.arange(y0, y1) - py)[:, None]
                dx = (np.arange(x0, x1) - px)[None, :]
                d = np.sqrt(dx * dx + dy * dy) / r
                dome = np.sqrt(np.clip(1 - d * d, 0, 1))
                sub_h = h[np.ix_(ys, xs)]
                upd = dome > sub_h
                h[np.ix_(ys, xs)] = np.where(upd, dome, sub_h)
                c = palette[rng.integers(0, len(palette))] * (0.85 + rng.random() * 0.3)
                sub_c = col[np.ix_(ys, xs)]
                col[np.ix_(ys, xs)] = np.where(upd[..., None], c * (0.75 + 0.25 * dome[..., None]), sub_c)
    ao = 0.45 + h * 0.55
    col *= ao[..., None]
    save_image("gravel_albedo", np.clip(col, 0, 1), "JPEG")
    save_image("gravel_normal", normal_from_height(h, 5.0), "PNG")
    save_image("gravel_mask", mask(0.0, ao, 0.18 + h * 0.1), "PNG")


def concrete(size=1024):
    n = fbm(size, 8, 6)
    stains = np.clip((fbm(size, 4, 4) - 0.5) * 2.5, 0, 1)
    pores = (value_noise(size, 300) > 0.9).astype(np.float32)
    base = 0.62 + (n - 0.5) * 0.12 - stains * 0.12 - pores * 0.08
    col = np.stack([base, base * 0.99, base * 0.96], -1)
    save_image("concrete_albedo", np.clip(col, 0, 1), "JPEG")
    save_image("concrete_normal", normal_from_height(n * 0.5 - pores * 0.3, 2.0), "PNG")
    save_image("concrete_mask", mask(0.0, 1.0, 0.2 + stains * 0.1), "PNG")


def carbon(size=512):
    """2x2 斜紋碳纖維。"""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    tow = size / 16.0
    a = np.floor(xx / tow)
    b = np.floor(yy / tow)
    twill = ((a + np.floor(b / 2) * 2 + b) % 4) < 2
    fx = (xx % tow) / tow
    fy = (yy % tow) / tow
    weave_dir = np.where(twill, fx, fy)
    fiber = np.sin(np.where(twill, fy, fx) * np.pi * 14) * 0.5 + 0.5
    bulge = np.sin(weave_dir * np.pi)
    h = bulge * 0.8 + fiber * 0.1
    base = 0.035 + bulge * 0.03 + fiber * 0.012
    col = np.stack([base, base, base * 1.05], -1)
    save_image("carbon_albedo", col, "JPEG")
    save_image("carbon_normal", normal_from_height(h, 1.6), "PNG")
    save_image("carbon_mask", mask(0.0, 0.85 + bulge * 0.15, 0.78 + fiber * 0.1), "PNG")


def tyre_wall(size=512):
    """輪胎護牆（輪胎堆疊）側面：黑色橡膠 + 紅白輸送帶包覆。"""
    v = (np.arange(size) + 0.5) / size
    V = np.broadcast_to(v[:, None], (size, size))
    u = (np.arange(size) + 0.5) / size
    U = np.broadcast_to(u[None, :], (size, size))
    band = (np.floor(U * 4) % 2 == 0)
    col = np.where(band[..., None], srgb((200, 30, 30)), srgb((230, 230, 230)))
    dirt = fbm(size, 16, 4)
    col *= (0.8 + dirt[..., None] * 0.25)
    bolts = ((np.abs(V - 0.25) < 0.015) | (np.abs(V - 0.75) < 0.015)).astype(np.float32)
    col *= (1 - bolts[..., None] * 0.5)
    h = np.sin(V * np.pi * 2) * 0.5 + 0.5 + dirt * 0.1
    save_image("tyrewall_albedo", np.clip(col, 0, 1), "JPEG")
    save_image("tyrewall_normal", normal_from_height(h, 1.5), "PNG")


def rubber(size=512):
    n = fbm(size, 32, 4)
    base = 0.035 + n * 0.02
    col = np.stack([base, base, base], -1)
    scuff = np.clip((fbm(size, 8, 3) - 0.55) * 3, 0, 1)
    save_image("rubber_albedo", col, "JPEG")
    save_image("rubber_normal", normal_from_height(n, 1.0), "PNG")
    save_image("rubber_mask", mask(0.0, 1.0, 0.32 - scuff * 0.15), "PNG")


def fence(size=512):
    """鐵絲網（菱形網格）：alpha 為鏤空遮罩，Unity 用 Alpha Clipping。"""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    cells = 10
    a = (xx + yy) * cells
    b = (xx - yy) * cells
    wire = np.minimum(np.abs(a - np.round(a)), np.abs(b - np.round(b)))
    alpha = (wire < 0.035).astype(np.float32)
    alpha = np.clip(blur(alpha, 1) * 1.6, 0, 1)
    col = np.ones((size, size, 4), np.float32)
    col[..., :3] = 0.55
    col[..., 3] = alpha
    save_image("fence_albedo", col, "PNG")


def crowd(size=512):
    """看台觀眾：隨機彩色小點 + 每排座位的陰影。"""
    rng = np.random.default_rng(3)
    rows, cols = 16, 64
    palette = srgb([(200, 40, 40), (240, 240, 240), (30, 60, 160), (250, 200, 30), (40, 40, 40),
                    (230, 120, 40), (60, 140, 60), (180, 180, 190), (120, 30, 120)])
    cell = rng.integers(0, len(palette), (rows, cols))
    empty = rng.random((rows, cols)) < 0.12
    yy, xx = np.mgrid[0:size, 0:size]
    r = (yy * rows // size)
    c = (xx * cols // size)
    col = palette[cell[r, c]]
    seat = srgb((70, 75, 85))
    col = np.where(empty[r, c][..., None], seat, col)
    fy = (yy * rows / size) % 1.0
    fx = (xx * cols / size) % 1.0
    head = ((fx - 0.5) ** 2 * 4 + (fy - 0.35) ** 2 * 6) < 0.25
    shade = np.where(head, 1.0, 0.55)[..., None]
    col = col * shade
    col = np.where((fy > 0.82)[..., None], seat * 0.6, col)
    save_image("crowd_albedo", np.clip(col, 0, 1), "JPEG")


def smoke(size=256):
    """煙霧粒子：柔和的雲狀圓斑，alpha 往外淡出。"""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    d = np.sqrt((xx - size / 2) ** 2 + (yy - size / 2) ** 2) / (size / 2)
    n = fbm(size, 4, 5)
    a = np.clip(1 - d * (0.8 + n * 0.5), 0, 1) ** 1.6
    col = np.ones((size, size, 4), np.float32)
    col[..., :3] = (0.85 + n * 0.15)[..., None]
    col[..., 3] = a
    save_image("smoke_albedo", col, "PNG")


def main():
    os.makedirs(OUT_TEX, exist_ok=True)
    for fn in (asphalt_detail, road, kerb, grass, gravel, concrete, carbon, tyre_wall, rubber, fence, crowd, smoke):
        print("[textures]", fn.__name__)
        fn()
    print("[textures] done ->", OUT_TEX)


if __name__ == "__main__":
    main()
