import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { useStepUp } from '@/composables/useStepUp'
import TotpStepUpDialog from '../TotpStepUpDialog.vue'

const { stepUp, showError } = vi.hoisted(() => ({ stepUp: vi.fn(), showError: vi.fn() }))
vi.mock('@/api', () => ({ totpAPI: { stepUp } }))
vi.mock('@/stores', () => ({ useAppStore: () => ({ showError }) }))
vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string, p?: { position: number }) => key + (p?.position ?? '') })
}))

async function open() {
  const trigger = document.createElement('button')
  document.body.appendChild(trigger)
  trigger.focus()
  const controller = useStepUp()
  const wrapper = mount(TotpStepUpDialog, { props: { controller }, attachTo: document.body })
  const result = controller.prompt()
  await nextTick()
  const cells = wrapper.findAll<HTMLInputElement>('input[maxlength="1"]')
  return { result, cells, trigger, wrapper, close: () => { wrapper.unmount(); trigger.remove() } }
}

describe('Step-up verification', () => {
  it('names six cells and keeps keyboard focus in the active dialog until Escape', async () => {
    const { wrapper, trigger, cells, result, close } = await open()
    try {
      const dialog = wrapper.get('[role="dialog"]')
      expect(dialog.attributes('aria-labelledby')).toBe(wrapper.get('h3').attributes('id'))
      expect(dialog.attributes('aria-labelledby')).toBeTruthy()
      expect(cells.map(input => input.attributes('aria-label'))).toEqual(
        Array.from({ length: 6 }, (_, index) => 'profile.totp.loginDigit' + (index + 1))
      )
      expect(document.activeElement).toBe(cells[0].element)
      await cells[0].trigger('keydown', { key: 'Tab', shiftKey: true })
      expect(document.activeElement).toBe(wrapper.get('button').element)
      await wrapper.get('button').trigger('keydown', { key: 'Tab' })
      expect(document.activeElement).toBe(cells[0].element)
      await cells[0].trigger('keydown', { key: 'Escape' })
      await expect(result).resolves.toBe(false)
      expect(document.activeElement).toBe(trigger)
    } finally {
      close()
    }
  })

  it('clears rejected digits and accepts one complete retry', async () => {
    stepUp.mockRejectedValueOnce(new Error('Try again')).mockResolvedValueOnce({})
    const { cells, result, wrapper, close } = await open()
    try {
      await cells[0].setValue('a')
      expect(cells[0].element.value).toBe('')
      await cells[0].trigger('keydown', { key: 'ArrowRight' })
      expect(document.activeElement).toBe(cells[1].element)
      await cells[1].trigger('keydown', { key: 'Backspace' })
      expect(document.activeElement).toBe(cells[0].element)
      await cells[0].trigger('paste', { clipboardData: { getData: () => '123 456' } })
      await flushPromises()
      expect(stepUp).toHaveBeenCalledWith('123456')
      expect(showError).toHaveBeenCalledWith('Try again')
      expect(cells.every(cell => cell.element.value === '')).toBe(true)
      expect(document.activeElement).toBe(cells[0].element)
      await wrapper.get('input[autocomplete="one-time-code"]').setValue('098765')
      await expect(result).resolves.toBe(true)
      expect(stepUp.mock.calls).toEqual([['123456'], ['098765']])
      expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    } finally {
      close()
    }
  })
})
