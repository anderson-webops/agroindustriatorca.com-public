#!/usr/bin/env bash
# Build and accept an immutable Torca production artifact on Linux ARM64.
set -euo pipefail
umask 077

root=$(cd -- "$(dirname -- "$0")/.." && pwd -P)
cd -- "$root"
test "$(uname -s)" = Linux
test "$(uname -m)" = aarch64
test "$(node --version)" = v26.13.1
test "$(npm --version)" = 12.2.3
test -z "$(git status --porcelain)"
: "${TORCA_ARTIFACT_MONGODB_URI:?Pass a loopback torca_artifact_* MongoDB fixture URI}"

commit=$(git rev-parse HEAD)
version=$(node -p 'require("./package.json").version')
release="v$version"
prepared_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
build_only=false
if [[ "${1:-}" == --build-only ]]; then
  build_only=true
  shift
fi
output=$(realpath "${1:?Pass an empty output directory under .ai-work/runs}")
case "$output/" in
  "$root/.ai-work/runs/"*) ;;
  *) echo "Output must be repository-owned .ai-work scratch." >&2; exit 1 ;;
esac
test -z "$(find "$output" -mindepth 1 -maxdepth 1 -print -quit)"

export SOURCE_BRANCH
export SOURCE_BUILT_AT="$prepared_at"
export SOURCE_COMMIT="$commit"
export SOURCE_TAG="$release"
SOURCE_BRANCH=$(git rev-parse --abbrev-ref HEAD)

npm ci --include=optional --no-fund
npm run deps:native-check
npm run runtime:smoke
npm audit --audit-level=low
npm audit --omit=dev --audit-level=low
npm audit signatures
npm run lint
npm run typecheck
npm test
(
  umask 022
  node --test scripts/native-artifact-transport.test.mjs scripts/artifact-fixtures.test.mjs scripts/public-bundle-members.test.mjs
  python3 -B -m unittest scripts/test_runtime_artifact.py
)
npm run build
TORCA_SECURITY_SMOKE_MONGODB_URI="$TORCA_ARTIFACT_MONGODB_URI" \
  npm run smoke:security
npm run verify:artifacts

stage="$output/stage"
mkdir -p "$stage/front-end" "$stage/back-end" "$stage/node_modules"
install -m 0644 package.json package-lock.json "$stage/"
install -m 0644 front-end/package.json "$stage/front-end/"
install -m 0644 back-end/package.json "$stage/back-end/"
cp -R front-end/dist "$stage/front-end/"
cp -R back-end/dist "$stage/back-end/"
python3 -B scripts/copy-production-dependencies.py \
  "$root" "$stage/node_modules" > "$output/dependency-tree.json"

argon_binding="$stage/node_modules/argon2/prebuilds/linux-arm64/argon2.armv8.glibc.node"
test -f "$argon_binding"
find "$stage/node_modules/argon2/prebuilds" -type f \
  ! -path "$argon_binding" -delete
find "$stage/node_modules/argon2/prebuilds" -depth -type d -empty -delete

find "$stage" -type d -exec chmod 0755 {} +
find "$stage" -type f -exec chmod 0644 {} +
if find "$stage" -type l -print -quit | grep -q .; then
  echo "Runtime stage contains a symbolic link." >&2
  exit 1
fi
node scripts/write-runtime-identity.mjs \
  "$stage" "$commit" "$release" "$prepared_at"
npm audit --prefix "$stage" --omit=dev --audit-level=low

archive="$output/torca-$release-${commit:0:12}-linux-arm64.tar.gz"
python3 -B scripts/runtime-artifact.py pack \
  "$stage" --archive "$archive" --commit "$commit" > "$output/pack.json"
sha=$(sha256sum "$archive" | cut -d ' ' -f 1)
printf '%s  %s\n' "$sha" "$(basename "$archive")" > "$output/SHA256SUMS"
cp "$stage/runtime-manifest.json" "$output/runtime-manifest.json"

if [[ "$build_only" == true ]]; then
  echo "Built native candidate; exact unpacked acceptance remains pending: $archive"
  exit 0
fi

mkdir "$output/unpacked"
python3 -B scripts/runtime-artifact.py unpack "$output/unpacked" \
  --archive "$archive" --sha256 "$sha" --commit "$commit"
bash scripts/test-unpacked-artifact.sh "$output/unpacked"

cp -R --preserve=mode "$output/unpacked" "$output/copied"
python3 -B scripts/runtime-artifact.py verify "$output/copied" \
  --archive "$archive" --sha256 "$sha" --commit "$commit"
bash scripts/test-unpacked-artifact.sh "$output/copied"
rm -- "$output/copied/back-end/dist/services/security.js"
if python3 -B scripts/runtime-artifact.py verify "$output/copied" \
  --archive "$archive" --sha256 "$sha" --commit "$commit"; then
  echo "Missing runtime module was incorrectly accepted." >&2
  exit 1
fi
bash scripts/test-unpacked-artifact.sh "$output/copied" missing-module
bash scripts/test-promotion-recovery.sh

python3 -B - "$output" <<'PY'
import datetime
import hashlib
import json
from pathlib import Path
import sys

output = Path(sys.argv[1])
receipt = json.loads((output / "pack.json").read_text())
receipt["acceptedAt"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
receipt["bytes"] = (output / receipt["archive"]).stat().st_size
receipt["checks"] = [
    "clean locked Linux ARM64 build",
    "full and production dependency audits",
    "registry signatures",
    "explicit required paths and complete file hashes",
    "root-lock-backed backend production closure",
    "reviewed native binding inventory",
    "isolated unpacked runtime without source or development dependencies",
    "minimal health and readiness probes",
    "dependency failure",
    "static storefront",
    "graceful shutdown",
    "post-copier verification",
    "missing-module rejection",
    "synthetic promotion interruption, exact-mode preservation and recovery",
]
receipt["harnessSha256"] = {
    name: hashlib.sha256(Path(name).read_bytes()).hexdigest()
    for name in [
        "deploy/runtime-artifact.json",
        "deploy/runtime-artifact-node24.json",
        "scripts/runtime-artifact.py",
        "scripts/copy-production-dependencies.py",
        "scripts/package-runtime.sh",
        "scripts/test-unpacked-artifact.sh",
        "scripts/test-retained-node24.sh",
        "scripts/extract-retained-node24.py",
        "scripts/public-bundle-members.mjs",
        "scripts/artifact-acceptance.mjs",
        "scripts/artifact-fixtures.mjs",
        "scripts/test-promotion-recovery.py",
        "scripts/test-promotion-recovery.sh",
        "scripts/write-runtime-identity.mjs",
        "deploy/systemd/promote-release.sh",
        "deploy/systemd/install-app-unit.sh",
    ]
}
(output / "acceptance.json").write_text(
    json.dumps(receipt, indent=2, sort_keys=True) + "\n"
)
PY

echo "Exact unpacked Torca artifact accepted: $archive"
