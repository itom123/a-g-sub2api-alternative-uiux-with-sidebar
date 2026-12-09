/** Real viewer export regression, no server. Usage: node ... <output directory> <synthetic save> [...saves]. */
import { chromium } from '@playwright/test'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { resolve, sep, basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const [outputPath, ...files] = process.argv.slice(2)
if (!outputPath || !files.length) throw new Error('Supply an output directory and synthetic save files')
const output = resolve(outputPath), publicRoot = fileURLToPath(new URL('../public/', import.meta.url))
await mkdir(output, { recursive: false })
const original = await readFile(resolve(publicRoot, 'town-viewer/viewer.js'), 'utf8')
const marker = /renderer:\s*["']pixi3d["'],/
if ((original.match(new RegExp(marker.source, 'g')) || []).length !== 1) throw new Error('Missing unique scene observation point')
// Expose the scene only when diagnostics are requested. Product source and public files stay unchanged.
const observed = original.replace(marker, 'renderer: (globalThis.__exportStage = this, "pixi3d"),')
const browser = await chromium.launch({ channel: process.env.PORTAL_CHROME_CHANNEL || 'chrome', headless: true,
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] })
const results = []
try {
  for (const file of files) for (const renderer of ['auto', 'webgl']) {
    const page = await browser.newPage({ viewport: { width: 390, height: 700 }, reducedMotion: 'reduce' })
    await page.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<style>html,body,#town{width:100%;height:100%;margin:0;overflow:hidden}</style><main id="town"></main>' })
      if (!url.pathname.startsWith('/town-viewer/')) return route.abort()
      const asset = resolve(publicRoot, '.' + decodeURIComponent(url.pathname))
      if (!asset.startsWith(resolve(publicRoot) + sep)) throw new Error('Asset escaped public root')
      return route.fulfill({ contentType: asset.endsWith('.js') ? 'text/javascript' : 'application/octet-stream',
        body: url.pathname === '/town-viewer/viewer.js' ? observed : await readFile(asset) })
    })
    await page.goto(`https://town-export.test/?renderer=${renderer}`)
    const save = await readFile(resolve(file), 'utf8')
    await page.evaluate(async save => {
      const { mountTown } = await import('/town-viewer/viewer.js')
      window.ready = false
      window.town = await mountTown(document.querySelector('#town'), { save, speed: 0, onReady() { window.ready = true } })
      window.town.stats()
    }, save)
    await page.waitForFunction(() => window.ready)
    const scenarios = await page.evaluate(async () => {
      const stage = globalThis.__exportStage
      const same = (a, b) => Object.keys(a).every(key => Math.abs(a[key] - b[key]) < 1e-9)
      const read = () => ({ camera: window.town.camera(), view: stage.view(), bounds: { ...stage.viewBounds },
        projection: { orthographicSize: stage.camera.orthographicSize, far: stage.camera.far },
        filter: { x: stage.app.stage.filterArea.x, y: stage.app.stage.filterArea.y,
          width: stage.app.stage.filterArea.width, height: stage.app.stage.filterArea.height } })
      const rows = []
      for (const mode of ['initial', 'panned', 'render-failure']) {
        // The normal pan path can leave the outline; exporting must not clamp the restored position.
        if (mode === 'panned') stage.panGrid(-1000, 1000)
        const before = read(), renderer = stage.app.renderer, render = renderer.render
        let target = null, rejected = false
        if (mode === 'render-failure') renderer.render = function (options) {
          if (options.target?.width === 1200 && options.target?.height === 630) {
            target = options.target
            throw new Error('synthetic offscreen failure')
          }
          return render.call(this, options)
        }
        try { await window.town.picture(1200, 630, 'image/png', .8, 'overview') } catch (error) {
          if (mode !== 'render-failure') throw error
          rejected = String(error).includes('synthetic offscreen failure')
        } finally { renderer.render = render }
        const after = read()
        rows.push({ mode, before, after,
          passed: same(before.camera, after.camera) && same(before.view, after.view)
            && same(before.bounds, after.bounds) && same(before.projection, after.projection)
            && same(before.filter, after.filter) && (mode !== 'render-failure' || rejected && target?.destroyed === true) })
      }
      return rows
    })
    for (const scenario of scenarios) {
      results.push({ scene: basename(file), renderer, ...scenario })
      console.log(JSON.stringify({ scene: basename(file), renderer, mode: scenario.mode, passed: scenario.passed }))
    }
    await page.evaluate(() => window.town.destroy())
    await page.close()
  }
} finally {
  await browser.close()
  await writeFile(resolve(output, 'receipt.json'), JSON.stringify({
    originalViewerSHA256: createHash('sha256').update(original).digest('hex'), observationHookOnly: true,
    syntheticSaveInputs: true, failureInjectionOnlyInRAM: true, productionAccess: false, results,
  }, null, 2))
}
if (results.length !== files.length * 6 || results.some(result => !result.passed)) process.exitCode = 1
