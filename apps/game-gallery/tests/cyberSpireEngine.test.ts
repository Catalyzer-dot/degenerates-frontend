import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ALL_POTION_IDS,
  ALL_RELIC_IDS,
  ALL_UPGRADEABLE_CARD_IDS,
  CARD_DEFS,
  COLLECTIBLE_CARD_IDS,
  CYBER_SPIRE_SAVE_KEY,
  KEYWORD_GLOSSARY,
  SKIP_CARD_GOLD_BONUS,
  buyShopCard,
  calculateAttackDamage,
  campfirePurifyCard,
  campfireRest,
  campfireUpgradeCard,
  chooseEventOption,
  claimRewardGold,
  computeEnemyIntentPreview,
  computeRunScore,
  computeTotalIncomingDamage,
  createNewRun,
  endPlayerTurn,
  enterMapNode,
  finishRewardsAndReturnToMap,
  generateSpireMap,
  getCardDef,
  getEffectiveCardCost,
  getReachableNodeIds,
  isCardPlayable,
  loadSavedRunState,
  playCard,
  removeCardAtShop,
  resolvePendingCardSelection,
  saveRunState,
  skipRewardCard,
  startCombatEncounter,
  activatePotion,
  type CardInstance,
  type RunState,
  type StorageLike,
} from '../src/components/MiniGames/cyberSpireEngine.ts'

function createMemoryStorage(
  initial: Record<string, string> = {}
): StorageLike & { store: Map<string, string> } {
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

function makeDeck(specs: Array<[string, boolean?]>): CardInstance[] {
  return specs.map(([defId, upgraded = false], idx) => ({
    uid: `sim-c-${idx + 1}`,
    defId,
    upgraded,
  }))
}

/** Simple deterministic headless combat bot that plays valid cards smartly and ends turns */
function simulateCombatHeadless(
  initialRun: RunState,
  priorityOrder: readonly string[],
  maxTurns = 35
): { run: RunState; turns: number } {
  let run = initialRun
  let turns = 0

  while (
    run.phase === 'combat' &&
    run.combat &&
    run.combat.resolved === 'ongoing' &&
    turns < maxTurns
  ) {
    let safetySteps = 0
    while (
      run.phase === 'combat' &&
      run.combat &&
      run.combat.resolved === 'ongoing' &&
      safetySteps < 60
    ) {
      safetySteps += 1
      const combat = run.combat

      // Resolve any pending selection cleanly
      if (combat.pendingSelection) {
        const sel = combat.pendingSelection
        if (sel.kind === 'seek_draw') {
          const target =
            combat.drawPile.find((c) => priorityOrder.includes(c.defId)) ?? combat.drawPile[0]
          if (!target) break
          run = resolvePendingCardSelection(run, target.uid)
          continue
        }
        // Exhaust or discard status cards first, else lowest priority card
        const statusCard = combat.hand.find((c) => getCardDef(c.defId).type === 'status')
        const fallback = combat.hand[combat.hand.length - 1]
        const chosen = statusCard ?? fallback
        if (!chosen) break
        run = resolvePendingCardSelection(run, chosen.uid)
        continue
      }

      const playable = combat.hand.filter((c) => isCardPlayable(c, combat))
      if (playable.length === 0) break

      // Sort playable cards by priority list, then powers -> skills -> attacks
      playable.sort((a, b) => {
        const pa = priorityOrder.indexOf(a.defId)
        const pb = priorityOrder.indexOf(b.defId)
        const ra = pa === -1 ? 999 : pa
        const rb = pb === -1 ? 999 : pb
        if (ra !== rb) return ra - rb
        return getEffectiveCardCost(a) - getEffectiveCardCost(b)
      })

      // Avoid wasting catalyst when target has 0 virus
      const aliveEnemy = combat.enemies.find((e) => e.hp > 0)
      if (!aliveEnemy) break

      const chosen = playable.find((c) => {
        if (c.defId === 'malicious_catalyst' && aliveEnemy.virus < 5) return false
        if (c.defId === 'kernel_detonate' && aliveEnemy.virus < 4) return false
        if (c.defId === 'armor_double' && combat.player.block < 8) return false
        if (c.defId === 'shield_slam' && combat.player.block < 6) return false
        return true
      })
      if (!chosen) break

      run = playCard(run, chosen.uid, aliveEnemy.uid)
    }

    if (run.phase === 'combat' && run.combat && run.combat.resolved === 'ongoing') {
      turns += 1
      run = endPlayerTurn(run)
    }
  }

  return { run, turns }
}

test('1. Catalog integrity: 34 upgradeable cards, 18 relics, 4 potions, compact 10-card starter deck', () => {
  assert.equal(ALL_UPGRADEABLE_CARD_IDS.length, 34)
  assert.equal(COLLECTIBLE_CARD_IDS.length, 30) // 34 - 4 starter defs
  assert.equal(ALL_RELIC_IDS.length, 18)
  assert.equal(ALL_POTION_IDS.length, 4)
  assert.ok(Object.keys(KEYWORD_GLOSSARY).length >= 12)

  // Every upgradeable card must have a defined upgradeNote and non-empty upgradedDesc
  for (const id of ALL_UPGRADEABLE_CARD_IDS) {
    const def = CARD_DEFS[id]
    assert.ok(def.upgradeNote.length > 0, `${id} missing upgradeNote`)
    assert.ok(def.upgradedDesc.length > 0, `${id} missing upgradedDesc`)
  }

  const run = createNewRun(42)
  assert.equal(run.deck.length, 10)
  assert.deepEqual(run.relics, ['nano_reflow'])
  assert.equal(run.deck.filter((c) => c.defId === 'pulse_strike').length, 4)
  assert.equal(run.deck.filter((c) => c.defId === 'phase_shield').length, 4)
  assert.equal(run.deck.filter((c) => c.defId === 'armor_breaker').length, 1)
  assert.equal(run.deck.filter((c) => c.defId === 'overclock_warmup').length, 1)
})

test('2. Draw/discard/reshuffle card conservation and Innate Turn-1 opening hand guarantee', () => {
  let run = createNewRun(101)
  // Upgrade overclock_warmup so it gains Innate
  run = {
    ...run,
    deck: run.deck.map((c) => (c.defId === 'overclock_warmup' ? { ...c, upgraded: true } : c)),
  }
  run = startCombatEncounter(run, ['patrol_drone'], 'combat')
  assert.ok(run.combat)
  assert.equal(run.combat.hand.length, 5)
  assert.equal(run.combat.drawPile.length, 5)
  assert.equal(run.combat.discardPile.length, 0)
  // Innate card MUST be in opening Turn 1 hand
  assert.ok(
    run.combat.hand.some((c) => c.defId === 'overclock_warmup' && c.upgraded),
    'Innate overclock_warmup+ must appear in Turn 1 hand'
  )

  // End Turn 1 -> draw Turn 2 (5 left), End Turn 2 -> reshuffle discard to draw Turn 3
  run = endPlayerTurn(run)
  assert.equal(run.combat!.turn, 2)
  assert.equal(run.combat!.hand.length, 5)
  assert.equal(run.combat!.drawPile.length, 0)
  assert.equal(run.combat!.discardPile.length, 5)

  run = endPlayerTurn(run)
  assert.equal(run.combat!.turn, 3)
  const totalCards =
    run.combat!.hand.length +
    run.combat!.drawPile.length +
    run.combat!.discardPile.length +
    run.combat!.exhaustPile.length
  assert.equal(totalCards, 10)
  assert.equal(run.combat!.hand.length, 5)
})

test('3. Energy deduction, unplayable card rejection, and 0-cost card playability', () => {
  let run = createNewRun(77)
  run = {
    ...run,
    deck: makeDeck([
      ['armor_breaker', false], // 2 energy
      ['armor_breaker', false], // 2 energy
      ['overclock_warmup', false], // 0 energy
      ['status_dazed', false], // unplayable
      ['pulse_strike', false], // 1 energy
    ]),
  }
  run = startCombatEncounter(run, ['patrol_drone'], 'combat')
  const enemyUid = run.combat!.enemies[0].uid

  // Status card cannot be played
  const dazed = run.combat!.hand.find((c) => c.defId === 'status_dazed')!
  assert.equal(isCardPlayable(dazed, run.combat!), false)
  const afterDazedAttempt = playCard(run, dazed.uid, enemyUid)
  assert.equal(afterDazedAttempt, run)

  // Play 2-cost armor_breaker -> 1 energy left
  const breaker1 = run.combat!.hand.find((c) => c.defId === 'armor_breaker')!
  run = playCard(run, breaker1.uid, enemyUid)
  assert.equal(run.combat!.player.energy, 1)

  // Second 2-cost armor_breaker cannot be played with 1 energy
  const breaker2 = run.combat!.hand.find((c) => c.defId === 'armor_breaker')!
  assert.equal(isCardPlayable(breaker2, run.combat!), false)

  // 0-cost overclock_warmup is still playable and keeps energy at 1
  const warmup = run.combat!.hand.find((c) => c.defId === 'overclock_warmup')!
  assert.equal(isCardPlayable(warmup, run.combat!), true)
  run = playCard(run, warmup.uid)
  assert.equal(run.combat!.player.energy, 1)
  assert.equal(run.combat!.player.block, 2)
})

test('4. Multi-hit Strength scaling, Weak/Vulnerable math, and Ironclad Boss Reactive Armor', () => {
  // Exact formula verification: (base + str) * 0.75 (weak) * 1.5 (vuln) floored each step
  assert.equal(calculateAttackDamage(6, 0, 0, 0), 6)
  assert.equal(calculateAttackDamage(6, 3, 0, 1), 13) // floor(9 * 1.5) = 13
  assert.equal(calculateAttackDamage(10, 0, 1, 0), 7) // floor(10 * 0.75) = 7
  assert.equal(calculateAttackDamage(10, 2, 1, 1), 13) // floor(12*0.75)=9 -> floor(9*1.5)=13

  let run = createNewRun(99)
  run = {
    ...run,
    deck: makeDeck([
      ['neural_surge', true], // +3 strength (1 cost)
      ['armor_breaker', true], // 1 cost: 10+3=13 dmg + 3 vuln
      ['pulse_burst', true], // 1 cost: 4 hits of (3+3)*1.5 = 9 dmg each!
      ['phase_shield', false],
      ['phase_shield', false],
    ]),
  }
  run = startCombatEncounter(run, ['ironclad_core'], 'boss')
  const boss = run.combat!.enemies[0]
  assert.equal(boss.reactiveArmor, 2)

  // Play Neural Surge+ (+3 Str)
  const surge = run.combat!.hand.find((c) => c.defId === 'neural_surge')!
  run = playCard(run, surge.uid)
  assert.equal(run.combat!.player.strength, 3)

  // Play Armor Breaker+ -> 13 dmg, boss gains 2 reactive armor block & 3 vuln
  const breaker = run.combat!.hand.find((c) => c.defId === 'armor_breaker')!
  run = playCard(run, breaker.uid, boss.uid)
  assert.equal(run.combat!.enemies[0].hp, 112 - 13)
  assert.equal(run.combat!.enemies[0].block, 2)
  assert.equal(run.combat!.enemies[0].vulnerable, 3)

  // Play Pulse Burst+ (4 hits, each 9 dmg, each hit vs 2 reactive armor block -> 7 HP dmg per hit = 28 HP dmg!)
  const burst = run.combat!.hand.find((c) => c.defId === 'pulse_burst')!
  run = playCard(run, burst.uid, boss.uid)
  assert.equal(run.combat!.enemies[0].hp, 112 - 13 - 28)
  assert.equal(run.combat!.enemies[0].block, 2)
})

test('5. Fortress archetype: Barricade+ retains unlimited block, Armor Double+ loops, 0-cost Shield Slam+ nukes', () => {
  let run = createNewRun(202)
  run = {
    ...run,
    deck: makeDeck([
      ['phase_barricade', true], // 1 cost, unlimited retain
      ['orbital_aegis', false], // 2 cost, +24 block
      ['armor_double', true], // 1 cost, does NOT exhaust
      ['shield_slam', true], // 0 cost, deals block damage
      ['phase_shield', false],
    ]),
  }
  run = startCombatEncounter(run, ['ironclad_core'], 'boss')
  const bossUid = run.combat!.enemies[0].uid

  run = playCard(run, run.combat!.hand.find((c) => c.defId === 'phase_barricade')!.uid)
  run = playCard(run, run.combat!.hand.find((c) => c.defId === 'orbital_aegis')!.uid)
  assert.equal(run.combat!.player.block, 24)
  assert.equal(run.combat!.player.barricadeLevel, 2)

  // End Turn 1 (Boss uses Fortify: 0 damage). Next turn player MUST still have all 24 block!
  run = endPlayerTurn(run)
  assert.equal(run.combat!.player.block, 24)

  // Now play Armor Double+ -> 48 block, and card goes to discard (not exhaust!)
  const dbl = run.combat!.hand.find((c) => c.defId === 'armor_double')!
  run = playCard(run, dbl.uid)
  assert.equal(run.combat!.player.block, 48)
  assert.ok(run.combat!.discardPile.some((c) => c.defId === 'armor_double'))

  // Play 0-cost Shield Slam+ -> 48 damage (14 absorbed by Boss Fortify block -> 34 HP damage)
  const slam = run.combat!.hand.find((c) => c.defId === 'shield_slam')!
  run = playCard(run, slam.uid, bossUid)
  assert.equal(run.combat!.enemies[0].hp, 112 - (48 - 14))
})

test('6. Virus archetype: pierces Block, Catalyst+ triples, Kernel Detonate refunds 2 energy on kill, Venom Funnel transfers', () => {
  let run = createNewRun(303)
  run = {
    ...run,
    relics: ['nano_reflow', 'venom_funnel', 'bio_amplifier'],
    deck: makeDeck([
      ['trojan_inject', true], // 1 cost: 7 + 1 (bio_amp) = 8 virus
      ['malicious_catalyst', true], // 1 cost: ×3 virus!
      ['kernel_detonate', false], // 1 cost: pierce virus dmg, +2 energy on kill
      ['phase_shield', false],
      ['phase_shield', false],
    ]),
  }
  run = startCombatEncounter(run, ['shield_sentinel', 'charge_cannon'], 'combat')
  // Venom Funnel gives 4 virus to both at start
  assert.equal(run.combat!.enemies[0].virus, 4)
  assert.equal(run.combat!.enemies[1].virus, 4)

  // Give charge_cannon (24 HP) 20 Block to prove Virus & Detonate pierce Block!
  run = {
    ...run,
    combat: {
      ...run.combat!,
      enemies: run.combat!.enemies.map((e, i) => (i === 1 ? { ...e, block: 20 } : e)),
    },
  }
  const cannonUid = run.combat!.enemies[1].uid

  // Trojan Inject+ -> 4 + (7 + 1 bio_amp) = 12 virus
  run = playCard(run, run.combat!.hand.find((c) => c.defId === 'trojan_inject')!.uid, cannonUid)
  assert.equal(run.combat!.enemies[1].virus, 12)

  // Malicious Catalyst+ -> 12 * 3 = 36 virus!
  run = playCard(
    run,
    run.combat!.hand.find((c) => c.defId === 'malicious_catalyst')!.uid,
    cannonUid
  )
  assert.equal(run.combat!.enemies[1].virus, 36)

  // Kernel Detonate -> deals 36 piercing damage ignoring 20 Block, kills 24 HP cannon,
  // refunds +2 energy, AND Venom Funnel transfers 36 virus to Shield Sentinel (4 + 36 = 40)!
  run = playCard(run, run.combat!.hand.find((c) => c.defId === 'kernel_detonate')!.uid, cannonUid)
  assert.equal(run.combat!.enemies[1].hp, 0)
  assert.equal(run.combat!.player.energy, 2) // 3 - 3 + 2 refund
  assert.equal(run.combat!.enemies[0].virus, 40)

  // End Turn -> Shield Sentinel (30 HP) takes 40 piercing virus damage at its turn start and dies -> Victory!
  run = endPlayerTurn(run)
  assert.equal(run.phase, 'reward')
  assert.equal(run.stats.combatsWon, 1)
})

test('7. Exhaust synergy: Furnace Recycle burns Status card, triggers Ash Protocol + Ember Core + bonus energy/draw', () => {
  let run = createNewRun(404)
  run = {
    ...run,
    relics: ['nano_reflow', 'ember_core'],
    deck: makeDeck([
      ['ash_protocol', true], // Innate, 1 cost: +6 block & 8 random dmg per exhaust
      ['furnace_recycle', false], // 1 cost: +9 block, exhaust 1 hand card; if status -> +1 draw & +1 energy
      ['status_burn', false],
      ['pulse_strike', false],
      ['phase_shield', false],
      ['pulse_strike', false],
      ['pulse_strike', false],
    ]),
  }
  run = startCombatEncounter(run, ['hunter_mk2'], 'elite')
  // Put ash_protocol, furnace_recycle, status_burn, pulse_strike directly in hand for deterministic verification
  const burnCard = [...run.combat!.hand, ...run.combat!.drawPile].find(
    (c) => c.defId === 'status_burn'
  )!
  const ashCard = [...run.combat!.hand, ...run.combat!.drawPile].find(
    (c) => c.defId === 'ash_protocol'
  )!
  const furnCard = [...run.combat!.hand, ...run.combat!.drawPile].find(
    (c) => c.defId === 'furnace_recycle'
  )!
  const rest = [...run.combat!.hand, ...run.combat!.drawPile].filter(
    (c) => c.uid !== burnCard.uid && c.uid !== ashCard.uid && c.uid !== furnCard.uid
  )
  run = {
    ...run,
    combat: {
      ...run.combat!,
      hand: [ashCard, furnCard, burnCard, rest[0]],
      drawPile: rest.slice(1),
    },
  }

  run = playCard(run, ashCard.uid) // energy 2
  run = playCard(run, furnCard.uid) // energy 1, +9 block, opens exhaust_hand selection
  assert.equal(run.combat!.pendingSelection?.kind, 'exhaust_hand')

  // Choose status_burn to exhaust -> Ash Protocol (+6 block, 8 dmg), Ember Core (+1 draw), Furnace bonus (+1 energy, +1 draw)
  run = resolvePendingCardSelection(run, burnCard.uid)
  assert.equal(run.combat!.pendingSelection, null)
  assert.equal(run.combat!.player.block, 9 + 6)
  assert.equal(run.combat!.player.energy, 2) // 1 + 1 bonus from burning status!
  assert.equal(run.combat!.enemies[0].hp, 64 - 8)
  assert.equal(run.combat!.exhaustPile.length, 1)
  assert.equal(run.combat!.hand.length, 3) // 1 remaining + 1 ember_core + 1 furnace status bonus
})

test('8. Universal tactical cards: Holo Mirror double-plays, Precision Seek+ fetches with -1 cost, Compute Overload works', () => {
  let run = createNewRun(505)
  run = {
    ...run,
    deck: makeDeck([
      ['holo_mirror', false], // 1 cost exhaust
      ['pulse_strike', true], // 1 cost 9 dmg -> doubled to 18!
      ['precision_seek', true], // 0 cost innate: seek from draw pile & -1 cost
      ['compute_overload', false], // 0 cost: -3 HP, +2 energy, draw 2, add Burn to discard
      ['phase_shield', false],
      ['armor_breaker', false], // 2 cost in draw pile -> sought at 1 cost!
    ]),
  }
  run = startCombatEncounter(run, ['hunter_mk2'], 'elite')
  const enemyUid = run.combat!.enemies[0].uid

  // Put armor_breaker in drawPile and the rest in hand
  const all = [...run.combat!.hand, ...run.combat!.drawPile]
  const breaker = all.find((c) => c.defId === 'armor_breaker')!
  const others = all.filter((c) => c.uid !== breaker.uid)
  run = {
    ...run,
    combat: { ...run.combat!, hand: others, drawPile: [breaker] },
  }

  // Holo Mirror + Pulse Strike+ = 18 damage!
  run = playCard(run, others.find((c) => c.defId === 'holo_mirror')!.uid)
  run = playCard(run, others.find((c) => c.defId === 'pulse_strike')!.uid, enemyUid)
  assert.equal(run.combat!.enemies[0].hp, 64 - 18)

  // Precision Seek+ fetches single card from drawPile automatically with -1 cost (2 -> 1)!
  run = playCard(run, others.find((c) => c.defId === 'precision_seek')!.uid)
  const fetchedBreaker = run.combat!.hand.find((c) => c.defId === 'armor_breaker')!
  assert.ok(fetchedBreaker)
  assert.equal(getEffectiveCardCost(fetchedBreaker), 1)

  // Compute Overload: -3 HP, +2 energy, injects Burn into discardPile
  const hpBefore = run.hp
  const energyBefore = run.combat!.player.energy
  run = playCard(run, others.find((c) => c.defId === 'compute_overload')!.uid)
  assert.equal(run.hp, hpBefore - 3)
  assert.equal(run.combat!.player.energy, energyBefore + 2)
  assert.ok(run.combat!.discardPile.some((c) => c.defId === 'status_burn'))
})

test('9. Relic hooks: Shuriken, Fan Shield, Zero Anchor, Capacitor Bank, Holo Prism, Quantum Pyramid, Dual Coprocessor', () => {
  let run = createNewRun(606)
  run = {
    ...run,
    relics: [
      'nano_reflow',
      'shuriken_chip',
      'fan_shield',
      'zero_anchor',
      'capacitor_bank',
      'holo_prism',
      'quantum_pyramid',
      'dual_coprocessor',
    ],
    deck: makeDeck([
      ['swift_thrust', false], // 0 cost atk
      ['swift_thrust', false], // 0 cost atk
      ['swift_thrust', false], // 0 cost atk -> triggers Shuriken (+1 str) & Fan (+4 block)!
      ['blade_storm', false], // 2 cost atk -> Dual Coprocessor doubles it (5*2 * 2 = 4 hits)!
      ['phase_shield', false], // kept in hand by Quantum Pyramid!
    ]),
  }
  run = startCombatEncounter(run, ['ironclad_core'], 'boss')
  const bossUid = run.combat!.enemies[0].uid

  // Zero Anchor -> 10 starting block; Holo Prism -> 4 max energy & 1 Dazed in draw pile
  assert.equal(run.combat!.player.block, 10)
  assert.equal(run.combat!.player.maxEnergy, 4)
  assert.equal(run.combat!.player.energy, 4)

  // Ensure our 5 non-dazed cards are in hand
  const all = [...run.combat!.hand, ...run.combat!.drawPile]
  const dazed = all.find((c) => c.defId === 'status_dazed')!
  assert.ok(dazed, 'Holo Prism must inject 1 Dazed')
  run = {
    ...run,
    combat: { ...run.combat!, hand: all.filter((c) => c.uid !== dazed.uid), drawPile: [dazed] },
  }

  // Play 3 swift_thrusts -> Shuriken +1 Str, Fan Shield +4 Block (10 -> 14)
  for (let i = 0; i < 3; i++) {
    const t = run.combat!.hand.find((c) => c.defId === 'swift_thrust')!
    run = playCard(run, t.uid, bossUid)
  }
  assert.equal(run.combat!.player.strength, 1)
  assert.equal(run.combat!.player.block, 14)

  // Play 2-cost blade_storm -> Dual Coprocessor fires it TWICE (energy 4 -> 2)
  const hpBeforeStorm = run.combat!.enemies[0].hp
  const storm = run.combat!.hand.find((c) => c.defId === 'blade_storm')!
  run = playCard(run, storm.uid, bossUid)
  assert.equal(run.combat!.player.energy, 2)
  // 4 hits of (5 + 1 str) = 6 dmg each against 2 reactive armor block -> 4 HP dmg per hit = 16 HP dmg!
  assert.equal(run.combat!.enemies[0].hp, hpBeforeStorm - 16)

  // End turn with 2 unspent energy and 1 phase_shield in hand:
  // Capacitor Bank carries 1 energy (next turn 4 + 1 = 5), Quantum Pyramid retains phase_shield!
  run = endPlayerTurn(run)
  assert.equal(run.combat!.player.energy, 5)
  assert.ok(run.combat!.hand.some((c) => c.defId === 'phase_shield'))
})

test('10. Live Enemy Intent updates dynamically with Weak & Neural Paralysis temp strength drop, then restores next turn', () => {
  let run = createNewRun(707)
  run = {
    ...run,
    deck: makeDeck([
      ['neural_paralysis', true], // 1 cost: +2 weak, -4 enemy strength this turn
      ['phase_shield', false],
      ['phase_shield', false],
      ['phase_shield', false],
      ['phase_shield', false],
    ]),
  }
  run = startCombatEncounter(run, ['hunter_mk2'], 'elite')
  // Turn 1 intent: 高速连斩 5x2 = 10 total
  const beforePreview = computeEnemyIntentPreview(run.combat!.enemies[0], run.combat!.player)
  assert.equal(beforePreview.perHitDamage, 5)
  assert.equal(beforePreview.hits, 2)
  assert.equal(beforePreview.totalDamage, 10)
  assert.equal(computeTotalIncomingDamage(run.combat!), 10)

  // Play Neural Paralysis+: enemy strength -4 & Weak 2 -> (5 - 4) * 0.75 = 0 per hit!
  const para = run.combat!.hand.find((c) => c.defId === 'neural_paralysis')!
  run = playCard(run, para.uid)
  const afterPreview = computeEnemyIntentPreview(run.combat!.enemies[0], run.combat!.player)
  assert.equal(afterPreview.perHitDamage, 0)
  assert.equal(computeTotalIncomingDamage(run.combat!), 0)

  // End turn -> player takes 0 HP damage, and enemy temp strength restores to 0!
  const hpBefore = run.hp
  run = endPlayerTurn(run)
  assert.equal(run.hp, hpBefore)
  assert.equal(run.combat!.enemies[0].strength, 0)
})

test('11. Tactical Patches (Potions) apply effects and respect 3-slot cap', () => {
  let run = createNewRun(808)
  run = {
    ...run,
    hp: 50,
    potions: ['nano_medkit', 'compute_serum', 'bastion_gel'],
  }
  run = startCombatEncounter(run, ['patrol_drone'], 'combat')

  run = activatePotion(run, 0) // nano_medkit: +18 HP -> 68
  assert.equal(run.hp, 68)
  assert.equal(run.potions.length, 2)

  run = activatePotion(run, 0) // compute_serum: +2 energy, +2 draw
  assert.equal(run.combat!.player.energy, 5)
  assert.equal(run.combat!.hand.length, 7)

  run = activatePotion(run, 0) // bastion_gel: +16 block
  assert.equal(run.combat!.player.block, 16)
  assert.equal(run.potions.length, 0)
})

test('12. Deck sculpting: Reward Skip (+12g), Shop escalating removal + 25% voucher, Campfire Rest/Upgrade/Purify', () => {
  // Reward skip bonus
  let run = createNewRun(909)
  run = startCombatEncounter(run, ['toxin_wasp'], 'combat')
  // Kill enemy quickly via forced HP = 1
  run = {
    ...run,
    combat: { ...run.combat!, enemies: [{ ...run.combat!.enemies[0], hp: 1 }] },
  }
  const strike = run.combat!.hand.find((c) => c.defId === 'pulse_strike') ?? run.combat!.hand[0]
  if (strike.defId === 'pulse_strike') {
    run = playCard(run, strike.uid, run.combat!.enemies[0].uid)
  } else {
    // Ensure we play an attack
    run = { ...run, combat: { ...run.combat!, hand: [makeDeck([['pulse_strike']])[0]] } }
    run = playCard(run, run.combat!.hand[0].uid, run.combat!.enemies[0].uid)
  }
  assert.equal(run.phase, 'reward')
  const goldBefore = run.gold
  run = claimRewardGold(run)
  const rewardGold = run.reward!.gold
  run = skipRewardCard(run)
  assert.equal(run.gold, goldBefore + rewardGold + SKIP_CARD_GOLD_BONUS)
  run = finishRewardsAndReturnToMap(run)
  assert.equal(run.phase, 'map')

  // Shop buy & escalating removal with Data Voucher (25% off)
  let shopRun = createNewRun(910)
  shopRun = {
    ...shopRun,
    gold: 400,
    relics: ['nano_reflow', 'data_voucher'],
  }
  // Force enter a shop node on floor 2 by navigating directly
  const shopNode = shopRun.map.find((n) => n.type === 'shop')!
  shopRun = { ...shopRun, currentNodeId: null, floor: 0 }
  // Make shopNode reachable for test
  shopRun = {
    ...shopRun,
    map: shopRun.map.map((n) => (n.floor === 1 ? { ...n, nextIds: [shopNode.id] } : n)),
  }
  const f1Node = shopRun.map.find((n) => n.floor === 1)!
  shopRun = { ...shopRun, currentNodeId: f1Node.id, floor: 1 }
  shopRun = enterMapNode(shopRun, shopNode.id)
  assert.equal(shopRun.phase, 'shop')
  // 50 * 0.75 = 38
  assert.equal(shopRun.shop!.removePrice, 38)
  const firstOffer = shopRun.shop!.cards[0]
  shopRun = buyShopCard(shopRun, firstOffer.uid)
  assert.equal(shopRun.deck.length, 11)
  shopRun = removeCardAtShop(shopRun, shopRun.deck[0].uid)
  assert.equal(shopRun.deck.length, 10)
  assert.equal(shopRun.shopRemovalCount, 1)

  // Campfire Rest, Upgrade, Purify
  let campRun = createNewRun(911)
  campRun = { ...campRun, phase: 'campfire', hp: 40 }
  const rested = campfireRest(campRun)
  assert.equal(rested.hp, 40 + Math.round(campRun.maxHp * 0.3))
  assert.equal(rested.phase, 'map')

  const upgraded = campfireUpgradeCard(campRun, campRun.deck[0].uid)
  assert.equal(upgraded.deck[0].upgraded, true)
  assert.equal(upgraded.phase, 'map')

  const purified = campfirePurifyCard(campRun, campRun.deck[0].uid)
  assert.equal(purified.hp, 34)
  assert.equal(purified.deck.length, 9)
  assert.equal(purified.phase, 'map')
})

test('13. 12-Floor Branching Planar DAG Map connectivity across multiple seeds', () => {
  for (const seed of [1, 42, 1337, 99999]) {
    const { map } = generateSpireMap(seed)
    assert.equal(map.length, 30) // 9 three-lane floors (27) + 3 boss floors (3)

    // Bosses strictly at floors 4, 8, 12
    const bosses = map.filter((n) => n.type === 'boss').map((n) => n.floor)
    assert.deepEqual(bosses, [4, 8, 12])

    // Every floor 2..12 node has >= 1 incoming edge
    const incoming = new Set<string>()
    for (const node of map) {
      for (const nxt of node.nextIds) incoming.add(nxt)
    }
    for (const node of map) {
      if (node.floor > 1) {
        assert.ok(incoming.has(node.id), `Seed ${seed}: node ${node.id} unreachable`)
      }
      if (node.floor < 12) {
        assert.ok(node.nextIds.length >= 1, `Seed ${seed}: node ${node.id} is a dead end`)
      }
    }

    // BFS from every Floor 1 node reaches Floor 12 Boss
    const finalBossId = 'f12-boss'
    const byId = new Map(map.map((n) => [n.id, n]))
    for (const start of map.filter((n) => n.floor === 1)) {
      const visited = new Set<string>([start.id])
      const queue = [start.id]
      while (queue.length > 0) {
        const cur = byId.get(queue.shift()!)!
        for (const nxt of cur.nextIds) {
          if (!visited.has(nxt)) {
            visited.add(nxt)
            queue.push(nxt)
          }
        }
      }
      assert.ok(visited.has(finalBossId), `Seed ${seed}: ${start.id} cannot reach Final Boss`)
    }

    // Initial reachable nodes are all 3 Floor-1 nodes
    const run = createNewRun(seed)
    assert.equal(getReachableNodeIds(run).length, 3)
  }
})

test('14. Auto-Save round-trip, corrupted storage tolerance, event execution, and score computation', () => {
  const storage = createMemoryStorage()
  let run = createNewRun(1234)
  run = { ...run, gold: 180, floor: 5, act: 2 }

  assert.equal(saveRunState(run, storage), true)
  const loaded = loadSavedRunState(storage)
  assert.ok(loaded)
  assert.equal(loaded.gold, 180)
  assert.equal(loaded.floor, 5)

  // Corrupted JSON degrades safely
  const broken = createMemoryStorage({ [CYBER_SPIRE_SAVE_KEY]: '{broken-json' })
  assert.equal(loadSavedRunState(broken), null)

  // Victory run clears resumable save & awards +1500 victory bonus
  const victoryRun: RunState = {
    ...run,
    phase: 'victory',
    stats: {
      ...run.stats,
      floorsCleared: 12,
      elitesDefeated: 3,
      bossesDefeated: 3,
      perfectCombats: 2,
    },
  }
  assert.equal(saveRunState(victoryRun, storage), false)
  assert.equal(loadSavedRunState(storage), null)
  assert.ok(computeRunScore(victoryRun) > 5000)

  // Event node resolution works cleanly
  const eventRun: RunState = {
    ...createNewRun(2026),
    phase: 'event',
    floor: 2,
    activeEvent: {
      eventId: 'abandoned_pod',
      title: '废弃空投补给舱',
      subtitle: 'test',
      body: 'test',
      options: [{ id: 'max_hp', label: 'max hp', detail: '+10 max hp' }],
      resolvedText: null,
    },
  }
  const afterEv = chooseEventOption(eventRun, 'max_hp')
  assert.equal(afterEv.maxHp, eventRun.maxHp + 10)
  assert.ok(afterEv.activeEvent?.resolvedText)
})

test('15. Headless Balance Sim: Overclock Cycle deck defeats Act 3 Final Boss (Singularity Nexus 220 HP)', () => {
  let run = createNewRun(777)
  run = {
    ...run,
    floor: 12,
    act: 3,
    hp: 76,
    maxHp: 76,
    relics: ['nano_reflow', 'shuriken_chip', 'fan_shield', 'overclock_battery', 'holo_prism'],
    deck: makeDeck([
      ['overclock_loop', true],
      ['neural_surge', true],
      ['max_compute', true],
      ['armor_breaker', true],
      ['hyper_execution', true],
      ['pulse_burst', true],
      ['swift_thrust', true],
      ['swift_thrust', true],
      ['tactical_slide', true],
      ['tactical_slide', true],
      ['echo_blade', true],
      ['overclock_warmup', true],
    ]),
  }
  run = startCombatEncounter(run, ['singularity_nexus'], 'boss')

  const { run: finalRun, turns } = simulateCombatHeadless(run, [
    'overclock_loop',
    'neural_surge',
    'max_compute',
    'overclock_warmup',
    'armor_breaker',
    'tactical_slide',
    'swift_thrust',
    'hyper_execution',
    'pulse_burst',
    'echo_blade',
  ])

  assert.equal(
    finalRun.phase,
    'victory',
    `Overclock deck should beat Final Boss (ended phase=${finalRun.phase}, hp=${finalRun.hp}, bossHp=${finalRun.combat?.enemies[0].hp}, turns=${turns})`
  )
  assert.ok(finalRun.hp > 0)
  assert.ok(turns <= 12, `Expected brisk Overclock kill, took ${turns} turns`)
})

test('16. Headless Balance Sim: Fortress Barricade & Virus Catalyst decks both defeat Final Boss cleanly', () => {
  // Archetype 2: Fortress Barricade + Shield Slam
  let fortRun = createNewRun(888)
  fortRun = {
    ...fortRun,
    floor: 12,
    act: 3,
    hp: 76,
    maxHp: 76,
    relics: ['nano_reflow', 'zero_anchor', 'titan_plating', 'dual_coprocessor'],
    deck: makeDeck([
      ['phase_barricade', true],
      ['stabilize_frame', true],
      ['pulse_thorns', true],
      ['orbital_aegis', true],
      ['armor_double', true],
      ['armor_double', true],
      ['shield_slam', true],
      ['shield_slam', true],
      ['iron_bastion', true],
      ['furnace_recycle', true],
      ['phase_shield', true],
    ]),
  }
  fortRun = startCombatEncounter(fortRun, ['singularity_nexus'], 'boss')
  const fortSim = simulateCombatHeadless(fortRun, [
    'phase_barricade',
    'stabilize_frame',
    'pulse_thorns',
    'orbital_aegis',
    'iron_bastion',
    'furnace_recycle',
    'phase_shield',
    'armor_double',
    'shield_slam',
  ])
  assert.equal(
    fortSim.run.phase,
    'victory',
    `Fortress deck should beat Final Boss (phase=${fortSim.run.phase}, hp=${fortSim.run.hp}, bossHp=${fortSim.run.combat?.enemies[0].hp})`
  )
  assert.ok(fortSim.run.hp > 0)

  // Archetype 3: Virus Catalyst + Control
  let virusRun = createNewRun(999)
  virusRun = {
    ...virusRun,
    floor: 12,
    act: 3,
    hp: 76,
    maxHp: 76,
    relics: ['nano_reflow', 'venom_funnel', 'bio_amplifier', 'quantum_pyramid'],
    deck: makeDeck([
      ['latent_plague', true],
      ['holo_mirror', true],
      ['trojan_inject', true],
      ['trojan_inject', true],
      ['bouncing_worm', true],
      ['malicious_catalyst', true],
      ['malicious_catalyst', true],
      ['kernel_detonate', true],
      ['firewall_blur', true],
      ['firewall_blur', true],
      ['neural_paralysis', true],
    ]),
  }
  virusRun = startCombatEncounter(virusRun, ['singularity_nexus'], 'boss')
  const virusSim = simulateCombatHeadless(virusRun, [
    'latent_plague',
    'neural_paralysis',
    'firewall_blur',
    'bouncing_worm',
    'trojan_inject',
    'holo_mirror',
    'malicious_catalyst',
    'kernel_detonate',
  ])
  assert.equal(
    virusSim.run.phase,
    'victory',
    `Virus deck should beat Final Boss (phase=${virusSim.run.phase}, hp=${virusSim.run.hp}, bossHp=${virusSim.run.combat?.enemies[0].hp})`
  )
  assert.ok(virusSim.run.hp > 0)
})
