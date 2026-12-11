export const GRID_ROWS = 8
export const GRID_COLS = 10
export const TOTAL_TILES = GRID_ROWS * GRID_COLS
export const TOTAL_PAIRS = TOTAL_TILES / 2
export const MAX_LEVEL = 3

export type Match3Level = 1 | 2 | 3

export type Match3Status = 'ready' | 'playing' | 'paused' | 'level_cleared' | 'won' | 'lost'

export type GridDirection = 'up' | 'down' | 'left' | 'right'

export interface GridPoint {
  row: number
  col: number
}

export interface SvgPoint {
  x: number
  y: number
}

export interface Match3TileMeta {
  type: string
  symbol: string
  label: string
}

export interface Match3Tile {
  id: number
  row: number
  col: number
  type: string
  symbol: string
  label: string
  isMatched: boolean
}

export type Match3Grid = readonly (Match3Tile | null)[][]

export interface ConnectPathResult {
  points: GridPoint[]
  turns: 0 | 1 | 2
  manhattanLength: number
}

export interface ValidPairResult {
  tileA: Match3Tile
  tileB: Match3Tile
  path: ConnectPathResult
}

export interface ActivePathEffect {
  id: number
  path: GridPoint[]
  turns: 0 | 1 | 2
  pointsEarned: number
  combo: number
}

export interface AutoShuffleNotice {
  id: number
  message: string
}

export interface Match3LevelConfig {
  level: Match3Level
  label: string
  typeCount: number
  timeLimitSec: number
}

export const MATCH3_CONFIG = {
  timeLimitSec: 150,
  timeLimitMs: 150_000,
  matchTimeBonusMs: 1_500,
  urgentTimeThresholdMs: 20_000,
  comboWindowMs: 3_200,
  maxCombo: 5,
  baseMatchScore: 100,
  turnBonusByTurns: {
    0: 0,
    1: 10,
    2: 25,
  } as const,
  clearTimeBonusPerSec: 20,
  clearLevelBonusBase: 500,
  maxHintsPerLevel: 3,
  hintCooldownMs: 3_000,
  hintScoreCost: 50,
  hintDisplayMs: 2_400,
  maxShufflesPerLevel: 2,
  shuffleCooldownMs: 5_000,
  shuffleScoreCost: 80,
  effectDurationMs: 220,
  toastDurationMs: 2_200,
  svgViewBoxWidth: GRID_COLS + 1,
  svgViewBoxHeight: GRID_ROWS + 1,
} as const

export const LEVEL_CONFIGS: Record<Match3Level, Match3LevelConfig> = {
  1: { level: 1, label: '第 1 关', typeCount: 10, timeLimitSec: MATCH3_CONFIG.timeLimitSec },
  2: { level: 2, label: '第 2 关', typeCount: 12, timeLimitSec: MATCH3_CONFIG.timeLimitSec },
  3: { level: 3, label: '第 3 关', typeCount: 14, timeLimitSec: MATCH3_CONFIG.timeLimitSec },
}

export const MATCH3_TILE_TYPES: readonly Match3TileMeta[] = [
  { type: 'apple', symbol: '🍎', label: '红苹果' },
  { type: 'orange', symbol: '🍊', label: '甜橙' },
  { type: 'lemon', symbol: '🍋', label: '柠檬' },
  { type: 'grape', symbol: '🍇', label: '葡萄' },
  { type: 'strawberry', symbol: '🍓', label: '草莓' },
  { type: 'cherry', symbol: '🍒', label: '樱桃' },
  { type: 'peach', symbol: '🍑', label: '水蜜桃' },
  { type: 'watermelon', symbol: '🍉', label: '西瓜' },
  { type: 'banana', symbol: '🍌', label: '香蕉' },
  { type: 'kiwi', symbol: '🥝', label: '猕猴桃' },
  { type: 'pineapple', symbol: '🍍', label: '菠萝' },
  { type: 'blueberry', symbol: '🫐', label: '蓝莓' },
  { type: 'mango', symbol: '🥭', label: '芒果' },
  { type: 'coconut', symbol: '🥥', label: '椰子' },
]

export const AUTO_SHUFFLE_MESSAGE = '无路可走，已自动重排'

export interface Match3GameState {
  roundId: number
  level: Match3Level
  status: Match3Status
  tiles: Match3Tile[]
  selectedId: number | null
  matchedPairs: number
  score: number
  sessionPeakScore: number
  levelClearBonus: number
  combo: number
  maxCombo: number
  remainingTimeMs: number
  activePlayMs: number
  lastMatchPlayMs: number | null
  hintsLeft: number
  hintCooldownMs: number
  hintPair: readonly [number, number] | null
  hintPath: GridPoint[] | null
  hintSequence: number
  shufflesLeft: number
  shuffleCooldownMs: number
  activeEffects: ActivePathEffect[]
  nextEffectId: number
  autoShuffleCount: number
  autoShuffleNotice: AutoShuffleNotice | null
  nextToastId: number
}

export type Match3GameAction =
  | { type: 'START_GAME' }
  | { type: 'SELECT_TILE'; tileId: number; rng?: () => number }
  | { type: 'TICK'; roundId: number; deltaMs: number }
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  | { type: 'TOGGLE_PAUSE' }
  | { type: 'USE_HINT' }
  | { type: 'CLEAR_HINT'; roundId: number; hintSequence?: number }
  | { type: 'USE_SHUFFLE'; rng?: () => number }
  | { type: 'REMOVE_EFFECT'; roundId: number; effectId: number }
  | { type: 'CLEAR_TOAST'; roundId: number; toastId?: number }
  | { type: 'NEXT_LEVEL'; rng?: () => number }
  | { type: 'RESTART'; rng?: () => number }

/**
 * Standard unbiased Fisher-Yates shuffle returning a new array.
 */
export function shuffleFisherYates<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i -= 1) {
    const raw = rng()
    const normalized = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999999999) : 0
    const j = Math.floor(normalized * (i + 1))
    const temp = result[i]
    result[i] = result[j]
    result[j] = temp
  }
  return result
}

/**
 * Builds an O(1) 2D lookup grid from a flat tile array.
 */
export function buildGrid(
  tiles: readonly Match3Tile[],
  rows = GRID_ROWS,
  cols = GRID_COLS
): (Match3Tile | null)[][] {
  const grid: (Match3Tile | null)[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => null)
  )
  for (const tile of tiles) {
    if (tile.row >= 0 && tile.row < rows && tile.col >= 0 && tile.col < cols) {
      grid[tile.row][tile.col] = tile.isMatched ? null : tile
    }
  }
  return grid
}

function isCellEmpty(
  grid: Match3Grid,
  rows: number,
  cols: number,
  row: number,
  col: number
): boolean {
  // Virtual 1-cell outer runway is always passable
  if (row < 0 || row >= rows || col < 0 || col >= cols) {
    return true
  }
  const cell = grid[row]?.[col] ?? null
  return cell === null || cell.isMatched
}

function isStraightSegmentClear(
  grid: Match3Grid,
  rows: number,
  cols: number,
  r1: number,
  c1: number,
  r2: number,
  c2: number
): boolean {
  if (r1 === r2) {
    const minC = Math.min(c1, c2)
    const maxC = Math.max(c1, c2)
    for (let c = minC + 1; c < maxC; c += 1) {
      if (!isCellEmpty(grid, rows, cols, r1, c)) {
        return false
      }
    }
    return true
  }
  if (c1 === c2) {
    const minR = Math.min(r1, r2)
    const maxR = Math.max(r1, r2)
    for (let r = minR + 1; r < maxR; r += 1) {
      if (!isCellEmpty(grid, rows, cols, r, c1)) {
        return false
      }
    }
    return true
  }
  return false
}

function countOuterPoints(points: readonly GridPoint[], rows: number, cols: number): number {
  let count = 0
  for (const p of points) {
    if (p.row < 0 || p.row >= rows || p.col < 0 || p.col >= cols) {
      count += 1
    }
  }
  return count
}

/**
 * Geometric O(R + C) <= 2-turn pathfinder between two board positions,
 * ignoring tile type equality (used by both findConnectPath and deterministic deadlock recovery).
 */
export function findConnectPathBetweenPositions(
  grid: Match3Grid,
  a: GridPoint,
  b: GridPoint,
  rows = grid.length,
  cols = grid[0]?.length ?? 0
): ConnectPathResult | null {
  if (rows <= 0 || cols <= 0) return null
  if (a.row < 0 || a.row >= rows || a.col < 0 || a.col >= cols) return null
  if (b.row < 0 || b.row >= rows || b.col < 0 || b.col >= cols) return null
  if (a.row === b.row && a.col === b.col) return null

  const r1 = a.row
  const c1 = a.col
  const r2 = b.row
  const c2 = b.col
  const start: GridPoint = { row: r1, col: c1 }
  const end: GridPoint = { row: r2, col: c2 }

  // 0 turns (1 straight segment)
  if ((r1 === r2 || c1 === c2) && isStraightSegmentClear(grid, rows, cols, r1, c1, r2, c2)) {
    return {
      points: [start, end],
      turns: 0,
      manhattanLength: Math.abs(r1 - r2) + Math.abs(c1 - c2),
    }
  }

  // 1 turn (2 segments L-shape)
  if (r1 !== r2 && c1 !== c2) {
    const manhattanLength = Math.abs(r1 - r2) + Math.abs(c1 - c2)
    if (
      isCellEmpty(grid, rows, cols, r1, c2) &&
      isStraightSegmentClear(grid, rows, cols, r1, c1, r1, c2) &&
      isStraightSegmentClear(grid, rows, cols, r1, c2, r2, c2)
    ) {
      return {
        points: [start, { row: r1, col: c2 }, end],
        turns: 1,
        manhattanLength,
      }
    }
    if (
      isCellEmpty(grid, rows, cols, r2, c1) &&
      isStraightSegmentClear(grid, rows, cols, r1, c1, r2, c1) &&
      isStraightSegmentClear(grid, rows, cols, r2, c1, r2, c2)
    ) {
      return {
        points: [start, { row: r2, col: c1 }, end],
        turns: 1,
        manhattanLength,
      }
    }
  }

  // 2 turns (3 segments Z/U-shape), strictly minimizing Manhattan path length
  let best: ConnectPathResult | null = null
  let bestOuterCount = Number.POSITIVE_INFINITY

  const considerCandidate = (points: GridPoint[], manhattanLength: number) => {
    const outerCount = countOuterPoints(points, rows, cols)
    if (
      best === null ||
      manhattanLength < best.manhattanLength ||
      (manhattanLength === best.manhattanLength && outerCount < bestOuterCount)
    ) {
      best = {
        points,
        turns: 2,
        manhattanLength,
      }
      bestOuterCount = outerCount
    }
  }

  // Horizontal bridge rows r in [-1, rows]
  if (c1 !== c2) {
    for (let r = -1; r <= rows; r += 1) {
      if (r === r1 || r === r2) continue
      if (!isCellEmpty(grid, rows, cols, r, c1) || !isCellEmpty(grid, rows, cols, r, c2)) {
        continue
      }
      if (
        isStraightSegmentClear(grid, rows, cols, r1, c1, r, c1) &&
        isStraightSegmentClear(grid, rows, cols, r, c1, r, c2) &&
        isStraightSegmentClear(grid, rows, cols, r, c2, r2, c2)
      ) {
        const manhattanLength = Math.abs(r - r1) + Math.abs(c2 - c1) + Math.abs(r2 - r)
        considerCandidate([start, { row: r, col: c1 }, { row: r, col: c2 }, end], manhattanLength)
      }
    }
  }

  // Vertical bridge columns c in [-1, cols]
  if (r1 !== r2) {
    for (let c = -1; c <= cols; c += 1) {
      if (c === c1 || c === c2) continue
      if (!isCellEmpty(grid, rows, cols, r1, c) || !isCellEmpty(grid, rows, cols, r2, c)) {
        continue
      }
      if (
        isStraightSegmentClear(grid, rows, cols, r1, c1, r1, c) &&
        isStraightSegmentClear(grid, rows, cols, r1, c, r2, c) &&
        isStraightSegmentClear(grid, rows, cols, r2, c, r2, c2)
      ) {
        const manhattanLength = Math.abs(c - c1) + Math.abs(r2 - r1) + Math.abs(c2 - c)
        considerCandidate([start, { row: r1, col: c }, { row: r2, col: c }, end], manhattanLength)
      }
    }
  }

  return best
}

/**
 * Standard Match3 <= 2-turn pathfinder with 1-cell virtual outer runway.
 * Returns null if tiles differ in type, are matched, identical, or require >= 3 turns.
 */
export function findConnectPath(
  grid: Match3Grid,
  a: Match3Tile,
  b: Match3Tile,
  rows = grid.length,
  cols = grid[0]?.length ?? 0
): ConnectPathResult | null {
  if (a.isMatched || b.isMatched) return null
  if (a.type !== b.type) return null
  if (a.row === b.row && a.col === b.col) return null
  return findConnectPathBetweenPositions(grid, a, b, rows, cols)
}

/**
 * Finds any currently connectable matching pair on the board, or null if deadlocked.
 */
export function findAnyValidPair(
  tiles: readonly Match3Tile[],
  rows = GRID_ROWS,
  cols = GRID_COLS
): ValidPairResult | null {
  const grid = buildGrid(tiles, rows, cols)
  const byType = new Map<string, Match3Tile[]>()

  for (const tile of tiles) {
    if (tile.isMatched) continue
    const group = byType.get(tile.type)
    if (group) {
      group.push(tile)
    } else {
      byType.set(tile.type, [tile])
    }
  }

  for (const group of byType.values()) {
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        const path = findConnectPath(grid, group[i], group[j], rows, cols)
        if (path) {
          return {
            tileA: group[i],
            tileB: group[j],
            path,
          }
        }
      }
    }
  }

  return null
}

function applyPayloadsToUnmatched(
  tiles: readonly Match3Tile[],
  unmatchedIndices: readonly number[],
  payloads: readonly Match3TileMeta[]
): Match3Tile[] {
  const next = tiles.map((tile) => ({ ...tile }))
  for (let i = 0; i < unmatchedIndices.length; i += 1) {
    const idx = unmatchedIndices[i]
    const meta = payloads[i]
    next[idx] = {
      ...next[idx],
      type: meta.type,
      symbol: meta.symbol,
      label: meta.label,
    }
  }
  return next
}

/**
 * Deterministic finite-step deadlock breaker:
 * For any 2k (k >= 1) unmatched cells on a finite grid, at least one pair of unmatched positions
 * is geometrically connectable within <= 2 turns. We swap one tile payload to place matching types
 * onto that connectable pair while preserving the exact matched/unmatched cell topology.
 */
function guaranteeSolvableByDeterministicSwap(
  tiles: readonly Match3Tile[],
  rows: number,
  cols: number
): Match3Tile[] {
  const unmatched = tiles.filter((tile) => !tile.isMatched)
  if (unmatched.length < 2) {
    return tiles.map((tile) => ({ ...tile }))
  }

  const grid = buildGrid(tiles, rows, cols)
  for (let i = 0; i < unmatched.length; i += 1) {
    const tileU = unmatched[i]
    for (let j = i + 1; j < unmatched.length; j += 1) {
      const tileV = unmatched[j]
      const geometricPath = findConnectPathBetweenPositions(grid, tileU, tileV, rows, cols)
      if (!geometricPath) continue

      if (tileU.type === tileV.type) {
        return tiles.map((tile) => ({ ...tile }))
      }

      // Find a partner tileW with the same type as tileU and swap payloads between tileV and tileW
      const tileW = unmatched.find(
        (candidate) => candidate.id !== tileU.id && candidate.type === tileU.type
      )
      if (!tileW) continue

      const next = tiles.map((tile) => ({ ...tile }))
      const idxV = next.findIndex((t) => t.id === tileV.id)
      const idxW = next.findIndex((t) => t.id === tileW.id)
      if (idxV >= 0 && idxW >= 0) {
        const metaV: Match3TileMeta = {
          type: next[idxV].type,
          symbol: next[idxV].symbol,
          label: next[idxV].label,
        }
        const metaW: Match3TileMeta = {
          type: next[idxW].type,
          symbol: next[idxW].symbol,
          label: next[idxW].label,
        }
        next[idxV] = { ...next[idxV], ...metaW }
        next[idxW] = { ...next[idxW], ...metaV }
        return next
      }
    }
  }

  return tiles.map((tile) => ({ ...tile }))
}

/**
 * Shuffles only the unmatched tiles' type payloads in-place (preserving matched/unmatched
 * spatial coordinates) and guarantees the resulting board has at least one valid <= 2-turn pair.
 */
export function shuffleUnmatchedTiles(
  tiles: readonly Match3Tile[],
  rng: () => number = Math.random,
  rows = GRID_ROWS,
  cols = GRID_COLS,
  maxRandomAttempts = 30
): Match3Tile[] {
  const unmatchedIndices: number[] = []
  const payloads: Match3TileMeta[] = []

  for (let i = 0; i < tiles.length; i += 1) {
    const tile = tiles[i]
    if (!tile.isMatched) {
      unmatchedIndices.push(i)
      payloads.push({ type: tile.type, symbol: tile.symbol, label: tile.label })
    }
  }

  if (unmatchedIndices.length < 2) {
    return tiles.map((tile) => ({ ...tile }))
  }

  let candidate: Match3Tile[] = tiles.map((tile) => ({ ...tile }))
  const attempts = Math.max(1, maxRandomAttempts)
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const shuffledPayloads = shuffleFisherYates(payloads, rng)
    candidate = applyPayloadsToUnmatched(tiles, unmatchedIndices, shuffledPayloads)
    if (findAnyValidPair(candidate, rows, cols) !== null) {
      return candidate
    }
  }

  return guaranteeSolvableByDeterministicSwap(candidate, rows, cols)
}

/**
 * Checks whether the board currently has a valid pair; if deadlocked, performs
 * an automatic guaranteed-solvable Fisher-Yates shuffle preserving spatial topology.
 */
export function ensureSolvableTiles(
  tiles: readonly Match3Tile[],
  rng: () => number = Math.random,
  rows = GRID_ROWS,
  cols = GRID_COLS
): { tiles: Match3Tile[]; didAutoShuffle: boolean } {
  const hasUnmatched = tiles.some((tile) => !tile.isMatched)
  if (!hasUnmatched) {
    return { tiles: [...tiles], didAutoShuffle: false }
  }

  if (findAnyValidPair(tiles, rows, cols) !== null) {
    return { tiles: [...tiles], didAutoShuffle: false }
  }

  return {
    tiles: shuffleUnmatchedTiles(tiles, rng, rows, cols),
    didAutoShuffle: true,
  }
}

/**
 * Generates an 8x10 (40 pairs) board for the specified level, guaranteed solvable at start.
 */
export function createLevelTiles(
  level: Match3Level,
  rng: () => number = Math.random
): Match3Tile[] {
  const { typeCount } = LEVEL_CONFIGS[level]
  const chosenTypes = MATCH3_TILE_TYPES.slice(0, typeCount)

  const pool: Match3TileMeta[] = []
  for (let i = 0; i < TOTAL_PAIRS; i += 1) {
    const meta = chosenTypes[i % chosenTypes.length]
    pool.push(meta, meta)
  }

  const shuffledPool = shuffleFisherYates(pool, rng)
  const tiles: Match3Tile[] = []
  for (let row = 0; row < GRID_ROWS; row += 1) {
    for (let col = 0; col < GRID_COLS; col += 1) {
      const id = row * GRID_COLS + col
      const meta = shuffledPool[id]
      tiles.push({
        id,
        row,
        col,
        type: meta.type,
        symbol: meta.symbol,
        label: meta.label,
        isMatched: false,
      })
    }
  }

  return ensureSolvableTiles(tiles, rng, GRID_ROWS, GRID_COLS).tiles
}

export function computeMatchScore(combo: number, turns: 0 | 1 | 2): number {
  const clampedCombo = Math.min(MATCH3_CONFIG.maxCombo, Math.max(1, Math.floor(combo)))
  const turnBonus = MATCH3_CONFIG.turnBonusByTurns[turns]
  return MATCH3_CONFIG.baseMatchScore * clampedCombo + turnBonus
}

export function computeLevelClearBonus(remainingTimeMs: number, level: Match3Level): number {
  const remainingSeconds = Math.max(0, remainingTimeMs) / 1000
  return (
    Math.round(remainingSeconds * MATCH3_CONFIG.clearTimeBonusPerSec) +
    MATCH3_CONFIG.clearLevelBonusBase * level
  )
}

/**
 * Converts a logical grid coordinate (including virtual outer runway -1 and rows/cols)
 * into the normalized SVG viewBox="0 0 11 9" coordinate space.
 * Interior cell (r, c) maps to (c + 1, r + 1); outer runway maps to 0.25 / (dim + 0.75).
 */
export function gridPointToSvgPoint(
  point: GridPoint,
  rows = GRID_ROWS,
  cols = GRID_COLS
): SvgPoint {
  let x: number
  if (point.col < 0) {
    x = 0.25
  } else if (point.col >= cols) {
    x = cols + 0.75
  } else {
    x = point.col + 1
  }

  let y: number
  if (point.row < 0) {
    y = 0.25
  } else if (point.row >= rows) {
    y = rows + 0.75
  } else {
    y = point.row + 1
  }

  return { x, y }
}

export function pathToSvgPointsAttr(
  path: readonly GridPoint[],
  rows = GRID_ROWS,
  cols = GRID_COLS
): string {
  return path
    .map((pt) => {
      const svgPt = gridPointToSvgPoint(pt, rows, cols)
      return `${svgPt.x},${svgPt.y}`
    })
    .join(' ')
}

/**
 * Formats remaining milliseconds cleanly as MM:SS.d (tenths of a second).
 */
export function formatCountdown(remainingTimeMs: number): string {
  const clampedMs = Math.max(0, remainingTimeMs)
  const totalTenths = Math.ceil(clampedMs / 100)
  const tenths = totalTenths % 10
  const totalSeconds = Math.floor(totalTenths / 10)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${tenths}`
}

/**
 * Finds the next focusable (unmatched) tile index when navigating the 8x10 grid with arrow keys.
 */
export function findNextFocusableTileIndex(
  tiles: readonly Match3Tile[],
  currentIndex: number,
  direction: GridDirection,
  rows = GRID_ROWS,
  cols = GRID_COLS
): number | null {
  if (tiles.length === 0 || cols <= 0 || rows <= 0) return null

  const safeCurrent = currentIndex >= 0 && currentIndex < tiles.length ? currentIndex : 0
  const startRow = Math.floor(safeCurrent / cols)
  const startCol = safeCurrent % cols

  const deltaMap: Record<GridDirection, [number, number]> = {
    up: [-1, 0],
    down: [1, 0],
    left: [0, -1],
    right: [0, 1],
  }
  const [dr, dc] = deltaMap[direction]

  // 1. Walk along the requested direction skipping matched tiles
  let r = startRow + dr
  let c = startCol + dc
  while (r >= 0 && r < rows && c >= 0 && c < cols) {
    const idx = r * cols + c
    if (idx < tiles.length && !tiles[idx].isMatched) {
      return idx
    }
    r += dr
    c += dc
  }

  // 2. Nearest unmatched tile in the requested directional half-plane
  let bestHalfPlaneIdx: number | null = null
  let bestHalfPlaneScore = Number.POSITIVE_INFINITY

  for (let idx = 0; idx < tiles.length; idx += 1) {
    if (idx === safeCurrent || tiles[idx].isMatched) continue
    const candRow = Math.floor(idx / cols)
    const candCol = idx % cols
    const primaryDelta = (candRow - startRow) * dr + (candCol - startCol) * dc
    if (primaryDelta <= 0) continue

    const crossDelta = dr !== 0 ? Math.abs(candCol - startCol) : Math.abs(candRow - startRow)
    const score = (primaryDelta + crossDelta) * 100 + crossDelta * 10 + idx * 0.001
    if (score < bestHalfPlaneScore) {
      bestHalfPlaneScore = score
      bestHalfPlaneIdx = idx
    }
  }

  if (bestHalfPlaneIdx !== null) {
    return bestHalfPlaneIdx
  }

  // 3. Fallback: nearest unmatched tile anywhere on the board
  let bestFallbackIdx: number | null = null
  let bestFallbackScore = Number.POSITIVE_INFINITY

  for (let idx = 0; idx < tiles.length; idx += 1) {
    if (idx === safeCurrent || tiles[idx].isMatched) continue
    const candRow = Math.floor(idx / cols)
    const candCol = idx % cols
    const manhattan = Math.abs(candRow - startRow) + Math.abs(candCol - startCol)
    const score = manhattan * 100 + idx * 0.001
    if (score < bestFallbackScore) {
      bestFallbackScore = score
      bestFallbackIdx = idx
    }
  }

  return bestFallbackIdx
}

function buildLevelState(params: {
  roundId: number
  level: Match3Level
  status: Match3Status
  score: number
  sessionPeakScore: number
  maxCombo: number
  rng?: () => number
}): Match3GameState {
  return {
    roundId: params.roundId,
    level: params.level,
    status: params.status,
    tiles: createLevelTiles(params.level, params.rng),
    selectedId: null,
    matchedPairs: 0,
    score: params.score,
    sessionPeakScore: Math.max(params.sessionPeakScore, params.score),
    levelClearBonus: 0,
    combo: 0,
    maxCombo: params.maxCombo,
    remainingTimeMs: LEVEL_CONFIGS[params.level].timeLimitSec * 1000,
    activePlayMs: 0,
    lastMatchPlayMs: null,
    hintsLeft: MATCH3_CONFIG.maxHintsPerLevel,
    hintCooldownMs: 0,
    hintPair: null,
    hintPath: null,
    hintSequence: 0,
    shufflesLeft: MATCH3_CONFIG.maxShufflesPerLevel,
    shuffleCooldownMs: 0,
    activeEffects: [],
    nextEffectId: 1,
    autoShuffleCount: 0,
    autoShuffleNotice: null,
    nextToastId: 1,
  }
}

export function createInitialMatch3State(
  roundId = 1,
  rng: () => number = Math.random
): Match3GameState {
  return buildLevelState({
    roundId,
    level: 1,
    status: 'ready',
    score: 0,
    sessionPeakScore: 0,
    maxCombo: 0,
    rng,
  })
}

export function match3Reducer(state: Match3GameState, action: Match3GameAction): Match3GameState {
  switch (action.type) {
    case 'START_GAME': {
      if (state.status !== 'ready') return state
      return {
        ...state,
        status: 'playing',
      }
    }

    case 'RESTART': {
      return buildLevelState({
        roundId: state.roundId + 1,
        level: 1,
        status: 'playing',
        score: 0,
        sessionPeakScore: state.sessionPeakScore,
        maxCombo: 0,
        rng: action.rng,
      })
    }

    case 'NEXT_LEVEL': {
      if (state.status !== 'level_cleared' || state.level >= MAX_LEVEL) {
        return state
      }
      const nextLevel = (state.level + 1) as Match3Level
      return buildLevelState({
        roundId: state.roundId + 1,
        level: nextLevel,
        status: 'playing',
        score: state.score,
        sessionPeakScore: state.sessionPeakScore,
        maxCombo: state.maxCombo,
        rng: action.rng,
      })
    }

    case 'PAUSE': {
      if (state.status !== 'playing') return state
      return {
        ...state,
        status: 'paused',
        hintPair: null,
        hintPath: null,
      }
    }

    case 'RESUME': {
      if (state.status !== 'paused') return state
      return {
        ...state,
        status: 'playing',
      }
    }

    case 'TOGGLE_PAUSE': {
      if (state.status === 'playing') {
        return {
          ...state,
          status: 'paused',
          hintPair: null,
          hintPath: null,
        }
      }
      if (state.status === 'paused') {
        return {
          ...state,
          status: 'playing',
        }
      }
      return state
    }

    case 'TICK': {
      if (action.roundId !== state.roundId || state.status !== 'playing') {
        return state
      }
      const safeDelta = Number.isFinite(action.deltaMs) && action.deltaMs > 0 ? action.deltaMs : 0
      if (safeDelta === 0) return state

      const nextRemainingTimeMs = Math.max(0, state.remainingTimeMs - safeDelta)
      const nextActivePlayMs = state.activePlayMs + safeDelta
      const nextHintCooldownMs = Math.max(0, state.hintCooldownMs - safeDelta)
      const nextShuffleCooldownMs = Math.max(0, state.shuffleCooldownMs - safeDelta)
      const comboExpired =
        state.combo > 0 &&
        state.lastMatchPlayMs !== null &&
        nextActivePlayMs - state.lastMatchPlayMs > MATCH3_CONFIG.comboWindowMs
      const nextCombo = comboExpired ? 0 : state.combo

      if (nextRemainingTimeMs <= 0) {
        return {
          ...state,
          status: 'lost',
          remainingTimeMs: 0,
          activePlayMs: nextActivePlayMs,
          combo: 0,
          selectedId: null,
          hintPair: null,
          hintPath: null,
          hintCooldownMs: nextHintCooldownMs,
          shuffleCooldownMs: nextShuffleCooldownMs,
        }
      }

      return {
        ...state,
        remainingTimeMs: nextRemainingTimeMs,
        activePlayMs: nextActivePlayMs,
        combo: nextCombo,
        hintCooldownMs: nextHintCooldownMs,
        shuffleCooldownMs: nextShuffleCooldownMs,
      }
    }

    case 'SELECT_TILE': {
      if (state.status !== 'playing') return state
      const target = state.tiles[action.tileId]
      if (!target || target.isMatched) return state

      // Clicking any tile always clears active hint display without affecting selection logic
      const clearedHint = {
        hintPair: null as readonly [number, number] | null,
        hintPath: null as GridPoint[] | null,
      }

      if (state.selectedId === null) {
        return {
          ...state,
          ...clearedHint,
          selectedId: target.id,
        }
      }

      if (state.selectedId === target.id) {
        return {
          ...state,
          ...clearedHint,
          selectedId: null,
        }
      }

      const selectedTile = state.tiles[state.selectedId]
      if (!selectedTile || selectedTile.isMatched) {
        return {
          ...state,
          ...clearedHint,
          selectedId: target.id,
        }
      }

      const grid = buildGrid(state.tiles)
      const pathResult = findConnectPath(grid, selectedTile, target)
      if (!pathResult) {
        return {
          ...state,
          ...clearedHint,
          selectedId: target.id,
        }
      }

      // Immediate zero-blocking synchronous elimination
      const isWithinComboWindow =
        state.lastMatchPlayMs !== null &&
        state.activePlayMs - state.lastMatchPlayMs <= MATCH3_CONFIG.comboWindowMs
      const nextCombo = isWithinComboWindow ? Math.min(MATCH3_CONFIG.maxCombo, state.combo + 1) : 1
      const nextMaxCombo = Math.max(state.maxCombo, nextCombo)
      const pointsEarned = computeMatchScore(nextCombo, pathResult.turns)
      const nextRemainingTimeMs = Math.min(
        MATCH3_CONFIG.timeLimitMs,
        state.remainingTimeMs + MATCH3_CONFIG.matchTimeBonusMs
      )
      const nextMatchedPairs = state.matchedPairs + 1
      const remainingPairs = TOTAL_PAIRS - nextMatchedPairs

      const eliminatedTiles = state.tiles.map((tile) =>
        tile.id === selectedTile.id || tile.id === target.id ? { ...tile, isMatched: true } : tile
      )

      const newEffect: ActivePathEffect = {
        id: state.nextEffectId,
        path: pathResult.points,
        turns: pathResult.turns,
        pointsEarned,
        combo: nextCombo,
      }
      const nextEffects = [...state.activeEffects, newEffect]

      if (remainingPairs === 0) {
        const clearBonus = computeLevelClearBonus(nextRemainingTimeMs, state.level)
        const totalScore = state.score + pointsEarned + clearBonus
        const nextStatus: Match3Status = state.level >= MAX_LEVEL ? 'won' : 'level_cleared'

        return {
          ...state,
          ...clearedHint,
          tiles: eliminatedTiles,
          selectedId: null,
          matchedPairs: nextMatchedPairs,
          score: totalScore,
          sessionPeakScore: Math.max(state.sessionPeakScore, totalScore),
          levelClearBonus: clearBonus,
          combo: nextCombo,
          maxCombo: nextMaxCombo,
          remainingTimeMs: nextRemainingTimeMs,
          lastMatchPlayMs: state.activePlayMs,
          activeEffects: nextEffects,
          nextEffectId: state.nextEffectId + 1,
          status: nextStatus,
        }
      }

      // Check for deadlock immediately after elimination; auto-shuffle without penalty if needed
      const { tiles: resolvedTiles, didAutoShuffle } = ensureSolvableTiles(
        eliminatedTiles,
        action.rng
      )
      const nextScore = state.score + pointsEarned

      return {
        ...state,
        ...clearedHint,
        tiles: resolvedTiles,
        selectedId: null,
        matchedPairs: nextMatchedPairs,
        score: nextScore,
        sessionPeakScore: Math.max(state.sessionPeakScore, nextScore),
        combo: nextCombo,
        maxCombo: nextMaxCombo,
        remainingTimeMs: nextRemainingTimeMs,
        lastMatchPlayMs: state.activePlayMs,
        activeEffects: nextEffects,
        nextEffectId: state.nextEffectId + 1,
        autoShuffleCount: didAutoShuffle ? state.autoShuffleCount + 1 : state.autoShuffleCount,
        autoShuffleNotice: didAutoShuffle
          ? { id: state.nextToastId, message: AUTO_SHUFFLE_MESSAGE }
          : state.autoShuffleNotice,
        nextToastId: didAutoShuffle ? state.nextToastId + 1 : state.nextToastId,
      }
    }

    case 'USE_HINT': {
      if (
        state.status !== 'playing' ||
        state.hintsLeft <= 0 ||
        state.hintCooldownMs > 0 ||
        state.matchedPairs >= TOTAL_PAIRS
      ) {
        return state
      }

      const validPair = findAnyValidPair(state.tiles)
      if (!validPair) return state

      // Hint MUST NOT hijack or modify player's selectedId
      return {
        ...state,
        hintsLeft: state.hintsLeft - 1,
        hintCooldownMs: MATCH3_CONFIG.hintCooldownMs,
        score: Math.max(0, state.score - MATCH3_CONFIG.hintScoreCost),
        hintPair: [validPair.tileA.id, validPair.tileB.id],
        hintPath: validPair.path.points,
        hintSequence: state.hintSequence + 1,
      }
    }

    case 'CLEAR_HINT': {
      if (action.roundId !== state.roundId) return state
      if (action.hintSequence !== undefined && action.hintSequence !== state.hintSequence) {
        return state
      }
      if (state.hintPair === null && state.hintPath === null) return state
      return {
        ...state,
        hintPair: null,
        hintPath: null,
      }
    }

    case 'USE_SHUFFLE': {
      if (
        state.status !== 'playing' ||
        state.shufflesLeft <= 0 ||
        state.shuffleCooldownMs > 0 ||
        state.matchedPairs >= TOTAL_PAIRS
      ) {
        return state
      }

      const shuffledTiles = shuffleUnmatchedTiles(state.tiles, action.rng)
      return {
        ...state,
        tiles: shuffledTiles,
        shufflesLeft: state.shufflesLeft - 1,
        shuffleCooldownMs: MATCH3_CONFIG.shuffleCooldownMs,
        score: Math.max(0, state.score - MATCH3_CONFIG.shuffleScoreCost),
        selectedId: null,
        hintPair: null,
        hintPath: null,
      }
    }

    case 'REMOVE_EFFECT': {
      if (action.roundId !== state.roundId) return state
      if (!state.activeEffects.some((effect) => effect.id === action.effectId)) {
        return state
      }
      return {
        ...state,
        activeEffects: state.activeEffects.filter((effect) => effect.id !== action.effectId),
      }
    }

    case 'CLEAR_TOAST': {
      if (action.roundId !== state.roundId || state.autoShuffleNotice === null) {
        return state
      }
      if (action.toastId !== undefined && state.autoShuffleNotice.id !== action.toastId) {
        return state
      }
      return {
        ...state,
        autoShuffleNotice: null,
      }
    }

    default:
      return state
  }
}
