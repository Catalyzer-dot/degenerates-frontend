import React, { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import { Pause, Play, RotateCcw, Sparkles, Trophy } from 'lucide-react'
import {
  GameModal,
  getMiniGameMeta,
  readMiniGameHighScore,
  useHiDpiCanvas,
  writeMiniGameHighScore,
  type GameModalHint,
} from './shared'
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  clampDeltaSeconds,
  createInitialEngineState,
  flapFlappyEngine,
  getDifficultyTier,
  pauseFlappyEngine,
  restartFlappyEngine,
  stepFlappyEngine,
  togglePauseFlappyEngine,
  type FlappyDifficultyTier,
  type FlappyEngineState,
  type FlappyGameState,
} from '../../utils/flappyBird'
import {
  createVisualEffects,
  emitFlapFeathers,
  emitScoreBurst,
  getFlappyMedalInfo,
  renderFlappyScene,
  resetVisualEffects,
  stepVisualEffects,
  type FlappyMedalTier,
  type FlappyVisualEffects,
} from '../../utils/flappyBirdRenderer'
import styles from './FlappyBird.module.scss'

interface FlappyHudSnapshot {
  gameState: FlappyGameState
  score: number
  bestScore: number
  isNewRecord: boolean
  tier: FlappyDifficultyTier
}

const FLAPPY_META = getMiniGameMeta('flappy')

const FLAPPY_HINTS: readonly GameModalHint[] = [
  { keys: ['Space', '↑', 'W'], label: '起跳 / 点击屏幕' },
  { keys: ['P'], label: '暂停 / 继续' },
  { keys: ['Esc'], label: '退出' },
]

function computeMaxCanvasHeight(expanded: boolean): number {
  if (typeof window === 'undefined') {
    return CANVAS_HEIGHT
  }
  const viewportWidth = window.visualViewport?.width ?? window.innerWidth
  const viewportHeight = window.visualViewport?.height ?? window.innerHeight
  const isShortLandscape = viewportHeight <= 520
  const isCompactWidth = viewportWidth <= 640
  if (isShortLandscape) {
    return Math.max(200, Math.min(CANVAS_HEIGHT, Math.floor(viewportHeight - 136)))
  }
  if (isCompactWidth) {
    return Math.max(200, Math.min(CANVAS_HEIGHT, Math.floor(viewportHeight - 168)))
  }
  // Laptop short height (e.g. 1280x720 / 1366x768) keeps full zero-overflow budget
  if (viewportHeight <= 820) {
    return Math.max(240, Math.floor(viewportHeight - 154))
  }
  // Desktop 1080p / 2K / 4K: upscale smoothly while respecting dvh & theater mode
  const verticalBudget = expanded
    ? Math.floor(viewportHeight * 0.96 - 132)
    : Math.floor(viewportHeight * 0.92 - 138)
  const cap = expanded ? 1160 : 860
  return Math.max(CANVAS_HEIGHT, Math.min(cap, verticalBudget))
}

function toHudSnapshot(engine: FlappyEngineState): FlappyHudSnapshot {
  return {
    gameState: engine.state,
    score: engine.score,
    bestScore: engine.bestScore,
    isNewRecord: engine.isNewRecord,
    tier: getDifficultyTier(engine.score),
  }
}

const FlappyMedalBadge: React.FC<{ tier: FlappyMedalTier }> = ({ tier }) => {
  const uid = useId()

  if (tier === 'platinum') {
    return (
      <svg viewBox="0 0 64 64" className={styles.medalSvg} role="img" aria-label="白金霓虹棱镜奖牌">
        <defs>
          <linearGradient id={`${uid}-rim`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#e0f2fe" />
            <stop offset="35%" stopColor="#38bdf8" />
            <stop offset="68%" stopColor="#c084fc" />
            <stop offset="100%" stopColor="#67e8f9" />
          </linearGradient>
          <linearGradient id={`${uid}-core`} x1="15%" y1="0%" x2="85%" y2="100%">
            <stop offset="0%" stopColor="#f8fafc" />
            <stop offset="45%" stopColor="#bae6fd" />
            <stop offset="80%" stopColor="#818cf8" />
            <stop offset="100%" stopColor="#0ea5e9" />
          </linearGradient>
        </defs>
        {/* Ribbon tails */}
        <path d="M21 6 L28 6 L25 18 L18 16 Z" fill="#0ea5e9" opacity="0.9" />
        <path d="M43 6 L36 6 L39 18 L46 16 Z" fill="#a855f7" opacity="0.9" />
        {/* Octagonal neon prism shield */}
        <polygon
          points="32,10 47,16 54,31 47,48 32,56 17,48 10,31 17,16"
          fill={`url(#${uid}-core)`}
          stroke={`url(#${uid}-rim)`}
          strokeWidth="2.4"
        />
        <polygon
          points="32,16 43,21 48,32 43,44 32,50 21,44 16,32 21,21"
          fill="rgba(15, 23, 42, 0.34)"
          stroke="rgba(224, 242, 254, 0.68)"
          strokeWidth="1.2"
        />
        {/* Prism facet highlight */}
        <polygon points="32,16 43,21 32,33 21,21" fill="rgba(255, 255, 255, 0.36)" />
        {/* Central diamond star */}
        <path
          d="M32 21 L35.2 29.2 L43.5 32.5 L35.2 35.8 L32 44 L28.8 35.8 L20.5 32.5 L28.8 29.2 Z"
          fill="#ffffff"
        />
        {/* Corner glints */}
        <circle cx="52" cy="14" r="1.8" fill="#e0f2fe" />
        <circle cx="12" cy="49" r="1.5" fill="#c084fc" />
      </svg>
    )
  }

  if (tier === 'gold') {
    return (
      <svg viewBox="0 0 64 64" className={styles.medalSvg} role="img" aria-label="璀璨金奖牌">
        <defs>
          <linearGradient id={`${uid}-gold`} x1="15%" y1="0%" x2="85%" y2="100%">
            <stop offset="0%" stopColor="#fef9c3" />
            <stop offset="42%" stopColor="#fbbf24" />
            <stop offset="78%" stopColor="#d97706" />
            <stop offset="100%" stopColor="#92400e" />
          </linearGradient>
          <linearGradient id={`${uid}-gold-inner`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fde047" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
        </defs>
        <path d="M21 6 L29 6 L26 19 L18 16 Z" fill="#0284c7" />
        <path d="M43 6 L35 6 L38 19 L46 16 Z" fill="#06b6d4" />
        <circle
          cx="32"
          cy="34"
          r="21"
          fill={`url(#${uid}-gold)`}
          stroke="#fef08a"
          strokeWidth="2"
        />
        <circle
          cx="32"
          cy="34"
          r="15.5"
          fill={`url(#${uid}-gold-inner)`}
          stroke="rgba(254, 249, 195, 0.55)"
          strokeWidth="1.2"
        />
        <path
          d="M32 21.5 L35.2 29.4 L43.6 30.1 L37.2 35.6 L39.2 43.8 L32 39.4 L24.8 43.8 L26.8 35.6 L20.4 30.1 L28.8 29.4 Z"
          fill="#fef9c3"
        />
        <ellipse
          cx="25"
          cy="23"
          rx="6"
          ry="2.2"
          fill="#ffffff"
          opacity="0.45"
          transform="rotate(-28 25 23)"
        />
      </svg>
    )
  }

  if (tier === 'silver') {
    return (
      <svg viewBox="0 0 64 64" className={styles.medalSvg} role="img" aria-label="秘银奖牌">
        <defs>
          <linearGradient id={`${uid}-silver`} x1="15%" y1="0%" x2="85%" y2="100%">
            <stop offset="0%" stopColor="#f8fafc" />
            <stop offset="45%" stopColor="#cbd5e1" />
            <stop offset="80%" stopColor="#94a3b8" />
            <stop offset="100%" stopColor="#475569" />
          </linearGradient>
          <linearGradient id={`${uid}-silver-inner`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#e2e8f0" />
            <stop offset="100%" stopColor="#64748b" />
          </linearGradient>
        </defs>
        <path d="M21 6 L29 6 L26 19 L18 16 Z" fill="#0e7490" />
        <path d="M43 6 L35 6 L38 19 L46 16 Z" fill="#0891b2" />
        <circle
          cx="32"
          cy="34"
          r="21"
          fill={`url(#${uid}-silver)`}
          stroke="#e0f2fe"
          strokeWidth="2"
        />
        <circle
          cx="32"
          cy="34"
          r="15.5"
          fill={`url(#${uid}-silver-inner)`}
          stroke="rgba(224, 242, 254, 0.58)"
          strokeWidth="1.2"
        />
        <polygon points="32,21 41,34 32,47 23,34" fill="#f8fafc" />
        <polygon points="32,21 41,34 32,34" fill="#bae6fd" opacity="0.72" />
        <ellipse
          cx="25"
          cy="23"
          rx="5.5"
          ry="2"
          fill="#ffffff"
          opacity="0.48"
          transform="rotate(-28 25 23)"
        />
      </svg>
    )
  }

  if (tier === 'bronze') {
    return (
      <svg viewBox="0 0 64 64" className={styles.medalSvg} role="img" aria-label="青铜奖牌">
        <defs>
          <linearGradient id={`${uid}-bronze`} x1="15%" y1="0%" x2="85%" y2="100%">
            <stop offset="0%" stopColor="#fed7aa" />
            <stop offset="45%" stopColor="#ea580c" />
            <stop offset="80%" stopColor="#9a3412" />
            <stop offset="100%" stopColor="#581c0c" />
          </linearGradient>
          <linearGradient id={`${uid}-bronze-inner`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fb923c" />
            <stop offset="100%" stopColor="#7c2d12" />
          </linearGradient>
        </defs>
        <path d="M21 6 L29 6 L26 19 L18 16 Z" fill="#155e75" />
        <path d="M43 6 L35 6 L38 19 L46 16 Z" fill="#0e7490" />
        <circle
          cx="32"
          cy="34"
          r="21"
          fill={`url(#${uid}-bronze)`}
          stroke="#fdba74"
          strokeWidth="1.8"
        />
        <circle
          cx="32"
          cy="34"
          r="15.5"
          fill={`url(#${uid}-bronze-inner)`}
          stroke="rgba(254, 215, 170, 0.48)"
          strokeWidth="1.2"
        />
        {/* Winged crest */}
        <path d="M19 32 Q25 25 32 30 Q39 25 45 32 Q39 36 32 39 Q25 36 19 32 Z" fill="#ffedd5" />
        <circle cx="32" cy="31" r="2.6" fill="#9a3412" />
      </svg>
    )
  }

  // Challenger emblem (< 10)
  return (
    <svg viewBox="0 0 64 64" className={styles.medalSvg} role="img" aria-label="启航鼓励纹章">
      <defs>
        <linearGradient id={`${uid}-chal`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1e3a5f" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
      </defs>
      <circle
        cx="32"
        cy="32"
        r="22"
        fill={`url(#${uid}-chal)`}
        stroke="rgba(56, 189, 248, 0.55)"
        strokeWidth="1.8"
        strokeDasharray="4 3"
      />
      <circle
        cx="32"
        cy="32"
        r="16.5"
        fill="rgba(14, 116, 144, 0.22)"
        stroke="rgba(125, 211, 252, 0.3)"
        strokeWidth="1.2"
      />
      <path
        d="M22 36 L32 25 L42 36"
        fill="none"
        stroke="#67e8f9"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M26 41 L32 34 L38 41"
        fill="none"
        stroke="#bae6fd"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.82"
      />
    </svg>
  )
}

export const FlappyBird: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const stageWrapperRef = useRef<HTMLDivElement | null>(null)
  const prefersReducedMotion = useReducedMotion()
  const reducedMotionRef = useRef<boolean>(Boolean(prefersReducedMotion))

  useEffect(() => {
    reducedMotionRef.current = Boolean(prefersReducedMotion)
  }, [prefersReducedMotion])

  const [isExpanded, setIsExpanded] = useState(false)
  const [maxCanvasHeight, setMaxCanvasHeight] = useState<number>(() =>
    computeMaxCanvasHeight(false)
  )

  const [initialEngine] = useState<FlappyEngineState>(() =>
    createInitialEngineState(readMiniGameHighScore('flappy') ?? 0)
  )
  const engineRef = useRef<FlappyEngineState>(initialEngine)
  const fxRef = useRef<FlappyVisualEffects>(createVisualEffects(Boolean(prefersReducedMotion)))
  const lastFrameTimeRef = useRef<number | null>(null)

  const [hud, setHud] = useState<FlappyHudSnapshot>(() => toHudSnapshot(initialEngine))

  const syncHud = useCallback((nextEngine: FlappyEngineState) => {
    const nextTier = getDifficultyTier(nextEngine.score)
    setHud((prev) => {
      if (
        prev.gameState === nextEngine.state &&
        prev.score === nextEngine.score &&
        prev.bestScore === nextEngine.bestScore &&
        prev.isNewRecord === nextEngine.isNewRecord &&
        prev.tier.level === nextTier.level
      ) {
        return prev
      }
      return {
        gameState: nextEngine.state,
        score: nextEngine.score,
        bestScore: nextEngine.bestScore,
        isNewRecord: nextEngine.isNewRecord,
        tier: nextTier,
      }
    })
  }, [])

  const maxCanvasWidth = Math.round((maxCanvasHeight * CANVAS_WIDTH) / CANVAS_HEIGHT)

  const { canvasRef, metrics, getContext } = useHiDpiCanvas({
    logicalWidth: CANVAS_WIDTH,
    logicalHeight: CANVAS_HEIGHT,
    maxDpr: 3,
    containerRef: stageWrapperRef,
    maxDisplayWidth: maxCanvasWidth,
    maxDisplayHeight: maxCanvasHeight,
    allowUpscale: true,
  })

  const getContextRef = useRef(getContext)
  useEffect(() => {
    getContextRef.current = getContext
  }, [getContext])

  const syncHudRef = useRef(syncHud)
  useEffect(() => {
    syncHudRef.current = syncHud
  }, [syncHud])

  // Track viewport size & theater mode so the 2:3 stage scales smoothly across 720p/1080p/2K/4K/mobile
  useEffect(() => {
    const updateMaxHeight = () => {
      setMaxCanvasHeight(computeMaxCanvasHeight(isExpanded))
    }

    updateMaxHeight()
    window.addEventListener('resize', updateMaxHeight)
    const visualViewport = window.visualViewport
    visualViewport?.addEventListener('resize', updateMaxHeight)

    return () => {
      window.removeEventListener('resize', updateMaxHeight)
      visualViewport?.removeEventListener('resize', updateMaxHeight)
    }
  }, [isExpanded])

  const performFlap = useCallback(() => {
    const current = engineRef.current
    if (current.state !== 'ready' && current.state !== 'playing') {
      return
    }
    const next = flapFlappyEngine(current)
    engineRef.current = next
    emitFlapFeathers(fxRef.current, next.bird.x, next.bird.y, reducedMotionRef.current)
    if (current.state === 'ready') {
      // Reset frame clock when entering playing so first dt is clean
      lastFrameTimeRef.current = null
      syncHudRef.current(next)
    }
  }, [])

  const performTogglePause = useCallback(() => {
    const current = engineRef.current
    if (current.state !== 'playing' && current.state !== 'paused') {
      return
    }
    const next = togglePauseFlappyEngine(current)
    engineRef.current = next
    lastFrameTimeRef.current = null
    syncHudRef.current(next)
  }, [])

  const performRestart = useCallback(() => {
    const next = restartFlappyEngine(engineRef.current)
    engineRef.current = next
    resetVisualEffects(fxRef.current)
    lastFrameTimeRef.current = null
    syncHudRef.current(next)
  }, [])

  // Stable single rAF loop — never recreated on score or bestScore updates
  useEffect(() => {
    let rafId = 0

    const tick = (now: number) => {
      const current = engineRef.current

      if (current.state === 'paused' || current.state === 'over') {
        lastFrameTimeRef.current = null
        fxRef.current.reducedMotion = reducedMotionRef.current
      } else {
        const prevTime = lastFrameTimeRef.current
        const dt = prevTime === null ? 0 : clampDeltaSeconds(now - prevTime)
        lastFrameTimeRef.current = now

        if (dt > 0) {
          const prevBest = current.bestScore
          const result = stepFlappyEngine(current, dt)
          engineRef.current = result.state

          if (result.scored) {
            emitScoreBurst(
              fxRef.current,
              result.state.bird.x,
              result.state.bird.y,
              reducedMotionRef.current
            )
          }

          stepVisualEffects(fxRef.current, result.state, dt, reducedMotionRef.current)

          if (result.state.isNewRecord && result.state.score > prevBest) {
            writeMiniGameHighScore('flappy', result.state.score)
          }

          if (
            result.scored ||
            result.collided !== null ||
            result.transitionedToOver ||
            result.state.state !== current.state
          ) {
            if (result.collided !== null && result.state.isNewRecord) {
              writeMiniGameHighScore('flappy', result.state.score)
            }
            syncHudRef.current(result.state)
          }
        }
      }

      const ctx = getContextRef.current()
      if (ctx) {
        renderFlappyScene(ctx, engineRef.current, fxRef.current)
      }

      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)

    return () => {
      window.cancelAnimationFrame(rafId)
    }
  }, [])

  // Auto-pause on tab hidden or window blur while playing
  useEffect(() => {
    const pauseIfPlaying = () => {
      const current = engineRef.current
      if (current.state !== 'playing') {
        return
      }
      const next = pauseFlappyEngine(current)
      engineRef.current = next
      lastFrameTimeRef.current = null
      syncHudRef.current(next)
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        pauseIfPlaying()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('blur', pauseIfPlaying)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('blur', pauseIfPlaying)
    }
  }, [])

  // Keyboard controls: upfront preventDefault, e.repeat guard, Space/ArrowUp/KeyW flap, P pause, Space/Enter restart on over
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isSpace = e.code === 'Space' || e.key === ' '
      const isArrowUp = e.code === 'ArrowUp' || e.key === 'ArrowUp'
      const isArrowDown = e.code === 'ArrowDown' || e.key === 'ArrowDown'

      if (isSpace || isArrowUp || isArrowDown) {
        e.preventDefault()
      }

      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) {
        return
      }

      const isKeyW = e.code === 'KeyW' || e.key === 'w' || e.key === 'W'
      const isKeyP = e.code === 'KeyP' || e.key === 'p' || e.key === 'P'
      const isEnter = e.code === 'Enter' || e.key === 'Enter'
      const state = engineRef.current.state

      if (isKeyP) {
        if (state === 'playing' || state === 'paused') {
          e.preventDefault()
          performTogglePause()
        }
        return
      }

      if (state === 'over') {
        if (isSpace || isEnter) {
          e.preventDefault()
          performRestart()
        }
        return
      }

      if (isSpace || isArrowUp || isKeyW) {
        if (state === 'ready' || state === 'playing') {
          performFlap()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [performFlap, performRestart, performTogglePause])

  // Unified pointer input: instant press response, no mobile double-trigger, ignores right/middle click and buttons
  const handleStagePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) {
        return
      }
      if ((e.target as HTMLElement).closest('button')) {
        return
      }
      const state = engineRef.current.state
      if (state === 'ready' || state === 'playing') {
        e.preventDefault()
        performFlap()
      }
    },
    [performFlap]
  )

  const canTogglePause = hud.gameState === 'playing' || hud.gameState === 'paused'
  const medal = getFlappyMedalInfo(hud.score)
  const pointsToNextMedal =
    medal.nextThreshold !== null ? Math.max(1, medal.nextThreshold - hud.score) : null

  const headerActions = (
    <div className={styles.headerControls}>
      <div
        className={styles.tierBadge}
        data-tier={hud.tier.level}
        aria-label={`当前难度阶段 Lv.${hud.tier.level} ${hud.tier.label}`}
      >
        <span className={styles.tierDot} aria-hidden="true" />
        <span>Lv.{hud.tier.level}</span>
        <span className={styles.tierBadgeLabel}>{hud.tier.label}</span>
      </div>

      <div className={styles.bestBadge} aria-label={`历史最高分 ${hud.bestScore}`}>
        <Trophy size={13} className={styles.trophyIcon} aria-hidden="true" />
        <span>最高 {hud.bestScore}</span>
      </div>

      <button
        type="button"
        className={styles.iconActionBtn}
        disabled={!canTogglePause}
        onClick={(e) => {
          e.currentTarget.blur()
          performTogglePause()
        }}
        aria-label={hud.gameState === 'paused' ? '继续游戏' : '暂停游戏'}
        title={hud.gameState === 'paused' ? '继续 (P)' : '暂停 (P)'}
      >
        {hud.gameState === 'paused' ? <Play size={14} /> : <Pause size={14} />}
      </button>
    </div>
  )

  return (
    <GameModal
      title={FLAPPY_META?.name ?? 'Flappy Bird'}
      categoryLabel={FLAPPY_META?.categoryLabel ?? '街机'}
      accentColor={FLAPPY_META?.accent ?? '#06b6d4'}
      accentRgb={FLAPPY_META?.accentRgb ?? '6, 182, 212'}
      headerActions={headerActions}
      hints={FLAPPY_HINTS}
      maxWidth={Math.max(480, maxCanvasWidth + 72)}
      compactBody
      onExpandedChange={setIsExpanded}
      onClose={onClose}
    >
      <div
        ref={stageWrapperRef}
        className={styles.stageWrapper}
        data-expanded={isExpanded ? 'true' : 'false'}
      >
        <div
          className={styles.gameBoard}
          data-game-state={hud.gameState}
          style={{
            width: `${metrics.displayWidth}px`,
            height: `${metrics.displayHeight}px`,
          }}
          onPointerDown={handleStagePointerDown}
        >
          <canvas ref={canvasRef} className={styles.canvas} aria-label="Flappy Bird 游戏画布" />

          {hud.gameState === 'ready' && (
            <div className={styles.readyOverlay} aria-live="polite">
              <div className={styles.readyCard}>
                <p className={styles.readyEyebrow}>TWILIGHT FLIGHT</p>
                <h3 className={styles.readyTitle}>点击屏幕或按空格起飞</h3>
                <p className={styles.readyHint}>轻点保持高度 · 穿越暮光管道解锁四阶奖牌</p>
              </div>
            </div>
          )}

          {hud.gameState === 'paused' && (
            <div className={styles.statusOverlay} role="region" aria-label="游戏已暂停">
              <div className={styles.statusCard}>
                <p className={styles.statusEyebrow}>PAUSED</p>
                <h3 className={styles.statusTitle}>飞行已暂停</h3>
                <p className={styles.statusSubtext}>
                  当前得分 <strong>{hud.score}</strong> · Lv.{hud.tier.level} {hud.tier.label}
                </p>
                <div className={styles.actionRow}>
                  <button
                    type="button"
                    className={styles.primaryBtn}
                    onClick={(e) => {
                      e.currentTarget.blur()
                      performTogglePause()
                    }}
                  >
                    <Play size={15} aria-hidden="true" />
                    <span>继续飞行</span>
                  </button>
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    onClick={(e) => {
                      e.currentTarget.blur()
                      performRestart()
                    }}
                  >
                    <RotateCcw size={15} aria-hidden="true" />
                    <span>重新开始</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {hud.gameState === 'over' && (
            <div
              className={styles.statusOverlay}
              data-new-record={hud.isNewRecord ? 'true' : 'false'}
              role="region"
              aria-label="游戏结束"
            >
              <div className={styles.statusCard} data-medal-tier={medal.tier}>
                {hud.isNewRecord && (
                  <div className={styles.newRecordBadge}>
                    <Sparkles size={12} aria-hidden="true" />
                    <span>NEW BEST</span>
                  </div>
                )}

                <p className={styles.statusEyebrow}>GAME OVER</p>
                <h3 className={styles.statusTitle}>本局结算</h3>

                <div className={styles.medalPanel} data-medal-tier={medal.tier}>
                  <div className={styles.medalIconFrame} data-medal-tier={medal.tier}>
                    <FlappyMedalBadge tier={medal.tier} />
                  </div>
                  <div className={styles.medalMeta}>
                    <div className={styles.medalName}>{medal.label}</div>
                    <p className={styles.medalSubtitle}>{medal.subtitle}</p>
                    <p className={styles.medalProgress}>
                      {pointsToNextMedal !== null && medal.nextLabel
                        ? `再得 ${pointsToNextMedal} 分解锁${medal.nextLabel}`
                        : '已登顶暮光最高殿堂'}
                    </p>
                  </div>
                </div>

                <div className={styles.scoreGrid}>
                  <div className={styles.scoreCell}>
                    <span className={styles.scoreLabel}>本次得分</span>
                    <strong className={styles.scoreValue}>{hud.score}</strong>
                  </div>
                  <div className={styles.scoreCell}>
                    <span className={styles.scoreLabel}>历史最佳</span>
                    <strong className={styles.bestValue}>{hud.bestScore}</strong>
                  </div>
                </div>

                <p className={styles.tierSummary}>
                  到达阶段：Lv.{hud.tier.level} {hud.tier.label}
                </p>

                <button
                  type="button"
                  className={styles.primaryBtn}
                  onClick={(e) => {
                    e.currentTarget.blur()
                    performRestart()
                  }}
                >
                  <RotateCcw size={15} aria-hidden="true" />
                  <span>再来一次</span>
                </button>
                <p className={styles.restartShortcut}>按 Space 或 Enter 快速重开</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </GameModal>
  )
}
