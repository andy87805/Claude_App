"""合成 V6 渦輪混合動力引擎聲（可無縫循環的取樣），以及胎噪、風切、換檔聲。

    python3 racing/tools/gen_engine_audio.py

原理：四行程 V6 每兩轉點火 6 次，所以聲音由「引擎循環頻率」(rpm/120) 的各階諧波組成，
第 6 階（點火頻率）最強；再乘上排氣管的共振峰、加入跟著點火脈衝調變的燃燒噪音、
渦輪的高頻嘯聲，最後輕微飽和失真。所有成分的頻率都是循環頻率的整數倍，
雜訊也用頻域產生（週期性），所以取樣頭尾可以無縫接起來。
輸出：racing/unity/Assets/Audio/*.wav（32 kHz、16-bit、單聲道）
"""
import os
import wave

import numpy as np

SR = 32000
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "unity", "Assets", "Audio")
rng = np.random.default_rng(2026)


def periodic_noise(n, lo=20.0, hi=12000.0, tilt=0.0):
    """長度 n、可無縫循環的帶通雜訊（頻域隨機相位）。tilt<0 偏低頻。"""
    freqs = np.fft.rfftfreq(n, 1 / SR)
    mag = ((freqs >= lo) & (freqs <= hi)).astype(float)
    with np.errstate(divide="ignore"):
        mag *= np.where(freqs > 0, (freqs / 1000.0) ** tilt, 0)
    spec = mag * np.exp(1j * rng.uniform(0, 2 * np.pi, len(freqs)))
    x = np.fft.irfft(spec, n)
    return x / (np.abs(x).max() + 1e-9)


def resonance(f, peaks):
    """排氣/進氣共振峰：peaks = [(中心頻率, 頻寬, 增益)]。"""
    g = np.full_like(f, 0.25, dtype=float)
    for fc, bw, gain in peaks:
        g += gain / (1 + ((f - fc) / bw) ** 2)
    return g


def engine_loop(rpm, on_load=True, seconds=2.0):
    f_cyc = rpm / 120.0
    cycles = max(1, round(seconds * f_cyc))
    n = int(round(cycles / f_cyc * SR))
    # 讓長度剛好是整數個循環：把頻率微調到對齊取樣
    f_cyc = cycles * SR / n
    t = np.arange(n) / SR
    out = np.zeros(n)

    peaks = [(160, 90, 1.6), (850, 260, 1.0), (2300, 700, 0.55), (4200, 1200, 0.25)]
    if not on_load:
        peaks = [(140, 80, 1.8), (700, 220, 0.7), (1900, 600, 0.25)]
    n_max = int(9000 / f_cyc)
    for k in range(1, n_max + 1):
        f = k * f_cyc
        order = (3.2 if k % 6 == 0 else 1.1 if k % 3 == 0 else 0.45 if k % 2 == 0 else 0.25)
        a = order / k ** (0.55 if on_load else 0.9) * resonance(np.array([f]), peaks)[0]
        out += a * np.sin(2 * np.pi * f * t + rng.uniform(0, 2 * np.pi))

    # 燃燒/排氣噪音：跟著每次點火的脈衝調變
    phase = (t * f_cyc * 6) % 1.0
    pulse = np.exp(-phase * (14 if on_load else 9)) ** 2
    noise = periodic_noise(n, 300, 9000, -0.4)
    out += noise * pulse * (0.9 if on_load else 0.35) * np.abs(out).max() * 0.5

    # 渦輪嘯聲（只有加載時明顯）
    if on_load:
        turbo_f = round((3000 + rpm * 0.45) / f_cyc) * f_cyc
        out += np.sin(2 * np.pi * turbo_f * t) * np.abs(out).max() * 0.035
        mguk = round((rpm * 0.9) / f_cyc) * f_cyc  # MGU-K 的電機高頻
        out += np.sin(2 * np.pi * mguk * t) * np.abs(out).max() * 0.02
    else:
        # 收油時的爆裂聲（排氣管回火）
        pops = np.zeros(n)
        for _ in range(int(seconds * 5)):
            i = rng.integers(0, n)
            L = int(SR * 0.012)
            idx = (i + np.arange(L)) % n
            pops[idx] += rng.normal(0, 1, L) * np.exp(-np.arange(L) / (L / 4))
        out += pops * np.abs(out).max() * 0.6

    out /= np.abs(out).max() + 1e-9
    out = np.tanh(out * (2.2 if on_load else 1.4))
    return out / np.abs(out).max() * 0.9


def tyre_squeal(seconds=2.0):
    n = int(SR * seconds)
    t = np.arange(n) / SR
    base = periodic_noise(n, 700, 1600, 0.0)
    wobble = 1 + 0.35 * np.sin(2 * np.pi * 3 * t) + 0.2 * np.sin(2 * np.pi * 7 * t)
    tone = np.sin(2 * np.pi * 1100 * t + 2.0 * np.sin(2 * np.pi * 5 * t)) * 0.4
    x = (base + tone) * wobble
    return x / np.abs(x).max() * 0.8


def wind(seconds=3.0):
    n = int(SR * seconds)
    x = periodic_noise(n, 40, 2500, -1.0)
    return x / np.abs(x).max() * 0.8


def shift(seconds=0.14):
    n = int(SR * seconds)
    t = np.arange(n) / SR
    click = rng.normal(0, 1, n) * np.exp(-t / 0.006)
    thump = np.sin(2 * np.pi * 70 * t) * np.exp(-t / 0.03)
    x = click * 0.6 + thump
    return x / np.abs(x).max() * 0.9


def write(name, x):
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, name + ".wav")
    data = (np.clip(x, -1, 1) * 32767).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())
    print("[audio]", path, f"{len(x) / SR:.2f}s")


def main():
    for label, rpm in (("low", 4500), ("mid", 8000), ("high", 11500)):
        write(f"engine_on_{label}", engine_loop(rpm, True))
        write(f"engine_off_{label}", engine_loop(rpm, False))
    write("tyre_squeal", tyre_squeal())
    write("wind", wind())
    write("shift", shift())


if __name__ == "__main__":
    main()
