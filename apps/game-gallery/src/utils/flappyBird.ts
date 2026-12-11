export type FlappyGameState = 'ready' | 'playing' | 'paused' | 'dying' | 'over'

export type FlappyCollisionReason = 'ground' | 'pipe'

export interface FlappyDifficultyTier {
  level: 1 | 2 | 3 | 4
  label: string
  minScore: number
  pipeSpeed: number
  pipeGap: number
  pipeSpacing: number
  maxDeltaY: number
}

export interface FlappyBirdBody {
  x: number
  y: number
  vy: number
}

export interface FlappyPipe {
  id: number
  x: number
  topHeight: number
  gap: number
  passed: boolean
}

export interface FlappyRect {
  left: number
  top: number
  right: number
  bottom: number
}

export interface FlappyEngineState {
  state: FlappyGameState
  bird: FlappyBirdBody
  pipes: FlappyPipe[]
  score: number
  bestScore: number
  preRunBestScore: number
  isNewRecord: boolean
  groundOffset: number
  dyingElapsedMs: number
  elapsedTimeMs: number
  nextPipeId: number
  lastPipeTopHeight: number | null
}

export interface FlappyStepResult {
  state: FlappyEngineState
  scored: boolean
  collided: FlappyCollisionReason | null
  transitionedToOver: boolean
}

// Authoritative logical canvas & ground line constants
export const CANVAS_WIDTH = 400
export const CANVAS_HEIGHT = 600
export const GROUND_HEIGHT = 84
export const GROUND_Y = CANVAS_HEIGHT - GROUND_HEIGHT // 516
// Divisible by 16, 20, 24, 30, 32, 40, 48, 60, 64, 80, 96, 120, 160, 240, 320, 480
export const GROUND_SCROLL_WRAP = 960

// Bird & physics constants (second-based SI units: px, px/s, px/s²)
export const BIRD_CENTER_X = 96
export const BIRD_INIT_Y = 250
export const HITBOX_R = 11
export const CEILING_MIN_Y = 14
export const GRAVITY = 1280
export const JUMP_IMPULSE = -375
export const MAX_FALL_SPEED = 540
export const PIPE_WIDTH = 64
export const PIPE_MARGIN = 58
export const DYING_DURATION_MS = 350
export const MAX_DT_SECONDS = 0.05

// 4-tier dynamic difficulty curve indexed by score
export const DIFFICULTY_TIERS: readonly FlappyDifficultyTier[] = [
  {
    level: 1,
    label: '入门',
    minScore: 0,
    pipeSpeed: 145,
    pipeGap: 160,
    pipeSpacing: 230,
    maxDeltaY: 130,
  },
  {
    level: 2,
    label: '进阶',
    minScore: 10,
    pipeSpeed: 165,
    pipeGap: 146,
    pipeSpacing: 225,
    maxDeltaY: 145,
  },
  {
    level: 3,
    label: '疾风',
    minScore: 25,
    pipeSpeed: 185,
    pipeGap: 134,
    pipeSpacing: 225,
    maxDeltaY: 150,
  },
  {
    level: 4,
    label: '极限',
    minScore: 50,
    pipeSpeed: 205,
    pipeGap: 124,
    pipeSpacing: 230,
    maxDeltaY: 150,
  },
] as const

export function getDifficultyTier(score: number): FlappyDifficultyTier {
  const safeScore = Number.isFinite(score) ? score : 0
  if (safeScore >= 50) return DIFFICULTY_TIERS[3]
  if (safeScore >= 25) return DIFFICULTY_TIERS[2]
  if (safeScore >= 10) return DIFFICULTY_TIERS[1]
  return DIFFICULTY_TIERS[0]
}

export function clampDeltaSeconds(deltaMs: number): number {
  if (!Number.isFinite(deltaMs) || deltaMs <= 0) {
    return 0
  }
  return Math.min(deltaMs / 1000, MAX_DT_SECONDS)
}

export function createInitialBird(): FlappyBirdBody {
  return {
    x: BIRD_CENTER_X,
    y: BIRD_INIT_Y,
    vy: 0,
  }
}

export function createInitialEngineState(bestScore = 0): FlappyEngineState {
  const normalizedBest = Number.isFinite(bestScore) && bestScore > 0 ? Math.floor(bestScore) : 0
  return {
    state: 'ready',
    bird: createInitialBird(),
    pipes: [],
    score: 0,
    bestScore: normalizedBest,
    preRunBestScore: normalizedBest,
    isNewRecord: false,
    groundOffset: 0,
    dyingElapsedMs: 0,
    elapsedTimeMs: 0,
    nextPipeId: 1,
    lastPipeTopHeight: null,
  }
}

export function isNewHighScore(score: number, previousBestScore: number): boolean {
  const safeScore = Number.isFinite(score) ? score : 0
  const safePrev = Number.isFinite(previousBestScore) ? previousBestScore : 0
  return safeScore > 0 && safeScore > safePrev
}

export function applyJumpImpulse(bird: FlappyBirdBody): FlappyBirdBody {
  return {
    ...bird,
    vy: JUMP_IMPULSE,
  }
}

/**
 * Semi-implicit Euler integration for active flight with soft ceiling clamp.
 */
export function stepBirdPhysics(bird: FlappyBirdBody, dt: number): FlappyBirdBody {
  if (!Number.isFinite(dt) || dt <= 0) {
    return bird
  }
  let nextVy = Math.min(MAX_FALL_SPEED, bird.vy + GRAVITY * dt)
  let nextY = bird.y + nextVy * dt

  // Soft ceiling: touching top never kills, zeroes upward velocity
  if (nextY < CEILING_MIN_Y) {
    nextY = CEILING_MIN_Y
    nextVy = Math.max(0, nextVy)
  }

  return {
    x: bird.x,
    y: nextY,
    vy: nextVy,
  }
}

/**
 * Semi-implicit Euler fall during the 'dying' feedback window; settles cleanly on GROUND_Y.
 */
export function stepDyingBirdPhysics(bird: FlappyBirdBody, dt: number): FlappyBirdBody {
  if (!Number.isFinite(dt) || dt <= 0) {
    return bird
  }
  const floorRestY = GROUND_Y - HITBOX_R
  if (bird.y >= floorRestY) {
    return {
      x: bird.x,
      y: floorRestY,
      vy: 0,
    }
  }

  let nextVy = Math.min(MAX_FALL_SPEED, bird.vy + GRAVITY * dt)
  let nextY = bird.y + nextVy * dt

  if (nextY >= floorRestY) {
    nextY = floorRestY
    nextVy = 0
  }

  return {
    x: bird.x,
    y: nextY,
    vy: nextVy,
  }
}

export function circleIntersectsRect(
  cx: number,
  cy: number,
  radius: number,
  rect: FlappyRect
): boolean {
  const closestX = Math.max(rect.left, Math.min(cx, rect.right))
  const closestY = Math.max(rect.top, Math.min(cy, rect.bottom))
  const dx = cx - closestX
  const dy = cy - closestY
  return dx * dx + dy * dy <= radius * radius
}

export function getPipeRects(pipe: FlappyPipe): { top: FlappyRect; bottom: FlappyRect } {
  const left = pipe.x
  const right = pipe.x + PIPE_WIDTH
  return {
    // Upper pipe extends to -Infinity to prevent flying over the top edge of the canvas
    top: {
      left,
      top: Number.NEGATIVE_INFINITY,
      right,
      bottom: pipe.topHeight,
    },
    bottom: {
      left,
      top: pipe.topHeight + pipe.gap,
      right,
      bottom: GROUND_Y,
    },
  }
}

export function checkPipeCollision(
  bird: FlappyBirdBody,
  pipe: FlappyPipe,
  hitboxRadius = HITBOX_R
): boolean {
  const { top, bottom } = getPipeRects(pipe)
  return (
    circleIntersectsRect(bird.x, bird.y, hitboxRadius, top) ||
    circleIntersectsRect(bird.x, bird.y, hitboxRadius, bottom)
  )
}

export function checkGroundCollision(bird: FlappyBirdBody, hitboxRadius = HITBOX_R): boolean {
  return bird.y + hitboxRadius >= GROUND_Y
}

export function checkCollision(
  bird: FlappyBirdBody,
  pipes: readonly FlappyPipe[],
  hitboxRadius = HITBOX_R
): FlappyCollisionReason | null {
  if (checkGroundCollision(bird, hitboxRadius)) {
    return 'ground'
  }
  for (const pipe of pipes) {
    if (checkPipeCollision(bird, pipe, hitboxRadius)) {
      return 'pipe'
    }
  }
  return null
}

/**
 * Computes valid topHeight range intersecting [PIPE_MARGIN, GROUND_Y - pipeGap - PIPE_MARGIN]
 * with [prevTopHeight - maxDeltaY, prevTopHeight + maxDeltaY] when a previous pipe exists.
 */
export function getPipeTopHeightRange(
  pipeGap: number,
  prevTopHeight: number | null,
  maxDeltaY: number
): { min: number; max: number } {
  const globalMin = PIPE_MARGIN
  const globalMax = Math.max(globalMin, GROUND_Y - pipeGap - PIPE_MARGIN)

  if (prevTopHeight === null || !Number.isFinite(prevTopHeight)) {
    return { min: globalMin, max: globalMax }
  }

  const clampedPrev = Math.max(globalMin, Math.min(globalMax, prevTopHeight))
  const safeMaxDelta = Math.max(0, maxDeltaY)
  const min = Math.max(globalMin, clampedPrev - safeMaxDelta)
  const max = Math.min(globalMax, clampedPrev + safeMaxDelta)

  return min <= max ? { min, max } : { min: globalMin, max: globalMax }
}

export function createNextPipe(options: {
  id: number
  x: number
  tier: FlappyDifficultyTier
  prevTopHeight: number | null
  rng?: () => number
}): FlappyPipe {
  const { id, x, tier, prevTopHeight, rng = Math.random } = options
  const { min, max } = getPipeTopHeightRange(tier.pipeGap, prevTopHeight, tier.maxDeltaY)
  const rawRoll = rng()
  const t = Number.isFinite(rawRoll) ? Math.max(0, Math.min(1, rawRoll)) : 0.5
  const topHeight = min + t * (max - min)

  return {
    id,
    x,
    topHeight,
    gap: tier.pipeGap,
    passed: false,
  }
}

export function shouldSpawnPipe(pipes: readonly FlappyPipe[], pipeSpacing: number): boolean {
  if (pipes.length === 0) {
    return true
  }
  const rightmostPipe = pipes[pipes.length - 1]
  return rightmostPipe.x <= CANVAS_WIDTH - pipeSpacing
}

/**
 * Starts the run from 'ready' with an immediate jump impulse, or applies jump impulse in 'playing'.
 * Ignored in 'paused', 'dying', and 'over'.
 */
export function flapFlappyEngine(engine: FlappyEngineState): FlappyEngineState {
  if (engine.state === 'ready') {
    return {
      ...engine,
      state: 'playing',
      bird: applyJumpImpulse(createInitialBird()),
      pipes: [],
      score: 0,
      preRunBestScore: engine.bestScore,
      isNewRecord: false,
      dyingElapsedMs: 0,
      lastPipeTopHeight: null,
    }
  }

  if (engine.state === 'playing') {
    return {
      ...engine,
      bird: applyJumpImpulse(engine.bird),
    }
  }

  return engine
}

export function pauseFlappyEngine(engine: FlappyEngineState): FlappyEngineState {
  if (engine.state !== 'playing') {
    return engine
  }
  return {
    ...engine,
    state: 'paused',
  }
}

export function togglePauseFlappyEngine(engine: FlappyEngineState): FlappyEngineState {
  if (engine.state === 'playing') {
    return {
      ...engine,
      state: 'paused',
    }
  }
  if (engine.state === 'paused') {
    return {
      ...engine,
      state: 'playing',
    }
  }
  return engine
}

export function restartFlappyEngine(engine: FlappyEngineState): FlappyEngineState {
  return createInitialEngineState(engine.bestScore)
}

/**
 * Advances the Flappy Bird simulation by dt seconds (caller should pass clamped dt via clampDeltaSeconds).
 */
export function stepFlappyEngine(
  engine: FlappyEngineState,
  dt: number,
  rng: () => number = Math.random
): FlappyStepResult {
  if (!Number.isFinite(dt) || dt <= 0) {
    return {
      state: engine,
      scored: false,
      collided: null,
      transitionedToOver: false,
    }
  }

  if (engine.state === 'ready') {
    const idleSpeed = DIFFICULTY_TIERS[0].pipeSpeed * 0.45
    return {
      state: {
        ...engine,
        groundOffset: (engine.groundOffset + idleSpeed * dt) % GROUND_SCROLL_WRAP,
        elapsedTimeMs: engine.elapsedTimeMs + dt * 1000,
      },
      scored: false,
      collided: null,
      transitionedToOver: false,
    }
  }

  if (engine.state === 'paused' || engine.state === 'over') {
    return {
      state: engine,
      scored: false,
      collided: null,
      transitionedToOver: false,
    }
  }

  if (engine.state === 'dying') {
    const nextDyingElapsedMs = engine.dyingElapsedMs + dt * 1000
    const nextBird = stepDyingBirdPhysics(engine.bird, dt)
    const transitionedToOver = nextDyingElapsedMs >= DYING_DURATION_MS

    return {
      state: {
        ...engine,
        state: transitionedToOver ? 'over' : 'dying',
        bird: nextBird,
        dyingElapsedMs: Math.min(DYING_DURATION_MS, nextDyingElapsedMs),
        elapsedTimeMs: engine.elapsedTimeMs + dt * 1000,
      },
      scored: false,
      collided: null,
      transitionedToOver,
    }
  }

  // Active 'playing' simulation step
  const nextBird = stepBirdPhysics(engine.bird, dt)
  const currentTier = getDifficultyTier(engine.score)
  const nextGroundOffset = (engine.groundOffset + currentTier.pipeSpeed * dt) % GROUND_SCROLL_WRAP

  let nextScore = engine.score
  let scored = false
  const movedPipes: FlappyPipe[] = []

  for (const pipe of engine.pipes) {
    const nextX = pipe.x - currentTier.pipeSpeed * dt
    let nextPassed = pipe.passed

    if (!nextPassed && nextX + PIPE_WIDTH < nextBird.x) {
      nextPassed = true
      nextScore += 1
      scored = true
    }

    if (nextX + PIPE_WIDTH > 0) {
      movedPipes.push({
        ...pipe,
        x: nextX,
        passed: nextPassed,
      })
    }
  }

  const spawnTier = getDifficultyTier(nextScore)
  let nextPipeId = engine.nextPipeId
  let lastPipeTopHeight = engine.lastPipeTopHeight

  while (shouldSpawnPipe(movedPipes, spawnTier.pipeSpacing)) {
    const lastPipe = movedPipes[movedPipes.length - 1]
    const spawnX = lastPipe ? lastPipe.x + spawnTier.pipeSpacing : CANVAS_WIDTH
    const created = createNextPipe({
      id: nextPipeId,
      x: spawnX,
      tier: spawnTier,
      prevTopHeight: lastPipeTopHeight,
      rng,
    })
    movedPipes.push(created)
    nextPipeId += 1
    lastPipeTopHeight = created.topHeight
  }

  const nextIsNewRecord = isNewHighScore(nextScore, engine.preRunBestScore)
  const nextBestScore = Math.max(engine.bestScore, nextScore)
  const collided = checkCollision(nextBird, movedPipes)

  if (collided !== null) {
    const impactedBird: FlappyBirdBody = {
      x: nextBird.x,
      y: Math.min(nextBird.y, GROUND_Y - HITBOX_R),
      vy: collided === 'ground' ? 0 : Math.max(0, nextBird.vy),
    }

    return {
      state: {
        ...engine,
        state: 'dying',
        bird: impactedBird,
        pipes: movedPipes,
        score: nextScore,
        bestScore: nextBestScore,
        isNewRecord: nextIsNewRecord,
        groundOffset: nextGroundOffset,
        dyingElapsedMs: 0,
        elapsedTimeMs: engine.elapsedTimeMs + dt * 1000,
        nextPipeId,
        lastPipeTopHeight,
      },
      scored,
      collided,
      transitionedToOver: false,
    }
  }

  return {
    state: {
      ...engine,
      bird: nextBird,
      pipes: movedPipes,
      score: nextScore,
      bestScore: nextBestScore,
      isNewRecord: nextIsNewRecord,
      groundOffset: nextGroundOffset,
      elapsedTimeMs: engine.elapsedTimeMs + dt * 1000,
      nextPipeId,
      lastPipeTopHeight,
    },
    scored,
    collided: null,
    transitionedToOver: false,
  }
}
