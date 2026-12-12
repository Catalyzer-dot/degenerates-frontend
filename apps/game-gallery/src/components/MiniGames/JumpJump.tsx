import React, { useCallback, useEffect, useRef, useState } from 'react'
import classNames from 'classnames'
import { GameModal, type GameModalHint } from './shared/GameModal'
import { useHiDpiCanvas } from './shared/useHiDpiCanvas'
import {
  getMiniGameMeta,
  readMiniGameHighScore,
  writeMiniGameHighScore,
} from './shared/miniGameMeta'
import { CANVAS_HEIGHT, CANVAS_WIDTH, JumpJumpEngine } from './jumpJumpEngine'
import { JumpJumpVisualFX, renderJumpJumpScene } from './jumpJumpRenderer'
import styles from './JumpJump.module.scss'

type GameStatus = 'ready' | 'playing' | 'over'

const MODAL_HINTS: readonly GameModalHint[] = [
  { keys: ['Space', '长按'], label: '蓄力跳跃' },
  { keys: ['Enter'], label: '开始/重开' },
  { keys: ['Esc'], label: '退出' },
]

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

function readPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function computeMaxCanvasHeight(expanded: boolean): number {
  if (typeof window === 'undefined') return CANVAS_HEIGHT
  const viewportHeight = window.visualViewport?.height ?? window.innerHeight
  const viewportWidth = window.visualViewport?.width ?? window.innerWidth
  if (viewportWidth <= 420) {
    return Math.max(220, Math.min(CANVAS_HEIGHT, Math.floor(viewportHeight - 208)))
  }
  if (viewportWidth <= 640) {
    return Math.max(220, Math.min(CANVAS_HEIGHT, Math.floor(viewportHeight - 198)))
  }
  if (viewportHeight <= 540) {
    return Math.max(180, Math.min(CANVAS_HEIGHT, Math.floor(viewportHeight - 176)))
  }
  if (viewportHeight <= 820) {
    return Math.max(240, Math.floor(viewportHeight - 214))
  }
  const verticalBudget = expanded
    ? Math.floor(viewportHeight * 0.96 - 196)
    : Math.floor(viewportHeight * 0.92 - 200)
  const cap = expanded ? 1080 : 820
  return Math.max(CANVAS_HEIGHT, Math.min(cap, verticalBudget))
}

export const JumpJump: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const gameMeta = getMiniGameMeta('jump')

  const [gameStatus, setGameStatus] = useState<GameStatus>('ready')
  const [score, setScore] = useState(0)
  const [combo, setCombo] = useState(0)
  const [runMaxCombo, setRunMaxCombo] = useState(0)
  const [bestScore, setBestScore] = useState<number>(() => readMiniGameHighScore('jump') ?? 0)
  const [isNewRecord, setIsNewRecord] = useState(false)
  const [isExpanded, setIsExpanded] = useState(false)
  const [maxDisplayHeight, setMaxDisplayHeight] = useState<number>(() =>
    computeMaxCanvasHeight(false)
  )

  const boardContainerRef = useRef<HTMLDivElement | null>(null)
  const engineRef = useRef<JumpJumpEngine | null>(null)
  const fxRef = useRef<JumpJumpVisualFX>(new JumpJumpVisualFX())
  const reducedMotionRef = useRef<boolean>(readPrefersReducedMotion())
  const rafIdRef = useRef<number | null>(null)
  const lastFrameTimeRef = useRef<number | null>(null)

  const statusRef = useRef<GameStatus>('ready')
  const bestScoreRef = useRef<number>(bestScore)
  const initialBestScoreRef = useRef<number>(bestScore)

  // Input state refs (cleared cleanly on start, blur, visibilitychange, and cancel)
  const activePointerIdRef = useRef<number | null>(null)
  const spaceHeldRef = useRef<boolean>(false)
  const pendingStartKeyRef = useRef<string | null>(null)

  const drawCurrentFrameRef = useRef<() => void>(() => {})
  const getContextRef = useRef<() => CanvasRenderingContext2D | null>(() => null)

  const handleCanvasResize = useCallback(() => {
    drawCurrentFrameRef.current()
  }, [])

  const maxDisplayWidth = Math.round((maxDisplayHeight * CANVAS_WIDTH) / CANVAS_HEIGHT)

  const { canvasRef, getContext } = useHiDpiCanvas({
    logicalWidth: CANVAS_WIDTH,
    logicalHeight: CANVAS_HEIGHT,
    maxDpr: 3,
    containerRef: boardContainerRef,
    maxDisplayWidth,
    maxDisplayHeight,
    allowUpscale: true,
    onResize: handleCanvasResize,
  })

  const drawCurrentFrame = useCallback(() => {
    const engine = engineRef.current
    if (!engine) return
    const ctx = getContext()
    if (!ctx) return
    renderJumpJumpScene(ctx, engine.getRenderState(), fxRef.current, reducedMotionRef.current)
  }, [getContext])

  useEffect(() => {
    getContextRef.current = getContext
    drawCurrentFrameRef.current = drawCurrentFrame
  }, [drawCurrentFrame, getContext])

  // Track prefers-reduced-motion live for Canvas particles & motion FX
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    reducedMotionRef.current = mediaQuery.matches
    const handleMotionChange = (event: MediaQueryListEvent) => {
      reducedMotionRef.current = event.matches
      drawCurrentFrameRef.current()
    }
    mediaQuery.addEventListener('change', handleMotionChange)
    return () => {
      mediaQuery.removeEventListener('change', handleMotionChange)
    }
  }, [])

  // Track viewport height & theater mode so the 2:3 canvas scales crisply across 720p/1080p/2K/4K/mobile
  useEffect(() => {
    const updateHeight = () => {
      setMaxDisplayHeight(computeMaxCanvasHeight(isExpanded))
    }
    updateHeight()
    window.addEventListener('resize', updateHeight)
    window.addEventListener('orientationchange', updateHeight)
    const vv = window.visualViewport
    vv?.addEventListener('resize', updateHeight)
    return () => {
      window.removeEventListener('resize', updateHeight)
      window.removeEventListener('orientationchange', updateHeight)
      vv?.removeEventListener('resize', updateHeight)
    }
  }, [isExpanded])

  const resetInputRefs = useCallback(() => {
    const canvas = canvasRef.current
    const pointerId = activePointerIdRef.current
    if (canvas && pointerId !== null) {
      try {
        if (canvas.hasPointerCapture(pointerId)) {
          canvas.releasePointerCapture(pointerId)
        }
      } catch {
        // Ignore if capture was already released by the browser
      }
    }
    activePointerIdRef.current = null
    spaceHeldRef.current = false
    pendingStartKeyRef.current = null
    lastFrameTimeRef.current = null
  }, [canvasRef])

  const cancelActiveCharge = useCallback(() => {
    resetInputRefs()
    const didCancel = engineRef.current?.cancelCharge()
    if (didCancel) {
      drawCurrentFrameRef.current()
    }
  }, [resetInputRefs])

  const initEngineAndDraw = useCallback(() => {
    resetInputRefs()
    fxRef.current.reset()
    if (!engineRef.current) {
      engineRef.current = new JumpJumpEngine()
    } else {
      engineRef.current.reset()
    }
    drawCurrentFrameRef.current()
  }, [resetInputRefs])

  const startGame = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }

    initEngineAndDraw()
    initialBestScoreRef.current = bestScoreRef.current

    setScore(0)
    setCombo(0)
    setRunMaxCombo(0)
    setIsNewRecord(false)
    statusRef.current = 'playing'
    setGameStatus('playing')
  }, [initEngineAndDraw])

  // Mount / unmount lifecycle: create engine once, draw first frame immediately, dispose cleanly
  useEffect(() => {
    const engine = new JumpJumpEngine()
    engineRef.current = engine
    fxRef.current.reset()
    drawCurrentFrameRef.current()

    return () => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current)
        rafIdRef.current = null
      }
      engine.disposePhysics()
      engineRef.current = null
    }
  }, [])

  // Single stable rAF loop (depends only on gameStatus, never destroyed on score/combo/resize updates)
  useEffect(() => {
    if (gameStatus !== 'playing') {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current)
        rafIdRef.current = null
      }
      lastFrameTimeRef.current = null
      drawCurrentFrameRef.current()
      return
    }

    let cancelled = false

    const tick = (now: number) => {
      if (cancelled || statusRef.current !== 'playing') return
      const engine = engineRef.current
      if (!engine) return

      const rawDt =
        lastFrameTimeRef.current === null ? 0 : Math.max(0, now - lastFrameTimeRef.current)
      lastFrameTimeRef.current = now

      const stepResult = engine.step(rawDt)
      const renderState = engine.getRenderState()
      const reducedMotion = reducedMotionRef.current

      fxRef.current.update(rawDt, renderState, reducedMotion)

      if (stepResult.scoreChanged) {
        setScore(renderState.score)
        if (renderState.score > bestScoreRef.current) {
          const saved = writeMiniGameHighScore('jump', renderState.score) ?? renderState.score
          bestScoreRef.current = saved
          setBestScore(saved)
        }
      }

      if (stepResult.comboChanged) {
        setCombo(renderState.combo)
      }

      const ctx = getContextRef.current()
      if (ctx) {
        renderJumpJumpScene(ctx, renderState, fxRef.current, reducedMotion)
      }

      if (stepResult.gameOverTriggered) {
        const finalScore = renderState.score
        const achievedNewRecord = finalScore > initialBestScoreRef.current && finalScore > 0
        if (finalScore > bestScoreRef.current) {
          const saved = writeMiniGameHighScore('jump', finalScore) ?? finalScore
          bestScoreRef.current = saved
          setBestScore(saved)
        }
        resetInputRefs()
        setRunMaxCombo(renderState.maxCombo)
        setIsNewRecord(achievedNewRecord)
        statusRef.current = 'over'
        setGameStatus('over')
        rafIdRef.current = null
        return
      }

      rafIdRef.current = window.requestAnimationFrame(tick)
    }

    lastFrameTimeRef.current = null
    rafIdRef.current = window.requestAnimationFrame(tick)

    return () => {
      cancelled = true
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current)
        rafIdRef.current = null
      }
      lastFrameTimeRef.current = null
    }
  }, [gameStatus, resetInputRefs])

  // Cancel active charge & freeze frame clock on window blur or tab hidden
  useEffect(() => {
    const handleBlur = () => {
      cancelActiveCharge()
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        cancelActiveCharge()
      } else {
        lastFrameTimeRef.current = null
      }
    }

    window.addEventListener('blur', handleBlur)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      window.removeEventListener('blur', handleBlur)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [cancelActiveCharge])

  // Keyboard controls: guard e.repeat first; Space/Enter keyup starts/restarts cleanly without charging first jump
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return
      if (isEditableElement(e.target)) return

      const currentStatus = statusRef.current

      if (currentStatus === 'ready' || currentStatus === 'over') {
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault()
          pendingStartKeyRef.current = e.code
        }
        return
      }

      if (currentStatus === 'playing' && e.code === 'Space') {
        e.preventDefault()
        if (!spaceHeldRef.current && activePointerIdRef.current === null) {
          if (engineRef.current?.startCharge()) {
            spaceHeldRef.current = true
          }
        }
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      if (pendingStartKeyRef.current !== null && e.code === pendingStartKeyRef.current) {
        e.preventDefault()
        pendingStartKeyRef.current = null
        if (statusRef.current === 'ready' || statusRef.current === 'over') {
          startGame()
        }
        return
      }

      if (e.code === 'Space' && spaceHeldRef.current) {
        e.preventDefault()
        spaceHeldRef.current = false
        if (statusRef.current === 'playing') {
          engineRef.current?.releaseCharge()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
    }
  }, [startGame])

  // Unified Pointer Events with setPointerCapture
  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (statusRef.current !== 'playing') return
    if (!e.isPrimary) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (activePointerIdRef.current !== null || spaceHeldRef.current) return

    e.preventDefault()
    if (engineRef.current?.startCharge()) {
      activePointerIdRef.current = e.pointerId
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        // Ignore when synthetic events do not support pointer capture
      }
    }
  }, [])

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current === null || e.pointerId !== activePointerIdRef.current) return

    e.preventDefault()
    activePointerIdRef.current = null
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    } catch {
      // Ignore if pointer capture already ended
    }

    if (statusRef.current === 'playing') {
      engineRef.current?.releaseCharge()
    }
  }, [])

  const handlePointerCancelOrLost = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current === null || e.pointerId !== activePointerIdRef.current) return
    activePointerIdRef.current = null
    const didCancel = engineRef.current?.cancelCharge()
    if (didCancel) {
      drawCurrentFrameRef.current()
    }
  }, [])

  const handleContextMenu = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault()
  }, [])

  return (
    <GameModal
      title={gameMeta?.name ?? '跳一跳'}
      categoryLabel={gameMeta?.categoryLabel ?? '敏捷'}
      accentColor={gameMeta?.accent ?? '#a855f7'}
      accentRgb={gameMeta?.accentRgb ?? '168, 85, 247'}
      onClose={onClose}
      maxWidth={Math.max(480, maxDisplayWidth + 72)}
      compactBody
      onExpandedChange={setIsExpanded}
      hints={MODAL_HINTS}
    >
      <div
        className={styles.wrapper}
        style={{ '--jump-stage-w': `${maxDisplayWidth}px` } as React.CSSProperties}
      >
        <div className={styles.statsBar} aria-live="polite">
          <div className={classNames(styles.stat, styles.statScore)}>
            <span className={styles.statLabel}>当前得分</span>
            <span className={styles.statValue}>{score}</span>
          </div>

          <div
            className={classNames(styles.stat, styles.statCombo, {
              [styles.statComboActive]: combo > 0,
              [styles.statComboFever]: combo >= 3,
            })}
          >
            <span className={styles.statLabel}>COMBO</span>
            <span className={styles.statValue}>{combo > 0 ? `×${combo}` : '—'}</span>
          </div>

          <div
            className={classNames(styles.stat, styles.statBest, {
              [styles.statBestHighlight]: bestScore > 0,
            })}
          >
            <span className={styles.statLabel}>历史最佳</span>
            <span className={styles.statValue}>{bestScore}</span>
          </div>
        </div>

        <div ref={boardContainerRef} className={styles.gameBoard}>
          <div className={styles.canvasFrame}>
            <canvas
              ref={canvasRef}
              className={styles.canvas}
              onPointerDown={handlePointerDown}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerCancelOrLost}
              onLostPointerCapture={handlePointerCancelOrLost}
              onContextMenu={handleContextMenu}
              aria-label="跳一跳游戏画布"
            />

            {gameStatus === 'ready' && (
              <div className={styles.messageOverlay}>
                <div className={styles.message}>
                  <span className={styles.themeBadge}>星夜紫罗兰</span>
                  <h3>准备起跳</h3>
                  <p>长按屏幕或空格键蓄力，松开起跳</p>
                  <p className={styles.hint}>命中金色靶心触发连击加分，支持跨台大跳</p>
                  <button type="button" onClick={startGame} className={styles.btn}>
                    开始游戏
                  </button>
                </div>
              </div>
            )}

            {gameStatus === 'over' && (
              <div className={styles.messageOverlay}>
                <div className={styles.message}>
                  {isNewRecord ? (
                    <span className={styles.congrats}>新纪录达成</span>
                  ) : (
                    <span className={styles.themeBadge}>跃迁结束</span>
                  )}
                  <h3>游戏结束</h3>
                  <div className={styles.scoreBox}>
                    <div className={styles.scoreRow}>
                      <span className={styles.scoreMeta}>本次得分</span>
                      <strong className={styles.finalScoreValue}>{score}</strong>
                    </div>
                    <div className={styles.scoreRow}>
                      <span className={styles.scoreMeta}>历史最佳</span>
                      <strong className={styles.bestScoreValue}>{bestScore}</strong>
                    </div>
                    {runMaxCombo > 0 && (
                      <div className={styles.scoreRow}>
                        <span className={styles.scoreMeta}>最高连击</span>
                        <strong className={styles.comboScoreValue}>×{runMaxCombo}</strong>
                      </div>
                    )}
                  </div>
                  <button type="button" onClick={startGame} className={styles.btn}>
                    再来一次
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </GameModal>
  )
}
