import { localeTag, t } from './i18n'
import { cloneStoredSheets } from './prepare'
import type { DifficultyLevels, DifficultySheets, RawNote } from './types'

const DB_NAME = 'pianosmith'
const DB_VERSION = 3
const SONGS = 'songs'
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

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      const tx = request.transaction
      if (!db.objectStoreNames.contains(SONGS)) {
        const store = db.createObjectStore(SONGS, { keyPath: 'id' })
        store.createIndex('updatedAt', 'updatedAt')
        store.createIndex('source', 'source', { unique: true })
        store.createIndex('folderId', 'folderId')
      } else if (tx) {
        const store = tx.objectStore(SONGS)
        if (!store.indexNames.contains('folderId')) store.createIndex('folderId', 'folderId')
      }
      if (!db.objectStoreNames.contains(FOLDERS)) {
        const folders = db.createObjectStore(FOLDERS, { keyPath: 'id' })
        folders.createIndex('parentId', 'parentId')
        folders.createIndex('updatedAt', 'updatedAt')
      }
      if (!db.objectStoreNames.contains(SYNC)) {
        db.createObjectStore(SYNC)
      }
    }
    request.onsuccess = async () => {
      const db = request.result
      try {
        await migrateSongs(db)
        resolve(db)
      } catch (error) {
        db.close()
        reject(error)
      }
    }
    request.onerror = () => reject(request.error || new Error(t('idbUnavailable')))
  })
}

async function migrateSongs(db: IDBDatabase): Promise<void> {
  if (!db.objectStoreNames.contains(SONGS)) return
  const tx = db.transaction(SONGS, 'readwrite')
  const store = tx.objectStore(SONGS)
  const rows = (await requestToPromise(store.getAll())) as Array<LibrarySong & { folderId?: string }>
  for (const row of rows) {
    if (typeof row.folderId === 'string') continue
    row.folderId = ROOT_FOLDER_ID
    store.put(row)
  }
  await txDone(tx)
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

function toMeta(song: LibrarySong): LibrarySongMeta {
  return {
    id: song.id,
    title: song.title,
    kind: song.kind,
    source: song.source,
    mime: song.mime,
    bytes: song.bytes,
    duration: song.duration,
    folderId: song.folderId || ROOT_FOLDER_ID,
    createdAt: song.createdAt,
    updatedAt: song.updatedAt,
  }
}

async function withDb<T>(fn: (db: IDBDatabase) => Promise<T>): Promise<T> {
  const db = await openDb()
  try {
    return await fn(db)
  } finally {
    db.close()
  }
}

/** Walk songs one row at a time and keep only metadata (no audio/notes buffers). */
function readSongMetas(store: IDBObjectStore): Promise<LibrarySongMeta[]> {
  return new Promise((resolve, reject) => {
    const rows: LibrarySongMeta[] = []
    const request = store.openCursor()
    request.onerror = () => reject(request.error || new Error(t('idbOpFailed')))
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor) {
        resolve(rows)
        return
      }
      rows.push(toMeta(cursor.value as LibrarySong))
      cursor.continue()
    }
  })
}

let libraryReady: Promise<void> | null = null

/** Warm IndexedDB on Tizen/WebView before the first library UI open. */
export function ensureLibraryReady(): Promise<void> {
  if (!libraryReady) {
    libraryReady = withDb(async (db) => {
      const tx = db.transaction([SONGS, FOLDERS], 'readonly')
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
    const rows = await readSongMetas(tx.objectStore(SONGS))
    await txDone(tx)
    return rows
      .filter((row) => (row.folderId || ROOT_FOLDER_ID) === folderId)
      .sort((a, b) => b.updatedAt - a.updatedAt || a.title.localeCompare(b.title, 'it'))
  })
}

/** Metadata for every song — safe for browser/heal without loading audio into RAM. */
export async function listAllLibrarySongMetas(): Promise<LibrarySongMeta[]> {
  return withDb(async (db) => {
    const tx = db.transaction(SONGS, 'readonly')
    const rows = await readSongMetas(tx.objectStore(SONGS))
    await txDone(tx)
    return rows
      .map((row) => ({ ...row, folderId: row.folderId || ROOT_FOLDER_ID }))
      .sort((a, b) => b.updatedAt - a.updatedAt || a.title.localeCompare(b.title, localeTag()))
  })
}

export async function listAllLibrarySongs(): Promise<LibrarySong[]> {
  return withDb(async (db) => {
    const tx = db.transaction(SONGS, 'readonly')
    const store = tx.objectStore(SONGS)
    // Prefer a cursor so Tizen does not allocate one giant getAll() of every audio buffer.
    const rows: LibrarySong[] = await new Promise((resolve, reject) => {
      const out: LibrarySong[] = []
      const request = store.openCursor()
      request.onerror = () => reject(request.error || new Error(t('idbOpFailed')))
      request.onsuccess = () => {
        const cursor = request.result
        if (!cursor) {
          resolve(out)
          return
        }
        const row = cursor.value as LibrarySong
        out.push({ ...row, folderId: row.folderId || ROOT_FOLDER_ID })
        cursor.continue()
      }
    })
    await txDone(tx)
    return rows.sort((a, b) => b.updatedAt - a.updatedAt || a.title.localeCompare(b.title, localeTag()))
  })
}

/** Patch folderId without rewriting notes/audio when heal only moves a song. */
export async function updateLibrarySongFolder(id: string, folderId: string): Promise<void> {
  await withDb(async (db) => {
    const tx = db.transaction(SONGS, 'readwrite')
    const store = tx.objectStore(SONGS)
    const row = (await requestToPromise(store.get(id))) as LibrarySong | undefined
    if (!row) {
      await txDone(tx)
      return
    }
    row.folderId = folderId || ROOT_FOLDER_ID
    store.put(row)
    await txDone(tx)
  })
}

export async function putLibrarySong(song: LibrarySong): Promise<LibrarySongMeta> {
  return withDb(async (db) => {
    const tx = db.transaction(SONGS, 'readwrite')
    const store = tx.objectStore(SONGS)
    const levels = cloneLevels(song.levels)
    const sheets = cloneStoredSheets(song.sheets)
    const next: LibrarySong = {
      ...song,
      folderId: song.folderId || ROOT_FOLDER_ID,
      bytes: song.data.byteLength,
      notes: cloneRawNotes(song.notes),
      ...(levels ? { levels } : {}),
      ...(sheets ? { sheets } : {}),
    }
    if (!levels) delete next.levels
    if (!sheets) delete next.sheets
    store.put(next)
    // Do not prune here: sync/import batch writes would delete siblings mid-merge while the
    // shared-folder manifest still listed them (browser empty, JSON still complete).
    await txDone(tx)
    return toMeta(next)
  })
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
}

/** Delete a folder row without emptiness checks (sync coalesce cleanup). */
export async function deleteFolderRecord(id: string): Promise<void> {
  if (!id) return
  await withDb(async (db) => {
    const tx = db.transaction(FOLDERS, 'readwrite')
    tx.objectStore(FOLDERS).delete(id)
    await txDone(tx)
  })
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
  return folder
}

export async function renameFolder(id: string, name: string): Promise<LibraryFolder> {
  if (!id) throw new Error(t('folderInvalid'))
  const cleaned = cleanName(name)
  if (!cleaned) throw new Error(t('folderNameRequired'))
  return withDb(async (db) => {
    const tx = db.transaction(FOLDERS, 'readwrite')
    const store = tx.objectStore(FOLDERS)
    const folder = (await requestToPromise(store.get(id))) as LibraryFolder | undefined
    if (!folder) throw new Error(t('folderNotFound'))
    const parentId = folder.parentId || ROOT_FOLDER_ID
    const siblings = ((await requestToPromise(store.getAll())) as LibraryFolder[]).filter(
      (row) => row.id !== id && (row.parentId || ROOT_FOLDER_ID) === parentId,
    )
    if (siblings.some((row) => row.name.toLowerCase() === cleaned.toLowerCase())) {
      throw new Error(t('folderExists'))
    }
    folder.name = cleaned
    folder.updatedAt = Date.now()
    store.put(folder)
    await txDone(tx)
    return folder
  })
}

export async function renameLibrarySong(id: string, title: string): Promise<LibrarySongMeta> {
  const cleaned = title.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180)
  if (!cleaned) throw new Error(t('songNameRequired'))
  return withDb(async (db) => {
    const tx = db.transaction(SONGS, 'readwrite')
    const store = tx.objectStore(SONGS)
    const song = (await requestToPromise(store.get(id))) as LibrarySong | undefined
    if (!song) throw new Error(t('songNotFound'))
    song.title = cleaned
    song.updatedAt = Date.now()
    store.put(song)
    await txDone(tx)
    return toMeta(song)
  })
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
}

export async function getLibrarySong(id: string): Promise<LibrarySong | null> {
  return withDb(async (db) => {
    const tx = db.transaction(SONGS, 'readonly')
    const row = (await requestToPromise(tx.objectStore(SONGS).get(id))) as LibrarySong | undefined
    await txDone(tx)
    return row || null
  })
}

async function findBySource(store: IDBObjectStore, source: string): Promise<LibrarySong | null> {
  const index = store.index('source')
  const row = (await requestToPromise(index.get(source))) as LibrarySong | undefined
  return row || null
}

async function allSongs(store: IDBObjectStore): Promise<LibrarySong[]> {
  return (await requestToPromise(store.getAll())) as LibrarySong[]
}

async function prune(store: IDBObjectStore, keepId: string): Promise<void> {
  const rows = (await allSongs(store)).sort((a, b) => a.updatedAt - b.updatedAt)
  let total = rows.reduce((sum, row) => sum + (row.bytes || 0), 0)
  while (rows.length > MAX_SONGS || total > MAX_BYTES) {
    const oldest = rows.find((row) => row.id !== keepId) || rows[0]
    if (!oldest) break
    total -= oldest.bytes || 0
    rows.splice(rows.indexOf(oldest), 1)
    store.delete(oldest.id)
  }
}

export async function saveLibrarySong(input: LibrarySongInput): Promise<LibrarySongMeta> {
  const source = sourceKey(input.source)
  const now = Date.now()
  return withDb(async (db) => {
    const tx = db.transaction(SONGS, 'readwrite')
    const store = tx.objectStore(SONGS)
    const existing = await findBySource(store, source)
    const levels = cloneLevels(input.levels)
    const sheets = cloneStoredSheets(input.sheets)
    const song: LibrarySong = {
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
      data: input.data,
      notes: cloneRawNotes(input.notes),
      ...(levels ? { levels } : {}),
      ...(sheets ? { sheets } : {}),
    }
    store.put(song)
    await prune(store, song.id)
    await txDone(tx)
    return toMeta(song)
  })
}

export async function moveLibrarySong(id: string, folderId: string): Promise<void> {
  await withDb(async (db) => {
    const tx = db.transaction([SONGS, FOLDERS], 'readwrite')
    const songs = tx.objectStore(SONGS)
    const song = (await requestToPromise(songs.get(id))) as LibrarySong | undefined
    if (!song) throw new Error(t('songNotFound'))
    const target = folderId || ROOT_FOLDER_ID
    if (target) {
      const folder = (await requestToPromise(tx.objectStore(FOLDERS).get(target))) as LibraryFolder | undefined
      if (!folder) throw new Error(t('folderNotFound'))
    }
    song.folderId = target
    song.updatedAt = Date.now()
    songs.put(song)
    await txDone(tx)
  })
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
}

export async function removeLibrarySong(id: string): Promise<void> {
  await withDb(async (db) => {
    const tx = db.transaction(SONGS, 'readwrite')
    tx.objectStore(SONGS).delete(id)
    await txDone(tx)
  })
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
