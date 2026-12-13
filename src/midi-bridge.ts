import { serverBase } from './api'

export type BridgeRole = 'tv' | 'phone'
export type BridgeMidiHandler = (midi: number, on: boolean, velocity: number) => void
export type BridgeStatus = 'listen' | 'ready' | 'error' | 'peer' | 'peer-gone'

function wsOrHttpBase(): string {
  return serverBase().replace(/\/$/, '')
}

function sseUrl(room: string) {
  return `${wsOrHttpBase()}/api/midi/${encodeURIComponent(room)}/stream`
}

function postUrl(room: string) {
  return `${wsOrHttpBase()}/api/midi/${encodeURIComponent(room)}`
}

function keepAliveUrl(room: string) {
  return `${wsOrHttpBase()}/api/midi/${encodeURIComponent(room)}/keepalive`
}

function roomStatusUrl(room: string) {
  return `${wsOrHttpBase()}/api/midi/${encodeURIComponent(room)}`
}

/** TV listens for notes; phone publishes local Web MIDI to the room. */
export class MidiBridge {
  private source: EventSource | null = null
  private room = ''
  private onMidi: BridgeMidiHandler | null = null
  private onStatus: ((text: BridgeStatus) => void) | null = null
  private keepAliveTimer = 0
  private reconnectTimer = 0
  private wantListen = false
  private lastPingAt = 0
  private keepAliveRole: 'display' | 'keyboard' | null = null
  private keyboardOnline: boolean | null = null
  listening = false

  setHandlers(onMidi: BridgeMidiHandler | null, onStatus: ((text: BridgeStatus) => void) | null = null) {
    this.onMidi = onMidi
    this.onStatus = onStatus
  }

  get code() {
    return this.room
  }

  async createRoom(): Promise<string> {
    const response = await fetch(`${wsOrHttpBase()}/api/midi/room`, { method: 'POST' })
    if (!response.ok) throw new Error('room')
    const body = (await response.json()) as { code?: string }
    if (!body.code) throw new Error('room')
    this.room = body.code
    return this.room
  }

  /** Phone: attach to an existing TV room (send-only, no SSE). */
  joinRoom(room: string) {
    this.stop(false)
    this.room = room.trim().toUpperCase()
    this.keepAliveRole = 'keyboard'
    this.startKeepAlive()
  }

  /** TV: listen for notes from the phone. */
  listen(room: string) {
    this.stopStream()
    this.room = room.trim().toUpperCase()
    if (this.room.length < 4) return
    this.wantListen = true
    this.keepAliveRole = 'display'
    this.keyboardOnline = null
    this.openStream()
    this.startKeepAlive()
  }

  private notePublisher(online: boolean) {
    if (this.keyboardOnline === online) return
    this.keyboardOnline = online
    this.onStatus?.(online ? 'peer' : 'peer-gone')
  }

  private openStream() {
    if (!this.wantListen || !this.room) return
    this.stopStream(false)
    const source = new EventSource(sseUrl(this.room))
    this.source = source
    this.listening = true
    this.onStatus?.('listen')
    source.addEventListener('hello', (event) => {
      this.onStatus?.('ready')
      try {
        const data = JSON.parse((event as MessageEvent).data) as { keyboard?: boolean }
        if (typeof data.keyboard === 'boolean') this.notePublisher(data.keyboard)
      } catch {
        /* ignore */
      }
    })
    source.addEventListener('ping', (event) => {
      this.lastPingAt = Date.now()
      try {
        const data = JSON.parse((event as MessageEvent).data) as { keyboard?: boolean }
        if (typeof data.keyboard === 'boolean') this.notePublisher(data.keyboard)
      } catch {
        /* ignore */
      }
    })
    source.addEventListener('publisher', (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as { online?: boolean }
        this.notePublisher(Boolean(data.online))
      } catch {
        /* ignore */
      }
    })
    source.addEventListener('midi', (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as { t?: string; n?: number; v?: number }
        if (typeof data.n !== 'number') return
        this.notePublisher(true)
        this.onMidi?.(data.n, data.t !== 'off', data.v ?? 100)
      } catch {
        /* ignore */
      }
    })
    source.onerror = () => {
      this.onStatus?.('error')
      this.scheduleReconnect()
    }
  }

  private scheduleReconnect() {
    if (!this.wantListen || this.reconnectTimer) return
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = 0
      if (!this.wantListen) return
      this.openStream()
    }, 2000)
  }

  private startKeepAlive() {
    this.stopKeepAlive()
    if (!this.room || !this.keepAliveRole) return
    const beat = (leave = false) => {
      if (!this.room || !this.keepAliveRole) return
      const body: { role: string; leave?: boolean } = { role: this.keepAliveRole }
      if (leave) body.leave = true
      void fetch(keepAliveUrl(this.room), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        keepalive: true,
      }).catch(() => undefined)
      // Host: if SSE went quiet, force a reconnect even when EventSource is sticky-broken.
      if (this.wantListen && this.lastPingAt && Date.now() - this.lastPingAt > 25_000) {
        this.scheduleReconnect()
      }
    }
    beat()
    this.keepAliveTimer = window.setInterval(() => beat(false), 12_000)
  }

  private stopKeepAlive(leave = false) {
    if (leave && this.room && this.keepAliveRole === 'keyboard') {
      void fetch(keepAliveUrl(this.room), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'keyboard', leave: true }),
        keepalive: true,
      }).catch(() => undefined)
    }
    if (this.keepAliveTimer) {
      window.clearInterval(this.keepAliveTimer)
      this.keepAliveTimer = 0
    }
  }

  private stopStream(clearWant = true) {
    if (clearWant) this.wantListen = false
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer)
      this.reconnectTimer = 0
    }
    this.source?.close()
    this.source = null
    this.listening = false
  }

  async send(midi: number, on: boolean, velocity = 100) {
    if (!this.room) return
    try {
      const response = await fetch(postUrl(this.room), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ t: on ? 'on' : 'off', n: midi, v: velocity }),
        keepalive: true,
      })
      if (response.status === 503) this.onStatus?.('error')
    } catch {
      /* ignore */
    }
  }

  /** Optional probe used by UI diagnostics. */
  async listeners(): Promise<number | null> {
    if (!this.room) return null
    try {
      const response = await fetch(roomStatusUrl(this.room))
      if (!response.ok) return null
      const body = (await response.json()) as { listeners?: number }
      return typeof body.listeners === 'number' ? body.listeners : null
    } catch {
      return null
    }
  }

  stop(sendLeave = true) {
    this.stopKeepAlive(sendLeave)
    this.stopStream(true)
    this.lastPingAt = 0
    this.keepAliveRole = null
    this.keyboardOnline = null
    this.room = ''
  }
}
