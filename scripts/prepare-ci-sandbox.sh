#!/usr/bin/env bash
set -euo pipefail

test "${GITHUB_ACTIONS:-}" = true
test "$(uname -s)" = Linux
test "$(id -u)" -ne 0
test "$(realpath "$(command -v bwrap)")" = /usr/bin/bwrap
root=$(cd -- "$(dirname -- "$0")/.." && pwd -P)

if [[ -d /sys/kernel/security/apparmor ]]; then
  sudo install -o root -g root -m 0644 "$root/scripts/ci-bwrap.apparmor" /etc/apparmor.d/torca-ci-bwrap
  sudo apparmor_parser --replace /etc/apparmor.d/torca-ci-bwrap
fi

timeout -k 5 15 bwrap --unshare-all --die-with-parent --new-session --uid 0 --gid 0 \
  --ro-bind /usr /usr --symlink usr/bin /bin --symlink usr/lib /lib --symlink usr/lib64 /lib64 \
  --proc /proc --dev /dev --tmpfs /tmp \
  /usr/bin/python3 -c '
import errno
import os
from pathlib import Path

assert os.getuid() == 0
mapping = Path("/proc/self/uid_map").read_text().split()
assert len(mapping) == 3 and mapping[0] == "0" and int(mapping[1]) > 0 and mapping[2] == "1"
status = dict(line.split(":", 1) for line in Path("/proc/self/status").read_text().splitlines())
assert status["NoNewPrivs"].strip() == "1"
try:
    Path("/usr/torca-ci-write-probe").touch()
except OSError as error:
    assert error.errno == errno.EROFS
else:
    raise AssertionError("The system mount was writable")
print("Unprivileged CI namespace, read-only mounts and no-new-privileges checks passed.")
'
