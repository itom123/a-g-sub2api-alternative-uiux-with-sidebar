import { expect } from '@playwright/test'
import type { Page, TestInfo } from '@playwright/test'
import axe from 'axe-core'
import { doubledRules } from './singleRules'
import { glyphContrast } from './glyphContrast'

export async function audit(page: Page, info: TestInfo, name = 'page') {
  await page.evaluate(() => document.fonts.ready)
  // Vue starts enter transitions across two frames; wait for those before measuring.
  await page.evaluate(async () => {
    const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
    await frame()
    await frame()
    // What lies in a closed fold is not drawn, so a transition in there never ends; nothing of it is measured either.
    await Promise.all(document.getAnimations()
      .filter(animation => (animation.effect as KeyframeEffect | null)?.target?.checkVisibility() ?? true)
      .filter(animation => animation.effect?.getComputedTiming().iterations !== Infinity && Number(animation.effect?.getTiming().duration) < 1000)
      .map(animation => animation.finished.catch(() => {})))
  })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
  await page.addScriptTag({ content: axe.source })
  const contrast = await page.evaluate(async () => {
    const scanner = (window as Window & { axe?: typeof axe }).axe
    if (!scanner) throw new Error('The accessibility scanner did not load')
    const result = await scanner.run(document, { runOnly: ['color-contrast'] })
    return result.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => ({ target: n.target, summary: n.failureSummary })) }))
  })
  // Capture evidence even when the contrast assertion fails.
  await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true, scale: 'css' })
  await info.attach(name, { path: info.outputPath(`${name}.png`), contentType: 'image/png' })
  expect(contrast, 'Text contrast').toEqual([])
  expect(await doubledRules(page), 'Touching frames share one line (no doubled borders)').toEqual([])
  // Owner, 5 December 2026: no highlight or toggle may turn an arrow, an icon or a piece of information white on white
  // or black on black. axe checks text; this also checks icons, drawn arrows and marks against what is behind them.
  expect(await glyphContrast(page), 'Every glyph stays visible on what is behind it').toEqual([])
}
