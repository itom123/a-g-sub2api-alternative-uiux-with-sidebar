import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { prepare, user } from './fixtures'
import { bringIntoClearBand, expectItemsReachable, expectOverlayInView, pressOutside, type OverlayBox } from './overlayGeometry'

// Narrow-view audit, 6 December 2026 (owner: toggle menus were blocked and cut at the edges on phones). Toolbar menus
// opened past the left edge (Users' filters at x = -87), the filter list ran 898px down a 844px screen, a select ran
// 83px below a 480px screen, and the date picker opened at x = -15 on a tablet. All of them are now placed by
// useFloatingPanel. This walks them across both roles, both languages, both themes, six widths and short heights,
// with local sample data only (no login: prepare() seeds a fixture session).
// Each width still tests opening, both short-height resizes, item reachability and Escape/focus.
// Keep the sweep in two independent cases: CI reached its last width without a geometry failure,
// but cumulative browser/trace latency exhausted the 120s case budget.
const WIDTH_GROUPS = [[320, 360, 390], [414, 768, 1024]] as const
const heightsFor = (width: number) => [width >= 768 ? 1000 : 844, 640, 480]
const COMBOS = [['dark', 'en'], ['light', 'zh'], ['light', 'en'], ['dark', 'zh']] as const

const stamp = '2026-11-01T09:00:00Z'
const attributes = Array.from({ length: 18 }, (_, index) => ({
  id: index + 1,
  key: `sample_${index + 1}`,
  name: index % 4 === 0 ? `示例属性 ${index + 1} · Synthetic attribute with a long mixed-language label` : `Sample attribute ${index + 1}`,
  description: '',
  type: 'text',
  options: [],
  required: false,
  validation: {},
  placeholder: '',
  display_order: index,
  enabled: true,
  created_at: stamp,
  updated_at: stamp,
}))
const publicGroup = { id: 1, name: 'Standard API group', platform: 'openai', status: 'active', subscription_type: 'standard', rate_multiplier: 1, is_exclusive: false, description: '', created_at: stamp, updated_at: stamp }
const exclusiveGroup = { id: 3, name: '专属研究分组 · Exclusive research group with a long name', platform: 'anthropic', status: 'active', subscription_type: 'standard', rate_multiplier: 1, is_exclusive: true, description: '', created_at: stamp, updated_at: stamp }
const adminUsers = [
  { ...user, id: 42, role: 'admin', notes: '', group_rates: {}, allowed_groups: [3] },
  { ...user, id: 43, role: 'user', username: '一个很长的示例用户名 · Long synthetic user name', email: 'a.very.long.synthetic.address.for.narrow.view.checks@example.invalid', notes: '', group_rates: {}, allowed_groups: [3] },
]
const list = (items: unknown[]) => ({ items, total: items.length, page: 1, page_size: 20, pages: 1, total_pages: 1 })
// Every sample user has a value for every sample attribute (the users table shows them as columns).
const attributeValues = Object.fromEntries(adminUsers.map(row => [row.id, Object.fromEntries(attributes.map(attribute => [attribute.id, attribute.id % 4 === 1 ? '示例值 · sample value' : `value ${attribute.id}`]))]))

async function seed(page: Page) {
  const data = (value: unknown) => ({ json: { code: 0, data: value } })
  await page.route(url => url.pathname === '/api/v1/admin/user-attributes', route => route.fulfill(data(attributes)))
  await page.route(url => url.pathname === '/api/v1/admin/user-attributes/batch', route => route.fulfill(data({ attributes: attributeValues })))
  await page.route(url => url.pathname === '/api/v1/admin/users', route => route.fulfill(data(list(adminUsers))))
  await page.route(url => url.pathname === '/api/v1/admin/groups/all', route => route.fulfill(data([publicGroup, exclusiveGroup])))
}

// Placement runs on the next animation frame after a resize or scroll.
const settle = (page: Page) => page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))

// FLOATING_SHOTS=<folder> keeps evidence for a release brief: every measured box (geometry.jsonl), and screenshots at
// the audit's sizes.
const shots = process.env.FLOATING_SHOTS
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const tenth = (value: number) => Math.round(value * 10) / 10
async function record(page: Page, name: string, box: OverlayBox, extra: Record<string, unknown> = {}) {
  if (!shots) return
  mkdirSync(shots, { recursive: true })
  const row = { name, ...extra, box: { left: tenth(box.left), top: tenth(box.top), right: tenth(box.right), bottom: tenth(box.bottom), height: tenth(box.height) }, viewport: [box.viewportWidth, box.viewportHeight] }
  appendFileSync(join(shots, 'geometry.jsonl'), `${JSON.stringify(row)}\n`)
  const size = `${box.viewportWidth}x${box.viewportHeight}`
  if (['320x480', '360x480', '390x844', '768x1000', '768x900', '1024x640', '360x640'].includes(size)) {
    await page.screenshot({ path: join(shots, `${slug(name)}.png`), scale: 'css' })
  }
}

// The checks set their own viewport sizes, so they run once, in the desktop project.
const desktopOnly = (info: TestInfo) => test.skip(info.project.name !== 'desktop', 'sets its own viewport sizes')

interface Control { name: string; role: 'admin' | 'user'; path: string; trigger: string; panel: string; /** On a phone the trigger waits in this fold. */ fold?: string }
const CONTROLS: Control[] = [
  { name: 'Users filters', role: 'admin', path: '/admin/users', trigger: 'users-filter-toggle', panel: 'users-filter-menu', fold: 'phone-filters-toggle' },
  { name: 'Users columns', role: 'admin', path: '/admin/users', trigger: 'users-column-toggle', panel: 'users-column-menu' },
  { name: 'Groups columns', role: 'admin', path: '/admin/groups', trigger: 'groups-column-toggle', panel: 'groups-column-menu' },
  { name: 'Subscriptions columns', role: 'admin', path: '/admin/subscriptions', trigger: 'subscriptions-column-toggle', panel: 'subscriptions-column-menu' },
  { name: 'Usage columns (admin)', role: 'admin', path: '/admin/usage?user_id=42', trigger: 'usage-column-settings', panel: 'usage-column-menu' },
  { name: 'Accounts columns', role: 'admin', path: '/admin/accounts', trigger: 'accounts-column-toggle', panel: 'accounts-column-menu' },
  { name: 'Accounts auto refresh', role: 'admin', path: '/admin/accounts', trigger: 'account-auto-refresh-toggle', panel: 'account-auto-refresh-menu' },
  { name: 'Keys columns', role: 'user', path: '/keys', trigger: 'keys-column-toggle', panel: 'keys-column-menu' },
  { name: 'Usage columns', role: 'user', path: '/usage', trigger: 'usage-column-settings', panel: 'usage-column-menu' },
]

test.describe('floating menus stay on screen', () => {

  for (const control of CONTROLS) {
    for (const [theme, locale] of COMBOS) {
      for (const widths of WIDTH_GROUPS) {
        test(`${control.name} · ${theme} · ${locale} · ${widths.join('/')}`, async ({ page }, info) => {
          desktopOnly(info)
          test.setTimeout(120_000)
          await page.setViewportSize({ width: 390, height: 844 })
          await prepare(page, theme, true, control.role, locale)
          await seed(page)
          await page.goto(control.path)
          const trigger = page.getByTestId(control.trigger).first()
          const panel = page.getByTestId(control.panel)
          if (control.fold) await page.getByTestId(control.fold).click()
          await expect(trigger).toBeVisible()

          const paper = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
          for (const width of widths) {
            const [tall, ...short] = heightsFor(width)
            await page.setViewportSize({ width, height: tall! })
            const fold = control.fold ? page.getByTestId(control.fold) : null
            if (fold && width < 640 && await fold.getAttribute('aria-expanded') === 'false') await fold.click()
            await trigger.scrollIntoViewIfNeeded()
            await trigger.click()
            await expect(panel).toBeVisible()
            await settle(page)
            const label = `${control.name} ${width}x${tall}`
            // A transparent panel can fit perfectly while the page shows through the choices.
            await expect(panel, label).toHaveCSS('background-color', paper)
            const box = await expectOverlayInView(panel, label)
            await expectItemsReachable(panel, label)
            await record(page, `${label} ${theme} ${locale}`, box, { items: await panel.locator('button').count() })
            // Still open while the screen gets shorter (a phone's keyboard, a rotated tablet): placed and capped again.
            for (const height of short) {
              await page.setViewportSize({ width, height })
              await trigger.scrollIntoViewIfNeeded()
              await settle(page)
              await expect(panel).toBeVisible()
              const resized = await expectOverlayInView(panel, `${control.name} ${width}x${height} (resized while open)`)
              await expectItemsReachable(panel, `${control.name} ${width}x${height} (resized while open)`)
              await record(page, `${control.name} ${width}x${height} resized ${theme} ${locale}`, resized)
            }
            await page.keyboard.press('Escape')
            await expect(panel).toBeHidden()
            await expect(trigger).toBeFocused()
          }
        })
      }
    }
  }

  test('a column choice stays put; an outside press closes the menu; the choice survives a reload', async ({ page }, info) => {
    desktopOnly(info)
    await page.setViewportSize({ width: 390, height: 844 })
    await prepare(page, 'dark', true, 'admin', 'en')
    await seed(page)
    await page.goto('/admin/users')
    // Let the page finish loading its columns first (attribute columns arrive after the list).
    await expect(page.getByText(adminUsers[1]!.email).first()).toBeVisible()
    await page.waitForLoadState('networkidle')
    const trigger = page.getByTestId('users-column-toggle')
    const panel = page.getByTestId('users-column-menu')
    await trigger.click()
    const item = panel.locator('[role="menuitemcheckbox"]:not([disabled])').first()
    const before = await item.getAttribute('aria-checked')
    const after = before === 'true' ? 'false' : 'true'
    await item.click()
    await expect(item).toHaveAttribute('aria-checked', after)
    await expect(panel).toBeVisible()
    await pressOutside(page)
    await expect(panel).toBeHidden()
    await page.reload()
    await page.getByTestId('users-column-toggle').click()
    await expect(page.getByTestId('users-column-menu').locator('[role="menuitemcheckbox"]:not([disabled])').first()).toHaveAttribute('aria-checked', after)
  })

  for (const theme of ['dark', 'light'] as const) {
    test(`selects fit short screens, also inside a dialog · ${theme}`, async ({ page }, info) => {
      desktopOnly(info)
      await page.setViewportSize({ width: 360, height: 480 })
      await prepare(page, theme, true, 'admin', 'en')
      await seed(page)
      await page.goto('/admin/groups')
      await page.getByTestId('phone-filters-toggle').click()
      const listbox = page.locator('.select-dropdown-portal')
      const select = page.locator('.select-trigger').first()
      await select.scrollIntoViewIfNeeded()
      await select.click()
      await expect(listbox).toBeVisible()
      await settle(page)
      await record(page, `groups filter select 360x480 ${theme}`, await expectOverlayInView(listbox, 'groups filter select 360x480'))
      await expectItemsReachable(listbox, 'groups filter select 360x480', '[role="option"]')
      await page.setViewportSize({ width: 360, height: 640 })
      await settle(page)
      await expectOverlayInView(listbox, 'groups filter select 360x640 (resized while open)')
      await page.keyboard.press('Escape')
      await expect(listbox).toBeHidden()

      await page.getByRole('button', { name: 'Create Group' }).first().click()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toBeVisible()
      const dialogSelect = dialog.locator('.select-trigger').first()
      await dialogSelect.scrollIntoViewIfNeeded()
      await dialogSelect.click()
      await expect(listbox).toBeVisible()
      await settle(page)
      await record(page, `create-group select 360x640 ${theme}`, await expectOverlayInView(listbox, 'create-group select 360x640'))
      await expectItemsReachable(listbox, 'create-group select 360x640', '[role="option"]')
    })
  }

  for (const [theme, locale] of COMBOS) {
    test(`the date picker stays on screen · ${theme} · ${locale}`, async ({ page }, info) => {
      desktopOnly(info)
      test.setTimeout(90_000)
      await page.setViewportSize({ width: 768, height: 900 })
      await prepare(page, theme, true, 'admin', locale)
      await seed(page)
      await page.goto('/admin/usage')
      const trigger = page.locator('.date-picker-trigger').first()
      const panel = page.getByTestId('date-range-panel')
      for (const [width, height] of [[768, 900], [1024, 768], [1024, 640], [800, 480], [414, 844], [390, 640], [320, 480]] as const) {
        await page.setViewportSize({ width, height })
        await trigger.scrollIntoViewIfNeeded()
        await trigger.click()
        await expect(panel).toBeVisible()
        await settle(page)
        // From the tablet up it opens under its trigger; on phones it is the bottom sheet, 16px from the edges.
        await record(page, `date picker ${width}x${height} ${theme} ${locale}`, await expectOverlayInView(panel, `date picker ${width}x${height}`, width <= 640 ? 16 : 12))
        await expectItemsReachable(panel, `date picker ${width}x${height}`, 'button')
        await page.keyboard.press('Escape')
        await expect(panel).toBeHidden()
        await expect(trigger).toBeFocused()
      }
    })
  }

  // Owner, 25 December 2026: "clicking some toggles drift pixel". The date panel was 320px under a wider trigger and slid
  // 8px while it opened; every list was rounded to a whole pixel under a trigger that stood on half a one.
  test('a list keeps the walls of its trigger from the first frame', async ({ page }, info) => {
    desktopOnly(info)
    await page.setViewportSize({ width: 1603, height: 900 })
    await prepare(page, 'light', true, 'admin', 'zh')
    await page.goto('/admin/dashboard')
    const triggers = page.getByTestId('dashboard-chart-controls').locator('.date-picker-trigger, .select-trigger')
    await expect(triggers).toHaveCount(2)
    for (const index of [0, 1]) {
      const frames = await triggers.nth(index).evaluate((trigger: HTMLElement) => new Promise<number[][]>((resolve) => {
        const seen: number[][] = []
        const look = () => {
          const panel = document.querySelector('.date-picker-dropdown, .select-dropdown-portal')
          if (panel) {
            const box = panel.getBoundingClientRect(), field = trigger.getBoundingClientRect()
            seen.push([box.left - field.left, box.right - field.right, box.top - field.bottom])
          }
          if (seen.length < 15) requestAnimationFrame(look)
          else resolve(seen)
        }
        trigger.click()
        requestAnimationFrame(look)
      }))
      // The panel lies on the trigger's own lower line (-1); left and right are the trigger's.
      for (const [left, right, top] of frames) {
        expect(Math.abs(left!)).toBeLessThan(0.1)
        expect(Math.abs(right!)).toBeLessThan(0.1)
        expect(Math.abs(top! + 1)).toBeLessThan(0.1)
      }
      await page.keyboard.press('Escape')
      await expect(page.locator('.date-picker-dropdown, .select-dropdown-portal')).toHaveCount(0)
    }
  })

  test('menus inside the users table escape its scroll box', async ({ page }, info) => {
    desktopOnly(info)
    test.setTimeout(90_000)
    await page.setViewportSize({ width: 1024, height: 640 })
    await prepare(page, 'light', true, 'admin', 'zh')
    await seed(page)
    await page.evaluate(() => {
      localStorage.setItem('user-hidden-columns', '[]')
      localStorage.setItem('user-column-settings-version', '3')
    })
    await page.goto('/admin/users')
    await page.waitForLoadState('networkidle')

    // Every column is shown and the sample address is 70 characters long: the header has to be reachable by scrolling
    // the table sideways into the band between the frozen email and actions columns (coordinator, 6 December).
    const sort = page.locator('[data-test="usage-sort-trigger-usage"]')
    await bringIntoClearBand(sort, 'usage sort header 1024x640')
    await sort.click()
    const sortMenu = page.locator('.ag-floating-menu').filter({ has: page.locator('[data-test="usage-sort-usage-today"]') })
    await expect(sortMenu).toBeVisible()
    await settle(page)
    await record(page, 'usage sort menu 1024x640', await expectOverlayInView(sortMenu, 'usage sort menu 1024x640'))
    await expectItemsReachable(sortMenu, 'usage sort menu 1024x640')
    await page.keyboard.press('Escape')
    await expect(sortMenu).toBeHidden()

    for (const [width, height] of [[1024, 640], [360, 640]] as const) {
      await page.setViewportSize({ width, height })
      const exclusive = page.getByTestId('user-exclusive-groups').last()
      await exclusive.evaluate(element => element.scrollIntoView({ block: 'center', inline: 'nearest' }))
      if (width >= 1024) await bringIntoClearBand(exclusive, `exclusive groups label ${width}x${height}`)
      await exclusive.click()
      const groupMenu = page.locator('.ag-floating-menu').filter({ hasText: exclusiveGroup.name })
      await expect(groupMenu).toBeVisible()
      await settle(page)
      await record(page, `group replace menu ${width}x${height}`, await expectOverlayInView(groupMenu, `group replace menu ${width}x${height}`))
      await pressOutside(page)
      await expect(groupMenu).toBeHidden()
      await exclusive.focus()
      await exclusive.press('Enter')
      await expect(groupMenu.getByRole('button', { name: exclusiveGroup.name })).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(groupMenu).toBeHidden()
      await expect(exclusive).toBeFocused()
      const shared = page.getByTestId('user-public-groups').last()
      await shared.focus()
      const preview = page.getByRole('tooltip').filter({ hasText: publicGroup.name })
      await expect(preview).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(preview).toBeHidden()
    }
  })
})
