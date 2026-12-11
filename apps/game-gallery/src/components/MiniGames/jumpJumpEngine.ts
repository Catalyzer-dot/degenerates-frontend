import Matter from 'matter-js'

// ---------------------------------------------------------------------------
// Core logical dimensions & calibrated physics constants (matter-js@^0.20.0)
// ---------------------------------------------------------------------------

export const CANVAS_WIDTH = 400
export const CANVAS_HEIGHT = 600

export const PLAYER_SIZE = 36
export const PLAYER_RADIUS = PLAYER_SIZE / 2
export const PLATFORM_HEIGHT = 16

/** Fixed physics simulation step (60 Hz). */
export const FIXED_STEP_MS = 1000 / 60
/** Frame delta clamp to avoid large jumps after tab switches or lag spikes. */
export const MAX_FRAME_DT_MS = 50
/** Upper bound on physics substeps per frame to avoid spiral-of-death. */
export const MAX_CATCHUP_STEPS = 5

/** Charge duration cap in milliseconds. */
export const MAX_CHARGE_MS = 1100
/** Launch elevation angle (-68 degrees). */
export const LAUNCH_ANGLE_DEG = -68
export const LAUNCH_ANGLE = (LAUNCH_ANGLE_DEG * Math.PI) / 180

/** Matter.js world & rigid body parameters calibrated for 308~315px full-charge range. */
export const GRAVITY_Y = 0.65
export const PLAYER_FRICTION = 0.001
export const PLAYER_FRICTION_AIR = 0.015
export const PLAYER_RESTITUTION = 0
export const PLAYER_DENSITY = 0.04

/** Continuous linear jump velocity magnitude mapping: 4.2 + p * 11.3 (p in [0, 1]). */
export const MIN_JUMP_FORCE = 4.2
export const JUMP_FORCE_RANGE = 11.3

/** Swept top-surface landing tolerances (in logical px). */
export const SWEEP_TOP_ENTER_TOLERANCE = 4
export const SWEEP_TOP_EXIT_TOLERANCE = 2
export const LANDING_SUPPORT_PAD = 4
export const TIPPING_OUTER_PAD = PLAYER_RADIUS + 2

/** Look-ahead camera anchor (bottom-left framing so next platform & bullseye stay visible). */
export const CAMERA_ANCHOR_X = 115
export const CAMERA_ANCHOR_Y = 432
export const CAMERA_SMOOTH_RATE = 8
export const CAMERA_FALL_CLAMP_OFFSET_Y = 60

/** Platform generation & retention parameters. */
export const INITIAL_PLATFORM_WIDTH = 92
export const INITIAL_PLATFORM_CENTER_X = CAMERA_ANCHOR_X
export const INITIAL_PLATFORM_Y = CAMERA_ANCHOR_Y + PLAYER_RADIUS
export const MIN_CENTER_DX = 110
export const INITIAL_MAX_CENTER_DX = 175
export const MAX_CENTER_DX = 220
export const CENTER_DX_SCALE_SCORE = 40
export const MIN_PLATFORM_RISE = 40
export const MAX_PLATFORM_RISE = 90
export const AHEAD_PLATFORM_COUNT = 6
export const BEHIND_PLATFORM_COUNT = 3
export const FALL_DEATH_OFFSET_Y = 260

/** Bullseye & combo scoring parameters. */
export const MAX_BULLSEYE_RADIUS = 13
export const BULLSEYE_WIDTH_RATIO = 0.2
export const MAX_BULLSEYE_POINTS = 16

/** Floating landing feedback lifetime in ms. */
export const LANDING_FEEDBACK_DURATION_MS = 900

// ---------------------------------------------------------------------------
// Types (exported for UI, modular Canvas renderer & art integration)
// ---------------------------------------------------------------------------

export type JumpPlayerPhase = 'grounded' | 'charging' | 'airborne' | 'tipping' | 'fallen'

export type LandingOutcomeKind = 'forward' | 'same-platform' | 'tipping'

export type RandomFn = () => number

export interface JumpPlatform {
  id: number
  x: number
  y: number
  width: number
  height: number
  centerX: number
  bullseyeRadius: number
}

export interface JumpCamera {
  x: number
  y: number
  anchorX: number
  anchorY: number
}

export interface JumpLandingEvent {
  id: number
  kind: LandingOutcomeKind
  platformIndex: number
  platformId: number
  x: number
  y: number
  pointsAwarded: number
  combo: number
  bullseyeHit: boolean
  skippedPlatforms: number
  tippingDirection: -1 | 0 | 1
}

export interface JumpLandingFeedback {
  id: number
  x: number
  y: number
  pointsAwarded: number
  combo: number
  bullseyeHit: boolean
  ageMs: number
  durationMs: number
}

export interface JumpPlayerSnapshot {
  x: number
  y: number
  vx: number
  vy: number
  angle: number
  radius: number
  phase: JumpPlayerPhase
  chargeMs: number
  /** Normalized charge progress in [0, 1], exposed for squash & gauge rendering. */
  chargeRatio: number
  /** Horizontal scale hook derived from charge/landing squash. */
  squashX: number
  /** Vertical scale hook derived from charge/landing squash. */
  squashY: number
  /** -1 for left edge slip, +1 for right edge slip, 0 otherwise. */
  tippingDirection: -1 | 0 | 1
}

export interface JumpJumpRenderState {
  platforms: readonly JumpPlatform[]
  currentPlatformIndex: number
  player: JumpPlayerSnapshot
  camera: JumpCamera
  score: number
  combo: number
  maxCombo: number
  jumpsCompleted: number
  isGameOver: boolean
  lastLandingEvent: JumpLandingEvent | null
  feedbacks: readonly JumpLandingFeedback[]
}

export interface JumpStepResult {
  substepsExecuted: number
  scoreChanged: boolean
  comboChanged: boolean
  gameOverTriggered: boolean
  landingEvents: JumpLandingEvent[]
}

// ---------------------------------------------------------------------------
// Pure calculation helpers
// ---------------------------------------------------------------------------

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min
  if (value > max) return max
  return value
}

export function getChargeRatio(chargeMs: number): number {
  if (!Number.isFinite(chargeMs) || chargeMs <= 0) return 0
  return clamp(chargeMs / MAX_CHARGE_MS, 0, 1)
}

export function computeJumpForce(chargeRatio: number): number {
  const p = clamp(chargeRatio, 0, 1)
  return MIN_JUMP_FORCE + p * JUMP_FORCE_RANGE
}

export function computeLaunchVelocity(chargeRatio: number): { vx: number; vy: number } {
  const force = computeJumpForce(chargeRatio)
  return {
    vx: Math.cos(LAUNCH_ANGLE) * force,
    vy: Math.sin(LAUNCH_ANGLE) * force,
  }
}

export function getBullseyeRadius(platformWidth: number): number {
  return Math.min(MAX_BULLSEYE_RADIUS, platformWidth * BULLSEYE_WIDTH_RATIO)
}

export function getPlatformWidthRange(score: number): { min: number; max: number } {
  if (score <= 10) return { min: 76, max: 100 }
  if (score <= 30) return { min: 62, max: 86 }
  return { min: 50, max: 74 }
}

export function getCenterDxRange(score: number): { min: number; max: number } {
  const progress = clamp(score / CENTER_DX_SCALE_SCORE, 0, 1)
  return {
    min: MIN_CENTER_DX,
    max: INITIAL_MAX_CENTER_DX + (MAX_CENTER_DX - INITIAL_MAX_CENTER_DX) * progress,
  }
}

export function computeBullseyeScore(previousCombo: number): {
  combo: number
  pointsAwarded: number
} {
  const combo = previousCombo + 1
  const pointsAwarded = Math.min(MAX_BULLSEYE_POINTS, 2 * combo)
  return { combo, pointsAwarded }
}

export function createPlatformFromCenter(
  id: number,
  centerX: number,
  y: number,
  width: number
): JumpPlatform {
  return {
    id,
    x: centerX - width / 2,
    y,
    width,
    height: PLATFORM_HEIGHT,
    centerX,
    bullseyeRadius: getBullseyeRadius(width),
  }
}

export function generateNextPlatform(
  prevPlatform: JumpPlatform,
  id: number,
  score: number,
  rng: RandomFn = Math.random
): JumpPlatform {
  const dxRange = getCenterDxRange(score)
  const widthRange = getPlatformWidthRange(score)

  const centerDx = dxRange.min + rng() * (dxRange.max - dxRange.min)
  const dy = -(MIN_PLATFORM_RISE + rng() * (MAX_PLATFORM_RISE - MIN_PLATFORM_RISE))
  const width = widthRange.min + rng() * (widthRange.max - widthRange.min)

  const centerX = prevPlatform.centerX + centerDx
  const y = prevPlatform.y + dy

  return createPlatformFromCenter(id, centerX, y, width)
}

export function computeCameraSmoothFactor(dtMs: number): number {
  const dtSec = Math.max(0, dtMs) / 1000
  return 1 - Math.exp(-CAMERA_SMOOTH_RATE * dtSec)
}

export interface SweptPlatformHit {
  platformIndex: number
  crossX: number
  t: number
  kind: 'support' | 'tipping'
  tippingDirection: -1 | 0 | 1
}

/**
 * Continuous swept top-surface check for a single fixed physics substep.
 * Only evaluates when descending (`vy > 0`). Picks the earliest crossed platform
 * from `minPlatformIndex` onward.
 */
export function evaluateSweptTopSurface(
  platforms: readonly JumpPlatform[],
  minPlatformIndex: number,
  prevX: number,
  prevBottom: number,
  currX: number,
  currBottom: number,
  vy: number
): SweptPlatformHit | null {
  if (vy <= 0) return null

  let bestHit: SweptPlatformHit | null = null

  for (let i = Math.max(0, minPlatformIndex); i < platforms.length; i += 1) {
    const platform = platforms[i]
    if (
      prevBottom <= platform.y + SWEEP_TOP_ENTER_TOLERANCE &&
      currBottom >= platform.y - SWEEP_TOP_EXIT_TOLERANCE
    ) {
      const denom = currBottom - prevBottom
      const t = denom > 1e-6 ? clamp((platform.y - prevBottom) / denom, 0, 1) : 1
      const crossX = prevX + (currX - prevX) * t

      const supportMin = platform.x - LANDING_SUPPORT_PAD
      const supportMax = platform.x + platform.width + LANDING_SUPPORT_PAD

      let candidate: SweptPlatformHit | null = null

      if (crossX >= supportMin && crossX <= supportMax) {
        candidate = {
          platformIndex: i,
          crossX,
          t,
          kind: 'support',
          tippingDirection: 0,
        }
      } else {
        const leftTipMin = platform.x - TIPPING_OUTER_PAD
        const rightTipMax = platform.x + platform.width + TIPPING_OUTER_PAD

        if (crossX >= leftTipMin && crossX < supportMin) {
          candidate = {
            platformIndex: i,
            crossX,
            t,
            kind: 'tipping',
            tippingDirection: -1,
          }
        } else if (crossX > supportMax && crossX <= rightTipMax) {
          candidate = {
            platformIndex: i,
            crossX,
            t,
            kind: 'tipping',
            tippingDirection: 1,
          }
        }
      }

      if (candidate && (bestHit === null || candidate.t < bestHit.t)) {
        bestHit = candidate
      }
    }
  }

  return bestHit
}

// ---------------------------------------------------------------------------
// Headless ballistic simulation helper (used for calibration & unit tests)
// ---------------------------------------------------------------------------

export interface BallisticSimulationResult {
  reached: boolean
  landingX: number | null
  maxRise: number
  steps: number
}

/**
 * Simulates a single jump from `(startX, startPlatformY - PLAYER_RADIUS)` to `targetY`
 * using the exact same Matter.js 0.20.0 fixed-step physics as `JumpJumpEngine`.
 */
export function simulateBallisticJump(
  chargeRatio: number,
  targetDy: number,
  maxSteps = 300
): BallisticSimulationResult {
  const engine = Matter.Engine.create({
    gravity: { x: 0, y: GRAVITY_Y },
  })
  const body = Matter.Bodies.circle(0, -PLAYER_RADIUS, PLAYER_RADIUS, {
    friction: PLAYER_FRICTION,
    frictionAir: PLAYER_FRICTION_AIR,
    restitution: PLAYER_RESTITUTION,
    density: PLAYER_DENSITY,
    label: 'player',
  })
  Matter.World.add(engine.world, body)

  const { vx, vy } = computeLaunchVelocity(chargeRatio)
  Matter.Body.setVelocity(body, { x: vx, y: vy })

  let prevX = body.position.x
  let prevBottom = body.position.y + PLAYER_RADIUS
  let maxRise = 0
  let landingX: number | null = null
  let steps = 0

  for (let i = 0; i < maxSteps; i += 1) {
    Matter.Engine.update(engine, FIXED_STEP_MS)
    steps += 1
    const currX = body.position.x
    const currBottom = body.position.y + PLAYER_RADIUS
    if (-currBottom > maxRise) {
      maxRise = -currBottom
    }

    if (body.velocity.y > 0 && prevBottom <= targetDy && currBottom >= targetDy) {
      const denom = currBottom - prevBottom
      const t = denom > 1e-6 ? clamp((targetDy - prevBottom) / denom, 0, 1) : 1
      landingX = prevX + (currX - prevX) * t
      break
    }

    prevX = currX
    prevBottom = currBottom
  }

  Matter.Events.off(engine, '')
  Matter.Composite.clear(engine.world, false)
  Matter.Engine.clear(engine)

  return {
    reached: landingX !== null,
    landingX,
    maxRise,
    steps,
  }
}

// ---------------------------------------------------------------------------
// JumpJumpEngine: Stateful headless physics + platform + camera engine
// ---------------------------------------------------------------------------

export interface JumpJumpEngineOptions {
  rng?: RandomFn
  initialPlatforms?: JumpPlatform[]
}

export class JumpJumpEngine {
  private engine: Matter.Engine | null = null
  private playerBody: Matter.Body | null = null
  private platforms: JumpPlatform[] = []
  private currentPlatformIndex = 0
  private nextPlatformId = 1
  private nextEventId = 1
  private rng: RandomFn

  private phase: JumpPlayerPhase = 'grounded'
  private chargeMs = 0
  private tippingDirection: -1 | 0 | 1 = 0
  private accumulatorMs = 0
  private landingBounceMs = 0

  private score = 0
  private combo = 0
  private maxCombo = 0
  private jumpsCompleted = 0
  private isGameOver = false

  private camera: JumpCamera = {
    x: 0,
    y: 0,
    anchorX: CAMERA_ANCHOR_X,
    anchorY: CAMERA_ANCHOR_Y,
  }

  private lastLandingEvent: JumpLandingEvent | null = null
  private feedbacks: JumpLandingFeedback[] = []

  constructor(options: JumpJumpEngineOptions = {}) {
    this.rng = options.rng ?? Math.random
    this.reset(options.initialPlatforms)
  }

  /**
   * Releases all Matter.js listeners, composites, and engine structures.
   * Safe to call multiple times (e.g. restart + unmount).
   */
  public disposePhysics(): void {
    if (this.engine) {
      Matter.Events.off(this.engine, '')
      Matter.Composite.clear(this.engine.world, false)
      Matter.Engine.clear(this.engine)
      this.engine = null
    }
    this.playerBody = null
  }

  public reset(customPlatforms?: JumpPlatform[]): void {
    this.disposePhysics()

    const engine = Matter.Engine.create({
      gravity: { x: 0, y: GRAVITY_Y },
    })
    this.engine = engine

    this.nextPlatformId = 1
    this.nextEventId = 1
    this.score = 0
    this.combo = 0
    this.maxCombo = 0
    this.jumpsCompleted = 0
    this.isGameOver = false
    this.phase = 'grounded'
    this.chargeMs = 0
    this.tippingDirection = 0
    this.accumulatorMs = 0
    this.landingBounceMs = 0
    this.lastLandingEvent = null
    this.feedbacks = []

    if (customPlatforms && customPlatforms.length > 0) {
      this.platforms = customPlatforms.map((p) => ({ ...p }))
      this.nextPlatformId = this.platforms.reduce((maxId, p) => Math.max(maxId, p.id), 0) + 1
    } else {
      const startPlatform = createPlatformFromCenter(
        this.nextPlatformId++,
        INITIAL_PLATFORM_CENTER_X,
        INITIAL_PLATFORM_Y,
        INITIAL_PLATFORM_WIDTH
      )
      this.platforms = [startPlatform]
      this.replenishPlatformsAhead()
    }

    this.currentPlatformIndex = 0
    const start = this.platforms[0]

    const playerBody = Matter.Bodies.circle(start.centerX, start.y - PLAYER_RADIUS, PLAYER_RADIUS, {
      friction: PLAYER_FRICTION,
      frictionAir: PLAYER_FRICTION_AIR,
      restitution: PLAYER_RESTITUTION,
      density: PLAYER_DENSITY,
      label: 'player',
    })
    // Must create dynamic first so Matter.js records _original mass/inertia before locking static
    Matter.Body.setStatic(playerBody, true)
    Matter.World.add(engine.world, playerBody)
    this.playerBody = playerBody

    this.camera = {
      x: playerBody.position.x - CAMERA_ANCHOR_X,
      y: playerBody.position.y - CAMERA_ANCHOR_Y,
      anchorX: CAMERA_ANCHOR_X,
      anchorY: CAMERA_ANCHOR_Y,
    }
  }

  /**
   * Repositions the grounded player horizontally on the current platform.
   * Useful for deterministic testing of edge-standing scenarios.
   */
  public setPlayerPositionOnCurrentPlatform(x: number): void {
    if (!this.playerBody) return
    const current = this.platforms[this.currentPlatformIndex]
    if (!current) return
    Matter.Body.setStatic(this.playerBody, true)
    Matter.Body.setPosition(this.playerBody, {
      x,
      y: current.y - PLAYER_RADIUS,
    })
    Matter.Body.setVelocity(this.playerBody, { x: 0, y: 0 })
    Matter.Body.setAngularVelocity(this.playerBody, 0)
    Matter.Body.setAngle(this.playerBody, 0)
    this.phase = 'grounded'
    this.chargeMs = 0
    this.tippingDirection = 0
    this.accumulatorMs = 0
  }

  public startCharge(): boolean {
    if (this.isGameOver || this.phase !== 'grounded' || !this.playerBody) {
      return false
    }
    this.phase = 'charging'
    this.chargeMs = 0
    this.accumulatorMs = 0
    Matter.Body.setVelocity(this.playerBody, { x: 0, y: 0 })
    Matter.Body.setAngularVelocity(this.playerBody, 0)
    Matter.Body.setStatic(this.playerBody, true)
    return true
  }

  /**
   * Safely cancels an active charge (e.g. on blur, visibilitychange, or pointercancel)
   * without launching the player.
   */
  public cancelCharge(): boolean {
    if (this.phase !== 'charging') return false
    this.phase = 'grounded'
    this.chargeMs = 0
    this.accumulatorMs = 0
    return true
  }

  public releaseCharge(): boolean {
    if (this.isGameOver || this.phase !== 'charging' || !this.playerBody) {
      return false
    }
    const chargeRatio = getChargeRatio(this.chargeMs)
    const { vx, vy } = computeLaunchVelocity(chargeRatio)

    Matter.Body.setStatic(this.playerBody, false)
    Matter.Body.setAngle(this.playerBody, 0)
    Matter.Body.setAngularVelocity(this.playerBody, 0)
    Matter.Body.setVelocity(this.playerBody, { x: vx, y: vy })

    this.phase = 'airborne'
    this.chargeMs = 0
    this.accumulatorMs = 0
    this.landingBounceMs = 0
    return true
  }

  /**
   * Advances simulation by `rawDtMs` using real-ms charging and a fixed-step
   * Matter.js accumulator (1000/60 ms, capped to 5 catch-up steps per frame).
   */
  public step(rawDtMs: number): JumpStepResult {
    const dt = clamp(Number.isFinite(rawDtMs) ? rawDtMs : 0, 0, MAX_FRAME_DT_MS)
    const prevScore = this.score
    const prevCombo = this.combo
    const wasGameOver = this.isGameOver
    const landingEvents: JumpLandingEvent[] = []
    let substepsExecuted = 0

    // Age floating visual feedbacks & landing bounce smoothly in real ms
    if (this.feedbacks.length > 0) {
      this.feedbacks = this.feedbacks
        .map((item) => ({ ...item, ageMs: item.ageMs + dt }))
        .filter((item) => item.ageMs < item.durationMs)
    }
    if (this.landingBounceMs > 0) {
      this.landingBounceMs = Math.max(0, this.landingBounceMs - dt)
    }

    if (!this.engine || !this.playerBody || this.isGameOver) {
      this.updateCamera(dt)
      return {
        substepsExecuted: 0,
        scoreChanged: false,
        comboChanged: false,
        gameOverTriggered: false,
        landingEvents,
      }
    }

    if (this.phase === 'charging') {
      this.chargeMs = Math.min(this.chargeMs + dt, MAX_CHARGE_MS)
      this.accumulatorMs = 0
    } else if (this.phase === 'airborne' || this.phase === 'tipping') {
      this.accumulatorMs += dt
      while (this.accumulatorMs >= FIXED_STEP_MS && substepsExecuted < MAX_CATCHUP_STEPS) {
        this.accumulatorMs -= FIXED_STEP_MS
        substepsExecuted += 1

        const event = this.stepPhysicsSubstep()
        if (event) {
          landingEvents.push(event)
        }

        const landedSafely = event?.kind === 'forward' || event?.kind === 'same-platform'
        if (landedSafely || this.isGameOver) {
          this.accumulatorMs = 0
          break
        }
      }

      // Discard excessive residual accumulator to prevent spiral-of-death
      if (this.accumulatorMs >= FIXED_STEP_MS) {
        this.accumulatorMs = 0
      }
    } else {
      this.accumulatorMs = 0
    }

    this.updateCamera(dt)

    return {
      substepsExecuted,
      scoreChanged: this.score !== prevScore,
      comboChanged: this.combo !== prevCombo,
      gameOverTriggered: !wasGameOver && this.isGameOver,
      landingEvents,
    }
  }

  private stepPhysicsSubstep(): JumpLandingEvent | null {
    const engine = this.engine
    const body = this.playerBody
    if (!engine || !body) return null

    const prevX = body.position.x
    const prevBottom = body.position.y + PLAYER_RADIUS

    Matter.Engine.update(engine, FIXED_STEP_MS)

    const currX = body.position.x
    const currBottom = body.position.y + PLAYER_RADIUS
    const vy = body.velocity.y

    // Only evaluate top-surface swept landing while actively airborne (not already tipping)
    if (this.phase === 'airborne') {
      const hit = evaluateSweptTopSurface(
        this.platforms,
        this.currentPlatformIndex,
        prevX,
        prevBottom,
        currX,
        currBottom,
        vy
      )

      if (hit) {
        if (hit.kind === 'support') {
          return this.handleSupportLanding(hit.platformIndex, hit.crossX)
        }
        return this.handleEdgeTipping(hit.platformIndex, hit.crossX, hit.tippingDirection)
      }
    }

    // Check fall death anchored to the current platform
    const anchorPlatform = this.platforms[this.currentPlatformIndex]
    if (anchorPlatform && body.position.y > anchorPlatform.y + FALL_DEATH_OFFSET_Y) {
      this.phase = 'fallen'
      this.isGameOver = true
      Matter.Body.setStatic(body, true)
      Matter.Body.setVelocity(body, { x: 0, y: 0 })
      Matter.Body.setAngularVelocity(body, 0)
    }

    return null
  }

  private handleSupportLanding(platformIndex: number, landingX: number): JumpLandingEvent {
    const body = this.playerBody!
    const platform = this.platforms[platformIndex]
    const landingY = platform.y - PLAYER_RADIUS

    Matter.Body.setStatic(body, true)
    Matter.Body.setPosition(body, { x: landingX, y: landingY })
    Matter.Body.setVelocity(body, { x: 0, y: 0 })
    Matter.Body.setAngularVelocity(body, 0)
    Matter.Body.setAngle(body, 0)

    this.phase = 'grounded'
    this.tippingDirection = 0
    this.landingBounceMs = 180

    // Safe landing back on the starting platform: +0 points, preserve combo, never die
    if (platformIndex === this.currentPlatformIndex) {
      const event: JumpLandingEvent = {
        id: this.nextEventId++,
        kind: 'same-platform',
        platformIndex,
        platformId: platform.id,
        x: landingX,
        y: platform.y,
        pointsAwarded: 0,
        combo: this.combo,
        bullseyeHit: false,
        skippedPlatforms: 0,
        tippingDirection: 0,
      }
      this.lastLandingEvent = event
      return event
    }

    // Forward landing (supports direct +1, +2 skip jumps, etc.)
    const skippedPlatforms = Math.max(0, platformIndex - this.currentPlatformIndex - 1)
    const distanceFromCenter = Math.abs(landingX - platform.centerX)
    const bullseyeHit = distanceFromCenter <= platform.bullseyeRadius

    let pointsAwarded: number
    if (bullseyeHit) {
      const result = computeBullseyeScore(this.combo)
      this.combo = result.combo
      pointsAwarded = result.pointsAwarded
      if (this.combo > this.maxCombo) {
        this.maxCombo = this.combo
      }
    } else {
      this.combo = 0
      pointsAwarded = 1
    }

    this.score += pointsAwarded
    this.jumpsCompleted += 1
    this.currentPlatformIndex = platformIndex

    this.replenishPlatformsAhead()
    this.trimHistoricalPlatforms()

    const event: JumpLandingEvent = {
      id: this.nextEventId++,
      kind: 'forward',
      platformIndex: this.currentPlatformIndex,
      platformId: platform.id,
      x: landingX,
      y: platform.y,
      pointsAwarded,
      combo: this.combo,
      bullseyeHit,
      skippedPlatforms,
      tippingDirection: 0,
    }
    this.lastLandingEvent = event
    this.feedbacks.push({
      id: event.id,
      x: landingX,
      y: platform.y - PLAYER_RADIUS - 8,
      pointsAwarded,
      combo: this.combo,
      bullseyeHit,
      ageMs: 0,
      durationMs: LANDING_FEEDBACK_DURATION_MS,
    })

    return event
  }

  private handleEdgeTipping(
    platformIndex: number,
    crossX: number,
    direction: -1 | 0 | 1
  ): JumpLandingEvent {
    const body = this.playerBody!
    const platform = this.platforms[platformIndex]
    const dir: -1 | 1 = direction === -1 ? -1 : 1

    this.phase = 'tipping'
    this.tippingDirection = dir

    // Keep dynamic and push outward with tumble angular velocity so the player visibly tips off
    Matter.Body.setStatic(body, false)
    Matter.Body.setPosition(body, {
      x: crossX + dir * 2,
      y: platform.y - PLAYER_RADIUS + 2,
    })
    Matter.Body.setVelocity(body, {
      x: dir * 2.8,
      y: Math.max(body.velocity.y * 0.35, 1.4),
    })
    Matter.Body.setAngularVelocity(body, dir * 0.22)

    const event: JumpLandingEvent = {
      id: this.nextEventId++,
      kind: 'tipping',
      platformIndex,
      platformId: platform.id,
      x: crossX,
      y: platform.y,
      pointsAwarded: 0,
      combo: this.combo,
      bullseyeHit: false,
      skippedPlatforms: 0,
      tippingDirection: dir,
    }
    this.lastLandingEvent = event
    return event
  }

  private replenishPlatformsAhead(): void {
    while (this.platforms.length - 1 - this.currentPlatformIndex < AHEAD_PLATFORM_COUNT) {
      const last = this.platforms[this.platforms.length - 1]
      const next = generateNextPlatform(last, this.nextPlatformId++, this.score, this.rng)
      this.platforms.push(next)
    }
  }

  private trimHistoricalPlatforms(): void {
    while (this.currentPlatformIndex > BEHIND_PLATFORM_COUNT) {
      this.platforms.shift()
      this.currentPlatformIndex -= 1
    }
  }

  private updateCamera(dtMs: number): void {
    if (!this.playerBody) return
    const factor = computeCameraSmoothFactor(dtMs)
    const anchorPlatform = this.platforms[this.currentPlatformIndex]

    const targetX = this.playerBody.position.x - CAMERA_ANCHOR_X
    let targetY = this.playerBody.position.y - CAMERA_ANCHOR_Y

    // Clamp downward camera tracking when falling past current platform so player drops off-screen
    if (anchorPlatform) {
      const maxCameraY =
        anchorPlatform.y - PLAYER_RADIUS - CAMERA_ANCHOR_Y + CAMERA_FALL_CLAMP_OFFSET_Y
      if (targetY > maxCameraY) {
        targetY = maxCameraY
      }
    }

    this.camera.x += (targetX - this.camera.x) * factor
    this.camera.y += (targetY - this.camera.y) * factor
  }

  public getRenderState(): JumpJumpRenderState {
    const body = this.playerBody
    const chargeRatio = this.phase === 'charging' ? getChargeRatio(this.chargeMs) : 0

    let squashX = 1
    let squashY = 1
    if (this.phase === 'charging') {
      squashY = 1 - 0.34 * chargeRatio
      squashX = 1 + 0.24 * chargeRatio
    } else if (this.phase === 'grounded' && this.landingBounceMs > 0) {
      const progress = this.landingBounceMs / 180
      const pulse = Math.sin(progress * Math.PI) * 0.14
      squashY = 1 - pulse
      squashX = 1 + pulse * 0.8
    } else if (this.phase === 'airborne' && body) {
      const stretch = clamp(Math.abs(body.velocity.y) / 36, 0, 0.14)
      squashY = 1 + stretch
      squashX = 1 - stretch * 0.65
    }

    const player: JumpPlayerSnapshot = {
      x: body ? body.position.x : INITIAL_PLATFORM_CENTER_X,
      y: body ? body.position.y : INITIAL_PLATFORM_Y - PLAYER_RADIUS,
      vx: body ? body.velocity.x : 0,
      vy: body ? body.velocity.y : 0,
      angle: body ? body.angle : 0,
      radius: PLAYER_RADIUS,
      phase: this.phase,
      chargeMs: this.chargeMs,
      chargeRatio,
      squashX,
      squashY,
      tippingDirection: this.tippingDirection,
    }

    return {
      platforms: this.platforms,
      currentPlatformIndex: this.currentPlatformIndex,
      player,
      camera: { ...this.camera },
      score: this.score,
      combo: this.combo,
      maxCombo: this.maxCombo,
      jumpsCompleted: this.jumpsCompleted,
      isGameOver: this.isGameOver,
      lastLandingEvent: this.lastLandingEvent,
      feedbacks: this.feedbacks,
    }
  }

  public hasActivePhysics(): boolean {
    return this.engine !== null && this.playerBody !== null
  }
}
