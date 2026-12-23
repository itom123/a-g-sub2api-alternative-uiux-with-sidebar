import { expect, test } from '@playwright/test'
import { prepare } from './fixtures'
import { glyphContrast } from './glyphContrast'
import { gotoPortal } from './page-readiness'

for (const locale of ['en', 'zh'] as const) {
  test('custom guide contents and code remain usable · ' + locale, async ({ page }, info) => {
    const phone = info.project.name === 'phone'
    const zh = locale === 'zh'
    const contents = zh ? '目录' : 'Contents'
    const title = zh ? '使用说明' : 'Reference'
    const entry = zh ? '配置与测试' : 'Setup & testing'
    const code = 'AG_DEMO=' + '1234'.repeat(26)
    const body = [
      '# ' + title, '~~~text\n' + code + '\n~~~', '## ' + entry, 'Text\n\n'.repeat(25),
    ].join('\n\n')
    await page.setViewportSize({ width: phone ? 320 : 1440, height: 800 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await prepare(page, zh ? 'dark' : 'light', true, 'user', locale)
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async (text: string) => { document.body.dataset.clipboard = text } },
      })
    })
    await page.route(url => url.pathname === '/api/v1/pages/theme-example',
      route => route.fulfill({ contentType: 'text/markdown', body }))
    await gotoPortal(page, '/custom/theme-example')
    const toggle = page.getByRole('button', { name: contents, exact: true })
    const sidebar = page.getByRole('complementary', { name: contents })
    const copy = page.locator('.markdown-code-row .copy-btn')
    await expect(copy).toHaveText(zh ? '复制' : 'Copy')
    await expect(copy).toBeInViewport()
    if (phone) {
      await expect(toggle).toBeInViewport()
      await toggle.tap()
    }
    await expect(sidebar).toBeVisible()
    await expect(sidebar.locator('[aria-current=location]')).toHaveText(title)
    await expect.poll(() => glyphContrast(page, { scope: '.toc-sidebar, .markdown-code-row' })).toEqual([])
    await sidebar.getByRole('link', { name: entry }).press('Escape')
    await expect(toggle).toBeFocused()
    await toggle.press('Enter')
    await expect(sidebar.getByRole('button')).toBeFocused()
    await sidebar.getByRole('link', { name: entry }).press('Enter')
    await expect(page.getByRole('heading', { name: entry })).toBeFocused()
    if (phone) await expect(toggle).toBeVisible()
    else await expect(sidebar.locator('[aria-current=location]')).toHaveText(entry)
    await copy.scrollIntoViewIfNeeded()
    if (phone) await copy.tap()
    else await copy.press('Enter')
    await expect(page.locator('body')).toHaveAttribute('data-clipboard', code + '\n')
    await expect(copy).toHaveText(zh ? '已复制' : 'Copied')
    await expect.poll(() => page.locator('.markdown-page-content').evaluate(el => {
      const pre = el.querySelector('pre')!
      const copy = el.querySelector('.copy-btn')!
      return el.clientWidth === el.scrollWidth && pre.getBoundingClientRect().right <= copy.getBoundingClientRect().left
    })).toBe(true)
  })
}
