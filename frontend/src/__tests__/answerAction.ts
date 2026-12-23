import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { expect } from 'vitest'
import ActionDialog from '@/components/common/ActionDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'

/** Exercise one pending confirmation in a view test, including views with stubbed dialogs. */
export async function answerAction(wrapper: VueWrapper, accept = true) {
  const dialogs = wrapper.findAllComponents(ActionDialog)
  expect(dialogs).toHaveLength(1)
  const request = dialogs[0].props('request')
  expect(request.input).toBeUndefined()
  dialogs[0].getComponent(ConfirmDialog).vm.$emit(accept ? 'confirm' : 'cancel')
  await flushPromises()
  expect(wrapper.findComponent(ActionDialog).exists()).toBe(false)
  return request.message
}
