import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { join } from 'node:path'
import type { HarnessDevice, HarnessState } from '../src/api/harness'
import { audit } from './audit'
import { hasStoredHarnessOwner, mockHarnessOwner, prepare, user } from './fixtures'
import { gotoPortal, reloadPortal } from './page-readiness'

const owner = '/api/v1/harness/managed/v1/owner/'
const key = { id: 51, name: 'Studio', group_id: 8, group_name: 'Composite', limit: 50, used: 9 }
const employee = { name: 'Example member', team: 'Studio', key_id: key.id, status: 'active', images: false, version: 0 } as const

function emptyState(): HarnessState {
  return {
    employees: [], keys: [key], requests: [], audit: [], observed_at: new Date().toISOString(),
    assignment_group: { id: key.group_id, name: key.group_name, images: false },
  }
}

// Replay the same tests against the production bundle, without a server.
// Page-level synthetic API routes take precedence over this asset-only route.
test.beforeEach(async ({ context, baseURL }) => {
  if (baseURL !== 'https://portal.invalid') return
  const root = join(process.cwd(), '../backend/internal/web/dist')
  await context.route('**/*', route => {
    const u = new URL(route.request().url())
    if (u.origin !== baseURL || route.request().method() !== 'GET') return route.abort()
    if (route.request().resourceType() === 'document') return route.fulfill({ path: join(root, 'index.html') })
    if (!/^\/(?:assets\/)?[\w.-]+$/.test(u.pathname) || u.pathname.includes('..')) return route.abort()
    return route.fulfill({ path: join(root, u.pathname) })
  })
})

async function capture(page: Page, info: TestInfo, name: string) {
  await expect(page.locator('.modal-enter-active, .modal-leave-active')).toHaveCount(0)
  await expect.poll(() => page.locator('.modal-overlay, .modal-content').evaluateAll(nodes =>
    nodes.every(node => getComputedStyle(node).opacity === '1'))).toBe(true)
  await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled', scale: 'css' })
}

async function fillEmployee(page: Page) {
  await page.getByTestId('harness-employee-name').fill(employee.name)
  await page.getByTestId('harness-employee-team').fill(employee.team)
  await page.getByTestId('harness-employee-key').selectOption(String(key.id))
}

function hold() {
  let release!: () => void
  const wait = new Promise<void>(resolve => { release = resolve })
  return { wait, release }
}

const languages = [
  { locale: 'en', title: 'AG_> Harness', first: 'Add first employee', computers: 'Computers' },
  { locale: 'zh', title: 'AG_>智能体工作台', first: '添加首位员工', computers: '电脑' },
] as const

/** As long as a real one: its prefix and 43 signs. */
const pairing = 'hgi1.' + 'example'.repeat(6) + 'x'

for (const theme of ['light', 'dark'] as const) {
  for (const { locale, title, first, computers } of languages) {
    test(`Harness ${locale} ${theme} · first employee, two paired computers and account change`, async ({ page, context }, info) => {
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      const state = emptyState()
      const now = state.observed_at
      let writes = 0
      let invites = 0
      const save = hold()
      await prepare(page, theme, true, 'user', locale)
      await mockHarnessOwner(page, state)
      await page.route(url => url.pathname === owner + 'employees', async route => {
        writes++
        const request = route.request()
        expect(request.method()).toBe('POST')
        expect(request.headers()['x-harness-owner']).toBe(String(user.id))
        expect(request.postDataJSON()).toEqual(employee)
        await save.wait
        state.employees.push({
          ...employee, id: 'member-a', key_name: key.name, group_id: key.group_id, group_name: key.group_name,
          pin_set: false, version: 1, security_version: 1, devices: [], usage_30d: 9, unattributed_30d: 9,
          quota: { employee_id: 'member-a', scope: 'employee_key', shared_across_devices: true, unlimited: false,
            used: key.used, limit: key.limit, remaining: 41, windows: [], currency: 'USD', observed_at: now },
        })
        await route.fulfill({ json: { code: 0, data: { id: 'member-a' } } })
      })
      await page.route(url => url.pathname === owner + 'invitations', route => {
        invites++
        expect(route.request().method()).toBe('POST')
        expect(route.request().headers()['x-harness-owner']).toBe(String(user.id))
        expect(route.request().postDataJSON()).toEqual({ employee_id: 'member-a' })
        return route.fulfill({ json: { code: 0, data: { request_id: 'example-invite', invitation: pairing,
          expires_at: new Date(Date.now() + 300000).toISOString() } } })
      })
      await gotoPortal(page, '/harness')
      const workspace = page.getByTestId('harness-page')
      await expect(workspace).toHaveAttribute('data-mode', 'personal')
      await expect(page).toHaveTitle(title)
      await expect(page.locator('#app-sidebar a[href="/harness"] .sidebar-label')).toHaveText(title)
      await expect(page.getByTestId('header-breadcrumb').locator('.ag-breadcrumb-page:visible')).toHaveText(title)
      await expect(workspace.locator('h1')).toHaveCount(0)
      const add = workspace.getByRole('button', { name: first, exact: true })
      expect(await add.evaluate(el => (el as HTMLButtonElement).form === null)).toBe(true)
      await add.click()
      await expect(page.locator('#harness-employee-form')).toBeVisible()
      expect(writes).toBe(0)
      await fillEmployee(page)
      await capture(page, info, 'open')
      const submit = page.getByTestId('harness-employee-save')
      try {
        await submit.click()
        await expect.poll(() => writes).toBe(1)
        await expect(submit).toBeDisabled()
        await page.keyboard.press('Enter')
      } finally {
        save.release()
      }
      await expect(page.getByTestId('harness-employee-created')).toContainText(employee.name)
      await expect(workspace).toHaveAttribute('data-mode', 'setup')
      await expect(page.getByTestId('harness-next-limits')).toBeEnabled()
      await expect(page).toHaveURL('/harness')
      expect(invites).toBe(0)
      await capture(page, info, 'created')
      await page.getByTestId('harness-next-pair').click()
      const code = page.getByRole('dialog').locator('textarea[readonly]')
      await expect(code).toHaveValue(pairing)
      // The whole code can be read, on a phone too.
      expect(await code.evaluate(el => [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight])).toEqual([0, 0])
      await capture(page, info, 'pair')
      expect(invites).toBe(1)
      expect(writes).toBe(1)
      await reloadPortal(page)
      await expect(workspace).toHaveAttribute('data-mode', 'setup')
      await expect(workspace.locator('tbody')).toContainText(employee.name)
      await expect(workspace.locator('tbody')).toContainText(key.name)

      // The next owner snapshot contains one person with two redeemed registrations.
      const device: HarnessDevice = {
        id: 'workstation-1', employee_id: 'member-a', alias: 'Studio desktop', hostname: 'studio-1', os: 'windows',
        app_version: '1.0', status: 'active', version: 1, registered_at: now, last_seen: now,
        usage_30d: 4, requests_30d: 8, reauthorize_required: false,
      }
      Object.assign(state.employees[0], {
        pin_set: true, version: 2,
        devices: [device, { ...device, id: 'workstation-2', alias: 'Studio laptop', hostname: 'studio-2', os: 'macos' }],
        unattributed_30d: 1,
      })
      await reloadPortal(page)
      await expect(workspace).toHaveAttribute('data-mode', 'team')
      // The totals stand where they are counted: people and computers on their tabs, a mark on the approvals only while one
      // waits, the computers' sums under their list.
      await expect(workspace.locator('.ag-view-tab-count')).toHaveText(['1', '2'])
      await expect(page.getByTestId('harness-pending').locator('.ag-view-tab-alert')).toHaveCount(0)
      await expect(workspace.getByRole('alert')).toHaveCount(0)
      await workspace.locator('table button[aria-expanded="false"]').click()
      await expect(workspace.locator('.details .computer')).toHaveCount(2)
      await audit(page, info, 'team')
      await workspace.getByRole('tab', { name: new RegExp('^' + computers) }).click()
      await expect(workspace.locator('.computer')).toHaveCount(2)
      await expect(workspace.locator('.readings strong')).toHaveText(['2', '16'])
      expect(writes).toBe(1)
      expect(await hasStoredHarnessOwner(page)).toBe(false)

      // Use a same-origin document without launching a second app or contacting a service.
      const peer = await context.newPage()
      await peer.route('**/account-switch', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
      await peer.goto('/account-switch')
      await peer.evaluate(profile => {
        localStorage.setItem('auth_user', JSON.stringify(profile))
        localStorage.setItem('auth_token', 'replacement-fixture')
      }, { ...user, id: user.id + 1, applications_enabled: false })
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

async function startOwner(page: Page, state = emptyState()) {
  await page.clock.install()
  await prepare(page, 'dark', true, 'user', 'zh')
  await mockHarnessOwner(page, state)
  await gotoPortal(page, '/harness')
  await expect(page.getByTestId('harness-page')).toHaveAttribute('data-mode', 'personal')
}

test('A missing assignment can be resolved in the first employee form without losing the draft', async ({ page }, info) => {
  const state = emptyState()
  state.keys = []
  let writes = 0
  page.on('request', request => { if (request.method() === 'POST' && request.url().includes(owner)) writes++ })
  await startOwner(page, state)
  const add = page.getByTestId('harness-add-employee')
  await add.click()
  await expect(page.getByTestId('harness-employee-form')).toContainText(key.group_name)
  await expect(page.getByTestId('harness-manage-keys')).toHaveAttribute('href', '/keys')
  await expect(page.getByTestId('harness-manage-keys')).toHaveAttribute('target', '_blank')
  const name = page.getByTestId('harness-employee-name')
  await name.fill(employee.name)
  await name.press('Enter')
  await expect(page.getByTestId('harness-employee-save')).toBeDisabled()
  await capture(page, info, 'missing')
  await page.getByTestId('harness-employee-cancel').click()
  await expect(name).toHaveCount(0)
  await add.click()
  await expect(name).toHaveValue(employee.name)
  state.keys = [key]
  await page.getByTestId('harness-refresh-keys').click()
  await expect(page.getByTestId('harness-employee-key')).toBeEnabled()
  await expect(page.getByTestId('harness-employee-save')).toBeDisabled()
  await page.getByTestId('harness-employee-key').selectOption(String(key.id))
  await expect(page.getByTestId('harness-employee-save')).toBeEnabled()
  await expect(name).toHaveValue(employee.name)
  await expect(page).toHaveURL('/harness')
  expect(writes).toBe(0)
})

for (const result of ['transient', 'revoked', 'inbox-denied'] as const) {
  test('Background check while opening a draft · ' + result, async ({ page }) => {
    let writes = 0
    page.on('request', request => { if (request.method() === 'POST' && request.url().includes(owner)) writes++ })
    await startOwner(page)
    const pending = hold()
    let waiting = false
    const inbox = result === 'inbox-denied'
    const disabledUser = { ...user, applications_enabled: false }
    if (result === 'revoked') {
      await page.route(url => url.pathname === '/api/v1/user/profile', route =>
        route.fulfill({ json: { code: 0, data: disabledUser } }))
    }
    await page.route(url => url.pathname === (inbox ? owner + 'requests' : '/api/v1/auth/me'), async route => {
      waiting = true
      await pending.wait
      if (inbox) return route.fulfill({ status: 403, json: { code: 'MANAGED_OWNER_DENIED' } })
      if (result === 'transient') return route.fulfill({ status: 503, json: { code: 'SERVICE_UNAVAILABLE' } })
      return route.fulfill({ json: { code: 0, data: disabledUser } })
    }, { times: 1 })
    try {
      await page.clock.fastForward(inbox ? 6000 : 61000)
      await expect.poll(() => waiting).toBe(true)
      await page.getByTestId('harness-add-employee').click()
      await fillEmployee(page)
    } finally {
      pending.release()
    }
    await expect(page.getByTestId('harness-page')).toHaveCount(0)
    await expect(page.getByTestId('harness-employee-form')).toHaveCount(0)
    await expect(page.getByTestId('harness-inbox')).toHaveCount(0)
    if (result === 'transient') {
      await expect(page).toHaveURL('/harness')
      await expect(page.locator('a[href="/harness"], [data-testid="harness-application"]')).toHaveCount(0)
      await page.getByTestId('harness-recheck').getByRole('button').click()
      await page.getByTestId('harness-add-employee').click()
      await expect(page.getByTestId('harness-employee-name')).toHaveValue('')
    } else if (inbox) {
      await expect(page.getByTestId('harness-application').getByRole('textbox')).toHaveValue('')
      await expect(page.getByTestId('harness-recheck')).toHaveCount(0)
    } else {
      await expect(page).toHaveURL('/dashboard')
      await expect(page.locator('#nav-section-apps, a[href="/harness"], [data-testid="harness-application"]')).toHaveCount(0)
      await expect(page.getByTestId('harness-recheck')).toHaveCount(0)
    }
    expect(await hasStoredHarnessOwner(page)).toBe(false)
    expect(writes).toBe(0)
  })
}

for (const [status, code, message] of [
  [403, 'STEP_UP_TOTP_NOT_ENABLED', '双重验证'],
  [409, 'MANAGED_ASSIGNMENT_UNAVAILABLE', '分配未保存'],
  [0, 'lost response', '暂时无法确认保存结果'],
] as const) {
  test('An employee write overlaps a profile refresh · ' + code, async ({ page }, info) => {
    const state = emptyState()
    await startOwner(page, state)
    const pending = hold()
    let waiting = false
    let writes = 0
    await page.route(url => url.pathname === '/api/v1/auth/me', async route => {
      waiting = true
      await pending.wait
      return route.fallback()
    }, { times: 1 })
    await page.route(url => url.pathname === owner + 'employees', route => {
      writes++
      expect(route.request().postDataJSON()).toEqual(employee)
      if (!status) return route.abort('failed')
      if (status === 409) state.keys = []
      return route.fulfill({ status, json: { code, message: 'private fixture detail' } })
    })
    const save = page.getByTestId('harness-employee-save')
    try {
      await page.getByTestId('harness-add-employee').click()
      await fillEmployee(page)
      await page.clock.fastForward(61000)
      await expect.poll(() => waiting).toBe(true)
      await save.click()
      await expect(page.getByTestId('harness-employee-error')).toContainText(message)
    } finally {
      pending.release()
    }
    await expect(page.getByTestId('harness-employee-name')).toHaveValue(employee.name)
    await expect(page.getByTestId('harness-employee-team')).toHaveValue(employee.team)
    await expect(page.getByTestId('harness-employee-form')).not.toContainText('private fixture detail')
    await capture(page, info, 'rejected')
    if (status === 409) await expect(page.getByTestId('harness-employee-key')).toBeDisabled()
    if (!status) {
      await expect(save).toBeDisabled()
      await page.getByTestId('harness-employee-name').press('Enter')
      await page.getByTestId('harness-employee-cancel').click()
      await expect(page.getByTestId('harness-employee-form')).toHaveCount(0)
      await page.getByTestId('harness-add-employee').click()
      await expect(save).toBeDisabled()
      await page.getByTestId('harness-refresh-keys').click()
      await expect(page.getByTestId('harness-employee-error')).toContainText('先核对员工名册')
    }
    await expect(page).toHaveURL('/harness')
    expect(writes).toBe(1)
  })
}

test('Cancelling a verification challenge keeps the assignment and does not submit again', async ({ page }) => {
  await startOwner(page)
  let writes = 0
  await page.route(url => url.pathname === owner + 'employees', route => {
    writes++
    return route.fulfill({ status: 403, json: { code: 'STEP_UP_REQUIRED' } })
  })
  await page.getByTestId('harness-add-employee').click()
  await fillEmployee(page)
  await page.getByTestId('harness-employee-save').click()
  const challenge = page.locator('div.fixed.inset-0').filter({ has: page.locator('input[autocomplete="one-time-code"]') })
  await challenge.getByRole('button').click()
  await expect(challenge).toHaveCount(0)
  await expect(page.getByTestId('harness-employee-name')).toHaveValue(employee.name)
  await expect(page.getByTestId('harness-employee-key')).toHaveValue(String(key.id))
  await expect(page.getByTestId('harness-employee-save')).toBeEnabled()
  await expect(page).toHaveURL('/harness')
  expect(writes).toBe(1)
})

for (const outcome of ['denied', 'access-unavailable', 'committed-then-denied'] as const) {
  test('Owner denial clears the employee form · ' + outcome, async ({ page }) => {
    await startOwner(page)
    let writes = 0
    let confirmed = false
    const denied = { status: 403, json: { code: 'MANAGED_OWNER_DENIED' } }
    await page.route(url => url.pathname === owner + 'employees', route => {
      writes++
      if (outcome === 'denied') return route.fulfill(denied)
      if (outcome === 'access-unavailable') return route.fulfill({ status: 503, json: { code: 'MANAGED_ACCESS_UNAVAILABLE' } })
      confirmed = true
      return route.fulfill({ json: { code: 0, data: { id: 'member-a' } } })
    })
    await page.route(url => url.pathname === owner + 'state', route => confirmed ? route.fulfill(denied) : route.fallback())
    await page.getByTestId('harness-add-employee').click()
    await fillEmployee(page)
    await page.getByTestId('harness-employee-save').click()
    await expect(page.getByTestId('harness-application').getByRole('textbox')).toHaveValue('')
    await expect(page.getByTestId('harness-inbox')).toHaveCount(0)
    await expect(page.getByTestId('harness-employee-form')).toHaveCount(0)
    await expect(page.getByTestId('harness-page')).toHaveCount(0)
    await expect(page.getByTestId('harness-recheck')).toHaveCount(0)
    expect(await hasStoredHarnessOwner(page)).toBe(false)
    expect(writes).toBe(1)
    expect(confirmed).toBe(outcome === 'committed-then-denied')
  })
}

for (const { locale } of languages) {
  test(`Device keys · ${locale} · first employee without a general key and targeted replacement`, async ({ page }, info) => {
    const state = emptyState()
    state.keys = []
    let writes = 0
    let rotations = 0
    await prepare(page, locale === 'en' ? 'light' : 'dark', true, 'user', locale)
    await mockHarnessOwner(page, state)
    await page.route(url => url.pathname === '/api/v1/harness/managed/v1/capabilities', route =>
      route.fulfill({ json: { enabled: true, protocol: 1, client_protocol_min: 1, pin_digits: 8, approval_poll_seconds: 5,
        features: { owner_inbox: true, employee_key_quota: true, images: false, device_keys_v2: true } } }))
    await page.route(url => url.pathname === owner + 'employees', route => {
      writes++
      expect(route.request().headers()['x-harness-owner']).toBe(String(user.id))
      expect(route.request().postDataJSON()).toEqual({
        name: employee.name, team: '', status: 'active', images: false, version: 0, key_mode: 'dedicated',
        group_id: key.group_id, limits: { quota: 0, rate_limit_5h: 0, rate_limit_1d: 0, rate_limit_7d: 15 },
      })
      state.employees.push({
        ...employee, team: '', id: 'member-a', key_name: 'Employee allowance', group_id: key.group_id,
        group_name: key.group_name, device_keys_only: true, key_locked: true, pin_set: false,
        version: 1, security_version: 1, devices: [], usage_30d: 0, unattributed_30d: 0,
        quota: { employee_id: 'member-a', scope: 'employee_key', shared_across_devices: true, unlimited: false,
          used: 0, limit: null, remaining: null, windows: [{ name: '7d', limit: 15, used: 0, remaining: 15 }],
          currency: 'USD', observed_at: state.observed_at },
      })
      return route.fulfill({ json: { code: 0, data: { id: 'member-a' } } })
    })
    await page.route(url => url.pathname === owner + 'invitations', route => {
      rotations++
      expect(route.request().postDataJSON()).toEqual({ employee_id: 'member-a', replace_device_id: 'workstation-1', replace_version: 3 })
      return route.fulfill({ json: { code: 0, data: { request_id: 'replacement', invitation: 'example-pairing',
        expires_at: new Date(Date.now() + 300000).toISOString() } } })
    })
    await gotoPortal(page, '/harness')
    await page.getByTestId('harness-add-employee').click()
    await page.getByTestId('harness-employee-name').fill(employee.name)
    await expect(page.getByTestId('harness-employee-key')).toHaveCount(0)
    const save = page.getByTestId('harness-employee-save')
    await expect(save).toBeDisabled()
    await page.getByTestId('harness-confirm-group').check()
    await page.getByTestId('harness-employee-form').locator('.employee-limits > summary').click()
    await page.getByTestId('harness-initial-rate_limit_7d').fill('15')
    await capture(page, info, 'dedicated-employee')
    await save.click()
    await expect(page.getByTestId('harness-employee-created')).toContainText(employee.name)
    await expect(page.getByTestId('harness-next-pair')).toBeEnabled()
    expect(writes).toBe(1)
    expect(rotations).toBe(0)
    state.employees[0].devices.push({
      id: 'workstation-1', employee_id: 'member-a', alias: 'Desk', hostname: 'example-1', os: 'windows',
      app_version: '2', status: 'active', version: 3, registered_at: state.observed_at, last_seen: state.observed_at,
      usage_30d: 0, requests_30d: 0, reauthorize_required: false, key_mode: 'dedicated', issued_at: state.observed_at,
    })
    await reloadPortal(page)
    await page.locator('#harness-tab-computers').click()
    await page.getByTestId('harness-rotate').click()
    await expect(page.getByRole('dialog')).toContainText('tation-1')
    await capture(page, info, 'dedicated-rotation')
    await expect(page).toHaveURL('/harness')
    expect(rotations).toBe(1)
    expect(writes).toBe(1)
    expect(await hasStoredHarnessOwner(page)).toBe(false)
  })
}
