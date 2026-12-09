// The campaign on Usage Town (stage 5, engine ag-town-21) in a real browser: 运动 over the town, what waits for the
// player's answer, the 牛棚 and 平反, the player's stance, the casualties, and today's events in plain words; the
// inspector's line for a site the campaign stopped. The viewer is a stand-in module; the server is mocked with the
// real wire shapes (POST /town/commands answers queued; the next GET /town answers it applied).
import { readFileSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { audit } from './audit'
import { prepare } from './fixtures'

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../src/components/town/__tests__/fixtures/${name}.json`, import.meta.url), 'utf8'))
const ok = (data: unknown) => ({ json: { code: 0, data } })
const DAY = 20430
const ideology = {
  campaign: { theme: 'ranks', intensity: 0.82 }, fervour: 78, alignment: 46, stance: 'moderate', detained: 3,
  held: [{ role: 'teacher', count: 2, until: DAY + 20 }, { role: 'technician', count: 1, until: DAY + 26 }],
  losses: { deaths: 2, detained: 5, injured: 6, left: 0 }, improved: 1, stopped: 3,
  seized: { temperament: 'hasty', term: 7 }, team: DAY + 4,
  pending: [{ id: `${DAY}:struggle`, kind: 'struggle', day: DAY, until: DAY + 1, roles: ['technician', 'doctor'] }, { id: `${DAY}:raid:aa`, kind: 'fighting', day: DAY, until: DAY + 1, roles: [], raid: true }],
  today: [
    { id: `${DAY}:rally`, kind: 'rally', day: DAY, theme: 'ranks', stopped: 4 },
    { id: `${DAY - 1}:struggle`, kind: 'struggle', day: DAY - 1, theme: 'ranks', response: 'join', by: 'official', roles: ['teacher', 'household'], outcomes: [{ role: 'teacher', outcome: 'detained' }, { role: 'household', outcome: 'killed' }], deaths: 1, detained: 1, injured: 0 },
    { id: `${DAY}:posters`, kind: 'posters', day: DAY, theme: 'ranks' },
  ],
}
const control = { switches: { build: 'auto', production: 'auto', trade: 'auto', repair: 'auto', policy: 'auto', events: 'manual' }, marks: [], held: { build: 0, repair: 0 } }
const town = () => {
  const t = fixture('town-thriving')
  t.summary = { ...t.summary, control, ideology }
  t.provisions = { ...t.provisions, treasury: 80 }
  t.commands = []
  return t
}

const FAKE_VIEWER = `
const record = (window.__town ??= {})
export async function mountTown(el, options) {
  const canvas = document.createElement('canvas')
  const box = el.getBoundingClientRect()
  canvas.width = Math.max(2, Math.round(box.width)); canvas.height = Math.max(2, Math.round(box.height))
  canvas.style.cssText = 'display:block;width:100%;height:100%'
  const g = canvas.getContext('2d'); g.fillStyle = options.theme === 'dark' ? '#1f1f1f' : '#f0f2ec'; g.fillRect(0, 0, canvas.width, canvas.height)
  el.append(canvas)
  setTimeout(() => options.onReady && options.onReady(), 20)
  record.inspect = (reading) => options.onInspect && options.onInspect(reading)
  return {
    ledger() { return null },
    policy() { return { id: 'grain', zh: '以粮为纲', en: 'Grain first', plan: [] } },
    palette() { return [] }, trade() { return null }, setTool() {}, setPending() {},
    select() {}, setSave() {}, setSpeed() {}, setWeather() {}, setJourneys() {}, overview() {}, zoomIn() {}, zoomOut() {}, zoomBy() {}, turn() {},
    camera() { return { zoom: 1, minZoom: 0.35, maxZoom: 4 } },
    picture(width, height, type = 'image/jpeg') { const out = document.createElement('canvas'); out.width = width; out.height = height; return new Promise((r) => out.toBlob((b) => r(b), type)) },
    destroy() { el.replaceChildren() },
  }
}`

interface Sent { key: string; command: Record<string, unknown> }
async function openTown(page: Page, theme: 'light' | 'dark', language: 'zh' | 'en', region: unknown = fixture('region-as-thriving')) {
  await prepare(page, theme, true, 'user', language)
  const scene = town()
  const sent: Sent[] = []
  await page.route('**/town-viewer/viewer.js*', (route) => route.fulfill({ contentType: 'text/javascript', body: FAKE_VIEWER }))
  await page.route('**/api/v1/town**', async (route) => {
    const request = route.request()
    const at = new URL(request.url()).pathname.replace(/^\/api\/v1/, '')
    if (at === '/town/state') return route.fulfill(ok(fixture('state-ready')))
    if (at === '/town/save') return route.fulfill({ contentType: 'application/json', body: '{"format":"inkline-town","version":1}' })
    if (at === '/town/region') return route.fulfill(ok(region))
    if (at.startsWith('/town/dealings')) return route.fulfill(ok(fixture('dealings')))
    if (at === '/town/picture') return request.method() === 'PUT' ? route.fulfill(ok(null)) : route.fulfill({ status: 404, json: { code: 404, message: 'no picture' } })
    if (at === '/town/commands' && request.method() === 'POST') {
      const body = request.postDataJSON() as Sent
      sent.push(body)
      const view = { id: String(100 + sent.length), key: body.key, kind: Object.keys(body.command)[0], command: body.command, state: 'queued', createdAt: '2026-12-09T05:00:00Z' }
      scene.commands = [view, ...scene.commands]
      return route.fulfill(ok(view))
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

for (const theme of ['light', 'dark'] as const) for (const language of ['zh', 'en'] as const) {
  test(`${theme} ${language}: the campaign, what waits for an answer, and the cowshed`, async ({ page }) => {
    const sent = await openTown(page, theme, language)
    const card = page.getByTestId('town-campaign')
    await expect(card).toBeVisible()
    await expect(page.getByTestId('town-campaign-wave')).toHaveText(language === 'zh' ? '清理阶级队伍 · 高潮' : 'Cleansing the class ranks · at its height')
    await expect(page.getByTestId('town-campaign-pending')).toHaveCount(2)
    await expect(page.getByTestId('town-campaign-today').locator('li')).toHaveCount(3)
    await expect(page.getByTestId('town-campaign-losses')).toContainText(language === 'zh' ? '身亡 2' : 'Died 2')
    await expect(page.getByTestId('town-control').locator('[data-domain="events"]')).toHaveAttribute('data-mode', 'manual')
    // The player answers the struggle session: 保护技术骨干.
    await page.getByTestId('town-campaign-pending').first().locator('[data-choice="protect"]').click()
    await expect.poll(() => sent.length).toBe(1)
    expect(sent[0]!.command).toEqual({ respond: { event: `${DAY}:struggle`, choice: 'protect' } })
    await expect(page.getByTestId('town-campaign-pending').first().getByTestId('town-campaign-answered')).toBeVisible()
    // 平反 for the three held: 36 points from a fund of 80.
    await page.getByTestId('town-campaign-rehabilitate').click()
    await expect.poll(() => sent.length).toBe(2)
    expect(sent[1]!.command).toEqual({ rehabilitate: true })
    await page.getByTestId('town-campaign-stance').locator('[data-stance="protective"]').click()
    await expect.poll(() => sent.length).toBe(3)
    expect(sent[2]!.command).toEqual({ stance: 'protective' })
    await page.mouse.move(1, 1)
    await card.screenshot({ path: test.info().outputPath(`campaign-card-${theme}-${language}.png`) })
    await audit(page, test.info(), `town-campaign-${theme}-${language}`)
  })
}

test('a site the campaign stopped says why, and offers no restart', async ({ page }) => {
  await openTown(page, 'light', 'zh')
  await page.evaluate(() => (window as unknown as { __town: { inspect: (r: unknown) => void } }).__town.inspect({
    type: 'building', id: 9, kind: 'smithy', sector: 2, level: 0, hall: false, status: 'paused', staff: { needed: 2, assigned: 0 }, makes: null, serves: null,
    stock: [], cap: null, carriers: 0, site: null, condition: 1, fire: 0.1, health: 0.1, order: 0.2, burning: false, cell: { x: 14, y: 11 }, paused: true, upgradable: false,
    campaign: { why: 'struggle', until: 20446 },
  }))
  await expect(page.getByTestId('town-inspector-campaign')).toHaveText('因批斗会停工，12月24日复工。')
  await expect(page.getByTestId('town-inspector-orders').locator('[data-order="resume"]')).toHaveCount(0)
  await page.mouse.move(1, 1)
  await page.getByTestId('town-inspector').screenshot({ path: test.info().outputPath('inspector-campaign.png') })
  await audit(page, test.info(), 'town-inspector-campaign')
})

test('phone: the campaign card reads in one column, its answers wrap and nothing scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openTown(page, 'light', 'zh')
  const card = page.getByTestId('town-campaign')
  await card.scrollIntoViewIfNeeded()
  await expect(card).toBeVisible()
  const width = await card.evaluate((el) => el.getBoundingClientRect().width)
  for (const button of await card.locator('.ag-town-answers button').all()) {
    const box = await button.boundingBox()
    expect(box!.width).toBeLessThanOrEqual(width)
  }
  await page.mouse.move(1, 1)
  await card.screenshot({ path: test.info().outputPath('campaign-card-phone.png') })
  await audit(page, test.info(), 'town-campaign-phone')
})

/** The county in a hot campaign: towns of the higher levels, today's events, leanings, a pair broken off and hostile. */
const campaignRegion = () => {
  const r = fixture('region-as-thriving')
  const levels = [9, 4, 6, 11]
  const events = [['fighting', 'rally'], ['parade'], undefined, ['struggle']]
  r.towns = r.towns.map((town: Record<string, unknown>, i: number) => ({ ...town, tier: levels[i % levels.length], leaning: { fervour: [80, 45, 20, 90][i % 4], alignment: [60, -50, 5, -70][i % 4] }, ...(events[i % 4] ? { events: events[i % 4] } : {}) }))
  const [a, b] = r.links[0]
  r.relations = [{ a, b, relation: { score: -72, level: 'strained' }, severed: true, hostile: true }, ...(r.relations ?? []).filter((x: { a: string; b: string }) => !(x.a === a && x.b === b))]
  return r
}
for (const theme of ['light', 'dark'] as const) {
  test(`${theme}: the county map signs every level, marks today’s events and leanings, and the pairs set against each other`, async ({ page }) => {
    await openTown(page, theme, 'zh', campaignRegion())
    const map = page.getByTestId('town-region-map')
    await map.scrollIntoViewIfNeeded()
    await expect(map.locator('.ag-map-key-symbol')).toHaveCount(12)
    await expect(map.locator('[data-testid="town-region-event"]').first()).toBeVisible()
    await expect(map.locator('svg.ag-region-map circle.ag-map-leaning').first()).toBeVisible()
    await expect(map.locator('.ag-region-link[data-hostile]')).toHaveCount(1)
    await page.mouse.move(1, 1)
    await map.screenshot({ path: test.info().outputPath(`county-map-${theme}.png`) })
    await audit(page, test.info(), `town-county-campaign-${theme}`)
  })
}

/**
 * Every feature at once, as a heavy customer's town has them (stages 18–21): a 巨构都市 with districts, its quota, its
 * land and a shipment under way, the player holding events in a hot campaign, and the county map in conflict.
 */
const everything = () => {
  const t = town()
  t.tier = { index: 9, from: 400000, settlement: { zh: '巨构都市', en: 'Megastructure city' }, official: { zh: '市长', en: 'Mayor' }, seat: { zh: '市委', en: 'City committee' }, suffix: '市', hall: 2, rank: 3, homes: [320, 320], minutes: [407.5, 407.5] }
  t.next = { index: 10, from: 650000, settlement: { zh: '穹顶城', en: 'Arcology' }, official: { zh: '市长', en: 'Mayor' }, seat: { zh: '市委', en: 'City committee' }, suffix: '市', hall: 2, rank: 3, homes: [320, 320], minutes: [407.5, 407.5] }
  t.points = 420000
  t.progress = 0.08
  t.growth = { rule: 'ag-town-18', builtHomes: 320, earnedHomes: 320, pendingHomes: 0, waterworks: 9, power: 8, industry: 6, protection: 0.7, earnedHouseholds: 15000,
    metro: { version: 1, households: 14800, core: 320, districts: 14480, kept: 14800, earnedCore: 320, list: Array.from({ length: 24 }, (_, i) => ({ kind: i % 6 === 5 ? 'works' : 'megablock', households: 600, storeys: 90 + i, ring: 1 + Math.floor(i / 8), slot: i % 8 })) },
    quota: { version: 1, kinds: [{ kind: 'market', sector: 3, used: 6, cap: 6 }], sectors: [{ sector: 1, used: 40, cap: 49 }, { sector: 2, used: 20, cap: 24 }, { sector: 3, used: 30, cap: 33 }],
      ratings: { industry: { level: 6, heavy: 3, heavyCap: 4 }, power: { level: 8 }, waterworks: { level: 9, farms: 12 } } } }
  t.land = { kind: 'riverPlain', fertility: 1.6, water: 1.5, timber: 0.9, stone: 0.7, fish: 1.2, harshness: 0.19, river: true, coast: false, lake: true, drawn: false,
    livelihood: { homes: 300, fed: 0.82, provided: 0.55, sick: 0.06 },
    plan: { kind: 'riverPlain', blocked: 0.2, cells: { land: 2206, river: 228, lake: 145, field: 743 }, river: { width: 5, navigable: true }, coast: false, bridges: 2, water: { kind: 'wharf', on: 'river', berths: 2, quay: 6, outer: false, narrowest: 3, vessel: 6 }, air: { kind: 'airfield', length: 40, outer: false } } }
  return t
}
for (const [width, height] of [[390, 844], [1440, 900]] as const) for (const theme of ['light', 'dark'] as const) {
  test(`${width}px ${theme}: the whole town page with every feature at once reads cleanly`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await prepare(page, theme, true, 'user', 'zh')
    const scene = everything()
    await page.route('**/town-viewer/viewer.js*', (route) => route.fulfill({ contentType: 'text/javascript', body: FAKE_VIEWER }))
    await page.route('**/api/v1/town**', async (route) => {
      const at = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, '')
      if (at === '/town/state') return route.fulfill(ok(fixture('state-ready')))
      if (at === '/town/save') return route.fulfill({ contentType: 'application/json', body: '{"format":"inkline-town","version":1}' })
      if (at === '/town/region') return route.fulfill(ok(campaignRegion()))
      if (at.startsWith('/town/dealings')) return route.fulfill(ok(fixture('dealings')))
      if (at === '/town/picture') return route.fulfill({ status: 404, json: { code: 404, message: 'no picture' } })
      return route.fulfill(ok(scene))
    })
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto('/town', { waitUntil: 'networkidle' })
    await expect(page.getByTestId('town-viewer')).toHaveAttribute('data-state', 'ready')
    for (const id of ['town-campaign', 'town-control', 'town-households', 'town-land', 'town-region-map']) await expect(page.getByTestId(id)).toBeVisible()
    // No placeholder or broken figure anywhere on the page.
    expect(await page.getByTestId('town-page').innerText()).not.toMatch(/NaN|undefined|null|\{\w+\}/)
    expect(errors).toEqual([])
    // The town keeps its own height beside a long side column: on a wide screen it fits the window, its camera bar in view.
    if (width >= 1024) {
      const stage = (await page.getByTestId('town-viewer').boundingBox())!
      expect(stage.height).toBeLessThanOrEqual(height * 0.85)
      await expect(page.getByTestId('town-camera')).toBeInViewport()
    }
    await page.mouse.move(1, 1)
    await page.screenshot({ path: test.info().outputPath(`whole-page-${width}-${theme}.png`), fullPage: true })
    await audit(page, test.info(), `town-everything-${width}-${theme}`)
  })
}
