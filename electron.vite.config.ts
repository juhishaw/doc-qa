import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // unpdf is ESM-only, so bundle it into the CommonJS main process instead of requiring it at runtime.
  main: { build: { externalizeDeps: { exclude: ['unpdf'] } } },
  preload: {},
  renderer: { plugins: [react()] }
})
