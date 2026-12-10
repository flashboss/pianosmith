#!/usr/bin/env node
/**
 * Warn when GITHUB_TOKEN is missing — release-it falls back to the GitHub web UI.
 */

if (process.env.GITHUB_ACTIONS === 'true') {
  process.exit(0)
}

const token = String(process.env.GITHUB_TOKEN || '').trim()
if (token) {
  process.exit(0)
}

console.warn(`
WARNING: GITHUB_TOKEN is not set.

release-it will open the GitHub "new release" page in the browser instead of using
the API. Build artifacts (.pkg, .deb, .rpm, .zip) are not uploaded automatically
in that mode.

Recommended:
  https://github.com/settings/tokens → Generate new token (classic) → scope "repo"
  Add GITHUB_TOKEN=ghp_... to .env (or .env.local), then:
  npm run release
`)
