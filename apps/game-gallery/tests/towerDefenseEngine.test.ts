import assert from 'node:assert/strict'
import test from 'node:test'
import {
  EARLY_WAVE_BONUS,
  ENEMY_CONFIGS,
  FIRST_SPAWN_DELAY_SEC,
  FROST_SLOW_DURATION_SEC,
  FROST_SLOW_FACTOR,
  GRID_HEIGHT,
  GRID_WIDTH,
  INITIAL_GOLD,
  INITIAL_LIVES,
  LEVELS,
  TOWER_CONFIGS,
  WAVE_CLEAR_BONUS,
  buildPathCellSet,
  buildTowerAt,
  calculateVictoryBonus,
  canTriggerEarlyWave,
  createGameState,
  getSellRefund,
  getTowerStatsForLevel,
  getUpgradeCost,
  samplePathPosition,
  sellTowerById,
  startNextWave,
  stepSimulation,
  upgradeTowerById,
  type Position,
  type TowerType,
} from '../src/components/MiniGames/towerDefenseEngine.ts'

test('all 3 levels have valid, continuous, non-overlapping paths inside 20x12 grid', () => {
  assert.equal(LEVELS.length, 3)

  for (const level of LEVELS) {
    assert.ok(level.path.length > 10, `Level ${level.id} path should be non-trivial`)
    const seen = new Set<string>()

    for (let i = 0; i < level.path.length; i++) {
      const cell = level.path[i]
      assert.ok(
        cell.x >= 0 && cell.x < GRID_WIDTH && cell.y >= 0 && cell.y < GRID_HEIGHT,
        `Level ${level.id} cell (${cell.x},${cell.y}) out of bounds`
      )
      const key = `${cell.x},${cell.y}`
      assert.equal(seen.has(key), false, `Level ${level.id} path overlaps at ${key}`)
      seen.add(key)

      if (i > 0) {
        const prev = level.path[i - 1]
        const manhattan = Math.abs(cell.x - prev.x) + Math.abs(cell.y - prev.y)
        assert.equal(
          manhattan,
          1,
          `Level ${level.id} path discontinuous between (${prev.x},${prev.y}) and (${cell.x},${cell.y})`
        )
      }
    }
  }

  // Level 3 flows right-to-left
  assert.equal(LEVELS[2].path[0].x, 19)
  assert.equal(LEVELS[2].path[LEVELS[2].path.length - 1].x, 0)
})

test('1D distanceTraveled movement is frame-rate independent and never overshoots corners', () => {
  const simulateForHz = (hz: number) => {
    const state = createGameState(0)
    startNextWave(state)
    const dt = 1 / hz
    // Run 8 seconds of simulation
    for (let i = 0; i < Math.round(8 * hz); i++) {
      stepSimulation(state, dt)
    }
    assert.ok(state.enemies.length > 0)
    return state.enemies[0]
  }

  const enemy60 = simulateForHz(60)
  const enemy120 = simulateForHz(120)
  const enemy144 = simulateForHz(144)

  // All 3 refresh rates should produce nearly identical distanceTraveled and coordinates
  assert.ok(Math.abs(enemy60.distanceTraveled - enemy120.distanceTraveled) < 0.08)
  assert.ok(Math.abs(enemy60.distanceTraveled - enemy144.distanceTraveled) < 0.08)

  // Position must stay strictly on the path polyline (even after turning corner at distance 5)
  assert.ok(enemy60.distanceTraveled > 6, 'enemy should have passed the first corner at (5,6)')
  const expectedPos = samplePathPosition(LEVELS[0].path, enemy60.distanceTraveled)
  assert.equal(enemy60.position.x, expectedPos.x)
  assert.equal(enemy60.position.y, expectedPos.y)
})

test('tower does not enter cooldown when no enemy is in range (no dry-fire CD bug)', () => {
  const state = createGameState(0)
  const built = buildTowerAt(state, 10, 4, 'sniper')
  assert.equal(built.ok, true)
  const tower = built.tower!

  // Advance 3 seconds with no enemies
  for (let i = 0; i < 180; i++) {
    stepSimulation(state, 1 / 60)
  }
  assert.equal(tower.lastFire, -Infinity)

  // Spawn an enemy inside range and step 1 frame -> tower fires immediately on first frame
  state.enemies.push({
    id: state.nextEnemyId++,
    type: 'tank',
    waveIndex: 0,
    hp: 340,
    maxHp: 340,
    distanceTraveled: 10,
    position: { x: 10, y: 3 },
    speed: 0.95,
    reward: 35,
    score: 60,
    slowFactor: 1,
    slowUntil: -Infinity,
  })
  stepSimulation(state, 1 / 60)

  assert.equal(tower.lastFire, state.simTime)
  assert.equal(state.enemies[0].hp, 340 - TOWER_CONFIGS.sniper.damage)
})

test('First targeting selects enemy closest to exit and prevents multi-tower double bounty', () => {
  const state = createGameState(0)
  state.gold = 500
  buildTowerAt(state, 6, 4, 'sniper')
  buildTowerAt(state, 7, 4, 'sniper')
  const goldBefore = state.gold

  // Enemy A is closer to start (distance 7), Enemy B is closer to exit (distance 10) with low HP
  state.enemies.push(
    {
      id: 1,
      type: 'basic',
      waveIndex: 0,
      hp: 60,
      maxHp: 60,
      distanceTraveled: 7,
      position: { x: 6, y: 3 },
      speed: 1.6,
      reward: 12,
      score: 20,
      slowFactor: 1,
      slowUntil: -Infinity,
    },
    {
      id: 2,
      type: 'basic',
      waveIndex: 0,
      hp: 10,
      maxHp: 60,
      distanceTraveled: 10,
      position: { x: 7, y: 3 },
      speed: 1.6,
      reward: 12,
      score: 20,
      slowFactor: 1,
      slowUntil: -Infinity,
    }
  )
  state.waveRemainingCounts[0] = 2

  stepSimulation(state, 1 / 60)

  // Tower 1 kills Enemy 2 (First), Tower 2 kills Enemy 1 (remaining alive enemy) — zero double bounty!
  assert.equal(state.enemies.length, 0)
  // 2 kills (12 * 2 = 24) + wave clear bonus (20) = 44
  assert.equal(state.gold, goldBefore + 24 + WAVE_CLEAR_BONUS)
  assert.equal(state.killScore, 40)
})

test('frost tower slows by 40% for 2.0s, refreshes duration without multiplicative stacking', () => {
  const state = createGameState(0)
  state.gold = 500
  buildTowerAt(state, 5, 4, 'frost')
  buildTowerAt(state, 6, 4, 'frost')

  state.enemies.push({
    id: 1,
    type: 'tank',
    waveIndex: 0,
    hp: 340,
    maxHp: 340,
    distanceTraveled: 7,
    position: { x: 5, y: 3 },
    speed: ENEMY_CONFIGS.tank.speed,
    reward: 35,
    score: 60,
    slowFactor: 1,
    slowUntil: -Infinity,
  })

  // Both frost towers hit on same tick
  stepSimulation(state, 1 / 60)
  const enemy = state.enemies[0]
  assert.equal(enemy.slowFactor, FROST_SLOW_FACTOR)
  assert.ok(Math.abs(enemy.slowUntil - (state.simTime + FROST_SLOW_DURATION_SEC)) < 1e-6)

  // Move tower away (sell both) and verify slowed speed then recovery after 2.0s
  sellTowerById(state, 1)
  sellTowerById(state, 2)

  const distStart = enemy.distanceTraveled
  stepSimulation(state, 0.5)
  const deltaSlowed = enemy.distanceTraveled - distStart
  assert.ok(
    Math.abs(deltaSlowed - ENEMY_CONFIGS.tank.speed * FROST_SLOW_FACTOR * 0.5) < 1e-6,
    'enemy should move at 0.6x speed while slowed'
  )

  // Advance past slowUntil
  stepSimulation(state, 2.0)
  const distAfterExpiry = enemy.distanceTraveled
  stepSimulation(state, 0.5)
  const deltaNormal = enemy.distanceTraveled - distAfterExpiry
  assert.ok(
    Math.abs(deltaNormal - ENEMY_CONFIGS.tank.speed * 0.5) < 1e-6,
    'enemy speed should fully recover after 2.0s slow expires'
  )
})

test('tower upgrades (Lv1 -> Lv2 -> Lv3) and 70% sell refund match exact spec', () => {
  const state = createGameState(0)
  state.gold = 1000

  // Verify basic tower progression
  const res = buildTowerAt(state, 4, 5, 'basic')
  assert.equal(res.ok, true)
  const tower = res.tower!
  assert.equal(tower.level, 1)
  assert.equal(tower.totalInvested, 80)
  assert.equal(getSellRefund(tower.totalInvested), 56)

  // Lv1 -> Lv2: cost 80, damage x1.55 (18.6), range +0.3 (3.1)
  assert.equal(getUpgradeCost('basic', 1), 80)
  const up2 = upgradeTowerById(state, tower.id)
  assert.equal(up2.ok, true)
  assert.equal(tower.level, 2)
  assert.equal(tower.damage, 18.6)
  assert.equal(tower.range, 3.1)
  assert.equal(tower.fireInterval, 0.4)
  assert.equal(tower.totalInvested, 160)
  assert.equal(getSellRefund(tower.totalInvested), 112)

  // Lv2 -> Lv3: cost 120 (150%), damage x1.6 (29.76), fireInterval / 1.15
  assert.equal(getUpgradeCost('basic', 2), 120)
  const up3 = upgradeTowerById(state, tower.id)
  assert.equal(up3.ok, true)
  assert.equal(tower.level, 3)
  assert.equal(tower.damage, 29.76)
  assert.equal(tower.range, 3.1)
  assert.ok(Math.abs(tower.fireInterval - 0.4 / 1.15) < 1e-6)
  assert.equal(tower.totalInvested, 280)
  assert.equal(getUpgradeCost('basic', 3), null)

  // Sell Lv3 basic -> refund Math.floor(280 * 0.7) = 196
  const goldBeforeSell = state.gold
  const sold = sellTowerById(state, tower.id)
  assert.equal(sold.ok, true)
  assert.equal(sold.refund, 196)
  assert.equal(state.gold, goldBeforeSell + 196)

  // Verify sniper & frost Lv3 stats
  const sniperLv3 = getTowerStatsForLevel('sniper', 3)
  assert.equal(sniperLv3.damage, 198.4)
  assert.equal(sniperLv3.range, 5.3)
  assert.equal(getUpgradeCost('sniper', 2), 270)

  const frostLv3 = getTowerStatsForLevel('frost', 3)
  assert.equal(frostLv3.damage, 14.88)
  assert.equal(frostLv3.range, 2.9)
  assert.equal(getUpgradeCost('frost', 2), 180)
})

test('simTime spawn queue respects 0.2s first spawn delay and early wave +15 gold bonus', () => {
  const state = createGameState(0)
  const first = startNextWave(state)
  assert.equal(first.started, true)
  assert.equal(first.earlyBonus, 0)
  assert.equal(state.enemies.length, 0)

  // At 0.19s still 0 enemies; at 0.21s first enemy spawned
  stepSimulation(state, FIRST_SPAWN_DELAY_SEC - 0.01)
  assert.equal(state.enemies.length, 0)
  stepSimulation(state, 0.02)
  assert.equal(state.enemies.length, 1)

  // Advance 4.1s so early wave becomes available while wave 1 is still active
  for (let i = 0; i < 41; i++) {
    stepSimulation(state, 0.1)
  }
  assert.equal(canTriggerEarlyWave(state), true)

  const goldBefore = state.gold
  const second = startNextWave(state)
  assert.equal(second.started, true)
  assert.equal(second.earlyBonus, EARLY_WAVE_BONUS)
  assert.equal(state.gold, goldBefore + EARLY_WAVE_BONUS)
  assert.equal(state.currentWave, 2)
})

test('headless balance: idle player (0 towers) loses all 3 levels', () => {
  for (let levelIdx = 0; levelIdx < LEVELS.length; levelIdx++) {
    const state = createGameState(levelIdx)
    assert.equal(state.gold, INITIAL_GOLD)
    assert.equal(state.lives, INITIAL_LIVES)

    let guard = 0
    while (state.phase === 'playing' && guard < 20000) {
      if (state.enemies.length === 0 && state.spawnQueue.length === 0) {
        startNextWave(state)
      }
      stepSimulation(state, 0.05)
      guard++
    }

    assert.equal(state.phase, 'lost', `Idle player must lose Level ${levelIdx + 1}`)
    assert.equal(state.lives, 0)
  }
})

interface BuildAction {
  kind: 'build'
  pos: Position
  type: TowerType
}
interface UpgradeAction {
  kind: 'upgrade'
  towerIndex: number
}
type PlanStep = BuildAction | UpgradeAction

function runHeadlessDefensePlan(levelIndex: number, plan: readonly PlanStep[]) {
  const state = createGameState(levelIndex)
  const pathSet = buildPathCellSet(LEVELS[levelIndex].path)
  let planCursor = 0

  const executeAffordablePlan = () => {
    while (planCursor < plan.length) {
      const step = plan[planCursor]
      if (step.kind === 'build') {
        const res = buildTowerAt(state, step.pos.x, step.pos.y, step.type, pathSet)
        if (!res.ok) break
        planCursor++
      } else {
        const tower = state.towers[step.towerIndex]
        if (!tower) break
        const res = upgradeTowerById(state, tower.id)
        if (!res.ok) break
        planCursor++
      }
    }
  }

  let ticks = 0
  while (state.phase === 'playing' && ticks < 30000) {
    executeAffordablePlan()
    if (
      state.enemies.length === 0 &&
      state.spawnQueue.length === 0 &&
      state.currentWave < LEVELS[levelIndex].waves.length
    ) {
      startNextWave(state)
    }
    stepSimulation(state, 1 / 60)
    ticks++
  }

  return state
}

test('headless balance: reasonable tower layouts beat Level 1, Level 2, and Level 3', () => {
  // Level 1: choke points around (5,3)-(12,3)-(12,9)
  const l1 = runHeadlessDefensePlan(0, [
    { kind: 'build', pos: { x: 6, y: 4 }, type: 'basic' },
    { kind: 'build', pos: { x: 4, y: 5 }, type: 'basic' },
    { kind: 'build', pos: { x: 11, y: 4 }, type: 'frost' },
    { kind: 'upgrade', towerIndex: 0 },
    { kind: 'build', pos: { x: 11, y: 6 }, type: 'basic' },
    { kind: 'upgrade', towerIndex: 1 },
  ])
  assert.equal(l1.phase, 'won', `Level 1 should be winnable (lives=${l1.lives}, gold=${l1.gold})`)
  assert.ok(l1.lives > 0)
  assert.equal(l1.victoryBonus, calculateVictoryBonus(l1.lives, l1.gold))

  // Level 2: bend coverage around (8,3)-(8,8)-(15,8)-(15,2)
  const l2 = runHeadlessDefensePlan(1, [
    { kind: 'build', pos: { x: 7, y: 4 }, type: 'basic' },
    { kind: 'build', pos: { x: 9, y: 7 }, type: 'basic' },
    { kind: 'build', pos: { x: 14, y: 7 }, type: 'frost' },
    { kind: 'upgrade', towerIndex: 0 },
    { kind: 'build', pos: { x: 11, y: 5 }, type: 'sniper' },
    { kind: 'upgrade', towerIndex: 1 },
    { kind: 'upgrade', towerIndex: 3 },
    { kind: 'upgrade', towerIndex: 0 },
    { kind: 'build', pos: { x: 14, y: 4 }, type: 'basic' },
    { kind: 'upgrade', towerIndex: 4 },
  ])
  assert.equal(l2.phase, 'won', `Level 2 should be winnable (lives=${l2.lives}, gold=${l2.gold})`)
  assert.ok(l2.lives > 0)

  // Level 3: right-to-left bends around (12,6)-(12,2)-(5,2)-(5,10)
  const l3 = runHeadlessDefensePlan(2, [
    { kind: 'build', pos: { x: 11, y: 5 }, type: 'basic' },
    { kind: 'build', pos: { x: 11, y: 3 }, type: 'basic' },
    { kind: 'build', pos: { x: 6, y: 3 }, type: 'frost' },
    { kind: 'upgrade', towerIndex: 0 },
    { kind: 'build', pos: { x: 8, y: 4 }, type: 'sniper' },
    { kind: 'upgrade', towerIndex: 1 },
    { kind: 'upgrade', towerIndex: 3 },
    { kind: 'build', pos: { x: 6, y: 5 }, type: 'basic' },
    { kind: 'upgrade', towerIndex: 0 },
    { kind: 'upgrade', towerIndex: 4 },
    { kind: 'build', pos: { x: 8, y: 6 }, type: 'sniper' },
    { kind: 'upgrade', towerIndex: 3 },
    { kind: 'upgrade', towerIndex: 5 },
    { kind: 'upgrade', towerIndex: 1 },
    { kind: 'upgrade', towerIndex: 2 },
  ])
  assert.equal(l3.phase, 'won', `Level 3 should be winnable (lives=${l3.lives}, gold=${l3.gold})`)
  assert.ok(l3.lives > 0)
})
