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
  MAX_HAND_SIZE,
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
  estimateCardDamagePreview,
  finishRewardsAndReturnToMap,
  formatCardLiveDescription,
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
  assert.equal(boss.maxHp, 96)
  assert.equal(boss.reactiveArmor, 1)

  // Play Neural Surge+ (+3 Str)
  const surge = run.combat!.hand.find((c) => c.defId === 'neural_surge')!
  run = playCard(run, surge.uid)
  assert.equal(run.combat!.player.strength, 3)

  // Play Armor Breaker+ -> 13 dmg, boss gains 1 reactive armor block & 3 vuln
  const breaker = run.combat!.hand.find((c) => c.defId === 'armor_breaker')!
  run = playCard(run, breaker.uid, boss.uid)
  assert.equal(run.combat!.enemies[0].hp, 96 - 13)
  assert.equal(run.combat!.enemies[0].block, 1)
  assert.equal(run.combat!.enemies[0].vulnerable, 3)

  // Play Pulse Burst+ (4 hits, each 9 dmg, each hit vs 1 reactive armor block -> 8 HP dmg per hit = 32 HP dmg!)
  const burst = run.combat!.hand.find((c) => c.defId === 'pulse_burst')!
  run = playCard(run, burst.uid, boss.uid)
  assert.equal(run.combat!.enemies[0].hp, 96 - 13 - 32)
  assert.equal(run.combat!.enemies[0].block, 1)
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

  // Play 0-cost Shield Slam+ -> first gains +4 block (48 -> 52), then deals 52 damage
  // (10 absorbed by Boss Fortify block -> 42 HP damage against 96 HP Boss!)
  const slam = run.combat!.hand.find((c) => c.defId === 'shield_slam')!
  run = playCard(run, slam.uid, bossUid)
  assert.equal(run.combat!.player.block, 52)
  assert.equal(run.combat!.enemies[0].hp, 96 - (52 - 10))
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
  // 4 hits of (5 + 1 str) = 6 dmg each against 1 reactive armor block -> 5 HP dmg per hit = 20 HP dmg!
  assert.equal(run.combat!.enemies[0].hp, hpBeforeStorm - 20)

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

test('15. Headless Balance Sim: Overclock Cycle deck defeats Act 3 Final Boss (Singularity Nexus 260 HP)', () => {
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

test('17. [DEV-S0-1] precision_seek with ember_core + overclock_loop never drains drawPile into 0-candidate softlock', () => {
  let run = createNewRun(1701)
  run = {
    ...run,
    relics: ['nano_reflow', 'ember_core'],
    deck: makeDeck([
      ['overclock_loop', true], // 1st card
      ['overclock_warmup', false], // 2nd card
      ['overclock_warmup', false], // 3rd card
      ['precision_seek', false], // 4th card -> triggers exhaust + overclock_loop!
      ['pulse_strike', false],
      ['phase_shield', false],
    ]),
  }
  run = startCombatEncounter(run, ['hunter_mk2'], 'elite')
  const all = [...run.combat!.hand, ...run.combat!.drawPile]
  const loop = all.find((c) => c.defId === 'overclock_loop')!
  const warmups = all.filter((c) => c.defId === 'overclock_warmup')
  const seek = all.find((c) => c.defId === 'precision_seek')!
  const drawCards = all.filter((c) => c.defId === 'pulse_strike' || c.defId === 'phase_shield')
  assert.equal(drawCards.length, 2)

  // Setup: hand has 4 cards to play, drawPile has EXACTLY 2 cards, discardPile is empty
  run = {
    ...run,
    combat: {
      ...run.combat!,
      hand: [loop, warmups[0], warmups[1], seek],
      drawPile: [],
      discardPile: [],
    },
  }
  // Play 3 cards first (drawPile empty so warmups draw 0), then place 2 cards into drawPile
  run = playCard(run, loop.uid)
  run = playCard(run, warmups[0].uid)
  run = playCard(run, warmups[1].uid)
  run = {
    ...run,
    combat: {
      ...run.combat!,
      drawPile: drawCards,
      discardPile: [],
    },
  }

  // 4th card played is precision_seek: ember_core & overclock_loop MUST NOT drain drawPile before selection!
  run = playCard(run, seek.uid)
  assert.equal(run.combat!.pendingSelection?.kind, 'seek_draw')
  assert.equal(run.combat!.drawPile.length, 2, 'drawPile must keep both candidates for selection')

  // Player selects first candidate; THEN deferred ember_core + overclock_loop run cleanly
  run = resolvePendingCardSelection(run, drawCards[0].uid)
  assert.equal(run.combat!.pendingSelection, null)
  assert.ok(run.combat!.hand.some((c) => c.uid === drawCards[0].uid))
  assert.ok(
    run.combat!.hand.some((c) => c.uid === drawCards[1].uid),
    'deferred ember_core should draw the remaining card afterwards'
  )
  assert.ok(run.combat!.exhaustPile.some((c) => c.uid === seek.uid))
  assert.equal(
    run.combat!.player.energy,
    4,
    'overclock_loop should grant +1 energy after selection'
  )

  // Defensive fallback: if pendingSelection somehow has empty candidate pool, resolvePendingCardSelection clears it safely
  const forcedEmpty: RunState = {
    ...run,
    combat: {
      ...run.combat!,
      drawPile: [],
      pendingSelection: {
        kind: 'seek_draw',
        sourceCardUid: 'fake',
        sourceDefId: 'precision_seek',
        sourceUpgraded: false,
      },
    },
  }
  const recovered = resolvePendingCardSelection(forcedEmpty, 'non-existent')
  assert.equal(recovered.combat!.pendingSelection, null)
})

test('18. [DEV-S1-2] precision_seek at MAX_HAND_SIZE (10) moves sought card to discardPile with 100% card conservation', () => {
  let run = createNewRun(1801)
  const deckSpecs: Array<[string, boolean?]> = [
    ['precision_seek', true],
    ...Array.from({ length: 10 }, (): [string, boolean] => ['pulse_strike', false]),
    ['armor_breaker', false],
    ['blade_storm', false],
  ]
  run = { ...run, deck: makeDeck(deckSpecs) }
  run = startCombatEncounter(run, ['hunter_mk2'], 'elite')

  const all = [...run.combat!.hand, ...run.combat!.drawPile]
  const seek = all.find((c) => c.defId === 'precision_seek')!
  const breaker = all.find((c) => c.defId === 'armor_breaker')!
  const storm = all.find((c) => c.defId === 'blade_storm')!
  const tenStrikes = all.filter((c) => c.defId === 'pulse_strike')
  assert.equal(tenStrikes.length, 10)

  // Case A: 2 cards in drawPile -> pendingSelection -> hand already full (10) after removing seek!
  run = {
    ...run,
    combat: {
      ...run.combat!,
      hand: [seek, ...tenStrikes],
      drawPile: [breaker, storm],
      discardPile: [],
      exhaustPile: [],
    },
  }
  const totalBefore =
    run.combat!.hand.length +
    run.combat!.drawPile.length +
    run.combat!.discardPile.length +
    run.combat!.exhaustPile.length

  run = playCard(run, seek.uid)
  assert.equal(run.combat!.hand.length, MAX_HAND_SIZE)
  assert.equal(run.combat!.pendingSelection?.kind, 'seek_draw')

  run = resolvePendingCardSelection(run, breaker.uid)
  assert.equal(run.combat!.pendingSelection, null)
  assert.equal(run.combat!.hand.length, MAX_HAND_SIZE)
  assert.ok(
    run.combat!.discardPile.some((c) => c.uid === breaker.uid),
    'sought card must go to discardPile when hand is full'
  )
  assert.ok(run.combat!.log.some((entry) => entry.text.includes('手牌已满')))
  const totalAfter =
    run.combat!.hand.length +
    run.combat!.drawPile.length +
    run.combat!.discardPile.length +
    run.combat!.exhaustPile.length
  assert.equal(totalAfter, totalBefore, 'total cards must be 100% conserved')

  // Case B: single card in drawPile auto-fetch at full hand (10) also goes to discardPile without eating the card
  const seek2: CardInstance = { uid: 'extra-seek', defId: 'precision_seek', upgraded: false }
  let runB: RunState = {
    ...run,
    combat: {
      ...run.combat!,
      hand: [seek2, ...tenStrikes],
      drawPile: [storm],
      discardPile: [],
      exhaustPile: [],
    },
  }
  runB = playCard(runB, seek2.uid)
  assert.equal(runB.combat!.hand.length, MAX_HAND_SIZE)
  assert.equal(runB.combat!.drawPile.length, 0)
  assert.ok(runB.combat!.discardPile.some((c) => c.uid === storm.uid))
  assert.ok(runB.combat!.exhaustPile.some((c) => c.uid === seek2.uid))
})

test('19. [DEV-S1-1] Player Vulnerable stays active during enemy turn and newly applied Vulnerable persists into next turn', () => {
  // Part A: Pre-existing 1 Vulnerable amplifies enemy attack (matches preview!) and decays AFTER enemy turn
  let run = createNewRun(1901)
  run = startCombatEncounter(run, ['patrol_drone'], 'combat')
  run = {
    ...run,
    combat: {
      ...run.combat!,
      player: { ...run.combat!.player, vulnerable: 1, block: 0 },
    },
  }
  // Patrol Drone Turn 1 base damage = 9 -> with 1 Vulnerable = floor(9 * 1.5) = 13
  const preview = computeEnemyIntentPreview(run.combat!.enemies[0], run.combat!.player)
  assert.equal(preview.totalDamage, 13)
  const hpBefore = run.hp
  run = endPlayerTurn(run)
  assert.equal(hpBefore - run.hp, 13, 'enemy attack must match x1.5 Vulnerable preview')
  assert.equal(
    run.combat!.player.vulnerable,
    0,
    'pre-existing 1 Vulnerable decays after enemy turn'
  )

  // Part B: Enemy applies 1 Vulnerable when player had 0 -> does NOT decay immediately, persists to next turn!
  let runB = createNewRun(1902)
  runB = startCombatEncounter(runB, ['toxin_wasp'], 'combat')
  // Set toxin_wasp to intentIndex 1: '毒雾喷射' (damage 5, applyVulnerable 1)
  runB = {
    ...runB,
    combat: {
      ...runB.combat!,
      enemies: [{ ...runB.combat!.enemies[0], intentIndex: 1 }],
      player: { ...runB.combat!.player, vulnerable: 0, block: 0 },
    },
  }
  const hpB0 = runB.hp
  runB = endPlayerTurn(runB)
  assert.equal(hpB0 - runB.hp, 5, 'player had 0 Vulnerable during the attack')
  assert.equal(
    runB.combat!.player.vulnerable,
    1,
    'newly applied 1 Vulnerable must persist into next player turn'
  )
  // Next turn toxin_wasp uses intentIndex 0: '连刺' 3x2 -> with 1 Vulnerable = floor(3*1.5)*2 = 4*2 = 8
  const nextPreview = computeEnemyIntentPreview(runB.combat!.enemies[0], runB.combat!.player)
  assert.equal(nextPreview.totalDamage, 8)
  const hpB1 = runB.hp
  runB = endPlayerTurn(runB)
  assert.equal(hpB1 - runB.hp, 8)
  assert.equal(
    runB.combat!.player.vulnerable,
    0,
    'Vulnerable decays after the amplified enemy turn'
  )
})

test('20. [DEV-S1-3] Vampiric Siphon & Nano Reflow never revive a 0 HP dead player', () => {
  // Case A: Player attacks thorny enemy with multi-hit at 2 HP -> hit 1 kills both enemy and player -> defeat, 0 HP
  let runA = createNewRun(2001)
  runA = {
    ...runA,
    hp: 2,
    relics: ['nano_reflow', 'vampiric_siphon'],
    deck: makeDeck([
      ['pulse_burst', false], // 3x3 hits
      ['phase_shield', false],
      ['phase_shield', false],
      ['phase_shield', false],
      ['phase_shield', false],
    ]),
  }
  runA = startCombatEncounter(runA, ['phase_guardian'], 'combat') // thorns: 2
  runA = {
    ...runA,
    combat: {
      ...runA.combat!,
      enemies: [{ ...runA.combat!.enemies[0], hp: 3 }],
    },
  }
  const burst = runA.combat!.hand.find((c) => c.defId === 'pulse_burst')!
  runA = playCard(runA, burst.uid, runA.combat!.enemies[0].uid)
  assert.equal(
    runA.hp,
    0,
    'dead player must remain at 0 HP and never be revived by Vampiric Siphon'
  )
  assert.equal(runA.phase, 'defeat')
  assert.equal(runA.combat!.resolved, 'defeat')

  // Case B: Enemy lethal attack kills player who has Thorns + Vampiric Siphon -> player dies, no thorns retaliation, no revive
  let runB = createNewRun(2002)
  runB = {
    ...runB,
    hp: 5,
    relics: ['nano_reflow', 'vampiric_siphon'],
  }
  runB = startCombatEncounter(runB, ['patrol_drone'], 'combat') // 9 dmg turn 1
  runB = {
    ...runB,
    combat: {
      ...runB.combat!,
      player: { ...runB.combat!.player, block: 0, thorns: 10 },
      enemies: [{ ...runB.combat!.enemies[0], hp: 5 }],
    },
  }
  runB = endPlayerTurn(runB)
  assert.equal(runB.hp, 0)
  assert.equal(runB.phase, 'defeat')
  assert.equal(
    runB.combat!.enemies[0].hp,
    5,
    'dead player must not trigger Thorns retaliation after lethal hit'
  )
})

test('21. [DEV-S1-4] loadSavedRunState deep schema validation rejects and clears corrupted saves', () => {
  const validBase = createNewRun(2101)
  const makeRaw = (mutator: (run: Record<string, unknown>) => void): string => {
    const clone = JSON.parse(JSON.stringify(validBase)) as Record<string, unknown>
    mutator(clone)
    return JSON.stringify({ schemaVersion: 1, savedAt: Date.now(), run: clone })
  }

  const corruptedPayloads = [
    makeRaw((r) => {
      r.hp = 0
    }),
    makeRaw((r) => {
      r.hp = 999 // > maxHp
    }),
    makeRaw((r) => {
      r.gold = -10
    }),
    makeRaw((r) => {
      r.relics = ['nano_reflow', 'nonexistent_relic']
    }),
    makeRaw((r) => {
      r.potions = ['invalid_potion']
    }),
    makeRaw((r) => {
      r.deck = [{ uid: 'c-1', defId: 'unknown_card', upgraded: false }]
    }),
    makeRaw((r) => {
      r.stats = null
    }),
    makeRaw((r) => {
      r.currentNodeId = 'f99-ghost'
    }),
    makeRaw((r) => {
      r.phase = 'combat'
      r.combat = null
    }),
    makeRaw((r) => {
      r.phase = 'event'
      r.activeEvent = {
        eventId: 'unknown_event_id',
        title: 'bad',
        subtitle: 'bad',
        body: 'bad',
        options: [],
        resolvedText: null,
      }
    }),
    makeRaw((r) => {
      r.phase = 'shop'
      r.shop = null
    }),
    makeRaw((r) => {
      r.phase = 'reward'
      r.reward = null
    }),
  ]

  for (const payload of corruptedPayloads) {
    const storage = createMemoryStorage({ [CYBER_SPIRE_SAVE_KEY]: payload })
    assert.equal(loadSavedRunState(storage), null)
    assert.equal(
      storage.getItem(CYBER_SPIRE_SAVE_KEY),
      null,
      'corrupted save should be cleared from storage'
    )
  }

  // Valid combat run round-trips cleanly
  const combatRun = startCombatEncounter(createNewRun(2102), ['patrol_drone'], 'combat')
  const validStorage = createMemoryStorage()
  assert.equal(saveRunState(combatRun, validStorage), true)
  const loadedCombat = loadSavedRunState(validStorage)
  assert.ok(loadedCombat)
  assert.equal(loadedCombat.phase, 'combat')
  assert.equal(loadedCombat.combat?.enemies[0].templateId, 'patrol_drone')
})

test('22. [DEV-S1-5] Eliminates Act 1 Turn-1 0-cost infinite loop on combat_focus+ & swift_thrust+', () => {
  let run = createNewRun(2201)
  run = {
    ...run,
    deck: makeDeck([
      ['combat_focus', true], // 0 cost: discard 1, draw 2, +4 temp str (cap 3 draws/turn)
      ['combat_focus', true],
      ['swift_thrust', true], // 0 cost: 6 dmg, combo draw capped at 3/turn
      ['swift_thrust', true],
      ['swift_thrust', true],
    ]),
  }
  run = startCombatEncounter(run, ['singularity_nexus'], 'boss')
  // Give Boss huge HP so we test pure card-play termination on Turn 1
  run = {
    ...run,
    combat: {
      ...run.combat!,
      enemies: [{ ...run.combat!.enemies[0], hp: 9999, maxHp: 9999 }],
    },
  }
  const bossUid = run.combat!.enemies[0].uid

  let steps = 0
  while (run.phase === 'combat' && run.combat && steps < 100) {
    if (run.combat.pendingSelection) {
      const discardTarget = run.combat.hand[0]
      if (!discardTarget) break
      run = resolvePendingCardSelection(run, discardTarget.uid)
      continue
    }
    const nextCard = run.combat.hand.find((c) => isCardPlayable(c, run.combat!))
    if (!nextCard) break
    run = playCard(run, nextCard.uid, bossUid)
    steps += 1
  }

  assert.ok(
    steps <= 20,
    `5-card 0-cost deck must terminate cleanly without infinite loop (played ${steps} cards)`
  )
  assert.equal(run.combat!.hand.length, 0, 'turn 1 play loop naturally drains hand to 0')
})

test('23. [DEV-S1-6] Holo Mirror double-play executes pendingSelection cards twice cleanly', () => {
  // Part A: Holo Mirror + Precision Seek fetches 2 cards in sequence
  let runA = createNewRun(2301)
  runA = {
    ...runA,
    deck: makeDeck([
      ['holo_mirror', false],
      ['precision_seek', false],
      ['pulse_strike', false],
      ['phase_shield', false],
      ['armor_breaker', false],
    ]),
  }
  runA = startCombatEncounter(runA, ['hunter_mk2'], 'elite')
  const allA = [...runA.combat!.hand, ...runA.combat!.drawPile]
  const mirrorA = allA.find((c) => c.defId === 'holo_mirror')!
  const seekA = allA.find((c) => c.defId === 'precision_seek')!
  const drawA = allA.filter((c) => c.uid !== mirrorA.uid && c.uid !== seekA.uid)
  runA = {
    ...runA,
    combat: { ...runA.combat!, hand: [mirrorA, seekA], drawPile: drawA, discardPile: [] },
  }

  runA = playCard(runA, mirrorA.uid)
  runA = playCard(runA, seekA.uid)
  assert.equal(runA.combat!.pendingSelection?.kind, 'seek_draw')
  assert.equal(runA.combat!.pendingSelection?.remainingExecutions, 1)

  runA = resolvePendingCardSelection(runA, drawA[0].uid)
  // Second execution still has 2 cards in drawPile -> opens second seek_draw!
  assert.equal(runA.combat!.pendingSelection?.kind, 'seek_draw')
  assert.equal(runA.combat!.pendingSelection?.remainingExecutions, 0)

  runA = resolvePendingCardSelection(runA, drawA[1].uid)
  assert.equal(runA.combat!.pendingSelection, null)
  assert.equal(runA.combat!.hand.length, 2)
  assert.ok(runA.combat!.exhaustPile.some((c) => c.uid === seekA.uid))

  // Part B: Holo Mirror + Furnace Recycle gains block twice and exhausts twice
  let runB = createNewRun(2302)
  runB = {
    ...runB,
    deck: makeDeck([
      ['holo_mirror', false],
      ['furnace_recycle', false],
      ['pulse_strike', false],
      ['phase_shield', false],
      ['pulse_strike', false],
      ['phase_shield', false],
    ]),
  }
  runB = startCombatEncounter(runB, ['hunter_mk2'], 'elite')
  const allB = [...runB.combat!.hand, ...runB.combat!.drawPile]
  const mirrorB = allB.find((c) => c.defId === 'holo_mirror')!
  const furnB = allB.find((c) => c.defId === 'furnace_recycle')!
  const restB = allB.filter((c) => c.uid !== mirrorB.uid && c.uid !== furnB.uid)
  runB = {
    ...runB,
    combat: {
      ...runB.combat!,
      hand: [mirrorB, furnB, restB[0], restB[1]],
      drawPile: [restB[2], restB[3]],
      discardPile: [],
    },
  }
  runB = playCard(runB, mirrorB.uid)
  runB = playCard(runB, furnB.uid)
  assert.equal(runB.combat!.player.block, 9)
  assert.equal(runB.combat!.pendingSelection?.kind, 'exhaust_hand')
  assert.equal(runB.combat!.pendingSelection?.remainingExecutions, 1)

  runB = resolvePendingCardSelection(runB, restB[0].uid)
  assert.equal(runB.combat!.player.block, 18, 'second Furnace Recycle execution grants +9 block')
  assert.equal(runB.combat!.pendingSelection?.kind, 'exhaust_hand')

  runB = resolvePendingCardSelection(runB, restB[1].uid)
  assert.equal(runB.combat!.pendingSelection, null)
  assert.equal(
    runB.combat!.exhaustPile.length,
    3,
    'holo_mirror + 2 exhausted cards from double Furnace Recycle'
  )
  assert.ok(runB.combat!.exhaustPile.some((c) => c.uid === restB[0].uid))
  assert.ok(runB.combat!.exhaustPile.some((c) => c.uid === restB[1].uid))
  assert.ok(runB.combat!.discardPile.some((c) => c.uid === furnB.uid))
})

test('24. [DEV-S2-1 & DEV-S2-3] resolveExhaustHooks writes back healPlayer and compute_overload tracks exact HP loss', () => {
  // Part A: Ash Protocol exhaust damage kills first enemy -> Vampiric Siphon heals +5 HP!
  let runA = createNewRun(2401)
  runA = {
    ...runA,
    hp: 50,
    maxHp: 76,
    relics: ['vampiric_siphon'], // omit nano_reflow to isolate vampiric_siphon +5 HP
    deck: makeDeck([
      ['ash_protocol', true], // +8 random dmg per exhaust
      ['max_compute', false], // exhaust card
      ['phase_shield', false],
      ['phase_shield', false],
      ['phase_shield', false],
    ]),
  }
  runA = startCombatEncounter(runA, ['worm_crawler', 'toxin_wasp'], 'combat')
  runA = {
    ...runA,
    combat: {
      ...runA.combat!,
      enemies: [
        { ...runA.combat!.enemies[0], hp: 5 },
        { ...runA.combat!.enemies[1], hp: 5 },
      ],
    },
  }
  runA = playCard(runA, runA.combat!.hand.find((c) => c.defId === 'ash_protocol')!.uid)
  runA = playCard(runA, runA.combat!.hand.find((c) => c.defId === 'max_compute')!.uid)
  assert.equal(runA.hp, 55, 'Ash Protocol exhaust kill must propagate Vampiric Siphon +5 HP heal')

  // Part B: compute_overload at 2 HP loses only 1 HP (clamped to 1) -> damageTakenInCombat += 1 (not 3)
  let runB = createNewRun(2402)
  runB = {
    ...runB,
    hp: 2,
    deck: makeDeck([
      ['compute_overload', false], // hpCost 3
      ['phase_shield', false],
      ['phase_shield', false],
      ['phase_shield', false],
      ['phase_shield', false],
    ]),
  }
  runB = startCombatEncounter(runB, ['patrol_drone'], 'combat')
  const ov = runB.combat!.hand.find((c) => c.defId === 'compute_overload')!
  runB = playCard(runB, ov.uid)
  assert.equal(runB.hp, 1)
  assert.equal(runB.combat!.player.damageTakenInCombat, 1)
})

test('25. [DEV-S2-2 & DEV-S3-1] Chained Vulnerable incoming damage, Bio Amplifier live desc, and estimateCardDamagePreview', () => {
  // Part A: Chained Vulnerable from left enemy amplifies right enemy in computeTotalIncomingDamage
  let runA = createNewRun(2501)
  runA = startCombatEncounter(runA, ['toxin_wasp', 'patrol_drone'], 'combat')
  // Left toxin_wasp on intentIndex 1 (5 dmg + applyVulnerable 1); right patrol_drone on intentIndex 0 (9 dmg)
  runA = {
    ...runA,
    combat: {
      ...runA.combat!,
      enemies: [
        { ...runA.combat!.enemies[0], intentIndex: 1 },
        { ...runA.combat!.enemies[1], intentIndex: 0 },
      ],
    },
  }
  // 5 + floor(9 * 1.5) = 5 + 13 = 18!
  assert.equal(computeTotalIncomingDamage(runA.combat!), 18)

  // Part B: formatCardLiveDescription includes bio_amplifier on kernel_detonate+ (even with 3 args!)
  let runB = createNewRun(2502)
  runB = {
    ...runB,
    relics: ['nano_reflow', 'bio_amplifier'],
    deck: makeDeck([
      ['kernel_detonate', true],
      ['trojan_inject', false],
      ['phase_shield', false],
      ['phase_shield', false],
      ['phase_shield', false],
    ]),
  }
  runB = startCombatEncounter(runB, ['hunter_mk2'], 'elite')
  runB = {
    ...runB,
    combat: {
      ...runB.combat!,
      enemies: [{ ...runB.combat!.enemies[0], virus: 6 }],
    },
  }
  const det = runB.combat!.hand.find((c) => c.defId === 'kernel_detonate')!
  const desc3Arg = formatCardLiveDescription(det, runB.combat!, runB.combat!.enemies[0])
  assert.ok(
    desc3Arg.includes('施加 4 层病毒'),
    `Expected +4 virus with bio_amplifier, got: ${desc3Arg}`
  )
  assert.ok(desc3Arg.includes('10 点穿甲病毒伤'), `Expected 10 piercing dmg, got: ${desc3Arg}`)

  // Part C: estimateCardDamagePreview accounts for reactiveArmor, multi-hit, Dual Coprocessor (upgraded 1-cost Armor Breaker+), & Bio Amplifier
  let runC = createNewRun(2503)
  runC = {
    ...runC,
    relics: ['nano_reflow', 'dual_coprocessor', 'bio_amplifier'],
    deck: makeDeck([
      ['armor_breaker', true], // base cost 2, upgraded cost 1 -> Dual Coprocessor eligible!
      ['pulse_burst', true], // 4x3 hits
      ['kernel_detonate', true],
      ['phase_shield', false],
      ['phase_shield', false],
    ]),
  }
  runC = startCombatEncounter(runC, ['ironclad_core'], 'boss') // 96 HP, reactiveArmor 1
  const boss = runC.combat!.enemies[0]

  // Armor Breaker+ doubled by Dual Coprocessor:
  // Hit 1: 10 dmg -> boss HP 86, block becomes 1 (reactiveArmor), vuln becomes 3
  // Hit 2: floor(10*1.5)=15 dmg -> 1 blocked, 14 HP dmg -> total 24 HP dmg!
  const breakerCard = runC.combat!.hand.find((c) => c.defId === 'armor_breaker')!
  const breakerPrev = estimateCardDamagePreview(runC.combat!, runC, breakerCard, boss.uid)
  assert.equal(breakerPrev.executions, 2)
  assert.equal(breakerPrev.expectedHpDamage, 24)
  assert.equal(breakerPrev.blockedDamage, 1)

  // Verify actual playCard matches estimateCardDamagePreview to the single HP!
  const afterBreaker = playCard(runC, breakerCard.uid, boss.uid)
  assert.equal(boss.hp - afterBreaker.combat!.enemies[0].hp, breakerPrev.expectedHpDamage)

  // Pulse Burst+ (4 hits of 3 dmg against ironclad_core with reactiveArmor 1 & 0 initial block):
  // Hit 1: 3 HP (block->1), Hits 2..4: 2 HP each (1 blocked each) => 3 + 6 = 9 HP dmg, 3 blocked!
  const burstCard = runC.combat!.hand.find((c) => c.defId === 'pulse_burst')!
  const burstPrev = estimateCardDamagePreview(runC.combat!, runC, burstCard, boss.uid)
  assert.equal(burstPrev.executions, 1)
  assert.equal(burstPrev.totalHits, 4)
  assert.equal(burstPrev.expectedHpDamage, 9)
  assert.equal(burstPrev.blockedDamage, 3)

  // Kernel Detonate+ with bio_amplifier (0 initial virus -> +4 virus -> 4 piercing HP dmg)
  const detCard = runC.combat!.hand.find((c) => c.defId === 'kernel_detonate')!
  const detPrev = estimateCardDamagePreview(runC.combat!, runC, detCard, boss.uid)
  assert.equal(detPrev.piercing, true)
  assert.equal(detPrev.expectedHpDamage, 4)
})

test('26. [DEV-S1-7] Balance tuning: Bosses, single enemies, cards, and relics match exact specifications', () => {
  // 1. Singularity Nexus 260 HP & Phase 2 cleanses 50% virus, gains +28 block & +3 strength
  let bossRun = createNewRun(2601)
  bossRun = {
    ...bossRun,
    deck: makeDeck([
      ['pulse_strike', true],
      ['phase_shield', false],
      ['phase_shield', false],
      ['phase_shield', false],
      ['phase_shield', false],
    ]),
  }
  bossRun = startCombatEncounter(bossRun, ['singularity_nexus'], 'boss')
  assert.equal(bossRun.combat!.enemies[0].maxHp, 260)
  bossRun = {
    ...bossRun,
    combat: {
      ...bossRun.combat!,
      enemies: [{ ...bossRun.combat!.enemies[0], hp: 135, virus: 21 }],
    },
  }
  bossRun = playCard(
    bossRun,
    bossRun.combat!.hand.find((c) => c.defId === 'pulse_strike')!.uid,
    bossRun.combat!.enemies[0].uid
  )
  const p2Boss = bossRun.combat!.enemies[0]
  assert.equal(p2Boss.phase2Triggered, true)
  assert.equal(p2Boss.virus, 21 - Math.floor(21 * 0.5), 'Phase 2 cleanses floor(virus * 0.5)')
  assert.equal(p2Boss.block, 28)
  assert.equal(p2Boss.strength, 3)

  // 2. Firewall Arbiter (185 HP, 20 ray, +3 strength), Jammer Unit (68 HP, 8 dmg Turn 1), Runaway Core (108 HP, 18 dmg Turn 1)
  const arbiter = startCombatEncounter(createNewRun(2602), ['firewall_arbiter'], 'boss').combat!
    .enemies[0]
  assert.equal(arbiter.maxHp, 185)
  assert.equal(arbiter.pattern[1].damage, 20)
  assert.equal(arbiter.pattern[3].strengthGain, 3)

  const jammerCombat = startCombatEncounter(createNewRun(2603), ['jammer_unit'], 'combat').combat!
  assert.equal(jammerCombat.enemies[0].maxHp, 68)
  const jammerIntent = computeEnemyIntentPreview(jammerCombat.enemies[0], jammerCombat.player)
  assert.equal(jammerIntent.totalDamage, 8, 'Jammer Unit Turn 1 must preview 8 attack damage')

  const coreCombat = startCombatEncounter(createNewRun(2604), ['runaway_core'], 'combat').combat!
  assert.equal(coreCombat.enemies[0].maxHp, 108)
  assert.equal(coreCombat.enemies[0].pattern[0].damage, 18)

  // 3. Iron Bastion triggers on existing block OR prior skill played (NOT attack!)
  let bastionRun = createNewRun(2605)
  bastionRun = {
    ...bastionRun,
    deck: makeDeck([
      ['pulse_strike', false],
      ['iron_bastion', false],
      ['iron_bastion', false],
      ['phase_shield', false],
      ['phase_shield', false],
    ]),
  }
  bastionRun = startCombatEncounter(bastionRun, ['patrol_drone'], 'combat')
  const enemyUid = bastionRun.combat!.enemies[0].uid
  // Playing an attack alone does NOT trigger Iron Bastion bonus
  bastionRun = playCard(
    bastionRun,
    bastionRun.combat!.hand.find((c) => c.defId === 'pulse_strike')!.uid,
    enemyUid
  )
  const bastions = bastionRun.combat!.hand.filter((c) => c.defId === 'iron_bastion')
  bastionRun = playCard(bastionRun, bastions[0].uid)
  assert.equal(
    bastionRun.combat!.player.block,
    8,
    'Iron Bastion with 0 block & 0 prior skills gives base 8'
  )
  // Second Iron Bastion sees block > 0 AND prior skill -> +12 block (total 20)!
  bastionRun = playCard(bastionRun, bastions[1].uid)
  assert.equal(bastionRun.combat!.player.block, 20)

  // 4. Latent Plague (2/3), Firewall Blur (5/7), Pulse Thorns (3/5 thorns, 4/6 block), Furnace Recycle (always draw 1 + empty hand safe)
  let cardRun = createNewRun(2606)
  cardRun = {
    ...cardRun,
    baseEnergy: 6,
    deck: makeDeck([
      ['latent_plague', false],
      ['firewall_blur', false],
      ['pulse_thorns', true],
      ['furnace_recycle', false],
      ['phase_shield', false],
    ]),
  }
  cardRun = startCombatEncounter(cardRun, ['hunter_mk2'], 'elite')
  cardRun = playCard(cardRun, cardRun.combat!.hand.find((c) => c.defId === 'latent_plague')!.uid)
  assert.equal(cardRun.combat!.player.latentPlagueStacks, 2)
  cardRun = playCard(cardRun, cardRun.combat!.hand.find((c) => c.defId === 'firewall_blur')!.uid)
  assert.equal(cardRun.combat!.player.block, 5)
  cardRun = playCard(cardRun, cardRun.combat!.hand.find((c) => c.defId === 'pulse_thorns')!.uid)
  assert.equal(cardRun.combat!.player.thorns, 5)
  assert.equal(cardRun.combat!.player.block, 5 + 6)
  // Empty hand Furnace Recycle still grants block and does not lock!
  cardRun = playCard(cardRun, cardRun.combat!.hand.find((c) => c.defId === 'phase_shield')!.uid)
  cardRun = playCard(cardRun, cardRun.combat!.hand.find((c) => c.defId === 'furnace_recycle')!.uid)
  assert.equal(cardRun.combat!.pendingSelection, null)
  assert.equal(cardRun.combat!.player.block, 5 + 6 + 5 + 9)

  // 5. Neural Tuner triggers on 6th skill for 5 piercing dmg (not 5th!)
  let tunerRun = createNewRun(2607)
  tunerRun = {
    ...tunerRun,
    baseEnergy: 6,
    relics: ['nano_reflow', 'neural_tuner'],
    deck: makeDeck([
      ['phase_shield', false],
      ['phase_shield', false],
      ['phase_shield', false],
      ['phase_shield', false],
      ['phase_shield', false],
      ['phase_shield', false],
    ]),
  }
  tunerRun = startCombatEncounter(tunerRun, ['patrol_drone'], 'combat')
  tunerRun = {
    ...tunerRun,
    combat: {
      ...tunerRun.combat!,
      hand: [...tunerRun.combat!.hand, ...tunerRun.combat!.drawPile],
      drawPile: [],
      enemies: [{ ...tunerRun.combat!.enemies[0], block: 20 }],
    },
  }
  for (let i = 0; i < 5; i++) {
    tunerRun = playCard(tunerRun, tunerRun.combat!.hand[0].uid)
  }
  assert.equal(tunerRun.combat!.enemies[0].hp, 38, 'Neural Tuner must NOT trigger on 5th skill')
  tunerRun = playCard(tunerRun, tunerRun.combat!.hand[0].uid)
  assert.equal(tunerRun.combat!.enemies[0].hp, 33, 'Neural Tuner deals 5 piercing dmg on 6th skill')

  // 6. Dual Coprocessor triggers on upgraded 1-cost armor_breaker+ (base cost 2), not on phase_barricade power
  let dualRun = createNewRun(2608)
  dualRun = {
    ...dualRun,
    baseEnergy: 5,
    relics: ['nano_reflow', 'dual_coprocessor'],
    deck: makeDeck([
      ['phase_barricade', false], // 2-cost power -> should NOT consume dual_coprocessor!
      ['armor_breaker', true], // 1-cost upgraded (base cost 2) -> SHOULD double-play!
      ['phase_shield', false],
      ['phase_shield', false],
      ['phase_shield', false],
    ]),
  }
  dualRun = startCombatEncounter(dualRun, ['hunter_mk2'], 'elite')
  dualRun = playCard(dualRun, dualRun.combat!.hand.find((c) => c.defId === 'phase_barricade')!.uid)
  assert.equal(dualRun.combat!.player.firstTwoCostUsedThisTurn, false)
  dualRun = playCard(
    dualRun,
    dualRun.combat!.hand.find((c) => c.defId === 'armor_breaker')!.uid,
    dualRun.combat!.enemies[0].uid
  )
  assert.equal(dualRun.combat!.player.firstTwoCostUsedThisTurn, true)
  // Hit 1: 10 dmg (+3 vuln), Hit 2: floor(10 * 1.5) = 15 dmg -> 25 total dmg!
  assert.equal(dualRun.combat!.enemies[0].hp, 64 - 25)
})

test('27. [DEV-S2-4] useGameSearch dynamically searches MINI_GAMES & GODOT_TOWER_DEFENSE_META with bilingual aliases', async () => {
  const searchModuleUrl = new URL('../src/hooks/useGameSearch.ts', import.meta.url).href
  const { searchGamesAndMiniGames } = (await import(searchModuleUrl)) as {
    searchGamesAndMiniGames: (
      games: readonly { id: string; name: string; status?: string }[],
      searchTerm: string
    ) => Array<{ id: string; name: string; type: string; mainTab: string }>
  }

  const spireQueries = ['cyberspire', 'spire', 'roguelike', 'deckbuilder', '卡牌', '爬塔', '肉鸽']
  for (const q of spireQueries) {
    const res = searchGamesAndMiniGames([], q)
    assert.ok(
      res.some((r) => r.id === 'spire' && r.type === 'mini-game' && r.mainTab === 'playground'),
      `Query "${q}" should match CyberSpire (spire)`
    )
  }

  const godotRes = searchGamesAndMiniGames([], 'godot')
  assert.ok(
    godotRes.some((r) => r.id === 'godot-tower-defense' && r.type === 'mini-game'),
    'Query "godot" should match Godot Tower Defense'
  )

  const steamRes = searchGamesAndMiniGames(
    [
      {
        id: 'g-1',
        name: 'Slay the Spire',
        status: 'playing',
      },
    ],
    'spire'
  )
  assert.ok(steamRes.some((r) => r.type === 'steam-game' && r.id === 'g-1'))
  assert.ok(steamRes.some((r) => r.type === 'mini-game' && r.id === 'spire'))
  assert.deepEqual(searchGamesAndMiniGames([], '   '), [])
})

test('28. Multi-seed 3-Archetype Balance Simulation against Act 3 Final Boss (260 HP + Phase 2 Cleanse)', () => {
  const seeds = Array.from({ length: 20 }, (_, idx) => 3000 + idx * 17)
  let overclockWins = 0
  let fortressWins = 0
  let virusWins = 0

  for (const seed of seeds) {
    // Archetype 1: Overclock
    let oRun = createNewRun(seed)
    oRun = {
      ...oRun,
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
    oRun = startCombatEncounter(oRun, ['singularity_nexus'], 'boss')
    const oSim = simulateCombatHeadless(oRun, [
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
    if (oSim.run.phase === 'victory') overclockWins += 1

    // Archetype 2: Fortress
    let fRun = createNewRun(seed)
    fRun = {
      ...fRun,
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
    fRun = startCombatEncounter(fRun, ['singularity_nexus'], 'boss')
    const fSim = simulateCombatHeadless(fRun, [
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
    if (fSim.run.phase === 'victory') fortressWins += 1

    // Archetype 3: Virus
    let vRun = createNewRun(seed)
    vRun = {
      ...vRun,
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
    vRun = startCombatEncounter(vRun, ['singularity_nexus'], 'boss')
    const vSim = simulateCombatHeadless(vRun, [
      'latent_plague',
      'neural_paralysis',
      'firewall_blur',
      'bouncing_worm',
      'trojan_inject',
      'holo_mirror',
      'malicious_catalyst',
      'kernel_detonate',
    ])
    if (vSim.run.phase === 'victory') virusWins += 1
  }

  assert.ok(overclockWins >= 16, `Overclock archetype should win >=80% (won ${overclockWins}/20)`)
  assert.ok(fortressWins >= 16, `Fortress archetype should win >=80% (won ${fortressWins}/20)`)
  assert.ok(virusWins >= 16, `Virus archetype should win >=80% (won ${virusWins}/20)`)
})
