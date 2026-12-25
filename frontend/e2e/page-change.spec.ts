import { expect, test, type Page } from '@playwright/test'
import { prepare } from './fixtures'

// Owner, 25 December 2026: "when users click ANY page, it should not black out or flick … whenever they click ANYTHING,
// there should never be pixel shifting". The sidebar and the header are built once, the page before stays until the new
// one has its content (composables/usePageStage.ts), and a press leaves its control in place (useSteadyScroll.ts).

/** Answers come after a moment, as from a server: a flash hides behind answers that are there at once. */
async function slowServer(page: Page, delay = 150) {
  await page.route('**/api/v1/**', async route => { await new Promise(resolve => setTimeout(resolve, delay)); await route.fallback() })
}

interface Change { to: string; blank: number; rebuilt: boolean; shellMoved: number }
/** Presses a row of the sidebar and looks at every frame until the change is over. */
const change = (page: Page, to: string) => page.evaluate(to => new Promise<Change>(done => {
  const nav = document.querySelector('.sidebar-nav')!, header = document.querySelector('.ag-app-header')!
  const link = [...nav.querySelectorAll('a')].find(a => a.getAttribute('href') === to)!
  link.scrollIntoView({ block: 'nearest' })
  const places = () => [link, header, header.querySelector('.ag-header-readout')].map(part => { const box = part?.getBoundingClientRect(); return `${box?.x},${box?.y}` }).join()
  const seen = () => {
    const main = [...document.querySelectorAll('main')].find(part => !part.hasAttribute('data-coming'))
    return [...main?.querySelectorAll('*') ?? []].some(part => !part.closest('.ag-page-loading, .ag-hub-tabs') && part.childElementCount === 0 && part.getBoundingClientRect().height > 0)
  }
  let over = performance.now() + 300
  const before = places(), start = performance.now(), result = { to, blank: 0, rebuilt: false, shellMoved: 0 }
  const look = () => {
    if (!seen()) result.blank += 1
    if (places() !== before) result.shellMoved += 1
    if (!nav.isConnected || !header.isConnected) result.rebuilt = true
    // Until the new page has taken its place, and a moment longer: what comes late would show then.
    const there = location.pathname === to && !document.querySelector('main[data-coming]')
    if (!there && performance.now() - start < 10_000) over = performance.now() + 300
    if (performance.now() < over) requestAnimationFrame(look)
    else done(result)
  }
  link.click()
  requestAnimationFrame(look)
}), to)

for (const [role, first, pages] of [
  ['admin', '/admin/redeem', ['/admin/dashboard', '/admin/settings', '/admin/telegram', '/admin/users', '/admin/openclaw', '/admin/usage']],
  ['user', '/redeem', ['/dashboard', '/keys', '/usage', '/subscriptions', '/affiliate', '/profile']],
] as const) {
  test(`a page change shows no empty frame and keeps the sidebar and the header · ${role}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the sidebar is a drawer on a phone')
    await prepare(page, 'light', true, role, 'zh')
    await slowServer(page)
    await page.goto(first)
    await expect(page.locator('main .ag-set')).toBeVisible()
    await page.waitForLoadState('networkidle')
    for (const to of pages) {
      expect(await change(page, to)).toEqual({ to, blank: 0, rebuilt: false, shellMoved: 0 })
      await expect(page.locator('main')).toHaveCount(1)
      await expect(page.locator('main')).not.toHaveAttribute('data-coming')
      expect(new URL(page.url()).pathname).toBe(to)
    }
  })
}

test('a page that needs long shows itself after a second, and a line says so before', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the sidebar is a drawer on a phone')
  await prepare(page, 'light', true, 'admin', 'zh')
  await page.goto('/admin/redeem')
  await page.waitForLoadState('networkidle')
  await slowServer(page, 3000)
  await page.locator('.sidebar-nav a[href="/admin/settings"]').click()
  await expect(page.locator('.navigation-progress')).toBeVisible()
  await expect(page.locator('main')).toHaveCount(2)
  await expect(page.locator('main .ag-page-loading')).toBeVisible({ timeout: 2500 })
  await expect(page.locator('main')).toHaveCount(1)
  await expect(page.locator('.navigation-progress')).toBeHidden()
})

test('tabs low on a page stay under the pointer', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'one viewport is enough')
  await prepare(page, 'light', true, 'user', 'zh')
  await page.goto('/dashboard')
  await page.waitForLoadState('networkidle')
  const tabs = page.locator('main [role=tab]')
  await tabs.first().evaluate(tab => window.scrollBy(0, tab.getBoundingClientRect().top - 96))
  for (let index = 1; index < await tabs.count(); index++) {
    const before = (await tabs.nth(index).boundingBox())!
    await tabs.nth(index).click()
    await expect(tabs.nth(index)).toHaveAttribute('aria-selected', 'true')
    await page.waitForTimeout(150)
    const after = (await tabs.nth(index).boundingBox())!
    expect([after.x, after.y]).toEqual([before.x, before.y])
  }
})

test('the tabs of the usage page stay in place while the conditions are open', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'one viewport is enough')
  await prepare(page, 'light', true, 'admin', 'zh')
  await page.goto('/admin/usage')
  await page.waitForLoadState('networkidle')
  await page.locator('.usage-scope-toggle').click()
  const tabs = page.locator('main [role=tab]')
  for (let index = 0; index < await tabs.count(); index++) {
    const before = (await tabs.nth(index).boundingBox())!
    await tabs.nth(index).click()
    await expect(tabs.nth(index)).toHaveAttribute('aria-selected', 'true')
    await page.waitForTimeout(150)
    expect((await tabs.nth(index).boundingBox())!.y).toBe(before.y)
  }
})
