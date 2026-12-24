import { catalogI18n } from '@/__tests__/catalogI18n'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ConfiguredChannels from '../ConfiguredChannels.vue'
import { list, type Channel } from '@/api/admin/channels'
import { getAllIncludingInactive } from '@/api/admin/groups'

vi.mock('@/api/admin/channels', () => ({ list: vi.fn().mockResolvedValue({ items: [{ id: 1, name: '通用', description: '日常任务', status: 'active', group_ids: [8], model_mapping: { openai: { 'gpt-6-luna': 'gpt-6-luna' } }, restrict_models: false }], total: 1 }) }))
vi.mock('@/api/admin/groups', () => ({ getAllIncludingInactive: vi.fn().mockResolvedValue([{ id: 8, name: 'openai-通用', platform: 'openai', rate_multiplier: .3, status: 'active' }]) }))

afterEach(() => vi.clearAllMocks())
describe('configured channel management summary', () => {
  it('shows actual mappings and explains they do not confer personal access', async () => {
    const wrapper = mount(ConfiguredChannels, { props: { search: '' }, global: { plugins: [catalogI18n()], stubs: { RouterLink: true } } })
    await flushPromises()
    expect(wrapper.text()).toContain('不代表管理员个人密钥')
    expect(wrapper.text()).toContain('gpt-6-luna')
    expect(wrapper.text()).toContain('0.3×')
    expect(wrapper.text()).not.toContain('openai-通用')
    await wrapper.setProps({ search: 'missing-model' })
    expect(wrapper.findAll('.configured-channel')).toHaveLength(0)
    await wrapper.setProps({ search: 'luna' })
    expect(wrapper.findAll('.configured-channel')).toHaveLength(1)
    wrapper.unmount()
  })
  it('says in the open that a channel restricts its models, with or without mappings', async () => {
    const channel = { id: 2, name: '编程', description: '', status: 'active', group_ids: [8, 9], model_mapping: {}, restrict_models: true } as unknown as Channel
    vi.mocked(list).mockResolvedValueOnce({ items: [channel], total: 1, page: 1, page_size: 100 } as Awaited<ReturnType<typeof list>>)
    vi.mocked(getAllIncludingInactive).mockResolvedValueOnce([{ id: 8, name: '编程', platform: 'openai', rate_multiplier: .3, status: 'active' }, { id: 9, name: '备用', platform: 'anthropic', rate_multiplier: .5, status: 'inactive' }] as Awaited<ReturnType<typeof getAllIncludingInactive>>)
    const wrapper = mount(ConfiguredChannels, { props: { search: '' }, global: { plugins: [catalogI18n()], stubs: { RouterLink: true } } })
    await flushPromises()
    expect(wrapper.find('.configured-fold').exists()).toBe(false)
    expect(wrapper.get('.configured-state').text()).toBe('已启用限制模型')
    expect(wrapper.get('.configured-restricted').attributes('title')).toContain('该渠道限制模型范围')
    // Several groups: every row has its name, over its platform.
    expect(wrapper.findAll('.configured-name').map(name => name.text())).toEqual(['编程OpenAI', '备用Anthropic'])
    wrapper.unmount()
  })
  it('does not name the only group of a channel twice, and says where a mapping keeps the name', async () => {
    const wrapper = mount(ConfiguredChannels, { props: { search: '' }, global: { plugins: [catalogI18n()], stubs: { RouterLink: true } } })
    await flushPromises()
    expect(wrapper.get('.configured-name').text()).toBe('OpenAI')
    await wrapper.get('.configured-fold').trigger('click')
    expect(wrapper.get('[data-mapping] li').text()).toContain('→ 同名')
    wrapper.unmount()
  })
  it('reports failed refresh instead of implying there are no channels', async () => {
    vi.mocked(list).mockRejectedValueOnce(new Error('temporary failure'))
    const wrapper = mount(ConfiguredChannels, { props: { search: '' }, global: { plugins: [catalogI18n()], stubs: { RouterLink: true } } })
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('配置读取失败')
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.findAll('.configured-channel')).toHaveLength(1)
    // Later failures keep what was read, and say that it is old.
    vi.mocked(list).mockRejectedValueOnce(new Error('temporary failure'))
    await wrapper.vm.refresh()
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('正在显示上次成功的数据')
    expect(wrapper.findAll('.configured-channel')).toHaveLength(1)
    wrapper.unmount()
  })
})
