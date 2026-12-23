import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/router', () => ({ default: { currentRoute: { value: { meta: {} } } } }))
vi.mock('@/router/title', () => ({ resolveRouteDocumentTitle: () => 'AG' }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ siteName: 'AG' }) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isAdmin: true }) }))
vi.mock('@/stores/adminSettings', () => ({ useAdminSettingsStore: () => ({ customMenuItems: [] }) }))

const originalLang = document.documentElement.lang
const originalTitle = document.title
afterEach(() => {
  document.documentElement.lang = originalLang
  document.title = originalTitle
  localStorage.clear()
  vi.resetModules()
})

describe.each(['en', 'zh'] as const)('message loading in %s', locale => {
  const other = locale === 'en' ? 'zh' : 'en'
  it('keeps user and shared usage labels while deferring the two large admin forms', async () => {
    localStorage.setItem('sub2api_locale', locale)
    const { initI18n, i18n, setLocale, loadAdminLocaleMessages } = await import('../index')
    await initI18n()
    const { te } = i18n.global
    expect(te('admin.usage.allModels', locale)).toBe(true)
    expect(te('usage.allApiKeys', locale)).toBe(true)
    expect(te('admin.accounts.title', locale)).toBe(false)
    expect(te('admin.settings.title', locale)).toBe(false)
    await setLocale(other)
    expect(te('admin.usage.allModels', other)).toBe(true)
    expect(te('admin.settings.title', other)).toBe(false)
    await loadAdminLocaleMessages()
    expect(te('admin.accounts.title', other)).toBe(true)
    await setLocale(locale)
    expect(document.documentElement.lang).toBe(locale)
    expect(te('admin.settings.title', locale)).toBe(true)
    expect(te('admin.accounts.title', locale)).toBe(true)
    expect(te('usage.allApiKeys', locale)).toBe(true)
  }, 30_000)

  it('loads the complete catalog on an admin deep link and preserves both languages', async () => {
    localStorage.setItem('sub2api_locale', locale)
    const { initI18n, i18n, setLocale } = await import('../index')
    await initI18n(true)
    expect(i18n.global.te('admin.settings.title', locale)).toBe(true)
    await setLocale(other)
    expect(i18n.global.te('admin.accounts.title', other)).toBe(true)
    expect(i18n.global.te('admin.settings.title', other)).toBe(true)
  }, 30_000)

  it('keeps the full catalog when navigation coincides with a language switch', async () => {
    localStorage.setItem('sub2api_locale', locale)
    const { initI18n, i18n, setLocale, loadAdminLocaleMessages } = await import('../index')
    await initI18n()
    await Promise.all([setLocale(other), loadAdminLocaleMessages()])
    expect(document.documentElement.lang).toBe(other)
    for (const code of [locale, other]) {
      expect(i18n.global.te('admin.accounts.title', code)).toBe(true)
      expect(i18n.global.te('admin.settings.title', code)).toBe(true)
    }
  }, 30_000)
})
