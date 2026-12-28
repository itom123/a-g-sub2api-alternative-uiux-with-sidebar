import { expect, test, type Locator, type Page } from '@playwright/test'
import { prepare, response } from './fixtures'

const groups = Array.from({ length: 12 }, (_, i) => ({
  id: i + 1, name: `Research API group ${i + 1} · 跨平台研究与开发分组`, platform: i % 2 ? 'anthropic' : 'openai',
  subscription_type: 'standard', status: 'active', rate_multiplier: .25 + i / 10, is_exclusive: false,
  description: `Read the group and its rate before applying. 用于研究、编码和多语言分析。 ${'model-identifier-with-a-long-unbroken-name-'.repeat(4)}`,
}))

async function start(page: Page, theme: 'light' | 'dark', locale: 'en' | 'zh', role: 'user' | 'admin') {
  await page.route('**/setup/status', r => r.fulfill({ json: { code: 0, data: { needs_setup: false, step: 'complete' } } }))
  await prepare(page, theme, true, role, locale)
  await page.route(url => ['/api/v1/groups/available', '/api/v1/admin/groups/all'].includes(url.pathname), r => r.fulfill({ json: { code: 0, data: groups } }))
}

async function panelBounds(page: Page, panel: Locator) {
  await page.evaluate(() => document.fonts.ready)
  await expect.poll(async () => panel.evaluate(el => {
    const r = el.getBoundingClientRect()
    const v = visualViewport
    const x = v?.offsetLeft ?? 0, y = v?.offsetTop ?? 0
    return Math.min(r.left - x, r.top - y, x + (v?.width ?? innerWidth) - r.right, y + (v?.height ?? innerHeight) - r.bottom)
  })).toBeGreaterThanOrEqual(11)
  expect(await panel.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  const edge = await panel.evaluate(el => getComputedStyle(el).borderTopStyle)
  expect(edge).toBe('solid')
}

for (const [theme, locale] of [['light', 'zh'], ['dark', 'en']] as const) {
  for (const width of [320, 390, 768, 1080, 1146]) {
    test(`${theme} ${locale} group picker at ${width}px portrait`, async ({ page }, info) => {
      test.skip(info.project.name === 'phone' && width !== 390, 'Desktop project covers the full width matrix.')
      await page.setViewportSize({ width, height: width < 640 ? 844 : 1920 })
      await start(page, theme, locale, 'user')
      const keyList = response('/keys') as { items: Array<{ id: number; name: string; group_id: number; group: unknown }> }
      let applied: number | undefined
      let rejectNext = width === 390
      await page.route(url => url.pathname === '/api/v1/keys', route => route.fulfill({ json: {
        code: 0,
        data: { ...keyList, items: keyList.items.map((key, i) => i === 0 && applied ? { ...key, group_id: applied, group: groups.find(group => group.id === applied) } : key) },
      } }))
      await page.route(url => url.pathname === `/api/v1/keys/${keyList.items[0]!.id}`, route => {
        const payload = route.request().postDataJSON()
        if (rejectNext) { rejectNext = false; return route.fulfill({ status: 500, json: { code: 500, message: 'Synthetic retryable failure' } }) }
        applied = payload.group_id
        return route.fulfill({ json: { code: 0, data: { ...keyList.items[0], group_id: applied } } })
      })
      await page.goto('/keys', { waitUntil: 'domcontentloaded' })
      const trigger = page.getByTestId('key-group-button').first()
      await trigger.click()
      const panel = page.getByTestId('key-group-picker')
      await expect(panel).toBeVisible()
      await panelBounds(page, panel)
      await expect(panel.locator('.ag-group-picker-head')).toBeVisible()
      await expect(panel.locator('.ag-group-picker-options > button')).toHaveCount(12)
      const choices = await panel.locator('.ag-group-option').evaluateAll(nodes => nodes.map(el => ({
        width: el.getBoundingClientRect().width, scroll: el.scrollWidth,
        descriptionSize: parseFloat(getComputedStyle(el.querySelector('.ag-group-option-description') || el).fontSize),
        nameSize: parseFloat(getComputedStyle(el.querySelector('.ag-group-name')!).fontSize),
      })))
      for (const choice of choices) {
        expect(choice.scroll - choice.width).toBeLessThanOrEqual(1)
        // Read at 16px on a phone and at 14px from a tablet on (--ag-type-reading, 24 December 2026).
        expect(choice.descriptionSize).toBeGreaterThanOrEqual(width < 768 ? 16 : 14)
        expect(choice.nameSize).toBeGreaterThanOrEqual(width < 768 ? 16 : 14)
      }
      await page.screenshot({ path: info.outputPath('group-picker.png'), fullPage: true, scale: 'css' })
      // Rotation/short visual space must re-place the same open panel, not leave
      // coordinates calculated for an earlier viewport.
      await page.setViewportSize({ width: width < 640 ? 640 : 768, height: 480 })
      await panelBounds(page, panel)
      await panel.locator('input[type="search"]').fill('group 12')
      await expect(panel.locator('.ag-group-picker-options > button')).toHaveCount(1)
      await panelBounds(page, panel)
      await page.keyboard.press('Escape')
      await expect(panel).not.toBeVisible()
      await expect(page.getByTestId('key-group-button').first()).toBeFocused()
      await page.getByTestId('key-group-button').first().click()
      await panel.locator('input[type="search"]').fill('group 12')
      await panel.locator('.ag-group-picker-options > button').click()
      if (width === 390) {
        await expect(panel).toBeVisible()
        expect(applied).toBeUndefined()
        await panel.locator('.ag-group-picker-options > button').click()
      }
      await expect.poll(() => applied).toBe(12)
      await expect(panel).not.toBeVisible()
      await expect(page.getByTestId('key-group-button').first()).toContainText('Research API group 12')
    })
  }
}

const health = { minimum_sample: 50, warning_error_rate: .05, critical_error_rate: .2, target_ttft_ms: 1000, warning_ttft_ms: 3000, critical_ttft_ms: 10000, warning_cache_rate: .8, critical_cache_rate: .5, error_weight: .6, ttft_weight: .2, cache_weight: .2 }
const config = { version: 1, enabled: true, refresh_interval_seconds: 60, platforms: [{ platform: 'openai', enabled: true, models: [] }], group_ids: [], ignored_error_categories: ['authentication'], health_thresholds: health }

for (const theme of ['light', 'dark'] as const) {
  test(`${theme} 390px price dial retains data geometry and the sticky header`, async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await start(page, theme, 'zh', 'user')
    await page.route(url => url.pathname === '/api/v1/model-plaza', route => route.fulfill({ json: { code: 0, data: {
      groups: [{ ...groups[0], models: [{ name: 'synthetic-model', platform: 'openai', official_pricing: null,
        pricing: { billing_mode: 'token', input_price: 1e-6, output_price: 4e-6, cache_read_price: 1e-7, intervals: [] } }] }],
    } } }))
    await page.goto('/model-plaza', { waitUntil: 'domcontentloaded' })
    // The dial itself: before its prices a pale one stands in the same place.
    const canvas = page.getByTestId('instrument-compass').locator('.ins-dial > svg')
    await expect(canvas).toBeVisible()
    const box = (await canvas.boundingBox())!
    expect(box.width, 'A data canvas must not inherit an icon width').toBeGreaterThan(250)
    expect(box.height).toBeGreaterThan(200)
    await canvas.scrollIntoViewIfNeeded()
    const header = (await page.locator('.ag-app-header').boundingBox())!
    expect(header.y).toBeGreaterThanOrEqual(0)
    expect(header.y).toBeLessThanOrEqual(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
    await page.screenshot({ path: info.outputPath('pricing-canvas-viewport.png'), fullPage: false, scale: 'css' })
  })
}

for (const [theme, locale] of [['light', 'zh'], ['dark', 'en']] as const) {
  for (const width of [320, 390, 768]) {
    test(`${theme} ${locale} monitor settings at ${width}px`, async ({ page }, info) => {
      test.skip(info.project.name === 'phone' && width !== 390, 'Desktop project covers the full width matrix.')
      await page.setViewportSize({ width, height: 844 })
      await start(page, theme, locale, 'admin')
      let saved: typeof config | undefined
      await page.route(url => url.pathname === '/api/v1/admin/channel-monitor-v2/config', route => {
        if (route.request().method() === 'PUT') saved = route.request().postDataJSON()
        return route.fulfill({ json: { code: 0, data: saved ?? config } })
      })
      await page.goto('/admin/channels/monitor', { waitUntil: 'domcontentloaded' })
      await page.locator('.channel-overview-controls > .btn').click()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toBeVisible()
      await expect(dialog).toHaveCSS('opacity', '1')
      await expect(dialog.locator('.modal-content')).toHaveCSS('opacity', '1')
      await expect(dialog.locator('.modal-content')).toHaveCSS('background-color', theme === 'dark' ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)')
      await expect(dialog.locator('.monitor-settings input[type="number"]').first()).toBeVisible()
      await expect(dialog.locator('.monitor-settings h2')).toHaveCount(0)
      // One floor, one button, in sight wherever the dialog is scrolled to.
      await expect(dialog.locator('.monitor-settings-floor button')).toHaveCount(1)
      await expect(dialog.locator('.monitor-settings-floor button')).toBeInViewport()
      const layout = await dialog.locator('.monitor-settings').evaluate(el => ({
        overflow: el.scrollWidth - el.clientWidth,
        clipped: [...el.querySelectorAll<HTMLElement>('input, select, button, .ag-switch')].filter(n => n.getClientRects().length && n.getBoundingClientRect().right > el.getBoundingClientRect().right + 1).map(n => n.className),
      }))
      expect(layout.overflow).toBeLessThanOrEqual(1)
      expect(layout.clipped).toEqual([])
      const field = dialog.locator('.monitor-settings input[type="number"]').first()
      await field.fill('80')
      await page.screenshot({ path: info.outputPath('monitor-settings.png'), scale: 'css' })
      await dialog.locator('.monitor-settings-thresholds').scrollIntoViewIfNeeded()
      await page.screenshot({ path: info.outputPath('monitor-settings-thresholds.png'), scale: 'css' })
      await dialog.locator('.monitor-settings-floor button').click()
      await expect.poll(() => saved?.health_thresholds.minimum_sample).toBe(80)
      expect(saved?.platforms).toEqual(config.platforms)
      expect(saved?.ignored_error_categories).toEqual(config.ignored_error_categories)
      await expect(dialog.locator('.monitor-settings-floor button')).toBeDisabled()
      const close = dialog.getByRole('button', { name: locale === 'zh' ? '关闭对话框' : 'Close modal' })
      if (width < 480) {
        const notice = page.locator('.ag-toast[data-type="success"]')
        await expect(notice).toBeVisible()
        const button = (await close.boundingBox())!
        expect((await notice.boundingBox())!.y).toBeGreaterThanOrEqual(button.y + button.height)
      }
      await close.click()
      await expect(dialog).not.toBeVisible()
    })
  }
}
