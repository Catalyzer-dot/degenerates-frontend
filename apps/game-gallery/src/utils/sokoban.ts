export type SokobanTerrain = 'wall' | 'floor' | 'target' | 'void'
export type SokobanDirection = 'up' | 'down' | 'left' | 'right'
export type SokobanStarRating = 1 | 2 | 3

export interface Position {
  x: number
  y: number
}

export interface BoxEntity {
  id: number
  x: number
  y: number
}

export interface SokobanLevelConfig {
  id: number
  name: string
  subtitle: string
  xsb: readonly string[]
  optimalMoves: number
}

export interface ParsedSokobanLevel {
  cols: number
  rows: number
  terrain: SokobanTerrain[][]
  targets: Position[]
  initialPlayer: Position
  initialBoxes: BoxEntity[]
  deadlockCells: Set<string>
}

export interface SokobanHistoryEntry {
  dx: number
  dy: number
  pushedBoxId: number | null
  prevFacing: SokobanDirection
}

export interface SokobanState {
  levelIndex: number
  cols: number
  rows: number
  terrain: SokobanTerrain[][]
  targets: Position[]
  deadlockCells: Set<string>
  player: Position
  boxes: BoxEntity[]
  facing: SokobanDirection
  isPushing: boolean
  lastPushedBoxId: number | null
  moves: number
  pushes: number
  history: SokobanHistoryEntry[]
  isComplete: boolean
  deadlockedBoxIds: number[]
  lastMoveBlockedByRepeatBrake: boolean
}

export type SokobanAction =
  | { type: 'MOVE'; direction: SokobanDirection; isRepeat?: boolean }
  | { type: 'UNDO' }
  | { type: 'RESET' }
  | { type: 'SELECT_LEVEL'; levelIndex: number }
  | { type: 'NEXT_LEVEL' }

export interface SokobanLevelRecord {
  bestMoves: number
  bestPushes: number
  stars: SokobanStarRating
}

export type SokobanRecordsMap = Partial<Record<number, SokobanLevelRecord>>

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export interface SokobanSaveResult {
  records: SokobanRecordsMap
  stars: SokobanStarRating
  levelScore: number
  totalScore: number
  isFirstClear: boolean
  isNewBestMoves: boolean
  isNewBestStars: boolean
}

export interface SokobanSolveResult {
  solvable: boolean
  optimalMoves: number
  optimalPushes: number
  path: SokobanDirection[]
  exploredStates: number
}

export const SOKOBAN_RECORDS_STORAGE_KEY = 'sokoban_level_records_v1'
export const SWIPE_MIN_DISTANCE_PX = 24
export const SWIPE_AXIS_RATIO = 1.35
export const TAP_MAX_DISTANCE_PX = 10
export const KEY_REPEAT_INTERVAL_MS = 120
export const DPAD_INITIAL_DELAY_MS = 180
export const DPAD_REPEAT_INTERVAL_MS = 130
export const MAX_STARS_PER_LEVEL = 3

export const SOKOBAN_DIRECTIONS: readonly SokobanDirection[] = ['up', 'down', 'left', 'right']

export const SOKOBAN_DIRECTION_DELTAS: Record<SokobanDirection, Position> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
}

/**
 * 8 classic, compact XSB levels with strictly monotonically increasing BFS-verified optimal player moves (M*):
 * Lv1: 8 -> Lv2: 15 -> Lv3: 18 -> Lv4: 20 -> Lv5: 25 -> Lv6: 31 -> Lv7: 35 -> Lv8: 45
 */
export const SOKOBAN_LEVELS: readonly SokobanLevelConfig[] = [
  {
    id: 1,
    name: '入门',
    subtitle: '单箱直推',
    optimalMoves: 8,
    xsb: ['#######', '#  .  #', '#     #', '# $   #', '#    @#', '#######'],
  },
  {
    id: 2,
    name: '绕柱',
    subtitle: '双箱避障',
    optimalMoves: 15,
    xsb: ['####### ', '#  .  # ', '# $#$ ##', '#  @ . #', '#      #', '########'],
  },
  {
    id: 3,
    name: '回廊',
    subtitle: '顺序入位',
    optimalMoves: 18,
    xsb: ['#######', '#..   #', '# #$  #', '#  $  #', '#  @# #', '#     #', '#######'],
  },
  {
    id: 4,
    name: '双室',
    subtitle: '三箱穿门',
    optimalMoves: 20,
    xsb: ['#######', '# . . #', '# $ $ #', '## # ##', '#  $  #', '#  .@ #', '#######'],
  },
  {
    id: 5,
    name: '移星',
    subtitle: '借道腾挪',
    optimalMoves: 25,
    xsb: [' #######', ' #  .  #', '## #$# #', '#  * $ #', '#   .  #', '####@###', '   ###  '],
  },
  {
    id: 6,
    name: '错位',
    subtitle: '三箱精算',
    optimalMoves: 31,
    xsb: ['  #####', '###   #', '#  $  #', '# .#$ #', '# . $ #', '# . @ #', '#######'],
  },
  {
    id: 7,
    name: '枢纽',
    subtitle: '四箱调度',
    optimalMoves: 35,
    xsb: [
      '  ######',
      '  #    #',
      '###$## #',
      '#  $ . #',
      '# #..# #',
      '#  $.$ #',
      '### @  #',
      '  ######',
    ],
  },
  {
    id: 8,
    name: '终局',
    subtitle: '大师仓储',
    optimalMoves: 45,
    xsb: [
      '  ##### ',
      '###   # ',
      '# $ # ##',
      '# #  . #',
      '# .$$# #',
      '##.@$. #',
      ' #    ##',
      ' ###### ',
    ],
  },
]

export const TOTAL_MAX_STARS = SOKOBAN_LEVELS.length * MAX_STARS_PER_LEVEL

export function cellKey(x: number, y: number): string {
  return `${x},${y}`
}

export function isWalkableTerrain(
  terrain: readonly (readonly SokobanTerrain[])[],
  x: number,
  y: number
): boolean {
  if (y < 0 || y >= terrain.length) return false
  const row = terrain[y]
  if (x < 0 || x >= row.length) return false
  return row[x] === 'floor' || row[x] === 'target'
}

/**
 * Computes static deadlock floor cells by running a reverse-pull BFS from all targets.
 * A box at (cx, cy) can be pulled backward to (cx + dx, cy + dy) iff both (cx + dx, cy + dy)
 * and the puller's position (cx + 2*dx, cy + 2*dy) are valid interior walkable cells.
 */
export function computeStaticDeadlockCells(
  terrain: readonly (readonly SokobanTerrain[])[],
  targets: readonly Position[]
): Set<string> {
  const reachable = new Set<string>()
  const queue: Position[] = []

  for (const target of targets) {
    if (isWalkableTerrain(terrain, target.x, target.y)) {
      const key = cellKey(target.x, target.y)
      if (!reachable.has(key)) {
        reachable.add(key)
        queue.push({ x: target.x, y: target.y })
      }
    }
  }

  let head = 0
  while (head < queue.length) {
    const current = queue[head++]
    for (const dir of SOKOBAN_DIRECTIONS) {
      const { x: dx, y: dy } = SOKOBAN_DIRECTION_DELTAS[dir]
      const boxFromX = current.x + dx
      const boxFromY = current.y + dy
      const pullerX = current.x + 2 * dx
      const pullerY = current.y + 2 * dy

      if (
        isWalkableTerrain(terrain, boxFromX, boxFromY) &&
        isWalkableTerrain(terrain, pullerX, pullerY)
      ) {
        const key = cellKey(boxFromX, boxFromY)
        if (!reachable.has(key)) {
          reachable.add(key)
          queue.push({ x: boxFromX, y: boxFromY })
        }
      }
    }
  }

  const deadlocks = new Set<string>()
  for (let y = 0; y < terrain.length; y++) {
    for (let x = 0; x < terrain[y].length; x++) {
      if (isWalkableTerrain(terrain, x, y)) {
        const key = cellKey(x, y)
        if (!reachable.has(key)) {
          deadlocks.add(key)
        }
      }
    }
  }

  return deadlocks
}

/**
 * Parses standard XSB text/lines into a normalized Sokoban level structure.
 * Supports: '#' wall, ' ' floor/void, '.' target, '$' box, '*' box on target, '@' player, '+' player on target.
 */
export function parseXsbLevel(xsb: readonly string[] | string): ParsedSokobanLevel {
  const rawLines = (typeof xsb === 'string' ? xsb.split(/\r?\n/) : [...xsb]).filter(
    (line, idx, arr) => {
      if (line.length > 0) return true
      // Keep internal blank lines only if surrounded by non-empty lines
      const hasBefore = arr.slice(0, idx).some((l) => l.length > 0)
      const hasAfter = arr.slice(idx + 1).some((l) => l.length > 0)
      return hasBefore && hasAfter
    }
  )

  if (rawLines.length === 0) {
    throw new Error('XSB level must contain at least one row')
  }

  const rows = rawLines.length
  const cols = Math.max(...rawLines.map((line) => line.length))
  const chars = rawLines.map((line) => line.padEnd(cols, ' ').split(''))

  // Flood-fill exterior spaces starting from the bounding box perimeter to separate 'void' from interior 'floor'
  const isVoid: boolean[][] = Array.from({ length: rows }, () => Array<boolean>(cols).fill(false))
  const voidQueue: Position[] = []

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const onBorder = y === 0 || y === rows - 1 || x === 0 || x === cols - 1
      if (onBorder && chars[y][x] === ' ') {
        isVoid[y][x] = true
        voidQueue.push({ x, y })
      }
    }
  }

  let voidHead = 0
  while (voidHead < voidQueue.length) {
    const cur = voidQueue[voidHead++]
    for (const dir of SOKOBAN_DIRECTIONS) {
      const { x: dx, y: dy } = SOKOBAN_DIRECTION_DELTAS[dir]
      const nx = cur.x + dx
      const ny = cur.y + dy
      if (
        ny >= 0 &&
        ny < rows &&
        nx >= 0 &&
        nx < cols &&
        !isVoid[ny][nx] &&
        chars[ny][nx] === ' '
      ) {
        isVoid[ny][nx] = true
        voidQueue.push({ x: nx, y: ny })
      }
    }
  }

  const terrain: SokobanTerrain[][] = []
  const targets: Position[] = []
  const initialBoxes: BoxEntity[] = []
  let initialPlayer: Position | null = null
  let nextBoxId = 1

  for (let y = 0; y < rows; y++) {
    const terrainRow: SokobanTerrain[] = []
    for (let x = 0; x < cols; x++) {
      const ch = chars[y][x]
      switch (ch) {
        case '#':
          terrainRow.push('wall')
          break
        case '.':
          terrainRow.push('target')
          targets.push({ x, y })
          break
        case '$':
          terrainRow.push('floor')
          initialBoxes.push({ id: nextBoxId++, x, y })
          break
        case '*':
          terrainRow.push('target')
          targets.push({ x, y })
          initialBoxes.push({ id: nextBoxId++, x, y })
          break
        case '@':
          terrainRow.push('floor')
          initialPlayer = { x, y }
          break
        case '+':
          terrainRow.push('target')
          targets.push({ x, y })
          initialPlayer = { x, y }
          break
        case ' ':
          terrainRow.push(isVoid[y][x] ? 'void' : 'floor')
          break
        default:
          throw new Error(`Unsupported XSB character "${ch}" at (${x}, ${y})`)
      }
    }
    terrain.push(terrainRow)
  }

  if (!initialPlayer) {
    throw new Error('XSB level must contain a player start (@ or +)')
  }

  const deadlockCells = computeStaticDeadlockCells(terrain, targets)

  return {
    cols,
    rows,
    terrain,
    targets,
    initialPlayer,
    initialBoxes,
    deadlockCells,
  }
}

export function checkWin(
  terrain: readonly (readonly SokobanTerrain[])[],
  boxes: readonly BoxEntity[]
): boolean {
  return boxes.length > 0 && boxes.every((box) => terrain[box.y]?.[box.x] === 'target')
}

/**
 * Returns sorted unique box IDs that are currently deadlocked either because:
 * 1) An off-target box sits on a statically unreachable deadlock cell, OR
 * 2) An off-target box participates in a 2×2 solid freeze core (all 4 cells are wall/void or box).
 */
export function findDeadlockedBoxIds(
  terrain: readonly (readonly SokobanTerrain[])[],
  boxes: readonly BoxEntity[],
  deadlockCells: ReadonlySet<string>
): number[] {
  const rows = terrain.length
  const cols = rows > 0 ? terrain[0].length : 0
  const boxMap = new Map<string, BoxEntity>()
  const deadlocked = new Set<number>()

  for (const box of boxes) {
    const key = cellKey(box.x, box.y)
    boxMap.set(key, box)
    const onTarget = terrain[box.y]?.[box.x] === 'target'
    if (!onTarget && deadlockCells.has(key)) {
      deadlocked.add(box.id)
    }
  }

  const isSolid = (x: number, y: number): boolean => {
    if (y < 0 || y >= rows || x < 0 || x >= cols) return true
    const cell = terrain[y][x]
    if (cell === 'wall' || cell === 'void') return true
    return boxMap.has(cellKey(x, y))
  }

  // Scan every 2×2 window for freeze cores containing at least one off-target box
  for (let y = 0; y < rows - 1; y++) {
    for (let x = 0; x < cols - 1; x++) {
      if (isSolid(x, y) && isSolid(x + 1, y) && isSolid(x, y + 1) && isSolid(x + 1, y + 1)) {
        const offTargetBoxesInBlock: BoxEntity[] = []
        const coords: readonly Position[] = [
          { x, y },
          { x: x + 1, y },
          { x, y: y + 1 },
          { x: x + 1, y: y + 1 },
        ]
        for (const pos of coords) {
          const b = boxMap.get(cellKey(pos.x, pos.y))
          if (b && terrain[pos.y]?.[pos.x] !== 'target') {
            offTargetBoxesInBlock.push(b)
          }
        }
        if (offTargetBoxesInBlock.length > 0) {
          for (const b of offTargetBoxesInBlock) {
            deadlocked.add(b.id)
          }
        }
      }
    }
  }

  return Array.from(deadlocked).sort((a, b) => a - b)
}

export function createSokobanState(levelIndex: number): SokobanState {
  const safeIndex =
    ((Math.floor(levelIndex) % SOKOBAN_LEVELS.length) + SOKOBAN_LEVELS.length) %
    SOKOBAN_LEVELS.length
  const config = SOKOBAN_LEVELS[safeIndex]
  const parsed = parseXsbLevel(config.xsb)
  const boxes = parsed.initialBoxes.map((box) => ({ ...box }))
  const isComplete = checkWin(parsed.terrain, boxes)
  const deadlockedBoxIds = isComplete
    ? []
    : findDeadlockedBoxIds(parsed.terrain, boxes, parsed.deadlockCells)

  return {
    levelIndex: safeIndex,
    cols: parsed.cols,
    rows: parsed.rows,
    terrain: parsed.terrain,
    targets: parsed.targets,
    deadlockCells: parsed.deadlockCells,
    player: { ...parsed.initialPlayer },
    boxes,
    facing: 'down',
    isPushing: false,
    lastPushedBoxId: null,
    moves: 0,
    pushes: 0,
    history: [],
    isComplete,
    deadlockedBoxIds,
    lastMoveBlockedByRepeatBrake: false,
  }
}

export function sokobanReducer(state: SokobanState, action: SokobanAction): SokobanState {
  switch (action.type) {
    case 'SELECT_LEVEL':
      return createSokobanState(action.levelIndex)

    case 'RESET':
      return createSokobanState(state.levelIndex)

    case 'NEXT_LEVEL':
      return createSokobanState((state.levelIndex + 1) % SOKOBAN_LEVELS.length)

    case 'UNDO': {
      // Strictly lock undo once the level is completed to prevent score farming
      if (state.isComplete || state.history.length === 0) {
        return state
      }

      const lastEntry = state.history[state.history.length - 1]
      const nextHistory = state.history.slice(0, -1)
      const nextPlayer: Position = {
        x: state.player.x - lastEntry.dx,
        y: state.player.y - lastEntry.dy,
      }

      const nextBoxes =
        lastEntry.pushedBoxId !== null
          ? state.boxes.map((box) =>
              box.id === lastEntry.pushedBoxId
                ? { ...box, x: box.x - lastEntry.dx, y: box.y - lastEntry.dy }
                : box
            )
          : state.boxes

      const nextDeadlockedBoxIds =
        lastEntry.pushedBoxId !== null
          ? findDeadlockedBoxIds(state.terrain, nextBoxes, state.deadlockCells)
          : state.deadlockedBoxIds

      return {
        ...state,
        player: nextPlayer,
        boxes: nextBoxes,
        facing: lastEntry.prevFacing,
        isPushing: false,
        lastPushedBoxId: null,
        moves: Math.max(0, state.moves - 1),
        pushes: lastEntry.pushedBoxId !== null ? Math.max(0, state.pushes - 1) : state.pushes,
        history: nextHistory,
        deadlockedBoxIds: nextDeadlockedBoxIds,
        lastMoveBlockedByRepeatBrake: false,
      }
    }

    case 'MOVE': {
      if (state.isComplete) {
        return state
      }

      const { x: dx, y: dy } = SOKOBAN_DIRECTION_DELTAS[action.direction]
      const nextX = state.player.x + dx
      const nextY = state.player.y + dy

      if (!isWalkableTerrain(state.terrain, nextX, nextY)) {
        return state.lastMoveBlockedByRepeatBrake
          ? { ...state, lastMoveBlockedByRepeatBrake: false }
          : state
      }

      const boxIndex = state.boxes.findIndex((box) => box.x === nextX && box.y === nextY)

      if (boxIndex !== -1) {
        // Auto-brake: holding a direction key or D-Pad must stop before pushing a box
        if (action.isRepeat) {
          return state.lastMoveBlockedByRepeatBrake
            ? state
            : { ...state, lastMoveBlockedByRepeatBrake: true }
        }

        const boxNextX = nextX + dx
        const boxNextY = nextY + dy

        if (!isWalkableTerrain(state.terrain, boxNextX, boxNextY)) {
          return state.lastMoveBlockedByRepeatBrake
            ? { ...state, lastMoveBlockedByRepeatBrake: false }
            : state
        }

        const blockedByAnotherBox = state.boxes.some(
          (box) => box.x === boxNextX && box.y === boxNextY
        )
        if (blockedByAnotherBox) {
          return state.lastMoveBlockedByRepeatBrake
            ? { ...state, lastMoveBlockedByRepeatBrake: false }
            : state
        }

        const pushedBox = state.boxes[boxIndex]
        const nextBoxes = state.boxes.map((box, idx) =>
          idx === boxIndex ? { ...box, x: boxNextX, y: boxNextY } : box
        )

        const isComplete = checkWin(state.terrain, nextBoxes)
        const deadlockedBoxIds = isComplete
          ? []
          : findDeadlockedBoxIds(state.terrain, nextBoxes, state.deadlockCells)

        return {
          ...state,
          player: { x: nextX, y: nextY },
          boxes: nextBoxes,
          facing: action.direction,
          isPushing: true,
          lastPushedBoxId: pushedBox.id,
          moves: state.moves + 1,
          pushes: state.pushes + 1,
          history: [
            ...state.history,
            {
              dx,
              dy,
              pushedBoxId: pushedBox.id,
              prevFacing: state.facing,
            },
          ],
          isComplete,
          deadlockedBoxIds,
          lastMoveBlockedByRepeatBrake: false,
        }
      }

      // Simple walk move (no push)
      return {
        ...state,
        player: { x: nextX, y: nextY },
        facing: action.direction,
        isPushing: false,
        lastPushedBoxId: null,
        moves: state.moves + 1,
        history: [
          ...state.history,
          {
            dx,
            dy,
            pushedBoxId: null,
            prevFacing: state.facing,
          },
        ],
        lastMoveBlockedByRepeatBrake: false,
      }
    }

    default:
      return state
  }
}

export function getSokobanStarThresholds(optimalMoves: number): {
  threeStarMax: number
  twoStarMax: number
} {
  return {
    threeStarMax: Math.ceil(optimalMoves * 1.15),
    twoStarMax: Math.ceil(optimalMoves * 1.5),
  }
}

export function computeSokobanStars(moves: number, optimalMoves: number): SokobanStarRating {
  const { threeStarMax, twoStarMax } = getSokobanStarThresholds(optimalMoves)
  if (moves <= threeStarMax) return 3
  if (moves <= twoStarMax) return 2
  return 1
}

/**
 * Exact positive level score formula:
 * levelScore(L_index) = (500 + L_index * 150) + stars * 300 + Math.round(400 * Math.min(1, M* / bestMoves))
 */
export function computeSokobanLevelScore(
  levelIndex: number,
  bestMoves: number,
  stars: SokobanStarRating,
  optimalMoves: number
): number {
  if (
    !Number.isFinite(bestMoves) ||
    bestMoves <= 0 ||
    !Number.isFinite(optimalMoves) ||
    optimalMoves <= 0
  ) {
    return 0
  }
  const baseScore = 500 + levelIndex * 150
  const starBonus = stars * 300
  const efficiencyBonus = Math.round(400 * Math.min(1, optimalMoves / bestMoves))
  return baseScore + starBonus + efficiencyBonus
}

export function computeSokobanTotalScore(records: SokobanRecordsMap): number {
  let total = 0
  for (let i = 0; i < SOKOBAN_LEVELS.length; i++) {
    const rec = records[i]
    if (!rec) continue
    total += computeSokobanLevelScore(i, rec.bestMoves, rec.stars, SOKOBAN_LEVELS[i].optimalMoves)
  }
  return total
}

export function computeTotalStars(records: SokobanRecordsMap): number {
  let total = 0
  for (let i = 0; i < SOKOBAN_LEVELS.length; i++) {
    const rec = records[i]
    if (rec) {
      total += rec.stars
    }
  }
  return total
}

export function countClearedLevels(records: SokobanRecordsMap): number {
  let cleared = 0
  for (let i = 0; i < SOKOBAN_LEVELS.length; i++) {
    if (records[i]) cleared += 1
  }
  return cleared
}

function getDefaultStorage(): StorageLike | null {
  try {
    const candidate = (globalThis as { localStorage?: StorageLike }).localStorage
    if (
      candidate &&
      typeof candidate.getItem === 'function' &&
      typeof candidate.setItem === 'function'
    ) {
      return candidate
    }
    return null
  } catch {
    return null
  }
}

export function readSokobanRecords(
  storage: StorageLike | null = getDefaultStorage()
): SokobanRecordsMap {
  if (!storage) return {}
  let raw: string | null = null
  try {
    raw = storage.getItem(SOKOBAN_RECORDS_STORAGE_KEY)
  } catch {
    return {}
  }
  if (!raw) return {}

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return {}
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {}
  }

  const sanitized: SokobanRecordsMap = {}
  const entries = Object.entries(parsed as Record<string, unknown>)

  for (const [key, value] of entries) {
    const levelIndex = Number(key)
    if (
      !Number.isInteger(levelIndex) ||
      levelIndex < 0 ||
      levelIndex >= SOKOBAN_LEVELS.length ||
      String(levelIndex) !== key
    ) {
      continue
    }

    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      continue
    }

    const rec = value as Record<string, unknown>
    const bestMoves = rec.bestMoves
    const bestPushes = rec.bestPushes
    const stars = rec.stars
    const optimalMoves = SOKOBAN_LEVELS[levelIndex].optimalMoves

    if (typeof bestMoves !== 'number' || !Number.isInteger(bestMoves) || bestMoves < optimalMoves) {
      continue
    }

    if (
      typeof bestPushes !== 'number' ||
      !Number.isInteger(bestPushes) ||
      bestPushes < 1 ||
      bestPushes > bestMoves
    ) {
      continue
    }

    if (stars !== 1 && stars !== 2 && stars !== 3) {
      continue
    }

    const expectedStars = computeSokobanStars(bestMoves, optimalMoves)
    if (stars !== expectedStars) {
      continue
    }

    sanitized[levelIndex] = {
      bestMoves,
      bestPushes,
      stars,
    }
  }

  return sanitized
}

export function mergeSokobanLevelRecord(
  existingRecords: SokobanRecordsMap,
  levelIndex: number,
  moves: number,
  pushes: number
): SokobanSaveResult {
  const safeIndex = Math.max(0, Math.min(SOKOBAN_LEVELS.length - 1, Math.floor(levelIndex)))
  const level = SOKOBAN_LEVELS[safeIndex]
  const validMoves = Math.max(level.optimalMoves, Math.floor(moves))
  const validPushes = Math.max(1, Math.min(validMoves, Math.floor(pushes)))

  const prev = existingRecords[safeIndex]
  const runStars = computeSokobanStars(validMoves, level.optimalMoves)

  const bestMoves = prev ? Math.min(prev.bestMoves, validMoves) : validMoves
  const bestPushes = prev ? Math.min(prev.bestPushes, validPushes) : validPushes
  const bestStars = computeSokobanStars(bestMoves, level.optimalMoves)

  const nextRecords: SokobanRecordsMap = {
    ...existingRecords,
    [safeIndex]: {
      bestMoves,
      bestPushes,
      stars: bestStars,
    },
  }

  const levelScore = computeSokobanLevelScore(safeIndex, bestMoves, bestStars, level.optimalMoves)
  const totalScore = computeSokobanTotalScore(nextRecords)

  return {
    records: nextRecords,
    stars: runStars,
    levelScore,
    totalScore,
    isFirstClear: !prev,
    isNewBestMoves: !prev || validMoves < prev.bestMoves,
    isNewBestStars: !prev || runStars > prev.stars,
  }
}

export function persistSokobanRecords(
  records: SokobanRecordsMap,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return
  try {
    storage.setItem(SOKOBAN_RECORDS_STORAGE_KEY, JSON.stringify(records))
  } catch {
    // Ignore storage quota or private mode errors gracefully
  }
}

export function saveSokobanLevelResult(
  levelIndex: number,
  moves: number,
  pushes: number,
  storage: StorageLike | null = getDefaultStorage()
): SokobanSaveResult {
  const existingRecords = readSokobanRecords(storage)
  const result = mergeSokobanLevelRecord(existingRecords, levelIndex, moves, pushes)
  persistSokobanRecords(result.records, storage)
  return result
}

/**
 * Resolves a pointer swipe vector into a single cardinal direction when displacement >= 24px
 * and major/minor axis ratio > 1.35.
 */
export function resolveSwipeDirection(dx: number, dy: number): SokobanDirection | null {
  const distance = Math.hypot(dx, dy)
  if (distance < SWIPE_MIN_DISTANCE_PX) return null

  const absX = Math.abs(dx)
  const absY = Math.abs(dy)
  const major = Math.max(absX, absY)
  const minor = Math.min(absX, absY)

  if (minor > 0 && major / minor <= SWIPE_AXIS_RATIO) {
    return null
  }

  if (absX >= absY) {
    return dx > 0 ? 'right' : 'left'
  }
  return dy > 0 ? 'down' : 'up'
}

/**
 * Resolves a board tap (local pixel offset relative to grid top-left) into a cardinal move
 * if and only if the tapped tile is orthogonally adjacent (Manhattan distance === 1) to the player.
 */
export function resolveAdjacentTapDirection(
  offsetX: number,
  offsetY: number,
  tileSize: number,
  cols: number,
  rows: number,
  player: Position
): SokobanDirection | null {
  if (tileSize <= 0) return null
  const gx = Math.floor(offsetX / tileSize)
  const gy = Math.floor(offsetY / tileSize)

  if (gx < 0 || gx >= cols || gy < 0 || gy >= rows) return null

  const dx = gx - player.x
  const dy = gy - player.y
  if (Math.abs(dx) + Math.abs(dy) !== 1) return null

  if (dx === 1) return 'right'
  if (dx === -1) return 'left'
  if (dy === 1) return 'down'
  return 'up'
}

export function computeSokobanTileSize(params: {
  cols: number
  rows: number
  availableWidth: number
  availableHeight: number
  minTileSize?: number
  maxTileSize?: number
}): number {
  const { cols, rows, availableWidth, availableHeight, minTileSize = 24, maxTileSize = 52 } = params
  if (cols <= 0 || rows <= 0) return minTileSize
  const byWidth = Math.floor(availableWidth / cols)
  const byHeight = Math.floor(availableHeight / rows)
  const raw = Math.min(byWidth, byHeight)
  return Math.max(minTileSize, Math.min(maxTileSize, raw))
}

/**
 * Exact forward-push unweighted BFS solver for minimum player moves (M*).
 * Prunes statically deadlocked pushes and 2×2 freeze cores (both mathematically exact prunings).
 */
export function solveSokobanOptimalMoves(
  parsed: ParsedSokobanLevel,
  maxStates = 500000
): SokobanSolveResult {
  const { cols, rows, terrain, initialPlayer, initialBoxes, deadlockCells } = parsed
  if (initialBoxes.length === 0) {
    return { solvable: false, optimalMoves: -1, optimalPushes: -1, path: [], exploredStates: 0 }
  }

  const cellToIdx = new Int16Array(rows * cols).fill(-1)
  const idxToX: number[] = []
  const idxToY: number[] = []
  const isTargetIdx: boolean[] = []
  const isDeadIdx: boolean[] = []

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (isWalkableTerrain(terrain, x, y)) {
        const idx = idxToX.length
        cellToIdx[y * cols + x] = idx
        idxToX.push(x)
        idxToY.push(y)
        isTargetIdx.push(terrain[y][x] === 'target')
        isDeadIdx.push(deadlockCells.has(cellKey(x, y)))
      }
    }
  }

  const numWalkable = idxToX.length
  const numBoxes = initialBoxes.length
  const startPlayerIdx = cellToIdx[initialPlayer.y * cols + initialPlayer.x]
  const startBoxes = initialBoxes.map((b) => cellToIdx[b.y * cols + b.x]).sort((a, b) => a - b)

  if (startPlayerIdx === -1 || startBoxes.some((idx) => idx === -1)) {
    return { solvable: false, optimalMoves: -1, optimalPushes: -1, path: [], exploredStates: 0 }
  }

  const isWon = (boxes: readonly number[]): boolean => boxes.every((idx) => isTargetIdx[idx])
  if (isWon(startBoxes)) {
    return { solvable: true, optimalMoves: 0, optimalPushes: 0, path: [], exploredStates: 1 }
  }

  const isSolidWithBoxes = (x: number, y: number, boxes: readonly number[]): boolean => {
    if (y < 0 || y >= rows || x < 0 || x >= cols) return true
    const cell = terrain[y][x]
    if (cell === 'wall' || cell === 'void') return true
    const idx = cellToIdx[y * cols + x]
    return boxes.includes(idx)
  }

  const has2x2FreezeAround = (bx: number, by: number, boxes: readonly number[]): boolean => {
    for (let ox = -1; ox <= 0; ox++) {
      for (let oy = -1; oy <= 0; oy++) {
        const x0 = bx + ox
        const y0 = by + oy
        let allSolid = true
        let hasOffTargetBox = false
        for (let dy = 0; dy <= 1 && allSolid; dy++) {
          for (let dx = 0; dx <= 1; dx++) {
            const cx = x0 + dx
            const cy = y0 + dy
            if (!isSolidWithBoxes(cx, cy, boxes)) {
              allSolid = false
              break
            }
            if (cy >= 0 && cy < rows && cx >= 0 && cx < cols) {
              const ci = cellToIdx[cy * cols + cx]
              if (ci !== -1 && boxes.includes(ci) && !isTargetIdx[ci]) {
                hasOffTargetBox = true
              }
            }
          }
        }
        if (allSolid && hasOffTargetBox) return true
      }
    }
    return false
  }

  const useStringKey = numWalkable >= 64 || numBoxes > 6
  const encodeState = useStringKey
    ? (p: number, boxes: readonly number[]): string | number => `${p}:${boxes.join(',')}`
    : (p: number, boxes: readonly number[]): string | number => {
        let key = p
        for (let i = 0; i < numBoxes; i++) {
          key = key * 64 + boxes[i]
        }
        return key
      }

  interface BfsNode {
    p: number
    boxes: number[]
    moves: number
    pushes: number
    parent: number
    dir: SokobanDirection | null
  }

  const visited = new Set<string | number>()
  const queue: BfsNode[] = [
    {
      p: startPlayerIdx,
      boxes: startBoxes,
      moves: 0,
      pushes: 0,
      parent: -1,
      dir: null,
    },
  ]
  visited.add(encodeState(startPlayerIdx, startBoxes))

  const reconstructPath = (nodeIndex: number, finalDir: SokobanDirection): SokobanDirection[] => {
    const rev: SokobanDirection[] = [finalDir]
    let cur = nodeIndex
    while (cur > 0) {
      const node = queue[cur]
      if (node.dir) rev.push(node.dir)
      cur = node.parent
    }
    return rev.reverse()
  }

  let head = 0
  while (head < queue.length && visited.size < maxStates) {
    const curIndex = head
    const cur = queue[head++]
    const px = idxToX[cur.p]
    const py = idxToY[cur.p]

    for (const dir of SOKOBAN_DIRECTIONS) {
      const { x: dx, y: dy } = SOKOBAN_DIRECTION_DELTAS[dir]
      const nx = px + dx
      const ny = py + dy
      if (!isWalkableTerrain(terrain, nx, ny)) continue

      const nextPlayerIdx = cellToIdx[ny * cols + nx]
      const boxSlot = cur.boxes.indexOf(nextPlayerIdx)

      if (boxSlot !== -1) {
        const bx = nx + dx
        const by = ny + dy
        if (!isWalkableTerrain(terrain, bx, by)) continue

        const nextBoxIdx = cellToIdx[by * cols + bx]
        if (isDeadIdx[nextBoxIdx] || cur.boxes.includes(nextBoxIdx)) continue

        const nextBoxes = cur.boxes.slice()
        nextBoxes[boxSlot] = nextBoxIdx
        nextBoxes.sort((a, b) => a - b)

        if (isWon(nextBoxes)) {
          return {
            solvable: true,
            optimalMoves: cur.moves + 1,
            optimalPushes: cur.pushes + 1,
            path: reconstructPath(curIndex, dir),
            exploredStates: visited.size,
          }
        }

        if (has2x2FreezeAround(bx, by, nextBoxes)) continue

        const key = encodeState(nextPlayerIdx, nextBoxes)
        if (!visited.has(key)) {
          visited.add(key)
          queue.push({
            p: nextPlayerIdx,
            boxes: nextBoxes,
            moves: cur.moves + 1,
            pushes: cur.pushes + 1,
            parent: curIndex,
            dir,
          })
        }
      } else {
        const key = encodeState(nextPlayerIdx, cur.boxes)
        if (!visited.has(key)) {
          visited.add(key)
          queue.push({
            p: nextPlayerIdx,
            boxes: cur.boxes,
            moves: cur.moves + 1,
            pushes: cur.pushes,
            parent: curIndex,
            dir,
          })
        }
      }
    }
  }

  return {
    solvable: false,
    optimalMoves: -1,
    optimalPushes: -1,
    path: [],
    exploredStates: visited.size,
  }
}
