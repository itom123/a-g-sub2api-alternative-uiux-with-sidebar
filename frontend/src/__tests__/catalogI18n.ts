import { createI18n } from 'vue-i18n'
import catalog from '@/i18n/locales/zh/catalog'
import dashboard from '@/i18n/locales/zh/dashboard'

// Price table tests also check which modelPlaza key a cell selects.
// Keep those keys visible and render the catalog labels with real plural rules.
export function catalogI18n() {
  return createI18n({
    legacy: false,
    locale: 'zh',
    messages: { zh: { catalog, availableChannels: dashboard.availableChannels } },
    missing: (_, key) => key,
  })
}
