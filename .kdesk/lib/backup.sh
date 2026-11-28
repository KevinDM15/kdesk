# Copies of user files taken before kdesk overwrites them. Nothing is deleted
# without a copy under ~/.kdesk-backup/<timestamp>/.

KDESK_BACKUP_DIR=""

backup_init() {
  local base candidate n=1
  [ -n "$KDESK_BACKUP_DIR" ] && return 0
  base="$HOME/.kdesk-backup/$(date +%Y%m%d-%H%M%S)"
  candidate="$base"
  while [ -e "$candidate" ]; do
    n=$((n + 1))
    candidate="$base-$n"
  done
  (umask 077 && mkdir -p "$candidate") || return 1
  KDESK_BACKUP_DIR="$candidate"
}

# backup_target <path relative to HOME>: prepares its place in the backup.
backup_target() {
  backup_init || return 1
  mkdir -p "$(dirname "$KDESK_BACKUP_DIR/$1")"
}

# Keeps the original in place (a link is copied as a link).
backup_copy() {
  backup_target "$1" && cp -pPR "$HOME/$1" "$KDESK_BACKUP_DIR/$1"
}

# Moves something that is in the way of a restored file.
backup_move() {
  backup_target "$1" && mv "$HOME/$1" "$KDESK_BACKUP_DIR/$1"
}
