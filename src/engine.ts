import type { NoteEvent } from './types'
import { drawHand, type HandState } from './hands'
import {
  clearLiveSheetCache,
  drawScrollingSheet,
  type SheetAnalysis,
  type SheetTheme,
} from './sheet-scroll'
export type { SheetTheme }
import {
  bestFingerAssignment,
  canFingerNotes,
  clampMidi,
  HAND_OPEN,
  isBlack,
  midiAtWhiteIndex,
  noteLabel,
  rgba,
  whiteIndex,
} from './theory'

export type ViewMode = 'falling' | 'sheet'

interface Spark {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  max: number
  size: number
  color: [number, number, number]
}

interface Layout {
  whiteW: number
  centerX: (midi: number) => number
}

const LOOKAHEAD = 3.15
/** Hands may cross briefly; after this, notes are re-split left/low · right/high. */
const MAX_HAND_CROSS_SEC = 0.28
/**
 * Visible keyboard may extend from C0 (12) … C8 (108).
 * Default left edge stays A0 (21); + on the bass side can grow left down to C0 (Do).
 */
export const KEYBOARD_MIN_MIDI = 12
export const KEYBOARD_DEFAULT_LO = 21
export const KEYBOARD_MAX_MIDI = 108
export const KEYBOARD_MIN_KEYS = 25
export const KEYBOARD_MAX_KEYS = KEYBOARD_MAX_MIDI - KEYBOARD_MIN_MIDI + 1
export const KEYBOARD_DEFAULT_KEYS = 85

/** Black key width / height as a fraction of a white key (real piano ≈ ⅔). */
const BLACK_KEY_RATIO = 2 / 3
const BLACK_KEY_HALF = BLACK_KEY_RATIO / 2

function cameraBounds(loMidi: number, hiMidi: number): { lo: number; hi: number } {
  let lo: number
  if (isBlack(loMidi)) {
    // Start at the black's left edge; do not leave an empty white slot before it.
    const left = whiteIndex(loMidi - 1)
    const right = whiteIndex(loMidi + 1)
    lo = (left + right) / 2 + 0.5 - BLACK_KEY_HALF
  } else {
    lo = whiteIndex(loMidi)
  }
  let hi: number
  if (isBlack(hiMidi)) {
    // End at the black's right edge; do not open an empty white slot after it.
    const left = whiteIndex(hiMidi - 1)
    const right = whiteIndex(hiMidi + 1)
    hi = (left + right) / 2 + 0.5 + BLACK_KEY_HALF
  } else {
    hi = whiteIndex(hiMidi) + 1
  }
  return { lo, hi: Math.max(lo + 2, hi) }
}

/** White-key offsets for a relaxed open hand (9 notes inclusive). */
const OPEN_FINGER_OFFSETS = [-4, -2, 0, 2, 4] as const

function makeHand(side: 'left' | 'right'): HandState {
  return {
    side,
    home: side === 'left' ? 50 : 72,
    palmX: 0,
    lift: 0,
    ready: false,
    fingers: Array.from({ length: 5 }, () => ({ x: 0, y: 0, pressed: 0, midi: 60 })),
  }
}

function whiteSpan(midis: number[]): number {
  if (midis.length <= 1) return 0
  const whites = midis.map((midi) => whiteIndex(midi))
  return Math.max(...whites) - Math.min(...whites)
}

/** Keep the densest fingerable set of notes inside a 9-note white-key window. */
function fitToHandSpan(side: 'left' | 'right', midis: number[]): number[] {
  const unique = [...new Set(midis)].sort((a, b) => a - b)
  if (unique.length <= 1) return unique
  if (canFingerNotes(side, unique)) return unique

  const whites = unique.map((midi) => whiteIndex(midi))
  const center = whites.reduce((sum, value) => sum + value, 0) / whites.length
  let best: number[] = unique.slice(0, 1)
  let bestScore = -Infinity
  for (let i = 0; i < unique.length; i++) {
    for (let j = i; j < unique.length; j++) {
      if (whites[j] - whites[i] > HAND_OPEN) break
      const slice = unique.slice(i, j + 1)
      if (!canFingerNotes(side, slice)) continue
      const mid = (whites[i] + whites[j]) / 2
      const score = (j - i + 1) * 1000 - Math.abs(mid - center)
      if (score > bestScore) {
        bestScore = score
        best = slice
      }
    }
  }
  // Fallback: densest span even if intervals fail (assignment will thin further).
  if (bestScore < 0) {
    for (let i = 0; i < unique.length; i++) {
      for (let j = i; j < unique.length; j++) {
        if (whites[j] - whites[i] > HAND_OPEN) break
        const mid = (whites[i] + whites[j]) / 2
        const score = (j - i + 1) * 1000 - Math.abs(mid - center)
        if (score > bestScore) {
          bestScore = score
          best = unique.slice(i, j + 1)
        }
      }
    }
  }
  return best
}

function openHandMidis(side: 'left' | 'right', centerMidi: number): number[] {
  const center = whiteIndex(centerMidi)
  const offsets = side === 'right' ? OPEN_FINGER_OFFSETS : [...OPEN_FINGER_OFFSETS].reverse()
  return offsets.map((offset) => midiAtWhiteIndex(center + offset))
}

/** Force fingertip midis into a 9-note window. Locked keys stay put when they already fit. */
function enforceHandOpen(midis: number[], locked: Set<number> = new Set()): number[] {
  const result = midis.map((midi) => clampMidi(midi))
  if (whiteSpan(result) <= HAND_OPEN) return result

  if (locked.size > 0) {
    const lockedMidis = [...locked].map((finger) => result[finger])
    if (whiteSpan(lockedMidis) <= HAND_OPEN) {
      const loW = Math.min(...lockedMidis.map(whiteIndex))
      const hiW = Math.max(...lockedMidis.map(whiteIndex))
      const room = HAND_OPEN - (hiW - loW)
      const pad = Math.floor(room / 2)
      const winLo = loW - pad
      const winHi = hiW + (room - pad)
      for (let finger = 0; finger < 5; finger++) {
        if (locked.has(finger)) continue
        const w = whiteIndex(result[finger])
        if (w < winLo) result[finger] = midiAtWhiteIndex(winLo)
        else if (w > winHi) result[finger] = midiAtWhiteIndex(winHi)
      }
      return result
    }
  }

  const whites = result.map((midi) => whiteIndex(midi))
  const minW = Math.min(...whites)
  const maxW = Math.max(...whites)
  const center = (minW + maxW) / 2
  const scale = HAND_OPEN / Math.max(1, maxW - minW)
  return whites.map((value, finger) => {
    if (locked.has(finger)) return result[finger]
    return midiAtWhiteIndex(center + (value - center) * scale)
  })
}

/**
 * Order fingertips with at least 1 white key between neighbors, then clamp to 9 notes.
 * Never allows the hand to open wider than HAND_OPEN — fingers do not stretch.
 * Locked fingertips keep their exact MIDI (including sharps); only idle fingers
 * are snapped back onto white keys.
 */
function spaceFingers(side: 'left' | 'right', midis: number[], locked: Set<number>): number[] {
  const source = midis.map((midi) => clampMidi(midi))
  const whites = source.map((midi) => whiteIndex(midi))
  const minGap = 1

  if (side === 'right') {
    for (let i = 1; i < 5; i++) {
      if (whites[i] < whites[i - 1] + minGap && !locked.has(i)) whites[i] = whites[i - 1] + minGap
    }
    for (let i = 3; i >= 0; i--) {
      if (whites[i] > whites[i + 1] - minGap && !locked.has(i)) whites[i] = whites[i + 1] - minGap
    }
  } else {
    for (let i = 1; i < 5; i++) {
      if (whites[i] > whites[i - 1] - minGap && !locked.has(i)) whites[i] = whites[i - 1] - minGap
    }
    for (let i = 3; i >= 0; i--) {
      if (whites[i] < whites[i + 1] + minGap && !locked.has(i)) whites[i] = whites[i + 1] + minGap
    }
  }

  const remapped = whites.map((w, finger) => (locked.has(finger) ? source[finger] : midiAtWhiteIndex(w)))
  const result = enforceHandOpen(remapped, locked)
  // enforceHandOpen must never rewrite a pressed sharp into a neighbor white key.
  for (const finger of locked) result[finger] = source[finger]
  return result
}

/**
 * Place idle fingers inside the 9-note window around the pressed notes.
 * They never extend the hand past HAND_OPEN.
 */
function fillIdleFingers(result: number[], locked: Set<number>, side: 'left' | 'right', previous: number[]): void {
  const lockedFingers = [...locked].sort((a, b) => a - b)
  if (lockedFingers.length === 0) return

  const lockedMidis = lockedFingers.map((finger) => result[finger])
  const loW = Math.min(...lockedMidis.map(whiteIndex))
  const hiW = Math.max(...lockedMidis.map(whiteIndex))
  const room = Math.max(0, HAND_OPEN - (hiW - loW))
  const pad = Math.floor(room / 2)
  const spanLoW = loW - pad
  const spanHiW = hiW + (room - pad)

  for (let finger = 0; finger < 5; finger++) {
    if (locked.has(finger)) continue
    let left = -1
    let right = -1
    for (let i = finger - 1; i >= 0; i--) {
      if (locked.has(i)) {
        left = i
        break
      }
    }
    for (let i = finger + 1; i < 5; i++) {
      if (locked.has(i)) {
        right = i
        break
      }
    }
    const prevW = whiteIndex(previous[finger])
    if (prevW >= spanLoW && prevW <= spanHiW) {
      const leftMidi = left >= 0 ? result[left] : null
      const rightMidi = right >= 0 ? result[right] : null
      const between =
        (leftMidi == null ||
          (side === 'right' ? previous[finger] >= leftMidi - 0.01 : previous[finger] <= leftMidi + 0.01)) &&
        (rightMidi == null ||
          (side === 'right' ? previous[finger] <= rightMidi + 0.01 : previous[finger] >= rightMidi - 0.01))
      if (between) {
        result[finger] = previous[finger]
        continue
      }
    }
    if (left >= 0 && right >= 0) {
      const t = (finger - left) / (right - left)
      result[finger] = result[left] + (result[right] - result[left]) * t
    } else if (left >= 0) {
      const edge = side === 'right' ? midiAtWhiteIndex(spanHiW) : midiAtWhiteIndex(spanLoW)
      const steps = finger - left
      result[finger] = result[left] + ((edge - result[left]) * steps) / Math.max(1, 4 - left)
    } else if (right >= 0) {
      const edge = side === 'right' ? midiAtWhiteIndex(spanLoW) : midiAtWhiteIndex(spanHiW)
      const steps = right - finger
      result[finger] = result[right] + ((edge - result[right]) * steps) / Math.max(1, right)
    } else {
      result[finger] = midiAtWhiteIndex(Math.min(spanHiW, Math.max(spanLoW, prevW)))
    }
    result[finger] = clampMidi(result[finger])
  }
}

/** True when every note sits inside a 9-note window around the hand's current pose. */
function withinHandReach(prev: number[], notes: number[]): boolean {
  if (notes.length === 0) return true
  const prevWhites = prev.map((midi) => whiteIndex(midi))
  const center = (Math.min(...prevWhites) + Math.max(...prevWhites)) / 2
  const reachLo = center - HAND_OPEN / 2
  const reachHi = center + HAND_OPEN / 2
  const needLo = whiteIndex(Math.min(...notes))
  const needHi = whiteIndex(Math.max(...notes))
  return needLo >= reachLo - 0.01 && needHi <= reachHi + 0.01 && needHi - needLo <= HAND_OPEN
}

/** White-key travel from the previous hand center to the new notes — “long” leaps. */
function jumpDistance(prev: number[], notes: number[]): number {
  if (notes.length === 0) return 0
  const prevWhites = prev.map((midi) => whiteIndex(midi))
  const center = (Math.min(...prevWhites) + Math.max(...prevWhites)) / 2
  const needLo = whiteIndex(Math.min(...notes))
  const needHi = whiteIndex(Math.max(...notes))
  const needCenter = (needLo + needHi) / 2
  return Math.abs(needCenter - center)
}

/**
 * Assign active notes inside a hard 9-note hand with finger interval rules.
 * If notes are too far from the current pose, the whole hand jumps — fingers never stretch.
 */
function fingerMidis(
  side: 'left' | 'right',
  active: number[],
  home: number,
  previous: number[] | null,
  phraseEnd = false,
): number[] {
  const unique = [...new Set(active)].sort((a, b) => a - b)
  const covering =
    unique.length && canFingerNotes(side, unique) ? unique : fitToHandSpan(side, unique)
  const prev = previous?.map((midi) => clampMidi(midi)) ?? openHandMidis(side, home)

  if (covering.length === 0) return spaceFingers(side, prev, new Set())

  const needLo = whiteIndex(Math.min(...covering))
  const needHi = whiteIndex(Math.max(...covering))
  const winCenter = (needLo + needHi) / 2

  // Jump the whole hand whenever notes sit outside the current 9-note reach.
  const jump = !withinHandReach(prev, covering)
  const longJump = jump && jumpDistance(prev, covering) >= 5
  const base = jump ? openHandMidis(side, midiAtWhiteIndex(winCenter)) : prev
  const assignOpts = { longJump, phraseEnd }

  const assignment = bestFingerAssignment(side, covering, base, assignOpts)
  const locked = new Set<number>()
  const result = base.slice()
  if (assignment) {
    for (let finger = 0; finger < 5; finger++) {
      const midi = assignment[finger]
      if (midi == null) continue
      result[finger] = midi
      locked.add(finger)
    }
  } else if (covering.length > 0) {
    // Last resort: park the densest playable subset on the nearest block.
    const fallback = fitToHandSpan(side, covering.slice(0, 1))
    const alone = bestFingerAssignment(side, fallback, base, assignOpts)
    if (alone) {
      for (let finger = 0; finger < 5; finger++) {
        const midi = alone[finger]
        if (midi == null) continue
        result[finger] = midi
        locked.add(finger)
      }
    }
  }

  fillIdleFingers(result, locked, side, base)
  return spaceFingers(side, result, locked)
}

function traceRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

/**
 * Vertical depth of the tip bevel. Total black-key length is still
 * `whiteH * BLACK_KEY_RATIO` — body + this bevel = that full ⅔.
 */
function blackKeyTipBevel(totalH: number, w: number): number {
  // Tip bevel height — between the too-flat and too-tall extremes.
  return Math.min(totalH * 0.22, w * 0.45, 14)
}

/** Rectangular black-key outline; player-facing tip is a straight horizontal edge. */
function traceBlackKey(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  ctx.beginPath()
  ctx.rect(x, y, w, h)
}

/** Tip depth on the key (0 thumb … 4 pinky). Negative = deeper into the keyboard. */
const FINGER_TIP_DEPTH = [0.1, 0.02, -0.05, 0.01, 0.08] as const

export class Visualizer {
  private notes: NoteEvent[] | null = null
  private sheetAnalysis: SheetAnalysis | null = null
  private showNames = false
  private showHands = true
  private viewMode: ViewMode = 'falling'
  private sheetTheme: SheetTheme = 'light'
  private zoom = false
  private keyLo = KEYBOARD_DEFAULT_LO
  private keyHi = KEYBOARD_DEFAULT_LO + KEYBOARD_DEFAULT_KEYS - 1
  private w = 1280
  private h = 720
  private keyboardTop = 500
  private camLo = cameraBounds(KEYBOARD_DEFAULT_LO, KEYBOARD_DEFAULT_LO + KEYBOARD_DEFAULT_KEYS - 1).lo
  private camHi = cameraBounds(KEYBOARD_DEFAULT_LO, KEYBOARD_DEFAULT_LO + KEYBOARD_DEFAULT_KEYS - 1).hi
  private camReady = false
  private prev = -1
  private sparks: Spark[] = []
  private left = makeHand('left')
  private right = makeHand('right')
  /** Song time when the current left/right pitch cross began, or null if uncrossed. */
  private crossStartedAt: number | null = null
  /** Offscreen unpressed keyboard; invalidated when camera / size / range changes. */
  private keyCache: HTMLCanvasElement | null = null
  private keyCacheKey = ''
  /** Notes sorted by start — enables O(log n + window) scans instead of O(n) every frame. */
  private sortedByStart: NoteEvent[] = []
  /** First index in sortedByStart that may still need a spark hit. */
  private hitCursor = 0
  /** Longest note duration in the current chart (seconds), padded. */
  private maxNoteDur = 8

  constructor(private ctx: CanvasRenderingContext2D) {}

  /** True while sparks (or similar) still need frames after pause. */
  hasMotion(): boolean {
    return this.sparks.length > 0
  }

  setViewport(w: number, h: number) {
    this.w = w
    this.h = h
    this.applyKeyboardTop()
    this.invalidateKeyCache()
  }

  private applyKeyboardTop() {
    // Same keyboard band in both view modes — sheet wraps systems into the space above.
    this.keyboardTop = this.h * 0.8
    this.invalidateKeyCache()
  }

  private invalidateKeyCache() {
    this.keyCacheKey = ''
  }

  setShowNames(show: boolean) {
    this.showNames = show
  }

  setShowHands(show: boolean) {
    this.showHands = show
  }

  setViewMode(mode: ViewMode) {
    this.viewMode = mode === 'sheet' ? 'sheet' : 'falling'
    this.applyKeyboardTop()
  }

  getViewMode(): ViewMode {
    return this.viewMode
  }

  setSheetTheme(theme: SheetTheme) {
    this.sheetTheme = theme === 'dark' ? 'dark' : 'light'
  }

  getSheetTheme(): SheetTheme {
    return this.sheetTheme
  }

  /** Set visible MIDI range (inclusive). Trims/grows from either edge. */
  setKeyRange(loMidi: number, hiMidi: number) {
    let lo = Math.round(loMidi)
    let hi = Math.round(hiMidi)
    if (hi < lo) [lo, hi] = [hi, lo]
    lo = Math.max(KEYBOARD_MIN_MIDI, Math.min(KEYBOARD_MAX_MIDI, lo))
    hi = Math.max(KEYBOARD_MIN_MIDI, Math.min(KEYBOARD_MAX_MIDI, hi))
    if (hi - lo + 1 < KEYBOARD_MIN_KEYS) {
      // Prefer keeping the requested high end when the span is too small.
      lo = Math.max(KEYBOARD_MIN_MIDI, hi - KEYBOARD_MIN_KEYS + 1)
      hi = Math.min(KEYBOARD_MAX_MIDI, lo + KEYBOARD_MIN_KEYS - 1)
    }
    this.keyLo = lo
    this.keyHi = hi
    this.camReady = false
    if (!this.zoom) this.applyFixedCamera()
    this.invalidateKeyCache()
  }

  /** Default span: A0 plus DEFAULT_KEYS − 1 toward the treble. */
  setKeyCount(count: number) {
    const n = Math.max(KEYBOARD_MIN_KEYS, Math.min(KEYBOARD_MAX_KEYS, Math.round(count)))
    this.setKeyRange(KEYBOARD_DEFAULT_LO, KEYBOARD_DEFAULT_LO + n - 1)
  }

  /**
   * Grow (+) or shrink (−) one key on the left (bass) or right (treble) edge.
   * Returns false if the edge cannot move further.
   */
  adjustKeyEdge(side: 'left' | 'right', delta: number): boolean {
    const step = Math.sign(delta)
    if (!step) return false
    let lo = this.keyLo
    let hi = this.keyHi
    if (side === 'left') {
      lo -= step // + adds a lower key; − removes the lowest
    } else {
      hi += step // + adds a higher key; − removes the highest
    }
    if (lo < KEYBOARD_MIN_MIDI || hi > KEYBOARD_MAX_MIDI) return false
    if (hi - lo + 1 < KEYBOARD_MIN_KEYS || hi - lo + 1 > KEYBOARD_MAX_KEYS) return false
    if (lo === this.keyLo && hi === this.keyHi) return false
    this.setKeyRange(lo, hi)
    return true
  }

  keyCount(): number {
    return this.keyHi - this.keyLo + 1
  }

  keyRange(): { lo: number; hi: number } {
    return { lo: this.keyLo, hi: this.keyHi }
  }

  canAdjustKeyEdge(side: 'left' | 'right', delta: number): boolean {
    const step = Math.sign(delta)
    if (!step) return false
    let lo = this.keyLo
    let hi = this.keyHi
    if (side === 'left') lo -= step
    else hi += step
    if (lo < KEYBOARD_MIN_MIDI || hi > KEYBOARD_MAX_MIDI) return false
    if (hi - lo + 1 < KEYBOARD_MIN_KEYS || hi - lo + 1 > KEYBOARD_MAX_KEYS) return false
    return lo !== this.keyLo || hi !== this.keyHi
  }

  setZoom(enabled: boolean) {
    this.zoom = enabled
    this.camReady = false
    if (!enabled) this.applyFixedCamera()
    this.invalidateKeyCache()
  }

  private applyFixedCamera() {
    const bounds = cameraBounds(this.keyLo, this.keyHi)
    this.camLo = bounds.lo
    this.camHi = bounds.hi
  }

  setSheetAnalysis(analysis: SheetAnalysis | null) {
    this.sheetAnalysis = analysis
  }

  setNotes(notes: NoteEvent[] | null) {
    this.notes = notes
    this.prev = -1
    this.camReady = false
    this.sparks = []
    this.crossStartedAt = null
    this.left.ready = false
    this.right.ready = false
    this.left.lift = 0
    this.right.lift = 0
    clearLiveSheetCache()
    this.rebuildNoteIndex(notes)
    if (notes) {
      for (const note of notes) note.hit = false
    }
  }

  noteCount(): number {
    return this.notes?.length ?? 0
  }

  private rebuildNoteIndex(notes: NoteEvent[] | null) {
    if (!notes?.length) {
      this.sortedByStart = []
      this.hitCursor = 0
      this.maxNoteDur = 8
      return
    }
    this.sortedByStart = [...notes].sort((a, b) => a.start - b.start || a.end - b.end)
    let longest = 1
    for (const note of notes) longest = Math.max(longest, note.end - note.start)
    this.maxNoteDur = Math.min(120, Math.max(8, longest + 0.5))
    this.hitCursor = 0
  }

  /** Lowest index with start >= t. */
  private lowerBoundStart(t: number): number {
    const arr = this.sortedByStart
    let lo = 0
    let hi = arr.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (arr[mid].start < t) lo = mid + 1
      else hi = mid
    }
    return lo
  }

  /** Call fn for notes whose start is in [timeLo, timeHi]. */
  private forStartsInRange(timeLo: number, timeHi: number, fn: (note: NoteEvent) => void) {
    const arr = this.sortedByStart
    for (let i = this.lowerBoundStart(timeLo); i < arr.length; i++) {
      const note = arr[i]
      if (note.start > timeHi) break
      fn(note)
    }
  }

  render(time: number, dt: number) {
    const step = Math.max(0.001, Math.min(0.05, dt))
    if (this.prev < 0) this.prev = time
    if (time < this.prev - 0.04 && this.notes) {
      this.crossStartedAt = null
      const resumeFrom = time - 0.02
      this.forStartsInRange(resumeFrom, Number.POSITIVE_INFINITY, (note) => {
        note.hit = false
      })
      this.hitCursor = this.lowerBoundStart(resumeFrom)
    }

    this.frameCamera(time, step)
    const layout = this.layout()
    if (this.showHands) {
      this.resolveHandCrossing(time)
      this.separateHands()
      this.updateHand(this.left, time, step, layout)
      this.updateHand(this.right, time, step, layout)
    }
    this.syncSparks(time, step, layout)

    const ctx = this.ctx
    ctx.clearRect(0, 0, this.w, this.h)
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, this.w, this.h)

    const active = this.activeNotes(time)
    if (this.viewMode === 'sheet') {
      drawScrollingSheet(
        ctx,
        this.notes ?? [],
        time,
        this.w,
        this.keyboardTop,
        this.showNames,
        this.sheetTheme,
        this.sheetAnalysis,
      )
    } else {
      this.drawNotes(time, layout)
    }
    this.drawKeyboard(layout, active)
    this.drawFire(layout, active)
    this.drawSparks(step)
    if (this.showHands) {
      const handView = {
        whiteW: layout.whiteW,
        w: this.w,
        h: this.h,
        keyboardTop: this.keyboardTop,
      }
      drawHand(this.ctx, this.left, handView)
      drawHand(this.ctx, this.right, handView)
    }
    this.prev = time
  }

  private layout(): Layout {
    const span = Math.max(10, this.camHi - this.camLo)
    const whiteW = this.w / span
    const centerX = (midi: number) => {
      if (!isBlack(midi)) {
        const index = whiteIndex(midi)
        return (index - this.camLo) * whiteW + whiteW / 2
      }
      const left = whiteIndex(midi - 1)
      const right = whiteIndex(midi + 1)
      const leftX = (left - this.camLo) * whiteW + whiteW / 2
      const rightX = (right - this.camLo) * whiteW + whiteW / 2
      return (leftX + rightX) / 2
    }
    return { whiteW, centerX }
  }

  private frameCamera(time: number, dt: number) {
    if (!this.zoom) {
      if (!this.camReady) {
        this.applyFixedCamera()
        this.camReady = true
      }
      return
    }
    let minMidi = 127
    let maxMidi = 0
    let any = false
    this.forStartsInRange(time - this.maxNoteDur, time + LOOKAHEAD + 0.2, (note) => {
      if (note.end < time - 0.35 || note.start > time + LOOKAHEAD + 0.2) return
      any = true
      minMidi = Math.min(minMidi, note.midi)
      maxMidi = Math.max(maxMidi, note.midi)
    })
    let lo: number
    let hi: number
    if (!any) {
      lo = whiteIndex(43) - 1
      hi = whiteIndex(84) + 2
    } else {
      const low = isBlack(minMidi) ? minMidi - 1 : minMidi
      const high = isBlack(maxMidi) ? maxMidi + 1 : maxMidi
      lo = whiteIndex(low) - 2
      hi = whiteIndex(high) + 3
      if (hi - lo < 15) {
        const mid = (hi + lo) / 2
        lo = mid - 7.5
        hi = mid + 7.5
      }
    }
    const bounds = cameraBounds(this.keyLo, this.keyHi)
    lo = Math.max(bounds.lo - 0.5, lo)
    hi = Math.min(bounds.hi + 0.5, Math.max(lo + 12, hi))
    if (!this.camReady) {
      this.camLo = lo
      this.camHi = hi
      this.camReady = true
      return
    }
    const glide = 1 - Math.exp(-2.4 * dt)
    this.camLo += (lo - this.camLo) * glide
    this.camHi += (hi - this.camHi) * glide
  }

  private separateHands() {
    // Uncross home positions when they invert — keep a small natural gap.
    if (this.left.home < this.right.home - 1) return
    const mid = (this.left.home + this.right.home) / 2
    this.left.home = mid - 3
    this.right.home = mid + 3
  }

  /** True when left is playing higher pitches than right (arms crossed in pitch space). */
  private handsPitchCrossed(leftNotes: NoteEvent[], rightNotes: NoteEvent[]): boolean {
    if (leftNotes.length === 0 || rightNotes.length === 0) return false
    const leftHi = Math.max(...leftNotes.map((note) => note.midi))
    const rightLo = Math.min(...rightNotes.map((note) => note.midi))
    return leftHi > rightLo
  }

  /**
   * Hand + color are fixed in prepareNotes (cool=left, warm=right).
   * At runtime we only ease homes apart if pitch-space stays crossed — never
   * recolor or reassign notes mid-fall.
   */
  private resolveHandCrossing(time: number) {
    if (!this.sortedByStart.length) {
      this.crossStartedAt = null
      return
    }
    const leftNotes: NoteEvent[] = []
    const rightNotes: NoteEvent[] = []
    this.forStartsInRange(time - this.maxNoteDur, time + 0.05, (note) => {
      if (time < note.start - 0.05 || time >= note.end + 0.02) return
      if (note.hand === 'left') leftNotes.push(note)
      else if (note.hand === 'right') rightNotes.push(note)
    })
    const crossed =
      this.handsPitchCrossed(leftNotes, rightNotes) ||
      (leftNotes.length > 0 && rightNotes.length > 0 && this.left.home > this.right.home - 0.35)

    if (!crossed) {
      this.crossStartedAt = null
      return
    }
    if (this.crossStartedAt == null || time < this.crossStartedAt) this.crossStartedAt = time
    if (time - this.crossStartedAt < MAX_HAND_CROSS_SEC) return

    const mid = (this.left.home + this.right.home) / 2
    this.left.home = Math.min(this.left.home, mid - 4)
    this.right.home = Math.max(this.right.home, mid + 4)
    this.crossStartedAt = null
  }

  private updateHand(hand: HandState, time: number, dt: number, layout: Layout) {
    const active: number[] = []
    const sounding: number[] = []
    let activeEnd = time
    this.forStartsInRange(time - this.maxNoteDur, time + 0.11, (note) => {
      if (note.hand !== hand.side) return
      if (time >= note.start - 0.11 && time < note.end + 0.02) {
        active.push(note.midi)
        activeEnd = Math.max(activeEnd, note.end)
      }
      if (time >= note.start && time < note.end) sounding.push(note.midi)
    })
    // No soon-following notes for this hand → treat as phrase end (prefer pinky on long leaps).
    let hasFollowOn = false
    if (active.length > 0) {
      this.forStartsInRange(activeEnd - 0.02, activeEnd + 0.5, (note) => {
        if (hasFollowOn) return
        if (note.hand === hand.side && note.start > activeEnd - 0.02 && note.start <= activeEnd + 0.5) {
          hasFollowOn = true
        }
      })
    }
    const phraseEnd = active.length > 0 && !hasFollowOn
    // Home follows the notes this hand must play (prefer sounding), not a forced wide stance.
    const focus = sounding.length ? sounding : active
    if (focus.length) {
      const lo = Math.min(...focus)
      const hi = Math.max(...focus)
      const targetHome = (lo + hi) / 2
      const follow = hand.ready ? 1 - Math.exp(-5.5 * dt) : 1
      hand.home += (targetHome - hand.home) * follow
    }
    const previous = hand.ready ? hand.fingers.map((finger) => finger.midi) : null
    const targets = fingerMidis(hand.side, active, hand.home, previous, phraseEnd)
    // Whole-hand jump: snap tips so the hand relocates instead of stretching mid-glide.
    const coverCheck =
      active.length && canFingerNotes(hand.side, active) ? active : fitToHandSpan(hand.side, active)
    const jumped = Boolean(previous && coverCheck.length && !withinHandReach(previous, coverCheck))
    const glide = jumped || !hand.ready ? 1 : 1 - Math.exp(-9 * dt)
    const pressGlide = hand.ready ? 1 - Math.exp(-16 * dt) : 1
    const liftGlide = hand.ready ? 1 - Math.exp(-8 * dt) : 1
    const thumbShift = layout.whiteW * (hand.side === 'right' ? -0.18 : 0.18)
    // Climb for blacks; once up, hold and only drop when upcoming notes clearly prefer low.
    const liftTarget = this.handLiftTarget(hand, time, targets)
    hand.lift += (liftTarget - hand.lift) * (jumped ? 1 : liftGlide)
    const liftPx = hand.lift * this.blackKeyLift()
    for (let index = 0; index < 5; index++) {
      const midi = targets[index]
      const finger = hand.fingers[index]
      const onBlack = isBlack(midi)
      const pressed = sounding.some((playing) => Math.round(playing) === Math.round(midi)) ? 1 : 0
      finger.midi = midi
      const tipX = layout.centerX(midi) + (index === 0 ? thumbShift : 0)
      const tipY = this.fingerY(index, pressed, onBlack) - liftPx
      finger.x += (tipX - finger.x) * glide
      finger.y += (tipY - finger.y) * glide
      finger.pressed += (pressed - finger.pressed) * pressGlide
    }
    if (jumped) {
      hand.palmX = this.palmTargetX(hand, layout.whiteW)
    }
    // Keep tips ordered without opening the hand past 9 white keys.
    this.uncrossFingerPositions(hand, Math.max(6, layout.whiteW * 0.55), layout.whiteW)
    // Keep pressed sharps on the black key center after uncross (hand moves, finger doesn't stretch).
    for (let index = 0; index < 5; index++) {
      const finger = hand.fingers[index]
      if (finger.pressed < 0.35 || !isBlack(finger.midi)) continue
      const tipX = layout.centerX(finger.midi) + (index === 0 ? thumbShift : 0)
      finger.x += (tipX - finger.x) * Math.min(1, glide + 0.35)
    }
    const palmTarget = this.palmTargetX(hand, layout.whiteW)
    const palmGlide = jumped || !hand.ready ? 1 : 1 - Math.exp(-5.5 * dt)
    hand.palmX += (palmTarget - hand.palmX) * palmGlide
    hand.ready = true
  }

  /**
   * Palm follows the inner fingers, then slides toward the thumb when the thumb
   * gap exceeds a comfortable ~2 white keys — proportional to the excess.
   */
  private palmTargetX(hand: HandState, whiteW: number): number {
    const tips = hand.fingers
    const inner =
      tips[1].x * 0.25 + tips[2].x * 0.45 + tips[3].x * 0.3 + (hand.side === 'right' ? 6 : -6)
    const othersCenter = (tips[1].x + tips[2].x + tips[3].x + tips[4].x) / 4
    const sep = tips[0].x - othersCenter
    const comfort = whiteW * 2.15
    const excess = Math.max(0, Math.abs(sep) - comfort)
    return inner + Math.sign(sep || (hand.side === 'right' ? -1 : 1)) * excess * 0.62
  }

  /** Keep live tip X ordered; never open wider than 9 white keys. */
  private uncrossFingerPositions(hand: HandState, minGap: number, whiteW: number) {
    const tips = hand.fingers
    if (hand.side === 'right') {
      for (let i = 1; i < 5; i++) {
        if (tips[i].x < tips[i - 1].x + minGap) tips[i].x = tips[i - 1].x + minGap
      }
      for (let i = 3; i >= 0; i--) {
        if (tips[i].x > tips[i + 1].x - minGap) tips[i].x = tips[i + 1].x - minGap
      }
    } else {
      for (let i = 1; i < 5; i++) {
        if (tips[i].x > tips[i - 1].x - minGap) tips[i].x = tips[i - 1].x - minGap
      }
      for (let i = 3; i >= 0; i--) {
        if (tips[i].x < tips[i + 1].x + minGap) tips[i].x = tips[i + 1].x + minGap
      }
    }

    // Hard visual clamp: tip span must stay inside HAND_OPEN white keys.
    const xs = tips.map((finger) => finger.x)
    const minX = Math.min(...xs)
    const maxX = Math.max(...xs)
    const maxSpan = whiteW * HAND_OPEN
    if (maxX - minX <= maxSpan + 0.01) return
    const center = (minX + maxX) / 2
    const scale = maxSpan / Math.max(1, maxX - minX)
    for (const finger of tips) {
      finger.x = center + (finger.x - center) * scale
    }
  }

  /** How far the whole hand slides forward/up onto the black-key row. */
  private blackKeyLift(): number {
    return (this.h - this.keyboardTop) * 0.2
  }

  /**
   * Hand height for sharps vs whites.
   * Raise for blacks / dense black runs. Once raised, do not auto-drop — hold height and
   * only descend when the next stretch is clearly white-friendly (no black soon).
   */
  private handLiftTarget(hand: HandState, time: number, targets: number[]): number {
    if (targets.some((midi) => isBlack(midi))) return 1

    if (!this.sortedByStart.length) return 0

    const raised = hand.lift > 0.35
    let nextBlackStart = Infinity
    this.forStartsInRange(time - this.maxNoteDur, time + 2.2, (note) => {
      if (note.hand !== hand.side || !isBlack(note.midi) || note.end <= time) return
      if (note.start < time + 2.2) nextBlackStart = Math.min(nextBlackStart, note.start)
    })
    const secsToBlack = Number.isFinite(nextBlackStart) ? Math.max(0, nextBlackStart - time) : Infinity

    // Climb (or stay) when a black is imminent / already in a black-heavy neighborhood.
    const winLo = time - 0.25
    const winHi = time + 1.15
    let inWin = 0
    let blacksInWin = 0
    let blackSoon = false
    this.forStartsInRange(winLo - this.maxNoteDur, winHi, (note) => {
      if (note.hand !== hand.side) return
      if (note.end <= winLo || note.start >= winHi) return
      inWin += 1
      if (isBlack(note.midi)) {
        blacksInWin += 1
        if (note.start <= time + 0.7) blackSoon = true
      }
    })
    const density = blacksInWin / Math.max(1, inWin)
    const dense = blacksInWin >= 4 || (inWin >= 3 && density >= 0.4)
    const climbHorizon = raised ? 1.15 : dense ? 0.55 : 0.35
    if (secsToBlack <= climbHorizon || (dense && blackSoon)) {
      return dense ? 0.9 : 0.85
    }

    // Already high: hold while evaluating; drop only for a clear white stretch.
    if (raised) {
      if (secsToBlack <= 0.95) return 0.85
      // Idle / long white run ahead — comfortable low.
      return 0
    }

    return 0
  }

  private fingerY(index: number, pressed: number, onBlack = false): number {
    const whiteH = this.h - this.keyboardTop
    const depth = FINGER_TIP_DEPTH[index] ?? 0
    // Blacks near the rear; whites default lower (toward the player) when the hand is not lifted.
    const along = onBlack ? 0.5 : 0.72
    return (
      this.keyboardTop +
      whiteH * (along + depth) +
      pressed * Math.min(12, whiteH * 0.04)
    )
  }

  private activeNotes(time: number): Map<number, NoteEvent> {
    const active = new Map<number, NoteEvent>()
    this.forStartsInRange(time - this.maxNoteDur, time + 0.001, (note) => {
      if (time < note.start || time >= note.end) return
      const prev = active.get(note.midi)
      if (!prev || note.velocity > prev.velocity) active.set(note.midi, note)
    })
    return active
  }

  private drawNotes(time: number, layout: Layout) {
    if (!this.sortedByStart.length) return
    const ctx = this.ctx
    const speed = (this.keyboardTop * 0.9) / LOOKAHEAD
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, this.w, this.keyboardTop)
    ctx.clip()
    // Long notes may have started far earlier; upcoming notes up to LOOKAHEAD.
    const startLo = time - this.maxNoteDur
    const startHi = time + LOOKAHEAD + 0.5
    this.forStartsInRange(startLo, startHi, (note) => {
      let yBottom = this.keyboardTop - (note.start - time) * speed
      let yTop = this.keyboardTop - (note.end - time) * speed
      if (yBottom < -30 || yTop > this.keyboardTop) return
      let height = yBottom - yTop
      if (height < 8) {
        yTop = yBottom - 8
        height = 8
      }
      const black = isBlack(note.midi)
      const width = Math.max(4, layout.whiteW * (black ? BLACK_KEY_RATIO * 0.58 : 0.58))
      const x = layout.centerX(note.midi) - width / 2
      if (x > this.w + 20 || x + width < -20) return
      const radius = Math.min(width / 2, 10)
      // Solid fills — per-note gradients every frame crushed FPS on dense songs.
      ctx.fillStyle = rgba(note.color, 0.2)
      traceRoundRect(ctx, x - 2, yTop, width + 4, height, radius + 1)
      ctx.fill()
      ctx.fillStyle = rgba(note.color, 0.92)
      traceRoundRect(ctx, x, yTop, width, height, radius)
      ctx.fill()
      if (height > 16) {
        ctx.fillStyle = 'rgba(255,255,255,0.28)'
        traceRoundRect(ctx, x, yBottom - 10, width, 10, Math.min(radius, 4))
        ctx.fill()
      }
      if (yBottom > this.keyboardTop - 70) {
        const glow = ctx.createRadialGradient(x + width / 2, this.keyboardTop, 0, x + width / 2, this.keyboardTop, width * 1.4)
        glow.addColorStop(0, rgba(note.color, 0.45))
        glow.addColorStop(1, rgba(note.color, 0))
        ctx.fillStyle = glow
        ctx.fillRect(x - width, this.keyboardTop - width * 1.5, width * 3, width * 1.6)
      }
      if (this.showNames && width >= 13 && height >= 16) {
        ctx.fillStyle = 'rgba(255,255,255,0.92)'
        ctx.font = `700 ${Math.max(10, Math.min(16, width * 0.46))}px system-ui, sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'bottom'
        ctx.fillText(noteLabel(note.midi, width >= 22), x + width / 2, Math.min(yBottom, this.keyboardTop) - 4)
      }
    })
    ctx.restore()
  }

  private drawKeyboard(layout: Layout, active: Map<number, NoteEvent>) {
    const ctx = this.ctx
    const top = this.keyboardTop
    const whiteH = this.h - top
    const blackTotalH = whiteH * BLACK_KEY_RATIO
    const padTop = 4
    const bandH = whiteH + padTop + 4

    // Fixed camera: blit a cached unpressed keyboard, then paint only active keys.
    // Zoom mode moves cam every frame — skip cache there.
    if (!this.zoom) {
      this.ensureKeyCache(layout, bandH, padTop)
      if (this.keyCache) ctx.drawImage(this.keyCache, 0, top - padTop)
    } else {
      ctx.fillStyle = '#140705'
      ctx.fillRect(0, top - padTop, this.w, bandH)
      this.paintKeyboardKeys(ctx, layout, top, whiteH, blackTotalH, null, false)
    }

    if (active.size === 0) return
    this.paintKeyboardKeys(ctx, layout, top, whiteH, blackTotalH, active, true)
  }

  private ensureKeyCache(layout: Layout, bandH: number, padTop: number) {
    const key = `${Math.round(this.w)}x${Math.round(this.h)}:${this.keyLo}-${this.keyHi}:${this.camLo.toFixed(2)}:${this.camHi.toFixed(2)}`
    if (this.keyCache && this.keyCacheKey === key) return
    const canvas = this.keyCache ?? document.createElement('canvas')
    const w = Math.max(1, Math.ceil(this.w))
    const h = Math.max(1, Math.ceil(bandH))
    if (canvas.width !== w) canvas.width = w
    if (canvas.height !== h) canvas.height = h
    const cctx = canvas.getContext('2d')
    if (!cctx) return
    cctx.setTransform(1, 0, 0, 1, 0, 0)
    cctx.clearRect(0, 0, w, h)
    cctx.fillStyle = '#140705'
    cctx.fillRect(0, 0, w, h)
    // Draw into cache with keyboard top at padTop so blit aligns to (0, top - padTop).
    const top = padTop
    const whiteH = this.h - this.keyboardTop
    const blackTotalH = whiteH * BLACK_KEY_RATIO
    this.paintKeyboardKeys(cctx, layout, top, whiteH, blackTotalH, null, false)
    this.keyCache = canvas
    this.keyCacheKey = key
  }

  /** Idle black keys that sit on an active white must be redrawn after the white overlay. */
  private blackOverlapsActiveWhite(midi: number, active: Map<number, NoteEvent>): boolean {
    const left = midi - 1
    const right = midi + 1
    return (
      (left >= this.keyLo && active.has(left) && !isBlack(left)) ||
      (right <= this.keyHi && active.has(right) && !isBlack(right))
    )
  }

  /**
   * Paint white then black keys.
   * - active=null, pressedOnly=false → all unpressed (for cache / zoom base)
   * - active set, pressedOnly=true → active keys, plus idle blacks covered by active whites
   */
  private paintKeyboardKeys(
    ctx: CanvasRenderingContext2D,
    layout: Layout,
    top: number,
    whiteH: number,
    blackTotalH: number,
    active: Map<number, NoteEvent> | null,
    pressedOnly: boolean,
  ) {
    for (let midi = this.keyLo; midi <= this.keyHi; midi++) {
      if (isBlack(midi)) continue
      if (pressedOnly && active && !active.has(midi)) continue
      if (!pressedOnly && active?.has(midi)) continue
      const index = whiteIndex(midi)
      const x = (index - this.camLo) * layout.whiteW
      const nextX = (index + 1 - this.camLo) * layout.whiteW
      if (nextX < 0 || x > this.w) continue
      const left = Math.max(0, x)
      const right = Math.min(this.w, nextX)
      const keyW = right - left
      if (keyW <= 0) continue
      const pressed = Boolean(active?.has(midi))
      const depress = pressed ? Math.min(5, whiteH * 0.06) : 0
      const y = top + depress
      const height = whiteH - depress
      const gradient = ctx.createLinearGradient(left, y, left, y + height)
      gradient.addColorStop(0, pressed ? '#fff6ee' : '#f4f4f2')
      gradient.addColorStop(0.12, '#ffffff')
      gradient.addColorStop(0.7, '#eeedeb')
      gradient.addColorStop(1, '#d5d3d0')
      ctx.fillStyle = gradient
      ctx.fillRect(left, y, keyW, height)
      if (right < this.w - 0.5) {
        ctx.fillStyle = 'rgba(0,0,0,0.16)'
        ctx.fillRect(right - 2, y, 2, height)
      }
      ctx.fillStyle = 'rgba(255,255,255,0.75)'
      ctx.fillRect(left, y, keyW, 3)
      const note = active?.get(midi)
      if (note) this.paintKeyOn(ctx, left, y, keyW, height * 0.72, note)
    }

    for (let midi = this.keyLo; midi <= this.keyHi; midi++) {
      if (!isBlack(midi)) continue
      if (pressedOnly && active && !active.has(midi) && !this.blackOverlapsActiveWhite(midi, active)) {
        continue
      }
      if (!pressedOnly && active?.has(midi)) continue
      const width = layout.whiteW * BLACK_KEY_RATIO
      let x = layout.centerX(midi) - width / 2
      let keyW = width
      if (x + keyW < 0 || x > this.w) continue
      if (x < 0) {
        keyW += x
        x = 0
      }
      if (x + keyW > this.w) keyW = this.w - x
      if (keyW <= 0) continue
      const pressed = Boolean(active?.has(midi))
      const depress = pressed ? Math.min(4, blackTotalH * 0.05) : 0
      const y = top + depress
      const totalH = blackTotalH - depress
      const bevel = blackKeyTipBevel(totalH, keyW)
      const bodyH = Math.max(1, totalH - bevel)
      const edgeFade = Math.max(2.5, Math.min(5, keyW * 0.1))
      const edgeLine = Math.max(1.15, Math.min(1.75, keyW * 0.04))
      const bodyBottom = y + bodyH
      const tipY = y + totalH
      const diagInset = Math.max(edgeFade, keyW * 0.14)

      ctx.save()
      traceBlackKey(ctx, x, y, keyW, totalH)
      ctx.clip()

      ctx.fillStyle = pressed ? '#1a1a1a' : '#0c0c0c'
      ctx.fillRect(x, y, keyW, totalH)

      const leftEdge = ctx.createLinearGradient(x, y, x + edgeFade, y)
      leftEdge.addColorStop(0, 'rgba(210,210,210,0.85)')
      leftEdge.addColorStop(0.35, 'rgba(180,180,180,0.35)')
      leftEdge.addColorStop(1, 'rgba(180,180,180,0)')
      ctx.fillStyle = leftEdge
      ctx.fillRect(x, y, edgeFade, totalH)

      const rightEdge = ctx.createLinearGradient(x + keyW, y, x + keyW - edgeFade, y)
      rightEdge.addColorStop(0, 'rgba(195,195,195,0.75)')
      rightEdge.addColorStop(0.35, 'rgba(160,160,160,0.3)')
      rightEdge.addColorStop(1, 'rgba(160,160,160,0)')
      ctx.fillStyle = rightEdge
      ctx.fillRect(x + keyW - edgeFade, y, edgeFade, totalH)

      ctx.strokeStyle = 'rgba(220,220,220,0.9)'
      ctx.lineWidth = edgeLine
      ctx.lineCap = 'butt'
      ctx.beginPath()
      ctx.moveTo(x + edgeLine * 0.5, y + 1)
      ctx.lineTo(x + edgeLine * 0.5, tipY - 1)
      ctx.moveTo(x + keyW - edgeLine * 0.5, y + 1)
      ctx.lineTo(x + keyW - edgeLine * 0.5, tipY - 1)
      ctx.stroke()

      const bevelGrad = ctx.createLinearGradient(x, bodyBottom, x, tipY)
      bevelGrad.addColorStop(0, 'rgba(175,175,175,0.04)')
      bevelGrad.addColorStop(0.55, 'rgba(185,185,185,0.12)')
      bevelGrad.addColorStop(1, 'rgba(200,200,200,0.06)')
      ctx.fillStyle = bevelGrad
      ctx.beginPath()
      ctx.moveTo(x + edgeLine, tipY)
      ctx.lineTo(x + diagInset, bodyBottom)
      ctx.lineTo(x + keyW - diagInset, bodyBottom)
      ctx.lineTo(x + keyW - edgeLine, tipY)
      ctx.closePath()
      ctx.fill()

      ctx.strokeStyle = 'rgba(185,185,185,0.28)'
      ctx.lineWidth = Math.max(0.6, edgeLine * 0.45)
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(x + edgeLine * 0.5, tipY - edgeLine * 0.5)
      ctx.lineTo(x + diagInset, bodyBottom)
      ctx.lineTo(x + keyW - diagInset, bodyBottom)
      ctx.lineTo(x + keyW - edgeLine * 0.5, tipY - edgeLine * 0.5)
      ctx.stroke()

      ctx.strokeStyle = 'rgba(185,185,185,0.32)'
      ctx.beginPath()
      ctx.moveTo(x + edgeLine * 0.5, tipY - edgeLine * 0.5)
      ctx.lineTo(x + keyW - edgeLine * 0.5, tipY - edgeLine * 0.5)
      ctx.stroke()

      const note = active?.get(midi)
      if (note) this.paintKeyOn(ctx, x, y, keyW, totalH * 0.75, note)
      ctx.restore()
    }

    this.paintCOctaveLabels(ctx, layout, top, whiteH, active, pressedOnly)
  }

  /** Scientific C labels (C1, C2, …) on the white C keys, below the black keys. */
  private paintCOctaveLabels(
    ctx: CanvasRenderingContext2D,
    layout: Layout,
    top: number,
    whiteH: number,
    active: Map<number, NoteEvent> | null,
    pressedOnly: boolean,
  ) {
    if (whiteH < 28 || layout.whiteW < 9) return
    const fontPx = Math.max(7, Math.min(11, layout.whiteW * 0.34))
    ctx.save()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    for (let midi = this.keyLo; midi <= this.keyHi; midi++) {
      if (midi % 12 !== 0) continue
      if (pressedOnly && active && !active.has(midi)) continue
      const index = whiteIndex(midi)
      const x = (index - this.camLo) * layout.whiteW
      const nextX = (index + 1 - this.camLo) * layout.whiteW
      if (nextX < 0 || x > this.w) continue
      const left = Math.max(0, x)
      const right = Math.min(this.w, nextX)
      const keyW = right - left
      if (keyW < 8) continue
      const pressed = Boolean(active?.has(midi))
      const depress = pressed ? Math.min(5, whiteH * 0.06) : 0
      const middleC = midi === 60
      ctx.font = `500 ${fontPx}px system-ui, sans-serif`
      // Sit close to the front lip of the key.
      const labelY = top + whiteH - Math.max(1.5, whiteH * 0.018) - depress * 0.2
      if (middleC) {
        ctx.fillStyle = pressed ? 'rgba(62, 52, 48, 0.5)' : 'rgba(72, 72, 78, 0.46)'
      } else {
        ctx.fillStyle = pressed ? 'rgba(70, 62, 58, 0.42)' : 'rgba(90, 90, 96, 0.38)'
      }
      ctx.fillText(noteLabel(midi, true), left + keyW / 2, labelY)
    }
    ctx.restore()
  }

  private paintKeyOn(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    note: NoteEvent,
  ) {
    const glow = ctx.createLinearGradient(x, y, x, y + h)
    glow.addColorStop(0, rgba(note.color, 0.9))
    glow.addColorStop(0.5, rgba(note.color, 0.28))
    glow.addColorStop(1, rgba(note.color, 0))
    ctx.fillStyle = glow
    ctx.fillRect(x, y, w, h)
  }

  private drawFire(layout: Layout, active: Map<number, NoteEvent>) {
    const ctx = this.ctx
    const y = this.keyboardTop
    const band = ctx.createLinearGradient(0, y - 16, 0, y + 14)
    band.addColorStop(0, 'rgba(255,70,0,0)')
    band.addColorStop(0.42, 'rgba(255,50,0,0.28)')
    band.addColorStop(0.55, 'rgba(255,150,40,0.95)')
    band.addColorStop(0.72, 'rgba(255,40,0,0.45)')
    band.addColorStop(1, 'rgba(255,30,0,0)')
    ctx.fillStyle = band
    ctx.fillRect(0, y - 16, this.w, 32)
    ctx.fillStyle = 'rgba(255,236,210,0.95)'
    ctx.fillRect(0, y - 1.2, this.w, 2.4)

    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (const [midi, note] of active) {
      const x = layout.centerX(midi)
      const radius = layout.whiteW * (isBlack(midi) ? 0.7 : 1.05)
      const glow = ctx.createRadialGradient(x, y, 0, x, y, radius)
      glow.addColorStop(0, rgba(note.color, 0.9))
      glow.addColorStop(0.4, 'rgba(255,120,30,0.45)')
      glow.addColorStop(1, 'rgba(255,40,0,0)')
      ctx.fillStyle = glow
      ctx.fillRect(x - radius, y - radius * 0.8, radius * 2, radius * 1.5)
    }
    ctx.restore()
  }

  private syncSparks(time: number, dt: number, layout: Layout) {
    const arr = this.sortedByStart
    if (!arr.length) return
    // Advance cursor through onsets — O(new hits) instead of O(all notes).
    while (this.hitCursor < arr.length && arr[this.hitCursor].start <= time) {
      const note = arr[this.hitCursor]
      this.hitCursor += 1
      if (note.hit) continue
      const crossed = this.prev <= note.start && time - note.start < 0.12
      note.hit = true
      if (crossed) {
        this.burst(layout.centerX(note.midi), layout.whiteW * (isBlack(note.midi) ? 0.45 : 0.7), note.color)
      }
    }
    if (dt > 0 && Math.random() < Math.min(0.8, dt * 12)) {
      let spawned = false
      this.forStartsInRange(time - this.maxNoteDur, time + 0.001, (note) => {
        if (spawned || time < note.start || time > note.end) return
        if (Math.random() > 0.25) return
        this.sparks.push({
          x: layout.centerX(note.midi) + (Math.random() - 0.5) * layout.whiteW * 0.4,
          y: this.keyboardTop,
          vx: (Math.random() - 0.5) * 16,
          vy: -30 - Math.random() * 50,
          life: 0.25 + Math.random() * 0.25,
          max: 0.5,
          size: 1 + Math.random() * 1.6,
          color: Math.random() > 0.4 ? [255, 170, 70] : note.color,
        })
        spawned = true
      })
    }
  }

  private burst(x: number, spread: number, color: [number, number, number]) {
    const count = 8
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.5
      const speed = 40 + Math.random() * 140
      this.sparks.push({
        x: x + (Math.random() - 0.5) * spread,
        y: this.keyboardTop + (Math.random() - 0.2) * 4,
        vx: Math.cos(angle) * speed * 0.45,
        vy: -Math.abs(Math.sin(angle)) * speed,
        life: 0.22 + Math.random() * 0.32,
        max: 0.55,
        size: 1.1 + Math.random() * 2,
        color: Math.random() > 0.35 ? [255, 186, 80] : color,
      })
    }
    if (this.sparks.length > 220) this.sparks.splice(0, this.sparks.length - 220)
  }

  private drawSparks(dt: number) {
    const ctx = this.ctx
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const spark = this.sparks[i]
      spark.life -= dt
      if (spark.life <= 0) {
        this.sparks.splice(i, 1)
        continue
      }
      spark.x += spark.vx * dt
      spark.y += spark.vy * dt
      spark.vy += 90 * dt
      spark.vx *= 0.98
      const alpha = Math.max(0, spark.life / spark.max)
      ctx.fillStyle = rgba(spark.color, alpha)
      ctx.fillRect(spark.x, spark.y, spark.size, spark.size)
    }
    ctx.restore()
  }

}
