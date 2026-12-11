import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from 'react'
import {
  getAppById,
  getAppSwitcherSections,
  HOME_PORTAL_APP,
  resolveAppHref,
  shouldInterceptAppNavigation,
  type AppIconKind,
  type AppId,
  type SiteAppItem,
} from './apps'
import styles from './index.module.scss'

export interface AppHeaderProps {
  variant?: 'portal' | 'app'
  currentApp: AppId
  maxWidth?: number | string
  sticky?: boolean
  hidden?: boolean
  headerRef?: Ref<HTMLElement>
  onNavigateHome?: (event: MouseEvent<HTMLAnchorElement>) => void
  onNavigateApp?: (item: SiteAppItem, event: MouseEvent<HTMLAnchorElement>) => void
  subBreadcrumb?: ReactNode
  centerSlot?: ReactNode
  actionsSlot?: ReactNode
  settingsSlot?: ReactNode
  className?: string
  lang?: string
  showPortalSwitcher?: boolean
}

function AppIcon({ kind }: { kind: AppIconKind }) {
  switch (kind) {
    case 'gamepad':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3" />
        </svg>
      )
    case 'chart':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 3v18h18" />
          <path d="m19 9-5 5-4-4-3 3" />
        </svg>
      )
    case 'globe':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <ellipse cx="12" cy="12" rx="4" ry="9" />
          <path d="M3.6 9h16.8" />
          <path d="M3.6 15h16.8" />
        </svg>
      )
    case 'home':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m3 10 9-7 9 7" />
          <path d="M5 10v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9" />
        </svg>
      )
  }
}

function ChevronDownIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  )
}

export function AppHeader({
  variant = 'app',
  currentApp,
  maxWidth,
  sticky,
  hidden = false,
  headerRef,
  onNavigateHome,
  onNavigateApp,
  subBreadcrumb,
  centerSlot,
  actionsSlot,
  settingsSlot,
  className,
  lang,
  showPortalSwitcher = false,
}: AppHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const switcherRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuId = useId()

  const isPortal = variant === 'portal'
  const isSticky = sticky ?? !isPortal
  const isDev = Boolean(import.meta.env.DEV)
  const activeApp = getAppById(currentApp)
  const { apps, portal } = getAppSwitcherSections(currentApp)
  const homeHref = resolveAppHref(HOME_PORTAL_APP, { isDev, currentApp })

  const closeMenu = useCallback((restoreFocus = false) => {
    setMenuOpen(false)
    if (restoreFocus) {
      triggerRef.current?.focus()
    }
  }, [])

  useEffect(() => {
    if (!menuOpen) return

    const handlePointerDown = (event: MouseEvent | globalThis.MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(event.target as Node)) {
        setMenuOpen(false)
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return
      if (event.key === 'Escape') {
        event.preventDefault()
        closeMenu(true)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuOpen, closeMenu])

  const handleHomeClick = (event: MouseEvent<HTMLAnchorElement>) => {
    closeMenu()
    if (!shouldInterceptAppNavigation(event)) {
      return
    }
    if (onNavigateHome) {
      onNavigateHome(event)
      return
    }
    if (onNavigateApp) {
      onNavigateApp(HOME_PORTAL_APP, event)
    }
  }

  const handleMenuItemClick = (item: SiteAppItem, event: MouseEvent<HTMLAnchorElement>) => {
    closeMenu()
    if (!shouldInterceptAppNavigation(event)) {
      return
    }
    if (onNavigateApp) {
      onNavigateApp(item, event)
      return
    }
    if (item.id === HOME_PORTAL_APP.id && onNavigateHome) {
      onNavigateHome(event)
      return
    }
    if (item.id === currentApp) {
      event.preventDefault()
    }
  }

  const headerStyle: CSSProperties | undefined =
    maxWidth !== undefined
      ? ({
          '--dg-header-max-width': typeof maxWidth === 'number' ? `${maxWidth}px` : maxWidth,
        } as CSSProperties)
      : undefined

  const headerClasses = [
    styles.header,
    isPortal ? styles.headerPortal : styles.headerApp,
    isSticky ? styles.headerSticky : '',
    hidden && !isPortal ? styles.headerHidden : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ')

  const renderSwitcher = () => (
    <div className={styles.switcherWrap} ref={switcherRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`${styles.switcherTrigger}${menuOpen ? ` ${styles.switcherTriggerOpen}` : ''}`}
        style={{ '--app-accent': activeApp.accent } as CSSProperties}
        onClick={() => setMenuOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-controls={menuId}
        aria-label={`Switch application, current: ${activeApp.name}`}
      >
        <span className={styles.switcherIconChip}>
          <AppIcon kind={activeApp.icon} />
        </span>
        <span className={styles.switcherLabel}>{activeApp.name}</span>
        <span className={styles.switcherChevron}>
          <ChevronDownIcon />
        </span>
      </button>

      {menuOpen && (
        <div id={menuId} className={styles.menu} role="menu" aria-label="Degenerates applications">
          <div className={styles.menuSectionLabel}>Applications</div>
          <div className={styles.menuList}>
            {apps.map((item) => (
              <a
                key={item.id}
                role="menuitem"
                href={resolveAppHref(item, { isDev, currentApp })}
                aria-current={item.active ? 'page' : undefined}
                className={`${styles.menuItem}${item.active ? ` ${styles.menuItemActive}` : ''}`}
                style={{ '--item-accent': item.accent } as CSSProperties}
                onClick={(event) => handleMenuItemClick(item, event)}
              >
                <span className={styles.menuItemIcon}>
                  <AppIcon kind={item.icon} />
                </span>
                <span className={styles.menuItemBody}>
                  <span className={styles.menuItemName}>{item.name}</span>
                  <span className={styles.menuItemDesc}>{item.description}</span>
                </span>
                {item.active && (
                  <span className={styles.menuItemCheck} aria-hidden="true">
                    <CheckIcon />
                  </span>
                )}
              </a>
            ))}
          </div>

          <div className={styles.menuDivider} role="separator" />

          <a
            role="menuitem"
            href={homeHref}
            aria-current={portal.active ? 'page' : undefined}
            className={`${styles.menuItem}${portal.active ? ` ${styles.menuItemActive}` : ''}`}
            style={{ '--item-accent': portal.accent } as CSSProperties}
            onClick={(event) => handleMenuItemClick(portal, event)}
          >
            <span className={styles.menuItemIcon}>
              <AppIcon kind={portal.icon} />
            </span>
            <span className={styles.menuItemBody}>
              <span className={styles.menuItemName}>{portal.name}</span>
              <span className={styles.menuItemDesc}>{portal.description}</span>
            </span>
            {portal.active && (
              <span className={styles.menuItemCheck} aria-hidden="true">
                <CheckIcon />
              </span>
            )}
          </a>
        </div>
      )}
    </div>
  )

  return (
    <header ref={headerRef} className={headerClasses} style={headerStyle} lang={lang}>
      <div className={styles.inner}>
        <nav className={styles.left} aria-label="Site navigation">
          {!isPortal ? (
            <>
              <a
                href={homeHref}
                className={styles.brandLink}
                title="Degenerates Home Portal"
                onClick={handleHomeClick}
              >
                <span className={styles.brandMark} aria-hidden="true">
                  D
                </span>
                <span>Degenerates</span>
              </a>
              <span className={styles.sep} aria-hidden="true">
                /
              </span>
              {renderSwitcher()}
              {subBreadcrumb && (
                <span className={`${styles.sep} ${styles.subBreadcrumbSep}`} aria-hidden="true">
                  /
                </span>
              )}
            </>
          ) : showPortalSwitcher ? (
            renderSwitcher()
          ) : null}
        </nav>

        {!isPortal && subBreadcrumb && <div className={styles.subBreadcrumb}>{subBreadcrumb}</div>}

        {centerSlot && <div className={styles.center}>{centerSlot}</div>}

        <div className={styles.right}>
          {actionsSlot && <div className={styles.actions}>{actionsSlot}</div>}
          {settingsSlot && <div className={styles.settings}>{settingsSlot}</div>}
        </div>
      </div>
    </header>
  )
}
