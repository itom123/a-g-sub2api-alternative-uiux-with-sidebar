import { expect, test } from '@playwright/test'
import { prepare } from './fixtures'

const DAY = 86_400_000
const account = (id: number, name: string, over: Record<string, unknown> = {}) => ({
  id, name, platform: 'anthropic', type: 'oauth', status: 'active', schedulable: true, error_message: null,
  created_at: '2026-10-01T00:00:00Z', parent_account_id: null, credentials: {}, extra: {}, ...over,
})
const ended = 'Token refresh failed (non-retryable): token refresh failed: status 400, body: {"error": "invalid_grant"}'
const items = [
  account(18, 'Claude A', { status: 'error', error_message: ended }),
  account(7, 'Claude B', { created_at: new Date(Date.now() - 27 * DAY).toISOString() }),
]

for (const [theme, locale] of [['light', 'zh'], ['dark', 'en']] as const) {
  test(`an ended login pops up and opens its sign-in, ${locale}`, async ({ page }, info) => {
    await prepare(page, theme, true, 'admin', locale)
    await page.unroute('**/LoginReminder*')
    await page.route(url => url.pathname === '/api/v1/admin/accounts', route => route.fulfill({ json: { code: 0, data: { items, total: 2, page: 1, page_size: 200, pages: 1 } } }))
    await page.goto('/admin/dashboard')

    const popout = page.getByRole('dialog').filter({ hasText: 'Claude A' })
    await expect(popout).toBeVisible()
    await expect(popout.getByRole('listitem')).toHaveCount(2)
    await expect(popout.getByText(locale === 'zh' ? '只有重新授权有效' : 'Only re-authorizing does')).toBeVisible()
    // An ended login is marked in the alert colour, one that still works is not.
    const colour = (name: string) => popout.getByRole('listitem').filter({ hasText: name }).locator('.login-state').evaluate(el => getComputedStyle(el).color)
    expect(await colour('Claude A')).toBe(theme === 'light' ? 'rgb(156, 0, 24)' : 'rgb(255, 101, 117)')
    expect(await colour('Claude B')).not.toBe(await colour('Claude A'))
    // The words of a control stand on one line, also on a phone.
    for (const button of await popout.getByRole('listitem').getByRole('button').all()) {
      expect((await button.boundingBox())!.height).toBeLessThanOrEqual(48)
    }
    if (process.env.SHOTS) await page.screenshot({ animations: 'disabled', path: `${process.env.SHOTS}/${info.project.name}-${theme}-${locale}.png` })

    await popout.getByRole('listitem').filter({ hasText: 'Claude A' }).getByRole('button').click()
    await expect(page.getByRole('dialog').filter({ hasText: locale === 'zh' ? '重新授权账号' : 'Re-authorize account' })).toBeVisible()
    if (process.env.SHOTS) await page.screenshot({ animations: 'disabled', path: `${process.env.SHOTS}/${info.project.name}-${theme}-${locale}-signin.png` })
  })
}
