import assert from 'node:assert/strict'
import test from 'node:test'
import {
  AUTO_SHUFFLE_MESSAGE,
  GRID_COLS,
  GRID_ROWS,
  LEVEL_CONFIGS,
  MATCH3_CONFIG,
  MATCH3_TILE_TYPES,
  TOTAL_PAIRS,
  TOTAL_TILES,
  buildGrid,
  computeLevelClearBonus,
  computeMatchScore,
  createInitialMatch3State,
  createLevelTiles,
  ensureSolvableTiles,
  findAnyValidPair,
  findConnectPath,
  findNextFocusableTileIndex,
  formatCountdown,
  gridPointToSvgPoint,
  match3Reducer,
  pathToSvgPointsAttr,
  shuffleUnmatchedTiles,
  type Match3GameState,
  type Match3Tile,
} from '../src/components/MiniGames/match3Engine.ts'

function makeBoard(
  entries: ReadonlyArray<{ row: number; col: number; type: string }>,
  rows = GRID_ROWS,
  cols = GRID_COLS
): Match3Tile[] {
  const byPos = new Map<string, string>()
  for (const entry of entries) {
    byPos.set(`${entry.row},${entry.col}`, entry.type)
  }

  const tiles: Match3Tile[] = []
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const id = row * cols + col
      const type = byPos.get(`${row},${col}`)
      if (type !== undefined) {
        tiles.push({
          id,
          row,
          col,
          type,
          symbol: type,
          label: type,
          isMatched: false,
        })
      } else {
        tiles.push({
          id,
          row,
          col,
          type: 'empty',
          symbol: '',
          label: '',
          isMatched: true,
        })
      }
    }
  }
  return tiles
}

function makePlayingState(
  tiles: Match3Tile[],
  overrides: Partial<Match3GameState> = {}
): Match3GameState {
  const matchedTiles = tiles.filter((t) => t.isMatched).length
  const base = createInitialMatch3State(1, () => 0.25)
  return {
    ...base,
    status: 'playing',
    tiles,
    matchedPairs: Math.floor(matchedTiles / 2),
    ...overrides,
  }
}

test('DEV-01: 0-turn straight lines, 1-turn L-shapes, 2-turn interior & outer runway routing', () => {
  // 0-turn horizontal & vertical (adjacent and spaced)
  const tiles0 = makeBoard([
    { row: 2, col: 1, type: 'A' },
    { row: 2, col: 5, type: 'A' },
    { row: 1, col: 7, type: 'B' },
    { row: 6, col: 7, type: 'B' },
    { row: 2, col: 3, type: 'X' }, // blocks A straight line
  ])
  const grid0 = buildGrid(tiles0)
  const bPath = findConnectPath(grid0, tiles0[1 * GRID_COLS + 7], tiles0[6 * GRID_COLS + 7])
  assert.ok(bPath !== null)
  assert.equal(bPath.turns, 0)
  assert.equal(bPath.manhattanLength, 5)
  assert.deepEqual(bPath.points, [
    { row: 1, col: 7 },
    { row: 6, col: 7 },
  ])

  // A at (2,1) and (2,5) blocked at (2,3) -> must use 2-turn U-shape via row 1 or row 3 (length 1+4+1 = 6)
  const aPath = findConnectPath(grid0, tiles0[2 * GRID_COLS + 1], tiles0[2 * GRID_COLS + 5])
  assert.ok(aPath !== null)
  assert.equal(aPath.turns, 2)
  assert.equal(aPath.manhattanLength, 6)

  // 1-turn L-shape with one corner blocked and the other clear
  const tiles1 = makeBoard([
    { row: 1, col: 1, type: 'A' },
    { row: 4, col: 5, type: 'A' },
    { row: 1, col: 5, type: 'X' }, // blocks upper-right corner (1,5)
  ])
  const grid1 = buildGrid(tiles1)
  const lPath = findConnectPath(grid1, tiles1[1 * GRID_COLS + 1], tiles1[4 * GRID_COLS + 5])
  assert.ok(lPath !== null)
  assert.equal(lPath.turns, 1)
  assert.equal(lPath.manhattanLength, 7)
  assert.deepEqual(lPath.points, [
    { row: 1, col: 1 },
    { row: 4, col: 1 },
    { row: 4, col: 5 },
  ])

  // 2-turn outer virtual runway along top (r = -1) when interior is blocked
  const tilesOuterTop = makeBoard([
    { row: 0, col: 2, type: 'A' },
    { row: 0, col: 6, type: 'A' },
    { row: 0, col: 4, type: 'X' },
    { row: 1, col: 2, type: 'X' },
    { row: 1, col: 6, type: 'X' },
  ])
  const gridOuterTop = buildGrid(tilesOuterTop)
  const topRunwayPath = findConnectPath(
    gridOuterTop,
    tilesOuterTop[0 * GRID_COLS + 2],
    tilesOuterTop[0 * GRID_COLS + 6]
  )
  assert.ok(topRunwayPath !== null)
  assert.equal(topRunwayPath.turns, 2)
  assert.equal(topRunwayPath.manhattanLength, 6)
  assert.deepEqual(topRunwayPath.points, [
    { row: 0, col: 2 },
    { row: -1, col: 2 },
    { row: -1, col: 6 },
    { row: 0, col: 6 },
  ])

  // 2-turn outer virtual runway along right edge (c = GRID_COLS = 10)
  const tilesOuterRight = makeBoard([
    { row: 1, col: 9, type: 'C' },
    { row: 5, col: 9, type: 'C' },
    { row: 3, col: 9, type: 'X' },
    { row: 1, col: 8, type: 'X' },
    { row: 5, col: 8, type: 'X' },
  ])
  const gridOuterRight = buildGrid(tilesOuterRight)
  const rightRunwayPath = findConnectPath(
    gridOuterRight,
    tilesOuterRight[1 * GRID_COLS + 9],
    tilesOuterRight[5 * GRID_COLS + 9]
  )
  assert.ok(rightRunwayPath !== null)
  assert.equal(rightRunwayPath.turns, 2)
  assert.deepEqual(rightRunwayPath.points, [
    { row: 1, col: 9 },
    { row: 1, col: 10 },
    { row: 5, col: 10 },
    { row: 5, col: 9 },
  ])
})

test('DEV-01: 2-turn pathfinder strictly returns the shortest Manhattan path among multiple valid 2-turn routes', () => {
  // A at (0, 2) and (0, 5), blocked directly at (0, 3) and blocked at (1, 2) & (2, 2)
  // Top outer runway r = -1 has length |(-1)-0| + |5-2| + |0-(-1)| = 1 + 3 + 1 = 5
  // Interior row r = 3 would have length 3 + 3 + 3 = 9
  const tiles = makeBoard([
    { row: 0, col: 2, type: 'A' },
    { row: 0, col: 5, type: 'A' },
    { row: 0, col: 3, type: 'X' },
    { row: 1, col: 2, type: 'X' },
    { row: 2, col: 2, type: 'X' },
  ])
  const grid = buildGrid(tiles)
  const path = findConnectPath(grid, tiles[2], tiles[5])
  assert.ok(path !== null)
  assert.equal(path.turns, 2)
  assert.equal(path.manhattanLength, 5)
  assert.deepEqual(path.points, [
    { row: 0, col: 2 },
    { row: -1, col: 2 },
    { row: -1, col: 5 },
    { row: 0, col: 5 },
  ])

  // Reverse scenario: A at (4, 1) and (4, 4), blocked at (4, 2); row 3 blocked at (3, 1); row 5 clear
  // Row 5 length = 1 + 3 + 1 = 5 vs row 2 length = 2 + 3 + 2 = 7 -> must pick row 5!
  const tiles2 = makeBoard([
    { row: 4, col: 1, type: 'A' },
    { row: 4, col: 4, type: 'A' },
    { row: 4, col: 2, type: 'X' },
    { row: 3, col: 1, type: 'X' },
  ])
  const grid2 = buildGrid(tiles2)
  const path2 = findConnectPath(grid2, tiles2[4 * GRID_COLS + 1], tiles2[4 * GRID_COLS + 4])
  assert.ok(path2 !== null)
  assert.equal(path2.turns, 2)
  assert.equal(path2.manhattanLength, 5)
  assert.deepEqual(path2.points, [
    { row: 4, col: 1 },
    { row: 5, col: 1 },
    { row: 5, col: 4 },
    { row: 4, col: 4 },
  ])
})

test('DEV-01 golden verification: >= 3-turn topologies including corner and interior 2x2 AB/BA strictly return null', () => {
  // 1. Top-left corner 2x2 AB/BA facing outer virtual runway (entire rest of board is empty!)
  const cornerTopLeft = makeBoard([
    { row: 0, col: 0, type: 'A' },
    { row: 0, col: 1, type: 'B' },
    { row: 1, col: 0, type: 'B' },
    { row: 1, col: 1, type: 'A' },
  ])
  const gridTL = buildGrid(cornerTopLeft)
  assert.equal(
    findConnectPath(gridTL, cornerTopLeft[0], cornerTopLeft[1 * GRID_COLS + 1]),
    null,
    'Corner 2x2 diagonal A->A requires 3 turns via outer runway and MUST be rejected'
  )
  assert.equal(
    findConnectPath(gridTL, cornerTopLeft[1], cornerTopLeft[1 * GRID_COLS + 0]),
    null,
    'Corner 2x2 diagonal B->B requires 3 turns via outer runway and MUST be rejected'
  )
  assert.equal(findAnyValidPair(cornerTopLeft), null)

  // 2. Bottom-right corner 2x2 AB/BA facing outer runway
  const cornerBottomRight = makeBoard([
    { row: 6, col: 8, type: 'A' },
    { row: 6, col: 9, type: 'B' },
    { row: 7, col: 8, type: 'B' },
    { row: 7, col: 9, type: 'A' },
  ])
  assert.equal(findAnyValidPair(cornerBottomRight), null)

  // 3. Interior 2x2 AB/BA surrounded by blockers
  const interiorSurrounded = makeBoard([
    { row: 2, col: 3, type: 'X' },
    { row: 2, col: 4, type: 'X' },
    { row: 2, col: 5, type: 'X' },
    { row: 2, col: 6, type: 'X' },
    { row: 3, col: 3, type: 'X' },
    { row: 3, col: 4, type: 'A' },
    { row: 3, col: 5, type: 'B' },
    { row: 3, col: 6, type: 'X' },
    { row: 4, col: 3, type: 'X' },
    { row: 4, col: 4, type: 'B' },
    { row: 4, col: 5, type: 'A' },
    { row: 4, col: 6, type: 'X' },
    { row: 5, col: 3, type: 'X' },
    { row: 5, col: 4, type: 'X' },
    { row: 5, col: 5, type: 'X' },
    { row: 5, col: 6, type: 'X' },
  ])
  const gridInterior = buildGrid(interiorSurrounded)
  assert.equal(
    findConnectPath(
      gridInterior,
      interiorSurrounded[3 * GRID_COLS + 4],
      interiorSurrounded[4 * GRID_COLS + 5]
    ),
    null
  )
  assert.equal(
    findConnectPath(
      gridInterior,
      interiorSurrounded[3 * GRID_COLS + 5],
      interiorSurrounded[4 * GRID_COLS + 4]
    ),
    null
  )

  // 4. Different types or matched tiles return null
  const diffTypes = makeBoard([
    { row: 0, col: 0, type: 'A' },
    { row: 0, col: 1, type: 'B' },
  ])
  assert.equal(findConnectPath(buildGrid(diffTypes), diffTypes[0], diffTypes[1]), null)
  assert.equal(findConnectPath(buildGrid(diffTypes), diffTypes[0], diffTypes[0]), null)
})

test('DEV-03: deadlock detection and auto-shuffle unlock extreme 2x2 AB/BA deterministically while preserving topology', () => {
  const deadlocked = makeBoard([
    { row: 0, col: 0, type: 'A' },
    { row: 0, col: 1, type: 'B' },
    { row: 1, col: 0, type: 'B' },
    { row: 1, col: 1, type: 'A' },
  ])
  assert.equal(findAnyValidPair(deadlocked), null)

  // Even with a pathological constant RNG returning 0 every time, deterministic fallback MUST unlock!
  const result = ensureSolvableTiles(deadlocked, () => 0)
  assert.equal(result.didAutoShuffle, true)
  assert.notEqual(findAnyValidPair(result.tiles), null)

  // Exact matched/unmatched slot topology must remain unchanged
  for (let i = 0; i < TOTAL_TILES; i += 1) {
    assert.equal(result.tiles[i].isMatched, deadlocked[i].isMatched)
    assert.equal(result.tiles[i].row, deadlocked[i].row)
    assert.equal(result.tiles[i].col, deadlocked[i].col)
  }

  // Triggering a match that leaves a 2x2 AB/BA deadlock auto-shuffles with toast & zero penalty
  const leadsToDeadlock = makeBoard([
    { row: 0, col: 0, type: 'A' },
    { row: 0, col: 1, type: 'B' },
    { row: 1, col: 0, type: 'B' },
    { row: 1, col: 1, type: 'A' },
    { row: 5, col: 2, type: 'C' },
    { row: 5, col: 3, type: 'C' },
  ])
  let state = makePlayingState(leadsToDeadlock, { score: 200, shufflesLeft: 2 })
  state = match3Reducer(state, { type: 'SELECT_TILE', tileId: 5 * GRID_COLS + 2 })
  state = match3Reducer(state, {
    type: 'SELECT_TILE',
    tileId: 5 * GRID_COLS + 3,
    rng: () => 0,
  })

  assert.equal(state.autoShuffleCount, 1)
  assert.equal(state.autoShuffleNotice?.message, AUTO_SHUFFLE_MESSAGE)
  assert.equal(state.shufflesLeft, 2, 'Auto-shuffle must NOT consume manual shuffle quota')
  assert.equal(state.score, 300, 'Auto-shuffle must NOT deduct score (200 + 100)')
  assert.notEqual(findAnyValidPair(state.tiles), null)

  // Unmatched cells remain strictly at (0,0), (0,1), (1,0), (1,1)
  const unmatchedIds = state.tiles.filter((t) => !t.isMatched).map((t) => t.id)
  assert.deepEqual(unmatchedIds, [0, 1, GRID_COLS, GRID_COLS + 1])
})

test('DEV-02 & DEV-04: zero-blocking rapid combo elimination, independent activeEffects queue, roundId guards & 40-pair count', () => {
  // Verify all 3 levels generate 80 tiles = 40 pairs with exact type counts and even distribution
  for (const level of [1, 2, 3] as const) {
    const tiles = createLevelTiles(level)
    assert.equal(tiles.length, TOTAL_TILES)
    const counts = new Map<string, number>()
    for (const tile of tiles) {
      assert.equal(tile.isMatched, false)
      counts.set(tile.type, (counts.get(tile.type) ?? 0) + 1)
    }
    assert.equal(counts.size, LEVEL_CONFIGS[level].typeCount)
    for (const count of counts.values()) {
      assert.equal(count % 2, 0)
    }
    assert.notEqual(findAnyValidPair(tiles), null)
  }
  assert.equal(TOTAL_PAIRS, 40)
  assert.ok(MATCH3_TILE_TYPES.length >= 14)

  // Rapid consecutive matches without waiting for 220ms effect timer
  const tiles = makeBoard([
    { row: 0, col: 0, type: 'A' },
    { row: 0, col: 1, type: 'A' },
    { row: 2, col: 0, type: 'B' },
    { row: 2, col: 1, type: 'B' },
    { row: 4, col: 0, type: 'C' },
    { row: 4, col: 1, type: 'C' },
  ])
  let state = makePlayingState(tiles)

  // Pair 1: A(0,0) + A(0,1)
  state = match3Reducer(state, { type: 'SELECT_TILE', tileId: 0 })
  assert.equal(state.selectedId, 0)
  state = match3Reducer(state, { type: 'SELECT_TILE', tileId: 1 })
  assert.equal(state.tiles[0].isMatched, true)
  assert.equal(state.tiles[1].isMatched, true)
  assert.equal(state.selectedId, null)
  assert.equal(state.matchedPairs, 38) // 37 pre-matched + 1
  assert.equal(state.activeEffects.length, 1)
  const effect1Id = state.activeEffects[0].id

  // Clicking already matched tile is a safe no-op (cannot double-score or orphan tiles)
  const duplicateClick = match3Reducer(state, { type: 'SELECT_TILE', tileId: 1 })
  assert.equal(duplicateClick, state)

  // Immediately match Pair 2: B(2,0) + B(2,1) while effect 1 is still active!
  state = match3Reducer(state, { type: 'SELECT_TILE', tileId: 2 * GRID_COLS + 0 })
  state = match3Reducer(state, { type: 'SELECT_TILE', tileId: 2 * GRID_COLS + 1 })
  assert.equal(state.tiles[2 * GRID_COLS + 0].isMatched, true)
  assert.equal(state.tiles[2 * GRID_COLS + 1].isMatched, true)
  assert.equal(state.matchedPairs, 39)
  assert.equal(state.activeEffects.length, 2)
  const effect2Id = state.activeEffects[1].id

  // Removing effect 1 keeps effect 2 alive
  state = match3Reducer(state, {
    type: 'REMOVE_EFFECT',
    roundId: state.roundId,
    effectId: effect1Id,
  })
  assert.equal(state.activeEffects.length, 1)
  assert.equal(state.activeEffects[0].id, effect2Id)

  // Stale roundId is ignored
  const staleRemove = match3Reducer(state, {
    type: 'REMOVE_EFFECT',
    roundId: state.roundId + 99,
    effectId: effect2Id,
  })
  assert.equal(staleRemove, state)
})

test('DEV-05 & DEV-03: hint does not hijack selectedId, enforces quotas/cooldowns/0-score floor, and clears on interactions', () => {
  const tiles = makeBoard([
    { row: 0, col: 0, type: 'A' },
    { row: 0, col: 1, type: 'A' },
    { row: 3, col: 3, type: 'B' },
    { row: 3, col: 4, type: 'B' },
  ])
  let state = makePlayingState(tiles, { score: 30 })

  // Player selects B at (3, 3) first
  state = match3Reducer(state, { type: 'SELECT_TILE', tileId: 3 * GRID_COLS + 3 })
  assert.equal(state.selectedId, 3 * GRID_COLS + 3)

  // Trigger Hint: MUST preserve selectedId, floor score at 0, start 3000ms cooldown, set hintPair/hintPath
  state = match3Reducer(state, { type: 'USE_HINT' })
  assert.equal(state.selectedId, 3 * GRID_COLS + 3, 'Hint must NEVER hijack selectedId')
  assert.equal(state.hintsLeft, 2)
  assert.equal(state.hintCooldownMs, 3000)
  assert.equal(state.score, 0, 'Score must clamp at floor 0')
  assert.notEqual(state.hintPair, null)
  assert.ok(state.hintPath !== null && state.hintPath.length >= 2)

  // Hint cannot be spammed during 3s cooldown
  const blockedHint = match3Reducer(state, { type: 'USE_HINT' })
  assert.equal(blockedHint, state)

  // Pause immediately clears hintPair & hintPath
  const paused = match3Reducer(state, { type: 'PAUSE' })
  assert.equal(paused.status, 'paused')
  assert.equal(paused.hintPair, null)
  assert.equal(paused.hintPath, null)

  // Resume, advance 3000ms -> cooldown expires, use Hint again, then clicking a tile clears hint
  state = match3Reducer(paused, { type: 'RESUME' })
  state = match3Reducer(state, { type: 'TICK', roundId: state.roundId, deltaMs: 3000 })
  assert.equal(state.hintCooldownMs, 0)
  state = match3Reducer(state, { type: 'USE_HINT' })
  assert.equal(state.hintsLeft, 1)
  assert.notEqual(state.hintPair, null)

  state = match3Reducer(state, { type: 'SELECT_TILE', tileId: 0 })
  assert.equal(state.hintPair, null)
  assert.equal(state.hintPath, null)

  // Manual shuffle: costs 80 (clamped to 0), 5s cooldown, 2 uses per level, clears selectedId & hint
  state = match3Reducer(state, { type: 'TICK', roundId: state.roundId, deltaMs: 3000 })
  state = match3Reducer(state, { type: 'USE_HINT' })
  assert.notEqual(state.hintPair, null)
  state = { ...state, score: 120, selectedId: 0 }

  state = match3Reducer(state, { type: 'USE_SHUFFLE', rng: () => 0.4 })
  assert.equal(state.shufflesLeft, 1)
  assert.equal(state.shuffleCooldownMs, 5000)
  assert.equal(state.score, 40)
  assert.equal(state.selectedId, null)
  assert.equal(state.hintPair, null)
  assert.equal(state.hintPath, null)
  assert.notEqual(findAnyValidPair(state.tiles), null)

  // Cooldown blocks immediate second shuffle
  assert.equal(match3Reducer(state, { type: 'USE_SHUFFLE' }), state)

  // After 5s cooldown, second shuffle succeeds and floors score at 0 (40 - 80 -> 0)
  state = match3Reducer(state, { type: 'TICK', roundId: state.roundId, deltaMs: 5000 })
  state = match3Reducer(state, { type: 'USE_SHUFFLE', rng: () => 0.6 })
  assert.equal(state.shufflesLeft, 0)
  assert.equal(state.score, 0)

  // 3rd shuffle rejected after quota exhausted
  state = match3Reducer(state, { type: 'TICK', roundId: state.roundId, deltaMs: 5000 })
  assert.equal(match3Reducer(state, { type: 'USE_SHUFFLE' }), state)
})

test('Scoring, 3.2s combo window with pause freeze & x5 cap, +1.5s time cap, and 3-level progression', () => {
  assert.equal(computeMatchScore(1, 0), 100)
  assert.equal(computeMatchScore(1, 1), 110)
  assert.equal(computeMatchScore(1, 2), 125)
  assert.equal(computeMatchScore(5, 2), 525)
  assert.equal(computeMatchScore(9, 0), 500) // capped at x5

  assert.equal(computeLevelClearBonus(100_000, 1), 2500)
  assert.equal(computeLevelClearBonus(60_500, 2), 2210) // round(60.5 * 20) + 1000 = 1210 + 1000
  assert.equal(computeLevelClearBonus(50_000, 3), 2500) // 1000 + 1500

  // Set up 7 pairs so we can test combo 1 -> 2 -> 3 -> 4 -> 5 -> 5 (cap) and pause freeze
  const pairs: Array<{ row: number; col: number; type: string }> = [
    { row: 0, col: 0, type: 'A' },
    { row: 0, col: 1, type: 'A' },
    { row: 1, col: 0, type: 'B' },
    { row: 1, col: 1, type: 'B' },
    { row: 2, col: 0, type: 'C' },
    { row: 2, col: 1, type: 'C' },
    { row: 3, col: 0, type: 'D' },
    { row: 3, col: 1, type: 'D' },
    { row: 4, col: 0, type: 'E' },
    { row: 4, col: 1, type: 'E' },
    { row: 5, col: 0, type: 'F' },
    { row: 5, col: 1, type: 'F' },
    { row: 6, col: 0, type: 'G' },
    { row: 6, col: 1, type: 'G' },
  ]
  let state = makePlayingState(makeBoard(pairs), { remainingTimeMs: 149_000 })

  // Match 1 (0 turns): combo=1 (+100), time 149_000 + 1_500 -> capped at 150_000!
  state = match3Reducer(state, { type: 'SELECT_TILE', tileId: 0 })
  state = match3Reducer(state, { type: 'SELECT_TILE', tileId: 1 })
  assert.equal(state.combo, 1)
  assert.equal(state.score, 100)
  assert.equal(state.remainingTimeMs, MATCH3_CONFIG.timeLimitMs)

  // Advance 2000ms, then PAUSE and attempt ticks (must be frozen!), then RESUME and advance 1200ms (total 3200ms boundary)
  state = match3Reducer(state, { type: 'TICK', roundId: state.roundId, deltaMs: 2000 })
  state = match3Reducer(state, { type: 'PAUSE' })
  state = match3Reducer(state, { type: 'TICK', roundId: state.roundId, deltaMs: 60_000 })
  assert.equal(state.activePlayMs, 2000)
  assert.equal(state.remainingTimeMs, 148_000)
  state = match3Reducer(state, { type: 'RESUME' })
  state = match3Reducer(state, { type: 'TICK', roundId: state.roundId, deltaMs: 1200 })

  // Match 2 at exactly 3200ms active play since Match 1 -> combo = 2 (+200)
  state = match3Reducer(state, { type: 'SELECT_TILE', tileId: 1 * GRID_COLS + 0 })
  state = match3Reducer(state, { type: 'SELECT_TILE', tileId: 1 * GRID_COLS + 1 })
  assert.equal(state.combo, 2)
  assert.equal(state.score, 300)

  // Matches 3, 4, 5, 6 within 1000ms each -> combos 3, 4, 5, 5 (capped)
  for (const [row, expectedCombo] of [
    [2, 3],
    [3, 4],
    [4, 5],
    [5, 5],
  ] as const) {
    state = match3Reducer(state, { type: 'TICK', roundId: state.roundId, deltaMs: 1000 })
    state = match3Reducer(state, { type: 'SELECT_TILE', tileId: row * GRID_COLS + 0 })
    state = match3Reducer(state, { type: 'SELECT_TILE', tileId: row * GRID_COLS + 1 })
    assert.equal(state.combo, expectedCombo)
  }
  assert.equal(state.maxCombo, 5)

  // Wait 3300ms (> 3200ms) -> combo expires back to 0, then final pair clears Level 1!
  state = match3Reducer(state, { type: 'TICK', roundId: state.roundId, deltaMs: 3300 })
  assert.equal(state.combo, 0)
  const scoreBeforeClear = state.score
  const expectedRemainingAfterBonus = Math.min(
    MATCH3_CONFIG.timeLimitMs,
    state.remainingTimeMs + MATCH3_CONFIG.matchTimeBonusMs
  )
  state = match3Reducer(state, { type: 'SELECT_TILE', tileId: 6 * GRID_COLS + 0 })
  state = match3Reducer(state, { type: 'SELECT_TILE', tileId: 6 * GRID_COLS + 1 })

  assert.equal(state.status, 'level_cleared')
  assert.equal(state.matchedPairs, TOTAL_PAIRS)
  const expectedClearBonus = computeLevelClearBonus(expectedRemainingAfterBonus, 1)
  assert.equal(state.levelClearBonus, expectedClearBonus)
  assert.equal(state.score, scoreBeforeClear + 100 + expectedClearBonus)

  // NEXT_LEVEL advances to Level 2 with score preserved and fresh items/timer
  const level2 = match3Reducer(state, { type: 'NEXT_LEVEL' })
  assert.equal(level2.level, 2)
  assert.equal(level2.status, 'playing')
  assert.equal(level2.score, state.score)
  assert.equal(level2.hintsLeft, 3)
  assert.equal(level2.shufflesLeft, 2)
  assert.equal(level2.remainingTimeMs, MATCH3_CONFIG.timeLimitMs)

  // Clearing Level 3 transitions directly to 'won'
  const almostWonL3 = makePlayingState(
    makeBoard([
      { row: 0, col: 0, type: 'A' },
      { row: 0, col: 1, type: 'A' },
    ]),
    { level: 3, score: 5000, remainingTimeMs: 40_000 }
  )
  const s1 = match3Reducer(almostWonL3, { type: 'SELECT_TILE', tileId: 0 })
  const won = match3Reducer(s1, { type: 'SELECT_TILE', tileId: 1 })
  assert.equal(won.status, 'won')
  assert.equal(won.levelClearBonus, computeLevelClearBonus(41_500, 3))
  assert.equal(won.score, 5000 + 100 + computeLevelClearBonus(41_500, 3))

  // Timer reaching 0 transitions atomically to 'lost'
  const nearTimeout = makePlayingState(createLevelTiles(1), { remainingTimeMs: 400 })
  const lost = match3Reducer(nearTimeout, {
    type: 'TICK',
    roundId: nearTimeout.roundId,
    deltaMs: 500,
  })
  assert.equal(lost.status, 'lost')
  assert.equal(lost.remainingTimeMs, 0)
  assert.equal(lost.selectedId, null)
})

test('DEV-08 ~ DEV-11: ready state, SVG viewBox 11x9 coordinates, formatting, and keyboard arrow navigation', () => {
  const initial = createInitialMatch3State()
  assert.equal(initial.status, 'ready')
  // Tile clicks ignored while in ready state
  assert.equal(match3Reducer(initial, { type: 'SELECT_TILE', tileId: 0 }), initial)
  const started = match3Reducer(initial, { type: 'START_GAME' })
  assert.equal(started.status, 'playing')

  // SVG viewBox="0 0 11 9" coordinate mapping
  assert.deepEqual(gridPointToSvgPoint({ row: 0, col: 0 }), { x: 1, y: 1 })
  assert.deepEqual(gridPointToSvgPoint({ row: 7, col: 9 }), { x: 10, y: 8 })
  assert.deepEqual(gridPointToSvgPoint({ row: -1, col: 3 }), { x: 4, y: 0.25 })
  assert.deepEqual(gridPointToSvgPoint({ row: 8, col: 3 }), { x: 4, y: 8.75 })
  assert.deepEqual(gridPointToSvgPoint({ row: 2, col: -1 }), { x: 0.25, y: 3 })
  assert.deepEqual(gridPointToSvgPoint({ row: 2, col: 10 }), { x: 10.75, y: 3 })
  assert.equal(
    pathToSvgPointsAttr([
      { row: 0, col: 0 },
      { row: -1, col: 0 },
      { row: -1, col: 2 },
      { row: 0, col: 2 },
    ]),
    '1,1 1,0.25 3,0.25 3,1'
  )

  // Countdown formatting
  assert.equal(formatCountdown(150_000), '02:30.0')
  assert.equal(formatCountdown(19_450), '00:19.5')
  assert.equal(formatCountdown(0), '00:00.0')

  // Keyboard navigation skips matched tiles along row/column and falls back smoothly
  const navTiles = makeBoard([
    { row: 0, col: 0, type: 'A' },
    { row: 0, col: 5, type: 'A' },
    { row: 3, col: 0, type: 'B' },
    { row: 7, col: 9, type: 'B' },
  ])
  assert.equal(findNextFocusableTileIndex(navTiles, 0, 'right'), 5)
  assert.equal(findNextFocusableTileIndex(navTiles, 5, 'left'), 0)
  assert.equal(findNextFocusableTileIndex(navTiles, 0, 'down'), 3 * GRID_COLS)
  assert.equal(findNextFocusableTileIndex(navTiles, 5, 'down'), 3 * GRID_COLS)
  assert.equal(findNextFocusableTileIndex(navTiles, 5, 'right'), 7 * GRID_COLS + 9)

  // Shuffle helper preserves matched state on partial board
  const shuffled = shuffleUnmatchedTiles(navTiles, () => 0.3)
  assert.equal(shuffled.filter((t) => !t.isMatched).length, 4)
  assert.notEqual(findAnyValidPair(shuffled), null)
})
