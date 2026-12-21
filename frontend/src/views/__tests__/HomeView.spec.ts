import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, RouterLinkStub } from '@vue/test-utils'

import HomeView from '../HomeView.vue'
import GoblinLanding from '@/components/goblin/GoblinLanding.vue'

const { appStore, authStore } = vi.hoisted(() => ({
  appStore: {
    cachedPublicSettings: {} as Record<string, unknown>,
    siteName: 'Test site',
    publicSettingsLoaded: true,
    fetchPublicSettings: vi.fn(),
  },
  authStore: { isAuthenticated: false, isAdmin: false, checkAuth: vi.fn() },
}))

vi.mock('@/stores', () => ({ useAppStore: () => appStore, useAuthStore: () => authStore }))
vi.mock('@/stores/app', () => ({ useAppStore: () => appStore }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => authStore }))
vi.mock('vue-i18n', async (importOriginal) => ({ ...(await importOriginal<typeof import('vue-i18n')>()), useI18n: () => ({ t: (key: string) => key }) }))

const stubs = {
  RouterLink: RouterLinkStub,
  AgGlitchMark: true,
  LocaleSwitcher: { template: '<button data-testid="locale" />' },
  ThemeToggle: { template: '<button data-testid="theme" />' },
  IpCheckTerminal: { template: '<section data-testid="ip-check" />' },
}

function mountHome(settings: Record<string, unknown> = {}) {
  appStore.cachedPublicSettings = { site_name: 'Test site', ...settings }
  return mount(HomeView, { global: { stubs } })
}

describe('public home', () => {
  beforeEach(() => {
    authStore.isAuthenticated = false
    authStore.isAdmin = false
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList)
  })

  it('still lets an administrator replace the page with their own HTML or URL', () => {
    expect(mountHome({ home_content: '<main data-testid="custom">Custom</main>' }).find('[data-testid="custom"]').exists()).toBe(true)
    expect(mountHome({ home_content: 'https://example.com/home' }).get('iframe').attributes('src')).toBe('https://example.com/home')
  })

  // Owner, 6 December 2026: the IP check and nothing else — no game, model plaza, pricing, docs or anything about the
  // business — whatever the compact-home or feature settings say.
  it('shows the IP check and nothing about the business, in every mode', () => {
    for (const settings of [{}, { compact_home_enabled: true, model_plaza_enabled: true, doc_url: 'https://docs.example.com', available_channels_enabled: true, channel_monitor_enabled: true }]) {
      const wrapper = mountHome(settings)
      expect(wrapper.findComponent(GoblinLanding).exists()).toBe(true)
      expect(wrapper.find('[data-testid="ip-check"]').exists()).toBe(true)
      const links = wrapper.findAllComponents(RouterLinkStub).map((link) => link.props('to'))
      expect(links).toEqual(['/home', '/login'])
      expect(wrapper.find('a[href^="http"]').exists()).toBe(false)
      expect(wrapper.text()).not.toMatch(/arcade|plaza|currency|pricing|channels|monitor|docs/i)
      expect(wrapper.findAll('a[href]').map((a) => a.attributes('href'))).toEqual([])
    }
  })

  it('lets members in: sign-in for visitors, their dashboard once signed in', () => {
    const entry = (wrapper: ReturnType<typeof mountHome>) => wrapper.findAllComponents(RouterLinkStub).at(-1)!.props('to')
    expect(entry(mountHome())).toBe('/login')
    authStore.isAuthenticated = true
    expect(entry(mountHome())).toBe('/dashboard')
    authStore.isAdmin = true
    expect(entry(mountHome())).toBe('/admin/dashboard')
  })
})
