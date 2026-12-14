#!/usr/bin/env bash
# 用 Blender（無介面模式）重新產生所有美術資源，並合成引擎音效。
#   用法：BLENDER=/path/to/blender ./racing/build_assets.sh
# 產出：unity/Assets/Art（貼圖、FBX）、unity/Assets/Resources/track.json、unity/Assets/Audio、docs 預覽圖
set -euo pipefail
cd "$(dirname "$0")"
BLENDER="${BLENDER:-blender}"
run() { echo "== $*"; "$BLENDER" -b --python-exit-code 1 -P "$@"; }

run blender/textures.py
run blender/build_car.py
run blender/build_track.py
python3 tools/gen_engine_audio.py

if [[ "${PREVIEW:-1}" == "1" ]]; then
  for w in car onboard track; do run blender/render_preview.py -- "$w"; done
fi
echo "完成。接著用 Unity 6.3 開啟 racing/unity，執行選單 Apex ▸ Build Everything。"
