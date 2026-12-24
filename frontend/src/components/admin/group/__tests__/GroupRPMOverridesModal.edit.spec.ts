import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import type { AdminGroup } from '@/types'
import GroupRPMOverridesModal from '../GroupRPMOverridesModal.vue'

const mocks = vi.hoisted(() => ({ getGroupRPMOverrides: vi.fn(), batchSetGroupRPMOverrides: vi.fn(), clearGroupRPMOverrides: vi.fn() }))
vi.mock('@/api/admin', () => ({ adminAPI: { groups: mocks } }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showSuccess: vi.fn(), showError: vi.fn() }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)

beforeEach(() => {
  vi.resetAllMocks()
  mocks.getGroupRPMOverrides.mockResolvedValue([
    { user_id: 7, user_email: 'user@example.com', user_name: '', user_status: 'active', rpm_override: 100 }
  ])
})

async function openEditor() {
  const wrapper = mount(GroupRPMOverridesModal, {
    props: { show: false, group: { id: 1, name: 'Group', platform: 'openai' } as AdminGroup },
    global: { stubs: {
      BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /><slot name="footer" /></div>' },
      Icon: true, PlatformIcon: true, Pagination: true
    } }
  })
  await wrapper.setProps({ show: true })
  await flushPromises()
  return wrapper
}

describe('existing RPM override edits', () => {
  it.each(['', '1.5', '-1'])('does not save invalid RPM %j', async (value) => {
    const wrapper = await openEditor()
    await wrapper.get('tbody input[type="number"]').setValue(value)
    expect(wrapper.findAll('button').find(button => button.text() === 'common.save')!.attributes('disabled')).toBeDefined()
    expect(mocks.batchSetGroupRPMOverrides).not.toHaveBeenCalled()
  })

  it.each([['0', 0], ['200', 200], ['1e3', 1000]])('saves %s as %i', async (input, expected) => {
    const wrapper = await openEditor()
    await wrapper.get('tbody input[type="number"]').setValue(input)
    await wrapper.findAll('button').find(button => button.text() === 'common.save')!.trigger('click')
    await flushPromises()
    expect(mocks.batchSetGroupRPMOverrides).toHaveBeenCalledWith(1, [{ user_id: 7, rpm_override: expected }])
  })

  it('asks before it clears every override on the server', async () => {
    const wrapper = await openEditor()
    const buttons = (text: string) => wrapper.findAll('button').filter(button => button.text() === text)
    await buttons('admin.groups.clearAll')[0].trigger('click')
    expect(wrapper.text()).toContain('admin.groups.confirmClearRpm')
    expect(mocks.clearGroupRPMOverrides).not.toHaveBeenCalled()

    await buttons('common.cancel')[0].trigger('click')
    await flushPromises()
    expect(mocks.clearGroupRPMOverrides).not.toHaveBeenCalled()
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)

    await buttons('admin.groups.clearAll')[0].trigger('click')
    await buttons('admin.groups.clearAll')[1].trigger('click')
    await flushPromises()
    expect(mocks.clearGroupRPMOverrides).toHaveBeenCalledWith(1)
    expect(wrapper.findAll('tbody tr')).toHaveLength(0)
  })
})
