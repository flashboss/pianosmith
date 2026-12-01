import {
  buildSheetAnalysis,
  fromStoredSheetAnalysis,
  isDifficultySheets,
  toStoredSheetAnalysis,
  type SheetAnalysis,
} from './sheet-scroll'
import {
  DIFFICULTY_COUNT,
  buildDifficultyLevels,
  fromStoredLevels,
  isDifficultyLevels,
  toStoredLevels,
} from './theory'
import type { DifficultyLevels, DifficultySheets, NoteEvent, RawNote } from './types'

export type PreparedLevel = {
  notes: NoteEvent[]
  sheet: SheetAnalysis
}

/** Build note arrangements + sheet analysis for every difficulty (creation time). */
export function buildPreparedLevels(raw: RawNote[]): PreparedLevel[] {
  const noteLevels = buildDifficultyLevels(raw)
  return noteLevels.map((notes) => ({
    notes,
    sheet: buildSheetAnalysis(notes),
  }))
}

export function preparedFromStored(
  levels: DifficultyLevels,
  sheets: DifficultySheets,
): PreparedLevel[] {
  const notes = fromStoredLevels(levels)
  return notes.map((levelNotes, index) => ({
    notes: levelNotes,
    sheet: fromStoredSheetAnalysis(sheets[index] ?? buildSheetAnalysis(levelNotes)),
  }))
}

export function toStoredSheets(levels: PreparedLevel[]): DifficultySheets {
  return levels.map((level) => toStoredSheetAnalysis(level.sheet))
}

export function toStoredNoteLevels(levels: PreparedLevel[]): DifficultyLevels {
  return toStoredLevels(levels.map((level) => level.notes))
}

export function hasPreparedSheets(sheets: unknown): sheets is DifficultySheets {
  return isDifficultySheets(sheets)
}

export function ensurePreparedLevels(
  raw: RawNote[],
  levels: unknown,
  sheets: unknown,
): { prepared: PreparedLevel[]; upgrade: boolean } {
  if (isDifficultyLevels(levels) && isDifficultySheets(sheets)) {
    return { prepared: preparedFromStored(levels, sheets), upgrade: false }
  }
  if (isDifficultyLevels(levels)) {
    const notes = fromStoredLevels(levels)
    return {
      prepared: notes.map((levelNotes) => ({
        notes: levelNotes,
        sheet: buildSheetAnalysis(levelNotes),
      })),
      upgrade: true,
    }
  }
  return { prepared: buildPreparedLevels(raw), upgrade: true }
}

export function cloneStoredSheets(sheets: DifficultySheets | undefined): DifficultySheets | undefined {
  if (!sheets || sheets.length !== DIFFICULTY_COUNT) return undefined
  return JSON.parse(JSON.stringify(sheets)) as DifficultySheets
}
