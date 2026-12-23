import { catalogI18n } from '@/__tests__/catalogI18n'
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PlazaFilterBar from '../PlazaFilterBar.vue'

const groups = [
  { id: 41, name: '混合模型', platform: 'multi', platforms: ['openai', 'deepseek'], rate: 0 },
  { id: 42, name: 'Claude', platform: 'anthropic', rate: .3 }
]
function render(overrides = {}) {
  return mount(PlazaFilterBar, { global: { plugins: [catalogI18n()] }, props: { platforms: ['openai', 'deepseek', 'anthropic'], groups, rates: [0, .3], platform: 'all', groupId: 'all', rate: 'all', search: '', ...overrides } })
}
describe('compact faceted price filters', () => {
  it('keeps concrete providers in a composite group available', () => {
    const wrapper = render({ groupId: 41, rate: 0 })
    const provider = wrapper.get('select[aria-label="供应商筛选"]')
    expect(provider.get('option[value="openai"]').attributes('disabled')).toBeUndefined()
    expect(provider.get('option[value="deepseek"]').attributes('disabled')).toBeUndefined()
    expect(provider.get('option[value="anthropic"]').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })
  it('emits numeric group and zero rate rather than converting zero to all', async () => {
    const wrapper = render()
    await wrapper.get('select[aria-label="分组筛选"]').setValue('41')
    await wrapper.get('select[aria-label="倍率筛选"]').setValue('0')
    expect(wrapper.emitted('update:groupId')?.[0]).toEqual([41])
    expect(wrapper.emitted('update:rate')?.[0]).toEqual([0])
    await wrapper.get('select[aria-label="倍率筛选"]').setValue('all')
    expect(wrapper.emitted('update:rate')?.[1]).toEqual(['all'])
    wrapper.unmount()
  })
  it('preserves the searchable exact model text and keeps all as a way out', async () => {
    const wrapper = render({ platform: 'openai', groupId: 41 })
    await wrapper.get('input[type="search"]').setValue('provider/Model-2')
    expect(wrapper.emitted('update:search')?.[0]).toEqual(['provider/Model-2'])
    expect(wrapper.get('select[aria-label="分组筛选"] option[value="all"]').attributes('disabled')).toBeUndefined()
    expect(wrapper.get('select[aria-label="分组筛选"] option[value="41"]').attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })
})
