import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import FactList from '@/components/common/FactList.vue'

describe('FactList', () => {
  it('pairs every name with its value, says what is missing, and leaves out what does not apply', () => {
    const wrapper = mount(FactList, { props: { facts: [
      { label: 'Package', value: 'studio.fixture.transport-1' },
      { label: 'Author', value: '' },
      { label: 'Tokens', value: 0 },
      false,
      { label: 'Last call', value: '1d ago', title: 'Dec 22, 2026', datetime: '2026-12-22T10:00:00Z' },
    ] } })
    expect(wrapper.findAll('dt').map((name) => name.text())).toEqual(['Package', 'Author', 'Tokens', 'Last call'])
    // Places to break a long identifier never add a character to it.
    expect(wrapper.findAll('dd').map((value) => value.element.textContent)).toEqual(['studio.fixture.transport-1', '—', '0', '1d ago'])
    expect(wrapper.get('time').attributes('datetime')).toBe('2026-12-22T10:00:00Z')
    expect(wrapper.findAll('dd')[3].attributes('title')).toBe('Dec 22, 2026')
  })
})
