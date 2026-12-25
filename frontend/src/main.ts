import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import i18n, { initI18n } from './i18n'
import { useAppStore } from '@/stores/app'
import { DEFAULT_SITE_NAME, updateFavicon } from '@/utils/branding'
import { keepPageSize } from '@/utils/touch'
import './style.css'
// Chinese in one sharp face for every visitor: Noto Sans SC, self-hosted in unicode-range slices (OFL-1.1).
import '@fontsource-variable/noto-sans-sc'
import './styles/ag-tokens.css'
import './styles/goblin.css'
import './styles/ag-system.css'
import './styles/ag-composition.css'
import './styles/ag-overlays.css'
import { observeFieldHints } from '@/utils/fieldHints'
import { observeIconOnlyButtons } from '@/utils/iconOnlyButtons'
import { loadCurrencyRate, scheduleCurrencyRateCheck } from '@/utils/currency'

function initThemeClass() {
  const savedTheme = localStorage.getItem('theme')
  const shouldUseDark =
    savedTheme === 'dark' ||
    (!savedTheme && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', shouldUseDark)
}

function initVitePreloadErrorRecovery() {
  // 热升级/滚动发版后，已打开的旧标签页按需加载已被新版本替换的静态资源时，
  // 后端对缺失的 /assets/* 返回 404 + no-store，此处与 router.onError 共享
  // 10 秒防死循环保护，自动刷新一次拉取最新 index.html。
  window.addEventListener('vite:preloadError', (event) => {
    const reloadKey = 'chunk_reload_attempted'
    const lastReload = sessionStorage.getItem(reloadKey)
    const now = Date.now()
    if (!lastReload || now - parseInt(lastReload, 10) > 10000) {
      event.preventDefault()
      sessionStorage.setItem(reloadKey, now.toString())
      window.location.reload()
    }
  })
}

async function bootstrap() {
  // Apply theme class globally before app mount to keep all routes consistent.
  initThemeClass()
  keepPageSize()
  initVitePreloadErrorRecovery()

  const app = createApp(App)
  const pinia = createPinia()
  app.use(pinia)

  // Initialize settings from injected config BEFORE mounting (prevents flash)
  // This must happen after pinia is installed but before router and i18n
  const appStore = useAppStore()
  appStore.initFromInjectedConfig()
  if (!appStore.publicSettingsLoaded) await appStore.fetchPublicSettings()

  // Set document title immediately after config is loaded
  if (appStore.siteName && appStore.siteName !== DEFAULT_SITE_NAME) {
    document.title = `${appStore.siteName} - AI API Gateway`
  }
  updateFavicon(appStore.siteLogo)

  const entry = router.resolve(router.options.history.location)
  await initI18n(entry.meta.requiresAdmin === true)
  await loadCurrencyRate()
  scheduleCurrencyRateCheck()

  app.use(router)
  app.use(i18n)

  // 等待路由器完成初始导航后再挂载，避免竞态条件导致的空白渲染
  await router.isReady()
  app.mount('#app')
  // Icon-only buttons are drawn square (ag-system.css); upstream views do not mark them, so mark them here.
  observeIconOnlyButtons()
  observeFieldHints()
}

bootstrap()
