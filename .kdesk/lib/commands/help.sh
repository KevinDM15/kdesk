cmd_help() {
  cat <<'TEXT'
kdesk: back up and reinstall your Herdr and Neovim setup.

  kdesk init                create ~/.kdesk.git (safe to repeat)
  kdesk status              what changed in the tracked files
  kdesk diff                the changes themselves, new files included
  kdesk files               every file that would be in the repository
  kdesk check               what Save would refuse (secrets), found now; saves nothing
  kdesk save [message] [--yes] [--no-push] [--push]
                            copy notes locally, check for secrets, commit, push
                              --yes      no questions; never pushes without --push
                              --no-push  commit only
                              --push     push without asking
  kdesk restore             bring new saves from the remote, then put the files into HOME (backs up first)
  kdesk update [--check] [--yes]
                            apply only what was saved on another computer (backs up what it replaces)
                              --check    list it, change nothing
                              --yes      no questions
  kdesk install [--dry-run] install everything step by step
                              --dry-run  show what each step would do
  kdesk help                this text
TEXT
}
