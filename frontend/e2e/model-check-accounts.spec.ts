import { expect, test, type Page } from '@playwright/test'
import { prepare } from './fixtures'

const counts = (peak: number) => Array.from({ length: 355 }, (_, place) => Math.abs(place - peak) < 20 ? 6 : 2)
const result = (look: 'same' | 'other') => ({ model: 'large', look, entry: 'large', confidence: 0.97, closest: look === 'same' ? 'large' : 'small', closest_by: 0.99, rounds: 1, numbers: 900, now: counts(look === 'same' ? 100 : 250) })
const warning = { account: 2, name: 'Account B', kind: 'other', serving: true, models: [{ model: 'large', closest: 'small' }] }
const account = (id: number, name: string, look: 'same' | 'other', more = {}) => ({
  id, name, platform: 'openai', plan: 'Plus', serving: true, strange: look === 'other', hours: look === 'other' ? 24 : 168, asked: false, next_at: '2027-01-20T12:00:00Z',
  models: [{ name: 'large', requests: 100 }], tests: [{ id: id + 10, at: '2027-01-19T12:00:00Z', results: [result(look)] }], ...more,
})
const accounts = {
  since: '2027-01-12T00:00:00Z', busy: false, plan: { enabled: true, every: 168, strange: 24, own: {} }, shapes: { large: counts(100), small: counts(250) },
  accounts: [account(1, 'Account A', 'same'), account(2, 'Account B', 'other', { warning })],
}

async function open(page: Page, path: string, locale: 'zh' | 'en') {
  await prepare(page, 'light', true, 'admin', locale)
  await page.unroute('**/CheckWarning*')
  const sent: [string, unknown][] = []
  await page.route('**/api/v1/model-check', route => route.fulfill({ json: { code: 0, data: { admin_only: true, weeks: [] } } }))
  await page.route('**/api/v1/admin/model-check/**', route => {
    const request = route.request(), address = new URL(request.url()).pathname.split('/model-check/')[1]!
    if (request.method() !== 'GET') { sent.push([address, request.postDataJSON()]); return route.fulfill({ json: { code: 0, data: null } }) }
    return route.fulfill({ json: { code: 0, data: address === 'accounts/warnings' ? [warning] : accounts } })
  })
  await page.goto(path)
  return sent
}

test('a warning opens on the admin pages, leads to its account, and is not shown twice', async ({ page }) => {
  await open(page, '/admin/dashboard', 'zh')
  const popout = page.getByRole('dialog').filter({ hasText: 'Account B' })
  await expect(popout).toContainText('1 个模型不一致')
  await popout.getByRole('button', { name: '查看' }).click()
  await expect(page).toHaveURL(/\/weekly-check\?account=2$/)
  await expect(page.locator('.check-accounts > button[aria-selected=true]')).toContainText('Account B')
  await Promise.all([page.waitForResponse(answer => answer.url().includes('/accounts/warnings')), page.goto('/admin/dashboard')])
  await page.waitForTimeout(300)
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

for (const locale of ['zh', 'en'] as const) {
  test(`the time of one account is set, and the chosen ones are tested now, ${locale}`, async ({ page }) => {
    const sent = await open(page, '/weekly-check?account=2', locale)
    const plan = page.getByTestId('model-check-schedule'), row = plan.getByRole('listitem').filter({ hasText: 'Account A' }), save = plan.getByRole('button', { name: locale === 'zh' ? '保存' : 'Save' })
    await expect(save).toBeDisabled()
    await row.getByRole('button').first().click()
    await page.getByRole('option', { name: locale === 'zh' ? '单独设置' : 'Own time' }).click()
    await row.getByRole('button').nth(1).click()
    await page.getByRole('option', { name: locale === 'zh' ? '小时' : 'hours' }).click()
    await row.getByRole('spinbutton').fill('6')
    await save.click()
    await expect.poll(() => sent).toEqual([['accounts/plan', { enabled: true, every: 168, strange: 24, own: { 1: 6 } }]])
    for (const mark of await plan.getByRole('checkbox').all()) await mark.check()
    await plan.getByTestId('model-check-test-chosen').click()
    await expect.poll(() => sent.slice(1)).toEqual([['accounts/run', { accounts: [1, 2] }]])
    // No word of a control is cut.
    const cut = await plan.locator('.select-value').evaluateAll(all => all.filter(one => one.scrollWidth > one.clientWidth).map(one => one.textContent))
    expect(cut).toEqual([])
  })
}
