import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  Maximize2,
  Minimize2,
  RotateCw,
  Smartphone,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { resolveTowerDefenseUrl } from '../../utils/towerDefense'
import {
  readGodotTowerDefenseHighScore,
  writeGodotTowerDefenseHighScore,
} from '../../components/MiniGames/shared'
import styles from './index.module.scss'

type LoadState = 'loading' | 'ready' | 'error'

interface ProgressState {
  loaded: number
  total: number
}

const LOAD_TIMEOUT_MS = 15_000

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function TowerDefensePage() {
  const navigate = useNavigate()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const timeoutRef = useRef<number | null>(null)

  const [loadState, setLoadState] = useState<LoadState>('loading')
  const [progress, setProgress] = useState<ProgressState | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [isMuted, setIsMuted] = useState(false)
  const [isPortraitNarrow, setIsPortraitNarrow] = useState(false)
  const [dismissPortraitHint, setDismissPortraitHint] = useState(false)
  const [bestScore, setBestScore] = useState<number | null>(() => readGodotTowerDefenseHighScore())

  const gameUrl = useMemo(
    () =>
      resolveTowerDefenseUrl({
        customUrl: import.meta.env.VITE_TOWER_DEFENSE_URL,
        isDev: import.meta.env.DEV,
        baseUrl: import.meta.env.BASE_URL,
      }),
    []
  )

  const focusGameFrame = useCallback(() => {
    const frame = iframeRef.current
    if (!frame) return
    frame.focus()
    try {
      frame.contentWindow?.focus()
    } catch {
      // Ignore cross-origin focus restrictions
    }
  }, [])

  const postMuteToFrame = useCallback((muted: boolean) => {
    const frame = iframeRef.current
    if (!frame?.contentWindow) return
    try {
      frame.contentWindow.postMessage({ type: 'godot-td:mute', muted }, window.location.origin)
    } catch {
      // Ignore cross-origin postMessage restrictions
    }
  }, [])

  const clearLoadTimer = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current)
      timeoutRef.current = null
    }
  }, [])

  const armLoadTimer = useCallback(() => {
    clearLoadTimer()
    timeoutRef.current = window.setTimeout(() => {
      setLoadState((prev) => {
        if (prev !== 'loading') return prev
        setErrorMessage('引擎加载超时（15 秒未响应或资源 404），请重试或切换轻量塔防')
        return 'error'
      })
    }, LOAD_TIMEOUT_MS)
  }, [clearLoadTimer])

  // 启动/重试时设置 15 秒无响应超时保护
  useEffect(() => {
    armLoadTimer()
    return clearLoadTimer
  }, [reloadKey, armLoadTimer, clearLoadTimer])

  // 监听 Godot iframe postMessage 桥接协议（严格校验同源）
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) {
        return
      }
      const data = event.data as Record<string, unknown> | null
      if (!data || typeof data !== 'object' || typeof data.type !== 'string') {
        return
      }

      switch (data.type) {
        case 'godot-td:progress': {
          const loaded =
            typeof data.loaded === 'number' && Number.isFinite(data.loaded) ? data.loaded : 0
          const total =
            typeof data.total === 'number' && Number.isFinite(data.total) ? data.total : 0
          setProgress({ loaded, total })
          // 仍有下载进展时刷新超时计时，避免弱网有效下载被误判
          if (loaded > 0) {
            armLoadTimer()
          }
          break
        }
        case 'godot-td:ready': {
          clearLoadTimer()
          setLoadState('ready')
          setErrorMessage(null)
          window.requestAnimationFrame(() => {
            postMuteToFrame(isMuted)
            focusGameFrame()
          })
          break
        }
        case 'godot-td:error': {
          clearLoadTimer()
          const msg =
            typeof data.message === 'string' && data.message.trim().length > 0
              ? data.message.trim()
              : 'Godot WebGL 引擎初始化失败'
          setErrorMessage(msg)
          setLoadState('error')
          break
        }
        case 'godot-td:score': {
          const score = typeof data.score === 'number' ? data.score : Number(data.score)
          if (Number.isFinite(score) && score > 0) {
            const updated = writeGodotTowerDefenseHighScore(score)
            if (updated !== null) {
              setBestScore(updated)
            }
          }
          break
        }
        default:
          break
      }
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [armLoadTimer, clearLoadTimer, focusGameFrame, isMuted, postMuteToFrame])

  // 全屏状态同步
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement))
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
  }, [])

  // 移动端竖屏窄屏检测
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(max-width: 768px) and (orientation: portrait)')
    const sync = () => setIsPortraitNarrow(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  const handleBack = () => {
    navigate('/?tab=playground', { state: { mainTab: 'playground' } })
  }

  const handleFallbackLiteTowerDefense = () => {
    navigate('/?tab=playground&openGame=tower', { state: { mainTab: 'playground' } })
  }

  const handleRetry = () => {
    setProgress(null)
    setErrorMessage(null)
    setLoadState('loading')
    setReloadKey((prev) => prev + 1)
  }

  const handleToggleMute = () => {
    setIsMuted((prev) => {
      const next = !prev
      postMuteToFrame(next)
      return next
    })
    window.requestAnimationFrame(focusGameFrame)
  }

  const handleToggleFullscreen = async () => {
    const el = containerRef.current
    if (!el) return
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen()
      } else {
        await document.exitFullscreen()
      }
      window.requestAnimationFrame(focusGameFrame)
    } catch {
      // Fullscreen API unavailable or blocked
    }
  }

  const progressPercent = useMemo(() => {
    if (!progress || progress.total <= 0) return null
    return Math.min(100, Math.max(0, Math.round((progress.loaded / progress.total) * 100)))
  }, [progress])

  return (
    <div
      ref={containerRef}
      className={styles.container}
      data-load-state={loadState}
      data-fullscreen={isFullscreen ? 'true' : 'false'}
      onClick={focusGameFrame}
    >
      <header className={styles.topBar} onClick={(e) => e.stopPropagation()}>
        <div className={styles.topBarLeft}>
          <button type="button" className={styles.backButton} onClick={handleBack}>
            <ArrowLeft size={15} />
            <span>返回游乐场</span>
          </button>

          <div className={styles.brandGroup}>
            <span className={styles.brandTitle}>塔防</span>
            <span className={styles.engineBadge}>
              <span className={styles.engineDot} aria-hidden="true" />
              Godot 4 · WebGL2
            </span>
          </div>
        </div>

        <div className={styles.hotkeyBar} aria-label="快捷键提示">
          <span className={styles.hotkeyCapsule}>
            <kbd className={styles.kbd}>A</kbd>
            <kbd className={styles.kbd}>S</kbd>
            <kbd className={styles.kbd}>D</kbd>
            <span>建塔</span>
          </span>
          <span className={styles.hotkeyCapsule}>
            <kbd className={styles.kbd}>Space</kbd>
            <span>开波</span>
          </span>
          <span className={styles.hotkeyCapsule}>
            <kbd className={styles.kbd}>F</kbd>
            <span>倍速</span>
          </span>
          <span className={styles.hotkeyCapsule}>
            <kbd className={styles.kbd}>Esc</kbd>
            <span>取消</span>
          </span>
        </div>

        <div className={styles.topBarRight}>
          {bestScore !== null && (
            <span className={styles.scorePill} title={`个人最高分：${bestScore}`}>
              <Trophy size={13} />
              <span>最高 {bestScore.toLocaleString()}</span>
            </span>
          )}

          <button
            type="button"
            className={styles.iconButton}
            onClick={handleToggleMute}
            aria-label={isMuted ? '取消静音' : '静音'}
            aria-pressed={isMuted}
            title={isMuted ? '取消静音' : '静音'}
          >
            {isMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
            <span className={styles.btnText}>{isMuted ? '已静音' : '音效'}</span>
          </button>

          <button
            type="button"
            className={styles.iconButton}
            onClick={() => void handleToggleFullscreen()}
            aria-label={isFullscreen ? '退出全屏' : '全屏游玩'}
            aria-pressed={isFullscreen}
            title={isFullscreen ? '退出全屏' : '全屏游玩'}
          >
            {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            <span className={styles.btnText}>{isFullscreen ? '退出全屏' : '全屏'}</span>
          </button>
        </div>
      </header>

      <div className={styles.stageWrap}>
        {isPortraitNarrow && !dismissPortraitHint && (
          <div className={styles.portraitHint} role="status" onClick={(e) => e.stopPropagation()}>
            <Smartphone size={15} />
            <span>横屏游玩视野更佳，建议旋转设备并点击右上角全屏</span>
            <button
              type="button"
              className={styles.portraitHintClose}
              onClick={() => setDismissPortraitHint(true)}
              aria-label="关闭横屏提示"
            >
              知道了
            </button>
          </div>
        )}

        <iframe
          key={reloadKey}
          ref={iframeRef}
          className={styles.gameFrame}
          src={gameUrl}
          title="Tower Defense (Godot 4.3)"
          allow="fullscreen"
          allowFullScreen
          onLoad={focusGameFrame}
          onError={() => {
            clearLoadTimer()
            setErrorMessage('无法加载游戏页面，请检查网络连接或稍后重试')
            setLoadState('error')
          }}
        />

        {loadState === 'loading' && (
          <div
            className={styles.overlay}
            role="status"
            aria-live="polite"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.overlayCard}>
              <div className={styles.overlayBadge}>
                <span className={styles.engineDot} aria-hidden="true" />
                <span>GODOT 4.3 · WEBGL2</span>
              </div>
              <h2 className={styles.overlayTitle}>正在启动塔防战术引擎…</h2>
              <div className={styles.progressHeader}>
                <span className={styles.progressLabel}>
                  {progressPercent !== null ? '加载 WebAssembly 资源包' : '初始化运行时环境'}
                </span>
                <span className={styles.progressPercent}>
                  {progressPercent !== null ? `${progressPercent}%` : '…'}
                </span>
              </div>
              <div className={styles.progressTrack} aria-hidden="true">
                <div
                  className={
                    progressPercent === null
                      ? `${styles.progressFill} ${styles.progressIndeterminate}`
                      : styles.progressFill
                  }
                  style={progressPercent !== null ? { width: `${progressPercent}%` } : undefined}
                />
              </div>
              <p className={styles.overlayHint}>
                {progressPercent !== null && progress
                  ? `已同步 ${formatBytes(progress.loaded)} / ${formatBytes(progress.total)}`
                  : '首次加载 WebAssembly 引擎可能需要数秒，请稍候…'}
              </p>
            </div>
          </div>
        )}

        {loadState === 'error' && (
          <div className={styles.overlay} role="alert" onClick={(e) => e.stopPropagation()}>
            <div className={styles.overlayCard}>
              <div className={styles.errorIconWrap}>
                <AlertTriangle size={26} />
              </div>
              <h2 className={styles.overlayTitle}>游戏加载遇到问题</h2>
              <p className={styles.overlayErrorText}>
                {errorMessage ?? '无法启动 Godot WebGL 引擎，请重试。'}
              </p>
              <div className={styles.errorActions}>
                <button type="button" className={styles.primaryActionBtn} onClick={handleRetry}>
                  <RotateCw size={15} />
                  <span>重试加载</span>
                </button>
                <button
                  type="button"
                  className={styles.secondaryActionBtn}
                  onClick={handleFallbackLiteTowerDefense}
                >
                  <span>返回游乐场体验轻量塔防</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export { TowerDefensePage }
