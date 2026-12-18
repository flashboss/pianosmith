#!/usr/bin/env node
/**
 * Build Capacitor Android release artifacts (.aab for Play + .apk for sideload).
 *
 * Usage:
 *   npm run android:aab
 *   npm run android:aab -- --out=build/PianoSmith-1.0.16.aab
 *   npm run android:aab -- --skip-build   # reuse existing dist/; still runs cap sync
 *   npm run android:aab -- --skip-sync    # skip build + cap sync (android/ already synced)
 *
 * Also writes build/PianoSmith-<version>.apk (same signing as the AAB).
 *
 * Signing (first match wins):
 *   - android/keystore.properties (storeFile, storePassword, keyAlias, keyPassword)
 *   - android-twa/android.keystore + android-twa/.keystore-password (legacy; copied into properties)
 *   - env ANDROID_KEYSTORE_PATH, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  readdirSync,
} from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { homedir } from 'node:os'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const androidDir = join(root, 'android')
const appGradlePath = join(androidDir, 'app', 'build.gradle')
const keystorePropsPath = join(androidDir, 'keystore.properties')
const packageJson = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

function argValue(name, fallback) {
  const prefix = `--${name}=`
  const hit = process.argv.find((a) => a.startsWith(prefix))
  if (hit) return hit.slice(prefix.length)
  const idx = process.argv.indexOf(`--${name}`)
  if (idx >= 0 && process.argv[idx + 1] && !process.argv[idx + 1].startsWith('--')) {
    return process.argv[idx + 1]
  }
  return fallback
}

function hasFlag(name) {
  return process.argv.includes(`--${name}`)
}

function runOrDie(cmd, args, opts = {}) {
  console.log(`$ ${cmd} ${args.join(' ')}`)
  const res = spawnSync(cmd, args, {
    encoding: 'utf8',
    stdio: 'inherit',
    ...opts,
  })
  if (res.status !== 0) process.exit(res.status ?? 1)
  return res
}

function parseSemverToVersionCode(version) {
  const m = String(version || '0.0.0').match(/^(\d+)\.(\d+)\.(\d+)/)
  if (!m) return 1
  return Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3])
}

function isJdk17Home(home) {
  if (!home || !existsSync(join(home, 'bin', 'java'))) return false
  const ver = spawnSync(join(home, 'bin', 'java'), ['-version'], { encoding: 'utf8' })
  const text = `${ver.stderr || ''}${ver.stdout || ''}`
  return /version "17[.\"]/.test(text) || /openjdk version "17/.test(text)
}

function findJdk17Home() {
  const candidates = []
  if (process.env.JAVA_HOME) candidates.push(process.env.JAVA_HOME)

  const javaHome17 = spawnSync('/usr/libexec/java_home', ['-v', '17'], { encoding: 'utf8' })
  if (javaHome17.status === 0 && javaHome17.stdout?.trim()) {
    candidates.push(javaHome17.stdout.trim())
  }

  const brew = spawnSync('brew', ['--prefix', 'openjdk@17'], { encoding: 'utf8' })
  if (brew.status === 0 && brew.stdout?.trim()) {
    const base = brew.stdout.trim()
    candidates.push(join(base, 'libexec/openjdk.jdk/Contents/Home'))
    candidates.push(base)
  }
  candidates.push(
    '/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home',
    '/usr/local/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home',
    '/Library/Java/JavaVirtualMachines/jdk-17.0.1.jdk/Contents/Home',
    '/Library/Java/JavaVirtualMachines/temurin-17.jdk/Contents/Home',
  )

  // Scan JVMs folder for any 17.x install.
  const jvmRoot = '/Library/Java/JavaVirtualMachines'
  if (existsSync(jvmRoot)) {
    for (const name of readdirSync(jvmRoot)) {
      if (!/17/.test(name)) continue
      candidates.push(join(jvmRoot, name, 'Contents/Home'))
    }
  }

  for (const home of candidates) {
    if (isJdk17Home(home)) return home
  }
  return null
}

function looksLikeAndroidSdk(dir) {
  if (!dir || !existsSync(dir)) return false
  // A usable SDK has platforms and/or build-tools (adb alone is not enough).
  return (
    existsSync(join(dir, 'platforms')) ||
    existsSync(join(dir, 'build-tools')) ||
    existsSync(join(dir, 'cmdline-tools'))
  )
}

function findAndroidSdkHome() {
  const fromEnv = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT].filter(Boolean)
  const candidates = [
    ...fromEnv,
    join(homedir(), 'Library/Android/sdk'),
    join(homedir(), 'Android/Sdk'),
    // Homebrew cask android-commandlinetools default root (not a formula — brew --prefix fails).
    '/opt/homebrew/share/android-commandlinetools',
    '/usr/local/share/android-commandlinetools',
    '/usr/local/share/android-sdk',
    '/opt/android-sdk',
  ]
  // If sdkmanager is on PATH (Homebrew shim), resolve the SDK root next to cmdline-tools.
  const whichSdk = spawnSync('which', ['sdkmanager'], { encoding: 'utf8' })
  const sdkmanagerBin = whichSdk.stdout?.trim()
  if (whichSdk.status === 0 && sdkmanagerBin) {
    try {
      const real = spawnSync('realpath', [sdkmanagerBin], { encoding: 'utf8' })
      const realPath = (real.status === 0 ? real.stdout : sdkmanagerBin)?.trim()
      // .../cmdline-tools/latest/bin/sdkmanager → SDK root two or three levels up.
      if (realPath) {
        let dir = dirname(realPath) // bin
        dir = dirname(dir) // latest or cmdline-tools
        if (dir.endsWith('/latest') || dir.endsWith('\\latest')) dir = dirname(dir)
        if (dir.endsWith('/cmdline-tools') || dir.endsWith('\\cmdline-tools')) {
          candidates.push(dirname(dir))
        }
      }
    } catch {
      /* ignore */
    }
  }
  for (const dir of candidates) {
    if (looksLikeAndroidSdk(dir)) return dir
  }
  return null
}

function ensureAndroidLocalProperties(sdkHome) {
  const localProps = join(androidDir, 'local.properties')
  // Escape for properties file on Windows-ish paths; on mac keep as-is with forward slashes.
  const sdkDir = sdkHome.replace(/\\/g, '/')
  writeFileSync(localProps, `sdk.dir=${sdkDir}\n`)
  console.log(`Wrote android/local.properties → sdk.dir=${sdkDir}`)
}

function syncAppVersion(version) {
  let gradle = readFileSync(appGradlePath, 'utf8')
  const code = parseSemverToVersionCode(version)
  if (!/versionCode\s+\d+/.test(gradle) || !/versionName\s+"[^"]*"/.test(gradle)) {
    throw new Error('android/app/build.gradle is missing versionCode/versionName')
  }
  gradle = gradle
    .replace(/versionCode\s+\d+/, `versionCode ${code}`)
    .replace(/versionName\s+"[^"]*"/, `versionName "${version}"`)
  writeFileSync(appGradlePath, gradle)
  console.log(`Synced Android versionName=${version} versionCode=${code}`)
}

function writeKeystoreProperties(signing) {
  const storeRel = relative(androidDir, signing.storeFile).replace(/\\/g, '/')
  const body = [
    `storeFile=${storeRel}`,
    `storePassword=${signing.storePassword}`,
    `keyAlias=${signing.keyAlias}`,
    `keyPassword=${signing.keyPassword}`,
    '',
  ].join('\n')
  writeFileSync(keystorePropsPath, body)
  console.log(`Wrote ${relative(root, keystorePropsPath)} (from ${signing.source})`)
}

function resolveSigning() {
  if (existsSync(keystorePropsPath) && !hasFlag('refresh-keystore-props')) {
    return { source: keystorePropsPath, alreadyConfigured: true }
  }

  const envPath = process.env.ANDROID_KEYSTORE_PATH
  if (envPath && existsSync(envPath)) {
    return {
      storeFile: resolve(envPath),
      storePassword: process.env.ANDROID_KEYSTORE_PASSWORD || '',
      keyAlias: process.env.ANDROID_KEY_ALIAS || 'android',
      keyPassword: process.env.ANDROID_KEY_PASSWORD || process.env.ANDROID_KEYSTORE_PASSWORD || '',
      source: 'env',
    }
  }

  const legacyStore = join(root, 'android-twa', 'android.keystore')
  const legacyPassFile = join(root, 'android-twa', '.keystore-password')
  if (existsSync(legacyStore) && existsSync(legacyPassFile)) {
    const password = readFileSync(legacyPassFile, 'utf8').trim()
    return {
      storeFile: legacyStore,
      storePassword: password,
      keyAlias: 'android',
      keyPassword: password,
      source: 'android-twa (legacy)',
    }
  }

  return null
}

function findBuiltArtifact(outDir, preferredName, ext) {
  const preferred = join(outDir, preferredName)
  if (existsSync(preferred)) return preferred
  if (!existsSync(outDir)) return null
  for (const name of readdirSync(outDir)) {
    if (name.endsWith(ext)) return join(outDir, name)
  }
  return null
}

function findBuiltAab() {
  return findBuiltArtifact(
    join(androidDir, 'app', 'build', 'outputs', 'bundle', 'release'),
    'app-release.aab',
    '.aab',
  )
}

function findBuiltApk() {
  // Prefer universal / plain release APK over split outputs.
  const apkDir = join(androidDir, 'app', 'build', 'outputs', 'apk', 'release')
  const preferredNames = ['app-release.apk', 'app-release-unsigned.apk']
  for (const name of preferredNames) {
    const p = join(apkDir, name)
    if (existsSync(p)) return p
  }
  return findBuiltArtifact(apkDir, 'app-release.apk', '.apk')
}

function main() {
  if (!existsSync(androidDir)) {
    console.error('Missing android/. Run: npm run android:add')
    process.exit(1)
  }

  const version = packageJson.version
  const outAab = resolve(argValue('out', join(root, 'build', `PianoSmith-${version}.aab`)))
  const outApk = resolve(
    argValue('out-apk', join(root, 'build', `PianoSmith-${version}.apk`)),
  )

  const jdk17 = findJdk17Home()
  const env = { ...process.env }
  if (jdk17) {
    env.JAVA_HOME = jdk17
    env.PATH = `${join(jdk17, 'bin')}${env.PATH ? `:${env.PATH}` : ''}`
    console.log(`Using JDK 17 at ${jdk17}`)
  } else {
    console.warn(
      'Warning: JDK 17 not found. Android Gradle often fails on newer JDKs. Install openjdk@17.',
    )
  }

  const sdkHome = findAndroidSdkHome()
  if (!sdkHome) {
    console.error(
      'Android SDK not found (ANDROID_HOME / ~/Library/Android/sdk).\n' +
        'adb alone is not enough — Gradle needs platforms + build-tools.\n\n' +
        'Install one of:\n' +
        '  1) Android Studio (recommended), then open the android/ project once, or\n' +
        '  2) brew install --cask android-commandlinetools\n' +
        '     then (Homebrew SDK root is usually /opt/homebrew/share/android-commandlinetools):\n' +
        '       export ANDROID_HOME="/opt/homebrew/share/android-commandlinetools"\n' +
        '       sdkmanager --sdk_root="$ANDROID_HOME" \\\n' +
        '         "platform-tools" "platforms;android-36" "build-tools;36.0.0"\n' +
        '       yes | sdkmanager --sdk_root="$ANDROID_HOME" --licenses\n',
    )
    process.exit(1)
  }
  env.ANDROID_HOME = sdkHome
  env.ANDROID_SDK_ROOT = sdkHome
  ensureAndroidLocalProperties(sdkHome)

  if (!hasFlag('skip-sync')) {
    if (!hasFlag('skip-build')) {
      runOrDie('npm', ['run', 'build'], { cwd: root, env })
    }
    runOrDie('npx', ['cap', 'sync', 'android'], { cwd: root, env })
  }

  syncAppVersion(version)

  const signing = resolveSigning()
  if (!signing) {
    console.error(
      'No Android signing key found.\n' +
        'Create android/keystore.properties, or set ANDROID_KEYSTORE_* env vars,\n' +
        'or keep android-twa/android.keystore + .keystore-password once to generate properties.',
    )
    process.exit(1)
  }
  if (!signing.alreadyConfigured) {
    writeKeystoreProperties(signing)
  }

  const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew'
  runOrDie(gradlew, ['bundleRelease', 'assembleRelease'], { cwd: androidDir, env })

  const aab = findBuiltAab()
  if (!aab) {
    console.error('Gradle finished but no .aab was found under android/app/build/outputs/bundle/release/')
    process.exit(1)
  }
  const apk = findBuiltApk()
  if (!apk) {
    console.error('Gradle finished but no .apk was found under android/app/build/outputs/apk/release/')
    process.exit(1)
  }

  mkdirSync(dirname(outAab), { recursive: true })
  mkdirSync(dirname(outApk), { recursive: true })
  copyFileSync(aab, outAab)
  copyFileSync(apk, outApk)
  const mappingSrc = join(androidDir, 'app', 'build', 'outputs', 'mapping', 'release', 'mapping.txt')
  const outMapping = join(dirname(outAab), `PianoSmith-${version}-mapping.txt`)
  if (existsSync(mappingSrc)) {
    copyFileSync(mappingSrc, outMapping)
  }
  console.log(`\n✅ Capacitor AAB → ${outAab}`)
  console.log(`✅ Capacitor APK → ${outApk}`)
  if (existsSync(outMapping)) console.log(`✅ R8 mapping → ${outMapping}`)
  console.log('  applicationId: it.vige.pianosmith')
  console.log('  APK: install/sideload on a phone. AAB: upload to Play Console.')
  console.log('  If Play asks for a deobfuscation file, upload the mapping.txt next to the AAB.')
  console.log('  Embeds local web UI (dist/), not the marketing site.')
}

main()
