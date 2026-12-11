import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  DYING_DURATION_MS,
  GROUND_HEIGHT,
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
 * so the follow-up art pass can enhance each layer independently without touching physics.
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

/**
 * Layer 1: Sky & backdrop (strictly fills y = 0..GROUND_Y).
 */
export function drawBackground(ctx: CanvasRenderingContext2D, render: FlappyRenderState): void {
  const skyGradient = ctx.createLinearGradient(0, 0, 0, GROUND_Y)
  skyGradient.addColorStop(0, '#1e3a5f')
  skyGradient.addColorStop(0.55, '#3b82b6')
  skyGradient.addColorStop(1, '#7dd3fc')
  ctx.fillStyle = skyGradient
  ctx.fillRect(0, 0, CANVAS_WIDTH, GROUND_Y)

  // Subtle parallax cloud silhouettes anchored above GROUND_Y
  const cloudDrift = (render.groundOffset * 0.2) % (CANVAS_WIDTH + 120)
  ctx.save()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)'
  const clouds = [
    { baseX: 70, y: 112, r: 22 },
    { baseX: 235, y: 162, r: 28 },
    { baseX: 390, y: 94, r: 19 },
  ]
  for (const cloud of clouds) {
    let x = cloud.baseX - cloudDrift
    if (x < -80) x += CANVAS_WIDTH + 120
    ctx.beginPath()
    ctx.arc(x, cloud.y, cloud.r, 0, Math.PI * 2)
    ctx.arc(x + cloud.r * 0.85, cloud.y + 4, cloud.r * 0.78, 0, Math.PI * 2)
    ctx.arc(x - cloud.r * 0.8, cloud.y + 6, cloud.r * 0.72, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

/**
 * Layer 2: Upper & lower pipes (lower pipes strictly terminate at GROUND_Y).
 */
export function drawPipes(ctx: CanvasRenderingContext2D, render: FlappyRenderState): void {
  const capHeight = 22
  const capOverhang = 4

  ctx.save()
  for (const pipe of render.pipes) {
    const bottomY = pipe.topHeight + pipe.gap
    const bottomHeight = Math.max(0, GROUND_Y - bottomY)

    // Upper pipe body
    ctx.fillStyle = '#22c55e'
    ctx.strokeStyle = '#14532d'
    ctx.lineWidth = 2.5

    if (pipe.topHeight > 0) {
      ctx.fillRect(pipe.x, 0, PIPE_WIDTH, pipe.topHeight)
      ctx.strokeRect(pipe.x, -2, PIPE_WIDTH, pipe.topHeight + 2)

      // Upper pipe lip
      const topCapY = Math.max(0, pipe.topHeight - capHeight)
      const topCapH = Math.min(capHeight, pipe.topHeight)
      ctx.fillStyle = '#4ade80'
      ctx.fillRect(pipe.x - capOverhang, topCapY, PIPE_WIDTH + capOverhang * 2, topCapH)
      ctx.strokeRect(pipe.x - capOverhang, topCapY, PIPE_WIDTH + capOverhang * 2, topCapH)
    }

    // Lower pipe body (clamped strictly to GROUND_Y)
    if (bottomHeight > 0) {
      ctx.fillStyle = '#22c55e'
      ctx.fillRect(pipe.x, bottomY, PIPE_WIDTH, bottomHeight)
      ctx.strokeRect(pipe.x, bottomY, PIPE_WIDTH, bottomHeight)

      // Lower pipe lip
      const bottomCapH = Math.min(capHeight, bottomHeight)
      ctx.fillStyle = '#4ade80'
      ctx.fillRect(pipe.x - capOverhang, bottomY, PIPE_WIDTH + capOverhang * 2, bottomCapH)
      ctx.strokeRect(pipe.x - capOverhang, bottomY, PIPE_WIDTH + capOverhang * 2, bottomCapH)
    }
  }
  ctx.restore()
}

/**
 * Layer 3: Ground layer strictly anchored to y = GROUND_Y..CANVAS_HEIGHT (516..600),
 * scrolling in sync with groundOffset.
 */
export function drawGround(ctx: CanvasRenderingContext2D, render: FlappyRenderState): void {
  const turfHeight = 16
  const stripeSpacing = 24
  const scrollShift = render.groundOffset % stripeSpacing

  ctx.save()

  // Soil base
  const soilGradient = ctx.createLinearGradient(0, GROUND_Y + turfHeight, 0, CANVAS_HEIGHT)
  soilGradient.addColorStop(0, '#c29b61')
  soilGradient.addColorStop(1, '#8c6239')
  ctx.fillStyle = soilGradient
  ctx.fillRect(0, GROUND_Y + turfHeight, CANVAS_WIDTH, GROUND_HEIGHT - turfHeight)

  // Turf band
  ctx.fillStyle = '#65a30d'
  ctx.fillRect(0, GROUND_Y, CANVAS_WIDTH, turfHeight)

  // Scrolling diagonal stripes along the turf band
  ctx.beginPath()
  ctx.rect(0, GROUND_Y, CANVAS_WIDTH, turfHeight)
  ctx.clip()

  ctx.fillStyle = '#84cc16'
  for (let x = -stripeSpacing - scrollShift; x < CANVAS_WIDTH + stripeSpacing; x += stripeSpacing) {
    ctx.beginPath()
    ctx.moveTo(x, GROUND_Y + turfHeight)
    ctx.lineTo(x + 10, GROUND_Y)
    ctx.lineTo(x + 20, GROUND_Y)
    ctx.lineTo(x + 10, GROUND_Y + turfHeight)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()

  // Crisp authoritative ground collision border at y = GROUND_Y
  ctx.save()
  ctx.fillStyle = '#365314'
  ctx.fillRect(0, GROUND_Y, CANVAS_WIDTH, 2)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)'
  ctx.fillRect(0, GROUND_Y + turfHeight, CANVAS_WIDTH, 2)
  ctx.restore()
}

/**
 * Layer 4: Bird sprite with pitch driven by bird.vy and idle bobbing in 'ready'.
 */
export function drawBird(ctx: CanvasRenderingContext2D, render: FlappyRenderState): void {
  const { bird, state, elapsedTimeMs, dyingElapsedMs } = render
  const idleBob = state === 'ready' ? Math.sin(elapsedTimeMs / 180) * 5 : 0
  const centerX = bird.x
  const centerY = bird.y + idleBob

  // Smooth pitch mapping: nose up on jump, nose down on dive
  let angle = 0
  if (state === 'dying' || state === 'over') {
    angle = Math.min(Math.PI / 2, Math.max(0.35, (bird.vy / MAX_FALL_SPEED) * (Math.PI / 2)))
  } else if (state === 'playing' || state === 'paused') {
    if (bird.vy < 0) {
      angle = (bird.vy / Math.abs(JUMP_IMPULSE)) * 0.42
    } else {
      angle = Math.min(Math.PI * 0.42, (bird.vy / MAX_FALL_SPEED) * (Math.PI * 0.45))
    }
  }

  ctx.save()
  ctx.translate(centerX, centerY)
  ctx.rotate(angle)

  // Subtle impact flash pulse on first half of dying window
  const impactFlash =
    state === 'dying' && dyingElapsedMs < DYING_DURATION_MS * 0.45
      ? 1 - dyingElapsedMs / (DYING_DURATION_MS * 0.45)
      : 0

  // Body (visual radius ~15x12 slightly larger than HITBOX_R = 11 for forgiving feel)
  ctx.fillStyle = impactFlash > 0.35 ? '#fef08a' : '#fbbf24'
  ctx.strokeStyle = '#b45309'
  ctx.lineWidth = 2.2
  ctx.beginPath()
  ctx.ellipse(0, 0, 15, 12, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Belly highlight
  ctx.fillStyle = '#fde68a'
  ctx.beginPath()
  ctx.ellipse(-2, 4, 8.5, 5, 0, 0, Math.PI * 2)
  ctx.fill()

  // Wing flap angle responds to bird.vy
  const wingTilt = state === 'playing' && bird.vy < -60 ? -0.55 : -0.15
  ctx.fillStyle = '#f59e0b'
  ctx.beginPath()
  ctx.ellipse(-3, 2, 7.5, 4.5, wingTilt, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Eye
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(6, -3.5, 4.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#78350f'
  ctx.lineWidth = 1.2
  ctx.stroke()

  ctx.fillStyle = '#0f172a'
  ctx.beginPath()
  ctx.arc(7.3, -3.5, 2, 0, Math.PI * 2)
  ctx.fill()

  // Beak
  ctx.fillStyle = '#f97316'
  ctx.strokeStyle = '#c2410c'
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.moveTo(12, -1)
  ctx.lineTo(20, 1.5)
  ctx.lineTo(12, 4.5)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  ctx.restore()
}

/**
 * Layer 5: In-canvas HUD (live score counter during active/paused/dying states).
 */
export function drawHud(ctx: CanvasRenderingContext2D, render: FlappyRenderState): void {
  if (render.state !== 'playing' && render.state !== 'paused' && render.state !== 'dying') {
    return
  }

  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '800 44px system-ui, -apple-system, BlinkMacSystemFont, sans-serif'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 6
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)'
  ctx.fillStyle = '#ffffff'

  const scoreText = String(render.score)
  ctx.strokeText(scoreText, CANVAS_WIDTH / 2, 58)
  ctx.fillText(scoreText, CANVAS_WIDTH / 2, 58)

  if (render.tier.level > 1) {
    ctx.font = '600 11px system-ui, -apple-system, BlinkMacSystemFont, sans-serif'
    const badgeText = `Lv.${render.tier.level} ${render.tier.label}`
    const badgeWidth = 74
    const badgeHeight = 20
    const badgeX = (CANVAS_WIDTH - badgeWidth) / 2
    const badgeY = 86

    ctx.fillStyle = 'rgba(15, 23, 42, 0.48)'
    ctx.beginPath()
    ctx.roundRect(badgeX, badgeY, badgeWidth, badgeHeight, 10)
    ctx.fill()

    ctx.fillStyle = '#e0f2fe'
    ctx.fillText(badgeText, CANVAS_WIDTH / 2, badgeY + badgeHeight / 2 + 0.5)
  }

  ctx.restore()
}

/**
 * Full scene composite orchestrating the 5 modular layers in draw order.
 */
export function renderFlappyScene(
  ctx: CanvasRenderingContext2D,
  engine: FlappyEngineState
): FlappyRenderState {
  const render = createRenderState(engine)
  ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
  drawBackground(ctx, render)
  drawPipes(ctx, render)
  drawGround(ctx, render)
  drawBird(ctx, render)
  drawHud(ctx, render)
  return render
}
