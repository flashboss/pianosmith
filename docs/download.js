/**
 * Resolve the latest GitHub release asset for this OS (mirrors myhomegames-web/docs).
 */
;(function () {
  const GITHUB_REPO = 'flashboss/pianosmith'
  const RELEASES_URL = `https://github.com/${GITHUB_REPO}/releases`

  const ASSET_PATTERNS = {
    win: [/PianoSmith-[0-9.]+-win-x64\.msix$/i, /PianoSmith-[0-9.]+-win-x64\.zip$/i],
    'mac-arm64': [/PianoSmith-[0-9.]+-mac-arm64\.pkg$/i],
    'mac-x64': [/PianoSmith-[0-9.]+-mac-x64\.pkg$/i],
    'linux-deb': [/pianosmith_[0-9.]+_amd64\.deb$/i],
    'linux-rpm': [/pianosmith-[0-9.]+-1\.x86_64\.rpm$/i],
    linux: [/pianosmith_[0-9.]+_amd64\.deb$/i, /pianosmith-[0-9.]+-1\.x86_64\.rpm$/i],
    // Prefer APK for sideload; AAB is Play Console only.
    android: [/PianoSmith-[0-9.]+\.apk$/i, /PianoSmith-[0-9.]+\.aab$/i],
    tizen: [/PianoSmith-[0-9.]+\.wgt$/i],
  }

  function t(key, vars) {
    try {
      if (window.PS_HOME_I18N && typeof window.PS_HOME_I18N.t === 'function') {
        return window.PS_HOME_I18N.t(key, vars)
      }
    } catch (_) {
      /* ignore */
    }
    return key
  }

  function osLabels() {
    return {
      win: t('osWin'),
      'mac-arm64': t('osMacArm'),
      'mac-x64': t('osMacIntel'),
      'linux-deb': t('osLinuxDeb'),
      'linux-rpm': t('osLinuxRpm'),
      linux: t('osLinux'),
      android: t('osAndroid'),
      tizen: t('osTizen'),
    }
  }

  function isAndroidClient() {
    const ua = navigator.userAgent || ''
    if (/android/i.test(ua)) return true
    const platform = navigator.userAgentData?.platform
    return typeof platform === 'string' && /android/i.test(platform)
  }

  function isIosClient() {
    const ua = navigator.userAgent || ''
    if (/iPhone|iPod|iPad/i.test(ua)) return true
    const platform = navigator.userAgentData?.platform
    if (typeof platform === 'string' && /ios/i.test(platform)) return true
    return (
      /Macintosh/i.test(ua) &&
      typeof navigator.maxTouchPoints === 'number' &&
      navigator.maxTouchPoints > 1
    )
  }

  function isMobileClient() {
    if (isAndroidClient() || isIosClient()) return true
    try {
      const uad = navigator.userAgentData
      if (uad && uad.mobile === true) return true
      const platform = uad?.platform
      if (typeof platform === 'string' && /android|ios/i.test(platform)) return true
    } catch (_) {
      /* ignore */
    }
    try {
      if (
        typeof navigator.maxTouchPoints === 'number' &&
        navigator.maxTouchPoints > 0 &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(pointer: coarse)').matches
      ) {
        const shortest = Math.min(window.screen?.width || 0, window.screen?.height || 0)
        if (shortest > 0 && shortest <= 920) return true
      }
    } catch (_) {
      /* ignore */
    }
    return false
  }

  function isSmartTvClient() {
    const ua = String(navigator.userAgent || '').toLowerCase()
    return /tizen|webos|web0s|smart-tv|smarttv|viera|bravia|hbbtv|vidaa|netcast|samsungbrowser.*\btv\b|\btv\b.*samsungbrowser/.test(
      ua,
    )
  }

  function detectLinuxFlavor(ua) {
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

  function detectOs() {
    const ua = navigator.userAgent.toLowerCase()
    const uaData = navigator.userAgentData
    const platform = uaData?.platform?.toLowerCase()
    const arch = uaData?.architecture?.toLowerCase()

    if (isSmartTvClient()) return 'tizen'
    if (isAndroidClient()) return 'android'
    if (isIosClient()) return 'ios'
    if (isMobileClient()) return 'android'
    if (ua.includes('win') || platform === 'windows') return 'win'
    if (
      (ua.includes('mac') || platform === 'macos') &&
      !/iphone|ipod|ipad/i.test(ua) &&
      platform !== 'ios'
    ) {
      const isExplicitX64 =
        (typeof arch === 'string' && /x86|x64|amd64|intel/i.test(arch)) ||
        /x86_64|amd64|wow64/.test(ua)
      const isExplicitArm64 =
        (typeof arch === 'string' && /arm|aarch64/i.test(arch)) ||
        /arm64|aarch64|apple silicon/.test(ua)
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

  function findAssetForOs(assets, os) {
    const patterns = ASSET_PATTERNS[os] || []
    for (const pattern of patterns) {
      const asset = assets.find((a) => pattern.test(a.name))
      if (asset) return asset
    }
    return null
  }

  function setButton(btn, href, label) {
    btn.href = href
    btn.target = '_blank'
    btn.rel = 'noopener noreferrer'
    btn.textContent = label
    btn.removeAttribute('data-i18n')
  }

  async function setupDownloadButton() {
    const btn = document.getElementById('download-app-btn')
    if (!btn) return

    const os = detectOs()
    const labels = osLabels()
    const osLabel = labels[os] || t('osPlatform')

    // iOS has no installable package in releases — open the releases page.
    if (os === 'ios') {
      setButton(btn, RELEASES_URL, t('download'))
      return
    }

    try {
      const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
        headers: { Accept: 'application/vnd.github.v3+json' },
      })
      if (!res.ok) throw new Error(`GitHub API ${res.status}`)

      const release = await res.json()
      const assets = release.assets || []
      const asset = findAssetForOs(assets, os)

      if (asset) {
        setButton(btn, asset.browser_download_url, t('downloadFor', { platform: osLabel }))
        return
      }
    } catch (_) {
      // fall through to releases page
    }

    setButton(btn, RELEASES_URL, t('download'))
  }

  function start() {
    void setupDownloadButton()
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start)
  } else {
    start()
  }
})()
