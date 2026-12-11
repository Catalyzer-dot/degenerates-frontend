import assert from 'node:assert/strict'
import test from 'node:test'
import {
  BIRD_CENTER_X,
  BIRD_INIT_Y,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  CEILING_MIN_Y,
  DIFFICULTY_TIERS,
  DYING_DURATION_MS,
  GRAVITY,
  GROUND_HEIGHT,
  GROUND_Y,
  HITBOX_R,
  JUMP_IMPULSE,
  MAX_DT_SECONDS,
  MAX_FALL_SPEED,
  PIPE_MARGIN,
  PIPE_WIDTH,
  checkCollision,
  checkGroundCollision,
  checkPipeCollision,
  circleIntersectsRect,
  clampDeltaSeconds,
  createInitialEngineState,
  createNextPipe,
  flapFlappyEngine,
  getDifficultyTier,
  getPipeTopHeightRange,
  isNewHighScore,
  pauseFlappyEngine,
  restartFlappyEngine,
  shouldSpawnPipe,
  stepBirdPhysics,
  stepFlappyEngine,
  togglePauseFlappyEngine,
  type FlappyPipe,
} from '../src/utils/flappyBird.ts'

test('authoritative geometry and physics constants match spec', () => {
  assert.equal(CANVAS_WIDTH, 400)
  assert.equal(CANVAS_HEIGHT, 600)
  assert.equal(GROUND_HEIGHT, 84)
  assert.equal(GROUND_Y, 516)
  assert.equal(GROUND_Y + GROUND_HEIGHT, CANVAS_HEIGHT)
  assert.equal(BIRD_CENTER_X, 96)
  assert.equal(BIRD_INIT_Y, 250)
  assert.equal(HITBOX_R, 11)
  assert.equal(CEILING_MIN_Y, 14)
  assert.equal(GRAVITY, 1280)
  assert.equal(JUMP_IMPULSE, -375)
  assert.equal(MAX_FALL_SPEED, 540)
  assert.equal(PIPE_WIDTH, 64)
  assert.equal(PIPE_MARGIN, 58)
  assert.equal(DYING_DURATION_MS, 350)
  assert.equal(MAX_DT_SECONDS, 0.05)
})

test('4-tier difficulty curve maps exact score boundaries', () => {
  assert.equal(DIFFICULTY_TIERS.length, 4)

  for (const s of [-5, 0, 5, 9]) {
    const tier = getDifficultyTier(s)
    assert.equal(tier.level, 1)
    assert.equal(tier.pipeSpeed, 145)
    assert.equal(tier.pipeGap, 160)
    assert.equal(tier.pipeSpacing, 230)
    assert.equal(tier.maxDeltaY, 130)
  }

  for (const s of [10, 17, 24]) {
    const tier = getDifficultyTier(s)
    assert.equal(tier.level, 2)
    assert.equal(tier.pipeSpeed, 165)
    assert.equal(tier.pipeGap, 146)
    assert.equal(tier.pipeSpacing, 225)
    assert.equal(tier.maxDeltaY, 145)
  }

  for (const s of [25, 38, 49]) {
    const tier = getDifficultyTier(s)
    assert.equal(tier.level, 3)
    assert.equal(tier.pipeSpeed, 185)
    assert.equal(tier.pipeGap, 134)
    assert.equal(tier.pipeSpacing, 225)
    assert.equal(tier.maxDeltaY, 150)
  }

  for (const s of [50, 75, 200]) {
    const tier = getDifficultyTier(s)
    assert.equal(tier.level, 4)
    assert.equal(tier.pipeSpeed, 205)
    assert.equal(tier.pipeGap, 124)
    assert.equal(tier.pipeSpacing, 230)
    assert.equal(tier.maxDeltaY, 150)
  }
})

test('clampDeltaSeconds enforces [0, 0.05] second bounds', () => {
  assert.equal(clampDeltaSeconds(-20), 0)
  assert.equal(clampDeltaSeconds(0), 0)
  assert.equal(clampDeltaSeconds(Number.NaN), 0)
  assert.ok(Math.abs(clampDeltaSeconds(16) - 0.016) < 1e-9)
  assert.equal(clampDeltaSeconds(50), 0.05)
  assert.equal(clampDeltaSeconds(500), 0.05)
})

test('semi-implicit Euler bird integration respects MAX_FALL_SPEED and soft ceiling', () => {
  // Single step integration check
  const initial = { x: BIRD_CENTER_X, y: 200, vy: JUMP_IMPULSE }
  const dt = 0.02
  const after = stepBirdPhysics(initial, dt)
  const expectedVy = JUMP_IMPULSE + GRAVITY * dt
  assert.ok(Math.abs(after.vy - expectedVy) < 1e-9)
  assert.ok(Math.abs(after.y - (200 + expectedVy * dt)) < 1e-9)

  // Terminal fall speed cap
  const fastFall = stepBirdPhysics({ x: BIRD_CENTER_X, y: 100, vy: MAX_FALL_SPEED }, 0.05)
  assert.equal(fastFall.vy, MAX_FALL_SPEED)

  // Soft ceiling clamp: y clamped to CEILING_MIN_Y and upward vy zeroed, never fatal
  const nearTop = stepBirdPhysics({ x: BIRD_CENTER_X, y: 16, vy: JUMP_IMPULSE }, 0.05)
  assert.equal(nearTop.y, CEILING_MIN_Y)
  assert.equal(nearTop.vy, 0)
  assert.equal(checkCollision(nearTop, []), null)
})

test('Circle-vs-Rect collision handles corners, ground line, and -Infinity upper pipe anti-bypass', () => {
  const pipe: FlappyPipe = {
    id: 1,
    x: 100,
    topHeight: 150,
    gap: 160, // lower pipe starts at y = 310
    passed: false,
  }

  // Safely centered inside gap
  assert.equal(checkPipeCollision({ x: 132, y: 230, vy: 0 }, pipe), false)

  // Corner forgiveness: AABB of radius 11 would hit (100, 150) from (91, 159),
  // but Euclidean distance is sqrt(9^2 + 9^2) = 12.73 > 11 => forgiving miss!
  assert.equal(checkPipeCollision({ x: 91, y: 159, vy: 0 }, pipe), false)

  // Genuine circle contact at corner: sqrt(7^2 + 7^2) = 9.90 <= 11 => hit
  assert.equal(checkPipeCollision({ x: 93, y: 157, vy: 0 }, pipe), true)

  // Lower pipe contact
  assert.equal(checkPipeCollision({ x: 132, y: 310 - HITBOX_R - 1, vy: 0 }, pipe), false)
  assert.equal(checkPipeCollision({ x: 132, y: 310 - HITBOX_R, vy: 0 }, pipe), true)

  // Upper pipe extends to -Infinity: bird at soft ceiling (y = 14) or even y = -200 cannot bypass
  assert.equal(checkPipeCollision({ x: 120, y: CEILING_MIN_Y, vy: 0 }, pipe), true)
  assert.equal(checkPipeCollision({ x: 120, y: -200, vy: 0 }, pipe), true)

  // Ground collision strictly anchored at GROUND_Y = 516
  assert.equal(
    checkGroundCollision({ x: BIRD_CENTER_X, y: GROUND_Y - HITBOX_R - 0.1, vy: 0 }),
    false
  )
  assert.equal(checkGroundCollision({ x: BIRD_CENTER_X, y: GROUND_Y - HITBOX_R, vy: 0 }), true)
  assert.equal(checkCollision({ x: BIRD_CENTER_X, y: GROUND_Y - HITBOX_R, vy: 0 }, []), 'ground')

  // Direct circleIntersectsRect sanity check
  assert.equal(circleIntersectsRect(10, 10, 5, { left: 15, top: 10, right: 30, bottom: 20 }), true)
  assert.equal(
    circleIntersectsRect(10, 10, 5, { left: 15.1, top: 10, right: 30, bottom: 20 }),
    false
  )
})

test('pipe generator respects [58, GROUND_Y - gap - 58] and adjacent maxDeltaY intersection', () => {
  for (const tier of DIFFICULTY_TIERS) {
    const minAllowed = PIPE_MARGIN
    const maxAllowed = GROUND_Y - tier.pipeGap - PIPE_MARGIN

    // First pipe with no previous height
    const fullRange = getPipeTopHeightRange(tier.pipeGap, null, tier.maxDeltaY)
    assert.equal(fullRange.min, minAllowed)
    assert.equal(fullRange.max, maxAllowed)

    // Generate 100 consecutive pipes with extreme alternating rolls (0 and 1)
    let prevTop: number | null = null
    for (let i = 0; i < 100; i += 1) {
      const pipe = createNextPipe({
        id: i + 1,
        x: CANVAS_WIDTH,
        tier,
        prevTopHeight: prevTop,
        rng: () => (i % 2 === 0 ? 0 : 1),
      })

      assert.ok(pipe.topHeight >= minAllowed, `topHeight ${pipe.topHeight} < ${minAllowed}`)
      assert.ok(pipe.topHeight <= maxAllowed, `topHeight ${pipe.topHeight} > ${maxAllowed}`)
      assert.ok(
        pipe.topHeight + pipe.gap <= GROUND_Y - PIPE_MARGIN,
        `gap bottom ${pipe.topHeight + pipe.gap} exceeds GROUND_Y - PIPE_MARGIN`
      )

      if (prevTop !== null) {
        const delta = Math.abs(pipe.topHeight - prevTop)
        assert.ok(
          delta <= tier.maxDeltaY + 1e-9,
          `tier ${tier.level} adjacent delta ${delta} exceeded maxDeltaY ${tier.maxDeltaY}`
        )
      }
      prevTop = pipe.topHeight
    }
  }
})

test('cross-refresh-rate consistency (60Hz vs 144Hz vs 240Hz) for flight arc and distance-driven pipe spawning', () => {
  function simulateRun(hz: number) {
    const dt = 1 / hz
    let engine = flapFlappyEngine(createInitialEngineState(0))
    const totalDurationSec = 4.0
    const totalSteps = Math.round(totalDurationSec * hz)
    // Deterministic periodic flaps every 0.45s so the bird stays alive across the test window
    const flapIntervalSteps = Math.round(0.45 * hz)

    let firstJumpApexY = Number.POSITIVE_INFINITY
    let simTime = 0

    for (let step = 1; step <= totalSteps; step += 1) {
      simTime += dt
      const res = stepFlappyEngine(engine, dt, () => 0.5)
      engine = res.state
      // Keep bird safely inside mid-gap during pipe-density measurement
      if (simTime <= 0.45) {
        firstJumpApexY = Math.min(firstJumpApexY, engine.bird.y)
      }
      if (step % flapIntervalSteps === 0 && engine.state === 'playing') {
        // Place bird safely in the lower half of the mid-gap [178, 338] before flap
        // so the jump apex (~235) stays cleanly inside [189, 327] across the 4s window
        engine = {
          ...engine,
          bird: { ...engine.bird, y: 290 },
        }
        engine = flapFlappyEngine(engine)
      }
    }

    assert.equal(engine.state, 'playing')

    return {
      firstJumpApexY,
      groundOffset: engine.groundOffset,
      pipeCount: engine.pipes.length,
      pipeXs: engine.pipes.map((p) => p.x),
      nextPipeId: engine.nextPipeId,
      score: engine.score,
    }
  }

  const run60 = simulateRun(60)
  const run144 = simulateRun(144)
  const run240 = simulateRun(240)

  // First jump apex height agrees within ~3px across 60Hz, 144Hz, and 240Hz (semi-implicit Euler O(dt))
  assert.ok(
    Math.abs(run60.firstJumpApexY - run144.firstJumpApexY) < 4,
    `60Hz apex ${run60.firstJumpApexY} vs 144Hz apex ${run144.firstJumpApexY}`
  )
  assert.ok(
    Math.abs(run144.firstJumpApexY - run240.firstJumpApexY) < 2,
    `144Hz apex ${run144.firstJumpApexY} vs 240Hz apex ${run240.firstJumpApexY}`
  )

  // Ground scroll distance matches across refresh rates
  assert.ok(Math.abs(run60.groundOffset - run144.groundOffset) < 1e-6)
  assert.ok(Math.abs(run144.groundOffset - run240.groundOffset) < 1e-6)

  // Distance-driven pipe spawning and scoring produce identical results across 60Hz / 144Hz / 240Hz
  assert.equal(run60.nextPipeId, run144.nextPipeId)
  assert.equal(run144.nextPipeId, run240.nextPipeId)
  assert.equal(run60.pipeCount, run240.pipeCount)
  assert.ok(run60.score > 0)
  assert.equal(run60.score, run144.score)
  assert.equal(run144.score, run240.score)

  for (let i = 1; i < run60.pipeXs.length; i += 1) {
    assert.ok(
      Math.abs(run60.pipeXs[i] - run60.pipeXs[i - 1] - DIFFICULTY_TIERS[0].pipeSpacing) < 1e-6
    )
  }
  for (let i = 0; i < run60.pipeXs.length; i += 1) {
    assert.ok(Math.abs(run60.pipeXs[i] - run240.pipeXs[i]) < 3)
  }
})

test('shouldSpawnPipe triggers when empty or rightmost pipe passes CANVAS_WIDTH - spacing', () => {
  assert.equal(shouldSpawnPipe([], 230), true)
  assert.equal(
    shouldSpawnPipe([{ id: 1, x: 171, topHeight: 150, gap: 160, passed: false }], 230),
    false
  )
  assert.equal(
    shouldSpawnPipe([{ id: 1, x: 170, topHeight: 150, gap: 160, passed: false }], 230),
    true
  )
})

test('isNewHighScore strictly requires score > previousBestScore and score > 0', () => {
  assert.equal(isNewHighScore(0, 0), false)
  assert.equal(isNewHighScore(1, 0), true)
  assert.equal(isNewHighScore(10, 10), false) // tie is NOT a new record
  assert.equal(isNewHighScore(9, 10), false)
  assert.equal(isNewHighScore(11, 10), true)
})

test('state transitions cover ready -> playing -> paused -> playing -> dying (350ms) -> over -> ready', () => {
  // Initial ready state with prior bestScore = 1
  let engine = createInitialEngineState(1)
  assert.equal(engine.state, 'ready')
  assert.equal(engine.bestScore, 1)
  assert.equal(engine.preRunBestScore, 1)
  assert.equal(engine.isNewRecord, false)

  // First flap immediately starts playing with JUMP_IMPULSE
  engine = flapFlappyEngine(engine)
  assert.equal(engine.state, 'playing')
  assert.equal(engine.bird.vy, JUMP_IMPULSE)

  // Pause and resume
  engine = pauseFlappyEngine(engine)
  assert.equal(engine.state, 'paused')
  const frozenBirdY = engine.bird.y
  const pausedStep = stepFlappyEngine(engine, 0.05)
  assert.equal(pausedStep.state.bird.y, frozenBirdY)
  assert.equal(flapFlappyEngine(engine).state, 'paused')

  engine = togglePauseFlappyEngine(engine)
  assert.equal(engine.state, 'playing')

  // Simulate passing 1 pipe (ties preRunBestScore = 1 => isNewRecord stays false)
  engine = {
    ...engine,
    bird: { x: BIRD_CENTER_X, y: 230, vy: 0 },
    pipes: [{ id: 1, x: BIRD_CENTER_X - PIPE_WIDTH + 1, topHeight: 150, gap: 160, passed: false }],
  }
  const tieStep = stepFlappyEngine(engine, 0.02, () => 0.5)
  engine = tieStep.state
  assert.equal(tieStep.scored, true)
  assert.equal(engine.score, 1)
  assert.equal(engine.bestScore, 1)
  assert.equal(engine.isNewRecord, false)

  // Simulate passing 2nd pipe (exceeds preRunBestScore = 1 => isNewRecord becomes true)
  engine = {
    ...engine,
    bird: { x: BIRD_CENTER_X, y: 230, vy: 0 },
    pipes: [
      { id: 2, x: BIRD_CENTER_X - PIPE_WIDTH + 1, topHeight: 150, gap: 160, passed: false },
      ...engine.pipes,
    ],
  }
  const recordStep = stepFlappyEngine(engine, 0.02, () => 0.5)
  engine = recordStep.state
  assert.equal(engine.score, 2)
  assert.equal(engine.bestScore, 2)
  assert.equal(engine.isNewRecord, true)

  // Force collision into pipe -> enters 350ms 'dying' state
  const impactPipe: FlappyPipe = {
    id: 99,
    x: BIRD_CENTER_X - 10,
    topHeight: 260,
    gap: 140,
    passed: false,
  }
  engine = {
    ...engine,
    bird: { x: BIRD_CENTER_X, y: 200, vy: -100 },
    pipes: [impactPipe],
  }
  const hitRes = stepFlappyEngine(engine, 0.016, () => 0.5)
  engine = hitRes.state
  assert.equal(hitRes.collided, 'pipe')
  assert.equal(engine.state, 'dying')
  assert.equal(engine.dyingElapsedMs, 0)

  // Flap is ignored during 'dying'
  assert.equal(flapFlappyEngine(engine).state, 'dying')

  // During 'dying', pipes freeze while bird falls under gravity toward GROUND_Y
  const pipeXAtImpact = engine.pipes[0].x
  const groundAtImpact = engine.groundOffset
  const birdYAtImpact = engine.bird.y

  for (let i = 0; i < 6; i += 1) {
    // 6 * 50ms = 300ms < 350ms
    const dyingStep = stepFlappyEngine(engine, 0.05)
    engine = dyingStep.state
    assert.equal(engine.state, 'dying')
    assert.equal(dyingStep.transitionedToOver, false)
  }
  assert.equal(engine.pipes[0].x, pipeXAtImpact)
  assert.equal(engine.groundOffset, groundAtImpact)
  assert.ok(engine.bird.y > birdYAtImpact)
  assert.ok(engine.bird.y <= GROUND_Y - HITBOX_R)

  // Final 50ms completes 350ms -> transitions to 'over'
  const overStep = stepFlappyEngine(engine, 0.05)
  engine = overStep.state
  assert.equal(overStep.transitionedToOver, true)
  assert.equal(engine.state, 'over')
  assert.equal(engine.isNewRecord, true)

  // Restart returns cleanly to 'ready' with updated bestScore = 2 and isNewRecord = false
  engine = restartFlappyEngine(engine)
  assert.equal(engine.state, 'ready')
  assert.equal(engine.score, 0)
  assert.equal(engine.bestScore, 2)
  assert.equal(engine.preRunBestScore, 2)
  assert.equal(engine.isNewRecord, false)
  assert.equal(engine.pipes.length, 0)
})
