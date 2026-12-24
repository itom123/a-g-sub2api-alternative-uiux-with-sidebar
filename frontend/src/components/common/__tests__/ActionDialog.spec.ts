import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, effectScope, nextTick } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { useActionDialog } from '@/composables/useActionDialog'
import ActionDialog from '../ActionDialog.vue'
import BaseDialog from '../BaseDialog.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)
afterEach(() => { document.body.replaceChildren() })

const options = { title: 'Review backup', message: 'Replace the current database?', subject: 'demo.sql.gz' }
const Host = defineComponent({
  components: { ActionDialog, BaseDialog },
  template: '<BaseDialog :show="true" title="Backups" @close="close"><button id="open">Open</button><ActionDialog v-if="pendingAction" :request="pendingAction" /></BaseDialog>',
  setup: () => ({ ...useActionDialog(), close: vi.fn() })
})

function showHost() {
  return mount(Host, { attachTo: document.body })
}

describe('action dialog', () => {
  it('allows one decision at a time and ignores actions from an old request', async () => {
    const owner = effectScope()
    const dialog = owner.run(() => useActionDialog())!
    const first = dialog.confirmAction(options)
    const old = dialog.pendingAction.value!
    expect(await dialog.confirmAction(options)).toBe(false)
    old.finish('')
    expect(await first).toBe(true)
    const second = dialog.confirmAction(options)
    old.finish('')
    expect(dialog.pendingAction.value).toBeTruthy()
    owner.stop()
    expect(await second).toBe(false)
    expect(await dialog.confirmAction(options)).toBe(false)
  })

  it('cancels a just-approved action if the view closes before delivery', async () => {
    const owner = effectScope()
    const dialog = owner.run(() => useActionDialog())!
    const result = dialog.confirmAction(options)
    dialog.pendingAction.value!.finish('')
    owner.stop()
    expect(await result).toBe(false)
  })

  it('returns to the parent after Escape and associates the warning with the dialog', async () => {
    const wrapper = showHost()
    await flushPromises()
    const trigger = document.getElementById('open')!
    trigger.focus()
    const answer = wrapper.vm.requestText(options, { label: 'Password', type: 'password', required: true })
    await flushPromises()
    const field = document.querySelector<HTMLInputElement>('input[type="password"]')!
    const dialog = field.closest('[role="dialog"]')!
    expect(document.activeElement).toBe(field)
    expect(field.labels?.[0].textContent).toBe('Password')
    const descriptions = dialog.getAttribute('aria-describedby')!.split(' ')
    expect(descriptions.map(id => document.getElementById(id)?.textContent)).toEqual([options.subject, options.message])
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(await answer).toBeNull()
    expect(wrapper.vm.close).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(trigger)
    expect(document.querySelector('input[type="password"]')).toBeNull()
  })

  it('lets a user submit an empty optional reason, but ignores Enter during composition', async () => {
    const wrapper = showHost()
    const answer = wrapper.vm.requestText(options, { label: 'Reason', type: 'text' })
    await flushPromises()
    const input = document.querySelector('input')!
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true }))
    await nextTick()
    expect(wrapper.vm.pendingAction).toBeTruthy()
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(await answer).toBe('')
  })

  it('selects the complete read-only fallback value for manual copy', async () => {
    const wrapper = showHost()
    const initial = 'demo/model-2'
    const answer = wrapper.vm.requestText(options, { label: 'Model', type: 'text', readOnly: true, initial })
    await flushPromises()
    const field = document.querySelector('input')!
    expect(field.readOnly).toBe(true)
    expect(field.closest('[role="dialog"]')!.querySelectorAll('.modal-footer button')).toHaveLength(1)
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, initial.length])
    wrapper.unmount()
    expect(await answer).toBeNull()
  })
})
