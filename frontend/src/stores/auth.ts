/**
 * Authentication Store
 * Manages user authentication state, login/logout, token refresh, and token persistence
 */

import { defineStore } from 'pinia'
import { ref, computed, onScopeDispose, readonly } from 'vue'
import { authAPI, isTotp2FARequired, passkeyAPI, type LoginResponse } from '@/api'
import { getStoredUserID } from '@/api/tokenRefresh'
import type {
  User,
  LoginRequest,
  RegisterRequest,
  AuthResponse,
  ActionCaptchaRequestProof
} from '@/types'

const AUTH_TOKEN_KEY = 'auth_token'
const AUTH_USER_KEY = 'auth_user'
const REFRESH_TOKEN_KEY = 'refresh_token'
const TOKEN_EXPIRES_AT_KEY = 'token_expires_at' // 存储过期时间戳而非有效期
const PENDING_AUTH_SESSION_KEY = 'pending_auth_session'
const AUTO_REFRESH_INTERVAL = 60 * 1000 // 60 seconds for user data refresh
const TOKEN_REFRESH_BUFFER = 120 * 1000 // 120 seconds before expiry to refresh token

function sessionChangedError() {
  return Object.assign(new Error('Session changed while refreshing.'), {
    code: 'AUTH_SESSION_CHANGED'
  })
}

function sessionChanged(error: unknown) {
  return (error as { code?: string } | null)?.code === 'AUTH_SESSION_CHANGED'
}

type PendingAuthTokenField = 'pending_auth_token' | 'pending_oauth_token'

interface PendingAuthSessionSummary {
  token: string
  token_field: PendingAuthTokenField
  provider: string
  redirect?: string
  adoption_required?: boolean
  suggested_display_name?: string
  suggested_avatar_url?: string
}

function normalizePendingAuthTokenField(value: unknown): PendingAuthTokenField {
  return value === 'pending_oauth_token' ? 'pending_oauth_token' : 'pending_auth_token'
}

function getPersistedPendingAuthSession(): PendingAuthSessionSummary | null {
  const raw = localStorage.getItem(PENDING_AUTH_SESSION_KEY)
  if (!raw) {
    return null
  }

  try {
    const parsed = JSON.parse(raw) as Partial<PendingAuthSessionSummary> | null
    const provider = typeof parsed?.provider === 'string' ? parsed.provider.trim() : ''
    if (!provider) {
      localStorage.removeItem(PENDING_AUTH_SESSION_KEY)
      return null
    }
    return {
      token: typeof parsed?.token === 'string' ? parsed.token : '',
      token_field: normalizePendingAuthTokenField(parsed?.token_field),
      provider,
      redirect: typeof parsed?.redirect === 'string' ? parsed.redirect : undefined,
      adoption_required: typeof parsed?.adoption_required === 'boolean' ? parsed.adoption_required : undefined,
      suggested_display_name: typeof parsed?.suggested_display_name === 'string' ? parsed.suggested_display_name : undefined,
      suggested_avatar_url: typeof parsed?.suggested_avatar_url === 'string' ? parsed.suggested_avatar_url : undefined
    }
  } catch {
    localStorage.removeItem(PENDING_AUTH_SESSION_KEY)
    return null
  }
}

function persistPendingAuthSession(session: PendingAuthSessionSummary): void {
  localStorage.setItem(PENDING_AUTH_SESSION_KEY, JSON.stringify(session))
}

function clearPendingAuthSessionStorage(): void {
  localStorage.removeItem(PENDING_AUTH_SESSION_KEY)
}

export const useAuthStore = defineStore('auth', () => {
  // ==================== State ====================

  const user = ref<User | null>(null)
  const token = ref<string | null>(null)
  const refreshTokenValue = ref<string | null>(null)
  const tokenExpiresAt = ref<number | null>(null) // 过期时间戳（毫秒）
  const runMode = ref<'standard' | 'simple'>('standard')
  const pendingAuthSession = ref<PendingAuthSessionSummary | null>(null)
  let refreshIntervalId: ReturnType<typeof setInterval> | null = null
  let tokenRefreshTimeoutId: ReturnType<typeof setTimeout> | null = null
  // Profile reads from the timer, dashboard and payments can finish out of order.
  // Token rotation keeps the session, while login, restoration and logout replace it.
  let appliedProfileRequest = 0

  // ==================== Computed ====================

  const isAuthenticated = computed(() => {
    return !!token.value && !!user.value
  })

  // A cached profile may restore ordinary navigation, never owner access.
  const admittedOwner = ref<number | null>(null)
  // Allows an already open page to offer a retry with all private state
  // removed. It never grants access, participates in routing in, or persists.
  const harnessRecheckNeeded = ref(false)
  const harnessOwnerId = computed(() =>
    isAuthenticated.value && user.value?.id === admittedOwner.value && user.value?.applications_enabled === true
      ? admittedOwner.value : null)
  const harnessApplicantId = computed(() =>
    isAuthenticated.value && user.value?.applications_enabled === true && !harnessOwnerId.value && !harnessRecheckNeeded.value
      ? user.value.id : null)
  let session = 0
  let profile = 0
  let admission = 0
  let restoring: Promise<void> | undefined
  let acceptingProfile = false
  let profileController = new AbortController()

  function clearHarnessOwner() {
    harnessRecheckNeeded.value = false
    admittedOwner.value = null
    admission++
  }

  function beginSession() {
    profileController.abort()
    profileController = new AbortController()
    clearHarnessOwner()
    acceptingProfile = false
    restoring = undefined
    const version = ++session
    return () => session === version
  }

  function beginSignIn() {
    const current = beginSession()
    // A peer can write a replacement before its storage event reaches us.
    const original = localStorage.getItem(AUTH_TOKEN_KEY)
    const ownsStorage = () => current() && original === localStorage.getItem(AUTH_TOKEN_KEY)
    return {
      current,
      ownsStorage,
      failed() {
        if (ownsStorage()) clearAuth({ preservePendingAuthSession: pendingAuthSession.value !== null })
      }
    }
  }

  function clearTabSession() {
    beginSession()
    stopAutoRefresh()
    stopTokenRefresh()
    token.value = null
    refreshTokenValue.value = null
    tokenExpiresAt.value = null
    user.value = null
    runMode.value = 'standard'
    pendingAuthSession.value = null
  }

  function onAuthStorage(event: StorageEvent) {
    if (event.storageArea && event.storageArea !== localStorage) return
    if (event.key !== null && event.key !== AUTH_TOKEN_KEY && event.key !== AUTH_USER_KEY) return
    if (event.key === null || !event.newValue) {
      clearTabSession()
      return
    }
    // Another tab may replace the token before it writes the profile.
    // A matching cached ID alone cannot keep private access alive.
    const savedToken = localStorage.getItem(AUTH_TOKEN_KEY)
    const savedUser = localStorage.getItem(AUTH_USER_KEY)
    if (!savedToken || !savedUser) {
      if (acceptingProfile) clearTabSession()
      return
    }
    try {
      const { harness_owner: _ignored, ...cached } = JSON.parse(savedUser)
      if (acceptingProfile && cached.id === user.value?.id && token.value) {
        if (event.key === AUTH_TOKEN_KEY && savedToken !== token.value && (harnessOwnerId.value !== null || harnessRecheckNeeded.value)) {
          // Keep the ordinary session intact during a same-account rotation.
          // Re-establish the private projection only from the new live profile.
          beginSession()
          stopAutoRefresh()
          stopTokenRefresh()
          restoreProfile(savedToken, cached, true)
        }
        return
      }
      clearTabSession()
      if (!Number.isSafeInteger(cached.id) || cached.id <= 0) return
      // The next normal profile refresh supplies any private owner signal.
      restoreProfile(savedToken, cached, false)
    } catch {
      clearTabSession()
    }
  }

  // Store construction precedes the router's initial checkAuth. Expose the
  // same listener to App so mounting it cannot register a second callback.
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onAuthStorage)
    onScopeDispose(() => {
      window.removeEventListener('storage', onAuthStorage)
      session++
      profileController.abort()
      stopAutoRefresh()
      stopTokenRefresh()
    })
  }

  async function awaitHarnessOwner() {
    await restoring
    return harnessOwnerId.value
  }

  const isAdmin = computed(() => {
    return user.value?.role === 'admin'
  })

  const isSimpleMode = computed(() => runMode.value === 'simple')
  const hasPendingAuthSession = computed(() => pendingAuthSession.value !== null)

  // ==================== Actions ====================

  function restoreProfile(savedToken: string, cached: User, immediately: boolean) {
    token.value = savedToken
    user.value = cached
    acceptingProfile = true
    refreshTokenValue.value = localStorage.getItem(REFRESH_TOKEN_KEY)
    const expires = localStorage.getItem(TOKEN_EXPIRES_AT_KEY)
    tokenExpiresAt.value = expires ? parseInt(expires, 10) : null
    if (immediately) {
      const version = session
      restoring = refreshUser().then(() => undefined).catch((error) => {
        if (version === session) console.error('Failed to refresh user on init:', error)
      })
    }
    startAutoRefresh()
    if (refreshTokenValue.value && tokenExpiresAt.value !== null) scheduleTokenRefreshAt(tokenExpiresAt.value)
  }

  /**
   * Initialize auth state from localStorage
   * Call this on app startup to restore session
   * Also starts auto-refresh and immediately fetches latest user data
   */
  function checkAuth(): void {
    beginSession()
    const savedToken = localStorage.getItem(AUTH_TOKEN_KEY)
    const savedUser = localStorage.getItem(AUTH_USER_KEY)
    pendingAuthSession.value = getPersistedPendingAuthSession()

    if (savedToken && savedUser) {
      try {
        const { harness_owner: _ignored, ...cached } = JSON.parse(savedUser)
        restoreProfile(savedToken, cached, true)
      } catch (error) {
        console.error('Failed to parse saved user data:', error)
        clearAuth({ preservePendingAuthSession: true })
      }
    }
  }

  /**
   * Start auto-refresh interval for user data
   * Refreshes user data every 60 seconds
   */
  function startAutoRefresh(): void {
    // Clear existing interval if any
    stopAutoRefresh()

    refreshIntervalId = setInterval(() => {
      if (token.value) {
        refreshUser().catch((error) => {
          console.error('Auto-refresh user failed:', error)
        })
      }
    }, AUTO_REFRESH_INTERVAL)
  }

  /**
   * Stop auto-refresh interval
   */
  function stopAutoRefresh(): void {
    if (refreshIntervalId) {
      clearInterval(refreshIntervalId)
      refreshIntervalId = null
    }
  }

  /**
   * Schedule proactive token refresh before expiry (based on expiry timestamp)
   * @param expiresAtMs - Token expiry timestamp in milliseconds
   */
  function scheduleTokenRefreshAt(expiresAtMs: number): void {
    // Clear any existing timeout
    if (tokenRefreshTimeoutId) {
      clearTimeout(tokenRefreshTimeoutId)
      tokenRefreshTimeoutId = null
    }

    // Calculate remaining time until refresh (buffer time before expiry)
    const now = Date.now()
    const refreshInMs = Math.max(0, expiresAtMs - now - TOKEN_REFRESH_BUFFER)

    if (refreshInMs <= 0) {
      // Token is about to expire or already expired, refresh immediately
      performTokenRefresh()
      return
    }

    tokenRefreshTimeoutId = setTimeout(() => {
      performTokenRefresh()
    }, refreshInMs)
  }

  /**
   * Schedule proactive token refresh before expiry (based on expires_in seconds)
   * @param expiresInSeconds - Token expiry time in seconds from now
   */
  function scheduleTokenRefresh(expiresInSeconds: number): void {
    const expiresAtMs = Date.now() + expiresInSeconds * 1000
    tokenExpiresAt.value = expiresAtMs
    localStorage.setItem(TOKEN_EXPIRES_AT_KEY, String(expiresAtMs))
    scheduleTokenRefreshAt(expiresAtMs)
  }

  /**
   * Perform the actual token refresh
   */
  async function performTokenRefresh(): Promise<void> {
    if (!refreshTokenValue.value) {
      return
    }

    const version = session
    try {
      const response = await authAPI.refreshToken()
      if (version !== session) return

      // Update state
      token.value = response.access_token
      refreshTokenValue.value = response.refresh_token

      // Schedule next refresh (this also updates tokenExpiresAt and localStorage)
      scheduleTokenRefresh(response.expires_in)
    } catch (error) {
      console.error('Token refresh failed:', error)
      // Don't clear auth here - the interceptor will handle 401 errors
    }
  }

  /**
   * Stop token refresh timeout
   */
  function stopTokenRefresh(): void {
    if (tokenRefreshTimeoutId) {
      clearTimeout(tokenRefreshTimeoutId)
      tokenRefreshTimeoutId = null
    }
  }

  /**
   * User login
   * @param credentials - Login credentials (email and password)
   * @returns Promise resolving to the login response (may require 2FA)
   * @throws Error if login fails
   */
  async function login(credentials: LoginRequest): Promise<LoginResponse> {
    const attempt = beginSignIn()
    try {
      const response = await authAPI.login(credentials, attempt.ownsStorage)
      if (!attempt.current()) throw new Error('Session changed')

      // If 2FA is required, return the response without setting auth state
      if (isTotp2FARequired(response)) {
        return response
      }

      // Set auth state from the response
      setAuthFromResponse(response)

      return response
    } catch (error) {
      // Clear any partial state on error
      attempt.failed()
      throw error
    }
  }

  /**
   * Complete login with 2FA code
   * @param tempToken - Temporary token from initial login
   * @param totpCode - 6-digit TOTP code
   * @returns Promise resolving to the authenticated user
   * @throws Error if 2FA verification fails
   */
  async function login2FA(tempToken: string, totpCode: string): Promise<User> {
    const attempt = beginSignIn()
    try {
      const response = await authAPI.login2FA({ temp_token: tempToken, totp_code: totpCode }, attempt.ownsStorage)
      if (!attempt.current()) throw new Error('Session changed')
      setAuthFromResponse(response)
      return user.value!
    } catch (error) {
      attempt.failed()
      throw error
    }
  }

  async function loginWithPasskey(proof?: ActionCaptchaRequestProof): Promise<User> {
    const attempt = beginSignIn()
    try {
      const response = await passkeyAPI.login(proof)
      if (!attempt.ownsStorage()) throw new Error('Session changed')
      setAuthFromResponse(response)
      return user.value!
    } catch (error) {
      attempt.failed()
      throw error
    }
  }

  /**
   * Set auth state from an AuthResponse
   * Internal helper function
   */
  function setAuthFromResponse(response: AuthResponse): void {
    // Store token and user
    token.value = response.access_token

    // Store refresh token if present
    if (response.refresh_token) {
      refreshTokenValue.value = response.refresh_token
      localStorage.setItem(REFRESH_TOKEN_KEY, response.refresh_token)
    }

    // Extract run_mode if present
    if (response.user.run_mode) {
      runMode.value = response.user.run_mode
    }
    const { run_mode: _run_mode, ...userData } = response.user
    user.value = userData
    acceptingProfile = true
    admittedOwner.value = response.harness_owner === true ? userData.id : null

    // Persist to localStorage
    localStorage.setItem(AUTH_TOKEN_KEY, response.access_token)
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(userData))
    clearPendingAuthSession()

    // Start auto-refresh interval for user data
    startAutoRefresh()

    // Start proactive token refresh if we have refresh token and expiry info
    // scheduleTokenRefresh will also store the expiry timestamp
    if (response.refresh_token && response.expires_in) {
      scheduleTokenRefresh(response.expires_in)
    }
  }

  /**
   * User registration
   * @param userData - Registration data (username, email, password)
   * @returns Promise resolving to the newly registered and authenticated user
   * @throws Error if registration fails
   */
  async function register(userData: RegisterRequest): Promise<User> {
    const attempt = beginSignIn()
    try {
      const response = await authAPI.register(userData, attempt.ownsStorage)
      if (!attempt.current()) throw new Error('Session changed')

      // Use the common helper to set auth state
      setAuthFromResponse(response)

      return user.value!
    } catch (error) {
      // Clear any partial state on error
      attempt.failed()
      throw error
    }
  }

  /**
   * 直接设置 token（用于 OAuth/SSO 回调），并加载当前用户信息。
   * 会自动读取 localStorage 中已设置的 refresh_token 和 token_expires_in
   * @param newToken - 后端签发的 JWT access token
   */
  async function setToken(newToken: string): Promise<User> {
    const current = beginSession()
    // Clear any previous state first (avoid mixing sessions)
    // Note: Don't clear localStorage here as OAuth callback may have set refresh_token
    stopAutoRefresh()
    stopTokenRefresh()
    token.value = null
    user.value = null

    token.value = newToken
    localStorage.setItem(AUTH_TOKEN_KEY, newToken)

    // Read refresh token and expires_at from localStorage if set by OAuth callback
    const savedRefreshToken = localStorage.getItem(REFRESH_TOKEN_KEY)
    const savedExpiresAt = localStorage.getItem(TOKEN_EXPIRES_AT_KEY)

    if (savedRefreshToken) {
      refreshTokenValue.value = savedRefreshToken
    }
    if (savedExpiresAt) {
      tokenExpiresAt.value = parseInt(savedExpiresAt, 10)
    }

    try {
      acceptingProfile = true
      const userData = await refreshUser()
      if (!current()) throw new Error('Session changed')
      startAutoRefresh()

      // Start proactive token refresh if we have refresh token and expiry info
      // Note: use !== null to handle case when tokenExpiresAt.value is 0 (expired)
      if (savedRefreshToken && tokenExpiresAt.value !== null) {
        scheduleTokenRefreshAt(tokenExpiresAt.value)
      }

      clearPendingAuthSession()
      return userData
    } catch (error) {
      if (current() && !sessionChanged(error)) clearAuth({ preservePendingAuthSession: pendingAuthSession.value !== null })
      throw error
    }
  }

  function setPendingAuthSession(session: PendingAuthSessionSummary | null): void {
    pendingAuthSession.value = session

    if (session) {
      persistPendingAuthSession(session)
      return
    }

    clearPendingAuthSessionStorage()
  }

  function clearPendingAuthSession(): void {
    setPendingAuthSession(null)
  }

  /**
   * User logout
   * Clears all authentication state and persisted data
   */
  async function logout(): Promise<void> {
    const current = beginSession()
    try {
      // Call API logout (revokes refresh token on server)
      await authAPI.logout(current)
    } catch (err) {
      // 服务端吊销失败（网络/5xx/超时）不应阻止本地登出，否则用户点了退出仍处于登录态。
      console.warn('Logout API call failed, clearing local session anyway', err)
    } finally {
      // Always clear local state (tokens, user data, refresh timers)
      if (current()) clearAuth()
    }
  }

  /**
   * Refresh current user data
   * Fetches latest user info from the server
   * @returns Promise resolving to the updated user
   * @throws Error if not authenticated or request fails
   */
  async function refreshUser(): Promise<User> {
    if (!token.value) {
      throw new Error('Not authenticated')
    }

    const version = session
    const request = ++profile
    const access = admission
    const previous = user.value?.id
    const initialToken = localStorage.getItem(AUTH_TOKEN_KEY)
    try {
      const response = await authAPI.getCurrentUser(profileController.signal)
      if (version !== session || !acceptingProfile) {
        if (user.value) return user.value
        throw sessionChangedError()
      }
      const currentToken = localStorage.getItem(AUTH_TOKEN_KEY)
      if (initialToken !== currentToken && (!currentToken || getStoredUserID() !== response.data.id)) {
        clearHarnessOwner()
        if (response.data.harness_owner && user.value) return user.value
        throw sessionChangedError()
      }
      if (request < appliedProfileRequest || (request !== profile && (response.data.harness_owner || harnessRecheckNeeded.value))) {
        if (user.value) return user.value
        throw new Error('Session changed')
      }
      // The storage event can follow a profile reply. Do not overwrite a
      // replacement profile or publish the previous owner's admission.
      if (initialToken !== localStorage.getItem(AUTH_TOKEN_KEY) &&
          (admittedOwner.value !== null || harnessRecheckNeeded.value || response.data.harness_owner === true)) {
        clearHarnessOwner()
        if (user.value) return user.value
        throw new Error('Session changed')
      }
      appliedProfileRequest = request
      if (response.data.run_mode) {
        runMode.value = response.data.run_mode
      }
      const { run_mode: _run_mode, harness_owner, ...userData } = response.data
      harnessRecheckNeeded.value = false
      if (previous !== undefined && previous !== userData.id) clearHarnessOwner()
      user.value = userData
      admittedOwner.value = harness_owner === true && access === admission && (previous === undefined || previous === userData.id)
        ? userData.id : null

      // Update localStorage
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(userData))

      return userData
    } catch (error) {
      if (version !== session || request !== profile) throw error
      const status = (error as { status?: number } | null)?.status
      const recheck = access === admission && !!initialToken && initialToken === localStorage.getItem(AUTH_TOKEN_KEY) &&
        (harnessOwnerId.value !== null || harnessRecheckNeeded.value) &&
        (status === 0 || status === 429 || (status !== undefined && status >= 500))
      clearHarnessOwner()
      harnessRecheckNeeded.value = recheck
      // If refresh fails with 401, clear auth state
      if (status === 401 && !sessionChanged(error)) {
        clearAuth({ preservePendingAuthSession: pendingAuthSession.value !== null })
      }
      throw error
    }
  }

  /**
   * Clear all authentication state
   * Internal helper function
   */
  function clearAuth(options?: { preservePendingAuthSession?: boolean }): void {
    clearTabSession()
    localStorage.removeItem(AUTH_TOKEN_KEY)
    localStorage.removeItem(AUTH_USER_KEY)
    localStorage.removeItem(REFRESH_TOKEN_KEY)
    localStorage.removeItem(TOKEN_EXPIRES_AT_KEY)

    if (options?.preservePendingAuthSession) {
      pendingAuthSession.value = getPersistedPendingAuthSession()
      return
    }

    pendingAuthSession.value = null
    clearPendingAuthSessionStorage()
  }

  // ==================== Return Store API ====================

  return {
    // State
    user,
    token,
    runMode: readonly(runMode),
    pendingAuthSession: readonly(pendingAuthSession),

    // Computed
    isAuthenticated,
    harnessOwnerId,
    harnessApplicantId,
    harnessRecheckNeeded,
    awaitHarnessOwner,
    clearHarnessOwner,
    onAuthStorage: computed(() => onAuthStorage),
    isAdmin,
    isSimpleMode,
    hasPendingAuthSession,

    // Actions
    login,
    loginWithPasskey,
    login2FA,
    register,
    setToken,
    logout,
    checkAuth,
    refreshUser,
    setPendingAuthSession,
    clearPendingAuthSession
  }
})
