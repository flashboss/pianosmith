import { t } from './i18n'
import type { RawNote } from './types'

type TfBackend = 'webgl' | 'cpu'

let modelPromise: Promise<import('@spotify/basic-pitch').BasicPitch> | null = null
let modelBackend: TfBackend | null = null
/** After a WebGL shader/runtime failure, stay on CPU for the rest of the session. */
let forceCpu = false

function isLikelyWebGlFailure(error: unknown): boolean {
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

async function setTfBackend(preferred: TfBackend): Promise<TfBackend> {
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

async function loadModel(preferred: TfBackend = 'webgl') {
  const want: TfBackend = forceCpu ? 'cpu' : preferred
  if (modelPromise && modelBackend === want) return modelPromise

  modelPromise = (async () => {
    modelBackend = await setTfBackend(want)
    const { BasicPitch } = await import('@spotify/basic-pitch')
    const url = new URL(`${import.meta.env.BASE_URL}model/model.json`, window.location.href).toString()
    return new BasicPitch(url)
  })()

  try {
    return await modelPromise
  } catch (error) {
    modelPromise = null
    modelBackend = null
    throw error
  }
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

async function runBasicPitch(
  basicPitch: import('@spotify/basic-pitch').BasicPitch,
  mono: AudioBuffer,
  onProgress: (label: string, ratio: number | null) => void,
): Promise<{ frames: number[][]; onsets: number[][] }> {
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
  return { frames, onsets }
}

function notesFromFrames(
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

export async function transcribeAudio(
  buffer: AudioBuffer,
  onProgress: (label: string, ratio: number | null) => void,
): Promise<RawNote[]> {
  onProgress(t('loadModel'), null)
  onProgress(t('prepareAudio'), 0.02)
  const mono = await toModelBuffer(buffer)
  const { noteFramesToTime, outputToNotesPoly } = await import('@spotify/basic-pitch')

  let basicPitch = await loadModel(forceCpu ? 'cpu' : 'webgl')

  try {
    const { frames, onsets } = await runBasicPitch(basicPitch, mono, onProgress)
    onProgress(t('rebuildScore'), 1)
    return notesFromFrames(frames, onsets, noteFramesToTime, outputToNotesPoly)
  } catch (error) {
    // WebGL often "succeeds" at setBackend, then dies on fragment shaders during evaluateModel.
    if (forceCpu || modelBackend === 'cpu' || !isLikelyWebGlFailure(error)) throw error

    console.warn('Basic Pitch WebGL failed; retrying on CPU.', error)
    forceCpu = true
    modelPromise = null
    modelBackend = null
    onProgress(t('loadModel'), null)
    basicPitch = await loadModel('cpu')
    const { frames, onsets } = await runBasicPitch(basicPitch, mono, onProgress)
    onProgress(t('rebuildScore'), 1)
    return notesFromFrames(frames, onsets, noteFramesToTime, outputToNotesPoly)
  }
}
