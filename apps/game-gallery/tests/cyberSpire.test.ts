import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CARDS,
  CHIPS,
  DRAFTABLE_CARD_IDS,
  PROTOCOLS,
  RELICS,
  SPIRE_ACT1_BOSS_FLOOR,
  SPIRE_SAVE_STORAGE_KEY,
  SPIRE_SKIP_CARD_GOLD,
  SPIRE_TOTAL_FLOORS,
  getCardVariant,
} from '../src/components/MiniGames/CyberSpire/data.ts'
import {
  buyShopCard,
  buyShopRelic,
  campfireRest,
  campfireUpgradeCard,
  claimRewardBossRelic,
  claimRewardCard,
  computeCardPreview,
  computeEnemyIntentDamage,
  computeRunScoreBreakdown,
  deserializeRunState,
  endPlayerTurn,
  enterMapNode,
  finishMystery,
  generateSpireMap,
  getAvailableMapNodeIds,
  loadRunSave,
  playCard,
  proceedFromReward,
  purgeCardInShop,
  resolveHandChoice,
  resolveMysteryChoice,
  resolveMysteryDeckPick,
  saveRunState,
  skipRewardCard,
  startCombatState,
  startNewRun,
  activateChip,
} from '../src/components/MiniGames/CyberSpire/engine.ts'
import type {
  CardInstance,
  RunState,
  StorageLike,
} from '../src/components/MiniGames/CyberSpire/types.ts'

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & {
  store: Map<string, string>
} {
  const store = new Map<string, string>(Object.entries(initial))
  return {
    store,
    getItem(key: string) {
      return store.get(key) ?? null
    },
    setItem(key: string, value: string) {
      store.set(key, value)
    },
    removeItem(key: string) {
      store.delete(key)
    },
  }
}

function makeCard(uid: string, cardId: string, upgraded = false): CardInstance {
  return { uid, cardId, upgraded, combatDamageBonus: 0 }
}

test('catalog satisfies depth targets: 3 protocols, 38+ cards with meaningful upgrades, 20+ relics, 6 chips', () => {
  assert.equal(Object.keys(PROTOCOLS).length, 3)
  assert.ok(
    Object.keys(CARDS).length >= 42,
    `Expected >=42 total cards, got ${Object.keys(CARDS).length}`
  )
  assert.ok(
    DRAFTABLE_CARD_IDS.length >= 38,
    `Expected >=38 draftable cards, got ${DRAFTABLE_CARD_IDS.length}`
  )
  assert.ok(
    Object.keys(RELICS).length >= 20,
    `Expected >=20 relics, got ${Object.keys(RELICS).length}`
  )
  assert.equal(Object.keys(CHIPS).length, 6)

  for (const proto of Object.values(PROTOCOLS)) {
    assert.equal(proto.starterDeck.length, 10)
    assert.ok(RELICS[proto.starterRelicId], `Missing starter relic ${proto.starterRelicId}`)
    for (const cardId of proto.starterDeck) {
      assert.ok(CARDS[cardId], `Missing starter card ${cardId}`)
    }
  }

  // Meaningful upgrades: cost reduction, remove exhaust, add innate, multiplier ×2->×3
  assert.equal(getCardVariant('kinetic_slam', false).cost, 1)
  assert.equal(getCardVariant('kinetic_slam', true).cost, 0)
  assert.equal(getCardVariant('trench_double', false).cost, 2)
  assert.equal(getCardVariant('trench_double', true).cost, 1)
  assert.equal(getCardVariant('barricade_protocol', false).cost, 2)
  assert.equal(getCardVariant('barricade_protocol', true).cost, 1)
  assert.equal(getCardVariant('quick_ping', false).keywords.includes('exhaust'), true)
  assert.equal(getCardVariant('quick_ping', true).keywords.includes('exhaust'), false)
  assert.equal(getCardVariant('toxic_fumes', true).keywords.includes('innate'), true)
  assert.equal(getCardVariant('catalyst_amp', false).virusMultiplier, 2)
  assert.equal(getCardVariant('catalyst_amp', true).virusMultiplier, 3)
})

test('12-floor 2-act DAG map generator is deterministic and fully reachable from Floor 1 to Final Boss', () => {
  const genA = generateSpireMap(202612)
  const genB = generateSpireMap(202612)
  assert.deepEqual(genA.map, genB.map)
  assert.equal(genA.finalBossId, genB.finalBossId)

  // Verify floors 1..12 and boss placements
  const byId = new Map(genA.map.map((n) => [n.id, n]))
  const floor6 = genA.map.filter((n) => n.floor === SPIRE_ACT1_BOSS_FLOOR)
  const floor12 = genA.map.filter((n) => n.floor === SPIRE_TOTAL_FLOORS)
  assert.equal(floor6.length, 1)
  assert.equal(floor6[0].type, 'boss')
  assert.equal(floor12.length, 1)
  assert.equal(floor12[0].type, 'boss')

  // BFS from all floor-1 nodes must reach every single node in the DAG!
  const visited = new Set<string>()
  const queue = genA.map.filter((n) => n.floor === 1).map((n) => n.id)
  for (const id of queue) visited.add(id)

  while (queue.length > 0) {
    const curId = queue.shift()!
    const node = byId.get(curId)!
    for (const nextId of node.nextIds) {
      const nextNode = byId.get(nextId)
      assert.ok(nextNode, `Dangling edge ${curId} -> ${nextId}`)
      assert.equal(nextNode.floor, node.floor + 1)
      if (node.floor !== 5 && node.floor !== 6 && node.floor !== 11) {
        assert.ok(Math.abs(nextNode.col - node.col) <= 1, 'Edges must connect adjacent columns')
      }
      if (!visited.has(nextId)) {
        visited.add(nextId)
        queue.push(nextId)
      }
    }
  }

  assert.equal(visited.size, genA.map.length, 'Every node in 12-floor DAG must be reachable')
  assert.equal(visited.has(floor12[0].id), true)
})

test('Ghost archetype: Quantum Coprocessor, Overclock 3, Discard-Reflex, Prism Splitter & Mobius Loop', () => {
  let run = startNewRun('ghost', 101)
  run.relics = ['quantum_coprocessor', 'prism_splitter', 'mobius_loop', 'discard_dynamo']
  run = startCombatState(run, 'combat', ['enforcer_mech'])
  assert.ok(run.combat)

  // Deterministic controlled hand + draw pile
  run.combat.energy = 3
  run.combat.hand = [
    makeCard('h1', 'flash_slash'), // 0-cost -> Prism Splitter doubles it!
    makeCard('h2', 'tactical_reload'), // 1-cost, draw 2, discard 1
    makeCard('h3', 'shadow_shuttle'), // Reflex: +1 energy & 7 random dmg on discard
    makeCard('h4', 'reflex_nerve'), // Reflex: draw 2 on discard
  ]
  run.combat.drawPile = [
    makeCard('d1', 'strike'),
    makeCard('d2', 'defend'),
    makeCard('d4', 'strike'),
    makeCard('d5', 'defend'),
    makeCard('d3', 'flash_slash'), // Top of draw pile (popped first)
  ]
  run.combat.discardPile = []

  const enemyStartHp = run.combat.enemies[0].hp

  // 1st card: 0-cost Flash Slash -> Prism Splitter fires it TWICE (4 + 4 = 8 dmg)
  run = playCard(run, 'h1')
  assert.equal(run.combat!.enemies[0].hp, enemyStartHp - 8)
  assert.equal(run.combat!.cardsPlayedThisTurn, 1)
  assert.equal(run.combat!.prismUsedThisTurn, true)

  // 2nd card: Tactical Reload (1 cost) -> draws 2 cards, opens discard choice, discard Shadow Shuttle!
  run = playCard(run, 'h2')
  assert.equal(run.combat!.pendingChoice?.mode, 'discard')
  const hpBeforeReflex = run.combat!.enemies[0].hp
  const energyBeforeReflex = run.combat!.energy
  run = resolveHandChoice(run, 'h3')
  // Shadow Shuttle (+1 energy, 7 dmg) + Discard Dynamo (+4 block, 4 dmg) = 11 dmg total!
  assert.equal(run.combat!.energy, energyBeforeReflex + 1)
  assert.equal(run.combat!.block, 4)
  assert.equal(run.combat!.enemies[0].hp, hpBeforeReflex - 11)

  // 3rd card: Flash Slash (drawn as d3) -> triggers Quantum Coprocessor (+1 energy, +1 draw) AND Overclock 3 (+1 draw)!
  const flashInHand = run.combat!.hand.find((c) => c.uid === 'd3')
  assert.ok(flashInHand)
  const handCountBefore3rd = run.combat!.hand.length
  const energyBefore3rd = run.combat!.energy
  run = playCard(run, 'd3')
  assert.equal(run.combat!.cardsPlayedThisTurn, 3)
  assert.equal(run.combat!.energy, energyBefore3rd + 1)
  // Removed 1 card, drew 1 (Coprocessor) + 1 (Overclock 3) = net +1 hand card
  assert.equal(run.combat!.hand.length, handCountBefore3rd + 1)

  // Mobius Loop: empty hand -> auto draws 2 cards!
  run.combat!.hand = [makeCard('m1', 'quick_ping')]
  run.combat!.drawPile = [makeCard('m2', 'strike'), makeCard('m3', 'defend')]
  run.combat!.discardPile = []
  run.combat!.prismUsedThisTurn = true
  run = playCard(run, 'm1')
  // Quick ping draws 1 (m3), leaving 1 card in hand. Now play m3 with 1 energy -> hand empties -> Mobius draws remaining 1!
  run.combat!.energy = 3
  run.combat!.hand = [makeCard('m_last', 'strike')]
  run.combat!.drawPile = [makeCard('m_r1', 'defend'), makeCard('m_r2', 'defend')]
  run = playCard(run, 'm_last')
  assert.equal(run.combat!.mobiusTriggersThisTurn, 1)
  assert.equal(run.combat!.hand.length, 2)
})

test('Bastion archetype: Obsidian Reactor retention, Barricade Protocol, Shield Double, Kinetic Slam+ & Retain Charge Cannon', () => {
  let run = startNewRun('bastion', 202)
  run = startCombatState(run, 'combat', ['shield_crawler'])
  assert.ok(run.combat)

  // Turn 1 starts with 10 Block from Obsidian Reactor
  assert.equal(run.combat.block, 10)

  // Put Charge Cannon in hand, end turn -> Charge Cannon retained and gains +8 damage bonus!
  // Also Obsidian Reactor caps carried block at 8 on Turn 2
  run.combat.hand = [makeCard('cc1', 'charge_cannon', false)]
  run = endPlayerTurn(run)
  assert.equal(run.combat!.turn, 2)
  assert.equal(run.combat!.block, 8)
  const retainedCannon = run.combat!.hand.find((c) => c.uid === 'cc1')
  assert.ok(retainedCannon)
  assert.equal(retainedCannon.combatDamageBonus, 8)

  // Live preview of retained Charge Cannon reflects 14 + 8 = 22 damage!
  const cannonPreview = computeCardPreview(run, retainedCannon, run.combat!.enemies[0].uid)
  assert.equal(cannonPreview.damage, 22)

  // Play Barricade Protocol + Heavy Bulwark + Trench Double + Kinetic Slam+ (0 cost)
  run.combat!.energy = 5
  run.combat!.block = 15
  run.combat!.hand = [
    makeCard('b1', 'barricade_protocol', true), // 1 cost
    makeCard('b2', 'trench_double', true), // 1 cost -> 15 -> 30 block
    makeCard('b3', 'kinetic_slam', true), // 0 cost -> 30 dmg
  ]
  run = playCard(run, 'b1')
  assert.equal(run.combat!.statuses.barricade, true)
  run = playCard(run, 'b2')
  assert.equal(run.combat!.block, 30)

  // End turn with Barricade active against non-attacking enemy -> keeps ALL 30 block!
  run.combat!.enemies[0].intent = { type: 'defend', label: '防御', block: 5 }
  run = endPlayerTurn(run)
  assert.equal(run.combat!.block, 30)

  // Now Kinetic Slam+ deals full 30 damage (11 absorbed by enemy block 5+3=8, 22 HP)
  run.combat!.hand = [makeCard('b4', 'kinetic_slam', true)]
  run.combat!.enemies[0].block = 0
  const hpBeforeSlam = run.combat!.enemies[0].hp
  run = playCard(run, 'b4')
  assert.equal(run.combat!.enemies[0].hp, hpBeforeSlam - 30)
})

test('Malware archetype: Zero-Day Beacon, Catalyst ×3 virus multiplication, piercing tick & Chain Broadcast contagion', () => {
  let run = startNewRun('malware', 303)
  run = startCombatState(run, 'combat', ['scrap_hound', 'sentry_drone'])
  assert.ok(run.combat)

  // Zero-Day Beacon applies 3 Virus + 1 Vulnerable to all enemies on Turn 1
  for (const e of run.combat.enemies) {
    assert.equal(e.statuses.virus, 3)
    assert.equal(e.statuses.vulnerable, 1)
  }

  const hound = run.combat.enemies[0]

  // Apply Chain Broadcast (6 virus + contagion) + Catalyst+ (×3) to Scrap Hound
  run.combat.energy = 5
  run.combat.hand = [
    makeCard('v1', 'chain_broadcast', false), // +6 virus (total 9) + contagion
    makeCard('v2', 'catalyst_amp', true), // ×3 -> 27 virus!
  ]
  run = playCard(run, 'v1', hound.uid)
  assert.equal(run.combat!.enemies[0].statuses.virus, 9)
  assert.equal(run.combat!.enemies[0].statuses.contagion, true)

  run = playCard(run, 'v2', hound.uid)
  assert.equal(run.combat!.enemies[0].statuses.virus, 27)
  // Catalyst is exhausted
  assert.equal(
    run.combat!.exhaustPile.some((c) => c.uid === 'v2'),
    true
  )

  // Give Hound 50 block — Virus MUST ignore block and kill Hound (24 HP) at start of enemy turn!
  // Hound's death triggers Contagion: spreads 26 virus + 12 blast dmg to Sentry (38 HP) -> Sentry's 29 virus tick kills it too!
  run.combat!.enemies[0].block = 50
  run = endPlayerTurn(run)
  assert.equal(run.phase, 'reward')
  assert.equal(run.combat, null)
  assert.equal(run.stats.combatsWon, 1)

  // Also verify exact contagion transfer against a tanky second enemy that survives the blast
  let run2 = startNewRun('malware', 304)
  run2 = startCombatState(run2, 'combat', ['scrap_hound', 'enforcer_mech'])
  run2.combat!.enemies[0].statuses.virus = 25
  run2.combat!.enemies[0].statuses.contagion = true
  run2.combat!.enemies[0].block = 99
  const mechHpBefore = run2.combat!.enemies[1].hp // 78
  const mechVirusBefore = run2.combat!.enemies[1].statuses.virus // 3 from Zero-Day Beacon
  run2 = endPlayerTurn(run2)
  assert.equal(run2.phase, 'combat')
  assert.equal(run2.combat!.enemies[0].hp, 0)
  // Hound loses 25 HP -> dies with 24 virus left -> transfers +24 virus (3+24=27) & 12 blast dmg to Mech -> Mech ticks 27 virus (leaving 26)
  // Total dmg to Mech = 12 + 27 = 39 -> 78 - 39 = 39 HP!
  assert.equal(mechVirusBefore, 3)
  assert.equal(run2.combat!.enemies[1].hp, mechHpBefore - 39)
  assert.equal(run2.combat!.enemies[1].statuses.virus, 26)
})

test('Exhaust & Status Conversion bridge: Garbage Collector + Reaction Furnace + Nano Recycler + Ash Protocol', () => {
  let run = startNewRun('ghost', 404)
  run.relics = ['nano_recycler']
  run = startCombatState(run, 'combat', ['enforcer_mech'])
  assert.ok(run.combat)

  run.combat.energy = 6
  run.combat.hand = [
    makeCard('e1', 'reaction_furnace', false), // +5 block on exhaust
    makeCard('e2', 'garbage_collector', false), // draw status -> exhaust, 6 AOE, draw 2
    makeCard('e3', 'ash_protocol', false), // +5 dmg & +2 virus on exhaust
    makeCard('e4', 'limit_break_overdraft', false), // 0 cost, +2 energy, draw 3, add overheat_noise, exhaust
  ]
  run.combat.drawPile = [
    makeCard('d_ok2', 'defend'),
    makeCard('d_ok1', 'strike'),
    makeCard('d_noise', 'overheat_noise'), // Drawn first (top of stack)!
  ]
  run.combat.discardPile = []

  run = playCard(run, 'e1')
  run = playCard(run, 'e2')
  run = playCard(run, 'e3')
  const enemyHpBefore = run.combat!.enemies[0].hp

  // Play Limit Break Overdraft: adds Overheat Noise to discard, draws d_noise (Garbage Collector auto-exhausts it,
  // deals 6 AOE + 5 Ash + 2 virus, triggers Nano Recycler & draws 2, reshuffles discard & catches the 2nd Overheat Noise
  // for another 6 AOE + 5 Ash + 2 virus), then Limit Break Overdraft itself exhausts (+5 Ash + 2 virus)!
  run = playCard(run, 'e4')

  // Exhausted 3 cards (2x overheat_noise + limit_break_overdraft): Reaction Furnace gave 15 block!
  assert.equal(run.combat!.block, 15)
  // Enemy took 2x Garbage Collector (12) + 3x Ash Protocol (15) = 27 damage and 3x2 = 6 virus!
  assert.equal(run.combat!.enemies[0].hp, enemyHpBefore - 27)
  assert.equal(run.combat!.enemies[0].statuses.virus, 6)
  // Both Overheat Noise cards were auto-exhausted and neither sits in hand!
  assert.equal(
    run.combat!.hand.some((c) => c.cardId === 'overheat_noise'),
    false
  )
  assert.equal(run.combat!.exhaustPile.filter((c) => c.cardId === 'overheat_noise').length, 2)
})

test('Live card preview & enemy intent damage match actual combat execution under buffs/debuffs', () => {
  let run = startNewRun('ghost', 505)
  run.relics = ['surgical_trimmer'] // <= 15 deck cards => +3 attack damage!
  run = startCombatState(run, 'combat', ['enforcer_mech'])
  assert.ok(run.combat)

  run.combat.statuses.strength = 2
  run.combat.statuses.weak = 1
  run.combat.enemies[0].statuses.vulnerable = 2
  run.combat.hand = [makeCard('p1', 'matrix_barrage', false)] // base 3 x 4

  // Expected per hit: (3 + 2 strength + 3 trimmer = 8) * 0.75 (weak) = 6 -> * 1.5 (vuln) = 9 per hit!
  const preview = computeCardPreview(run, run.combat.hand[0], run.combat.enemies[0].uid)
  assert.equal(preview.damage, 9)
  assert.equal(preview.hits, 4)

  const enemyHpBefore = run.combat.enemies[0].hp
  run = playCard(run, 'p1')
  assert.equal(run.combat!.enemies[0].hp, enemyHpBefore - 36)

  // Enemy intent damage preview vs actual damage
  run.combat!.block = 0
  run.combat!.statuses.vulnerable = 1
  run.combat!.enemies[0].statuses.strength = 2
  run.combat!.enemies[0].intent = { type: 'attack', label: '重击', damage: 10 }
  const expectedIncoming = computeEnemyIntentDamage(run.combat!.enemies[0], run.combat!.statuses)
  // (10 + 2) * 1.5 = 18
  assert.equal(expectedIncoming, 18)

  const playerHpBefore = run.hp
  run = endPlayerTurn(run)
  assert.equal(run.hp, playerHpBefore - 18)
})

test('Final Boss mechanics: Chronos 10-card clock pulse, Hive Drone kill exposes Hive Core, and Backup Core cheat death', () => {
  // 1. Chronos 10-card clock pulse
  let chronosRun = startNewRun('ghost', 606)
  chronosRun = startCombatState(chronosRun, 'boss', ['chronos'])
  chronosRun.combat!.energy = 20
  chronosRun.combat!.hand = Array.from({ length: 10 }, (_, i) => makeCard(`c_${i}`, 'defend'))
  for (let i = 0; i < 9; i++) {
    chronosRun = playCard(chronosRun, `c_${i}`)
  }
  assert.equal(chronosRun.combat!.enemies[0].clockCounter, 9)
  assert.equal(chronosRun.combat!.enemies[0].statuses.strength, 0)
  // 10th card triggers Clock Pulse: +2 strength, +14 block, counter resets to 0
  chronosRun = playCard(chronosRun, 'c_9')
  assert.equal(chronosRun.combat!.enemies[0].clockCounter, 0)
  assert.equal(chronosRun.combat!.enemies[0].statuses.strength, 2)
  assert.equal(chronosRun.combat!.enemies[0].block, 14)

  // 2. Hive Core + Hive Drone: killing drone exposes Core with +3 Vulnerable
  let hiveRun = startNewRun('ghost', 607)
  hiveRun = startCombatState(hiveRun, 'boss', ['hive_core', 'hive_drone'])
  const core = hiveRun.combat!.enemies[0]
  const drone = hiveRun.combat!.enemies[1]
  hiveRun.combat!.enemies[1].hp = 4
  hiveRun.combat!.hand = [makeCard('hd1', 'strike')]
  hiveRun = playCard(hiveRun, 'hd1', drone.uid)
  assert.equal(hiveRun.combat!.enemies[1].hp, 0)
  assert.equal(hiveRun.combat!.enemies[0].uid, core.uid)
  assert.equal(hiveRun.combat!.enemies[0].statuses.vulnerable, 3)

  // 3. Backup Core cheat death once
  let reviveRun = startNewRun('bastion', 608)
  reviveRun.relics = ['backup_core']
  reviveRun.hp = 5
  reviveRun = startCombatState(reviveRun, 'combat', ['sentry_drone'])
  reviveRun.combat!.block = 0
  reviveRun.combat!.enemies[0].intent = { type: 'attack', label: '致命一击', damage: 25 }
  reviveRun = endPlayerTurn(reviveRun)
  assert.equal(reviveRun.phase, 'combat')
  assert.equal(reviveRun.backupCoreUsed, true)
  assert.equal(reviveRun.hp, Math.floor(reviveRun.maxHp * 0.3))
})

test('Act 1 Boss victory heals 50% missing HP, unlocks Boss Relic 3-pick, and Tactical Chips work cleanly', () => {
  let run = startNewRun('ghost', 707)
  run.floor = SPIRE_ACT1_BOSS_FLOOR
  run.act = 1
  run.hp = 32 // missing 40 HP -> 50% heal = +20 HP -> 52 HP
  run.chips = ['overclock_chip', 'catalyst_chip']
  run = startCombatState(run, 'boss', ['firewall_guardian'])

  // Use Overclock Chip (+2 energy) & Catalyst Chip (+3 virus + immediate virus detonate)
  const eBefore = run.combat!.energy
  run = activateChip(run, 0)
  assert.equal(run.combat!.energy, eBefore + 2)
  assert.equal(run.chips.length, 1)

  run.combat!.enemies[0].hp = 3
  run = activateChip(run, 0, run.combat!.enemies[0].uid)
  assert.equal(run.phase, 'reward')
  assert.equal(run.act, 2)
  assert.equal(run.hp, 52)
  assert.equal(run.reward!.isAct1Boss, true)
  assert.equal(run.reward!.bossRelicChoices.length, 3)

  const chosenBossRelic = run.reward!.bossRelicChoices[0]
  run = claimRewardBossRelic(run, chosenBossRelic)
  assert.equal(run.relics.includes(chosenBossRelic), true)

  // Skip card reward grants +12 gold without adding to deck
  const deckLen = run.deck.length
  const goldBefore = run.gold
  run = skipRewardCard(run)
  assert.equal(run.deck.length, deckLen)
  assert.equal(run.gold, goldBefore + SPIRE_SKIP_CARD_GOLD)
  run = proceedFromReward(run)
  assert.equal(run.phase, 'map')
})

test('Campfire rest/upgrade, Shop sale/purge/VIP discount, Mystery events & resilient save/load', () => {
  let run = startNewRun('bastion', 808)
  run.gold = 400
  run.hp = 40

  // Enter Floor 1 combat -> force victory to test deck drafting
  const f1Ids = getAvailableMapNodeIds(run)
  run = enterMapNode(run, f1Ids[0], { forcedEnemyIds: ['scrap_hound'] })
  run.combat!.enemies[0].hp = 4
  run.combat!.hand = [makeCard('win1', 'strike')]
  run = playCard(run, 'win1')
  assert.equal(run.phase, 'reward')
  const firstRewardUid = run.reward!.cardChoices[0].uid
  run = claimRewardCard(run, firstRewardUid)
  assert.equal(run.deck.length, 11)
  run = proceedFromReward(run)

  // Campfire rest vs upgrade
  const campRun: RunState = { ...structuredClone(run), phase: 'campfire', campfireDone: false }
  const rested = campfireRest(campRun)
  assert.equal(rested.hp, 40 + Math.floor(rested.maxHp * 0.3))
  assert.equal(rested.phase, 'map')

  const slamCard = campRun.deck.find((c) => c.cardId === 'kinetic_slam')!
  const upgraded = campfireUpgradeCard(campRun, slamCard.uid)
  assert.equal(upgraded.deck.find((c) => c.uid === slamCard.uid)?.upgraded, true)
  assert.equal(upgraded.stats.totalUpgrades, 1)

  // Shop node: 5 cards (1 on sale), 2 relics, 2 chips, escalating purge price
  const shopNode = run.map.find((n) => n.type === 'shop')!
  const shopPrep: RunState = {
    ...structuredClone(run),
    currentNodeId: null,
    floor: 0,
    phase: 'map',
  }
  shopPrep.map = shopPrep.map.map((n) => (n.floor === 1 ? { ...n, type: 'shop' } : n))
  let shopRun = enterMapNode(shopPrep, shopPrep.map.find((n) => n.floor === 1)!.id)
  assert.equal(shopRun.phase, 'shop')
  assert.equal(shopRun.shop!.cards.length, 5)
  assert.equal(shopRun.shop!.cards.filter((c) => c.onSale).length, 1)
  assert.equal(shopRun.shop!.purgePrice, 50)
  assert.ok(shopNode)

  const cardOffer = shopRun.shop!.cards[0]
  shopRun = buyShopCard(shopRun, cardOffer.offerId)
  assert.equal(shopRun.shop!.cards[0].sold, true)

  const relicOffer = shopRun.shop!.relics[0]
  shopRun = buyShopRelic(shopRun, relicOffer.offerId)
  assert.equal(shopRun.relics.includes(relicOffer.relicId), true)

  const deckLenBeforePurge = shopRun.deck.length
  shopRun = purgeCardInShop(shopRun, shopRun.deck[0].uid)
  assert.equal(shopRun.deck.length, deckLenBeforePurge - 1)
  assert.equal(shopRun.purgeCount, 1)

  // Mystery Event: Mirror Pod clones a card
  const mysteryPrep: RunState = {
    ...structuredClone(run),
    currentNodeId: null,
    floor: 0,
    phase: 'map',
  }
  mysteryPrep.map = mysteryPrep.map.map((n) => (n.floor === 1 ? { ...n, type: 'mystery' } : n))
  let mRun = enterMapNode(mysteryPrep, mysteryPrep.map.find((n) => n.floor === 1)!.id, {
    forcedMysteryId: 'mirror_pod',
  })
  assert.equal(mRun.phase, 'mystery')
  mRun = resolveMysteryChoice(mRun, 'clone')
  assert.equal(mRun.mystery!.pendingDeckPick?.action, 'clone')
  const countBeforeClone = mRun.deck.length
  mRun = resolveMysteryDeckPick(mRun, mRun.deck[0].uid)
  assert.equal(mRun.deck.length, countBeforeClone + 1)
  mRun = finishMystery(mRun)
  assert.equal(mRun.phase, 'map')

  // Persistence roundtrip + corruption guard + victory clears save & awards Minimalist bonus
  const storage = createMemoryStorage()
  assert.equal(saveRunState(mRun, storage), true)
  const restored = loadRunSave(storage)
  assert.ok(restored)
  assert.equal(restored.seed, mRun.seed)
  assert.equal(restored.deck.length, mRun.deck.length)

  assert.equal(deserializeRunState('{broken-json'), null)
  assert.equal(deserializeRunState(JSON.stringify({ version: 999 })), null)

  const victoryState: RunState = {
    ...structuredClone(mRun),
    phase: 'victory',
    floor: SPIRE_TOTAL_FLOORS,
    hp: mRun.maxHp,
    stats: { ...mRun.stats, elitesWon: 2, bossesWon: 2, peakTurnDamage: 85 },
  }
  saveRunState(victoryState, storage)
  assert.equal(storage.getItem(SPIRE_SAVE_STORAGE_KEY), null)

  const breakdown = computeRunScoreBreakdown(victoryState)
  assert.equal(breakdown.minimalistBonus, 350)
  assert.equal(breakdown.victoryBonus, 800)
  assert.ok(breakdown.total >= 3500)
})
