import { gotoPortal } from './page-readiness'
import { expect, test } from '@playwright/test'
import { prepare } from './fixtures'
import { openView } from './account-page'

test('list keys keep complete series names beside their figures on a narrow enlarged-text page', async ({ page }, info) => {
  await prepare(page, 'light', true, 'admin', 'en')
  await page.setViewportSize({ width: 390, height: 900 })
  await gotoPortal(page, '/admin/dashboard')
  await page.addStyleTag({ content: '.ag-chart-key-name{font-size:18px!important;line-height:24px!important}' })
  const names = page.locator('.ag-chart-key[data-layout="list"] .ag-chart-key-name > span')
  await expect(names.first()).toBeVisible()
  await expect.poll(async () => names.evaluateAll(labels => labels.every(label => {
    const box = label.getBoundingClientRect()
    const range = document.createRange()
    range.selectNodeContents(label)
    const text = range.getBoundingClientRect()
    return text.bottom <= box.bottom + 1 && text.left >= box.left - 1 && text.right <= box.right + 1
  }))).toBe(true)
  await page.screenshot({ path: info.outputPath('admin-key-enlarged.png'), fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('customer keys separate token and money units and show whole names with enlarged fallback text', async ({ page }, info) => {
  await prepare(page, 'dark', true, 'user', 'en')
  await page.setViewportSize({ width: 390, height: 900 })
  await gotoPortal(page, '/dashboard')
  await openView(page, 'tokens')
  const readout = page.getByTestId('account-trend-readout')
  await expect(readout).toBeVisible()
  await page.addStyleTag({ content: '.ag-chart-key-name{font-family:Georgia,serif!important;font-size:20px!important;line-height:28px!important;letter-spacing:1px!important}' })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: info.outputPath('customer-key-font.png'), fullPage: true })
  // Tokens and money have a chart each: the key of the tokens names its four lines and no amount, and the chart of the
  // money draws one line, which its own heading names.
  await expect(readout.locator('.ag-chart-key')).toHaveCount(1)
  await expect(readout.getByRole('checkbox')).toHaveCount(4)
  await expect(readout).not.toContainText('¥')
  await expect(page.getByTestId('account-spending-trend').locator('.ag-chart-key, [role="checkbox"]')).toHaveCount(0)
  await expect(readout.locator('.ag-chart-key-name > span')).toHaveCount(4)
  await expect.poll(async () => readout.locator('.ag-chart-key-name > span').evaluateAll(labels => labels.every(label => {
    const box = label.getBoundingClientRect()
    const range = document.createRange()
    range.selectNodeContents(label)
    const text = range.getBoundingClientRect()
    return text.bottom <= box.bottom + 1 && text.left >= box.left - 1 && text.right <= box.right + 1
  }))).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})
