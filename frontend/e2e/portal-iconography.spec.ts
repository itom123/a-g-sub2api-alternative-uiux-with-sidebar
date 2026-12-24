import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { hasStoredHarnessOwner, mockHarnessOwner, prepare } from './fixtures'
import { rowActionRoutes } from './row-action-fixtures'
import { iconPaths } from '../src/components/icons/iconPaths'
import { labelIssues } from './field-labels'
import { trackPageReads } from './page-readiness'

// Include sibling tabs as well as visible sidebar destinations. Payment handoffs,
// public authentication and setup are not sidebar pages. Existing feature suites
// supply populated analytics/forecast states in addition to this route sweep.
const source = readFileSync(new URL('../src/router/index.ts', import.meta.url), 'utf8')
const routes = [...source.matchAll(/path: '([^']+)'([\s\S]*?)(?=\n {2}\{|\n\])/g)]
  .filter(([, path, block]) => block.includes('component:') && !path.includes(':')
    && !block.includes('requiresAuth: false') && !/payment|stripe|airwallex|^\/oauth\//.test(path))
  .map(([, path]) => path)
routes.push('/model-plaza', '/custom/theme-example')

async function reviewViewport(page: Page) {
  const width = Number(process.env.AG_UI_REVIEW_WIDTH)
  if (width > 0) await page.setViewportSize({ width, height: width > 639 ? 1920 : 844 })
}

async function settingsContracts(page: Page) {
  // These child settings have their own API contracts; the general list
  // fixture is deliberately not a valid response for either one.
  await page.route(url => url.pathname === '/api/v1/admin/settings/beta-policy', route => route.fulfill({ json: { code: 0, data: { rules: [] } } }))
  await page.route(url => url.pathname === '/api/v1/admin/backups/image-storage', route => route.fulfill({ json: { code: 0, data: { config: { enabled: false, prefix: 'images/', region: 'auto' }, secret_configured: false } } }))
}

for (const theme of ['light', 'dark'] as const) {
  for (const path of routes) {
    test(`${theme} icon roles ${path}`, async ({ page }, info) => {
      await reviewViewport(page)
      const settled = trackPageReads(page)
      await page.route('**/setup/status', route => route.fulfill({ json: { code: 0, data: { needs_setup: false, step: 'complete' } } }))
      await prepare(page, theme, true, path.startsWith('/admin') ? 'admin' : 'user', theme === 'light' ? 'zh' : 'en')
      if (path === '/harness') await mockHarnessOwner(page)
      if (path === '/admin/settings') await settingsContracts(page)
      await rowActionRoutes(page)
      // Some sidebar pages poll continuously. Wait for the actual workspace,
      // fonts and layout frames instead of an unrelated network-idle heuristic.
      await page.goto(path, { waitUntil: 'domcontentloaded' })
      await expect(page.locator('main.ag-workspace')).toBeVisible()
      await expect(page.locator('main.ag-workspace')).not.toBeEmpty()
      await settled()
      if (path === '/harness') {
        await expect(page.getByTestId('harness-pending')).toBeVisible()
        await expect(page.getByTestId('harness-page').getByRole('alert')).toHaveCount(0)
        expect(await hasStoredHarnessOwner(page)).toBe(false)
      }
      await page.evaluate(() => document.fonts.ready)
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      expect(new URL(page.url()).pathname, 'The actual page must render, not a guard redirect').toBe(path)
      // Choices that wait in a fold are measured open, as people see them.
      await page.locator('main.ag-workspace details:not([open]):has(.ag-segmented, .tabs)').evaluateAll(folds => folds.forEach(fold => { (fold as HTMLDetailsElement).open = true }))
      const results = await page.locator('main.ag-workspace').evaluate(root => {
        const visible = (el: Element) => Boolean(el.getClientRects().length) && getComputedStyle(el).visibility !== 'hidden'
        const icons = [...root.querySelectorAll<SVGSVGElement>('.ag-icon')].filter(visible)
        const rect = (el: Element) => { const r = el.getBoundingClientRect(); return { width: r.width, height: r.height } }
        const actionIcons = icons.filter(el => el.parentElement?.matches('.ag-row-action, .ag-group-action, .ag-row-menu-item'))
        return {
          iconCount: icons.length,
          tiny: icons.filter(el => Math.min(...Object.values(rect(el))) < 11.9).map(el => el.dataset.agIcon),
          distorted: icons.filter(el => Math.abs(rect(el).width - rect(el).height) > 1).map(el => el.dataset.agIcon),
          ornaments: [...root.querySelectorAll('h1 > .ag-icon, h2 > .ag-icon, h3 > .ag-icon, h2 > span > .ag-icon')].filter(visible).map(el => el.getAttribute('data-ag-icon')),
          actions: actionIcons.map(el => ({ name: el.dataset.agIcon, icon: rect(el), target: rect(el.parentElement!) })),
          smallTargets: icons.flatMap(el => {
            const button = el.closest('button')
            if (!button || !root.contains(button)) return []
            const box = rect(button)
            return box.width < 23.9 || box.height < 23.9
              ? [{ name: el.dataset.agIcon, label: button.getAttribute('aria-label') || button.textContent?.trim(), class: button.className, ...box }] : []
          }),
          layout: [...root.querySelectorAll('.card, .table-wrapper, .glaud-fold, .ag-row-actions')].filter(visible).map(el => {
            const box = el.getBoundingClientRect()
            return { tag: el.tagName, class: el.className, x: box.x, y: box.y, width: box.width, height: box.height }
          }),
          help: [...root.querySelectorAll('.ag-help-icon-trigger')].filter(visible).map(rect),
          overflow: document.documentElement.scrollWidth - innerWidth,
          overflowElements: document.documentElement.scrollWidth > innerWidth + 1 ? [...root.querySelectorAll('*')].filter(visible).filter(el => el.getBoundingClientRect().right > innerWidth + 1 && !el.closest('.table-wrapper, .select-dropdown-portal')).slice(0, 20).map(el => ({ tag: el.tagName, class: el.className, right: el.getBoundingClientRect().right })) : [],
          segmentedOverflow: [...root.querySelectorAll('.ag-segmented, .tabs')].filter(visible).flatMap(el => {
            const box = el.getBoundingClientRect()
            const scrolling = el.hasAttribute('data-ag-seg-scroll') && getComputedStyle(el).overflowX === 'auto'
            return [...el.querySelectorAll('button')].filter(visible).flatMap(button => {
              const b = button.getBoundingClientRect()
              return (!scrolling && (b.left < box.left - 1 || b.right > box.right + 1)) || button.scrollWidth > button.clientWidth + 1 ? [button.textContent?.trim()] : []
            })
          }),
          smallPhoneProse: innerWidth < 640 ? [...root.querySelectorAll('p')].filter(visible).filter(el =>
            (el.textContent?.trim().length ?? 0) > 80 && parseFloat(getComputedStyle(el).fontSize) < 14.9,
          ).map(el => ({ class: el.className, sample: el.textContent?.trim().slice(0, 60) })) : [],
          paginationButtons: [...root.querySelectorAll('.ag-pagination-phone > button')].filter(visible).map(el => ({ ...rect(el), overflow: el.scrollWidth - el.clientWidth, nowrap: getComputedStyle(el).whiteSpace })),
          metricSizes: [...root.querySelectorAll('p.analytics-value, p.text-2xl, p.text-3xl, p.text-4xl')].filter(visible).map(el => parseFloat(getComputedStyle(el).fontSize)),
        }
      })
      await info.attach('icon-measurements', { body: JSON.stringify(results, null, 2), contentType: 'application/json' })
      expect(results.tiny, 'No unreadable sub-12px interface glyphs').toEqual([])
      expect(results.distorted, 'Glyphs retain their aspect ratio').toEqual([])
      expect(results.ornaments, 'Headings use words; working help/disclosure controls remain').toEqual([])
      expect(results.smallTargets, 'Every action with an icon keeps at least a 24px target').toEqual([])
      for (const action of results.actions) {
        // One size for every mark in a control: 16px (--ag-icon-control, 24 December 2026).
        expect(action.icon.width, action.name).toBeCloseTo(16, 1)
        expect(action.target.width, action.name).toBeGreaterThanOrEqual(30)
        expect(action.target.height, action.name).toBeGreaterThanOrEqual(30)
      }
      for (const target of results.help) {
        expect(target.width).toBeGreaterThanOrEqual(24)
        expect(target.height).toBeGreaterThanOrEqual(24)
      }
      expect(results.overflow).toBeLessThanOrEqual(1)
      expect(results.segmentedOverflow, 'Choices stay inside their control without clipped labels').toEqual([])
      expect(results.smallPhoneProse, 'Long phone instructions use body copy').toEqual([])
      for (const button of results.paginationButtons) {
        expect(button.height).toBeGreaterThanOrEqual(39)
        expect(button.overflow).toBeLessThanOrEqual(1)
        expect(button.nowrap).toBe('nowrap')
      }
      for (const size of results.metricSizes) expect(size, 'Readable prose must preserve larger metric figures').toBeGreaterThanOrEqual(24)
      // The existing explicit scroll fallback is valid only when each complete
      // label can actually be brought into view inside its framed control.
      for (const group of await page.locator('main.ag-workspace :is(.ag-segmented, .tabs)[data-ag-seg-scroll]').all()) {
        for (const button of await group.locator('button').all()) {
          await button.scrollIntoViewIfNeeded()
          const box = (await group.boundingBox())!
          const item = (await button.boundingBox())!
          expect(item.x).toBeGreaterThanOrEqual(box.x - 1)
          expect(item.x + item.width).toBeLessThanOrEqual(box.x + box.width + 1)
        }
      }
      await page.screenshot({ path: info.outputPath('page.png'), fullPage: true, scale: 'css' })
    })
  }
}

for (const theme of ['light', 'dark'] as const) {
  test(`${theme} every settings section keeps readable navigation and controls`, async ({ page }, info) => {
    await reviewViewport(page)
    const settled = trackPageReads(page)
    await page.route('**/setup/status', route => route.fulfill({ json: { code: 0, data: { needs_setup: false, step: 'complete' } } }))
    await prepare(page, theme, true, 'admin', theme === 'light' ? 'zh' : 'en')
    await settingsContracts(page)
    await page.goto('/admin/settings', { waitUntil: 'domcontentloaded' })
    const tabs = page.locator('.settings-tabs .settings-tab')
    await expect(tabs.first()).toBeVisible()
    expect(await tabs.count()).toBeGreaterThan(5)
    for (const tab of await tabs.all()) {
      await tab.scrollIntoViewIfNeeded()
      await tab.click()
      await expect(tab).toHaveAttribute('aria-selected', 'true')
      await settled()
      await page.evaluate(() => document.fonts.ready)
      expect(await labelIssues(page.locator('main.ag-workspace')), await tab.innerText()).toEqual([])
      // The nine tabs carry no glyph any more (it had to be 19px): the word is the whole tab, so it stands uncut on one line.
      expect(await tab.evaluate(el => {
        const words = document.createRange()
        words.selectNodeContents(el)
        const word = words.getBoundingClientRect(), box = el.getBoundingClientRect()
        return word.width > 0 && word.height < 32 && word.left >= box.left && word.right <= box.right
      }), await tab.innerText()).toBe(true)
      await info.attach(`settings-layout-${await tab.getAttribute('id')}`, { body: JSON.stringify(await page.locator('main.ag-workspace').evaluate(root => ({
        scrollX, scrollWidth: document.documentElement.scrollWidth, width: innerWidth,
        outside: [...root.querySelectorAll<HTMLElement>('*')].filter(el => el.getClientRects().length && el.getBoundingClientRect().right > innerWidth + 1 && !el.closest('.settings-tabs-scroll')).slice(0, 20).map(el => ({ class: el.className, x: el.getBoundingClientRect().left, width: el.getBoundingClientRect().width, scroll: el.scrollWidth })),
      })), null, 2), contentType: 'application/json' })
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
      await page.screenshot({ path: info.outputPath(`${await tab.getAttribute('id')}.png`), fullPage: true, scale: 'css' })
    }
  })
}

test('the complete canonical family fits its optical frame at real interface sizes', async ({ page }, info) => {
  // Render the actual paths separately from app fixtures to inspect every glyph,
  // including less common actions and all square-cap/miter extremes.
  const cells = Object.entries(iconPaths).map(([name, d]) => `<article><label>${name}</label>${[15, 19, 24].map(size => `<svg data-name="${name}" width="${size}" height="${size}" viewBox="2 2 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path stroke-linecap="square" stroke-linejoin="miter" d="${d}"/></svg>`).join('')}</article>`).join('')
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.setContent(`<style>body{background:white;color:black;font:12px monospace;display:grid;grid-template-columns:repeat(8,1fr);gap:16px}article{border:1px solid #999;min-height:80px;padding:12px;display:flex;align-items:center;gap:10px;flex-wrap:wrap}label{width:100%}svg{flex:none}</style>${cells}`)
  const outside = await page.locator('svg').evaluateAll(nodes => nodes.flatMap(svg => {
    if (!(svg instanceof SVGSVGElement)) throw new Error('Expected an SVG icon')
    const b = svg.getBBox()
    // One SVG unit for the 0.75-unit square caps/joins, with retained inset.
    return b.x < 3 || b.y < 3 || b.x + b.width > 21 || b.y + b.height > 21 ? [svg.dataset.name] : []
  }))
  expect(outside, 'Every path retains cap/join clearance').toEqual([])
  await page.screenshot({ path: info.outputPath('canonical-family.png'), fullPage: true })
})

for (const [theme, locale] of [['light', 'zh'], ['dark', 'en']] as const) {
  test(`public notices stay readable on narrow screens · ${locale}`, async ({ page }, info) => {
    await prepare(page, theme, false, 'user', locale)
    await page.setViewportSize({ width: info.project.name === 'phone' ? 320 : 639, height: 844 })
    for (const [path, selector] of [
      ['/register', '.ag-private-notice p, .ag-private-ack'],
      ['/home', '.ag-ipcheck-promise'],
      ['/connect', '.connect-note'],
    ]) {
      await page.goto(path, { waitUntil: 'domcontentloaded' })
      const notes = page.locator(selector)
      await expect(notes.first()).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      expect(await notes.evaluateAll(elements => elements.filter(el => {
        const style = getComputedStyle(el)
        return parseFloat(style.fontSize) < 14.9 || el.scrollWidth > el.clientWidth + 1
      }).map(el => el.className)), path).toEqual([])
    }
  })
}
