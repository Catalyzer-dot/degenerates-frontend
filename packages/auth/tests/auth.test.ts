import assert from 'node:assert/strict'
import test from 'node:test'
import {
  AUTH_BROADCAST_CHANNEL,
  AUTH_CHANGE_EVENT,
  __resetAuthStoreForTests,
  authFetch,
  ensureInitialSessionVerification,
  getAuthSnapshot,
  getCurrentUser,
  getToken,
  handleUnauthorized,
  isAuthenticated,
  login,
  logout,
  register,
  subscribeAuthStore,
  verifySession,
} from '../src/auth.ts'

class MemoryStorage implements Storage {
  private map = new Map<string, string>()
  setItemCalls: Array<{ key: string; value: string }> = []

  get length(): number {
    return this.map.size
  }

  clear(): void {
    this.map.clear()
  }

  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) ?? null) : null
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null
  }

  removeItem(key: string): void {
    this.map.delete(key)
  }

  setItem(key: string, value: string): void {
    const str = String(value)
    this.setItemCalls.push({ key, value: str })
    this.map.set(key, str)
  }
}

class FakeBroadcastChannel extends EventTarget {
  static channels = new Map<string, Set<FakeBroadcastChannel>>()

  readonly name: string
  onmessage: ((event: MessageEvent) => void) | null = null
  onmessageerror: ((event: MessageEvent) => void) | null = null
  closed = false

  constructor(name: string) {
    super()
    this.name = name
    let peers = FakeBroadcastChannel.channels.get(name)
    if (!peers) {
      peers = new Set()
      FakeBroadcastChannel.channels.set(name, peers)
    }
    peers.add(this)
  }

  postMessage(message: unknown): void {
    if (this.closed) {
      return
    }
    const peers = FakeBroadcastChannel.channels.get(this.name)
    if (!peers) {
      return
    }
    for (const peer of peers) {
      if (peer === this || peer.closed) {
        continue
      }
      const event = new MessageEvent('message', { data: message })
      peer.dispatchEvent(event)
      peer.onmessage?.(event)
    }
  }

  close(): void {
    this.closed = true
    FakeBroadcastChannel.channels.get(this.name)?.delete(this)
  }

  static reset(): void {
    for (const peers of FakeBroadcastChannel.channels.values()) {
      for (const peer of peers) {
        peer.closed = true
      }
    }
    FakeBroadcastChannel.channels.clear()
  }
}

interface FakeDocument extends EventTarget {
  visibilityState: DocumentVisibilityState
}

interface TestEnv {
  storage: MemoryStorage
  windowTarget: EventTarget
  documentTarget: FakeDocument
  fetchCalls: Array<{ url: string; init?: RequestInit }>
  setFetchImpl: (impl: (url: string, init?: RequestInit) => Promise<Response>) => void
  waitForPendingFetches: () => Promise<void>
  cleanup: () => Promise<void>
}

function setupTestEnv(): TestEnv {
  const originalFetch = globalThis.fetch
  const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')
  const originalBroadcastChannel = Object.getOwnPropertyDescriptor(globalThis, 'BroadcastChannel')

  FakeBroadcastChannel.reset()
  const storage = new MemoryStorage()
  const windowTarget = new EventTarget()
  const documentTarget = Object.assign(new EventTarget(), {
    visibilityState: 'visible' as DocumentVisibilityState,
  })

  const fetchCalls: Array<{ url: string; init?: RequestInit }> = []
  const pendingFetches = new Set<Promise<unknown>>()
  let fetchImpl: (url: string, init?: RequestInit) => Promise<Response> = async () =>
    new Response(JSON.stringify({ data: {} }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    writable: true,
    value: storage,
  })
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    writable: true,
    value: windowTarget,
  })
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    writable: true,
    value: documentTarget,
  })
  Object.defineProperty(globalThis, 'BroadcastChannel', {
    configurable: true,
    writable: true,
    value: FakeBroadcastChannel,
  })

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    fetchCalls.push({ url, init })
    const promise = fetchImpl(url, init)
    pendingFetches.add(promise)
    try {
      return await promise
    } finally {
      pendingFetches.delete(promise)
    }
  }) as typeof fetch

  __resetAuthStoreForTests()

  const waitForPendingFetches = async () => {
    while (pendingFetches.size > 0) {
      await Promise.allSettled(Array.from(pendingFetches))
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    await new Promise((resolve) => setTimeout(resolve, 0))
  }

  return {
    storage,
    windowTarget,
    documentTarget,
    fetchCalls,
    setFetchImpl: (impl) => {
      fetchImpl = impl
    },
    waitForPendingFetches,
    cleanup: async () => {
      __resetAuthStoreForTests()
      FakeBroadcastChannel.reset()
      globalThis.fetch = originalFetch
      if (originalLocalStorage) {
        Object.defineProperty(globalThis, 'localStorage', originalLocalStorage)
      } else {
        delete (globalThis as Record<string, unknown>).localStorage
      }
      if (originalWindow) {
        Object.defineProperty(globalThis, 'window', originalWindow)
      } else {
        delete (globalThis as Record<string, unknown>).window
      }
      if (originalDocument) {
        Object.defineProperty(globalThis, 'document', originalDocument)
      } else {
        delete (globalThis as Record<string, unknown>).document
      }
      if (originalBroadcastChannel) {
        Object.defineProperty(globalThis, 'BroadcastChannel', originalBroadcastChannel)
      } else {
        delete (globalThis as Record<string, unknown>).BroadcastChannel
      }
    },
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

test('notifies all same-page subscribers and broadcasts on login, register, and logout (including on-demand channel)', async () => {
  const env = setupTestEnv()
  try {
    // Verify BroadcastChannel works on-demand even before subscribeAuthStore()
    const peerChannel = new FakeBroadcastChannel(AUTH_BROADCAST_CHANNEL)
    const broadcastReasons: string[] = []
    peerChannel.addEventListener('message', (event) => {
      broadcastReasons.push((event as MessageEvent<{ reason: string }>).data.reason)
    })

    const customEvents: string[] = []
    env.windowTarget.addEventListener(AUTH_CHANGE_EVENT, (event) => {
      const detail = (event as CustomEvent<{ reason: string }>).detail
      customEvents.push(detail.reason)
    })

    env.setFetchImpl(async (url) => {
      if (url.endsWith('/api/auth/login/password')) {
        return jsonResponse({
          data: { token: 'tok-login', user: { id: 'u1', username: 'Alice' } },
        })
      }
      if (url.endsWith('/api/auth/register')) {
        return jsonResponse({
          data: { token: 'tok-reg', user: { id: 'u2', username: 'Bob' } },
        })
      }
      if (url.endsWith('/api/auth/logout')) {
        return jsonResponse({ data: { ok: true } })
      }
      throw new Error(`Unexpected URL: ${url}`)
    })

    const loginRes = await login({ account: 'alice', password: 'password123' })
    assert.deepEqual(loginRes, { user: { id: 'u1', username: 'Alice' }, error: null })
    assert.equal(isAuthenticated(), true)
    assert.equal(getToken(), 'tok-login')
    assert.deepEqual(getCurrentUser(), { id: 'u1', username: 'Alice' })
    assert.equal(env.fetchCalls[0].init?.credentials, undefined)
    assert.deepEqual(broadcastReasons, ['login'])

    let sub1Count = 0
    let sub2Count = 0
    const unsub1 = subscribeAuthStore(() => {
      sub1Count += 1
    })
    const unsub2 = subscribeAuthStore(() => {
      sub2Count += 1
    })

    const regRes = await register({
      account: 'bob',
      username: 'Bob',
      password: 'password123',
      inviteCode: 'ABCD-EFGH-JKLM',
    })
    assert.deepEqual(regRes, { user: { id: 'u2', username: 'Bob' }, error: null })
    assert.equal(getToken(), 'tok-reg')
    assert.equal(sub1Count, 1)
    assert.equal(sub2Count, 1)

    await logout()
    assert.equal(isAuthenticated(), false)
    assert.equal(getToken(), null)
    assert.equal(getCurrentUser(), null)
    assert.equal(env.storage.getItem('session_token'), null)
    assert.equal(env.storage.getItem('auth_user'), null)
    assert.equal(sub1Count, 2)
    assert.equal(sub2Count, 2)

    const logoutCall = env.fetchCalls.find((call) => call.url.endsWith('/api/auth/logout'))
    assert.ok(logoutCall)
    assert.equal(
      (logoutCall.init?.headers as Record<string, string>)['Authorization'],
      'Bearer tok-reg'
    )
    assert.equal(logoutCall.init?.credentials, undefined)

    assert.deepEqual(customEvents, ['login', 'register', 'logout'])
    assert.deepEqual(broadcastReasons, ['login', 'register', 'logout'])

    peerChannel.close()
    unsub1()
    unsub2()
  } finally {
    await env.cleanup()
  }
})

test('cleans orphan auth_user without valid session_token and never treats it as authenticated', async () => {
  const env = setupTestEnv()
  try {
    env.storage.setItem('auth_user', JSON.stringify({ id: 'u1', username: 'Ghost' }))

    assert.equal(isAuthenticated(), false)
    assert.equal(getCurrentUser(), null)
    assert.equal(getToken(), null)
    assert.equal(env.storage.getItem('auth_user'), null)

    __resetAuthStoreForTests()
    env.storage.setItem('session_token', '   ')
    env.storage.setItem('auth_user', JSON.stringify({ id: 'u1', username: 'Ghost' }))

    const snapshot = getAuthSnapshot()
    assert.equal(snapshot.isAuthenticated, false)
    assert.equal(snapshot.token, null)
    assert.equal(snapshot.user, null)
    assert.equal(env.storage.getItem('session_token'), null)
    assert.equal(env.storage.getItem('auth_user'), null)
  } finally {
    await env.cleanup()
  }
})

test('verifySession skips network request when no token exists', async () => {
  const env = setupTestEnv()
  try {
    const user = await verifySession()
    const initialUser = await ensureInitialSessionVerification()

    assert.equal(user, null)
    assert.equal(initialUser, null)
    assert.equal(env.fetchCalls.length, 0)
  } finally {
    await env.cleanup()
  }
})

test('verifySession refreshes user on 200, deduplicates concurrent calls, throttles 60s, and skips redundant setItem', async () => {
  const env = setupTestEnv()
  try {
    env.storage.setItem('session_token', 'tok-1')
    env.storage.setItem('auth_user', JSON.stringify({ id: 'u1', username: 'OldName' }))
    env.storage.setItemCalls = []

    const firstFetch = createDeferred<Response>()
    let requestCount = 0
    env.setFetchImpl(async () => {
      requestCount += 1
      if (requestCount === 1) {
        return firstFetch.promise
      }
      if (requestCount === 2) {
        return jsonResponse({ data: { id: 'u1', username: 'FreshName', is_active: true } })
      }
      return jsonResponse({ data: { id: 'u1', username: 'RecoveredName', is_active: true } })
    })

    let notifyCount = 0
    const unsub = subscribeAuthStore(() => {
      notifyCount += 1
    })

    const p1 = verifySession()
    const p2 = verifySession()
    assert.equal(env.fetchCalls.length, 1)
    assert.equal(env.fetchCalls[0].init?.credentials, undefined)

    firstFetch.resolve(jsonResponse({ data: { id: 'u1', username: 'FreshName', is_active: true } }))

    const [u1, u2] = await Promise.all([p1, p2])
    assert.deepEqual(u1, { id: 'u1', username: 'FreshName' })
    assert.deepEqual(u2, { id: 'u1', username: 'FreshName' })
    assert.deepEqual(getCurrentUser(), { id: 'u1', username: 'FreshName' })
    assert.equal(notifyCount, 1)
    // Only auth_user changed, session_token was unchanged so setItem only wrote auth_user
    assert.deepEqual(
      env.storage.setItemCalls.map((c) => c.key),
      ['auth_user']
    )

    // Within 60s throttle window with valid cached user: should NOT call fetch again
    const throttled = await verifySession()
    assert.deepEqual(throttled, { id: 'u1', username: 'FreshName' })
    assert.equal(env.fetchCalls.length, 1)

    // Forced verify with identical user skips redundant setItem writes
    env.storage.setItemCalls = []
    const forcedSame = await verifySession({ force: true })
    assert.deepEqual(forcedSame, { id: 'u1', username: 'FreshName' })
    assert.equal(env.fetchCalls.length, 2)
    assert.equal(env.storage.setItemCalls.length, 0)

    // If auth_user is externally corrupted/removed within 60s, non-forced verifySession MUST NOT be throttled
    env.storage.removeItem('auth_user')
    const recovered = await verifySession()
    assert.deepEqual(recovered, { id: 'u1', username: 'RecoveredName' })
    assert.equal(env.fetchCalls.length, 3)

    unsub()
  } finally {
    await env.cleanup()
  }
})

test('verifySession clears auth on 401 or inactive user, preserves cache on 500/network error, and remains retryable without force after 500', async () => {
  const env = setupTestEnv()
  try {
    // 1. 500 preserves cached user and does NOT throttle next non-forced verifySession
    env.storage.setItem('session_token', 'tok-500')
    env.storage.setItem('auth_user', JSON.stringify({ id: 'u1', username: 'Alice' }))
    let call = 0
    env.setFetchImpl(async () => {
      call += 1
      if (call === 1) {
        return jsonResponse({ error: 'internal server error' }, 500)
      }
      return jsonResponse({ data: { id: 'u1', username: 'AliceRecovered', is_active: true } }, 200)
    })

    const userAfter500 = await verifySession()
    assert.deepEqual(userAfter500, { id: 'u1', username: 'Alice' })
    assert.equal(isAuthenticated(), true)

    // Non-forced retry immediately after 500 must NOT be blocked by 60s throttle
    const retriedUser = await verifySession()
    assert.deepEqual(retriedUser, { id: 'u1', username: 'AliceRecovered' })
    assert.equal(env.fetchCalls.length, 2)

    // 2. Network error preserves cached user
    env.setFetchImpl(async () => {
      throw new TypeError('Failed to fetch')
    })

    const userAfterNetworkError = await verifySession({ force: true })
    assert.deepEqual(userAfterNetworkError, { id: 'u1', username: 'AliceRecovered' })
    assert.equal(isAuthenticated(), true)

    // 3. 401 clears auth
    env.setFetchImpl(async () => jsonResponse({ error: 'unauthorized' }, 401))

    const userAfter401 = await verifySession({ force: true })
    assert.equal(userAfter401, null)
    assert.equal(isAuthenticated(), false)
    assert.equal(getToken(), null)
    assert.equal(env.storage.getItem('session_token'), null)
    assert.equal(env.storage.getItem('auth_user'), null)

    // 4. is_active === false clears auth
    __resetAuthStoreForTests()
    env.storage.setItem('session_token', 'tok-inactive')
    env.storage.setItem('auth_user', JSON.stringify({ id: 'u2', username: 'Disabled' }))
    env.setFetchImpl(async () =>
      jsonResponse({ data: { id: 'u2', username: 'Disabled', is_active: false } }, 200)
    )

    const userAfterInactive = await verifySession({ force: true })
    assert.equal(userAfterInactive, null)
    assert.equal(isAuthenticated(), false)
    assert.equal(env.storage.getItem('session_token'), null)
  } finally {
    await env.cleanup()
  }
})

test('Blocker-1: verifySession guards token after response.json() and scopes isInitializing to the latest in-flight check', async () => {
  const env = setupTestEnv()
  try {
    // Part A: logout happens while response.json() is pending -> must NOT overwrite logged-out state
    env.storage.setItem('session_token', 'tok-a')
    env.storage.setItem('auth_user', JSON.stringify({ id: 'u1', username: 'Alice' }))

    const jsonDeferred = createDeferred<unknown>()
    env.setFetchImpl(async () => {
      const fakeResponse = {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: () => jsonDeferred.promise,
      } as Response
      return fakeResponse
    })

    const verifyPromise = verifySession({ force: true })
    await new Promise((resolve) => setTimeout(resolve, 0))

    // Another tab logs out while response.json() is still suspended
    env.storage.removeItem('session_token')
    env.storage.removeItem('auth_user')

    jsonDeferred.resolve({ data: { id: 'u1', username: 'Alice', is_active: true } })
    const resultAfterLogout = await verifyPromise
    assert.equal(resultAfterLogout, null)
    assert.equal(isAuthenticated(), false)
    assert.equal(env.storage.getItem('session_token'), null)
    assert.equal(env.storage.getItem('auth_user'), null)

    // Part B: account switches during response.json() -> must NOT overwrite new account
    __resetAuthStoreForTests()
    env.storage.setItem('session_token', 'tok-old')
    env.storage.setItem('auth_user', JSON.stringify({ id: 'u1', username: 'Alice' }))
    const switchJsonDeferred = createDeferred<unknown>()
    env.setFetchImpl(async () => {
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: () => switchJsonDeferred.promise,
      } as Response
    })

    const oldVerify = verifySession({ force: true })
    await new Promise((resolve) => setTimeout(resolve, 0))

    // Switch account in localStorage to tok-new
    env.storage.setItem('session_token', 'tok-new')
    env.storage.setItem('auth_user', JSON.stringify({ id: 'u2', username: 'Bob' }))

    switchJsonDeferred.resolve({ data: { id: 'u1', username: 'AliceStale', is_active: true } })
    const resultAfterSwitch = await oldVerify
    assert.deepEqual(resultAfterSwitch, { id: 'u2', username: 'Bob' })
    assert.equal(getToken(), 'tok-new')
    assert.deepEqual(getCurrentUser(), { id: 'u2', username: 'Bob' })

    // Part C: concurrent verifySession across account switch -> old verify finishing early must NOT clear new isInitializing
    __resetAuthStoreForTests()
    env.storage.clear()
    env.storage.setItem('session_token', 'tok-init-a')
    const fetchA = createDeferred<Response>()
    const fetchB = createDeferred<Response>()

    env.setFetchImpl(async (_url, init) => {
      const auth = new Headers(init?.headers).get('Authorization')
      if (auth === 'Bearer tok-init-a') {
        return fetchA.promise
      }
      if (auth === 'Bearer tok-init-b') {
        return fetchB.promise
      }
      throw new Error(`Unexpected auth header: ${auth}`)
    })

    const verifyA = verifySession()
    assert.equal(getAuthSnapshot().isInitializing, true)

    // Switch token before verifyA resolves, and start verifyB (also missing auth_user)
    env.storage.setItem('session_token', 'tok-init-b')
    const verifyB = verifySession()
    assert.equal(getAuthSnapshot().isInitializing, true)

    // Old verifyA finishes first -> isInitializing MUST remain true because verifyB is still in flight
    fetchA.resolve(jsonResponse({ data: { id: 'ua', username: 'UserA', is_active: true } }))
    await verifyA
    assert.equal(getAuthSnapshot().isInitializing, true)
    assert.equal(getAuthSnapshot().token, 'tok-init-b')

    // Now verifyB finishes -> isInitializing flips to false and UserB is hydrated
    fetchB.resolve(jsonResponse({ data: { id: 'ub', username: 'UserB', is_active: true } }))
    const userB = await verifyB
    assert.deepEqual(userB, { id: 'ub', username: 'UserB' })
    assert.equal(getAuthSnapshot().isInitializing, false)
    assert.equal(isAuthenticated(), true)
  } finally {
    await env.cleanup()
  }
})

test('Blocker-2: slow logout clears local state immediately and does not wipe a new login occurring mid-request', async () => {
  const env = setupTestEnv()
  try {
    env.storage.setItem('session_token', 'tok-old-session')
    env.storage.setItem('auth_user', JSON.stringify({ id: 'u1', username: 'Alice' }))

    const slowLogoutDeferred = createDeferred<Response>()
    env.setFetchImpl(async (url) => {
      if (url.endsWith('/api/auth/logout')) {
        return slowLogoutDeferred.promise
      }
      if (url.endsWith('/api/auth/login/password')) {
        return jsonResponse({
          data: { token: 'tok-relogin', user: { id: 'u2', username: 'Bob' } },
        })
      }
      throw new Error(`Unexpected URL: ${url}`)
    })

    const logoutPromise = logout()

    // Local auth state MUST already be cleared synchronously before slow logout finishes
    assert.equal(isAuthenticated(), false)
    assert.equal(getToken(), null)
    assert.equal(env.storage.getItem('session_token'), null)

    // User immediately logs in as Bob while slow logout is still pending
    const loginRes = await login({ account: 'bob', password: 'password123' })
    assert.deepEqual(loginRes, { user: { id: 'u2', username: 'Bob' }, error: null })
    assert.equal(isAuthenticated(), true)
    assert.equal(getToken(), 'tok-relogin')

    // Now slow logout finally resolves -> MUST NOT wipe Bob's new session
    slowLogoutDeferred.resolve(jsonResponse({ data: { ok: true } }))
    await logoutPromise

    assert.equal(isAuthenticated(), true)
    assert.equal(getToken(), 'tok-relogin')
    assert.deepEqual(getCurrentUser(), { id: 'u2', username: 'Bob' })
    assert.equal(env.storage.getItem('session_token'), 'tok-relogin')
  } finally {
    await env.cleanup()
  }
})

test('Blocker-3: handleUnauthorized reads latest localStorage before clearing so cross-tab switch is never wiped by stale 401', async () => {
  const env = setupTestEnv()
  try {
    env.storage.setItem('session_token', 'tokenA')
    env.storage.setItem('auth_user', JSON.stringify({ id: 'uA', username: 'Alice' }))
    assert.equal(getToken(), 'tokenA')

    // Another tab switches account and writes tokenB to localStorage before storage/BroadcastChannel event fires here
    env.storage.setItem('session_token', 'tokenB')
    env.storage.setItem('auth_user', JSON.stringify({ id: 'uB', username: 'Bob' }))

    // Stale in-flight request from this tab carrying tokenA returns 401
    handleUnauthorized('tokenA')

    // tokenB MUST remain intact and snapshot is synced to Bob
    assert.equal(isAuthenticated(), true)
    assert.equal(getToken(), 'tokenB')
    assert.deepEqual(getCurrentUser(), { id: 'uB', username: 'Bob' })
    assert.equal(env.storage.getItem('session_token'), 'tokenB')
  } finally {
    await env.cleanup()
  }
})

test('authFetch preserves Request headers, injects Bearer token, clears state on 401, and guards against re-login races', async () => {
  const env = setupTestEnv()
  try {
    env.storage.setItem('session_token', 'tok-active')
    env.storage.setItem('auth_user', JSON.stringify({ id: 'u1', username: 'Alice' }))

    env.setFetchImpl(async (_url, init) => {
      const headers = new Headers(init?.headers)
      assert.equal(headers.get('Authorization'), 'Bearer tok-active')
      assert.equal(headers.get('X-From-Request'), 'preserved')
      assert.equal(init?.credentials, undefined)
      return jsonResponse({ error: 'unauthorized' }, 401)
    })

    let notified = 0
    const unsub = subscribeAuthStore(() => {
      notified += 1
    })

    const req = new Request('https://degenerates.site/api/fund/watchlist', {
      headers: { 'X-From-Request': 'preserved' },
    })
    const res = await authFetch(req)
    assert.equal(res.status, 401)
    assert.equal(isAuthenticated(), false)
    assert.equal(getToken(), null)
    assert.equal(notified, 1)

    // Re-login race protection: stale 401 from an old token must NOT clear the new token
    env.setFetchImpl(async () =>
      jsonResponse({
        data: { token: 'tok-fresh', user: { id: 'u2', username: 'Bob' } },
      })
    )
    await login({ account: 'bob', password: 'password123' })
    assert.equal(getToken(), 'tok-fresh')

    handleUnauthorized('tok-stale-old')
    assert.equal(isAuthenticated(), true)
    assert.equal(getToken(), 'tok-fresh')
    assert.deepEqual(getCurrentUser(), { id: 'u2', username: 'Bob' })

    // Anonymous request (null token) returning 401 after user logged in must NOT clear new token
    handleUnauthorized(null)
    assert.equal(isAuthenticated(), true)
    assert.equal(getToken(), 'tok-fresh')

    // Matching current token DOES clear auth
    handleUnauthorized('tok-fresh')
    assert.equal(isAuthenticated(), false)
    assert.equal(getToken(), null)

    unsub()
  } finally {
    await env.cleanup()
  }
})

test('syncs auth state across tabs via storage events and BroadcastChannel without echo ping-pong', async () => {
  const env = setupTestEnv()
  try {
    let notifyCount = 0
    const unsub = subscribeAuthStore(() => {
      notifyCount += 1
    })

    const observerChannel = new FakeBroadcastChannel(AUTH_BROADCAST_CHANNEL)
    const echoedMessages: unknown[] = []
    observerChannel.addEventListener('message', (event) => {
      echoedMessages.push((event as MessageEvent).data)
    })

    env.setFetchImpl(async (url) => {
      assert.ok(url.endsWith('/api/users/me'))
      return jsonResponse({ data: { id: 'u9', username: 'TabTwo', is_active: true } })
    })

    assert.equal(isAuthenticated(), false)

    // Another tab logs in and writes localStorage + fires storage event
    env.storage.setItem('session_token', 'tok-tab2')
    env.storage.setItem('auth_user', JSON.stringify({ id: 'u9', username: 'TabTwo' }))
    const storageLoginEvent = Object.assign(new Event('storage'), { key: 'session_token' })
    env.windowTarget.dispatchEvent(storageLoginEvent)
    await env.waitForPendingFetches()

    assert.equal(isAuthenticated(), true)
    assert.equal(getToken(), 'tok-tab2')
    assert.deepEqual(getCurrentUser(), { id: 'u9', username: 'TabTwo' })
    assert.equal(notifyCount, 1)
    assert.equal(echoedMessages.length, 0)

    // Another tab logs out and notifies via BroadcastChannel
    env.storage.removeItem('session_token')
    env.storage.removeItem('auth_user')
    const remoteTabChannel = new FakeBroadcastChannel(AUTH_BROADCAST_CHANNEL)
    remoteTabChannel.postMessage({ type: 'auth-change', reason: 'logout' })
    await env.waitForPendingFetches()

    assert.equal(isAuthenticated(), false)
    assert.equal(getToken(), null)
    assert.equal(getCurrentUser(), null)
    assert.equal(notifyCount, 2)
    // Observer saw only the remoteTabChannel's post, zero echo back from our store
    assert.equal(echoedMessages.length, 1)

    remoteTabChannel.close()
    observerChannel.close()
    unsub()
  } finally {
    await env.cleanup()
  }
})

test('hydrates user when only session_token exists and verifies on focus/visibility/pageshow only when token exists', async () => {
  const env = setupTestEnv()
  try {
    const unsub = subscribeAuthStore(() => {})

    // Without token: focus / visibilitychange / pageshow must NOT send /api/users/me
    env.windowTarget.dispatchEvent(new Event('focus'))
    env.documentTarget.dispatchEvent(new Event('visibilitychange'))
    env.windowTarget.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
    await env.waitForPendingFetches()
    assert.equal(env.fetchCalls.length, 0)

    // With token but missing auth_user: not authenticated until verifySession hydrates user
    env.storage.setItem('session_token', 'tok-hydrate')
    const storageEvent = Object.assign(new Event('storage'), { key: 'session_token' })

    env.setFetchImpl(async (url) => {
      assert.ok(url.endsWith('/api/users/me'))
      return jsonResponse({ data: { id: 'u7', username: 'HydratedUser', is_active: true } })
    })

    env.windowTarget.dispatchEvent(storageEvent)
    await env.waitForPendingFetches()

    assert.equal(isAuthenticated(), true)
    assert.deepEqual(getCurrentUser(), { id: 'u7', username: 'HydratedUser' })
    assert.equal(env.fetchCalls.length, 1)

    // Subsequent focus within 60s is throttled (no extra fetch)
    env.windowTarget.dispatchEvent(new Event('focus'))
    await env.waitForPendingFetches()
    assert.equal(env.fetchCalls.length, 1)

    // bfcache pageshow (persisted: true) forces re-verify
    env.windowTarget.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
    await env.waitForPendingFetches()
    assert.equal(env.fetchCalls.length, 2)

    unsub()
  } finally {
    await env.cleanup()
  }
})

test('degrades gracefully when localStorage throws SecurityError', async () => {
  const env = setupTestEnv()
  try {
    const securityError = new Error('The operation is insecure.')
    securityError.name = 'SecurityError'

    // Case 1: accessing globalThis.localStorage getter itself throws SecurityError
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw securityError
      },
    })
    __resetAuthStoreForTests()

    assert.equal(isAuthenticated(), false)
    assert.equal(getToken(), null)
    assert.equal(getCurrentUser(), null)

    env.setFetchImpl(async (url) => {
      if (url.endsWith('/api/auth/login/password')) {
        return jsonResponse({
          data: { token: 'tok-mem', user: { id: 'u-mem', username: 'MemUser' } },
        })
      }
      if (url.endsWith('/api/auth/logout')) {
        return jsonResponse({ data: { ok: true } })
      }
      throw new Error(`Unexpected URL: ${url}`)
    })

    const loginRes = await login({ account: 'mem', password: 'password123' })
    assert.deepEqual(loginRes, { user: { id: 'u-mem', username: 'MemUser' }, error: null })
    assert.equal(isAuthenticated(), true)
    assert.equal(getToken(), 'tok-mem')

    await logout()
    assert.equal(isAuthenticated(), false)
    const logoutCall1 = env.fetchCalls.find((call) => call.url.endsWith('/api/auth/logout'))
    assert.ok(logoutCall1)
    assert.equal(
      (logoutCall1.init?.headers as Record<string, string>)['Authorization'],
      'Bearer tok-mem'
    )

    // Case 2: localStorage methods throw SecurityError
    const throwingStorage: Storage = {
      length: 0,
      clear() {
        throw securityError
      },
      getItem() {
        throw securityError
      },
      key() {
        throw securityError
      },
      removeItem() {
        throw securityError
      },
      setItem() {
        throw securityError
      },
    }
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: throwingStorage,
    })
    __resetAuthStoreForTests()
    env.fetchCalls.length = 0

    assert.equal(isAuthenticated(), false)
    assert.equal(await verifySession(), null)
    const loginRes2 = await login({ account: 'mem', password: 'password123' })
    assert.deepEqual(loginRes2, { user: { id: 'u-mem', username: 'MemUser' }, error: null })
    assert.equal(isAuthenticated(), true)

    await logout()
    assert.equal(isAuthenticated(), false)
    const logoutCall2 = env.fetchCalls.find((call) => call.url.endsWith('/api/auth/logout'))
    assert.ok(logoutCall2)
    assert.equal(
      (logoutCall2.init?.headers as Record<string, string>)['Authorization'],
      'Bearer tok-mem'
    )
  } finally {
    await env.cleanup()
  }
})
