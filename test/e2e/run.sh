#!/bin/bash
# Usage: test/e2e/run.sh name.js   (needs xvfb on Linux). Pictures go to $OUT.
here="$(cd "$(dirname "$0")" && pwd)"; base="$(cd "$here/../.." && pwd)"
export APP_ROOT="${APP_ROOT:-$base}"; export OUT="${OUT:-${TMPDIR:-/tmp}/kindprep-e2e}"; export XDG_CONFIG_HOME="$(mktemp -d)"
timeout "${TO:-170}" xvfb-run -a -s "-screen 0 2000x1300x24" "$base/node_modules/electron/dist/electron" "$here/$1" --no-sandbox --use-fake-device-for-media-stream --use-fake-ui-for-media-stream 2>&1 | grep -E "^(PASS|FAIL|SUMMARY|CONSOLE|MAIN|INFO|    at )"
