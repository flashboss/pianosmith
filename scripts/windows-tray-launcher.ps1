#Requires -Version 5.1
# Encoding: UTF-8 with BOM (required for Windows PowerShell 5.1 string parsing).
# PianoSmith — system tray companion (mirrors myhomegames-server tray menus).
# Started by PianoSmith.exe after the server is ready. Env:
#   PIANOSMITH_PORT, PIANOSMITH_SERVER_PID, PIANOSMITH_PACKAGE_DIR (optional)

$ErrorActionPreference = "Stop"

$ScriptDir = $PSScriptRoot
if (-not $ScriptDir) {
  $ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
}
if ($env:PIANOSMITH_PACKAGE_DIR -and (Test-Path -LiteralPath $env:PIANOSMITH_PACKAGE_DIR)) {
  $ScriptDir = $env:PIANOSMITH_PACKAGE_DIR
}

$LogDir = Join-Path $env:LOCALAPPDATA "PianoSmith"
try {
  if (-not (Test-Path -LiteralPath $LogDir)) {
    New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
  }
} catch {}
$TrayErrorLog = Join-Path $LogDir "PianoSmith-Tray-errors.log"

function Write-TrayErrorLog {
  param([string]$Section, [string]$Detail)
  try {
    $ts = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    $nl = [Environment]::NewLine
    Add-Content -LiteralPath $TrayErrorLog -Value "==== $ts ====$nl[$Section]$nl$Detail$nl$nl" -Encoding utf8 -ErrorAction SilentlyContinue
  } catch {}
}

try {
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing
} catch {
  Write-TrayErrorLog -Section "WinForms load" -Detail $_.Exception.ToString()
  exit 1
}

try {
  Add-Type -Namespace PianoSmithTray -Name Native -MemberDefinition @"
    [System.Runtime.InteropServices.DllImport("user32.dll")]
    public static extern bool ShowWindow(System.IntPtr hWnd, int nCmdShow);
    [System.Runtime.InteropServices.DllImport("kernel32.dll")]
    public static extern System.IntPtr GetConsoleWindow();
"@ -ErrorAction Stop
  $consoleHwnd = [PianoSmithTray.Native]::GetConsoleWindow()
  if ($consoleHwnd -ne [IntPtr]::Zero) {
    [void][PianoSmithTray.Native]::ShowWindow($consoleHwnd, 0)
  }
} catch {}

function Find-PianoSmithPort([int]$Preferred = 5173) {
  for ($p = $Preferred; $p -lt ($Preferred + 30); $p++) {
    try {
      $r = Invoke-WebRequest -Uri "http://127.0.0.1:$p/api/health" -UseBasicParsing -TimeoutSec 1
      if ($r.StatusCode -eq 200 -and $r.Content -match 'pianosmith') { return $p }
    } catch {}
  }
  return 0
}

$httpPort = 0
if ($env:PIANOSMITH_PORT) {
  [void][int]::TryParse($env:PIANOSMITH_PORT, [ref]$httpPort)
}
if ($httpPort -le 0) { $httpPort = Find-PianoSmithPort 5173 }
if ($httpPort -le 0) { $httpPort = 5173 }

$frontendUrl = "http://127.0.0.1:$httpPort/"
$serverPid = 0
if ($env:PIANOSMITH_SERVER_PID) {
  [void][int]::TryParse($env:PIANOSMITH_SERVER_PID, [ref]$serverPid)
}

$version = "PianoSmith"
$infoPath = Join-Path $ScriptDir "server-info.json"
if (Test-Path -LiteralPath $infoPath) {
  try {
    $info = Get-Content -LiteralPath $infoPath -Raw | ConvertFrom-Json
    if ($info.version) { $version = "PianoSmith $($info.version)" }
  } catch {}
}
$aboutText = "$version`r`nLocal UI: $frontendUrl`r`nhttps://pianosmith.vige.it"

function New-TrayIcon {
  $trayIconPath = Join-Path $ScriptDir "PianoSmith-Tray.png"
  if (Test-Path -LiteralPath $trayIconPath) {
    try {
      $bmp = [System.Drawing.Bitmap]::FromFile((Resolve-Path -LiteralPath $trayIconPath).Path)
      $hIcon = $bmp.GetHicon()
      $fromHandle = [System.Drawing.Icon]::FromHandle($hIcon)
      $cloned = [System.Drawing.Icon]$fromHandle.Clone()
      $fromHandle.Dispose()
      $bmp.Dispose()
      try {
        Add-Type -Namespace PianoSmithTray -Name IconNative -MemberDefinition @"
          [System.Runtime.InteropServices.DllImport("user32.dll", SetLastError=true)]
          public static extern bool DestroyIcon(System.IntPtr hIcon);
"@ -ErrorAction SilentlyContinue
        [void][PianoSmithTray.IconNative]::DestroyIcon($hIcon)
      } catch {}
      return $cloned
    } catch {
      Write-TrayErrorLog -Section "Tray PNG icon" -Detail $_.Exception.ToString()
    }
  }
  $exeCandidates = @(
    (Join-Path $ScriptDir "PianoSmith.exe"),
    (Join-Path $ScriptDir "pianosmith-win-x64.exe")
  )
  foreach ($exe in $exeCandidates) {
    if (Test-Path -LiteralPath $exe) {
      try {
        $extracted = [System.Drawing.Icon]::ExtractAssociatedIcon($exe)
        if ($extracted) { return $extracted }
      } catch {}
    }
  }
  return [System.Drawing.SystemIcons]::Application.Clone()
}

$notifyIcon = New-Object System.Windows.Forms.NotifyIcon
$global:TrayIcon = New-TrayIcon
$notifyIcon.Icon = $global:TrayIcon
$notifyIcon.Text = "PianoSmith"
$notifyIcon.Visible = $true

$AutostartPrefPath = Join-Path $env:LOCALAPPDATA "PianoSmith\autostart.enabled"
$StartupLnkPath = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\Startup\PianoSmith.lnk"

function Get-AutostartPreferred {
  if (-not (Test-Path -LiteralPath $AutostartPrefPath)) { return $true }
  try {
    $v = (Get-Content -LiteralPath $AutostartPrefPath -Raw -ErrorAction Stop).Trim()
    return ($v -ne "0")
  } catch { return $true }
}

function Get-AutostartShortcutTarget {
  $launcher = Join-Path $ScriptDir "PianoSmith.exe"
  if (Test-Path -LiteralPath $launcher) {
    return @{ TargetPath = $launcher; Arguments = ""; WorkingDirectory = $ScriptDir }
  }
  try {
    $pkg = Get-AppxPackage -Name "lucastancapiano.pianosmith" -ErrorAction SilentlyContinue |
      Select-Object -First 1
    if ($pkg -and $pkg.PackageFamilyName) {
      $aumid = "$($pkg.PackageFamilyName)!App"
      return @{
        TargetPath = (Join-Path $env:WINDIR "explorer.exe")
        Arguments = "shell:AppsFolder\$aumid"
        WorkingDirectory = $env:WINDIR
      }
    }
  } catch {}
  return $null
}

function Set-AutostartEnabled([bool]$Enabled) {
  try {
    $prefDir = Split-Path -Parent $AutostartPrefPath
    if (-not (Test-Path -LiteralPath $prefDir)) {
      New-Item -ItemType Directory -Force -Path $prefDir | Out-Null
    }
    Set-Content -LiteralPath $AutostartPrefPath -Value ($(if ($Enabled) { "1" } else { "0" })) -NoNewline -Encoding ascii
  } catch {
    Write-TrayErrorLog -Section "Autostart preference" -Detail $_.Exception.ToString()
  }

  if (-not $Enabled) {
    try {
      if (Test-Path -LiteralPath $StartupLnkPath) {
        Remove-Item -LiteralPath $StartupLnkPath -Force -ErrorAction SilentlyContinue
      }
    } catch {}
    return
  }

  $target = Get-AutostartShortcutTarget
  if (-not $target) {
    Write-TrayErrorLog -Section "Autostart shortcut" -Detail "No PianoSmith.exe or MSIX package found for Startup shortcut."
    return
  }
  try {
    $startupDir = Split-Path -Parent $StartupLnkPath
    if (-not (Test-Path -LiteralPath $startupDir)) {
      New-Item -ItemType Directory -Force -Path $startupDir | Out-Null
    }
    $w = New-Object -ComObject WScript.Shell
    $s = $w.CreateShortcut($StartupLnkPath)
    $s.TargetPath = $target.TargetPath
    $s.Arguments = $target.Arguments
    $s.WorkingDirectory = $target.WorkingDirectory
    $s.Description = "PianoSmith"
    if ($target.TargetPath -like "*.exe") {
      $s.IconLocation = "$($target.TargetPath),0"
    }
    $s.Save()
  } catch {
    Write-TrayErrorLog -Section "Autostart shortcut" -Detail $_.Exception.ToString()
  }
}

Set-AutostartEnabled (Get-AutostartPreferred)

function Test-PianoSmithUrl([string]$OpenUrl, [string]$Target) {
  if ([string]::IsNullOrWhiteSpace($OpenUrl) -or [string]::IsNullOrWhiteSpace($Target)) { return $false }
  $candidate = $OpenUrl.Trim()
  if ($candidate -notmatch '^[a-zA-Z][a-zA-Z0-9+.-]*:') { $candidate = "http://$candidate" }
  try {
    $open = [Uri]$candidate
    $want = [Uri]$Target
    if ($open.Scheme -ne $want.Scheme) { return $false }
    $norm = {
      param($h)
      if ($h -match '^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$') { return "loopback$($Matches[2])" }
      return $h.ToLowerInvariant()
    }
    if ((& $norm $open.Authority) -ne (& $norm $want.Authority)) { return $false }
    $base = $want.AbsolutePath
    if (-not $base.EndsWith("/")) { $base += "/" }
    $path = $open.AbsolutePath
    if (-not $path.EndsWith("/")) { $path += "/" }
    return ($path -eq $base -or $path.StartsWith($base))
  } catch { return $false }
}

function Focus-PianoSmithBrowser([string]$Target) {
  try {
    Add-Type -AssemblyName UIAutomationClient -ErrorAction SilentlyContinue
    Add-Type -AssemblyName UIAutomationTypes -ErrorAction SilentlyContinue
    Add-Type -Namespace PianoSmithTray -Name WinFocus -MemberDefinition @"
      [System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr hWnd);
      [System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr hWnd, int nCmdShow);
"@ -ErrorAction SilentlyContinue
  } catch { return $false }

  $processNames = @("chrome", "msedge", "brave", "vivaldi", "opera", "firefox")
  try {
    $root = [System.Windows.Automation.AutomationElement]::RootElement
    $editType = [System.Windows.Automation.ControlType]::Edit
    $tabType = [System.Windows.Automation.ControlType]::TabItem
    $cond = New-Object System.Windows.Automation.OrCondition @(
      (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, $editType)),
      (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, $tabType))
    )
    foreach ($name in $processNames) {
      $procs = @(Get-Process -Name $name -ErrorAction SilentlyContinue)
      foreach ($proc in $procs) {
        try {
          $pidCond = New-Object System.Windows.Automation.PropertyCondition(
            [System.Windows.Automation.AutomationElement]::ProcessIdProperty, $proc.Id)
          $windows = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $pidCond)
          foreach ($win in $windows) {
            $nodes = $win.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)
            foreach ($node in $nodes) {
              $texts = New-Object System.Collections.Generic.List[string]
              try { [void]$texts.Add([string]$node.Current.Name) } catch {}
              try {
                $value = $node.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
                [void]$texts.Add([string]$value.Current.Value)
              } catch {}
              $matched = $false
              foreach ($text in $texts) {
                if (Test-PianoSmithUrl $text $Target) { $matched = $true; break }
              }
              if (-not $matched) { continue }
              try {
                $select = $node.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern)
                $select.Select()
              } catch {}
              $hwnd = [IntPtr]$win.Current.NativeWindowHandle
              if ($hwnd -ne [IntPtr]::Zero) {
                [void][PianoSmithTray.WinFocus]::ShowWindow($hwnd, 9)
                [void][PianoSmithTray.WinFocus]::SetForegroundWindow($hwnd)
              }
              return $true
            }
          }
        } catch {}
      }
    }
  } catch {}
  return $false
}

function Open-PianoSmithFrontend([string]$Url) {
  if (Focus-PianoSmithBrowser $Url) { return }
  if ($Url -match '127\.0\.0\.1') {
    $alt = $Url -replace '127\.0\.0\.1', 'localhost'
    if (Focus-PianoSmithBrowser $alt) { return }
  }
  try { Start-Process $Url } catch {}
}

$menu = New-Object System.Windows.Forms.ContextMenuStrip

$itemOpen = New-Object System.Windows.Forms.ToolStripMenuItem("Open in Browser")
$itemOpen.add_Click({
  $p = Find-PianoSmithPort $httpPort
  if ($p -gt 0) { $script:httpPort = $p; $script:frontendUrl = "http://127.0.0.1:$p/" }
  Open-PianoSmithFrontend $frontendUrl
})
[void]$menu.Items.Add($itemOpen)

[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))

$itemAutostart = New-Object System.Windows.Forms.ToolStripMenuItem("Start with Windows")
$itemAutostart.CheckOnClick = $true
$itemAutostart.Checked = Get-AutostartPreferred
$itemAutostart.add_Click({
  Set-AutostartEnabled $itemAutostart.Checked
})
[void]$menu.Items.Add($itemAutostart)

[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))

$itemAbout = New-Object System.Windows.Forms.ToolStripMenuItem("About...")
$itemAbout.add_Click({
  [System.Windows.Forms.MessageBox]::Show(
    $aboutText,
    "About PianoSmith",
    [System.Windows.Forms.MessageBoxButtons]::OK,
    [System.Windows.Forms.MessageBoxIcon]::Information
  ) | Out-Null
})
[void]$menu.Items.Add($itemAbout)

$itemExit = New-Object System.Windows.Forms.ToolStripMenuItem("Quit PianoSmith")
$itemExit.add_Click({
  try {
    if ($serverPid -gt 0) {
      Stop-Process -Id $serverPid -Force -ErrorAction SilentlyContinue
    }
  } catch {}
  $notifyIcon.Visible = $false
  if ($global:TrayIcon) { try { $global:TrayIcon.Dispose() } catch {} }
  $notifyIcon.Dispose()
  [System.Windows.Forms.Application]::Exit()
})
[void]$menu.Items.Add($itemExit)

$notifyIcon.ContextMenuStrip = $menu
$notifyIcon.add_DoubleClick({
  Open-PianoSmithFrontend $frontendUrl
})

$balloonTimer = New-Object System.Windows.Forms.Timer
$balloonTimer.Interval = 600
$balloonTimer.add_Tick({
  $balloonTimer.Stop()
  $balloonTimer.Dispose()
  try {
    $notifyIcon.ShowBalloonTip(3500, "PianoSmith", "Running — $frontendUrl", [System.Windows.Forms.ToolTipIcon]::Info)
  } catch {}
})
$balloonTimer.Start()

# Exit tray if the server process dies.
$watch = New-Object System.Windows.Forms.Timer
$watch.Interval = 2000
$watch.add_Tick({
  if ($serverPid -le 0) { return }
  $proc = Get-Process -Id $serverPid -ErrorAction SilentlyContinue
  if (-not $proc) {
    $watch.Stop()
    $notifyIcon.Visible = $false
    [System.Windows.Forms.Application]::Exit()
  }
})
$watch.Start()

[System.Windows.Forms.Application]::Run()
