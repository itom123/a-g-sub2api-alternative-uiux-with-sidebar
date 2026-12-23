import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import StatusCodePicker from '../StatusCodePicker.vue'

const app = vi.hoisted(() => ({ showError: vi.fn(), showInfo: vi.fn() }))
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)
beforeEach(() => vi.clearAllMocks())

const render = (selected: number[] = []) =>
  mount(StatusCodePicker, {
    props: { modelValue: selected },
    attachTo: document.body,
    global: { stubs: { teleport: true } }
  })

describe('account HTTP codes', () => {
  it('keeps the supplied array intact and exposes selection state on each control', async () => {
    const original = [502, 401]
    const wrapper = render(original)
    const presets = wrapper.findAll('.ag-choice')
    expect(presets).toHaveLength(7)
    expect(presets[0].attributes('aria-pressed')).toBe('true')
    expect(presets[1].attributes('aria-pressed')).toBe('false')
    expect(original).toEqual([502, 401])
    await presets[1].trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[[401, 403, 502]]])
    await wrapper.setProps({ modelValue: [401, 403, 502] })
    await presets[0].trigger('click')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([[403, 502]])
    expect(original).toEqual([502, 401])
  })

  it.each([429, 529])('confirms %i from either source and leaves canceled changes alone', async code => {
    const wrapper = render()
    const button = wrapper.findAll('.ag-choice').find(item => item.text().includes(String(code)))!
    await button.trigger('click')
    const dialog = wrapper.getComponent(ConfirmDialog)
    expect(dialog.props('message')).toBe('admin.accounts.customErrorCodes' + code + 'Warning')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    dialog.vm.$emit('cancel')
    await nextTick()
    expect(wrapper.findComponent(ConfirmDialog).exists()).toBe(false)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    const input = wrapper.get('input')
    await input.setValue(String(code))
    await input.trigger('keydown', { key: 'Enter' })
    wrapper.getComponent(ConfirmDialog).vm.$emit('confirm')
    await nextTick()
    expect(wrapper.emitted('update:modelValue')).toEqual([[[code]]])
    expect(input.element.value).toBe('')
    await wrapper.setProps({ modelValue: [code] })
    await button.trigger('click')
    expect(wrapper.findComponent(ConfirmDialog).exists()).toBe(false)
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([[]])
  })

  it('rejects fractions, out-of-range values and duplicates without submitting the account form', async () => {
    const wrapper = render([401])
    const input = wrapper.get('input')
    for (const code of ['', '99', '600', '420.5', '401']) {
      await input.setValue(code)
      const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
      input.element.dispatchEvent(enter)
      expect(enter.defaultPrevented).toBe(true)
    }
    expect(app.showError).toHaveBeenCalledTimes(4)
    expect(app.showInfo).toHaveBeenCalledWith('admin.accounts.errorCodeExists')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    await input.setValue('418')
    await wrapper.get('button[aria-label="admin.accounts.addErrorCode"]').trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[[401, 418]]])
  })
})
