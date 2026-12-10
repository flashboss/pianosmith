#Requires -Version 5.1
<#
.SYNOPSIS
  Stop a running zip/portable PianoSmith so files can be replaced, then start the new exe.

.DESCRIPTION
  Place this script next to PianoSmith.exe after extracting a new zip over the old folder
  (or run it from the new folder after overwrite):

    powershell -ExecutionPolicy Bypass -File .\relaunch-after-replace.ps1
#>
$ErrorActionPreference = "Stop"

$ScriptDir = $PSScriptRoot
if (-not $ScriptDir) {
  $ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
}

$exe = Join-Path $ScriptDir "PianoSmith.exe"
if (-not (Test-Path -LiteralPath $exe)) {
  throw "PianoSmith.exe not found in $ScriptDir"
}

Write-Host "Stopping running PianoSmith…"
Get-Process -Name "PianoSmith","PianoSmith-Tray","pianosmith" -ErrorAction SilentlyContinue |
  Where-Object {
    try {
      $_.Path -and ($_.Path -like (Join-Path $ScriptDir "*"))
    } catch { $true }
  } |
  Stop-Process -Force -ErrorAction SilentlyContinue
# Also stop any PianoSmith even if path check failed (portable upgrades).
Get-Process -Name "PianoSmith","PianoSmith-Tray" -ErrorAction SilentlyContinue |
  Stop-Process -Force -ErrorAction SilentlyContinue

Start-Sleep -Milliseconds 800
Write-Host "Starting $exe"
Start-Process -FilePath $exe -WorkingDirectory $ScriptDir
Write-Host "Done."
