import assert from 'node:assert/strict'
import test from 'node:test'
import {
  SOKOBAN_LEVELS,
  SOKOBAN_RECORDS_STORAGE_KEY,
  TOTAL_MAX_STARS,
  cellKey,
  checkWin,
  computeSokobanLevelScore,
  computeSokobanStars,
  computeSokobanTileSize,
  computeSokobanTotalScore,
  computeStaticDeadlockCells,
  computeTotalStars,
  createSokobanState,
  findDeadlockedBoxIds,
  parseXsbLevel,
  readSokobanRecords,
  resolveAdjacentTapDirection,
  resolveSwipeDirection,
  saveSokobanLevelResult,
  sokobanReducer,
  solveSokobanOptimalMoves,
  type StorageLike,
} from '../src/utils/sokoban.ts'

function createMemoryStorage(
  initial: Record<string, string> = {}
): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>(Object.entries(initial))
  return {
    store,
    getItem(key: string) {
      return store.get(key) ?? null
    },
    setItem(key: string, value: string) {
      store.set(key, value)
    },
  }
}

test('XSB parser supports all 7 standard symbols (#, space, ., $, *, @, +), exterior void classification, and checkWin requires boxes.length > 0', () => {
  const parsed = parseXsbLevel(['  ##### ', '###   # ', '#.+$* # ', '####### '])

  assert.equal(parsed.cols, 8)
  assert.equal(parsed.rows, 4)

  // Exterior spaces outside walls must be classified as 'void'
  assert.equal(parsed.terrain[0][0], 'void')
  assert.equal(parsed.terrain[0][1], 'void')
  assert.equal(parsed.terrain[0][7], 'void')
  assert.equal(parsed.terrain[3][7], 'void')

  // Interior tiles
  assert.equal(parsed.terrain[1][3], 'floor')
  assert.equal(parsed.terrain[2][1], 'target') // '.'
  assert.equal(parsed.terrain[2][2], 'target') // '+' (player on target)
  assert.equal(parsed.terrain[2][3], 'floor') // '$' (box on floor)
  assert.equal(parsed.terrain[2][4], 'target') // '*' (box on target)

  assert.deepEqual(parsed.initialPlayer, { x: 2, y: 2 })
  assert.equal(parsed.targets.length, 3)
  assert.equal(parsed.initialBoxes.length, 2)
  assert.deepEqual(
    parsed.initialBoxes.map((b) => ({ x: b.x, y: b.y })),
    [
      { x: 3, y: 2 },
      { x: 4, y: 2 },
    ]
  )
  assert.equal(checkWin(parsed.terrain, parsed.initialBoxes), false)

  // Empty box list must NEVER count as win
  assert.equal(checkWin(parsed.terrain, []), false)

  // All boxes on target => win
  assert.equal(
    checkWin(parsed.terrain, [
      { id: 1, x: 1, y: 2 },
      { id: 2, x: 4, y: 2 },
    ]),
    true
  )
})

test('all 8 XSB levels are valid, non-won initially, solved by BFS matching configured M*, strictly monotonic, and zero false-positive deadlocks along optimal path', () => {
  assert.equal(SOKOBAN_LEVELS.length, 8)
  assert.equal(TOTAL_MAX_STARS, 24)

  let prevOptimalMoves = 0

  for (let i = 0; i < SOKOBAN_LEVELS.length; i++) {
    const level = SOKOBAN_LEVELS[i]
    const parsed = parseXsbLevel(level.xsb)

    assert.ok(parsed.initialBoxes.length > 0, `Level ${i + 1} must have at least 1 box`)
    assert.equal(
      parsed.initialBoxes.length,
      parsed.targets.length,
      `Level ${i + 1} box count must equal target count`
    )
    assert.equal(
      checkWin(parsed.terrain, parsed.initialBoxes),
      false,
      `Level ${i + 1} must not start already solved`
    )

    const solved = solveSokobanOptimalMoves(parsed)
    assert.equal(solved.solvable, true, `Level ${i + 1} (${level.name}) must be solvable`)
    assert.equal(
      solved.optimalMoves,
      level.optimalMoves,
      `Level ${i + 1} (${level.name}) M* mismatch: BFS=${solved.optimalMoves}, config=${level.optimalMoves}`
    )
    assert.ok(
      solved.optimalMoves > prevOptimalMoves,
      `Level ${i + 1} M* (${solved.optimalMoves}) must be strictly greater than Level ${i} M* (${prevOptimalMoves})`
    )
    assert.equal(solved.path.length, solved.optimalMoves)
    prevOptimalMoves = solved.optimalMoves

    // Replay the exact optimal path through sokobanReducer and verify zero false-positive deadlocks
    let state = createSokobanState(i)
    assert.deepEqual(
      state.deadlockedBoxIds,
      [],
      `Level ${i + 1} must not report deadlock at initial state`
    )

    for (let step = 0; step < solved.path.length; step++) {
      state = sokobanReducer(state, { type: 'MOVE', direction: solved.path[step] })
      assert.deepEqual(
        state.deadlockedBoxIds,
        [],
        `Level ${i + 1} false-positive deadlock at optimal step ${step + 1}/${solved.path.length}`
      )
    }

    assert.equal(state.isComplete, true, `Level ${i + 1} must complete at end of optimal path`)
    assert.equal(state.moves, level.optimalMoves)
    assert.equal(state.pushes, solved.optimalPushes)
  }
})

test('reverse-pull static deadlock table and 2×2 freeze core detect deadlocks accurately', () => {
  // Static corner & dead-wall deadlock test
  const staticLevel = parseXsbLevel([
    '#######',
    '#     #',
    '#  .  #',
    '#  $  #',
    '#  @  #',
    '#######',
  ])

  const deadlocks = computeStaticDeadlockCells(staticLevel.terrain, staticLevel.targets)
  // All 4 corners and all 4 edge walls (no targets along edges) are unreachable by reverse-pull
  assert.equal(deadlocks.has(cellKey(1, 1)), true)
  assert.equal(deadlocks.has(cellKey(5, 1)), true)
  assert.equal(deadlocks.has(cellKey(1, 4)), true)
  assert.equal(deadlocks.has(cellKey(5, 4)), true)
  assert.equal(deadlocks.has(cellKey(3, 1)), true)
  // Interior cells with pull clearance remain reachable
  assert.equal(deadlocks.has(cellKey(3, 2)), false)
  assert.equal(deadlocks.has(cellKey(3, 3)), false)

  // Pushing box into top edge (3,1) triggers static deadlock
  const stuckStatic = findDeadlockedBoxIds(staticLevel.terrain, [{ id: 1, x: 3, y: 1 }], deadlocks)
  assert.deepEqual(stuckStatic, [1])

  // 2×2 freeze core formed by 2 walls + 2 boxes against a wall that HAS a target (so NOT static deadlock!)
  const wallFreezeLevel = parseXsbLevel([
    '########',
    '# . $$ #',
    '#   .  #',
    '#  @   #',
    '########',
  ])
  // Because (2,1) is a target along the top wall, (4,1) and (5,1) are pull-reachable along row 1!
  assert.equal(wallFreezeLevel.deadlockCells.has(cellKey(4, 1)), false)
  assert.equal(wallFreezeLevel.deadlockCells.has(cellKey(5, 1)), false)
  // Yet walls at (4,0),(5,0) + boxes at (4,1),(5,1) form a 2×2 solid freeze core!
  assert.deepEqual(
    findDeadlockedBoxIds(
      wallFreezeLevel.terrain,
      wallFreezeLevel.initialBoxes,
      wallFreezeLevel.deadlockCells
    ),
    [1, 2]
  )

  // Interior 2×2 freeze core formed by 4 boxes (none on static deadlock cells!)
  const interiorFreezeLevel = parseXsbLevel([
    '########',
    '#      #',
    '#  $$  #',
    '#  $$  #',
    '# .... #',
    '#  @   #',
    '########',
  ])
  // Verify the 4 central cells (3,2),(4,2),(3,3),(4,3) are NOT static deadlock cells
  assert.equal(interiorFreezeLevel.deadlockCells.has(cellKey(3, 2)), false)
  assert.equal(interiorFreezeLevel.deadlockCells.has(cellKey(4, 2)), false)
  assert.equal(interiorFreezeLevel.deadlockCells.has(cellKey(3, 3)), false)
  assert.equal(interiorFreezeLevel.deadlockCells.has(cellKey(4, 3)), false)

  // Yet together they form a 2×2 solid freeze core with off-target boxes -> all 4 boxes deadlocked!
  const freezeIds = findDeadlockedBoxIds(
    interiorFreezeLevel.terrain,
    interiorFreezeLevel.initialBoxes,
    interiorFreezeLevel.deadlockCells
  )
  assert.deepEqual(freezeIds, [1, 2, 3, 4])

  // If all 4 boxes in a 2×2 block ARE on targets, they are NOT deadlocked!
  const solved2x2 = parseXsbLevel([
    '#######',
    '#     #',
    '# **  #',
    '# **  #',
    '#  @  #',
    '#######',
  ])
  assert.deepEqual(
    findDeadlockedBoxIds(solved2x2.terrain, solved2x2.initialBoxes, solved2x2.deadlockCells),
    []
  )
})

test('incremental UNDO restores player, box, moves, pushes, facing, and deadlocks; UNDO is locked once isComplete', () => {
  // Level 1: player@(5,4), box@(2,3), target@(3,1)
  let state = createSokobanState(0)
  assert.equal(state.facing, 'down')
  assert.equal(state.moves, 0)
  assert.equal(state.pushes, 0)

  // Walk left to (4,4) then (3,4) then (2,4), then push box up from (2,3) to (2,2)
  state = sokobanReducer(state, { type: 'MOVE', direction: 'left' })
  state = sokobanReducer(state, { type: 'MOVE', direction: 'left' })
  state = sokobanReducer(state, { type: 'MOVE', direction: 'left' })
  assert.equal(state.facing, 'left')
  assert.equal(state.moves, 3)
  assert.equal(state.pushes, 0)

  const beforePush = state
  state = sokobanReducer(state, { type: 'MOVE', direction: 'up' })
  assert.equal(state.facing, 'up')
  assert.equal(state.isPushing, true)
  assert.equal(state.moves, 4)
  assert.equal(state.pushes, 1)
  assert.deepEqual(state.boxes[0], { id: 1, x: 2, y: 2 })

  // Undo the push: restores exact pre-push coordinates, facing ('left'), moves (3), pushes (0)
  const afterUndo = sokobanReducer(state, { type: 'UNDO' })
  assert.deepEqual(afterUndo.player, beforePush.player)
  assert.deepEqual(afterUndo.boxes, beforePush.boxes)
  assert.equal(afterUndo.facing, 'left')
  assert.equal(afterUndo.moves, 3)
  assert.equal(afterUndo.pushes, 0)
  assert.equal(afterUndo.isPushing, false)

  // Complete Level 1 via optimal path, then verify UNDO is strictly locked
  const solved = solveSokobanOptimalMoves(parseXsbLevel(SOKOBAN_LEVELS[0].xsb))
  let winState = createSokobanState(0)
  for (const dir of solved.path) {
    winState = sokobanReducer(winState, { type: 'MOVE', direction: dir })
  }
  assert.equal(winState.isComplete, true)
  const afterLockedUndo = sokobanReducer(winState, { type: 'UNDO' })
  assert.equal(afterLockedUndo, winState)
  assert.equal(afterLockedUndo.isComplete, true)
  assert.equal(afterLockedUndo.moves, solved.optimalMoves)
})

test('repeat auto-brake allows walking while holding key/D-Pad but halts immediately before pushing a box', () => {
  // Level 1: player@(5,4), box@(2,3)
  let state = createSokobanState(0)
  // Holding left walks smoothly across empty floor
  state = sokobanReducer(state, { type: 'MOVE', direction: 'left', isRepeat: true })
  state = sokobanReducer(state, { type: 'MOVE', direction: 'left', isRepeat: true })
  state = sokobanReducer(state, { type: 'MOVE', direction: 'left', isRepeat: true })
  assert.deepEqual(state.player, { x: 2, y: 4 })
  assert.equal(state.moves, 3)
  assert.equal(state.pushes, 0)
  assert.equal(state.lastMoveBlockedByRepeatBrake, false)

  // Now box is directly above at (2,3). Holding 'up' (isRepeat: true) MUST brake and NOT push!
  const braked = sokobanReducer(state, { type: 'MOVE', direction: 'up', isRepeat: true })
  assert.deepEqual(braked.player, { x: 2, y: 4 })
  assert.deepEqual(braked.boxes[0], { id: 1, x: 2, y: 3 })
  assert.equal(braked.moves, 3)
  assert.equal(braked.pushes, 0)
  assert.equal(braked.lastMoveBlockedByRepeatBrake, true)

  // Fresh press (isRepeat: false) confirms and pushes the box!
  const pushed = sokobanReducer(braked, { type: 'MOVE', direction: 'up', isRepeat: false })
  assert.deepEqual(pushed.player, { x: 2, y: 3 })
  assert.deepEqual(pushed.boxes[0], { id: 1, x: 2, y: 2 })
  assert.equal(pushed.moves, 4)
  assert.equal(pushed.pushes, 1)
  assert.equal(pushed.lastMoveBlockedByRepeatBrake, false)
})

test('star rating thresholds, positive lobby total score formula, and corrupted localStorage tolerance', () => {
  // Star rating for M*=20: 3★ <= ceil(23)=23, 2★ <= ceil(30)=30, 1★ > 30
  assert.equal(computeSokobanStars(20, 20), 3)
  assert.equal(computeSokobanStars(23, 20), 3)
  assert.equal(computeSokobanStars(24, 20), 2)
  assert.equal(computeSokobanStars(30, 20), 2)
  assert.equal(computeSokobanStars(31, 20), 1)

  // Level score formula check:
  // levelScore(L_index) = (500 + L_index * 150) + stars * 300 + Math.round(400 * Math.min(1, M* / bestMoves))
  // Level 0 (M*=8), bestMoves=8, stars=3 => 500 + 900 + 400 = 1800
  assert.equal(computeSokobanLevelScore(0, 8, 3, 8), 1800)
  // Level 7 (M*=45), bestMoves=60, stars=2 => (500 + 1050) + 600 + Math.round(400 * 45/60) = 1550 + 600 + 300 = 2450
  assert.equal(computeSokobanLevelScore(7, 60, 2, 45), 2450)

  // Persistence & non-inflation on mediocre replay
  const storage = createMemoryStorage()
  const clear1 = saveSokobanLevelResult(0, 10, 3, storage) // M*=8 -> 2★ (ceil(8*1.15)=10 -> 3★!)
  assert.equal(clear1.stars, 3)
  assert.equal(clear1.isFirstClear, true)
  const expectedScore10 = 500 + 3 * 300 + Math.round(400 * (8 / 10)) // 1720
  assert.equal(clear1.totalScore, expectedScore10)

  // Replaying with worse moves (20 moves -> 1★) must NOT lower best record or inflate totalScore
  const worseReplay = saveSokobanLevelResult(0, 20, 5, storage)
  assert.equal(worseReplay.stars, 1)
  assert.equal(worseReplay.isNewBestMoves, false)
  assert.equal(worseReplay.totalScore, expectedScore10)
  assert.equal(worseReplay.records[0]?.bestMoves, 10)
  assert.equal(worseReplay.records[0]?.stars, 3)

  // Improving to optimal 8 moves increases totalScore to 1800
  const betterReplay = saveSokobanLevelResult(0, 8, 3, storage)
  assert.equal(betterReplay.isNewBestMoves, true)
  assert.equal(betterReplay.totalScore, 1800)

  // Clearing Level 1 (index 1, M*=15) with 15 moves adds its score
  const clearLv2 = saveSokobanLevelResult(1, 15, 6, storage)
  const expectedLv2 = 500 + 150 + 900 + 400 // 1950
  assert.equal(clearLv2.levelScore, expectedLv2)
  assert.equal(clearLv2.totalScore, 1800 + expectedLv2)
  assert.equal(computeSokobanTotalScore(clearLv2.records), 1800 + expectedLv2)
  assert.equal(computeTotalStars(clearLv2.records), 6)

  // Corrupted JSON storage degrades cleanly to empty map
  const brokenJson = createMemoryStorage({
    [SOKOBAN_RECORDS_STORAGE_KEY]: '{not-valid-json',
  })
  assert.deepEqual(readSokobanRecords(brokenJson), {})

  // Tampered/impossible records (moves < M*, invalid stars, out-of-range index) are filtered out
  const tamperedStorage = createMemoryStorage({
    [SOKOBAN_RECORDS_STORAGE_KEY]: JSON.stringify({
      '0': { bestMoves: 2, bestPushes: 1, stars: 3 }, // impossible (< M*=8)
      '1': { bestMoves: 15, bestPushes: 6, stars: 3 }, // valid
      '2': { bestMoves: 40, bestPushes: 6, stars: 3 }, // spoofed stars (40 moves on M*=18 is 1★)
      '99': { bestMoves: 10, bestPushes: 2, stars: 3 }, // out-of-range level index
    }),
  })
  const sanitized = readSokobanRecords(tamperedStorage)
  assert.equal(sanitized[0], undefined)
  assert.deepEqual(sanitized[1], { bestMoves: 15, bestPushes: 6, stars: 3 })
  assert.equal(sanitized[2], undefined)
  assert.equal(sanitized[99], undefined)

  // Storage throwing errors (private browsing / quota exceeded) never crashes
  const throwingStorage: StorageLike = {
    getItem() {
      throw new Error('SecurityError')
    },
    setItem() {
      throw new Error('QuotaExceededError')
    },
  }
  assert.deepEqual(readSokobanRecords(throwingStorage), {})
  const safeSave = saveSokobanLevelResult(0, 8, 3, throwingStorage)
  assert.equal(safeSave.totalScore, 1800)
})

test('pointer swipe, adjacent 1-tile tap, and dynamic tile-size helpers behave accurately', () => {
  // Swipe threshold >= 24px and major/minor > 1.35
  assert.equal(resolveSwipeDirection(23, 0), null)
  assert.equal(resolveSwipeDirection(24, 0), 'right')
  assert.equal(resolveSwipeDirection(-30, 5), 'left')
  assert.equal(resolveSwipeDirection(4, -28), 'up')
  assert.equal(resolveSwipeDirection(10, 30), 'down')
  // Ambiguous diagonal (30 / 25 = 1.2 <= 1.35) ignored
  assert.equal(resolveSwipeDirection(30, 25), null)

  // Adjacent 1-tile tap
  const player = { x: 3, y: 3 }
  assert.equal(resolveAdjacentTapDirection(3.5 * 40, 2.5 * 40, 40, 8, 8, player), 'up')
  assert.equal(resolveAdjacentTapDirection(3.5 * 40, 4.5 * 40, 40, 8, 8, player), 'down')
  assert.equal(resolveAdjacentTapDirection(2.5 * 40, 3.5 * 40, 40, 8, 8, player), 'left')
  assert.equal(resolveAdjacentTapDirection(4.5 * 40, 3.5 * 40, 40, 8, 8, player), 'right')
  // Same tile, diagonal, or 2 tiles away -> null
  assert.equal(resolveAdjacentTapDirection(3.5 * 40, 3.5 * 40, 40, 8, 8, player), null)
  assert.equal(resolveAdjacentTapDirection(4.5 * 40, 4.5 * 40, 40, 8, 8, player), null)
  assert.equal(resolveAdjacentTapDirection(5.5 * 40, 3.5 * 40, 40, 8, 8, player), null)

  // Dynamic tile size respects both width and height constraints
  assert.equal(
    computeSokobanTileSize({ cols: 8, rows: 8, availableWidth: 280, availableHeight: 400 }),
    35
  )
  assert.equal(
    computeSokobanTileSize({ cols: 8, rows: 8, availableWidth: 500, availableHeight: 300 }),
    37
  )
})
