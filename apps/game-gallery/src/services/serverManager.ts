const API = 'http://127.0.0.1:17864/api'
const TOKEN_KEY = 'game-gallery-local-manager-token'
const DEFAULT_TIMEOUT_MS = 10_000
const BROWSE_TIMEOUT_MS = 120_000
const LIFECYCLE_TIMEOUT_MS = 30_000

export interface ServerApp {
  appId: number
  name: string
  folder: string
  installIssue?: string | null
  running?: boolean
  executable?: string
  configFile?: string
}

export interface ServerJob {
  id: string
  appId: number
  status: 'running' | 'succeeded' | 'failed'
  startedAt: string
  finishedAt?: string
  output: string
}

export interface ManagerState {
  managerVersion?: string
  steamCmdPath: string
  installRoot: string
  apps: ServerApp[]
  job: ServerJob | null
}

export function getManagerToken(): string {
  const rawSession = sessionStorage.getItem(TOKEN_KEY)
  const rawLegacy = localStorage.getItem(TOKEN_KEY)
  if (rawLegacy !== null) localStorage.removeItem(TOKEN_KEY)

  if (rawSession !== null) {
    const trimmedSession = rawSession.trim()
    if (trimmedSession) {
      if (trimmedSession !== rawSession) sessionStorage.setItem(TOKEN_KEY, trimmedSession)
      return trimmedSession
    }
    sessionStorage.removeItem(TOKEN_KEY)
  }

  if (rawLegacy !== null) {
    const trimmedLegacy = rawLegacy.trim()
    if (trimmedLegacy) {
      sessionStorage.setItem(TOKEN_KEY, trimmedLegacy)
      return trimmedLegacy
    }
  }
  return ''
}

export function setManagerToken(token: string): void {
  const normalized = token.trim()
  if (normalized) sessionStorage.setItem(TOKEN_KEY, normalized)
  else sessionStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(TOKEN_KEY)
}

export function clearManagerToken(): void {
  sessionStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(TOKEN_KEY)
}

function getRequestTimeoutMs(path: string): number {
  const pathname = path.split('?')[0]
  if (pathname === '/browse' || pathname.endsWith('/browse')) return BROWSE_TIMEOUT_MS
  if (/^\/apps\/\d+\/(stop|restart)$/.test(pathname)) return LIFECYCLE_TIMEOUT_MS
  return DEFAULT_TIMEOUT_MS
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  tokenOverride?: string
): Promise<T> {
  const token = tokenOverride !== undefined ? tokenOverride.trim() : getManagerToken()
  if (!token) throw new Error('请先输入 Windows 本地程序显示的配对密钥')
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), getRequestTimeoutMs(path))
  try {
    const response = await fetch(`${API}${path}`, {
      ...init,
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        'X-Manager-Token': token,
      },
    })
    const rawText = await response.text()
    let result: unknown = null
    if (rawText) {
      try {
        result = JSON.parse(rawText)
      } catch {
        result = null
      }
    }
    if (!response.ok) {
      const errorMessage =
        result &&
        typeof result === 'object' &&
        'error' in result &&
        typeof (result as { error?: unknown }).error === 'string'
          ? (result as { error: string }).error
          : rawText.trim() || `请求失败（${response.status}）`
      throw new Error(errorMessage)
    }
    if (result === null) {
      throw new Error(rawText.trim() || '本机程序返回了无效的响应格式')
    }
    return result as T
  } catch (cause) {
    if (controller.signal.aborted)
      throw new Error('本机程序响应超时，请确认目录或文件选择窗口已关闭，然后重试连接。')
    if (cause instanceof Error && !(cause instanceof TypeError)) throw cause
    throw new Error(
      '无法连接本机程序。请在 Windows 云服务器上运行管理程序，并允许浏览器访问本地网络。'
    )
  } finally {
    window.clearTimeout(timer)
  }
}

export const getManagerState = (candidateToken?: string) =>
  request<ManagerState>('/state', {}, candidateToken)

export const saveManagerSettings = (settings: Pick<ManagerState, 'steamCmdPath' | 'installRoot'>) =>
  request<ManagerState>('/settings', { method: 'PUT', body: JSON.stringify(settings) })

export const saveServerApp = (
  app: Pick<ServerApp, 'appId'> & Partial<Pick<ServerApp, 'name' | 'folder'>>
) => request<ManagerState>('/apps', { method: 'POST', body: JSON.stringify(app) })

export const browseManagerPath = (kind: 'folder' | 'steamcmd') =>
  request<{ path: string | null }>(`/browse?kind=${kind}`)

export const deleteServerApp = (appId: number) =>
  request<ManagerState>(`/apps/${appId}`, { method: 'DELETE' })

export const updateServerApp = (appId: number) =>
  request<ManagerState>(`/apps/${appId}/update`, { method: 'POST' })

export const startServerApp = (appId: number) =>
  request<ManagerState>(`/apps/${appId}/start`, { method: 'POST' })

export const stopServerApp = (appId: number) =>
  request<ManagerState>(`/apps/${appId}/stop`, { method: 'POST' })

export const restartServerApp = (appId: number) =>
  request<ManagerState>(`/apps/${appId}/restart`, { method: 'POST' })

export const browseServerConfig = (appId: number) =>
  request<{ path: string | null }>(`/apps/${appId}/config/browse`)
export const readServerConfig = (appId: number) =>
  request<{ file: string; content: string }>(`/apps/${appId}/config`)
export const saveServerConfig = (appId: number, content: string) =>
  request<ManagerState>(`/apps/${appId}/config`, {
    method: 'PUT',
    body: JSON.stringify({ content }),
  })
