"""產生汐暮 澪音的模型 assets/models/hero_mione.glb 與貼圖 mione_*.webp。

    python build_mione.py              # 全部重做，約 4 分鐘
    python build_mione.py --from rig   # 從某一步開始（見 STEPS）
    python build_mione.py --geo        # 只重出模型，貼圖沿用

不是從零畫的，是拿現成的模型在 Blender 裡修（素材都在 sculpt/）：
  臉    mione_head.blend：D.Mon 原模型的頭（作者 dzooworks 允許自由使用），擺成睜眼淺笑並存下四種表情；
        mione/head_shape.py 把五官比例改成立繪的樣子，mione/eye_build.py 照 Live2D 原始圖層的輪廓換掉整組眼睛
  頭髮  mione_bust.glb：從立繪算出的半身雕刻，補平坑洞後把立繪與四視圖投影上色
  衣服  mione_body.npz：同樣補平、投影上色，再把小腿、靴子與下襬改成修長的比例
高面數的顏色和凹凸最後烘焙到低面數模型，零件與貼圖格式和 D.Mon 相同。
需要 Blender 5.3、NVIDIA 顯示卡，Python 要有 numpy scipy pillow opencv-python。
"""
import argparse
import os
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
BLENDER = os.environ.get("BLENDER", r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe")
PY, BL = "python", "blender"
# 每一步裡的幾條線互不相干，同時跑；一條線裡依序跑
STEPS = {
    "close": [[(BL, "hair_load"), (PY, "hair_split"), (BL, "hair_close"), (PY, "hair_cut")], [(BL, "cloth_close")], [(PY, "eye")]],
    "paint": [[(PY, "hair_paint"), (BL, "lowpoly", "h")], [(PY, "cloth_paint"), (BL, "lowpoly", "c")]],
    "rig": [[(PY, "rig")]],
    "bake": [[(BL, "assemble")]],
}


def command(kind, name, work, *extra):
    path = os.path.join(HERE, "mione", name + ".py")
    if kind == PY:
        return [sys.executable, path, work, *extra]
    return [BLENDER, "-b", "--factory-startup", "--python-exit-code", "1", "--python", path, "--", work, *extra]


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--from", dest="start", choices=STEPS, default="close")
    a.add_argument("--geo", action="store_true")
    a.add_argument("--work", default=os.path.join(tempfile.gettempdir(), "mione-build"))
    o = a.parse_args()
    os.makedirs(o.work, exist_ok=True)
    work, t0, names = o.work.replace(os.sep, "/"), time.time(), list(STEPS)
    env = {**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONDONTWRITEBYTECODE": "1"}
    for step in names[names.index(o.start):]:
        extra = ["--geo"] if step == "bake" and o.geo else []
        lines = [list(x) for x in STEPS[step]]
        running = {}
        while lines or running:
            for i, line in enumerate(lines):
                if i not in running and line:
                    kind, name, *more = line.pop(0)
                    log = open(os.path.join(o.work, name + "".join(more) + ".log"), "w+", encoding="utf-8")
                    running[i] = (name, log, subprocess.Popen(command(kind, name, work, *more, *extra), stdout=log, stderr=subprocess.STDOUT, env=env))
            for i, (name, log, p) in list(running.items()):
                if p.poll() is None:
                    continue
                log.seek(0)
                text = log.read()
                log.close()
                if p.returncode or "Traceback" in text:
                    sys.exit(f"{name} 失敗\n{text[-3000:]}")
                print(f"[{time.time() - t0:5.0f} 秒] {name}", flush=True)
                del running[i]
            if not running and not any(lines):
                break
            time.sleep(0.2)
    print("完成")


main()
