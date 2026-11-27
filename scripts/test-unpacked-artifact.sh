#!/usr/bin/env bash
set -euo pipefail

artifact=$(realpath "${1:?Pass the exact unpacked artifact directory}")
case_name=${2:-complete}
[[ "$case_name" == complete || "$case_name" == missing-module || "$case_name" == retained-node24 ]]
script_dir=$(cd -- "$(dirname -- "$0")" && pwd -P)
node=$(realpath "$(command -v node)")

test "$(id -u)" -ne 0
test "$(uname -s)" = Linux
test "$(uname -m)" = aarch64
test "$("$node" --version)" = v26.13.1
command -v bwrap >/dev/null
command -v timeout >/dev/null

verification=(verify "$artifact")
if [[ "$case_name" == retained-node24 ]]; then
  : "${TORCA_RETAINED_NODE24_ARCHIVE:?Pass the exact retained v1.4.0 native archive}"
  verification+=(
    --allow-retained-node24 --archive-prefix runtime
    --archive "$TORCA_RETAINED_NODE24_ARCHIVE"
    --sha256 10a84f008bf54699158500a796212ba1857452830e978682eb282e2f3e7f147d
    --commit b2032d8bc1023090e65f4552e02c064b5ad80c7c
  )
  case_name=complete
fi

if [[ "$case_name" == complete ]]; then
  : "${TORCA_ARTIFACT_MONGODB_URI:?Pass a loopback torca_artifact_* MongoDB fixture URI}"
  python3 -B "$script_dir/runtime-artifact.py" "${verification[@]}"
fi

mounts=(
  --ro-bind /usr /usr
  --proc /proc
  --dev /dev
  --tmpfs /tmp
)
for directory in /lib /lib64; do
  if [[ -e "$directory" ]]; then
    mounts+=(--ro-bind "$directory" "$directory")
  fi
done

timeout -k 5 90 bwrap \
  --unshare-user --unshare-pid --unshare-uts --unshare-ipc --unshare-cgroup \
  --die-with-parent --new-session \
  "${mounts[@]}" \
  --ro-bind "$node" /runtime/node \
  --ro-bind "$artifact" /app \
  --ro-bind "$script_dir/artifact-acceptance.mjs" /harness/artifact-acceptance.mjs \
  --ro-bind "$script_dir/artifact-fixtures.mjs" /harness/artifact-fixtures.mjs \
  --clearenv \
  --setenv HOME /tmp \
  --setenv PATH /runtime:/usr/bin:/bin \
  --setenv TORCA_ARTIFACT_MONGODB_URI "${TORCA_ARTIFACT_MONGODB_URI:-}" \
  --chdir /app \
  /runtime/node /harness/artifact-acceptance.mjs /app "$case_name"

if [[ "$case_name" == complete ]]; then
  python3 -B "$script_dir/runtime-artifact.py" "${verification[@]}"
fi
