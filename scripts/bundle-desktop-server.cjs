#!/usr/bin/env node
/**
 * Bundle the ESM production server into CommonJS for vercel/pkg.
 * pkg cannot execute dynamic import() of ESM ("Invalid host defined options").
 */
const path = require('path')
const fs = require('fs')
const os = require('os')

const ROOT = path.join(__dirname, '..')
const outfile = path.join(ROOT, 'desktop', 'server.bundle.js')

async function main() {
  const esbuild = require('esbuild')
  fs.mkdirSync(path.dirname(outfile), { recursive: true })

  const original = fs.readFileSync(path.join(ROOT, 'server', 'index.mjs'), 'utf8')
  // Drop the Vite middleware branch entirely for the desktop binary.
  const stripped = original
    .replace(
      /if\s*\(\s*!prod\s*\)\s*\{[\s\S]*?await import\(\s*['"]vite['"]\s*\)[\s\S]*?\n  \}/,
      '/* vite omitted in desktop bundle */',
    )
    .replace(
      /vite\.middlewares\(req, res, \(\) => \{[\s\S]*?\n  \}\)/,
      `res.writeHead(404)\n    res.end()`,
    )

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pianosmith-bundle-'))
  const tmpServerDir = path.join(tmpDir, 'server')
  fs.mkdirSync(tmpServerDir, { recursive: true })
  fs.writeFileSync(path.join(tmpServerDir, 'index.mjs'), stripped)
  for (const name of ['library-bridge.mjs', 'midi-bridge.mjs', 'desktop-data.mjs']) {
    fs.copyFileSync(path.join(ROOT, 'server', name), path.join(tmpServerDir, name))
  }

  try {
    await esbuild.build({
      entryPoints: [path.join(tmpServerDir, 'index.mjs')],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      outfile,
      treeShaking: true,
      define: {
        'process.env.NODE_ENV': '"production"',
      },
      logLevel: 'warning',
    })
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }

  if (!fs.existsSync(outfile)) {
    throw new Error(`esbuild did not write ${outfile}`)
  }
  const source = fs.readFileSync(outfile, 'utf8')
  if (source.includes("require(\"vite\")") || source.includes("from \"vite\"")) {
    throw new Error('desktop bundle unexpectedly includes vite')
  }
  console.log('✅ desktop/server.bundle.js')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
