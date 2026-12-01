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
