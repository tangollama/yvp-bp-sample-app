/// <reference types="vitest" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { serveEmbed } from './vite.serveEmbed'

export default defineConfig({
  // serveEmbed: `npm run build:embed` output is served at /bp-video.js on the dev server.
  plugins: [react(), serveEmbed()],
  test: { environment: 'happy-dom' },
})
