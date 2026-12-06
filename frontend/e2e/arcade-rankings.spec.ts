import { test, expect, type Locator } from '@playwright/test'
import { prepare, settings } from './fixtures'

async function expectCentredOnMaze(button: Locator, canvas: Locator) {
  await expect(button).toBeEnabled()
  const action = (await button.boundingBox())!
  const maze = (await canvas.boundingBox())!
  expect(Math.abs(action.x + action.width / 2 - maze.x - maze.width / 2)).toBeLessThan(1)
  expect(Math.abs(action.y + action.height / 2 - maze.y - maze.height / 2)).toBeLessThan(1)
}

for (const theme of ['light', 'dark'] as const) {
  test(`maze centres its play, resume and replay buttons in ${theme} mode`, async ({ page }) => {
    await prepare(page, theme, false)
    await page.addInitScript(() => {
      if (window.__APP_CONFIG__) window.__APP_CONFIG__.compact_home_enabled = false
    })
    await page.route('**/api/v1/settings/public*', route => route.fulfill({ json: { code: 0, data: { ...settings, compact_home_enabled: false } } }))
    await page.route('**/api/v1/arcade/runs', route => route.fulfill({ json: { code: 0, data: { run: 'test-run' } } }))
    await page.route('**/api/v1/arcade/scores', route => route.fulfill({ json: { code: 0, data: {} } }))
    await page.goto('/home')
    await expect(page.locator('.ag-landing')).toBeVisible()

    const board = page.getByRole('region', { name: 'Pac-Man maze', exact: true })
    const canvas = board.locator('canvas')
    const action = (name: string) => board.getByRole('button', { name, exact: true })
    const play = action('Play')
    await expectCentredOnMaze(play, canvas)
    await expect(play).toHaveCSS('color', 'rgb(0, 0, 0)')
    // Paper is white.
    await expect(play).toHaveCSS('background-color', 'rgb(255, 255, 255)')
    const viewport = page.viewportSize()!
    const width = (await canvas.boundingBox())!.width
    expect(width).toBeGreaterThan(viewport.width * (viewport.width < 740 ? 0.92 : 0.68))
    expect((await page.getByRole('heading', { level: 1, name: 'Pac-Man maze' }).boundingBox())!.height).toBeLessThanOrEqual(1)

    await play.press('Enter')
    await expect(board).toBeFocused()
    await expect(page.locator('.score-strip strong')).not.toHaveText('00000')
    await board.press('Space')
    await expectCentredOnMaze(action('Resume'), canvas)
    await action('Resume').press('Space')
    await expect(board).toBeFocused()
    await board.press('Escape')
    await page.getByRole('button', { name: 'Finish & post score' }).click()
    const replay = action('Play again')
    await expectCentredOnMaze(replay, canvas)
    await replay.click()
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  })
}

test('home keeps the game available and recovers after invalid rankings', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await prepare(page, 'light', false)
  await page.route('**/api/v1/arcade/rankings*', route =>
    route.fulfill({ json: { code: 0, data: { items: [], total: 0 } } }), { times: 1 })

  await page.goto('/home')
  await expect(page.getByText('Scores unavailable. Use refresh to try again.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Login', exact: true })).toBeVisible()
  await expectCentredOnMaze(page.getByRole('button', { name: 'Play', exact: true }), page.locator('canvas'))
  await page.getByRole('button', { name: 'Refresh rankings' }).click()
  await expect(page.getByText('The board is open. Finish a run to set the first score.')).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Your public name' })).toBeEnabled()
  expect(errors).toEqual([])
})
