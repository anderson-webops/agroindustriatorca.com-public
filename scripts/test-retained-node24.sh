#!/usr/bin/env bash
set -euo pipefail
umask 077

root=$(cd -- "$(dirname -- "$0")/.." && pwd -P)
cd -- "$root"
test "$(uname -s)" = Linux
test "$(uname -m)" = aarch64
test "$(node --version)" = v26.13.1
output=$(realpath "${1:?Pass an empty repository-owned output directory}")
case "$output/" in
  "$root/.ai-work/runs/"*) ;;
  *) echo "Retained acceptance output must be repository-owned scratch." >&2; exit 1 ;;
esac
test -z "$(find "$output" -mindepth 1 -maxdepth 1 -print -quit)"
name=agroindustriatorca.com-v1.4.0-linux-arm64-runtime.tar.gz
if [[ -n ${GITHUB_ACTIONS:-} ]]; then
  case "${RETAINED_ASSET_URL:-}" in
    https://release-assets.githubusercontent.com/*) ;;
    *) echo "A fresh, asset-scoped rollback download is required." >&2; exit 1 ;;
  esac
  curl --fail --silent --show-error --proto '=https' --output "$output/$name" "$RETAINED_ASSET_URL"
  unset RETAINED_ASSET_URL
else
  gh release download v1.4.0 -R anderson-webops/agroindustriatorca.com --dir "$output" --pattern "$name"
fi
mkdir "$output/payload"
python3 -B scripts/extract-retained-node24.py "$output/$name" "$output/payload"
TORCA_RETAINED_NODE24_ARCHIVE="$output/$name" \
  bash scripts/test-unpacked-artifact.sh "$output/payload" retained-node24
