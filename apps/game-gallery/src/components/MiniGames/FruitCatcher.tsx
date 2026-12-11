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
import styles from './FruitCatcher.module.scss'

// 逻辑坐标系常量（2:3 竖屏标准画布）
const CANVAS_WIDTH = 400
const CANVAS_HEIGHT = 600
const BASKET_WIDTH = 80
const BASKET_HEIGHT = 60
const BASKET_Y = CANVAS_HEIGHT - BASKET_HEIGHT // 540

// 篮口上沿连续扫掠接取带与差异化宽容判定盒
const RIM_TOP = BASKET_Y + 6 // 546
const RIM_BOTTOM = BASKET_Y + 26 // 566
const CATCH_LINE_Y = BASKET_Y + 16 // 556（ETA 计算基准线）
const GOOD_ITEM_RADIUS = 16
const GOOD_RIM_INSET = 4 // 有效篮口 [basketX + 4, basketX + 76]（72px）
const BOMB_COLLISION_RADIUS = 12
const BOMB_RIM_INSET = 10 // 内缩篮口 [basketX + 10, basketX + 70]（60px）
const ITEM_VISUAL_RADIUS = 16
const ITEM_OFFSCREEN_MARGIN = 22
const SPAWN_START_Y = -ITEM_VISUAL_RADIUS
const SPAWN_MIN_X = 24
const SPAWN_MAX_X = CANVAS_WIDTH - 24 // 376
const SPAWN_SPAN_X = SPAWN_MAX_X - SPAWN_MIN_X // 352

// 物理与仿真调优参数（全量秒制 px/s）
const MAX_FRAME_DT = 0.05
const BASKET_KEYBOARD_SPEED = 600 // px/s
const BASE_FALL_SPEED_START = 190 // px/s
const BASE_FALL_SPEED_MAX = 437 // px/s（2.3x 上限）
const SPEED_RAMP_DURATION_SEC = 58.5
const SPECIAL_SPEED_FACTOR = 0.9
const FREEZE_SPEED_MULTIPLIER = 0.5

// 刷果节奏与动态权重参数
const FIRST_SPAWN_DELAY_SEC = 0.4
const SPAWN_INTERVAL_START_MS = 950
const SPAWN_INTERVAL_MIN_MS = 580
const SPAWN_INTERVAL_DECAY_MS_PER_SEC = 4.5
const FREEZE_SPAWN_INTERVAL_MULTIPLIER = 1.45
const OPENING_SAFE_COUNT = 2
const OPENING_NO_BOMB_SEC = 3.0
const BOMB_WEIGHT_START = 0.14
const BOMB_WEIGHT_MAX = 0.2
const SPECIAL_STAR_WEIGHT = 0.05
const SPECIAL_FREEZE_WEIGHT = 0.045
const SPECIAL_DOUBLE_WEIGHT = 0.045
const SPECIAL_TOTAL_WEIGHT = SPECIAL_STAR_WEIGHT + SPECIAL_FREEZE_WEIGHT + SPECIAL_DOUBLE_WEIGHT // 0.14

// ETA 公平生成约束参数
const BOMB_OVERLAP_ETA_WINDOW = 0.28
const BOMB_OVERLAP_MIN_DX = 92
const BOMB_OVERLAP_OFFSET_X = 180
const GOOD_REACH_ETA_WINDOW = 0.55
const GOOD_REACH_SAFETY_FACTOR = 0.8
const GOOD_REACH_BASE_PADDING = 32

// 生命、漏果生存槽与 Buff 续期参数
const INITIAL_LIVES = 3
const MISS_LIMIT = 5
const COMBO_RECOVER_STEP = 10
const STAR_BASE_POINTS = 50
const FREEZE_ADD_SEC = 5
const FREEZE_MAX_SEC = 8
const DOUBLE_ADD_SEC = 8
const DOUBLE_MAX_SEC = 14
const BASKET_CATCH_DIP_MS = 90

export type GameStatus = 'ready' | 'playing' | 'paused' | 'over'

export type OrdinaryFruitType = 'apple' | 'banana' | 'orange' | 'grape' | 'watermelon'
export type SpecialItemType = 'star' | 'freeze' | 'double'
export type ItemType = OrdinaryFruitType | SpecialItemType | 'bomb'

export interface FallingItem {
  id: number
  /** 物体中心 X（逻辑坐标） */
  x: number
  /** 物体中心 Y（逻辑坐标） */
  y: number
  /** 上一帧中心 Y（用于篮口上沿连续扫掠防穿模） */
  prevY: number
  type: ItemType
  isSpecial: boolean
  /** 出生时锁定的基础下落速度（px/s），冰冻期间实时乘以 0.5 */
  baseSpeed: number
  /** 当前旋转角（rad），预留给美术水果/道具旋转绘制 */
  rotation: number
  /** 旋转角速度（rad/s） */
  spin: number
}

/** 接果事件钩子（预留给后续美术果汁粒子与飘字特效直接消费） */
export interface FruitCatchEvent {
  seq: number
  at: number
  x: number
  y: number
  itemType: Exclude<ItemType, 'bomb'>
  points: number
  combo: number
  multiplier: number
  isDouble: boolean
  recoveredMiss: boolean
}

/** 炸弹受击事件钩子（预留给后续美术爆裂冲击波与震屏特效消费） */
export interface FruitBombEvent {
  seq: number
  at: number
  x: number
  y: number
  livesAfter: number
}

/** 漏果事件钩子（预留给后续美术底沿 MISS 提示与红闪消费） */
export interface FruitMissEvent {
  seq: number
  at: number
  x: number
  itemType: OrdinaryFruitType
  missedFruits: number
  lifeLost: boolean
}

export interface FruitCatcherEngineState {
  status: GameStatus
  basketX: number
  basketVx: number
  /** 最近一次接果时间戳（performance.now()），供果篮受压回弹动画使用 */
  basketCatchAt: number
  /** 最近一次受击/扣命时间戳（performance.now()），供震屏/警示特效使用 */
  basketHurtAt: number
  items: FallingItem[]
  nextItemId: number
  spawnCount: number
  score: number
  bestScore: number
  initialBestScore: number
  isNewRecord: boolean
  lives: number
  missedFruits: number
  combo: number
  maxCombo: number
  comboMultiplier: number
  elapsedPlaySec: number
  spawnTimerSec: number
  freezeRemainingSec: number
  doubleRemainingSec: number
  eventSeq: number
  lastCatchEvent: FruitCatchEvent | null
  lastBombEvent: FruitBombEvent | null
  lastMissEvent: FruitMissEvent | null
}

interface HudSnapshot {
  status: GameStatus
  score: number
  bestScore: number
  isNewRecord: boolean
  lives: number
  missedFruits: number
  combo: number
  maxCombo: number
  comboMultiplier: number
  freezeRemainingSec: number
  doubleRemainingSec: number
}

interface OrdinaryFruitConfig {
  type: OrdinaryFruitType
  points: number
  weight: number
  color: string
}

const ORDINARY_FRUITS: readonly OrdinaryFruitConfig[] = [
  { type: 'apple', points: 10, weight: 3, color: '#ef4444' },
  { type: 'banana', points: 15, weight: 3, color: '#fbbf24' },
  { type: 'orange', points: 10, weight: 3, color: '#fb923c' },
  { type: 'grape', points: 20, weight: 2, color: '#a855f7' },
  { type: 'watermelon', points: 30, weight: 1, color: '#22c55e' },
]

const FRUIT_POINTS_MAP: Record<OrdinaryFruitType, number> = {
  apple: 10,
  banana: 15,
  orange: 10,
  grape: 20,
  watermelon: 30,
}

const FRUIT_COLOR_MAP: Record<OrdinaryFruitType, string> = {
  apple: '#ef4444',
  banana: '#fbbf24',
  orange: '#fb923c',
  grape: '#a855f7',
  watermelon: '#22c55e',
}

const ORDINARY_FRUIT_TOTAL_WEIGHT = ORDINARY_FRUITS.reduce((sum, fruit) => sum + fruit.weight, 0)

const FRUIT_HINTS: readonly GameModalHint[] = [
  { keys: ['←', '→'], label: '或 A/D 移篮' },
  { keys: ['拖动'], label: '鼠标/触屏接果' },
  { keys: ['P', 'Space'], label: '暂停 / 开始' },
  { keys: ['Enter'], label: '重开' },
]

// 按 CanvasRenderingContext2D 缓存背景渐变，确保热路径零每帧对象分配
const bgGradientCache = new WeakMap<CanvasRenderingContext2D, CanvasGradient>()

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value
}

function getComboMultiplier(combo: number): number {
  if (combo >= 20) return 2
  if (combo >= 10) return 1.5
  if (combo >= 5) return 1.25
  return 1
}

function getBaseFallSpeed(elapsedPlaySec: number): number {
  const progress = clamp(elapsedPlaySec / SPEED_RAMP_DURATION_SEC, 0, 1)
  return BASE_FALL_SPEED_START + (BASE_FALL_SPEED_MAX - BASE_FALL_SPEED_START) * progress
}

function getBaseSpawnIntervalSec(elapsedPlaySec: number): number {
  const ms = Math.max(
    SPAWN_INTERVAL_MIN_MS,
    SPAWN_INTERVAL_START_MS - SPAWN_INTERVAL_DECAY_MS_PER_SEC * elapsedPlaySec
  )
  return ms / 1000
}

function getBombWeight(elapsedPlaySec: number): number {
  if (elapsedPlaySec < OPENING_NO_BOMB_SEC) return 0
  const rampWindow = Math.max(1, SPEED_RAMP_DURATION_SEC - OPENING_NO_BOMB_SEC)
  const progress = clamp((elapsedPlaySec - OPENING_NO_BOMB_SEC) / rampWindow, 0, 1)
  return BOMB_WEIGHT_START + (BOMB_WEIGHT_MAX - BOMB_WEIGHT_START) * progress
}

function pickOrdinaryFruitType(): OrdinaryFruitType {
  let cursor = Math.random() * ORDINARY_FRUIT_TOTAL_WEIGHT
  for (let i = 0; i < ORDINARY_FRUITS.length; i++) {
    cursor -= ORDINARY_FRUITS[i].weight
    if (cursor <= 0) {
      return ORDINARY_FRUITS[i].type
    }
  }
  return ORDINARY_FRUITS[0].type
}

function pickSpawnItemKind(
  elapsedPlaySec: number,
  spawnCount: number
): { type: ItemType; isSpecial: boolean } {
  // 开局前 2 颗强制为安全普通水果，保证零门槛上手
  if (spawnCount < OPENING_SAFE_COUNT) {
    return { type: pickOrdinaryFruitType(), isSpecial: false }
  }

  // 精确归一化权重：bomb(0% 或 14%→20%) + special(14%: ⭐5% / ❄️4.5% / ✨4.5%) + fruits(86% 或 72%→66%) === 1.0
  const bombWeight = getBombWeight(elapsedPlaySec)
  const roll = Math.random()

  if (roll < bombWeight) {
    return { type: 'bomb', isSpecial: false }
  }

  const afterBomb = roll - bombWeight
  if (afterBomb < SPECIAL_STAR_WEIGHT) {
    return { type: 'star', isSpecial: true }
  }
  if (afterBomb < SPECIAL_STAR_WEIGHT + SPECIAL_FREEZE_WEIGHT) {
    return { type: 'freeze', isSpecial: true }
  }
  if (afterBomb < SPECIAL_TOTAL_WEIGHT) {
    return { type: 'double', isSpecial: true }
  }

  return { type: pickOrdinaryFruitType(), isSpecial: false }
}

function wrapSpawnX(x: number): number {
  const offset = (((x - SPAWN_MIN_X) % SPAWN_SPAN_X) + SPAWN_SPAN_X) % SPAWN_SPAN_X
  return SPAWN_MIN_X + offset
}

function computeFairSpawnX(
  engine: FruitCatcherEngineState,
  itemType: ItemType,
  newBaseSpeed: number
): number {
  const isFrozen = engine.freezeRemainingSec > 0
  const speedScale = isFrozen ? FREEZE_SPEED_MULTIPLIER : 1
  const newCurrentSpeed = Math.max(1, newBaseSpeed * speedScale)
  const newEta = (CATCH_LINE_Y - SPAWN_START_Y) / newCurrentSpeed
  const items = engine.items

  let spawnX = SPAWN_MIN_X + Math.random() * SPAWN_SPAN_X

  if (itemType === 'bomb') {
    // 规则 ①（炸弹防重叠必死局）：若与在场好物 ETA 差 < 0.28s 且水平距离 < 92px，水平错开 180px 并核验安全距离
    const hasConflict = (candidateX: number): boolean => {
      for (let i = 0; i < items.length; i++) {
        const other = items[i]
        if (other.type === 'bomb' || other.y >= CATCH_LINE_Y) continue
        const otherEta = (CATCH_LINE_Y - other.y) / Math.max(1, other.baseSpeed * speedScale)
        if (
          Math.abs(newEta - otherEta) < BOMB_OVERLAP_ETA_WINDOW &&
          Math.abs(candidateX - other.x) < BOMB_OVERLAP_MIN_DX
        ) {
          return true
        }
      }
      return false
    }

    if (hasConflict(spawnX)) {
      const shiftedX = wrapSpawnX(spawnX + BOMB_OVERLAP_OFFSET_X)
      if (!hasConflict(shiftedX)) {
        return shiftedX
      }

      // 若同 ETA 窗口存在多颗好物，尝试对称偏移及极值安全位，选取离临近好物最远的位置
      let bestX = shiftedX
      let bestMinDist = -1
      const candidates = [
        shiftedX,
        wrapSpawnX(spawnX - BOMB_OVERLAP_OFFSET_X),
        SPAWN_MIN_X,
        SPAWN_MAX_X,
        CANVAS_WIDTH * 0.5,
      ]
      for (let c = 0; c < candidates.length; c++) {
        const cx = candidates[c]
        let minDist = Number.POSITIVE_INFINITY
        for (let i = 0; i < items.length; i++) {
          const other = items[i]
          if (other.type === 'bomb' || other.y >= CATCH_LINE_Y) continue
          const otherEta = (CATCH_LINE_Y - other.y) / Math.max(1, other.baseSpeed * speedScale)
          if (Math.abs(newEta - otherEta) < BOMB_OVERLAP_ETA_WINDOW) {
            const d = Math.abs(cx - other.x)
            if (d < minDist) minDist = d
          }
        }
        if (minDist > bestMinDist) {
          bestMinDist = minDist
          bestX = cx
        }
      }
      return bestX
    }

    return spawnX
  }

  // 规则 ②（好物 100% 键盘可达）：寻找 |newEta - goodEta| 最小的在场好物，minDt < 0.55s 时钳制水平跨度
  let closestGoodX = -1
  let minDt = Number.POSITIVE_INFINITY

  for (let i = 0; i < items.length; i++) {
    const other = items[i]
    if (other.type === 'bomb' || other.y >= CATCH_LINE_Y) continue
    const otherEta = (CATCH_LINE_Y - other.y) / Math.max(1, other.baseSpeed * speedScale)
    const etaDiff = Math.abs(newEta - otherEta)
    if (etaDiff < minDt) {
      minDt = etaDiff
      closestGoodX = other.x
    }
  }

  if (closestGoodX >= 0 && minDt < GOOD_REACH_ETA_WINDOW) {
    const maxReach =
      BASKET_KEYBOARD_SPEED * minDt * GOOD_REACH_SAFETY_FACTOR + GOOD_REACH_BASE_PADDING
    const minAllowedX = Math.max(SPAWN_MIN_X, closestGoodX - maxReach)
    const maxAllowedX = Math.min(SPAWN_MAX_X, closestGoodX + maxReach)
    spawnX = clamp(spawnX, minAllowedX, maxAllowedX)
  }

  return clamp(spawnX, SPAWN_MIN_X, SPAWN_MAX_X)
}

function quantizeBuffDisplaySec(remainingSec: number): number {
  if (remainingSec <= 0) return 0
  return Math.max(0.1, Math.round(remainingSec * 10) / 10)
}

function createInitialEngineState(bestScore: number): FruitCatcherEngineState {
  return {
    status: 'ready',
    basketX: (CANVAS_WIDTH - BASKET_WIDTH) * 0.5,
    basketVx: 0,
    basketCatchAt: -1000,
    basketHurtAt: -1000,
    items: [],
    nextItemId: 1,
    spawnCount: 0,
    score: 0,
    bestScore,
    initialBestScore: bestScore,
    isNewRecord: false,
    lives: INITIAL_LIVES,
    missedFruits: 0,
    combo: 0,
    maxCombo: 0,
    comboMultiplier: 1,
    elapsedPlaySec: 0,
    spawnTimerSec: FIRST_SPAWN_DELAY_SEC,
    freezeRemainingSec: 0,
    doubleRemainingSec: 0,
    eventSeq: 0,
    lastCatchEvent: null,
    lastBombEvent: null,
    lastMissEvent: null,
  }
}

function makeHudSnapshot(engine: FruitCatcherEngineState): HudSnapshot {
  return {
    status: engine.status,
    score: engine.score,
    bestScore: engine.bestScore,
    isNewRecord: engine.isNewRecord,
    lives: engine.lives,
    missedFruits: engine.missedFruits,
    combo: engine.combo,
    maxCombo: engine.maxCombo,
    comboMultiplier: engine.comboMultiplier,
    freezeRemainingSec: quantizeBuffDisplaySec(engine.freezeRemainingSec),
    doubleRemainingSec: quantizeBuffDisplaySec(engine.doubleRemainingSec),
  }
}

function computeMaxDisplayHeight(): number {
  if (typeof window === 'undefined') return CANVAS_HEIGHT
  const vh = window.visualViewport?.height ?? window.innerHeight
  const vw = window.innerWidth
  const reserve = vh < 520 ? 156 : vw <= 640 ? 196 : 216
  return Math.max(160, Math.min(CANVAS_HEIGHT, Math.floor(vh - reserve)))
}

/**
 * 零 shadowBlur、零每帧堆分配的基准渲染器（完整视觉重绘与粒子效果由后续美术单接入）。
 */
function renderFruitCatcherFrame(
  ctx: CanvasRenderingContext2D,
  engine: FruitCatcherEngineState,
  now: number
): void {
  // 1. 背景（按 ctx 缓存渐变，避免每帧分配）
  let bgGrad = bgGradientCache.get(ctx)
  if (!bgGrad) {
    bgGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT)
    bgGrad.addColorStop(0, '#1e1b2e')
    bgGrad.addColorStop(1, '#0f172a')
    bgGradientCache.set(ctx, bgGrad)
  }
  ctx.fillStyle = bgGrad
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

  // Buff 轻量状态边缘提示（零 shadowBlur）
  if (engine.freezeRemainingSec > 0) {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.08)'
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
  }
  if (engine.doubleRemainingSec > 0) {
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.38)'
    ctx.lineWidth = 4
    ctx.strokeRect(2, 2, CANVAS_WIDTH - 4, CANVAS_HEIGHT - 4)
  }

  // 2. 绘制果篮（修复底边控制点越界，并消费 basketCatchAt 实现轻量接果下压反馈）
  const basketX = engine.basketX
  const catchDip = now - engine.basketCatchAt < BASKET_CATCH_DIP_MS ? 2 : 0
  const basketY = BASKET_Y + catchDip

  // 篮身主体
  ctx.fillStyle = 'rgba(180, 96, 52, 0.96)'
  ctx.beginPath()
  ctx.moveTo(basketX + 5, basketY + 10)
  ctx.lineTo(basketX + 2, basketY + BASKET_HEIGHT - 16)
  ctx.quadraticCurveTo(
    basketX + BASKET_WIDTH * 0.5,
    basketY + BASKET_HEIGHT - 2,
    basketX + BASKET_WIDTH - 2,
    basketY + BASKET_HEIGHT - 16
  )
  ctx.lineTo(basketX + BASKET_WIDTH - 5, basketY + 10)
  ctx.closePath()
  ctx.fill()

  // 篮口深色椭圆内腔（视觉上对齐 [basketX + 4, basketX + 76] / y∈[basketY+6, basketY+26] 接取带）
  ctx.fillStyle = 'rgba(92, 54, 28, 0.94)'
  ctx.beginPath()
  ctx.ellipse(
    basketX + BASKET_WIDTH * 0.5,
    basketY + 10,
    BASKET_WIDTH * 0.5 - 5,
    7,
    0,
    0,
    Math.PI * 2
  )
  ctx.fill()

  // 编织竖纹
  ctx.strokeStyle = 'rgba(92, 54, 28, 0.45)'
  ctx.lineWidth = 2
  for (let i = 1; i < 6; i++) {
    const x = basketX + i * (BASKET_WIDTH / 6)
    ctx.beginPath()
    ctx.moveTo(x, basketY + 15)
    ctx.lineTo(x, basketY + BASKET_HEIGHT - 12)
    ctx.stroke()
  }

  // 篮框轮廓
  ctx.strokeStyle = 'rgba(245, 198, 138, 0.72)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(basketX + 5, basketY + 10)
  ctx.lineTo(basketX + 2, basketY + BASKET_HEIGHT - 16)
  ctx.quadraticCurveTo(
    basketX + BASKET_WIDTH * 0.5,
    basketY + BASKET_HEIGHT - 2,
    basketX + BASKET_WIDTH - 2,
    basketY + BASKET_HEIGHT - 16
  )
  ctx.lineTo(basketX + BASKET_WIDTH - 5, basketY + 10)
  ctx.stroke()

  // 3. 绘制掉落物品（零 shadowBlur，使用 item.rotation）
  const items = engine.items
  const radius = ITEM_VISUAL_RADIUS
  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    ctx.save()
    ctx.translate(item.x, item.y)
    ctx.rotate(item.rotation)

    if (item.type === 'bomb') {
      // 炸弹主体 + 警示描边（确保深色背景清晰可见）
      ctx.fillStyle = '#18181b'
      ctx.beginPath()
      ctx.arc(0, 0, radius, 0, Math.PI * 2)
      ctx.fill()

      ctx.strokeStyle = '#f43f5e'
      ctx.lineWidth = 2
      ctx.stroke()

      // 引信与火星点
      ctx.strokeStyle = '#d6b48a'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(0, -radius)
      ctx.lineTo(2, -radius - 7)
      ctx.stroke()

      ctx.fillStyle = '#fbbf24'
      ctx.beginPath()
      ctx.arc(2, -radius - 8, 3, 0, Math.PI * 2)
      ctx.fill()
    } else if (item.type === 'star') {
      // 黄金五角星
      ctx.fillStyle = '#fbbf24'
      ctx.beginPath()
      for (let k = 0; k < 5; k++) {
        const angle = (k * 4 * Math.PI) / 5 - Math.PI / 2
        const px = Math.cos(angle) * radius
        const py = Math.sin(angle) * radius
        if (k === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.closePath()
      ctx.fill()

      ctx.strokeStyle = '#fef08a'
      ctx.lineWidth = 1.5
      ctx.stroke()
    } else if (item.type === 'freeze') {
      // 冰冻雪花
      ctx.strokeStyle = '#38bdf8'
      ctx.lineWidth = 3
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(0, -radius)
      ctx.lineTo(0, radius)
      ctx.moveTo(-radius, 0)
      ctx.lineTo(radius, 0)
      const diagR = radius * 0.7
      ctx.moveTo(-diagR, -diagR)
      ctx.lineTo(diagR, diagR)
      ctx.moveTo(diagR, -diagR)
      ctx.lineTo(-diagR, diagR)
      ctx.stroke()

      ctx.fillStyle = '#e0f2fe'
      ctx.beginPath()
      ctx.arc(0, 0, 3.5, 0, Math.PI * 2)
      ctx.fill()
    } else if (item.type === 'double') {
      // 双倍得分菱形徽章
      ctx.fillStyle = '#f59e0b'
      ctx.beginPath()
      ctx.moveTo(0, -radius)
      ctx.lineTo(radius * 0.78, 0)
      ctx.lineTo(0, radius)
      ctx.lineTo(-radius * 0.78, 0)
      ctx.closePath()
      ctx.fill()

      ctx.strokeStyle = '#fef08a'
      ctx.lineWidth = 1.8
      ctx.stroke()

      ctx.fillStyle = '#18181b'
      ctx.font = '700 10px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('2X', 0, 0.5)
    } else {
      // 普通水果
      ctx.fillStyle = FRUIT_COLOR_MAP[item.type]
      ctx.beginPath()
      ctx.arc(0, 0, radius, 0, Math.PI * 2)
      ctx.fill()

      // 高光
      ctx.fillStyle = 'rgba(255, 255, 255, 0.36)'
      ctx.beginPath()
      ctx.arc(-radius * 0.3, -radius * 0.3, radius * 0.28, 0, Math.PI * 2)
      ctx.fill()

      // 果蒂
      if (item.type !== 'banana') {
        ctx.strokeStyle = '#4ade80'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(0, -radius)
        ctx.lineTo(0, -radius - 5)
        ctx.stroke()
      }
    }

    ctx.restore()
  }
}

export const FruitCatcher: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const fruitMeta = getMiniGameMeta('fruit')
  const boardContainerRef = useRef<HTMLDivElement | null>(null)

  const [initialEngine] = useState<FruitCatcherEngineState>(() =>
    createInitialEngineState(readMiniGameHighScore('fruit') ?? 0)
  )
  const engineRef = useRef<FruitCatcherEngineState>(initialEngine)
  const [hud, setHud] = useState<HudSnapshot>(() => makeHudSnapshot(initialEngine))
  const [maxDisplayHeight, setMaxDisplayHeight] = useState<number>(() => computeMaxDisplayHeight())

  const keysRef = useRef({ left: false, right: false })
  const activePointerIdRef = useRef<number | null>(null)
  const lastFrameTimeRef = useRef<number | null>(null)
  const lastFrameBasketXRef = useRef<number>(initialEngine.basketX)
  const rafIdRef = useRef<number | null>(null)

  // 监听视口变化动态更新 maxDisplayHeight，保证 720p/768p 与手机下果篮 100% 完整可见
  useEffect(() => {
    const updateMaxHeight = () => {
      const next = computeMaxDisplayHeight()
      setMaxDisplayHeight((prev) => (prev === next ? prev : next))
    }

    updateMaxHeight()
    window.addEventListener('resize', updateMaxHeight)
    const vv = window.visualViewport
    vv?.addEventListener('resize', updateMaxHeight)

    return () => {
      window.removeEventListener('resize', updateMaxHeight)
      vv?.removeEventListener('resize', updateMaxHeight)
    }
  }, [])

  const { canvasRef, metrics, getContext, clientToLogical } = useHiDpiCanvas({
    logicalWidth: CANVAS_WIDTH,
    logicalHeight: CANVAS_HEIGHT,
    containerRef: boardContainerRef,
    maxDisplayWidth: CANVAS_WIDTH,
    maxDisplayHeight,
  })

  const drawCurrentFrame = useCallback(
    (ctxOverride?: CanvasRenderingContext2D | null) => {
      const ctx = ctxOverride ?? getContext()
      if (!ctx) return
      renderFruitCatcherFrame(ctx, engineRef.current, performance.now())
    },
    [getContext]
  )

  const syncHud = useCallback((engine: FruitCatcherEngineState) => {
    const next = makeHudSnapshot(engine)
    setHud((prev) => {
      if (
        prev.status === next.status &&
        prev.score === next.score &&
        prev.bestScore === next.bestScore &&
        prev.isNewRecord === next.isNewRecord &&
        prev.lives === next.lives &&
        prev.missedFruits === next.missedFruits &&
        prev.combo === next.combo &&
        prev.maxCombo === next.maxCombo &&
        prev.comboMultiplier === next.comboMultiplier &&
        prev.freezeRemainingSec === next.freezeRemainingSec &&
        prev.doubleRemainingSec === next.doubleRemainingSec
      ) {
        return prev
      }
      return next
    })
  }, [])

  const persistHighScoreIfNeeded = useCallback((engine: FruitCatcherEngineState) => {
    if (engine.score > engine.bestScore) {
      const saved = writeMiniGameHighScore('fruit', engine.score)
      engine.bestScore = saved !== null ? Math.max(engine.score, saved) : engine.score
    }
    engine.isNewRecord = engine.score > engine.initialBestScore && engine.score > 0
  }, [])

  const clearInputs = useCallback(() => {
    keysRef.current.left = false
    keysRef.current.right = false
    activePointerIdRef.current = null
  }, [])

  const startGame = useCallback(() => {
    const engine = engineRef.current
    if (!engine) return

    const latestBest = Math.max(engine.bestScore, readMiniGameHighScore('fruit') ?? 0)
    clearInputs()

    engine.status = 'playing'
    engine.basketX = (CANVAS_WIDTH - BASKET_WIDTH) * 0.5
    engine.basketVx = 0
    engine.basketCatchAt = -1000
    engine.basketHurtAt = -1000
    engine.items.length = 0
    engine.nextItemId = 1
    engine.spawnCount = 0
    engine.score = 0
    engine.bestScore = latestBest
    engine.initialBestScore = latestBest
    engine.isNewRecord = false
    engine.lives = INITIAL_LIVES
    engine.missedFruits = 0
    engine.combo = 0
    engine.maxCombo = 0
    engine.comboMultiplier = 1
    engine.elapsedPlaySec = 0
    engine.spawnTimerSec = FIRST_SPAWN_DELAY_SEC
    engine.freezeRemainingSec = 0
    engine.doubleRemainingSec = 0
    engine.lastCatchEvent = null
    engine.lastBombEvent = null
    engine.lastMissEvent = null

    lastFrameTimeRef.current = null
    lastFrameBasketXRef.current = engine.basketX

    syncHud(engine)
    drawCurrentFrame()
  }, [clearInputs, drawCurrentFrame, syncHud])

  const pauseGame = useCallback(() => {
    const engine = engineRef.current
    if (!engine || engine.status !== 'playing') return
    engine.status = 'paused'
    engine.basketVx = 0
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
    engine.basketVx = 0
    lastFrameTimeRef.current = null
    lastFrameBasketXRef.current = engine.basketX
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

  // 生成单个掉落物（接入开局保护、动态归一化权重与 ETA 公平约束）
  const spawnItem = useCallback((engine: FruitCatcherEngineState) => {
    const { type, isSpecial } = pickSpawnItemKind(engine.elapsedPlaySec, engine.spawnCount)
    const speedFactor = isSpecial ? SPECIAL_SPEED_FACTOR : 1
    const baseSpeed = getBaseFallSpeed(engine.elapsedPlaySec) * speedFactor
    const x = computeFairSpawnX(engine, type, baseSpeed)
    const spinDirection = Math.random() < 0.5 ? -1 : 1
    const spinSpeed =
      type === 'bomb'
        ? spinDirection * (0.6 + Math.random() * 0.6)
        : spinDirection * (1.2 + Math.random() * 1.6)

    engine.items.push({
      id: engine.nextItemId++,
      x,
      y: SPAWN_START_Y,
      prevY: SPAWN_START_Y,
      type,
      isSpecial,
      baseSpeed,
      rotation: Math.random() * Math.PI * 2,
      spin: spinSpeed,
    })
    engine.spawnCount += 1
  }, [])

  // 单帧同步物理与规则推进（全量秒制 dt、篮口扫掠碰撞、同帧扣命护栏、零 GC 压缩）
  const stepSimulation = useCallback(
    (engine: FruitCatcherEngineState, dt: number, now: number): boolean => {
      if (engine.status !== 'playing') return false

      let hudDirty = false
      const prevBasketX = lastFrameBasketXRef.current

      // 1. 键盘移篮（600 px/s，严格钳制至 [0, CANVAS_WIDTH - BASKET_WIDTH]）
      const keyDir = (keysRef.current.right ? 1 : 0) - (keysRef.current.left ? 1 : 0)
      if (keyDir !== 0) {
        engine.basketX = clamp(
          engine.basketX + keyDir * BASKET_KEYBOARD_SPEED * dt,
          0,
          CANVAS_WIDTH - BASKET_WIDTH
        )
      }

      if (dt > 1e-5) {
        const rawVx = (engine.basketX - prevBasketX) / dt
        engine.basketVx = clamp(engine.basketVx * 0.45 + rawVx * 0.55, -1200, 1200)
      }
      lastFrameBasketXRef.current = engine.basketX

      // 2. 纯 dt 推进对局时长与 Buff 剩余时长（彻底杜绝墙钟漂移与后台偷扣）
      engine.elapsedPlaySec += dt

      const prevFreezeDisplay = quantizeBuffDisplaySec(engine.freezeRemainingSec)
      const prevDoubleDisplay = quantizeBuffDisplaySec(engine.doubleRemainingSec)

      if (engine.freezeRemainingSec > 0) {
        engine.freezeRemainingSec = Math.max(0, engine.freezeRemainingSec - dt)
      }
      if (engine.doubleRemainingSec > 0) {
        engine.doubleRemainingSec = Math.max(0, engine.doubleRemainingSec - dt)
      }

      if (
        quantizeBuffDisplaySec(engine.freezeRemainingSec) !== prevFreezeDisplay ||
        quantizeBuffDisplaySec(engine.doubleRemainingSec) !== prevDoubleDisplay
      ) {
        hudDirty = true
      }

      // 3. 刷果计时器推进（冰冻激活期间刷果间隔 ×1.45）
      const isFrozen = engine.freezeRemainingSec > 0
      engine.spawnTimerSec -= isFrozen ? dt / FREEZE_SPAWN_INTERVAL_MULTIPLIER : dt
      if (engine.spawnTimerSec <= 0) {
        spawnItem(engine)
        engine.spawnTimerSec += getBaseSpawnIntervalSec(engine.elapsedPlaySec)
      }

      // 4. 更新全部掉落物 + 篮口上沿连续扫掠碰撞 + 同帧原地数组压缩（零每帧堆分配）
      const items = engine.items
      const speedScale = isFrozen ? FREEZE_SPEED_MULTIPLIER : 1
      const basketX = engine.basketX
      let writeIdx = 0
      let endedMidFrame = false

      for (let i = 0; i < items.length; i++) {
        const item = items[i]

        if (endedMidFrame) {
          // 本帧内已结算归零结束，保留其余在场物品用于结束画面静止展示，不再结算任何伤害
          items[writeIdx++] = item
          continue
        }

        const prevY = item.y
        item.prevY = prevY
        item.y += item.baseSpeed * speedScale * dt
        item.rotation += item.spin * dt

        const isBomb = item.type === 'bomb'
        const colRadius = isBomb ? BOMB_COLLISION_RADIUS : GOOD_ITEM_RADIUS
        const rimInset = isBomb ? BOMB_RIM_INSET : GOOD_RIM_INSET
        const prevBottom = prevY + colRadius
        const currBottom = item.y + colRadius

        // 仅在篮口上沿接取带 [RIM_TOP, RIM_BOTTOM] 内执行连续扫掠判定；穿过下沿后永不再吸回
        const crossedRim = prevBottom <= RIM_BOTTOM && currBottom >= RIM_TOP
        const hitRimX = item.x >= basketX + rimInset && item.x <= basketX + BASKET_WIDTH - rimInset

        if (crossedRim && hitRimX) {
          if (item.type === 'bomb') {
            engine.lives = Math.max(0, engine.lives - 1)
            engine.combo = 0
            engine.comboMultiplier = 1
            engine.basketHurtAt = now
            engine.eventSeq += 1
            engine.lastBombEvent = {
              seq: engine.eventSeq,
              at: now,
              x: item.x,
              y: item.y,
              livesAfter: engine.lives,
            }
            hudDirty = true

            if (engine.lives <= 0) {
              engine.lives = 0
              engine.status = 'over'
              persistHighScoreIfNeeded(engine)
              endedMidFrame = true
            }
          } else {
            // 好物（普通水果或特殊增益道具）
            const caughtType = item.type
            engine.combo += 1
            if (engine.combo > engine.maxCombo) {
              engine.maxCombo = engine.combo
            }
            const multiplier = getComboMultiplier(engine.combo)
            engine.comboMultiplier = multiplier
            engine.basketCatchAt = now

            // 每达成 10 连击倍数，自动回补 1 格漏果容错
            let recoveredMiss = false
            if (engine.combo % COMBO_RECOVER_STEP === 0 && engine.missedFruits > 0) {
              engine.missedFruits = Math.max(0, engine.missedFruits - 1)
              recoveredMiss = true
            }

            const isDouble = engine.doubleRemainingSec > 0
            let earnedPoints = 0

            if (caughtType === 'star') {
              earnedPoints = Math.round(STAR_BASE_POINTS * (isDouble ? 2 : 1))
              engine.score += earnedPoints
            } else if (caughtType === 'freeze') {
              engine.freezeRemainingSec = Math.min(
                FREEZE_MAX_SEC,
                engine.freezeRemainingSec + FREEZE_ADD_SEC
              )
            } else if (caughtType === 'double') {
              engine.doubleRemainingSec = Math.min(
                DOUBLE_MAX_SEC,
                engine.doubleRemainingSec + DOUBLE_ADD_SEC
              )
            } else {
              const basePoints = FRUIT_POINTS_MAP[caughtType]
              earnedPoints = Math.round(basePoints * multiplier * (isDouble ? 2 : 1))
              engine.score += earnedPoints
            }

            if (earnedPoints > 0) {
              persistHighScoreIfNeeded(engine)
            }

            engine.eventSeq += 1
            engine.lastCatchEvent = {
              seq: engine.eventSeq,
              at: now,
              x: item.x,
              y: item.y,
              itemType: caughtType,
              points: earnedPoints,
              combo: engine.combo,
              multiplier,
              isDouble,
              recoveredMiss,
            }
            hudDirty = true
          }

          // 已接取/引爆：移出列表
          continue
        }

        // 跌出底边处理
        if (item.y - ITEM_OFFSCREEN_MARGIN > CANVAS_HEIGHT) {
          if (!isBomb && !item.isSpecial) {
            // 普通水果漏接：重置连击，漏果计数 +1；满 5 扣 1 命并归零
            engine.combo = 0
            engine.comboMultiplier = 1
            engine.missedFruits += 1

            let lifeLost = false
            if (engine.missedFruits >= MISS_LIMIT) {
              engine.missedFruits = 0
              engine.lives = Math.max(0, engine.lives - 1)
              engine.basketHurtAt = now
              lifeLost = true
            }

            engine.eventSeq += 1
            engine.lastMissEvent = {
              seq: engine.eventSeq,
              at: now,
              x: item.x,
              itemType: item.type as OrdinaryFruitType,
              missedFruits: engine.missedFruits,
              lifeLost,
            }
            hudDirty = true

            if (engine.lives <= 0) {
              engine.lives = 0
              engine.status = 'over'
              persistHighScoreIfNeeded(engine)
              endedMidFrame = true
            }
          }
          continue
        }

        items[writeIdx++] = item
      }

      items.length = writeIdx
      return hudDirty
    },
    [persistHighScoreIfNeeded, spawnItem]
  )

  // 单一 rAF 主循环（仅依赖运行状态，彻底解耦得分/最高分状态）
  const isLoopActive = hud.status === 'playing'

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
      if (!engine || engine.status !== 'playing') {
        rafIdRef.current = null
        return
      }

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
        renderFruitCatcherFrame(ctx, engine, now)
      }

      if (engine.status === 'playing') {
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

  // 画布缩放或 DPR 变化时立即重绘（含暂停与结算帧）
  useEffect(() => {
    drawCurrentFrame()
  }, [drawCurrentFrame, metrics])

  // 切后台 / 窗口失焦自动暂停并清空按键，冻结 Buff 与难度计时
  useEffect(() => {
    const handleBackgroundPause = () => {
      keysRef.current.left = false
      keysRef.current.right = false
      activePointerIdRef.current = null

      const engine = engineRef.current
      if (engine && engine.status === 'playing') {
        engine.status = 'paused'
        engine.basketVx = 0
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

  // 键盘事件（按物理键码 e.code 防大写/Shift 粘滞，前置修饰键过滤与 preventDefault 防滚屏）
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return

      const engine = engineRef.current
      if (!engine) return

      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        if (e.code === 'ArrowLeft') e.preventDefault()
        if (engine.status === 'playing') {
          keysRef.current.left = true
        }
        return
      }

      if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        if (e.code === 'ArrowRight') e.preventDefault()
        if (engine.status === 'playing') {
          keysRef.current.right = true
        }
        return
      }

      if (e.code === 'KeyP') {
        if (e.repeat) return
        if (engine.status === 'playing' || engine.status === 'paused') {
          e.preventDefault()
          togglePause()
        }
        return
      }

      if (e.code === 'Space' || e.code === 'Enter') {
        if (e.repeat) return
        if (e.target instanceof HTMLButtonElement) {
          return
        }
        if (e.code === 'Space') {
          e.preventDefault()
        }

        if (engine.status === 'ready' || engine.status === 'over') {
          e.preventDefault()
          startGame()
        } else if (engine.status === 'playing' && e.code === 'Space') {
          pauseGame()
        } else if (engine.status === 'paused') {
          e.preventDefault()
          resumeGame()
        }
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        keysRef.current.left = false
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        keysRef.current.right = false
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
    }
  }, [pauseGame, resumeGame, startGame, togglePause])

  // 统一 Pointer Events + clientToLogical 缩放映射 + 滑出画布贴边无死区
  const moveBasketToClientPoint = useCallback(
    (clientX: number, clientY: number) => {
      const engine = engineRef.current
      if (!engine || engine.status !== 'playing') return
      const logical = clientToLogical(clientX, clientY)
      engine.basketX = clamp(logical.x - BASKET_WIDTH * 0.5, 0, CANVAS_WIDTH - BASKET_WIDTH)
    },
    [clientToLogical]
  )

  // 鼠标在画布外侧平滑贴边：窗口级 pointermove（仅限 mouse 且局内）消除边缘停顿死区
  useEffect(() => {
    if (!isLoopActive) return

    const handleWindowPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      moveBasketToClientPoint(e.clientX, e.clientY)
    }

    window.addEventListener('pointermove', handleWindowPointerMove)
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove)
    }
  }, [isLoopActive, moveBasketToClientPoint])

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const engine = engineRef.current
    if (!engine || engine.status !== 'playing') return
    if (e.pointerType === 'mouse' && e.button !== 0) return

    activePointerIdRef.current = e.pointerId
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // 某些合成指针事件不支持 setPointerCapture，安全忽略
    }
    moveBasketToClientPoint(e.clientX, e.clientY)
  }

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const engine = engineRef.current
    if (!engine || engine.status !== 'playing') return
    if (e.pointerType !== 'mouse' && activePointerIdRef.current !== e.pointerId) return
    moveBasketToClientPoint(e.clientX, e.clientY)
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
  }

  const canTogglePause = hud.status === 'playing' || hud.status === 'paused'
  const freezeRatio = clamp(hud.freezeRemainingSec / FREEZE_MAX_SEC, 0, 1)
  const doubleRatio = clamp(hud.doubleRemainingSec / DOUBLE_MAX_SEC, 0, 1)
  const hasActiveBuff = hud.freezeRemainingSec > 0 || hud.doubleRemainingSec > 0

  const headerActions = (
    <>
      <span className={styles.bestBadge} aria-label={`最高分 ${hud.bestScore}`}>
        最高 <strong>{hud.bestScore.toLocaleString()}</strong>
      </span>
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
          startGame()
        }}
      >
        重开
      </button>
    </>
  )

  return (
    <GameModal
      title={fruitMeta?.name ?? '接水果'}
      categoryLabel={fruitMeta?.categoryLabel ?? '敏捷'}
      accentColor={fruitMeta?.accent ?? '#f43f5e'}
      accentRgb={fruitMeta?.accentRgb ?? '244, 63, 94'}
      headerActions={headerActions}
      hints={FRUIT_HINTS}
      maxWidth={460}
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
            <span className={styles.statLabel}>生命</span>
            <div className={styles.lives} aria-label={`剩余生命 ${hud.lives} / ${INITIAL_LIVES}`}>
              {Array.from({ length: INITIAL_LIVES }).map((_, idx) =>
                idx < hud.lives ? (
                  <svg
                    key={idx}
                    className={styles.heart}
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
                      fill="#f43f5e"
                    />
                  </svg>
                ) : (
                  <svg
                    key={idx}
                    className={styles.heartEmpty}
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
                      stroke="rgba(255, 255, 255, 0.35)"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )
              )}
            </div>
          </div>

          <div
            className={classNames(styles.stat, {
              [styles.statWarn]: hud.missedFruits >= MISS_LIMIT - 1,
            })}
          >
            <span className={styles.statLabel}>
              漏果 {hud.missedFruits}/{MISS_LIMIT}
            </span>
            <div
              className={styles.missSlots}
              aria-label={`漏果容错 ${hud.missedFruits} / ${MISS_LIMIT}`}
            >
              {Array.from({ length: MISS_LIMIT }).map((_, idx) => (
                <span
                  key={idx}
                  className={classNames(styles.missPip, {
                    [styles.missPipUsed]: idx < hud.missedFruits,
                  })}
                />
              ))}
            </div>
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
            onLostPointerCapture={handleCanvasPointerEnd}
          />

          {/* 画布顶部安全区 Buff 实时倒计时浮层（不占额外垂直布局高度） */}
          {hasActiveBuff && (
            <div className={styles.buffHudLayer} aria-live="off">
              {hud.doubleRemainingSec > 0 && (
                <div className={classNames(styles.buffPill, styles.buffDouble)}>
                  <div className={styles.buffRow}>
                    <span>✨ 双倍得分</span>
                    <strong>{hud.doubleRemainingSec.toFixed(1)}s</strong>
                  </div>
                  <div className={styles.buffTrack}>
                    <div
                      className={styles.buffFill}
                      style={{ width: `${Math.round(doubleRatio * 100)}%` }}
                    />
                  </div>
                </div>
              )}
              {hud.freezeRemainingSec > 0 && (
                <div className={classNames(styles.buffPill, styles.buffFreeze)}>
                  <div className={styles.buffRow}>
                    <span>❄️ 时间减速</span>
                    <strong>{hud.freezeRemainingSec.toFixed(1)}s</strong>
                  </div>
                  <div className={styles.buffTrack}>
                    <div
                      className={styles.buffFill}
                      style={{ width: `${Math.round(freezeRatio * 100)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {hud.status === 'ready' && (
            <div className={styles.messageOverlay}>
              <div className={styles.messageCard}>
                <h3>接水果</h3>
                <p>用篮口接住水果冲击高连击，避开炸弹 💣</p>
                <p className={styles.hint}>
                  漏接 {MISS_LIMIT} 颗普通水果扣 1 命 · 每 10 连击回补 1 格
                </p>
                <p className={styles.hint}>⭐ +50分 · ❄️ 减速(+5s) · ✨ 双倍(+8s)</p>
                <div className={styles.actionRow}>
                  <button
                    type="button"
                    className={styles.primaryBtn}
                    onClick={(e) => {
                      e.currentTarget.blur()
                      startGame()
                    }}
                  >
                    开始游戏
                  </button>
                </div>
              </div>
            </div>
          )}

          {hud.status === 'paused' && (
            <div className={styles.messageOverlay}>
              <div className={styles.messageCard}>
                <h3>游戏已暂停</h3>
                <p>按 P / Space / Enter 或点击下方按钮继续</p>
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
                      startGame()
                    }}
                  >
                    重新开始
                  </button>
                </div>
              </div>
            </div>
          )}

          {hud.status === 'over' && (
            <div className={styles.messageOverlay}>
              <div className={styles.messageCard}>
                <h3>游戏结束</h3>
                <div className={styles.scoreBox}>
                  <p className={styles.finalScore}>
                    本次得分 <strong>{hud.score.toLocaleString()}</strong>
                  </p>
                  <p className={styles.bestScoreText}>
                    最高纪录 <strong>{hud.bestScore.toLocaleString()}</strong> · 最高连击{' '}
                    <strong>{hud.maxCombo}</strong>
                  </p>
                </div>
                {hud.isNewRecord && <p className={styles.congrats}>刷新最高纪录！</p>}
                <div className={styles.actionRow}>
                  <button
                    type="button"
                    className={styles.primaryBtn}
                    onClick={(e) => {
                      e.currentTarget.blur()
                      startGame()
                    }}
                  >
                    再来一局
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
