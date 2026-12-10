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
const { execSync } = require('child_process')

const ROOT = path.join(__dirname, '..')
const BUILD_DIR = path.join(ROOT, 'build')
const APP_NAME = 'PianoSmith'
const APP_BUNDLE = `${APP_NAME}.app`
const BUNDLE_ID = 'it.vige.pianosmith'
const PKG_NAME = 'pianosmith'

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

function runPkg() {
  console.log('Creating executables (macOS arm64/x64, Linux x64, Windows x64)…')
  execSync(
    'npx pkg . --targets node18-macos-arm64,node18-macos-x64,node18-linux-x64,node18-win-x64 --out-path build',
    { cwd: ROOT, stdio: 'inherit' },
  )
}

function writeReadme(destDir) {
  const text = `PianoSmith ${version}

Start the app, then open http://localhost:5173 in your browser
(or use the LAN address printed in the terminal for TV/phone).

Requires yt-dlp and ffmpeg on PATH for YouTube / music links.
Audio and MIDI files work without them.

https://github.com/flashboss/pianosmith
`
  fs.writeFileSync(path.join(destDir, 'README.txt'), text)
}

function writeEnv(destDir) {
  fs.writeFileSync(path.join(destDir, '.env'), `# PianoSmith ${version}\nPORT=5173\nNODE_ENV=production\n`)
}

function makeMacIcon(resourcesPath) {
  const png = path.join(ROOT, 'public', 'icon-512.png')
  const icnsPath = path.join(resourcesPath, 'AppIcon.icns')
  if (!fs.existsSync(png) || process.platform !== 'darwin') return false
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
  return fs.existsSync(icnsPath)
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

  const wrapper = `#!/bin/bash
DIR="$(cd "$(dirname "$0")" && pwd)"
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
export NODE_ENV=production
"$DIR/${APP_NAME}_original" &
PID=$!
sleep 1
open "http://localhost:5173" >/dev/null 2>&1 || true
wait $PID
`
  const launcher = path.join(macos, APP_NAME)
  fs.writeFileSync(launcher, wrapper)
  fs.chmodSync(launcher, '755')

  const hasIcon = makeMacIcon(resources)
  const infoPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key><string>en</string>
  <key>CFBundleExecutable</key><string>${APP_NAME}</string>
  ${hasIcon ? '<key>CFBundleIconFile</key><string>AppIcon</string>' : ''}
  <key>CFBundleIdentifier</key><string>${BUNDLE_ID}</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleName</key><string>${APP_NAME}</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${version}</string>
  <key>CFBundleVersion</key><string>${version}</string>
  <key>LSMinimumSystemVersion</key><string>10.15</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
`
  fs.writeFileSync(path.join(contents, 'Info.plist'), infoPlist)
  fs.writeFileSync(path.join(contents, 'PkgInfo'), 'APPL????')
  writeEnv(resources)
  writeReadme(resources)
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

  const scriptsDir = path.join(BUILD_DIR, `pkgscripts-${arch}`)
  if (fs.existsSync(scriptsDir)) fs.rmSync(scriptsDir, { recursive: true, force: true })
  fs.mkdirSync(scriptsDir, { recursive: true })
  const postinstall = `#!/bin/bash
APP_PATH="/Applications/${APP_BUNDLE}"
if [ -d "$APP_PATH" ]; then
  find "$APP_PATH" -type d -exec chmod 755 {} \\;
  find "$APP_PATH" -type f -exec chmod 644 {} \\;
  chmod 755 "$APP_PATH/Contents/MacOS/${APP_NAME}" 2>/dev/null || true
  chmod 755 "$APP_PATH/Contents/MacOS/${APP_NAME}_original" 2>/dev/null || true
fi
exit 0
`
  const postinstallPath = path.join(scriptsDir, 'postinstall')
  fs.writeFileSync(postinstallPath, postinstall)
  fs.chmodSync(postinstallPath, '755')

  execSync(
    `pkgbuild --root "${pkgRoot}" --scripts "${scriptsDir}" --identifier "${BUNDLE_ID}" --version "${version}" --install-location / "${pkgPath}"`,
    { stdio: 'inherit' },
  )
  fs.rmSync(pkgRoot, { recursive: true, force: true })
  fs.rmSync(scriptsDir, { recursive: true, force: true })
  console.log(`✅ ${pkgName}`)
  return pkgPath
}

function packageWindows(winExeName) {
  const stage = path.join(BUILD_DIR, 'win-stage')
  if (fs.existsSync(stage)) fs.rmSync(stage, { recursive: true, force: true })
  fs.mkdirSync(stage, { recursive: true })
  fs.copyFileSync(path.join(BUILD_DIR, winExeName), path.join(stage, `${APP_NAME}.exe`))
  writeEnv(stage)
  writeReadme(stage)
  const zipName = `${APP_NAME}-${version}-win-x64.zip`
  const zipPath = path.join(BUILD_DIR, zipName)
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath)
  execSync(`zip -qr "${zipPath}" .`, { cwd: stage, stdio: 'inherit' })
  fs.rmSync(stage, { recursive: true, force: true })
  console.log(`✅ ${zipName}`)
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
cd /opt/${PKG_NAME} && exec ./${PKG_NAME} "$@"
`
  fs.writeFileSync(path.join(usrBinDir, PKG_NAME), wrapper)
  fs.chmodSync(path.join(usrBinDir, PKG_NAME), '755')

  const linuxScriptsDir = path.join(__dirname, 'linux')
  const systemdUnitSrc = path.join(linuxScriptsDir, 'pianosmith.service')
  const systemdUnitDir = path.join(pkgRoot, 'lib', 'systemd', 'system')
  fs.mkdirSync(systemdUnitDir, { recursive: true })
  fs.copyFileSync(systemdUnitSrc, path.join(systemdUnitDir, 'pianosmith.service'))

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
          files: [
            { cwd: optDirRel, src: PKG_NAME, dest: `/opt/${PKG_NAME}/` },
            { cwd: optDirRel, src: '.env', dest: `/opt/${PKG_NAME}/` },
            { cwd: optDirRel, src: 'README.txt', dest: `/opt/${PKG_NAME}/` },
            { cwd: usrBinDirRel, src: PKG_NAME, dest: '/usr/bin/' },
            {
              cwd: systemdUnitDirRel,
              src: 'pianosmith.service',
              dest: '/lib/systemd/system/',
            },
          ],
          postInstallScript: [
            'if command -v systemctl >/dev/null 2>&1; then',
            '  systemctl daemon-reload >/dev/null 2>&1 || true',
            '  systemctl enable pianosmith.service >/dev/null 2>&1 || true',
            '  systemctl start pianosmith.service >/dev/null 2>&1 || true',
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
  const win = findBuilt(['pianosmith-win-x64.exe', 'pianosmith-node18-win-x64.exe'])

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
      packageWindows(win.name)
    } catch (error) {
      console.log('⚠️  Windows zip failed:', error.message)
    }
  }

  keepOnlyFinalArtifacts()
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
