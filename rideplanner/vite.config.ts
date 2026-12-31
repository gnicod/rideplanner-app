import { terraeModels } from '@terrae/engine/vite'
import { terraeWorlds } from './packages/terrae-worlds/vite'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { defineConfig, type Connect } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

const rideCallback: Connect.NextHandleFunction = (req, _res, next) => {
  const path = req.url?.split('?')[0]
  if (path === '/ride/intervals-callback' || path === '/ride/strava-callback') {
    _res.setHeader('Cache-Control', 'no-store')
    _res.setHeader('Referrer-Policy', 'no-referrer')
    req.url = '/ride/index.html'
  }
  next()
}

export default defineConfig({
  optimizeDeps: { exclude: ['@terrae/engine'] },
  server: {
    proxy: {
      '/api/v1/companion': {
        target: 'http://localhost:3000',
        ws: true,
        rewrite: (path: string) => path.slice(4),
      },
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        rewrite: (path: string) => path.replace(/^\/api/, ''),
      },
    },
  },
  build: {
    rollupOptions: {
      // Three apps share a build. Ride and Companion each have their own
      // manifest and service worker. Shared modules land in shared chunks
      input: {
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        companion: fileURLToPath(new URL('./companion/index.html', import.meta.url)),
        rideapp: fileURLToPath(new URL('./ride/index.html', import.meta.url)),
      },
      output: {
        // The ride app's own code is named rideapp-*: the planner's precache leaves it out
        chunkFileNames(chunk) {
          return chunk.facadeModuleId?.includes('/src/ride/') ? 'assets/rideapp-[name]-[hash].js' : 'assets/[name]-[hash].js'
        },
        // MapLibre in its own chunk: it keeps the app chunk under Workbox's 2 MiB precache
        // limit (release-8 went over it), and its hash survives app-only deploys
        manualChunks(id) {
          if (id.includes('/node_modules/maplibre-gl/')) return 'maplibre'
          // Rollup's CommonJS helpers in a chunk of their own: left to chance they landed in
          // the maplibre chunk, and the ride app (no map) downloaded MapLibre for one helper
          if (id.includes('commonjsHelpers')) return 'cjs-helpers'
        },
      },
    },
  },
  plugins: [
    {
      name: 'ride-release',
      apply: 'build',
      // The final HTML contains Vite's hashed entry, lazy dependency graph and CSS.
      // Keep the installed worker and its offline page on exactly the same build.
      async writeBundle({ dir }) {
        const ride = resolve(dir ?? 'dist', 'ride')
        const index = resolve(ride, 'index.html')
        const sw = resolve(ride, 'sw.js')
        const html = await readFile(index, 'utf8')
        const worker = await readFile(sw, 'utf8')
        if (!html.includes('data-ride>') || !worker.includes('__RIDE_BUILD__')) throw new Error('Missing Ride build markers')
        const build = createHash('sha256').update(html).update(worker).digest('hex').slice(0, 20)
        await writeFile(index, html.replace('data-ride>', 'data-ride data-ride-build="' + build + '">'))
        await writeFile(sw, worker.replace('__RIDE_BUILD__', build))
      },
    },
    terraeModels(),
    terraeWorlds(),
    {
      name: 'ride-oauth-callback',
      configureServer(server) {
        server.middlewares.use(rideCallback)
      },
      configurePreviewServer(server) {
        server.middlewares.use(rideCallback)
      },
    },
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // Each HTML entry links its own static manifest. Only the planner uses Workbox.
      manifest: false,
      injectRegister: 'auto',
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}', 'site.webmanifest'],
        // The static /about and race pages (and their images) stay out of the app's precache
        // The 3D world preview (three.js, ?ff=world3d) stays out too: only riders who open it download it
        // The ride app (/ride/: its page, entry and own chunks) has its own service worker (public/ride/sw.js)
        globIgnores: ['**/node_modules/**/*', 'ride/**', 'companion/**', 'assets/companion-*', 'assets/rideapp-*', 'privacy/**', 'about/**', 'fr/about/**', 'es/about/**', 'races/**', 'fr/courses/**', 'es/carreras/**', 'assets/World3dView-*.js', 'assets/tiles.worker-*.js', 'assets/cumulus-*.png'],
        // Don't cache API calls or map tiles. /about and the race pages (and /fr, /es) are
        // their own static pages: the planner's index.html must never answer them from the
        // service worker. Nor /ride/: the ride app answers its own pages
        navigateFallbackDenylist: [/^\/api/, /^\/companion(\/|$)/, /^\/ride(\/|$)/, /^\/(fr\/|es\/)?about(\/|$)/, /^\/(races|fr\/courses|es\/carreras)(\/|$)/, /^\/privacy(\/|$)/, /^\/sitemap\.xml$/],
        runtimeCaching: [
          {
            // Cache map tiles
            urlPattern: /^https:\/\/.*\.(png|jpg|pbf|mvt)(\?.*)?$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'map-tiles',
              expiration: { maxEntries: 500, maxAgeSeconds: 7 * 24 * 60 * 60 },
            },
          },
        ],
      },
    }),
  ],
})
