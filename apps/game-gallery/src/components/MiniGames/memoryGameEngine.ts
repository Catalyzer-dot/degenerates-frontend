export type MemoryDifficulty = 'easy' | 'normal' | 'hard'

export type MemoryGamePhase =
  | 'idle'
  | 'playing'
  | 'resolving_match'
  | 'resolving_mismatch'
  | 'won_pending'
  | 'won'

export type GridDirection = 'up' | 'down' | 'left' | 'right'

export interface MemorySymbolItem {
  symbol: string
  label: string
}

export interface MemoryDifficultyConfig {
  id: MemoryDifficulty
  label: string
  gridLabel: string
  cols: number
  rows: number
  pairs: number
  multiplier: number
  threeStarMaxMoves: number
  twoStarMaxMoves: number
}

export interface MemoryCard {
  id: number
  symbol: string
  label: string
  isFlipped: boolean
  isMatched: boolean
}

export interface MemoryScoreBreakdown {
  matchScore: number
  efficiencyBonus: number
  timeBonus: number
  difficultyMultiplier: number
  totalScore: number
  stars: 1 | 2 | 3
  accuracyPercent: number
  elapsedSec: number
}

export interface MemoryGameState {
  roundId: number
  difficulty: MemoryDifficulty
  cards: MemoryCard[]
  selectedIds: number[]
  closingIds: number[]
  phase: MemoryGamePhase
  moves: number
  matchedPairs: number
  combo: number
  maxCombo: number
  matchScore: number
  lastMatchDelta: number
  elapsedMs: number
  finalScore: MemoryScoreBreakdown | null
}

export interface DifficultyBestRecord {
  bestMoves: number
  bestTimeSec: number
  bestStars: 1 | 2 | 3
  bestScore: number
}

export type MemoryRecordsByDifficulty = Partial<Record<MemoryDifficulty, DifficultyBestRecord>>

export interface RecordUpdateResult {
  records: MemoryRecordsByDifficulty
  isNewBestScore: boolean
  isNewBestMoves: boolean
  isNewBestTime: boolean
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export const MEMORY_RECORDS_STORAGE_KEY = 'degenerates:memory:records_v1'

export const MEMORY_TIMINGS = {
  flipTransitionMs: 340,
  matchResolveMs: 220,
  mismatchFlipBackMs: 820,
  winModalDelayMs: 500,
} as const

export const MEMORY_SYMBOLS: readonly MemorySymbolItem[] = [
  { symbol: '🎮', label: '手柄' },
  { symbol: '🎯', label: '靶心' },
  { symbol: '🎲', label: '骰子' },
  { symbol: '🎸', label: '吉他' },
  { symbol: '🎨', label: '调色板' },
  { symbol: '🎭', label: '面具' },
  { symbol: '🎪', label: '马戏团' },
  { symbol: '🎬', label: '场记板' },
  { symbol: '🚀', label: '火箭' },
  { symbol: '🏆', label: '奖杯' },
]

export const MEMORY_DIFFICULTIES: Record<MemoryDifficulty, MemoryDifficultyConfig> = {
  easy: {
    id: 'easy',
    label: '轻松',
    gridLabel: '4×3',
    cols: 4,
    rows: 3,
    pairs: 6,
    multiplier: 0.8,
    threeStarMaxMoves: 9,
    twoStarMaxMoves: 12,
  },
  normal: {
    id: 'normal',
    label: '标准',
    gridLabel: '4×4',
    cols: 4,
    rows: 4,
    pairs: 8,
    multiplier: 1.0,
    threeStarMaxMoves: 13,
    twoStarMaxMoves: 17,
  },
  hard: {
    id: 'hard',
    label: '挑战',
    gridLabel: '4×5',
    cols: 4,
    rows: 5,
    pairs: 10,
    multiplier: 1.3,
    threeStarMaxMoves: 17,
    twoStarMaxMoves: 22,
  },
}

export const MEMORY_DIFFICULTY_LIST: readonly MemoryDifficultyConfig[] = [
  MEMORY_DIFFICULTIES.easy,
  MEMORY_DIFFICULTIES.normal,
  MEMORY_DIFFICULTIES.hard,
]

export type MemoryGameAction =
  | { type: 'FLIP_CARD'; cardId: number; elapsedMs?: number }
  | { type: 'RESOLVE_MATCH'; roundId: number }
  | { type: 'RESOLVE_MISMATCH'; roundId: number }
  | { type: 'CLEAR_CLOSING'; roundId: number; cardIds: readonly number[] }
  | { type: 'SHOW_WIN_MODAL'; roundId: number }
  | { type: 'RESTART'; rng?: () => number }
  | { type: 'CHANGE_DIFFICULTY'; difficulty: MemoryDifficulty; rng?: () => number }

/**
 * Standard in-place Fisher-Yates shuffle returning a new array.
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

export function createDeck(
  difficulty: MemoryDifficulty,
  rng: () => number = Math.random
): MemoryCard[] {
  const { pairs } = MEMORY_DIFFICULTIES[difficulty]
  const chosenSymbols = MEMORY_SYMBOLS.slice(0, pairs)
  const doubled = [...chosenSymbols, ...chosenSymbols]
  const shuffled = shuffleFisherYates(doubled, rng)
  return shuffled.map((item, index) => ({
    id: index,
    symbol: item.symbol,
    label: item.label,
    isFlipped: false,
    isMatched: false,
  }))
}

export function createInitialMemoryState(
  difficulty: MemoryDifficulty = 'normal',
  roundId = 1,
  rng: () => number = Math.random
): MemoryGameState {
  return {
    roundId,
    difficulty,
    cards: createDeck(difficulty, rng),
    selectedIds: [],
    closingIds: [],
    phase: 'idle',
    moves: 0,
    matchedPairs: 0,
    combo: 0,
    maxCombo: 0,
    matchScore: 0,
    lastMatchDelta: 0,
    elapsedMs: 0,
    finalScore: null,
  }
}

export function computeMatchDelta(combo: number): number {
  const safeCombo = Math.max(1, Math.floor(combo))
  const multiplier = Math.min(2.5, 1 + 0.25 * (safeCombo - 1))
  return 100 * multiplier
}

export function computeStarRating(difficulty: MemoryDifficulty, moves: number): 1 | 2 | 3 {
  const config = MEMORY_DIFFICULTIES[difficulty]
  if (moves <= config.threeStarMaxMoves) return 3
  if (moves <= config.twoStarMaxMoves) return 2
  return 1
}

export function computeScoreBreakdown(params: {
  difficulty: MemoryDifficulty
  matchScore: number
  moves: number
  elapsedSec: number
}): MemoryScoreBreakdown {
  const config = MEMORY_DIFFICULTIES[params.difficulty]
  const safeMoves = Math.max(config.pairs, Math.floor(params.moves))
  const safeElapsedSec = Math.max(0, Math.floor(params.elapsedSec))
  const efficiencyBonus = Math.max(0, (2 * config.pairs - safeMoves) * 60)
  const timeBonus = Math.max(0, (config.pairs * 8 - safeElapsedSec) * 10)
  const totalScore = Math.round(
    (params.matchScore + efficiencyBonus + timeBonus) * config.multiplier
  )
  const stars = computeStarRating(params.difficulty, safeMoves)
  const accuracyPercent = Math.min(100, Math.round((config.pairs / safeMoves) * 100))

  return {
    matchScore: params.matchScore,
    efficiencyBonus,
    timeBonus,
    difficultyMultiplier: config.multiplier,
    totalScore,
    stars,
    accuracyPercent,
    elapsedSec: safeElapsedSec,
  }
}

export function formatDuration(totalSeconds: number): string {
  const safeSec = Math.max(0, Math.floor(totalSeconds))
  const minutes = Math.floor(safeSec / 60)
  const seconds = safeSec % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function mergeClosingIds(
  currentClosing: readonly number[],
  toAdd: readonly number[],
  excludeId?: number
): number[] {
  const set = new Set<number>(currentClosing)
  for (const id of toAdd) {
    set.add(id)
  }
  if (excludeId !== undefined) {
    set.delete(excludeId)
  }
  return Array.from(set)
}

export function memoryGameReducer(
  state: MemoryGameState,
  action: MemoryGameAction
): MemoryGameState {
  switch (action.type) {
    case 'RESTART': {
      return createInitialMemoryState(state.difficulty, state.roundId + 1, action.rng)
    }

    case 'CHANGE_DIFFICULTY': {
      if (action.difficulty === state.difficulty) {
        return state
      }
      return createInitialMemoryState(action.difficulty, state.roundId + 1, action.rng)
    }

    case 'RESOLVE_MATCH': {
      if (action.roundId !== state.roundId || state.phase !== 'resolving_match') {
        return state
      }
      if (state.selectedIds.length !== 2) {
        return state
      }
      const matchedSet = new Set(state.selectedIds)
      return {
        ...state,
        cards: state.cards.map((card) =>
          matchedSet.has(card.id) ? { ...card, isFlipped: true, isMatched: true } : card
        ),
        selectedIds: [],
        phase: 'playing',
      }
    }

    case 'RESOLVE_MISMATCH': {
      if (action.roundId !== state.roundId || state.phase !== 'resolving_mismatch') {
        return state
      }
      if (state.selectedIds.length !== 2) {
        return state
      }
      const closeSet = new Set(state.selectedIds)
      return {
        ...state,
        cards: state.cards.map((card) =>
          closeSet.has(card.id) ? { ...card, isFlipped: false } : card
        ),
        selectedIds: [],
        closingIds: mergeClosingIds(state.closingIds, state.selectedIds),
        phase: 'playing',
      }
    }

    case 'CLEAR_CLOSING': {
      if (action.roundId !== state.roundId || state.closingIds.length === 0) {
        return state
      }
      const removeSet = new Set(action.cardIds)
      const nextClosing = state.closingIds.filter((id) => !removeSet.has(id))
      if (nextClosing.length === state.closingIds.length) {
        return state
      }
      return {
        ...state,
        closingIds: nextClosing,
      }
    }

    case 'SHOW_WIN_MODAL': {
      if (action.roundId !== state.roundId || state.phase !== 'won_pending') {
        return state
      }
      return {
        ...state,
        phase: 'won',
      }
    }

    case 'FLIP_CARD': {
      if (state.phase === 'won_pending' || state.phase === 'won') {
        return state
      }

      const targetCard = state.cards.find((card) => card.id === action.cardId)
      if (!targetCard || targetCard.isMatched) {
        return state
      }

      if (state.selectedIds.includes(action.cardId)) {
        return state
      }

      const nextElapsedMs =
        action.elapsedMs !== undefined && Number.isFinite(action.elapsedMs)
          ? Math.max(state.elapsedMs, Math.floor(action.elapsedMs))
          : state.elapsedMs

      // Preempt mismatch 820ms wait: immediately close previous pair and open the 3rd card
      if (state.phase === 'resolving_mismatch') {
        const previousMismatch = state.selectedIds
        const closeSet = new Set(previousMismatch)
        return {
          ...state,
          cards: state.cards.map((card) => {
            if (card.id === action.cardId) {
              return { ...card, isFlipped: true }
            }
            if (closeSet.has(card.id)) {
              return { ...card, isFlipped: false }
            }
            return card
          }),
          selectedIds: [action.cardId],
          closingIds: mergeClosingIds(state.closingIds, previousMismatch, action.cardId),
          phase: 'playing',
          elapsedMs: nextElapsedMs,
        }
      }

      // Preempt match 220ms settle window: finalize previous pair as matched and open the 3rd card
      if (state.phase === 'resolving_match') {
        const matchedSet = new Set(state.selectedIds)
        return {
          ...state,
          cards: state.cards.map((card) => {
            if (card.id === action.cardId) {
              return { ...card, isFlipped: true }
            }
            if (matchedSet.has(card.id)) {
              return { ...card, isFlipped: true, isMatched: true }
            }
            return card
          }),
          selectedIds: [action.cardId],
          closingIds: state.closingIds.filter((id) => id !== action.cardId),
          phase: 'playing',
          elapsedMs: nextElapsedMs,
        }
      }

      // First card of a hand
      if (state.selectedIds.length === 0) {
        return {
          ...state,
          cards: state.cards.map((card) =>
            card.id === action.cardId ? { ...card, isFlipped: true } : card
          ),
          selectedIds: [action.cardId],
          closingIds: state.closingIds.filter((id) => id !== action.cardId),
          phase: 'playing',
          elapsedMs: nextElapsedMs,
        }
      }

      // Second card of a hand
      if (state.selectedIds.length === 1) {
        const firstId = state.selectedIds[0]
        const firstCard = state.cards.find((card) => card.id === firstId)
        if (!firstCard || firstCard.id === targetCard.id) {
          return state
        }

        const nextMoves = state.moves + 1
        const isPairMatch = firstCard.symbol === targetCard.symbol
        const nextClosing = state.closingIds.filter((id) => id !== action.cardId)

        if (isPairMatch) {
          const nextCombo = state.combo + 1
          const nextMaxCombo = Math.max(state.maxCombo, nextCombo)
          const matchDelta = computeMatchDelta(nextCombo)
          const nextMatchScore = state.matchScore + matchDelta
          const nextMatchedPairs = state.matchedPairs + 1
          const config = MEMORY_DIFFICULTIES[state.difficulty]
          const isVictory = nextMatchedPairs >= config.pairs

          if (isVictory) {
            const elapsedSec = Math.floor(nextElapsedMs / 1000)
            const finalScore = computeScoreBreakdown({
              difficulty: state.difficulty,
              matchScore: nextMatchScore,
              moves: nextMoves,
              elapsedSec,
            })
            return {
              ...state,
              cards: state.cards.map((card) =>
                card.id === firstId || card.id === action.cardId
                  ? { ...card, isFlipped: true, isMatched: true }
                  : card
              ),
              selectedIds: [],
              closingIds: nextClosing,
              phase: 'won_pending',
              moves: nextMoves,
              matchedPairs: nextMatchedPairs,
              combo: nextCombo,
              maxCombo: nextMaxCombo,
              matchScore: nextMatchScore,
              lastMatchDelta: matchDelta,
              elapsedMs: nextElapsedMs,
              finalScore,
            }
          }

          return {
            ...state,
            cards: state.cards.map((card) =>
              card.id === action.cardId ? { ...card, isFlipped: true } : card
            ),
            selectedIds: [firstId, action.cardId],
            closingIds: nextClosing,
            phase: 'resolving_match',
            moves: nextMoves,
            matchedPairs: nextMatchedPairs,
            combo: nextCombo,
            maxCombo: nextMaxCombo,
            matchScore: nextMatchScore,
            lastMatchDelta: matchDelta,
            elapsedMs: nextElapsedMs,
          }
        }

        // Mismatch
        return {
          ...state,
          cards: state.cards.map((card) =>
            card.id === action.cardId ? { ...card, isFlipped: true } : card
          ),
          selectedIds: [firstId, action.cardId],
          closingIds: nextClosing,
          phase: 'resolving_mismatch',
          moves: nextMoves,
          combo: 0,
          lastMatchDelta: 0,
          elapsedMs: nextElapsedMs,
        }
      }

      return state
    }

    default:
      return state
  }
}

/**
 * Finds the next focusable (unmatched) card index when navigating a cols × rows grid
 * with arrow keys, skipping over disabled/matched cards without losing keyboard continuity.
 */
export function findNextFocusableCardIndex(
  cards: readonly MemoryCard[],
  currentIndex: number,
  cols: number,
  direction: GridDirection
): number | null {
  if (cards.length === 0 || cols <= 0) return null

  const safeCurrent = currentIndex >= 0 && currentIndex < cards.length ? currentIndex : 0
  const rows = Math.ceil(cards.length / cols)
  const startRow = Math.floor(safeCurrent / cols)
  const startCol = safeCurrent % cols

  const deltaMap: Record<GridDirection, [number, number]> = {
    up: [-1, 0],
    down: [1, 0],
    left: [0, -1],
    right: [0, 1],
  }
  const [dr, dc] = deltaMap[direction]

  // 1. Walk strictly along the requested direction within grid bounds
  let r = startRow + dr
  let c = startCol + dc
  while (r >= 0 && r < rows && c >= 0 && c < cols) {
    const idx = r * cols + c
    if (idx < cards.length && !cards[idx].isMatched) {
      return idx
    }
    r += dr
    c += dc
  }

  // 2. Scan unmatched cards in the requested directional half-plane, preferring closest neighbor
  let bestHalfPlaneIndex: number | null = null
  let bestHalfPlaneScore = Number.POSITIVE_INFINITY

  for (let idx = 0; idx < cards.length; idx += 1) {
    if (idx === safeCurrent || cards[idx].isMatched) continue
    const candRow = Math.floor(idx / cols)
    const candCol = idx % cols
    const primaryDelta = (candRow - startRow) * dr + (candCol - startCol) * dc
    if (primaryDelta <= 0) continue

    const crossDelta = dr !== 0 ? Math.abs(candCol - startCol) : Math.abs(candRow - startRow)
    const distanceScore = (primaryDelta + crossDelta) * 100 + crossDelta * 10 + idx * 0.001
    if (distanceScore < bestHalfPlaneScore) {
      bestHalfPlaneScore = distanceScore
      bestHalfPlaneIndex = idx
    }
  }

  if (bestHalfPlaneIndex !== null) {
    return bestHalfPlaneIndex
  }

  // 3. Fallback: scan nearest remaining unmatched card anywhere on the board
  let bestFallbackIndex: number | null = null
  let bestFallbackScore = Number.POSITIVE_INFINITY

  for (let idx = 0; idx < cards.length; idx += 1) {
    if (idx === safeCurrent || cards[idx].isMatched) continue
    const candRow = Math.floor(idx / cols)
    const candCol = idx % cols
    const manhattan = Math.abs(candRow - startRow) + Math.abs(candCol - startCol)
    const score = manhattan * 100 + idx * 0.001
    if (score < bestFallbackScore) {
      bestFallbackScore = score
      bestFallbackIndex = idx
    }
  }

  return bestFallbackIndex
}

function getDefaultStorage(): StorageLike | null {
  try {
    const scope = globalThis as { localStorage?: StorageLike }
    return scope.localStorage ?? null
  } catch {
    return null
  }
}

function isValidStars(value: unknown): value is 1 | 2 | 3 {
  return value === 1 || value === 2 || value === 3
}

function sanitizeDifficultyRecord(
  difficulty: MemoryDifficulty,
  raw: unknown
): DifficultyBestRecord | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  const { bestMoves, bestTimeSec, bestStars, bestScore } = record
  const minMoves = MEMORY_DIFFICULTIES[difficulty].pairs

  if (
    typeof bestMoves !== 'number' ||
    !Number.isInteger(bestMoves) ||
    bestMoves < minMoves ||
    typeof bestTimeSec !== 'number' ||
    !Number.isInteger(bestTimeSec) ||
    bestTimeSec < 0 ||
    !isValidStars(bestStars) ||
    typeof bestScore !== 'number' ||
    !Number.isInteger(bestScore) ||
    bestScore <= 0
  ) {
    return null
  }

  return {
    bestMoves,
    bestTimeSec,
    bestStars,
    bestScore,
  }
}

export function readMemoryRecords(
  storage: StorageLike | null = getDefaultStorage()
): MemoryRecordsByDifficulty {
  if (!storage) return {}
  try {
    const raw = storage.getItem(MEMORY_RECORDS_STORAGE_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return {}
    const parsedObj = parsed as Record<string, unknown>
    const result: MemoryRecordsByDifficulty = {}
    for (const diff of ['easy', 'normal', 'hard'] as const) {
      const sanitized = sanitizeDifficultyRecord(diff, parsedObj[diff])
      if (sanitized) {
        result[diff] = sanitized
      }
    }
    return result
  } catch {
    return {}
  }
}

export function saveMemoryRecord(
  difficulty: MemoryDifficulty,
  outcome: {
    moves: number
    elapsedSec: number
    stars: 1 | 2 | 3
    totalScore: number
  },
  storage: StorageLike | null = getDefaultStorage()
): RecordUpdateResult {
  const existingAll = readMemoryRecords(storage)
  const prev = existingAll[difficulty]
  const safeMoves = Math.max(MEMORY_DIFFICULTIES[difficulty].pairs, Math.floor(outcome.moves))
  const safeTimeSec = Math.max(0, Math.floor(outcome.elapsedSec))
  const safeScore = Math.max(1, Math.floor(outcome.totalScore))

  const isNewBestScore = !prev || safeScore > prev.bestScore
  const isNewBestMoves = !prev || safeMoves < prev.bestMoves
  const isNewBestTime = !prev || safeTimeSec < prev.bestTimeSec

  const merged: DifficultyBestRecord = {
    bestMoves: prev ? Math.min(prev.bestMoves, safeMoves) : safeMoves,
    bestTimeSec: prev ? Math.min(prev.bestTimeSec, safeTimeSec) : safeTimeSec,
    bestStars: prev ? (Math.max(prev.bestStars, outcome.stars) as 1 | 2 | 3) : outcome.stars,
    bestScore: prev ? Math.max(prev.bestScore, safeScore) : safeScore,
  }

  const nextAll: MemoryRecordsByDifficulty = {
    ...existingAll,
    [difficulty]: merged,
  }

  if (storage) {
    try {
      storage.setItem(MEMORY_RECORDS_STORAGE_KEY, JSON.stringify(nextAll))
    } catch {
      // Ignore storage quota or privacy mode errors
    }
  }

  return {
    records: nextAll,
    isNewBestScore,
    isNewBestMoves,
    isNewBestTime,
  }
}
