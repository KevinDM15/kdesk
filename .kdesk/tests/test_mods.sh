# The per-platform decisions of the Herdr mods (JavaScript), run with node when it is installed.
test_mods_platform_decisions() {
  command -v node >/dev/null 2>&1 || return 0
  node --test "$KDESK_SRC"/mod-tests/*.test.mjs || fail "mod tests"
}
