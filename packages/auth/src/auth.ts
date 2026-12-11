import {
  AUTH_INVITE_CODES_API,
  AUTH_LOGIN_API,
  AUTH_LOGOUT_API,
  AUTH_ME_API,
  AUTH_REGISTER_API,
} from './api.ts'
import type {
  AuthActionResult,
  AuthResponse,
  AuthSnapshot,
  CurrentUserResponse,
  InviteCodeActionResult,
  InviteCodeResponse,
  LoginRequest,
  RegisterRequest,
  User,
} from './types.ts'

const TOKEN_KEY = 'session_token'
const USER_KEY = 'auth_user'
const AUTH_CHANGE_EVENT = 'degenerates:auth-change'
const AUTH_BROADCAST_CHANNEL = 'degenerates_auth'
const VERIFY_THROTTLE_MS = 60_000

type AuthChangeReason = 'login' | 'register' | 'logout' | 'unauthorized' | 'verify' | 'clear'

interface AuthBroadcastMessage {
  type: 'auth-change'
  reason: AuthChangeReason
}

interface ApiErrorResponse {
  error: string
  message: string
}

type AuthRequestPayload =
  | {
      account: string
      password: string
    }
  | RegisterRequest

const SERVER_SNAPSHOT: AuthSnapshot = Object.freeze({
  user: null,
  token: null,
  isAuthenticated: false,
  isInitializing: false,
})

let currentSnapshot: AuthSnapshot = SERVER_SNAPSHOT
let hydrated = false
let listenersAttached = false
let initialVerifyStarted = false
let isDispatchingLocalEvent = false
let broadcastChannel: BroadcastChannel | null = null
const listeners = new Set<() => void>()

let verifyInFlight: Promise<User | null> | null = null
let verifyInFlightToken: string | null = null
let lastVerifiedAt = 0
let lastVerifiedToken: string | null = null

function getStorage(): Storage | null {
  try {
    if (typeof globalThis.localStorage === 'undefined') {
      return null
    }
    return globalThis.localStorage
  } catch {
    return null
  }
}

function normalizeToken(rawToken: string | null | undefined): string | null {
  if (!rawToken) {
    return null
  }
  const trimmed = rawToken.trim()
  return trimmed.length > 0 ? trimmed : null
}

function normalizeUser(candidate: unknown): User | null {
  if (!candidate || typeof candidate !== 'object') {
    return null
  }
  const record = candidate as Partial<User>
  if (typeof record.id !== 'string' || record.id.trim() === '') {
    return null
  }
  if (typeof record.username !== 'string') {
    return null
  }
  return {
    id: record.id,
    username: record.username,
  }
}

function isSameUser(a: User | null, b: User | null): boolean {
  if (a === b) {
    return true
  }
  if (!a || !b) {
    return false
  }
  return a.id === b.id && a.username === b.username
}

function updateSnapshot(
  nextToken: string | null,
  nextUser: User | null,
  nextInitializing?: boolean
): boolean {
  const token = normalizeToken(nextToken)
  const user = token ? normalizeUser(nextUser) : null
  const authenticated = Boolean(token && user && user.id)
  const initializing = token ? (nextInitializing ?? currentSnapshot.isInitializing) : false

  if (
    currentSnapshot.token === token &&
    isSameUser(currentSnapshot.user, user) &&
    currentSnapshot.isAuthenticated === authenticated &&
    currentSnapshot.isInitializing === initializing
  ) {
    return false
  }

  currentSnapshot = Object.freeze({
    user,
    token,
    isAuthenticated: authenticated,
    isInitializing: initializing,
  })
  return true
}

function notifyListeners(): void {
  for (const listener of Array.from(listeners)) {
    try {
      listener()
    } catch (error) {
      console.error('[Auth] Listener error:', error)
    }
  }
}

function ensureBroadcastChannel(): BroadcastChannel | null {
  if (broadcastChannel) {
    return broadcastChannel
  }
  if (typeof BroadcastChannel === 'undefined') {
    return null
  }
  try {
    broadcastChannel = new BroadcastChannel(AUTH_BROADCAST_CHANNEL)
    broadcastChannel.addEventListener('message', handleBroadcastMessage)
  } catch (error) {
    console.error('[Auth] Failed to create BroadcastChannel:', error)
    broadcastChannel = null
  }
  return broadcastChannel
}

function broadcastAuthChange(reason: AuthChangeReason): void {
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    isDispatchingLocalEvent = true
    try {
      window.dispatchEvent(new CustomEvent(AUTH_CHANGE_EVENT, { detail: { reason } }))
    } catch (error) {
      console.error('[Auth] Failed to dispatch auth change event:', error)
    } finally {
      isDispatchingLocalEvent = false
    }
  }

  const channel = ensureBroadcastChannel()
  if (channel) {
    try {
      const message: AuthBroadcastMessage = { type: 'auth-change', reason }
      channel.postMessage(message)
    } catch (error) {
      console.error('[Auth] Failed to post BroadcastChannel message:', error)
    }
  }
}

type StorageReadResult =
  | { available: true; token: string | null; user: User | null }
  | { available: false }

function readAuthFromStorage(): StorageReadResult {
  const storage = getStorage()
  if (!storage) {
    return { available: false }
  }

  let rawToken: string | null = null
  let rawUser: string | null = null
  try {
    rawToken = storage.getItem(TOKEN_KEY)
    rawUser = storage.getItem(USER_KEY)
  } catch (error) {
    console.error('[Auth] Failed to read auth storage:', error)
    return { available: false }
  }

  const token = normalizeToken(rawToken)
  if (!token) {
    // 清理空白 token 以及没有 token 却残留的孤立 auth_user，彻底避免假登录态
    try {
      if (rawToken !== null) {
        storage.removeItem(TOKEN_KEY)
      }
      if (rawUser !== null) {
        storage.removeItem(USER_KEY)
      }
    } catch (error) {
      console.error('[Auth] Failed to clean orphan auth storage:', error)
    }
    return { available: true, token: null, user: null }
  }

  if (!rawUser) {
    return { available: true, token, user: null }
  }

  try {
    const parsed = JSON.parse(rawUser) as unknown
    const user = normalizeUser(parsed)
    if (!user) {
      storage.removeItem(USER_KEY)
      return { available: true, token, user: null }
    }
    return { available: true, token, user }
  } catch (error) {
    console.error('[Auth] Failed to parse user data:', error)
    try {
      storage.removeItem(USER_KEY)
    } catch {
      // ignore storage cleanup errors
    }
    return { available: true, token, user: null }
  }
}

function syncAuthFromStorage(): AuthSnapshot {
  hydrated = true
  const result = readAuthFromStorage()
  if (!result.available) {
    return currentSnapshot
  }

  const prevToken = currentSnapshot.token
  const { token, user } = result

  if (token !== prevToken) {
    lastVerifiedAt = 0
    lastVerifiedToken = null
  }

  const changed = updateSnapshot(token, user)
  if (changed) {
    notifyListeners()
  }
  return currentSnapshot
}

function ensureHydrated(): void {
  if (!hydrated) {
    syncAuthFromStorage()
  }
}

function handleStorageEvent(event: StorageEvent): void {
  if (event.key !== null && event.key !== TOKEN_KEY && event.key !== USER_KEY) {
    return
  }

  const prevToken = currentSnapshot.token
  const next = syncAuthFromStorage()
  if (next.token && (!next.user || next.token !== prevToken)) {
    void verifySession({ force: true })
  }
}

function handleBroadcastMessage(event: MessageEvent<unknown>): void {
  const data = event.data as Partial<AuthBroadcastMessage> | null
  if (data && data.type && data.type !== 'auth-change') {
    return
  }

  const prevToken = currentSnapshot.token
  const next = syncAuthFromStorage()
  if (next.token && (!next.user || next.token !== prevToken)) {
    void verifySession({ force: true })
  }
}

function handleLocalAuthChangeEvent(): void {
  if (isDispatchingLocalEvent) {
    return
  }
  syncAuthFromStorage()
}

function handleWindowFocus(): void {
  const next = syncAuthFromStorage()
  if (next.token) {
    void verifySession()
  }
}

function handlePageShow(event: PageTransitionEvent): void {
  const next = syncAuthFromStorage()
  if (next.token) {
    void verifySession({ force: Boolean(event.persisted) })
  }
}

function handleVisibilityChange(): void {
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
    return
  }
  const next = syncAuthFromStorage()
  if (next.token) {
    void verifySession()
  }
}

function attachGlobalListeners(): void {
  if (listenersAttached) {
    return
  }
  listenersAttached = true

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorageEvent)
    window.addEventListener('focus', handleWindowFocus)
    window.addEventListener('pageshow', handlePageShow)
    window.addEventListener(AUTH_CHANGE_EVENT, handleLocalAuthChangeEvent)
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange)
  }

  ensureBroadcastChannel()
}

function saveAuthData(
  token: string,
  user: User,
  options?: { broadcast?: boolean; reason?: AuthChangeReason }
): void {
  const normalizedToken = normalizeToken(token)
  const normalizedUser = normalizeUser(user)

  if (!normalizedToken) {
    console.error('[Auth] Cannot save auth data: Invalid token')
    return
  }

  if (!normalizedUser) {
    console.error('[Auth] Cannot save auth data: Invalid user')
    return
  }

  ensureHydrated()
  const wasSame =
    currentSnapshot.token === normalizedToken && isSameUser(currentSnapshot.user, normalizedUser)

  const serializedUser = JSON.stringify(normalizedUser)
  const storage = getStorage()
  if (storage) {
    try {
      if (storage.getItem(TOKEN_KEY) !== normalizedToken) {
        storage.setItem(TOKEN_KEY, normalizedToken)
      }
      if (storage.getItem(USER_KEY) !== serializedUser) {
        storage.setItem(USER_KEY, serializedUser)
      }
    } catch (error) {
      console.error('[Auth] Failed to persist auth data:', error)
    }
  }

  const changed = updateSnapshot(normalizedToken, normalizedUser, false)
  if (changed) {
    notifyListeners()
  }

  if (options?.broadcast !== false && (!wasSame || changed)) {
    broadcastAuthChange(options?.reason ?? 'login')
  }
}

function clearAuthInternal(reason: AuthChangeReason): void {
  ensureHydrated()
  const storage = getStorage()
  let hadStoredValues = false

  if (storage) {
    try {
      hadStoredValues = storage.getItem(TOKEN_KEY) !== null || storage.getItem(USER_KEY) !== null
      storage.removeItem(TOKEN_KEY)
      storage.removeItem(USER_KEY)
    } catch (error) {
      console.error('[Auth] Failed to clear auth storage:', error)
    }
  }

  verifyInFlight = null
  verifyInFlightToken = null
  lastVerifiedAt = 0
  lastVerifiedToken = null

  const changed = updateSnapshot(null, null, false)
  if (changed) {
    notifyListeners()
  }

  if (changed || hadStoredValues) {
    broadcastAuthChange(reason)
  }
}

function getToken(): string | null {
  ensureHydrated()
  return currentSnapshot.token
}

function clearAuthData(): void {
  clearAuthInternal('clear')
}

function handleUnauthorized(failedToken?: string | null): void {
  const { token: currentToken } = syncAuthFromStorage()

  if (failedToken !== undefined) {
    const normalizedFailed = normalizeToken(failedToken)
    if (currentToken !== null && normalizedFailed !== currentToken) {
      return
    }
  }

  clearAuthInternal('unauthorized')
}

async function authFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const baseHeaders =
    init?.headers ??
    (typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined)
  const headers = new Headers(baseHeaders)
  let usedToken: string | null = null

  const existingAuth = headers.get('Authorization')
  if (existingAuth) {
    const match = /^Bearer\s+(.+)$/i.exec(existingAuth.trim())
    if (match?.[1]) {
      usedToken = normalizeToken(match[1])
    }
  } else {
    const token = getToken()
    if (token) {
      headers.set('Authorization', `Bearer ${token}`)
      usedToken = token
    }
  }

  const response = await fetch(input, {
    ...init,
    headers,
  })

  if (response.status === 401 && usedToken) {
    handleUnauthorized(usedToken)
  }

  return response
}

async function verifySession(options?: { force?: boolean }): Promise<User | null> {
  syncAuthFromStorage()
  const token = currentSnapshot.token

  // 方案 A：仅当本地存在有效 session_token 时才请求 /api/users/me，未登录访客不发请求
  if (!token) {
    if (updateSnapshot(null, null, false)) {
      notifyListeners()
    }
    return null
  }

  if (
    !options?.force &&
    lastVerifiedToken === token &&
    currentSnapshot.user !== null &&
    Date.now() - lastVerifiedAt < VERIFY_THROTTLE_MS
  ) {
    if (updateSnapshot(currentSnapshot.token, currentSnapshot.user, false)) {
      notifyListeners()
    }
    return currentSnapshot.user
  }

  if (verifyInFlight && verifyInFlightToken === token) {
    return verifyInFlight
  }

  const targetToken = token
  if (!currentSnapshot.user && updateSnapshot(targetToken, currentSnapshot.user, true)) {
    notifyListeners()
  }

  let run: Promise<User | null> | null = null
  run = (async (): Promise<User | null> => {
    try {
      const response = await fetch(AUTH_ME_API, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${targetToken}`,
        },
      })

      if (syncAuthFromStorage().token !== targetToken) {
        return currentSnapshot.user
      }

      if (response.status === 401) {
        handleUnauthorized(targetToken)
        return null
      }

      if (!response.ok) {
        console.error(`[Auth] verifySession failed: ${response.status} ${response.statusText}`)
        return currentSnapshot.user
      }

      const payload = (await response.json()) as Partial<CurrentUserResponse>

      if (syncAuthFromStorage().token !== targetToken) {
        return currentSnapshot.user
      }

      const userData = payload?.data

      if (userData?.is_active === false) {
        handleUnauthorized(targetToken)
        return null
      }

      const nextUser = normalizeUser(userData)
      if (!nextUser) {
        console.error('[Auth] verifySession invalid response payload')
        return currentSnapshot.user
      }

      lastVerifiedAt = Date.now()
      lastVerifiedToken = targetToken
      saveAuthData(targetToken, nextUser, { broadcast: true, reason: 'verify' })
      return nextUser
    } catch (error) {
      console.error('[Auth] Error during verifySession:', error)
      return currentSnapshot.user
    } finally {
      if (verifyInFlight === run) {
        verifyInFlight = null
        verifyInFlightToken = null
        if (updateSnapshot(currentSnapshot.token, currentSnapshot.user, false)) {
          notifyListeners()
        }
      }
    }
  })()

  verifyInFlight = run
  verifyInFlightToken = targetToken
  return run
}

function ensureInitialSessionVerification(): Promise<User | null> {
  ensureHydrated()
  attachGlobalListeners()

  if (initialVerifyStarted) {
    return verifyInFlight ?? Promise.resolve(currentSnapshot.user)
  }

  initialVerifyStarted = true
  if (!currentSnapshot.token) {
    return Promise.resolve(null)
  }

  return verifySession()
}

function subscribeAuthStore(listener: () => void): () => void {
  ensureHydrated()
  attachGlobalListeners()
  listeners.add(listener)

  return () => {
    listeners.delete(listener)
  }
}

function getAuthSnapshot(): AuthSnapshot {
  ensureHydrated()
  return currentSnapshot
}

function getServerAuthSnapshot(): AuthSnapshot {
  return SERVER_SNAPSHOT
}

function normalizeLoginRequest(params: LoginRequest): { account: string; password: string } {
  return {
    account: params.account?.trim() || params.username?.trim() || '',
    password: params.password,
  }
}

function mapAuthErrorMessage(message: string, fallback: string): string {
  switch (message) {
    case 'unauthorized':
    case 'user is inactive':
      return '账号或密码错误'
    case 'account already exists':
      return '账号已存在'
    case 'username already exists':
      return '用户名已存在'
    case 'invalid invite code':
      return '邀请码无效'
    case 'invite code has already been used':
      return '邀请码已被使用'
    case 'daily invite quota reached':
      return '今天的邀请码额度已经用完了'
    case 'account must be 3-32 chars and use only letters, numbers, dot, underscore, or hyphen':
      return '账号需为 3-32 位，只能使用小写字母、数字、点、下划线或连字符'
    case 'username is required':
      return '请输入用户名'
    case 'username must be at most 100 characters':
      return '用户名最多 100 个字符'
    case 'password must be at least 8 characters':
      return '密码至少需要 8 位'
    case 'password must be at most 72 characters':
      return '密码不能超过 72 位'
    case 'internal server error':
      return '服务器开小差了，请稍后再试'
    default:
      return message || fallback
  }
}

async function parseErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const error = (await response.json()) as Partial<ApiErrorResponse>
    const message = error.message || error.error || fallback
    return mapAuthErrorMessage(message, fallback)
  } catch (error) {
    console.error('[Auth] Failed to parse error response:', error)
    return fallback
  }
}

async function parseAuthSuccess(
  response: Response,
  reason: 'login' | 'register'
): Promise<AuthActionResult> {
  const data = (await response.json()) as AuthResponse
  const token = normalizeToken(data.data?.token)
  const user = normalizeUser(data.data?.user)

  if (!token || !user) {
    console.error('[Auth] Invalid response: missing token or user')
    return { user: null, error: '服务器返回了无效的登录结果' }
  }

  lastVerifiedAt = Date.now()
  lastVerifiedToken = token
  saveAuthData(token, user, { broadcast: true, reason })
  return { user, error: null }
}

async function authenticate(
  url: string,
  payload: AuthRequestPayload,
  actionLabel: 'login' | 'register'
): Promise<AuthActionResult> {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })

    if (!response.ok) {
      const fallback = actionLabel === 'login' ? '登录失败，请稍后重试' : '注册失败，请稍后重试'
      const errorMessage = await parseErrorMessage(response, fallback)
      console.error(`[Auth] ${actionLabel} failed: ${response.status} - ${errorMessage}`)
      return { user: null, error: errorMessage }
    }

    const result = await parseAuthSuccess(response, actionLabel)
    if (!result.error) {
      console.log(`[Auth] ${actionLabel} successful, token saved`)
    }
    return result
  } catch (error) {
    console.error(`[Auth] Error during ${actionLabel}:`, error)
    return {
      user: null,
      error: actionLabel === 'login' ? '登录失败，请检查网络连接' : '注册失败，请检查网络连接',
    }
  }
}

async function login(params: LoginRequest): Promise<AuthActionResult> {
  return authenticate(AUTH_LOGIN_API, normalizeLoginRequest(params), 'login')
}

async function register(params: RegisterRequest): Promise<AuthActionResult> {
  return authenticate(
    AUTH_REGISTER_API,
    {
      account: params.account.trim(),
      username: params.username.trim(),
      password: params.password,
      inviteCode: params.inviteCode.trim(),
    },
    'register'
  )
}

async function generateInviteCode(): Promise<InviteCodeActionResult> {
  const token = getToken()

  if (!token) {
    return { inviteCode: null, error: '请先登录后再生成邀请码' }
  }

  try {
    const response = await authFetch(AUTH_INVITE_CODES_API, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    })

    if (!response.ok) {
      const errorMessage = await parseErrorMessage(response, '生成邀请码失败，请稍后重试')
      console.error(`[Auth] generate invite code failed: ${response.status} - ${errorMessage}`)
      return { inviteCode: null, error: errorMessage }
    }

    const data = (await response.json()) as InviteCodeResponse

    if (!data.data?.code) {
      console.error('[Auth] Invalid invite code response: missing code')
      return { inviteCode: null, error: '服务器返回了无效的邀请码结果' }
    }

    return { inviteCode: data.data, error: null }
  } catch (error) {
    console.error('[Auth] Error during generate invite code:', error)
    return { inviteCode: null, error: '生成邀请码失败，请检查网络连接' }
  }
}

async function logout(): Promise<boolean> {
  const token = syncAuthFromStorage().token
  clearAuthInternal('logout')

  if (token) {
    try {
      const response = await fetch(AUTH_LOGOUT_API, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      if (!response.ok) {
        console.error(`[Auth] Failed to logout: ${response.status} ${response.statusText}`)
      }
    } catch (error) {
      console.error('[Auth] Error during logout:', error)
    }
  }

  console.log('[Auth] Logout successful, token cleared')
  return true
}

function isAuthenticated(): boolean {
  ensureHydrated()
  return currentSnapshot.isAuthenticated
}

function getCurrentUser(): User | null {
  ensureHydrated()
  return currentSnapshot.user
}

/**
 * 仅供单元测试重置模块单例状态使用
 */
function __resetAuthStoreForTests(): void {
  if (typeof window !== 'undefined' && listenersAttached) {
    window.removeEventListener('storage', handleStorageEvent)
    window.removeEventListener('focus', handleWindowFocus)
    window.removeEventListener('pageshow', handlePageShow)
    window.removeEventListener(AUTH_CHANGE_EVENT, handleLocalAuthChangeEvent)
  }

  if (typeof document !== 'undefined' && listenersAttached) {
    document.removeEventListener('visibilitychange', handleVisibilityChange)
  }

  if (broadcastChannel) {
    try {
      broadcastChannel.removeEventListener('message', handleBroadcastMessage)
      broadcastChannel.close()
    } catch {
      // ignore close errors
    }
    broadcastChannel = null
  }

  listeners.clear()
  currentSnapshot = SERVER_SNAPSHOT
  hydrated = false
  listenersAttached = false
  initialVerifyStarted = false
  isDispatchingLocalEvent = false
  verifyInFlight = null
  verifyInFlightToken = null
  lastVerifiedAt = 0
  lastVerifiedToken = null
}

export {
  AUTH_CHANGE_EVENT,
  AUTH_BROADCAST_CHANNEL,
  login,
  register,
  generateInviteCode,
  logout,
  isAuthenticated,
  getCurrentUser,
  getToken,
  clearAuthData,
  authFetch,
  handleUnauthorized,
  verifySession,
  syncAuthFromStorage,
  subscribeAuthStore,
  getAuthSnapshot,
  getServerAuthSnapshot,
  ensureInitialSessionVerification,
  __resetAuthStoreForTests,
}
