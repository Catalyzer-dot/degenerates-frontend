import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '../../..')
const GODOT_DIR = path.join(REPO_ROOT, 'games/tower-defense')
const PUBLIC_GODOT_DIR = path.join(REPO_ROOT, 'apps/game-gallery/public/godot-tower-defense')

interface WaveSpec {
  wave: number
  count: number
  hp: number
  speed: number
  interval: number
  reward: number
}

interface TowerLevelSpec {
  cost: number
  damage: number
  attackSpeed: number
  attackRange: number
  slowFactor: number
  slowDuration: number
  splashRadius: number
}

const EXPECTED_WAVES: readonly WaveSpec[] = [
  { wave: 1, count: 8, hp: 75, speed: 95, interval: 1.9, reward: 12 },
  { wave: 2, count: 10, hp: 105, speed: 100, interval: 1.6, reward: 13 },
  { wave: 3, count: 12, hp: 130, speed: 110, interval: 1.45, reward: 14 },
  { wave: 4, count: 14, hp: 165, speed: 115, interval: 1.35, reward: 15 },
  { wave: 5, count: 12, hp: 240, speed: 90, interval: 1.5, reward: 20 },
  { wave: 6, count: 18, hp: 190, speed: 130, interval: 1.15, reward: 16 },
  { wave: 7, count: 18, hp: 260, speed: 120, interval: 1.1, reward: 18 },
  { wave: 8, count: 20, hp: 320, speed: 125, interval: 1.0, reward: 20 },
  { wave: 9, count: 22, hp: 390, speed: 130, interval: 0.95, reward: 22 },
  { wave: 10, count: 14, hp: 560, speed: 110, interval: 1.1, reward: 30 },
]

const EXPECTED_TOWERS: Record<
  'basic' | 'rapid' | 'slow',
  { bulletSpeed: number; levels: TowerLevelSpec[] }
> = {
  basic: {
    bulletSpeed: 450,
    levels: [
      {
        cost: 50,
        damage: 25,
        attackSpeed: 1.0,
        attackRange: 200,
        slowFactor: 0,
        slowDuration: 0,
        splashRadius: 0,
      },
      {
        cost: 60,
        damage: 42,
        attackSpeed: 1.15,
        attackRange: 220,
        slowFactor: 0,
        slowDuration: 0,
        splashRadius: 0,
      },
      {
        cost: 90,
        damage: 65,
        attackSpeed: 1.3,
        attackRange: 240,
        slowFactor: 0,
        slowDuration: 0,
        splashRadius: 0,
      },
    ],
  },
  rapid: {
    bulletSpeed: 580,
    levels: [
      {
        cost: 85,
        damage: 18,
        attackSpeed: 2.2,
        attackRange: 175,
        slowFactor: 0,
        slowDuration: 0,
        splashRadius: 0,
      },
      {
        cost: 85,
        damage: 26,
        attackSpeed: 2.7,
        attackRange: 190,
        slowFactor: 0,
        slowDuration: 0,
        splashRadius: 0,
      },
      {
        cost: 130,
        damage: 36,
        attackSpeed: 3.2,
        attackRange: 205,
        slowFactor: 0,
        slowDuration: 0,
        splashRadius: 0,
      },
    ],
  },
  slow: {
    bulletSpeed: 500,
    levels: [
      {
        cost: 75,
        damage: 10,
        attackSpeed: 1.2,
        attackRange: 185,
        slowFactor: 0.35,
        slowDuration: 2.0,
        splashRadius: 0,
      },
      {
        cost: 75,
        damage: 18,
        attackSpeed: 1.35,
        attackRange: 195,
        slowFactor: 0.45,
        slowDuration: 2.0,
        splashRadius: 0,
      },
      {
        cost: 110,
        damage: 28,
        attackSpeed: 1.5,
        attackRange: 210,
        slowFactor: 0.55,
        slowDuration: 2.0,
        splashRadius: 60,
      },
    ],
  },
}

function readGodotFile(relPath: string): string {
  return fs.readFileSync(path.join(GODOT_DIR, relPath), 'utf8')
}

function parseWavesFromMainGd(src: string): WaveSpec[] {
  const blockMatch = src.match(/const WAVE_CONFIGS := \[([\s\S]*?)\]/)
  assert.ok(blockMatch, 'WAVE_CONFIGS constant must exist in scripts/main.gd')

  const waves: WaveSpec[] = []
  const rowRegex =
    /\{"wave":\s*(\d+),\s*"count":\s*(\d+),\s*"hp":\s*([\d.]+),\s*"speed":\s*([\d.]+),\s*"interval":\s*([\d.]+),\s*"reward":\s*(\d+)/g
  for (const m of blockMatch[1].matchAll(rowRegex)) {
    waves.push({
      wave: Number(m[1]),
      count: Number(m[2]),
      hp: Number(m[3]),
      speed: Number(m[4]),
      interval: Number(m[5]),
      reward: Number(m[6]),
    })
  }
  return waves
}

function parseTowerLevelsFromMainGd(
  src: string,
  towerKey: 'basic' | 'rapid' | 'slow'
): { bulletSpeed: number; levels: TowerLevelSpec[] } {
  const towerRegex = new RegExp(
    `"${towerKey}":\\s*\\{[\\s\\S]*?"bullet_speed":\\s*([\\d.]+),[\\s\\S]*?"levels":\\s*\\[([\\s\\S]*?)\\]`
  )
  const match = src.match(towerRegex)
  assert.ok(match, `TOWER_DEFS["${towerKey}"] must exist in scripts/main.gd`)

  const bulletSpeed = Number(match[1])
  const levels: TowerLevelSpec[] = []
  const levelRegex =
    /\{"cost":\s*(\d+),\s*"damage":\s*([\d.]+),\s*"attack_speed":\s*([\d.]+),\s*"attack_range":\s*([\d.]+),\s*"slow_factor":\s*([\d.]+),\s*"slow_duration":\s*([\d.]+),\s*"splash_radius":\s*([\d.]+)\}/g
  for (const m of match[2].matchAll(levelRegex)) {
    levels.push({
      cost: Number(m[1]),
      damage: Number(m[2]),
      attackSpeed: Number(m[3]),
      attackRange: Number(m[4]),
      slowFactor: Number(m[5]),
      slowDuration: Number(m[6]),
      splashRadius: Number(m[7]),
    })
  }
  return { bulletSpeed, levels }
}

test('main.gd defines calibrated global economy constants and wave state machine', () => {
  const mainGd = readGodotFile('scripts/main.gd')
  assert.match(mainGd, /enum WaveState \{ IDLE, SPAWNING, ACTIVE, CLEARED, VICTORY, GAME_OVER \}/)
  assert.match(mainGd, /const MAX_WAVES := 10/)
  assert.match(mainGd, /const INITIAL_MONEY := 120/)
  assert.match(mainGd, /const INITIAL_LIVES := 20/)
  assert.match(mainGd, /const WAVE_CLEAR_BONUS := 25/)
  assert.match(mainGd, /const SELL_REFUND_RATIO := 0\.7/)
})

test('main.gd 10-wave configuration matches calibrated balance table', () => {
  const mainGd = readGodotFile('scripts/main.gd')
  const parsed = parseWavesFromMainGd(mainGd)
  assert.equal(parsed.length, 10)
  assert.deepEqual(parsed, EXPECTED_WAVES)
})

test('main.gd 3-tower Lv1-Lv3 upgrade curves match calibrated balance table', () => {
  const mainGd = readGodotFile('scripts/main.gd')
  for (const key of ['basic', 'rapid', 'slow'] as const) {
    const parsed = parseTowerLevelsFromMainGd(mainGd, key)
    assert.equal(parsed.bulletSpeed, EXPECTED_TOWERS[key].bulletSpeed, `${key} bullet_speed`)
    assert.deepEqual(parsed.levels, EXPECTED_TOWERS[key].levels, `${key} levels`)

    // Verify monotonically increasing DPS and range per tier
    for (let i = 1; i < parsed.levels.length; i++) {
      const prevDps = parsed.levels[i - 1].damage * parsed.levels[i - 1].attackSpeed
      const currDps = parsed.levels[i].damage * parsed.levels[i].attackSpeed
      assert.ok(currDps > prevDps, `${key} Lv${i + 1} DPS must exceed Lv${i}`)
      assert.ok(
        parsed.levels[i].attackRange > parsed.levels[i - 1].attackRange,
        `${key} Lv${i + 1} range must exceed Lv${i}`
      )
    }
  }
})

test('10-wave economy and DPS curve can afford a full 8-slot defense to clear W10', () => {
  const mainGd = readGodotFile('scripts/main.gd')
  const waves = parseWavesFromMainGd(mainGd)

  // Path length from (50,100)->(300,100)->(300,400)->(600,400)->(600,200)->(750,200) = 1200 px
  const pathLength = 250 + 300 + 300 + 200 + 150
  assert.equal(pathLength, 1200)

  let cumulativeIncome = 120
  for (let i = 0; i < waves.length; i++) {
    const w = waves[i]
    const waveKillIncome = w.count * w.reward
    if (i > 0) {
      cumulativeIncome += 25 // previous wave clear bonus
    }
    // Check that W1 can be beaten with initial $120 (e.g. 2x Basic Lv1 = $100, 50 DPS)
    if (i === 0) {
      const initialTwoBasicDps = 2 * 25 * 1.0
      const w1Duration = (w.count - 1) * w.interval + pathLength / w.speed
      const w1TotalHp = w.count * w.hp
      assert.ok(
        initialTwoBasicDps * w1Duration * 0.65 > w1TotalHp,
        'Initial $120 (2x Basic Lv1) must comfortably clear Wave 1'
      )
    }
    cumulativeIncome += waveKillIncome
  }

  // Total pre-W10 spendable income (initial + W1..W9 kills + 9 clear bonuses)
  const preW10Income =
    120 + waves.slice(0, 9).reduce((sum, w) => sum + w.count * w.reward, 0) + 9 * 25

  // Example strong 8-tower Lv3 endgame loadout:
  // 3x Basic Lv3 ($200 each = $600) + 3x Rapid Lv3 ($300 each = $900) + 2x Slow Lv3 ($260 each = $520) = $2020
  const fullEndgameCost = 3 * 200 + 3 * 300 + 2 * 260
  assert.ok(
    preW10Income >= fullEndgameCost,
    `Pre-W10 economy ($${preW10Income}) should fund a maxed 8-tower defense ($${fullEndgameCost})`
  )
  assert.ok(
    cumulativeIncome > preW10Income,
    'Full 10-wave cumulative income must include Wave 10 boss bounties'
  )

  // Verify W10 total HP vs maxed loadout DPS with 55% slow
  const w10 = waves[9]
  const w10TotalHp = w10.count * w10.hp
  const slowedTravelTime = pathLength / (w10.speed * (1 - 0.55))
  const w10Window = (w10.count - 1) * w10.interval + slowedTravelTime
  const endgameSingleTargetDps = 3 * (65 * 1.3) + 3 * (36 * 3.2) + 2 * (28 * 1.5)
  assert.ok(
    endgameSingleTargetDps * w10Window * 0.5 > w10TotalHp,
    'Endgame 8-tower Lv3 defense must clear Wave 10 Boss wave with margin'
  )
})

test('scenes, project config, font subset and web export shell satisfy structural invariants', () => {
  const mainTscn = readGodotFile('scenes/main.tscn')
  const towerTscn = readGodotFile('scenes/tower.tscn')
  const uiTscn = readGodotFile('scenes/ui.tscn')
  const projectGodot = readGodotFile('project.godot')
  const indexHtml = fs.readFileSync(path.join(PUBLIC_GODOT_DIR, 'index.html'), 'utf8')

  // 8 unified TowerSlot instances + Slot3 moved to (220, 440) + Camera2D
  const slotInstances = mainTscn.match(
    /\[node name="Slot\d+" parent="TowerSlots" instance=ExtResource\("3"\)\]/g
  )
  assert.equal(slotInstances?.length, 8, 'main.tscn must instantiate 8 TowerSlot nodes')
  assert.match(mainTscn, /\[node name="Slot3"[\s\S]*?position = Vector2\(220, 440\)/)
  assert.match(mainTscn, /\[node name="Camera2D" type="Camera2D"/)
  assert.doesNotMatch(mainTscn, /\[node name="PathFollow2D"/)

  // Isolated CircleShape2D + ClickArea on tower.tscn
  assert.match(towerTscn, /resource_local_to_scene = true/)
  assert.match(towerTscn, /\[node name="ClickArea" type="Area2D"/)

  // PROCESS_MODE_ALWAYS on GameOverPanel and VictoryPanel
  assert.match(uiTscn, /\[node name="GameOverPanel"[\s\S]*?process_mode = 3/)
  assert.match(uiTscn, /\[node name="VictoryPanel"[\s\S]*?process_mode = 3/)

  // Expand stretch aspect
  assert.match(projectGodot, /window\/stretch\/aspect="expand"/)

  // Web shell single-threaded & bridge messages
  assert.match(indexHtml, /"ensureCrossOriginIsolationHeaders":false/)
  assert.match(indexHtml, /const GODOT_THREADS_ENABLED = false/)
  assert.match(indexHtml, /godot-td:progress/)
  assert.match(indexHtml, /godot-td:ready/)
  assert.match(indexHtml, /godot-td:error/)

  // Font subset and PCK size budgets
  const fontSize = fs.statSync(path.join(GODOT_DIR, 'fonts/NotoSansSC-Regular.ttf')).size
  const pckSize = fs.statSync(path.join(PUBLIC_GODOT_DIR, 'index.pck')).size
  assert.ok(fontSize < 512 * 1024, `Subsetted font (${fontSize} B) must be < 512 KB`)
  assert.ok(pckSize < 1024 * 1024, `Exported index.pck (${pckSize} B) must be < 1 MiB`)
})
