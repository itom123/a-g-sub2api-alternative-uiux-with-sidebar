// The player's hand on Usage Town (stage 4, engine ag-town-20) in a real browser: 谁来管 (who runs each part), the
// policy line, the 施工 palette under the stage and the inspector's orders. The town viewer is a stand-in module that
// records what the page asks of it and can play a map gesture back as the page's edit; the server is mocked with the
// real wire shapes (POST /town/commands answers queued; the next GET /town answers it applied or refused).
import { readFileSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { audit } from './audit'
import { prepare } from './fixtures'

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../src/components/town/__tests__/fixtures/${name}.json`, import.meta.url), 'utf8'))
const ok = (data: unknown) => ({ json: { code: 0, data } })
const control = { switches: { build: 'auto', production: 'auto', trade: 'manual', repair: 'auto', policy: 'auto', events: 'auto' }, marks: [{ x: 12, y: 9, what: 'built' }], held: { build: 0, repair: 0 } }
const town = () => {
  const t = fixture('town-thriving')
  t.summary = { ...t.summary, control }
  t.growth = { rule: 'points', builtHomes: 12, earnedHomes: 14, pendingHomes: 2, waterworks: 0, power: 0, industry: 0, protection: 0.1, commitment: 0,
    quota: { version: 1, kinds: [{ kind: 'firewatch', sector: 3, used: 1, cap: 2 }, { kind: 'market', sector: 3, used: 1, cap: 1 }], sectors: [{ sector: 1, used: 4, cap: 6 }, { sector: 2, used: 2, cap: 3 }, { sector: 3, used: 2, cap: 4 }],
      ratings: { industry: { level: 0, heavy: 0, heavyCap: 0 }, power: { level: 0 }, waterworks: { level: 0, farms: 2 } } } }
  t.commands = [{ id: '1', key: 'earlier-order-0001', kind: 'edit', command: { edit: { type: 'reserve', amount: 30 } }, state: 'refused', reason: 'short:planks', createdAt: '2026-12-09T04:00:00Z', settledAt: '2026-12-09T04:00:05Z' }]
  return t
}

const FAKE_VIEWER = `
const record = (window.__town ??= { tools: [], pending: [] })
export async function mountTown(el, options) {
  const canvas = document.createElement('canvas')
  const box = el.getBoundingClientRect()
  canvas.width = Math.max(2, Math.round(box.width)); canvas.height = Math.max(2, Math.round(box.height))
  canvas.style.cssText = 'display:block;width:100%;height:100%'
  const g = canvas.getContext('2d'); g.fillStyle = options.theme === 'dark' ? '#1f1f1f' : '#f0f2ec'; g.fillRect(0, 0, canvas.width, canvas.height)
  el.append(canvas)
  setTimeout(() => options.onReady && options.onReady(), 20)
  record.inspect = (reading) => options.onInspect && options.onInspect(reading)
  // A map gesture with a tool in hand, as the real viewer reports it.
  record.gesture = (edit) => options.onEdit && options.onEdit(edit)
  return {
    ledger() { return null },
    policy() { return { id: 'grain', zh: '以粮为纲', en: 'Grain first', plan: [] } },
    palette() { return [
      { kind: 'firewatch', size: 2, coins: 70, materials: { planks: 3 }, unlock: { residents: 0, citizens: 0 }, locked: false },
      { kind: 'market', size: 2, coins: 120, materials: { planks: 6, stone: 2 }, unlock: { residents: 0, citizens: 0 }, locked: false },
      { kind: 'hospital', size: 3, coins: 400, materials: { planks: 10, stone: 10, tools: 2 }, unlock: { residents: 0, citizens: 40 }, locked: true },
    ] },
    trade() { return { settlers: 100, citizens: 100, reserve: 30, sells: ['wool'], buys: [] } },
    setTool(tool) { record.tools.push(tool) },
    setPending(orders) { record.pending.push(orders) },
    select() {}, setSave() {}, setSpeed() {}, setWeather() {}, setJourneys() {}, overview() {}, zoomIn() {}, zoomOut() {}, zoomBy() {}, turn() {},
    camera() { return { zoom: 1, minZoom: 0.35, maxZoom: 4 } },
    picture(width, height, type = 'image/jpeg') { const out = document.createElement('canvas'); out.width = width; out.height = height; return new Promise((r) => out.toBlob((b) => r(b), type)) },
    destroy() { el.replaceChildren() },
  }
}`

interface Sent { key: string; command: Record<string, unknown> }
async function openTown(page: Page, theme: 'light' | 'dark', language: 'zh' | 'en') {
  await prepare(page, theme, true, 'user', language)
  const scene = town()
  const sent: Sent[] = []
  let answered = false
  await page.route('**/town-viewer/viewer.js*', (route) => route.fulfill({ contentType: 'text/javascript', body: FAKE_VIEWER }))
  await page.route('**/api/v1/town**', async (route) => {
    const request = route.request()
    const at = new URL(request.url()).pathname.replace(/^\/api\/v1/, '')
    if (at === '/town/state') return route.fulfill(ok(fixture('state-ready')))
    if (at === '/town/save') return route.fulfill({ contentType: 'application/json', body: '{"format":"inkline-town","version":1}' })
    if (at === '/town/region') return route.fulfill(ok(fixture('region-as-thriving')))
    if (at.startsWith('/town/dealings')) return route.fulfill(ok(fixture('dealings')))
    if (at === '/town/picture') return request.method() === 'PUT' ? route.fulfill(ok(null)) : route.fulfill({ status: 404, json: { code: 404, message: 'no picture' } })
    if (at === '/town/commands' && request.method() === 'POST') {
      const body = request.postDataJSON() as Sent
      sent.push(body)
      const view = { id: String(100 + sent.length), key: body.key, kind: Object.keys(body.command)[0], command: body.command, state: 'queued', createdAt: '2026-12-09T05:00:00Z' }
      scene.commands = [view, ...scene.commands]
      return route.fulfill(ok(view))
    }
    if (at === '/town' && sent.length && !answered) {
      // The town's next call answers what waited: applied.
      answered = true
      scene.commands = scene.commands.map((c: { state: string }) => (c.state === 'queued' ? { ...c, state: 'applied', settledAt: '2026-12-09T05:00:04Z' } : c))
    }
    return route.fulfill(ok(scene))
  })
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/town', { waitUntil: 'networkidle' })
  await expect(page.getByTestId('town-viewer')).toHaveAttribute('data-state', 'ready')
  expect(errors, 'no page errors').toEqual([])
  return sent
}
const record = (page: Page) => page.evaluate(() => (window as unknown as { __town: { tools: unknown[]; pending: unknown[][] } }).__town)

for (const theme of ['light', 'dark'] as const) for (const language of ['zh', 'en'] as const) {
  test(`${theme} ${language}: who runs what, and an order answered`, async ({ page }) => {
    const sent = await openTown(page, theme, language)
    const card = page.getByTestId('town-control')
    await expect(card).toBeVisible()
    await expect(card.locator('[data-domain="trade"]')).toHaveAttribute('data-mode', 'manual')
    await expect(page.getByTestId('town-control-trade')).toBeVisible()
    await expect(page.getByTestId('town-orders').locator('li').first()).toContainText(language === 'zh' ? '缺木板' : 'short of planks')
    await page.getByTestId('town-control-build-manual').click()
    await expect.poll(() => sent.length).toBe(1)
    expect(sent[0]!.command).toEqual({ switch: { domain: 'build', mode: 'manual' } })
    expect(sent[0]!.key).toMatch(/^[A-Za-z0-9_-]{8,64}$/)
    await expect(page.getByTestId('town-orders').locator('li').first()).toHaveAttribute('data-state', 'queued')
    // The page follows the town until the order is answered.
    await expect(page.getByTestId('town-orders').locator('li').first()).toHaveAttribute('data-state', 'applied', { timeout: 12_000 })
    // The pointer leaves the control first: a hovered segment's outline is not a resting frame.
    await page.mouse.move(1, 1)
    await card.screenshot({ path: test.info().outputPath(`control-card-${theme}-${language}.png`) })
    await audit(page, test.info(), `town-control-${theme}-${language}`)
  })
}

test('施工: a palette under the stage, a tool in hand, a tap sent as an order and drawn as a ghost', async ({ page }) => {
  const sent = await openTown(page, 'light', 'zh')
  await page.getByTestId('town-build-toggle').click()
  const build = page.getByTestId('town-build')
  await expect(build).toBeVisible()
  await expect(build.locator('[data-kind="market"]')).toHaveAttribute('data-state', 'full')
  await expect(build.locator('[data-kind="hospital"]')).toContainText('需 40 工人户')
  await build.locator('[data-kind="firewatch"] button').click()
  await expect.poll(async () => (await record(page)).tools.at(-1)).toEqual({ tool: 'place', kind: 'firewatch' })
  // The viewer reports the tap as an edit: the page sends it and asks the stage to draw it as a ghost.
  await page.evaluate(() => (window as unknown as { __town: { gesture: (e: unknown) => void } }).__town.gesture({ type: 'building', kind: 'firewatch', cell: { x: 20, y: 21 }, open: false }))
  await expect.poll(() => sent.length).toBe(1)
  expect(sent[0]!.command).toEqual({ edit: { type: 'building', kind: 'firewatch', cell: { x: 20, y: 21 }, open: false } })
  await expect(page.getByTestId('town-build-status')).toHaveText('已下令，等待结算')
  await expect.poll(async () => (await record(page)).pending.at(-1)).toEqual([{ type: 'building', kind: 'firewatch', cell: { x: 20, y: 21 }, open: false }])
  await expect(page.getByTestId('town-build-status')).toHaveText('已执行', { timeout: 12_000 })
  await page.mouse.move(1, 1)
  await page.getByTestId('town-stage').screenshot({ path: test.info().outputPath('build-stage.png') })
  await audit(page, test.info(), 'town-build')
  await page.getByTestId('town-build-close').click()
  await expect.poll(async () => (await record(page)).tools.at(-1)).toBeNull()
})

test('the inspector gives the player’s orders for what is picked', async ({ page }) => {
  const sent = await openTown(page, 'dark', 'en')
  await page.evaluate(() => (window as unknown as { __town: { inspect: (r: unknown) => void } }).__town.inspect({
    type: 'building', id: 7, kind: 'firewatch', sector: 3, level: 0, hall: false, status: 'working', staff: { needed: 2, assigned: 2 }, makes: null, serves: 'fire',
    stock: [], cap: null, carriers: 0, site: null, condition: 0.6, fire: 0.1, health: 0.1, order: 0.1, burning: false, cell: { x: 12, y: 9 }, paused: false, held: 'built', upgradable: false,
  }))
  const orders = page.getByTestId('town-inspector-orders')
  await expect(orders).toBeVisible()
  await expect(page.getByTestId('town-inspector-held')).toContainText('You built this')
  await orders.locator('[data-order="repair"]').click()
  await expect.poll(() => sent.length).toBe(1)
  expect(sent[0]!.command).toEqual({ repair: { x: 12, y: 9 } })
  await page.mouse.move(1, 1)
  await page.getByTestId('town-inspector').screenshot({ path: test.info().outputPath('inspector.png') })
  await audit(page, test.info(), 'town-inspector-orders')
})
