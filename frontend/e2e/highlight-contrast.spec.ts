import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { prepare } from './fixtures'
import { glyphContrast, type GlyphIssue } from './glyphContrast'

// Owner, 5 December 2026: before anything ships, no toggle and no highlight may turn an arrow, an icon or a piece of
// information white on white or black on black. audit() checks every route at rest; this spec puts the pointer on
// every control of the busiest pages in turn, and opens their dropdowns, in both themes, and checks the control and any
// overlay it opened (tooltips, menus, option lists).
const ROUTES: Array<[string, 'user' | 'admin']> = [
  ['/dashboard', 'user'], ['/keys', 'user'], ['/usage', 'user'], ['/purchase', 'user'], ['/profile', 'user'],
  ['/admin/dashboard', 'admin'], ['/admin/ops', 'admin'], ['/admin/users', 'admin'], ['/admin/accounts', 'admin'],
  ['/admin/groups', 'admin'], ['/admin/settings', 'admin'],
]
const STILL = '*, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; }'
const CONTROLS = 'a[href], button, [role="button"], [role="tab"], [role="option"], [role="menuitem"], [role="switch"], [role="radio"], [role="checkbox"], summary, .sidebar-link, .select-trigger, [tabindex]:not([tabindex="-1"])'
const OVERLAYS = '.ag-help-tooltip, .ag-chart-tooltip, [role="tooltip"], .select-dropdown-portal, [role="menu"]'

async function openStill(page: Page, theme: 'light' | 'dark', route: string, role: 'user' | 'admin') {
  await prepare(page, theme, true, role)
  await page.goto(route, { waitUntil: 'networkidle' })
  await page.addStyleTag({ content: STILL })
}

async function hoverEveryControl(page: Page): Promise<Array<GlyphIssue & { control: number }>> {
  const count = await page.evaluate((selector) => {
    const controls = [...document.querySelectorAll(selector)].filter((el) => {
      const rect = el.getBoundingClientRect()
      const check = (el as Element & { checkVisibility?: (o: object) => boolean }).checkVisibility
      return rect.width > 2 && rect.height > 2 && (check ? check.call(el, { visibilityProperty: true, opacityProperty: true }) : true) && !el.closest('[aria-hidden="true"]')
    })
    controls.forEach((el, i) => el.setAttribute('data-glyph-control', String(i)))
    return controls.length
  }, CONTROLS)
  const issues: Array<GlyphIssue & { control: number }> = []
  for (let i = 0; i < count; i++) {
    // Notifications can expire after enumeration. Query the current nodes without locator auto-wait:
    // a removed close button should not consume the test's remaining timeout waiting to reappear.
    const point = await page.locator(`[data-glyph-control="${i}"]`).evaluateAll(([el]) => {
      if (!el?.isConnected) return null
      el.scrollIntoView({ block: 'center', inline: 'nearest' })
      const rect = el.getBoundingClientRect()
      if (rect.width <= 2 || rect.height <= 2) return null
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    })
    if (!point || point.x < 0 || point.y < 0) continue
    await page.mouse.move(point.x, point.y)
    for (const issue of await glyphContrast(page, { scope: `[data-glyph-control="${i}"], ${OVERLAYS}` })) issues.push({ ...issue, control: i })
  }
  await page.mouse.move(1, 1)
  return issues
}

async function openEveryDropdown(page: Page): Promise<GlyphIssue[]> {
  const issues: GlyphIssue[] = []
  const triggers = page.locator('.select-trigger:visible')
  const total = Math.min(await triggers.count(), 4)
  for (let t = 0; t < total; t++) {
    await triggers.nth(t).click({ timeout: 2000 }).catch(() => {})
    if (!(await page.locator('.select-dropdown-portal').count())) continue
    issues.push(...await glyphContrast(page, { scope: '.select-dropdown-portal, .select-trigger' }))
    const options = page.locator('.select-dropdown-portal [role="option"]')
    const n = Math.min(await options.count(), 8)
    for (let o = 0; o < n; o++) {
      await options.nth(o).hover({ timeout: 1000 }).catch(() => {})
      issues.push(...await glyphContrast(page, { scope: '.select-dropdown-portal' }))
    }
    await page.keyboard.press('Escape')
  }
  return issues
}

for (const theme of ['light', 'dark'] as const) {
  for (const [route, role] of ROUTES) {
    // Two cases, so the hover sweep and the dropdown sweep each get the full case time on a slow runner.
    test(`${theme} ${route}: hovered and selected controls keep their glyphs`, async ({ page }, info) => {
      test.skip(info.project.name !== 'desktop', 'hover is a pointer state; the phone project has none')
      await openStill(page, theme, route, role)
      expect(await hoverEveryControl(page), 'Glyphs that vanish when their control is hovered').toEqual([])
    })
    test(`${theme} ${route}: opened dropdowns keep their glyphs`, async ({ page }, info) => {
      test.skip(info.project.name !== 'desktop', 'hover is a pointer state; the phone project has none')
      await openStill(page, theme, route, role)
      expect(await openEveryDropdown(page), 'Glyphs that vanish in an open or hovered dropdown').toEqual([])
    })
  }
}

test('hover audit continues after an expiring notification is removed', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'hover is a pointer state; the phone project has none')
  test.setTimeout(15_000)
  await page.setContent(`
    <style>
      body { background: white; color: black; }
      button { display: block; width: 240px; height: 40px; margin: 8px; background: white; color: black; }
      [data-testid="probe-unreadable"] { color: white; }
    </style>
    <button data-testid="probe-first">First control</button>
    <button data-testid="probe-transient" class="ag-toast-close">Close notification</button>
    <button data-testid="probe-unreadable">Unreadable fixture</button>
    <button data-testid="probe-last">Last control</button>
  `)
  await page.evaluate(() => {
    const visited: string[] = []
    ;(window as Window & { probeVisited?: string[] }).probeVisited = visited
    for (const control of document.querySelectorAll('button')) {
      control.addEventListener('pointerenter', () => visited.push(control.getAttribute('data-testid')!))
    }
    document.querySelector('[data-testid="probe-first"]')!.addEventListener('pointerenter', () => {
      document.querySelector('[data-testid="probe-transient"]')!.remove()
    }, { once: true })
  })
  const issues = await hoverEveryControl(page)
  await expect(page.getByTestId('probe-transient')).toHaveCount(0)
  expect(await page.evaluate(() => (window as Window & { probeVisited?: string[] }).probeVisited))
    .toEqual(['probe-first', 'probe-unreadable', 'probe-last'])
  // A disappearing control must not hide a real contrast violation in a later control.
  expect(issues.some(issue => issue.what === 'Unreadable fixture' && issue.fg === '#ffffff' && issue.bg === '#ffffff')).toBe(true)
})
