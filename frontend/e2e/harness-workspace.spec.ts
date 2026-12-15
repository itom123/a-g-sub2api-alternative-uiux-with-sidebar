import { expect, test } from '@playwright/test'
import type { HarnessDevice, HarnessState } from '../src/api/harness'
import { audit } from './audit'
import { hasStoredHarnessOwner, mockHarnessOwner, prepare, user } from './fixtures'
import { gotoPortal, reloadPortal } from './page-readiness'

const languages = [
  { locale: 'en', title: 'AG_> Harness', first: 'Add first employee', computers: 'Computers' },
  { locale: 'zh', title: 'AG_>智能体工作台', first: '添加首位员工', computers: '电脑' },
] as const

for (const theme of ['light', 'dark'] as const) {
  for (const { locale, title, first, computers } of languages) {
    test(`Harness ${locale} ${theme} · first employee, two paired computers and account change`, async ({ page, context }, info) => {
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      const now = new Date().toISOString()
      const key = { id: 51, name: 'Studio', group_id: 8, group_name: 'Composite', limit: 50, used: 9 }
      const state: HarnessState = { employees: [], keys: [key], requests: [], audit: [], observed_at: now }
      await prepare(page, theme, true, 'user', locale)
      await mockHarnessOwner(page, state)
      await gotoPortal(page, '/harness')
      const workspace = page.getByTestId('harness-page')
      await expect(workspace).toHaveAttribute('data-mode', 'personal')
      await expect(page).toHaveTitle(title)
      await expect(page.locator('#app-sidebar a[href="/harness"] .sidebar-label')).toHaveText(title)
      await expect(page.getByTestId('header-breadcrumb').locator('.ag-breadcrumb-page:visible')).toHaveText(title)
      await expect(workspace.locator('h1')).toHaveText(title)
      await workspace.getByRole('button', { name: first, exact: true }).click()
      await expect(page.locator('#harness-employee-form')).toBeVisible()

      // The next owner snapshot contains one person with two redeemed registrations.
      const device: HarnessDevice = {
        id: 'workstation-1', employee_id: 'member-a', alias: 'Studio desktop', hostname: 'studio-1', os: 'windows',
        app_version: '1.0', status: 'active', version: 1, registered_at: now, last_seen: now,
        usage_30d: 4, requests_30d: 8, reauthorize_required: false,
      }
      state.employees.push({
        id: device.employee_id, name: 'Example member', team: 'Studio', status: 'active', key_id: key.id, key_name: key.name,
        group_id: key.group_id, group_name: key.group_name, images: false, pin_set: true, version: 2, security_version: 1,
        devices: [device, { ...device, id: 'workstation-2', alias: 'Studio laptop', hostname: 'studio-2', os: 'macos' }],
        usage_30d: 9, unattributed_30d: 1,
        quota: { employee_id: device.employee_id, scope: 'employee_key', shared_across_devices: true, unlimited: false,
          used: key.used, limit: key.limit, remaining: 41, windows: [], currency: 'USD', observed_at: now },
      })
      await reloadPortal(page)
      await expect(workspace).toHaveAttribute('data-mode', 'team')
      await expect(workspace.locator('.readings strong')).toHaveText(['1', '2', '0', '16'])
      await expect(workspace.getByRole('alert')).toHaveCount(0)
      await workspace.locator('table button[aria-expanded="false"]').click()
      await expect(workspace.locator('.details .computer')).toHaveCount(2)
      await audit(page, info, 'team')
      await workspace.getByRole('tab', { name: computers, exact: true }).click()
      await expect(workspace.locator('.computer')).toHaveCount(2)
      expect(await hasStoredHarnessOwner(page)).toBe(false)

      // Use a same-origin document without launching a second app or contacting a service.
      const peer = await context.newPage()
      await peer.route('**/account-switch', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
      await peer.goto('/account-switch')
      await peer.evaluate(profile => {
        localStorage.setItem('auth_user', JSON.stringify(profile))
        localStorage.setItem('auth_token', 'replacement-fixture')
      }, { ...user, id: user.id + 1 })
      await expect(page).toHaveURL('/dashboard')
      await expect(workspace).toHaveCount(0)
      await expect(page.locator('a[href="/harness"], [data-testid="harness-inbox"]')).toHaveCount(0)
      await expect(page.getByText('Studio laptop', { exact: true })).toHaveCount(0)
      expect(await hasStoredHarnessOwner(page)).toBe(false)
      expect(errors).toEqual([])
      await peer.close()
    })
  }
}
