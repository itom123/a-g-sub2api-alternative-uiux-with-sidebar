import { nextTick } from 'vue'
import type { VueWrapper } from '@vue/test-utils'
import Select from '@/components/common/Select.vue'

/** A choice of the page (a Select in a title card), found by its test id: what it offers, what is chosen, and choosing. */
export function choice(wrapper: VueWrapper<any>, testid: string) {
  const select = wrapper.findAllComponents(Select).find((item) => item.attributes('data-testid') === testid)
  if (!select) throw new Error(`No choice with the test id ${testid}`)
  return {
    offers: () => (select.props('options') as Array<{ value: unknown }>).map((option) => option.value),
    labels: () => (select.props('options') as Array<{ label: string }>).map((option) => option.label),
    chosen: () => select.props('modelValue'),
    name: () => select.props('ariaLabel'),
    attributes: (name: string) => select.attributes(name),
    choose: async (value: unknown) => { select.vm.$emit('update:modelValue', value); await nextTick() },
  }
}
