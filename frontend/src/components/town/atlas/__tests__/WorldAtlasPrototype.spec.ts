import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zh from '@/i18n/locales/zh'
import WorldAtlasPrototype from '../WorldAtlasPrototype.vue'

const i18n = createI18n({ legacy: false, locale: 'zh', messages: { zh } })

// jsdom draws no canvas: the page skips its paint when there is no context, which is all these tests need.
beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })
afterEach(() => { vi.restoreAllMocks() })

describe('WorldAtlasPrototype', () => {
  it('says on its face that it is a prototype with simulated data', () => {
    const wrapper = mount(WorldAtlasPrototype, { global: { plugins: [i18n] } })
    expect(wrapper.get('[data-testid="atlas-prototype-tag"]').text()).toContain('原型')
    wrapper.unmount()
  })

  it('labels the travel-time contours outwards in order, and only while their layer is shown', async () => {
    const wrapper = mount(WorldAtlasPrototype, { global: { plugins: [i18n] } })
    const marks = wrapper.findAll('[data-testid="atlas-contour"]')
    expect(marks.length).toBeGreaterThanOrEqual(2)
    const hours = marks.map((mark) => Number(mark.text().match(/\d+/)![0]))
    expect(hours).toEqual([...hours].sort((a, b) => a - b))
    expect(new Set(hours).size).toBe(hours.length)
    for (const value of hours) expect([8, 16, 32, 64]).toContain(value)
    const layer = wrapper.findAll('.ag-atlas-layers input').find((input) => (input.element as HTMLInputElement).value === 'isochrones')!
    await layer.setValue(false)
    expect(wrapper.findAll('[data-testid="atlas-contour"]')).toHaveLength(0)
    wrapper.unmount()
  })
})
