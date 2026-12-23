// The plane game starter's own dev server (port 5175): never part of the app's build (the root vite.config.ts lists only
// the planner and the ride app). The engine is imported from @terrae/engine; the static world files (climate, rock) come from the
// app's public folder. The API goes through the proxy below, so no CORS change anywhere:
//   default            /api -> http://localhost:3000 (the local backend, /api stripped: /api/v1/... -> /v1/...)
//   GAME_API=https://example.org  /api/v1 -> https://example.org/api/v1 (read-only GETs of world data)
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { terraeModels } from '@terrae/engine/vite'

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))
const prod = process.env.GAME_API

export default defineConfig({
  optimizeDeps: { exclude: ['@terrae/engine'] },
  plugins: [terraeModels()],
  root: here('.'),
  publicDir: here('../public'),
  server: {
    port: 5175,
    strictPort: true,
    fs: { allow: [here('..')] },
    proxy: prod
      ? { '/api/v1': { target: prod, changeOrigin: true, secure: true } }
      : { '/api': { target: 'http://localhost:3000', changeOrigin: true, rewrite: (p: string) => p.replace(/^\/api/, '') } },
  },
  build: { outDir: here('dist'), emptyOutDir: true, target: 'es2022' },
  worker: { format: 'es' },
})
