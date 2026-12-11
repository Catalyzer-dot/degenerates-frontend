import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  GROUND_HEIGHT,
  GROUND_SCROLL_WRAP,
  GROUND_Y,
  JUMP_IMPULSE,
  MAX_FALL_SPEED,
  PIPE_WIDTH,
  getDifficultyTier,
  type FlappyBirdBody,
  type FlappyDifficultyTier,
  type FlappyEngineState,
  type FlappyGameState,
  type FlappyPipe,
} from './flappyBird'

/**
 * Snapshot passed to every modular Canvas draw layer.
 * Exposes bird.vy, groundOffset, state, tier, dyingElapsedMs, and elapsedTimeMs
 * so each layer renders cleanly without mutating engine physics.
 */
export interface FlappyRenderState {
  state: FlappyGameState
  bird: FlappyBirdBody
  pipes: readonly FlappyPipe[]
  score: number
  bestScore: number
  isNewRecord: boolean
  groundOffset: number
  dyingElapsedMs: number
  elapsedTimeMs: number
  tier: FlappyDifficultyTier
}

export type FlappyMedalTier = 'challenger' | 'bronze' | 'silver' | 'gold' | 'platinum'

export interface FlappyMedalInfo {
  tier: FlappyMedalTier
  label: string
  subtitle: string
  nextThreshold: number | null
  nextLabel: string | null
}

interface FeatherParticle {
  active: boolean
  x: number
  y: number
  vx: number
  vy: number
  rotation: number
  vRot: number
  lifeMs: number
  maxLifeMs: number
  size: number
  color: string
}

interface SparkleParticle {
  active: boolean
  x: number
  y: number
  vx: number
  vy: number
  lifeMs: number
  maxLifeMs: number
  size: number
  color: string
}

interface FloatingScorePop {
  active: boolean
  x: number
  y: number
  vy: number
  lifeMs: number
  maxLifeMs: number
  text: string
}

/**
 * Fixed-pool visual juice and smoothing state owned by the UI loop.
 * Purely cosmetic — never feeds back into gameplay physics or scoring.
 */
export interface FlappyVisualEffects {
  scrollDistance: number
  lastGroundOffset: number
  birdPitch: number
  wingPhaseMs: number
  flapBoostMs: number
  scorePopMs: number
  reducedMotion: boolean
  feathers: FeatherParticle[]
  sparkles: SparkleParticle[]
  scorePops: FloatingScorePop[]
}

const FEATHER_POOL_SIZE = 18
const SPARKLE_POOL_SIZE = 20
const SCORE_POP_POOL_SIZE = 4

const DEG_TO_RAD = Math.PI / 180
const MAX_UP_PITCH_RAD = -25 * DEG_TO_RAD
const MAX_DOWN_PITCH_RAD = 70 * DEG_TO_RAD

const HIT_FLASH_DURATION_MS = 120
const HIT_SHAKE_DURATION_MS = 180
const SCORE_POP_DURATION_MS = 280

// Seamless parallax tile widths:
// - 336 === GROUND_SCROLL_WRAP * 0.35 (exact wrap match even when called statelessly)
// - 480 gives wide non-repetitive cloud ribbons when driven by continuous scrollDistance
const SKYLINE_TILE_WIDTH = 336
const SKYLINE_TILE_HEIGHT = 204
const CLOUD_TILE_WIDTH = 480
const CLOUD_TILE_HEIGHT = 220

const FEATHER_COLORS = ['#fef3c7', '#fde68a', '#fbbf24'] as const
const SPARKLE_COLORS = ['#fef08a', '#67e8f9', '#e0f2fe', '#2dd4bf'] as const

interface StarSpec {
  x: number
  y: number
  r: number
  phase: number
  speed: number
  color: string
  cross?: boolean
}

const TWILIGHT_STARS: readonly StarSpec[] = [
  { x: 26, y: 30, r: 1.3, phase: 0.4, speed: 0.0024, color: '#e0f2fe', cross: true },
  { x: 64, y: 18, r: 0.9, phase: 1.7, speed: 0.0019, color: '#bae6fd' },
  { x: 118, y: 42, r: 1.1, phase: 2.9, speed: 0.0028, color: '#fef3c7' },
  { x: 146, y: 24, r: 0.85, phase: 4.1, speed: 0.0021, color: '#e0f2fe' },
  { x: 188, y: 58, r: 1.4, phase: 0.9, speed: 0.0031, color: '#bae6fd', cross: true },
  { x: 224, y: 28, r: 0.9, phase: 5.2, speed: 0.0018, color: '#e0f2fe' },
  { x: 268, y: 46, r: 1.15, phase: 3.4, speed: 0.0025, color: '#fef3c7' },
  { x: 312, y: 22, r: 1.5, phase: 1.2, speed: 0.0027, color: '#e0f2fe', cross: true },
  { x: 356, y: 38, r: 0.95, phase: 4.7, speed: 0.0022, color: '#bae6fd' },
  { x: 382, y: 74, r: 1.1, phase: 2.1, speed: 0.0026, color: '#e0f2fe' },
  { x: 42, y: 152, r: 0.85, phase: 3.9, speed: 0.002, color: '#bae6fd' },
  { x: 134, y: 112, r: 1.0, phase: 0.6, speed: 0.0023, color: '#e0f2fe' },
  { x: 204, y: 126, r: 0.85, phase: 2.4, speed: 0.0017, color: '#fef3c7' },
  { x: 252, y: 92, r: 1.25, phase: 5.5, speed: 0.0029, color: '#bae6fd', cross: true },
  { x: 294, y: 134, r: 0.9, phase: 1.5, speed: 0.0021, color: '#e0f2fe' },
  { x: 342, y: 108, r: 1.05, phase: 4.4, speed: 0.0024, color: '#fef3c7' },
  { x: 164, y: 184, r: 0.8, phase: 3.1, speed: 0.0016, color: '#bae6fd' },
  { x: 326, y: 178, r: 0.95, phase: 0.2, speed: 0.0022, color: '#e0f2fe' },
  { x: 88, y: 202, r: 0.85, phase: 5.0, speed: 0.0019, color: '#bae6fd' },
  { x: 238, y: 214, r: 0.8, phase: 2.7, speed: 0.0018, color: '#e0f2fe' },
]

interface OffscreenLayerCache {
  scale: number
  sky: HTMLCanvasElement
  clouds: HTMLCanvasElement
  skyline: HTMLCanvasElement
}

let layerCache: OffscreenLayerCache | null = null

export function getFlappyMedalInfo(score: number): FlappyMedalInfo {
  const safeScore = Number.isFinite(score) ? Math.max(0, Math.floor(score)) : 0
  if (safeScore >= 50) {
    return {
      tier: 'platinum',
      label: '白金霓虹奖牌',
      subtitle: '暮光殿堂级表现',
      nextThreshold: null,
      nextLabel: null,
    }
  }
  if (safeScore >= 35) {
    return {
      tier: 'gold',
      label: '璀璨金奖牌',
      subtitle: '精准穿梭夜空管道',
      nextThreshold: 50,
      nextLabel: '白金霓虹',
    }
  }
  if (safeScore >= 20) {
    return {
      tier: 'silver',
      label: '秘银奖牌',
      subtitle: '稳健掌控飞行节奏',
      nextThreshold: 35,
      nextLabel: '璀璨金奖',
    }
  }
  if (safeScore >= 10) {
    return {
      tier: 'bronze',
      label: '青铜奖牌',
      subtitle: '初露锋芒的夜行者',
      nextThreshold: 20,
      nextLabel: '秘银奖牌',
    }
  }
  return {
    tier: 'challenger',
    label: '启航鼓励纹章',
    subtitle: '再接再厉，找准拍翅节拍',
    nextThreshold: 10,
    nextLabel: '青铜奖牌',
  }
}

export function createRenderState(engine: FlappyEngineState): FlappyRenderState {
  return {
    state: engine.state,
    bird: engine.bird,
    pipes: engine.pipes,
    score: engine.score,
    bestScore: engine.bestScore,
    isNewRecord: engine.isNewRecord,
    groundOffset: engine.groundOffset,
    dyingElapsedMs: engine.dyingElapsedMs,
    elapsedTimeMs: engine.elapsedTimeMs,
    tier: getDifficultyTier(engine.score),
  }
}

export function createVisualEffects(reducedMotion = false): FlappyVisualEffects {
  const feathers: FeatherParticle[] = Array.from({ length: FEATHER_POOL_SIZE }, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    rotation: 0,
    vRot: 0,
    lifeMs: 0,
    maxLifeMs: 420,
    size: 4,
    color: FEATHER_COLORS[0],
  }))

  const sparkles: SparkleParticle[] = Array.from({ length: SPARKLE_POOL_SIZE }, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    lifeMs: 0,
    maxLifeMs: 460,
    size: 2.5,
    color: SPARKLE_COLORS[0],
  }))

  const scorePops: FloatingScorePop[] = Array.from({ length: SCORE_POP_POOL_SIZE }, () => ({
    active: false,
    x: 0,
    y: 0,
    vy: -42,
    lifeMs: 0,
    maxLifeMs: 650,
    text: '+1',
  }))

  return {
    scrollDistance: 0,
    lastGroundOffset: 0,
    birdPitch: 0,
    wingPhaseMs: 0,
    flapBoostMs: 0,
    scorePopMs: 0,
    reducedMotion,
    feathers,
    sparkles,
    scorePops,
  }
}

export function resetVisualEffects(fx: FlappyVisualEffects): void {
  fx.lastGroundOffset = 0
  fx.birdPitch = 0
  fx.flapBoostMs = 0
  fx.scorePopMs = 0
  for (const feather of fx.feathers) {
    feather.active = false
  }
  for (const sparkle of fx.sparkles) {
    sparkle.active = false
  }
  for (const pop of fx.scorePops) {
    pop.active = false
  }
}

export function emitFlapFeathers(
  fx: FlappyVisualEffects,
  birdX: number,
  birdY: number,
  reducedMotion = fx.reducedMotion
): void {
  fx.flapBoostMs = 170
  const count = reducedMotion ? 1 : 3
  let spawned = 0

  for (let i = 0; i < fx.feathers.length && spawned < count; i += 1) {
    const slot = fx.feathers[i]
    if (slot.active) continue
    const spread = spawned - (count - 1) / 2
    slot.active = true
    slot.x = birdX - 12 - Math.random() * 4
    slot.y = birdY + 2 + spread * 4 + (Math.random() - 0.5) * 3
    slot.vx = -48 - Math.random() * 44
    slot.vy = 26 + spread * 24 + Math.random() * 34
    slot.rotation = -0.6 + Math.random() * 1.2
    slot.vRot = (Math.random() - 0.5) * 6.5
    slot.lifeMs = 0
    slot.maxLifeMs = 360 + Math.random() * 160
    slot.size = 3.6 + Math.random() * 1.9
    slot.color = FEATHER_COLORS[(i + spawned) % FEATHER_COLORS.length]
    spawned += 1
  }
}

export function emitScoreBurst(
  fx: FlappyVisualEffects,
  birdX: number,
  birdY: number,
  reducedMotion = fx.reducedMotion
): void {
  fx.scorePopMs = SCORE_POP_DURATION_MS

  // Spawn floating "+1" pop near bird
  for (const pop of fx.scorePops) {
    if (!pop.active) {
      pop.active = true
      pop.x = birdX + 18
      pop.y = Math.max(82, birdY - 18)
      pop.vy = reducedMotion ? -20 : -46
      pop.lifeMs = 0
      pop.maxLifeMs = 620
      pop.text = '+1'
      break
    }
  }

  // Spawn gold-cyan stardust sparkles
  const count = reducedMotion ? 2 : 6
  let spawned = 0
  for (let i = 0; i < fx.sparkles.length && spawned < count; i += 1) {
    const sp = fx.sparkles[i]
    if (sp.active) continue
    const angle = (Math.PI * 2 * spawned) / count + (Math.random() - 0.5) * 0.45
    const speed = 34 + Math.random() * 52
    sp.active = true
    sp.x = birdX + 10 + (Math.random() - 0.5) * 10
    sp.y = birdY - 6 + (Math.random() - 0.5) * 14
    sp.vx = Math.cos(angle) * speed
    sp.vy = Math.sin(angle) * speed - 22
    sp.lifeMs = 0
    sp.maxLifeMs = 380 + Math.random() * 180
    sp.size = 2 + Math.random() * 1.8
    sp.color = SPARKLE_COLORS[(i + spawned) % SPARKLE_COLORS.length]
    spawned += 1
  }
}

function computeTargetBirdPitch(render: FlappyRenderState): number {
  const { bird, state, elapsedTimeMs } = render
  if (state === 'ready') {
    return Math.cos(elapsedTimeMs / 210) * 0.08
  }
  if (state === 'dying' || state === 'over') {
    return MAX_DOWN_PITCH_RAD
  }
  if (bird.vy < 0) {
    const upwardRatio = Math.min(1, Math.abs(bird.vy) / Math.abs(JUMP_IMPULSE))
    return upwardRatio * MAX_UP_PITCH_RAD
  }
  // Brief float near apex before nosing smoothly into +70° dive
  const diveStartVy = 75
  if (bird.vy <= diveStartVy) {
    return (bird.vy / diveStartVy) * 0.08
  }
  const diveRatio = Math.min(1, (bird.vy - diveStartVy) / (MAX_FALL_SPEED - diveStartVy))
  return 0.08 + Math.pow(diveRatio, 1.2) * (MAX_DOWN_PITCH_RAD - 0.08)
}

export function stepVisualEffects(
  fx: FlappyVisualEffects,
  engine: FlappyEngineState,
  dt: number,
  reducedMotion = fx.reducedMotion
): void {
  fx.reducedMotion = reducedMotion
  if (!Number.isFinite(dt) || dt <= 0) {
    return
  }

  const dtMs = dt * 1000

  // Accumulate unwrapped scroll distance so 0.15x clouds never jump on GROUND_SCROLL_WRAP
  let deltaGround = engine.groundOffset - fx.lastGroundOffset
  if (deltaGround < -GROUND_SCROLL_WRAP * 0.5) {
    deltaGround += GROUND_SCROLL_WRAP
  } else if (deltaGround < 0) {
    deltaGround = 0
  }
  fx.scrollDistance += deltaGround
  fx.lastGroundOffset = engine.groundOffset

  // Smooth bird pitch interpolation
  const render = createRenderState(engine)
  const targetPitch = computeTargetBirdPitch(render)
  const smoothing = 1 - Math.exp(-16 * dt)
  fx.birdPitch += (targetPitch - fx.birdPitch) * smoothing

  // Wing flap phase clock
  if (engine.state === 'ready') {
    fx.wingPhaseMs += dtMs * 0.72
  } else if (engine.state === 'playing') {
    const speedFactor = fx.flapBoostMs > 0 ? 1.85 : engine.bird.vy < 120 ? 1.2 : 0.45
    fx.wingPhaseMs += dtMs * speedFactor
  }

  if (fx.flapBoostMs > 0) {
    fx.flapBoostMs = Math.max(0, fx.flapBoostMs - dtMs)
  }
  if (fx.scorePopMs > 0) {
    fx.scorePopMs = Math.max(0, fx.scorePopMs - dtMs)
  }

  // Step pooled feathers
  for (const f of fx.feathers) {
    if (!f.active) continue
    f.lifeMs += dtMs
    if (f.lifeMs >= f.maxLifeMs) {
      f.active = false
      continue
    }
    f.x += f.vx * dt
    f.y += f.vy * dt
    f.vx *= Math.max(0, 1 - 1.8 * dt)
    f.vy += 90 * dt
    f.rotation += f.vRot * dt
  }

  // Step pooled stardust sparkles
  for (const sp of fx.sparkles) {
    if (!sp.active) continue
    sp.lifeMs += dtMs
    if (sp.lifeMs >= sp.maxLifeMs) {
      sp.active = false
      continue
    }
    sp.x += sp.vx * dt
    sp.y += sp.vy * dt
    sp.vx *= Math.max(0, 1 - 2.6 * dt)
    sp.vy *= Math.max(0, 1 - 2.2 * dt)
  }

  // Step floating "+1" score pops
  for (const pop of fx.scorePops) {
    if (!pop.active) continue
    pop.lifeMs += dtMs
    if (pop.lifeMs >= pop.maxLifeMs) {
      pop.active = false
      continue
    }
    pop.y += pop.vy * dt
    pop.vy *= Math.max(0, 1 - 1.5 * dt)
  }
}

function drawStaticSkyBackdrop(ctx: CanvasRenderingContext2D): void {
  // Deep Twilight Indigo-Cyan vertical gradient
  const skyGradient = ctx.createLinearGradient(0, 0, 0, GROUND_Y)
  skyGradient.addColorStop(0, '#070b19')
  skyGradient.addColorStop(0.42, '#0f1f3d')
  skyGradient.addColorStop(0.8, '#16325b')
  skyGradient.addColorStop(1, '#1b476e')
  ctx.fillStyle = skyGradient
  ctx.fillRect(0, 0, CANVAS_WIDTH, GROUND_Y)

  // Soft twilight horizon glow right above skyline
  const horizonGlow = ctx.createLinearGradient(0, GROUND_Y - 140, 0, GROUND_Y)
  horizonGlow.addColorStop(0, 'rgba(34, 211, 238, 0)')
  horizonGlow.addColorStop(0.65, 'rgba(56, 189, 248, 0.08)')
  horizonGlow.addColorStop(1, 'rgba(45, 212, 191, 0.16)')
  ctx.fillStyle = horizonGlow
  ctx.fillRect(0, GROUND_Y - 140, CANVAS_WIDTH, 140)

  // Luminous crescent moon & multi-ring radial halo (zero shadowBlur)
  const moonX = 82
  const moonY = 92
  const outerHalo = ctx.createRadialGradient(moonX, moonY, 10, moonX, moonY, 96)
  outerHalo.addColorStop(0, 'rgba(186, 230, 253, 0.34)')
  outerHalo.addColorStop(0.32, 'rgba(56, 189, 248, 0.14)')
  outerHalo.addColorStop(0.7, 'rgba(14, 165, 233, 0.04)')
  outerHalo.addColorStop(1, 'rgba(14, 165, 233, 0)')
  ctx.fillStyle = outerHalo
  ctx.beginPath()
  ctx.arc(moonX, moonY, 96, 0, Math.PI * 2)
  ctx.fill()

  // Crisp crescent moon body
  ctx.save()
  ctx.beginPath()
  ctx.arc(moonX, moonY, 19, 0, Math.PI * 2)
  ctx.clip()

  const moonFill = ctx.createLinearGradient(moonX - 18, moonY - 18, moonX + 16, moonY + 18)
  moonFill.addColorStop(0, '#f0f9ff')
  moonFill.addColorStop(0.6, '#bae6fd')
  moonFill.addColorStop(1, '#7dd3fc')
  ctx.fillStyle = moonFill
  ctx.fillRect(moonX - 20, moonY - 20, 40, 40)

  // Carve inner shadow arc to form refined crescent silhouette
  const cutoutSky = ctx.createLinearGradient(0, moonY - 24, 0, moonY + 24)
  cutoutSky.addColorStop(0, '#0a132a')
  cutoutSky.addColorStop(1, '#0e1d39')
  ctx.fillStyle = cutoutSky
  ctx.beginPath()
  ctx.arc(moonX + 8.5, moonY - 4.5, 16.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function drawCloudTile(ctx: CanvasRenderingContext2D): void {
  // Back faint vapor wisps
  ctx.fillStyle = 'rgba(125, 211, 252, 0.075)'
  const wisps = [
    { x: 54, y: 82, rx: 46, ry: 11 },
    { x: 198, y: 146, rx: 56, ry: 12 },
    { x: 356, y: 98, rx: 52, ry: 11 },
    { x: 452, y: 174, rx: 40, ry: 10 },
  ]
  for (const w of wisps) {
    ctx.beginPath()
    ctx.ellipse(w.x, w.y, w.rx, w.ry, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  // Layered translucent cyan-white drifting clouds with soft moonlit top edge
  const cloudGroups = [
    { x: 48, y: 122, scale: 1.0 },
    { x: 172, y: 74, scale: 0.85 },
    { x: 294, y: 158, scale: 1.15 },
    { x: 414, y: 106, scale: 0.92 },
  ]

  for (const c of cloudGroups) {
    ctx.save()
    ctx.translate(c.x, c.y)
    ctx.scale(c.scale, c.scale)

    // Soft main silhouette
    ctx.fillStyle = 'rgba(186, 230, 253, 0.13)'
    ctx.beginPath()
    ctx.ellipse(0, 6, 38, 11, 0, 0, Math.PI * 2)
    ctx.arc(-16, 1, 13, 0, Math.PI * 2)
    ctx.arc(2, -4, 17, 0, Math.PI * 2)
    ctx.arc(20, 2, 12, 0, Math.PI * 2)
    ctx.fill()

    // Moonlit top crest sheen
    ctx.fillStyle = 'rgba(224, 242, 254, 0.12)'
    ctx.beginPath()
    ctx.arc(1, -6, 12, Math.PI * 1.05, Math.PI * 1.95)
    ctx.arc(-15, -1, 9, Math.PI * 1.1, Math.PI * 1.9)
    ctx.fill()
    ctx.restore()
  }
}

interface BuildingSpec {
  x: number
  w: number
  h: number
  spire?: boolean
  slanted?: boolean
  neonBandY?: number
  windowCols: number
  windowRows: number
  seed: number
}

const FAR_TOWERS: readonly { x: number; w: number; h: number; spire?: boolean }[] = [
  { x: 8, w: 28, h: 128, spire: true },
  { x: 46, w: 34, h: 152 },
  { x: 96, w: 24, h: 112 },
  { x: 138, w: 38, h: 164, spire: true },
  { x: 194, w: 30, h: 136 },
  { x: 240, w: 36, h: 158 },
  { x: 292, w: 32, h: 142, spire: true },
]

const MID_BUILDINGS: readonly BuildingSpec[] = [
  { x: 0, w: 30, h: 86, windowCols: 3, windowRows: 6, seed: 1 },
  { x: 28, w: 26, h: 118, slanted: true, neonBandY: 16, windowCols: 2, windowRows: 8, seed: 2 },
  { x: 52, w: 34, h: 74, windowCols: 3, windowRows: 5, seed: 3 },
  { x: 84, w: 28, h: 132, spire: true, neonBandY: 20, windowCols: 3, windowRows: 9, seed: 4 },
  { x: 110, w: 32, h: 94, windowCols: 3, windowRows: 6, seed: 5 },
  { x: 140, w: 24, h: 66, windowCols: 2, windowRows: 4, seed: 6 },
  { x: 162, w: 38, h: 124, slanted: true, windowCols: 4, windowRows: 8, seed: 7 },
  { x: 198, w: 28, h: 88, neonBandY: 14, windowCols: 3, windowRows: 6, seed: 8 },
  { x: 224, w: 34, h: 140, spire: true, windowCols: 3, windowRows: 10, seed: 9 },
  { x: 256, w: 26, h: 78, windowCols: 2, windowRows: 5, seed: 10 },
  { x: 280, w: 32, h: 112, neonBandY: 18, windowCols: 3, windowRows: 8, seed: 11 },
  { x: 310, w: 26, h: 92, windowCols: 2, windowRows: 6, seed: 12 },
]

function drawSkylineTile(ctx: CanvasRenderingContext2D): void {
  const baseY = SKYLINE_TILE_HEIGHT

  // Far misty background skyline spires
  ctx.fillStyle = '#0d2642'
  for (const t of FAR_TOWERS) {
    const topY = baseY - t.h
    ctx.fillRect(t.x, topY, t.w, t.h)
    if (t.spire) {
      ctx.fillRect(t.x + t.w * 0.5 - 1, topY - 18, 2, 18)
      ctx.fillStyle = 'rgba(56, 189, 248, 0.55)'
      ctx.beginPath()
      ctx.arc(t.x + t.w * 0.5, topY - 19, 1.6, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#0d2642'
    }
  }

  // Midground cyber-twilight city silhouettes
  for (const b of MID_BUILDINGS) {
    const topY = baseY - b.h

    // Main silhouette
    ctx.fillStyle = '#09172b'
    ctx.beginPath()
    if (b.slanted) {
      ctx.moveTo(b.x, baseY)
      ctx.lineTo(b.x, topY + 10)
      ctx.lineTo(b.x + b.w, topY)
      ctx.lineTo(b.x + b.w, baseY)
    } else {
      ctx.rect(b.x, topY, b.w, b.h)
    }
    ctx.closePath()
    ctx.fill()

    // Subtle moonlit cyan roof/left edge rim
    ctx.fillStyle = 'rgba(56, 189, 248, 0.22)'
    ctx.fillRect(b.x, topY + (b.slanted ? 10 : 0), 1.5, b.h - (b.slanted ? 10 : 0))
    if (!b.slanted) {
      ctx.fillRect(b.x, topY, b.w, 1.5)
    }

    // Rooftop antenna
    if (b.spire) {
      const mastX = b.x + Math.round(b.w * 0.5)
      ctx.fillStyle = '#0e2947'
      ctx.fillRect(mastX - 1, topY - 16, 2, 16)
      ctx.fillStyle = 'rgba(251, 191, 36, 0.72)'
      ctx.beginPath()
      ctx.arc(mastX, topY - 17, 1.5, 0, Math.PI * 2)
      ctx.fill()
    }

    // Occasional thin cyber neon accent band
    if (b.neonBandY !== undefined) {
      ctx.fillStyle = b.seed % 2 === 0 ? 'rgba(56, 189, 248, 0.42)' : 'rgba(45, 212, 191, 0.36)'
      ctx.fillRect(b.x + 3, topY + b.neonBandY, b.w - 6, 2)
    }

    // Sparse warm gold & cool cyan glowing windows
    const padX = 5
    const usableW = Math.max(6, b.w - padX * 2)
    const colStep = b.windowCols > 1 ? usableW / b.windowCols : usableW
    for (let r = 0; r < b.windowRows; r += 1) {
      const wy = topY + (b.slanted ? 16 : 10) + r * 10
      if (wy > baseY - 16) break
      for (let c = 0; c < b.windowCols; c += 1) {
        const hash = (b.seed * 31 + r * 17 + c * 13) % 19
        if (hash > 4) continue
        const wx = b.x + padX + c * colStep + 1
        ctx.fillStyle =
          hash === 0 || hash === 3
            ? 'rgba(253, 224, 71, 0.68)'
            : hash === 1
              ? 'rgba(103, 232, 249, 0.62)'
              : 'rgba(251, 191, 36, 0.44)'
        ctx.fillRect(wx, wy, 3.2, 4.2)
      }
    }
  }

  // Atmospheric mist softening skyline base into the glowing ground rim
  const mist = ctx.createLinearGradient(0, baseY - 34, 0, baseY)
  mist.addColorStop(0, 'rgba(14, 58, 82, 0)')
  mist.addColorStop(1, 'rgba(14, 116, 144, 0.24)')
  ctx.fillStyle = mist
  ctx.fillRect(0, baseY - 34, SKYLINE_TILE_WIDTH, 34)
}

function createCachedCanvas(
  logicalW: number,
  logicalH: number,
  scale: number,
  draw: (ctx: CanvasRenderingContext2D) => void
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') {
    return null
  }
  try {
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(logicalW * scale))
    canvas.height = Math.max(1, Math.round(logicalH * scale))
    const offCtx = canvas.getContext('2d')
    if (!offCtx) {
      return null
    }
    offCtx.setTransform(scale, 0, 0, scale, 0, 0)
    draw(offCtx)
    return canvas
  } catch {
    return null
  }
}

function getOffscreenLayers(ctx: CanvasRenderingContext2D): OffscreenLayerCache | null {
  if (typeof document === 'undefined') {
    return null
  }

  let detectedScale = 2
  try {
    if (typeof ctx.getTransform === 'function') {
      const m = ctx.getTransform()
      if (Number.isFinite(m.a) && m.a >= 1) {
        detectedScale = Math.min(3, Math.max(1, Math.ceil(m.a)))
      }
    } else if (typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)) {
      detectedScale = Math.min(3, Math.max(1, Math.ceil(window.devicePixelRatio)))
    }
  } catch {
    detectedScale = 2
  }

  if (layerCache && layerCache.scale === detectedScale) {
    return layerCache
  }

  const sky = createCachedCanvas(CANVAS_WIDTH, GROUND_Y, detectedScale, drawStaticSkyBackdrop)
  const clouds = createCachedCanvas(
    CLOUD_TILE_WIDTH,
    CLOUD_TILE_HEIGHT,
    detectedScale,
    drawCloudTile
  )
  const skyline = createCachedCanvas(
    SKYLINE_TILE_WIDTH,
    SKYLINE_TILE_HEIGHT,
    detectedScale,
    drawSkylineTile
  )

  if (!sky || !clouds || !skyline) {
    return null
  }

  layerCache = {
    scale: detectedScale,
    sky,
    clouds,
    skyline,
  }
  return layerCache
}

function drawTwinklingStars(ctx: CanvasRenderingContext2D, elapsedTimeMs: number): void {
  ctx.save()
  for (const star of TWILIGHT_STARS) {
    const pulse = 0.5 + 0.5 * Math.sin(elapsedTimeMs * star.speed + star.phase)
    const alpha = 0.22 + pulse * 0.72
    ctx.globalAlpha = alpha
    ctx.fillStyle = star.color
    ctx.beginPath()
    ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2)
    ctx.fill()

    if (star.cross && pulse > 0.58) {
      const arm = star.r * (2.2 + pulse * 1.4)
      ctx.strokeStyle = star.color
      ctx.lineWidth = 0.85
      ctx.beginPath()
      ctx.moveTo(star.x - arm, star.y)
      ctx.lineTo(star.x + arm, star.y)
      ctx.moveTo(star.x, star.y - arm)
      ctx.lineTo(star.x, star.y + arm)
      ctx.stroke()
    }
  }
  ctx.restore()
}

/**
 * Layer 1: Twilight Sky Pipes 3-band backdrop (0x sky/moon/stars, 0.15x clouds, 0.35x cyber skyline)
 * strictly contained within y = 0..GROUND_Y.
 */
export function drawBackground(
  ctx: CanvasRenderingContext2D,
  render: FlappyRenderState,
  fx?: FlappyVisualEffects
): void {
  const cached = getOffscreenLayers(ctx)
  const scrollSource = fx ? fx.scrollDistance : render.groundOffset

  // 0x Sky dome + crescent moon + twilight horizon glow
  if (cached) {
    ctx.drawImage(
      cached.sky,
      0,
      0,
      cached.sky.width,
      cached.sky.height,
      0,
      0,
      CANVAS_WIDTH,
      GROUND_Y
    )
  } else {
    drawStaticSkyBackdrop(ctx)
  }

  // 0x Twinkling stars
  drawTwinklingStars(ctx, render.elapsedTimeMs)

  // 0.15x Far drifting translucent cyan-white clouds
  const cloudShift =
    (((scrollSource * 0.15) % CLOUD_TILE_WIDTH) + CLOUD_TILE_WIDTH) % CLOUD_TILE_WIDTH
  const cloudTopY = 26
  if (cached) {
    for (let x = -cloudShift; x < CANVAS_WIDTH; x += CLOUD_TILE_WIDTH) {
      ctx.drawImage(
        cached.clouds,
        0,
        0,
        cached.clouds.width,
        cached.clouds.height,
        x,
        cloudTopY,
        CLOUD_TILE_WIDTH,
        CLOUD_TILE_HEIGHT
      )
    }
  } else {
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, CANVAS_WIDTH, GROUND_Y)
    ctx.clip()
    for (let x = -cloudShift; x < CANVAS_WIDTH; x += CLOUD_TILE_WIDTH) {
      ctx.save()
      ctx.translate(x, cloudTopY)
      drawCloudTile(ctx)
      ctx.restore()
    }
    ctx.restore()
  }

  // 0.35x Midground cyber-twilight city skyline silhouette
  const skylineShift =
    (((render.groundOffset * 0.35) % SKYLINE_TILE_WIDTH) + SKYLINE_TILE_WIDTH) % SKYLINE_TILE_WIDTH
  const skylineTopY = GROUND_Y - SKYLINE_TILE_HEIGHT
  if (cached) {
    for (let x = -skylineShift; x < CANVAS_WIDTH; x += SKYLINE_TILE_WIDTH) {
      ctx.drawImage(
        cached.skyline,
        0,
        0,
        cached.skyline.width,
        cached.skyline.height,
        x,
        skylineTopY,
        SKYLINE_TILE_WIDTH,
        SKYLINE_TILE_HEIGHT
      )
    }
  } else {
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, CANVAS_WIDTH, GROUND_Y)
    ctx.clip()
    for (let x = -skylineShift; x < CANVAS_WIDTH; x += SKYLINE_TILE_WIDTH) {
      ctx.save()
      ctx.translate(x, skylineTopY)
      drawSkylineTile(ctx)
      ctx.restore()
    }
    ctx.restore()
  }
}

function createPipeCylinderGradient(
  ctx: CanvasRenderingContext2D,
  x: number,
  width: number,
  isCap: boolean
): CanvasGradient {
  const grad = ctx.createLinearGradient(x, 0, x + width, 0)
  // 5-stop cylindrical specular shading (dark edge -> bright cyan highlight -> teal mid -> shaded curve -> deep cyan shadow)
  grad.addColorStop(0, isCap ? '#0b445c' : '#08364a')
  grad.addColorStop(0.24, isCap ? '#67e8f9' : '#38bdf8')
  grad.addColorStop(0.46, isCap ? '#2dd4bf' : '#14b8a6')
  grad.addColorStop(0.76, isCap ? '#0e5a74' : '#0e4c63')
  grad.addColorStop(1, '#062636')
  return grad
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const safeR = Math.max(0, Math.min(r, w / 2, h / 2))
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, safeR)
    return
  }
  ctx.beginPath()
  ctx.moveTo(x + safeR, y)
  ctx.lineTo(x + w - safeR, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + safeR)
  ctx.lineTo(x + w, y + h - safeR)
  ctx.quadraticCurveTo(x + w, y + h, x + w - safeR, y + h)
  ctx.lineTo(x + safeR, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - safeR)
  ctx.lineTo(x, y + safeR)
  ctx.quadraticCurveTo(x, y, x + safeR, y)
  ctx.closePath()
}

/**
 * Layer 2: Volumetric 5-stop neon cyan-blue cylindrical pipes with rounded 72x24 caps,
 * specular top rim, and cast cap-overhang shadow. Lower pipes strictly terminate at GROUND_Y.
 */
export function drawPipes(ctx: CanvasRenderingContext2D, render: FlappyRenderState): void {
  const capHeight = 24
  const capOverhang = 4
  const capWidth = PIPE_WIDTH + capOverhang * 2 // 72px

  ctx.save()
  ctx.lineWidth = 1.8
  ctx.strokeStyle = '#04202e'

  for (const pipe of render.pipes) {
    const bottomY = pipe.topHeight + pipe.gap
    const bottomHeight = Math.max(0, GROUND_Y - bottomY)
    const shaftGrad = createPipeCylinderGradient(ctx, pipe.x, PIPE_WIDTH, false)
    const capX = pipe.x - capOverhang
    const capGrad = createPipeCylinderGradient(ctx, capX, capWidth, true)

    // Upper pipe
    if (pipe.topHeight > 0) {
      const topCapH = Math.min(capHeight, pipe.topHeight)
      const topCapY = pipe.topHeight - topCapH

      // Shaft
      ctx.fillStyle = shaftGrad
      ctx.fillRect(pipe.x, 0, PIPE_WIDTH, pipe.topHeight)

      // Crisp specular vertical highlight strip on shaft
      ctx.fillStyle = 'rgba(224, 242, 254, 0.24)'
      ctx.fillRect(pipe.x + PIPE_WIDTH * 0.2, 0, 5, pipe.topHeight)

      // Subtle cast shadow directly above upper cap overhang
      if (topCapY > 0) {
        const shadowH = Math.min(7, topCapY)
        const shadowGrad = ctx.createLinearGradient(0, topCapY - shadowH, 0, topCapY)
        shadowGrad.addColorStop(0, 'rgba(3, 14, 24, 0)')
        shadowGrad.addColorStop(1, 'rgba(3, 14, 24, 0.44)')
        ctx.fillStyle = shadowGrad
        ctx.fillRect(pipe.x, topCapY - shadowH, PIPE_WIDTH, shadowH)
      }

      ctx.strokeRect(pipe.x, -2, PIPE_WIDTH, pipe.topHeight + 2)

      // Rounded volumetric upper cap (72x24)
      drawRoundedRectPath(ctx, capX, topCapY, capWidth, topCapH, 5)
      ctx.fillStyle = capGrad
      ctx.fill()

      // Cap vertical specular gleam + 1px top mirror rim
      ctx.fillStyle = 'rgba(224, 242, 254, 0.34)'
      ctx.fillRect(capX + capWidth * 0.2, topCapY + 2, 6, Math.max(0, topCapH - 4))
      ctx.fillStyle = 'rgba(224, 242, 254, 0.72)'
      ctx.fillRect(capX + 5, topCapY + 1, capWidth - 10, 1.2)
      // Subtle cyan bounce light along gap-facing edge
      ctx.fillStyle = 'rgba(103, 232, 249, 0.45)'
      ctx.fillRect(capX + 5, topCapY + topCapH - 2.2, capWidth - 10, 1.2)

      drawRoundedRectPath(ctx, capX, topCapY, capWidth, topCapH, 5)
      ctx.stroke()
    }

    // Lower pipe (strictly clamped to GROUND_Y)
    if (bottomHeight > 0) {
      const bottomCapH = Math.min(capHeight, bottomHeight)

      // Shaft
      ctx.fillStyle = shaftGrad
      ctx.fillRect(pipe.x, bottomY, PIPE_WIDTH, bottomHeight)

      // Specular vertical highlight strip
      ctx.fillStyle = 'rgba(224, 242, 254, 0.24)'
      ctx.fillRect(pipe.x + PIPE_WIDTH * 0.2, bottomY, 5, bottomHeight)

      // Cast drop shadow under lower cap onto shaft
      const shadowStartY = bottomY + bottomCapH
      const remainingShaftH = Math.max(0, GROUND_Y - shadowStartY)
      if (remainingShaftH > 0) {
        const shadowH = Math.min(9, remainingShaftH)
        const shadowGrad = ctx.createLinearGradient(0, shadowStartY, 0, shadowStartY + shadowH)
        shadowGrad.addColorStop(0, 'rgba(3, 14, 24, 0.55)')
        shadowGrad.addColorStop(1, 'rgba(3, 14, 24, 0)')
        ctx.fillStyle = shadowGrad
        ctx.fillRect(pipe.x, shadowStartY, PIPE_WIDTH, shadowH)
      }

      ctx.strokeRect(pipe.x, bottomY, PIPE_WIDTH, bottomHeight)

      // Rounded volumetric lower cap (72x24)
      drawRoundedRectPath(ctx, capX, bottomY, capWidth, bottomCapH, 5)
      ctx.fillStyle = capGrad
      ctx.fill()

      // Cap vertical specular gleam + crisp 1px top specular highlight
      ctx.fillStyle = 'rgba(224, 242, 254, 0.34)'
      ctx.fillRect(capX + capWidth * 0.2, bottomY + 2, 6, Math.max(0, bottomCapH - 4))
      ctx.fillStyle = 'rgba(224, 242, 254, 0.78)'
      ctx.fillRect(capX + 5, bottomY + 1, capWidth - 10, 1.2)
      ctx.fillStyle = 'rgba(3, 14, 24, 0.35)'
      ctx.fillRect(capX + 4, bottomY + bottomCapH - 2, capWidth - 8, 1.4)

      drawRoundedRectPath(ctx, capX, bottomY, capWidth, bottomCapH, 5)
      ctx.stroke()
    }
  }

  ctx.restore()
}

/**
 * Layer 3: 1.0x Foreground scrolling ground strictly anchored at y = GROUND_Y..CANVAS_HEIGHT (516..600).
 * Luminous cyan-teal turf top lip + angled kinetic stripes + deep obsidian tech soil.
 */
export function drawGround(ctx: CanvasRenderingContext2D, render: FlappyRenderState): void {
  const turfHeight = 18
  const stripeSpacing = 24
  const soilTileSpacing = 48
  const scrollShift = ((render.groundOffset % stripeSpacing) + stripeSpacing) % stripeSpacing
  const soilShift = ((render.groundOffset % soilTileSpacing) + soilTileSpacing) % soilTileSpacing

  ctx.save()

  // Deep twilight slate-navy sub-surface base
  const soilGradient = ctx.createLinearGradient(0, GROUND_Y + turfHeight, 0, CANVAS_HEIGHT)
  soilGradient.addColorStop(0, '#0f2236')
  soilGradient.addColorStop(0.45, '#0a1626')
  soilGradient.addColorStop(1, '#060c17')
  ctx.fillStyle = soilGradient
  ctx.fillRect(0, GROUND_Y + turfHeight, CANVAS_WIDTH, GROUND_HEIGHT - turfHeight)

  // Scrolling geometric sub-surface strata & subtle cyan tech ticks (1.0x speed reinforcement)
  ctx.fillStyle = 'rgba(15, 38, 60, 0.65)'
  for (let x = -soilShift; x < CANVAS_WIDTH + soilTileSpacing; x += soilTileSpacing) {
    ctx.fillRect(x + 4, GROUND_Y + turfHeight + 10, 26, 12)
    ctx.fillRect(x + 24, GROUND_Y + turfHeight + 30, 28, 14)
    ctx.fillRect(x + 8, GROUND_Y + turfHeight + 50, 22, 10)
  }

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.1)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(0, GROUND_Y + turfHeight + 25.5)
  ctx.lineTo(CANVAS_WIDTH, GROUND_Y + turfHeight + 25.5)
  ctx.moveTo(0, GROUND_Y + turfHeight + 46.5)
  ctx.lineTo(CANVAS_WIDTH, GROUND_Y + turfHeight + 46.5)
  for (let x = -soilShift; x < CANVAS_WIDTH + soilTileSpacing; x += soilTileSpacing) {
    ctx.moveTo(x + 18, GROUND_Y + turfHeight + 25.5)
    ctx.lineTo(x + 18, GROUND_Y + turfHeight + 46.5)
  }
  ctx.stroke()

  // Glowing cyan-teal turf band
  const turfGradient = ctx.createLinearGradient(0, GROUND_Y, 0, GROUND_Y + turfHeight)
  turfGradient.addColorStop(0, '#14b8a6')
  turfGradient.addColorStop(0.55, '#0d9488')
  turfGradient.addColorStop(1, '#0f5c64')
  ctx.fillStyle = turfGradient
  ctx.fillRect(0, GROUND_Y, CANVAS_WIDTH, turfHeight)

  // Clipped diagonal kinetic turf stripes scrolling at exact 1.0x groundOffset
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, GROUND_Y, CANVAS_WIDTH, turfHeight)
  ctx.clip()

  ctx.fillStyle = 'rgba(103, 232, 249, 0.34)'
  for (let x = -stripeSpacing - scrollShift; x < CANVAS_WIDTH + stripeSpacing; x += stripeSpacing) {
    ctx.beginPath()
    ctx.moveTo(x, GROUND_Y + turfHeight)
    ctx.lineTo(x + 10, GROUND_Y)
    ctx.lineTo(x + 19, GROUND_Y)
    ctx.lineTo(x + 9, GROUND_Y + turfHeight)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()

  // Authoritative luminous top collision surface strictly at y = GROUND_Y (516)
  ctx.fillStyle = '#67e8f9'
  ctx.fillRect(0, GROUND_Y, CANVAS_WIDTH, 2)
  ctx.fillStyle = 'rgba(224, 242, 254, 0.72)'
  ctx.fillRect(0, GROUND_Y, CANVAS_WIDTH, 1)

  // Crisp bottom bevel separating turf lip from deep soil
  ctx.fillStyle = '#042a32'
  ctx.fillRect(0, GROUND_Y + turfHeight - 1, CANVAS_WIDTH, 2)
  ctx.fillStyle = 'rgba(2, 6, 18, 0.45)'
  ctx.fillRect(0, GROUND_Y + turfHeight + 1, CANVAS_WIDTH, 3)

  ctx.restore()
}

function resolveWingFrame(render: FlappyRenderState, fx?: FlappyVisualEffects): 0 | 1 | 2 {
  if (render.state === 'dying' || render.state === 'over') {
    return 1
  }
  if (render.state === 'playing' && render.bird.vy > 270) {
    // Gliding dive: hold wing mid-level
    return 1
  }

  // Smooth 3-frame ping-pong flap cycle: up (0) -> level (1) -> down (2) -> level (1)
  const clockMs = fx ? fx.wingPhaseMs : render.elapsedTimeMs
  const frameDurationMs = render.state === 'ready' ? 140 : 88
  const step = Math.floor(clockMs / frameDurationMs) % 4
  if (step === 0) return 0
  if (step === 2) return 2
  return 1
}

function drawBirdWing(ctx: CanvasRenderingContext2D, frame: 0 | 1 | 2): void {
  ctx.save()

  if (frame === 0) {
    // Frame 0: Upstroke (上扬)
    ctx.translate(-4, -3.5)
    ctx.rotate(-0.48)
  } else if (frame === 2) {
    // Frame 2: Downstroke (下拍)
    ctx.translate(-3.5, 4.2)
    ctx.rotate(0.46)
  } else {
    // Frame 1: Level glide (平展)
    ctx.translate(-4, 0.8)
    ctx.rotate(-0.08)
  }

  const wingGrad = ctx.createLinearGradient(0, -6, 0, 7)
  wingGrad.addColorStop(0, '#fef3c7')
  wingGrad.addColorStop(0.45, '#f59e0b')
  wingGrad.addColorStop(1, '#ea580c')
  ctx.fillStyle = wingGrad
  ctx.strokeStyle = '#9a3412'
  ctx.lineWidth = 1.6

  ctx.beginPath()
  ctx.moveTo(7.5, -0.5)
  ctx.quadraticCurveTo(2, -7.2, -7.5, -3.5)
  ctx.quadraticCurveTo(-10.5, 0.8, -6.5, 4.8)
  ctx.quadraticCurveTo(1.5, 6.2, 7.5, -0.5)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Inner feather sheen
  ctx.fillStyle = 'rgba(255, 251, 235, 0.55)'
  ctx.beginPath()
  ctx.ellipse(-1, -1.6, 4.2, 1.5, -0.18, 0, Math.PI * 2)
  ctx.fill()

  ctx.restore()
}

/**
 * Layer 4: Articulated vector bird with smooth -25°..+70° pitch, 3-frame wing flap,
 * ready idle sine bobbing, warm gold-orange plumage, snow-white belly, red rounded beak & specular eye.
 */
export function drawBird(
  ctx: CanvasRenderingContext2D,
  render: FlappyRenderState,
  fx?: FlappyVisualEffects
): void {
  const { bird, state, elapsedTimeMs } = render
  const idleBob = state === 'ready' ? Math.sin(elapsedTimeMs / 200) * 6 : 0
  const centerX = bird.x
  const centerY = bird.y + idleBob
  const angle = fx ? fx.birdPitch : computeTargetBirdPitch(render)
  const wingFrame = resolveWingFrame(render, fx)

  ctx.save()
  ctx.translate(centerX, centerY)
  ctx.rotate(angle)

  // Tail plumes peeking behind torso
  ctx.fillStyle = '#ea580c'
  ctx.strokeStyle = '#9a3412'
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.moveTo(-11, -2)
  ctx.lineTo(-20, -6.5)
  ctx.lineTo(-17.5, -0.5)
  ctx.lineTo(-21, 3.5)
  ctx.lineTo(-11, 4.5)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Warm gold-orange plump body (visual ~15.5x12.5 around forgiving HITBOX_R = 11)
  const bodyGrad = ctx.createLinearGradient(-4, -13, 4, 13)
  bodyGrad.addColorStop(0, '#fef08a')
  bodyGrad.addColorStop(0.38, '#fbbf24')
  bodyGrad.addColorStop(0.78, '#f59e0b')
  bodyGrad.addColorStop(1, '#ea580c')

  ctx.beginPath()
  ctx.ellipse(0, 0, 15.5, 12.5, 0, 0, Math.PI * 2)
  ctx.fillStyle = bodyGrad
  ctx.fill()

  // Clipped snow-white belly & top crown highlight inside body contour
  ctx.save()
  ctx.clip()

  ctx.fillStyle = '#fffbeb'
  ctx.beginPath()
  ctx.ellipse(1.5, 8.2, 12.5, 6.8, -0.1, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
  ctx.beginPath()
  ctx.ellipse(-2, -8.5, 9.5, 3.5, -0.12, 0, Math.PI * 2)
  ctx.fill()

  ctx.restore()

  // Crisp outer body outline
  ctx.strokeStyle = '#9a3412'
  ctx.lineWidth = 1.9
  ctx.beginPath()
  ctx.ellipse(0, 0, 15.5, 12.5, 0, 0, Math.PI * 2)
  ctx.stroke()

  // Subtle rosy cheek blush
  ctx.fillStyle = 'rgba(251, 113, 133, 0.36)'
  ctx.beginPath()
  ctx.ellipse(7.2, 2.2, 2.7, 1.7, 0, 0, Math.PI * 2)
  ctx.fill()

  // Articulated 3-frame wing
  drawBirdWing(ctx, wingFrame)

  // Bright red rounded beak (upper + lower lobe)
  const beakGrad = ctx.createLinearGradient(11, -3, 21, 5)
  beakGrad.addColorStop(0, '#fb7185')
  beakGrad.addColorStop(0.5, '#ef4444')
  beakGrad.addColorStop(1, '#b91c1c')
  ctx.fillStyle = beakGrad
  ctx.strokeStyle = '#881337'
  ctx.lineWidth = 1.4

  // Lower beak lobe
  ctx.beginPath()
  ctx.moveTo(11.5, 1.5)
  ctx.quadraticCurveTo(18.5, 1.5, 18.8, 3.6)
  ctx.quadraticCurveTo(16.2, 6.2, 11, 5.2)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Upper rounded beak lobe
  ctx.beginPath()
  ctx.moveTo(11, -3.2)
  ctx.quadraticCurveTo(19.5, -3.4, 21.2, 0.4)
  ctx.quadraticCurveTo(19.6, 2.5, 11.2, 2.1)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Beak top gloss highlight
  ctx.fillStyle = 'rgba(255, 228, 230, 0.55)'
  ctx.beginPath()
  ctx.ellipse(15.2, -1.2, 2.6, 0.9, 0.15, 0, Math.PI * 2)
  ctx.fill()

  // Lively eye with specular catchlights (or dizzy X-eye when knocked out)
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = '#7c2d12'
  ctx.lineWidth = 1.35
  ctx.beginPath()
  ctx.arc(6.6, -3.8, 4.7, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  if (state === 'dying' || state === 'over') {
    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = 1.7
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(4.7, -5.6)
    ctx.lineTo(8.5, -2.0)
    ctx.moveTo(8.5, -5.6)
    ctx.lineTo(4.7, -2.0)
    ctx.stroke()
  } else {
    // Deep iris/pupil
    ctx.fillStyle = '#0f172a'
    ctx.beginPath()
    ctx.arc(8.0, -3.6, 2.35, 0, Math.PI * 2)
    ctx.fill()

    // Primary & secondary catchlights
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(8.8, -4.6, 1.0, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.arc(7.1, -2.5, 0.48, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.restore()
}

function drawVisualParticles(ctx: CanvasRenderingContext2D, fx: FlappyVisualEffects): void {
  // Trailing luminous feather particles
  ctx.save()
  for (const f of fx.feathers) {
    if (!f.active) continue
    const progress = f.lifeMs / f.maxLifeMs
    const alpha = Math.max(0, 1 - progress) * 0.9
    const scale = 1 - progress * 0.25

    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(f.x, f.y)
    ctx.rotate(f.rotation)
    ctx.scale(scale, scale)
    ctx.fillStyle = f.color
    ctx.beginPath()
    ctx.ellipse(0, 0, f.size, f.size * 0.48, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // Gold-cyan pipe-pass stardust sparkles
  for (const sp of fx.sparkles) {
    if (!sp.active) continue
    const progress = sp.lifeMs / sp.maxLifeMs
    const alpha = Math.max(0, 1 - progress)
    const r = sp.size * (1 - progress * 0.35)

    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(sp.x, sp.y)
    ctx.fillStyle = sp.color
    ctx.beginPath()
    ctx.moveTo(0, -r * 1.45)
    ctx.lineTo(r * 0.45, -r * 0.45)
    ctx.lineTo(r * 1.45, 0)
    ctx.lineTo(r * 0.45, r * 0.45)
    ctx.lineTo(0, r * 1.45)
    ctx.lineTo(-r * 0.45, r * 0.45)
    ctx.lineTo(-r * 1.45, 0)
    ctx.lineTo(-r * 0.45, -r * 0.45)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }

  // Floating "+1" gold-cyan pop text
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '800 18px system-ui, -apple-system, BlinkMacSystemFont, sans-serif'
  ctx.lineJoin = 'round'
  for (const pop of fx.scorePops) {
    if (!pop.active) continue
    const progress = pop.lifeMs / pop.maxLifeMs
    const alpha = progress < 0.2 ? progress / 0.2 : Math.max(0, 1 - (progress - 0.2) / 0.8)
    const scale = 0.9 + Math.sin(Math.min(1, progress * 2.5) * Math.PI * 0.5) * 0.18

    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(pop.x, pop.y)
    ctx.scale(scale, scale)
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(7, 17, 36, 0.82)'
    ctx.strokeText(pop.text, 0, 0)
    ctx.fillStyle = '#fef08a'
    ctx.fillText(pop.text, 0, 0)
    ctx.restore()
  }

  ctx.restore()
}

/**
 * Layer 5: Crisp HiDPI 48px live score HUD with elastic pipe-pass pop bounce and tier pill.
 */
export function drawHud(
  ctx: CanvasRenderingContext2D,
  render: FlappyRenderState,
  fx?: FlappyVisualEffects
): void {
  if (render.state !== 'playing' && render.state !== 'paused' && render.state !== 'dying') {
    return
  }

  // Elastic spring scale on score increment
  let popScale = 1
  let popFlash = 0
  if (fx && fx.scorePopMs > 0) {
    const t = 1 - fx.scorePopMs / SCORE_POP_DURATION_MS // 0..1
    const amplitude = fx.reducedMotion ? 0.08 : 0.28
    popScale = 1 + Math.sin(t * Math.PI) * amplitude * (1 - t * 0.35)
    popFlash = Math.max(0, 1 - t * 1.4)
  }

  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  // 48px crisp score readout
  ctx.save()
  ctx.translate(CANVAS_WIDTH / 2, 58)
  ctx.scale(popScale, popScale)
  ctx.font = '800 48px system-ui, -apple-system, BlinkMacSystemFont, sans-serif'
  ctx.lineJoin = 'round'

  const scoreText = String(render.score)
  // Soft grounded offset drop for contrast over moon/stars (zero shadowBlur)
  ctx.lineWidth = 7
  ctx.strokeStyle = 'rgba(4, 12, 28, 0.72)'
  ctx.strokeText(scoreText, 0, 2)
  ctx.lineWidth = 5.5
  ctx.strokeStyle = popFlash > 0.2 ? 'rgba(6, 182, 212, 0.82)' : 'rgba(8, 22, 46, 0.85)'
  ctx.strokeText(scoreText, 0, 0)

  ctx.fillStyle = popFlash > 0.25 ? '#fef08a' : '#f8fafc'
  ctx.fillText(scoreText, 0, 0)
  ctx.restore()

  if (render.tier.level > 1) {
    ctx.font = '700 11px system-ui, -apple-system, BlinkMacSystemFont, sans-serif'
    const badgeText = `Lv.${render.tier.level} ${render.tier.label}`
    const badgeWidth = 82
    const badgeHeight = 22
    const badgeX = (CANVAS_WIDTH - badgeWidth) / 2
    const badgeY = 92

    drawRoundedRectPath(ctx, badgeX, badgeY, badgeWidth, badgeHeight, 11)
    ctx.fillStyle = 'rgba(7, 15, 32, 0.62)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)'
    ctx.lineWidth = 1
    ctx.stroke()

    ctx.fillStyle = '#bae6fd'
    ctx.fillText(badgeText, CANVAS_WIDTH / 2, badgeY + badgeHeight / 2 + 0.5)
  }

  ctx.restore()
}

function drawHitFlash(
  ctx: CanvasRenderingContext2D,
  render: FlappyRenderState,
  reducedMotion: boolean
): void {
  if (render.state !== 'dying' || render.dyingElapsedMs >= HIT_FLASH_DURATION_MS) {
    return
  }
  const progress = Math.max(0, Math.min(1, render.dyingElapsedMs / HIT_FLASH_DURATION_MS))
  const peakAlpha = reducedMotion ? 0.18 : 0.56
  const alpha = peakAlpha * (1 - progress)
  if (alpha <= 0.005) {
    return
  }

  ctx.save()
  ctx.fillStyle = `rgba(240, 249, 255, ${alpha.toFixed(3)})`
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
  ctx.restore()
}

/**
 * Full scene composite orchestrating the 5 modular layers in draw order,
 * plus optional pooled particles, 120ms hit flash, and 180ms reduced-motion-safe micro shake.
 */
export function renderFlappyScene(
  ctx: CanvasRenderingContext2D,
  engine: FlappyEngineState,
  fx?: FlappyVisualEffects
): FlappyRenderState {
  const render = createRenderState(engine)
  const reducedMotion = fx?.reducedMotion ?? false

  ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

  // Compute damped micro screen shake during first 180ms of 'dying' (disabled under prefers-reduced-motion)
  let shakeX = 0
  let shakeY = 0
  if (!reducedMotion && render.state === 'dying' && render.dyingElapsedMs < HIT_SHAKE_DURATION_MS) {
    const decay = 1 - render.dyingElapsedMs / HIT_SHAKE_DURATION_MS
    const amp = 5.5 * decay
    shakeX = Math.sin(render.dyingElapsedMs * 0.095) * amp
    shakeY = Math.cos(render.dyingElapsedMs * 0.125) * amp * 0.8
  }

  ctx.save()
  if (shakeX !== 0 || shakeY !== 0) {
    ctx.translate(shakeX, shakeY)
  }

  drawBackground(ctx, render, fx)
  drawPipes(ctx, render)
  drawGround(ctx, render)
  if (fx) {
    drawVisualParticles(ctx, fx)
  }
  drawBird(ctx, render, fx)
  ctx.restore()

  drawHud(ctx, render, fx)
  drawHitFlash(ctx, render, reducedMotion)

  return render
}
