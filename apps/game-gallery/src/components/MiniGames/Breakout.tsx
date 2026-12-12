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
const PADDLE_SPRING_MS = 140
const SHAKE_DURATION_MS = 100
const LIFE_FLASH_MS = 280

// 离屏精灵与零 GC 分配特效常量
const BRICK_SPRITE_PAD = 6
const BALL_SPRITE_RADIUS = 16
const CAPSULE_SPRITE_PAD = 6
const TRAIL_LENGTH = 10
const TRAIL_SAMPLE_INTERVAL = 0.012
const MAX_PARTICLES = 80
const MAX_FLOATING_TEXTS = 16
const MAX_RIPPLES = 4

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

interface BrickVisualPalette {
  glow: string
  top: string
  mid: string
  bottom: string
  rim: string
  shardPrimary: string
  shardHighlight: string
}

const BRICK_TIER_PALETTES: Record<BrickTier, readonly BrickVisualPalette[]> = {
  // index 0 = intact (maxHp), index 1 = 1 damage taken, index 2 = 2 damage taken
  1: [
    {
      glow: 'rgba(56, 189, 248, 0.45)',
      top: '#7dd3fc',
      mid: '#38bdf8',
      bottom: '#0284c7',
      rim: 'rgba(224, 242, 254, 0.74)',
      shardPrimary: '#38bdf8',
      shardHighlight: '#bae6fd',
    },
  ],
  2: [
    {
      glow: 'rgba(129, 140, 248, 0.48)',
      top: '#a5b4fc',
      mid: '#818cf8',
      bottom: '#4338ca',
      rim: 'rgba(224, 231, 255, 0.8)',
      shardPrimary: '#818cf8',
      shardHighlight: '#c7d2fe',
    },
    {
      glow: 'rgba(99, 102, 241, 0.34)',
      top: '#818cf8',
      mid: '#4f46e5',
      bottom: '#312e81',
      rim: 'rgba(165, 180, 252, 0.56)',
      shardPrimary: '#818cf8',
      shardHighlight: '#c7d2fe',
    },
  ],
  3: [
    {
      glow: 'rgba(192, 132, 252, 0.54)',
      top: '#f0abfc',
      mid: '#c084fc',
      bottom: '#7e22ce',
      rim: 'rgba(250, 232, 255, 0.84)',
      shardPrimary: '#c084fc',
      shardHighlight: '#f5d0fe',
    },
    {
      glow: 'rgba(168, 85, 247, 0.42)',
      top: '#d8b4fe',
      mid: '#9333ea',
      bottom: '#581c87',
      rim: 'rgba(233, 213, 255, 0.64)',
      shardPrimary: '#c084fc',
      shardHighlight: '#f5d0fe',
    },
    {
      glow: 'rgba(147, 51, 234, 0.3)',
      top: '#a855f7',
      mid: '#6b21a8',
      bottom: '#3b0764',
      rim: 'rgba(216, 180, 254, 0.48)',
      shardPrimary: '#c084fc',
      shardHighlight: '#f5d0fe',
    },
  ],
}

const CAPSULE_VISUALS: Record<
  CapsuleKind,
  {
    top: string
    bottom: string
    border: string
    glow: string
    label: string
    pickupText: string
    pickupColor: string
  }
> = {
  wide: {
    top: '#38bdf8',
    bottom: '#0284c7',
    border: '#bae6fd',
    glow: 'rgba(56, 189, 248, 0.52)',
    label: 'W',
    pickupText: 'WIDE+',
    pickupColor: '#7dd3fc',
  },
  multi: {
    top: '#c084fc',
    bottom: '#7e22ce',
    border: '#f5d0fe',
    glow: 'rgba(192, 132, 252, 0.54)',
    label: '×3',
    pickupText: '×3 BALL',
    pickupColor: '#f0abfc',
  },
  slow: {
    top: '#fbbf24',
    bottom: '#d97706',
    border: '#fef08a',
    glow: 'rgba(251, 191, 36, 0.48)',
    label: 'S',
    pickupText: 'SLOW',
    pickupColor: '#fde68a',
  },
}

interface BallTrail {
  xs: Float32Array
  ys: Float32Array
  head: number
  count: number
  sampleAccum: number
}

interface CrystalParticle {
  active: boolean
  x: number
  y: number
  vx: number
  vy: number
  size: number
  angle: number
  vAngle: number
  life: number
  maxLife: number
  color: string
  highlight: string
  shape: 0 | 1
}

interface FloatingScoreText {
  active: boolean
  x: number
  y: number
  vy: number
  life: number
  maxLife: number
  text: string
  color: string
  scale: number
}

interface PaddleRipple {
  active: boolean
  x: number
  y: number
  life: number
  maxLife: number
  wide: boolean
}

interface BreakoutVfxState {
  trails: BallTrail[]
  particles: CrystalParticle[]
  particleCursor: number
  floatingTexts: FloatingScoreText[]
  textCursor: number
  ripples: PaddleRipple[]
  rippleCursor: number
  shakeStartAt: number
  shakeDuration: number
  shakeIntensity: number
}

interface BreakoutSpriteCache {
  dprKey: number
  bg: HTMLCanvasElement
  bricks: Record<string, HTMLCanvasElement>
  brickFlash: HTMLCanvasElement
  ball: HTMLCanvasElement
  paddleGlowNormal: HTMLCanvasElement
  paddleGlowWide: HTMLCanvasElement
  capsules: Record<CapsuleKind, HTMLCanvasElement>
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

function createOffscreenSurface(
  logicalWidth: number,
  logicalHeight: number,
  dpr: number
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D | null } {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(logicalWidth * dpr))
  canvas.height = Math.max(1, Math.ceil(logicalHeight * dpr))
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }
  return { canvas, ctx }
}

function buildBackgroundSprite(dpr: number): HTMLCanvasElement {
  const { canvas, ctx } = createOffscreenSurface(CANVAS_WIDTH, CANVAS_HEIGHT, dpr)
  if (!ctx) return canvas

  // 1. 深邃黑曜石靛夜基底 (#070913 → #0d1224)
  ctx.fillStyle = '#070913'
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

  const baseRadial = ctx.createRadialGradient(
    CANVAS_WIDTH * 0.5,
    CANVAS_HEIGHT * 0.58,
    24,
    CANVAS_WIDTH * 0.5,
    CANVAS_HEIGHT * 0.54,
    430
  )
  baseRadial.addColorStop(0, '#131a38')
  baseRadial.addColorStop(0.46, '#0d1224')
  baseRadial.addColorStop(1, '#070913')
  ctx.fillStyle = baseRadial
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

  // 2. 顶部棱镜墙柔和靛蓝漫射光场
  const wallAura = ctx.createRadialGradient(
    CANVAS_WIDTH * 0.5,
    118,
    10,
    CANVAS_WIDTH * 0.5,
    126,
    290
  )
  wallAura.addColorStop(0, 'rgba(99, 102, 241, 0.16)')
  wallAura.addColorStop(0.48, 'rgba(56, 189, 248, 0.055)')
  wallAura.addColorStop(1, 'rgba(7, 9, 19, 0)')
  ctx.fillStyle = wallAura
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

  // 3. 底部挡板区域微弱冰青能量辉光
  const deckGlow = ctx.createRadialGradient(
    CANVAS_WIDTH * 0.5,
    CANVAS_HEIGHT - 8,
    10,
    CANVAS_WIDTH * 0.5,
    CANVAS_HEIGHT - 8,
    240
  )
  deckGlow.addColorStop(0, 'rgba(56, 189, 248, 0.11)')
  deckGlow.addColorStop(0.55, 'rgba(129, 140, 248, 0.04)')
  deckGlow.addColorStop(1, 'rgba(7, 9, 19, 0)')
  ctx.fillStyle = deckGlow
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

  // 4. 极克制的精密透视能量暗格
  const vpX = CANVAS_WIDTH * 0.5
  const vpY = -360
  const vLineGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT)
  vLineGrad.addColorStop(0, 'rgba(56, 189, 248, 0.018)')
  vLineGrad.addColorStop(0.55, 'rgba(129, 140, 248, 0.048)')
  vLineGrad.addColorStop(1, 'rgba(56, 189, 248, 0.082)')
  ctx.strokeStyle = vLineGrad
  ctx.lineWidth = 1

  const colCount = 10
  for (let i = 0; i <= colCount; i++) {
    const bottomX = (CANVAS_WIDTH / colCount) * i
    const tTop = (0 - vpY) / (CANVAS_HEIGHT - vpY)
    const topX = vpX + (bottomX - vpX) * tTop
    ctx.beginPath()
    ctx.moveTo(topX, 0)
    ctx.lineTo(bottomX, CANVAS_HEIGHT)
    ctx.stroke()
  }

  // 透视深度横线（由上到下间距微增，营造纵深而不抢戏）
  const horizYs = [42, 84, 128, 176, 228, 286, 350, 420, 486]
  for (let i = 0; i < horizYs.length; i++) {
    const y = horizYs[i]
    const alpha = 0.028 + (i / (horizYs.length - 1)) * 0.048
    ctx.strokeStyle = `rgba(129, 140, 248, ${alpha.toFixed(3)})`
    ctx.beginPath()
    ctx.moveTo(0, y + 0.5)
    ctx.lineTo(CANVAS_WIDTH, y + 0.5)
    ctx.stroke()
  }

  // 5. 左右内壁霓虹能量导轨细线 & 顶边微镜面高光
  const leftRail = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT)
  leftRail.addColorStop(0, 'rgba(192, 132, 252, 0.22)')
  leftRail.addColorStop(0.5, 'rgba(129, 140, 248, 0.14)')
  leftRail.addColorStop(1, 'rgba(56, 189, 248, 0.26)')
  ctx.fillStyle = leftRail
  ctx.fillRect(0, 0, 1.5, CANVAS_HEIGHT)
  ctx.fillRect(CANVAS_WIDTH - 1.5, 0, 1.5, CANVAS_HEIGHT)

  const topRim = ctx.createLinearGradient(0, 0, CANVAS_WIDTH, 0)
  topRim.addColorStop(0, 'rgba(56, 189, 248, 0.08)')
  topRim.addColorStop(0.5, 'rgba(192, 132, 252, 0.28)')
  topRim.addColorStop(1, 'rgba(56, 189, 248, 0.08)')
  ctx.fillStyle = topRim
  ctx.fillRect(0, 0, CANVAS_WIDTH, 1.5)

  // 底部微弱警戒基准线
  const floorLine = ctx.createLinearGradient(0, 0, CANVAS_WIDTH, 0)
  floorLine.addColorStop(0, 'rgba(244, 63, 94, 0)')
  floorLine.addColorStop(0.5, 'rgba(244, 63, 94, 0.22)')
  floorLine.addColorStop(1, 'rgba(244, 63, 94, 0)')
  ctx.fillStyle = floorLine
  ctx.fillRect(0, CANVAS_HEIGHT - 2, CANVAS_WIDTH, 1)

  return canvas
}

function drawBrickCracks(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  damageStage: number
): void {
  const strokeCrackPass = (offsetX: number, offsetY: number, color: string, width: number) => {
    ctx.beginPath()
    // 1 级细裂纹：自顶边斜切折线贯通晶体
    ctx.moveTo(bx + bw * 0.29 + offsetX, by + 1.5 + offsetY)
    ctx.lineTo(bx + bw * 0.39 + offsetX, by + bh * 0.44 + offsetY)
    ctx.lineTo(bx + bw * 0.33 + offsetX, by + bh * 0.72 + offsetY)
    ctx.lineTo(bx + bw * 0.43 + offsetX, by + bh - 1.5 + offsetY)
    // 细微晶枝分叉
    ctx.moveTo(bx + bw * 0.39 + offsetX, by + bh * 0.44 + offsetY)
    ctx.lineTo(bx + bw * 0.51 + offsetX, by + bh * 0.32 + offsetY)

    // 2 级重裂纹：右侧新增深度交叉晶裂网络
    if (damageStage >= 2) {
      ctx.moveTo(bx + bw * 0.74 + offsetX, by + 1.5 + offsetY)
      ctx.lineTo(bx + bw * 0.64 + offsetX, by + bh * 0.42 + offsetY)
      ctx.lineTo(bx + bw * 0.71 + offsetX, by + bh * 0.74 + offsetY)
      ctx.lineTo(bx + bw * 0.6 + offsetX, by + bh - 1.5 + offsetY)
      ctx.moveTo(bx + bw * 0.64 + offsetX, by + bh * 0.42 + offsetY)
      ctx.lineTo(bx + bw * 0.53 + offsetX, by + bh * 0.62 + offsetY)
      ctx.lineTo(bx + bw * 0.43 + offsetX, by + bh * 0.56 + offsetY)
    }

    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.stroke()
  }

  // 先绘深邃裂谷，再错位叠加冰白折射亮边，呈现玻璃棱镜断裂质感
  strokeCrackPass(0, 0, 'rgba(7, 9, 19, 0.86)', 1.55)
  strokeCrackPass(0.75, 0.45, 'rgba(240, 249, 255, 0.58)', 0.75)
}

function buildBrickSprite(maxHp: BrickTier, hp: number, dpr: number): HTMLCanvasElement {
  const spriteW = BRICK_WIDTH + BRICK_SPRITE_PAD * 2
  const spriteH = BRICK_HEIGHT + BRICK_SPRITE_PAD * 2
  const { canvas, ctx } = createOffscreenSurface(spriteW, spriteH, dpr)
  if (!ctx) return canvas

  const damageStage = clamp(maxHp - hp, 0, maxHp - 1)
  const palettes = BRICK_TIER_PALETTES[maxHp]
  const palette = palettes[damageStage] ?? palettes[0]
  const bx = BRICK_SPRITE_PAD
  const by = BRICK_SPRITE_PAD
  const bw = BRICK_WIDTH
  const bh = BRICK_HEIGHT

  // 1. 离屏一次性预烘焙外圈柔光晕（热路径零 shadowBlur）
  ctx.save()
  ctx.shadowColor = palette.glow
  ctx.shadowBlur = 7.5
  ctx.shadowOffsetX = 0
  ctx.shadowOffsetY = 1
  drawRoundedRectPath(ctx, bx, by, bw, bh, 4.5)
  const bodyGrad = ctx.createLinearGradient(bx, by, bx + bw * 0.35, by + bh)
  bodyGrad.addColorStop(0, palette.top)
  bodyGrad.addColorStop(0.48, palette.mid)
  bodyGrad.addColorStop(1, palette.bottom)
  ctx.fillStyle = bodyGrad
  ctx.fill()
  ctx.restore()

  // 2. 棱镜玻璃内部斜切高光面与晶核渐变
  ctx.save()
  drawRoundedRectPath(ctx, bx, by, bw, bh, 4.5)
  ctx.clip()

  // 斜切折射亮面
  ctx.beginPath()
  ctx.moveTo(bx, by)
  ctx.lineTo(bx + bw * 0.62, by)
  ctx.lineTo(bx + bw * 0.38, by + bh)
  ctx.lineTo(bx, by + bh)
  ctx.closePath()
  const facetGrad = ctx.createLinearGradient(bx, by, bx + bw * 0.55, by + bh)
  facetGrad.addColorStop(0, 'rgba(255, 255, 255, 0.24)')
  facetGrad.addColorStop(1, 'rgba(255, 255, 255, 0.02)')
  ctx.fillStyle = facetGrad
  ctx.fill()

  // 顶部镜面内高光边
  const topBevel = ctx.createLinearGradient(bx, by, bx, by + 4)
  topBevel.addColorStop(0, 'rgba(255, 255, 255, 0.58)')
  topBevel.addColorStop(1, 'rgba(255, 255, 255, 0)')
  ctx.fillStyle = topBevel
  ctx.fillRect(bx + 1, by + 0.5, bw - 2, 3.5)

  // 底部深色折射内沿
  ctx.fillStyle = 'rgba(7, 9, 19, 0.28)'
  ctx.fillRect(bx, by + bh - 3, bw, 3)

  // 中央细微晶核亮带
  drawRoundedRectPath(ctx, bx + 5, by + 4.5, bw - 10, bh - 9, 2.5)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)'
  ctx.fill()

  // 受损折线裂纹层（hp < maxHp）
  if (damageStage > 0) {
    drawBrickCracks(ctx, bx, by, bw, bh, damageStage)
  }
  ctx.restore()

  // 3. 玻璃切面外框描边
  drawRoundedRectPath(ctx, bx + 0.5, by + 0.5, bw - 1, bh - 1, 4.2)
  ctx.strokeStyle = palette.rim
  ctx.lineWidth = hp > 1 ? 1.25 : 0.95
  ctx.stroke()

  // 4. 多血砖耐久晶点（2HP / 3HP）
  if (maxHp > 1) {
    const pipSpacing = 7.5
    const startX = bx + bw * 0.5 - (maxHp - 1) * pipSpacing * 0.5
    const pipY = by + bh * 0.5 + 0.5
    for (let p = 0; p < maxHp; p++) {
      const px = startX + p * pipSpacing
      const lit = p < hp
      ctx.beginPath()
      ctx.arc(px, pipY, lit ? 2.1 : 1.8, 0, Math.PI * 2)
      ctx.fillStyle = lit ? 'rgba(255, 255, 255, 0.94)' : 'rgba(7, 9, 19, 0.58)'
      ctx.fill()
      if (lit) {
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.7)'
        ctx.lineWidth = 0.7
        ctx.stroke()
      }
    }
  }

  return canvas
}

function buildBrickFlashSprite(dpr: number): HTMLCanvasElement {
  const spriteW = BRICK_WIDTH + BRICK_SPRITE_PAD * 2
  const spriteH = BRICK_HEIGHT + BRICK_SPRITE_PAD * 2
  const { canvas, ctx } = createOffscreenSurface(spriteW, spriteH, dpr)
  if (!ctx) return canvas

  ctx.save()
  ctx.shadowColor = 'rgba(224, 242, 254, 0.95)'
  ctx.shadowBlur = 9
  drawRoundedRectPath(ctx, BRICK_SPRITE_PAD, BRICK_SPRITE_PAD, BRICK_WIDTH, BRICK_HEIGHT, 4.5)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  ctx.restore()
  return canvas
}

function buildBallSprite(dpr: number): HTMLCanvasElement {
  const size = BALL_SPRITE_RADIUS * 2
  const { canvas, ctx } = createOffscreenSurface(size, size, dpr)
  if (!ctx) return canvas

  const cx = BALL_SPRITE_RADIUS
  const cy = BALL_SPRITE_RADIUS

  // 外圈青紫柔光晕
  const outerGlow = ctx.createRadialGradient(cx, cy, BALL_RADIUS * 0.4, cx, cy, BALL_SPRITE_RADIUS)
  outerGlow.addColorStop(0, 'rgba(125, 211, 252, 0.62)')
  outerGlow.addColorStop(0.46, 'rgba(56, 189, 248, 0.28)')
  outerGlow.addColorStop(0.75, 'rgba(129, 140, 248, 0.1)')
  outerGlow.addColorStop(1, 'rgba(56, 189, 248, 0)')
  ctx.fillStyle = outerGlow
  ctx.beginPath()
  ctx.arc(cx, cy, BALL_SPRITE_RADIUS, 0, Math.PI * 2)
  ctx.fill()

  // 亮白高能圆核
  const coreGrad = ctx.createRadialGradient(cx - 1.8, cy - 1.8, 0.8, cx, cy, BALL_RADIUS)
  coreGrad.addColorStop(0, '#ffffff')
  coreGrad.addColorStop(0.55, '#f0f9ff')
  coreGrad.addColorStop(0.86, '#7dd3fc')
  coreGrad.addColorStop(1, '#38bdf8')
  ctx.beginPath()
  ctx.arc(cx, cy, BALL_RADIUS, 0, Math.PI * 2)
  ctx.fillStyle = coreGrad
  ctx.fill()

  // 清晰高能边框与镜面高光点
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.92)'
  ctx.lineWidth = 1.1
  ctx.stroke()

  ctx.beginPath()
  ctx.arc(cx - 2.1, cy - 2.1, 2.2, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)'
  ctx.fill()

  return canvas
}

function buildPaddleGlowSprite(dpr: number, wide: boolean): HTMLCanvasElement {
  const w = 180
  const h = 36
  const { canvas, ctx } = createOffscreenSurface(w, h, dpr)
  if (!ctx) return canvas

  ctx.save()
  ctx.translate(w * 0.5, h * 0.56)
  ctx.scale(1, 0.24)
  const grad = ctx.createRadialGradient(0, 0, 8, 0, 0, w * 0.48)
  if (wide) {
    grad.addColorStop(0, 'rgba(56, 189, 248, 0.52)')
    grad.addColorStop(0.55, 'rgba(103, 232, 249, 0.2)')
    grad.addColorStop(1, 'rgba(56, 189, 248, 0)')
  } else {
    grad.addColorStop(0, 'rgba(129, 140, 248, 0.46)')
    grad.addColorStop(0.5, 'rgba(56, 189, 248, 0.18)')
    grad.addColorStop(1, 'rgba(129, 140, 248, 0)')
  }
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(0, 0, w * 0.48, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  return canvas
}

function buildCapsuleSprite(kind: CapsuleKind, dpr: number): HTMLCanvasElement {
  const spriteW = CAPSULE_WIDTH + CAPSULE_SPRITE_PAD * 2
  const spriteH = CAPSULE_HEIGHT + CAPSULE_SPRITE_PAD * 2
  const { canvas, ctx } = createOffscreenSurface(spriteW, spriteH, dpr)
  if (!ctx) return canvas

  const vis = CAPSULE_VISUALS[kind]
  const x = CAPSULE_SPRITE_PAD
  const y = CAPSULE_SPRITE_PAD

  ctx.save()
  ctx.shadowColor = vis.glow
  ctx.shadowBlur = 7
  drawRoundedRectPath(ctx, x, y, CAPSULE_WIDTH, CAPSULE_HEIGHT, CAPSULE_HEIGHT * 0.5)
  const grad = ctx.createLinearGradient(x, y, x, y + CAPSULE_HEIGHT)
  grad.addColorStop(0, vis.top)
  grad.addColorStop(1, vis.bottom)
  ctx.fillStyle = grad
  ctx.fill()
  ctx.restore()

  // 顶部细高光条
  drawRoundedRectPath(ctx, x + 4, y + 1.8, CAPSULE_WIDTH - 8, 3, 1.5)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)'
  ctx.fill()

  drawRoundedRectPath(ctx, x + 0.5, y + 0.5, CAPSULE_WIDTH - 1, CAPSULE_HEIGHT - 1, 6.5)
  ctx.strokeStyle = vis.border
  ctx.lineWidth = 1.15
  ctx.stroke()

  ctx.font = '700 9.5px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#ffffff'
  ctx.fillText(vis.label, x + CAPSULE_WIDTH * 0.5, y + CAPSULE_HEIGHT * 0.5 + 0.6)

  return canvas
}

function buildBreakoutSpriteCache(dpr: number): BreakoutSpriteCache {
  const dprKey = Math.round(dpr * 100)
  const bricks: Record<string, HTMLCanvasElement> = {}
  const tiers: readonly BrickTier[] = [1, 2, 3]
  for (let t = 0; t < tiers.length; t++) {
    const tier = tiers[t]
    for (let hp = 1; hp <= tier; hp++) {
      bricks[`${tier}-${hp}`] = buildBrickSprite(tier, hp, dpr)
    }
  }

  return {
    dprKey,
    bg: buildBackgroundSprite(dpr),
    bricks,
    brickFlash: buildBrickFlashSprite(dpr),
    ball: buildBallSprite(dpr),
    paddleGlowNormal: buildPaddleGlowSprite(dpr, false),
    paddleGlowWide: buildPaddleGlowSprite(dpr, true),
    capsules: {
      wide: buildCapsuleSprite('wide', dpr),
      multi: buildCapsuleSprite('multi', dpr),
      slow: buildCapsuleSprite('slow', dpr),
    },
  }
}

function createBreakoutVfxState(): BreakoutVfxState {
  const trails: BallTrail[] = []
  for (let i = 0; i < MAX_BALLS; i++) {
    trails.push({
      xs: new Float32Array(TRAIL_LENGTH),
      ys: new Float32Array(TRAIL_LENGTH),
      head: 0,
      count: 0,
      sampleAccum: 0,
    })
  }

  const particles: CrystalParticle[] = []
  for (let i = 0; i < MAX_PARTICLES; i++) {
    particles.push({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 4,
      angle: 0,
      vAngle: 0,
      life: 0,
      maxLife: 0.5,
      color: '#38bdf8',
      highlight: '#bae6fd',
      shape: 0,
    })
  }

  const floatingTexts: FloatingScoreText[] = []
  for (let i = 0; i < MAX_FLOATING_TEXTS; i++) {
    floatingTexts.push({
      active: false,
      x: 0,
      y: 0,
      vy: -42,
      life: 0,
      maxLife: 0.65,
      text: '',
      color: '#e0f2fe',
      scale: 1,
    })
  }

  const ripples: PaddleRipple[] = []
  for (let i = 0; i < MAX_RIPPLES; i++) {
    ripples.push({
      active: false,
      x: 0,
      y: 0,
      life: 0,
      maxLife: 0.24,
      wide: false,
    })
  }

  return {
    trails,
    particles,
    particleCursor: 0,
    floatingTexts,
    textCursor: 0,
    ripples,
    rippleCursor: 0,
    shakeStartAt: -1000,
    shakeDuration: SHAKE_DURATION_MS,
    shakeIntensity: 0,
  }
}

function clearBallTrails(vfx: BreakoutVfxState): void {
  for (let i = 0; i < vfx.trails.length; i++) {
    vfx.trails[i].head = 0
    vfx.trails[i].count = 0
    vfx.trails[i].sampleAccum = 0
  }
}

function resetBreakoutVfx(vfx: BreakoutVfxState): void {
  clearBallTrails(vfx)
  for (let i = 0; i < vfx.particles.length; i++) {
    vfx.particles[i].active = false
  }
  for (let i = 0; i < vfx.floatingTexts.length; i++) {
    vfx.floatingTexts[i].active = false
  }
  for (let i = 0; i < vfx.ripples.length; i++) {
    vfx.ripples[i].active = false
  }
  vfx.shakeStartAt = -1000
  vfx.shakeIntensity = 0
}

function allocateParticleSlot(vfx: BreakoutVfxState): CrystalParticle {
  const pool = vfx.particles
  for (let i = 0; i < pool.length; i++) {
    const idx = (vfx.particleCursor + i) % pool.length
    if (!pool[idx].active) {
      vfx.particleCursor = (idx + 1) % pool.length
      return pool[idx]
    }
  }
  const slot = pool[vfx.particleCursor]
  vfx.particleCursor = (vfx.particleCursor + 1) % pool.length
  return slot
}

function emitBrickShards(vfx: BreakoutVfxState, brick: Brick, count: number): void {
  const palette = BRICK_TIER_PALETTES[brick.maxHp][0]
  const cx = brick.x + brick.width * 0.5
  const cy = brick.y + brick.height * 0.5

  for (let i = 0; i < count; i++) {
    const p = allocateParticleSlot(vfx)
    const spreadX = (Math.random() - 0.5) * brick.width * 0.82
    const spreadY = (Math.random() - 0.5) * brick.height * 0.7
    const speedAngle = -Math.PI * 0.5 + (Math.random() - 0.5) * Math.PI * 1.45
    const speed = 55 + Math.random() * 145

    p.active = true
    p.x = cx + spreadX
    p.y = cy + spreadY
    p.vx = Math.cos(speedAngle) * speed + spreadX * 2.2
    p.vy = Math.sin(speedAngle) * speed - 25
    p.size = 3.2 + Math.random() * 3.4
    p.angle = Math.random() * Math.PI * 2
    p.vAngle = (Math.random() - 0.5) * 11
    p.life = 0
    p.maxLife = 0.38 + Math.random() * 0.24
    p.color = i % 3 === 0 ? palette.shardHighlight : palette.shardPrimary
    p.highlight = '#ffffff'
    p.shape = i % 2 === 0 ? 0 : 1
  }
}

function emitFloatingScoreText(
  vfx: BreakoutVfxState,
  x: number,
  y: number,
  text: string,
  color: string,
  scale = 1
): void {
  const pool = vfx.floatingTexts
  let slot: FloatingScoreText | null = null
  for (let i = 0; i < pool.length; i++) {
    const idx = (vfx.textCursor + i) % pool.length
    if (!pool[idx].active) {
      slot = pool[idx]
      vfx.textCursor = (idx + 1) % pool.length
      break
    }
  }
  if (!slot) {
    slot = pool[vfx.textCursor]
    vfx.textCursor = (vfx.textCursor + 1) % pool.length
  }

  slot.active = true
  slot.x = clamp(x, 38, CANVAS_WIDTH - 38)
  slot.y = clamp(y, 26, CANVAS_HEIGHT - 36)
  slot.vy = -46
  slot.life = 0
  slot.maxLife = 0.68
  slot.text = text
  slot.color = color
  slot.scale = scale
}

function emitPaddleRipple(vfx: BreakoutVfxState, x: number, y: number, wide: boolean): void {
  const pool = vfx.ripples
  const slot = pool[vfx.rippleCursor]
  vfx.rippleCursor = (vfx.rippleCursor + 1) % pool.length
  slot.active = true
  slot.x = x
  slot.y = y
  slot.life = 0
  slot.maxLife = 0.24
  slot.wide = wide
}

function triggerMicroShake(vfx: BreakoutVfxState, now: number, intensity: number): void {
  const remaining = vfx.shakeStartAt + vfx.shakeDuration - now
  if (remaining > 0 && vfx.shakeIntensity > intensity) {
    return
  }
  vfx.shakeStartAt = now
  vfx.shakeDuration = SHAKE_DURATION_MS
  vfx.shakeIntensity = intensity
}

function getComboPopupColor(multiplier: number): string {
  if (multiplier >= 3) return '#f0abfc'
  if (multiplier >= 2) return '#a5b4fc'
  if (multiplier >= 1.5) return '#38bdf8'
  return '#e0f2fe'
}

function stepBreakoutVfx(vfx: BreakoutVfxState, engine: BreakoutEngineState, dt: number): void {
  // 1. 更新 8~10 帧锥形球尾迹环形缓冲（兼容 60Hz 与 120Hz）
  const balls = engine.balls
  for (let i = 0; i < balls.length; i++) {
    const ball = balls[i]
    const trail = vfx.trails[i]
    if (!ball.active || engine.status !== 'playing') {
      trail.count = 0
      trail.head = 0
      trail.sampleAccum = 0
      continue
    }

    trail.sampleAccum += dt
    if (trail.count === 0 || trail.sampleAccum >= TRAIL_SAMPLE_INTERVAL) {
      trail.sampleAccum = trail.sampleAccum >= TRAIL_SAMPLE_INTERVAL ? 0 : trail.sampleAccum
      trail.xs[trail.head] = ball.x
      trail.ys[trail.head] = ball.y
      trail.head = (trail.head + 1) % TRAIL_LENGTH
      if (trail.count < TRAIL_LENGTH) {
        trail.count += 1
      }
    }
  }

  if (dt <= 0) return

  // 2. 更新碎砖棱镜飞片粒子
  const particles = vfx.particles
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i]
    if (!p.active) continue
    p.life += dt
    if (p.life >= p.maxLife) {
      p.active = false
      continue
    }
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.vy += 300 * dt
    p.vx *= Math.max(0.85, 1 - 1.4 * dt)
    p.angle += p.vAngle * dt
  }

  // 3. 更新挡板能量波纹
  const ripples = vfx.ripples
  for (let i = 0; i < ripples.length; i++) {
    const r = ripples[i]
    if (!r.active) continue
    r.life += dt
    if (r.life >= r.maxLife) {
      r.active = false
    }
  }

  // 4. 更新连击上浮飘字
  const texts = vfx.floatingTexts
  for (let i = 0; i < texts.length; i++) {
    const t = texts[i]
    if (!t.active) continue
    t.life += dt
    if (t.life >= t.maxLife) {
      t.active = false
      continue
    }
    t.y += t.vy * dt
    t.vy *= Math.max(0.82, 1 - 2.4 * dt)
  }
}

function renderBreakoutFrame(
  ctx: CanvasRenderingContext2D,
  engine: BreakoutEngineState,
  sprites: BreakoutSpriteCache,
  vfx: BreakoutVfxState,
  now: number,
  reducedMotion: boolean
): void {
  // 计算 100ms 轻量微震位移（严格遵守 prefers-reduced-motion 且暂停/结算态不冻结偏移）
  let shakeX = 0
  let shakeY = 0
  if (!reducedMotion && (engine.status === 'playing' || engine.status === 'ready')) {
    const shakeElapsed = now - vfx.shakeStartAt
    if (shakeElapsed >= 0 && shakeElapsed < vfx.shakeDuration && vfx.shakeIntensity > 0) {
      const decay = 1 - shakeElapsed / vfx.shakeDuration
      const mag = vfx.shakeIntensity * decay * decay
      shakeX = Math.sin(shakeElapsed * 0.42) * mag
      shakeY = Math.cos(shakeElapsed * 0.57) * mag * 0.72
    }
  }

  ctx.save()
  if (shakeX !== 0 || shakeY !== 0) {
    ctx.translate(shakeX, shakeY)
  }

  // 1. 离屏预烘焙深靛夜空径向光场 + 精密透视暗格（单次 drawImage，零 shadowBlur）
  ctx.drawImage(sprites.bg, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

  // 2. 绘制离屏预渲染圆角棱镜水晶砖（含裂纹与 80ms 受击闪白）
  const bricks = engine.bricks
  const brickSpriteW = BRICK_WIDTH + BRICK_SPRITE_PAD * 2
  const brickSpriteH = BRICK_HEIGHT + BRICK_SPRITE_PAD * 2
  for (let i = 0; i < bricks.length; i++) {
    const brick = bricks[i]
    if (!brick.alive) continue

    const clampedHp = clamp(brick.hp, 1, brick.maxHp)
    const sprite = sprites.bricks[`${brick.maxHp}-${clampedHp}`] ?? sprites.bricks['1-1']
    const drawX = brick.x - BRICK_SPRITE_PAD
    const drawY = brick.y - BRICK_SPRITE_PAD
    ctx.drawImage(sprite, drawX, drawY, brickSpriteW, brickSpriteH)

    // 2/3 HP 多血砖受击 80ms 瞬时晶白闪烁
    const flashElapsed = now - brick.hitFlashAt
    if (flashElapsed >= 0 && flashElapsed < HIT_FLASH_MS) {
      const flashAlpha = reducedMotion ? 0.24 : 0.82 * (1 - flashElapsed / HIT_FLASH_MS)
      ctx.save()
      ctx.globalAlpha = flashAlpha
      ctx.drawImage(sprites.brickFlash, drawX, drawY, brickSpriteW, brickSpriteH)
      ctx.restore()
    }
  }

  // 3. 绘制掉落增益胶囊（离屏霓虹棱镜胶囊）
  const capsules = engine.capsules
  const capSpriteW = CAPSULE_WIDTH + CAPSULE_SPRITE_PAD * 2
  const capSpriteH = CAPSULE_HEIGHT + CAPSULE_SPRITE_PAD * 2
  for (let i = 0; i < capsules.length; i++) {
    const cap = capsules[i]
    if (!cap.active) continue
    const capSprite = sprites.capsules[cap.kind]
    ctx.drawImage(
      capSprite,
      cap.x - capSpriteW * 0.5,
      cap.y - capSpriteH * 0.5,
      capSpriteW,
      capSpriteH
    )
  }

  // 4. 待发球随球青色虚线瞄准导引线与能量准星
  if (engine.status === 'ready') {
    const primaryBall = engine.balls[0]
    if (primaryBall && primaryBall.active) {
      const aimLen = 74
      const dirX = Math.sin(engine.launchAngleOffset)
      const dirY = -Math.cos(engine.launchAngleOffset)
      const startX = primaryBall.x + dirX * (BALL_RADIUS + 4)
      const startY = primaryBall.y + dirY * (BALL_RADIUS + 4)
      const endX = primaryBall.x + dirX * aimLen
      const endY = primaryBall.y + dirY * aimLen

      const aimGrad = ctx.createLinearGradient(startX, startY, endX, endY)
      aimGrad.addColorStop(0, 'rgba(56, 189, 248, 0.92)')
      aimGrad.addColorStop(0.7, 'rgba(125, 211, 252, 0.58)')
      aimGrad.addColorStop(1, 'rgba(129, 140, 248, 0.14)')

      ctx.save()
      ctx.setLineDash([5, 5])
      ctx.lineDashOffset = reducedMotion ? 0 : -((now * 0.03) % 10)
      ctx.beginPath()
      ctx.moveTo(startX, startY)
      ctx.lineTo(endX, endY)
      ctx.strokeStyle = aimGrad
      ctx.lineWidth = 1.8
      ctx.lineCap = 'round'
      ctx.stroke()

      // 末端微光方向箭头 / 准星点
      ctx.setLineDash([])
      ctx.beginPath()
      ctx.arc(endX, endY, 2.6, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(125, 211, 252, 0.82)'
      ctx.fill()
      ctx.restore()
    }
  }

  // 5. 绘制挡板：青靛紫渐变高光胶囊 + 两端青色能量指示灯核 + 2px 弹性压缩回弹
  const paddle = engine.paddle
  const wideActive = paddle.wideBuffRemaining > 0
  const paddleHitElapsed = now - engine.paddleHitAt
  let dipOffset = 0
  let stretchX = 0
  let squashH = 0

  if (paddleHitElapsed >= 0 && paddleHitElapsed < PADDLE_SPRING_MS) {
    if (reducedMotion) {
      dipOffset = paddleHitElapsed < HIT_FLASH_MS ? 1 : 0
    } else {
      const t = paddleHitElapsed / PADDLE_SPRING_MS
      if (t < 0.24) {
        const p = t / 0.24
        dipOffset = 2.2 * Math.sin(p * Math.PI * 0.5)
        stretchX = 1.6 * p
        squashH = -0.8 * p
      } else {
        const p = (t - 0.24) / 0.76
        const rebound = Math.cos(p * Math.PI * 1.5) * Math.exp(-3.4 * p)
        dipOffset = 2.2 * rebound
        stretchX = 1.6 * Math.max(0, rebound)
        squashH = -0.8 * Math.max(0, rebound)
      }
    }
  }

  const px = paddle.x - stretchX * 0.5
  const pw = paddle.width + stretchX
  const ph = paddle.height + squashH
  const py = paddle.y + dipOffset - squashH * 0.5

  // 挡板底部预渲染辉光
  ctx.drawImage(
    wideActive ? sprites.paddleGlowWide : sprites.paddleGlowNormal,
    px - 16,
    py - 5,
    pw + 32,
    ph + 20
  )

  // 胶囊主体青靛紫渐变
  drawRoundedRectPath(ctx, px, py, pw, ph, ph * 0.5)
  const paddleGrad = ctx.createLinearGradient(px, py, px + pw, py)
  if (wideActive) {
    paddleGrad.addColorStop(0, '#67e8f9')
    paddleGrad.addColorStop(0.5, '#38bdf8')
    paddleGrad.addColorStop(1, '#a5b4fc')
  } else {
    paddleGrad.addColorStop(0, '#38bdf8')
    paddleGrad.addColorStop(0.5, '#818cf8')
    paddleGrad.addColorStop(1, '#c084fc')
  }
  ctx.fillStyle = paddleGrad
  ctx.fill()

  // 中央暗曜能量凹槽，凸显精密机械质感
  if (pw > 46) {
    drawRoundedRectPath(ctx, px + 18, py + ph * 0.34, pw - 36, Math.max(2.6, ph * 0.34), 2)
    ctx.fillStyle = 'rgba(10, 14, 30, 0.34)'
    ctx.fill()
  }

  // 顶部镜面高光线
  drawRoundedRectPath(ctx, px + 8, py + 1.4, pw - 16, 2.4, 1.2)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.68)'
  ctx.fill()

  // 两端青色能量指示灯核
  const coreY = py + ph * 0.5
  const leftCoreX = px + 9.5
  const rightCoreX = px + pw - 9.5

  ctx.fillStyle = 'rgba(56, 189, 248, 0.45)'
  ctx.beginPath()
  ctx.arc(leftCoreX, coreY, 3.6, 0, Math.PI * 2)
  ctx.arc(rightCoreX, coreY, 3.6, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#e0f2fe'
  ctx.beginPath()
  ctx.arc(leftCoreX, coreY, 1.9, 0, Math.PI * 2)
  ctx.arc(rightCoreX, coreY, 1.9, 0, Math.PI * 2)
  ctx.fill()

  // 胶囊外沿高光描边
  drawRoundedRectPath(ctx, px + 0.5, py + 0.5, pw - 1, ph - 1, (ph - 1) * 0.5)
  ctx.strokeStyle = wideActive ? 'rgba(224, 242, 254, 0.85)' : 'rgba(224, 231, 255, 0.62)'
  ctx.lineWidth = 1.15
  ctx.stroke()

  // 宽板增益剩余时长细光条
  if (wideActive) {
    const ratio = clamp(paddle.wideBuffRemaining / WIDE_PADDLE_DURATION, 0, 1)
    const barW = (pw - 24) * ratio
    if (barW > 2) {
      ctx.fillStyle = 'rgba(103, 232, 249, 0.85)'
      ctx.fillRect(px + (pw - barW) * 0.5, py + ph + 2.5, barW, 1.6)
    }
  }

  // 6. 挡板接球横向扩散青白能量波纹
  const ripples = vfx.ripples
  for (let i = 0; i < ripples.length; i++) {
    const rip = ripples[i]
    if (!rip.active) continue
    const progress = clamp(rip.life / rip.maxLife, 0, 1)
    const alpha = (1 - progress) * (reducedMotion ? 0.35 : 0.78)
    const halfSpan = 10 + progress * 46
    const arcLift = 2 + progress * 9

    ctx.save()
    ctx.globalAlpha = alpha
    ctx.strokeStyle = rip.wide ? '#bae6fd' : '#e0f2fe'
    ctx.lineWidth = Math.max(0.8, 2.2 * (1 - progress * 0.65))
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(rip.x - halfSpan, py + 1)
    ctx.quadraticCurveTo(rip.x, py - arcLift, rip.x + halfSpan, py + 1)
    ctx.stroke()
    ctx.restore()
  }

  // 7. 8~10 帧锥形流光球尾迹（零分配环形缓冲）
  const balls = engine.balls
  for (let bIdx = 0; bIdx < balls.length; bIdx++) {
    const ball = balls[bIdx]
    const trail = vfx.trails[bIdx]
    if (!ball.active || trail.count < 2) continue

    const count = trail.count
    const oldestIdx = (trail.head - count + TRAIL_LENGTH) % TRAIL_LENGTH
    for (let j = 0; j < count; j++) {
      const idx = (oldestIdx + j) % TRAIL_LENGTH
      const ratio = (j + 1) / count
      const radius = 1.2 + ratio * (BALL_RADIUS * 0.74)
      const alpha = ratio * ratio * (reducedMotion ? 0.2 : 0.44)

      ctx.beginPath()
      ctx.arc(trail.xs[idx], trail.ys[idx], radius, 0, Math.PI * 2)
      ctx.fillStyle =
        ratio > 0.6
          ? `rgba(125, 211, 252, ${alpha.toFixed(3)})`
          : ratio > 0.3
            ? `rgba(129, 140, 248, ${alpha.toFixed(3)})`
            : `rgba(192, 132, 252, ${alpha.toFixed(3)})`
      ctx.fill()
    }
  }

  // 8. 柔光能量内核小球（离屏预渲染贴图，单次 drawImage）
  const ballSpriteSize = BALL_SPRITE_RADIUS * 2
  for (let i = 0; i < balls.length; i++) {
    const ball = balls[i]
    if (!ball.active) continue
    ctx.drawImage(
      sprites.ball,
      ball.x - BALL_SPRITE_RADIUS,
      ball.y - BALL_SPRITE_RADIUS,
      ballSpriteSize,
      ballSpriteSize
    )
  }

  // 9. 碎砖棱镜飞片粒子（固定容量池 <= 80）
  const particles = vfx.particles
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i]
    if (!p.active) continue
    const progress = clamp(p.life / p.maxLife, 0, 1)
    const alpha = (1 - progress) * (1 - progress * 0.35)
    const s = p.size * (1 - progress * 0.35)

    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(p.x, p.y)
    ctx.rotate(p.angle)

    ctx.beginPath()
    if (p.shape === 0) {
      // 菱形水晶碎片
      ctx.moveTo(0, -s)
      ctx.lineTo(s * 0.72, 0)
      ctx.lineTo(0, s)
      ctx.lineTo(-s * 0.72, 0)
      ctx.closePath()
    } else {
      // 三角棱镜飞片
      ctx.moveTo(0, -s * 1.05)
      ctx.lineTo(s * 0.9, s * 0.75)
      ctx.lineTo(-s * 0.85, s * 0.55)
      ctx.closePath()
    }
    ctx.fillStyle = p.color
    ctx.fill()

    // 晶体棱边微亮线
    ctx.strokeStyle = p.highlight
    ctx.globalAlpha = alpha * 0.55
    ctx.lineWidth = 0.7
    ctx.stroke()
    ctx.restore()
  }

  // 10. Combo 加分上浮飘字（固定小容量池）
  const texts = vfx.floatingTexts
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let i = 0; i < texts.length; i++) {
    const t = texts[i]
    if (!t.active) continue
    const progress = clamp(t.life / t.maxLife, 0, 1)
    const alpha = progress < 0.2 ? progress / 0.2 : Math.max(0, 1 - (progress - 0.2) / 0.8)
    const popScale = progress < 0.16 ? t.scale * (0.9 + (progress / 0.16) * 0.22) : t.scale

    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(t.x, t.y)
    ctx.scale(popScale, popScale)
    ctx.font = '700 12px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.lineWidth = 2.6
    ctx.strokeStyle = 'rgba(7, 9, 19, 0.86)'
    ctx.strokeText(t.text, 0, 0)
    ctx.fillStyle = t.color
    ctx.fillText(t.text, 0, 0)
    ctx.restore()
  }

  ctx.restore()

  // 11. 掉血玫瑰红边缘瞬闪警示（直接读取 engine.lastLifeLostAt，遵守 prefers-reduced-motion）
  const lifeLostElapsed = now - engine.lastLifeLostAt
  if (lifeLostElapsed >= 0 && lifeLostElapsed < LIFE_FLASH_MS) {
    const lifeDecay = 1 - lifeLostElapsed / LIFE_FLASH_MS
    const edgeAlpha = reducedMotion ? 0.18 * lifeDecay : 0.42 * lifeDecay * lifeDecay
    const borderThick = 24

    ctx.save()
    const topG = ctx.createLinearGradient(0, 0, 0, borderThick)
    topG.addColorStop(0, `rgba(244, 63, 94, ${edgeAlpha.toFixed(3)})`)
    topG.addColorStop(1, 'rgba(244, 63, 94, 0)')
    ctx.fillStyle = topG
    ctx.fillRect(0, 0, CANVAS_WIDTH, borderThick)

    const botG = ctx.createLinearGradient(0, CANVAS_HEIGHT, 0, CANVAS_HEIGHT - borderThick)
    botG.addColorStop(0, `rgba(244, 63, 94, ${(edgeAlpha * 1.15).toFixed(3)})`)
    botG.addColorStop(1, 'rgba(244, 63, 94, 0)')
    ctx.fillStyle = botG
    ctx.fillRect(0, CANVAS_HEIGHT - borderThick, CANVAS_WIDTH, borderThick)

    const leftG = ctx.createLinearGradient(0, 0, borderThick, 0)
    leftG.addColorStop(0, `rgba(244, 63, 94, ${edgeAlpha.toFixed(3)})`)
    leftG.addColorStop(1, 'rgba(244, 63, 94, 0)')
    ctx.fillStyle = leftG
    ctx.fillRect(0, 0, borderThick, CANVAS_HEIGHT)

    const rightG = ctx.createLinearGradient(CANVAS_WIDTH, 0, CANVAS_WIDTH - borderThick, 0)
    rightG.addColorStop(0, `rgba(244, 63, 94, ${edgeAlpha.toFixed(3)})`)
    rightG.addColorStop(1, 'rgba(244, 63, 94, 0)')
    ctx.fillStyle = rightG
    ctx.fillRect(CANVAS_WIDTH - borderThick, 0, borderThick, CANVAS_HEIGHT)
    ctx.restore()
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
  const [isExpanded, setIsExpanded] = useState(false)

  const keysRef = useRef({ left: false, right: false })
  const activePointerIdRef = useRef<number | null>(null)
  const touchServePendingRef = useRef(false)
  const lastFrameTimeRef = useRef<number | null>(null)
  const lastFramePaddleXRef = useRef<number>(initialEngine.paddle.x)
  const rafIdRef = useRef<number | null>(null)
  const vfxRef = useRef<BreakoutVfxState>(createBreakoutVfxState())
  const spritesRef = useRef<BreakoutSpriteCache | null>(null)
  const reducedMotionRef = useRef<boolean>(false)

  const { canvasRef, metrics, getContext, clientToLogical } = useHiDpiCanvas({
    logicalWidth: CANVAS_WIDTH,
    logicalHeight: CANVAS_HEIGHT,
    maxDpr: 3,
    containerRef: boardContainerRef,
    allowUpscale: true,
  })

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    reducedMotionRef.current = mq.matches
    const handleChange = (event: MediaQueryListEvent) => {
      reducedMotionRef.current = event.matches
    }
    mq.addEventListener('change', handleChange)
    return () => {
      mq.removeEventListener('change', handleChange)
    }
  }, [])

  const ensureSprites = useCallback((): BreakoutSpriteCache => {
    const dpr = Math.max(1, metrics.backingScale || metrics.dpr || 1)
    const dprKey = Math.round(dpr * 100)
    const existing = spritesRef.current
    if (existing && existing.dprKey === dprKey) {
      return existing
    }
    const next = buildBreakoutSpriteCache(dpr)
    spritesRef.current = next
    return next
  }, [metrics.backingScale, metrics.dpr])

  const drawCurrentFrame = useCallback(
    (ctxOverride?: CanvasRenderingContext2D | null) => {
      const ctx = ctxOverride ?? getContext()
      if (!ctx) return
      const sprites = ensureSprites()
      renderBreakoutFrame(
        ctx,
        engineRef.current,
        sprites,
        vfxRef.current,
        performance.now(),
        reducedMotionRef.current
      )
    },
    [ensureSprites, getContext]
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
    clearBallTrails(vfxRef.current)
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
      resetBreakoutVfx(vfxRef.current)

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
          const capVis = CAPSULE_VISUALS[cap.kind]
          emitFloatingScoreText(
            vfxRef.current,
            paddle.x + paddle.width * 0.5,
            paddle.y - 12,
            capVis.pickupText,
            capVis.pickupColor,
            1.05
          )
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
              emitPaddleRipple(
                vfxRef.current,
                clamp(ball.x, paddle.x + 10, paddle.x + paddle.width - 10),
                paddle.y,
                paddle.wideBuffRemaining > 0
              )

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
              emitBrickShards(vfxRef.current, brick, 3)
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

              // 零分配碎砖飞片、连击飘字与重击轻量微震
              const shardCount = brick.maxHp === 3 ? 10 : brick.maxHp === 2 ? 8 : 7
              emitBrickShards(vfxRef.current, brick, shardCount)
              const popupText =
                engine.comboMultiplier > 1 ? `+${gained} ×${engine.comboMultiplier}` : `+${gained}`
              emitFloatingScoreText(
                vfxRef.current,
                brick.x + brick.width * 0.5,
                brick.y + brick.height * 0.5,
                popupText,
                getComboPopupColor(engine.comboMultiplier),
                engine.comboMultiplier >= 2 ? 1.08 : 1
              )
              if (brick.maxHp >= 3 || engine.combo >= 3) {
                const shakeMag = engine.combo >= 6 ? 2.6 : brick.maxHp >= 3 ? 2.2 : 1.7
                triggerMicroShake(vfxRef.current, now, shakeMag)
              }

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
        clearBallTrails(vfxRef.current)
        triggerMicroShake(vfxRef.current, now, 3.8)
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

      stepBreakoutVfx(vfxRef.current, engine, dt)

      const ctx = getContext()
      if (ctx) {
        renderBreakoutFrame(
          ctx,
          engine,
          ensureSprites(),
          vfxRef.current,
          now,
          reducedMotionRef.current
        )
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
  }, [drawCurrentFrame, ensureSprites, getContext, isLoopActive, stepSimulation, syncHud])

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
      maxWidth="min(94vw, 1040px)"
      compactBody
      onExpandedChange={setIsExpanded}
      onClose={onClose}
    >
      <div className={styles.stageShell} data-expanded={isExpanded ? 'true' : 'false'}>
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
          <div className={styles.stat} aria-label={`剩余生命 ${hud.lives}`}>
            <span className={styles.statLabel}>生命</span>
            <div className={styles.livesTrack} aria-hidden="true">
              {Array.from({ length: INITIAL_LIVES }, (_, idx) => {
                const active = idx < hud.lives
                return (
                  <svg
                    key={idx}
                    className={classNames(styles.lifeHeart, {
                      [styles.lifeHeartActive]: active,
                      [styles.lifeHeartSpent]: !active,
                    })}
                    viewBox="0 0 16 16"
                    width="13"
                    height="13"
                  >
                    <path d="M8 14.1s-5.7-3.4-5.7-7.7C2.3 4.2 3.9 2.6 5.9 2.6c1.2 0 2.1.6 2.1 1.4 0-.8.9-1.4 2.1-1.4 2 0 3.6 1.6 3.6 3.8 0 4.3-5.7 7.7-5.7 7.7z" />
                  </svg>
                )
              })}
            </div>
          </div>
          <div
            className={classNames(styles.stat, {
              [styles.statComboMid]: hud.comboMultiplier >= 1.5 && hud.comboMultiplier < 2,
              [styles.statComboHigh]: hud.comboMultiplier >= 2 && hud.comboMultiplier < 3,
              [styles.statComboMax]: hud.comboMultiplier >= 3,
            })}
          >
            <span className={styles.statLabel}>连击</span>
            <strong className={styles.statValue}>
              {hud.combo > 0 ? (
                <span className={styles.comboReadout}>
                  <span>{hud.combo}</span>
                  <span className={styles.comboPill}>×{hud.comboMultiplier}</span>
                </span>
              ) : (
                <span className={styles.comboIdle}>×1</span>
              )}
            </strong>
          </div>
        </div>

        <div
          className={classNames(styles.boardViewport, {
            [styles.boardViewportWide]: hud.wideBuffActive,
          })}
          ref={boardContainerRef}
        >
          <canvas
            ref={canvasRef}
            className={classNames(styles.canvas, {
              [styles.canvasPlaying]: hud.status === 'playing',
              [styles.canvasReady]: hud.status === 'ready',
            })}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerEnd}
            onPointerCancel={handleCanvasPointerEnd}
          />

          {/* 待发球浮层：半透明毛玻璃悬浮胶囊，完整露出霓虹棱镜墙与青色瞄准导引线 */}
          {hud.status === 'ready' && (
            <div className={styles.readyPromptLayer}>
              <div className={styles.readyBanner}>
                <span className={styles.readyPulseDot} aria-hidden="true" />
                <span className={styles.readyText}>移板瞄准 · 点击画布或按 Space 发球</span>
                <button
                  type="button"
                  className={styles.readyLaunchBtn}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation()
                    e.currentTarget.blur()
                    launchBall()
                  }}
                >
                  发球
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
