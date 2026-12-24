import { expect, test } from '@playwright/test'
import { prepare } from './fixtures'

for (const theme of ['light', 'dark'] as const) {
  test(`global reasoning mappings remain concise and save in visible order (${theme})`, async ({ page }, testInfo) => {
    await prepare(page, theme, true, 'admin', 'zh')
    let policy = {
      enabled: true,
      mappings: [
        { from: 'none', to: 'low', model: 'gpt-6', match_type: 'prefix' },
        { from: 'none', to: 'high', model: 'gpt-6.2-sol', match_type: 'exact' },
      ],
    }
    let saves = 0
    await page.route('**/api/v1/admin/settings/reasoning-effort*', async route => {
      if (route.request().method() === 'PUT') {
        policy = route.request().postDataJSON()
        saves += 1
      }
      await route.fulfill({ json: { code: 0, data: policy } })
    })
    await page.goto('/admin/settings', { waitUntil: 'domcontentloaded' })
    await page.getByRole('tab', { name: '网关服务', exact: true }).click()
    const panel = page.getByTestId('global-reasoning-effort-settings')
    await expect(panel).toBeVisible()
    await expect(panel.getByRole('textbox')).toHaveCount(2)
    await expect(panel.getByRole('textbox').first()).toHaveValue('gpt-6')
    await expect(panel.getByRole('button', { name: '添加映射', exact: true })).toBeVisible()
    await expect(panel.getByText('请求值', { exact: true }).first()).toBeVisible()
    await expect(panel.getByText('转发值', { exact: true }).first()).toBeVisible()
    await panel.getByRole('button', { name: '上移映射', exact: true }).nth(1).click()
    await expect(panel.getByRole('textbox').first()).toHaveValue('gpt-6.2-sol')
    await panel.getByRole('button', { name: '保存', exact: true }).click()
    // Every section of the page answers with the shared notice now, not with a line of its own.
    await expect(page.locator('.ag-toast[data-type="success"]').filter({ hasText: '已保存' })).toBeVisible()
    await expect(panel.getByRole('alert')).toHaveCount(0)
    expect(saves).toBe(1)
    expect(policy.mappings.map(rule => rule.model)).toEqual(['gpt-6.2-sol', 'gpt-6'])
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
    // Isolate the component receipt from fixed page chrome and unrelated
    // settings-fixture toasts; component errors are asserted above.
    await panel.screenshot({ path: testInfo.outputPath('global-reasoning-settings.png'),
      style: 'header, .settings-tabs-shell, [role="alert"] { visibility: hidden !important; }' })
  })
}
