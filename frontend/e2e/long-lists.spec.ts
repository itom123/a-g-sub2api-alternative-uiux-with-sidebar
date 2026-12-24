import { expect, test, type Page, type Response } from '@playwright/test'
import { prepare } from './fixtures'
import { gotoPortal } from './page-readiness'
import { rowActionRoutes } from './row-action-fixtures'

// A list longer than the window scrolls inside its frame, between its controls and its foot (components/layout/
// TablePageLayout.vue). On 23 December 2026 a frame that was only limited by max-height cut off the last rows and the page
// buttons, with nothing left to scroll. Short sample lists did not show it, so this check grows the page's own sample to
// a full page of rows first.
const ROWS = 24
const lists = [
  { path: '/keys', role: 'user' }, { path: '/orders', role: 'user' },
  { path: '/admin/users', role: 'admin' }, { path: '/admin/groups', role: 'admin' }, { path: '/admin/subscriptions', role: 'admin' },
  { path: '/admin/proxies', role: 'admin' }, { path: '/admin/orders', role: 'admin' }, { path: '/admin/accounts', role: 'admin' },
  { path: '/admin/redeem', role: 'admin' }, { path: '/admin/promo-codes', role: 'admin' }, { path: '/admin/announcements', role: 'admin' }, { path: '/admin/audit-logs', role: 'admin' },
  { path: '/admin/channels/pricing?view=custom', role: 'admin' },
  { path: '/admin/affiliates/invites', role: 'admin' }, { path: '/admin/affiliates/rebates', role: 'admin' }, { path: '/admin/affiliates/transfers', role: 'admin' },
] as const

const account = { id: 1, name: 'Operations', platform: 'openai', type: 'oauth', status: 'active', schedulable: true, concurrency: 10, priority: 50, credentials: {}, extra: {}, groups: [], group_ids: [] }

const order = { id: 1, user_id: 42, amount: 50, pay_amount: 50, fee_rate: 0, payment_type: 'alipay', out_trade_no: 'AG20261207001', status: 'COMPLETED', order_type: 'balance', created_at: '2026-12-07T10:00:00Z', expires_at: '2026-12-07T10:30:00Z', refund_amount: 0 }

const people = { inviter_id: 42, inviter_email: 'account@example.invalid', inviter_username: 'Account', invitee_id: 43, invitee_email: 'friend@example.invalid', invitee_username: '', created_at: '2026-12-07T10:00:00Z' }

const own: Record<string, object> = {
  '/api/v1/admin/channels': { id: 1, name: 'Fixture', description: '', status: 'active', group_ids: [], model_pricing: [], model_mapping: {}, created_at: '2026-12-07T10:00:00Z' },
  '/api/v1/admin/accounts': account,
  '/api/v1/payment/orders/my': order,
  '/api/v1/admin/redeem-codes': { id: 1, code: 'FIXTURE-CODE', type: 'balance', value: 50, status: 'unused', used_by: null, used_at: null, created_at: '2026-12-07T10:00:00Z', expires_at: null },
  '/api/v1/admin/promo-codes': { id: 1, code: 'WELCOME10', bonus_amount: 5, max_uses: 100, used_count: 37, status: 'active', expires_at: null, notes: null, created_at: '2026-12-07T10:00:00Z', updated_at: '2026-12-07T10:00:00Z' },
  '/api/v1/admin/announcements': { id: 1, title: 'Maintenance', content: 'Short notice.', status: 'active', notify_mode: 'silent', targeting: {}, starts_at: null, ends_at: null, created_at: '2026-12-07T10:00:00Z', updated_at: '2026-12-07T10:00:00Z' },
  '/api/v1/admin/affiliates/invites': { id: 1, ...people, aff_code: 'EXAMPLE', total_rebate: 5 },
  '/api/v1/admin/affiliates/rebates': { id: 1, ...people, order_id: 7, out_trade_no: 'AG20261207001', order_amount: 50, pay_amount: 50, rebate_amount: 5, payment_type: 'alipay', order_status: 'COMPLETED' },
  '/api/v1/admin/affiliates/transfers': { id: 1, ledger_id: 1, action: 'transfer', user_id: 42, user_email: 'account@example.invalid', username: 'Account', amount: 5, balance_after: 55, available_quota_after: 0, frozen_quota_after: 0, history_quota_after: 5, snapshot_available: true, created_at: '2026-12-07T10:00:00Z' },
  '/api/v1/admin/audit-logs': { id: 1, created_at: '2026-12-07T10:00:00Z', actor_user_id: 42, actor_email: 'account@example.invalid', actor_role: 'admin', auth_method: 'jwt', action: 'admin.accounts.update', method: 'PUT', path: '/api/v1/admin/accounts/3', request_id: 'req-1', client_ip: '192.0.2.1', user_agent: 'Fixture/1.0', status_code: 200, latency_ms: 40 },
}

/** Answers of the page that hold rows, by path. */
async function samples(page: Page, open: () => Promise<void>) {
  const found = new Map<string, { id?: number }[]>()
  const read = async (response: Response) => {
    if (response.request().method() !== 'GET' || !response.url().includes('/api/v1/')) return
    const items = (await response.json().catch(() => null))?.data?.items
    if (Array.isArray(items) && items.length && items[0]?.id !== undefined) found.set(new URL(response.url()).pathname, items)
  }
  page.on('response', read)
  await open()
  await page.waitForLoadState('networkidle')
  page.off('response', read)
  return found
}

for (const { path, role } of lists) {
  for (const [width, height] of [[1440, 900], [1280, 700]] as const) {
    test(`${path} reaches its last row and its pages at ${width}x${height}`, async ({ page }, info) => {
      test.skip(info.project.name !== 'desktop', 'phones stack their records and scroll the page')
      await page.setViewportSize({ width, height })
      await prepare(page, 'light', true, role, 'zh')
      await rowActionRoutes(page)
      await page.route(url => url.pathname in own, route => route.request().method() !== 'GET' ? route.fallback() : route.fulfill({ json: { code: 0, data: { items: [own[new URL(route.request().url()).pathname]], total: 1, page: 1, page_size: 20, pages: 1 } } }))
      const found = await samples(page, () => gotoPortal(page, path))
      expect(found.size, 'the sample answers of the page hold rows').toBeGreaterThan(0)
      await page.route(url => found.has(url.pathname), route => {
        if (route.request().method() !== 'GET') return route.fallback()
        const rows = found.get(new URL(route.request().url()).pathname)!
        const items = Array.from({ length: ROWS }, (_, index) => ({ ...rows[index % rows.length], id: 1000 + index }))
        return route.fulfill({ json: { code: 0, data: { items, total: ROWS * 3, page: 1, page_size: ROWS, pages: 3, total_pages: 3 } } })
      })
      await gotoPortal(page, path)
      const rows = page.locator('main .table-wrapper tbody tr[data-row-id]')
      await expect(rows.first()).toBeVisible()
      await expect(page.locator('main .ag-pagination')).toBeInViewport({ ratio: 1 })
      await page.locator('main .table-wrapper').evaluate(list => { list.scrollTop = list.scrollHeight })
      await expect(page.locator(`main .table-wrapper tr[data-row-id="${1000 + ROWS - 1}"]`)).toBeInViewport({ ratio: 1 })
      await expect(page.locator('main .ag-pagination')).toBeInViewport({ ratio: 1 })
      // The controls stay as well, and the page itself has nothing to scroll.
      await expect(page.locator('main .ag-record-toolbar')).toBeInViewport({ ratio: 1 })
      expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(1)
    })
  }
}
