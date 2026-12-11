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
    this.map.set(key, String(value))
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
  cleanup: () => void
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
    return fetchImpl(url, init)
  }) as typeof fetch

  __resetAuthStoreForTests()

  return {
    storage,
    windowTarget,
    documentTarget,
    fetchCalls,
    setFetchImpl: (impl) => {
      fetchImpl = impl
    },
    cleanup: () => {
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

test('notifies all same-page subscribers and broadcasts on login, register, and logout', async () => {
  const env = setupTestEnv()
  try {
    let sub1Count = 0
    let sub2Count = 0
    const unsub1 = subscribeAuthStore(() => {
      sub1Count += 1
    })
    const unsub2 = subscribeAuthStore(() => {
      sub2Count += 1
    })

    const customEvents: string[] = []
    env.windowTarget.addEventListener(AUTH_CHANGE_EVENT, (event) => {
      const detail = (event as CustomEvent<{ reason: string }>).detail
      customEvents.push(detail.reason)
    })

    const peerChannel = new FakeBroadcastChannel(AUTH_BROADCAST_CHANNEL)
    const broadcastReasons: string[] = []
    peerChannel.addEventListener('message', (event) => {
      broadcastReasons.push((event as MessageEvent<{ reason: string }>).data.reason)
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
    assert.equal(sub1Count, 1)
    assert.equal(sub2Count, 1)
    assert.equal(env.fetchCalls[0].init?.credentials, undefined)

    const regRes = await register({
      account: 'bob',
      username: 'Bob',
      password: 'password123',
      inviteCode: 'ABCD-EFGH-JKLM',
    })
    assert.deepEqual(regRes, { user: { id: 'u2', username: 'Bob' }, error: null })
    assert.equal(getToken(), 'tok-reg')
    assert.equal(sub1Count, 2)
    assert.equal(sub2Count, 2)

    await logout()
    assert.equal(isAuthenticated(), false)
    assert.equal(getToken(), null)
    assert.equal(getCurrentUser(), null)
    assert.equal(env.storage.getItem('session_token'), null)
    assert.equal(env.storage.getItem('auth_user'), null)
    assert.equal(sub1Count, 3)
    assert.equal(sub2Count, 3)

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
    env.cleanup()
  }
})

test('cleans orphan auth_user without valid session_token and never treats it as authenticated', () => {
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
    env.cleanup()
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
    env.cleanup()
  }
})

test('verifySession refreshes user on 200, deduplicates concurrent calls, and throttles for 60s', async () => {
  const env = setupTestEnv()
  try {
    env.storage.setItem('session_token', 'tok-1')
    env.storage.setItem('auth_user', JSON.stringify({ id: 'u1', username: 'OldName' }))

    let resolveFetch!: (res: Response) => void
    let requestCount = 0
    env.setFetchImpl(async () => {
      requestCount += 1
      if (requestCount === 1) {
        return new Promise<Response>((resolve) => {
          resolveFetch = resolve
        })
      }
      return jsonResponse({ data: { id: 'u1', username: 'ForcedName', is_active: true } })
    })

    let notifyCount = 0
    const unsub = subscribeAuthStore(() => {
      notifyCount += 1
    })

    const p1 = verifySession()
    const p2 = verifySession()
    assert.equal(env.fetchCalls.length, 1)
    assert.equal(env.fetchCalls[0].init?.credentials, undefined)

    resolveFetch(jsonResponse({ data: { id: 'u1', username: 'FreshName', is_active: true } }))

    const [u1, u2] = await Promise.all([p1, p2])
    assert.deepEqual(u1, { id: 'u1', username: 'FreshName' })
    assert.deepEqual(u2, { id: 'u1', username: 'FreshName' })
    assert.deepEqual(getCurrentUser(), { id: 'u1', username: 'FreshName' })
    assert.equal(notifyCount, 1)

    // Within 60s throttle window: should NOT call fetch again
    const throttled = await verifySession()
    assert.deepEqual(throttled, { id: 'u1', username: 'FreshName' })
    assert.equal(env.fetchCalls.length, 1)

    // With force: true: bypasses throttle
    const forced = await verifySession({ force: true })
    assert.deepEqual(forced, { id: 'u1', username: 'ForcedName' })
    assert.equal(env.fetchCalls.length, 2)
    assert.equal(notifyCount, 2)

    unsub()
  } finally {
    env.cleanup()
  }
})

test('verifySession clears auth on 401 or inactive user, and preserves cache on 500 or network failure', async () => {
  const env = setupTestEnv()
  try {
    // 1. 500 preserves cached user
    env.storage.setItem('session_token', 'tok-500')
    env.storage.setItem('auth_user', JSON.stringify({ id: 'u1', username: 'Alice' }))
    env.setFetchImpl(async () => jsonResponse({ error: 'internal server error' }, 500))

    const userAfter500 = await verifySession({ force: true })
    assert.deepEqual(userAfter500, { id: 'u1', username: 'Alice' })
    assert.equal(isAuthenticated(), true)

    // 2. Network error preserves cached user
    env.setFetchImpl(async () => {
      throw new TypeError('Failed to fetch')
    })

    const userAfterNetworkError = await verifySession({ force: true })
    assert.deepEqual(userAfterNetworkError, { id: 'u1', username: 'Alice' })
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
    env.cleanup()
  }
})

test('authFetch injects Bearer token, clears state on 401, and handleUnauthorized guards against re-login races', async () => {
  const env = setupTestEnv()
  try {
    env.storage.setItem('session_token', 'tok-active')
    env.storage.setItem('auth_user', JSON.stringify({ id: 'u1', username: 'Alice' }))

    env.setFetchImpl(async (_url, init) => {
      const headers = new Headers(init?.headers)
      assert.equal(headers.get('Authorization'), 'Bearer tok-active')
      assert.equal(headers.get('X-Custom'), 'yes')
      assert.equal(init?.credentials, undefined)
      return jsonResponse({ error: 'unauthorized' }, 401)
    })

    let notified = 0
    const unsub = subscribeAuthStore(() => {
      notified += 1
    })

    const res = await authFetch('https://degenerates.site/api/fund/watchlist', {
      headers: { 'X-Custom': 'yes' },
    })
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
    env.cleanup()
  }
})

test('syncs auth state across tabs via storage events and BroadcastChannel', async () => {
  const env = setupTestEnv()
  try {
    let notifyCount = 0
    const unsub = subscribeAuthStore(() => {
      notifyCount += 1
    })

    assert.equal(isAuthenticated(), false)

    // Another tab logs in and writes localStorage + fires storage event
    env.storage.setItem('session_token', 'tok-tab2')
    env.storage.setItem('auth_user', JSON.stringify({ id: 'u9', username: 'TabTwo' }))
    const storageLoginEvent = Object.assign(new Event('storage'), { key: 'session_token' })
    env.windowTarget.dispatchEvent(storageLoginEvent)

    assert.equal(isAuthenticated(), true)
    assert.equal(getToken(), 'tok-tab2')
    assert.deepEqual(getCurrentUser(), { id: 'u9', username: 'TabTwo' })
    assert.equal(notifyCount, 1)

    // Another tab logs out and notifies via BroadcastChannel
    env.storage.removeItem('session_token')
    env.storage.removeItem('auth_user')
    const remoteTabChannel = new FakeBroadcastChannel(AUTH_BROADCAST_CHANNEL)
    remoteTabChannel.postMessage({ type: 'auth-change', reason: 'logout' })

    assert.equal(isAuthenticated(), false)
    assert.equal(getToken(), null)
    assert.equal(getCurrentUser(), null)
    assert.equal(notifyCount, 2)

    remoteTabChannel.close()
    unsub()
  } finally {
    env.cleanup()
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
    assert.equal(env.fetchCalls.length, 0)

    // With token but missing auth_user: not authenticated until verifySession hydrates user
    env.storage.setItem('session_token', 'tok-hydrate')
    const storageEvent = Object.assign(new Event('storage'), { key: 'session_token' })

    env.setFetchImpl(async (url) => {
      assert.ok(url.endsWith('/api/users/me'))
      return jsonResponse({ data: { id: 'u7', username: 'HydratedUser', is_active: true } })
    })

    env.windowTarget.dispatchEvent(storageEvent)
    // Wait for async verifySession triggered by storage event
    await new Promise((resolve) => setTimeout(resolve, 10))

    assert.equal(isAuthenticated(), true)
    assert.deepEqual(getCurrentUser(), { id: 'u7', username: 'HydratedUser' })
    assert.equal(env.fetchCalls.length, 1)

    // Subsequent focus within 60s is throttled (no extra fetch)
    env.windowTarget.dispatchEvent(new Event('focus'))
    await new Promise((resolve) => setTimeout(resolve, 10))
    assert.equal(env.fetchCalls.length, 1)

    // bfcache pageshow (persisted: true) forces re-verify
    env.windowTarget.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
    await new Promise((resolve) => setTimeout(resolve, 10))
    assert.equal(env.fetchCalls.length, 2)

    unsub()
  } finally {
    env.cleanup()
  }
})
