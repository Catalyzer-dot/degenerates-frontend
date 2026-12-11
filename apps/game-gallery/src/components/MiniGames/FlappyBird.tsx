import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, Trophy } from 'lucide-react'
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
import { renderFlappyScene } from '../../utils/flappyBirdRenderer'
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

function computeMaxCanvasHeight(): number {
  if (typeof window === 'undefined') {
    return CANVAS_HEIGHT
  }
  const viewportWidth = window.visualViewport?.width ?? window.innerWidth
  const viewportHeight = window.visualViewport?.height ?? window.innerHeight
  const isCompactViewport = viewportWidth <= 640
  // Reserve vertical space for GameModal backdrop padding, header, footer, compact body padding, and buffer
  const modalChromeHeight = isCompactViewport ? 136 : 168
  return Math.max(240, Math.min(CANVAS_HEIGHT, Math.floor(viewportHeight - modalChromeHeight)))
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

export const FlappyBird: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const stageWrapperRef = useRef<HTMLDivElement | null>(null)
  const [maxCanvasHeight, setMaxCanvasHeight] = useState<number>(() => computeMaxCanvasHeight())

  const [initialEngine] = useState<FlappyEngineState>(() =>
    createInitialEngineState(readMiniGameHighScore('flappy') ?? 0)
  )
  const engineRef = useRef<FlappyEngineState>(initialEngine)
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

  const { canvasRef, metrics, getContext } = useHiDpiCanvas({
    logicalWidth: CANVAS_WIDTH,
    logicalHeight: CANVAS_HEIGHT,
    containerRef: stageWrapperRef,
    maxDisplayWidth: CANVAS_WIDTH,
    maxDisplayHeight: maxCanvasHeight,
  })

  const getContextRef = useRef(getContext)
  useEffect(() => {
    getContextRef.current = getContext
  }, [getContext])

  const syncHudRef = useRef(syncHud)
  useEffect(() => {
    syncHudRef.current = syncHud
  }, [syncHud])

  // Track viewport size changes so the 2:3 stage always fits within one screen (720p/768p/320px/375px)
  useEffect(() => {
    const updateMaxHeight = () => {
      setMaxCanvasHeight(computeMaxCanvasHeight())
    }

    window.addEventListener('resize', updateMaxHeight)
    const visualViewport = window.visualViewport
    visualViewport?.addEventListener('resize', updateMaxHeight)

    return () => {
      window.removeEventListener('resize', updateMaxHeight)
      visualViewport?.removeEventListener('resize', updateMaxHeight)
    }
  }, [])

  const performFlap = useCallback(() => {
    const current = engineRef.current
    if (current.state !== 'ready' && current.state !== 'playing') {
      return
    }
    const next = flapFlappyEngine(current)
    engineRef.current = next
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
      } else {
        const prevTime = lastFrameTimeRef.current
        const dt = prevTime === null ? 0 : clampDeltaSeconds(now - prevTime)
        lastFrameTimeRef.current = now

        if (dt > 0) {
          const prevBest = current.bestScore
          const result = stepFlappyEngine(current, dt)
          engineRef.current = result.state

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
        renderFlappyScene(ctx, engineRef.current)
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

  const headerActions = (
    <div className={styles.headerControls}>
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
      maxWidth={460}
      compactBody
      onClose={onClose}
    >
      <div ref={stageWrapperRef} className={styles.stageWrapper}>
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
                <p className={styles.readyEyebrow}>READY</p>
                <h3 className={styles.readyTitle}>点击屏幕或按空格起飞</h3>
                <p className={styles.readyHint}>轻点保持高度 · 穿越管道挑战四阶加速</p>
              </div>
            </div>
          )}

          {hud.gameState === 'paused' && (
            <div className={styles.statusOverlay} role="region" aria-label="游戏已暂停">
              <div className={styles.statusCard}>
                <p className={styles.statusEyebrow}>PAUSED</p>
                <h3 className={styles.statusTitle}>游戏已暂停</h3>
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
              <div className={styles.statusCard}>
                <p className={styles.statusEyebrow}>GAME OVER</p>
                <h3 className={styles.statusTitle}>本局结束</h3>

                {hud.isNewRecord && <div className={styles.newRecordBadge}>新纪录！</div>}

                <div className={styles.scoreGrid}>
                  <div className={styles.scoreCell}>
                    <span className={styles.scoreLabel}>本次得分</span>
                    <strong className={styles.scoreValue}>{hud.score}</strong>
                  </div>
                  <div className={styles.scoreCell}>
                    <span className={styles.scoreLabel}>历史最高</span>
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
