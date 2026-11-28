# One private temporary directory per run, removed on exit.

KDESK_TMP=""

# tmp_init: creates KDESK_TMP. Call it directly, never inside $( ).
tmp_init() {
  [ -n "$KDESK_TMP" ] && return 0
  KDESK_TMP="$(mktemp -d "${TMPDIR:-/tmp}/kdesk.XXXXXX")" || return 1
  trap 'rm -rf "${KDESK_TMP:?}"' EXIT
}
