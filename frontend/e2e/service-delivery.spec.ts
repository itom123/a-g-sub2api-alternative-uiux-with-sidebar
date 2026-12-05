import { test, expect } from '@playwright/test'
import { prepare, settings, user } from './fixtures'
import type { UserSubscription } from '../src/types'

const group = { id: 51, name: 'Verified Claude', platform: 'anthropic', claude_code_only: false, status: 'active' }
const key = { id: 51, user_id: user.id, name: 'Synthetic import key', key: 'sk-fixture-import-only', status: 'active', group_id: group.id, group, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }
const publicSettings = { ...settings, api_base_url: 'https://default.example.invalid', custom_endpoints: [{ name: 'JP', endpoint: 'https://jp.example.invalid/gateway', description: 'Japan fixture' }] }
const ok = (data: unknown) => ({ json: { code: 0, data } })

test('group access denial explains the screenshot failure and refresh can recover after access is restored', async ({ page }) => {
  await prepare(page, 'light', true, 'user', 'zh')
  await page.route('**/setup/status', route => route.fulfill(ok({ needs_setup: false, step: 'complete' })))
  await page.route('**/api/v1/settings/public*', route => route.fulfill(ok(publicSettings)))
  await page.route('**/api/v1/keys**', route => route.fulfill(ok(new URL(route.request().url()).pathname === '/api/v1/keys/51'
    ? key : { items: [key], total: 1, page: 1, page_size: 20, pages: 1, total_pages: 1 })))
  let blocked = true
  await page.route('**/v1/models', route => route.fulfill(blocked
    ? { status: 403, json: { code: 'GROUP_NOT_ALLOWED', message: 'private policy response' } }
    : { json: { data: [{ id: 'claude-sonnet-test' }] } }))
  await page.goto('/keys', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /导入.*CC/ }).first().click()
  await expect(page.getByTestId('ccs-error')).toContainText('当前账户没有此 Key 所属分组的使用权限')
  await expect(page.getByTestId('ccs-submit')).toBeDisabled()
  await expect(page.getByTestId('ccs-import-dialog')).not.toContainText('private policy response')
  blocked = false
  await page.getByTestId('ccs-reload').click()
  await expect(page.getByTestId('ccs-error')).toHaveCount(0)
  await expect(page.getByTestId('ccs-model')).toHaveValue('claude-sonnet-test')
  await expect(page.getByTestId('ccs-submit')).toBeEnabled()
})

for (const theme of ['light', 'dark'] as const) {
  test(`${theme} explicit Desktop import retains the chosen route and authorized models`, async ({ page }) => {
    await prepare(page, theme, true, 'user', 'zh')
    await page.route('**/setup/status', route => route.fulfill(ok({ needs_setup: false, step: 'complete' })))
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => {
      window.open = ((url?: string | URL) => { (window as unknown as { __testHandoff: string }).__testHandoff = String(url); return null }) as typeof window.open
    })
    await page.route('**/api/v1/settings/public*', route => route.fulfill(ok(publicSettings)))
    await page.route('**/api/v1/keys**', route => {
      const path = new URL(route.request().url()).pathname
      return route.fulfill(ok(path === '/api/v1/keys/51' ? key : { items: [key], total: 1, page: 1, page_size: 20, pages: 1, total_pages: 1 }))
    })
    await page.route('**/v1/models', route => route.fulfill({ json: { data: [{ id: 'claude-sonnet-4-6' }, { id: 'claude-opus-4-6' }, { id: 'gpt-not-desktop' }] } }))
    await page.goto('/keys', { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: /导入.*CC/ }).first().click()
    const dialog = page.getByTestId('ccs-import-dialog')
    await expect(dialog).toBeVisible()
    await page.getByTestId('ccs-client').selectOption('claude-desktop')
    await page.getByTestId('ccs-route').selectOption('https://jp.example.invalid/gateway')
    await page.getByTestId('ccs-model').selectOption('claude-opus-4-6')
    await expect(page.getByTestId('ccs-role-opus')).toHaveCount(0)
    await expect(page.getByTestId('ccs-preview')).toContainText('https://jp.example.invalid/gateway')
    await expect(dialog).not.toContainText(key.key)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    await page.getByTestId('ccs-submit').click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { __testHandoff?: string }).__testHandoff || '')).toContain('ccswitch://v1/import?')
    const handoff = new URL(await page.evaluate(() => (window as unknown as { __testHandoff: string }).__testHandoff))
    expect(handoff.searchParams.get('app')).toBe('claude-desktop')
    expect(handoff.searchParams.get('endpoint')).toBe('https://jp.example.invalid/gateway')
    expect(handoff.searchParams.get('model')).toBe('claude-opus-4-6')
    expect(handoff.searchParams.has('opusModel')).toBe(false)
    expect(handoff.searchParams.get('apiKey')).toBe(key.key)
    expect(handoff.searchParams.get('enabled')).toBe('false')
    expect(errors).toEqual([])
  })

  test(`${theme} personal notices use independent pools and available wallet funds`, async ({ page }) => {
    const start = new Date(Date.now() - 86_400_000).toISOString()
    const expires = new Date(Date.now() + 20 * 86_400_000).toISOString()
    const reset = new Date(Date.now() + 6 * 86_400_000).toISOString()
    const subscription = { id: 71, user_id: user.id, group_id: 51, status: 'active', starts_at: start, expires_at: expires, weekly_window_start: start, weekly_usage_usd: 85, group: { ...group, subscription_type: 'subscription', weekly_limit_usd: 100 } }
    const profile = { ...user, balance: 0, frozen_balance: 10, balance_overflow_admin_allowed: true, balance_overflow_enabled: false }
    await prepare(page, theme, true, 'user', 'zh', [subscription as UserSubscription], profile)
    await page.route('**/setup/status', route => route.fulfill(ok({ needs_setup: false, step: 'complete' })))
    await page.route('**/api/v1/settings/public*', route => route.fulfill(ok(publicSettings)))
    await page.route('**/api/v1/auth/me', route => route.fulfill(ok(profile)))
    await page.route('**/api/v1/user/profile', route => route.fulfill(ok(profile)))
    await page.route('**/api/v1/subscriptions/progress*', route => route.fulfill(ok([{ subscription, progress: { id: subscription.id, group_name: group.name, expires_at: expires, weekly: { limit_usd: 100, used_usd: 85, remaining_usd: 15, percentage: 85, window_start: start, resets_at: reset } } }])))
    await page.route('**/api/v1/usage?*', route => route.fulfill(ok({ items: [], total: 0, page: 1, page_size: 1 })))
    await page.goto('/subscriptions', { waitUntil: 'networkidle' })
    const notices = page.getByTestId('service-notices')
    await expect(notices).toContainText('钱包暂无可用余额')
    await expect(notices).toContainText('本周额度已用 85%')
    await expect(notices).toContainText('您已关闭余额兜底')
    await expect(notices).toContainText('下次重置')
    await expect(notices).not.toContainText('尚未确认')
    await expect(notices).not.toContainText('近期钱包扣款')
    await expect(notices.getByTestId('warning-threshold')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    await notices.getByTestId('service-top-up').click()
    await expect(page).toHaveURL(/\/purchase\?tab=recharge$/)
  })
}

test('composite import uses the selected gateway scoped Codex manifest', async ({ page }) => {
  await prepare(page, 'light', true, 'user', 'zh')
  await page.route('**/setup/status', route => route.fulfill(ok({ needs_setup: false, step: 'complete' })))
  const compositeKey = { ...key, group: { ...group, platform: 'composite' } }
  await page.addInitScript(() => {
    window.open = ((url?: string | URL) => { (window as unknown as { __testHandoff: string }).__testHandoff = String(url); return null }) as typeof window.open
  })
  await page.route('**/api/v1/settings/public*', route => route.fulfill(ok(publicSettings)))
  await page.route('**/api/v1/keys**', route => route.fulfill(ok(new URL(route.request().url()).pathname === '/api/v1/keys/51'
    ? compositeKey : { items: [compositeKey], total: 1, page: 1, page_size: 20, pages: 1, total_pages: 1 })))
  const catalogs: string[] = []
  await page.route('**/v1/models?client_version=ccswitch-import', route => {
    catalogs.push(route.request().url())
    return route.fulfill({ json: { models: [{ slug: 'scoped-response-model' }] } })
  })
  await page.goto('/keys', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /导入.*CC/ }).first().click()
  await expect(page.getByTestId('ccs-client')).toHaveValue('codex')
  await page.getByTestId('ccs-route').selectOption('https://jp.example.invalid/gateway')
  await page.getByTestId('ccs-model').selectOption('scoped-response-model')
  await page.getByTestId('ccs-submit').click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { __testHandoff?: string }).__testHandoff || '')).toContain('ccswitch://')
  expect(catalogs.at(-1)).toBe('https://jp.example.invalid/gateway/v1/models?client_version=ccswitch-import')
  const params = new URL(await page.evaluate(() => (window as unknown as { __testHandoff: string }).__testHandoff)).searchParams
  expect(params.get('app')).toBe('codex')
  expect(params.get('model')).toBe('scoped-response-model')
  expect(params.get('endpoint')).toBe('https://jp.example.invalid/gateway')
})
