export type AppId = 'home' | 'game-gallery' | 'fund' | 'network-tools'

export type AppIconKind = 'gamepad' | 'chart' | 'globe' | 'home'

export interface SiteAppItem {
  readonly id: AppId
  readonly name: string
  readonly description: string
  readonly href: string
  readonly accent: string
  readonly icon: AppIconKind
  readonly devPort: number
  readonly devPathname: string
}

export interface NavigationClickEventLike {
  readonly button: number
  readonly metaKey: boolean
  readonly ctrlKey: boolean
  readonly shiftKey: boolean
  readonly altKey: boolean
  readonly defaultPrevented: boolean
}

export const SITE_APPS: readonly SiteAppItem[] = [
  {
    id: 'game-gallery',
    name: 'Game Gallery',
    description: 'Steam library & mini-games',
    href: '/game-gallery/',
    accent: '#8b5cf6',
    icon: 'gamepad',
    devPort: 5173,
    devPathname: '/',
  },
  {
    id: 'fund',
    name: 'Fund Tracker',
    description: 'Portfolio & live valuations',
    href: '/fund/',
    accent: '#6ec6ff',
    icon: 'chart',
    devPort: 5174,
    devPathname: '/',
  },
  {
    id: 'network-tools',
    name: 'Network Tools',
    description: 'Network utilities & releases',
    href: '/network-tools',
    accent: '#38bdf8',
    icon: 'globe',
    devPort: 5175,
    devPathname: '/network-tools',
  },
] as const

export const HOME_PORTAL_APP: SiteAppItem = {
  id: 'home',
  name: 'Home Portal',
  description: 'Degenerates workspace portal',
  href: '/',
  accent: '#5e6ad2',
  icon: 'home',
  devPort: 5175,
  devPathname: '/',
} as const

export const ALL_SITE_APPS: readonly SiteAppItem[] = [...SITE_APPS, HOME_PORTAL_APP] as const

export function getAppById(id: AppId): SiteAppItem {
  return ALL_SITE_APPS.find((item) => item.id === id) ?? HOME_PORTAL_APP
}

export function isSameDevServer(a: AppId, b: AppId): boolean {
  return getAppById(a).devPort === getAppById(b).devPort
}

export interface ResolveAppHrefOptions {
  readonly isDev?: boolean
  readonly currentApp?: AppId
  readonly devHost?: string
}

export function resolveAppHref(item: SiteAppItem, options: ResolveAppHrefOptions = {}): string {
  const { isDev = false, currentApp, devHost = 'localhost' } = options

  if (!isDev) {
    return item.href
  }

  if (currentApp && isSameDevServer(currentApp, item.id)) {
    return item.href
  }

  return `http://${devHost}:${item.devPort}${item.devPathname}`
}

export function shouldInterceptAppNavigation(event: NavigationClickEventLike): boolean {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  )
}

export interface SwitcherAppEntry extends SiteAppItem {
  readonly active: boolean
}

export interface AppSwitcherSections {
  readonly apps: readonly SwitcherAppEntry[]
  readonly portal: SwitcherAppEntry
}

export function getAppSwitcherSections(currentApp: AppId): AppSwitcherSections {
  return {
    apps: SITE_APPS.map((item) => ({
      ...item,
      active: item.id === currentApp,
    })),
    portal: {
      ...HOME_PORTAL_APP,
      active: HOME_PORTAL_APP.id === currentApp,
    },
  }
}
