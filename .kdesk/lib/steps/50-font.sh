step_title() { echo "Caskaydia Mono Nerd Font"; }
step_check() { platform_font_installed; }
step_plan() { platform_font_plan; }
step_run() {
  ui_confirm "Install the font: $(platform_font_plan)?" || return 2
  platform_font_install
}
