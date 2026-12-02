import { defineConfig } from 'vite'

// Standalone <bp-video> library bundle. No env access: the partner supplies app-key.
export default defineConfig({
  build: {
    lib: { entry: 'src/embed/index.ts', formats: ['es'], fileName: 'bp-video' },
    outDir: 'dist-embed',
    emptyOutDir: true,
  },
})
