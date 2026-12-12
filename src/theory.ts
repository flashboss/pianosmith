import type { DifficultyLevels, Hand, NoteEvent, RawNote, StoredNote } from './types'

/** Inclusive difficulty scale: indices 0…10. */
export const DIFFICULTY_COUNT = 11

const BLACK = new Set([1, 3, 6, 8, 10])

const WHITE_INDEX = new Array<number>(128)
{
  let count = 0
  for (let midi = 0; midi < 128; midi++) {
    WHITE_INDEX[midi] = count
    if (!BLACK.has(midi % 12)) count++
  }
}

const A0 = 21
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

/** Cool palette — left hand only. */
const LEFT: Array<[number, number, number]> = [
  [68, 108, 255],
  [72, 168, 255],
  [96, 88, 245],
  [48, 196, 220],
  [128, 92, 255],
]

/** Warm palette — right hand only. */
const RIGHT: Array<[number, number, number]> = [
  [255, 72, 92],
  [255, 96, 48],
  [255, 146, 62],
  [255, 92, 120],
  [255, 176, 48],
]

export function isBlack(midi: number): boolean {
  const note = Math.round(midi)
  return BLACK.has(((note % 12) + 12) % 12)
}

/** White-key index relative to A0. Black keys report the white key below them. */
export function whiteIndex(midi: number): number {
  const m = Math.max(0, Math.min(127, Math.round(midi)))
  if (isBlack(m)) return WHITE_INDEX[m] - WHITE_INDEX[A0] - 1
  return WHITE_INDEX[m] - WHITE_INDEX[A0]
}

const C0 = 12
const WHITE_MIDIS: number[] = []
for (let midi = C0; midi <= 108; midi++) {
  if (!BLACK.has(midi % 12)) WHITE_MIDIS.push(midi)
}

/**
 * MIDI note for a white-key index relative to A0 (clamped to C0…C8 whites).
 * Index 0 is still A0; negative indices reach down toward C0.
 */
export function midiAtWhiteIndex(index: number): number {
  const a0White = WHITE_MIDIS.indexOf(A0)
  const i = Math.max(0, Math.min(WHITE_MIDIS.length - 1, Math.round(index) + a0White))
  return WHITE_MIDIS[i]
}

export function noteLabel(midi: number, withOctave: boolean): string {
  const name = NAMES[((midi % 12) + 12) % 12]
  if (!withOctave) return name
  return name + (Math.floor(midi / 12) - 1)
}

export function clampMidi(midi: number): number {
  return Math.max(21, Math.min(108, Math.round(midi)))
}

/** Inclusive white-key span a hand may open (thumb to pinky). */
export const HAND_SPAN_NOTES = 9
export const HAND_OPEN = HAND_SPAN_NOTES - 1
const FINGERS_PER_HAND = 5

/**
 * Max white-index distance between anatomically adjacent non-thumb fingers
 * when both are pressed (pinky–ring, ring–middle, middle–index).
 * Distance 2 = one white key between them (e.g. G–B, F–A).
 */
export const ADJACENT_MAX_OPEN = 2

/**
 * Max white-index distance when only thumb + that finger are pressed.
 * Inclusive note counts: index 6, middle 7, ring 8, pinky 9.
 * Finger index: 0 thumb, 1 index, 2 middle, 3 ring, 4 pinky.
 */
export const THUMB_SOLO_MAX_OPEN = [0, 5, 6, 7, 8] as const

/** Anatomically adjacent non-thumb pairs (finger indices). */
const ADJACENT_FINGER_PAIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 2],
  [2, 3],
  [3, 4],
]

function spanOf(midis: number[]): number {
  if (midis.length <= 1) return 0
  const whites = midis.map((midi) => whiteIndex(midi))
  return Math.max(...whites) - Math.min(...whites)
}

function whiteDist(a: number, b: number): number {
  return Math.abs(whiteIndex(a) - whiteIndex(b))
}

/** Keyboard order of fingers: left→right on the keys. */
export function keyboardFingerOrder(side: Hand): number[] {
  // Right: thumb … pinky. Left: pinky … thumb.
  return side === 'right' ? [0, 1, 2, 3, 4] : [4, 3, 2, 1, 0]
}

/**
 * Check pressed-finger interval rules (does not place idle fingers).
 * `assigned[finger] = midi` for pressed fingers; null/undefined = idle.
 */
export function fingerIntervalsOk(assigned: Array<number | null | undefined>): boolean {
  const pressed: Array<{ finger: number; midi: number }> = []
  for (let finger = 0; finger < 5; finger++) {
    const midi = assigned[finger]
    if (midi == null || !Number.isFinite(midi)) continue
    pressed.push({ finger, midi })
  }
  if (pressed.length === 0) return true
  if (pressed.length > FINGERS_PER_HAND) return false
  if (spanOf(pressed.map((item) => item.midi)) > HAND_OPEN) return false

  for (const [a, b] of ADJACENT_FINGER_PAIRS) {
    const ma = assigned[a]
    const mb = assigned[b]
    if (ma == null || mb == null) continue
    if (whiteDist(ma, mb) > ADJACENT_MAX_OPEN) return false
  }

  if (pressed.length === 2) {
    const thumb = pressed.find((item) => item.finger === 0)
    const other = pressed.find((item) => item.finger !== 0)
    if (thumb && other) {
      const maxOpen = THUMB_SOLO_MAX_OPEN[other.finger] ?? HAND_OPEN
      if (whiteDist(thumb.midi, other.midi) > maxOpen) return false
    }
  }

  return true
}

/**
 * True if there exists an order-preserving fingering for this hand
 * that respects the 9-note span and finger interval rules.
 */
export function canFingerNotes(side: Hand, midis: number[]): boolean {
  return bestFingerAssignment(side, midis, null) != null
}

/** Optional biases for jump landings and phrase endings. */
export type FingerAssignOptions = {
  /** Hand relocated with a long leap. */
  longJump?: boolean
  /** No soon-following notes for this hand after the current ones. */
  phraseEnd?: boolean
}

/**
 * Pick an order-preserving finger assignment with minimal travel from `previous`.
 * Returns midis for all 5 fingers (pressed notes locked; others null) or null if impossible.
 */
export function bestFingerAssignment(
  side: Hand,
  midis: number[],
  previous: number[] | null,
  options: FingerAssignOptions = {},
): Array<number | null> | null {
  const notes = [...new Set(midis)].sort((a, b) => a - b)
  if (notes.length === 0) return [null, null, null, null, null]
  if (notes.length > FINGERS_PER_HAND || spanOf(notes) > HAND_OPEN) return null

  const order = keyboardFingerOrder(side)
  let best: Array<number | null> | null = null
  let bestCost = Infinity
  // Outer pitch of the block: pinky side (high for right, low for left).
  const outerMidi = side === 'right' ? notes[notes.length - 1] : notes[0]

  const walk = (noteIdx: number, orderIdx: number, assign: Array<number | null>) => {
    if (noteIdx === notes.length) {
      if (!fingerIntervalsOk(assign)) return
      let cost = 0
      for (let finger = 0; finger < 5; finger++) {
        const midi = assign[finger]
        if (midi == null || !previous) continue
        const dist = Math.abs(whiteIndex(previous[finger]) - whiteIndex(midi))
        const sticky = Math.abs(previous[finger] - midi) <= 0.85 ? -4 : 0
        cost += dist + sticky
      }
      // Prefer using more central / natural blocks slightly.
      const used = assign.filter((midi) => midi != null).length
      cost += (5 - used) * 0.01
      // After a long leap with nothing following, land the outer note on the pinky
      // (not the ring) — typical for a phrase-ending jump.
      if (options.longJump && options.phraseEnd) {
        if (assign[4] === outerMidi) cost -= notes.length === 1 ? 6.5 : 3.2
        else if (assign[3] === outerMidi && assign[4] == null) cost += 5.5
        else if (notes.length === 1 && assign[4] == null) cost += 3.5
      }
      if (cost < bestCost) {
        bestCost = cost
        best = assign.slice()
      }
      return
    }
    for (let i = orderIdx; i < order.length; i++) {
      if (order.length - i < notes.length - noteIdx) break
      const finger = order[i]
      assign[finger] = notes[noteIdx]
      if (fingerIntervalsOk(assign)) walk(noteIdx + 1, i + 1, assign)
      assign[finger] = null
    }
  }

  walk(0, 0, [null, null, null, null, null])
  return best
}

function spanFits(side: Hand, midis: number[]): boolean {
  return canFingerNotes(side, midis)
}

function merge(notes: RawNote[]): RawNote[] {
  const groups = new Map<number, RawNote[]>()
  const sorted = [...notes].sort((a, b) => a.midi - b.midi || a.start - b.start)
  for (const note of sorted) {
    const group = groups.get(note.midi)
    const prev = group?.[group.length - 1]
    if (prev && note.start <= prev.end + 0.055) {
      prev.end = Math.max(prev.end, note.end)
      prev.velocity = Math.max(prev.velocity, note.velocity)
    } else {
      const copy = { ...note }
      if (group) group.push(copy)
      else groups.set(note.midi, [copy])
    }
  }
  return [...groups.values()].flat()
}

type Partition = { split: number; left: number[]; right: number[] }

/** Contiguous left/right split that both hands can physically play. */
function partitionPitches(pitches: number[]): Partition | null {
  const sorted = [...new Set(pitches)].sort((a, b) => a - b)
  if (sorted.length === 0) return { split: 60, left: [], right: [] }
  if (sorted.length === 1) {
    const pitch = sorted[0]
    if (pitch < 60) return { split: pitch + 8, left: [pitch], right: [] }
    return { split: pitch - 8, left: [], right: [pitch] }
  }
  if (spanFits('left', sorted)) {
    const avg = sorted.reduce((sum, pitch) => sum + pitch, 0) / sorted.length
    if (avg < 60) return { split: sorted[sorted.length - 1] + 1, left: sorted, right: [] }
  }
  if (spanFits('right', sorted)) {
    const avg = sorted.reduce((sum, pitch) => sum + pitch, 0) / sorted.length
    if (avg >= 60) return { split: sorted[0] - 1, left: [], right: sorted }
    // Low cluster that only the right hand can finger still goes right.
    if (!spanFits('left', sorted)) return { split: sorted[0] - 1, left: [], right: sorted }
  }
  if (spanFits('left', sorted) && !spanFits('right', sorted)) {
    return { split: sorted[sorted.length - 1] + 1, left: sorted, right: [] }
  }

  let best: Partition | null = null
  let bestScore = -Infinity
  for (let i = 0; i < sorted.length - 1; i++) {
    const left = sorted.slice(0, i + 1)
    const right = sorted.slice(i + 1)
    if (!spanFits('left', left) || !spanFits('right', right)) continue
    const split = (sorted[i] + sorted[i + 1]) / 2
    const gap = sorted[i + 1] - sorted[i]
    const mid = (sorted[0] + sorted[sorted.length - 1]) / 2
    const score =
      10000 -
      Math.abs(left.length - right.length) * 40 +
      Math.min(gap, 12) * 10 -
      Math.abs(split - mid) * 1.5
    if (score > bestScore) {
      bestScore = score
      best = { split, left, right }
    }
  }
  return best
}

/**
 * Drop the fewest pitches so two hands can cover what remains.
 * Prefers dropping quiet inner fillers over outer melody notes.
 */
function playablePitches(pitches: number[], velocityOf: (midi: number) => number): Partition & { keep: number[] } {
  let sorted = [...new Set(pitches)].sort((a, b) => a - b)
  let part = partitionPitches(sorted)
  if (part) return { ...part, keep: sorted }

  while (sorted.length > 1) {
    let dropAt = -1
    let worst = Infinity
    for (let i = 0; i < sorted.length; i++) {
      // Prefer dropping inner notes; protect the outer melody pitches.
      const edge = i === 0 || i === sorted.length - 1 ? 3 : 0
      const score = velocityOf(sorted[i]) * 10 + edge
      if (score < worst) {
        worst = score
        dropAt = i
      }
    }
    if (dropAt < 0) break
    sorted = sorted.filter((_, index) => index !== dropAt)
    part = partitionPitches(sorted)
    if (part) return { ...part, keep: sorted }
  }

  const only = sorted.slice(0, 1)
  const pitch = only[0] ?? 60
  if (pitch < 60) return { split: pitch + 8, left: only, right: [], keep: only }
  return { split: pitch - 8, left: [], right: only, keep: only }
}

export function colorFor(hand: Hand, midi: number): [number, number, number] {
  const palette = hand === 'left' ? LEFT : RIGHT
  return palette[midi % palette.length]
}

/**
 * Drop unplayable simultaneous pitches and seed left/right hands.
 * Sweep-line over the whole song — the old overlap-component path went O(n²)
 * when Basic Pitch produced one giant connected cluster (UI froze on
 * "Trascrivo le note…").
 */
function enforcePlayableSweep(notes: NoteEvent[]): void {
  const n = notes.length
  if (!n) return

  type Ev = { t: number; kind: number; index: number }
  const events: Ev[] = new Array(n * 2)
  let p = 0
  for (let i = 0; i < n; i++) {
    events[p++] = { t: notes[i].start, kind: 0, index: i }
    events[p++] = { t: notes[i].end, kind: 1, index: i }
  }
  // Ends before starts at the same t so open intervals match the old midpoint checks.
  events.sort((a, b) => a.t - b.t || b.kind - a.kind || a.index - b.index)

  const dropped = new Set<number>()
  const active = new Set<number>()
  let lastPitchKey = ''
  let lastSplit = 60
  let lastKeep: Set<number> | null = null

  const enforceActive = () => {
    if (active.size < 2) return
    const sounding: number[] = []
    for (const index of active) {
      if (!dropped.has(index)) sounding.push(index)
    }
    if (sounding.length < 2) return

    const pitchSet = new Set<number>()
    for (const index of sounding) pitchSet.add(notes[index].midi)
    const pitches = [...pitchSet]
    pitches.sort((a, b) => a - b)
    const pitchKey = pitches.join(',')
    if (pitchKey === lastPitchKey && lastKeep) {
      for (const index of sounding) {
        const midi = notes[index].midi
        if (!lastKeep.has(midi)) {
          dropped.add(index)
          continue
        }
        const hand: Hand = midi < lastSplit ? 'left' : 'right'
        if (notes[index].hand !== hand) {
          notes[index].hand = hand
          notes[index].color = colorFor(hand, midi)
        }
      }
      return
    }

    const velocityOf = (midi: number) => {
      let best = 0
      for (const index of sounding) {
        if (notes[index].midi === midi) best = Math.max(best, notes[index].velocity)
      }
      return best
    }
    const plan = playablePitches(pitches, velocityOf)
    const keepSet = new Set(plan.keep)
    lastPitchKey = pitchKey
    lastSplit = plan.split
    lastKeep = keepSet
    for (const index of sounding) {
      if (!keepSet.has(notes[index].midi)) {
        dropped.add(index)
        continue
      }
      const hand: Hand = notes[index].midi < plan.split ? 'left' : 'right'
      notes[index].hand = hand
      notes[index].color = colorFor(hand, notes[index].midi)
    }
  }

  let i = 0
  while (i < events.length) {
    const t = events[i].t
    let started = false
    while (i < events.length && events[i].t === t && events[i].kind === 1) {
      active.delete(events[i].index)
      i += 1
    }
    while (i < events.length && events[i].t === t && events[i].kind === 0) {
      active.add(events[i].index)
      started = true
      i += 1
    }
    // Only re-check when notes begin — endings only shrink the chord.
    if (started) enforceActive()
  }

  for (const index of dropped) {
    notes[index].end = notes[index].start
  }
}

/** Brief cross allowed before forcing a left=low / right=high split (matches engine). */
const MAX_HAND_CROSS_SEC = 0.28

/** White-key offsets for a relaxed open hand (9 notes inclusive). */
const OPEN_FINGER_OFFSETS = [-4, -2, 0, 2, 4] as const

function openHandMidis(centerMidi: number): number[] {
  const center = whiteIndex(clampMidi(centerMidi))
  return OPEN_FINGER_OFFSETS.map((offset) => midiAtWhiteIndex(center + offset))
}

function withinHandReach(prev: number[], midis: number[]): boolean {
  if (midis.length === 0) return true
  const prevWhites = prev.map((midi) => whiteIndex(midi))
  const center = (Math.min(...prevWhites) + Math.max(...prevWhites)) / 2
  const reachLo = center - HAND_OPEN / 2
  const reachHi = center + HAND_OPEN / 2
  const needLo = whiteIndex(Math.min(...midis))
  const needHi = whiteIndex(Math.max(...midis))
  return needLo >= reachLo - 0.01 && needHi <= reachHi + 0.01 && needHi - needLo <= HAND_OPEN
}

function handsPitchCrossed(leftNotes: NoteEvent[], rightNotes: NoteEvent[]): boolean {
  if (leftNotes.length === 0 || rightNotes.length === 0) return false
  const leftHi = Math.max(...leftNotes.map((note) => note.midi))
  const rightLo = Math.min(...rightNotes.map((note) => note.midi))
  return leftHi > rightLo
}

function homeFromNotes(active: NoteEvent[], fallback: number): number {
  if (active.length === 0) return fallback
  const midis = active.map((note) => note.midi)
  const lo = whiteIndex(Math.min(...midis))
  const hi = whiteIndex(Math.max(...midis))
  return midiAtWhiteIndex((lo + hi) / 2)
}

/**
 * Chronological pass that mirrors engine reach / crossing reassignment so
 * hand (and cool/warm color) match what the animated hands will play.
 * Sweep-line active sets — the old per-timestamp O(n) filter froze dense songs
 * right after "Trascrivo le note…".
 */
function assignHandsLikeEngine(notes: NoteEvent[]): void {
  if (notes.length === 0) return

  let leftHome = 50
  let rightHome = 72
  let leftPose = openHandMidis(leftHome)
  let rightPose = openHandMidis(rightHome)
  let crossStartedAt: number | null = null

  const times = [
    ...new Set(
      notes.flatMap((note) => [
        Math.max(0, note.start - 0.11),
        note.start,
        Math.min(note.end, note.start + 0.14),
        Math.max(0, note.end - 0.01),
      ]),
    ),
  ].sort((a, b) => a - b)

  type Bound = { t: number; enter: boolean; note: NoteEvent }
  const bounds: Bound[] = []
  for (const note of notes) {
    bounds.push({ t: note.start - 0.11, enter: true, note })
    bounds.push({ t: note.end + 0.02, enter: false, note })
  }
  // Leaves before enters at the same t so `time < end+0.02` stays exact.
  bounds.sort((a, b) => a.t - b.t || Number(a.enter) - Number(b.enter))

  const activeLeft = new Set<NoteEvent>()
  const activeRight = new Set<NoteEvent>()
  let boundIndex = 0

  const placeActive = (note: NoteEvent) => {
    activeLeft.delete(note)
    activeRight.delete(note)
    if (note.hand === 'left') activeLeft.add(note)
    else activeRight.add(note)
  }

  const syncActiveTo = (time: number) => {
    while (boundIndex < bounds.length) {
      const bound = bounds[boundIndex]
      if (bound.enter) {
        if (bound.t > time) break
        placeActive(bound.note)
      } else {
        if (bound.t > time) break
        activeLeft.delete(bound.note)
        activeRight.delete(bound.note)
      }
      boundIndex += 1
    }
  }

  const tryMove = (fromSide: Hand, toSide: Hand, time: number) => {
    const fromNotes = fromSide === 'left' ? [...activeLeft] : [...activeRight]
    const toNotes = toSide === 'left' ? [...activeLeft] : [...activeRight]
    if (fromNotes.length === 0 || toNotes.length >= 5) return

    const fromPose = fromSide === 'left' ? leftPose : rightPose
    const toPose = toSide === 'left' ? leftPose : rightPose
    const toMidis = toNotes.map((note) => note.midi)
    const fromMidis = fromNotes.map((note) => note.midi)
    const fromHome = fromSide === 'left' ? leftHome : rightHome
    const toHome = toSide === 'left' ? leftHome : rightHome
    const fromOverloaded =
      fromNotes.length > 5 || spanOf(fromMidis) > HAND_OPEN || !canFingerNotes(fromSide, fromMidis)

    const fromCenter =
      (Math.min(...fromPose.map(whiteIndex)) + Math.max(...fromPose.map(whiteIndex))) / 2
    const ordered = [...fromNotes].sort(
      (a, b) =>
        Math.abs(whiteIndex(b.midi) - fromCenter) - Math.abs(whiteIndex(a.midi) - fromCenter),
    )

    for (const note of ordered) {
      if (toNotes.length >= 5) break
      const outOfReach = !withinHandReach(fromPose, [note.midi])
      if (!outOfReach && !fromOverloaded) continue
      const candidate = [...toMidis, note.midi]
      if (!canFingerNotes(toSide, candidate)) continue

      const toCanReach = withinHandReach(toPose, candidate)
      if (!toCanReach && !outOfReach) {
        const fromDist = Math.abs(whiteIndex(note.midi) - whiteIndex(fromHome))
        const toDist = Math.abs(whiteIndex(note.midi) - whiteIndex(toHome))
        if (toDist >= fromDist - 0.5) continue
      }

      const nextLeft =
        fromSide === 'left' ? fromNotes.filter((n) => n !== note) : [...toNotes, note]
      const nextRight =
        fromSide === 'right' ? fromNotes.filter((n) => n !== note) : [...toNotes, note]
      const remaining = note.end - time
      if (
        handsPitchCrossed(nextLeft, nextRight) &&
        remaining > MAX_HAND_CROSS_SEC &&
        !handsPitchCrossed(fromNotes, toNotes)
      ) {
        continue
      }

      note.hand = toSide
      note.color = colorFor(toSide, note.midi)
      placeActive(note)
      toMidis.push(note.midi)
      toNotes.push(note)
      const fromIdx = fromNotes.indexOf(note)
      if (fromIdx >= 0) fromNotes.splice(fromIdx, 1)
    }
  }

  for (const time of times) {
    syncActiveTo(time)
    tryMove('left', 'right', time)
    tryMove('right', 'left', time)

    const leftNotes = [...activeLeft]
    const rightNotes = [...activeRight]
    const crossed =
      handsPitchCrossed(leftNotes, rightNotes) ||
      (leftNotes.length > 0 && rightNotes.length > 0 && leftHome > rightHome - 0.35)

    if (!crossed) {
      crossStartedAt = null
    } else {
      if (crossStartedAt == null || time < crossStartedAt) crossStartedAt = time
      if (time - crossStartedAt >= MAX_HAND_CROSS_SEC) {
        const all = [...leftNotes, ...rightNotes]
        const unique = [...new Set(all.map((note) => note.midi))].sort((a, b) => a - b)
        if (unique.length >= 2) {
          let bestSplit: number | null = null
          let bestScore = -Infinity
          for (let i = 0; i < unique.length - 1; i++) {
            const low = unique.slice(0, i + 1)
            const high = unique.slice(i + 1)
            if (!canFingerNotes('left', low) || !canFingerNotes('right', high)) continue
            const gap = unique[i + 1] - unique[i]
            const balance = -Math.abs(low.length - high.length)
            const score =
              gap * 3 + balance * 12 - Math.abs((unique[i] + unique[i + 1]) / 2 - 60) * 0.05
            if (score > bestScore) {
              bestScore = score
              bestSplit = (unique[i] + unique[i + 1]) / 2
            }
          }
          if (bestSplit != null) {
            for (const note of all) {
              const hand: Hand = note.midi < bestSplit ? 'left' : 'right'
              if (note.hand === hand) continue
              note.hand = hand
              note.color = colorFor(hand, note.midi)
              placeActive(note)
            }
            crossStartedAt = null
          } else {
            const mid = (leftHome + rightHome) / 2
            leftHome = Math.min(leftHome, mid - 4)
            rightHome = Math.max(rightHome, mid + 4)
          }
        }
      }
    }

    leftHome = homeFromNotes([...activeLeft], leftHome)
    rightHome = homeFromNotes([...activeRight], rightHome)
    if (leftHome > rightHome - 1) {
      const mid = (leftHome + rightHome) / 2
      leftHome = mid - 3
      rightHome = mid + 3
    }
    leftPose = openHandMidis(leftHome)
    rightPose = openHandMidis(rightHome)
  }

  for (const note of notes) {
    note.color = colorFor(note.hand, note.midi)
  }
}

export function prepareNotes(raw: RawNote[]): NoteEvent[] {
  const cleaned = merge(
    raw.filter(
      (note) =>
        note.midi >= 21 &&
        note.midi <= 108 &&
        note.end - note.start > 0.045 &&
        Number.isFinite(note.start) &&
        Number.isFinite(note.end),
    ),
  ).sort((a, b) => a.start - b.start || a.midi - b.midi)

  const notes: NoteEvent[] = cleaned.map((note) => ({
    midi: note.midi,
    start: note.start,
    end: note.end,
    velocity: Math.max(0.2, Math.min(1, note.velocity || 0.7)),
    hand: 'right' as Hand,
    color: colorFor('right', note.midi),
    hit: false,
  }))

  enforcePlayableSweep(notes)
  // Same reach / crossing calc the animated hands use — freeze cool/warm from it.
  assignHandsLikeEngine(notes)

  return notes.filter((note) => note.end - note.start > 0.045)
}

export function toStoredNotes(notes: NoteEvent[]): StoredNote[] {
  return notes.map((note) => ({
    midi: note.midi,
    start: note.start,
    end: note.end,
    velocity: note.velocity,
    hand: note.hand,
    color: note.color,
  }))
}

export function fromStoredNotes(notes: StoredNote[]): NoteEvent[] {
  return notes.map((note) => ({
    midi: note.midi,
    start: note.start,
    end: note.end,
    velocity: note.velocity,
    hand: note.hand,
    color: note.color,
    hit: false,
  }))
}

export function toStoredLevels(levels: NoteEvent[][]): DifficultyLevels {
  return levels.map(toStoredNotes)
}

export function fromStoredLevels(levels: DifficultyLevels): NoteEvent[][] {
  return levels.map(fromStoredNotes)
}

function isStoredNote(value: unknown): value is StoredNote {
  if (!value || typeof value !== 'object') return false
  const note = value as Partial<StoredNote>
  return (
    Number.isFinite(note.midi) &&
    Number.isFinite(note.start) &&
    Number.isFinite(note.end) &&
    (note.hand === 'left' || note.hand === 'right') &&
    Array.isArray(note.color) &&
    note.color.length === 3
  )
}

/** True when `value` is the 11 prepared difficulty arrangements. */
export function isDifficultyLevels(value: unknown): value is DifficultyLevels {
  if (!Array.isArray(value) || value.length !== DIFFICULTY_COUNT) return false
  return value.every((level) => Array.isArray(level) && level.every(isStoredNote))
}

/**
 * Build all difficulty arrangements once at song creation.
 * Index = difficulty (0…10); level 10 is the full prepared arrangement.
 */
export function buildDifficultyLevels(raw: RawNote[]): NoteEvent[][] {
  const full = prepareNotes(raw)
  const levels: NoteEvent[][] = new Array(DIFFICULTY_COUNT)
  for (let level = 0; level < DIFFICULTY_COUNT; level++) {
    levels[level] = simplifyByDifficulty(full, level)
  }
  return levels
}

/** Clamp difficulty to the 0–10 practice scale (10 = full arrangement). */
export function clampDifficulty(level: number): number {
  if (!Number.isFinite(level)) return 10
  return Math.max(0, Math.min(10, Math.round(level)))
}

/**
 * Importance for thinning: favor melody (top voice), bass roots, longer and louder
 * notes; demote short inner voices and ornaments.
 * Sweep-line O(n log n) — the old per-note O(n) scan froze transcription on dense songs.
 */
function computeImportances(notes: NoteEvent[]): Float64Array {
  const n = notes.length
  const scores = new Float64Array(n)
  if (!n) return scores

  type Point = { t: number; kind: number; midi: number; index: number }
  // kind: 0 = note start, 1 = probe query, 2 = note end
  const points: Point[] = new Array(n * 3)
  let p = 0
  for (let i = 0; i < n; i++) {
    const note = notes[i]
    const dur = Math.max(0.01, note.end - note.start)
    const probe = note.start + Math.min(0.04, dur * 0.25)
    points[p++] = { t: note.start, kind: 0, midi: note.midi, index: i }
    points[p++] = { t: probe, kind: 1, midi: note.midi, index: i }
    points[p++] = { t: note.end, kind: 2, midi: note.midi, index: i }
  }
  points.sort((a, b) => a.t - b.t || a.kind - b.kind || a.index - b.index)

  const count = new Map<number, number>()
  let voices = 0
  let maxM = -Infinity
  let minM = Infinity
  const refreshExtremes = () => {
    maxM = -Infinity
    minM = Infinity
    for (const midi of count.keys()) {
      if (midi > maxM) maxM = midi
      if (midi < minM) minM = midi
    }
  }
  const add = (midi: number) => {
    const prev = count.get(midi) ?? 0
    count.set(midi, prev + 1)
    if (prev === 0) {
      if (midi > maxM) maxM = midi
      if (midi < minM) minM = midi
    }
    voices += 1
  }
  const remove = (midi: number) => {
    const prev = count.get(midi) ?? 0
    if (prev <= 1) {
      count.delete(midi)
      if (midi === maxM || midi === minM) refreshExtremes()
    } else {
      count.set(midi, prev - 1)
    }
    voices -= 1
  }

  for (const point of points) {
    if (point.kind === 0) {
      add(point.midi)
      continue
    }
    if (point.kind === 2) {
      remove(point.midi)
      continue
    }
    const note = notes[point.index]
    const dur = Math.max(0.01, note.end - note.start)
    let score = note.velocity * (0.45 + Math.sqrt(dur))
    if (note.midi === maxM) score *= note.hand === 'right' ? 2.15 : 1.75
    else if (note.midi === minM) score *= 1.7
    else score *= Math.max(0.32, 1.05 - 0.14 * Math.max(0, voices - 2))
    if (dur < 0.09) score *= 0.4
    else if (dur > 0.5) score *= 1.28
    scores[point.index] = score
  }
  return scores
}

/**
 * Lengthen held notes at easier levels so the line stays continuous (legato)
 * instead of sparse disconnected taps after thinning.
 */
function sustainForDifficulty(notes: NoteEvent[], level: number): NoteEvent[] {
  const lv = clampDifficulty(level)
  if (lv >= 10 || notes.length === 0) return notes

  // 1 at level 0 (full legato), ~0 at level 9.
  const fill = ((10 - lv) / 10) ** 0.75
  const minDur = 0.2 + (10 - lv) * 0.055
  const out = notes.map((note) => ({ ...note, hit: false }))

  for (const hand of ['left', 'right'] as const) {
    const group = out
      .map((note, index) => ({ note, index }))
      .filter(({ note }) => note.hand === hand)
      .sort((a, b) => a.note.start - b.note.start || a.note.midi - b.note.midi)

    for (let i = 0; i < group.length; i++) {
      const note = group[i].note
      const next = group[i + 1]?.note
      // Hold until the next note of this hand (tiny gap), or a short tail at phrase end.
      const release = next ? next.start - 0.02 : note.end + 0.2 + fill * 0.65
      if (release <= note.start + 0.05) continue
      const floorEnd = Math.min(release, note.start + minDur)
      const legatoEnd = Math.min(release, Math.max(note.end, floorEnd))
      // Blend original articulation toward legato as difficulty drops.
      note.end = note.end * (1 - fill) + legatoEnd * fill
      if (note.end < note.start + 0.05) note.end = note.start + 0.05
    }
  }

  return out
}

/**
 * Thin a full (level-10) arrangement down to `level` (0–10).
 * Lower levels keep fewer notes (melody/bass first) and hold them longer for continuity.
 */
export function simplifyByDifficulty(notes: NoteEvent[], level: number): NoteEvent[] {
  const lv = clampDifficulty(level)
  if (lv >= 10 || notes.length === 0) {
    return notes.map((note) => ({ ...note, hit: false }))
  }

  // Lower levels use wider windows so fewer onsets survive; ratio rises toward full density.
  const ratio = lv <= 0 ? 0.02 : (lv / 10) ** 1.45
  const windowSec =
    lv <= 0 ? 2.35 : lv === 1 ? 1.55 : lv === 2 ? 1.15 : 0.34 + (10 - lv) * 0.11
  const scores = computeImportances(notes)

  const keep = new Set<number>()
  const duration = notes.reduce((max, note) => Math.max(max, note.end), 0)
  // Notes are start-sorted from prepareNotes — two pointers avoid O(windows×n).
  let lo = 0
  let hi = 0
  for (let t = 0; t < duration + 1e-9; t += windowSec) {
    const end = t + windowSec
    while (lo < notes.length && notes[lo].start < t) lo += 1
    if (hi < lo) hi = lo
    while (hi < notes.length && notes[hi].start < end) hi += 1
    if (hi <= lo) continue
    const idxs: number[] = []
    for (let i = lo; i < hi; i++) idxs.push(i)
    idxs.sort((a, b) => scores[b] - scores[a] || notes[a].start - notes[b].start || a - b)
    // Level 0: one skeleton note per window. From 1 up, scale toward the local density.
    const quota = lv <= 0 ? 1 : Math.max(1, Math.round(idxs.length * ratio))
    for (let k = 0; k < quota && k < idxs.length; k++) keep.add(idxs[k])
  }

  if (keep.size === 0) {
    let best = 0
    for (let i = 1; i < notes.length; i++) {
      if (scores[i] > scores[best]) best = i
    }
    keep.add(best)
  }

  const thinned = notes.filter((_, index) => keep.has(index)).map((note) => ({ ...note, hit: false }))
  const sustained = sustainForDifficulty(thinned, lv)
  // Thinning changes simultaneous peers — recreate hands with the same engine calc.
  assignHandsLikeEngine(sustained)
  return sustained
}

export function rgba(color: [number, number, number], alpha: number): string {
  return `rgba(${color[0]},${color[1]},${color[2]},${alpha})`
}
