import './style.css'
import { initI18n, t } from './i18n'
import { initUpdateCheck } from './update-check'
import {
  defaultServerOrigin,
  detectLink,
  fetchLink,
  isCapacitorApp,
  isCapacitorAutoServer,
  linkServerStatus,
  linkSourceName,
  searchVideos,
  serverBase,
  serverFieldValue,
  type SearchVideo,
} from './api'
import { demoNotes } from './demo'
import {
  KEYBOARD_DEFAULT_KEYS,
  KEYBOARD_MAX_MIDI,
  KEYBOARD_MIN_MIDI,
  Visualizer,
  type SheetTheme,
  type ViewMode,
} from './engine'
import {
  ROOT_FOLDER_ID,
  countLibrarySongs,
  createFolder,
  fileSourceKey,
  ensureLibraryReady,
  folderMoveOptions,
  folderOptions,
  folderPath,
  formatDuration,
  getLibrarySong,
  linkSourceKey,
  listLibraryChildren,
  moveFolder,
  moveLibrarySong,
  setLibraryItemPosition,
  removeFolder,
  removeLibrarySong,
  renameFolder,
  putLibrarySong,
  renameLibrarySong,
  saveLibrarySong,
  type LibrarySongMeta,
} from './library'
import { LibraryBridge } from './library-bridge'
import { initDesktopPersistence, persistDesktopSyncPrefs, scheduleDesktopLibraryBackup } from './desktop-backup'
import {
  chooseSyncFolder,
  disconnectSyncFolder,
  exportLibraryZip,
  getSyncStatus,
  healLibraryFolders,
  importLibraryFiles,
  importLibraryZip,
  isSyncAutoEnabled,
  clearDeletedSong,
  rememberDeletedSong,
  restoreSyncLink,
  setSyncAuto,
  syncLibraryOrExport,
  type SyncStatus,
} from './library-sync'
import { isMidiFile, notesFromMidi, songToMidiBlob } from './midi'
import { MidiBridge } from './midi-bridge'
import { MidiInput } from './midi-input'
import { notesDuration } from './piano'
import { Player, type SoundSource } from './player'
import { canRecord, recordSong } from './record'
import {
  buildPreparedLevels,
  buildPreparedLevelsAsync,
  ensureLevelSheet,
  ensurePreparedLevels,
  materializeLevel,
  toStoredNoteLevelsAsync,
  toStoredSheetsAsync,
  type PreparedLevel,
} from './prepare'
import { sheetMetaLabel } from './sheet-scroll'
import {
  clampDifficulty,
  noteLabel,
  prepareNotes,
  simplifyByDifficulty,
} from './theory'
import { transcribeAudio } from './transcribe'
import type { NoteEvent, RawNote } from './types'

initI18n()
void initUpdateCheck()

const canvas = el<HTMLCanvasElement>('stage')
const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true })
if (!ctx) throw new Error(t('canvasMissing'))

const viz = new Visualizer(ctx)
const gate = el<HTMLDivElement>('gate')
const gateCloseBtn = el<HTMLButtonElement>('gate-close')
const topbar = el<HTMLDivElement>('topbar')
const titleNameEl = el<HTMLDivElement>('song-title-name')
const titleMetaEl = el<HTMLDivElement>('song-title-meta')
const clock = el<HTMLSpanElement>('clock')
const scrub = el<HTMLInputElement>('scrub')
const seekBackBtn = el<HTMLButtonElement>('seek-back')
const seekForwardBtn = el<HTMLButtonElement>('seek-forward')
const seekStepBtn = el<HTMLButtonElement>('seek-step')
const playBtn = el<HTMLButtonElement>('play')
const settingsOpenBtn = el<HTMLButtonElement>('settings-open')
const settingsModal = el<HTMLDivElement>('settings-modal')
const settingsCard = el<HTMLDivElement>('settings-card')
const settingsCloseBtn = el<HTMLButtonElement>('settings-close')
const speedBtn = el<HTMLButtonElement>('speed')
const keysCountEl = el<HTMLParagraphElement>('keys-count')
const keysLeftFewerBtn = el<HTMLButtonElement>('keys-left-fewer')
const keysLeftMoreBtn = el<HTMLButtonElement>('keys-left-more')
const keysRightFewerBtn = el<HTMLButtonElement>('keys-right-fewer')
const keysRightMoreBtn = el<HTMLButtonElement>('keys-right-more')
const keysHintEl = el<HTMLParagraphElement>('keys-hint')
const namesBtn = el<HTMLButtonElement>('names')
const handsBtn = el<HTMLButtonElement>('hands')
const viewFallingBtn = el<HTMLButtonElement>('view-falling')
const viewSheetBtn = el<HTMLButtonElement>('view-sheet')
const sheetThemeBlock = el<HTMLElement>('sheet-theme-block')
const sheetThemeLightBtn = el<HTMLButtonElement>('sheet-theme-light')
const sheetThemeDarkBtn = el<HTMLButtonElement>('sheet-theme-dark')
const zoomBtn = el<HTMLButtonElement>('zoom')
const audioBtn = el<HTMLButtonElement>('audio')
const soundSourceBtn = el<HTMLButtonElement>('sound-source')
const difficultyLabelEl = el<HTMLParagraphElement>('difficulty-label')
const difficultyDownBtn = el<HTMLButtonElement>('difficulty-down')
const difficultyUpBtn = el<HTMLButtonElement>('difficulty-up')
const loopBtn = el<HTMLButtonElement>('loop')
const loopABtn = el<HTMLButtonElement>('loop-a')
const loopBBtn = el<HTMLButtonElement>('loop-b')
const loopClearBtn = el<HTMLButtonElement>('loop-clear')
const loopRangeEl = el<HTMLParagraphElement>('loop-range')
const loopBand = el<HTMLDivElement>('loop-band')
const practiceWaitBtn = el<HTMLButtonElement>('practice-wait')
const practiceWaitStatusEl = el<HTMLParagraphElement>('practice-wait-status')
const midiBridgeStatusEl = el<HTMLParagraphElement>('midi-bridge-status')
const midiBridgeHostBtn = el<HTMLButtonElement>('midi-bridge-host')
const midiBridgeStopBtn = el<HTMLButtonElement>('midi-bridge-stop')
const midiBridgeCodeInput = el<HTMLInputElement>('midi-bridge-code')
const midiBridgeJoinBtn = el<HTMLButtonElement>('midi-bridge-join')
const midiBtn = el<HTMLButtonElement>('midi')
const sheetBtn = el<HTMLButtonElement>('sheet')
const videoBtn = el<HTMLButtonElement>('video')
const resetBtn = el<HTMLButtonElement>('reset')
const fileInput = el<HTMLInputElement>('file')
const drop = el<HTMLLabelElement>('drop')
const ytInput = el<HTMLInputElement>('yt')
const ytBox = ytInput.closest('.yt') as HTMLElement
const ytGoBtn = el<HTMLButtonElement>('yt-go')
const ytResults = el<HTMLUListElement>('yt-results')
const linkKind = el<HTMLParagraphElement>('link-kind')
const panel = el<HTMLFormElement>('panel')
const hint = el<HTMLParagraphElement>('yt-hint')
let linkServerReachable = false
const demoBtn = el<HTMLButtonElement>('demo')
const serverInput = el<HTMLInputElement>('server')
let searchTimer = 0
let searchAbort: AbortController | null = null
let searchSeq = 0
const statusEl = el<HTMLDivElement>('status')
const statusText = el<HTMLParagraphElement>('status-text')
const statusFill = el<HTMLDivElement>('status-fill')
const cancelBtn = el<HTMLButtonElement>('cancel')
const centerPlay = el<HTMLButtonElement>('center-play')
const recEl = el<HTMLDivElement>('rec')
const toastEl = el<HTMLDivElement>('toast')
const libraryOpenBtn = el<HTMLButtonElement>('library-open')
const libraryModal = el<HTMLDivElement>('library-modal')
const libraryCard = el<HTMLDivElement>('library-card')
const libraryPath = el<HTMLElement>('library-path')
const libraryBrowser = el<HTMLUListElement>('library-browser')
const libraryEmpty = el<HTMLParagraphElement>('library-empty')
const libraryLoading = el<HTMLDivElement>('library-loading')
const libraryNewFolderBtn = el<HTMLButtonElement>('library-new-folder')
const librarySyncOpenBtn = el<HTMLButtonElement>('library-sync-open')
const librarySyncPanel = el<HTMLDivElement>('library-sync-panel')
const librarySyncFolderSection = el<HTMLDivElement>('library-sync-folder-section')
const librarySyncFolder = el<HTMLParagraphElement>('library-sync-folder')
const librarySyncLast = el<HTMLParagraphElement>('library-sync-last')
const librarySyncFallback = el<HTMLParagraphElement>('library-sync-fallback')
const librarySyncChooseBtn = el<HTMLButtonElement>('library-sync-choose')
const librarySyncImportFolderBtn = el<HTMLButtonElement>('library-sync-import-folder')
const librarySyncNowBtn = el<HTMLButtonElement>('library-sync-now')
const librarySyncExportBtn = el<HTMLButtonElement>('library-sync-export')
const librarySyncImportBtn = el<HTMLButtonElement>('library-sync-import')
const librarySyncDisconnectBtn = el<HTMLButtonElement>('library-sync-disconnect')
const librarySyncZipInput = el<HTMLInputElement>('library-sync-zip-input')
const librarySyncDirInput = el<HTMLInputElement>('library-sync-dir-input')
const librarySyncAuto = el<HTMLInputElement>('library-sync-auto')
const librarySyncAutoLabel = librarySyncAuto.closest('label') as HTMLLabelElement | null
const librarySyncBridgeStatus = el<HTMLParagraphElement>('library-sync-bridge-status')
const librarySyncBridgeHostBtn = el<HTMLButtonElement>('library-sync-bridge-host')
const librarySyncBridgeStopBtn = el<HTMLButtonElement>('library-sync-bridge-stop')
const librarySyncBridgeCode = el<HTMLInputElement>('library-sync-bridge-code')
const librarySyncBridgeSendBtn = el<HTMLButtonElement>('library-sync-bridge-send')
const libraryFolderForm = el<HTMLFormElement>('library-folder-form')
const libraryFolderName = el<HTMLInputElement>('library-folder-name')
const libraryFolderSubmitBtn = el<HTMLButtonElement>('library-folder-submit')
const libraryItemMenu = el<HTMLDivElement>('library-item-menu')
const libraryItemMenuTitle = el<HTMLParagraphElement>('library-item-menu-title')
const libraryItemMenuActions = el<HTMLDivElement>('library-item-menu-actions')
const libraryItemMenuMove = el<HTMLDivElement>('library-item-menu-move')
const libraryItemMenuDestinations = el<HTMLDivElement>('library-item-menu-destinations')
const libraryItemMenuPosition = el<HTMLDivElement>('library-item-menu-position-panel')
const libraryItemMenuPositions = el<HTMLDivElement>('library-item-menu-positions')
const libraryItemRemoveBtn = el<HTMLButtonElement>('library-item-remove')

type LibraryNameFormMode =
  | { kind: 'create-folder' }
  | { kind: 'rename-folder'; id: string }
  | { kind: 'rename-song'; id: string }

type LibraryItemMenuTarget = {
  kind: 'folder' | 'song'
  id: string
  title: string
  folderId: string
  moveOptions: Array<{ id: string; label: string }>
}

let libraryNameFormMode: LibraryNameFormMode = { kind: 'create-folder' }
let libraryItemMenuTarget: LibraryItemMenuTarget | null = null
const libraryBridge = new LibraryBridge()
let librarySyncBusy = false
let libraryBridgePulling = false
let libraryBridgePullPercent: number | null = null
const exitModal = el<HTMLDivElement>('exit-modal')
const exitCard = el<HTMLDivElement>('exit-card')
const exitCancelBtn = el<HTMLButtonElement>('exit-cancel')

type DraggablePopup = {
  snap: () => void
  stopDrag: () => void
}

function bindDraggablePopup(card: HTMLElement, handle: HTMLElement): DraggablePopup {
  let offsetX = 0
  let offsetY = 0
  let dragging = false
  let originX = 0
  let originY = 0
  let startX = 0
  let startY = 0

  function apply(x: number, y: number) {
    card.style.transform = `translate(${x}px, ${y}px)`
    const rect = card.getBoundingClientRect()
    const pad = 8
    let nextX = x
    let nextY = y
    if (rect.left < pad) nextX += pad - rect.left
    if (rect.top < pad) nextY += pad - rect.top
    if (rect.right > window.innerWidth - pad) nextX += window.innerWidth - pad - rect.right
    if (rect.bottom > window.innerHeight - pad) nextY += window.innerHeight - pad - rect.bottom
    if (nextX !== x || nextY !== y) card.style.transform = `translate(${nextX}px, ${nextY}px)`
    offsetX = nextX
    offsetY = nextY
  }

  handle.addEventListener('pointerdown', (event) => {
    if (event.button != null && event.button !== 0) return
    const target = event.target as HTMLElement | null
    if (target?.closest('button')) return
    dragging = true
    card.classList.add('is-dragging')
    startX = event.clientX
    startY = event.clientY
    originX = offsetX
    originY = offsetY
    handle.setPointerCapture(event.pointerId)
    event.preventDefault()
  })

  handle.addEventListener('pointermove', (event) => {
    if (!dragging) return
    apply(originX + (event.clientX - startX), originY + (event.clientY - startY))
  })

  const endDrag = (event: PointerEvent) => {
    if (!dragging) return
    dragging = false
    card.classList.remove('is-dragging')
    try {
      handle.releasePointerCapture(event.pointerId)
    } catch {
      /* ignore */
    }
    apply(offsetX, offsetY)
  }

  handle.addEventListener('pointerup', endDrag)
  handle.addEventListener('pointercancel', endDrag)

  return {
    snap: () => apply(offsetX, offsetY),
    stopDrag: () => {
      dragging = false
      card.classList.remove('is-dragging')
    },
  }
}

const settingsDrag = bindDraggablePopup(settingsCard, settingsCard.querySelector('.modal-drag') as HTMLElement)
const libraryDrag = bindDraggablePopup(libraryCard, libraryCard.querySelector('.modal-drag') as HTMLElement)
const exitDrag = bindDraggablePopup(exitCard, exitCard.querySelector('.modal-drag') as HTMLElement)
const gateDrag = bindDraggablePopup(panel, panel.querySelector('.modal-drag') as HTMLElement)

window.addEventListener('resize', () => {
  if (!settingsModal.hidden) settingsDrag.snap()
  if (!libraryModal.hidden) libraryDrag.snap()
  if (!exitModal.hidden) exitDrag.snap()
  if (!gate.hidden) gateDrag.snap()
})

gateDrag.snap()

/** 1× is in the middle; tapping cycles through the list. */
const RATES = [0.25, 0.4, 0.5, 0.6, 0.75, 1, 1.15, 1.25, 1.5, 1.75, 2]
const SEEK_STEPS = [1, 2, 5, 10]

function speedLabel(rate: number) {
  return `${t('speed')}: ${rate}×`
}
function loadSavedRate() {
  const saved = Number(localStorage.getItem('pianosmith.rate'))
  return RATES.includes(saved) ? saved : 1
}
function loadSeekStep() {
  const saved = Number(localStorage.getItem('pianosmith.seekStep'))
  return SEEK_STEPS.includes(saved) ? saved : 2
}
let seekStep = loadSeekStep()
let player: Player | null = null
/** Full arrangement (difficulty 10). */
let fullNotes: NoteEvent[] | null = null
/** Precomputed difficulty 0…10 packs (notes + sheet analysis). */
let preparedLevels: PreparedLevel[] | null = null
/** Notes after difficulty thinning (what you see and hear in notes mode). */
let notes: NoteEvent[] | null = null
let songTitle = ''
let songMeta = ''
let generation = 0
let currentAbort: AbortController | null = null
let recording = false
let scrubbing = false
let scrubWasPlaying = false
let toastTimer = 0
let hideTimer = 0
/** Full canvas redraw needed. Declared early — applyViewMode runs at init. */
let vizDirty = true
let lastHudAt = 0
const HUD_MS = 100
function markVizDirty() {
  vizDirty = true
}
let currentLibraryFolder = ROOT_FOLDER_ID
let libraryMoveOptions: Array<{ id: string; label: string }> = []
let soundSource: SoundSource = localStorage.getItem('pianosmith.sound') === 'original' ? 'original' : 'piano'
let difficulty = clampDifficulty(Number(localStorage.getItem('pianosmith.difficulty') ?? 10))
let practiceWait = localStorage.getItem('pianosmith.practiceWait') === '1'
const midiInput = new MidiInput()
const midiBridge = new MidiBridge()
let midiBridgeMode: 'off' | 'tv' | 'device' = 'off'
let midiBridgeStatusKey = 'midiBridgeIdle'

{
  const saved = (localStorage.getItem('pianosmith.server') || '').trim().replace(/\/$/, '')
  const resolved =
    isCapacitorApp() && (!saved || isCapacitorAutoServer(saved))
      ? defaultServerOrigin()
      : serverFieldValue()
  serverInput.value = resolved
  serverInput.placeholder = resolved
  if (saved !== resolved) localStorage.setItem('pianosmith.server', resolved)
}

const namesOn = localStorage.getItem('pianosmith.names') === '1'
viz.setShowNames(namesOn)
namesBtn.setAttribute('aria-pressed', namesOn ? 'true' : 'false')
const handsOn = localStorage.getItem('pianosmith.hands') !== '0'
viz.setShowHands(handsOn)
handsBtn.setAttribute('aria-pressed', handsOn ? 'true' : 'false')
const zoomOn = localStorage.getItem('pianosmith.zoom') === '1'
viz.setZoom(zoomOn)
zoomBtn.setAttribute('aria-pressed', zoomOn ? 'true' : 'false')

function applyViewMode(mode: ViewMode) {
  const next: ViewMode = mode === 'sheet' ? 'sheet' : 'falling'
  viz.setViewMode(next)
  viewFallingBtn.setAttribute('aria-pressed', next === 'falling' ? 'true' : 'false')
  viewSheetBtn.setAttribute('aria-pressed', next === 'sheet' ? 'true' : 'false')
  localStorage.setItem('pianosmith.viewMode', next)
  syncSheetThemeUi()
  markVizDirty()
}

function applySheetTheme(theme: SheetTheme) {
  const next: SheetTheme = theme === 'dark' ? 'dark' : 'light'
  viz.setSheetTheme(next)
  localStorage.setItem('pianosmith.sheetTheme', next)
  syncSheetThemeUi()
  markVizDirty()
}

function syncSheetThemeUi() {
  const sheet = viz.getViewMode() === 'sheet'
  const theme = viz.getSheetTheme()
  sheetThemeBlock.hidden = !sheet
  sheetThemeLightBtn.setAttribute('aria-pressed', theme === 'light' ? 'true' : 'false')
  sheetThemeDarkBtn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false')
}

applyViewMode(localStorage.getItem('pianosmith.viewMode') === 'sheet' ? 'sheet' : 'falling')
applySheetTheme(localStorage.getItem('pianosmith.sheetTheme') === 'dark' ? 'dark' : 'light')
{
  const rawLo = localStorage.getItem('pianosmith.keyLo')
  const rawHi = localStorage.getItem('pianosmith.keyHi')
  const savedLo = rawLo == null || rawLo === '' ? NaN : Number(rawLo)
  const savedHi = rawHi == null || rawHi === '' ? NaN : Number(rawHi)
  const legacyCount = Number(localStorage.getItem('pianosmith.keys'))
  if (
    Number.isFinite(savedLo) &&
    Number.isFinite(savedHi) &&
    savedLo >= KEYBOARD_MIN_MIDI &&
    savedHi <= KEYBOARD_MAX_MIDI &&
    savedHi >= savedLo
  ) {
    viz.setKeyRange(savedLo, savedHi)
  } else if (Number.isFinite(legacyCount) && legacyCount > 0) {
    viz.setKeyCount(legacyCount)
  } else {
    viz.setKeyCount(KEYBOARD_DEFAULT_KEYS)
  }
  syncKeysUi()
}
const audioMuted = localStorage.getItem('pianosmith.audio') === '0'
syncAudioButton(audioMuted)
const loopOn = localStorage.getItem('pianosmith.loop') === '1'
loopBtn.setAttribute('aria-pressed', loopOn ? 'true' : 'false')
syncDifficultyUi()

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id)
  if (!node) throw new Error(t('missingElement', { id }))
  return node as T
}

function syncAudioButton(muted: boolean) {
  audioBtn.setAttribute('aria-pressed', muted ? 'false' : 'true')
  audioBtn.textContent = t(muted ? 'audioOff' : 'audioOn')
  syncSoundSourceUi(muted)
}

function syncSoundSourceUi(muted = audioBtn.getAttribute('aria-pressed') !== 'true') {
  const canChoose = Boolean(player?.hasOriginal()) && Boolean(notes?.length)
  const show = !muted && canChoose
  soundSourceBtn.hidden = !show
  soundSourceBtn.disabled = !show
  soundSourceBtn.textContent = t(soundSource === 'piano' ? 'soundNotes' : 'soundOriginal')
  soundSourceBtn.setAttribute('aria-pressed', soundSource === 'piano' ? 'true' : 'false')
}

function zoomEnabled() {
  return zoomBtn.getAttribute('aria-pressed') === 'true'
}

function persistKeyRange() {
  const { lo, hi } = viz.keyRange()
  localStorage.setItem('pianosmith.keyLo', String(lo))
  localStorage.setItem('pianosmith.keyHi', String(hi))
  localStorage.setItem('pianosmith.keys', String(viz.keyCount()))
}

function syncKeysUi() {
  const zoomOn = zoomEnabled()
  keysCountEl.textContent = t('keys', { n: viz.keyCount() })
  keysLeftFewerBtn.disabled = zoomOn || !viz.canAdjustKeyEdge('left', -1)
  keysLeftMoreBtn.disabled = zoomOn || !viz.canAdjustKeyEdge('left', 1)
  keysRightFewerBtn.disabled = zoomOn || !viz.canAdjustKeyEdge('right', -1)
  keysRightMoreBtn.disabled = zoomOn || !viz.canAdjustKeyEdge('right', 1)
  keysHintEl.textContent = t(zoomOn ? 'keysHintZoom' : 'keysHint')
  keysHintEl.dataset.i18n = zoomOn ? 'keysHintZoom' : 'keysHint'
}

function syncDifficultyUi(busy = !statusEl.hidden || recording) {
  difficultyLabelEl.textContent = t('difficultyLevel', { n: difficulty })
  const hasSong = Boolean(fullNotes?.length)
  difficultyDownBtn.disabled = !hasSong || busy || difficulty <= 0
  difficultyUpBtn.disabled = !hasSong || busy || difficulty >= 10
}

function cloneLevelNotes(levelNotes: NoteEvent[]): NoteEvent[] {
  return levelNotes.map((note) => ({
    ...note,
    color: [note.color[0], note.color[1], note.color[2]] as [number, number, number],
    hit: false,
  }))
}

function activePreparedLevel(): PreparedLevel | null {
  if (!preparedLevels) return null
  const level = clampDifficulty(difficulty)
  return preparedLevels[level] ?? preparedLevels[10] ?? null
}

function applyPreparedLevel(pack: PreparedLevel, options?: { deferSheet?: boolean }) {
  // Notes first; sheet analysis can wait a tick so song open stays snappy.
  materializeLevel(pack)
  const active = cloneLevelNotes(pack.notes)
  notes = active
  viz.setNotes(active)
  titleNameEl.textContent = songTitle
  player?.setNotes(active)
  markVizDirty()

  const finishSheet = () => {
    const sheet = ensureLevelSheet(pack)
    songMeta = sheetMetaLabel(sheet)
    titleMetaEl.textContent = songMeta
    viz.setSheetAnalysis(sheet)
    markVizDirty()
  }

  if (options?.deferSheet && !pack.sheet) {
    songMeta = ''
    titleMetaEl.textContent = songMeta
    viz.setSheetAnalysis(null)
    window.setTimeout(finishSheet, 0)
  } else {
    finishSheet()
  }
}

function applyDifficulty(next: number) {
  const level = clampDifficulty(next)
  if (level === difficulty && notes && preparedLevels) {
    syncDifficultyUi()
    return
  }
  difficulty = level
  localStorage.setItem('pianosmith.difficulty', String(difficulty))
  syncDifficultyUi()
  const pack = activePreparedLevel()
  if (!pack) return
  applyPreparedLevel(pack)
}

function stepKeyEdge(side: 'left' | 'right', delta: number) {
  if (zoomEnabled()) return
  if (!viz.adjustKeyEdge(side, delta)) return
  persistKeyRange()
  syncKeysUi()
  markVizDirty()
}

function syncLoopUi() {
  const p = player
  const looping = p?.loop ?? localStorage.getItem('pianosmith.loop') === '1'
  loopBtn.setAttribute('aria-pressed', looping ? 'true' : 'false')

  const duration = p?.duration ?? 0
  const hasRange = Boolean(p && (p.loopStart != null || p.loopEnd != null) && duration > 0)
  if (!hasRange || !p) {
    loopRangeEl.textContent = t('loopRangeFull')
    loopBand.hidden = true
  } else {
    const start = p.effectiveLoopStart()
    const end = p.effectiveLoopEnd()
    loopRangeEl.textContent = t('loopRange', { start: fmt(start), end: fmt(end) })
    const left = (start / duration) * 100
    const width = Math.max(0, ((end - start) / duration) * 100)
    loopBand.style.setProperty('--loop-start', `${left}%`)
    loopBand.style.setProperty('--loop-width', `${width}%`)
    loopBand.hidden = false
    loopBand.style.opacity = looping ? '1' : '0.45'
  }
}

function enableLoop() {
  localStorage.setItem('pianosmith.loop', '1')
  ensurePlayer().setLoop(true)
}

async function refreshLoopPlayback() {
  const p = player
  if (!p?.playing) {
    syncLoopUi()
    return
  }
  await p.seek(p.currentTime)
}

function ensurePlayer() {
  if (!player) {
    player = new Player()
    player.onChange = () => {
      syncUi()
      syncTvScreenSaver()
    }
    player.setMuted(localStorage.getItem('pianosmith.audio') === '0')
    player.setLoop(localStorage.getItem('pianosmith.loop') === '1')
    player.setSoundSource(soundSource)
    player.setPracticeWait(practiceWait)
    player.rate = loadSavedRate()
  }
  return player
}

function onMidiActivity(midi: number, on: boolean, velocity: number) {
  ensurePlayer().midiNote(midi, on)
  if (midiBridgeMode === 'device') void midiBridge.send(midi, on, velocity)
}

function syncPracticeUi() {
  practiceWaitBtn.setAttribute('aria-pressed', practiceWait ? 'true' : 'false')
  const waiting = player?.practiceFrozen ? player.waitingMidis : []
  if (waiting?.length) {
    practiceWaitStatusEl.hidden = false
    practiceWaitStatusEl.textContent = t('midiBridgeWaiting', {
      notes: waiting.map((midi) => noteLabel(midi, true)).join(' '),
    })
  } else {
    practiceWaitStatusEl.hidden = true
    practiceWaitStatusEl.textContent = ''
  }
  if (midiBridgeMode === 'tv' && midiBridge.code) {
    if (midiBridgeStatusKey === 'midiBridgePeerOn' || midiBridgeStatusKey === 'midiBridgePeerOff') {
      midiBridgeStatusEl.textContent = t(midiBridgeStatusKey)
      return
    }
    midiBridgeStatusEl.textContent = t('midiBridgeReady', { code: midiBridge.code })
    return
  }
  if (midiBridgeMode === 'device' && midiBridge.code) {
    midiBridgeStatusEl.textContent = t('midiBridgeDevice', { code: midiBridge.code })
    return
  }
  midiBridgeStatusEl.textContent = t(midiBridgeStatusKey)
}

function fmt(time: number) {
  if (!Number.isFinite(time) || time < 0) time = 0
  const minutes = Math.floor(time / 60)
  const seconds = Math.floor(time % 60)
  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

function toast(message: string, ms = 4600) {
  toastEl.hidden = false
  toastEl.textContent = message
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    toastEl.hidden = true
  }, ms)
}

function setStatus(text: string, ratio: number | null) {
  statusEl.hidden = false
  statusText.textContent = text
  centerPlay.hidden = true
  // Basic Pitch often reports 0% for a long time — a stuck 0% bar looks frozen.
  // Keep the indeterminate slide until there is real progress.
  if (ratio == null || ratio < 0.03) {
    statusFill.classList.add('indeterminate')
    statusFill.style.width = '40%'
  } else {
    statusFill.classList.remove('indeterminate')
    statusFill.style.width = `${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%`
  }
}

function hideStatus() {
  statusEl.hidden = true
}

function beginJob() {
  currentAbort?.abort()
  const gen = ++generation
  const controller = new AbortController()
  currentAbort = controller
  return { signal: controller.signal, alive: () => gen === generation }
}

function cancelJob() {
  generation++
  currentAbort?.abort()
  hideStatus()
  syncUi()
}

function fail(error: unknown) {
  hideStatus()
  const aborted = error instanceof DOMException && error.name === 'AbortError'
  if (aborted) return
  toast(error instanceof Error ? error.message : t('somethingWrong'))
  syncUi()
}

function fit() {
  if (recording) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.round(window.innerWidth * dpr)
  canvas.height = Math.round(window.innerHeight * dpr)
  ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
  viz.setViewport(window.innerWidth, window.innerHeight)
  markVizDirty()
}

function poke() {
  if (recording) {
    topbar.classList.add('hidden')
    return
  }
  if (gate.hidden && notes) topbar.classList.remove('hidden')
  window.clearTimeout(hideTimer)
  if (player?.playing && gate.hidden) {
    hideTimer = window.setTimeout(() => topbar.classList.add('hidden'), 2800)
  }
}

function canSeekTransport() {
  return Boolean(notes && player && player.duration > 0 && statusEl.hidden && !recording && gate.hidden)
}

function currentSeekStep(big = false) {
  if (!big) return seekStep
  const index = SEEK_STEPS.indexOf(seekStep)
  return SEEK_STEPS[Math.min(SEEK_STEPS.length - 1, index + 1)] ?? seekStep
}

function syncSeekControls() {
  const label = `${seekStep}s`
  seekStepBtn.textContent = label
  seekBackBtn.textContent = `−${label}`
  seekForwardBtn.textContent = `+${label}`
  seekBackBtn.setAttribute('aria-label', t('seekBackAria', { n: seekStep }))
  seekForwardBtn.setAttribute('aria-label', t('seekForwardAria', { n: seekStep }))
  seekStepBtn.setAttribute('aria-label', t('seekStepAria', { n: seekStep }))
}

function setSeekStep(next: number) {
  seekStep = SEEK_STEPS.includes(next) ? next : 2
  localStorage.setItem('pianosmith.seekStep', String(seekStep))
  syncSeekControls()
}

function syncHud() {
  if (!player || !notes || scrubbing) return
  const duration = player.duration
  clock.textContent = `${fmt(player.currentTime)} / ${fmt(duration)}`
  if (duration > 0) scrub.value = String(Math.round((player.currentTime / duration) * 1000))
  lastHudAt = performance.now()
}

function scrubToFraction(fraction: number) {
  if (!player || !player.duration) return
  markVizDirty()
  void player.seek(Math.max(0, Math.min(1, fraction)) * player.duration)
  syncHud()
}

function seekTransport(delta: number) {
  if (!canSeekTransport() || !player) return
  poke()
  markVizDirty()
  void player.seekBy(delta).then(() => syncHud())
}

function endScrub(resume: boolean) {
  scrubbing = false
  if (resume && scrubWasPlaying && player) void player.play()
  scrubWasPlaying = false
}

function syncUi() {
  const hasSong = Boolean(notes && player)
  topbar.hidden = !hasSong
  titleNameEl.textContent = songTitle
  titleMetaEl.textContent = songMeta
  const time = player?.currentTime ?? 0
  const duration = player?.duration ?? 0
  clock.textContent = `${fmt(time)} / ${fmt(duration)}`
  if (!scrubbing && duration > 0) scrub.value = String(Math.round((time / duration) * 1000))
  playBtn.textContent = player?.playing ? t('pause') : t('play')
  const rate = player?.rate ?? loadSavedRate()
  speedBtn.textContent = speedLabel(RATES.includes(rate) ? rate : 1)
  if (recording) topbar.classList.add('hidden')
  else if (!player?.playing) topbar.classList.remove('hidden')
  const busy = !statusEl.hidden || recording
  centerPlay.hidden = !hasSong || Boolean(player?.playing) || !gate.hidden || busy
  playBtn.disabled = !hasSong || busy
  const canSeek = canSeekTransport()
  seekBackBtn.disabled = !canSeek
  seekForwardBtn.disabled = !canSeek
  seekStepBtn.disabled = busy
  settingsOpenBtn.disabled = !hasSong || busy
  midiBtn.disabled = !hasSong || busy
  sheetBtn.disabled = !hasSong || busy
  videoBtn.disabled = !hasSong || busy || !canRecord()
  speedBtn.disabled = !hasSong || busy
  namesBtn.disabled = !hasSong || busy
  handsBtn.disabled = !hasSong || busy
  zoomBtn.disabled = !hasSong || busy
  audioBtn.disabled = !hasSong || busy
  loopBtn.disabled = !hasSong || busy
  loopABtn.disabled = !hasSong || busy
  loopBBtn.disabled = !hasSong || busy
  loopClearBtn.disabled = !hasSong || busy || !(player?.hasLoopRange() ?? false)
  syncAudioButton(player?.muted ?? localStorage.getItem('pianosmith.audio') === '0')
  syncDifficultyUi(busy)
  syncLoopUi()
  syncPracticeUi()
  scrub.disabled = !hasSong || busy
  syncGateDismiss()
  syncTvScreenSaver()
  if (player?.playing) poke()
}

async function startSong(
  title: string,
  levels: PreparedLevel[],
  original: AudioBuffer | null,
  alive: () => boolean,
) {
  if (!alive()) return
  const fullPack = levels[10] ?? levels[levels.length - 1]
  if (!fullPack?.notes.length) throw new Error(t('noPianoNotes'))
  const transport = ensurePlayer()
  preparedLevels = levels
  fullNotes = fullPack.notes
  songTitle = title
  transport.pause()
  // Keep AudioContext; setNotes/stopAll inside applyPreparedLevel clears prior voices.
  // Do not close/recreate the context (that caused stutter on repeated demo opens).
  transport.setOriginalBuffer(original)
  // MIDI / demo have no original track — always live piano.
  const mode: SoundSource = original ? soundSource : 'piano'
  transport.setSoundSource(mode)
  transport.clearLoopRange()
  await transport.setRate(loadSavedRate())
  if (!alive()) return
  applyPreparedLevel(activePreparedLevel() ?? fullPack, { deferSheet: true })
  gate.hidden = true
  syncGateDismiss()
  hideStatus()
  syncUi()
  poke()
  if (!alive()) return
  await transport.seek(0)
  if (!alive()) return
  await transport.play()
}

function applySoundSource(next: SoundSource) {
  soundSource = next
  localStorage.setItem('pianosmith.sound', next)
  ensurePlayer().setSoundSource(next)
  syncSoundSourceUi()
}

async function rememberSong(input: {
  title: string
  kind: 'audio' | 'midi'
  source: string
  mime: string
  data: ArrayBuffer
  notes: RawNote[]
  levels: PreparedLevel[]
  duration: number
}) {
  try {
    // Materialize the other 10 difficulties + sheet analyses off the critical path
    // so opening after transcription does not freeze on "Trascrivo le note…".
    // Sequential: both helpers mutate the same PreparedLevel packs.
    const storedLevels = await toStoredNoteLevelsAsync(input.levels)
    const storedSheets = await toStoredSheetsAsync(input.levels)
    await saveLibrarySong({
      ...input,
      levels: storedLevels,
      sheets: storedSheets,
    })
    clearDeletedSong({ source: input.source, id: '' })
    await refreshLibraryButton()
    if (!libraryModal.hidden) await renderLibraryBrowser()
    maybeAutoSyncLibrary()
  } catch (error) {
    console.error(error)
  }
}

function isMidiBytes(data: ArrayBuffer): boolean {
  if (data.byteLength < 4) return false
  const head = new Uint8Array(data, 0, 4)
  return head[0] === 0x4d && head[1] === 0x54 && head[2] === 0x68 && head[3] === 0x64
}

function libraryLabel(item: LibrarySongMeta): string {
  const kind = item.kind === 'midi' ? t('kindMidi') : t('kindAudio')
  const duration = formatDuration(item.duration)
  return duration ? `${kind} · ${duration}` : kind
}

async function refreshLibraryButton() {
  try {
    const count = await countLibrarySongs()
    libraryOpenBtn.textContent = count > 0 ? t('savedSongsCount', { n: count }) : t('savedSongs')
  } catch (error) {
    console.error(error)
    libraryOpenBtn.textContent = t('savedSongs')
  }
}

function hideLibraryItemMenu() {
  libraryItemMenu.hidden = true
  libraryItemMenuActions.hidden = false
  libraryItemMenuMove.hidden = true
  libraryItemMenuPosition.hidden = true
  libraryItemMenuDestinations.replaceChildren()
  libraryItemMenuPositions.replaceChildren()
  libraryItemMenuTarget = null
}

async function showLibraryItemPositionPanel() {
  const target = libraryItemMenuTarget
  if (!target) return
  libraryItemMenuActions.hidden = true
  libraryItemMenuMove.hidden = true
  libraryItemMenuPosition.hidden = false
  libraryItemMenuPositions.replaceChildren()
  const children = await listLibraryChildren(currentLibraryFolder)
  for (const [index, child] of children.entries()) {
    const title = child.kind === 'folder' ? child.folder.name : child.song.title
    const id = child.kind === 'folder' ? child.folder.id : child.song.id
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.libraryMenu = 'position-to'
    button.dataset.position = String(index + 1)
    button.textContent = t('positionSlot', { n: index + 1, title })
    if (child.kind === target.kind && id === target.id) button.disabled = true
    libraryItemMenuPositions.append(button)
  }
  queueMicrotask(() => {
    const first = libraryItemMenuPositions.querySelector<HTMLElement>('button:not([disabled])')
    focusTvEl(first || libraryItemMenu.querySelector<HTMLElement>('[data-library-menu="position-back"]'))
  })
}

function showLibraryItemMovePanel() {
  const target = libraryItemMenuTarget
  if (!target) return
  libraryItemMenuActions.hidden = true
  libraryItemMenuMove.hidden = false
  libraryItemMenuPosition.hidden = true
  libraryItemMenuDestinations.replaceChildren()
  for (const option of target.moveOptions) {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.libraryMenu = 'move-to'
    button.dataset.id = option.id
    button.textContent = option.label
    if (option.id === (target.folderId || ROOT_FOLDER_ID)) button.disabled = true
    libraryItemMenuDestinations.append(button)
  }
  queueMicrotask(() => {
    const first = libraryItemMenuDestinations.querySelector<HTMLElement>('button:not([disabled])')
    focusTvEl(first || libraryItemMenu.querySelector<HTMLElement>('[data-library-menu="move-back"]'))
  })
}

function openLibraryItemMenu(target: LibraryItemMenuTarget) {
  hideFolderForm()
  hideSyncPanel()
  libraryItemMenuTarget = target
  libraryItemMenuTitle.textContent = target.title
  libraryItemRemoveBtn.textContent = target.kind === 'folder' ? t('deleteLabel') : t('removeLabel')
  libraryItemRemoveBtn.dataset.i18n = target.kind === 'folder' ? 'deleteLabel' : 'removeLabel'
  libraryItemMenuActions.hidden = false
  libraryItemMenuMove.hidden = true
  libraryItemMenuPosition.hidden = true
  libraryItemMenuDestinations.replaceChildren()
  libraryItemMenuPositions.replaceChildren()
  libraryItemMenu.hidden = false
  queueMicrotask(() => focusTvEl(el<HTMLButtonElement>('library-item-rename')))
}

function hideFolderForm() {
  libraryFolderForm.hidden = true
  libraryFolderName.value = ''
  libraryNameFormMode = { kind: 'create-folder' }
  libraryFolderName.maxLength = 80
  libraryFolderName.placeholder = t('folderName')
  libraryFolderName.dataset.i18nPlaceholder = 'folderName'
  libraryFolderSubmitBtn.textContent = t('folderCreate')
  libraryFolderSubmitBtn.dataset.i18n = 'folderCreate'
  libraryNewFolderBtn.hidden = false
}

function showLibraryNameForm(mode: LibraryNameFormMode, currentName = '') {
  hideLibraryItemMenu()
  hideSyncPanel()
  libraryNameFormMode = mode
  libraryFolderForm.hidden = false
  libraryNewFolderBtn.hidden = true
  if (mode.kind === 'create-folder') {
    libraryFolderName.maxLength = 80
    libraryFolderName.placeholder = t('folderName')
    libraryFolderName.dataset.i18nPlaceholder = 'folderName'
    libraryFolderSubmitBtn.textContent = t('folderCreate')
    libraryFolderSubmitBtn.dataset.i18n = 'folderCreate'
    libraryFolderName.value = ''
  } else if (mode.kind === 'rename-folder') {
    libraryFolderName.maxLength = 80
    libraryFolderName.placeholder = t('folderName')
    libraryFolderName.dataset.i18nPlaceholder = 'folderName'
    libraryFolderSubmitBtn.textContent = t('renameSave')
    libraryFolderSubmitBtn.dataset.i18n = 'renameSave'
    libraryFolderName.value = currentName
  } else {
    libraryFolderName.maxLength = 180
    libraryFolderName.placeholder = t('songName')
    libraryFolderName.dataset.i18nPlaceholder = 'songName'
    libraryFolderSubmitBtn.textContent = t('renameSave')
    libraryFolderSubmitBtn.dataset.i18n = 'renameSave'
    libraryFolderName.value = currentName
  }
  libraryFolderName.focus()
  libraryFolderName.select()
}

function showFolderForm() {
  showLibraryNameForm({ kind: 'create-folder' })
}

function formatSyncWhen(at: number | null): string {
  if (!at) return t('syncNever')
  try {
    return new Date(at).toLocaleString()
  } catch {
    return t('syncNever')
  }
}

function renderSyncBridgeStatus(kind: string = libraryBridge.listening ? 'listen' : 'idle') {
  if (kind === 'listen' && libraryBridge.code) {
    librarySyncBridgeStatus.textContent = t('syncBridgeWaiting', { code: libraryBridge.code })
    return
  }
  if (kind === 'ready' && libraryBridge.code) {
    librarySyncBridgeStatus.textContent = t('syncBridgeListening', { code: libraryBridge.code })
    return
  }
  if (kind === 'package') {
    librarySyncBridgeStatus.textContent =
      libraryBridgePullPercent != null
        ? t('syncBridgeReceivingProgress', { percent: libraryBridgePullPercent })
        : t('syncBridgeReceiving')
    return
  }
  if (kind === 'error') {
    librarySyncBridgeStatus.textContent = t('syncBridgeError')
    return
  }
  librarySyncBridgeStatus.textContent = t('syncBridgeIdle')
}

function renderSyncStatus(status: SyncStatus = getSyncStatus()) {
  const onTv = isSmartTvUi()
  const live = status.canLinkFolder && status.mode === 'handle'
  const folderActions = librarySyncExportBtn.parentElement
  librarySyncOpenBtn.hidden = false
  // TV: keep the device bridge only — folder/ZIP sync is useless with a remote.
  librarySyncFolderSection.hidden = onTv
  if (!onTv) {
    // No live folder link: promote Export ZIP as the primary transport action.
    folderActions?.classList.toggle('is-transport-only', !status.canLinkFolder)
    librarySyncFallback.hidden = status.canLinkFolder
    librarySyncChooseBtn.hidden = !status.canLinkFolder
    librarySyncChooseBtn.disabled = librarySyncBusy
    librarySyncImportFolderBtn.hidden = false
    librarySyncImportFolderBtn.disabled = librarySyncBusy
    librarySyncExportBtn.disabled = librarySyncBusy
    // ZIP import deposits into the linked shared folder — needs a writable folder link.
    librarySyncImportBtn.hidden = !status.canLinkFolder
    librarySyncImportBtn.disabled = librarySyncBusy || !status.canLinkFolder
    librarySyncNowBtn.hidden = !live
    librarySyncNowBtn.disabled = librarySyncBusy || !status.linked
    librarySyncNowBtn.textContent = t('syncNow')
    librarySyncDisconnectBtn.disabled = !status.linked || librarySyncBusy
    librarySyncDisconnectBtn.hidden = !live && !status.folderName
    if (librarySyncAutoLabel) librarySyncAutoLabel.hidden = !status.canLinkFolder
    librarySyncAuto.checked = status.auto
    librarySyncAuto.disabled = !live || librarySyncBusy
    librarySyncFolder.textContent = status.linked
      ? t('syncFolderLinked', { name: status.folderName || t('syncFolder') })
      : status.folderName
        ? t('syncFolderRelink', { name: status.folderName })
        : t('syncFolderNone')
    librarySyncLast.textContent = status.lastAt
      ? t('syncLast', { when: formatSyncWhen(status.lastAt) })
      : ''
    librarySyncLast.hidden = !status.lastAt
  }
  librarySyncBridgeHostBtn.disabled = librarySyncBusy || libraryBridgePulling
  librarySyncBridgeSendBtn.disabled = librarySyncBusy || libraryBridgePulling
  librarySyncBridgeStopBtn.disabled = !libraryBridge.listening && !libraryBridge.code
  // Keep "receiving…" visible while pull runs — pings/polls must not overwrite it.
  if (libraryBridgePulling) renderSyncBridgeStatus('package')
  else if (libraryBridge.listening) renderSyncBridgeStatus('listen')
}

async function pullLibraryBridge(code: string) {
  if (libraryBridgePulling) return
  libraryBridgePulling = true
  libraryBridgePullPercent = null
  renderSyncStatus()
  renderSyncBridgeStatus('package')
  toast(t('syncBridgeReceiving'), 120_000)
  try {
    const result = await libraryBridge.pullLibrary(code, (progress) => {
      libraryBridgePullPercent = progress.percent
      renderSyncBridgeStatus('package')
      toast(t('syncBridgeReceivingProgress', { percent: progress.percent }), 120_000)
    })
    await refreshLibraryButton()
    if (!libraryModal.hidden) await renderLibraryBrowser()
    toast(
      result.pulled > 0
        ? t('syncBridgeReceived', { n: result.pulled })
        : t('syncBridgeReceivedNone'),
    )
    renderSyncBridgeStatus(libraryBridge.listening ? 'ready' : 'idle')
  } catch (error) {
    libraryBridge.clearPendingPull()
    toast(error instanceof Error ? error.message : t('syncBridgeFail'))
    renderSyncBridgeStatus('error')
  } finally {
    libraryBridgePulling = false
    libraryBridgePullPercent = null
    renderSyncStatus()
  }
}

/** Resume display listen after TV reload / reconnect. */
function resumeLibraryBridgeListen() {
  if (libraryBridge.listening) return
  const saved = LibraryBridge.savedListenRoom()
  if (saved.length < 4) return
  librarySyncBridgeCode.value = saved
  libraryBridge.listen(saved)
  renderSyncBridgeStatus('listen')
  renderSyncStatus()
  void libraryBridge.pollReady(saved)
}

function stopLibraryBridge() {
  libraryBridge.stop()
  renderSyncBridgeStatus('idle')
  renderSyncStatus()
}

function hideSyncPanel() {
  librarySyncPanel.hidden = true
  librarySyncOpenBtn.setAttribute('aria-expanded', 'false')
}

function showSyncPanel() {
  hideLibraryItemMenu()
  hideFolderForm()
  librarySyncPanel.hidden = false
  librarySyncOpenBtn.setAttribute('aria-expanded', 'true')
  renderSyncStatus()
  if (!isSmartTvUi()) {
    void restoreSyncLink().then(renderSyncStatus).catch(() => {
      renderSyncStatus()
    })
  }
  if (isSmartTvUi()) {
    // Prefer the send field: PC creates a code and listens; TV types it and sends.
    queueMicrotask(() => focusTvEl(librarySyncBridgeCode))
  }
}

function toggleSyncPanel() {
  if (librarySyncPanel.hidden) showSyncPanel()
  else hideSyncPanel()
}

async function runLibrarySync(options: { quiet?: boolean } = {}) {
  if (librarySyncBusy) return
  const status = getSyncStatus()
  if (options.quiet && !(status.canLinkFolder && status.mode === 'handle' && status.linked)) return
  librarySyncBusy = true
  renderSyncStatus()
  try {
    if (!options.quiet) toast(t('syncBusy'))
    const result = await syncLibraryOrExport()
    renderSyncStatus(getSyncStatus())
    await refreshLibraryButton()
    if (!libraryModal.hidden) await renderLibraryBrowser()
    if (!options.quiet || result.pulled > 0 || result.pushed > 0 || (result.skippedMedia ?? 0) > 0) {
      toast(
        (result.skippedMedia ?? 0) > 0
          ? t('syncDoneSkipped', {
              pulled: result.pulled,
              pushed: result.pushed,
              skipped: result.skippedMedia ?? 0,
            })
          : t('syncDone', { pulled: result.pulled, pushed: result.pushed }),
      )
    }
  } catch (error) {
    if (!options.quiet) toast(error instanceof Error ? error.message : t('syncFail'))
    else console.error(error)
    renderSyncStatus()
  } finally {
    librarySyncBusy = false
    renderSyncStatus()
  }
}

function maybeAutoSyncLibrary() {
  if (!isSyncAutoEnabled()) return
  const status = getSyncStatus()
  if (!(status.canLinkFolder && status.mode === 'handle' && status.linked)) return
  void runLibrarySync({ quiet: true })
}

async function runLibraryImport(
  importer: () => Promise<{ pulled: number; pushed: number; folderName: string }>,
  options: { successToast?: (result: { pulled: number; pushed: number }) => string } = {},
) {
  if (librarySyncBusy) return
  librarySyncBusy = true
  renderSyncStatus()
  try {
    toast(t('syncBusy'))
    const result = await importer()
    renderSyncStatus(getSyncStatus())
    await refreshLibraryButton()
    if (!libraryModal.hidden) await renderLibraryBrowser()
    toast(
      options.successToast?.(result) ??
        t('syncDone', { pulled: result.pulled, pushed: result.pushed }),
    )
  } catch (error) {
    toast(error instanceof Error ? error.message : t('syncFail'))
    renderSyncStatus()
  } finally {
    librarySyncBusy = false
    renderSyncStatus()
  }
}

function renderLibraryPath(path: Array<{ id: string; name: string }>) {
  libraryPath.replaceChildren()
  const root = document.createElement('button')
  root.type = 'button'
  root.dataset.library = 'goto'
  root.dataset.id = ROOT_FOLDER_ID
  root.textContent = t('savedSongs')
  if (!path.length) root.setAttribute('aria-current', 'page')
  libraryPath.append(root)
  for (const [index, folder] of path.entries()) {
    const sep = document.createElement('span')
    sep.textContent = '/'
    sep.className = 'library-meta'
    libraryPath.append(sep)
    const crumb = document.createElement('button')
    crumb.type = 'button'
    crumb.dataset.library = 'goto'
    crumb.dataset.id = folder.id
    crumb.textContent = folder.name
    if (index === path.length - 1) crumb.setAttribute('aria-current', 'page')
    libraryPath.append(crumb)
  }
}

function appendLibraryRow(options: {
  kind: 'folder' | 'song'
  id: string
  title: string
  meta: string
  folderId?: string
  moveOptions?: Array<{ id: string; label: string }>
}) {
  const row = document.createElement('li')
  row.className = options.kind === 'folder' ? 'library-item is-folder' : 'library-item'

  const main = document.createElement('button')
  main.type = 'button'
  main.className = 'library-main'
  main.dataset.library = options.kind === 'folder' ? 'enter' : 'open'
  main.dataset.id = options.id

  const title = document.createElement('span')
  title.className = 'library-title'
  title.textContent = options.title

  const meta = document.createElement('span')
  meta.className = 'library-meta'
  meta.textContent = options.meta

  main.append(title, meta)

  const actions = document.createElement('div')
  actions.className = 'library-actions'

  const more = document.createElement('button')
  more.type = 'button'
  more.className = 'library-more'
  more.dataset.library = 'menu'
  more.dataset.id = options.id
  more.dataset.kind = options.kind
  more.dataset.title = options.title
  more.dataset.folderId = options.folderId || ROOT_FOLDER_ID
  more.dataset.moveOptions = JSON.stringify(options.moveOptions || libraryMoveOptions)
  more.setAttribute('aria-label', t('libraryActions', { title: options.title }))
  more.textContent = '⋯'
  actions.append(more)

  row.append(main, actions)
  libraryBrowser.append(row)
}

async function renderLibraryBrowser() {
  libraryLoading.hidden = false
  libraryBrowser.hidden = true
  libraryEmpty.hidden = true
  libraryBrowser.replaceChildren()
  try {
    const [children, path, moves] = await Promise.all([
      listLibraryChildren(currentLibraryFolder),
      folderPath(currentLibraryFolder),
      folderOptions(),
    ])
    libraryMoveOptions = moves
    renderLibraryPath(path)
    for (const child of children) {
      if (child.kind === 'folder') {
        const destinations = await folderMoveOptions(child.folder.id)
        appendLibraryRow({
          kind: 'folder',
          id: child.folder.id,
          title: child.folder.name,
          meta: t('folder'),
          folderId: child.folder.parentId || ROOT_FOLDER_ID,
          moveOptions: destinations,
        })
        continue
      }
      appendLibraryRow({
        kind: 'song',
        id: child.song.id,
        title: child.song.title,
        meta: libraryLabel(child.song),
        folderId: child.song.folderId,
      })
    }
    libraryEmpty.hidden = children.length > 0
  } catch (error) {
    console.error(error)
    toast(error instanceof Error ? error.message : t('playlistUnavailable'))
    libraryEmpty.hidden = false
  } finally {
    libraryLoading.hidden = true
    libraryBrowser.hidden = false
    // Force a layout pass — Tizen sometimes keeps a just-unhidden UL blank until reflow.
    void libraryBrowser.offsetHeight
  }
}

/** After opening a folder, keep the TV remote on the first child item (not the chrome). */
function focusLibraryBrowserContents() {
  if (!isSmartTvUi() || libraryModal.hidden) return
  const first = libraryBrowser.querySelector<HTMLElement>('.library-main')
  if (first) {
    focusTvEl(first)
    return
  }
  focusTvEl(libraryNewFolderBtn)
}

function afterLayout(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  })
}

async function openLibraryModal() {
  hideLibraryItemMenu()
  hideFolderForm()
  hideSyncPanel()
  libraryModal.hidden = false
  // Show spinner before heal/list — on TV the first IndexedDB pass can take a while.
  libraryLoading.hidden = false
  libraryBrowser.hidden = true
  libraryEmpty.hidden = true
  // Snap after layout: measuring while still display:none parks the card off-screen on Tizen.
  await afterLayout()
  libraryDrag.snap()
  try {
    await ensureLibraryReady()
    await healLibraryFolders()
  } catch (error) {
    console.error(error)
  }
  await refreshLibraryButton()
  await renderLibraryBrowser()
  // Cold IDB / paint glitch: count says songs exist but the list stayed empty — retry once.
  if (libraryBrowser.childElementCount === 0) {
    try {
      const count = await countLibrarySongs()
      if (count > 0) {
        await afterLayout()
        await renderLibraryBrowser()
      }
    } catch {
      /* ignore */
    }
  }
  if (!isSmartTvUi()) {
    void restoreSyncLink().then(renderSyncStatus).catch(() => undefined)
  } else {
    renderSyncStatus()
    // While listening, pick up packages even if SSE went quiet on Tizen.
    if (libraryBridge.listening || libraryBridge.code) void libraryBridge.pollReady()
  }
  libraryOpenBtn.setAttribute('aria-expanded', 'true')
  queueMicrotask(ensureTvFocus)
}

function closeLibraryModal() {
  libraryModal.hidden = true
  hideLibraryItemMenu()
  hideFolderForm()
  hideSyncPanel()
  libraryOpenBtn.setAttribute('aria-expanded', 'false')
  libraryDrag.stopDrag()
  void refreshLibraryButton()
}

async function loadSaved(id: string) {
  closeLibraryModal()
  const job = beginJob()
  const transport = ensurePlayer()
  await transport.resume()
  try {
    setStatus(t('openingSaved'), null)
    const song = await getLibrarySong(id)
    if (!song) throw new Error(t('songNotFound'))
    if (!job.alive()) return
    const { prepared, upgrade } = ensurePreparedLevels(song.notes, song.levels, song.sheets)
    if (song.kind === 'midi') {
      await startSong(song.title, prepared, null, job.alive)
    } else {
      setStatus(t('loadingAudio'), 0.08)
      const audio = await transport.decode(song.data.slice(0))
      if (!job.alive()) return
      await startSong(song.title, prepared, audio, job.alive)
    }
    if (upgrade && job.alive()) {
      void (async () => {
        const storedLevels = await toStoredNoteLevelsAsync(prepared)
        const storedSheets = await toStoredSheetsAsync(prepared)
        if (!job.alive()) return
        await putLibrarySong({
          ...song,
          levels: storedLevels,
          sheets: storedSheets,
          updatedAt: Date.now(),
        })
      })()
    }
  } catch (error) {
    if (!job.alive()) return
    fail(error)
  }
}

async function removeSaved(id: string) {
  try {
    const existing = await getLibrarySong(id)
    if (existing) rememberDeletedSong(existing)
    await removeLibrarySong(id)
    await refreshLibraryButton()
    await renderLibraryBrowser()
    // Push the deletion to the shared folder (tombstone prevents resurrection on pull).
    maybeAutoSyncLibrary()
  } catch (error) {
    toast(error instanceof Error ? error.message : t('removeSongFail'))
  }
}

async function loadFile(file: File) {
  const job = beginJob()
  const transport = ensurePlayer()
  await transport.resume()
  const source = fileSourceKey(file)
  try {
    if (isMidiFile(file)) {
      setStatus(t('readingMidi'), null)
      const bytes = await file.arrayBuffer()
      const parsed = notesFromMidi(bytes)
      if (!job.alive()) return
      setStatus(t('rebuildScore'), null)
      const levels = await buildPreparedLevelsAsync(parsed.notes)
      if (!job.alive()) return
      const title = file.name.replace(/\.(mid|midi)$/i, '') || parsed.title
      await startSong(title, levels, null, job.alive)
      if (job.alive()) {
        void rememberSong({
          title,
          kind: 'midi',
          source,
          mime: file.type || 'audio/midi',
          data: bytes,
          notes: parsed.notes,
          levels,
          duration: notesDuration(parsed.notes),
        })
      }
      return
    }
    if (file.size > 45 * 1024 * 1024) throw new Error(t('fileTooBig'))
    setStatus(t('loadingAudio'), 0.04)
    const bytes = await file.arrayBuffer()
    const audio = await transport.decode(bytes.slice(0))
    if (!job.alive()) return
    const raw = await transcribeAudio(
      audio,
      (label, ratio) => {
        if (job.alive()) setStatus(label, ratio)
      },
      job.signal,
    )
    if (!job.alive()) return
    const title = file.name.replace(/\.[^.]+$/, '') || 'Audio'
    setStatus(t('rebuildScore'), null)
    const levels = await buildPreparedLevelsAsync(raw)
    if (!job.alive()) return
    await startSong(title, levels, audio, job.alive)
    if (job.alive()) {
      void rememberSong({
        title,
        kind: 'audio',
        source,
        mime: file.type || 'application/octet-stream',
        data: bytes,
        notes: raw,
        levels,
        duration: audio.duration,
      })
    }
  } catch (error) {
    if (!job.alive()) return
    fail(error)
  }
}

async function loadLink(url: string) {
  if (!linkServerReachable) await refreshLinkServer()
  if (!linkServerReachable) {
    toast(serverBase() ? t('serverUnreachable') : t('linksNeedServer'))
    return
  }
  const sourceName = linkSourceName(url)
  if (!detectLink(url)) {
    toast(t('pasteLink'))
    return
  }
  const job = beginJob()
  const transport = ensurePlayer()
  await transport.resume()
  const source = linkSourceKey(url)
  try {
    const fileSource =
      detectLink(url) === 'audio' ||
      /^(?:MIDI|MP3|WAV|FLAC|M4A|AAC|OGG|OPUS|OGA|WEBM|AIF|AIFF|WMA|ALAC|CAF)$/.test(sourceName)
    setStatus(fileSource ? t('downloadingFile') : t('downloadingFrom', { source: sourceName }), null)
    const downloaded = await fetchLink(url, job.signal)
    if (!job.alive()) return
    const bytes = await downloaded.blob.arrayBuffer()
    const midi = sourceName === 'MIDI' || downloaded.blob.type.includes('midi') || isMidiBytes(bytes)
    if (midi) {
      setStatus(t('readingMidi'), null)
      const parsed = notesFromMidi(bytes)
      if (!job.alive()) return
      setStatus(t('rebuildScore'), null)
      const levels = await buildPreparedLevelsAsync(parsed.notes)
      if (!job.alive()) return
      const title = downloaded.title || parsed.title
      await startSong(title, levels, null, job.alive)
      if (job.alive()) {
        void rememberSong({
          title,
          kind: 'midi',
          source,
          mime: downloaded.blob.type || 'audio/midi',
          data: bytes,
          notes: parsed.notes,
          levels,
          duration: notesDuration(parsed.notes),
        })
      }
      return
    }
    if (bytes.byteLength > 45 * 1024 * 1024) throw new Error(t('fileTooBig'))
    setStatus(t('loadingAudio'), 0.05)
    const audio = await transport.decode(bytes.slice(0))
    if (!job.alive()) return
    const raw = await transcribeAudio(
      audio,
      (label, ratio) => {
        if (job.alive()) setStatus(label, ratio)
      },
      job.signal,
    )
    if (!job.alive()) return
    setStatus(t('rebuildScore'), null)
    const levels = await buildPreparedLevelsAsync(raw)
    if (!job.alive()) return
    await startSong(downloaded.title, levels, audio, job.alive)
    if (job.alive()) {
      void rememberSong({
        title: downloaded.title,
        kind: 'audio',
        source,
        mime: downloaded.blob.type || 'application/octet-stream',
        data: bytes,
        notes: raw,
        levels,
        duration: audio.duration,
      })
    }
  } catch (error) {
    if (!job.alive()) return
    fail(error)
  }
}

let cachedDemoLevels: PreparedLevel[] | null = null

async function loadDemo() {
  const job = beginJob()
  const transport = ensurePlayer()
  await transport.resume()
  try {
    setStatus(t('preparingDemo'), null)
    if (!cachedDemoLevels) cachedDemoLevels = buildPreparedLevels(demoNotes())
    await startSong(t('demoTitle'), cachedDemoLevels, null, job.alive)
  } catch (error) {
    if (!job.alive()) return
    fail(error)
  }
}

async function exportSheet() {
  if (!notes || recording || !statusEl.hidden) return
  closeSettingsModal()
  sheetBtn.disabled = true
  setStatus(t('generatingSheet'), null)
  try {
    const { songToSheetPdf } = await import('./sheet')
    const blob = await songToSheetPdf(notes, songTitle)
    download(blob, `${safeName(songTitle)}.pdf`)
    toast(t('sheetReady'))
  } catch (error) {
    fail(error)
  } finally {
    hideStatus()
    syncUi()
    poke()
  }
}

async function exportVideo() {
  if (!player || !notes || recording) return
  if (!canRecord()) {
    toast(t('noVideoRecord'))
    return
  }
  closeSettingsModal()
  recording = true
  document.body.classList.add('recording')
  topbar.classList.add('hidden')
  centerPlay.hidden = true
  recEl.hidden = false
  player.pause()
  canvas.width = 1920
  canvas.height = 1080
  ctx!.setTransform(1, 0, 0, 1, 0, 0)
  viz.setViewport(1920, 1080)
  viz.render(0, 0.016)
  try {
    await player.seek(0)
    const blob = await recordSong(canvas, player, async () => {
      const ended = new Promise<void>((resolve) => {
        const previous = player!.onChange
        player!.onChange = () => {
          previous?.()
          if (!player!.playing && player!.currentTime >= player!.duration - 0.2) {
            player!.onChange = previous
            resolve()
          }
        }
      })
      await player!.play()
      await ended
    })
    const ext = blob.type.includes('mp4') ? 'mp4' : 'webm'
    download(blob, `${safeName(songTitle)}-piano.${ext}`)
  } catch (error) {
    fail(error)
  } finally {
    recEl.hidden = true
    recording = false
    document.body.classList.remove('recording')
    fit()
    syncUi()
    poke()
  }
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 5000)
}

function safeName(title: string) {
  return title.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'pianosmith'
}

function canDismissGate() {
  return Boolean(notes && player && statusEl.hidden && !recording)
}

function syncGateDismiss() {
  const dismissible = canDismissGate() && !gate.hidden
  gate.classList.toggle('dismissible', dismissible)
  gateCloseBtn.hidden = !dismissible
}

function hideGate() {
  if (!canDismissGate()) return
  gate.hidden = true
  gateDrag.stopDrag()
  syncGateDismiss()
  syncUi()
  poke()
}

function showLibrary() {
  closeSettingsModal()
  player?.pause()
  gate.hidden = false
  topbar.classList.remove('hidden')
  syncGateDismiss()
  gateDrag.snap()
  syncUi()
  void refreshLibraryButton()
  void refreshLinkServer()
  queueMicrotask(ensureTvFocus)
}

libraryOpenBtn.setAttribute('aria-expanded', 'false')
settingsOpenBtn.setAttribute('aria-expanded', 'false')
libraryOpenBtn.addEventListener('click', () => {
  void openLibraryModal()
})

libraryModal.addEventListener('click', (event) => {
  const target = (event.target as HTMLElement | null)?.closest('[data-library]') as HTMLElement | null
  if (!target || !libraryModal.contains(target)) return
  const action = target.dataset.library
  const id = target.dataset.id || ''
  if (action === 'close') {
    closeLibraryModal()
    return
  }
  if (action === 'goto') {
    currentLibraryFolder = id
    hideLibraryItemMenu()
    hideFolderForm()
    void renderLibraryBrowser().then(() => {
      queueMicrotask(focusLibraryBrowserContents)
    })
    return
  }
  if (action === 'enter' && id) {
    currentLibraryFolder = id
    hideLibraryItemMenu()
    hideFolderForm()
    void renderLibraryBrowser().then(() => {
      queueMicrotask(focusLibraryBrowserContents)
    })
    return
  }
  if (action === 'open' && id) {
    void loadSaved(id)
    return
  }
  if (action === 'menu' && id) {
    let moveOptions = libraryMoveOptions
    try {
      const parsed = JSON.parse(target.dataset.moveOptions || '[]') as Array<{ id: string; label: string }>
      if (Array.isArray(parsed) && parsed.length) moveOptions = parsed
    } catch {
      /* keep defaults */
    }
    openLibraryItemMenu({
      kind: target.dataset.kind === 'folder' ? 'folder' : 'song',
      id,
      title: target.dataset.title || '',
      folderId: target.dataset.folderId || ROOT_FOLDER_ID,
      moveOptions,
    })
  }
})

libraryItemMenu.addEventListener('click', (event) => {
  const target = (event.target as HTMLElement | null)?.closest('[data-library-menu]') as HTMLElement | null
  if (!target || !libraryItemMenu.contains(target)) return
  const action = target.dataset.libraryMenu
  const item = libraryItemMenuTarget
  if (action === 'close') {
    hideLibraryItemMenu()
    return
  }
  if (action === 'move-back' || action === 'position-back') {
    libraryItemMenuMove.hidden = true
    libraryItemMenuPosition.hidden = true
    libraryItemMenuActions.hidden = false
    queueMicrotask(() => focusTvEl(el<HTMLButtonElement>('library-item-rename')))
    return
  }
  if (!item) return
  if (action === 'rename') {
    hideLibraryItemMenu()
    showLibraryNameForm(
      item.kind === 'folder' ? { kind: 'rename-folder', id: item.id } : { kind: 'rename-song', id: item.id },
      item.title,
    )
    return
  }
  if (action === 'move') {
    showLibraryItemMovePanel()
    return
  }
  if (action === 'position') {
    void showLibraryItemPositionPanel()
    return
  }
  if (action === 'position-to') {
    const moving = item
    const position = Number(target.dataset.position)
    hideLibraryItemMenu()
    void setLibraryItemPosition(moving.kind, moving.id, position)
      .then(async () => {
        await renderLibraryBrowser()
        maybeAutoSyncLibrary()
      })
      .catch((error: unknown) => {
        toast(error instanceof Error ? error.message : t('positionFail'))
        void renderLibraryBrowser()
      })
    return
  }
  if (action === 'move-to') {
    const folderId = target.dataset.id || ROOT_FOLDER_ID
    const moving = item
    hideLibraryItemMenu()
    const task =
      moving.kind === 'folder' ? moveFolder(moving.id, folderId) : moveLibrarySong(moving.id, folderId)
    void task
      .then(async () => {
        await renderLibraryBrowser()
        maybeAutoSyncLibrary()
      })
      .catch((error: unknown) => {
        toast(
          error instanceof Error
            ? error.message
            : moving.kind === 'folder'
              ? t('moveFolderFail')
              : t('moveSongFail'),
        )
        void renderLibraryBrowser()
      })
    return
  }
  if (action === 'remove') {
    const removing = item
    hideLibraryItemMenu()
    if (removing.kind === 'folder') {
      void removeFolder(removing.id)
        .then(async () => {
          if (currentLibraryFolder === removing.id) currentLibraryFolder = ROOT_FOLDER_ID
          await refreshLibraryButton()
          await renderLibraryBrowser()
          maybeAutoSyncLibrary()
        })
        .catch((error: unknown) => {
          toast(error instanceof Error ? error.message : t('deleteFolderFail'))
        })
      return
    }
    void removeSaved(removing.id)
  }
})

libraryNewFolderBtn.addEventListener('click', showFolderForm)
el<HTMLButtonElement>('library-folder-cancel').addEventListener('click', hideFolderForm)
librarySyncOpenBtn.addEventListener('click', toggleSyncPanel)
librarySyncChooseBtn.addEventListener('click', () => {
  void chooseSyncFolder()
    .then((status) => {
      renderSyncStatus(status)
      toast(t('syncFolderLinked', { name: status.folderName || t('syncFolder') }))
      void persistDesktopSyncPrefs()
      scheduleDesktopLibraryBackup(500)
    })
    .catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'AbortError') {
        toast(t('syncFolderAborted'))
        return
      }
      toast(error instanceof Error ? error.message : t('syncFail'))
      renderSyncStatus()
    })
})
librarySyncImportFolderBtn.addEventListener('click', () => {
  librarySyncDirInput.value = ''
  librarySyncDirInput.click()
})
librarySyncExportBtn.addEventListener('click', () => {
  void runLibraryImport(() => exportLibraryZip(), {
    successToast: (result) => t('syncZipExported', { n: result.pushed }),
  })
})
librarySyncImportBtn.addEventListener('click', () => {
  void (async () => {
    const status = getSyncStatus()
    if (!status.canLinkFolder) {
      toast(t('syncZipNeedsFolder'))
      return
    }
    if (status.mode !== 'handle') {
      try {
        const next = await chooseSyncFolder()
        renderSyncStatus(next)
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          toast(t('syncFolderAborted'))
          return
        }
        toast(error instanceof Error ? error.message : t('syncFail'))
        return
      }
    }
    librarySyncZipInput.value = ''
    librarySyncZipInput.click()
  })()
})
librarySyncZipInput.addEventListener('change', () => {
  const file = librarySyncZipInput.files?.[0]
  if (!file) return
  void runLibraryImport(() => importLibraryZip(file))
})
librarySyncDirInput.addEventListener('change', () => {
  const files = librarySyncDirInput.files
  if (!files?.length) return
  void runLibraryImport(() => importLibraryFiles(files))
})
librarySyncNowBtn.addEventListener('click', () => {
  void runLibrarySync()
})
librarySyncDisconnectBtn.addEventListener('click', () => {
  void disconnectSyncFolder()
    .then((status) => {
      renderSyncStatus(status)
      toast(t('syncFolderNone'))
      void persistDesktopSyncPrefs()
    })
    .catch((error: unknown) => {
      toast(error instanceof Error ? error.message : t('syncFail'))
    })
})
librarySyncAuto.addEventListener('change', () => {
  setSyncAuto(librarySyncAuto.checked)
  renderSyncStatus()
  void persistDesktopSyncPrefs()
})

libraryBridge.setHandlers({
  onStatus: (kind) => {
    if (libraryBridgePulling && (kind === 'ready' || kind === 'listen' || kind === 'hello')) return
    renderSyncBridgeStatus(kind)
  },
  onReady: (code) => {
    void pullLibraryBridge(code)
  },
})

librarySyncBridgeHostBtn.addEventListener('click', () => {
  void (async () => {
    try {
      const code = await libraryBridge.createRoom()
      librarySyncBridgeCode.value = code
      libraryBridge.listen(code)
      renderSyncBridgeStatus('listen')
      renderSyncStatus()
      toast(t('syncBridgeWaiting', { code }))
    } catch (error) {
      toast(error instanceof Error ? error.message : t('syncBridgeFail'))
      renderSyncBridgeStatus('error')
    }
  })()
})

if (isSmartTvUi()) resumeLibraryBridgeListen()

librarySyncBridgeStopBtn.addEventListener('click', () => {
  stopLibraryBridge()
})

librarySyncBridgeSendBtn.addEventListener('click', () => {
  const code = librarySyncBridgeCode.value
  void (async () => {
    librarySyncBusy = true
    renderSyncStatus()
    try {
      toast(t('syncBridgeSending'))
      const result = await libraryBridge.pushLibrary(code)
      toast(t('syncBridgeSent', { n: result.songs }))
    } catch (error) {
      toast(error instanceof Error ? error.message : t('syncBridgeFail'))
    } finally {
      librarySyncBusy = false
      renderSyncStatus()
    }
  })()
})

renderSyncStatus()
renderSyncBridgeStatus('idle')

libraryFolderForm.addEventListener('submit', (event) => {
  event.preventDefault()
  const name = libraryFolderName.value
  const mode = libraryNameFormMode
  const done = async () => {
    hideFolderForm()
    await renderLibraryBrowser()
    maybeAutoSyncLibrary()
  }
  if (mode.kind === 'rename-folder') {
    void renameFolder(mode.id, name)
      .then(done)
      .catch((error: unknown) => {
        toast(error instanceof Error ? error.message : t('renameFail'))
      })
    return
  }
  if (mode.kind === 'rename-song') {
    void renameLibrarySong(mode.id, name)
      .then(done)
      .catch((error: unknown) => {
        toast(error instanceof Error ? error.message : t('renameFail'))
      })
    return
  }
  void createFolder(name, currentLibraryFolder)
    .then(done)
    .catch((error: unknown) => {
      toast(error instanceof Error ? error.message : t('createFolderFail'))
    })
})

function openSettingsModal() {
  if (!notes || recording || !statusEl.hidden) return
  settingsModal.hidden = false
  settingsOpenBtn.setAttribute('aria-expanded', 'true')
  settingsDrag.snap()
  poke()
  queueMicrotask(() => {
    if (isSmartTvUi()) focusTvEl(settingsCloseBtn)
    else ensureTvFocus()
  })
}

function closeSettingsModal() {
  settingsModal.hidden = true
  settingsOpenBtn.setAttribute('aria-expanded', 'false')
  settingsDrag.stopDrag()
  poke()
}

function showExitConfirm() {
  exitModal.hidden = false
  exitDrag.snap()
  poke()
  queueMicrotask(() => focusTvEl(exitCancelBtn))
}

function closeExitConfirm() {
  exitModal.hidden = true
  exitDrag.stopDrag()
  poke()
  queueMicrotask(ensureTvFocus)
}

function dismissOverlays(event?: KeyboardEvent) {
  if (!exitModal.hidden) {
    event?.preventDefault()
    closeExitConfirm()
    return true
  }
  if (!libraryModal.hidden) {
    event?.preventDefault()
    if (!libraryFolderForm.hidden) {
      hideFolderForm()
      return true
    }
    closeLibraryModal()
    return true
  }
  if (!settingsModal.hidden) {
    event?.preventDefault()
    closeSettingsModal()
    return true
  }
  if (!gate.hidden && canDismissGate()) {
    // On Smart TV, Back opens the exit confirm instead of returning to the song.
    // Escape / non-TV still dismisses the "New" gate via × semantics.
    if (isSmartTvUi() && event && isBackKey(event)) return false
    event?.preventDefault()
    hideGate()
    return true
  }
  return false
}

exitModal.addEventListener('click', (event) => {
  const target = (event.target as HTMLElement | null)?.closest('[data-exit]') as HTMLElement | null
  if (!target || !exitModal.contains(target)) return
  if (target.dataset.exit === 'close') {
    closeExitConfirm()
    return
  }
  if (target.dataset.exit === 'confirm') {
    closeExitConfirm()
    exitTizenApp()
  }
})

window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return
  dismissOverlays(event)
})

gate.addEventListener('pointerdown', (event) => {
  if (event.target !== gate || !canDismissGate()) return
  hideGate()
})

gateCloseBtn.addEventListener('click', (event) => {
  event.preventDefault()
  hideGate()
})

fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0]
  fileInput.value = ''
  if (file) void loadFile(file)
})

panel.addEventListener('submit', (event) => {
  event.preventDefault()
  if (!linkServerReachable) return
  void loadLink(ytInput.value)
})

demoBtn.addEventListener('click', () => {
  void loadDemo()
})

cancelBtn.addEventListener('click', cancelJob)
resetBtn.addEventListener('click', showLibrary)
seekBackBtn.addEventListener('click', () => seekTransport(-seekStep))
seekForwardBtn.addEventListener('click', () => seekTransport(seekStep))
seekStepBtn.addEventListener('click', () => {
  const index = SEEK_STEPS.indexOf(seekStep)
  setSeekStep(SEEK_STEPS[(index + 1) % SEEK_STEPS.length] ?? 2)
  poke()
})

playBtn.addEventListener('click', () => {
  void ensurePlayer().toggle()
})
centerPlay.addEventListener('click', () => {
  void ensurePlayer().toggle()
})
canvas.addEventListener('click', () => {
  if (!notes || !gate.hidden || !statusEl.hidden || recording) return
  void ensurePlayer().toggle()
})

settingsOpenBtn.addEventListener('click', () => {
  openSettingsModal()
})

settingsCloseBtn.addEventListener('click', () => {
  closeSettingsModal()
})

settingsModal.addEventListener('click', (event) => {
  const target = event.target as HTMLElement | null
  if (target?.dataset.settings === 'close') closeSettingsModal()
})

speedBtn.addEventListener('click', () => {
  const current = player?.rate ?? loadSavedRate()
  const index = RATES.indexOf(current)
  const next = RATES[(index + 1) % RATES.length] ?? 1
  localStorage.setItem('pianosmith.rate', String(next))
  void ensurePlayer().setRate(next)
  syncUi()
})

namesBtn.addEventListener('click', () => {
  const next = namesBtn.getAttribute('aria-pressed') !== 'true'
  namesBtn.setAttribute('aria-pressed', next ? 'true' : 'false')
  viz.setShowNames(next)
  localStorage.setItem('pianosmith.names', next ? '1' : '0')
  markVizDirty()
})

handsBtn.addEventListener('click', () => {
  const next = handsBtn.getAttribute('aria-pressed') !== 'true'
  handsBtn.setAttribute('aria-pressed', next ? 'true' : 'false')
  viz.setShowHands(next)
  localStorage.setItem('pianosmith.hands', next ? '1' : '0')
  markVizDirty()
})

viewFallingBtn.addEventListener('click', () => {
  applyViewMode('falling')
  fit()
})
viewSheetBtn.addEventListener('click', () => {
  applyViewMode('sheet')
  fit()
})
sheetThemeLightBtn.addEventListener('click', () => applySheetTheme('light'))
sheetThemeDarkBtn.addEventListener('click', () => applySheetTheme('dark'))

zoomBtn.addEventListener('click', () => {
  const next = zoomBtn.getAttribute('aria-pressed') !== 'true'
  zoomBtn.setAttribute('aria-pressed', next ? 'true' : 'false')
  viz.setZoom(next)
  localStorage.setItem('pianosmith.zoom', next ? '1' : '0')
  syncKeysUi()
  markVizDirty()
})

keysLeftFewerBtn.addEventListener('click', () => stepKeyEdge('left', -1))
keysLeftMoreBtn.addEventListener('click', () => stepKeyEdge('left', 1))
keysRightFewerBtn.addEventListener('click', () => stepKeyEdge('right', -1))
keysRightMoreBtn.addEventListener('click', () => stepKeyEdge('right', 1))

audioBtn.addEventListener('click', () => {
  const muted = audioBtn.getAttribute('aria-pressed') === 'true'
  localStorage.setItem('pianosmith.audio', muted ? '0' : '1')
  ensurePlayer().setMuted(muted)
  syncAudioButton(muted)
})

soundSourceBtn.addEventListener('click', () => {
  if (soundSourceBtn.hidden || soundSourceBtn.disabled) return
  const next: SoundSource = soundSource === 'piano' ? 'original' : 'piano'
  applySoundSource(next)
})

difficultyDownBtn.addEventListener('click', () => {
  applyDifficulty(difficulty - 1)
})

difficultyUpBtn.addEventListener('click', () => {
  applyDifficulty(difficulty + 1)
})

practiceWaitBtn.addEventListener('click', () => {
  practiceWait = practiceWaitBtn.getAttribute('aria-pressed') !== 'true'
  localStorage.setItem('pianosmith.practiceWait', practiceWait ? '1' : '0')
  ensurePlayer().setPracticeWait(practiceWait)
  if (practiceWait) {
    midiInput.onNotes(onMidiActivity)
    void midiInput.start().then((status) => {
      if (midiBridgeMode === 'off') {
        midiBridgeStatusKey =
          status === 'ok' ? 'midiBridgeMidiOk' : status === 'unsupported' ? 'midiBridgeNoWebMidi' : 'midiBridgeNoWebMidi'
        syncPracticeUi()
      }
    })
  }
  syncPracticeUi()
})

midiBridgeHostBtn.addEventListener('click', () => {
  void (async () => {
    try {
      midiBridgeStatusKey = 'midiBridgeListening'
      syncPracticeUi()
      const code = await midiBridge.createRoom()
      midiBridge.setHandlers(
        (midi, on) => ensurePlayer().midiNote(midi, on),
        (status) => {
          if (status === 'error') midiBridgeStatusKey = 'midiBridgeError'
          else if (status === 'ready') midiBridgeStatusKey = 'midiBridgeReady'
          else if (status === 'peer') {
            midiBridgeStatusKey = 'midiBridgePeerOn'
            toast(t('midiBridgePeerOn'))
          } else if (status === 'peer-gone') {
            midiBridgeStatusKey = 'midiBridgePeerOff'
            toast(t('midiBridgePeerOff'))
          }
          syncPracticeUi()
        },
      )
      midiBridge.listen(code)
      midiBridgeMode = 'tv'
      midiBridgeCodeInput.value = code
      localStorage.setItem('pianosmith.midiRoom', code)
      syncPracticeUi()
      syncTvScreenSaver()
    } catch {
      midiBridgeMode = 'off'
      midiBridgeStatusKey = 'midiBridgeError'
      syncPracticeUi()
      syncTvScreenSaver()
    }
  })()
})

midiBridgeJoinBtn.addEventListener('click', () => {
  const code = midiBridgeCodeInput.value.trim().toUpperCase()
  if (code.length < 4) return
  // Wake lock + silent video must start in this tap — awaits drop Android user activation.
  midiBridgeMode = 'device'
  armScreenWakeFromGesture()
  void (async () => {
    midiBridge.setHandlers(null, (status) => {
      if (status === 'error') {
        midiBridgeStatusKey = 'midiBridgeError'
        syncPracticeUi()
      }
    })
    midiBridge.joinRoom(code)
    midiInput.onNotes(onMidiActivity)
    const midiStatus = await midiInput.start()
    if (midiStatus === 'unsupported' || midiStatus === 'denied') {
      midiBridgeStatusKey = 'midiBridgeNoWebMidi'
    } else {
      midiBridgeStatusKey = 'midiBridgeMidiOk'
    }
    localStorage.setItem('pianosmith.midiRoom', code)
    syncPracticeUi()
    syncTvScreenSaver()
  })()
})

midiBridgeStopBtn.addEventListener('click', () => {
  midiBridge.stop()
  midiInput.stop()
  midiInput.onNotes(null)
  midiBridgeMode = 'off'
  midiBridgeStatusKey = 'midiBridgeIdle'
  syncPracticeUi()
  syncTvScreenSaver()
})

loopBtn.addEventListener('click', () => {
  const next = loopBtn.getAttribute('aria-pressed') !== 'true'
  localStorage.setItem('pianosmith.loop', next ? '1' : '0')
  ensurePlayer().setLoop(next)
  void refreshLoopPlayback()
})

loopABtn.addEventListener('click', () => {
  const p = ensurePlayer()
  if (!p.duration) return
  p.setLoopStart(p.currentTime)
  enableLoop()
  void refreshLoopPlayback()
})

loopBBtn.addEventListener('click', () => {
  const p = ensurePlayer()
  if (!p.duration) return
  p.setLoopEnd(p.currentTime)
  enableLoop()
  void refreshLoopPlayback()
})

loopClearBtn.addEventListener('click', () => {
  ensurePlayer().clearLoopRange()
  void refreshLoopPlayback()
})

midiBtn.addEventListener('click', () => {
  if (!notes) return
  download(songToMidiBlob(notes, songTitle), `${safeName(songTitle)}.mid`)
})

sheetBtn.addEventListener('click', () => {
  void exportSheet()
})

videoBtn.addEventListener('click', () => {
  void exportVideo()
})

scrub.addEventListener('pointerdown', () => {
  scrubbing = true
  poke()
  if (player?.playing) {
    scrubWasPlaying = true
    player.pause()
  } else {
    scrubWasPlaying = false
  }
})
scrub.addEventListener('pointerup', () => endScrub(true))
scrub.addEventListener('pointercancel', () => endScrub(true))
scrub.addEventListener('input', () => {
  scrubToFraction(Number(scrub.value) / 1000)
})
scrub.addEventListener('change', () => {
  scrubToFraction(Number(scrub.value) / 1000)
})

serverInput.addEventListener('change', () => {
  const next = serverInput.value.trim().replace(/\/$/, '') || serverFieldValue()
  serverInput.value = next
  localStorage.setItem('pianosmith.server', next)
  void refreshLinkServer()
})

function isPhoneUi() {
  if (isSmartTvUi()) return false
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    (navigator.maxTouchPoints > 0 && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent))
  )
}

function syncDropTitle() {
  const title = drop.querySelector('strong')
  if (!title) return
  const key = isPhoneUi() ? 'dropTitlePhone' : 'dropTitle'
  title.dataset.i18n = key
  title.textContent = t(key)
}

if (isSmartTvUi()) {
  document.documentElement.classList.add('is-tv')
  drop.hidden = true
} else if (isPhoneUi()) {
  document.documentElement.classList.add('is-phone')
  syncDropTitle()
} else {
  window.addEventListener('dragover', (event) => {
    event.preventDefault()
    drop.classList.add('hot')
  })
  window.addEventListener('dragleave', () => drop.classList.remove('hot'))
  window.addEventListener('drop', (event) => {
    event.preventDefault()
    drop.classList.remove('hot')
    const file = event.dataTransfer?.files?.[0]
    if (file) void loadFile(file)
  })
}

window.addEventListener('pointermove', poke)

function isTextEntryTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag !== 'INPUT') return false
  const type = (target as HTMLInputElement).type
  return type !== 'range'
}

function isArrowKey(event: KeyboardEvent) {
  const key = event.key
  const code = event.keyCode
  return (
    key === 'ArrowUp' ||
    key === 'ArrowDown' ||
    key === 'ArrowLeft' ||
    key === 'ArrowRight' ||
    code === 37 ||
    code === 38 ||
    code === 39 ||
    code === 40
  )
}

/** Prefer buttons/summaries so the remote does not start trapped in a text field. */
function preferredTvFocusable(): HTMLElement | null {
  const items = tvFocusables()
  return (
    items.find((node) => node.tagName === 'BUTTON' || node.tagName === 'SUMMARY' || node.tagName === 'A') ??
    items[0] ??
    null
  )
}

/** On TV, D-pad / Back leave text inputs so navigation is not trapped. */
function escapeTvTextEntry(event: KeyboardEvent): boolean {
  if (!isSmartTvUi() || !isTextEntryTarget(event.target)) return false
  if (!isArrowKey(event) && !isBackKey(event)) return false
  event.preventDefault()
  event.stopPropagation()
  const from = event.target instanceof HTMLElement ? event.target : null
  if (isBackKey(event)) {
    try {
      from?.blur()
    } catch {
      /* ignore */
    }
    focusTvEl(preferredTvFocusable())
    return true
  }
  const key = event.key
  const code = event.keyCode
  let dx = 0
  let dy = 0
  if (key === 'ArrowUp' || code === 38) dy = -1
  else if (key === 'ArrowDown' || code === 40) dy = 1
  else if (key === 'ArrowLeft' || code === 37) dx = -1
  else if (key === 'ArrowRight' || code === 39) dx = 1
  // Move from the field itself — blurring first loses the origin and skips siblings
  // like the bridge "Send" button next to / below the code input.
  moveTvFocus(dx, dy, from)
  if (document.activeElement === from) {
    try {
      from?.blur()
    } catch {
      /* ignore */
    }
    focusTvEl(preferredTvFocusable())
  }
  return true
}

function isTizenTv() {
  return typeof (window as Window & { tizen?: unknown }).tizen !== 'undefined'
}

type SamsungAppCommon = {
  AppCommonScreenSaverState?: { SCREEN_SAVER_ON: number; SCREEN_SAVER_OFF: number }
  setScreenSaver: (state: number, success?: () => void, error?: (error: unknown) => void) => void
}

type TizenPower = {
  request?: (resource: string, state: string) => void
  release?: (resource: string) => void
  setScreenState?: (state: string) => void
}

/**
 * Keep the panel awake while playing, or while the MIDI bridge is active.
 * Play/bridge: screensaver OFF + power hold + silent video (TV Auto Protection
 * ignores setScreenSaver(OFF) alone after ~10 minutes with no remote input).
 * Idle/pause: screensaver ON + power.release + destroy the video element, or
 * Auto Protection never starts.
 */
let tvScreenSaverTimer = 0
let tvScreenSaverPlaying = false
let tvKeepAwakeLastMs = 0
let tvKeepAwakeVideo: HTMLVideoElement | null = null
let screenWakeLock: WakeLockSentinel | null = null

function shouldKeepScreenAwake(): boolean {
  return Boolean(player?.playing) || midiBridgeMode === 'tv' || midiBridgeMode === 'device'
}

function armScreenWakeFromGesture() {
  tvScreenSaverPlaying = false
  if (tvScreenSaverTimer) {
    window.clearInterval(tvScreenSaverTimer)
    tvScreenSaverTimer = 0
  }
  setTvScreenAwake(true)
  syncTvScreenSaver()
}

async function setBrowserScreenWakeLock(awake: boolean) {
  if (!awake) {
    const lock = screenWakeLock
    screenWakeLock = null
    try {
      await lock?.release()
    } catch {
      /* ignore */
    }
    return
  }
  if (isSmartTvUi()) return
  const nav = navigator as Navigator & {
    wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinel> }
  }
  if (!nav.wakeLock || document.visibilityState !== 'visible') return
  try {
    if (screenWakeLock) {
      try {
        await screenWakeLock.release()
      } catch {
        /* ignore */
      }
      screenWakeLock = null
    }
    const lock = await nav.wakeLock.request('screen')
    screenWakeLock = lock
    lock.addEventListener('release', () => {
      if (screenWakeLock === lock) screenWakeLock = null
      if (shouldKeepScreenAwake() && document.visibilityState === 'visible') {
        void setBrowserScreenWakeLock(true)
      }
    })
  } catch {
    /* denied / unsupported — silent video fallback still runs on phone */
  }
}

type TizenWindow = Window & {
  webapis?: { appcommon?: SamsungAppCommon }
  tizen?: { power?: TizenPower }
  __pianosmithKeepAwake?: boolean
  __pianosmithScreenOff?: () => void
  __pianosmithScreenOn?: () => void
}

function tizenRoot(): TizenWindow {
  const local = window as TizenWindow
  if (local.webapis?.appcommon || local.tizen) return local
  try {
    const topWin = window.top as TizenWindow | null
    if (topWin && (topWin.webapis?.appcommon || topWin.tizen)) return topWin
  } catch {
    /* cross-origin */
  }
  return local
}

function applySamsungScreenSaver(allowScreensaver: boolean) {
  const win = tizenRoot()
  try {
    if (allowScreensaver) win.__pianosmithScreenOn?.()
    else win.__pianosmithScreenOff?.()
  } catch {
    /* ignore */
  }
  try {
    const appcommon = win.webapis?.appcommon
    if (!appcommon?.setScreenSaver) return
    const states = appcommon.AppCommonScreenSaverState
    const off = states?.SCREEN_SAVER_OFF ?? 0
    const on = states?.SCREEN_SAVER_ON ?? 1
    appcommon.setScreenSaver(
      allowScreensaver ? on : off,
      () => undefined,
      () => undefined,
    )
  } catch {
    /* ignore */
  }
}

function holdTizenScreenPower(hold: boolean) {
  try {
    const power = tizenRoot().tizen?.power
    if (!power) return
    if (hold) {
      power.request?.('SCREEN', 'SCREEN_NORMAL')
      power.setScreenState?.('SCREEN_NORMAL')
    } else {
      power.release?.('SCREEN')
    }
  } catch {
    /* ignore */
  }
}

/**
 * Invisible muted MP4. Needed on Tizen during play (setScreenSaver OFF alone is
 * not enough). Must be destroyed on idle — a leftover media element blocks
 * Auto Protection after Pause / Nuovo.
 */
function setTvKeepAwakeMedia(awake: boolean) {
  if (!awake) {
    if (tvKeepAwakeVideo) {
      const video = tvKeepAwakeVideo
      tvKeepAwakeVideo = null
      try {
        video.pause()
        video.removeAttribute('src')
        video.load()
        video.remove()
      } catch {
        /* ignore */
      }
    }
    return
  }
  if (!tvKeepAwakeVideo) {
    const video = document.createElement('video')
    video.setAttribute('playsinline', '')
    video.setAttribute('webkit-playsinline', '')
    video.setAttribute('muted', '')
    video.muted = true
    video.defaultMuted = true
    video.volume = 0
    video.loop = true
    video.autoplay = true
    video.playsInline = true
    video.preload = 'auto'
    video.setAttribute('aria-hidden', 'true')
    video.src = new URL(`${import.meta.env.BASE_URL}tv-keep-awake.mp4`, window.location.href).toString()
    Object.assign(video.style, {
      position: 'fixed',
      left: '0',
      bottom: '0',
      width: '1px',
      height: '1px',
      opacity: '0',
      pointerEvents: 'none',
      zIndex: '-1',
    })
    document.body.appendChild(video)
    tvKeepAwakeVideo = video
  }
  const video = tvKeepAwakeVideo
  video.style.display = 'block'
  video.muted = true
  const play = video.play()
  if (play && typeof play.catch === 'function') void play.catch(() => undefined)
}

function setTvScreenAwake(awake: boolean) {
  const win = tizenRoot()
  win.__pianosmithKeepAwake = awake
  applySamsungScreenSaver(!awake)
  holdTizenScreenPower(awake)
  setTvKeepAwakeMedia(awake)
  if (!isSmartTvUi()) void setBrowserScreenWakeLock(awake)
}

function syncTvScreenSaver() {
  const keepAwake = shouldKeepScreenAwake()
  if (keepAwake === tvScreenSaverPlaying && tvScreenSaverTimer !== 0) {
    return
  }
  tvScreenSaverPlaying = keepAwake
  setTvScreenAwake(keepAwake)
  if (tvScreenSaverTimer) {
    window.clearInterval(tvScreenSaverTimer)
    tvScreenSaverTimer = 0
  }
  // Re-assert both directions so play stays awake and idle can sleep.
  tvScreenSaverTimer = window.setInterval(() => {
    const want = shouldKeepScreenAwake()
    if (want !== tvScreenSaverPlaying) {
      tvScreenSaverPlaying = want
      setTvScreenAwake(want)
      return
    }
    const win = tizenRoot()
    win.__pianosmithKeepAwake = want
    applySamsungScreenSaver(!want)
    holdTizenScreenPower(want)
    if (want) {
      if (tvKeepAwakeVideo?.paused) setTvKeepAwakeMedia(true)
      if (!isSmartTvUi() && !screenWakeLock) void setBrowserScreenWakeLock(true)
    } else {
      setTvKeepAwakeMedia(false)
      holdTizenScreenPower(false)
    }
  }, 2000)
}

/** Called from the render loop so keep-awake does not depend only on player events. */
function tickTvKeepAwake(now = performance.now()) {
  const want = shouldKeepScreenAwake()
  if (want !== tvScreenSaverPlaying) {
    syncTvScreenSaver()
    return
  }
  if (now - tvKeepAwakeLastMs < 2000) return
  tvKeepAwakeLastMs = now
  if (!tvScreenSaverTimer) syncTvScreenSaver()
}

function isSmartTvUi() {
  return (
    isTizenTv() ||
    document.documentElement.classList.contains('is-tv') ||
    /Tizen|SMART-TV|SmartTV|Samsung/i.test(navigator.userAgent)
  )
}

function isBackKey(event: KeyboardEvent) {
  const key = event.key
  const code = event.keyCode
  return (
    key === 'Back' ||
    key === 'XF86Back' ||
    key === 'GoBack' ||
    key === 'BrowserBack' ||
    key === 'Escape' ||
    code === 10009 ||
    code === 461 ||
    code === 27
  )
}

function isPlayPauseKey(event: KeyboardEvent) {
  const key = event.key
  const code = event.keyCode
  return (
    key === ' ' ||
    key === 'MediaPlayPause' ||
    key === 'XF86AudioPlay' ||
    key === 'XF86AudioPause' ||
    key === 'MediaPlay' ||
    key === 'MediaPause' ||
    code === 32 ||
    code === 10252 || // MediaPlayPause
    code === 415 || // MediaPlay
    code === 19 // MediaPause
  )
}

function seekDeltaFromKey(event: KeyboardEvent): number | null {
  const key = event.key
  const code = event.code
  const keyCode = event.keyCode
  const left =
    key === 'ArrowLeft' ||
    key === 'Left' ||
    code === 'ArrowLeft' ||
    keyCode === 37 ||
    key === 'MediaTrackPrevious' ||
    key === 'MediaRewind' ||
    key === 'XF86AudioRewind' ||
    key === 'XF86Previous' ||
    keyCode === 412 ||
    keyCode === 10232 ||
    keyCode === 177
  const right =
    key === 'ArrowRight' ||
    key === 'Right' ||
    code === 'ArrowRight' ||
    keyCode === 39 ||
    key === 'MediaTrackNext' ||
    key === 'MediaFastForward' ||
    key === 'XF86AudioForward' ||
    key === 'XF86Next' ||
    keyCode === 417 ||
    keyCode === 10233 ||
    keyCode === 176
  if (!left && !right) return null
  const step = currentSeekStep(event.shiftKey)
  return left ? -step : step
}

function isVisibleFocusable(node: HTMLElement) {
  if (node.hasAttribute('disabled') || (node as HTMLButtonElement).disabled) return false
  if (node.closest('[hidden]')) return false
  const style = getComputedStyle(node)
  if (style.display === 'none' || style.visibility === 'hidden') return false
  const rect = node.getBoundingClientRect()
  return rect.width > 2 && rect.height > 2
}

/** Controls the TV remote can land on in the current overlay / top bar. */
function tvFocusables(): HTMLElement[] {
  const roots: HTMLElement[] = []
  if (!exitModal.hidden) roots.push(exitModal)
  else if (!libraryModal.hidden) roots.push(libraryModal)
  else if (!settingsModal.hidden) roots.push(settingsModal)
  else if (!statusEl.hidden) roots.push(statusEl)
  else if (!gate.hidden) roots.push(gate)
  else if (!topbar.hidden) roots.push(topbar)
  // Never mix the big center Play with an open dialog — it steals D-pad Up from ×.
  if (
    !centerPlay.hidden &&
    exitModal.hidden &&
    libraryModal.hidden &&
    settingsModal.hidden &&
    gate.hidden
  ) {
    roots.push(centerPlay)
  }

  const nodes = roots.flatMap((root) =>
    [...root.querySelectorAll<HTMLElement>('button, a[href], input, summary, select, [tabindex]:not([tabindex="-1"])')],
  )
  return nodes.filter((node) => {
    if (!isVisibleFocusable(node)) return false
    if (node.tagName === 'INPUT') {
      const type = (node as HTMLInputElement).type
      // Skip file pickers on TV; keep text/url/range reachable.
      if (type === 'file') return false
    }
    return true
  })
}

function focusTvEl(node: HTMLElement | null | undefined) {
  if (!node) return
  try {
    node.focus()
    node.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  } catch {
    /* ignore */
  }
}

function moveTvFocus(dx: number, dy: number, fromEl?: HTMLElement | null) {
  const items = tvFocusables()
  if (!items.length) return
  const active =
    fromEl && items.includes(fromEl)
      ? fromEl
      : document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
  const current = active && items.includes(active) ? active : null
  if (!current) {
    focusTvEl(preferredTvFocusable() ?? items[0])
    return
  }

  // Groups with side-by-side (or stacked) controls: prefer DOM order so the TV
  // remote can reach every sibling (e.g. Opzioni ↔ Nuovo, bridge code → Send).
  if (dx !== 0 || dy !== 0) {
    const row = current.closest(
      '.library-item, .library-path, .settings-keys, .settings-grid, .library-toolbar, .library-sync-actions, .library-sync-bridge-row, #topbar > .row',
    )
    if (row) {
      // Horizontal strips: Left/Right follow DOM order even when flex/grid wraps.
      const horizontalOnly = row.matches(
        '#topbar > .row, .library-path, .settings-keys, .settings-grid, .library-toolbar',
      )
      if (!horizontalOnly || dx !== 0) {
        const rowItems = items.filter((node) => row.contains(node))
        const rowIndex = rowItems.indexOf(current)
        if (rowIndex >= 0) {
          const step = dx !== 0 ? dx : dy
          const sibling = rowItems[rowIndex + step]
          if (sibling) {
            focusTvEl(sibling)
            return
          }
          // No sibling in that direction inside the row — fall through to spatial nav.
        }
      }
    }
  }

  const overlayClose = items.find(
    (node) =>
      node.id === 'settings-close' ||
      node.id === 'library-close' ||
      node.getAttribute('data-exit') === 'close',
  )

  // Library path ↔ toolbar/list: spatial nav often stalls on the first crumb on Tizen.
  if (dy > 0 && current.closest('.library-path')) {
    const below =
      items.find((node) => node.closest('.library-toolbar')) ??
      items.find((node) => node.classList.contains('library-main'))
    if (below) {
      focusTvEl(below)
      return
    }
  }
  if (dy < 0 && current.classList.contains('library-main')) {
    const toolbar = items.find((node) => node.closest('.library-toolbar'))
    if (toolbar) {
      focusTvEl(toolbar)
      return
    }
  }
  if (dy < 0 && (current.closest('.library-toolbar') || current.classList.contains('library-main'))) {
    const crumbs = items.filter((node) => node.closest('.library-path'))
    if (crumbs.length) {
      focusTvEl(crumbs[crumbs.length - 1])
      return
    }
  }

  // Modal × is top-right; spatial Up from the left column often misses it.
  if (dy < 0 && overlayClose && current !== overlayClose) {
    const curTop = current.getBoundingClientRect().top
    const hasAbove = items.some((item) => {
      if (item === current || item === overlayClose) return false
      return item.getBoundingClientRect().bottom <= curTop + 8
    })
    if (!hasAbove) {
      focusTvEl(overlayClose)
      return
    }
  }
  if (dy > 0 && overlayClose && current === overlayClose) {
    const head = overlayClose.closest('.modal-head')
    const below = items.find((item) => item !== overlayClose && !(head && head.contains(item)))
    if (below) {
      focusTvEl(below)
      return
    }
  }

  const cur = current.getBoundingClientRect()
  const cx = cur.left + cur.width / 2
  const cy = cur.top + cur.height / 2
  let best: HTMLElement | null = null
  let bestScore = Infinity

  for (const item of items) {
    if (item === current) continue
    const box = item.getBoundingClientRect()
    const ix = box.left + box.width / 2
    const iy = box.top + box.height / 2
    const ox = ix - cx
    const oy = iy - cy
    if (dx !== 0 && Math.sign(ox) !== dx) continue
    if (dy !== 0 && Math.sign(oy) !== dy) continue
    if (dx !== 0 && Math.abs(ox) < 4) continue
    if (dy !== 0 && Math.abs(oy) < 4) continue
    const primary = dx !== 0 ? Math.abs(ox) : Math.abs(oy)
    const secondary = dx !== 0 ? Math.abs(oy) : Math.abs(ox)
    // Prefer the dialog close control when moving up toward the header.
    const closeBonus =
      dy < 0 && overlayClose && item === overlayClose ? -80_000 : 0
    const score = primary * 1000 + secondary + closeBonus
    if (score < bestScore) {
      bestScore = score
      best = item
    }
  }

  if (best) focusTvEl(best)
  else if (dx !== 0) {
    const index = items.indexOf(current)
    focusTvEl(items[(index + dx + items.length) % items.length])
  } else if (dy !== 0) {
    // Spatial miss (common with transformed modal cards on Tizen): step in DOM order.
    const index = items.indexOf(current)
    const fallback = items[index + dy]
    if (fallback) focusTvEl(fallback)
    else if (dy < 0 && overlayClose && current !== overlayClose) focusTvEl(overlayClose)
  }
}

function activateTvFocus() {
  const el = document.activeElement
  if (!(el instanceof HTMLElement)) return
  if (el.tagName === 'SUMMARY') {
    const details = el.parentElement
    if (details instanceof HTMLDetailsElement) details.open = !details.open
    return
  }
  // Never synthesize click() on range inputs — Tizen OK would stick on the scrubber.
  if (el instanceof HTMLInputElement && el.type === 'range') return
  if (el.tagName === 'BUTTON' || el.tagName === 'A' || el.tagName === 'INPUT' || el.tagName === 'SELECT') {
    el.click()
  }
}

function exitTizenApp() {
  try {
    const tizen = (window as Window & {
      tizen?: { application?: { getCurrentApplication?: () => { exit: () => void } } }
    }).tizen
    tizen?.application?.getCurrentApplication?.().exit()
  } catch {
    /* ignore */
  }
}

function ensureTvFocus() {
  if (!isSmartTvUi()) return
  const active = document.activeElement
  if (active instanceof HTMLElement && tvFocusables().includes(active)) return
  // Prefer buttons over URL fields when establishing focus for the first time.
  focusTvEl(preferredTvFocusable() ?? document.body)
}

// Capture: native <select> would otherwise eat Left/Right before focus can reach the ×.
window.addEventListener(
  'keydown',
  (event) => {
    if (!isSmartTvUi() || recording) return
    const target = event.target
    if (!(target instanceof HTMLSelectElement)) return
    if (!tvFocusables().includes(target)) return
    const key = event.key
    const code = event.keyCode
    if (key === 'ArrowLeft' || code === 37) {
      event.preventDefault()
      event.stopPropagation()
      moveTvFocus(-1, 0)
      return
    }
    if (key === 'ArrowRight' || code === 39) {
      event.preventDefault()
      event.stopPropagation()
      moveTvFocus(1, 0)
    }
  },
  true,
)

window.addEventListener('keydown', (event) => {
  poke()
  if (recording) return

  // Leave text fields before other TV handling (D-pad / Back).
  if (escapeTvTextEntry(event)) return

  // Escape is also handled above for overlays; keep a single path for TV Back.
  if (isBackKey(event)) {
    if (dismissOverlays(event)) return
    if (gate.hidden && notes) {
      event.preventDefault()
      showLibrary()
      queueMicrotask(ensureTvFocus)
      return
    }
    // Home or "New" gate: on Smart TV ask before leaving the widget.
    // Return to the song with the gate × button, not with Back.
    if (!gate.hidden) {
      event.preventDefault()
      if (isSmartTvUi()) showExitConfirm()
      else exitTizenApp()
    }
    return
  }

  if (isTextEntryTarget(event.target)) return

  const key = event.key
  const code = event.keyCode
  const playing = gate.hidden && Boolean(notes)

  // D-pad: navigate UI whenever an overlay/menu is open; while playing, Up/Down move the top bar.
  if (key === 'ArrowUp' || code === 38) {
    event.preventDefault()
    moveTvFocus(0, -1)
    return
  }
  if (key === 'ArrowDown' || code === 40) {
    event.preventDefault()
    moveTvFocus(0, 1)
    return
  }

  if (!playing) {
    if (key === 'ArrowLeft' || code === 37) {
      event.preventDefault()
      moveTvFocus(-1, 0)
      return
    }
    if (key === 'ArrowRight' || code === 39) {
      event.preventDefault()
      moveTvFocus(1, 0)
      return
    }
    if (key === 'Enter' || code === 13) {
      event.preventDefault()
      activateTvFocus()
      return
    }
    return
  }

  if (key === 'Enter' || code === 13) {
    const active = document.activeElement
    // Range/scrub: OK must toggle playback — clicking a slider does nothing useful on TV.
    if (active instanceof HTMLInputElement && active.type === 'range') {
      event.preventDefault()
      void ensurePlayer().toggle()
      return
    }
    if (active instanceof HTMLElement && tvFocusables().includes(active) && active !== document.body) {
      event.preventDefault()
      activateTvFocus()
      return
    }
    event.preventDefault()
    void ensurePlayer().toggle()
    return
  }

  // While a top-bar control (not the scrubber) has focus, D-pad Left/Right
  // moves between buttons. Seeking stays on MediaRewind/FF or when focus is
  // on the scrubber / nowhere.
  {
    const active = document.activeElement
    const onScrub = active instanceof HTMLInputElement && active.type === 'range'
    const onBarControl =
      !onScrub &&
      active instanceof HTMLElement &&
      active !== document.body &&
      tvFocusables().includes(active)
    if (onBarControl) {
      if (key === 'ArrowLeft' || code === 37) {
        event.preventDefault()
        moveTvFocus(-1, 0)
        return
      }
      if (key === 'ArrowRight' || code === 39) {
        event.preventDefault()
        moveTvFocus(1, 0)
        return
      }
    }
  }

  if (isPlayPauseKey(event)) {
    event.preventDefault()
    void ensurePlayer().toggle()
    return
  }

  const seekDelta = seekDeltaFromKey(event)
  if (seekDelta != null) {
    if (!canSeekTransport()) return
    event.preventDefault()
    event.stopPropagation()
    seekTransport(seekDelta)
    return
  }
  if (!canSeekTransport()) return
  if (event.key === 'Home') {
    event.preventDefault()
    if (player) void player.seek(0)
    return
  }
  if (event.key === 'End') {
    event.preventDefault()
    if (player && player.duration) void player.seek(Math.max(0, player.duration - 0.05))
  }
})

window.addEventListener('resize', fit)

/**
 * Register only optional media keys. Arrows, Enter and Back are mandatory on Tizen
 * and must NOT be passed to registerKeyBatch — that invalidates the whole batch.
 */
function registerRemote() {
  if (isSmartTvUi()) {
    document.documentElement.classList.add('is-tv')
    drop.hidden = true
  }

  const tv = (window as Window & {
    tizen?: {
      tvinputdevice?: {
        registerKey?: (key: string) => void
        registerKeyBatch?: (
          keys: string[],
          successCallback?: () => void,
          errorCallback?: (error: unknown) => void,
        ) => void
      }
    }
  }).tizen

  const keys = [
    'MediaPlay',
    'MediaPause',
    'MediaPlayPause',
    'MediaStop',
    'MediaRewind',
    'MediaFastForward',
    'MediaTrackPrevious',
    'MediaTrackNext',
  ]

  const registerOne = (key: string) => {
    try {
      tv?.tvinputdevice?.registerKey?.(key)
    } catch {
      /* unsupported on this TV */
    }
  }

  try {
    if (tv?.tvinputdevice?.registerKeyBatch) {
      tv.tvinputdevice.registerKeyBatch(
        keys,
        () => undefined,
        () => {
          for (const key of keys) registerOne(key)
        },
      )
    } else {
      for (const key of keys) registerOne(key)
    }
  } catch {
    for (const key of keys) registerOne(key)
  }

  if (isSmartTvUi()) {
    document.body.setAttribute('tabindex', '-1')
    queueMicrotask(() => {
      try {
        document.body.focus()
      } catch {
        /* ignore */
      }
      ensureTvFocus()
    })
  }
}

function setLinkInputsVisible(visible: boolean) {
  linkServerReachable = visible
  ytBox.hidden = !visible
  linkKind.hidden = !visible
  hint.hidden = !visible
  ytInput.disabled = !visible
  ytGoBtn.disabled = !visible
  if (!visible) {
    clearVideoSearch()
    linkKind.textContent = ''
  }
}

let linkServerRefreshSeq = 0

async function refreshLinkServer() {
  const seq = ++linkServerRefreshSeq
  const base = serverBase()
  const status = await linkServerStatus()
  if (seq !== linkServerRefreshSeq) return
  setLinkInputsVisible(status.reachable)
  if (!status.reachable) {
    hint.textContent = base ? t('serverUnreachable') : t('linksNeedServer')
    return
  }
  if (status.ytdlp) {
    hint.hidden = true
    hint.textContent = ''
    return
  }
  hint.hidden = false
  hint.textContent = t('linksYtdlpMissing', { base: base || 'localhost' })
}

function clearVideoSearch() {
  if (searchTimer) {
    window.clearTimeout(searchTimer)
    searchTimer = 0
  }
  searchAbort?.abort()
  searchAbort = null
  ytResults.replaceChildren()
  ytResults.hidden = true
}

function renderVideoResults(results: SearchVideo[]) {
  ytResults.replaceChildren()
  for (const video of results) {
    const item = document.createElement('li')
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'yt-result'
    button.dataset.url = video.url
    button.setAttribute('role', 'option')

    const img = document.createElement('img')
    img.className = 'yt-thumb'
    img.src = video.thumbnail
    img.alt = ''
    img.loading = 'lazy'
    img.referrerPolicy = 'no-referrer'

    const body = document.createElement('span')
    body.className = 'yt-result-body'
    const title = document.createElement('span')
    title.className = 'yt-result-title'
    title.textContent = video.title
    const meta = document.createElement('span')
    meta.className = 'yt-result-meta'
    const parts = [video.channel, formatDuration(video.duration)].filter(Boolean)
    meta.textContent = parts.join(' · ')
    body.append(title, meta)

    button.append(img, body)
    item.append(button)
    ytResults.append(item)
  }
  ytResults.hidden = results.length === 0
}

function showDetectedLink() {
  if (!linkServerReachable) {
    clearVideoSearch()
    return
  }
  const value = ytInput.value.trim()
  const name = linkSourceName(value)
  const label = document.getElementById('link-kind')
  if (label) label.textContent = name ? t('recognized', { name }) : ''

  if (!value || detectLink(value)) {
    clearVideoSearch()
    return
  }

  if (searchTimer) window.clearTimeout(searchTimer)
  searchTimer = window.setTimeout(() => {
    void runVideoSearch(value)
  }, 420)
}

async function runVideoSearch(query: string) {
  if (!linkServerReachable) {
    clearVideoSearch()
    return
  }
  const q = query.trim()
  if (q.length < 2 || detectLink(q)) {
    clearVideoSearch()
    return
  }
  const seq = ++searchSeq
  searchAbort?.abort()
  searchAbort = new AbortController()
  const label = document.getElementById('link-kind')
  if (label) label.textContent = t('searching')
  try {
    const results = await searchVideos(q, searchAbort.signal)
    if (seq !== searchSeq || ytInput.value.trim() !== q) return
    if (label) label.textContent = results.length ? '' : t('searchNoResults')
    renderVideoResults(results)
    if (isSmartTvUi() && results.length) queueMicrotask(ensureTvFocus)
  } catch (error) {
    if ((error as { name?: string }).name === 'AbortError') return
    if (seq !== searchSeq) return
    clearVideoSearch()
    if (label) label.textContent = error instanceof Error ? error.message : t('searchFailed')
  }
}

ytInput.addEventListener('input', showDetectedLink)

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !gate.hidden) void refreshLinkServer()
})

ytResults.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement | null)?.closest('button.yt-result') as HTMLButtonElement | null
  if (!button || !ytResults.contains(button)) return
  const url = button.dataset.url || ''
  if (!url) return
  ytInput.value = url
  clearVideoSearch()
  showDetectedLink()
  void loadLink(url)
})

fit()
syncSeekControls()
syncUi()
registerRemote()
void refreshLinkServer()
// Label via data-i18n at init; count ASAP — do not wait on IDB warm-up (slow on Tizen).
void refreshLibraryButton()
void ensureLibraryReady()
void initDesktopPersistence().then(() => refreshLibraryButton()).catch(() => undefined)

/** Pull a playable URL out of Android share text (YouTube/Spotify often add a caption). */
function extractSharedUrl(text: string): string | null {
  const trimmed = text.trim()
  if (!trimmed) return null
  if (detectLink(trimmed)) return trimmed
  const spotify = trimmed.match(/spotify:(?:track|album|playlist|episode):[A-Za-z0-9]{22}/)
  if (spotify?.[0] && detectLink(spotify[0])) return spotify[0]
  const urls = trimmed.match(/https?:\/\/[^\s<>"')\]]+/gi)
  if (!urls) return null
  for (const raw of urls) {
    const cleaned = raw.replace(/[.,;:!?)]+$/, '')
    if (detectLink(cleaned)) return cleaned
  }
  return null
}

let lastShareText = ''
let lastShareAt = 0

function handleSharedText(text: string) {
  const now = Date.now()
  if (text === lastShareText && now - lastShareAt < 2500) return
  lastShareText = text
  lastShareAt = now
  const url = extractSharedUrl(text)
  if (!url) {
    ytInput.value = text.trim().slice(0, 500)
    if (gate.hidden) showLibrary()
    toast(t('pasteLink'))
    return
  }
  ytInput.value = url
  void loadLink(url)
}

function consumeAndroidShare() {
  const pending = (window as Window & { __pianosmithShare?: { text?: string } }).__pianosmithShare
  if (!pending?.text) return false
  delete (window as Window & { __pianosmithShare?: { text?: string } }).__pianosmithShare
  handleSharedText(pending.text)
  return true
}

/** PWA Web Share Target: Chrome opens ./?title=&text=&url= with the shared payload. */
function consumeWebShareTarget() {
  const params = new URLSearchParams(window.location.search)
  const parts = [params.get('url'), params.get('text'), params.get('title')].filter(
    (value): value is string => Boolean(value && value.trim()),
  )
  if (!parts.length) return false
  const clean = new URL(window.location.href)
  clean.search = ''
  clean.hash = ''
  history.replaceState(null, '', `${clean.pathname}${clean.search}${clean.hash}` || './')
  handleSharedText(parts.join('\n'))
  return true
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || isSmartTvUi()) return
  // Never register in Vite/dev — a controlling SW makes "npm run dev" look like stale code.
  if (import.meta.env.DEV) {
    void navigator.serviceWorker.getRegistrations().then((regs) => {
      for (const reg of regs) void reg.unregister()
    })
    return
  }
  void navigator.serviceWorker.register('./sw.js').catch((error) => {
    console.warn('Service worker registration failed', error)
  })
}

window.addEventListener('pianosmithShare', ((event: Event) => {
  const detail = (event as CustomEvent<{ text?: string }>).detail
  if (detail?.text) handleSharedText(detail.text)
}) as EventListener)

consumeWebShareTarget()
consumeAndroidShare()
window.setTimeout(() => consumeAndroidShare(), 400)
window.setTimeout(() => consumeAndroidShare(), 1200)
registerServiceWorker()

let last = performance.now()
function loop(now: number) {
  const dt = (now - last) / 1000
  last = now
  const playing = Boolean(player?.playing)
  const needsAnim = playing || recording || scrubbing || viz.hasMotion()
  const hidden = document.visibilityState === 'hidden'

  // Idle / paused: paint only when dirty. Playing / FX: every frame.
  if (!hidden && (needsAnim || vizDirty)) {
    try {
      viz.render(player?.currentTime ?? 0, needsAnim ? dt : 0.016)
      vizDirty = false
    } catch (error) {
      console.error(error)
    }
  }

  tickTvKeepAwake(now)

  // Clock / scrub: ~10 Hz while playing (was every frame — major jank source).
  if (player && notes && !scrubbing && playing && now - lastHudAt >= HUD_MS) {
    lastHudAt = now
    const duration = player.duration
    clock.textContent = `${fmt(player.currentTime)} / ${fmt(duration)}`
    if (duration > 0) scrub.value = String(Math.round((player.currentTime / duration) * 1000))
  }
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)
syncTvScreenSaver()

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return
  if (shouldKeepScreenAwake()) setTvScreenAwake(true)
  else setTvScreenAwake(false)
  if (!isSmartTvUi()) return
  // Tizen often suspends SSE; resume listen + refresh the song list when coming back.
  if (!libraryBridge.listening) resumeLibraryBridgeListen()
  else void libraryBridge.pollReady()
  void refreshLibraryButton()
  if (!libraryModal.hidden) void renderLibraryBrowser()
})

// Android may drop the wake lock without hiding the tab; any tap while bridged re-arms it.
document.addEventListener(
  'pointerdown',
  () => {
    if (isSmartTvUi() || !shouldKeepScreenAwake()) return
    setTvKeepAwakeMedia(true)
    void setBrowserScreenWakeLock(true)
  },
  { passive: true },
)

if (import.meta.env.DEV) {
  Object.assign(window, {
    pianoSmith: {
      viz,
      get player() {
        return player
      },
      prepareNotes,
      buildPreparedLevels,
      buildPreparedLevelsAsync,
      simplifyByDifficulty,
      transcribeAudio,
      notesDuration,
      debugState: () => ({
        notes: notes?.length ?? 0,
        vizNotes: viz.noteCount(),
        prepared: preparedLevels?.map((level) => level.notes.length) ?? null,
        duration: player?.duration ?? 0,
        playing: Boolean(player?.playing),
        sound: player?.soundSource ?? null,
      }),
    },
  })
}
