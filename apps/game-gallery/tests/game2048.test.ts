import assert from 'node:assert/strict'
import test from 'node:test'
import {
  BEST_SCORE_STORAGE_KEY,
  GAME_STATE_STORAGE_KEY,
  MAX_UNDO_STEPS,
  SWIPE_THRESHOLD_PX,
  canMoveInDirection,
  createInitialTiles,
  game2048Reducer,
  getTileDigitClass,
  initializeGame2048State,
  matrixToTiles,
  moveTiles,
  parsePersistedGameState,
  resolveSwipeDirection,
  savePersistedGameState,
  spawnRandomTile,
  tilesToMatrix,
} from '../src/utils/game2048.ts'
import type { BoardMatrix, Game2048State, StorageLike } from '../src/utils/game2048.ts'

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>()

  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) ?? null) : null
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value)
  }

  removeItem(key: string): void {
    this.map.delete(key)
  }
}

function makeRngSequence(values: number[]): () => number {
  let index = 0
  return () => {
    const value = values[Math.min(index, values.length - 1)]
    index++
    return value
  }
}

function stateFromBoard(board: BoardMatrix, overrides: Partial<Game2048State> = {}): Game2048State {
  const { tiles, nextTileId } = matrixToTiles(board, 1)
  let maxTile = 0
  for (const row of board) {
    for (const val of row) {
      if (val > maxTile) maxTile = val
    }
  }
  return {
    tiles,
    mergingTiles: [],
    nextTileId,
    score: 0,
    bestScore: 0,
    maxTile,
    gameStarted: true,
    hasReached2048: false,
    showWinOverlay: false,
    gameOver: false,
    history: [],
    ...overrides,
  }
}

test('moveTiles enforces single merge per step in all four directions and preserves non-merged IDs', () => {
  const { tiles: leftTiles, nextTileId: leftNextId } = matrixToTiles([
    [2, 2, 4, 0],
    [2, 2, 2, 2],
    [0, 0, 0, 8],
    [0, 0, 0, 0],
  ])
  const tile8Id = leftTiles.find((tile) => tile.value === 8)?.id
  assert.ok(tile8Id !== undefined)

  const leftResult = moveTiles(leftTiles, 'LEFT', leftNextId)
  assert.equal(leftResult.moved, true)
  assert.equal(leftResult.scoreGained, 12)
  assert.deepEqual(tilesToMatrix(leftResult.tiles), [
    [4, 4, 0, 0],
    [4, 4, 0, 0],
    [8, 0, 0, 0],
    [0, 0, 0, 0],
  ])
  assert.equal(leftResult.tiles.find((tile) => tile.value === 8)?.id, tile8Id)
  assert.equal(leftResult.mergingTiles.length, 6)

  const { tiles: rightTiles, nextTileId: rightNextId } = matrixToTiles([
    [0, 4, 2, 2],
    [2, 2, 2, 2],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ])
  const rightResult = moveTiles(rightTiles, 'RIGHT', rightNextId)
  assert.equal(rightResult.moved, true)
  assert.equal(rightResult.scoreGained, 12)
  assert.deepEqual(tilesToMatrix(rightResult.tiles), [
    [0, 0, 4, 4],
    [0, 0, 4, 4],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ])

  const { tiles: downTiles, nextTileId: downNextId } = matrixToTiles([
    [2, 0, 0, 0],
    [2, 0, 0, 0],
    [4, 0, 0, 0],
    [0, 0, 0, 0],
  ])
  const downResult = moveTiles(downTiles, 'DOWN', downNextId)
  assert.equal(downResult.moved, true)
  assert.equal(downResult.scoreGained, 4)
  assert.deepEqual(tilesToMatrix(downResult.tiles), [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [4, 0, 0, 0],
    [4, 0, 0, 0],
  ])

  const { tiles: upTiles, nextTileId: upNextId } = matrixToTiles([
    [0, 0, 0, 0],
    [4, 0, 0, 0],
    [2, 0, 0, 0],
    [2, 0, 0, 0],
  ])
  const upResult = moveTiles(upTiles, 'UP', upNextId)
  assert.equal(upResult.moved, true)
  assert.equal(upResult.scoreGained, 4)
  assert.deepEqual(tilesToMatrix(upResult.tiles), [
    [4, 0, 0, 0],
    [4, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ])
})

test('consecutive merges into the same cell assign fresh unique tile IDs for reliable animation replay', () => {
  const { tiles, nextTileId } = matrixToTiles([
    [2, 2, 4, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ])

  const first = moveTiles(tiles, 'LEFT', nextTileId)
  const firstMerged = first.tiles.find((tile) => tile.row === 0 && tile.col === 0)
  assert.ok(firstMerged?.isMerged)

  const second = moveTiles(first.tiles, 'LEFT', first.nextTileId)
  const secondMerged = second.tiles.find((tile) => tile.row === 0 && tile.col === 0)
  assert.ok(secondMerged?.isMerged)
  assert.equal(secondMerged?.value, 8)
  assert.notEqual(secondMerged?.id, firstMerged?.id)
})

test('reaching >= 2048 shows win overlay once, locks input while visible, and never re-triggers after Continue', () => {
  const initial = stateFromBoard([
    [1024, 1024, 0, 0],
    [2, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ])

  const wonState = game2048Reducer(initial, {
    type: 'MOVE',
    direction: 'LEFT',
    rng: makeRngSequence([0, 0]),
  })

  assert.equal(wonState.hasReached2048, true)
  assert.equal(wonState.showWinOverlay, true)
  assert.equal(wonState.gameOver, false)
  assert.equal(wonState.maxTile, 2048)

  // Input locked during win overlay (both MOVE and UNDO are ignored)
  const blockedMove = game2048Reducer(wonState, {
    type: 'MOVE',
    direction: 'DOWN',
    rng: makeRngSequence([0, 0]),
  })
  assert.equal(blockedMove, wonState)

  const blockedUndo = game2048Reducer(wonState, { type: 'UNDO' })
  assert.equal(blockedUndo, wonState)

  // Continue closes overlay only; hasReached2048 remains true
  const continued = game2048Reducer(wonState, { type: 'CONTINUE_AFTER_WIN' })
  assert.equal(continued.showWinOverlay, false)
  assert.equal(continued.hasReached2048, true)

  // Subsequent move with 2048 still on board must NOT re-open win overlay
  const nextMove = game2048Reducer(continued, {
    type: 'MOVE',
    direction: 'RIGHT',
    rng: makeRngSequence([0, 0]),
  })
  assert.equal(nextMove.hasReached2048, true)
  assert.equal(nextMove.showWinOverlay, false)

  // Restart resets hasReached2048 and showWinOverlay while preserving bestScore
  const restarted = game2048Reducer(nextMove, {
    type: 'RESTART',
    rng: makeRngSequence([0, 0, 0.5, 0]),
  })
  assert.equal(restarted.hasReached2048, false)
  assert.equal(restarted.showWinOverlay, false)
  assert.equal(restarted.bestScore, nextMove.bestScore)
})

test('reaching 2048 and game over on the same final move preserves milestone without overlay conflict', () => {
  // After moving LEFT: row 0 becomes [2048, 4, 8, <empty>]
  // Spawned tile at the single empty cell (0,3) is 2 (rng=0 < 0.9), adjacent to 8 (left) and 32 (below) -> dead end!
  const initial = stateFromBoard([
    [1024, 1024, 4, 8],
    [16, 32, 64, 128],
    [256, 512, 16, 32],
    [64, 128, 256, 512],
  ])

  const finalState = game2048Reducer(initial, {
    type: 'MOVE',
    direction: 'LEFT',
    rng: makeRngSequence([0, 0]),
  })

  assert.equal(finalState.hasReached2048, true)
  assert.equal(finalState.maxTile, 2048)
  assert.equal(finalState.gameOver, true)
  assert.equal(finalState.showWinOverlay, false)

  // Locked on gameOver
  const afterBlockedMove = game2048Reducer(finalState, {
    type: 'MOVE',
    direction: 'RIGHT',
    rng: makeRngSequence([0, 0]),
  })
  assert.equal(afterBlockedMove, finalState)
})

test('3-step undo restores board and score accurately and caps history at 3 entries', () => {
  let state = stateFromBoard([
    [2, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ])

  const recordedMatrices: BoardMatrix[] = []
  const directions = ['RIGHT', 'DOWN', 'LEFT', 'UP', 'RIGHT'] as const
  for (const direction of directions) {
    recordedMatrices.push(tilesToMatrix(state.tiles))
    state = game2048Reducer(state, {
      type: 'MOVE',
      direction,
      rng: makeRngSequence([0, 0]),
    })
  }

  assert.equal(state.history.length, MAX_UNDO_STEPS)

  // Undo 3 times: should match snapshots 4, 3, 2
  const expectedAfterUndos = recordedMatrices.slice(-MAX_UNDO_STEPS).reverse()
  for (const expectedMatrix of expectedAfterUndos) {
    state = game2048Reducer(state, { type: 'UNDO' })
    assert.deepEqual(tilesToMatrix(state.tiles), expectedMatrix)
  }

  assert.equal(state.history.length, 0)
  // 4th undo is a no-op
  const noOpUndo = game2048Reducer(state, { type: 'UNDO' })
  assert.equal(noOpUndo, state)
})

test('ready state allows starting via directional move or explicit START_GAME', () => {
  const ready = stateFromBoard(
    [
      [0, 0, 0, 2],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    { gameStarted: false }
  )

  // Blocked direction still transitions to started without moving tiles
  const blockedDir = game2048Reducer(ready, {
    type: 'MOVE',
    direction: 'RIGHT',
    rng: makeRngSequence([0, 0]),
  })
  assert.equal(blockedDir.gameStarted, true)
  assert.deepEqual(tilesToMatrix(blockedDir.tiles), tilesToMatrix(ready.tiles))

  // Valid direction starts and moves immediately
  const validDir = game2048Reducer(ready, {
    type: 'MOVE',
    direction: 'LEFT',
    rng: makeRngSequence([0, 0]),
  })
  assert.equal(validDir.gameStarted, true)
  assert.equal(tilesToMatrix(validDir.tiles)[0][0], 2)
  assert.equal(validDir.history.length, 1)
})

test('localStorage persistence saves valid runs and safely falls back on corrupted payloads', () => {
  const storage = new MemoryStorage()
  const activeState = stateFromBoard(
    [
      [2048, 4, 0, 0],
      [2, 8, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    {
      score: 12340,
      bestScore: 20000,
      hasReached2048: true,
      history: [
        {
          board: [
            [1024, 1024, 0, 0],
            [2, 8, 0, 0],
            [0, 0, 0, 0],
            [0, 0, 0, 0],
          ],
          score: 10292,
        },
      ],
    }
  )

  savePersistedGameState(activeState, storage)

  const restored = initializeGame2048State(storage, makeRngSequence([0, 0, 0.5, 0]))
  assert.equal(restored.gameStarted, true)
  assert.equal(restored.score, 12340)
  assert.equal(restored.bestScore, 20000)
  assert.equal(restored.hasReached2048, true)
  assert.equal(restored.history.length, 1)
  assert.deepEqual(tilesToMatrix(restored.tiles), tilesToMatrix(activeState.tiles))

  // Corrupted payloads must be rejected and safely degrade to a fresh game while preserving valid bestScore
  const malformedPayloads = [
    '{not-valid-json',
    JSON.stringify({ board: [[2, 2]], score: 0, hasReached2048: false }),
    JSON.stringify({
      board: [
        [3, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ],
      score: 0,
      hasReached2048: false,
    }),
    JSON.stringify({
      board: [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ],
      score: 0,
      hasReached2048: false,
    }),
    JSON.stringify({
      board: [
        [2, 4, 8, 16],
        [32, 64, 128, 256],
        [512, 1024, 2, 4],
        [8, 16, 32, 64],
      ],
      score: 100,
      hasReached2048: false,
    }),
    JSON.stringify({
      board: [
        [2, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ],
      score: -10,
      hasReached2048: false,
    }),
    JSON.stringify({
      board: [
        [2, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ],
      score: 10,
      hasReached2048: 'yes',
    }),
  ]

  for (const payload of malformedPayloads) {
    assert.equal(parsePersistedGameState(payload), null)
    storage.setItem(BEST_SCORE_STORAGE_KEY, JSON.stringify(9999))
    storage.setItem(GAME_STATE_STORAGE_KEY, payload)

    const fallback = initializeGame2048State(storage, makeRngSequence([0, 0, 0.5, 0]))
    assert.equal(fallback.gameStarted, false)
    assert.equal(fallback.score, 0)
    assert.equal(fallback.bestScore, 9999)
    assert.equal(fallback.tiles.length, 2)
    assert.equal(storage.getItem(GAME_STATE_STORAGE_KEY), null)
  }
})

test('spawn weights use 90% for 2 and 10% for 4 on initial and subsequent tiles', () => {
  const initialTwos = createInitialTiles(1, makeRngSequence([0, 0.899, 0.5, 0.0]))
  assert.deepEqual(
    initialTwos.tiles.map((tile) => tile.value),
    [2, 2]
  )

  const initialFours = createInitialTiles(1, makeRngSequence([0, 0.9, 0.5, 0.95]))
  assert.deepEqual(
    initialFours.tiles.map((tile) => tile.value),
    [4, 4]
  )

  const spawnedTwo = spawnRandomTile([], 1, makeRngSequence([0, 0.89]))
  assert.equal(spawnedTwo.tile?.value, 2)

  const spawnedFour = spawnRandomTile([], 1, makeRngSequence([0, 0.9]))
  assert.equal(spawnedFour.tile?.value, 4)
})

test('resolveSwipeDirection enforces 22px threshold and 1.35 axis ratio lock', () => {
  assert.equal(resolveSwipeDirection(SWIPE_THRESHOLD_PX - 1, 0), null)
  assert.equal(resolveSwipeDirection(0, -(SWIPE_THRESHOLD_PX - 1)), null)

  // Diagonal: 25 / 20 = 1.25 <= 1.35 -> rejected
  assert.equal(resolveSwipeDirection(25, 20), null)
  // Exact boundary: 27 / 20 = 1.35 -> rejected (must be > 1.35)
  assert.equal(resolveSwipeDirection(27, 20), null)

  // Valid swipes meeting threshold and ratio lock
  assert.equal(resolveSwipeDirection(22, 0), 'RIGHT')
  assert.equal(resolveSwipeDirection(-28, 20), 'LEFT')
  assert.equal(resolveSwipeDirection(10, 22), 'DOWN')
  assert.equal(resolveSwipeDirection(-10, -24), 'UP')
})

test('canMoveInDirection and getTileDigitClass work accurately', () => {
  const { tiles } = matrixToTiles([
    [2, 4, 8, 16],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ])
  assert.equal(canMoveInDirection(tiles, 'LEFT'), false)
  assert.equal(canMoveInDirection(tiles, 'RIGHT'), false)
  assert.equal(canMoveInDirection(tiles, 'UP'), false)
  assert.equal(canMoveInDirection(tiles, 'DOWN'), true)

  assert.equal(getTileDigitClass(2), 'digits1')
  assert.equal(getTileDigitClass(64), 'digits2')
  assert.equal(getTileDigitClass(512), 'digits3')
  assert.equal(getTileDigitClass(2048), 'digits4')
  assert.equal(getTileDigitClass(16384), 'digits5')
  assert.equal(getTileDigitClass(131072), 'digits5')
})
