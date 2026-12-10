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

/**
 * Attach a custom Finder icon (resource fork). osascript's exit code is always 0 —
 * we must check the script result and verify the resource fork was written.
 * Note: GitHub / most browsers strip xattrs on download, so release .pkg files may
 * still look generic online; the installed .app keeps AppIcon.icns either way.
 */
function setFinderIcon(targetPath, imagePath) {
  if (process.platform !== 'darwin' || !fs.existsSync(targetPath) || !fs.existsSync(imagePath)) {
    return false
  }

  const img = escapeAppleScriptString(imagePath)
  const target = escapeAppleScriptString(targetPath)
  const script = `
use framework "AppKit"
use framework "Foundation"
set img to current application's NSImage's alloc()'s initWithContentsOfFile:"${img}"
if img is missing value then
  return "FAIL_LOAD"
end if
set ok to current application's NSWorkspace's sharedWorkspace()'s setIcon:img forFile:"${target}" options:0
if (ok as boolean) then
  return "OK"
end if
return "FAIL_SET"
`
  const result = spawnSync('osascript', ['-e', script], { encoding: 'utf8' })
  const out = String(result.stdout || '').trim()
  if (out !== 'OK') {
    // Fallback: Swift (more reliable than AppleScript bridge for some package files).
    const swift = `
import AppKit
let imgPath = CommandLine.arguments[1]
let filePath = CommandLine.arguments[2]
guard let image = NSImage(contentsOfFile: imgPath) else {
  fputs("FAIL_LOAD\\n", stderr)
  exit(2)
}
let ok = NSWorkspace.shared.setIcon(image, forFile: filePath, options: [])
print(ok ? "OK" : "FAIL_SET")
exit(ok ? 0 : 3)
`
    const swiftFile = path.join(BUILD_DIR, `_seticon_${process.pid}.swift`)
    const binFile = path.join(BUILD_DIR, `_seticon_${process.pid}`)
    try {
      fs.mkdirSync(BUILD_DIR, { recursive: true })
      fs.writeFileSync(swiftFile, swift)
      const compile = spawnSync('swiftc', ['-O', '-framework', 'AppKit', '-o', binFile, swiftFile], {
        encoding: 'utf8',
      })
      if (compile.status === 0) {
        const run = spawnSync(binFile, [imagePath, targetPath], { encoding: 'utf8' })
        if (String(run.stdout || '').trim() !== 'OK') return false
      } else {
        return false
      }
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

  // Give Finder a moment, then confirm icon data landed in the resource fork.
  spawnSync('touch', [targetPath])
  const bytes = resourceForkBytes(targetPath)
  return bytes > 1024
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
PREFERRED=5173
if [ -f "${dollar}{RESOURCES}/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "${dollar}{RESOURCES}/.env"
  set +a
fi
PREFERRED="${dollar}{PORT:-5173}"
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

open "http://127.0.0.1:${dollar}{READY}" >/dev/null 2>&1 || true
if kill -0 "${dollar}{PID}" 2>/dev/null; then
  wait "${dollar}{PID}"
fi
`
  fs.writeFileSync(launcherPath, script)
  fs.chmodSync(launcherPath, '755')
}

function writeSwiftMacLauncher(launcherPath) {
  const swiftSource = `import Cocoa
import Foundation

class AppDelegate: NSObject, NSApplicationDelegate {
    var serverProcess: Process?
    let preferredPort = 5173

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)

        let bundlePath = Bundle.main.bundlePath
        let macosPath = (bundlePath as NSString).appendingPathComponent("Contents/MacOS")
        let resourcesPath = (bundlePath as NSString).appendingPathComponent("Contents/Resources")
        let executablePath = (macosPath as NSString).appendingPathComponent("${APP_NAME}_original")

        guard FileManager.default.fileExists(atPath: executablePath) else {
            showAlert("Could not find server executable:\\n\\(executablePath)")
            NSApp.terminate(nil)
            return
        }

        try? FileManager.default.setAttributes(
            [.posixPermissions: 0o755],
            ofItemAtPath: executablePath
        )

        let logDir = (NSHomeDirectory() as NSString)
            .appendingPathComponent("Library/Logs/PianoSmith")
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
            showAlert("Could not start the PianoSmith server:\\n\\(error.localizedDescription)")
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
                guard let port = found else {
                    if process.isRunning { process.terminate() }
                    var detail = "See ~/Library/Logs/PianoSmith/server.log"
                    if let logData = try? Data(contentsOf: URL(fileURLWithPath: (NSHomeDirectory() as NSString).appendingPathComponent("Library/Logs/PianoSmith/server.log"))),
                       let logText = String(data: logData, encoding: .utf8) {
                        let tail = logText.split(whereSeparator: \\.isNewline).suffix(8).joined(separator: "\\n")
                        if !tail.isEmpty { detail = tail }
                    }
                    self.showAlert("The PianoSmith server did not become ready.\\n\\n\\(detail)")
                    NSApp.terminate(nil)
                    return
                }
                NSWorkspace.shared.open(URL(string: "http://127.0.0.1:\\(port)")!)
                if !process.isRunning {
                    NSApp.terminate(nil)
                }
            }
        }
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if let process = serverProcess, process.isRunning {
            process.terminate()
            process.waitUntilExit()
        }
        return .terminateNow
    }

    func waitForPianoSmith(preferred: Int, timeoutSeconds: TimeInterval) -> Int? {
        let deadline = Date().addingTimeInterval(timeoutSeconds)
        while Date() < deadline {
            if let port = findPianoSmithPort(from: preferred) {
                return port
            }
            if let process = serverProcess, !process.isRunning {
                return findPianoSmithPort(from: preferred)
            }
            Thread.sleep(forTimeInterval: 0.25)
        }
        return findPianoSmithPort(from: preferred)
    }

    func findPianoSmithPort(from preferred: Int) -> Int? {
        for port in preferred..<(preferred + 30) {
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

    func showAlert(_ message: String) {
        let alert = NSAlert()
        alert.messageText = "PianoSmith"
        alert.informativeText = message
        alert.alertStyle = .critical
        alert.runModal()
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate

let menubar = NSMenu()
let appMenuItem = NSMenuItem()
menubar.addItem(appMenuItem)
let appMenu = NSMenu()
appMenu.addItem(
    withTitle: "Quit PianoSmith",
    action: #selector(NSApplication.terminate(_:)),
    keyEquivalent: "q"
)
appMenuItem.submenu = appMenu
app.mainMenu = menubar

app.run()
`
  const swiftPath = path.join(BUILD_DIR, 'pianosmith-wrapper.swift')
  fs.writeFileSync(swiftPath, swiftSource)
  try {
    execSync(`swiftc -O -framework AppKit -o "${launcherPath}" "${swiftPath}"`, {
      stdio: 'pipe',
      cwd: BUILD_DIR,
    })
    fs.chmodSync(launcherPath, '755')
    fs.unlinkSync(swiftPath)
    console.log('✅ Swift macOS launcher (starts server, then opens browser)')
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
</dict>
</plist>
`
  fs.writeFileSync(path.join(contents, 'Info.plist'), infoPlist)
  fs.writeFileSync(path.join(contents, 'PkgInfo'), 'APPL????')
  writeEnv(resources)
  writeReadme(resources)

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
APP_PATH="/Applications/${APP_BUNDLE}"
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

  // productbuild → branded Installer UI (welcome + logo). Final .pkg icon stamped afterwards.
  const distDir = path.join(BUILD_DIR, `pkgdist-${arch}`)
  if (fs.existsSync(distDir)) fs.rmSync(distDir, { recursive: true, force: true })
  fs.mkdirSync(distDir, { recursive: true })
  const png = resolveIconPng()
  const welcomeLogo = path.join(distDir, 'logo.png')
  if (png) {
    execSync(`sips -z 180 180 "${png}" --out "${welcomeLogo}"`, { stdio: 'pipe' })
  }
  fs.writeFileSync(
    path.join(distDir, 'welcome.html'),
    `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><style>
body{font-family:-apple-system,BlinkMacSystemFont,sans-serif;margin:28px;color:#111}
h1{font-size:22px;margin:0 0 8px}
p{font-size:13px;line-height:1.45;margin:0 0 10px;color:#333}
.logo{width:72px;height:72px;margin-bottom:14px}
</style></head>
<body>
${png ? '<img class="logo" src="logo.png" alt="PianoSmith" />' : ''}
<h1>PianoSmith ${version}</h1>
<p>Installs PianoSmith into Applications. After setup, open the app — it starts the local server and opens your browser.</p>
<p>Requires yt-dlp and ffmpeg on PATH for YouTube / music links. Audio and MIDI files work without them.</p>
</body></html>
`,
  )
  const hostArch = arch === 'arm64' ? 'arm64' : 'x86_64'
  const distribution = `<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="2">
  <title>PianoSmith</title>
  <organization>it.vige</organization>
  <domains enable_anywhere="false" enable_currentUserHome="false" enable_localSystem="true"/>
  <options customize="never" require-scripts="false" hostArchitectures="${hostArch}"/>
  <welcome file="welcome.html" mime-type="text/html"/>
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

  const iconSource = png || path.join(appInPkg, 'Contents', 'Resources', 'AppIcon.icns')
  if (setFinderIcon(pkgPath, iconSource)) {
    console.log(`✅ Finder icon on ${pkgName}`)
  } else {
    console.log(
      `⚠️  Could not stamp Finder icon on ${pkgName} (Installer UI is still branded; .app icon installs correctly)`,
    )
  }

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
  const zipName = `${APP_NAME}-${version}-win-x64.zip`
  const zipPath = path.join(BUILD_DIR, zipName)
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath)
  execSync(`zip -qr "${zipPath}" .`, { cwd: stage, stdio: 'inherit' })
  fs.rmSync(stage, { recursive: true, force: true })
  console.log(`✅ ${zipName}`)
}

function writeLinuxDesktopAssets(pkgRoot) {
  const png = resolveIconPng()
  const applicationsDir = path.join(pkgRoot, 'usr', 'share', 'applications')
  const pixmapsDir = path.join(pkgRoot, 'usr', 'share', 'pixmaps')
  fs.mkdirSync(applicationsDir, { recursive: true })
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
`
  fs.writeFileSync(path.join(applicationsDir, `${PKG_NAME}.desktop`), desktop)

  if (!png) {
    console.log('⚠️  No PNG for Linux icons')
    return { desktopRel: null, iconRels: [] }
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
  console.log('✅ Linux .desktop + hicolor icons')
  return {
    desktopRel: {
      cwd: path.relative(process.cwd(), applicationsDir) || '.',
      src: `${PKG_NAME}.desktop`,
      dest: '/usr/share/applications/',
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
PREFERRED=5173
if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi
PREFERRED=\${PORT:-5173}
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
        const unitDestDir = path.join(dataFolderDestination, 'lib', 'systemd', 'system')
        fs.mkdirSync(unitDestDir, { recursive: true })
        fs.copyFileSync(systemdUnitSrc, path.join(unitDestDir, 'pianosmith.service'))

        const shareSrc = path.join(pkgRoot, 'usr', 'share')
        const shareDest = path.join(dataFolderDestination, 'usr', 'share')
        if (fs.existsSync(shareSrc)) {
          fs.cpSync(shareSrc, shareDest, { recursive: true })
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
      {
        cwd: systemdUnitDirRel,
        src: 'pianosmith.service',
        dest: '/lib/systemd/system/',
      },
    ]
    if (linuxIcons.desktopRel) rpmFiles.push(linuxIcons.desktopRel)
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
          postInstallScript: [
            'if command -v systemctl >/dev/null 2>&1; then',
            '  systemctl daemon-reload >/dev/null 2>&1 || true',
            '  systemctl enable pianosmith.service >/dev/null 2>&1 || true',
            '  systemctl start pianosmith.service >/dev/null 2>&1 || true',
            'fi',
            'if command -v update-desktop-database >/dev/null 2>&1; then',
            '  update-desktop-database -q /usr/share/applications >/dev/null 2>&1 || true',
            'fi',
            'if command -v gtk-update-icon-cache >/dev/null 2>&1; then',
            '  gtk-update-icon-cache -f -t /usr/share/icons/hicolor >/dev/null 2>&1 || true',
            'fi',
          ],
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

async function main() {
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
