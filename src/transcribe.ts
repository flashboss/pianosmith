import { t } from './i18n'
import type { RawNote } from './types'
import {
  transcribeSamples,
  type ProgressPhase,
  type TranscribeWorkerIn,
  type TranscribeWorkerOut,
} from './transcribe-core'

let worker: Worker | null = null
let workerBroken = false
let nextJobId = 1
/** After a WebGL failure inside the worker, prefer CPU for later jobs. */
let preferCpu = false

function modelUrl(): string {
  return new URL(`${import.meta.env.BASE_URL}model/model.json`, self.location.href).toString()
}

function phaseLabel(phase: ProgressPhase): string {
  return t(phase)
}

async function toMonoSamples(buffer: AudioBuffer): Promise<Float32Array> {
  const length = Math.max(1, Math.ceil(buffer.duration * 22050))
  const offline = new OfflineAudioContext(1, length, 22050)
  const source = offline.createBufferSource()
  source.buffer = buffer
  source.connect(offline.destination)
  source.start(0)
  const rendered = await offline.startRendering()
  // Copy so the buffer backing store can be transferred to the worker.
  return rendered.getChannelData(0).slice()
}

function getWorker(): Worker | null {
  if (workerBroken || typeof Worker === 'undefined') return null
  if (worker) return worker
  try {
    worker = new Worker(new URL('./transcribe.worker.ts', import.meta.url), { type: 'module' })
    worker.addEventListener('error', () => {
      workerBroken = true
      try {
        worker?.terminate()
      } catch {
        /* ignore */
      }
      worker = null
    })
    return worker
  } catch {
    workerBroken = true
    worker = null
    return null
  }
}

function transcribeInWorker(
  samples: Float32Array,
  onProgress: (label: string, ratio: number | null) => void,
  signal?: AbortSignal,
): Promise<RawNote[]> {
  const w = getWorker()
  if (!w) return Promise.reject(new Error('WORKER_UNAVAILABLE'))

  const id = nextJobId++
  const copy = samples.slice()

  return new Promise<RawNote[]>((resolve, reject) => {
    const onAbort = () => {
      cleanup()
      // Terminate so heavy TF.js work stops; a fresh worker is created on the next job.
      try {
        w.terminate()
      } catch {
        /* ignore */
      }
      if (worker === w) worker = null
      reject(new DOMException('Aborted', 'AbortError'))
    }

    const onMessage = (event: MessageEvent<TranscribeWorkerOut>) => {
      const message = event.data
      if (!message || message.id !== id) return
      if (message.type === 'progress') {
        onProgress(phaseLabel(message.phase), message.ratio)
        return
      }
      if (message.type === 'done') {
        if (message.backend === 'cpu') preferCpu = true
        cleanup()
        resolve(message.notes)
        return
      }
      if (message.type === 'error') {
        cleanup()
        reject(new Error(message.message))
      }
    }

    const cleanup = () => {
      w.removeEventListener('message', onMessage)
      signal?.removeEventListener('abort', onAbort)
    }

    if (signal?.aborted) {
      onAbort()
      return
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    w.addEventListener('message', onMessage)

    onProgress(t('loadModel'), null)
    const payload: TranscribeWorkerIn = {
      type: 'run',
      id,
      samples: copy,
      modelUrl: modelUrl(),
      forceCpu: preferCpu,
    }
    w.postMessage(payload, [copy.buffer])
  })
}

async function transcribeOnMain(
  samples: Float32Array,
  onProgress: (label: string, ratio: number | null) => void,
): Promise<RawNote[]> {
  const result = await transcribeSamples(
    samples,
    modelUrl(),
    (phase, ratio) => onProgress(phaseLabel(phase), ratio),
    { forceCpu: preferCpu },
  )
  if (result.backend === 'cpu') preferCpu = true
  return result.notes
}

export async function transcribeAudio(
  buffer: AudioBuffer,
  onProgress: (label: string, ratio: number | null) => void,
  signal?: AbortSignal,
): Promise<RawNote[]> {
  onProgress(t('prepareAudio'), 0.02)
  const samples = await toMonoSamples(buffer)
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')

  if (!getWorker()) {
    return transcribeOnMain(samples, onProgress)
  }

  try {
    return await transcribeInWorker(samples, onProgress, signal)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    if (error instanceof Error && error.message === 'WORKER_UNAVAILABLE') {
      return transcribeOnMain(samples, onProgress)
    }
    // Real model/transcription failure — do not redo on the main thread.
    throw error
  }
}
