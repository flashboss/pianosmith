import { t } from './i18n'
import type { RawNote } from './types'

/** Basic Pitch annotation rate (22050 / 256) — matches @spotify/basic-pitch. */
const BP_SAMPLE_RATE = 22050
const BP_FFT_HOP = 256
const BP_FPS = Math.floor(BP_SAMPLE_RATE / BP_FFT_HOP)
const BP_WINDOW_LENGTH = 2
const BP_ANNOT_N_FRAMES = BP_FPS * BP_WINDOW_LENGTH
const BP_AUDIO_N_SAMPLES = BP_SAMPLE_RATE * BP_WINDOW_LENGTH - BP_FFT_HOP
const BP_WINDOW_OFFSET =
  (BP_FFT_HOP / BP_SAMPLE_RATE) * (BP_ANNOT_N_FRAMES - BP_AUDIO_N_SAMPLES / BP_FFT_HOP) + 0.0018
const MIDI_OFFSET = 21

function modelFrameToTime(frame: number): number {
  return (frame * BP_FFT_HOP) / BP_SAMPLE_RATE - BP_WINDOW_OFFSET * Math.floor(frame / BP_ANNOT_N_FRAMES)
}

let modelPromise: Promise<import('@spotify/basic-pitch').BasicPitch> | null = null

async function loadModel() {
  if (!modelPromise) {
    modelPromise = (async () => {
      const tf = await import('@tensorflow/tfjs')
      try {
        await tf.setBackend('webgl')
      } catch {
        await tf.setBackend('cpu')
      }
      await tf.ready()
      const { BasicPitch } = await import('@spotify/basic-pitch')
      const url = new URL(`${import.meta.env.BASE_URL}model/model.json`, window.location.href).toString()
      return new BasicPitch(url)
    })()
  }
  return modelPromise
}

async function toModelBuffer(buffer: AudioBuffer): Promise<AudioBuffer> {
  const length = Math.max(1, Math.ceil(buffer.duration * 22050))
  const offline = new OfflineAudioContext(1, length, 22050)
  const source = offline.createBufferSource()
  source.buffer = buffer
  source.connect(offline.destination)
  source.start(0)
  return offline.startRendering()
}

/** Onset strength: model onset plus frame energy rise (re-strike cue). */
function onsetStrength(onsets: number[][], frames: number[][], f: number, freqIdx: number): number {
  const onset = onsets[f]?.[freqIdx] ?? 0
  const frame = frames[f]?.[freqIdx] ?? 0
  const prev = frames[f - 1]?.[freqIdx] ?? frame
  const rise = Math.max(0, frame - prev)
  return Math.max(onset, onset * 0.65 + rise * 0.9)
}

/**
 * Split sustains where this pitch shows a real re-strike peak (onset / energy rise).
 * Threshold is relative to the note's own peak activity — no blind chopping.
 */
function splitLongNotesOnOnsets(
  notes: RawNote[],
  onsets: number[][],
  frames: number[][],
  frameToTime: (frame: number) => number,
): RawNote[] {
  const MIN_NOTE_DUR = 0.1
  const EDGE_SEC = 0.035
  const MIN_SEG = 0.035
  const MIN_PEAK_GAP_FRAMES = Math.max(3, Math.round(0.055 * BP_FPS))
  const out: RawNote[] = []

  for (const note of notes) {
    const freqIdx = note.midi - MIDI_OFFSET
    const dur = note.end - note.start
    if (freqIdx < 0 || freqIdx > 87 || dur < MIN_NOTE_DUR || onsets.length === 0) {
      out.push(note)
      continue
    }

    const startF = Math.max(1, Math.floor(note.start * BP_FPS))
    const endF = Math.min(onsets.length - 2, Math.ceil(note.end * BP_FPS))
    const edge = Math.max(2, Math.round(EDGE_SEC * BP_FPS))
    if (endF - startF < edge * 2 + 2) {
      out.push(note)
      continue
    }

    let localMax = 0
    for (let f = startF; f <= endF; f++) {
      localMax = Math.max(localMax, onsetStrength(onsets, frames, f, freqIdx))
    }
    // Need a visible re-strike cue inside this sustain; skip flat energy.
    if (localMax < 0.22) {
      out.push(note)
      continue
    }
    const peakThresh = Math.max(0.24, localMax * 0.48)

    const peaks: number[] = []
    for (let f = startF + edge; f <= endF - edge; f++) {
      const v = onsetStrength(onsets, frames, f, freqIdx)
      if (v < peakThresh) continue
      const prev = onsetStrength(onsets, frames, f - 1, freqIdx)
      const next = onsetStrength(onsets, frames, f + 1, freqIdx)
      if (v < prev || v < next) continue
      if (peaks.length && f - peaks[peaks.length - 1] < MIN_PEAK_GAP_FRAMES) {
        const last = peaks[peaks.length - 1]
        if (v > onsetStrength(onsets, frames, last, freqIdx)) peaks[peaks.length - 1] = f
        continue
      }
      peaks.push(f)
    }

    if (peaks.length === 0) {
      out.push(note)
      continue
    }

    let cursor = note.start
    for (const peak of peaks) {
      const t = frameToTime(peak)
      if (t < cursor + MIN_SEG || t > note.end - MIN_SEG) continue
      out.push({
        midi: note.midi,
        start: cursor,
        end: Math.max(cursor + MIN_SEG, t - 0.006),
        velocity: note.velocity,
      })
      cursor = t
    }
    if (note.end - cursor >= MIN_SEG) {
      out.push({
        midi: note.midi,
        start: cursor,
        end: note.end,
        velocity: note.velocity,
      })
    } else if (out.length && out[out.length - 1].midi === note.midi) {
      out[out.length - 1].end = note.end
    }
  }

  return out
}

export async function transcribeAudio(
  buffer: AudioBuffer,
  onProgress: (label: string, ratio: number | null) => void,
): Promise<RawNote[]> {
  onProgress(t('loadModel'), null)
  const basicPitch = await loadModel()
  onProgress(t('prepareAudio'), 0.02)
  const mono = await toModelBuffer(buffer)
  const { noteFramesToTime, outputToNotesPoly } = await import('@spotify/basic-pitch')

  const frames: number[][] = []
  const onsets: number[][] = []

  await basicPitch.evaluateModel(
    mono,
    (frameChunk, onsetChunk) => {
      frames.push(...frameChunk)
      onsets.push(...onsetChunk)
    },
    (percent) => {
      onProgress(t('transcribing'), percent)
    },
  )

  onProgress(t('rebuildScore'), 1)
  if (frames.length === 0) return []

  // Favor shorter notes / more onsets; energyTolerance 5 ends sustains sooner.
  const events = outputToNotesPoly(frames, onsets, 0.24, 0.38, 3, true, null, null, true, 5)
  const timed = noteFramesToTime(events)
  const notes: RawNote[] = []
  for (const event of timed) {
    let start = event.startTimeSeconds
    let duration = event.durationSeconds
    if (start < 0) {
      duration += start
      start = 0
    }
    if (duration < 0.028) continue
    if (event.pitchMidi < 21 || event.pitchMidi > 108) continue
    notes.push({
      midi: event.pitchMidi,
      start,
      end: start + duration,
      velocity: Math.max(0.2, Math.min(1, event.amplitude || 0.7)),
    })
  }

  // Cut glued sustains at relative onset / energy-rise peaks on that pitch.
  return splitLongNotesOnOnsets(notes, onsets, frames, modelFrameToTime)
}
