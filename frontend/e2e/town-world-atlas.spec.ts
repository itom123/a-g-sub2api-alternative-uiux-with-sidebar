import { readFileSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { prepare } from './fixtures'
import { audit } from './audit'
import { worldFixture } from './town-world-fixture'

const fixture = worldFixture()
const expandedFixture = structuredClone(fixture)
for (const reply of [expandedFixture.customer, expandedFixture.admin]) {
  reply.atlas!.towns[0]!.tier = 7
  reply.atlas!.towns[1]!.tier = 11
}
const json = (name: string) => JSON.parse(readFileSync(new URL(`../src/components/town/__tests__/fixtures/${name}.json`, import.meta.url), 'utf8'))
const ok = (data: unknown) => ({ json: { code: 0, data } })
const viewer = `export async function mountTown(el,o){el.innerHTML='<canvas style="width:100%;height:100%"></canvas>';setTimeout(()=>o.onReady?.(),0);return{destroy(){el.replaceChildren()},camera(){return{zoom:1,minZoom:.3,maxZoom:4}},ledger(){return null},policy(){return null},setSave(){},setSpeed(){},setWeather(){},overview(){},zoomIn(){},zoomOut(){},turn(){}}}`

async function open(page: Page, admin: boolean, theme: 'light' | 'dark', locale: 'zh' | 'en', scene = fixture) {
  await prepare(page, theme, true, admin ? 'admin' : 'user', locale)
  let personalAtlasReads = 0, adminAtlasReads = 0, routes = 0
  await page.route('**/town-viewer/viewer.js*', route => route.fulfill({ contentType: 'text/javascript', body: viewer }))
  await page.route('**/api/v1/town**', route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/atlas/route')) { routes++; return route.fulfill(ok(scene.route)) }
    if (path.endsWith('/atlas')) { personalAtlasReads++; return route.fulfill(ok(scene.customer)) }
    if (path.endsWith('/state')) return route.fulfill(ok(json('state-ready')))
    if (path.endsWith('/save')) return route.fulfill({ contentType: 'application/json', body: '{"format":"synthetic"}' })
    if (path.endsWith('/region')) return route.fulfill(ok(json('region-as-thriving')))
    if (path.endsWith('/dealings')) return route.fulfill(ok(json('dealings')))
    if (path.endsWith('/picture')) return route.fulfill({ status: 204 })
    return route.fulfill(ok(json('town-thriving')))
  })
  await page.route('**/api/v1/admin/town**', route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/atlas')) { adminAtlasReads++; return route.fulfill(ok(scene.admin)) }
    if (path.endsWith('/overview')) return route.fulfill({ status: 503, json: { code: 503, message: 'Synthetic overview unavailable' } })
    return route.fulfill(ok({ enabled: true, total: 0, page: 1, pageSize: 50, items: [] }))
  })
  await page.goto(admin ? '/admin/town?view=atlas' : '/town', { waitUntil: 'networkidle' })
  if (!admin) await page.locator('#town-world-open').click()
  await expect(page.getByTestId('world-atlas-live').locator('.ag-region-map image')).toBeVisible()
  return () => ({ personalAtlasReads, adminAtlasReads, routes })
}

for (const theme of ['light', 'dark'] as const) for (const locale of ['zh', 'en'] as const) for (const admin of [false, true]) {
  test(`${theme} ${locale} ${admin ? 'admin' : 'customer'} persisted world is readable and server scoped`, async ({ page }, info) => {
    const counts = await open(page, admin, theme, locale, expandedFixture)
    const atlas = page.getByTestId('world-atlas-live')
    const townLabels = await atlas.locator('.ag-region-town').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')))
    expect(townLabels.some(label => label?.includes(locale === 'zh' ? '大都会' : 'Metropolis'))).toBe(true)
    expect(townLabels.some(label => label?.includes(locale === 'zh' ? '终极城景' : 'Ultimate cityscape'))).toBe(true)
    await expect(atlas.locator('.ag-map-key .ag-seal[data-mine]')).toHaveCount(admin ? 0 : 1)
    await atlas.scrollIntoViewIfNeeded()
    expect(counts()).toEqual({ personalAtlasReads: admin ? 0 : 1, adminAtlasReads: admin ? 1 : 0, routes: 0 })
    const target = fixture.route.to
    await atlas.getByTestId('live-atlas-destination').selectOption(target)
    if (admin) {
      await expect(atlas.getByTestId('live-atlas-route')).toHaveCount(0)
      expect(counts().routes).toBe(0)
    } else {
      await expect(atlas.getByTestId('live-atlas-route')).toContainText(locale === 'zh' ? '小时' : 'h')
      // A horizontal SVG stroke has a zero-height geometry box: Playwright's visibility
      // predicate calls it hidden even while the browser paints its nonzero stroke.
      await expect(atlas.locator('.ag-live-route')).toHaveAttribute('points', fixture.route.cells.map(([x, y]) => `${x + .5},${y + .5}`).join(' '))
      await expect(atlas.locator('.ag-live-route')).toHaveCSS('stroke-width', '3px')
      await expect(atlas.locator('.ag-live-route')).not.toHaveCSS('stroke', 'none')
      await expect(atlas.locator('.ag-region-map')).toBeVisible()
      if (fixture.route.model === 'ag-network-1') {
        const ways = atlas.getByTestId('live-atlas-ways')
        await expect(ways.locator('li')).toHaveCount(fixture.route.ways!.length)
        await expect(ways.locator('[aria-current="true"]')).toHaveAttribute('data-mode', fixture.route.mode!)
        await expect(ways).toContainText(String(fixture.route.freight))
      }
      expect(counts().routes).toBe(1)
    }
    expect(await atlas.getAttribute('data-paint-ms')).not.toBe('0')
    expect(Number(await atlas.getAttribute('data-paint-ms'))).toBeLessThan(1000)
    await expect(atlas.locator('.ag-atlas-known')).not.toContainText('quantity')
    await audit(page, info, `world-${admin ? 'admin' : 'own'}-${locale}-${theme}`)
    await info.attach('paint', { body: JSON.stringify({ milliseconds: Number(await atlas.getAttribute('data-paint-ms')), deposits: sourceCount(admin), synthetic: true }), contentType: 'application/json' })
    // Actual SVG coordinates stay aligned through resizing and zoom; geographic pins never repel.
    const source = admin ? expandedFixture.admin : expandedFixture.customer
    const town = source.atlas!.towns.find(t => t.id === target)!
    const centre = await atlas.locator('.ag-region-town').evaluateAll((nodes, name) => {
      const marker = nodes.find(node => node.getAttribute('aria-label')?.startsWith(name))
      const seal = marker?.querySelector('.ag-seal')
      if (!seal) return null
      return [Number(seal.getAttribute('x')) + Number(seal.getAttribute('width')) / 2, Number(seal.getAttribute('y')) + Number(seal.getAttribute('height')) / 2]
    }, town.name)
    expect(centre).toEqual([town.at[0] + .5, town.at[1] + .5])
    const before = await atlas.locator('.ag-region-map').getAttribute('viewBox')
    await atlas.getByTestId('town-region-zoom-in').click()
    await expect(atlas.locator('.ag-region-map')).not.toHaveAttribute('viewBox', before!)
    await page.setViewportSize({ width: info.project.name === 'phone' ? 360 : 1024, height: 850 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
    await readable(page)
  })
}

for (const admin of [false, true]) {
  test(`${admin ? 'admin' : 'customer'} refuses an invented level twelve and recovers the verified high-tier map`, async ({ page }) => {
    await open(page, admin, 'light', 'en', expandedFixture)
    const atlas = page.getByTestId('world-atlas-live')
    const valid = admin ? expandedFixture.admin : expandedFixture.customer
    const invented = structuredClone(valid)
    invented.atlas!.towns[1]!.tier = 12
    invented.atlas!.towns[1]!.name = 'Invented stage twelve town'
    const endpoint = admin ? '**/api/v1/admin/town/atlas?*' : '**/api/v1/town/atlas?*'
    await page.route(endpoint, route => route.fulfill(ok(invented)))
    await atlas.locator('.ag-live-actions button:last-child').click()
    await expect(atlas.locator('[role="alert"]').first()).toBeVisible()
    await expect(atlas.locator('.ag-region-map image')).toBeVisible()
    await expect(atlas).not.toContainText('Invented stage twelve town')
    await page.route(endpoint, route => route.fulfill(ok(valid)))
    await atlas.locator('.ag-live-actions button:last-child').click()
    await expect(atlas.locator('[role="alert"]')).toHaveCount(0)
    await expect(atlas.locator('.ag-region-map image')).toBeVisible()
    await page.screenshot({ path: test.info().outputPath(`high-tier-${admin ? 'admin' : 'customer'}-recovered.png`), fullPage: true })
  })
}

test('live world rejects prototype payload, retries and survives font failure', async ({ page }) => {
  await open(page, false, 'light', 'en')
  await page.route('**/api/v1/town/atlas?*', route => route.fulfill(ok({ ...fixture.customer, atlas: { ...fixture.customer.atlas, provenance: 'prototype' } })))
  const atlas = page.getByTestId('world-atlas-live')
  await atlas.locator('.ag-live-actions button:last-child').click()
  await expect(atlas.locator('[role="alert"]').first()).toBeVisible()
  await expect(atlas.locator('.ag-region-map image')).toBeVisible() // last verified map, not the rejected payload
  await page.route('**/api/v1/town/atlas?*', route => route.fulfill(ok(fixture.customer)))
  await page.route('**/*.{woff,woff2,ttf}', route => route.abort())
  await atlas.locator('.ag-live-actions button:last-child').click()
  await expect(atlas.locator('[role="alert"]')).toHaveCount(0)
  await page.addStyleTag({ content: '.ag-atlas-live{font-size:125%}.ag-atlas-live *{font-family:monospace!important}' })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
  await readable(page)
})

const sourceCount = (admin: boolean) => (admin ? fixture.admin : fixture.customer).atlas!.deposits.length
async function readable(page: Page) {
  await expect.poll(() => page.locator('.ag-atlas-live').evaluate(root => {
    const labels = [...root.querySelectorAll<HTMLElement>('.ag-region-label')]
    const boxes = labels.map(node => node.getBoundingClientRect())
    for (const [i, label] of labels.entries()) {
      const box = boxes[i]!, board = label.parentElement!.getBoundingClientRect()
      if (box.left < board.left - 1 || box.right > board.right + 1 || box.top < board.top - 1 || box.bottom > board.bottom + 1) return false
      if (boxes.slice(i + 1).some(other => Math.min(box.right, other.right) - Math.max(box.left, other.left) > 1 && Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top) > 1)) return false
    }
    for (const row of root.querySelectorAll('.ag-atlas-known li')) {
      const cells = [...row.children].map(node => node.getBoundingClientRect())
      for (const [i, box] of cells.entries()) if (cells.slice(i + 1).some(other => other.left < box.right - 1)) return false
    }
    return true
  })).toBe(true)
}
