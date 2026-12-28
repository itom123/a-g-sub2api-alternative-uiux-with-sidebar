import { createHash } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { keys, keySetupAction, prepare } from './fixtures'

test('regenerate once, copy the replacement, then use it in both client setup flows', async ({ page }, info) => {
  if (info.project.name === 'phone') await page.setViewportSize({ width: 320, height: 568 })
  await prepare(page, 'dark', true, 'user', 'en', [], {}, { api_base_url: 'https://gateway.example.invalid' })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { window.name = text } } })
    window.open = (url) => { window.name = String(url); return null }
  })
  const row = { ...keys[0]! }
  const replacement = 'fixture-regenerated-9876'
  let rotations = 0
  await page.route('**/api/v1/keys**', route => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path === '/api/v1/keys/1/refresh') {
      rotations++
      expect(request.method()).toBe('POST')
      expect(request.postDataJSON()).toEqual({ expected_api_key_hash: createHash('sha256').update(row.key).digest('hex') })
      row.key = replacement
      return route.fulfill({ json: { code: 0, data: { id: row.id, key: row.key, updated_at: row.updated_at } } })
    }
    const data = path === '/api/v1/keys/1' ? row : { items: [row], total: 1, pages: 1, page: 1, page_size: 20 }
    return route.fulfill({ json: { code: 0, data } })
  })
  await page.route('**/v1/models*', route => {
    expect(route.request().headers().authorization).toBe('Bearer ' + replacement)
    const manifest = new URL(route.request().url()).searchParams.get('format') === 'codex'
    return route.fulfill({ json: manifest ? { models: [] } : { data: [{ id: 'gpt-test' }] } })
  })
  await page.goto('/keys')
  const manage = page.getByTestId('key-manage-menu').or(page.getByTestId('row-actions-more')).first()
  await manage.click()
  const refresh = page.getByTestId('key-refresh')
  await expect(refresh).toContainText('Revokes the current key immediately')
  await expect(refresh).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: info.outputPath('regenerate-menu.png'), scale: 'css' })
  await refresh.click()
  await expect(page.locator('.masked-key code')).toHaveText('fixtur...9876')
  await expect(page.locator('body')).not.toContainText(replacement)
  await page.locator('.masked-key button').click()
  await expect.poll(() => page.evaluate(() => window.name)).toBe(replacement)
  await (await keySetupAction(page, 'WorkBuddy Setup')).click()
  const guide = page.getByRole('dialog', { name: 'WorkBuddy Setup' })
  await expect(guide.getByRole('combobox', { name: 'Model ID' })).toHaveValue('gpt-test')
  await expect(guide).toContainText('fixtur...9876')
  await guide.getByRole('button', { name: 'Copy API URL' }).click()
  await expect.poll(() => page.evaluate(() => window.name)).toBe('https://gateway.example.invalid/v1/chat/completions')
  await guide.getByRole('button', { name: 'Copy API key' }).click()
  await expect.poll(() => page.evaluate(() => window.name)).toBe(replacement)
  await page.keyboard.press('Escape')
  await (await keySetupAction(page, /Import to CCS/)).click()
  await expect(page.getByTestId('ccs-preview')).toContainText('https://gateway.example.invalid/v1')
  await page.getByTestId('ccs-submit').click()
  await expect.poll(() => page.evaluate(() => window.name)).toMatch(/^ccswitch:/)
  const link = new URL(await page.evaluate(() => window.name))
  expect(link.searchParams.get('apiKey')).toBe(replacement)
  expect(rotations).toBe(1)
})

test('the four key form switches fit and reveal only their own fields', async ({ page }, info) => {
  if (info.project.name === 'phone') await page.setViewportSize({ width: 320, height: 568 })
  await prepare(page, 'light', true, 'user', 'zh')
  await page.goto('/keys')
  await page.getByTestId('keys-create-btn').click()
  const form = page.locator('#key-form')
  const sections = form.locator('.ag-key-option')
  await expect(sections).toHaveCount(4)
  for (const section of await sections.all()) {
    const toggle = section.getByRole('switch')
    const fields = section.locator('input, textarea').first()
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
    await expect(fields).toBeVisible()
    await expect(form.locator('[aria-checked="true"][role="switch"]')).toHaveCount(1)
    await expect.poll(() => form.evaluate(el => {
      const body = el.closest('.modal-body')!
      const bounds = body.getBoundingClientRect()
      const descendantsFit = Array.from(el.querySelectorAll<HTMLElement>('*')).every(child => {
        const childBounds = child.getBoundingClientRect()
        return childBounds.left >= bounds.left - 1 && childBounds.right <= bounds.right + 1
      })
      return body.scrollWidth <= body.clientWidth + 1 && descendantsFit
    })).toBe(true)
    await toggle.press('Space')
    await expect(fields).toBeHidden()
  }
})
