import { strFromU8, unzipSync, zip } from 'fflate'
import { t } from './i18n'
import {
  ROOT_FOLDER_ID,
  deleteFolderRecord,
  getSyncDirectoryHandle,
  listAllFolders,
  listAllLibrarySongMetas,
  listAllLibrarySongs,
  putLibrarySong,
  removeLibrarySong,
  setSyncDirectoryHandle,
  updateLibrarySongFolder,
  upsertFolder,
  type LibraryFolder,
  type LibrarySong,
} from './library'
import { isDifficultySheets } from './sheet-scroll'
import { isDifficultyLevels } from './theory'
import type { DifficultyLevels, DifficultySheets, RawNote } from './types'

const MANIFEST_NAME = 'pianosmith-library.json'
const DELETED_NAME = 'pianosmith-deleted.json'
const MEDIA_DIR = 'media'
const AUTO_KEY = 'pianosmith.sync.auto'
const NAME_KEY = 'pianosmith.sync.folderName'
const LAST_KEY = 'pianosmith.sync.lastAt'
const MODE_KEY = 'pianosmith.sync.mode'
const TOMBSTONE_KEY = 'pianosmith.sync.tombstones'

/** Session cache — IndexedDB handle persistence is unreliable on some Android Chrome builds. */
let memoryDirectoryHandle: FileSystemDirectoryHandle | null = null

type SyncSongEntry = {
  id: string
  title: string
  kind: 'audio' | 'midi'
  source: string
  mime: string
  bytes: number
  duration: number
  folderId: string
  createdAt: number
  updatedAt: number
  sortOrder?: number
  media: string
  notes: string
}

type SyncManifest = {
  version: 1
  updatedAt: number
  folders: LibraryFolder[]
  songs: SyncSongEntry[]
  /** Shared delete ledger so other devices can drop songs on import/sync. */
  deleted?: Record<string, number>
}

export type SyncResult = {
  pulled: number
  pushed: number
  folderName: string
  /** Local songs dropped because they were absent from the imported package. */
  removed?: number
  /** Remote songs skipped because media files were missing/unreadable. */
  skippedMedia?: number
  /** Folders written into IndexedDB after coalesce. */
  foldersUpserted?: number
}

/** Portable library package used by folder sync and the device bridge. */
export type LibraryBundle = {
  version: 1
  updatedAt: number
  folders: LibraryFolder[]
  songs: Array<{
    id: string
    title: string
    kind: 'audio' | 'midi'
    source: string
    mime: string
    bytes: number
    duration: number
    folderId: string
    createdAt: number
    updatedAt: number
    sortOrder?: number
    media: string
    notes: string
  }>
  /** Shared delete ledger so ZIP / Import folder can drop songs on other devices. */
  deleted?: Record<string, number>
}

export type LibraryBundleSongFiles = {
  mediaName: string
  notesName: string
  data: ArrayBuffer
  notesJson: string
}

export type SyncMode = 'handle' | 'files'

export type SyncStatus = {
  /** Live folder link via File System Access (Chromium). */
  canLinkFolder: boolean
  /** Always true — zip / folder-file sync works in every browser. */
  supported: boolean
  mode: SyncMode
  folderName: string
  linked: boolean
  auto: boolean
  lastAt: number | null
}

export function canPickDirectory(): boolean {
  if (typeof window === 'undefined' || typeof window.showDirectoryPicker !== 'function') return false
  // Android Chrome advertises showDirectoryPicker, but OPEN_DOCUMENT_TREE often ends in
  // AbortError or a handle that cannot be persisted — use ZIP / Import folder there.
  if (/Android/i.test(navigator.userAgent || '')) return false
  return true
}

function extensionFor(mime: string, kind: 'audio' | 'midi'): string {
  const type = mime.toLowerCase()
  if (type.includes('mpeg') || type.includes('mp3')) return 'mp3'
  if (type.includes('wav')) return 'wav'
  if (type.includes('flac')) return 'flac'
  if (type.includes('ogg') || type.includes('opus')) return 'ogg'
  if (type.includes('webm')) return 'webm'
  if (type.includes('aac') || type.includes('m4a') || type.includes('mp4')) return 'm4a'
  if (type.includes('aiff') || type.includes('aif')) return 'aiff'
  if (type.includes('midi') || type.includes('mid') || kind === 'midi') return 'mid'
  return 'bin'
}

function safeFileId(id: string): string {
  return id.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 80) || `song-${Date.now()}`
}

async function ensurePermission(
  handle: FileSystemDirectoryHandle,
  mode: 'read' | 'readwrite',
  options: { allowRequest?: boolean } = {},
): Promise<void> {
  const withPermission = handle as FileSystemDirectoryHandle & {
    queryPermission?: (desc: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>
    requestPermission?: (desc: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>
  }
  if (withPermission.queryPermission) {
    const current = await withPermission.queryPermission({ mode })
    if (current === 'granted') return
    // After showDirectoryPicker the user gesture is often already spent (Android Chrome).
    // Trust the freshly picked handle instead of calling requestPermission.
    if (options.allowRequest === false && current !== 'denied') return
  } else if (options.allowRequest === false) {
    return
  }
  if (options.allowRequest !== false && withPermission.requestPermission) {
    const next = await withPermission.requestPermission({ mode })
    if (next === 'granted') return
  }
  if (withPermission.queryPermission) {
    const current = await withPermission.queryPermission({ mode })
    if (current === 'granted') return
  }
  throw new Error(t('syncPermissionDenied'))
}

async function persistDirectoryHandle(handle: FileSystemDirectoryHandle | null): Promise<void> {
  memoryDirectoryHandle = handle
  try {
    await setSyncDirectoryHandle(handle)
  } catch (error) {
    console.error(error)
  }
}

async function loadDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
  if (memoryDirectoryHandle) return memoryDirectoryHandle
  try {
    const stored = await getSyncDirectoryHandle()
    if (stored) memoryDirectoryHandle = stored
    return stored
  } catch (error) {
    console.error(error)
    return null
  }
}

async function writeFile(
  dir: FileSystemDirectoryHandle,
  name: string,
  data: BufferSource | Blob | string,
): Promise<void> {
  const file = await dir.getFileHandle(name, { create: true })
  const writable = await file.createWritable()
  try {
    await writable.write(data)
  } finally {
    await writable.close()
  }
}

async function readTextFile(dir: FileSystemDirectoryHandle, name: string): Promise<string | null> {
  try {
    const file = await dir.getFileHandle(name)
    return await (await file.getFile()).text()
  } catch {
    return null
  }
}

async function readBinaryFile(dir: FileSystemDirectoryHandle, name: string): Promise<ArrayBuffer | null> {
  try {
    const file = await dir.getFileHandle(name)
    return await (await file.getFile()).arrayBuffer()
  } catch {
    return null
  }
}

function parseManifest(raw: string | null): SyncManifest {
  if (!raw) {
    return { version: 1, updatedAt: 0, folders: [], songs: [] }
  }
  try {
    const parsed = JSON.parse(raw) as SyncManifest
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.folders) || !Array.isArray(parsed.songs)) {
      return { version: 1, updatedAt: 0, folders: [], songs: [] }
    }
    return parsed
  } catch {
    return { version: 1, updatedAt: 0, folders: [], songs: [] }
  }
}

function parseDeletedMap(raw: string | null | undefined): Record<string, number> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as { deleted?: Record<string, number> } | Record<string, number>
    if (!parsed || typeof parsed !== 'object') return {}
    const map =
      'deleted' in parsed && parsed.deleted && typeof parsed.deleted === 'object'
        ? parsed.deleted
        : (parsed as Record<string, number>)
    const out: Record<string, number> = {}
    for (const [key, value] of Object.entries(map)) {
      if (key && Number.isFinite(value)) out[key] = Number(value)
    }
    return out
  } catch {
    return {}
  }
}

function mergeDeletedMaps(...maps: Array<Record<string, number> | undefined>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const map of maps) {
    if (!map) continue
    for (const [key, value] of Object.entries(map)) {
      if (!key || !Number.isFinite(value)) continue
      out[key] = Math.max(out[key] || 0, value)
    }
  }
  return out
}

async function applySharedDeletions(deleted: Record<string, number>): Promise<number> {
  if (!Object.keys(deleted).length) return 0
  const local = readTombstones()
  writeTombstones(mergeDeletedMaps(local, deleted))
  let removed = 0
  const songs = await listAllLibrarySongs()
  for (const song of songs) {
    const key = songKey(song)
    const deletedAt = deleted[key]
    if (!deletedAt) continue
    if (song.updatedAt > deletedAt) continue
    await removeLibrarySong(song.id)
    removed += 1
  }
  return removed
}

/** Drop local songs that are not present in the imported/shared package. */
async function pruneAbsentSongs(keepKeys: Set<string>): Promise<number> {
  let removed = 0
  const songs = await listAllLibrarySongs()
  for (const song of songs) {
    const key = songKey(song)
    if (keepKeys.has(key)) continue
    rememberDeletedSong(song)
    await removeLibrarySong(song.id)
    removed += 1
  }
  return removed
}

type NotesPayload = {
  notes: RawNote[]
  levels?: DifficultyLevels
  sheets?: DifficultySheets
}

function normalizeRawNotes(value: unknown): RawNote[] {
  if (!Array.isArray(value)) return []
  return value
    .filter(
      (note): note is RawNote =>
        Boolean(note) &&
        Number.isFinite((note as RawNote).midi) &&
        Number.isFinite((note as RawNote).start) &&
        Number.isFinite((note as RawNote).end),
    )
    .map((note) => ({
      midi: note.midi,
      start: note.start,
      end: note.end,
      velocity: Number.isFinite(note.velocity) ? note.velocity : 0.8,
    }))
}

function parseNotesPayload(raw: string | null): NotesPayload {
  if (!raw) return { notes: [] }
  try {
    const parsed = JSON.parse(raw) as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const body = parsed as { v?: number; notes?: unknown; levels?: unknown; sheets?: unknown }
      if (body.v === 2 || body.v === 3) {
        const notes = normalizeRawNotes(body.notes)
        const levels = isDifficultyLevels(body.levels) ? body.levels : undefined
        const sheets = isDifficultySheets(body.sheets) ? body.sheets : undefined
        return {
          notes,
          ...(levels ? { levels } : {}),
          ...(sheets ? { sheets } : {}),
        }
      }
    }
    // Legacy: flat RawNote[]
    if (Array.isArray(parsed)) {
      return { notes: normalizeRawNotes(parsed) }
    }
    return { notes: [] }
  } catch {
    return { notes: [] }
  }
}

function serializeNotesPayload(song: Pick<LibrarySong, 'notes' | 'levels' | 'sheets'>): string {
  return JSON.stringify({
    v: 3,
    notes: song.notes,
    levels: song.levels ?? null,
    sheets: song.sheets ?? null,
  })
}

function songKey(song: { source: string; id: string }): string {
  const source = (song.source || '').trim()
  const youtube = source.match(/(?:youtube\.com\/watch\?(?:[^#]*&)?v=|youtu\.be\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/i)
  if (youtube) return `yt:${youtube[1]}`
  const spotify = source.match(/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?(?:track|episode)\/([a-zA-Z0-9]+)/i)
  if (spotify) return `spotify:${spotify[1]}`
  return source || `id:${song.id}`
}

function readTombstones(): Record<string, number> {
  try {
    const raw = localStorage.getItem(TOMBSTONE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, number>
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeTombstones(map: Record<string, number>): void {
  localStorage.setItem(TOMBSTONE_KEY, JSON.stringify(map))
}

/** Remember a local delete so sync does not resurrect the song from the shared folder. */
export function rememberDeletedSong(song: { source: string; id: string }): void {
  const key = songKey(song)
  if (!key) return
  const map = readTombstones()
  map[key] = Date.now()
  writeTombstones(map)
}

/** Clear tombstone when the user saves/imports the same song again. */
export function clearDeletedSong(song: { source: string; id: string }): void {
  const key = songKey(song)
  if (!key) return
  const map = readTombstones()
  if (!(key in map)) return
  delete map[key]
  writeTombstones(map)
}

function isTombstoned(key: string, remoteUpdatedAt = 0): boolean {
  const at = readTombstones()[key]
  if (!at) return false
  // A newer remote copy (re-added elsewhere) can revive the song.
  return at >= remoteUpdatedAt
}

async function removeFileIfExists(dir: FileSystemDirectoryHandle, name: string): Promise<void> {
  try {
    await dir.removeEntry(name)
  } catch {
    /* missing is fine */
  }
}

function songSortOrder(sortOrder: number | undefined): { sortOrder?: number } {
  return typeof sortOrder === 'number' && Number.isFinite(sortOrder) ? { sortOrder } : {}
}

function folderGroupKey(parentId: string, name: string): string {
  return `${parentId || ROOT_FOLDER_ID}\0${name.trim().toLowerCase()}`
}

function resolveFolderId(id: string, remap: Map<string, string>): string {
  let current = id || ROOT_FOLDER_ID
  const seen = new Set<string>()
  while (remap.has(current)) {
    const next = remap.get(current)!
    if (next === current || seen.has(current)) break
    seen.add(current)
    current = next
  }
  return current || ROOT_FOLDER_ID
}

/**
 * Merge folders that share the same parent + name (case-insensitive).
 * Different devices often create "Queen" with different ids — keep one and remap.
 */
function coalesceFolders(
  folders: LibraryFolder[],
  preferIds?: Set<string>,
): { folders: LibraryFolder[]; remap: Map<string, string> } {
  const remap = new Map<string, string>()
  const byId = new Map<string, LibraryFolder>()
  for (const folder of folders) {
    if (!folder?.id) continue
    const normalized: LibraryFolder = {
      ...folder,
      parentId: folder.parentId || ROOT_FOLDER_ID,
      name: folder.name.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(),
    }
    if (!normalized.name) continue
    const prev = byId.get(normalized.id)
    if (!prev || normalized.updatedAt >= prev.updatedAt) byId.set(normalized.id, normalized)
  }

  let changed = true
  while (changed) {
    changed = false
    const groups = new Map<string, LibraryFolder[]>()
    for (const folder of byId.values()) {
      const parent = resolveFolderId(folder.parentId, remap)
      const key = folderGroupKey(parent, folder.name)
      const list = groups.get(key) || []
      list.push(folder)
      groups.set(key, list)
    }
    for (const group of groups.values()) {
      if (group.length < 2) continue
      group.sort((a, b) => {
        const aPref = preferIds?.has(a.id) ? 0 : 1
        const bPref = preferIds?.has(b.id) ? 0 : 1
        if (aPref !== bPref) return aPref - bPref
        if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt
        return a.id.localeCompare(b.id)
      })
      const winner = group[0]
      const updatedAt = Math.max(...group.map((row) => row.updatedAt))
      byId.set(winner.id, {
        ...winner,
        parentId: resolveFolderId(winner.parentId, remap),
        updatedAt,
      })
      for (let i = 1; i < group.length; i += 1) {
        const loser = group[i]
        remap.set(loser.id, winner.id)
        byId.delete(loser.id)
        changed = true
      }
    }
  }

  for (const folder of byId.values()) {
    folder.parentId = resolveFolderId(folder.parentId, remap)
  }
  return { folders: [...byId.values()], remap }
}

async function applyFolderRemap(
  remap: Map<string, string>,
  songs: Array<{ folderId: string }>,
): Promise<void> {
  if (!remap.size) return
  for (const song of songs) {
    const next = resolveFolderId(song.folderId || ROOT_FOLDER_ID, remap)
    if (next !== (song.folderId || ROOT_FOLDER_ID)) song.folderId = next
  }
  for (const [loserId, winnerId] of remap) {
    if (loserId && loserId !== winnerId) await deleteFolderRecord(loserId)
  }
}

/**
 * Merge local same-named sibling folders, remap songs, repair orphans, drop
 * duplicate source keys. Needed on TV (bridge coalesce only runs on the receiver)
 * and on PC when folder merges leave a song pointing at a deleted folder id —
 * that song still counts in "Brani salvati · N" but is invisible in the browser.
 */
export async function healLibraryFolders(): Promise<{
  merged: number
  folders: number
  orphans: number
  duplicates: number
}> {
  const localFolders = await listAllFolders()
  // Metadata-only: loading every audio buffer on open freezes / blanks the TV library.
  const localSongs = await listAllLibrarySongMetas()
  const prefer = new Set(localFolders.map((folder) => folder.id))
  const { folders: coalesced, remap } = coalesceFolders(localFolders, prefer)
  for (const folder of coalesced) await upsertFolder(folder)
  for (const song of localSongs) {
    const next = resolveFolderId(song.folderId || ROOT_FOLDER_ID, remap)
    if (next !== (song.folderId || ROOT_FOLDER_ID)) {
      await updateLibrarySongFolder(song.id, next)
      song.folderId = next
    }
  }
  await applyFolderRemap(remap, [])

  const folderIds = new Set(coalesced.map((folder) => folder.id))
  folderIds.add(ROOT_FOLDER_ID)
  let orphans = 0
  for (const song of localSongs) {
    const folderId = song.folderId || ROOT_FOLDER_ID
    if (folderId && !folderIds.has(folderId)) {
      // Folder was removed in a prior merge — surface the song at root so it is reachable.
      await updateLibrarySongFolder(song.id, ROOT_FOLDER_ID)
      song.folderId = ROOT_FOLDER_ID
      orphans += 1
    }
  }

  let duplicates = 0
  const byKey = new Map<string, typeof localSongs>()
  for (const song of localSongs) {
    const key = songKey(song)
    const list = byKey.get(key) || []
    list.push(song)
    byKey.set(key, list)
  }
  for (const group of byKey.values()) {
    if (group.length < 2) continue
    group.sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))
    for (let i = 1; i < group.length; i += 1) {
      await removeLibrarySong(group[i].id)
      duplicates += 1
    }
  }

  if (remap.size || orphans || duplicates) {
    console.info('[pianosmith heal library]', {
      merged: remap.size,
      orphans,
      duplicates,
      remap: [...remap.entries()],
      folders: coalesced.map((f) => ({ id: f.id, name: f.name, parentId: f.parentId })),
    })
  }
  return { merged: remap.size, folders: coalesced.length, orphans, duplicates }
}

export function getSyncStatus(): SyncStatus {
  const folderName = (localStorage.getItem(NAME_KEY) || '').trim()
  const lastRaw = localStorage.getItem(LAST_KEY)
  const lastAt = lastRaw ? Number(lastRaw) : NaN
  const mode = localStorage.getItem(MODE_KEY) === 'handle' ? 'handle' : 'files'
  const canLink = canPickDirectory()
  const liveHandle = Boolean(memoryDirectoryHandle)
  return {
    canLinkFolder: canLink,
    supported: true,
    // Only advertise live folder mode when we actually hold a directory handle.
    // A leftover folderName in localStorage alone used to mark linked=true and
    // enable "Sync now", which then failed with syncFolderNone.
    mode: canLink && mode === 'handle' && liveHandle ? 'handle' : 'files',
    folderName,
    linked: liveHandle,
    auto: localStorage.getItem(AUTO_KEY) === '1',
    lastAt: Number.isFinite(lastAt) ? lastAt : null,
  }
}

export function setSyncAuto(enabled: boolean): void {
  localStorage.setItem(AUTO_KEY, enabled ? '1' : '0')
}

export function isSyncAutoEnabled(): boolean {
  return localStorage.getItem(AUTO_KEY) === '1'
}

async function pickAndPersistDirectory(): Promise<FileSystemDirectoryHandle> {
  if (!canPickDirectory()) throw new Error(t('syncUseZip'))
  const handle = await window.showDirectoryPicker!({ id: 'pianosmith-library', mode: 'readwrite' })
  await ensurePermission(handle, 'readwrite', { allowRequest: false })
  localStorage.setItem(MODE_KEY, 'handle')
  localStorage.setItem(NAME_KEY, (handle.name || '').trim() || t('syncFolder'))
  await persistDirectoryHandle(handle)
  return handle
}

async function linkedDirectory(mode: 'read' | 'readwrite'): Promise<FileSystemDirectoryHandle> {
  let handle = await loadDirectoryHandle()
  if (!handle) {
    // Stale UI state (folder name in localStorage, handle lost from IDB/memory).
    // Re-link under the current user gesture (Sync now / Import ZIP / …).
    try {
      handle = await pickAndPersistDirectory()
    } catch (error) {
      const name = (error as { name?: string })?.name || ''
      if (name === 'AbortError') throw new Error(t('syncFolderAborted'))
      throw error instanceof Error ? error : new Error(t('syncFolderNone'))
    }
  }
  await ensurePermission(handle, mode, { allowRequest: true })
  return handle
}

export async function chooseSyncFolder(): Promise<SyncStatus> {
  try {
    await pickAndPersistDirectory()
  } catch (error) {
    const name = (error as { name?: string })?.name || ''
    if (name === 'AbortError') throw new Error(t('syncFolderAborted'))
    throw error
  }
  return getSyncStatus()
}

export async function disconnectSyncFolder(): Promise<SyncStatus> {
  await persistDirectoryHandle(null)
  localStorage.removeItem(NAME_KEY)
  localStorage.removeItem(LAST_KEY)
  localStorage.setItem(MODE_KEY, 'files')
  return getSyncStatus()
}

export async function restoreSyncLink(): Promise<SyncStatus> {
  const wantedHandle = localStorage.getItem(MODE_KEY) === 'handle'
  if (!canPickDirectory() || !wantedHandle) return getSyncStatus()
  try {
    const handle = await loadDirectoryHandle()
    if (!handle) {
      // Name may remain for display, but without a FileSystemDirectoryHandle we are
      // not live-linked — demote mode so "Sync now" is not enabled incorrectly.
      localStorage.setItem(MODE_KEY, 'files')
      return getSyncStatus()
    }
    localStorage.setItem(MODE_KEY, 'handle')
    localStorage.setItem(
      NAME_KEY,
      (handle.name || '').trim() || localStorage.getItem(NAME_KEY) || t('syncFolder'),
    )
  } catch {
    // Keep cached name; permission is requested on the next sync click.
  }
  return getSyncStatus()
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 5000)
}

function toUint8(data: ArrayBuffer | string): Uint8Array {
  if (typeof data === 'string') return new TextEncoder().encode(data)
  return new Uint8Array(data)
}

async function packLibraryZipBytes(): Promise<{ bytes: Uint8Array; songCount: number; updatedAt: number }> {
  const { manifest, files } = await buildLibraryBundle()
  const deleted = mergeDeletedMaps(manifest.deleted, readTombstones())
  const entries: Record<string, Uint8Array> = {
    [MANIFEST_NAME]: toUint8(JSON.stringify({ ...manifest, deleted }, null, 2)),
    [DELETED_NAME]: toUint8(
      JSON.stringify({ version: 1, updatedAt: manifest.updatedAt, deleted }, null, 2),
    ),
  }
  // Yield every few files so Nuovo/Demo stays responsive during desktop backup.
  for (let i = 0; i < files.length; i++) {
    const file = files[i]
    entries[`${MEDIA_DIR}/${file.mediaName}`] = toUint8(file.data)
    entries[`${MEDIA_DIR}/${file.notesName}`] = toUint8(file.notesJson)
    if (i > 0 && i % 4 === 0) await new Promise<void>((r) => window.setTimeout(r, 0))
  }
  // Async zip (fflate chunks via timeouts) — zipSync froze the UI for ~2s on large libs.
  const bytes = await new Promise<Uint8Array>((resolve, reject) => {
    zip(entries, { level: 1 }, (error, data) => {
      if (error) reject(error)
      else resolve(data)
    })
  })
  return {
    bytes,
    songCount: manifest.songs.length,
    updatedAt: manifest.updatedAt,
  }
}

/** Binary library package for desktop Application Support backup (no download). */
export async function exportLibraryZipBytes(): Promise<Uint8Array> {
  const packed = await packLibraryZipBytes()
  return packed.bytes
}

/** Import into IndexedDB only — never prompts for a shared folder. */
export async function importLibraryZipQuiet(file: Blob): Promise<SyncResult> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let unzipped: Record<string, Uint8Array>
  try {
    unzipped = unzipSync(bytes)
  } catch {
    throw new Error(t('syncZipInvalid'))
  }
  const files = new Map<string, Uint8Array>()
  for (const [path, data] of Object.entries(unzipped)) files.set(path, data)
  return importFromFileMap(files)
}

export type DesktopSyncPrefs = {
  auto: boolean
  folderName: string
  mode: 'handle' | 'files'
  lastAt: number | null
  tombstones: Record<string, number>
}

export function collectDesktopSyncPrefs(): DesktopSyncPrefs {
  const lastRaw = localStorage.getItem(LAST_KEY)
  const lastAt = lastRaw ? Number(lastRaw) : NaN
  return {
    auto: localStorage.getItem(AUTO_KEY) === '1',
    folderName: (localStorage.getItem(NAME_KEY) || '').trim(),
    mode: localStorage.getItem(MODE_KEY) === 'handle' ? 'handle' : 'files',
    lastAt: Number.isFinite(lastAt) ? lastAt : null,
    tombstones: readTombstones(),
  }
}

/** Restore sync metadata after a port/origin change. Directory handles still need a user re-pick. */
export function applyDesktopSyncPrefs(prefs: Partial<DesktopSyncPrefs> | null | undefined): void {
  if (!prefs || typeof prefs !== 'object') return
  if (typeof prefs.auto === 'boolean') localStorage.setItem(AUTO_KEY, prefs.auto ? '1' : '0')
  if (typeof prefs.folderName === 'string') {
    const name = prefs.folderName.trim()
    if (name) localStorage.setItem(NAME_KEY, name)
  }
  if (prefs.mode === 'handle' || prefs.mode === 'files') {
    // Never claim a live handle after restore — demote to files until the user re-links.
    localStorage.setItem(MODE_KEY, 'files')
  }
  if (typeof prefs.lastAt === 'number' && Number.isFinite(prefs.lastAt)) {
    localStorage.setItem(LAST_KEY, String(prefs.lastAt))
  }
  if (prefs.tombstones && typeof prefs.tombstones === 'object') {
    try {
      localStorage.setItem(TOMBSTONE_KEY, JSON.stringify(prefs.tombstones))
    } catch {
      /* ignore quota */
    }
  }
}

export async function exportLibraryZip(): Promise<SyncResult> {
  const packed = await packLibraryZipBytes()
  downloadBlob(new Blob([new Uint8Array(packed.bytes)], { type: 'application/zip' }), 'pianosmith-library.zip')
  localStorage.setItem(LAST_KEY, String(packed.updatedAt))
  const status = getSyncStatus()
  // ZIP is transport only — never replace the linked shared folder.
  return { pulled: 0, pushed: packed.songCount, folderName: status.folderName || t('syncFolder') }
}

function normalizeArchivePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\.\//, '')
}

function basename(path: string): string {
  const parts = normalizeArchivePath(path).split('/')
  return parts[parts.length - 1] || path
}

function archiveDataToU8(data: Uint8Array | ArrayBuffer | string): Uint8Array {
  if (typeof data === 'string') return toUint8(data)
  if (data instanceof Uint8Array) return data
  return new Uint8Array(data)
}

function archiveDataToText(data: Uint8Array | ArrayBuffer | string): string {
  if (typeof data === 'string') return data
  return strFromU8(data instanceof Uint8Array ? data : new Uint8Array(data))
}

function archiveDataToBuffer(data: Uint8Array | ArrayBuffer | string): ArrayBuffer {
  if (typeof data === 'string') return toUint8(data).buffer as ArrayBuffer
  if (data instanceof Uint8Array) {
    return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer
  }
  return data
}

type ArchiveIndex = {
  byBase: Map<string, Uint8Array | ArrayBuffer | string>
  manifestRaw: string | null
  manifest: SyncManifest
  deleted: Record<string, number>
}

function indexArchiveFiles(files: Map<string, Uint8Array | ArrayBuffer | string>): ArchiveIndex {
  const byBase = new Map<string, Uint8Array | ArrayBuffer | string>()
  let manifestRaw: string | null = null
  let deletedRaw: string | null = null
  for (const [path, data] of files) {
    const norm = normalizeArchivePath(path)
    const base = basename(norm)
    byBase.set(base, data)
    if (base === MANIFEST_NAME || norm.endsWith(`/${MANIFEST_NAME}`)) {
      manifestRaw = archiveDataToText(data)
    }
    if (base === DELETED_NAME || norm.endsWith(`/${DELETED_NAME}`)) {
      deletedRaw = archiveDataToText(data)
    }
  }
  const manifest = parseManifest(manifestRaw)
  if (!manifest.songs.length && !manifest.folders.length && !manifestRaw) {
    throw new Error(t('syncZipInvalid'))
  }
  const deleted = mergeDeletedMaps(manifest.deleted, parseDeletedMap(deletedRaw))
  return { byBase, manifestRaw, manifest, deleted }
}

/** Merge archive songs/media into the linked shared folder (never replaces the folder link). */
async function depositArchiveIntoSharedFolder(
  dir: FileSystemDirectoryHandle,
  files: Map<string, Uint8Array | ArrayBuffer | string>,
): Promise<number> {
  const { byBase, manifest: incoming, deleted: incomingDeleted } = indexArchiveFiles(files)
  const media = await dir.getDirectoryHandle(MEDIA_DIR, { create: true })
  const remote = parseManifest(await readTextFile(dir, MANIFEST_NAME))
  const remoteDeleted = mergeDeletedMaps(
    remote.deleted,
    parseDeletedMap(await readTextFile(dir, DELETED_NAME)),
    incomingDeleted,
  )

  const foldersById = new Map<string, LibraryFolder>()
  for (const folder of [...remote.folders, ...incoming.folders]) {
    const prev = foldersById.get(folder.id)
    if (!prev || folder.updatedAt >= prev.updatedAt) foldersById.set(folder.id, folder)
  }
  const preferRemote = new Set(remote.folders.map((folder) => folder.id))
  const { folders: coalescedFolders, remap: folderRemap } = coalesceFolders(
    [...foldersById.values()],
    preferRemote,
  )

  const incomingKeys = new Set(incoming.songs.map((song) => songKey(song)))
  // Full-package imports (ZIP / folder dump) replace the song set: drop remote-only
  // tracks and anything listed in the shared delete ledger.
  const mirrorPackage = incoming.songs.length > 0 || Object.keys(incomingDeleted).length > 0

  const mergedSongs = new Map<string, SyncSongEntry>()
  for (const song of remote.songs) {
    const key = songKey(song)
    const drop =
      (mirrorPackage && !incomingKeys.has(key)) ||
      (Boolean(remoteDeleted[key]) && !incomingKeys.has(key)) ||
      isTombstoned(key, song.updatedAt || 0)
    if (drop) {
      const mediaName = basename(song.media || '')
      const notesName = basename(song.notes || '')
      if (mediaName) await removeFileIfExists(media, mediaName)
      if (notesName) await removeFileIfExists(media, notesName)
      if (!incomingKeys.has(key) && !remoteDeleted[key]) remoteDeleted[key] = Date.now()
      continue
    }
    mergedSongs.set(key, {
      ...song,
      folderId: resolveFolderId(song.folderId || ROOT_FOLDER_ID, folderRemap),
    })
  }

  let deposited = 0
  for (const entry of incoming.songs) {
    const key = songKey(entry)
    if (isTombstoned(key, entry.updatedAt || 0)) continue
    const existing = mergedSongs.get(key)
    if (existing && existing.updatedAt >= entry.updatedAt) continue
    const mediaName = basename(entry.media || '')
    const notesName = basename(entry.notes || '')
    if (!mediaName || !notesName) continue
    const mediaData = byBase.get(mediaName)
    if (!mediaData) continue
    await writeFile(media, mediaName, new Uint8Array(archiveDataToU8(mediaData)))
    const notesData = byBase.get(notesName)
    if (notesData) await writeFile(media, notesName, new Uint8Array(archiveDataToU8(notesData)))
    mergedSongs.set(key, {
      ...entry,
      folderId: resolveFolderId(entry.folderId || ROOT_FOLDER_ID, folderRemap),
      media: `${MEDIA_DIR}/${mediaName}`,
      notes: `${MEDIA_DIR}/${notesName}`,
    })
    delete remoteDeleted[key]
    deposited += 1
  }

  const deleted = mergeDeletedMaps(remoteDeleted)
  for (const song of mergedSongs.values()) delete deleted[songKey(song)]

  const manifest: SyncManifest = {
    version: 1,
    updatedAt: Date.now(),
    folders: coalescedFolders.sort((a, b) => a.name.localeCompare(b.name)),
    songs: [...mergedSongs.values()].sort((a, b) => b.updatedAt - a.updatedAt || a.title.localeCompare(b.title)),
    deleted,
  }
  await writeFile(dir, MANIFEST_NAME, JSON.stringify(manifest, null, 2))
  await writeFile(
    dir,
    DELETED_NAME,
    JSON.stringify({ version: 1, updatedAt: manifest.updatedAt, deleted }, null, 2),
  )
  return deposited
}

async function ensureWritableSharedFolder(): Promise<FileSystemDirectoryHandle> {
  const status = getSyncStatus()
  if (!status.canLinkFolder) throw new Error(t('syncZipNeedsFolder'))
  if (status.mode !== 'handle') {
    await chooseSyncFolder()
  }
  return linkedDirectory('readwrite')
}

async function importFromFileMap(files: Map<string, Uint8Array | ArrayBuffer | string>): Promise<SyncResult> {
  const { byBase, manifest, deleted } = indexArchiveFiles(files)
  const asBytes = (name: string): Promise<ArrayBuffer | null> => {
    const hit = byBase.get(name)
    if (!hit) return Promise.resolve(null)
    return Promise.resolve(archiveDataToBuffer(hit))
  }
  const asText = async (name: string): Promise<string | null> => {
    const hit = byBase.get(name)
    if (!hit) return null
    return archiveDataToText(hit)
  }
  // Folder/ZIP import mirrors the package: apply shared deletes and drop local songs
  // that are no longer in the package (fixes phone still showing PC-deleted tracks).
  const result = await importLibraryBundle(manifest as LibraryBundle, asBytes, asText, {
    deleted,
    pruneAbsent: true,
  })
  localStorage.setItem(LAST_KEY, String(Date.now()))
  const status = getSyncStatus()
  console.info('[pianosmith import package]', {
    packageSongs: manifest.songs.length,
    pulled: result.pulled,
    removed: result.removed ?? 0,
    deletedKeys: Object.keys(deleted).length,
  })
  // Do not switch sync mode / folder name — ZIP/folder dumps must not replace the shared folder.
  return {
    pulled: result.pulled,
    pushed: 0,
    removed: result.removed ?? 0,
    folderName: status.folderName || t('syncFolder'),
  }
}

export async function importLibraryZip(file: File): Promise<SyncResult> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let unzipped: Record<string, Uint8Array>
  try {
    unzipped = unzipSync(bytes)
  } catch {
    throw new Error(t('syncZipInvalid'))
  }
  const files = new Map<string, Uint8Array>()
  for (const [path, data] of Object.entries(unzipped)) files.set(path, data)

  // Deposit into the linked folder when available, then always mirror the package
  // into IndexedDB with pruneAbsent (syncLibrary merge alone keeps local orphans).
  if (getSyncStatus().canLinkFolder) {
    const dir = await ensureWritableSharedFolder()
    await depositArchiveIntoSharedFolder(dir, files)
  }
  return importFromFileMap(files)
}

/** Import from &lt;input webkitdirectory&gt; or a flat file list that includes the manifest. */
export async function importLibraryFiles(fileList: Iterable<File>): Promise<SyncResult> {
  const files = new Map<string, ArrayBuffer | string>()
  let seenManifest = false
  for (const file of fileList) {
    const relative = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name
    const name = basename(relative)
    if (name === MANIFEST_NAME || name === DELETED_NAME) {
      if (name === MANIFEST_NAME) seenManifest = true
      files.set(relative, await file.text())
    } else {
      files.set(relative, await file.arrayBuffer())
    }
  }
  if (!seenManifest) throw new Error(t('syncZipInvalid'))

  const status = getSyncStatus()
  if (status.canLinkFolder && status.mode === 'handle') {
    const dir = await linkedDirectory('readwrite')
    await depositArchiveIntoSharedFolder(dir, files)
  }

  // Always mirror the package into the local library (Android and PC).
  return importFromFileMap(files)
}

export async function syncLibraryOrExport(): Promise<SyncResult> {
  return syncLibrary()
}

export async function buildLibraryBundle(): Promise<{
  manifest: LibraryBundle
  files: LibraryBundleSongFiles[]
}> {
  // Heal before export/bridge push so the sender also drops duplicate folders.
  await healLibraryFolders()
  const folders = await listAllFolders()
  const songs = await listAllLibrarySongs()
  const files: LibraryBundleSongFiles[] = []
  const manifestSongs: LibraryBundle['songs'] = []

  for (let i = 0; i < songs.length; i++) {
    // Abort if the player started a transcription/open — serializeNotesPayload on
    // ~80 songs freezes the tab while status says "Trascrivo le note…".
    if (typeof document !== 'undefined') {
      const status = document.querySelector('#status')
      if (status && !(status as HTMLElement).hidden) {
        throw new Error('BACKUP_DEFERRED')
      }
    }
    const song = songs[i]
    const fileId = safeFileId(song.id)
    const ext = extensionFor(song.mime, song.kind)
    const mediaName = `${fileId}.${ext}`
    const notesName = `${fileId}.notes.json`
    files.push({
      mediaName,
      notesName,
      data: song.data,
      notesJson: serializeNotesPayload(song),
    })
    manifestSongs.push({
      id: song.id,
      title: song.title,
      kind: song.kind,
      source: song.source,
      mime: song.mime,
      bytes: song.bytes,
      duration: song.duration,
      folderId: song.folderId || '',
      createdAt: song.createdAt,
      updatedAt: song.updatedAt,
      media: mediaName,
      notes: notesName,
      ...songSortOrder(song.sortOrder),
    })
    if (i > 0 && i % 2 === 0) await new Promise<void>((r) => window.setTimeout(r, 0))
  }

  const deleted = mergeDeletedMaps(readTombstones())
  for (const song of manifestSongs) delete deleted[songKey(song)]

  return {
    manifest: {
      version: 1,
      updatedAt: Date.now(),
      folders,
      songs: manifestSongs.sort((a, b) => b.updatedAt - a.updatedAt || a.title.localeCompare(b.title)),
      deleted,
    },
    files,
  }
}

export type LibraryImportProgress = {
  done: number
  total: number
  percent: number
}

export async function importLibraryBundle(
  manifest: LibraryBundle,
  readFileBytes: (name: string) => Promise<ArrayBuffer | null>,
  readNotes: (name: string) => Promise<string | null>,
  options: {
    deleted?: Record<string, number>
    pruneAbsent?: boolean
    onProgress?: (progress: LibraryImportProgress) => void
  } = {},
): Promise<{ pulled: number; removed?: number }> {
  const report = (done: number, total: number) => {
    const safeTotal = Math.max(0, total)
    const percent = safeTotal === 0 ? 100 : Math.min(100, Math.round((done / safeTotal) * 100))
    options.onProgress?.({ done, total: safeTotal, percent })
  }

  const sharedDeleted = mergeDeletedMaps(
    options.deleted,
    (manifest as SyncManifest).deleted,
    readTombstones(),
  )
  await applySharedDeletions(sharedDeleted)

  const localFolders = await listAllFolders()
  // Metas only — loading every audio blob here OOMs Samsung Tizen during bridge receive.
  const localMetas = await listAllLibrarySongMetas()
  const foldersById = new Map<string, LibraryFolder>()
  for (const folder of [...(manifest.folders || []), ...localFolders]) {
    const prev = foldersById.get(folder.id)
    if (!prev || folder.updatedAt >= prev.updatedAt) foldersById.set(folder.id, folder)
  }
  const preferLocal = new Set(localFolders.map((folder) => folder.id))
  const { folders: coalescedFolders, remap: folderRemap } = coalesceFolders(
    [...foldersById.values()],
    preferLocal,
  )

  for (const folder of coalescedFolders) await upsertFolder(folder)

  for (const song of localMetas) {
    const next = resolveFolderId(song.folderId || ROOT_FOLDER_ID, folderRemap)
    if (next !== (song.folderId || ROOT_FOLDER_ID)) {
      await updateLibrarySongFolder(song.id, next)
    }
  }
  await applyFolderRemap(folderRemap, [])

  let pulled = 0
  const keepKeys = new Set<string>()
  const localByKey = new Map(localMetas.map((song) => [songKey(song), song]))
  const entries = manifest.songs || []
  for (const entry of entries) keepKeys.add(songKey(entry))
  const todo = entries.filter((entry) => {
    const key = songKey(entry)
    if (isTombstoned(key, entry.updatedAt || 0)) return false
    const local = localByKey.get(key)
    if (local && local.updatedAt >= entry.updatedAt) return false
    const mediaName = entry.media?.split('/').pop() || entry.media
    const notesName = entry.notes?.split('/').pop() || entry.notes
    return Boolean(mediaName && notesName)
  })
  report(0, todo.length)

  let completed = 0
  for (const entry of todo) {
    const key = songKey(entry)
    const local = localByKey.get(key)
    const mediaName = entry.media?.split('/').pop() || entry.media
    const notesName = entry.notes?.split('/').pop() || entry.notes
    if (!mediaName || !notesName) {
      completed += 1
      report(completed, todo.length)
      continue
    }
    const data = await readFileBytes(mediaName)
    if (!data) {
      completed += 1
      report(completed, todo.length)
      continue
    }
    const payload = parseNotesPayload(await readNotes(notesName))
    const imported: LibrarySong = {
      id: local?.id || entry.id,
      title: entry.title,
      kind: entry.kind,
      source: entry.source,
      mime: entry.mime,
      bytes: data.byteLength,
      duration: entry.duration,
      folderId: resolveFolderId(entry.folderId || ROOT_FOLDER_ID, folderRemap),
      createdAt: entry.createdAt || entry.updatedAt || Date.now(),
      updatedAt: entry.updatedAt || Date.now(),
      data,
      notes: payload.notes,
      ...(payload.levels ? { levels: payload.levels } : {}),
      ...(payload.sheets ? { sheets: payload.sheets } : {}),
      ...songSortOrder(entry.sortOrder),
    }
    await putLibrarySong(imported)
    clearDeletedSong(imported)
    pulled += 1
    completed += 1
    report(completed, todo.length)
  }

  let removed = 0
  if (options.pruneAbsent) {
    removed = await pruneAbsentSongs(keepKeys)
  }
  return { pulled, removed }
}

export async function syncLibrary(): Promise<SyncResult> {
  const dir = await linkedDirectory('readwrite')
  const media = await dir.getDirectoryHandle(MEDIA_DIR, { create: true })
  const remote = parseManifest(await readTextFile(dir, MANIFEST_NAME))
  const remoteDeleted = mergeDeletedMaps(
    remote.deleted,
    parseDeletedMap(await readTextFile(dir, DELETED_NAME)),
    readTombstones(),
  )
  await applySharedDeletions(remoteDeleted)

  const localFolders = await listAllFolders()
  const localSongs = await listAllLibrarySongs()
  const foldersById = new Map<string, LibraryFolder>()
  for (const folder of [...remote.folders, ...localFolders]) {
    const prev = foldersById.get(folder.id)
    if (!prev || folder.updatedAt >= prev.updatedAt) foldersById.set(folder.id, folder)
  }
  // Ensure every song folderId has a folder row (manifest may omit it).
  for (const entry of remote.songs) {
    const id = entry.folderId || ROOT_FOLDER_ID
    if (!id || foldersById.has(id)) continue
    foldersById.set(id, {
      id,
      name: id.slice(0, 8),
      parentId: ROOT_FOLDER_ID,
      createdAt: entry.createdAt || entry.updatedAt || Date.now(),
      updatedAt: entry.updatedAt || Date.now(),
    })
  }
  const preferLocal = new Set(localFolders.map((folder) => folder.id))
  const { folders: coalescedFolders, remap: folderRemap } = coalesceFolders(
    [...foldersById.values()],
    preferLocal,
  )
  const coalescedById = new Map(coalescedFolders.map((folder) => [folder.id, folder]))

  // Always rewrite folder rows after coalesce so parentIds heal (e.g. Magic under the kept Queen).
  for (const folder of coalescedFolders) await upsertFolder(folder)
  await applyFolderRemap(folderRemap, [])

  let pulled = 0
  let skippedMedia = 0
  const localByKey = new Map(localSongs.map((song) => [songKey(song), song]))
  const mergedSongs = new Map<string, LibrarySong>()
  const retainedRemote = new Map<string, SyncSongEntry>()

  for (const song of localSongs) {
    const folderId = resolveFolderId(song.folderId || ROOT_FOLDER_ID, folderRemap)
    const remapped = folderId === (song.folderId || ROOT_FOLDER_ID) ? song : { ...song, folderId }
    if (remapped !== song) await putLibrarySong(remapped)
    mergedSongs.set(songKey(remapped), remapped)
  }

  for (const entry of remote.songs) {
    const key = songKey(entry)
    const folderId = resolveFolderId(entry.folderId || ROOT_FOLDER_ID, folderRemap)
    const remappedEntry: SyncSongEntry = { ...entry, folderId }
    if (isTombstoned(key, entry.updatedAt || 0)) {
      // Local delete wins: drop remote media and keep it out of the rewritten manifest.
      const mediaName = entry.media?.split('/').pop() || entry.media
      const notesName = entry.notes?.split('/').pop() || entry.notes
      if (mediaName) await removeFileIfExists(media, mediaName)
      if (notesName) await removeFileIfExists(media, notesName)
      continue
    }
    const local = localByKey.get(key)
    if (local && local.updatedAt >= entry.updatedAt) {
      // Keep local bytes; still remember remapped folder if local missed a move.
      const localMerged = mergedSongs.get(key)
      if (localMerged && localMerged.folderId !== folderId && entry.updatedAt >= localMerged.updatedAt) {
        const moved = { ...localMerged, folderId }
        await putLibrarySong(moved)
        mergedSongs.set(key, moved)
      }
      continue
    }
    const mediaName = entry.media?.split('/').pop() || entry.media
    const notesName = entry.notes?.split('/').pop() || entry.notes
    if (!mediaName || !notesName) {
      skippedMedia += 1
      retainedRemote.set(key, remappedEntry)
      console.warn('[pianosmith sync] skip song (missing media names)', entry.title, entry.media, entry.notes)
      continue
    }
    const data = await readBinaryFile(media, mediaName)
    if (!data) {
      skippedMedia += 1
      retainedRemote.set(key, remappedEntry)
      console.warn('[pianosmith sync] skip song (unreadable media — is the Drive file online-only?)', entry.title, mediaName)
      continue
    }
    const payload = parseNotesPayload(await readTextFile(media, notesName))
    const imported: LibrarySong = {
      id: local?.id || entry.id,
      title: entry.title,
      kind: entry.kind,
      source: entry.source,
      mime: entry.mime,
      bytes: data.byteLength,
      duration: entry.duration,
      folderId,
      createdAt: entry.createdAt || entry.updatedAt || Date.now(),
      updatedAt: entry.updatedAt || Date.now(),
      data,
      notes: payload.notes,
      ...(payload.levels ? { levels: payload.levels } : {}),
      ...(payload.sheets ? { sheets: payload.sheets } : {}),
      ...songSortOrder(entry.sortOrder),
    }
    await putLibrarySong(imported)
    clearDeletedSong(imported)
    if (imported.folderId) {
      const folder = coalescedById.get(imported.folderId)
      if (folder) await upsertFolder(folder)
    }
    mergedSongs.set(key, imported)
    pulled += 1
  }

  const finalSongs = [...mergedSongs.values()]
  let pushed = 0
  const remoteByKey = new Map(remote.songs.map((song) => [songKey(song), song]))
  const manifestSongs: SyncSongEntry[] = []
  const seenKeys = new Set<string>()

  for (const song of finalSongs) {
    const key = songKey(song)
    seenKeys.add(key)
    const fileId = safeFileId(song.id)
    const ext = extensionFor(song.mime, song.kind)
    const mediaName = `${fileId}.${ext}`
    const notesName = `${fileId}.notes.json`
    const remoteEntry = remoteByKey.get(key)
    const folderId = resolveFolderId(song.folderId || ROOT_FOLDER_ID, folderRemap)
    // Moves only change folderId/updatedAt — rewrite audio only when content identity changes.
    const needsMediaWrite =
      !remoteEntry || remoteEntry.media !== `${MEDIA_DIR}/${mediaName}` || remoteEntry.bytes !== song.bytes || remoteEntry.mime !== song.mime
    const needsNotesWrite = !remoteEntry || song.updatedAt > remoteEntry.updatedAt || needsMediaWrite
    const needsMetaWrite =
      !remoteEntry ||
      resolveFolderId(remoteEntry.folderId || ROOT_FOLDER_ID, folderRemap) !== folderId ||
      remoteEntry.title !== song.title ||
      remoteEntry.updatedAt !== song.updatedAt ||
      remoteEntry.sortOrder !== song.sortOrder
    if (needsMediaWrite) await writeFile(media, mediaName, song.data)
    if (needsNotesWrite) await writeFile(media, notesName, serializeNotesPayload(song))
    if (needsMediaWrite || needsNotesWrite || needsMetaWrite) pushed += 1
    manifestSongs.push({
      id: song.id,
      title: song.title,
      kind: song.kind,
      source: song.source,
      mime: song.mime,
      bytes: song.bytes,
      duration: song.duration,
      folderId,
      createdAt: song.createdAt,
      updatedAt: song.updatedAt,
      media: `${MEDIA_DIR}/${mediaName}`,
      notes: `${MEDIA_DIR}/${notesName}`,
      ...songSortOrder(song.sortOrder),
    })
  }

  // Keep remote-only songs whose media was temporarily unreadable — but never
  // resurrect locally deleted (tombstoned) tracks.
  for (const [key, entry] of retainedRemote) {
    if (seenKeys.has(key) || isTombstoned(key, entry.updatedAt || 0)) continue
    seenKeys.add(key)
    manifestSongs.push(entry)
  }

  const deleted = mergeDeletedMaps(remoteDeleted, readTombstones())
  // Drop tombstones for songs we still keep so a revive path stays clean.
  for (const song of manifestSongs) delete deleted[songKey(song)]
  writeTombstones(deleted)

  const manifest: SyncManifest = {
    version: 1,
    updatedAt: Date.now(),
    folders: coalescedFolders.sort((a, b) => a.name.localeCompare(b.name)),
    songs: manifestSongs.sort((a, b) => b.updatedAt - a.updatedAt || a.title.localeCompare(b.title)),
    deleted,
  }
  await writeFile(dir, MANIFEST_NAME, JSON.stringify(manifest, null, 2))
  await writeFile(
    dir,
    DELETED_NAME,
    JSON.stringify({ version: 1, updatedAt: manifest.updatedAt, deleted }, null, 2),
  )

  const folderName = dir.name || localStorage.getItem(NAME_KEY) || t('syncFolder')
  localStorage.setItem(NAME_KEY, folderName)
  localStorage.setItem(LAST_KEY, String(manifest.updatedAt))

  console.info('[pianosmith sync]', {
    remoteSongs: remote.songs.length,
    remoteFolders: remote.folders.length,
    localSongs: localSongs.length,
    pulled,
    pushed,
    skippedMedia,
    foldersUpserted: coalescedFolders.length,
    deleted: Object.keys(deleted).length,
    folderRemap: [...folderRemap.entries()],
    coalesced: coalescedFolders.map((f) => ({ id: f.id, name: f.name, parentId: f.parentId })),
  })

  return {
    pulled,
    pushed,
    folderName,
    skippedMedia,
    foldersUpserted: coalescedFolders.length,
  }
}
