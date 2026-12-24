import { EventEmitter } from 'node:events'
import { expect, test, type Page, type Request } from '@playwright/test'
import { gotoPortal, trackPageReads } from './page-readiness'
import { assertPairedGeometry, readPairedGeometry } from './paired-trend-geometry'

test('cancelled preparation reads cannot block the current document; current reads still must finish', async () => {
  // Replay the actual CI event ordering: request, committed main navigation,
  // then no terminal event for the abandoned intercepted request.
  const events = new EventEmitter()
  const mainFrame = {}
  const page = Object.assign(events, { mainFrame: () => mainFrame }) as unknown as Page
  const legacy = new Set<Request>()
  events.on('request', request => { if (new URL(request.url()).pathname.startsWith('/api/')) legacy.add(request) })
  events.on('requestfinished', request => legacy.delete(request))
  events.on('requestfailed', request => legacy.delete(request))
  const reads = trackPageReads(page)
  const request = (path: string, navigation = false) => ({
    url: () => `http://127.0.0.1${navigation ? path : `/api/v1/${path}`}`,
    isNavigationRequest: () => navigation,
    frame: () => mainFrame,
  }) as unknown as Request
  events.emit('request', request('auth/me'))
  events.emit('request', request('admin/compliance'))
  expect(reads.pending()).toHaveLength(2)
  events.emit('request', request('/admin/usage', true))
  events.emit('framenavigated', mainFrame)
  const current = request('admin/usage')
  events.emit('request', current)
  expect(reads.pending()).toEqual(['/api/v1/admin/usage'])
  let finished = false
  const waiting = reads().then(() => { finished = true })
  await Promise.resolve()
  expect(finished, 'A current critical read is not ignored with the abandoned ones').toBe(false)
  events.emit('requestfinished', current)
  // Negative control: the old lifetime-wide barrier still contains both reads.
  expect(legacy.size).toBe(2)
  await waiting
  reads.dispose()
})

test('same-document query changes keep current reads pending until their response finishes', async ({ page }) => {
  let release: (() => Promise<void>) | undefined
  let requestStarted: () => void
  const started = new Promise<void>(resolve => { requestStarted = resolve })
  await page.route('**/e2e/readiness-history', route => route.fulfill({ contentType: 'text/html', body:
    '<div id="app"><main class="ag-workspace"><p id="result">Loading</p></main></div><script>fetch("/api/v1/readiness-history").then(r=>r.text()).then(t=>document.querySelector("#result").textContent=t)</script>' }))
  await page.route('**/api/v1/readiness-history', route => {
    release = () => route.fulfill({ body: 'Loaded response' })
    requestStarted()
  })
  const reads = trackPageReads(page)
  let waiting: Promise<void> | undefined
  let finished = false
  try {
    await page.goto('/e2e/readiness-history', { waitUntil: 'domcontentloaded' })
    await started
    await expect(page.locator('#result')).toHaveText('Loading')
    waiting = reads().then(() => { finished = true })
    const sameDocument = page.waitForEvent('framenavigated', frame => frame === page.mainFrame())
    await page.evaluate(() => history.replaceState({}, '', '?sync=1'))
    await sameDocument
    expect(reads.pending(), 'Query synchronization must retain the current in-flight response').toEqual(['/api/v1/readiness-history'])
    expect(finished).toBe(false)
    await release!()
    release = undefined
    await waiting
    await expect(page.locator('#result')).toHaveText('Loaded response')
  } finally {
    if (release) await release()
    if (waiting) await waiting
    reads.dispose()
  }
})

test('navigation readiness waits for the current page response before measuring it', async ({ page }) => {
  let release: (() => Promise<void>) | undefined
  let requestStarted: () => void
  const started = new Promise<void>(resolve => { requestStarted = resolve })
  await page.route('**/e2e/readiness-current', route => route.fulfill({ contentType: 'text/html', body:
    '<div id="app"><main class="ag-workspace"><p id="result">Loading</p></main></div><script>fetch("/api/v1/readiness-current").then(r=>r.text()).then(t=>document.querySelector("#result").textContent=t)</script>' }))
  await page.route('**/api/v1/readiness-current', route => {
    release = () => route.fulfill({ body: 'Loaded response' })
    requestStarted()
  })
  let finished = false
  const navigation = gotoPortal(page, '/e2e/readiness-current').then(() => { finished = true })
  await started
  await expect(page.locator('#result')).toHaveText('Loading')
  expect(finished).toBe(false)
  await release!()
  await navigation
  await expect(page.locator('#result')).toHaveText('Loaded response')
})

test('rendered page readiness does not depend on an unrelated open connection', async ({ page }) => {
  const legacyPage = await page.context().newPage()
  const held: Array<() => Promise<void>> = []
  let started = 0
  for (const target of [page, legacyPage]) {
    await target.route('**/e2e/readiness-background', route => route.fulfill({ contentType: 'text/html', body:
      '<div id="app"><main class="ag-workspace">Ready workspace</main></div><script>fetch("/background/held")</script>' }))
    await target.route('**/background/held', route => {
      started++
      held.push(() => route.fulfill({ body: 'closed' }))
    })
  }
  let legacyResolved = false
  const oldNavigation = legacyPage.goto('/e2e/readiness-background', { waitUntil: 'networkidle' })
    .then(() => { legacyResolved = true })
  try {
    await gotoPortal(page, '/e2e/readiness-background')
    await expect(legacyPage.locator('main')).toHaveText('Ready workspace')
    await expect.poll(() => started).toBe(2)
    expect(legacyResolved, 'Negative control: network-idle cannot finish with the connection held').toBe(false)
  } finally {
    await Promise.all(held.map(release => release()))
    await oldNavigation
    await legacyPage.close()
  }
})

test('a queued stale resize must apply and recover before paired geometry is accepted', async ({ page }) => {
  // Replay the three native states from the retained CI trace: old aligned
  // geometry with a resize held by the animation; 48px stale width (8px at
  // bucket 1); then current dimensions. No timer or tolerance is changed.
  await page.setContent('<div data-testid="account-insights-charts"><canvas></canvas></div><div data-testid="account-insights-charts"><canvas></canvas></div>')
  await page.evaluate(() => {
    let inspections = 0
    let phase = 1
    Object.assign(window, {
      setReplayPhase: (next: number) => { phase = next },
      replayInspections: () => inspections,
    })
    document.querySelectorAll('canvas').forEach((canvas, index) => {
      const width = () => index === 0 && phase === 2 ? 272 : 320
      canvas.getBoundingClientRect = () => {
        return { left: 40, width: width(), height: 240 } as DOMRect
      }
      const chart = {
        get width() { return width() }, height: 240,
        get _resizeBeforeDraw() { return index === 0 && phase === 1 ? { width: 272, height: 240 } : null },
        options: { maintainAspectRatio: false },
        platform: { getMaximumSize: () => {
          if (index === 0) inspections++
          return { width: 320, height: 240 }
        } },
        get chartArea() { return { left: 56, right: width() - 18, top: 8, bottom: 208 } },
        data: { labels: ['0', '1', '2', '3', '4', '5', '6'] },
        scales: {
          x: { ticks: [{ value: 0 }, { value: 3 }, { value: 6 }], getPixelForValue: (value: number) => 56 + value * (width() - 74) / 6 },
          y: { ticks: [{ value: 0 }, { value: 1 }], getPixelForValue: (value: number) => value ? 8 : 208 },
        },
      }
      ;(canvas as HTMLCanvasElement & { accountTrendChart?: unknown }).accountTrendChart = chart
    })
  })
  const [oldA, oldB] = await readPairedGeometry(page)
  expect(oldA.right).toBe(oldB.right)
  expect(oldA.pendingResize).toBe(true)
  const replay = (phase: number) => page.evaluate(next =>
    (window as Window & { setReplayPhase?: (value: number) => void }).setReplayPhase!(next), phase)
  const inspections = () => page.evaluate(() => (window as Window & { replayInspections?: () => number }).replayInspections!())
  await replay(2)
  const [staleA, staleB] = await readPairedGeometry(page)
  const gap = Math.abs(staleA.buckets[1].x - staleB.buckets[1].x)
  expect(gap).toBe(8)
  expect(() => expect(gap).toBeLessThanOrEqual(1), 'Negative control: the old second-read assertion fails').toThrow()
  expect(staleA.currentSize).toBe(false)
  await replay(1)
  const initialReads = await inspections()
  let finished = false
  const readiness = assertPairedGeometry(page).then(result => { finished = true; return result })
  await expect.poll(inspections).toBeGreaterThan(initialReads)
  expect(finished, 'Matching old axes with a queued resize are not ready').toBe(false)
  await replay(2)
  const staleReads = await inspections()
  await expect.poll(inspections).toBeGreaterThan(staleReads)
  expect(finished, 'An applied stale width is still not ready').toBe(false)
  await replay(3)
  const accepted = await readiness
  expect(accepted.cost.pendingResize).toBe(false)
  expect(accepted.cost.currentSize).toBe(true)
  expect(accepted.cost.right).toBe(accepted.tokens.right)
})
