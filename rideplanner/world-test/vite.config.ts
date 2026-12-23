// Local interactive 3D world showcase (port 5176): coastal fishing town, mountain river, sea harbour & alpine peaks.
// Self-contained procedural diorama using @terrae/engine shaders, lighting, and stylized 3D models (zero network/backend required).
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))

export default defineConfig({
  optimizeDeps: { exclude: ['@terrae/engine'] },
  root: here('.'),
  publicDir: here('../public'),
  server: {
    port: 5176,
    strictPort: false,
    fs: { allow: [here('..')] },
  },
  build: { outDir: here('dist'), emptyOutDir: true, target: 'es2022' },
  worker: { format: 'es' },
})
