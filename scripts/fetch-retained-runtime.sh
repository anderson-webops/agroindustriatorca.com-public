#!/usr/bin/env bash
set -euo pipefail
umask 077
case "${RETAINED_ASSET_URL:-}" in
  https://release-assets.githubusercontent.com/*) ;;
  *) echo "A fresh, asset-scoped rollback download is required." >&2; exit 1 ;;
esac
archive=$(mktemp "${RUNNER_TEMP:?}/torca-retained.XXXXXXXX")
curl --fail --silent --show-error --proto '=https' --output "$archive" "$RETAINED_ASSET_URL"
printf '%s  %s\n' '10a84f008bf54699158500a796212ba1857452830e978682eb282e2f3e7f147d' "$archive" | sha256sum --check --status
printf 'TORCA_VERIFIED_FIXTURE=%s\n' "$archive" >> "${GITHUB_ENV:?}"
