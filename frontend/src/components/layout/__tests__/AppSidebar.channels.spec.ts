import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount, RouterLinkStub } from '@vue/test-utils'
import { nextTick, reactive } from 'vue'
import AppSidebar from '../AppSidebar.vue'

const prefetch = vi.hoisted(() => ({ triggerPrefetch: vi.fn(), cancelPendingPrefetch: vi.fn() }))
vi.mock('@/composables/useRoutePrefetch', () => ({ useRoutePrefetch: () => prefetch }))

const auth = reactive({ isAdmin: true, isSimpleMode: true })
const app = reactive({
  siteName: 'AG',
  sidebarScrollTop: 0,
  publicSettingsLoaded: true,
  cachedPublicSettings: {
    available_channels_enabled: true,
    channel_monitor_enabled: true
  }
})

vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('@/stores', () => ({
  useAppStore: () => app,
  useAuthStore: () => auth,
  useOnboardingStore: () => ({}),
  useAdminSettingsStore: () => ({ customMenuItems: [], fetch: vi.fn() })
}))
vi.mock('vue-router', () => ({
  useRoute: () => ({ path: '/admin/channels/monitor' }),
  useRouter: () => ({})
}))
vi.mock('@/api/payment', () => ({ paymentAPI: { getSubscriptionAccess: async () => ({ data: { allowed: false } }) } }))
vi.mock('@/composables/useTelegramAvailability', () => ({ useTelegramAvailability: () => ({ telegramAvailable: { value: false } }) }))
vi.mock('vue-i18n', async (importOriginal) => ({ ...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/composables/useBatchImageAccess', () => ({
  useBatchImageAccess: () => ({ canUseBatchImage: { value: false }, refreshBatchImageAccess: vi.fn() })
}))
vi.mock('@/components/common/VersionBadge.vue', () => ({ default: { template: '<span />' } }))

enableAutoUnmount(afterEach)

function renderLinks() {
  const wrapper = mount(AppSidebar, { global: { stubs: { RouterLink: RouterLinkStub } } })
  return Object.assign(() => wrapper.findAllComponents(RouterLinkStub).map((link) => link.props('to')), { wrapper })
}

describe('channel navigation', () => {
  beforeEach(() => {
    auth.isAdmin = true
    auth.isSimpleMode = true
    app.cachedPublicSettings = { available_channels_enabled: true, channel_monitor_enabled: true }
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('waits for pointer or keyboard intent and cancels crossings and clicks', async () => {
    vi.useFakeTimers()
    prefetch.triggerPrefetch.mockClear()
    const { wrapper } = renderLinks()
    const link = wrapper.get('[data-prefetch-path="/monitor"]')
    await link.trigger('pointerenter')
    await vi.advanceTimersByTimeAsync(90)
    await link.trigger('pointerleave')
    await vi.advanceTimersByTimeAsync(150)
    expect(prefetch.triggerPrefetch).not.toHaveBeenCalled()
    await link.trigger('pointerenter')
    await vi.advanceTimersByTimeAsync(100)
    await link.get('.sidebar-label').trigger('pointerenter')
    await vi.advanceTimersByTimeAsync(50)
    expect(prefetch.triggerPrefetch).toHaveBeenCalledWith(expect.anything(), '/monitor')
    await link.trigger('pointerleave')
    await link.trigger('focus')
    await vi.advanceTimersByTimeAsync(150)
    expect(prefetch.triggerPrefetch).toHaveBeenCalledTimes(2)
    await link.trigger('blur')
    await link.trigger('focus')
    await link.trigger('click')
    await vi.advanceTimersByTimeAsync(150)
    expect(prefetch.triggerPrefetch).toHaveBeenCalledTimes(2)
  })

  it.each([true, false])('honors both public switches independently in simple mode (admin=%s)', async (isAdmin) => {
    auth.isAdmin = isAdmin
    const links = renderLinks()
    expect(links()).toContain('/available-channels')
    expect(links()).toContain('/monitor')
    expect(links().includes('/admin/channels/monitor')).toBe(isAdmin)
    expect(links()).not.toContain('/admin/channels/pricing')
    expect(links()).not.toContain('/subscriptions')

    app.cachedPublicSettings.channel_monitor_enabled = false
    await nextTick()
    expect(links()).toContain('/available-channels')
    expect(links()).not.toContain('/monitor')
    expect(links()).not.toContain('/admin/channels/monitor')

    app.cachedPublicSettings = { available_channels_enabled: false, channel_monitor_enabled: true }
    await nextTick()
    expect(links()).not.toContain('/available-channels')
    expect(links()).toContain('/monitor')
    expect(links().includes('/admin/channels/monitor')).toBe(isAdmin)
  })

  it('keeps one copy of each link across both full admin views', async () => {
    auth.isSimpleMode = false
    const links = renderLinks()
    const consoleLinks = links()
    await links.wrapper.get('[data-testid="console-switch"] button:last-child').trigger('click')
    const allLinks = [...consoleLinks, ...links()]
    for (const path of ['/available-channels', '/monitor', '/admin/channels/monitor', '/admin/channels/pricing']) {
      expect(allLinks.filter((link) => link === path)).toHaveLength(1)
    }
  })
})
