export type ProtocolId = 'ghost' | 'bastion' | 'malware'

export type CardType = 'attack' | 'skill' | 'power' | 'status'

export type CardRarity = 'starter' | 'common' | 'uncommon' | 'rare' | 'status' | 'special'

export type CardTarget = 'single' | 'all' | 'self' | 'none'

export type CardKeyword =
  | 'exhaust'
  | 'retain'
  | 'innate'
  | 'ethereal'
  | 'reflex'
  | 'overclock'
  | 'unplayable'

export type HandChoiceMode = 'discard' | 'exhaust'

export interface CardVariantStats {
  cost: number
  damage?: number
  hits?: number
  block?: number
  draw?: number
  energyGain?: number
  strengthGain?: number
  dexterityGain?: number
  thornsGain?: number
  virus?: number
  vulnerable?: number
  weak?: number
  overclockThreshold?: number
  overclockDraw?: number
  overclockDoubleDamage?: boolean
  overclockVulnerable?: number
  retainDamageBonus?: number
  blockToDamage?: boolean
  doubleBlock?: boolean
  virusMultiplier?: number
  applyContagion?: boolean
  detonateVirus?: boolean
  barricade?: boolean
  thousandBlades?: number
  reactionFurnace?: number
  garbageCollectorDamage?: number
  ashProtocolDamage?: number
  ashProtocolVirus?: number
  toxicFumes?: number
  addMicroBlades?: number
  addOverheatToDiscard?: number
  handChoice?: HandChoiceMode
  exhaustNonAttacksBlock?: number
  exhaustNonAttacksDraw?: number
  bonusBlockIfNoAttack?: number
  damagePerTenBlock?: number
  finisherPerCardDamage?: number
  drawIfTargetHasVirus?: boolean
  randomHits?: number
  reflexDraw?: number
  reflexEnergy?: number
  reflexRandomDamage?: number
  keywords: readonly CardKeyword[]
  description: string
}

export interface CardDefinition {
  id: string
  name: string
  type: CardType
  rarity: CardRarity
  target: CardTarget
  archetype: 'neutral' | 'ghost' | 'bastion' | 'malware' | 'exhaust'
  base: CardVariantStats
  upgraded: CardVariantStats
}

export interface CardInstance {
  uid: string
  cardId: string
  upgraded: boolean
  /** Accumulated bonus damage from Retain cards like Charge Cannon during current combat. */
  combatDamageBonus?: number
}

export type RelicRarity = 'starter' | 'common' | 'uncommon' | 'rare' | 'shop' | 'boss'

export interface RelicDefinition {
  id: string
  name: string
  rarity: RelicRarity
  description: string
  price?: number
}

export type ChipId =
  | 'overclock_chip'
  | 'forcefield_chip'
  | 'refactor_chip'
  | 'catalyst_chip'
  | 'jammer_chip'
  | 'repair_chip'

export interface ChipDefinition {
  id: ChipId
  name: string
  target: 'self' | 'single' | 'all'
  price: number
  description: string
}

export interface ProtocolDefinition {
  id: ProtocolId
  name: string
  subtitle: string
  maxHp: number
  starterRelicId: string
  starterDeck: readonly string[]
  accent: string
  accentRgb: string
  signatureSummary: string
}

export interface PlayerStatuses {
  strength: number
  dexterity: number
  thorns: number
  barricade: boolean
  vulnerable: number
  weak: number
  thousandBlades: number
  reactionFurnace: number
  garbageCollector: number
  ashProtocolDamage: number
  ashProtocolVirus: number
  toxicFumes: number
}

export interface EnemyStatuses {
  strength: number
  vulnerable: number
  weak: number
  virus: number
  contagion: boolean
  metallicize: number
  thorns: number
}

export type EnemyIntentType = 'attack' | 'multi_attack' | 'defend' | 'buff' | 'debuff' | 'summon'

export interface EnemyIntent {
  type: EnemyIntentType
  label: string
  damage?: number
  hits?: number
  block?: number
  strengthGain?: number
  vulnerable?: number
  weak?: number
  addStatusCardId?: string
  addStatusCount?: number
  supportAllyBlock?: number
  supportAllyStrength?: number
  summonEnemyId?: string
}

export type EnemyTier = 'normal' | 'elite' | 'boss'

export interface EnemyDefinition {
  id: string
  name: string
  tier: EnemyTier
  act: 1 | 2
  maxHp: number
  initialMetallicize?: number
  initialThorns?: number
  /** Chronos clock pulse threshold (10 cards). */
  clockLimit?: number
  /** Hive core partner mechanic. */
  isHiveCore?: boolean
  isHiveDrone?: boolean
  pattern: readonly EnemyIntent[]
}

export interface EnemyState {
  uid: string
  enemyId: string
  name: string
  tier: EnemyTier
  hp: number
  maxHp: number
  block: number
  statuses: EnemyStatuses
  intentIndex: number
  intent: EnemyIntent
  clockCounter: number
  clockLimit: number
  isHiveCore: boolean
  isHiveDrone: boolean
}

export type FinalBossId = 'chronos' | 'aegis' | 'hive_core'

export type MapNodeType = 'combat' | 'elite' | 'campfire' | 'shop' | 'mystery' | 'boss'

export interface MapNode {
  id: string
  floor: number // 1..12
  act: 1 | 2
  col: number // 0..2
  type: MapNodeType
  nextIds: string[]
  visited: boolean
}

export interface CombatFloatEvent {
  id: string
  target: 'player' | string
  text: string
  tone: 'damage' | 'block' | 'virus' | 'buff' | 'debuff' | 'heal' | 'system'
}

export interface PendingHandChoice {
  mode: HandChoiceMode
  sourceCardName: string
  remaining: number
}

export interface CombatState {
  nodeType: 'combat' | 'elite' | 'boss'
  turn: number
  energy: number
  maxEnergy: number
  block: number
  cardsPlayedThisTurn: number
  attacksPlayedThisTurn: number
  mobiusTriggersThisTurn: number
  prismUsedThisTurn: boolean
  turnDamageDealt: number
  statuses: PlayerStatuses
  drawPile: CardInstance[]
  hand: CardInstance[]
  discardPile: CardInstance[]
  exhaustPile: CardInstance[]
  enemies: EnemyState[]
  pendingChoice: PendingHandChoice | null
  log: string[]
  floatEvents: CombatFloatEvent[]
  floatSeq: number
  outcome: 'ongoing' | 'victory' | 'defeat'
}

export interface ShopCardOffer {
  offerId: string
  cardId: string
  upgraded: boolean
  price: number
  onSale: boolean
  sold: boolean
}

export interface ShopRelicOffer {
  offerId: string
  relicId: string
  price: number
  sold: boolean
}

export interface ShopChipOffer {
  offerId: string
  chipId: ChipId
  price: number
  sold: boolean
}

export interface ShopState {
  cards: ShopCardOffer[]
  relics: ShopRelicOffer[]
  chips: ShopChipOffer[]
  purgePrice: number
  purgedHere: boolean
}

export type MysteryEventId =
  | 'mirror_pod'
  | 'flesh_for_compute'
  | 'forbidden_overclock'
  | 'batch_compile'
  | 'dark_broker'
  | 'quantum_forge'
  | 'data_shrine'

export interface MysteryChoice {
  id: string
  label: string
  detail: string
  disabled?: boolean
}

export interface MysteryState {
  eventId: MysteryEventId
  title: string
  subtitle: string
  description: string
  choices: MysteryChoice[]
  resolvedText: string | null
  pendingDeckPick: null | {
    action: 'clone' | 'remove' | 'upgrade'
    remaining: number
    prompt: string
  }
}

export interface RewardState {
  gold: number
  goldClaimed: boolean
  cardChoices: CardInstance[]
  cardResolved: boolean
  chipReward: ChipId | null
  chipResolved: boolean
  relicReward: string | null
  relicResolved: boolean
  bossRelicChoices: string[]
  bossRelicResolved: boolean
  isAct1Boss: boolean
  skipGoldBonus: number
}

export type RunPhase =
  | 'map'
  | 'combat'
  | 'reward'
  | 'campfire'
  | 'shop'
  | 'mystery'
  | 'victory'
  | 'defeat'

export interface RunStats {
  combatsWon: number
  elitesWon: number
  bossesWon: number
  peakTurnDamage: number
  totalCardsPlayed: number
  totalPurged: number
  totalUpgrades: number
}

export interface RunState {
  version: number
  seed: number
  rngState: number
  uidSeq: number
  protocolId: ProtocolId
  phase: RunPhase
  act: 1 | 2
  floor: number // 0 before entering floor 1, then 1..12
  currentNodeId: string | null
  finalBossId: FinalBossId
  hp: number
  maxHp: number
  gold: number
  purgeCount: number
  deck: CardInstance[]
  relics: string[]
  relicTriggerCounts: Record<string, number>
  backupCoreUsed: boolean
  chips: ChipId[]
  map: MapNode[]
  combat: CombatState | null
  reward: RewardState | null
  shop: ShopState | null
  mystery: MysteryState | null
  campfireDone: boolean
  stats: RunStats
}

export interface CardPreview {
  cost: number
  playable: boolean
  damage: number | null
  baseDamage: number | null
  hits: number
  block: number | null
  baseBlock: number | null
  overclockActive: boolean
}

export interface KeywordMeta {
  id:
    | CardKeyword
    | 'virus'
    | 'vulnerable'
    | 'weak'
    | 'strength'
    | 'dexterity'
    | 'thorns'
    | 'barricade'
    | 'contagion'
  label: string
  description: string
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}
