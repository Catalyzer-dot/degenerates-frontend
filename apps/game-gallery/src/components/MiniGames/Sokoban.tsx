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
  SokobanCrateArt,
  SokobanDroneArt,
  SokobanTargetSocketArt,
  type SokobanCrateVisualState,
} from './SokobanArt'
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

type PlayerMotionKind = 'none' | 'walk' | 'push' | 'bump'

interface SokobanControllerState {
  game: SokobanState
  records: SokobanRecordsMap
  lastClear: Omit<SokobanSaveResult, 'records'> | null
  boardEpoch: number
  droneAngle: number
  motionSeq: number
  motionKind: PlayerMotionKind
  motionDir: SokobanDirection
  lockPulseSeq: number
  boxLockPulses: Record<number, number>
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

/** Default drone SVG faces down (+Y); clockwise degrees map cleanly to cardinal directions. */
const FACING_TARGET_ANGLE: Record<SokobanDirection, number> = {
  down: 0,
  left: 90,
  up: 180,
  right: -90,
}

const DIRECTION_VECTORS: Record<SokobanDirection, { x: number; y: number }> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
}

function computeShortestDroneAngle(currentAngle: number, facing: SokobanDirection): number {
  const target = FACING_TARGET_ANGLE[facing]
  const delta = ((((target - currentAngle) % 360) + 540) % 360) - 180
  return currentAngle + delta
}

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
  const initialGame = createSokobanState(0)
  return {
    game: initialGame,
    records: readSokobanRecords(),
    lastClear: null,
    boardEpoch: 0,
    droneAngle: FACING_TARGET_ANGLE[initialGame.facing],
    motionSeq: 0,
    motionKind: 'none',
    motionDir: initialGame.facing,
    lockPulseSeq: 0,
    boxLockPulses: {},
  }
}

function pruneOffTargetLockPulses(
  pulses: Record<number, number>,
  game: SokobanState
): Record<number, number> {
  let changed = false
  const next: Record<number, number> = {}
  for (const box of game.boxes) {
    const seq = pulses[box.id]
    if (seq !== undefined) {
      if (game.terrain[box.y]?.[box.x] === 'target') {
        next[box.id] = seq
      } else {
        changed = true
      }
    }
  }
  if (!changed && Object.keys(next).length === Object.keys(pulses).length) {
    return pulses
  }
  return next
}

function sokobanControllerReducer(
  prev: SokobanControllerState,
  action: SokobanAction
): SokobanControllerState {
  const nextGame = sokobanReducer(prev.game, action)

  // Blocked move (wall or immovable box) on fresh press triggers tactile wall-bump micro-shake
  if (nextGame === prev.game) {
    if (action.type === 'MOVE' && !prev.game.isComplete && !action.isRepeat) {
      return {
        ...prev,
        motionSeq: prev.motionSeq + 1,
        motionKind: 'bump',
        motionDir: action.direction,
      }
    }
    return prev
  }

  // Instant board remount on RESET / SELECT_LEVEL / NEXT_LEVEL so entities never fly across board
  if (action.type === 'RESET' || action.type === 'SELECT_LEVEL' || action.type === 'NEXT_LEVEL') {
    return {
      game: nextGame,
      records: prev.records,
      lastClear: null,
      boardEpoch: prev.boardEpoch + 1,
      droneAngle: FACING_TARGET_ANGLE[nextGame.facing],
      motionSeq: 0,
      motionKind: 'none',
      motionDir: nextGame.facing,
      lockPulseSeq: prev.lockPulseSeq,
      boxLockPulses: {},
    }
  }

  // Undo step
  if (action.type === 'UNDO') {
    return {
      ...prev,
      game: nextGame,
      droneAngle: computeShortestDroneAngle(prev.droneAngle, nextGame.facing),
      motionKind: 'none',
      motionDir: nextGame.facing,
      boxLockPulses: pruneOffTargetLockPulses(prev.boxLockPulses, nextGame),
    }
  }

  // Repeat auto-brake engaged (moves unchanged, only brake flag changed)
  if (action.type === 'MOVE' && nextGame.moves === prev.game.moves) {
    return {
      ...prev,
      game: nextGame,
    }
  }

  // Actual walk or push move
  const nextDroneAngle = computeShortestDroneAngle(prev.droneAngle, nextGame.facing)
  let nextLockPulseSeq = prev.lockPulseSeq
  let nextBoxLockPulses = pruneOffTargetLockPulses(prev.boxLockPulses, nextGame)

  if (nextGame.isPushing && nextGame.lastPushedBoxId !== null) {
    const pushedId = nextGame.lastPushedBoxId
    const prevBox = prev.game.boxes.find((b) => b.id === pushedId)
    const nextBox = nextGame.boxes.find((b) => b.id === pushedId)
    const wasOnTarget = prevBox ? prev.game.terrain[prevBox.y]?.[prevBox.x] === 'target' : false
    const nowOnTarget = nextBox ? nextGame.terrain[nextBox.y]?.[nextBox.x] === 'target' : false
    if (!wasOnTarget && nowOnTarget) {
      nextLockPulseSeq += 1
      nextBoxLockPulses = {
        ...nextBoxLockPulses,
        [pushedId]: nextLockPulseSeq,
      }
    }
  }

  const baseMoveState: SokobanControllerState = {
    ...prev,
    game: nextGame,
    droneAngle: nextDroneAngle,
    motionSeq: prev.motionSeq + 1,
    motionKind: nextGame.isPushing ? 'push' : 'walk',
    motionDir: action.type === 'MOVE' ? action.direction : nextGame.facing,
    lockPulseSeq: nextLockPulseSeq,
    boxLockPulses: nextBoxLockPulses,
  }

  if (action.type === 'MOVE' && !prev.game.isComplete && nextGame.isComplete) {
    const merged = mergeSokobanLevelRecord(
      prev.records,
      nextGame.levelIndex,
      nextGame.moves,
      nextGame.pushes
    )
    return {
      ...baseMoveState,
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

  return baseMoveState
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
  const [isExpanded, setIsExpanded] = useState(false)
  const [initialLobbyBest] = useState<number>(() => readMiniGameHighScore('sokoban') ?? 0)

  const {
    game,
    records,
    lastClear,
    boardEpoch,
    droneAngle,
    motionSeq,
    motionKind,
    motionDir,
    boxLockPulses,
  } = controller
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

  // Responsive layout modes aligned with @media (max-height: 540px) and (orientation: landscape)
  const isCompactLandscape =
    viewport.height <= 540 && viewport.width > viewport.height && viewport.width >= 480
  const isSideBySide = viewport.width >= 680 || isCompactLandscape
  const showFooterHints = !isCompactLandscape && viewport.width > 540 && viewport.height > 620

  const tileSize = useMemo(() => {
    const baseCapW = isExpanded ? 1720 : 1080
    const modalMaxW = Math.min(viewport.width - (viewport.width <= 640 ? 12 : 24), baseCapW)
    if (isCompactLandscape) {
      const rightPanelWidth = Math.min(260, Math.max(244, Math.floor(modalMaxW * 0.42)))
      const availableWidth = Math.max(150, modalMaxW - rightPanelWidth - 44)
      const availableHeight = Math.max(150, viewport.height - 96)
      return computeSokobanTileSize({
        cols: game.cols,
        rows: game.rows,
        availableWidth,
        availableHeight,
        minTileSize: 18,
        maxTileSize: 48,
      })
    }

    if (isSideBySide) {
      const sidePanelWidth = viewport.width >= 1280 ? 212 : 196
      const availableWidth = Math.max(180, modalMaxW - sidePanelWidth - 80)
      const verticalChrome = showFooterHints ? 248 : 208
      const viewportHeightBudget = isExpanded
        ? Math.floor(viewport.height * 0.96)
        : viewport.height <= 820
          ? viewport.height
          : Math.floor(viewport.height * 0.92)
      const availableHeight = Math.max(160, viewportHeightBudget - verticalChrome)
      const maxTileSize = isExpanded
        ? 96
        : viewport.width >= 1440
          ? 84
          : viewport.width >= 1024
            ? 76
            : 56
      return computeSokobanTileSize({
        cols: game.cols,
        rows: game.rows,
        availableWidth,
        availableHeight,
        minTileSize: 22,
        maxTileSize,
      })
    }

    // Portrait stacked mode: fits 320px~679px width and up to 9-column boards with zero scrollbar
    const availableWidth = Math.max(180, modalMaxW - 34)
    const verticalChrome = showFooterHints ? 392 : viewport.height <= 640 ? 330 : 352
    const availableHeight = Math.max(160, viewport.height - verticalChrome)
    return computeSokobanTileSize({
      cols: game.cols,
      rows: game.rows,
      availableWidth,
      availableHeight,
      minTileSize: 20,
      maxTileSize: 46,
    })
  }, [
    viewport.width,
    viewport.height,
    isExpanded,
    isSideBySide,
    isCompactLandscape,
    showFooterHints,
    game.cols,
    game.rows,
  ])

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

  const motionVec = DIRECTION_VECTORS[motionDir]
  const isHorizontalMotion = motionDir === 'left' || motionDir === 'right'
  const motionParity = motionSeq % 2 === 0 ? 'A' : 'B'
  const playerMotionClass =
    motionKind === 'push'
      ? styles[`dronePush${motionParity}`]
      : motionKind === 'bump'
        ? styles[`droneBump${motionParity}`]
        : motionKind === 'walk'
          ? styles[`droneWalk${motionParity}`]
          : undefined

  const playerMotionStyle = {
    '--mdx': motionVec.x,
    '--mdy': motionVec.y,
    '--push-sx': isHorizontalMotion ? 0.88 : 1.1,
    '--push-sy': isHorizontalMotion ? 1.1 : 0.88,
  } as CSSProperties

  const droneRotorStyle = {
    '--drone-angle': `${droneAngle}deg`,
  } as CSSProperties

  return (
    <GameModal
      title="推箱子"
      categoryLabel={SOKOBAN_META?.categoryLabel ?? '策略'}
      accentColor={SOKOBAN_META?.accent ?? '#14b8a6'}
      accentRgb={SOKOBAN_META?.accentRgb ?? '20, 184, 166'}
      onClose={onClose}
      maxWidth="min(94vw, 1080px)"
      compactBody
      onExpandedChange={setIsExpanded}
      hints={showFooterHints ? SOKOBAN_HINTS : undefined}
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
        data-expanded={isExpanded ? 'true' : 'false'}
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
          <div
            className={classNames(styles.stageWrap, {
              [styles.stageWrapDeadlock]: hasDeadlock,
            })}
          >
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
                      >
                        {terrainType === 'target' ? (
                          <SokobanTargetSocketArt className={styles.targetSocketSvg} />
                        ) : null}
                      </div>
                    )
                  })
                )}
              </div>

              {/* Layer 2 (z-index: 10): Dynamic translate3d entity layer (remounts on epoch change to prevent fly-across) */}
              <div key={boardEpoch} className={styles.entityLayer} aria-hidden="true">
                {game.boxes.map((box) => {
                  const onTarget = game.terrain[box.y]?.[box.x] === 'target'
                  const isDeadlocked = deadlockedSet.has(box.id)
                  const isJustPushed = game.isPushing && game.lastPushedBoxId === box.id
                  const lockPulse = boxLockPulses[box.id]
                  const crateState: SokobanCrateVisualState = isDeadlocked
                    ? 'deadlocked'
                    : onTarget
                      ? 'locked'
                      : 'normal'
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
                      <div className={styles.boxVisual}>
                        {onTarget && lockPulse !== undefined ? (
                          <span
                            key={`lock-${lockPulse}`}
                            className={styles.boxLockRing}
                            aria-hidden="true"
                          />
                        ) : null}
                        <SokobanCrateArt state={crateState} className={styles.crateSvg} />
                      </div>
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
                  <div className={styles.playerVisual}>
                    <div
                      className={classNames(styles.playerMotion, playerMotionClass)}
                      style={playerMotionStyle}
                    >
                      <div className={styles.droneRotor} style={droneRotorStyle}>
                        <SokobanDroneArt
                          isPushing={game.isPushing}
                          onTarget={playerOnTarget}
                          className={styles.droneSvg}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Non-blocking deadlock warning banner */}
            {hasDeadlock && (
              <div className={styles.deadlockBanner} role="status" aria-live="polite">
                <div className={styles.deadlockText}>
                  <AlertTriangle size={14} className={styles.deadlockIcon} aria-hidden="true" />
                  <span>箱子陷入死角，建议撤销或重置</span>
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
          </div>

          {/* Responsive Virtual D-Pad + Symmetric Flanking Tactical Undo / Reset Controls */}
          <div className={styles.controlDeck} aria-label="触控方向与快捷操作">
            <div className={styles.tacticalUndoSlot}>
              <button
                type="button"
                className={classNames(styles.tacticalBtn, {
                  [styles.tacticalBtnAlert]: hasDeadlock && canUndo,
                })}
                onClick={handleUndoClick}
                disabled={!canUndo}
                aria-label="撤销一步"
                title="撤销一步 (Z / Backspace / Ctrl+Z)"
              >
                <span className={styles.tacticalCap}>
                  <Undo2 size={17} aria-hidden="true" />
                </span>
                <span className={styles.tacticalLabel}>撤销</span>
              </button>
            </div>

            <div className={styles.dpadChassis}>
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
                  <ArrowUp size={20} className={styles.dpadArrow} aria-hidden="true" />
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
                  <ArrowLeft size={20} className={styles.dpadArrow} aria-hidden="true" />
                </button>
                <div
                  className={classNames(styles.dpadCenter, {
                    [styles.dpadCenterActive]: game.isPushing,
                    [styles.dpadCenterAlert]: hasDeadlock,
                  })}
                  aria-hidden="true"
                >
                  <span className={styles.dpadCoreLed} />
                </div>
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
                  <ArrowRight size={20} className={styles.dpadArrow} aria-hidden="true" />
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
                  <ArrowDown size={20} className={styles.dpadArrow} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className={styles.tacticalResetSlot}>
              <button
                type="button"
                className={styles.tacticalBtn}
                onClick={handleResetClick}
                aria-label="重置本关"
                title="重置本关 (R)"
              >
                <span className={styles.tacticalCap}>
                  <RotateCcw size={17} aria-hidden="true" />
                </span>
                <span className={styles.tacticalLabel}>重置</span>
              </button>
            </div>
          </div>
        </div>

        {/* Obsidian Frosted-Glass Level Completion / Final 8-Level Summary Overlay */}
        {game.isComplete && (
          <div className={styles.completeOverlay} role="dialog" aria-label="关卡结算">
            <div className={styles.completeCard}>
              <div className={styles.completeBadge}>
                {isFinalLevel ? '全关终局达成' : `第 ${currentLevelConfig.id} 关通关`}
              </div>
              <h3 className={styles.completeTitle}>
                {isFinalLevel ? '赛博仓储大师！' : `${currentLevelConfig.name} · 归位锁定`}
              </h3>

              <div className={styles.starRow} aria-label={`本次获得 ${lastClear?.stars ?? 1} 星`}>
                {[1, 2, 3].map((slot) => {
                  const earned = slot <= (lastClear?.stars ?? 1)
                  return (
                    <span
                      key={slot}
                      className={classNames(styles.starMedallion, {
                        [styles.starMedallionEarned]: earned,
                      })}
                      style={{ '--star-index': slot - 1 } as CSSProperties}
                    >
                      <Star
                        size={22}
                        className={classNames(styles.starIcon, {
                          [styles.starEarned]: earned,
                        })}
                        fill={earned ? 'currentColor' : 'none'}
                        aria-hidden="true"
                      />
                    </span>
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
                <button type="button" className={styles.secondaryBtn} onClick={handleResetClick}>
                  重玩本关
                </button>
                <button type="button" className={styles.primaryBtn} onClick={handleNextLevelClick}>
                  {isFinalLevel ? '从第 1 关重来' : '下一关 (Enter)'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </GameModal>
  )
}
