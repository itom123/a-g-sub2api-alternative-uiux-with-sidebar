// Check marks (ag-system.css §25; owner, 7 December 2026: every 勾选 a true square, never the browser's rounded box).
// Measured in the browser: every native box, custom box and menu box is 16 × 16 (one module) with square corners; ticked, mixed and
// disabled states draw; Space and clicks still toggle; the native hit area reaches 25px without moving the box.
import { test, expect } from '@playwright/test'
import { prepare } from './fixtures'
import { audit } from './audit'

for (const theme of ['light', 'dark'] as const) {
  test(`${theme} check marks are true squares in every state`, async ({ page }, info) => {
    await prepare(page, theme, false)
    await page.goto('/e2e/controls.html', { waitUntil: 'networkidle' })
    const marks = page.getByTestId('check-marks')
    await marks.scrollIntoViewIfNeeded()
    const geometry = await marks.evaluate((root) => {
      const read = (element: Element, pseudo?: string) => {
        const style = getComputedStyle(element, pseudo)
        const box = pseudo ? { width: parseFloat(style.width), height: parseFloat(style.height) } : element.getBoundingClientRect()
        return { width: Math.round(box.width * 100) / 100, height: Math.round(box.height * 100) / 100, radius: style.borderTopLeftRadius, appearance: style.appearance, image: style.backgroundImage.slice(0, 26) }
      }
      return {
        native: [...root.querySelectorAll('input[type="checkbox"]')].map((input) => ({ state: (input as HTMLElement).dataset.check, ...read(input) })),
        custom: [...root.querySelectorAll('.ag-check')].map((check) => read(check)),
        menu: [...root.querySelectorAll('[role="menuitemcheckbox"]')].map((item) => ({ checked: item.getAttribute('aria-checked'), ...read(item, '::before') })),
      }
    })
    for (const box of [...geometry.native, ...geometry.custom, ...geometry.menu]) {
      expect(box.width).toBe(16)
      expect(box.height).toBe(16)
      expect(box.radius).toBe('0px')
    }
    for (const box of geometry.native) expect(box.appearance).toBe('none')
    const state = Object.fromEntries(geometry.native.map((box) => [box.state, box.image]))
    expect(state.checked).toContain('data:image/svg+xml')
    expect(state.mixed).toContain('data:image/svg+xml')
    expect(state.unchecked).toBe('none')
    expect(geometry.menu.find((item) => item.checked === 'true')!.image).toContain('data:image/svg+xml')
    expect(geometry.menu.find((item) => item.checked === 'false')!.image).toBe('none')
    // Keyboard and pointer still toggle the native box.
    const box = page.locator('[data-check="unchecked"]')
    await box.focus()
    await page.keyboard.press('Space')
    await expect(box).toBeChecked()
    await box.click()
    await expect(box).not.toBeChecked()
    // A box with no label: a press 4px outside its square (inside its 25px target) still toggles it.
    const bare = page.locator('[data-check="bare"]')
    const rect = (await bare.boundingBox())!
    await page.mouse.click(rect.x - 4, rect.y + rect.height / 2)
    await expect(bare).toBeChecked()
    // A chart key's series switch as checkboxes.
    const key = marks.getByRole('checkbox', { name: /Output/ })
    await key.click()
    await expect(key).toHaveAttribute('aria-checked', 'false')
    await audit(page, info, `check-marks-${theme}`)
  })
}
