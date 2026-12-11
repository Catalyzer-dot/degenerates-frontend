export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT'
export type BoardMatrix = number[][]
export type TileDigitClass = 'digits1' | 'digits2' | 'digits3' | 'digits4' | 'digits5'

export interface TileEntity {
  id: number
  value: number
  row: number
  col: number
  isNew?: boolean
  isMerged?: boolean
}

export interface Game2048Snapshot {
  board: BoardMatrix
  score: number
}

export interface Game2048State {
  tiles: TileEntity[]
  mergingTiles: TileEntity[]
  nextTileId: number
  score: number
  bestScore: number
  maxTile: number
  gameStarted: boolean
  hasReached2048: boolean
  showWinOverlay: boolean
  gameOver: boolean
  history: Game2048Snapshot[]
}

export interface PersistedGame2048State {
  board: BoardMatrix
  score: number
  hasReached2048: boolean
  history: Game2048Snapshot[]
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export type Game2048Action =
  | { type: 'START_GAME' }
  | { type: 'MOVE'; direction: Direction; rng?: () => number }
  | { type: 'FINISH_MOVE_ANIMATION' }
  | { type: 'CLEAR_TILE_FLAGS' }
  | { type: 'CONTINUE_AFTER_WIN' }
  | { type: 'UNDO' }
  | { type: 'RESTART'; rng?: () => number }

export const GRID_SIZE = 4
export const WIN_TARGET = 2048
export const MAX_UNDO_STEPS = 3
export const SPAWN_TWO_PROBABILITY = 0.9

export const SWIPE_THRESHOLD_PX = 22
export const SWIPE_AXIS_RATIO_LOCK = 1.35

export const MOVE_ANIMATION_MS = 110
export const TILE_APPEAR_DELAY_MS = 60
export const TILE_APPEAR_DURATION_MS = 140
export const TILE_MERGE_DURATION_MS = 180
export const TILE_FLAGS_CLEANUP_MS = 220

export const BEST_SCORE_STORAGE_KEY = 'game2048:bestScore:v1'
export const GAME_STATE_STORAGE_KEY = 'game2048:state:v1'

export function isValidTileValue(value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 2) {
    return false
  }
  let current = value
  while (current > 1 && current % 2 === 0) {
    current /= 2
  }
  return current === 1
}

export function isValidCellValue(value: unknown): value is number {
  return value === 0 || isValidTileValue(value)
}

export function isValidBoardMatrix(board: unknown): board is BoardMatrix {
  if (!Array.isArray(board) || board.length !== GRID_SIZE) {
    return false
  }
  let nonZeroCount = 0
  for (let row = 0; row < GRID_SIZE; row++) {
    const line = board[row]
    if (!Array.isArray(line) || line.length !== GRID_SIZE) {
      return false
    }
    for (let col = 0; col < GRID_SIZE; col++) {
      const value = line[col]
      if (!isValidCellValue(value)) {
        return false
      }
      if (value > 0) {
        nonZeroCount++
      }
    }
  }
  return nonZeroCount > 0
}

export function isValidNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export function createEmptyBoard(): BoardMatrix {
  return Array.from({ length: GRID_SIZE }, () => Array<number>(GRID_SIZE).fill(0))
}

export function tilesToMatrix(tiles: readonly TileEntity[]): BoardMatrix {
  const matrix = createEmptyBoard()
  for (const tile of tiles) {
    if (tile.row >= 0 && tile.row < GRID_SIZE && tile.col >= 0 && tile.col < GRID_SIZE) {
      matrix[tile.row][tile.col] = tile.value
    }
  }
  return matrix
}

export function matrixToTiles(
  matrix: BoardMatrix,
  startId = 1
): { tiles: TileEntity[]; nextTileId: number } {
  const tiles: TileEntity[] = []
  let nextTileId = startId
  for (let row = 0; row < GRID_SIZE; row++) {
    for (let col = 0; col < GRID_SIZE; col++) {
      const value = matrix[row][col]
      if (value > 0) {
        tiles.push({
          id: nextTileId++,
          value,
          row,
          col,
          isNew: false,
          isMerged: false,
        })
      }
    }
  }
  return { tiles, nextTileId }
}

export function getMaxTileValue(tiles: readonly TileEntity[]): number {
  let max = 0
  for (const tile of tiles) {
    if (tile.value > max) {
      max = tile.value
    }
  }
  return max
}

export function getTileDigitClass(value: number): TileDigitClass {
  const digits = Math.abs(Math.trunc(value)).toString().length
  if (digits <= 1) return 'digits1'
  if (digits === 2) return 'digits2'
  if (digits === 3) return 'digits3'
  if (digits === 4) return 'digits4'
  return 'digits5'
}

export function hasReachedTarget(tiles: readonly TileEntity[], target = WIN_TARGET): boolean {
  return getMaxTileValue(tiles) >= target
}

export function isBoardGameOver(matrix: BoardMatrix): boolean {
  for (let row = 0; row < GRID_SIZE; row++) {
    for (let col = 0; col < GRID_SIZE; col++) {
      const value = matrix[row][col]
      if (value === 0) return false
      if (col < GRID_SIZE - 1 && value === matrix[row][col + 1]) return false
      if (row < GRID_SIZE - 1 && value === matrix[row + 1][col]) return false
    }
  }
  return true
}

export function isTilesGameOver(tiles: readonly TileEntity[]): boolean {
  if (tiles.length < GRID_SIZE * GRID_SIZE) {
    return false
  }
  return isBoardGameOver(tilesToMatrix(tiles))
}

export function spawnRandomTile(
  tiles: readonly TileEntity[],
  nextTileId: number,
  rng: () => number = Math.random
): { tile: TileEntity | null; nextTileId: number } {
  const occupied = new Set<number>()
  for (const tile of tiles) {
    occupied.add(tile.row * GRID_SIZE + tile.col)
  }

  const emptyCells: Array<[number, number]> = []
  for (let row = 0; row < GRID_SIZE; row++) {
    for (let col = 0; col < GRID_SIZE; col++) {
      if (!occupied.has(row * GRID_SIZE + col)) {
        emptyCells.push([row, col])
      }
    }
  }

  if (emptyCells.length === 0) {
    return { tile: null, nextTileId }
  }

  const cellIndex = Math.min(emptyCells.length - 1, Math.floor(rng() * emptyCells.length))
  const [row, col] = emptyCells[cellIndex]
  const value = rng() < SPAWN_TWO_PROBABILITY ? 2 : 4

  return {
    tile: {
      id: nextTileId,
      value,
      row,
      col,
      isNew: true,
      isMerged: false,
    },
    nextTileId: nextTileId + 1,
  }
}

export function createInitialTiles(
  startId = 1,
  rng: () => number = Math.random
): { tiles: TileEntity[]; nextTileId: number } {
  const tiles: TileEntity[] = []
  let nextTileId = startId

  for (let i = 0; i < 2; i++) {
    const spawned = spawnRandomTile(tiles, nextTileId, rng)
    if (spawned.tile) {
      tiles.push(spawned.tile)
      nextTileId = spawned.nextTileId
    }
  }

  return { tiles, nextTileId }
}

function getLineCoordinate(direction: Direction, line: number, step: number): [number, number] {
  switch (direction) {
    case 'LEFT':
      return [line, step]
    case 'RIGHT':
      return [line, GRID_SIZE - 1 - step]
    case 'UP':
      return [step, line]
    case 'DOWN':
      return [GRID_SIZE - 1 - step, line]
  }
}

export interface MoveTilesResult {
  tiles: TileEntity[]
  mergingTiles: TileEntity[]
  nextTileId: number
  moved: boolean
  scoreGained: number
}

export function moveTiles(
  tiles: readonly TileEntity[],
  direction: Direction,
  nextTileId: number
): MoveTilesResult {
  const grid: Array<Array<TileEntity | null>> = Array.from({ length: GRID_SIZE }, () =>
    Array<TileEntity | null>(GRID_SIZE).fill(null)
  )

  for (const tile of tiles) {
    grid[tile.row][tile.col] = tile
  }

  const nextTiles: TileEntity[] = []
  const mergingTiles: TileEntity[] = []
  let currentId = nextTileId
  let moved = false
  let scoreGained = 0

  for (let line = 0; line < GRID_SIZE; line++) {
    const lineTiles: TileEntity[] = []
    for (let step = 0; step < GRID_SIZE; step++) {
      const [row, col] = getLineCoordinate(direction, line, step)
      const tile = grid[row][col]
      if (tile !== null) {
        lineTiles.push(tile)
      }
    }

    let targetStep = 0
    for (let index = 0; index < lineTiles.length; index++) {
      const current = lineTiles[index]
      const next = index + 1 < lineTiles.length ? lineTiles[index + 1] : null
      const [targetRow, targetCol] = getLineCoordinate(direction, line, targetStep)

      if (next !== null && current.value === next.value) {
        const mergedValue = current.value * 2
        mergingTiles.push(
          {
            id: current.id,
            value: current.value,
            row: targetRow,
            col: targetCol,
            isNew: false,
            isMerged: false,
          },
          {
            id: next.id,
            value: next.value,
            row: targetRow,
            col: targetCol,
            isNew: false,
            isMerged: false,
          }
        )
        nextTiles.push({
          id: currentId++,
          value: mergedValue,
          row: targetRow,
          col: targetCol,
          isNew: false,
          isMerged: true,
        })
        scoreGained += mergedValue
        moved = true
        index++
      } else {
        if (current.row !== targetRow || current.col !== targetCol) {
          moved = true
        }
        nextTiles.push({
          id: current.id,
          value: current.value,
          row: targetRow,
          col: targetCol,
          isNew: false,
          isMerged: false,
        })
      }

      targetStep++
    }
  }

  return {
    tiles: nextTiles,
    mergingTiles,
    nextTileId: currentId,
    moved,
    scoreGained,
  }
}

export function canMoveInDirection(tiles: readonly TileEntity[], direction: Direction): boolean {
  const matrix = tilesToMatrix(tiles)
  for (let line = 0; line < GRID_SIZE; line++) {
    let prevValue = 0
    let sawEmpty = false
    for (let step = 0; step < GRID_SIZE; step++) {
      const [row, col] = getLineCoordinate(direction, line, step)
      const value = matrix[row][col]
      if (value === 0) {
        sawEmpty = true
      } else {
        if (sawEmpty) return true
        if (prevValue === value) return true
        prevValue = value
      }
    }
  }
  return false
}

export function resolveSwipeDirection(deltaX: number, deltaY: number): Direction | null {
  const absDx = Math.abs(deltaX)
  const absDy = Math.abs(deltaY)
  const primary = Math.max(absDx, absDy)
  const secondary = Math.min(absDx, absDy)

  if (primary < SWIPE_THRESHOLD_PX) {
    return null
  }

  if (primary / Math.max(1, secondary) <= SWIPE_AXIS_RATIO_LOCK) {
    return null
  }

  if (absDx > absDy) {
    return deltaX > 0 ? 'RIGHT' : 'LEFT'
  }
  return deltaY > 0 ? 'DOWN' : 'UP'
}

export function isOverlayLocked(
  state: Pick<Game2048State, 'showWinOverlay' | 'gameOver'>
): boolean {
  return state.showWinOverlay || state.gameOver
}

export function createFreshGameState(options?: {
  bestScore?: number
  gameStarted?: boolean
  rng?: () => number
}): Game2048State {
  const { tiles, nextTileId } = createInitialTiles(1, options?.rng)
  const bestScore = options?.bestScore ?? 0
  return {
    tiles,
    mergingTiles: [],
    nextTileId,
    score: 0,
    bestScore,
    maxTile: getMaxTileValue(tiles),
    gameStarted: options?.gameStarted ?? false,
    hasReached2048: false,
    showWinOverlay: false,
    gameOver: false,
    history: [],
  }
}

function getDefaultStorage(): StorageLike | null {
  try {
    const candidate = (globalThis as { localStorage?: StorageLike }).localStorage
    if (
      candidate &&
      typeof candidate.getItem === 'function' &&
      typeof candidate.setItem === 'function' &&
      typeof candidate.removeItem === 'function'
    ) {
      return candidate
    }
  } catch {
    return null
  }
  return null
}

export function loadBestScore(storage: StorageLike | null = getDefaultStorage()): number {
  if (!storage) return 0
  try {
    const raw = storage.getItem(BEST_SCORE_STORAGE_KEY)
    if (raw === null) return 0
    const parsed: unknown = JSON.parse(raw)
    return isValidNonNegativeInt(parsed) ? parsed : 0
  } catch {
    return 0
  }
}

export function saveBestScore(
  bestScore: number,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage || !isValidNonNegativeInt(bestScore)) return
  try {
    storage.setItem(BEST_SCORE_STORAGE_KEY, JSON.stringify(bestScore))
  } catch {
    // Ignore storage write failures (e.g. private browsing / quota exceeded)
  }
}

function isValidSnapshot(snapshot: unknown): snapshot is Game2048Snapshot {
  if (!snapshot || typeof snapshot !== 'object') {
    return false
  }
  const record = snapshot as Record<string, unknown>
  return isValidBoardMatrix(record.board) && isValidNonNegativeInt(record.score)
}

export function parsePersistedGameState(raw: string | null): PersistedGame2048State | null {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') {
      return null
    }
    const record = parsed as Record<string, unknown>
    if (
      !isValidBoardMatrix(record.board) ||
      !isValidNonNegativeInt(record.score) ||
      typeof record.hasReached2048 !== 'boolean'
    ) {
      return null
    }
    if (isBoardGameOver(record.board)) {
      return null
    }

    let history: Game2048Snapshot[] = []
    if (record.history !== undefined) {
      if (!Array.isArray(record.history)) {
        return null
      }
      const validatedHistory: Game2048Snapshot[] = []
      for (const item of record.history) {
        if (!isValidSnapshot(item)) {
          return null
        }
        validatedHistory.push({
          board: item.board.map((row) => [...row]),
          score: item.score,
        })
      }
      history = validatedHistory.slice(-MAX_UNDO_STEPS)
    }

    return {
      board: record.board.map((row) => [...row]),
      score: record.score,
      hasReached2048: record.hasReached2048,
      history,
    }
  } catch {
    return null
  }
}

export function loadPersistedGameState(
  storage: StorageLike | null = getDefaultStorage()
): PersistedGame2048State | null {
  if (!storage) return null
  try {
    const raw = storage.getItem(GAME_STATE_STORAGE_KEY)
    const parsed = parsePersistedGameState(raw)
    if (raw !== null && parsed === null) {
      storage.removeItem(GAME_STATE_STORAGE_KEY)
    }
    return parsed
  } catch {
    return null
  }
}

export function savePersistedGameState(
  state: Game2048State,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return
  try {
    saveBestScore(state.bestScore, storage)
    if (state.gameOver || !state.gameStarted) {
      storage.removeItem(GAME_STATE_STORAGE_KEY)
      return
    }
    const payload: PersistedGame2048State = {
      board: tilesToMatrix(state.tiles),
      score: state.score,
      hasReached2048: state.hasReached2048,
      history: state.history.slice(-MAX_UNDO_STEPS),
    }
    storage.setItem(GAME_STATE_STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // Ignore storage write failures
  }
}

export function initializeGame2048State(
  storage: StorageLike | null = getDefaultStorage(),
  rng: () => number = Math.random
): Game2048State {
  const savedBestScore = loadBestScore(storage)
  const savedGame = loadPersistedGameState(storage)

  if (savedGame) {
    const { tiles, nextTileId } = matrixToTiles(savedGame.board, 1)
    const maxTile = getMaxTileValue(tiles)
    return {
      tiles,
      mergingTiles: [],
      nextTileId,
      score: savedGame.score,
      bestScore: Math.max(savedBestScore, savedGame.score),
      maxTile,
      gameStarted: true,
      hasReached2048: savedGame.hasReached2048 || maxTile >= WIN_TARGET,
      showWinOverlay: false,
      gameOver: false,
      history: savedGame.history,
    }
  }

  return createFreshGameState({
    bestScore: savedBestScore,
    gameStarted: false,
    rng,
  })
}

export function game2048Reducer(state: Game2048State, action: Game2048Action): Game2048State {
  switch (action.type) {
    case 'START_GAME': {
      if (state.gameStarted || state.gameOver) {
        return state
      }
      return {
        ...state,
        gameStarted: true,
      }
    }

    case 'MOVE': {
      if (isOverlayLocked(state)) {
        return state
      }

      const result = moveTiles(state.tiles, action.direction, state.nextTileId)
      if (!result.moved) {
        if (!state.gameStarted) {
          return {
            ...state,
            gameStarted: true,
          }
        }
        return state
      }

      const snapshot: Game2048Snapshot = {
        board: tilesToMatrix(state.tiles),
        score: state.score,
      }

      const spawned = spawnRandomTile(result.tiles, result.nextTileId, action.rng)
      const nextTiles = spawned.tile ? [...result.tiles, spawned.tile] : result.tiles
      const nextScore = state.score + result.scoreGained
      const nextBestScore = Math.max(state.bestScore, nextScore)
      const nextMaxTile = getMaxTileValue(nextTiles)
      const nextGameOver = isTilesGameOver(nextTiles)
      const reached2048Now = !state.hasReached2048 && nextMaxTile >= WIN_TARGET
      const nextHasReached2048 = state.hasReached2048 || nextMaxTile >= WIN_TARGET
      const nextShowWinOverlay = reached2048Now && !nextGameOver
      const nextHistory = [...state.history, snapshot].slice(-MAX_UNDO_STEPS)

      return {
        tiles: nextTiles,
        mergingTiles: result.mergingTiles,
        nextTileId: spawned.nextTileId,
        score: nextScore,
        bestScore: nextBestScore,
        maxTile: nextMaxTile,
        gameStarted: true,
        hasReached2048: nextHasReached2048,
        showWinOverlay: nextShowWinOverlay,
        gameOver: nextGameOver,
        history: nextHistory,
      }
    }

    case 'FINISH_MOVE_ANIMATION': {
      if (state.mergingTiles.length === 0) {
        return state
      }
      return {
        ...state,
        mergingTiles: [],
      }
    }

    case 'CLEAR_TILE_FLAGS': {
      let hasTransientFlag = false
      for (const tile of state.tiles) {
        if (tile.isNew || tile.isMerged) {
          hasTransientFlag = true
          break
        }
      }
      if (!hasTransientFlag) {
        return state
      }
      return {
        ...state,
        tiles: state.tiles.map((tile) =>
          tile.isNew || tile.isMerged ? { ...tile, isNew: false, isMerged: false } : tile
        ),
      }
    }

    case 'CONTINUE_AFTER_WIN': {
      if (!state.showWinOverlay) {
        return state
      }
      return {
        ...state,
        showWinOverlay: false,
      }
    }

    case 'UNDO': {
      if (!state.gameStarted || isOverlayLocked(state) || state.history.length === 0) {
        return state
      }

      const previousSnapshot = state.history[state.history.length - 1]
      const { tiles, nextTileId } = matrixToTiles(previousSnapshot.board, state.nextTileId)

      return {
        ...state,
        tiles,
        mergingTiles: [],
        nextTileId,
        score: previousSnapshot.score,
        maxTile: getMaxTileValue(tiles),
        showWinOverlay: false,
        gameOver: false,
        history: state.history.slice(0, -1),
      }
    }

    case 'RESTART': {
      return createFreshGameState({
        bestScore: state.bestScore,
        gameStarted: true,
        rng: action.rng,
      })
    }
  }
}
