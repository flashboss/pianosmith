import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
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
