import { expect, test } from '@playwright/test'
import { keys, prepare, response, subscriptionFixtures, user } from './fixtures'
import { gotoPortal } from './page-readiness'
import { rowActionRoutes } from './row-action-fixtures'

for (const locale of ['en', 'zh'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`key readings and actions fit the workspace in ${locale} ${theme}`, async ({ page }, info) => {
      test.setTimeout(120_000)
      await prepare(page, theme, true, 'user', locale, subscriptionFixtures)
      await rowActionRoutes(page)
      await gotoPortal(page, '/keys')
      const group = page.getByTestId('key-group-button').first()
      await expect(group).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      const widths = info.project.name === 'phone' ? [320, 360, 390, 639, 640, 768] : [1023, 1024, 1280, 1440, 1600, 1612, 1920, 2560]
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 })
        await expect(group).toBeVisible()
        await expect.poll(() => page.evaluate(() => {
          const issues: string[] = []
          const page = document.querySelector('.ag-keys-page')!
          const scroll = page.querySelector('.table-wrapper')
          if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('document')
          if (scroll && scroll.scrollWidth > scroll.clientWidth + 1) issues.push('hidden column')
          for (const el of document.querySelectorAll<HTMLElement>('.ag-header-readout-value, .subscription-mini-value, .ag-quota-reading, .ag-key-group-button')) {
            if (el.scrollWidth > el.clientWidth + 1) issues.push(el.className)
          }
          for (const el of page.querySelectorAll('.code, .ag-group-badge, .ag-reading, .badge-success')) {
            const style = getComputedStyle(el)
            if (parseFloat(style.borderTopWidth) || parseFloat(style.borderBottomWidth)) issues.push('framed value')
          }
          return issues
        }), { message: `readings at ${width}px` }).toEqual([])
        await expect(page.locator('.ag-quota-reading [role="meter"]').first()).toHaveAttribute('aria-valuenow', '20')
      }
      await group.focus()
      await page.keyboard.press('Enter')
      const picker = page.getByTestId('key-group-picker')
      await expect(picker.getByRole('searchbox')).toBeFocused()
      await page.keyboard.press('ArrowDown')
      await expect(picker.locator('.ag-group-picker-options button').first()).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(group).toBeFocused()
    })
  }
}

// Equal shares of the frame hold the six columns the list opens with. One more ran into its neighbours (by 18px at 1280), and the
// three limits of a key made its row 400px tall. With more columns each is as wide as its words and the list scrolls sideways.
test('a column added to the key list keeps clear of its neighbours and leaves every row its height', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'a phone shows cards')
  test.setTimeout(90_000)
  await prepare(page, 'light', true, 'user', 'zh', subscriptionFixtures)
  await rowActionRoutes(page)
  const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()
  const used = { quota: 100, quota_used: 85.3, rate_limit_5h: 5, rate_limit_1d: 20, rate_limit_7d: 60, usage_5h: 5, usage_1d: 16.4, usage_7d: 21,
    reset_5h_at: at(2.4), reset_1d_at: at(16.8), reset_7d_at: at(100), expires_at: at(500), last_used_ip: '2001:db8:85a3::8a2e:370:7334', current_concurrency: 12 }
  await page.route(url => url.pathname === '/api/v1/keys', route => route.fulfill({
    json: { code: 0, data: { items: [{ ...keys[0], ...used }, { ...keys[1], status: 'quota_exhausted' }], total: 2, page: 1, page_size: 20, pages: 1 } },
  }))
  const optional = ['id', 'current_concurrency', 'rate_limit', 'last_used_at', 'last_used_ip', 'created_at']
  await gotoPortal(page, '/keys')
  for (const shown of [[], ['created_at'], ['rate_limit'], ['last_used_at', 'last_used_ip'], optional]) {
    await page.evaluate(hidden => {
      localStorage.setItem('api-key-hidden-columns', JSON.stringify(hidden))
      localStorage.setItem('api-key-column-settings-version', '4')
    }, optional.filter(key => !shown.includes(key)))
    await gotoPortal(page, '/keys')
    for (const width of [1280, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await expect(page.locator('.table-wrapper tbody [data-column="status"]').first()).toBeVisible()
      await expect.poll(() => page.evaluate(() => {
        const issues: string[] = []
        const box = (cell: Element) => {
          const range = document.createRange()
          range.selectNodeContents(cell)
          const parts = [...range.getClientRects()].filter(part => part.width > 1 && part.height > 1)
          return { left: Math.min(...parts.map(part => part.left)), right: Math.max(...parts.map(part => part.right)) }
        }
        for (const row of document.querySelectorAll('.ag-keys-page .table-wrapper tr')) {
          // The acts stand still while the columns pass under them.
          const cells = [...row.querySelectorAll<HTMLElement>(':scope > [data-column]:not([data-column="actions"])')]
          cells.slice(1).forEach((cell, index) => {
            if (box(cell).left < box(cells[index]).right) issues.push(`${cells[index].dataset.column} runs into ${cell.dataset.column}`)
          })
          if (row.closest('tbody') && row.getBoundingClientRect().height > 65) issues.push(`row of ${Math.round(row.getBoundingClientRect().height)}px`)
        }
        return issues
      }), { message: `${shown.join(', ') || 'default'} at ${width}px` }).toEqual([])
    }
  }
})

test('long names expand on demand and the key remains masked', async ({ page }) => {
  await prepare(page, 'dark', true, 'user', 'zh', subscriptionFixtures)
  await rowActionRoutes(page)
  const name = '长期研究数据分析项目 — ' + 'north-east-dispatch-'.repeat(4)
  const key = { ...keys[0], key: 'fixture-DO-NOT-DISPLAY-verbatim', name, quota_used: 9876543.21, quota: 12345678.90 }
  await page.route(url => url.pathname === '/api/v1/keys', route => route.fulfill({
    json: { code: 0, data: { items: [key], total: 1, page: 1, page_size: 20, pages: 1 } },
  }))
  await gotoPortal(page, '/keys')
  const summary = page.locator('.ag-key-name summary')
  await expect(summary).toContainText(name)
  await summary.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('details.ag-record-name')).toHaveAttribute('open', '')
  await expect(page.locator('.ag-key-name summary > span')).toHaveJSProperty('textContent', name)
  await expect(page.locator('body')).not.toContainText('DO-NOT-DISPLAY')
  await expect(page.locator('.ag-quota-reading')).toHaveAttribute('data-tone', 'warn')
  await expect(page.locator('.ag-quota-reading [role="meter"]')).toHaveAttribute('aria-valuetext', '¥69,135,802.47 / ¥86,419,752.30')
})

for (const locale of ['en', 'zh'] as const) {
  test(`large amounts keep their currency, precision and labels in ${locale}`, async ({ page }, info) => {
    test.setTimeout(120_000)
    const phone = info.project.name === 'phone'
    const widths = phone ? [320, 390, 480, 640] : [1023, 1024, 1152, 1280, 1440, 1920]
    await prepare(page, locale === 'zh' ? 'dark' : 'light', true, 'admin', locale)
    const balance = 9854137645.12
    const viewer = { ...user, role: 'admin', balance, concurrency: 128, created_at: '2022-12-25T10:00:00Z' }
    await page.route(url => ['/api/v1/auth/me', '/api/v1/user/profile'].includes(url.pathname), route =>
      route.fulfill({ json: { code: 0, data: viewer } }))
    const snapshot = response('/admin/dashboard/snapshot-v2') as { stats: Record<string, unknown> }
    const stats = {
      ...snapshot.stats, total_api_keys: 15304, today_requests: 7197624858, active_users: 1207,
      today_cost: balance, today_actual_cost: balance, today_account_cost: balance,
      total_cost: balance, total_actual_cost: balance, total_account_cost: balance
    }
    await page.route(url => url.pathname === '/api/v1/admin/dashboard/snapshot-v2', route =>
      route.fulfill({ json: { code: 0, data: { ...snapshot, stats } } }))
    const checkReadings = async (selector: string) => {
      await page.evaluate(() => document.fonts.ready)
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 })
        await expect.poll(() => page.locator(selector).evaluateAll(nodes => nodes.filter(el => {
          const frame = el.closest('.card, .reading-cell, .ag-figures > div')!.getBoundingClientRect()
          const range = document.createRange()
          range.selectNodeContents(el)
          const ink = range.getBoundingClientRect()
          const lines = new Set(Array.from(range.getClientRects(), line => Math.round(line.top)))
          return lines.size !== 1 || ink.left < frame.left || ink.right > frame.right ||
            parseFloat(getComputedStyle(el).fontSize) < 12
        }).map(el => el.textContent)), { message: 'Full readings at ' + width + 'px' }).toEqual([])
      }
    }
    await gotoPortal(page, '/profile')
    const profileBalance = page.getByTestId('profile-overview-metric-balance')
    await expect(profileBalance).toContainText('¥68,978,963,515.84')
    await checkReadings('[data-testid^="profile-overview-metric"] .ag-reading-number')

    await gotoPortal(page, '/admin/dashboard')
    // Since 23 December 2026 the three costs share one room: today's actual cost is the figure, short, and the total stands
    // under it. Each of the two opens all three costs in full, by pointer, focus and touch.
    const cost = page.locator('[data-testid="dashboard-figures"] [data-figure="cost"]')
    await expect(cost.locator('dd').first()).toHaveText('¥68.98B')
    await expect(page.locator('[data-testid="dashboard-figures"] .ag-gv-value')).toHaveCount(16)
    await checkReadings('[data-testid="dashboard-figures"] .ag-gv-value')
    await expect(cost.locator('.exact-figure')).toHaveCount(2)
    for (const index of [0, 1]) {
      await cost.locator('.exact-figure').nth(index).focus()
      const exact = page.getByRole('tooltip')
      await expect(exact.locator('dt')).toHaveText(locale === 'zh' ? ['实际', '成本', '标准', '未计入'] : ['Actual', 'Cost', 'Standard', 'Not counted'])
      await expect(exact.locator('dd')).toHaveText([...Array(3).fill('¥68,978,963,515.84'), locale === 'zh' ? '订阅用量、管理员用量' : 'Subscription and admin use'])
    }
  })
}
