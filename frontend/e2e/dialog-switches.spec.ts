import { expect, test, type Page } from '@playwright/test'
import { prepare } from './fixtures'

// Switches in dialogs (owner, 6 December: "toggling system such as 模型白名单 is blocking texts, such ui issues exist
// across 击入画面 here and there"). A switch keeps its own width, never drawing its track or word over the text beside
// it, and a setting row puts its title and switch on one line with the hint underneath at full width.

async function switchReport(page: Page) {
  return page.locator('[role="dialog"]').last().evaluate((dialog) => {
    const switches = [...dialog.querySelectorAll<HTMLElement>('.ag-switch')].filter((el) => el.getClientRects().length)
    // A hint at rest is not on the page, and a field's hint hangs over the next row by intent. The hint of a setting stands in its own row: it counts.
    const away = (el: Element) => { const hint = el.closest('.input-hint:not([data-keep])'); return !!hint && (getComputedStyle(hint).opacity === '0' || getComputedStyle(hint).position === 'absolute') }
    const texts = [...dialog.querySelectorAll<HTMLElement>('p, label, span, h3, h4')].filter((el) => !away(el) && el.getClientRects().length && [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent?.trim()))
    const problems: string[] = []
    // What is on screen: a box cut by every scrolling ancestor (the dialog body clips what scrolls under its header).
    const clipped = (el: Element, box: { left: number; right: number; top: number; bottom: number }) => {
      let { left, right, top, bottom } = box
      for (let node = el.parentElement; node && node !== document.documentElement; node = node.parentElement) {
        const style = getComputedStyle(node)
        if (style.overflowX === 'visible' && style.overflowY === 'visible') continue
        const clip = node.getBoundingClientRect()
        left = Math.max(left, clip.left); right = Math.min(right, clip.right); top = Math.max(top, clip.top); bottom = Math.min(bottom, clip.bottom)
      }
      return right - left > 1 && bottom - top > 1 ? { left, right, top, bottom } : null
    }
    for (const control of switches) {
      const own = control.getBoundingClientRect()
      const parts = [...control.querySelectorAll<HTMLElement>('*')].map((el) => el.getBoundingClientRect())
      const left = Math.min(own.left, ...parts.map((box) => box.left))
      const right = Math.max(own.right, ...parts.map((box) => box.right))
      if (own.left - left > 1 || right - own.right > 1) problems.push(`squeezed: ${control.textContent?.trim()}`)
      const seen = clipped(control, { left, right, top: own.top, bottom: own.bottom })
      if (!seen) continue
      for (const text of texts) {
        if (control.contains(text) || text.contains(control)) continue
        const range = document.createRange()
        range.selectNodeContents(text)
        for (const raw of range.getClientRects()) {
          const box = clipped(text, raw)
          if (!box) continue
          const x = Math.min(seen.right, box.right) - Math.max(seen.left, box.left)
          const y = Math.min(seen.bottom, box.bottom) - Math.max(seen.top, box.top)
          if (x > 1 && y > 1) problems.push(`over text: ${text.textContent?.trim().slice(0, 30)}`)
        }
      }
    }
    return { count: switches.length, problems }
  })
}

for (const width of [1146, 768, 390]) {
  test(`dialog switches never cover their text at ${width}px`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the widths are set here')
    await prepare(page, 'light', true, 'admin', 'zh')
    await page.setViewportSize({ width, height: 900 })
    // The create-group dialog and the edit-user dialog both hold several switch rows.
    const dialogs = [
      ['/admin/groups', (p: Page) => p.locator('[data-ag-toolbar] .btn-primary').filter({ hasText: '创建分组' }).first()],
      // Rows become cards on narrow screens, so the first visible 编辑 wherever the list puts it.
      ['/admin/users', (p: Page) => p.getByRole('button', { name: '编辑', exact: true }).locator('visible=true').first()],
    ] as const
    for (const [path, opener] of dialogs) {
      await page.goto(path, { waitUntil: 'networkidle' })
      await opener(page).click()
      const dialog = page.locator('[role="dialog"]').last()
      await expect(dialog).toBeVisible()
      // A long dialog stands in views: walk them all. Turn every switch on, so the sections they reveal are checked too.
      const views = dialog.locator('.dialog-views-head [role="tab"]')
      let found = 0
      for (let view = 0; view < Math.max(1, await views.count()); view++) {
        if (await views.count()) await views.nth(view).click()
        for (let i = 0; i < 12; i++) {
          const off = dialog.locator('.ag-switch[aria-checked="false"]:visible').first()
          if (!(await off.count())) break
          await off.click()
        }
        const report = await switchReport(page)
        found += report.count
        expect(report.problems, `${path} at ${width}px, view ${view + 1}`).toEqual([])
      }
      expect(found, `${path}: switches found`).toBeGreaterThan(0)
      await page.keyboard.press('Escape')
    }
  })
}

// The hint stood under the title until December 2026; now it stands between the title and the switch, and under both on a phone. What must hold is the same: one line for
// title and switch, and a hint that is read in full and covers nothing, neither in its own row nor in the next one.
for (const width of [1146, 390]) {
  test(`a setting row keeps its title and switch on one line and its hint beside or under them at ${width}px`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the widths are set here')
    await prepare(page, 'light', true, 'admin', 'zh')
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/admin/groups', { waitUntil: 'networkidle' })
    await page.locator('[data-ag-toolbar] .btn-primary').filter({ hasText: '创建分组' }).click()
    const dialog = page.locator('[role="dialog"]').last()
    const row = dialog.locator('.ag-setting', { hasText: '专属分组' }).first()
    const title = row.locator('label')
    const control = row.locator('.ag-switch')
    await expect(row).toHaveCSS('display', 'grid')
    const hint = row.locator('.input-hint')
    await expect(hint).toHaveCSS('opacity', '0')
    await control.hover()
    await expect(hint).toHaveCSS('opacity', '1')
    const [titleBox, switchBox, hintBox, rowBox] = await Promise.all([title, control, hint, row].map(async (part) => (await part.boundingBox())!))
    expect(Math.abs((titleBox.y + titleBox.height / 2) - (switchBox.y + switchBox.height / 2))).toBeLessThanOrEqual(6)
    // Inside its own row, so it never lies over the next one.
    expect(hintBox.y).toBeGreaterThanOrEqual(rowBox.y - 1)
    expect(hintBox.y + hintBox.height).toBeLessThanOrEqual(rowBox.y + rowBox.height + 1)
    if (width >= 768) {
      expect(hintBox.x).toBeGreaterThanOrEqual(titleBox.x + titleBox.width)
      expect(hintBox.x + hintBox.width).toBeLessThanOrEqual(switchBox.x)
    } else {
      expect(hintBox.y).toBeGreaterThanOrEqual(switchBox.y + switchBox.height - 1)
      expect(hintBox.x).toBeLessThanOrEqual(titleBox.x + 1)
    }
    expect(await hint.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1)).toBe(true)
  })
}

// The owner's own example is 模型白名单: the hint of a switch in a title lay over the list that the switch had just opened. It is said in the title's
// place now, inside its own band.
test('the hint of a switch in a title stays inside its band', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the width is set here')
  await prepare(page, 'light', true, 'admin', 'zh')
  await page.setViewportSize({ width: 1146, height: 900 })
  await page.goto('/admin/groups', { waitUntil: 'networkidle' })
  await page.locator('[data-ag-toolbar] .btn-primary').filter({ hasText: '创建分组' }).click()
  const dialog = page.locator('[role="dialog"]').last()
  const views = dialog.locator('.dialog-views-head [role="tab"]')
  await expect(views).toHaveCount(4)
  const names: string[] = []
  for (let view = 0; view < 4; view++) {
    await views.nth(view).click()
    const bands = dialog.locator('.ag-title-card:has(> .input-hint):has(.ag-switch):visible')
    for (let i = 0; i < await bands.count(); i++) {
      const band = bands.nth(i), control = band.locator('.ag-switch'), hint = band.locator('> .input-hint')
      for (const turn of ['as it stands', 'after a press']) {
        if (turn === 'after a press') await control.click()
        await control.hover()
        await expect(hint).toHaveCSS('opacity', '1')
        const [bandBox, switchBox] = [(await band.boundingBox())!, (await control.boundingBox())!]
        const words = await hint.evaluate((el) => { const range = document.createRange(); range.selectNodeContents(el); const box = range.getBoundingClientRect(); return { top: box.top, bottom: box.bottom, right: box.right } })
        const name = `${await band.locator('h3').textContent()}, ${turn}`
        expect(words.top, name).toBeGreaterThanOrEqual(bandBox.y - 1)
        expect(words.bottom, name).toBeLessThanOrEqual(bandBox.y + bandBox.height + 1)
        expect(words.right, name).toBeLessThanOrEqual(switchBox.x)
      }
      names.push((await band.locator('h3').textContent()) ?? '')
      await page.mouse.move(2, 2)
    }
  }
  expect(names).toContain('模型白名单')
})

// On a phone a hint opens as a line of its own. For an hour on 23 December 2026 it took an 80px column in the title of a part,
// on the ink between the rooms: the dialog turned black and nothing could be read. The whole width, and words that stand out.
test('the hint of a part of a dialog opens across it on a phone and can be read', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the width is set here')
  await prepare(page, 'light', true, 'admin', 'zh')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/admin/groups', { waitUntil: 'networkidle' })
  await page.locator('[data-ag-toolbar] .btn-primary').filter({ hasText: '创建分组' }).click()
  const dialog = page.locator('[role="dialog"]').last()
  const views = dialog.locator('.dialog-views-head [role="tab"]')
  await expect(views).toHaveCount(4)
  let found = 0
  for (let view = 0; view < 4; view++) {
    await views.nth(view).click()
    const parts = dialog.locator(':is(.ag-title-card, .group-sources):has(> .input-hint):visible')
    for (let i = 0; i < await parts.count(); i++) {
      const hint = parts.nth(i).locator('> .input-hint')
      await parts.nth(i).hover({ position: { x: 12, y: 12 } })
      await expect(hint).toHaveCSS('opacity', '1')
      const read = await hint.evaluate((el) => {
        const light = (color: string) => { const [r, g, b, alpha = 1] = color.match(/[\d.]+/g)!.map(Number); return { alpha, value: (r * 0.299 + g * 0.587 + b * 0.114) * (color.includes('srgb') ? 255 : 1) } }
        let ground: Element = el
        while (ground.parentElement && light(getComputedStyle(ground).backgroundColor).alpha < 0.5) ground = ground.parentElement
        return {
          text: el.textContent?.trim().slice(0, 20),
          short: el.parentElement!.getBoundingClientRect().width - el.getBoundingClientRect().width,
          contrast: Math.abs(light(getComputedStyle(el).color).value - light(getComputedStyle(ground).backgroundColor).value),
        }
      })
      expect(read.short, `${read.text}: width`).toBeLessThanOrEqual(2)
      expect(read.contrast, `${read.text}: contrast`).toBeGreaterThan(90)
      found++
    }
  }
  expect(found).toBeGreaterThan(2)
})
