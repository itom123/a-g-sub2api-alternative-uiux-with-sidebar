import { test, expect } from '@playwright/test'
import { prepare, user, subscriptionFixtures } from './fixtures'

const shots = `${process.env.ART || 'test-results/dashboard-v2'}/shots`
for (const theme of ['light', 'dark'] as const) test(`${theme} user weekly progress uses the existing theme`, async ({ page }, info) => {
  const locale = theme === 'dark' ? 'zh' : 'en'
  const rows = [0, 50, 100, 125].map((used, index) => ({ ...subscriptionFixtures[0], id: 600 + index,
    group: { ...subscriptionFixtures[0].group, name: `Weekly plan ${index + 1}`, weekly_limit_usd: 100 }, weekly_usage_usd: used
  }))
  await prepare(page, theme, true, 'user', locale, rows)
  await page.route(/\/api\/v1\/subscriptions(?:\?|$)/, route => route.fulfill({ json: { code: 0, data: rows } }))
  await page.goto('/subscriptions', { waitUntil: 'networkidle' })
  const meters = page.locator('main [role="progressbar"]')
  await expect(meters).toHaveCount(4)
  await expect(page.locator('main')).not.toContainText(/daily|monthly|日\/周\/月|日额度|月额度/i)
  for (const [index, used] of [0, 50, 100, 125].entries()) {
    const meter = meters.nth(index)
    await expect(meter).toHaveAttribute('aria-valuenow', String(Math.min(used, 100)))
    await expect(meter).toContainText(`${used}%`)
    const colors = await meter.evaluate(element => {
      const fill = getComputedStyle(element.querySelector('.subscription-quota-progress__fill')!)
      const track = getComputedStyle(element.querySelector('.subscription-quota-progress__track')!)
      return { fill: fill.backgroundColor, track: track.backgroundColor }
    })
    expect(colors.fill).not.toBe(colors.track)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  await page.screenshot({ path: `${shots}/weekly-progress-user-${info.project.name}-${theme}.png`, fullPage: true, scale: 'css' })
  await page.goto('/dashboard', { waitUntil: 'networkidle' })
  await expect(page.locator('[data-testid="dashboard-subscriptions"] [role="progressbar"]')).toHaveCount(4)
  await page.locator('[data-testid="dashboard-subscriptions"]').screenshot({ path: `${shots}/weekly-progress-dashboard-${info.project.name}-${theme}.png`, scale: 'css' })
})

for (const theme of ['light', 'dark'] as const) test(`${theme} admin subscription quota columns align`, async ({ page }, info) => {
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1920, height: 1080 })
  await prepare(page, theme, true, 'admin', 'zh')
  const rows = Array.from({ length: 5 }, (_, index) => ({ ...subscriptionFixtures[0], id: 500 + index, user_id: 70 + index,
    user: { ...user, id: 70 + index, email: `fixture${index}@example.invalid`, username: `Example ${index}` },
    group: { ...subscriptionFixtures[0].group, name: `订阅套餐 ${index + 1}`, daily_limit_usd: 10 + index * 5, weekly_limit_usd: 50 + index * 5, monthly_limit_usd: 200 + index * 50 },
    daily_usage_usd: index, weekly_usage_usd: index * 10, monthly_usage_usd: index * 20,
  }))
  await page.route('**/api/v1/admin/subscriptions**', route => route.fulfill({ json: { code: 0, data: { items: rows, total: rows.length, pages: 1, page: 1, page_size: 50 } } }))
  await page.goto('/admin/subscriptions', { waitUntil: 'networkidle' })
  await expect(page.locator('.subscription-usage-cell')).toHaveCount(5)
  await expect(page.locator('.subscription-usage-cell [role="progressbar"]')).toHaveCount(5)
  await expect(page.locator('.subscription-usage-cell [role="progressbar"]').first()).toHaveAttribute('aria-valuenow', '0')
  await expect(page.locator('[data-column="daily_usage"], [data-column="monthly_usage"]')).toHaveCount(0)
  if (info.project.name === 'desktop') {
    const geometry = await page.locator('main tbody tr').evaluateAll(rows => rows.map(row => [...row.querySelectorAll('.subscription-usage-cell')].map(cell => ({ box:cell.getBoundingClientRect().toJSON(),amount:cell.querySelector('.subscription-usage-cell__amount')!.getBoundingClientRect().toJSON(),subline:cell.querySelector('.subscription-usage-cell__window')!.getBoundingClientRect().toJSON() }))))
    expect(geometry).toHaveLength(5)
    const reference = geometry[0][0]
    geometry.forEach(cells => {
      expect(cells).toHaveLength(1)
      for (const cell of cells) {
        expect(Math.abs(cell.box.x - reference.box.x)).toBeLessThanOrEqual(1)
        expect(Math.abs(cell.box.width - reference.box.width)).toBeLessThanOrEqual(1)
      }
    })
    await info.attach('subscription-column-geometry', {body:JSON.stringify(geometry,null,2), contentType:'application/json'})
    await page.setViewportSize({ width: 1440, height: 1000 })
    const scroll = page.locator('.table-wrapper').first()
    await scroll.evaluate(element => { element.scrollLeft = element.scrollWidth })
    await expect(page.locator('th[data-column="weekly_usage"]')).toBeInViewport()
    await expect(page.locator('th[data-column="expires_at"]')).toBeInViewport()
    await page.setViewportSize({ width: 1920, height: 1080 })
    await scroll.evaluate(element => { element.scrollLeft = 0 })
  } else {
    await expect(page.locator('[data-field="daily_usage"]')).toHaveCount(0)
    await expect(page.locator('[data-field="weekly_usage"]')).toHaveCount(5)
    await expect(page.locator('[data-field="monthly_usage"]')).toHaveCount(0)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  await page.screenshot({ path: `${shots}/third-subscriptions-${info.project.name}-${theme}.png`, fullPage: true, scale:'css' })
})

test('single and bulk quota resets only reset the weekly window', async ({ page }) => {
  await prepare(page, 'light', true, 'admin', 'en')
  const row = { ...subscriptionFixtures[0], id: 500, user_id: 70,
    user: { ...user, id: 70, email: 'weekly@example.invalid' },
    daily_usage_usd: 4, weekly_usage_usd: 8, monthly_usage_usd: 40,
  }
  const resets: Array<Record<string, unknown>> = []
  await page.route('**/api/v1/admin/subscriptions**', async route => {
    const request = route.request()
    if (request.method() === 'POST') {
      const body = request.postDataJSON()
      resets.push(body)
      if (body.weekly) row.weekly_usage_usd = 0
      if (body.daily) row.daily_usage_usd = 0
      if (body.monthly) row.monthly_usage_usd = 0
      const data = request.url().endsWith('/bulk-action')
        ? { success_count: 1, failed_count: 0, results: [{ subscription_id: 500, success: true }] }
        : row
      return route.fulfill({ json: { code: 0, data } })
    }
    return route.fulfill({ json: { code: 0, data: { items: [row], total: 1, pages: 1, page: 1, page_size: 50 } } })
  })
  await page.goto('/admin/subscriptions', { waitUntil: 'networkidle' })
  await expect(page.locator('.subscription-usage-cell [role="progressbar"]')).toHaveAttribute('aria-valuenow', String(8 / row.group!.weekly_limit_usd! * 100))
  await page.getByTestId('subscription-reset-quota').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Reset Weekly Quota', exact: true }).click()
  await expect.poll(() => resets.length).toBe(1)
  expect(resets[0]).toEqual({ daily: false, weekly: true, monthly: false })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.subscription-usage-cell [role="progressbar"]')).toHaveAttribute('aria-valuenow', '0')
  await page.locator('input[type="checkbox"]:visible').first().check()
  await page.locator('[data-test="bulk-reset_quota"]').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('input[type="checkbox"]')).toHaveCount(0)
  await expect(dialog).not.toContainText(/Daily|Monthly/)
  // The floor of every dialog says the act itself, for one record or for many.
  await dialog.getByRole('button', { name: 'Reset Weekly Quota', exact: true }).click()
  await expect.poll(() => resets.length).toBe(2)
  expect(resets[1]).toEqual({ subscription_ids: [500], action: 'reset_quota', daily: false, weekly: true, monthly: false })
  expect(row).toMatchObject({ daily_usage_usd: 4, weekly_usage_usd: 0, monthly_usage_usd: 40 })
})
