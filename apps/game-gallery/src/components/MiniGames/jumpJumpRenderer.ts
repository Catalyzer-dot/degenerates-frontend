import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  clamp,
  type JumpJumpRenderState,
  type JumpPlatform,
} from './jumpJumpEngine'

// ---------------------------------------------------------------------------
// Starry Night Violet 2.5D Canvas Renderer & Pooled Juice FX
// Zero `ctx.shadowBlur` in hot paths; all glows use radial gradients or
// pre-baked offscreen sprites, and all particles use fixed-capacity pools.
// ---------------------------------------------------------------------------

interface StarDot {
  x: number
  y: number
  radius: number
  baseAlpha: number
  twinkleSpeed: number
  twinklePhase: number
  tint: string
  sparkle: boolean
}

interface ChargeParticle {
  active: boolean
  angle: number
  radius: number
  startRadius: number
  speed: number
  size: number
  tone: 'violet' | 'gold' | 'lavender'
  alpha: number
}

interface BurstParticle {
  active: boolean
  x: number
  y: number
  vx: number
  vy: number
  size: number
  ageMs: number
  lifeMs: number
  tone: 'violet' | 'gold' | 'ice'
}

interface TrailSample {
  active: boolean
  x: number
  y: number
  ageMs: number
}

interface PillarPalette {
  topStart: string
  topMid: string
  topEnd: string
  rim: string
  frontLeft: string
  frontMid: string
  frontRight: string
  frontBottom: string
  flute: string
  underGlow: string
}

const STAR_COUNT = 54
const CHARGE_POOL_SIZE = 28
const BURST_POOL_SIZE = 32
const TRAIL_POOL_SIZE = 18
const TRAIL_SAMPLE_INTERVAL_MS = 22
const TRAIL_LIFETIME_MS = 460
const MAX_PLATFORM_SINK_PX = 6

const PILLAR_PALETTES: readonly PillarPalette[] = [
  // 0: Starry Night Violet (primary signature theme aligned with GameCover JumpScene)
  {
    topStart: '#ddd6fe',
    topMid: '#a855f7',
    topEnd: '#7c3aed',
    rim: 'rgba(245, 243, 255, 0.85)',
    frontLeft: '#5b21b6',
    frontMid: '#3b1578',
    frontRight: '#240b4c',
    frontBottom: '#100626',
    flute: 'rgba(216, 180, 254, 0.16)',
    underGlow: 'rgba(168, 85, 247, 0.24)',
  },
  // 1: Astral Indigo-Cyan (subtle cool harmonic shift)
  {
    topStart: '#c7d2fe',
    topMid: '#6366f1',
    topEnd: '#4338ca',
    rim: 'rgba(224, 231, 255, 0.82)',
    frontLeft: '#3730a3',
    frontMid: '#25216f',
    frontRight: '#18154a',
    frontBottom: '#0b0a26',
    flute: 'rgba(165, 243, 252, 0.15)',
    underGlow: 'rgba(99, 102, 241, 0.22)',
  },
  // 2: Gilded Amethyst (restrained warm prestige accent for milestone/combo steps)
  {
    topStart: '#f5d0fe',
    topMid: '#c084fc',
    topEnd: '#7e22ce',
    rim: 'rgba(254, 243, 199, 0.82)',
    frontLeft: '#6b21a8',
    frontMid: '#45146e',
    frontRight: '#290a46',
    frontBottom: '#130524',
    flute: 'rgba(253, 230, 138, 0.16)',
    underGlow: 'rgba(251, 191, 36, 0.2)',
  },
]

function createDeterministicStars(): StarDot[] {
  const stars: StarDot[] = []
  let seed = 0x5a7f31c9
  const nextRand = () => {
    seed = (1664525 * seed + 1013904223) >>> 0
    return seed / 0x100000000
  }

  const tints = ['#f8fafc', '#e9d5ff', '#c4b5fd', '#bae6fd', '#fef08a']

  for (let i = 0; i < STAR_COUNT; i += 1) {
    const isBright = i < 9
    stars.push({
      x: nextRand() * CANVAS_WIDTH,
      y: nextRand() * CANVAS_HEIGHT,
      radius: isBright ? 1.35 + nextRand() * 0.65 : 0.65 + nextRand() * 0.85,
      baseAlpha: isBright ? 0.62 + nextRand() * 0.3 : 0.2 + nextRand() * 0.42,
      twinkleSpeed: 0.0014 + nextRand() * 0.0024,
      twinklePhase: nextRand() * Math.PI * 2,
      tint: tints[Math.floor(nextRand() * tints.length)] ?? '#e9d5ff',
      sparkle: isBright,
    })
  }

  return stars
}

const STATIC_STARS = createDeterministicStars()

type GlowTone = 'violet' | 'gold' | 'ice' | 'lavender' | 'rose'

const GLOW_COLORS: Record<GlowTone, { inner: string; mid: string; outer: string }> = {
  violet: {
    inner: 'rgba(233, 213, 255, 0.95)',
    mid: 'rgba(168, 85, 247, 0.45)',
    outer: 'rgba(168, 85, 247, 0)',
  },
  gold: {
    inner: 'rgba(254, 249, 195, 0.98)',
    mid: 'rgba(251, 191, 36, 0.5)',
    outer: 'rgba(251, 191, 36, 0)',
  },
  ice: {
    inner: 'rgba(248, 250, 252, 0.95)',
    mid: 'rgba(196, 181, 253, 0.42)',
    outer: 'rgba(129, 140, 248, 0)',
  },
  lavender: {
    inner: 'rgba(245, 208, 254, 0.95)',
    mid: 'rgba(192, 132, 252, 0.46)',
    outer: 'rgba(192, 132, 252, 0)',
  },
  rose: {
    inner: 'rgba(254, 205, 211, 0.95)',
    mid: 'rgba(244, 114, 182, 0.46)',
    outer: 'rgba(244, 114, 182, 0)',
  },
}

let cachedGlowSprites: Record<GlowTone, HTMLCanvasElement> | null = null

function getGlowSprites(): Record<GlowTone, HTMLCanvasElement> | null {
  if (cachedGlowSprites) return cachedGlowSprites
  if (typeof document === 'undefined') return null

  const size = 28
  const half = size / 2
  const map = {} as Record<GlowTone, HTMLCanvasElement>

  for (const tone of Object.keys(GLOW_COLORS) as GlowTone[]) {
    const offscreen = document.createElement('canvas')
    offscreen.width = size
    offscreen.height = size
    const octx = offscreen.getContext('2d')
    if (octx) {
      const palette = GLOW_COLORS[tone]
      const grad = octx.createRadialGradient(half, half, 0.5, half, half, half)
      grad.addColorStop(0, palette.inner)
      grad.addColorStop(0.38, palette.mid)
      grad.addColorStop(1, palette.outer)
      octx.fillStyle = grad
      octx.fillRect(0, 0, size, size)
    }
    map[tone] = offscreen
  }

  cachedGlowSprites = map
  return cachedGlowSprites
}

function drawGlowDot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  tone: GlowTone,
  alpha: number
): void {
  if (alpha <= 0.01 || radius <= 0.1) return
  const sprites = getGlowSprites()
  if (sprites) {
    const sprite = sprites[tone]
    const drawSize = radius * 4.4
    ctx.save()
    ctx.globalAlpha = clamp(alpha, 0, 1)
    ctx.drawImage(sprite, x - drawSize / 2, y - drawSize / 2, drawSize, drawSize)
    ctx.restore()
    return
  }

  // Fallback for non-DOM environments
  ctx.save()
  ctx.globalAlpha = clamp(alpha, 0, 1)
  ctx.fillStyle = GLOW_COLORS[tone].inner
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

// ---------------------------------------------------------------------------
// JumpJumpVisualFX: Fixed-capacity particle pools, parabolic trail buffer,
// and spring-driven pillar depression / rebound state.
// ---------------------------------------------------------------------------

export class JumpJumpVisualFX {
  public elapsedMs = 0

  public readonly chargePool: ChargeParticle[]
  public readonly burstPool: BurstParticle[]
  public readonly trailPool: TrailSample[]

  private trailHead = 0
  private trailSampleAccumMs = 0
  private chargeSpawnAccumMs = 0

  private lastPhase: JumpJumpRenderState['player']['phase'] = 'grounded'
  private lastLandingEventId = 0

  // Spring compression & rebound on active/vacated pillar
  private springPlatformId: number | null = null
  private springOffset = 0
  private springVelocity = 0

  constructor() {
    this.chargePool = Array.from({ length: CHARGE_POOL_SIZE }, () => ({
      active: false,
      angle: 0,
      radius: 0,
      startRadius: 32,
      speed: 0,
      size: 2,
      tone: 'violet',
      alpha: 0,
    }))

    this.burstPool = Array.from({ length: BURST_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 2,
      ageMs: 0,
      lifeMs: 400,
      tone: 'ice',
    }))

    this.trailPool = Array.from({ length: TRAIL_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      ageMs: 0,
    }))
  }

  public reset(): void {
    this.elapsedMs = 0
    this.trailHead = 0
    this.trailSampleAccumMs = 0
    this.chargeSpawnAccumMs = 0
    this.lastPhase = 'grounded'
    this.lastLandingEventId = 0
    this.springPlatformId = null
    this.springOffset = 0
    this.springVelocity = 0

    for (let i = 0; i < this.chargePool.length; i += 1) {
      this.chargePool[i].active = false
    }
    for (let i = 0; i < this.burstPool.length; i += 1) {
      this.burstPool[i].active = false
    }
    for (let i = 0; i < this.trailPool.length; i += 1) {
      this.trailPool[i].active = false
    }
  }

  public getPlatformVisualSink(platformId: number, state: JumpJumpRenderState): number {
    const currentPlatform = state.platforms[state.currentPlatformIndex]
    if (currentPlatform && currentPlatform.id === platformId && state.player.phase === 'charging') {
      return state.player.chargeRatio * MAX_PLATFORM_SINK_PX
    }
    if (this.springPlatformId === platformId) {
      return this.springOffset
    }
    return 0
  }

  public update(dtMs: number, state: JumpJumpRenderState, reducedMotion: boolean): void {
    const dt = clamp(Number.isFinite(dtMs) ? dtMs : 0, 0, 50)
    const dtSec = dt / 1000
    this.elapsedMs += dt

    const { player, platforms, currentPlatformIndex, lastLandingEvent } = state
    const currentPlatform = platforms[currentPlatformIndex]

    // 1. Platform elastic sink & rebound spring
    if (player.phase === 'charging' && currentPlatform) {
      this.springPlatformId = currentPlatform.id
      this.springOffset = player.chargeRatio * MAX_PLATFORM_SINK_PX
      this.springVelocity = 0
    } else {
      // Launch instant rebound kick when leaving charging -> airborne
      if (this.lastPhase === 'charging' && player.phase === 'airborne') {
        this.springVelocity = -Math.max(46, this.springOffset * 18)
      }

      // Damped harmonic spring back to 0
      if (Math.abs(this.springOffset) > 0.02 || Math.abs(this.springVelocity) > 0.05) {
        const stiffness = reducedMotion ? 260 : 210
        const damping = reducedMotion ? 28 : 14
        const accel = -stiffness * this.springOffset - damping * this.springVelocity
        this.springVelocity += accel * dtSec
        this.springOffset += this.springVelocity * dtSec
        this.springOffset = clamp(this.springOffset, -2.5, MAX_PLATFORM_SINK_PX + 2)
      } else {
        this.springOffset = 0
        this.springVelocity = 0
      }
    }

    // 2. Detect new landing event -> spawn stardust / bullseye burst + impact dip
    if (lastLandingEvent && lastLandingEvent.id !== this.lastLandingEventId) {
      this.lastLandingEventId = lastLandingEvent.id
      if (lastLandingEvent.kind === 'forward' || lastLandingEvent.kind === 'same-platform') {
        this.springPlatformId = lastLandingEvent.platformId
        this.springOffset = reducedMotion ? 1.5 : 3.2
        this.springVelocity = reducedMotion ? 0 : 18
        if (!reducedMotion) {
          this.spawnLandingBurst(
            lastLandingEvent.x,
            lastLandingEvent.y,
            lastLandingEvent.bullseyeHit
          )
        }
      }
    }

    // 3. Converging charge particles around pawn base
    if (player.phase === 'charging' && !reducedMotion) {
      const spawnInterval = 52 - player.chargeRatio * 28
      this.chargeSpawnAccumMs += dt
      while (this.chargeSpawnAccumMs >= spawnInterval) {
        this.chargeSpawnAccumMs -= spawnInterval
        this.spawnChargeParticle(player.chargeRatio)
      }
    } else {
      this.chargeSpawnAccumMs = 0
    }

    for (let i = 0; i < this.chargePool.length; i += 1) {
      const p = this.chargePool[i]
      if (!p.active) continue
      if (player.phase !== 'charging') {
        p.alpha -= dtSec * 4.5
        p.radius -= p.speed * dtSec * 0.7
        if (p.alpha <= 0 || p.radius <= 2) {
          p.active = false
        }
        continue
      }

      p.radius -= p.speed * dtSec
      p.angle += dtSec * (1.35 + player.chargeRatio * 1.4)
      const progress = 1 - clamp(p.radius / Math.max(1, p.startRadius), 0, 1)
      p.alpha = Math.sin(progress * Math.PI) * (0.65 + player.chargeRatio * 0.35)
      if (p.radius <= 3.5) {
        p.active = false
      }
    }

    // 4. Landing stardust / bullseye burst particles
    for (let i = 0; i < this.burstPool.length; i += 1) {
      const b = this.burstPool[i]
      if (!b.active) continue
      b.ageMs += dt
      if (b.ageMs >= b.lifeMs) {
        b.active = false
        continue
      }
      b.vx *= Math.pow(0.92, dt / 16.67)
      b.vy += 175 * dtSec
      b.x += b.vx * dtSec
      b.y += b.vy * dtSec
    }

    // 5. Parabolic airborne trail ring buffer
    for (let i = 0; i < this.trailPool.length; i += 1) {
      const sample = this.trailPool[i]
      if (!sample.active) continue
      sample.ageMs += dt * (player.phase === 'airborne' ? 1 : 1.8)
      if (sample.ageMs >= TRAIL_LIFETIME_MS) {
        sample.active = false
      }
    }

    if (player.phase === 'airborne' && !reducedMotion) {
      if (this.lastPhase !== 'airborne') {
        // Seed launch point immediately for crisp takeoff arc
        this.pushTrailSample(player.x, player.y + player.radius * 0.25)
        this.trailSampleAccumMs = 0
      } else {
        this.trailSampleAccumMs += dt
        if (this.trailSampleAccumMs >= TRAIL_SAMPLE_INTERVAL_MS) {
          this.trailSampleAccumMs -= TRAIL_SAMPLE_INTERVAL_MS
          this.pushTrailSample(player.x, player.y + player.radius * 0.25)
        }
      }
    } else {
      this.trailSampleAccumMs = 0
    }

    this.lastPhase = player.phase
  }

  private pushTrailSample(x: number, y: number): void {
    const slot = this.trailPool[this.trailHead]
    slot.active = true
    slot.x = x
    slot.y = y
    slot.ageMs = 0
    this.trailHead = (this.trailHead + 1) % TRAIL_POOL_SIZE
  }

  private spawnChargeParticle(chargeRatio: number): void {
    for (let i = 0; i < this.chargePool.length; i += 1) {
      const p = this.chargePool[i]
      if (p.active) continue
      const startRadius = 26 + Math.random() * 22
      p.active = true
      p.angle = Math.random() * Math.PI * 2
      p.radius = startRadius
      p.startRadius = startRadius
      p.speed = 46 + chargeRatio * 54 + Math.random() * 18
      p.size = 1.5 + Math.random() * 1.4
      const roll = Math.random()
      p.tone = roll < 0.25 + chargeRatio * 0.45 ? 'gold' : roll < 0.72 ? 'violet' : 'lavender'
      p.alpha = 0.05
      return
    }
  }

  private spawnLandingBurst(worldX: number, worldY: number, bullseyeHit: boolean): void {
    const count = bullseyeHit ? 14 : 7
    let spawned = 0
    for (let i = 0; i < this.burstPool.length && spawned < count; i += 1) {
      const b = this.burstPool[i]
      if (b.active) continue

      const spreadAngle = -Math.PI * (0.12 + (spawned / Math.max(1, count - 1)) * 0.76)
      const jitter = (Math.random() - 0.5) * 0.28
      const angle = spreadAngle + jitter
      const speed = bullseyeHit ? 58 + Math.random() * 76 : 34 + Math.random() * 44

      b.active = true
      b.x = worldX + (Math.random() - 0.5) * 14
      b.y = worldY - 1 + (Math.random() - 0.5) * 3
      b.vx = Math.cos(angle) * speed
      b.vy = Math.sin(angle) * speed - (bullseyeHit ? 28 : 14)
      b.size = bullseyeHit ? 1.8 + Math.random() * 1.5 : 1.3 + Math.random() * 1.1
      b.ageMs = 0
      b.lifeMs = bullseyeHit ? 460 + Math.random() * 180 : 340 + Math.random() * 140
      b.tone = bullseyeHit
        ? spawned % 3 === 0
          ? 'violet'
          : 'gold'
        : spawned % 2 === 0
          ? 'ice'
          : 'violet'
      spawned += 1
    }
  }
}

// ---------------------------------------------------------------------------
// Geometry Helpers
// ---------------------------------------------------------------------------

function drawRoundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  const safeRadius = Math.max(0, Math.min(radius, width / 2, height / 2))
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, width, height, safeRadius)
    return
  }
  ctx.moveTo(x + safeRadius, y)
  ctx.lineTo(x + width - safeRadius, y)
  ctx.arcTo(x + width, y, x + width, y + safeRadius, safeRadius)
  ctx.lineTo(x + width, y + height - safeRadius)
  ctx.arcTo(x + width, y + height, x + width - safeRadius, y + height, safeRadius)
  ctx.lineTo(x + safeRadius, y + height)
  ctx.arcTo(x, y + height, x, y + height - safeRadius, safeRadius)
  ctx.lineTo(x, y + safeRadius)
  ctx.arcTo(x, y, x + safeRadius, y, safeRadius)
}

function wrapModulo(value: number, span: number): number {
  const mod = value % span
  return mod < 0 ? mod + span : mod
}

function selectPillarPalette(
  platformId: number,
  relation: 'past' | 'current' | 'next' | 'future',
  combo: number
): PillarPalette {
  if ((relation === 'next' && combo >= 3) || platformId % 7 === 0) return PILLAR_PALETTES[2]
  if (platformId % 4 === 0) return PILLAR_PALETTES[1]
  return PILLAR_PALETTES[0]
}

// ---------------------------------------------------------------------------
// Layer 1: Starry Night Violet Sky + Parallax Stardust (0.15x) +
//          Distant Perspective Violet Micro-Grid (0.35x)
// ---------------------------------------------------------------------------

export function drawSceneBackground(
  ctx: CanvasRenderingContext2D,
  state: JumpJumpRenderState,
  fx: JumpJumpVisualFX,
  reducedMotion = false
): void {
  const { camera } = state

  // Deep Starry Night Violet vertical sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT)
  skyGrad.addColorStop(0, '#07060f')
  skyGrad.addColorStop(0.52, '#110d24')
  skyGrad.addColorStop(1, '#1a1236')
  ctx.fillStyle = skyGrad
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

  // Soft atmospheric violet nebula glows (0.08x slow parallax, zero shadowBlur)
  const nebulaX = wrapModulo(295 - camera.x * 0.08, CANVAS_WIDTH + 180) - 90
  const nebulaY = wrapModulo(160 - camera.y * 0.06, CANVAS_HEIGHT + 160) - 80
  const nebulaGrad = ctx.createRadialGradient(nebulaX, nebulaY, 12, nebulaX, nebulaY, 210)
  nebulaGrad.addColorStop(0, 'rgba(168, 85, 247, 0.2)')
  nebulaGrad.addColorStop(0.55, 'rgba(109, 40, 217, 0.07)')
  nebulaGrad.addColorStop(1, 'rgba(17, 13, 36, 0)')
  ctx.fillStyle = nebulaGrad
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

  const horizonGlow = ctx.createRadialGradient(
    90,
    CANVAS_HEIGHT - 60,
    10,
    90,
    CANVAS_HEIGHT - 60,
    240
  )
  horizonGlow.addColorStop(0, 'rgba(99, 102, 241, 0.14)')
  horizonGlow.addColorStop(1, 'rgba(17, 13, 36, 0)')
  ctx.fillStyle = horizonGlow
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

  // Layer 1a: Parallax twinkling stardust (0.15x camera offset)
  const starShiftX = camera.x * 0.15
  const starShiftY = camera.y * 0.15

  ctx.save()
  for (let i = 0; i < STATIC_STARS.length; i += 1) {
    const s = STATIC_STARS[i]
    const sx = wrapModulo(s.x - starShiftX, CANVAS_WIDTH)
    const sy = wrapModulo(s.y - starShiftY, CANVAS_HEIGHT)
    const twinkle = reducedMotion
      ? 0.85
      : 0.62 + 0.38 * Math.sin(fx.elapsedMs * s.twinkleSpeed + s.twinklePhase)
    const alpha = s.baseAlpha * twinkle

    ctx.globalAlpha = alpha
    ctx.fillStyle = s.tint

    if (s.sparkle) {
      // Crisp 4-point star glint
      const arm = s.radius * 2.4
      ctx.beginPath()
      ctx.moveTo(sx, sy - arm)
      ctx.lineTo(sx + s.radius * 0.55, sy - s.radius * 0.55)
      ctx.lineTo(sx + arm, sy)
      ctx.lineTo(sx + s.radius * 0.55, sy + s.radius * 0.55)
      ctx.lineTo(sx, sy + arm)
      ctx.lineTo(sx - s.radius * 0.55, sy + s.radius * 0.55)
      ctx.lineTo(sx - arm, sy)
      ctx.lineTo(sx - s.radius * 0.55, sy - s.radius * 0.55)
      ctx.closePath()
      ctx.fill()
    } else {
      ctx.beginPath()
      ctx.arc(sx, sy, s.radius, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()

  // Layer 1b: Distant perspective violet micro-glow isometric grid (0.35x parallax)
  const gridSpacing = 56
  const gridOffsetX = wrapModulo(-camera.x * 0.35, gridSpacing)
  const gridOffsetY = wrapModulo(-camera.y * 0.35, gridSpacing)

  ctx.save()
  ctx.lineWidth = 1

  // Horizontal perspective-slanted lattice lines
  const gridFadeGrad = ctx.createLinearGradient(0, 70, 0, CANVAS_HEIGHT)
  gridFadeGrad.addColorStop(0, 'rgba(168, 85, 247, 0)')
  gridFadeGrad.addColorStop(0.35, 'rgba(168, 85, 247, 0.055)')
  gridFadeGrad.addColorStop(0.85, 'rgba(139, 92, 246, 0.1)')
  gridFadeGrad.addColorStop(1, 'rgba(99, 102, 241, 0.04)')
  ctx.strokeStyle = gridFadeGrad

  ctx.beginPath()
  // Isometric-feel ascending diagonals (slope -0.35)
  for (let x = gridOffsetX - CANVAS_HEIGHT; x < CANVAS_WIDTH + CANVAS_HEIGHT; x += gridSpacing) {
    ctx.moveTo(x, CANVAS_HEIGHT)
    ctx.lineTo(x + CANVAS_HEIGHT * 0.85, 60)
  }
  // Counter diagonals (slope +0.35)
  for (let x = gridOffsetX - CANVAS_HEIGHT; x < CANVAS_WIDTH + CANVAS_HEIGHT; x += gridSpacing) {
    ctx.moveTo(x, 60)
    ctx.lineTo(x + CANVAS_HEIGHT * 0.85, CANVAS_HEIGHT)
  }
  // Subtle horizontal depth bands
  for (let y = gridOffsetY + 90; y < CANVAS_HEIGHT; y += gridSpacing) {
    ctx.moveTo(0, y)
    ctx.lineTo(CANVAS_WIDTH, y)
  }
  ctx.stroke()
  ctx.restore()
}

// ---------------------------------------------------------------------------
// Layer 2: 2.5D Extruded Starry Violet Pillars + Elastic Depression +
//          Golden Double Concentric Pulsing Bullseye Ring
// ---------------------------------------------------------------------------

function drawSinglePlatform(
  ctx: CanvasRenderingContext2D,
  platform: JumpPlatform,
  screenX: number,
  screenY: number,
  relation: 'past' | 'current' | 'next' | 'future',
  combo: number,
  fx: JumpJumpVisualFX,
  reducedMotion: boolean
): void {
  const palette = selectPillarPalette(platform.id, relation, combo)
  const w = platform.width
  const centerX = screenX + w / 2

  // 36~48px architectural pillar height extrusion
  const pillarDepth = 40 + (platform.id % 3) * 4
  // Top deck centered around screenY (so pawn base at screenY stands solidly in the deck middle)
  const deckHalfH = 8.5
  const deckTopY = screenY - deckHalfH
  const deckH = deckHalfH * 2
  const deckRadius = 7

  const opacity = relation === 'past' ? 0.54 : relation === 'future' ? 0.8 : 1

  ctx.save()
  ctx.globalAlpha = opacity

  // 1. Ambient soft base projection & under-glow below the extruded pillar
  const shadowCenterY = deckTopY + deckH + pillarDepth - 2
  const shadowGrad = ctx.createRadialGradient(
    centerX,
    shadowCenterY,
    w * 0.08,
    centerX,
    shadowCenterY,
    w * 0.68
  )
  shadowGrad.addColorStop(0, 'rgba(4, 2, 16, 0.56)')
  shadowGrad.addColorStop(0.6, 'rgba(6, 4, 20, 0.24)')
  shadowGrad.addColorStop(1, 'rgba(6, 4, 20, 0)')
  ctx.fillStyle = shadowGrad
  ctx.beginPath()
  ctx.ellipse(centerX, shadowCenterY, w * 0.66, 13, 0, 0, Math.PI * 2)
  ctx.fill()

  if (relation === 'current' || relation === 'next') {
    const auraGrad = ctx.createRadialGradient(
      centerX,
      screenY + 6,
      4,
      centerX,
      screenY + 6,
      w * 0.72
    )
    auraGrad.addColorStop(0, palette.underGlow)
    auraGrad.addColorStop(1, 'rgba(168, 85, 247, 0)')
    ctx.fillStyle = auraGrad
    ctx.beginPath()
    ctx.ellipse(centerX, screenY + 6, w * 0.72, 24, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  // 2. Extruded 2.5D Pillar Front Facade (vertical depth + left-to-right 3D facet shading)
  const bodyTopY = screenY + 1
  const bodyTotalH = deckHalfH + pillarDepth

  const frontGrad = ctx.createLinearGradient(screenX, bodyTopY, screenX + w, bodyTopY + bodyTotalH)
  frontGrad.addColorStop(0, palette.frontLeft)
  frontGrad.addColorStop(0.45, palette.frontMid)
  frontGrad.addColorStop(0.78, palette.frontRight)
  frontGrad.addColorStop(1, palette.frontBottom)

  ctx.fillStyle = frontGrad
  ctx.beginPath()
  drawRoundRectPath(ctx, screenX, bodyTopY, w, bodyTotalH, deckRadius)
  ctx.fill()

  // Deep vertical shadow fade toward bottom of pillar
  const verticalShadow = ctx.createLinearGradient(0, bodyTopY + 6, 0, bodyTopY + bodyTotalH)
  verticalShadow.addColorStop(0, 'rgba(10, 6, 26, 0)')
  verticalShadow.addColorStop(0.65, 'rgba(10, 6, 26, 0.35)')
  verticalShadow.addColorStop(1, 'rgba(5, 3, 16, 0.72)')
  ctx.fillStyle = verticalShadow
  ctx.beginPath()
  drawRoundRectPath(ctx, screenX, bodyTopY, w, bodyTotalH, deckRadius)
  ctx.fill()

  // Subtle architectural light facet on left third of pillar column
  const facetW = Math.max(8, w * 0.24)
  ctx.fillStyle = palette.flute
  ctx.beginPath()
  drawRoundRectPath(ctx, screenX + 4, bodyTopY + deckHalfH - 1, facetW, pillarDepth - 6, 3)
  ctx.fill()

  // Thin darker right side bevel line for 2.5D crispness
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)'
  ctx.lineWidth = 1
  ctx.beginPath()
  drawRoundRectPath(ctx, screenX + 0.5, bodyTopY + 0.5, w - 1, bodyTotalH - 1, deckRadius)
  ctx.stroke()

  // 3. Bright Beveled Top Deck Surface
  const topGrad = ctx.createLinearGradient(screenX, deckTopY, screenX + w * 0.85, deckTopY + deckH)
  if (relation === 'current') {
    topGrad.addColorStop(0, '#ede9fe')
    topGrad.addColorStop(0.48, palette.topMid)
    topGrad.addColorStop(1, palette.topEnd)
  } else if (relation === 'next') {
    topGrad.addColorStop(0, palette.topStart)
    topGrad.addColorStop(0.52, palette.topMid)
    topGrad.addColorStop(1, palette.topEnd)
  } else {
    topGrad.addColorStop(0, palette.topMid)
    topGrad.addColorStop(1, palette.frontLeft)
  }

  ctx.fillStyle = topGrad
  ctx.beginPath()
  drawRoundRectPath(ctx, screenX, deckTopY, w, deckH, deckRadius)
  ctx.fill()

  // Inner soft sheen across upper-left of top deck
  const sheenGrad = ctx.createLinearGradient(screenX, deckTopY, screenX, deckTopY + deckH * 0.62)
  sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0.28)')
  sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0)')
  ctx.fillStyle = sheenGrad
  ctx.beginPath()
  drawRoundRectPath(ctx, screenX + 1.5, deckTopY + 1, w - 3, deckH * 0.6, deckRadius - 1)
  ctx.fill()

  // 1px Specular Top Rim Highlight along front-top edge
  ctx.strokeStyle =
    relation === 'current' || relation === 'next' ? palette.rim : 'rgba(226, 232, 240, 0.28)'
  ctx.lineWidth = 1.15
  ctx.beginPath()
  drawRoundRectPath(ctx, screenX + 0.6, deckTopY + 0.6, w - 1.2, deckH - 1.2, deckRadius)
  ctx.stroke()

  // Crisp bright front lip catchlight
  ctx.fillStyle =
    relation === 'current'
      ? 'rgba(255, 255, 255, 0.78)'
      : relation === 'next'
        ? 'rgba(243, 232, 255, 0.68)'
        : 'rgba(226, 232, 240, 0.25)'
  ctx.fillRect(screenX + 8, deckTopY + deckH - 1.4, Math.max(0, w - 16), 1.3)

  // 4. Golden Double Concentric Pulsing Bullseye Ring on upcoming target platforms
  if (relation === 'next' || relation === 'future') {
    const isNext = relation === 'next'
    const pulse = reducedMotion ? 0 : Math.sin(fx.elapsedMs * 0.0052)
    const rxOuter = platform.bullseyeRadius * (isNext ? 1.0 + pulse * 0.1 : 0.92)
    const ryOuter = Math.max(2.6, rxOuter * 0.42)
    const rxInner = platform.bullseyeRadius * 0.54
    const ryInner = Math.max(1.8, rxInner * 0.42)

    if (isNext) {
      // Soft radial gold halo on deck (zero shadowBlur)
      const goldHalo = ctx.createRadialGradient(
        centerX,
        screenY,
        1,
        centerX,
        screenY,
        rxOuter * 1.85
      )
      goldHalo.addColorStop(0, 'rgba(254, 240, 138, 0.36)')
      goldHalo.addColorStop(0.55, 'rgba(251, 191, 36, 0.16)')
      goldHalo.addColorStop(1, 'rgba(251, 191, 36, 0)')
      ctx.fillStyle = goldHalo
      ctx.beginPath()
      ctx.ellipse(centerX, screenY, rxOuter * 1.85, ryOuter * 1.9, 0, 0, Math.PI * 2)
      ctx.fill()
    }

    // Outer pulsing golden ring
    ctx.strokeStyle = isNext
      ? `rgba(251, 191, 36, ${(0.8 + pulse * 0.18).toFixed(3)})`
      : 'rgba(251, 191, 36, 0.34)'
    ctx.lineWidth = isNext ? 1.7 : 1.15
    ctx.beginPath()
    ctx.ellipse(centerX, screenY, rxOuter, ryOuter, 0, 0, Math.PI * 2)
    ctx.stroke()

    // Inner luminous pale-gold ring
    ctx.strokeStyle = isNext ? 'rgba(254, 240, 138, 0.95)' : 'rgba(254, 240, 138, 0.38)'
    ctx.lineWidth = isNext ? 1.3 : 0.95
    ctx.beginPath()
    ctx.ellipse(centerX, screenY, rxInner, ryInner, 0, 0, Math.PI * 2)
    ctx.stroke()

    // Bright center bullseye jewel core
    ctx.fillStyle = isNext ? '#fef9c3' : 'rgba(254, 240, 138, 0.5)'
    ctx.beginPath()
    ctx.ellipse(centerX, screenY, isNext ? 3.2 : 2.1, isNext ? 1.45 : 1.0, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.restore()
}

export function drawPlatforms(
  ctx: CanvasRenderingContext2D,
  state: JumpJumpRenderState,
  fx: JumpJumpVisualFX,
  reducedMotion = false
): void {
  const { platforms, currentPlatformIndex, camera } = state

  // Draw higher (farther) platforms first so lower (closer) 2.5D pillars cleanly overlap them
  const visibleIndices: number[] = []
  for (let i = 0; i < platforms.length; i += 1) {
    const platform = platforms[i]
    const screenX = platform.x - camera.x
    const screenY = platform.y - camera.y
    if (
      screenX + platform.width < -70 ||
      screenX > CANVAS_WIDTH + 70 ||
      screenY + 80 < -60 ||
      screenY - 24 > CANVAS_HEIGHT + 70
    ) {
      continue
    }
    visibleIndices.push(i)
  }

  visibleIndices.sort((a, b) => platforms[a].y - platforms[b].y)

  for (let idx = 0; idx < visibleIndices.length; idx += 1) {
    const i = visibleIndices[idx]
    const platform = platforms[i]
    const visualSink = fx.getPlatformVisualSink(platform.id, state)
    const screenX = platform.x - camera.x
    const screenY = platform.y - camera.y + visualSink

    const relation =
      i === currentPlatformIndex
        ? 'current'
        : i === currentPlatformIndex + 1
          ? 'next'
          : i > currentPlatformIndex + 1
            ? 'future'
            : 'past'

    drawSinglePlatform(ctx, platform, screenX, screenY, relation, state.combo, fx, reducedMotion)
  }
}

// ---------------------------------------------------------------------------
// Layer 3: Landing Stardust Bursts + Dual Golden Bullseye Shockwave Rings +
//          Gilded PERFECT / COMBO Floating Text
// ---------------------------------------------------------------------------

export function drawLandingFeedbacks(
  ctx: CanvasRenderingContext2D,
  state: JumpJumpRenderState,
  fx: JumpJumpVisualFX,
  reducedMotion = false
): void {
  const { feedbacks, camera } = state

  // 1. Pooled landing / bullseye stardust burst particles
  if (!reducedMotion) {
    for (let i = 0; i < fx.burstPool.length; i += 1) {
      const b = fx.burstPool[i]
      if (!b.active) continue
      const progress = b.ageMs / b.lifeMs
      const alpha = Math.pow(1 - progress, 1.5)
      const sx = b.x - camera.x
      const sy = b.y - camera.y
      drawGlowDot(ctx, sx, sy, b.size * (1 - progress * 0.45), b.tone, alpha)
    }
  }

  if (feedbacks.length === 0) return

  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  for (let i = 0; i < feedbacks.length; i += 1) {
    const item = feedbacks[i]
    const progress = clamp(item.ageMs / item.durationMs, 0, 1)
    const easeOut = 1 - Math.pow(1 - progress, 3)
    const alpha = clamp(1 - Math.pow(progress, 1.45), 0, 1)
    const screenX = item.x - camera.x
    const screenY = item.y - camera.y
    const deckY = screenY + 26

    // Dual golden expanding shockwave rings on bullseye hit
    if (item.bullseyeHit) {
      if (reducedMotion) {
        ctx.strokeStyle = `rgba(254, 240, 138, ${(alpha * 0.72).toFixed(3)})`
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.ellipse(screenX, deckY, 24, 10, 0, 0, Math.PI * 2)
        ctx.stroke()
      } else {
        // Outer golden shockwave
        const outerRx = 12 + easeOut * 40
        ctx.strokeStyle = `rgba(251, 191, 36, ${(alpha * 0.92).toFixed(3)})`
        ctx.lineWidth = 2.4 * (1 - progress * 0.5)
        ctx.beginPath()
        ctx.ellipse(screenX, deckY, outerRx, outerRx * 0.4, 0, 0, Math.PI * 2)
        ctx.stroke()

        // Inner pale-gold harmonic shockwave
        const innerProgress = clamp((progress - 0.08) / 0.92, 0, 1)
        if (innerProgress > 0) {
          const innerEase = 1 - Math.pow(1 - innerProgress, 2.4)
          const innerRx = 8 + innerEase * 28
          ctx.strokeStyle = `rgba(254, 249, 195, ${(alpha * 0.88).toFixed(3)})`
          ctx.lineWidth = 1.6 * (1 - innerProgress * 0.45)
          ctx.beginPath()
          ctx.ellipse(screenX, deckY, innerRx, innerRx * 0.4, 0, 0, Math.PI * 2)
          ctx.stroke()
        }
      }
    }

    // Pop-in scale & smooth upward float
    const floatOffset = reducedMotion ? 16 : 14 + easeOut * 34
    const floatY = screenY - floatOffset
    const popScale =
      reducedMotion || progress > 0.2 ? 1 : 0.76 + Math.sin((progress / 0.2) * (Math.PI / 2)) * 0.34

    ctx.save()
    ctx.translate(screenX, floatY)
    ctx.scale(popScale, popScale)

    if (item.bullseyeHit) {
      const mainLabel = `PERFECT +${item.pointsAwarded}`
      ctx.font = '800 15px system-ui, -apple-system, sans-serif'

      // Crisp obsidian backing stroke for high readability
      ctx.lineWidth = 3.5
      ctx.lineJoin = 'round'
      ctx.strokeStyle = `rgba(12, 8, 28, ${(alpha * 0.85).toFixed(3)})`
      ctx.strokeText(mainLabel, 0, 0)

      // Gilded gradient fill
      const goldGrad = ctx.createLinearGradient(0, -10, 0, 10)
      goldGrad.addColorStop(0, `rgba(254, 249, 195, ${alpha.toFixed(3)})`)
      goldGrad.addColorStop(0.55, `rgba(251, 191, 36, ${alpha.toFixed(3)})`)
      goldGrad.addColorStop(1, `rgba(245, 158, 11, ${alpha.toFixed(3)})`)
      ctx.fillStyle = goldGrad
      ctx.fillText(mainLabel, 0, 0)

      if (item.combo >= 2) {
        const comboLabel = `COMBO ×${item.combo}`
        ctx.font = '700 11.5px system-ui, -apple-system, sans-serif'
        ctx.lineWidth = 3
        ctx.strokeStyle = `rgba(18, 10, 38, ${(alpha * 0.85).toFixed(3)})`
        ctx.strokeText(comboLabel, 0, 16)
        ctx.fillStyle = `rgba(245, 208, 254, ${(alpha * 0.96).toFixed(3)})`
        ctx.fillText(comboLabel, 0, 16)
      }
    } else {
      const label = `+${item.pointsAwarded}`
      ctx.font = '700 13.5px system-ui, -apple-system, sans-serif'
      ctx.lineWidth = 3
      ctx.lineJoin = 'round'
      ctx.strokeStyle = `rgba(10, 8, 22, ${(alpha * 0.78).toFixed(3)})`
      ctx.strokeText(label, 0, 0)
      ctx.fillStyle = `rgba(233, 213, 255, ${(alpha * 0.94).toFixed(3)})`
      ctx.fillText(label, 0, 0)
    }

    ctx.restore()
  }

  ctx.restore()
}

// ---------------------------------------------------------------------------
// Layer 4: Parabolic Trail + Height-Dynamic Contact Shadow +
//          3D Sculpted Chess Pawn with Squash & Stretch
// ---------------------------------------------------------------------------

function computeContactShadowSurface(
  state: JumpJumpRenderState,
  fx: JumpJumpVisualFX
): { surfaceY: number; visibility: number } | null {
  const { player, platforms } = state
  if (player.phase === 'fallen') return null

  const playerBottomY = player.y + player.radius

  // Prefer any platform directly underneath the pawn horizontally
  for (let i = platforms.length - 1; i >= 0; i -= 1) {
    const p = platforms[i]
    if (player.x >= p.x - 10 && player.x <= p.x + p.width + 10) {
      const sink = fx.getPlatformVisualSink(p.id, state)
      const surfaceY = p.y + sink
      if (playerBottomY <= surfaceY + 8) {
        // Taper visibility softly near platform overhang edges
        const edgeDist = Math.min(player.x - (p.x - 10), p.x + p.width + 10 - player.x)
        const edgeFade = clamp(edgeDist / 12, 0.25, 1)
        return { surfaceY, visibility: edgeFade }
      }
    }
  }

  return null
}

function drawParabolicTrail(
  ctx: CanvasRenderingContext2D,
  state: JumpJumpRenderState,
  fx: JumpJumpVisualFX
): void {
  const { camera } = state

  // Collect active trail points ordered oldest -> newest without allocating arrays per frame
  ctx.save()
  ctx.lineCap = 'round'

  let prevX: number | null = null
  let prevY: number | null = null

  for (let i = 0; i < TRAIL_POOL_SIZE; i += 1) {
    const sample = fx.trailPool[i]
    if (!sample.active) continue
    // We draw glowing beads directly; order doesn't matter for beads,
    // and for connecting dashes we sort by age below via lightweight insertion.
    const progress = clamp(sample.ageMs / TRAIL_LIFETIME_MS, 0, 1)
    const alpha = Math.pow(1 - progress, 1.65)
    const sx = sample.x - camera.x
    const sy = sample.y - camera.y
    const beadRadius = 1.2 + (1 - progress) * 2.1

    drawGlowDot(ctx, sx, sy, beadRadius, progress < 0.35 ? 'ice' : 'lavender', alpha * 0.68)
  }

  // Draw crisp luminous dashed parabolic arc connecting consecutive active points (ordered by ageMs desc)
  // Find max/min ages cleanly by scanning youngest to oldest using a tiny fixed traversal
  let lastPickedAge = Number.POSITIVE_INFINITY
  for (let step = 0; step < TRAIL_POOL_SIZE; step += 1) {
    let bestIdx = -1
    let bestAge = -1
    for (let i = 0; i < TRAIL_POOL_SIZE; i += 1) {
      const s = fx.trailPool[i]
      if (!s.active) continue
      if (s.ageMs < lastPickedAge && s.ageMs > bestAge) {
        bestAge = s.ageMs
        bestIdx = i
      }
    }
    if (bestIdx === -1) break
    lastPickedAge = bestAge

    const sample = fx.trailPool[bestIdx]
    const sx = sample.x - camera.x
    const sy = sample.y - camera.y
    const progress = clamp(sample.ageMs / TRAIL_LIFETIME_MS, 0, 1)
    const alpha = Math.pow(1 - progress, 1.55)

    if (prevX !== null && prevY !== null) {
      const dist = Math.hypot(sx - prevX, sy - prevY)
      if (dist > 2 && dist < 85) {
        ctx.strokeStyle = `rgba(233, 213, 255, ${(alpha * 0.62).toFixed(3)})`
        ctx.lineWidth = 1.2 + (1 - progress) * 1.8
        ctx.setLineDash([4, 4])
        ctx.beginPath()
        ctx.moveTo(prevX, prevY)
        ctx.lineTo(sx, sy)
        ctx.stroke()
      }
    }

    prevX = sx
    prevY = sy
  }

  ctx.setLineDash([])
  ctx.restore()
}

export function drawPlayer(
  ctx: CanvasRenderingContext2D,
  state: JumpJumpRenderState,
  fx: JumpJumpVisualFX,
  reducedMotion = false
): void {
  const { player, camera, platforms, currentPlatformIndex } = state
  const currentPlatform = platforms[currentPlatformIndex]

  // Apply matching visual sink while grounded/charging on the current platform
  const isSeatedOnCurrent =
    (player.phase === 'grounded' || player.phase === 'charging') && currentPlatform !== undefined
  const visualSink = isSeatedOnCurrent ? fx.getPlatformVisualSink(currentPlatform.id, state) : 0

  const screenX = player.x - camera.x
  const baseY = player.y + player.radius - camera.y + visualSink

  // 1. Luminous purple-white dashed parabolic trail behind pawn
  if (!reducedMotion) {
    drawParabolicTrail(ctx, state, fx)
  }

  // 2. Dynamic height-responsive elliptical contact soft shadow on platform deck
  const shadowSurface = computeContactShadowSurface(state, fx)
  if (shadowSurface) {
    const shadowScreenY = shadowSurface.surfaceY - camera.y
    const heightAbove = Math.max(
      0,
      shadowSurface.surfaceY - (player.y + player.radius + visualSink)
    )
    const heightScale = clamp(1 - heightAbove / 175, 0.26, 1)
    const shadowAlpha = clamp(0.48 * (1 - heightAbove / 195), 0.06, 0.48) * shadowSurface.visibility
    const rx =
      14.5 * heightScale * (player.phase === 'charging' ? 1 + 0.24 * player.chargeRatio : 1)
    const ry = 5.0 * heightScale

    const shadowGrad = ctx.createRadialGradient(
      screenX,
      shadowScreenY,
      1,
      screenX,
      shadowScreenY,
      rx
    )
    shadowGrad.addColorStop(0, `rgba(6, 3, 20, ${shadowAlpha.toFixed(3)})`)
    shadowGrad.addColorStop(0.65, `rgba(12, 6, 34, ${(shadowAlpha * 0.45).toFixed(3)})`)
    shadowGrad.addColorStop(1, 'rgba(12, 6, 34, 0)')

    ctx.save()
    ctx.fillStyle = shadowGrad
    ctx.beginPath()
    ctx.ellipse(screenX, shadowScreenY, rx, ry, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // 3. Compute Squash & Stretch + Pose transforms
  let scaleX = player.squashX
  let scaleY = player.squashY
  if (player.phase === 'charging') {
    // Rich tactile bottom-anchored squash (scaleX = 1 + 0.32p, scaleY = 1 - 0.38p)
    const p = player.chargeRatio
    scaleX = 1 + 0.32 * p
    scaleY = 1 - 0.38 * p
  } else if (player.phase === 'airborne') {
    const stretch = clamp(Math.abs(player.vy) / 28, 0, 0.18)
    scaleY = 1 + stretch
    scaleX = 1 - stretch * 0.58
  }

  const isTipping = player.phase === 'tipping'

  ctx.save()

  if (isTipping) {
    // Pivot tumble cleanly around pawn torso center using physics angle & tippingDirection
    const centerScreenY = baseY - 17
    ctx.translate(screenX, centerScreenY)
    ctx.rotate(player.angle + player.tippingDirection * 0.22)
    ctx.translate(0, 17)
  } else {
    // Bottom-anchored squash & stretch + graceful aerodynamic airborne pitch
    ctx.translate(screenX, baseY)
    if (player.phase === 'airborne') {
      const pitch = reducedMotion
        ? clamp(player.vy * 0.015, -0.12, 0.15)
        : clamp(0.14 + (player.vy / 13) * 0.28, -0.22, 0.36)
      ctx.rotate(pitch)
    }
    ctx.scale(scaleX, scaleY)
  }

  // Soft charge aura glow behind pawn (radialGradient, zero shadowBlur)
  if (player.chargeRatio > 0.02) {
    const auraR = 26 + player.chargeRatio * 14
    const auraGrad = ctx.createRadialGradient(0, -18, 4, 0, -18, auraR)
    auraGrad.addColorStop(
      0,
      `rgba(216, 180, 254, ${(0.22 + player.chargeRatio * 0.28).toFixed(3)})`
    )
    auraGrad.addColorStop(
      0.55,
      `rgba(168, 85, 247, ${(0.12 + player.chargeRatio * 0.18).toFixed(3)})`
    )
    auraGrad.addColorStop(1, 'rgba(168, 85, 247, 0)')
    ctx.fillStyle = auraGrad
    ctx.beginPath()
    ctx.arc(0, -18, auraR, 0, Math.PI * 2)
    ctx.fill()
  }

  // --- Chess Pawn Sculpted 3D Geometry (bottom center at (0, 0)) ---

  // A. Pedestal Base Disc
  const baseGrad = ctx.createLinearGradient(-13, -3, 13, -3)
  if (isTipping) {
    baseGrad.addColorStop(0, '#fecdd3')
    baseGrad.addColorStop(0.5, '#fb7185')
    baseGrad.addColorStop(1, '#881337')
  } else {
    baseGrad.addColorStop(0, '#ddd6fe')
    baseGrad.addColorStop(0.42, '#8b5cf6')
    baseGrad.addColorStop(1, '#3b0764')
  }
  ctx.fillStyle = baseGrad
  ctx.beginPath()
  ctx.ellipse(0, -2.2, 12.6, 4.2, 0, 0, Math.PI * 2)
  ctx.fill()

  // B. Tapered Conical Crystal-Amethyst Body
  const bodyGrad = ctx.createLinearGradient(-12, -12, 12, -10)
  if (isTipping) {
    bodyGrad.addColorStop(0, '#fff1f2')
    bodyGrad.addColorStop(0.35, '#fda4af')
    bodyGrad.addColorStop(0.72, '#e11d48')
    bodyGrad.addColorStop(1, '#4c0519')
  } else {
    bodyGrad.addColorStop(0, '#ffffff')
    bodyGrad.addColorStop(0.28, '#ede9fe')
    bodyGrad.addColorStop(0.62, '#a855f7')
    bodyGrad.addColorStop(1, '#3b1578')
  }

  ctx.fillStyle = bodyGrad
  ctx.beginPath()
  ctx.moveTo(-11.4, -3)
  ctx.bezierCurveTo(-10.2, -10, -7.2, -16, -5.2, -21.5)
  ctx.lineTo(5.2, -21.5)
  ctx.bezierCurveTo(7.2, -16, 10.2, -10, 11.4, -3)
  ctx.quadraticCurveTo(0, 1.2, -11.4, -3)
  ctx.closePath()
  ctx.fill()

  // Crisp cylindrical specular highlight stripe along left flank
  ctx.fillStyle = 'rgba(255, 255, 255, 0.42)'
  ctx.beginPath()
  ctx.moveTo(-7.8, -4.5)
  ctx.bezierCurveTo(-6.8, -10, -4.8, -15.5, -3.5, -20.2)
  ctx.lineTo(-1.3, -20.2)
  ctx.bezierCurveTo(-2.5, -15.2, -4.2, -9.8, -4.9, -4.2)
  ctx.closePath()
  ctx.fill()

  // Subtle contour rim around body
  ctx.strokeStyle = isTipping ? 'rgba(254, 205, 211, 0.7)' : 'rgba(245, 243, 255, 0.45)'
  ctx.lineWidth = 0.9
  ctx.stroke()

  // C. Gilded Decorative Neck Ring Collar
  const collarGrad = ctx.createLinearGradient(-7.5, -22, 7.5, -22)
  collarGrad.addColorStop(0, '#fef9c3')
  collarGrad.addColorStop(0.42, '#fbbf24')
  collarGrad.addColorStop(0.82, '#d97706')
  collarGrad.addColorStop(1, '#78350f')
  ctx.fillStyle = collarGrad
  ctx.beginPath()
  ctx.ellipse(0, -21.8, 7.1, 2.35, 0, 0, Math.PI * 2)
  ctx.fill()

  // D. Spherical 3D Head
  const headY = -30.2
  const headR = 8.9
  const headGrad = ctx.createRadialGradient(-3.1, headY - 3.2, 1.0, 0, headY, headR * 1.12)
  if (isTipping) {
    headGrad.addColorStop(0, '#ffffff')
    headGrad.addColorStop(0.32, '#ffe4e6')
    headGrad.addColorStop(0.7, '#fb7185')
    headGrad.addColorStop(1, '#881337')
  } else {
    headGrad.addColorStop(0, '#ffffff')
    headGrad.addColorStop(0.32, '#f5f3ff')
    headGrad.addColorStop(0.68, '#c084fc')
    headGrad.addColorStop(1, '#4c1d95')
  }

  ctx.fillStyle = headGrad
  ctx.beginPath()
  ctx.arc(0, headY, headR, 0, Math.PI * 2)
  ctx.fill()

  // Subtle violet/gold rim on sphere edge
  ctx.strokeStyle =
    player.chargeRatio > 0.05
      ? `rgba(254, 240, 138, ${(0.35 + player.chargeRatio * 0.55).toFixed(3)})`
      : 'rgba(233, 213, 255, 0.55)'
  ctx.lineWidth = 1
  ctx.stroke()

  // Top-left specular highlight gleam on sphere
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'
  ctx.beginPath()
  ctx.ellipse(-3.1, headY - 3.3, 2.6, 1.55, -0.55, 0, Math.PI * 2)
  ctx.fill()

  // Tiny secondary rim bounce light on bottom-right of head
  ctx.fillStyle = 'rgba(196, 181, 253, 0.45)'
  ctx.beginPath()
  ctx.arc(3.6, headY + 3.4, 1.3, 0, Math.PI * 2)
  ctx.fill()

  ctx.restore()
}

// ---------------------------------------------------------------------------
// Layer 5: Converging Violet-Gold Energy Particles + Base Elliptical
//          Gradient Charge Ring Gauge (Cyan-Violet -> Warm Gold / Rose)
// ---------------------------------------------------------------------------

function resolveChargeColor(chargeRatio: number): string {
  if (chargeRatio < 0.45) return '#38bdf8'
  if (chargeRatio < 0.78) return '#fbbf24'
  return '#f472b6'
}

export function drawChargeIndicator(
  ctx: CanvasRenderingContext2D,
  state: JumpJumpRenderState,
  fx: JumpJumpVisualFX,
  reducedMotion = false
): void {
  const { player, camera, platforms, currentPlatformIndex } = state
  const currentPlatform = platforms[currentPlatformIndex]
  const visualSink =
    currentPlatform && (player.phase === 'charging' || player.phase === 'grounded')
      ? fx.getPlatformVisualSink(currentPlatform.id, state)
      : 0

  const centerX = player.x - camera.x
  const baseY = player.y + player.radius - camera.y + visualSink

  // 1. Inward-converging violet-gold energy particles around pawn base
  if (!reducedMotion) {
    ctx.save()
    for (let i = 0; i < fx.chargePool.length; i += 1) {
      const p = fx.chargePool[i]
      if (!p.active) continue

      const px = centerX + Math.cos(p.angle) * p.radius
      const py = baseY - 2 + Math.sin(p.angle) * p.radius * 0.42

      // Short inward energy streak tail
      const tailRadius = p.radius + 7
      const tx = centerX + Math.cos(p.angle) * tailRadius
      const ty = baseY - 2 + Math.sin(p.angle) * tailRadius * 0.42

      ctx.strokeStyle =
        p.tone === 'gold'
          ? `rgba(254, 240, 138, ${(p.alpha * 0.65).toFixed(3)})`
          : `rgba(216, 180, 254, ${(p.alpha * 0.65).toFixed(3)})`
      ctx.lineWidth = Math.max(1, p.size * 0.72)
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(tx, ty)
      ctx.lineTo(px, py)
      ctx.stroke()

      drawGlowDot(ctx, px, py, p.size, p.tone, p.alpha)
    }
    ctx.restore()
  }

  if (player.phase !== 'charging') return

  // 2. Elegant base-surrounding elliptical gradient charge gauge ring
  const rx = 25
  const ry = 9.8
  const gaugeY = baseY + 0.5
  const ratio = clamp(player.chargeRatio, 0, 1)

  ctx.save()

  // Translucent dark track groove
  ctx.strokeStyle = 'rgba(15, 12, 34, 0.68)'
  ctx.lineWidth = 4.6
  ctx.beginPath()
  ctx.ellipse(centerX, gaugeY, rx, ry, 0, 0, Math.PI * 2)
  ctx.stroke()

  ctx.strokeStyle = 'rgba(233, 213, 255, 0.18)'
  ctx.lineWidth = 2.6
  ctx.beginPath()
  ctx.ellipse(centerX, gaugeY, rx, ry, 0, 0, Math.PI * 2)
  ctx.stroke()

  // Smooth gradient energy sweep (cyan-violet -> warm gold -> rose)
  if (ratio > 0.01) {
    const startAngle = Math.PI * 0.5
    const endAngle = startAngle + Math.PI * 2 * ratio

    const ringGrad = ctx.createLinearGradient(centerX - rx, gaugeY, centerX + rx, gaugeY)
    ringGrad.addColorStop(0, '#38bdf8')
    ringGrad.addColorStop(0.38, '#a855f7')
    ringGrad.addColorStop(0.74, '#fbbf24')
    ringGrad.addColorStop(1, '#f472b6')

    ctx.strokeStyle = ringGrad
    ctx.lineWidth = 3.2
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.ellipse(centerX, gaugeY, rx, ry, 0, startAngle, endAngle)
    ctx.stroke()

    // Glowing active energy tip bead
    const tipX = centerX + Math.cos(endAngle) * rx
    const tipY = gaugeY + Math.sin(endAngle) * ry
    const tipTone: GlowTone = ratio >= 0.78 ? 'rose' : ratio >= 0.45 ? 'gold' : 'violet'
    drawGlowDot(ctx, tipX, tipY, 2.3 + ratio * 0.9, tipTone, 0.95)

    // Subtle specular core on the active tip
    ctx.fillStyle = resolveChargeColor(ratio)
    ctx.beginPath()
    ctx.arc(tipX, tipY, 1.8, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.restore()
}

// ---------------------------------------------------------------------------
// Top-level 5-layer Scene Orchestrator
// ---------------------------------------------------------------------------

export function renderJumpJumpScene(
  ctx: CanvasRenderingContext2D,
  state: JumpJumpRenderState,
  fx: JumpJumpVisualFX,
  reducedMotion = false
): void {
  ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
  drawSceneBackground(ctx, state, fx, reducedMotion)
  drawPlatforms(ctx, state, fx, reducedMotion)
  drawChargeIndicator(ctx, state, fx, reducedMotion)
  drawPlayer(ctx, state, fx, reducedMotion)
  drawLandingFeedbacks(ctx, state, fx, reducedMotion)
}
