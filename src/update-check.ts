import { t } from './i18n'

const GITHUB_REPO = 'flashboss/pianosmith'
const RELEASES_URL = `https://github.com/${GITHUB_REPO}/releases`
const CACHE_KEY = 'pianosmith.updateCheck.v5'
/** Cleared on startup — older builds wrongly hid the button after download click. */
const LEGACY_DISMISS_KEYS = [
  'pianosmith.updateDismissed',
  'pianosmith.updateDismissed.session',
  'pianosmith.updateCheck.v1',
  'pianosmith.updateCheck.v2',
  'pianosmith.updateCheck.v3',
  'pianosmith.updateCheck.v4',
]
const CACHE_MS = 6 * 60 * 60 * 1000

/** Once we show an update, keep it until this running build's APP_VERSION catches up. */
let announcedLatest: string | null = null
let announcedHref = RELEASES_URL

const ASSET_PATTERNS: Record<string, RegExp[]> = {
  win: [/PianoSmith-[0-9.]+-win-x64\.msix$/i, /PianoSmith-[0-9.]+-win-x64\.zip$/i],
  'mac-arm64': [/PianoSmith-[0-9.]+-mac-arm64\.pkg$/i],
  'mac-x64': [/PianoSmith-[0-9.]+-mac-x64\.pkg$/i],
  'linux-deb': [/pianosmith_[0-9.]+_amd64\.deb$/i],
  'linux-rpm': [/pianosmith-[0-9.]+-1\.x86_64\.rpm$/i],
  linux: [/pianosmith_[0-9.]+_amd64\.deb$/i, /pianosmith-[0-9.]+-1\.x86_64\.rpm$/i],
  // Phone sideload only — never the Play .aab.
  android: [/PianoSmith-[0-9.]+\.apk$/i],
  tizen: [/PianoSmith-[0-9.]+\.wgt$/i],
}

export const APP_VERSION =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__ ? __APP_VERSION__ : '0.0.0'

type GithubAsset = { name: string; browser_download_url: string }
type GithubRelease = { tag_name?: string; name?: string; html_url?: string; assets?: GithubAsset[] }

type CachedUpdate = {
  checkedAt: number
  current: string
  latest: string
  href: string
  newer: boolean
}

function parseVersion(raw: string): number[] {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^v/i, '')
    .split('+')[0]
    .split('-')[0]
  return cleaned
    .split('.')
    .map((part) => {
      const n = Number.parseInt(part, 10)
      return Number.isFinite(n) ? n : 0
    })
}

/** True when remote is strictly newer than local (semver-ish major.minor.patch). */
export function isNewerVersion(remote: string, local: string): boolean {
  const a = parseVersion(remote)
  const b = parseVersion(local)
  const len = Math.max(a.length, b.length)
  for (let i = 0; i < len; i++) {
    const x = a[i] ?? 0
    const y = b[i] ?? 0
    if (x > y) return true
    if (x < y) return false
  }
  return false
}

type UaData = { platform?: string; architecture?: string; mobile?: boolean }

function uaData(): UaData | undefined {
  return (navigator as Navigator & { userAgentData?: UaData }).userAgentData
}

function isAndroidClient(): boolean {
  const ua = navigator.userAgent || ''
  if (/android/i.test(ua)) return true
  const platform = uaData()?.platform
  return typeof platform === 'string' && /android/i.test(platform)
}

/** Capacitor injects this into the native WebView. Browser / PWA do not. */
function isCapacitorNative(): boolean {
  const cap = (
    window as Window & {
      Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string }
      androidBridge?: unknown
    }
  )
  if (cap.androidBridge) return true
  const native = cap.Capacitor
  if (!native) return false
  if (typeof native.isNativePlatform === 'function' && native.isNativePlatform()) return true
  const platform = native.getPlatform?.()
  return platform === 'android' || platform === 'ios'
}

function isIosClient(): boolean {
  const ua = navigator.userAgent || ''
  if (/iPhone|iPod|iPad/i.test(ua)) return true
  const platform = uaData()?.platform
  if (typeof platform === 'string' && /ios/i.test(platform)) return true
  return (
    /Macintosh/i.test(ua) &&
    typeof navigator.maxTouchPoints === 'number' &&
    navigator.maxTouchPoints > 1
  )
}

function isSmartTvClient(): boolean {
  if (typeof (window as Window & { tizen?: unknown }).tizen !== 'undefined') return true
  if (document.documentElement.classList.contains('is-tv')) return true
  const ua = String(navigator.userAgent || '').toLowerCase()
  return /tizen|webos|web0s|smart-tv|smarttv|viera|bravia|hbbtv|vidaa|netcast|samsungbrowser.*\btv\b|\btv\b.*samsungbrowser/.test(
    ua,
  )
}

function detectLinuxFlavor(ua: string): string {
  if (
    /ubuntu|debian|linux mint|mint\/|pop!_os|elementary|kali|raspbian|zorin|mx linux|chrome.?os/i.test(
      ua,
    )
  ) {
    return 'linux-deb'
  }
  if (/fedora|centos|red hat|rhel|rocky|alma|suse|opensuse|mageia|mandriva|nobara/i.test(ua)) {
    return 'linux-rpm'
  }
  return 'linux'
}

function detectOs(): string {
  const ua = navigator.userAgent.toLowerCase()
  const data = uaData()
  const platform = data?.platform?.toLowerCase()
  const arch = data?.architecture?.toLowerCase()

  if (isSmartTvClient()) return 'tizen'
  if (isAndroidClient()) return 'android'
  if (isIosClient()) return 'ios'
  if (ua.includes('win') || platform === 'windows') return 'win'
  if (
    (ua.includes('mac') || platform === 'macos') &&
    !/iphone|ipod|ipad/i.test(ua) &&
    platform !== 'ios'
  ) {
    const isExplicitX64 =
      (typeof arch === 'string' && /x86|x64|amd64|intel/i.test(arch)) || /x86_64|amd64|wow64/.test(ua)
    const isExplicitArm64 =
      (typeof arch === 'string' && /arm|aarch64/i.test(arch)) || /arm64|aarch64|apple silicon/.test(ua)
    if (isExplicitArm64) return 'mac-arm64'
    if (isExplicitX64) return 'mac-x64'
    return 'mac-arm64'
  }
  if (
    ua.includes('linux') ||
    ua.includes('x11') ||
    platform === 'linux' ||
    platform === 'chrome os'
  ) {
    return detectLinuxFlavor(ua)
  }
  return 'linux'
}

function findAssetForOs(assets: GithubAsset[], os: string): GithubAsset | null {
  const patterns = ASSET_PATTERNS[os] || []
  for (const pattern of patterns) {
    const asset = assets.find((a) => pattern.test(a.name))
    if (asset) return asset
  }
  return null
}

/** Direct GitHub asset URL for Android sideload (never .aab / release page). */
function androidApkDownloadUrl(version: string, assets: GithubAsset[]): string {
  const tag = version.replace(/^v/i, '')
  const fromApi = assets.find((a) => /^PianoSmith-[0-9.]+\.apk$/i.test(a.name))
  if (fromApi?.browser_download_url) return fromApi.browser_download_url
  return `https://github.com/${GITHUB_REPO}/releases/download/v${tag}/PianoSmith-${tag}.apk`
}

function clearLegacyDismiss(): void {
  for (const key of LEGACY_DISMISS_KEYS) {
    try {
      localStorage.removeItem(key)
    } catch {
      /* ignore */
    }
    try {
      sessionStorage.removeItem(key)
    } catch {
      /* ignore */
    }
  }
}

/** True while GitHub (or a previously announced tag) is newer than this running build. */
function runningBuildNeedsUpdate(latest: string): boolean {
  return isNewerVersion(latest, APP_VERSION)
}

function readCache(): CachedUpdate | null {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as CachedUpdate
    if (!parsed || typeof parsed.checkedAt !== 'number') return null
    if (parsed.current !== APP_VERSION) return null
    if (Date.now() - parsed.checkedAt > CACHE_MS) return null
    // Recompute against current APP_VERSION in case the bake changed mid-session.
    parsed.newer = isNewerVersion(parsed.latest, APP_VERSION)
    return parsed
  } catch {
    return null
  }
}

function writeCache(value: CachedUpdate): void {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(value))
  } catch {
    /* ignore quota / private mode */
  }
}

function hideUpdateUi(): void {
  for (const id of ['app-update', 'app-update-top']) {
    const el = document.getElementById(id)
    if (!(el instanceof HTMLAnchorElement)) continue
    el.hidden = true
    el.onclick = null
  }
}

function openUpdateDownload(event: MouseEvent): void {
  // Never hide on click/download — only after a relaunch with a newer APP_VERSION.
  event.preventDefault()
  event.stopPropagation()
  let href = announcedHref || RELEASES_URL
  // Hard-guard: Android updates must never open an .aab or the release HTML page.
  if (isAndroidClient()) {
    const ver = announcedLatest || APP_VERSION
    if (!/\.apk([?#]|$)/i.test(href)) {
      href = androidApkDownloadUrl(ver, [])
    }
    // Same-document navigation hits the system download manager more reliably than window.open.
    location.assign(href)
    return
  }
  try {
    window.open(href, '_blank', 'noopener,noreferrer')
  } catch {
    location.assign(href)
  }
}

function applyUpdateUi(latest: string, href: string): void {
  announcedLatest = latest.replace(/^v/i, '')
  announcedHref = href || RELEASES_URL
  const label = t('updateAvailable', { version: announcedLatest })
  const aria = t('updateAvailableAria', { version: announcedLatest })
  for (const id of ['app-update', 'app-update-top']) {
    const el = document.getElementById(id)
    if (!(el instanceof HTMLAnchorElement)) continue
    el.href = announcedHref
    el.target = '_blank'
    el.rel = 'noopener noreferrer'
    el.textContent = label
    el.setAttribute('aria-label', aria)
    el.hidden = false
    el.removeAttribute('data-i18n')
    el.onclick = openUpdateDownload
  }
}

function presentUpdate(result: CachedUpdate): void {
  if (runningBuildNeedsUpdate(result.latest)) {
    applyUpdateUi(result.latest, result.href)
    return
  }
  // Remote is not newer than this build. Hide only if we are caught up to what we announced
  // (typical after install/relaunch). Do not clear a banner just because a refetch glitched
  // after the user opened the download tab.
  if (announcedLatest && runningBuildNeedsUpdate(announcedLatest)) {
    applyUpdateUi(announcedLatest, announcedHref)
    return
  }
  announcedLatest = null
  hideUpdateUi()
}

async function fetchLatestUpdate(): Promise<CachedUpdate> {
  const os = detectOs()
  const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
    headers: { Accept: 'application/vnd.github.v3+json' },
  })
  if (!res.ok) throw new Error(`GitHub API ${res.status}`)
  const release = (await res.json()) as GithubRelease
  const latest = String(release.tag_name || release.name || '')
    .trim()
    .replace(/^v/i, '')
  if (!latest) throw new Error('Missing release tag')
  const newer = isNewerVersion(latest, APP_VERSION)
  const assets = release.assets || []
  let href = release.html_url || `${RELEASES_URL}/tag/v${latest}`
  if (newer && os === 'android') {
    href = androidApkDownloadUrl(latest, assets)
  } else if (newer && os !== 'ios') {
    const asset = findAssetForOs(assets, os)
    if (asset?.browser_download_url) href = asset.browser_download_url
  }
  return {
    checkedAt: Date.now(),
    current: APP_VERSION,
    latest,
    href,
    newer,
  }
}

async function runUpdateCheck(force = false): Promise<void> {
  if (!force) {
    const cached = readCache()
    if (cached) {
      presentUpdate(cached)
      return
    }
  }

  try {
    const result = await fetchLatestUpdate()
    writeCache(result)
    presentUpdate(result)
  } catch {
    // Keep an already-visible banner if the running build is still behind.
    if (announcedLatest && runningBuildNeedsUpdate(announcedLatest)) {
      applyUpdateUi(announcedLatest, announcedHref)
    }
  }
}

/** Check GitHub for a newer release and show Update buttons when needed. */
export async function initUpdateCheck(): Promise<void> {
  // Tizen / smart TV: updates are sideloaded via sdb / store tooling — no in-app check.
  // Capacitor Android: Play owns store updates; GitHub APK banners stay off the native shell.
  if (isSmartTvClient() || isCapacitorNative()) {
    hideUpdateUi()
    return
  }
  clearLegacyDismiss()
  await runUpdateCheck(false)
  // Returning from the download tab must not dismiss the banner. Only a newer
  // baked APP_VERSION (after install + relaunch) hides it. Soft re-check without
  // treating a transient API miss as "up to date".
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    if (announcedLatest && runningBuildNeedsUpdate(announcedLatest)) {
      applyUpdateUi(announcedLatest, announcedHref)
      return
    }
    void runUpdateCheck(true)
  })
}
