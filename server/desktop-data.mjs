/**
 * Durable desktop user data outside the browser origin (survives .pkg reinstalls
 * and port changes). Lives in OS Application Support / AppData / XDG data home.
 */
import { existsSync, mkdirSync } from 'node:fs'
import { readFile, writeFile, stat, unlink } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const STATE_NAME = 'state.json'
const BACKUP_NAME = 'library-backup.zip'
const MAX_BACKUP_BYTES = 600 * 1024 * 1024

export function desktopDataDir() {
  if (process.env.PIANOSMITH_DATA_DIR) return path.resolve(process.env.PIANOSMITH_DATA_DIR)
  const home = os.homedir()
  if (process.platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', 'PianoSmith')
  }
  if (process.platform === 'win32') {
    const base = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
    return path.join(base, 'PianoSmith')
  }
  const xdg = process.env.XDG_DATA_HOME || path.join(home, '.local', 'share')
  return path.join(xdg, 'pianosmith')
}

function ensureDataDir() {
  const dir = desktopDataDir()
  mkdirSync(dir, { recursive: true })
  return dir
}

function statePath() {
  return path.join(ensureDataDir(), STATE_NAME)
}

function backupPath() {
  return path.join(ensureDataDir(), BACKUP_NAME)
}

export async function readDesktopState() {
  try {
    const raw = await readFile(statePath(), 'utf8')
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export async function writeDesktopState(patch) {
  const current = await readDesktopState()
  const next = {
    ...current,
    ...patch,
    sync:
      patch.sync && typeof patch.sync === 'object'
        ? { ...(current.sync || {}), ...patch.sync }
        : current.sync,
    updatedAt: new Date().toISOString(),
  }
  await writeFile(statePath(), `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  return next
}

export async function preferredDesktopPort(fallback = 5173) {
  if (process.env.PORT) {
    const n = Number(process.env.PORT)
    if (Number.isFinite(n) && n > 0) return n
  }
  const state = await readDesktopState()
  const last = Number(state.lastPort)
  if (Number.isFinite(last) && last > 0) return last
  return fallback
}

export async function rememberDesktopPort(port) {
  const n = Number(port)
  if (!Number.isFinite(n) || n <= 0) return
  await writeDesktopState({ lastPort: n })
}

export async function libraryBackupInfo() {
  const file = backupPath()
  if (!existsSync(file)) return { hasLibraryBackup: false }
  try {
    const st = await stat(file)
    return {
      hasLibraryBackup: st.size > 0,
      backupBytes: st.size,
      backupUpdatedAt: st.mtime.toISOString(),
    }
  } catch {
    return { hasLibraryBackup: false }
  }
}

export async function readLibraryBackup() {
  const file = backupPath()
  if (!existsSync(file)) return null
  return readFile(file)
}

export async function writeLibraryBackup(buffer) {
  if (!Buffer.isBuffer(buffer) && !(buffer instanceof Uint8Array)) {
    throw new Error('Backup must be binary zip data')
  }
  if (buffer.byteLength > MAX_BACKUP_BYTES) {
    throw new Error('Backup too large')
  }
  ensureDataDir()
  await writeFile(backupPath(), buffer)
  return libraryBackupInfo()
}

export async function clearLibraryBackup() {
  try {
    await unlink(backupPath())
  } catch {
    /* ignore */
  }
}

export { MAX_BACKUP_BYTES, BACKUP_NAME }
