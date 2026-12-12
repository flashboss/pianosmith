import type { RawNote } from './types'

export type TfBackend = 'webgl' | 'cpu'

export type ProgressPhase = 'loadModel' | 'transcribing' | 'rebuildScore'

export type TranscribeWorkerIn =
  | { type: 'run'; id: number; samples: Float32Array; modelUrl: string; forceCpu?: boolean }
  | { type: 'cancel'; id: number }

export type TranscribeWorkerOut =
  | { type: 'progress'; id: number; phase: ProgressPhase; ratio: number | null }
  /** Lightweight pulse so the main thread can detect a WebGL evaluateModel hang. */
  | { type: 'heartbeat'; id: number; chunks: number }
  | { type: 'done'; id: number; notes: RawNote[]; backend: string }
  | { type: 'error'; id: number; message: string }

export function isLikelyWebGlFailure(error: unknown): boolean {
  const msg = String((error as { message?: string })?.message || error || '').toLowerCase()
  return (
    msg.includes('fragment shader') ||
    msg.includes('vertex shader') ||
    msg.includes('failed to compile') ||
    msg.includes('shader') ||
    msg.includes('webgl') ||
    msg.includes('gl_invalid') ||
    msg.includes('context lost')
  )
}

export async function setTfBackend(preferred: TfBackend, forceCpu = false): Promise<TfBackend> {
  const tf = await import('@tensorflow/tfjs')
  const order: TfBackend[] = preferred === 'cpu' || forceCpu ? ['cpu'] : ['webgl', 'cpu']
  let lastError: unknown
  for (const backend of order) {
    try {
      await tf.setBackend(backend)
      await tf.ready()
      if (tf.getBackend() === backend) return backend
    } catch (error) {
      lastError = error
    }
  }
  throw lastError instanceof Error ? lastError : new Error('No TensorFlow.js backend available')
}

export function appendRows(target: number[][], chunk: number[][]) {
  for (let i = 0; i < chunk.length; i++) target.push(chunk[i])
}

export async function runBasicPitch(
  basicPitch: import('@spotify/basic-pitch').BasicPitch,
  mono: AudioBuffer | Float32Array,
  onPercent: (percent: number) => void,
  onHeartbeat?: (chunks: number) => void,
): Promise<{ frames: number[][]; onsets: number[][] }> {
  const frames: number[][] = []
  const onsets: number[][] = []
  let lastPosted = -1
  let chunks = 0
  onHeartbeat?.(0)
  const beat = setInterval(() => onHeartbeat?.(chunks), 2000)
  try {
    await basicPitch.evaluateModel(
      mono,
      (frameChunk, onsetChunk) => {
        appendRows(frames, frameChunk)
        appendRows(onsets, onsetChunk)
        chunks += 1
        if (chunks === 1 || chunks % 8 === 0) onHeartbeat?.(chunks)
      },
      (percent) => {
        const bucket = Math.floor(percent * 40)
        if (bucket === lastPosted && percent < 1) return
        lastPosted = bucket
        onPercent(percent)
      },
    )
  } finally {
    clearInterval(beat)
  }
  return { frames, onsets }
}

export function notesFromFrames(
  frames: number[][],
  onsets: number[][],
  noteFramesToTime: (events: ReturnType<typeof import('@spotify/basic-pitch').outputToNotesPoly>) => Array<{
    startTimeSeconds: number
    durationSeconds: number
    pitchMidi: number
    amplitude: number
  }>,
  outputToNotesPoly: typeof import('@spotify/basic-pitch').outputToNotesPoly,
): RawNote[] {
  if (frames.length === 0) return []
  const events = outputToNotesPoly(frames, onsets, 0.34, 0.28, 5)
  const timed = noteFramesToTime(events)
  const notes: RawNote[] = []
  for (const event of timed) {
    let start = event.startTimeSeconds
    let duration = event.durationSeconds
    if (start < 0) {
      duration += start
      start = 0
    }
    if (duration < 0.045) continue
    if (event.pitchMidi < 21 || event.pitchMidi > 108) continue
    notes.push({
      midi: event.pitchMidi,
      start,
      end: start + duration,
      velocity: Math.max(0.2, Math.min(1, event.amplitude || 0.7)),
    })
  }
  return notes
}

export async function transcribeSamples(
  samples: Float32Array,
  modelUrl: string,
  onPhase: (phase: ProgressPhase, ratio: number | null) => void,
  options: { forceCpu?: boolean; onHeartbeat?: (chunks: number) => void } = {},
): Promise<{ notes: RawNote[]; backend: TfBackend }> {
  let forceCpu = Boolean(options.forceCpu)
  const { BasicPitch, noteFramesToTime, outputToNotesPoly } = await import('@spotify/basic-pitch')

  const load = async (preferred: TfBackend) => {
    onPhase('loadModel', null)
    const backend = await setTfBackend(preferred, forceCpu)
    const basicPitch = new BasicPitch(modelUrl)
    return { basicPitch, backend }
  }

  let { basicPitch, backend } = await load(forceCpu ? 'cpu' : 'webgl')

  try {
    onPhase('transcribing', null)
    const { frames, onsets } = await runBasicPitch(
      basicPitch,
      samples,
      (percent) => onPhase('transcribing', percent <= 0 ? null : percent),
      options.onHeartbeat,
    )
    onPhase('rebuildScore', null)
    const notes = notesFromFrames(frames, onsets, noteFramesToTime, outputToNotesPoly)
    onPhase('rebuildScore', 1)
    return { notes, backend }
  } catch (error) {
    if (forceCpu || backend === 'cpu' || !isLikelyWebGlFailure(error)) throw error
    console.warn('Basic Pitch WebGL failed; retrying on CPU.', error)
    forceCpu = true
    ;({ basicPitch, backend } = await load('cpu'))
    onPhase('transcribing', null)
    const { frames, onsets } = await runBasicPitch(
      basicPitch,
      samples,
      (percent) => onPhase('transcribing', percent <= 0 ? null : percent),
      options.onHeartbeat,
    )
    onPhase('rebuildScore', null)
    const notes = notesFromFrames(frames, onsets, noteFramesToTime, outputToNotesPoly)
    onPhase('rebuildScore', 1)
    return { notes, backend }
  }
}
