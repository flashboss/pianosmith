import { transcribeSamples, type TranscribeWorkerIn, type TranscribeWorkerOut } from './transcribe-core'

declare const self: DedicatedWorkerGlobalScope

let activeId: number | null = null

self.onmessage = (event: MessageEvent<TranscribeWorkerIn>) => {
  const message = event.data
  if (message.type === 'cancel') {
    if (activeId === message.id) activeId = null
    return
  }
  if (message.type !== 'run') return

  const { id, samples, modelUrl, forceCpu } = message
  activeId = id

  void (async () => {
    try {
      const result = await transcribeSamples(
        samples,
        modelUrl,
        (phase, ratio) => {
          if (activeId !== id) return
          const out: TranscribeWorkerOut = { type: 'progress', id, phase, ratio }
          self.postMessage(out)
        },
        {
          forceCpu,
          onHeartbeat: (chunks) => {
            if (activeId !== id) return
            const out: TranscribeWorkerOut = { type: 'heartbeat', id, chunks }
            self.postMessage(out)
          },
        },
      )
      if (activeId !== id) return
      const out: TranscribeWorkerOut = {
        type: 'done',
        id,
        notes: result.notes,
        backend: result.backend,
      }
      self.postMessage(out)
    } catch (error) {
      if (activeId !== id) return
      const out: TranscribeWorkerOut = {
        type: 'error',
        id,
        message: error instanceof Error ? error.message : String(error),
      }
      self.postMessage(out)
    } finally {
      if (activeId === id) activeId = null
    }
  })()
}
