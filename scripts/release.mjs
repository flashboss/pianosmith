#!/usr/bin/env node
/**
 * Create a GitHub release for PianoSmith.
 *
 * Usage:
 *   npm run release              # patch bump (1.0.0 → 1.0.1)
 *   npm run release -- minor
 *   npm run release -- major
 *   npm run release -- 1.2.0
 *   npm run release -- --dry-run
 *
 * Requires a clean git tree (except when dry-run), `gh` auth, and push access.
 */
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkgPath = path.join(root, 'package.json')

function run(cmd, args, opts = {}) {
  const result = spawnSync(cmd, args, {
    cwd: root,
    encoding: 'utf8',
    stdio: opts.capture ? 'pipe' : 'inherit',
    ...opts,
  })
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || '').trim()
    throw new Error(detail || `${cmd} ${args.join(' ')} failed`)
  }
  return (result.stdout || '').trim()
}

function parseArgs(argv) {
  let bump = 'patch'
  let dryRun = false
  for (const arg of argv) {
    if (arg === '--dry-run' || arg === '-n') {
      dryRun = true
      continue
    }
    if (/^(patch|minor|major)$/i.test(arg)) {
      bump = arg.toLowerCase()
      continue
    }
    if (/^\d+\.\d+\.\d+$/.test(arg)) {
      bump = arg
      continue
    }
    throw new Error(`Unknown argument "${arg}". Use patch|minor|major|x.y.z and/or --dry-run.`)
  }
  return { bump, dryRun }
}

function bumpVersion(current, bump) {
  if (/^\d+\.\d+\.\d+$/.test(bump)) return bump
  const parts = current.split('.').map((n) => Number(n))
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    throw new Error(`Invalid package.json version: ${current}`)
  }
  let [major, minor, patch] = parts
  if (bump === 'major') {
    major += 1
    minor = 0
    patch = 0
  } else if (bump === 'minor') {
    minor += 1
    patch = 0
  } else {
    patch += 1
  }
  return `${major}.${minor}.${patch}`
}

function assertCleanTree() {
  const status = run('git', ['status', '--porcelain'], { capture: true })
  if (status) {
    throw new Error(`Working tree is not clean:\n${status}\nCommit or stash changes before releasing.`)
  }
}

function notesSince(previousTag) {
  const range = previousTag ? `${previousTag}..HEAD` : 'HEAD'
  const log = run('git', ['log', range, '--pretty=format:- %s (%h)'], { capture: true })
  return log || '- Maintenance release'
}

const { bump, dryRun } = parseArgs(process.argv.slice(2))
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
const previous = pkg.version
const next = bumpVersion(previous, bump)
const tag = `v${next}`

if (previous === next) throw new Error(`Version is already ${next}`)

console.log(`Release ${previous} → ${next}${dryRun ? ' (dry-run)' : ''}`)

if (!dryRun) assertCleanTree()

run('npm', ['run', 'typecheck'])
run('npm', ['run', 'build'])

let previousTag = ''
try {
  previousTag = run('git', ['describe', '--tags', '--abbrev=0'], { capture: true })
} catch {
  previousTag = ''
}
const notes = notesSince(previousTag || null)

if (dryRun) {
  console.log(`Would tag ${tag}, push, and create GitHub release with notes:\n${notes}`)
  process.exit(0)
}

pkg.version = next
writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')

run('git', ['add', 'package.json'])
run('git', ['commit', '-m', `Release ${tag}`])
run('git', ['tag', '-a', tag, '-m', `PianoSmith ${tag}`])
run('git', ['push', 'origin', 'HEAD'])
run('git', ['push', 'origin', tag])

const body = `## PianoSmith ${tag}\n\n${notes}\n`
run('gh', ['release', 'create', tag, '--title', `PianoSmith ${tag}`, '--notes', body])

console.log(`Published ${tag} on GitHub.`)
