import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount, RouterLinkStub } from '@vue/test-utils'
import { nextTick, reactive } from 'vue'
import AppSidebar from '@/components/layout/AppSidebar.vue'
import { paletteEntries } from '@/navigation/palette'

const auth = reactive({ isAdmin: false, isSimpleMode: false })
const app = reactive({ siteName: 'AG', sidebarScrollTop: 0, publicSettingsLoaded: true, cachedPublicSettings: null as Record<string, unknown> | null })
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('@/stores', () => ({ useAppStore: () => app, useAuthStore: () => auth, useOnboardingStore: () => ({}), useAdminSettingsStore: () => ({ customMenuItems: [], fetch: vi.fn() }) }))
vi.mock('vue-router', () => ({ useRoute: () => ({ path: '/dashboard' }), useRouter: () => ({}) }))
vi.mock('@/api/payment', () => ({ paymentAPI: { getSubscriptionAccess: async () => ({ data: { allowed: false } }) } }))
vi.mock('@/composables/useRoutePrefetch', () => ({ useRoutePrefetch: () => ({ triggerPrefetch: vi.fn(), cancelPendingPrefetch: vi.fn() }) }))
vi.mock('@/composables/useTelegramAvailability', () => ({ useTelegramAvailability: () => ({ telegramAvailable: { value: false } }) }))
vi.mock('@/composables/useBatchImageAccess', () => ({ useBatchImageAccess: () => ({ canUseBatchImage: { value: false }, refreshBatchImageAccess: vi.fn() }) }))
vi.mock('vue-i18n', async (importOriginal) => ({ ...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/components/common/VersionBadge.vue', () => ({ default: { template: '<span />' } }))

enableAutoUnmount(afterEach)

const PAGE = '/weekly-check'
const sidebar = () => mount(AppSidebar, { global: { stubs: { RouterLink: RouterLinkStub } } })
const links = (wrapper: ReturnType<typeof sidebar>) => wrapper.findAllComponents(RouterLinkStub).map(link => link.props('to') as string)
/** Every link of a user: an administrator has two halves of the sidebar. */
async function all(wrapper: ReturnType<typeof sidebar>) {
  const first = links(wrapper), other = wrapper.find('[data-testid="console-switch"] button[aria-selected="false"], [data-testid="console-switch"] button[aria-pressed="false"]')
  if (!other.exists()) return first
  await other.trigger('click')
  return [...first, ...links(wrapper)]
}

describe('the entrance of the weekly check', () => {
  beforeEach(() => {
    sessionStorage.clear()
    Object.assign(auth, { isAdmin: false, isSimpleMode: false })
    app.cachedPublicSettings = { channel_monitor_enabled: true }
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it.each([['missing', {}], ['off', { model_check_page_enabled: false }], ['damaged', { model_check_page_enabled: 'yes?' }]])('leaves no trace for a customer while the switch is %s', async (_name, setting) => {
    app.cachedPublicSettings = { channel_monitor_enabled: true, ...setting }
    const wrapper = sidebar()
    expect(await all(wrapper)).toContain('/monitor')
    expect(links(wrapper)).not.toContain(PAGE)
    expect(wrapper.html()).not.toMatch(/weekly-check|modelCheck/)
    expect(paletteEntries.value.length).toBeGreaterThan(0)
    expect(JSON.stringify(paletteEntries.value)).not.toMatch(/weekly-check|modelCheck/)
  })
  it('appears for a customer as soon as the switch is on, once, directly under the model status', async () => {
    const wrapper = sidebar()
    app.cachedPublicSettings = { channel_monitor_enabled: true, model_check_page_enabled: true }
    await nextTick()
    const found = links(wrapper)
    expect(found.filter(path => path === PAGE)).toHaveLength(1)
    expect(found.indexOf(PAGE)).toBe(found.indexOf('/monitor') + 1)
    expect(paletteEntries.value.map(entry => entry.path)).not.toContain(PAGE)
  })
  it.each([[true, false], [true, true], [false, false], [false, true]])('stands once for an administrator (simple mode %s, switch %s)', async (isSimpleMode, model_check_page_enabled) => {
    Object.assign(auth, { isAdmin: true, isSimpleMode })
    app.cachedPublicSettings = { channel_monitor_enabled: true, model_check_page_enabled }
    expect((await all(sidebar())).filter(path => path === PAGE)).toHaveLength(1)
    expect(paletteEntries.value.map(entry => entry.path)).not.toContain(PAGE)
  })
  it('stands in the sidebar and nowhere else: not in the top bar, on the home page or in the model plaza; only a warning to an administrator leads there too', () => {
    const sources = import.meta.glob(['/src/**/*.{ts,vue}', '!/src/**/__tests__/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>
    const naming = (word: RegExp) => Object.keys(sources).filter(path => word.test(sources[path]!)).sort()
    expect(naming(/weekly-check|['"]ModelCheck['"]/)).toEqual(['/src/components/layout/AppSidebar.vue', '/src/features/model-check/admin/CheckWarning.vue', '/src/navigation/zones.ts', '/src/router/index.ts'])
    expect(naming(/nav\.modelCheck/)).toEqual(['/src/components/layout/AppSidebar.vue'])
  })
})
