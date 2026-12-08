/** Real viewer regression: a polling save must not undo a control before the next frame. No server. */
import { chromium } from '@playwright/test'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { resolve, extname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const output = resolve(process.argv[2])
await mkdir(output, { recursive: false })
const publicRoot = fileURLToPath(new URL('../public/', import.meta.url))
const save = await readFile(new URL('../../town/test/fixtures/legacy-v8-town.json', import.meta.url), 'utf8')
const browser = await chromium.launch({ channel: process.env.PORTAL_CHROME_CHANNEL || 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] })
const results = []
try {
  for (const renderer of ['auto', 'webgl']) for (const width of [1440, 390]) for (const theme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width, height: 800 }, reducedMotion: 'reduce' })
    const errors = []
    page.on('pageerror', e => errors.push(String(e)))
    await page.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', headers: { 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:" }, body: '<!doctype html><style>html,body,#town{width:100%;height:100%;margin:0;overflow:hidden}</style><main id="town"></main>' })
      if (!url.pathname.startsWith('/town-viewer/')) return route.abort()
      const file = resolve(publicRoot, '.' + decodeURIComponent(url.pathname))
      if (!file.startsWith(resolve(publicRoot) + sep)) throw new Error('Viewer asset escaped its root')
      return route.fulfill({ contentType: extname(file) === '.js' ? 'text/javascript' : 'application/octet-stream', body: await readFile(file) })
    })
    await page.goto(`https://town-viewer.test/?renderer=${renderer}`)
    await page.evaluate(async ({ save, theme }) => {
      const { mountTown } = await import('/town-viewer/viewer.js')
      window.ready = false
      window.viewer = await mountTown(document.querySelector('#town'), { save, theme, speed: 0, onReady() { window.ready = true } })
    }, { save, theme })
    await page.waitForFunction(() => window.ready)
    for (const control of ['zoomIn', 'zoomOut', 'zoomBy', 'turn']) {
      await page.evaluate(() => window.viewer.overview())
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
      const result = await page.evaluate(({ save, control }) => {
        const view = () => {
          const s = window.viewer.stats()
          return [s.zoom, s.heading, s.elevation, ...s.target]
        }
        const first = view()
        if (control === 'zoomBy') window.viewer.zoomBy(1.5)
        else if (control === 'turn') window.viewer.turn(1)
        else window.viewer[control]()
        const before = view()
        // Do not yield: this is the real save/control race, not an animation timeout test.
        window.viewer.setSave(save)
        const after = view()
        return { control, first, before, after, controlApplied: before.some((v, i) => Math.abs(v - first[i]) > 1e-6), retained: before.every((v, i) => Math.abs(v - after[i]) < 1e-6) }
      }, { save, control })
      results.push({ renderer, width, theme, ...result, errors: [...errors] })
    }
    await page.evaluate(() => window.viewer.destroy())
    if (await page.locator('canvas').count()) throw new Error('Viewer canvases survived destroy')
    await page.close()
  }
} finally { await browser.close() }
const passed = results.every(r => r.controlApplied && r.retained && !r.errors.length)
await writeFile(resolve(output, 'receipt.json'), JSON.stringify({ synthetic: true, actualViewer: true, localServer: false, results, passed }, null, 2))
console.log(JSON.stringify({ cases: results.length, passed: results.filter(r => r.controlApplied && r.retained && !r.errors.length).length }))
if (!passed) process.exitCode = 1
