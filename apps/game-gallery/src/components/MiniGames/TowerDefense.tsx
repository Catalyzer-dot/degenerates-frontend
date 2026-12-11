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
  sellTowerById,
  startNextWave,
  stepSimulation,
  upgradeTowerById,
  validateTowerPlacement,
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
// HiDPI responsive 20:12 Canvas hook (aligned with shared/useHiDpiCanvas.ts)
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
  containerRef: React.RefObject<HTMLDivElement | null>
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const syncCanvas = useCallback((): CanvasRenderingContext2D | null => {
    const canvas = canvasRef.current
    if (!canvas) return null

    const dpr = getClampedDpr(2.5)
    const container = containerRef.current ?? canvas.parentElement

    let availableWidth = logicalWidth
    if (container) {
      const style = window.getComputedStyle(container)
      const padX =
        (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0)
      const rect = container.getBoundingClientRect()
      if (rect.width > 0) {
        availableWidth = Math.max(1, rect.width - padX)
      }
    }

    // Keep full board comfortably visible on short laptop & mobile viewports
    const viewportCapHeight = Math.max(200, Math.min(logicalHeight, window.innerHeight - 310))
    const scale = Math.min(1, availableWidth / logicalWidth, viewportCapHeight / logicalHeight)
    const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1

    const displayWidth = Math.max(1, Math.round(logicalWidth * safeScale))
    const displayHeight = Math.max(1, Math.round(logicalHeight * safeScale))

    const physicalWidth = Math.max(1, Math.round(logicalWidth * dpr))
    const physicalHeight = Math.max(1, Math.round(logicalHeight * dpr))

    if (canvas.width !== physicalWidth) canvas.width = physicalWidth
    if (canvas.height !== physicalHeight) canvas.height = physicalHeight

    canvas.style.width = `${displayWidth}px`
    canvas.style.height = `${displayHeight}px`

    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    return ctx
  }, [containerRef, logicalHeight, logicalWidth])

  const getContext = useCallback((): CanvasRenderingContext2D | null => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const dpr = getClampedDpr(2.5)
    const physicalWidth = Math.max(1, Math.round(logicalWidth * dpr))
    const physicalHeight = Math.max(1, Math.round(logicalHeight * dpr))
    if (canvas.width !== physicalWidth || canvas.height !== physicalHeight) {
      return syncCanvas()
    }
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    return ctx
  }, [logicalHeight, logicalWidth, syncCanvas])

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

    const target = containerRef.current ?? canvasRef.current?.parentElement ?? null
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
  }, [containerRef, syncCanvas])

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
      return '无法在出怪起点建造防御塔'
    case 'end':
      return '无法在终点基地建造防御塔'
    case 'path':
      return '无法在敌人行进路径上建造'
    case 'tower':
      return '该格已建造防御塔'
    case 'gold':
      return `金币不足，需要 ${requiredGold ?? 0} 金币`
    default:
      return '该位置无法建造'
  }
}

// ---------------------------------------------------------------------------
// Modular Canvas 2D Renderers (structured cleanly for Art Specialist handoff)
// ---------------------------------------------------------------------------
interface RenderInteractionState {
  selectedBuildType: TowerType | null
  selectedTowerId: number | null
  hoveredCell: Position | null
  pendingTouchCell: Position | null
  pathSet: Set<string>
  visualTimeSec: number
}

function drawGridAndPath(
  ctx: CanvasRenderingContext2D,
  level: LevelConfig,
  pathSet: Set<string>,
  visualTimeSec: number
) {
  // Base dark tactical slate
  ctx.fillStyle = '#0b1120'
  ctx.fillRect(0, 0, CANVAS_LOGICAL_WIDTH, CANVAS_LOGICAL_HEIGHT)

  // Subtle alternating buildable cell checkerboard + tactical grid lines
  for (let y = 0; y < GRID_HEIGHT; y++) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      const isPath = pathSet.has(cellKey(x, y))
      if (!isPath) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#111a2e' : '#0e1729'
        ctx.fillRect(x * CELL_SIZE, y * CELL_SIZE, CELL_SIZE, CELL_SIZE)
      }
    }
  }

  // Subtle grid strokes
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let x = 0; x <= GRID_WIDTH; x++) {
    const px = x * CELL_SIZE + 0.5
    ctx.moveTo(px, 0)
    ctx.lineTo(px, CANVAS_LOGICAL_HEIGHT)
  }
  for (let y = 0; y <= GRID_HEIGHT; y++) {
    const py = y * CELL_SIZE + 0.5
    ctx.moveTo(0, py)
    ctx.lineTo(CANVAS_LOGICAL_WIDTH, py)
  }
  ctx.stroke()

  // Road cells
  for (const cell of level.path) {
    const px = cell.x * CELL_SIZE
    const py = cell.y * CELL_SIZE
    ctx.fillStyle = '#1e293b'
    ctx.fillRect(px + 1, py + 1, CELL_SIZE - 2, CELL_SIZE - 2)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)'
    ctx.lineWidth = 1
    ctx.strokeRect(px + 1.5, py + 1.5, CELL_SIZE - 3, CELL_SIZE - 3)
  }

  // Continuous center track line along waypoints
  if (level.waypoints.length >= 2) {
    ctx.save()
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)'
    ctx.lineWidth = 2
    ctx.setLineDash([6, 8])
    ctx.lineDashOffset = -(visualTimeSec * 20)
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

  // Directional flow chevrons every 2 cells (makes Level 3 right-to-left unmistakable)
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
    const pulse = 0.32 + 0.24 * Math.sin(visualTimeSec * 3.2 - i * 0.45)

    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(angle)
    ctx.strokeStyle = `rgba(125, 211, 252, ${pulse.toFixed(3)})`
    ctx.lineWidth = 2
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(-4, -5)
    ctx.lineTo(3, 0)
    ctx.lineTo(-4, 5)
    ctx.stroke()
    ctx.restore()
  }
  ctx.restore()
}

function drawStartAndEndPortals(
  ctx: CanvasRenderingContext2D,
  level: LevelConfig,
  lives: number,
  visualTimeSec: number
) {
  const start = level.path[0]
  const end = level.path[level.path.length - 1]
  const pulse = 0.5 + 0.5 * Math.sin(visualTimeSec * 3.5)

  if (start) {
    const cx = (start.x + 0.5) * CELL_SIZE
    const cy = (start.y + 0.5) * CELL_SIZE
    ctx.save()
    ctx.fillStyle = 'rgba(16, 185, 129, 0.24)'
    ctx.fillRect(start.x * CELL_SIZE + 2, start.y * CELL_SIZE + 2, CELL_SIZE - 4, CELL_SIZE - 4)
    ctx.strokeStyle = '#34d399'
    ctx.lineWidth = 2
    ctx.strokeRect(
      start.x * CELL_SIZE + 2.5,
      start.y * CELL_SIZE + 2.5,
      CELL_SIZE - 5,
      CELL_SIZE - 5
    )

    // Pulsing portal ring
    ctx.beginPath()
    ctx.arc(cx, cy, 11 + pulse * 3, 0, Math.PI * 2)
    ctx.strokeStyle = `rgba(52, 211, 153, ${(0.35 + pulse * 0.35).toFixed(3)})`
    ctx.lineWidth = 1.5
    ctx.stroke()

    ctx.fillStyle = '#ecfdf5'
    ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('START', cx, cy)
    ctx.restore()
  }

  if (end) {
    const cx = (end.x + 0.5) * CELL_SIZE
    const cy = (end.y + 0.5) * CELL_SIZE
    const danger = lives <= 5
    const primary = danger ? '#ef4444' : '#38bdf8'
    const fill = danger ? 'rgba(239, 68, 68, 0.28)' : 'rgba(56, 189, 248, 0.22)'

    ctx.save()
    ctx.fillStyle = fill
    ctx.fillRect(end.x * CELL_SIZE + 2, end.y * CELL_SIZE + 2, CELL_SIZE - 4, CELL_SIZE - 4)
    ctx.strokeStyle = primary
    ctx.lineWidth = 2
    ctx.strokeRect(end.x * CELL_SIZE + 2.5, end.y * CELL_SIZE + 2.5, CELL_SIZE - 5, CELL_SIZE - 5)

    ctx.beginPath()
    ctx.arc(cx, cy, 12 + pulse * 2.5, 0, Math.PI * 2)
    ctx.strokeStyle = danger
      ? `rgba(248, 113, 113, ${(0.45 + pulse * 0.4).toFixed(3)})`
      : `rgba(56, 189, 248, ${(0.35 + pulse * 0.35).toFixed(3)})`
    ctx.lineWidth = 1.8
    ctx.stroke()

    ctx.fillStyle = '#f8fafc'
    ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('BASE', cx, cy)
    ctx.restore()
  }
}

function drawPlacementAndSelection(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  ui: RenderInteractionState
) {
  // 1. Selected existing tower range ring + highlight frame
  if (ui.selectedTowerId !== null) {
    const tower = state.towers.find((t) => t.id === ui.selectedTowerId)
    if (tower) {
      const cx = (tower.position.x + 0.5) * CELL_SIZE
      const cy = (tower.position.y + 0.5) * CELL_SIZE
      const cfg = TOWER_CONFIGS[tower.type]

      ctx.save()
      ctx.beginPath()
      ctx.arc(cx, cy, tower.range * CELL_SIZE, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(56, 189, 248, 0.11)'
      ctx.fill()
      ctx.setLineDash([6, 4])
      ctx.strokeStyle = cfg.color
      ctx.lineWidth = 1.8
      ctx.stroke()
      ctx.setLineDash([])

      // Highlight tile frame
      ctx.strokeStyle = '#fbbf24'
      ctx.lineWidth = 2
      ctx.strokeRect(
        tower.position.x * CELL_SIZE + 1.5,
        tower.position.y * CELL_SIZE + 1.5,
        CELL_SIZE - 3,
        CELL_SIZE - 3
      )
      ctx.restore()
    }
  }

  // 2. Build preview (touch pending cell takes precedence over mouse hover)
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
    const cx = (previewCell.x + 0.5) * CELL_SIZE
    const cy = (previewCell.y + 0.5) * CELL_SIZE

    ctx.save()
    // Range circle
    ctx.beginPath()
    ctx.arc(cx, cy, cfg.range * CELL_SIZE, 0, Math.PI * 2)
    if (check.ok) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.13)'
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)'
    } else {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.12)'
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.75)'
    }
    ctx.fill()
    ctx.lineWidth = 1.6
    ctx.setLineDash([5, 4])
    ctx.stroke()
    ctx.setLineDash([])

    // Cell highlight
    ctx.fillStyle = check.ok ? 'rgba(56, 189, 248, 0.2)' : 'rgba(239, 68, 68, 0.25)'
    ctx.fillRect(
      previewCell.x * CELL_SIZE + 1,
      previewCell.y * CELL_SIZE + 1,
      CELL_SIZE - 2,
      CELL_SIZE - 2
    )
    ctx.strokeStyle = check.ok ? '#38bdf8' : '#ef4444'
    ctx.lineWidth = 2
    ctx.strokeRect(
      previewCell.x * CELL_SIZE + 1.5,
      previewCell.y * CELL_SIZE + 1.5,
      CELL_SIZE - 3,
      CELL_SIZE - 3
    )

    if (check.ok) {
      // Translucent ghost turret silhouette
      ctx.globalAlpha = 0.65
      ctx.beginPath()
      ctx.arc(cx, cy, 11, 0, Math.PI * 2)
      ctx.fillStyle = cfg.color
      ctx.fill()
      ctx.globalAlpha = 1
    } else {
      // Crimson invalid X cross
      ctx.strokeStyle = '#fca5a5'
      ctx.lineWidth = 2.2
      ctx.beginPath()
      ctx.moveTo(cx - 7, cy - 7)
      ctx.lineTo(cx + 7, cy + 7)
      ctx.moveTo(cx + 7, cy - 7)
      ctx.lineTo(cx - 7, cy + 7)
      ctx.stroke()
    }
    ctx.restore()
  }
}

function drawTowers(
  ctx: CanvasRenderingContext2D,
  towers: readonly Tower[],
  selectedTowerId: number | null,
  simTime: number
) {
  for (const tower of towers) {
    const cfg = TOWER_CONFIGS[tower.type]
    const cx = (tower.position.x + 0.5) * CELL_SIZE
    const cy = (tower.position.y + 0.5) * CELL_SIZE
    const isSelected = tower.id === selectedTowerId
    const recoil = Math.max(0, 1 - (simTime - tower.lastShotAt) / 0.1) * 3.5

    ctx.save()

    // Base platform
    ctx.fillStyle = '#162033'
    ctx.strokeStyle = isSelected ? '#fbbf24' : cfg.color
    ctx.lineWidth = isSelected ? 2.2 : 1.5
    ctx.beginPath()
    ctx.roundRect(
      tower.position.x * CELL_SIZE + 4,
      tower.position.y * CELL_SIZE + 4,
      CELL_SIZE - 8,
      CELL_SIZE - 8,
      7
    )
    ctx.fill()
    ctx.stroke()

    // Rotating turret head
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(tower.aimAngle)

    if (tower.type === 'basic') {
      // Twin-barrel rapid turret
      ctx.fillStyle = '#cbd5e1'
      ctx.fillRect(2 - recoil, -5.5, 13, 3.5)
      ctx.fillRect(2 - recoil, 2, 13, 3.5)
      ctx.beginPath()
      ctx.arc(0, 0, 9.5, 0, Math.PI * 2)
      ctx.fillStyle = cfg.color
      ctx.fill()
      ctx.strokeStyle = '#e0f2fe'
      ctx.lineWidth = 1.2
      ctx.stroke()
    } else if (tower.type === 'sniper') {
      // Long-barrel precision railgun
      ctx.fillStyle = '#e2e8f0'
      ctx.fillRect(0 - recoil * 1.3, -2.5, 18, 5)
      ctx.fillStyle = cfg.color
      ctx.fillRect(6 - recoil * 1.3, -1, 10, 2)
      ctx.beginPath()
      ctx.arc(0, 0, 10, 0, Math.PI * 2)
      ctx.fillStyle = '#9f1239'
      ctx.fill()
      ctx.strokeStyle = cfg.accentColor
      ctx.lineWidth = 1.6
      ctx.stroke()
    } else {
      // Hexagonal cryo emitter
      ctx.beginPath()
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i
        const r = 10.5
        const px = Math.cos(a) * r
        const py = Math.sin(a) * r
        if (i === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.closePath()
      ctx.fillStyle = 'rgba(34, 211, 238, 0.28)'
      ctx.fill()
      ctx.strokeStyle = cfg.color
      ctx.lineWidth = 1.8
      ctx.stroke()

      ctx.beginPath()
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2)
      ctx.fillStyle = '#cffafe'
      ctx.fill()
    }

    ctx.restore()

    // Level indicator pips along bottom of pad (1..3 golden dots)
    const pipY = tower.position.y * CELL_SIZE + CELL_SIZE - 7
    const pipSpacing = 6
    const startPipX = cx - ((tower.level - 1) * pipSpacing) / 2
    for (let i = 0; i < tower.level; i++) {
      ctx.beginPath()
      ctx.arc(startPipX + i * pipSpacing, pipY, 2.2, 0, Math.PI * 2)
      ctx.fillStyle = tower.level === 3 ? '#facc15' : '#fef08a'
      ctx.fill()
    }

    ctx.restore()
  }
}

function drawEnemies(ctx: CanvasRenderingContext2D, state: GameState) {
  for (const enemy of state.enemies) {
    const cfg = ENEMY_CONFIGS[enemy.type]
    const cx = (enemy.position.x + 0.5) * CELL_SIZE
    const cy = (enemy.position.y + 0.5) * CELL_SIZE
    const isSlowed = enemy.slowUntil > state.simTime

    ctx.save()

    // Frost slow halo
    if (isSlowed) {
      ctx.beginPath()
      ctx.arc(cx, cy, cfg.radius + 4.5, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(34, 211, 238, 0.22)'
      ctx.fill()
      ctx.strokeStyle = '#67e8f9'
      ctx.lineWidth = 1.5
      ctx.stroke()
    }

    // Enemy body silhouette by type
    if (enemy.type === 'basic') {
      ctx.beginPath()
      ctx.arc(cx, cy, cfg.radius, 0, Math.PI * 2)
      ctx.fillStyle = isSlowed ? '#38bdf8' : cfg.color
      ctx.fill()
      ctx.strokeStyle = isSlowed ? '#cffafe' : cfg.accentColor
      ctx.lineWidth = 1.5
      ctx.stroke()
    } else if (enemy.type === 'fast') {
      // Sleek diamond striker
      ctx.beginPath()
      ctx.moveTo(cx, cy - cfg.radius - 1)
      ctx.lineTo(cx + cfg.radius + 1, cy)
      ctx.lineTo(cx, cy + cfg.radius + 1)
      ctx.lineTo(cx - cfg.radius - 1, cy)
      ctx.closePath()
      ctx.fillStyle = isSlowed ? '#38bdf8' : cfg.color
      ctx.fill()
      ctx.strokeStyle = isSlowed ? '#cffafe' : cfg.accentColor
      ctx.lineWidth = 1.5
      ctx.stroke()
    } else {
      // Heavy armored tank hexagon
      ctx.beginPath()
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 6
        const px = cx + Math.cos(a) * cfg.radius
        const py = cy + Math.sin(a) * cfg.radius
        if (i === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.closePath()
      ctx.fillStyle = isSlowed ? '#0284c7' : cfg.color
      ctx.fill()
      ctx.strokeStyle = isSlowed ? '#a5f3fc' : '#fecaca'
      ctx.lineWidth = 2
      ctx.stroke()
    }

    // Crisp HP bar above enemy
    const hpRatio = Math.max(0, Math.min(1, enemy.hp / enemy.maxHp))
    const barW = enemy.type === 'tank' ? 32 : 26
    const barH = 4
    const barX = cx - barW / 2
    const barY = cy - cfg.radius - 9

    ctx.fillStyle = 'rgba(2, 6, 23, 0.85)'
    ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2)
    ctx.fillStyle = hpRatio > 0.5 ? '#22c55e' : hpRatio > 0.25 ? '#facc15' : '#ef4444'
    ctx.fillRect(barX, barY, barW * hpRatio, barH)

    ctx.restore()
  }
}

function drawCombatEffects(ctx: CanvasRenderingContext2D, state: GameState) {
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

      if (fx.towerType === 'sniper') {
        // High-energy laser beam + white core
        ctx.strokeStyle = `rgba(244, 63, 94, ${(alpha * 0.9).toFixed(3)})`
        ctx.lineWidth = 4.5 * alpha
        ctx.beginPath()
        ctx.moveTo(fxX, fxY)
        ctx.lineTo(txX, txY)
        ctx.stroke()

        ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`
        ctx.lineWidth = 1.6 * alpha
        ctx.beginPath()
        ctx.moveTo(fxX, fxY)
        ctx.lineTo(txX, txY)
        ctx.stroke()

        // Target impact flash
        ctx.beginPath()
        ctx.arc(txX, txY, 4 + progress * 8, 0, Math.PI * 2)
        ctx.strokeStyle = `rgba(253, 164, 175, ${alpha.toFixed(3)})`
        ctx.lineWidth = 1.5
        ctx.stroke()
      } else if (fx.towerType === 'frost') {
        ctx.strokeStyle = `rgba(34, 211, 238, ${(alpha * 0.85).toFixed(3)})`
        ctx.lineWidth = 2.6
        ctx.beginPath()
        ctx.moveTo(fxX, fxY)
        ctx.lineTo(txX, txY)
        ctx.stroke()
      } else {
        // Rapid tracer bolt
        const headX = fxX + (txX - fxX) * Math.min(1, progress * 1.35)
        const headY = fxY + (txY - fxY) * Math.min(1, progress * 1.35)
        const tailT = Math.max(0, progress * 1.35 - 0.45)
        const tailX = fxX + (txX - fxX) * tailT
        const tailY = fxY + (txY - fxY) * tailT

        ctx.strokeStyle = `rgba(125, 211, 252, ${alpha.toFixed(3)})`
        ctx.lineWidth = 2.6
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(tailX, tailY)
        ctx.lineTo(headX, headY)
        ctx.stroke()
      }
    } else if (fx.kind === 'frost_ring') {
      const cx = (fx.position.x + 0.5) * CELL_SIZE
      const cy = (fx.position.y + 0.5) * CELL_SIZE
      const radiusPx = (0.25 + progress * fx.radius) * CELL_SIZE
      ctx.beginPath()
      ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2)
      ctx.strokeStyle = `rgba(103, 232, 249, ${(alpha * 0.85).toFixed(3)})`
      ctx.lineWidth = 2
      ctx.stroke()
    } else if (fx.kind === 'floating_text') {
      const cx = (fx.position.x + 0.5) * CELL_SIZE
      const cy = (fx.position.y + 0.5) * CELL_SIZE - progress * 22
      ctx.globalAlpha = alpha
      ctx.font = '700 12px ui-monospace, SFMono-Regular, Menlo, monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = 'rgba(2, 6, 23, 0.85)'
      ctx.fillText(fx.text, cx + 1, cy + 1)
      ctx.fillStyle = fx.color
      ctx.fillText(fx.text, cx, cy)
    }
    ctx.restore()
  }
}

function renderGameCanvas(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  ui: RenderInteractionState
) {
  const level = LEVELS[state.levelIndex]
  if (!level) return

  drawGridAndPath(ctx, level, ui.pathSet, ui.visualTimeSec)
  drawStartAndEndPortals(ctx, level, state.lives, ui.visualTimeSec)
  drawPlacementAndSelection(ctx, state, ui)
  drawTowers(ctx, state.towers, ui.selectedTowerId, state.simTime)
  drawEnemies(ctx, state)
  drawCombatEffects(ctx, state)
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
  const boardWrapRef = useRef<HTMLDivElement | null>(null)
  const gameStateRef = useRef<GameState>(createGameState(0))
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

  const level = LEVELS[hud.levelIndex] ?? LEVELS[0]
  const pathSet = useMemo(() => buildPathCellSet(level.path), [level])
  const pathSetRef = useRef<Set<string>>(pathSet)

  useEffect(() => {
    pathSetRef.current = pathSet
  }, [pathSet])

  const { canvasRef, getContext, clientToGridCell } = useResponsiveHiDpiCanvas(
    CANVAS_LOGICAL_WIDTH,
    CANVAS_LOGICAL_HEIGHT,
    boardWrapRef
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
      gameStateRef.current = createGameState(levelIndex, carryScore, currentSpeed)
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
      if (state.phase === 'playing') {
        const step = stepSimulation(state, rawDtSec * state.speedMultiplier)
        if (step.phaseChanged && (step.currentPhase === 'won' || step.currentPhase === 'lost')) {
          persistScore(getTotalScore(state))
        }
        syncHudFromRef()
      }

      const ctx = getContext()
      if (ctx) {
        renderGameCanvas(ctx, state, {
          selectedBuildType: selectedBuildTypeRef.current,
          selectedTowerId: selectedTowerIdRef.current,
          hoveredCell: hoveredCellRef.current,
          pendingTouchCell: pendingTouchCellRef.current,
          pathSet: pathSetRef.current,
          visualTimeSec: (now - visualStartTimeRef.current) / 1000,
        })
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

  return (
    <div className={styles.backdrop} role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <div className={styles.dialog} onClick={(e) => e.stopPropagation()}>
        {/* Header Bar (always accessible above any board overlay) */}
        <header className={styles.header}>
          <div className={styles.titleGroup}>
            <span className={styles.accentDot} aria-hidden="true" />
            <h2 id={titleId} className={styles.title}>
              塔防 · {level.name}
            </h2>
            <span className={styles.categoryPill}>策略</span>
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
              onClick={() => loadLevel(hud.levelIndex, 0)}
              title="重置当前关卡"
            >
              重开
            </button>

            <button
              type="button"
              className={styles.closeBtn}
              onClick={onClose}
              aria-label="关闭游戏"
              title="关闭 (Esc)"
            >
              <X size={16} />
            </button>
          </div>
        </header>

        <div className={styles.body}>
          {/* Compact Tactical HUD Strip */}
          <div className={styles.statsBar}>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>金币</span>
              <span className={`${styles.statValue} ${styles.statGold}`}>{hud.gold}</span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>生命</span>
              <span
                className={`${styles.statValue} ${hud.lives <= 5 ? styles.statDanger : styles.statLife}`}
              >
                {hud.lives}
              </span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>波次</span>
              <span className={styles.statValue}>
                {hud.currentWave}/{hud.totalWaves}
              </span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>得分</span>
              <span className={styles.statValue}>{hud.totalScore.toLocaleString()}</span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>最高分</span>
              <span className={`${styles.statValue} ${styles.statBest}`}>
                {Math.max(highScore, hud.totalScore).toLocaleString()}
              </span>
            </div>
          </div>

          {/* Responsive 20:12 HiDPI Canvas Battlefield */}
          <div className={styles.boardFrame} ref={boardWrapRef}>
            <canvas
              ref={canvasRef}
              className={styles.canvas}
              onPointerMove={handleCanvasPointerMove}
              onPointerLeave={handleCanvasPointerLeave}
              onPointerDown={handleCanvasPointerDown}
              onContextMenu={handleCanvasContextMenu}
              aria-label="塔防战场棋盘"
            />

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
                <div className={styles.overlayCard}>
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

          {/* Primary Tactical Dock: Tower Palette + Wave Controls */}
          <div className={styles.controlDock}>
            <div className={styles.towerPalette} role="group" aria-label="防御塔建造列表">
              {TOWER_TYPE_ORDER.map((type) => {
                const cfg = TOWER_CONFIGS[type]
                const isSelected = selectedBuildType === type
                const affordable = hud.gold >= cfg.baseCost
                return (
                  <button
                    key={type}
                    type="button"
                    className={`${styles.towerBtn} ${isSelected ? styles.towerBtnSelected : ''} ${
                      !affordable ? styles.towerBtnDisabled : ''
                    }`}
                    onClick={() => handleSelectBuildType(type)}
                    title={`${cfg.name} (${cfg.baseCost}金币) - ${cfg.description}`}
                  >
                    <span className={styles.towerBtnTop}>
                      <span
                        className={styles.towerSwatch}
                        style={{ backgroundColor: cfg.color }}
                        aria-hidden="true"
                      />
                      <span className={styles.towerName}>{cfg.name}</span>
                      <kbd className={styles.miniKbd}>{cfg.shortcut}</kbd>
                    </span>
                    <span className={styles.towerMeta}>
                      <span className={styles.towerCost}>{cfg.baseCost} 金币</span>
                      <span>
                        伤 {cfg.damage} · 程 {cfg.range}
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
                    开始第 {hud.currentWave + 1} 波
                  </button>
                )}

                {!hud.canStartWave && hud.canEarlyWave && (
                  <button
                    type="button"
                    className={styles.earlyWaveBtn}
                    onClick={handleStartOrEarlyWave}
                    title={`立即召唤下一波并获得 +${EARLY_WAVE_BONUS} 金币`}
                  >
                    提前开波 (+{EARLY_WAVE_BONUS})
                  </button>
                )}

                {!hud.canStartWave && !hud.canEarlyWave && hud.waveActive && (
                  <span className={styles.waveStatusBadge}>
                    交战中 · 剩余 {hud.enemiesRemaining}
                  </span>
                )}

                <button
                  type="button"
                  className={styles.utilityBtn}
                  onClick={handleTogglePause}
                  disabled={hud.phase === 'won' || hud.phase === 'lost'}
                  title="暂停/继续 (Space)"
                >
                  {hud.phase === 'paused' ? '继续' : '暂停'}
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
          <div className={styles.inspectorBar}>
            {selectedTower ? (
              <div className={styles.inspectorContent}>
                <div className={styles.inspectorInfo}>
                  <span
                    className={styles.towerSwatch}
                    style={{ backgroundColor: TOWER_CONFIGS[selectedTower.type].color }}
                    aria-hidden="true"
                  />
                  <strong>
                    {TOWER_CONFIGS[selectedTower.type].name} Lv.{selectedTower.level}
                  </strong>
                  <span className={styles.inspectorStats}>
                    伤害 {formatStatNumber(selectedTower.damage)} · 射程{' '}
                    {formatStatNumber(selectedTower.range)} · 攻速{' '}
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
                      升级 Lv.{selectedTower.level + 1} ({upgradeCost} 金币)
                      <span className={styles.upgradeDelta}>
                        {selectedTower.level === 1
                          ? `伤→${formatStatNumber(nextLevelStats.damage)} 程→${formatStatNumber(nextLevelStats.range)}`
                          : `伤→${formatStatNumber(nextLevelStats.damage)} 速+15%`}
                      </span>
                    </button>
                  ) : (
                    <span className={styles.maxLevelTag}>已满级 (Lv.3)</span>
                  )}

                  <button type="button" className={styles.sellBtn} onClick={handleSellSelected}>
                    出售 (+{sellRefund})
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
                  {TOWER_CONFIGS[selectedBuildType].name}（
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
                  {TOWER_CONFIGS[selectedBuildType].description}（点击空地连续放置，右键或 Esc
                  退出）
                </span>
                <button type="button" className={styles.ghostBtn} onClick={clearSelection}>
                  退出建造
                </button>
              </div>
            ) : (
              <div className={styles.inspectorContent}>
                <span className={styles.inspectorHint}>
                  选择上方防御塔建造防线；点击已建防御塔可查看射程、升级（Lv1~Lv3）或出售（返还
                  70%）。
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Footer Keyboard Hints (aligned with shared/GameModal.tsx) */}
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
