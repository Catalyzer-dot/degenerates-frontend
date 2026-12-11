import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ExternalLink, Lock, Settings as SettingsIcon } from 'lucide-react'
import { useAuth } from '@degenerates/auth'
import Settings from '@components/Settings'
import Watchlist from '@components/Watchlist'
import Search from '@components/Search'
import FundRankings from '@components/FundRankings'
import { isUnauthorizedError, loadFundPortfolio, loadWatchlist } from '@services/api'
import type { FundPortfolio, WatchFund } from '@/types'
import shared from '@/styles/shared.module.scss'

const REPO_URL = 'https://github.com/Catalyzer-dot/degenerates-frontend/tree/main/apps/fund'
const ADVANCED_POSITION_KEY = 'fund_tracker_show_advanced_position'

export default function Home() {
  const { isAuthenticated, user, isInitializing } = useAuth()
  const userId = user?.id ?? null
  const [watchlist, setWatchlist] = useState<WatchFund[]>([])
  const [portfolio, setPortfolio] = useState<FundPortfolio | null>(null)
  const [authRequired, setAuthRequired] = useState(false)
  const [showAdvancedPosition, setShowAdvancedPosition] = useState(() => {
    return window.localStorage.getItem(ADVANCED_POSITION_KEY) === '1'
  })
  const headerRef = useRef<HTMLElement>(null)
  const loadRequestRef = useRef(0)
  const loadedUserIdRef = useRef<string | null>(null)
  const [headerHidden, setHeaderHidden] = useState(false)
  const lastScrollY = useRef(0)

  useLayoutEffect(() => {
    const el = headerRef.current
    if (!el) return
    const update = () => {
      const h = el.offsetHeight
      document.documentElement.style.setProperty('--header-h', `${h}px`)
      document.documentElement.style.setProperty(
        '--header-h-visible',
        headerHidden ? '0px' : `${h}px`
      )
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [headerHidden])

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY
      if (y > lastScrollY.current && y > 80) {
        setHeaderHidden(true)
      } else if (y < lastScrollY.current) {
        setHeaderHidden(false)
      }
      lastScrollY.current = y
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const reload = useCallback(async () => {
    const requestId = loadRequestRef.current + 1
    loadRequestRef.current = requestId

    if (!isAuthenticated) {
      loadedUserIdRef.current = null
      setWatchlist([])
      setPortfolio(null)
      setAuthRequired(!isInitializing)
      return
    }

    // 切换登录账号时先清空上一账号内存数据，避免慢网重拉期间短暂残留
    if (loadedUserIdRef.current !== null && loadedUserIdRef.current !== userId) {
      setWatchlist([])
      setPortfolio(null)
    }

    try {
      const [nextWatchlist, nextPortfolio] = await Promise.all([
        loadWatchlist(),
        loadFundPortfolio(),
      ])
      if (loadRequestRef.current !== requestId) return
      loadedUserIdRef.current = userId
      setWatchlist(nextWatchlist)
      setPortfolio(nextPortfolio)
      setAuthRequired(false)
    } catch (error) {
      if (loadRequestRef.current !== requestId) return
      loadedUserIdRef.current = null
      setWatchlist([])
      setPortfolio(null)
      setAuthRequired(isUnauthorizedError(error))
    }
  }, [isAuthenticated, isInitializing, userId])

  useEffect(() => {
    // 登录态或当前账号变化时自动拉取或清空清单；setState 在异步 reload 内部，可接受
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload()
  }, [reload])

  useEffect(() => {
    window.localStorage.setItem(ADVANCED_POSITION_KEY, showAdvancedPosition ? '1' : '0')
  }, [showAdvancedPosition])

  return (
    <div className={shared.page}>
      <header
        ref={headerRef}
        className={`${shared.header} ${headerHidden ? shared.headerHidden : ''}`}
      >
        <div className={shared.headerInner}>
          <div className={shared.brandGroup}>
            <a href="/" className={shared.homeLink} title="返回主站">
              ← Degenerates
            </a>
            <span className={shared.brandSep} aria-hidden="true">
              /
            </span>
            <h1>Fund Tracker</h1>
          </div>
          <Search watchlist={watchlist} onWatchlistChange={reload} inline />
          <div className={shared.meta}>
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
              repo <ExternalLink size={11} />
            </a>
            <Settings
              showAdvancedPosition={showAdvancedPosition}
              onToggleAdvancedPosition={() => setShowAdvancedPosition((value) => !value)}
            />
          </div>
        </div>
      </header>

      <main className={shared.main}>
        {authRequired ? (
          <section className={shared.authGuideCard} aria-label="未登录提示">
            <div className={shared.authGuideIcon} aria-hidden="true">
              <Lock size={22} />
            </div>
            <h2 className={shared.authGuideTitle}>登录后管理你的基金自选与持仓</h2>
            <p className={shared.authGuideDesc}>
              支持跟踪关注基金的实时盘中估值、历史净值走势、持仓份额维护与每日盈亏汇总。
            </p>
            <div className={shared.authGuideHint}>
              <SettingsIcon size={13} aria-hidden="true" />
              <span>点击右上角设置图标即可登录或注册</span>
            </div>
          </section>
        ) : (
          <>
            <FundRankings watchlist={watchlist} onWatchlistChange={reload} />
            {watchlist.length === 0 ? (
              <section className={shared.emptyWatchCard}>
                <strong>尚未添加自选基金</strong>
                <p>使用顶部搜索框或从上方排行榜点击 + 号，即可将基金加入跟踪清单。</p>
              </section>
            ) : (
              <Watchlist
                funds={watchlist}
                portfolio={portfolio}
                onChange={reload}
                showAdvancedPosition={showAdvancedPosition}
              />
            )}
          </>
        )}
      </main>

      <footer className={shared.footer}>
        数据：天天基金 / 新浪财经（公开行情）。仅供参考，不构成投资建议。
      </footer>
    </div>
  )
}
