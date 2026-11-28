#!/bin/bash
# Plain bash test runner. Usage: run.sh [name-filter]
# Every test runs in its own subshell against a fake HOME under one temp root.
# Set KDESK_TEST_KEEP=1 to keep the temp root for inspection.
set -u

TESTS_DIR="$(cd "$(dirname "$0")" && pwd)"
export KDESK_SRC="$(cd "$TESTS_DIR/.." && pwd)"
export KDESK_TEST_ROOT
KDESK_TEST_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/kdesk-tests.XXXXXX")" || exit 1

cleanup() {
  if [ "${KDESK_TEST_KEEP:-0}" = 1 ]; then
    echo "kept: $KDESK_TEST_ROOT"
  else
    rm -rf "${KDESK_TEST_ROOT:?}"
  fi
}
trap cleanup EXIT

filter="${1:-}"
passed=0
failed=0
for file in "$TESTS_DIR"/test_*.sh; do
  names="$(/bin/bash -c '. "$1"; declare -F' _ "$file" | awk '$3 ~ /^test_/ {print $3}')"
  for name in $names; do
    case "$(basename "$file") $name" in
      *"$filter"*) ;;
      *) continue ;;
    esac
    log="$KDESK_TEST_ROOT/last.log"
    if (
      . "$TESTS_DIR/helpers.sh"
      . "$file"
      setup_sandbox
      "$name"
    ) >"$log" 2>&1 </dev/null; then
      passed=$((passed + 1))
      echo "ok   $name"
    else
      failed=$((failed + 1))
      echo "FAIL $name"
      sed 's/^/     /' "$log" | tail -n 25
    fi
  done
done

echo
echo "passed: $passed  failed: $failed"
[ "$failed" -eq 0 ] && [ "$passed" -gt 0 ]
