import { expect, test } from '@playwright/test'
import { doubledRules } from './singleRules'

const stickyTable = (nested = '') => `
  <style>
    body { margin: 0; }
    .scroll { width: 300px; overflow: auto; }
    .row { display: flex; width: 600px; height: 60px; }
    .content { flex: 0 0 400px; }
    .badge { display: block; box-sizing: border-box; width: 32px; height: 32px; border: 1px solid black; margin: 14px 0 0 66px; }
    .actions { position: sticky; right: 0; z-index: 2; box-sizing: border-box; flex: 0 0 200px; border-left: 1px solid black; background: white; }
    .actions .badge { margin-left: 0; }
  </style>
  <div class="scroll"><div class="row">
    <div class="content"><span class="badge">0</span></div>
    <div class="actions">${nested}</div>
  </div></div>`

test('scrolling content and a pinned table pane have independent frames', async ({ page }) => {
  await page.setContent(stickyTable())
  const gap = await page.evaluate(() => {
    const badge = document.querySelector('.content .badge')!.getBoundingClientRect()
    const pane = document.querySelector('.actions')!.getBoundingClientRect()
    return pane.left - badge.right
  })
  // CI's Keys layout puts the count two pixels from the overlaid Actions pane. Horizontal
  // scrolling can produce that position with any font, so it must not require joining them.
  expect(gap).toBe(2)
  expect(await doubledRules(page)).toEqual([])
})

test('adjacent frames in the same layer still report a doubled rule', async ({ page }) => {
  await page.setContent(`
    <style>body { margin: 0; } main { display: flex; gap: 2px; } section { width: 40px; height: 40px; border: 1px solid black; }</style>
    <main><section>one</section><section>two</section></main>`)
  expect(await doubledRules(page)).toEqual([
    { kind: 'side by side', outer: 'section', inner: 'section' }
  ])
})

test('a flush inner frame in the pinned pane still reports a doubled rule', async ({ page }) => {
  await page.setContent(stickyTable('<span class="badge">1</span>'))
  expect(await doubledRules(page)).toContainEqual({ kind: 'flush left', outer: 'div.actions', inner: 'span.badge' })
})
