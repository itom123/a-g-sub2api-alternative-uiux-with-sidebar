import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

type NavigationGuard = (
  to: Record<string, any>,
  from: Record<string, any>,
  next: ReturnType<typeof vi.fn>
) => Promise<void>

const routerHarness = vi.hoisted(() => ({
  guard: null as NavigationGuard | null,
}))

const authStore = vi.hoisted(() => ({
  checkAuth: vi.fn(),
  awaitHarnessOwner: vi.fn(),
  harnessOwnerId: null as number | null,
  harnessApplicantId: null as number | null,
  user: undefined as { applications_enabled?: boolean } | undefined,
  isAuthenticated: true,
  isAdmin: false,
  isSimpleMode: false,
  hasPendingAuthSession: false,
}))

const appStore = vi.hoisted(() => ({
  siteName: 'Sub2API',
  backendModeEnabled: false,
  publicSettingsLoaded: false,
  cachedPublicSettings: null as null | {
    payment_enabled?: boolean
    risk_control_enabled?: boolean
    subscription_enabled?: boolean
    model_check_page_enabled?: boolean
    custom_menu_items?: []
  },
  fetchPublicSettings: vi.fn(),
}))

const subscriptionAccess = vi.hoisted(() => vi.fn())
vi.mock('@/api/payment', () => ({ paymentAPI: { getSubscriptionAccess: subscriptionAccess } }))
beforeEach(() => { subscriptionAccess.mockReset().mockResolvedValue({ data: { allowed: true } }) })

vi.mock('vue-router', () => ({
  createWebHistory: vi.fn(() => ({})),
  createRouter: vi.fn(() => ({
    beforeEach: vi.fn((guard: NavigationGuard) => {
      routerHarness.guard = guard
    }),
    afterEach: vi.fn(),
    onError: vi.fn(),
    beforeResolve: vi.fn(),
  })),
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => authStore,
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => appStore,
}))

vi.mock('@/stores/adminSettings', () => ({
  useAdminSettingsStore: () => ({ customMenuItems: [] }),
}))

vi.mock('@/stores/adminCompliance', () => ({
  useAdminComplianceStore: () => ({
    initialized: true,
    fetchStatus: vi.fn(),
    requireAcknowledgement: vi.fn(),
  }),
}))

vi.mock('@/composables/useNavigationLoading', () => ({
  useNavigationLoadingState: () => ({
    startNavigation: vi.fn(),
    endNavigation: vi.fn(),
    isLoading: { value: false },
  }),
}))

vi.mock('@/composables/useRoutePrefetch', () => ({
  useRoutePrefetch: () => ({
    triggerPrefetch: vi.fn(),
    cancelPendingPrefetch: vi.fn(),
    resetPrefetchState: vi.fn(),
  }),
}))

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}

function runGuard(meta: Record<string, unknown>, path: string, name = path === '/harness' ? 'Harness' : 'FeatureRoute') {
  if (!routerHarness.guard) {
    throw new Error('router guard was not registered')
  }

  const next = vi.fn()
  const navigation = routerHarness.guard(
    {
      path,
      fullPath: path,
      name,
      params: {},
      meta: { requiresAuth: true, ...meta },
    },
    {},
    next
  )
  return { navigation, next }
}

describe('feature route guard', () => {
  beforeAll(async () => {
    await import('@/router')
  })

  beforeEach(() => {
    authStore.isAuthenticated = true
    authStore.isAdmin = false
    authStore.harnessOwnerId = null
    authStore.harnessApplicantId = null
    authStore.user = undefined
    authStore.awaitHarnessOwner.mockReset()
    authStore.isSimpleMode = false
    appStore.publicSettingsLoaded = false
    appStore.cachedPublicSettings = null
    appStore.fetchPublicSettings.mockReset()
  })

  it('denies a Harness deep link to ordinary and admin accounts before setting the title', async () => {
    document.title = 'Existing page'
    for (const admin of [false, true]) {
      authStore.isAdmin = admin
      const { navigation, next } = runGuard({}, '/harness')
      await navigation
      expect(next).toHaveBeenCalledWith(admin ? '/admin/dashboard' : '/dashboard')
      expect(document.title).toBe('Existing page')
    }
    expect(subscriptionAccess).not.toHaveBeenCalled()
  })

  it('waits for the live profile before showing the application or owner workspace', async () => {
    authStore.user = { applications_enabled: true }
    const pending = createDeferred<void>()
    authStore.awaitHarnessOwner.mockReturnValueOnce(pending.promise)
    const { navigation, next } = runGuard({}, '/harness')
    expect(next).not.toHaveBeenCalled()
    authStore.harnessOwnerId = 1
    pending.resolve()
    await navigation
    expect(next).toHaveBeenCalledWith()
    expect(appStore.fetchPublicSettings).not.toHaveBeenCalled()

    authStore.harnessOwnerId = null
    authStore.harnessApplicantId = 1
    const applicant = runGuard({}, '/harness')
    await applicant.navigation
    expect(applicant.next).toHaveBeenCalledWith()
  })

  it('waits for the first public-settings request before deciding payment access', async () => {
    const deferred = createDeferred<{ payment_enabled: boolean }>()
    appStore.fetchPublicSettings.mockImplementation(async () => {
      const settings = await deferred.promise
      appStore.cachedPublicSettings = settings
      appStore.publicSettingsLoaded = true
      return settings
    })

    const { navigation, next } = runGuard({ requiresPayment: true }, '/purchase')

    await vi.waitFor(() => expect(appStore.fetchPublicSettings).toHaveBeenCalledTimes(1))
    expect(next).not.toHaveBeenCalled()

    deferred.resolve({ payment_enabled: true })
    await navigation
    expect(next).toHaveBeenCalledOnce()
    expect(next).toHaveBeenCalledWith()
  })

  it.each([
    ['payment', { requiresPayment: true }, '/purchase'],
    ['risk control', { requiresRiskControl: true }, '/admin/risk-control'],
    ['subscription', { requiresSubscription: true }, '/subscriptions'],
  ])('does not treat a failed %s settings load as explicitly disabled', async (_name, meta, path) => {
    authStore.isAdmin = meta.requiresRiskControl === true
    appStore.fetchPublicSettings.mockResolvedValue(null)

    const { navigation, next } = runGuard(meta, path)
    await navigation

    expect(appStore.publicSettingsLoaded).toBe(false)
    expect(next).toHaveBeenCalledOnce()
    expect(next).toHaveBeenCalledWith()
  })

  it.each([
    ['payment', { requiresPayment: true }, { payment_enabled: false }, '/dashboard'],
    [
      'risk control',
      { requiresRiskControl: true },
      { risk_control_enabled: false },
      '/admin/settings',
    ],
    ['subscription', { requiresSubscription: true }, { subscription_enabled: false }, '/dashboard'],
  ])('redirects when loaded settings explicitly disable %s', async (_name, meta, settings, target) => {
    authStore.isAdmin = meta.requiresRiskControl === true
    appStore.cachedPublicSettings = settings
    appStore.publicSettingsLoaded = true

    const { navigation, next } = runGuard(meta, '/feature')
    await navigation

    expect(appStore.fetchPublicSettings).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalledOnce()
    expect(next).toHaveBeenCalledWith(target)
  })
})

describe('subscription route guard (opt-out flag)', () => {
  beforeEach(() => {
    authStore.isAdmin = false
    authStore.isSimpleMode = false
    appStore.publicSettingsLoaded = true
    appStore.fetchPublicSettings.mockReset()
  })

  it.each([
    ['missing key', {}],
    ['explicit true', { subscription_enabled: true }],
  ])('lets /subscriptions through when the flag is %s', async (_name, settings) => {
    appStore.cachedPublicSettings = settings

    const { navigation, next } = runGuard({ requiresSubscription: true }, '/subscriptions')
    await navigation

    expect(next).toHaveBeenCalledOnce()
    expect(next).toHaveBeenCalledWith()
  })

  it('sends admins to the admin dashboard when subscriptions are disabled', async () => {
    authStore.isAdmin = true
    appStore.cachedPublicSettings = { subscription_enabled: false }

    const { navigation, next } = runGuard({ requiresSubscription: true }, '/subscriptions')
    await navigation

    expect(next).toHaveBeenCalledWith('/admin/dashboard')
  })
})

describe('weekly model check route guard (opt-in flag)', () => {
  beforeEach(() => {
    authStore.isAuthenticated = true
    authStore.isAdmin = false
    appStore.publicSettingsLoaded = true
    appStore.cachedPublicSettings = null
    appStore.fetchPublicSettings.mockReset()
  })

  it.each([
    ['missing', {}, '/dashboard'],
    ['false', { model_check_page_enabled: false }, '/dashboard'],
    ['true', { model_check_page_enabled: true }, undefined],
  ])('handles a regular user when the setting is %s', async (_name, settings, target) => {
    appStore.cachedPublicSettings = settings

    const { navigation, next } = runGuard({}, '/weekly-check', 'ModelCheck')
    await navigation

    expect(next).toHaveBeenCalledOnce()
    if (target) expect(next).toHaveBeenCalledWith(target)
    else expect(next).toHaveBeenCalledWith()
  })

  it('lets an administrator through with the setting missing or disabled', async () => {
    authStore.isAdmin = true

    for (const settings of [null, {}, { model_check_page_enabled: false }]) {
      appStore.cachedPublicSettings = settings
      const { navigation, next } = runGuard({}, '/weekly-check', 'ModelCheck')
      await navigation
      expect(next).toHaveBeenCalledWith()
    }
  })

  it('requires sign-in before checking the visibility setting', async () => {
    authStore.isAuthenticated = false
    appStore.publicSettingsLoaded = false

    const { navigation, next } = runGuard({}, '/weekly-check', 'ModelCheck')
    await navigation

    expect(next).toHaveBeenCalledWith({ path: '/login', query: { redirect: '/weekly-check' } })
    expect(appStore.fetchPublicSettings).not.toHaveBeenCalled()
  })
})


describe('subscription account access', () => {
  beforeEach(() => {
    authStore.isAuthenticated = true
    authStore.isAdmin = false
    authStore.harnessOwnerId = null
    authStore.harnessApplicantId = null
    authStore.awaitHarnessOwner.mockReset()
    authStore.isSimpleMode = false
    appStore.publicSettingsLoaded = true
    appStore.cachedPublicSettings = { subscription_enabled: true }
  })

  it.each(['denied', 'unavailable'])('blocks direct navigation when access is %s', async (state) => {
    if (state === 'denied') subscriptionAccess.mockResolvedValue({ data: { allowed: false } })
    else subscriptionAccess.mockRejectedValue(new Error('offline'))
    const { navigation, next } = runGuard({ requiresSubscription: true }, '/subscription')
    await navigation
    expect(next).toHaveBeenCalledWith('/dashboard')
  })

  it('allows administrators without an allowlist lookup', async () => {
    authStore.isAdmin = true
    const { navigation, next } = runGuard({ requiresSubscription: true }, '/subscription')
    await navigation
    expect(next).toHaveBeenCalledWith()
    expect(subscriptionAccess).not.toHaveBeenCalled()
  })
})
