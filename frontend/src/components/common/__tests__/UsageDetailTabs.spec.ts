import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { describe, expect, it } from 'vitest'
import en from '@/i18n/locales/en/dashboard'
import zh from '@/i18n/locales/zh/dashboard'
import UsageDetailTabs from '../UsageDetailTabs.vue'

describe('Usage detail tabs', () => {
  for (const locale of ['zh', 'en'] as const) {
    it.each([true, false])('moves focus to a selected tab in ' + locale + ' with ranking %s', async ranking => {
      const i18n = createI18n({ legacy: false, locale, messages: { en, zh } })
      const wrapper = mount(UsageDetailTabs, {
        attachTo: document.body,
        global: { plugins: [i18n] },
        props: { active: 'usage', label: 'Usage', ranking },
      })
      const tabs = wrapper.findAll('[role="tab"]')
      expect(tabs).toHaveLength(ranking ? 3 : 2)
      expect(tabs[0].attributes('aria-selected')).toBe('true')
      expect(tabs[1].text()).toBe((locale === 'en' ? en : zh).usage.tabs.errors)
      expect(tabs[1].get('svg').attributes('data-ag-icon')).toBe('exclamationTriangle')
      await tabs[0].trigger('keydown', { key: 'End' })
      expect(wrapper.emitted('change')?.[0]).toEqual([ranking ? 'ranking' : 'errors'])
      expect(document.activeElement).toBe(tabs.at(-1)!.element)
      await wrapper.setProps({ active: 'errors' })
      expect(tabs.filter(tab => tab.attributes('tabindex') === '0')).toEqual([tabs[1]])
      await tabs[1].trigger('keydown', { key: 'Home' })
      expect(wrapper.emitted('change')?.[1]).toEqual(['usage'])
      wrapper.unmount()
    })
  }
})
