import { expect, test, type Page } from '@playwright/test'
import { prepare } from './fixtures'
import type { ModelPlazaGroup } from '../src/api/modelPlaza'
import type { UserSupportedModelPricing } from '../src/api/channels'

// Synthetic acceptance prices deliberately span six orders of magnitude.
function quote(input: number | null, output: number | null, cache: number | null): UserSupportedModelPricing {
  return { billing_mode: 'token', input_price: input, output_price: output, cache_read_price: cache, cache_write_price: null,
    cache_write_1h_price: null, cache_write_12h_price: null, image_input_price: null, image_output_price: null, per_request_price: null, intervals: [] }
}
function group(id: number, provider: string, model: string, pricing: UserSupportedModelPricing, personal?: number): ModelPlazaGroup {
  return { id, name: `${provider} 验收分组`, description: '', platform: provider, subscription_type: 'standard', rate_multiplier: .25,
    user_rate_multiplier: personal, is_exclusive: false, peak_rate_enabled: false, peak_start: '', peak_end: '', peak_rate_multiplier: 1,
    image_rate_independent: false, image_rate_multiplier: 1, video_rate_independent: false, video_rate_multiplier: 1, long_context_pricing_enabled: true,
    models: [{ name: model, platform: provider, pricing, official_pricing: null }] }
}
const groups = [
  group(11, 'deepseek', 'deepseek-low-test', quote(1e-9, 4e-9, 1e-11)),
  group(12, 'kimi', 'kimi-test', quote(1e-7, 5e-7, 1e-8)),
  group(13, 'openai', 'gpt-test', quote(2e-6, 1e-5, 1e-7)),
  group(14, 'anthropic', 'claude-expensive-test', quote(1e-4, 5e-4, 1e-5)),
  group(15, 'openai', 'zero-personal-rate-test', quote(2e-6, 1e-5, 1e-7), 0),
  group(16, 'deepseek', 'partially-priced-test', quote(null, 2e-6, null))
]
const longModel = 'deepseek-long-model-identity-for-portrait-layout-and-price-comparison-acceptance'
const longGroup = '公开研究与编程模型分组 · 包含长上下文和缓存定价的完整名称'
function portraitGroups() {
  const data = structuredClone(groups)
  const first = data[0]
  first.name = longGroup
  first.models[0].name = longModel
  const pricing = first.models[0].pricing!
  Object.assign(pricing, { cache_write_price: 2e-9, cache_write_1h_price: 3e-9, cache_write_12h_price: 4e-9 })
  pricing.intervals = [0, 272000].map(min => ({ min_tokens: min, max_tokens: min === 0 ? 272000 : null,
    input_price: min ? 2e-9 : 1e-9, output_price: min ? 8e-9 : 4e-9,
    cache_read_price: min ? 2e-11 : 1e-11, cache_write_price: min ? 4e-9 : 2e-9,
    cache_write_1h_price: min ? 6e-9 : 3e-9, cache_write_12h_price: min ? 8e-9 : 4e-9, per_request_price: null }))
  first.models[0].official_pricing = structuredClone(pricing)
  for (let i = 1; i <= 8; i++) first.models.push({ ...structuredClone(first.models[0]), name: `${longModel}-variant-${i}` })
  return data
}
async function fixtures(page: Page, catalog = groups, includeChannels = false) {
  let hidden = false
  const writes: string[] = []
  const monitoring: string[] = []
  page.on('request', request => {
    if (/\/channel-monitor/.test(request.url())) monitoring.push(request.url())
    if (/\/api\/v1\/(admin\/)?(channels|settings\/pricing)/.test(request.url()) && request.method() !== 'GET') writes.push(request.url())
  })
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, '')
    if (path === '/currency') return route.fulfill({ json: { cnyPerUsd: 7, source: 'synthetic test', rateDate: '2026-12-10', updatedAt: '2026-12-10T12:00:00Z', nextRefreshAt: '2099-01-01T00:00:00Z' } })
    if (path === '/model-plaza') {
      const data = structuredClone(catalog)
      if (hidden) Object.assign(data[3].models[0], { pricing_hidden: true })
      return route.fulfill({ json: { code: 0, data: { description: '合成数据，仅用于交互验收。', groups: data } } })
    }
    if (path === '/channels/available') return route.fulfill({ json: { code: 0, data: includeChannels ? [{ name: '公开模型验收渠道', description: '合成数据，仅供响应式验收。', platforms: [{ platform: catalog[0].platform, groups: [catalog[0]], supported_models: catalog[0].models }] }] : [] } })
    if (path === '/admin/settings/pricing-visibility') return route.fulfill({ json: { code: 0, data: { policy: { hidden_providers: [] }, providers: ['openai', 'anthropic', 'deepseek', 'kimi'].map(id => ({ id, visible: true })) } } })
    if (path === '/admin/channels') return route.fulfill({ json: { code: 0, data: { items: [], total: 0, page: 1, page_size: 20 } } })
    if (path === '/groups/available') return route.fulfill({ json: { code: 0, data: catalog } })
    if (path === '/groups/rates') return route.fulfill({ json: { code: 0, data: { 15: 0 } } })
    return route.fallback()
  })
  return { hideExpensive: () => { hidden = true }, writes, monitoring }
}
async function noOverflow(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
}

for (const theme of ['light', 'dark'] as const) {
  test(`wide-range comparison is interactive and precise ${theme}`, async ({ page }, info) => {
    await prepare(page, theme, true, 'user', 'zh')
    const observations = await fixtures(page)
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('/model-plaza')
    const explorer = page.getByTestId('price-comparison-explorer')
    const chart = page.getByTestId('comparison-chart')
    await expect(explorer).toBeVisible()
    await expect(page.getByTestId('comparison-scale-log')).toHaveAttribute('aria-pressed', 'true')
    await expect(explorer).toContainText('deepseek-low-test')
    await expect(explorer).toContainText('claude-expensive-test')
    await page.getByTestId('comparison-mode-3d').click()
    await expect(page.getByTestId('comparison-series').first()).toBeVisible()
    await noOverflow(page)
    const initialYaw = await chart.getAttribute('data-yaw')
    await chart.focus()
    await page.keyboard.press('ArrowRight')
    await expect(chart).not.toHaveAttribute('data-yaw', initialYaw!)
    const zoom = await chart.getAttribute('data-zoom')
    await page.getByTestId('comparison-zoom-in').click()
    await expect(chart).not.toHaveAttribute('data-zoom', zoom!)
    await page.getByTestId('comparison-reset').click()
    await expect(chart).toHaveAttribute('data-yaw', initialYaw!)
    await chart.scrollIntoViewIfNeeded()
    const box = (await chart.boundingBox())!
    if (info.project.name === 'phone') {
      const client = await page.context().newCDPSession(page)
      const mark = (await chart.locator('.cmp-hit').first().boundingBox())!
      const start = { x: mark.x + mark.width / 2, y: mark.y + mark.height / 2 }
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start.x + 20, y: start.y }] })
      await expect(chart).not.toHaveAttribute('data-yaw', initialYaw!)
      const firstMove = await chart.getAttribute('data-yaw')
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start.x + 50, y: start.y }] })
      await expect(chart).not.toHaveAttribute('data-yaw', firstMove!)
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await client.detach()
    } else {
      await page.mouse.move(box.x + box.width * .35, box.y + box.height * .5)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width * .55, box.y + box.height * .5, { steps: 6 })
      await page.mouse.up()
    }
    await expect(chart).not.toHaveAttribute('data-yaw', initialYaw!)
    await page.getByTestId('comparison-reset').click()
    await explorer.getByTestId('comparison-legend-item').filter({ hasText: 'deepseek-low-test' }).click()
    await expect(page.getByTestId('comparison-selection-panel')).toContainText('¥0.00175')
    await page.getByTestId('comparison-scale-linear').click()
    await expect(page.getByTestId('comparison-scale-linear')).toHaveAttribute('aria-pressed', 'true')
    await page.getByTestId('comparison-scale-log').click()
    await page.screenshot({ path: info.outputPath(`price-3d-${theme}.png`), fullPage: true })
    await page.getByTestId('comparison-mode-2d').click()
    await expect(page.getByTestId('comparison-mode-2d')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId('comparison-selection-panel')).toBeVisible()
    expect(await explorer.locator('.cmp-flat-plot').evaluate(element => element.scrollHeight <= element.clientHeight + 1)).toBe(true)
    await noOverflow(page)
    await page.screenshot({ path: info.outputPath(`price-2d-${theme}.png`), fullPage: true })
    await page.getByTestId('pricing-view-table').click()
    const details = page.getByTestId('pricing-detail-tables')
    await expect(details).toBeVisible()
    await expect(details).toContainText('zero-personal-rate-test')
    const cache = details.locator('.pricing-cache-details').first()
    // Missing cache write values never need an empty expanded card.
    if (await cache.count()) {
      await cache.locator('summary').click()
      await expect(cache).toHaveAttribute('open', '')
    }
    await noOverflow(page)
    await page.screenshot({ path: info.outputPath(`price-table-${theme}.png`), fullPage: true })
    await page.getByTestId('pricing-view-compare').click()
    await expect(page.getByTestId('comparison-mode-2d')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId('comparison-selection-panel')).toContainText('deepseek-low-test')
    expect(observations.writes).toEqual([])
    expect(observations.monitoring).toEqual([])
    expect(errors).toEqual([])
  })

  test(`redacted refresh removes a previously visible comparison ${theme}`, async ({ page }) => {
    await prepare(page, theme, true, 'user', 'zh')
    const observations = await fixtures(page)
    await page.goto('/model-plaza')
    const explorer = page.getByTestId('price-comparison-explorer')
    await expect(explorer).toContainText('claude-expensive-test')
    observations.hideExpensive()
    await page.getByRole('button', { name: '刷新价格', exact: true }).click()
    await expect(explorer).not.toContainText('claude-expensive-test')
    expect(observations.writes).toEqual([])
  })
}

for (const layoutTheme of ['light', 'dark'] as const) test(`compact layouts remain legible at phone, tablet and wide desktop widths ${layoutTheme}`, async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Extra responsive widths run once.')
  await prepare(page, layoutTheme, true, 'user', 'zh')
  await fixtures(page)
  await page.goto('/model-plaza')
  for (const width of [360, 768, 1024, 1920]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.getByTestId('pricing-view-compare').click()
    await page.getByTestId('comparison-mode-3d').click()
    await expect(page.getByTestId('comparison-chart')).toBeVisible()
    await noOverflow(page)
    await page.getByTestId('pricing-view-table').click()
    await expect(page.getByTestId('pricing-detail-tables')).toBeVisible()
    await noOverflow(page)
    const table = page.locator('table[aria-label="模型实付价格"]').first()
    if (width >= 1280) {
      const tableWidth = (await table.boundingBox())!.width
      const identityWidth = (await table.locator('tbody td').first().boundingBox())!.width
      expect(identityWidth / tableWidth).toBeLessThan(.28)
    } else {
      // Half a page and less: the name has its own line, the three prices stand under it in equal thirds.
      const [identity, ...prices] = await table.locator('tbody tr').first().locator('td:visible').evaluateAll(cells => cells.map(cell => {
        const box = cell.getBoundingClientRect()
        return { top: box.top, bottom: box.bottom, width: box.width }
      }))
      expect(prices).toHaveLength(3)
      for (const price of prices) {
        expect(price.top).toBeGreaterThanOrEqual(identity!.bottom)
        expect(Math.abs(price.width - prices[0]!.width)).toBeLessThanOrEqual(1)
      }
    }
    await page.screenshot({ path: info.outputPath(`compact-table-${layoutTheme}-${width}.png`), fullPage: true })
  }
  await page.setViewportSize({ width: 1280, height: 1000 })
  await page.getByTestId('pricing-view-compare').click()
  await page.evaluate(() => { document.documentElement.style.zoom = '1.25' })
  await noOverflow(page)
  const workspace = (await page.getByTestId('pricing-workspace').boundingBox())!
  expect(workspace.x + workspace.width).toBeLessThanOrEqual(1281)
  await page.screenshot({ path: info.outputPath(`comparison-zoom125-${layoutTheme}.png`), fullPage: true })
})

for (const theme of ['light', 'dark'] as const) {
  test(`expanded customer pricing controls wrap on portrait screens ${theme}`, async ({ page }, info) => {
    await page.setViewportSize(info.project.name === 'phone' ? { width: 390, height: 844 } : { width: 820, height: 1280 })
    await prepare(page, theme, true, 'user', 'zh')
    const observations = await fixtures(page, portraitGroups(), true)
    await page.goto('/model-plaza')
    if (info.project.name === 'phone') await page.locator('.ag-phone-filters-toggle').click()
    for (const name of ['供应商筛选', '分组筛选', '倍率筛选']) await expect(page.getByRole('button', { name })).toBeVisible()
    const picker = page.getByTestId('comparison-model-picker')
    await expect(picker).toBeHidden()
    await page.getByTestId('comparison-open-picker').click()
    const search = page.getByTestId('comparison-model-search').locator('input')
    await search.fill(longModel)
    await expect(page.getByTestId('comparison-model-option')).toHaveCount(9)
    await page.getByTestId('comparison-selection-clear').click()
    await page.getByTestId('comparison-model-option').first().check()
    await expect(page.getByTestId('comparison-selection-panel')).toContainText(longModel)
    await search.fill('')
    await page.getByTestId('comparison-model-option').last().focus()
    await expect(page.getByTestId('comparison-model-option').last()).toBeFocused()
    expect(await picker.locator('.cmp-options').evaluate(element => element.scrollTop)).toBeGreaterThan(0)
    for (const selector of ['.cmp-picker-tools', '.cmp-options', '.cmp-option']) {
      expect(await picker.locator(selector).evaluateAll(elements => elements.every(element => element.scrollWidth <= element.clientWidth + 1))).toBe(true)
    }
    await page.getByTestId('comparison-open-exact').click()
    await expect(page.getByTestId('comparison-exact-data')).toContainText(longGroup)
    expect(await page.locator('.cmp-data li').evaluateAll(elements => elements.every(element => element.scrollWidth <= element.clientWidth + 1))).toBe(true)
    await page.getByTestId('comparison-mode-3d').click()
    const diagramBox = (await page.locator('.cmp-diagram').boundingBox())!
    const inspectorBox = (await page.getByTestId('comparison-selection-panel').boundingBox())!
    // The chosen model's prices stand over the diagram, on the lines of its columns.
    expect(inspectorBox.y + inspectorBox.height).toBeLessThanOrEqual(diagramBox.y + 2)
    const legendDensity = await page.getByTestId('comparison-legend-item').first().evaluate(element => {
      const words = document.createRange()
      words.selectNodeContents(element.firstChild!)
      return { height: element.getBoundingClientRect().height, contentHeight: words.getBoundingClientRect().height }
    })
    expect(legendDensity.height - legendDensity.contentHeight).toBeLessThanOrEqual(16)
    await noOverflow(page)
    await page.screenshot({ path: info.outputPath(`portrait-expanded-comparison-${theme}.png`), fullPage: true })

    await page.getByTestId('pricing-view-table').click()
    const priceTable = page.locator('.plaza-pricing-table').filter({ hasText: longModel }).first()
    const row = priceTable.locator('tbody tr').first()
    await row.locator('.pricing-cache-details summary').first().click()
    await expect(row.locator('.pricing-cache-details').first()).toHaveAttribute('open', '')
    // One panel is open at a time, and it says every tier it covers.
    await expect(row).toContainText('272K')
    await page.locator('section').filter({ has: priceTable }).getByRole('button', { name: '查看参考价', exact: true }).first().click()
    await row.locator('.pricing-cache-details summary').last().click()
    await expect(row.locator('.pricing-cache-details').last()).toHaveAttribute('open', '')
    expect(await row.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    const labelSize = await row.locator('td[data-head]').first().evaluate(element => parseFloat(getComputedStyle(element, '::before').fontSize))
    expect(labelSize).toBeGreaterThanOrEqual(12)
    await noOverflow(page)
    await page.screenshot({ path: info.outputPath(`portrait-expanded-cache-${theme}.png`), fullPage: true })

    await page.goto('/available-channels')
    const chip = page.locator('.models-groups-model-list [tabindex="0"]').filter({ hasText: longModel }).first()
    await chip.focus()
    const tooltip = page.getByRole('tooltip')
    await expect(tooltip).toBeVisible()
    const box = (await tooltip.boundingBox())!
    const viewport = page.viewportSize()!
    expect(box.x).toBeGreaterThanOrEqual(7)
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width - 7)
    expect(box.y).toBeGreaterThanOrEqual(7)
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height - 7)
    await noOverflow(page)
    await page.screenshot({ path: info.outputPath(`portrait-group-model-popover-${theme}.png`), fullPage: true })
    expect(observations.writes).toEqual([])
    expect(observations.monitoring).toEqual([])
  })

  test(`admin provider pricing disclosure stays legible on portrait screens ${theme}`, async ({ page }, info) => {
    await page.setViewportSize(info.project.name === 'phone' ? { width: 390, height: 844 } : { width: 720, height: 1280 })
    await prepare(page, theme, true, 'admin', 'zh')
    const observations = await fixtures(page, portraitGroups())
    for (const path of ['/model-plaza', '/available-channels']) {
      await page.goto(path)
      const controls = page.getByTestId('provider-pricing-controls')
      await controls.locator('summary').click()
      await expect(controls.getByRole('switch')).toHaveCount(4)
      await expect(controls.getByRole('switch').first()).toHaveAttribute('aria-checked', 'true')
      await noOverflow(page)
      await page.screenshot({ path: info.outputPath(`portrait-admin-${path.slice(1)}-${theme}.png`), fullPage: true })
      expect(await controls.locator('summary').evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(12)
      for (const button of await controls.getByRole('switch').all()) {
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(39)
      }
    }
    expect(observations.writes).toEqual([])
  })
}
