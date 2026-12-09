// Usage Town (用量小镇) in a real browser (ag-system.css §21). The town viewer itself (frontend/public/town/viewer.js)
// belongs to the town engine; here a small stand-in module draws a plain canvas and records how the page called it.
// Checks the identity model the owner set on 5 December 2026: the customer can tell their own town at a glance, and
// every other town is only a generated name, with no account data. Also checks the page in both themes, the dashboard
// card's way in, and the sidebar entry following GET /api/v1/town/state.
import { readFileSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { audit } from './audit'
import { prepare, user } from './fixtures'

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../src/components/town/__tests__/fixtures/${name}.json`, import.meta.url), 'utf8'))
const ok = (data: unknown) => ({ json: { code: 0, data } })
const emptyRegion = { enabled: true, size: 48, towns: [], links: [], news: [] }
const thriving = { town: fixture('town-thriving'), region: fixture('region-as-thriving'), state: fixture('state-ready') }
const dealings = fixture('dealings')

const FAKE_VIEWER = `
const record = (window.__town ??= { mounts: [], destroyed: 0, pictures: [], overviews: 0, saves: 0, turns: [], speeds: [], weathers: [] })
const hex = (n) => '#' + Number(n).toString(16).padStart(6, '0')
export async function mountTown(el, options) {
  const canvas = document.createElement('canvas')
  const box = el.getBoundingClientRect()
  canvas.width = Math.max(2, Math.round(box.width))
  canvas.height = Math.max(2, Math.round(box.height))
  canvas.style.cssText = 'display:block;width:100%;height:100%'
  const palette = options.palette || {}
  const dusk = options.theme === 'dark'
  const g = canvas.getContext('2d')
  g.fillStyle = hex(palette.land ?? (dusk ? 0x1f1f1f : 0xf0f2ec))
  g.fillRect(0, 0, canvas.width, canvas.height)
  g.strokeStyle = hex(palette.ink ?? (dusk ? 0xffffff : 0x3d4943))
  g.lineWidth = 2
  g.strokeRect(canvas.width * 0.35, canvas.height * 0.35, canvas.width * 0.3, canvas.height * 0.3)
  el.append(canvas)
  record.mounts.push({ locale: options.locale, theme: options.theme, palette: options.palette ?? null, speed: options.speed, weather: options.weather ?? null })
  let zoom = 1
  const camera = () => ({ zoom, minZoom: 0.35, maxZoom: 4 })
  const zoomTo = (next) => { zoom = Math.min(4, Math.max(0.35, next)); options.onCamera && options.onCamera(camera()) }
  setTimeout(() => options.onReady && options.onReady(), 20)
  // A test taps the town through this: the viewer's own picking is checked on the real viewer (town-world-review.mjs).
  record.inspect = (reading) => options.onInspect && options.onInspect(reading)
  record.selected = []
  return {
    ledger() { return record.ledger ?? null },
    policy() { return record.policy ?? null },
    select(id) { record.selected.push(id) },
    setSave() { record.saves++ },
    setSpeed(speed) { record.speeds.push(speed) },
    setWeather(day) { record.weathers.push(day) },
    setJourneys(journeys) { record.journeys = journeys },
    replayJourney(id, part) { (record.replays ??= []).push({ id, part }); return true },
    overview() { record.overviews++; zoomTo(1) },
    zoomIn() { zoomTo(zoom * 1.25) },
    zoomOut() { zoomTo(zoom * 0.8) },
    zoomBy(factor) { zoomTo(zoom * factor) },
    turn(direction) { record.turns.push(direction) },
    camera,
    picture(width, height, type = 'image/jpeg', quality, frame = 'camera') {
      record.pictures.push({ width, height, type, frame })
      const out = document.createElement('canvas')
      out.width = width
      out.height = height
      out.getContext('2d').drawImage(canvas, 0, 0, width, height)
      return new Promise((resolve, reject) => out.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('no picture'))), type, quality))
    },
    destroy() { record.destroyed++; el.replaceChildren() },
  }
}`

interface Scene { town: unknown; region: unknown; state: unknown }
interface ViewerRecord { speeds: number[]; mounts: Array<{ locale: string; theme?: string; palette: Record<string, number> | null; speed?: number; weather?: { sky: string } | null }>; destroyed: number; pictures: Array<{ width: number; height: number; type: string; frame: string }>; overviews: number; turns: number[] }

async function openTown(page: Page, theme: 'light' | 'dark', scene: Scene, path = '/town', language: 'zh' | 'en' = 'zh', viewer = FAKE_VIEWER) {
  await prepare(page, theme, true, 'user', language)
  const calls = { town: 0, pictures: 0, kept: null as Buffer | null }
  // The dev server asks for `viewer.js?import` (Vite marks runtime imports); the build asks for `viewer.js`.
  await page.route('**/town-viewer/viewer.js*', (route) => route.fulfill({ contentType: 'text/javascript', body: viewer }))
  await page.route('**/api/v1/town**', (route) => {
    const request = route.request()
    const at = new URL(request.url()).pathname.replace(/^\/api\/v1/, '')
    if (at === '/town/state') return route.fulfill(ok(scene.state))
    if (at === '/town/save') return route.fulfill({ contentType: 'application/json', body: '{"format":"inkline-town","version":1}' })
    if (at === '/town/region') return route.fulfill(ok(scene.region))
    if (at.startsWith('/town/dealings')) return route.fulfill(ok({ ...dealings, inTransit: [
      { good: 'fish', amount: 10, state: 'arriving' }, { good: 'wool', amount: 5, state: 'storage' },
    ] }))
    if (at === '/town/picture') {
      if (request.method() === 'PUT') {
        calls.pictures++
        calls.kept = request.postDataBuffer()
        return route.fulfill(ok(null))
      }
      return calls.kept ? route.fulfill({ contentType: 'image/jpeg', body: calls.kept }) : route.fulfill({ status: 404, json: { code: 404, message: 'no picture' } })
    }
    calls.town++
    return route.fulfill(ok(scene.town))
  })
  // Polling/dev-server traffic can outlive a ready page. Each case asserts the
  // relevant view or viewer state rather than requiring every request to stop.
  await page.goto(path, { waitUntil: 'domcontentloaded' })
  return calls
}

const viewerRecord = (page: Page) => page.evaluate(() => (window as unknown as { __town?: ViewerRecord }).__town ?? null)
/** Sum of a 0xRRGGBB colour's channels: under 384 reads as dark paper, over as light. */
const lightness = (colour: number) => ((colour >> 16) & 255) + ((colour >> 8) & 255) + (colour & 255)

for (const language of ['zh', 'en'] as const) for (const theme of ['light', 'dark'] as const) {
  test(`geography and water-air freight remain readable and replayable ${language} ${theme}`, async ({ page }, info) => {
    const scene = structuredClone(thriving)
    scene.town.land = { kind: 'riverPlain', fertility: 1.6, water: 1.5, timber: .9, stone: .7, fish: 1.2, harshness: .19,
      river: true, coast: false, lake: true, drawn: false, livelihood: { homes: 80, fed: .95, provided: .6, sick: .05 },
      plan: { kind: 'riverPlain', blocked: .2, cells: { land: 2206, river: 228, lake: 145, field: 743 },
        river: { width: 5, navigable: true }, coast: false, bridges: 2,
        water: { kind: 'wharf', on: 'river', berths: 2, quay: 8, outer: false, narrowest: 3, vessel: 3.8 },
        air: { kind: 'airstrip', length: 28, outer: false } } }
    scene.town.journeys = [{ id: 'synthetic-flight-leg', mode: 'air', vessel: 'biplane', out: false,
      departsAt: '2026-12-09T01:00:00Z', arrivesAt: '2026-12-09T04:35:00Z', bearing: 1,
      cargo: [{ good: 'stone', amount: 8 }], load: 8, trips: 1, freight: 121, paid: 121 }]
    await openTown(page, theme, scene, '/town', language)
    await expect(page.getByTestId('town-viewer')).toHaveAttribute('data-state', 'ready')
    const land = page.getByTestId('town-land')
    await expect(land.getByTestId('town-land-kind')).toHaveText(language === 'zh' ? '河谷平原' : 'River plain')
    await expect(land.getByTestId('town-land-blocked')).toContainText('20%')
    await expect(land.getByTestId('town-land-river')).toContainText('50')
    await expect(land.getByTestId('town-journey-cargo')).toContainText('8')
    await expect(land.getByTestId('town-journey-load')).toContainText('121')
    await land.getByTestId('town-journey-watch-synthetic-flight-leg').click()
    await expect.poll(() => page.evaluate(() => (window as any).__town.replays)).toEqual([{ id: 'synthetic-flight-leg', part: 'arrival' }])
    // In-card bounds detect text clipped by the card even when the document itself has no overflow.
    for (const width of info.project.name === 'phone' ? [390, 320] : [1440]) {
      await page.setViewportSize({ width, height: width < 500 ? 700 : 900 })
      await land.scrollIntoViewIfNeeded()
      const outside = await land.evaluate(card => { const box = card.getBoundingClientRect(); return [...card.querySelectorAll('p,li,button,dt,dd,b,small')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.left < box.left - 1 || r.right > box.right + 1) }).map(el => el.tagName) })
      expect(outside).toEqual([])
    }
    await audit(page, info, `geography-freight-${language}-${theme}`)
  })
}

for (const language of ['zh', 'en'] as const) for (const theme of ['light', 'dark'] as const) {
  test(`the highest city level and household ledger fit ${language} ${theme}`, async ({ page }) => {
    const scene = structuredClone(thriving)
    scene.town.tier = { ...scene.town.tier, index: 11, from: 1_000_000,
      settlement: { zh: '终极城景', en: 'Ultimate cityscape' },
      official: { zh: '市长', en: 'Mayor' }, seat: { zh: '市委', en: 'City committee' }, rank: 3 }
    scene.town.next = null
    scene.town.points = 2_000_000
    // Synthetic API data for the page's largest numbers; actual district meshes
    // and engine saves have a separate real-viewer acceptance probe.
    scene.town.growth = { rule: 'ag-town-18', builtHomes: 320, earnedHomes: 320, pendingHomes: 0,
      waterworks: 8, power: 5, industry: 2, protection: .7, commitment: 0, upgradesPending: false,
      earnedHouseholds: 100_000, metro: { version: 1, households: 100_000, core: 320, districts: 99_680,
        list: [{ kind: 'arcology', households: 99_680, storeys: 300, ring: 1, slot: 0 }] } }
    await openTown(page, theme, scene, '/town', language)
    await expect(page.getByTestId('town-viewer')).toHaveAttribute('data-state', 'ready')
    await expect(page.getByTestId('town-head')).toContainText(language === 'zh' ? '终极城景' : 'Ultimate cityscape')
    await expect(page.getByTestId('town-households')).toContainText(/100,?000/)
    const ledger = page.getByTestId('town-build-ledger')
    await ledger.scrollIntoViewIfNeeded()
    await page.evaluate(async () => { await document.fonts.ready })
    const outsideText = () => ledger.evaluate((node) => {
      const card = node.getBoundingClientRect(), walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
      const outside: Array<{ text: string; left: number; right: number }> = []
      while (walker.nextNode()) {
        if (!walker.currentNode.textContent?.trim()) continue
        const range = document.createRange(); range.selectNodeContents(walker.currentNode)
        for (const rect of range.getClientRects()) if (rect.width > 0 && (rect.left < card.left - 1 || rect.right > card.right + 1)) {
          outside.push({ text: walker.currentNode.textContent, left: rect.left - card.left, right: rect.right - card.right })
        }
      }
      return outside
    })
    expect(await outsideText()).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    await page.screenshot({ path: test.info().outputPath('highest-level-households.png'), fullPage: true })
    // A core still being built must not be counted as standing households.
    scene.town.growth.metro = { ...scene.town.growth.metro, households: 99_692, core: 12, kept: 100_000, earnedCore: 320 }
    scene.town.growth.builtHomes = 12
    scene.town.growth.pendingHomes = 308
    scene.town.version++
    await page.getByTestId('town-refresh').click()
    await expect(page.getByTestId('town-households')).toContainText(/99,?692/)
    await expect(page.getByTestId('town-core-building')).toContainText('12')
    await expect(page.getByTestId('town-core-building')).toContainText('320')
    expect(await outsideText()).toEqual([])
    await page.screenshot({ path: test.info().outputPath('highest-level-core-in-progress.png'), fullPage: true })
    await audit(page, test.info(), `highest-level-households-${language}-${theme}`)
  })
}

for (const theme of ['light', 'dark'] as const) {
  test(`${theme} your town is marked as yours, and every other town is only a generated name`, async ({ page }) => {
    const calls = await openTown(page, theme, thriving)
    await expect(page.getByTestId('town-viewer')).toHaveAttribute('data-state', 'ready')
    await expect(page.getByTestId('town-name')).toHaveText('石原屯')
    await expect(page.locator('[data-testid="town-head"] .ag-seal[data-mine]')).toHaveCount(1)

    // Exactly one town on the region map is the customer's, and only it says so.
    const map = page.getByTestId('town-region-map')
    await expect(map.getByTestId('town-region-mine')).toHaveCount(1)
    await expect(map.getByTestId('town-region-mine')).toHaveAttribute('aria-label', /你的/)
    const others = map.getByTestId('town-region-town')
    await expect(others).toHaveCount(3)
    for (const other of await others.all()) await expect(other).not.toHaveAttribute('aria-label', /你的/)

    // Dealings: the customer's own town in bold as theirs; strangers' news dated by the region's day, with no time.
    const news = page.getByTestId('town-news')
    const marked = news.locator('li[data-mine] .ag-town-mine')
    expect(await marked.count()).toBeGreaterThan(0)
    for (const mark of await marked.all()) await expect(mark).toHaveText('你的石原屯')
    await expect(news.locator('li:not([data-mine]) time').first()).toHaveText('2026/12/06')

    // Nothing on the town page names or reaches the customer's account.
    const text = await page.getByTestId('town-page').innerText()
    expect(text).not.toContain(user.email)
    expect(text).not.toContain(user.username)
    expect(text).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/)

    // The one message comes first, and the growth card counts in the town's own unit, never yuan.
    await expect(page.getByTestId('town-message')).toHaveText('持续使用 AG，你的小镇就会成长')
    await expect(page.getByTestId('town-page')).not.toContainText('¥')
    await expect(page.getByTestId('town-fund')).toContainText('公积金')

    // The viewer draws on AG's paper on a light page and at its own dusk on a dark one (owner: dark was "too hard to
    // see"), inside the stage, and keeps one private picture for the card.
    const record = await viewerRecord(page)
    expect(record?.mounts).toHaveLength(1)
    expect(record!.mounts[0]!.locale).toBe('zh')
    expect(record!.mounts[0]!.theme).toBe(theme)
    expect(record!.mounts[0]!.weather?.sky).toBe('snow')
    if (theme === 'dark') expect(record!.mounts[0]!.palette).toBeNull()
    else expect(lightness(record!.mounts[0]!.palette!.land!)).toBeGreaterThan(384)
    await expect.poll(() => calls.pictures).toBe(1)
    expect((await viewerRecord(page))!.pictures[0]).toEqual({ width: 1200, height: 630, type: 'image/jpeg', frame: 'overview' })
    expect(await page.evaluate(() => [...document.body.children].filter((el) => el.id !== 'app' && !el.matches('script, style, link, .toast-region, [class*="toast"]')).length)).toBe(0)

    await audit(page, test.info(), `town-${theme}`)
  })
}

test('switching the theme draws the town again, at dusk on a dark page', async ({ page }) => {
  await openTown(page, 'light', thriving)
  await expect(page.getByTestId('town-viewer')).toHaveAttribute('data-state', 'ready')
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await expect.poll(async () => (await viewerRecord(page))?.mounts.length).toBe(2)
  const record = (await viewerRecord(page))!
  expect(record.destroyed).toBe(1)
  expect(record.mounts.map((mount) => mount.theme)).toEqual(['light', 'dark'])
  expect(record.mounts[1]!.palette).toBeNull()
  await expect(page.getByTestId('town-viewer')).toHaveAttribute('data-state', 'ready')
})

test('the camera controls sit in the stage, read the zoom, and stop at its limits', async ({ page }) => {
  await openTown(page, 'light', thriving)
  const stage = page.getByTestId('town-viewer')
  await expect(stage).toHaveAttribute('data-state', 'ready')
  await page.evaluate(async () => { await document.fonts.ready })
  const bar = stage.getByTestId('town-camera')
  await expect(bar).toBeVisible()
  const [stageBox, barBox] = await Promise.all([stage.boundingBox(), bar.boundingBox()])
  expect(barBox!.x).toBeGreaterThanOrEqual(stageBox!.x)
  expect(barBox!.y + barBox!.height).toBeLessThanOrEqual(stageBox!.y + stageBox!.height)
  if (test.info().project.name === 'phone') expect((await page.getByTestId('town-zoom-in').boundingBox())!.height).toBeGreaterThanOrEqual(39)

  const zoom = page.getByTestId('town-zoom')
  const zoomIn = page.getByTestId('town-zoom-in')
  await expect(zoom).toHaveText('1.0×')
  for (let step = 0; step < 7; step += 1) await zoomIn.click()
  await expect(zoom).toHaveText('4.0×')
  await expect(zoomIn).toBeDisabled()
  await page.getByTestId('town-overview').click()
  await expect(zoom).toHaveText('1.0×')
  await expect(zoomIn).toBeEnabled()
  await page.getByTestId('town-turn-left').click()
  await page.getByTestId('town-turn-right').click()
  expect((await viewerRecord(page))!.turns).toEqual([-1, 1])
  // From the keyboard as well.
  await page.getByTestId('town-zoom-out').focus()
  await page.keyboard.press('Enter')
  await expect(zoom).toHaveText('0.8×')
})

test('a whole-city phone fit keeps a readable, nonzero zoom in the camera bar', async ({ page }) => {
  const phoneFit = FAKE_VIEWER.replace('let zoom = 1', 'let zoom = 0.0245').replaceAll('0.35', '0.012')
  await openTown(page, 'light', thriving, '/town', 'zh', phoneFit)
  const zoom = page.getByTestId('town-zoom')
  await expect(zoom).toHaveText('0.025×')
  await page.getByTestId('town-zoom-out').click()
  await expect(zoom).toHaveText('0.020×')
  await page.getByTestId('town-zoom-in').click()
  await expect(zoom).toHaveText('0.025×')
  await page.evaluate(async () => { await document.fonts.ready })
  const [bar, readout] = await Promise.all([page.getByTestId('town-camera').boundingBox(), zoom.boundingBox()])
  expect(readout!.x).toBeGreaterThanOrEqual(bar!.x)
  expect(readout!.x + readout!.width).toBeLessThanOrEqual(bar!.x + bar!.width + 1)
  await page.screenshot({ path: test.info().outputPath('whole-city-small-zoom.png') })
})

test('camera readiness does not wait for unrelated background traffic', async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  let started = false
  let finished = false
  await page.route('**/__town_background_hold__', async (route) => {
    started = true
    await held
    await route.fulfill({ status: 204, body: '' })
    finished = true
  })
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      if (location.pathname === '/town') void fetch('/__town_background_hold__')
    }, { once: true })
  })
  try {
    await openTown(page, 'light', thriving)
    await expect(page.getByTestId('town-viewer')).toHaveAttribute('data-state', 'ready')
    await expect.poll(() => started).toBe(true)
    await page.getByTestId('town-zoom-in').click()
    await expect(page.getByTestId('town-zoom')).toHaveText('1.3×')
    expect(finished).toBe(false)
  } finally {
    release()
  }
})

test('the town can be paused, and starts paused for a visitor who asked for less motion', async ({ page }) => {
  await openTown(page, 'light', thriving)
  await expect(page.getByTestId('town-viewer')).toHaveAttribute('data-state', 'ready')
  expect((await viewerRecord(page))!.mounts[0]!.speed).toBe(1)
  const motion = page.getByTestId('town-motion')
  await expect(motion).toHaveAttribute('aria-label', '暂停')
  await motion.click()
  await expect(motion).toHaveAttribute('aria-label', '播放')
  expect((await viewerRecord(page))!.speeds).toEqual([0])
  // A theme switch draws the town again and keeps it paused.
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await expect.poll(async () => (await viewerRecord(page))?.mounts.length).toBe(2)
  expect((await viewerRecord(page))!.mounts[1]!.speed).toBe(0)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId('town-viewer')).toHaveAttribute('data-state', 'ready')
  expect((await viewerRecord(page))!.mounts.at(-1)!.speed).toBe(0)
  await expect(page.getByTestId('town-motion')).toHaveAttribute('aria-label', '播放')
})

test('a neighbour on the map tells its name, size and state, and nothing about its owner', async ({ page }) => {
  await openTown(page, 'light', thriving)
  const stranger = page.getByTestId('town-region-town').first()
  await stranger.focus()
  const tip = page.getByTestId('town-region-tip')
  await expect(tip).toBeVisible()
  await expect(tip).toContainText(/屯|村|镇|市/)
  await expect(tip).not.toContainText('你的')
  await expect(tip).not.toContainText(user.username)
  await page.getByTestId('town-region-mine').focus()
  await expect(tip).toContainText('你的')
})

test('famine is said with an icon and a word, and only the icon and the bar carry the colour', async ({ page }) => {
  await openTown(page, 'light', { town: fixture('town-famine'), region: fixture('region-as-famine'), state: { ...fixture('state-ready'), condition: 'famine' } })
  const state = page.getByTestId('town-state')
  await expect(state).toHaveAttribute('data-tone', 'crit')
  await expect(state).toHaveText('断粮')
  await expect(state.locator('svg')).toHaveCount(1)
  const granary = page.getByTestId('town-provisions')
  await expect(granary).toHaveAttribute('data-tone', 'crit')
  await expect(granary).toContainText('已断粮 30 天')
  // The figure stays in ink, like every other figure on the page.
  const ink = (selector: string) => page.locator(selector).evaluate((el) => getComputedStyle(el).color)
  expect(await ink('[data-testid="town-provisions"] .ag-town-figure')).toBe(await ink('[data-testid="town-message"]'))
  expect(await state.evaluate((el) => getComputedStyle(el).color)).toBe(await ink('[data-testid="town-name"]'))
  await audit(page, test.info(), 'town-famine')
})

test('a town being founded waits with a note and draws nothing yet', async ({ page }) => {
  await openTown(page, 'light', { town: fixture('town-founding'), region: emptyRegion, state: fixture('state-not-founded') })
  await expect(page.getByTestId('town-stage')).toContainText('正在为你建镇')
  expect((await viewerRecord(page))?.mounts.length ?? 0).toBe(0)
  await expect(page.getByTestId('town-export')).toBeDisabled()
})

test('the sidebar offers 用量小镇 while the town is on, and the dashboard card enters it', async ({ page }) => {
  const calls = await openTown(page, 'light', thriving, '/dashboard')
  await expect(page.locator('aside.sidebar a[href="/town"]')).toHaveCount(1)
  const card = page.getByTestId('town-card')
  await expect(card).toBeVisible()
  await expect(page.getByTestId('town-card-name')).toHaveText('石原屯')
  expect(calls.town).toBe(1)
  await page.getByTestId('town-card-enter').click()
  await expect(page).toHaveURL(/\/town$/)
  await expect(page.getByTestId('town-name')).toHaveText('石原屯')
})

test('with the town switched off there is no entry, no card and no town', async ({ page }) => {
  const calls = await openTown(page, 'light', { town: fixture('town-disabled'), region: emptyRegion, state: fixture('state-disabled') }, '/dashboard')
  await expect.poll(() => calls.town).toBe(1)
  await expect(page.getByTestId('town-card')).toHaveCount(0)
  await expect(page.locator('aside.sidebar a[href="/town"]')).toHaveCount(0)
  await page.goto('/town', { waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId('town-disabled')).toBeVisible()
  await expect(page.getByTestId('town-head')).toHaveCount(0)
})

// Owner, 7 December 2026: show the town's figures (food and the rest) and let players deal with each other, in the period's
// own terms. Tapping reads a building or home over the stage (under it on a phone); the ledger and the dealings sit below.
for (const theme of ['light', 'dark'] as const) {
  test(`${theme} a tapped building reads in the period's words, with the town ledger and neighbourly dealings`, async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __town: Record<string, unknown> }).__town = {
        mounts: [], destroyed: 0, pictures: [], overviews: 0, saves: 0, turns: [], speeds: [], weathers: [],
        ledger: {
          homes: 40, people: { settlers: 60, citizens: 200, burghers: 0, total: 260 }, labour: { jobs: 66, employed: 60 },
          needs: [{ need: 'bread', met: 25, of: 30 }, { need: 'cloth', met: 12, of: 30 }, { need: 'faith', met: 28, of: 30 }],
          larder: { stored: 60, eaten: 72, rotted: 4 }, stores: [{ good: 'planks', amount: 63 }, { good: 'wheat', amount: 193 }, { good: 'flour', amount: 129 }, { good: 'cloth', amount: 55 }],
          spirit: 40, sectors: { 1: 17, 2: 12, 3: 6 }, works: { working: 23, starved: 6, blocked: 5, idle: 1 }, sites: 2, sick: 1, burning: 0, fields: 55, parks: 12, ruins: 0,
        },
        policy: { id: 'sidelines', zh: '多种经营', en: 'Mixed sidelines', works: [{ kind: 'fishPonds', zh: '鱼塘', en: 'Fish ponds', sector: 1 }, { kind: 'textileMill', zh: '纺织厂', en: 'Textile mill', sector: 2 }, { kind: 'canteen', zh: '食堂', en: 'Canteen', sector: 3 }] },
      }
    })
    await openTown(page, theme, thriving)
    await expect(page.getByTestId('town-viewer')).toHaveAttribute('data-state', 'ready')
    await expect(page.getByTestId('town-ledger')).toContainText('260 人 · 40 户')
    await expect(page.getByTestId('town-policy')).toContainText('多种经营')
    await expect(page.getByTestId('town-deal-neighbour')).toHaveCount(2)
    await expect(page.getByTestId('town-offer')).toHaveCount(2)
    await expect(page.getByTestId('town-shipments')).toContainText('10 鲜鱼')
    await expect(page.getByTestId('town-shipments')).toContainText('等待库位')
    await expect(page.getByTestId('town-ledger-settled')).toContainText('不计入可用库存')
    await page.evaluate(() => (window as unknown as { __town: { inspect: (r: unknown) => void } }).__town.inspect({
      type: 'building', id: 665, kind: 'mill', sector: 2, level: 1, hall: false, status: 'starved', staff: { needed: 4, assigned: 3 },
      makes: { input: 'wheat', inputs: 2, output: 'flour', batch: 1, seconds: 4, progress: 0.45, made: 248 }, serves: null,
      stock: [{ good: 'wheat', amount: 3 }, { good: 'flour', amount: 6 }], cap: 8, carriers: 2, site: null,
      condition: 0.92, fire: 0.08, health: 0.35, order: 0.1, burning: false,
    }))
    const inspector = page.getByTestId('town-inspector')
    await expect(inspector).toContainText('碾坊')
    await expect(inspector).toContainText('2 小麦 → 1 面粉')
    await expect(inspector).toContainText('等原料')
    // The ledger and dealings say nothing about anyone's account, and nothing in yuan.
    const text = await page.getByTestId('town-page').innerText()
    expect(text).not.toContain(user.email)
    expect(text).not.toContain('¥')
    await audit(page, test.info(), `town-interaction-${theme}`)
    // Opening a trade form keeps the page in one column of frames.
    await page.getByTestId('town-offer-open').nth(1).click()
    await expect(page.getByTestId('town-deal-form')).toBeVisible()
    await audit(page, test.info(), `town-interaction-form-${theme}`)
    await page.getByTestId('town-inspector-close').click()
    await expect(inspector).toHaveCount(0)
    expect(await page.evaluate(() => (window as unknown as { __town: { selected: unknown[] } }).__town.selected)).toEqual([null])
  })
}

for (const language of ['zh', 'en'] as const) for (const theme of ['light', 'dark'] as const) {
  test(`mine water ${language} ${theme} explains the server's stoppage and drainage`, async ({ page }) => {
    await openTown(page, theme, thriving, '/town', language)
    await expect(page.getByTestId('town-viewer')).toHaveAttribute('data-state', 'ready')
    const mine = {
      type: 'building', id: 665, kind: 'mine', sector: 2, level: 1, hall: false, status: 'paused',
      staff: { needed: 4, assigned: 4 }, makes: { input: null, inputs: 0, output: 'ore', batch: 1, seconds: 4, progress: .4, made: 248 },
      serves: null, stock: [{ good: 'ore', amount: 2 }], cap: 8, carriers: 2, site: null,
      condition: .92, fire: .08, health: .35, order: .1, burning: false,
      environment: { day: 20795, water: .8, rate: 0, reason: 'recovering', pumpLevel: 3, powered: true, tools: true, fuel: true, fuelUsed: 1.25, toolsUsed: .125, pumping: true }
    }
    await page.evaluate(reading => (window as unknown as { __town: { inspect: (r: unknown) => void } }).__town.inspect(reading), mine)
    const inspector = page.getByTestId('town-inspector')
    // The English panel can be taller than a phone viewport. Scroll to its reading's heading,
    // rather than centering the entire panel underneath the sticky site header.
    await page.getByTestId('town-inspector-title').evaluate(el => el.scrollIntoView({ block: 'center' }))
    await expect(inspector.locator('[data-row="mine-water"]')).toContainText(language === 'zh' ? '抽排恢复中' : 'Draining before reopening')
    await expect(inspector.locator('[data-row="mine-water"]')).toContainText('0%')
    await expect(inspector.locator('[data-row="mine-drainage"]')).toContainText(language === 'zh' ? '供电保障可用' : 'Power service available')
    await expect(inspector.locator('[data-row="mine-drainage"]')).toContainText(language === 'zh' ? '木材 1.25、工具 0.125' : '1.25 wood fuel, 0.125 repair tools')
    const visibleTitle = await page.getByTestId('town-inspector-title').evaluate(el => {
      const header = document.querySelector('.ag-app-header')!.getBoundingClientRect()
      return el.getBoundingClientRect().top >= header.bottom
    })
    expect(visibleTitle).toBe(true)
    await audit(page, test.info(), `mine-water-${language}-${theme}`)
    await page.screenshot({ path: test.info().outputPath('mine-inspector.png'), fullPage: true })
    await page.evaluate(reading => (window as unknown as { __town: { inspect: (r: unknown) => void } }).__town.inspect({ ...reading,
      status: 'working', environment: { ...reading.environment, water: .1, rate: 1, reason: 'noFuel', fuel: false, tools: false, pumping: false }
    }), mine)
    await expect(inspector.locator('[data-row="mine-drainage"]')).toContainText(language === 'zh' ? '等待木材燃料' : 'Awaiting wood fuel')
    await expect(inspector.locator('[data-row="mine-drainage"]')).toContainText(language === 'zh' ? '等待机修工具' : 'Awaiting repair tools')
    await expect(inspector.locator('[data-row="mine-water"]')).toContainText(language === 'zh' ? '当前作业能力 100%' : 'Current working capacity 100%')
    await audit(page, test.info(), `mine-supplies-${language}-${theme}`)
    await page.screenshot({ path: test.info().outputPath('mine-awaiting-supplies.png'), fullPage: true })
  })

  test(`strict prosperity ${language} ${theme} separates supplies from achieved development`, async ({ page }) => {
    const scene = { ...thriving, town: { ...thriving.town, prosperity: {
      stage: 'starting', contribution30: .01, qualifyingWeeks: 0, lifetimeWeeks: 0, commitment: 0,
      tenureDays: 0, workplaces: 0, requiredContribution: 4800, requiredWeeks: 4,
      requiredWeekContribution: 560, requiredTenure: 28, requiredHomes: 160, requiredResidents: 320, requiredWorkplaces: 24,
      checks: { volume: false, continuity: false, construction: false, production: false, infrastructure: false, supply: true },
    } } }
    await openTown(page, theme, scene, '/town', language)
    await expect(page.getByTestId('town-state')).toHaveText(language === 'zh' ? '运转正常' : 'Operating normally')
    const panel = page.getByTestId('town-prosperity')
    await expect(panel.locator('header strong')).toHaveText(language === 'zh' ? '起步建设' : 'Taking root')
    await panel.locator('summary').click()
    await expect(panel.locator('li[data-met="false"]')).toHaveCount(5)
    await expect(panel).toContainText('4,800')
    await panel.scrollIntoViewIfNeeded()
    await audit(page, test.info(), `strict-prosperity-low-${language}-${theme}`)
    scene.town.prosperity = { ...scene.town.prosperity, stage: 'prosperous', contribution30: 24000,
      qualifyingWeeks: 12, lifetimeWeeks: 12, commitment: 4, tenureDays: 90, workplaces: 40,
      checks: { volume: true, continuity: true, construction: true, production: true, infrastructure: true, supply: true } }
    await page.getByTestId('town-refresh').click()
    await expect(panel.locator('header strong')).toHaveText(language === 'zh' ? '生产兴旺' : 'Prosperous production')
    await expect(panel.locator('li[data-met="false"]')).toHaveCount(0)
    await panel.scrollIntoViewIfNeeded()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
    await audit(page, test.info(), `strict-prosperity-high-${language}-${theme}`)
  })
}
