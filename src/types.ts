export type Hand = 'left' | 'right'

export interface RawNote {
  midi: number
  start: number
  end: number
  velocity: number
}

export interface NoteEvent extends RawNote {
  hand: Hand
  color: [number, number, number]
  hit: boolean
}

/** Prepared note persisted in the library (no runtime `hit` flag). */
export interface StoredNote extends RawNote {
  hand: Hand
  color: [number, number, number]
}

/** Difficulty 0…10 arrangements computed once at song creation. */
export type DifficultyLevels = StoredNote[][]

export type StoredTimeSignature = {
  numerator: number
  denominator: number
  quartersPerBar: number
}

export type StoredKeySignature = {
  fifths: number
  mode: 'major' | 'minor'
  tonicPc: number
}

export type StoredChord = {
  start: number
  end: number
  midis: number[]
  color: [number, number, number]
}

export type StoredRhythmEvent = {
  tick: number
  ticks: number
  midis: number[] | null
  color: [number, number, number] | null
  dur: 'w' | 'h' | 'q' | '8' | '16'
  dots: number
  beamable: boolean
}

export type StoredMeasureEvents = {
  treble: StoredRhythmEvent[]
  bass: StoredRhythmEvent[]
}

/** Sheet analysis frozen at song creation (layout geometry stays runtime). */
export type StoredSheetAnalysis = {
  bpm: number
  timeSig: StoredTimeSignature
  key: StoredKeySignature
  beat: number
  measureTicks: number
  tEnd: number
  rightChords: StoredChord[]
  leftChords: StoredChord[]
  measures: StoredMeasureEvents[]
}

/** Parallel to DifficultyLevels — one sheet analysis per difficulty. */
export type DifficultySheets = StoredSheetAnalysis[]
