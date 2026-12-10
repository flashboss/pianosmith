#!/usr/bin/env node
/**
 * Build installable PianoSmith packages (same shape as myhomegames-server):
 * - macOS .pkg (arm64 + x64)
 * - Linux .deb (Debian/Ubuntu) + .rpm (Fedora/RHEL)
 * - Windows .zip (x64)
 *
 * Requires: npm run build first (dist/), pkg, and on macOS: pkgbuild + optional rpmbuild for .rpm.
 */
const fs = require('fs')
const path = require('path')
const { execSync, spawnSync } = require('child_process')

const ROOT = path.join(__dirname, '..')
const BUILD_DIR = path.join(ROOT, 'build')
const ASSETS_DIR = path.join(__dirname, 'assets')
const APP_NAME = 'PianoSmith'
const APP_BUNDLE = `${APP_NAME}.app`
const BUNDLE_ID = 'it.vige.pianosmith'
const PKG_NAME = 'pianosmith'
const ICON_PNG_CANDIDATES = [
  path.join(ASSETS_DIR, 'app-icon-1024.png'),
  path.join(ROOT, 'public', 'icon-512.png'),
]
const ICON_ICO = path.join(ASSETS_DIR, 'app-icon.ico')

const packageJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
const version = packageJson.version

function findBuilt(names) {
  for (const name of names) {
    const full = path.join(BUILD_DIR, name)
    if (fs.existsSync(full)) return { name, full }
  }
  return null
}

function cleanBuildDir() {
  if (fs.existsSync(BUILD_DIR)) fs.rmSync(BUILD_DIR, { recursive: true, force: true })
  fs.mkdirSync(BUILD_DIR, { recursive: true })
}

function ensureDist() {
  const index = path.join(ROOT, 'dist', 'index.html')
  if (!fs.existsSync(index)) {
    console.log('Building web assets…')
    execSync('npm run build', { cwd: ROOT, stdio: 'inherit' })
  }
}

function bundleDesktopServer() {
  console.log('Bundling production server for pkg (CJS)…')
  execSync('node scripts/bundle-desktop-server.cjs', { cwd: ROOT, stdio: 'inherit' })
}

function runPkg() {
  bundleDesktopServer()
  console.log('Creating executables (macOS arm64/x64, Linux x64, Windows x64)…')
  execSync(
    'npx pkg . --targets node18-macos-arm64,node18-macos-x64,node18-linux-x64,node18-win-x64 --out-path build',
    { cwd: ROOT, stdio: 'inherit' },
  )
}

function writeReadme(destDir) {
  const text = `PianoSmith ${version}

Start the app — it opens the browser on the port in use (default 5173,
or the next free port if that one is taken by another app).
On Windows, a tray icon stays available (Open in Browser, Start with Windows,
About, Quit). On Linux, the app menu includes “Open in Browser” and session
autostart; on macOS use the dock / menu bar menus.

After replacing Windows zip files while PianoSmith is running, use
relaunch-after-replace.ps1 to quit the old process and start the new exe.
MSIX upgrades: run install-update.ps1 (ForceApplicationShutdown + relaunch).

Use the LAN address printed in the terminal for TV/phone.

Requires yt-dlp and ffmpeg on PATH for YouTube / music links.
Audio and MIDI files work without them.

https://github.com/flashboss/pianosmith
`
  fs.writeFileSync(path.join(destDir, 'README.txt'), text)
}

function writeEnv(destDir) {
  fs.writeFileSync(
    path.join(destDir, '.env'),
    `# PianoSmith ${version}
# Preferred port — if busy by another app, PianoSmith picks the next free one.
# If PianoSmith is already running on this port, a second start reuses it.
# PORT=5173
NODE_ENV=production
`,
  )
}

function resolveIconPng() {
  for (const candidate of ICON_PNG_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate
  }
  return null
}

function ensureWindowsIco(sourcePng) {
  if (fs.existsSync(ICON_ICO)) return ICON_ICO
  if (!sourcePng) return null
  const magick = spawnSync('magick', ['-version'], { encoding: 'utf8' })
  if (magick.status !== 0) {
    console.log('⚠️  ImageMagick not found — Windows .ico not generated')
    return null
  }
  fs.mkdirSync(ASSETS_DIR, { recursive: true })
  execSync(
    `magick "${sourcePng}" -define icon:auto-resize=256,128,64,48,32,16 "${ICON_ICO}"`,
    { stdio: 'pipe' },
  )
  return fs.existsSync(ICON_ICO) ? ICON_ICO : null
}

function writeServerInfo(destDir) {
  fs.writeFileSync(
    path.join(destDir, 'server-info.json'),
    JSON.stringify(
      {
        version,
        buildDate: new Date().toISOString().slice(0, 10),
        creator: 'Luca Stancapiano',
        website: 'https://pianosmith.vige.it',
      },
      null,
      2,
    ),
  )
}

/** 32×32 PNG for the Windows NotifyIcon (next to the tray PS1). */
function ensureWindowsTrayPng() {
  const dest = path.join(BUILD_DIR, 'PianoSmith-Tray.png')
  const png = resolveIconPng()
  if (!png) return null
  fs.mkdirSync(BUILD_DIR, { recursive: true })
  try {
    if (process.platform === 'darwin') {
      execSync(`sips -z 32 32 "${png}" --out "${dest}"`, { stdio: 'pipe' })
    } else {
      execSync(`magick "${png}" -resize 32x32 "${dest}"`, { stdio: 'pipe' })
    }
  } catch {
    return null
  }
  return fs.existsSync(dest) ? dest : null
}

function copyWindowsTrayAssets(destDir) {
  const ps1Src = path.join(__dirname, 'windows-tray-launcher.ps1')
  if (!fs.existsSync(ps1Src)) {
    throw new Error('Missing scripts/windows-tray-launcher.ps1')
  }
  fs.copyFileSync(ps1Src, path.join(destDir, 'PianoSmith-Tray.ps1'))
  const trayPng = ensureWindowsTrayPng()
  if (trayPng) {
    fs.copyFileSync(trayPng, path.join(destDir, 'PianoSmith-Tray.png'))
  }
  writeServerInfo(destDir)
}

function makeMacIcon(resourcesPath) {
  const png = resolveIconPng()
  const icnsPath = path.join(resourcesPath, 'AppIcon.icns')
  if (!png) {
    console.log('⚠️  No app icon PNG found (scripts/assets/app-icon-1024.png or public/icon-512.png)')
    return false
  }
  if (process.platform !== 'darwin') return false

  const iconSet = path.join(BUILD_DIR, 'icon.iconset')
  if (fs.existsSync(iconSet)) fs.rmSync(iconSet, { recursive: true, force: true })
  fs.mkdirSync(iconSet, { recursive: true })
  const entries = [
    [16, 16],
    [16, 32],
    [32, 32],
    [32, 64],
    [128, 128],
    [128, 256],
    [256, 256],
    [256, 512],
    [512, 512],
    [512, 1024],
  ]
  for (const [logical, px] of entries) {
    const name =
      px === logical ? `icon_${logical}x${logical}.png` : `icon_${logical}x${logical}@2x.png`
    const tmp = path.join(BUILD_DIR, `_icon_${px}.png`)
    execSync(`sips -z ${px} ${px} "${png}" --out "${tmp}"`, { stdio: 'pipe' })
    fs.copyFileSync(tmp, path.join(iconSet, name))
    fs.unlinkSync(tmp)
  }
  execSync(`iconutil -c icns "${iconSet}" -o "${icnsPath}"`, { stdio: 'pipe' })
  fs.rmSync(iconSet, { recursive: true, force: true })
  if (!fs.existsSync(icnsPath)) {
    console.log('⚠️  iconutil failed to create AppIcon.icns')
    return false
  }
  console.log('✅ AppIcon.icns')
  return true
}

function escapeAppleScriptString(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

function resourceForkBytes(targetPath) {
  const result = spawnSync('xattr', ['-px', 'com.apple.ResourceFork', targetPath], {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  })
  if (result.status !== 0) return 0
  // Hex dump: two chars per byte, plus whitespace/newlines.
  const hex = String(result.stdout || '').replace(/\s+/g, '')
  return Math.floor(hex.length / 2)
}

function hasCustomFinderIconBit(targetPath) {
  const info = spawnSync('GetFileInfo', ['-a', targetPath], { encoding: 'utf8' })
  // Capital C in the attribute string means the custom-icon flag is set.
  return info.status === 0 && /C/.test(String(info.stdout || ''))
}

function finderIconLooksValid(targetPath) {
  // A real icon resource fork is tens of KB; stubs (~200–400 bytes) still look generic.
  return resourceForkBytes(targetPath) > 10_000 && hasCustomFinderIconBit(targetPath)
}

/** Stable copy outside build/ so cleanup cannot race with NSImage loading. */
function copyIconToTemp(imagePath, label) {
  if (!imagePath || !fs.existsSync(imagePath)) return null
  const ext = path.extname(imagePath) || '.icns'
  const dest = path.join(
    require('os').tmpdir(),
    `pianosmith-finder-icon-${label || 'x'}-${process.pid}${ext}`,
  )
  try {
    fs.copyFileSync(imagePath, dest)
    return dest
  } catch {
    return null
  }
}

function applyFinderIconWithSwift(iconPath, targetPath, { clearFirst = false } = {}) {
  const swift = `
import AppKit
let imgPath = CommandLine.arguments[1]
let filePath = CommandLine.arguments[2]
let clearFirst = CommandLine.arguments.count > 3 && CommandLine.arguments[3] == "clear"
guard let image = NSImage(contentsOfFile: imgPath) else {
  fputs("FAIL_LOAD\\n", stderr)
  exit(2)
}
if clearFirst {
  _ = NSWorkspace.shared.setIcon(nil, forFile: filePath, options: [])
}
let ok = NSWorkspace.shared.setIcon(image, forFile: filePath, options: [])
print(ok ? "OK" : "FAIL_SET")
exit(ok ? 0 : 3)
`
  const tmp = require('os').tmpdir()
  const swiftFile = path.join(tmp, `pianosmith-seticon-${process.pid}.swift`)
  const binFile = path.join(tmp, `pianosmith-seticon-${process.pid}`)
  try {
    fs.writeFileSync(swiftFile, swift)
    const compile = spawnSync('swiftc', ['-O', '-framework', 'AppKit', '-o', binFile, swiftFile], {
      encoding: 'utf8',
    })
    if (compile.status !== 0) return false
    const args = clearFirst ? [iconPath, targetPath, 'clear'] : [iconPath, targetPath]
    const run = spawnSync(binFile, args, { encoding: 'utf8' })
    return String(run.stdout || '').trim() === 'OK'
  } finally {
    try {
      fs.unlinkSync(swiftFile)
    } catch {
      /* ignore */
    }
    try {
      fs.unlinkSync(binFile)
    } catch {
      /* ignore */
    }
  }
}

/**
 * Attach a custom Finder icon (resource fork). Verify the fork is large enough —
 * NSWorkspace can report success while leaving a tiny stub that Finder ignores.
 * Note: GitHub / browsers strip xattrs on download, so release .pkg files often look
 * generic after download; local build/ copies keep the stamped icon.
 */
function setFinderIcon(targetPath, imagePath, options = {}) {
  if (process.platform !== 'darwin' || !fs.existsSync(targetPath) || !fs.existsSync(imagePath)) {
    return false
  }

  const isPkg = /\.pkg$/i.test(targetPath)
  // Clearing first is useful for .app refresh; on freshly built .pkg it often leaves a
  // ~286-byte stub that Finder treats as "no icon".
  const clearFirst = options.clearFirst ?? !isPkg
  const tempIcon = copyIconToTemp(imagePath, isPkg ? 'pkg' : 'app')
  const iconPath = tempIcon || imagePath
  const target = escapeAppleScriptString(targetPath)

  const tryStamp = () => {
    if (applyFinderIconWithSwift(iconPath, targetPath, { clearFirst })) return true
    const img = escapeAppleScriptString(iconPath)
    const clearLine = clearFirst
      ? `current application's NSWorkspace's sharedWorkspace()'s setIcon:(missing value) forFile:"${target}" options:0\n`
      : ''
    const script = `
use framework "AppKit"
use framework "Foundation"
set img to current application's NSImage's alloc()'s initWithContentsOfFile:"${img}"
if img is missing value then
  return "FAIL_LOAD"
end if
${clearLine}set ok to current application's NSWorkspace's sharedWorkspace()'s setIcon:img forFile:"${target}" options:0
if (ok as boolean) then
  return "OK"
end if
return "FAIL_SET"
`
    const result = spawnSync('osascript', ['-e', script], { encoding: 'utf8' })
    return String(result.stdout || '').trim() === 'OK'
  }

  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) spawnSync('sleep', [String(0.5 * attempt)])
      if (!tryStamp()) continue
      spawnSync('SetFile', ['-a', 'C', targetPath], { stdio: 'ignore' })
      spawnSync('touch', [targetPath])
      spawnSync('sleep', ['0.4'])
      if (finderIconLooksValid(targetPath)) return true
    }
    return finderIconLooksValid(targetPath)
  } finally {
    if (tempIcon) {
      try {
        fs.unlinkSync(tempIcon)
      } catch {
        /* ignore */
      }
    }
  }
}

/** Re-stamp every mac .pkg in build/ using a stable AppIcon/PNG source. */
function stampAllMacPkgFinderIcons(iconSource) {
  if (process.platform !== 'darwin' || !iconSource || !fs.existsSync(iconSource)) return
  for (const name of fs.readdirSync(BUILD_DIR)) {
    if (!/^PianoSmith-.*-mac-.*\.pkg$/i.test(name)) continue
    const pkgPath = path.join(BUILD_DIR, name)
    if (finderIconLooksValid(pkgPath)) {
      console.log(`✅ Finder icon already ok on ${name}`)
      continue
    }
    if (setFinderIcon(pkgPath, iconSource, { clearFirst: false })) {
      console.log(`✅ Finder icon on ${name}`)
    } else {
      console.log(`⚠️  Could not stamp Finder icon on ${name}`)
    }
  }
}

function writeBashMacLauncher(launcherPath) {
  const dollar = '$'
  const script = `#!/bin/bash
set -e
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:${dollar}{PATH}"
export NODE_ENV=production
DIR="$(cd "$(dirname "${dollar}{BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "${dollar}{DIR}/../.." && pwd)"
RESOURCES="${dollar}{ROOT}/Contents/Resources"
EXECUTABLE="${dollar}{DIR}/${APP_NAME}_original"
STATE_JSON="${dollar}{HOME}/Library/Application Support/PianoSmith/state.json"
PREFERRED=5173
if [ -f "${dollar}{STATE_JSON}" ] && command -v python3 >/dev/null 2>&1; then
  PREFERRED="$(python3 -c 'import json,sys
try:
 p=json.load(open(sys.argv[1])).get("lastPort")
 print(int(p) if p else 5173)
except Exception:
 print(5173)' "${dollar}{STATE_JSON}" 2>/dev/null || echo 5173)"
fi
if [ -f "${dollar}{RESOURCES}/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "${dollar}{RESOURCES}/.env"
  set +a
fi
PREFERRED="${dollar}{PORT:-${dollar}{PREFERRED}}"
LOG_DIR="${dollar}{HOME}/Library/Logs/PianoSmith"
mkdir -p "${dollar}{LOG_DIR}"
LOG_FILE="${dollar}{LOG_DIR}/server.log"

find_port() {
  local base="${dollar}1"
  local p
  for p in $(seq "${dollar}{base}" $((base + 29))); do
    if /usr/bin/curl -fsS --max-time 1 "http://127.0.0.1:${dollar}{p}/api/health" 2>/dev/null | grep -q 'pianosmith'; then
      echo "${dollar}{p}"
      return 0
    fi
  done
  return 1
}

cleanup() {
  if [ -n "${dollar}{PID:-}" ] && kill -0 "${dollar}{PID}" 2>/dev/null; then
    kill -TERM "${dollar}{PID}" 2>/dev/null || true
    wait "${dollar}{PID}" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

cd "${dollar}{RESOURCES}"
export PIANOSMITH_RESOURCES="${dollar}{RESOURCES}"
"${dollar}{EXECUTABLE}" >>"${dollar}{LOG_FILE}" 2>&1 &
PID=${dollar}!

READY=""
for _ in $(seq 1 80); do
  if READY="$(find_port "${dollar}{PREFERRED}")"; then
    break
  fi
  if ! kill -0 "${dollar}{PID}" 2>/dev/null; then
    # Process exited — may already be running elsewhere; probe once more.
    if READY="$(find_port "${dollar}{PREFERRED}")"; then
      break
    fi
    osascript -e 'display alert "PianoSmith" message "The server exited before opening a port. See ~/Library/Logs/PianoSmith/server.log"' >/dev/null 2>&1 || true
    exit 1
  fi
  sleep 0.25
done

if [ -z "${dollar}{READY}" ]; then
  osascript -e 'display alert "PianoSmith" message "Timed out waiting for the local PianoSmith server."' >/dev/null 2>&1 || true
  exit 1
fi

FOCUS_JXA="${dollar}{RESOURCES}/mac-focus-frontend.jxa"
TARGET="http://127.0.0.1:${dollar}{READY}/"
FOCUSED=""
if [ -f "${dollar}{FOCUS_JXA}" ]; then
  FOCUSED="$(/usr/bin/osascript -l JavaScript "${dollar}{FOCUS_JXA}" "${dollar}{TARGET}" 2>/dev/null || true)"
  if ! printf '%s' "${dollar}{FOCUSED}" | grep -q found; then
    FOCUSED="$(/usr/bin/osascript -l JavaScript "${dollar}{FOCUS_JXA}" "http://localhost:${dollar}{READY}/" 2>/dev/null || true)"
  fi
fi
if ! printf '%s' "${dollar}{FOCUSED}" | grep -q found; then
  open "${dollar}{TARGET}" >/dev/null 2>&1 || true
fi
if kill -0 "${dollar}{PID}" 2>/dev/null; then
  wait "${dollar}{PID}"
fi
`
  fs.writeFileSync(launcherPath, script)
  fs.chmodSync(launcherPath, '755')
}

function writeSwiftMacLauncher(launcherPath) {
  // Mirrors myhomegames-server dock / menu bar launcher: About, Open at Login,
  // status item, localized strings, dock menu, reopen → browser.
  const focusJxaPath = path.join(__dirname, 'mac-focus-frontend.jxa')
  const focusJxa = fs
    .readFileSync(focusJxaPath, 'utf8')
    // Strip the file header comment block for a cleaner embedded script.
    .replace(/^\/\*\*[\s\S]*?\*\/\s*/, '')
    .trim()
  const swiftSource = `import Cocoa
import Foundation
import ServiceManagement

class AppDelegate: NSObject, NSApplicationDelegate {
    var serverProcess: Process?
    var startAtLoginMenuItems: [NSMenuItem] = []
    private let startAtLoginDefaultsKey = "startAtLogin"
    private let launchAgentLabel = "${BUNDLE_ID}.login"
    private(set) var listeningPort: Int?

    /// Prefer the last successful listen port from Application Support so browser
    /// origin (IndexedDB / sync prefs) stays stable across reinstalls.
    var preferredPort: Int {
        let stateURL = FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support/PianoSmith/state.json")
        guard let data = try? Data(contentsOf: stateURL),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return 5173
        }
        if let port = obj["lastPort"] as? Int, port > 0 { return port }
        if let port = obj["lastPort"] as? NSNumber, port.intValue > 0 { return port.intValue }
        return 5173
    }

    private var launchAgentPlistURL: URL {
        FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/LaunchAgents", isDirectory: true)
            .appendingPathComponent("\\(launchAgentLabel).plist")
    }

    private func preferredStartAtLogin() -> Bool {
        let defaults = UserDefaults.standard
        if defaults.object(forKey: startAtLoginDefaultsKey) == nil { return true }
        return defaults.bool(forKey: startAtLoginDefaultsKey)
    }

    private func setLaunchAgent(enabled: Bool) {
        let fm = FileManager.default
        let plistURL = launchAgentPlistURL
        if enabled {
            let appPath = Bundle.main.bundlePath
            let plist: [String: Any] = [
                "Label": launchAgentLabel,
                "ProgramArguments": ["/usr/bin/open", "-a", appPath],
                "RunAtLoad": true,
            ]
            do {
                try fm.createDirectory(at: plistURL.deletingLastPathComponent(), withIntermediateDirectories: true)
                let data = try PropertyListSerialization.data(fromPropertyList: plist, format: .xml, options: 0)
                try data.write(to: plistURL, options: .atomic)
                let load = Process()
                load.executableURL = URL(fileURLWithPath: "/bin/launchctl")
                load.arguments = ["load", "-w", plistURL.path]
                try? load.run()
                load.waitUntilExit()
            } catch {
                print("Failed to install LaunchAgent: \\(error)")
            }
        } else if fm.fileExists(atPath: plistURL.path) {
            let unload = Process()
            unload.executableURL = URL(fileURLWithPath: "/bin/launchctl")
            unload.arguments = ["unload", "-w", plistURL.path]
            try? unload.run()
            unload.waitUntilExit()
            try? fm.removeItem(at: plistURL)
        }
    }

    private func applyStartAtLogin(_ enabled: Bool) {
        UserDefaults.standard.set(enabled, forKey: startAtLoginDefaultsKey)
        if #available(macOS 13.0, *) {
            do {
                if enabled {
                    if SMAppService.mainApp.status != .enabled {
                        try SMAppService.mainApp.register()
                    }
                } else if SMAppService.mainApp.status == .enabled {
                    try SMAppService.mainApp.unregister()
                }
            } catch {
                print("SMAppService start-at-login failed (\\(error)); falling back to LaunchAgent")
                setLaunchAgent(enabled: enabled)
                refreshStartAtLoginMenuState()
                return
            }
            setLaunchAgent(enabled: false)
        } else {
            setLaunchAgent(enabled: enabled)
        }
        refreshStartAtLoginMenuState()
    }

    func refreshStartAtLoginMenuState() {
        let state: NSControl.StateValue = preferredStartAtLogin() ? .on : .off
        for item in startAtLoginMenuItems { item.state = state }
    }

    @objc func toggleStartAtLogin(_ sender: Any?) {
        applyStartAtLogin(!preferredStartAtLogin())
    }

    private func beginLoadingDockCue() {
        NSApp.setActivationPolicy(.regular)
        NSApp.dockTile.badgeLabel = "…"
        NSApp.dockTile.display()
    }

    private func endLoadingDockCue() {
        NSApp.dockTile.badgeLabel = nil
        NSApp.dockTile.display()
        NSApp.setActivationPolicy(.regular)
        if #available(macOS 14.0, *) {
            NSApp.activate()
        } else {
            NSApp.activate(ignoringOtherApps: true)
        }
        _ = NSApp.requestUserAttention(.informationalRequest)
    }

    private static let focusJXA = #"""
${focusJxa}
"""#

    private var openBrowserGeneration = 0

    private let browserBundleNames: [String: String] = [
        "ai.perplexity.comet": "Comet",
        "com.google.Chrome": "Google Chrome",
        "com.google.Chrome.canary": "Google Chrome Canary",
        "org.chromium.Chromium": "Chromium",
        "com.microsoft.edgemac": "Microsoft Edge",
        "com.brave.Browser": "Brave Browser",
        "company.thebrowser.Browser": "Arc",
        "com.operasoftware.Opera": "Opera",
        "com.operasoftware.OperaGX": "Opera GX",
        "com.vivaldi.Vivaldi": "Vivaldi",
        "com.kagi.kagimacOS": "Orion",
        "com.apple.Safari": "Safari",
        "org.mozilla.firefox": "Firefox",
        "org.mozilla.firefoxdeveloperedition": "Firefox Developer Edition",
    ]

    private func browserName(forBundleId bid: String?) -> String? {
        guard let bid, !bid.isEmpty else { return nil }
        if let mapped = browserBundleNames[bid] { return mapped }
        for (key, name) in browserBundleNames where bid.caseInsensitiveCompare(key) == .orderedSame {
            return name
        }
        return nil
    }

    private func defaultBrowserAppName() -> String? {
        guard let probe = URL(string: "https://example.com"),
              let appURL = NSWorkspace.shared.urlForApplication(toOpen: probe) else { return nil }
        let bid = Bundle(url: appURL)?.bundleIdentifier
        if let name = browserName(forBundleId: bid) { return name }
        return appURL.deletingPathExtension().lastPathComponent
    }

    private func runningKnownBrowserNames() -> [String] {
        var names: [String] = []
        var seen = Set<String>()
        if let preferred = defaultBrowserAppName(), seen.insert(preferred).inserted {
            names.append(preferred)
        }
        for app in NSWorkspace.shared.runningApplications {
            let name = browserName(forBundleId: app.bundleIdentifier)
                ?? app.localizedName
            guard let name, browserBundleNames.values.contains(name) || name == "Comet" || name == "Dia" else { continue }
            if seen.insert(name).inserted { names.append(name) }
        }
        return names
    }

    /// Focus an existing tab for the local UI; return true when found.
    private func focusExistingBrowser(at target: String) -> Bool {
        let preferred = defaultBrowserAppName() ?? ""
        let running = runningKnownBrowserNames().joined(separator: "|")
        let task = Process()
        task.executableURL = URL(fileURLWithPath: "/usr/bin/osascript")
        task.arguments = ["-l", "JavaScript", "-e", Self.focusJXA, target, preferred, running]
        let pipe = Pipe()
        task.standardOutput = pipe
        task.standardError = FileHandle.nullDevice
        do {
            try task.run()
            task.waitUntilExit()
        } catch {
            return false
        }
        let data = pipe.fileHandleForReading.readDataToEndOfFile()
        let out = String(data: data, encoding: .utf8) ?? ""
        return out.contains("found")
    }

    /// Resolve the live PianoSmith port (probe beats a stale listeningPort).
    private func resolveLivePort() -> Int? {
        if let live = findPianoSmithPort(from: preferredPort) {
            listeningPort = live
            return live
        }
        return listeningPort
    }

    private func createBrowserTab(port: Int) {
        guard let url = URL(string: "http://127.0.0.1:\\(port)/") else { return }
        let config = NSWorkspace.OpenConfiguration()
        config.activates = true
        NSWorkspace.shared.open(url, configuration: config)
        listeningPort = port
    }

    /// Activate the default browser so Mission Control can leave PianoSmith's Space.
    private func activateDefaultBrowser() {
        let name = defaultBrowserAppName()
        for app in NSWorkspace.shared.runningApplications {
            let matchName = browserName(forBundleId: app.bundleIdentifier) ?? app.localizedName
            if let name, matchName == name {
                app.activate(options: [.activateAllWindows, .activateIgnoringOtherApps])
                return
            }
            if name == nil, let matchName, browserBundleNames.values.contains(matchName) {
                app.activate(options: [.activateAllWindows, .activateIgnoringOtherApps])
                return
            }
        }
        guard let probe = URL(string: "https://example.com"),
              let appURL = NSWorkspace.shared.urlForApplication(toOpen: probe) else { return }
        let config = NSWorkspace.OpenConfiguration()
        config.activates = true
        NSWorkspace.shared.openApplication(at: appURL, configuration: config)
    }

    /// Focus a tab for the live PianoSmith port. Optionally open a new tab/window.
    func openBrowser(port: Int? = nil, allowCreate: Bool = true) {
        openBrowserGeneration += 1
        let generation = openBrowserGeneration
        var ports: [Int] = []
        if let live = findPianoSmithPort(from: preferredPort) { ports.append(live) }
        if let port, !ports.contains(port) { ports.append(port) }
        if let listening = listeningPort, !ports.contains(listening) { ports.append(listening) }
        if ports.isEmpty { ports.append(preferredPort) }
        let portList = ports

        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self else { return }
            var focusedPort: Int? = nil
            // Only the live PianoSmith port(s) — a broad 5173.. scan also hits other apps.
            for p in portList {
                let targets = [
                    "http://127.0.0.1:\\(p)/",
                    "http://localhost:\\(p)/",
                    "scan:\\(p)",
                ]
                var hit = false
                for target in targets {
                    if self.focusExistingBrowser(at: target) {
                        focusedPort = p
                        hit = true
                        break
                    }
                }
                if hit { break }
            }

            DispatchQueue.main.async {
                guard generation == self.openBrowserGeneration else { return }
                if let focusedPort {
                    self.listeningPort = focusedPort
                    // JXA already selected the tab; activating the browser helps macOS
                    // switch away from PianoSmith's current Space/desktop.
                    self.activateDefaultBrowser()
                    return
                }
                guard allowCreate else { return }
                self.createBrowserTab(port: portList[0])
            }
        }
    }

    @objc func openInBrowser(_ sender: Any?) {
        if let port = resolveLivePort() {
            openBrowser(port: port, allowCreate: true)
        } else {
            showAlert(MenuStrings.current.serverNotReady)
        }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        applyStartAtLogin(preferredStartAtLogin())
        beginLoadingDockCue()

        let bundlePath = Bundle.main.bundlePath
        let macosPath = (bundlePath as NSString).appendingPathComponent("Contents/MacOS")
        let resourcesPath = (bundlePath as NSString).appendingPathComponent("Contents/Resources")
        let executablePath = (macosPath as NSString).appendingPathComponent("${APP_NAME}_original")

        guard FileManager.default.fileExists(atPath: executablePath) else {
            endLoadingDockCue()
            showAlert(MenuStrings.current.missingExecutable + "\\n" + executablePath)
            return
        }
        try? FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: executablePath)

        let logDir = (NSHomeDirectory() as NSString).appendingPathComponent("Library/Logs/PianoSmith")
        try? FileManager.default.createDirectory(atPath: logDir, withIntermediateDirectories: true)
        let logPath = (logDir as NSString).appendingPathComponent("server.log")
        FileManager.default.createFile(atPath: logPath, contents: nil)
        let logHandle = try? FileHandle(forWritingTo: URL(fileURLWithPath: logPath))
        logHandle?.seekToEndOfFile()

        var env = ProcessInfo.processInfo.environment
        let pathPrefix = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
        if let current = env["PATH"], !current.isEmpty {
            env["PATH"] = "\\(pathPrefix):\\(current)"
        } else {
            env["PATH"] = pathPrefix
        }
        env["NODE_ENV"] = "production"
        // Real filesystem path for child spawns (yt-dlp). Static assets still come
        // from the pkg snapshot via entry.js when PIANOSMITH_ROOT is unset.
        env["PIANOSMITH_RESOURCES"] = resourcesPath
        if env["PORT"] == nil || env["PORT"]?.isEmpty == true {
            env["PORT"] = "\\(preferredPort)"
        }

        let process = Process()
        process.executableURL = URL(fileURLWithPath: executablePath)
        process.currentDirectoryURL = URL(fileURLWithPath: resourcesPath)
        process.environment = env
        if let logHandle {
            process.standardOutput = logHandle
            process.standardError = logHandle
        }

        do {
            try process.run()
        } catch {
            endLoadingDockCue()
            showAlert(MenuStrings.current.launchFailed + "\\n" + error.localizedDescription)
            NSApp.terminate(nil)
            return
        }
        serverProcess = process
        process.terminationHandler = { [weak self] _ in
            DispatchQueue.main.async {
                if self?.serverProcess === process {
                    NSApp.terminate(nil)
                }
            }
        }

        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self else { return }
            let found = self.waitForPianoSmith(preferred: self.preferredPort, timeoutSeconds: 30)
            DispatchQueue.main.async {
                self.endLoadingDockCue()
                guard let port = found else {
                    if process.isRunning { process.terminate() }
                    var detail = MenuStrings.current.seeLog
                    let logFile = (NSHomeDirectory() as NSString)
                        .appendingPathComponent("Library/Logs/PianoSmith/server.log")
                    if let logData = try? Data(contentsOf: URL(fileURLWithPath: logFile)),
                       let logText = String(data: logData, encoding: .utf8) {
                        let tail = logText.split(separator: "\\n").suffix(8).joined(separator: "\\n")
                        if !tail.isEmpty { detail = tail }
                    }
                    self.showAlert(MenuStrings.current.serverNotReady + "\\n\\n" + detail)
                    NSApp.terminate(nil)
                    return
                }
                self.listeningPort = port
                self.openBrowser(port: port)
            }
        }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        // Dock click: focus the existing PianoSmith browser tab; if none, open a new one.
        openBrowser(port: resolveLivePort() ?? preferredPort, allowCreate: true)
        return false
    }

    func applicationDockMenu(_ sender: NSApplication) -> NSMenu? {
        let L = MenuStrings.current
        let menu = NSMenu()
        let openItem = NSMenuItem(title: L.openInBrowser, action: #selector(openInBrowser(_:)), keyEquivalent: "")
        openItem.target = self
        menu.addItem(openItem)
        let loginItem = NSMenuItem(title: L.startAtLogin, action: #selector(toggleStartAtLogin(_:)), keyEquivalent: "")
        loginItem.target = self
        loginItem.state = preferredStartAtLogin() ? .on : .off
        menu.addItem(loginItem)
        menu.addItem(NSMenuItem.separator())
        let aboutItem = NSMenuItem(title: L.aboutApp, action: #selector(showAbout(_:)), keyEquivalent: "")
        aboutItem.target = self
        menu.addItem(aboutItem)
        return menu
    }

    func applicationWillTerminate(_ notification: Notification) {
        if let process = serverProcess, process.isRunning {
            process.terminate()
            let group = DispatchGroup()
            group.enter()
            process.terminationHandler = { _ in group.leave() }
            _ = group.wait(timeout: .now() + 5)
            if process.isRunning { kill(process.processIdentifier, SIGKILL) }
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        false
    }

    func waitForPianoSmith(preferred: Int, timeoutSeconds: TimeInterval) -> Int? {
        let deadline = Date().addingTimeInterval(timeoutSeconds)
        while Date() < deadline {
            if let port = findPianoSmithPort(from: preferred) { return port }
            if let process = serverProcess, !process.isRunning {
                return findPianoSmithPort(from: preferred)
            }
            Thread.sleep(forTimeInterval: 0.25)
        }
        return findPianoSmithPort(from: preferred)
    }

    func findPianoSmithPort(from preferred: Int) -> Int? {
        if isPianoSmith(port: preferred) { return preferred }
        var seen = Set<Int>()
        var order: [Int] = []
        for port in preferred..<(preferred + 30) {
            if seen.insert(port).inserted { order.append(port) }
        }
        // Also cover the default window in case lastPort drifted above it.
        for port in 5173..<(5173 + 30) {
            if seen.insert(port).inserted { order.append(port) }
        }
        for port in order {
            if isPianoSmith(port: port) { return port }
        }
        return nil
    }

    func isPianoSmith(port: Int) -> Bool {
        guard let url = URL(string: "http://127.0.0.1:\\(port)/api/health") else { return false }
        var request = URLRequest(url: url)
        request.timeoutInterval = 0.8
        let sem = DispatchSemaphore(value: 0)
        var ok = false
        let task = URLSession.shared.dataTask(with: request) { data, response, _ in
            defer { sem.signal() }
            guard
                let http = response as? HTTPURLResponse, http.statusCode == 200,
                let data,
                let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                let app = obj["app"] as? String,
                app == "pianosmith"
            else { return }
            ok = true
        }
        task.resume()
        _ = sem.wait(timeout: .now() + 1.0)
        return ok
    }

    @objc func showAbout(_ sender: Any?) {
        let L = AboutStrings.current
        let alert = NSAlert()
        alert.messageText = "${APP_NAME}"
        alert.alertStyle = .informational
        let contentWidth: CGFloat = 420
        let contentHeight: CGFloat = 140
        let textView = NSTextView(frame: NSRect(x: 0, y: 0, width: contentWidth, height: contentHeight))
        textView.isEditable = false
        textView.isSelectable = true
        textView.drawsBackground = false
        textView.isAutomaticLinkDetectionEnabled = true
        if let url = Bundle.main.url(forResource: "server-info", withExtension: "json"),
           let data = try? Data(contentsOf: url),
           let info = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           let ver = info["version"] as? String {
            let attr = NSMutableAttributedString()
            attr.append(NSAttributedString(string: "\\(L.version) \\(ver)\\n"))
            if let buildDate = info["buildDate"] as? String {
                attr.append(NSAttributedString(string: "\\(L.build) \\(buildDate)\\n"))
            }
            if let creator = info["creator"] as? String {
                attr.append(NSAttributedString(string: "\\(L.creator) \\(creator)\\n"))
            }
            if let website = info["website"] as? String, let linkURL = URL(string: website) {
                attr.append(NSAttributedString(string: "\\(L.website) "))
                let linkStr = NSMutableAttributedString(string: website)
                linkStr.addAttribute(.link, value: linkURL, range: NSRange(location: 0, length: website.count))
                attr.append(linkStr)
            }
            textView.textStorage?.setAttributedString(attr)
        } else {
            textView.string = "\\(L.version) ${version}"
        }
        textView.textColor = .labelColor
        let wrapper = NSView(frame: NSRect(x: 0, y: 0, width: contentWidth, height: contentHeight))
        wrapper.addSubview(textView)
        alert.accessoryView = wrapper
        alert.runModal()
    }

    func showAlert(_ message: String) {
        let alert = NSAlert()
        alert.messageText = "${APP_NAME}"
        alert.informativeText = message
        alert.alertStyle = .critical
        alert.runModal()
    }
}

struct AboutStrings {
    let version: String
    let build: String
    let creator: String
    let website: String
    static var current: AboutStrings {
        let pref = Locale.preferredLanguages.first ?? ""
        return pref.hasPrefix("it") ? .it : .en
    }
    static let en = AboutStrings(version: "Version", build: "Build:", creator: "Creator:", website: "Website:")
    static let it = AboutStrings(version: "Versione", build: "Build:", creator: "Creatore:", website: "Sito web:")
}

struct MenuStrings {
    let aboutApp: String
    let startAtLogin: String
    let openInBrowser: String
    let quitApp: String
    let quit: String
    let serverNotReady: String
    let seeLog: String
    let missingExecutable: String
    let launchFailed: String
    static var current: MenuStrings {
        let pref = Locale.preferredLanguages.first ?? ""
        return pref.hasPrefix("it") ? .it : .en
    }
    static let en = MenuStrings(
        aboutApp: "About ${APP_NAME}",
        startAtLogin: "Open at Login",
        openInBrowser: "Open in Browser",
        quitApp: "Quit ${APP_NAME}",
        quit: "Quit",
        serverNotReady: "The PianoSmith server did not become ready.",
        seeLog: "See ~/Library/Logs/PianoSmith/server.log",
        missingExecutable: "Could not find server executable:",
        launchFailed: "Could not start the PianoSmith server:"
    )
    static let it = MenuStrings(
        aboutApp: "Informazioni su ${APP_NAME}",
        startAtLogin: "Apri al login",
        openInBrowser: "Apri nel browser",
        quitApp: "Esci da ${APP_NAME}",
        quit: "Esci",
        serverNotReady: "Il server PianoSmith non è diventato pronto.",
        seeLog: "Vedi ~/Library/Logs/PianoSmith/server.log",
        missingExecutable: "Eseguibile del server non trovato:",
        launchFailed: "Impossibile avviare il server PianoSmith:"
    )
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate

let menuL = MenuStrings.current
let mainMenu = NSMenu()
let appMenuItem = NSMenuItem()
mainMenu.addItem(appMenuItem)
let appMenu = NSMenu(title: "${APP_NAME}")
appMenuItem.submenu = appMenu
let aboutItem = NSMenuItem(title: menuL.aboutApp, action: #selector(AppDelegate.showAbout(_:)), keyEquivalent: "")
aboutItem.target = delegate
appMenu.addItem(aboutItem)
let openBrowserAppItem = NSMenuItem(title: menuL.openInBrowser, action: #selector(AppDelegate.openInBrowser(_:)), keyEquivalent: "o")
openBrowserAppItem.keyEquivalentModifierMask = [.command]
openBrowserAppItem.target = delegate
appMenu.addItem(openBrowserAppItem)
let startAtLoginAppItem = NSMenuItem(title: menuL.startAtLogin, action: #selector(AppDelegate.toggleStartAtLogin(_:)), keyEquivalent: "")
startAtLoginAppItem.target = delegate
appMenu.addItem(startAtLoginAppItem)
delegate.startAtLoginMenuItems.append(startAtLoginAppItem)
appMenu.addItem(NSMenuItem.separator())
appMenu.addItem(NSMenuItem(title: menuL.quitApp, action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
NSApp.mainMenu = mainMenu

let statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
if let button = statusItem.button {
    button.image = NSImage(systemSymbolName: "pianokeys", accessibilityDescription: "${APP_NAME}")
        ?? NSImage(systemSymbolName: "music.note", accessibilityDescription: "${APP_NAME}")
    button.toolTip = "${APP_NAME}"
}
let statusMenu = NSMenu()
let openBrowserStatusItem = NSMenuItem(title: menuL.openInBrowser, action: #selector(AppDelegate.openInBrowser(_:)), keyEquivalent: "")
openBrowserStatusItem.target = delegate
statusMenu.addItem(openBrowserStatusItem)
let startAtLoginStatusItem = NSMenuItem(title: menuL.startAtLogin, action: #selector(AppDelegate.toggleStartAtLogin(_:)), keyEquivalent: "")
startAtLoginStatusItem.target = delegate
statusMenu.addItem(startAtLoginStatusItem)
delegate.startAtLoginMenuItems.append(startAtLoginStatusItem)
statusMenu.addItem(NSMenuItem.separator())
statusMenu.addItem(NSMenuItem(title: menuL.quit, action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
statusItem.menu = statusMenu
delegate.refreshStartAtLoginMenuState()

app.run()
`
  const swiftPath = path.join(BUILD_DIR, 'pianosmith-wrapper.swift')
  fs.writeFileSync(swiftPath, swiftSource)
  try {
    execSync(
      `swiftc -O -framework AppKit -framework ServiceManagement -o "${launcherPath}" "${swiftPath}"`,
      { stdio: 'pipe', cwd: BUILD_DIR },
    )
    fs.chmodSync(launcherPath, '755')
    fs.unlinkSync(swiftPath)
    console.log('✅ Swift macOS launcher (dock menu, login item, browser)')
    return true
  } catch (error) {
    console.log('⚠️  Swift launcher failed, using bash fallback:', error.message)
    try {
      fs.unlinkSync(swiftPath)
    } catch {
      /* ignore */
    }
    writeBashMacLauncher(launcherPath)
    return false
  }
}

function createMacApp(binaryPath) {
  const appPath = path.join(BUILD_DIR, APP_BUNDLE)
  const contents = path.join(appPath, 'Contents')
  const macos = path.join(contents, 'MacOS')
  const resources = path.join(contents, 'Resources')
  if (fs.existsSync(appPath)) fs.rmSync(appPath, { recursive: true, force: true })
  fs.mkdirSync(macos, { recursive: true })
  fs.mkdirSync(resources, { recursive: true })

  const original = path.join(macos, `${APP_NAME}_original`)
  fs.copyFileSync(binaryPath, original)
  fs.chmodSync(original, '755')

  const launcher = path.join(macos, APP_NAME)
  writeSwiftMacLauncher(launcher)

  const hasIcon = makeMacIcon(resources)
  if (!hasIcon) {
    throw new Error('AppIcon.icns is required for macOS packages')
  }
  const infoPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key><string>en</string>
  <key>CFBundleDisplayName</key><string>${APP_NAME}</string>
  <key>CFBundleExecutable</key><string>${APP_NAME}</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundleIdentifier</key><string>${BUNDLE_ID}</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleName</key><string>${APP_NAME}</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${version}</string>
  <key>CFBundleVersion</key><string>${version}</string>
  <key>LSMinimumSystemVersion</key><string>10.15</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>LSApplicationCategoryType</key><string>public.app-category.music</string>
  <key>NSAppleEventsUsageDescription</key>
  <string>PianoSmith focuses your existing browser tab when you click the Dock icon, or opens one if needed.</string>
</dict>
</plist>
`
  fs.writeFileSync(path.join(contents, 'Info.plist'), infoPlist)
  fs.writeFileSync(path.join(contents, 'PkgInfo'), 'APPL????')
  writeEnv(resources)
  writeReadme(resources)
  writeServerInfo(resources)
  const focusJxaSrc = path.join(__dirname, 'mac-focus-frontend.jxa')
  if (fs.existsSync(focusJxaSrc)) {
    fs.copyFileSync(focusJxaSrc, path.join(resources, 'mac-focus-frontend.jxa'))
  }

  // Also stamp a Finder custom icon on the .app (Icon\r). Survives pkg install even when
  // Launch Services is slow to pick up AppIcon.icns.
  const png = resolveIconPng()
  if (png && setFinderIcon(appPath, png)) {
    console.log('✅ Finder icon on PianoSmith.app')
  }

  return appPath
}

function createMacPkg(appPath, arch) {
  if (process.platform !== 'darwin') {
    console.log(`⚠️  Skipping mac-${arch}.pkg (pkgbuild only on macOS)`)
    return null
  }
  const pkgName = `${APP_NAME}-${version}-mac-${arch}.pkg`
  const pkgPath = path.join(BUILD_DIR, pkgName)
  const pkgRoot = path.join(BUILD_DIR, `pkgroot-${arch}`)
  const applicationsDir = path.join(pkgRoot, 'Applications')
  if (fs.existsSync(pkgRoot)) fs.rmSync(pkgRoot, { recursive: true, force: true })
  fs.mkdirSync(applicationsDir, { recursive: true })
  const appInPkg = path.join(applicationsDir, APP_BUNDLE)
  fs.cpSync(appPath, appInPkg, { recursive: true })

  function fixPermissions(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        fs.chmodSync(fullPath, 0o755)
        fixPermissions(fullPath)
      } else if (entry.name === APP_NAME || entry.name === `${APP_NAME}_original`) {
        fs.chmodSync(fullPath, 0o755)
      } else {
        fs.chmodSync(fullPath, 0o644)
      }
    }
  }
  fixPermissions(appInPkg)

  const scriptsDir = path.join(BUILD_DIR, `pkgscripts-${arch}`)
  if (fs.existsSync(scriptsDir)) fs.rmSync(scriptsDir, { recursive: true, force: true })
  fs.mkdirSync(scriptsDir, { recursive: true })
  const postinstall = `#!/bin/bash
# Runs as root during .pkg install. Fix permissions, quit any running instance,
# then relaunch the freshly installed app for the console user.
APP_PATH="/Applications/${APP_BUNDLE}"
BUNDLE_ID="${BUNDLE_ID}"

if [ -d "$APP_PATH" ]; then
  find "$APP_PATH" -type d -exec chmod 755 {} \\;
  find "$APP_PATH" -type f ! -name "${APP_NAME}" ! -name "${APP_NAME}_original" ! -name $'Icon\\r' -exec chmod 644 {} \\;
  chmod 755 "$APP_PATH/Contents/MacOS/${APP_NAME}" 2>/dev/null || true
  chmod 755 "$APP_PATH/Contents/MacOS/${APP_NAME}_original" 2>/dev/null || true
  # Keep the invisible Icon\\r custom-icon file usable by Finder.
  if [ -f "$APP_PATH/"$'Icon\\r' ]; then
    chflags hidden "$APP_PATH/"$'Icon\\r' 2>/dev/null || true
    chmod 644 "$APP_PATH/"$'Icon\\r' 2>/dev/null || true
  fi
  LSREGISTER="/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister"
  "$LSREGISTER" -f "$APP_PATH" >/dev/null 2>&1 || true
  touch "$APP_PATH" "$APP_PATH/Contents/Info.plist" "$APP_PATH/Contents/Resources/AppIcon.icns" 2>/dev/null || true
fi

CONSOLE_USER="$(stat -f '%Su' /dev/console 2>/dev/null || true)"
CONSOLE_UID="$(id -u "$CONSOLE_USER" 2>/dev/null || true)"

was_running=0
if pgrep -x "${APP_NAME}" >/dev/null 2>&1 \\
  || pgrep -f "/Applications/${APP_BUNDLE}/Contents/MacOS/${APP_NAME}" >/dev/null 2>&1 \\
  || pgrep -f "${APP_NAME}_original" >/dev/null 2>&1; then
  was_running=1
fi

quit_app() {
  if [ -n "$CONSOLE_USER" ] && [ "$CONSOLE_USER" != "root" ]; then
    sudo -u "$CONSOLE_USER" osascript -e 'tell application id "${BUNDLE_ID}" to quit' >/dev/null 2>&1 || true
    sudo -u "$CONSOLE_USER" osascript -e 'tell application "${APP_NAME}" to quit' >/dev/null 2>&1 || true
  else
    osascript -e 'tell application id "${BUNDLE_ID}" to quit' >/dev/null 2>&1 || true
    osascript -e 'tell application "${APP_NAME}" to quit' >/dev/null 2>&1 || true
  fi
}

# Always stop the old process so the upgrade cannot keep serving a stale binary.
quit_app
for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
  pgrep -x "${APP_NAME}" >/dev/null 2>&1 || pgrep -f "${APP_NAME}_original" >/dev/null 2>&1 || break
  sleep 0.25
done
pkill -x "${APP_NAME}" >/dev/null 2>&1 || true
pkill -f "/Applications/${APP_BUNDLE}/Contents/MacOS/" >/dev/null 2>&1 || true
pkill -f "${APP_NAME}_original" >/dev/null 2>&1 || true
sleep 0.4
killall -9 "${APP_NAME}" >/dev/null 2>&1 || true
killall -9 "${APP_NAME}_original" >/dev/null 2>&1 || true
sleep 0.3

# If PianoSmith was running before the upgrade, reopen the new binary for the
# console user so they land on the freshly installed build immediately.
# cd out of the installer sandbox first — a PWD under PKInstallSandbox.* makes
# child spawns (yt-dlp) fail with ENOENT after the sandbox is deleted.
cd /tmp 2>/dev/null || cd / 2>/dev/null || true
if [ "$was_running" -eq 1 ] && [ -d "$APP_PATH" ] && [ -n "$CONSOLE_USER" ] && [ "$CONSOLE_USER" != "root" ]; then
  if [ -n "$CONSOLE_UID" ]; then
    launchctl asuser "$CONSOLE_UID" /usr/bin/open -n -a "$APP_PATH" >/dev/null 2>&1 \\
      || sudo -u "$CONSOLE_USER" /usr/bin/open -n -a "$APP_PATH" >/dev/null 2>&1 \\
      || true
  else
    sudo -u "$CONSOLE_USER" /usr/bin/open -n -a "$APP_PATH" >/dev/null 2>&1 || true
  fi
fi

exit 0
`
  const postinstallPath = path.join(scriptsDir, 'postinstall')
  fs.writeFileSync(postinstallPath, postinstall)
  fs.chmodSync(postinstallPath, '755')

  const componentPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<array>
  <dict>
    <key>BundleHasStrictIdentifier</key>
    <true/>
    <key>BundleIsRelocatable</key>
    <false/>
    <key>BundleIsVersionChecked</key>
    <true/>
    <key>BundleOverwriteAction</key>
    <string>upgrade</string>
    <key>RootRelativeBundlePath</key>
    <string>Applications/${APP_BUNDLE}</string>
  </dict>
</array>
</plist>
`
  const componentPlistPath = path.join(BUILD_DIR, `component-${arch}.plist`)
  fs.writeFileSync(componentPlistPath, componentPlist)

  const componentPkg = path.join(BUILD_DIR, `${APP_NAME}-${version}-mac-${arch}-component.pkg`)
  if (fs.existsSync(componentPkg)) fs.unlinkSync(componentPkg)
  execSync(
    `pkgbuild --root "${pkgRoot}" --component-plist "${componentPlistPath}" --scripts "${scriptsDir}" --identifier "${BUNDLE_ID}" --version "${version}" --install-location / "${componentPkg}"`,
    { stdio: 'inherit' },
  )

  // productbuild only ships resources listed in Distribution.xml — not HTML <img> assets.
  // Use Installer <background> / <background-darkAqua> for the logo (avoids the white "?").
  const distDir = path.join(BUILD_DIR, `pkgdist-${arch}`)
  if (fs.existsSync(distDir)) fs.rmSync(distDir, { recursive: true, force: true })
  fs.mkdirSync(distDir, { recursive: true })
  const png = resolveIconPng()
  const appIcns = path.join(appInPkg, 'Contents', 'Resources', 'AppIcon.icns')
  let hasBackground = false
  if (png) {
    const backgroundPng = path.join(distDir, 'background.png')
    // Installer background pane is roughly square on modern macOS; keep alpha.
    execSync(`sips -z 512 512 "${png}" --out "${backgroundPng}"`, { stdio: 'pipe' })
    hasBackground = fs.existsSync(backgroundPng)
  }
  fs.writeFileSync(
    path.join(distDir, 'welcome.html'),
    `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><style>
body{font-family:-apple-system,BlinkMacSystemFont,sans-serif;margin:28px;color:#111}
h1{font-size:22px;margin:0 0 8px}
p{font-size:13px;line-height:1.45;margin:0 0 10px;color:#333}
@media (prefers-color-scheme: dark){
  body{color:#f2f2f2}
  p{color:#c8c8c8}
}
</style></head>
<body>
<h1>PianoSmith ${version}</h1>
<p>Installs PianoSmith into Applications. After setup, open the app — it starts the local server and opens your browser.</p>
<p>Requires yt-dlp and ffmpeg on PATH for YouTube / music links. Audio and MIDI files work without them.</p>
</body></html>
`,
  )
  const hostArch = arch === 'arm64' ? 'arm64' : 'x86_64'
  const backgroundXml = hasBackground
    ? `  <background file="background.png" mime-type="image/png" alignment="bottomleft" scaling="proportional"/>
  <background-darkAqua file="background.png" mime-type="image/png" alignment="bottomleft" scaling="proportional"/>
`
    : ''
  const distribution = `<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="2">
  <title>PianoSmith</title>
  <organization>it.vige</organization>
  <domains enable_anywhere="false" enable_currentUserHome="false" enable_localSystem="true"/>
  <options customize="never" require-scripts="false" hostArchitectures="${hostArch}"/>
${backgroundXml}  <welcome file="welcome.html" mime-type="text/html"/>
  <pkg-ref id="${BUNDLE_ID}"/>
  <choices-outline>
    <line choice="default">
      <line choice="${BUNDLE_ID}"/>
    </line>
  </choices-outline>
  <choice id="default"/>
  <choice id="${BUNDLE_ID}" visible="false">
    <pkg-ref id="${BUNDLE_ID}"/>
  </choice>
  <pkg-ref id="${BUNDLE_ID}" version="${version}" onConclusion="none">${path.basename(componentPkg)}</pkg-ref>
</installer-gui-script>
`
  const distributionPath = path.join(BUILD_DIR, `distribution-${arch}.xml`)
  fs.writeFileSync(distributionPath, distribution)

  if (fs.existsSync(pkgPath)) fs.unlinkSync(pkgPath)
  execSync(
    `productbuild --distribution "${distributionPath}" --resources "${distDir}" --package-path "${BUILD_DIR}" "${pkgPath}"`,
    { stdio: 'inherit' },
  )

  // Keep a stable icon copy before deleting pkgRoot (AppIcon.icns lives there).
  const stableIcon =
    copyIconToTemp(fs.existsSync(appIcns) ? appIcns : png, `mac-${arch}`) ||
    (fs.existsSync(appIcns) ? appIcns : png)

  fs.rmSync(pkgRoot, { recursive: true, force: true })
  fs.rmSync(scriptsDir, { recursive: true, force: true })
  fs.rmSync(distDir, { recursive: true, force: true })
  fs.unlinkSync(componentPlistPath)
  fs.unlinkSync(distributionPath)
  try {
    fs.unlinkSync(componentPkg)
  } catch {
    /* ignore */
  }

  // Stamp after productbuild + cleanup; large pkgs need a moment before xattrs stick.
  spawnSync('sleep', ['1'])
  if (stableIcon && setFinderIcon(pkgPath, stableIcon, { clearFirst: false })) {
    console.log(`✅ Finder icon on ${pkgName}`)
  } else {
    console.log(
      `⚠️  Could not stamp Finder icon on ${pkgName} (Installer UI is still branded; .app icon installs correctly)`,
    )
  }
  if (stableIcon && stableIcon.includes('pianosmith-finder-icon-')) {
    try {
      fs.unlinkSync(stableIcon)
    } catch {
      /* ignore */
    }
  }

  console.log(`✅ ${pkgName}`)
  return pkgPath
}

async function embedWindowsExeIcon(exePath, icoPath) {
  const ResEdit = await import('resedit')
  const exe = ResEdit.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true })
  const res = ResEdit.NtExecutableResource.from(exe)
  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath))
  const existing = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries)
  const iconGroupId = existing[0]?.id ?? 1
  const lang = existing[0]?.lang ?? 1033
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    iconGroupId,
    lang,
    iconFile.icons.map((item) => item.data),
  )

  const parts = String(version)
    .split('.')
    .map((n) => Number(n) || 0)
  while (parts.length < 4) parts.push(0)
  const viList = ResEdit.Resource.VersionInfo.fromEntries(res.entries)
  if (viList.length) {
    const vi = viList[0]
    vi.setFileVersion(parts[0], parts[1], parts[2], parts[3], 1033)
    vi.setProductVersion(parts[0], parts[1], parts[2], parts[3], 1033)
    vi.setStringValues(
      { lang: 1033, codepage: 1200 },
      {
        CompanyName: 'PianoSmith',
        FileDescription: 'PianoSmith',
        ProductName: 'PianoSmith',
        LegalCopyright: 'MIT License · Luca Stancapiano',
      },
    )
    vi.outputToResourceEntries(res.entries)
  }

  res.outputResource(exe)
  fs.writeFileSync(exePath, Buffer.from(exe.generate()))
}

async function packageWindows(winExeName) {
  const stage = path.join(BUILD_DIR, 'win-stage')
  if (fs.existsSync(stage)) fs.rmSync(stage, { recursive: true, force: true })
  fs.mkdirSync(stage, { recursive: true })

  // Server binary (started by the launcher). Keep the pkg name the Go launcher looks for.
  const serverPath = path.join(stage, 'pianosmith-win-x64.exe')
  fs.copyFileSync(path.join(BUILD_DIR, winExeName), serverPath)

  const ico = ensureWindowsIco(resolveIconPng())
  if (ico) {
    try {
      await embedWindowsExeIcon(serverPath, ico)
      console.log('✅ Windows server .exe icon embedded')
    } catch (error) {
      console.log('⚠️  Could not embed Windows icon:', error.message)
    }
  } else {
    console.log('⚠️  Skipping Windows icon (no .ico)')
  }

  // Same launcher as MSIX: starts the server, waits for the port, opens the browser.
  const launcherOut = path.join(stage, `${APP_NAME}.exe`)
  const msixDir = path.join(__dirname, 'windows-msix')
  const goBuild = spawnSync(
    'go',
    ['build', '-buildvcs=false', '-ldflags=-s -w -H windowsgui', '-o', launcherOut, '.'],
    {
      cwd: msixDir,
      env: { ...process.env, GOOS: 'windows', GOARCH: 'amd64', CGO_ENABLED: '0' },
      stdio: 'inherit',
    },
  )
  if (goBuild.status !== 0 || !fs.existsSync(launcherOut)) {
    console.log('⚠️  Go launcher missing — zip will ship the server exe only (no auto browser)')
    fs.renameSync(serverPath, launcherOut)
  } else if (ico) {
    try {
      await embedWindowsExeIcon(launcherOut, ico)
    } catch {
      /* optional */
    }
    console.log('✅ Windows launcher starts server + opens browser')
  }

  fs.writeFileSync(
    path.join(stage, 'PianoSmith.env'),
    `# PianoSmith ${version}
# Preferred port — auto-increments if busy (reuses if already PianoSmith).
# PORT=5173
NODE_ENV=production
`,
  )
  writeReadme(stage)
  copyWindowsTrayAssets(stage)
  const relaunchPs1 = path.join(__dirname, 'windows', 'relaunch-after-replace.ps1')
  if (fs.existsSync(relaunchPs1)) {
    fs.copyFileSync(relaunchPs1, path.join(stage, 'relaunch-after-replace.ps1'))
  }
  console.log('✅ Windows tray script + icon shipped')
  const zipName = `${APP_NAME}-${version}-win-x64.zip`
  const zipPath = path.join(BUILD_DIR, zipName)
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath)
  execSync(`zip -qr "${zipPath}" .`, { cwd: stage, stdio: 'inherit' })
  fs.rmSync(stage, { recursive: true, force: true })
  console.log(`✅ ${zipName}`)
}

function writeLinuxOpenHelper(usrBinDir) {
  const openHelper = `#!/bin/sh
# Open the local PianoSmith UI (probes /api/health for the live port).
STATE_JSON="\${XDG_DATA_HOME:-\$HOME/.local/share}/pianosmith/state.json"
PREFERRED=5173
if [ -f "\$STATE_JSON" ] && command -v python3 >/dev/null 2>&1; then
  PREFERRED="\$(python3 -c 'import json,sys
try:
 p=json.load(open(sys.argv[1])).get("lastPort")
 print(int(p) if p else 5173)
except Exception:
 print(5173)' "\$STATE_JSON" 2>/dev/null || echo 5173)"
fi
if [ -f /opt/${PKG_NAME}/.env ]; then
  # shellcheck disable=SC1091
  set -a
  . /opt/${PKG_NAME}/.env
  set +a
fi
PREFERRED=\${PORT:-\$PREFERRED}
p=\$PREFERRED
end=\$((PREFERRED + 29))
while [ "\$p" -le "\$end" ]; do
  if curl -fsS --max-time 1 "http://127.0.0.1:\${p}/api/health" 2>/dev/null | grep -q pianosmith; then
    (command -v xdg-open >/dev/null && xdg-open "http://127.0.0.1:\${p}/") >/dev/null 2>&1 || true
    exit 0
  fi
  p=\$((p + 1))
done
echo "PianoSmith is not running. Start it from the menu or: ${PKG_NAME}" >&2
exit 1
`
  fs.writeFileSync(path.join(usrBinDir, `${PKG_NAME}-open`), openHelper)
  fs.chmodSync(path.join(usrBinDir, `${PKG_NAME}-open`), '755')
}

function writeLinuxDesktopAssets(pkgRoot) {
  const png = resolveIconPng()
  const applicationsDir = path.join(pkgRoot, 'usr', 'share', 'applications')
  const autostartDir = path.join(pkgRoot, 'etc', 'xdg', 'autostart')
  const pixmapsDir = path.join(pkgRoot, 'usr', 'share', 'pixmaps')
  fs.mkdirSync(applicationsDir, { recursive: true })
  fs.mkdirSync(autostartDir, { recursive: true })
  fs.mkdirSync(pixmapsDir, { recursive: true })

  const desktop = `[Desktop Entry]
Type=Application
Name=PianoSmith
Comment=Piano tutorials from audio, MIDI, or music links
Exec=${PKG_NAME}
Icon=${PKG_NAME}
Terminal=false
Categories=AudioVideo;Audio;Music;Education;
StartupNotify=false
Actions=OpenBrowser;

[Desktop Action OpenBrowser]
Name=Open in Browser
Exec=${PKG_NAME}-open
`
  fs.writeFileSync(path.join(applicationsDir, `${PKG_NAME}.desktop`), desktop)

  // Session autostart (user can disable in desktop settings). Same binary as the menu entry.
  const autostart = `[Desktop Entry]
Type=Application
Name=PianoSmith
Comment=Start PianoSmith with the session
Exec=${PKG_NAME}
Icon=${PKG_NAME}
Terminal=false
X-GNOME-Autostart-enabled=true
`
  fs.writeFileSync(path.join(autostartDir, `${PKG_NAME}.desktop`), autostart)

  if (!png) {
    console.log('⚠️  No PNG for Linux icons')
    return {
      desktopRel: {
        cwd: path.relative(process.cwd(), applicationsDir) || '.',
        src: `${PKG_NAME}.desktop`,
        dest: '/usr/share/applications/',
      },
      autostartRel: {
        cwd: path.relative(process.cwd(), autostartDir) || '.',
        src: `${PKG_NAME}.desktop`,
        dest: '/etc/xdg/autostart/',
      },
      iconRels: [],
    }
  }

  const iconSizes = [16, 32, 48, 64, 128, 256, 512]
  const iconRels = []
  for (const size of iconSizes) {
    const destDir = path.join(pkgRoot, 'usr', 'share', 'icons', 'hicolor', `${size}x${size}`, 'apps')
    fs.mkdirSync(destDir, { recursive: true })
    const dest = path.join(destDir, `${PKG_NAME}.png`)
    const tmp = path.join(BUILD_DIR, `_linux_icon_${size}.png`)
    if (process.platform === 'darwin') {
      execSync(`sips -z ${size} ${size} "${png}" --out "${tmp}"`, { stdio: 'pipe' })
    } else {
      execSync(`magick "${png}" -resize ${size}x${size} "${tmp}"`, { stdio: 'pipe' })
    }
    fs.copyFileSync(tmp, dest)
    fs.unlinkSync(tmp)
    iconRels.push({
      cwd: path.relative(process.cwd(), destDir) || '.',
      src: `${PKG_NAME}.png`,
      dest: `/usr/share/icons/hicolor/${size}x${size}/apps/`,
    })
  }

  const pixmap = path.join(pixmapsDir, `${PKG_NAME}.png`)
  fs.copyFileSync(path.join(pkgRoot, 'usr', 'share', 'icons', 'hicolor', '256x256', 'apps', `${PKG_NAME}.png`), pixmap)
  console.log('✅ Linux .desktop (actions + autostart) + hicolor icons')
  return {
    desktopRel: {
      cwd: path.relative(process.cwd(), applicationsDir) || '.',
      src: `${PKG_NAME}.desktop`,
      dest: '/usr/share/applications/',
    },
    autostartRel: {
      cwd: path.relative(process.cwd(), autostartDir) || '.',
      src: `${PKG_NAME}.desktop`,
      dest: '/etc/xdg/autostart/',
    },
    pixmapRel: {
      cwd: path.relative(process.cwd(), pixmapsDir) || '.',
      src: `${PKG_NAME}.png`,
      dest: '/usr/share/pixmaps/',
    },
    iconRels,
  }
}

async function packageLinux(linuxExeName) {
  const linuxExe = path.join(BUILD_DIR, linuxExeName)
  writeEnv(BUILD_DIR)
  writeReadme(BUILD_DIR)

  const pkgRoot = path.join(BUILD_DIR, 'linux-pkgroot')
  if (fs.existsSync(pkgRoot)) fs.rmSync(pkgRoot, { recursive: true, force: true })
  const optDir = path.join(pkgRoot, 'opt', PKG_NAME)
  const usrBinDir = path.join(pkgRoot, 'usr', 'bin')
  fs.mkdirSync(optDir, { recursive: true })
  fs.mkdirSync(usrBinDir, { recursive: true })
  fs.copyFileSync(linuxExe, path.join(optDir, PKG_NAME))
  fs.chmodSync(path.join(optDir, PKG_NAME), '755')
  fs.copyFileSync(path.join(BUILD_DIR, '.env'), path.join(optDir, '.env'))
  fs.copyFileSync(path.join(BUILD_DIR, 'README.txt'), path.join(optDir, 'README.txt'))

  const wrapper = `#!/bin/sh
cd /opt/${PKG_NAME} || exit 1
STATE_JSON="\${XDG_DATA_HOME:-\$HOME/.local/share}/pianosmith/state.json"
PREFERRED=5173
if [ -f "\$STATE_JSON" ] && command -v python3 >/dev/null 2>&1; then
  PREFERRED="\$(python3 -c 'import json,sys
try:
 p=json.load(open(sys.argv[1])).get("lastPort")
 print(int(p) if p else 5173)
except Exception:
 print(5173)' "\$STATE_JSON" 2>/dev/null || echo 5173)"
fi
if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi
PREFERRED=\${PORT:-\$PREFERRED}
find_port() {
  base="\$1"
  p=\$base
  end=\$((base + 29))
  while [ "\$p" -le "\$end" ]; do
    if curl -fsS --max-time 1 "http://127.0.0.1:\${p}/api/health" 2>/dev/null | grep -q pianosmith; then
      echo "\$p"
      return 0
    fi
    p=\$((p + 1))
  done
  return 1
}
./${PKG_NAME} "$@" &
PID=$!
READY=""
i=0
while [ "\$i" -lt 80 ]; do
  if READY=\$(find_port "\$PREFERRED"); then
    break
  fi
  if ! kill -0 "\$PID" 2>/dev/null; then
    READY=\$(find_port "\$PREFERRED") || exit 1
    break
  fi
  i=\$((i + 1))
  sleep 0.25
done
[ -n "\$READY" ] || exit 1
(command -v xdg-open >/dev/null && xdg-open "http://127.0.0.1:\${READY}/") >/dev/null 2>&1 || true
if kill -0 "\$PID" 2>/dev/null; then
  wait "\$PID"
fi
`
  fs.writeFileSync(path.join(usrBinDir, PKG_NAME), wrapper)
  fs.chmodSync(path.join(usrBinDir, PKG_NAME), '755')
  writeLinuxOpenHelper(usrBinDir)

  const linuxScriptsDir = path.join(__dirname, 'linux')
  const systemdUnitSrc = path.join(linuxScriptsDir, 'pianosmith.service')
  const systemdUnitDir = path.join(pkgRoot, 'lib', 'systemd', 'system')
  fs.mkdirSync(systemdUnitDir, { recursive: true })
  fs.copyFileSync(systemdUnitSrc, path.join(systemdUnitDir, 'pianosmith.service'))

  const linuxIcons = writeLinuxDesktopAssets(pkgRoot)

  const homepage = 'https://github.com/flashboss/pianosmith'
  const maintainer = 'Luca Stancapiano <noreply@vige.it>'
  const shortDescription = 'Piano tutorials from audio, MIDI, or music links'
  const longLines = [
    'PianoSmith turns a music file, MIDI file, or shared music link into a',
    'falling-notes piano tutorial with hands on the keys.',
    '',
    'Installs under /opt/pianosmith with a systemd unit.',
    'Requires yt-dlp and ffmpeg on PATH for shared links.',
    '',
    `Docs: ${homepage}`,
  ]
  const debExtended = longLines.map((line, idx) => {
    const body = line === '' ? '.' : line
    return idx === 0 ? body : ` ${body}`
  }).join('\n')
  const rpmDescription = longLines.join('\n')

  try {
    const { Deboa } = require('deboa')
    const deboa = new Deboa({
      sourceDir: optDir,
      targetDir: BUILD_DIR,
      installationRoot: `opt/${PKG_NAME}`,
      controlFileOptions: {
        packageName: PKG_NAME,
        version,
        shortDescription,
        extendedDescription: debExtended,
        maintainer,
        homepage,
        section: 'sound',
        priority: 'optional',
        architecture: 'amd64',
        maintainerScripts: {
          postinst: path.join(linuxScriptsDir, 'postinst.sh'),
          prerm: path.join(linuxScriptsDir, 'prerm.sh'),
          postrm: path.join(linuxScriptsDir, 'postrm.sh'),
        },
      },
      modifyTarHeader: (header) => {
        if (header.name && header.name.endsWith(PKG_NAME) && !header.name.endsWith('.env')) {
          header.mode = parseInt('0755', 8)
        }
        return header
      },
      beforePackage: (dataFolderDestination) => {
        const usrBin = path.join(dataFolderDestination, 'usr', 'bin')
        fs.mkdirSync(usrBin, { recursive: true })
        fs.writeFileSync(path.join(usrBin, PKG_NAME), wrapper)
        fs.chmodSync(path.join(usrBin, PKG_NAME), '755')
        writeLinuxOpenHelper(usrBin)
        const unitDestDir = path.join(dataFolderDestination, 'lib', 'systemd', 'system')
        fs.mkdirSync(unitDestDir, { recursive: true })
        fs.copyFileSync(systemdUnitSrc, path.join(unitDestDir, 'pianosmith.service'))

        const shareSrc = path.join(pkgRoot, 'usr', 'share')
        const shareDest = path.join(dataFolderDestination, 'usr', 'share')
        if (fs.existsSync(shareSrc)) {
          fs.cpSync(shareSrc, shareDest, { recursive: true })
        }
        const autostartSrc = path.join(pkgRoot, 'etc', 'xdg', 'autostart')
        const autostartDest = path.join(dataFolderDestination, 'etc', 'xdg', 'autostart')
        if (fs.existsSync(autostartSrc)) {
          fs.cpSync(autostartSrc, autostartDest, { recursive: true })
        }
      },
    })
    await deboa.package()
    console.log(`✅ ${PKG_NAME}_${version}_amd64.deb`)
  } catch (error) {
    console.log('⚠️  .deb failed:', error.message)
  }

  try {
    const cpRpm = require('child_process')
    if (!cpRpm.exec.__pianosmithLinuxTarget) {
      const origExecRpm = cpRpm.exec.bind(cpRpm)
      cpRpm.exec = (cmd, opts, cb) => {
        if (typeof opts === 'function') {
          cb = opts
          opts = {}
        }
        if (typeof cmd === 'string' && /\brpmbuild\b/.test(cmd) && !/--target\b/.test(cmd)) {
          cmd = cmd.replace(/\brpmbuild\b/, 'rpmbuild --target x86_64-linux')
        }
        return origExecRpm(cmd, opts, cb)
      }
      cpRpm.exec.__pianosmithLinuxTarget = true
    }
    const buildRpm = require('rpm-builder')
    const optDirRel = path.relative(process.cwd(), optDir) || '.'
    const usrBinDirRel = path.relative(process.cwd(), usrBinDir) || '.'
    const systemdUnitDirRel = path.relative(process.cwd(), systemdUnitDir) || '.'
    const rpmOutName = `${PKG_NAME}-${version}-1.x86_64.rpm`
    const rpmFiles = [
      { cwd: optDirRel, src: PKG_NAME, dest: `/opt/${PKG_NAME}/` },
      { cwd: optDirRel, src: '.env', dest: `/opt/${PKG_NAME}/` },
      { cwd: optDirRel, src: 'README.txt', dest: `/opt/${PKG_NAME}/` },
      { cwd: usrBinDirRel, src: PKG_NAME, dest: '/usr/bin/' },
      { cwd: usrBinDirRel, src: `${PKG_NAME}-open`, dest: '/usr/bin/' },
      {
        cwd: systemdUnitDirRel,
        src: 'pianosmith.service',
        dest: '/lib/systemd/system/',
      },
    ]
    if (linuxIcons.desktopRel) rpmFiles.push(linuxIcons.desktopRel)
    if (linuxIcons.autostartRel) rpmFiles.push(linuxIcons.autostartRel)
    if (linuxIcons.pixmapRel) rpmFiles.push(linuxIcons.pixmapRel)
    for (const rel of linuxIcons.iconRels || []) rpmFiles.push(rel)

    await new Promise((resolve, reject) => {
      buildRpm(
        {
          name: PKG_NAME,
          version,
          release: '1',
          buildArch: 'x86_64',
          summary: shortDescription,
          description: rpmDescription,
          license: 'MIT',
          vendor: 'PianoSmith',
          packager: maintainer,
          group: 'Applications/Multimedia',
          url: homepage,
          rpmDest: BUILD_DIR,
          tempDir: path.join(BUILD_DIR, 'rpm-work'),
          verbose: false,
          files: rpmFiles,
          // Keep in sync with scripts/linux/postinst.sh (deb + rpm).
          postInstallScript: fs
            .readFileSync(path.join(linuxScriptsDir, 'postinst.sh'), 'utf8')
            .replace(/^#!.*\n/, '')
            .replace(/^set -e\n/m, '')
            .replace(/\nexit 0\s*$/m, '')
            .split('\n'),
          preUninstallScript: [
            'if command -v systemctl >/dev/null 2>&1; then',
            '  systemctl stop pianosmith.service >/dev/null 2>&1 || true',
            '  if [ "$1" = "0" ]; then',
            '    systemctl disable pianosmith.service >/dev/null 2>&1 || true',
            '  fi',
            'fi',
          ],
          postUninstallScript: [
            'if command -v systemctl >/dev/null 2>&1; then',
            '  systemctl daemon-reload >/dev/null 2>&1 || true',
            'fi',
          ],
        },
        (err, rpmPath) => (err ? reject(err) : resolve(rpmPath)),
      )
    })
    console.log(`✅ ${rpmOutName}`)
  } catch (error) {
    console.log('⚠️  .rpm skipped (need rpmbuild, e.g. brew install rpm):', error.message)
  }

  if (fs.existsSync(pkgRoot)) fs.rmSync(pkgRoot, { recursive: true, force: true })
}

function keepOnlyFinalArtifacts() {
  const keep = [
    /\.pkg$/,
    /^pianosmith_.*_amd64\.deb$/,
    /^pianosmith-.*\.x86_64\.rpm$/,
    /^PianoSmith-.*-win-x64\.zip$/,
    /^PianoSmith-.*-win-x64\.msix$/,
    /^PianoSmith-.*\.cer$/,
    /^PianoSmith-.*\.wgt$/,
    /^PianoSmith-.*\.aab$/,
  ]
  for (const name of fs.readdirSync(BUILD_DIR)) {
    if (keep.some((re) => re.test(name))) continue
    const full = path.join(BUILD_DIR, name)
    try {
      if (fs.statSync(full).isDirectory()) fs.rmSync(full, { recursive: true, force: true })
      else fs.unlinkSync(full)
    } catch {
      /* ignore */
    }
  }
  console.log('\n✅ build/ contains only final packages.')
}

/** Recompile only the Swift Dock/menu launcher (no full pkg rebuild). */
function updateMacLauncherOnly(outPath) {
  if (process.platform !== 'darwin') {
    throw new Error('Swift launcher rebuild is only supported on macOS')
  }
  fs.mkdirSync(BUILD_DIR, { recursive: true })
  const target = outPath || path.join(BUILD_DIR, 'PianoSmith-launcher')
  if (!writeSwiftMacLauncher(target)) {
    throw new Error('Swift launcher compile failed')
  }
  console.log(`✅ ${target}`)
  return target
}

async function main() {
  if (process.argv.includes('--update-mac-launcher')) {
    const idx = process.argv.indexOf('--update-mac-launcher')
    const out = process.argv[idx + 1] && !process.argv[idx + 1].startsWith('-')
      ? process.argv[idx + 1]
      : undefined
    updateMacLauncherOnly(out)
    return
  }

  ensureDist()
  cleanBuildDir()
  runPkg()

  const macArm = findBuilt(['pianosmith-macos-arm64', 'pianosmith-node18-macos-arm64'])
  const macX64 = findBuilt(['pianosmith-macos-x64', 'pianosmith-node18-macos-x64'])
  const linux = findBuilt(['pianosmith-linux-x64', 'pianosmith-node18-linux-x64'])
  const win = findBuilt([
    'pianosmith-win-x64.exe',
    'pianosmith-node18-win-x64.exe',
    'pianosmith.exe',
  ])

  console.log('Build outputs:', fs.readdirSync(BUILD_DIR).join(', '))

  if (macArm || macX64) {
    console.log('\nPackaging macOS…')
    if (macX64) {
      const app = createMacApp(macX64.full)
      createMacPkg(app, 'x64')
    }
    if (macArm) {
      const app = createMacApp(macArm.full)
      createMacPkg(app, 'arm64')
    }
    // Final pass: both pkgs, using the last built .app icon or the source PNG.
    const appIcns = path.join(BUILD_DIR, APP_BUNDLE, 'Contents', 'Resources', 'AppIcon.icns')
    const iconSource = fs.existsSync(appIcns) ? appIcns : resolveIconPng()
    stampAllMacPkgFinderIcons(iconSource)
  }

  if (linux) {
    console.log('\nPackaging Linux…')
    await packageLinux(linux.name)
  }

  if (win) {
    console.log('\nPackaging Windows…')
    try {
      await packageWindows(win.name)
    } catch (error) {
      console.log('⚠️  Windows zip failed:', error.message)
    }
    try {
      const { buildWindowsMsix } = require('./windows-msix/build.cjs')
      buildWindowsMsix({ ensurePkg: false })
    } catch (error) {
      console.log('⚠️  Windows MSIX skipped:', error.message || error)
    }
  }

  keepOnlyFinalArtifacts()
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
