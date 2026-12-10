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

async function pushLibraryBackup(): Promise<void> {
  if (restoring || backupInFlight) return
  if (!(await ensureDesktopApi())) return
  backupInFlight = true
  try {
    const count = await countLibrarySongs()
    if (count <= 0) return
    const bytes = await exportLibraryZipBytes()
    await fetch(`${serverBase()}/api/desktop/library-backup`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/zip' },
      body: new Blob([new Uint8Array(bytes)], { type: 'application/zip' }),
    })
    await persistDesktopSyncPrefs()
  } catch (error) {
    console.warn('[pianosmith] desktop library backup failed', error)
  } finally {
    backupInFlight = false
  }
}

export function scheduleDesktopLibraryBackup(delayMs = 2500): void {
  if (typeof window === 'undefined') return
  if (backupTimer != null) window.clearTimeout(backupTimer)
  backupTimer = window.setTimeout(() => {
    backupTimer = null
    void pushLibraryBackup()
  }, delayMs)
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
  scheduleDesktopLibraryBackup(8000)
}
