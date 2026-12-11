import { useEffect, useState, type CSSProperties, type MouseEvent } from 'react'
import { AppHeader, LoginButton, SettingsButton, type SiteAppItem } from '@degenerates/ui'
import { NetworkToolsZone } from './components/NetworkToolsZone'
import { NETWORK_TOOLS_SECTION } from './data/networkTools'
import {
  HOME_PATH,
  NETWORK_TOOLS_PATH,
  normalizePathname,
  resolveHomeRoute,
  shouldInterceptNavigation,
  type HomeRoute,
} from './routes'

const DEV_PORTS: Record<string, number> = {
  '/game-gallery/': 5173,
  '/fund/': 5174,
}

function resolveHref(path: string): string {
  if (import.meta.env.DEV && DEV_PORTS[path]) {
    return `http://localhost:${DEV_PORTS[path]}`
  }
  return path
}

const apps = [
  {
    title: 'Game Gallery',
    description: 'Steam game collection tracker with status management and search.',
    href: '/game-gallery/',
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3" />
      </svg>
    ),
    color: '#8b5cf6',
    isSubpage: false,
  },
  {
    title: 'Fund Tracker',
    description: 'Private fund portfolio tracker with real-time data.',
    href: '/fund/',
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3 3v18h18" />
        <path d="m19 9-5 5-4-4-3 3" />
      </svg>
    ),
    color: '#6ec6ff',
    isSubpage: false,
  },
  {
    title: NETWORK_TOOLS_SECTION.cardTitle,
    description: NETWORK_TOOLS_SECTION.cardDescription,
    href: NETWORK_TOOLS_PATH,
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <ellipse cx="12" cy="12" rx="4" ry="9" />
        <path d="M3.6 9h16.8" />
        <path d="M3.6 15h16.8" />
      </svg>
    ),
    color: NETWORK_TOOLS_SECTION.accent,
    isSubpage: true,
  },
]

export default function App() {
  const [route, setRoute] = useState<HomeRoute>(() => resolveHomeRoute(window.location.pathname))
  const isSubpage = route === 'network-tools'

  useEffect(() => {
    const handlePopState = () => {
      setRoute(resolveHomeRoute(window.location.pathname))
    }

    window.addEventListener('popstate', handlePopState)
    return () => {
      window.removeEventListener('popstate', handlePopState)
    }
  }, [])

  useEffect(() => {
    document.title = isSubpage ? `${NETWORK_TOOLS_SECTION.title} · Degenerates` : 'Degenerates'
  }, [isSubpage])

  const navigateTo = (targetPath: string, event: MouseEvent<HTMLAnchorElement>) => {
    if (!shouldInterceptNavigation(event)) {
      return
    }
    event.preventDefault()
    const normalizedTarget = normalizePathname(targetPath)
    if (normalizePathname(window.location.pathname) !== normalizedTarget) {
      window.history.pushState(null, '', normalizedTarget)
    }
    setRoute(resolveHomeRoute(normalizedTarget))
    window.scrollTo({ top: 0 })
  }

  const handleNavigateApp = (item: SiteAppItem, event: MouseEvent<HTMLAnchorElement>) => {
    if (item.id === 'home') {
      navigateTo(HOME_PATH, event)
      return
    }
    if (item.id === 'network-tools') {
      navigateTo(NETWORK_TOOLS_PATH, event)
    }
  }

  return (
    <div className={`page${isSubpage ? ' page-subpage' : ''}`}>
      <AppHeader
        variant={isSubpage ? 'app' : 'portal'}
        currentApp={isSubpage ? 'network-tools' : 'home'}
        maxWidth={isSubpage ? 808 : 1008}
        lang={isSubpage ? 'zh-CN' : undefined}
        onNavigateHome={(event) => navigateTo(HOME_PATH, event)}
        onNavigateApp={handleNavigateApp}
        settingsSlot={
          <SettingsButton>
            <LoginButton mode="full" />
          </SettingsButton>
        }
      />

      {isSubpage ? (
        <main className="subpage-content">
          <NetworkToolsZone />
        </main>
      ) : (
        <main className="home-content">
          <section className="hero" aria-labelledby="home-title">
            <h1 id="home-title" className="title">
              Degenerates
            </h1>
            <p className="subtitle">A collection of tools built for fun.</p>
          </section>

          <nav className="grid" aria-label="Applications">
            {apps.map((app) => (
              <a
                key={app.href}
                href={resolveHref(app.href)}
                className="card"
                style={{ '--accent': app.color } as CSSProperties}
                onClick={app.isSubpage ? (event) => navigateTo(app.href, event) : undefined}
              >
                <div className="card-header">
                  <div className="card-icon">{app.icon}</div>
                  <span className="card-arrow" aria-hidden="true">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M5 12h14" />
                      <path d="m13 6 6 6-6 6" />
                    </svg>
                  </span>
                </div>
                <h2 className="card-title">{app.title}</h2>
                <p className="card-description">{app.description}</p>
              </a>
            ))}
          </nav>
        </main>
      )}

      <footer className="footer">
        <p>degenerates.site</p>
      </footer>
    </div>
  )
}
