import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SignalIcon from '../SignalIcon.vue'

describe('AG status signals', () => {
  it.each(['go', 'caution', 'stop'] as const)('names the %s symbol in the current language', aspect => {
    const wrapper = mount(SignalIcon, { props: { aspect, label: '服务状态' } })
    expect(wrapper.attributes('aria-label')).toBe('服务状态')
    expect(wrapper.get('title').text()).toBe('服务状态')
    expect(wrapper.get('.ag-signal-shape').attributes('d')).toBeTruthy()
  })

  it('ends both square caps on the octagon without crossing the outer stroke', () => {
    const wrapper = mount(SignalIcon, { props: { aspect: 'stop', label: 'Stopped' } })
    const shape = wrapper.get('.ag-signal-shape').attributes('d')
    expect(shape).toBe('M3 6L6 3H12L15 6V12L12 15H6L3 12Z')
    expect(wrapper.attributes('stroke-linecap')).toBe('square')
    const cap = Number(wrapper.get('g').attributes('stroke-width')) / 2
    const [x1, y1, x2, y2] = wrapper.get('.ag-signal-mark').attributes('d').match(/[\d.]+/g)!.map(Number)
    // The two corner lines are y - x = 9 and x - y = 9.
    for (const delta of [y1 - x1, x2 - y2]) {
      const distance = (9 - delta) / Math.SQRT2
      expect(distance).toBeGreaterThanOrEqual(cap)
      expect(distance - cap).toBeLessThan(0.02)
    }
  })
})
