import { expect, test, type Page, type Route } from '@playwright/test'
import { prepare, response } from './fixtures'
import { gotoPortal } from './page-readiness'

// A request that is mapped to another model stood under the name that was asked for, so the model that answered it looked unused.

type Source = 'requested' | 'upstream' | 'mapping'
const row = (model: string, requests: number, tokens = requests * 40_000) => ({ model, requests, input_tokens: tokens * 0.1, output_tokens: tokens * 0.2, cache_creation_tokens: 0, cache_read_tokens: tokens * 0.7, total_tokens: tokens, cost: requests / 100, actual_cost: requests / 120, account_cost: requests / 110 })
const lists: Record<Source, ReturnType<typeof row>[]> = {
  requested: [row('other-model', 1260), row('asked-model', 620), row('served-model', 1)],
  upstream: [row('served-model', 1340), row('other-model', 530), row('asked-model', 11)],
  mapping: [row('other-model -> served-model', 1190), row('asked-model -> served-model', 609), row('other-model -> other-model', 530), row('asked-model -> asked-model', 11), row('served-model -> served-model', 1)],
}
const ok = (data: unknown) => ({ json: { code: 0, message: 'success', data } })
const sourceOf = (route: Route) => (new URL(route.request().url()).searchParams.get('model_source') ?? 'requested') as Source

async function serve(page: Page) {
  const snapshot = response('/admin/dashboard/snapshot-v2') as Record<string, unknown>
  await page.route((url) => url.pathname === '/api/v1/admin/dashboard/snapshot-v2', (route) => route.fulfill(ok({ ...snapshot, models: lists[sourceOf(route)] })))
  await page.route((url) => url.pathname === '/api/v1/admin/dashboard/models', (route) => route.fulfill(ok({ models: lists[sourceOf(route)], start_date: '', end_date: '' })))
}

for (const locale of ['zh', 'en'] as const) {
  test(`the dashboard counts by the model that answered, and can show the name that was asked for · ${locale}`, async ({ page }, info) => {
    await prepare(page, 'light', true, 'admin', locale)
    await serve(page)
    await gotoPortal(page, '/admin/dashboard')
    const table = page.getByTestId('dashboard-model-distribution'), choice = table.getByTestId('model-source')
    await table.scrollIntoViewIfNeeded()
    await expect(choice).toHaveAttribute('data-value', 'upstream')
    await expect(table).toContainText('1,340')

    for (const width of info.project.name === 'phone' ? [320, 390, 768] : [1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      for (const [index, source] of (['requested', 'mapping', 'upstream'] as const).entries()) {
        const before = await table.locator('.ag-title-card').boundingBox()
        await choice.getByRole('button').or(choice.getByRole('combobox')).first().click()
        await page.getByRole('option').nth({ requested: 0, upstream: 1, mapping: 2 }[source]).click()
        await expect(choice, `${width}px ${source}`).toHaveAttribute('data-value', source)
        await expect(table, `${width}px ${source}`).toContainText(lists[source][0]!.requests.toLocaleString())
        // The chosen words stand whole on one line, and the heading does not move.
        const words = await choice.evaluate((control) => [...control.querySelectorAll('span')].filter((one) => one.checkVisibility() && one.textContent?.trim() && !one.children.length).map((one) => ({ text: one.textContent!.trim(), cut: one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).display !== 'inline', lines: Math.round(one.getBoundingClientRect().height / parseFloat(getComputedStyle(one).lineHeight)) })))
        expect(words.filter((one) => one.cut || one.lines > 1), `${width}px ${source}`).toEqual([])
        const after = await table.locator('.ag-title-card').boundingBox()
        expect(Math.abs(after!.height - before!.height), `${width}px ${index}`).toBeLessThanOrEqual(1)
      }
    }
  })
}
