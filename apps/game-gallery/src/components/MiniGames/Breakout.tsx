import React, { useCallback, useEffect, useRef, useState } from 'react'
import classNames from 'classnames'
import {
  GameModal,
  getMiniGameMeta,
  readMiniGameHighScore,
  useHiDpiCanvas,
  writeMiniGameHighScore,
  type GameModalHint,
} from './shared'
import styles from './Breakout.module.scss'

// 逻辑坐标系与整数对称砖阵常量（10 * 52 + 9 * 6 + 2 * 13 = 600）
const CANVAS_WIDTH = 600
const CANVAS_HEIGHT = 500
const PADDLE_HEIGHT = 12
const PADDLE_BOTTOM_MARGIN = 12
const PADDLE_Y = CANVAS_HEIGHT - PADDLE_HEIGHT - PADDLE_BOTTOM_MARGIN
const BALL_RADIUS = 7

const BRICK_COLS = 10
const BRICK_WIDTH = 52
const BRICK_HEIGHT = 18
const BRICK_GAP = 6
const BRICK_OFFSET_LEFT = 13
const BRICK_OFFSET_TOP = 48

// 物理与数值常量（全部采用秒制 px/s）
const MAX_FRAME_DT = 0.05
const MAX_STEP_DIST = 3.5
const PADDLE_KEYBOARD_SPEED = 540
const MAX_BALL_SPEED = 520
const BRICK_SPEED_RAMP = 2.5
const MAX_PADDLE_BOUNCE_RAD = (62 * Math.PI) / 180
const MIN_PADDLE_UP_SIN = Math.sin((18 * Math.PI) / 180)
const MIN_BRICK_VERTICAL_SIN = Math.sin((12 * Math.PI) / 180)
const PADDLE_SPIN_FACTOR = 0.15

const INITIAL_LIVES = 3
const CLEAR_LIFE_BONUS = 200
const CHIP_DAMAGE_SCORE = 5

const MAX_BALLS = 3
const MAX_CAPSULES = 6
const CAPSULE_DROP_CHANCE = 0.12
const CAPSULE_WIDTH = 34
const CAPSULE_HEIGHT = 14
const CAPSULE_FALL_SPEED = 135
const WIDE_PADDLE_BONUS = 28
const MAX_PADDLE_WIDTH = 148
const WIDE_PADDLE_DURATION = 12
const SLOW_SPEED_FACTOR = 0.8
const SLOW_MIN_LEVEL_RATIO = 0.85

const HIT_FLASH_MS = 80
const PADDLE_DIP_MS = 80

export type GameStatus = 'ready' | 'playing' | 'paused' | 'levelClear' | 'won' | 'lost'
export type BrickTier = 1 | 2 | 3
export type CapsuleKind = 'wide' | 'multi' | 'slow'

export interface Brick {
  id: number
  row: number
  col: number
  x: number
  y: number
  width: number
  height: number
  hp: number
  maxHp: BrickTier
  alive: boolean
  /** 最近一次受击时间戳（performance.now()），供受击高亮与裂纹渲染衔接 */
  hitFlashAt: number
}

export interface Ball {
  active: boolean
  x: number
  y: number
  vx: number
  vy: number
  speed: number
}

export interface PaddleState {
  x: number
  y: number
  width: number
  baseWidth: number
  height: number
  /** 挡板瞬时横向速度（px/s），用于切球控角加成 */
  vx: number
  /** 最近一次接球时间戳（performance.now()），供弹性反馈衔接 */
  hitAt: number
  /** 宽板增益剩余秒数 */
  wideBuffRemaining: number
}

export interface Capsule {
  active: boolean
  kind: CapsuleKind
  x: number
  y: number
  vy: number
  width: number
  height: number
}

export interface BreakoutEngineState {
  status: GameStatus
  levelIndex: number
  score: number
  highScore: number
  lives: number
  combo: number
  comboMultiplier: number
  aliveBricks: number
  bricksBrokenInLevel: number
  paddle: PaddleState
  /** 预留挡板受击时间戳（与 paddle.hitAt 同步），便于美术特效钩子直接读取 */
  paddleHitAt: number
  lastBrickBreakAt: number
  lastLifeLostAt: number
  lastClearBonus: number
  launchAngleOffset: number
  balls: Ball[]
  bricks: Brick[]
  capsules: Capsule[]
}

interface LevelConfig {
  name: string
  ballSpeed: number
  paddleWidth: number
  brickPattern: readonly (readonly (0 | BrickTier)[])[]
}

interface HudSnapshot {
  status: GameStatus
  levelIndex: number
  score: number
  highScore: number
  lives: number
  combo: number
  comboMultiplier: number
  activeBalls: number
  wideBuffActive: boolean
  lastClearBonus: number
}

const BRICK_BASE_SCORE: Record<BrickTier, number> = {
  1: 10,
  2: 25,
  3: 50,
}

const BRICK_TIER_COLORS: Record<BrickTier, { fill: string; border: string; inner: string }> = {
  1: { fill: '#38bdf8', border: '#7dd3fc', inner: '#0284c7' },
  2: { fill: '#818cf8', border: '#a5b4fc', inner: '#4f46e5' },
  3: { fill: '#c084fc', border: '#e9d5ff', inner: '#9333ea' },
}

const CAPSULE_VISUALS: Record<CapsuleKind, { bg: string; border: string; label: string }> = {
  wide: { bg: '#0ea5e9', border: '#7dd3fc', label: 'W' },
  multi: { bg: '#a855f7', border: '#e9d5ff', label: '×3' },
  slow: { bg: '#f59e0b', border: '#fde68a', label: 'S' },
}

// 递进关卡阵列：L1（50砖 / 70HP）→ L2（52砖 / 104HP）→ L3（54砖 / 126HP）
const LEVELS: readonly LevelConfig[] = [
  {
    name: '第一关：入门破冰',
    ballSpeed: 270,
    paddleWidth: 104,
    brickPattern: [
      [2, 2, 2, 2, 2, 2, 2, 2, 2, 2],
      [0, 2, 2, 2, 2, 2, 2, 2, 2, 0],
      [1, 1, 2, 1, 1, 1, 1, 2, 1, 1],
      [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      [0, 1, 1, 1, 1, 1, 1, 1, 1, 0],
      [0, 0, 1, 1, 0, 0, 1, 1, 0, 0],
    ],
  },
  {
    name: '第二关：堡垒通道',
    ballSpeed: 320,
    paddleWidth: 96,
    brickPattern: [
      [3, 3, 3, 3, 3, 3, 3, 3, 3, 3],
      [3, 2, 0, 3, 3, 3, 3, 0, 2, 3],
      [2, 2, 0, 2, 2, 2, 2, 0, 2, 2],
      [2, 2, 0, 2, 1, 1, 2, 0, 2, 2],
      [2, 1, 0, 1, 2, 2, 1, 0, 1, 2],
      [1, 1, 0, 1, 1, 1, 1, 0, 1, 1],
      [0, 0, 1, 0, 0, 0, 0, 1, 0, 0],
    ],
  },
  {
    name: '第三关：棱镜矩阵',
    ballSpeed: 370,
    paddleWidth: 88,
    brickPattern: [
      [0, 2, 2, 3, 3, 3, 3, 2, 2, 0],
      [2, 2, 3, 3, 3, 3, 3, 3, 2, 2],
      [2, 3, 3, 3, 3, 3, 3, 3, 3, 2],
      [2, 2, 3, 3, 3, 3, 3, 3, 2, 2],
      [1, 2, 2, 2, 2, 2, 2, 2, 2, 1],
      [0, 1, 1, 0, 2, 2, 0, 1, 1, 0],
    ],
  },
]

const BREAKOUT_HINTS: readonly GameModalHint[] = [
  { keys: ['←', '→'], label: '或 A/D 移板' },
  { keys: ['拖动'], label: '鼠标/触屏控板' },
  { keys: ['Space'], label: '发球 / 继续' },
  { keys: ['P'], label: '暂停' },
]

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value
}

function getComboMultiplier(combo: number): number {
  if (combo >= 7) return 3
  if (combo >= 4) return 2
  if (combo >= 2) return 1.5
  return 1
}

function pickLaunchAngleOffset(): number {
  // 剔除 [-12°, +12°] 纯垂直死区，随机落在 [-38°, -12°] 或 [+12°, +38°]
  const deg = 12 + Math.random() * 26
  const sign = Math.random() < 0.5 ? -1 : 1
  return (sign * deg * Math.PI) / 180
}

function createBricksForLevel(levelIndex: number): Brick[] {
  const level = LEVELS[levelIndex] ?? LEVELS[0]
  const bricks: Brick[] = []
  let id = 0

  for (let row = 0; row < level.brickPattern.length; row++) {
    const patternRow = level.brickPattern[row]
    for (let col = 0; col < BRICK_COLS; col++) {
      const tier = patternRow[col]
      if (tier && tier > 0) {
        bricks.push({
          id: id++,
          row,
          col,
          x: BRICK_OFFSET_LEFT + col * (BRICK_WIDTH + BRICK_GAP),
          y: BRICK_OFFSET_TOP + row * (BRICK_HEIGHT + BRICK_GAP),
          width: BRICK_WIDTH,
          height: BRICK_HEIGHT,
          hp: tier,
          maxHp: tier,
          alive: true,
          hitFlashAt: -1000,
        })
      }
    }
  }

  return bricks
}

function createBallPool(): Ball[] {
  const pool: Ball[] = []
  for (let i = 0; i < MAX_BALLS; i++) {
    pool.push({
      active: false,
      x: CANVAS_WIDTH * 0.5,
      y: PADDLE_Y - BALL_RADIUS,
      vx: 0,
      vy: 0,
      speed: LEVELS[0].ballSpeed,
    })
  }
  return pool
}

function createCapsulePool(): Capsule[] {
  const pool: Capsule[] = []
  for (let i = 0; i < MAX_CAPSULES; i++) {
    pool.push({
      active: false,
      kind: 'wide',
      x: 0,
      y: 0,
      vy: CAPSULE_FALL_SPEED,
      width: CAPSULE_WIDTH,
      height: CAPSULE_HEIGHT,
    })
  }
  return pool
}

function countActiveBalls(balls: readonly Ball[]): number {
  let count = 0
  for (let i = 0; i < balls.length; i++) {
    if (balls[i].active) count += 1
  }
  return count
}

function createInitialEngineState(initialHighScore: number): BreakoutEngineState {
  const level = LEVELS[0]
  const bricks = createBricksForLevel(0)
  const balls = createBallPool()
  const paddleX = Math.round((CANVAS_WIDTH - level.paddleWidth) * 0.5)

  balls[0].active = true
  balls[0].x = paddleX + level.paddleWidth * 0.5
  balls[0].y = PADDLE_Y - BALL_RADIUS
  balls[0].vx = 0
  balls[0].vy = 0
  balls[0].speed = level.ballSpeed

  return {
    status: 'ready',
    levelIndex: 0,
    score: 0,
    highScore: initialHighScore,
    lives: INITIAL_LIVES,
    combo: 0,
    comboMultiplier: 1,
    aliveBricks: bricks.length,
    bricksBrokenInLevel: 0,
    paddle: {
      x: paddleX,
      y: PADDLE_Y,
      width: level.paddleWidth,
      baseWidth: level.paddleWidth,
      height: PADDLE_HEIGHT,
      vx: 0,
      hitAt: -1000,
      wideBuffRemaining: 0,
    },
    paddleHitAt: -1000,
    lastBrickBreakAt: -1000,
    lastLifeLostAt: -1000,
    lastClearBonus: 0,
    launchAngleOffset: pickLaunchAngleOffset(),
    balls,
    bricks,
    capsules: createCapsulePool(),
  }
}

function makeHudSnapshot(engine: BreakoutEngineState): HudSnapshot {
  return {
    status: engine.status,
    levelIndex: engine.levelIndex,
    score: engine.score,
    highScore: engine.highScore,
    lives: engine.lives,
    combo: engine.combo,
    comboMultiplier: engine.comboMultiplier,
    activeBalls: countActiveBalls(engine.balls),
    wideBuffActive: engine.paddle.wideBuffRemaining > 0,
    lastClearBonus: engine.lastClearBonus,
  }
}

function dockSingleBallOnPaddle(engine: BreakoutEngineState, resetPaddleCenter: boolean): void {
  const level = LEVELS[engine.levelIndex] ?? LEVELS[0]
  const paddle = engine.paddle

  paddle.baseWidth = level.paddleWidth
  paddle.width = level.paddleWidth
  paddle.wideBuffRemaining = 0
  paddle.vx = 0

  if (resetPaddleCenter) {
    paddle.x = Math.round((CANVAS_WIDTH - paddle.width) * 0.5)
  } else {
    paddle.x = clamp(paddle.x, 0, CANVAS_WIDTH - paddle.width)
  }

  for (let i = 0; i < engine.balls.length; i++) {
    const ball = engine.balls[i]
    ball.active = i === 0
    ball.vx = 0
    ball.vy = 0
    ball.speed = level.ballSpeed
    ball.x = paddle.x + paddle.width * 0.5
    ball.y = PADDLE_Y - BALL_RADIUS
  }

  for (let i = 0; i < engine.capsules.length; i++) {
    engine.capsules[i].active = false
  }

  engine.launchAngleOffset = pickLaunchAngleOffset()
}

function normalizeBallVelocity(ball: Ball, minVerticalSin: number): void {
  const speed = ball.speed
  const mag = Math.hypot(ball.vx, ball.vy)
  if (mag < 1e-6) {
    ball.vx = speed * Math.sin(0.35)
    ball.vy = -speed * Math.cos(0.35)
    return
  }

  let vx = (ball.vx / mag) * speed
  let vy = (ball.vy / mag) * speed
  const minAbsVy = speed * minVerticalSin

  if (Math.abs(vy) < minAbsVy) {
    const vySign = vy === 0 ? -1 : vy > 0 ? 1 : -1
    vy = vySign * minAbsVy
    const horizMag = Math.sqrt(Math.max(0, speed * speed - vy * vy))
    const vxSign = vx >= 0 ? 1 : -1
    vx = vxSign * horizMag
  }

  ball.vx = vx
  ball.vy = vy
}

function spawnCapsule(engine: BreakoutEngineState, x: number, y: number): void {
  let slot: Capsule | null = null
  for (let i = 0; i < engine.capsules.length; i++) {
    if (!engine.capsules[i].active) {
      slot = engine.capsules[i]
      break
    }
  }
  if (!slot) return

  const roll = Math.random()
  const kind: CapsuleKind = roll < 1 / 3 ? 'wide' : roll < 2 / 3 ? 'multi' : 'slow'
  slot.active = true
  slot.kind = kind
  slot.x = clamp(x, CAPSULE_WIDTH * 0.5 + 4, CANVAS_WIDTH - CAPSULE_WIDTH * 0.5 - 4)
  slot.y = y
  slot.vy = CAPSULE_FALL_SPEED
}

function applyCapsuleEffect(engine: BreakoutEngineState, kind: CapsuleKind): void {
  const level = LEVELS[engine.levelIndex] ?? LEVELS[0]
  const paddle = engine.paddle

  if (kind === 'wide') {
    const prevWidth = paddle.width
    const nextWidth = Math.min(MAX_PADDLE_WIDTH, paddle.baseWidth + WIDE_PADDLE_BONUS)
    paddle.width = nextWidth
    paddle.x = clamp(paddle.x - (nextWidth - prevWidth) * 0.5, 0, CANVAS_WIDTH - nextWidth)
    paddle.wideBuffRemaining = WIDE_PADDLE_DURATION
    return
  }

  if (kind === 'slow') {
    const minSlowSpeed = level.ballSpeed * SLOW_MIN_LEVEL_RATIO
    for (let i = 0; i < engine.balls.length; i++) {
      const ball = engine.balls[i]
      if (!ball.active) continue
      const nextSpeed = Math.max(minSlowSpeed, ball.speed * SLOW_SPEED_FACTOR)
      ball.speed = nextSpeed
      normalizeBallVelocity(ball, MIN_BRICK_VERTICAL_SIN)
    }
    return
  }

  // multi：分裂补足至最多 3 球同屏
  let source: Ball | null = null
  for (let i = 0; i < engine.balls.length; i++) {
    if (engine.balls[i].active) {
      source = engine.balls[i]
      break
    }
  }
  if (!source) return

  const baseAngle = Math.atan2(source.vy, source.vx)
  const spreadAngles = [-0.34, 0.34]
  let spreadIdx = 0

  for (let i = 0; i < engine.balls.length; i++) {
    const slot = engine.balls[i]
    if (slot.active) continue
    const offset = spreadAngles[spreadIdx % spreadAngles.length]
    spreadIdx += 1
    const angle = baseAngle + offset
    slot.active = true
    slot.x = clamp(source.x, BALL_RADIUS + 2, CANVAS_WIDTH - BALL_RADIUS - 2)
    slot.y = clamp(source.y, BALL_RADIUS + 2, PADDLE_Y - BALL_RADIUS - 2)
    slot.speed = source.speed
    slot.vx = Math.cos(angle) * slot.speed
    slot.vy = Math.sin(angle) * slot.speed
    normalizeBallVelocity(slot, MIN_BRICK_VERTICAL_SIN)
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w * 0.5, h * 0.5)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

function renderBreakoutFrame(
  ctx: CanvasRenderingContext2D,
  engine: BreakoutEngineState,
  now: number
): void {
  // 1. 深色底板（零 shadowBlur 热路径）
  ctx.fillStyle = '#0b0e17'
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

  // 2. 绘制砖块（清晰区分 1HP / 2HP / 3HP 与受损状态）
  const bricks = engine.bricks
  for (let i = 0; i < bricks.length; i++) {
    const brick = bricks[i]
    if (!brick.alive) continue

    const palette = BRICK_TIER_COLORS[brick.maxHp]
    const damaged = brick.hp < brick.maxHp
    const flashing = now - brick.hitFlashAt < HIT_FLASH_MS

    drawRoundedRectPath(ctx, brick.x, brick.y, brick.width, brick.height, 4)
    ctx.fillStyle = damaged ? palette.inner : palette.fill
    ctx.fill()

    // 顶部细高光条，强化砖块立体边缘
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)'
    ctx.fillRect(brick.x + 2, brick.y + 1, brick.width - 4, 2)

    // 边框：剩余多血量砖块使用清晰亮边
    ctx.strokeStyle = brick.hp > 1 ? palette.border : 'rgba(255, 255, 255, 0.28)'
    ctx.lineWidth = brick.hp > 1 ? 1.5 : 1
    ctx.stroke()

    // 受损裂纹折线提示
    if (damaged) {
      ctx.beginPath()
      ctx.moveTo(brick.x + brick.width * 0.28, brick.y + 2)
      ctx.lineTo(brick.x + brick.width * 0.44, brick.y + brick.height * 0.52)
      ctx.lineTo(brick.x + brick.width * 0.36, brick.y + brick.height - 2)
      if (brick.maxHp === 3 && brick.hp === 1) {
        ctx.moveTo(brick.x + brick.width * 0.72, brick.y + 2)
        ctx.lineTo(brick.x + brick.width * 0.58, brick.y + brick.height * 0.58)
        ctx.lineTo(brick.x + brick.width * 0.68, brick.y + brick.height - 2)
      }
      ctx.strokeStyle = 'rgba(11, 14, 23, 0.78)'
      ctx.lineWidth = 1.4
      ctx.stroke()
    }

    // 血量指示圆点（1HP 无点，2HP 显示 2 点，3HP 显示 3 点，随受击减少）
    if (brick.maxHp > 1) {
      const pipSpacing = 7
      const startX = brick.x + brick.width * 0.5 - (brick.maxHp - 1) * pipSpacing * 0.5
      const pipY = brick.y + brick.height * 0.5 + 0.5
      for (let p = 0; p < brick.maxHp; p++) {
        ctx.beginPath()
        ctx.arc(startX + p * pipSpacing, pipY, 2, 0, Math.PI * 2)
        ctx.fillStyle = p < brick.hp ? 'rgba(255, 255, 255, 0.92)' : 'rgba(11, 14, 23, 0.5)'
        ctx.fill()
      }
    }

    // 受击 80ms 瞬时闪白
    if (flashing) {
      drawRoundedRectPath(ctx, brick.x, brick.y, brick.width, brick.height, 4)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
      ctx.fill()
    }
  }

  // 3. 绘制掉落增益胶囊
  const capsules = engine.capsules
  ctx.font = 'bold 10px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let i = 0; i < capsules.length; i++) {
    const cap = capsules[i]
    if (!cap.active) continue
    const vis = CAPSULE_VISUALS[cap.kind]
    const cx = cap.x - cap.width * 0.5
    const cy = cap.y - cap.height * 0.5

    drawRoundedRectPath(ctx, cx, cy, cap.width, cap.height, 7)
    ctx.fillStyle = vis.bg
    ctx.fill()
    ctx.strokeStyle = vis.border
    ctx.lineWidth = 1.2
    ctx.stroke()

    ctx.fillStyle = '#ffffff'
    ctx.fillText(vis.label, cap.x, cap.y + 0.5)
  }

  // 4. 待发球虚线瞄准方向指示
  if (engine.status === 'ready') {
    const primaryBall = engine.balls[0]
    if (primaryBall && primaryBall.active) {
      const aimLen = 46
      const endX = primaryBall.x + Math.sin(engine.launchAngleOffset) * aimLen
      const endY = primaryBall.y - Math.cos(engine.launchAngleOffset) * aimLen

      ctx.save()
      ctx.setLineDash([4, 4])
      ctx.beginPath()
      ctx.moveTo(primaryBall.x, primaryBall.y - BALL_RADIUS - 2)
      ctx.lineTo(endX, endY)
      ctx.strokeStyle = 'rgba(129, 140, 248, 0.72)'
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.restore()
    }
  }

  // 5. 绘制挡板（含宽板状态色与受击 2px 轻压反馈）
  const paddle = engine.paddle
  const dipOffset = now - paddle.hitAt < PADDLE_DIP_MS ? 2 : 0
  const paddleDrawY = paddle.y + dipOffset

  drawRoundedRectPath(ctx, paddle.x, paddleDrawY, paddle.width, paddle.height, 6)
  ctx.fillStyle = paddle.wideBuffRemaining > 0 ? '#38bdf8' : '#e2e8f0'
  ctx.fill()
  ctx.strokeStyle = paddle.wideBuffRemaining > 0 ? '#bae6fd' : '#818cf8'
  ctx.lineWidth = 1.5
  ctx.stroke()

  // 6. 绘制球体
  const balls = engine.balls
  for (let i = 0; i < balls.length; i++) {
    const ball = balls[i]
    if (!ball.active) continue

    ctx.beginPath()
    ctx.arc(ball.x, ball.y, BALL_RADIUS, 0, Math.PI * 2)
    ctx.fillStyle = '#ffffff'
    ctx.fill()

    ctx.beginPath()
    ctx.arc(ball.x - 1.5, ball.y - 1.5, BALL_RADIUS * 0.38, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(125, 211, 252, 0.85)'
    ctx.fill()
  }
}

export const Breakout: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const breakoutMeta = getMiniGameMeta('breakout')
  const boardContainerRef = useRef<HTMLDivElement | null>(null)

  const [initialEngine] = useState<BreakoutEngineState>(() =>
    createInitialEngineState(readMiniGameHighScore('breakout') ?? 0)
  )
  const engineRef = useRef<BreakoutEngineState>(initialEngine)
  const [hud, setHud] = useState<HudSnapshot>(() => makeHudSnapshot(initialEngine))

  const keysRef = useRef({ left: false, right: false })
  const activePointerIdRef = useRef<number | null>(null)
  const touchServePendingRef = useRef(false)
  const lastFrameTimeRef = useRef<number | null>(null)
  const lastFramePaddleXRef = useRef<number>(initialEngine.paddle.x)
  const rafIdRef = useRef<number | null>(null)

  const { canvasRef, metrics, getContext, clientToLogical } = useHiDpiCanvas({
    logicalWidth: CANVAS_WIDTH,
    logicalHeight: CANVAS_HEIGHT,
    containerRef: boardContainerRef,
  })

  const drawCurrentFrame = useCallback(
    (ctxOverride?: CanvasRenderingContext2D | null) => {
      const ctx = ctxOverride ?? getContext()
      if (!ctx) return
      renderBreakoutFrame(ctx, engineRef.current, performance.now())
    },
    [getContext]
  )

  const syncHud = useCallback((engine: BreakoutEngineState) => {
    const next = makeHudSnapshot(engine)
    setHud((prev) => {
      if (
        prev.status === next.status &&
        prev.levelIndex === next.levelIndex &&
        prev.score === next.score &&
        prev.highScore === next.highScore &&
        prev.lives === next.lives &&
        prev.combo === next.combo &&
        prev.comboMultiplier === next.comboMultiplier &&
        prev.activeBalls === next.activeBalls &&
        prev.wideBuffActive === next.wideBuffActive &&
        prev.lastClearBonus === next.lastClearBonus
      ) {
        return prev
      }
      return next
    })
  }, [])

  const persistHighScoreIfNeeded = useCallback((engine: BreakoutEngineState) => {
    if (engine.score > engine.highScore) {
      const saved = writeMiniGameHighScore('breakout', engine.score)
      engine.highScore = saved !== null ? Math.max(engine.score, saved) : engine.score
    }
  }, [])

  const clearInputs = useCallback(() => {
    keysRef.current.left = false
    keysRef.current.right = false
    activePointerIdRef.current = null
    touchServePendingRef.current = false
  }, [])

  const launchBall = useCallback(() => {
    const engine = engineRef.current
    if (!engine || engine.status !== 'ready') return

    const level = LEVELS[engine.levelIndex] ?? LEVELS[0]
    const primary = engine.balls[0]
    primary.active = true
    primary.x = engine.paddle.x + engine.paddle.width * 0.5
    primary.y = PADDLE_Y - BALL_RADIUS
    primary.speed = level.ballSpeed
    primary.vx = level.ballSpeed * Math.sin(engine.launchAngleOffset)
    primary.vy = -level.ballSpeed * Math.cos(engine.launchAngleOffset)

    engine.status = 'playing'
    lastFrameTimeRef.current = null
    lastFramePaddleXRef.current = engine.paddle.x
    syncHud(engine)
    drawCurrentFrame()
  }, [drawCurrentFrame, syncHud])

  const pauseGame = useCallback(() => {
    const engine = engineRef.current
    if (!engine || engine.status !== 'playing') return
    engine.status = 'paused'
    engine.paddle.vx = 0
    clearInputs()
    lastFrameTimeRef.current = null
    syncHud(engine)
    drawCurrentFrame()
  }, [clearInputs, drawCurrentFrame, syncHud])

  const resumeGame = useCallback(() => {
    const engine = engineRef.current
    if (!engine || engine.status !== 'paused') return
    clearInputs()
    engine.status = 'playing'
    engine.paddle.vx = 0
    lastFrameTimeRef.current = null
    lastFramePaddleXRef.current = engine.paddle.x
    syncHud(engine)
    drawCurrentFrame()
  }, [clearInputs, drawCurrentFrame, syncHud])

  const togglePause = useCallback(() => {
    const engine = engineRef.current
    if (!engine) return
    if (engine.status === 'playing') {
      pauseGame()
    } else if (engine.status === 'paused') {
      resumeGame()
    }
  }, [pauseGame, resumeGame])

  const loadLevel = useCallback(
    (levelIndex: number, resetProgress: boolean) => {
      const engine = engineRef.current
      if (!engine) return

      const clampedIndex = clamp(levelIndex, 0, LEVELS.length - 1)
      clearInputs()

      if (resetProgress) {
        engine.score = 0
        engine.lives = INITIAL_LIVES
      }

      engine.levelIndex = clampedIndex
      engine.combo = 0
      engine.comboMultiplier = 1
      engine.bricksBrokenInLevel = 0
      engine.lastClearBonus = 0
      engine.bricks = createBricksForLevel(clampedIndex)
      engine.aliveBricks = engine.bricks.length
      engine.status = 'ready'
      dockSingleBallOnPaddle(engine, true)

      lastFrameTimeRef.current = null
      lastFramePaddleXRef.current = engine.paddle.x
      syncHud(engine)
      drawCurrentFrame()
    },
    [clearInputs, drawCurrentFrame, syncHud]
  )

  const nextLevel = useCallback(() => {
    const engine = engineRef.current
    if (!engine) return
    if (engine.levelIndex < LEVELS.length - 1) {
      loadLevel(engine.levelIndex + 1, false)
    } else {
      loadLevel(0, true)
    }
  }, [loadLevel])

  const restartGame = useCallback(() => {
    loadLevel(0, true)
  }, [loadLevel])

  // 原子级单帧物理推进（秒制 dt + 子步进防穿模 + 精确 Circle-vs-AABB + MTV）
  const stepSimulation = useCallback(
    (engine: BreakoutEngineState, dt: number, now: number): boolean => {
      const paddle = engine.paddle
      const prevFramePaddleX = lastFramePaddleXRef.current
      let hudDirty = false

      // 1. 键盘移板（秒制 540 px/s，严格钳制至 [0, CANVAS_WIDTH - paddle.width]）
      const keyDir = (keysRef.current.right ? 1 : 0) - (keysRef.current.left ? 1 : 0)
      if (keyDir !== 0) {
        paddle.x = clamp(
          paddle.x + keyDir * PADDLE_KEYBOARD_SPEED * dt,
          0,
          CANVAS_WIDTH - paddle.width
        )
      }

      // 计算平滑后的挡板瞬时横向速度（兼容鼠标/触控指针移动与键盘移动）
      if (dt > 1e-5) {
        const rawVx = (paddle.x - prevFramePaddleX) / dt
        paddle.vx = clamp(paddle.vx * 0.45 + rawVx * 0.55, -900, 900)
      }
      lastFramePaddleXRef.current = paddle.x

      // 待发球态：小球紧贴挡板顶面随板选位
      if (engine.status === 'ready') {
        const primary = engine.balls[0]
        if (primary && primary.active) {
          primary.x = paddle.x + paddle.width * 0.5
          primary.y = PADDLE_Y - BALL_RADIUS
        }
        return false
      }

      if (engine.status !== 'playing') {
        return false
      }

      // 2. 宽板限时增益计时
      if (paddle.wideBuffRemaining > 0) {
        paddle.wideBuffRemaining -= dt
        if (paddle.wideBuffRemaining <= 0) {
          const prevW = paddle.width
          paddle.wideBuffRemaining = 0
          paddle.width = paddle.baseWidth
          paddle.x = clamp(
            paddle.x + (prevW - paddle.baseWidth) * 0.5,
            0,
            CANVAS_WIDTH - paddle.baseWidth
          )
          lastFramePaddleXRef.current = paddle.x
          hudDirty = true
        }
      }

      // 3. 更新掉落胶囊 & 挡板拾取检测
      const capsules = engine.capsules
      for (let i = 0; i < capsules.length; i++) {
        const cap = capsules[i]
        if (!cap.active) continue
        cap.y += cap.vy * dt

        const halfW = cap.width * 0.5
        const halfH = cap.height * 0.5
        if (
          cap.x + halfW >= paddle.x &&
          cap.x - halfW <= paddle.x + paddle.width &&
          cap.y + halfH >= paddle.y &&
          cap.y - halfH <= paddle.y + paddle.height
        ) {
          cap.active = false
          applyCapsuleEffect(engine, cap.kind)
          hudDirty = true
          continue
        }

        if (cap.y - halfH > CANVAS_HEIGHT) {
          cap.active = false
        }
      }

      // 4. 对所有在场活跃球执行子步进物理碰撞（MAX_STEP_DIST = 3.5px）
      const balls = engine.balls
      const bricks = engine.bricks
      const level = LEVELS[engine.levelIndex] ?? LEVELS[0]
      const minBallSpeed = level.ballSpeed * SLOW_MIN_LEVEL_RATIO

      for (let bIdx = 0; bIdx < balls.length; bIdx++) {
        const ball = balls[bIdx]
        if (!ball.active) continue

        const stepDist = Math.hypot(ball.vx, ball.vy) * dt
        const steps = Math.max(1, Math.ceil(stepDist / MAX_STEP_DIST))
        const subDt = dt / steps

        for (let s = 0; s < steps; s++) {
          ball.x += ball.vx * subDt
          ball.y += ball.vy * subDt

          // 左右墙与顶墙碰撞：同步坐标钳制 + 定向速度符号
          if (ball.x - BALL_RADIUS < 0) {
            ball.x = BALL_RADIUS
            ball.vx = Math.abs(ball.vx)
          } else if (ball.x + BALL_RADIUS > CANVAS_WIDTH) {
            ball.x = CANVAS_WIDTH - BALL_RADIUS
            ball.vx = -Math.abs(ball.vx)
          }

          if (ball.y - BALL_RADIUS < 0) {
            ball.y = BALL_RADIUS
            ball.vy = Math.abs(ball.vy)
          }

          // 挡板碰撞：精确 Circle-vs-AABB（包含 ±7px 球半径）+ 顶面推离 + ±62° 反弹 + 15% 挡板切速
          if (ball.vy > 0 && ball.y <= paddle.y + paddle.height) {
            const pClosestX = clamp(ball.x, paddle.x, paddle.x + paddle.width)
            const pClosestY = clamp(ball.y, paddle.y, paddle.y + paddle.height)
            const pdx = ball.x - pClosestX
            const pdy = ball.y - pClosestY

            if (pdx * pdx + pdy * pdy <= BALL_RADIUS * BALL_RADIUS) {
              ball.y = paddle.y - BALL_RADIUS
              paddle.hitAt = now
              engine.paddleHitAt = now

              if (engine.combo !== 0) {
                engine.combo = 0
                engine.comboMultiplier = 1
                hudDirty = true
              }

              const paddleCenter = paddle.x + paddle.width * 0.5
              const hitOffset = clamp((ball.x - paddleCenter) / (paddle.width * 0.5), -1, 1)
              const bounceAngle = hitOffset * MAX_PADDLE_BOUNCE_RAD
              const speed = clamp(ball.speed, minBallSpeed, MAX_BALL_SPEED)

              let nextVx = speed * Math.sin(bounceAngle) + paddle.vx * PADDLE_SPIN_FACTOR
              let nextVy = -Math.abs(speed * Math.cos(bounceAngle))

              const mag = Math.hypot(nextVx, nextVy) || speed
              nextVx = (nextVx / mag) * speed
              nextVy = (nextVy / mag) * speed

              const minUpVy = -speed * MIN_PADDLE_UP_SIN
              if (nextVy > minUpVy) {
                nextVy = minUpVy
                const horizMag = Math.sqrt(Math.max(0, speed * speed - nextVy * nextVy))
                nextVx = (nextVx >= 0 ? 1 : -1) * horizMag
              }

              ball.speed = speed
              ball.vx = nextVx
              ball.vy = nextVy
            }
          }

          // 砖块碰撞：Circle-vs-AABB + MTV 推离 + 同子步共面双砖轴合并（防二次反转卡球）
          let hitAnyBrick = false
          let flipX = false
          let flipY = false
          let pushPosX = 0
          let pushNegX = 0
          let pushPosY = 0
          let pushNegY = 0
          let clearedLevel = false

          for (let k = 0; k < bricks.length; k++) {
            const brick = bricks[k]
            if (!brick.alive) continue

            if (
              ball.x + BALL_RADIUS < brick.x ||
              ball.x - BALL_RADIUS > brick.x + brick.width ||
              ball.y + BALL_RADIUS < brick.y ||
              ball.y - BALL_RADIUS > brick.y + brick.height
            ) {
              continue
            }

            const closestX = clamp(ball.x, brick.x, brick.x + brick.width)
            const closestY = clamp(ball.y, brick.y, brick.y + brick.height)
            const dx = ball.x - closestX
            const dy = ball.y - closestY
            const distSq = dx * dx + dy * dy

            if (distSq > BALL_RADIUS * BALL_RADIUS) {
              continue
            }

            hitAnyBrick = true
            let px = 0
            let py = 0

            if (distSq > 1e-8) {
              const dist = Math.sqrt(distSq)
              const overlap = BALL_RADIUS - dist + 0.01
              const nx = dx / dist
              const ny = dy / dist
              px = nx * overlap
              py = ny * overlap

              if (Math.abs(nx) > Math.abs(ny) + 1e-4) {
                if ((nx > 0 && ball.vx < 0) || (nx < 0 && ball.vx > 0)) {
                  flipX = true
                }
              } else if (Math.abs(ny) > Math.abs(nx) + 1e-4) {
                if ((ny > 0 && ball.vy < 0) || (ny < 0 && ball.vy > 0)) {
                  flipY = true
                }
              } else {
                if (nx * ball.vx < 0) flipX = true
                if (ny * ball.vy < 0) flipY = true
              }
            } else {
              // 球心已刺入砖块内部：取四边最小穿透深度推离并反转对应轴
              const penLeft = ball.x - brick.x + BALL_RADIUS + 0.01
              const penRight = brick.x + brick.width - ball.x + BALL_RADIUS + 0.01
              const penTop = ball.y - brick.y + BALL_RADIUS + 0.01
              const penBottom = brick.y + brick.height - ball.y + BALL_RADIUS + 0.01
              const minPen = Math.min(penLeft, penRight, penTop, penBottom)

              if (minPen === penLeft) {
                px = -penLeft
                if (ball.vx > 0) flipX = true
              } else if (minPen === penRight) {
                px = penRight
                if (ball.vx < 0) flipX = true
              } else if (minPen === penTop) {
                py = -penTop
                if (ball.vy > 0) flipY = true
              } else {
                py = penBottom
                if (ball.vy < 0) flipY = true
              }
            }

            if (px > 0) {
              if (px > pushPosX) pushPosX = px
            } else if (px < pushNegX) {
              pushNegX = px
            }

            if (py > 0) {
              if (py > pushPosY) pushPosY = py
            } else if (py < pushNegY) {
              pushNegY = py
            }

            // 结算多级血量伤害
            brick.hp -= 1
            brick.hitFlashAt = now
            hudDirty = true

            if (brick.hp > 0) {
              engine.score += CHIP_DAMAGE_SCORE
              persistHighScoreIfNeeded(engine)
            } else {
              brick.alive = false
              engine.aliveBricks -= 1
              engine.bricksBrokenInLevel += 1
              engine.lastBrickBreakAt = now
              engine.combo += 1
              engine.comboMultiplier = getComboMultiplier(engine.combo)

              const gained = Math.round(BRICK_BASE_SCORE[brick.maxHp] * engine.comboMultiplier)
              engine.score += gained
              persistHighScoreIfNeeded(engine)

              // 随碎砖与连击微加速，全局严格上限 520 px/s
              const rampBoost = engine.combo >= 3 ? BRICK_SPEED_RAMP + 0.75 : BRICK_SPEED_RAMP
              ball.speed = Math.min(MAX_BALL_SPEED, ball.speed + rampBoost)

              if (engine.aliveBricks > 0 && Math.random() < CAPSULE_DROP_CHANCE) {
                spawnCapsule(engine, brick.x + brick.width * 0.5, brick.y + brick.height * 0.5)
              }

              if (engine.aliveBricks <= 0) {
                clearedLevel = true
                break
              }
            }
          }

          if (hitAnyBrick) {
            const netPushX = pushPosX + pushNegX
            const netPushY = pushPosY + pushNegY
            ball.x = clamp(ball.x + netPushX, BALL_RADIUS, CANVAS_WIDTH - BALL_RADIUS)
            ball.y = Math.max(BALL_RADIUS, ball.y + netPushY)

            // 同一子步内每条轴最多翻转一次；若法线切向未触发翻转，兜底按主推离轴翻转
            if (!flipX && !flipY) {
              if (Math.abs(netPushX) > Math.abs(netPushY)) {
                flipX = true
              } else {
                flipY = true
              }
            }

            if (flipX) ball.vx = -ball.vx
            if (flipY) ball.vy = -ball.vy

            normalizeBallVelocity(ball, MIN_BRICK_VERTICAL_SIN)
          }

          // 原子同帧清场结算（彻底杜绝 100ms setTimeout 死后过关竞态）
          if (clearedLevel) {
            for (let i = 0; i < balls.length; i++) {
              balls[i].vx = 0
              balls[i].vy = 0
            }
            for (let i = 0; i < capsules.length; i++) {
              capsules[i].active = false
            }
            paddle.wideBuffRemaining = 0
            paddle.width = paddle.baseWidth
            paddle.vx = 0

            const clearBonus = engine.lives * CLEAR_LIFE_BONUS
            engine.lastClearBonus = clearBonus
            engine.score += clearBonus
            engine.combo = 0
            engine.comboMultiplier = 1
            persistHighScoreIfNeeded(engine)

            engine.status = engine.levelIndex < LEVELS.length - 1 ? 'levelClear' : 'won'
            clearInputs()
            return true
          }

          // 球跌出底边：先停用该球，等所有球均跌出后再扣命
          if (ball.y > CANVAS_HEIGHT + BALL_RADIUS) {
            ball.active = false
            ball.vx = 0
            ball.vy = 0
            hudDirty = true
            break
          }
        }
      }

      // 5. 全部在场球均跌出底边时扣 1 命
      if (countActiveBalls(balls) === 0) {
        engine.lives -= 1
        engine.combo = 0
        engine.comboMultiplier = 1
        engine.lastLifeLostAt = now
        hudDirty = true

        if (engine.lives <= 0) {
          engine.lives = 0
          engine.status = 'lost'
          for (let i = 0; i < capsules.length; i++) {
            capsules[i].active = false
          }
          paddle.wideBuffRemaining = 0
          paddle.width = paddle.baseWidth
          paddle.vx = 0
          clearInputs()
          persistHighScoreIfNeeded(engine)
        } else {
          engine.status = 'ready'
          dockSingleBallOnPaddle(engine, false)
          lastFramePaddleXRef.current = engine.paddle.x
        }
      }

      return hudDirty
    },
    [clearInputs, persistHighScoreIfNeeded]
  )

  // 持久 rAF 主循环：仅在 ready / playing 态运行，永不因碎砖销毁重建
  const isLoopActive = hud.status === 'ready' || hud.status === 'playing'

  useEffect(() => {
    drawCurrentFrame()

    if (!isLoopActive) {
      lastFrameTimeRef.current = null
      return
    }

    let cancelled = false

    const tick = (now: number) => {
      if (cancelled) return
      const engine = engineRef.current
      if (!engine) return

      const prevTime = lastFrameTimeRef.current
      lastFrameTimeRef.current = now
      const dt =
        prevTime === null ? 0 : Math.min(Math.max(0, (now - prevTime) / 1000), MAX_FRAME_DT)

      const hudChanged = stepSimulation(engine, dt, now)
      if (hudChanged) {
        syncHud(engine)
      }

      const ctx = getContext()
      if (ctx) {
        renderBreakoutFrame(ctx, engine, now)
      }

      if (engine.status === 'ready' || engine.status === 'playing') {
        rafIdRef.current = window.requestAnimationFrame(tick)
      } else {
        rafIdRef.current = null
      }
    }

    rafIdRef.current = window.requestAnimationFrame(tick)

    return () => {
      cancelled = true
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current)
        rafIdRef.current = null
      }
    }
  }, [drawCurrentFrame, getContext, isLoopActive, stepSimulation, syncHud])

  // 画布尺寸或 DPR 变化时立即重绘当前帧（含暂停/结算态）
  useEffect(() => {
    drawCurrentFrame()
  }, [drawCurrentFrame, metrics])

  // 切后台 / 失焦自动暂停并清空方向键状态，防止切回粘连漂移
  useEffect(() => {
    const handleBackgroundPause = () => {
      keysRef.current.left = false
      keysRef.current.right = false
      activePointerIdRef.current = null
      touchServePendingRef.current = false

      const engine = engineRef.current
      if (engine && engine.status === 'playing') {
        engine.status = 'paused'
        engine.paddle.vx = 0
        lastFrameTimeRef.current = null
        syncHud(engine)
        drawCurrentFrame()
      }
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        handleBackgroundPause()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('blur', handleBackgroundPause)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('blur', handleBackgroundPause)
    }
  }, [drawCurrentFrame, syncHud])

  // 键盘事件（支持 ArrowLeft/Right、A/D、Space/Enter、P，前置 preventDefault 防滚屏）
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const engine = engineRef.current
      if (!engine) return

      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        if (engine.status === 'ready' || engine.status === 'playing') {
          keysRef.current.left = true
        }
        return
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault()
        if (engine.status === 'ready' || engine.status === 'playing') {
          keysRef.current.right = true
        }
        return
      }

      if (e.key === 'a' || e.key === 'A') {
        if (engine.status === 'ready' || engine.status === 'playing') {
          keysRef.current.left = true
        }
        return
      }

      if (e.key === 'd' || e.key === 'D') {
        if (engine.status === 'ready' || engine.status === 'playing') {
          keysRef.current.right = true
        }
        return
      }

      if (e.key === 'p' || e.key === 'P') {
        if (engine.status === 'playing' || engine.status === 'paused') {
          e.preventDefault()
          togglePause()
        }
        return
      }

      if (e.key === ' ' || e.key === 'Enter') {
        // 若焦点在按钮上，交由原生按钮点击处理避免重复触发
        if (e.target instanceof HTMLButtonElement) {
          return
        }
        if (e.key === ' ') {
          e.preventDefault()
        }

        if (engine.status === 'ready') {
          e.preventDefault()
          launchBall()
        } else if (engine.status === 'paused') {
          e.preventDefault()
          resumeGame()
        } else if (engine.status === 'levelClear') {
          e.preventDefault()
          nextLevel()
        } else if (engine.status === 'won' || engine.status === 'lost') {
          e.preventDefault()
          restartGame()
        }
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        keysRef.current.left = false
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        keysRef.current.right = false
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
    }
  }, [launchBall, nextLevel, restartGame, resumeGame, togglePause])

  // 统一 Pointer Events：精确按 Canvas 缩放比映射逻辑坐标 + setPointerCapture 贴边防脱手
  const updatePaddleFromClientX = useCallback(
    (clientX: number, clientY: number) => {
      const engine = engineRef.current
      if (!engine) return
      if (engine.status !== 'ready' && engine.status !== 'playing') return

      const logical = clientToLogical(clientX, clientY)
      const paddle = engine.paddle
      paddle.x = clamp(logical.x - paddle.width * 0.5, 0, CANVAS_WIDTH - paddle.width)

      if (engine.status === 'ready') {
        const primary = engine.balls[0]
        if (primary && primary.active) {
          primary.x = paddle.x + paddle.width * 0.5
          primary.y = PADDLE_Y - BALL_RADIUS
        }
      }
    },
    [clientToLogical]
  )

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const engine = engineRef.current
    if (!engine) return
    if (engine.status !== 'ready' && engine.status !== 'playing') return
    if (e.pointerType === 'mouse' && e.button !== 0) return

    activePointerIdRef.current = e.pointerId
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // 某些合成指针事件不支持 setPointerCapture，安全忽略
    }

    updatePaddleFromClientX(e.clientX, e.clientY)

    if (engine.status === 'ready') {
      if (e.pointerType === 'mouse') {
        launchBall()
      } else {
        // 触控/触控笔允许先拖动选位，松手或轻触即发球
        touchServePendingRef.current = true
      }
    }
  }

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const engine = engineRef.current
    if (!engine) return
    if (engine.status !== 'ready' && engine.status !== 'playing') return

    if (e.pointerType !== 'mouse' && activePointerIdRef.current !== e.pointerId) {
      return
    }
    updatePaddleFromClientX(e.clientX, e.clientY)
  }

  const handleCanvasPointerEnd = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current === e.pointerId) {
      activePointerIdRef.current = null
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId)
        }
      } catch {
        // 忽略释放异常
      }
    }

    if (e.type === 'pointerup' && touchServePendingRef.current) {
      touchServePendingRef.current = false
      const engine = engineRef.current
      if (engine && engine.status === 'ready') {
        launchBall()
      }
    } else if (e.type === 'pointercancel') {
      touchServePendingRef.current = false
    }
  }

  const currentLevel = LEVELS[hud.levelIndex] ?? LEVELS[0]
  const canTogglePause = hud.status === 'playing' || hud.status === 'paused'

  const headerActions = (
    <>
      <button
        type="button"
        className={styles.headerBtn}
        disabled={!canTogglePause}
        onClick={(e) => {
          e.currentTarget.blur()
          togglePause()
        }}
      >
        {hud.status === 'paused' ? '继续' : '暂停'}
      </button>
      <button
        type="button"
        className={styles.headerBtn}
        onClick={(e) => {
          e.currentTarget.blur()
          restartGame()
        }}
      >
        重开
      </button>
    </>
  )

  return (
    <GameModal
      title={`打砖块 · ${currentLevel.name}`}
      categoryLabel={breakoutMeta?.categoryLabel ?? '街机'}
      accentColor={breakoutMeta?.accent ?? '#6366f1'}
      accentRgb={breakoutMeta?.accentRgb ?? '99, 102, 241'}
      headerActions={headerActions}
      hints={BREAKOUT_HINTS}
      maxWidth={648}
      compactBody
      onClose={onClose}
    >
      <div className={styles.stageShell}>
        <div className={styles.statsBar} aria-label="游戏状态栏">
          <div className={styles.stat}>
            <span className={styles.statLabel}>得分</span>
            <strong className={styles.statValue}>{hud.score.toLocaleString()}</strong>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>最高</span>
            <strong className={styles.statValue}>{hud.highScore.toLocaleString()}</strong>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>关卡</span>
            <strong className={styles.statValue}>
              {hud.levelIndex + 1}/{LEVELS.length}
            </strong>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>生命</span>
            <strong className={styles.statValue}>{hud.lives}</strong>
          </div>
          <div className={classNames(styles.stat, { [styles.statHot]: hud.comboMultiplier > 1 })}>
            <span className={styles.statLabel}>连击</span>
            <strong className={styles.statValue}>
              {hud.combo > 0 ? `${hud.combo} (×${hud.comboMultiplier})` : '×1'}
            </strong>
          </div>
        </div>

        <div className={styles.boardViewport} ref={boardContainerRef}>
          <canvas
            ref={canvasRef}
            className={classNames(styles.canvas, {
              [styles.canvasPlaying]: hud.status === 'playing',
            })}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerEnd}
            onPointerCancel={handleCanvasPointerEnd}
          />

          {/* 待发球浮层：不拦截画布移动与点击发球，同时提供显式可点击按钮 */}
          {hud.status === 'ready' && (
            <div className={styles.readyPromptLayer}>
              <div className={styles.readyBanner}>
                <span className={styles.readyText}>移动挡板选位 · 点击画布或按钮发球</span>
                <button
                  type="button"
                  className={styles.primaryBtn}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation()
                    e.currentTarget.blur()
                    launchBall()
                  }}
                >
                  点击发球
                </button>
              </div>
            </div>
          )}

          {hud.status === 'paused' && (
            <div className={styles.messageOverlay}>
              <div className={styles.messageCard}>
                <h3>游戏已暂停</h3>
                <p>按 P / Space 或点击下方按钮继续</p>
                <div className={styles.actionRow}>
                  <button
                    type="button"
                    className={styles.primaryBtn}
                    onClick={(e) => {
                      e.currentTarget.blur()
                      resumeGame()
                    }}
                  >
                    继续游戏
                  </button>
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    onClick={(e) => {
                      e.currentTarget.blur()
                      restartGame()
                    }}
                  >
                    重新开始
                  </button>
                </div>
              </div>
            </div>
          )}

          {hud.status === 'levelClear' && (
            <div className={styles.messageOverlay}>
              <div className={styles.messageCard}>
                <h3>关卡完成！</h3>
                <p>
                  剩余生命奖励 <strong>+{hud.lastClearBonus}</strong>
                </p>
                <p>
                  当前得分 <strong>{hud.score.toLocaleString()}</strong>
                </p>
                <div className={styles.actionRow}>
                  <button
                    type="button"
                    className={styles.primaryBtn}
                    onClick={(e) => {
                      e.currentTarget.blur()
                      nextLevel()
                    }}
                  >
                    下一关
                  </button>
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    onClick={(e) => {
                      e.currentTarget.blur()
                      restartGame()
                    }}
                  >
                    重新开始
                  </button>
                </div>
              </div>
            </div>
          )}

          {hud.status === 'won' && (
            <div className={styles.messageOverlay}>
              <div className={styles.messageCard}>
                <h3 className={styles.winTitle}>恭喜全部通关！</h3>
                <p>
                  剩余生命奖励 <strong>+{hud.lastClearBonus}</strong>
                </p>
                <p>
                  最终得分 <strong>{hud.score.toLocaleString()}</strong> · 最高分{' '}
                  <strong>{hud.highScore.toLocaleString()}</strong>
                </p>
                <div className={styles.actionRow}>
                  <button
                    type="button"
                    className={styles.primaryBtn}
                    onClick={(e) => {
                      e.currentTarget.blur()
                      restartGame()
                    }}
                  >
                    再来一局
                  </button>
                </div>
              </div>
            </div>
          )}

          {hud.status === 'lost' && (
            <div className={styles.messageOverlay}>
              <div className={styles.messageCard}>
                <h3>游戏结束</h3>
                <p>
                  最终得分 <strong>{hud.score.toLocaleString()}</strong> · 最高分{' '}
                  <strong>{hud.highScore.toLocaleString()}</strong>
                </p>
                <div className={styles.actionRow}>
                  <button
                    type="button"
                    className={styles.primaryBtn}
                    onClick={(e) => {
                      e.currentTarget.blur()
                      restartGame()
                    }}
                  >
                    重新开始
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
