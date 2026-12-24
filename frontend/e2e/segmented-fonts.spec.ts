import { expect, test, type Page } from '@playwright/test'
import { prepare } from './fixtures'

async function layoutFrames(page: Page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
}

async function clippedLabels(page: Page) {
  return page.locator('main.ag-workspace').evaluate(root => [...root.querySelectorAll('.ag-segmented, .tabs, .ag-view-tabs, .ag-title-card, .ag-tool-room')]
    .filter(group => group.getClientRects().length)
    .flatMap(group => [...group.querySelectorAll('button')]
      .filter(button => button.getClientRects().length && button.scrollWidth > button.clientWidth + 1)
      .map(button => button.textContent?.trim())))
}

for (const theme of ['light', 'dark'] as const) {
  test(`${theme} segmented choices refit when actual webfonts arrive after their initial layout`, async ({ page }) => {
    let releaseFonts!: () => void
    const fontGate = new Promise<void>(resolve => { releaseFonts = resolve })
    const fontRequests: string[] = []
    await page.route('**/*.woff2*', async route => {
      fontRequests.push(route.request().url())
      await fontGate
      await route.continue()
    })
    try {
      await page.route('**/setup/status', route => route.fulfill({ json: { code: 0, data: { needs_setup: false, step: 'complete' } } }))
      await prepare(page, theme, true, 'admin', 'en')
      await page.goto('/admin/dashboard', { waitUntil: 'domcontentloaded' })
      await expect(page.locator('main .ag-title-card button').first()).toBeVisible()
      await expect.poll(() => fontRequests.length).toBeGreaterThan(0)
      await layoutFrames(page)
      await layoutFrames(page)
      expect(await page.evaluate(() => document.fonts.status)).toBe('loading')
      expect(await clippedLabels(page), 'Fallback-font choices fit before the delayed response').toEqual([])
      releaseFonts()
      await page.evaluate(() => document.fonts.ready)
      await layoutFrames(page)
      expect(await clippedLabels(page), 'The same choices fit after actual webfonts replace the fallback').toEqual([])
    } finally {
      releaseFonts()
    }
  })
}
