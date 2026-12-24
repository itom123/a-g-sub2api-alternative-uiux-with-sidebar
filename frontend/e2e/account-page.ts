import { expect, type Locator, type Page } from '@playwright/test'

/** The detail of the account page: one of four views stands under the twins, the keys at first. */
export async function openView(page: Page, view: 'keys' | 'tokens' | 'platforms' | 'activity') {
  const tab = page.locator(`#account-tab-${view}`)
  await tab.click()
  await expect(tab).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator(`#account-panel-${view}`)).toBeVisible()
}

/** The open list of a Select. The browser's own lists on the page (the sort of the keys) have options too. */
export const list = (page: Page) => page.locator('.select-dropdown-portal').getByRole('option')

/** Takes one offer of a Select by its word. */
export async function choose(page: Page, trigger: Locator, name: string) {
  await trigger.click()
  await list(page).and(page.getByRole('option', { name, exact: true })).click()
  await expect(trigger).toContainText(name)
}

/** How many offers a Select makes; it is closed again. */
export async function offers(page: Page, trigger: Locator) {
  await trigger.click()
  const options = list(page)
  await expect(options.first()).toBeVisible()
  const count = await options.count()
  await page.keyboard.press('Escape')
  await expect(options).toHaveCount(0)
  return count
}
