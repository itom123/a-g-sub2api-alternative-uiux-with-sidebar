import { createI18n } from 'vue-i18n'

type LocaleCode = 'en' | 'zh'

type LocaleMessages = Record<string, any>

const LOCALE_KEY = 'sub2api_locale'
const DEFAULT_LOCALE: LocaleCode = 'zh'

type Scope = 'shared' | 'admin'
type Loader = () => Promise<{ default: LocaleMessages }>
const localeLoaders: Record<LocaleCode, Record<Scope, Loader>> = {
  en: { shared: () => import('./locales/en/shared'), admin: () => import('./locales/en') },
  zh: { shared: () => import('./locales/zh/shared'), admin: () => import('./locales/zh') }
}

function isLocaleCode(value: string): value is LocaleCode {
  return value === 'en' || value === 'zh'
}

function getDefaultLocale(): LocaleCode {
  const saved = localStorage.getItem(LOCALE_KEY)
  if (saved && isLocaleCode(saved)) {
    return saved
  }

  const browserLang = navigator.language.toLowerCase()
  if (browserLang.startsWith('zh')) {
    return 'zh'
  }

  return DEFAULT_LOCALE
}

export const i18n = createI18n({
  legacy: false,
  locale: getDefaultLocale(),
  fallbackLocale: DEFAULT_LOCALE,
  messages: {},
  // 关闭 HTML 消息告警：文案均为内部定义，不存在 XSS 风险
  warnHtmlMessage: false
})

const loadedLocales = new Map<LocaleCode, Scope>()
let scope: Scope = 'shared'

export async function loadLocaleMessages(locale: LocaleCode): Promise<void> {
  if (loadedLocales.get(locale) === scope) return
  const requested = scope
  const messages = await localeLoaders[locale][requested]()
  // Admin navigation can start while a language switch is in flight.
  if (requested !== scope) return loadLocaleMessages(locale)
  if (loadedLocales.get(locale) !== scope) {
    i18n.global.setLocaleMessage(locale, messages.default)
    loadedLocales.set(locale, scope)
  }
}

// Keep both admin forms available after first use, also on language changes.
export function loadAdminLocaleMessages() {
  scope = 'admin'
  return loadLocaleMessages(getLocale())
}

export async function initI18n(adminRoute = false): Promise<void> {
  if (adminRoute) scope = 'admin'
  const current = getLocale()
  await loadLocaleMessages(current)
  document.documentElement.setAttribute('lang', current)
}

export async function setLocale(locale: string): Promise<void> {
  if (!isLocaleCode(locale)) {
    return
  }

  await loadLocaleMessages(locale)
  i18n.global.locale.value = locale
  localStorage.setItem(LOCALE_KEY, locale)
  document.documentElement.setAttribute('lang', locale)

  // 同步更新浏览器页签标题，使其跟随语言切换
  const { resolveRouteDocumentTitle } = await import('@/router/title')
  const { default: router } = await import('@/router')
  const { useAppStore } = await import('@/stores/app')
  const { useAuthStore } = await import('@/stores/auth')
  const { useAdminSettingsStore } = await import('@/stores/adminSettings')
  const route = router.currentRoute.value
  const appStore = useAppStore()
  const authStore = useAuthStore()
  const adminSettingsStore = useAdminSettingsStore()
  const customMenuItems = [
    ...(appStore.cachedPublicSettings?.custom_menu_items ?? []),
    ...(authStore.isAdmin ? adminSettingsStore.customMenuItems : []),
  ]
  document.title = resolveRouteDocumentTitle(route, appStore.siteName, customMenuItems)
}

export function getLocale(): LocaleCode {
  const current = i18n.global.locale.value
  return isLocaleCode(current) ? current : DEFAULT_LOCALE
}

export const availableLocales = [
  { code: 'en', name: 'English', flag: '🇺🇸' },
  { code: 'zh', name: '中文', flag: '🇨🇳' }
] as const

export default i18n
