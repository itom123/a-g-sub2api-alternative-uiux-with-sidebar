import { expect, test, type Page, type Route } from '@playwright/test'
import { prepare, response } from './fixtures'

// Choosing many rows and changing them at once. Every request is answered here; nothing reaches a server.
const ok = (data: unknown) => ({ json: { code: 0, data } })
const iso = '2026-12-01T10:00:00Z'
const at = (path: string) => (url: URL) => url.pathname === `/api/v1${path}`
const customer = (id: number, extra = {}) => ({
  id, email: `user${id}@example.test`, username: `User ${id}`, role: 'user', status: 'active', balance: 10, concurrency: 5, rpm_limit: 0,
  allowed_groups: [1], notes: '', created_at: iso, updated_at: iso, last_used_at: iso, last_active_at: iso, ...extra
})

/** A list of the given rows, by page, and what is sent to change them. */
async function serve(page: Page, path: string, rows: Array<{ id: number }>, change: (route: Route, id: number) => unknown = () => ok({})) {
  const sent: Array<{ method: string; id: number; body: unknown }> = []
  let list = rows
  await page.route(at(path), (route) => {
    const query = new URL(route.request().url()).searchParams
    const size = Number(query.get('page_size') || 20)
    const start = (Number(query.get('page') || 1) - 1) * size
    return route.fulfill(ok({ items: list.slice(start, start + size), total: list.length, page: Number(query.get('page') || 1), page_size: size, pages: Math.ceil(list.length / size) }))
  })
  await page.route((url) => new RegExp(`^/api/v1${path}/\\d+$`).test(url.pathname), (route) => {
    const request = route.request()
    const id = Number(new URL(request.url()).pathname.split('/').pop())
    if (request.method() === 'GET') return route.fulfill(ok(list.find((row) => row.id === id)))
    sent.push({ method: request.method(), id, body: request.postDataJSON() })
    const answer = change(route, id) as any
    if (request.method() === 'DELETE' && !answer.status) list = list.filter((row) => row.id !== id)
    return route.fulfill(answer)
  })
  return sent
}

const chooseAll = (page: Page) => page.locator('main [data-test="select-all"]:visible, main [data-test="select-all-mobile"]:visible').check()
const band = (page: Page) => page.locator('[data-test="bulk-band"]')
/** An act stands in the band, or on a phone behind More. */
async function act(page: Page, key: string) {
  const more = page.locator('[data-test="bulk-more"]')
  if (await more.isVisible() && !await band(page).locator(`[data-test="bulk-${key}"]`).count()) await more.click()
  await page.locator(`[data-test="bulk-${key}"]`).click()
}

test('users: every page is chosen, groups are added, and a refused row stays for another try', async ({ page }) => {
  await prepare(page, 'light', true, 'admin', 'en')
  let refuse = true
  const users = Array.from({ length: 25 }, (_, index) => customer(index + 1))
  const sent = await serve(page, '/admin/users', users, (_route, id) => id === 7 && refuse ? { status: 400, json: { code: 400, message: 'fixture refusal' } } : ok(customer(id)))
  await page.route(at('/admin/groups/all'), (route) => route.fulfill(ok((response('/admin/groups') as any).items.map((group: object, index: number) => ({ ...group, id: index + 1, status: 'active', subscription_type: 'standard', is_exclusive: true })))))
  await page.goto('/admin/users', { waitUntil: 'networkidle' })

  await chooseAll(page)
  await expect(band(page)).toContainText('20 selected')
  await act(page, 'select-all')
  await expect(band(page)).toContainText('25 selected')

  await page.locator('[data-test="bulk-edit"]').click()
  const dialog = page.getByRole('dialog', { name: 'Bulk edit' })
  await expect(dialog.locator('[data-test="bulk-submit"]')).toBeDisabled()
  await dialog.locator('[data-test="enable-concurrency"]').check()
  await dialog.locator('[data-test="concurrency-input"]').fill('9')
  await dialog.locator('[data-test="enable-allowed_groups"]').check()
  await dialog.locator('[data-field="allowed_groups"] .ag-group-list input').nth(1).check()
  await dialog.locator('[data-test="enable-notes"]').check()
  await dialog.locator('[data-test="notes-none"]').check()
  await dialog.locator('[data-test="bulk-submit"]').click()

  await expect(dialog.locator('[data-test="bulk-failures"]')).toContainText('user7@example.test: fixture refusal')
  expect(sent).toHaveLength(25)
  expect(sent.find(({ id }) => id === 1)?.body).toEqual({ concurrency: 9, allowed_groups: [1, 2], notes: '' })
  refuse = false
  await dialog.locator('[data-test="bulk-submit"]').click()
  await expect(dialog).toHaveCount(0)
  expect(sent).toHaveLength(26)
  expect(sent[25].id).toBe(7)
  await expect(band(page)).toHaveCount(0)
})

test('users: a filter lets the selection go', async ({ page }) => {
  await prepare(page, 'light', true, 'admin', 'en')
  await serve(page, '/admin/users', [customer(1), customer(2)])
  await page.goto('/admin/users', { waitUntil: 'networkidle' })
  await chooseAll(page)
  await expect(band(page)).toBeVisible()
  await page.locator('main .ag-search input').first().fill('user1')
  await expect(band(page)).toHaveCount(0)
})

test('users to announcement: the chosen accounts are its audience, once', async ({ page }) => {
  await prepare(page, 'light', true, 'admin', 'en')
  await serve(page, '/admin/users', [customer(1), customer(2)])
  await page.route((url) => /^\/api\/v1\/admin\/users\/\d+$/.test(url.pathname), (route) => route.fulfill(ok(customer(Number(route.request().url().split('/').pop()?.split('?')[0])))))
  await page.route(at('/admin/announcements/reach'), (route) => route.fulfill(ok({ matched: 2, total: 40 })))
  let created: any
  await page.route(at('/admin/announcements'), (route) => {
    if (route.request().method() !== 'POST') return route.fulfill(ok({ items: [], total: 0, page: 1, page_size: 20, pages: 0 }))
    created = route.request().postDataJSON()
    return route.fulfill(ok({ id: 1, ...created }))
  })
  await page.goto('/admin/users', { waitUntil: 'networkidle' })
  await chooseAll(page)
  await act(page, 'announce')
  await expect(page).toHaveURL(/\/admin\/announcements$/)
  const dialog = page.getByRole('dialog', { name: 'Create Announcement' })
  await expect(dialog).toContainText('user2@example.test')
  await expect(dialog.locator('[data-test="targeting-reach"]')).toContainText('Reaches 2 of 40')
  // Enter in the search looks for people; it does not save the announcement for those found so far.
  await dialog.locator('.user-picker input[type="text"]').fill('user')
  await dialog.locator('.user-picker input[type="text"]').press('Enter')
  expect(created).toBeUndefined()
  await dialog.locator('input[type="text"]').first().fill('Maintenance')
  await dialog.locator('textarea').fill('Tonight')
  await dialog.locator('button[type="submit"]').click()
  await expect(dialog).toHaveCount(0)
  expect(created.targeting).toEqual({ any_of: [{ all_of: [{ type: 'user', operator: 'in', user_ids: [1, 2] }] }] })
  await page.reload({ waitUntil: 'networkidle' })
  await expect(dialog).toHaveCount(0)
})

test('users: a withdrawal says its sum and is asked for once more', async ({ page }) => {
  await prepare(page, 'light', true, 'admin', 'en')
  await serve(page, '/admin/users', [customer(1), customer(2)])
  const booked: any[] = []
  await page.route((url) => /\/admin\/users\/\d+\/balance$/.test(url.pathname), (route) => {
    booked.push({ body: route.request().postDataJSON(), key: route.request().headers()['idempotency-key'] })
    return route.fulfill(ok({}))
  })
  await page.goto('/admin/users', { waitUntil: 'networkidle' })
  await chooseAll(page)
  await act(page, 'balance')
  const dialog = page.getByRole('dialog', { name: 'Adjust balance' })
  await dialog.locator('[data-test="operation-subtract"]').click()
  await dialog.locator('[data-test="amount-input"]').fill('70')
  await expect(dialog.locator('[data-test="bulk-summary"]')).toHaveText('2 accounts × ¥70.00 = ¥140.00')
  await dialog.locator('[data-test="bulk-submit"]').click()
  expect(booked).toHaveLength(0)
  await page.getByRole('button', { name: 'Withdraw 2' }).click()
  await expect(dialog).toHaveCount(0)
  expect(booked.map(({ body }) => [body.operation, body.balance])).toEqual([['subtract', 10], ['subtract', 10]])
  expect(new Set(booked.map(({ key }) => key)).size).toBe(2)
})

test('groups: nothing is deleted before the question is answered', async ({ page }) => {
  await prepare(page, 'light', true, 'admin', 'en')
  const group = (response('/admin/groups') as any).items[0]
  const sent = await serve(page, '/admin/groups', [1, 2].map((id) => ({ ...group, id, name: `Group ${id}` })))
  await page.goto('/admin/groups', { waitUntil: 'networkidle' })
  await chooseAll(page)
  await act(page, 'delete')
  const question = page.getByRole('dialog')
  await expect(question).toContainText('Group 1 · Group 2')
  await question.getByRole('button', { name: 'Cancel' }).click()
  await expect(question).toHaveCount(0)
  expect(sent).toHaveLength(0)
  await act(page, 'delete')
  await question.getByRole('button', { name: 'Delete 2' }).click()
  await expect(band(page)).toHaveCount(0)
  expect(sent.map(({ method, id }) => [method, id])).toEqual([['DELETE', 1], ['DELETE', 2]])
})

test('customer keys: only the keys that are off are switched on', async ({ page }) => {
  await prepare(page, 'light', true, 'user', 'en')
  const [key] = (response('/keys') as any).items
  const sent = await serve(page, '/keys', [{ ...key, id: 1, name: 'On', status: 'active' }, { ...key, id: 2, name: 'Off', status: 'inactive' }])
  await page.goto('/keys', { waitUntil: 'networkidle' })
  await chooseAll(page)
  await act(page, 'enable')
  await page.getByRole('dialog').getByRole('button', { name: 'Enable 1' }).click()
  await expect.poll(() => sent).toEqual([{ method: 'PUT', id: 2, body: { status: 'active' } }])
})

// What a page can do with chosen rows stays in the window and fits beside the open index, in both languages.
for (const [path, role] of [['/admin/users', 'admin'], ['/admin/groups', 'admin'], ['/admin/announcements', 'admin'], ['/admin/promo-codes', 'admin'], ['/admin/orders', 'admin'], ['/admin/orders/plans', 'admin'], ['/keys', 'user'], ['/orders', 'user']] as const) {
  test(`the band on ${path} is whole`, async ({ page }) => {
    await prepare(page, 'dark', true, role, 'zh')
    const order = { user_id: 7, user_email: 'buyer@example.test', amount: 50, pay_amount: 50, fee_rate: 0, payment_type: 'alipay', status: 'PENDING', order_type: 'balance', created_at: iso, expires_at: iso, refund_amount: 0 }
    const orders = ok({ items: [{ ...order, id: 1, out_trade_no: 'AG1' }], total: 1, page: 1, page_size: 20, pages: 1 })
    await page.route((url) => /\/payment\/orders(\/my)?$/.test(url.pathname), (route) => route.fulfill(orders))
    await page.route(at('/admin/announcements'), (route) => route.fulfill(ok({ items: [{ id: 1, title: 'Notice', content: '', status: 'active', notify_mode: 'silent', targeting: {}, created_at: iso, updated_at: iso }], total: 1, page: 1, page_size: 20, pages: 1 })))
    await page.route(at('/admin/promo-codes'), (route) => route.fulfill(ok({ items: [{ id: 1, code: 'WELCOME', bonus_amount: 5, max_uses: 0, used_count: 0, status: 'active', expires_at: null, notes: '', created_at: iso, updated_at: iso }], total: 1, page: 1, page_size: 20, pages: 1 })))
    await page.route(at('/admin/payment/plans'), (route) => route.fulfill(ok([{ id: 1, group_id: 1, name: 'Plan', description: '', price: 5, validity_days: 30, validity_unit: 'days', features: '', for_sale: true, sort_order: 1 }])))
    await page.goto(path, { waitUntil: 'networkidle' })
    await chooseAll(page)
    await expect(band(page)).toBeInViewport({ ratio: 1 })
    // Two lines at most, however much can be done.
    expect((await band(page).boundingBox())!.height).toBeLessThanOrEqual(110)
    const wrong = await band(page).evaluate((node) => {
      const frame = node.getBoundingClientRect()
      return [...node.children].filter((child) => {
        const box = child.getBoundingClientRect()
        return child.scrollWidth > child.clientWidth + 1 || box.right > frame.right + 1 || box.left < frame.left - 1
      }).map((child) => child.textContent)
    })
    expect(wrong).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
  })
}
