import { afterEach, describe, expect, it, vi } from 'vitest'
import { desktopRequest } from '@/api/desktop'

const auth = vi.hoisted(() => ({ checkAuth: vi.fn(), isAuthenticated: false, isAdmin: false, isSimpleMode: false }))
vi.mock('@/api/client', () => ({ apiClient: {} }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ siteName: 'AG', backendModeEnabled: false, cachedPublicSettings: null }) }))
vi.mock('@/stores/adminSettings', () => ({ useAdminSettingsStore: () => ({ customMenuItems: [] }) }))
vi.mock('@/stores/adminCompliance', () => ({ useAdminComplianceStore: () => ({}) }))
vi.mock('@/composables/useNavigationLoading', () => ({
  useNavigationLoadingState: () => ({ startNavigation: vi.fn(), endNavigation: vi.fn() })
}))
vi.mock('@/composables/useRoutePrefetch', () => ({ useRoutePrefetch: () => ({ triggerPrefetch: vi.fn() }) }))
vi.mock('@/views/auth/LoginView.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/views/auth/DesktopAuthorizeView.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/router/title', () => ({ resolveRouteDocumentTitle: () => 'AG_>' }))

afterEach(() => { vi.restoreAllMocks() })

describe('AG_> login', () => {
  it('returns a non-admin user to the original validated consent request after sign-in', async () => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const { default: router } = await import('@/router')
    const params = {
      client_id: 'ag-desktop', response_type: 'code', redirect_uri: 'http://127.0.0.1:54321/ag/callback',
      state: 'a_-'.repeat(14) + 's', code_challenge: 'b_-'.repeat(14) + 'p', code_challenge_method: 'S256'
    }
    const path = '/oauth/desktop/authorize?' + new URLSearchParams(params)
    await router.push(path)
    const login = router.currentRoute.value
    expect(login.path).toBe('/login')
    expect(login.query.redirect).toBe(path)
    // Simulate a fresh load of the sign-in URL, including a round trip through its encoded query.
    const redirect = router.resolve(login.fullPath).query.redirect
    expect(redirect).toBe(path)
    auth.isAuthenticated = true
    await router.push(String(redirect))
    expect(router.currentRoute.value.name).toBe('DesktopAuthorize')
    expect(router.currentRoute.value.meta.title).toBe('AG_>')
    expect(desktopRequest(router.currentRoute.value.query)).toEqual(desktopRequest(params))
  })
})
