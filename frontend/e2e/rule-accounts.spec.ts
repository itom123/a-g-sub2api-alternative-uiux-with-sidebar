import { expect, test } from '@playwright/test'
import { prepare } from './fixtures'
import { gotoPortal } from './page-readiness'

for (const locale of ['en', 'zh'] as const) {
  for (const channel of [false, true]) {
    const area = channel ? 'channel pricing' : 'group routing'
    test(`${area} account choices stay in scope · ${locale}`, async ({ page }, info) => {
      const phone = info.project.name === 'phone'
      await page.setViewportSize({ width: phone ? 320 : 1440, height: phone ? 720 : 960 })
      await prepare(page, locale === 'zh' ? 'dark' : 'light', true, 'admin', locale)
      const requests: string[] = []
      const accounts = [
        { id: 54, name: 'billing-reports-automation-north-east-asia-compute-team-01' },
        { id: 73, name: locale === 'zh' ? '团队账号' : 'Team account' }
      ]
      await page.route(url => url.pathname === '/api/v1/admin/accounts', route => {
        const platform = new URL(route.request().url()).searchParams.get('platform') || ''
        requests.push(platform)
        return route.fulfill({ json: { code: 0, data: { items: accounts, total: accounts.length } } })
      })
      await gotoPortal(page, channel ? '/admin/channels/pricing?view=custom' : '/admin/groups')
      await page.locator('main .ag-record-toolbar .btn-primary').click()
      const dialog = page.getByRole('dialog').last()
      if (channel) {
        await dialog.getByRole('checkbox', { name: /OpenAI/i }).check()
        await dialog.getByRole('tab', { name: /OpenAI/i }).click()
        await dialog.getByRole('button', { name: /Add Rule|添加规则/ }).click()
      } else {
        await dialog.getByRole('tab', { name: /Models|模型/ }).click()
        const routing = dialog.locator('[id$="-switch-create-form-model-routing-enabled"]')
        if (await routing.getAttribute('aria-checked') !== 'true') await routing.click()
        await dialog.getByRole('button', { name: /Add Routing Rule|添加路由规则/ }).click()
      }
      const field = dialog.locator('.rule-account-search:visible').first()
      const input = field.getByRole('combobox')
      const options = page.locator('.admin-search-options button[role="option"]')
      await expect(input).toHaveAccessibleName(/\S/)
      await input.click()
      await expect(options).toHaveCount(2)
      await input.press('ArrowDown')
      await input.press('Enter')
      await expect(field.locator('li')).toContainText(accounts[0].name)
      await expect(input).toBeFocused()
      await expect(input).toHaveAttribute('aria-expanded', 'false')
      if (phone) await input.tap()
      else await input.click()
      await expect(options.first()).toBeDisabled()
      await input.press('ArrowDown')
      await input.press('Enter')
      await expect(field.locator('li')).toHaveCount(2)
      expect(requests.length).toBeGreaterThanOrEqual(2)
      expect(new Set(requests)).toEqual(new Set([channel ? 'openai' : 'anthropic']))
      expect(await field.evaluate(el => {
        const row = el.closest('form')!
        return el.scrollWidth <= el.clientWidth + 1 && row.scrollWidth <= row.clientWidth + 1
      })).toBe(true)
      await field.locator('li button').first().click()
      await expect(field.locator('li')).toHaveCount(1)
      await expect(input).toBeFocused()
      await input.press('Escape')
      await expect(options).toHaveCount(0)
      await expect(dialog).toBeVisible()
    })
  }
}
