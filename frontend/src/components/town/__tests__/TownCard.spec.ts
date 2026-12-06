import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zh from '@/i18n/locales/zh'
import thriving from './fixtures/town-thriving.json'
import famine from './fixtures/town-famine.json'
import disabled from './fixtures/town-disabled.json'

const api = vi.hoisted(() => ({ getTown: vi.fn(), getTownPicture: vi.fn() }))
vi.mock('@/api/town', () => api)

import TownCard from '../TownCard.vue'
import { townEnabled } from '../town'

const i18n = createI18n({ legacy: false, locale: 'zh', messages: { zh } })
const render = () => mount(TownCard, { global: { plugins: [i18n], stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } } } })

beforeEach(() => {
  api.getTown.mockReset()
  api.getTownPicture.mockReset().mockResolvedValue(null)
  townEnabled.value = null
})
afterEach(() => vi.restoreAllMocks())

describe('TownCard', () => {
  it('shows the customer their own town: solid seal, name, rank and granary, and the way in', async () => {
    api.getTown.mockResolvedValue(thriving)
    const wrapper = render()
    await flushPromises()
    expect(wrapper.get('[data-testid="town-card-name"]').text()).toBe('石原屯')
    expect(wrapper.find('.ag-seal[data-mine]').exists()).toBe(true)
    expect(wrapper.text()).toContain('聚落 · 组长主事 · 队部')
    expect(wrapper.get('[data-testid="town-card-granary"]').text()).toBe('存粮还够 118 天')
    expect(wrapper.get('[data-testid="town-card-enter"]').attributes('href')).toBe('/town')
    expect(townEnabled.value).toBe(true)
  })

  it('shows a starving town with its alert', async () => {
    api.getTown.mockResolvedValue(famine)
    const wrapper = render()
    await flushPromises()
    const granary = wrapper.get('[data-testid="town-card-granary"]')
    expect(granary.attributes('data-tone')).toBe('crit')
    expect(granary.text()).toBe('断粮第 30 天')
  })

  it('says how much of the town is kept up once it has shrunk, and nothing while it is whole', async () => {
    api.getTown.mockResolvedValue({ ...famine, provisions: { ...famine.provisions, vitality: 0.63 } })
    const shrunk = render()
    await flushPromises()
    const kept = shrunk.get('[data-testid="town-card-kept"]')
    expect(kept.text()).toBe('保有 63%')
    expect(kept.attributes('data-tone')).toBe('crit')
    expect(kept.find('svg').exists()).toBe(true)
    shrunk.unmount()
    api.getTown.mockResolvedValue({ ...thriving, provisions: { ...thriving.provisions, vitality: 1 } })
    const whole = render()
    await flushPromises()
    expect(whole.find('[data-testid="town-card-kept"]').exists()).toBe(false)
  })

  it('shows the kept picture when the town page has drawn one', async () => {
    api.getTown.mockResolvedValue({ ...thriving, picture: true })
    api.getTownPicture.mockResolvedValue(new Blob(['x'], { type: 'image/jpeg' }))
    const createObjectURL = vi.fn(() => 'blob:town')
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() })
    const wrapper = render()
    await flushPromises()
    expect(wrapper.get('[data-testid="town-card-picture"]').attributes('src')).toBe('blob:town')
  })

  it('stays away when the town is switched off or cannot be read', async () => {
    api.getTown.mockResolvedValue(disabled)
    const off = render()
    await flushPromises()
    expect(off.find('[data-testid="town-card"]').exists()).toBe(false)
    expect(townEnabled.value).toBe(false)
    api.getTown.mockRejectedValue(new Error('offline'))
    const failed = render()
    await flushPromises()
    expect(failed.find('[data-testid="town-card"]').exists()).toBe(false)
  })
})
