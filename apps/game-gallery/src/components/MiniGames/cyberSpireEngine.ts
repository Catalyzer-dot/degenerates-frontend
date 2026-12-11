/**
 * 《深渊尖塔 · 矩阵爬塔》(CyberSpire) 纯函数确定性肉鸽构筑卡牌引擎
 *
 * 设计核心：
 * - 100% 纯函数状态转移与确定性伪随机（rngState 内嵌于 RunState，支持零副作用回放与断点续玩）
 * - 34 张机制鲜明的可收集卡牌（全池支持质变锻造升级 `+`）+ 2 张状态废牌
 * - 18 件改写规则的遗物 + 4 种战术补丁（药水）
 * - 3 大高协同构筑流派（超频连击 / 黑曜铁壁 / 暗网病毒）+ 通用战术跨流派混搭
 * - 3 幕 12 层平面分支 DAG 地图 + 单/双敌编队 + 实时动态敌人意图演算
 */

// ==================== Core Domain Types ====================

export type CardType = 'attack' | 'skill' | 'power' | 'status'
export type CardRarity = 'starter' | 'common' | 'uncommon' | 'rare' | 'status'
export type CardArchetype = 'overclock' | 'fortress' | 'virus' | 'neutral'
export type CardTarget = 'enemy' | 'all_enemies' | 'self' | 'none'

export type KeywordId =
  | 'block'
  | 'strength'
  | 'dexterity'
  | 'vulnerable'
  | 'weak'
  | 'virus'
  | 'thorns'
  | 'exhaust'
  | 'retain'
  | 'innate'
  | 'barricade'
  | 'double_play'
  | 'reactive_armor'

export interface KeywordInfo {
  id: KeywordId
  name: string
  short: string
  description: string
  accent: string
}

export const KEYWORD_GLOSSARY: Record<KeywordId, KeywordInfo> = {
  block: {
    id: 'block',
    name: '护甲',
    short: '护甲',
    description:
      '抵扣敌方直接攻击伤害；默认在己方回合开始清零（拥有相位壁垒或泰坦装甲板时可保留）。',
    accent: '#38bdf8',
  },
  strength: {
    id: 'strength',
    name: '超频（力量）',
    short: '超频',
    description: '每层使攻击牌的每一段命中伤害 +1（多段攻击吃多倍加成；负值则降低伤害）。',
    accent: '#f43f5e',
  },
  dexterity: {
    id: 'dexterity',
    name: '稳态（敏捷）',
    short: '稳态',
    description: '每层使你从卡牌获得的护甲值 +1。',
    accent: '#2dd4bf',
  },
  vulnerable: {
    id: 'vulnerable',
    name: '易伤',
    short: '易伤',
    description: '受到的攻击伤害 ×1.5（向下取整），回合结束时减少 1 层。',
    accent: '#fb923c',
  },
  weak: {
    id: 'weak',
    name: '虚弱',
    short: '虚弱',
    description: '造成的攻击伤害 ×0.75（向下取整），回合结束时减少 1 层。',
    accent: '#a78bfa',
  },
  virus: {
    id: 'virus',
    name: '病毒',
    short: '病毒',
    description: '无视护甲的真实侵蚀：目标回合开始时受到等同于层数的生命伤害，随后层数 -1。',
    accent: '#4ade80',
  },
  thorns: {
    id: 'thorns',
    name: '荆棘',
    short: '荆棘',
    description: '每次受到攻击段命中时，立即对攻击者反弹等量伤害。',
    accent: '#fbbf24',
  },
  exhaust: {
    id: 'exhaust',
    name: '消耗',
    short: '消耗',
    description: '打出后本场战斗移入消耗堆（不再进弃牌堆），可压缩牌库并触发消耗流联动。',
    accent: '#94a3b8',
  },
  retain: {
    id: 'retain',
    name: '保留',
    short: '保留',
    description: '回合结束时不自动弃置，留在手牌等待爆发时机。',
    accent: '#60a5fa',
  },
  innate: {
    id: 'innate',
    name: '固有',
    short: '固有',
    description: '每场战斗第 1 回合必定出现在起手手牌中。',
    accent: '#f472b6',
  },
  barricade: {
    id: 'barricade',
    name: '壁垒矩阵',
    short: '壁垒',
    description: '回合开始时护甲不再清零（1 阶最多保留 40；2 阶无限保留）。',
    accent: '#38bdf8',
  },
  double_play: {
    id: 'double_play',
    name: '全息镜像',
    short: '双发',
    description: '本回合打出的下一张攻击或技能牌额外结算 1 次。',
    accent: '#c084fc',
  },
  reactive_armor: {
    id: 'reactive_armor',
    name: '反应装甲',
    short: '反甲',
    description: '每受到 1 次攻击段命中即获得护甲，克制未叠超频的低伤多段连击。',
    accent: '#fbbf24',
  },
}

export interface CardDef {
  id: string
  name: string
  type: CardType
  rarity: CardRarity
  archetype: CardArchetype
  target: CardTarget
  cost: number
  upgradedCost: number
  exhaust?: boolean
  upgradedExhaust?: boolean
  retain?: boolean
  upgradedRetain?: boolean
  innate?: boolean
  upgradedInnate?: boolean
  requiresHandChoice?: 'exhaust' | 'discard'
  requiresDrawChoice?: boolean
  keywords: readonly KeywordId[]
  /** Static description for base / upgraded card (outside live combat modifiers) */
  baseDesc: string
  upgradedDesc: string
  /** Optional upgrade highlight badge */
  upgradeNote: string
}

export interface CardInstance {
  uid: string
  defId: string
  upgraded: boolean
  /** Temporary cost override for current turn (e.g. Precision Seek+) */
  turnCostDelta?: number
}

export type RelicRarity = 'starter' | 'common' | 'uncommon' | 'rare' | 'boss'

export interface RelicDef {
  id: string
  name: string
  rarity: RelicRarity
  archetype: CardArchetype
  description: string
  shortEffect: string
}

export type PotionId = 'nano_medkit' | 'compute_serum' | 'bastion_gel' | 'virus_vial'

export interface PotionDef {
  id: PotionId
  name: string
  target: 'self' | 'enemy'
  description: string
  price: number
  accent: string
}

export type MapNodeType = 'combat' | 'elite' | 'shop' | 'campfire' | 'event' | 'boss'

export interface MapNode {
  id: string
  floor: number // 1..12
  act: 1 | 2 | 3
  lane: 0 | 1 | 2
  type: MapNodeType
  nextIds: string[]
  visited: boolean
}

export type EnemyIntentKind = 'attack' | 'multi_attack' | 'defend' | 'buff' | 'debuff' | 'mixed'

export interface EnemyActionSpec {
  kind: EnemyIntentKind
  label: string
  damage?: number
  hits?: number
  block?: number
  strengthGain?: number
  applyVulnerable?: number
  applyWeak?: number
  applyVirus?: number
  addDazed?: number
  addBurn?: number
  healAllies?: number
  allyBlock?: number
}

export interface EnemyState {
  uid: string
  templateId: string
  name: string
  role: string
  maxHp: number
  hp: number
  block: number
  strength: number
  tempStrengthLoss: number
  vulnerable: number
  weak: number
  virus: number
  thorns: number
  reactiveArmor: number
  isBoss: boolean
  isElite: boolean
  phase2Triggered: boolean
  intentIndex: number
  pattern: readonly EnemyActionSpec[]
}

export interface EnemyIntentPreview {
  kind: EnemyIntentKind
  label: string
  perHitDamage: number
  hits: number
  totalDamage: number
  blockGain: number
  tags: string[]
}

export interface PlayerCombatState {
  block: number
  energy: number
  maxEnergy: number
  strength: number
  tempStrength: number
  dexterity: number
  vulnerable: number
  weak: number
  virus: number
  thorns: number
  barricadeLevel: 0 | 1 | 2 // 0=none, 1=retain up to 40, 2=unlimited
  overclockLoopStacks: number // every 4 cards played -> +1 energy & draw 1 per stack
  ashProtocolBlock: number // per exhaust -> block
  ashProtocolDamage: number // per exhaust -> random enemy damage
  latentPlagueStacks: number // start of turn -> apply N virus to all enemies
  doublePlayCharges: number
  cardsPlayedThisTurn: number
  attacksPlayedThisTurn: number
  skillsPlayedThisTurn: number
  shurikenCounter: number
  fanCounter: number
  tunerCounter: number
  emberDrawsThisTurn: number
  firstTwoCostUsedThisTurn: boolean
  firstKillSiphonUsed: boolean
  damageTakenInCombat: number
  /** Per-turn combo draw cap counter for swift_thrust (max 3/turn) */
  swiftThrustDrawsThisTurn?: number
  /** Per-turn draw cap counter for combat_focus (max 3/turn) */
  combatFocusDrawsThisTurn?: number
  /** Cached Bio Amplifier relic bonus (+1 virus per card application) for live card preview */
  bioAmplifierBonus?: number
}

export interface PendingSelection {
  kind: 'exhaust_hand' | 'discard_hand' | 'seek_draw'
  sourceCardUid: string
  sourceDefId: string
  sourceUpgraded: boolean
  baseDrawOnExhaust?: number
  bonusDrawOnStatus?: number
  bonusEnergyOnStatus?: number
  tempStrengthGain?: number
  drawAfter?: number
  reduceCostBy?: number
  /** Remaining executions for double-play effects (Holo Mirror / Dual Coprocessor) */
  remainingExecutions?: number
  targetEnemyUid?: string | null
  /** Deferred played card awaiting post-play placement & draw hooks after selection resolves */
  sourceCard?: CardInstance
  postPlayPending?: boolean
}

export type PendingCardSelection = PendingSelection

export interface CardDamagePreview {
  executions: number
  totalHits: number
  rawTotalDamage: number
  expectedHpDamage: number
  blockedDamage: number
  piercing: boolean
  killsTarget: boolean
}

export interface CombatLogEntry {
  id: number
  turn: number
  text: string
  tone: 'info' | 'damage' | 'block' | 'virus' | 'buff' | 'danger'
}

export interface CombatState {
  turn: number
  nodeType: 'combat' | 'elite' | 'boss'
  enemies: EnemyState[]
  player: PlayerCombatState
  drawPile: CardInstance[]
  hand: CardInstance[]
  discardPile: CardInstance[]
  exhaustPile: CardInstance[]
  pendingSelection: PendingSelection | null
  log: CombatLogEntry[]
  nextLogId: number
  resolved: 'ongoing' | 'victory' | 'defeat'
}

export interface RewardState {
  gold: number
  goldClaimed: boolean
  cardChoices: CardInstance[]
  cardResolved: boolean
  skipGoldBonus: number
  relicOffer: RelicDef | null
  relicClaimed: boolean
  bossRelicChoices: RelicDef[]
  bossRelicResolved: boolean
  potionOffer: PotionId | null
  potionClaimed: boolean
}

export interface ShopCardOffer {
  uid: string
  card: CardInstance
  price: number
  sold: boolean
}

export interface ShopRelicOffer {
  relicId: string
  price: number
  sold: boolean
}

export interface ShopPotionOffer {
  potionId: PotionId
  price: number
  sold: boolean
}

export interface ShopState {
  cards: ShopCardOffer[]
  relics: ShopRelicOffer[]
  potions: ShopPotionOffer[]
  removePrice: number
  removedHere: boolean
}

export interface EventOption {
  id: string
  label: string
  detail: string
  disabled?: boolean
  disabledReason?: string
}

export interface ActiveEventState {
  eventId: string
  title: string
  subtitle: string
  body: string
  options: EventOption[]
  resolvedText: string | null
  pendingDeckAction?: 'duplicate' | 'remove' | 'transform' | 'rare_pick' | null
  rareCardChoices?: CardInstance[]
}

export type RunPhase =
  | 'map'
  | 'combat'
  | 'reward'
  | 'shop'
  | 'campfire'
  | 'event'
  | 'victory'
  | 'defeat'

export interface RunStats {
  floorsCleared: number
  combatsWon: number
  elitesDefeated: number
  bossesDefeated: number
  perfectCombats: number
  cardsPlayedTotal: number
  cardsExhaustedTotal: number
  maxSingleHit: number
}

export interface RunState {
  schemaVersion: number
  seed: number
  rngState: number
  nextUid: number
  phase: RunPhase
  act: 1 | 2 | 3
  floor: number // 0 before floor 1, then 1..12
  currentNodeId: string | null
  hp: number
  maxHp: number
  gold: number
  baseEnergy: number
  baseDraw: number
  deck: CardInstance[]
  relics: string[]
  potions: PotionId[]
  shopRemovalCount: number
  campfireUsed: boolean
  map: MapNode[]
  combat: CombatState | null
  reward: RewardState | null
  shop: ShopState | null
  activeEvent: ActiveEventState | null
  stats: RunStats
  lastBanner: string | null
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem?(key: string): void
}

// ==================== Constants ====================

export const CYBER_SPIRE_SCHEMA_VERSION = 1
export const CYBER_SPIRE_SAVE_KEY = 'degenerates:cyberspire:run:v1'
export const MAX_HAND_SIZE = 10
export const MAX_POTION_SLOTS = 3
export const BASE_MAX_HP = 76
export const BASE_STARTING_GOLD = 95
export const BASE_ENERGY = 3
export const BASE_DRAW = 5
export const SKIP_CARD_GOLD_BONUS = 12

// ==================== Card Definitions (34 Collectible + 2 Status) ====================

export const CARD_DEFS: Record<string, CardDef> = {
  // --- Starter (4 defs, 10 cards in initial deck) ---
  pulse_strike: {
    id: 'pulse_strike',
    name: '脉冲打击',
    type: 'attack',
    rarity: 'starter',
    archetype: 'neutral',
    target: 'enemy',
    cost: 1,
    upgradedCost: 1,
    keywords: [],
    baseDesc: '造成 6 点伤害。',
    upgradedDesc: '造成 9 点伤害。',
    upgradeNote: '伤害 6 → 9',
  },
  phase_shield: {
    id: 'phase_shield',
    name: '相位护盾',
    type: 'skill',
    rarity: 'starter',
    archetype: 'neutral',
    target: 'self',
    cost: 1,
    upgradedCost: 1,
    keywords: ['block'],
    baseDesc: '获得 5 点护甲。',
    upgradedDesc: '获得 8 点护甲。',
    upgradeNote: '护甲 5 → 8',
  },
  armor_breaker: {
    id: 'armor_breaker',
    name: '破甲重击',
    type: 'attack',
    rarity: 'starter',
    archetype: 'neutral',
    target: 'enemy',
    cost: 2,
    upgradedCost: 1,
    keywords: ['vulnerable'],
    baseDesc: '造成 8 点伤害，施加 2 层易伤。',
    upgradedDesc: '造成 10 点伤害，施加 3 层易伤。',
    upgradeNote: '降为 1 费 · 易伤 2→3',
  },
  overclock_warmup: {
    id: 'overclock_warmup',
    name: '超频预热',
    type: 'skill',
    rarity: 'starter',
    archetype: 'overclock',
    target: 'self',
    cost: 0,
    upgradedCost: 0,
    innate: false,
    upgradedInnate: true,
    keywords: ['block', 'innate'],
    baseDesc: '获得 2 点护甲，抽 1 张牌。',
    upgradedDesc: '固有。获得 4 点护甲，抽 1 张牌。',
    upgradeNote: '获得【固有】 · 护甲 2→4',
  },

  // --- Archetype 1: Overclock & Multi-Hit Cycle (10 cards) ---
  swift_thrust: {
    id: 'swift_thrust',
    name: '迅捷突刺',
    type: 'attack',
    rarity: 'common',
    archetype: 'overclock',
    target: 'enemy',
    cost: 0,
    upgradedCost: 0,
    keywords: [],
    baseDesc: '造成 4 点伤害。若本回合已打出 ≥3 张牌，抽 1 张牌（每回合最多触发 3 次）。',
    upgradedDesc: '造成 6 点伤害。若本回合已打出 ≥2 张牌，抽 1 张牌（每回合最多触发 3 次）。',
    upgradeNote: '伤害 4→6 · 连击门槛 3→2',
  },
  pulse_burst: {
    id: 'pulse_burst',
    name: '脉冲三连射',
    type: 'attack',
    rarity: 'common',
    archetype: 'overclock',
    target: 'enemy',
    cost: 1,
    upgradedCost: 1,
    keywords: ['strength'],
    baseDesc: '造成 3×3 点伤害。',
    upgradedDesc: '造成 4×3 点伤害（吃 4 倍超频加成）。',
    upgradeNote: '段数 3→4 段',
  },
  tactical_slide: {
    id: 'tactical_slide',
    name: '战术滑步',
    type: 'skill',
    rarity: 'common',
    archetype: 'overclock',
    target: 'self',
    cost: 1,
    upgradedCost: 1,
    keywords: ['block'],
    baseDesc: '获得 6 点护甲，抽 2 张牌。',
    upgradedDesc: '获得 9 点护甲，抽 2 张牌。',
    upgradeNote: '护甲 6 → 9',
  },
  combat_focus: {
    id: 'combat_focus',
    name: '战斗专注',
    type: 'skill',
    rarity: 'common',
    archetype: 'overclock',
    target: 'self',
    cost: 0,
    upgradedCost: 0,
    requiresHandChoice: 'discard',
    keywords: ['strength'],
    baseDesc: '弃置 1 张手牌，抽 2 张牌，本回合获得 +2 临时超频（每回合抽牌上限 3 次）。',
    upgradedDesc: '弃置 1 张手牌，抽 2 张牌，本回合获得 +4 临时超频（每回合抽牌上限 3 次）。',
    upgradeNote: '临时超频 +2→+4',
  },
  echo_blade: {
    id: 'echo_blade',
    name: '回响刀锋',
    type: 'attack',
    rarity: 'uncommon',
    archetype: 'overclock',
    target: 'enemy',
    cost: 1,
    upgradedCost: 1,
    keywords: ['strength'],
    baseDesc: '造成 5 点伤害；本回合此前每打出 1 张牌，额外造成 4 点伤害。',
    upgradedDesc: '造成 6 点伤害；本回合此前每打出 1 张牌，额外造成 6 点伤害。',
    upgradeNote: '每张牌增伤 4→6',
  },
  overclock_loop: {
    id: 'overclock_loop',
    name: '超频回路',
    type: 'power',
    rarity: 'uncommon',
    archetype: 'overclock',
    target: 'self',
    cost: 1,
    upgradedCost: 0,
    keywords: [],
    baseDesc: '能力：每回合每打出 4 张牌，回复 1 算力并抽 1 张牌。',
    upgradedDesc: '能力：每回合每打出 4 张牌，回复 1 算力并抽 1 张牌。',
    upgradeNote: '降为 0 费立即启动',
  },
  neural_surge: {
    id: 'neural_surge',
    name: '神经增压',
    type: 'power',
    rarity: 'uncommon',
    archetype: 'overclock',
    target: 'self',
    cost: 1,
    upgradedCost: 1,
    innate: false,
    upgradedInnate: true,
    keywords: ['strength', 'innate'],
    baseDesc: '能力：本场战斗永久获得 +2 超频。',
    upgradedDesc: '固有。能力：本场战斗永久获得 +3 超频。',
    upgradeNote: '获得【固有】 · 超频 +2→+3',
  },
  blade_storm: {
    id: 'blade_storm',
    name: '光刃风暴',
    type: 'attack',
    rarity: 'uncommon',
    archetype: 'overclock',
    target: 'all_enemies',
    cost: 2,
    upgradedCost: 2,
    keywords: ['strength'],
    baseDesc: '对全体敌人造成 5×2 点伤害。',
    upgradedDesc: '对全体敌人造成 5×3 点伤害。',
    upgradeNote: '全体 2 段 → 3 段',
  },
  max_compute: {
    id: 'max_compute',
    name: '极限算力',
    type: 'skill',
    rarity: 'rare',
    archetype: 'overclock',
    target: 'self',
    cost: 0,
    upgradedCost: 0,
    exhaust: true,
    upgradedExhaust: true,
    keywords: ['exhaust'],
    baseDesc: '消耗。获得 1 算力，抽 2 张牌。',
    upgradedDesc: '消耗。获得 2 算力，抽 2 张牌。',
    upgradeNote: '回复算力 1 → 2',
  },
  hyper_execution: {
    id: 'hyper_execution',
    name: '超频处决',
    type: 'attack',
    rarity: 'rare',
    archetype: 'overclock',
    target: 'enemy',
    cost: 2,
    upgradedCost: 2,
    keywords: ['strength', 'vulnerable'],
    baseDesc: '造成 4×4 点伤害；若目标处于易伤，回复 1 算力。',
    upgradedDesc: '造成 5×4 点伤害；若目标处于易伤，回复 2 算力。',
    upgradeNote: '单段 4→5 · 返能 1→2',
  },

  // --- Archetype 2: Obsidian Fortress & Exhaust Armor (9 cards) ---
  iron_bastion: {
    id: 'iron_bastion',
    name: '黑曜铁壁',
    type: 'skill',
    rarity: 'common',
    archetype: 'fortress',
    target: 'self',
    cost: 1,
    upgradedCost: 1,
    keywords: ['block'],
    baseDesc: '获得 8 点护甲；若当前已有护甲或本回合打出过技能牌，额外获得 4 点护甲。',
    upgradedDesc: '获得 11 点护甲；若当前已有护甲或本回合打出过技能牌，额外获得 5 点护甲。',
    upgradeNote: '基础甲 8→11 · 联动甲 4→5',
  },
  shield_slam: {
    id: 'shield_slam',
    name: '重装盾猛',
    type: 'attack',
    rarity: 'common',
    archetype: 'fortress',
    target: 'enemy',
    cost: 1,
    upgradedCost: 0,
    keywords: ['block'],
    baseDesc: '先获得 3 点护甲，再造成等同于你当前护甲值的伤害。',
    upgradedDesc: '先获得 4 点护甲，再造成等同于你当前护甲值的伤害。',
    upgradeNote: '降为 0 费 · 先获甲 3→4',
  },
  furnace_recycle: {
    id: 'furnace_recycle',
    name: '熔炉回收',
    type: 'skill',
    rarity: 'common',
    archetype: 'fortress',
    target: 'self',
    cost: 1,
    upgradedCost: 1,
    requiresHandChoice: 'exhaust',
    keywords: ['block', 'exhaust'],
    baseDesc: '获得 9 点护甲，选择消耗 1 张手牌并抽 1 张牌；若消耗状态牌，额外获得 1 算力。',
    upgradedDesc:
      '获得 13 点护甲，选择消耗 1 张手牌并抽 1 张牌；若消耗状态牌，额外获得 1 算力并再抽 1 张牌。',
    upgradeNote: '护甲 9→13 · 状态牌额外多抽 1 张',
  },
  pulse_thorns: {
    id: 'pulse_thorns',
    name: '脉冲荆棘',
    type: 'power',
    rarity: 'uncommon',
    archetype: 'fortress',
    target: 'self',
    cost: 1,
    upgradedCost: 1,
    keywords: ['thorns', 'block'],
    baseDesc: '能力：获得 3 点荆棘反伤与 4 点护甲。',
    upgradedDesc: '能力：获得 5 点荆棘反伤与 6 点护甲。',
    upgradeNote: '荆棘 3→5 · 护甲 4→6',
  },
  stabilize_frame: {
    id: 'stabilize_frame',
    name: '稳态矩阵',
    type: 'power',
    rarity: 'uncommon',
    archetype: 'fortress',
    target: 'self',
    cost: 1,
    upgradedCost: 1,
    innate: false,
    upgradedInnate: true,
    keywords: ['dexterity', 'innate'],
    baseDesc: '能力：本场战斗永久获得 +2 稳态（敏捷）。',
    upgradedDesc: '固有。能力：本场战斗永久获得 +3 稳态（敏捷）。',
    upgradeNote: '获得【固有】 · 稳态 +2→+3',
  },
  armor_double: {
    id: 'armor_double',
    name: '装甲倍增',
    type: 'skill',
    rarity: 'uncommon',
    archetype: 'fortress',
    target: 'self',
    cost: 1,
    upgradedCost: 1,
    exhaust: true,
    upgradedExhaust: false,
    keywords: ['block', 'exhaust'],
    baseDesc: '消耗。将你当前的护甲值翻倍。',
    upgradedDesc: '将你当前的护甲值翻倍（不再消耗）。',
    upgradeNote: '解除【消耗】，可循环翻倍',
  },
  phase_barricade: {
    id: 'phase_barricade',
    name: '相位壁垒',
    type: 'power',
    rarity: 'rare',
    archetype: 'fortress',
    target: 'self',
    cost: 2,
    upgradedCost: 1,
    keywords: ['barricade', 'block'],
    baseDesc: '能力：回合开始时护甲不再清零（最多保留 40 点）。',
    upgradedDesc: '能力：回合开始时护甲不再清零（无限保留）。',
    upgradeNote: '降为 1 费 · 无限留甲',
  },
  ash_protocol: {
    id: 'ash_protocol',
    name: '灰烬协议',
    type: 'power',
    rarity: 'rare',
    archetype: 'fortress',
    target: 'self',
    cost: 1,
    upgradedCost: 1,
    innate: false,
    upgradedInnate: true,
    keywords: ['exhaust', 'block', 'innate'],
    baseDesc: '能力：每消耗 1 张牌，获得 4 护甲并对随机敌人造成 5 伤害。',
    upgradedDesc: '固有。能力：每消耗 1 张牌，获得 6 护甲并对随机敌人造成 8 伤害。',
    upgradeNote: '固有 · 甲 4→6 · 伤 5→8',
  },
  orbital_aegis: {
    id: 'orbital_aegis',
    name: '轨道神盾',
    type: 'skill',
    rarity: 'rare',
    archetype: 'fortress',
    target: 'self',
    cost: 2,
    upgradedCost: 2,
    exhaust: true,
    upgradedExhaust: true,
    retain: false,
    upgradedRetain: true,
    keywords: ['block', 'exhaust', 'retain'],
    baseDesc: '消耗。获得 24 点护甲，抽 1 张牌。',
    upgradedDesc: '消耗、保留。获得 32 点护甲，抽 2 张牌。',
    upgradeNote: '获得【保留】 · 甲 24→32',
  },

  // --- Archetype 3: Darknet Trojan — Virus Catalyst & Control (8 cards) ---
  trojan_inject: {
    id: 'trojan_inject',
    name: '木马注入',
    type: 'skill',
    rarity: 'common',
    archetype: 'virus',
    target: 'enemy',
    cost: 1,
    upgradedCost: 1,
    retain: true,
    upgradedRetain: true,
    keywords: ['virus', 'retain'],
    baseDesc: '保留。施加 5 层病毒。',
    upgradedDesc: '保留。施加 7 层病毒。',
    upgradeNote: '病毒 5 → 7 层',
  },
  corrupt_strike: {
    id: 'corrupt_strike',
    name: '蚀毒斩击',
    type: 'attack',
    rarity: 'common',
    archetype: 'virus',
    target: 'enemy',
    cost: 1,
    upgradedCost: 1,
    keywords: ['virus'],
    baseDesc: '造成 5 点伤害，施加 3 层病毒。',
    upgradedDesc: '造成 7 点伤害，施加 5 层病毒。',
    upgradeNote: '伤害 5→7 · 病毒 3→5',
  },
  firewall_blur: {
    id: 'firewall_blur',
    name: '干扰力场',
    type: 'skill',
    rarity: 'common',
    archetype: 'virus',
    target: 'all_enemies',
    cost: 1,
    upgradedCost: 1,
    keywords: ['block', 'weak', 'virus'],
    baseDesc: '获得 5 点护甲，对全体敌人施加 1 层虚弱与 2 层病毒。',
    upgradedDesc: '获得 7 点护甲，对全体敌人施加 2 层虚弱与 3 层病毒。',
    upgradeNote: '护甲 5→7 · 虚弱 1→2 · 病毒 2→3',
  },
  bouncing_worm: {
    id: 'bouncing_worm',
    name: '弹跳蠕虫',
    type: 'skill',
    rarity: 'uncommon',
    archetype: 'virus',
    target: 'all_enemies',
    cost: 2,
    upgradedCost: 2,
    keywords: ['virus'],
    baseDesc: '随机弹射 3 次，每次对随机敌人施加 3 层病毒。',
    upgradedDesc: '随机弹射 4 次，每次对随机敌人施加 3 层病毒。',
    upgradeNote: '弹射次数 3 → 4 次',
  },
  neural_paralysis: {
    id: 'neural_paralysis',
    name: '神经麻痹',
    type: 'skill',
    rarity: 'uncommon',
    archetype: 'virus',
    target: 'all_enemies',
    cost: 1,
    upgradedCost: 1,
    exhaust: true,
    upgradedExhaust: true,
    keywords: ['exhaust', 'weak', 'virus'],
    baseDesc: '消耗。全体敌人施加 2 层虚弱与 4 层病毒，且敌方本回合力量 -2。',
    upgradedDesc: '消耗。全体敌人施加 2 层虚弱与 6 层病毒，且敌方本回合力量 -4。',
    upgradeNote: '本回合降力 -2→-4 · 毒 4→6',
  },
  latent_plague: {
    id: 'latent_plague',
    name: '潜伏瘟疫',
    type: 'power',
    rarity: 'uncommon',
    archetype: 'virus',
    target: 'self',
    cost: 1,
    upgradedCost: 1,
    innate: false,
    upgradedInnate: true,
    keywords: ['virus', 'innate'],
    baseDesc: '能力：每回合开始时，对全体敌人施加 2 层病毒。',
    upgradedDesc: '固有。能力：每回合开始时，对全体敌人施加 3 层病毒。',
    upgradeNote: '获得【固有】 · 每回合 2→3 层',
  },
  malicious_catalyst: {
    id: 'malicious_catalyst',
    name: '恶意催化',
    type: 'skill',
    rarity: 'rare',
    archetype: 'virus',
    target: 'enemy',
    cost: 1,
    upgradedCost: 1,
    exhaust: true,
    upgradedExhaust: true,
    keywords: ['virus', 'exhaust'],
    baseDesc: '消耗。将目标的病毒层数翻倍（×2）。',
    upgradedDesc: '消耗。将目标的病毒层数变为三倍（×3）！',
    upgradeNote: '翻倍 ×2 → 三倍 ×3',
  },
  kernel_detonate: {
    id: 'kernel_detonate',
    name: '内核引爆',
    type: 'attack',
    rarity: 'rare',
    archetype: 'virus',
    target: 'enemy',
    cost: 1,
    upgradedCost: 1,
    retain: false,
    upgradedRetain: true,
    keywords: ['virus', 'retain'],
    baseDesc: '立即结算 1 次目标当前病毒层数的穿甲伤害；若击杀回复 2 算力。',
    upgradedDesc: '保留。先施加 3 层病毒，再结算 1 次穿甲病毒伤害；若击杀回复 2 算力。',
    upgradeNote: '获得【保留】 · 引爆前 +3 病毒',
  },

  // --- Universal Tactical Neutral Cards (3 cards) ---
  holo_mirror: {
    id: 'holo_mirror',
    name: '全息镜像',
    type: 'skill',
    rarity: 'rare',
    archetype: 'neutral',
    target: 'self',
    cost: 1,
    upgradedCost: 1,
    exhaust: true,
    upgradedExhaust: false,
    keywords: ['double_play', 'exhaust'],
    baseDesc: '消耗。本回合你打出的下一张攻击或技能牌额外结算 1 次。',
    upgradedDesc: '本回合你打出的下一张攻击或技能牌额外结算 1 次（不再消耗）。',
    upgradeNote: '解除【消耗】，反复双发',
  },
  precision_seek: {
    id: 'precision_seek',
    name: '精密检索',
    type: 'skill',
    rarity: 'uncommon',
    archetype: 'neutral',
    target: 'self',
    cost: 0,
    upgradedCost: 0,
    exhaust: true,
    upgradedExhaust: true,
    innate: false,
    upgradedInnate: true,
    requiresDrawChoice: true,
    keywords: ['exhaust', 'innate'],
    baseDesc: '消耗。从抽牌堆任选 1 张牌置入手牌。',
    upgradedDesc: '固有、消耗。从抽牌堆任选 1 张牌置入手牌，本回合该牌费用 -1。',
    upgradeNote: '获得【固有】 · 检索牌减 1 费',
  },
  compute_overload: {
    id: 'compute_overload',
    name: '算力过载',
    type: 'skill',
    rarity: 'uncommon',
    archetype: 'neutral',
    target: 'self',
    cost: 0,
    upgradedCost: 0,
    keywords: [],
    baseDesc: '失去 3 生命，获得 2 算力并抽 2 张牌，弃牌堆塞入 1 张「过载」。',
    upgradedDesc: '失去 2 生命，获得 2 算力并抽 3 张牌，弃牌堆塞入 1 张「过载」。',
    upgradeNote: '耗血 3→2 · 抽牌 2→3',
  },

  // --- Uncollectible Status Cards (2 defs) ---
  status_dazed: {
    id: 'status_dazed',
    name: '干扰',
    type: 'status',
    rarity: 'status',
    archetype: 'neutral',
    target: 'none',
    cost: -1,
    upgradedCost: -1,
    exhaust: true,
    upgradedExhaust: true,
    keywords: ['exhaust'],
    baseDesc: '无法打出。回合结束时自动消耗。',
    upgradedDesc: '无法打出。回合结束时自动消耗。',
    upgradeNote: '状态牌不可升级',
  },
  status_burn: {
    id: 'status_burn',
    name: '过载',
    type: 'status',
    rarity: 'status',
    archetype: 'neutral',
    target: 'none',
    cost: -1,
    upgradedCost: -1,
    keywords: [],
    baseDesc: '无法打出。回合结束若仍在手牌，受到 2 点伤害。',
    upgradedDesc: '无法打出。回合结束若仍在手牌，受到 2 点伤害。',
    upgradeNote: '状态牌不可升级',
  },
}

export const COLLECTIBLE_CARD_IDS: readonly string[] = Object.values(CARD_DEFS)
  .filter((c) => c.rarity !== 'starter' && c.rarity !== 'status')
  .map((c) => c.id)

export const ALL_UPGRADEABLE_CARD_IDS: readonly string[] = Object.values(CARD_DEFS)
  .filter((c) => c.rarity !== 'status')
  .map((c) => c.id)

// ==================== Relics Catalog (18 Relics) ====================

export const RELIC_DEFS: Record<string, RelicDef> = {
  nano_reflow: {
    id: 'nano_reflow',
    name: '纳米回流核心',
    rarity: 'starter',
    archetype: 'neutral',
    shortEffect: '战后回复 6 HP',
    description: '每场战斗胜利后回复 6 点生命值。',
  },
  shuriken_chip: {
    id: 'shuriken_chip',
    name: '手里剑芯片',
    rarity: 'uncommon',
    archetype: 'overclock',
    shortEffect: '单回合3攻 → +1超频',
    description: '单回合内每打出 3 张攻击牌，本场战斗永久 +1 超频（力量）。',
  },
  fan_shield: {
    id: 'fan_shield',
    name: '折扇护盾',
    rarity: 'common',
    archetype: 'overclock',
    shortEffect: '单回合3攻 → +4护甲',
    description: '单回合内每打出 3 张攻击牌，立即获得 4 点护甲。',
  },
  zero_anchor: {
    id: 'zero_anchor',
    name: '零秒锚点',
    rarity: 'common',
    archetype: 'fortress',
    shortEffect: '首回合 +10 护甲',
    description: '每场战斗第 1 回合开始时自动获得 10 点护甲。',
  },
  venom_funnel: {
    id: 'venom_funnel',
    name: '剧毒漏斗',
    rarity: 'uncommon',
    archetype: 'virus',
    shortEffect: '开局4毒 + 击杀传染',
    description: '每场战斗开局对全体敌人施加 4 层病毒；敌人阵亡时将其剩余病毒转移给存活敌人！',
  },
  capacitor_bank: {
    id: 'capacitor_bank',
    name: '蓄能电容',
    rarity: 'uncommon',
    archetype: 'neutral',
    shortEffect: '留存 1 点余能',
    description: '回合结束时，未用完的算力最多保留 1 点带入下一回合。',
  },
  overclock_battery: {
    id: 'overclock_battery',
    name: '脉冲电池',
    rarity: 'common',
    archetype: 'overclock',
    shortEffect: '首回合 +1能 +1抽',
    description: '每场战斗第 1 回合额外获得 1 点算力并多抽 1 张牌。',
  },
  cryo_core: {
    id: 'cryo_core',
    name: '冷核护盾',
    rarity: 'common',
    archetype: 'fortress',
    shortEffect: '空甲回合末 +6 甲',
    description: '若己方回合结束时你没有护甲，自动获得 6 点护甲。',
  },
  data_voucher: {
    id: 'data_voucher',
    name: '黑市凭证',
    rarity: 'common',
    archetype: 'neutral',
    shortEffect: '黑市 75 折',
    description: '数据黑市所有卡牌、遗物、补丁与删牌服务享受 25% 折扣。',
  },
  vampiric_siphon: {
    id: 'vampiric_siphon',
    name: '虹吸模块',
    rarity: 'uncommon',
    archetype: 'neutral',
    shortEffect: '首杀回 5血 +1能',
    description: '每场战斗首次击杀敌人时，回复 5 点生命并立即获得 1 点算力。',
  },
  ember_core: {
    id: 'ember_core',
    name: '余烬反应堆',
    rarity: 'rare',
    archetype: 'fortress',
    shortEffect: '消耗牌时抽 1（限2/回合）',
    description: '每当你消耗 1 张牌时抽 1 张牌（每回合最多触发 2 次）。',
  },
  titan_plating: {
    id: 'titan_plating',
    name: '泰坦装甲板',
    rarity: 'rare',
    archetype: 'fortress',
    shortEffect: '跨回合保留 12 护甲',
    description: '回合开始时不再完全清空护甲，最多保留 12 点护甲至下回合。',
  },
  bio_amplifier: {
    id: 'bio_amplifier',
    name: '生化增幅器',
    rarity: 'rare',
    archetype: 'virus',
    shortEffect: '每次施毒 +1 层',
    description: '你每次通过卡牌施加病毒时，额外多施加 1 层病毒。',
  },
  neural_tuner: {
    id: 'neural_tuner',
    name: '神经调谐器',
    rarity: 'uncommon',
    archetype: 'virus',
    shortEffect: '每 6 技能 → 全体 5 伤',
    description: '每累计打出 6 张技能牌，对全体敌人造成 5 点无视护甲穿透伤害。',
  },
  lucky_chip: {
    id: 'lucky_chip',
    name: '量子骰子',
    rarity: 'common',
    archetype: 'neutral',
    shortEffect: '金币 +35% · 营火 +8血',
    description: '战斗金币奖励提升 35%，且在维护营火休整时额外回复 8 点生命。',
  },
  holo_prism: {
    id: 'holo_prism',
    name: '全息棱镜',
    rarity: 'boss',
    archetype: 'overclock',
    shortEffect: '每回合 +1 算力（塞1干扰）',
    description: 'Boss 遗物：每回合最大算力永久 +1；每场战斗开局往抽牌堆塞入 1 张「干扰」。',
  },
  quantum_pyramid: {
    id: 'quantum_pyramid',
    name: '量子金字塔',
    rarity: 'boss',
    archetype: 'neutral',
    shortEffect: '回合末手牌全保留',
    description: 'Boss 遗物：回合结束时手牌不再自动弃置（超过 10 张上限仍无法继续抽牌）。',
  },
  dual_coprocessor: {
    id: 'dual_coprocessor',
    name: '双核协处理器',
    rarity: 'boss',
    archetype: 'fortress',
    shortEffect: '首张原/现 ≥2 费攻技双发',
    description:
      'Boss 遗物：每回合你打出的第 1 张当前费用或基础费用 ≥2 的攻击/技能牌额外结算 1 次！',
  },
}

export const ALL_RELIC_IDS: readonly string[] = Object.keys(RELIC_DEFS)

// ==================== Tactical Patches / Potions (4 types) ====================

export const POTION_DEFS: Record<PotionId, PotionDef> = {
  nano_medkit: {
    id: 'nano_medkit',
    name: '急救纳米剂',
    target: 'self',
    description: '立即回复 18 点生命值。',
    price: 42,
    accent: '#4ade80',
  },
  compute_serum: {
    id: 'compute_serum',
    name: '算力注射剂',
    target: 'self',
    description: '本回合立即获得 2 算力并抽 2 张牌。',
    price: 48,
    accent: '#38bdf8',
  },
  bastion_gel: {
    id: 'bastion_gel',
    name: '铁壁凝胶',
    target: 'self',
    description: '本回合立即获得 16 点护甲。',
    price: 40,
    accent: '#60a5fa',
  },
  virus_vial: {
    id: 'virus_vial',
    name: '剧毒浓缩液',
    target: 'enemy',
    description: '对目标敌人施加 8 层病毒与 1 层易伤。',
    price: 45,
    accent: '#a3e635',
  },
}

export const ALL_POTION_IDS: readonly PotionId[] = [
  'nano_medkit',
  'compute_serum',
  'bastion_gel',
  'virus_vial',
]

// ==================== Deterministic RNG ====================

export function nextRandom(rngState: number): { value: number; nextState: number } {
  const next = (Math.imul(rngState | 0, 1664525) + 1013904223) >>> 0
  return { value: next / 4294967296, nextState: next }
}

function randInt(
  rngState: number,
  min: number,
  maxInclusive: number
): { value: number; nextState: number } {
  const { value, nextState } = nextRandom(rngState)
  return {
    value: min + Math.floor(value * (maxInclusive - min + 1)),
    nextState,
  }
}

function shuffleWithRng<T>(
  items: readonly T[],
  rngState: number
): { result: T[]; nextState: number } {
  const arr = [...items]
  let state = rngState
  for (let i = arr.length - 1; i > 0; i--) {
    const r = randInt(state, 0, i)
    state = r.nextState
    const tmp = arr[i]
    arr[i] = arr[r.value]
    arr[r.value] = tmp
  }
  return { result: arr, nextState: state }
}

function pickOne<T>(items: readonly T[], rngState: number): { value: T; nextState: number } {
  const r = randInt(rngState, 0, items.length - 1)
  return { value: items[r.value], nextState: r.nextState }
}

// ==================== Card Helpers ====================

export function getCardDef(defId: string): CardDef {
  return CARD_DEFS[defId] ?? CARD_DEFS.pulse_strike
}

export function getEffectiveCardCost(card: CardInstance): number {
  const def = getCardDef(card.defId)
  if (def.type === 'status') return -1
  const base = card.upgraded ? def.upgradedCost : def.cost
  return Math.max(0, base + (card.turnCostDelta ?? 0))
}

export function isCardExhaust(card: CardInstance): boolean {
  const def = getCardDef(card.defId)
  return Boolean(card.upgraded ? def.upgradedExhaust : def.exhaust)
}

export function isCardRetain(card: CardInstance): boolean {
  const def = getCardDef(card.defId)
  return Boolean(card.upgraded ? def.upgradedRetain : def.retain)
}

export function isCardInnate(card: CardInstance): boolean {
  const def = getCardDef(card.defId)
  return Boolean(card.upgraded ? def.upgradedInnate : def.innate)
}

export function isCardPlayable(card: CardInstance, combat: CombatState): boolean {
  const def = getCardDef(card.defId)
  if (def.type === 'status') return false
  if (combat.resolved !== 'ongoing') return false
  if (combat.pendingSelection !== null) return false
  const cost = getEffectiveCardCost(card)
  return combat.player.energy >= cost
}

// ==================== Damage / Block Exact Math ====================

export function calculateAttackDamage(
  baseDamage: number,
  attackerStrength: number,
  attackerWeak: number,
  defenderVulnerable: number
): number {
  let dmg = baseDamage + attackerStrength
  if (dmg < 0) dmg = 0
  if (attackerWeak > 0) {
    dmg = Math.floor(dmg * 0.75)
  }
  if (defenderVulnerable > 0) {
    dmg = Math.floor(dmg * 1.5)
  }
  return Math.max(0, dmg)
}

export function calculateCardBlock(baseBlock: number, dexterity: number): number {
  return Math.max(0, baseBlock + dexterity)
}

export function computeEnemyIntentPreview(
  enemy: EnemyState,
  player: PlayerCombatState
): EnemyIntentPreview {
  const spec = enemy.pattern[enemy.intentIndex % enemy.pattern.length]
  const hits = spec.hits ?? (spec.damage ? 1 : 0)
  const perHitDamage = spec.damage
    ? calculateAttackDamage(spec.damage, enemy.strength, enemy.weak, player.vulnerable)
    : 0
  const totalDamage = perHitDamage * hits
  const tags: string[] = []
  if (spec.block) tags.push(`+${spec.block}甲`)
  if (spec.allyBlock) tags.push(`全体+${spec.allyBlock}甲`)
  if (spec.strengthGain) tags.push(`+${spec.strengthGain}超频`)
  if (spec.applyVulnerable) tags.push(`${spec.applyVulnerable}易伤`)
  if (spec.applyWeak) tags.push(`${spec.applyWeak}虚弱`)
  if (spec.applyVirus) tags.push(`${spec.applyVirus}病毒`)
  if (spec.addDazed) tags.push(`塞${spec.addDazed}干扰`)
  if (spec.addBurn) tags.push(`塞${spec.addBurn}过载`)
  if (spec.healAllies) tags.push(`修复+${spec.healAllies}`)

  return {
    kind: spec.kind,
    label: spec.label,
    perHitDamage,
    hits,
    totalDamage,
    blockGain: spec.block ?? 0,
    tags,
  }
}

export function computeTotalIncomingDamage(combat: CombatState): number {
  let total = 0
  let simPlayerVulnerable = combat.player.vulnerable
  for (const enemy of combat.enemies) {
    if (enemy.hp <= 0) continue
    const spec = enemy.pattern[enemy.intentIndex % enemy.pattern.length]
    const preview = computeEnemyIntentPreview(enemy, {
      ...combat.player,
      vulnerable: simPlayerVulnerable,
    })
    total += preview.totalDamage
    if (spec.applyVulnerable) {
      simPlayerVulnerable += spec.applyVulnerable
    }
  }
  return total
}

function isDualCoprocessorEligible(card: CardInstance): boolean {
  const def = getCardDef(card.defId)
  if (def.type !== 'attack' && def.type !== 'skill') return false
  return getEffectiveCardCost(card) >= 2 || def.cost >= 2
}

/**
 * Pure damage estimator for a card against a target enemy, factoring in
 * Strength/Weak/Vulnerable, enemy Block & Reactive Armor per hit,
 * Singularity Nexus phase-2 mid-hit armor/virus cleanse, Bio Amplifier,
 * and Holo Mirror / Dual Coprocessor double-play executions.
 */
export function estimateCardDamagePreview(
  combat: CombatState,
  run: RunState,
  card: CardInstance,
  targetEnemyUid?: string | null
): CardDamagePreview {
  const target =
    (targetEnemyUid && combat.enemies.find((e) => e.uid === targetEnemyUid && e.hp > 0)) ||
    combat.enemies.find((e) => e.hp > 0) ||
    null

  if (!target) {
    return {
      executions: 0,
      totalHits: 0,
      rawTotalDamage: 0,
      expectedHpDamage: 0,
      blockedDamage: 0,
      piercing: false,
      killsTarget: false,
    }
  }

  const def = getCardDef(card.defId)
  const u = card.upgraded
  const p = combat.player

  let executions = 1
  if ((def.type === 'attack' || def.type === 'skill') && p.doublePlayCharges > 0) {
    executions += 1
  }
  if (
    hasRelic(run, 'dual_coprocessor') &&
    !p.firstTwoCostUsedThisTurn &&
    isDualCoprocessorEligible(card)
  ) {
    executions += 1
  }

  const bioBonus = hasRelic(run, 'bio_amplifier') ? 1 : 0
  let simHp = target.hp
  let simBlock = target.block
  let simVuln = target.vulnerable
  let simVirus = target.virus
  let simPhase2 = target.phase2Triggered
  let simPlayerBlock = p.block

  let totalHits = 0
  let rawTotalDamage = 0
  let expectedHpDamage = 0
  let blockedDamage = 0
  let piercing = false

  const maybeTriggerPhase2 = () => {
    if (
      simHp > 0 &&
      target.templateId === 'singularity_nexus' &&
      !simPhase2 &&
      simHp <= Math.floor(target.maxHp / 2)
    ) {
      simPhase2 = true
      simVirus = simVirus - Math.floor(simVirus * 0.5)
      simBlock += 28
    }
  }

  const simAttackHit = (baseDmg: number, hits: number) => {
    for (let h = 0; h < hits; h++) {
      if (simHp <= 0) break
      const dmg = calculateAttackDamage(baseDmg, p.strength, p.weak, simVuln)
      totalHits += 1
      rawTotalDamage += dmg
      const absorbed = Math.min(simBlock, dmg)
      simBlock -= absorbed
      blockedDamage += absorbed
      const afterBlock = dmg - absorbed
      const actualHpDmg = Math.min(simHp, afterBlock)
      expectedHpDamage += actualHpDmg
      simHp -= actualHpDmg
      if (simHp > 0 && target.reactiveArmor > 0) {
        simBlock += target.reactiveArmor
      }
      maybeTriggerPhase2()
    }
  }

  for (let ex = 0; ex < executions; ex++) {
    if (simHp <= 0) break
    switch (def.id) {
      case 'pulse_strike':
        simAttackHit(u ? 9 : 6, 1)
        break
      case 'armor_breaker':
        simAttackHit(u ? 10 : 8, 1)
        if (simHp > 0) simVuln += u ? 3 : 2
        break
      case 'swift_thrust':
        simAttackHit(u ? 6 : 4, 1)
        break
      case 'pulse_burst':
        simAttackHit(3, u ? 4 : 3)
        break
      case 'echo_blade': {
        const base = (u ? 6 : 5) + p.cardsPlayedThisTurn * (u ? 6 : 4)
        simAttackHit(base, 1)
        break
      }
      case 'blade_storm':
        simAttackHit(5, u ? 3 : 2)
        break
      case 'hyper_execution':
        simAttackHit(u ? 5 : 4, 4)
        break
      case 'shield_slam':
        simPlayerBlock += calculateCardBlock(u ? 4 : 3, p.dexterity)
        simAttackHit(simPlayerBlock, 1)
        break
      case 'corrupt_strike':
        simAttackHit(u ? 7 : 5, 1)
        if (simHp > 0) simVirus += (u ? 5 : 3) + bioBonus
        break
      case 'kernel_detonate': {
        piercing = true
        if (u) {
          simVirus += 3 + bioBonus
        }
        if (simVirus > 0) {
          const vDmg = simVirus
          totalHits += 1
          rawTotalDamage += vDmg
          const actualHpDmg = Math.min(simHp, vDmg)
          expectedHpDamage += actualHpDmg
          simHp -= actualHpDmg
          maybeTriggerPhase2()
        }
        break
      }
      default:
        break
    }
  }

  return {
    executions,
    totalHits,
    rawTotalDamage,
    expectedHpDamage,
    blockedDamage,
    piercing,
    killsTarget: simHp <= 0 && target.hp > 0,
  }
}

/** Dynamic live description for a card in hand (reflecting Strength/Dexterity/Weak/Block/Echo/BioAmplifier) */
export function formatCardLiveDescription(
  card: CardInstance,
  combat?: CombatState | null,
  targetEnemy?: EnemyState | null,
  run?: RunState | null
): string {
  const def = getCardDef(card.defId)
  if (!combat) {
    return card.upgraded ? def.upgradedDesc : def.baseDesc
  }
  const p = combat.player
  const vuln = targetEnemy?.vulnerable ?? 0
  const atk = (base: number) => calculateAttackDamage(base, p.strength, p.weak, vuln)
  const blk = (base: number) => calculateCardBlock(base, p.dexterity)
  const bioBonus = run ? (hasRelic(run, 'bio_amplifier') ? 1 : 0) : (p.bioAmplifierBonus ?? 0)
  const u = card.upgraded

  switch (def.id) {
    case 'pulse_strike':
      return `造成 ${atk(u ? 9 : 6)} 点伤害。`
    case 'phase_shield':
      return `获得 ${blk(u ? 8 : 5)} 点护甲。`
    case 'armor_breaker':
      return `造成 ${atk(u ? 10 : 8)} 点伤害，施加 ${u ? 3 : 2} 层易伤。`
    case 'overclock_warmup':
      return `${u ? '固有。' : ''}获得 ${blk(u ? 4 : 2)} 点护甲，抽 1 张牌。`
    case 'swift_thrust':
      return `造成 ${atk(u ? 6 : 4)} 点伤害。若本回合已打出 ≥${u ? 2 : 3} 张牌（当前 ${p.cardsPlayedThisTurn}），抽 1 张牌（已触发 ${p.swiftThrustDrawsThisTurn ?? 0}/3）。`
    case 'pulse_burst':
      return `造成 ${atk(3)}×${u ? 4 : 3} 点伤害。`
    case 'tactical_slide':
      return `获得 ${blk(u ? 9 : 6)} 点护甲，抽 2 张牌。`
    case 'combat_focus':
      return `弃置 1 张手牌，抽 2 张牌，本回合获得 +${u ? 4 : 2} 临时超频（抽牌 ${p.combatFocusDrawsThisTurn ?? 0}/3）。`
    case 'echo_blade': {
      const bonus = p.cardsPlayedThisTurn * (u ? 6 : 4)
      const base = (u ? 6 : 5) + bonus
      return `造成 ${atk(base)} 点伤害（含本回合 ${p.cardsPlayedThisTurn} 张连击 +${bonus}）。`
    }
    case 'blade_storm':
      return `对全体敌人造成 ${atk(5)}×${u ? 3 : 2} 点伤害。`
    case 'hyper_execution':
      return `造成 ${atk(u ? 5 : 4)}×4 点伤害；若目标易伤，回复 ${u ? 2 : 1} 算力。`
    case 'iron_bastion': {
      const triggered = p.block > 0 || p.skillsPlayedThisTurn > 0
      const baseVal = u ? 11 : 8
      const extraVal = u ? 5 : 4
      return triggered
        ? `获得 ${blk(baseVal + extraVal)} 点护甲（已触发铁壁联动！）。`
        : `获得 ${blk(baseVal)} 点护甲；已有护甲或本回合打出过技能牌时额外 +${extraVal} 甲。`
    }
    case 'shield_slam': {
      const addedBlock = blk(u ? 4 : 3)
      const totalBlock = p.block + addedBlock
      return `先获得 ${addedBlock} 点护甲，再造成 ${atk(totalBlock)} 点伤害（总护甲 ${totalBlock}）。`
    }
    case 'furnace_recycle':
      return `获得 ${blk(u ? 13 : 9)} 点护甲，消耗 1 张手牌并抽 1 牌；若为状态牌额外 +1 算力${u ? '并再抽 1 牌' : ''}。`
    case 'pulse_thorns':
      return `能力：获得 ${u ? 5 : 3} 点荆棘反伤与 ${blk(u ? 6 : 4)} 点护甲。`
    case 'orbital_aegis':
      return `${u ? '消耗、保留。' : '消耗。'}获得 ${blk(u ? 32 : 24)} 点护甲，抽 ${u ? 2 : 1} 张牌。`
    case 'trojan_inject':
      return `保留。施加 ${(u ? 7 : 5) + bioBonus} 层病毒。`
    case 'corrupt_strike':
      return `造成 ${atk(u ? 7 : 5)} 点伤害，施加 ${(u ? 5 : 3) + bioBonus} 层病毒。`
    case 'firewall_blur':
      return `获得 ${blk(u ? 7 : 5)} 点护甲，全体敌人施加 ${u ? 2 : 1} 虚弱与 ${(u ? 3 : 2) + bioBonus} 病毒。`
    case 'bouncing_worm':
      return `随机弹射 ${u ? 4 : 3} 次，每次对随机敌人施加 ${3 + bioBonus} 层病毒。`
    case 'neural_paralysis':
      return `消耗。全体敌人施加 2 层虚弱与 ${(u ? 6 : 4) + bioBonus} 层病毒，且敌方本回合力量 -${u ? 4 : 2}。`
    case 'malicious_catalyst':
      if (targetEnemy) {
        const mult = u ? 3 : 2
        return `消耗。将目标病毒从 ${targetEnemy.virus} 层变为 ${targetEnemy.virus * mult} 层（×${mult}）。`
      }
      return u ? def.upgradedDesc : def.baseDesc
    case 'kernel_detonate': {
      const addedVirus = u ? 3 + bioBonus : 0
      const previewVirus = (targetEnemy?.virus ?? 0) + addedVirus
      return `${u ? `保留。先施加 ${addedVirus} 层病毒，再` : '立即'}结算 ${previewVirus} 点穿甲病毒伤；击杀回 2 算力。`
    }
    default:
      return u ? def.upgradedDesc : def.baseDesc
  }
}

// ==================== Enemy Templates & Encounter Pools ====================

interface EnemyTemplate {
  id: string
  name: string
  role: string
  maxHp: number
  isBoss?: boolean
  isElite?: boolean
  reactiveArmor?: number
  thorns?: number
  pattern: readonly EnemyActionSpec[]
}

const ENEMY_TEMPLATES: Record<string, EnemyTemplate> = {
  // Act 1
  patrol_drone: {
    id: 'patrol_drone',
    name: '巡逻无人机',
    role: '侦察单位',
    maxHp: 38,
    pattern: [
      { kind: 'attack', label: '脉冲射击', damage: 9 },
      { kind: 'mixed', label: '自检护盾', block: 7, strengthGain: 2 },
      { kind: 'multi_attack', label: '双联扫射', damage: 5, hits: 2 },
    ],
  },
  shield_sentinel: {
    id: 'shield_sentinel',
    name: '护盾卫兵',
    role: '前排壁垒',
    maxHp: 30,
    pattern: [
      { kind: 'defend', label: '矩阵护盾', block: 9, allyBlock: 6 },
      { kind: 'attack', label: '盾击', damage: 7 },
      { kind: 'mixed', label: '防线加固', block: 8, applyWeak: 1 },
    ],
  },
  charge_cannon: {
    id: 'charge_cannon',
    name: '蓄力炮手',
    role: '后排重炮',
    maxHp: 24,
    pattern: [
      { kind: 'buff', label: '电容蓄能', strengthGain: 2 },
      { kind: 'attack', label: '高能粒子炮', damage: 13 },
      { kind: 'attack', label: '余波点射', damage: 7 },
    ],
  },
  worm_crawler: {
    id: 'worm_crawler',
    name: '蠕虫爬虫',
    role: '侵蚀单位',
    maxHp: 32,
    pattern: [
      { kind: 'mixed', label: '侵蚀撕咬', damage: 6, applyVirus: 2 },
      { kind: 'debuff', label: '信号干扰', applyWeak: 2, block: 5 },
      { kind: 'attack', label: '突袭冲撞', damage: 10 },
    ],
  },
  toxin_wasp: {
    id: 'toxin_wasp',
    name: '蚀毒微蜂',
    role: '高速蜂群',
    maxHp: 22,
    pattern: [
      { kind: 'multi_attack', label: '连刺', damage: 3, hits: 2 },
      { kind: 'mixed', label: '毒雾喷射', damage: 5, applyVulnerable: 1 },
    ],
  },
  hunter_mk2: {
    id: 'hunter_mk2',
    name: '猎杀者 MK-II',
    role: '第一幕精英',
    maxHp: 64,
    isElite: true,
    pattern: [
      { kind: 'multi_attack', label: '高速连斩', damage: 5, hits: 2 },
      { kind: 'mixed', label: '破防重劈', damage: 13, applyVulnerable: 1 },
      { kind: 'mixed', label: '超频锁定', block: 10, strengthGain: 2 },
    ],
  },
  ironclad_core: {
    id: 'ironclad_core',
    name: '铁甲主脑',
    role: '第一幕主脑 Boss',
    maxHp: 96,
    isBoss: true,
    reactiveArmor: 1,
    pattern: [
      { kind: 'mixed', label: '堡垒协议', block: 10, strengthGain: 1 },
      { kind: 'mixed', label: '重装碾压', damage: 14, applyVulnerable: 1 },
      { kind: 'multi_attack', label: '双臂重锤', damage: 7, hits: 2 },
      { kind: 'mixed', label: '铁幕冲锋', damage: 10, block: 10 },
    ],
  },

  // Act 2
  laser_turret: {
    id: 'laser_turret',
    name: '双联激光哨塔',
    role: '火力压制',
    maxHp: 44,
    pattern: [
      { kind: 'multi_attack', label: '双束激光', damage: 6, hits: 2 },
      { kind: 'attack', label: '聚焦射线', damage: 14 },
      { kind: 'mixed', label: '散热校准', block: 10, strengthGain: 1 },
    ],
  },
  matrix_mender: {
    id: 'matrix_mender',
    name: '矩阵修复体',
    role: '战术支援',
    maxHp: 38,
    pattern: [
      { kind: 'defend', label: '纳米修复', allyBlock: 8, healAllies: 7 },
      { kind: 'mixed', label: '干扰脉冲', damage: 8, addDazed: 1 },
      { kind: 'attack', label: '电弧鞭挞', damage: 11 },
    ],
  },
  jammer_unit: {
    id: 'jammer_unit',
    name: '高压干扰器',
    role: '电子战核心',
    maxHp: 68,
    pattern: [
      { kind: 'mixed', label: '噪声洪流', damage: 8, addDazed: 2, block: 10 },
      { kind: 'mixed', label: '过载电击', damage: 14, addBurn: 1 },
      { kind: 'multi_attack', label: '频段轰炸', damage: 7, hits: 2 },
    ],
  },
  overclock_assassin: {
    id: 'overclock_assassin',
    name: '超频刺客',
    role: '高速突击',
    maxHp: 46,
    pattern: [
      { kind: 'multi_attack', label: '幻影三斩', damage: 5, hits: 3 },
      { kind: 'mixed', label: '暗影充能', block: 8, strengthGain: 2 },
      { kind: 'attack', label: '背刺', damage: 15 },
    ],
  },
  darknet_puppet: {
    id: 'darknet_puppet',
    name: '暗网傀儡',
    role: '控场卫体',
    maxHp: 42,
    pattern: [
      { kind: 'mixed', label: '神经衰弱', damage: 8, applyWeak: 2 },
      { kind: 'defend', label: '加密外壳', block: 12, allyBlock: 6 },
    ],
  },
  executor_zero: {
    id: 'executor_zero',
    name: '处刑官 · 零式',
    role: '第二幕精英',
    maxHp: 94,
    isElite: true,
    pattern: [
      { kind: 'multi_attack', label: '断罪双斩', damage: 8, hits: 2 },
      { kind: 'mixed', label: '重型处决', damage: 18, applyWeak: 2 },
      { kind: 'mixed', label: '系统提权', block: 14, strengthGain: 3 },
    ],
  },
  firewall_arbiter: {
    id: 'firewall_arbiter',
    name: '防火墙仲裁者',
    role: '第二幕主脑 Boss',
    maxHp: 185,
    isBoss: true,
    pattern: [
      { kind: 'debuff', label: '协议封锁', addDazed: 2, block: 14 },
      { kind: 'mixed', label: '仲裁射线', damage: 20, applyWeak: 1 },
      { kind: 'mixed', label: '过载洪峰', damage: 8, hits: 2, addBurn: 1 },
      { kind: 'mixed', label: '权限升级', block: 16, strengthGain: 3 },
    ],
  },

  // Act 3
  void_reaper: {
    id: 'void_reaper',
    name: '虚空收割者',
    role: '深渊利刃',
    maxHp: 64,
    pattern: [
      { kind: 'multi_attack', label: '虚空裂斩', damage: 10, hits: 2 },
      { kind: 'mixed', label: '灵魂虹吸', damage: 16, applyVulnerable: 1 },
      { kind: 'mixed', label: '暗影凝聚', block: 12, strengthGain: 2 },
    ],
  },
  phase_guardian: {
    id: 'phase_guardian',
    name: '相位护卫',
    role: '荆棘防壁',
    maxHp: 56,
    thorns: 2,
    pattern: [
      { kind: 'defend', label: '相位结界', block: 14, allyBlock: 10 },
      { kind: 'mixed', label: '立场反震', damage: 12, applyWeak: 1 },
    ],
  },
  runaway_core: {
    id: 'runaway_core',
    name: '失控核心体',
    role: '高能畸变',
    maxHp: 108,
    pattern: [
      { kind: 'mixed', label: '热核喷发', damage: 18, addBurn: 1 },
      { kind: 'buff', label: '失控加速', strengthGain: 3, block: 12 },
      { kind: 'attack', label: '坍缩冲击', damage: 22 },
    ],
  },
  abyss_twin_alpha: {
    id: 'abyss_twin_alpha',
    name: '深渊双子 · Alpha',
    role: '第三幕精英',
    maxHp: 68,
    isElite: true,
    pattern: [
      { kind: 'mixed', label: '同步增幅', strengthGain: 2, allyBlock: 10 },
      { kind: 'mixed', label: '压制脉冲', damage: 14, applyWeak: 2 },
      { kind: 'attack', label: '联合审判', damage: 19 },
    ],
  },
  abyss_twin_beta: {
    id: 'abyss_twin_beta',
    name: '深渊双子 · Beta',
    role: '第三幕精英',
    maxHp: 64,
    isElite: true,
    pattern: [
      { kind: 'multi_attack', label: '三段狂袭', damage: 7, hits: 3 },
      { kind: 'mixed', label: '频谱干扰', damage: 11, addDazed: 1 },
      { kind: 'mixed', label: '高速机动', block: 14, strengthGain: 1 },
    ],
  },
  singularity_nexus: {
    id: 'singularity_nexus',
    name: '终局奇点核心',
    role: '终幕主脑 Boss',
    maxHp: 260,
    isBoss: true,
    pattern: [
      { kind: 'mixed', label: '奇点脉冲', damage: 10, hits: 2, addDazed: 1 },
      { kind: 'mixed', label: '引力井', block: 18, strengthGain: 2, applyWeak: 1 },
      { kind: 'attack', label: '虚空坍缩', damage: 24 },
      { kind: 'multi_attack', label: '矩阵过载', damage: 8, hits: 3 },
    ],
  },
}

const ACT_COMBAT_ENCOUNTERS: Record<1 | 2 | 3, readonly (readonly string[])[]> = {
  1: [['patrol_drone'], ['shield_sentinel', 'charge_cannon'], ['worm_crawler', 'toxin_wasp']],
  2: [['laser_turret', 'matrix_mender'], ['jammer_unit'], ['overclock_assassin', 'darknet_puppet']],
  3: [['void_reaper', 'phase_guardian'], ['runaway_core']],
}

const ACT_ELITE_ENCOUNTERS: Record<1 | 2 | 3, readonly string[]> = {
  1: ['hunter_mk2'],
  2: ['executor_zero'],
  3: ['abyss_twin_alpha', 'abyss_twin_beta'],
}

const ACT_BOSS_ENCOUNTERS: Record<1 | 2 | 3, readonly string[]> = {
  1: ['ironclad_core'],
  2: ['firewall_arbiter'],
  3: ['singularity_nexus'],
}

// ==================== 12-Floor Branching Planar DAG Map Generator ====================

export function generateSpireMap(rngState: number): { map: MapNode[]; nextState: number } {
  let rng = rngState
  const nodes: MapNode[] = []

  const getActForFloor = (floor: number): 1 | 2 | 3 => {
    if (floor <= 4) return 1
    if (floor <= 8) return 2
    return 3
  }

  const floorBlueprints: Record<number, MapNodeType[]> = {
    1: ['combat', 'combat', 'combat'],
    2: ['combat', 'event', 'shop'],
    3: ['elite', 'campfire', 'combat'],
    4: ['boss'],
    5: ['combat', 'event', 'shop'],
    6: ['elite', 'combat', 'event'],
    7: ['campfire', 'elite', 'campfire'],
    8: ['boss'],
    9: ['combat', 'shop', 'event'],
    10: ['elite', 'combat', 'event'],
    11: ['campfire', 'shop', 'campfire'],
    12: ['boss'],
  }

  const byFloor = new Map<number, MapNode[]>()

  for (let floor = 1; floor <= 12; floor++) {
    const act = getActForFloor(floor)
    const blueprint = floorBlueprints[floor]
    if (blueprint.length === 1) {
      const node: MapNode = {
        id: `f${floor}-boss`,
        floor,
        act,
        lane: 1,
        type: 'boss',
        nextIds: [],
        visited: false,
      }
      nodes.push(node)
      byFloor.set(floor, [node])
    } else {
      const shuf = shuffleWithRng(blueprint, rng)
      rng = shuf.nextState
      const row: MapNode[] = shuf.result.map((type, idx) => ({
        id: `f${floor}-l${idx}`,
        floor,
        act,
        lane: idx as 0 | 1 | 2,
        type,
        nextIds: [],
        visited: false,
      }))
      nodes.push(...row)
      byFloor.set(floor, row)
    }
  }

  // Connect planar DAG edges (no crossings, every node has >=1 out-edge and >=1 in-edge)
  for (let floor = 1; floor < 12; floor++) {
    const curr = byFloor.get(floor)!
    const next = byFloor.get(floor + 1)!

    if (next.length === 1) {
      // Converge into Boss
      for (const n of curr) {
        n.nextIds.push(next[0].id)
      }
    } else if (curr.length === 1) {
      // Boss fans out to all 3 lanes of next act
      for (const target of next) {
        curr[0].nextIds.push(target.id)
      }
    } else {
      // 3-lane to 3-lane planar connection:
      // Always connect straight ahead (lane i -> lane i) to guarantee full reachability & coverage,
      // plus 1-2 non-crossing diagonal branch links between adjacent lanes.
      for (let i = 0; i < 3; i++) {
        curr[i].nextIds.push(next[i].id)
      }
      // Left-middle bridge (choose one direction so edges never cross!)
      const lm = randInt(rng, 0, 1)
      rng = lm.nextState
      if (lm.value === 0) {
        curr[0].nextIds.push(next[1].id)
      } else {
        curr[1].nextIds.push(next[0].id)
      }
      // Middle-right bridge (choose one direction so edges never cross!)
      const mr = randInt(rng, 0, 1)
      rng = mr.nextState
      if (mr.value === 0) {
        curr[1].nextIds.push(next[2].id)
      } else {
        curr[2].nextIds.push(next[1].id)
      }
    }
  }

  return { map: nodes, nextState: rng }
}

export function getReachableNodeIds(run: RunState): string[] {
  if (run.phase !== 'map') return []
  if (run.floor === 0 || !run.currentNodeId) {
    return run.map.filter((n) => n.floor === 1).map((n) => n.id)
  }
  const current = run.map.find((n) => n.id === run.currentNodeId)
  return current ? [...current.nextIds] : []
}

// ==================== Run Creation ====================

function createStarterDeck(startUid: number): { deck: CardInstance[]; nextUid: number } {
  let uid = startUid
  const make = (defId: string): CardInstance => ({
    uid: `c-${uid++}`,
    defId,
    upgraded: false,
  })
  const deck: CardInstance[] = [
    make('pulse_strike'),
    make('pulse_strike'),
    make('pulse_strike'),
    make('pulse_strike'),
    make('phase_shield'),
    make('phase_shield'),
    make('phase_shield'),
    make('phase_shield'),
    make('armor_breaker'),
    make('overclock_warmup'),
  ]
  return { deck, nextUid: uid }
}

export function createNewRun(seed?: number): RunState {
  const actualSeed = (seed ?? Math.floor(Date.now() % 2147483647)) >>> 0 || 1337
  const { map, nextState } = generateSpireMap(actualSeed)
  const { deck, nextUid } = createStarterDeck(1)

  return {
    schemaVersion: CYBER_SPIRE_SCHEMA_VERSION,
    seed: actualSeed,
    rngState: nextState,
    nextUid,
    phase: 'map',
    act: 1,
    floor: 0,
    currentNodeId: null,
    hp: BASE_MAX_HP,
    maxHp: BASE_MAX_HP,
    gold: BASE_STARTING_GOLD,
    baseEnergy: BASE_ENERGY,
    baseDraw: BASE_DRAW,
    deck,
    relics: ['nano_reflow'],
    potions: ['nano_medkit'],
    shopRemovalCount: 0,
    campfireUsed: false,
    map,
    combat: null,
    reward: null,
    shop: null,
    activeEvent: null,
    stats: {
      floorsCleared: 0,
      combatsWon: 0,
      elitesDefeated: 0,
      bossesDefeated: 0,
      perfectCombats: 0,
      cardsPlayedTotal: 0,
      cardsExhaustedTotal: 0,
      maxSingleHit: 0,
    },
    lastBanner: '选择第 1 层节点，开启矩阵爬塔征程',
  }
}

export function hasRelic(run: RunState, relicId: string): boolean {
  return run.relics.includes(relicId)
}

// ==================== Combat Lifecycle ====================

function instantiateEnemy(templateId: string, uidIndex: number): EnemyState {
  const tpl = ENEMY_TEMPLATES[templateId] ?? ENEMY_TEMPLATES.patrol_drone
  return {
    uid: `e-${uidIndex}-${tpl.id}`,
    templateId: tpl.id,
    name: tpl.name,
    role: tpl.role,
    maxHp: tpl.maxHp,
    hp: tpl.maxHp,
    block: 0,
    strength: 0,
    tempStrengthLoss: 0,
    vulnerable: 0,
    weak: 0,
    virus: 0,
    thorns: tpl.thorns ?? 0,
    reactiveArmor: tpl.reactiveArmor ?? 0,
    isBoss: Boolean(tpl.isBoss),
    isElite: Boolean(tpl.isElite),
    phase2Triggered: false,
    intentIndex: 0,
    pattern: tpl.pattern,
  }
}

function appendLog(
  combat: CombatState,
  text: string,
  tone: CombatLogEntry['tone'] = 'info'
): CombatState {
  const entry: CombatLogEntry = {
    id: combat.nextLogId,
    turn: combat.turn,
    text,
    tone,
  }
  const nextLog = [...combat.log, entry].slice(-28)
  return {
    ...combat,
    log: nextLog,
    nextLogId: combat.nextLogId + 1,
  }
}

/** Draw N cards from drawPile into hand, auto-shuffling discardPile if empty */
function drawCardsInCombat(
  combat: CombatState,
  count: number,
  rngState: number
): { combat: CombatState; rngState: number; drawn: number } {
  let rng = rngState
  let drawPile = [...combat.drawPile]
  let hand = [...combat.hand]
  let discardPile = [...combat.discardPile]
  let drawn = 0

  for (let i = 0; i < count; i++) {
    if (hand.length >= MAX_HAND_SIZE) break
    if (drawPile.length === 0) {
      if (discardPile.length === 0) break
      const shuf = shuffleWithRng(discardPile, rng)
      rng = shuf.nextState
      drawPile = shuf.result.map((c) => ({ ...c, turnCostDelta: 0 }))
      discardPile = []
    }
    const card = drawPile.pop()
    if (!card) break
    hand = [...hand, card]
    drawn += 1
  }

  return {
    combat: { ...combat, drawPile, hand, discardPile },
    rngState: rng,
    drawn,
  }
}

/** Apply exhaust hook HP changes & exhausted counter safely to RunState (never revives a dead player) */
function applyExhaustResultToRun(
  run: RunState,
  exRes: { exhaustedDelta: number; playerHpLoss: number; healPlayer: number }
): RunState {
  let hp = run.hp
  if (exRes.playerHpLoss > 0) {
    hp = Math.max(0, hp - exRes.playerHpLoss)
  }
  if (hp > 0 && exRes.healPlayer > 0) {
    hp = Math.min(run.maxHp, hp + exRes.healPlayer)
  }
  return {
    ...run,
    hp,
    stats: {
      ...run.stats,
      cardsExhaustedTotal: run.stats.cardsExhaustedTotal + exRes.exhaustedDelta,
    },
  }
}

/** Exhaust a specific card instance, triggering Ash Protocol & Ember Core hooks */
function resolveExhaustHooks(
  run: RunState,
  combat: CombatState,
  card: CardInstance,
  rngState: number,
  suppressDraw = false
): {
  combat: CombatState
  rngState: number
  exhaustedDelta: number
  playerHpLoss: number
  healPlayer: number
} {
  let rng = rngState
  let playerHpLoss = 0
  let healPlayer = 0
  let nextCombat: CombatState = {
    ...combat,
    exhaustPile: [...combat.exhaustPile, { ...card, turnCostDelta: 0 }],
  }

  // Ash Protocol power hook
  if (nextCombat.player.ashProtocolBlock > 0 || nextCombat.player.ashProtocolDamage > 0) {
    const blk = nextCombat.player.ashProtocolBlock
    const dmg = nextCombat.player.ashProtocolDamage
    nextCombat = {
      ...nextCombat,
      player: {
        ...nextCombat.player,
        block: nextCombat.player.block + blk,
      },
    }
    const alive = nextCombat.enemies.filter((e) => e.hp > 0)
    if (alive.length > 0 && dmg > 0) {
      const pick = pickOne(alive, rng)
      rng = pick.nextState
      const res = applyDirectDamageToEnemy(run, nextCombat, pick.value.uid, dmg, false, rng)
      nextCombat = res.combat
      rng = res.rngState
      playerHpLoss += res.playerHpLoss
      healPlayer += res.healPlayer
    }
    nextCombat = appendLog(nextCombat, `灰烬协议触发：+${blk} 护甲，随机敌人受 ${dmg} 伤害`, 'buff')
  }

  // Ember Core relic hook (draw 1 on exhaust, max 2/turn)
  if (!suppressDraw && hasRelic(run, 'ember_core') && nextCombat.player.emberDrawsThisTurn < 2) {
    nextCombat = {
      ...nextCombat,
      player: {
        ...nextCombat.player,
        emberDrawsThisTurn: nextCombat.player.emberDrawsThisTurn + 1,
      },
    }
    const drawnRes = drawCardsInCombat(nextCombat, 1, rng)
    nextCombat = drawnRes.combat
    rng = drawnRes.rngState
  }

  return { combat: nextCombat, rngState: rng, exhaustedDelta: 1, playerHpLoss, healPlayer }
}

/** Apply damage to a single enemy (respecting block unless piercing), handling Reactive Armor, Phase 2, Venom Funnel & Vampiric Siphon */
function applyDirectDamageToEnemy(
  run: RunState,
  combat: CombatState,
  enemyUid: string,
  rawDamage: number,
  isAttackHit: boolean,
  rngState: number,
  piercing = false
): {
  combat: CombatState
  rngState: number
  killed: boolean
  hpDamageDealt: number
  healPlayer: number
  playerHpLoss: number
} {
  let rng = rngState
  const idx = combat.enemies.findIndex((e) => e.uid === enemyUid)
  if (idx === -1) {
    return {
      combat,
      rngState: rng,
      killed: false,
      hpDamageDealt: 0,
      healPlayer: 0,
      playerHpLoss: 0,
    }
  }
  const target = combat.enemies[idx]
  if (target.hp <= 0) {
    return {
      combat,
      rngState: rng,
      killed: false,
      hpDamageDealt: 0,
      healPlayer: 0,
      playerHpLoss: 0,
    }
  }

  let block = target.block
  let hpDmg = Math.max(0, rawDamage)
  if (!piercing && block > 0) {
    const absorbed = Math.min(block, hpDmg)
    block -= absorbed
    hpDmg -= absorbed
  }
  const newHp = Math.max(0, target.hp - hpDmg)
  const killed = newHp === 0 && target.hp > 0

  // Reactive Armor triggers if enemy survives an attack hit
  if (!killed && isAttackHit && target.reactiveArmor > 0) {
    block += target.reactiveArmor
  }

  let updatedEnemy: EnemyState = {
    ...target,
    hp: newHp,
    block,
  }

  const enemies = combat.enemies.map((e, i) => (i === idx ? updatedEnemy : e))
  let nextCombat: CombatState = { ...combat, enemies }
  let healPlayer = 0
  let playerHpLoss = 0

  // Enemy Thorns retaliation against player on attack hits
  if (isAttackHit && target.thorns > 0) {
    const thornRes = applyDamageToPlayer(run, nextCombat, target.thorns)
    nextCombat = thornRes.combat
    playerHpLoss = thornRes.hpLoss
    nextCombat = appendLog(nextCombat, `${target.name} 荆棘反弹 ${target.thorns} 点伤害`, 'danger')
  }

  // Final Boss Phase 2 shift at <= 50% HP: cleanse 50% virus, gain +28 block & +3 strength
  if (
    !killed &&
    updatedEnemy.templateId === 'singularity_nexus' &&
    !updatedEnemy.phase2Triggered &&
    updatedEnemy.hp <= Math.floor(updatedEnemy.maxHp / 2)
  ) {
    const cleansedVirus = Math.floor(updatedEnemy.virus * 0.5)
    updatedEnemy = {
      ...updatedEnemy,
      phase2Triggered: true,
      virus: updatedEnemy.virus - cleansedVirus,
      block: updatedEnemy.block + 28,
      strength: updatedEnemy.strength + 3,
    }
    nextCombat = {
      ...nextCombat,
      enemies: nextCombat.enemies.map((e, i) => (i === idx ? updatedEnemy : e)),
    }
    nextCombat = appendLog(
      nextCombat,
      `警告：终局奇点核心进入二阶段！${cleansedVirus > 0 ? `净化 ${cleansedVirus} 层病毒，` : ''}获得 +28 护甲与 +3 超频！`,
      'danger'
    )
  }

  const playerAliveAfterRetaliation = run.hp - playerHpLoss > 0

  if (killed) {
    nextCombat = appendLog(nextCombat, `${target.name} 已被击毁！`, 'damage')

    // Venom Funnel relic: transfer remaining virus to random surviving enemy
    if (hasRelic(run, 'venom_funnel') && target.virus > 0) {
      const survivors = nextCombat.enemies.filter((e) => e.hp > 0)
      if (survivors.length > 0) {
        const pick = pickOne(survivors, rng)
        rng = pick.nextState
        const transferAmount = target.virus
        nextCombat = {
          ...nextCombat,
          enemies: nextCombat.enemies.map((e) =>
            e.uid === pick.value.uid ? { ...e, virus: e.virus + transferAmount } : e
          ),
        }
        nextCombat = appendLog(
          nextCombat,
          `剧毒漏斗：将 ${transferAmount} 层病毒传染给 ${pick.value.name}！`,
          'virus'
        )
      }
    }

    // Vampiric Siphon relic: first kill per combat heals 5 HP and grants +1 energy (only if player is still alive!)
    if (
      playerAliveAfterRetaliation &&
      hasRelic(run, 'vampiric_siphon') &&
      !nextCombat.player.firstKillSiphonUsed
    ) {
      healPlayer = 5
      nextCombat = {
        ...nextCombat,
        player: {
          ...nextCombat.player,
          firstKillSiphonUsed: true,
          energy: nextCombat.player.energy + 1,
        },
      }
      nextCombat = appendLog(nextCombat, '虹吸模块触发：回复 5 HP 并 +1 算力！', 'buff')
    }
  }

  return {
    combat: nextCombat,
    rngState: rng,
    killed,
    hpDamageDealt: hpDmg,
    healPlayer,
    playerHpLoss,
  }
}

/** Apply damage to player (respecting block unless piercing) */
function applyDamageToPlayer(
  run: RunState,
  combat: CombatState,
  rawDamage: number,
  piercing = false
): { combat: CombatState; newRunHp: number; hpLoss: number } {
  let dmg = Math.max(0, rawDamage)
  let block = combat.player.block
  if (!piercing && block > 0) {
    const absorbed = Math.min(block, dmg)
    block -= absorbed
    dmg -= absorbed
  }
  const newRunHp = Math.max(0, run.hp - dmg)
  return {
    combat: {
      ...combat,
      player: {
        ...combat.player,
        block,
        damageTakenInCombat: combat.player.damageTakenInCombat + dmg,
      },
    },
    newRunHp,
    hpLoss: dmg,
  }
}

function applyVirusToEnemy(
  run: RunState,
  combat: CombatState,
  enemyUid: string,
  baseAmount: number,
  fromCard: boolean
): CombatState {
  const bonus = fromCard && hasRelic(run, 'bio_amplifier') ? 1 : 0
  const total = baseAmount + bonus
  return {
    ...combat,
    enemies: combat.enemies.map((e) =>
      e.uid === enemyUid && e.hp > 0 ? { ...e, virus: e.virus + total } : e
    ),
  }
}

export function startCombatEncounter(
  run: RunState,
  enemyTemplateIds: readonly string[],
  nodeType: 'combat' | 'elite' | 'boss'
): RunState {
  let rng = run.rngState
  let nextUid = run.nextUid

  const enemies = enemyTemplateIds.map((tplId, idx) => instantiateEnemy(tplId, idx + 1))

  // Build combat draw pile: separate Innate cards so they are drawn on Turn 1!
  const clonedDeck = run.deck.map((c) => ({ ...c, turnCostDelta: 0 }))
  const innateCards = clonedDeck.filter((c) => isCardInnate(c))
  const regularCards = clonedDeck.filter((c) => !isCardInnate(c))
  const shufRegular = shuffleWithRng(regularCards, rng)
  rng = shufRegular.nextState

  // Holo Prism Boss relic: add 1 Dazed into draw pile at combat start
  const drawPilePool: CardInstance[] = [...shufRegular.result]
  if (hasRelic(run, 'holo_prism')) {
    const dazed: CardInstance = { uid: `c-${nextUid++}`, defId: 'status_dazed', upgraded: false }
    const insertIdx = randInt(rng, 0, drawPilePool.length)
    rng = insertIdx.nextState
    drawPilePool.splice(insertIdx.value, 0, dazed)
  }

  // Push innate cards to the TOP (end of array, since pop() draws from end)
  const shufInnate = shuffleWithRng(innateCards, rng)
  rng = shufInnate.nextState
  const drawPile = [...drawPilePool, ...shufInnate.result]

  const maxEnergy = run.baseEnergy + (hasRelic(run, 'holo_prism') ? 1 : 0)
  const startEnergy = maxEnergy + (hasRelic(run, 'overclock_battery') ? 1 : 0)
  const startBlock = hasRelic(run, 'zero_anchor') ? 10 : 0
  const startDraw = run.baseDraw + (hasRelic(run, 'overclock_battery') ? 1 : 0)

  let combat: CombatState = {
    turn: 1,
    nodeType,
    enemies,
    player: {
      block: startBlock,
      energy: startEnergy,
      maxEnergy,
      strength: 0,
      tempStrength: 0,
      dexterity: 0,
      vulnerable: 0,
      weak: 0,
      virus: 0,
      thorns: 0,
      barricadeLevel: 0,
      overclockLoopStacks: 0,
      ashProtocolBlock: 0,
      ashProtocolDamage: 0,
      latentPlagueStacks: 0,
      doublePlayCharges: 0,
      cardsPlayedThisTurn: 0,
      attacksPlayedThisTurn: 0,
      skillsPlayedThisTurn: 0,
      shurikenCounter: 0,
      fanCounter: 0,
      tunerCounter: 0,
      emberDrawsThisTurn: 0,
      firstTwoCostUsedThisTurn: false,
      firstKillSiphonUsed: false,
      damageTakenInCombat: 0,
      swiftThrustDrawsThisTurn: 0,
      combatFocusDrawsThisTurn: 0,
      bioAmplifierBonus: hasRelic(run, 'bio_amplifier') ? 1 : 0,
    },
    drawPile,
    hand: [],
    discardPile: [],
    exhaustPile: [],
    pendingSelection: null,
    log: [],
    nextLogId: 1,
    resolved: 'ongoing',
  }

  // Venom Funnel relic: apply 4 Virus to all enemies at combat start
  if (hasRelic(run, 'venom_funnel')) {
    combat = {
      ...combat,
      enemies: combat.enemies.map((e) => ({ ...e, virus: e.virus + 4 })),
    }
    combat = appendLog(combat, '剧毒漏斗：全体敌人开局染上 4 层病毒', 'virus')
  }

  if (startBlock > 0) {
    combat = appendLog(combat, `零秒锚点：首回合获得 ${startBlock} 点护甲`, 'block')
  }

  const drawRes = drawCardsInCombat(combat, startDraw, rng)
  combat = drawRes.combat
  rng = drawRes.rngState

  combat = appendLog(
    combat,
    `第 1 回合开始 · 遭遇 ${enemies.map((e) => e.name).join(' + ')}`,
    'info'
  )

  return {
    ...run,
    rngState: rng,
    nextUid,
    phase: 'combat',
    combat,
    lastBanner: null,
  }
}

// ==================== Playing Cards & Resolving Effects ====================

function checkCombatResolution(run: RunState, combat: CombatState): RunState {
  if (run.hp <= 0) {
    return {
      ...run,
      hp: 0,
      phase: 'defeat',
      combat: { ...combat, resolved: 'defeat' },
      lastBanner: '矩阵连接中断，爬塔征程止步于此',
    }
  }

  const allDead = combat.enemies.every((e) => e.hp <= 0)
  if (!allDead) {
    return { ...run, combat }
  }

  // Combat Victory!
  let nextRun: RunState = {
    ...run,
    combat: { ...combat, resolved: 'victory' },
    stats: {
      ...run.stats,
      floorsCleared: Math.max(run.stats.floorsCleared, run.floor),
      combatsWon: run.stats.combatsWon + 1,
      elitesDefeated: run.stats.elitesDefeated + (combat.nodeType === 'elite' ? 1 : 0),
      bossesDefeated: run.stats.bossesDefeated + (combat.nodeType === 'boss' ? 1 : 0),
      perfectCombats: run.stats.perfectCombats + (combat.player.damageTakenInCombat === 0 ? 1 : 0),
    },
  }

  // Starter relic Nano Reflow: heal 6 HP after every combat
  if (hasRelic(nextRun, 'nano_reflow')) {
    nextRun = {
      ...nextRun,
      hp: Math.min(nextRun.maxHp, nextRun.hp + 6),
    }
  }

  // Final Boss victory (Floor 12) -> Run Victory!
  if (combat.nodeType === 'boss' && run.floor >= 12) {
    return {
      ...nextRun,
      phase: 'victory',
      lastBanner: '终局奇点核心已崩解！恭喜登顶深渊尖塔！',
    }
  }

  // Otherwise generate Post-Combat Rewards!
  return buildCombatRewardState(nextRun, combat.nodeType)
}

function rollCardChoices(
  run: RunState,
  count: number,
  nodeType: 'combat' | 'elite' | 'boss',
  rngState: number
): { cards: CardInstance[]; nextState: number; nextUid: number } {
  let rng = rngState
  let uid = run.nextUid
  const commons = COLLECTIBLE_CARD_IDS.filter((id) => CARD_DEFS[id].rarity === 'common')
  const uncommons = COLLECTIBLE_CARD_IDS.filter((id) => CARD_DEFS[id].rarity === 'uncommon')
  const rares = COLLECTIBLE_CARD_IDS.filter((id) => CARD_DEFS[id].rarity === 'rare')

  const rareChance = nodeType === 'boss' ? 0.85 : nodeType === 'elite' ? 0.35 : 0.14
  const uncommonChance = nodeType === 'boss' ? 1.0 : nodeType === 'elite' ? 0.82 : 0.52

  const chosenIds = new Set<string>()
  const cards: CardInstance[] = []

  for (let i = 0; i < count; i++) {
    const roll = nextRandom(rng)
    rng = roll.nextState
    let pool = commons
    if (roll.value < rareChance) pool = rares
    else if (roll.value < uncommonChance) pool = uncommons

    const available = pool.filter((id) => !chosenIds.has(id))
    const finalPool =
      available.length > 0 ? available : COLLECTIBLE_CARD_IDS.filter((id) => !chosenIds.has(id))
    const picked = pickOne(finalPool, rng)
    rng = picked.nextState
    chosenIds.add(picked.value)

    // Act 2/3 slight chance for pre-upgraded card reward
    const upgRoll = nextRandom(rng)
    rng = upgRoll.nextState
    const upgraded =
      run.act === 3 ? upgRoll.value < 0.35 : run.act === 2 ? upgRoll.value < 0.15 : false

    cards.push({
      uid: `c-${uid++}`,
      defId: picked.value,
      upgraded,
    })
  }

  return { cards, nextState: rng, nextUid: uid }
}

function pickUnownedRelics(
  owned: readonly string[],
  rarities: readonly RelicRarity[],
  count: number,
  rngState: number
): { relics: RelicDef[]; nextState: number } {
  const pool = Object.values(RELIC_DEFS).filter(
    (r) => rarities.includes(r.rarity) && !owned.includes(r.id)
  )
  const shuf = shuffleWithRng(pool, rngState)
  return {
    relics: shuf.result.slice(0, count),
    nextState: shuf.nextState,
  }
}

function buildCombatRewardState(run: RunState, nodeType: 'combat' | 'elite' | 'boss'): RunState {
  let rng = run.rngState
  const baseGoldRange: [number, number] =
    nodeType === 'boss' ? [75, 95] : nodeType === 'elite' ? [40, 56] : [18, 30]
  const gRoll = randInt(rng, baseGoldRange[0], baseGoldRange[1])
  rng = gRoll.nextState
  const gold = hasRelic(run, 'lucky_chip') ? Math.round(gRoll.value * 1.35) : gRoll.value

  const cardsRes = rollCardChoices(run, 3, nodeType, rng)
  rng = cardsRes.nextState

  let relicOffer: RelicDef | null = null
  let bossRelicChoices: RelicDef[] = []

  if (nodeType === 'elite') {
    const rRes = pickUnownedRelics(run.relics, ['common', 'uncommon', 'rare'], 1, rng)
    rng = rRes.nextState
    relicOffer = rRes.relics[0] ?? null
  } else if (nodeType === 'boss') {
    const brRes = pickUnownedRelics(run.relics, ['boss'], 3, rng)
    rng = brRes.nextState
    bossRelicChoices = brRes.relics
  }

  let potionOffer: PotionId | null = null
  const pChance = nodeType === 'boss' ? 0.75 : nodeType === 'elite' ? 0.6 : 0.35
  const pRoll = nextRandom(rng)
  rng = pRoll.nextState
  if (pRoll.value < pChance) {
    const pPick = pickOne(ALL_POTION_IDS, rng)
    rng = pPick.nextState
    potionOffer = pPick.value
  }

  // Boss act transition full heal 50% of missing HP
  let hpAfter = run.hp
  if (nodeType === 'boss') {
    hpAfter = Math.min(run.maxHp, hpAfter + Math.ceil((run.maxHp - hpAfter) * 0.6))
  }

  const reward: RewardState = {
    gold,
    goldClaimed: false,
    cardChoices: cardsRes.cards,
    cardResolved: false,
    skipGoldBonus: SKIP_CARD_GOLD_BONUS,
    relicOffer,
    relicClaimed: relicOffer === null,
    bossRelicChoices,
    bossRelicResolved: bossRelicChoices.length === 0,
    potionOffer,
    potionClaimed: potionOffer === null,
  }

  return {
    ...run,
    hp: hpAfter,
    rngState: rng,
    nextUid: cardsRes.nextUid,
    phase: 'reward',
    reward,
    lastBanner:
      nodeType === 'boss'
        ? '幕末主脑已击败！领取 Boss 遗物与高阶战利品'
        : nodeType === 'elite'
          ? '精英歼灭！获得遗物与高阶卡牌奖励'
          : '战斗胜利！挑选构筑卡牌或跳过换取金币',
  }
}

/** Resolve single execution of a card's core effect */
function executeCardEffectOnce(
  run: RunState,
  combat: CombatState,
  card: CardInstance,
  targetEnemyUid: string | null,
  rngState: number
): {
  run: RunState
  combat: CombatState
  rngState: number
  pendingSelection: PendingSelection | null
} {
  let rng = rngState
  let nextRun = run
  let nextCombat = combat
  const def = getCardDef(card.defId)
  const u = card.upgraded
  let pendingSelection: PendingSelection | null = null

  const resolveEnemyUid = (): string | null => {
    if (targetEnemyUid) {
      const found = nextCombat.enemies.find((e) => e.uid === targetEnemyUid && e.hp > 0)
      if (found) return found.uid
    }
    const firstAlive = nextCombat.enemies.find((e) => e.hp > 0)
    return firstAlive ? firstAlive.uid : null
  }

  const dealHit = (enemyUid: string, baseDmg: number, hits = 1) => {
    for (let h = 0; h < hits; h++) {
      if (nextRun.hp <= 0) break
      const target = nextCombat.enemies.find((e) => e.uid === enemyUid && e.hp > 0)
      if (!target) break
      const dmg = calculateAttackDamage(
        baseDmg,
        nextCombat.player.strength,
        nextCombat.player.weak,
        target.vulnerable
      )
      const res = applyDirectDamageToEnemy(nextRun, nextCombat, enemyUid, dmg, true, rng)
      nextCombat = res.combat
      rng = res.rngState
      if (res.playerHpLoss > 0) {
        nextRun = { ...nextRun, hp: Math.max(0, nextRun.hp - res.playerHpLoss) }
      }
      if (nextRun.hp <= 0) {
        nextRun = { ...nextRun, hp: 0 }
        break
      }
      if (res.healPlayer > 0) {
        nextRun = { ...nextRun, hp: Math.min(nextRun.maxHp, nextRun.hp + res.healPlayer) }
      }
      if (dmg > nextRun.stats.maxSingleHit) {
        nextRun = { ...nextRun, stats: { ...nextRun.stats, maxSingleHit: dmg } }
      }
    }
  }

  const gainBlock = (baseBlock: number) => {
    const gained = calculateCardBlock(baseBlock, nextCombat.player.dexterity)
    nextCombat = {
      ...nextCombat,
      player: { ...nextCombat.player, block: nextCombat.player.block + gained },
    }
    return gained
  }

  const drawN = (n: number) => {
    const res = drawCardsInCombat(nextCombat, n, rng)
    nextCombat = res.combat
    rng = res.rngState
  }

  switch (def.id) {
    case 'pulse_strike': {
      const eid = resolveEnemyUid()
      if (eid) dealHit(eid, u ? 9 : 6, 1)
      break
    }
    case 'phase_shield': {
      gainBlock(u ? 8 : 5)
      break
    }
    case 'armor_breaker': {
      const eid = resolveEnemyUid()
      if (eid) {
        dealHit(eid, u ? 10 : 8, 1)
        const vulnAmt = u ? 3 : 2
        nextCombat = {
          ...nextCombat,
          enemies: nextCombat.enemies.map((e) =>
            e.uid === eid && e.hp > 0 ? { ...e, vulnerable: e.vulnerable + vulnAmt } : e
          ),
        }
      }
      break
    }
    case 'overclock_warmup': {
      gainBlock(u ? 4 : 2)
      drawN(1)
      break
    }
    case 'swift_thrust': {
      const eid = resolveEnemyUid()
      if (eid) dealHit(eid, u ? 6 : 4, 1)
      if (nextRun.hp <= 0) break
      // Note: cardsPlayedThisTurn already includes this card; cap combo draw at 3/turn to prevent 0-cost infinite loops
      const priorPlayed = nextCombat.player.cardsPlayedThisTurn - 1
      const drawsUsed = nextCombat.player.swiftThrustDrawsThisTurn ?? 0
      if (priorPlayed >= (u ? 2 : 3) && drawsUsed < 3) {
        nextCombat = {
          ...nextCombat,
          player: {
            ...nextCombat.player,
            swiftThrustDrawsThisTurn: drawsUsed + 1,
          },
        }
        drawN(1)
      }
      break
    }
    case 'pulse_burst': {
      const eid = resolveEnemyUid()
      if (eid) dealHit(eid, 3, u ? 4 : 3)
      break
    }
    case 'tactical_slide': {
      gainBlock(u ? 9 : 6)
      drawN(2)
      break
    }
    case 'combat_focus': {
      const tempGain = u ? 4 : 2
      const drawAfter = 2
      const focusDrawsUsed = nextCombat.player.combatFocusDrawsThisTurn ?? 0
      if (nextCombat.hand.length === 0) {
        nextCombat = {
          ...nextCombat,
          player: {
            ...nextCombat.player,
            strength: nextCombat.player.strength + tempGain,
            tempStrength: nextCombat.player.tempStrength + tempGain,
            combatFocusDrawsThisTurn: focusDrawsUsed < 3 ? focusDrawsUsed + 1 : focusDrawsUsed,
          },
        }
        if (focusDrawsUsed < 3) {
          drawN(drawAfter)
        }
      } else if (nextCombat.hand.length === 1) {
        const discarded = nextCombat.hand[0]
        nextCombat = {
          ...nextCombat,
          hand: [],
          discardPile: [...nextCombat.discardPile, { ...discarded, turnCostDelta: 0 }],
          player: {
            ...nextCombat.player,
            strength: nextCombat.player.strength + tempGain,
            tempStrength: nextCombat.player.tempStrength + tempGain,
            combatFocusDrawsThisTurn: focusDrawsUsed < 3 ? focusDrawsUsed + 1 : focusDrawsUsed,
          },
        }
        if (focusDrawsUsed < 3) {
          drawN(drawAfter)
        }
      } else {
        pendingSelection = {
          kind: 'discard_hand',
          sourceCardUid: card.uid,
          sourceDefId: def.id,
          sourceUpgraded: u,
          tempStrengthGain: tempGain,
          drawAfter,
        }
      }
      break
    }
    case 'echo_blade': {
      const eid = resolveEnemyUid()
      if (eid) {
        const prior = Math.max(0, nextCombat.player.cardsPlayedThisTurn - 1)
        const base = (u ? 6 : 5) + prior * (u ? 6 : 4)
        dealHit(eid, base, 1)
      }
      break
    }
    case 'overclock_loop': {
      nextCombat = {
        ...nextCombat,
        player: {
          ...nextCombat.player,
          overclockLoopStacks: nextCombat.player.overclockLoopStacks + 1,
        },
      }
      nextCombat = appendLog(nextCombat, '能力激活：超频回路（每 4 张牌 +1 能 +1 抽）', 'buff')
      break
    }
    case 'neural_surge': {
      const gain = u ? 3 : 2
      nextCombat = {
        ...nextCombat,
        player: { ...nextCombat.player, strength: nextCombat.player.strength + gain },
      }
      nextCombat = appendLog(nextCombat, `神经增压：永久获得 +${gain} 超频`, 'buff')
      break
    }
    case 'blade_storm': {
      const hits = u ? 3 : 2
      for (const e of [...nextCombat.enemies]) {
        if (nextRun.hp <= 0) break
        if (e.hp > 0) dealHit(e.uid, 5, hits)
      }
      break
    }
    case 'max_compute': {
      const eGain = u ? 2 : 1
      nextCombat = {
        ...nextCombat,
        player: { ...nextCombat.player, energy: nextCombat.player.energy + eGain },
      }
      drawN(2)
      break
    }
    case 'hyper_execution': {
      const eid = resolveEnemyUid()
      if (eid) {
        const targetBefore = nextCombat.enemies.find((e) => e.uid === eid)
        const wasVuln = Boolean(targetBefore && targetBefore.vulnerable > 0)
        dealHit(eid, u ? 5 : 4, 4)
        if (nextRun.hp > 0 && wasVuln) {
          const refund = u ? 2 : 1
          nextCombat = {
            ...nextCombat,
            player: { ...nextCombat.player, energy: nextCombat.player.energy + refund },
          }
          nextCombat = appendLog(nextCombat, `超频处决：命中易伤目标，回复 ${refund} 算力`, 'buff')
        }
      }
      break
    }
    case 'iron_bastion': {
      const base = u ? 11 : 8
      // skillsPlayedThisTurn already includes this card; check prior skills or existing block
      const priorSkillsPlayed = Math.max(0, nextCombat.player.skillsPlayedThisTurn - 1)
      const bonus = nextCombat.player.block > 0 || priorSkillsPlayed > 0 ? (u ? 5 : 4) : 0
      gainBlock(base + bonus)
      break
    }
    case 'shield_slam': {
      gainBlock(u ? 4 : 3)
      const eid = resolveEnemyUid()
      if (eid) {
        dealHit(eid, nextCombat.player.block, 1)
      }
      break
    }
    case 'furnace_recycle': {
      gainBlock(u ? 13 : 9)
      const bonusDrawOnStatus = u ? 1 : 0
      if (nextCombat.hand.length === 1) {
        const chosen = nextCombat.hand[0]
        nextCombat = { ...nextCombat, hand: [] }
        const exRes = resolveExhaustHooks(nextRun, nextCombat, chosen, rng)
        nextCombat = exRes.combat
        rng = exRes.rngState
        nextRun = applyExhaustResultToRun(nextRun, exRes)
        if (nextRun.hp > 0 && !nextCombat.enemies.every((e) => e.hp <= 0)) {
          drawN(1)
          if (getCardDef(chosen.defId).type === 'status') {
            nextCombat = {
              ...nextCombat,
              player: { ...nextCombat.player, energy: nextCombat.player.energy + 1 },
            }
            if (bonusDrawOnStatus > 0) {
              drawN(bonusDrawOnStatus)
            }
            nextCombat = appendLog(
              nextCombat,
              `熔炉回收销毁状态牌「${getCardDef(chosen.defId).name}」，化废为宝！`,
              'buff'
            )
          }
        }
      } else if (nextCombat.hand.length > 1) {
        pendingSelection = {
          kind: 'exhaust_hand',
          sourceCardUid: card.uid,
          sourceDefId: def.id,
          sourceUpgraded: u,
          baseDrawOnExhaust: 1,
          bonusDrawOnStatus,
          bonusEnergyOnStatus: 1,
        }
      }
      break
    }
    case 'pulse_thorns': {
      const tGain = u ? 5 : 3
      gainBlock(u ? 6 : 4)
      nextCombat = {
        ...nextCombat,
        player: { ...nextCombat.player, thorns: nextCombat.player.thorns + tGain },
      }
      nextCombat = appendLog(nextCombat, `脉冲荆棘：获得 +${tGain} 荆棘反伤`, 'buff')
      break
    }
    case 'stabilize_frame': {
      const gain = u ? 3 : 2
      nextCombat = {
        ...nextCombat,
        player: { ...nextCombat.player, dexterity: nextCombat.player.dexterity + gain },
      }
      nextCombat = appendLog(nextCombat, `稳态矩阵：永久获得 +${gain} 稳态`, 'buff')
      break
    }
    case 'armor_double': {
      nextCombat = {
        ...nextCombat,
        player: { ...nextCombat.player, block: nextCombat.player.block * 2 },
      }
      nextCombat = appendLog(
        nextCombat,
        `装甲倍增：当前护甲翻倍至 ${nextCombat.player.block}！`,
        'block'
      )
      break
    }
    case 'phase_barricade': {
      const nextLv: 1 | 2 = u ? 2 : 1
      nextCombat = {
        ...nextCombat,
        player: {
          ...nextCombat.player,
          barricadeLevel: Math.max(nextCombat.player.barricadeLevel, nextLv) as 0 | 1 | 2,
        },
      }
      nextCombat = appendLog(
        nextCombat,
        nextLv === 2 ? '相位壁垒+：护甲跨回合无限保留！' : '相位壁垒：护甲跨回合保留（上限 40）',
        'block'
      )
      break
    }
    case 'ash_protocol': {
      nextCombat = {
        ...nextCombat,
        player: {
          ...nextCombat.player,
          ashProtocolBlock: nextCombat.player.ashProtocolBlock + (u ? 6 : 4),
          ashProtocolDamage: nextCombat.player.ashProtocolDamage + (u ? 8 : 5),
        },
      }
      nextCombat = appendLog(nextCombat, '能力激活：灰烬协议', 'buff')
      break
    }
    case 'orbital_aegis': {
      gainBlock(u ? 32 : 24)
      drawN(u ? 2 : 1)
      break
    }
    case 'trojan_inject': {
      const eid = resolveEnemyUid()
      if (eid) {
        nextCombat = applyVirusToEnemy(nextRun, nextCombat, eid, u ? 7 : 5, true)
      }
      break
    }
    case 'corrupt_strike': {
      const eid = resolveEnemyUid()
      if (eid) {
        dealHit(eid, u ? 7 : 5, 1)
        nextCombat = applyVirusToEnemy(nextRun, nextCombat, eid, u ? 5 : 3, true)
      }
      break
    }
    case 'firewall_blur': {
      gainBlock(u ? 7 : 5)
      const wk = u ? 2 : 1
      const vr = u ? 3 : 2
      for (const e of nextCombat.enemies) {
        if (e.hp > 0) {
          nextCombat = applyVirusToEnemy(nextRun, nextCombat, e.uid, vr, true)
        }
      }
      nextCombat = {
        ...nextCombat,
        enemies: nextCombat.enemies.map((e) => (e.hp > 0 ? { ...e, weak: e.weak + wk } : e)),
      }
      break
    }
    case 'bouncing_worm': {
      const bounces = u ? 4 : 3
      for (let b = 0; b < bounces; b++) {
        const alive = nextCombat.enemies.filter((e) => e.hp > 0)
        if (alive.length === 0) break
        const pick = pickOne(alive, rng)
        rng = pick.nextState
        nextCombat = applyVirusToEnemy(nextRun, nextCombat, pick.value.uid, 3, true)
      }
      break
    }
    case 'neural_paralysis': {
      const strDrop = u ? 4 : 2
      const vr = u ? 6 : 4
      for (const e of nextCombat.enemies) {
        if (e.hp > 0) {
          nextCombat = applyVirusToEnemy(nextRun, nextCombat, e.uid, vr, true)
        }
      }
      nextCombat = {
        ...nextCombat,
        enemies: nextCombat.enemies.map((e) =>
          e.hp > 0
            ? {
                ...e,
                weak: e.weak + 2,
                strength: e.strength - strDrop,
                tempStrengthLoss: e.tempStrengthLoss + strDrop,
              }
            : e
        ),
      }
      nextCombat = appendLog(
        nextCombat,
        `神经麻痹：全体敌人 2 层虚弱且本回合力量 -${strDrop}`,
        'virus'
      )
      break
    }
    case 'latent_plague': {
      const stacks = u ? 3 : 2
      nextCombat = {
        ...nextCombat,
        player: {
          ...nextCombat.player,
          latentPlagueStacks: nextCombat.player.latentPlagueStacks + stacks,
        },
      }
      nextCombat = appendLog(nextCombat, `潜伏瘟疫：每回合开始全体 +${stacks} 层病毒`, 'virus')
      break
    }
    case 'malicious_catalyst': {
      const eid = resolveEnemyUid()
      if (eid) {
        const mult = u ? 3 : 2
        nextCombat = {
          ...nextCombat,
          enemies: nextCombat.enemies.map((e) =>
            e.uid === eid && e.hp > 0 ? { ...e, virus: e.virus * mult } : e
          ),
        }
        const after = nextCombat.enemies.find((e) => e.uid === eid)
        if (after) {
          nextCombat = appendLog(
            nextCombat,
            `恶意催化${u ? '+' : ''}：${after.name} 病毒暴增至 ${after.virus} 层！`,
            'virus'
          )
        }
      }
      break
    }
    case 'kernel_detonate': {
      const eid = resolveEnemyUid()
      if (eid) {
        if (u) {
          nextCombat = applyVirusToEnemy(nextRun, nextCombat, eid, 3, true)
        }
        const target = nextCombat.enemies.find((e) => e.uid === eid && e.hp > 0)
        if (target && target.virus > 0) {
          const vDmg = target.virus
          const res = applyDirectDamageToEnemy(nextRun, nextCombat, eid, vDmg, false, rng, true)
          nextCombat = res.combat
          rng = res.rngState
          if (nextRun.hp > 0 && res.healPlayer > 0) {
            nextRun = { ...nextRun, hp: Math.min(nextRun.maxHp, nextRun.hp + res.healPlayer) }
          }
          if (vDmg > nextRun.stats.maxSingleHit) {
            nextRun = { ...nextRun, stats: { ...nextRun.stats, maxSingleHit: vDmg } }
          }
          if (res.killed) {
            nextCombat = {
              ...nextCombat,
              player: { ...nextCombat.player, energy: nextCombat.player.energy + 2 },
            }
            nextCombat = appendLog(
              nextCombat,
              `内核引爆击杀！穿甲 ${vDmg} 伤并回复 2 算力！`,
              'virus'
            )
          } else {
            nextCombat = appendLog(nextCombat, `内核引爆：造成 ${vDmg} 点穿甲病毒伤害`, 'virus')
          }
        }
      }
      break
    }
    case 'holo_mirror': {
      nextCombat = {
        ...nextCombat,
        player: {
          ...nextCombat.player,
          doublePlayCharges: nextCombat.player.doublePlayCharges + 1,
        },
      }
      nextCombat = appendLog(nextCombat, '全息镜像就绪：下一张攻击或技能牌将双发！', 'buff')
      break
    }
    case 'precision_seek': {
      if (nextCombat.drawPile.length === 1) {
        const picked = nextCombat.drawPile[0]
        if (nextCombat.hand.length < MAX_HAND_SIZE) {
          const moved: CardInstance = u
            ? { ...picked, turnCostDelta: (picked.turnCostDelta ?? 0) - 1 }
            : picked
          nextCombat = {
            ...nextCombat,
            drawPile: [],
            hand: [...nextCombat.hand, moved],
          }
          nextCombat = appendLog(
            nextCombat,
            `精密检索：将「${getCardDef(picked.defId).name}」置入手牌`,
            'buff'
          )
        } else {
          nextCombat = {
            ...nextCombat,
            drawPile: [],
            discardPile: [...nextCombat.discardPile, { ...picked, turnCostDelta: 0 }],
          }
          nextCombat = appendLog(
            nextCombat,
            `手牌已满，检索卡牌「${getCardDef(picked.defId).name}」已置入弃牌堆`,
            'info'
          )
        }
      } else if (nextCombat.drawPile.length > 1) {
        pendingSelection = {
          kind: 'seek_draw',
          sourceCardUid: card.uid,
          sourceDefId: def.id,
          sourceUpgraded: u,
          reduceCostBy: u ? 1 : 0,
        }
      }
      break
    }
    case 'compute_overload': {
      const hpCost = u ? 2 : 3
      const nextHp = Math.max(1, nextRun.hp - hpCost)
      const actualLoss = Math.max(0, nextRun.hp - nextHp)
      nextRun = { ...nextRun, hp: nextHp }
      nextCombat = {
        ...nextCombat,
        player: {
          ...nextCombat.player,
          energy: nextCombat.player.energy + 2,
          damageTakenInCombat: nextCombat.player.damageTakenInCombat + actualLoss,
        },
      }
      drawN(u ? 3 : 2)
      const burn: CardInstance = {
        uid: `c-${nextRun.nextUid}`,
        defId: 'status_burn',
        upgraded: false,
      }
      nextRun = { ...nextRun, nextUid: nextRun.nextUid + 1 }
      nextCombat = {
        ...nextCombat,
        discardPile: [...nextCombat.discardPile, burn],
      }
      nextCombat = appendLog(
        nextCombat,
        `算力过载：-${actualLoss} HP，+2 算力并塞入 1 张过载`,
        'buff'
      )
      break
    }
  }

  return { run: nextRun, combat: nextCombat, rngState: rng, pendingSelection }
}

function hasValidPendingCandidates(combat: CombatState, sel: PendingSelection): boolean {
  if (sel.kind === 'seek_draw') return combat.drawPile.length > 0
  return combat.hand.length > 0
}

/** Complete card placement (power/exhaust/discard) and post-play hooks once all executions & selections finish */
function finalizePlayedCard(
  run: RunState,
  combat: CombatState,
  cleanCard: CardInstance,
  rngState: number
): { run: RunState; combat: CombatState; rngState: number } {
  let nextRun = run
  let nextCombat = combat
  let rng = rngState
  const def = getCardDef(cleanCard.defId)

  // Card destination: Power disappears into play, Exhaust goes to exhaustPile, else discardPile
  if (def.type === 'power') {
    // Powers stay active in combat and do not return to discard
  } else if (isCardExhaust(cleanCard)) {
    const exRes = resolveExhaustHooks(nextRun, nextCombat, cleanCard, rng)
    nextCombat = exRes.combat
    rng = exRes.rngState
    nextRun = applyExhaustResultToRun(nextRun, exRes)
  } else {
    nextCombat = {
      ...nextCombat,
      discardPile: [...nextCombat.discardPile, cleanCard],
    }
  }

  if (nextRun.hp <= 0 || nextCombat.enemies.every((e) => e.hp <= 0)) {
    return { run: nextRun, combat: nextCombat, rngState: rng }
  }

  // Post-play hooks: Overclock Loop (every 4 cards)
  if (
    nextCombat.player.overclockLoopStacks > 0 &&
    nextCombat.player.cardsPlayedThisTurn % 4 === 0
  ) {
    const stacks = nextCombat.player.overclockLoopStacks
    nextCombat = {
      ...nextCombat,
      player: { ...nextCombat.player, energy: nextCombat.player.energy + stacks },
    }
    const drawRes = drawCardsInCombat(nextCombat, stacks, rng)
    nextCombat = drawRes.combat
    rng = drawRes.rngState
    nextCombat = appendLog(
      nextCombat,
      `超频回路触发：回复 ${stacks} 算力并抽 ${stacks} 张牌！`,
      'buff'
    )
  }

  // Shuriken Chip & Fan Shield relics (every 3 attacks in a single turn)
  if (def.type === 'attack') {
    if (hasRelic(nextRun, 'shuriken_chip')) {
      const nextCount = nextCombat.player.shurikenCounter + 1
      if (nextCount >= 3) {
        nextCombat = {
          ...nextCombat,
          player: {
            ...nextCombat.player,
            shurikenCounter: 0,
            strength: nextCombat.player.strength + 1,
          },
        }
        nextCombat = appendLog(nextCombat, '手里剑芯片触发：本战永久 +1 超频！', 'buff')
      } else {
        nextCombat = {
          ...nextCombat,
          player: { ...nextCombat.player, shurikenCounter: nextCount },
        }
      }
    }
    if (hasRelic(nextRun, 'fan_shield')) {
      const nextCount = nextCombat.player.fanCounter + 1
      if (nextCount >= 3) {
        nextCombat = {
          ...nextCombat,
          player: {
            ...nextCombat.player,
            fanCounter: 0,
            block: nextCombat.player.block + 4,
          },
        }
        nextCombat = appendLog(nextCombat, '折扇护盾触发：获得 4 点护甲！', 'block')
      } else {
        nextCombat = {
          ...nextCombat,
          player: { ...nextCombat.player, fanCounter: nextCount },
        }
      }
    }
  }

  // Neural Tuner relic (every 6 skills -> 5 piercing damage to all enemies)
  if (def.type === 'skill' && hasRelic(nextRun, 'neural_tuner')) {
    const nextCount = nextCombat.player.tunerCounter + 1
    if (nextCount >= 6) {
      nextCombat = {
        ...nextCombat,
        player: { ...nextCombat.player, tunerCounter: 0 },
      }
      for (const e of [...nextCombat.enemies]) {
        if (nextRun.hp <= 0) break
        if (e.hp > 0) {
          const res = applyDirectDamageToEnemy(nextRun, nextCombat, e.uid, 5, false, rng, true)
          nextCombat = res.combat
          rng = res.rngState
          if (nextRun.hp > 0 && res.healPlayer > 0) {
            nextRun = { ...nextRun, hp: Math.min(nextRun.maxHp, nextRun.hp + res.healPlayer) }
          }
        }
      }
      nextCombat = appendLog(nextCombat, '神经调谐器触发：全体敌人受 5 点穿透伤害！', 'damage')
    } else {
      nextCombat = {
        ...nextCombat,
        player: { ...nextCombat.player, tunerCounter: nextCount },
      }
    }
  }

  return { run: nextRun, combat: nextCombat, rngState: rng }
}

export function playCard(
  run: RunState,
  cardUid: string,
  targetEnemyUid: string | null = null
): RunState {
  if (run.phase !== 'combat' || !run.combat) return run
  const combat = run.combat
  if (combat.resolved !== 'ongoing' || combat.pendingSelection !== null) return run

  const cardIdx = combat.hand.findIndex((c) => c.uid === cardUid)
  if (cardIdx === -1) return run
  const card = combat.hand[cardIdx]
  if (!isCardPlayable(card, combat)) return run

  const def = getCardDef(card.defId)
  const cost = getEffectiveCardCost(card)
  let rng = run.rngState

  // Determine how many times this card executes (Holo Mirror / Dual Coprocessor)
  let executions = 1
  let nextDoubleCharges = combat.player.doublePlayCharges
  let nextFirstTwoCostUsed = combat.player.firstTwoCostUsedThisTurn

  if ((def.type === 'attack' || def.type === 'skill') && nextDoubleCharges > 0) {
    executions += 1
    nextDoubleCharges -= 1
  }
  if (
    hasRelic(run, 'dual_coprocessor') &&
    !nextFirstTwoCostUsed &&
    isDualCoprocessorEligible(card)
  ) {
    executions += 1
    nextFirstTwoCostUsed = true
  }

  // Remove card from hand & deduct energy
  const remainingHand = combat.hand.filter((_, i) => i !== cardIdx)
  const cardsPlayedThisTurn = combat.player.cardsPlayedThisTurn + 1
  const attacksPlayedThisTurn =
    combat.player.attacksPlayedThisTurn + (def.type === 'attack' ? 1 : 0)
  const skillsPlayedThisTurn = combat.player.skillsPlayedThisTurn + (def.type === 'skill' ? 1 : 0)

  let nextCombat: CombatState = {
    ...combat,
    hand: remainingHand,
    player: {
      ...combat.player,
      energy: combat.player.energy - cost,
      doublePlayCharges: nextDoubleCharges,
      firstTwoCostUsedThisTurn: nextFirstTwoCostUsed,
      cardsPlayedThisTurn,
      attacksPlayedThisTurn,
      skillsPlayedThisTurn,
    },
  }
  let nextRun: RunState = {
    ...run,
    stats: {
      ...run.stats,
      cardsPlayedTotal: run.stats.cardsPlayedTotal + 1,
    },
  }

  const cleanCard: CardInstance = { ...card, turnCostDelta: 0 }

  // Execute card effect (1 or more times)
  let pendingSelection: PendingSelection | null = null
  for (let ex = 0; ex < executions; ex++) {
    if (nextRun.hp <= 0 || nextCombat.enemies.every((e) => e.hp <= 0)) break
    const res = executeCardEffectOnce(nextRun, nextCombat, card, targetEnemyUid, rng)
    nextRun = res.run
    nextCombat = res.combat
    rng = res.rngState
    if (res.pendingSelection) {
      if (hasValidPendingCandidates(nextCombat, res.pendingSelection)) {
        pendingSelection = {
          ...res.pendingSelection,
          remainingExecutions: executions - 1 - ex,
          targetEnemyUid,
          sourceCard: cleanCard,
          postPlayPending: true,
        }
        break
      }
    }
  }

  // If a valid selection is pending and combat is still ongoing, suspend BEFORE post-play draw hooks
  // so Ember Core / Overclock Loop cannot drain drawPile out from under seek_draw!
  if (
    pendingSelection &&
    nextRun.hp > 0 &&
    !nextCombat.enemies.every((e) => e.hp <= 0) &&
    hasValidPendingCandidates(nextCombat, pendingSelection)
  ) {
    nextCombat = { ...nextCombat, pendingSelection }
    nextRun = { ...nextRun, rngState: rng }
    return checkCombatResolution(nextRun, nextCombat)
  }

  // Otherwise finalize card placement and post-play hooks immediately
  const fin = finalizePlayedCard(nextRun, nextCombat, cleanCard, rng)
  nextRun = { ...fin.run, rngState: fin.rngState }
  nextCombat = { ...fin.combat, pendingSelection: null }
  return checkCombatResolution(nextRun, nextCombat)
}

/** Resolve pending hand/draw selection (Furnace Recycle, Combat Focus, Precision Seek) */
export function resolvePendingCardSelection(run: RunState, chosenCardUid: string): RunState {
  if (run.phase !== 'combat' || !run.combat) return run
  const combat = run.combat
  const sel = combat.pendingSelection
  if (!sel) return run
  let rng = run.rngState
  let nextRun = run
  let nextCombat: CombatState = { ...combat, pendingSelection: null }

  // Defensive safeguard: if candidate pool is already empty, clear pendingSelection cleanly and finalize
  if (!hasValidPendingCandidates(nextCombat, sel)) {
    if (sel.postPlayPending && sel.sourceCard) {
      const fin = finalizePlayedCard(nextRun, nextCombat, sel.sourceCard, rng)
      nextRun = fin.run
      nextCombat = fin.combat
      rng = fin.rngState
    }
    return checkCombatResolution({ ...nextRun, rngState: rng }, nextCombat)
  }

  if (sel.kind === 'exhaust_hand') {
    const idx = nextCombat.hand.findIndex((c) => c.uid === chosenCardUid)
    if (idx === -1) return run
    const chosen = nextCombat.hand[idx]
    nextCombat = {
      ...nextCombat,
      hand: nextCombat.hand.filter((_, i) => i !== idx),
    }
    const exRes = resolveExhaustHooks(nextRun, nextCombat, chosen, rng)
    nextCombat = exRes.combat
    rng = exRes.rngState
    nextRun = applyExhaustResultToRun(nextRun, exRes)
    if (nextRun.hp > 0 && !nextCombat.enemies.every((e) => e.hp <= 0)) {
      if (sel.baseDrawOnExhaust) {
        const baseDraw = drawCardsInCombat(nextCombat, sel.baseDrawOnExhaust, rng)
        nextCombat = baseDraw.combat
        rng = baseDraw.rngState
      }
      if (getCardDef(chosen.defId).type === 'status') {
        if (sel.bonusEnergyOnStatus) {
          nextCombat = {
            ...nextCombat,
            player: {
              ...nextCombat.player,
              energy: nextCombat.player.energy + sel.bonusEnergyOnStatus,
            },
          }
        }
        if (sel.bonusDrawOnStatus) {
          const dRes = drawCardsInCombat(nextCombat, sel.bonusDrawOnStatus, rng)
          nextCombat = dRes.combat
          rng = dRes.rngState
        }
        nextCombat = appendLog(
          nextCombat,
          `熔炉回收销毁状态牌「${getCardDef(chosen.defId).name}」，化废为宝！`,
          'buff'
        )
      }
    }
  } else if (sel.kind === 'discard_hand') {
    const idx = nextCombat.hand.findIndex((c) => c.uid === chosenCardUid)
    if (idx === -1) return run
    const chosen = nextCombat.hand[idx]
    const tempGain = sel.tempStrengthGain ?? 0
    const isCombatFocus = sel.sourceDefId === 'combat_focus'
    const focusDrawsUsed = nextCombat.player.combatFocusDrawsThisTurn ?? 0
    const canDraw = !isCombatFocus || focusDrawsUsed < 3
    nextCombat = {
      ...nextCombat,
      hand: nextCombat.hand.filter((_, i) => i !== idx),
      discardPile: [...nextCombat.discardPile, { ...chosen, turnCostDelta: 0 }],
      player: {
        ...nextCombat.player,
        strength: nextCombat.player.strength + tempGain,
        tempStrength: nextCombat.player.tempStrength + tempGain,
        combatFocusDrawsThisTurn:
          isCombatFocus && canDraw
            ? focusDrawsUsed + 1
            : nextCombat.player.combatFocusDrawsThisTurn,
      },
    }
    if (sel.drawAfter && canDraw) {
      const dRes = drawCardsInCombat(nextCombat, sel.drawAfter, rng)
      nextCombat = dRes.combat
      rng = dRes.rngState
    }
  } else if (sel.kind === 'seek_draw') {
    const idx = nextCombat.drawPile.findIndex((c) => c.uid === chosenCardUid)
    if (idx === -1) return run
    const chosen = nextCombat.drawPile[idx]
    const remainingDrawPile = nextCombat.drawPile.filter((_, i) => i !== idx)
    if (nextCombat.hand.length < MAX_HAND_SIZE) {
      const moved: CardInstance = sel.reduceCostBy
        ? { ...chosen, turnCostDelta: (chosen.turnCostDelta ?? 0) - sel.reduceCostBy }
        : chosen
      nextCombat = {
        ...nextCombat,
        drawPile: remainingDrawPile,
        hand: [...nextCombat.hand, moved],
      }
      nextCombat = appendLog(
        nextCombat,
        `精密检索：将「${getCardDef(chosen.defId).name}」置入手牌`,
        'buff'
      )
    } else {
      nextCombat = {
        ...nextCombat,
        drawPile: remainingDrawPile,
        discardPile: [...nextCombat.discardPile, { ...chosen, turnCostDelta: 0 }],
      }
      nextCombat = appendLog(
        nextCombat,
        `手牌已满，检索卡牌「${getCardDef(chosen.defId).name}」已置入弃牌堆`,
        'info'
      )
    }
  }

  // Resume any remaining double-play executions (Holo Mirror / Dual Coprocessor)
  let nextPending: PendingSelection | null = null
  const remainingExecutions = sel.remainingExecutions ?? 0
  if (remainingExecutions > 0 && nextRun.hp > 0 && !nextCombat.enemies.every((e) => e.hp <= 0)) {
    const sourceCard: CardInstance = sel.sourceCard ?? {
      uid: sel.sourceCardUid,
      defId: sel.sourceDefId,
      upgraded: sel.sourceUpgraded,
    }
    for (let rem = remainingExecutions; rem > 0; rem--) {
      if (nextRun.hp <= 0 || nextCombat.enemies.every((e) => e.hp <= 0)) break
      const res = executeCardEffectOnce(
        nextRun,
        nextCombat,
        sourceCard,
        sel.targetEnemyUid ?? null,
        rng
      )
      nextRun = res.run
      nextCombat = res.combat
      rng = res.rngState
      if (res.pendingSelection && hasValidPendingCandidates(nextCombat, res.pendingSelection)) {
        nextPending = {
          ...res.pendingSelection,
          remainingExecutions: rem - 1,
          targetEnemyUid: sel.targetEnemyUid ?? null,
          sourceCard: sel.sourceCard,
          postPlayPending: sel.postPlayPending,
        }
        break
      }
    }
  }

  if (
    nextPending &&
    nextRun.hp > 0 &&
    !nextCombat.enemies.every((e) => e.hp <= 0) &&
    hasValidPendingCandidates(nextCombat, nextPending)
  ) {
    nextCombat = { ...nextCombat, pendingSelection: nextPending }
    return checkCombatResolution({ ...nextRun, rngState: rng }, nextCombat)
  }

  // All executions & selections for this card are complete: run deferred post-play hooks
  if (sel.postPlayPending && sel.sourceCard) {
    const fin = finalizePlayedCard(nextRun, nextCombat, sel.sourceCard, rng)
    nextRun = fin.run
    nextCombat = fin.combat
    rng = fin.rngState
  }

  nextRun = { ...nextRun, rngState: rng }
  return checkCombatResolution(nextRun, { ...nextCombat, pendingSelection: null })
}

// ==================== Potions (Tactical Patches) ====================

export function activatePotion(
  run: RunState,
  potionIndex: number,
  targetEnemyUid: string | null = null
): RunState {
  if (potionIndex < 0 || potionIndex >= run.potions.length) return run
  const potionId = run.potions[potionIndex]
  const nextPotions = run.potions.filter((_, i) => i !== potionIndex)

  // Medkit can be used outside combat too!
  if (potionId === 'nano_medkit' && run.phase !== 'combat') {
    return {
      ...run,
      hp: Math.min(run.maxHp, run.hp + 18),
      potions: nextPotions,
      lastBanner: '使用急救纳米剂：回复 18 HP',
    }
  }

  if (run.phase !== 'combat' || !run.combat || run.combat.resolved !== 'ongoing') return run
  let combat = run.combat
  let rng = run.rngState
  let nextRun: RunState = { ...run, potions: nextPotions }

  if (potionId === 'nano_medkit') {
    nextRun = { ...nextRun, hp: Math.min(nextRun.maxHp, nextRun.hp + 18) }
    combat = appendLog(combat, '使用急救纳米剂：回复 18 HP', 'buff')
  } else if (potionId === 'compute_serum') {
    combat = {
      ...combat,
      player: { ...combat.player, energy: combat.player.energy + 2 },
    }
    const dRes = drawCardsInCombat(combat, 2, rng)
    combat = dRes.combat
    rng = dRes.rngState
    combat = appendLog(combat, '使用算力注射剂：+2 算力并抽 2 张牌', 'buff')
  } else if (potionId === 'bastion_gel') {
    combat = {
      ...combat,
      player: { ...combat.player, block: combat.player.block + 16 },
    }
    combat = appendLog(combat, '使用铁壁凝胶：获得 16 点护甲', 'block')
  } else if (potionId === 'virus_vial') {
    const target =
      (targetEnemyUid && combat.enemies.find((e) => e.uid === targetEnemyUid && e.hp > 0)) ||
      combat.enemies.find((e) => e.hp > 0)
    if (target) {
      combat = applyVirusToEnemy(nextRun, combat, target.uid, 8, false)
      combat = {
        ...combat,
        enemies: combat.enemies.map((e) =>
          e.uid === target.uid ? { ...e, vulnerable: e.vulnerable + 1 } : e
        ),
      }
      combat = appendLog(combat, `使用剧毒浓缩液：${target.name} +8 病毒 +1 易伤`, 'virus')
    }
  }

  nextRun = { ...nextRun, rngState: rng }
  return checkCombatResolution(nextRun, combat)
}

// ==================== End Player Turn -> Enemy Turn -> Next Player Turn ====================

export function endPlayerTurn(run: RunState): RunState {
  if (run.phase !== 'combat' || !run.combat) return run
  let combat = run.combat
  if (combat.resolved !== 'ongoing' || combat.pendingSelection !== null) return run
  let nextRun = run
  let rng = run.rngState

  // 1. End-of-turn relics (Cryo Core: +6 block if 0 block)
  if (hasRelic(nextRun, 'cryo_core') && combat.player.block === 0) {
    combat = {
      ...combat,
      player: { ...combat.player, block: 6 },
    }
    combat = appendLog(combat, '冷核护盾触发：回合末获得 6 点护甲', 'block')
  }

  // Capacitor Bank: remember up to 1 unused energy
  const carriedEnergy = hasRelic(nextRun, 'capacitor_bank') ? Math.min(1, combat.player.energy) : 0

  // 2. End-of-turn hand processing (Burn dmg, Dazed exhaust, Retain / Quantum Pyramid)
  const keepAllHand = hasRelic(nextRun, 'quantum_pyramid')
  const keptHand: CardInstance[] = []
  const toDiscard: CardInstance[] = []

  for (const card of combat.hand) {
    const def = getCardDef(card.defId)
    if (def.id === 'status_burn') {
      const burnRes = applyDamageToPlayer(nextRun, combat, 2, false)
      combat = burnRes.combat
      nextRun = { ...nextRun, hp: burnRes.newRunHp }
      combat = appendLog(combat, '过载灼烧：手牌中的过载造成 2 点伤害', 'danger')
      if (keepAllHand) {
        keptHand.push({ ...card, turnCostDelta: 0 })
      } else {
        toDiscard.push({ ...card, turnCostDelta: 0 })
      }
      if (nextRun.hp <= 0) {
        nextRun = { ...nextRun, hp: 0 }
        break
      }
    } else if (def.id === 'status_dazed') {
      const exRes = resolveExhaustHooks(nextRun, combat, card, rng, true)
      combat = exRes.combat
      rng = exRes.rngState
      nextRun = applyExhaustResultToRun(nextRun, exRes)
      if (nextRun.hp <= 0) {
        nextRun = { ...nextRun, hp: 0 }
        break
      }
    } else if (keepAllHand || isCardRetain(card)) {
      keptHand.push({ ...card, turnCostDelta: 0 })
    } else {
      toDiscard.push({ ...card, turnCostDelta: 0 })
    }
  }

  combat = {
    ...combat,
    hand: keptHand,
    discardPile: [...combat.discardPile, ...toDiscard],
  }

  if (nextRun.hp <= 0) {
    return checkCombatResolution({ ...nextRun, rngState: rng }, combat)
  }

  // 3. Remove player's temporary strength & tick down player Weak.
  // Player Vulnerable stays active during the upcoming enemy turn and decays AFTER all enemy actions finish!
  const vulnDecay = combat.player.vulnerable > 0 ? 1 : 0
  combat = {
    ...combat,
    player: {
      ...combat.player,
      strength: combat.player.strength - combat.player.tempStrength,
      tempStrength: 0,
      weak: Math.max(0, combat.player.weak - 1),
    },
  }

  // 4. ENEMY TURN
  for (let i = 0; i < combat.enemies.length; i++) {
    if (nextRun.hp <= 0) break
    let enemy = combat.enemies[i]
    if (enemy.hp <= 0) continue

    // Enemy turn start: clear enemy block & tick Virus (pierces block!)
    enemy = { ...enemy, block: 0 }
    combat = {
      ...combat,
      enemies: combat.enemies.map((e, idx) => (idx === i ? enemy : e)),
    }

    if (enemy.virus > 0) {
      const vDmg = enemy.virus
      const res = applyDirectDamageToEnemy(nextRun, combat, enemy.uid, vDmg, false, rng, true)
      combat = res.combat
      rng = res.rngState
      if (nextRun.hp > 0 && res.healPlayer > 0) {
        nextRun = { ...nextRun, hp: Math.min(nextRun.maxHp, nextRun.hp + res.healPlayer) }
      }
      combat = appendLog(combat, `${enemy.name} 病毒发作：受 ${vDmg} 点穿甲伤`, 'virus')

      // Decrement virus by 1 if alive
      enemy = combat.enemies[i]
      if (enemy.hp > 0) {
        enemy = { ...enemy, virus: Math.max(0, enemy.virus - 1) }
        combat = {
          ...combat,
          enemies: combat.enemies.map((e, idx) => (idx === i ? enemy : e)),
        }
      } else {
        continue
      }
    }

    // Execute Enemy Intent
    const spec = enemy.pattern[enemy.intentIndex % enemy.pattern.length]
    const hits = spec.hits ?? (spec.damage ? 1 : 0)

    if (spec.damage && hits > 0) {
      let totalHpLost = 0
      for (let h = 0; h < hits; h++) {
        if (nextRun.hp <= 0) break
        const currentEnemy = combat.enemies[i]
        if (currentEnemy.hp <= 0) break
        const perHit = calculateAttackDamage(
          spec.damage,
          currentEnemy.strength,
          currentEnemy.weak,
          combat.player.vulnerable
        )
        const dmgRes = applyDamageToPlayer(nextRun, combat, perHit, false)
        combat = dmgRes.combat
        nextRun = { ...nextRun, hp: dmgRes.newRunHp }
        totalHpLost += dmgRes.hpLoss

        // Stop immediately on lethal damage: dead player cannot trigger Thorns or revive via Vampiric Siphon
        if (nextRun.hp <= 0) {
          nextRun = { ...nextRun, hp: 0 }
          break
        }

        // Player Thorns retaliation!
        if (combat.player.thorns > 0) {
          const thornRes = applyDirectDamageToEnemy(
            nextRun,
            combat,
            currentEnemy.uid,
            combat.player.thorns,
            false,
            rng,
            false
          )
          combat = thornRes.combat
          rng = thornRes.rngState
          if (nextRun.hp > 0 && thornRes.healPlayer > 0) {
            nextRun = { ...nextRun, hp: Math.min(nextRun.maxHp, nextRun.hp + thornRes.healPlayer) }
          }
        }
      }
      combat = appendLog(
        combat,
        totalHpLost > 0
          ? `${enemy.name} 使用「${spec.label}」，造成 ${totalHpLost} 点生命伤害`
          : `${enemy.name} 使用「${spec.label}」，被护甲完全格挡！`,
        totalHpLost > 0 ? 'danger' : 'block'
      )
    }

    if (nextRun.hp <= 0) break

    // Refresh enemy ref (may have died to Thorns)
    enemy = combat.enemies[i]
    if (enemy.hp <= 0) continue

    if (spec.block) {
      enemy = { ...enemy, block: enemy.block + spec.block }
    }
    if (spec.strengthGain) {
      enemy = { ...enemy, strength: enemy.strength + spec.strengthGain }
    }
    combat = {
      ...combat,
      enemies: combat.enemies.map((e, idx) => (idx === i ? enemy : e)),
    }

    if (spec.allyBlock) {
      combat = {
        ...combat,
        enemies: combat.enemies.map((e) =>
          e.hp > 0 ? { ...e, block: e.block + spec.allyBlock! } : e
        ),
      }
    }
    if (spec.healAllies) {
      combat = {
        ...combat,
        enemies: combat.enemies.map((e) =>
          e.hp > 0 ? { ...e, hp: Math.min(e.maxHp, e.hp + spec.healAllies!) } : e
        ),
      }
    }
    if (spec.applyVulnerable) {
      combat = {
        ...combat,
        player: { ...combat.player, vulnerable: combat.player.vulnerable + spec.applyVulnerable },
      }
    }
    if (spec.applyWeak) {
      combat = {
        ...combat,
        player: { ...combat.player, weak: combat.player.weak + spec.applyWeak },
      }
    }
    if (spec.applyVirus) {
      combat = {
        ...combat,
        player: { ...combat.player, virus: combat.player.virus + spec.applyVirus },
      }
    }
    if (spec.addDazed) {
      const added: CardInstance[] = []
      for (let d = 0; d < spec.addDazed; d++) {
        added.push({ uid: `c-${nextRun.nextUid++}`, defId: 'status_dazed', upgraded: false })
      }
      combat = { ...combat, discardPile: [...combat.discardPile, ...added] }
      combat = appendLog(combat, `${enemy.name} 注入 ${spec.addDazed} 张「干扰」`, 'danger')
    }
    if (spec.addBurn) {
      const added: CardInstance[] = []
      for (let b = 0; b < spec.addBurn; b++) {
        added.push({ uid: `c-${nextRun.nextUid++}`, defId: 'status_burn', upgraded: false })
      }
      combat = { ...combat, discardPile: [...combat.discardPile, ...added] }
      combat = appendLog(combat, `${enemy.name} 注入 ${spec.addBurn} 张「过载」`, 'danger')
    }

    // End of this enemy's turn: restore tempStrengthLoss (Neural Paralysis), tick debuffs, advance intent
    enemy = combat.enemies[i]
    if (enemy.hp > 0) {
      enemy = {
        ...enemy,
        strength: enemy.strength + enemy.tempStrengthLoss,
        tempStrengthLoss: 0,
        vulnerable: Math.max(0, enemy.vulnerable - 1),
        weak: Math.max(0, enemy.weak - 1),
        intentIndex: (enemy.intentIndex + 1) % enemy.pattern.length,
      }
      combat = {
        ...combat,
        enemies: combat.enemies.map((e, idx) => (idx === i ? enemy : e)),
      }
    }
  }

  // Decay pre-existing player Vulnerable AFTER all enemy actions finish
  if (vulnDecay > 0) {
    combat = {
      ...combat,
      player: {
        ...combat.player,
        vulnerable: Math.max(0, combat.player.vulnerable - vulnDecay),
      },
    }
  }

  // Check if combat ended during enemy turn (player died or enemies died to Virus/Thorns)
  if (nextRun.hp <= 0 || combat.enemies.every((e) => e.hp <= 0)) {
    return checkCombatResolution({ ...nextRun, rngState: rng }, combat)
  }

  // 5. NEXT PLAYER TURN START
  // Retain block according to Barricade / Titan Plating
  let retainedBlock = 0
  if (combat.player.barricadeLevel === 2) {
    retainedBlock = combat.player.block
  } else if (combat.player.barricadeLevel === 1) {
    retainedBlock = Math.min(40, combat.player.block)
  }
  if (hasRelic(nextRun, 'titan_plating')) {
    retainedBlock = Math.max(retainedBlock, Math.min(12, combat.player.block))
  }

  // Tick player virus if any
  if (combat.player.virus > 0) {
    const vDmg = combat.player.virus
    const vRes = applyDamageToPlayer(nextRun, combat, vDmg, true)
    combat = vRes.combat
    nextRun = { ...nextRun, hp: vRes.newRunHp }
    combat = {
      ...combat,
      player: { ...combat.player, virus: Math.max(0, combat.player.virus - 1) },
    }
    combat = appendLog(combat, `玩家病毒发作：受 ${vDmg} 点穿甲伤`, 'danger')
    if (nextRun.hp <= 0) {
      return checkCombatResolution({ ...nextRun, rngState: rng }, combat)
    }
  }

  combat = {
    ...combat,
    turn: combat.turn + 1,
    player: {
      ...combat.player,
      block: retainedBlock,
      energy: combat.player.maxEnergy + carriedEnergy,
      doublePlayCharges: 0,
      cardsPlayedThisTurn: 0,
      attacksPlayedThisTurn: 0,
      skillsPlayedThisTurn: 0,
      shurikenCounter: 0,
      fanCounter: 0,
      emberDrawsThisTurn: 0,
      firstTwoCostUsedThisTurn: false,
      swiftThrustDrawsThisTurn: 0,
      combatFocusDrawsThisTurn: 0,
    },
  }

  // Latent Plague power: apply virus to all enemies at player turn start
  if (combat.player.latentPlagueStacks > 0) {
    const amt = combat.player.latentPlagueStacks
    for (const e of combat.enemies) {
      if (e.hp > 0) {
        combat = applyVirusToEnemy(nextRun, combat, e.uid, amt, false)
      }
    }
    combat = appendLog(combat, `潜伏瘟疫：全体敌人 +${amt} 层病毒`, 'virus')
  }

  const drawRes = drawCardsInCombat(combat, nextRun.baseDraw, rng)
  combat = drawRes.combat
  rng = drawRes.rngState

  combat = appendLog(combat, `第 ${combat.turn} 回合开始`, 'info')
  return checkCombatResolution({ ...nextRun, rngState: rng }, combat)
}

// ==================== Map Node Entry (Combat / Elite / Boss / Shop / Campfire / Event) ====================

function buildShopState(run: RunState): RunState {
  let rng = run.rngState
  let uid = run.nextUid
  const discount = hasRelic(run, 'data_voucher') ? 0.75 : 1

  const cardsRes = rollCardChoices(run, 5, 'elite', rng)
  rng = cardsRes.nextState
  uid = cardsRes.nextUid

  const cardOffers: ShopCardOffer[] = cardsRes.cards.map((card) => {
    const rarity = getCardDef(card.defId).rarity
    const basePrice = rarity === 'rare' ? 95 : rarity === 'uncommon' ? 60 : 38
    return {
      uid: `shop-c-${card.uid}`,
      card,
      price: Math.round(basePrice * discount),
      sold: false,
    }
  })

  const relicRes = pickUnownedRelics(run.relics, ['common', 'uncommon', 'rare'], 2, rng)
  rng = relicRes.nextState
  const relicOffers: ShopRelicOffer[] = relicRes.relics.map((rel) => {
    const basePrice = rel.rarity === 'rare' ? 155 : rel.rarity === 'uncommon' ? 118 : 88
    return {
      relicId: rel.id,
      price: Math.round(basePrice * discount),
      sold: false,
    }
  })

  const potionShuf = shuffleWithRng(ALL_POTION_IDS, rng)
  rng = potionShuf.nextState
  const potionOffers: ShopPotionOffer[] = potionShuf.result.slice(0, 2).map((pid) => ({
    potionId: pid,
    price: Math.round(POTION_DEFS[pid].price * discount),
    sold: false,
  }))

  const baseRemove = 50 + run.shopRemovalCount * 25
  const removePrice = Math.round(baseRemove * discount)

  return {
    ...run,
    rngState: rng,
    nextUid: uid,
    phase: 'shop',
    shop: {
      cards: cardOffers,
      relics: relicOffers,
      potions: potionOffers,
      removePrice,
      removedHere: false,
    },
    lastBanner: '欢迎来到数据黑市：选购构筑组件或精简牌库',
  }
}

function buildRandomEvent(run: RunState): RunState {
  const eventPool = [
    'darknet_augment',
    'holo_cloner',
    'quantum_transmuter',
    'abandoned_pod',
    'neural_shrine',
    'entropy_forge',
  ] as const
  const pick = pickOne(eventPool, run.rngState)
  const rng = pick.nextState
  const eventId = pick.value

  let activeEvent: ActiveEventState
  switch (eventId) {
    case 'darknet_augment':
      activeEvent = {
        eventId,
        title: '暗网义体改造台',
        subtitle: '高风险高回报 · 遗物获取',
        body: '一座仍在运转的黑市义体手术舱。接入神经接口可能带来剧痛，但其中的军用芯片极具价值。',
        options: [
          {
            id: 'take_relic',
            label: '接入手术舱（失去 10 HP）',
            detail: '随机获得 1 件强力遗物',
            disabled: run.hp <= 10,
            disabledReason: '生命值不足',
          },
          {
            id: 'upgrade_random',
            label: '仅校准神经回路',
            detail: '随机锻造升级牌组中 1 张牌',
          },
          {
            id: 'leave',
            label: '拆走零散电容离开',
            detail: '获得 +25 金币',
          },
        ],
        resolvedText: null,
      }
      break
    case 'holo_cloner':
      activeEvent = {
        eventId,
        title: '全息镜像复制仓',
        subtitle: '核心卡复制 / 免费删牌',
        body: '量子打印阵列尚余最后一次充能，可以将你的某张王牌完整克隆，或将冗余模块彻底格式化。',
        options: [
          {
            id: 'duplicate_card',
            label: '克隆 1 张卡牌（花费 30 金币）',
            detail: '自选牌库中 1 张牌复制加入牌组',
            disabled: run.gold < 30,
            disabledReason: '金币不足 30',
          },
          {
            id: 'remove_free',
            label: '免费格式化 1 张牌',
            detail: '从牌组永久移除 1 张冗余牌',
            disabled: run.deck.length <= 5,
            disabledReason: '牌组已极精简',
          },
          {
            id: 'leave',
            label: '保持现状离开',
            detail: '无事发生',
          },
        ],
        resolvedText: null,
      }
      break
    case 'quantum_transmuter':
      activeEvent = {
        eventId,
        title: '量子重构炉',
        subtitle: '转化基础牌 / 抢夺黑金',
        body: '不稳定粒子炉能将旧式脉冲模块重铸为高阶战术协议，炉旁还散落着带电的加密金库。',
        options: [
          {
            id: 'transform_card',
            label: '重构 1 张卡牌',
            detail: '选择 1 张牌，随机转化为高阶（稀有/罕见）卡牌',
          },
          {
            id: 'steal_gold',
            label: '徒手劫掠加密金库（失去 10 HP）',
            detail: '获得 +80 金币',
            disabled: run.hp <= 10,
            disabledReason: '生命值不足',
          },
          {
            id: 'heal',
            label: '吸收温和热能休整',
            detail: '回复 16 点生命',
          },
        ],
        resolvedText: null,
      }
      break
    case 'abandoned_pod':
      activeEvent = {
        eventId,
        title: '废弃空投补给舱',
        subtitle: '战术补丁 / 扩容生命上限',
        body: '你在管道夹层发现了一枚未开封的尖塔先遣队空投舱，里面封装着纳米补给与生命扩容血清。',
        options: [
          {
            id: 'take_potions',
            label: '搜刮战术补丁',
            detail: '随机获得最多 2 枚战术补丁（直至满槽）',
          },
          {
            id: 'max_hp',
            label: '注射扩容血清',
            detail: '最大生命 +10 并立即回复 10 HP',
          },
          {
            id: 'salvage_gold',
            label: '拆解舱体换钱',
            detail: '获得 +55 金币',
          },
        ],
        resolvedText: null,
      }
      break
    case 'neural_shrine':
      activeEvent = {
        eventId,
        title: '神经超频圣坛',
        subtitle: '稀有神卡三选一',
        body: '古老的算法石碑向你敞开核心数据库：献出少量生命值，即可直接下载一枚核心流派稀有卡。',
        options: [
          {
            id: 'rare_pick',
            label: '献血下载稀有协议（失去 10 HP）',
            detail: '从 3 张稀有卡牌中任选 1 张加入牌组',
            disabled: run.hp <= 10,
            disabledReason: '生命值不足',
          },
          {
            id: 'rest_shrine',
            label: '在石碑前冥想',
            detail: '回复 20 点生命',
          },
          {
            id: 'leave',
            label: '悄然离去',
            detail: '获得 +20 金币',
          },
        ],
        resolvedText: null,
      }
      break
    case 'entropy_forge':
    default:
      activeEvent = {
        eventId: 'entropy_forge',
        title: '熵减提纯熔炉',
        subtitle: '牌组精简与双卡锻造',
        body: '黑曜石提纯炉正处于临界温度，适合用来销毁拖节奏的废牌，或花金币一次性强化两张卡牌。',
        options: [
          {
            id: 'purify',
            label: '灼烧销毁 1 张牌（失去 6 HP）',
            detail: '从牌组永久移除 1 张牌',
            disabled: run.hp <= 6 || run.deck.length <= 5,
            disabledReason: run.hp <= 6 ? '生命不足' : '牌组已极精简',
          },
          {
            id: 'double_upgrade',
            label: '双核心过载锻造（花费 45 金币）',
            detail: '随机锻造升级 2 张尚未升级的卡牌',
            disabled: run.gold < 45 || run.deck.every((c) => c.upgraded),
            disabledReason: run.gold < 45 ? '金币不足 45' : '无可升级卡牌',
          },
          {
            id: 'leave',
            label: '收集熔渣离开',
            detail: '获得 +40 金币',
          },
        ],
        resolvedText: null,
      }
      break
  }

  return {
    ...run,
    rngState: rng,
    phase: 'event',
    activeEvent,
    lastBanner: `暗网奇遇：${activeEvent.title}`,
  }
}

export function enterMapNode(run: RunState, nodeId: string): RunState {
  if (run.phase !== 'map') return run
  const reachable = getReachableNodeIds(run)
  if (!reachable.includes(nodeId)) return run

  const node = run.map.find((n) => n.id === nodeId)
  if (!node) return run

  const nextMap = run.map.map((n) => (n.id === nodeId ? { ...n, visited: true } : n))
  const baseRun: RunState = {
    ...run,
    map: nextMap,
    floor: node.floor,
    act: node.act,
    currentNodeId: node.id,
    campfireUsed: false,
    shop: null,
    activeEvent: null,
    reward: null,
    combat: null,
  }

  if (node.type === 'combat') {
    const pool = ACT_COMBAT_ENCOUNTERS[node.act]
    const pick = pickOne(pool, baseRun.rngState)
    return startCombatEncounter({ ...baseRun, rngState: pick.nextState }, pick.value, 'combat')
  }
  if (node.type === 'elite') {
    return startCombatEncounter(baseRun, ACT_ELITE_ENCOUNTERS[node.act], 'elite')
  }
  if (node.type === 'boss') {
    return startCombatEncounter(baseRun, ACT_BOSS_ENCOUNTERS[node.act], 'boss')
  }
  if (node.type === 'shop') {
    return buildShopState(baseRun)
  }
  if (node.type === 'campfire') {
    return {
      ...baseRun,
      phase: 'campfire',
      lastBanner: '维护营火：休整回血、锻造质变升级或提纯删牌',
    }
  }
  return buildRandomEvent(baseRun)
}

// ==================== Post-Combat Rewards ====================

export function claimRewardGold(run: RunState): RunState {
  if (run.phase !== 'reward' || !run.reward || run.reward.goldClaimed) return run
  return {
    ...run,
    gold: run.gold + run.reward.gold,
    reward: { ...run.reward, goldClaimed: true },
  }
}

export function pickRewardCard(run: RunState, cardUid: string): RunState {
  if (run.phase !== 'reward' || !run.reward || run.reward.cardResolved) return run
  const card = run.reward.cardChoices.find((c) => c.uid === cardUid)
  if (!card) return run
  return {
    ...run,
    deck: [...run.deck, card],
    reward: { ...run.reward, cardResolved: true },
    lastBanner: `已将「${getCardDef(card.defId).name}${card.upgraded ? '+' : ''}」加入牌组`,
  }
}

export function skipRewardCard(run: RunState): RunState {
  if (run.phase !== 'reward' || !run.reward || run.reward.cardResolved) return run
  return {
    ...run,
    gold: run.gold + run.reward.skipGoldBonus,
    reward: { ...run.reward, cardResolved: true },
    lastBanner: `保持牌库精简！跳过选牌并获得 +${run.reward.skipGoldBonus} 金币`,
  }
}

export function claimRewardRelic(run: RunState): RunState {
  if (run.phase !== 'reward' || !run.reward || run.reward.relicClaimed || !run.reward.relicOffer) {
    return run
  }
  return {
    ...run,
    relics: [...run.relics, run.reward.relicOffer.id],
    reward: { ...run.reward, relicClaimed: true },
    lastBanner: `获得遗物「${run.reward.relicOffer.name}」`,
  }
}

export function pickBossRelic(run: RunState, relicId: string): RunState {
  if (run.phase !== 'reward' || !run.reward || run.reward.bossRelicResolved) return run
  const found = run.reward.bossRelicChoices.find((r) => r.id === relicId)
  if (!found) return run
  return {
    ...run,
    relics: [...run.relics, found.id],
    reward: { ...run.reward, bossRelicResolved: true },
    lastBanner: `装备 Boss 遗物「${found.name}」`,
  }
}

export function claimRewardPotion(run: RunState): RunState {
  if (
    run.phase !== 'reward' ||
    !run.reward ||
    run.reward.potionClaimed ||
    !run.reward.potionOffer
  ) {
    return run
  }
  if (run.potions.length >= MAX_POTION_SLOTS) return run
  return {
    ...run,
    potions: [...run.potions, run.reward.potionOffer],
    reward: { ...run.reward, potionClaimed: true },
    lastBanner: `获得战术补丁「${POTION_DEFS[run.reward.potionOffer].name}」`,
  }
}

export function finishRewardsAndReturnToMap(run: RunState): RunState {
  if (run.phase !== 'reward') return run
  // Auto-claim unclaimed gold for convenience!
  let nextRun = run
  if (nextRun.reward && !nextRun.reward.goldClaimed) {
    nextRun = claimRewardGold(nextRun)
  }
  return {
    ...nextRun,
    phase: 'map',
    reward: null,
    combat: null,
    lastBanner: '选择下一层前进路线',
  }
}

// ==================== Shop Actions ====================

export function buyShopCard(run: RunState, offerUid: string): RunState {
  if (run.phase !== 'shop' || !run.shop) return run
  const offer = run.shop.cards.find((c) => c.uid === offerUid && !c.sold)
  if (!offer || run.gold < offer.price) return run
  return {
    ...run,
    gold: run.gold - offer.price,
    deck: [...run.deck, offer.card],
    shop: {
      ...run.shop,
      cards: run.shop.cards.map((c) => (c.uid === offerUid ? { ...c, sold: true } : c)),
    },
    lastBanner: `购入「${getCardDef(offer.card.defId).name}」`,
  }
}

export function buyShopRelic(run: RunState, relicId: string): RunState {
  if (run.phase !== 'shop' || !run.shop) return run
  const offer = run.shop.relics.find((r) => r.relicId === relicId && !r.sold)
  if (!offer || run.gold < offer.price) return run
  return {
    ...run,
    gold: run.gold - offer.price,
    relics: [...run.relics, offer.relicId],
    shop: {
      ...run.shop,
      relics: run.shop.relics.map((r) => (r.relicId === relicId ? { ...r, sold: true } : r)),
    },
    lastBanner: `购入遗物「${RELIC_DEFS[offer.relicId].name}」`,
  }
}

export function buyShopPotion(run: RunState, index: number): RunState {
  if (run.phase !== 'shop' || !run.shop) return run
  const offer = run.shop.potions[index]
  if (!offer || offer.sold || run.gold < offer.price || run.potions.length >= MAX_POTION_SLOTS) {
    return run
  }
  return {
    ...run,
    gold: run.gold - offer.price,
    potions: [...run.potions, offer.potionId],
    shop: {
      ...run.shop,
      potions: run.shop.potions.map((p, i) => (i === index ? { ...p, sold: true } : p)),
    },
    lastBanner: `购入补丁「${POTION_DEFS[offer.potionId].name}」`,
  }
}

export function removeCardAtShop(run: RunState, cardUid: string): RunState {
  if (run.phase !== 'shop' || !run.shop) return run
  if (run.shop.removedHere || run.gold < run.shop.removePrice) return run
  if (run.deck.length <= 5) return run
  const target = run.deck.find((c) => c.uid === cardUid)
  if (!target) return run

  const nextRemovalCount = run.shopRemovalCount + 1
  return {
    ...run,
    gold: run.gold - run.shop.removePrice,
    deck: run.deck.filter((c) => c.uid !== cardUid),
    shopRemovalCount: nextRemovalCount,
    shop: {
      ...run.shop,
      removedHere: true,
    },
    lastBanner: `已永久销毁「${getCardDef(target.defId).name}」，牌库更加纯净！`,
  }
}

export function leaveShop(run: RunState): RunState {
  if (run.phase !== 'shop') return run
  return {
    ...run,
    phase: 'map',
    shop: null,
    stats: { ...run.stats, floorsCleared: Math.max(run.stats.floorsCleared, run.floor) },
    lastBanner: '离开数据黑市，继续攀登尖塔',
  }
}

// ==================== Campfire Actions ====================

export function campfireRest(run: RunState): RunState {
  if (run.phase !== 'campfire' || run.campfireUsed) return run
  const baseHeal = Math.round(run.maxHp * 0.3)
  const bonus = hasRelic(run, 'lucky_chip') ? 8 : 0
  const heal = baseHeal + bonus
  return {
    ...run,
    hp: Math.min(run.maxHp, run.hp + heal),
    campfireUsed: true,
    phase: 'map',
    stats: { ...run.stats, floorsCleared: Math.max(run.stats.floorsCleared, run.floor) },
    lastBanner: `维护休整完成：回复 ${heal} HP`,
  }
}

export function campfireUpgradeCard(run: RunState, cardUid: string): RunState {
  if (run.phase !== 'campfire' || run.campfireUsed) return run
  const target = run.deck.find((c) => c.uid === cardUid && !c.upgraded)
  if (!target) return run
  return {
    ...run,
    deck: run.deck.map((c) => (c.uid === cardUid ? { ...c, upgraded: true } : c)),
    campfireUsed: true,
    phase: 'map',
    stats: { ...run.stats, floorsCleared: Math.max(run.stats.floorsCleared, run.floor) },
    lastBanner: `锻造成功：「${getCardDef(target.defId).name}+」已完成质变升级！`,
  }
}

export function campfirePurifyCard(run: RunState, cardUid: string): RunState {
  if (run.phase !== 'campfire' || run.campfireUsed) return run
  if (run.hp <= 6 || run.deck.length <= 5) return run
  const target = run.deck.find((c) => c.uid === cardUid)
  if (!target) return run
  return {
    ...run,
    hp: run.hp - 6,
    deck: run.deck.filter((c) => c.uid !== cardUid),
    campfireUsed: true,
    phase: 'map',
    stats: { ...run.stats, floorsCleared: Math.max(run.stats.floorsCleared, run.floor) },
    lastBanner: `提纯销毁「${getCardDef(target.defId).name}」（-6 HP），牌组压缩成功！`,
  }
}

// ==================== Event Resolution ====================

export function chooseEventOption(run: RunState, optionId: string): RunState {
  if (run.phase !== 'event' || !run.activeEvent || run.activeEvent.resolvedText) return run
  const ev = run.activeEvent
  const opt = ev.options.find((o) => o.id === optionId)
  if (!opt || opt.disabled) return run

  let rng = run.rngState
  let nextRun = run

  const finishEvent = (text: string, overrides: Partial<RunState> = {}): RunState => ({
    ...nextRun,
    ...overrides,
    rngState: rng,
    activeEvent: {
      ...ev,
      resolvedText: text,
      pendingDeckAction: null,
    },
    stats: {
      ...nextRun.stats,
      floorsCleared: Math.max(nextRun.stats.floorsCleared, nextRun.floor),
    },
  })

  if (ev.eventId === 'darknet_augment') {
    if (optionId === 'take_relic') {
      const rRes = pickUnownedRelics(run.relics, ['common', 'uncommon', 'rare'], 1, rng)
      rng = rRes.nextState
      const rel = rRes.relics[0]
      if (rel) {
        return finishEvent(`忍受神经冲击（-10 HP），成功植入遗物「${rel.name}」！`, {
          hp: Math.max(1, run.hp - 10),
          relics: [...run.relics, rel.id],
        })
      }
      return finishEvent('改造台空无一物，反倒捡到 60 金币。', { gold: run.gold + 60 })
    }
    if (optionId === 'upgrade_random') {
      const candidates = run.deck.filter((c) => !c.upgraded)
      if (candidates.length > 0) {
        const pick = pickOne(candidates, rng)
        rng = pick.nextState
        return finishEvent(`神经校准完成：「${getCardDef(pick.value.defId).name}+」自动升级！`, {
          deck: run.deck.map((c) => (c.uid === pick.value.uid ? { ...c, upgraded: true } : c)),
        })
      }
      return finishEvent('你的牌组已全部升级完毕。')
    }
    return finishEvent('拆下备用电容，获得 +25 金币。', { gold: run.gold + 25 })
  }

  if (ev.eventId === 'holo_cloner') {
    if (optionId === 'duplicate_card') {
      return {
        ...run,
        activeEvent: { ...ev, pendingDeckAction: 'duplicate' },
      }
    }
    if (optionId === 'remove_free') {
      return {
        ...run,
        activeEvent: { ...ev, pendingDeckAction: 'remove' },
      }
    }
    return finishEvent('你离开了复制仓，继续深入尖塔。')
  }

  if (ev.eventId === 'quantum_transmuter') {
    if (optionId === 'transform_card') {
      return {
        ...run,
        activeEvent: { ...ev, pendingDeckAction: 'transform' },
      }
    }
    if (optionId === 'steal_gold') {
      return finishEvent('顶着电弧劫走加密金库（-10 HP），获得 +80 金币！', {
        hp: Math.max(1, run.hp - 10),
        gold: run.gold + 80,
      })
    }
    return finishEvent('在炉火旁短暂休整，回复 16 点生命。', {
      hp: Math.min(run.maxHp, run.hp + 16),
    })
  }

  if (ev.eventId === 'abandoned_pod') {
    if (optionId === 'take_potions') {
      const gained: PotionId[] = []
      const slots = MAX_POTION_SLOTS - run.potions.length
      for (let i = 0; i < Math.min(2, slots); i++) {
        const p = pickOne(ALL_POTION_IDS, rng)
        rng = p.nextState
        gained.push(p.value)
      }
      return finishEvent(
        gained.length > 0
          ? `获得了 ${gained.map((id) => POTION_DEFS[id].name).join('、')}！`
          : '补丁槽已满，改拿了 30 金币。',
        gained.length > 0 ? { potions: [...run.potions, ...gained] } : { gold: run.gold + 30 }
      )
    }
    if (optionId === 'max_hp') {
      return finishEvent('注射扩容血清：最大生命 +10，并回复 10 HP！', {
        maxHp: run.maxHp + 10,
        hp: run.hp + 10,
      })
    }
    return finishEvent('拆解合金舱体，获得 +55 金币。', { gold: run.gold + 55 })
  }

  if (ev.eventId === 'neural_shrine') {
    if (optionId === 'rare_pick') {
      const rares = COLLECTIBLE_CARD_IDS.filter((id) => CARD_DEFS[id].rarity === 'rare')
      const shuf = shuffleWithRng(rares, rng)
      rng = shuf.nextState
      let uid = run.nextUid
      const choices: CardInstance[] = shuf.result.slice(0, 3).map((defId) => ({
        uid: `c-${uid++}`,
        defId,
        upgraded: false,
      }))
      return {
        ...run,
        hp: Math.max(1, run.hp - 10),
        rngState: rng,
        nextUid: uid,
        activeEvent: {
          ...ev,
          pendingDeckAction: 'rare_pick',
          rareCardChoices: choices,
        },
      }
    }
    if (optionId === 'rest_shrine') {
      return finishEvent('冥想同步完成，回复 20 点生命。', {
        hp: Math.min(run.maxHp, run.hp + 20),
      })
    }
    return finishEvent('在基座旁找到 20 金币后离开。', { gold: run.gold + 20 })
  }

  // entropy_forge
  if (optionId === 'purify') {
    return {
      ...run,
      activeEvent: { ...ev, pendingDeckAction: 'remove' },
    }
  }
  if (optionId === 'double_upgrade') {
    const candidates = run.deck.filter((c) => !c.upgraded)
    const shuf = shuffleWithRng(candidates, rng)
    rng = shuf.nextState
    const picked = shuf.result.slice(0, 2)
    const pickedUids = new Set(picked.map((c) => c.uid))
    nextRun = {
      ...run,
      gold: run.gold - 45,
      deck: run.deck.map((c) => (pickedUids.has(c.uid) ? { ...c, upgraded: true } : c)),
    }
    return finishEvent(
      `熔炉双锻完成：${picked.map((c) => `${getCardDef(c.defId).name}+`).join('、')} 已升级！`
    )
  }
  return finishEvent('收集高纯度熔渣，获得 +40 金币。', { gold: run.gold + 40 })
}

export function resolveEventDeckChoice(run: RunState, cardUid: string): RunState {
  if (run.phase !== 'event' || !run.activeEvent || !run.activeEvent.pendingDeckAction) return run
  const ev = run.activeEvent
  const action = ev.pendingDeckAction
  let rng = run.rngState

  if (action === 'rare_pick') {
    const chosen = ev.rareCardChoices?.find((c) => c.uid === cardUid)
    if (!chosen) return run
    return {
      ...run,
      deck: [...run.deck, chosen],
      activeEvent: {
        ...ev,
        pendingDeckAction: null,
        resolvedText: `已将稀有协议「${getCardDef(chosen.defId).name}」下载至牌组！`,
      },
      stats: { ...run.stats, floorsCleared: Math.max(run.stats.floorsCleared, run.floor) },
    }
  }

  const card = run.deck.find((c) => c.uid === cardUid)
  if (!card) return run

  if (action === 'duplicate') {
    const copy: CardInstance = {
      uid: `c-${run.nextUid}`,
      defId: card.defId,
      upgraded: card.upgraded,
    }
    return {
      ...run,
      gold: Math.max(0, run.gold - 30),
      nextUid: run.nextUid + 1,
      deck: [...run.deck, copy],
      activeEvent: {
        ...ev,
        pendingDeckAction: null,
        resolvedText: `克隆完成：牌组新增 1 张「${getCardDef(card.defId).name}${card.upgraded ? '+' : ''}」！`,
      },
      stats: { ...run.stats, floorsCleared: Math.max(run.stats.floorsCleared, run.floor) },
    }
  }

  if (action === 'remove') {
    const hpPenalty = ev.eventId === 'entropy_forge' ? 6 : 0
    return {
      ...run,
      hp: Math.max(1, run.hp - hpPenalty),
      deck: run.deck.filter((c) => c.uid !== cardUid),
      activeEvent: {
        ...ev,
        pendingDeckAction: null,
        resolvedText: `已永久销毁「${getCardDef(card.defId).name}」${hpPenalty ? `（-${hpPenalty} HP）` : ''}！`,
      },
      stats: { ...run.stats, floorsCleared: Math.max(run.stats.floorsCleared, run.floor) },
    }
  }

  // transform into uncommon/rare card
  const pool = COLLECTIBLE_CARD_IDS.filter(
    (id) =>
      (CARD_DEFS[id].rarity === 'uncommon' || CARD_DEFS[id].rarity === 'rare') && id !== card.defId
  )
  const pick = pickOne(pool, rng)
  rng = pick.nextState
  const transformed: CardInstance = {
    uid: card.uid,
    defId: pick.value,
    upgraded: card.upgraded,
  }
  return {
    ...run,
    rngState: rng,
    deck: run.deck.map((c) => (c.uid === cardUid ? transformed : c)),
    activeEvent: {
      ...ev,
      pendingDeckAction: null,
      resolvedText: `量子重构成功：「${getCardDef(card.defId).name}」已蜕变为「${getCardDef(transformed.defId).name}${transformed.upgraded ? '+' : ''}」！`,
    },
    stats: { ...run.stats, floorsCleared: Math.max(run.stats.floorsCleared, run.floor) },
  }
}

export function leaveEvent(run: RunState): RunState {
  if (run.phase !== 'event') return run
  return {
    ...run,
    phase: 'map',
    activeEvent: null,
    lastBanner: '选择下一层前进路线',
  }
}

// ==================== Scoring & Auto-Save ====================

export function computeRunScore(run: RunState): number {
  const floorScore = run.stats.floorsCleared * 120
  const eliteScore = run.stats.elitesDefeated * 260
  const bossScore = run.stats.bossesDefeated * 500
  const perfectScore = run.stats.perfectCombats * 180
  const resourceScore = Math.floor(run.gold * 0.8) + run.hp * 5
  const victoryBonus = run.phase === 'victory' ? 1500 : 0
  return Math.max(
    0,
    floorScore + eliteScore + bossScore + perfectScore + resourceScore + victoryBonus
  )
}

interface SavedRunPayload {
  schemaVersion: number
  savedAt: number
  run: RunState
}

function getDefaultStorage(): StorageLike | null {
  try {
    const candidate = (globalThis as { localStorage?: StorageLike }).localStorage
    return candidate ?? null
  } catch {
    return null
  }
}

export function saveRunState(run: RunState, storage?: StorageLike | null): boolean {
  const target = storage ?? getDefaultStorage()
  if (!target) return false
  // Don't keep terminal victory/defeat runs as resumable saves
  if (run.phase === 'victory' || run.phase === 'defeat') {
    clearSavedRunState(target)
    return false
  }
  try {
    const payload: SavedRunPayload = {
      schemaVersion: CYBER_SPIRE_SCHEMA_VERSION,
      savedAt: Date.now(),
      run,
    }
    target.setItem(CYBER_SPIRE_SAVE_KEY, JSON.stringify(payload))
    return true
  } catch {
    return false
  }
}

const VALID_EVENT_IDS = new Set([
  'darknet_augment',
  'holo_cloner',
  'quantum_transmuter',
  'abandoned_pod',
  'neural_shrine',
  'entropy_forge',
])

const VALID_RESUMABLE_PHASES = new Set<RunPhase>([
  'map',
  'combat',
  'reward',
  'shop',
  'campfire',
  'event',
])

const VALID_MAP_NODE_TYPES = new Set<MapNodeType>([
  'combat',
  'elite',
  'shop',
  'campfire',
  'event',
  'boss',
])

const VALID_PENDING_KINDS = new Set<PendingSelection['kind']>([
  'exhaust_hand',
  'discard_hand',
  'seek_draw',
])

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteNonNegNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function isValidSavedCardInstance(value: unknown): value is CardInstance {
  if (!isPlainRecord(value)) return false
  if (typeof value.uid !== 'string' || value.uid.length === 0) return false
  if (typeof value.defId !== 'string' || !CARD_DEFS[value.defId]) return false
  if (typeof value.upgraded !== 'boolean') return false
  if (
    value.turnCostDelta !== undefined &&
    (typeof value.turnCostDelta !== 'number' || !Number.isFinite(value.turnCostDelta))
  ) {
    return false
  }
  return true
}

function isValidSavedEnemy(value: unknown): value is EnemyState {
  if (!isPlainRecord(value)) return false
  if (typeof value.uid !== 'string' || value.uid.length === 0) return false
  if (typeof value.templateId !== 'string' || !ENEMY_TEMPLATES[value.templateId]) return false
  if (typeof value.name !== 'string' || typeof value.role !== 'string') return false
  if (
    typeof value.maxHp !== 'number' ||
    !Number.isFinite(value.maxHp) ||
    value.maxHp <= 0 ||
    typeof value.hp !== 'number' ||
    !Number.isFinite(value.hp) ||
    value.hp < 0 ||
    value.hp > value.maxHp
  ) {
    return false
  }
  if (
    !isFiniteNonNegNumber(value.block) ||
    typeof value.strength !== 'number' ||
    !Number.isFinite(value.strength) ||
    !isFiniteNonNegNumber(value.tempStrengthLoss) ||
    !isFiniteNonNegNumber(value.vulnerable) ||
    !isFiniteNonNegNumber(value.weak) ||
    !isFiniteNonNegNumber(value.virus) ||
    !isFiniteNonNegNumber(value.thorns) ||
    !isFiniteNonNegNumber(value.reactiveArmor) ||
    typeof value.isBoss !== 'boolean' ||
    typeof value.isElite !== 'boolean' ||
    typeof value.phase2Triggered !== 'boolean' ||
    typeof value.intentIndex !== 'number' ||
    !Number.isInteger(value.intentIndex) ||
    value.intentIndex < 0 ||
    !Array.isArray(value.pattern) ||
    value.pattern.length === 0
  ) {
    return false
  }
  return true
}

function isValidSavedCombatState(value: unknown): value is CombatState {
  if (!isPlainRecord(value)) return false
  if (value.resolved !== 'ongoing') return false
  if (typeof value.turn !== 'number' || !Number.isInteger(value.turn) || value.turn < 1) {
    return false
  }
  if (value.nodeType !== 'combat' && value.nodeType !== 'elite' && value.nodeType !== 'boss') {
    return false
  }
  if (!Array.isArray(value.enemies) || value.enemies.length === 0) return false
  if (!value.enemies.every(isValidSavedEnemy)) return false
  if (
    !Array.isArray(value.drawPile) ||
    !Array.isArray(value.hand) ||
    !Array.isArray(value.discardPile) ||
    !Array.isArray(value.exhaustPile) ||
    !Array.isArray(value.log)
  ) {
    return false
  }
  if (
    !value.drawPile.every(isValidSavedCardInstance) ||
    !value.hand.every(isValidSavedCardInstance) ||
    !value.discardPile.every(isValidSavedCardInstance) ||
    !value.exhaustPile.every(isValidSavedCardInstance)
  ) {
    return false
  }
  if (!isPlainRecord(value.player)) return false
  const p = value.player
  if (
    !isFiniteNonNegNumber(p.block) ||
    !isFiniteNonNegNumber(p.energy) ||
    typeof p.maxEnergy !== 'number' ||
    !Number.isFinite(p.maxEnergy) ||
    p.maxEnergy < 1 ||
    typeof p.strength !== 'number' ||
    !Number.isFinite(p.strength) ||
    typeof p.tempStrength !== 'number' ||
    !Number.isFinite(p.tempStrength) ||
    typeof p.dexterity !== 'number' ||
    !Number.isFinite(p.dexterity) ||
    !isFiniteNonNegNumber(p.vulnerable) ||
    !isFiniteNonNegNumber(p.weak) ||
    !isFiniteNonNegNumber(p.virus) ||
    !isFiniteNonNegNumber(p.thorns) ||
    !isFiniteNonNegNumber(p.damageTakenInCombat)
  ) {
    return false
  }
  if (value.pendingSelection !== null) {
    if (!isPlainRecord(value.pendingSelection)) return false
    const sel = value.pendingSelection
    if (
      typeof sel.kind !== 'string' ||
      !VALID_PENDING_KINDS.has(sel.kind as PendingSelection['kind']) ||
      typeof sel.sourceDefId !== 'string' ||
      !CARD_DEFS[sel.sourceDefId]
    ) {
      return false
    }
  }
  return true
}

function isValidSavedRunState(value: unknown): value is RunState {
  if (!isPlainRecord(value)) return false
  if (value.schemaVersion !== CYBER_SPIRE_SCHEMA_VERSION) return false
  if (
    typeof value.seed !== 'number' ||
    !Number.isFinite(value.seed) ||
    typeof value.rngState !== 'number' ||
    !Number.isFinite(value.rngState) ||
    typeof value.nextUid !== 'number' ||
    !Number.isFinite(value.nextUid) ||
    value.nextUid < 1
  ) {
    return false
  }
  if (typeof value.phase !== 'string' || !VALID_RESUMABLE_PHASES.has(value.phase as RunPhase)) {
    return false
  }
  if (value.act !== 1 && value.act !== 2 && value.act !== 3) return false
  if (
    typeof value.floor !== 'number' ||
    !Number.isInteger(value.floor) ||
    value.floor < 0 ||
    value.floor > 12
  ) {
    return false
  }
  if (
    typeof value.hp !== 'number' ||
    typeof value.maxHp !== 'number' ||
    !Number.isFinite(value.hp) ||
    !Number.isFinite(value.maxHp) ||
    value.hp <= 0 ||
    value.maxHp <= 0 ||
    value.hp > value.maxHp
  ) {
    return false
  }
  if (
    !isFiniteNonNegNumber(value.gold) ||
    typeof value.baseEnergy !== 'number' ||
    !Number.isFinite(value.baseEnergy) ||
    value.baseEnergy < 1 ||
    typeof value.baseDraw !== 'number' ||
    !Number.isFinite(value.baseDraw) ||
    value.baseDraw < 1 ||
    !isFiniteNonNegNumber(value.shopRemovalCount) ||
    typeof value.campfireUsed !== 'boolean'
  ) {
    return false
  }

  // Deck, relics, potions
  if (!Array.isArray(value.deck) || value.deck.length === 0) return false
  if (!value.deck.every(isValidSavedCardInstance)) return false
  if (
    !Array.isArray(value.relics) ||
    !value.relics.every((id) => typeof id === 'string' && Boolean(RELIC_DEFS[id]))
  ) {
    return false
  }
  if (
    !Array.isArray(value.potions) ||
    value.potions.length > MAX_POTION_SLOTS ||
    !value.potions.every((id) => typeof id === 'string' && Boolean(POTION_DEFS[id as PotionId]))
  ) {
    return false
  }

  // Stats
  if (!isPlainRecord(value.stats)) return false
  const s = value.stats
  if (
    !isFiniteNonNegNumber(s.floorsCleared) ||
    !isFiniteNonNegNumber(s.combatsWon) ||
    !isFiniteNonNegNumber(s.elitesDefeated) ||
    !isFiniteNonNegNumber(s.bossesDefeated) ||
    !isFiniteNonNegNumber(s.perfectCombats) ||
    !isFiniteNonNegNumber(s.cardsPlayedTotal) ||
    !isFiniteNonNegNumber(s.cardsExhaustedTotal) ||
    !isFiniteNonNegNumber(s.maxSingleHit)
  ) {
    return false
  }

  // Map topology & currentNodeId
  if (!Array.isArray(value.map) || value.map.length === 0) return false
  const nodeById = new Map<string, MapNode>()
  for (const node of value.map) {
    if (!isPlainRecord(node)) return false
    if (typeof node.id !== 'string' || node.id.length === 0 || nodeById.has(node.id)) return false
    if (
      typeof node.floor !== 'number' ||
      !Number.isInteger(node.floor) ||
      node.floor < 1 ||
      node.floor > 12
    ) {
      return false
    }
    if (node.act !== 1 && node.act !== 2 && node.act !== 3) return false
    if (node.lane !== 0 && node.lane !== 1 && node.lane !== 2) return false
    if (
      typeof node.type !== 'string' ||
      !VALID_MAP_NODE_TYPES.has(node.type as MapNodeType) ||
      typeof node.visited !== 'boolean' ||
      !Array.isArray(node.nextIds)
    ) {
      return false
    }
    nodeById.set(node.id, node as unknown as MapNode)
  }
  for (const node of nodeById.values()) {
    for (const nextId of node.nextIds) {
      if (typeof nextId !== 'string' || !nodeById.has(nextId)) return false
    }
  }
  if (value.currentNodeId !== null) {
    if (typeof value.currentNodeId !== 'string') return false
    const curNode = nodeById.get(value.currentNodeId)
    if (!curNode || curNode.floor !== value.floor) return false
  }

  // Phase-specific required sub-states
  if (value.phase === 'combat') {
    if (!isValidSavedCombatState(value.combat)) return false
  } else if (value.phase === 'reward') {
    if (!isPlainRecord(value.reward)) return false
    const r = value.reward
    if (
      !isFiniteNonNegNumber(r.gold) ||
      typeof r.goldClaimed !== 'boolean' ||
      !Array.isArray(r.cardChoices) ||
      !r.cardChoices.every(isValidSavedCardInstance) ||
      typeof r.cardResolved !== 'boolean' ||
      !isFiniteNonNegNumber(r.skipGoldBonus) ||
      typeof r.relicClaimed !== 'boolean' ||
      !Array.isArray(r.bossRelicChoices) ||
      !r.bossRelicChoices.every(
        (rel) => isPlainRecord(rel) && typeof rel.id === 'string' && Boolean(RELIC_DEFS[rel.id])
      ) ||
      typeof r.bossRelicResolved !== 'boolean' ||
      typeof r.potionClaimed !== 'boolean'
    ) {
      return false
    }
    if (
      r.relicOffer !== null &&
      (!isPlainRecord(r.relicOffer) ||
        typeof r.relicOffer.id !== 'string' ||
        !RELIC_DEFS[r.relicOffer.id])
    ) {
      return false
    }
    if (
      r.potionOffer !== null &&
      (typeof r.potionOffer !== 'string' || !POTION_DEFS[r.potionOffer as PotionId])
    ) {
      return false
    }
  } else if (value.phase === 'shop') {
    if (!isPlainRecord(value.shop)) return false
    const sh = value.shop
    if (
      !Array.isArray(sh.cards) ||
      !sh.cards.every(
        (c) =>
          isPlainRecord(c) &&
          typeof c.uid === 'string' &&
          isValidSavedCardInstance(c.card) &&
          isFiniteNonNegNumber(c.price) &&
          typeof c.sold === 'boolean'
      ) ||
      !Array.isArray(sh.relics) ||
      !sh.relics.every(
        (rel) =>
          isPlainRecord(rel) &&
          typeof rel.relicId === 'string' &&
          Boolean(RELIC_DEFS[rel.relicId]) &&
          isFiniteNonNegNumber(rel.price) &&
          typeof rel.sold === 'boolean'
      ) ||
      !Array.isArray(sh.potions) ||
      !sh.potions.every(
        (pot) =>
          isPlainRecord(pot) &&
          typeof pot.potionId === 'string' &&
          Boolean(POTION_DEFS[pot.potionId as PotionId]) &&
          isFiniteNonNegNumber(pot.price) &&
          typeof pot.sold === 'boolean'
      ) ||
      !isFiniteNonNegNumber(sh.removePrice) ||
      typeof sh.removedHere !== 'boolean'
    ) {
      return false
    }
  } else if (value.phase === 'event') {
    if (!isPlainRecord(value.activeEvent)) return false
    const ev = value.activeEvent
    if (
      typeof ev.eventId !== 'string' ||
      !VALID_EVENT_IDS.has(ev.eventId) ||
      typeof ev.title !== 'string' ||
      typeof ev.subtitle !== 'string' ||
      typeof ev.body !== 'string' ||
      !Array.isArray(ev.options) ||
      (ev.resolvedText !== null && typeof ev.resolvedText !== 'string')
    ) {
      return false
    }
  }

  return true
}

export function loadSavedRunState(storage?: StorageLike | null): RunState | null {
  const target = storage ?? getDefaultStorage()
  if (!target) return null
  try {
    const raw = target.getItem(CYBER_SPIRE_SAVE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    if (
      !isPlainRecord(parsed) ||
      parsed.schemaVersion !== CYBER_SPIRE_SCHEMA_VERSION ||
      !isValidSavedRunState(parsed.run)
    ) {
      clearSavedRunState(target)
      return null
    }
    return parsed.run
  } catch {
    clearSavedRunState(target)
    return null
  }
}

export function clearSavedRunState(storage?: StorageLike | null): void {
  const target = storage ?? getDefaultStorage()
  if (!target) return
  try {
    if (typeof target.removeItem === 'function') {
      target.removeItem(CYBER_SPIRE_SAVE_KEY)
    } else {
      target.setItem(CYBER_SPIRE_SAVE_KEY, '')
    }
  } catch {
    // Ignore storage errors
  }
}

/** Return a deterministically-shuffled copy of the draw pile for fair player inspection (prevents top-deck peeking!) */
export function getShuffledDrawPilePreview(combat: CombatState): CardInstance[] {
  const seed = (combat.turn * 2654435761 + combat.drawPile.length * 40503) >>> 0
  return shuffleWithRng(combat.drawPile, seed || 7919).result
}
