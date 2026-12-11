export type HomeRoute = 'home' | 'network-tools'

export const HOME_PATH = '/'
export const NETWORK_TOOLS_PATH = '/network-tools'

export interface NavigationClickEventLike {
  readonly button: number
  readonly metaKey: boolean
  readonly ctrlKey: boolean
  readonly shiftKey: boolean
  readonly altKey: boolean
  readonly defaultPrevented: boolean
}

export function normalizePathname(pathname: string): string {
  if (!pathname) {
    return HOME_PATH
  }
  const [pathOnly] = pathname.split(/[?#]/, 1)
  const trimmed = pathOnly.replace(/\/+$/, '')
  return trimmed === '' ? HOME_PATH : trimmed
}

export function resolveHomeRoute(pathname: string): HomeRoute {
  return normalizePathname(pathname) === NETWORK_TOOLS_PATH ? 'network-tools' : 'home'
}

export function shouldInterceptNavigation(event: NavigationClickEventLike): boolean {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  )
}
