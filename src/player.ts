import { t } from './i18n'
import { LivePiano, notesDuration } from './piano'
import type { RawNote } from './types'

const MIN_LOOP = 0.35

export type SoundSource = 'original' | 'piano'

export class Player {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private bufferGain: GainNode | null = null
  private pianoGain: GainNode | null = null
  private streamDest: MediaStreamAudioDestinationNode | null = null
  private source: AudioBufferSourceNode | null = null
  private token = 0
  private startedAt = 0
  private offset = 0
  private live = new LivePiano()
  private scheduler = 0
  private transportWatch = 0
  private notes: RawNote[] = []
  /**
   * Original decoded audio when available. MIDI/demo use a virtual clock
   * (no full-length silent AudioBuffer — those allocations froze long songs).
   */
  buffer: AudioBuffer | null = null
  private originalBuffer: AudioBuffer | null = null
  /** Song length in seconds when there is no original audio buffer. */
  private virtualDuration = 0
  soundSource: SoundSource = 'piano'
  playing = false
  rate = 1
  muted = false
  loop = false
  /** Practice loop start (seconds). Null = beginning of song. */
  loopStart: number | null = null
  /** Practice loop end (seconds). Null = end of song. */
  loopEnd: number | null = null
  /** Freeze at each chord until those MIDI notes are held. */
  practiceWait = false
  /** True while transport is frozen waiting for the player. */
  practiceFrozen = false
  /** Midis currently required (empty when not waiting). */
  waitingMidis: number[] = []
  private heldMidis = new Set<number>()
  private practiceWatch = 0
  onChange: (() => void) | null = null

  private ensureGraph() {
    if (this.ctx) return
    const ctx = new AudioContext()
    const master = ctx.createGain()
    master.gain.value = this.muted ? 0 : 1
    const bufferGain = ctx.createGain()
    const pianoGain = ctx.createGain()
    bufferGain.connect(master)
    pianoGain.connect(master)
    const streamDest = ctx.createMediaStreamDestination()
    master.connect(ctx.destination)
    master.connect(streamDest)
    this.ctx = ctx
    this.master = master
    this.bufferGain = bufferGain
    this.pianoGain = pianoGain
    this.streamDest = streamDest
    this.applyRouteGains()
  }

  private applyRouteGains() {
    if (!this.bufferGain || !this.pianoGain) return
    const piano = this.soundSource === 'piano'
    this.bufferGain.gain.value = piano ? 0 : 1
    this.pianoGain.gain.value = piano ? 1 : 0
    if (!piano) this.live.stopAll()
  }

  private songToCtx = (songSeconds: number) => {
    if (!this.ctx) return 0
    return this.startedAt + (songSeconds - this.offset) / Math.max(0.05, this.rate)
  }

  private syncLive(playing = this.playing) {
    if (!this.ctx || !this.pianoGain || this.soundSource !== 'piano') {
      this.live.stopAll()
      return
    }
    this.live.seek(this.ctx, this.pianoGain, this.currentTime, this.songToCtx, playing)
  }

  private startScheduler() {
    this.stopScheduler()
    // Keep the audio lookahead topped up; 0.75s buffer tolerates main-thread stalls.
    this.scheduler = window.setInterval(() => {
      if (!this.playing || !this.ctx || !this.pianoGain || this.soundSource !== 'piano') return
      this.live.tick(this.ctx, this.pianoGain, this.currentTime, this.songToCtx, true)
    }, 50)
  }

  private stopScheduler() {
    if (this.scheduler) {
      window.clearInterval(this.scheduler)
      this.scheduler = 0
    }
  }

  private startTransportWatch(my: number) {
    this.stopTransportWatch()
    this.transportWatch = window.setInterval(() => {
      if (my !== this.token || !this.playing || this.practiceFrozen) return
      const end = this.loop ? this.effectiveLoopEnd() : this.duration
      if (this.currentTime < end - 0.02) return
      if (this.loop) {
        this.offset = this.effectiveLoopStart()
        this.playing = false
        void this.play()
        return
      }
      this.playing = false
      this.offset = this.duration
      this.stopScheduler()
      this.live.stopAll()
      this.stopTransportWatch()
      this.onChange?.()
    }, 40)
  }

  private stopTransportWatch() {
    if (this.transportWatch) {
      window.clearInterval(this.transportWatch)
      this.transportWatch = 0
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted
    this.ensureGraph()
    if (this.master) this.master.gain.value = muted ? 0 : 1
    this.onChange?.()
  }

  setLoop(loop: boolean) {
    this.loop = loop
    this.onChange?.()
  }

  setSoundSource(source: SoundSource) {
    this.soundSource = source
    this.ensureGraph()
    this.applyRouteGains()
    if (this.playing && source === 'piano') {
      this.syncLive(true)
      this.startScheduler()
    } else {
      this.stopScheduler()
      this.live.stopAll()
    }
    this.onChange?.()
  }

  /** Install transcribed notes for live piano (and timing when there is no original audio). */
  setNotes(notes: RawNote[]) {
    this.notes = notes
    this.live.setNotes(notes)
    this.ensureGraph()
    if (!this.originalBuffer) {
      this.virtualDuration = Math.max(1, notesDuration(notes))
      this.buffer = null
    }
    if (this.playing && this.soundSource === 'piano') this.syncLive(true)
  }

  clearNotes() {
    this.notes = []
    this.live.clear()
  }

  /** Set the original audio track (decoded). Pass null for MIDI/demo (virtual clock). */
  setOriginalBuffer(buffer: AudioBuffer | null) {
    this.ensureGraph()
    this.originalBuffer = buffer
    if (buffer) {
      this.buffer = buffer
      this.virtualDuration = buffer.duration
    } else {
      this.buffer = null
      this.virtualDuration = this.notes.length ? Math.max(1, notesDuration(this.notes)) : 0
    }
  }

  hasOriginal(): boolean {
    return Boolean(this.originalBuffer)
  }

  effectiveLoopStart(): number {
    if (this.loopStart == null) return 0
    return Math.max(0, Math.min(this.loopStart, Math.max(0, this.duration - MIN_LOOP)))
  }

  effectiveLoopEnd(): number {
    const start = this.effectiveLoopStart()
    const fallBack = this.duration
    if (this.loopEnd == null) return Math.max(start + MIN_LOOP, fallBack)
    return Math.max(start + MIN_LOOP, Math.min(this.loopEnd, fallBack))
  }

  hasLoopRange(): boolean {
    return this.loopStart != null || this.loopEnd != null
  }

  setLoopStart(time: number | null) {
    if (time == null) {
      this.loopStart = null
    } else {
      const end = this.loopEnd ?? this.duration
      this.loopStart = Math.max(0, Math.min(time, Math.max(0, end - MIN_LOOP)))
    }
    this.onChange?.()
  }

  setLoopEnd(time: number | null) {
    if (time == null) {
      this.loopEnd = null
    } else {
      const start = this.loopStart ?? 0
      this.loopEnd = Math.max(start + MIN_LOOP, Math.min(time, this.duration))
    }
    this.onChange?.()
  }

  clearLoopRange() {
    this.loopStart = null
    this.loopEnd = null
    this.onChange?.()
  }

  async resume() {
    this.ensureGraph()
    if (this.ctx && this.ctx.state === 'suspended') await this.ctx.resume()
  }

  get currentTime(): number {
    if (!this.playing || !this.ctx || this.practiceFrozen) return this.offset
    return this.offset + (this.ctx.currentTime - this.startedAt) * this.rate
  }

  setPracticeWait(on: boolean) {
    this.practiceWait = on
    if (!on) this.clearPracticeGate(true)
    else if (this.playing) this.startPracticeWatch()
    this.onChange?.()
  }

  /** Local or bridged MIDI key activity. */
  midiNote(midi: number, on: boolean) {
    const n = Math.round(midi)
    if (!Number.isFinite(n)) return
    if (on) this.heldMidis.add(n)
    else this.heldMidis.delete(n)
    if (this.practiceWait && this.practiceFrozen) this.tryReleasePracticeGate()
  }

  clearHeldMidis() {
    this.heldMidis.clear()
  }

  private nextPracticeChord(fromTime: number): { time: number; midis: number[] } | null {
    const upcoming = this.notes
      .filter((note) => note.start >= fromTime - 0.001)
      .sort((a, b) => a.start - b.start || a.midi - b.midi)
    if (!upcoming.length) return null
    const time = upcoming[0].start
    const midis = [
      ...new Set(
        upcoming.filter((note) => note.start <= time + 0.045).map((note) => Math.round(note.midi)),
      ),
    ]
    return midis.length ? { time, midis } : null
  }

  private startPracticeWatch() {
    this.stopPracticeWatch()
    if (!this.practiceWait) return
    this.practiceWatch = window.setInterval(() => this.tickPracticeGate(), 40)
  }

  private stopPracticeWatch() {
    if (this.practiceWatch) {
      window.clearInterval(this.practiceWatch)
      this.practiceWatch = 0
    }
  }

  private clearPracticeGate(resume: boolean) {
    this.stopPracticeWatch()
    const wasFrozen = this.practiceFrozen
    this.practiceFrozen = false
    this.waitingMidis = []
    if (resume && wasFrozen && this.playing) void this.play()
    else if (wasFrozen) this.onChange?.()
  }

  private freezeAt(time: number, midis: number[]) {
    if (this.practiceFrozen) return
    this.offset = time
    this.practiceFrozen = true
    this.waitingMidis = midis
    this.stopSource()
    // Keep playing=true so UI stays in "play / waiting" state.
    this.playing = true
    this.syncLive(false)
    this.onChange?.()
    this.tryReleasePracticeGate()
  }

  private tryReleasePracticeGate() {
    if (!this.practiceFrozen || !this.waitingMidis.length) return
    const ok = this.waitingMidis.every((midi) => this.heldMidis.has(midi))
    if (!ok) return
    const passed = this.waitingMidis[0]
    const chordTime = this.offset
    this.practiceFrozen = false
    this.waitingMidis = []
    // Skip just past this chord so we do not immediately re-freeze on the same onset.
    this.offset = chordTime + 0.05
    void this.play()
    void passed
  }

  private tickPracticeGate() {
    if (!this.practiceWait || !this.playing || this.practiceFrozen) return
    const chord = this.nextPracticeChord(this.currentTime + 0.01)
    if (!chord) return
    if (this.currentTime + 0.02 >= chord.time) this.freezeAt(chord.time, chord.midis)
  }

  get duration(): number {
    if (this.originalBuffer) return this.originalBuffer.duration
    return this.virtualDuration
  }

  async decode(data: ArrayBuffer): Promise<AudioBuffer> {
    await this.resume()
    if (!this.ctx) throw new Error(t('audioUnavailable'))
    try {
      return await this.ctx.decodeAudioData(data.slice(0))
    } catch {
      throw new Error(t('audioFormatUnsupported'))
    }
  }

  audioTrack(): MediaStreamTrack {
    this.ensureGraph()
    const track = this.streamDest?.stream.getAudioTracks()[0]
    if (!track) throw new Error(t('audioUnavailable'))
    return track
  }

  private stopSource() {
    this.token++
    this.stopScheduler()
    this.stopTransportWatch()
    this.live.stopAll()
    const source = this.source
    this.source = null
    if (!source) return
    try {
      source.onended = null
      source.stop()
    } catch {
      /* already stopped */
    }
    try {
      source.disconnect()
    } catch {
      /* already disconnected */
    }
  }

  async play() {
    if (this.duration <= 0) return
    await this.resume()
    if (!this.ctx || !this.bufferGain) return

    if (this.loop) {
      const start = this.effectiveLoopStart()
      const end = this.effectiveLoopEnd()
      if (this.offset < start || this.offset >= end - 0.02) this.offset = start
    } else if (this.offset >= this.duration - 0.05) {
      this.offset = 0
    }

    this.stopSource()
    const my = ++this.token
    this.startedAt = this.ctx.currentTime
    this.playing = true
    this.practiceFrozen = false

    // Original audio (or muted clock while live piano plays over a recording).
    if (this.buffer) {
      const source = this.ctx.createBufferSource()
      source.buffer = this.buffer
      source.playbackRate.value = this.rate
      source.connect(this.bufferGain)

      const playOffset = this.offset
      const slice =
        this.loop && this.duration > 0
          ? Math.max(MIN_LOOP, this.effectiveLoopEnd() - playOffset)
          : undefined

      source.onended = () => {
        if (my !== this.token) return
        this.source = null
        this.stopScheduler()
        this.live.stopAll()
        if (this.loop) {
          this.offset = this.effectiveLoopStart()
          this.playing = false
          void this.play()
          return
        }
        this.playing = false
        this.offset = this.duration
        this.onChange?.()
      }
      this.source = source
      if (slice != null) source.start(0, playOffset, slice)
      else source.start(0, playOffset)
    } else {
      // MIDI / demo: AudioContext clock only — no silent PCM allocation.
      this.startTransportWatch(my)
    }

    if (this.soundSource === 'piano') {
      this.syncLive(true)
      this.startScheduler()
    }
    if (this.practiceWait) this.startPracticeWatch()
    this.onChange?.()
  }

  pause() {
    if (!this.playing) return
    const time = this.currentTime
    this.playing = false
    this.offset = time
    this.practiceFrozen = false
    this.waitingMidis = []
    this.stopPracticeWatch()
    this.stopSource()
    this.onChange?.()
  }

  async toggle() {
    if (this.playing) this.pause()
    else await this.play()
  }

  async seek(time: number) {
    const was = this.playing
    let next = Math.max(0, Math.min(time, Math.max(0, this.duration - 0.01)))
    if (this.loop && this.duration > 0) {
      const start = this.effectiveLoopStart()
      const end = this.effectiveLoopEnd()
      next = Math.max(start, Math.min(next, end - 0.01))
    }
    this.playing = false
    this.stopSource()
    this.offset = next
    if (was) await this.play()
    else this.onChange?.()
  }

  async seekBy(delta: number) {
    await this.seek(this.currentTime + delta)
  }

  async setRate(rate: number) {
    const time = this.currentTime
    const was = this.playing
    this.playing = false
    this.stopSource()
    this.rate = rate
    this.offset = time
    if (was) await this.play()
    else this.onChange?.()
  }
}
