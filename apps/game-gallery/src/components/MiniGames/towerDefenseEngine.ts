export const GRID_WIDTH = 20
export const GRID_HEIGHT = 12
export const CELL_SIZE = 40
export const CANVAS_LOGICAL_WIDTH = GRID_WIDTH * CELL_SIZE
export const CANVAS_LOGICAL_HEIGHT = GRID_HEIGHT * CELL_SIZE

export const INITIAL_GOLD = 180
export const INITIAL_LIVES = 15
export const WAVE_CLEAR_BONUS = 20
export const EARLY_WAVE_BONUS = 15
export const FIRST_SPAWN_DELAY_SEC = 0.2
export const EARLY_WAVE_MIN_ELAPSED_SEC = 4.0
export const MAX_FRAME_DT_SEC = 0.05
export const MAX_TOWER_LEVEL = 3
export const SELL_REFUND_RATIO = 0.7

export const FROST_SLOW_FACTOR = 0.6
export const FROST_SLOW_DURATION_SEC = 2.0

export type TowerType = 'basic' | 'sniper' | 'frost'
export type EnemyType = 'basic' | 'fast' | 'tank'
export type GamePhase = 'playing' | 'paused' | 'won' | 'lost'
export type GameSpeed = 1 | 2
export type TowerLevel = 1 | 2 | 3

export interface Position {
  x: number
  y: number
}

export interface TowerConfig {
  type: TowerType
  name: string
  shortName: string
  description: string
  shortcut: '1' | '2' | '3'
  baseCost: number
  damage: number
  range: number
  fireInterval: number
  color: string
  accentColor: string
  slowFactor?: number
  slowDuration?: number
}

export interface EnemyConfig {
  type: EnemyType
  name: string
  hp: number
  speed: number
  reward: number
  score: number
  color: string
  accentColor: string
  radius: number
}

export interface WaveGroup {
  type: EnemyType
  count: number
  intervalMs: number
}

export interface LevelConfig {
  id: number
  name: string
  shortName: string
  waypoints: readonly Position[]
  path: readonly Position[]
  waves: readonly (readonly WaveGroup[])[]
}

export interface Enemy {
  id: number
  type: EnemyType
  waveIndex: number
  hp: number
  maxHp: number
  distanceTraveled: number
  position: Position
  speed: number
  reward: number
  score: number
  slowFactor: number
  slowUntil: number
}

export interface Tower {
  id: number
  type: TowerType
  level: TowerLevel
  position: Position
  damage: number
  range: number
  fireInterval: number
  lastFire: number
  totalInvested: number
  aimAngle: number
  lastShotAt: number
}

export interface SpawnEntry {
  spawnAt: number
  enemyType: EnemyType
  waveIndex: number
}

export type CombatEffect =
  | {
      id: number
      kind: 'shot'
      towerType: TowerType
      from: Position
      to: Position
      createdAt: number
      duration: number
    }
  | {
      id: number
      kind: 'frost_ring'
      position: Position
      radius: number
      createdAt: number
      duration: number
    }
  | {
      id: number
      kind: 'floating_text'
      position: Position
      text: string
      color: string
      createdAt: number
      duration: number
    }

export interface GameState {
  levelIndex: number
  phase: GamePhase
  simTime: number
  speedMultiplier: GameSpeed
  gold: number
  lives: number
  carryScore: number
  levelScore: number
  killScore: number
  victoryBonus: number
  currentWave: number
  lastWaveStartTime: number
  waveRemainingCounts: Record<number, number>
  spawnQueue: SpawnEntry[]
  enemies: Enemy[]
  towers: Tower[]
  effects: CombatEffect[]
  nextEnemyId: number
  nextTowerId: number
  nextEffectId: number
}

export interface TowerStatsPreview {
  level: TowerLevel
  damage: number
  range: number
  fireInterval: number
}

export type PlacementFailureReason = 'out_of_bounds' | 'start' | 'end' | 'path' | 'tower' | 'gold'

export interface PlacementResult {
  ok: boolean
  reason?: PlacementFailureReason
  tower?: Tower
  requiredGold?: number
}

export const TOWER_CONFIGS: Record<TowerType, TowerConfig> = {
  basic: {
    type: 'basic',
    name: '速射塔',
    shortName: '速射',
    description: '高射速均衡火力，清理普通与快速目标',
    shortcut: '1',
    baseCost: 80,
    damage: 12,
    range: 2.8,
    fireInterval: 0.4,
    color: '#38bdf8',
    accentColor: '#7dd3fc',
  },
  sniper: {
    type: 'sniper',
    name: '狙击塔',
    shortName: '狙击',
    description: '超远射程高单发伤害，专克重装坦克',
    shortcut: '2',
    baseCost: 180,
    damage: 80,
    range: 5.0,
    fireInterval: 1.5,
    color: '#f43f5e',
    accentColor: '#fda4af',
  },
  frost: {
    type: 'frost',
    name: '冰霜塔',
    shortName: '冰霜',
    description: '命中减速 40% 持续 2.0s，拉长输出窗口',
    shortcut: '3',
    baseCost: 120,
    damage: 6,
    range: 2.6,
    fireInterval: 0.8,
    color: '#22d3ee',
    accentColor: '#a5f3fc',
    slowFactor: FROST_SLOW_FACTOR,
    slowDuration: FROST_SLOW_DURATION_SEC,
  },
}

export const TOWER_TYPE_ORDER: readonly TowerType[] = ['basic', 'sniper', 'frost']

export const ENEMY_CONFIGS: Record<EnemyType, EnemyConfig> = {
  basic: {
    type: 'basic',
    name: '普通',
    hp: 60,
    speed: 1.6,
    reward: 12,
    score: 20,
    color: '#22c55e',
    accentColor: '#86efac',
    radius: 10,
  },
  fast: {
    type: 'fast',
    name: '快速',
    hp: 36,
    speed: 2.8,
    reward: 14,
    score: 25,
    color: '#facc15',
    accentColor: '#fef08a',
    radius: 8.5,
  },
  tank: {
    type: 'tank',
    name: '重装',
    hp: 340,
    speed: 0.95,
    reward: 35,
    score: 60,
    color: '#ef4444',
    accentColor: '#fca5a5',
    radius: 13,
  },
}

function roundStat(value: number): number {
  return Math.round(value * 100) / 100
}

export function generateContinuousPath(waypoints: readonly Position[]): Position[] {
  const path: Position[] = []

  for (let i = 0; i < waypoints.length; i++) {
    const waypoint = waypoints[i]
    path.push({ x: waypoint.x, y: waypoint.y })

    if (i < waypoints.length - 1) {
      const next = waypoints[i + 1]
      if (waypoint.x === next.x) {
        const step = waypoint.y < next.y ? 1 : -1
        for (let y = waypoint.y + step; y !== next.y; y += step) {
          path.push({ x: waypoint.x, y })
        }
      } else if (waypoint.y === next.y) {
        const step = waypoint.x < next.x ? 1 : -1
        for (let x = waypoint.x + step; x !== next.x; x += step) {
          path.push({ x, y: waypoint.y })
        }
      }
    }
  }

  return path
}

export const LEVELS: readonly LevelConfig[] = [
  {
    id: 1,
    name: '第一关：入门',
    shortName: '第 1 关',
    waypoints: [
      { x: 0, y: 6 },
      { x: 5, y: 6 },
      { x: 5, y: 3 },
      { x: 12, y: 3 },
      { x: 12, y: 9 },
      { x: 19, y: 9 },
    ],
    path: generateContinuousPath([
      { x: 0, y: 6 },
      { x: 5, y: 6 },
      { x: 5, y: 3 },
      { x: 12, y: 3 },
      { x: 12, y: 9 },
      { x: 19, y: 9 },
    ]),
    waves: [
      [{ type: 'basic', count: 8, intervalMs: 1000 }],
      [{ type: 'basic', count: 10, intervalMs: 800 }],
      [{ type: 'fast', count: 10, intervalMs: 600 }],
    ],
  },
  {
    id: 2,
    name: '第二关：加速',
    shortName: '第 2 关',
    waypoints: [
      { x: 0, y: 3 },
      { x: 8, y: 3 },
      { x: 8, y: 8 },
      { x: 15, y: 8 },
      { x: 15, y: 2 },
      { x: 19, y: 2 },
    ],
    path: generateContinuousPath([
      { x: 0, y: 3 },
      { x: 8, y: 3 },
      { x: 8, y: 8 },
      { x: 15, y: 8 },
      { x: 15, y: 2 },
      { x: 19, y: 2 },
    ]),
    waves: [
      [{ type: 'basic', count: 10, intervalMs: 800 }],
      [{ type: 'fast', count: 12, intervalMs: 500 }],
      [
        { type: 'basic', count: 8, intervalMs: 700 },
        { type: 'fast', count: 8, intervalMs: 700 },
      ],
      [
        { type: 'tank', count: 5, intervalMs: 1700 },
        { type: 'fast', count: 6, intervalMs: 900 },
      ],
    ],
  },
  {
    id: 3,
    name: '第三关：混战',
    shortName: '第 3 关',
    waypoints: [
      { x: 19, y: 6 },
      { x: 12, y: 6 },
      { x: 12, y: 2 },
      { x: 5, y: 2 },
      { x: 5, y: 10 },
      { x: 0, y: 10 },
    ],
    path: generateContinuousPath([
      { x: 19, y: 6 },
      { x: 12, y: 6 },
      { x: 12, y: 2 },
      { x: 5, y: 2 },
      { x: 5, y: 10 },
      { x: 0, y: 10 },
    ]),
    waves: [
      [{ type: 'basic', count: 12, intervalMs: 750 }],
      [{ type: 'fast', count: 16, intervalMs: 450 }],
      [{ type: 'tank', count: 7, intervalMs: 1400 }],
      [
        { type: 'basic', count: 12, intervalMs: 600 },
        { type: 'fast', count: 14, intervalMs: 550 },
      ],
      [
        { type: 'tank', count: 10, intervalMs: 1200 },
        { type: 'fast', count: 12, intervalMs: 700 },
      ],
    ],
  },
]

export function cellKey(x: number, y: number): string {
  return `${x},${y}`
}

export function buildPathCellSet(path: readonly Position[]): Set<string> {
  const set = new Set<string>()
  for (const cell of path) {
    set.add(cellKey(cell.x, cell.y))
  }
  return set
}

export function samplePathPosition(path: readonly Position[], distanceTraveled: number): Position {
  const maxDist = path.length - 1
  if (maxDist <= 0) {
    const first = path[0]
    return first ? { x: first.x, y: first.y } : { x: 0, y: 0 }
  }
  const clamped = Math.max(0, Math.min(distanceTraveled, maxDist))
  const lowerIdx = Math.floor(clamped)
  if (lowerIdx >= maxDist) {
    const end = path[maxDist]
    return { x: end.x, y: end.y }
  }
  const upperIdx = lowerIdx + 1
  const t = clamped - lowerIdx
  const a = path[lowerIdx]
  const b = path[upperIdx]
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  }
}

export function getTowerStatsForLevel(type: TowerType, level: TowerLevel): TowerStatsPreview {
  const cfg = TOWER_CONFIGS[type]
  if (level === 1) {
    return {
      level: 1,
      damage: cfg.damage,
      range: cfg.range,
      fireInterval: cfg.fireInterval,
    }
  }
  const lv2Damage = roundStat(cfg.damage * 1.55)
  const lv2Range = roundStat(cfg.range + 0.3)
  if (level === 2) {
    return {
      level: 2,
      damage: lv2Damage,
      range: lv2Range,
      fireInterval: cfg.fireInterval,
    }
  }
  return {
    level: 3,
    damage: roundStat(lv2Damage * 1.6),
    range: lv2Range,
    fireInterval: cfg.fireInterval / 1.15,
  }
}

export function getUpgradeCost(type: TowerType, currentLevel: TowerLevel): number | null {
  const baseCost = TOWER_CONFIGS[type].baseCost
  if (currentLevel === 1) return baseCost
  if (currentLevel === 2) return Math.round(baseCost * 1.5)
  return null
}

export function getSellRefund(totalInvested: number): number {
  return Math.floor(totalInvested * SELL_REFUND_RATIO)
}

export function getTotalScore(state: Pick<GameState, 'carryScore' | 'levelScore'>): number {
  return state.carryScore + state.levelScore
}

export function calculateVictoryBonus(lives: number, gold: number): number {
  return lives * 50 + Math.floor(gold * 0.5) + 300
}

export function formatWavePreview(groups: readonly WaveGroup[] | undefined): string {
  if (!groups || groups.length === 0) return '已全部出动'
  return groups.map((group) => `${ENEMY_CONFIGS[group.type].name}×${group.count}`).join(' + ')
}

export function createGameState(
  levelIndex: number,
  carryScore = 0,
  speedMultiplier: GameSpeed = 1
): GameState {
  const safeIndex = Math.max(0, Math.min(levelIndex, LEVELS.length - 1))
  return {
    levelIndex: safeIndex,
    phase: 'playing',
    simTime: 0,
    speedMultiplier,
    gold: INITIAL_GOLD,
    lives: INITIAL_LIVES,
    carryScore,
    levelScore: 0,
    killScore: 0,
    victoryBonus: 0,
    currentWave: 0,
    lastWaveStartTime: -Infinity,
    waveRemainingCounts: {},
    spawnQueue: [],
    enemies: [],
    towers: [],
    effects: [],
    nextEnemyId: 1,
    nextTowerId: 1,
    nextEffectId: 1,
  }
}

export function isWaveInProgress(state: GameState): boolean {
  return state.enemies.length > 0 || state.spawnQueue.length > 0
}

export function canStartStandardWave(state: GameState): boolean {
  const level = LEVELS[state.levelIndex]
  if (!level || state.phase !== 'playing') return false
  if (state.currentWave >= level.waves.length) return false
  return !isWaveInProgress(state)
}

export function canTriggerEarlyWave(state: GameState): boolean {
  const level = LEVELS[state.levelIndex]
  if (!level || state.phase !== 'playing') return false
  if (state.currentWave <= 0 || state.currentWave >= level.waves.length) return false
  if (!isWaveInProgress(state)) return false
  return (
    state.spawnQueue.length === 0 ||
    state.simTime - state.lastWaveStartTime >= EARLY_WAVE_MIN_ELAPSED_SEC
  )
}

export function startNextWave(state: GameState): { started: boolean; earlyBonus: number } {
  const level = LEVELS[state.levelIndex]
  if (!level || state.phase !== 'playing') return { started: false, earlyBonus: 0 }
  if (state.currentWave >= level.waves.length) return { started: false, earlyBonus: 0 }

  const standardReady = canStartStandardWave(state)
  const earlyReady = !standardReady && canTriggerEarlyWave(state)
  if (!standardReady && !earlyReady) {
    return { started: false, earlyBonus: 0 }
  }

  const waveIndex = state.currentWave
  const waveGroups = level.waves[waveIndex]
  let earlyBonus = 0

  if (earlyReady) {
    earlyBonus = EARLY_WAVE_BONUS
    state.gold += earlyBonus
    const startPos = level.path[0]
    if (startPos) {
      state.effects.push({
        id: state.nextEffectId++,
        kind: 'floating_text',
        position: { x: startPos.x, y: Math.max(0.4, startPos.y - 0.35) },
        text: `+${earlyBonus} 提前开波`,
        color: '#fbbf24',
        createdAt: state.simTime,
        duration: 1.15,
      })
    }
  }

  let cursor = state.simTime + FIRST_SPAWN_DELAY_SEC
  let waveCount = 0
  for (const group of waveGroups) {
    const intervalSec = group.intervalMs / 1000
    for (let i = 0; i < group.count; i++) {
      state.spawnQueue.push({
        spawnAt: cursor,
        enemyType: group.type,
        waveIndex,
      })
      cursor += intervalSec
      waveCount += 1
    }
  }

  state.spawnQueue.sort((a, b) => a.spawnAt - b.spawnAt)
  state.waveRemainingCounts[waveIndex] = waveCount
  state.currentWave = waveIndex + 1
  state.lastWaveStartTime = state.simTime

  return { started: true, earlyBonus }
}

export function validateTowerPlacement(
  state: GameState,
  x: number,
  y: number,
  towerType: TowerType,
  pathSet?: Set<string>
): PlacementResult {
  if (x < 0 || x >= GRID_WIDTH || y < 0 || y >= GRID_HEIGHT) {
    return { ok: false, reason: 'out_of_bounds' }
  }
  const level = LEVELS[state.levelIndex]
  if (!level) return { ok: false, reason: 'out_of_bounds' }

  const start = level.path[0]
  const end = level.path[level.path.length - 1]
  if (start && start.x === x && start.y === y) {
    return { ok: false, reason: 'start' }
  }
  if (end && end.x === x && end.y === y) {
    return { ok: false, reason: 'end' }
  }

  const key = cellKey(x, y)
  const isPath = pathSet ? pathSet.has(key) : level.path.some((p) => p.x === x && p.y === y)
  if (isPath) {
    return { ok: false, reason: 'path' }
  }

  if (state.towers.some((t) => t.position.x === x && t.position.y === y)) {
    return { ok: false, reason: 'tower' }
  }

  const cfg = TOWER_CONFIGS[towerType]
  if (state.gold < cfg.baseCost) {
    return { ok: false, reason: 'gold', requiredGold: cfg.baseCost }
  }

  return { ok: true }
}

export function buildTowerAt(
  state: GameState,
  x: number,
  y: number,
  towerType: TowerType,
  pathSet?: Set<string>
): PlacementResult {
  if (state.phase === 'won' || state.phase === 'lost') {
    return { ok: false, reason: 'out_of_bounds' }
  }
  const check = validateTowerPlacement(state, x, y, towerType, pathSet)
  if (!check.ok) return check

  const cfg = TOWER_CONFIGS[towerType]
  const stats = getTowerStatsForLevel(towerType, 1)
  const tower: Tower = {
    id: state.nextTowerId++,
    type: towerType,
    level: 1,
    position: { x, y },
    damage: stats.damage,
    range: stats.range,
    fireInterval: stats.fireInterval,
    lastFire: -Infinity,
    totalInvested: cfg.baseCost,
    aimAngle: 0,
    lastShotAt: -Infinity,
  }

  state.gold -= cfg.baseCost
  state.towers.push(tower)
  return { ok: true, tower }
}

export function upgradeTowerById(
  state: GameState,
  towerId: number
): { ok: boolean; reason?: 'not_found' | 'max_level' | 'gold'; cost?: number; tower?: Tower } {
  if (state.phase === 'won' || state.phase === 'lost') {
    return { ok: false, reason: 'not_found' }
  }
  const tower = state.towers.find((t) => t.id === towerId)
  if (!tower) return { ok: false, reason: 'not_found' }

  const cost = getUpgradeCost(tower.type, tower.level)
  if (cost === null) return { ok: false, reason: 'max_level' }
  if (state.gold < cost) return { ok: false, reason: 'gold', cost }

  const nextLevel = (tower.level + 1) as TowerLevel
  const nextStats = getTowerStatsForLevel(tower.type, nextLevel)

  state.gold -= cost
  tower.level = nextLevel
  tower.damage = nextStats.damage
  tower.range = nextStats.range
  tower.fireInterval = nextStats.fireInterval
  tower.totalInvested += cost

  state.effects.push({
    id: state.nextEffectId++,
    kind: 'floating_text',
    position: { x: tower.position.x, y: tower.position.y - 0.35 },
    text: `Lv.${nextLevel}`,
    color: '#38bdf8',
    createdAt: state.simTime,
    duration: 0.9,
  })

  return { ok: true, cost, tower }
}

export function sellTowerById(
  state: GameState,
  towerId: number
): { ok: boolean; refund: number; tower?: Tower } {
  if (state.phase === 'won' || state.phase === 'lost') {
    return { ok: false, refund: 0 }
  }
  const idx = state.towers.findIndex((t) => t.id === towerId)
  if (idx === -1) return { ok: false, refund: 0 }

  const [removed] = state.towers.splice(idx, 1)
  const refund = getSellRefund(removed.totalInvested)
  state.gold += refund

  state.effects.push({
    id: state.nextEffectId++,
    kind: 'floating_text',
    position: { x: removed.position.x, y: removed.position.y - 0.25 },
    text: `+${refund}`,
    color: '#fbbf24',
    createdAt: state.simTime,
    duration: 0.9,
  })

  return { ok: true, refund, tower: removed }
}

function handleWaveEnemyResolved(
  state: GameState,
  waveIndex: number,
  bonusPosition: Position
): void {
  const prev = state.waveRemainingCounts[waveIndex]
  if (prev === undefined) return
  const next = prev - 1
  if (next <= 0) {
    delete state.waveRemainingCounts[waveIndex]
    if (state.lives > 0) {
      state.gold += WAVE_CLEAR_BONUS
      state.effects.push({
        id: state.nextEffectId++,
        kind: 'floating_text',
        position: { x: bonusPosition.x, y: Math.max(0.5, bonusPosition.y - 0.45) },
        text: `+${WAVE_CLEAR_BONUS} 波次奖励`,
        color: '#34d399',
        createdAt: state.simTime,
        duration: 1.25,
      })
    }
  } else {
    state.waveRemainingCounts[waveIndex] = next
  }
}

export interface StepResult {
  phaseChanged: boolean
  previousPhase: GamePhase
  currentPhase: GamePhase
}

/**
 * Advances combat simulation atomically by `dtSec` (already multiplied by game speed).
 * Pure, deterministic, and safe under React StrictMode and any display refresh rate.
 */
export function stepSimulation(state: GameState, dtSec: number): StepResult {
  const previousPhase = state.phase
  if (state.phase !== 'playing' || dtSec <= 0) {
    return { phaseChanged: false, previousPhase, currentPhase: state.phase }
  }

  const level = LEVELS[state.levelIndex]
  if (!level) {
    return { phaseChanged: false, previousPhase, currentPhase: state.phase }
  }

  state.simTime += dtSec
  const maxDist = level.path.length - 1
  const startPos = level.path[0]
  const endPos = level.path[maxDist]

  // 1. Spawn enemies due at or before simTime
  while (state.spawnQueue.length > 0 && state.spawnQueue[0].spawnAt <= state.simTime) {
    const entry = state.spawnQueue.shift()!
    const cfg = ENEMY_CONFIGS[entry.enemyType]
    state.enemies.push({
      id: state.nextEnemyId++,
      type: entry.enemyType,
      waveIndex: entry.waveIndex,
      hp: cfg.hp,
      maxHp: cfg.hp,
      distanceTraveled: 0,
      position: { x: startPos.x, y: startPos.y },
      speed: cfg.speed,
      reward: cfg.reward,
      score: cfg.score,
      slowFactor: 1,
      slowUntil: -Infinity,
    })
  }

  // 2. Move alive enemies along 1D path mileage
  const survivors: Enemy[] = []
  for (const enemy of state.enemies) {
    if (enemy.hp <= 0) continue

    const isSlowed = enemy.slowUntil > state.simTime
    const speedMultiplier = isSlowed ? enemy.slowFactor : 1
    if (!isSlowed) {
      enemy.slowFactor = 1
    }

    enemy.distanceTraveled += enemy.speed * speedMultiplier * dtSec

    if (enemy.distanceTraveled >= maxDist) {
      state.lives = Math.max(0, state.lives - 1)
      state.effects.push({
        id: state.nextEffectId++,
        kind: 'floating_text',
        position: { x: endPos.x, y: Math.max(0.5, endPos.y - 0.3) },
        text: '-1 生命',
        color: '#f87171',
        createdAt: state.simTime,
        duration: 1.0,
      })

      if (state.lives <= 0) {
        state.phase = 'lost'
        // Drop remaining wave bonus credit on defeat
        delete state.waveRemainingCounts[enemy.waveIndex]
        break
      }

      handleWaveEnemyResolved(state, enemy.waveIndex, endPos)
      continue
    }

    enemy.position = samplePathPosition(level.path, enemy.distanceTraveled)
    survivors.push(enemy)
  }

  state.enemies = survivors

  if (state.phase !== 'playing') {
    return {
      phaseChanged: state.phase !== previousPhase,
      previousPhase,
      currentPhase: state.phase,
    }
  }

  // 3. Tower targeting (First: largest distanceTraveled) & synchronous combat resolution
  for (const tower of state.towers) {
    if (state.simTime - tower.lastFire < tower.fireInterval) continue

    let bestTarget: Enemy | null = null
    for (const enemy of state.enemies) {
      if (enemy.hp <= 0) continue
      const dx = enemy.position.x - tower.position.x
      const dy = enemy.position.y - tower.position.y
      const dist = Math.hypot(dx, dy)
      if (dist > tower.range) continue

      if (
        bestTarget === null ||
        enemy.distanceTraveled > bestTarget.distanceTraveled ||
        (enemy.distanceTraveled === bestTarget.distanceTraveled && enemy.id < bestTarget.id)
      ) {
        bestTarget = enemy
      }
    }

    // Never enter cooldown when no valid target is in range (fixes dry-fire CD bug)
    if (!bestTarget) continue

    tower.lastFire = state.simTime
    tower.lastShotAt = state.simTime
    tower.aimAngle = Math.atan2(
      bestTarget.position.y - tower.position.y,
      bestTarget.position.x - tower.position.x
    )

    bestTarget.hp -= tower.damage

    if (tower.type === 'frost') {
      bestTarget.slowFactor = Math.min(bestTarget.slowFactor, FROST_SLOW_FACTOR)
      bestTarget.slowUntil = Math.max(bestTarget.slowUntil, state.simTime + FROST_SLOW_DURATION_SEC)
      state.effects.push({
        id: state.nextEffectId++,
        kind: 'frost_ring',
        position: { x: bestTarget.position.x, y: bestTarget.position.y },
        radius: 0.65,
        createdAt: state.simTime,
        duration: 0.28,
      })
    }

    state.effects.push({
      id: state.nextEffectId++,
      kind: 'shot',
      towerType: tower.type,
      from: { x: tower.position.x, y: tower.position.y },
      to: { x: bestTarget.position.x, y: bestTarget.position.y },
      createdAt: state.simTime,
      duration: tower.type === 'sniper' ? 0.2 : 0.12,
    })

    // Immediately process kill so no subsequent tower in the same frame double-kills or double-rewards
    if (bestTarget.hp <= 0) {
      state.gold += bestTarget.reward
      state.killScore += bestTarget.score
      state.levelScore += bestTarget.score
      state.effects.push({
        id: state.nextEffectId++,
        kind: 'floating_text',
        position: { x: bestTarget.position.x, y: Math.max(0.4, bestTarget.position.y - 0.2) },
        text: `+${bestTarget.reward}`,
        color: '#fde047',
        createdAt: state.simTime,
        duration: 0.7,
      })
      handleWaveEnemyResolved(state, bestTarget.waveIndex, bestTarget.position)
    }
  }

  // Remove enemies killed during this frame
  if (state.enemies.some((e) => e.hp <= 0)) {
    state.enemies = state.enemies.filter((e) => e.hp > 0)
  }

  // 4. Prune expired visual effects
  if (state.effects.length > 0) {
    state.effects = state.effects.filter((fx) => state.simTime - fx.createdAt < fx.duration)
  }

  // 5. Check level victory
  if (
    state.currentWave >= level.waves.length &&
    state.spawnQueue.length === 0 &&
    state.enemies.length === 0 &&
    state.lives > 0
  ) {
    const bonus = calculateVictoryBonus(state.lives, state.gold)
    state.victoryBonus = bonus
    state.levelScore += bonus
    state.phase = 'won'
  }

  return {
    phaseChanged: state.phase !== previousPhase,
    previousPhase,
    currentPhase: state.phase,
  }
}
