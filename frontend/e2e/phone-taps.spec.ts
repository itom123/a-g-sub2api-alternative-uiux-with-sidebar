import { expect, test, type Page } from '@playwright/test'
import { prepare, settings } from './fixtures'
import { gotoPortal } from './page-readiness'

// Owner, 25 December 2026, with two pictures of a phone: a tap on an API address opened its hint as a column of 48px beside
// it, letter by letter, and the notice "Copied" cut the name of the page in two.
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'A finger belongs to the phone.')
  await prepare(page, 'light', true, 'admin', 'en')
  await page.setViewportSize({ width: 390, height: 844 })
})

/** Four API addresses, one with something to say. */
const addresses = (page: Page) => page.route('**/api/v1/settings/public*', (route) => route.fulfill({ json: { code: 0, data: {
  ...settings, api_base_url: 'https://api.example.org',
  custom_endpoints: ['one', 'two', 'three'].map((name, index) => ({ name, endpoint: `https://${name}.example.org`, description: index ? '' : 'Shortest way from the islands' })),
} } }))

test('a tap on an API address copies it, and nothing around it moves', async ({ page }) => {
  await addresses(page)
  await gotoPortal(page, '/keys')
  const rooms = page.locator('.ep-room:visible')
  const toggle = page.getByTestId('endpoints-toggle')
  await expect(rooms).not.toHaveCount(0)
  if (await toggle.isVisible()) await toggle.tap()
  const before = await rooms.evaluateAll((all) => all.map((room) => room.getBoundingClientRect().toJSON()))
  for (let i = 0; i < before.length; i++) await rooms.nth(i).locator('.ep-address').tap()
  await page.waitForTimeout(700) // a hint opens after 400ms
  expect(await rooms.evaluateAll((all) => all.map((room) => room.getBoundingClientRect().toJSON()))).toEqual(before)
  await expect(rooms.locator('.input-hint:visible')).toHaveCount(0)
  // What a route says about itself stands under it from the start.
  await expect(page.locator('.ep-about:visible')).toHaveText('Shortest way from the islands')
})

test('a notice covers the first line of the header and leaves the name of the page whole', async ({ page }) => {
  await addresses(page)
  await gotoPortal(page, '/keys')
  await page.locator('.ep-address:visible').first().tap()
  const notice = page.locator('.ag-toast').first()
  await expect(notice).toBeVisible()
  const title = (await page.locator('.ag-app-header h1').boundingBox())!
  // It arrives with a tear, so its place is read when it stands.
  await expect.poll(async () => { const box = (await notice.boundingBox())!; return box.y + box.height }).toBeLessThanOrEqual(title.y)
})

test('what a tap brings into view stands clear of the header', async ({ page }) => {
  await gotoPortal(page, '/dashboard')
  await page.locator('.account-explorer-name').first().tap()
  const details = page.getByTestId('account-key-drilldown')
  await expect(details).toBeVisible()
  const header = (await page.locator('.ag-app-header').boundingBox())!
  await expect.poll(async () => Math.round((await details.boundingBox())!.y - header.height)).toBeGreaterThanOrEqual(15)
})

/** Every hint of the page as a tap opens it: the narrow ones, whose words stand one under the other. */
const narrowHints = (page: Page) => page.evaluate(() => {
  // A finger leaves :hover on what it touched. The rules are copied with a class in its place, so all hints can be seen at once.
  const copied: string[] = []
  const copy = (rules: CSSRuleList, open: string[]) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule) {
        if (rule.selectorText.includes(':hover') && rule.selectorText.includes('input-hint')) copied.push(`${open.join('')}${rule.cssText.replaceAll(':hover', '.touched')}${'}'.repeat(open.length)}`)
      } else if (rule instanceof CSSMediaRule) copy(rule.cssRules, [...open, `@media ${rule.conditionText}{`])
    }
  }
  for (const sheet of Array.from(document.styleSheets)) copy(sheet.cssRules, [])
  document.head.append(Object.assign(document.createElement('style'), { textContent: copied.join('\n') }))
  const narrow: string[] = []
  let seen = 0
  for (const hint of document.querySelectorAll<HTMLElement>('.input-hint:not([data-keep], [role="alert"])')) {
    const field = hint.parentElement!
    if (!field.checkVisibility() || !hint.textContent!.trim()) continue
    field.classList.add('touched')
    hint.getAnimations().forEach((animation) => animation.finish())
    const words = document.createRange()
    words.selectNodeContents(hint)
    const lines = Math.round(words.getBoundingClientRect().height / parseFloat(getComputedStyle(hint).lineHeight))
    const letters = hint.innerText.trim().length
    if (hint.checkVisibility() && ++seen && lines > 3 && letters / lines < 10) narrow.push(`${lines} lines for "${hint.innerText.trim().slice(0, 40)}"`)
    field.classList.remove('touched')
  }
  return { seen, narrow }
})

for (const [path, tab] of [['/keys', ''], ['/profile', ''], ['/admin/settings', 'users'], ['/admin/settings', 'gateway'], ['/admin/telegram', '']] as const) {
  test(`no hint of ${path}${tab ? ` (${tab})` : ''} stands in a column of its own`, async ({ page }) => {
    await gotoPortal(page, path)
    if (tab) {
      await page.locator(`#settings-tab-${tab}`).click()
      await expect(page.locator(`#settings-tab-${tab}`)).toHaveAttribute('aria-selected', 'true')
    }
    await expect(page.locator('main')).toBeVisible()
    expect((await narrowHints(page)).narrow).toEqual([])
  })
}

test('a long section title is a title, not a column of single words, also at 320', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await gotoPortal(page, '/admin/settings')
  await page.locator('#settings-tab-gateway').click()
  await expect(page.locator('#settings-tab-gateway')).toHaveAttribute('aria-selected', 'true')
  const titles = page.locator('#settings-panel .ag-title-card:has(> .ag-title-side > .ag-switch) > :is(h2, h3, h4):visible')
  await expect(titles).not.toHaveCount(0)
  // "OpenAI experimental scheduler policy" had five lines and broke "experimental" in two.
  expect(await titles.evaluateAll((all) => all.map((title) => {
    const words = document.createRange()
    words.selectNodeContents(title)
    return [title.textContent!.trim(), Math.round(words.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight))] as const
  }).filter(([, lines]) => lines > 4))).toEqual([])
})
