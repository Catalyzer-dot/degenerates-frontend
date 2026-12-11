import React, { useCallback, useEffect, useMemo, useReducer, useRef } from 'react'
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

const GRID_CELLS = Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, index) => index)

function getTileColor(value: number): string {
  const colors: Record<number, string> = {
    2: '#eee4da',
    4: '#ede0c8',
    8: '#f2b179',
    16: '#f59563',
    32: '#f67c5f',
    64: '#f65e3b',
    128: '#edcf72',
    256: '#edcc61',
    512: '#edc850',
    1024: '#edc53f',
    2048: '#edc22e',
  }
  return colors[value] || '#cdc1b4'
}

function getTileTextColor(value: number): string {
  return value <= 4 ? '#776e65' : '#f9f6f2'
}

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
    <div className={styles.overlay}>
      <div className={styles.gameContainer}>
        <div className={styles.header}>
          <h2>2048</h2>
          <button
            type="button"
            onClick={handleCloseClick}
            className={styles.closeBtn}
            aria-label="关闭 2048"
          >
            ✕
          </button>
        </div>

        <div className={styles.scoreBoard}>
          <div className={styles.score}>得分: {state.score}</div>
          <div className={`${styles.score} ${styles.bestScore}`}>最高分: {state.bestScore}</div>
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
                  <div
                    className={tileClasses}
                    data-value={tile.value}
                    style={{
                      backgroundColor: getTileColor(tile.value),
                      color: getTileTextColor(tile.value),
                    }}
                  >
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
            <p>🎮 方向键 / WASD / 滑动：移动方块</p>
            <p>↩️ Z：撤销（最多 3 步） · 重新开始 · ESC：关闭</p>
          </div>
        </div>
      </div>
    </div>
  )
}
