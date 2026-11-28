# kdesk

<p align="center"><img src="header.gif" width="100%" alt="The kdesk installer runs its eight steps in a terminal, then Herdr opens with nvim showing changed lines, the Files panel and the GitHub account switcher."></p>

[![ci](https://github.com/KevinDM15/kdesk/actions/workflows/ci.yml/badge.svg)](https://github.com/KevinDM15/kdesk/actions/workflows/ci.yml)

Back up your [Herdr](https://herdr.dev) app and Neovim setup in git, and rebuild it
on a new machine with a step-by-step installer. This repository ships one working
setup (mods, layouts, Neovim config) that you can use as it is or change.

The repository's work tree is `$HOME`: nothing is moved, copied or linked. The git
data lives in `~/.kdesk.git`, the tooling in `~/.kdesk`. `kdesk save` commits only
the paths listed in [`.kdesk/manifest/tracked`](../.kdesk/manifest/tracked), and git
hooks check manual commits and pushes. The hooks are a safety net, not a lock:
`--no-verify` skips them.

Your panel notes never go into the repository: `kdesk save` keeps a copy on your
computer only (see [Notes](#notes)). Your configuration does, so read `kdesk files`
before you publish, and keep your repository private if it holds anything you would
not show.

## Make it yours

1. Fork this repository on GitHub (or create an empty one: public or private).
2. On your machine, install with your fork's URL (below), or, to back up the setup
   you already have, follow [First time](#first-time).
3. Every later `kdesk save` goes to your repository, with your own git and GitHub
   sign-in. Nothing in kdesk names an account.

## Using this setup without a fork

Installed straight from this repository, kdesk works the same: change anything on your
machine and save it. Only the repository's owner can push to it, so when GitHub refuses
your push, `kdesk save` keeps your saves on your computer and says so; nothing fails, and
Herdr's top bar shows "saved locally". Fork it whenever you want them online too.

## Install on a new machine

1. Run the installer with your repository's URL (your fork, or this repository to get
   this setup as it is):

   ```sh
   curl -fsSL https://raw.githubusercontent.com/KevinDM15/kdesk/main/.kdesk/install.sh | bash -s https://github.com/<you>/<your-repo>.git
   ```

   It asks before every installation, reading your answers from the terminal. To read
   it first, download [`.kdesk/install.sh`](../.kdesk/install.sh) and run
   `bash install.sh <url>`. For a private repository, download it from GitHub while
   signed in.

   A private repository needs credentials to clone. If it fails, run
   `brew install gh && gh auth login && gh auth setup-git`, sign in with the account
   that owns the repository, and try again.
2. Follow the steps: prerequisites, Homebrew, Herdr app and core, command line
   tools, Caskaydia Mono Nerd Font, optional extras (Claude Code, Docker), restore
   and a `herdr-app check` of your mods.
3. Add kdesk to your shell profile: `export PATH="$HOME/.kdesk/bin:$PATH"`.

If you copied your notes folder over (see [Notes](#notes)), quit Herdr before
restoring so they can be merged. If it was open, quit it and run `kdesk restore`.

Running the installer again is safe: finished steps are skipped. `kdesk install
--dry-run` shows what each step would do and changes nothing. Every installation
asks first, and every remote install script is shown with its URL. Without a
terminal the answer is no, so nothing is installed.

In Herdr, the top bar says when the setup has changes kdesk has not saved (or saves not
pushed); its **Save** button opens a tab running `kdesk save`.

## Daily use

| Command | What it does |
|---|---|
| `kdesk init` | create `~/.kdesk.git` (safe to repeat) |
| `kdesk status` | which tracked files changed |
| `kdesk diff` | the changes, new files included |
| `kdesk files` | every file that would be in the repository |
| `kdesk save "message"` | copy notes locally, check for secrets, show the files, commit, offer to push |
| `kdesk restore` | put the saved files into `$HOME`, backing up what they replace |
| `kdesk install` | run the installer |
| `kdesk help` | usage |

`kdesk save --yes` asks nothing and never pushes unless `--push` is added.
`--no-push` only commits.

### First time

```sh
~/.kdesk/bin/kdesk init
~/.kdesk/bin/kdesk files     # read this list before publishing anything
~/.kdesk/bin/kdesk save "first save"
git --git-dir="$HOME/.kdesk.git" remote add origin <url of your repository>
~/.kdesk/bin/kdesk save --push
```

### History and undo

kdesk does not wrap history; use git with the same repository:

```sh
alias kgit='git --git-dir="$HOME/.kdesk.git" --work-tree="$HOME"'
kgit log --stat
kgit checkout HEAD -- ~/.config/herdr-app/keys.json        # undo unsaved changes
kgit checkout <commit> -- ~/.config/nvim/lua               # go back to an older version
```

Never run `kgit add -A` or `kgit add .`; use `kdesk save`.

### Links

The only links backed up are relative links to a tracked file. `kdesk save` stops,
naming the link, when a tracked path holds a link to a folder, an absolute link or
one that leads elsewhere, or a folder it cannot read.

## What is tracked

- `~/.config/herdr-app`: your own mods, layouts, themes, backgrounds, tools,
  `keys.json`, `settings.json`, `programs.json`
- `~/.config/nvim`, including `lazy-lock.json`
- `~/.kdesk` (this tooling) and `~/.github/README.md`

## Notes

The Notes panel keeps its notes in Herdr's `shared.json`, which is never tracked.
`kdesk save` copies them (only the `omarchy-notes.*` keys) to
`~/.local/share/kdesk/notes.json`, readable by you only, and never commits them.
That copy brings them back if Herdr's state is reset: `kdesk restore`. To take them
to a new machine, copy that file yourself before you run the installer there.

## Not tracked

- Herdr state: `shared.json`, `view.json`, `window.json`, `windows.json`,
  `seen.json`, `installed.json`, `data/`
- Files Herdr writes or ships: `frame/`, `icons/`, its own mods and layouts,
  `AGENTS.md`, `*.d.ts`, `jsconfig.json`, update notes
- Caches and leftovers: `.cache`, `node_modules`, `__pycache__`, backups, logs
- Throwaway mods named `zz-*` or `tmp-*`, and `nvim/spell`
- Your notes and kdesk's own work files (`.kdesk/notes`, `.kdesk/odd`)
- Secret files: `.env*`, `*.pem`, `*.key`, SSH keys, anything named like credentials

The full list is in [`.kdesk/manifest/`](../.kdesk/manifest/).

## Secret guard

`kdesk save` and a pre-commit hook stop a commit that contains a known token shape,
a private key, an assigned password or token, a password in a URL, connection
string or authorization header, or a secret-looking file name. A pre-push hook
checks every commit about to be sent, its messages included. The output names the
file and line, never the value. Email addresses only warn.

For a false positive, copy the id from `[allow: <id>]` into
`.kdesk/manifest/secrets-allow` as `<id> <path>`.

The guard looks for known patterns. It cannot recognise every secret, so read the
file list and the diff before publishing.

On GitHub, every push is also checked by [gitleaks](https://github.com/gitleaks/gitleaks)
over the whole history (`.github/workflows/ci.yml`), a second filter with its own rules.

## Platforms

| Platform | State |
|---|---|
| macOS, Apple silicon | supported |
| Linux, x86_64 and arm64 | installer and mods adapted, tested on GitHub's Linux; not yet tried on a real desktop |
| WSL | experimental: it installs the Linux app inside WSL, which Herdr does not document |

On Linux, `kdesk restore` rewrites the Herdr shortcuts: Cmd (the Super key there, which
desktops such as GNOME take for themselves) becomes Ctrl+Shift, or Ctrl+Alt+Shift where
that is taken; it names any shortcut that had to stay on Super. That `keys.json` belongs to
the Linux machine: saves keep the macOS one, so change shortcuts on macOS.

Packages come from Homebrew everywhere. On Linux, the prerequisites are installed
with `apt-get`; on other distributions the installer says what to install.

## Tests

GitHub runs them on every push, on macOS and Linux, and plans the installer on a fresh
home folder (`.github/workflows/ci.yml`). To run them here:

```sh
/bin/bash ~/.kdesk/tests/run.sh          # optional argument: a name filter
```

They run against a temporary `HOME` with stub commands: no network, nothing installed.

## License

MIT, see [LICENSE](LICENSE). Parts of the shipped setup come from other projects
under their own licenses: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
