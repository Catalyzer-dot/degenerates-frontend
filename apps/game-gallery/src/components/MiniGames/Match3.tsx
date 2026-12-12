import React, { useCallback, useEffect, useId, useMemo, useReducer, useRef, useState } from 'react'
import classNames from 'classnames'
import { GameModal, type GameModalHint } from './shared/GameModal'
import {
  getMiniGameMeta,
  readMiniGameHighScore,
  writeMiniGameHighScore,
} from './shared/miniGameMeta'
import {
  GRID_COLS,
  LEVEL_CONFIGS,
  MATCH3_CONFIG,
  MAX_LEVEL,
  TOTAL_PAIRS,
  buildGrid,
  computeMatchScore,
  createInitialMatch3State,
  findConnectPath,
  findNextFocusableTileIndex,
  formatCountdown,
  gridPointToSvgPoint,
  match3Reducer,
  pathToSvgPointsAttr,
  type GridDirection,
  type SvgPoint,
} from './match3Engine'
import { getMatch3GemVisual } from './match3GemData'
import { Match3ConcealedMark, Match3GemArt, Match3GemDefs } from './Match3GemArt'
import styles from './Match3.module.scss'

interface Match3TimersBag {
  tickInterval: number | null
  effectTimeouts: Map<number, number>
  burstTimeouts: Map<number, number>
  mismatchTimeout: number | null
  hintTimeout: number | null
  toastTimeout: number | null
}

interface MatchBurstVisual {
  id: number
  startTileId: number
  endTileId: number
  tileType: string
  startSvg: SvgPoint
  endSvg: SvgPoint
  glowRgb: string
  pointsEarned: number
  combo: number
  xPct: number
  yPct: number
}

interface MismatchVisual {
  seq: number
  tileIds: readonly [number, number]
}

const MODAL_HINTS: readonly GameModalHint[] = [
  { keys: ['↑', '↓', '←', '→'], label: '移动' },
  { keys: ['Enter', 'Space'], label: '选择' },
  { keys: ['P'], label: '暂停' },
  { keys: ['R'], label: '重开' },
  { keys: ['Esc'], label: '退出' },
]

const ARROW_TO_DIRECTION: Record<string, GridDirection> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
}

const STARBURST_RAYS: readonly {
  dx: number
  dy: number
  len: number
  isAccent: boolean
}[] = [
  { dx: 0, dy: -1, len: 0.46, isAccent: false },
  { dx: 0.707, dy: -0.707, len: 0.36, isAccent: true },
  { dx: 1, dy: 0, len: 0.46, isAccent: false },
  { dx: 0.707, dy: 0.707, len: 0.36, isAccent: true },
  { dx: 0, dy: 1, len: 0.46, isAccent: false },
  { dx: -0.707, dy: 0.707, len: 0.36, isAccent: true },
  { dx: -1, dy: 0, len: 0.46, isAccent: false },
  { dx: -0.707, dy: -0.707, len: 0.36, isAccent: true },
]

const BURST_DURATION_MS = 740
const MISMATCH_DURATION_MS = 200

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

function isInteractiveButtonTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.closest('button') !== null
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export const Match3: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [state, dispatch] = useReducer(match3Reducer, undefined, () => createInitialMatch3State())
  const [storedBestScore, setStoredBestScore] = useState<number>(
    () => readMiniGameHighScore('match3') ?? 0
  )
  const [matchBursts, setMatchBursts] = useState<MatchBurstVisual[]>([])
  const [mismatchVisual, setMismatchVisual] = useState<MismatchVisual | null>(null)
  const [isExpanded, setIsExpanded] = useState(false)

  const gemIdPrefix = useId().replace(/:/g, '')

  const timersRef = useRef<Match3TimersBag>({
    tickInterval: null,
    effectTimeouts: new Map<number, number>(),
    burstTimeouts: new Map<number, number>(),
    mismatchTimeout: null,
    hintTimeout: null,
    toastTimeout: null,
  })
  const lastTickAtRef = useRef<number | null>(null)
  const tileRefs = useRef<(HTMLButtonElement | null)[]>([])
  const boardRef = useRef<HTMLDivElement | null>(null)
  const lastFocusedIndexRef = useRef<number>(0)
  const burstSeqRef = useRef<number>(1)
  const mismatchSeqRef = useRef<number>(1)

  const gameMeta = getMiniGameMeta('match3')
  const levelConfig = LEVEL_CONFIGS[state.level]
  const remainingPairs = TOTAL_PAIRS - state.matchedPairs
  const displayedBestScore = Math.max(storedBestScore, state.sessionPeakScore)
  const isBoardRevealed = state.status !== 'ready' && state.status !== 'paused'
  const isTimeUrgent =
    (state.status === 'playing' || state.status === 'paused') &&
    state.remainingTimeMs < MATCH3_CONFIG.urgentTimeThresholdMs

  const timeProgressRatio = clamp(state.remainingTimeMs / (levelConfig.timeLimitSec * 1000), 0, 1)

  const comboEnergyRatio = useMemo(() => {
    if (state.combo <= 0 || state.lastMatchPlayMs === null) return 0
    const elapsed = Math.max(0, state.activePlayMs - state.lastMatchPlayMs)
    return clamp(1 - elapsed / MATCH3_CONFIG.comboWindowMs, 0, 1)
  }, [state.combo, state.lastMatchPlayMs, state.activePlayMs])

  const hintPairSet = useMemo(
    () => (state.hintPair ? new Set<number>(state.hintPair) : null),
    [state.hintPair]
  )

  const mismatchSet = useMemo(
    () => (mismatchVisual ? new Set<number>(mismatchVisual.tileIds) : null),
    [mismatchVisual]
  )

  const dissolvingByTileId = useMemo(() => {
    const map = new Map<number, { burstId: number; tileType: string; glowRgb: string }>()
    for (const burst of matchBursts) {
      map.set(burst.startTileId, {
        burstId: burst.id,
        tileType: burst.tileType,
        glowRgb: burst.glowRgb,
      })
      map.set(burst.endTileId, {
        burstId: burst.id,
        tileType: burst.tileType,
        glowRgb: burst.glowRgb,
      })
    }
    return map
  }, [matchBursts])

  const clearAllTimers = useCallback(() => {
    const timers = timersRef.current
    if (timers.tickInterval !== null) {
      window.clearInterval(timers.tickInterval)
      timers.tickInterval = null
    }
    for (const timeoutId of timers.effectTimeouts.values()) {
      window.clearTimeout(timeoutId)
    }
    timers.effectTimeouts.clear()
    for (const timeoutId of timers.burstTimeouts.values()) {
      window.clearTimeout(timeoutId)
    }
    timers.burstTimeouts.clear()
    if (timers.mismatchTimeout !== null) {
      window.clearTimeout(timers.mismatchTimeout)
      timers.mismatchTimeout = null
    }
    if (timers.hintTimeout !== null) {
      window.clearTimeout(timers.hintTimeout)
      timers.hintTimeout = null
    }
    if (timers.toastTimeout !== null) {
      window.clearTimeout(timers.toastTimeout)
      timers.toastTimeout = null
    }
    lastTickAtRef.current = null
  }, [])

  // Cleanup all managed timers on unmount
  useEffect(() => {
    return () => {
      clearAllTimers()
    }
  }, [clearAllTimers])

  // Persist new high score in real time whenever session peak rises
  useEffect(() => {
    if (state.sessionPeakScore > 0) {
      writeMiniGameHighScore('match3', state.sessionPeakScore)
    }
  }, [state.sessionPeakScore])

  // Accurate timestamp-delta countdown & cooldown ticker (pauses cleanly when not playing)
  useEffect(() => {
    const timers = timersRef.current
    if (state.status !== 'playing') {
      if (timers.tickInterval !== null) {
        window.clearInterval(timers.tickInterval)
        timers.tickInterval = null
      }
      lastTickAtRef.current = null
      return undefined
    }

    const roundId = state.roundId
    lastTickAtRef.current = performance.now()
    timers.tickInterval = window.setInterval(() => {
      const now = performance.now()
      const previous = lastTickAtRef.current ?? now
      lastTickAtRef.current = now
      const deltaMs = Math.max(0, now - previous)
      if (deltaMs > 0) {
        dispatch({ type: 'TICK', roundId, deltaMs })
      }
    }, 50)

    return () => {
      if (timers.tickInterval !== null) {
        window.clearInterval(timers.tickInterval)
        timers.tickInterval = null
      }
      lastTickAtRef.current = null
    }
  }, [state.status, state.roundId])

  // Auto-pause on tab hidden or window blur while playing (DEV-07)
  useEffect(() => {
    if (state.status !== 'playing') return undefined

    const handleVisibilityChange = () => {
      if (document.hidden) {
        dispatch({ type: 'PAUSE' })
      }
    }
    const handleWindowBlur = () => {
      dispatch({ type: 'PAUSE' })
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('blur', handleWindowBlur)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('blur', handleWindowBlur)
    }
  }, [state.status])

  // Clear stale effect timers when switching rounds / restarting / advancing level
  useEffect(() => {
    const effectTimeouts = timersRef.current.effectTimeouts
    return () => {
      for (const timeoutId of effectTimeouts.values()) {
        window.clearTimeout(timeoutId)
      }
      effectTimeouts.clear()
    }
  }, [state.roundId])

  // Manage independent 220ms timers for each active elimination polyline (DEV-02)
  useEffect(() => {
    const effectTimeouts = timersRef.current.effectTimeouts
    const activeIds = new Set(state.activeEffects.map((effect) => effect.id))

    for (const [effectId, timeoutId] of effectTimeouts.entries()) {
      if (!activeIds.has(effectId)) {
        window.clearTimeout(timeoutId)
        effectTimeouts.delete(effectId)
      }
    }

    const roundId = state.roundId
    for (const effect of state.activeEffects) {
      if (!effectTimeouts.has(effect.id)) {
        const timeoutId = window.setTimeout(() => {
          effectTimeouts.delete(effect.id)
          dispatch({ type: 'REMOVE_EFFECT', roundId, effectId: effect.id })
        }, MATCH3_CONFIG.effectDurationMs)
        effectTimeouts.set(effect.id, timeoutId)
      }
    }
  }, [state.activeEffects, state.roundId])

  // Manage hint highlight auto-clear timer; cancels immediately when hint clears or paused/restarted (DEV-05)
  useEffect(() => {
    const timers = timersRef.current
    if (timers.hintTimeout !== null) {
      window.clearTimeout(timers.hintTimeout)
      timers.hintTimeout = null
    }

    if (state.status !== 'playing' || state.hintPair === null) {
      return undefined
    }

    const roundId = state.roundId
    const hintSequence = state.hintSequence
    timers.hintTimeout = window.setTimeout(() => {
      timers.hintTimeout = null
      dispatch({ type: 'CLEAR_HINT', roundId, hintSequence })
    }, MATCH3_CONFIG.hintDisplayMs)

    return () => {
      if (timers.hintTimeout !== null) {
        window.clearTimeout(timers.hintTimeout)
        timers.hintTimeout = null
      }
    }
  }, [state.status, state.hintPair, state.hintSequence, state.roundId])

  // Manage lightweight auto-shuffle toast auto-dismiss timer (DEV-03)
  useEffect(() => {
    const timers = timersRef.current
    if (timers.toastTimeout !== null) {
      window.clearTimeout(timers.toastTimeout)
      timers.toastTimeout = null
    }

    if (state.autoShuffleNotice === null) {
      return undefined
    }

    const roundId = state.roundId
    const toastId = state.autoShuffleNotice.id
    timers.toastTimeout = window.setTimeout(() => {
      timers.toastTimeout = null
      dispatch({ type: 'CLEAR_TOAST', roundId, toastId })
    }, MATCH3_CONFIG.toastDurationMs)

    return () => {
      if (timers.toastTimeout !== null) {
        window.clearTimeout(timers.toastTimeout)
        timers.toastTimeout = null
      }
    }
  }, [state.autoShuffleNotice, state.roundId])

  const clearTransientVisuals = useCallback(() => {
    const timers = timersRef.current
    for (const timeoutId of timers.burstTimeouts.values()) {
      window.clearTimeout(timeoutId)
    }
    timers.burstTimeouts.clear()
    if (timers.mismatchTimeout !== null) {
      window.clearTimeout(timers.mismatchTimeout)
      timers.mismatchTimeout = null
    }
    setMatchBursts([])
    setMismatchVisual(null)
  }, [])

  const handleStartGame = useCallback(() => {
    dispatch({ type: 'START_GAME' })
  }, [])

  const handleRestart = useCallback(() => {
    clearAllTimers()
    setMatchBursts([])
    setMismatchVisual(null)
    setStoredBestScore(readMiniGameHighScore('match3') ?? 0)
    lastFocusedIndexRef.current = 0
    dispatch({ type: 'RESTART' })
  }, [clearAllTimers])

  const handleNextLevel = useCallback(() => {
    clearAllTimers()
    setMatchBursts([])
    setMismatchVisual(null)
    lastFocusedIndexRef.current = 0
    dispatch({ type: 'NEXT_LEVEL' })
  }, [clearAllTimers])

  const handleTogglePause = useCallback(() => {
    dispatch({ type: 'TOGGLE_PAUSE' })
  }, [])

  const handleUseHint = useCallback(() => {
    dispatch({ type: 'USE_HINT' })
  }, [])

  const handleUseShuffle = useCallback(() => {
    clearTransientVisuals()
    dispatch({ type: 'USE_SHUFFLE' })
  }, [clearTransientVisuals])

  const handleTileClick = useCallback(
    (tileId: number) => {
      if (state.status === 'playing' && state.selectedId !== null && state.selectedId !== tileId) {
        const selectedTile = state.tiles[state.selectedId]
        const targetTile = state.tiles[tileId]

        if (selectedTile && !selectedTile.isMatched && targetTile && !targetTile.isMatched) {
          const pathResult = findConnectPath(buildGrid(state.tiles), selectedTile, targetTile)

          if (!pathResult) {
            const timers = timersRef.current
            if (timers.mismatchTimeout !== null) {
              window.clearTimeout(timers.mismatchTimeout)
            }
            const seq = mismatchSeqRef.current
            mismatchSeqRef.current += 1
            setMismatchVisual({ seq, tileIds: [selectedTile.id, targetTile.id] })
            timers.mismatchTimeout = window.setTimeout(() => {
              timers.mismatchTimeout = null
              setMismatchVisual((prev) => (prev && prev.seq === seq ? null : prev))
            }, MISMATCH_DURATION_MS)
          } else {
            const isWithinComboWindow =
              state.lastMatchPlayMs !== null &&
              state.activePlayMs - state.lastMatchPlayMs <= MATCH3_CONFIG.comboWindowMs
            const nextCombo = isWithinComboWindow
              ? Math.min(MATCH3_CONFIG.maxCombo, state.combo + 1)
              : 1
            const pointsEarned = computeMatchScore(nextCombo, pathResult.turns)
            const startSvg = gridPointToSvgPoint(selectedTile)
            const endSvg = gridPointToSvgPoint(targetTile)
            const rawMidXPct = ((startSvg.x + endSvg.x) / 2 / MATCH3_CONFIG.svgViewBoxWidth) * 100
            const rawMidYPct = ((startSvg.y + endSvg.y) / 2 / MATCH3_CONFIG.svgViewBoxHeight) * 100
            const burstId = burstSeqRef.current
            burstSeqRef.current += 1
            const gemVisual = getMatch3GemVisual(selectedTile.type)

            const burst: MatchBurstVisual = {
              id: burstId,
              startTileId: selectedTile.id,
              endTileId: targetTile.id,
              tileType: selectedTile.type,
              startSvg,
              endSvg,
              glowRgb: gemVisual.glowRgb,
              pointsEarned,
              combo: nextCombo,
              xPct: clamp(rawMidXPct, 14, 86),
              yPct: clamp(rawMidYPct, 16, 84),
            }

            setMatchBursts((prev) => [...prev, burst])
            const timeoutId = window.setTimeout(() => {
              timersRef.current.burstTimeouts.delete(burstId)
              setMatchBursts((prev) => prev.filter((item) => item.id !== burstId))
            }, BURST_DURATION_MS)
            timersRef.current.burstTimeouts.set(burstId, timeoutId)
          }
        }
      }

      dispatch({ type: 'SELECT_TILE', tileId })
    },
    [
      state.status,
      state.selectedId,
      state.tiles,
      state.lastMatchPlayMs,
      state.activePlayMs,
      state.combo,
    ]
  )

  const handleTileKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
      const direction = ARROW_TO_DIRECTION[event.key]
      if (!direction) return
      event.preventDefault()

      const nextIndex = findNextFocusableTileIndex(state.tiles, index, direction)
      if (nextIndex !== null) {
        lastFocusedIndexRef.current = nextIndex
        tileRefs.current[nextIndex]?.focus()
      }
    },
    [state.tiles]
  )

  // Global keyboard shortcuts: P / Space pause, Enter/Space start, R restart, arrow focus recovery
  useEffect(() => {
    const handleWindowKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (isEditableElement(event.target)) return

      const isButtonFocused = isInteractiveButtonTarget(event.target)

      if (event.key === 'r' || event.key === 'R') {
        if (event.repeat) return
        event.preventDefault()
        handleRestart()
        return
      }

      if (event.key === 'p' || event.key === 'P') {
        if (event.repeat) return
        if (state.status === 'playing' || state.status === 'paused') {
          event.preventDefault()
          handleTogglePause()
        }
        return
      }

      if (event.key === ' ' || event.code === 'Space') {
        if (event.repeat) return
        if (state.status === 'ready' && !isButtonFocused) {
          event.preventDefault()
          handleStartGame()
          return
        }
        if ((state.status === 'playing' || state.status === 'paused') && !isButtonFocused) {
          event.preventDefault()
          handleTogglePause()
        }
        return
      }

      if (event.key === 'Enter' && !isButtonFocused) {
        if (event.repeat) return
        if (state.status === 'ready') {
          event.preventDefault()
          handleStartGame()
          return
        }
        if (state.status === 'level_cleared') {
          event.preventDefault()
          handleNextLevel()
        }
        return
      }

      const direction = ARROW_TO_DIRECTION[event.key]
      if (!direction || state.status !== 'playing') return

      const active = document.activeElement
      const isLooseFocus =
        active === null || active === document.body || active === boardRef.current
      if (!isLooseFocus) return

      event.preventDefault()
      const anchor = lastFocusedIndexRef.current
      const anchorTile = state.tiles[anchor]
      const targetIndex =
        anchorTile && !anchorTile.isMatched
          ? anchor
          : findNextFocusableTileIndex(state.tiles, anchor, direction)

      if (targetIndex !== null) {
        lastFocusedIndexRef.current = targetIndex
        tileRefs.current[targetIndex]?.focus()
      }
    }

    window.addEventListener('keydown', handleWindowKeyDown)
    return () => window.removeEventListener('keydown', handleWindowKeyDown)
  }, [
    state.status,
    state.tiles,
    handleRestart,
    handleTogglePause,
    handleStartGame,
    handleNextLevel,
  ])

  const hintCooldownSec = Math.ceil(state.hintCooldownMs / 1000)
  const shuffleCooldownSec = Math.ceil(state.shuffleCooldownMs / 1000)
  const canUseHint = state.status === 'playing' && state.hintsLeft > 0 && state.hintCooldownMs <= 0
  const canUseShuffle =
    state.status === 'playing' && state.shufflesLeft > 0 && state.shuffleCooldownMs <= 0
  const canTogglePause = state.status === 'playing' || state.status === 'paused'
  const isComboHot = state.status === 'playing' && state.combo >= 2 && comboEnergyRatio > 0
  const isComboCharging = state.status === 'playing' && state.combo === 1 && comboEnergyRatio > 0

  return (
    <GameModal
      title="连连看"
      categoryLabel={gameMeta?.categoryLabel ?? '益智'}
      accentColor={gameMeta?.accent ?? '#ec4899'}
      accentRgb={gameMeta?.accentRgb ?? '236, 72, 153'}
      onClose={onClose}
      maxWidth="min(92vw, 960px)"
      compactBody
      onExpandedChange={setIsExpanded}
      hints={MODAL_HINTS}
      headerActions={
        <div className={styles.headerActionGroup}>
          <button
            type="button"
            onClick={handleTogglePause}
            disabled={!canTogglePause}
            className={styles.headerActionBtn}
            title={
              canTogglePause
                ? state.status === 'paused'
                  ? '继续游戏 (P)'
                  : '暂停游戏 (P)'
                : '对局进行中可暂停 (P)'
            }
          >
            {state.status === 'paused' ? '继续' : '暂停'}
          </button>
          <button
            type="button"
            onClick={handleRestart}
            className={styles.headerActionBtn}
            title="重新开始 (R)"
          >
            重开
          </button>
        </div>
      }
    >
      <div className={styles.container} data-expanded={isExpanded ? 'true' : 'false'}>
        <Match3GemDefs idPrefix={gemIdPrefix} />

        <div className={styles.hudBar} aria-live="polite">
          <div className={styles.hudItem}>
            <span className={styles.hudLabel}>关卡</span>
            <span className={styles.hudValue}>
              {state.level}/{MAX_LEVEL}
              <span className={styles.hudSub}>· {levelConfig.typeCount}种</span>
            </span>
          </div>

          <div className={styles.hudItem}>
            <span className={styles.hudLabel}>剩余对数</span>
            <span className={styles.hudValue}>
              {remainingPairs}/{TOTAL_PAIRS} 对
            </span>
          </div>

          <div
            className={classNames(styles.hudItem, {
              [styles.timerUrgent]: isTimeUrgent,
            })}
            data-urgent={isTimeUrgent ? 'true' : undefined}
          >
            <span className={styles.hudLabel}>剩余时间</span>
            <span className={styles.hudValue}>{formatCountdown(state.remainingTimeMs)}</span>
          </div>

          <div className={styles.hudItem}>
            <span className={styles.hudLabel}>
              得分
              <span
                className={classNames(styles.comboBadge, {
                  [styles.comboBadgeActive]: state.combo >= 2,
                })}
                aria-hidden={state.combo < 2}
              >
                ×{Math.max(1, state.combo)}
              </span>
            </span>
            <span className={styles.hudValue}>
              {state.score}
              <span className={styles.hudSub}>/ 最高 {displayedBestScore}</span>
            </span>
          </div>
        </div>

        <div
          className={classNames(styles.timeProgressTrack, {
            [styles.timeProgressUrgent]: isTimeUrgent,
          })}
          role="progressbar"
          aria-label="关卡倒计时进度"
          aria-valuemin={0}
          aria-valuemax={levelConfig.timeLimitSec}
          aria-valuenow={Math.ceil(state.remainingTimeMs / 1000)}
        >
          <div
            className={styles.timeProgressFill}
            style={{ transform: `scaleX(${timeProgressRatio})` }}
          />
        </div>

        <div className={styles.toolBar}>
          <div className={styles.toolButtons}>
            <button
              type="button"
              onClick={handleUseHint}
              disabled={!canUseHint}
              className={styles.toolBtn}
              title={`查找一对可消除图案，扣 ${MATCH3_CONFIG.hintScoreCost} 分，冷却 ${MATCH3_CONFIG.hintCooldownMs / 1000}s`}
            >
              <span>提示</span>
              <span className={styles.toolMeta}>
                {hintCooldownSec > 0 ? `${hintCooldownSec}s` : `${state.hintsLeft}次 · -50分`}
              </span>
            </button>

            <button
              type="button"
              onClick={handleUseShuffle}
              disabled={!canUseShuffle}
              className={styles.toolBtn}
              title={`重排剩余棋子，扣 ${MATCH3_CONFIG.shuffleScoreCost} 分，冷却 ${MATCH3_CONFIG.shuffleCooldownMs / 1000}s`}
            >
              <span>洗牌</span>
              <span className={styles.toolMeta}>
                {shuffleCooldownSec > 0
                  ? `${shuffleCooldownSec}s`
                  : `${state.shufflesLeft}次 · -80分`}
              </span>
            </button>
          </div>

          <div
            className={classNames(styles.comboMeter, {
              [styles.comboMeterHot]: isComboHot,
              [styles.comboMeterCharging]: isComboCharging,
            })}
          >
            <div className={styles.comboMeterHeader}>
              <span className={styles.comboMeterLabel}>
                {isComboHot
                  ? `连击 ×${state.combo}`
                  : isComboCharging
                    ? '连消充能'
                    : `已消 ${state.matchedPairs}/${TOTAL_PAIRS}`}
              </span>
              <span className={styles.comboMeterBonus}>+1.5s</span>
            </div>
            <div className={styles.comboTrack} aria-hidden="true">
              <div
                className={styles.comboFill}
                style={{
                  transform: `scaleX(${state.status === 'playing' ? comboEnergyRatio : 0})`,
                }}
              />
            </div>
          </div>
        </div>

        <div className={styles.boardFrame}>
          <div className={styles.boardStage} data-status={state.status} data-level={state.level}>
            <div
              ref={boardRef}
              className={styles.grid}
              role="grid"
              aria-label={`连连看棋盘，第 ${state.level} 关，${GRID_COLS} 列 8 行，剩余 ${remainingPairs} 对`}
            >
              {state.tiles.map((tile, index) => {
                const isSelected = isBoardRevealed && state.selectedId === tile.id
                const isHinted =
                  state.status === 'playing' && hintPairSet !== null && hintPairSet.has(tile.id)
                const isMismatch =
                  state.status === 'playing' && mismatchSet !== null && mismatchSet.has(tile.id)
                const isConcealed = !tile.isMatched && !isBoardRevealed
                const dissolving = tile.isMatched ? dissolvingByTileId.get(tile.id) : undefined
                const gemVisual = getMatch3GemVisual(tile.type)
                const rowNum = tile.row + 1
                const colNum = tile.col + 1

                let ariaLabel: string
                if (tile.isMatched) {
                  ariaLabel = `第 ${rowNum} 行第 ${colNum} 列，已消除`
                } else if (state.status === 'ready') {
                  ariaLabel = `第 ${rowNum} 行第 ${colNum} 列棋子，待开始`
                } else if (state.status === 'paused') {
                  ariaLabel = `第 ${rowNum} 行第 ${colNum} 列棋子，已暂停隐藏`
                } else {
                  const flags = [isSelected ? '已选中' : '', isHinted ? '提示配对' : '']
                    .filter(Boolean)
                    .join('，')
                  ariaLabel = flags
                    ? `第 ${rowNum} 行第 ${colNum} 列，${tile.label}，${flags}`
                    : `第 ${rowNum} 行第 ${colNum} 列，${tile.label}`
                }

                const tileStyle =
                  !tile.isMatched && isBoardRevealed
                    ? ({ '--gem-rgb': gemVisual.glowRgb } as React.CSSProperties)
                    : dissolving
                      ? ({ '--gem-rgb': dissolving.glowRgb } as React.CSSProperties)
                      : undefined

                return (
                  <button
                    key={`${state.roundId}-${tile.id}`}
                    ref={(el) => {
                      tileRefs.current[index] = el
                    }}
                    type="button"
                    style={tileStyle}
                    className={classNames(styles.tile, {
                      [styles.tileMatched]: tile.isMatched,
                      [styles.tileSelected]: isSelected,
                      [styles.tileHinted]: isHinted,
                      [styles.tileMismatch]: isMismatch,
                      [styles.tileConcealed]: isConcealed,
                    })}
                    data-row={tile.row}
                    data-col={tile.col}
                    data-tile-type={isBoardRevealed && !tile.isMatched ? tile.type : undefined}
                    aria-label={ariaLabel}
                    aria-pressed={isSelected}
                    disabled={tile.isMatched || state.status !== 'playing'}
                    onFocus={() => {
                      lastFocusedIndexRef.current = index
                    }}
                    onClick={() => handleTileClick(tile.id)}
                    onKeyDown={(e) => handleTileKeyDown(e, index)}
                  >
                    <span className={styles.tileFace}>
                      {!tile.isMatched ? (
                        isBoardRevealed ? (
                          <span className={styles.tileSymbol} aria-hidden="true">
                            <Match3GemArt
                              type={tile.type}
                              idPrefix={gemIdPrefix}
                              className={styles.gemSvg}
                            />
                          </span>
                        ) : (
                          <span className={styles.tileHiddenMark} aria-hidden="true">
                            <Match3ConcealedMark className={styles.concealedSvg} />
                          </span>
                        )
                      ) : dissolving ? (
                        <span
                          key={dissolving.burstId}
                          className={styles.tileDissolveGhost}
                          aria-hidden="true"
                        >
                          <Match3GemArt
                            type={dissolving.tileType}
                            idPrefix={gemIdPrefix}
                            className={styles.gemSvg}
                          />
                        </span>
                      ) : null}
                    </span>
                  </button>
                )
              })}
            </div>

            <svg
              className={styles.pathOverlay}
              viewBox={`0 0 ${MATCH3_CONFIG.svgViewBoxWidth} ${MATCH3_CONFIG.svgViewBoxHeight}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {state.status === 'playing' && state.hintPath && state.hintPath.length > 1 && (
                <g className={styles.hintPathGroup}>
                  <polyline
                    className={styles.hintPolylineGlow}
                    points={pathToSvgPointsAttr(state.hintPath)}
                    pathLength={1}
                    vectorEffect="non-scaling-stroke"
                  />
                  <polyline
                    className={styles.hintPolyline}
                    points={pathToSvgPointsAttr(state.hintPath)}
                    pathLength={1}
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              )}

              {state.activeEffects.map((effect) => {
                const pts = pathToSvgPointsAttr(effect.path)
                const corners = effect.path.slice(1, -1).map((pt) => gridPointToSvgPoint(pt))
                const isHighCombo = effect.combo >= 3
                return (
                  <g
                    key={effect.id}
                    className={classNames(styles.beamGroup, {
                      [styles.beamGroupHighCombo]: isHighCombo,
                    })}
                    data-turns={effect.turns}
                  >
                    <polyline
                      className={styles.matchPolylineOuter}
                      points={pts}
                      pathLength={1}
                      vectorEffect="non-scaling-stroke"
                    />
                    <polyline
                      className={styles.matchPolylineGlow}
                      points={pts}
                      pathLength={1}
                      vectorEffect="non-scaling-stroke"
                    />
                    <polyline
                      className={styles.matchPolyline}
                      data-turns={effect.turns}
                      points={pts}
                      pathLength={1}
                      vectorEffect="non-scaling-stroke"
                    />
                    {corners.map((corner, idx) => (
                      <circle
                        key={`${effect.id}-c-${idx}`}
                        cx={corner.x}
                        cy={corner.y}
                        r="0.11"
                        className={styles.beamCornerNode}
                      />
                    ))}
                  </g>
                )
              })}

              {matchBursts.map((burst) =>
                [burst.startSvg, burst.endSvg].map((pt, endpointIdx) => (
                  <g
                    key={`${burst.id}-ep-${endpointIdx}`}
                    transform={`translate(${pt.x} ${pt.y})`}
                    style={{ '--burst-rgb': burst.glowRgb } as React.CSSProperties}
                  >
                    <g className={styles.starburstNode}>
                      <circle cx="0" cy="0" r="0.34" className={styles.starburstRing} />
                      <circle cx="0" cy="0" r="0.2" className={styles.starburstFlash} />
                      {STARBURST_RAYS.map((ray, rayIdx) => (
                        <line
                          key={rayIdx}
                          x1={ray.dx * 0.14}
                          y1={ray.dy * 0.14}
                          x2={ray.dx * ray.len}
                          y2={ray.dy * ray.len}
                          className={
                            ray.isAccent ? styles.starburstRayAccent : styles.starburstRayCore
                          }
                          vectorEffect="non-scaling-stroke"
                        />
                      ))}
                    </g>
                  </g>
                ))
              )}
            </svg>

            <div className={styles.scorePopLayer} aria-hidden="true">
              {matchBursts.map((burst) => (
                <div
                  key={burst.id}
                  className={classNames(styles.scorePop, {
                    [styles.scorePopCombo]: burst.combo >= 2,
                    [styles.scorePopHyper]: burst.combo >= 4,
                  })}
                  style={{
                    left: `${burst.xPct}%`,
                    top: `${burst.yPct}%`,
                  }}
                >
                  <span>+{burst.pointsEarned}</span>
                  {burst.combo >= 2 && (
                    <span className={styles.scorePopMultiplier}>· ×{burst.combo}!</span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {state.autoShuffleNotice && state.status === 'playing' && (
            <div className={styles.toastNotice} role="status" aria-live="polite">
              {state.autoShuffleNotice.message}
            </div>
          )}

          {state.status === 'ready' && (
            <div className={styles.boardOverlay} role="region" aria-label="准备开始">
              <div className={styles.overlayCard}>
                <span className={styles.overlayBadge}>LUMINOUS GEM LINK</span>
                <h3 className={styles.overlayTitle}>连连看 · 3 关挑战</h3>
                <p className={styles.overlayText}>
                  8×10 棋盘共 {TOTAL_PAIRS} 对宝石，连线最多允许 2 次拐弯（可经外围跑道绕行）
                </p>
                <p className={styles.overlaySubText}>
                  每对消除奖励 +1.5 秒 · 3.2 秒内连消叠加最高 ×5 连击 · 死局自动无损重排
                </p>
                <div className={styles.overlayActions}>
                  <button
                    type="button"
                    onClick={handleStartGame}
                    className={styles.primaryActionBtn}
                  >
                    开始游戏
                  </button>
                </div>
              </div>
            </div>
          )}

          {state.status === 'paused' && (
            <div className={styles.boardOverlay} role="region" aria-label="游戏已暂停">
              <div className={styles.overlayCard}>
                <span className={styles.overlayBadge}>PAUSED</span>
                <h3 className={styles.overlayTitle}>游戏已暂停</h3>
                <p className={styles.overlayText}>棋盘图案已隐藏，倒计时与连击窗口已冻结</p>
                <div className={styles.overlayActions}>
                  <button
                    type="button"
                    onClick={handleTogglePause}
                    className={styles.primaryActionBtn}
                  >
                    继续游戏
                  </button>
                  <button
                    type="button"
                    onClick={handleRestart}
                    className={styles.secondaryActionBtn}
                  >
                    重新开始
                  </button>
                </div>
              </div>
            </div>
          )}

          {state.status === 'level_cleared' && (
            <div
              className={styles.boardOverlay}
              role="region"
              aria-label="关卡通过"
              aria-live="assertive"
            >
              <div className={styles.overlayCard}>
                <span className={styles.overlayBadge}>STAGE CLEAR</span>
                <h3 className={styles.overlayTitle}>第 {state.level} 关清空！</h3>
                <div className={styles.summaryGrid}>
                  <div className={styles.summaryCell}>
                    <span className={styles.summaryLabel}>通关奖励</span>
                    <span className={styles.summaryValue}>+{state.levelClearBonus}</span>
                  </div>
                  <div className={styles.summaryCell}>
                    <span className={styles.summaryLabel}>当前总分</span>
                    <span className={styles.summaryValue}>{state.score}</span>
                  </div>
                  <div className={styles.summaryCell}>
                    <span className={styles.summaryLabel}>剩余时间</span>
                    <span className={styles.summaryValue}>
                      {formatCountdown(state.remainingTimeMs)}
                    </span>
                  </div>
                  <div className={styles.summaryCell}>
                    <span className={styles.summaryLabel}>最高连击</span>
                    <span className={styles.summaryValue}>×{Math.max(1, state.maxCombo)}</span>
                  </div>
                </div>
                <p className={styles.overlaySubText}>
                  下一关将提升至 {LEVEL_CONFIGS[(state.level + 1) as 2 | 3].typeCount} 种宝石图案
                </p>
                <div className={styles.overlayActions}>
                  <button
                    type="button"
                    onClick={handleNextLevel}
                    className={styles.primaryActionBtn}
                  >
                    进入第 {state.level + 1} 关
                  </button>
                  <button
                    type="button"
                    onClick={handleRestart}
                    className={styles.secondaryActionBtn}
                  >
                    重新开始
                  </button>
                </div>
              </div>
            </div>
          )}

          {state.status === 'won' && (
            <div
              className={styles.boardOverlay}
              role="region"
              aria-label="全部通关"
              aria-live="assertive"
            >
              <div className={styles.overlayCard}>
                <span className={styles.overlayBadge}>VICTORY</span>
                <h3 className={styles.overlayTitle}>恭喜全部通关！</h3>
                <div className={styles.summaryGrid}>
                  <div className={styles.summaryCell}>
                    <span className={styles.summaryLabel}>最终总分</span>
                    <span className={styles.summaryValue}>{state.score}</span>
                  </div>
                  <div className={styles.summaryCell}>
                    <span className={styles.summaryLabel}>历史最高</span>
                    <span className={styles.summaryValue}>{displayedBestScore}</span>
                  </div>
                  <div className={styles.summaryCell}>
                    <span className={styles.summaryLabel}>通关奖励</span>
                    <span className={styles.summaryValue}>+{state.levelClearBonus}</span>
                  </div>
                  <div className={styles.summaryCell}>
                    <span className={styles.summaryLabel}>最高连击</span>
                    <span className={styles.summaryValue}>×{Math.max(1, state.maxCombo)}</span>
                  </div>
                </div>
                <div className={styles.overlayActions}>
                  <button type="button" onClick={handleRestart} className={styles.primaryActionBtn}>
                    再玩一次
                  </button>
                  <button type="button" onClick={onClose} className={styles.secondaryActionBtn}>
                    返回大厅
                  </button>
                </div>
              </div>
            </div>
          )}

          {state.status === 'lost' && (
            <div
              className={styles.boardOverlay}
              role="region"
              aria-label="时间耗尽"
              aria-live="assertive"
            >
              <div className={styles.overlayCard}>
                <span className={classNames(styles.overlayBadge, styles.overlayBadgeDanger)}>
                  TIME UP
                </span>
                <h3 className={styles.overlayTitle}>时间耗尽</h3>
                <div className={styles.summaryGrid}>
                  <div className={styles.summaryCell}>
                    <span className={styles.summaryLabel}>本关进度</span>
                    <span className={styles.summaryValue}>
                      已消 {state.matchedPairs}/{TOTAL_PAIRS} 对
                    </span>
                  </div>
                  <div className={styles.summaryCell}>
                    <span className={styles.summaryLabel}>当前总分</span>
                    <span className={styles.summaryValue}>{state.score}</span>
                  </div>
                  <div className={styles.summaryCell}>
                    <span className={styles.summaryLabel}>到达关卡</span>
                    <span className={styles.summaryValue}>
                      第 {state.level}/{MAX_LEVEL} 关
                    </span>
                  </div>
                  <div className={styles.summaryCell}>
                    <span className={styles.summaryLabel}>历史最高</span>
                    <span className={styles.summaryValue}>{displayedBestScore}</span>
                  </div>
                </div>
                <div className={styles.overlayActions}>
                  <button type="button" onClick={handleRestart} className={styles.primaryActionBtn}>
                    重新开始
                  </button>
                  <button type="button" onClick={onClose} className={styles.secondaryActionBtn}>
                    返回大厅
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </GameModal>
  )
}
