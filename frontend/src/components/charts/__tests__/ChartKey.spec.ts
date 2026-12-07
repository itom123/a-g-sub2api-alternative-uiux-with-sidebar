import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ChartKey from '../ChartKey.vue'
import { datasetRows, figureOf, meanOf, shareText, useChartKey } from '../chartKey'

const sections = (count: number, toggle = true) => [{ key: 's', title: 'Series', valueLabel: 'Value', shareLabel: 'Share', rows: Array.from({ length: count }, (_, i) => ({ key: `r${i}`, label: `Row ${i}`, value: `${i}`, share: '10%', colour: '#6a4c93', dash: i ? [6, 4] : [], toggle, hidden: i === 1 })) }]

describe('ChartKey', () => {
  it('lists each series with its drawn line, value and share, and switches series as square checkboxes', async () => {
    const wrapper = mount(ChartKey, { props: { sections: sections(4), caption: 'Range total', captionTestid: 'focus', toggle: true, footer: 'Total 10' } })
    const boxes = wrapper.findAll('[role="checkbox"]')
    expect(boxes).toHaveLength(4)
    expect(boxes.map((box) => box.attributes('aria-checked'))).toEqual(['true', 'false', 'true', 'true'])
    expect(boxes[0]!.find('.ag-check').exists()).toBe(true)
    expect(wrapper.findAll('path')[1]!.attributes('stroke-dasharray')).toBe('6 4')
    expect(wrapper.findAll('path')[0]!.attributes('stroke-dasharray')).toBeUndefined()
    expect(wrapper.get('[data-testid="focus"]').text()).toBe('Range total')
    await boxes[2]!.trigger('click')
    expect(wrapper.emitted('toggle')).toEqual([['r2']])
    expect(wrapper.text()).toContain('Total 10')
  })

  it('keeps a series that cannot be switched off out of the checkboxes', () => {
    const wrapper = mount(ChartKey, { props: { sections: sections(1, false), caption: '', toggle: true } })
    expect(wrapper.findAll('[role="checkbox"]')).toHaveLength(0)
  })

  it('lays cells out in equal columns: up to five in a row, a short last row spanning what is left', () => {
    const five = mount(ChartKey, { props: { sections: sections(5), caption: '', layout: 'cells' } })
    expect(five.get('ol').attributes('style')).toContain('--ag-key-columns: 5')
    const seven = mount(ChartKey, { props: { sections: sections(7), caption: '', layout: 'cells' } })
    expect(seven.get('ol').attributes('style')).toContain('--ag-key-columns: 4')
    expect(seven.findAll('li').at(-1)!.attributes('style')).toContain('grid-column: span 2')
  })
})

describe('chart key figures', () => {
  it('sums counts, averages rates, and reads one bucket when focused', () => {
    expect(figureOf([1, 2, null, 3], null)).toBe(6)
    expect(figureOf([1, 2, 3], 1)).toBe(2)
    expect(meanOf([2, 4, null], null)).toBe(3)
    expect(meanOf([], null)).toBeNull()
    expect(shareText(1, 4)).toBe('25.0%')
    expect(shareText(1, 0)).toBe('—')
  })

  it('takes each row from the drawn dataset and its hidden state', () => {
    const link = useChartKey()
    link.styles.value = [{ colour: '#6a4c93', dash: [], fill: false, hidden: false }, { colour: '#f9a03f', dash: [6, 4], fill: false, hidden: false }]
    link.toggle(1)
    const rows = datasetRows([{ label: 'A', data: [1, 2] }, { label: 'B', data: [3, 4] }], link, null, (value) => String(value))
    expect(rows.map((row) => [row.label, row.value, row.colour, row.hidden])).toEqual([['A', '3', '#6a4c93', false], ['B', '7', '#f9a03f', true]])
    // A switched-off series stays off when the chart's data is replaced.
    const chart = { data: { datasets: [{ data: [1] }, { data: [2] }] } }
    link.plugin.beforeUpdate?.(chart as never, {} as never, {})
    expect(chart.data.datasets.map((dataset) => (dataset as { hidden?: boolean }).hidden)).toEqual([false, true])
  })
})
