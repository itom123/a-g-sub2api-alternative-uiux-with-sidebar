import { expect, test, type Page } from '@playwright/test'
import { prepare } from './fixtures'

// Before the app loads, the page already has its theme and draws the frame it is about to show (index.html, src/boot.js).
// Nothing may move when the app takes over (owner, 25 December 2026).
const lines = (page: Page, side: string, sideHead: string, head: string) => page.evaluate((selectors) => selectors.map((selector) => {
  const element = document.querySelector(selector)
  const box = element?.getBoundingClientRect()
  if (!element || !box?.width || box.right <= 0) return null
  const style = getComputedStyle(element)
  return { left: box.left, top: box.top, bottom: box.bottom, widths: [style.borderTopWidth, style.borderBottomWidth, selector.includes('side') && box.height > 100 ? style.borderRightWidth : ''].join(' '), colour: style.borderBottomColor }
}), [side, sideHead, head])

for (const theme of ['light', 'dark'] as const) for (const closed of [false, true]) {
  test(`the first picture is the frame of the page (${theme}, sidebar ${closed ? 'closed' : 'open'})`, async ({ page }, info) => {
    test.skip(info.project.name === 'phone', 'A phone draws no frame.')
    await prepare(page, theme, true, 'user', 'en')
    if (closed) await page.addInitScript(() => { try { localStorage.setItem('ag_sidebar', 'closed') } catch { /* before the document */ } })
    let start = () => {}
    const wait = new Promise<void>((resolve) => { start = resolve })
    await page.route(/\/(src\/main\.ts|assets\/index-[^/]*\.js)/, async (route) => { await wait; await route.continue() })
    await page.goto('/keys', { waitUntil: 'commit' })
    await expect(page.locator('.ag-boot-head')).toBeVisible()
    await expect(page.locator('html')).toHaveCSS('background-color', theme === 'dark' ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)')
    const frame = await lines(page, '.ag-boot-side', '.ag-boot-side-head', '.ag-boot-head')
    start()
    await expect(page.locator('header')).toBeVisible()
    expect(frame).toEqual(await lines(page, '#app-sidebar', '.sidebar-header', 'header'))
    await expect(page.locator('#ag-boot')).toHaveCount(0)
  })
}
