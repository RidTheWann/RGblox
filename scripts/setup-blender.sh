#!/usr/bin/env bash
# Installs the Blender that RGblox's mesh workflow is tested with (the mesh-pipeline skill, scripts/blender-review.mjs
# and the Blender end-to-end test): the official Linux x86_64 build from download.blender.org, checked against the
# sha256 that Blender publishes (blender-<version>.sha256 beside the archive), unpacked under <prefix> and linked as
# <bin>/blender. Headless only: no desktop or GUI packages. RGblox's MCP server never needs Blender.
#
#   bash scripts/setup-blender.sh [prefix=/opt] [bin=/usr/local/bin]
#
# Idempotent: a working install of this version is only re-linked, with no download. Reads no environment variables,
# so it can run as a cloud environment's setup script before the session's variables exist. One host is reached:
# download.blender.org (about 400 MB). Exits non-zero, leaving no partial install, on any failure.
set -euo pipefail

VERSION=5.3.1
SHA256=32949925325bb85ee4273ea4c05841aa7abad81c5549c1543409f6824bc182fe
URL="https://download.blender.org/release/Blender${VERSION%.*}/blender-${VERSION}-linux-x64.tar.xz"

PREFIX="${1:-/opt}"
BIN="${2:-/usr/local/bin}"
DIR="$PREFIX/blender-${VERSION}-linux-x64"

works() { "$1" --version 2>/dev/null | head -n 1 | grep -qx "Blender ${VERSION}"; }

if [ "$(uname -s)-$(uname -m)" != "Linux-x86_64" ]; then
  echo "setup-blender: only Linux x86_64 is supported here (this is $(uname -s)-$(uname -m))" >&2
  exit 1
fi

if works "$DIR/blender"; then
  echo "setup-blender: Blender ${VERSION} already in $DIR"
else
  tmp="$(mktemp -d "${TMPDIR:-/tmp}/setup-blender.XXXXXX")"
  trap 'rm -rf "$tmp"' EXIT
  echo "setup-blender: downloading $URL"
  curl --fail --silent --show-error --location --retry 3 --max-time 900 -o "$tmp/blender.tar.xz" "$URL"
  if ! echo "${SHA256}  $tmp/blender.tar.xz" | sha256sum --check --status; then
    echo "setup-blender: sha256 mismatch for $URL (expected $SHA256); nothing installed" >&2
    exit 1
  fi
  mkdir -p "$tmp/x" "$PREFIX"
  tar -xJf "$tmp/blender.tar.xz" -C "$tmp/x"
  if ! works "$tmp/x/blender-${VERSION}-linux-x64/blender"; then
    echo "setup-blender: the unpacked Blender does not start; missing system libraries:" >&2
    ldd "$tmp/x/blender-${VERSION}-linux-x64/blender" | grep "not found" >&2 || true
    exit 1
  fi
  rm -rf "$DIR"
  mv "$tmp/x/blender-${VERSION}-linux-x64" "$DIR"
fi

mkdir -p "$BIN"
ln -sfn "$DIR/blender" "$BIN/blender"
# The headless pieces RGblox uses: bpy, Cycles on the CPU, the glTF and OBJ importers.
"$BIN/blender" --background --factory-startup --python-exit-code 1 --python-expr \
  "import bpy, sys; bpy.context.scene.render.engine = 'CYCLES'; ok = hasattr(bpy.ops.import_scene, 'gltf') and hasattr(bpy.ops.wm, 'obj_import'); print('setup-blender: bpy', bpy.app.version_string, 'cycles + gltf + obj' if ok else 'IMPORTERS MISSING'); sys.exit(0 if ok else 1)" \
  2>&1 | grep "^setup-blender:" || { echo "setup-blender: $BIN/blender failed its bpy check" >&2; exit 1; }
echo "setup-blender: $BIN/blender -> $DIR/blender"
