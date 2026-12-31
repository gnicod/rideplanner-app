// Bundle the same model packs and minified code used by the app. Running
// Vite transforms while timing the first ride competes for CPU on laptops.
import { build, loadConfigFromFile } from 'vite'
import { writeFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../..', import.meta.url))
const lab = resolve(root, 'tools/grand-tour-review')
const settings = await loadConfigFromFile({ command: 'build', mode: 'production' }, resolve(root, 'vite.config.ts'))
const packs = settings?.config.plugins.filter((p) => p.name === 'terrae-models' || p.name === 'terrae-worlds-models')
if (packs?.length !== 2) throw Error('Expected both model pack plugins from the ride app')
const standalone = process.argv[2] === '--standalone'
const ultra = resolve(lab, 'ultra.html')
const result = await build({
  root,
  configFile: false,
  plugins: packs,
  build: {
    copyPublicDir: false,
    emptyOutDir: false,
    ...(standalone
      ? {
          write: false,
          modulePreload: false,
          assetsInlineLimit: Infinity,
          rollupOptions: { input: ultra, output: { inlineDynamicImports: true } },
        }
      : {
          outDir: resolve(process.argv[2] ?? 'dist-ride-lab'),
          rollupOptions: { input: { chase: resolve(lab, 'chase.html'), ultra } },
        }),
  },
})

// A local HTML file on Android cannot fetch its sibling files. Inline the
// binary packs emitted by both model plugins as well as Vite's entry module.
if (standalone) {
  const { output } = result
  const html = output.find((asset) => asset.fileName.endsWith('ultra.html')).source
  const entry = output.find((asset) => asset.type === 'chunk' && asset.isEntry)
  const files = output.filter((asset) => asset.fileName.endsWith('.bin'))
  let code = entry.code
  for (const asset of files) {
    const key = JSON.stringify(basename(asset.fileName))
    if (!code.includes(key)) throw Error('Missing model reference ' + key)
    const data = Buffer.from(asset.source).toString('base64')
    code = code.replaceAll(key, '"data:application/octet-stream;base64,' + data + '"')
  }
  for (const asset of output.filter((asset) => asset.fileName.endsWith('.js') && asset !== entry)) {
    const data = Buffer.from(asset.source ?? asset.code).toString('base64')
    code = code.replaceAll('"/' + asset.fileName + '"', '"data:text/javascript;base64,' + data + '"')
  }
  const page = html.replace(
    /<script [^>]*src="[^"]+"[^>]*><\/script>/,
    () => '<script type="module">' + code.replaceAll(/<\/script/gi, '<\\/script') + '</script>',
  )
  if (!files.length || page === html || page.includes('"/assets/')) throw Error('Incomplete standalone build')
  await writeFile(resolve(process.argv[3] ?? 'ride-ultra.html'), page)
}
