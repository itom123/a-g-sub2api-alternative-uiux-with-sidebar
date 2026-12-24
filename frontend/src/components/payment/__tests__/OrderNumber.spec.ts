import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import OrderNumber from '../OrderNumber.vue'

describe('OrderNumber', () => {
  it.each([
    ['sub2_20261223fixt0901', ['sub2_', '20261223', 'fixt0901']],
    ['sub2_42', ['sub2_', '42']],
    ['#901', ['#901']],
  ])('may break %s after its prefix and its date only, and reads as one word', (value, parts) => {
    const wrapper = mount(OrderNumber, { props: { value } })
    expect(wrapper.text()).toBe(value)
    expect(wrapper.element.innerHTML.replace(/<!--.*?-->/g, '').split('<wbr>')).toEqual(parts)
  })
})
