import { describe, expect, it } from 'vitest'
import type { PaletteEntry } from '@/navigation/palette'
import { QUICK_ACTIONS, pickQuickActions, quickActionCount } from '../quickActions'

const entry = (path: string, view: PaletteEntry['view'] = 'admin'): PaletteEntry => ({ path, label: path, section: 'system', view })

describe('admin quick actions', () => {
  it('fills whole rows: 8, 6 or 4 tiles', () => {
    expect([12, 9, 8, 7, 6, 5, 4, 3, 1, 0].map(quickActionCount)).toEqual([8, 8, 8, 6, 6, 4, 4, 3, 1, 0])
  })

  it('offers only pages the sidebar shows, in priority order', () => {
    const entries = QUICK_ACTIONS.map((action) => entry(action.path)).reverse()
    const picked = pickQuickActions(entries)
    expect(picked.map((action) => action.path)).toEqual(QUICK_ACTIONS.slice(0, 8).map((action) => action.path))
  })

  it('skips pages a gate hides and keeps the row whole', () => {
    const hidden = new Set(['/admin/ops', '/admin/orders/dashboard', '/admin/redeem', '/admin/users', '/batch-image', '/admin/subscriptions'])
    const picked = pickQuickActions(QUICK_ACTIONS.filter((action) => !hidden.has(action.path)).map((action) => entry(action.path)))
    expect(picked).toHaveLength(6)
    expect(picked.some((action) => hidden.has(action.path))).toBe(false)
  })

  it('ignores filtered views of a page (entries with a query) and personal pages count too', () => {
    const picked = pickQuickActions([{ ...entry('/admin/usage'), query: { user_id: '1' } }, entry('/batch-image', 'account')])
    expect(picked.map((action) => action.path)).toEqual(['/batch-image'])
  })
})
