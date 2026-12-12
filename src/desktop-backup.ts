/**
 * Persist library + sync prefs outside the browser origin so .pkg reinstalls
 * and port changes do not look like data loss.
 */
import { serverBase } from './api'
import {
  countLibrarySongs,
  ensureLibraryReady,
  setLibraryMutationListener,
} from './library'
import {
  applyDesktopSyncPrefs,
  collectDesktopSyncPrefs,
  exportLibraryZipBytes,
  importLibraryZipQuiet,
  type DesktopSyncPrefs,
} from './library-sync'

type DesktopState = {
  ok?: boolean
  dataDir?: string
  lastPort?: number
  sync?: DesktopSyncPrefs | null
  hasLibraryBackup?: boolean
  backupBytes?: number
  backupUpdatedAt?: string
}

let backupTimer: number | null = null
let backupInFlight = false
let restoring = false
let desktopAvailable: boolean | null = null

async function fetchDesktopState(): Promise<DesktopState | null> {
  try {
    const res = await fetch(`${serverBase()}/api/desktop/state`, { cache: 'no-store' })
    if (!res.ok) return null
    return (await res.json()) as DesktopState
  } catch {
    return null
  }
}

async function ensureDesktopApi(): Promise<boolean> {
  if (desktopAvailable != null) return desktopAvailable
  const state = await fetchDesktopState()
  desktopAvailable = Boolean(state?.ok)
  return desktopAvailable
}

export async function persistDesktopSyncPrefs(): Promise<void> {
  if (!(await ensureDesktopApi())) return
  try {
    await fetch(`${serverBase()}/api/desktop/state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sync: collectDesktopSyncPrefs() }),
    })
  } catch {
    /* ignore */
  }
}

/** Player open or status overlay (transcription / prepare) — never zip then. */
function shouldDeferLibraryBackup(): boolean {
  if (typeof document === 'undefined') return false
  const status = document.querySelector('#status')
  if (status && !(status as HTMLElement).hidden) return true
  const gate = document.querySelector('#gate')
  return Boolean(gate && (gate as HTMLElement).hidden)
}

async function pushLibraryBackup(): Promise<void> {
  if (restoring || backupInFlight) return
  if (!(await ensureDesktopApi())) return
  // Zipping ~80 songs (serialize + zipSync) is a multi-second main-thread stall.
  // Doing that during Nuovo→Demo / playback / transcription freezes the UI.
  if (shouldDeferLibraryBackup()) {
    scheduleDesktopLibraryBackup(20_000)
    return
  }
  backupInFlight = true
  try {
    const count = await countLibrarySongs()
    if (count <= 0) return
    // Let the current frame finish before heavy work.
    await new Promise<void>((resolve) => {
      if (typeof requestIdleCallback === 'function') {
        requestIdleCallback(() => resolve(), { timeout: 5000 })
      } else {
        window.setTimeout(() => resolve(), 0)
      }
    })
    if (shouldDeferLibraryBackup()) {
      scheduleDesktopLibraryBackup(20_000)
      return
    }
    // Re-check immediately before the heavy serialize/zip — a transcription may
    // have started during the idle wait.
    if (shouldDeferLibraryBackup()) {
      scheduleDesktopLibraryBackup(20_000)
      return
    }
    const bytes = await exportLibraryZipBytes()
    if (shouldDeferLibraryBackup()) {
      // User opened a song mid-export — skip upload, retry later.
      scheduleDesktopLibraryBackup(20_000)
      return
    }
    await fetch(`${serverBase()}/api/desktop/library-backup`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/zip' },
      body: new Blob([new Uint8Array(bytes)], { type: 'application/zip' }),
    })
    await persistDesktopSyncPrefs()
  } catch (error) {
    if (error instanceof Error && error.message === 'BACKUP_DEFERRED') {
      scheduleDesktopLibraryBackup(20_000)
      return
    }
    console.warn('[pianosmith] desktop library backup failed', error)
  } finally {
    backupInFlight = false
  }
}

export function scheduleDesktopLibraryBackup(delayMs = 2500): void {
  if (typeof window === 'undefined') return
  if (backupTimer != null) window.clearTimeout(backupTimer)
  // Long debounce: backups must not race Nuovo/Demo clicks.
  const delay = Math.max(delayMs, 12_000)
  backupTimer = window.setTimeout(() => {
    backupTimer = null
    void pushLibraryBackup()
  }, delay)
}

async function restoreLibraryIfEmpty(state: DesktopState): Promise<boolean> {
  if (!state.hasLibraryBackup) return false
  const count = await countLibrarySongs()
  if (count > 0) return false
  const res = await fetch(`${serverBase()}/api/desktop/library-backup`, { cache: 'no-store' })
  if (!res.ok) return false
  const blob = await res.blob()
  if (!blob.size) return false
  restoring = true
  try {
    await importLibraryZipQuiet(blob)
    console.info('[pianosmith] restored library from Application Support backup')
    return true
  } finally {
    restoring = false
  }
}

/**
 * Call once at startup on desktop. Pins sync prefs and restores songs when
 * IndexedDB for this origin is empty (typical after a port bump).
 */
export async function initDesktopPersistence(): Promise<void> {
  setLibraryMutationListener(() => scheduleDesktopLibraryBackup())
  const state = await fetchDesktopState()
  if (!state?.ok) {
    desktopAvailable = false
    return
  }
  desktopAvailable = true

  const localName = (localStorage.getItem('pianosmith.sync.folderName') || '').trim()
  if (!localName && state.sync) applyDesktopSyncPrefs(state.sync)
  else if (state.sync?.tombstones && !localStorage.getItem('pianosmith.sync.tombstones')) {
    applyDesktopSyncPrefs({ tombstones: state.sync.tombstones })
  }

  await ensureLibraryReady()
  try {
    await restoreLibraryIfEmpty(state)
  } catch (error) {
    console.warn('[pianosmith] desktop library restore failed', error)
  }

  // Keep Application Support warm even when IDB already had data (new install after port pin).
  // Long delay so first-minute Nuovo/Demo play is never hit by a zip stall.
  scheduleDesktopLibraryBackup(60_000)
}
