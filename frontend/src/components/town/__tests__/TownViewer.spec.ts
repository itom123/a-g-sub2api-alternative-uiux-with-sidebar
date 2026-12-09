import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zh from '@/i18n/locales/zh'
import TownViewer from '../TownViewer.vue'
import { zoomFactorText } from '../town'

// The viewer module is a stand-in: it reports the camera the page's bar reads.
const camera = { zoom: 1, minZoom: 0.35, maxZoom: 6 }
vi.mock('../town', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../town')>()),
  loadViewer: () => Promise.resolve({
    mountTown: async (_el: HTMLElement, options: { onReady?: () => void }) => {
      setTimeout(() => options.onReady?.(), 0)
      return { camera: () => ({ ...camera }), destroy() {}, setSpeed() {}, zoomIn() {}, zoomOut() {}, turn() {}, overview() {}, setSave() {}, setWeather() {} }
    },
  }),
}))

const i18n = createI18n({ legacy: false, locale: 'zh', messages: { zh } })
const render = async () => {
  const wrapper = mount(TownViewer, { props: { save: '{}', locale: 'zh', label: '测试镇' }, global: { plugins: [i18n] }, attachTo: document.body })
  await flushPromises()
  await new Promise((r) => setTimeout(r, 5))
  await flushPromises()
  return wrapper
}

describe('TownViewer camera bar', () => {
  afterEach(() => Object.assign(camera, { zoom: 1, minZoom: 0.35, maxZoom: 6 }))
  it('reads a whole city framed on a phone as its own small zoom, never 0.0×', async () => {
    Object.assign(camera, { zoom: 0.0245, minZoom: 0.0201 })
    const wrapper = await render()
    expect(wrapper.get('[data-testid="town-viewer"]').attributes('data-state')).toBe('ready')
    expect(wrapper.get('[data-testid="town-zoom"]').text()).toBe('0.025×')
    expect(wrapper.get('[data-testid="town-zoom-out"]').attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })
  it('keeps one decimal at ordinary zooms', async () => {
    Object.assign(camera, { zoom: 1 })
    const wrapper = await render()
    expect(wrapper.get('[data-testid="town-zoom"]').text()).toBe('1.0×')
    wrapper.unmount()
  })
  it('formats every zoom the viewer allows truthfully', () => {
    expect(zoomFactorText(6)).toBe('6.0')
    expect(zoomFactorText(0.36)).toBe('0.4')
    expect(zoomFactorText(0.1)).toBe('0.1')
    expect(zoomFactorText(0.0905)).toBe('0.090')
    expect(zoomFactorText(0.0201)).toBe('0.020')
    expect(zoomFactorText(0.012)).toBe('0.012')
    expect(zoomFactorText(0)).toBe('—')
    expect(zoomFactorText(Number.NaN)).toBe('—')
  })
})
