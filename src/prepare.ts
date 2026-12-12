import {
  buildSheetAnalysis,
  fromStoredSheetAnalysis,
  isDifficultySheets,
  toStoredSheetAnalysis,
  type SheetAnalysis,
} from './sheet-scroll'
import {
  DIFFICULTY_COUNT,
  fromStoredLevels,
  isDifficultyLevels,
  prepareNotes,
  simplifyByDifficulty,
  toStoredLevels,
} from './theory'
import type { DifficultyLevels, DifficultySheets, NoteEvent, RawNote } from './types'

export type PreparedLevel = {
  notes: NoteEvent[]
  /** Null until first use — building 11 sheet analyses up front froze song open. */
  sheet: SheetAnalysis | null
  /**
   * When set, `notes` is still the full arrangement and must be thinned to this
   * difficulty before use. Avoids O(n²)×11 work right after transcription.
   */
  pendingSimplify?: number
}

/** Thin a pending pack in place (no-op if already materialized). */
export function materializeLevel(pack: PreparedLevel): void {
  if (pack.pendingSimplify == null) return
  const level = pack.pendingSimplify
  pack.notes = simplifyByDifficulty(pack.notes, level)
  delete pack.pendingSimplify
}

/** Ensure sheet analysis exists for this level (mutates pack). */
export function ensureLevelSheet(pack: PreparedLevel): SheetAnalysis {
  materializeLevel(pack)
  if (!pack.sheet) pack.sheet = buildSheetAnalysis(pack.notes)
  return pack.sheet
}

function packsFromFull(full: NoteEvent[]): PreparedLevel[] {
  const levels: PreparedLevel[] = new Array(DIFFICULTY_COUNT)
  for (let level = 0; level < DIFFICULTY_COUNT; level++) {
    if (level >= 10) {
      levels[level] = { notes: full, sheet: null }
    } else {
      levels[level] = { notes: full, sheet: null, pendingSimplify: level }
    }
  }
  return levels
}

/**
 * Build note packs without thinning every difficulty up front.
 * Level 10 is ready immediately; 0–9 materialize on first use.
 */
export function buildPreparedLevels(raw: RawNote[]): PreparedLevel[] {
  return packsFromFull(prepareNotes(raw))
}

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0)
  })
}

/**
 * Prepare after transcription/MIDI. Yields once so "Ricostruisco la partitura…"
 * can paint, then runs the optimized sync prepare on the main thread.
 *
 * A dedicated prepare worker was tried and could hang forever (song never
 * started). Sync prepare is fast enough after the sweep-line rewrite.
 */
export async function buildPreparedLevelsAsync(raw: RawNote[]): Promise<PreparedLevel[]> {
  await yieldToUi()
  return packsFromFull(prepareNotes(raw))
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

/** Materialize every pending difficulty, yielding between levels so the UI can breathe. */
export async function materializeAllLevels(levels: PreparedLevel[]): Promise<void> {
  for (const pack of levels) {
    if (pack.pendingSimplify == null) continue
    materializeLevel(pack)
    await yieldToUi()
  }
}

export async function toStoredSheetsAsync(levels: PreparedLevel[]): Promise<DifficultySheets> {
  await materializeAllLevels(levels)
  const sheets: DifficultySheets = []
  for (const level of levels) {
    sheets.push(toStoredSheetAnalysis(ensureLevelSheet(level)))
    await yieldToUi()
  }
  return sheets
}

export function toStoredSheets(levels: PreparedLevel[]): DifficultySheets {
  return levels.map((level) => toStoredSheetAnalysis(ensureLevelSheet(level)))
}

export function toStoredNoteLevels(levels: PreparedLevel[]): DifficultyLevels {
  for (const level of levels) materializeLevel(level)
  return toStoredLevels(levels.map((level) => level.notes))
}

/** Materialize levels with yields, then serialize — keeps playback smooth after open. */
export async function toStoredNoteLevelsAsync(levels: PreparedLevel[]): Promise<DifficultyLevels> {
  await materializeAllLevels(levels)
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
