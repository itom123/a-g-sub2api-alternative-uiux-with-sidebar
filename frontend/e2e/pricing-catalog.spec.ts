import { expect, test, type Page } from '@playwright/test'
import { prepare } from './fixtures'

const standardPrice = {
  found: true, billing_mode: 'token', input_price: 0.000002, output_price: 0.00001,
  cache_write_price: 0.0000025, cache_write_1h_price: null,
  cache_write_12h_price: 0.000005, cache_read_price: 0.0000001,
  image_input_price: null, image_output_price: null,
}
const group = {
  id: 101, name: 'GPT 高档', description: '编程、文档与分析。', platform: 'openai',
  subscription_type: 'standard', rate_multiplier: 0.225, user_rate_multiplier: null,
  is_exclusive: false, peak_rate_enabled: false, peak_start: '', peak_end: '', peak_rate_multiplier: 1,
  image_rate_independent: false, image_rate_multiplier: 1,
  video_rate_independent: false, video_rate_multiplier: 1, long_context_pricing_enabled: true,
  daily_limit_usd: null, weekly_limit_usd: null, monthly_limit_usd: null,
  max_reasoning_effort: '', reasoning_effort_over_limit: 'downgrade', rpm_limit: 0,
  models: [{ name: 'gpt-6.2-sol', platform: 'openai', pricing: { ...standardPrice, billing_mode: 'token', intervals: [] }, official_pricing: { ...standardPrice } }],
}
const freeGroup = { ...group, id: 102, name: '研究分组', user_rate_multiplier: 0 }

async function pricingFixtures(page: Page) {
  const monitoringRequests: string[] = []
  const mutations: string[] = []
  page.on('request', request => {
    if (request.url().includes('/channel-monitor')) monitoringRequests.push(request.url())
    if (/\/api\/v1\/(admin\/)?channels/.test(request.url()) && request.method() !== 'GET') mutations.push(request.method())
  })
  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url())
    const path = url.pathname.replace(/^\/api\/v1/, '')
    let data: unknown
    if (path === '/currency') return route.fulfill({ json: { cnyPerUsd: 7, source: 'fixture', rateDate: '2026-12-10', updatedAt: '2026-12-10T12:00:00Z', nextRefreshAt: '2099-01-01T00:00:00Z' } })
    if (path === '/admin/channels/pricing/catalog') {
      const search = url.searchParams.get('search') || ''
      const all = [{ model: 'gpt-6.2-sol', platform: 'openai', pricing: standardPrice }]
      const items = all.filter(row => row.model.includes(search))
      data = { items, total: items.length, page: 1, page_size: 50 }
    } else if (path === '/admin/channels/pricing/board') data = { groups: [] }
    else if (path === '/admin/channels') data = { items: [], total: 0, page: 1, page_size: 20 }
    else if (path === '/model-plaza') data = { description: '', groups: [group, freeGroup] }
    else if (path === '/channels/available') data = [{ name: '公开模型', description: '按实际用量计费。', platforms: [{ platform: 'openai', groups: [group, freeGroup], supported_models: group.models }] }]
    else if (path === '/groups/rates') data = { 102: 0 }
    else if (path === '/groups/available') data = [group, freeGroup]
    else return route.fallback()
    return route.fulfill({ json: { code: 0, data } })
  })
  return { monitoringRequests, mutations }
}

for (const locale of ['en', 'zh'] as const) {
  test('model plaza filter choices stay readable in ' + locale, async ({ page }, info) => {
    await prepare(page, info.project.name === 'phone' ? 'light' : 'dark', true, 'user', locale)
    await pricingFixtures(page)
    await page.goto('/model-plaza')
    // One shared select for the group; the providers are chosen on the dial. Opened, no choice is cut.
    const menus = page.locator('main .ag-record-tools .select-trigger')
    await expect(menus).toHaveCount(1)
    for (const width of [320, 359, 360, 390, 639, 1024]) {
      await page.setViewportSize({ width, height: 900 })
      for (const menu of await menus.all()) {
        await menu.click()
        await expect(page.locator('[role=option]:not(.ins-dial-spoke)').first()).toBeVisible()
        await expect.poll(() => page.locator('[role=option]:not(.ins-dial-spoke)').evaluateAll(options => options.filter(option => option.scrollWidth > option.clientWidth + 1).map(option => option.textContent)), { message: 'Filter choices at ' + width + 'px' }).toEqual([])
        await page.keyboard.press('Escape')
        await expect(page.locator('[role=option]:not(.ins-dial-spoke)')).toHaveCount(0)
      }
    }
  })
}

async function noPageOverflow(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow, 'pricing workspace must not overflow the phone viewport').toBeLessThanOrEqual(1)
}

for (const theme of ['light', 'dark'] as const) {
  test(`admin standard pricing is available with zero configured channels (${theme})`, async ({ page }, testInfo) => {
    await prepare(page, theme, true, 'admin', 'zh')
    const observations = await pricingFixtures(page)
    await page.goto('/admin/channels/pricing')
    const board = page.getByTestId('pricing-board')
    await expect(board).toBeVisible()
    await page.getByTestId('desk-standard').click()
    const catalog = page.getByTestId('pricing-desk')
    await expect(catalog.locator('.ins-desk-models')).toContainText('gpt-6.2-sol')
    if (testInfo.project.name === 'phone') await catalog.locator('.ins-desk-models [data-ins]').first().click()
    const card = page.getByTestId('standard-card')
    await expect(card).toContainText('¥14.00')
    await expect(card).toContainText('$2')
    await expect(board).toContainText('2026-12-10')
    if (testInfo.project.name === 'phone') await page.keyboard.press('Escape')
    await expect(page.getByTestId('catalog-mode-standard')).toHaveAttribute('aria-selected', 'true')
    await page.getByTestId('catalog-mode-custom').click()
    await page.getByTestId('catalog-mode-standard').click()
    await expect(board).toBeVisible()
    expect(observations.mutations).toEqual([])
    await noPageOverflow(page)
    await page.screenshot({ path: testInfo.outputPath(`admin-prices-${theme}.png`), fullPage: true })
  })

  test(`model plaza presents pricing without model monitoring (${theme})`, async ({ page }, testInfo) => {
    await prepare(page, theme, true, 'user', 'zh')
    const observations = await pricingFixtures(page)
    await page.goto('/model-plaza')
    await expect(page.getByTestId('pricing-workspace')).toBeVisible()
    await expect(page.locator('main')).toContainText('gpt-6.2-sol')
    await expect(page.locator('main')).not.toContainText('待观测')
    await expect(page.locator('main')).not.toContainText('查看状态')
    expect(observations.monitoringRequests).toEqual([])
    await noPageOverflow(page)
    await page.screenshot({ path: testInfo.outputPath(`model-plaza-${theme}.png`), fullPage: true })
  })

  test(`model access naming and monitoring-free group cards (${theme})`, async ({ page }, testInfo) => {
    await prepare(page, theme, true, 'user', 'zh')
    const observations = await pricingFixtures(page)
    await page.goto('/available-channels')
    // The page's name is said once, by the header of the frame.
    await expect(page.getByRole('heading', { name: '模型与分组', exact: true })).toHaveCount(1)
    await expect(page.locator('.ag-app-header').getByRole('heading', { name: '模型与分组', exact: true })).toBeVisible()
    await expect(page.getByTestId('models-groups-page')).toContainText('gpt-6.2-sol')
    await expect(page.getByTestId('models-groups-page')).not.toContainText('待观测')
    await expect(page.getByTestId('models-groups-page')).not.toContainText('刷新分组与状态')
    expect(observations.monitoringRequests).toEqual([])
    await noPageOverflow(page)
    await page.screenshot({ path: testInfo.outputPath(`models-groups-${theme}.png`), fullPage: true })
  })
}

// What the field of model names says must neither lie over the tabs under it nor, when it closes, take them from under a finger.
test('typing a model name keeps the parts of its price in sight and in reach', async ({ page }, info) => {
  const phone = info.project.name === 'phone'
  await page.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1440, height: 900 })
  await prepare(page, 'light', true, 'admin', 'zh')
  await pricingFixtures(page)
  await page.goto('/admin/channels/pricing?view=custom')
  await page.locator('main .ag-record-toolbar .btn-primary').click()
  const dialog = page.getByRole('dialog').last()
  await dialog.getByRole('checkbox', { name: /OpenAI/i }).check()
  await dialog.getByRole('tab', { name: /OpenAI/i }).click()
  await dialog.getByRole('button', { name: '添加定价' }).click()
  const price = dialog.locator('.price-entry').first()
  const names = price.locator('.model-tags input')
  await names.scrollIntoViewIfNeeded()
  if (phone) await names.tap()
  else await names.click()
  await names.fill('gpt-6.2-sol')
  await names.press('Enter')
  await expect(price.locator('.model-tag')).toHaveCount(1)
  await expect(names).toBeFocused()
  const hint = (await price.locator('.model-tags .input-hint').boundingBox())!
  const tabs = (await price.getByRole('tablist').boundingBox())!
  if (await price.locator('.model-tags .input-hint').evaluate(el => Number(getComputedStyle(el).opacity)) > 0) expect(hint.y + hint.height).toBeLessThanOrEqual(tabs.y + 1)
  const ranges = price.getByRole('tab', { name: /上下文区间/ })
  if (phone) await ranges.tap()
  else await ranges.click()
  await expect(ranges).toHaveAttribute('aria-selected', 'true')
})
