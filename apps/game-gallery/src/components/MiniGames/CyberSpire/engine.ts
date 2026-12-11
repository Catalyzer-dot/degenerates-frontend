import {
  ACT1_ELITE_ENCOUNTERS,
  ACT1_NORMAL_ENCOUNTERS,
  ACT2_ELITE_ENCOUNTERS,
  ACT2_NORMAL_ENCOUNTERS,
  BOSS_RELIC_IDS,
  CARDS,
  CHIPS,
  CHIP_IDS,
  DRAFTABLE_CARD_IDS,
  ENEMIES,
  FINAL_BOSS_IDS,
  NON_BOSS_RELIC_IDS,
  PROTOCOLS,
  RELICS,
  SHOP_RELIC_IDS,
  SPIRE_ACT1_BOSS_FLOOR,
  SPIRE_BASE_PURGE_PRICE,
  SPIRE_MAX_CHIP_SLOTS,
  SPIRE_PURGE_PRICE_STEP,
  SPIRE_SAVE_STORAGE_KEY,
  SPIRE_SAVE_VERSION,
  SPIRE_SKIP_CARD_GOLD,
  SPIRE_TOTAL_FLOORS,
  getCardVariant,
} from './data.ts'
import type {
  CardInstance,
  CardPreview,
  CardRarity,
  ChipId,
  CombatFloatEvent,
  CombatState,
  EnemyState,
  FinalBossId,
  MapNode,
  MapNodeType,
  MysteryEventId,
  MysteryState,
  PlayerStatuses,
  ProtocolId,
  RewardState,
  RunState,
  ShopCardOffer,
  ShopChipOffer,
  ShopRelicOffer,
  ShopState,
  StorageLike,
} from './types.ts'

// ============================================================================
// Seeded PRNG (Mulberry32)
// ============================================================================

export function mulberry32Step(seedState: number): { value: number; nextState: number } {
  const nextState = (seedState + 0x6d2b79f5) | 0
  let t = Math.imul(nextState ^ (nextState >>> 15), 1 | nextState)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296
  return { value, nextState: nextState >>> 0 }
}

function nextFloat(state: RunState): number {
  const step = mulberry32Step(state.rngState)
  state.rngState = step.nextState
  return step.value
}

function nextInt(state: RunState, maxExclusive: number): number {
  if (maxExclusive <= 1) return 0
  return Math.floor(nextFloat(state) * maxExclusive)
}

function pickOne<T>(state: RunState, items: readonly T[]): T {
  return items[nextInt(state, items.length)]
}

export function shuffleDeterministic<T>(
  items: readonly T[],
  rngState: number
): {
  result: T[]
  nextRngState: number
} {
  const arr = [...items]
  let cur = rngState
  for (let i = arr.length - 1; i > 0; i--) {
    const step = mulberry32Step(cur)
    cur = step.nextState
    const j = Math.floor(step.value * (i + 1))
    const tmp = arr[i]
    arr[i] = arr[j]
    arr[j] = tmp
  }
  return { result: arr, nextRngState: cur }
}

function shuffleInRun<T>(state: RunState, items: readonly T[]): T[] {
  const { result, nextRngState } = shuffleDeterministic(items, state.rngState)
  state.rngState = nextRngState
  return result
}

function cloneRun(state: RunState): RunState {
  return structuredClone(state)
}

function nextUid(state: RunState, prefix: string): string {
  state.uidSeq += 1
  return `${prefix}_${state.uidSeq}`
}

export function hasRelic(state: RunState, relicId: string): boolean {
  return state.relics.includes(relicId)
}

function markRelicTriggered(state: RunState, relicId: string): void {
  state.relicTriggerCounts[relicId] = (state.relicTriggerCounts[relicId] ?? 0) + 1
}

// ============================================================================
// 12-Floor 2-Act 3-Column DAG Map Generator
// ============================================================================

export function generateSpireMap(seed: number): {
  map: MapNode[]
  finalBossId: FinalBossId
  nextRngState: number
} {
  let rng = seed >>> 0 || 1337
  const rand = (): number => {
    const step = mulberry32Step(rng)
    rng = step.nextState
    return step.value
  }
  const randInt = (max: number): number => Math.floor(rand() * max)

  const finalBossId = FINAL_BOSS_IDS[randInt(FINAL_BOSS_IDS.length)]
  const nodesByFloor: MapNode[][] = []

  const chooseFloorTypes = (floor: number): MapNodeType[] => {
    if (floor === 1) return ['combat', 'combat', 'combat']
    if (floor === 5) return ['campfire', 'shop', 'campfire']
    if (floor === 6 || floor === 12) return ['boss']
    if (floor === 7) return ['combat', 'mystery', 'combat']
    if (floor === 11) return ['campfire', 'shop', 'campfire']

    const pools: Record<number, MapNodeType[]> = {
      2: ['combat', 'mystery', 'shop'],
      3: ['combat', 'elite', 'mystery'],
      4: ['elite', 'combat', 'shop'],
      8: ['combat', 'elite', 'mystery'],
      9: ['elite', 'shop', 'combat'],
      10: ['elite', 'mystery', 'combat'],
    }
    const base = [...(pools[floor] ?? ['combat', 'mystery', 'combat'])]
    for (let i = base.length - 1; i > 0; i--) {
      const j = randInt(i + 1)
      const tmp = base[i]
      base[i] = base[j]
      base[j] = tmp
    }
    return base
  }

  for (let floor = 1; floor <= SPIRE_TOTAL_FLOORS; floor++) {
    const act: 1 | 2 = floor <= SPIRE_ACT1_BOSS_FLOOR ? 1 : 2
    const types = chooseFloorTypes(floor)
    const row: MapNode[] = types.map((type, idx) => ({
      id: `f${floor}_c${types.length === 1 ? 1 : idx}`,
      floor,
      act,
      col: types.length === 1 ? 1 : idx,
      type,
      nextIds: [],
      visited: false,
    }))
    nodesByFloor.push(row)
  }

  // Connect floor f -> floor f+1 with adjacent columns (|c1 - c2| <= 1) and full reachability
  for (let fIdx = 0; fIdx < nodesByFloor.length - 1; fIdx++) {
    const currentRow = nodesByFloor[fIdx]
    const nextRow = nodesByFloor[fIdx + 1]

    if (nextRow.length === 1) {
      for (const node of currentRow) {
        node.nextIds = [nextRow[0].id]
      }
      continue
    }

    if (currentRow.length === 1) {
      currentRow[0].nextIds = nextRow.map((n) => n.id)
      continue
    }

    const incomingCount = new Map<string, number>(nextRow.map((n) => [n.id, 0]))

    for (const node of currentRow) {
      const candidates = nextRow.filter((target) => Math.abs(target.col - node.col) <= 1)
      const straight = candidates.find((c) => c.col === node.col) ?? candidates[0]
      const chosen = new Set<string>([straight.id])
      if (candidates.length > 1 && rand() < 0.65) {
        const alt = candidates.filter((c) => c.id !== straight.id)
        const extra = alt[randInt(alt.length)]
        chosen.add(extra.id)
      }
      node.nextIds = Array.from(chosen)
      for (const id of node.nextIds) {
        incomingCount.set(id, (incomingCount.get(id) ?? 0) + 1)
      }
    }

    // Ensure every node in nextRow has at least one parent
    for (const target of nextRow) {
      if ((incomingCount.get(target.id) ?? 0) === 0) {
        const validParents = currentRow.filter((p) => Math.abs(p.col - target.col) <= 1)
        const parent = validParents[randInt(validParents.length)] ?? currentRow[0]
        if (!parent.nextIds.includes(target.id)) {
          parent.nextIds.push(target.id)
        }
      }
    }
  }

  return {
    map: nodesByFloor.flat(),
    finalBossId,
    nextRngState: rng,
  }
}

export function getAvailableMapNodeIds(state: RunState): string[] {
  if (state.phase !== 'map') return []
  if (state.floor === 0 || !state.currentNodeId) {
    return state.map.filter((n) => n.floor === 1).map((n) => n.id)
  }
  const current = state.map.find((n) => n.id === state.currentNodeId)
  return current ? [...current.nextIds] : []
}

// ============================================================================
// Run Initialization
// ============================================================================

export function startNewRun(protocolId: ProtocolId, seed = Date.now() & 0x7fffffff): RunState {
  const protocol = PROTOCOLS[protocolId]
  const safeSeed = seed >>> 0 || 424242
  const { map, finalBossId, nextRngState } = generateSpireMap(safeSeed)

  let seq = 0
  const deck: CardInstance[] = protocol.starterDeck.map((cardId) => {
    seq += 1
    return {
      uid: `card_${seq}`,
      cardId,
      upgraded: false,
    }
  })

  return {
    version: SPIRE_SAVE_VERSION,
    seed: safeSeed,
    rngState: nextRngState,
    uidSeq: seq,
    protocolId,
    phase: 'map',
    act: 1,
    floor: 0,
    currentNodeId: null,
    finalBossId,
    hp: protocol.maxHp,
    maxHp: protocol.maxHp,
    gold: 90,
    purgeCount: 0,
    deck,
    relics: [protocol.starterRelicId],
    relicTriggerCounts: {},
    backupCoreUsed: false,
    chips: [],
    map,
    combat: null,
    reward: null,
    shop: null,
    mystery: null,
    campfireDone: false,
    stats: {
      combatsWon: 0,
      elitesWon: 0,
      bossesWon: 0,
      peakTurnDamage: 0,
      totalCardsPlayed: 0,
      totalPurged: 0,
      totalUpgrades: 0,
    },
  }
}

// ============================================================================
// Combat Helpers & Live Dynamic Damage/Block Computation
// ============================================================================

function createInitialStatuses(): PlayerStatuses {
  return {
    strength: 0,
    dexterity: 0,
    thorns: 0,
    barricade: false,
    vulnerable: 0,
    weak: 0,
    thousandBlades: 0,
    reactionFurnace: 0,
    garbageCollector: 0,
    ashProtocolDamage: 0,
    ashProtocolVirus: 0,
    toxicFumes: 0,
  }
}

function createEnemyInstance(state: RunState, enemyId: string): EnemyState {
  const def = ENEMIES[enemyId] ?? ENEMIES.sentry_drone
  return {
    uid: nextUid(state, 'enemy'),
    enemyId: def.id,
    name: def.name,
    tier: def.tier,
    hp: def.maxHp,
    maxHp: def.maxHp,
    block: 0,
    statuses: {
      strength: 0,
      vulnerable: 0,
      weak: 0,
      virus: 0,
      contagion: false,
      metallicize: def.initialMetallicize ?? 0,
      thorns: def.initialThorns ?? 0,
    },
    intentIndex: 0,
    intent: { ...def.pattern[0] },
    clockCounter: 0,
    clockLimit: def.clockLimit ?? 0,
    isHiveCore: Boolean(def.isHiveCore),
    isHiveDrone: Boolean(def.isHiveDrone),
  }
}

function pushFloat(
  combat: CombatState,
  target: 'player' | string,
  text: string,
  tone: CombatFloatEvent['tone']
): void {
  combat.floatSeq += 1
  combat.floatEvents.push({
    id: `flt_${combat.floatSeq}`,
    target,
    text,
    tone,
  })
  if (combat.floatEvents.length > 24) {
    combat.floatEvents.splice(0, combat.floatEvents.length - 24)
  }
}

function pushLog(combat: CombatState, message: string): void {
  combat.log.push(message)
  if (combat.log.length > 40) {
    combat.log.splice(0, combat.log.length - 40)
  }
}

export function getLivingEnemies(combat: CombatState): EnemyState[] {
  return combat.enemies.filter((e) => e.hp > 0)
}

export function computePlayerAttackDamage(
  state: RunState,
  baseDamage: number,
  targetEnemy?: EnemyState | null
): number {
  const combat = state.combat
  if (!combat) return baseDamage
  const trimBonus = hasRelic(state, 'surgical_trimmer') && state.deck.length <= 15 ? 3 : 0
  let dmg = baseDamage + combat.statuses.strength + trimBonus
  if (combat.statuses.weak > 0) {
    dmg = Math.floor(dmg * 0.75)
  }
  if (targetEnemy && targetEnemy.statuses.vulnerable > 0) {
    dmg = Math.floor(dmg * 1.5)
  }
  return Math.max(0, dmg)
}

export function computePlayerBlock(state: RunState, baseBlock: number): number {
  const combat = state.combat
  if (!combat) return baseBlock
  return Math.max(0, baseBlock + combat.statuses.dexterity)
}

export function computeEnemyIntentDamage(
  enemy: EnemyState,
  playerStatuses: PlayerStatuses
): number {
  if (!enemy.intent.damage) return 0
  let dmg = enemy.intent.damage + enemy.statuses.strength
  if (enemy.statuses.weak > 0) {
    dmg = Math.floor(dmg * 0.75)
  }
  if (playerStatuses.vulnerable > 0) {
    dmg = Math.floor(dmg * 1.5)
  }
  return Math.max(0, dmg)
}

export function canPlayCard(state: RunState, card: CardInstance): boolean {
  const combat = state.combat
  if (!combat || combat.outcome !== 'ongoing' || combat.pendingChoice) return false
  const variant = getCardVariant(card.cardId, card.upgraded)
  if (variant.keywords.includes('unplayable')) return false
  if (combat.energy < variant.cost) return false
  return true
}

export function computeCardPreview(
  state: RunState,
  card: CardInstance,
  targetEnemyId?: string | null
): CardPreview {
  const combat = state.combat
  const variant = getCardVariant(card.cardId, card.upgraded)
  const playable = canPlayCard(state, card)

  if (!combat) {
    return {
      cost: variant.cost,
      playable: false,
      damage: variant.damage ?? null,
      baseDamage: variant.damage ?? null,
      hits: variant.hits ?? variant.randomHits ?? 1,
      block: variant.block ?? null,
      baseBlock: variant.block ?? null,
      overclockActive: false,
    }
  }

  const nextPlayCount = combat.cardsPlayedThisTurn + 1
  const overclockActive = Boolean(
    variant.overclockThreshold && nextPlayCount >= variant.overclockThreshold
  )

  const targetEnemy =
    (targetEnemyId ? combat.enemies.find((e) => e.uid === targetEnemyId && e.hp > 0) : null) ??
    getLivingEnemies(combat)[0] ??
    null

  let baseDamage: number | null = variant.damage ?? null
  let hits = variant.hits ?? variant.randomHits ?? 1

  if (variant.blockToDamage) {
    baseDamage = combat.block
  } else if (variant.finisherPerCardDamage) {
    baseDamage = variant.finisherPerCardDamage
    hits = Math.max(1, combat.cardsPlayedThisTurn + 1)
  } else if (baseDamage !== null) {
    if (card.combatDamageBonus) {
      baseDamage += card.combatDamageBonus
    }
    if (variant.damagePerTenBlock) {
      baseDamage += Math.floor(combat.block / 10) * variant.damagePerTenBlock
    }
    if (overclockActive && variant.overclockDoubleDamage) {
      baseDamage *= 2
    }
  }

  const damage =
    baseDamage !== null ? computePlayerAttackDamage(state, baseDamage, targetEnemy) : null

  let baseBlock: number | null = variant.block ?? null
  let block: number | null = null
  if (variant.doubleBlock) {
    baseBlock = combat.block
    block = combat.block
  } else if (baseBlock !== null) {
    if (variant.bonusBlockIfNoAttack && combat.attacksPlayedThisTurn === 0) {
      baseBlock += variant.bonusBlockIfNoAttack
    }
    block = computePlayerBlock(state, baseBlock)
  }

  return {
    cost: variant.cost,
    playable,
    damage,
    baseDamage,
    hits,
    block,
    baseBlock,
    overclockActive,
  }
}

// ============================================================================
// Internal Combat Resolution Primitives
// ============================================================================

function getHandLimit(state: RunState): number {
  return hasRelic(state, 'quantum_loom') ? 10 : 8
}

function getBaseMaxEnergy(state: RunState): number {
  let energy = 3
  if (hasRelic(state, 'fusion_core')) energy += 1
  if (hasRelic(state, 'singularity_lens')) energy += 1
  return energy
}

function addBlockToPlayer(state: RunState, amount: number, fromCard: boolean): void {
  const combat = state.combat
  if (!combat || amount <= 0) return
  combat.block += amount
  pushFloat(combat, 'player', `+${amount} 护甲`, 'block')

  if (fromCard && hasRelic(state, 'tungsten_spikes')) {
    const living = getLivingEnemies(combat)
    if (living.length > 0) {
      markRelicTriggered(state, 'tungsten_spikes')
      const target = pickOne(state, living)
      dealDamageToEnemy(state, target, 3, false, false)
    }
  }
}

function applyVirusToEnemy(
  state: RunState,
  enemy: EnemyState,
  amount: number,
  fromCard: boolean
): void {
  const combat = state.combat
  if (!combat || enemy.hp <= 0 || amount <= 0) return
  let stacks = amount
  if (fromCard && hasRelic(state, 'virus_amplifier')) {
    stacks += 1
    markRelicTriggered(state, 'virus_amplifier')
  }
  enemy.statuses.virus += stacks
  pushFloat(combat, enemy.uid, `+${stacks} 病毒`, 'virus')
}

function checkCombatEnd(state: RunState): void {
  const combat = state.combat
  if (!combat || combat.outcome !== 'ongoing') return
  if (state.hp <= 0) {
    if (hasRelic(state, 'backup_core') && !state.backupCoreUsed) {
      state.backupCoreUsed = true
      markRelicTriggered(state, 'backup_core')
      const healAmt = Math.max(1, Math.floor(state.maxHp * 0.3))
      state.hp = healAmt
      combat.block += 12
      pushFloat(combat, 'player', `备份核心 +${healAmt}`, 'heal')
      pushLog(combat, `急救备份核心触发！免死并恢复 ${healAmt} 生命与 12 护甲。`)
      return
    }
    combat.outcome = 'defeat'
    state.phase = 'defeat'
    return
  }

  if (getLivingEnemies(combat).length === 0) {
    combat.outcome = 'victory'
    handleCombatVictory(state)
  }
}

function handleEnemyDeath(state: RunState, deadEnemy: EnemyState): void {
  const combat = state.combat
  if (!combat) return

  // Hive Drone death exposes Hive Core
  if (deadEnemy.isHiveDrone) {
    for (const ally of getLivingEnemies(combat)) {
      if (ally.isHiveCore) {
        ally.statuses.vulnerable += 3
        pushFloat(combat, ally.uid, '宕机 +3 易伤', 'debuff')
        pushLog(combat, `${deadEnemy.name} 击毁！${ally.name} 暴露 3 层易伤！`)
      }
    }
  }

  // Chain Broadcast (Contagion) death explosion & virus spread
  if (deadEnemy.statuses.contagion) {
    const spreadVirus = deadEnemy.statuses.virus
    const blastDamage = Math.floor(deadEnemy.maxHp * 0.5)
    deadEnemy.statuses.contagion = false
    const others = getLivingEnemies(combat)
    if (others.length > 0) {
      pushLog(
        combat,
        `链式广播引爆！${deadEnemy.name} 将 ${spreadVirus} 层病毒传染并对全体造成 ${blastDamage} 爆炸伤害！`
      )
      for (const other of others) {
        if (spreadVirus > 0) {
          other.statuses.virus += spreadVirus
          pushFloat(combat, other.uid, `传染 +${spreadVirus} 病毒`, 'virus')
        }
        if (blastDamage > 0) {
          dealDamageToEnemy(state, other, blastDamage, false, false)
        }
      }
    }
  }
}

function dealDamageToEnemy(
  state: RunState,
  enemy: EnemyState,
  rawDamage: number,
  isAttack: boolean,
  ignoreBlock: boolean
): number {
  const combat = state.combat
  if (!combat || enemy.hp <= 0 || rawDamage <= 0) return 0

  let remaining = rawDamage
  if (!ignoreBlock && enemy.block > 0) {
    const blocked = Math.min(enemy.block, remaining)
    enemy.block -= blocked
    remaining -= blocked
  }

  if (remaining > 0) {
    enemy.hp = Math.max(0, enemy.hp - remaining)
    combat.turnDamageDealt += remaining
    if (combat.turnDamageDealt > state.stats.peakTurnDamage) {
      state.stats.peakTurnDamage = combat.turnDamageDealt
    }
    pushFloat(combat, enemy.uid, `-${remaining}`, ignoreBlock ? 'virus' : 'damage')
  } else {
    pushFloat(combat, enemy.uid, '格挡', 'block')
  }

  // Enemy thorns retaliate on player attacks
  if (isAttack && enemy.statuses.thorns > 0 && state.hp > 0) {
    dealDamageToPlayer(state, enemy.statuses.thorns, false)
  }

  if (enemy.hp <= 0) {
    handleEnemyDeath(state, enemy)
  }

  checkCombatEnd(state)
  return remaining
}

function dealDamageToPlayer(state: RunState, rawDamage: number, ignoreBlock: boolean): number {
  const combat = state.combat
  if (!combat || rawDamage <= 0 || state.hp <= 0) return 0

  let remaining = rawDamage
  if (!ignoreBlock && combat.block > 0) {
    const blocked = Math.min(combat.block, remaining)
    combat.block -= blocked
    remaining -= blocked
  }

  if (remaining > 0) {
    state.hp = Math.max(0, state.hp - remaining)
    pushFloat(combat, 'player', `-${remaining} HP`, 'damage')
  } else {
    pushFloat(combat, 'player', '格挡', 'block')
  }

  checkCombatEnd(state)
  return remaining
}

function triggerCardExhausted(state: RunState, card: CardInstance, depth = 0): void {
  const combat = state.combat
  if (!combat) return
  combat.exhaustPile.push(card)

  if (combat.statuses.reactionFurnace > 0) {
    addBlockToPlayer(state, combat.statuses.reactionFurnace, false)
  }

  if (combat.statuses.ashProtocolDamage > 0) {
    const living = getLivingEnemies(combat)
    if (living.length > 0) {
      const target = pickOne(state, living)
      dealDamageToEnemy(state, target, combat.statuses.ashProtocolDamage, false, false)
      if (target.hp > 0 && combat.statuses.ashProtocolVirus > 0) {
        applyVirusToEnemy(state, target, combat.statuses.ashProtocolVirus, false)
      }
    }
  }

  if (hasRelic(state, 'nano_recycler') && combat.outcome === 'ongoing' && depth < 12) {
    markRelicTriggered(state, 'nano_recycler')
    drawCardsInternal(state, 1, depth + 1)
  }
}

function drawCardsInternal(state: RunState, count: number, depth = 0): void {
  const combat = state.combat
  if (!combat || combat.outcome !== 'ongoing' || count <= 0 || depth > 14) return
  const handLimit = getHandLimit(state)

  for (let i = 0; i < count; i++) {
    if (combat.outcome !== 'ongoing') break
    if (combat.hand.length >= handLimit) break

    if (combat.drawPile.length === 0) {
      if (combat.discardPile.length === 0) break
      combat.drawPile = shuffleInRun(state, combat.discardPile)
      combat.discardPile = []
    }

    const drawn = combat.drawPile.pop()
    if (!drawn) break

    const def = CARDS[drawn.cardId]
    // Garbage Collector power: auto-exhaust status cards on draw, deal AOE, draw 2!
    if (def && def.type === 'status' && combat.statuses.garbageCollector > 0) {
      pushLog(
        combat,
        `垃圾回收协议粉碎「${def.name}」：全体 ${combat.statuses.garbageCollector} 伤害并抽 2 牌！`
      )
      triggerCardExhausted(state, drawn, depth + 1)
      for (const enemy of getLivingEnemies(combat)) {
        dealDamageToEnemy(state, enemy, combat.statuses.garbageCollector, false, false)
      }
      if (combat.outcome === 'ongoing') {
        drawCardsInternal(state, 2, depth + 1)
      }
      continue
    }

    combat.hand.push(drawn)
  }
}

function triggerManualDiscard(state: RunState, card: CardInstance): void {
  const combat = state.combat
  if (!combat) return
  combat.discardPile.push(card)

  if (hasRelic(state, 'discard_dynamo')) {
    markRelicTriggered(state, 'discard_dynamo')
    addBlockToPlayer(state, 4, false)
    const living = getLivingEnemies(combat)
    if (living.length > 0) {
      dealDamageToEnemy(state, pickOne(state, living), 4, false, false)
    }
  }

  const variant = getCardVariant(card.cardId, card.upgraded)
  if (variant.keywords.includes('reflex')) {
    const def = CARDS[card.cardId]
    pushLog(combat, `弃置触发「${def?.name ?? card.cardId}」！`)
    if (variant.reflexEnergy) {
      combat.energy += variant.reflexEnergy
      pushFloat(combat, 'player', `+${variant.reflexEnergy} 能量`, 'buff')
    }
    if (variant.reflexRandomDamage) {
      const living = getLivingEnemies(combat)
      if (living.length > 0) {
        const target = pickOne(state, living)
        dealDamageToEnemy(state, target, variant.reflexRandomDamage, false, false)
      }
    }
    if (variant.reflexDraw) {
      drawCardsInternal(state, variant.reflexDraw)
    }
  }

  checkMobiusLoop(state)
}

function checkMobiusLoop(state: RunState): void {
  const combat = state.combat
  if (!combat || combat.outcome !== 'ongoing' || combat.pendingChoice) return
  if (
    hasRelic(state, 'mobius_loop') &&
    combat.hand.length === 0 &&
    combat.mobiusTriggersThisTurn < 4 &&
    (combat.drawPile.length > 0 || combat.discardPile.length > 0)
  ) {
    combat.mobiusTriggersThisTurn += 1
    markRelicTriggered(state, 'mobius_loop')
    pushFloat(combat, 'player', '莫比乌斯 +2牌', 'system')
    pushLog(combat, '莫比乌斯回路触发：手牌清空，立即抽 2 张牌！')
    drawCardsInternal(state, 2)
  }
}

// ============================================================================
// Combat Lifecycle
// ============================================================================

function startPlayerTurnInternal(state: RunState): void {
  const combat = state.combat
  if (!combat || combat.outcome !== 'ongoing') return

  combat.turn += 1
  combat.cardsPlayedThisTurn = 0
  combat.attacksPlayedThisTurn = 0
  combat.mobiusTriggersThisTurn = 0
  combat.prismUsedThisTurn = false
  combat.turnDamageDealt = 0

  // Block retention rules
  if (combat.turn > 1) {
    if (combat.statuses.barricade) {
      // Keep all block
    } else if (hasRelic(state, 'obsidian_reactor')) {
      const kept = Math.min(8, combat.block)
      if (kept > 0) markRelicTriggered(state, 'obsidian_reactor')
      combat.block = kept
    } else {
      combat.block = 0
    }
  }

  // Energy refresh (with Energy Capacitor preservation)
  const baseEnergy = getBaseMaxEnergy(state)
  combat.maxEnergy = baseEnergy
  if (combat.turn === 1) {
    combat.energy = baseEnergy
  } else if (hasRelic(state, 'energy_capacitor')) {
    const carried = combat.energy
    if (carried > 0) markRelicTriggered(state, 'energy_capacitor')
    combat.energy = Math.min(6, baseEnergy + carried)
  } else {
    combat.energy = baseEnergy
  }

  // Turn-1 relic bonuses
  if (combat.turn === 1 && hasRelic(state, 'overclock_chipset')) {
    markRelicTriggered(state, 'overclock_chipset')
    combat.energy += 1
  }

  // Toxic Fumes start-of-turn virus
  if (combat.statuses.toxicFumes > 0) {
    for (const enemy of getLivingEnemies(combat)) {
      applyVirusToEnemy(state, enemy, combat.statuses.toxicFumes, false)
    }
  }

  // Draw hand
  let drawCount = hasRelic(state, 'quantum_loom') ? 7 : 5
  if (combat.turn === 1 && hasRelic(state, 'overclock_chipset')) {
    drawCount += 2
  }
  drawCardsInternal(state, drawCount)
}

export function startCombatState(
  inputState: RunState,
  nodeType: 'combat' | 'elite' | 'boss',
  customEnemyIds?: readonly string[]
): RunState {
  const state = cloneRun(inputState)

  let enemyIds: readonly string[]
  if (customEnemyIds && customEnemyIds.length > 0) {
    enemyIds = customEnemyIds
  } else if (nodeType === 'boss') {
    if (state.act === 1) {
      enemyIds = ['firewall_guardian']
    } else {
      enemyIds =
        state.finalBossId === 'hive_core' ? ['hive_core', 'hive_drone'] : [state.finalBossId]
    }
  } else if (nodeType === 'elite') {
    enemyIds =
      state.act === 1
        ? pickOne(state, ACT1_ELITE_ENCOUNTERS)
        : pickOne(state, ACT2_ELITE_ENCOUNTERS)
  } else {
    enemyIds =
      state.act === 1
        ? pickOne(state, ACT1_NORMAL_ENCOUNTERS)
        : pickOne(state, ACT2_NORMAL_ENCOUNTERS)
  }

  const enemies = enemyIds.map((id) => createEnemyInstance(state, id))

  // Clone deck for combat & place Innate cards on top of drawPile (end of array since pop draws from end)
  const combatDeck: CardInstance[] = state.deck.map((c) => ({
    uid: c.uid,
    cardId: c.cardId,
    upgraded: c.upgraded,
    combatDamageBonus: 0,
  }))

  // Fusion Core adds 2 Overheat Noise into draw pile
  if (hasRelic(state, 'fusion_core')) {
    markRelicTriggered(state, 'fusion_core')
    combatDeck.push(
      { uid: nextUid(state, 'tmp'), cardId: 'overheat_noise', upgraded: false },
      { uid: nextUid(state, 'tmp'), cardId: 'overheat_noise', upgraded: false }
    )
  }

  const innateCards: CardInstance[] = []
  const regularCards: CardInstance[] = []
  for (const card of combatDeck) {
    const variant = getCardVariant(card.cardId, card.upgraded)
    if (variant.keywords.includes('innate')) {
      innateCards.push(card)
    } else {
      regularCards.push(card)
    }
  }

  const shuffledRegular = shuffleInRun(state, regularCards)
  const drawPile = [...shuffledRegular, ...innateCards]

  const statuses = createInitialStatuses()

  const combat: CombatState = {
    nodeType,
    turn: 0,
    energy: getBaseMaxEnergy(state),
    maxEnergy: getBaseMaxEnergy(state),
    block: 0,
    cardsPlayedThisTurn: 0,
    attacksPlayedThisTurn: 0,
    mobiusTriggersThisTurn: 0,
    prismUsedThisTurn: false,
    turnDamageDealt: 0,
    statuses,
    drawPile,
    hand: [],
    discardPile: [],
    exhaustPile: [],
    enemies,
    pendingChoice: null,
    log: [`遭遇：${enemies.map((e) => e.name).join(' + ')}`],
    floatEvents: [],
    floatSeq: 0,
    outcome: 'ongoing',
  }

  state.combat = combat
  state.phase = 'combat'

  // Start-of-combat relics
  if (hasRelic(state, 'obsidian_reactor')) {
    markRelicTriggered(state, 'obsidian_reactor')
    combat.block += 10
    pushFloat(combat, 'player', '+10 反应炉护甲', 'block')
  }
  if (hasRelic(state, 'kinetic_boots')) {
    markRelicTriggered(state, 'kinetic_boots')
    combat.statuses.dexterity += 1
    combat.block += 6
  }
  if (hasRelic(state, 'thorns_mesh')) {
    markRelicTriggered(state, 'thorns_mesh')
    combat.statuses.thorns += 4
  }
  if (hasRelic(state, 'zero_day_beacon')) {
    markRelicTriggered(state, 'zero_day_beacon')
    for (const enemy of combat.enemies) {
      applyVirusToEnemy(state, enemy, 3, false)
      enemy.statuses.vulnerable += 1
      pushFloat(combat, enemy.uid, '+1 易伤', 'debuff')
    }
  }

  startPlayerTurnInternal(state)
  return state
}

// ============================================================================
// Card Execution
// ============================================================================

function executeCardEffect(
  state: RunState,
  card: CardInstance,
  targetEnemyId: string | null,
  overclockActive: boolean
): void {
  const combat = state.combat
  if (!combat || combat.outcome !== 'ongoing') return

  const def = CARDS[card.cardId]
  const variant = getCardVariant(card.cardId, card.upgraded)

  const resolveSingleTarget = (): EnemyState | null => {
    if (targetEnemyId) {
      const explicit = combat.enemies.find((e) => e.uid === targetEnemyId && e.hp > 0)
      if (explicit) return explicit
    }
    return getLivingEnemies(combat)[0] ?? null
  }

  // 1. Block gain
  if (variant.doubleBlock) {
    if (combat.block > 0) {
      addBlockToPlayer(state, combat.block, true)
    }
  } else if (variant.block) {
    let baseBlock = variant.block
    if (variant.bonusBlockIfNoAttack && combat.attacksPlayedThisTurn === 0) {
      baseBlock += variant.bonusBlockIfNoAttack
    }
    addBlockToPlayer(state, computePlayerBlock(state, baseBlock), true)
  }

  // 2. Energy gain
  if (variant.energyGain) {
    combat.energy += variant.energyGain
    pushFloat(combat, 'player', `+${variant.energyGain} 能量`, 'buff')
  }

  // 3. Player Powers / Buffs
  if (variant.strengthGain) {
    combat.statuses.strength += variant.strengthGain
    pushFloat(combat, 'player', `+${variant.strengthGain} 算力`, 'buff')
  }
  if (variant.dexterityGain) {
    combat.statuses.dexterity += variant.dexterityGain
    pushFloat(combat, 'player', `+${variant.dexterityGain} 防火墙`, 'buff')
  }
  if (variant.thornsGain) {
    combat.statuses.thorns += variant.thornsGain
    pushFloat(combat, 'player', `+${variant.thornsGain} 反伤`, 'buff')
  }
  if (variant.barricade) {
    combat.statuses.barricade = true
    pushFloat(combat, 'player', '护盾永固', 'buff')
  }
  if (variant.thousandBlades) {
    combat.statuses.thousandBlades += variant.thousandBlades
    pushFloat(combat, 'player', `千刃 +${variant.thousandBlades}`, 'buff')
  }
  if (variant.reactionFurnace) {
    combat.statuses.reactionFurnace += variant.reactionFurnace
    pushFloat(combat, 'player', `熔炉 +${variant.reactionFurnace}`, 'buff')
  }
  if (variant.garbageCollectorDamage) {
    combat.statuses.garbageCollector += variant.garbageCollectorDamage
    pushFloat(combat, 'player', `回收 +${variant.garbageCollectorDamage}`, 'buff')
  }
  if (variant.ashProtocolDamage) {
    combat.statuses.ashProtocolDamage += variant.ashProtocolDamage
    combat.statuses.ashProtocolVirus += variant.ashProtocolVirus ?? 0
    pushFloat(combat, 'player', '灰烬算力激活', 'buff')
  }
  if (variant.toxicFumes) {
    combat.statuses.toxicFumes += variant.toxicFumes
    pushFloat(combat, 'player', `毒雾 +${variant.toxicFumes}`, 'buff')
  }

  // 4. Attacks / Debuffs / Virus
  if (variant.randomHits && variant.damage) {
    for (let i = 0; i < variant.randomHits; i++) {
      const living = getLivingEnemies(combat)
      if (living.length === 0 || combat.outcome !== 'ongoing') break
      const target = pickOne(state, living)
      const dmg = computePlayerAttackDamage(state, variant.damage, target)
      dealDamageToEnemy(state, target, dmg, true, false)
      if (target.hp > 0 && variant.virus) {
        applyVirusToEnemy(state, target, variant.virus, true)
      }
    }
  } else if (def.target === 'all') {
    const living = [...getLivingEnemies(combat)]
    for (const enemy of living) {
      if (enemy.hp <= 0 || combat.outcome !== 'ongoing') continue
      if (variant.damage !== undefined) {
        let baseDmg = variant.damage
        if (variant.damagePerTenBlock) {
          baseDmg += Math.floor(combat.block / 10) * variant.damagePerTenBlock
        }
        const dmg = computePlayerAttackDamage(state, baseDmg, enemy)
        dealDamageToEnemy(state, enemy, dmg, true, false)
      }
      if (enemy.hp > 0) {
        if (variant.virus) applyVirusToEnemy(state, enemy, variant.virus, true)
        if (variant.vulnerable) {
          enemy.statuses.vulnerable += variant.vulnerable
          pushFloat(combat, enemy.uid, `+${variant.vulnerable} 易伤`, 'debuff')
        }
        if (variant.weak) {
          enemy.statuses.weak += variant.weak
          pushFloat(combat, enemy.uid, `+${variant.weak} 虚弱`, 'debuff')
        }
      }
    }
  } else if (def.target === 'single') {
    const target = resolveSingleTarget()
    if (target) {
      const hadVirusBefore = target.statuses.virus > 0
      let baseDmg: number | null = variant.damage ?? null
      let hits = variant.hits ?? 1

      if (variant.blockToDamage) {
        baseDmg = combat.block
      } else if (variant.finisherPerCardDamage) {
        baseDmg = variant.finisherPerCardDamage
        hits = Math.max(1, combat.cardsPlayedThisTurn)
      } else if (baseDmg !== null) {
        if (card.combatDamageBonus) {
          baseDmg += card.combatDamageBonus
        }
        if (overclockActive && variant.overclockDoubleDamage) {
          baseDmg *= 2
        }
      }

      if (baseDmg !== null) {
        for (let h = 0; h < hits; h++) {
          if (target.hp <= 0 || combat.outcome !== 'ongoing') break
          const dmg = computePlayerAttackDamage(state, baseDmg, target)
          dealDamageToEnemy(state, target, dmg, true, false)
        }
      }

      if (target.hp > 0 && combat.outcome === 'ongoing') {
        if (variant.virus) {
          applyVirusToEnemy(state, target, variant.virus, true)
        }
        if (variant.virusMultiplier && target.statuses.virus > 0) {
          const prev = target.statuses.virus
          const next = prev * variant.virusMultiplier
          target.statuses.virus = next
          pushFloat(combat, target.uid, `病毒 ×${variant.virusMultiplier} (${next})`, 'virus')
          pushLog(combat, `催化倍增生效！${target.name} 病毒由 ${prev} 跃升至 ${next} 层！`)
        }
        if (variant.applyContagion) {
          target.statuses.contagion = true
          pushFloat(combat, target.uid, '死亡传染', 'virus')
        }
        if (variant.detonateVirus && target.statuses.virus > 0) {
          const vDmg = target.statuses.virus
          dealDamageToEnemy(state, target, vDmg, false, true)
        }
        if (target.hp > 0 && variant.vulnerable) {
          target.statuses.vulnerable += variant.vulnerable
          pushFloat(combat, target.uid, `+${variant.vulnerable} 易伤`, 'debuff')
        }
        if (target.hp > 0 && overclockActive && variant.overclockVulnerable) {
          target.statuses.vulnerable += variant.overclockVulnerable
          pushFloat(combat, target.uid, `超频 +${variant.overclockVulnerable} 易伤`, 'debuff')
        }
        if (target.hp > 0 && variant.weak) {
          target.statuses.weak += variant.weak
          pushFloat(combat, target.uid, `+${variant.weak} 虚弱`, 'debuff')
        }
      }

      if (variant.drawIfTargetHasVirus && hadVirusBefore && combat.outcome === 'ongoing') {
        drawCardsInternal(state, 1)
      }
    }
  }

  // 5. Exhaust all non-attack cards in hand (Firewall Burn)
  if (variant.exhaustNonAttacksBlock && combat.outcome === 'ongoing') {
    const toExhaust: CardInstance[] = []
    const remaining: CardInstance[] = []
    for (const h of combat.hand) {
      const hDef = CARDS[h.cardId]
      if (hDef && hDef.type !== 'attack') {
        toExhaust.push(h)
      } else {
        remaining.push(h)
      }
    }
    combat.hand = remaining
    for (const ex of toExhaust) {
      triggerCardExhausted(state, ex)
      addBlockToPlayer(state, computePlayerBlock(state, variant.exhaustNonAttacksBlock), true)
    }
    if (toExhaust.length > 0 && variant.exhaustNonAttacksDraw && combat.outcome === 'ongoing') {
      drawCardsInternal(state, toExhaust.length * variant.exhaustNonAttacksDraw)
    }
  }

  // 6. Add Micro Blades to hand
  if (variant.addMicroBlades && combat.outcome === 'ongoing') {
    const limit = getHandLimit(state)
    for (let i = 0; i < variant.addMicroBlades; i++) {
      if (combat.hand.length >= limit) break
      combat.hand.push({
        uid: nextUid(state, 'tok'),
        cardId: 'micro_blade',
        upgraded: false,
      })
    }
  }

  // 7. Add Overheat Noise to discard
  if (variant.addOverheatToDiscard && combat.outcome === 'ongoing') {
    for (let i = 0; i < variant.addOverheatToDiscard; i++) {
      combat.discardPile.push({
        uid: nextUid(state, 'sts'),
        cardId: 'overheat_noise',
        upgraded: false,
      })
    }
  }

  // 8. Draw cards
  if (variant.draw && combat.outcome === 'ongoing') {
    drawCardsInternal(state, variant.draw)
  }
  if (overclockActive && variant.overclockDraw && combat.outcome === 'ongoing') {
    drawCardsInternal(state, variant.overclockDraw)
  }

  // 9. Interactive hand choice (Discard / Exhaust)
  if (variant.handChoice && combat.outcome === 'ongoing' && combat.hand.length > 0) {
    combat.pendingChoice = {
      mode: variant.handChoice,
      sourceCardName: def.name,
      remaining: 1,
    }
  }
}

export function playCard(
  inputState: RunState,
  cardUid: string,
  targetEnemyId?: string | null,
  chosenHandUid?: string
): RunState {
  const state = cloneRun(inputState)
  const combat = state.combat
  if (!combat || combat.outcome !== 'ongoing' || combat.pendingChoice) return inputState

  const cardIdx = combat.hand.findIndex((c) => c.uid === cardUid)
  if (cardIdx === -1) return inputState

  const card = combat.hand[cardIdx]
  if (!canPlayCard(state, card)) return inputState

  const def = CARDS[card.cardId]
  const variant = getCardVariant(card.cardId, card.upgraded)

  // Deduct cost & remove card from hand
  combat.energy -= variant.cost
  combat.hand.splice(cardIdx, 1)
  combat.cardsPlayedThisTurn += 1
  state.stats.totalCardsPlayed += 1
  if (def.type === 'attack') {
    combat.attacksPlayedThisTurn += 1
  }

  const overclockActive = Boolean(
    variant.overclockThreshold && combat.cardsPlayedThisTurn >= variant.overclockThreshold
  )

  pushLog(combat, `打出「${def.name}${card.upgraded ? '+' : ''}」`)

  // Prism Splitter: check if 1st 0-cost card this turn
  const shouldPrismDouble =
    variant.cost === 0 && hasRelic(state, 'prism_splitter') && !combat.prismUsedThisTurn
  if (shouldPrismDouble) {
    combat.prismUsedThisTurn = true
    markRelicTriggered(state, 'prism_splitter')
  }

  // Quantum Coprocessor: 3rd card each turn refunds 1 energy & draws 1
  if (combat.cardsPlayedThisTurn === 3 && hasRelic(state, 'quantum_coprocessor')) {
    markRelicTriggered(state, 'quantum_coprocessor')
    combat.energy += 1
    pushFloat(combat, 'player', '协处理器 +1费 +1牌', 'system')
    drawCardsInternal(state, 1)
  }

  // Neural Calibrator: every 3rd attack card each turn grants +1 Strength
  if (
    def.type === 'attack' &&
    combat.attacksPlayedThisTurn % 3 === 0 &&
    hasRelic(state, 'neural_calibrator')
  ) {
    markRelicTriggered(state, 'neural_calibrator')
    combat.statuses.strength += 1
    pushFloat(combat, 'player', '校准 +1 算力', 'buff')
  }

  // Thousand Blades power: damage all enemies whenever a card is played
  if (combat.statuses.thousandBlades > 0 && combat.outcome === 'ongoing') {
    for (const enemy of getLivingEnemies(combat)) {
      dealDamageToEnemy(state, enemy, combat.statuses.thousandBlades, false, true)
    }
  }

  // Execute card effect
  if (combat.outcome === 'ongoing') {
    executeCardEffect(state, card, targetEnemyId ?? null, overclockActive)
  }

  // Prism Splitter second cast
  if (shouldPrismDouble && combat.outcome === 'ongoing') {
    pushLog(combat, `棱镜分束器复制释放「${def.name}」！`)
    executeCardEffect(state, card, targetEnemyId ?? null, overclockActive)
  }

  // Destination pile for the played card
  if (def.type === 'power') {
    // Power cards stay active for combat and are not cycled into discard/exhaust
  } else if (variant.keywords.includes('exhaust')) {
    triggerCardExhausted(state, card)
  } else {
    combat.discardPile.push(card)
  }

  // Chronos Boss 10-card clock pulse
  if (combat.outcome === 'ongoing') {
    for (const enemy of getLivingEnemies(combat)) {
      if (enemy.clockLimit > 0) {
        enemy.clockCounter += 1
        if (enemy.clockCounter >= enemy.clockLimit) {
          enemy.clockCounter = 0
          enemy.statuses.strength += 2
          enemy.block += 14
          pushFloat(combat, enemy.uid, '时钟脉冲 +2算力 +14甲', 'buff')
          pushLog(combat, `${enemy.name} 触发 10 牌时钟脉冲：获得 +2 算力与 14 护甲！`)
        }
      }
    }
  }

  // If caller immediately supplied chosenHandUid for hand-choice card
  if (chosenHandUid && combat.pendingChoice) {
    return resolveHandChoice(state, chosenHandUid)
  }

  checkMobiusLoop(state)
  checkCombatEnd(state)
  return state
}

export function resolveHandChoice(inputState: RunState, chosenCardUid: string): RunState {
  const state = cloneRun(inputState)
  const combat = state.combat
  if (!combat || !combat.pendingChoice || combat.outcome !== 'ongoing') return inputState

  const idx = combat.hand.findIndex((c) => c.uid === chosenCardUid)
  if (idx === -1) return inputState

  const [chosen] = combat.hand.splice(idx, 1)
  const mode = combat.pendingChoice.mode
  combat.pendingChoice.remaining -= 1
  if (combat.pendingChoice.remaining <= 0 || combat.hand.length === 0) {
    combat.pendingChoice = null
  }

  if (mode === 'discard') {
    triggerManualDiscard(state, chosen)
  } else {
    const def = CARDS[chosen.cardId]
    pushLog(combat, `消耗手牌「${def?.name ?? chosen.cardId}」`)
    triggerCardExhausted(state, chosen)
    checkMobiusLoop(state)
  }

  checkCombatEnd(state)
  return state
}

// ============================================================================
// Tactical Chips (Consumables)
// ============================================================================

export function activateChip(
  inputState: RunState,
  slotIndex: number,
  targetEnemyId?: string | null
): RunState {
  const state = cloneRun(inputState)
  const combat = state.combat
  if (!combat || combat.outcome !== 'ongoing' || combat.pendingChoice) return inputState
  if (slotIndex < 0 || slotIndex >= state.chips.length) return inputState

  const chipId = state.chips[slotIndex]
  const chip = CHIPS[chipId]
  state.chips.splice(slotIndex, 1)
  pushLog(combat, `激活战术芯片「${chip.name}」`)

  switch (chipId) {
    case 'overclock_chip':
      combat.energy += 2
      pushFloat(combat, 'player', '+2 能量', 'buff')
      break
    case 'forcefield_chip':
      addBlockToPlayer(state, 15, false)
      break
    case 'refactor_chip':
      drawCardsInternal(state, 3)
      break
    case 'catalyst_chip': {
      const target =
        (targetEnemyId ? combat.enemies.find((e) => e.uid === targetEnemyId && e.hp > 0) : null) ??
        getLivingEnemies(combat)[0] ??
        null
      if (target) {
        applyVirusToEnemy(state, target, 3, false)
        if (target.statuses.virus > 0) {
          dealDamageToEnemy(state, target, target.statuses.virus, false, true)
        }
      }
      break
    }
    case 'jammer_chip':
      for (const enemy of getLivingEnemies(combat)) {
        enemy.statuses.vulnerable += 2
        enemy.statuses.weak += 2
        pushFloat(combat, enemy.uid, '+2易伤 +2虚弱', 'debuff')
      }
      break
    case 'repair_chip': {
      const heal = Math.max(1, Math.floor(state.maxHp * 0.25))
      state.hp = Math.min(state.maxHp, state.hp + heal)
      pushFloat(combat, 'player', `+${heal} 生命`, 'heal')
      break
    }
  }

  checkCombatEnd(state)
  return state
}

export function discardChip(inputState: RunState, slotIndex: number): RunState {
  if (slotIndex < 0 || slotIndex >= inputState.chips.length) return inputState
  const state = cloneRun(inputState)
  state.chips.splice(slotIndex, 1)
  return state
}

// ============================================================================
// End Player Turn & Enemy Turn Resolution
// ============================================================================

export function endPlayerTurn(inputState: RunState): RunState {
  const state = cloneRun(inputState)
  const combat = state.combat
  if (!combat || combat.outcome !== 'ongoing' || combat.pendingChoice) return inputState

  // 1. Resolve End-of-Turn Hand (Retain, Ethereal, Corrupt Sector, Discard)
  const retainedHand: CardInstance[] = []
  const handSnapshot = [...combat.hand]
  combat.hand = []

  for (const card of handSnapshot) {
    const variant = getCardVariant(card.cardId, card.upgraded)
    if (variant.keywords.includes('retain')) {
      if (variant.retainDamageBonus) {
        card.combatDamageBonus = (card.combatDamageBonus ?? 0) + variant.retainDamageBonus
      }
      retainedHand.push(card)
    } else if (variant.keywords.includes('ethereal')) {
      triggerCardExhausted(state, card)
    } else {
      if (card.cardId === 'corrupt_sector') {
        dealDamageToPlayer(state, 2, true)
      }
      combat.discardPile.push(card)
    }
  }
  combat.hand = retainedHand

  if (combat.outcome !== 'ongoing') return state

  // 2. Enemy Actions
  const actingEnemies = [...getLivingEnemies(combat)]
  for (const enemy of actingEnemies) {
    if (enemy.hp <= 0 || combat.outcome !== 'ongoing') continue

    // Virus tick at start of enemy's turn (ignores block!)
    if (enemy.statuses.virus > 0) {
      const vDmg = enemy.statuses.virus
      enemy.statuses.virus -= 1
      dealDamageToEnemy(state, enemy, vDmg, false, true)
      if (enemy.hp <= 0 || combat.outcome !== 'ongoing') continue
    }

    // Clear previous enemy block before intent
    enemy.block = 0
    const intent = enemy.intent

    if (intent.block) {
      enemy.block += intent.block
      pushFloat(combat, enemy.uid, `+${intent.block} 甲`, 'block')
    }

    if (intent.strengthGain) {
      enemy.statuses.strength += intent.strengthGain
      pushFloat(combat, enemy.uid, `+${intent.strengthGain} 算力`, 'buff')
    }

    if (intent.supportAllyBlock || intent.supportAllyStrength) {
      for (const ally of getLivingEnemies(combat)) {
        if (ally.uid === enemy.uid) continue
        if (intent.supportAllyBlock) {
          ally.block += intent.supportAllyBlock
          pushFloat(combat, ally.uid, `+${intent.supportAllyBlock} 援护甲`, 'block')
        }
        if (intent.supportAllyStrength) {
          ally.statuses.strength += intent.supportAllyStrength
          pushFloat(combat, ally.uid, `+${intent.supportAllyStrength} 算力`, 'buff')
        }
      }
    }

    if (intent.summonEnemyId) {
      const hasLivingDrone = getLivingEnemies(combat).some(
        (e) => e.enemyId === intent.summonEnemyId
      )
      if (!hasLivingDrone) {
        const summoned = createEnemyInstance(state, intent.summonEnemyId)
        summoned.hp = Math.min(summoned.maxHp, 45)
        summoned.maxHp = summoned.hp
        combat.enemies.push(summoned)
        pushLog(combat, `${enemy.name} 重构部署了「${summoned.name}」！`)
      }
    }

    if (intent.damage) {
      const hits = intent.hits ?? 1
      const perHit = computeEnemyIntentDamage(enemy, combat.statuses)
      for (let h = 0; h < hits; h++) {
        if (combat.outcome !== 'ongoing') break
        dealDamageToPlayer(state, perHit, false)
        // Player Thorns retaliate
        if (combat.statuses.thorns > 0 && enemy.hp > 0 && combat.outcome === 'ongoing') {
          dealDamageToEnemy(state, enemy, combat.statuses.thorns, false, false)
        }
      }
    }

    if (combat.outcome !== 'ongoing') break

    if (intent.vulnerable) {
      combat.statuses.vulnerable += intent.vulnerable
      pushFloat(combat, 'player', `+${intent.vulnerable} 易伤`, 'debuff')
    }
    if (intent.weak) {
      combat.statuses.weak += intent.weak
      pushFloat(combat, 'player', `+${intent.weak} 虚弱`, 'debuff')
    }
    if (intent.addStatusCardId && intent.addStatusCount) {
      for (let s = 0; s < intent.addStatusCount; s++) {
        combat.discardPile.push({
          uid: nextUid(state, 'sts'),
          cardId: intent.addStatusCardId,
          upgraded: false,
        })
      }
      const sDef = CARDS[intent.addStatusCardId]
      pushLog(combat, `${enemy.name} 注入 ${intent.addStatusCount} 张「${sDef?.name ?? '状态牌'}」`)
    }

    // Metallicize end of enemy turn
    if (enemy.hp > 0 && enemy.statuses.metallicize > 0) {
      enemy.block += enemy.statuses.metallicize
      pushFloat(combat, enemy.uid, `金属化 +${enemy.statuses.metallicize}`, 'block')
    }

    // Decay enemy debuffs
    if (enemy.statuses.vulnerable > 0) enemy.statuses.vulnerable -= 1
    if (enemy.statuses.weak > 0) enemy.statuses.weak -= 1

    // Advance enemy intent
    const enemyDef = ENEMIES[enemy.enemyId]
    if (enemyDef) {
      enemy.intentIndex = (enemy.intentIndex + 1) % enemyDef.pattern.length
      enemy.intent = { ...enemyDef.pattern[enemy.intentIndex] }
    }
  }

  if (combat.outcome !== 'ongoing') return state

  // Decay player debuffs
  if (combat.statuses.vulnerable > 0) combat.statuses.vulnerable -= 1
  if (combat.statuses.weak > 0) combat.statuses.weak -= 1

  // Start next player turn
  startPlayerTurnInternal(state)
  return state
}

// ============================================================================
// Victory, Rewards & Drafting
// ============================================================================

function rollCardReward(state: RunState, nodeType: 'combat' | 'elite' | 'boss'): CardInstance[] {
  const pickedIds = new Set<string>()
  const choices: CardInstance[] = []

  const pickRarity = (): CardRarity => {
    if (nodeType === 'boss') return 'rare'
    const r = nextFloat(state)
    if (nodeType === 'elite') {
      if (r < 0.35) return 'rare'
      if (r < 0.8) return 'uncommon'
      return 'common'
    }
    if (r < 0.14) return 'rare'
    if (r < 0.52) return 'uncommon'
    return 'common'
  }

  for (let i = 0; i < 3; i++) {
    const targetRarity = pickRarity()
    const pool = DRAFTABLE_CARD_IDS.filter(
      (id) => CARDS[id].rarity === targetRarity && !pickedIds.has(id)
    )
    const fallbackPool = DRAFTABLE_CARD_IDS.filter((id) => !pickedIds.has(id))
    const chosenId = pickOne(state, pool.length > 0 ? pool : fallbackPool)
    pickedIds.add(chosenId)
    const upgraded = state.act === 2 && nextFloat(state) < 0.25
    choices.push({
      uid: nextUid(state, 'rew'),
      cardId: chosenId,
      upgraded,
    })
  }
  return choices
}

function pickUnownedRelic(state: RunState, pool: readonly string[]): string | null {
  const candidates = pool.filter((id) => !state.relics.includes(id))
  if (candidates.length === 0) return null
  return pickOne(state, candidates)
}

function handleCombatVictory(state: RunState): void {
  const combat = state.combat
  if (!combat) return

  state.stats.combatsWon += 1
  if (combat.nodeType === 'elite') state.stats.elitesWon += 1
  if (combat.nodeType === 'boss') state.stats.bossesWon += 1

  // Cryo Patch heal after combat
  if (hasRelic(state, 'cryo_patch')) {
    markRelicTriggered(state, 'cryo_patch')
    state.hp = Math.min(state.maxHp, state.hp + 5)
  }

  // Act 2 Final Boss cleared -> Victory!
  if (combat.nodeType === 'boss' && state.floor >= SPIRE_TOTAL_FLOORS) {
    state.phase = 'victory'
    state.combat = null
    state.reward = null
    return
  }

  const isAct1Boss = combat.nodeType === 'boss' && state.floor === SPIRE_ACT1_BOSS_FLOOR
  if (isAct1Boss) {
    // Recover 50% of missing HP after Act 1 Boss
    const missing = state.maxHp - state.hp
    const heal = Math.floor(missing * 0.5)
    state.hp = Math.min(state.maxHp, state.hp + heal)
    state.act = 2
  }

  let gold =
    combat.nodeType === 'boss'
      ? 95
      : combat.nodeType === 'elite'
        ? 45 + nextInt(state, 16)
        : 22 + nextInt(state, 11)

  if (hasRelic(state, 'bounty_scanner')) {
    markRelicTriggered(state, 'bounty_scanner')
    gold += 18
  }
  if (hasRelic(state, 'singularity_lens')) {
    markRelicTriggered(state, 'singularity_lens')
    gold = Math.floor(gold * 0.5)
  }

  const cardChoices = rollCardReward(state, combat.nodeType)
  const relicReward =
    combat.nodeType === 'elite' ? pickUnownedRelic(state, NON_BOSS_RELIC_IDS) : null

  const bossRelicChoices = isAct1Boss
    ? shuffleInRun(
        state,
        BOSS_RELIC_IDS.filter((id) => !state.relics.includes(id))
      ).slice(0, 3)
    : []

  const chipDropChance = combat.nodeType === 'elite' ? 0.75 : combat.nodeType === 'boss' ? 1 : 0.45
  const chipReward: ChipId | null =
    nextFloat(state) < chipDropChance ? pickOne(state, CHIP_IDS) : null

  const reward: RewardState = {
    gold,
    goldClaimed: true,
    cardChoices,
    cardResolved: false,
    chipReward,
    chipResolved: chipReward === null,
    relicReward,
    relicResolved: relicReward === null,
    bossRelicChoices,
    bossRelicResolved: bossRelicChoices.length === 0,
    isAct1Boss,
    skipGoldBonus: SPIRE_SKIP_CARD_GOLD,
  }

  state.gold += gold
  state.combat = null
  state.reward = reward
  state.phase = 'reward'
}

export function claimRewardCard(inputState: RunState, cardUid: string): RunState {
  const state = cloneRun(inputState)
  const reward = state.reward
  if (state.phase !== 'reward' || !reward || reward.cardResolved) return inputState

  const chosen = reward.cardChoices.find((c) => c.uid === cardUid)
  if (!chosen) return inputState

  state.deck.push({
    uid: nextUid(state, 'card'),
    cardId: chosen.cardId,
    upgraded: chosen.upgraded,
  })
  reward.cardResolved = true
  return state
}

export function skipRewardCard(inputState: RunState): RunState {
  const state = cloneRun(inputState)
  const reward = state.reward
  if (state.phase !== 'reward' || !reward || reward.cardResolved) return inputState

  state.gold += reward.skipGoldBonus
  reward.cardResolved = true
  return state
}

export function claimRewardRelic(inputState: RunState): RunState {
  const state = cloneRun(inputState)
  const reward = state.reward
  if (state.phase !== 'reward' || !reward || reward.relicResolved || !reward.relicReward) {
    return inputState
  }

  if (!state.relics.includes(reward.relicReward)) {
    state.relics.push(reward.relicReward)
  }
  reward.relicResolved = true
  return state
}

export function claimRewardBossRelic(inputState: RunState, relicId: string): RunState {
  const state = cloneRun(inputState)
  const reward = state.reward
  if (state.phase !== 'reward' || !reward || reward.bossRelicResolved) return inputState
  if (!reward.bossRelicChoices.includes(relicId)) return inputState

  if (!state.relics.includes(relicId)) {
    state.relics.push(relicId)
  }
  reward.bossRelicResolved = true
  return state
}

export function claimRewardChip(inputState: RunState): RunState {
  const state = cloneRun(inputState)
  const reward = state.reward
  if (state.phase !== 'reward' || !reward || reward.chipResolved || !reward.chipReward) {
    return inputState
  }

  if (state.chips.length < SPIRE_MAX_CHIP_SLOTS) {
    state.chips.push(reward.chipReward)
    reward.chipResolved = true
  }
  return state
}

export function skipRewardChip(inputState: RunState): RunState {
  const state = cloneRun(inputState)
  const reward = state.reward
  if (state.phase !== 'reward' || !reward || reward.chipResolved) return inputState
  reward.chipResolved = true
  return state
}

export function proceedFromReward(inputState: RunState): RunState {
  const state = cloneRun(inputState)
  if (state.phase !== 'reward') return inputState
  state.reward = null
  state.phase = 'map'
  return state
}

// ============================================================================
// Campfire Node (Rest 30% HP vs Upgrade Card)
// ============================================================================

export function campfireRest(inputState: RunState): RunState {
  const state = cloneRun(inputState)
  if (state.phase !== 'campfire' || state.campfireDone) return inputState
  const heal = Math.max(1, Math.floor(state.maxHp * 0.3))
  state.hp = Math.min(state.maxHp, state.hp + heal)
  state.campfireDone = true
  state.phase = 'map'
  return state
}

export function campfireUpgradeCard(inputState: RunState, cardUid: string): RunState {
  const state = cloneRun(inputState)
  if (state.phase !== 'campfire' || state.campfireDone) return inputState
  const card = state.deck.find((c) => c.uid === cardUid)
  if (!card || card.upgraded) return inputState
  const def = CARDS[card.cardId]
  if (!def || def.type === 'status') return inputState

  card.upgraded = true
  state.stats.totalUpgrades += 1
  state.campfireDone = true
  state.phase = 'map'
  return state
}

// ============================================================================
// Darknet Shop Node (5 Cards w/ 1 Half-Price Sale, 2 Relics, 2 Chips, Purge)
// ============================================================================

function applyShopDiscount(state: RunState, price: number): number {
  return hasRelic(state, 'discount_key') ? Math.floor(price * 0.75) : price
}

function generateShopState(state: RunState): ShopState {
  const saleIndex = nextInt(state, 5)
  const usedCards = new Set<string>()
  const cards: ShopCardOffer[] = []

  const priceByRarity: Record<CardRarity, number> = {
    starter: 40,
    common: 48,
    uncommon: 76,
    rare: 125,
    status: 30,
    special: 50,
  }

  for (let i = 0; i < 5; i++) {
    const pool = DRAFTABLE_CARD_IDS.filter((id) => !usedCards.has(id))
    const cardId = pickOne(state, pool)
    usedCards.add(cardId)
    const def = CARDS[cardId]
    const onSale = i === saleIndex
    const rawPrice = priceByRarity[def.rarity] + nextInt(state, 11)
    const salePrice = onSale ? Math.floor(rawPrice * 0.5) : rawPrice
    cards.push({
      offerId: nextUid(state, 'sc'),
      cardId,
      upgraded: state.act === 2 && nextFloat(state) < 0.25,
      price: applyShopDiscount(state, salePrice),
      onSale,
      sold: false,
    })
  }

  const relicCandidates = shuffleInRun(
    state,
    SHOP_RELIC_IDS.filter((id) => !state.relics.includes(id))
  ).slice(0, 2)
  const relics: ShopRelicOffer[] = relicCandidates.map((relicId) => ({
    offerId: nextUid(state, 'sr'),
    relicId,
    price: applyShopDiscount(state, RELICS[relicId].price ?? 130),
    sold: false,
  }))

  const chipCandidates = shuffleInRun(state, CHIP_IDS).slice(0, 2)
  const chips: ShopChipOffer[] = chipCandidates.map((chipId) => ({
    offerId: nextUid(state, 'sp'),
    chipId,
    price: applyShopDiscount(state, CHIPS[chipId].price),
    sold: false,
  }))

  const basePurge = SPIRE_BASE_PURGE_PRICE + state.purgeCount * SPIRE_PURGE_PRICE_STEP

  return {
    cards,
    relics,
    chips,
    purgePrice: applyShopDiscount(state, basePurge),
    purgedHere: false,
  }
}

export function buyShopCard(inputState: RunState, offerId: string): RunState {
  const state = cloneRun(inputState)
  if (state.phase !== 'shop' || !state.shop) return inputState
  const offer = state.shop.cards.find((c) => c.offerId === offerId && !c.sold)
  if (!offer || state.gold < offer.price) return inputState

  state.gold -= offer.price
  offer.sold = true
  state.deck.push({
    uid: nextUid(state, 'card'),
    cardId: offer.cardId,
    upgraded: offer.upgraded,
  })
  return state
}

export function buyShopRelic(inputState: RunState, offerId: string): RunState {
  const state = cloneRun(inputState)
  if (state.phase !== 'shop' || !state.shop) return inputState
  const offer = state.shop.relics.find((r) => r.offerId === offerId && !r.sold)
  if (!offer || state.gold < offer.price) return inputState

  state.gold -= offer.price
  offer.sold = true
  if (!state.relics.includes(offer.relicId)) {
    state.relics.push(offer.relicId)
    // If VIP discount key bought in shop, immediately discount remaining unsold items!
    if (offer.relicId === 'discount_key') {
      markRelicTriggered(state, 'discount_key')
      for (const c of state.shop.cards) {
        if (!c.sold) c.price = Math.floor(c.price * 0.75)
      }
      for (const r of state.shop.relics) {
        if (!r.sold) r.price = Math.floor(r.price * 0.75)
      }
      for (const ch of state.shop.chips) {
        if (!ch.sold) ch.price = Math.floor(ch.price * 0.75)
      }
      state.shop.purgePrice = Math.floor(state.shop.purgePrice * 0.75)
    }
  }
  return state
}

export function buyShopChip(inputState: RunState, offerId: string): RunState {
  const state = cloneRun(inputState)
  if (state.phase !== 'shop' || !state.shop) return inputState
  if (state.chips.length >= SPIRE_MAX_CHIP_SLOTS) return inputState
  const offer = state.shop.chips.find((c) => c.offerId === offerId && !c.sold)
  if (!offer || state.gold < offer.price) return inputState

  state.gold -= offer.price
  offer.sold = true
  state.chips.push(offer.chipId)
  return state
}

export function purgeCardInShop(inputState: RunState, cardUid: string): RunState {
  const state = cloneRun(inputState)
  if (state.phase !== 'shop' || !state.shop || state.shop.purgedHere) return inputState
  if (state.gold < state.shop.purgePrice) return inputState
  if (state.deck.length <= 3) return inputState

  const idx = state.deck.findIndex((c) => c.uid === cardUid)
  if (idx === -1) return inputState

  state.gold -= state.shop.purgePrice
  state.deck.splice(idx, 1)
  state.purgeCount += 1
  state.stats.totalPurged += 1
  state.shop.purgedHere = true
  return state
}

export function leaveShop(inputState: RunState): RunState {
  const state = cloneRun(inputState)
  if (state.phase !== 'shop') return inputState
  state.shop = null
  state.phase = 'map'
  return state
}

// ============================================================================
// Mystery Contract Events (7 High-Depth Tradeoff Events)
// ============================================================================

const MYSTERY_EVENT_IDS: readonly MysteryEventId[] = [
  'mirror_pod',
  'flesh_for_compute',
  'forbidden_overclock',
  'batch_compile',
  'dark_broker',
  'quantum_forge',
  'data_shrine',
]

function createMysteryState(state: RunState, forcedId?: MysteryEventId): MysteryState {
  const eventId = forcedId ?? pickOne(state, MYSTERY_EVENT_IDS)

  switch (eventId) {
    case 'mirror_pod':
      return {
        eventId,
        title: '镜像克隆舱',
        subtitle: '未知契约 · 构筑复制',
        description: '冷光玻璃舱内闪烁着量子复印矩阵，它能完美复制你牌库中的任意一张核心协议。',
        choices: [
          {
            id: 'clone',
            label: '启动克隆矩阵',
            detail: '选择牌库中任意 1 张卡牌并复制 1 份加入牌库（含升级形态）。',
          },
          {
            id: 'salvage',
            label: '拆解能源核心',
            detail: '放弃复制，回收 +45 金币。',
          },
        ],
        resolvedText: null,
        pendingDeckPick: null,
      }

    case 'flesh_for_compute':
      return {
        eventId,
        title: '血肉换算力',
        subtitle: '未知契约 · 极限精简',
        description:
          '暗网神经外科终端发出低鸣：以生命为代价，它可以一次性彻底擦除你牌库中的冗余指令。',
        choices: [
          {
            id: 'purge_two',
            label: '忍痛擦除（失去 10 HP）',
            detail: '扣除 10 点生命，从牌库中任选最多 2 张牌永久移除！',
            disabled: state.hp <= 10 || state.deck.length <= 4,
          },
          {
            id: 'leave',
            label: '断开连接',
            detail: '保持现状离开终端。',
          },
        ],
        resolvedText: null,
        pendingDeckPick: null,
      }

    case 'forbidden_overclock':
      return {
        eventId,
        title: '禁忌超频终端',
        subtitle: '未知契约 · 高危遗物',
        description:
          '一台冒着电弧的黑箱装置封存着军用级规则遗物，但强行读取会向内存写入一段坏道诅咒。',
        choices: [
          {
            id: 'accept',
            label: '强行提取遗物',
            detail: '随机获得 1 件未拥有的遗物，但向牌库塞入 1 张「坏道诅咒」。',
          },
          {
            id: 'heal',
            label: '导出冷却液',
            detail: '放弃遗物，回复 15 点生命。',
          },
        ],
        resolvedText: null,
        pendingDeckPick: null,
      }

    case 'batch_compile':
      return {
        eventId,
        title: '批量编译站',
        subtitle: '未知契约 · 算力强化',
        description: '废弃的并行编译器仍在运转，可一次性随机编译升级 2 张未升级的卡牌。',
        choices: [
          {
            id: 'compile',
            label: '执行并行编译',
            detail: '随机升级牌库中 2 张未升级的攻击或技能牌。',
          },
          {
            id: 'gold',
            label: '贩卖闲置算力',
            detail: '获得 +55 金币。',
          },
        ],
        resolvedText: null,
        pendingDeckPick: null,
      }

    case 'dark_broker':
      return {
        eventId,
        title: '黑市数据掮客',
        subtitle: '未知契约 · 稀缺交易',
        description:
          '戴着全息面罩的掮客摊开两枚封装模块：一枚是高纯度稀有协议，另一枚是急救纳米包。',
        choices: [
          {
            id: 'buy_rare',
            label: '购入稀有协议（-60 金币）',
            detail: '花费 60 金币，随机获得 1 张已升级的稀有（Rare+）卡牌！',
            disabled: state.gold < 60,
          },
          {
            id: 'max_hp',
            label: '注射扩容血清（-40 金币）',
            detail: '花费 40 金币，最大生命 +10 并立即回复 10 HP。',
            disabled: state.gold < 40,
          },
          {
            id: 'decline',
            label: '礼貌离开',
            detail: '不花一分钱继续攀塔。',
          },
        ],
        resolvedText: null,
        pendingDeckPick: null,
      }

    case 'quantum_forge':
      return {
        eventId,
        title: '量子锻炉',
        subtitle: '未知契约 · 定向升级',
        description: '幽紫色的量子炉心允许你自选 1 张牌精准超频，或者将多余金币熔铸为战术芯片。',
        choices: [
          {
            id: 'targeted_upgrade',
            label: '定向锻造 1 张牌',
            detail: '从牌库任选 1 张未升级卡牌立即升级为 + 版。',
            disabled: !state.deck.some((c) => !c.upgraded && CARDS[c.cardId]?.type !== 'status'),
          },
          {
            id: 'free_chip',
            label: '提取战术芯片',
            detail:
              state.chips.length < SPIRE_MAX_CHIP_SLOTS
                ? '随机获得 1 枚战术消耗芯片并回复 8 点生命。'
                : '芯片槽已满：回复 14 点生命。',
          },
        ],
        resolvedText: null,
        pendingDeckPick: null,
      }

    case 'data_shrine':
    default:
      return {
        eventId: 'data_shrine',
        title: '数据圣殿',
        subtitle: '未知契约 · 生命与财富',
        description: '半毁的霓虹祭坛提供双重协议：献祭血量换取高额黑市资金，或静默恢复机能。',
        choices: [
          {
            id: 'blood_gold',
            label: '献祭生命（-12 HP）',
            detail: '扣除 12 点生命，立即获得 +95 金币！',
            disabled: state.hp <= 12,
          },
          {
            id: 'rest',
            label: '神经冥想',
            detail: '回复 20% 最大生命。',
          },
        ],
        resolvedText: null,
        pendingDeckPick: null,
      }
  }
}

export function resolveMysteryChoice(inputState: RunState, choiceId: string): RunState {
  const state = cloneRun(inputState)
  const mystery = state.mystery
  if (state.phase !== 'mystery' || !mystery || mystery.resolvedText || mystery.pendingDeckPick) {
    return inputState
  }

  const choice = mystery.choices.find((c) => c.id === choiceId)
  if (!choice || choice.disabled) return inputState

  switch (mystery.eventId) {
    case 'mirror_pod':
      if (choiceId === 'clone') {
        mystery.pendingDeckPick = {
          action: 'clone',
          remaining: 1,
          prompt: '选择牌库中任意 1 张卡牌进行量子克隆：',
        }
      } else {
        state.gold += 45
        mystery.resolvedText = '拆解了能源核心，回收 +45 金币。'
      }
      break

    case 'flesh_for_compute':
      if (choiceId === 'purge_two') {
        state.hp = Math.max(1, state.hp - 10)
        mystery.pendingDeckPick = {
          action: 'remove',
          remaining: Math.min(2, Math.max(1, state.deck.length - 3)),
          prompt: '选择要永久移除的冗余卡牌（最多 2 张）：',
        }
      } else {
        mystery.resolvedText = '你断开了外科终端连接，保持了完整生命值。'
      }
      break

    case 'forbidden_overclock':
      if (choiceId === 'accept') {
        const relicId = pickUnownedRelic(state, NON_BOSS_RELIC_IDS)
        if (relicId) {
          state.relics.push(relicId)
        }
        state.deck.push({
          uid: nextUid(state, 'card'),
          cardId: 'corrupt_sector',
          upgraded: false,
        })
        mystery.resolvedText = relicId
          ? `提取遗物「${RELICS[relicId].name}」，但牌库混入了 1 张「坏道诅咒」。`
          : '遗物池已耗尽，获得 +80 金币，但牌库混入了 1 张「坏道诅咒」。'
        if (!relicId) state.gold += 80
      } else {
        state.hp = Math.min(state.maxHp, state.hp + 15)
        mystery.resolvedText = '冷却液修复了机体损伤，回复 15 点生命。'
      }
      break

    case 'batch_compile':
      if (choiceId === 'compile') {
        const upgradable = state.deck.filter(
          (c) =>
            !c.upgraded && (CARDS[c.cardId]?.type === 'attack' || CARDS[c.cardId]?.type === 'skill')
        )
        const picks = shuffleInRun(state, upgradable).slice(0, 2)
        for (const p of picks) {
          p.upgraded = true
          state.stats.totalUpgrades += 1
        }
        mystery.resolvedText =
          picks.length > 0
            ? `并行编译完成！升级了：${picks.map((p) => `${CARDS[p.cardId].name}+`).join('、')}。`
            : '牌库已无可升级的攻击/技能牌，回收 +35 金币。'
        if (picks.length === 0) state.gold += 35
      } else {
        state.gold += 55
        mystery.resolvedText = '将闲置算力卖给暗网矿池，获得 +55 金币。'
      }
      break

    case 'dark_broker':
      if (choiceId === 'buy_rare') {
        state.gold -= 60
        const rares = DRAFTABLE_CARD_IDS.filter((id) => CARDS[id].rarity === 'rare')
        const rareId = pickOne(state, rares)
        state.deck.push({
          uid: nextUid(state, 'card'),
          cardId: rareId,
          upgraded: true,
        })
        mystery.resolvedText = `购入并激活了稀有强化协议「${CARDS[rareId].name}+」！`
      } else if (choiceId === 'max_hp') {
        state.gold -= 40
        state.maxHp += 10
        state.hp = Math.min(state.maxHp, state.hp + 10)
        mystery.resolvedText = '最大生命永久 +10，并立即回复 10 点生命。'
      } else {
        mystery.resolvedText = '你收好金币，继续深入矩阵尖塔。'
      }
      break

    case 'quantum_forge':
      if (choiceId === 'targeted_upgrade') {
        mystery.pendingDeckPick = {
          action: 'upgrade',
          remaining: 1,
          prompt: '选择 1 张未升级的卡牌进行量子锻造：',
        }
      } else {
        if (state.chips.length < SPIRE_MAX_CHIP_SLOTS) {
          const chipId = pickOne(state, CHIP_IDS)
          state.chips.push(chipId)
          state.hp = Math.min(state.maxHp, state.hp + 8)
          mystery.resolvedText = `获得战术芯片「${CHIPS[chipId].name}」，并回复 8 点生命。`
        } else {
          state.hp = Math.min(state.maxHp, state.hp + 14)
          mystery.resolvedText = '芯片槽已满，直接吸收能量回复 14 点生命。'
        }
      }
      break

    case 'data_shrine':
      if (choiceId === 'blood_gold') {
        state.hp = Math.max(1, state.hp - 12)
        state.gold += 95
        mystery.resolvedText = '献祭 12 点生命，祭坛释放了 +95 金币！'
      } else {
        const heal = Math.max(1, Math.floor(state.maxHp * 0.2))
        state.hp = Math.min(state.maxHp, state.hp + heal)
        mystery.resolvedText = `神经冥想完成，回复 ${heal} 点生命。`
      }
      break
  }

  return state
}

export function resolveMysteryDeckPick(inputState: RunState, cardUid: string): RunState {
  const state = cloneRun(inputState)
  const mystery = state.mystery
  if (state.phase !== 'mystery' || !mystery || !mystery.pendingDeckPick) return inputState

  const idx = state.deck.findIndex((c) => c.uid === cardUid)
  if (idx === -1) return inputState
  const card = state.deck[idx]
  const def = CARDS[card.cardId]

  if (mystery.pendingDeckPick.action === 'clone') {
    state.deck.push({
      uid: nextUid(state, 'card'),
      cardId: card.cardId,
      upgraded: card.upgraded,
    })
    mystery.pendingDeckPick = null
    mystery.resolvedText = `成功克隆「${def.name}${card.upgraded ? '+' : ''}」并写入牌库！`
  } else if (mystery.pendingDeckPick.action === 'upgrade') {
    if (card.upgraded || def.type === 'status') return inputState
    card.upgraded = true
    state.stats.totalUpgrades += 1
    mystery.pendingDeckPick = null
    mystery.resolvedText = `成功将「${def.name}」量子锻造为「${def.name}+」！`
  } else if (mystery.pendingDeckPick.action === 'remove') {
    if (state.deck.length <= 3) return inputState
    state.deck.splice(idx, 1)
    state.stats.totalPurged += 1
    mystery.pendingDeckPick.remaining -= 1
    if (mystery.pendingDeckPick.remaining <= 0 || state.deck.length <= 3) {
      mystery.pendingDeckPick = null
      mystery.resolvedText = '冗余指令擦除完成，牌库流转效率大幅提升！'
    }
  }

  return state
}

export function finishMysteryDeckPick(inputState: RunState): RunState {
  const state = cloneRun(inputState)
  const mystery = state.mystery
  if (state.phase !== 'mystery' || !mystery || !mystery.pendingDeckPick) return inputState
  mystery.pendingDeckPick = null
  mystery.resolvedText = '冗余指令擦除完成，牌库流转效率大幅提升！'
  return state
}

export function finishMystery(inputState: RunState): RunState {
  const state = cloneRun(inputState)
  if (state.phase !== 'mystery') return inputState
  state.mystery = null
  state.phase = 'map'
  return state
}

// ============================================================================
// Map Node Entry
// ============================================================================

export function enterMapNode(
  inputState: RunState,
  nodeId: string,
  options?: { forcedMysteryId?: MysteryEventId; forcedEnemyIds?: readonly string[] }
): RunState {
  const available = getAvailableMapNodeIds(inputState)
  if (!available.includes(nodeId)) return inputState

  const state = cloneRun(inputState)
  const node = state.map.find((n) => n.id === nodeId)
  if (!node) return inputState

  node.visited = true
  state.currentNodeId = node.id
  state.floor = node.floor
  state.act = node.act
  state.campfireDone = false

  switch (node.type) {
    case 'combat':
    case 'elite':
    case 'boss':
      return startCombatState(state, node.type, options?.forcedEnemyIds)
    case 'campfire':
      state.phase = 'campfire'
      return state
    case 'shop':
      state.shop = generateShopState(state)
      state.phase = 'shop'
      return state
    case 'mystery':
      state.mystery = createMysteryState(state, options?.forcedMysteryId)
      state.phase = 'mystery'
      return state
  }
}

// ============================================================================
// Scoring & Run Persistence
// ============================================================================

export interface RunScoreBreakdown {
  floorScore: number
  eliteScore: number
  bossScore: number
  hpScore: number
  burstScore: number
  minimalistBonus: number
  victoryBonus: number
  total: number
}

export function computeRunScoreBreakdown(state: RunState): RunScoreBreakdown {
  const clearedFloors =
    state.phase === 'victory'
      ? SPIRE_TOTAL_FLOORS
      : Math.max(0, state.phase === 'defeat' ? state.floor - 1 : state.floor)
  const floorScore = clearedFloors * 120
  const eliteScore = state.stats.elitesWon * 180
  const bossScore = state.stats.bossesWon * 450
  const hpScore =
    state.phase === 'victory' ? Math.round((state.hp / Math.max(1, state.maxHp)) * 400) : 0
  const burstScore = Math.min(600, state.stats.peakTurnDamage * 6)
  const minimalistBonus = state.phase === 'victory' && state.deck.length <= 15 ? 350 : 0
  const victoryBonus = state.phase === 'victory' ? 800 : 0
  const total =
    floorScore + eliteScore + bossScore + hpScore + burstScore + minimalistBonus + victoryBonus

  return {
    floorScore,
    eliteScore,
    bossScore,
    hpScore,
    burstScore,
    minimalistBonus,
    victoryBonus,
    total,
  }
}

export function computeRunScore(state: RunState): number {
  return computeRunScoreBreakdown(state).total
}

export function serializeRunState(state: RunState): string {
  return JSON.stringify(state)
}

export function deserializeRunState(raw: string | null): RunState | null {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const obj = parsed as Partial<RunState>
    if (obj.version !== SPIRE_SAVE_VERSION) return null
    if (
      obj.protocolId !== 'ghost' &&
      obj.protocolId !== 'bastion' &&
      obj.protocolId !== 'malware'
    ) {
      return null
    }
    if (
      typeof obj.hp !== 'number' ||
      typeof obj.maxHp !== 'number' ||
      obj.maxHp <= 0 ||
      typeof obj.floor !== 'number' ||
      obj.floor < 0 ||
      obj.floor > SPIRE_TOTAL_FLOORS ||
      !Array.isArray(obj.deck) ||
      !Array.isArray(obj.map) ||
      !Array.isArray(obj.relics) ||
      !Array.isArray(obj.chips)
    ) {
      return null
    }
    if (obj.phase === 'victory' || obj.phase === 'defeat') {
      return null
    }
    return obj as RunState
  } catch {
    return null
  }
}

function getDefaultStorage(): StorageLike | null {
  try {
    const storage = (globalThis as { localStorage?: StorageLike }).localStorage
    return storage ?? null
  } catch {
    return null
  }
}

export function loadRunSave(storage?: StorageLike | null): RunState | null {
  const store = storage ?? getDefaultStorage()
  if (!store) return null
  try {
    return deserializeRunState(store.getItem(SPIRE_SAVE_STORAGE_KEY))
  } catch {
    return null
  }
}

export function saveRunState(state: RunState, storage?: StorageLike | null): boolean {
  const store = storage ?? getDefaultStorage()
  if (!store) return false
  try {
    if (state.phase === 'victory' || state.phase === 'defeat') {
      store.removeItem(SPIRE_SAVE_STORAGE_KEY)
      return true
    }
    store.setItem(SPIRE_SAVE_STORAGE_KEY, serializeRunState(state))
    return true
  } catch {
    return false
  }
}

export function clearRunSave(storage?: StorageLike | null): void {
  const store = storage ?? getDefaultStorage()
  if (!store) return
  try {
    store.removeItem(SPIRE_SAVE_STORAGE_KEY)
  } catch {
    // Ignore storage errors
  }
}
