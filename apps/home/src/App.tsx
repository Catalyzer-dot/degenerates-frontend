import { useEffect, useState, type CSSProperties, type MouseEvent } from 'react'
import { LoginButton, SettingsButton } from '@degenerates/ui'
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
        strokeWidth="1.5"
        aria-hidden="true"
      >
        <path d="M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3" />
      </svg>
    ),
    color: '#6366f1',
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
        strokeWidth="1.5"
        aria-hidden="true"
      >
        <path d="M3 3v18h18" />
        <path d="m19 9-5 5-4-4-3 3" />
      </svg>
    ),
    color: '#10b981',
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
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="2" y="14" width="20" height="7" rx="2" />
        <path d="M6.01 17.5h.01" />
        <path d="M10.01 17.5h.01" />
        <path d="M15 10v4" />
        <path d="M17.84 7.17a4 4 0 0 0-5.66 0" />
        <path d="M20.66 4.34a8 8 0 0 0-11.31 0" />
      </svg>
    ),
    color: NETWORK_TOOLS_SECTION.accent,
    isSubpage: true,
  },
]

export default function App() {
  const [route, setRoute] = useState<HomeRoute>(() => resolveHomeRoute(window.location.pathname))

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
    document.title =
      route === 'network-tools' ? `${NETWORK_TOOLS_SECTION.title} · Degenerates` : 'Degenerates'
  }, [route])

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

  return (
    <div className={`page${route === 'network-tools' ? ' page-subpage' : ''}`}>
      <div className="settings-corner">
        <SettingsButton>
          <LoginButton mode="full" />
        </SettingsButton>
      </div>

      {route === 'network-tools' ? (
        <main className="subpage-content">
          <NetworkToolsZone onNavigateHome={(event) => navigateTo(HOME_PATH, event)} />
        </main>
      ) : (
        <>
          <header className="hero">
            <h1 className="title">Degenerates</h1>
            <p className="subtitle">A collection of tools built for fun.</p>
          </header>

          <main className="home-content">
            <nav className="grid" aria-label="Applications">
              {apps.map((app) => (
                <a
                  key={app.href}
                  href={resolveHref(app.href)}
                  className="card"
                  style={{ '--accent': app.color } as CSSProperties}
                  onClick={app.isSubpage ? (event) => navigateTo(app.href, event) : undefined}
                >
                  <div className="card-icon">{app.icon}</div>
                  <div className="card-body">
                    <h2>{app.title}</h2>
                    <p>{app.description}</p>
                  </div>
                  <div className="card-arrow">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      aria-hidden="true"
                    >
                      <path d="M5 12h14M12 5l7 7-7 7" />
                    </svg>
                  </div>
                </a>
              ))}
            </nav>
          </main>
        </>
      )}

      <footer className="footer">
        <p>degenerates.site</p>
      </footer>
    </div>
  )
}
