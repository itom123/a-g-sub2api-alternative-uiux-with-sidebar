import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import LocaleSwitcher from '../LocaleSwitcher.vue'

const { setLocale, current } = vi.hoisted(() => ({ setLocale: vi.fn(), current: { value: 'zh' } }))

vi.mock('@/i18n', () => ({
  setLocale,
  availableLocales: [
    { code: 'en', name: 'English', flag: '🇺🇸' },
    { code: 'zh', name: '中文', flag: '🇨🇳' }
  ]
}))

vi.mock('vue-i18n', () => ({ useI18n: () => ({ locale: current }) }))

const reload = vi.fn()

const mountSwitcher = () => mount(LocaleSwitcher)

describe('LocaleSwitcher', () => {
  beforeEach(() => {
    current.value = 'zh'
    setLocale.mockReset().mockResolvedValue(undefined)
    reload.mockReset()
    vi.stubGlobal('location', { ...window.location, reload })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  // A single press toggles the language; the glyph shows the language in use.
  it('shows the language in use and names the one a press moves to', () => {
    const wrapper = mountSwitcher()
    expect(wrapper.get('button').text()).toBe('中')
    expect(wrapper.get('button').attributes('aria-label')).toBe('中文 → English')
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)

    current.value = 'en'
    const english = mountSwitcher()
    expect(english.get('button').text()).toBe('EN')
    expect(english.get('button').attributes('aria-label')).toBe('EN · English → 中文')
  })

  // 分组名称等内容由后端按请求语言返回，已加载的数据要靠整页刷新换成新语言
  it('switches to the other language and reloads the page in one press', async () => {
    const wrapper = mountSwitcher()

    await wrapper.get('button').trigger('click')
    await flushPromises()

    expect(setLocale).toHaveBeenCalledWith('en')
    expect(reload).toHaveBeenCalledTimes(1)
    expect(setLocale.mock.invocationCallOrder[0]).toBeLessThan(reload.mock.invocationCallOrder[0])
  })

  it('ignores a second press while the switch is under way', async () => {
    let resolve: () => void = () => {}
    setLocale.mockImplementation(() => new Promise<void>((done) => { resolve = done }))
    const wrapper = mountSwitcher()

    await wrapper.get('button').trigger('click')
    await wrapper.get('button').trigger('click')
    resolve()
    await flushPromises()

    expect(setLocale).toHaveBeenCalledTimes(1)
    expect(reload).toHaveBeenCalledTimes(1)
  })
})
