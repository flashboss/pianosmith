import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string
}

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  server: {
    host: true,
    port: 5173,
  },
  worker: {
    // Transcription worker dynamically imports TF.js / Basic Pitch (code-splitting).
    format: 'es',
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2500,
  },
  optimizeDeps: {
    include: ['@tensorflow/tfjs', '@spotify/basic-pitch', '@tonejs/midi'],
  },
})
