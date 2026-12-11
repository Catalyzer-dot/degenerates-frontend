import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent, PointerEvent } from 'react'
import classNames from 'classnames'
import { useAuth } from '@degenerates/auth'
import {
  AppHeader,
  LoginButton,
  SettingsButton,
  shouldInterceptAppNavigation,
  type SiteAppItem,
} from '@degenerates/ui'
import {
  addWatchlist,
  fetchGz,
  fetchQuotes,
  loadDaily,
  loadHoldings,
  loadMeta,
  loadWatchlist,
} from '@services/api'
import type { DailyData, FundMeta, GzData, HoldingsData, QuoteRow } from '@/types'
import {
  getBeijingDateString,
  isAfterClose,
  isBeijingWeekday,
  isTodayDate,
  isTradeMinute,
  num,
  pct,
  pctClass,
  toNumber,
} from '@/utils/format'
import shared from '@/styles/shared.module.scss'
import styles from './index.module.scss'

interface Props {
  code: string
}

function sortDailyRowsDesc(rows: DailyData['rows'] | undefined): DailyData['rows'] {
  return [...(rows || [])].sort((a, b) => b.date.localeCompare(a.date))
}

function deriveDailyChange(latestValue: string, previousValue: string, fallback: string): string {
  if (fallback) {
    return fallback
  }

  const latest = toNumber(latestValue)
  const previous = toNumber(previousValue)
  if (latest == null || previous == null || previous === 0) {
    return ''
  }

  return (((latest - previous) / previous) * 100).toFixed(2)
}

function mergeDailyRows(current: DailyData | null, incoming: DailyData | null): DailyData | null {
  if (!incoming?.rows.length) {
    return current
  }

  const rowsByDate = new Map<string, DailyData['rows'][number]>()
  ;(current?.rows || []).forEach((row) => rowsByDate.set(row.date, row))
  incoming.rows.forEach((row) => rowsByDate.set(row.date, row))

  return {
    rows: sortDailyRowsDesc(Array.from(rowsByDate.values())),
  }
}

interface DailyChartPoint {
  date: string
  value: number
  change: string
}

function formatShortDate(date: string): string {
  const parts = date.split('-')
  return parts.length === 3 ? `${parts[1]}-${parts[2]}` : date
}

function buildDailyChartPoints(rows: DailyData['rows']): DailyChartPoint[] {
  return rows
    .map((row, index) => {
      const previous = rows[index - 1]
      const change = deriveDailyChange(row.dwjz, previous?.dwjz || '', row.jzzzl)
      return {
        date: row.date,
        value: Number(row.dwjz),
        change,
      }
    })
    .filter((point) => Number.isFinite(point.value))
}

function pickDateTicks(points: DailyChartPoint[]): DailyChartPoint[] {
  if (points.length <= 6) return points

  const indexes = new Set<number>()
  const maxIndex = points.length - 1
  for (let i = 0; i < 5; i += 1) {
    indexes.add(Math.round((maxIndex * i) / 4))
  }

  return Array.from(indexes)
    .sort((a, b) => a - b)
    .map((index) => points[index])
}

type NavRangeDays = 7 | 30 | 60

const NAV_RANGES: Array<{ days: NavRangeDays; label: string }> = [
  { days: 7, label: '近 7 日' },
  { days: 30, label: '近 30 日' },
  { days: 60, label: '近 60 日' },
]

function DailyNavChart({
  points,
  periodReturn,
  rangeLabel,
}: {
  points: DailyChartPoint[]
  periodReturn: number | null
  rangeLabel: string
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const tooltipRef = useRef<HTMLDivElement>(null)
  const gradientId = useId()
  const [chartWidth, setChartWidth] = useState(800)
  const [tooltipWidth, setTooltipWidth] = useState(236)
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)
  const [tooltipLeftPx, setTooltipLeftPx] = useState<number | null>(null)

  useLayoutEffect(() => {
    const el = containerRef.current
    if (!el) return
    const update = () => {
      const nextWidth = Math.max(300, Math.round(el.clientWidth))
      setChartWidth(nextWidth)
      if (tooltipRef.current) {
        setTooltipWidth(tooltipRef.current.offsetWidth)
      }
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  if (points.length < 2) {
    return <div className={styles.empty}>暂无历史净值数据</div>
  }

  const width = chartWidth
  const height = width < 520 ? 200 : 228
  const padLeft = 14
  const padRight = 62
  const padTop = 22
  const padBottom = 32
  const plotWidth = Math.max(120, width - padLeft - padRight)
  const plotHeight = height - padTop - padBottom

  const values = points.map((point) => point.value)
  let min = Math.min(...values)
  let max = Math.max(...values)
  if (min === max) {
    min -= 0.01
    max += 0.01
  }
  const padding = (max - min) * 0.08
  min -= padding
  max += padding

  const strokeColor =
    periodReturn == null || periodReturn === 0
      ? '#6ec6ff'
      : periodReturn > 0
        ? '#ff6b63'
        : '#2fd17c'

  const xForIndex = (index: number) => padLeft + (plotWidth * index) / (points.length - 1)
  const yForValue = (value: number) => padTop + ((max - value) / (max - min)) * plotHeight
  const line = points
    .map(
      (point, index) => `${index === 0 ? 'M' : 'L'}${xForIndex(index)},${yForValue(point.value)}`
    )
    .join(' ')
  const area = `${line} L${xForIndex(points.length - 1)},${height - padBottom} L${padLeft},${height - padBottom} Z`
  const ticks = pickDateTicks(points)
  const yTicks = [
    { value: max, y: padTop },
    { value: (max + min) / 2, y: padTop + plotHeight / 2 },
    { value: min, y: padTop + plotHeight },
  ]
  const activeIndex = Math.min(hoverIndex ?? points.length - 1, points.length - 1)
  const active = points[activeIndex]
  const activeX = xForIndex(activeIndex)
  const activeY = yForValue(active.value)
  const tooltipHalf = Math.ceil((tooltipWidth || (width < 520 ? 124 : 236)) / 2)
  const minTooltipLeft = padLeft + tooltipHalf
  const maxTooltipLeft = Math.max(minTooltipLeft, width - padRight - tooltipHalf - 8)
  const defaultTooltipLeft = Math.min(Math.max(activeX, minTooltipLeft), maxTooltipLeft)
  const tooltipLeft = `${tooltipLeftPx ?? defaultTooltipLeft}px`

  function handlePointerMove(event: PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    if (!rect.width) return
    const svgX = ((event.clientX - rect.left) / rect.width) * width
    const nextIndex = Math.round(((svgX - padLeft) / plotWidth) * (points.length - 1))
    const clampedIndex = Math.max(0, Math.min(points.length - 1, nextIndex))
    setHoverIndex(clampedIndex)

    const measuredHalf = Math.ceil((tooltipRef.current?.offsetWidth ?? tooltipWidth) / 2)
    const nextActiveX = (xForIndex(clampedIndex) / width) * rect.width
    const minLeft = padLeft + measuredHalf
    const maxLeft = Math.max(minLeft, rect.width - padRight - measuredHalf - 8)
    setTooltipLeftPx(Math.min(Math.max(nextActiveX, minLeft), maxLeft))
  }

  return (
    <div ref={containerRef} className={styles.navChart}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ height: `${height}px` }}
        role="img"
        aria-label={`${rangeLabel}净值走势图`}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => {
          setHoverIndex(null)
          setTooltipLeftPx(null)
        }}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity={0.22} />
            <stop offset="100%" stopColor={strokeColor} stopOpacity={0} />
          </linearGradient>
        </defs>
        {yTicks.map((tick, idx) => (
          <g key={idx}>
            <line
              x1={padLeft}
              x2={width - padRight}
              y1={tick.y}
              y2={tick.y}
              className={styles.navChartGridLine}
            />
            <text
              x={width - 8}
              y={tick.y}
              textAnchor="end"
              dominantBaseline="middle"
              className={styles.navChartYAxisLabel}
            >
              {tick.value.toFixed(4)}
            </text>
          </g>
        ))}
        <path d={area} fill={`url(#${gradientId})`} />
        <line
          x1={padLeft}
          x2={width - padRight}
          y1={height - padBottom}
          y2={height - padBottom}
          className={styles.navChartAxis}
        />
        {ticks.map((tick) => {
          const index = points.findIndex((point) => point.date === tick.date)
          const x = xForIndex(index)
          const anchor = index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'
          return (
            <g key={tick.date}>
              <line
                x1={x}
                x2={x}
                y1={height - padBottom}
                y2={height - padBottom + 4}
                className={styles.navChartTick}
              />
              <text x={x} y={height - 10} textAnchor={anchor} className={styles.navChartLabel}>
                {formatShortDate(tick.date)}
              </text>
            </g>
          )
        })}
        <path d={line} className={styles.navChartLine} stroke={strokeColor} />
        <line
          x1={activeX}
          x2={activeX}
          y1={padTop}
          y2={height - padBottom}
          className={styles.navChartHoverLine}
        />
        <circle
          cx={activeX}
          cy={activeY}
          r="4"
          className={styles.navChartPoint}
          stroke={strokeColor}
        />
      </svg>
      <div ref={tooltipRef} className={styles.navChartTooltip} style={{ left: tooltipLeft }}>
        <span>{active.date}</span>
        <strong>净值 {active.value.toFixed(4)}</strong>
        <em className={pctClass(active.change)}>{pct(active.change)}</em>
      </div>
    </div>
  )
}

export default function Detail({ code }: Props) {
  const { isAuthenticated, user } = useAuth()
  const userId = user?.id ?? null
  const [meta, setMeta] = useState<FundMeta | null>(null)
  const [gz, setGz] = useState<GzData | null>(null)
  const [holdings, setHoldings] = useState<HoldingsData | null>(null)
  const [holdingQuotes, setHoldingQuotes] = useState<QuoteRow[]>([])
  const [daily, setDaily] = useState<DailyData | null>(null)
  const [fundName, setFundName] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [quoteRefreshing, setQuoteRefreshing] = useState(false)
  const [isTracked, setIsTracked] = useState(false)
  const [isAdding, setIsAdding] = useState(false)
  const [rangeDays, setRangeDays] = useState<NavRangeDays>(30)

  const holdingsRef = useRef<HoldingsData | null>(null)
  const loadRequestRef = useRef(0)

  useEffect(() => {
    holdingsRef.current = holdings
  }, [holdings])

  useEffect(() => {
    void initialLoad()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code])

  useEffect(() => {
    setIsTracked(false)
    if (!isAuthenticated) {
      return
    }

    let cancelled = false
    void loadWatchlist()
      .then((watchlist) => {
        if (cancelled) return
        const watch = (watchlist || []).find((item) => item.code === code)
        setIsTracked(!!watch)
        if (watch?.name) {
          setFundName(watch.name)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setIsTracked(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [code, isAuthenticated, userId])

  useEffect(() => {
    const id = window.setInterval(() => {
      void refreshHoldingQuotes()
      void refreshLatestDaily()
      void refreshGz()
    }, 30000)

    return () => window.clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code])

  async function initialLoad() {
    const requestId = loadRequestRef.current + 1
    loadRequestRef.current = requestId

    setLoading(true)
    setLoadError('')
    setFundName(code)
    setMeta(null)
    setGz(null)
    setHoldings(null)
    setHoldingQuotes([])
    setDaily(null)

    try {
      const [metaData, holdingsData, dailyData, gzData] = await Promise.all([
        loadMeta(code),
        loadHoldings(code),
        loadDaily(code, 60),
        fetchGz(code),
      ])
      if (loadRequestRef.current !== requestId) return

      setMeta(metaData)
      setGz(gzData)
      setHoldings(holdingsData)
      setDaily(dailyData)

      setFundName((prev) => (prev && prev !== code ? prev : metaData?.name || code))

      const holdingSecids = holdingsData?.rows.map((row) => row.secid).filter(Boolean) || []
      const nextHoldingQuotes = holdingSecids.length ? await fetchQuotes(holdingSecids) : []
      if (loadRequestRef.current !== requestId) return
      setHoldingQuotes(nextHoldingQuotes)

      if (!metaData && !holdingsData && !dailyData) {
        setLoadError('Fund data is temporarily unavailable. Please try again later.')
      }
    } catch (error) {
      if (loadRequestRef.current !== requestId) return
      setLoadError(error instanceof Error ? error.message : String(error))
    } finally {
      if (loadRequestRef.current === requestId) {
        setLoading(false)
      }
    }
  }

  async function refreshLatestDaily() {
    const latestDaily = await loadDaily(code, 2)
    if (!latestDaily?.rows.length) return
    setDaily((prev) => mergeDailyRows(prev, latestDaily))
  }

  async function refreshGz() {
    const gzData = await fetchGz(code)
    if (gzData) setGz(gzData)
  }

  async function refreshHoldingQuotes() {
    const currentHoldings = holdingsRef.current
    if (!currentHoldings?.rows.length) return

    const secids = currentHoldings.rows.map((row) => row.secid).filter(Boolean)
    if (!secids.length) return

    setHoldingQuotes(await fetchQuotes(secids))
  }

  async function handleTrack() {
    if (isAdding || isTracked) return
    setIsAdding(true)
    try {
      await addWatchlist(code, fundName)
      setIsTracked(true)
    } finally {
      setIsAdding(false)
    }
  }

  async function manualRefreshQuotes() {
    setQuoteRefreshing(true)
    try {
      await Promise.all([refreshHoldingQuotes(), refreshLatestDaily(), refreshGz()])
    } finally {
      setQuoteRefreshing(false)
    }
  }

  const latestDailyRows = useMemo(() => sortDailyRowsDesc(daily?.rows), [daily])
  const dailyValues = useMemo(
    () => [...latestDailyRows].slice(0, rangeDays).reverse(),
    [latestDailyRows, rangeDays]
  )
  const dailyChartPoints = useMemo(() => buildDailyChartPoints(dailyValues), [dailyValues])
  const currentRangeLabel = NAV_RANGES.find((r) => r.days === rangeDays)?.label ?? '近 30 日'
  const dailyReturn = useMemo(() => {
    if (dailyChartPoints.length < 2) return null
    const first = dailyChartPoints[0].value
    const last = dailyChartPoints[dailyChartPoints.length - 1].value
    if (!first) return null
    return ((last - first) / first) * 100
  }, [dailyChartPoints])

  const holdingsBySecid = useMemo(() => {
    const map = new Map<string, QuoteRow>()
    holdingQuotes.forEach((quote) => map.set(quote.secid, quote))
    return map
  }, [holdingQuotes])

  const primaryValuation = useMemo(() => {
    const isWeekday = isBeijingWeekday()
    const todayStr = getBeijingDateString()
    const latestNav = latestDailyRows[0] ?? null
    const todayNav = latestNav?.date === todayStr ? latestNav : null
    const hasTodayEstimate = !!gz?.gsz && isTodayDate(gz.gztime)

    // 交易日：优先展示今日净值，其次展示今日估值；否则回退到最新净值
    if (isWeekday && todayNav?.dwjz) {
      return {
        label: '净值',
        value: todayNav.dwjz,
        change: todayNav.jzzzl,
        date: todayNav.date,
      }
    }
    if (isWeekday && hasTodayEstimate && gz) {
      return {
        label: '当前估值',
        value: gz.gsz,
        change: gz.gszzl,
        date: gz.gztime,
      }
    }
    return {
      label: '净值',
      value: latestNav?.dwjz || '',
      change: latestNav?.jzzzl || '',
      date: latestNav?.date || '',
    }
  }, [gz, latestDailyRows])

  const isLiveTrade = isTradeMinute()
  const quoteTagText = isLiveTrade ? '实时' : isAfterClose() ? '收盘' : '最新'

  const handleNavigateApp = (item: SiteAppItem, event: MouseEvent<HTMLAnchorElement>) => {
    if (item.id === 'fund') {
      event.preventDefault()
      window.location.hash = ''
    }
  }

  return (
    <div className={shared.page}>
      <AppHeader
        variant="app"
        currentApp="fund"
        maxWidth={1360}
        onNavigateApp={handleNavigateApp}
        subBreadcrumb={
          <div className={shared.detailBreadcrumb} lang="zh-CN">
            <a
              className={shared.back}
              href="#/"
              onClick={(e) => {
                if (!shouldInterceptAppNavigation(e)) return
                e.preventDefault()
                if (window.history.length > 1) {
                  window.history.back()
                } else {
                  window.location.hash = ''
                }
              }}
            >
              ← 返回列表
            </a>
            <h1 className={shared.detailTitle} title={fundName}>
              {fundName}
            </h1>
          </div>
        }
        actionsSlot={
          <div className={shared.meta}>
            <span className="muted">{code}</span>
            <a
              href={`https://fund.eastmoney.com/${code}.html`}
              target="_blank"
              rel="noopener noreferrer"
            >
              天天基金
            </a>
            {isAuthenticated && (
              <button
                type="button"
                className={shared.ghostBtn}
                onClick={handleTrack}
                disabled={isTracked || isAdding}
              >
                {isTracked ? '已追踪' : isAdding ? '追踪中...' : '+ 追踪'}
              </button>
            )}
          </div>
        }
        settingsSlot={
          <SettingsButton>
            <LoginButton mode="full" />
          </SettingsButton>
        }
      />

      <main className={shared.main}>
        {loading && <div className={shared.statusBox}>加载基金数据中...</div>}
        {loadError && <div className={shared.errorBox}>{loadError}</div>}

        <section className={shared.card}>
          <div className={shared.cardHead}>
            <div className={styles.chartHeadLeft}>
              <h2>{currentRangeLabel}净值走势</h2>
              {dailyChartPoints.length > 0 && dailyReturn != null && (
                <span className={classNames('muted small', styles.chartSummary)}>
                  {dailyChartPoints.length} 个交易日 · 累计{' '}
                  <strong className={pctClass(dailyReturn)}>
                    {dailyReturn > 0 ? '+' : ''}
                    {dailyReturn.toFixed(2)}%
                  </strong>
                </span>
              )}
            </div>
            <div className={styles.rangeTabs} role="tablist" aria-label="净值走势区间">
              {NAV_RANGES.map((item) => (
                <button
                  key={item.days}
                  type="button"
                  role="tab"
                  aria-selected={rangeDays === item.days}
                  className={classNames(
                    styles.rangeTab,
                    rangeDays === item.days && styles.rangeTabActive
                  )}
                  onClick={() => setRangeDays(item.days)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          {dailyChartPoints.length >= 2 ? (
            <DailyNavChart
              key={`${code}-${rangeDays}`}
              points={dailyChartPoints}
              periodReturn={dailyReturn}
              rangeLabel={currentRangeLabel}
            />
          ) : (
            <div className={styles.empty}>暂无历史净值数据</div>
          )}
        </section>

        <section className={shared.card}>
          <div className={styles.metaGrid}>
            <div>
              <label>{primaryValuation.label}</label>
              <span>
                {primaryValuation.value ? (
                  <>
                    {primaryValuation.value}
                    {primaryValuation.change && (
                      <span className={pctClass(primaryValuation.change)}>
                        {' '}
                        {pct(primaryValuation.change)}
                      </span>
                    )}
                  </>
                ) : (
                  '—'
                )}
              </span>
              {primaryValuation.date && <span className="metaDate">{primaryValuation.date}</span>}
            </div>
            <div>
              <label>规模</label>
              <span>
                {meta?.scale ? `${meta.scale} 亿` : '-'}
                {meta?.scale_date && <span className="muted small"> ({meta.scale_date})</span>}
              </span>
            </div>
            <div>
              <label>经理</label>
              <span>{meta?.manager || '-'}</span>
            </div>
            <div>
              <label>近 1 年</label>
              <span className={pctClass(meta?.r_1y)}>{meta?.r_1y ? `${meta.r_1y}%` : '-'}</span>
            </div>
          </div>
        </section>

        <section className={shared.card}>
          <div className={shared.cardHead}>
            <h2>
              十大持仓
              {holdings?.report_date && (
                <span className="muted small"> 截止 {holdings.report_date}</span>
              )}
            </h2>
            <button
              type="button"
              className={shared.ghostBtn}
              onClick={manualRefreshQuotes}
              disabled={quoteRefreshing}
            >
              {quoteRefreshing ? '刷新中...' : '刷新'}
            </button>
          </div>
          {!holdings?.rows.length ? (
            <div className={styles.empty}>暂无持仓数据</div>
          ) : (
            <div className={shared.tableScroll}>
              <table className={shared.dataTable}>
                <thead>
                  <tr>
                    <th>代码</th>
                    <th>名称</th>
                    <th className="num">占比</th>
                    <th className="num">现价</th>
                    <th className="num">昨收涨跌</th>
                    <th className="num">涨跌</th>
                  </tr>
                </thead>
                <tbody>
                  {holdings.rows.map((row) => {
                    const quote = holdingsBySecid.get(row.secid)
                    return (
                      <tr key={row.code} className={styles.noHover}>
                        <td>{row.code}</td>
                        <td>{row.name}</td>
                        <td className="num">{row.ratio.toFixed(2)}%</td>
                        <td className="num">{num(quote?.price)}</td>
                        <td className={classNames('num', pctClass(quote?.prev_chg))}>
                          {pct(quote?.prev_chg)}
                        </td>
                        <td className="num">
                          {quote?.chg != null ? (
                            <span className={styles.chgGroup}>
                              <span className={pctClass(quote.chg)}>{pct(quote.chg)}</span>
                              <span
                                className={classNames(
                                  styles.chgTag,
                                  isLiveTrade ? styles.liveTag : styles.closeTag
                                )}
                              >
                                {quoteTagText}
                              </span>
                            </span>
                          ) : (
                            <span className="muted">-</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      <footer className={shared.footer}>数据：公开行情，仅供参考，不构成投资建议。</footer>
    </div>
  )
}
