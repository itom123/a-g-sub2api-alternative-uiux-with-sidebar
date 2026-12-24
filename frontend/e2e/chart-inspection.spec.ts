import { expect, test } from '@playwright/test'
import { prepare, response } from './fixtures'
import { gotoPortal } from './page-readiness'
import { choose, openView } from './account-page'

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
    // The distributions are one ranked list; split by model it holds the longest names.
    await choose(page, page.getByTestId('explorer-dimension').locator('.select-trigger'), language === 'zh' ? '按模型' : 'By model')
    await expect(page.getByTestId('explorer-rows').locator('li')).not.toHaveCount(0)
    // A chart is one stop of the keyboard: the room takes the focus, not the canvas inside it.
    await openView(page, 'tokens')
    const charts = page.getByTestId('account-insights-charts')
    await expect(charts).toHaveCount(2)
    await expect(charts.locator('canvas[tabindex]')).toHaveCount(0)
    for (const chart of await charts.all()) await expect(chart).toHaveAttribute('tabindex', '0')
    await openView(page, 'keys')
    const ranking = page.getByTestId('account-key-ranking')
    const widths = info.project.name === 'phone' ? [320, 390, 640, 768] : [1024, 1279, 1280, 1440, 1920]
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 })
      await expect.poll(() => page.evaluate(() => {
        // The way into a key is no reading: its press area is wider than its sign, which keeps the wall's line.
        const items = document.querySelectorAll<HTMLElement>([
          '.ag-figures dd', '.account-hero-figure', '.account-explorer-share', '.account-explorer-value',
          '.account-explorer-totals dd', '.ag-key-ranking td:not(:last-child)',
        ].join(','))
        return [...items].filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1)
          .map(el => [el.className, el.clientWidth, el.scrollWidth])
      }), { message: `full readings at ${width}px` }).toEqual([])
      // The sign of a sort hangs beside its word, so that the word keeps the column's axis; both stay inside the column.
      expect(await page.locator('.ag-key-sort:visible').evaluateAll(buttons => buttons.filter(button => {
        const [cell, word, sign] = [button.closest('th')!, button.querySelector('span')!, button.querySelector('svg')!].map(part => part.getBoundingClientRect())
        return word.left < cell.left - 1 || word.right > sign.left + 1 || sign.right > cell.right + 1
      }).map(button => button.textContent)), `headings at ${width}px`).toEqual([])
      // A name longer than its room is cut on one line, and its hint says it whole.
      expect(await page.locator('.account-explorer-name, .account-key-name').evaluateAll(names => names
        .filter(name => name.getAttribute('title') !== name.textContent!.trim()).map(name => name.textContent))).toEqual([])
    }
    const calls = ranking.locator('thead th').filter({ hasText: language === 'zh' ? '调用次数' : 'Calls' })
    if (info.project.name === 'phone') {
      await ranking.getByRole('combobox').selectOption('calls')
      await expect(ranking.getByRole('combobox')).toHaveValue('calls')
      await ranking.locator('.ag-card-sort button').click()
    } else {
      await calls.getByRole('button').click()
      await expect(calls).toHaveAttribute('aria-sort', 'descending')
      await calls.getByRole('button').click()
    }
    await expect(calls).toHaveAttribute('aria-sort', 'ascending')
  })
}
