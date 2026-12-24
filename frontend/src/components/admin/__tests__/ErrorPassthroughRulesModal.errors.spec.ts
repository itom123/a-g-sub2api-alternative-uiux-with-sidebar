import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import ErrorPassthroughRulesModal from '../ErrorPassthroughRulesModal.vue'

const mocks = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), showError: vi.fn(), showSuccess: vi.fn() }))
vi.mock('@/api/admin', () => ({ adminAPI: { errorPassthrough: { list: mocks.list, create: mocks.create } } }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showError: mocks.showError, showSuccess: mocks.showSuccess }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)
beforeEach(() => vi.resetAllMocks())

async function openRules() {
  const wrapper = mount(ErrorPassthroughRulesModal, {
    props: { show: false },
    attachTo: document.body,
    global: { stubs: {
      BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /><slot name="footer" /></div>' },
      ConfirmDialog: true, Icon: true
    } }
  })
  await wrapper.setProps({ show: true })
  await flushPromises()
  return wrapper
}

describe('error passthrough rules: what went wrong', () => {
  it('never calls an unread list empty, and reads it again on request', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.list.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce([])
    const wrapper = await openRules()
    expect(wrapper.text()).toContain('admin.errorPassthrough.failedToLoad')
    expect(wrapper.text()).not.toContain('admin.errorPassthrough.noRules')
    await wrapper.get('[data-testid="empty-retry"]').trigger('click')
    await flushPromises()
    expect(mocks.list).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('admin.errorPassthrough.noRules')
    expect(wrapper.find('[data-testid="empty-retry"]').exists()).toBe(false)
  })

  it('says at the fields what is missing, sends nothing, and forgets it with the first letter', async () => {
    mocks.list.mockResolvedValue([])
    const wrapper = await openRules()
    await wrapper.get('[data-testid="error-rule-add"]').trigger('click')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(mocks.create).not.toHaveBeenCalled()
    const name = wrapper.get('input[placeholder="admin.errorPassthrough.form.namePlaceholder"]')
    const codes = wrapper.get('[placeholder="admin.errorPassthrough.form.errorCodesPlaceholder"]')
    const words = wrapper.get('[placeholder="admin.errorPassthrough.form.keywordsPlaceholder"]')
    for (const field of [name, codes, words]) expect(field.attributes('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(name.element)
    expect(wrapper.get(`[id="${name.attributes('aria-describedby')}"]`).text()).toBe('admin.errorPassthrough.nameRequired')
    expect(wrapper.get(`[id="${words.attributes('aria-describedby')}"]`).text()).toBe('admin.errorPassthrough.conditionsRequired')

    await name.setValue('New rule')
    expect(name.attributes('aria-invalid')).toBeUndefined()
    await wrapper.get('form').trigger('submit')
    expect(mocks.create).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(codes.element)

    await words.setValue('quota')
    expect(wrapper.findAll('[role="alert"]')).toHaveLength(0)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(mocks.create).toHaveBeenCalledOnce()
    expect(mocks.create.mock.calls[0][0]).toMatchObject({ name: 'New rule', error_codes: [], keywords: ['quota'] })
  })
})
