import { expect, test, type Locator, type Page } from '@playwright/test'
import { withChartLibrary } from './chart-library'
import { prepare } from './fixtures'
import { gotoPortal } from './page-readiness'

// Owner, 25 December 2026: on a phone words were marked and pages enlarged by mistake, a chart could not be held and read at
// once, and hiding one user did not feel natural.
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'A finger belongs to the phone.')
  await prepare(page, 'light', true, 'admin', 'zh')
})

/** Puts a finger down at a part of the element, walks it on, and lifts it. */
async function finger(page: Page, target: Locator, at: [number, number], walk: Array<[number, number]> = []) {
  const box = (await target.boundingBox())!
  const place = ([x, y]: [number, number]) => [{ x: box.x + box.width * x, y: box.y + box.height * y, id: 0 }]
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: place(at) })
  for (const next of walk) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: place(next) })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}

test('a page is neither enlarged nor marked by a finger, and a field still is a field', async ({ page }) => {
  await gotoPortal(page, '/keys')
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /maximum-scale=1\.0, user-scalable=no/)
  const styles = await page.evaluate(() => {
    const of = (selector: string, name: string) => getComputedStyle(document.querySelector(selector)!).getPropertyValue(name)
    return { page: of('html', 'touch-action'), title: of('h1', 'user-select'), row: of('.data-card', 'user-select'), field: of('main input', 'user-select') }
  })
  expect(styles).toEqual({ page: 'pan-x pan-y', title: 'none', row: 'none', field: 'text' })
})

test('a tap marks a moment that stays, steps, and leaves with a tap outside', async ({ page }) => {
  await gotoPortal(page, '/admin/dashboard')
  const card = page.getByTestId('dashboard-user-trend'), plot = card.locator('canvas')
  const bar = card.getByTestId('chart-moment'), head = card.locator('.ag-user-trend-columns'), first = card.locator('.ag-user-trend-rows .ag-user-trend-value').first()
  await expect(card.locator('.ag-user-trend-rows li')).not.toHaveCount(0)
  await plot.evaluate((canvas) => canvas.scrollIntoView({ block: 'center' }))
  await expect(bar).toHaveCount(0)
  const whole = await first.innerText()

  await finger(page, plot, [0.5, 0.5])
  await expect(bar).toBeVisible()
  // The list reads the moment out; nothing hangs over the page, and nothing is left on the page's text.
  await expect(first).not.toHaveText(whole)
  await expect(head).toContainText((await bar.innerText()).trim().slice(5, 10))
  await expect(page.locator('.ag-chart-tooltip:visible')).toHaveCount(0)

  const steps = bar.getByRole('button'), time = await bar.innerText()
  await steps.last().tap()
  await expect(bar).not.toHaveText(time)
  await steps.first().tap()
  await expect(bar).toHaveText(time)

  // A finger walks to the first time and is gone; the mark is still there, also after the page has moved.
  await finger(page, plot, [0.6, 0.5], [[0.5, 0.5], [0.3, 0.5], [0.05, 0.5]])
  await expect(steps.first()).toBeDisabled()
  await page.evaluate(() => scrollBy(0, 30))
  await page.waitForTimeout(300)
  await expect(bar).toBeVisible()

  await page.locator('.ag-app-header h1').tap()
  await expect(bar).toHaveCount(0)
  await expect(first).toHaveText(whole)
})

test('a finger that scrolls over a chart marks nothing', async ({ page }) => {
  await gotoPortal(page, '/admin/dashboard')
  const plot = page.getByTestId('dashboard-user-trend').locator('canvas')
  await plot.evaluate((canvas) => canvas.scrollIntoView({ block: 'center' }))
  await finger(page, plot, [0.5, 0.8], [[0.5, 0.6], [0.51, 0.4], [0.51, 0.2]])
  await page.waitForTimeout(400)
  await expect(page.getByTestId('chart-moment')).toHaveCount(0)
})

test('a tap on a name hides and shows that user, and a tap on a line finds its name', async ({ page }) => {
  await gotoPortal(page, '/admin/dashboard')
  const card = page.getByTestId('dashboard-user-trend'), rows = card.locator('.ag-user-trend-rows button'), plot = card.locator('canvas')
  await expect(rows.first()).toHaveAttribute('aria-pressed', 'true')
  await expect(rows.first().locator('.ag-check')).toBeVisible()
  await plot.evaluate((canvas) => canvas.scrollIntoView({ block: 'center' }))
  await rows.first().tap()
  await expect(rows.first()).toHaveAttribute('aria-pressed', 'false')
  // Nothing stays lit under a finger that has gone.
  await expect(card.locator('[data-active="true"]')).toHaveCount(0)
  expect(await rows.first().evaluate((row) => getComputedStyle(row).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
  await rows.first().tap()
  await expect(rows.first()).toHaveAttribute('aria-pressed', 'true')

  // Where the first user's line stands in the middle of the range.
  const at = await withChartLibrary(page, (library) => {
    const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="dashboard-user-trend"] canvas')!
    const points = library.getChart(canvas)!.getDatasetMeta(0).data, point = points[Math.floor(points.length / 2)]!
    return [point.x / canvas.clientWidth, point.y / canvas.clientHeight] as [number, number]
  })
  await finger(page, plot, at)
  await expect(rows.first()).toHaveAttribute('data-active', 'true')
})
