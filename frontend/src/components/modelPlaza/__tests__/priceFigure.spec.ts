import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import PriceFigure from '../PriceFigure.vue'
import { contextTier, priceExtent, priceRoom } from '../priceFigure'

describe('prices of one column read down their decimal point', () => {
  const column = ['¥7.00', '¥14.00', '¥0.109375', '¥220']
  it('measures the longest whole and the longest fraction, wherever they stand', () => {
    expect(priceExtent(column)).toEqual({ lead: 4, tail: 7 })
    expect(priceExtent([])).toEqual({ lead: 0, tail: 0 })
  })
  it('gives every price of the column the same width', () => {
    const extent = priceExtent(column)
    const widths = column.map(value => { const room = priceRoom(value, extent); return room.lead + value.length + room.tail })
    expect(new Set(widths)).toEqual(new Set([11]))
  })
  it('says what a dash means to a reader who does not see it', () => {
    const wrapper = mount(PriceFigure, { props: { value: '', extent: priceExtent(column), missing: 'No price' } })
    expect(wrapper.get('[aria-hidden="true"]').text()).toBe('—')
    expect(wrapper.get('.sr-only').text()).toBe('No price')
  })
  it('names a context tier by its limit', () => {
    expect(contextTier(0, 272_000)).toBe('≤272K')
    expect(contextTier(272_000, null)).toBe('>272K')
    expect(contextTier(200_000, 1_000_000)).toBe('≤1M')
  })
})
