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
/** After a WebGL hang/failure inside the worker, prefer CPU for later jobs. */
let preferCpu = false

/** No Basic Pitch chunks after evaluateModel start → WebGL is wedged. */
const PITCH_STALL_MS = 15_000
const PITCH_STALL = 'PITCH_STALL'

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

function killWorker(w: Worker) {
  try {
    w.terminate()
  } catch {
    /* ignore */
  }
  if (worker === w) worker = null
}

function getWorker(): Worker | null {
  if (workerBroken || typeof Worker === 'undefined') return null
  if (worker) return worker
  try {
    worker = new Worker(new URL('./transcribe.worker.ts', import.meta.url), { type: 'module' })
    worker.addEventListener('error', () => {
      workerBroken = true
      if (worker) killWorker(worker)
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
  signal: AbortSignal | undefined,
  forceCpu: boolean,
): Promise<RawNote[]> {
  const w = getWorker()
  if (!w) return Promise.reject(new Error('WORKER_UNAVAILABLE'))

  const id = nextJobId++
  // Keep `samples` intact for retries — only transfer this copy.
  const copy = samples.slice()

  return new Promise<RawNote[]>((resolve, reject) => {
    let settled = false
    let chunksSeen = 0
    let evaluateStartedAt: number | null = null
    let stallTimer: number | null = null

    const settle = (fn: () => void) => {
      if (settled) return
      settled = true
      if (stallTimer != null) window.clearInterval(stallTimer)
      cleanup()
      fn()
    }

    const failStall = () => {
      // Do not mark workerBroken — WebGL hang is recoverable with a fresh CPU worker.
      killWorker(w)
      settle(() => reject(new Error(PITCH_STALL)))
    }

    const checkStall = () => {
      if (
        !forceCpu &&
        evaluateStartedAt != null &&
        chunksSeen === 0 &&
        performance.now() - evaluateStartedAt >= PITCH_STALL_MS
      ) {
        failStall()
      }
    }

    const onAbort = () => {
      settle(() => {
        killWorker(w)
        reject(new DOMException('Aborted', 'AbortError'))
      })
    }

    const onMessage = (event: MessageEvent<TranscribeWorkerOut>) => {
      const message = event.data
      if (!message || message.id !== id) return
      if (message.type === 'heartbeat') {
        if (evaluateStartedAt == null) evaluateStartedAt = performance.now()
        chunksSeen = Math.max(chunksSeen, message.chunks)
        checkStall()
        return
      }
      if (message.type === 'progress') {
        if (message.phase === 'transcribing' && evaluateStartedAt == null) {
          evaluateStartedAt = performance.now()
        }
        onProgress(phaseLabel(message.phase), message.ratio)
        checkStall()
        return
      }
      if (message.type === 'done') {
        if (message.backend === 'cpu') preferCpu = true
        settle(() => resolve(message.notes))
        return
      }
      if (message.type === 'error') {
        settle(() => reject(new Error(message.message)))
      }
    }

    // Without this, a worker crash left the UI forever on "Trascrivo le note…".
    const onWorkerDead = () => {
      workerBroken = true
      if (worker === w) worker = null
      settle(() => reject(new Error('WORKER_UNAVAILABLE')))
    }

    const cleanup = () => {
      w.removeEventListener('message', onMessage)
      w.removeEventListener('error', onWorkerDead)
      w.removeEventListener('messageerror', onWorkerDead)
      signal?.removeEventListener('abort', onAbort)
    }

    if (signal?.aborted) {
      onAbort()
      return
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    w.addEventListener('message', onMessage)
    w.addEventListener('error', onWorkerDead)
    w.addEventListener('messageerror', onWorkerDead)
    stallTimer = window.setInterval(checkStall, 1000)

    onProgress(t('loadModel'), null)
    const payload: TranscribeWorkerIn = {
      type: 'run',
      id,
      samples: copy,
      modelUrl: modelUrl(),
      forceCpu,
    }
    try {
      w.postMessage(payload, [copy.buffer])
    } catch (error) {
      settle(() => reject(error instanceof Error ? error : new Error(String(error))))
    }
  })
}

async function transcribeOnMain(
  samples: Float32Array,
  onProgress: (label: string, ratio: number | null) => void,
  forceCpu: boolean,
): Promise<RawNote[]> {
  const result = await transcribeSamples(
    samples,
    modelUrl(),
    (phase, ratio) => onProgress(phaseLabel(phase), ratio),
    { forceCpu },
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

  const runWorker = (forceCpu: boolean) => {
    if (!getWorker()) return null
    return transcribeInWorker(samples, onProgress, signal, forceCpu)
  }

  try {
    const first = runWorker(preferCpu)
    if (!first) return transcribeOnMain(samples, onProgress, preferCpu)
    return await first
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error

    // WebGL accepted the backend then froze inside evaluateModel (chunks stayed 0).
    if (error instanceof Error && error.message === PITCH_STALL) {
      preferCpu = true
      workerBroken = false
      onProgress(t('transcribing'), null)
      try {
        const retry = runWorker(true)
        if (retry) return await retry
      } catch (retryError) {
        if (retryError instanceof DOMException && retryError.name === 'AbortError') throw retryError
      }
      return transcribeOnMain(samples, onProgress, true)
    }

    if (error instanceof Error && error.message === 'WORKER_UNAVAILABLE') {
      return transcribeOnMain(samples, onProgress, preferCpu)
    }
    throw error
  }
}
