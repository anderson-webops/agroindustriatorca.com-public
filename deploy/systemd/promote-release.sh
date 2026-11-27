#!/usr/bin/env bash
set -euo pipefail

PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export PATH
unset NODE_OPTIONS NODE_PATH PYTHONHOME PYTHONPATH
umask 077

release_root="${RELEASE_ROOT:-/srv/agroindustriatorca.com/releases}"
current_link="${CURRENT_LINK:-/srv/agroindustriatorca.com/current}"
service_name="${SERVICE_NAME:-torca-app.service}"
health_url="${HEALTH_URL:-http://127.0.0.1:3005/healthz}"
readiness_url="${READINESS_URL:-http://127.0.0.1:3005/readyz}"
identity_url="${IDENTITY_URL:-http://127.0.0.1:3005/deployment.json}"
node="${NODE_BIN:-/usr/bin/node}"

if [[ $# -ne 3 ]]; then
  cat >&2 <<'USAGE'
Usage: promote-release.sh <protected-archive> <sha256> <commit>

When a current release exists, also pass independently retained evidence:
  ROLLBACK_ARCHIVE=/protected/previous.tar.gz
  ROLLBACK_SHA256=<64 lowercase hex characters>
  ROLLBACK_COMMIT=<40 lowercase hex characters>
USAGE
  exit 2
fi
if [[ ${EUID:-$(id -u)} -ne 0 ]]; then
  echo "Run promotion with root privileges." >&2
  exit 1
fi

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
promoter="$script_dir/promote-release.sh"
artifact_verifier="$script_dir/runtime-artifact.py"
artifact_contract="$script_dir/runtime-artifact.json"
retained_contract="$script_dir/runtime-artifact-node24.json"
archive="$1"
archive_sha="$2"
commit="$3"

if [[ ! "$archive_sha" =~ ^[0-9a-f]{64}$ || ! "$commit" =~ ^[0-9a-f]{40}$ ]]; then
  echo "Pass the independently reviewed archive digest and exact source commit." >&2
  exit 1
fi
if [[ ! -x "$node" || "$("$node" --version)" != v26.13.1 ]]; then
  echo "NODE_BIN must select the approved Node 26.13.1 runtime." >&2
  exit 1
fi

assert_protected_path() {
  /usr/bin/python3 -I - "$1" "$2" <<'PY'
from pathlib import Path
import stat
import sys

path = Path(sys.argv[1])
kind = sys.argv[2]
metadata = path.lstat()
if path.is_symlink() or metadata.st_uid != 0 or stat.S_IMODE(metadata.st_mode) & 0o022:
    raise SystemExit(f"Unprotected {kind}: {path}")
if kind == "directory" and not path.is_dir():
    raise SystemExit(f"Expected protected directory: {path}")
if kind == "file" and (not path.is_file() or metadata.st_nlink != 1):
    raise SystemExit(f"Expected one protected regular file: {path}")
for parent in path.parents:
    metadata = parent.lstat()
    if (
        parent.is_symlink()
        or metadata.st_uid != 0
        or stat.S_IMODE(metadata.st_mode) & 0o022
    ):
        raise SystemExit(f"Unprotected parent directory: {parent}")
PY
}

for control in "$promoter" "$artifact_verifier" "$artifact_contract" "$retained_contract"; do
  assert_protected_path "$control" file
done
archive="$(realpath -e -- "$archive")"
assert_protected_path "$archive" file

install -o root -g root -d -m 0755 "$release_root" "$(dirname -- "$current_link")"
release_root_real="$(cd -- "$release_root" && pwd -P)"
assert_protected_path "$release_root_real" directory
assert_protected_path "$(dirname -- "$current_link")" directory

if [[ -e "$current_link" && ! -L "$current_link" ]]; then
  echo "Refusing to replace non-symlink deployment path: $current_link" >&2
  exit 1
fi
if ! nginx -t; then
  echo "Nginx configuration must pass before promotion." >&2
  exit 1
fi

recovery_root="$(dirname -- "$current_link")/.deployment-recovery"
install -o root -g root -d -m 0700 "$recovery_root"
assert_protected_path "$recovery_root" directory
exec 9>"$recovery_root/promotion.lock"
if ! flock -n 9; then
  echo "Another Torca promotion is active." >&2
  exit 1
fi

previous_target=""
rollback_archive="${ROLLBACK_ARCHIVE:-}"
rollback_sha="${ROLLBACK_SHA256:-}"
rollback_commit="${ROLLBACK_COMMIT:-}"
export TORCA_RUNTIME_CONTRACT="$artifact_contract"

if [[ -L "$current_link" ]]; then
  previous_target="$(readlink -f -- "$current_link" 2>/dev/null || true)"
  if [[ -z "$previous_target" ]]; then
    echo "Existing deployment symlink does not resolve." >&2
    exit 1
  fi
  case "$previous_target/" in
    "$release_root_real/"*) ;;
    *) echo "Existing deployment target is outside $release_root_real." >&2; exit 1 ;;
  esac
  if [[ -z "$rollback_archive" || ! "$rollback_sha" =~ ^[0-9a-f]{64}$ || ! "$rollback_commit" =~ ^[0-9a-f]{40}$ ]]; then
    echo "A current release requires ROLLBACK_ARCHIVE, ROLLBACK_SHA256, and ROLLBACK_COMMIT." >&2
    exit 1
  fi
  rollback_archive="$(realpath -e -- "$rollback_archive")"
  assert_protected_path "$rollback_archive" file
  /usr/bin/python3 -I "$artifact_verifier" verify "$previous_target" \
    --archive "$rollback_archive" --sha256 "$rollback_sha" \
    --commit "$rollback_commit" --allow-retained-node24
elif systemctl is-active --quiet "$service_name"; then
  echo "An active service without a verified current release needs operator review." >&2
  exit 1
fi

candidate_stage="$(mktemp -d "$release_root_real/.candidate-${commit:0:12}-XXXXXXXX")"
candidate=""
next_link="${current_link}.next.$$"
response_probe="$(mktemp)"
response_identity="$(mktemp)"
headers="$(mktemp)"
recovery_record="$(mktemp "$recovery_root/promotion-XXXXXXXX")"
promotion_started_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
mutation_started=false
finished=false
rollback_failed=false

write_recovery_record() {
  local state="$1"
  /usr/bin/python3 -I - \
    "$recovery_record" "$state" "$promotion_started_at" \
    "$candidate" "$archive" "$archive_sha" "$commit" \
    "$previous_target" "$rollback_archive" "$rollback_sha" "$rollback_commit" <<'PY'
import datetime
import json
from pathlib import Path
import sys

(record, state, started_at, candidate_target, candidate_archive,
 candidate_sha, candidate_commit, rollback_target, rollback_archive,
 rollback_sha, rollback_commit) = sys.argv[1:]
payload = {
    "candidate": {
        "archive": candidate_archive,
        "archiveSha256": candidate_sha,
        "commit": candidate_commit,
        "target": candidate_target,
    },
    "format": 1,
    "rollback": {
        "archive": rollback_archive,
        "archiveSha256": rollback_sha,
        "commit": rollback_commit,
        "target": rollback_target,
    },
    "startedAt": started_at,
    "state": state,
    "updatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
}
target = Path(record)
target.write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n")
target.chmod(0o600)
PY
}

activate_target() {
  local target="$1"
  if [[ -L "$next_link" ]]; then unlink -- "$next_link"; fi
  ln -s -- "$target" "$next_link"
  mv -Tf -- "$next_link" "$current_link"
}

probe_is_minimal() {
  "$node" -e '
const fs = require("node:fs")
const body = JSON.parse(fs.readFileSync(process.argv[1], "utf8"))
if (JSON.stringify(body) !== JSON.stringify({ ok: true })) process.exit(1)
' "$1"
}

identity_matches() {
  "$node" -e '
const fs = require("node:fs")
const expected = JSON.parse(fs.readFileSync(process.argv[1], "utf8"))
const actual = JSON.parse(fs.readFileSync(process.argv[2], "utf8"))
if (expected.release !== actual.tag || expected.commitSha !== actual.commit)
  process.exit(1)
' "$1" "$2"
}

head_is_safe() {
  local url="$1"
  : > "$headers"
  curl --noproxy '*' --fail --silent --show-error --max-time 5 --head \
    --dump-header "$headers" --output /dev/null "$url" \
    && grep -Eiq '^cache-control:[[:space:]]*no-store' "$headers" \
    && ! grep -Eiq '^(set-cookie|location|www-authenticate):' "$headers"
}

wait_for_target() {
  local target="$1"
  local marker="$target/.torca-release-prepared.json"
  local attempt
  for attempt in {1..40}; do
    if curl --noproxy '*' --fail --silent --show-error --max-time 5 \
      "$health_url" --output "$response_probe" \
      && probe_is_minimal "$response_probe" \
      && curl --noproxy '*' --fail --silent --show-error --max-time 5 \
        "$readiness_url" --output "$response_probe" \
      && probe_is_minimal "$response_probe" \
      && head_is_safe "$health_url" \
      && head_is_safe "$readiness_url" \
      && curl --noproxy '*' --fail --silent --show-error --max-time 5 \
        "$identity_url" --output "$response_identity" \
      && identity_matches "$marker" "$response_identity"; then
      return 0
    fi
    sleep 1
  done
  return 1
}

verify_rollback() {
  /usr/bin/python3 -I "$artifact_verifier" verify "$previous_target" \
    --archive "$rollback_archive" --sha256 "$rollback_sha" \
    --commit "$rollback_commit" --allow-retained-node24
}

rollback() {
  local failed=0
  if [[ -n "$previous_target" ]]; then
    verify_rollback || failed=1
    if [[ "$failed" -eq 0 ]]; then
      activate_target "$previous_target" || failed=1
      systemctl restart "$service_name" || failed=1
      wait_for_target "$previous_target" || failed=1
    fi
  else
    if [[ -L "$current_link" ]]; then unlink -- "$current_link" || failed=1; fi
    systemctl stop "$service_name" || failed=1
  fi
  return "$failed"
}

cleanup() {
  if [[ -L "$next_link" ]]; then unlink -- "$next_link"; fi
  rm -f -- "$response_probe" "$response_identity" "$headers"
  if [[ -n "$candidate_stage" && -d "$candidate_stage" ]]; then
    case "$candidate_stage" in
      "$release_root_real"/.candidate-*) rm -rf -- "$candidate_stage" ;;
      *) echo "Refusing to remove unexpected candidate path: $candidate_stage" >&2 ;;
    esac
  fi
}

on_exit() {
  local status=$?
  trap - EXIT
  trap '' HUP INT TERM
  if [[ "$mutation_started" == true && "$finished" != true ]]; then
    if ! rollback; then
      rollback_failed=true
      write_recovery_record "rollback_failed" \
        || echo "CRITICAL: failed to update the protected recovery record." >&2
      echo "CRITICAL: rollback needs operator recovery; protected record retained at $recovery_record" >&2
    fi
    if [[ "$status" == 0 ]]; then status=1; fi
  fi
  cleanup
  if [[ "$rollback_failed" != true ]]; then rm -f -- "$recovery_record"; fi
  exit "$status"
}
trap on_exit EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

/usr/bin/python3 -I "$artifact_verifier" unpack "$candidate_stage" \
  --archive "$archive" --sha256 "$archive_sha" --commit "$commit"
release="$("$node" -p 'JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")).release' "$candidate_stage/.torca-release-prepared.json")"
if [[ ! "$release" =~ ^v[0-9]+\.[0-9]+\.[0-9]+([-+][0-9A-Za-z.-]+)?$ ]]; then
  echo "Candidate has an invalid release identity." >&2
  exit 1
fi
candidate="$release_root_real/${release#v}-${commit:0:12}"
if [[ -e "$candidate" || -L "$candidate" ]]; then
  echo "Refusing to overwrite existing immutable release: $candidate" >&2
  exit 1
fi
chown -R root:root "$candidate_stage"
/usr/bin/python3 -I "$artifact_verifier" verify "$candidate_stage" \
  --archive "$archive" --sha256 "$archive_sha" --commit "$commit"
mv -T -- "$candidate_stage" "$candidate"
candidate_stage=""
assert_protected_path "$candidate" directory
/usr/bin/python3 -I "$artifact_verifier" verify "$candidate" \
  --archive "$archive" --sha256 "$archive_sha" --commit "$commit"

if [[ "$candidate" == "$previous_target" ]]; then
  echo "Candidate and rollback target must be distinct." >&2
  exit 1
fi
write_recovery_record "promotion_started"
mutation_started=true
activate_target "$candidate"
if systemctl restart "$service_name" && wait_for_target "$candidate"; then
  finished=true
  rm -f -- "$recovery_record"
  echo "Promoted $candidate and verified exact identity, health, and readiness."
  exit 0
fi

echo "Candidate acceptance failed; restoring the independently verified previous release." >&2
exit 1
