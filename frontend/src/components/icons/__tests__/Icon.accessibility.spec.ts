import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import Icon from '../Icon.vue'

describe('icon names', () => {
  it('keeps a decorative icon out of the reading order', () => {
    const icon = mount(Icon, { props: { name: 'clipboard' } })
    expect(icon.attributes('focusable')).toBe('false')
    expect(icon.attributes('aria-hidden')).toBe('true')
  })

  it('preserves the accessible name of a data symbol', () => {
    const icon = mount(Icon, {
      props: { name: 'arrowDown' },
      attrs: { role: 'img', 'aria-label': 'Input tokens' }
    })
    expect(icon.attributes('aria-hidden')).toBeUndefined()
    expect(icon.attributes('aria-label')).toBe('Input tokens')
  })
})
