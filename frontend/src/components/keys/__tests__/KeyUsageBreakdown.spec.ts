import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import KeyUsageBreakdown from '../KeyUsageBreakdown.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
const row = (o: object = {}) => ({ requests: 12, input_tokens: 1234, output_tokens: 56, cache_creation_tokens: 0, cache_read_tokens: 0, total_tokens: 1290, cost: 1, actual_cost: 1, ...o })
const show = (rows: object[], by: 'date' | 'model' = 'model') => mount(KeyUsageBreakdown, { props: { by, rows, label: 'Usage' } })
const root = (wrapper: ReturnType<typeof show>) => wrapper.get<HTMLElement>('.breakdown').element
const room = (wrapper: ReturnType<typeof show>) => wrapper.findAll<HTMLElement>('thead th').slice(1).map(cell => Number(cell.element.style.getPropertyValue('--room')))

describe('KeyUsageBreakdown', () => {
  it('counts the signs of its longest name, so that a name of two lines makes every row a row of two', () => {
    const long = 'vertex/claude-sonnet-4-5-20250929-thinking'
    const wrapper = show([row({ model: 'gpt-6.1-sol' }), row({ model: long }), row({ model: '' })])
    expect(root(wrapper).style.getPropertyValue('--name')).toBe(String(long.length))
    // The whole name is there to read and to point at; a record without one says so.
    expect(wrapper.findAll('tbody th').map(cell => [cell.text(), cell.attributes('title')])).toEqual([['gpt-6.1-sol', 'gpt-6.1-sol'], [long, long], ['—', '']])
    // A Chinese sign is two wide.
    expect(root(show([row({ model: '通义-max' })])).style.getPropertyValue('--name')).toBe('8')
  })

  it('gives days and models the same columns, and a longer number the room it needs', () => {
    const days = show([row({ date: '2026-12-24', cache_write_tokens: 3 })], 'date')
    const models = show([row({ model: 'a' })])
    expect(room(days)).toEqual([9, 13, 13, 13, 13, 13, 13])
    expect(room(models)).toEqual(room(days))
    expect(root(models).style.getPropertyValue('--figures')).toBe('87')
    expect(room(show([row({ model: 'a', total_tokens: 98_765_432_100 })]))[5]).toBe(14)
  })

  it('ends the figures of a column on one line: as wide as the longest of them', () => {
    const wrapper = show([row({ model: 'a', input_tokens: 5 }), row({ model: 'b', input_tokens: 1_234_567 })])
    const cells = wrapper.findAll<HTMLElement>('tbody tr td:nth-of-type(2)').map(cell => cell.element.style.getPropertyValue('--figure'))
    expect(cells).toEqual(['9', '9'])
  })

  it('keeps the labelled layout for twelve digits', () => {
    expect(root(show([row({ model: 'a' })])).classList).toContain('table-layout')
    expect(root(show([row({ model: 'a', total_tokens: 100_000_000_000 })])).classList).not.toContain('table-layout')
  })
})
