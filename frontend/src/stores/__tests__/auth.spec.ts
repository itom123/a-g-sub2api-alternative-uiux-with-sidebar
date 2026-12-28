import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useAuthStore } from '@/stores/auth'

// Mock authAPI
const mockLogin = vi.fn()
const mockLogin2FA = vi.fn()
const mockLogout = vi.fn()
const mockGetCurrentUser = vi.fn()
const mockRegister = vi.fn()
const mockRefreshToken = vi.fn()

vi.mock('@/api', () => ({
  authAPI: {
    login: (...args: any[]) => mockLogin(...args),
    login2FA: (...args: any[]) => mockLogin2FA(...args),
    logout: (...args: any[]) => mockLogout(...args),
    getCurrentUser: (...args: any[]) => mockGetCurrentUser(...args),
    register: (...args: any[]) => mockRegister(...args),
    refreshToken: (...args: any[]) => mockRefreshToken(...args),
  },
  isTotp2FARequired: (response: any) => response?.requires_2fa === true,
}))

const fakeUser = {
  id: 1,
  applications_enabled: true,
  username: 'testuser',
  email: 'test@example.com',
  role: 'user' as const,
  balance: 100,
  concurrency: 5,
  status: 'active' as const,
  allowed_groups: null,
  created_at: '2024-01-01',
  updated_at: '2024-01-01',
}

const fakeAdminUser = {
  ...fakeUser,
  id: 2,
  username: 'admin',
  email: 'admin@example.com',
  role: 'admin' as const,
}

const fakeAuthResponse = {
  access_token: 'test-token-123',
  refresh_token: 'refresh-token-456',
  expires_in: 3600,
  token_type: 'Bearer',
  user: { ...fakeUser },
}

function delayProfile() {
  type Profile = { data: typeof fakeUser & { run_mode?: 'standard' | 'simple' } }
  let resolve!: (value: Profile) => void
  let reject!: (error: unknown) => void
  mockGetCurrentUser.mockReturnValueOnce(new Promise<Profile>((ok, fail) => {
    resolve = ok
    reject = fail
  }))
  return { resolve, reject }
}

describe('useAuthStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    vi.useFakeTimers()
    vi.clearAllMocks()
  })

  afterEach(() => {
    useAuthStore().$dispose()
    vi.useRealTimers()
  })

  describe('session changes across tabs', () => {
    const notify = (key: string, newValue: string | null) =>
      window.dispatchEvent(new StorageEvent('storage', { key, newValue }))

    it.each(['same', 'different'])('restores the %s account after peer logout only with a fresh owner signal', async (variant) => {
      const store = useAuthStore()
      mockLogin.mockResolvedValueOnce({ ...fakeAuthResponse, harness_owner: true })
      await store.login({} as Parameters<typeof store.login>[0])
      expect(store.harnessOwnerId).toBe(fakeUser.id)
      localStorage.removeItem('auth_token')
      notify('auth_token', null)
      expect(store.isAuthenticated).toBe(false)
      expect(store.user).toBeNull()
      expect(store.token).toBeNull()
      expect(store.harnessOwnerId).toBeNull()
      // The receiving tab cannot remove the other tab's remaining keys.
      expect(localStorage.getItem('auth_user')).toBe(JSON.stringify(fakeUser))
      localStorage.clear()
      notify('auth_user', null)
      await vi.advanceTimersByTimeAsync(60_000)
      expect(mockGetCurrentUser).not.toHaveBeenCalled()
      const next = variant === 'same' ? fakeUser : fakeAdminUser
      const profile = JSON.stringify({ ...next, harness_owner: true })
      localStorage.setItem('auth_token', fakeAuthResponse.access_token)
      notify('auth_token', fakeAuthResponse.access_token)
      localStorage.setItem('auth_user', profile)
      notify('auth_user', profile)
      expect(store.user?.id).toBe(next.id)
      expect(store.user).not.toHaveProperty('harness_owner')
      expect(store.harnessOwnerId).toBeNull()
      expect(mockGetCurrentUser).not.toHaveBeenCalled()
      mockGetCurrentUser.mockResolvedValueOnce({ data: { ...next, harness_owner: true } })
      await vi.advanceTimersByTimeAsync(60_000)
      expect(mockGetCurrentUser).toHaveBeenCalledTimes(1)
      expect(store.harnessOwnerId).toBe(next.id)
      expect(localStorage.getItem('auth_user')).toBe(JSON.stringify(next))
    })

    it('observes a tab switch during startup and drops the superseded profile', async () => {
      localStorage.setItem('auth_token', fakeAuthResponse.access_token)
      localStorage.setItem('auth_user', JSON.stringify(fakeUser))
      let finish!: (value: unknown) => void
      mockGetCurrentUser.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
      const store = useAuthStore()
      store.checkAuth()
      const ready = store.awaitHarnessOwner()
      const signal = mockGetCurrentUser.mock.calls[0][0] as AbortSignal
      const replacement = JSON.stringify(fakeAdminUser)
      localStorage.setItem('auth_token', 'user-b-access')
      localStorage.setItem('auth_user', replacement)
      notify('auth_user', replacement)
      expect(signal.aborted).toBe(true)
      finish({ data: { ...fakeUser, harness_owner: true } })
      expect(await ready).toBeNull()
      expect(store.user?.id).toBe(fakeAdminUser.id)
      expect(localStorage.getItem('auth_user')).toBe(replacement)
      expect(mockGetCurrentUser).toHaveBeenCalledTimes(1)
      mockGetCurrentUser.mockResolvedValueOnce({ data: fakeAdminUser })
      await store.refreshUser()
      expect(store.harnessOwnerId).toBeNull()
    })

    it('leaves cleanup to the current sign-in even before a peer change event arrives', async () => {
      const store = useAuthStore()
      const input = {} as Parameters<typeof store.login>[0]
      let fail!: (value: unknown) => void
      mockLogin.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject }))
      const stale = store.login(input)
      const replacement = JSON.stringify(fakeAdminUser)
      localStorage.setItem('auth_token', 'user-b-access')
      localStorage.setItem('auth_user', replacement)
      fail({ status: 401 })
      await expect(stale).rejects.toMatchObject({ status: 401 })
      expect(localStorage.getItem('auth_token')).toBe('user-b-access')
      expect(localStorage.getItem('auth_user')).toBe(replacement)
      mockLogin2FA.mockRejectedValueOnce({ status: 401 })
      await expect(store.login2FA('', '')).rejects.toMatchObject({ status: 401 })
      expect(localStorage.getItem('auth_token')).toBeNull()
      expect(localStorage.getItem('auth_user')).toBeNull()
    })
  })

  describe('private Harness access', () => {
    it('waits for the live profile and never persists a positive signal', async () => {
      localStorage.setItem('auth_token', fakeAuthResponse.access_token)
      localStorage.setItem('auth_user', JSON.stringify({ ...fakeUser, harness_owner: true }))
      let finish!: (value: unknown) => void
      mockGetCurrentUser.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
      const store = useAuthStore()
      store.checkAuth()
      expect(store.harnessOwnerId).toBeNull()
      expect(store.user).not.toHaveProperty('harness_owner')
      const ready = store.awaitHarnessOwner()
      finish({ data: { ...fakeUser, harness_owner: true } })
      expect(await ready).toBe(fakeUser.id)
      expect(mockGetCurrentUser).toHaveBeenCalledTimes(1)
      expect(localStorage.getItem('auth_user')).toBe(JSON.stringify(fakeUser))
      mockGetCurrentUser.mockRejectedValueOnce({ status: 503 })
      await expect(store.refreshUser()).rejects.toMatchObject({ status: 503 })
      expect(store.harnessOwnerId).toBeNull()
      expect(store.isAuthenticated).toBe(true)
    })

    it('ignores obsolete login success and failure after a newer account signs in', async () => {
      const store = useAuthStore()
      const input = {} as Parameters<typeof store.login>[0]
      let succeed!: (response: unknown) => void
      let fail!: (reason: unknown) => void
      mockLogin.mockImplementationOnce(() => new Promise(resolve => { succeed = resolve }))
        .mockImplementationOnce(() => new Promise((_, reject) => { fail = reject }))
        .mockResolvedValueOnce({ ...fakeAuthResponse, user: fakeAdminUser })
      const staleSuccess = store.login(input)
      const staleFailure = store.login(input)
      await store.login(input)
      succeed({ ...fakeAuthResponse, harness_owner: true })
      await expect(staleSuccess).rejects.toThrow('Session changed')
      fail(new Error('obsolete'))
      await expect(staleFailure).rejects.toThrow('obsolete')
      expect(store.user?.id).toBe(fakeAdminUser.id)
      expect(store.harnessOwnerId).toBeNull()
      expect(mockGetCurrentUser).not.toHaveBeenCalled()
    })

    it('cannot restore a previous owner after withdrawal, a tab switch or logout', async () => {
      const store = useAuthStore()
      const input = {} as Parameters<typeof store.login>[0]
      for (const reason of ['denied', 'switched', 'logout']) {
        mockLogin.mockResolvedValueOnce({ ...fakeAuthResponse, harness_owner: true })
        await store.login(input)
        expect(store.harnessOwnerId).toBe(fakeUser.id)
        expect(localStorage.getItem('auth_user')).toBe(JSON.stringify(fakeUser))
        let finish!: (value: unknown) => void
        mockGetCurrentUser.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
        const stale = store.refreshUser()
        if (reason === 'denied') store.clearHarnessOwner()
        if (reason === 'switched') {
          const replacement = JSON.stringify(fakeAdminUser)
          localStorage.setItem('auth_user', replacement)
          store.onAuthStorage(new StorageEvent('storage', { key: 'auth_user', newValue: replacement }))
        }
        if (reason === 'logout') {
          mockLogout.mockResolvedValueOnce(undefined)
          await store.logout()
        }
        expect(store.harnessOwnerId).toBeNull()
        finish({ data: { ...fakeUser, harness_owner: true } })
        if (reason === 'logout') await expect(stale).rejects.toThrow('Session changed')
        else await stale
        expect(store.harnessOwnerId).toBeNull()
        if (reason === 'switched') expect(localStorage.getItem('auth_user')).toBe(JSON.stringify(fakeAdminUser))
        if (reason === 'logout') expect(localStorage.getItem('auth_user')).toBeNull()
      }
    })

    it('clears owner access as logout begins and ignores late login completion', async () => {
      const store = useAuthStore()
      const input = {} as Parameters<typeof store.login>[0]
      mockLogin.mockResolvedValueOnce({ ...fakeAuthResponse, harness_owner: true })
      await store.login(input)
      let finish!: () => void
      mockLogout.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve }))
      const logout = store.logout()
      expect(store.harnessOwnerId).toBeNull()
      finish()
      await logout
      let complete!: (response: unknown) => void
      mockLogin.mockImplementationOnce(() => new Promise(resolve => { complete = resolve }))
      const late = store.login(input)
      mockLogout.mockResolvedValueOnce(undefined)
      await store.logout()
      complete({ ...fakeAuthResponse, harness_owner: true })
      await expect(late).rejects.toThrow('Session changed')
      expect(store.harnessOwnerId).toBeNull()
      expect(store.isAuthenticated).toBe(false)
    })
  })

  // --- login ---

  describe('login', () => {
    it('成功登录后设置 token 和 user', async () => {
      mockLogin.mockResolvedValue(fakeAuthResponse)
      const store = useAuthStore()

      await store.login({ email: 'test@example.com', password: '123456' })

      expect(store.token).toBe('test-token-123')
      expect(store.user).toEqual(fakeUser)
      expect(store.isAuthenticated).toBe(true)
      expect(localStorage.getItem('auth_token')).toBe('test-token-123')
      expect(localStorage.getItem('auth_user')).toBe(JSON.stringify(fakeUser))
    })

    it('登录失败时清除状态并抛出错误', async () => {
      mockLogin.mockRejectedValue(new Error('Invalid credentials'))
      const store = useAuthStore()

      await expect(store.login({ email: 'test@example.com', password: 'wrong' })).rejects.toThrow(
        'Invalid credentials'
      )

      expect(store.token).toBeNull()
      expect(store.user).toBeNull()
      expect(store.isAuthenticated).toBe(false)
    })

    it('需要 2FA 时返回响应但不设置认证状态', async () => {
      const twoFAResponse = { requires_2fa: true, temp_token: 'temp-123' }
      mockLogin.mockResolvedValue(twoFAResponse)
      const store = useAuthStore()

      const result = await store.login({ email: 'test@example.com', password: '123456' })

      expect(result).toEqual(twoFAResponse)
      expect(store.token).toBeNull()
      expect(store.isAuthenticated).toBe(false)
    })
  })

  // --- login2FA ---

  describe('login2FA', () => {
    it('2FA 验证成功后设置认证状态', async () => {
      mockLogin2FA.mockResolvedValue(fakeAuthResponse)
      const store = useAuthStore()

      const user = await store.login2FA('temp-123', '654321')

      expect(store.token).toBe('test-token-123')
      expect(store.user).toEqual(fakeUser)
      expect(user).toEqual(fakeUser)
      expect(mockLogin2FA).toHaveBeenCalledWith({
        temp_token: 'temp-123',
        totp_code: '654321',
      }, expect.any(Function))
    })

    it('2FA 验证失败时清除状态并抛出错误', async () => {
      mockLogin2FA.mockRejectedValue(new Error('Invalid TOTP'))
      const store = useAuthStore()

      await expect(store.login2FA('temp-123', '000000')).rejects.toThrow('Invalid TOTP')
      expect(store.token).toBeNull()
      expect(store.isAuthenticated).toBe(false)
    })
  })

  // --- logout ---

  describe('logout', () => {
    it('注销后清除所有状态和 localStorage', async () => {
      mockLogin.mockResolvedValue(fakeAuthResponse)
      mockLogout.mockResolvedValue(undefined)
      const store = useAuthStore()

      // 先登录
      await store.login({ email: 'test@example.com', password: '123456' })
      expect(store.isAuthenticated).toBe(true)

      // 注销
      await store.logout()

      expect(store.token).toBeNull()
      expect(store.user).toBeNull()
      expect(store.isAuthenticated).toBe(false)
      expect(localStorage.getItem('auth_token')).toBeNull()
      expect(localStorage.getItem('auth_user')).toBeNull()
      expect(localStorage.getItem('refresh_token')).toBeNull()
      expect(localStorage.getItem('token_expires_at')).toBeNull()
    })
  })

  // --- checkAuth ---

  describe('checkAuth', () => {
    it('从 localStorage 恢复持久化状态', () => {
      localStorage.setItem('auth_token', 'saved-token')
      localStorage.setItem('auth_user', JSON.stringify(fakeUser))

      // Mock refreshUser (getCurrentUser) 防止后台刷新报错
      mockGetCurrentUser.mockResolvedValue({ data: fakeUser })

      const store = useAuthStore()
      store.checkAuth()

      expect(store.token).toBe('saved-token')
      expect(store.user).toEqual(fakeUser)
      expect(store.isAuthenticated).toBe(true)
    })

    it('localStorage 无数据时保持未认证状态', () => {
      const store = useAuthStore()
      store.checkAuth()

      expect(store.token).toBeNull()
      expect(store.user).toBeNull()
      expect(store.isAuthenticated).toBe(false)
    })

    it('localStorage 中用户数据损坏时清除状态', () => {
      localStorage.setItem('auth_token', 'saved-token')
      localStorage.setItem('auth_user', 'invalid-json{{{')

      const store = useAuthStore()
      store.checkAuth()

      expect(store.token).toBeNull()
      expect(store.user).toBeNull()
      expect(localStorage.getItem('auth_token')).toBeNull()
    })

    it('恢复 refresh token 和过期时间', () => {
      const futureTs = String(Date.now() + 3600_000)
      localStorage.setItem('auth_token', 'saved-token')
      localStorage.setItem('auth_user', JSON.stringify(fakeUser))
      localStorage.setItem('refresh_token', 'saved-refresh')
      localStorage.setItem('token_expires_at', futureTs)

      mockGetCurrentUser.mockResolvedValue({ data: fakeUser })

      const store = useAuthStore()
      store.checkAuth()

      expect(store.isAuthenticated).toBe(true)
    })

    it('恢复持久化 pending auth session', () => {
      localStorage.setItem(
        'pending_auth_session',
        JSON.stringify({
          token: 'pending-token',
          token_field: 'pending_auth_token',
          provider: 'wechat',
          redirect: '/profile',
        })
      )

      const store = useAuthStore()
      store.checkAuth()

      expect(store.hasPendingAuthSession).toBe(true)
      expect(store.pendingAuthSession).toEqual({
        token: 'pending-token',
        token_field: 'pending_auth_token',
        provider: 'wechat',
        redirect: '/profile',
      })
    })
  })

  describe('pending auth session', () => {
    it('persists and clears pending auth session state', () => {
      const store = useAuthStore()

      store.setPendingAuthSession({
        token: 'pending-token',
        token_field: 'pending_auth_token',
        provider: 'wechat',
        redirect: '/profile',
      })

      expect(store.hasPendingAuthSession).toBe(true)
      expect(JSON.parse(localStorage.getItem('pending_auth_session') || 'null')).toEqual({
        token: 'pending-token',
        token_field: 'pending_auth_token',
        provider: 'wechat',
        redirect: '/profile',
      })

      store.clearPendingAuthSession()

      expect(store.hasPendingAuthSession).toBe(false)
      expect(localStorage.getItem('pending_auth_session')).toBeNull()
    })

    it('restores a persisted pending oauth session without requiring a token value', () => {
      const firstStore = useAuthStore()

      firstStore.setPendingAuthSession({
        token: '',
        token_field: 'pending_oauth_token',
        provider: 'oidc',
        redirect: '/welcome',
        adoption_required: true,
        suggested_display_name: 'OIDC Nick'
      })

      firstStore.$dispose()
      setActivePinia(createPinia())
      const restoredStore = useAuthStore()
      restoredStore.checkAuth()

      expect(restoredStore.isAuthenticated).toBe(false)
      expect(restoredStore.hasPendingAuthSession).toBe(true)
      expect(restoredStore.pendingAuthSession).toEqual({
        token: '',
        token_field: 'pending_oauth_token',
        provider: 'oidc',
        redirect: '/welcome',
        adoption_required: true,
        suggested_display_name: 'OIDC Nick',
        suggested_avatar_url: undefined
      })
    })

    it('preserves pending auth session when registration fails', async () => {
      const store = useAuthStore()
      store.setPendingAuthSession({
        token: 'pending-token',
        token_field: 'pending_auth_token',
        provider: 'oidc',
        redirect: '/register',
      })
      mockRegister.mockRejectedValue(new Error('Register failed'))

      await expect(
        store.register({ email: 'user@example.com', password: 'secret-123' })
      ).rejects.toThrow('Register failed')

      expect(store.hasPendingAuthSession).toBe(true)
      expect(store.pendingAuthSession).toEqual({
        token: 'pending-token',
        token_field: 'pending_auth_token',
        provider: 'oidc',
        redirect: '/register',
      })
    })
  })

  // --- isAdmin ---

  describe('isAdmin', () => {
    it('管理员用户返回 true', async () => {
      const adminResponse = { ...fakeAuthResponse, user: { ...fakeAdminUser } }
      mockLogin.mockResolvedValue(adminResponse)
      const store = useAuthStore()

      await store.login({ email: 'admin@example.com', password: '123456' })

      expect(store.isAdmin).toBe(true)
    })

    it('普通用户返回 false', async () => {
      mockLogin.mockResolvedValue(fakeAuthResponse)
      const store = useAuthStore()

      await store.login({ email: 'test@example.com', password: '123456' })

      expect(store.isAdmin).toBe(false)
    })

    it('未登录时返回 false', () => {
      const store = useAuthStore()
      expect(store.isAdmin).toBe(false)
    })
  })

  // --- refreshUser ---

  describe('refreshUser', () => {
    it('定时刷新晚于充值后的刷新完成时，保留已更新的余额和运行模式', async () => {
      const store = useAuthStore()
      mockLogin.mockResolvedValue(fakeAuthResponse)
      await store.login({ email: fakeUser.email, password: '123456' })
      const delayed = delayProfile()
      const old = store.refreshUser()
      const paid = { ...fakeUser, balance: 120 }
      mockGetCurrentUser.mockResolvedValueOnce({ data: { ...paid, run_mode: 'standard' } })
      await store.refreshUser()
      delayed.resolve({ data: { ...fakeUser, run_mode: 'simple' } })

      expect(await old).toEqual(paid)
      expect(store.user).toEqual(paid)
      expect(store.isSimpleMode).toBe(false)
      expect(JSON.parse(localStorage.getItem('auth_user')!)).toEqual(paid)
    })

    it('较新的刷新遇到网络错误时仍可应用之前成功的结果', async () => {
      const store = useAuthStore()
      mockLogin.mockResolvedValue(fakeAuthResponse)
      await store.login({ email: fakeUser.email, password: '123456' })
      const delayed = delayProfile()
      const old = store.refreshUser()
      mockGetCurrentUser.mockRejectedValueOnce({ status: 503 })
      await expect(store.refreshUser()).rejects.toMatchObject({ status: 503 })
      delayed.resolve({ data: { ...fakeUser, balance: 80 } })
      await old
      expect(store.user?.balance).toBe(80)
    })

    it('旧请求的 401 不影响已成功刷新的用户，当前请求的 401 仍然退出', async () => {
      const store = useAuthStore()
      mockLogin.mockResolvedValue(fakeAuthResponse)
      await store.login({ email: fakeUser.email, password: '123456' })
      const delayed = delayProfile()
      const old = store.refreshUser()
      mockGetCurrentUser.mockResolvedValueOnce({ data: { ...fakeUser, balance: 110 } })
      await store.refreshUser()
      delayed.reject({ status: 401 })
      await expect(old).rejects.toMatchObject({ status: 401 })
      expect(store.user?.balance).toBe(110)

      mockGetCurrentUser.mockRejectedValueOnce({ status: 401 })
      await expect(store.refreshUser()).rejects.toMatchObject({ status: 401 })
      expect(store.isAuthenticated).toBe(false)
      expect(localStorage.getItem('auth_user')).toBeNull()
    })

    it('退出后不再写入旧请求返回的用户资料', async () => {
      const store = useAuthStore()
      mockLogin.mockResolvedValue(fakeAuthResponse)
      await store.login({ email: fakeUser.email, password: '123456' })
      const delayed = delayProfile()
      const old = store.refreshUser()
      await store.logout()
      delayed.resolve({ data: fakeUser })
      await expect(old).rejects.toMatchObject({ code: 'AUTH_SESSION_CHANGED' })
      expect(store.user).toBeNull()
      expect(localStorage.getItem('auth_user')).toBeNull()
    })

    it.each(['success', '401'])('新登录不能被旧 setToken 的 %s 响应覆盖或清除', async (result) => {
      const store = useAuthStore()
      const delayed = delayProfile()
      const old = store.setToken('first')
      mockLogin.mockResolvedValue({ ...fakeAuthResponse, user: fakeAdminUser })
      await store.login({ email: fakeAdminUser.email, password: '123456' })
      if (result === 'success') delayed.resolve({ data: fakeUser })
      else delayed.reject({ status: 401 })
      await expect(old).rejects.toBeDefined()
      expect(store.user).toEqual(fakeAdminUser)
      expect(store.token).toBe(fakeAuthResponse.access_token)
      expect(JSON.parse(localStorage.getItem('auth_user')!)).toEqual(fakeAdminUser)
    })

    it('拦截器报告其他标签页切换了登录时保留新会话', async () => {
      const store = useAuthStore()
      mockLogin.mockResolvedValue(fakeAuthResponse)
      await store.login({ email: fakeUser.email, password: '123456' })
      const delayed = delayProfile()
      const old = store.refreshUser()
      localStorage.setItem('auth_token', 'another-session')
      localStorage.setItem('auth_user', JSON.stringify(fakeAdminUser))
      delayed.reject({ status: 401, code: 'AUTH_SESSION_CHANGED' })
      await expect(old).rejects.toMatchObject({ code: 'AUTH_SESSION_CHANGED' })
      expect(localStorage.getItem('auth_token')).toBe('another-session')
      expect(JSON.parse(localStorage.getItem('auth_user')!)).toEqual(fakeAdminUser)
    })

    it.each([true, false])('其他标签页更换令牌后仅接受同一用户的刷新数据，是否同一用户 %s', async (sameUser) => {
      const store = useAuthStore()
      mockLogin.mockResolvedValue(fakeAuthResponse)
      await store.login({ email: fakeUser.email, password: '123456' })
      const delayed = delayProfile()
      const old = store.refreshUser()
      localStorage.setItem('auth_token', 'new-token')
      localStorage.setItem('auth_user', JSON.stringify(sameUser ? fakeUser : fakeAdminUser))
      delayed.resolve({ data: { ...fakeUser, balance: 125 } })
      if (sameUser) {
        await old
        expect(store.user?.balance).toBe(125)
      } else {
        await expect(old).rejects.toMatchObject({ code: 'AUTH_SESSION_CHANGED' })
        expect(JSON.parse(localStorage.getItem('auth_user')!)).toEqual(fakeAdminUser)
      }
    })

    it('刷新用户数据并更新 localStorage', async () => {
      mockLogin.mockResolvedValue(fakeAuthResponse)
      const store = useAuthStore()
      await store.login({ email: 'test@example.com', password: '123456' })

      const updatedUser = { ...fakeUser, username: 'updated-name' }
      mockGetCurrentUser.mockResolvedValue({ data: updatedUser })

      const result = await store.refreshUser()

      expect(result).toEqual(updatedUser)
      expect(store.user).toEqual(updatedUser)
      expect(JSON.parse(localStorage.getItem('auth_user')!)).toEqual(updatedUser)
    })

    it('未认证时抛出错误', async () => {
      const store = useAuthStore()
      await expect(store.refreshUser()).rejects.toThrow('Not authenticated')
    })
  })

  // --- isSimpleMode ---

  describe('isSimpleMode', () => {
    it('run_mode 为 simple 时返回 true', async () => {
      const simpleResponse = {
        ...fakeAuthResponse,
        user: { ...fakeUser, run_mode: 'simple' as const },
      }
      mockLogin.mockResolvedValue(simpleResponse)
      const store = useAuthStore()

      await store.login({ email: 'test@example.com', password: '123456' })

      expect(store.isSimpleMode).toBe(true)
    })

    it('默认为 standard 模式', () => {
      const store = useAuthStore()
      expect(store.isSimpleMode).toBe(false)
    })
  })
})
