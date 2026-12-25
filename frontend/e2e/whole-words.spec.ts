import { expect, test, type Locator, type Page } from '@playwright/test'
import { prepare } from './fixtures'
import { gotoPortal } from './page-readiness'

// Owner, 25 December 2026, with a picture of the details of a Claude account: "horrible wrapping of texts in upstream model
// section". The three things to press there were printed over each other, and one was cut off.

const at = (hours: number) => ({ resets_at: new Date(Date.now() + hours * 3_600_000).toISOString(), remaining_seconds: hours * 3600 })
const usage = { source: 'passive', updated_at: null, five_hour: { utilization: 55, ...at(1) }, seven_day: { utilization: 20, ...at(70) }, seven_day_sonnet: null }
const seats = [1, 2, 3].map((id) => ({
  id, name: `Seat ${id}`, platform: 'anthropic', type: 'oauth', status: 'active', schedulable: true, concurrency: 10, current_concurrency: 1,
  priority: 1, rate_multiplier: 1, groups: [], group_ids: [], extra: {}, credentials: {},
  created_at: '2026-12-01T09:00:00Z', updated_at: '2026-12-01T09:00:00Z',
}))
async function accounts(page: Page, locale: 'zh' | 'en') {
  await prepare(page, 'light', true, 'admin', locale)
  await page.route((url) => url.pathname === '/api/v1/admin/accounts', (route) => route.fulfill({ json: { code: 0, data: { items: seats, total: 57, page: 1, page_size: 20, pages: 3 } } }))
  await page.route((url) => url.pathname === '/api/v1/admin/accounts/usage/batch', (route) => route.fulfill({ json: { code: 0, data: { usage: Object.fromEntries(seats.map(({ id }) => [id, usage])), errors: {} } } }))
  await page.route((url) => /\/admin\/accounts\/\d+\/usage$/.test(url.pathname), (route) => route.fulfill({ json: { code: 0, data: usage } }))
}

/** What breaks in two, is cut, or leaves its control. Every span and strong of a control is a line of its own. */
const broken = (controls: Locator) => controls.evaluateAll((all) => all.filter((control) => control.checkVisibility()).flatMap((control) => {
  const parts = control.querySelectorAll(':scope > :is(span, strong)')
  return (parts.length ? [...parts] : [control]).flatMap((part) => {
    const words = document.createRange()
    words.selectNodeContents(part)
    const box = words.getBoundingClientRect(), room = control.getBoundingClientRect()
    const lines = Math.round(box.height / parseFloat(getComputedStyle(part).lineHeight))
    return lines > 1 ? [`${part.textContent!.trim()}: ${lines} lines`] : box.left < room.left - 1 || box.right > room.right + 1 ? [`${part.textContent!.trim()}: leaves its room`] : []
  })
}))

for (const locale of ['en', 'zh'] as const) {
  test(`what can be done with a Claude account keeps its words whole · ${locale}`, async ({ page }, info) => {
    const phone = info.project.name === 'phone'
    await accounts(page, locale)
    await gotoPortal(page, '/admin/accounts')
    for (const width of phone ? [320, 390, 768] : [1024, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      const reading = page.locator('.ag-usage-glance:visible').first()
      await reading.scrollIntoViewIfNeeded()
      await reading.click()
      const acts = page.locator('.ag-usage-panel:visible .ag-floor > button')
      await expect(acts, `${width}px`).toHaveCount(3)
      expect(await broken(acts), `${width}px`).toEqual([])
      // One height in a row, and none stands on another.
      const boxes = await acts.evaluateAll((all) => all.map((act) => act.getBoundingClientRect().toJSON() as DOMRect))
      boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
        expect(Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1, `${width}px`).toBe(false)
        if (Math.abs(a.top - b.top) < 1) expect(Math.abs(a.height - b.height)).toBeLessThanOrEqual(1)
      }))
      await page.keyboard.press('Escape')
      if (await acts.first().isVisible()) await page.locator('.ag-usage-glance:visible').first().click()
      await expect(acts).toHaveCount(0)
    }
  })

  test(`what can be done with the chosen accounts keeps its words whole · ${locale}`, async ({ page }, info) => {
    test.skip(info.project.name === 'phone', 'Four rooms on a phone hold two words, one over the other.')
    await accounts(page, locale)
    await gotoPortal(page, '/admin/accounts')
    for (const width of [1024, 1280, 1440, 2200]) {
      await page.setViewportSize({ width, height: 900 })
      const box = page.locator('main input[type="checkbox"][aria-label*="Seat 1"]:visible').first()
      await box.check()
      const acts = page.locator('.ag-account-bulk-actions button')
      await expect(acts).toHaveCount(11)
      expect(await broken(acts), `${width}px`).toEqual([])
      await page.locator('.ag-account-bulk-actions [data-test="clear-selection"]').click()
    }
  })
}

test('the paces of the balance keep their words in a narrow window', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'A phone gives them its whole width.')
  await prepare(page, 'light', true, 'user', 'en')
  await gotoPortal(page, '/dashboard')
  for (const width of [768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const paces = page.locator('.account-runway-basis button')
    if (!await paces.first().isVisible()) await page.getByTestId('runway-how').locator('summary').click()
    await expect(paces.first()).toBeVisible()
    await expect(paces).toHaveCount(4)
    expect(await broken(paces), `${width}px`).toEqual([])
    // They stand on the axis of the answer they change.
    const [group, words] = await Promise.all([page.locator('.account-runway-basis').boundingBox(), page.getByTestId('runway-days').boundingBox()])
    expect(Math.abs(group!.x + group!.width / 2 - words!.x - words!.width / 2)).toBeLessThanOrEqual(1)
  }
})

test('the explanation of a field is never printed over the field, not for one frame', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'On a phone the line opens under the field.')
  await prepare(page, 'light', true, 'admin', 'en')
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoPortal(page, '/admin/redeem')
  // Every frame in which a hint can be seen while it still lies in its field.
  await page.evaluate(() => {
    const over = (window as unknown as { over: string[] }).over = []
    const look = () => {
      for (const hint of document.querySelectorAll<HTMLElement>('[aria-modal="true"] .input-hint:not([data-keep], [data-beside], [role="alert"])')) {
        const style = getComputedStyle(hint)
        if (Number(style.opacity) > 0 && style.position !== 'static') (over as string[]).push(hint.innerText.slice(0, 30))
      }
      requestAnimationFrame(look)
    }
    look()
  })
  await page.locator('main').getByRole('button', { name: /generate/i }).first().tap()
  const dialog = page.locator('[aria-modal="true"]')
  await dialog.getByRole('tab', { name: 'Invitation' }).tap()
  const field = dialog.locator(':has(> .input-hint) > input:visible').first()
  const hint = dialog.locator('.input-hint:visible').first()
  for (let i = 0; i < 3; i++) {
    await field.tap()
    await expect(hint).toHaveCSS('opacity', '1')
    await expect(hint).toHaveCSS('position', 'static')
    await dialog.getByRole('button', { name: 'Never' }).tap()
    await expect(hint).toHaveCSS('opacity', '0')
    await expect(hint).toHaveCSS('position', 'absolute')
  }
  expect(await page.evaluate(() => (window as unknown as { over: string[] }).over)).toEqual([])
})

test('no switch covers the name of what it switches', async ({ page }, info) => {
  await prepare(page, 'light', true, 'admin', 'en')
  await gotoPortal(page, '/admin/settings')
  await page.locator('#settings-tab-payment').click()
  const providers = page.locator('.settings-providers > .ag-setting')
  for (const width of info.project.name === 'phone' ? [320, 390, 768] : [1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(providers).toHaveCount(5)
    expect(await providers.evaluateAll((all) => all.flatMap((room) => {
      const words = document.createRange()
      words.selectNodeContents(room.querySelector('.ag-setting-name')!)
      const name = words.getBoundingClientRect(), control = room.querySelector('[role="switch"]')!.getBoundingClientRect()
      return name.right > control.left ? [`${room.textContent!.trim()}: ${Math.round(name.right - control.left)}px under its switch`] : []
    })), `${width}px`).toEqual([])
  }
})

const asks = { email: 'a.very.long.customer.address@research-lab.university.example', reason: 'I would like to connect my studio WeChat account and a small research assistant.', at: '2026-12-04T00:00:00Z' }
for (const path of ['/admin/openclaw', '/admin/glaud']) test(`the answers to a request lie on nothing · ${path}`, async ({ page }, info) => {
  await prepare(page, 'light', true, 'admin', 'en')
  await page.route('**/api/v1/admin/openclaw/**', (route) => route.fulfill({ json: { code: 0, data: { items: new URL(route.request().url()).pathname.endsWith('/access-requests') ? [{
    id: 7, user_id: 9, user_email: asks.email, action: 'create', status: 'pending', created_at: asks.at, reason: asks.reason,
  }] : [] } } }))
  await page.route((url) => url.pathname === '/api/v1/admin/glaud', (route) => route.fulfill({ json: { code: 0, data: { enabled: true, approved: 0, pending: 1, total: 1, page: 1, page_size: 20, entries: [{
    user_id: 9, username: 'Applicant', revision: 'fixture-request', email: asks.email, reason: asks.reason, access: 'pending', delivery: 'none', requested_at: asks.at,
  }] } } }))
  await gotoPortal(page, path)
  if (path === '/admin/glaud') await page.getByRole('tab', { name: /Applications/ }).click()
  for (const width of info.project.name === 'phone' ? [390, 768] : [1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const answers = page.locator('main').getByRole('button', { name: /^(Approve|Reject|Decline)$/ })
    await expect(answers).toHaveCount(2)
    // Every line of words in the record, and what of it lies under one of the two answers.
    expect(await answers.first().evaluate((answer) => {
      const record = answer.closest('tr, .data-card')!
      const room = (element: Element) => { const words = document.createRange(); words.selectNodeContents(element); return words.getBoundingClientRect() }
      const buttons = [...record.querySelectorAll('button')].filter((button) => /^(Approve|Reject|Decline)$/.test(button.innerText.trim())).map((button) => ({ button, box: room(button) }))
      const walker = document.createTreeWalker(record, NodeFilter.SHOW_TEXT), under: string[] = []
      while (walker.nextNode()) {
        const text = walker.currentNode, parent = text.parentElement!
        if (!text.textContent!.trim() || !parent.checkVisibility() || buttons.some(({ button }) => button.contains(parent))) continue
        const words = document.createRange()
        words.selectNodeContents(text)
        for (const line of words.getClientRects()) for (const { box } of buttons) {
          if (Math.min(line.right, box.right) - Math.max(line.left, box.left) > 2 && Math.min(line.bottom, box.bottom) - Math.max(line.top, box.top) > 2) under.push(text.textContent!.trim())
        }
      }
      return [...new Set(under)]
    }), `${width}px`).toEqual([])
  }
})
