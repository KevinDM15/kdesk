# Platform adapter: Linux inside WSL. Herdr does not document WSL, so it is
# experimental; everything not listed here behaves like Linux.

. "$KDESK_ROOT/lib/platform/linux.sh"

platform_label() { echo "Linux inside WSL (experimental)"; }

platform_docker_plan() { echo "ask you to enable Docker Desktop's WSL integration on Windows"; }

platform_docker_install() {
  ui_info "On WSL, install Docker Desktop on Windows and enable its WSL integration."
  return 2
}
