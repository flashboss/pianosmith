import { t } from './i18n'
export type LinkKind = 'youtube' | 'spotify' | 'audio' | 'web'

const AUDIO_EXT = /\.(mp3|wav|wave|flac|m4a|aac|ogg|opus|oga|webm|aif|aiff|wma|alac|caf|mid|midi)(?=$|[?#])/i

const KNOWN_HOSTS: Array<[RegExp, string]> = [
  [/(?:^|\.)soundcloud\.com$|^on\.soundcloud\.com$/, 'SoundCloud'],
  [/(?:^|\.)bandcamp\.com$/, 'Bandcamp'],
  [/^music\.apple\.com$|^itunes\.apple\.com$/, 'Apple Music'],
  [/(?:^|\.)deezer\.com$/, 'Deezer'],
  [/(?:^|\.)tidal\.com$/, 'Tidal'],
  [/^music\.amazon\./, 'Amazon Music'],
  [/(?:^|\.)mixcloud\.com$/, 'Mixcloud'],
  [/(?:^|\.)audiomack\.com$/, 'Audiomack'],
  [/(?:^|\.)vimeo\.com$/, 'Vimeo'],
  [/(?:^|\.)tiktok\.com$/, 'TikTok'],
  [/(?:^|\.)instagram\.com$/, 'Instagram'],
  [/(?:^|\.)(?:facebook|fb)\.com$|^fb\.watch$/, 'Facebook'],
  [/(?:^|\.)twitch\.tv$/, 'Twitch'],
  [/(?:^|\.)dailymotion\.com$/, 'Dailymotion'],
  [/(?:^|\.)archive\.org$/, 'Internet Archive'],
  [/(?:^|\.)dropbox\.com$|(?:^|\.)dropboxusercontent\.com$/, 'Dropbox'],
  [/^drive\.google\.com$/, 'Google Drive'],
  [/(?:^|\.)nicovideo\.jp$/, 'Niconico'],
  [/(?:^|\.)bilibili\.com$/, 'Bilibili'],
]

function hostOf(input: string): string | null {
  try {
    return new URL(input.trim()).hostname.replace(/^www\./, '')
  } catch {
    return null
  }
}

export function detectLink(input: string): LinkKind | null {
  const value = input.trim()
  if (!value) return null
  if (/^[a-zA-Z0-9_-]{11}$/.test(value)) return 'youtube'
  if (/^spotify:(track|album|playlist|episode):[A-Za-z0-9]{22}$/.test(value)) return 'spotify'
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  const host = url.hostname.replace(/^www\./, '')
  if (host === 'youtu.be' || host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
    return 'youtube'
  }
  if (host === 'open.spotify.com' || host === 'play.spotify.com' || host === 'spotify.link' || host === 'spoti.fi') {
    return 'spotify'
  }
  if (AUDIO_EXT.test(`${url.pathname}${url.search}`)) return 'audio'
  return 'web'
}

export function linkSourceName(input: string): string {
  const kind = detectLink(input)
  if (!kind) return ''
  if (kind === 'youtube') return 'YouTube'
  if (kind === 'spotify') return 'Spotify'
  if (kind === 'audio') {
    const match = input.trim().match(AUDIO_EXT)
    const ext = match?.[1]?.toLowerCase()
    if (!ext) return t('audioFile')
    if (ext === 'mid' || ext === 'midi') return 'MIDI'
    if (ext === 'wave') return 'WAV'
    return ext.toUpperCase()
  }
  const host = hostOf(input)
  if (!host) return t('webLink')
  for (const [pattern, label] of KNOWN_HOSTS) {
    if (pattern.test(host)) return label
  }
  return host
}

/** Local Node server (`npm run dev` / `npm start`). TV must set Server to the PC LAN URL. */
const FALLBACK_SERVER = 'http://127.0.0.1:5173'
/** Capacitor Android is not an API host. */
const CAPACITOR_DEFAULT_SERVER = 'http://localhost'

const CAPACITOR_AUTO_SERVERS = new Set([
  CAPACITOR_DEFAULT_SERVER,
  'https://localhost',
  FALLBACK_SERVER,
  'http://localhost:5173',
])

/** True in the Capacitor Android/iOS WebView. Browser, desktop, and Tizen stay false. */
export function isCapacitorApp(): boolean {
  try {
    const root = window as Window & {
      Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string }
      androidBridge?: unknown
    }
    if (root.androidBridge) return true
    if (root.Capacitor?.isNativePlatform?.()) return true
    const platform = root.Capacitor?.getPlatform?.()
    if (platform === 'android' || platform === 'ios') return true
    // Capacitor Android loads the UI from https://localhost.
    if (/^https:\/\/localhost(?::\d+)?$/i.test(window.location.origin)) return true
  } catch {
    return false
  }
  return false
}

/** Old auto-filled Server values that the Capacitor app should replace with http://localhost. */
export function isCapacitorAutoServer(value: string): boolean {
  return CAPACITOR_AUTO_SERVERS.has(value.trim().replace(/\/$/, ''))
}

export function defaultServerOrigin(): string {
  if (isCapacitorApp()) return CAPACITOR_DEFAULT_SERVER
  try {
    const origin = window.location.origin.replace(/\/$/, '')
    if (origin && origin !== 'null' && /^https?:\/\//i.test(origin)) return origin
  } catch {
    /* ignore */
  }
  // Packaged Tizen origins are not usable as an API host.
  return FALLBACK_SERVER
}

/** API base: saved Server field, else the URL used to open the app (or local fallback). */
export function serverBase(): string {
  const saved = (localStorage.getItem('pianosmith.server') || '').trim().replace(/\/$/, '')
  if (!saved) return defaultServerOrigin()
  return saved
}

/** Value to show in the Server field (saved or current page origin). */
export function serverFieldValue(): string {
  return serverBase()
}

export async function fetchLink(input: string, signal?: AbortSignal): Promise<{ blob: Blob; title: string }> {
  const base = serverBase()
  const response = await fetch(`${base}/api/link`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: input.trim() }),
    signal,
  })
  if (!response.ok) {
    let message = t('downloadFailed')
    try {
      const body = (await response.json()) as { message?: string }
      if (body.message) message = body.message
    } catch {
      /* keep default */
    }
    throw new Error(message)
  }
  const encoded = response.headers.get('X-Song-Title') || ''
  let title = t('kindAudio')
  try {
    title = decodeURIComponent(encoded) || title
  } catch {
    title = encoded || title
  }
  return { blob: await response.blob(), title }
}

export type LinkServerStatus = {
  reachable: boolean
  ytdlp: boolean
}

/** Probe the API host. Reachable ≠ yt-dlp installed. */
export async function linkServerStatus(): Promise<LinkServerStatus> {
  try {
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 2500)
    const response = await fetch(`${serverBase()}/api/health`, { signal: controller.signal }).finally(() => {
      window.clearTimeout(timer)
    })
    if (!response.ok) return { reachable: false, ytdlp: false }
    const body = (await response.json()) as { ok?: boolean; ytdlp?: boolean; app?: string }
    if (body.app && body.app !== 'pianosmith') return { reachable: false, ytdlp: false }
    return { reachable: true, ytdlp: Boolean(body.ytdlp) }
  } catch {
    return { reachable: false, ytdlp: false }
  }
}

/** True when the PianoSmith API answers (yt-dlp may still be missing). */
export async function linkServerAvailable(): Promise<boolean> {
  const status = await linkServerStatus()
  return status.reachable
}

export type SearchVideo = {
  id: string
  title: string
  channel: string
  duration: number
  url: string
  thumbnail: string
}

export async function searchVideos(query: string, signal?: AbortSignal): Promise<SearchVideo[]> {
  const q = query.trim()
  if (q.length < 2) return []
  const response = await fetch(`${serverBase()}/api/search?q=${encodeURIComponent(q)}`, { signal })
  if (!response.ok) {
    let message = t('searchFailed')
    try {
      const body = (await response.json()) as { message?: string }
      if (body.message) message = body.message
    } catch {
      /* keep default */
    }
    throw new Error(message)
  }
  const body = (await response.json()) as { results?: SearchVideo[] }
  return Array.isArray(body.results) ? body.results : []
}
