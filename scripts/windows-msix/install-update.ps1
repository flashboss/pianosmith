#Requires -Version 5.1
<#
.SYNOPSIS
  Install or upgrade PianoSmith MSIX, forcing the old process to quit, then relaunch.

.DESCRIPTION
  Run from an elevated or normal PowerShell next to the .msix (and optional .cer):

    powershell -ExecutionPolicy Bypass -File .\install-update.ps1

  Uses -ForceApplicationShutdown so Windows closes the running package before replace.
#>
$ErrorActionPreference = "Stop"

$ScriptDir = $PSScriptRoot
if (-not $ScriptDir) {
  $ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
}

$msix = Get-ChildItem -LiteralPath $ScriptDir -Filter "PianoSmith-*-win-x64.msix" |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1
if (-not $msix) {
  throw "No PianoSmith-*-win-x64.msix found in $ScriptDir"
}

$cer = Get-ChildItem -LiteralPath $ScriptDir -Filter "PianoSmith-*.cer" |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1

Write-Host "Stopping running PianoSmith processes…"
Get-Process -Name "PianoSmith","PianoSmith-Tray","pianosmith" -ErrorAction SilentlyContinue |
  Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 800

if ($cer) {
  Write-Host "Trusting certificate $($cer.Name)…"
  try {
    Import-Certificate -FilePath $cer.FullName -CertStoreLocation "Cert:\CurrentUser\TrustedPeople" | Out-Null
  } catch {
    Write-Warning "Certificate import failed (may already be trusted): $($_.Exception.Message)"
  }
}

Write-Host "Installing $($msix.Name) (force application shutdown)…"
Add-AppxPackage -Path $msix.FullName -ForceApplicationShutdown -ErrorAction Stop

Start-Sleep -Milliseconds 600
Write-Host "Relaunching PianoSmith…"
$app = Get-StartApps | Where-Object { $_.Name -match 'PianoSmith' } | Select-Object -First 1
if ($app -and $app.AppID) {
  Start-Process "shell:AppsFolder\$($app.AppID)"
} else {
  # Fallback: package family from identity
  $pkg = Get-AppxPackage -Name "lucastancapiano.pianosmith" -ErrorAction SilentlyContinue |
    Select-Object -First 1
  if ($pkg) {
    explorer.exe "shell:AppsFolder\$($pkg.PackageFamilyName)!App"
  } else {
    Write-Warning "Installed, but could not auto-launch. Start PianoSmith from the Start menu."
  }
}

Write-Host "Done."
