import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TownSeal from '../TownSeal.vue'

describe('TownSeal', () => {
  it("is solid for the customer's own town and an outline for every other", () => {
    const mine = mount(TownSeal, { props: { name: '石原屯', mine: true } })
    expect(mine.attributes('data-mine')).toBe('true')
    const other = mount(TownSeal, { props: { name: '银山屯' } })
    expect(other.attributes('data-mine')).toBeUndefined()
    expect(other.attributes('aria-label')).toBe('银山屯')
  })

  it('carries the stem top to bottom, or one character when small', () => {
    expect(mount(TownSeal, { props: { name: '石原屯' } }).findAll('.ag-seal-char').map((c) => c.text())).toEqual(['石', '原'])
    expect(mount(TownSeal, { props: { name: '石原屯', size: 20 } }).findAll('.ag-seal-char').map((c) => c.text())).toEqual(['石'])
  })

  it('adds a frame rule from 村 up and breaks the frame of a ruined or abandoned town', () => {
    expect(mount(TownSeal, { props: { name: '石原屯', tier: 0 } }).find('.ag-seal-inner').exists()).toBe(false)
    const village = mount(TownSeal, { props: { name: '石原村', tier: 1 } })
    expect(village.find('.ag-seal-inner').exists()).toBe(true)
    expect(village.attributes('data-tier')).toBe('1')
    expect(mount(TownSeal, { props: { name: '银山屯', condition: 'abandoned' } }).attributes('data-fade')).toBe('true')
    expect(mount(TownSeal, { props: { name: '银山屯', condition: 'famine' } }).attributes('data-fade')).toBeUndefined()
  })

  it('is hidden from assistive technology beside a printed name', () => {
    const seal = mount(TownSeal, { props: { name: '石原屯', decorative: true } })
    expect(seal.attributes('aria-hidden')).toBe('true')
    expect(seal.attributes('role')).toBeUndefined()
  })
})
