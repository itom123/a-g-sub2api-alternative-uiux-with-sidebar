import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, shallowMount } from '@vue/test-utils'

vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key }),
}))
enableAutoUnmount(afterEach)


import OpsAlertRulesCard from '../OpsAlertRulesCard.vue'
import { ref } from 'vue'
const { createAlertRule } = vi.hoisted(() => ({ createAlertRule: vi.fn() }))
vi.mock('@vueuse/core', () => ({ useMediaQuery: () => ref(true) }))
vi.mock('@/api', () => ({ adminAPI: { groups: { getAll: vi.fn().mockResolvedValue([]) } } }))
vi.mock('@/api/admin/ops', () => ({ opsAPI: { listAlertRules: vi.fn().mockResolvedValue([]), createAlertRule } }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showError: vi.fn(), showSuccess: vi.fn() }) }))

async function openBlankRule(attachTo?: Element) {
  const pass = { template: '<div><slot name="search" /><slot name="primary" /><slot name="tools" /><slot /></div>' }
  const wrapper = shallowMount(OpsAlertRulesCard, {
    props: { show: true },
    attachTo,
    global: { stubs: { RecordToolbar: pass, SetSection: pass, BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /><slot name="footer" /></div>' } } },
  })
  await flushPromises()
  await wrapper.findAll('button').find(b => b.text().includes('admin.ops.alertRules.create'))!.trigger('click')
  return wrapper
}
async function openRule() {
  const wrapper = await openBlankRule()
  await wrapper.find('input[type="text"]').setValue('Error rate')
  return wrapper
}
describe('alert rule integer durations', () => {
  beforeEach(() => { vi.clearAllMocks() })
  it.each(['1.5', '0.5'])('rejects fractional duration %s before submitting', async value => {
    const wrapper = await openRule()
    const input = wrapper.find(value === '1.5' ? 'input[min="1"][max="1440"]' : 'input[min="0"][max="1440"]')
    await input.setValue(value)
    const save = wrapper.findAll('button').find(b => b.text() === 'common.save')!
    expect(wrapper.text()).toContain(value === '1.5' ? 'admin.ops.alertRules.validation.sustainedRange' : 'admin.ops.alertRules.validation.cooldownRange')
    await save.trigger('click')
    expect(createAlertRule).not.toHaveBeenCalled()
  })
  it('says what a blank rule lacks once a save was tried, not before', async () => {
    const wrapper = await openBlankRule()
    expect(wrapper.text()).not.toContain('admin.ops.alertRules.validation.nameRequired')
    await wrapper.findAll('button').find(b => b.text() === 'common.save')!.trigger('click')
    expect(wrapper.text()).toContain('admin.ops.alertRules.validation.nameRequired')
    expect(createAlertRule).not.toHaveBeenCalled()
  })
  it('puts the cursor into the first wrong field and says each fault under its own field', async () => {
    const wrapper = await openBlankRule(document.body)
    const cooldown = wrapper.get('input[min="0"][max="1440"]')
    await cooldown.setValue('-1')
    const name = wrapper.get('input[type="text"]')
    expect(document.activeElement).not.toBe(name.element)
    await wrapper.findAll('button').find(b => b.text() === 'common.save')!.trigger('click')
    expect(document.activeElement).toBe(name.element)
    for (const [field, words] of [[name, 'nameRequired'], [cooldown, 'cooldownRange']] as const) {
      expect(field.attributes('aria-invalid')).toBe('true')
      expect(document.getElementById(field.attributes('aria-describedby')!)?.textContent).toBe(`admin.ops.alertRules.validation.${words}`)
    }
    expect(createAlertRule).not.toHaveBeenCalled()
  })
  it('allows whole-minute boundaries and a fractional metric threshold', async () => {
    const wrapper = await openRule()
    await wrapper.get('input[min="1"][max="1440"]').setValue('1440')
    await wrapper.get('input[min="0"][max="1440"]').setValue('0')
    await wrapper.get('input[type="number"]:not([min])').setValue('1.25')
    const save = wrapper.findAll('button').find(b => b.text() === 'common.save')!
    expect(save.attributes('disabled')).toBeUndefined()
    await save.trigger('click')
    await flushPromises()
    expect(createAlertRule).toHaveBeenCalledWith(expect.objectContaining({ sustained_minutes: 1440, cooldown_minutes: 0, threshold: 1.25 }))
  })
})
