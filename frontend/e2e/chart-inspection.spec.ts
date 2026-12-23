import { expect, test } from '@playwright/test'
import { prepare, response } from './fixtures'
import { gotoPortal } from './page-readiness'

for (const [theme, language] of [['light', 'en'], ['dark', 'zh']] as const) {
  test(`keyboard chart inspection and linked keys · ${language} ${theme}`, async ({ page }, info) => {
    await prepare(page, theme, true, 'admin', language)
    const phone = info.project.name === 'phone'
    await page.setViewportSize(phone ? { width: 320, height: 620 } : { width: 1280, height: 900 })
    await gotoPortal(page, '/admin/dashboard')
    const chart = page.locator('.ag-token-trend canvas')
    await expect(chart).toHaveAccessibleName(/.+/)
    await expect(chart).toHaveAttribute('aria-description', language === 'zh' ? /方向键/ : /Left/)
    const caption = page.getByTestId('token-trend-focus')
    const original = await caption.innerText()
    await chart.scrollIntoViewIfNeeded()
    await page.mouse.move(0, 0)
    await chart.focus()
    await chart.press('Home')
    await expect(caption).not.toHaveText(original)
    const first = await caption.innerText()
    const tip = page.locator('.ag-chart-tooltip:visible')
    await expect(tip).toHaveCount(1)
    for (const direction of ['ArrowRight', 'End', 'ArrowLeft']) {
      await chart.press(direction)
      await expect(tip).toBeVisible()
      const box = (await tip.boundingBox())!
      expect(Math.min(box.x, box.y)).toBeGreaterThanOrEqual(11)
      expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width - 11)
      expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height - 11)
    }
    await chart.press('End')
    await expect(caption).not.toHaveText(first)
    await chart.press('Escape')
    await expect(caption).toHaveText(original)
    await expect(tip).toHaveCount(0)
    await expect(chart).toBeFocused()
    await chart.press('ArrowRight')
    await expect(caption).toHaveText(first)
    await page.keyboard.press('Tab')
    await expect(chart).not.toBeFocused()
    await expect(tip).toHaveCount(0)
    await expect(caption).toHaveText(original)
  })

  test(`figures and distributions fit the actual dashboard panel · ${language} ${theme}`, async ({ page }, info) => {
    test.setTimeout(120000)
    await prepare(page, theme, true, 'user', language)
    const amounts = { total_requests: 1_181_869_809, total_actual_cost: 1_234_567.89, total_tokens: 6_893_947_355 }
    for (const path of ['/usage/stats', '/usage/dashboard/stats']) {
      await page.route(url => url.pathname === '/api/v1' + path, route => route.fulfill({ json: {
        code: 0, data: { ...(response(path) as object), ...amounts, tpm: 2_168_963, rpm: 18_234 },
      } }))
    }
    await gotoPortal(page, '/dashboard')
    await expect(page.locator('.account-models .ag-distribution-body')).toHaveCount(2)
    await expect(page.locator('.account-trends canvas[tabindex]')).toHaveCount(0)
    await expect(page.getByTestId('account-trends')).toHaveAttribute('tabindex', '0')
    const ranking = page.getByTestId('account-key-ranking')
    const widths = info.project.name === 'phone' ? [320, 390, 640, 768] : [1024, 1279, 1280, 1440, 1920]
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 })
      await expect.poll(() => page.evaluate(() => {
        const items = document.querySelectorAll<HTMLElement>([
          '.account-metric-value', '.account-share-name', '.account-models .ag-distribution-body',
          '.account-models .ag-distribution-table', '.ag-key-ranking td', '.ag-key-sort',
        ].join(','))
        return [...items].filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1)
          .map(el => [el.className, el.clientWidth, el.scrollWidth])
      }), { message: `full readings at ${width}px` }).toEqual([])
    }
    if (info.project.name === 'phone') {
      await ranking.getByRole('combobox').selectOption('calls')
      await expect(ranking.getByRole('combobox')).toHaveValue('calls')
      await ranking.locator('.ag-card-sort button').click()
    } else {
      await ranking.locator('thead th').nth(4).getByRole('button').click()
      await expect(ranking.locator('thead th').nth(4)).toHaveAttribute('aria-sort', 'descending')
      await ranking.locator('thead th').nth(4).getByRole('button').click()
    }
    await expect(ranking.locator('thead th').nth(4)).toHaveAttribute('aria-sort', 'ascending')
  })
}
