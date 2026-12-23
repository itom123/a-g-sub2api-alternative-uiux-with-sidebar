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
        }
        return issues
      }), { message: 'account labels at ' + width }).toEqual([])
    }
    await page.setViewportSize({ width: widths[0], height: 820 })
    const quota = page.locator('[data-capacity="daily"]:visible .capacity-detail')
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
