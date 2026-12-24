// The redesigned import entry and dialog in a real browser (ag-system.css §20). PR 52's behaviour stays covered by
// service-delivery.spec.ts; this checks the layout promises: the entry names its key, closing returns to it, and on a
// phone a failed check stays in view above the button it disables.
import { test, expect, type Page } from '@playwright/test'
import type { UserSubscription } from '../src/types'
import { audit } from './audit'
import { keySetupAction, prepare, settings, user } from './fixtures'

const group = { id: 51, name: 'Verified Claude', platform: 'anthropic', claude_code_only: false, status: 'active' }
const key = { id: 51, user_id: user.id, name: 'Synthetic import key', key: 'sk-fixture-import-only', status: 'active', group_id: group.id, group, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }
const publicSettings = { ...settings, api_base_url: 'https://default.example.invalid', custom_endpoints: [{ name: 'JP', endpoint: 'https://jp.example.invalid/gateway', description: 'Japan fixture' }] }
const ok = (data: unknown) => ({ json: { code: 0, data } })

async function openKeys(page: Page, theme: 'light' | 'dark', models: 'ok' | 'fail') {
  await prepare(page, theme, true, 'user', 'zh')
  await page.route('**/setup/status', route => route.fulfill(ok({ needs_setup: false, step: 'complete' })))
  await page.route('**/api/v1/settings/public*', route => route.fulfill(ok(publicSettings)))
  await page.route('**/api/v1/keys**', route => {
    const path = new URL(route.request().url()).pathname
    return route.fulfill(ok(path === '/api/v1/keys/51' ? key : { items: [key], total: 1, page: 1, page_size: 20, pages: 1, total_pages: 1 }))
  })
  await page.route('**/v1/models', route => models === 'ok'
    ? route.fulfill({ json: { data: [{ id: 'claude-sonnet-4-6' }, { id: 'claude-opus-4-6' }] } })
    : route.fulfill({ status: 502, json: { error: 'upstream' } }))
  await page.goto('/keys', { waitUntil: 'networkidle' })
}

for (const theme of ['light', 'dark'] as const) {
  test(`${theme} the import entry names its key, and closing the dialog returns to it`, async ({ page }) => {
    await openKeys(page, theme, 'ok')
    // On a phone card the entry is an item of the card's Set up menu, and focus returns to that menu's button.
    const phone = await page.getByTestId('key-setup-menu').first().isVisible()
    const entry = await keySetupAction(page, '导入到 CCS · Synthetic import key')
    await expect(entry).toHaveAttribute('title', '导入到 CCS · Synthetic import key')
    await entry.focus()
    await entry.press('Enter')
    const dialog = page.getByTestId('ccs-import-dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('.ag-import-key')).toContainText('Synthetic import key')
    await expect(dialog).not.toContainText(key.key)
    await expect(page.getByTestId('ccs-preview')).toBeVisible()
    await audit(page, test.info(), 'import-dialog')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(phone ? page.getByTestId('key-setup-menu').first() : entry).toBeFocused()
  })

  test(`${theme} a failed check stays in view above the import it disables`, async ({ page }) => {
    await openKeys(page, theme, 'fail')
    await (await keySetupAction(page, /导入.*CC/)).click()
    const error = page.getByTestId('ccs-error')
    await expect(error).toBeVisible()
    await expect(error).toBeInViewport()
    const submit = page.getByTestId('ccs-submit')
    await expect(submit).toBeDisabled()
    await expect(submit).toBeInViewport()
    const [errorBox, submitBox] = await Promise.all([error.boundingBox(), submit.boundingBox()])
    expect(errorBox!.y + errorBox!.height).toBeLessThanOrEqual(submitBox!.y)
    await expect(page.getByTestId('ccs-reload')).toBeEnabled()
    await audit(page, test.info(), 'import-failure')
  })

  test(`${theme} the account notices read in both themes: alert, warning, then the titled policy`, async ({ page }) => {
    const start = new Date(Date.now() - 86_400_000).toISOString()
    const expires = new Date(Date.now() + 20 * 86_400_000).toISOString()
    const reset = new Date(Date.now() + 6 * 86_400_000).toISOString()
    const subscription = { id: 71, user_id: user.id, group_id: 51, status: 'active', starts_at: start, expires_at: expires, weekly_window_start: start, weekly_usage_usd: 85, group: { ...group, subscription_type: 'subscription', weekly_limit_usd: 100 } }
    const profile = { ...user, balance: 0, frozen_balance: 10, balance_overflow_admin_allowed: true, balance_overflow_enabled: false }
    await prepare(page, theme, true, 'user', 'zh', [subscription as UserSubscription], profile)
    await page.route('**/setup/status', route => route.fulfill(ok({ needs_setup: false, step: 'complete' })))
    await page.route('**/api/v1/subscriptions/progress*', route => route.fulfill(ok([{ subscription, progress: { id: subscription.id, group_name: group.name, expires_at: expires, weekly: { limit_usd: 100, used_usd: 85, remaining_usd: 15, percentage: 85, window_start: start, resets_at: reset } } }])))
    await page.goto('/dashboard', { waitUntil: 'networkidle' })
    const notices = page.getByTestId('service-notices')
    await expect(notices).toBeVisible()
    await expect(notices.locator('.account-notice')).toHaveCount(3)
    expect(await notices.locator('.account-notice').evaluateAll(rows => rows.map(row => row.getAttribute('data-tone')))).toEqual(['crit', 'warn', 'info'])
    // 充值 stands once on the page (owner, 6 December 2026): in the star over the notices, so their floor starts with the plans.
    await expect(page.getByTestId('account-top-up')).toBeVisible()
    await expect(notices.getByTestId('service-top-up')).toHaveCount(0)
    await expect(notices.locator('.account-notice-actions > :first-child')).toHaveAttribute('href', '/purchase?tab=subscription')
    await notices.scrollIntoViewIfNeeded()
    await audit(page, test.info(), 'notices')
  })
}
