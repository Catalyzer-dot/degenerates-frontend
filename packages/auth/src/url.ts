const DEFAULT_API_BASE_URL = 'https://degenerates.site'

/**
 * 规范化后端 API 基础地址：
 * - 仅当 `rawUrl === undefined` 时回退到 `defaultBaseUrl`
 * - 显式配置空字符串 `''`（含纯空白）时返回 `''`，用于同源路径或 Vite 本地代理
 * - 非空地址会去除尾部多余 `/` 以及误配的尾部 `/api`（防止拼出 `//api/...` 或 `/api/api/...`）
 */
function normalizeApiBaseUrl(
  rawUrl: string | undefined,
  defaultBaseUrl: string = DEFAULT_API_BASE_URL
): string {
  const candidate = rawUrl === undefined ? defaultBaseUrl : rawUrl
  const trimmed = candidate.trim()
  if (!trimmed) {
    return ''
  }

  return trimmed
    .replace(/\/+$/, '')
    .replace(/\/api$/i, '')
    .replace(/\/+$/, '')
}

export { DEFAULT_API_BASE_URL, normalizeApiBaseUrl }
