# kdesk for Windows, in one command (PowerShell):
#
#   irm https://raw.githubusercontent.com/KevinDM15/kdesk/main/.kdesk/install.ps1 | iex
#
# Herdr runs on Windows; WSL (Linux) runs everything else: the terminals, nvim, git, the mods' commands and kdesk.
# Each step is skipped when it is already done, so running it again is safe:
#   1. WSL with a Linux distribution (needs administrator rights and a restart, once)
#   2. Herdr for Windows, with its official installer (skipped when it is installed)
#   3. The Caskaydia Mono Nerd Font, for your Windows user
#   4. kdesk's installer inside WSL: Linux tools, your files, and your setup copied into Herdr for Windows
#   5. WSL as a Herdr machine (no ssh: Herdr reaches it through wsl.exe), so your spaces open in Linux
# Nothing is installed before you answer the question that lists what is missing.

& {
  $ErrorActionPreference = 'Stop'

  $RawBase = if ($env:KDESK_RAW_BASE) { $env:KDESK_RAW_BASE } else { 'https://raw.githubusercontent.com/KevinDM15/kdesk/main/.kdesk' }
  $HerdrInstaller = 'https://releases.herdr.dev/app/install.ps1'
  $FontZip = 'https://github.com/ryanoasis/nerd-fonts/releases/latest/download/CascadiaMono.zip'
  $FontDir = Join-Path $env:LOCALAPPDATA 'Microsoft\Windows\Fonts'
  $HerdrExe = Join-Path $env:LOCALAPPDATA 'Programs\herdr-app\herdr-app.exe'

  function Say([string] $Text) { Write-Host $Text }
  function Title([string] $Text) { Write-Host ''; Write-Host "== $Text" -ForegroundColor Cyan }

  # The default WSL distribution's name, or $null when WSL has none (or is not installed).
  function Get-Distro {
    if (-not (Get-Command wsl.exe -ErrorAction SilentlyContinue)) { return $null }
    try { $name = (& wsl.exe -e sh -c 'printf %s "$WSL_DISTRO_NAME"' 2>$null) -join '' } catch { return $null }
    if ($LASTEXITCODE -ne 0 -or -not $name) { return $null }
    return $name.Trim()
  }

  # A newly installed program's PATH, without opening a new terminal.
  function Update-Path {
    $env:Path = @([Environment]::GetEnvironmentVariable('Path', 'Machine'), [Environment]::GetEnvironmentVariable('Path', 'User')) -join ';'
  }

  function Find-Hc {
    $cmd = Get-Command hc.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $found = Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Programs') -Filter hc.exe -Recurse -Depth 2 -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($found) { return $found.FullName }
    return $null
  }

  function Test-Herdr { (Test-Path $HerdrExe) -or [bool](Get-Command herdr-app.exe -ErrorAction SilentlyContinue) }
  function Test-Font { (Test-Path (Join-Path $FontDir 'CaskaydiaMonoNerdFont-Regular.ttf')) -or (Test-Path (Join-Path $env:WINDIR 'Fonts\CaskaydiaMonoNerdFont-Regular.ttf')) }
  function Test-Machine {
    $hc = Find-Hc
    if (-not $hc) { return $false }
    try { $list = (& $hc machine ls --json 2>$null) -join '' | ConvertFrom-Json } catch { return $false }
    return [bool]($list | Where-Object { $_.name -eq 'wsl' })
  }

  Title 'kdesk for Windows'
  Say 'Herdr runs on Windows; WSL (Linux) runs your terminals, nvim, git and the mods.'

  $distro = Get-Distro
  $plan = @()
  if (-not $distro) { $plan += 'WSL with Ubuntu (administrator rights and a restart, once)' }
  if (-not (Test-Herdr)) { $plan += "Herdr for Windows ($HerdrInstaller)" }
  if (-not (Test-Font)) { $plan += "Caskaydia Mono Nerd Font ($FontZip)" }
  $plan += "kdesk inside WSL ($RawBase/install.sh): it shows its own checklist"
  if (-not (Test-Machine)) { $plan += 'WSL as a Herdr machine, for your spaces' }

  Say ''
  Say 'This will set up:'
  $plan | ForEach-Object { Say "  - $_" }
  $answer = Read-Host 'Go ahead? [Y/n]'
  if ($answer -and $answer -notmatch '^(y|yes)$') { Say 'Nothing was installed.'; return }

  # 1. WSL. Installing it needs administrator rights and a restart; after that, this command picks up from here.
  if (-not $distro) {
    Title 'WSL'
    Say 'Windows asks for administrator rights to install WSL with Ubuntu.'
    Start-Process powershell.exe -Verb RunAs -Wait -ArgumentList '-NoProfile', '-Command', 'wsl.exe --install -d Ubuntu'
    Say ''
    Say 'WSL is being installed. Restart Windows if it asks, open Ubuntu once from the Start menu to create your'
    Say 'Linux user, then run this same command again: it continues with the rest.'
    return
  }
  Say "WSL: $distro"

  # 2. Herdr for Windows, unless it is there (its installer also installs herdr-core).
  if (-not (Test-Herdr)) {
    Title 'Herdr for Windows'
    Invoke-RestMethod $HerdrInstaller | Invoke-Expression
    Update-Path
  } else {
    Say 'Herdr for Windows: already installed'
  }

  # 3. The font, for this Windows user (no administrator rights): its files and their registry entries.
  if (-not (Test-Font)) {
    Title 'Caskaydia Mono Nerd Font'
    $tmp = Join-Path $env:TEMP ('kdesk-font-' + [guid]::NewGuid())
    New-Item -ItemType Directory -Path $tmp | Out-Null
    try {
      Invoke-WebRequest $FontZip -OutFile (Join-Path $tmp 'font.zip') -UseBasicParsing
      Expand-Archive (Join-Path $tmp 'font.zip') -DestinationPath $tmp
      New-Item -ItemType Directory -Path $FontDir -Force | Out-Null
      $key = 'HKCU:\Software\Microsoft\Windows NT\CurrentVersion\Fonts'
      Get-ChildItem $tmp -Filter 'CaskaydiaMonoNerdFont-*.ttf' | ForEach-Object {
        $target = Join-Path $FontDir $_.Name
        Copy-Item $_.FullName $target -Force
        New-ItemProperty -Path $key -Name ($_.BaseName + ' (TrueType)') -Value $target -PropertyType String -Force | Out-Null
      }
      Say 'Installed for your user. Herdr picks it up the next time it starts.'
    } finally {
      Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
    }
  } else {
    Say 'Caskaydia Mono Nerd Font: already installed'
  }

  # 4. kdesk inside WSL: the Linux tools, your files, and your setup copied into Herdr for Windows' folder.
  Title 'kdesk inside WSL'
  & wsl.exe -d $distro -e bash -lc "curl -fsSL '$RawBase/install.sh' | bash"
  $kdeskStatus = $LASTEXITCODE

  # 5. WSL as a Herdr machine, reached through wsl.exe (no ssh); hc copies itself into WSL when it is missing there.
  if (-not (Test-Machine)) {
    Title 'WSL as a Herdr machine'
    $hc = Find-Hc
    if (-not $hc) {
      Say 'herdr-core (hc) was not found: open Herdr once and run this command again.'
    } else {
      & $hc machine add --via "wsl.exe -d $distro -e sh -c" --name wsl --install
      if ($LASTEXITCODE -eq 0) { Say 'Added: in Herdr, the sidebar has a "wsl" group; its + opens a space in Linux.' }
      else { Say 'Could not add WSL as a machine: the lines above say why.' }
    }
  } else {
    Say 'WSL as a Herdr machine: already added'
  }

  Title 'Done'
  Say 'Open Herdr from the Start menu (restart it if it was open). Your spaces open in Linux from the "wsl" group.'
  if ($kdeskStatus -ne 0) { Say 'kdesk inside WSL reported a problem: its summary is above.' }
}
