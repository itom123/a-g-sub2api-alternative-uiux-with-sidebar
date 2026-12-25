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
  test(`the dial holds the whole price list and is exact over six orders of magnitude ${theme}`, async ({ page }, info) => {
    await prepare(page, theme, true, 'user', 'zh')
    const observations = await fixtures(page)
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('/model-plaza')
    const spokes = page.locator('.ins-dial-spoke')
    await expect(spokes).toHaveCount(6)
    // One view: nothing to switch to.
    await expect(page.locator('main').getByRole('tab')).toHaveCount(0)
    const phone = info.project.name === 'phone'
    const point = async (name: string) => {
      const spoke = page.locator(`.ins-dial-spoke[aria-label^="${name},"]`)
      const box = (await spoke.locator('.ins-dial-cap').boundingBox())!
      const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      if (phone) await page.touchscreen.tap(at.x, at.y)
      else await page.mouse.move(at.x, at.y)
      await expect(spoke).toHaveAttribute('aria-selected', 'true')
    }
    const who = page.locator('[data-place=who]'), pay = page.locator('[data-place=pay]')
    await page.locator('.ins-dial').scrollIntoViewIfNeeded()
    await page.waitForTimeout(900)
    await point('deepseek-low-test')
    await expect(who).toContainText('deepseek-low-test')
    // ¥7 × $0.001 × 0.25, not rounded away.
    await expect(pay).toContainText('¥0.0018')
    await point('zero-personal-rate-test')
    await expect(pay).toContainText('¥0')
    await point('partially-priced-test')
    await expect(pay).toContainText('—')
    // A key goes on from the model that is shown, all the way round.
    await spokes.and(page.locator('[tabindex="0"]')).focus()
    const seen = new Set<string>()
    for (let step = 0; step < 6; step++) { seen.add((await page.locator('.ins-dial-spoke[aria-selected=true]').getAttribute('data-ins'))!); await page.keyboard.press('ArrowRight') }
    expect(seen.size).toBe(6)
    await noOverflow(page)
    await page.screenshot({ path: info.outputPath(`price-dial-${theme}.png`), fullPage: true })
    expect(observations.writes).toEqual([])
    expect(observations.monitoring).toEqual([])
    expect(errors).toEqual([])
  })

  test(`a finger marks a model and it stays, a drag walks round the dial ${theme}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'Fingers only')
    await prepare(page, theme, true, 'user', 'zh')
    await fixtures(page)
    await page.goto('/model-plaza')
    await expect(page.locator('.ins-dial-spoke')).toHaveCount(6)
    await page.locator('.ins-dial').scrollIntoViewIfNeeded()
    await page.waitForTimeout(900)
    const middle = async (name: string) => { const box = (await page.locator(`.ins-dial-spoke[aria-label^="${name},"] .ins-dial-cap`).boundingBox())!; return { x: box.x + box.width / 2, y: box.y + box.height / 2 } }
    const shown = page.locator('[data-place=who] h3')
    const from = await middle('gpt-test'), to = await middle('claude-expensive-test')
    const client = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) => client.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] })
    await touch('touchStart', from)
    await expect(shown).toHaveText('gpt-test')
    // To the side first: up and down belongs to the page.
    for (let step = 1; step <= 8; step++) await touch('touchMove', { x: from.x + (to.x - from.x) * step / 8, y: from.y + (to.y - from.y) * Math.max(0, step - 2) / 6 })
    await expect(shown).toHaveText('claude-expensive-test')
    await touch('touchEnd')
    await page.waitForTimeout(400)
    await expect(shown).toHaveText('claude-expensive-test')
    await client.detach()
  })

  test(`redacted refresh removes a previously visible price ${theme}`, async ({ page }) => {
    await prepare(page, theme, true, 'user', 'zh')
    const observations = await fixtures(page)
    await page.goto('/model-plaza')
    const spoke = page.locator('.ins-dial-spoke[aria-label^="claude-expensive-test"]')
    await expect(spoke).toHaveCount(1)
    observations.hideExpensive()
    await page.getByRole('button', { name: '刷新价格', exact: true }).click()
    await expect(spoke).toHaveCount(0)
    // It is named, without a figure.
    await expect(page.locator('.ins-undrawn')).toContainText('claude-expensive-test')
    await expect(page.locator('.ins-undrawn')).not.toContainText('¥')
    expect(observations.writes).toEqual([])
  })

  test(`the dial keeps its names, corners and lists apart from 320 to 1920 ${theme}`, async ({ page }, info) => {
    await prepare(page, theme, true, 'user', 'zh')
    await fixtures(page, portraitGroups())
    for (const width of info.project.name === 'phone' ? [320, 390] : [768, 1024, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/model-plaza')
      await expect(page.locator('.ins-dial-spoke').first()).toBeVisible()
      await page.waitForTimeout(700)
      await noOverflow(page)
      const faults = await page.evaluate(() => {
        const out: string[] = []
        const stage = document.querySelector('.ins-stage')!.getBoundingClientRect()
        const dial = document.querySelector('.ins-dial > svg')!.getBoundingClientRect(), middle = { x: dial.left + dial.width / 2, y: dial.top + dial.height / 2 }
        const scale = dial.width / 752, reach = 352 * scale
        // No name leaves the dial.
        for (const text of document.querySelectorAll<SVGTextElement>('.ins-dial-name')) {
          const last = text.getNumberOfChars() - 1, from = text.getStartPositionOfChar(0).x, to = text.getEndPositionOfChar(last).x
          if (Math.abs(to - from) > 126) out.push(`name ${text.textContent} ${Math.abs(to - from).toFixed(1)}`)
        }
        for (const corner of document.querySelectorAll<HTMLElement>('.ins-corner')) {
          const box = corner.getBoundingClientRect()
          if (box.left < stage.left - 1 || box.right > stage.right + 1) out.push(`${corner.dataset.place} leaves the frame`)
          if (getComputedStyle(corner).position !== 'absolute') continue
          const near = { x: Math.max(box.left, Math.min(middle.x, box.right)), y: Math.max(box.top, Math.min(middle.y, box.bottom)) }
          if (Math.hypot(near.x - middle.x, near.y - middle.y) < reach - 6) out.push(`${corner.dataset.place} lies on the dial`)
        }
        return out
      })
      expect(faults, `${width}px`).toEqual([])
      await page.screenshot({ path: info.outputPath(`price-dial-${theme}-${width}.png`), fullPage: true })
    }
    // On a phone the names stand in the list, and a press opens the whole price list.
    if (info.project.name === 'phone') {
      await page.locator('.ins-dial-list button').first().click()
      const dialog = page.getByRole('dialog')
      await expect(dialog.locator('.ins-sheet')).toBeVisible()
      // The list hangs outside the page and still stands in its columns: names at one wall, prices at the other.
      const lines = await dialog.locator('.ins-sheet tbody tr, .ins-offers button').evaluateAll(rows => rows.map(row => {
        const first = row.firstElementChild!.getBoundingClientRect(), last = row.lastElementChild!.getBoundingClientRect(), box = row.getBoundingClientRect()
        return { left: first.left - box.left, right: box.right - last.right, apart: last.left - first.right, wide: box.width }
      }))
      expect(lines.length).toBeGreaterThan(3)
      for (const line of lines) {
        expect(line.left).toBeLessThanOrEqual(1)
        expect(line.right).toBeLessThanOrEqual(1)
        expect(line.apart).toBeGreaterThanOrEqual(-1)
        expect(line.wide).toBeGreaterThan(240)
      }
      await noOverflow(page)
    }
  })

  test(`admin provider pricing disclosure stays legible on portrait screens ${theme}`, async ({ page }, info) => {
    await page.setViewportSize(info.project.name === 'phone' ? { width: 390, height: 844 } : { width: 720, height: 1280 })
    await prepare(page, theme, true, 'admin', 'zh')
    const observations = await fixtures(page, portraitGroups())
    for (const path of ['/model-plaza']) {
      await page.goto(path)
      const controls = page.getByTestId('provider-pricing-controls')
      const opener = page.getByTestId('show-visibility')
      await opener.click()
      await expect(opener).toHaveAttribute('aria-expanded', 'true')
      await expect(controls.getByRole('switch')).toHaveCount(4)
      await expect(controls.getByRole('switch').first()).toHaveAttribute('aria-checked', 'true')
      await noOverflow(page)
      await page.screenshot({ path: info.outputPath(`portrait-admin-${path.slice(1)}-${theme}.png`), fullPage: true })
      expect(await opener.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(12)
      for (const button of await controls.getByRole('switch').all()) {
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(39)
      }
    }
    expect(observations.writes).toEqual([])
  })
}
