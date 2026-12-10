#!/usr/bin/env node
/**
 * Wrapper for release-it (same flow as myhomegames-server).
 * Loads `.env` / `.env.local` so GITHUB_TOKEN comes from the project env files.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

function loadEnvFile(filePath) {
  if (!existsSync(filePath)) return
  for (const line of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq <= 0) continue
    const key = trimmed.slice(0, eq).trim()
    let value = trimmed.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (!(key in process.env)) process.env[key] = value
  }
}

loadEnvFile(path.join(root, '.env'))
loadEnvFile(path.join(root, '.env.local'))

if (!process.env.NODE_DEBUG?.includes('release-it')) {
  process.env.NODE_DEBUG = [process.env.NODE_DEBUG, 'release-it:config'].filter(Boolean).join(',')
}

const check = spawnSync('node', ['scripts/check-github-token.mjs'], {
  cwd: root,
  stdio: 'inherit',
  shell: process.platform === 'win32',
})
if (check.status !== 0) process.exit(check.status ?? 1)

const result = spawnSync('npx', ['release-it', '--ci', ...process.argv.slice(2)], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
  shell: process.platform === 'win32',
})

process.exit(result.status ?? 1)
