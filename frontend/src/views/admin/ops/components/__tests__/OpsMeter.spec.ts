import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import OpsMeter from '../OpsMeter.vue'

describe('OpsMeter', () => {
  it('is a meter with its value, or hidden when it only illustrates a printed value', () => {
    const meter = mount(OpsMeter, { props: { value: 42.26, tone: 'warn', label: 'CPU', valueText: '42.3%' } })
    const track = meter.get('.ag-meter-track')
    expect(track.attributes('role')).toBe('meter')
    expect(track.attributes('aria-valuenow')).toBe('42.3')
    expect(track.attributes('aria-valuetext')).toBe('42.3%')
    expect(meter.attributes('data-tone')).toBe('warn')

    const bar = mount(OpsMeter, { props: { value: 40, decorative: true } })
    expect(bar.get('.ag-meter-track').attributes('role')).toBeUndefined()
    expect(bar.get('.ag-meter-track').attributes('aria-hidden')).toBe('true')
  })

  it('marks a tick that sits over the fill, so it can take the paper colour instead of vanishing into it', () => {
    const meter = mount(OpsMeter, { props: { value: 78, tone: 'warn', ticks: [60, 90] } })
    const ticks = meter.findAll('.ag-meter-tick')
    expect(ticks.map((tick) => tick.attributes('data-over'))).toEqual(['fill', undefined])
    expect(ticks.map((tick) => tick.attributes('style'))).toEqual(['left: 60%;', 'left: 90%;'])
  })

  it('colours only the reading: the fill, with ticks and numbers for where states begin, and no coloured ranges', () => {
    const meter = mount(OpsMeter, { props: { value: 79, tone: 'warn', ticks: [60, 90], scale: [{ at: 0, label: '0' }, { at: 60, label: '60' }, { at: 90, label: '90' }, { at: 100, label: '100' }] } })
    // Nothing but the fill and the ticks inside the track; nothing coloured under it, only the numbers.
    expect(meter.get('.ag-meter-track').element.children).toHaveLength(3)
    expect(meter.get('.ag-meter-fill').attributes('style')).toBe('width: 79%;')
    expect(meter.find('.ag-meter-ribbon').exists()).toBe(false)
    expect(meter.find('.ag-meter-zone').exists()).toBe(false)
    expect([...meter.element.children].map((child) => child.className)).toEqual(['ag-meter-track', 'ag-meter-scale'])
    expect(meter.findAll('.ag-meter-scale > span').map((mark) => mark.text())).toEqual(['0', '60', '90', '100'])
  })

  it('keeps positions on the track and to one decimal', () => {
    const meter = mount(OpsMeter, { props: { value: 140, ticks: [-5, 33.333], scale: [{ at: 0, label: '0' }, { at: 100, label: '100' }] } })
    expect(meter.get('.ag-meter-fill').attributes('style')).toBe('width: 100%;')
    expect(meter.findAll('.ag-meter-tick').map((tick) => tick.attributes('style'))).toEqual(['left: 0%;', 'left: 33.3%;'])
    expect(meter.findAll('.ag-meter-scale > span').map((mark) => mark.attributes('data-edge'))).toEqual(['start', 'end'])
  })
})
