import React, { useCallback, useEffect, useRef, useState } from 'react'
import classNames from 'classnames'
import { GameModal, type GameModalHint } from './shared/GameModal'
import { useHiDpiCanvas } from './shared/useHiDpiCanvas'
import {
  getMiniGameMeta,
  readMiniGameHighScore,
  writeMiniGameHighScore,
} from './shared/miniGameMeta'
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  JumpJumpEngine,
  type JumpJumpRenderState,
  type JumpPlatform,
} from './jumpJumpEngine'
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

function computeMaxCanvasHeight(): number {
  if (typeof window === 'undefined') return CANVAS_HEIGHT
  const viewportHeight = window.visualViewport?.height ?? window.innerHeight
  const isCompactViewport = window.innerWidth <= 640
  const reservedChromeHeight = isCompactViewport ? 196 : 228
  return Math.max(240, Math.min(CANVAS_HEIGHT, Math.floor(viewportHeight - reservedChromeHeight)))
}

// ---------------------------------------------------------------------------
// Modular Canvas 2D Render Layer
// Each helper consumes read-only `JumpJumpRenderState` hooks (`chargeRatio`,
// `squashX/Y`, `bullseyeHit`, `tippingDirection`, etc.) so visual/theme upgrades
// can swap individual layers without touching physics or input logic.
// ---------------------------------------------------------------------------

function drawRoundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  const safeRadius = Math.min(radius, width / 2, height / 2)
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, width, height, safeRadius)
    return
  }
  ctx.moveTo(x + safeRadius, y)
  ctx.lineTo(x + width - safeRadius, y)
  ctx.arcTo(x + width, y, x + width, y + safeRadius, safeRadius)
  ctx.lineTo(x + width, y + height - safeRadius)
  ctx.arcTo(x + width, y + height, x + width - safeRadius, y + height, safeRadius)
  ctx.lineTo(x + safeRadius, y + height)
  ctx.arcTo(x, y + height, x, y + height - safeRadius, safeRadius)
  ctx.lineTo(x, y + safeRadius)
  ctx.arcTo(x, y, x + safeRadius, y, safeRadius)
}

function drawSceneBackground(ctx: CanvasRenderingContext2D): void {
  const bg = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT)
  bg.addColorStop(0, '#0b0d14')
  bg.addColorStop(1, '#121622')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
}

function drawSinglePlatform(
  ctx: CanvasRenderingContext2D,
  platform: JumpPlatform,
  screenX: number,
  screenY: number,
  relation: 'past' | 'current' | 'next' | 'future'
): void {
  const radius = 6

  if (relation === 'current') {
    ctx.fillStyle = 'rgba(248, 250, 252, 0.92)'
  } else if (relation === 'next') {
    ctx.fillStyle = 'rgba(226, 232, 240, 0.36)'
  } else if (relation === 'future') {
    ctx.fillStyle = 'rgba(226, 232, 240, 0.2)'
  } else {
    ctx.fillStyle = 'rgba(148, 163, 184, 0.16)'
  }

  ctx.beginPath()
  drawRoundRectPath(ctx, screenX, screenY, platform.width, platform.height, radius)
  ctx.fill()

  // Subtle top lip highlight for crisp visual landing reference
  ctx.fillStyle =
    relation === 'current'
      ? 'rgba(255, 255, 255, 0.95)'
      : relation === 'next'
        ? 'rgba(255, 255, 255, 0.35)'
        : 'rgba(255, 255, 255, 0.12)'
  ctx.fillRect(screenX + 4, screenY, Math.max(0, platform.width - 8), 2)

  // Bullseye zone on upcoming target platforms (prominent on next, subtle preview on future)
  if (relation === 'next' || relation === 'future') {
    const centerScreenX = screenX + platform.width / 2
    const bullseyeWidth = platform.bullseyeRadius * 2

    ctx.save()
    if (relation === 'next') {
      ctx.fillStyle = 'rgba(34, 197, 94, 0.88)'
      ctx.shadowColor = 'rgba(34, 197, 94, 0.55)'
      ctx.shadowBlur = 10
    } else {
      ctx.fillStyle = 'rgba(34, 197, 94, 0.28)'
    }
    ctx.beginPath()
    drawRoundRectPath(
      ctx,
      centerScreenX - platform.bullseyeRadius,
      screenY,
      bullseyeWidth,
      platform.height,
      Math.min(radius, platform.bullseyeRadius)
    )
    ctx.fill()

    if (relation === 'next') {
      ctx.shadowBlur = 0
      ctx.fillStyle = '#ecfdf5'
      ctx.beginPath()
      ctx.arc(centerScreenX, screenY + platform.height / 2, 2.5, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }
}

function drawPlatforms(ctx: CanvasRenderingContext2D, state: JumpJumpRenderState): void {
  const { platforms, currentPlatformIndex, camera } = state

  for (let i = 0; i < platforms.length; i += 1) {
    const platform = platforms[i]
    const screenX = platform.x - camera.x
    const screenY = platform.y - camera.y

    if (
      screenX + platform.width < -60 ||
      screenX > CANVAS_WIDTH + 60 ||
      screenY + platform.height < -60 ||
      screenY > CANVAS_HEIGHT + 60
    ) {
      continue
    }

    const relation =
      i === currentPlatformIndex
        ? 'current'
        : i === currentPlatformIndex + 1
          ? 'next'
          : i > currentPlatformIndex + 1
            ? 'future'
            : 'past'

    drawSinglePlatform(ctx, platform, screenX, screenY, relation)
  }
}

function drawLandingFeedbacks(ctx: CanvasRenderingContext2D, state: JumpJumpRenderState): void {
  const { feedbacks, camera } = state
  if (feedbacks.length === 0) return

  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  for (const item of feedbacks) {
    const progress = Math.min(1, item.ageMs / item.durationMs)
    const alpha = Math.max(0, 1 - progress)
    const screenX = item.x - camera.x
    const screenY = item.y - camera.y

    // Expanding bullseye ripple ring when hitting center target
    if (item.bullseyeHit) {
      const rippleRadius = 10 + progress * 34
      ctx.strokeStyle = `rgba(74, 222, 128, ${(alpha * 0.85).toFixed(3)})`
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.ellipse(screenX, screenY + 24, rippleRadius, rippleRadius * 0.36, 0, 0, Math.PI * 2)
      ctx.stroke()
    }

    const floatY = screenY - 12 - progress * 28
    ctx.font = item.bullseyeHit
      ? '700 15px system-ui, sans-serif'
      : '600 13px system-ui, sans-serif'
    ctx.fillStyle = item.bullseyeHit
      ? `rgba(134, 239, 172, ${alpha.toFixed(3)})`
      : `rgba(226, 232, 240, ${(alpha * 0.9).toFixed(3)})`

    const label = item.bullseyeHit
      ? `+${item.pointsAwarded}  ×${item.combo}`
      : `+${item.pointsAwarded}`
    ctx.fillText(label, screenX, floatY)
  }

  ctx.restore()
}

function drawPlayer(ctx: CanvasRenderingContext2D, state: JumpJumpRenderState): void {
  const { player, camera } = state
  const screenX = player.x - camera.x
  const screenY = player.y - camera.y
  const r = player.radius

  ctx.save()

  if (player.phase === 'tipping') {
    // Rotate around center while tumbling off the edge
    ctx.translate(screenX, screenY)
    ctx.rotate(player.angle)
  } else {
    // Anchor squash/stretch to bottom contact point so charging presses cleanly into the platform
    ctx.translate(screenX, screenY + r)
    ctx.scale(player.squashX, player.squashY)
    ctx.translate(0, -r)
  }

  // Subtle glow cue proportional to chargeRatio
  if (player.chargeRatio > 0) {
    ctx.shadowColor = `rgba(168, 85, 247, ${(0.25 + player.chargeRatio * 0.55).toFixed(3)})`
    ctx.shadowBlur = 8 + player.chargeRatio * 12
  }

  ctx.fillStyle = player.phase === 'tipping' ? '#fda4af' : '#f8fafc'
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fill()

  ctx.shadowBlur = 0

  // Subtle inner rim & orientation dot (makes tipping tumble clearly visible)
  ctx.strokeStyle =
    player.chargeRatio > 0
      ? `rgba(192, 132, 252, ${(0.45 + player.chargeRatio * 0.5).toFixed(3)})`
      : 'rgba(15, 23, 42, 0.25)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(0, 0, r - 1, 0, Math.PI * 2)
  ctx.stroke()

  ctx.fillStyle = player.phase === 'tipping' ? '#881337' : '#6366f1'
  ctx.beginPath()
  ctx.arc(r * 0.28, -r * 0.22, 3.2, 0, Math.PI * 2)
  ctx.fill()

  ctx.restore()
}

function drawChargeIndicator(ctx: CanvasRenderingContext2D, state: JumpJumpRenderState): void {
  const { player, camera } = state
  if (player.phase !== 'charging') return

  const screenX = player.x - camera.x
  const screenY = player.y - camera.y
  const barWidth = 56
  const barHeight = 5
  const barX = screenX - barWidth / 2
  const barY = screenY - player.radius * 2 - 10

  ctx.save()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)'
  ctx.beginPath()
  drawRoundRectPath(ctx, barX, barY, barWidth, barHeight, 3)
  ctx.fill()

  const fillWidth = barWidth * player.chargeRatio
  if (fillWidth > 0.5) {
    const grad = ctx.createLinearGradient(barX, barY, barX + barWidth, barY)
    grad.addColorStop(0, '#818cf8')
    grad.addColorStop(0.6, '#a855f7')
    grad.addColorStop(1, '#f472b6')
    ctx.fillStyle = grad
    ctx.beginPath()
    drawRoundRectPath(ctx, barX, barY, fillWidth, barHeight, 3)
    ctx.fill()
  }
  ctx.restore()
}

function renderJumpJumpScene(ctx: CanvasRenderingContext2D, state: JumpJumpRenderState): void {
  ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
  drawSceneBackground(ctx)
  drawPlatforms(ctx, state)
  drawLandingFeedbacks(ctx, state)
  drawPlayer(ctx, state)
  drawChargeIndicator(ctx, state)
}

// ---------------------------------------------------------------------------
// JumpJump Component
// ---------------------------------------------------------------------------

export const JumpJump: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const gameMeta = getMiniGameMeta('jump')

  const [gameStatus, setGameStatus] = useState<GameStatus>('ready')
  const [score, setScore] = useState(0)
  const [combo, setCombo] = useState(0)
  const [bestScore, setBestScore] = useState<number>(() => readMiniGameHighScore('jump') ?? 0)
  const [isNewRecord, setIsNewRecord] = useState(false)
  const [maxDisplayHeight, setMaxDisplayHeight] = useState<number>(computeMaxCanvasHeight)

  const boardContainerRef = useRef<HTMLDivElement | null>(null)
  const engineRef = useRef<JumpJumpEngine | null>(null)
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

  const { canvasRef, getContext } = useHiDpiCanvas({
    logicalWidth: CANVAS_WIDTH,
    logicalHeight: CANVAS_HEIGHT,
    containerRef: boardContainerRef,
    maxDisplayHeight,
    onResize: handleCanvasResize,
  })

  const drawCurrentFrame = useCallback(() => {
    const engine = engineRef.current
    if (!engine) return
    const ctx = getContext()
    if (!ctx) return
    renderJumpJumpScene(ctx, engine.getRenderState())
  }, [getContext])

  useEffect(() => {
    getContextRef.current = getContext
    drawCurrentFrameRef.current = drawCurrentFrame
  }, [drawCurrentFrame, getContext])

  // Track viewport height so the 2:3 canvas stays fully visible without scrolling on 720p & mobile
  useEffect(() => {
    const updateHeight = () => {
      setMaxDisplayHeight(computeMaxCanvasHeight())
    }
    window.addEventListener('resize', updateHeight)
    const vv = window.visualViewport
    vv?.addEventListener('resize', updateHeight)
    return () => {
      window.removeEventListener('resize', updateHeight)
      vv?.removeEventListener('resize', updateHeight)
    }
  }, [])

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
    setIsNewRecord(false)
    statusRef.current = 'playing'
    setGameStatus('playing')
  }, [initEngineAndDraw])

  // Mount / unmount lifecycle: create engine once, draw first frame immediately, dispose cleanly
  useEffect(() => {
    const engine = new JumpJumpEngine()
    engineRef.current = engine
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
        renderJumpJumpScene(ctx, renderState)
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
      maxWidth="sm"
      compactBody
      hints={MODAL_HINTS}
    >
      <div className={styles.wrapper}>
        <div className={styles.statsBar} aria-live="polite">
          <div className={styles.stat}>
            <span className={styles.statLabel}>得分</span>
            <span className={styles.statValue}>{score}</span>
          </div>
          <div
            className={classNames(styles.stat, styles.statCombo, {
              [styles.statComboActive]: combo > 0,
            })}
          >
            <span className={styles.statLabel}>连击</span>
            <span className={styles.statValue}>{combo > 0 ? `×${combo}` : '—'}</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>最高分</span>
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
                  <h3>准备起跳</h3>
                  <p>长按屏幕或空格键蓄力，松开起跳</p>
                  <p className={styles.hint}>命中绿色靶心触发连击加分，支持跨台大跳</p>
                  <button type="button" onClick={startGame} className={styles.btn}>
                    开始游戏
                  </button>
                </div>
              </div>
            )}

            {gameStatus === 'over' && (
              <div className={styles.messageOverlay}>
                <div className={styles.message}>
                  <h3>游戏结束</h3>
                  <div className={styles.scoreBox}>
                    <p className={styles.finalScore}>
                      本次得分 <strong>{score}</strong>
                    </p>
                    <p className={styles.bestScoreText}>
                      历史最高 <strong>{bestScore}</strong>
                    </p>
                  </div>
                  {isNewRecord && <p className={styles.congrats}>新纪录</p>}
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
