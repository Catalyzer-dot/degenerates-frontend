import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { X } from '../icons/Icons'
import {
  CANVAS_LOGICAL_HEIGHT,
  CANVAS_LOGICAL_WIDTH,
  CELL_SIZE,
  EARLY_WAVE_BONUS,
  ENEMY_CONFIGS,
  GRID_HEIGHT,
  GRID_WIDTH,
  INITIAL_LIVES,
  LEVELS,
  MAX_FRAME_DT_SEC,
  TOWER_CONFIGS,
  TOWER_TYPE_ORDER,
  buildPathCellSet,
  buildTowerAt,
  canStartStandardWave,
  canTriggerEarlyWave,
  cellKey,
  createGameState,
  formatWavePreview,
  getSellRefund,
  getTotalScore,
  getTowerStatsForLevel,
  getUpgradeCost,
  isWaveInProgress,
  samplePathPosition,
  sellTowerById,
  startNextWave,
  stepSimulation,
  upgradeTowerById,
  validateTowerPlacement,
  type EnemyType,
  type GamePhase,
  type GameSpeed,
  type GameState,
  type LevelConfig,
  type PlacementFailureReason,
  type Position,
  type Tower,
  type TowerLevel,
  type TowerType,
} from './towerDefenseEngine'
import styles from './TowerDefense.module.scss'

// ---------------------------------------------------------------------------
// High-score persistence (aligned 100% with MiniGames/shared/miniGameMeta.ts)
// ---------------------------------------------------------------------------
const TOWER_SCORE_KEYS = [
  'minigame_highscore_tower',
  'towerdefense_highscore',
  'tower-best-score',
] as const

function parsePositiveScore(raw: string | null): number | null {
  if (!raw) return null
  const parsed = Number.parseInt(raw.trim(), 10)
  if (!Number.isFinite(parsed) || parsed <= 0) return null
  return parsed
}

function readTowerHighScore(): number | null {
  if (typeof window === 'undefined') return null
  let best: number | null = null
  for (const key of TOWER_SCORE_KEYS) {
    try {
      const value = parsePositiveScore(window.localStorage.getItem(key))
      if (value !== null && (best === null || value > best)) {
        best = value
      }
    } catch {
      return best
    }
  }
  return best
}

function writeTowerHighScore(score: number): number | null {
  if (typeof window === 'undefined' || !Number.isFinite(score) || score <= 0) return null
  const normalized = Math.floor(score)
  const current = readTowerHighScore()
  if (current !== null && normalized <= current) {
    return current
  }
  try {
    window.localStorage.setItem(TOWER_SCORE_KEYS[0], String(normalized))
    return normalized
  } catch {
    return current
  }
}

// ---------------------------------------------------------------------------
// Body scroll lock (aligned with MiniGames/shared/GameModal.tsx)
// ---------------------------------------------------------------------------
let activeBodyLocks = 0
let savedBodyOverflow: string | null = null

function lockBodyScroll() {
  if (typeof document === 'undefined') return
  if (activeBodyLocks === 0) {
    savedBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  activeBodyLocks += 1
}

function unlockBodyScroll() {
  if (typeof document === 'undefined') return
  activeBodyLocks = Math.max(0, activeBodyLocks - 1)
  if (activeBodyLocks === 0) {
    document.body.style.overflow = savedBodyOverflow ?? ''
    savedBodyOverflow = null
  }
}

// ---------------------------------------------------------------------------
// HiDPI responsive 20:12 Canvas hook (CSS aspect-ratio driven, native pixel sharp)
// ---------------------------------------------------------------------------
function getClampedDpr(maxDpr = 2.5): number {
  if (typeof window === 'undefined') return 1
  const safeMax = Math.min(3, Math.max(1, maxDpr))
  const raw = window.devicePixelRatio || 1
  return Math.min(safeMax, Math.max(1, raw))
}

function useResponsiveHiDpiCanvas(
  logicalWidth: number,
  logicalHeight: number,
  stageRef: React.RefObject<HTMLDivElement | null>
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const scaleRef = useRef<{ sx: number; sy: number }>({ sx: 1, sy: 1 })

  const syncCanvas = useCallback((): CanvasRenderingContext2D | null => {
    const canvas = canvasRef.current
    if (!canvas) return null

    const dpr = getClampedDpr(3)
    const stage = stageRef.current ?? canvas.parentElement
    const rect = stage?.getBoundingClientRect()

    const cssWidth = rect && rect.width > 16 ? rect.width : logicalWidth
    const cssHeight = rect && rect.height > 16 ? rect.height : logicalHeight

    const physicalWidth = Math.max(1, Math.round(cssWidth * dpr))
    const physicalHeight = Math.max(1, Math.round(cssHeight * dpr))

    if (canvas.width !== physicalWidth) canvas.width = physicalWidth
    if (canvas.height !== physicalHeight) canvas.height = physicalHeight

    const sx = physicalWidth / logicalWidth
    const sy = physicalHeight / logicalHeight
    scaleRef.current = { sx, sy }

    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.setTransform(sx, 0, 0, sy, 0, 0)
    }
    return ctx
  }, [logicalHeight, logicalWidth, stageRef])

  const getContext = useCallback((): CanvasRenderingContext2D | null => {
    const canvas = canvasRef.current
    if (!canvas) return null
    if (canvas.width <= 1 || canvas.height <= 1) {
      return syncCanvas()
    }
    const ctx = canvas.getContext('2d')
    if (ctx) {
      const { sx, sy } = scaleRef.current
      ctx.setTransform(sx, 0, 0, sy, 0, 0)
    }
    return ctx
  }, [syncCanvas])

  const clientToGridCell = useCallback(
    (clientX: number, clientY: number): Position | null => {
      const canvas = canvasRef.current
      if (!canvas) return null
      const rect = canvas.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return null
      const lx = ((clientX - rect.left) / rect.width) * logicalWidth
      const ly = ((clientY - rect.top) / rect.height) * logicalHeight
      const gx = Math.floor(lx / CELL_SIZE)
      const gy = Math.floor(ly / CELL_SIZE)
      if (gx < 0 || gx >= GRID_WIDTH || gy < 0 || gy >= GRID_HEIGHT) {
        return null
      }
      return { x: gx, y: gy }
    },
    [logicalHeight, logicalWidth]
  )

  useEffect(() => {
    const initialRaf = window.requestAnimationFrame(() => {
      syncCanvas()
    })

    const target = stageRef.current ?? canvasRef.current?.parentElement ?? null
    let resizeObserver: ResizeObserver | null = null
    if (target && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        syncCanvas()
      })
      resizeObserver.observe(target)
    }

    const handleResize = () => {
      syncCanvas()
    }
    window.addEventListener('resize', handleResize)

    let disposed = false
    let mq: MediaQueryList | null = null
    let mqHandler: (() => void) | null = null

    const teardownMq = () => {
      if (mq && mqHandler) {
        mq.removeEventListener('change', mqHandler)
      }
      mq = null
      mqHandler = null
    }

    const setupMq = () => {
      if (disposed || typeof window.matchMedia !== 'function') return
      teardownMq()
      const nextMq = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
      const handler = () => {
        if (disposed) return
        syncCanvas()
        setupMq()
      }
      nextMq.addEventListener('change', handler, { once: true })
      mq = nextMq
      mqHandler = handler
    }
    setupMq()

    return () => {
      disposed = true
      window.cancelAnimationFrame(initialRaf)
      resizeObserver?.disconnect()
      window.removeEventListener('resize', handleResize)
      teardownMq()
    }
  }, [stageRef, syncCanvas])

  return { canvasRef, getContext, syncCanvas, clientToGridCell }
}

// ---------------------------------------------------------------------------
// Formatting & UI helper utilities
// ---------------------------------------------------------------------------
function formatStatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1)
}

function formatAttackRate(fireInterval: number): string {
  return `${(1 / fireInterval).toFixed(2)}/s`
}

function getPlacementErrorMessage(
  reason: PlacementFailureReason | undefined,
  requiredGold?: number
): string {
  switch (reason) {
    case 'start':
      return '无法在次元传送入口建造防御塔'
    case 'end':
      return '无法在能量核心基地建造防御塔'
    case 'path':
      return '无法在敌人行进通道上建造'
    case 'tower':
      return '该格已部署防御塔'
    case 'gold':
      return `金币不足，需要 ${requiredGold ?? 0} 金币`
    default:
      return '该位置无法建造'
  }
}

// ---------------------------------------------------------------------------
// Pure Client-Side Visual Juice State (100% decoupled from core simulation)
// ---------------------------------------------------------------------------
type ParticleShape = 'triangle' | 'diamond' | 'spark' | 'crystal'

interface VisualParticle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  rotation: number
  spin: number
  color: string
  shape: ParticleShape
  age: number
  duration: number
  drag: number
}

interface ImpactRing {
  x: number
  y: number
  startRadius: number
  endRadius: number
  color: string
  lineWidth: number
  age: number
  duration: number
}

interface EnemyVisualTrack {
  trailHp: number
  trailDelay: number
  hitFlash: number
  headingAngle: number
}

interface EnemySnapshot {
  x: number
  y: number
  hp: number
  maxHp: number
  type: EnemyType
  distanceTraveled: number
  slowed: boolean
}

interface VisualJuiceState {
  particles: VisualParticle[]
  rings: ImpactRing[]
  enemyVisuals: Map<number, EnemyVisualTrack>
  prevEnemies: Map<number, EnemySnapshot>
  prevLives: number
  lastSeenEffectId: number
  baseFlashAlpha: number
  shakeRemaining: number
  shakeDuration: number
  shakeMagnitude: number
  seed: number
}

const MAX_PARTICLES = 180

function createVisualJuiceState(initialLives: number): VisualJuiceState {
  return {
    particles: [],
    rings: [],
    enemyVisuals: new Map(),
    prevEnemies: new Map(),
    prevLives: initialLives,
    lastSeenEffectId: 0,
    baseFlashAlpha: 0,
    shakeRemaining: 0,
    shakeDuration: 0.24,
    shakeMagnitude: 0,
    seed: 1337,
  }
}

function nextVisualRand(juice: VisualJuiceState): number {
  juice.seed = (juice.seed * 1664525 + 1013904223) >>> 0
  return juice.seed / 0xffffffff
}

function computeEnemyHeading(path: readonly Position[], distanceTraveled: number): number {
  const maxDist = Math.max(0, path.length - 1)
  if (maxDist <= 0) return 0
  const clamped = Math.max(0, Math.min(distanceTraveled, maxDist))
  const eps = 0.08
  if (clamped + eps <= maxDist) {
    const a = samplePathPosition(path, clamped)
    const b = samplePathPosition(path, clamped + eps)
    return Math.atan2(b.y - a.y, b.x - a.x)
  }
  const a = samplePathPosition(path, Math.max(0, clamped - eps))
  const b = samplePathPosition(path, clamped)
  return Math.atan2(b.y - a.y, b.x - a.x)
}

function pushParticle(juice: VisualJuiceState, particle: VisualParticle) {
  if (juice.particles.length >= MAX_PARTICLES) {
    juice.particles.shift()
  }
  juice.particles.push(particle)
}

function spawnKillBurst(
  juice: VisualJuiceState,
  x: number,
  y: number,
  enemyType: EnemyType,
  wasSlowed: boolean
) {
  const palette =
    enemyType === 'tank'
      ? ['#ef4444', '#fb7185', '#fb923c', '#fecaca']
      : enemyType === 'fast'
        ? ['#facc15', '#fde047', '#fb923c', '#fef9c3']
        : ['#22c55e', '#4ade80', '#86efac', '#bbf7d0']

  const count = enemyType === 'tank' ? 16 : enemyType === 'fast' ? 11 : 10
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (nextVisualRand(juice) - 0.5) * 0.55
    const speed = (enemyType === 'tank' ? 75 : 62) + nextVisualRand(juice) * 85
    const color =
      wasSlowed && i % 3 === 0
        ? '#67e8f9'
        : palette[Math.floor(nextVisualRand(juice) * palette.length)]
    const shape: ParticleShape =
      wasSlowed && i % 3 === 0 ? 'crystal' : i % 2 === 0 ? 'triangle' : 'diamond'

    pushParticle(juice, {
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: (enemyType === 'tank' ? 4.4 : 3.4) + nextVisualRand(juice) * 2.4,
      rotation: nextVisualRand(juice) * Math.PI * 2,
      spin: (nextVisualRand(juice) - 0.5) * 14,
      color,
      shape,
      age: 0,
      duration: 0.34 + nextVisualRand(juice) * 0.24,
      drag: 3.4,
    })
  }

  juice.rings.push({
    x,
    y,
    startRadius: 4,
    endRadius: enemyType === 'tank' ? 28 : 20,
    color: palette[0],
    lineWidth: enemyType === 'tank' ? 2.6 : 1.8,
    age: 0,
    duration: 0.28,
  })
}

function spawnHitSparks(
  juice: VisualJuiceState,
  x: number,
  y: number,
  towerType: TowerType,
  impactAngle: number
) {
  if (towerType === 'frost') {
    for (let i = 0; i < 6; i++) {
      const a = nextVisualRand(juice) * Math.PI * 2
      const speed = 22 + nextVisualRand(juice) * 44
      pushParticle(juice, {
        x,
        y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        size: 2.8 + nextVisualRand(juice) * 2,
        rotation: a,
        spin: (nextVisualRand(juice) - 0.5) * 8,
        color: i % 2 === 0 ? '#67e8f9' : '#c4b5fd',
        shape: 'crystal',
        age: 0,
        duration: 0.32 + nextVisualRand(juice) * 0.2,
        drag: 2.5,
      })
    }
    return
  }

  const count = towerType === 'sniper' ? 7 : 3
  const baseColor = towerType === 'sniper' ? '#fb7185' : '#7dd3fc'
  const hotColor = towerType === 'sniper' ? '#ffe4e6' : '#e0f2fe'

  for (let i = 0; i < count; i++) {
    const spread = (nextVisualRand(juice) - 0.5) * (towerType === 'sniper' ? 2.1 : 1.6)
    const angle = impactAngle + Math.PI + spread
    const speed = (towerType === 'sniper' ? 85 : 55) + nextVisualRand(juice) * 65
    pushParticle(juice, {
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: towerType === 'sniper' ? 3.2 : 2.3,
      rotation: angle,
      spin: 0,
      color: i === 0 ? hotColor : baseColor,
      shape: 'spark',
      age: 0,
      duration: towerType === 'sniper' ? 0.24 : 0.16,
      drag: 4.5,
    })
  }
}

function spawnBreachBurst(juice: VisualJuiceState, x: number, y: number) {
  for (let i = 0; i < 14; i++) {
    const a = (Math.PI * 2 * i) / 14 + (nextVisualRand(juice) - 0.5) * 0.3
    const speed = 55 + nextVisualRand(juice) * 90
    pushParticle(juice, {
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      size: 3.4 + nextVisualRand(juice) * 2.2,
      rotation: a,
      spin: (nextVisualRand(juice) - 0.5) * 10,
      color: i % 2 === 0 ? '#f43f5e' : '#fda4af',
      shape: 'diamond',
      age: 0,
      duration: 0.42,
      drag: 3.2,
    })
  }
  juice.rings.push({
    x,
    y,
    startRadius: 6,
    endRadius: 36,
    color: '#f43f5e',
    lineWidth: 2.8,
    age: 0,
    duration: 0.36,
  })
}

function updateVisualJuice(
  juice: VisualJuiceState,
  state: GameState,
  level: LevelConfig,
  rawDtSec: number,
  reducedMotion: boolean
) {
  const maxDist = Math.max(0, level.path.length - 1)
  const endPos = level.path[maxDist]

  // 1. Detect base breach (life loss)
  const livesLost = state.lives < juice.prevLives
  if (livesLost) {
    juice.baseFlashAlpha = 1
    if (!reducedMotion) {
      juice.shakeDuration = 0.24
      juice.shakeRemaining = 0.24
      juice.shakeMagnitude = 5.5
    }
    if (endPos) {
      spawnBreachBurst(juice, (endPos.x + 0.5) * CELL_SIZE, (endPos.y + 0.5) * CELL_SIZE)
    }
  }
  juice.prevLives = state.lives

  // 2. Sync enemy visuals (damage flash, delayed damage trail, heading angle)
  const activeIds = new Set<number>()
  for (const enemy of state.enemies) {
    activeIds.add(enemy.id)
    const prev = juice.prevEnemies.get(enemy.id)
    let track = juice.enemyVisuals.get(enemy.id)
    const headingAngle = computeEnemyHeading(level.path, enemy.distanceTraveled)

    if (!track) {
      track = {
        trailHp: enemy.hp,
        trailDelay: 0,
        hitFlash: 0,
        headingAngle,
      }
      juice.enemyVisuals.set(enemy.id, track)
    } else {
      track.headingAngle = headingAngle
    }

    if (prev && enemy.hp < prev.hp) {
      track.hitFlash = 0.085
      track.trailDelay = 0.14
      track.trailHp = Math.max(track.trailHp, prev.hp)
    }

    if (track.hitFlash > 0) {
      track.hitFlash = Math.max(0, track.hitFlash - rawDtSec)
    }
    if (track.trailDelay > 0) {
      track.trailDelay = Math.max(0, track.trailDelay - rawDtSec)
    } else if (track.trailHp > enemy.hp) {
      track.trailHp = Math.max(enemy.hp, track.trailHp - enemy.maxHp * 1.45 * rawDtSec)
    } else {
      track.trailHp = enemy.hp
    }
  }

  // 3. Detect killed enemies (disappeared before reaching base exit)
  for (const [id, prev] of juice.prevEnemies) {
    if (!activeIds.has(id)) {
      juice.enemyVisuals.delete(id)
      const reachedEnd = livesLost && prev.distanceTraveled >= maxDist - 0.85
      if (!reachedEnd && !reducedMotion) {
        spawnKillBurst(
          juice,
          (prev.x + 0.5) * CELL_SIZE,
          (prev.y + 0.5) * CELL_SIZE,
          prev.type,
          prev.slowed
        )
      }
    }
  }

  // Rebuild previous enemy snapshot for next tick
  juice.prevEnemies.clear()
  for (const enemy of state.enemies) {
    juice.prevEnemies.set(enemy.id, {
      x: enemy.position.x,
      y: enemy.position.y,
      hp: enemy.hp,
      maxHp: enemy.maxHp,
      type: enemy.type,
      distanceTraveled: enemy.distanceTraveled,
      slowed: enemy.slowUntil > state.simTime,
    })
  }

  // 4. Spawn combat sparks for newly created engine shot effects
  let highestEffectId = juice.lastSeenEffectId
  for (const fx of state.effects) {
    if (fx.id > juice.lastSeenEffectId) {
      if (fx.id > highestEffectId) highestEffectId = fx.id
      if (fx.kind === 'shot' && !reducedMotion) {
        const tx = (fx.to.x + 0.5) * CELL_SIZE
        const ty = (fx.to.y + 0.5) * CELL_SIZE
        const fxX = (fx.from.x + 0.5) * CELL_SIZE
        const fxY = (fx.from.y + 0.5) * CELL_SIZE
        const angle = Math.atan2(ty - fxY, tx - fxX)
        spawnHitSparks(juice, tx, ty, fx.towerType, angle)
      }
    }
  }
  juice.lastSeenEffectId = highestEffectId

  // 5. Advance particles, rings, breach flash & micro-shake
  if (juice.baseFlashAlpha > 0) {
    juice.baseFlashAlpha = Math.max(0, juice.baseFlashAlpha - rawDtSec * 2.8)
  }
  if (juice.shakeRemaining > 0) {
    juice.shakeRemaining = Math.max(0, juice.shakeRemaining - rawDtSec)
  }

  if (juice.particles.length > 0) {
    const nextParticles: VisualParticle[] = []
    for (const p of juice.particles) {
      p.age += rawDtSec
      if (p.age >= p.duration) continue
      const damp = Math.exp(-p.drag * rawDtSec)
      p.vx *= damp
      p.vy *= damp
      p.x += p.vx * rawDtSec
      p.y += p.vy * rawDtSec
      p.rotation += p.spin * rawDtSec
      nextParticles.push(p)
    }
    juice.particles = nextParticles
  }

  if (juice.rings.length > 0) {
    const nextRings: ImpactRing[] = []
    for (const r of juice.rings) {
      r.age += rawDtSec
      if (r.age >= r.duration) continue
      nextRings.push(r)
    }
    juice.rings = nextRings
  }
}

// ---------------------------------------------------------------------------
// Canvas Geometry Helper Primitives
// ---------------------------------------------------------------------------
function traceRegularPolygon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  rotationOffset = 0
) {
  ctx.beginPath()
  for (let i = 0; i < sides; i++) {
    const angle = rotationOffset + (Math.PI * 2 * i) / sides
    const px = cx + Math.cos(angle) * radius
    const py = cy + Math.sin(angle) * radius
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
}

function drawCornerBrackets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  len: number,
  color: string,
  lineWidth = 2
) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = lineWidth
  ctx.lineCap = 'square'
  ctx.beginPath()
  // Top-left
  ctx.moveTo(x, y + len)
  ctx.lineTo(x, y)
  ctx.lineTo(x + len, y)
  // Top-right
  ctx.moveTo(x + w - len, y)
  ctx.lineTo(x + w, y)
  ctx.lineTo(x + w, y + len)
  // Bottom-right
  ctx.moveTo(x + w, y + h - len)
  ctx.lineTo(x + w, y + h)
  ctx.lineTo(x + w - len, y + h)
  // Bottom-left
  ctx.moveTo(x + len, y + h)
  ctx.lineTo(x, y + h)
  ctx.lineTo(x, y + h - len)
  ctx.stroke()
  ctx.restore()
}

function drawMuzzleStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  coreColor: string,
  outerColor: string,
  alpha: number
) {
  ctx.save()
  ctx.translate(x, y)
  ctx.globalAlpha = alpha

  // Soft bloom
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 1.4)
  grad.addColorStop(0, coreColor)
  grad.addColorStop(0.45, outerColor)
  grad.addColorStop(1, 'rgba(56, 189, 248, 0)')
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(0, 0, radius * 1.4, 0, Math.PI * 2)
  ctx.fill()

  // Crisp 4-point star flare
  ctx.fillStyle = coreColor
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? radius : radius * 0.28
    const a = (Math.PI / 4) * i
    const px = Math.cos(a) * r
    const py = Math.sin(a) * r
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

// ---------------------------------------------------------------------------
// 6 Modular Canvas 2D Renderers (Tactical Sci-Fi Fortress Art Pass)
// ---------------------------------------------------------------------------
interface RenderInteractionState {
  selectedBuildType: TowerType | null
  selectedTowerId: number | null
  hoveredCell: Position | null
  pendingTouchCell: Position | null
  pathSet: Set<string>
  visualTimeSec: number
  reducedMotion: boolean
}

function drawGridAndPath(
  ctx: CanvasRenderingContext2D,
  level: LevelConfig,
  pathSet: Set<string>,
  visualTimeSec: number,
  reducedMotion: boolean
) {
  // 1. Deep Obsidian Dark tactical stage base + ambient cyan top radial bloom
  ctx.fillStyle = '#070b13'
  ctx.fillRect(0, 0, CANVAS_LOGICAL_WIDTH, CANVAS_LOGICAL_HEIGHT)

  const ambient = ctx.createRadialGradient(
    CANVAS_LOGICAL_WIDTH * 0.5,
    CANVAS_LOGICAL_HEIGHT * 0.12,
    20,
    CANVAS_LOGICAL_WIDTH * 0.5,
    CANVAS_LOGICAL_HEIGHT * 0.55,
    CANVAS_LOGICAL_WIDTH * 0.72
  )
  ambient.addColorStop(0, 'rgba(56, 189, 248, 0.08)')
  ambient.addColorStop(1, 'rgba(7, 11, 19, 0)')
  ctx.fillStyle = ambient
  ctx.fillRect(0, 0, CANVAS_LOGICAL_WIDTH, CANVAS_LOGICAL_HEIGHT)

  // 2. Highland buildable tactical armor plates (micro-chamfered dark tiles)
  for (let y = 0; y < GRID_HEIGHT; y++) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      if (pathSet.has(cellKey(x, y))) continue
      const px = x * CELL_SIZE
      const py = y * CELL_SIZE
      const even = (x + y) % 2 === 0

      // Recessed plate gap
      ctx.fillStyle = even ? '#0f1625' : '#0c1320'
      ctx.beginPath()
      ctx.roundRect(px + 1.5, py + 1.5, CELL_SIZE - 3, CELL_SIZE - 3, 4)
      ctx.fill()

      // Subtle top bevel highlight for elevated highland feel
      ctx.fillStyle = even ? 'rgba(148, 163, 184, 0.06)' : 'rgba(148, 163, 184, 0.035)'
      ctx.fillRect(px + 4, py + 2, CELL_SIZE - 8, 1)

      // Subtle micro-dot tactical anchor in plate center
      ctx.fillStyle = 'rgba(56, 189, 248, 0.09)'
      ctx.fillRect(px + CELL_SIZE * 0.5 - 0.75, py + CELL_SIZE * 0.5 - 0.75, 1.5, 1.5)
    }
  }

  // Tech crosshair micro-reticles at buildable grid intersections
  ctx.save()
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let y = 1; y < GRID_HEIGHT; y++) {
    for (let x = 1; x < GRID_WIDTH; x++) {
      const touchesHighland =
        !pathSet.has(cellKey(x, y)) ||
        !pathSet.has(cellKey(x - 1, y)) ||
        !pathSet.has(cellKey(x, y - 1)) ||
        !pathSet.has(cellKey(x - 1, y - 1))
      if (!touchesHighland) continue
      const ix = x * CELL_SIZE + 0.5
      const iy = y * CELL_SIZE + 0.5
      ctx.moveTo(ix - 2.5, iy)
      ctx.lineTo(ix + 2.5, iy)
      ctx.moveTo(ix, iy - 2.5)
      ctx.lineTo(ix, iy + 2.5)
    }
  }
  ctx.stroke()
  ctx.restore()

  // 3. Sunken enemy conduit channel + continuous outer tactical guardrails
  for (const cell of level.path) {
    const px = cell.x * CELL_SIZE
    const py = cell.y * CELL_SIZE

    // Deep sunken channel floor
    ctx.fillStyle = '#070b14'
    ctx.fillRect(px, py, CELL_SIZE, CELL_SIZE)

    ctx.fillStyle = '#111a2c'
    ctx.fillRect(px + 2, py + 2, CELL_SIZE - 4, CELL_SIZE - 4)

    // Subtle mechanical floor seam
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.07)'
    ctx.lineWidth = 1
    ctx.strokeRect(px + 4.5, py + 4.5, CELL_SIZE - 9, CELL_SIZE - 9)

    // Continuous outer curb edges ONLY where bordering highland (non-path)
    const hasTop = pathSet.has(cellKey(cell.x, cell.y - 1))
    const hasBottom = pathSet.has(cellKey(cell.x, cell.y + 1))
    const hasLeft = pathSet.has(cellKey(cell.x - 1, cell.y))
    const hasRight = pathSet.has(cellKey(cell.x + 1, cell.y))

    ctx.fillStyle = 'rgba(56, 189, 248, 0.26)'
    if (!hasTop) ctx.fillRect(px, py + 0.5, CELL_SIZE, 1.5)
    if (!hasBottom) ctx.fillRect(px, py + CELL_SIZE - 2, CELL_SIZE, 1.5)
    if (!hasLeft) ctx.fillRect(px + 0.5, py, 1.5, CELL_SIZE)
    if (!hasRight) ctx.fillRect(px + CELL_SIZE - 2, py, 1.5, CELL_SIZE)

    // Inner sunken trench shadow lip
    ctx.fillStyle = 'rgba(2, 6, 18, 0.7)'
    if (!hasTop) ctx.fillRect(px + 2, py + 2, CELL_SIZE - 4, 2.5)
    if (!hasLeft) ctx.fillRect(px + 2, py + 2, 2.5, CELL_SIZE - 4)
  }

  // 4. Dual-layer luminous energy flow guide along waypoints
  if (level.waypoints.length >= 2) {
    ctx.save()
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'

    // Wide subtle ambient track glow
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)'
    ctx.lineWidth = 8
    ctx.beginPath()
    level.waypoints.forEach((wp, idx) => {
      const cx = (wp.x + 0.5) * CELL_SIZE
      const cy = (wp.y + 0.5) * CELL_SIZE
      if (idx === 0) ctx.moveTo(cx, cy)
      else ctx.lineTo(cx, cy)
    })
    ctx.stroke()

    // Crisp animated dashed energy conduit
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.42)'
    ctx.lineWidth = 2
    ctx.setLineDash([8, 10])
    ctx.lineDashOffset = reducedMotion ? 0 : -(visualTimeSec * 28)
    ctx.beginPath()
    level.waypoints.forEach((wp, idx) => {
      const cx = (wp.x + 0.5) * CELL_SIZE
      const cy = (wp.y + 0.5) * CELL_SIZE
      if (idx === 0) ctx.moveTo(cx, cy)
      else ctx.lineTo(cx, cy)
    })
    ctx.stroke()
    ctx.restore()
  }

  // 5. Directional luminous double-chevrons (makes Level 3 right-to-left unmistakable)
  ctx.save()
  for (let i = 1; i < level.path.length - 1; i += 2) {
    const prev = level.path[i - 1]
    const curr = level.path[i]
    const next = level.path[i + 1]
    const dx = next.x - curr.x || curr.x - prev.x
    const dy = next.y - curr.y || curr.y - prev.y
    const angle = Math.atan2(dy, dx)
    const cx = (curr.x + 0.5) * CELL_SIZE
    const cy = (curr.y + 0.5) * CELL_SIZE
    const wave = reducedMotion
      ? 0.55
      : 0.25 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(visualTimeSec * 4.2 - i * 0.55), 2)

    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(angle)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    // Lead bright chevron
    ctx.strokeStyle = `rgba(125, 211, 252, ${wave.toFixed(3)})`
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(-1, -5.5)
    ctx.lineTo(5, 0)
    ctx.lineTo(-1, 5.5)
    ctx.stroke()

    // Trailing secondary chevron
    ctx.strokeStyle = `rgba(56, 189, 248, ${(wave * 0.55).toFixed(3)})`
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.moveTo(-6.5, -4.2)
    ctx.lineTo(-1.8, 0)
    ctx.lineTo(-6.5, 4.2)
    ctx.stroke()
    ctx.restore()
  }
  ctx.restore()
}

function drawStartAndEndPortals(
  ctx: CanvasRenderingContext2D,
  level: LevelConfig,
  lives: number,
  visualTimeSec: number,
  reducedMotion: boolean
) {
  const start = level.path[0]
  const nextAfterStart = level.path[1]
  const end = level.path[level.path.length - 1]
  const t = reducedMotion ? 0 : visualTimeSec
  const pulse = 0.5 + 0.5 * Math.sin(t * 3.6)

  // START: Rotating Dimensional Rift Portal (Violet / Magenta Energy Vortex)
  if (start) {
    const cx = (start.x + 0.5) * CELL_SIZE
    const cy = (start.y + 0.5) * CELL_SIZE
    const entryAngle = nextAfterStart
      ? Math.atan2(nextAfterStart.y - start.y, nextAfterStart.x - start.x)
      : 0

    ctx.save()
    // Ambient violet-magenta rift glow
    const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 22)
    glow.addColorStop(0, 'rgba(244, 114, 182, 0.72)')
    glow.addColorStop(0.45, 'rgba(168, 85, 247, 0.36)')
    glow.addColorStop(1, 'rgba(168, 85, 247, 0)')
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(cx, cy, 22, 0, Math.PI * 2)
    ctx.fill()

    // Octagonal containment pad
    traceRegularPolygon(ctx, cx, cy, 17, 8, Math.PI / 8)
    ctx.fillStyle = '#180d29'
    ctx.fill()
    ctx.strokeStyle = 'rgba(192, 132, 252, 0.75)'
    ctx.lineWidth = 1.6
    ctx.stroke()

    // Counter-rotating swirling dimensional vortex arcs
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(t * 2.1)
    ctx.strokeStyle = '#e879f9'
    ctx.lineWidth = 2
    for (let i = 0; i < 3; i++) {
      const a0 = (Math.PI * 2 * i) / 3
      ctx.beginPath()
      ctx.arc(0, 0, 12.2 + pulse * 1.4, a0, a0 + 1.15)
      ctx.stroke()
    }
    ctx.rotate(-t * 4.4)
    ctx.strokeStyle = '#f43f5e'
    ctx.lineWidth = 1.7
    for (let i = 0; i < 3; i++) {
      const a0 = (Math.PI * 2 * i) / 3 + 0.5
      ctx.beginPath()
      ctx.arc(0, 0, 7.8, a0, a0 + 1.05)
      ctx.stroke()
    }
    ctx.restore()

    // Pulsing dark-violet rift core
    ctx.beginPath()
    ctx.arc(cx, cy, 4.2 + pulse * 1.1, 0, Math.PI * 2)
    ctx.fillStyle = '#fae8ff'
    ctx.fill()

    // Directional exit arrow rim pointing into the path
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(entryAngle)
    ctx.fillStyle = '#f472b6'
    ctx.beginPath()
    ctx.moveTo(19, 0)
    ctx.lineTo(14.5, -3.8)
    ctx.lineTo(14.5, 3.8)
    ctx.closePath()
    ctx.fill()
    ctx.restore()

    // Crisp micro-tag
    ctx.fillStyle = 'rgba(12, 8, 24, 0.85)'
    ctx.beginPath()
    ctx.roundRect(cx - 12, cy + 9, 24, 10, 3)
    ctx.fill()
    ctx.fillStyle = '#f5d0fe'
    ctx.font = '700 8px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('入口', cx, cy + 14.3)
    ctx.restore()
  }

  // END: Deep-Sea Cyan Energy Core Base with Breathing Shield Ring
  if (end) {
    const cx = (end.x + 0.5) * CELL_SIZE
    const cy = (end.y + 0.5) * CELL_SIZE
    const danger = lives <= 5
    const primary = danger ? '#f43f5e' : '#38bdf8'
    const bright = danger ? '#fecdd3' : '#e0f2fe'
    const glowRgb = danger ? '244, 63, 94' : '56, 189, 248'

    ctx.save()
    // Soft fortress shield bloom
    const glow = ctx.createRadialGradient(cx, cy, 3, cx, cy, 24)
    glow.addColorStop(0, `rgba(${glowRgb}, ${(0.45 + pulse * 0.25).toFixed(3)})`)
    glow.addColorStop(0.55, `rgba(${glowRgb}, 0.16)`)
    glow.addColorStop(1, `rgba(${glowRgb}, 0)`)
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(cx, cy, 24, 0, Math.PI * 2)
    ctx.fill()

    // Armored octagonal core fortress base
    traceRegularPolygon(ctx, cx, cy, 17, 8, Math.PI / 8)
    ctx.fillStyle = danger ? '#230d16' : '#0b1829'
    ctx.fill()
    ctx.strokeStyle = primary
    ctx.lineWidth = 1.8
    ctx.stroke()

    // Breathing outer dashed shield ring
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(-t * 1.1)
    ctx.setLineDash([5, 4])
    ctx.strokeStyle = `rgba(${glowRgb}, ${(0.48 + pulse * 0.42).toFixed(3)})`
    ctx.lineWidth = 1.8
    ctx.beginPath()
    ctx.arc(0, 0, 12.6 + pulse * 1.8, 0, Math.PI * 2)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.restore()

    // Inner glowing energy crystal diamond
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(Math.PI / 4)
    const coreHalf = 5.4 + pulse * 0.8
    ctx.fillStyle = primary
    ctx.fillRect(-coreHalf, -coreHalf, coreHalf * 2, coreHalf * 2)
    ctx.fillStyle = bright
    ctx.fillRect(-2.6, -2.6, 5.2, 5.2)
    ctx.restore()

    // Crisp micro-tag
    ctx.fillStyle = 'rgba(7, 13, 24, 0.88)'
    ctx.beginPath()
    ctx.roundRect(cx - 12, cy + 9, 24, 10, 3)
    ctx.fill()
    ctx.fillStyle = bright
    ctx.font = '700 8px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('核心', cx, cy + 14.3)
    ctx.restore()
  }
}

function drawRadarRangeDome(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radiusPx: number,
  accentRgb: string,
  strokeColor: string,
  visualTimeSec: number,
  reducedMotion: boolean
) {
  ctx.save()
  // Soft radial translucent range field
  const dome = ctx.createRadialGradient(cx, cy, 4, cx, cy, radiusPx)
  dome.addColorStop(0, `rgba(${accentRgb}, 0.04)`)
  dome.addColorStop(0.75, `rgba(${accentRgb}, 0.1)`)
  dome.addColorStop(1, `rgba(${accentRgb}, 0.18)`)
  ctx.fillStyle = dome
  ctx.beginPath()
  ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2)
  ctx.fill()

  // Rotating tactical radar sweep fan sector
  if (!reducedMotion) {
    const sweepAngle = visualTimeSec * 1.85
    const steps = 6
    const sectorSpan = 0.72
    for (let i = 0; i < steps; i++) {
      const a0 = sweepAngle - (sectorSpan * (i + 1)) / steps
      const a1 = sweepAngle - (sectorSpan * i) / steps
      const alpha = ((steps - i) / steps) * 0.16
      ctx.fillStyle = `rgba(${accentRgb}, ${alpha.toFixed(3)})`
      ctx.beginPath()
      ctx.moveTo(cx, cy)
      ctx.arc(cx, cy, radiusPx - 1, a0, a1)
      ctx.closePath()
      ctx.fill()
    }
    // Leading crisp radar beam line
    ctx.strokeStyle = `rgba(${accentRgb}, 0.58)`
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.moveTo(cx, cy)
    ctx.lineTo(cx + Math.cos(sweepAngle) * radiusPx, cy + Math.sin(sweepAngle) * radiusPx)
    ctx.stroke()
  }

  // Animated dashed tactical perimeter ring
  ctx.setLineDash([7, 5])
  ctx.lineDashOffset = reducedMotion ? 0 : -(visualTimeSec * 16)
  ctx.strokeStyle = strokeColor
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2)
  ctx.stroke()
  ctx.setLineDash([])

  // Cardinal range ticks (N/E/S/W)
  ctx.strokeStyle = strokeColor
  ctx.lineWidth = 1.5
  for (let i = 0; i < 4; i++) {
    const a = (Math.PI / 2) * i
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(a) * (radiusPx - 5), cy + Math.sin(a) * (radiusPx - 5))
    ctx.lineTo(cx + Math.cos(a) * (radiusPx + 3), cy + Math.sin(a) * (radiusPx + 3))
    ctx.stroke()
  }
  ctx.restore()
}

function drawGhostTowerSilhouette(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  type: TowerType
) {
  const cfg = TOWER_CONFIGS[type]
  ctx.save()
  ctx.globalAlpha = 0.72
  ctx.translate(cx, cy)

  if (type === 'basic') {
    traceRegularPolygon(ctx, 0, 0, 13, 8, Math.PI / 8)
    ctx.fillStyle = 'rgba(56, 189, 248, 0.25)'
    ctx.fill()
    ctx.strokeStyle = cfg.color
    ctx.lineWidth = 1.4
    ctx.stroke()
    ctx.fillStyle = '#bae6fd'
    ctx.fillRect(2, -4.8, 12, 3)
    ctx.fillRect(2, 1.8, 12, 3)
    ctx.beginPath()
    ctx.arc(0, 0, 7.5, 0, Math.PI * 2)
    ctx.fillStyle = cfg.color
    ctx.fill()
  } else if (type === 'sniper') {
    traceRegularPolygon(ctx, 0, 0, 13, 4, 0)
    ctx.fillStyle = 'rgba(244, 63, 94, 0.25)'
    ctx.fill()
    ctx.strokeStyle = cfg.color
    ctx.lineWidth = 1.4
    ctx.stroke()
    ctx.fillStyle = '#fecdd3'
    ctx.fillRect(0, -2.2, 17, 4.4)
    ctx.beginPath()
    ctx.arc(0, 0, 8, 0, Math.PI * 2)
    ctx.fillStyle = cfg.color
    ctx.fill()
  } else {
    traceRegularPolygon(ctx, 0, 0, 12, 6, 0)
    ctx.fillStyle = 'rgba(103, 232, 249, 0.28)'
    ctx.fill()
    ctx.strokeStyle = '#67e8f9'
    ctx.lineWidth = 1.6
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0, 0, 5, 0, Math.PI * 2)
    ctx.fillStyle = '#e0f2fe'
    ctx.fill()
  }

  ctx.restore()
}

function drawPlacementAndSelection(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  ui: RenderInteractionState
) {
  // 1. Selected existing tower radar range dome + golden tactical lock brackets
  if (ui.selectedTowerId !== null) {
    const tower = state.towers.find((t) => t.id === ui.selectedTowerId)
    if (tower) {
      const cx = (tower.position.x + 0.5) * CELL_SIZE
      const cy = (tower.position.y + 0.5) * CELL_SIZE
      const accentRgb =
        tower.type === 'sniper'
          ? '244, 63, 94'
          : tower.type === 'frost'
            ? '103, 232, 249'
            : '56, 189, 248'
      const stroke = TOWER_CONFIGS[tower.type].color

      drawRadarRangeDome(
        ctx,
        cx,
        cy,
        tower.range * CELL_SIZE,
        accentRgb,
        stroke,
        ui.visualTimeSec,
        ui.reducedMotion
      )

      drawCornerBrackets(
        ctx,
        tower.position.x * CELL_SIZE + 1.5,
        tower.position.y * CELL_SIZE + 1.5,
        CELL_SIZE - 3,
        CELL_SIZE - 3,
        9,
        '#fbbf24',
        2.2
      )
    }
  }

  // 2. Build preview (touch pending cell takes precedence over hover)
  const previewCell = ui.pendingTouchCell ?? ui.hoveredCell
  if (ui.selectedBuildType && previewCell) {
    const check = validateTowerPlacement(
      state,
      previewCell.x,
      previewCell.y,
      ui.selectedBuildType,
      ui.pathSet
    )
    const cfg = TOWER_CONFIGS[ui.selectedBuildType]
    const px = previewCell.x * CELL_SIZE
    const py = previewCell.y * CELL_SIZE
    const cx = px + CELL_SIZE * 0.5
    const cy = py + CELL_SIZE * 0.5

    if (check.ok) {
      drawRadarRangeDome(
        ctx,
        cx,
        cy,
        cfg.range * CELL_SIZE,
        '16, 185, 129',
        'rgba(52, 211, 153, 0.85)',
        ui.visualTimeSec,
        ui.reducedMotion
      )

      ctx.save()
      ctx.fillStyle = 'rgba(16, 185, 129, 0.16)'
      ctx.beginPath()
      ctx.roundRect(px + 2, py + 2, CELL_SIZE - 4, CELL_SIZE - 4, 5)
      ctx.fill()
      ctx.restore()

      drawCornerBrackets(ctx, px + 1.5, py + 1.5, CELL_SIZE - 3, CELL_SIZE - 3, 9, '#34d399', 2)
      drawGhostTowerSilhouette(ctx, cx, cy, ui.selectedBuildType)
    } else {
      ctx.save()
      // Invalid rose-crimson range outline
      ctx.beginPath()
      ctx.arc(cx, cy, cfg.range * CELL_SIZE, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(244, 63, 94, 0.08)'
      ctx.fill()
      ctx.setLineDash([5, 5])
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.65)'
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.setLineDash([])

      // Invalid tile crimson wash + diagonal hatch
      ctx.fillStyle = 'rgba(244, 63, 94, 0.24)'
      ctx.beginPath()
      ctx.roundRect(px + 2, py + 2, CELL_SIZE - 4, CELL_SIZE - 4, 5)
      ctx.fill()

      drawCornerBrackets(ctx, px + 1.5, py + 1.5, CELL_SIZE - 3, CELL_SIZE - 3, 8, '#fb7185', 2)

      // Crisp invalid X cross
      ctx.strokeStyle = '#fecdd3'
      ctx.lineWidth = 2.2
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(cx - 7, cy - 7)
      ctx.lineTo(cx + 7, cy + 7)
      ctx.moveTo(cx + 7, cy - 7)
      ctx.lineTo(cx - 7, cy + 7)
      ctx.stroke()
      ctx.restore()
    }
  }
}

function drawTowers(
  ctx: CanvasRenderingContext2D,
  towers: readonly Tower[],
  selectedTowerId: number | null,
  simTime: number,
  visualTimeSec: number,
  reducedMotion: boolean
) {
  for (const tower of towers) {
    const cfg = TOWER_CONFIGS[tower.type]
    const px = tower.position.x * CELL_SIZE
    const py = tower.position.y * CELL_SIZE
    const cx = px + CELL_SIZE * 0.5
    const cy = py + CELL_SIZE * 0.5
    const isSelected = tower.id === selectedTowerId
    const shotAge = simTime - tower.lastShotAt
    const recoil = Math.max(0, 1 - shotAge / 0.11) * (tower.type === 'sniper' ? 4.8 : 3.2)
    const muzzleAlpha = Math.max(0, 1 - shotAge / 0.075)
    const lvGlow =
      tower.level === 3
        ? '#fbbf24'
        : tower.level === 2
          ? tower.type === 'sniper'
            ? '#fda4af'
            : '#7dd3fc'
          : cfg.color

    ctx.save()

    // 1. Contact drop shadow
    ctx.fillStyle = 'rgba(2, 6, 16, 0.6)'
    ctx.beginPath()
    ctx.ellipse(cx, cy + 3, 15.5, 13.5, 0, 0, Math.PI * 2)
    ctx.fill()

    // 2. Lv2 / Lv3 Prestige Tier Aura Ring under pedestal
    if (tower.level >= 2) {
      const auraPulse = reducedMotion ? 0.55 : 0.4 + 0.3 * Math.sin(visualTimeSec * 4 + tower.id)
      ctx.beginPath()
      ctx.arc(cx, cy, 16.5, 0, Math.PI * 2)
      ctx.strokeStyle =
        tower.level === 3
          ? `rgba(250, 204, 21, ${(0.45 + auraPulse * 0.4).toFixed(3)})`
          : `rgba(56, 189, 248, ${(0.32 + auraPulse * 0.25).toFixed(3)})`
      ctx.lineWidth = tower.level === 3 ? 1.8 : 1.2
      ctx.stroke()
    }

    // 3. Type-specific layered armored pedestal base
    if (tower.type === 'basic') {
      // Octagonal tactical platform
      traceRegularPolygon(ctx, cx, cy, 15.5, 8, Math.PI / 8)
      const baseGrad = ctx.createLinearGradient(cx, py + 4, cx, py + CELL_SIZE - 4)
      baseGrad.addColorStop(0, '#1e293b')
      baseGrad.addColorStop(1, '#0b1220')
      ctx.fillStyle = baseGrad
      ctx.fill()
      ctx.strokeStyle = isSelected ? '#fbbf24' : lvGlow
      ctx.lineWidth = isSelected ? 2 : 1.4
      ctx.stroke()

      // Inner turret ring well
      ctx.beginPath()
      ctx.arc(cx, cy, 10.5, 0, Math.PI * 2)
      ctx.fillStyle = '#070d19'
      ctx.fill()
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)'
      ctx.lineWidth = 1
      ctx.stroke()
    } else if (tower.type === 'sniper') {
      // Heavy angular armored bunker base with chamfered corners
      ctx.beginPath()
      ctx.roundRect(px + 4.5, py + 4.5, CELL_SIZE - 9, CELL_SIZE - 9, 4)
      const baseGrad = ctx.createLinearGradient(cx, py + 4, cx, py + CELL_SIZE - 4)
      baseGrad.addColorStop(0, '#271422')
      baseGrad.addColorStop(1, '#100a14')
      ctx.fillStyle = baseGrad
      ctx.fill()
      ctx.strokeStyle = isSelected ? '#fbbf24' : lvGlow
      ctx.lineWidth = isSelected ? 2 : 1.5
      ctx.stroke()

      // Corner stabilizer rivets
      ctx.fillStyle = 'rgba(251, 113, 133, 0.65)'
      const offsets = [
        [-11, -11],
        [11, -11],
        [11, 11],
        [-11, 11],
      ]
      for (const [ox, oy] of offsets) {
        ctx.fillRect(cx + ox - 1.2, cy + oy - 1.2, 2.4, 2.4)
      }
    } else {
      // Hexagonal cryo-crystal pedestal
      traceRegularPolygon(ctx, cx, cy, 15.8, 6, Math.PI / 6)
      const baseGrad = ctx.createLinearGradient(cx, py + 4, cx, py + CELL_SIZE - 4)
      baseGrad.addColorStop(0, '#132436')
      baseGrad.addColorStop(1, '#0b1024')
      ctx.fillStyle = baseGrad
      ctx.fill()
      ctx.strokeStyle = isSelected ? '#fbbf24' : tower.level === 3 ? '#fbbf24' : '#67e8f9'
      ctx.lineWidth = isSelected ? 2 : 1.5
      ctx.stroke()

      // Inner violet-cyan energy ring
      traceRegularPolygon(ctx, cx, cy, 11.2, 6, Math.PI / 6)
      ctx.strokeStyle = 'rgba(167, 139, 250, 0.45)'
      ctx.lineWidth = 1.1
      ctx.stroke()
    }

    // 4. Rotating turret head (atan2 aimAngle + recoil kickback + muzzle flash)
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(tower.aimAngle)

    if (tower.type === 'basic') {
      // Reinforced Lv2/Lv3 shoulder fins
      if (tower.level >= 2) {
        ctx.fillStyle = tower.level === 3 ? '#f59e0b' : '#0284c7'
        ctx.fillRect(-7, -9.5, 9, 2.4)
        ctx.fillRect(-7, 7.1, 9, 2.4)
      }

      // Twin cyan plasma cannon barrels
      const bx = 2 - recoil
      ctx.fillStyle = '#cbd5e1'
      ctx.fillRect(bx, -5.6, 13.5, 3.4)
      ctx.fillRect(bx, 2.2, 13.5, 3.4)
      // Glowing cyan plasma rails along barrels
      ctx.fillStyle = '#38bdf8'
      ctx.fillRect(bx + 3, -4.6, 9.5, 1.4)
      ctx.fillRect(bx + 3, 3.2, 9.5, 1.4)

      // Armored turret cowl
      const headGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, 9.2)
      headGrad.addColorStop(0, '#7dd3fc')
      headGrad.addColorStop(0.55, '#0284c7')
      headGrad.addColorStop(1, '#0c4a6e')
      ctx.beginPath()
      ctx.arc(0, 0, 8.8, 0, Math.PI * 2)
      ctx.fillStyle = headGrad
      ctx.fill()
      ctx.strokeStyle = tower.level === 3 ? '#fde047' : '#e0f2fe'
      ctx.lineWidth = 1.2
      ctx.stroke()

      // Central sensor visor slit
      ctx.fillStyle = '#e0f2fe'
      ctx.fillRect(1, -2, 4.5, 4)

      // Muzzle star flash on dual barrels
      if (muzzleAlpha > 0) {
        drawMuzzleStar(ctx, bx + 14.5, -3.9, 6.2, '#ffffff', '#38bdf8', muzzleAlpha)
        drawMuzzleStar(ctx, bx + 14.5, 3.9, 6.2, '#ffffff', '#38bdf8', muzzleAlpha)
      }
    } else if (tower.type === 'sniper') {
      // Heavy railgun twin electromagnetic rails
      const bx = -1 - recoil
      ctx.fillStyle = '#334155'
      ctx.fillRect(bx, -4.2, 19.5, 8.4)
      ctx.fillStyle = '#e2e8f0'
      ctx.fillRect(bx + 2, -3.5, 17.5, 2)
      ctx.fillRect(bx + 2, 1.5, 17.5, 2)
      // Glowing rose-crimson accelerator channel
      ctx.fillStyle = '#f43f5e'
      ctx.fillRect(bx + 4, -1.1, 14.5, 2.2)
      ctx.fillStyle = '#ffe4e6'
      ctx.fillRect(bx + 7, -0.5, 10, 1)

      // Lv2/Lv3 cheek capacitor fins
      if (tower.level >= 2) {
        ctx.fillStyle = tower.level === 3 ? '#fbbf24' : '#fb7185'
        ctx.fillRect(-8, -8.5, 10, 2.2)
        ctx.fillRect(-8, 6.3, 10, 2.2)
      }

      // Stealth angular turret housing
      ctx.beginPath()
      ctx.moveTo(8, -5.5)
      ctx.lineTo(10, 0)
      ctx.lineTo(8, 5.5)
      ctx.lineTo(-6, 7.5)
      ctx.lineTo(-10, 4)
      ctx.lineTo(-10, -4)
      ctx.lineTo(-6, -7.5)
      ctx.closePath()
      const cowlGrad = ctx.createLinearGradient(-10, 0, 10, 0)
      cowlGrad.addColorStop(0, '#4c0519')
      cowlGrad.addColorStop(0.6, '#be123c')
      cowlGrad.addColorStop(1, '#fb7185')
      ctx.fillStyle = cowlGrad
      ctx.fill()
      ctx.strokeStyle = tower.level === 3 ? '#fde047' : '#fecdd3'
      ctx.lineWidth = 1.3
      ctx.stroke()

      // Targeting optic core
      ctx.beginPath()
      ctx.arc(-1, 0, 2.6, 0, Math.PI * 2)
      ctx.fillStyle = '#ffe4e6'
      ctx.fill()

      if (muzzleAlpha > 0) {
        drawMuzzleStar(ctx, bx + 20.5, 0, 9.5, '#ffffff', '#f43f5e', muzzleAlpha)
      }
    } else {
      // Cryo emitter: 3-prong crystalline launcher + glowing cyan-violet prism core
      const spin = reducedMotion ? 0 : visualTimeSec * 0.9
      const pulse = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(visualTimeSec * 4.5 + tower.id)

      // Focusing emitter prongs
      ctx.save()
      ctx.rotate(spin)
      for (let i = 0; i < 3; i++) {
        const a = (Math.PI * 2 * i) / 3
        ctx.save()
        ctx.rotate(a)
        ctx.fillStyle = i === 0 ? '#67e8f9' : '#a78bfa'
        ctx.beginPath()
        ctx.moveTo(11.5 - recoil * 0.4, 0)
        ctx.lineTo(5.5, -2.8)
        ctx.lineTo(5.5, 2.8)
        ctx.closePath()
        ctx.fill()
        ctx.restore()
      }
      ctx.restore()

      // Central crystalline hex prism
      traceRegularPolygon(ctx, 0, 0, 7.2 + pulse * 0.7, 6, 0)
      const crystalGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, 8)
      crystalGrad.addColorStop(0, '#f0f9ff')
      crystalGrad.addColorStop(0.55, '#67e8f9')
      crystalGrad.addColorStop(1, '#8b5cf6')
      ctx.fillStyle = crystalGrad
      ctx.fill()
      ctx.strokeStyle = tower.level === 3 ? '#fde047' : '#e0f2fe'
      ctx.lineWidth = 1.2
      ctx.stroke()

      if (muzzleAlpha > 0) {
        drawMuzzleStar(ctx, 0, 0, 10, '#ffffff', '#67e8f9', muzzleAlpha)
      }
    }

    ctx.restore()

    // 5. Lv1 / Lv2 / Lv3 Rank Star Insignia bar at bottom rim of base pad
    const pipY = py + CELL_SIZE - 5.5
    const pipSpacing = 6.2
    const barW = tower.level * pipSpacing + 5
    ctx.fillStyle = 'rgba(5, 9, 18, 0.85)'
    ctx.beginPath()
    ctx.roundRect(cx - barW / 2, pipY - 3.2, barW, 6.4, 3)
    ctx.fill()

    const startPipX = cx - ((tower.level - 1) * pipSpacing) / 2
    for (let i = 0; i < tower.level; i++) {
      const sx = startPipX + i * pipSpacing
      // Crisp diamond/star rank pip
      ctx.fillStyle = tower.level === 3 ? '#facc15' : tower.level === 2 ? '#7dd3fc' : '#94a3b8'
      ctx.beginPath()
      ctx.moveTo(sx, pipY - 2.4)
      ctx.lineTo(sx + 2.2, pipY)
      ctx.lineTo(sx, pipY + 2.4)
      ctx.lineTo(sx - 2.2, pipY)
      ctx.closePath()
      ctx.fill()
    }

    ctx.restore()
  }
}

function traceEnemySilhouette(ctx: CanvasRenderingContext2D, enemyType: EnemyType, radius: number) {
  if (enemyType === 'fast') {
    // Sharp delta assault interceptor pointing +X
    ctx.beginPath()
    ctx.moveTo(radius + 3.5, 0)
    ctx.lineTo(-radius + 1, -radius * 0.92)
    ctx.lineTo(-radius * 0.45, 0)
    ctx.lineTo(-radius + 1, radius * 0.92)
    ctx.closePath()
  } else if (enemyType === 'tank') {
    // Heavy multi-faceted hexagonal juggernaut pointing +X
    traceRegularPolygon(ctx, 0, 0, radius, 6, 0)
  } else {
    // Tactical diamond recon drone pointing +X
    ctx.beginPath()
    ctx.moveTo(radius + 1.5, 0)
    ctx.lineTo(0, -radius * 0.88)
    ctx.lineTo(-radius - 0.5, 0)
    ctx.lineTo(0, radius * 0.88)
    ctx.closePath()
  }
}

function drawEnemies(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  level: LevelConfig,
  juice: VisualJuiceState,
  visualTimeSec: number,
  reducedMotion: boolean
) {
  for (const enemy of state.enemies) {
    const cfg = ENEMY_CONFIGS[enemy.type]
    const cx = (enemy.position.x + 0.5) * CELL_SIZE
    const cy = (enemy.position.y + 0.5) * CELL_SIZE
    const isSlowed = enemy.slowUntil > state.simTime
    const track = juice.enemyVisuals.get(enemy.id)
    const heading = track?.headingAngle ?? computeEnemyHeading(level.path, enemy.distanceTraveled)
    const hitFlashAlpha = track && track.hitFlash > 0 ? Math.min(1, track.hitFlash / 0.085) : 0
    const trailHp = track ? Math.max(enemy.hp, track.trailHp) : enemy.hp

    ctx.save()

    // 1. Contact shadow beneath craft
    ctx.fillStyle = 'rgba(2, 5, 14, 0.55)'
    ctx.beginPath()
    ctx.ellipse(cx, cy + 3.5, cfg.radius * 0.95, cfg.radius * 0.65, 0, 0, Math.PI * 2)
    ctx.fill()

    // 2. Oriented enemy geometric chassis
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(heading)

    // Fast interceptor ion engine tail flame
    if (enemy.type === 'fast') {
      const flicker = reducedMotion ? 1 : 0.72 + 0.45 * Math.sin(visualTimeSec * 36 + enemy.id)
      const flameLen = (7 + flicker * 5) * (isSlowed ? 0.65 : 1)
      const flameGrad = ctx.createLinearGradient(
        -cfg.radius * 0.4,
        0,
        -cfg.radius * 0.4 - flameLen,
        0
      )
      flameGrad.addColorStop(0, isSlowed ? '#e0f2fe' : '#fef08a')
      flameGrad.addColorStop(0.45, isSlowed ? '#38bdf8' : '#f97316')
      flameGrad.addColorStop(1, 'rgba(249, 115, 22, 0)')
      ctx.fillStyle = flameGrad
      ctx.beginPath()
      ctx.moveTo(-cfg.radius * 0.4, -2.4)
      ctx.lineTo(-cfg.radius * 0.4 - flameLen, 0)
      ctx.lineTo(-cfg.radius * 0.4, 2.4)
      ctx.closePath()
      ctx.fill()
    }

    // Main body silhouette
    traceEnemySilhouette(ctx, enemy.type, cfg.radius)
    const bodyGrad = ctx.createLinearGradient(-cfg.radius, -cfg.radius, cfg.radius, cfg.radius)
    if (isSlowed) {
      bodyGrad.addColorStop(0, '#7dd3fc')
      bodyGrad.addColorStop(1, '#0284c7')
    } else if (enemy.type === 'tank') {
      bodyGrad.addColorStop(0, '#f87171')
      bodyGrad.addColorStop(0.5, '#dc2626')
      bodyGrad.addColorStop(1, '#7f1d1d')
    } else if (enemy.type === 'fast') {
      bodyGrad.addColorStop(0, '#fef08a')
      bodyGrad.addColorStop(0.55, '#eab308')
      bodyGrad.addColorStop(1, '#a16207')
    } else {
      bodyGrad.addColorStop(0, '#86efac')
      bodyGrad.addColorStop(0.55, '#16a34a')
      bodyGrad.addColorStop(1, '#14532d')
    }
    ctx.fillStyle = bodyGrad
    ctx.fill()
    ctx.strokeStyle = isSlowed ? '#e0f2fe' : cfg.accentColor
    ctx.lineWidth = enemy.type === 'tank' ? 2 : 1.5
    ctx.stroke()

    // Inner mechanical details per archetype
    if (enemy.type === 'tank') {
      // Multi-layer heavy inner armored carapace + front ramming plate + reactor core
      traceRegularPolygon(ctx, 0, 0, cfg.radius * 0.56, 6, 0)
      ctx.fillStyle = isSlowed ? '#0c4a6e' : '#450a0a'
      ctx.fill()
      ctx.strokeStyle = isSlowed ? '#bae6fd' : '#fca5a5'
      ctx.lineWidth = 1.1
      ctx.stroke()

      // Front armor chevron
      ctx.strokeStyle = '#fecaca'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(cfg.radius * 0.55, -5.5)
      ctx.lineTo(cfg.radius * 0.92, 0)
      ctx.lineTo(cfg.radius * 0.55, 5.5)
      ctx.stroke()

      // Reactor core dot
      ctx.beginPath()
      ctx.arc(0, 0, 2.7, 0, Math.PI * 2)
      ctx.fillStyle = isSlowed ? '#cffafe' : '#fef2f2'
      ctx.fill()
    } else if (enemy.type === 'fast') {
      // Central cockpit stripe
      ctx.fillStyle = '#fffbeb'
      ctx.beginPath()
      ctx.moveTo(cfg.radius * 0.65, 0)
      ctx.lineTo(-1, -2.2)
      ctx.lineTo(-1, 2.2)
      ctx.closePath()
      ctx.fill()
    } else {
      // Tactical drone inner core diamond
      ctx.fillStyle = isSlowed ? '#e0f2fe' : '#dcfce7'
      ctx.beginPath()
      ctx.moveTo(3.5, 0)
      ctx.lineTo(0, -3)
      ctx.lineTo(-3.5, 0)
      ctx.lineTo(0, 3)
      ctx.closePath()
      ctx.fill()
    }

    // 80ms crisp white hit-flash overlay matching exact silhouette
    if (hitFlashAlpha > 0) {
      traceEnemySilhouette(ctx, enemy.type, cfg.radius)
      ctx.fillStyle = `rgba(255, 255, 255, ${(hitFlashAlpha * 0.88).toFixed(3)})`
      ctx.fill()
    }

    ctx.restore()

    // 3. Frost slow crystalline shell frame (non-rotated hex aura + crystal vertices)
    if (isSlowed) {
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(reducedMotion ? 0 : visualTimeSec * 0.8)
      const frostR = cfg.radius + 4.5
      traceRegularPolygon(ctx, 0, 0, frostR, 6, 0)
      ctx.fillStyle = 'rgba(103, 232, 249, 0.16)'
      ctx.fill()
      ctx.strokeStyle = '#67e8f9'
      ctx.lineWidth = 1.4
      ctx.stroke()

      // Tiny frost crystal corner nodes
      ctx.fillStyle = '#e0f2fe'
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i
        ctx.fillRect(Math.cos(a) * frostR - 1.1, Math.sin(a) * frostR - 1.1, 2.2, 2.2)
      }
      ctx.restore()
    }

    // 4. 3-Tier Semantic HP Bar + Delayed Damage Trail
    const hpRatio = Math.max(0, Math.min(1, enemy.hp / enemy.maxHp))
    const trailRatio = Math.max(hpRatio, Math.min(1, trailHp / enemy.maxHp))
    const barW = enemy.type === 'tank' ? 34 : 26
    const barH = enemy.type === 'tank' ? 4.8 : 4
    const barX = cx - barW / 2
    const barY = cy - cfg.radius - 11

    // Recessed dark frame
    ctx.fillStyle = 'rgba(4, 7, 15, 0.9)'
    ctx.beginPath()
    ctx.roundRect(barX - 1.2, barY - 1.2, barW + 2.4, barH + 2.4, 2.5)
    ctx.fill()
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)'
    ctx.lineWidth = 0.8
    ctx.stroke()

    // Delayed white-amber damage trail
    if (trailRatio > hpRatio + 0.005) {
      ctx.fillStyle = hitFlashAlpha > 0 ? '#ffffff' : '#fdba74'
      ctx.fillRect(barX, barY, barW * trailRatio, barH)
    }

    // Actual remaining HP in 3-tier semantic color
    ctx.fillStyle = hpRatio > 0.5 ? '#22c55e' : hpRatio > 0.25 ? '#f59e0b' : '#f43f5e'
    ctx.fillRect(barX, barY, barW * hpRatio, barH)

    // Top specular micro-sheen on HP fill
    if (hpRatio > 0.04) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)'
      ctx.fillRect(barX, barY, barW * hpRatio, 1)
    }

    ctx.restore()
  }
}

function drawCombatEffects(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  juice: VisualJuiceState
) {
  // 1. Engine combat effects (shots, frost rings, floating text)
  for (const fx of state.effects) {
    const age = state.simTime - fx.createdAt
    const progress = Math.max(0, Math.min(1, age / fx.duration))
    const alpha = 1 - progress

    ctx.save()
    if (fx.kind === 'shot') {
      const fxX = (fx.from.x + 0.5) * CELL_SIZE
      const fxY = (fx.from.y + 0.5) * CELL_SIZE
      const txX = (fx.to.x + 0.5) * CELL_SIZE
      const txY = (fx.to.y + 0.5) * CELL_SIZE
      const angle = Math.atan2(txY - fxY, txX - fxX)
      const muzzleOffset = fx.towerType === 'sniper' ? 16 : fx.towerType === 'basic' ? 13 : 9
      const startX = fxX + Math.cos(angle) * muzzleOffset
      const startY = fxY + Math.sin(angle) * muzzleOffset

      if (fx.towerType === 'sniper') {
        // High-energy instant crimson-rose railgun laser (~140ms bright core + outer bloom)
        const coreAlpha = Math.max(0, 1 - age / 0.145)
        ctx.lineCap = 'round'

        // Wide rose ambient bloom
        ctx.strokeStyle = `rgba(244, 63, 94, ${(alpha * 0.38).toFixed(3)})`
        ctx.lineWidth = 9 * alpha
        ctx.beginPath()
        ctx.moveTo(startX, startY)
        ctx.lineTo(txX, txY)
        ctx.stroke()

        // Mid magenta-rose rail beam
        ctx.strokeStyle = `rgba(251, 113, 133, ${(alpha * 0.92).toFixed(3)})`
        ctx.lineWidth = 4.2 * alpha
        ctx.beginPath()
        ctx.moveTo(startX, startY)
        ctx.lineTo(txX, txY)
        ctx.stroke()

        // Razor-sharp pure white laser core
        if (coreAlpha > 0) {
          ctx.strokeStyle = `rgba(255, 255, 255, ${coreAlpha.toFixed(3)})`
          ctx.lineWidth = 1.8 * coreAlpha
          ctx.beginPath()
          ctx.moveTo(startX, startY)
          ctx.lineTo(txX, txY)
          ctx.stroke()
        }

        // Crosshair impact detonation reticle at hit point
        const retR = 5 + progress * 9
        ctx.translate(txX, txY)
        ctx.rotate(progress * 0.7)
        ctx.strokeStyle = `rgba(253, 164, 175, ${alpha.toFixed(3)})`
        ctx.lineWidth = 1.6
        ctx.beginPath()
        ctx.arc(0, 0, retR, 0, Math.PI * 2)
        ctx.stroke()

        ctx.strokeStyle = `rgba(255, 255, 255, ${(alpha * 0.95).toFixed(3)})`
        ctx.lineWidth = 1.4
        ctx.beginPath()
        ctx.moveTo(-retR - 3, 0)
        ctx.lineTo(-retR + 3, 0)
        ctx.moveTo(retR - 3, 0)
        ctx.lineTo(retR + 3, 0)
        ctx.moveTo(0, -retR - 3)
        ctx.lineTo(0, -retR + 3)
        ctx.moveTo(0, retR - 3)
        ctx.lineTo(0, retR + 3)
        ctx.stroke()
      } else if (fx.towerType === 'frost') {
        // Crystalline cyan-violet frost ray + ice nodes
        ctx.lineCap = 'round'
        ctx.strokeStyle = `rgba(167, 139, 250, ${(alpha * 0.45).toFixed(3)})`
        ctx.lineWidth = 5.2 * alpha
        ctx.beginPath()
        ctx.moveTo(startX, startY)
        ctx.lineTo(txX, txY)
        ctx.stroke()

        ctx.strokeStyle = `rgba(103, 232, 249, ${(alpha * 0.92).toFixed(3)})`
        ctx.lineWidth = 2.2
        ctx.beginPath()
        ctx.moveTo(startX, startY)
        ctx.lineTo(txX, txY)
        ctx.stroke()

        const midX = (startX + txX) * 0.5
        const midY = (startY + txY) * 0.5
        ctx.fillStyle = `rgba(224, 242, 254, ${alpha.toFixed(3)})`
        traceRegularPolygon(ctx, midX, midY, 3.2 * alpha, 4, Math.PI / 4)
        ctx.fill()
      } else {
        // Rapid cyan plasma pulse bolt with luminous tapered trail
        const headT = Math.min(1, progress * 1.45)
        const tailT = Math.max(0, headT - 0.48)
        const headX = startX + (txX - startX) * headT
        const headY = startY + (txY - startY) * headT
        const tailX = startX + (txX - startX) * tailT
        const tailY = startY + (txY - startY) * tailT

        const grad = ctx.createLinearGradient(tailX, tailY, headX, headY)
        grad.addColorStop(0, 'rgba(56, 189, 248, 0)')
        grad.addColorStop(0.65, `rgba(56, 189, 248, ${(alpha * 0.85).toFixed(3)})`)
        grad.addColorStop(1, `rgba(240, 249, 255, ${alpha.toFixed(3)})`)

        ctx.lineCap = 'round'
        ctx.strokeStyle = `rgba(56, 189, 248, ${(alpha * 0.35).toFixed(3)})`
        ctx.lineWidth = 6
        ctx.beginPath()
        ctx.moveTo(tailX, tailY)
        ctx.lineTo(headX, headY)
        ctx.stroke()

        ctx.strokeStyle = grad
        ctx.lineWidth = 2.6
        ctx.beginPath()
        ctx.moveTo(tailX, tailY)
        ctx.lineTo(headX, headY)
        ctx.stroke()

        // Bright plasma bolt tip
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`
        ctx.beginPath()
        ctx.arc(headX, headY, 2.2, 0, Math.PI * 2)
        ctx.fill()
      }
    } else if (fx.kind === 'frost_ring') {
      // Expanding dual-wave ice-violet deceleration shockwave
      const cx = (fx.position.x + 0.5) * CELL_SIZE
      const cy = (fx.position.y + 0.5) * CELL_SIZE
      const easeOut = 1 - (1 - progress) * (1 - progress)
      const outerR = (0.2 + easeOut * fx.radius) * CELL_SIZE
      const innerR = outerR * 0.68

      const fillGrad = ctx.createRadialGradient(cx, cy, innerR * 0.4, cx, cy, outerR)
      fillGrad.addColorStop(0, 'rgba(103, 232, 249, 0)')
      fillGrad.addColorStop(1, `rgba(103, 232, 249, ${(alpha * 0.24).toFixed(3)})`)
      ctx.fillStyle = fillGrad
      ctx.beginPath()
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2)
      ctx.fill()

      ctx.beginPath()
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2)
      ctx.strokeStyle = `rgba(103, 232, 249, ${(alpha * 0.92).toFixed(3)})`
      ctx.lineWidth = 2.2
      ctx.stroke()

      ctx.beginPath()
      ctx.arc(cx, cy, innerR, 0, Math.PI * 2)
      ctx.strokeStyle = `rgba(167, 139, 250, ${(alpha * 0.72).toFixed(3)})`
      ctx.lineWidth = 1.4
      ctx.stroke()
    } else if (fx.kind === 'floating_text') {
      const easeOut = 1 - Math.pow(1 - progress, 2)
      const cx = (fx.position.x + 0.5) * CELL_SIZE
      const cy = (fx.position.y + 0.5) * CELL_SIZE - easeOut * 26
      const popScale = progress < 0.16 ? 0.85 + (progress / 0.16) * 0.22 : 1.07 - progress * 0.08
      const textAlpha = progress > 0.65 ? Math.max(0, (1 - progress) / 0.35) : 1

      ctx.translate(cx, cy)
      ctx.scale(popScale, popScale)
      ctx.globalAlpha = textAlpha
      ctx.font = '800 12px ui-monospace, SFMono-Regular, Menlo, monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.lineWidth = 3.2
      ctx.strokeStyle = 'rgba(4, 8, 18, 0.92)'
      ctx.strokeText(fx.text, 0, 0)
      ctx.fillStyle = fx.color
      ctx.fillText(fx.text, 0, 0)
    }
    ctx.restore()
  }

  // 2. Kill / Breach Expanding Impact Rings
  for (const ring of juice.rings) {
    const p = Math.min(1, ring.age / ring.duration)
    const ease = 1 - (1 - p) * (1 - p)
    const r = ring.startRadius + (ring.endRadius - ring.startRadius) * ease
    ctx.save()
    ctx.globalAlpha = 1 - p
    ctx.strokeStyle = ring.color
    ctx.lineWidth = ring.lineWidth * (1 - p * 0.5)
    ctx.beginPath()
    ctx.arc(ring.x, ring.y, r, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  // 3. Geometric Kill Debris Shards, Railgun Sparks & Frost Crystals
  for (const p of juice.particles) {
    const progress = Math.min(1, p.age / p.duration)
    const alpha = 1 - progress
    const sz = p.size * (1 - progress * 0.45)

    ctx.save()
    ctx.translate(p.x, p.y)
    ctx.rotate(p.rotation)
    ctx.globalAlpha = alpha
    ctx.fillStyle = p.color

    if (p.shape === 'triangle') {
      ctx.beginPath()
      ctx.moveTo(sz, 0)
      ctx.lineTo(-sz * 0.7, -sz * 0.75)
      ctx.lineTo(-sz * 0.7, sz * 0.75)
      ctx.closePath()
      ctx.fill()
    } else if (p.shape === 'diamond') {
      ctx.beginPath()
      ctx.moveTo(sz, 0)
      ctx.lineTo(0, -sz * 0.65)
      ctx.lineTo(-sz, 0)
      ctx.lineTo(0, sz * 0.65)
      ctx.closePath()
      ctx.fill()
    } else if (p.shape === 'crystal') {
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 0.8
      ctx.beginPath()
      ctx.moveTo(0, -sz)
      ctx.lineTo(sz * 0.55, 0)
      ctx.lineTo(0, sz)
      ctx.lineTo(-sz * 0.55, 0)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
    } else {
      ctx.fillRect(-sz * 1.4, -sz * 0.35, sz * 2.8, sz * 0.7)
    }
    ctx.restore()
  }

  // 4. Base Breach Coral-Red Edge Flash Vignette
  if (juice.baseFlashAlpha > 0.01) {
    ctx.save()
    const a = juice.baseFlashAlpha * 0.48
    const edgeGrad = ctx.createRadialGradient(
      CANVAS_LOGICAL_WIDTH * 0.5,
      CANVAS_LOGICAL_HEIGHT * 0.5,
      CANVAS_LOGICAL_HEIGHT * 0.32,
      CANVAS_LOGICAL_WIDTH * 0.5,
      CANVAS_LOGICAL_HEIGHT * 0.5,
      CANVAS_LOGICAL_WIDTH * 0.62
    )
    edgeGrad.addColorStop(0, 'rgba(244, 63, 94, 0)')
    edgeGrad.addColorStop(1, `rgba(244, 63, 94, ${a.toFixed(3)})`)
    ctx.fillStyle = edgeGrad
    ctx.fillRect(0, 0, CANVAS_LOGICAL_WIDTH, CANVAS_LOGICAL_HEIGHT)

    ctx.strokeStyle = `rgba(251, 113, 133, ${(juice.baseFlashAlpha * 0.85).toFixed(3)})`
    ctx.lineWidth = 4
    ctx.strokeRect(2, 2, CANVAS_LOGICAL_WIDTH - 4, CANVAS_LOGICAL_HEIGHT - 4)
    ctx.restore()
  }
}

function renderGameCanvas(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  ui: RenderInteractionState,
  juice: VisualJuiceState
) {
  const level = LEVELS[state.levelIndex]
  if (!level) return

  // Apply lightweight micro-shake on base breach (skipped if reducedMotion)
  let shakeX = 0
  let shakeY = 0
  if (!ui.reducedMotion && juice.shakeRemaining > 0 && juice.shakeDuration > 0) {
    const ratio = juice.shakeRemaining / juice.shakeDuration
    const amp = juice.shakeMagnitude * ratio
    shakeX = Math.sin(ui.visualTimeSec * 78) * amp
    shakeY = Math.cos(ui.visualTimeSec * 92) * amp * 0.75
  }

  ctx.save()
  if (shakeX !== 0 || shakeY !== 0) {
    ctx.translate(shakeX, shakeY)
  }

  drawGridAndPath(ctx, level, ui.pathSet, ui.visualTimeSec, ui.reducedMotion)
  drawStartAndEndPortals(ctx, level, state.lives, ui.visualTimeSec, ui.reducedMotion)
  drawPlacementAndSelection(ctx, state, ui)
  drawTowers(
    ctx,
    state.towers,
    ui.selectedTowerId,
    state.simTime,
    ui.visualTimeSec,
    ui.reducedMotion
  )
  drawEnemies(ctx, state, level, juice, ui.visualTimeSec, ui.reducedMotion)
  drawCombatEffects(ctx, state, juice)

  ctx.restore()
}

// ---------------------------------------------------------------------------
// Custom Inline Tactical Vector SVG Icons (Zero System Emojis)
// ---------------------------------------------------------------------------
function TowerGlyph({ type, size = 24 }: { type: TowerType; size?: number }) {
  if (type === 'basic') {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <polygon
          points="11,4 21,4 28,11 28,21 21,28 11,28 4,21 4,11"
          fill="#0f172a"
          stroke="#38bdf8"
          strokeWidth="1.6"
        />
        <rect x="16" y="10" width="12" height="3.6" rx="1" fill="#cbd5e1" />
        <rect x="16" y="18.4" width="12" height="3.6" rx="1" fill="#cbd5e1" />
        <rect x="18" y="11.1" width="9" height="1.4" fill="#38bdf8" />
        <rect x="18" y="19.5" width="9" height="1.4" fill="#38bdf8" />
        <circle cx="15" cy="16" r="7" fill="#0284c7" stroke="#bae6fd" strokeWidth="1.4" />
        <rect x="15" y="14" width="4" height="4" rx="1" fill="#e0f2fe" />
      </svg>
    )
  }
  if (type === 'sniper') {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect
          x="5"
          y="5"
          width="22"
          height="22"
          rx="4"
          fill="#220f1c"
          stroke="#f43f5e"
          strokeWidth="1.6"
        />
        <rect x="13" y="12.5" width="16.5" height="7" rx="1.2" fill="#334155" />
        <rect x="15" y="13.4" width="14" height="1.6" fill="#e2e8f0" />
        <rect x="15" y="17" width="14" height="1.6" fill="#e2e8f0" />
        <rect x="16" y="15.1" width="12" height="1.8" fill="#fb7185" />
        <polygon
          points="19,12 21,16 19,20 10,22 7,19 7,13 10,10"
          fill="#be123c"
          stroke="#fecdd3"
          strokeWidth="1.3"
        />
        <circle cx="13" cy="16" r="2.2" fill="#ffe4e6" />
      </svg>
    )
  }
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <polygon
        points="16,3 27,9.5 27,22.5 16,29 5,22.5 5,9.5"
        fill="#0f1c30"
        stroke="#67e8f9"
        strokeWidth="1.6"
      />
      <polygon
        points="16,7 23.5,11.5 23.5,20.5 16,25 8.5,20.5 8.5,11.5"
        fill="rgba(167,139,250,0.2)"
        stroke="#a78bfa"
        strokeWidth="1.2"
      />
      <polygon
        points="16,10 21,13 21,19 16,22 11,19 11,13"
        fill="#67e8f9"
        stroke="#e0f2fe"
        strokeWidth="1.2"
      />
      <circle cx="16" cy="16" r="2.4" fill="#ffffff" />
    </svg>
  )
}

function GoldIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <polygon
        points="8,1.5 13.8,4.8 13.8,11.2 8,14.5 2.2,11.2 2.2,4.8"
        stroke="currentColor"
        strokeWidth="1.5"
        fill="rgba(251, 191, 36, 0.2)"
      />
      <polygon points="8,4.5 11,8 8,11.5 5,8" fill="currentColor" />
    </svg>
  )
}

function ShieldCoreIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M8 1.5L13.5 3.8V7.8C13.5 11.2 11.1 13.7 8 14.8C4.9 13.7 2.5 11.2 2.5 7.8V3.8L8 1.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <path d="M8 5V11M5.5 8H10.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

function WaveRadarIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.4" strokeOpacity="0.45" />
      <circle cx="8" cy="8" r="3" stroke="currentColor" strokeWidth="1.4" />
      <path d="M8 8L12.6 4.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="8" cy="8" r="1.2" fill="currentColor" />
    </svg>
  )
}

function ScoreTrophyIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <polygon
        points="8,1.6 9.9,5.5 14.2,6.1 11.1,9.1 11.8,13.4 8,11.4 4.2,13.4 4.9,9.1 1.8,6.1 6.1,5.5"
        stroke="currentColor"
        strokeWidth="1.4"
        fill="currentColor"
        fillOpacity="0.18"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function PlayGlyph({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M4 2.8L13.2 8L4 13.2V2.8Z" />
    </svg>
  )
}

function PauseGlyph({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <rect x="3.5" y="2.8" width="3.2" height="10.4" rx="0.8" />
      <rect x="9.3" y="2.8" width="3.2" height="10.4" rx="0.8" />
    </svg>
  )
}

function BoltGlyph({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M9.2 1.5L3 9.2H7.6L6.6 14.5L13 6.8H8.4L9.2 1.5Z" />
    </svg>
  )
}

function UpgradeGlyph({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M8 13V3M8 3L4 7M8 3L12 7"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function RestartGlyph({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M13 8A5 5 0 1 1 11.4 4.3M13 2.5V5.5H10"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

// ---------------------------------------------------------------------------
// HUD Snapshot (synced to React only when HUD values actually change)
// ---------------------------------------------------------------------------
interface SelectedTowerSnapshot {
  id: number
  type: TowerType
  level: TowerLevel
  damage: number
  range: number
  fireInterval: number
  totalInvested: number
}

interface HudSnapshot {
  levelIndex: number
  phase: GamePhase
  speedMultiplier: GameSpeed
  gold: number
  lives: number
  totalScore: number
  killScore: number
  victoryBonus: number
  currentWave: number
  totalWaves: number
  enemiesRemaining: number
  waveActive: boolean
  canStartWave: boolean
  canEarlyWave: boolean
  selectedTower: SelectedTowerSnapshot | null
}

function createHudSnapshot(state: GameState, selectedTowerId: number | null): HudSnapshot {
  const level = LEVELS[state.levelIndex]
  const foundTower =
    selectedTowerId !== null ? (state.towers.find((t) => t.id === selectedTowerId) ?? null) : null

  return {
    levelIndex: state.levelIndex,
    phase: state.phase,
    speedMultiplier: state.speedMultiplier,
    gold: state.gold,
    lives: state.lives,
    totalScore: getTotalScore(state),
    killScore: state.killScore,
    victoryBonus: state.victoryBonus,
    currentWave: state.currentWave,
    totalWaves: level ? level.waves.length : 0,
    enemiesRemaining: state.enemies.length + state.spawnQueue.length,
    waveActive: isWaveInProgress(state),
    canStartWave: canStartStandardWave(state),
    canEarlyWave: canTriggerEarlyWave(state),
    selectedTower: foundTower
      ? {
          id: foundTower.id,
          type: foundTower.type,
          level: foundTower.level,
          damage: foundTower.damage,
          range: foundTower.range,
          fireInterval: foundTower.fireInterval,
          totalInvested: foundTower.totalInvested,
        }
      : null,
  }
}

function isHudEqual(a: HudSnapshot, b: HudSnapshot): boolean {
  if (
    a.levelIndex !== b.levelIndex ||
    a.phase !== b.phase ||
    a.speedMultiplier !== b.speedMultiplier ||
    a.gold !== b.gold ||
    a.lives !== b.lives ||
    a.totalScore !== b.totalScore ||
    a.killScore !== b.killScore ||
    a.victoryBonus !== b.victoryBonus ||
    a.currentWave !== b.currentWave ||
    a.totalWaves !== b.totalWaves ||
    a.enemiesRemaining !== b.enemiesRemaining ||
    a.waveActive !== b.waveActive ||
    a.canStartWave !== b.canStartWave ||
    a.canEarlyWave !== b.canEarlyWave
  ) {
    return false
  }
  if (a.selectedTower === null && b.selectedTower === null) return true
  if (a.selectedTower === null || b.selectedTower === null) return false
  return (
    a.selectedTower.id === b.selectedTower.id &&
    a.selectedTower.level === b.selectedTower.level &&
    a.selectedTower.totalInvested === b.selectedTower.totalInvested
  )
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------
export const TowerDefense: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const titleId = useId()
  const canvasStageRef = useRef<HTMLDivElement | null>(null)
  const gameStateRef = useRef<GameState>(createGameState(0))
  const visualJuiceRef = useRef<VisualJuiceState>(createVisualJuiceState(INITIAL_LIVES))
  const reducedMotionRef = useRef<boolean>(false)
  const lastFrameTimeRef = useRef<number>(0)
  const visualStartTimeRef = useRef<number>(0)
  const feedbackTimerRef = useRef<number | null>(null)

  const [hud, setHud] = useState<HudSnapshot>(() => createHudSnapshot(createGameState(0), null))
  const [highScore, setHighScore] = useState<number>(() => readTowerHighScore() ?? 0)
  const [selectedBuildType, setSelectedBuildType] = useState<TowerType | null>(null)
  const [selectedTowerId, setSelectedTowerId] = useState<number | null>(null)
  const [hoveredCell, setHoveredCell] = useState<Position | null>(null)
  const [pendingTouchCell, setPendingTouchCell] = useState<Position | null>(null)
  const [feedback, setFeedback] = useState<{ text: string; tone: 'info' | 'warn' | 'good' } | null>(
    null
  )

  // Mirror interaction state into refs for zero-lag rAF rendering & Esc priority handling
  const selectedBuildTypeRef = useRef<TowerType | null>(selectedBuildType)
  const selectedTowerIdRef = useRef<number | null>(selectedTowerId)
  const [isExpanded, setIsExpanded] = useState(false)

  const hoveredCellRef = useRef<Position | null>(hoveredCell)
  const pendingTouchCellRef = useRef<Position | null>(pendingTouchCell)

  useEffect(() => {
    selectedBuildTypeRef.current = selectedBuildType
  }, [selectedBuildType])

  useEffect(() => {
    selectedTowerIdRef.current = selectedTowerId
  }, [selectedTowerId])

  useEffect(() => {
    hoveredCellRef.current = hoveredCell
  }, [hoveredCell])

  useEffect(() => {
    pendingTouchCellRef.current = pendingTouchCell
  }, [pendingTouchCell])

  // Respect prefers-reduced-motion for Canvas micro-shake & intense motion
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

  const level = LEVELS[hud.levelIndex] ?? LEVELS[0]
  const pathSet = useMemo(() => buildPathCellSet(level.path), [level])
  const pathSetRef = useRef<Set<string>>(pathSet)

  useEffect(() => {
    pathSetRef.current = pathSet
  }, [pathSet])

  const { canvasRef, getContext, clientToGridCell } = useResponsiveHiDpiCanvas(
    CANVAS_LOGICAL_WIDTH,
    CANVAS_LOGICAL_HEIGHT,
    canvasStageRef
  )

  const showFeedback = useCallback((text: string, tone: 'info' | 'warn' | 'good' = 'info') => {
    setFeedback({ text, tone })
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current)
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null)
      feedbackTimerRef.current = null
    }, 2000)
  }, [])

  const syncHudFromRef = useCallback((overrideSelectedId?: number | null) => {
    const activeTowerId =
      overrideSelectedId !== undefined ? overrideSelectedId : selectedTowerIdRef.current
    const next = createHudSnapshot(gameStateRef.current, activeTowerId)
    setHud((prev) => (isHudEqual(prev, next) ? prev : next))
  }, [])

  const persistScore = useCallback((score: number) => {
    const updated = writeTowerHighScore(score)
    if (updated !== null) {
      setHighScore((prev) => Math.max(prev, updated))
    }
  }, [])

  const clearSelection = useCallback(() => {
    setSelectedBuildType(null)
    setSelectedTowerId(null)
    setPendingTouchCell(null)
    selectedBuildTypeRef.current = null
    selectedTowerIdRef.current = null
    pendingTouchCellRef.current = null
    syncHudFromRef(null)
  }, [syncHudFromRef])

  const loadLevel = useCallback(
    (levelIndex: number, carryScore = 0) => {
      const currentSpeed = gameStateRef.current.speedMultiplier
      const nextState = createGameState(levelIndex, carryScore, currentSpeed)
      gameStateRef.current = nextState
      visualJuiceRef.current = createVisualJuiceState(nextState.lives)
      lastFrameTimeRef.current = performance.now()
      clearSelection()
      setHoveredCell(null)
      hoveredCellRef.current = null
      syncHudFromRef(null)
    },
    [clearSelection, syncHudFromRef]
  )

  const handleSelectBuildType = useCallback(
    (type: TowerType) => {
      const state = gameStateRef.current
      if (state.phase === 'won' || state.phase === 'lost') return
      if (selectedBuildTypeRef.current === type) {
        setSelectedBuildType(null)
        setPendingTouchCell(null)
        selectedBuildTypeRef.current = null
        pendingTouchCellRef.current = null
        return
      }
      const cfg = TOWER_CONFIGS[type]
      if (state.gold < cfg.baseCost) {
        showFeedback(`金币不足，建造${cfg.name}需要 ${cfg.baseCost} 金币`, 'warn')
        return
      }
      setSelectedTowerId(null)
      selectedTowerIdRef.current = null
      setPendingTouchCell(null)
      pendingTouchCellRef.current = null
      setSelectedBuildType(type)
      selectedBuildTypeRef.current = type
      syncHudFromRef(null)
    },
    [showFeedback, syncHudFromRef]
  )

  const handleStartOrEarlyWave = useCallback(() => {
    const state = gameStateRef.current
    if (state.phase === 'paused') {
      state.phase = 'playing'
      lastFrameTimeRef.current = performance.now()
    }
    const result = startNextWave(state)
    if (result.started) {
      lastFrameTimeRef.current = performance.now()
      if (result.earlyBonus > 0) {
        showFeedback(`提前开波！获得 +${result.earlyBonus} 金币奖励`, 'good')
      }
      syncHudFromRef()
    }
  }, [showFeedback, syncHudFromRef])

  const handleTogglePause = useCallback(() => {
    const state = gameStateRef.current
    if (state.phase === 'playing') {
      state.phase = 'paused'
      syncHudFromRef()
    } else if (state.phase === 'paused') {
      state.phase = 'playing'
      lastFrameTimeRef.current = performance.now()
      syncHudFromRef()
    }
  }, [syncHudFromRef])

  const handleToggleSpeed = useCallback(() => {
    const state = gameStateRef.current
    state.speedMultiplier = state.speedMultiplier === 1 ? 2 : 1
    lastFrameTimeRef.current = performance.now()
    syncHudFromRef()
  }, [syncHudFromRef])

  const attemptBuildAt = useCallback(
    (x: number, y: number, type: TowerType) => {
      const state = gameStateRef.current
      const result = buildTowerAt(state, x, y, type, pathSetRef.current)
      if (!result.ok) {
        showFeedback(getPlacementErrorMessage(result.reason, result.requiredGold), 'warn')
        return
      }

      if (!reducedMotionRef.current) {
        visualJuiceRef.current.rings.push({
          x: (x + 0.5) * CELL_SIZE,
          y: (y + 0.5) * CELL_SIZE,
          startRadius: 8,
          endRadius: 26,
          color: TOWER_CONFIGS[type].color,
          lineWidth: 2,
          age: 0,
          duration: 0.28,
        })
      }

      setPendingTouchCell(null)
      pendingTouchCellRef.current = null

      // Keep build mode active for rapid placement if player can still afford this tower
      const cost = TOWER_CONFIGS[type].baseCost
      if (state.gold < cost) {
        setSelectedBuildType(null)
        selectedBuildTypeRef.current = null
      }
      syncHudFromRef()
    },
    [showFeedback, syncHudFromRef]
  )

  const handleUpgradeSelected = useCallback(() => {
    const towerId = selectedTowerIdRef.current
    if (towerId === null) return
    const state = gameStateRef.current
    const res = upgradeTowerById(state, towerId)
    if (!res.ok) {
      if (res.reason === 'gold') {
        showFeedback(`金币不足，升级需要 ${res.cost ?? 0} 金币`, 'warn')
      } else if (res.reason === 'max_level') {
        showFeedback('该防御塔已达最高等级 (Lv.3)', 'info')
      }
      return
    }
    if (!reducedMotionRef.current && res.tower) {
      visualJuiceRef.current.rings.push({
        x: (res.tower.position.x + 0.5) * CELL_SIZE,
        y: (res.tower.position.y + 0.5) * CELL_SIZE,
        startRadius: 6,
        endRadius: 32,
        color: res.tower.level === 3 ? '#facc15' : '#38bdf8',
        lineWidth: 2.4,
        age: 0,
        duration: 0.34,
      })
    }
    showFeedback(`${TOWER_CONFIGS[res.tower!.type].name} 已升级至 Lv.${res.tower!.level}`, 'good')
    syncHudFromRef(towerId)
  }, [showFeedback, syncHudFromRef])

  const handleSellSelected = useCallback(() => {
    const towerId = selectedTowerIdRef.current
    if (towerId === null) return
    const state = gameStateRef.current
    const res = sellTowerById(state, towerId)
    if (!res.ok) return
    showFeedback(`已出售防御塔，返还 +${res.refund} 金币`, 'good')
    setSelectedTowerId(null)
    selectedTowerIdRef.current = null
    syncHudFromRef(null)
  }, [showFeedback, syncHudFromRef])

  // Lock page background scroll while modal is open
  useEffect(() => {
    lockBodyScroll()
    return () => {
      unlockBodyScroll()
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current)
      }
    }
  }, [])

  // Auto-pause on tab hide / window blur & always reset dt anchor
  useEffect(() => {
    const autoPause = () => {
      const state = gameStateRef.current
      lastFrameTimeRef.current = performance.now()
      if (state.phase === 'playing' && state.currentWave > 0) {
        state.phase = 'paused'
        showFeedback('切换后台已自动暂停', 'info')
        syncHudFromRef()
      }
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        autoPause()
      } else {
        lastFrameTimeRef.current = performance.now()
      }
    }

    const handleBlur = () => {
      autoPause()
    }

    const handleFocus = () => {
      lastFrameTimeRef.current = performance.now()
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('blur', handleBlur)
    window.addEventListener('focus', handleFocus)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('blur', handleBlur)
      window.removeEventListener('focus', handleFocus)
    }
  }, [showFeedback, syncHudFromRef])

  // Keyboard shortcuts (capture phase guarantees Esc cancels selection before closing modal)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return
      }

      if (event.key === 'Escape') {
        const hasSelection =
          selectedBuildTypeRef.current !== null ||
          selectedTowerIdRef.current !== null ||
          pendingTouchCellRef.current !== null
        event.preventDefault()
        if (hasSelection) {
          event.stopImmediatePropagation()
          clearSelection()
        } else {
          onClose()
        }
        return
      }

      if (event.code === 'Space') {
        event.preventDefault()
        const state = gameStateRef.current
        if (state.phase === 'won' || state.phase === 'lost') return
        if (state.phase === 'paused') {
          handleTogglePause()
        } else if (canStartStandardWave(state)) {
          handleStartOrEarlyWave()
        } else {
          handleTogglePause()
        }
        return
      }

      if (event.key === '1') {
        event.preventDefault()
        handleSelectBuildType('basic')
        return
      }
      if (event.key === '2') {
        event.preventDefault()
        handleSelectBuildType('sniper')
        return
      }
      if (event.key === '3') {
        event.preventDefault()
        handleSelectBuildType('frost')
        return
      }
      if (event.key === 'f' || event.key === 'F') {
        event.preventDefault()
        handleToggleSpeed()
      }
    }

    window.addEventListener('keydown', handleKeyDown, { capture: true })
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true })
    }
  }, [
    clearSelection,
    handleSelectBuildType,
    handleStartOrEarlyWave,
    handleTogglePause,
    handleToggleSpeed,
    onClose,
  ])

  // Main requestAnimationFrame simulation & HiDPI Canvas render loop
  useEffect(() => {
    let rafId = 0
    const startNow = performance.now()
    lastFrameTimeRef.current = startNow
    if (visualStartTimeRef.current === 0) {
      visualStartTimeRef.current = startNow
    }

    const tick = (now: number) => {
      const rawDtSec = Math.min(
        Math.max((now - lastFrameTimeRef.current) / 1000, 0),
        MAX_FRAME_DT_SEC
      )
      lastFrameTimeRef.current = now

      const state = gameStateRef.current
      const activeLevel = LEVELS[state.levelIndex] ?? LEVELS[0]
      if (state.phase === 'playing') {
        const step = stepSimulation(state, rawDtSec * state.speedMultiplier)
        if (step.phaseChanged && (step.currentPhase === 'won' || step.currentPhase === 'lost')) {
          persistScore(getTotalScore(state))
        }
        syncHudFromRef()
      }

      updateVisualJuice(
        visualJuiceRef.current,
        state,
        activeLevel,
        rawDtSec,
        reducedMotionRef.current
      )

      const ctx = getContext()
      if (ctx) {
        renderGameCanvas(
          ctx,
          state,
          {
            selectedBuildType: selectedBuildTypeRef.current,
            selectedTowerId: selectedTowerIdRef.current,
            hoveredCell: hoveredCellRef.current,
            pendingTouchCell: pendingTouchCellRef.current,
            pathSet: pathSetRef.current,
            visualTimeSec: (now - visualStartTimeRef.current) / 1000,
            reducedMotion: reducedMotionRef.current,
          },
          visualJuiceRef.current
        )
      }

      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)
    return () => {
      window.cancelAnimationFrame(rafId)
    }
  }, [getContext, persistScore, syncHudFromRef])

  // Canvas pointer handlers (PC hover + click; Touch two-step preview & confirm)
  const handleCanvasPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === 'touch') return
    const cell = clientToGridCell(event.clientX, event.clientY)
    const prev = hoveredCellRef.current
    if (prev?.x !== cell?.x || prev?.y !== cell?.y) {
      hoveredCellRef.current = cell
      setHoveredCell(cell)
    }
  }

  const handleCanvasPointerLeave = () => {
    hoveredCellRef.current = null
    setHoveredCell(null)
  }

  const handleCanvasPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    // Secondary button handled by onContextMenu
    if (event.button === 2) return
    const cell = clientToGridCell(event.clientX, event.clientY)
    if (!cell) return

    const state = gameStateRef.current
    if (state.phase === 'won' || state.phase === 'lost') return

    // Clicking an existing tower always selects it for inspect / upgrade / sell
    const existingTower = state.towers.find(
      (t) => t.position.x === cell.x && t.position.y === cell.y
    )
    if (existingTower) {
      setSelectedBuildType(null)
      selectedBuildTypeRef.current = null
      setPendingTouchCell(null)
      pendingTouchCellRef.current = null
      setSelectedTowerId(existingTower.id)
      selectedTowerIdRef.current = existingTower.id
      syncHudFromRef(existingTower.id)
      return
    }

    const buildType = selectedBuildTypeRef.current
    if (!buildType) {
      if (selectedTowerIdRef.current !== null) {
        setSelectedTowerId(null)
        selectedTowerIdRef.current = null
        syncHudFromRef(null)
      }
      return
    }

    // Touch two-step confirmation prevents accidental mis-builds under finger
    if (event.pointerType === 'touch') {
      const check = validateTowerPlacement(state, cell.x, cell.y, buildType, pathSetRef.current)
      if (!check.ok) {
        setPendingTouchCell(null)
        pendingTouchCellRef.current = null
        showFeedback(getPlacementErrorMessage(check.reason, check.requiredGold), 'warn')
        return
      }
      const pending = pendingTouchCellRef.current
      if (pending && pending.x === cell.x && pending.y === cell.y) {
        attemptBuildAt(cell.x, cell.y, buildType)
      } else {
        pendingTouchCellRef.current = cell
        setPendingTouchCell(cell)
        showFeedback('再次点击该格或点下方按钮确认建造', 'info')
      }
      return
    }

    // Mouse: immediate build on valid empty cell
    attemptBuildAt(cell.x, cell.y, buildType)
  }

  const handleCanvasContextMenu = (event: React.MouseEvent<HTMLCanvasElement>) => {
    event.preventDefault()
    if (
      selectedBuildTypeRef.current !== null ||
      selectedTowerIdRef.current !== null ||
      pendingTouchCellRef.current !== null
    ) {
      clearSelection()
    }
  }

  const nextWaveGroups =
    hud.currentWave < level.waves.length ? level.waves[hud.currentWave] : undefined
  const nextWavePreview = formatWavePreview(nextWaveGroups)
  const isFinalLevel = hud.levelIndex >= LEVELS.length - 1
  const selectedTower = hud.selectedTower
  const upgradeCost = selectedTower ? getUpgradeCost(selectedTower.type, selectedTower.level) : null
  const nextLevelStats =
    selectedTower && selectedTower.level < 3
      ? getTowerStatsForLevel(selectedTower.type, (selectedTower.level + 1) as TowerLevel)
      : null
  const sellRefund = selectedTower ? getSellRefund(selectedTower.totalInvested) : 0
  const bestDisplay = Math.max(highScore, hud.totalScore)
  const livesDanger = hud.lives <= 5

  return (
    <div
      className={`${styles.backdrop} ${isExpanded ? styles.backdropExpanded : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        className={`${styles.dialog} ${isExpanded ? styles.dialogExpanded : ''}`}
        data-expanded={isExpanded ? 'true' : 'false'}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar (always accessible above any board overlay) */}
        <header className={styles.header}>
          <div className={styles.titleGroup}>
            <span className={styles.accentBeacon} aria-hidden="true" />
            <h2 id={titleId} className={styles.title}>
              塔防 · {level.name}
            </h2>
            <span className={styles.categoryPill}>战术堡垒</span>
          </div>

          <div className={styles.headerRight}>
            <div className={styles.levelTabs} role="tablist" aria-label="关卡选择">
              {LEVELS.map((lvl, idx) => (
                <button
                  key={lvl.id}
                  type="button"
                  role="tab"
                  aria-selected={hud.levelIndex === idx}
                  className={`${styles.levelTab} ${hud.levelIndex === idx ? styles.levelTabActive : ''}`}
                  onClick={() => loadLevel(idx, 0)}
                  title={lvl.name}
                >
                  {lvl.shortName}
                </button>
              ))}
            </div>

            <button
              type="button"
              className={styles.headerActionBtn}
              onClick={(e) => {
                e.currentTarget.blur()
                loadLevel(hud.levelIndex, 0)
              }}
              title="重置当前关卡"
            >
              <RestartGlyph size={12} />
              <span>重开</span>
            </button>

            <button
              type="button"
              className={`${styles.expandBtn} ${isExpanded ? styles.expandBtnActive : ''}`}
              onClick={(e) => {
                e.currentTarget.blur()
                setIsExpanded((prev) => !prev)
              }}
              aria-label="切换宽屏沉浸模式"
              aria-pressed={isExpanded}
              title={isExpanded ? '还原默认窗口' : '切换宽屏沉浸模式'}
            >
              {isExpanded ? (
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M10 6H13.5M10 6V2.5M6 10H2.5M6 10V13.5M10.25 5.75L13.5 2.5M5.75 10.25L2.5 13.5"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              ) : (
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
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
              className={styles.closeBtn}
              onClick={(e) => {
                e.currentTarget.blur()
                onClose()
              }}
              aria-label="关闭游戏"
              title="关闭 (Esc)"
            >
              <X size={16} />
            </button>
          </div>
        </header>

        <div className={styles.body}>
          {/* Symmetric 4-Metric Tactical HUD Dashboard */}
          <div className={styles.statsBar}>
            <div className={styles.statCard}>
              <span className={`${styles.statIconChip} ${styles.iconGold}`} aria-hidden="true">
                <GoldIcon />
              </span>
              <div className={styles.statText}>
                <span className={styles.statLabel}>战术金币</span>
                <span className={`${styles.statValue} ${styles.statGold}`}>{hud.gold}</span>
              </div>
            </div>

            <div className={`${styles.statCard} ${livesDanger ? styles.statCardDanger : ''}`}>
              <span
                className={`${styles.statIconChip} ${livesDanger ? styles.iconDanger : styles.iconLife}`}
                aria-hidden="true"
              >
                <ShieldCoreIcon />
              </span>
              <div className={styles.statText}>
                <span className={styles.statLabel}>核心生命</span>
                <span
                  className={`${styles.statValue} ${livesDanger ? styles.statDanger : styles.statLife}`}
                >
                  {hud.lives}
                </span>
              </div>
            </div>

            <div className={styles.statCard}>
              <span className={`${styles.statIconChip} ${styles.iconWave}`} aria-hidden="true">
                <WaveRadarIcon />
              </span>
              <div className={styles.statText}>
                <div className={styles.statLabelRow}>
                  <span className={styles.statLabel}>关卡 · 波次</span>
                  <span className={styles.statSubTag}>{level.shortName}</span>
                </div>
                <span className={`${styles.statValue} ${styles.statCyan}`}>
                  {hud.currentWave}/{hud.totalWaves}
                </span>
              </div>
            </div>

            <div className={styles.statCard}>
              <span className={`${styles.statIconChip} ${styles.iconScore}`} aria-hidden="true">
                <ScoreTrophyIcon />
              </span>
              <div className={styles.statText}>
                <div className={styles.statLabelRow}>
                  <span className={styles.statLabel}>战术得分</span>
                  <span className={styles.statSubTag}>最高 {bestDisplay.toLocaleString()}</span>
                </div>
                <span className={styles.statValue}>{hud.totalScore.toLocaleString()}</span>
              </div>
            </div>
          </div>

          {/* Responsive 20:12 HiDPI Canvas Battlefield Stage */}
          <div className={styles.boardFrame}>
            <div className={styles.canvasStage} ref={canvasStageRef}>
              <canvas
                ref={canvasRef}
                className={styles.canvas}
                onPointerMove={handleCanvasPointerMove}
                onPointerLeave={handleCanvasPointerLeave}
                onPointerDown={handleCanvasPointerDown}
                onContextMenu={handleCanvasContextMenu}
                aria-label="塔防战场棋盘"
              />
            </div>

            {feedback && (
              <div
                className={`${styles.feedbackPill} ${
                  feedback.tone === 'warn'
                    ? styles.feedbackWarn
                    : feedback.tone === 'good'
                      ? styles.feedbackGood
                      : ''
                }`}
                role="status"
              >
                {feedback.text}
              </div>
            )}

            {hud.phase === 'paused' && (
              <div className={styles.boardOverlay}>
                <div className={styles.overlayCard}>
                  <h3>战斗已暂停</h3>
                  <p>按 Space 或点击下方按钮继续防守</p>
                  <div className={styles.overlayActions}>
                    <button type="button" className={styles.primaryBtn} onClick={handleTogglePause}>
                      继续战斗
                    </button>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={() => loadLevel(hud.levelIndex, 0)}
                    >
                      重开本关
                    </button>
                  </div>
                </div>
              </div>
            )}

            {hud.phase === 'won' && (
              <div className={styles.boardOverlay}>
                <div className={styles.overlayCard}>
                  <h3>{isFinalLevel ? '全关卡通关！' : `${level.shortName} 胜利！`}</h3>
                  <div className={styles.scoreBreakdown}>
                    <div>
                      <span>击杀得分</span>
                      <strong>+{hud.killScore}</strong>
                    </div>
                    <div>
                      <span>通关结算奖励（生命×50 + 金币×0.5 + 300）</span>
                      <strong>+{hud.victoryBonus}</strong>
                    </div>
                    <div className={styles.scoreTotalRow}>
                      <span>当前总分</span>
                      <strong>{hud.totalScore.toLocaleString()}</strong>
                    </div>
                  </div>
                  <div className={styles.overlayActions}>
                    {!isFinalLevel ? (
                      <button
                        type="button"
                        className={styles.primaryBtn}
                        onClick={() => loadLevel(hud.levelIndex + 1, hud.totalScore)}
                      >
                        下一关（{LEVELS[hud.levelIndex + 1].shortName}）
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={styles.primaryBtn}
                        onClick={() => loadLevel(0, 0)}
                      >
                        从第 1 关重新挑战
                      </button>
                    )}
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={() => loadLevel(hud.levelIndex, 0)}
                    >
                      重玩本关
                    </button>
                  </div>
                </div>
              </div>
            )}

            {hud.phase === 'lost' && (
              <div className={styles.boardOverlay}>
                <div className={`${styles.overlayCard} ${styles.overlayCardDefeat}`}>
                  <h3 className={styles.defeatTitle}>防线被攻破</h3>
                  <p>
                    坚持到第 {hud.currentWave}/{hud.totalWaves} 波 · 总分{' '}
                    <strong>{hud.totalScore.toLocaleString()}</strong>
                  </p>
                  <div className={styles.overlayActions}>
                    <button
                      type="button"
                      className={styles.primaryBtn}
                      onClick={() => loadLevel(hud.levelIndex, 0)}
                    >
                      重试本关
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Primary Tactical Dock: Custom SVG Tower Slots + Wave Command Cluster */}
          <div className={styles.controlDock}>
            <div className={styles.towerPalette} role="group" aria-label="防御塔建造列表">
              {TOWER_TYPE_ORDER.map((type) => {
                const cfg = TOWER_CONFIGS[type]
                const isSelected = selectedBuildType === type
                const affordable = hud.gold >= cfg.baseCost
                const accentColor =
                  type === 'sniper' ? '#f43f5e' : type === 'frost' ? '#67e8f9' : '#38bdf8'
                return (
                  <button
                    key={type}
                    type="button"
                    style={{ '--tower-accent': accentColor } as React.CSSProperties}
                    className={`${styles.towerBtn} ${isSelected ? styles.towerBtnSelected : ''} ${
                      !affordable ? styles.towerBtnDisabled : ''
                    }`}
                    onClick={() => handleSelectBuildType(type)}
                    title={`${cfg.name} (${cfg.baseCost}金币) - ${cfg.description}`}
                  >
                    <span className={styles.towerPreviewChip} aria-hidden="true">
                      <TowerGlyph type={type} size={24} />
                    </span>
                    <span className={styles.towerInfoCol}>
                      <span className={styles.towerBtnTop}>
                        <span className={styles.towerName}>{cfg.name}</span>
                        <kbd className={styles.miniKbd}>{cfg.shortcut}</kbd>
                      </span>
                      <span className={styles.towerMeta}>
                        <span className={styles.towerCost}>{cfg.baseCost}G</span>
                        <span className={styles.towerStatBadges}>
                          <span className={styles.statMicroBadge}>ATK {cfg.damage}</span>
                          <span className={styles.statMicroBadge}>RNG {cfg.range}</span>
                        </span>
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>

            <div className={styles.waveCluster}>
              <div className={styles.wavePreview} title={`下一波构成：${nextWavePreview}`}>
                <span className={styles.wavePreviewLabel}>
                  {hud.currentWave < hud.totalWaves
                    ? `第 ${hud.currentWave + 1} 波预告`
                    : '波次状态'}
                </span>
                <span className={styles.wavePreviewText}>{nextWavePreview}</span>
              </div>

              <div className={styles.waveActions}>
                {hud.canStartWave && (
                  <button
                    type="button"
                    className={styles.waveStartBtn}
                    onClick={handleStartOrEarlyWave}
                  >
                    <PlayGlyph size={11} />
                    <span>开始第 {hud.currentWave + 1} 波</span>
                  </button>
                )}

                {!hud.canStartWave && hud.canEarlyWave && (
                  <button
                    type="button"
                    className={styles.earlyWaveBtn}
                    onClick={handleStartOrEarlyWave}
                    title={`立即召唤下一波并获得 +${EARLY_WAVE_BONUS} 金币`}
                  >
                    <BoltGlyph size={12} />
                    <span>提前开波 (+{EARLY_WAVE_BONUS})</span>
                  </button>
                )}

                {!hud.canStartWave && !hud.canEarlyWave && hud.waveActive && (
                  <span className={styles.waveStatusBadge}>
                    <span className={styles.livePulseDot} aria-hidden="true" />
                    <span>交战中 · 剩余 {hud.enemiesRemaining}</span>
                  </span>
                )}

                <button
                  type="button"
                  className={styles.utilityBtn}
                  onClick={handleTogglePause}
                  disabled={hud.phase === 'won' || hud.phase === 'lost'}
                  title="暂停/继续 (Space)"
                >
                  {hud.phase === 'paused' ? <PlayGlyph size={11} /> : <PauseGlyph size={11} />}
                  <span>{hud.phase === 'paused' ? '继续' : '暂停'}</span>
                </button>

                <button
                  type="button"
                  className={`${styles.utilityBtn} ${
                    hud.speedMultiplier === 2 ? styles.speedBtnActive : ''
                  }`}
                  onClick={handleToggleSpeed}
                  title="切换倍速 (F)"
                >
                  {hud.speedMultiplier}×
                </button>
              </div>
            </div>
          </div>

          {/* Contextual Inspector / Touch Confirm / Tactical Hint Bar */}
          <div
            className={`${styles.inspectorBar} ${
              selectedTower || selectedBuildType ? styles.inspectorBarActive : ''
            }`}
          >
            {selectedTower ? (
              <div className={styles.inspectorContent}>
                <div className={styles.inspectorInfo}>
                  <span className={styles.inspectorTowerBadge} aria-hidden="true">
                    <TowerGlyph type={selectedTower.type} size={18} />
                  </span>
                  <strong>{TOWER_CONFIGS[selectedTower.type].name}</strong>
                  <span className={styles.levelBadge}>Lv.{selectedTower.level}</span>
                  <span className={styles.inspectorStats}>
                    ATK {formatStatNumber(selectedTower.damage)} · RNG{' '}
                    {formatStatNumber(selectedTower.range)} · SPD{' '}
                    {formatAttackRate(selectedTower.fireInterval)}
                    {selectedTower.type === 'frost' ? ' · 减速 40% (2s)' : ''}
                  </span>
                </div>

                <div className={styles.inspectorActions}>
                  {upgradeCost !== null && nextLevelStats ? (
                    <button
                      type="button"
                      className={styles.upgradeBtn}
                      disabled={hud.gold < upgradeCost}
                      onClick={handleUpgradeSelected}
                      title={
                        selectedTower.level === 1
                          ? `伤害 ${formatStatNumber(selectedTower.damage)} → ${formatStatNumber(nextLevelStats.damage)}，射程 +0.3`
                          : `伤害 ${formatStatNumber(selectedTower.damage)} → ${formatStatNumber(nextLevelStats.damage)}，攻速 +15%`
                      }
                    >
                      <UpgradeGlyph size={12} />
                      <span>
                        升级 Lv.{selectedTower.level + 1} ({upgradeCost}G)
                      </span>
                      <span className={styles.upgradeDelta}>
                        {selectedTower.level === 1
                          ? `ATK→${formatStatNumber(nextLevelStats.damage)} RNG→${formatStatNumber(nextLevelStats.range)}`
                          : `ATK→${formatStatNumber(nextLevelStats.damage)} SPD+15%`}
                      </span>
                    </button>
                  ) : (
                    <span className={styles.maxLevelTag}>已满级 (Lv.3)</span>
                  )}

                  <button type="button" className={styles.sellBtn} onClick={handleSellSelected}>
                    出售 (+{sellRefund}G)
                  </button>

                  <button type="button" className={styles.ghostBtn} onClick={clearSelection}>
                    取消
                  </button>
                </div>
              </div>
            ) : pendingTouchCell && selectedBuildType ? (
              <div className={styles.inspectorContent}>
                <span className={styles.inspectorHint}>
                  预览格 ({pendingTouchCell.x}, {pendingTouchCell.y}) ·{' '}
                  <strong>{TOWER_CONFIGS[selectedBuildType].name}</strong>（
                  {TOWER_CONFIGS[selectedBuildType].baseCost} 金币）
                </span>
                <div className={styles.inspectorActions}>
                  <button
                    type="button"
                    className={styles.upgradeBtn}
                    onClick={() =>
                      attemptBuildAt(pendingTouchCell.x, pendingTouchCell.y, selectedBuildType)
                    }
                  >
                    确认建造
                  </button>
                  <button
                    type="button"
                    className={styles.ghostBtn}
                    onClick={() => {
                      setPendingTouchCell(null)
                      pendingTouchCellRef.current = null
                    }}
                  >
                    取消预览
                  </button>
                </div>
              </div>
            ) : selectedBuildType ? (
              <div className={styles.inspectorContent}>
                <span className={styles.inspectorHint}>
                  建造模式：<strong>{TOWER_CONFIGS[selectedBuildType].name}</strong> —{' '}
                  {TOWER_CONFIGS[selectedBuildType].description}（点击高地格连续部署，右键或 Esc
                  退出）
                </span>
                <button type="button" className={styles.ghostBtn} onClick={clearSelection}>
                  退出建造
                </button>
              </div>
            ) : (
              <div className={styles.inspectorContent}>
                <span className={styles.inspectorHint}>
                  选择上方战术炮塔部署防线；点击已建炮塔可开启雷达射程、升级（Lv1~Lv3）或出售（返还
                  70%）。
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Footer Keyboard Hints */}
        <footer className={styles.footer}>
          <span className={styles.hintCapsule}>
            <span className={styles.keyCaps}>
              <kbd className={styles.kbd}>1</kbd>
              <kbd className={styles.kbd}>2</kbd>
              <kbd className={styles.kbd}>3</kbd>
            </span>
            <span>选塔建造</span>
          </span>
          <span className={styles.hintCapsule}>
            <kbd className={styles.kbd}>Space</kbd>
            <span>开波 / 暂停</span>
          </span>
          <span className={styles.hintCapsule}>
            <kbd className={styles.kbd}>F</kbd>
            <span>1× / 2× 倍速</span>
          </span>
          <span className={styles.hintCapsule}>
            <kbd className={styles.kbd}>右键</kbd>
            <span>取消选中</span>
          </span>
          <span className={styles.hintCapsule}>
            <kbd className={styles.kbd}>Esc</kbd>
            <span>取消 / 关闭</span>
          </span>
        </footer>
      </div>
    </div>
  )
}
