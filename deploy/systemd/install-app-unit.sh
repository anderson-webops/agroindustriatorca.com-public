#!/usr/bin/env bash
set -euo pipefail
PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH
umask 077

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
repo_root="$(cd -- "$script_dir/../.." && pwd -P)"
unit_dest="${UNIT_DEST:-/etc/systemd/system/torca-app.service}"
env_dest="${ENV_DEST:-/etc/agroindustriatorca.com/backend.env}"
helper_dest="${HELPER_DEST:-/usr/local/libexec/torca}"
lock_file="${LOCK_FILE:-/run/lock/torca-control-install.lock}"
systemctl_bin="${SYSTEMCTL_BIN:-systemctl}"
dry_run=false
force_env=false
expected_control_digest="${EXPECTED_CONTROL_SHA256:-}"

usage() {
  cat <<'USAGE'
Install reviewed Torca host controls without starting the service.

Usage: install-app-unit.sh [--dry-run] [--force-env]

  --dry-run    Verify inputs and print planned permanent mutations.
  --force-env  Replace the protected environment with the fail-closed example.

The mutating invocation requires EXPECTED_CONTROL_SHA256, copied from a
separately reviewed --dry-run. This binds root installation to those exact
source control bytes.
USAGE
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run) dry_run=true ;;
    --force-env) force_env=true ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
  shift
done

if [[ ${EUID:-$(id -u)} -ne 0 ]]; then
  echo "Run the host-control installer with root privileges." >&2
  exit 1
fi
if [[ ! -x /usr/bin/node || "$(/usr/bin/node --version)" != v26.13.1 ]]; then
  echo "The systemd runtime requires Node 26.13.1 at /usr/bin/node." >&2
  exit 1
fi

declare -a controls=(
  "deploy/systemd/promote-release.sh"
  "deploy/systemd/torca-app.service"
  "deploy/systemd/torca-backend.env.example"
  "deploy/runtime-artifact.json"
  "deploy/runtime-artifact-node24.json"
  "scripts/runtime-artifact.py"
)
declare -a installed_names=(
  "promote-release.sh"
  "torca-app.service"
  "torca-backend.env.example"
  "runtime-artifact.json"
  "runtime-artifact-node24.json"
  "runtime-artifact.py"
)
for relative in "${controls[@]}"; do
  source_path="$repo_root/$relative"
  if [[ ! -f "$source_path" || -L "$source_path" ]]; then
    echo "Missing or unsafe host-control source: $relative" >&2
    exit 1
  fi
done

control_digest_for() {
  local source_root="$1"
  local use_installed_names="$2"
  local index relative source_name
  {
    for index in "${!controls[@]}"; do
      relative="${controls[$index]}"
      source_name="$relative"
      if [[ "$use_installed_names" == true ]]; then
        source_name="${installed_names[$index]}"
      fi
      printf '%s  %s\n' \
        "$(sha256sum "$source_root/$source_name" | cut -d ' ' -f 1)" \
        "$relative"
    done
  } | sha256sum | cut -d ' ' -f 1
}

control_digest="$(control_digest_for "$repo_root" false)"
if [[ "$dry_run" == false ]]; then
  if [[ ! "$expected_control_digest" =~ ^[0-9a-f]{64}$ ]]; then
    echo "Set EXPECTED_CONTROL_SHA256 from a separately reviewed --dry-run." >&2
    exit 1
  fi
  if [[ "$expected_control_digest" != "$control_digest" ]]; then
    echo "Host-control source changed after review." >&2
    exit 1
  fi
fi
bundle_dest="$helper_dest/bundles/$control_digest"
current_dest="$helper_dest/current"

run() {
  if [[ "$dry_run" == true ]]; then
    printf ' %q' "$@"
    printf '\n'
    return 0
  fi
  "$@"
}

if [[ "$dry_run" == true ]]; then
  echo "Reviewed host controls: $control_digest"
  run install -o root -g root -d -m 0755 \
    "$helper_dest" "$helper_dest/bundles" "$bundle_dest" \
    "$(dirname -- "$unit_dest")" "$(dirname -- "$env_dest")"
  run ln -s "bundles/$control_digest" "$current_dest"
  run install -o root -g root -m 0644 \
    "$repo_root/deploy/systemd/torca-app.service" "$unit_dest"
  if [[ "$force_env" == true || ! -e "$env_dest" ]]; then
    run install -o root -g root -m 0600 \
      "$repo_root/deploy/systemd/torca-backend.env.example" "$env_dest"
  else
    echo "Keeping existing $env_dest. Use --force-env only when replacing it intentionally."
  fi
  run "$systemctl_bin" daemon-reload
  exit 0
fi

install -o root -g root -d -m 0755 \
  "$helper_dest" "$helper_dest/bundles" "$(dirname -- "$unit_dest")" \
  "$(dirname -- "$env_dest")" "$(dirname -- "$lock_file")"
exec 8>"$lock_file"
if ! flock -n 8; then
  echo "Another Torca host-control installation is active." >&2
  exit 1
fi

stage="$(mktemp -d "$helper_dest/bundles/.next-$control_digest-XXXXXXXX")"
cleanup() {
  if [[ -n "${stage:-}" && -d "$stage" ]]; then
    case "$stage" in
      "$helper_dest/bundles/".next-*) rm -rf -- "$stage" ;;
      *) echo "Refusing to remove unexpected installer path: $stage" >&2 ;;
    esac
  fi
}
trap cleanup EXIT

install -o root -g root -m 0755 \
  "$repo_root/deploy/systemd/promote-release.sh" "$stage/promote-release.sh"
install -o root -g root -m 0755 \
  "$repo_root/scripts/runtime-artifact.py" "$stage/runtime-artifact.py"
install -o root -g root -m 0644 \
  "$repo_root/deploy/runtime-artifact.json" "$stage/runtime-artifact.json"
install -o root -g root -m 0644 \
  "$repo_root/deploy/systemd/torca-app.service" "$stage/torca-app.service"
install -o root -g root -m 0644 \
  "$repo_root/deploy/systemd/torca-backend.env.example" \
  "$stage/torca-backend.env.example"

if [[ "$(control_digest_for "$stage" true)" != "$control_digest" ]]; then
  echo "Host-control source changed while it was being staged." >&2
  exit 1
fi

if [[ -e "$bundle_dest" ]]; then
  if ! diff -qr "$stage" "$bundle_dest" >/dev/null; then
    echo "Existing digest-named host-control bundle differs." >&2
    exit 1
  fi
else
  mv -T -- "$stage" "$bundle_dest"
  stage=""
fi

if [[ -e "$current_dest" && ! -L "$current_dest" ]]; then
  echo "Refusing to replace non-symlink host-control activation: $current_dest" >&2
  exit 1
fi
current_next="$helper_dest/.current.next.$$"
ln -s "bundles/$control_digest" "$current_next"
mv -Tf -- "$current_next" "$current_dest"

install -o root -g root -m 0644 "$bundle_dest/torca-app.service" "$unit_dest"
if [[ "$force_env" == true || ! -e "$env_dest" ]]; then
  install -o root -g root -m 0600 \
    "$bundle_dest/torca-backend.env.example" "$env_dest"
else
  if [[ -L "$env_dest" || "$(stat -c '%u' "$env_dest")" != 0 || $((8#$(stat -c '%a' "$env_dest") & 8#077)) -ne 0 ]]; then
    echo "Existing environment file is not root-owned mode 0600 or stricter." >&2
    exit 1
  fi
  echo "Keeping existing $env_dest. Use --force-env only when replacing it intentionally."
fi

"$systemctl_bin" daemon-reload
echo "Installed reviewed controls at $current_dest. Promote only a validated immutable artifact."
