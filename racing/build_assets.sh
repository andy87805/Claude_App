#!/usr/bin/env bash
# 用 Blender（無介面模式）重新產生所有美術資源，並合成引擎音效。
#   用法：BLENDER=/path/to/blender ./racing/build_assets.sh
# 產出：unity/Assets/Art（貼圖、FBX）、unity/Assets/Resources/track.json、unity/Assets/Audio、web/assets（網頁版）、docs 預覽圖
set -euo pipefail
cd "$(dirname "$0")"
BLENDER="${BLENDER:-blender}"
run() { echo "== $*"; "$BLENDER" -b --python-exit-code 1 -P "$@"; }

run blender/textures.py
run blender/build_car.py
run blender/build_track.py
run blender/build_track.py -- spielberg   # 第二條賽道（只給網頁版）
python3 tools/gen_engine_audio.py

# 網頁版（Three.js）用的資源：GLB 模型、壓縮貼圖、賽道資料、音效
run blender/export_web.py
python3 tools/web_textures.py
cp unity/Assets/Resources/track.json web/assets/track.json
mkdir -p web/assets/audio && cp unity/Assets/Audio/*.wav web/assets/audio/

if [[ "${PREVIEW:-1}" == "1" ]]; then
  for w in car onboard track; do run blender/render_preview.py -- "$w"; done
fi
echo "完成。網頁版：在 racing/web 開本機伺服器即可遊玩；Unity 版：用 Unity 6.3 開啟 racing/unity，執行選單 Apex ▸ Build Everything。"
