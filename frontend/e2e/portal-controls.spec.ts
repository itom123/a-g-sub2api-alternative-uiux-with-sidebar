import { test, expect } from '@playwright/test'
import { prepare, glaudState } from './fixtures'
import { audit } from './audit'

for (const theme of ['light', 'dark'] as const) {
  for (const width of [320, 390, 768, 1024, 1440]) {
    test(`${theme} shared controls at ${width}px`, async ({ page }, info) => {
      test.skip(!!process.env.PORTAL_BASE_URL && process.env.PORTAL_UI_ACCEPTANCE !== '1', 'The component fixture is available only on the local test server.')
      await page.setViewportSize({ width, height: 900 })
      await prepare(page, theme, false)
      await page.goto('/e2e/controls.html', { waitUntil: 'networkidle' })
      await expect(page.getByRole('heading', { name: 'Shared controls' })).toBeVisible()
      expect(await page.locator('.btn-primary > span').evaluate(el => getComputedStyle(el).color)).toBe(theme === 'dark' ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)')
      expect(await page.locator('.btn-primary > span').evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
      await page.getByRole('textbox', { name: 'Name', exact: true }).focus()
      expect(await page.locator('#name').evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe('none')
      await audit(page, info, 'controls')
      await page.getByRole('switch').click()
      await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'true')
      await page.getByRole('button', { name: 'Select option', exact: true }).click()
      await expect(page.getByRole('option', { name: 'First option' })).toHaveAttribute('aria-selected', 'true')
      await audit(page, info, 'selected-option')
      await page.getByRole('option', { name: 'Second option' }).click()
      // Rate pills nested in a selected group option must not keep a paper fill under inherited paper text.
      const groupTrigger = page.getByRole('button', { name: 'Group', exact: true })
      await groupTrigger.click()
      const ratePill = page.locator('.select-option-selected').getByText('0.25x')
      await expect(ratePill).toBeVisible()
      expect(await ratePill.evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
      await audit(page, info, 'selected-group-option')
      // Hover can move focus independently of selection. Deliberately start
      // there, then reopen with the keyboard and prove its starting state.
      const groupList = page.getByRole('listbox')
      const primaryGroup = groupList.getByRole('option', { name: /Primary group/ })
      const nextGroup = groupList.getByRole('option', { name: /Secondary group/ })
      await nextGroup.hover()
      await expect(nextGroup).toHaveClass(/select-option-focused/)
      // A hover does not establish which element receives keyboard events.
      await groupTrigger.focus()
      await expect(groupTrigger).toBeFocused()
      const groupSearch = groupList.locator('.select-search-input')
      await groupSearch.focus()
      await expect(groupSearch).toBeFocused()
      await groupSearch.press('Escape')
      await expect(groupList).toBeHidden()
      await expect(groupTrigger).toBeFocused()
      await page.mouse.move(0, 0)
      await groupTrigger.press('ArrowDown')
      await expect(groupList).toBeVisible()
      await expect(primaryGroup).toHaveAttribute('aria-selected', 'true')
      await expect(primaryGroup).toHaveClass(/select-option-focused/)
      await expect(groupSearch).toBeFocused()
      await groupSearch.press('ArrowDown')
      await expect(nextGroup).toHaveClass(/select-option-focused/)
      await expect(nextGroup).toHaveAttribute('aria-selected', 'false')
      const focusFrame = await nextGroup.evaluate(el => {
        const row = el.getBoundingClientRect()
        const panel = el.closest('.select-dropdown-portal')!
        const outer = panel.getBoundingClientRect()
        const rowStyle = getComputedStyle(el), panelStyle = getComputedStyle(panel)
        const extent = parseFloat(rowStyle.outlineWidth) + parseFloat(rowStyle.outlineOffset)
        return {
          outline: rowStyle.outlineStyle,
          leftGap: row.left - extent - outer.left - parseFloat(panelStyle.borderLeftWidth),
          rightGap: outer.right - parseFloat(panelStyle.borderRightWidth) - row.right - extent,
        }
      })
      await info.attach('focused-option-frame', { body: JSON.stringify(focusFrame), contentType: 'application/json' })
      await audit(page, info, 'focused-group-option')
      expect(focusFrame.outline).toBe('solid')
      expect(Math.min(focusFrame.leftGap, focusFrame.rightGap), 'Focused row keeps at least 4px of paper inside the menu frame').toBeGreaterThanOrEqual(4)
      await page.getByRole('option', { name: /Secondary group/ }).click()
      await page.locator('.date-picker-trigger').click()
      await audit(page, info, 'date-picker')
      await page.keyboard.press('Escape')
      await page.getByRole('heading', { name: 'Shared controls' }).click()
      await page.getByRole('button', { name: 'Help', exact: true }).click()
      await expect(page.locator('.ag-help-tooltip')).toBeVisible()
      await audit(page, info, 'tooltip')
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'Open dialog' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await audit(page, info, 'dialog')
      await page.getByRole('button', { name: 'Done', exact: true }).click()
      await expect(page.getByRole('dialog')).not.toBeVisible()
      await page.getByRole('button', { name: 'Open legacy dialog', exact: true }).click()
      expect(await page.getByTestId('legacy-scrim').evaluate(el => getComputedStyle(el).backgroundColor)).toMatch(/0\.8\)/)
      await audit(page, info, 'legacy-dialog')
      await page.getByRole('button', { name: 'Close legacy dialog', exact: true }).click()
      await page.getByRole('button', { name: 'Show notification', exact: true }).click()
      const toast = await page.locator('.toast-region').boundingBox()
      expect(toast!.x).toBeGreaterThanOrEqual(15)
      expect(toast!.x + toast!.width).toBeLessThanOrEqual(width - 15)
      await audit(page, info, 'notification')
      await page.getByRole('button', { name: 'Close notification', exact: true }).click()
    })
  }

  test(`${theme} mobile navigation backdrop`, async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await prepare(page, theme)
    await page.goto('/glaud', { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'Toggle menu', exact: true }).click()
    const backdrop = page.locator('.ag-modal-scrim')
    await expect(backdrop).toBeVisible()
    expect(await backdrop.evaluate(el => getComputedStyle(el).backgroundColor)).toMatch(/0\.8\)/)
    await audit(page, info, 'mobile-menu')
    await backdrop.click({ position: { x: 370, y: 300 } })
    await expect(backdrop).not.toBeVisible()
  })

  test(`${theme} Glaud request and error states`, async ({ page }, info) => {
    await prepare(page, theme)
    await page.route('**/api/v1/glaud/state*', route => route.fulfill({ json: { code: 0, data: { ...glaudState, access: 'none' } } }))
    await page.route('**/api/v1/glaud/request', route => route.fulfill({ status: 503, json: { code: 503, message: 'Please try again.' } }))
    await page.goto('/glaud', { waitUntil: 'networkidle' })
    await expect(page.getByRole('button', { name: 'Send request' })).toBeEnabled()
    await audit(page, info, 'glaud-request')
    await page.getByRole('button', { name: 'Send request' }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'Please try again.' })).toBeVisible()
    await audit(page, info, 'glaud-request-error')
  })
}
