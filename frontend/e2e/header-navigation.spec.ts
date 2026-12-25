import { expect, test, type Locator } from '@playwright/test'
import { prepare, subscriptionFixtures } from './fixtures'

async function checkReadings(rows: Locator) {
  await expect(rows.first()).toBeVisible()
  expect(await rows.evaluateAll(items => items.every(item => {
    const text = document.createRange()
    text.selectNodeContents(item)
    const lines = [...text.getClientRects()].filter(r => r.width > 0)
    return new Set(lines.map(r => Math.round(r.top))).size === 1 &&
      lines.every(r => r.left > 0 && r.right < innerWidth + 1)
  }))).toBe(true)
}

for (const lang of ['en', 'zh'] as const) {
  test(`header panels take turns and return focus in order · ${lang}`, async ({ page }, info) => {
    const phone = info.project.name === 'phone'
    if (phone) await page.setViewportSize({ width: 320, height: 780 })
    await prepare(page, lang === 'zh' ? 'dark' : 'light', true, 'admin', lang, subscriptionFixtures)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const title = lang === 'zh' ? '更新通知' : 'Maintenance notice'
    await page.route('**/api/v1/announcements*', route => route.fulfill({ json: { code: 0, data: [{
      id: 71, title, content: 'A quiet maintenance window.', notify_mode: 'silent',
      created_at: '2026-04-20T12:00:00Z', updated_at: '2026-04-20T12:00:00Z',
    }] } }))
    await page.goto('/keys', { waitUntil: 'domcontentloaded' })
    const account = page.locator('.ag-header-account')
    const accountPanel = page.locator('#header-account-panel')
    const cash = page.getByTestId('header-cash-balance').getByRole('button')
    const panels = page.locator('header .ag-hang-panel:visible')
    await expect(account).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await account.click()
    await expect(accountPanel).toBeVisible()
    await cash.hover()
    await expect(panels).toHaveCount(1)
    await expect(accountPanel).toBeVisible()
    await cash.click()
    await expect(accountPanel).toHaveCount(0)
    await checkReadings(page.locator('#header-cash-panel dd'))
    await page.locator('#header-cash-panel a').focus()
    await page.keyboard.press('Escape')
    await expect(cash).toBeFocused()
    await expect(panels).toHaveCount(0)

    // The rate, like the language, is one of the rooms of the account panel at every width, and unfolds inside it.
    await account.click()
    const currency = page.locator('#header-account-panel [data-testid="currency-trigger"]')
    const rates = page.getByTestId('account-rate')
    if (phone) await currency.click()
    else {
      await currency.hover()
      await expect(rates).toBeVisible()
      await currency.click() // a press keeps what the pointer opened
    }
    await checkReadings(rates.locator('dd'))
    await expect(page.locator('[aria-modal="true"]')).toHaveCount(0)
    await currency.click()
    await expect(rates).toHaveCount(0)
    await expect(accountPanel).toBeVisible()
    // One bell on the screen: in the header, or on phones in this panel.
    await expect(page.locator('header .ag-announcement-trigger:visible, header [aria-label="' + (lang === 'zh' ? '公告' : 'Announcements') + '"]:visible')).toHaveCount(1)
    if (!phone) {
      await page.keyboard.press('Escape')
      await expect(account).toBeFocused()
    }

    const bell = page.getByRole('button', { name: lang === 'zh' ? '公告' : 'Announcements', exact: true })
    await bell.click()
    const item = page.locator('button.notice-entry')
    await item.press('Enter')
    const dialogs = page.locator('[aria-modal="true"]')
    await expect(dialogs).toHaveCount(2)
    await expect(dialogs.last()).toHaveAccessibleName(title)
    await page.keyboard.press('Escape')
    await expect(dialogs).toHaveCount(1)
    await expect(item).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialogs).toHaveCount(0)
    await expect(bell).toBeFocused()
    if (phone) {
      await page.keyboard.press('Escape')
      await expect(account).toBeFocused()
      await expect(panels).toHaveCount(0)
    }
  })
}

// Owner, 24 December 2026: the AG mark opens and closes the sidebar, and stands "always at the same left edge corner".
test('the AG mark never moves while it opens and closes the sidebar', async ({ page }, info) => {
  await prepare(page, 'light', true, 'admin', 'zh', subscriptionFixtures)
  await page.goto('/keys', { waitUntil: 'domcontentloaded' })
  const mark = page.locator('.ag-sidebar-toggle')
  for (const width of info.project.name === 'phone' ? [320, 390, 768] : [1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 })
    const open = width >= 1024
    await expect(mark).toHaveCount(1)
    await expect(mark).toHaveAttribute('aria-expanded', String(open))
    const start = await mark.boundingBox()
    // The glyphs start on the index's own edge: 24px, or 16px where the sidebar is a drawer. Their middle is the head's.
    expect(start).toEqual({ x: width >= 1024 ? 20 : 12, y: 12, width: 40, height: 40 })
    for (const expanded of [!open, open]) {
      // Every frame of the change, not only its two ends.
      const places = page.evaluate(() => new Promise<string[]>(done => {
        const seen = new Set<string>(), from = performance.now()
        const look = () => {
          const box = document.querySelector('.ag-sidebar-toggle')!.getBoundingClientRect()
          seen.add(`${box.x},${box.y}`)
          if (performance.now() - from < 600) requestAnimationFrame(look)
          else done([...seen])
        }
        look()
      }))
      await mark.click()
      await expect(mark).toHaveAttribute('aria-expanded', String(expanded))
      expect(await places, `${width}px`).toEqual([`${start!.x},${start!.y}`])
      await expect(mark).toBeFocused()
      // Nothing stands under it: neither the name in the sidebar's head nor the first tool of the header.
      const beside = page.locator(expanded ? '.sidebar-brand' : '.ag-header-lead [data-testid="palette-trigger"]')
      if (await beside.isVisible()) expect((await beside.boundingBox())!.x).toBeGreaterThanOrEqual(start!.x + start!.width)
    }
  }
})

// Owner, 24 December 2026: with the sidebar closed, a mouse near the left edge shows it over the page.
test('the closed sidebar visits at the left edge and stays only when the mark is pressed', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'A mouse belongs to the web view.')
  await prepare(page, 'light', true, 'admin', 'zh', subscriptionFixtures)
  await page.goto('/keys', { waitUntil: 'domcontentloaded' })
  const mark = page.locator('.ag-sidebar-toggle'), sidebar = page.locator('#app-sidebar'), main = page.locator('main.ag-workspace')
  await mark.click()
  await expect(sidebar).toBeHidden()
  const wide = await main.boundingBox()
  // The mouse still stands on the mark that closed it: the sidebar does not come back by itself.
  await page.mouse.move(24, 40)
  await page.waitForTimeout(400)
  await expect(sidebar).toBeHidden()

  await page.mouse.move(700, 400)
  await page.mouse.move(6, 400)
  await expect(sidebar).toBeVisible()
  await expect.poll(async () => (await sidebar.boundingBox())!.x).toBe(0)
  expect(await main.boundingBox()).toEqual(wide) // it lies over the page; nothing moves
  await expect(mark).toHaveAttribute('aria-expanded', 'false')
  await page.mouse.move(200, 400)
  await page.waitForTimeout(400)
  await expect(sidebar).toBeVisible()
  await page.mouse.move(700, 400)
  await expect(sidebar).toBeHidden()

  // Escape sends it away too.
  await page.mouse.move(6, 400)
  await expect(sidebar).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(sidebar).toBeHidden()

  // A row opens its page, and the visit is over.
  await page.mouse.move(700, 400)
  await page.mouse.move(6, 400)
  await sidebar.locator('a[href="/usage"]').click()
  await expect(page).toHaveURL(/\/usage/)
  await expect(sidebar).toBeHidden()

  // The mark keeps it: the page makes room, and the sidebar stays where it is.
  await page.mouse.move(700, 400)
  await page.mouse.move(6, 400)
  await expect(sidebar).toBeVisible()
  await mark.click()
  await expect(mark).toHaveAttribute('aria-expanded', 'true')
  await page.mouse.move(700, 400)
  await page.waitForTimeout(400)
  await expect(sidebar).toBeVisible()
  expect((await main.boundingBox())!.x).toBeGreaterThanOrEqual(256)
})

// Owner, 25 December 2026: a press keeps "the glitching ASCII effect"; the rest is as in Notion.
test('every press on the mark glitches, Ctrl+\\ does the same, and a closed sidebar stays closed', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'The drawer of a phone slides.')
  await prepare(page, 'light', true, 'admin', 'zh', subscriptionFixtures)
  await page.goto('/keys', { waitUntil: 'domcontentloaded' })
  const mark = page.locator('.ag-sidebar-toggle'), sidebar = page.locator('#app-sidebar')
  await expect(sidebar).toBeVisible()
  // Every change is written down as it happens, so a slow machine misses none and no clock decides.
  await page.evaluate(() => {
    const seen: string[] = []
    Object.assign(window, { glitchSeen: seen })
    const sidebar = document.querySelector('#app-sidebar')!, drawing = document.querySelector('.ag-sidebar-toggle svg')!
    new MutationObserver(() => {
      const tear = [...sidebar.classList].find((name) => name.startsWith('ag-glitch-'))
      if (tear) seen.push(tear)
    }).observe(sidebar, { attributeFilter: ['class'] })
    new MutationObserver(() => seen.push(drawing.getAttribute('data-phase')!)).observe(drawing, { attributeFilter: ['data-phase'] })
  })
  const seen = () => page.evaluate(() => (window as unknown as { glitchSeen: string[] }).glitchSeen)
  for (const [press, tear] of [
    [() => mark.click(), 'ag-glitch-out'],
    // The mouse stands on the mark, so the sidebar is already visiting when the mark is pressed.
    [async () => { await page.mouse.move(700, 500); await mark.hover(); await expect(sidebar).toBeVisible(); await mark.click() }, 'ag-glitch-in'],
    [() => page.keyboard.press('Control+Backslash'), 'ag-glitch-out'],
  ] as const) {
    // The press before is over.
    await expect(sidebar).not.toHaveClass(/ag-glitch-/)
    await expect(mark.locator('svg')).toHaveAttribute('data-phase', 'rest')
    await page.evaluate(() => { (window as unknown as { glitchSeen: string[] }).glitchSeen.length = 0 })
    await press()
    await expect.poll(seen).toContain('ascii')
    expect((await seen()).filter((name) => name.startsWith('ag-glitch-')).every((name) => name === tear)).toBe(true)
    expect(await seen()).toContain(tear)
  }
  await expect(sidebar).toBeHidden()
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(mark).toHaveAttribute('aria-expanded', 'false')
  await expect(sidebar).toBeHidden()
})
