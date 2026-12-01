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

/**
 * Merge only true overlaps / hairline splices of the same pitch.
 * Do not invent re-attacks from mid-sustain noise (overlap → one sustain).
 * Do not bridge real release gaps: old 55ms glue ate genuine repeated sixteenths.
 */
function merge(notes: RawNote[]): RawNote[] {
  /** Only stitch broken sustains; anything with a real gap stays two notes. */
  const SPLICE_GAP = 0.008
  const groups = new Map<number, RawNote[]>()
  const sorted = [...notes].sort((a, b) => a.midi - b.midi || a.start - b.start)
  for (const note of sorted) {
    const group = groups.get(note.midi)
    const prev = group?.[group.length - 1]
    if (prev && note.start <= prev.end + SPLICE_GAP) {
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

/** Groups of notes that ever sound together (overlap graph components). */
function overlapClusters(notes: NoteEvent[]): number[][] {
  const n = notes.length
  const parent = Array.from({ length: n }, (_, index) => index)
  const find = (index: number): number => {
    let root = index
    while (parent[root] !== root) root = parent[root]
    let cursor = index
    while (parent[cursor] !== root) {
      const next = parent[cursor]
      parent[cursor] = root
      cursor = next
    }
    return root
  }
  const unite = (a: number, b: number) => {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent[rb] = ra
  }

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (notes[j].start >= notes[i].end) break
      if (notes[i].end > notes[j].start && notes[j].end > notes[i].start) unite(i, j)
    }
  }

  const groups = new Map<number, number[]>()
  for (let i = 0; i < n; i++) {
    const root = find(i)
    const list = groups.get(root)
    if (list) list.push(i)
    else groups.set(root, [i])
  }
  return [...groups.values()]
}

/**
 * Inside one overlap cluster, every simultaneous slice must be two-hand playable.
 * Instantaneous chords that cannot be covered lose the quietest excess notes.
 */
function enforceClusterPlayable(notes: NoteEvent[], indices: number[]): void {
  const members = indices.map((index) => notes[index])
  const times = [...new Set(members.flatMap((note) => [note.start, note.end]))].sort((a, b) => a - b)
  const dropped = new Set<number>()

  for (let t = 0; t < times.length - 1; t++) {
    const stamp = (times[t] + times[t + 1]) / 2
    const sounding = indices.filter((index) => {
      if (dropped.has(index)) return false
      const note = notes[index]
      return note.start <= stamp && note.end > stamp
    })
    if (sounding.length === 0) continue

    const pitches = [...new Set(sounding.map((index) => notes[index].midi))]
    const velocityOf = (midi: number) => {
      let best = 0
      for (const index of sounding) {
        if (notes[index].midi === midi) best = Math.max(best, notes[index].velocity)
      }
      return best
    }
    const plan = playablePitches(pitches, velocityOf)
    const keepSet = new Set(plan.keep)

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

  // Re-assign hands from each note's own simultaneous peers (not the whole cluster).
  for (const index of indices) {
    if (dropped.has(index)) continue
    const note = notes[index]
    const peers = indices.filter((other) => {
      if (dropped.has(other)) return false
      return notes[other].start < note.end && notes[other].end > note.start
    })
    const pitches = [...new Set(peers.map((other) => notes[other].midi))]
    const velocityOf = (midi: number) => {
      let best = 0
      for (const other of peers) {
        if (notes[other].midi === midi) best = Math.max(best, notes[other].velocity)
      }
      return best
    }
    const plan = playablePitches(pitches, velocityOf)
    if (!plan.keep.includes(note.midi)) {
      dropped.add(index)
      continue
    }
    const hand: Hand = note.midi < plan.split ? 'left' : 'right'
    note.hand = hand
    note.color = colorFor(hand, note.midi)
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

  const activeFor = (side: Hand, time: number) =>
    notes.filter(
      (note) => note.hand === side && time >= note.start - 0.11 && time < note.end + 0.02,
    )

  const tryMove = (fromSide: Hand, toSide: Hand, time: number) => {
    const fromNotes = activeFor(fromSide, time)
    const toNotes = activeFor(toSide, time)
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
      toMidis.push(note.midi)
      toNotes.push(note)
    }
  }

  for (const time of times) {
    tryMove('left', 'right', time)
    tryMove('right', 'left', time)

    const leftNotes = activeFor('left', time)
    const rightNotes = activeFor('right', time)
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

    const leftActive = activeFor('left', time)
    const rightActive = activeFor('right', time)
    leftHome = homeFromNotes(leftActive, leftHome)
    rightHome = homeFromNotes(rightActive, rightHome)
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
        note.end - note.start > 0.035 &&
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

  for (const cluster of overlapClusters(notes)) {
    enforceClusterPlayable(notes, cluster)
  }
  // Same reach / crossing calc the animated hands use — freeze cool/warm from it.
  assignHandsLikeEngine(notes)

  return notes.filter((note) => note.end - note.start > 0.035)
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
 */
function noteImportance(notes: NoteEvent[], index: number): number {
  const note = notes[index]
  const dur = Math.max(0.01, note.end - note.start)
  const t = note.start + Math.min(0.04, dur * 0.25)
  let maxM = note.midi
  let minM = note.midi
  let voices = 0
  for (const other of notes) {
    if (other.start <= t && other.end > t) {
      voices += 1
      if (other.midi > maxM) maxM = other.midi
      if (other.midi < minM) minM = other.midi
    }
  }

  let score = note.velocity * (0.45 + Math.sqrt(dur))
  if (note.midi === maxM) score *= note.hand === 'right' ? 2.15 : 1.75
  else if (note.midi === minM) score *= 1.7
  else score *= Math.max(0.32, 1.05 - 0.14 * Math.max(0, voices - 2))
  if (dur < 0.09) score *= 0.4
  else if (dur > 0.5) score *= 1.28
  return score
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
  const scores = new Float64Array(notes.length)
  for (let i = 0; i < notes.length; i++) scores[i] = noteImportance(notes, i)

  const keep = new Set<number>()
  const duration = notes.reduce((max, note) => Math.max(max, note.end), 0)
  for (let t = 0; t < duration + 1e-9; t += windowSec) {
    const idxs: number[] = []
    for (let i = 0; i < notes.length; i++) {
      if (notes[i].start >= t && notes[i].start < t + windowSec) idxs.push(i)
    }
    if (idxs.length === 0) continue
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
