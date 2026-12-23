import { iconPaths } from '@/components/icons/iconPaths'
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import AutoRefreshButton from '../AutoRefreshButton.vue'

vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({ t: (key: string) => key })
}))

describe('AutoRefreshButton', () => {
  // Pages pair this with a manual refresh button; a timer glyph keeps the two apart.
  it('shows a timer glyph, not a second refresh glyph', () => {
    const wrapper = mount(AutoRefreshButton, {
      props: { enabled: true, intervalSeconds: 30, countdown: 12, intervals: [15, 30] }
    })
    expect(wrapper.find('[data-ag-icon="refresh"]').exists()).toBe(false)
    expect(wrapper.get('[data-ag-icon="clock"] path').attributes('d')).toBe(iconPaths.clock)
    wrapper.unmount()
  })
})
