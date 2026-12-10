import { t } from './i18n'

const GITHUB_REPO = 'flashboss/pianosmith'
const RELEASES_URL = `https://github.com/${GITHUB_REPO}/releases`
const CACHE_KEY = 'pianosmith.updateCheck.v2'
/** Session-only: hide after click until the tab/window is gone. Never permanent. */
const DISMISS_KEY = 'pianosmith.updateDismissed.session'
/** Legacy permanent key from an earlier build — always cleared. */
const LEGACY_DISMISS_KEY = 'pianosmith.updateDismissed'
const CACHE_MS = 6 * 60 * 60 * 1000

const ASSET_PATTERNS: Record<string, RegExp[]> = {
  win: [/PianoSmith-[0-9.]+-win-x64\.msix$/i, /PianoSmith-[0-9.]+-win-x64\.zip$/i],
  'mac-arm64': [/PianoSmith-[0-9.]+-mac-arm64\.pkg$/i],
  'mac-x64': [/PianoSmith-[0-9.]+-mac-x64\.pkg$/i],
  'linux-deb': [/pianosmith_[0-9.]+_amd64\.deb$/i],
  'linux-rpm': [/pianosmith-[0-9.]+-1\.x86_64\.rpm$/i],
  linux: [/pianosmith_[0-9.]+_amd64\.deb$/i, /pianosmith-[0-9.]+-1\.x86_64\.rpm$/i],
  android: [/PianoSmith-[0-9.]+\.aab$/i],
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

function clearLegacyDismiss(): void {
  try {
    localStorage.removeItem(LEGACY_DISMISS_KEY)
  } catch {
    /* ignore */
  }
}

function readDismissedVersion(): string {
  try {
    return String(sessionStorage.getItem(DISMISS_KEY) || '').trim()
  } catch {
    return ''
  }
}

function dismissVersion(version: string): void {
  try {
    sessionStorage.setItem(DISMISS_KEY, version.replace(/^v/i, ''))
  } catch {
    /* ignore */
  }
}

/**
 * Show when GitHub is newer than this running build.
 * A click only hides for the current browser session — if the user never
 * installs, the button comes back on the next launch instead of vanishing forever.
 */
function shouldShowUpdate(latest: string): boolean {
  if (!isNewerVersion(latest, APP_VERSION)) return false
  const dismissed = readDismissedVersion()
  if (dismissed && !isNewerVersion(latest, dismissed)) return false
  return true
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
  }
}

function applyUpdateUi(latest: string, href: string): void {
  const label = t('updateAvailable', { version: latest })
  const aria = t('updateAvailableAria', { version: latest })
  for (const id of ['app-update', 'app-update-top']) {
    const el = document.getElementById(id)
    if (!(el instanceof HTMLAnchorElement)) continue
    el.href = href
    el.target = '_blank'
    el.rel = 'noopener noreferrer'
    el.textContent = label
    el.setAttribute('aria-label', aria)
    el.hidden = false
    el.removeAttribute('data-i18n')
    el.onclick = () => {
      // Hide after the user starts the download; reappears only for a newer tag.
      dismissVersion(latest)
      hideUpdateUi()
    }
  }
}

function presentUpdate(result: CachedUpdate): void {
  if (shouldShowUpdate(result.latest)) {
    applyUpdateUi(result.latest, result.href)
  } else {
    hideUpdateUi()
  }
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
  let href = release.html_url || `${RELEASES_URL}/tag/v${latest}`
  if (newer && os !== 'ios') {
    const asset = findAssetForOs(release.assets || [], os)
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
    /* offline / rate limit — stay quiet */
  }
}

/** Check GitHub for a newer release and show Update buttons when needed. */
export async function initUpdateCheck(): Promise<void> {
  clearLegacyDismiss()
  await runUpdateCheck(false)
  // After install/restart, a later tab focus should clear a stale banner.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void runUpdateCheck(true)
  })
}
