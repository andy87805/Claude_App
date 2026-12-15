#!/usr/bin/env bash
# 下載固定版本的 three.js，只複製遊戲用到的檔案到 vendor/three/。
# 用法：bash tools/vendor.sh（在 volley/ 底下執行）
set -euo pipefail
VERSION=0.186.1
HERE="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
(cd "$TMP" && npm pack "three@$VERSION" -q >/dev/null && tar xzf "three-$VERSION.tgz")
P="$TMP/package"
OUT="$HERE/vendor/three"
rm -rf "$OUT" && mkdir -p "$OUT/addons/tsl/display"
cp "$P/build/three.webgpu.js" "$P/build/three.tsl.js" "$P/build/three.core.js" "$P/LICENSE" "$OUT/"
cp "$P/examples/jsm/tsl/display/BloomNode.js" "$OUT/addons/tsl/display/"
echo "three@$VERSION → $OUT"
