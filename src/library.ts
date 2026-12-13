import { localeTag, t } from './i18n'
import { cloneStoredSheets } from './prepare'
import type { DifficultyLevels, DifficultySheets, RawNote } from './types'

const DB_NAME = 'pianosmith'
/** v4: song rows are metadata only; audio/notes/levels/sheets live in songPayloads. */
const DB_VERSION = 4
const SONGS = 'songs'
const PAYLOADS = 'songPayloads'
const FOLDERS = 'folders'
const SYNC = 'sync'
/** Soft cap for newly saved songs only — sync/import must not prune the library mid-merge. */
const MAX_SONGS = 200
const MAX_BYTES = 512 * 1024 * 1024

export const SYNC_DIR_KEY = 'directory'

export const ROOT_FOLDER_ID = ''

export type LibraryKind = 'audio' | 'midi'

export interface LibraryFolder {
  id: string
  name: string
  parentId: string
  createdAt: number
  updatedAt: number
}

export interface LibrarySongMeta {
  id: string
  title: string
  kind: LibraryKind
  source: string
  mime: string
  bytes: number
  duration: number
  folderId: string
  createdAt: number
  updatedAt: number
}

export interface LibrarySong extends LibrarySongMeta {
  data: ArrayBuffer
  /** Original raw pitches (legacy + re-prepare source). */
  notes: RawNote[]
  /** Prepared difficulty 0…10 arrangements (hand + color). Absent on legacy songs. */
  levels?: DifficultyLevels
  /** Sheet analysis (key/meter/chords/rhythms) per difficulty. */
  sheets?: DifficultySheets
}

type SongPayload = {
  id: string
  data: ArrayBuffer
  notes: RawNote[]
  levels?: DifficultyLevels
  sheets?: DifficultySheets
}

export type LibrarySongInput = {
  title: string
  kind: LibraryKind
  source: string
  mime: string
  data: ArrayBuffer
  notes: RawNote[]
  levels?: DifficultyLevels
  sheets?: DifficultySheets
  duration: number
  folderId?: string
}

function cloneRawNotes(notes: RawNote[]): RawNote[] {
  return notes.map((note) => ({
    midi: note.midi,
    start: note.start,
    end: note.end,
    velocity: note.velocity,
  }))
}

function cloneLevels(levels: DifficultyLevels | undefined): DifficultyLevels | undefined {
  if (!levels || levels.length !== 11) return undefined
  return levels.map((level) =>
    level.map((note) => ({
      midi: note.midi,
      start: note.start,
      end: note.end,
      velocity: note.velocity,
      hand: note.hand === 'left' ? 'left' : 'right',
      color: [note.color[0], note.color[1], note.color[2]] as [number, number, number],
    })),
  )
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error(t('idbOpFailed')))
  })
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error || new Error(t('idbTxFailed')))
    tx.onabort = () => reject(tx.error || new Error(t('idbTxAborted')))
  })
}

function ensureSongIndexes(store: IDBObjectStore): void {
  if (!store.indexNames.contains('updatedAt')) store.createIndex('updatedAt', 'updatedAt')
  // Non-unique: a unique index aborts upgradeneeded on Tizen/Chromium when duplicates
  // (or multiple empty sources) already exist in the store.
  if (!store.indexNames.contains('source')) store.createIndex('source', 'source')
  if (!store.indexNames.contains('folderId')) store.createIndex('folderId', 'folderId')
}

function ensureFolderIndexes(store: IDBObjectStore): void {
  if (!store.indexNames.contains('parentId')) store.createIndex('parentId', 'parentId')
  if (!store.indexNames.contains('updatedAt')) store.createIndex('updatedAt', 'updatedAt')
}

function isUpgradeAbortError(error: unknown): boolean {
  const message = String(
    error && typeof error === 'object' && 'message' in error
      ? (error as { message?: unknown }).message
      : error || '',
  )
  return /upgradeneeded|version.?change transaction was aborted/i.test(message)
}

function deleteLibraryDb(): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error || new Error(t('idbUnavailable')))
    request.onblocked = () => resolve()
  })
}

/**
 * Move legacy embedded song blobs into songPayloads in normal readwrite txs.
 * Must NOT run inside onupgradeneeded — large puts there abort on Tizen Smart TV.
 */
async function migrateLegacySongsToPayloads(db: IDBDatabase): Promise<void> {
  if (!db.objectStoreNames.contains(SONGS) || !db.objectStoreNames.contains(PAYLOADS)) return

  const ids: string[] = await (async () => {
    const tx = db.transaction(SONGS, 'readonly')
    const rows = (await requestToPromise(tx.objectStore(SONGS).getAll())) as Array<
      LibrarySongMeta & { data?: ArrayBuffer; notes?: RawNote[]; levels?: DifficultyLevels; sheets?: DifficultySheets }
    >
    await txDone(tx)
    return rows.filter((row) => row.data instanceof ArrayBuffer).map((row) => row.id)
  })()

  for (const id of ids) {
    const tx = db.transaction([SONGS, PAYLOADS], 'readwrite')
    const songs = tx.objectStore(SONGS)
    const payloads = tx.objectStore(PAYLOADS)
    const row = (await requestToPromise(songs.get(id))) as
      | (LibrarySongMeta & {
          data?: ArrayBuffer
          notes?: RawNote[]
          levels?: DifficultyLevels
          sheets?: DifficultySheets
        })
      | undefined
    if (!row || !(row.data instanceof ArrayBuffer)) {
      await txDone(tx)
      continue
    }
    const folderId = typeof row.folderId === 'string' ? row.folderId : ROOT_FOLDER_ID
    const payload: SongPayload = {
      id: row.id,
      data: row.data,
      notes: Array.isArray(row.notes) ? row.notes : [],
    }
    if (row.levels) payload.levels = row.levels
    if (row.sheets) payload.sheets = row.sheets
    payloads.put(payload)
    songs.put({
      id: row.id,
      title: row.title,
      kind: row.kind,
      source: row.source,
      mime: row.mime,
      bytes: row.bytes,
      duration: row.duration,
      folderId,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    } satisfies LibrarySongMeta)
    await txDone(tx)
  }
}

function openDbOnce(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      const tx = request.transaction
      if (!tx) return

      // Schema only — never migrate audio/notes here (Tizen aborts large upgrade txs).
      if (!db.objectStoreNames.contains(SONGS)) {
        const store = db.createObjectStore(SONGS, { keyPath: 'id' })
        ensureSongIndexes(store)
      } else {
        ensureSongIndexes(tx.objectStore(SONGS))
      }

      if (!db.objectStoreNames.contains(PAYLOADS)) {
        db.createObjectStore(PAYLOADS, { keyPath: 'id' })
      }

      if (!db.objectStoreNames.contains(FOLDERS)) {
        const folders = db.createObjectStore(FOLDERS, { keyPath: 'id' })
        ensureFolderIndexes(folders)
      } else {
        ensureFolderIndexes(tx.objectStore(FOLDERS))
      }

      if (!db.objectStoreNames.contains(SYNC)) {
        db.createObjectStore(SYNC)
      }

      tx.onabort = () => {
        /* surfaced via request.onerror */
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error(t('idbUnavailable')))
    request.onblocked = () => {
      /* another connection must close; onversionchange handlers close ours */
    }
  })
}

async function openDb(): Promise<IDBDatabase> {
  try {
    return await openDbOnce()
  } catch (error) {
    // Broken mid-upgrade DBs on Tizen stay unopenable until wiped; empty DB can then receive sync.
    if (!isUpgradeAbortError(error)) throw error
    try {
      await deleteLibraryDb()
    } catch {
      /* still retry open below */
    }
    return openDbOnce()
  }
}

let dbPromise: Promise<IDBDatabase> | null = null
let migratingLegacy: Promise<void> | null = null

function attachDb(db: IDBDatabase): IDBDatabase {
  db.onclose = () => {
    dbPromise = null
    migratingLegacy = null
  }
  db.onversionchange = () => {
    db.close()
    dbPromise = null
    migratingLegacy = null
  }
  return db
}

async function ensureMigrated(db: IDBDatabase): Promise<IDBDatabase> {
  if (!migratingLegacy) {
    migratingLegacy = migrateLegacySongsToPayloads(db).catch((error) => {
      migratingLegacy = null
      throw error
    })
  }
  await migratingLegacy
  return db
}

function getDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = openDb()
      .then((db) => attachDb(db))
      .then((db) => ensureMigrated(db))
      .catch((error) => {
        dbPromise = null
        migratingLegacy = null
        throw error
      })
  }
  return dbPromise
}

async function withDb<T>(fn: (db: IDBDatabase) => Promise<T>): Promise<T> {
  return fn(await getDb())
}

function sourceKey(source: string): string {
  return source.trim().slice(0, 500) || `local:${Date.now()}`
}

function newId(prefix: string): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function cleanName(name: string): string {
  return name.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
}

function normalizeMeta(row: LibrarySongMeta): LibrarySongMeta {
  return {
    id: row.id,
    title: row.title,
    kind: row.kind,
    source: row.source,
    mime: row.mime,
    bytes: row.bytes,
    duration: row.duration,
    folderId: row.folderId || ROOT_FOLDER_ID,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function toMeta(song: LibrarySong | LibrarySongMeta): LibrarySongMeta {
  return normalizeMeta(song)
}

function buildPayload(song: {
  id: string
  data: ArrayBuffer
  notes: RawNote[]
  levels?: DifficultyLevels
  sheets?: DifficultySheets
}): SongPayload {
  const levels = cloneLevels(song.levels)
  const sheets = cloneStoredSheets(song.sheets)
  const payload: SongPayload = {
    id: song.id,
    data: song.data,
    notes: cloneRawNotes(song.notes),
  }
  if (levels) payload.levels = levels
  if (sheets) payload.sheets = sheets
  return payload
}

function mergeSong(meta: LibrarySongMeta, payload: SongPayload | undefined): LibrarySong | null {
  if (!payload) return null
  const song: LibrarySong = {
    ...normalizeMeta(meta),
    data: payload.data,
    notes: payload.notes || [],
  }
  if (payload.levels) song.levels = payload.levels
  if (payload.sheets) song.sheets = payload.sheets
  return song
}

function sortMetas(rows: LibrarySongMeta[], locale = localeTag()): LibrarySongMeta[] {
  return rows
    .map(normalizeMeta)
    .sort((a, b) => b.updatedAt - a.updatedAt || a.title.localeCompare(b.title, locale))
}

function readAllMetas(store: IDBObjectStore): Promise<LibrarySongMeta[]> {
  return requestToPromise(store.getAll() as IDBRequest<LibrarySongMeta[]>).then(sortMetas)
}

let libraryReady: Promise<void> | null = null
let libraryMutationListener: (() => void) | null = null

/** Desktop backup / sync hooks — fired after local library writes. */
export function setLibraryMutationListener(listener: (() => void) | null): void {
  libraryMutationListener = listener
}

function notifyLibraryChanged(): void {
  try {
    libraryMutationListener?.()
  } catch {
    /* ignore listener errors */
  }
}

/** Warm IndexedDB on Tizen/WebView before the first library UI open. */
export function ensureLibraryReady(): Promise<void> {
  if (!libraryReady) {
    libraryReady = withDb(async (db) => {
      const stores = db.objectStoreNames.contains(PAYLOADS) ? [SONGS, PAYLOADS, FOLDERS] : [SONGS, FOLDERS]
      const tx = db.transaction(stores, 'readonly')
      await Promise.all([
        requestToPromise(tx.objectStore(SONGS).count()),
        requestToPromise(tx.objectStore(FOLDERS).count()),
      ])
      await txDone(tx)
    }).then(
      () => undefined,
      () => undefined,
    )
  }
  return libraryReady
}

export async function countLibrarySongs(): Promise<number> {
  return withDb(async (db) => {
    const tx = db.transaction(SONGS, 'readonly')
    const count = await requestToPromise(tx.objectStore(SONGS).count())
    await txDone(tx)
    return count
  })
}

export async function listLibrarySongs(folderId = ROOT_FOLDER_ID): Promise<LibrarySongMeta[]> {
  return withDb(async (db) => {
    const tx = db.transaction(SONGS, 'readonly')
    const store = tx.objectStore(SONGS)
    const target = folderId || ROOT_FOLDER_ID
    const rows = store.indexNames.contains('folderId')
      ? ((await requestToPromise(store.index('folderId').getAll(target))) as LibrarySongMeta[])
      : ((await requestToPromise(store.getAll())) as LibrarySongMeta[]).filter(
          (row) => (row.folderId || ROOT_FOLDER_ID) === target,
        )
    await txDone(tx)
    return sortMetas(rows, 'it')
  })
}

/** Metadata for every song — browse/heal without loading audio into RAM. */
export async function listAllLibrarySongMetas(): Promise<LibrarySongMeta[]> {
  return withDb(async (db) => {
    const tx = db.transaction(SONGS, 'readonly')
    const rows = await readAllMetas(tx.objectStore(SONGS))
    await txDone(tx)
    return rows
  })
}

export async function listAllLibrarySongs(): Promise<LibrarySong[]> {
  return withDb(async (db) => {
    const stores = db.objectStoreNames.contains(PAYLOADS) ? [SONGS, PAYLOADS] : [SONGS]
    const tx = db.transaction(stores, 'readonly')
    const metaStore = tx.objectStore(SONGS)
    const payloadStore = db.objectStoreNames.contains(PAYLOADS) ? tx.objectStore(PAYLOADS) : null
    const metas = (await requestToPromise(metaStore.getAll())) as LibrarySongMeta[]
    const songs: LibrarySong[] = []
    for (const meta of metas) {
      if (payloadStore) {
        const payload = (await requestToPromise(payloadStore.get(meta.id))) as SongPayload | undefined
        const song = mergeSong(meta, payload)
        if (song) songs.push(song)
        continue
      }
      // Pre-v4 fallback (should not happen after upgrade).
      const legacy = meta as LibrarySong
      if (legacy.data instanceof ArrayBuffer) {
        songs.push({ ...legacy, folderId: legacy.folderId || ROOT_FOLDER_ID })
      }
    }
    await txDone(tx)
    return songs.sort((a, b) => b.updatedAt - a.updatedAt || a.title.localeCompare(b.title, localeTag()))
  })
}

/** Patch folderId without touching audio/notes payloads. */
export async function updateLibrarySongFolder(id: string, folderId: string): Promise<void> {
  await withDb(async (db) => {
    const tx = db.transaction(SONGS, 'readwrite')
    const store = tx.objectStore(SONGS)
    const row = (await requestToPromise(store.get(id))) as LibrarySongMeta | undefined
    if (!row) {
      await txDone(tx)
      return
    }
    row.folderId = folderId || ROOT_FOLDER_ID
    store.put(normalizeMeta(row))
    await txDone(tx)
  })
}

export async function putLibrarySong(song: LibrarySong): Promise<LibrarySongMeta> {
  const meta = await withDb(async (db) => {
    const tx = db.transaction([SONGS, PAYLOADS], 'readwrite')
    const next = toMeta({
      ...song,
      folderId: song.folderId || ROOT_FOLDER_ID,
      bytes: song.data.byteLength,
    })
    tx.objectStore(SONGS).put(next)
    tx.objectStore(PAYLOADS).put(buildPayload(song))
    await txDone(tx)
    return next
  })
  notifyLibraryChanged()
  return meta
}

export async function upsertFolder(folder: LibraryFolder): Promise<void> {
  await withDb(async (db) => {
    const tx = db.transaction(FOLDERS, 'readwrite')
    tx.objectStore(FOLDERS).put({
      ...folder,
      parentId: folder.parentId || ROOT_FOLDER_ID,
      name: cleanName(folder.name) || folder.name,
    })
    await txDone(tx)
  })
  notifyLibraryChanged()
}

/** Delete a folder row without emptiness checks (sync coalesce cleanup). */
export async function deleteFolderRecord(id: string): Promise<void> {
  if (!id) return
  await withDb(async (db) => {
    const tx = db.transaction(FOLDERS, 'readwrite')
    tx.objectStore(FOLDERS).delete(id)
    await txDone(tx)
  })
  notifyLibraryChanged()
}

export async function getSyncDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
  return withDb(async (db) => {
    if (!db.objectStoreNames.contains(SYNC)) return null
    const tx = db.transaction(SYNC, 'readonly')
    const row = await requestToPromise(tx.objectStore(SYNC).get(SYNC_DIR_KEY))
    await txDone(tx)
    return (row as FileSystemDirectoryHandle | undefined) || null
  })
}

export async function setSyncDirectoryHandle(handle: FileSystemDirectoryHandle | null): Promise<void> {
  await withDb(async (db) => {
    const tx = db.transaction(SYNC, 'readwrite')
    const store = tx.objectStore(SYNC)
    if (handle) store.put(handle, SYNC_DIR_KEY)
    else store.delete(SYNC_DIR_KEY)
    await txDone(tx)
  })
}

export async function listFolders(parentId = ROOT_FOLDER_ID): Promise<LibraryFolder[]> {
  return withDb(async (db) => {
    const tx = db.transaction(FOLDERS, 'readonly')
    const store = tx.objectStore(FOLDERS)
    const rows = (await requestToPromise(store.getAll())) as LibraryFolder[]
    await txDone(tx)
    return rows
      .filter((row) => (row.parentId || ROOT_FOLDER_ID) === parentId)
      .sort((a, b) => a.name.localeCompare(b.name, 'it'))
  })
}

export async function listAllFolders(): Promise<LibraryFolder[]> {
  return withDb(async (db) => {
    const tx = db.transaction(FOLDERS, 'readonly')
    const rows = (await requestToPromise(tx.objectStore(FOLDERS).getAll())) as LibraryFolder[]
    await txDone(tx)
    return rows.sort((a, b) => a.name.localeCompare(b.name, 'it'))
  })
}

export async function getFolder(id: string): Promise<LibraryFolder | null> {
  if (!id) return null
  return withDb(async (db) => {
    const tx = db.transaction(FOLDERS, 'readonly')
    const row = (await requestToPromise(tx.objectStore(FOLDERS).get(id))) as LibraryFolder | undefined
    await txDone(tx)
    return row || null
  })
}

export async function folderPath(folderId: string): Promise<LibraryFolder[]> {
  if (!folderId) return []
  const folders = await listAllFolders()
  const byId = new Map(folders.map((folder) => [folder.id, folder]))
  const path: LibraryFolder[] = []
  let current: string | undefined = folderId
  const seen = new Set<string>()
  while (current && !seen.has(current)) {
    seen.add(current)
    const folder = byId.get(current)
    if (!folder) break
    path.unshift(folder)
    current = folder.parentId || undefined
  }
  return path
}

export async function folderOptions(): Promise<Array<{ id: string; label: string }>> {
  const folders = await listAllFolders()
  const byId = new Map(folders.map((folder) => [folder.id, folder]))
  const labelFor = (id: string): string => {
    const parts: string[] = []
    let current: string | undefined = id
    const seen = new Set<string>()
    while (current && !seen.has(current)) {
      seen.add(current)
      const folder = byId.get(current)
      if (!folder) break
      parts.unshift(folder.name)
      current = folder.parentId || undefined
    }
    return parts.join(' / ') || t('folder')
  }
  return [
    { id: ROOT_FOLDER_ID, label: t('savedSongs') },
    ...folders
      .map((folder) => ({ id: folder.id, label: labelFor(folder.id) }))
      .sort((a, b) => a.label.localeCompare(b.label, localeTag())),
  ]
}

/** Folder destinations excluding `folderId` and its descendants (no cycles). */
export async function folderMoveOptions(folderId: string): Promise<Array<{ id: string; label: string }>> {
  if (!folderId) return folderOptions()
  const folders = await listAllFolders()
  const blocked = new Set<string>([folderId])
  let grew = true
  while (grew) {
    grew = false
    for (const folder of folders) {
      const parent = folder.parentId || ROOT_FOLDER_ID
      if (!blocked.has(parent) || blocked.has(folder.id)) continue
      blocked.add(folder.id)
      grew = true
    }
  }
  return (await folderOptions()).filter((option) => !blocked.has(option.id))
}

export async function createFolder(name: string, parentId = ROOT_FOLDER_ID): Promise<LibraryFolder> {
  const cleaned = cleanName(name)
  if (!cleaned) throw new Error(t('folderNameRequired'))
  const siblings = await listFolders(parentId)
  if (siblings.some((folder) => folder.name.toLowerCase() === cleaned.toLowerCase())) {
    throw new Error(t('folderExists'))
  }
  const now = Date.now()
  const folder: LibraryFolder = {
    id: newId('folder'),
    name: cleaned,
    parentId: parentId || ROOT_FOLDER_ID,
    createdAt: now,
    updatedAt: now,
  }
  await withDb(async (db) => {
    const tx = db.transaction(FOLDERS, 'readwrite')
    tx.objectStore(FOLDERS).put(folder)
    await txDone(tx)
  })
  notifyLibraryChanged()
  return folder
}

export async function renameFolder(id: string, name: string): Promise<LibraryFolder> {
  if (!id) throw new Error(t('folderInvalid'))
  const cleaned = cleanName(name)
  if (!cleaned) throw new Error(t('folderNameRequired'))
  const folder = await withDb(async (db) => {
    const tx = db.transaction(FOLDERS, 'readwrite')
    const store = tx.objectStore(FOLDERS)
    const row = (await requestToPromise(store.get(id))) as LibraryFolder | undefined
    if (!row) throw new Error(t('folderNotFound'))
    const parentId = row.parentId || ROOT_FOLDER_ID
    const siblings = ((await requestToPromise(store.getAll())) as LibraryFolder[]).filter(
      (sibling) => sibling.id !== id && (sibling.parentId || ROOT_FOLDER_ID) === parentId,
    )
    if (siblings.some((sibling) => sibling.name.toLowerCase() === cleaned.toLowerCase())) {
      throw new Error(t('folderExists'))
    }
    row.name = cleaned
    row.updatedAt = Date.now()
    store.put(row)
    await txDone(tx)
    return row
  })
  notifyLibraryChanged()
  return folder
}

export async function renameLibrarySong(id: string, title: string): Promise<LibrarySongMeta> {
  const cleaned = title.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180)
  if (!cleaned) throw new Error(t('songNameRequired'))
  const meta = await withDb(async (db) => {
    const tx = db.transaction(SONGS, 'readwrite')
    const store = tx.objectStore(SONGS)
    const song = (await requestToPromise(store.get(id))) as LibrarySongMeta | undefined
    if (!song) throw new Error(t('songNotFound'))
    song.title = cleaned
    song.updatedAt = Date.now()
    const next = normalizeMeta(song)
    store.put(next)
    await txDone(tx)
    return next
  })
  notifyLibraryChanged()
  return meta
}

export async function removeFolder(id: string): Promise<void> {
  if (!id) throw new Error(t('folderInvalid'))
  const [children, songs] = await Promise.all([listFolders(id), listLibrarySongs(id)])
  if (children.length > 0 || songs.length > 0) {
    throw new Error(t('folderNotEmpty'))
  }
  await withDb(async (db) => {
    const tx = db.transaction(FOLDERS, 'readwrite')
    tx.objectStore(FOLDERS).delete(id)
    await txDone(tx)
  })
  notifyLibraryChanged()
}

export async function getLibrarySong(id: string): Promise<LibrarySong | null> {
  return withDb(async (db) => {
    const stores = db.objectStoreNames.contains(PAYLOADS) ? [SONGS, PAYLOADS] : [SONGS]
    const tx = db.transaction(stores, 'readonly')
    const meta = (await requestToPromise(tx.objectStore(SONGS).get(id))) as LibrarySongMeta | undefined
    if (!meta) {
      await txDone(tx)
      return null
    }
    if (!db.objectStoreNames.contains(PAYLOADS)) {
      await txDone(tx)
      const legacy = meta as LibrarySong
      return legacy.data instanceof ArrayBuffer ? { ...legacy, folderId: legacy.folderId || ROOT_FOLDER_ID } : null
    }
    const payload = (await requestToPromise(tx.objectStore(PAYLOADS).get(id))) as SongPayload | undefined
    await txDone(tx)
    return mergeSong(meta, payload)
  })
}

async function findMetaBySource(store: IDBObjectStore, source: string): Promise<LibrarySongMeta | null> {
  const index = store.index('source')
  const row = (await requestToPromise(index.get(source))) as LibrarySongMeta | undefined
  return row || null
}

async function prune(metaStore: IDBObjectStore, payloadStore: IDBObjectStore, keepId: string): Promise<void> {
  const rows = ((await requestToPromise(metaStore.getAll())) as LibrarySongMeta[]).sort(
    (a, b) => a.updatedAt - b.updatedAt,
  )
  let total = rows.reduce((sum, row) => sum + (row.bytes || 0), 0)
  while (rows.length > MAX_SONGS || total > MAX_BYTES) {
    const oldest = rows.find((row) => row.id !== keepId) || rows[0]
    if (!oldest) break
    total -= oldest.bytes || 0
    rows.splice(rows.indexOf(oldest), 1)
    metaStore.delete(oldest.id)
    payloadStore.delete(oldest.id)
  }
}

export async function saveLibrarySong(input: LibrarySongInput): Promise<LibrarySongMeta> {
  const source = sourceKey(input.source)
  const now = Date.now()
  const meta = await withDb(async (db) => {
    const tx = db.transaction([SONGS, PAYLOADS], 'readwrite')
    const metaStore = tx.objectStore(SONGS)
    const payloadStore = tx.objectStore(PAYLOADS)
    const existing = await findMetaBySource(metaStore, source)
    const levels = cloneLevels(input.levels)
    const sheets = cloneStoredSheets(input.sheets)
    const next: LibrarySongMeta = {
      id: existing?.id || newId('song'),
      title: input.title.slice(0, 180) || 'Audio',
      kind: input.kind,
      source,
      mime: input.mime || 'application/octet-stream',
      bytes: input.data.byteLength,
      duration: input.duration || 0,
      folderId: existing?.folderId ?? input.folderId ?? ROOT_FOLDER_ID,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    }
    metaStore.put(next)
    payloadStore.put(
      buildPayload({
        id: next.id,
        data: input.data,
        notes: input.notes,
        levels: levels,
        sheets: sheets,
      }),
    )
    await prune(metaStore, payloadStore, next.id)
    await txDone(tx)
    return next
  })
  notifyLibraryChanged()
  return meta
}

export async function moveLibrarySong(id: string, folderId: string): Promise<void> {
  await withDb(async (db) => {
    const tx = db.transaction([SONGS, FOLDERS], 'readwrite')
    const songs = tx.objectStore(SONGS)
    const song = (await requestToPromise(songs.get(id))) as LibrarySongMeta | undefined
    if (!song) throw new Error(t('songNotFound'))
    const target = folderId || ROOT_FOLDER_ID
    if (target) {
      const folder = (await requestToPromise(tx.objectStore(FOLDERS).get(target))) as LibraryFolder | undefined
      if (!folder) throw new Error(t('folderNotFound'))
    }
    song.folderId = target
    song.updatedAt = Date.now()
    songs.put(normalizeMeta(song))
    await txDone(tx)
  })
  notifyLibraryChanged()
}

export async function moveFolder(id: string, parentId: string): Promise<void> {
  if (!id) throw new Error(t('folderInvalid'))
  const target = parentId || ROOT_FOLDER_ID
  if (target === id) throw new Error(t('folderMoveIntoSelf'))

  const folders = await listAllFolders()
  const byId = new Map(folders.map((folder) => [folder.id, folder]))
  const folder = byId.get(id)
  if (!folder) throw new Error(t('folderNotFound'))
  if ((folder.parentId || ROOT_FOLDER_ID) === target) return

  if (target) {
    if (!byId.has(target)) throw new Error(t('folderNotFound'))
    // Walking up from the destination must not hit the folder being moved.
    let cursor: string | undefined = target
    const seen = new Set<string>()
    while (cursor && !seen.has(cursor)) {
      if (cursor === id) throw new Error(t('folderMoveIntoSelf'))
      seen.add(cursor)
      cursor = byId.get(cursor)?.parentId || undefined
    }
  }

  const siblings = folders.filter(
    (row) => row.id !== id && (row.parentId || ROOT_FOLDER_ID) === target,
  )
  if (siblings.some((row) => row.name.toLowerCase() === folder.name.toLowerCase())) {
    throw new Error(t('folderExists'))
  }

  await withDb(async (db) => {
    const tx = db.transaction(FOLDERS, 'readwrite')
    const store = tx.objectStore(FOLDERS)
    const row = (await requestToPromise(store.get(id))) as LibraryFolder | undefined
    if (!row) throw new Error(t('folderNotFound'))
    row.parentId = target
    row.updatedAt = Date.now()
    store.put(row)
    await txDone(tx)
  })
  notifyLibraryChanged()
}

export async function removeLibrarySong(id: string): Promise<void> {
  await withDb(async (db) => {
    const stores = db.objectStoreNames.contains(PAYLOADS) ? [SONGS, PAYLOADS] : [SONGS]
    const tx = db.transaction(stores, 'readwrite')
    tx.objectStore(SONGS).delete(id)
    if (db.objectStoreNames.contains(PAYLOADS)) tx.objectStore(PAYLOADS).delete(id)
    await txDone(tx)
  })
  notifyLibraryChanged()
}

export function fileSourceKey(file: File): string {
  return `file:${file.name}:${file.size}:${file.lastModified}`
}

export function linkSourceKey(url: string): string {
  return `link:${url.trim()}`
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return ''
  const minutes = Math.floor(seconds / 60)
  const rest = Math.floor(seconds % 60)
  return `${minutes}:${rest.toString().padStart(2, '0')}`
}
