# kdesk

<p align="center"><img src="header.gif" width="100%" alt="The kdesk installer runs its eight steps in a terminal, then Herdr opens with nvim showing changed lines, the Files panel and the GitHub account switcher."></p>

[![ci](https://github.com/KevinDM15/kdesk/actions/workflows/ci.yml/badge.svg)](https://github.com/KevinDM15/kdesk/actions/workflows/ci.yml)

A [Herdr](https://herdr.dev) app and Neovim setup (mods, layouts, Neovim config) with
a step-by-step installer that sets it all up on a new machine, and `kdesk`, which keeps
your changes to it saved in git on your machine.

The repository's work tree is `$HOME`: nothing is moved, copied or linked. The git
data lives in `~/.kdesk.git`, the tooling in `~/.kdesk`. `kdesk save` commits only
the paths listed in [`.kdesk/manifest/tracked`](../.kdesk/manifest/tracked), and git
hooks check manual commits and pushes. The hooks are a safety net, not a lock:
`--no-verify` skips them.

Your panel notes never go into the repository: `kdesk save` keeps a copy on your
computer only (see [Notes](#notes)).

## Your changes stay on your machine

Change anything you like and save it with `kdesk save` (or Herdr's top bar). Your saves
are kept in git on your computer, so you can see and undo them. This repository only
takes changes from its owner: when GitHub refuses your push, `kdesk save` says the save
stayed on your computer, nothing fails, and the top bar shows "saved locally".

## Install on a new machine

1. Run the installer:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/KevinDM15/kdesk/main/.kdesk/install.sh | bash
   ```

   Nothing is installed until you confirm the checklist, read from the terminal. To read
   it first, download [`.kdesk/install.sh`](../.kdesk/install.sh) and run
   `bash install.sh`.
2. Pick what to install: it starts with a checklist of everything missing, all
   ticked (prerequisites, Homebrew, Herdr app and core, command line tools,
   Caskaydia Mono Nerd Font, Claude Code, Docker, restoring your files). Enter
   installs the ticked ones in one go, showing each official install script's URL;
   untick what you do not want, or press q to install nothing. Your mods get a
   `herdr-app check` at the end.
3. Open a new terminal: the installer puts kdesk on your PATH in your shell's
   profile (`~/.zshrc`, `~/.bashrc` or fish's `config.fish`), once. With another
   shell it prints the line to add.

On Windows, run this in PowerShell instead:

```powershell
irm https://raw.githubusercontent.com/KevinDM15/kdesk/main/.kdesk/install.ps1 | iex
```

Herdr runs on Windows and WSL (Linux) runs everything else: the terminals, nvim, git,
the mods' commands and kdesk. It installs what is missing, each step skipped when
done: WSL with Ubuntu (administrator rights and a restart, once; then run the same
command again), Herdr for Windows with its official installer, the Caskaydia font for
your user, kdesk's installer inside WSL (which copies your setup into
`%USERPROFILE%\.config\herdr-app` and keeps `~/.config/herdr-app` in WSL as its copy
for `kdesk status`/`save`), and WSL as a Herdr machine reached through `wsl.exe`, so
your spaces open in Linux.

If you copied your notes folder over (see [Notes](#notes)), quit Herdr before
restoring so they can be merged. If it was open, quit it and run `kdesk restore`.

Running the installer again is safe: finished steps are skipped. `kdesk install
--dry-run` shows what each step would do and changes nothing. Every installation
asks first, and every remote install script is shown with its URL. Without a
terminal the answer is no, so nothing is installed.

In Herdr, the top bar says when the setup has changes kdesk has not saved (or saves not
pushed); its **Save** button lists the changes and runs `kdesk save`.

When another of your computers has saved something new, the same chip says so (it asks
every 10 minutes) and its **Update** button applies only what arrived, backing up what it
replaces. In a terminal that is `kdesk update`. A computer that has not restored this
version yet needs one `kdesk restore` before it can show it. Not yet on Windows.

## Daily use

| Command | What it does |
|---|---|
| `kdesk init` | create `~/.kdesk.git` (safe to repeat) |
| `kdesk status` | which tracked files changed |
| `kdesk diff` | the changes, new files included |
| `kdesk files` | every file that would be in the repository |
| `kdesk check` | what `kdesk save` would refuse (a secret), found now; saves nothing |
| `kdesk save "message"` | copy notes locally, check for secrets, show the files, commit, offer to push |
| `kdesk restore` | bring the saves made on your other machines (forward only: saves made only here are kept), then put the files into `$HOME`, backing up what they replace |
| `kdesk update [--check]` | apply what another computer saved, and only that (`--check` lists it) |
| `kdesk install` | run the installer |
| `kdesk help` | usage |

`kdesk save --yes` asks nothing and never pushes unless `--push` is added.
`--no-push` only commits.

### First time

```sh
~/.kdesk/bin/kdesk init
~/.kdesk/bin/kdesk files     # what would be saved
~/.kdesk/bin/kdesk save "first save"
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
- `~/.config/starship.toml` (the shell prompt; kdesk does not install Starship or touch your shell profile for it)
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
| WSL | experimental: it installs the Linux app inside WSL, which Herdr does not document. If Herdr is installed on Windows, the installer says so and asks first: this setup does not reach the Windows app |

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
