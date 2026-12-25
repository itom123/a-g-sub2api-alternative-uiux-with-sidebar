import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { drawsOwnFrame, standsAlone } from '../shell'

const src = resolve(__dirname, '../..')
const file = (from: string, spec: string) => (spec.startsWith('@/') ? resolve(src, spec.slice(2)) : resolve(dirname(from), spec))
/** Does the page, or a page it is made of, stand in AppLayout? */
function inLayout(path: string, depth = 0): boolean {
  if (!existsSync(path)) return false
  const text = readFileSync(path, 'utf8')
  if (/layout\/AppLayout\.vue/.test(text)) return true
  return depth < 2 && [...text.matchAll(/from '([^']+\.vue)'/g)].some((match) => inLayout(file(path, match[1]), depth + 1))
}

describe('the shell around the pages', () => {
  const router = readFileSync(resolve(src, 'router/index.ts'), 'utf8')
  const pages = [...router.matchAll(/name: '([^']+)',\s*component: \(\) => import\('([^']+)'\)/g)].map((match) => ({ name: match[1], path: file('', match[2]) }))

  it('is around every page made for it, and around no other', () => {
    expect(pages.length).toBeGreaterThan(60)
    const wrong = pages.filter((page) => standsAlone({ name: page.name, query: {} }) === inLayout(page.path)).map((page) => page.name)
    expect(wrong).toEqual([])
  })

  it('leaves the wall of Ops, a harness without its owner and the plaza of a visitor alone', () => {
    const visitor = { isAuthenticated: false, harnessOwnerId: null }
    const owner = { isAuthenticated: true, harnessOwnerId: 7 }
    expect(drawsOwnFrame({ name: 'AdminOps', query: { fullscreen: '1' } }, owner)).toBe(true)
    expect(drawsOwnFrame({ name: 'AdminOps', query: {} }, owner)).toBe(false)
    expect(drawsOwnFrame({ name: 'Harness', query: {} }, visitor)).toBe(true)
    expect(drawsOwnFrame({ name: 'Harness', query: {} }, owner)).toBe(false)
    expect(drawsOwnFrame({ name: 'ModelPlaza', query: {} }, visitor)).toBe(true)
    expect(drawsOwnFrame({ name: 'AdminUsers', query: {} }, owner)).toBe(false)
  })
})
