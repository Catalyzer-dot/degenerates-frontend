import assert from 'node:assert/strict'
import test from 'node:test'
import {
  AHEAD_PLATFORM_COUNT,
  BEHIND_PLATFORM_COUNT,
  CAMERA_ANCHOR_X,
  CAMERA_ANCHOR_Y,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  FALL_DEATH_OFFSET_Y,
  FIXED_STEP_MS,
  LANDING_SUPPORT_PAD,
  MAX_CATCHUP_STEPS,
  MAX_CHARGE_MS,
  MIN_JUMP_FORCE,
  PLAYER_RADIUS,
  TIPPING_OUTER_PAD,
  JumpJumpEngine,
  computeBullseyeScore,
  computeCameraSmoothFactor,
  computeJumpForce,
  createPlatformFromCenter,
  generateNextPlatform,
  getBullseyeRadius,
  getCenterDxRange,
  getPlatformWidthRange,
  simulateBallisticJump,
  type JumpPlatform,
} from '../src/components/MiniGames/jumpJumpEngine.ts'

function createSeededRng(initialSeed = 42): () => number {
  let seed = initialSeed >>> 0
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0
    return seed / 0x100000000
  }
}

function makeFixedPlatforms(): JumpPlatform[] {
  const p0 = createPlatformFromCenter(1, 115, 450, 92)
  const p1 = createPlatformFromCenter(2, 265, 390, 84) // centerDx = 150, dy = -60
  const p2 = createPlatformFromCenter(3, 405, 330, 80) // centerDx = 140, dy = -60 (290 from p0, dy = -120)
  const p3 = createPlatformFromCenter(4, 555, 270, 76)
  const p4 = createPlatformFromCenter(5, 705, 210, 76)
  const p5 = createPlatformFromCenter(6, 855, 150, 76)
  const p6 = createPlatformFromCenter(7, 1005, 90, 76)
  return [p0, p1, p2, p3, p4, p5, p6]
}

test('[S0-1] Fixed-step accumulator produces identical charge and landing trajectory at 30/60/120/144/240Hz', () => {
  const refreshRates = [30, 60, 120, 144, 240]
  const results: Array<{ hz: number; landX: number; landY: number; score: number }> = []

  for (const hz of refreshRates) {
    const dt = 1000 / hz
    const engine = new JumpJumpEngine({
      rng: createSeededRng(100),
      initialPlatforms: makeFixedPlatforms(),
    })

    assert.equal(engine.startCharge(), true)
    // Charge for exactly 500ms across integer frame counts (for 30/60/120/144/240Hz)
    let elapsed = 0
    while (elapsed + 1e-6 < 500) {
      const stepDt = Math.min(dt, 500 - elapsed)
      engine.step(stepDt)
      elapsed += stepDt
    }

    const chargedState = engine.getRenderState()
    assert.ok(
      Math.abs(chargedState.player.chargeMs - 500) < 0.01,
      `Expected ~500ms charge at ${hz}Hz, got ${chargedState.player.chargeMs}`
    )

    assert.equal(engine.releaseCharge(), true)

    // Step for 2.2 seconds at the target refresh rate until grounded
    let flightMs = 0
    while (flightMs < 2200 && engine.getRenderState().player.phase === 'airborne') {
      engine.step(dt)
      flightMs += dt
    }

    const landed = engine.getRenderState()
    assert.equal(landed.player.phase, 'grounded', `Player should land at ${hz}Hz`)
    assert.equal(landed.currentPlatformIndex, 1, `Player should land on platform 1 at ${hz}Hz`)

    results.push({
      hz,
      landX: landed.player.x,
      landY: landed.player.y,
      score: landed.score,
    })

    engine.disposePhysics()
  }

  const baseline = results[1] // 60Hz baseline
  for (const r of results) {
    assert.ok(
      Math.abs(r.landX - baseline.landX) < 1e-6,
      `Mismatch landX at ${r.hz}Hz: ${r.landX} vs 60Hz ${baseline.landX}`
    )
    assert.ok(
      Math.abs(r.landY - baseline.landY) < 1e-6,
      `Mismatch landY at ${r.hz}Hz: ${r.landY} vs 60Hz ${baseline.landY}`
    )
    assert.equal(r.score, baseline.score)
  }
})

test('[S0-1] Frame delta clamp (50ms) and catch-up cap (5 steps) prevent spiral of death', () => {
  const engine = new JumpJumpEngine({
    rng: createSeededRng(7),
    initialPlatforms: makeFixedPlatforms(),
  })

  engine.startCharge()
  // Even with a giant 500ms lag spike, charge advances by at most MAX_FRAME_DT_MS (50ms)
  engine.step(500)
  assert.equal(engine.getRenderState().player.chargeMs, 50)

  engine.releaseCharge()
  const res = engine.step(500)
  // 50ms clamp yields 2~3 fixed 16.667ms steps (strictly <= MAX_CATCHUP_STEPS = 5)
  assert.ok(res.substepsExecuted >= 2 && res.substepsExecuted <= 3)
  assert.ok(res.substepsExecuted <= MAX_CATCHUP_STEPS)
  engine.disposePhysics()
})

test('[S0-2] Minimum tap lands safely back on starting platform with +0 score and preserved combo', () => {
  const engine = new JumpJumpEngine({
    rng: createSeededRng(11),
    initialPlatforms: makeFixedPlatforms(),
  })

  // First, build a 1x bullseye combo by landing directly on platform 1's center (dx=150, dy=-60)
  // Find charge ratio that hits dx=150 at dy=-60
  let targetChargeRatio = 0.5
  let bestErr = Number.POSITIVE_INFINITY
  for (let i = 0; i <= 200; i += 1) {
    const p = i / 200
    const sim = simulateBallisticJump(p, -60)
    if (sim.reached && sim.landingX !== null) {
      const err = Math.abs(sim.landingX - 150)
      if (err < bestErr) {
        bestErr = err
        targetChargeRatio = p
      }
    }
  }

  engine.startCharge()
  let charged = 0
  const targetMs = targetChargeRatio * MAX_CHARGE_MS
  while (charged < targetMs) {
    const step = Math.min(20, targetMs - charged)
    engine.step(step)
    charged += step
  }
  engine.releaseCharge()
  for (let i = 0; i < 200 && engine.getRenderState().player.phase === 'airborne'; i += 1) {
    engine.step(FIXED_STEP_MS)
  }

  const afterBullseye = engine.getRenderState()
  assert.equal(afterBullseye.currentPlatformIndex, 1)
  assert.equal(afterBullseye.combo, 1)
  assert.equal(afterBullseye.score, 2)
  assert.equal(afterBullseye.lastLandingEvent?.bullseyeHit, true)

  // Move player to left half of platform 1 so a zero-ms tap lands safely back on platform 1
  const p1 = afterBullseye.platforms[1]
  engine.setPlayerPositionOnCurrentPlatform(p1.x + 12)

  engine.startCharge()
  engine.releaseCharge() // p = 0 minimum tap
  for (let i = 0; i < 120 && engine.getRenderState().player.phase === 'airborne'; i += 1) {
    engine.step(FIXED_STEP_MS)
  }

  const afterSelfLand = engine.getRenderState()
  assert.equal(afterSelfLand.isGameOver, false, 'Minimum tap back onto same platform must not die')
  assert.equal(afterSelfLand.player.phase, 'grounded')
  assert.equal(afterSelfLand.currentPlatformIndex, 1)
  assert.equal(afterSelfLand.score, 2, 'Same-platform landing awards +0 score')
  assert.equal(afterSelfLand.combo, 1, 'Same-platform landing preserves existing combo')
  assert.equal(afterSelfLand.lastLandingEvent?.kind, 'same-platform')

  engine.disposePhysics()
})

test('[S0-2] Outer tipping edge band triggers outward slip/tumble and falls to game over without hovering', () => {
  const p0 = createPlatformFromCenter(1, 115, 450, 92)
  // Place p1 so that a calibrated jump lands precisely in p1's left tipping band:
  // [p1.x - TIPPING_OUTER_PAD, p1.x - LANDING_SUPPORT_PAD)
  const sim = simulateBallisticJump(0.45, -50)
  assert.equal(sim.reached, true)
  assert.ok(sim.landingX !== null)

  const crossX = p0.centerX + sim.landingX
  // Put p1.x such that crossX is 10px left of p1.x (inside [-20, -4) tipping band)
  const p1Left = crossX + 10
  const p1Width = 80
  const p1 = createPlatformFromCenter(2, p1Left + p1Width / 2, 400, p1Width)
  assert.ok(crossX >= p1.x - TIPPING_OUTER_PAD && crossX < p1.x - LANDING_SUPPORT_PAD)

  const engine = new JumpJumpEngine({
    rng: createSeededRng(3),
    initialPlatforms: [p0, p1],
  })

  engine.startCharge()
  const chargeTarget = 0.45 * MAX_CHARGE_MS
  let charged = 0
  while (charged < chargeTarget) {
    const step = Math.min(20, chargeTarget - charged)
    engine.step(step)
    charged += step
  }
  engine.releaseCharge()

  let sawTipping = false
  for (let i = 0; i < 300; i += 1) {
    engine.step(FIXED_STEP_MS)
    const state = engine.getRenderState()
    if (state.player.phase === 'tipping') {
      sawTipping = true
      assert.equal(state.player.tippingDirection, -1)
    }
    if (state.isGameOver) {
      break
    }
  }

  const finalState = engine.getRenderState()
  assert.equal(sawTipping, true, 'Grazing outer platform edge must enter tipping state')
  assert.equal(finalState.isGameOver, true, 'Tipping off edge must lead to game over, never hover')
  assert.equal(finalState.player.phase, 'fallen')
  assert.ok(finalState.player.y > p0.y + FALL_DEATH_OFFSET_Y)

  engine.disposePhysics()
})

test('[S0-3] Calibrated matter-js@^0.20.0 full-charge reach (308~315px) and 0% worst-case deadlock', () => {
  const fullDy90 = simulateBallisticJump(1.0, -90)
  const fullDy40 = simulateBallisticJump(1.0, -40)
  const fullDy0 = simulateBallisticJump(1.0, 0)

  assert.equal(fullDy90.reached, true)
  assert.equal(fullDy40.reached, true)
  assert.equal(fullDy0.reached, true)
  assert.ok(fullDy90.landingX !== null && fullDy90.landingX >= 307 && fullDy90.landingX <= 316)
  assert.ok(fullDy40.landingX !== null && fullDy40.landingX >= 310 && fullDy40.landingX <= 318)

  // Worst case: standing at leftmost edge of widest (100px) platform (-50 from center),
  // jumping to max-span platform (centerDx = 220, dy = -90, width = 74 at high score)
  const distToBullseye = 50 + 220 // 270 px
  const distToHighScoreRightEdge = 50 + 220 + 74 / 2 // 307 px
  assert.ok(
    fullDy90.landingX >= distToBullseye,
    `Full-charge range (${fullDy90.landingX}) must cover bullseye (${distToBullseye})`
  )
  assert.ok(
    fullDy90.landingX >= distToHighScoreRightEdge,
    `Full-charge range (${fullDy90.landingX}) must cover right edge (${distToHighScoreRightEdge})`
  )

  // Nearest-platform reachability from rightmost edge of 100px platform (+50) to
  // nearest narrow platform (centerDx = 110, width = 50 => [85, 135], dy = -40)
  const shortJump = simulateBallisticJump(0.1, -40)
  assert.equal(shortJump.reached, true)
  assert.ok(shortJump.landingX !== null)
  const landFromRightEdge = 50 + shortJump.landingX
  assert.ok(
    landFromRightEdge >= 85 && landFromRightEdge <= 135,
    `Short jump from right edge (${landFromRightEdge}) should land on nearest platform [85, 135]`
  )

  // Monte Carlo 0% deadlock check across 300 generated pairs at all score tiers and stand positions
  const rng = createSeededRng(2026)
  const scoreTiers = [0, 8, 15, 28, 40, 65]
  const sampleCharges = Array.from({ length: 41 }, (_, i) => i / 40)

  let totalCases = 0
  let deadlocks = 0

  for (const score of scoreTiers) {
    let prev = createPlatformFromCenter(1, 0, 0, getPlatformWidthRange(score).max)
    for (let step = 0; step < 50; step += 1) {
      const next = generateNextPlatform(prev, step + 2, score, rng)
      const dy = next.y - prev.y
      const standOffsets = [-prev.width / 2, 0, prev.width / 2]

      for (const offset of standOffsets) {
        totalCases += 1
        const startX = prev.centerX + offset
        let reachable = false
        for (const p of sampleCharges) {
          const sim = simulateBallisticJump(p, dy)
          if (sim.reached && sim.landingX !== null) {
            const landX = startX + sim.landingX
            if (
              landX >= next.x - LANDING_SUPPORT_PAD &&
              landX <= next.x + next.width + LANDING_SUPPORT_PAD
            ) {
              reachable = true
              break
            }
          }
        }
        if (!reachable) {
          deadlocks += 1
        }
      }
      prev = next
    }
  }

  assert.equal(totalCases, 900)
  assert.equal(deadlocks, 0, `Expected 0% deadlock across 900 standing cases, found ${deadlocks}`)
})

test('[S1-1] cancelCharge safely resets charge without launching player', () => {
  const engine = new JumpJumpEngine({
    rng: createSeededRng(99),
    initialPlatforms: makeFixedPlatforms(),
  })

  assert.equal(engine.startCharge(), true)
  engine.step(40)
  engine.step(40)
  assert.equal(engine.getRenderState().player.phase, 'charging')
  assert.equal(engine.getRenderState().player.chargeMs, 80)

  assert.equal(engine.cancelCharge(), true)
  const afterCancel = engine.getRenderState()
  assert.equal(afterCancel.player.phase, 'grounded')
  assert.equal(afterCancel.player.chargeMs, 0)
  assert.equal(afterCancel.player.chargeRatio, 0)
  assert.equal(engine.releaseCharge(), false, 'Releasing after cancel must not launch')

  engine.disposePhysics()
})

test('[S1-2 & S1-3] Look-ahead camera framing, skip-jump (index + 2), ahead replenishment & history retention', () => {
  const engine = new JumpJumpEngine({
    rng: createSeededRng(55),
    initialPlatforms: makeFixedPlatforms(),
  })

  // Verify initial look-ahead framing keeps both current and next platform (and bullseye) inside 400x600
  const initState = engine.getRenderState()
  const p0 = initState.platforms[0]
  const p1 = initState.platforms[1]
  const p0ScreenX = p0.centerX - initState.camera.x
  const p0ScreenY = p0.y - PLAYER_RADIUS - initState.camera.y
  assert.equal(p0ScreenX, CAMERA_ANCHOR_X)
  assert.equal(p0ScreenY, CAMERA_ANCHOR_Y)

  const p1LeftScreen = p1.x - initState.camera.x
  const p1RightScreen = p1.x + p1.width - initState.camera.x
  const p1YScreen = p1.y - initState.camera.y
  assert.ok(p1LeftScreen >= 0 && p1RightScreen <= CANVAS_WIDTH)
  assert.ok(p1YScreen >= 0 && p1YScreen <= CANVAS_HEIGHT)

  // Verify framerate-independent exponential camera smoothing factor
  const factor60 = computeCameraSmoothFactor(FIXED_STEP_MS)
  const factorTwo120 = 1 - Math.pow(1 - computeCameraSmoothFactor(FIXED_STEP_MS / 2), 2)
  assert.ok(Math.abs(factor60 - factorTwo120) < 1e-12)

  // Perform a direct skip-jump from platform 0 to platform 2 (centerDx = 290, dy = -120)
  let skipChargeRatio = 0.95
  let bestErr = Number.POSITIVE_INFINITY
  for (let i = 0; i <= 200; i += 1) {
    const p = i / 200
    const sim = simulateBallisticJump(p, -120)
    if (sim.reached && sim.landingX !== null) {
      const err = Math.abs(sim.landingX - 290)
      if (err < bestErr) {
        bestErr = err
        skipChargeRatio = p
      }
    }
  }
  assert.ok(bestErr < 10, `Skip jump should reach platform 2 cleanly (err=${bestErr})`)

  engine.startCharge()
  const chargeTarget = skipChargeRatio * MAX_CHARGE_MS
  let charged = 0
  while (charged < chargeTarget) {
    const step = Math.min(25, chargeTarget - charged)
    engine.step(step)
    charged += step
  }
  engine.releaseCharge()
  for (let i = 0; i < 240 && engine.getRenderState().player.phase === 'airborne'; i += 1) {
    engine.step(FIXED_STEP_MS)
  }

  const afterSkip = engine.getRenderState()
  assert.equal(afterSkip.player.phase, 'grounded')
  assert.equal(afterSkip.currentPlatformIndex, 2, 'Skip jump should land directly on index + 2')
  assert.equal(afterSkip.lastLandingEvent?.skippedPlatforms, 1)
  assert.ok(
    afterSkip.platforms.length - 1 - afterSkip.currentPlatformIndex >= AHEAD_PLATFORM_COUNT,
    'Must replenish at least 6 platforms ahead'
  )
  // Historical platforms 0 and 1 are NOT shifted immediately (currentPlatformIndex = 2 <= BEHIND_PLATFORM_COUNT = 3)
  assert.equal(afterSkip.platforms[0].id, 1)
  assert.equal(afterSkip.platforms[1].id, 2)

  // Jump 2 more platforms forward so currentPlatformIndex would exceed 3, verifying trim keeps 3 behind
  for (let jump = 0; jump < 2; jump += 1) {
    const st = engine.getRenderState()
    const curr = st.platforms[st.currentPlatformIndex]
    const next = st.platforms[st.currentPlatformIndex + 1]
    const dx = next.centerX - st.player.x
    const dy = next.y - curr.y
    let bestP = 0.5
    let errMin = Number.POSITIVE_INFINITY
    for (let i = 0; i <= 200; i += 1) {
      const p = i / 200
      const sim = simulateBallisticJump(p, dy)
      if (sim.reached && sim.landingX !== null) {
        const err = Math.abs(sim.landingX - dx)
        if (err < errMin) {
          errMin = err
          bestP = p
        }
      }
    }
    engine.startCharge()
    const target = bestP * MAX_CHARGE_MS
    let acc = 0
    while (acc < target) {
      const s = Math.min(25, target - acc)
      engine.step(s)
      acc += s
    }
    engine.releaseCharge()
    for (let i = 0; i < 240 && engine.getRenderState().player.phase === 'airborne'; i += 1) {
      engine.step(FIXED_STEP_MS)
    }
  }

  const afterTrim = engine.getRenderState()
  assert.equal(afterTrim.currentPlatformIndex, BEHIND_PLATFORM_COUNT)
  assert.ok(afterTrim.platforms.length - 1 - afterTrim.currentPlatformIndex >= AHEAD_PLATFORM_COUNT)
  assert.equal(
    afterTrim.platforms[0].id,
    2,
    'Oldest platform beyond 3-behind retention should be trimmed'
  )

  engine.disposePhysics()
})

test('[S1-4 & Section III] Continuous linear jump force, platform scaling, and bullseye combo cap', () => {
  // No 30% deadzone: strictly increasing across [0, 0.3]
  assert.equal(computeJumpForce(0), MIN_JUMP_FORCE)
  assert.ok(computeJumpForce(0.05) > computeJumpForce(0))
  assert.ok(computeJumpForce(0.15) > computeJumpForce(0.05))
  assert.ok(computeJumpForce(0.3) > computeJumpForce(0.15))
  assert.ok(Math.abs(computeJumpForce(1) - 15.5) < 1e-9)

  // CenterDx progression from [110, 175] -> [110, 220] across score 0..40
  assert.deepEqual(getCenterDxRange(0), { min: 110, max: 175 })
  assert.deepEqual(getCenterDxRange(20), { min: 110, max: 197.5 })
  assert.deepEqual(getCenterDxRange(40), { min: 110, max: 220 })
  assert.deepEqual(getCenterDxRange(100), { min: 110, max: 220 })

  // Platform width tiers
  assert.deepEqual(getPlatformWidthRange(0), { min: 76, max: 100 })
  assert.deepEqual(getPlatformWidthRange(10), { min: 76, max: 100 })
  assert.deepEqual(getPlatformWidthRange(11), { min: 62, max: 86 })
  assert.deepEqual(getPlatformWidthRange(30), { min: 62, max: 86 })
  assert.deepEqual(getPlatformWidthRange(31), { min: 50, max: 74 })

  // Bullseye radius & combo score capping at +16
  assert.equal(getBullseyeRadius(100), 13)
  assert.equal(getBullseyeRadius(50), 10)
  assert.deepEqual(computeBullseyeScore(0), { combo: 1, pointsAwarded: 2 })
  assert.deepEqual(computeBullseyeScore(1), { combo: 2, pointsAwarded: 4 })
  assert.deepEqual(computeBullseyeScore(7), { combo: 8, pointsAwarded: 16 })
  assert.deepEqual(computeBullseyeScore(10), { combo: 11, pointsAwarded: 16 })
})

test('[S0-2] Right outer tipping edge band tips rightward and non-bullseye landing resets combo to 0', () => {
  // Part A: Right tipping edge band (+1)
  const p0 = createPlatformFromCenter(1, 115, 450, 92)
  const sim = simulateBallisticJump(0.55, -50)
  assert.equal(sim.reached, true)
  assert.ok(sim.landingX !== null)

  const crossX = p0.centerX + sim.landingX
  const p1Width = 80
  // Put p1.x + p1.width so crossX is 10px right of p1's right edge (inside (4, 20] right tipping band)
  const p1Right = crossX - 10
  const p1 = createPlatformFromCenter(2, p1Right - p1Width / 2, 400, p1Width)

  const engine = new JumpJumpEngine({
    rng: createSeededRng(17),
    initialPlatforms: [p0, p1],
  })

  engine.startCharge()
  const chargeTarget = 0.55 * MAX_CHARGE_MS
  let charged = 0
  while (charged < chargeTarget) {
    const s = Math.min(20, chargeTarget - charged)
    engine.step(s)
    charged += s
  }
  engine.releaseCharge()

  let sawRightTip = false
  for (let i = 0; i < 300; i += 1) {
    engine.step(FIXED_STEP_MS)
    const st = engine.getRenderState()
    if (st.player.phase === 'tipping') {
      sawRightTip = true
      assert.equal(st.player.tippingDirection, 1)
    }
    if (st.isGameOver) break
  }
  assert.equal(sawRightTip, true)
  assert.equal(engine.getRenderState().isGameOver, true)
  engine.disposePhysics()

  // Part B: Off-center forward landing awards +1 and resets combo
  const pA = createPlatformFromCenter(1, 115, 450, 92)
  const pB = createPlatformFromCenter(2, 265, 390, 88) // bullseye radius = 13
  const pC = createPlatformFromCenter(3, 415, 330, 88)
  const engine2 = new JumpJumpEngine({
    rng: createSeededRng(23),
    initialPlatforms: [pA, pB, pC],
  })

  const jumpToOffset = (targetPlatformIndex: number, offsetFromCenter: number) => {
    const st = engine2.getRenderState()
    const curr = st.platforms[st.currentPlatformIndex]
    const target = st.platforms[targetPlatformIndex]
    const dx = target.centerX + offsetFromCenter - st.player.x
    const dy = target.y - curr.y
    let bestP = 0.5
    let bestErr = Number.POSITIVE_INFINITY
    for (let i = 0; i <= 250; i += 1) {
      const p = i / 250
      const s = simulateBallisticJump(p, dy)
      if (s.reached && s.landingX !== null) {
        const err = Math.abs(s.landingX - dx)
        if (err < bestErr) {
          bestErr = err
          bestP = p
        }
      }
    }
    engine2.startCharge()
    const targetMs = bestP * MAX_CHARGE_MS
    let acc = 0
    while (acc < targetMs) {
      const step = Math.min(20, targetMs - acc)
      engine2.step(step)
      acc += step
    }
    engine2.releaseCharge()
    for (let i = 0; i < 240 && engine2.getRenderState().player.phase === 'airborne'; i += 1) {
      engine2.step(FIXED_STEP_MS)
    }
  }

  // First jump: dead-center bullseye (+2, combo=1)
  jumpToOffset(1, 0)
  assert.equal(engine2.getRenderState().score, 2)
  assert.equal(engine2.getRenderState().combo, 1)

  // Second jump: off-center (+30px > 13px bullseye radius, still inside halfWidth=44) -> +1, combo=0
  jumpToOffset(2, 30)
  assert.equal(engine2.getRenderState().score, 3)
  assert.equal(engine2.getRenderState().combo, 0)
  assert.equal(engine2.getRenderState().lastLandingEvent?.bullseyeHit, false)
  engine2.disposePhysics()
})

test('[S2-1] disposePhysics cleanly releases Matter.js resources and is idempotent', () => {
  const engine = new JumpJumpEngine({ rng: createSeededRng(1) })
  assert.equal(engine.hasActivePhysics(), true)
  engine.disposePhysics()
  assert.equal(engine.hasActivePhysics(), false)
  // Calling twice should not throw
  engine.disposePhysics()
  assert.equal(engine.hasActivePhysics(), false)
})
