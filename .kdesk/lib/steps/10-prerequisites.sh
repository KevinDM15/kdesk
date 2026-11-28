step_title() { echo "Base prerequisites"; }
step_check() { platform_prereqs_check; }
step_plan() { platform_prereqs_plan; }
step_run() { platform_prereqs_install; }
