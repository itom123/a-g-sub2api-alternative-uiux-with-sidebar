import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { prepare } from './fixtures'

test('county names reflow using actual failed-font fallback metrics and survive a narrow resize', async ({ page }, info) => {
  await prepare(page, 'dark', true, 'user', 'en')
  const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../src/components/town/__tests__/fixtures/${name}.json`, import.meta.url), 'utf8'))
  await page.route('**/api/v1/town**', route => {
    const path = new URL(route.request().url()).pathname
    const name = path.endsWith('/state') ? 'state-ready' : path.endsWith('/region') ? 'region-as-thriving' : path.endsWith('/dealings') ? 'dealings' : path === '/api/v1/town' ? 'town-thriving' : null
    if (name) return route.fulfill({ json: { code: 0, data: fixture(name) } })
    if (path.endsWith('/save')) return route.fulfill({ json: { synthetic: true } })
    if (path.endsWith('/picture')) return route.fulfill({ json: { code: 0, data: {} } })
    return route.fallback()
  })
  // This is a map/layout check. The real public renderer has separate release acceptance;
  // this stand-in neither advances nor exposes any private saved town.
  await page.route('**/town-viewer/viewer.js*', route => route.fulfill({ contentType: 'text/javascript', body: `export async function mountTown(el,o){setTimeout(()=>o.onReady?.(),20);return{setSave(){},setSpeed(){},setWeather(){},camera(){return{zoom:1,minZoom:.35,maxZoom:4}},picture:async()=>new Blob(['synthetic'],{type:'image/jpeg'}),destroy(){el.replaceChildren()}}}` }))
  await page.route('**/fixture-missing-town-font.woff2', route => route.fulfill({ status: 404, body: '' }))
  await page.goto('/town', { waitUntil: 'networkidle' })
  await expect(page.locator('.ag-region-label').first()).toBeVisible()
  await page.addStyleTag({ content: `@font-face{font-family:TownMetricFallback;src:url('/fixture-missing-town-font.woff2')} .ag-region-label{font-family:TownMetricFallback,Georgia,serif!important;font-size:16px!important;line-height:22px!important}` })
  await page.evaluate(() => document.fonts.ready)
  for (const width of [390, 360, 900]) {
    await page.setViewportSize({ width, height: 900 })
    await page.screenshot({ path: info.outputPath(`map-font-${width}.png`), fullPage: true })
    await expect.poll(async () => page.evaluate(() => {
      const labels = [...document.querySelectorAll<HTMLElement>('.ag-region-label')]
      const boxes = labels.map(label => label.getBoundingClientRect())
      if (!boxes.length) return false
      for (const [index, label] of labels.entries()) {
        const box = boxes[index]!, board = label.parentElement!.getBoundingClientRect()
        if (box.left < board.left - 1 || box.right > board.right + 1 || box.top < board.top - 1 || box.bottom > board.bottom + 1) return false
        if (label.scrollWidth > label.clientWidth + 1) return false
        if (boxes.slice(index + 1).some(other => Math.min(box.right, other.right) - Math.max(box.left, other.left) > 1 && Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top) > 1)) return false
      }
      return document.documentElement.scrollWidth <= window.innerWidth
    })).toBe(true)
  }
})
