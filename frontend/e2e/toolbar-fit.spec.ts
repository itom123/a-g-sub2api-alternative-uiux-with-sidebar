import { expect, test, type Page } from '@playwright/test'
import { prepare } from './fixtures'
import { waitForToolbarLayout } from './page-readiness'
import en from '../src/i18n/locales/en/admin/overview'
import zh from '../src/i18n/locales/zh/admin/overview'

// The controls of a list are bands of its frame (components/layout/RecordToolbar.vue; DESIGN.md, Composition). Owner,
// 6 December: the old two-row toolbar left "左上角空，右下角空". So every band runs from wall to wall at every width, the
// rooms of one band have one width, and a laptop needs two bands at most: search, main action and tools; then filters.
const PAGES = ['/admin/accounts', '/admin/proxies', '/admin/users', '/admin/redeem', '/admin/promo-codes', '/admin/announcements', '/admin/groups', '/admin/subscriptions']

async function rows(page: Page) {
  return page.locator('[data-ag-toolbar]').first().evaluate((section) => {
    const edge = section.getBoundingClientRect()
    const boxes = [...section.querySelectorAll<HTMLElement>('button, a.btn, .select-trigger, input:not([type="checkbox"])')]
      .filter((el) => el.offsetParent !== null && !el.parentElement?.closest('button, .select-trigger') && !el.closest('[role="menu"], [role="listbox"]'))
      .map((el) => el.getBoundingClientRect())
      .filter((box) => box.width > 0)
    const lines = new Map<number, { left: number; right: number }>()
    for (const box of boxes) {
      const key = Math.round(box.top)
      const line = lines.get(key) ?? { left: Infinity, right: -Infinity }
      lines.set(key, { left: Math.min(line.left, box.left), right: Math.max(line.right, box.right) })
    }
    return { overflow: section.scrollWidth > section.clientWidth + 1, lines: [...lines.values()].map((line) => ({ left: line.left - edge.left, right: edge.right - line.right })) }
  })
}

// The rooms of a tool room share it evenly.
async function grids(page: Page) {
  return page.locator('[data-ag-toolbar] .ag-tool-room:visible').evaluateAll((groups) => groups.map((group) => {
    const edge = group.getBoundingClientRect()
    const boxes = [...group.children].filter((child) => child.getClientRects().length && getComputedStyle(child).position !== 'absolute').map((child) => child.getBoundingClientRect())
    const lines = new Map<number, DOMRect[]>()
    for (const box of boxes) lines.set(Math.round(box.top), [...(lines.get(Math.round(box.top)) ?? []), box])
    return [...lines.values()].map((line) => ({
      widths: line.map((box) => Math.round(box.width)),
      left: Math.min(...line.map((box) => box.left)) - edge.left,
      right: edge.right - Math.max(...line.map((box) => box.right)),
    }))
  }).filter((lines) => lines.length))
}

function expectBalanced(found: Awaited<ReturnType<typeof grids>>, where: string) {
  for (const lines of found) {
    for (const line of lines) {
      for (const width of line.widths) expect(Math.abs(width - line.widths[0]), `${where}: ${JSON.stringify(lines)}`).toBeLessThanOrEqual(1)
      expect(line.left, `${where}: ${JSON.stringify(lines)}`).toBeLessThanOrEqual(1)
      expect(line.right, `${where}: ${JSON.stringify(lines)}`).toBeLessThanOrEqual(1)
    }
  }
}

for (const width of [1024, 640, 390]) {
  test(`the rooms of a band share one width at ${width}px`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the widths are set here')
    await prepare(page, 'light', true, 'admin', 'zh')
    await page.setViewportSize({ width, height: 900 })
    let seen = 0
    for (const path of PAGES) {
      await page.goto(path, { waitUntil: 'networkidle' })
      await waitForToolbarLayout(page)
      await expect.poll(async () => (await rows(page)).overflow).toBe(false)
      const found = await grids(page)
      seen += found.length
      expectBalanced(found, `${path} at ${width}px`)
    }
    expect(seen).toBeGreaterThan(0)
  })
}

for (const path of PAGES) {
  test(`${path} keeps its controls in two bands on a laptop and fills every band at every width`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the widths are set here')
    await prepare(page, 'light', true, 'admin', 'zh')
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(path, { waitUntil: 'networkidle' })
    await waitForToolbarLayout(page)
    const wide = await rows(page)
    expect(wide.overflow).toBe(false)
    expect(wide.lines.length, `${path} at 1280px: ${JSON.stringify(wide)}`).toBeLessThanOrEqual(2)
    for (const line of wide.lines) {
      expect(line.left, `${path} at 1280px: ${JSON.stringify(wide)}`).toBeLessThanOrEqual(1)
      expect(line.right, `${path} at 1280px: ${JSON.stringify(wide)}`).toBeLessThanOrEqual(1)
    }
    // Compressed buttons keep their names.
    for (const button of await page.locator('[data-ag-fit-compact]').all()) {
      expect((await button.getAttribute('title'))?.trim() || (await button.textContent())?.trim()).toBeTruthy()
    }

    await page.setViewportSize({ width: 390, height: 844 })
    await waitForToolbarLayout(page)
    await expect.poll(async () => (await rows(page)).overflow).toBe(false)
    const narrow = await rows(page)
    for (const line of narrow.lines) {
      expect(line.left, `${path} at 390px: ${JSON.stringify(narrow)}`).toBeLessThanOrEqual(1)
      expect(line.right, `${path} at 390px: ${JSON.stringify(narrow)}`).toBeLessThanOrEqual(1)
    }
  })
}

for (const locale of ['en', 'zh'] as const) {
  test(`proxy tools remain clear of filters after widening · ${locale}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the widths are set here')
    await prepare(page, 'light', true, 'admin', locale)
    await page.setViewportSize({ width: 640, height: 900 })
    await page.goto('/admin/proxies', { waitUntil: 'networkidle' })
    const bar = page.locator('.ag-proxy-toolbar')
    await expect(bar).toBeVisible()
    for (const width of [640, 767, 639, 750, 1920, 390, 768]) {
      await page.setViewportSize({ width, height: 900 })
      await waitForToolbarLayout(page)
      await expect.poll(() => bar.evaluate((root) => {
        const tools = root.querySelector<HTMLElement>('.ag-record-tools')!.getBoundingClientRect()
        const filters = root.querySelector<HTMLElement>('.ag-record-filters')!.getBoundingClientRect()
        return root.scrollWidth <= root.clientWidth + 1 &&
          (tools.top >= filters.bottom || tools.bottom <= filters.top || tools.left >= filters.right)
      }), { message: `Proxy buttons at ${width}px` }).toBe(true)
    }
  })

  for (const path of ['/admin/groups', '/admin/subscriptions']) {
    test(`${path} search adapts to available space without losing its name · ${locale}`, async ({ page }, info) => {
      test.skip(info.project.name !== 'desktop', 'the widths are set here')
      await prepare(page, 'dark', true, 'admin', locale)
      await page.goto(path, { waitUntil: 'networkidle' })
      const search = page.locator('[data-ag-toolbar] input[data-ag-short-prompt]').first()
      await expect(search).toBeVisible()
      const copy = locale === 'zh' ? zh : en
      const label = path === '/admin/groups' ? copy.groups.searchGroups : copy.users.searchUsers
      for (const width of [390, 320, 639, 640, 767, 768, 1024, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 })
        await waitForToolbarLayout(page)
        await expect(search).toHaveAccessibleName(label)
        await expect(search).toHaveAttribute('title', label)
        await expect.poll(() => search.evaluate((input: HTMLInputElement) => {
          const style = getComputedStyle(input)
          const room = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
          const measure = document.createElement('canvas').getContext('2d')!
          // WebKit can return an empty font shorthand. A canvas would then
          // measure 10 px sans-serif text instead of the 15 px label.
          const hint = getComputedStyle(input, '::placeholder')
          const font = hint.fontSize ? hint : style
          measure.font = [font.fontStyle, font.fontWeight, font.fontSize, font.fontFamily].join(' ')
          const full = input.title
          const fits = measure.measureText(input.placeholder).width <= room + 1
          return fits && !!input.placeholder && (measure.measureText(full).width > room - 1 || input.placeholder === full)
        }), { message: `Search prompt at ${width}px` }).toBe(true)
      }
    })
  }
}
