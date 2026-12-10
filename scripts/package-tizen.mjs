#!/usr/bin/env node
/**
 * Package the Samsung Tizen TV widget as a .wgt (adapted from myhomegames-web).
 *
 * Prefers the Tizen Studio CLI (signed package). Falls back to an unsigned ZIP
 * of tizen-app/ when `tizen` is not on PATH.
 *
 * Usage:
 *   npm run tizen:package
 *   npm run tizen:package -- --out=build/PianoSmith-1.0.1.wgt
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const packageJson = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const version = packageJson.version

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

function run(cmd, args, opts = {}) {
  return spawnSync(cmd, args, {
    encoding: 'utf8',
    cwd: root,
    ...opts,
  })
}

function ensureTizenStudioPath() {
  const studio = process.env.TIZEN_STUDIO || join(process.env.HOME || '', 'tizen-studio')
  const bin = join(studio, 'tools', 'ide', 'bin')
  const tools = join(studio, 'tools')
  if (existsSync(bin)) {
    process.env.PATH = `${bin}:${tools}:${process.env.PATH || ''}`
  }
}

function ensureStaged() {
  if (!existsSync(join(root, 'tizen-app', 'config.xml'))) {
    console.log('Building and staging Tizen app…')
    const build = run('npm', ['run', 'build'], { stdio: 'inherit' })
    if (build.status !== 0) process.exit(build.status ?? 1)
  }
  if (!existsSync(join(root, 'tizen-app', 'config.xml'))) {
    console.error('tizen-app/ missing after build')
    process.exit(1)
  }
}

function packageWithTizenCli(outPath) {
  ensureTizenStudioPath()
  const probe = run('tizen', ['version'])
  if (probe.status !== 0) return null

  const tizenApp = join(root, 'tizen-app')
  for (const name of readdirSync(tizenApp)) {
    if (name.endsWith('.wgt')) rmSync(join(tizenApp, name), { force: true })
  }

  console.log('Packaging with Tizen CLI…')
  const packed = run('tizen', ['package', '-t', 'wgt', '--', '.'], {
    cwd: tizenApp,
    stdio: 'inherit',
  })
  if (packed.status !== 0) {
    console.error('tizen package failed')
    process.exit(packed.status ?? 1)
  }

  const wgt = readdirSync(tizenApp).find((n) => n.endsWith('.wgt'))
  if (!wgt) {
    console.error('No .wgt produced in tizen-app/')
    process.exit(1)
  }
  mkdirSync(dirname(outPath), { recursive: true })
  if (existsSync(outPath)) rmSync(outPath)
  copyFileSync(join(tizenApp, wgt), outPath)
  return outPath
}

function packageAsZip(outPath) {
  const tizenApp = join(root, 'tizen-app')
  const entries = readdirSync(tizenApp).filter((n) => !n.endsWith('.wgt') && n !== '.' && n !== '..')
  mkdirSync(dirname(outPath), { recursive: true })
  if (existsSync(outPath)) rmSync(outPath)

  console.log('Tizen CLI not found — writing unsigned .wgt via zip…')
  const zip = spawnSync('zip', ['-r', '-q', outPath, ...entries], {
    cwd: tizenApp,
    encoding: 'utf8',
  })
  if (zip.status !== 0) {
    console.error(zip.stderr || zip.stdout || 'zip failed (is `zip` installed?)')
    process.exit(1)
  }
  return outPath
}

const outPath = resolve(
  argValue('out', join(root, 'build', `PianoSmith-${version}.wgt`)),
)

ensureStaged()
const written = packageWithTizenCli(outPath) || packageAsZip(outPath)

// Keep a stable copy next to the staged app for tizen-install.sh
const stable = join(root, 'tizen-app', 'PianoSmith.wgt')
try {
  copyFileSync(written, stable)
} catch {
  /* ignore */
}

console.log(`Wrote ${written}`)
if (!process.env.PATH?.includes('tizen-studio')) {
  console.log('If unsigned: sign with Tizen Studio before installing on a TV.')
}
