import { expect, test } from '@playwright/test'
import type { PromptAuditRuntime } from '../src/features/prompt-audit/types'
import { prepare, response } from './fixtures'
import { gotoPortal } from './page-readiness'

for (const locale of ['en', 'zh'] as const) {
  test('prompt audit keeps service status and full readings in ' + locale, async ({ page }, testInfo) => {
    const zh = locale === 'zh'
    const routePath = '/admin/prompt-audit/runtime'
    const source = response(routePath) as PromptAuditRuntime
    const count = 7_899_876_543_211_234
    const endpoint = 'audit-' + 'az'.repeat(33)
    let requests = 0
    await prepare(page, zh ? 'dark' : 'light', true, 'admin', locale)
    await page.route(url => url.pathname === '/api/v1' + routePath, route => {
      requests += 1
      return route.fulfill({ json: { code: 0, data: {
        ...source, process_status: 'degraded', effective_mode: 'blocking',
        active_config_version: 123456789012, expected_config_version: 123456789013,
        redis_status: requests === 1 ? 'error' : 'reconnecting',
        guard_metrics: { ...source.guard_metrics, latency_p95_ms: 0, total: count },
        queue: { ...source.queue, done: count }, processed_total: count,
        last_error_message: 'db-' + '0'.repeat(50),
        endpoints: { [endpoint]: { ok: false, status: 'failed', latency_ms: 119 } },
      } } })
    })
    await gotoPortal(page, '/admin/prompt-audit')
    await page.locator('[data-test="tab-config"]').click()
    const panel = page.getByRole('region', { name: zh ? '运行概览' : 'Runtime overview' })
    await expect(panel).toContainText(zh ? '数据库 正常' : 'Database OK')
    await expect(panel).toContainText(zh ? 'Redis 错误' : 'Redis Error')
    await expect(panel).toContainText(endpoint)
    await expect(panel).toContainText('db-')
    await expect(panel.getByText('0 ms', { exact: true })).toBeVisible()
    const summary = panel.locator('summary')
    await summary.focus()
    await page.keyboard.press('Enter')
    await expect(panel.locator('details')).toHaveAttribute('open', '')
    await expect(panel.getByText(zh ? '等待重试' : 'Awaiting retry', { exact: true })).toBeVisible()
    await expect(panel.getByText('7,899,876,543,211,234', { exact: true })).toHaveCount(3)
    await expect(panel.locator('dd')).toHaveCount(24)
    for (const width of testInfo.project.name === 'phone' ? [320, 390, 640] : [768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 844 })
      const issues = await panel.evaluate(async (el) => {
        await document.fonts.ready
        const issues: string[] = []
        for (const node of [el, ...el.querySelectorAll('dl,dt,dd,li,li span,dd span,strong,p,summary')]) {
          if (node.scrollWidth > node.clientWidth + 1) issues.push('overflow ' + node.textContent?.slice(0, 32))
          if (node.matches('.reading-cell strong')) {
            const rect = node.getBoundingClientRect()
            const size = parseFloat(getComputedStyle(node).lineHeight)
            if (rect.height > size + 1) issues.push('wrap ' + node.textContent)
          }
        }
        return issues
      })
      expect(issues, String(width)).toEqual([])
    }
    await panel.getByRole('button', { name: zh ? '刷新运行状态' : 'Refresh runtime' }).click()
    await expect(panel).toContainText('Redis reconnecting')
    await expect(panel.locator('details')).toHaveAttribute('open', '')
    await summary.focus()
    await page.keyboard.press('Space')
    await expect(panel.getByText(zh ? '等待重试' : 'Awaiting retry', { exact: true })).toBeHidden()
  })
}
