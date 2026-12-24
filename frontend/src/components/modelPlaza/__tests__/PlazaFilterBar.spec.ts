import { catalogI18n } from '@/__tests__/catalogI18n'
import { afterEach, describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import PlazaFilterBar from '../PlazaFilterBar.vue'

const groups = [
  { id: 41, name: '混合模型', platform: 'multi', platforms: ['openai', 'deepseek'], rate: 0 },
  { id: 42, name: 'Claude', platform: 'anthropic', rate: .3 }
]
let wrapper: VueWrapper
function render(overrides = {}) {
  wrapper = mount(PlazaFilterBar, { attachTo: document.body, global: { plugins: [catalogI18n()] }, props: { platforms: ['openai', 'deepseek', 'anthropic'], groups, rates: [0, .3], platform: 'all', groupId: 'all', rate: 'all', search: '', ...overrides } })
  return wrapper
}
/** Opens one facet and reads its list, which is teleported to the body. */
async function open(label: string) {
  await wrapper.get(`button[aria-label="${label}"]`).trigger('click')
  const options = [...document.body.querySelectorAll<HTMLElement>('[role="option"]')]
  return (name: string) => options.find(option => option.textContent?.trim() === name)!
}
afterEach(() => wrapper.unmount())

describe('compact faceted price filters', () => {
  it('keeps concrete providers in a composite group available', async () => {
    render({ groupId: 41, rate: 0 })
    const provider = await open('供应商筛选')
    expect(provider('OpenAI').getAttribute('aria-disabled')).toBe('false')
    expect(provider('DeepSeek').getAttribute('aria-disabled')).toBe('false')
    expect(provider('Anthropic').getAttribute('aria-disabled')).toBe('true')
  })
  it('emits numeric group and zero rate rather than converting zero to all', async () => {
    render()
    ;(await open('分组筛选'))('混合模型').click()
    ;(await open('倍率筛选'))('0×').click()
    expect(wrapper.emitted('update:groupId')?.[0]).toEqual([41])
    expect(wrapper.emitted('update:rate')?.[0]).toEqual([0])
    await wrapper.setProps({ rate: 0 })
    ;(await open('倍率筛选'))('全部倍率').click()
    expect(wrapper.emitted('update:rate')?.[1]).toEqual(['all'])
  })
  it('preserves the searchable exact model text and keeps all as a way out', async () => {
    render({ platform: 'openai', groupId: 41 })
    await wrapper.get('input').setValue('provider/Model-2')
    expect(wrapper.emitted('update:search')?.[0]).toEqual(['provider/Model-2'])
    const group = await open('分组筛选')
    expect(group('全部分组').getAttribute('aria-disabled')).toBe('false')
    expect(group('混合模型').getAttribute('aria-disabled')).toBe('false')
    expect(group('Claude').getAttribute('aria-disabled')).toBe('true')
  })
  it('does not draw a facet that could change nothing, unless a link already set it', async () => {
    render({ platforms: ['openai'], groups: [groups[0]], rates: [0] })
    expect(wrapper.findAll('[data-facet]')).toHaveLength(0)
    await wrapper.setProps({ groupId: 41 })
    expect(wrapper.findAll('[data-facet]').map(facet => facet.attributes('data-facet'))).toEqual(['group'])
  })
})
