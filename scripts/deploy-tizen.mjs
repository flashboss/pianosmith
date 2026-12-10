#!/usr/bin/env node
/**
 * Package + install PianoSmith .wgt on a Samsung TV (adapted from myhomegames-web).
 *
 * Usage:
 *   npm run tizen:deploy
 *   npm run tizen:deploy -- --tv=192.168.0.165
 */
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

function argValue(name, fallback) {
  const prefix = `--${name}=`
  const hit = process.argv.find((a) => a.startsWith(prefix))
  if (hit) return hit.slice(prefix.length)
  const idx = process.argv.indexOf(`--${name}`)
  if (idx >= 0 && process.argv[idx + 1] && !process.argv[idx + 1].startsWith('-')) {
    return process.argv[idx + 1]
  }
  return fallback
}

const tv = argValue('tv', process.env.TV_IP || process.env.TIZEN_TV_IP || '192.168.0.165')

const pack = spawnSync('npm', ['run', 'tizen:package'], { cwd: root, stdio: 'inherit' })
if (pack.status !== 0) process.exit(pack.status ?? 1)

const install = spawnSync('bash', [join(root, 'scripts', 'tizen-install.sh')], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, TV_IP: tv },
})
process.exit(install.status ?? 1)
