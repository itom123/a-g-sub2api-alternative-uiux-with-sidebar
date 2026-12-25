import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// Owner, 25 December 2026: "clicking some toggles … too much lagging". A rule that styles what stands INSIDE a large part
// by looking into that part (body:has(.x) .y, div:has(> .x) > *) makes the browser restyle the whole part at every change
// in it: each menu that opened cost 55 to 575ms. The part itself may still be styled so (table:has(.x) { … }).
const root = resolve(__dirname, '../..')
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name)
  if (entry.isDirectory()) return entry.name === '__tests__' ? [] : files(path)
  return /\.(css|vue)$/.test(entry.name) ? [path] : []
})
const styles = (path: string) => {
  const text = readFileSync(path, 'utf8')
  const css = path.endsWith('.vue') ? [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1]).join('\n') : text
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}
/** A large part of the page, asked about its content, with something inside it as the subject. */
const LARGE = /(?:^|[\s,(>])(?:html|body|:root|table|main|\.ag-(?:shell|app-main|workspace|set|auto-table)|div|:is\(div, ?label\))(?::not\([^()]*\)|\.[\w-]+)*(?::not\()?:has\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)\)?(?::[\w-]+(?:\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))?)*\s*[>\s]\s*[^\s{,)]/

describe('rules that look into a large part', () => {
  it('finds the shapes that made the page slow', () => {
    for (const slow of [
      ':root body:has(.ag-snow) :is(.ag-shell, .ag-app-main):not(#ag)',
      '.table-wrapper table:has(th:nth-child(10)) tr > [data-column]',
      '.ag-workspace:has(.ag-hub-tabs) .ag-view-tabs + *',
      ':root body :is(div, label):has(> .ag-switch):has(> :not(.ag-switch) > p) > :not(.ag-switch)',
    ]) expect(slow).toMatch(LARGE)
    for (const fine of ['table:has(> thead.sticky)', '.table-wrapper table:not(:has(th:nth-child(10))):not(#ag)', '.ag-workspace:has(.ag-hub-tabs)']) {
      expect(fine).not.toMatch(LARGE)
    }
  })

  it('has none of them', () => {
    const found = files(root).flatMap((path) => [...styles(path).matchAll(/([^{}]+)\{/g)]
      .map((match) => match[1].trim())
      .filter((selector) => !selector.startsWith('@') && LARGE.test(selector.replace(/:deep\(/g, '(')))
      .map((selector) => `${path.slice(root.length + 1)}: ${selector.slice(0, 200)}`))
    expect(found).toEqual([])
  })
})
