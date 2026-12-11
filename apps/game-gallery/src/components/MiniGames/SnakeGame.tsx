import React, { useState, useEffect, useCallback, useRef } from 'react'
import styles from './SnakeGame.module.scss'

type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT'
type GameStatus = 'idle' | 'playing' | 'paused' | 'won' | 'gameover'

interface Position {
  x: number
  y: number
}

interface SnakeEngineState {
  snake: Position[]
  food: Position | null
  status: GameStatus
  score: number
  highScore: number
  isNewRecord: boolean
  eatenCount: number
  lastMovedDir: Direction
  inputQueue: Direction[]
  accumulatorMs: number
  lastFrameTimeMs: number | null
  isTouchMode: boolean
  isCoarsePointer: boolean
  occupancyGrid: Uint8Array
}

interface SnakeViewState {
  snake: Position[]
  food: Position | null
  status: GameStatus
  score: number
  highScore: number
  isNewRecord: boolean
  eatenCount: number
  facingDirection: Direction
}

interface TouchGestureState {
  touchId: number
  startX: number
  startY: number
  hasSwiped: boolean
  startedWhilePlaying: boolean
}

const GRID_SIZE = 20
const TOTAL_CELLS = GRID_SIZE * GRID_SIZE
const CELL_SIZE = 20
const SCORE_PER_FOOD = 10

const INITIAL_DIRECTION: Direction = 'RIGHT'
const INITIAL_IDLE_FOOD: Position = { x: 15, y: 15 }
const SAFE_FOOD_MIN_MANHATTAN = 2

const MAX_INPUT_QUEUE_LENGTH = 2
const MAX_FRAME_DT_MS = 200
const MAX_CATCHUP_TICKS = 2

const DESKTOP_MIN_TICK_MS = 60
const TOUCH_MIN_TICK_MS = 75

const SWIPE_THRESHOLD_PX = 22
const SWIPE_AXIS_RATIO = 1.35

const HIGH_SCORE_STORAGE_KEY = 'degenerates:snake:highScore'

function createInitialSnake(): Position[] {
  return [
    { x: 10, y: 10 },
    { x: 9, y: 10 },
    { x: 8, y: 10 },
  ]
}

function isOppositeDirection(a: Direction, b: Direction): boolean {
  return (
    (a === 'UP' && b === 'DOWN') ||
    (a === 'DOWN' && b === 'UP') ||
    (a === 'LEFT' && b === 'RIGHT') ||
    (a === 'RIGHT' && b === 'LEFT')
  )
}

function isCoarsePointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia('(pointer: coarse)').matches
}

function readHighScore(): number {
  try {
    const raw = window.localStorage.getItem(HIGH_SCORE_STORAGE_KEY)
    if (raw === null) return 0
    const parsed = Number(raw)
    if (Number.isFinite(parsed) && parsed >= 0) {
      return Math.floor(parsed)
    }
    return 0
  } catch {
    return 0
  }
}

function writeHighScore(score: number): void {
  try {
    window.localStorage.setItem(HIGH_SCORE_STORAGE_KEY, String(score))
  } catch {
    // 隐私模式或存储配额受限时安全忽略
  }
}

function getTickIntervalMs(eatenCount: number, isTouch: boolean): number {
  let rawInterval: number
  if (eatenCount <= 0) {
    rawInterval = 145
  } else if (eatenCount <= 10) {
    rawInterval = 145 - eatenCount * 4
  } else if (eatenCount <= 25) {
    rawInterval = 105 - (eatenCount - 10) * 2
  } else if (eatenCount <= 40) {
    rawInterval = 75 - (eatenCount - 25)
  } else {
    rawInterval = 60
  }
  const minInterval = isTouch ? TOUCH_MIN_TICK_MS : DESKTOP_MIN_TICK_MS
  return Math.max(minInterval, rawInterval)
}

function spawnFood(
  snake: Position[],
  occupancyGrid: Uint8Array,
  safeHeadPos?: Position
): Position | null {
  occupancyGrid.fill(0)
  for (let i = 0; i < snake.length; i++) {
    const seg = snake[i]
    occupancyGrid[seg.y * GRID_SIZE + seg.x] = 1
  }

  const emptyCells: number[] = []
  for (let idx = 0; idx < TOTAL_CELLS; idx++) {
    if (occupancyGrid[idx] === 1) continue
    if (safeHeadPos) {
      const x = idx % GRID_SIZE
      const y = (idx - x) / GRID_SIZE
      if (Math.abs(x - safeHeadPos.x) + Math.abs(y - safeHeadPos.y) <= SAFE_FOOD_MIN_MANHATTAN) {
        continue
      }
    }
    emptyCells.push(idx)
  }

  if (emptyCells.length === 0) {
    if (safeHeadPos) {
      return spawnFood(snake, occupancyGrid)
    }
    return null
  }

  const pickedIdx = emptyCells[Math.floor(Math.random() * emptyCells.length)]
  const x = pickedIdx % GRID_SIZE
  const y = (pickedIdx - x) / GRID_SIZE
  return { x, y }
}

function createIdleEngineState(highScore: number): SnakeEngineState {
  const coarsePointer = isCoarsePointer()
  return {
    snake: createInitialSnake(),
    food: INITIAL_IDLE_FOOD,
    status: 'idle',
    score: 0,
    highScore,
    isNewRecord: false,
    eatenCount: 0,
    lastMovedDir: INITIAL_DIRECTION,
    inputQueue: [],
    accumulatorMs: 0,
    lastFrameTimeMs: null,
    isTouchMode: coarsePointer,
    isCoarsePointer: coarsePointer,
    occupancyGrid: new Uint8Array(TOTAL_CELLS),
  }
}

function createViewSnapshot(engine: SnakeEngineState): SnakeViewState {
  return {
    snake: engine.snake,
    food: engine.food,
    status: engine.status,
    score: engine.score,
    highScore: engine.highScore,
    isNewRecord: engine.isNewRecord,
    eatenCount: engine.eatenCount,
    facingDirection: engine.lastMovedDir,
  }
}

function createInitialViewState(): SnakeViewState {
  return {
    snake: createInitialSnake(),
    food: INITIAL_IDLE_FOOD,
    status: 'idle',
    score: 0,
    highScore: readHighScore(),
    isNewRecord: false,
    eatenCount: 0,
    facingDirection: INITIAL_DIRECTION,
  }
}

function enqueueDirection(engine: SnakeEngineState, nextDir: Direction): void {
  if (engine.status !== 'playing') return
  if (engine.inputQueue.length >= MAX_INPUT_QUEUE_LENGTH) return

  const baseDir =
    engine.inputQueue.length > 0
      ? engine.inputQueue[engine.inputQueue.length - 1]
      : engine.lastMovedDir

  if (nextDir === baseDir || isOppositeDirection(nextDir, baseDir)) {
    return
  }

  engine.inputQueue.push(nextDir)
}

function stepTick(engine: SnakeEngineState): void {
  if (engine.status !== 'playing') return

  const moveDir = engine.inputQueue.length > 0 ? engine.inputQueue.shift()! : engine.lastMovedDir
  const head = engine.snake[0]
  let newHead: Position

  switch (moveDir) {
    case 'UP':
      newHead = { x: head.x, y: head.y - 1 }
      break
    case 'DOWN':
      newHead = { x: head.x, y: head.y + 1 }
      break
    case 'LEFT':
      newHead = { x: head.x - 1, y: head.y }
      break
    case 'RIGHT':
      newHead = { x: head.x + 1, y: head.y }
      break
  }

  // 先做越界撞墙判定
  if (newHead.x < 0 || newHead.x >= GRID_SIZE || newHead.y < 0 || newHead.y >= GRID_SIZE) {
    engine.lastMovedDir = moveDir
    engine.status = 'gameover'
    engine.inputQueue = []
    engine.accumulatorMs = 0
    return
  }

  const willEat = engine.food !== null && newHead.x === engine.food.x && newHead.y === engine.food.y

  // 未吃果时蛇尾最后一节本 Tick 腾空，仅检测 snake[0..length-2] 允许合法追尾成环
  const checkLength = willEat ? engine.snake.length : engine.snake.length - 1
  for (let i = 0; i < checkLength; i++) {
    const segment = engine.snake[i]
    if (segment.x === newHead.x && segment.y === newHead.y) {
      engine.lastMovedDir = moveDir
      engine.status = 'gameover'
      engine.inputQueue = []
      engine.accumulatorMs = 0
      return
    }
  }

  engine.lastMovedDir = moveDir

  if (willEat) {
    const nextSnake = [newHead, ...engine.snake]
    engine.snake = nextSnake
    engine.eatenCount += 1
    engine.score += SCORE_PER_FOOD

    if (engine.score > engine.highScore) {
      engine.highScore = engine.score
      engine.isNewRecord = true
      writeHighScore(engine.highScore)
    }

    const nextFood = spawnFood(nextSnake, engine.occupancyGrid)
    if (nextFood === null) {
      engine.food = null
      engine.status = 'won'
      engine.inputQueue = []
      engine.accumulatorMs = 0
    } else {
      engine.food = nextFood
    }
  } else {
    engine.snake = [newHead, ...engine.snake.slice(0, -1)]
  }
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

export const SnakeGame: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [view, setView] = useState<SnakeViewState>(() => createInitialViewState())
  const engineRef = useRef<SnakeEngineState | null>(null)
  const touchGestureRef = useRef<TouchGestureState | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeBtnRef = useRef<HTMLButtonElement>(null)

  const getEngine = useCallback((): SnakeEngineState => {
    if (!engineRef.current) {
      engineRef.current = createIdleEngineState(readHighScore())
    }
    return engineRef.current
  }, [])

  const syncView = useCallback((engine: SnakeEngineState) => {
    setView(createViewSnapshot(engine))
  }, [])

  const startGame = useCallback(() => {
    const engine = getEngine()
    const initialSnake = createInitialSnake()
    engine.snake = initialSnake
    engine.food = spawnFood(initialSnake, engine.occupancyGrid, initialSnake[0])
    engine.status = 'playing'
    engine.score = 0
    engine.highScore = Math.max(engine.highScore, readHighScore())
    engine.isNewRecord = false
    engine.eatenCount = 0
    engine.lastMovedDir = INITIAL_DIRECTION
    engine.inputQueue = []
    engine.accumulatorMs = 0
    engine.lastFrameTimeMs = null
    touchGestureRef.current = null
    syncView(engine)
    dialogRef.current?.focus()
  }, [getEngine, syncView])

  const pauseGame = useCallback(() => {
    const engine = getEngine()
    if (engine.status !== 'playing') return
    engine.status = 'paused'
    engine.accumulatorMs = 0
    engine.lastFrameTimeMs = null
    engine.inputQueue = []
    touchGestureRef.current = null
    syncView(engine)
  }, [getEngine, syncView])

  const resumeGame = useCallback(() => {
    const engine = getEngine()
    if (engine.status !== 'paused') return
    engine.status = 'playing'
    engine.accumulatorMs = 0
    engine.lastFrameTimeMs = null
    engine.inputQueue = []
    touchGestureRef.current = null
    syncView(engine)
    dialogRef.current?.focus()
  }, [getEngine, syncView])

  // 弹窗挂载时锁定背景滚动并聚焦对话框，卸载时精确恢复
  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialogRef.current?.focus()

    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [])

  // 监听指针精度媒体查询变化，避免在 rAF 循环中重复调用 matchMedia 产生堆分配
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mediaQuery = window.matchMedia('(pointer: coarse)')
    const engine = getEngine()
    engine.isCoarsePointer = mediaQuery.matches

    const handlePointerChange = (event: MediaQueryListEvent) => {
      engine.isCoarsePointer = event.matches
    }

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handlePointerChange)
      return () => mediaQuery.removeEventListener('change', handlePointerChange)
    }
    return undefined
  }, [getEngine])

  // 无缝 requestAnimationFrame + 固定步长累加器主循环
  useEffect(() => {
    if (view.status !== 'playing') return

    const engine = getEngine()
    engine.lastFrameTimeMs = null
    let rafId = 0

    const loop = (now: number) => {
      if (engine.status !== 'playing') return

      if (engine.lastFrameTimeMs === null) {
        engine.lastFrameTimeMs = now
      } else {
        const dt = Math.min(Math.max(now - engine.lastFrameTimeMs, 0), MAX_FRAME_DT_MS)
        engine.lastFrameTimeMs = now
        engine.accumulatorMs += dt

        let ticksProcessed = 0
        while (engine.status === 'playing' && ticksProcessed < MAX_CATCHUP_TICKS) {
          const isTouch = engine.isTouchMode || engine.isCoarsePointer
          const tickIntervalMs = getTickIntervalMs(engine.eatenCount, isTouch)
          if (engine.accumulatorMs < tickIntervalMs) break
          engine.accumulatorMs -= tickIntervalMs
          stepTick(engine)
          ticksProcessed += 1
        }

        if (engine.status === 'playing' && ticksProcessed >= MAX_CATCHUP_TICKS) {
          const isTouch = engine.isTouchMode || engine.isCoarsePointer
          const tickIntervalMs = getTickIntervalMs(engine.eatenCount, isTouch)
          if (engine.accumulatorMs > tickIntervalMs) {
            engine.accumulatorMs = tickIntervalMs
          }
        }

        if (ticksProcessed > 0) {
          syncView(engine)
        }
      }

      if (engine.status === 'playing') {
        rafId = window.requestAnimationFrame(loop)
      }
    }

    rafId = window.requestAnimationFrame(loop)

    return () => {
      window.cancelAnimationFrame(rafId)
      engine.lastFrameTimeMs = null
    }
  }, [view.status, getEngine, syncView])

  // 切后台 / 窗口失焦自动暂停
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        pauseGame()
      }
    }

    const handleWindowBlur = () => {
      pauseGame()
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('blur', handleWindowBlur)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('blur', handleWindowBlur)
    }
  }, [pauseGame])

  // 键盘控制与默认滚动全覆盖拦截
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return

      const isArrowKey =
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight'
      const isSpaceKey = e.key === ' ' || e.code === 'Space'

      // 方向键与空格始终阻止默认滚动（包含反方向、暂停态、结算态与长按重复事件）
      if (isArrowKey || isSpaceKey) {
        e.preventDefault()
      }

      if (e.repeat) return

      const engine = getEngine()

      if (e.key === 'Escape') {
        e.preventDefault()
        if (engine.status === 'playing') {
          pauseGame()
        } else {
          onClose()
        }
        return
      }

      const mappedDir = mapKeyToDirection(e.key)
      if (mappedDir) {
        engine.isTouchMode = false
        if (engine.status === 'playing') {
          enqueueDirection(engine, mappedDir)
        }
        return
      }

      if (isSpaceKey) {
        engine.isTouchMode = false
        if (engine.status === 'idle' || engine.status === 'gameover' || engine.status === 'won') {
          startGame()
        } else if (engine.status === 'playing') {
          pauseGame()
        } else if (engine.status === 'paused') {
          resumeGame()
        }
        return
      }

      if (e.key === 'p' || e.key === 'P') {
        engine.isTouchMode = false
        if (engine.status === 'playing') {
          e.preventDefault()
          pauseGame()
        } else if (engine.status === 'paused') {
          e.preventDefault()
          resumeGame()
        }
        return
      }

      if (e.key === 'Enter') {
        if (document.activeElement === closeBtnRef.current) {
          return
        }
        if (engine.status === 'idle' || engine.status === 'gameover' || engine.status === 'won') {
          e.preventDefault()
          engine.isTouchMode = false
          startGame()
        }
        return
      }

      if (e.key === 'r' || e.key === 'R') {
        if (engine.status === 'gameover' || engine.status === 'won') {
          e.preventDefault()
          engine.isTouchMode = false
          startGame()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [getEngine, onClose, pauseGame, resumeGame, startGame])

  // 触屏手势控制：防滚动、连续拐弯、斜滑轴比过滤与非运行态隔离
  useEffect(() => {
    const grid = gridRef.current
    if (!grid) return

    const resolveSwipeDirection = (dx: number, dy: number): Direction | null => {
      const absDx = Math.abs(dx)
      const absDy = Math.abs(dy)
      const major = Math.max(absDx, absDy)
      const minor = Math.min(absDx, absDy)

      if (major < SWIPE_THRESHOLD_PX) return null
      if (major / Math.max(1, minor) < SWIPE_AXIS_RATIO) return null

      if (absDx > absDy) {
        return dx > 0 ? 'RIGHT' : 'LEFT'
      }
      return dy > 0 ? 'DOWN' : 'UP'
    }

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 0) return

      const engine = getEngine()
      engine.isTouchMode = true

      const target = e.target as HTMLElement | null
      if (target?.closest('button')) {
        touchGestureRef.current = null
        return
      }

      if (engine.status === 'idle') {
        if (e.cancelable) e.preventDefault()
        touchGestureRef.current = null
        startGame()
        return
      }

      if (engine.status !== 'playing') {
        touchGestureRef.current = null
        return
      }

      if (touchGestureRef.current !== null) return

      const touch = e.changedTouches[0] ?? e.touches[0]
      touchGestureRef.current = {
        touchId: touch.identifier,
        startX: touch.clientX,
        startY: touch.clientY,
        hasSwiped: false,
        startedWhilePlaying: true,
      }

      if (e.cancelable) e.preventDefault()
    }

    const handleTouchMove = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault()

      const gesture = touchGestureRef.current
      if (!gesture || !gesture.startedWhilePlaying) return

      const engine = getEngine()
      if (engine.status !== 'playing') {
        touchGestureRef.current = null
        return
      }

      let activeTouch: Touch | null = null
      for (let i = 0; i < e.touches.length; i++) {
        if (e.touches[i].identifier === gesture.touchId) {
          activeTouch = e.touches[i]
          break
        }
      }
      if (!activeTouch) return

      const dx = activeTouch.clientX - gesture.startX
      const dy = activeTouch.clientY - gesture.startY
      const nextDir = resolveSwipeDirection(dx, dy)

      if (nextDir) {
        enqueueDirection(engine, nextDir)
        gesture.startX = activeTouch.clientX
        gesture.startY = activeTouch.clientY
        gesture.hasSwiped = true
      }
    }

    const handleTouchEnd = (e: TouchEvent) => {
      const gesture = touchGestureRef.current
      if (!gesture) return

      let endedTouch: Touch | null = null
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === gesture.touchId) {
          endedTouch = e.changedTouches[i]
          break
        }
      }
      if (!endedTouch) return

      touchGestureRef.current = null

      if (e.type !== 'touchend' || !gesture.startedWhilePlaying || gesture.hasSwiped) {
        return
      }

      const engine = getEngine()
      if (engine.status !== 'playing') return

      const dx = endedTouch.clientX - gesture.startX
      const dy = endedTouch.clientY - gesture.startY
      const nextDir = resolveSwipeDirection(dx, dy)
      if (nextDir) {
        enqueueDirection(engine, nextDir)
      }
    }

    grid.addEventListener('touchstart', handleTouchStart, { passive: false })
    grid.addEventListener('touchmove', handleTouchMove, { passive: false })
    grid.addEventListener('touchend', handleTouchEnd, { passive: false })
    grid.addEventListener('touchcancel', handleTouchEnd, { passive: false })

    return () => {
      grid.removeEventListener('touchstart', handleTouchStart)
      grid.removeEventListener('touchmove', handleTouchMove)
      grid.removeEventListener('touchend', handleTouchEnd)
      grid.removeEventListener('touchcancel', handleTouchEnd)
    }
  }, [getEngine, startGame])

  return (
    <div
      ref={dialogRef}
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label="贪吃蛇"
      tabIndex={-1}
    >
      <div className={styles.gameContainer} data-status={view.status}>
        <div className={styles.header}>
          <h2>贪吃蛇</h2>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            className={styles.closeBtn}
            aria-label="关闭游戏"
          >
            ✕
          </button>
        </div>

        <div className={styles.scoreBoard}>
          <div className={styles.scoreGroup}>
            <div className={styles.score}>得分: {view.score}</div>
            <div className={styles.highScore}>最高分: {view.highScore}</div>
          </div>
          {(view.status === 'playing' || view.status === 'paused') && (
            <button
              type="button"
              onClick={view.status === 'paused' ? resumeGame : pauseGame}
              className={styles.pauseBtn}
            >
              {view.status === 'paused' ? '继续' : '暂停'}
            </button>
          )}
        </div>

        <div
          ref={gridRef}
          className={styles.grid}
          data-status={view.status}
          style={{
            width: GRID_SIZE * CELL_SIZE,
            height: GRID_SIZE * CELL_SIZE,
          }}
        >
          {/* 蛇身 */}
          {view.snake.map((segment, index) => {
            const isHead = index === 0
            return (
              <div
                key={index}
                className={`${styles.snakeSegment} ${isHead ? styles.head : ''}`}
                data-head={isHead ? 'true' : undefined}
                data-facing={isHead ? view.facingDirection.toLowerCase() : undefined}
                style={{
                  left: segment.x * CELL_SIZE,
                  top: segment.y * CELL_SIZE,
                  width: CELL_SIZE,
                  height: CELL_SIZE,
                }}
              />
            )
          })}

          {/* 食物 */}
          {view.food && (
            <div
              className={styles.food}
              style={{
                left: view.food.x * CELL_SIZE,
                top: view.food.y * CELL_SIZE,
                width: CELL_SIZE,
                height: CELL_SIZE,
              }}
            />
          )}

          {/* 游戏状态覆盖层 */}
          {view.status === 'idle' && (
            <div className={styles.boardOverlay}>
              <div className={styles.message}>
                <h3>贪吃蛇</h3>
                <p>使用方向键 / WASD 或滑动屏幕控制移动</p>
                <p>按空格键、回车或点击下方按钮开始游戏</p>
                <div className={styles.overlayActions}>
                  <button type="button" onClick={startGame} className={styles.restartBtn}>
                    开始游戏
                  </button>
                </div>
              </div>
            </div>
          )}

          {view.status === 'paused' && (
            <div className={styles.boardOverlay}>
              <div className={styles.message}>
                <h3>游戏暂停</h3>
                <p>按空格键或 P 键继续</p>
                <div className={styles.overlayActions}>
                  <button type="button" onClick={resumeGame} className={styles.restartBtn}>
                    继续游戏
                  </button>
                  <button type="button" onClick={startGame} className={styles.secondaryBtn}>
                    重新开始
                  </button>
                </div>
              </div>
            </div>
          )}

          {view.status === 'won' && (
            <div className={styles.boardOverlay}>
              <div className={styles.message}>
                <h3>恭喜通关！</h3>
                <p>最终得分: {view.score}</p>
                <p>最高分: {view.highScore}</p>
                {view.isNewRecord && <p className={styles.newRecord}>创造新纪录！</p>}
                <div className={styles.overlayActions}>
                  <button type="button" onClick={startGame} className={styles.restartBtn}>
                    再来一局
                  </button>
                </div>
              </div>
            </div>
          )}

          {view.status === 'gameover' && (
            <div className={styles.boardOverlay}>
              <div className={styles.message}>
                <h3>游戏结束</h3>
                <p>最终得分: {view.score}</p>
                <p>最高分: {view.highScore}</p>
                {view.isNewRecord && <p className={styles.newRecord}>创造新纪录！</p>}
                <div className={styles.overlayActions}>
                  <button type="button" onClick={startGame} className={styles.restartBtn}>
                    重新开始
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className={styles.controls}>
          <div className={styles.instructions}>
            <p>🎮 方向键 / WASD / 滑动: 控制方向</p>
            <p>⏸️ 空格 / P: 暂停/继续 · Esc: 暂停/退出</p>
          </div>
        </div>
      </div>
    </div>
  )
}
