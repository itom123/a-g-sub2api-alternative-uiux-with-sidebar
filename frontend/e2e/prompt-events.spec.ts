import { expect, test } from '@playwright/test'
import type { PromptAuditEvent } from '../src/features/prompt-audit/types'
import { prepare } from './fixtures'
import { gotoPortal } from './page-readiness'

const path = '/api/v1/admin/prompt-audit/events'
const label = 'studio.' + 'x'.repeat(56)
const long = 'audit-' + 't'.repeat(220)
const event: PromptAuditEvent = {
  id: 45, job_id: 7, decision: 'flag', risk_level: 'medium', action: 'Warn',
  categories: ['pii'], matched_scanners: ['pii'], scanner_scores: {}, scanner_evidence: {},
  scanner_backend: long, scanner_version: 'v3', guard_endpoint_id: long, policy_id: long,
  policy_version: 2, config_version: 5, chunk_total: 1, latency_ms: 114,
  issue_summaries: [], created_at: '2026-11-01T12:00:00Z',
  snapshot: {
    request_id: long, user_id: 3, username: label, user_email: label + '@example.invalid',
    api_key_id: 86, api_key_name: 'Production studio', group_name: label,
    provider: 'openai', endpoint: '/v1/chat/completions', protocol: 'openai_chat',
    model: 'demo-model', prompt_hash: 'f'.repeat(64), redacted_preview: 'Contact [redacted]',
    full_prompt: '', prompt_length: long.length, message_count: 1, stage: 'http',
  },
}

for (const locale of ['en', 'zh'] as const) {
  test('audit events retain selection and show the full prompt only in the dialog in ' + locale, async ({ page }, info) => {
    const zh = locale === 'zh'
    const phone = info.project.name === 'phone'
    await page.setViewportSize({ width: phone ? 320 : 1440, height: phone ? 640 : 950 })
    await prepare(page, zh ? 'dark' : 'light', true, 'admin', locale)
    await page.route(url => url.pathname === path, route => route.fulfill({
      json: { code: 0, data: { items: [event], page: 1, page_size: 20, pages: 1, total: 1 } },
    }))
    let requests = 0
    await page.route(url => url.pathname === path + '/45', route => {
      requests++
      return route.fulfill({ json: { code: 0, data: { ...event, snapshot: { ...event.snapshot, full_prompt: long } } } })
    })
    await gotoPortal(page, '/admin/prompt-audit')
    const list = page.locator('.event-list')
    await expect(list.getByText(event.snapshot.user_email, { exact: true })).toBeVisible()
    await expect(list).toContainText('Contact [redacted]')
    await expect(list).not.toContainText(long)
    expect(requests).toBe(0)
    const selection = list.getByRole('checkbox', { name: zh ? '选择事件 45' : 'Select event 45' })
    await selection.check()
    const actions = list.getByTestId('row-actions')
    await expect(actions.getByRole('button', { name: zh ? '删除' : 'Delete' })).toBeVisible()
    for (const width of phone ? [390, 568, 320] : [768, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 844 })
      await expect(list.locator(width < 1440 ? '.data-card' : 'table')).toBeVisible()
      await expect(selection).toBeChecked()
      const issues = await list.evaluate(async el => {
        await document.fonts.ready
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        return [el, ...el.querySelectorAll('.table-wrapper,.data-card,td,.event-identity,button,dd,dd > span')].filter(node =>
          node.clientWidth > 0 && node.scrollWidth > node.clientWidth + 1
        ).map(node => node.className + ' ' + node.textContent?.slice(0, 18))
      })
      expect(issues, String(width)).toEqual([])
    }
    await actions.getByRole('button', { name: zh ? '查看' : 'View' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.locator('[data-test="summary-prompt-full"]')).toHaveText(long)
    expect(requests).toBe(1)
    const tabs = dialog.getByRole('tab')
    await tabs.first().focus()
    for (let index = 0; index < 3; index++) {
      if (index) await page.keyboard.press('ArrowRight')
      await expect(tabs.nth(index)).toHaveAttribute('aria-selected', 'true')
      await expect(dialog.locator('[role="tabpanel"]')).toHaveCount(1)
      await expect(dialog.locator('[data-test="summary-prompt-full"], [data-test="risk-prompt-full"]')).toHaveCount(index < 2 ? 1 : 0)
      const overflow = await dialog.evaluate(el => {
        const fields = el.querySelectorAll('.modal-body,[role="tabpanel"],[role="tab"],[data-test="event-detail-tab-panel"],dd,pre')
        return [...fields].filter(node => node.clientWidth > 0 && node.scrollWidth > node.clientWidth + 1).map(node => node.tagName)
      })
      expect(overflow).toEqual([])
    }
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(selection).toBeChecked()
    await expect(page.getByText(long, { exact: true })).toHaveCount(0)
  })
}
