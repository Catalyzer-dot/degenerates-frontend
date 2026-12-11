const DEFAULT_TOWER_DEFENSE_PATH = '/godot-tower-defense/index.html'

export function resolveTowerDefenseUrl(options: {
  customUrl?: string
  isDev: boolean
  baseUrl?: string
}): string {
  const customUrl = options.customUrl?.trim()
  if (customUrl) {
    return customUrl
  }

  if (options.isDev) {
    const basePath = (options.baseUrl ?? '/').replace(/\/+$/, '')
    return `${basePath}${DEFAULT_TOWER_DEFENSE_PATH}`
  }

  return DEFAULT_TOWER_DEFENSE_PATH
}
