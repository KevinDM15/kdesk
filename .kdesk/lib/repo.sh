# All git access: a bare repository at ~/.kdesk.git whose work tree is HOME.

KDESK_GIT_DIR="$HOME/.kdesk.git"

# settings.json goes through lib/accent-clean.sh: the accent the Spotify mod paints with each cover is not a change.
KDESK_LIB="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

repo_git() {
  git -C "$HOME" --git-dir="$KDESK_GIT_DIR" --work-tree="$HOME" \
    -c core.quotePath=false -c core.excludesFile=/dev/null \
    -c core.attributesFile="$KDESK_LIB/gitattributes" \
    -c filter.herdr-accent.clean="/bin/bash '$KDESK_LIB/accent-clean.sh'" "$@"
}

# settings.json goes through the accent filter, but git takes a new file size as a change without running it: a cover
# accent that adds or drops the colors block would show up. When the filtered content matches what is recorded,
# record the file again (the same content, its new size), so status sees no change.
repo_settle_filtered() {
  local f=".config/herdr-app/settings.json"
  [ -f "$HOME/$f" ] || return 0
  repo_git ls-files --error-unmatch -- "$f" >/dev/null 2>&1 || return 0
  repo_git diff --quiet -- "$f" 2>/dev/null && repo_git add -- "$f" 2>/dev/null
  return 0
}

repo_exists() { [ -f "$KDESK_GIT_DIR/HEAD" ]; }

repo_require() {
  repo_exists && return 0
  ui_error "there is no repository at $KDESK_GIT_DIR yet (run: kdesk init)"
  exit 1
}

repo_has_commits() { repo_git rev-parse -q --verify HEAD >/dev/null 2>&1; }

# The marker says HOME holds the repository's files, so saving cannot record a
# freshly cloned machine as "everything was deleted".
repo_is_restored() { [ -f "$KDESK_GIT_DIR/kdesk-restored" ]; }
repo_mark_restored() { : >"$KDESK_GIT_DIR/kdesk-restored"; }

repo_create() {
  git init -q --bare "$KDESK_GIT_DIR" || return 1
  git --git-dir="$KDESK_GIT_DIR" symbolic-ref HEAD refs/heads/main || return 1
  repo_mark_restored
}

# Local settings, ignore rules and the pre-commit guard. Safe to repeat.
repo_configure() {
  repo_git config status.showUntrackedFiles no &&
    repo_git config core.hooksPath "$KDESK_GIT_DIR/hooks" &&
    repo_git config core.autocrlf false &&
    repo_git config core.excludesFile /dev/null || return 1
  if repo_git config remote.origin.url >/dev/null; then
    repo_git config remote.origin.fetch '+refs/heads/*:refs/remotes/origin/*' || return 1
  fi
  mkdir -p "$KDESK_GIT_DIR/info" "$KDESK_GIT_DIR/hooks" || return 1
  manifest_git_exclude >"$KDESK_GIT_DIR/info/exclude" || return 1
  repo_install_hook pre-commit "" && repo_install_hook pre-push " push"
}

# repo_install_hook <git hook name> <guard argument>
repo_install_hook() {
  cat >"$KDESK_GIT_DIR/hooks/$1" <<HOOK || return 1
#!/bin/bash
# Installed by kdesk: blocks secrets and files outside the manifest.
guard="\$HOME/.kdesk/bin/kdesk"
if [ ! -f "\$guard" ]; then
  echo "kdesk: \$guard is missing, blocked" >&2
  exit 1
fi
exec /bin/bash "\$guard" guard$2
HOOK
  chmod +x "$KDESK_GIT_DIR/hooks/$1"
}

# Follows a relative link target without leaving HOME or crossing another link;
# succeeds when it lands on a path the manifest allows.
repo_target_tracked() {
  local dir="${1%/*}" rest="$2" part
  [ "$dir" = "$1" ] && dir=""
  while [ -n "$rest" ]; do
    part="${rest%%/*}"
    if [ "$part" = "$rest" ]; then rest=""; else rest="${rest#*/}"; fi
    case "$part" in
      "" | .) ;;
      ..)
        [ -n "$dir" ] || return 1
        case "$dir" in
          */*) dir="${dir%/*}" ;;
          *) dir="" ;;
        esac
        ;;
      *)
        dir="${dir:+$dir/}$part"
        [ -n "$rest" ] && [ -L "$HOME/$dir" ] && return 1
        ;;
    esac
  done
  manifest_allows "$dir"
}

# Reports a link kdesk cannot back up faithfully. The only links it stores are
# relative links to a tracked file. Links in excluded places do not matter.
repo_check_link() {
  local path="$1" target problem=""
  if [ -d "$HOME/$path" ]; then
    manifest_allows "$path/x" || return 0
    problem="is a link to a directory"
  else
    manifest_allows "$path" || return 0
    target="$(readlink "$HOME/$path")"
    case "$target" in
      /*) problem="is an absolute link" ;;
      *)
        if ! repo_target_tracked "$path" "$target"; then
          problem="is a link that leaves the tracked files"
        elif [ ! -f "$HOME/$path" ]; then
          problem="is a link to a missing file"
        fi
        ;;
    esac
  fi
  [ -z "$problem" ] && return 0
  ui_error "$HOME/$path $problem, which kdesk cannot back up"
  return 1
}

# Fails, naming each case, when something under a tracked path would be lost or
# recorded wrongly: an unsupported link or a folder that cannot be read.
repo_check_links() {
  local entry prefix rest part path bad=0
  tmp_init || return 1
  for entry in "${MANIFEST_TRACKED[@]}"; do
    prefix="$HOME"
    rest="$entry"
    while [ -n "$rest" ]; do
      part="${rest%%/*}"
      if [ "$part" = "$rest" ]; then rest=""; else rest="${rest#*/}"; fi
      prefix="$prefix/$part"
      if [ -d "$prefix" ] && { [ ! -r "$prefix" ] || [ ! -x "$prefix" ]; }; then
        ui_error "cannot read $prefix"
        return 1
      fi
      if [ -n "$rest" ] && [ -L "$prefix" ] && [ -d "$prefix" ]; then
        ui_error "$prefix is a link to a directory, which kdesk cannot back up"
        return 1
      fi
    done
    if [ -L "$HOME/$entry" ]; then
      repo_check_link "$entry" || bad=1
    elif [ -d "$HOME/$entry" ]; then
      if ! find "$HOME/$entry" -type l -print0 >"$KDESK_TMP/links" 2>"$KDESK_TMP/unreadable"; then
        ui_error "cannot read everything under $HOME/$entry:"
        cat "$KDESK_TMP/unreadable" >&2
        bad=1
      fi
      while IFS= read -r -d '' path; do
        repo_check_link "${path#"$HOME/"}" || bad=1
      done <"$KDESK_TMP/links"
    fi
  done
  return $bad
}

# True when a parent folder of the path is a link, so the path is not really
# part of HOME as git sees it.
repo_behind_link() {
  local dir="$1"
  while [ "${dir%/*}" != "$dir" ]; do
    dir="${dir%/*}"
    [ -L "$HOME/$dir" ] && return 0
  done
  return 1
}

# True when git can store the path: a file or link reached without links.
repo_on_disk() {
  { [ -L "$HOME/$1" ] || [ -f "$HOME/$1" ]; } && ! repo_behind_link "$1"
}

# NUL-separated files on disk that the manifest allows (tracked or new).
repo_present_files() {
  local path
  repo_git --literal-pathspecs ls-files -z --cached --others --exclude-standard -- \
    "${MANIFEST_TRACKED[@]}" |
    while IFS= read -r -d '' path; do
      case "$path" in
        */)
          manifest_allows "${path%/}" &&
            ui_warn "nested git repository, not backed up: ${path%/}"
          continue
          ;;
      esac
      manifest_allows "$path" || continue
      if repo_on_disk "$path"; then
        printf '%s\0' "$path"
      fi
    done
}

# Files this platform rewrites (platform_machine_files) keep their saved version in the index.
repo_keep_machine_files() {
  local path entry mode sha
  for path in $(platform_machine_files); do
    entry="$(repo_git ls-tree HEAD -- "$path" 2>/dev/null)"
    if [ -z "$entry" ]; then                   # never saved: this machine's copy is not saved either
      repo_git update-index --force-remove -- "$path" || return 1
      continue
    fi
    mode="${entry%% *}"
    sha="${entry#* * }"
    sha="${sha%%$'\t'*}"
    # --add: the staging step drops entries missing on disk, and this one must stay as saved.
    repo_git update-index --add --cacheinfo "$mode,$sha,$path" || return 1
  done
}

repo_reset_index() {
  if repo_has_commits; then
    repo_git reset -q
  else
    repo_git read-tree --empty
  fi
}

# Makes the index mirror exactly what the manifest allows in HOME. Anything
# staged by hand is discarded first.
repo_stage_manifest() {
  local path
  repo_reset_index || return 1
  tmp_init || return 1
  repo_git ls-files -z --cached >"$KDESK_TMP/tracked" || return 1
  while IFS= read -r -d '' path; do
    if ! manifest_allows "$path" || ! repo_on_disk "$path"; then
      printf '%s\0' "$path"
    fi
  done <"$KDESK_TMP/tracked" >"$KDESK_TMP/remove"
  repo_git update-index --force-remove -z --stdin <"$KDESK_TMP/remove" || return 1
  repo_present_files >"$KDESK_TMP/present" || return 1
  repo_git update-index --add --replace -z --stdin <"$KDESK_TMP/present" || return 1
  repo_keep_machine_files
}

repo_has_staged_changes() {
  if repo_has_commits; then
    ! repo_git diff --cached --quiet
  else
    [ -n "$(repo_git ls-files --cached)" ]
  fi
}

# The remote to push to, or nothing.
repo_remote() {
  local remotes
  remotes="$(repo_git remote)"
  if printf '%s\n' "$remotes" | grep -qx origin; then
    echo origin
  else
    printf '%s\n' "$remotes" | head -n 1
  fi
}

# Remote URL without any embedded user or token.
repo_remote_url() {
  repo_git remote get-url "$1" | sed -E 's#(://)[^/@]*@#\1#'
}

repo_is_pushed() {
  local branch
  branch="$(repo_git symbolic-ref --short HEAD)" || return 1
  [ "$(repo_git rev-parse HEAD)" = "$(repo_git rev-parse -q --verify "refs/remotes/$1/$branch")" ]
}

# The commits and files the remote does not have yet, as far as git knows.
repo_outgoing() {
  repo_git log --reverse --no-renames --name-status --format='commit %h %s' HEAD --not --remotes="$1"
}

# Set while pushes are refused because the repository is not this person's (a copy installed from someone else's
# setup): saves stay on this computer. A push that works removes it.
KDESK_LOCAL_ONLY="kdesk-local-only"
# Holds the URL that refused: pointing kdesk at another repository (your fork) ends it.
repo_local_only() { [ -f "$KDESK_GIT_DIR/$KDESK_LOCAL_ONLY" ] && [ "$(cat "$KDESK_GIT_DIR/$KDESK_LOCAL_ONLY")" = "$(repo_remote_url "$(repo_remote)")" ]; }

# The pre-push hook scans what is sent. Exit 3: GitHub refused this signed-in person (not a collaborator): it
# lasts, saves stay here (the mark). Exit 4: no usable sign-in (none, expired, ssh key not loaded): the owner gets
# that too, so nothing is marked and the push is offered again. 1: any other failure. Git never prompts.
repo_push() {
  local out status
  out="$(GIT_TERMINAL_PROMPT=0 repo_git push -u "$1" HEAD 2>&1)"
  status=$?
  [ -z "$out" ] || printf '%s\n' "$out" >&2
  if [ $status = 0 ]; then
    rm -f "$KDESK_GIT_DIR/$KDESK_LOCAL_ONLY"
    return 0
  fi
  case "$out" in
    *" denied to "* | *"error: 403"*)
      repo_remote_url "$1" >"$KDESK_GIT_DIR/$KDESK_LOCAL_ONLY"   # the repository that refused
      return 3
      ;;
    *"could not read Username"* | *"Authentication failed"* | *"Permission denied (publickey)"* | \
      *"terminal prompts disabled"* | *"Invalid username or"*)
      return 4
      ;;
  esac
  return 1
}

# The saves made on another machine: fetches the remote's main and moves this machine's main forward to it, only
# forward. Saves that exist only here are never thrown away (when both sides have their own, this one's are kept and
# it says so). No remote, or one that cannot be reached: nothing changes and the restore goes on with what is here.
repo_update_from_remote() {
  local remote here there n
  remote="$(repo_remote)"
  [ -n "$remote" ] || return 0
  if ! GIT_TERMINAL_PROMPT=0 repo_git fetch -q "$remote" "+refs/heads/main:refs/remotes/$remote/main" </dev/null 2>/dev/null; then
    ui_warn "could not reach $remote: restoring the saves already on this computer"
    return 0
  fi
  there="$(repo_git rev-parse -q --verify "refs/remotes/$remote/main")" || return 0
  here="$(repo_git rev-parse -q --verify HEAD)"
  [ "$here" = "$there" ] && return 0
  if [ -z "$here" ] || repo_git merge-base --is-ancestor "$here" "$there"; then
    n="$(repo_git rev-list --count ${here:+"$here.."}"$there")"
    repo_git update-ref refs/heads/main "$there" ${here:+"$here"} || return 1
    ui_info "Brought $n new save$([ "$n" = 1 ] || echo s) from $remote."
  elif ! repo_git merge-base --is-ancestor "$there" "$here"; then
    ui_warn "This computer has saves that are not on $remote, and $remote has others: kept this computer's. Save with --push here to bring them together."
  fi
}

# True when the remote's main has saves this machine does not have (read only: nothing is fetched).
repo_remote_has_new() {
  local remote there
  remote="$(repo_remote)"
  [ -n "$remote" ] || return 1
  there="$(GIT_TERMINAL_PROMPT=0 repo_git ls-remote "$remote" refs/heads/main </dev/null 2>/dev/null | cut -f1)"
  [ -n "$there" ] || return 1
  [ "$there" != "$(repo_git rev-parse -q --verify HEAD)" ] || return 1
  ! repo_git merge-base --is-ancestor "$there" HEAD 2>/dev/null
}
