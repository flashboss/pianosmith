import type { RawNote } from './types'

/** Song duration covering all notes, with a short tail for releases. */
export function notesDuration(notes: RawNote[]): number {
  if (notes.length === 0) return 0
  return notes.reduce((max, note) => Math.max(max, note.end), 0) + 0.75
}

type Voice = {
  stop: (when?: number) => void
  /** AudioContext time when this voice is done. */
  until: number
}

/** Reference pitch for the baked strike sample (middle C). */
const SAMPLE_FREQ = 261.625565
/** Baked strike length (seconds) — covers attack + decay; long notes sustain via gain hold. */
const SAMPLE_SECONDS = 2.4

let strikeSample: AudioBuffer | null = null
let strikeSampleRate = 0

/**
 * One multi-partial piano-ish hit baked to PCM once per sample-rate.
 * Playback uses BufferSource + playbackRate — far cheaper than live oscillators.
 */
function ensureStrikeSample(ctx: AudioContext): AudioBuffer {
  if (strikeSample && strikeSampleRate === ctx.sampleRate) return strikeSample
  const rate = ctx.sampleRate
  const length = Math.max(1, Math.ceil(SAMPLE_SECONDS * rate))
  const buffer = ctx.createBuffer(1, length, rate)
  const data = buffer.getChannelData(0)
  const freq = SAMPLE_FREQ
  const B = 0.00025
  const partials: Array<{ n: number; amp: number }> = [
    { n: 1, amp: 1 },
    { n: 2, amp: 0.42 },
    { n: 3, amp: 0.2 },
    { n: 4, amp: 0.1 },
  ]
  for (let i = 0; i < length; i++) {
    const t = i / rate
    // Hammer click
    const hammer = t < 0.012 ? (Math.random() * 2 - 1) * (1 - t / 0.012) ** 2 * 0.35 : 0
    let sample = hammer
    for (const { n, amp } of partials) {
      const f = freq * n * Math.sqrt(1 + B * n * n)
      const decay = Math.exp(-t * (2.2 + n * 1.1))
      const attack = t < 0.008 ? t / 0.008 : 1
      sample += Math.sin(2 * Math.PI * f * t) * amp * decay * attack
    }
    data[i] = sample * 0.22
  }
  strikeSample = buffer
  strikeSampleRate = rate
  return buffer
}

/**
 * Schedule one piano strike at an absolute AudioContext time.
 * `elapsed` is how far into the note we already are (seek into a sounding note).
 */
function scheduleStrike(
  ctx: AudioContext,
  dest: AudioNode,
  note: RawNote,
  startAt: number,
  elapsed = 0,
): Voice {
  const midi = note.midi
  const dur = Math.max(0.08, note.end - note.start)
  const remaining = Math.max(0.05, dur - elapsed)
  const vel = Math.max(0.15, Math.min(1, note.velocity))
  const when = Math.max(startAt, ctx.currentTime)
  const release = Math.min(1.6, 0.35 + remaining * 0.15)
  const until = when + remaining + release

  const pan = ctx.createStereoPanner()
  pan.pan.value = Math.max(-0.55, Math.min(0.55, (midi - 60) / 36))
  pan.connect(dest)

  const gain = ctx.createGain()
  const peak = 0.55 * vel * (elapsed > 0.02 ? 0.7 : 1)
  gain.gain.setValueAtTime(Math.max(0.0001, peak * (elapsed > 0 ? 0.85 : 0.0001)), when)
  if (elapsed <= 0.02) {
    gain.gain.exponentialRampToValueAtTime(peak, when + 0.01)
  }
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * 0.55), when + Math.min(remaining, 0.35))
  gain.gain.setValueAtTime(Math.max(0.0001, peak * 0.45), when + remaining)
  gain.gain.exponentialRampToValueAtTime(0.0001, until)
  gain.connect(pan)

  const src = ctx.createBufferSource()
  src.buffer = ensureStrikeSample(ctx)
  // Pitch relative to baked middle C.
  src.playbackRate.value = Math.max(0.25, Math.min(4.5, (440 * 2 ** ((midi - 69) / 12)) / SAMPLE_FREQ))
  // Offset into sample when seeking mid-note (approx).
  const offset = Math.min(SAMPLE_SECONDS * 0.85, Math.max(0, elapsed))
  src.connect(gain)
  try {
    src.start(when, offset)
    src.stop(until + 0.02)
  } catch {
    /* ignore */
  }

  return {
    until,
    stop: (at?: number) => {
      const stopAt = at ?? ctx.currentTime
      try {
        gain.gain.cancelScheduledValues(stopAt)
        gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), stopAt)
        gain.gain.exponentialRampToValueAtTime(0.0001, stopAt + 0.03)
      } catch {
        /* ignore */
      }
      try {
        src.stop(stopAt + 0.04)
      } catch {
        /* already stopped */
      }
      try {
        src.disconnect()
        gain.disconnect()
        pan.disconnect()
      } catch {
        /* ignore */
      }
    },
  }
}

/** Live note-by-note piano driven by song transport time. */
export class LivePiano {
  private notes: RawNote[] = []
  private nextIndex = 0
  private voices: Voice[] = []
  /** Large lookahead so main-thread hiccups do not starve the audio thread. */
  private lookAhead = 0.75

  setNotes(notes: RawNote[]) {
    this.stopAll()
    this.notes = [...notes].sort((a, b) => a.start - b.start || a.end - b.end)
    this.nextIndex = 0
  }

  clear() {
    this.stopAll()
    this.notes = []
    this.nextIndex = 0
  }

  stopAll() {
    for (const voice of this.voices) voice.stop()
    this.voices = []
  }

  /**
   * Reset scheduling for a seek, starting notes already sounding at `songTime`
   * when playback is active.
   */
  seek(
    ctx: AudioContext,
    dest: AudioNode,
    songTime: number,
    songToCtx: (songSeconds: number) => number,
    playing: boolean,
  ) {
    this.stopAll()
    this.nextIndex = 0
    while (this.nextIndex < this.notes.length && this.notes[this.nextIndex].end <= songTime) {
      this.nextIndex += 1
    }
    if (!playing) return
    let i = this.nextIndex
    while (i < this.notes.length && this.notes[i].start < songTime + 0.001) {
      const note = this.notes[i]
      if (note.end > songTime) {
        const elapsed = Math.max(0, songTime - note.start)
        this.voices.push(scheduleStrike(ctx, dest, note, ctx.currentTime, elapsed))
      }
      i += 1
    }
    this.nextIndex = i
    this.scheduleAhead(ctx, dest, songTime, songToCtx)
  }

  /** Schedule upcoming notes; call periodically while playing. */
  tick(
    ctx: AudioContext,
    dest: AudioNode,
    songTime: number,
    songToCtx: (songSeconds: number) => number,
    playing: boolean,
  ) {
    if (!playing) return
    this.scheduleAhead(ctx, dest, songTime, songToCtx)
  }

  private pruneVoices(ctx: AudioContext) {
    const now = ctx.currentTime
    if (!this.voices.length) return
    const live: Voice[] = []
    for (const voice of this.voices) {
      if (voice.until > now) live.push(voice)
      else voice.stop(now)
    }
    this.voices = live
  }

  private scheduleAhead(
    ctx: AudioContext,
    dest: AudioNode,
    songTime: number,
    songToCtx: (songSeconds: number) => number,
  ) {
    this.pruneVoices(ctx)
    const until = songTime + this.lookAhead
    while (this.nextIndex < this.notes.length && this.notes[this.nextIndex].start <= until) {
      const note = this.notes[this.nextIndex]
      this.nextIndex += 1
      if (note.end <= songTime) continue
      const elapsed = note.start < songTime ? songTime - note.start : 0
      const when = note.start < songTime ? ctx.currentTime : songToCtx(note.start)
      if (when < ctx.currentTime - 0.05) continue
      this.voices.push(scheduleStrike(ctx, dest, note, when, elapsed))
    }
    if (this.voices.length > 36) {
      const drop = this.voices.splice(0, this.voices.length - 24)
      for (const voice of drop) voice.stop()
    }
  }
}
