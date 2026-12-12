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
import { GameModal, type GameModalHint } from './shared/GameModal'
import { getMiniGameMeta, writeMiniGameHighScore } from './shared/miniGameMeta'
import {
  MEMORY_DIFFICULTIES,
  MEMORY_DIFFICULTY_LIST,
  MEMORY_TIMINGS,
  createInitialMemoryState,
  findNextFocusableCardIndex,
  formatDuration,
  memoryGameReducer,
  readMemoryRecords,
  saveMemoryRecord,
  type GridDirection,
  type MemoryDifficulty,
  type MemoryRecordsByDifficulty,
  type RecordUpdateResult,
} from './memoryGameEngine'
import { MemoryCardBackArt, MemoryCardEmblem, VictoryStarIcon } from './MemoryCardArt'
import { getCardArtTheme } from './memoryCardTheme'
import styles from './MemoryGame.module.scss'

interface TimersBag {
  matchTimeout: number | null
  mismatchTimeout: number | null
  winTimeout: number | null
  closingTimeouts: Map<number, number>
  stopwatchInterval: number | null
}

interface StopwatchState {
  accumulatedMs: number
  startedAt: number | null
}

interface WinBadges {
  isNewBestScore: boolean
  isNewBestMoves: boolean
  isNewBestTime: boolean
}

const MODAL_HINTS: readonly GameModalHint[] = [
  { keys: ['↑', '↓', '←', '→'], label: '移动光标' },
  { keys: ['Enter', 'Space'], label: '翻牌' },
  { keys: ['R'], label: '重开' },
  { keys: ['Esc'], label: '退出' },
]

const ARROW_TO_DIRECTION: Record<string, GridDirection> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
}

const DIFFICULTY_BASE_MAX_WIDTH: Record<MemoryDifficulty, string> = {
  easy: '720px',
  normal: '680px',
  hard: '660px',
}

const DIFFICULTY_EXPANDED_MAX_WIDTH: Record<MemoryDifficulty, string> = {
  easy: '860px',
  normal: '800px',
  hard: '780px',
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

const MemoryGame: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [state, dispatch] = useReducer(memoryGameReducer, 'normal', createInitialMemoryState)
  const [records, setRecords] = useState<MemoryRecordsByDifficulty>(() => readMemoryRecords())
  const [displayElapsedSec, setDisplayElapsedSec] = useState(0)
  const [winBadges, setWinBadges] = useState<WinBadges | null>(null)
  const [isExpanded, setIsExpanded] = useState(false)

  const timersRef = useRef<TimersBag>({
    matchTimeout: null,
    mismatchTimeout: null,
    winTimeout: null,
    closingTimeouts: new Map<number, number>(),
    stopwatchInterval: null,
  })
  const stopwatchRef = useRef<StopwatchState>({
    accumulatedMs: 0,
    startedAt: null,
  })
  const recordedRoundIdRef = useRef<number | null>(null)
  const pendingWinRecordRef = useRef<RecordUpdateResult | null>(null)
  const cardRefs = useRef<(HTMLButtonElement | null)[]>([])
  const boardRef = useRef<HTMLDivElement | null>(null)
  const lastFocusedIndexRef = useRef<number>(0)

  const difficultyConfig = MEMORY_DIFFICULTIES[state.difficulty]
  const currentBest = records[state.difficulty] ?? null
  const gameMeta = getMiniGameMeta('memory')

  const closingSet = useMemo(() => new Set(state.closingIds), [state.closingIds])
  const selectedSet = useMemo(() => new Set(state.selectedIds), [state.selectedIds])

  const readElapsedMs = useCallback(() => {
    const sw = stopwatchRef.current
    if (sw.startedAt === null) {
      return sw.accumulatedMs
    }
    return sw.accumulatedMs + Math.max(0, performance.now() - sw.startedAt)
  }, [])

  const clearAllTimers = useCallback(() => {
    const timers = timersRef.current
    if (timers.matchTimeout !== null) {
      window.clearTimeout(timers.matchTimeout)
      timers.matchTimeout = null
    }
    if (timers.mismatchTimeout !== null) {
      window.clearTimeout(timers.mismatchTimeout)
      timers.mismatchTimeout = null
    }
    if (timers.winTimeout !== null) {
      window.clearTimeout(timers.winTimeout)
      timers.winTimeout = null
    }
    for (const timeoutId of timers.closingTimeouts.values()) {
      window.clearTimeout(timeoutId)
    }
    timers.closingTimeouts.clear()
    if (timers.stopwatchInterval !== null) {
      window.clearInterval(timers.stopwatchInterval)
      timers.stopwatchInterval = null
    }
  }, [])

  const resetStopwatch = useCallback(() => {
    stopwatchRef.current = {
      accumulatedMs: 0,
      startedAt: null,
    }
    setDisplayElapsedSec(0)
  }, [])

  // Cleanup all timers on unmount
  useEffect(() => {
    return () => {
      clearAllTimers()
    }
  }, [clearAllTimers])

  // Manage 220ms match resolve & 820ms mismatch auto-flip-back timers
  useEffect(() => {
    const timers = timersRef.current

    if (state.phase === 'resolving_match') {
      const roundId = state.roundId
      timers.matchTimeout = window.setTimeout(() => {
        timers.matchTimeout = null
        dispatch({ type: 'RESOLVE_MATCH', roundId })
      }, MEMORY_TIMINGS.matchResolveMs)

      return () => {
        if (timers.matchTimeout !== null) {
          window.clearTimeout(timers.matchTimeout)
          timers.matchTimeout = null
        }
      }
    }

    if (state.phase === 'resolving_mismatch') {
      const roundId = state.roundId
      timers.mismatchTimeout = window.setTimeout(() => {
        timers.mismatchTimeout = null
        dispatch({ type: 'RESOLVE_MISMATCH', roundId })
      }, MEMORY_TIMINGS.mismatchFlipBackMs)

      return () => {
        if (timers.mismatchTimeout !== null) {
          window.clearTimeout(timers.mismatchTimeout)
          timers.mismatchTimeout = null
        }
      }
    }

    return undefined
  }, [state.phase, state.roundId])

  // Manage 340ms flip-back symbol unmount timers for closing cards (DEV-07)
  useEffect(() => {
    const closingTimeouts = timersRef.current.closingTimeouts
    const activeClosing = new Set(state.closingIds)

    // Cancel timers for cards that are no longer closing (e.g. re-flipped or restarted)
    for (const [cardId, timeoutId] of closingTimeouts.entries()) {
      if (!activeClosing.has(cardId)) {
        window.clearTimeout(timeoutId)
        closingTimeouts.delete(cardId)
      }
    }

    // Schedule unmount timer for newly closing cards
    const roundId = state.roundId
    for (const cardId of state.closingIds) {
      if (!closingTimeouts.has(cardId)) {
        const timeoutId = window.setTimeout(() => {
          closingTimeouts.delete(cardId)
          dispatch({ type: 'CLEAR_CLOSING', roundId, cardIds: [cardId] })
        }, MEMORY_TIMINGS.flipTransitionMs)
        closingTimeouts.set(cardId, timeoutId)
      }
    }
  }, [state.closingIds, state.roundId])

  // Manage stopwatch with visibilitychange pause so background tabs don't inflate time (DEV-08)
  const isTimerRunning =
    state.phase === 'playing' ||
    state.phase === 'resolving_match' ||
    state.phase === 'resolving_mismatch'

  useEffect(() => {
    const timers = timersRef.current
    if (!isTimerRunning) {
      const sw = stopwatchRef.current
      if (sw.startedAt !== null) {
        sw.accumulatedMs += Math.max(0, performance.now() - sw.startedAt)
        sw.startedAt = null
      }
      if (timers.stopwatchInterval !== null) {
        window.clearInterval(timers.stopwatchInterval)
        timers.stopwatchInterval = null
      }
      return undefined
    }

    if (!document.hidden && stopwatchRef.current.startedAt === null) {
      stopwatchRef.current.startedAt = performance.now()
    }

    const handleVisibilityChange = () => {
      const sw = stopwatchRef.current
      if (document.hidden) {
        if (sw.startedAt !== null) {
          sw.accumulatedMs += Math.max(0, performance.now() - sw.startedAt)
          sw.startedAt = null
        }
      } else if (sw.startedAt === null) {
        sw.startedAt = performance.now()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    timers.stopwatchInterval = window.setInterval(() => {
      const sec = Math.floor(readElapsedMs() / 1000)
      setDisplayElapsedSec((prev) => (prev === sec ? prev : sec))
    }, 200)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      if (timers.stopwatchInterval !== null) {
        window.clearInterval(timers.stopwatchInterval)
        timers.stopwatchInterval = null
      }
    }
  }, [isTimerRunning, readElapsedMs])

  // Immediately persist score/record on last pair match, then reveal win overlay after 500ms buffer (DEV-08 & DEV-10)
  useEffect(() => {
    if (state.phase !== 'won_pending' || !state.finalScore) {
      return undefined
    }

    const roundId = state.roundId
    if (recordedRoundIdRef.current !== roundId) {
      recordedRoundIdRef.current = roundId
      writeMiniGameHighScore('memory', state.finalScore.totalScore)
      pendingWinRecordRef.current = saveMemoryRecord(state.difficulty, {
        moves: state.moves,
        elapsedSec: state.finalScore.elapsedSec,
        stars: state.finalScore.stars,
        totalScore: state.finalScore.totalScore,
      })
    }

    const timers = timersRef.current
    timers.winTimeout = window.setTimeout(() => {
      timers.winTimeout = null
      const pending = pendingWinRecordRef.current
      if (pending) {
        setRecords(pending.records)
        setWinBadges({
          isNewBestScore: pending.isNewBestScore,
          isNewBestMoves: pending.isNewBestMoves,
          isNewBestTime: pending.isNewBestTime,
        })
      }
      dispatch({ type: 'SHOW_WIN_MODAL', roundId })
    }, MEMORY_TIMINGS.winModalDelayMs)

    return () => {
      if (timers.winTimeout !== null) {
        window.clearTimeout(timers.winTimeout)
        timers.winTimeout = null
      }
    }
  }, [state.phase, state.roundId, state.difficulty, state.moves, state.finalScore])

  const handleRestart = useCallback(() => {
    clearAllTimers()
    resetStopwatch()
    pendingWinRecordRef.current = null
    setWinBadges(null)
    setRecords(readMemoryRecords())
    lastFocusedIndexRef.current = 0
    dispatch({ type: 'RESTART' })
  }, [clearAllTimers, resetStopwatch])

  const handleDifficultyChange = useCallback(
    (nextDifficulty: MemoryDifficulty) => {
      if (nextDifficulty === state.difficulty) return
      clearAllTimers()
      resetStopwatch()
      pendingWinRecordRef.current = null
      setWinBadges(null)
      setRecords(readMemoryRecords())
      lastFocusedIndexRef.current = 0
      dispatch({ type: 'CHANGE_DIFFICULTY', difficulty: nextDifficulty })
    },
    [state.difficulty, clearAllTimers, resetStopwatch]
  )

  const handleCardClick = useCallback(
    (cardId: number) => {
      if (state.phase === 'won_pending' || state.phase === 'won') return

      const targetCard = state.cards.find((card) => card.id === cardId)
      if (!targetCard || targetCard.isMatched || state.selectedIds.includes(cardId)) {
        return
      }

      if (state.phase === 'idle') {
        stopwatchRef.current = {
          accumulatedMs: 0,
          startedAt: document.hidden ? null : performance.now(),
        }
      }

      const currentElapsedMs = readElapsedMs()
      dispatch({ type: 'FLIP_CARD', cardId, elapsedMs: currentElapsedMs })
    },
    [state.phase, state.cards, state.selectedIds, readElapsedMs]
  )

  const handleCardKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
      const direction = ARROW_TO_DIRECTION[event.key]
      if (!direction) return
      event.preventDefault()

      const nextIndex = findNextFocusableCardIndex(
        state.cards,
        index,
        difficultyConfig.cols,
        direction
      )
      if (nextIndex !== null) {
        lastFocusedIndexRef.current = nextIndex
        cardRefs.current[nextIndex]?.focus()
      }
    },
    [state.cards, difficultyConfig.cols]
  )

  // Global keyboard shortcuts: R to restart, plus arrow-key focus recovery if a matched card disabled focus
  useEffect(() => {
    const handleWindowKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (isEditableElement(event.target)) return

      if (event.key === 'r' || event.key === 'R') {
        if (event.repeat) return
        event.preventDefault()
        handleRestart()
        return
      }

      const direction = ARROW_TO_DIRECTION[event.key]
      if (!direction) return
      if (state.phase === 'won' || state.phase === 'won_pending') return

      const active = document.activeElement
      const isLooseFocus =
        active === null || active === document.body || active === boardRef.current
      if (!isLooseFocus) return

      event.preventDefault()
      const anchor = lastFocusedIndexRef.current
      const anchorCard = state.cards[anchor]
      const targetIndex =
        anchorCard && !anchorCard.isMatched
          ? anchor
          : findNextFocusableCardIndex(state.cards, anchor, difficultyConfig.cols, direction)

      if (targetIndex !== null) {
        lastFocusedIndexRef.current = targetIndex
        cardRefs.current[targetIndex]?.focus()
      }
    }

    window.addEventListener('keydown', handleWindowKeyDown)
    return () => window.removeEventListener('keydown', handleWindowKeyDown)
  }, [handleRestart, state.phase, state.cards, difficultyConfig.cols])

  const shownElapsedSec =
    state.phase === 'won_pending' || state.phase === 'won'
      ? (state.finalScore?.elapsedSec ?? displayElapsedSec)
      : displayElapsedSec

  const shownScore =
    state.phase === 'won_pending' || state.phase === 'won'
      ? (state.finalScore?.totalScore ?? state.matchScore)
      : state.matchScore

  const stageStyle = {
    '--memory-cols': difficultyConfig.cols,
    '--memory-rows': difficultyConfig.rows,
    '--memory-base-max': isExpanded
      ? DIFFICULTY_EXPANDED_MAX_WIDTH[state.difficulty]
      : DIFFICULTY_BASE_MAX_WIDTH[state.difficulty],
  } as CSSProperties

  const hasNewRecord = Boolean(
    winBadges && (winBadges.isNewBestScore || winBadges.isNewBestMoves || winBadges.isNewBestTime)
  )

  return (
    <GameModal
      title="记忆翻牌"
      categoryLabel={gameMeta?.categoryLabel ?? '益智'}
      accentColor={gameMeta?.accent ?? '#8b5cf6'}
      accentRgb={gameMeta?.accentRgb ?? '139, 92, 246'}
      onClose={onClose}
      maxWidth="min(92vw, 820px)"
      onExpandedChange={setIsExpanded}
      bodyClassName={styles.modalBody}
      hints={MODAL_HINTS}
      headerActions={
        <button
          type="button"
          onClick={handleRestart}
          className={styles.headerRestartBtn}
          title="重新开始 (R)"
        >
          重开
        </button>
      }
    >
      <div
        className={styles.gameContainer}
        style={stageStyle}
        data-difficulty={state.difficulty}
        data-expanded={isExpanded ? 'true' : 'false'}
      >
        <div className={styles.hudColumn}>
          <div className={styles.difficultyBar} role="group" aria-label="难度选择">
            {MEMORY_DIFFICULTY_LIST.map((item) => {
              const isActive = item.id === state.difficulty
              return (
                <button
                  key={item.id}
                  type="button"
                  className={classNames(styles.difficultyBtn, {
                    [styles.difficultyBtnActive]: isActive,
                  })}
                  aria-pressed={isActive}
                  onClick={() => handleDifficultyChange(item.id)}
                >
                  <span className={styles.difficultyName}>{item.label}</span>
                  <span className={styles.difficultyMeta}>{item.gridLabel}</span>
                </button>
              )
            })}
          </div>

          <div className={styles.scoreBoard} aria-live="polite">
            <div className={styles.hudItem}>
              <span className={styles.hudLabel}>步数</span>
              <span className={styles.hudValue}>{state.moves}</span>
            </div>
            <div className={styles.hudItem}>
              <span className={styles.hudLabel}>配对</span>
              <span className={styles.hudValue}>
                {state.matchedPairs}/{difficultyConfig.pairs}
              </span>
            </div>
            <div className={styles.hudItem}>
              <span className={styles.hudLabel}>用时</span>
              <span className={styles.hudValue}>{formatDuration(shownElapsedSec)}</span>
            </div>
            <div className={styles.hudItem}>
              <span className={styles.hudLabel}>得分</span>
              <span className={styles.hudValue}>{shownScore}</span>
            </div>
          </div>

          <div className={styles.recordStrip}>
            <div className={styles.recordContent}>
              {currentBest ? (
                <>
                  <span className={styles.recordTitle}>{difficultyConfig.label}最佳</span>
                  <span className={styles.recordStat}>{currentBest.bestScore} 分</span>
                  <span className={styles.recordDivider} aria-hidden="true">
                    ·
                  </span>
                  <span className={styles.recordStat}>{currentBest.bestMoves} 步</span>
                  <span className={styles.recordDivider} aria-hidden="true">
                    ·
                  </span>
                  <span className={styles.recordStat}>
                    {formatDuration(currentBest.bestTimeSec)}
                  </span>
                  <span className={styles.recordDivider} aria-hidden="true">
                    ·
                  </span>
                  <span
                    className={styles.recordStars}
                    aria-label={`最佳 ${currentBest.bestStars} 星`}
                  >
                    {'★'.repeat(currentBest.bestStars)}
                    {'☆'.repeat(3 - currentBest.bestStars)}
                  </span>
                </>
              ) : (
                <span className={styles.recordEmpty}>
                  {difficultyConfig.label}（{difficultyConfig.gridLabel}）· 三星目标 ≤{' '}
                  {difficultyConfig.threeStarMaxMoves} 步
                </span>
              )}
            </div>

            {state.combo >= 2 && (
              <span
                key={state.combo}
                className={styles.comboBadge}
                aria-label={`${state.combo} 连击`}
              >
                COMBO ×{state.combo}
              </span>
            )}
          </div>
        </div>

        <div className={styles.boardWrapper}>
          <div
            ref={boardRef}
            className={styles.board}
            role="grid"
            aria-label={`记忆翻牌棋盘，${difficultyConfig.label}难度 ${difficultyConfig.cols} 列 ${difficultyConfig.rows} 行`}
          >
            {state.cards.map((card, index) => {
              const row = Math.floor(index / difficultyConfig.cols) + 1
              const col = (index % difficultyConfig.cols) + 1
              const isFaceUp = card.isFlipped || card.isMatched
              const isMatching = state.phase === 'resolving_match' && selectedSet.has(card.id)
              const isMismatching = state.phase === 'resolving_mismatch' && selectedSet.has(card.id)
              const shouldMountSymbol = isFaceUp || closingSet.has(card.id)
              const artTheme = getCardArtTheme(card.symbol)

              const cardFrontStyle = {
                '--card-accent-rgb': artTheme.accentRgb,
              } as CSSProperties

              const ariaLabel = !isFaceUp
                ? `第 ${row} 行第 ${col} 列卡牌，未翻开`
                : card.isMatched
                  ? `第 ${row} 行第 ${col} 列卡牌，${card.label}，已配对`
                  : `第 ${row} 行第 ${col} 列卡牌，${card.label}，已翻开`

              return (
                <button
                  key={`${state.roundId}-${card.id}`}
                  ref={(el) => {
                    cardRefs.current[index] = el
                  }}
                  type="button"
                  data-card-id={card.id}
                  data-card-state={
                    card.isMatched
                      ? 'matched'
                      : isMismatching
                        ? 'mismatch'
                        : isFaceUp
                          ? 'flipped'
                          : 'hidden'
                  }
                  className={classNames(styles.card, {
                    [styles.flipped]: isFaceUp,
                    [styles.matching]: isMatching,
                    [styles.matched]: card.isMatched,
                    [styles.mismatch]: isMismatching,
                  })}
                  aria-pressed={isFaceUp}
                  aria-label={ariaLabel}
                  disabled={card.isMatched}
                  onFocus={() => {
                    lastFocusedIndexRef.current = index
                  }}
                  onClick={() => handleCardClick(card.id)}
                  onKeyDown={(e) => handleCardKeyDown(e, index)}
                >
                  <span className={styles.cardInner}>
                    <span className={styles.cardBackFace} aria-hidden={isFaceUp}>
                      <span className={styles.cardBackSurface}>
                        <MemoryCardBackArt className={styles.cardBackArt} />
                      </span>
                    </span>

                    <span className={styles.cardFrontFace} aria-hidden={!isFaceUp}>
                      <span className={styles.cardFrontBody} style={cardFrontStyle}>
                        <span className={styles.cardSheen} aria-hidden="true" />
                        {card.isMatched && <span className={styles.matchRing} aria-hidden="true" />}
                        {shouldMountSymbol ? (
                          <MemoryCardEmblem symbol={card.symbol} className={styles.cardEmblem} />
                        ) : null}
                        {card.isMatched && (
                          <span className={styles.matchedPip} aria-hidden="true" />
                        )}
                      </span>
                    </span>
                  </span>
                </button>
              )
            })}
          </div>

          {state.phase === 'won' && state.finalScore && (
            <div
              className={styles.messageOverlay}
              role="region"
              aria-label="通关结算"
              aria-live="assertive"
            >
              <div className={styles.winCard}>
                {hasNewRecord && <span className={styles.newRecordCorner}>新纪录</span>}

                <div className={styles.winHeader}>
                  <span className={styles.winEyebrow}>ARCANE CLEAR</span>
                  <h3 className={styles.winTitle}>恭喜通关！</h3>
                </div>

                <div
                  className={styles.starRow}
                  aria-label={`获得 ${state.finalScore.stars} 星评价`}
                >
                  {[1, 2, 3].map((starIndex) => {
                    const isFilled = starIndex <= state.finalScore!.stars
                    const starStyle = {
                      '--star-delay': `${110 + (starIndex - 1) * 135}ms`,
                    } as CSSProperties
                    return (
                      <span
                        key={starIndex}
                        style={starStyle}
                        className={classNames(styles.starSlot, {
                          [styles.starSlotFilled]: isFilled,
                        })}
                        aria-hidden="true"
                      >
                        <VictoryStarIcon filled={isFilled} className={styles.starIcon} />
                      </span>
                    )
                  })}
                </div>

                <div className={styles.totalScoreRow}>
                  <span className={styles.totalScoreLabel}>本局总分</span>
                  <span className={styles.totalScoreValue}>{state.finalScore.totalScore}</span>
                </div>

                <div className={styles.winStatsGrid}>
                  <div className={styles.winStatCell}>
                    <span className={styles.winStatLabel}>总步数</span>
                    <span className={styles.winStatValue}>{state.moves} 步</span>
                  </div>
                  <div className={styles.winStatCell}>
                    <span className={styles.winStatLabel}>通关用时</span>
                    <span className={styles.winStatValue}>
                      {formatDuration(state.finalScore.elapsedSec)}
                    </span>
                  </div>
                  <div className={styles.winStatCell}>
                    <span className={styles.winStatLabel}>记忆效率</span>
                    <span className={styles.winStatValue}>{state.finalScore.accuracyPercent}%</span>
                  </div>
                  <div className={styles.winStatCell}>
                    <span className={styles.winStatLabel}>最高连击</span>
                    <span className={styles.winStatValue}>{state.maxCombo} 连击</span>
                  </div>
                </div>

                <div className={styles.scoreBreakdown}>
                  <span>配对 {state.finalScore.matchScore}</span>
                  <span>效率 +{state.finalScore.efficiencyBonus}</span>
                  <span>速度 +{state.finalScore.timeBonus}</span>
                  <span>系数 ×{state.finalScore.difficultyMultiplier}</span>
                </div>

                {currentBest && (
                  <p className={styles.winBestSummary}>
                    {difficultyConfig.label}历史最佳：{currentBest.bestScore} 分 ·{' '}
                    {currentBest.bestMoves} 步 · {formatDuration(currentBest.bestTimeSec)}
                  </p>
                )}

                <div className={styles.winActions}>
                  <button type="button" onClick={handleRestart} className={styles.primaryActionBtn}>
                    再来一局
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

export { MemoryGame }
