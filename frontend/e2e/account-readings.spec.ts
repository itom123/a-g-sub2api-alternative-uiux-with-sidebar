import { expect, test } from '@playwright/test'
import { prepare } from './fixtures'
import { cutChoices } from './field-labels'
import { gotoPortal } from './page-readiness'

const entries = [
  ['OpenAI', 'openai', 'oauth', 'training_off'],
  ['Vertex', 'gemini', 'service_account'],
  ['Gemini CLI', 'antigravity', 'oauth', 'privacy_set'],
  ['Second project', 'openai', 'oauth', 'training_set_cf_blocked'],
  ['Support', 'openai', 'oauth', 'training_set_failed'],
  ['Command Code', 'command_code', 'apikey'],
] as const
const items = entries.map(([name, platform, type, privacy_mode], index) => ({
  id: index + 1, name, platform, type, status: 'active', schedulable: true,
  concurrency: 10, current_concurrency: [3, 2, 8, 10, 0, 0][index],
  priority: 1, rate_multiplier: 1, groups: [], group_ids: [], extra: { privacy_mode },
  credentials: index === 0 ? { plan_type: 'self_serve_business_prolite', auth_mode: 'agentidentity' } : {},
  created_at: '2026-12-01T09:00:00Z', updated_at: '2026-12-01T09:00:00Z',
  ...(index === 1 ? {
    quota_daily_limit: 5000000, quota_daily_used: 1234567.89,
    quota_weekly_limit: 24000000, quota_weekly_used: 19550000,
  } : {}),
}))

for (const locale of ['zh', 'en'] as const) {
  test('saved accounts keep full provider names and precise quotas · ' + locale, async ({ page }, info) => {
    test.setTimeout(90_000)
    const phone = info.project.name === 'phone'
    const widths = phone ? [320, 390, 639, 768, 1023] : [1024, 1200, 1440, 2048]
    await page.setViewportSize({ width: widths[0], height: 900 })
    await prepare(page, locale === 'zh' ? 'light' : 'dark', true, 'admin', locale)
    await page.route(url => url.pathname === '/api/v1/admin/accounts', route => route.fulfill({
      json: { code: 0, data: { items, total: items.length, page: 1, page_size: 20, pages: 1 } },
    }))
    await page.route(url => url.pathname === '/api/v1/admin/accounts/usage/batch', route =>
      route.fulfill({ json: { code: 0, data: { usage: {}, errors: {} } } }))
    await gotoPortal(page, '/admin/accounts')
    const platforms = page.locator('.ag-account-platform:visible')
    const concurrency = page.locator('[data-capacity="concurrency"]:visible')
    await expect(platforms).toHaveCount(items.length)
    await page.evaluate(() => document.fonts.ready)
    await expect(platforms.nth(0)).toContainText('Business Premium')
    await expect(platforms.nth(0)).toContainText('Agent Identity')
    await expect(platforms.nth(1)).toContainText('Agent Platform (Vertex)')
    await expect(platforms.nth(2)).toContainText('Antigravity')
    const labels = locale === 'zh'
      ? ['共享已关闭', '遥测已关闭', '被拦截', '设置失败']
      : ['Sharing off', 'Opted out', 'Blocked', 'Failed']
    await expect(platforms.locator('.ag-platform-privacy > span')).toHaveText(labels)
    await expect(concurrency.nth(0)).not.toHaveAttribute('data-tone')
    await expect(concurrency.nth(2)).toHaveAttribute('data-tone', 'warn')
    await expect(concurrency.nth(3)).toHaveAttribute('data-tone', 'crit')

    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 })
      if (width < 640) {
        const sort = page.locator('.ag-card-sort select:visible')
        await expect(sort).toHaveCount(1)
        expect(await cutChoices(sort), 'Sort choices at ' + width + 'px').toEqual([])
      }
      await expect.poll(() => page.evaluate(() => {
        const issues: string[] = []
        const children = document.querySelectorAll<HTMLElement>(
          '.ag-account-platform .ag-platform-item > span, .capacity-reading, .capacity-figures, .capacity-figures > span:not(.sr-only)'
        )
        for (const el of children) {
          if (!el.offsetWidth) continue
          const container = el.closest('.ag-account-platform, .capacity-reading')!
          const cell = container.getBoundingClientRect()
          const box = el.getBoundingClientRect()
          if (el.scrollWidth > el.clientWidth + 1 || box.left < cell.left - 1 || box.right > cell.right + 1) {
            issues.push(el.innerText)
          }
          if (el.matches('.capacity-reading:not([data-tone])') && parseFloat(getComputedStyle(el).borderTopWidth)) {
            issues.push('ordinary capacity has a frame')
          }
          // The reading is as wide as its sums; the cell has to hold it.
          const room = el.matches('.capacity-reading') && el.closest('td, .data-card-value')!.getBoundingClientRect()
          if (room && (box.left < room.left - 1 || box.right > room.right + 1)) issues.push('outside its cell: ' + el.innerText)
        }
        return issues
      }), { message: 'account labels at ' + width }).toEqual([])
    }
    await page.setViewportSize({ width: widths[0], height: 820 })
    // A row shows what runs and the limit that is nearest; the hint of that reading lists the others.
    const quota = page.locator(`[data-capacity="${phone ? 'daily' : 'weekly'}"]:visible .capacity-detail`)
    await quota.scrollIntoViewIfNeeded()
    if (phone) await quota.tap()
    else await quota.focus()
    const detail = page.locator('.ag-help-tooltip:visible')
    await expect(detail).toContainText('¥8,641,975.23 / ¥35,000,000.00')
    await expect(detail).toContainText(locale === 'zh' ? '每日额度' : 'Daily quota')
    await expect.poll(() => detail.evaluate(el => {
      const box = el.getBoundingClientRect()
      return box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight
    })).toBe(true)
    await page.keyboard.press('Escape')
    await expect(detail).toHaveCount(0)
  })
}

// Synthetic accounts for "which one needs me, and why", read without a pointer.
const hours = (n: number) => new Date(Date.now() + n * 3_600_000).toISOString()
const spent = (utilization: number, reset: number) => ({ utilization, resets_at: hours(reset), remaining_seconds: reset * 3600 })
const watched = [
  { name: 'Healthy', usage: { five_hour: spent(34, 2), seven_day: spent(62, 70) } },
  { name: 'Near its limit', usage: { five_hour: spent(12, 2), seven_day: spent(76, 70) } },
  { name: 'Past it', usage: { five_hour: spent(12, 2), seven_day: spent(93, 70) } },
  { name: 'Broken', status: 'error', schedulable: false, error_message: 'Token refresh failed: invalid_grant' },
  { name: 'Over its date', expires_at: Date.now() / 1000 - 86_400, auto_pause_on_expired: true },
  { name: 'Overloaded', overload_until: hours(0.5) },
].map((account, index) => ({
  id: index + 1, platform: 'anthropic', type: 'oauth', status: 'active', schedulable: true, concurrency: 10, current_concurrency: 1,
  priority: 1, rate_multiplier: 1, groups: [], group_ids: [], extra: {}, credentials: {},
  created_at: '2026-12-01T09:00:00Z', updated_at: '2026-12-01T09:00:00Z', ...account,
}))

for (const theme of ['light', 'dark'] as const) {
  test('the list says who needs a hand, and why · ' + theme, async ({ page }, info) => {
    const phone = info.project.name === 'phone'
    await page.setViewportSize({ width: phone ? 390 : 1440, height: 900 })
    await prepare(page, theme, true, 'admin', 'en')
    await page.route(url => url.pathname === '/api/v1/admin/accounts', route => route.fulfill({
      json: { code: 0, data: { items: watched, total: watched.length, page: 1, page_size: 20, pages: 1 } },
    }))
    const answer = (account?: { usage?: object }) => ({ source: 'passive', updated_at: null, five_hour: null, seven_day: null, seven_day_sonnet: null, ...account?.usage })
    await page.route(url => url.pathname === '/api/v1/admin/accounts/usage/batch', route => route.fulfill({
      json: { code: 0, data: { usage: Object.fromEntries(watched.map(account => [account.id, answer(account)])), errors: {} } },
    }))
    await page.route(url => /\/admin\/accounts\/\d+\/usage$/.test(url.pathname), route => {
      const id = Number(new URL(route.request().url()).pathname.split('/').at(-2))
      return route.fulfill({ json: { code: 0, data: answer(watched.find(account => account.id === id)) } })
    })
    await gotoPortal(page, '/admin/accounts')
    const row = (name: string) => page.locator(phone ? '.data-card' : 'tr[data-row-id]').filter({ hasText: name })

    // Owner, 6 December 2026: the bars were all ink. Teal is healthy, orange near the limit, coral past it, and the
    // signal's mark stands beside the figure; the row and the details say the same.
    const readings = (root: ReturnType<typeof page.locator>) => root.evaluate((element) => {
      const token = (name: string) => {
        const probe = document.createElement('i')
        probe.style.backgroundColor = `var(${name})`
        document.body.append(probe)
        const colour = getComputedStyle(probe).backgroundColor
        probe.remove()
        return colour
      }
      const tones = Object.fromEntries(['good', 'warn', 'crit'].map(tone => [token('--ag-' + tone), tone]))
      const shown = [...element.querySelectorAll<HTMLElement>('.ag-usage-glance-track > i, .ag-usage-meter > span')].filter(fill => fill.checkVisibility())
      return shown.map((fill) => {
        const line = fill.closest('.ag-usage-glance-line, .ag-usage-window')!
        const mark = line.querySelector<HTMLElement>('.ag-usage-glance-value .badge, .ag-usage-window-reading > .badge')
        return [tones[getComputedStyle(fill).backgroundColor] ?? 'another colour', mark?.checkVisibility() ? mark.className.replace(/.*badge-/, '') : '']
      })
    })
    for (const [name, signal] of [['Healthy', ['good', '']], ['Near its limit', ['warn', 'warning']], ['Past it', ['crit', 'danger']]] as const) {
      const account = row(name)
      await account.scrollIntoViewIfNeeded()
      await expect(account.getByTestId('account-usage-line')).toHaveCount(2)
      expect(await readings(account), name).toEqual([['good', ''], signal])
      await account.getByTestId('account-usage-trigger').click()
      const details = page.locator('.ag-usage-panel:not([hidden])')
      await expect(details.locator('.ag-usage-meter')).toHaveCount(2)
      expect(await readings(details), name + ', details').toEqual([['good', ''], signal])
      await account.getByTestId('account-usage-trigger').click()
      await expect(details).toHaveCount(0)
    }

    // The reason stands under the state. Red is kept for what does not come back by itself.
    const state = (name: string) => row(name).locator('[data-column="status"], [data-field="status"]')
    await expect(state('Broken').locator('.badge-danger')).toHaveText('Error')
    await expect(state('Broken').getByTestId('account-status-reason')).toHaveText('Token refresh failed: invalid_grant')
    await expect(state('Broken').getByTestId('account-status-reason')).toBeVisible()
    await expect(state('Over its date').locator('.badge-warning')).toHaveText('Expired')
    await expect(state('Overloaded').locator('.badge-warning')).toHaveText('Overloaded')
    await expect(state('Overloaded')).toContainText(/Back in \d+m/)
    await expect(state('Healthy').locator('.badge-success')).toHaveText('Active')
  })
}

test('choosing an account moves no row, and what can be done stands in full rows of equal rooms', async ({ page }, info) => {
  const phone = info.project.name === 'phone'
  const items = Array.from({ length: 24 }, (_, index) => ({ ...watched[0], id: index + 1, name: `Seat ${index + 1}`, usage: undefined }))
  await prepare(page, 'light', true, 'admin', 'en')
  await page.route(url => url.pathname === '/api/v1/admin/accounts', route => route.fulfill({
    json: { code: 0, data: { items: items.slice(0, 20), total: 24, page: 1, page_size: 20, pages: 2 } },
  }))
  for (const [width, columns] of phone ? [[320, 3], [390, 4], [768, 4]] : [[1024, 4], [1280, 6], [1440, 6], [2200, 6]]) {
    await page.setViewportSize({ width, height: 844 })
    await gotoPortal(page, '/admin/accounts')
    const box = page.locator('main input[type="checkbox"][aria-label*="Seat 2"]:visible').first()
    await box.scrollIntoViewIfNeeded()
    const before = (await box.boundingBox())!
    await box.check()
    const band = page.locator('.ag-account-bulk-actions')
    await expect(band).toBeInViewport({ ratio: 1 })
    expect(Math.abs((await box.boundingBox())!.y - before.y), `row at ${width}px`).toBeLessThanOrEqual(1)
    const rooms = await band.evaluate((element) => {
      const frame = element.getBoundingClientRect()
      const boxes = [...element.querySelectorAll('p, button')].map(room => room.getBoundingClientRect())
      const lines = [...new Set(boxes.map(room => Math.round(room.top)))].map(top => boxes.filter(room => Math.round(room.top) === top))
      return lines.map(line => {
        const row = [...line].sort((a, b) => a.left - b.left)
        return {
          count: row.length, uneven: Math.max(...row.map(room => room.width)) - Math.min(...row.map(room => room.width)),
          gaps: row.slice(1).map((room, index) => Math.round(room.left - row[index].right)),
          ends: [row[0].left - frame.left, frame.right - row.at(-1)!.right],
        }
      })
    })
    expect(rooms.map(line => line.count), `rooms at ${width}px`).toEqual(Array.from({ length: 12 / columns }, () => columns))
    for (const line of rooms) {
      expect(line.uneven).toBeLessThanOrEqual(1)
      // Free controls of one set: 8px between them, and the same to the frame's walls; on the edges of the cards where there is no frame.
      expect(line.gaps).toEqual(line.gaps.map(() => 8))
      const wall = phone || width < 1200 ? 0 : 8
      for (const end of line.ends) expect(Math.abs(end - wall)).toBeLessThanOrEqual(1)
    }
    await band.locator('[data-test="clear-selection"]').click()
    await expect(band).toHaveCount(0)
    await expect(box).not.toBeChecked()
  }
})
