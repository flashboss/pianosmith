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
  /** Null until first use — building 11 sheet analyses up front froze song open. */
  sheet: SheetAnalysis | null
}

/** Ensure sheet analysis exists for this level (mutates pack). */
export function ensureLevelSheet(pack: PreparedLevel): SheetAnalysis {
  if (!pack.sheet) pack.sheet = buildSheetAnalysis(pack.notes)
  return pack.sheet
}

/** Build note arrangements; sheet analysis is deferred until ensureLevelSheet. */
export function buildPreparedLevels(raw: RawNote[]): PreparedLevel[] {
  return buildDifficultyLevels(raw).map((notes) => ({
    notes,
    sheet: null,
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
  return levels.map((level) => toStoredSheetAnalysis(ensureLevelSheet(level)))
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
    // Sheets missing: defer analysis — only the active difficulty is built on apply.
    return {
      prepared: notes.map((levelNotes) => ({
        notes: levelNotes,
        sheet: null,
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
