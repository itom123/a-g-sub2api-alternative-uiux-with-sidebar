import { expect, test, type Page } from '@playwright/test'
import { prepare } from './fixtures'
import { waitForToolbarLayout } from './page-readiness'
import en from '../src/i18n/locales/en/admin/overview'
import zh from '../src/i18n/locales/zh/admin/overview'

// List toolbars fit onto one line (composables/useToolbarFit.ts; owner, 6 December: the two-row toolbar left "左上角空，
// 右下角空"; keep the buttons on one line unless nothing else fits, on every peer page). Wide enough, every control sits
// on one row; where nothing fits (a phone), every wrapped row runs from edge to edge.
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
    return { fit: section.getAttribute('data-ag-fit'), overflow: section.scrollWidth > section.clientWidth + 1, lines: [...lines.values()].map((line) => ({ left: line.left - edge.left, right: edge.right - line.right })) }
  })
}

// Fill mode lays each group out as a balanced grid (owner, 6 December: filled rows still showed "unnecessary variation
// of box sizing"): one box width per row, every full row the same, each row flush at both ends.
async function grids(page: Page) {
  return page.locator('[data-ag-fit-grid=""]').evaluateAll((groups) => groups.map((group) => {
    const edge = group.getBoundingClientRect()
    const boxes = [...group.children].filter((child) => child.getClientRects().length).map((child) => child.getBoundingClientRect())
    const lines = new Map<number, DOMRect[]>()
    for (const box of boxes) lines.set(Math.round(box.top), [...(lines.get(Math.round(box.top)) ?? []), box])
    return [...lines.values()].map((line) => ({
      widths: line.map((box) => Math.round(box.width)),
      left: Math.min(...line.map((box) => box.left)) - edge.left,
      right: edge.right - Math.max(...line.map((box) => box.right)),
    }))
  }))
}

function expectBalanced(found: Awaited<ReturnType<typeof grids>>, where: string) {
  for (const lines of found) {
    for (const [index, line] of lines.entries()) {
      for (const width of line.widths) expect(Math.abs(width - line.widths[0]), `${where}: ${JSON.stringify(lines)}`).toBeLessThanOrEqual(1)
      if (index < lines.length - 1) expect(Math.abs(line.widths[0] - lines[0].widths[0]), `${where}: ${JSON.stringify(lines)}`).toBeLessThanOrEqual(1)
      expect(line.left).toBeLessThanOrEqual(1)
      expect(line.right).toBeLessThanOrEqual(1)
    }
  }
}

for (const width of [1024, 640, 390]) {
  test(`fill mode gives every box of a group one width at ${width}px`, async ({ page }, info) => {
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
  test(`${path} keeps its toolbar on one line on a laptop and fills every row on a phone`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the widths are set here')
    await prepare(page, 'light', true, 'admin', 'zh')
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(path, { waitUntil: 'networkidle' })
    await waitForToolbarLayout(page)
    const wide = await rows(page)
    expect(wide.overflow).toBe(false)
    expect(wide.lines, `${path} at 1280px: ${JSON.stringify(wide)}`).toHaveLength(1)
    // Compressed buttons keep their names.
    for (const button of await page.locator('[data-ag-fit-compact]').all()) {
      expect((await button.getAttribute('title'))?.trim() || (await button.textContent())?.trim()).toBeTruthy()
    }

    await page.setViewportSize({ width: 390, height: 844 })
    await waitForToolbarLayout(page)
    await expect.poll(async () => (await rows(page)).overflow).toBe(false)
    const narrow = await rows(page)
    if (narrow.lines.length > 1) {
      expect(narrow.fit).toBe('fill')
      for (const line of narrow.lines) {
        expect(line.left).toBeLessThanOrEqual(1)
        expect(line.right).toBeLessThanOrEqual(1)
      }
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
