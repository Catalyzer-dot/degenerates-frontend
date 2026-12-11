import assert from 'node:assert/strict'
import test from 'node:test'
import {
  MEMORY_DIFFICULTIES,
  MEMORY_RECORDS_STORAGE_KEY,
  MEMORY_SYMBOLS,
  MEMORY_TIMINGS,
  computeMatchDelta,
  computeScoreBreakdown,
  computeStarRating,
  createDeck,
  createInitialMemoryState,
  findNextFocusableCardIndex,
  formatDuration,
  memoryGameReducer,
  readMemoryRecords,
  saveMemoryRecord,
  shuffleFisherYates,
  type MemoryCard,
  type MemoryGameState,
  type StorageLike,
} from '../src/components/MiniGames/memoryGameEngine.ts'

function createDeterministicState(
  difficulty: 'easy' | 'normal' | 'hard' = 'normal'
): MemoryGameState {
  const { pairs } = MEMORY_DIFFICULTIES[difficulty]
  const cards: MemoryCard[] = []
  for (let i = 0; i < pairs; i += 1) {
    const item = MEMORY_SYMBOLS[i]
    cards.push(
      { id: i * 2, symbol: item.symbol, label: item.label, isFlipped: false, isMatched: false },
      { id: i * 2 + 1, symbol: item.symbol, label: item.label, isFlipped: false, isMatched: false }
    )
  }
  return {
    ...createInitialMemoryState(difficulty, 1, () => 0.5),
    cards,
  }
}

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & {
  store: Map<string, string>
} {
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

test('Fisher-Yates deck builds exact pairs for all 3 difficulties and distributes uniformly', () => {
  for (const [difficulty, config] of Object.entries(MEMORY_DIFFICULTIES)) {
    const deck = createDeck(difficulty as 'easy' | 'normal' | 'hard')
    assert.equal(deck.length, config.cols * config.rows)
    assert.equal(deck.length, config.pairs * 2)

    const counts = new Map<string, number>()
    for (const card of deck) {
      counts.set(card.symbol, (counts.get(card.symbol) ?? 0) + 1)
      assert.equal(card.isFlipped, false)
      assert.equal(card.isMatched, false)
    }
    assert.equal(counts.size, config.pairs)
    for (const count of counts.values()) {
      assert.equal(count, 2)
    }
  }

  // Statistical uniformity check using a deterministic PRNG (LCG)
  let seed = 123456789
  const nextRng = () => {
    seed = (1664525 * seed + 1013904223) >>> 0
    return seed / 0x100000000
  }
  const items = [0, 1, 2, 3]
  const positionCounts = Array.from({ length: 4 }, () => [0, 0, 0, 0])
  const trials = 12000
  for (let t = 0; t < trials; t += 1) {
    const shuffled = shuffleFisherYates(items, nextRng)
    for (let pos = 0; pos < 4; pos += 1) {
      positionCounts[pos][shuffled[pos]] += 1
    }
  }
  const expected = trials / 4
  for (let pos = 0; pos < 4; pos += 1) {
    for (let val = 0; val < 4; val += 1) {
      const deviation = Math.abs(positionCounts[pos][val] - expected) / expected
      assert.ok(
        deviation < 0.08,
        `Position ${pos} value ${val} deviated too much: ${positionCounts[pos][val]} vs ${expected}`
      )
    }
  }
})

test('DEV-02: double-clicking same card cannot self-pair and invalid IDs are safely ignored', () => {
  const initial = createDeterministicState('normal')
  const afterFirst = memoryGameReducer(initial, { type: 'FLIP_CARD', cardId: 0 })
  assert.equal(afterFirst.phase, 'playing')
  assert.deepEqual(afterFirst.selectedIds, [0])
  assert.equal(afterFirst.moves, 0)
  assert.equal(afterFirst.cards[0].isFlipped, true)

  // Same-frame double click on card 0
  const afterDuplicate = memoryGameReducer(afterFirst, { type: 'FLIP_CARD', cardId: 0 })
  assert.equal(afterDuplicate, afterFirst)
  assert.equal(afterDuplicate.moves, 0)
  assert.equal(afterDuplicate.matchedPairs, 0)

  // Out-of-range / non-existent card ID
  const afterInvalid = memoryGameReducer(afterFirst, { type: 'FLIP_CARD', cardId: 999 })
  assert.equal(afterInvalid, afterFirst)
})

test('DEV-03: reducer is pure and StrictMode double-invocation counts exactly +1 move', () => {
  const initial = createDeterministicState('normal')
  const s1 = memoryGameReducer(initial, { type: 'FLIP_CARD', cardId: 0 })

  // Simulate React StrictMode calling reducer twice with same state and action
  const firstRun = memoryGameReducer(s1, { type: 'FLIP_CARD', cardId: 2 })
  const secondRun = memoryGameReducer(s1, { type: 'FLIP_CARD', cardId: 2 })

  assert.equal(s1.moves, 0)
  assert.equal(firstRun.moves, 1)
  assert.equal(secondRun.moves, 1)
  assert.deepEqual(firstRun, secondRun)
})

test('DEV-02 & DEV-10: 3rd card immediately preempts mismatch wait and match settle without deadlock', () => {
  const initial = createDeterministicState('normal')
  // Pair 0 is cards 0 & 1; Pair 1 is cards 2 & 3; Pair 2 is cards 4 & 5

  // 1. Mismatch cards 0 & 2 -> enters resolving_mismatch
  let state = memoryGameReducer(initial, { type: 'FLIP_CARD', cardId: 0 })
  state = memoryGameReducer(state, { type: 'FLIP_CARD', cardId: 2 })
  assert.equal(state.phase, 'resolving_mismatch')
  assert.deepEqual(state.selectedIds, [0, 2])
  assert.equal(state.moves, 1)
  assert.equal(state.combo, 0)

  // Clicking one of the currently mismatched cards is ignored
  assert.equal(memoryGameReducer(state, { type: 'FLIP_CARD', cardId: 2 }), state)

  // 2. 3rd card preempt (card 4) immediately closes 0 & 2 into closingIds and opens card 4
  state = memoryGameReducer(state, { type: 'FLIP_CARD', cardId: 4 })
  assert.equal(state.phase, 'playing')
  assert.deepEqual(state.selectedIds, [4])
  assert.deepEqual(state.closingIds, [0, 2])
  assert.equal(state.cards[0].isFlipped, false)
  assert.equal(state.cards[2].isFlipped, false)
  assert.equal(state.cards[4].isFlipped, true)

  // 3. Match cards 4 & 5 -> enters resolving_match (220ms window)
  state = memoryGameReducer(state, { type: 'FLIP_CARD', cardId: 5 })
  assert.equal(state.phase, 'resolving_match')
  assert.deepEqual(state.selectedIds, [4, 5])
  assert.equal(state.moves, 2)
  assert.equal(state.matchedPairs, 1)
  assert.equal(state.combo, 1)
  assert.equal(state.matchScore, 100)

  // 4. Rapid 3rd card click during 220ms match window finalizes 4 & 5 as matched and opens card 0
  state = memoryGameReducer(state, { type: 'FLIP_CARD', cardId: 0 })
  assert.equal(state.phase, 'playing')
  assert.deepEqual(state.selectedIds, [0])
  assert.equal(state.cards[4].isMatched, true)
  assert.equal(state.cards[5].isMatched, true)
  assert.equal(state.cards[0].isFlipped, true)
  // Re-flipping card 0 removes it from closingIds while card 2 remains closing
  assert.deepEqual(state.closingIds, [2])
})

test('DEV-01, DEV-04 & DEV-07: roundId guards discard stale async actions across restarts and closingIds clears cleanly', () => {
  const initial = createDeterministicState('easy')
  let state = memoryGameReducer(initial, { type: 'FLIP_CARD', cardId: 0 })
  state = memoryGameReducer(state, { type: 'FLIP_CARD', cardId: 2 })
  assert.equal(state.phase, 'resolving_mismatch')
  const round1 = state.roundId

  // Normal mismatch timeout resolves and moves cards to closingIds
  const afterTimeout = memoryGameReducer(state, { type: 'RESOLVE_MISMATCH', roundId: round1 })
  assert.equal(afterTimeout.phase, 'playing')
  assert.deepEqual(afterTimeout.closingIds, [0, 2])
  assert.equal(afterTimeout.cards[0].isFlipped, false)
  assert.equal(afterTimeout.cards[2].isFlipped, false)

  // CLEAR_CLOSING with wrong roundId is ignored
  assert.equal(
    memoryGameReducer(afterTimeout, { type: 'CLEAR_CLOSING', roundId: round1 + 99, cardIds: [0] }),
    afterTimeout
  )

  // CLEAR_CLOSING with matching roundId removes symbols after 340ms flip animation
  const afterClear = memoryGameReducer(afterTimeout, {
    type: 'CLEAR_CLOSING',
    roundId: round1,
    cardIds: [0, 2],
  })
  assert.deepEqual(afterClear.closingIds, [])

  // Restart increments roundId and stale timers from round 1 cannot pollute round 2
  const restarted = memoryGameReducer(state, { type: 'RESTART', rng: () => 0.3 })
  assert.equal(restarted.roundId, round1 + 1)
  assert.equal(restarted.phase, 'idle')
  assert.deepEqual(restarted.selectedIds, [])
  assert.deepEqual(restarted.closingIds, [])
  assert.equal(
    memoryGameReducer(restarted, { type: 'RESOLVE_MISMATCH', roundId: round1 }),
    restarted
  )
  assert.equal(memoryGameReducer(restarted, { type: 'RESOLVE_MATCH', roundId: round1 }), restarted)
  assert.equal(memoryGameReducer(restarted, { type: 'SHOW_WIN_MODAL', roundId: round1 }), restarted)

  // Changing difficulty increments roundId and builds corresponding board size
  const hard = memoryGameReducer(restarted, {
    type: 'CHANGE_DIFFICULTY',
    difficulty: 'hard',
    rng: () => 0.4,
  })
  assert.equal(hard.roundId, restarted.roundId + 1)
  assert.equal(hard.difficulty, 'hard')
  assert.equal(hard.cards.length, 20)
})

test('DEV-11 & scoring: star thresholds, combo multiplier cap, and total score formula match specification', () => {
  // Timings contract
  assert.equal(MEMORY_TIMINGS.flipTransitionMs, 340)
  assert.equal(MEMORY_TIMINGS.matchResolveMs, 220)
  assert.equal(MEMORY_TIMINGS.mismatchFlipBackMs, 820)
  assert.equal(MEMORY_TIMINGS.winModalDelayMs, 500)

  // Easy: <=9 -> 3★, 10..12 -> 2★, >12 -> 1★
  assert.equal(computeStarRating('easy', 6), 3)
  assert.equal(computeStarRating('easy', 9), 3)
  assert.equal(computeStarRating('easy', 10), 2)
  assert.equal(computeStarRating('easy', 12), 2)
  assert.equal(computeStarRating('easy', 13), 1)

  // Normal: <=13 -> 3★, 14..17 -> 2★, >17 -> 1★
  assert.equal(computeStarRating('normal', 8), 3)
  assert.equal(computeStarRating('normal', 13), 3)
  assert.equal(computeStarRating('normal', 14), 2)
  assert.equal(computeStarRating('normal', 17), 2)
  assert.equal(computeStarRating('normal', 18), 1)

  // Hard: <=17 -> 3★, 18..22 -> 2★, >22 -> 1★
  assert.equal(computeStarRating('hard', 10), 3)
  assert.equal(computeStarRating('hard', 17), 3)
  assert.equal(computeStarRating('hard', 18), 2)
  assert.equal(computeStarRating('hard', 22), 2)
  assert.equal(computeStarRating('hard', 23), 1)

  // Combo delta: 100 * min(2.5, 1 + 0.25 * (combo - 1))
  assert.equal(computeMatchDelta(1), 100)
  assert.equal(computeMatchDelta(2), 125)
  assert.equal(computeMatchDelta(3), 150)
  assert.equal(computeMatchDelta(4), 175)
  assert.equal(computeMatchDelta(5), 200)
  assert.equal(computeMatchDelta(6), 225)
  assert.equal(computeMatchDelta(7), 250)
  assert.equal(computeMatchDelta(10), 250)

  // Easy perfect 6 moves, 15s: matchScore=975, eff=(12-6)*60=360, time=(48-15)*10=330, total=round(1665*0.8)=1332
  const easyBreakdown = computeScoreBreakdown({
    difficulty: 'easy',
    matchScore: 975,
    moves: 6,
    elapsedSec: 15,
  })
  assert.equal(easyBreakdown.efficiencyBonus, 360)
  assert.equal(easyBreakdown.timeBonus, 330)
  assert.equal(easyBreakdown.totalScore, 1332)
  assert.equal(easyBreakdown.stars, 3)
  assert.equal(easyBreakdown.accuracyPercent, 100)

  // Hard slow run with clamped bonuses (moves > 2*N and elapsedSec > N*8)
  const hardSlow = computeScoreBreakdown({
    difficulty: 'hard',
    matchScore: 1000,
    moves: 25,
    elapsedSec: 120,
  })
  assert.equal(hardSlow.efficiencyBonus, 0)
  assert.equal(hardSlow.timeBonus, 0)
  assert.equal(hardSlow.totalScore, 1300)
  assert.equal(hardSlow.stars, 1)
  assert.equal(hardSlow.accuracyPercent, 40)
})

test('Full game victory transitions to won_pending immediately with finalScore then won on SHOW_WIN_MODAL', () => {
  let state = createDeterministicState('easy')
  for (let pair = 0; pair < 6; pair += 1) {
    state = memoryGameReducer(state, {
      type: 'FLIP_CARD',
      cardId: pair * 2,
      elapsedMs: pair * 2000,
    })
    state = memoryGameReducer(state, {
      type: 'FLIP_CARD',
      cardId: pair * 2 + 1,
      elapsedMs: pair * 2000 + 1500,
    })
    if (pair < 5) {
      assert.equal(state.phase, 'resolving_match')
      state = memoryGameReducer(state, { type: 'RESOLVE_MATCH', roundId: state.roundId })
    }
  }

  assert.equal(state.phase, 'won_pending')
  assert.equal(state.matchedPairs, 6)
  assert.equal(state.moves, 6)
  assert.equal(state.maxCombo, 6)
  assert.ok(state.finalScore !== null)
  // elapsedMs on final flip = 5 * 2000 + 1500 = 11500ms -> 11s
  assert.equal(state.finalScore.elapsedSec, 11)
  // matchScore=975, eff=360, time=(48-11)*10=370 -> round(1705 * 0.8) = 1364
  assert.equal(state.finalScore.totalScore, 1364)
  assert.equal(state.finalScore.stars, 3)

  const wonState = memoryGameReducer(state, { type: 'SHOW_WIN_MODAL', roundId: state.roundId })
  assert.equal(wonState.phase, 'won')
})

test('DEV-09: arrow-key navigation skips matched/disabled cards and falls back smoothly', () => {
  const state = createDeterministicState('easy') // 4 cols × 3 rows (indices 0..11)
  const cards = state.cards.map((card, idx) => ({
    ...card,
    isMatched: idx === 1 || idx === 2 || idx === 5, // row 0: [0, X, X, 3], row 1: [4, X, 6, 7]
  }))

  // From 0 moving right skips matched 1 & 2 and lands on 3
  assert.equal(findNextFocusableCardIndex(cards, 0, 4, 'right'), 3)
  // From 3 moving left skips matched 2 & 1 and lands on 0
  assert.equal(findNextFocusableCardIndex(cards, 3, 4, 'left'), 0)
  // From 0 moving down lands on 4
  assert.equal(findNextFocusableCardIndex(cards, 0, 4, 'down'), 4)
  // From 4 moving right skips matched 5 and lands on 6
  assert.equal(findNextFocusableCardIndex(cards, 4, 4, 'right'), 6)

  // When entire direction ray is matched, finds closest unmatched card in directional half-plane
  const mostlyMatched = state.cards.map((card, idx) => ({
    ...card,
    isMatched: idx !== 0 && idx !== 7, // only (0,0) and (1,3) unmatched
  }))
  assert.equal(findNextFocusableCardIndex(mostlyMatched, 0, 4, 'right'), 7)
  assert.equal(findNextFocusableCardIndex(mostlyMatched, 7, 4, 'up'), 0)

  // When only 1 card remains unmatched, returns null
  const singleLeft = state.cards.map((card, idx) => ({
    ...card,
    isMatched: idx !== 4,
  }))
  assert.equal(findNextFocusableCardIndex(singleLeft, 4, 4, 'right'), null)
})

test('DEV-08: localStorage records persist per difficulty, validate inputs, and tolerate corruption', () => {
  const storage = createMemoryStorage()
  assert.deepEqual(readMemoryRecords(storage), {})

  const firstSave = saveMemoryRecord(
    'normal',
    { moves: 15, elapsedSec: 40, stars: 2, totalScore: 1120 },
    storage
  )
  assert.equal(firstSave.isNewBestScore, true)
  assert.equal(firstSave.isNewBestMoves, true)
  assert.equal(firstSave.isNewBestTime, true)
  assert.deepEqual(firstSave.records.normal, {
    bestMoves: 15,
    bestTimeSec: 40,
    bestStars: 2,
    bestScore: 1120,
  })

  // Second save with better moves & score but slower time merges independently
  const secondSave = saveMemoryRecord(
    'normal',
    { moves: 12, elapsedSec: 45, stars: 3, totalScore: 1450 },
    storage
  )
  assert.equal(secondSave.isNewBestScore, true)
  assert.equal(secondSave.isNewBestMoves, true)
  assert.equal(secondSave.isNewBestTime, false)
  assert.deepEqual(secondSave.records.normal, {
    bestMoves: 12,
    bestTimeSec: 40,
    bestStars: 3,
    bestScore: 1450,
  })

  // Corrupted storage falls back cleanly
  const brokenStorage = createMemoryStorage({
    [MEMORY_RECORDS_STORAGE_KEY]: '{invalid-json',
  })
  assert.deepEqual(readMemoryRecords(brokenStorage), {})

  // Invalid numeric record fields (e.g. moves < pairs or negative score) are rejected
  const invalidValuesStorage = createMemoryStorage({
    [MEMORY_RECORDS_STORAGE_KEY]: JSON.stringify({
      easy: { bestMoves: 2, bestTimeSec: 10, bestStars: 3, bestScore: 999 },
      hard: { bestMoves: 15, bestTimeSec: 30, bestStars: 3, bestScore: 2200 },
    }),
  })
  const parsed = readMemoryRecords(invalidValuesStorage)
  assert.equal(parsed.easy, undefined)
  assert.deepEqual(parsed.hard, {
    bestMoves: 15,
    bestTimeSec: 30,
    bestStars: 3,
    bestScore: 2200,
  })

  assert.equal(formatDuration(0), '00:00')
  assert.equal(formatDuration(65), '01:05')
})
