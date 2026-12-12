import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import {
  GRID_SIZE,
  MOVE_ANIMATION_MS,
  TILE_FLAGS_CLEANUP_MS,
  canMoveInDirection,
  game2048Reducer,
  getTileDigitClass,
  initializeGame2048State,
  isOverlayLocked,
  resolveSwipeDirection,
  savePersistedGameState,
} from '../../utils/game2048'
import type { Direction, TileEntity } from '../../utils/game2048'
import styles from './Game2048.module.scss'

type Game2048Theme = 'obsidian' | 'classic'

interface ScorePopup {
  id: number
  delta: number
}

interface ScorePopupState {
  prevScore: number
  nextId: number
  popups: ScorePopup[]
}

const GRID_CELLS = Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, index) => index)

function mapKeyToDirection(key: string): Direction | null {
  switch (key) {
    case 'ArrowUp':
    case 'w':
    case 'W':
      return 'UP'
    case 'ArrowDown':
    case 's':
    case 'S':
      return 'DOWN'
    case 'ArrowLeft':
    case 'a':
    case 'A':
      return 'LEFT'
    case 'ArrowRight':
    case 'd':
    case 'D':
      return 'RIGHT'
    default:
      return null
  }
}

export const Game2048: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [state, dispatch] = useReducer(game2048Reducer, undefined, () => initializeGame2048State())
  const [theme, setTheme] = useState<Game2048Theme>('obsidian')
  const [isExpanded, setIsExpanded] = useState(false)
  const [scorePopupState, setScorePopupState] = useState<ScorePopupState>(() => ({
    prevScore: state.score,
    nextId: 1,
    popups: [],
  }))

  if (scorePopupState.prevScore !== state.score) {
    const delta = state.score - scorePopupState.prevScore
    setScorePopupState({
      prevScore: state.score,
      nextId: delta > 0 ? scorePopupState.nextId + 1 : scorePopupState.nextId,
      popups:
        delta > 0
          ? [...scorePopupState.popups.slice(-2), { id: scorePopupState.nextId, delta }]
          : [],
    })
  }

  const removeScorePopup = useCallback((popupId: number) => {
    setScorePopupState((prev) => ({
      ...prev,
      popups: prev.popups.filter((item) => item.id !== popupId),
    }))
  }, [])

  const stateRef = useRef(state)
  const onCloseRef = useRef(onClose)
  const boardRef = useRef<HTMLDivElement>(null)
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)
  const touchConsumedRef = useRef(false)
  const isAnimatingRef = useRef(false)
  const bufferedDirectionRef = useRef<Direction | null>(null)
  const moveTimerRef = useRef<number | null>(null)
  const flagsTimerRef = useRef<number | null>(null)
  const executeMoveRef = useRef<(direction: Direction) => void>(() => {})

  useEffect(() => {
    stateRef.current = state
  }, [state])

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    savePersistedGameState(state)
  }, [state])

  const resetTouchTracking = useCallback(() => {
    touchStartRef.current = null
    touchConsumedRef.current = false
  }, [])

  const clearTimersAndBuffer = useCallback(() => {
    if (moveTimerRef.current !== null) {
      window.clearTimeout(moveTimerRef.current)
      moveTimerRef.current = null
    }
    if (flagsTimerRef.current !== null) {
      window.clearTimeout(flagsTimerRef.current)
      flagsTimerRef.current = null
    }
    isAnimatingRef.current = false
    bufferedDirectionRef.current = null
  }, [])

  useEffect(() => {
    return () => {
      clearTimersAndBuffer()
    }
  }, [clearTimersAndBuffer])

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [])

  const executeMove = useCallback((direction: Direction) => {
    const current = stateRef.current
    if (isOverlayLocked(current)) {
      bufferedDirectionRef.current = null
      return
    }

    if (isAnimatingRef.current) {
      bufferedDirectionRef.current = direction
      return
    }

    if (!canMoveInDirection(current.tiles, direction)) {
      if (!current.gameStarted) {
        dispatch({ type: 'START_GAME' })
      }
      return
    }

    if (flagsTimerRef.current !== null) {
      window.clearTimeout(flagsTimerRef.current)
      flagsTimerRef.current = null
    }

    isAnimatingRef.current = true
    dispatch({ type: 'MOVE', direction })

    moveTimerRef.current = window.setTimeout(() => {
      moveTimerRef.current = null
      isAnimatingRef.current = false
      dispatch({ type: 'FINISH_MOVE_ANIMATION' })

      const queuedDirection = bufferedDirectionRef.current
      bufferedDirectionRef.current = null

      if (queuedDirection && !isOverlayLocked(stateRef.current)) {
        executeMoveRef.current(queuedDirection)
      }
    }, MOVE_ANIMATION_MS)

    flagsTimerRef.current = window.setTimeout(() => {
      flagsTimerRef.current = null
      dispatch({ type: 'CLEAR_TILE_FLAGS' })
    }, TILE_FLAGS_CLEANUP_MS)
  }, [])

  useEffect(() => {
    executeMoveRef.current = executeMove
  }, [executeMove])

  const triggerUndo = useCallback(() => {
    const current = stateRef.current
    if (!current.gameStarted || isOverlayLocked(current) || current.history.length === 0) {
      return
    }
    clearTimersAndBuffer()
    resetTouchTracking()
    dispatch({ type: 'UNDO' })
  }, [clearTimersAndBuffer, resetTouchTracking])

  const handleCloseClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur()
    onClose()
  }

  const handleStartFromOverlay = () => {
    resetTouchTracking()
    dispatch({ type: 'START_GAME' })
  }

  const handleStartClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    e.currentTarget.blur()
    resetTouchTracking()
    dispatch({ type: 'START_GAME' })
  }

  const handleContinueClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur()
    resetTouchTracking()
    dispatch({ type: 'CONTINUE_AFTER_WIN' })
  }

  const handleUndoClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur()
    triggerUndo()
  }

  const handleRestartClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur()
    clearTimersAndBuffer()
    resetTouchTracking()
    dispatch({ type: 'RESTART' })
  }

  const handleThemeToggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur()
    setTheme((prev) => (prev === 'obsidian' ? 'classic' : 'obsidian'))
  }

  const handleExpandToggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur()
    setIsExpanded((prev) => !prev)
  }

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isNavOrSpaceKey =
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight' ||
        e.key === ' ' ||
        e.code === 'Space'

      if (isNavOrSpaceKey) {
        e.preventDefault()
      }

      if (e.key === 'Escape') {
        e.preventDefault()
        onCloseRef.current()
        return
      }

      if (e.repeat) {
        return
      }

      if (e.altKey) {
        return
      }

      if (e.key.toLowerCase() === 'z') {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault()
        }
        triggerUndo()
        return
      }

      if (e.ctrlKey || e.metaKey) {
        return
      }

      if (e.key === ' ' || e.code === 'Space') {
        if (!stateRef.current.gameStarted && !stateRef.current.gameOver) {
          resetTouchTracking()
          dispatch({ type: 'START_GAME' })
        }
        return
      }

      const direction = mapKeyToDirection(e.key)
      if (direction) {
        executeMove(direction)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [executeMove, resetTouchTracking, triggerUndo])

  useEffect(() => {
    const boardElement = boardRef.current
    if (!boardElement) return

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        resetTouchTracking()
        return
      }

      if (e.target instanceof Element && e.target.closest('button')) {
        resetTouchTracking()
        return
      }

      if (isOverlayLocked(stateRef.current)) {
        resetTouchTracking()
        return
      }

      const touch = e.touches[0]
      touchStartRef.current = { x: touch.clientX, y: touch.clientY }
      touchConsumedRef.current = false
    }

    const handleTouchMove = (e: TouchEvent) => {
      e.preventDefault()

      if (!touchStartRef.current || touchConsumedRef.current) {
        return
      }

      if (isOverlayLocked(stateRef.current)) {
        resetTouchTracking()
        return
      }

      const touch = e.touches[0]
      if (!touch) return

      const deltaX = touch.clientX - touchStartRef.current.x
      const deltaY = touch.clientY - touchStartRef.current.y
      const direction = resolveSwipeDirection(deltaX, deltaY)

      if (direction) {
        touchConsumedRef.current = true
        executeMove(direction)
      }
    }

    const handleTouchEnd = () => {
      resetTouchTracking()
    }

    const handleTouchCancel = () => {
      resetTouchTracking()
    }

    boardElement.addEventListener('touchstart', handleTouchStart, { passive: false })
    boardElement.addEventListener('touchmove', handleTouchMove, { passive: false })
    boardElement.addEventListener('touchend', handleTouchEnd, { passive: false })
    boardElement.addEventListener('touchcancel', handleTouchCancel)

    return () => {
      boardElement.removeEventListener('touchstart', handleTouchStart)
      boardElement.removeEventListener('touchmove', handleTouchMove)
      boardElement.removeEventListener('touchend', handleTouchEnd)
      boardElement.removeEventListener('touchcancel', handleTouchCancel)
    }
  }, [executeMove, resetTouchTracking])

  const renderedTiles = useMemo(() => {
    const list: Array<{ tile: TileEntity; isMergingSource: boolean }> = [
      ...state.tiles.map((tile) => ({ tile, isMergingSource: false })),
      ...state.mergingTiles.map((tile) => ({ tile, isMergingSource: true })),
    ]
    list.sort((a, b) => a.tile.id - b.tile.id)
    return list
  }, [state.tiles, state.mergingTiles])

  const canUndo = state.gameStarted && !isOverlayLocked(state) && state.history.length > 0

  return (
    <div
      className={`${styles.overlay} ${isExpanded ? styles.overlayExpanded : ''}`}
      data-theme={theme}
    >
      <div
        className={`${styles.gameContainer} ${isExpanded ? styles.gameContainerExpanded : ''}`}
        data-theme={theme}
        data-expanded={isExpanded ? 'true' : 'false'}
      >
        <div className={styles.header}>
          <div className={styles.titleGroup}>
            <h2>2048</h2>
            <span className={styles.editionTag}>
              {theme === 'obsidian' ? '暗夜流金' : '经典暖色'}
            </span>
          </div>
          <div className={styles.headerActions}>
            <button
              type="button"
              onClick={handleThemeToggle}
              className={styles.themeBtn}
              aria-label={theme === 'obsidian' ? '切换为经典暖色主题' : '切换为暗夜流金主题'}
              aria-pressed={theme === 'classic'}
              title={theme === 'obsidian' ? '切换经典暖色' : '切换暗夜流金'}
            >
              <span className={styles.themeSwatch} aria-hidden="true" />
              <span>{theme === 'obsidian' ? '经典' : '暗夜'}</span>
            </button>
            <button
              type="button"
              onClick={handleExpandToggle}
              className={`${styles.expandBtn} ${isExpanded ? styles.expandBtnActive : ''}`}
              aria-label="切换宽屏沉浸模式"
              aria-pressed={isExpanded}
              title={isExpanded ? '还原默认窗口' : '切换宽屏沉浸模式'}
            >
              {isExpanded ? (
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M10 6H13.5M10 6V2.5M6 10H2.5M6 10V13.5M10.25 5.75L13.5 2.5M5.75 10.25L2.5 13.5"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              ) : (
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M9.5 2.5H13.5V6.5M6.5 13.5H2.5V9.5M13.25 2.75L9.25 6.75M2.75 13.25L6.75 9.25"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </button>
            <button
              type="button"
              onClick={handleCloseClick}
              className={styles.closeBtn}
              aria-label="关闭 2048"
            >
              ✕
            </button>
          </div>
        </div>

        <div className={styles.scoreBoard}>
          <div className={styles.scoreRow}>
            <div className={styles.score}>
              <span className={styles.scoreLabel}>得分</span>
              <span className={styles.scoreValue}>{state.score}</span>
              {scorePopupState.popups.map((popup) => (
                <span
                  key={popup.id}
                  className={styles.scoreDelta}
                  aria-hidden="true"
                  onAnimationEnd={() => removeScorePopup(popup.id)}
                >
                  +{popup.delta}
                </span>
              ))}
            </div>
            <div className={`${styles.score} ${styles.bestScore}`}>
              <span className={styles.scoreLabel}>最高分</span>
              <span className={styles.scoreValue}>{state.bestScore}</span>
            </div>
          </div>

          <div className={styles.actionRow}>
            <button
              type="button"
              onClick={handleUndoClick}
              disabled={!canUndo}
              className={styles.undoBtn}
            >
              撤销 ({state.history.length})
            </button>
            <button type="button" onClick={handleRestartClick} className={styles.restartBtn}>
              重新开始
            </button>
          </div>
        </div>

        <div ref={boardRef} className={styles.board}>
          <div className={styles.gridLayer} aria-hidden="true">
            {GRID_CELLS.map((cellIndex) => (
              <div key={cellIndex} className={styles.gridCell} />
            ))}
          </div>

          <div className={styles.tileLayer}>
            {renderedTiles.map(({ tile, isMergingSource }) => {
              const positionerClasses = [
                styles.tilePositioner,
                isMergingSource && styles.tileMerging,
                tile.isMerged && styles.tileMergedLayer,
              ]
                .filter(Boolean)
                .join(' ')

              const tileClasses = [
                styles.tile,
                styles[getTileDigitClass(tile.value)],
                tile.isNew && styles.filled,
                tile.isMerged && styles.merged,
              ]
                .filter(Boolean)
                .join(' ')

              return (
                <div
                  key={tile.id}
                  className={positionerClasses}
                  style={
                    {
                      '--tile-row': tile.row,
                      '--tile-col': tile.col,
                    } as React.CSSProperties
                  }
                >
                  <div className={tileClasses} data-value={tile.value}>
                    {tile.value}
                  </div>
                </div>
              )
            })}
          </div>

          {!state.gameStarted && !state.gameOver && (
            <div className={styles.messageOverlay} onClick={handleStartFromOverlay}>
              <div className={styles.message}>
                <h3>2048</h3>
                <p>使用方向键 / WASD 或滑动屏幕移动方块</p>
                <p>相同数字的方块会合并，目标合成 2048</p>
                <button type="button" onClick={handleStartClick} className={styles.startBtn}>
                  开始游戏
                </button>
              </div>
            </div>
          )}

          {state.showWinOverlay && !state.gameOver && (
            <div className={styles.messageOverlay}>
              <div className={styles.message}>
                <p className={styles.milestoneBadge}>🏆 达成 2048 里程碑</p>
                <h3>你赢了！</h3>
                <p>达到了 {state.maxTile}！</p>
                <button type="button" onClick={handleContinueClick} className={styles.continueBtn}>
                  继续游戏
                </button>
              </div>
            </div>
          )}

          {state.gameOver && (
            <div className={styles.messageOverlay}>
              <div className={styles.message}>
                <h3>游戏结束</h3>
                {state.hasReached2048 && (
                  <p className={styles.milestoneBadge}>🏆 已达成 2048 里程碑！</p>
                )}
                <p>最高方块: {state.maxTile}</p>
                <p>最终得分: {state.score}</p>
                <button type="button" onClick={handleRestartClick} className={styles.restartBtn}>
                  再来一局
                </button>
              </div>
            </div>
          )}
        </div>

        <div className={styles.controls}>
          <div className={styles.instructions}>
            <p className={styles.hintRow}>
              <span className={styles.keyGroup}>
                <kbd>↑</kbd>
                <kbd>↓</kbd>
                <kbd>←</kbd>
                <kbd>→</kbd>
              </span>
              <span className={styles.hintSep}>/</span>
              <kbd>WASD</kbd>
              <span className={styles.hintSep}>/</span>
              <span>滑动移动</span>
            </p>
            <p className={styles.hintRow}>
              <kbd>Z</kbd>
              <span>撤销（3 步）</span>
              <span className={styles.hintDot} aria-hidden="true">
                ·
              </span>
              <kbd>ESC</kbd>
              <span>关闭</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
