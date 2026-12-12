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
  tickIntervalMs: number
}

interface EatBurstEffect {
  id: number
  x: number
  y: number
  delta: number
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
const SCORE_PER_FOOD = 10
const EAT_BURST_DURATION_MS = 680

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
  const isTouch = engine.isTouchMode || engine.isCoarsePointer
  return {
    snake: engine.snake,
    food: engine.food,
    status: engine.status,
    score: engine.score,
    highScore: engine.highScore,
    isNewRecord: engine.isNewRecord,
    eatenCount: engine.eatenCount,
    facingDirection: engine.lastMovedDir,
    tickIntervalMs: getTickIntervalMs(engine.eatenCount, isTouch),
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
    tickIntervalMs: getTickIntervalMs(0, isCoarsePointer()),
  }
}

function getCellPositionStyle(x: number, y: number): React.CSSProperties {
  return {
    '--x': x,
    '--y': y,
  } as React.CSSProperties
}

function getSegmentVisualStyle(
  index: number,
  total: number,
  x: number,
  y: number
): React.CSSProperties {
  const progress = total <= 1 ? 0 : index / (total - 1)

  // 头部亮翡翠 #34d399 -> 中段翠绿 #22c55e -> 尾端深青绿 #15803d
  let r: number
  let g: number
  let b: number
  if (progress <= 0.5) {
    const t = progress * 2
    r = Math.round(52 + (34 - 52) * t)
    g = Math.round(211 + (197 - 211) * t)
    b = Math.round(153 + (94 - 153) * t)
  } else {
    const t = (progress - 0.5) * 2
    r = Math.round(34 + (21 - 34) * t)
    g = Math.round(197 + (128 - 197) * t)
    b = Math.round(94 + (61 - 94) * t)
  }

  // 尾部最后 2~3 节自然圆润收细
  let scale = 0.92
  if (index === 0) {
    scale = 1
  } else {
    const distFromTail = total - 1 - index
    if (distFromTail === 0) {
      scale = 0.64
    } else if (distFromTail === 1) {
      scale = 0.78
    } else if (distFromTail === 2) {
      scale = 0.86
    }
  }

  const glowAlpha = (0.4 - progress * 0.25).toFixed(2)
  return {
    '--x': x,
    '--y': y,
    '--seg-scale': scale,
    '--seg-color': `rgb(${r}, ${g}, ${b})`,
    '--seg-glow': `rgba(${r}, ${g}, ${b}, ${glowAlpha})`,
  } as React.CSSProperties
}

const CloseIcon: React.FC = () => (
  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M4 4L12 12M12 4L4 12" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
  </svg>
)

const ExpandIcon: React.FC = () => (
  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M9.5 2.5H13.5V6.5M6.5 13.5H2.5V9.5M13.25 2.75L9.25 6.75M2.75 13.25L6.75 9.25"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

const CollapseIcon: React.FC = () => (
  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M10 6H13.5M10 6V2.5M6 10H2.5M6 10V13.5M10.25 5.75L13.5 2.5M5.75 10.25L2.5 13.5"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

const DirectionHintIcon: React.FC = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M8 2.25L10.25 4.75H5.75L8 2.25ZM8 13.75L5.75 11.25H10.25L8 13.75ZM2.25 8L4.75 5.75V10.25L2.25 8ZM13.75 8L11.25 10.25V5.75L13.75 8Z"
      fill="currentColor"
    />
  </svg>
)

const PauseHintIcon: React.FC = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="4" y="3" width="2.75" height="10" rx="1" fill="currentColor" />
    <rect x="9.25" y="3" width="2.75" height="10" rx="1" fill="currentColor" />
  </svg>
)

const SwipeHintIcon: React.FC = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M3 8H13M13 8L10 5M13 8L10 11M3 8L6 5M3 8L6 11"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

const TrophyBadgeIcon: React.FC = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M5 2.5H11V6.5C11 8.15685 9.65685 9.5 8 9.5C6.34315 9.5 5 8.15685 5 6.5V2.5Z"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <path
      d="M5 3.75H3V5.25C3 6.2165 3.7835 7 4.75 7H5M11 3.75H13V5.25C13 6.2165 12.2165 7 11.25 7H11"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M8 9.5V12.5M5.5 13H10.5"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
  </svg>
)

const SnakeEmblemIcon: React.FC = () => (
  <svg width="34" height="34" viewBox="0 0 36 36" fill="none" aria-hidden="true">
    <path
      d="M8 26H19C22.3137 26 25 23.3137 25 20C25 16.6863 22.3137 14 19 14H15C11.6863 14 9 11.3137 9 8C9 7.44772 9.44772 7 10 7H22"
      stroke="url(#snakeEmblemGrad)"
      strokeWidth="4.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="22.5" cy="7" r="3.4" fill="#34d399" />
    <circle cx="23.4" cy="6.1" r="1" fill="#090d16" />
    <circle cx="29.5" cy="7" r="2.7" fill="#f43f5e" />
    <circle cx="28.6" cy="6.1" r="0.75" fill="#ffe4e6" />
    <defs>
      <linearGradient
        id="snakeEmblemGrad"
        x1="8"
        y1="26"
        x2="25"
        y2="7"
        gradientUnits="userSpaceOnUse"
      >
        <stop stopColor="#15803d" />
        <stop offset="0.5" stopColor="#22c55e" />
        <stop offset="1" stopColor="#34d399" />
      </linearGradient>
    </defs>
  </svg>
)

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
  const [roundId, setRoundId] = useState(0)
  const [eatBursts, setEatBursts] = useState<EatBurstEffect[]>([])
  const [isExpanded, setIsExpanded] = useState(false)
  const engineRef = useRef<SnakeEngineState | null>(null)
  const touchGestureRef = useRef<TouchGestureState | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeBtnRef = useRef<HTMLButtonElement>(null)
  const prevEatenCountRef = useRef(0)
  const prevScoreRef = useRef(0)
  const nextBurstIdRef = useRef(1)
  const burstTimersRef = useRef<Set<number>>(new Set())

  const clearEatBursts = useCallback(() => {
    burstTimersRef.current.forEach((timerId) => {
      window.clearTimeout(timerId)
    })
    burstTimersRef.current.clear()
    setEatBursts([])
  }, [])

  const getEngine = useCallback((): SnakeEngineState => {
    if (!engineRef.current) {
      engineRef.current = createIdleEngineState(readHighScore())
    }
    return engineRef.current
  }, [])

  const syncView = useCallback((engine: SnakeEngineState) => {
    if (engine.eatenCount > prevEatenCountRef.current) {
      const head = engine.snake[0]
      const delta = Math.max(SCORE_PER_FOOD, engine.score - prevScoreRef.current)
      if (head) {
        const burstId = nextBurstIdRef.current
        nextBurstIdRef.current += 1
        setEatBursts((prev) => [...prev.slice(-4), { id: burstId, x: head.x, y: head.y, delta }])
        const timerId = window.setTimeout(() => {
          burstTimersRef.current.delete(timerId)
          setEatBursts((prev) => prev.filter((item) => item.id !== burstId))
        }, EAT_BURST_DURATION_MS)
        burstTimersRef.current.add(timerId)
      }
    }
    prevEatenCountRef.current = engine.eatenCount
    prevScoreRef.current = engine.score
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
    prevEatenCountRef.current = 0
    prevScoreRef.current = 0
    clearEatBursts()
    setRoundId((prev) => prev + 1)
    syncView(engine)
    dialogRef.current?.focus()
  }, [clearEatBursts, getEngine, syncView])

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

  // 弹窗挂载时锁定背景滚动并聚焦对话框，卸载时精确恢复并清理飘字计时器
  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialogRef.current?.focus()
    const timers = burstTimersRef.current

    return () => {
      document.body.style.overflow = previousOverflow
      timers.forEach((timerId) => {
        window.clearTimeout(timerId)
      })
      timers.clear()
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

  const headSegment = view.snake[0]
  const isNearFood =
    view.status === 'playing' &&
    view.food !== null &&
    headSegment !== undefined &&
    Math.abs(headSegment.x - view.food.x) + Math.abs(headSegment.y - view.food.y) <= 3

  const stepTransitionMs = Math.max(40, Math.round(view.tickIntervalMs * 0.84))
  const gridStyle = {
    '--step-ms': `${stepTransitionMs}ms`,
  } as React.CSSProperties

  return (
    <div
      ref={dialogRef}
      className={`${styles.overlay} ${isExpanded ? styles.overlayExpanded : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="贪吃蛇"
      tabIndex={-1}
    >
      <div
        className={`${styles.gameContainer} ${isExpanded ? styles.gameContainerExpanded : ''}`}
        data-status={view.status}
        data-expanded={isExpanded ? 'true' : 'false'}
      >
        <div className={styles.header}>
          <div className={styles.titleGroup}>
            <span className={styles.accentDot} aria-hidden="true" />
            <h2>贪吃蛇</h2>
            <span className={styles.boardBadge}>20×20</span>
          </div>
          <div className={styles.headerActions}>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur()
                setIsExpanded((prev) => !prev)
                dialogRef.current?.focus()
              }}
              className={`${styles.expandBtn} ${isExpanded ? styles.expandBtnActive : ''}`}
              aria-label="切换宽屏沉浸模式"
              aria-pressed={isExpanded}
              title={isExpanded ? '还原默认窗口' : '切换宽屏沉浸模式'}
            >
              {isExpanded ? <CollapseIcon /> : <ExpandIcon />}
            </button>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              className={styles.closeBtn}
              aria-label="关闭游戏"
            >
              <CloseIcon />
            </button>
          </div>
        </div>

        <div className={styles.scoreBoard}>
          <div className={styles.scoreGroup}>
            <div className={styles.score}>
              <span className={styles.scoreLabel}>得分</span>
              <span
                key={view.score}
                className={styles.scoreValue}
                data-scored={view.score > 0 ? 'true' : undefined}
              >
                {view.score}
              </span>
            </div>
            <div className={styles.highScore}>
              <span className={styles.scoreLabel}>最高分</span>
              <span className={styles.highScoreValue}>{view.highScore}</span>
            </div>
          </div>
          <div className={styles.scoreActionSlot}>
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
        </div>

        <div className={styles.boardFrame} data-status={view.status}>
          <div ref={gridRef} className={styles.grid} data-status={view.status} style={gridStyle}>
            {/* 蛇身 */}
            {view.snake.map((segment, index) => {
              const isHead = index === 0
              return (
                <div
                  key={`${roundId}-${index}`}
                  className={`${styles.snakeSegment} ${isHead ? styles.head : ''}`}
                  data-head={isHead ? 'true' : undefined}
                  data-facing={isHead ? view.facingDirection.toLowerCase() : undefined}
                  data-near-food={isHead && isNearFood ? 'true' : undefined}
                  style={getSegmentVisualStyle(index, view.snake.length, segment.x, segment.y)}
                >
                  <span className={styles.snakeBodyPart} aria-hidden="true" />
                  {isHead && (
                    <>
                      <span className={styles.snakeEyes} aria-hidden="true">
                        <span className={styles.snakeEye} />
                        <span className={styles.snakeEye} />
                      </span>
                      <span className={styles.snakeTongue} aria-hidden="true" />
                    </>
                  )}
                </div>
              )
            })}

            {/* 食物 */}
            {view.food && (
              <div
                key={`${roundId}-${view.food.x}-${view.food.y}`}
                className={styles.food}
                style={getCellPositionStyle(view.food.x, view.food.y)}
              >
                <span className={styles.foodCore} aria-hidden="true" />
              </div>
            )}

            {/* 进食正反馈飘字与微粒扩散层（纯视觉装饰） */}
            {eatBursts.map((burst) => (
              <div
                key={burst.id}
                className={styles.eatBurst}
                style={getCellPositionStyle(burst.x, burst.y)}
                aria-hidden="true"
              >
                <span className={styles.burstRing} />
                <span className={styles.burstSparks} />
                <span className={styles.scorePopup}>+{burst.delta}</span>
              </div>
            ))}

            {/* 游戏状态覆盖层 */}
            {view.status === 'idle' && (
              <div className={styles.boardOverlay} data-status="idle">
                <div className={styles.message}>
                  <div className={styles.emblemWrap}>
                    <SnakeEmblemIcon />
                  </div>
                  <h3>准备出发</h3>
                  <p>使用方向键 / WASD 或滑动屏幕控制方向</p>
                  <p className={styles.subHint}>按空格键、回车或点击按钮立即开始</p>
                  <div className={styles.overlayActions}>
                    <button type="button" onClick={startGame} className={styles.restartBtn}>
                      开始游戏
                    </button>
                  </div>
                </div>
              </div>
            )}

            {view.status === 'paused' && (
              <div className={styles.boardOverlay} data-status="paused">
                <div className={styles.message}>
                  <h3>游戏暂停</h3>
                  <p>按空格键或 P 键继续当前对局</p>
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
              <div className={styles.boardOverlay} data-status="won">
                <div className={styles.message}>
                  <h3>恭喜通关！</h3>
                  <div className={styles.resultStats}>
                    <p>
                      最终得分: <strong>{view.score}</strong>
                    </p>
                    <p>
                      最高分: <strong>{view.highScore}</strong>
                    </p>
                  </div>
                  {view.isNewRecord && (
                    <p className={styles.newRecord}>
                      <TrophyBadgeIcon />
                      <span>创造新纪录！</span>
                    </p>
                  )}
                  <div className={styles.overlayActions}>
                    <button type="button" onClick={startGame} className={styles.restartBtn}>
                      再来一局
                    </button>
                  </div>
                </div>
              </div>
            )}

            {view.status === 'gameover' && (
              <div className={styles.boardOverlay} data-status="gameover">
                <div className={styles.message}>
                  <h3>游戏结束</h3>
                  <div className={styles.resultStats}>
                    <p>
                      最终得分: <strong>{view.score}</strong>
                    </p>
                    <p>
                      最高分: <strong>{view.highScore}</strong>
                    </p>
                  </div>
                  {view.isNewRecord && (
                    <p className={styles.newRecord}>
                      <TrophyBadgeIcon />
                      <span>创造新纪录！</span>
                    </p>
                  )}
                  <div className={styles.overlayActions}>
                    <button type="button" onClick={startGame} className={styles.restartBtn}>
                      重新开始
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className={styles.controls}>
          <div className={styles.instructions}>
            <div className={styles.hintCapsule}>
              <span className={styles.hintIcon}>
                <DirectionHintIcon />
              </span>
              <span className={styles.keyCaps}>
                <kbd className={styles.kbd}>↑</kbd>
                <kbd className={styles.kbd}>↓</kbd>
                <kbd className={styles.kbd}>←</kbd>
                <kbd className={styles.kbd}>→</kbd>
              </span>
              <span className={styles.hintDivider}>/</span>
              <kbd className={styles.kbd}>WASD</kbd>
              <span className={styles.hintText}>移动</span>
            </div>

            <div className={styles.hintCapsule}>
              <span className={styles.hintIcon}>
                <PauseHintIcon />
              </span>
              <kbd className={styles.kbd}>Space</kbd>
              <span className={styles.hintDivider}>/</span>
              <kbd className={styles.kbd}>P</kbd>
              <span className={styles.hintText}>暂停</span>
              <span className={styles.hintDot} aria-hidden="true" />
              <kbd className={styles.kbd}>Esc</kbd>
              <span className={styles.hintText}>退出</span>
            </div>

            <div className={`${styles.hintCapsule} ${styles.touchHint}`}>
              <span className={styles.hintIcon}>
                <SwipeHintIcon />
              </span>
              <span className={styles.hintText}>滑动棋盘控向 · 轻触开始</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
