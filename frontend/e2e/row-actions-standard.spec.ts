import { expect, test, type Page } from '@playwright/test'
import { prepare } from './fixtures'
import { rowActionRoutes as routes } from './row-action-fixtures'

// Peer row actions to the admin Groups standard (owner, 7 December 2026: "redesigned to the standard of page in admin,
// groups … revenue sub page should be redesigned too … check all! admin or user"), and the ClawHub tenant layout.
// Synthetic data only; nothing here calls a real workspace.

async function railMetrics(page: Page) {
  return page.locator('.ag-row-actions:not([data-phone])').evaluateAll(rails => rails.map(rail => {
    const buttons = [...rail.querySelectorAll<HTMLElement>(':scope > .ag-row-action')]
    return {
      sizes: buttons.map(button => { const box = button.getBoundingClientRect(); return [Math.round(box.width), Math.round(box.height)] }),
      tops: new Set(buttons.map(button => Math.round(button.getBoundingClientRect().top))).size,
      text: rail.textContent?.trim() ?? '',
      unnamed: buttons.filter(button => !button.getAttribute('aria-label') || !button.getAttribute('title')).length,
    }
  }))
}

const desktopPages = [
  { path: '/admin/subscriptions', rows: 3 },
  { path: '/admin/orders', rows: 5 },
  { path: '/admin/proxies', rows: 1 },
  { path: '/keys', rows: 2, role: 'user' as const },
  { path: '/admin/users', rows: 1 },
]

for (const { path, rows, role } of desktopPages) {
  test(`peer actions on ${path} are one row of equal icons without captions`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await prepare(page, 'light', true, role ?? 'admin', 'en')
    await routes(page)
    await page.goto(path, { waitUntil: 'networkidle' })
    await expect(page.locator('.ag-row-actions').first()).toBeVisible()
    const rails = await railMetrics(page)
    expect(rails.length).toBeGreaterThanOrEqual(rows)
    for (const rail of rails) {
      expect(rail.text).toBe('')
      expect(rail.tops).toBe(1)
      expect(rail.unnamed).toBe(0)
      for (const [width, height] of rail.sizes) {
        expect(width).toBe(32)
        expect(height).toBe(32)
      }
    }
  })
}

test('subscription expiry dates are whole beside the narrow action column', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await prepare(page, 'dark', true, 'admin', 'en')
  await routes(page)
  await page.goto('/admin/subscriptions', { waitUntil: 'networkidle' })
  const expiry = page.getByTestId('subscription-expiry').first()
  await expect(expiry).toBeVisible()
  const clipped = await page.getByTestId('subscription-expiry').evaluateAll(cells => cells.map(cell => {
    const box = cell.getBoundingClientRect()
    const actions = cell.closest('tr')?.querySelector('[data-testid="row-actions"]')?.closest('td')?.getBoundingClientRect()
    const td = cell.closest('td')!
    return { overflow: td.scrollWidth - td.clientWidth, covered: actions ? box.right - actions.left : -1 }
  }))
  for (const cell of clipped) {
    expect(cell.overflow).toBeLessThanOrEqual(1)
    expect(cell.covered).toBeLessThanOrEqual(0)
  }
  // The revoked subscription offers Restore only; the expired one Adjust only.
  await expect(page.getByTestId('subscription-restore')).toHaveCount(1)
  await expect(page.getByTestId('subscription-adjust')).toHaveCount(2)
})

for (const width of [320, 390]) {
  test(`phone cards name their actions and fold the rest at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 })
    await prepare(page, 'light', true, 'admin', 'zh')
    await routes(page)
    for (const path of ['/admin/subscriptions', '/admin/orders', '/admin/proxies']) {
      await page.goto(path, { waitUntil: 'networkidle' })
      const rail = page.locator('.ag-row-actions[data-phone]').first()
      await expect(rail).toBeVisible()
      const labels = await rail.locator(':scope > .ag-row-action .ag-row-action-label').allTextContents()
      expect(labels.every(label => label.trim().length > 0)).toBe(true)
      const overflow = await rail.evaluate(node => [...node.querySelectorAll<HTMLElement>('.ag-row-action')].some(button => button.getBoundingClientRect().right > node.getBoundingClientRect().right + 1))
      expect(overflow).toBe(false)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
    }
    // Proxies has four actions: two named, two in More.
    await page.locator('[data-testid="row-actions-more"]').first().click()
    await expect(page.getByRole('menuitem')).toHaveCount(2)
  })
}

// What can be done with chosen rows opens on the floor of their list. Above the list it pushed every row down at the first
// tick, away from the pointer; on a phone it opened out of sight.
for (const path of ['/admin/users', '/admin/subscriptions', '/admin/proxies', '/admin/redeem']) {
  test(`choosing a row on ${path} moves no row and keeps its actions in the window`, async ({ page }, info) => {
    await prepare(page, 'light', true, 'admin', 'en')
    await routes(page)
    await page.route(url => url.pathname === '/api/v1/admin/redeem-codes', route => route.fulfill({ json: { code: 0, data: { items: [1, 2].map(id => ({ id, code: `FIXTURE-${id}`, type: 'balance', value: 5, status: 'unused', used_by: null, used_at: null, created_at: '2026-12-07T10:00:00Z', expires_at: null })), total: 2, page: 1, page_size: 20, pages: 1 } } }))
    await page.goto(path, { waitUntil: 'networkidle' })
    const row = page.locator('main [data-test="select-row"]:visible').first()
    await row.scrollIntoViewIfNeeded()
    const before = (await row.boundingBox())!
    await row.check()
    const acts = page.locator('.ag-selection-rooms')
    await expect(acts).toBeInViewport({ ratio: 1 })
    expect(Math.abs((await row.boundingBox())!.y - before.y)).toBeLessThanOrEqual(1)
    // Equal rooms: one line on a desk, two to a line on a phone.
    const widths = await acts.evaluate(node => [...node.children].map(child => Math.round(child.getBoundingClientRect().width)))
    if (info.project.name === 'desktop') expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1)
    await page.locator('[data-test="clear-selection"]').click()
    await expect(acts).toHaveCount(0)
    await expect(row).not.toBeChecked()
  })
}

for (const width of [320, 768, 1024, 1440]) {
  test(`tenant cards read as a summary with one default selector at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await prepare(page, 'light', true, 'admin', 'en')
    await routes(page)
    await page.goto('/admin/openclaw', { waitUntil: 'networkidle' })
    const cards = page.getByTestId('fleet-workspace')
    await expect(cards).toHaveCount(3)
    // A clean workspace opens closed; a failed apply opens with its editor; a queued one is read-only.
    await expect(cards.nth(0).getByTestId('fleet-model-editor')).toHaveCount(0)
    await expect(cards.nth(1).getByTestId('fleet-model-editor')).toBeVisible()
    await expect(cards.nth(2).getByTestId('fleet-deletion')).toBeVisible()
    await expect(cards.nth(2).getByTestId('fleet-delete')).toHaveCount(0)

    await cards.nth(0).getByTestId('fleet-model-edit').click()
    const editor = cards.nth(0).getByTestId('fleet-model-editor')
    await expect(editor).toBeVisible()
    await expect(editor.getByTestId('fleet-model-default')).toHaveCount(1)
    await expect(editor.getByTestId('fleet-model-default-tag')).toHaveCount(1)
    // Every switch starts at its cell's left edge, whatever the model name's length.
    const offsets = await editor.locator('.fleet-model').evaluateAll(items => items.map(item => {
      const track = item.querySelector('.ag-switch-track')!.getBoundingClientRect()
      return Math.round(track.left - item.getBoundingClientRect().left)
    }))
    expect(new Set(offsets).size).toBe(1)
    const columns = await editor.locator('.fleet-model').evaluateAll(items => new Set(items.map(item => Math.round(item.getBoundingClientRect().left))).size)
    if (width < 640) expect(columns).toBe(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
    for (const card of await cards.all()) expect((await card.boundingBox())!.width).toBeLessThanOrEqual(width)
  })
}
