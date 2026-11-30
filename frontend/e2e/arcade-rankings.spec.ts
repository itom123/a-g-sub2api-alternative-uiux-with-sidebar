import { test, expect } from '@playwright/test'
import { prepare } from './fixtures'

test('home keeps the game available and recovers after invalid rankings', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await prepare(page, 'light', false)
  await page.route('**/api/v1/arcade/rankings*', route =>
    route.fulfill({ json: { code: 0, data: { items: [], total: 0 } } }), { times: 1 })

  await page.goto('/home')
  await expect(page.getByText('Scores unavailable. Use refresh to try again.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Login', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Refresh rankings' }).click()
  await expect(page.getByText('The board is open. Finish a run to set the first score.')).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Your public name' })).toBeEnabled()
  expect(errors).toEqual([])
})
