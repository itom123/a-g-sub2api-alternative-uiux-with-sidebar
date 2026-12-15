import { expect, test } from '@playwright/test'
import { join } from 'node:path'
import { mockHarnessOwner, prepare } from '../../e2e/fixtures'
import type { HarnessState } from '../../src/api/harness'

const root = join(process.env.RUNNER_TEMP!, 'archived-portal')
const base = '/api/v1/harness/managed/v1/owner/'
const scenarios = [
  'open', 'open-phone', 'no-keys', 'poll-denied', 'poll-busy', 'profile-error', 'profile-lost',
  'no-totp', 'key-denied', 'invalid', 'conflict', 'saved', 'saved-then-lost',
] as const

for (const scenario of scenarios) {
  test(scenario, async ({ page, context }, info) => {
    const events: string[] = []
    let attempts = 0
    let submitted = 0
    let confirmed = 0
    const now = new Date().toISOString()
    const key = { id: 71, name: 'Studio', group_id: 4, group_name: 'Composite', limit: 100, used: 0 }
    const state: HarnessState = { keys: scenario === 'no-keys' ? [] : [key], employees: [], audit: [], requests: [], observed_at: now }
    const onPhone = scenario === 'open-phone'
    if (onPhone) await page.setViewportSize({ width: 390, height: 844 })
    await context.route('**/*', route => {
      const u = new URL(route.request().url())
      if (u.origin !== 'https://portal.invalid' || route.request().method() !== 'GET') return route.abort()
      if (route.request().resourceType() === 'document') return route.fulfill({ path: join(root, 'index.html') })
      if (!/^\/(?:assets\/)?[\w.-]+$/.test(u.pathname) || u.pathname.includes('..')) return route.abort()
      return route.fulfill({ path: join(root, u.pathname) })
    })
    await page.clock.install()
    await prepare(page, onPhone ? 'dark' : 'light', true, 'user', 'zh')
    await mockHarnessOwner(page, state)
    page.on('framenavigated', f => { if (f === page.mainFrame()) events.push('route=' + new URL(f.url()).pathname) })
    page.on('pageerror', e => events.push('js-error=' + e.name))
    await page.addInitScript(() => {
      document.addEventListener('submit', e => console.debug('submit=' + (e.target as HTMLFormElement).id), true)
    })
    page.on('console', m => { if (m.text() === 'submit=harness-employee-form') submitted++ })
    let release!: () => void
    const held = new Promise<void>(resolve => { release = resolve })
    let waiting = false
    const overlap = scenario.startsWith('poll-') || scenario.startsWith('profile-')
    await page.route(u => u.pathname === base + 'requests', async route => {
      if (!scenario.startsWith('poll-')) return route.fallback()
      waiting = true
      await held
      const status = scenario === 'poll-denied' ? 403 : 429
      events.push('inbox=' + status)
      await route.fulfill({ status, json: { code: status === 403 ? 'MANAGED_OWNER_DENIED' : 'RATE_LIMITED' } })
    })
    await page.route(u => u.pathname === base + 'state', route => {
      if (confirmed && scenario === 'saved-then-lost') {
        events.push('state=403')
        return route.fulfill({ status: 403, json: { code: 'MANAGED_OWNER_DENIED' } })
      }
      events.push('state=200 rows=' + state.employees.length)
      return route.fallback()
    })
    await page.route(u => u.pathname === base + 'employees', route => {
      attempts++
      const request = route.request()
      expect(request.method()).toBe('POST')
      expect(request.headers()['x-harness-owner']).toBe('42')
      expect(request.postDataJSON()).toMatchObject({ name: 'Member', key_id: key.id, status: 'active', version: 0 })
      const failure = { 'no-totp': [403, 'STEP_UP_TOTP_NOT_ENABLED'], 'key-denied': [403, 'MANAGED_OWNER_DENIED'],
        invalid: [400, 'MANAGED_INVALID_REQUEST'], conflict: [409, 'MANAGED_REVISION_CONFLICT'] } as const
      if (scenario in failure) {
        const [status, code] = failure[scenario as keyof typeof failure]
        events.push('create=' + code)
        return route.fulfill({ status, json: { code, message: code } })
      }
      confirmed++
      events.push('create=200')
      state.employees.push({ ...request.postDataJSON(), id: 'member', key_name: key.name, group_name: key.group_name,
        group_id: key.group_id, devices: [], version: 1, security_version: 1, usage_30d: 0, unattributed_30d: 0 })
      return route.fulfill({ json: { code: 0, data: { id: 'member' } } })
    })
    try {
      await page.goto('/harness', { waitUntil: 'domcontentloaded' })
      await expect(page.getByTestId('harness-pending')).toBeVisible()
      const add = page.getByRole('button', { name: '添加员工', exact: true })
      expect(await add.evaluate(el => (el as HTMLButtonElement).form === null)).toBe(true)
      if (scenario.startsWith('profile-')) {
        await page.route(u => u.pathname === '/api/v1/auth/me', async route => {
          waiting = true
          await held
          const status = scenario === 'profile-error' ? 503 : 200
          events.push('profile=' + status + ' no admission')
          await route.fulfill({ status, json: { code: 0, data: { id: 42, role: 'user' } } })
        })
        await page.clock.fastForward(61000)
      }
      if (overlap) await expect.poll(() => waiting).toBe(true)
      await add.click()
      const form = page.locator('#harness-employee-form')
      await expect(form).toBeVisible()
      expect(attempts).toBe(0)
      expect(submitted).toBe(0)
      events.push('opened at ' + new URL(page.url()).pathname)
      await page.screenshot({ path: info.outputPath('opened.png') })
      const save = page.locator('button[form="harness-employee-form"]')
      if (scenario === 'no-keys') {
        await expect(save).toBeDisabled()
        await expect(form.locator('a[href="/keys"]')).toBeVisible()
      } else if (!overlap && !scenario.startsWith('open')) {
        await form.locator('input[type="text"], input:not([type])').first().fill('Member')
        await form.locator('select').selectOption(String(key.id))
        await save.click()
        await expect.poll(() => attempts).toBe(1)
      }
      release()
      const denied = ['poll-denied', 'profile-error', 'profile-lost', 'no-totp', 'key-denied', 'saved-then-lost'].includes(scenario)
      if (denied) {
        await expect(page).toHaveURL('/dashboard')
        await expect(page.getByTestId('harness-page')).toHaveCount(0)
      } else if (scenario === 'saved') {
        await expect(page.locator('.harness-employee')).toContainText('Member')
      } else {
        if (scenario === 'poll-busy') await expect(page.locator('.harness-page [role="alert"]')).toBeVisible()
        if (scenario === 'invalid' || scenario === 'conflict') await expect(page.locator('.harness-page [role="alert"]')).toBeVisible()
        await expect(form).toBeVisible()
        await expect(page).toHaveURL('/harness')
      }
    } finally {
      release()
      console.log('REPLAY ' + JSON.stringify({ scenario, attempts, submitted, confirmed, events, end: new URL(page.url()).pathname }))
    }
  })
}
