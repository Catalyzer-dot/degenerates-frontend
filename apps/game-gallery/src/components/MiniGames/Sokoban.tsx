import React, {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import classNames from 'classnames'
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  RotateCcw,
  Star,
  Trophy,
  Undo2,
} from 'lucide-react'
import {
  GameModal,
  getMiniGameMeta,
  readMiniGameHighScore,
  writeMiniGameHighScore,
  type GameModalHint,
} from './shared'
import {
  DPAD_INITIAL_DELAY_MS,
  DPAD_REPEAT_INTERVAL_MS,
  KEY_REPEAT_INTERVAL_MS,
  SOKOBAN_LEVELS,
  TAP_MAX_DISTANCE_PX,
  TOTAL_MAX_STARS,
  cellKey,
  computeSokobanTileSize,
  computeSokobanTotalScore,
  computeTotalStars,
  countClearedLevels,
  createSokobanState,
  getSokobanStarThresholds,
  mergeSokobanLevelRecord,
  persistSokobanRecords,
  readSokobanRecords,
  resolveAdjacentTapDirection,
  resolveSwipeDirection,
  sokobanReducer,
  type SokobanAction,
  type SokobanDirection,
  type SokobanRecordsMap,
  type SokobanSaveResult,
  type SokobanState,
} from '../../utils/sokoban'
import styles from './Sokoban.module.scss'

interface SokobanControllerState {
  game: SokobanState
  records: SokobanRecordsMap
  lastClear: Omit<SokobanSaveResult, 'records'> | null
}

interface ViewportSize {
  width: number
  height: number
}

interface PointerGestureState {
  pointerId: number
  startX: number
  startY: number
  maxDist: number
  swiped: boolean
}

const SOKOBAN_META = getMiniGameMeta('sokoban')

const SOKOBAN_HINTS: readonly GameModalHint[] = [
  { keys: ['↑↓←→', 'WASD'], label: '移动 / 推箱' },
  { keys: ['Z', '⌫'], label: '撤销' },
  { keys: ['R'], label: '重置' },
  { keys: ['Enter'], label: '下一关' },
]

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

function readViewportSize(): ViewportSize {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 720 }
  }
  return {
    width: Math.round(window.visualViewport?.width ?? window.innerWidth),
    height: Math.round(window.visualViewport?.height ?? window.innerHeight),
  }
}

function createInitialControllerState(): SokobanControllerState {
  return {
    game: createSokobanState(0),
    records: readSokobanRecords(),
    lastClear: null,
  }
}

function sokobanControllerReducer(
  prev: SokobanControllerState,
  action: SokobanAction
): SokobanControllerState {
  const nextGame = sokobanReducer(prev.game, action)
  if (nextGame === prev.game) {
    return prev
  }

  if (action.type === 'MOVE' && !prev.game.isComplete && nextGame.isComplete) {
    const merged = mergeSokobanLevelRecord(
      prev.records,
      nextGame.levelIndex,
      nextGame.moves,
      nextGame.pushes
    )
    return {
      game: nextGame,
      records: merged.records,
      lastClear: {
        stars: merged.stars,
        levelScore: merged.levelScore,
        totalScore: merged.totalScore,
        isFirstClear: merged.isFirstClear,
        isNewBestMoves: merged.isNewBestMoves,
        isNewBestStars: merged.isNewBestStars,
      },
    }
  }

  const clearedOnResetOrSwitch =
    action.type === 'RESET' || action.type === 'SELECT_LEVEL' || action.type === 'NEXT_LEVEL'
      ? null
      : prev.lastClear

  return {
    game: nextGame,
    records: prev.records,
    lastClear: clearedOnResetOrSwitch,
  }
}

function mapKeyToDirection(key: string): SokobanDirection | null {
  switch (key) {
    case 'arrowup':
    case 'w':
      return 'up'
    case 'arrowdown':
    case 's':
      return 'down'
    case 'arrowleft':
    case 'a':
      return 'left'
    case 'arrowright':
    case 'd':
      return 'right'
    default:
      return null
  }
}

export const Sokoban: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [controller, dispatch] = useReducer(
    sokobanControllerReducer,
    undefined,
    createInitialControllerState
  )
  const [viewport, setViewport] = useState<ViewportSize>(readViewportSize)
  const [initialLobbyBest] = useState<number>(() => readMiniGameHighScore('sokoban') ?? 0)

  const { game, records, lastClear } = controller
  const currentLevelConfig = SOKOBAN_LEVELS[game.levelIndex]
  const currentLevelRecord = records[game.levelIndex] ?? null

  const stateRef = useRef(game)
  const boardRef = useRef<HTMLDivElement | null>(null)
  const gestureRef = useRef<PointerGestureState | null>(null)
  const lastRepeatMoveAtRef = useRef<number>(0)
  const dpadDelayTimerRef = useRef<number | null>(null)
  const dpadIntervalTimerRef = useRef<number | null>(null)

  useEffect(() => {
    stateRef.current = game
  }, [game])

  // Persist records and sync lobby positive total score whenever records change
  const totalScore = useMemo(() => computeSokobanTotalScore(records), [records])
  const totalStars = useMemo(() => computeTotalStars(records), [records])
  const clearedLevelsCount = useMemo(() => countClearedLevels(records), [records])
  const displayHighScore = Math.max(totalScore, initialLobbyBest)

  useEffect(() => {
    persistSokobanRecords(records)
    if (totalScore > 0) {
      writeMiniGameHighScore('sokoban', totalScore)
    }
  }, [records, totalScore])

  // Track viewport size for responsive zero-overflow --tile-size calculation
  useEffect(() => {
    if (typeof window === 'undefined') return
    const handleResize = () => {
      setViewport(readViewportSize())
    }
    window.addEventListener('resize', handleResize)
    window.visualViewport?.addEventListener('resize', handleResize)
    return () => {
      window.removeEventListener('resize', handleResize)
      window.visualViewport?.removeEventListener('resize', handleResize)
    }
  }, [])

  const stopDpadRepeat = useCallback(() => {
    if (dpadDelayTimerRef.current !== null) {
      window.clearTimeout(dpadDelayTimerRef.current)
      dpadDelayTimerRef.current = null
    }
    if (dpadIntervalTimerRef.current !== null) {
      window.clearInterval(dpadIntervalTimerRef.current)
      dpadIntervalTimerRef.current = null
    }
  }, [])

  useEffect(() => {
    return () => {
      stopDpadRepeat()
    }
  }, [stopDpadRepeat])

  // Stop D-Pad repeat immediately when repeat brake engages or level completes
  useEffect(() => {
    if (game.isComplete || game.lastMoveBlockedByRepeatBrake) {
      stopDpadRepeat()
    }
  }, [game.isComplete, game.lastMoveBlockedByRepeatBrake, stopDpadRepeat])

  // Single-mount global keyboard listener with CapsLock, modifier safety, and repeat-push brake
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isEditableElement(event.target)) return

      const key = event.key.toLowerCase()
      const hasPrimaryModifier = event.ctrlKey || event.metaKey
      const hasAnyModifier = hasPrimaryModifier || event.altKey

      // Ctrl+Z / Cmd+Z undo (without Alt/Shift)
      if (hasPrimaryModifier && !event.altKey && !event.shiftKey && key === 'z') {
        event.preventDefault()
        dispatch({ type: 'UNDO' })
        return
      }

      // Never hijack any other modifier-key browser shortcuts (Ctrl+R, Ctrl+W, Ctrl+S, Ctrl+A, etc.)
      if (hasAnyModifier) return

      // Completion screen: Enter or Space advances to next level
      if (stateRef.current.isComplete && (key === 'enter' || key === ' ')) {
        if (event.repeat) return
        event.preventDefault()
        dispatch({ type: 'NEXT_LEVEL' })
        return
      }

      // Single-key Undo (Z / Backspace)
      if (key === 'z' || key === 'backspace') {
        event.preventDefault()
        dispatch({ type: 'UNDO' })
        return
      }

      // Single-key Reset (R)
      if (key === 'r') {
        if (event.repeat) return
        event.preventDefault()
        dispatch({ type: 'RESET' })
        return
      }

      // Directional movement (Arrow keys / WASD)
      const direction = mapKeyToDirection(key)
      if (!direction) return

      event.preventDefault()
      const now = performance.now()
      if (event.repeat) {
        if (now - lastRepeatMoveAtRef.current < KEY_REPEAT_INTERVAL_MS) {
          return
        }
        lastRepeatMoveAtRef.current = now
        dispatch({ type: 'MOVE', direction, isRepeat: true })
      } else {
        lastRepeatMoveAtRef.current = now
        dispatch({ type: 'MOVE', direction, isRepeat: false })
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  // Responsive layout mode and --tile-size computation
  const isSideBySide = viewport.width >= 680 || (viewport.width >= 500 && viewport.height <= 500)
  const isCompactLandscape = viewport.height <= 500 && viewport.width >= 500

  const tileSize = useMemo(() => {
    const modalMaxW = Math.min(viewport.width - (viewport.width <= 640 ? 12 : 24), 740)
    if (isSideBySide) {
      const sidePanelWidth = isCompactLandscape ? 164 : 176
      const availableWidth = Math.max(160, modalMaxW - sidePanelWidth - 64)
      const verticalChrome = isCompactLandscape ? 156 : 244
      const availableHeight = Math.max(160, viewport.height - verticalChrome)
      return computeSokobanTileSize({
        cols: game.cols,
        rows: game.rows,
        availableWidth,
        availableHeight,
        minTileSize: 20,
        maxTileSize: 48,
      })
    }

    const availableWidth = Math.max(180, modalMaxW - 36)
    const verticalChrome = viewport.height <= 600 ? 356 : 386
    const availableHeight = Math.max(160, viewport.height - verticalChrome)
    return computeSokobanTileSize({
      cols: game.cols,
      rows: game.rows,
      availableWidth,
      availableHeight,
      minTileSize: 22,
      maxTileSize: 44,
    })
  }, [viewport.width, viewport.height, isSideBySide, isCompactLandscape, game.cols, game.rows])

  // Board pointer swipe (>= 24px, axis ratio > 1.35) + adjacent 1-tile tap (< 10px)
  const handleBoardPointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if (stateRef.current.isComplete) return

    gestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      maxDist: 0,
      swiped: false,
    }

    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Ignore if pointer capture is unsupported
    }
  }, [])

  const handleBoardPointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current
    if (!gesture || gesture.pointerId !== event.pointerId) return

    const dx = event.clientX - gesture.startX
    const dy = event.clientY - gesture.startY
    const dist = Math.hypot(dx, dy)
    if (dist > gesture.maxDist) {
      gesture.maxDist = dist
    }

    if (!gesture.swiped) {
      const swipeDir = resolveSwipeDirection(dx, dy)
      if (swipeDir) {
        gesture.swiped = true
        dispatch({ type: 'MOVE', direction: swipeDir, isRepeat: false })
      }
    }
  }, [])

  const handleBoardPointerUp = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const gesture = gestureRef.current
      if (!gesture || gesture.pointerId !== event.pointerId) return
      gestureRef.current = null

      if (gesture.swiped || stateRef.current.isComplete) return

      const dx = event.clientX - gesture.startX
      const dy = event.clientY - gesture.startY
      const maxDist = Math.max(gesture.maxDist, Math.hypot(dx, dy))
      if (maxDist >= TAP_MAX_DISTANCE_PX) return

      const boardEl = boardRef.current
      if (!boardEl) return
      const rect = boardEl.getBoundingClientRect()
      const offsetX = event.clientX - rect.left
      const offsetY = event.clientY - rect.top
      const current = stateRef.current
      const tapDir = resolveAdjacentTapDirection(
        offsetX,
        offsetY,
        tileSize,
        current.cols,
        current.rows,
        current.player
      )
      if (tapDir) {
        dispatch({ type: 'MOVE', direction: tapDir, isRepeat: false })
      }
    },
    [tileSize]
  )

  const handleBoardPointerCancel = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (gestureRef.current?.pointerId === event.pointerId) {
      gestureRef.current = null
    }
  }, [])

  // D-Pad pointer down with single step + 130ms throttled repeat (auto-brakes on push)
  const handleDpadPointerDown = useCallback(
    (direction: SokobanDirection) => (event: React.PointerEvent<HTMLButtonElement>) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return
      event.preventDefault()
      event.currentTarget.blur()
      stopDpadRepeat()

      if (stateRef.current.isComplete) return

      dispatch({ type: 'MOVE', direction, isRepeat: false })

      dpadDelayTimerRef.current = window.setTimeout(() => {
        dpadDelayTimerRef.current = null
        dpadIntervalTimerRef.current = window.setInterval(() => {
          if (stateRef.current.isComplete) {
            stopDpadRepeat()
            return
          }
          dispatch({ type: 'MOVE', direction, isRepeat: true })
        }, DPAD_REPEAT_INTERVAL_MS)
      }, DPAD_INITIAL_DELAY_MS)
    },
    [stopDpadRepeat]
  )

  const handleUndoClick = useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
    event.currentTarget.blur()
    dispatch({ type: 'UNDO' })
  }, [])

  const handleResetClick = useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
    event.currentTarget.blur()
    dispatch({ type: 'RESET' })
  }, [])

  const handleSelectLevel = useCallback(
    (index: number) => (event: React.MouseEvent<HTMLButtonElement>) => {
      event.currentTarget.blur()
      dispatch({ type: 'SELECT_LEVEL', levelIndex: index })
    },
    []
  )

  const handleNextLevelClick = useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
    event.currentTarget.blur()
    dispatch({ type: 'NEXT_LEVEL' })
  }, [])

  const deadlockedSet = useMemo(() => new Set(game.deadlockedBoxIds), [game.deadlockedBoxIds])
  const hasDeadlock = !game.isComplete && game.deadlockedBoxIds.length > 0
  const isFinalLevel = game.levelIndex === SOKOBAN_LEVELS.length - 1
  const canUndo = !game.isComplete && game.history.length > 0
  const playerOnTarget = game.terrain[game.player.y]?.[game.player.x] === 'target'
  const starThresholds = useMemo(
    () => getSokobanStarThresholds(currentLevelConfig.optimalMoves),
    [currentLevelConfig.optimalMoves]
  )

  const boardStyle = {
    '--tile-size': `${tileSize}px`,
    '--cols': game.cols,
    '--rows': game.rows,
  } as CSSProperties

  return (
    <GameModal
      title="推箱子"
      categoryLabel={SOKOBAN_META?.categoryLabel ?? '策略'}
      accentColor={SOKOBAN_META?.accent ?? '#14b8a6'}
      accentRgb={SOKOBAN_META?.accentRgb ?? '20, 184, 166'}
      onClose={onClose}
      maxWidth={740}
      compactBody
      hints={isCompactLandscape ? undefined : SOKOBAN_HINTS}
      headerActions={
        <div className={styles.headerScorePill} aria-label={`总积分 ${displayHighScore}`}>
          <Trophy size={13} aria-hidden="true" />
          <span>{displayHighScore}</span>
          <span className={styles.headerStars}>
            {totalStars}/{TOTAL_MAX_STARS}★
          </span>
        </div>
      }
    >
      <div
        className={classNames(styles.shell, {
          [styles.shellSideBySide]: isSideBySide,
          [styles.shellCompactLandscape]: isCompactLandscape,
        })}
        data-sokoban-layout={isSideBySide ? 'side' : 'stacked'}
      >
        {/* Level selector pills with star progress */}
        <nav className={styles.levelBar} aria-label="关卡选择">
          {SOKOBAN_LEVELS.map((lvl, index) => {
            const rec = records[index]
            const isActive = index === game.levelIndex
            const earnedStars = rec?.stars ?? 0
            return (
              <button
                key={lvl.id}
                type="button"
                className={classNames(styles.levelPill, {
                  [styles.levelPillActive]: isActive,
                  [styles.levelPillCleared]: Boolean(rec),
                })}
                aria-current={isActive ? 'step' : undefined}
                aria-label={`第 ${lvl.id} 关 ${lvl.name}，已获 ${earnedStars} 星`}
                title={`Lv${lvl.id} ${lvl.name} · ${lvl.subtitle} (最佳目标 ${lvl.optimalMoves} 步)`}
                onClick={handleSelectLevel(index)}
              >
                <span className={styles.levelNum}>{lvl.id}</span>
                <span className={styles.levelMiniStars} aria-hidden="true">
                  {[1, 2, 3].map((slot) => (
                    <span
                      key={slot}
                      className={classNames(styles.miniStarDot, {
                        [styles.miniStarEarned]: slot <= earnedStars,
                      })}
                    />
                  ))}
                </span>
              </button>
            )
          })}
        </nav>

        {/* Compact HUD bar */}
        <div className={styles.hudBar}>
          <div className={styles.hudChip}>
            <span className={styles.hudLabel}>
              Lv{currentLevelConfig.id} · {currentLevelConfig.name}
            </span>
            <span className={styles.hudValue}>目标 {currentLevelConfig.optimalMoves}</span>
          </div>
          <div className={styles.hudChip}>
            <span className={styles.hudLabel}>步数</span>
            <span className={styles.hudValue}>
              {game.moves}
              {currentLevelRecord ? (
                <span className={styles.hudSub}> / 佳 {currentLevelRecord.bestMoves}</span>
              ) : null}
            </span>
          </div>
          <div className={styles.hudChip}>
            <span className={styles.hudLabel}>推箱</span>
            <span className={styles.hudValue}>{game.pushes}</span>
          </div>
          <div className={styles.hudChip}>
            <span className={styles.hudLabel}>三星上限</span>
            <span className={styles.hudValue}>≤{starThresholds.threeStarMax}</span>
          </div>
        </div>

        {/* Main interactive play area (board + responsive D-Pad) */}
        <div className={styles.playArea}>
          <div className={styles.stageWrap}>
            <div
              ref={boardRef}
              className={styles.board}
              style={boardStyle}
              data-level={currentLevelConfig.id}
              data-complete={game.isComplete ? 'true' : 'false'}
              data-has-deadlock={hasDeadlock ? 'true' : 'false'}
              onPointerDown={handleBoardPointerDown}
              onPointerMove={handleBoardPointerMove}
              onPointerUp={handleBoardPointerUp}
              onPointerCancel={handleBoardPointerCancel}
              role="application"
              aria-label={`推箱子第 ${currentLevelConfig.id} 关棋盘，支持滑动、点击相邻格、虚拟方向键与键盘操控`}
            >
              {/* Layer 1 (z-index: 1): Static terrain grid */}
              <div className={styles.terrainLayer} aria-hidden="true">
                {game.terrain.map((row, y) =>
                  row.map((terrainType, x) => {
                    const key = cellKey(x, y)
                    const isDeadZone = terrainType === 'floor' && game.deadlockCells.has(key)
                    return (
                      <div
                        key={key}
                        className={classNames(styles.tile, styles[`terrain_${terrainType}`])}
                        data-terrain={terrainType}
                        data-x={x}
                        data-y={y}
                        data-deadlock-zone={isDeadZone ? 'true' : 'false'}
                      />
                    )
                  })
                )}
              </div>

              {/* Layer 2 (z-index: 10): Dynamic translate3d entity layer */}
              <div className={styles.entityLayer} aria-hidden="true">
                {game.boxes.map((box) => {
                  const onTarget = game.terrain[box.y]?.[box.x] === 'target'
                  const isDeadlocked = deadlockedSet.has(box.id)
                  const isJustPushed = game.isPushing && game.lastPushedBoxId === box.id
                  const boxStyle = {
                    '--x': box.x,
                    '--y': box.y,
                  } as CSSProperties

                  return (
                    <div
                      key={box.id}
                      className={classNames(styles.entity, styles.boxEntity, {
                        [styles.boxOnTarget]: onTarget,
                        [styles.boxDeadlocked]: isDeadlocked,
                        [styles.boxJustPushed]: isJustPushed,
                      })}
                      style={boxStyle}
                      data-entity="box"
                      data-box-id={box.id}
                      data-on-target={onTarget ? 'true' : 'false'}
                      data-deadlocked={isDeadlocked ? 'true' : 'false'}
                      data-just-pushed={isJustPushed ? 'true' : 'false'}
                    >
                      <div className={styles.boxVisual} />
                    </div>
                  )
                })}

                <div
                  className={classNames(styles.entity, styles.playerEntity, {
                    [styles.playerPushing]: game.isPushing,
                    [styles.playerOnTarget]: playerOnTarget,
                  })}
                  style={
                    {
                      '--x': game.player.x,
                      '--y': game.player.y,
                    } as CSSProperties
                  }
                  data-entity="player"
                  data-facing={game.facing}
                  data-pushing={game.isPushing ? 'true' : 'false'}
                  data-on-target={playerOnTarget ? 'true' : 'false'}
                >
                  <div className={styles.playerVisual} />
                </div>
              </div>
            </div>

            {/* Non-blocking deadlock warning banner */}
            {hasDeadlock && (
              <div className={styles.deadlockBanner} role="status" aria-live="polite">
                <div className={styles.deadlockText}>
                  <AlertTriangle size={14} aria-hidden="true" />
                  <span>箱子已陷入死角，按 Z 撤销或 R 重置</span>
                </div>
                <div className={styles.deadlockActions}>
                  <button
                    type="button"
                    className={styles.deadlockBtn}
                    onClick={handleUndoClick}
                    disabled={!canUndo}
                  >
                    撤销
                  </button>
                  <button type="button" className={styles.deadlockBtn} onClick={handleResetClick}>
                    重置
                  </button>
                </div>
              </div>
            )}

            {/* Level completion / Final 8-level summary overlay */}
            {game.isComplete && (
              <div className={styles.completeOverlay} role="dialog" aria-label="关卡结算">
                <div className={styles.completeCard}>
                  <div className={styles.completeBadge}>
                    {isFinalLevel ? '全关终局达成' : `第 ${currentLevelConfig.id} 关通关`}
                  </div>
                  <h3 className={styles.completeTitle}>
                    {isFinalLevel ? '仓储大师通关！' : `${currentLevelConfig.name} · 完成`}
                  </h3>

                  <div
                    className={styles.starRow}
                    aria-label={`本次获得 ${lastClear?.stars ?? 1} 星`}
                  >
                    {[1, 2, 3].map((slot) => {
                      const earned = slot <= (lastClear?.stars ?? 1)
                      return (
                        <Star
                          key={slot}
                          size={22}
                          className={classNames(styles.starIcon, {
                            [styles.starEarned]: earned,
                          })}
                          fill={earned ? 'currentColor' : 'none'}
                          aria-hidden="true"
                        />
                      )
                    })}
                  </div>

                  <div className={styles.summaryGrid}>
                    <div className={styles.summaryItem}>
                      <span className={styles.summaryLabel}>本次步数</span>
                      <strong className={styles.summaryValue}>
                        {game.moves}
                        <span className={styles.summaryMuted}>
                          {' '}
                          / 最优 {currentLevelConfig.optimalMoves}
                        </span>
                      </strong>
                    </div>
                    <div className={styles.summaryItem}>
                      <span className={styles.summaryLabel}>推箱次数</span>
                      <strong className={styles.summaryValue}>{game.pushes}</strong>
                    </div>
                    <div className={styles.summaryItem}>
                      <span className={styles.summaryLabel}>本关得分</span>
                      <strong className={styles.summaryValue}>
                        {lastClear?.levelScore ?? 0}
                        {lastClear?.isNewBestMoves && !lastClear.isFirstClear && (
                          <span className={styles.newRecordTag}>新佳</span>
                        )}
                      </strong>
                    </div>
                    <div className={styles.summaryItem}>
                      <span className={styles.summaryLabel}>累计总分</span>
                      <strong className={styles.summaryValue}>{totalScore}</strong>
                    </div>
                  </div>

                  {isFinalLevel && (
                    <div className={styles.finalSummaryBox}>
                      <div className={styles.finalSummaryRow}>
                        <span>全 8 关进度</span>
                        <strong>
                          {clearedLevelsCount} / {SOKOBAN_LEVELS.length} 关
                        </strong>
                      </div>
                      <div className={styles.finalSummaryRow}>
                        <span>全 8 关总星数</span>
                        <strong>
                          {totalStars} / {TOTAL_MAX_STARS} ★
                        </strong>
                      </div>
                      <div className={styles.finalSummaryRow}>
                        <span>大厅总积分</span>
                        <strong>{totalScore}</strong>
                      </div>
                    </div>
                  )}

                  <div className={styles.completeActions}>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={handleResetClick}
                    >
                      重玩本关
                    </button>
                    <button
                      type="button"
                      className={styles.primaryBtn}
                      onClick={handleNextLevelClick}
                    >
                      {isFinalLevel ? '从第 1 关重来' : '下一关 (Enter)'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Responsive Virtual D-Pad + quick Undo / Reset controls */}
          <div className={styles.controlDeck} aria-label="触控方向与快捷操作">
            <div className={styles.dpadGrid}>
              <button
                type="button"
                className={classNames(styles.dpadBtn, styles.dpadUp)}
                aria-label="向上移动"
                disabled={game.isComplete}
                onClick={(e) => e.currentTarget.blur()}
                onPointerDown={handleDpadPointerDown('up')}
                onPointerUp={stopDpadRepeat}
                onPointerCancel={stopDpadRepeat}
                onPointerLeave={stopDpadRepeat}
                onBlur={stopDpadRepeat}
              >
                <ArrowUp size={20} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={classNames(styles.dpadBtn, styles.dpadLeft)}
                aria-label="向左移动"
                disabled={game.isComplete}
                onClick={(e) => e.currentTarget.blur()}
                onPointerDown={handleDpadPointerDown('left')}
                onPointerUp={stopDpadRepeat}
                onPointerCancel={stopDpadRepeat}
                onPointerLeave={stopDpadRepeat}
                onBlur={stopDpadRepeat}
              >
                <ArrowLeft size={20} aria-hidden="true" />
              </button>
              <div className={styles.dpadCenter} aria-hidden="true" />
              <button
                type="button"
                className={classNames(styles.dpadBtn, styles.dpadRight)}
                aria-label="向右移动"
                disabled={game.isComplete}
                onClick={(e) => e.currentTarget.blur()}
                onPointerDown={handleDpadPointerDown('right')}
                onPointerUp={stopDpadRepeat}
                onPointerCancel={stopDpadRepeat}
                onPointerLeave={stopDpadRepeat}
                onBlur={stopDpadRepeat}
              >
                <ArrowRight size={20} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={classNames(styles.dpadBtn, styles.dpadDown)}
                aria-label="向下移动"
                disabled={game.isComplete}
                onClick={(e) => e.currentTarget.blur()}
                onPointerDown={handleDpadPointerDown('down')}
                onPointerUp={stopDpadRepeat}
                onPointerCancel={stopDpadRepeat}
                onPointerLeave={stopDpadRepeat}
                onBlur={stopDpadRepeat}
              >
                <ArrowDown size={20} aria-hidden="true" />
              </button>
            </div>

            <div className={styles.quickActionGroup}>
              <button
                type="button"
                className={styles.quickBtn}
                onClick={handleUndoClick}
                disabled={!canUndo}
                title="撤销一步 (Z / Backspace / Ctrl+Z)"
              >
                <Undo2 size={15} aria-hidden="true" />
                <span>撤销</span>
              </button>
              <button
                type="button"
                className={styles.quickBtn}
                onClick={handleResetClick}
                title="重置本关 (R)"
              >
                <RotateCcw size={15} aria-hidden="true" />
                <span>重置</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </GameModal>
  )
}
