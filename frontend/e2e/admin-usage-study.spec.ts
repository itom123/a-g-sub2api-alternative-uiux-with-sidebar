import { expect, test } from '@playwright/test'
import { prepare } from './fixtures'

// Admin usage study (owner, 7 December 2026: "clearly visually seeing which model and by whom is being used and at what
// speed. Diagrams preferred."): one heading, linked Models / Users, a shared speed axis with sample counts, missing
// speeds shown as missing, and a drill-down that scopes the records to the same model and user. Synthetic data only.
for (const width of [320, 390, 1440]) {
  test(`usage study links models, users and speed at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await prepare(page, 'light', true, 'admin', 'en')
    await page.goto('/admin/usage', { waitUntil: 'networkidle' })
    const study = page.getByTestId('usage-study')
    // The page opens on it: requests over time, then who and what, then how fast.
    await expect(study).toHaveAccessibleName('Models, users and speed')
    await expect(study.getByRole('heading')).toHaveText(['Requests over time', 'Usage breakdown', 'Output speed', 'studio-alpha'])
    await expect(page.getByTestId('usage-study-focus')).toHaveText('Users of fixture-model-alpha')
    // The unrated user reads as missing, not as zero speed.
    await expect(study.getByTestId('usage-study-speeds').locator('li').last()).toContainText('no rated requests')

    await page.getByTestId('usage-study-pivot').click()
    await page.getByRole('option', { name: 'Users' }).click()
    await page.getByTestId('usage-study-pick-u:101').click()
    await expect(page.getByTestId('usage-study-focus')).toHaveText('Models used by kai.wen')
    await expect(study.getByTestId('usage-study-speed-name')).toHaveText(['fixture-model-gamma-with-a-long-name', 'fixture-model-beta', 'fixture-model-alpha'])

    // Both choices of the breakdown stand on one line, and the page never scrolls sideways.
    const choices = await study.locator('[data-testid="usage-study-pivot"], [data-testid="usage-study-measure"]').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)))
    expect(choices).toHaveLength(2)
    expect(new Set(choices).size).toBe(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)

    await study.getByTestId('usage-study-speeds').locator('button').nth(1).click()
    const listing = page.waitForRequest((request) => request.url().includes('/api/v1/admin/usage?') && request.url().includes('user_id=101') && request.url().includes('model=fixture-model-beta'))
    await page.getByTestId('usage-study-drill').click()
    await listing
  })
}
