import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import classNames from 'classnames'
import {
  Activity,
  Award,
  Biohazard,
  Coins,
  Flame,
  FlaskConical,
  Heart,
  HelpCircle,
  Layers,
  Map as MapIcon,
  RotateCcw,
  Shield,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react'
import {
  GameModal,
  type GameModalHint,
  readMiniGameHighScore,
  writeMiniGameHighScore,
} from './shared'
import {
  CARD_DEFS,
  KEYWORD_GLOSSARY,
  MAX_POTION_SLOTS,
  POTION_DEFS,
  RELIC_DEFS,
  activatePotion,
  buyShopCard,
  buyShopPotion,
  buyShopRelic,
  calculateAttackDamage,
  campfirePurifyCard,
  campfireRest,
  campfireUpgradeCard,
  chooseEventOption,
  claimRewardGold,
  claimRewardPotion,
  claimRewardRelic,
  clearSavedRunState,
  computeEnemyIntentPreview,
  computeRunScore,
  computeTotalIncomingDamage,
  createNewRun,
  endPlayerTurn,
  enterMapNode,
  finishRewardsAndReturnToMap,
  formatCardLiveDescription,
  getCardDef,
  getEffectiveCardCost,
  getReachableNodeIds,
  getShuffledDrawPilePreview,
  hasRelic,
  isCardExhaust,
  isCardInnate,
  isCardPlayable,
  isCardRetain,
  leaveEvent,
  leaveShop,
  loadSavedRunState,
  pickBossRelic,
  pickRewardCard,
  playCard,
  removeCardAtShop,
  resolveEventDeckChoice,
  resolvePendingCardSelection,
  saveRunState,
  skipRewardCard,
  type CardArchetype,
  type CardInstance,
  type CardRarity,
  type CardType,
  type CombatState,
  type EnemyState,
  type KeywordId,
  type MapNode,
  type MapNodeType,
  type RunState,
} from './cyberSpireEngine'
import {
  CardIllustration,
  EnemySpriteArt,
  IntentVectorIcon,
  MapNodeEmblem,
  PlayerOperatorArt,
  RelicBadgeArt,
} from './CyberSpireArt'
import styles from './CyberSpire.module.scss'

interface CyberSpireProps {
  onClose: () => void
}

type OverlayKind =
  | null
  | 'deck'
  | 'draw'
  | 'discard'
  | 'exhaust'
  | 'map_preview'
  | 'glossary'
  | 'shop_remove'
  | 'campfire_upgrade'
  | 'campfire_purify'

interface AimArcGeometry {
  fromX: number
  fromY: number
  ctrlX: number
  ctrlY: number
  toX: number
  toY: number
  color: string
  angleDeg: number
}

interface CombatJuiceFx {
  seq: number
  hitEnemyUids: string[]
  damageNumbers: Record<string, number>
  slashTargetUids: string[]
  playerShieldPulse: boolean
  playerPowerPulse: boolean
  playerHitFlash: boolean
  exhaustSpark: boolean
  bossKillShake: boolean
}

const EMPTY_FX: CombatJuiceFx = {
  seq: 0,
  hitEnemyUids: [],
  damageNumbers: {},
  slashTargetUids: [],
  playerShieldPulse: false,
  playerPowerPulse: false,
  playerHitFlash: false,
  exhaustSpark: false,
  bossKillShake: false,
}

const GAME_HINTS: readonly GameModalHint[] = [
  { keys: ['1-9', '0'], label: '选牌/双击出牌' },
  { keys: ['E', 'Space'], label: '结束回合' },
  { keys: ['Tab'], label: '切换目标' },
  { keys: ['M'], label: '查看路线' },
  { keys: ['D'], label: '查看牌库' },
]

const TYPE_LABEL: Record<CardType, string> = {
  attack: '攻击',
  skill: '技能',
  power: '能力',
  status: '状态',
}

const ARCHETYPE_LABEL: Record<CardArchetype, string> = {
  overclock: '超频连击',
  fortress: '黑曜铁壁',
  virus: '暗网病毒',
  neutral: '通用协议',
}

const RARITY_LABEL: Record<CardRarity, string> = {
  starter: '初始',
  common: '普通',
  uncommon: '罕见',
  rare: '稀有',
  status: '废牌',
}

const NODE_TYPE_META: Record<MapNodeType, { label: string; short: string }> = {
  combat: { label: '普通遭遇', short: '战斗' },
  elite: { label: '精英强敌', short: '精英' },
  shop: { label: '数据黑市', short: '黑市' },
  campfire: { label: '维护营火', short: '营火' },
  event: { label: '暗网奇遇', short: '奇遇' },
  boss: { label: '幕末主脑', short: 'BOSS' },
}

const ACT_TITLES: Record<1 | 2 | 3, string> = {
  1: 'Act I · 表层矩阵',
  2: 'Act II · 防火深层',
  3: 'Act III · 奇点核心',
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function isInteractiveFocusTarget(node: EventTarget | Element | null): boolean {
  if (!(node instanceof Element)) return false
  const tag = node.tagName
  if (
    tag === 'BUTTON' ||
    tag === 'INPUT' ||
    tag === 'SELECT' ||
    tag === 'TEXTAREA' ||
    tag === 'A'
  ) {
    return true
  }
  return node.closest('button, [role="button"]') !== null
}

/** Estimate direct damage (block + HP) a card will deal to a target enemy for live HP-bar preview */
function estimateCardDamageOnEnemy(
  card: CardInstance,
  run: RunState,
  enemy: EnemyState
): { totalRaw: number; hpDamage: number; blockDamage: number; isTrueDamage: boolean } {
  const combat = run.combat
  if (!combat || enemy.hp <= 0) {
    return { totalRaw: 0, hpDamage: 0, blockDamage: 0, isTrueDamage: false }
  }
  const def = getCardDef(card.defId)
  if (!def) {
    return { totalRaw: 0, hpDamage: 0, blockDamage: 0, isTrueDamage: false }
  }
  const p = combat.player
  const u = card.upgraded

  let plays = 1
  if ((def.type === 'attack' || def.type === 'skill') && p.doublePlayCharges > 0) {
    plays += 1
  }
  if (
    hasRelic(run, 'dual_coprocessor') &&
    !p.firstTwoCostUsedThisTurn &&
    getEffectiveCardCost(card) >= 2 &&
    def.type !== 'status'
  ) {
    plays += 1
  }

  // Piercing virus detonation (ignores block, does not trigger reactive armor)
  if (def.id === 'kernel_detonate') {
    const bioBonus = hasRelic(run, 'bio_amplifier') ? 1 : 0
    let simVirus = enemy.virus
    let simHp = enemy.hp
    let totalRaw = 0
    let hpDamage = 0

    for (let playIdx = 0; playIdx < plays; playIdx++) {
      if (simHp <= 0) break
      if (u) {
        simVirus += 3 + bioBonus
      }
      if (simVirus > 0) {
        totalRaw += simVirus
        const dealt = Math.min(simHp, simVirus)
        hpDamage += dealt
        simHp -= dealt
      }
    }

    return {
      totalRaw,
      hpDamage,
      blockDamage: 0,
      isTrueDamage: true,
    }
  }

  let baseDamage = 0
  let hits = 0
  let appliesVulnAfterPlay = 0

  switch (def.id) {
    case 'pulse_strike':
      baseDamage = u ? 9 : 6
      hits = 1
      break
    case 'armor_breaker':
      baseDamage = u ? 10 : 8
      hits = 1
      appliesVulnAfterPlay = u ? 3 : 2
      break
    case 'swift_thrust':
      baseDamage = u ? 6 : 4
      hits = 1
      break
    case 'pulse_burst':
      baseDamage = 3
      hits = u ? 4 : 3
      break
    case 'echo_blade': {
      const bonus = p.cardsPlayedThisTurn * (u ? 6 : 4)
      baseDamage = (u ? 6 : 5) + bonus
      hits = 1
      break
    }
    case 'blade_storm':
      baseDamage = 5
      hits = u ? 3 : 2
      break
    case 'hyper_execution':
      baseDamage = u ? 5 : 4
      hits = 4
      break
    case 'shield_slam':
      baseDamage = p.block
      hits = 1
      break
    case 'corrupt_strike':
      baseDamage = u ? 7 : 5
      hits = 1
      break
    default:
      return { totalRaw: 0, hpDamage: 0, blockDamage: 0, isTrueDamage: false }
  }

  let simBlock = enemy.block
  let simHp = enemy.hp
  let simVuln = enemy.vulnerable
  let totalRaw = 0
  let hpDamage = 0
  let blockDamage = 0

  for (let playIdx = 0; playIdx < plays; playIdx++) {
    if (simHp <= 0) break
    const perHit = calculateAttackDamage(baseDamage, p.strength, p.weak, simVuln)
    for (let hitIdx = 0; hitIdx < hits; hitIdx++) {
      if (simHp <= 0) break
      if (perHit > 0) {
        totalRaw += perHit
        const absorbed = Math.min(simBlock, perHit)
        simBlock -= absorbed
        blockDamage += absorbed
        const overflow = perHit - absorbed
        const dealtHp = Math.min(simHp, overflow)
        simHp -= dealtHp
        hpDamage += dealtHp
      }
      // Reactive armor adds block after each survived attack hit for subsequent hits
      if (simHp > 0 && enemy.reactiveArmor > 0) {
        simBlock += enemy.reactiveArmor
      }
    }
    if (simHp > 0 && appliesVulnAfterPlay > 0) {
      simVuln += appliesVulnAfterPlay
    }
  }

  return { totalRaw, hpDamage, blockDamage, isTrueDamage: false }
}

/** Highlight numbers in upgraded card descriptions with emerald #34d399 */
function renderHighlightedDesc(desc: string, upgraded: boolean): React.ReactNode {
  if (!upgraded) return desc
  const parts = desc.split(/(\d+(?:×\d+)?)/g)
  return parts.map((part, idx) =>
    /^\d+(?:×\d+)?$/.test(part) ? (
      <span key={idx} className={styles.upgradedNum}>
        {part}
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  )
}

interface CardTileProps {
  card: CardInstance
  combat?: CombatState | null
  targetEnemy?: EnemyState | null
  playable?: boolean
  selected?: boolean
  hotkey?: number
  compact?: boolean
  inHand?: boolean
  price?: number
  canAfford?: boolean
  style?: React.CSSProperties
  buttonRef?: (el: HTMLButtonElement | null) => void
  onClick?: () => void
  onMouseEnter?: () => void
  onMouseLeave?: () => void
}

const CardTile: React.FC<CardTileProps> = ({
  card,
  combat,
  targetEnemy,
  playable = true,
  selected = false,
  hotkey,
  compact = false,
  inHand = false,
  price,
  canAfford = true,
  style,
  buttonRef,
  onClick,
  onMouseEnter,
  onMouseLeave,
}) => {
  const def = getCardDef(card.defId)
  if (!def) return null
  const cost = getEffectiveCardCost(card)
  const desc = formatCardLiveDescription(card, combat, targetEnemy)
  const flags: string[] = []
  if (isCardInnate(card)) flags.push('固有')
  if (isCardRetain(card)) flags.push('保留')
  if (isCardExhaust(card) && def.type !== 'status') flags.push('消耗')

  const isRare = def.rarity === 'rare'

  return (
    <button
      ref={buttonRef}
      type="button"
      style={style}
      className={classNames(styles.cardTile, {
        [styles.cardTileSelected]: selected,
        [styles.cardTileUnplayable]: !playable,
        [styles.cardTileCompact]: compact,
        [styles.cardTileInHand]: inHand,
        [styles.cardTileUpgraded]: card.upgraded,
      })}
      data-card-id={def.id}
      data-card-type={def.type}
      data-rarity={def.rarity}
      data-upgraded={card.upgraded ? 'true' : 'false'}
      data-archetype={def.archetype}
      data-playable={playable ? 'true' : 'false'}
      data-selected={selected ? 'true' : 'false'}
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {/* Upgraded Gilded Holographic Foil Shimmer Overlay */}
      {card.upgraded && <span className={styles.foilShimmer} aria-hidden="true" />}

      {/* Rare Gilded Starburst Corner Crest */}
      {isRare && (
        <svg className={styles.rareCornerCrest} viewBox="0 0 18 18" aria-hidden="true">
          <path d="M9 1 L11 7 L17 9 L11 11 L9 17 L7 11 L1 9 L7 7 Z" fill="#fde047" />
        </svg>
      )}

      {/* Status Abyssal Glitch Crack Overlay */}
      {def.type === 'status' && <span className={styles.statusCrackOverlay} aria-hidden="true" />}

      <div className={styles.cardHeader}>
        <span
          className={classNames(styles.cardCost, {
            [styles.cardCostStatus]: cost < 0,
            [styles.cardCostZero]: cost === 0,
          })}
        >
          {cost < 0 ? '×' : cost}
        </span>
        <span className={styles.cardName}>
          {def.name}
          {card.upgraded && <span className={styles.upgradePlus}>+</span>}
        </span>
        {hotkey !== undefined && <span className={styles.cardHotkey}>{hotkey}</span>}
      </div>

      {/* Bespoke Dual-Tone Vector Card Art Window */}
      <div className={styles.cardArtFrame}>
        <CardIllustration
          cardId={def.id}
          cardType={def.type}
          archetype={def.archetype}
          upgraded={card.upgraded}
          className={styles.cardArtSvg}
        />
        <span className={styles.cardArtTypeChip}>{TYPE_LABEL[def.type]}</span>
      </div>

      <div className={styles.cardMetaRow}>
        <span className={styles.cardArchetypeTag}>{ARCHETYPE_LABEL[def.archetype]}</span>
        <span className={styles.cardRarityTag}>{RARITY_LABEL[def.rarity]}</span>
      </div>

      <p className={styles.cardDesc}>{renderHighlightedDesc(desc, card.upgraded)}</p>

      {(flags.length > 0 || def.keywords.length > 0) && !compact && (
        <div className={styles.cardFooterTags}>
          {flags.map((flag) => (
            <span key={flag} className={styles.cardFlagPill}>
              {flag}
            </span>
          ))}
          {def.keywords.slice(0, 2).map((kw) => {
            const kwInfo = KEYWORD_GLOSSARY[kw]
            if (!kwInfo) return null
            return (
              <span key={kw} className={styles.cardKeywordPill}>
                {kwInfo.short}
              </span>
            )
          })}
        </div>
      )}

      {price !== undefined && (
        <div
          className={classNames(styles.cardPriceBar, {
            [styles.cardPriceUnaffordable]: !canAfford,
          })}
        >
          <Coins size={12} />
          <span>{price}</span>
        </div>
      )}
    </button>
  )
}

interface SpireMapBoardProps {
  run: RunState
  interactive: boolean
  onSelectNode?: (nodeId: string) => void
}

const MAP_LANE_Y: Record<0 | 1 | 2, number> = { 0: 46, 1: 112, 2: 178 }

const SpireMapBoard: React.FC<SpireMapBoardProps> = ({ run, interactive, onSelectNode }) => {
  const mapSvgUid = `map-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const reachableIds = useMemo(() => new Set(getReachableNodeIds(run)), [run])

  // Horizontal layout across 12 floors (x: floor 1..12, y: lane 0..2)
  const floorStepX = 74
  const padX = 48
  const svgWidth = padX * 2 + 11 * floorStepX
  const svgHeight = 224

  const nodePos = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>()
    for (const node of run.map) {
      map.set(node.id, {
        x: padX + (node.floor - 1) * floorStepX,
        y: MAP_LANE_Y[node.lane],
      })
    }
    return map
  }, [run.map])

  const nodeById = useMemo(() => {
    const map = new Map<string, MapNode>()
    for (const node of run.map) map.set(node.id, node)
    return map
  }, [run.map])

  return (
    <div className={styles.mapBoardWrap}>
      <div className={styles.mapActHeaders}>
        <span className={classNames(styles.actTag, { [styles.actTagActive]: run.act === 1 })}>
          {ACT_TITLES[1]} (F1-4)
        </span>
        <span className={classNames(styles.actTag, { [styles.actTagActive]: run.act === 2 })}>
          {ACT_TITLES[2]} (F5-8)
        </span>
        <span className={classNames(styles.actTag, { [styles.actTagActive]: run.act === 3 })}>
          {ACT_TITLES[3]} (F9-12)
        </span>
      </div>

      <div className={styles.mapScrollArea}>
        <div
          className={styles.mapCanvas}
          style={{ width: `${svgWidth}px`, height: `${svgHeight}px` }}
        >
          <svg
            className={styles.mapEdgesSvg}
            width={svgWidth}
            height={svgHeight}
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={`${mapSvgUid}-visited`} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#a855f7" />
                <stop offset="100%" stopColor="#38bdf8" />
              </linearGradient>
              <linearGradient id={`${mapSvgUid}-active`} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#f43f5e" />
                <stop offset="100%" stopColor="#fbbf24" />
              </linearGradient>
            </defs>

            {/* Act zone backdrop glow bands */}
            <rect
              x="0"
              y="0"
              width={padX + 3.5 * floorStepX}
              height={svgHeight}
              fill="rgba(56, 189, 248, 0.025)"
            />
            <rect
              x={padX + 3.5 * floorStepX}
              y="0"
              width={4 * floorStepX}
              height={svgHeight}
              fill="rgba(168, 85, 247, 0.03)"
            />
            <rect
              x={padX + 7.5 * floorStepX}
              y="0"
              width={svgWidth - (padX + 7.5 * floorStepX)}
              height={svgHeight}
              fill="rgba(225, 29, 72, 0.035)"
            />

            {/* Act divider lines */}
            <line
              x1={padX + 3.5 * floorStepX}
              y1={10}
              x2={padX + 3.5 * floorStepX}
              y2={svgHeight - 10}
              stroke="rgba(168, 85, 247, 0.28)"
              strokeDasharray="4 4"
            />
            <line
              x1={padX + 7.5 * floorStepX}
              y1={10}
              x2={padX + 7.5 * floorStepX}
              y2={svgHeight - 10}
              stroke="rgba(244, 63, 94, 0.34)"
              strokeDasharray="4 4"
            />

            {/* Luminous Cubic Bézier Topology Conduits */}
            {run.map.map((node) => {
              const from = nodePos.get(node.id)
              if (!from) return null
              return node.nextIds.map((nextId) => {
                const to = nodePos.get(nextId)
                if (!to) return null
                const targetNode = nodeById.get(nextId)
                const isActiveEdge = node.id === run.currentNodeId && reachableIds.has(nextId)
                const isVisitedPath = Boolean(node.visited && targetNode?.visited)
                const isFuturePotential = !node.visited && node.floor >= run.floor
                const midX = (from.x + to.x) / 2
                const d = `M ${from.x} ${from.y} C ${midX} ${from.y}, ${midX} ${to.y}, ${to.x} ${to.y}`

                return (
                  <g key={`${node.id}->${nextId}`}>
                    {(isActiveEdge || isVisitedPath) && (
                      <path
                        d={d}
                        fill="none"
                        stroke={
                          isActiveEdge ? 'rgba(244, 63, 94, 0.32)' : 'rgba(168, 85, 247, 0.25)'
                        }
                        strokeWidth={isActiveEdge ? 6 : 5}
                        strokeLinecap="round"
                      />
                    )}
                    <path
                      d={d}
                      fill="none"
                      className={isActiveEdge ? styles.mapEdgeActiveFlow : undefined}
                      stroke={
                        isActiveEdge
                          ? `url(#${mapSvgUid}-active)`
                          : isVisitedPath
                            ? `url(#${mapSvgUid}-visited)`
                            : isFuturePotential
                              ? 'rgba(148, 163, 184, 0.26)'
                              : 'rgba(100, 116, 139, 0.13)'
                      }
                      strokeWidth={isActiveEdge ? 2.6 : isVisitedPath ? 2.2 : 1.3}
                      strokeDasharray={isActiveEdge ? '6 4' : undefined}
                    />
                  </g>
                )
              })
            })}
          </svg>

          {run.map.map((node: MapNode) => {
            const pos = nodePos.get(node.id)
            if (!pos) return null
            const isCurrent = node.id === run.currentNodeId
            const isReachable = interactive && reachableIds.has(node.id)
            const nodeState = isCurrent
              ? 'current'
              : isReachable
                ? 'reachable'
                : node.visited
                  ? 'visited'
                  : 'locked'
            return (
              <button
                key={node.id}
                type="button"
                disabled={!isReachable}
                style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
                className={classNames(styles.mapNodeBtn, {
                  [styles.mapNodeBoss]: node.type === 'boss',
                  [styles.mapNodeElite]: node.type === 'elite',
                  [styles.mapNodeShop]: node.type === 'shop',
                  [styles.mapNodeCampfire]: node.type === 'campfire',
                  [styles.mapNodeEvent]: node.type === 'event',
                  [styles.mapNodeCurrent]: isCurrent,
                  [styles.mapNodeReachable]: isReachable,
                  [styles.mapNodeVisited]: node.visited && !isCurrent,
                })}
                data-map-node-type={node.type}
                data-map-floor={node.floor}
                data-map-state={nodeState}
                onClick={() => isReachable && onSelectNode?.(node.id)}
                title={`第 ${node.floor} 层 · ${NODE_TYPE_META[node.type].label}`}
              >
                {isReachable && <span className={styles.mapNodeRadar} aria-hidden="true" />}
                <MapNodeEmblem type={node.type} size={node.type === 'boss' ? 20 : 16} />
                <span className={styles.mapNodeFloor}>F{node.floor}</span>
                <span className={styles.mapNodeLabel}>{NODE_TYPE_META[node.type].short}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className={styles.mapLegend}>
        <span>
          <MapNodeEmblem type="combat" size={14} /> 战斗
        </span>
        <span>
          <MapNodeEmblem type="elite" size={14} /> 精英（掉遗物）
        </span>
        <span>
          <MapNodeEmblem type="shop" size={14} /> 数据黑市
        </span>
        <span>
          <MapNodeEmblem type="campfire" size={14} /> 维护营火
        </span>
        <span>
          <MapNodeEmblem type="event" size={14} /> 暗网奇遇
        </span>
        <span>
          <MapNodeEmblem type="boss" size={14} /> 主脑 BOSS
        </span>
      </div>
    </div>
  )
}

export const CyberSpire: React.FC<CyberSpireProps> = ({ onClose }) => {
  const aimSvgUid = `aim-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const [savedPromptRun, setSavedPromptRun] = useState<RunState | null>(() => loadSavedRunState())
  const [run, setRun] = useState<RunState>(() => savedPromptRun ?? createNewRun())
  const [showResumeGate, setShowResumeGate] = useState<boolean>(() => savedPromptRun !== null)
  const [highScore, setHighScore] = useState<number>(() => readMiniGameHighScore('spire') ?? 0)

  const [selectedCardUid, setSelectedCardUid] = useState<string | null>(null)
  const [hoveredCardUid, setHoveredCardUid] = useState<string | null>(null)
  const [selectedEnemyUid, setSelectedEnemyUid] = useState<string | null>(null)
  const [hoveredEnemyUid, setHoveredEnemyUid] = useState<string | null>(null)
  const [activeOverlay, setActiveOverlay] = useState<OverlayKind>(null)
  const [inspectedKeyword, setInspectedKeyword] = useState<KeywordId | null>(null)
  const [inspectedRelicId, setInspectedRelicId] = useState<string | null>(null)
  const [upgradePreviewUid, setUpgradePreviewUid] = useState<string | null>(null)
  const [aimArc, setAimArc] = useState<AimArcGeometry | null>(null)
  const [combatFx, setCombatFx] = useState<CombatJuiceFx>(EMPTY_FX)
  const [confirmRestart, setConfirmRestart] = useState(false)
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }))
  const [handTrayWidth, setHandTrayWidth] = useState<number>(0)

  const lastRecordedScoreRef = useRef<number>(highScore)
  const combatStageRef = useRef<HTMLDivElement | null>(null)
  const arenaRowRef = useRef<HTMLDivElement | null>(null)
  const handTrayRef = useRef<HTMLDivElement | null>(null)
  const cardElMapRef = useRef<Map<string, HTMLButtonElement>>(new Map())
  const enemyElMapRef = useRef<Map<string, HTMLDivElement>>(new Map())
  const fxTimerRef = useRef<number | null>(null)
  const restartConfirmTimerRef = useRef<number | null>(null)
  const aimRafRef = useRef<number | null>(null)

  const clearRestartConfirm = useCallback(() => {
    if (restartConfirmTimerRef.current !== null) {
      window.clearTimeout(restartConfirmTimerRef.current)
      restartConfirmTimerRef.current = null
    }
    setConfirmRestart(false)
  }, [])

  useEffect(() => {
    return () => {
      if (fxTimerRef.current !== null) {
        window.clearTimeout(fxTimerRef.current)
      }
      if (restartConfirmTimerRef.current !== null) {
        window.clearTimeout(restartConfirmTimerRef.current)
      }
      if (aimRafRef.current !== null) {
        window.cancelAnimationFrame(aimRafRef.current)
      }
    }
  }, [])

  // Track viewport size to suppress desktop hints bar on narrow/short screens
  useEffect(() => {
    if (typeof window === 'undefined') return
    const updateViewport = () => {
      setViewportSize({ width: window.innerWidth, height: window.innerHeight })
    }
    window.addEventListener('resize', updateViewport)
    window.addEventListener('orientationchange', updateViewport)
    return () => {
      window.removeEventListener('resize', updateViewport)
      window.removeEventListener('orientationchange', updateViewport)
    }
  }, [])

  // Measure handTray available width for dynamic --hand-overlap calculation
  useEffect(() => {
    if (showResumeGate || run.phase !== 'combat') return
    const el = handTrayRef.current
    if (!el) return
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver((entries) => {
        const width = entries[0]?.contentRect.width
        if (typeof width === 'number' && width > 0) {
          setHandTrayWidth(Math.round(width))
        }
      })
      ro.observe(el)
      return () => ro.disconnect()
    }
    const rafId = window.requestAnimationFrame(() => {
      const width = el.getBoundingClientRect().width
      if (width > 0) setHandTrayWidth(Math.round(width))
    })
    return () => window.cancelAnimationFrame(rafId)
  }, [run.phase, showResumeGate])

  const triggerCombatFx = useCallback((nextFx: Omit<CombatJuiceFx, 'seq'>, durationMs = 460) => {
    if (prefersReducedMotion()) return
    if (fxTimerRef.current !== null) {
      window.clearTimeout(fxTimerRef.current)
    }
    setCombatFx((prev) => ({ ...nextFx, seq: prev.seq + 1 }))
    fxTimerRef.current = window.setTimeout(() => {
      setCombatFx(EMPTY_FX)
      fxTimerRef.current = null
    }, durationMs)
  }, [])

  // Commit state transition + persist auto-save & update high score safely
  const commitRun = useCallback(
    (nextRun: RunState) => {
      if (restartConfirmTimerRef.current !== null) {
        clearRestartConfirm()
      }
      setRun(nextRun)
      saveRunState(nextRun)

      const currentScore = computeRunScore(nextRun)
      if (
        (nextRun.phase === 'victory' || nextRun.phase === 'defeat' || nextRun.phase === 'reward') &&
        currentScore > lastRecordedScoreRef.current
      ) {
        const stored = writeMiniGameHighScore('spire', currentScore)
        if (stored !== null) {
          lastRecordedScoreRef.current = stored
          setHighScore(stored)
        }
      }
    },
    [clearRestartConfirm]
  )

  const handleStartFreshRun = useCallback(() => {
    clearRestartConfirm()
    clearSavedRunState()
    const fresh = createNewRun()
    setSavedPromptRun(null)
    setShowResumeGate(false)
    setSelectedCardUid(null)
    setHoveredCardUid(null)
    setSelectedEnemyUid(null)
    setHoveredEnemyUid(null)
    setAimArc(null)
    setCombatFx(EMPTY_FX)
    setActiveOverlay(null)
    setInspectedKeyword(null)
    setInspectedRelicId(null)
    setUpgradePreviewUid(null)
    commitRun(fresh)
  }, [clearRestartConfirm, commitRun])

  const handleHeaderRestartClick = useCallback(() => {
    if (confirmRestart) {
      handleStartFreshRun()
      return
    }
    setConfirmRestart(true)
    if (restartConfirmTimerRef.current !== null) {
      window.clearTimeout(restartConfirmTimerRef.current)
    }
    restartConfirmTimerRef.current = window.setTimeout(() => {
      restartConfirmTimerRef.current = null
      setConfirmRestart(false)
    }, 3000)
  }, [confirmRestart, handleStartFreshRun])

  const handleResumeSavedRun = useCallback(() => {
    clearRestartConfirm()
    if (savedPromptRun) {
      setRun(savedPromptRun)
    }
    setShowResumeGate(false)
  }, [clearRestartConfirm, savedPromptRun])

  // Derive valid enemy target cleanly without effect-driven setState
  const effectiveEnemyUid = useMemo(() => {
    const combat = run.combat
    if (!combat) return null
    if (selectedEnemyUid && combat.enemies.some((e) => e.uid === selectedEnemyUid && e.hp > 0)) {
      return selectedEnemyUid
    }
    return combat.enemies.find((e) => e.hp > 0)?.uid ?? null
  }, [run.combat, selectedEnemyUid])

  const effectiveSelectedCardUid = useMemo(() => {
    if (!run.combat || !selectedCardUid) return null
    return run.combat.hand.some((c) => c.uid === selectedCardUid) ? selectedCardUid : null
  }, [run.combat, selectedCardUid])

  const effectiveHoveredCardUid = useMemo(() => {
    if (!run.combat || !hoveredCardUid) return null
    return run.combat.hand.some((c) => c.uid === hoveredCardUid) ? hoveredCardUid : null
  }, [run.combat, hoveredCardUid])

  const selectedCard = useMemo(() => {
    if (!run.combat || !effectiveSelectedCardUid) return null
    return run.combat.hand.find((c) => c.uid === effectiveSelectedCardUid) ?? null
  }, [run.combat, effectiveSelectedCardUid])

  const previewCard = useMemo(() => {
    if (!run.combat) return null
    const uid = effectiveSelectedCardUid ?? effectiveHoveredCardUid
    if (!uid) return null
    const found = run.combat.hand.find((c) => c.uid === uid) ?? null
    if (!found || !isCardPlayable(found, run.combat)) return null
    return found
  }, [run.combat, effectiveSelectedCardUid, effectiveHoveredCardUid])

  const activeAimEnemyUid = useMemo(() => {
    const combat = run.combat
    if (!combat) return null
    if (hoveredEnemyUid && combat.enemies.some((e) => e.uid === hoveredEnemyUid && e.hp > 0)) {
      return hoveredEnemyUid
    }
    return effectiveEnemyUid
  }, [run.combat, hoveredEnemyUid, effectiveEnemyUid])

  const targetedEnemy = useMemo(() => {
    if (!run.combat || !activeAimEnemyUid) return null
    return run.combat.enemies.find((e) => e.uid === activeAimEnemyUid) ?? null
  }, [run.combat, activeAimEnemyUid])

  /** Compute Neon Bézier Aiming Arc coordinates between card & target enemy */
  const recomputeAimArc = useCallback(
    (cardUid: string | null, enemyUid: string | null) => {
      if (!cardUid || !enemyUid || !run.combat || run.phase !== 'combat') {
        setAimArc(null)
        return
      }
      const card = run.combat.hand.find((c) => c.uid === cardUid)
      if (!card || !isCardPlayable(card, run.combat)) {
        setAimArc(null)
        return
      }
      const def = getCardDef(card.defId)
      if (!def || def.target !== 'enemy') {
        setAimArc(null)
        return
      }
      const stageEl = combatStageRef.current
      const cardEl = cardElMapRef.current.get(cardUid)
      const enemyEl = enemyElMapRef.current.get(enemyUid)
      if (!stageEl || !cardEl || !enemyEl) {
        setAimArc(null)
        return
      }
      const stageRect = stageEl.getBoundingClientRect()
      const cardRect = cardEl.getBoundingClientRect()
      const enemyRect = enemyEl.getBoundingClientRect()

      // Hide aiming arc if the card is scrolled horizontally outside the visible handTray viewport
      const trayEl = handTrayRef.current
      if (trayEl) {
        const trayRect = trayEl.getBoundingClientRect()
        const visibleLeft = Math.max(cardRect.left, trayRect.left)
        const visibleRight = Math.min(cardRect.right, trayRect.right)
        if (visibleRight - visibleLeft < Math.min(24, cardRect.width * 0.25)) {
          setAimArc(null)
          return
        }
      }

      const fromX = cardRect.left + cardRect.width / 2 - stageRect.left
      const fromY = cardRect.top + 8 - stageRect.top
      const toX = enemyRect.left + enemyRect.width / 2 - stageRect.left
      const toY = enemyRect.top + enemyRect.height * 0.45 - stageRect.top
      const ctrlX = (fromX + toX) / 2
      const ctrlY = Math.min(fromY, toY) - Math.max(46, Math.abs(toX - fromX) * 0.22)
      const angleDeg = (Math.atan2(toY - ctrlY, toX - ctrlX) * 180) / Math.PI
      const color =
        def.archetype === 'virus' ? '#4ade80' : def.archetype === 'fortress' ? '#38bdf8' : '#fb7185'

      setAimArc({ fromX, fromY, ctrlX, ctrlY, toX, toY, color, angleDeg })
    },
    [run.combat, run.phase]
  )

  // Keep aiming arc synced on resize, hand/arena/stage scroll (rAF-throttled), and card lift transitionend
  useEffect(() => {
    if (run.phase !== 'combat' || !run.combat) return
    const activeCardUid = effectiveSelectedCardUid ?? effectiveHoveredCardUid
    if (!activeCardUid || !activeAimEnemyUid) return

    const syncArc = () => {
      if (aimRafRef.current !== null) return
      aimRafRef.current = window.requestAnimationFrame(() => {
        aimRafRef.current = null
        recomputeAimArc(activeCardUid, activeAimEnemyUid)
      })
    }

    const onTransitionEnd = (e: TransitionEvent) => {
      if (e.propertyName === 'transform') {
        syncArc()
      }
    }

    // Recompute on next frame after layout/selectedCardBar updates
    syncArc()

    const trayEl = handTrayRef.current
    const arenaEl = arenaRowRef.current
    const stageEl = combatStageRef.current

    window.addEventListener('resize', syncArc)
    trayEl?.addEventListener('scroll', syncArc, { passive: true })
    trayEl?.addEventListener('transitionend', onTransitionEnd)
    arenaEl?.addEventListener('scroll', syncArc, { passive: true })
    stageEl?.addEventListener('scroll', syncArc, { passive: true })

    return () => {
      window.removeEventListener('resize', syncArc)
      trayEl?.removeEventListener('scroll', syncArc)
      trayEl?.removeEventListener('transitionend', onTransitionEnd)
      arenaEl?.removeEventListener('scroll', syncArc)
      stageEl?.removeEventListener('scroll', syncArc)
      if (aimRafRef.current !== null) {
        window.cancelAnimationFrame(aimRafRef.current)
        aimRafRef.current = null
      }
    }
  }, [
    run.phase,
    run.combat,
    effectiveSelectedCardUid,
    effectiveHoveredCardUid,
    activeAimEnemyUid,
    recomputeAimArc,
  ])

  const handlePlaySelectedOrCard = useCallback(
    (cardUid: string, explicitEnemyUid?: string | null) => {
      if (run.phase !== 'combat' || !run.combat) return
      const card = run.combat.hand.find((c) => c.uid === cardUid)
      if (!card || !isCardPlayable(card, run.combat)) return

      const def = getCardDef(card.defId)
      if (!def) return
      const prevEnemies = run.combat.enemies
      const prevBlock = run.combat.player.block
      const targetUid = explicitEnemyUid ?? effectiveEnemyUid
      const next = playCard(run, cardUid, targetUid)

      // Derive visual juice diff cleanly
      const hitEnemyUids: string[] = []
      const damageNumbers: Record<string, number> = {}
      let bossOrEliteKilled = false
      const nextEnemies = next.combat?.enemies ?? []
      for (const prevE of prevEnemies) {
        const nextE = nextEnemies.find((e) => e.uid === prevE.uid)
        const nextHp = nextE ? nextE.hp : 0
        const hpLoss = prevE.hp - nextHp
        const blockLoss = Math.max(0, prevE.block - (nextE?.block ?? 0))
        if (hpLoss > 0 || blockLoss > 0) {
          hitEnemyUids.push(prevE.uid)
          if (hpLoss > 0) {
            damageNumbers[prevE.uid] = hpLoss
          }
        }
        if (prevE.hp > 0 && nextHp <= 0 && (prevE.isBoss || prevE.isElite)) {
          bossOrEliteKilled = true
        }
      }

      const slashTargetUids =
        def.type === 'attack'
          ? hitEnemyUids.length > 0
            ? hitEnemyUids
            : targetUid
              ? [targetUid]
              : []
          : []

      const playerShieldPulse = (next.combat?.player.block ?? 0) > prevBlock
      const playerPowerPulse = def.type === 'power'
      const exhaustSpark = isCardExhaust(card)

      triggerCombatFx(
        {
          hitEnemyUids,
          damageNumbers,
          slashTargetUids,
          playerShieldPulse,
          playerPowerPulse,
          playerHitFlash: false,
          exhaustSpark,
          bossKillShake: bossOrEliteKilled,
        },
        bossOrEliteKilled ? 540 : 420
      )

      setSelectedCardUid(null)
      setHoveredCardUid(null)
      setAimArc(null)
      commitRun(next)
    },
    [run, effectiveEnemyUid, commitRun, triggerCombatFx]
  )

  const handleCardClick = useCallback(
    (card: CardInstance) => {
      if (run.phase !== 'combat' || !run.combat) return
      const playable = isCardPlayable(card, run.combat)
      if (!playable) {
        setSelectedCardUid((prev) => (prev === card.uid ? null : card.uid))
        setAimArc(null)
        return
      }
      // Two-step confirmation: 1st tap selects & inspects, 2nd tap plays!
      if (effectiveSelectedCardUid === card.uid) {
        handlePlaySelectedOrCard(card.uid)
      } else {
        setSelectedCardUid(card.uid)
        recomputeAimArc(card.uid, activeAimEnemyUid)
      }
    },
    [
      run.phase,
      run.combat,
      effectiveSelectedCardUid,
      handlePlaySelectedOrCard,
      recomputeAimArc,
      activeAimEnemyUid,
    ]
  )

  const handleEnemyClick = useCallback(
    (enemy: EnemyState) => {
      if (enemy.hp <= 0) return
      setSelectedEnemyUid(enemy.uid)
      if (selectedCard && run.combat) {
        const def = getCardDef(selectedCard.defId)
        if (def && def.target === 'enemy' && isCardPlayable(selectedCard, run.combat)) {
          handlePlaySelectedOrCard(selectedCard.uid, enemy.uid)
          return
        }
      }
      recomputeAimArc(effectiveSelectedCardUid ?? effectiveHoveredCardUid, enemy.uid)
    },
    [
      selectedCard,
      run.combat,
      handlePlaySelectedOrCard,
      recomputeAimArc,
      effectiveSelectedCardUid,
      effectiveHoveredCardUid,
    ]
  )

  const handleEndTurn = useCallback(() => {
    if (run.phase !== 'combat' || !run.combat) return
    if (run.combat.pendingSelection !== null) return
    const prevHp = run.hp
    const next = endPlayerTurn(run)
    if (next.hp < prevHp) {
      triggerCombatFx(
        {
          hitEnemyUids: [],
          damageNumbers: {},
          slashTargetUids: [],
          playerShieldPulse: false,
          playerPowerPulse: false,
          playerHitFlash: true,
          exhaustSpark: false,
          bossKillShake: false,
        },
        360
      )
    }
    setSelectedCardUid(null)
    setHoveredCardUid(null)
    setAimArc(null)
    commitRun(next)
  }, [run, commitRun, triggerCombatFx])

  const hasPendingSelection = Boolean(run.phase === 'combat' && run.combat?.pendingSelection)

  // Capture-phase Esc guard while a mandatory pendingSelection overlay is open
  useEffect(() => {
    if (!hasPendingSelection) return
    const blockEscDuringSelection = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (inspectedKeyword || inspectedRelicId || activeOverlay) return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', blockEscDuringSelection, true)
    return () => window.removeEventListener('keydown', blockEscDuringSelection, true)
  }, [hasPendingSelection, inspectedKeyword, inspectedRelicId, activeOverlay])

  // Keyboard shortcuts (1-9/0, Enter, Tab, E/Space, M, D, Esc priority)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return

      if (e.key === 'Escape') {
        e.preventDefault()
        if (inspectedKeyword) {
          setInspectedKeyword(null)
          return
        }
        if (inspectedRelicId) {
          setInspectedRelicId(null)
          return
        }
        if (activeOverlay) {
          setActiveOverlay(null)
          setUpgradePreviewUid(null)
          return
        }
        if (hasPendingSelection) {
          e.stopPropagation()
          return
        }
        if (effectiveSelectedCardUid) {
          setSelectedCardUid(null)
          setAimArc(null)
          return
        }
        onClose()
        return
      }

      if (showResumeGate) return

      const lower = e.key.toLowerCase()
      if (lower === 'd') {
        e.preventDefault()
        setActiveOverlay((prev) => (prev === 'deck' ? null : 'deck'))
        return
      }
      if (lower === 'm') {
        e.preventDefault()
        if (run.phase !== 'map') {
          setActiveOverlay((prev) => (prev === 'map_preview' ? null : 'map_preview'))
        }
        return
      }

      if (activeOverlay || run.phase !== 'combat' || !run.combat) return
      if (run.combat.pendingSelection) return

      if ((e.key >= '1' && e.key <= '9') || e.key === '0') {
        const idx = e.key === '0' ? 9 : Number.parseInt(e.key, 10) - 1
        const card = run.combat.hand[idx]
        if (card) {
          e.preventDefault()
          handleCardClick(card)
        }
        return
      }

      if (e.key === 'Enter' && selectedCard && isCardPlayable(selectedCard, run.combat)) {
        e.preventDefault()
        handlePlaySelectedOrCard(selectedCard.uid)
        return
      }

      if (e.key === 'Tab') {
        e.preventDefault()
        const alive = run.combat.enemies.filter((en) => en.hp > 0)
        if (alive.length > 1) {
          const curIdx = alive.findIndex((en) => en.uid === effectiveEnemyUid)
          const nextEnemy = alive[(curIdx + 1) % alive.length]
          setSelectedEnemyUid(nextEnemy.uid)
          recomputeAimArc(effectiveSelectedCardUid, nextEnemy.uid)
        }
        return
      }

      if (lower === 'e' && !e.repeat) {
        e.preventDefault()
        handleEndTurn()
        return
      }

      if (e.key === ' ' && !e.repeat) {
        if (
          isInteractiveFocusTarget(e.target) ||
          isInteractiveFocusTarget(document.activeElement)
        ) {
          return
        }
        e.preventDefault()
        handleEndTurn()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    activeOverlay,
    effectiveEnemyUid,
    effectiveSelectedCardUid,
    handleCardClick,
    handleEndTurn,
    handlePlaySelectedOrCard,
    hasPendingSelection,
    inspectedKeyword,
    inspectedRelicId,
    onClose,
    recomputeAimArc,
    run.combat,
    run.phase,
    selectedCard,
    showResumeGate,
  ])

  const liveScore = useMemo(() => computeRunScore(run), [run])
  const incomingDamage = useMemo(
    () => (run.combat ? computeTotalIncomingDamage(run.combat) : 0),
    [run.combat]
  )

  const headerActions = (
    <div className={styles.modalHeaderTools}>
      <span className={styles.headerScorePill} title="当前局评分">
        <Award size={13} />
        <span>{liveScore.toLocaleString()}</span>
      </span>
      <button
        type="button"
        className={styles.headerToolBtn}
        onClick={() => setActiveOverlay((prev) => (prev === 'glossary' ? null : 'glossary'))}
        title="关键字词条百科"
      >
        <HelpCircle size={14} />
        <span>词条</span>
      </button>
      <button
        type="button"
        className={classNames(styles.headerToolBtn, {
          [styles.headerToolBtnDanger]: confirmRestart,
        })}
        onClick={handleHeaderRestartClick}
        title={confirmRestart ? '再次点击确认放弃当前进度并重开' : '开启新征程'}
      >
        <RotateCcw size={14} />
        <span>{confirmRestart ? '确认重开?' : '重开'}</span>
      </button>
    </div>
  )

  // Pile overlay cards
  const pileOverlayData = useMemo(() => {
    if (activeOverlay === 'deck') {
      return { title: `当前完整牌组 (${run.deck.length} 张)`, cards: run.deck }
    }
    if (activeOverlay === 'draw' && run.combat) {
      return {
        title: `抽牌堆 (${run.combat.drawPile.length} 张 · 已随机乱序展示)`,
        cards: getShuffledDrawPilePreview(run.combat),
      }
    }
    if (activeOverlay === 'discard' && run.combat) {
      return {
        title: `弃牌堆 (${run.combat.discardPile.length} 张)`,
        cards: run.combat.discardPile,
      }
    }
    if (activeOverlay === 'exhaust' && run.combat) {
      return {
        title: `消耗堆 (${run.combat.exhaustPile.length} 张)`,
        cards: run.combat.exhaustPile,
      }
    }
    return null
  }, [activeOverlay, run.deck, run.combat])

  const activeFocusCardIdx = useMemo(() => {
    if (!run.combat) return -1
    const focusUid = effectiveSelectedCardUid ?? effectiveHoveredCardUid
    if (!focusUid) return -1
    return run.combat.hand.findIndex((c) => c.uid === focusUid)
  }, [run.combat, effectiveSelectedCardUid, effectiveHoveredCardUid])

  const handOverlapPx = useMemo(() => {
    const count = run.combat?.hand.length ?? 0
    if (count < 6) return 0
    const baseByCount =
      count === 6 ? -18 : count === 7 ? -28 : count === 8 ? -38 : count === 9 ? -48 : -58
    if (handTrayWidth <= 0) return baseByCount
    const cardWidth = viewportSize.height <= 760 ? 138 : 148
    const usableWidth = Math.max(360, handTrayWidth - 28)
    const fitOverlap = Math.floor((usableWidth - count * cardWidth) / (count - 1))
    return Math.max(-74, Math.min(baseByCount, fitOverlap))
  }, [run.combat?.hand.length, handTrayWidth, viewportSize.height])

  const showDesktopHints = viewportSize.width > 760 && viewportSize.height > 540
  const selectedCardDef = selectedCard ? getCardDef(selectedCard.defId) : null

  return (
    <GameModal
      title="深渊尖塔 · 矩阵爬塔"
      categoryLabel="肉鸽卡牌"
      accentColor="#e11d48"
      accentRgb="225, 29, 72"
      maxWidth={1120}
      compactBody
      closeOnEsc={false}
      headerActions={headerActions}
      hints={showDesktopHints ? GAME_HINTS : undefined}
      className={styles.spireModal}
      bodyClassName={styles.spireModalBody}
      onClose={onClose}
    >
      <div
        className={classNames(styles.spireShell, {
          [styles.bossKillShake]: combatFx.bossKillShake,
        })}
        data-phase={run.phase}
        data-act={run.act}
      >
        {/* Resume Gate if localStorage contains an ongoing run */}
        {showResumeGate && savedPromptRun ? (
          <div className={styles.resumeGate}>
            <div className={styles.resumeCard}>
              <span className={styles.resumeEyebrow}>CYBERSPIRE // ARCHIVE DETECTED</span>
              <h3 className={styles.resumeTitle}>检测到未完成的爬塔征程</h3>
              <p className={styles.resumeSubtitle}>
                第 {Math.max(1, savedPromptRun.floor)} / 12 层 · {ACT_TITLES[savedPromptRun.act]}
              </p>
              <div className={styles.resumeStatsRow}>
                <span>
                  <Heart size={14} /> {savedPromptRun.hp}/{savedPromptRun.maxHp}
                </span>
                <span>
                  <Coins size={14} /> {savedPromptRun.gold} 金币
                </span>
                <span>
                  <Layers size={14} /> {savedPromptRun.deck.length} 张牌
                </span>
                <span>
                  <Sparkles size={14} /> {savedPromptRun.relics.length} 件遗物
                </span>
              </div>
              <div className={styles.resumeActions}>
                <button type="button" className={styles.primaryBtn} onClick={handleResumeSavedRun}>
                  继续第 {Math.max(1, savedPromptRun.floor)} 层征程
                </button>
                <button type="button" className={styles.secondaryBtn} onClick={handleStartFreshRun}>
                  放弃存档 · 开启新征程
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Top Persistent Run HUD */}
            <div className={styles.runHud}>
              <div className={styles.hudPrimary}>
                <span className={styles.hudFloorBadge}>
                  {ACT_TITLES[run.act]} · F{Math.max(1, run.floor)}/12
                </span>
                <span
                  className={classNames(styles.hudStatPill, styles.hudHpPill, {
                    [styles.hudHpLow]: run.hp <= Math.ceil(run.maxHp * 0.3),
                  })}
                >
                  <Heart size={13} />
                  <span>
                    {run.hp}/{run.maxHp}
                  </span>
                </span>
                <span className={classNames(styles.hudStatPill, styles.hudGoldPill)}>
                  <Coins size={13} />
                  <span>{run.gold}</span>
                </span>
                {highScore > 0 && (
                  <span className={styles.hudBestPill}>最高 {highScore.toLocaleString()}</span>
                )}
              </div>

              <div className={styles.hudRelicStrip} aria-label="已装备遗物">
                {run.relics.map((rid) => {
                  const relic = RELIC_DEFS[rid]
                  if (!relic) return null
                  return (
                    <button
                      key={rid}
                      type="button"
                      className={classNames(styles.relicChip, {
                        [styles.relicChipActive]: inspectedRelicId === rid,
                      })}
                      data-relic-id={relic.id}
                      data-rarity={relic.rarity}
                      data-archetype={relic.archetype}
                      title={`${relic.name}：${relic.description}`}
                      onClick={() => setInspectedRelicId((prev) => (prev === rid ? null : rid))}
                    >
                      <RelicBadgeArt relicId={relic.id} rarity={relic.rarity} size={17} />
                      <span>{relic.name}</span>
                    </button>
                  )
                })}
              </div>

              <div className={styles.hudRightTools}>
                {/* Tactical Patches / Potions */}
                <div className={styles.potionRack} aria-label="战术补丁槽">
                  {Array.from({ length: MAX_POTION_SLOTS }).map((_, idx) => {
                    const pid = run.potions[idx]
                    if (!pid) {
                      return (
                        <span
                          key={`empty-${idx}`}
                          className={styles.potionSlotEmpty}
                          title="空补丁槽"
                        >
                          <FlaskConical size={12} />
                        </span>
                      )
                    }
                    const pdef = POTION_DEFS[pid]
                    if (!pdef) return null
                    const usable = run.phase === 'combat' || pid === 'nano_medkit'
                    return (
                      <button
                        key={`${pid}-${idx}`}
                        type="button"
                        disabled={!usable}
                        className={styles.potionSlotBtn}
                        style={{ '--potion-accent': pdef.accent } as React.CSSProperties}
                        title={`${pdef.name}：${pdef.description}${usable ? '（点击立即使用）' : '（战斗中可用）'}`}
                        onClick={() => commitRun(activatePotion(run, idx, effectiveEnemyUid))}
                      >
                        <FlaskConical size={12} />
                        <span>{pdef.name.slice(0, 2)}</span>
                      </button>
                    )
                  })}
                </div>

                <button
                  type="button"
                  className={styles.hudActionBtn}
                  onClick={() => setActiveOverlay((p) => (p === 'deck' ? null : 'deck'))}
                  title="查看完整牌组 (D)"
                >
                  <Layers size={13} />
                  <span>牌组 {run.deck.length}</span>
                </button>
                {run.phase !== 'map' && (
                  <button
                    type="button"
                    className={styles.hudActionBtn}
                    onClick={() =>
                      setActiveOverlay((p) => (p === 'map_preview' ? null : 'map_preview'))
                    }
                    title="查看路线图 (M)"
                  >
                    <MapIcon size={13} />
                    <span>地图</span>
                  </button>
                )}
              </div>
            </div>

            {/* Inspected Relic / Keyword Quick Bar */}
            {(inspectedRelicId || inspectedKeyword) && (
              <div className={styles.inspectorBar}>
                {inspectedRelicId && RELIC_DEFS[inspectedRelicId] && (
                  <div className={styles.inspectorContent}>
                    <RelicBadgeArt
                      relicId={RELIC_DEFS[inspectedRelicId].id}
                      rarity={RELIC_DEFS[inspectedRelicId].rarity}
                      size={20}
                    />
                    <strong>遗物 · {RELIC_DEFS[inspectedRelicId].name}</strong>
                    <span>{RELIC_DEFS[inspectedRelicId].description}</span>
                    <button
                      type="button"
                      className={styles.inspectorClose}
                      onClick={() => setInspectedRelicId(null)}
                    >
                      收起
                    </button>
                  </div>
                )}
                {inspectedKeyword && KEYWORD_GLOSSARY[inspectedKeyword] && (
                  <div className={styles.inspectorContent}>
                    <strong style={{ color: KEYWORD_GLOSSARY[inspectedKeyword].accent }}>
                      词条 · {KEYWORD_GLOSSARY[inspectedKeyword].name}
                    </strong>
                    <span>{KEYWORD_GLOSSARY[inspectedKeyword].description}</span>
                    <button
                      type="button"
                      className={styles.inspectorClose}
                      onClick={() => setInspectedKeyword(null)}
                    >
                      收起
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Main Phase Viewport */}
            <div className={styles.stageViewport}>
              {/* 1. MAP PHASE */}
              {run.phase === 'map' && (
                <div className={styles.mapStage}>
                  <div className={styles.stageIntroBar}>
                    <div>
                      <h3 className={styles.stageHeading}>矩阵攀登路线 · 选择下一层节点</h3>
                      <p className={styles.stageSub}>
                        {run.lastBanner ?? '规划精英拿遗物、黑市删牌与营火质变升级路线'}
                      </p>
                    </div>
                  </div>
                  <SpireMapBoard
                    run={run}
                    interactive
                    onSelectNode={(nodeId) => commitRun(enterMapNode(run, nodeId))}
                  />
                </div>
              )}

              {/* 2. COMBAT PHASE */}
              {run.phase === 'combat' && run.combat && (
                <div ref={combatStageRef} className={styles.combatStage}>
                  {/* Dynamic Neon Bézier Aiming Arc Overlay */}
                  {aimArc && (
                    <svg className={styles.aimArcOverlay} aria-hidden="true">
                      <defs>
                        <linearGradient
                          id={`${aimSvgUid}-grad`}
                          x1="0%"
                          y1="100%"
                          x2="100%"
                          y2="0%"
                        >
                          <stop offset="0%" stopColor={aimArc.color} stopOpacity="0.25" />
                          <stop offset="55%" stopColor={aimArc.color} stopOpacity="0.95" />
                          <stop offset="100%" stopColor="#ffffff" stopOpacity="1" />
                        </linearGradient>
                      </defs>
                      <path
                        d={`M ${aimArc.fromX} ${aimArc.fromY} Q ${aimArc.ctrlX} ${aimArc.ctrlY} ${aimArc.toX} ${aimArc.toY}`}
                        fill="none"
                        stroke={aimArc.color}
                        strokeOpacity="0.28"
                        strokeWidth="8"
                        strokeLinecap="round"
                      />
                      <path
                        d={`M ${aimArc.fromX} ${aimArc.fromY} Q ${aimArc.ctrlX} ${aimArc.ctrlY} ${aimArc.toX} ${aimArc.toY}`}
                        fill="none"
                        stroke={`url(#${aimSvgUid}-grad)`}
                        strokeWidth="2.8"
                        strokeDasharray="9 6"
                        strokeLinecap="round"
                        className={styles.aimArcFlow}
                      />
                      <g
                        transform={`translate(${aimArc.toX} ${aimArc.toY}) rotate(${aimArc.angleDeg})`}
                      >
                        <polygon
                          points="8,0 -7,-6 -4,0 -7,6"
                          fill="#ffffff"
                          stroke={aimArc.color}
                          strokeWidth="1.2"
                        />
                      </g>
                    </svg>
                  )}

                  {/* Combat Tactical Sub-bar */}
                  <div className={styles.combatTelemetryBar}>
                    <div className={styles.telemetryLeft}>
                      <span className={styles.turnBadge}>回合 {run.combat.turn}</span>
                      <span
                        className={classNames(styles.incomingBadge, {
                          [styles.incomingSafe]: incomingDamage <= run.combat.player.block,
                          [styles.incomingDanger]: incomingDamage > run.combat.player.block,
                        })}
                      >
                        <Shield size={12} />
                        {incomingDamage === 0
                          ? '本轮无直接攻击来袭'
                          : incomingDamage <= run.combat.player.block
                            ? `来袭 ${incomingDamage} · 护甲已完全抵消`
                            : `来袭 ${incomingDamage} · 预计穿甲掉血 -${incomingDamage - run.combat.player.block}`}
                      </span>
                      {run.combat.player.doublePlayCharges > 0 && (
                        <span className={styles.activePowerPill}>
                          全息双发 ×{run.combat.player.doublePlayCharges}
                        </span>
                      )}
                      {run.combat.player.barricadeLevel > 0 && (
                        <span className={styles.activePowerPill}>
                          {run.combat.player.barricadeLevel === 2
                            ? '相位壁垒（无限留甲）'
                            : '相位壁垒（留甲≤40）'}
                        </span>
                      )}
                      {run.combat.player.overclockLoopStacks > 0 && (
                        <span className={styles.activePowerPill}>
                          超频回路 ×{run.combat.player.overclockLoopStacks} (
                          {run.combat.player.cardsPlayedThisTurn % 4}/4)
                        </span>
                      )}
                      {run.combat.player.ashProtocolBlock > 0 && (
                        <span className={styles.activePowerPill}>
                          灰烬协议 (+{run.combat.player.ashProtocolBlock}甲/
                          {run.combat.player.ashProtocolDamage}伤)
                        </span>
                      )}
                      {run.combat.player.latentPlagueStacks > 0 && (
                        <span className={styles.activePowerPill}>
                          潜伏瘟疫 (+{run.combat.player.latentPlagueStacks}毒/回合)
                        </span>
                      )}
                    </div>

                    <div className={styles.combatLogTicker} title="最近战斗日志">
                      <Activity size={12} />
                      <span>
                        {run.combat.log[run.combat.log.length - 1]?.text ?? '等待战术指令'}
                      </span>
                    </div>
                  </div>

                  {/* Battlefield: Player vs Enemies */}
                  <div ref={arenaRowRef} className={styles.arenaRow}>
                    {/* Player Unit Panel */}
                    <div
                      className={classNames(styles.playerUnitCard, {
                        [styles.playerArmored]: run.combat.player.block > 0,
                        [styles.playerHitFlash]: combatFx.playerHitFlash,
                        [styles.playerShieldRipple]: combatFx.playerShieldPulse,
                        [styles.playerPowerAura]: combatFx.playerPowerPulse,
                      })}
                    >
                      <div className={styles.unitHeader}>
                        <div className={styles.unitIdentity}>
                          <div className={styles.operatorPortraitWrap}>
                            <PlayerOperatorArt
                              hasBlock={run.combat.player.block > 0}
                              isBuffed={
                                run.combat.player.strength > 0 ||
                                run.combat.player.dexterity > 0 ||
                                run.combat.player.doublePlayCharges > 0
                              }
                              className={styles.operatorPortraitSvg}
                            />
                          </div>
                          <div>
                            <span className={styles.unitRole}>潜行终端 · OPERATOR</span>
                            <h4 className={styles.unitName}>矩阵构筑者</h4>
                          </div>
                        </div>
                        <div className={styles.energyOrb} aria-label="当前算力">
                          <Zap size={14} />
                          <span className={styles.energyVal}>{run.combat.player.energy}</span>
                          <span className={styles.energyMax}>/{run.combat.player.maxEnergy}</span>
                        </div>
                      </div>

                      {/* Dual-Layer Delayed Damage Trail HP Bar + Armored Frame */}
                      {(() => {
                        const hpPct = Math.max(0, Math.min(100, (run.hp / run.maxHp) * 100))
                        const incomingHpLoss = Math.max(0, incomingDamage - run.combat.player.block)
                        const incomingPct = Math.min(hpPct, (incomingHpLoss / run.maxHp) * 100)
                        return (
                          <div className={styles.hpBarWrap}>
                            <div
                              className={classNames(styles.hpTrack, {
                                [styles.hpTrackArmored]: run.combat.player.block > 0,
                              })}
                            >
                              <div className={styles.hpTrail} style={{ width: `${hpPct}%` }} />
                              <div className={styles.hpFillPlayer} style={{ width: `${hpPct}%` }} />
                              {incomingPct > 0 && (
                                <div
                                  className={styles.hpPreviewLoss}
                                  style={{
                                    left: `${Math.max(0, hpPct - incomingPct)}%`,
                                    width: `${incomingPct}%`,
                                  }}
                                />
                              )}
                            </div>
                            <div className={styles.hpTextRow}>
                              <span className={styles.hpText}>
                                HP {run.hp} / {run.maxHp}
                              </span>
                              {run.combat.player.block > 0 && (
                                <span className={styles.hpArmorInline}>
                                  <Shield size={11} /> +{run.combat.player.block}
                                </span>
                              )}
                            </div>
                          </div>
                        )
                      })()}

                      <div className={styles.statusPillRow}>
                        <button
                          type="button"
                          className={classNames(styles.statusPill, styles.statusBlock)}
                          onClick={() => setInspectedKeyword('block')}
                        >
                          <Shield size={11} /> 护甲 {run.combat.player.block}
                        </button>
                        {run.combat.player.strength !== 0 && (
                          <button
                            type="button"
                            className={classNames(styles.statusPill, styles.statusStrength)}
                            onClick={() => setInspectedKeyword('strength')}
                          >
                            超频{' '}
                            {run.combat.player.strength > 0
                              ? `+${run.combat.player.strength}`
                              : run.combat.player.strength}
                          </button>
                        )}
                        {run.combat.player.dexterity !== 0 && (
                          <button
                            type="button"
                            className={classNames(styles.statusPill, styles.statusDex)}
                            onClick={() => setInspectedKeyword('dexterity')}
                          >
                            稳态 +{run.combat.player.dexterity}
                          </button>
                        )}
                        {run.combat.player.thorns > 0 && (
                          <button
                            type="button"
                            className={classNames(styles.statusPill, styles.statusThorns)}
                            onClick={() => setInspectedKeyword('thorns')}
                          >
                            荆棘 {run.combat.player.thorns}
                          </button>
                        )}
                        {run.combat.player.vulnerable > 0 && (
                          <button
                            type="button"
                            className={classNames(styles.statusPill, styles.statusDebuff)}
                            onClick={() => setInspectedKeyword('vulnerable')}
                          >
                            易伤 {run.combat.player.vulnerable}
                          </button>
                        )}
                        {run.combat.player.weak > 0 && (
                          <button
                            type="button"
                            className={classNames(styles.statusPill, styles.statusDebuff)}
                            onClick={() => setInspectedKeyword('weak')}
                          >
                            虚弱 {run.combat.player.weak}
                          </button>
                        )}
                        {run.combat.player.virus > 0 && (
                          <button
                            type="button"
                            className={classNames(styles.statusPill, styles.statusVirus)}
                            onClick={() => setInspectedKeyword('virus')}
                          >
                            病毒 {run.combat.player.virus}
                          </button>
                        )}
                      </div>

                      <div className={styles.turnMetricsMini}>
                        <span>本回合已出牌：{run.combat.player.cardsPlayedThisTurn}</span>
                        {hasRelic(run, 'shuriken_chip') && (
                          <span>手里剑 {run.combat.player.shurikenCounter}/3</span>
                        )}
                        {hasRelic(run, 'neural_tuner') && (
                          <span>调谐器 {run.combat.player.tunerCounter}/5</span>
                        )}
                      </div>
                    </div>

                    {/* Enemy Formation */}
                    <div className={styles.enemyFormation}>
                      {run.combat.enemies.map((enemy) => {
                        const alive = enemy.hp > 0
                        const isTarget = effectiveEnemyUid === enemy.uid && alive
                        const intent = computeEnemyIntentPreview(enemy, run.combat!.player)
                        const isLethal = intent.totalDamage > run.combat!.player.block
                        const isHit = combatFx.hitEnemyUids.includes(enemy.uid)
                        const hasSlash = combatFx.slashTargetUids.includes(enemy.uid)
                        const dmgFloat = combatFx.damageNumbers[enemy.uid]

                        // Expected damage preview when hovering/selecting a damage card
                        const previewDef = previewCard ? getCardDef(previewCard.defId) : null
                        const isPreviewAffected =
                          alive &&
                          previewCard !== null &&
                          previewDef !== null &&
                          (previewDef.target === 'all_enemies' ||
                            (previewDef.target === 'enemy' && activeAimEnemyUid === enemy.uid))
                        const dmgPreview =
                          isPreviewAffected && previewCard
                            ? estimateCardDamageOnEnemy(previewCard, run, enemy)
                            : null

                        const enemyHpPct = Math.max(
                          0,
                          Math.min(100, (enemy.hp / enemy.maxHp) * 100)
                        )
                        const previewHpPct =
                          dmgPreview && dmgPreview.hpDamage > 0
                            ? Math.min(enemyHpPct, (dmgPreview.hpDamage / enemy.maxHp) * 100)
                            : 0
                        const isPredictedKill =
                          dmgPreview !== null && dmgPreview.hpDamage >= enemy.hp && enemy.hp > 0

                        return (
                          <div
                            key={enemy.uid}
                            ref={(el) => {
                              if (el) enemyElMapRef.current.set(enemy.uid, el)
                              else enemyElMapRef.current.delete(enemy.uid)
                            }}
                            role="button"
                            tabIndex={alive ? 0 : -1}
                            className={classNames(styles.enemyCard, {
                              [styles.enemyCardTargeted]: isTarget,
                              [styles.enemyCardDead]: !alive,
                              [styles.enemyCardBoss]: enemy.isBoss,
                              [styles.enemyCardElite]: enemy.isElite,
                              [styles.enemyCardHitFlash]: isHit,
                              [styles.enemyCardPreviewAim]: isPreviewAffected,
                            })}
                            data-enemy-id={enemy.templateId}
                            data-enemy-boss={enemy.isBoss ? 'true' : 'false'}
                            data-enemy-elite={enemy.isElite ? 'true' : 'false'}
                            data-targeted={isTarget ? 'true' : 'false'}
                            onClick={() => handleEnemyClick(enemy)}
                            onMouseEnter={() => {
                              if (!alive) return
                              setHoveredEnemyUid(enemy.uid)
                              const aimCard = effectiveSelectedCardUid ?? effectiveHoveredCardUid
                              if (aimCard) recomputeAimArc(aimCard, enemy.uid)
                            }}
                            onMouseLeave={() => {
                              setHoveredEnemyUid((prev) => (prev === enemy.uid ? null : prev))
                              if (effectiveSelectedCardUid) {
                                recomputeAimArc(effectiveSelectedCardUid, effectiveEnemyUid)
                              } else {
                                setAimArc(null)
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.stopPropagation()
                                if (e.target === e.currentTarget && alive) {
                                  e.preventDefault()
                                  handleEnemyClick(enemy)
                                }
                              }
                            }}
                          >
                            {/* Slash Light Trail FX on Attack Hit */}
                            {hasSlash && (
                              <svg
                                key={`slash-${combatFx.seq}`}
                                className={styles.slashFxSvg}
                                viewBox="0 0 120 80"
                                aria-hidden="true"
                              >
                                <path
                                  d="M16 68 Q60 36 106 10"
                                  stroke="#ffffff"
                                  strokeWidth="5"
                                  strokeLinecap="round"
                                  fill="none"
                                />
                                <path
                                  d="M16 68 Q60 36 106 10"
                                  stroke="#fb7185"
                                  strokeWidth="12"
                                  strokeOpacity="0.45"
                                  strokeLinecap="round"
                                  fill="none"
                                />
                              </svg>
                            )}

                            {/* Floating Damage Burst Number */}
                            {dmgFloat !== undefined && dmgFloat > 0 && (
                              <span
                                key={`dmg-${combatFx.seq}`}
                                className={styles.floatingDamageNum}
                                aria-hidden="true"
                              >
                                -{dmgFloat}
                              </span>
                            )}

                            {/* Top Row: Transparent Real-Time Dynamic Intent Capsule + Target Tag */}
                            <div className={styles.enemyTopRow}>
                              {alive ? (
                                <div
                                  className={classNames(styles.intentCapsule, {
                                    [styles.intentAttack]: intent.totalDamage > 0,
                                    [styles.intentDefend]:
                                      intent.totalDamage === 0 && intent.blockGain > 0,
                                    [styles.intentDebuff]:
                                      intent.totalDamage === 0 && intent.blockGain === 0,
                                    [styles.intentLethalPulse]: isLethal,
                                  })}
                                  data-intent-kind={intent.kind}
                                  data-intent-lethal={isLethal ? 'true' : 'false'}
                                >
                                  <IntentVectorIcon
                                    kind={intent.kind}
                                    lethal={isLethal}
                                    size={14}
                                  />
                                  <span className={styles.intentLabel}>{intent.label}</span>
                                  {intent.totalDamage > 0 && (
                                    <span className={styles.intentDmg}>
                                      {intent.hits > 1
                                        ? `${intent.perHitDamage}×${intent.hits}`
                                        : `${intent.perHitDamage}`}
                                    </span>
                                  )}
                                  {intent.tags.map((t) => (
                                    <span key={t} className={styles.intentTag}>
                                      {t}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <div className={styles.intentDead}>已离线</div>
                              )}
                              {isTarget && <span className={styles.targetBadge}>目标</span>}
                            </div>

                            {/* Center Visual Stage: Layered Mech Silhouette + Lock-on Reticle */}
                            <div className={styles.enemyVisualStage}>
                              {isTarget && alive && (
                                <span className={styles.targetReticleRing} aria-hidden="true" />
                              )}
                              <div
                                className={classNames(styles.enemySpriteWrap, {
                                  [styles.enemySpriteFloat]: alive,
                                })}
                              >
                                <EnemySpriteArt
                                  templateId={enemy.templateId}
                                  isBoss={enemy.isBoss}
                                  isElite={enemy.isElite}
                                  hasBlock={enemy.block > 0}
                                  isDead={!alive}
                                  className={styles.enemySpriteSvg}
                                />
                              </div>
                              <div className={styles.enemyIdentityCol}>
                                <span className={styles.unitRole}>{enemy.role}</span>
                                <h4 className={styles.unitName}>{enemy.name}</h4>
                              </div>
                            </div>

                            {/* Dual-Layer Delayed Damage Trail HP Bar + Expected Damage Flash Preview */}
                            <div className={styles.hpBarWrap}>
                              <div
                                className={classNames(styles.hpTrack, {
                                  [styles.hpTrackArmored]: enemy.block > 0,
                                })}
                              >
                                <div
                                  className={styles.hpTrail}
                                  style={{ width: `${enemyHpPct}%` }}
                                />
                                <div
                                  className={styles.hpFillEnemy}
                                  style={{ width: `${enemyHpPct}%` }}
                                />
                                {previewHpPct > 0 && (
                                  <div
                                    className={styles.hpPreviewDamage}
                                    style={{
                                      left: `${Math.max(0, enemyHpPct - previewHpPct)}%`,
                                      width: `${previewHpPct}%`,
                                    }}
                                  />
                                )}
                              </div>
                              <div className={styles.hpTextRow}>
                                <span className={styles.hpText}>
                                  HP {enemy.hp} / {enemy.maxHp}
                                </span>
                                {dmgPreview && dmgPreview.totalRaw > 0 && (
                                  <span
                                    className={classNames(styles.hpPreviewTag, {
                                      [styles.hpPreviewKill]: isPredictedKill,
                                    })}
                                  >
                                    {isPredictedKill
                                      ? '斩杀!'
                                      : `预计 -${dmgPreview.totalRaw}${dmgPreview.blockDamage > 0 ? ` (破甲${dmgPreview.blockDamage})` : ''}`}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className={styles.statusPillRow}>
                              {enemy.block > 0 && (
                                <button
                                  type="button"
                                  className={classNames(styles.statusPill, styles.statusBlock, {
                                    [styles.statusBlockChipPreview]: Boolean(
                                      dmgPreview && dmgPreview.blockDamage > 0
                                    ),
                                  })}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setInspectedKeyword('block')
                                  }}
                                >
                                  <Shield size={11} /> {enemy.block}
                                </button>
                              )}
                              {enemy.virus > 0 && (
                                <button
                                  type="button"
                                  className={classNames(styles.statusPill, styles.statusVirus)}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setInspectedKeyword('virus')
                                  }}
                                >
                                  <Biohazard size={11} /> 病毒 {enemy.virus}
                                </button>
                              )}
                              {enemy.vulnerable > 0 && (
                                <button
                                  type="button"
                                  className={classNames(styles.statusPill, styles.statusDebuff)}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setInspectedKeyword('vulnerable')
                                  }}
                                >
                                  易伤 {enemy.vulnerable}
                                </button>
                              )}
                              {enemy.weak > 0 && (
                                <button
                                  type="button"
                                  className={classNames(styles.statusPill, styles.statusDebuff)}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setInspectedKeyword('weak')
                                  }}
                                >
                                  虚弱 {enemy.weak}
                                </button>
                              )}
                              {enemy.strength !== 0 && (
                                <button
                                  type="button"
                                  className={classNames(styles.statusPill, styles.statusStrength)}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setInspectedKeyword('strength')
                                  }}
                                >
                                  超频 {enemy.strength > 0 ? `+${enemy.strength}` : enemy.strength}
                                </button>
                              )}
                              {enemy.reactiveArmor > 0 && (
                                <button
                                  type="button"
                                  className={classNames(styles.statusPill, styles.statusThorns)}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setInspectedKeyword('reactive_armor')
                                  }}
                                >
                                  反甲 +{enemy.reactiveArmor}
                                </button>
                              )}
                              {enemy.thorns > 0 && (
                                <button
                                  type="button"
                                  className={classNames(styles.statusPill, styles.statusThorns)}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setInspectedKeyword('thorns')
                                  }}
                                >
                                  荆棘 {enemy.thorns}
                                </button>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  {/* Selected Card Action Confirmation Strip (Prevents Mobile Misclicks) */}
                  {selectedCard && selectedCardDef && (
                    <div className={styles.selectedCardBar}>
                      <div className={styles.selectedCardInfo}>
                        <strong>
                          {selectedCardDef.name}
                          {selectedCard.upgraded ? '+' : ''}
                        </strong>
                        <span>
                          {formatCardLiveDescription(selectedCard, run.combat, targetedEnemy)}
                        </span>
                        {selectedCardDef.keywords.length > 0 && (
                          <div className={styles.selectedCardKeywords}>
                            {selectedCardDef.keywords.slice(0, 3).map((kw) => {
                              const kwInfo = KEYWORD_GLOSSARY[kw]
                              if (!kwInfo) return null
                              return (
                                <button
                                  key={kw}
                                  type="button"
                                  className={styles.selectedKeywordBtn}
                                  onClick={() => setInspectedKeyword(kw)}
                                >
                                  {kwInfo.short}
                                </button>
                              )
                            })}
                          </div>
                        )}
                      </div>
                      <div className={styles.selectedCardActions}>
                        {isCardPlayable(selectedCard, run.combat) ? (
                          <button
                            type="button"
                            className={styles.playConfirmBtn}
                            onClick={() => handlePlaySelectedOrCard(selectedCard.uid)}
                          >
                            {selectedCardDef.target === 'enemy' && targetedEnemy
                              ? `对「${targetedEnemy.name}」打出`
                              : '确认打出'}
                          </button>
                        ) : (
                          <span className={styles.cannotPlayNote}>
                            {selectedCardDef.type === 'status' ? '状态废牌不可打出' : '算力不足'}
                          </span>
                        )}
                        <button
                          type="button"
                          className={styles.cancelSelectBtn}
                          onClick={() => {
                            setSelectedCardUid(null)
                            setAimArc(null)
                          }}
                        >
                          取消
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Hand Dock + Fanned Hand + Piles + End Turn */}
                  <div className={styles.handDock}>
                    <div className={styles.pileColumn}>
                      <button
                        type="button"
                        className={styles.pileBtn}
                        onClick={() => setActiveOverlay('draw')}
                        title="查看抽牌堆（乱序）"
                      >
                        <span className={styles.pileCount}>{run.combat.drawPile.length}</span>
                        <span className={styles.pileLabel}>抽牌堆</span>
                      </button>
                    </div>

                    <div
                      ref={handTrayRef}
                      className={classNames(styles.handTray, {
                        [styles.handTrayDense]: run.combat.hand.length >= 6,
                      })}
                      style={
                        run.combat.hand.length >= 6
                          ? ({ '--hand-overlap': `${handOverlapPx}px` } as React.CSSProperties)
                          : undefined
                      }
                      aria-label="当前手牌"
                    >
                      {run.combat.hand.length === 0 ? (
                        <div className={styles.emptyHandMsg}>手牌已打空 · 点击结束回合</div>
                      ) : (
                        run.combat.hand.map((card, idx) => {
                          const total = run.combat!.hand.length
                          const mid = (total - 1) / 2
                          const offset = idx - mid
                          const maxAngle = total <= 3 ? 3.5 : total <= 6 ? 2.8 : 2.1
                          const fanAngle = Math.max(-10, Math.min(10, offset * maxAngle))
                          const fanY = Math.min(18, Math.abs(offset) * Math.abs(offset) * 1.4)
                          let fanShift = 0
                          if (activeFocusCardIdx >= 0 && activeFocusCardIdx !== idx) {
                            const dist = idx - activeFocusCardIdx
                            if (Math.abs(dist) === 1) fanShift = dist > 0 ? 18 : -18
                            else if (Math.abs(dist) === 2) fanShift = dist > 0 ? 8 : -8
                          }

                          const fanStyle = {
                            '--fan-angle': `${fanAngle.toFixed(2)}deg`,
                            '--fan-y': `${fanY.toFixed(1)}px`,
                            '--fan-shift': `${fanShift}px`,
                            '--fan-z': idx + 2,
                          } as React.CSSProperties

                          return (
                            <CardTile
                              key={card.uid}
                              card={card}
                              combat={run.combat}
                              targetEnemy={targetedEnemy}
                              playable={isCardPlayable(card, run.combat!)}
                              selected={effectiveSelectedCardUid === card.uid}
                              hotkey={idx < 9 ? idx + 1 : idx === 9 ? 0 : undefined}
                              inHand
                              style={fanStyle}
                              buttonRef={(el) => {
                                if (el) cardElMapRef.current.set(card.uid, el)
                                else cardElMapRef.current.delete(card.uid)
                              }}
                              onClick={() => handleCardClick(card)}
                              onMouseEnter={() => {
                                setHoveredCardUid(card.uid)
                                if (!effectiveSelectedCardUid) {
                                  recomputeAimArc(card.uid, activeAimEnemyUid)
                                }
                              }}
                              onMouseLeave={() => {
                                setHoveredCardUid((prev) => (prev === card.uid ? null : prev))
                                if (!effectiveSelectedCardUid) {
                                  setAimArc(null)
                                }
                              }}
                            />
                          )
                        })
                      )}
                    </div>

                    <div className={styles.pileColumnRight}>
                      <button
                        type="button"
                        className={styles.endTurnBtn}
                        disabled={run.combat.pendingSelection !== null}
                        onClick={handleEndTurn}
                      >
                        <span>结束回合</span>
                        <kbd>E</kbd>
                      </button>
                      <div className={styles.miniPilesRow}>
                        <button
                          type="button"
                          className={classNames(styles.pileMiniBtn, styles.pileMiniDrawBtn)}
                          onClick={() => setActiveOverlay('draw')}
                          title="查看抽牌堆（乱序）"
                        >
                          抽牌 {run.combat.drawPile.length}
                        </button>
                        <button
                          type="button"
                          className={styles.pileMiniBtn}
                          onClick={() => setActiveOverlay('discard')}
                        >
                          弃牌 {run.combat.discardPile.length}
                        </button>
                        <button
                          type="button"
                          className={classNames(styles.pileMiniBtn, {
                            [styles.exhaustSparkBtn]: combatFx.exhaustSpark,
                          })}
                          onClick={() => setActiveOverlay('exhaust')}
                        >
                          消耗 {run.combat.exhaustPile.length}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 3. REWARD PHASE */}
              {run.phase === 'reward' && run.reward && (
                <div className={styles.panelStage}>
                  <div className={styles.stageIntroBar}>
                    <div>
                      <h3 className={styles.stageHeading}>战利品清算 · 构筑强化</h3>
                      <p className={styles.stageSub}>{run.lastBanner}</p>
                    </div>
                    <button
                      type="button"
                      className={styles.primaryBtn}
                      onClick={() => commitRun(finishRewardsAndReturnToMap(run))}
                    >
                      继续前进 →
                    </button>
                  </div>

                  <div className={styles.rewardGrid}>
                    {/* Direct claims row */}
                    <div className={styles.rewardClaimRow}>
                      <button
                        type="button"
                        disabled={run.reward.goldClaimed}
                        className={styles.rewardPillBtn}
                        onClick={() => commitRun(claimRewardGold(run))}
                      >
                        <Coins size={15} />
                        <span>
                          {run.reward.goldClaimed
                            ? `已领取 +${run.reward.gold} 金币`
                            : `领取战利品 +${run.reward.gold} 金币`}
                        </span>
                      </button>

                      {run.reward.relicOffer && (
                        <button
                          type="button"
                          disabled={run.reward.relicClaimed}
                          className={styles.rewardPillBtn}
                          data-relic-id={run.reward.relicOffer.id}
                          onClick={() => commitRun(claimRewardRelic(run))}
                        >
                          <RelicBadgeArt
                            relicId={run.reward.relicOffer.id}
                            rarity={run.reward.relicOffer.rarity}
                            size={20}
                          />
                          <span>
                            {run.reward.relicClaimed
                              ? `已装备：${run.reward.relicOffer.name}`
                              : `领取遗物：${run.reward.relicOffer.name}（${run.reward.relicOffer.shortEffect}）`}
                          </span>
                        </button>
                      )}

                      {run.reward.potionOffer && POTION_DEFS[run.reward.potionOffer] && (
                        <button
                          type="button"
                          disabled={
                            run.reward.potionClaimed || run.potions.length >= MAX_POTION_SLOTS
                          }
                          className={styles.rewardPillBtn}
                          onClick={() => commitRun(claimRewardPotion(run))}
                        >
                          <FlaskConical size={15} />
                          <span>
                            {run.reward.potionClaimed
                              ? `已拾取：${POTION_DEFS[run.reward.potionOffer].name}`
                              : run.potions.length >= MAX_POTION_SLOTS
                                ? '补丁槽已满'
                                : `拾取补丁：${POTION_DEFS[run.reward.potionOffer].name}`}
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Boss Relic 3-Pick */}
                    {!run.reward.bossRelicResolved && run.reward.bossRelicChoices.length > 0 && (
                      <div className={styles.rewardSection}>
                        <h4 className={styles.sectionTitle}>幕末主脑馈赠 · 择一装备 Boss 遗物</h4>
                        <div className={styles.bossRelicRow}>
                          {run.reward.bossRelicChoices.map((relic) => (
                            <button
                              key={relic.id}
                              type="button"
                              className={styles.bossRelicCard}
                              data-relic-id={relic.id}
                              data-rarity={relic.rarity}
                              data-archetype={relic.archetype}
                              onClick={() => commitRun(pickBossRelic(run, relic.id))}
                            >
                              <div className={styles.bossRelicHead}>
                                <RelicBadgeArt relicId={relic.id} rarity={relic.rarity} size={28} />
                                <div>
                                  <strong>{relic.name}</strong>
                                  <span className={styles.bossRelicShort}>{relic.shortEffect}</span>
                                </div>
                              </div>
                              <p>{relic.description}</p>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 3-Card Draft + Mandatory Skip (+12 Gold) */}
                    <div className={styles.rewardSection}>
                      <div className={styles.sectionHeaderRow}>
                        <h4 className={styles.sectionTitle}>
                          {run.reward.cardResolved
                            ? '卡牌奖励已结算'
                            : '三选一构筑卡牌（或跳过保持牌库精简）'}
                        </h4>
                        {!run.reward.cardResolved && (
                          <button
                            type="button"
                            className={styles.skipCardBtn}
                            onClick={() => commitRun(skipRewardCard(run))}
                          >
                            跳过抓牌（+{run.reward.skipGoldBonus} 金币）
                          </button>
                        )}
                      </div>

                      {!run.reward.cardResolved && (
                        <div className={styles.cardDraftRow}>
                          {run.reward.cardChoices.map((card) => (
                            <CardTile
                              key={card.uid}
                              card={card}
                              onClick={() => commitRun(pickRewardCard(run, card.uid))}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* 4. SHOP PHASE */}
              {run.phase === 'shop' && run.shop && (
                <div className={styles.panelStage}>
                  <div className={styles.stageIntroBar}>
                    <div>
                      <h3 className={styles.stageHeading}>
                        数据黑市 {hasRelic(run, 'data_voucher') ? '（黑市凭证 75 折生效）' : ''}
                      </h3>
                      <p className={styles.stageSub}>{run.lastBanner}</p>
                    </div>
                    <div className={styles.shopHeaderBtns}>
                      <button
                        type="button"
                        disabled={
                          run.shop.removedHere ||
                          run.gold < run.shop.removePrice ||
                          run.deck.length <= 5
                        }
                        className={styles.removeServiceBtn}
                        onClick={() => setActiveOverlay('shop_remove')}
                      >
                        <Trash2 size={14} />
                        <span>
                          {run.shop.removedHere
                            ? '本站已删牌'
                            : `精简删牌 (${run.shop.removePrice} 金币)`}
                        </span>
                      </button>
                      <button
                        type="button"
                        className={styles.primaryBtn}
                        onClick={() => commitRun(leaveShop(run))}
                      >
                        离开黑市 →
                      </button>
                    </div>
                  </div>

                  <div className={styles.shopLayout}>
                    <div className={styles.shopCardsRow}>
                      {run.shop.cards.map((offer) => (
                        <div
                          key={offer.uid}
                          className={classNames({ [styles.soldItem]: offer.sold })}
                        >
                          <CardTile
                            card={offer.card}
                            price={offer.price}
                            canAfford={!offer.sold && run.gold >= offer.price}
                            playable={!offer.sold && run.gold >= offer.price}
                            onClick={() => commitRun(buyShopCard(run, offer.uid))}
                          />
                        </div>
                      ))}
                    </div>

                    <div className={styles.shopSideShelf}>
                      <div className={styles.shelfBlock}>
                        <h4 className={styles.sectionTitle}>黑市遗物</h4>
                        {run.shop.relics.map((ro) => {
                          const relic = RELIC_DEFS[ro.relicId]
                          if (!relic) return null
                          const canBuy = !ro.sold && run.gold >= ro.price
                          return (
                            <button
                              key={ro.relicId}
                              type="button"
                              disabled={!canBuy}
                              className={styles.shopItemBtn}
                              data-relic-id={relic.id}
                              data-rarity={relic.rarity}
                              onClick={() => commitRun(buyShopRelic(run, ro.relicId))}
                            >
                              <div className={styles.shopRelicLead}>
                                <RelicBadgeArt relicId={relic.id} rarity={relic.rarity} size={24} />
                                <div>
                                  <strong>{relic.name}</strong>
                                  <span>{relic.shortEffect}</span>
                                </div>
                              </div>
                              <span className={styles.shopPriceTag}>
                                {ro.sold ? '已售' : `${ro.price}G`}
                              </span>
                            </button>
                          )
                        })}
                      </div>

                      <div className={styles.shelfBlock}>
                        <h4 className={styles.sectionTitle}>战术补丁</h4>
                        {run.shop.potions.map((po, idx) => {
                          const pdef = POTION_DEFS[po.potionId]
                          if (!pdef) return null
                          const canBuy =
                            !po.sold &&
                            run.gold >= po.price &&
                            run.potions.length < MAX_POTION_SLOTS
                          return (
                            <button
                              key={`${po.potionId}-${idx}`}
                              type="button"
                              disabled={!canBuy}
                              className={styles.shopItemBtn}
                              onClick={() => commitRun(buyShopPotion(run, idx))}
                            >
                              <div>
                                <strong>{pdef.name}</strong>
                                <span>{pdef.description}</span>
                              </div>
                              <span className={styles.shopPriceTag}>
                                {po.sold ? '已售' : `${po.price}G`}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 5. CAMPFIRE PHASE */}
              {run.phase === 'campfire' && (
                <div className={styles.panelStage}>
                  <div className={styles.stageIntroBar}>
                    <div>
                      <h3 className={styles.stageHeading}>维护营火 · 战术整备</h3>
                      <p className={styles.stageSub}>
                        三选一：回血续航 / 质变锻造 / 提纯删牌压缩牌库
                      </p>
                    </div>
                  </div>

                  <div className={styles.campfireGrid}>
                    <button
                      type="button"
                      className={styles.campfireCard}
                      onClick={() => commitRun(campfireRest(run))}
                    >
                      <Heart size={26} className={styles.campfireIconHeal} />
                      <h4>休整回血</h4>
                      <p>
                        回复 {Math.round(run.maxHp * 0.3) + (hasRelic(run, 'lucky_chip') ? 8 : 0)}{' '}
                        点生命 （30% MaxHP{hasRelic(run, 'lucky_chip') ? ' + 量子骰子 8' : ''}）
                      </p>
                    </button>

                    <button
                      type="button"
                      disabled={run.deck.every((c) => c.upgraded)}
                      className={styles.campfireCard}
                      onClick={() => {
                        setUpgradePreviewUid(null)
                        setActiveOverlay('campfire_upgrade')
                      }}
                    >
                      <Flame size={26} className={styles.campfireIconForge} />
                      <h4>锻造质变升级（+）</h4>
                      <p>选择 1 张牌升级，解锁降费、解除消耗、固有或倍数质变！</p>
                    </button>

                    <button
                      type="button"
                      disabled={run.hp <= 6 || run.deck.length <= 5}
                      className={styles.campfireCard}
                      onClick={() => setActiveOverlay('campfire_purify')}
                    >
                      <Trash2 size={26} className={styles.campfireIconPurify} />
                      <h4>提纯销毁（-6 HP）</h4>
                      <p>永久销毁 1 张冗余卡牌，大幅提高无限循环与核心牌上手率！</p>
                    </button>
                  </div>
                </div>
              )}

              {/* 6. EVENT PHASE */}
              {run.phase === 'event' && run.activeEvent && (
                <div className={styles.panelStage}>
                  <div className={styles.eventCard}>
                    <span className={styles.eventSubtitle}>{run.activeEvent.subtitle}</span>
                    <h3 className={styles.eventTitle}>{run.activeEvent.title}</h3>
                    <p className={styles.eventBody}>{run.activeEvent.body}</p>

                    {run.activeEvent.resolvedText ? (
                      <div className={styles.eventResolvedBox}>
                        <p>{run.activeEvent.resolvedText}</p>
                        <button
                          type="button"
                          className={styles.primaryBtn}
                          onClick={() => commitRun(leaveEvent(run))}
                        >
                          返回路线图 →
                        </button>
                      </div>
                    ) : run.activeEvent.pendingDeckAction === 'rare_pick' &&
                      run.activeEvent.rareCardChoices ? (
                      <div className={styles.eventDeckPicker}>
                        <h4 className={styles.sectionTitle}>挑选 1 张稀有核心协议</h4>
                        <div className={styles.cardDraftRow}>
                          {run.activeEvent.rareCardChoices.map((card) => (
                            <CardTile
                              key={card.uid}
                              card={card}
                              onClick={() => commitRun(resolveEventDeckChoice(run, card.uid))}
                            />
                          ))}
                        </div>
                      </div>
                    ) : run.activeEvent.pendingDeckAction ? (
                      <div className={styles.eventDeckPicker}>
                        <h4 className={styles.sectionTitle}>
                          {run.activeEvent.pendingDeckAction === 'duplicate'
                            ? '选择 1 张卡牌进行克隆'
                            : run.activeEvent.pendingDeckAction === 'remove'
                              ? '选择 1 张卡牌永久格式化'
                              : '选择 1 张卡牌进行量子重构'}
                        </h4>
                        <div className={styles.deckGridCompact}>
                          {run.deck.map((card) => (
                            <CardTile
                              key={card.uid}
                              card={card}
                              compact
                              onClick={() => commitRun(resolveEventDeckChoice(run, card.uid))}
                            />
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className={styles.eventOptionsList}>
                        {run.activeEvent.options.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={opt.disabled}
                            className={styles.eventOptionBtn}
                            onClick={() => commitRun(chooseEventOption(run, opt.id))}
                          >
                            <strong>{opt.label}</strong>
                            <span>{opt.disabled ? opt.disabledReason : opt.detail}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 7. VICTORY / DEFEAT SUMMARY */}
              {(run.phase === 'victory' || run.phase === 'defeat') && (
                <div className={styles.panelStage}>
                  <div
                    className={classNames(styles.summaryCard, {
                      [styles.summaryVictory]: run.phase === 'victory',
                      [styles.summaryDefeat]: run.phase === 'defeat',
                    })}
                  >
                    <span className={styles.resumeEyebrow}>
                      {run.phase === 'victory'
                        ? 'ASCENSION COMPLETE // SINGULARITY CLEARED'
                        : 'CONNECTION TERMINATED // RUN ENDED'}
                    </span>
                    <h3 className={styles.summaryTitle}>
                      {run.phase === 'victory'
                        ? '恭喜登顶深渊尖塔！'
                        : '矩阵爬塔止步于第 ' + Math.max(1, run.floor) + ' 层'}
                    </h3>
                    <div className={styles.summaryScoreBig}>
                      <span>最终构筑评分</span>
                      <strong>{liveScore.toLocaleString()}</strong>
                    </div>

                    <div className={styles.summaryStatsGrid}>
                      <div>
                        <span>突破层数</span>
                        <strong>{run.stats.floorsCleared} / 12</strong>
                      </div>
                      <div>
                        <span>精英 / Boss 击杀</span>
                        <strong>
                          {run.stats.elitesDefeated} / {run.stats.bossesDefeated}
                        </strong>
                      </div>
                      <div>
                        <span>无伤完美战</span>
                        <strong>{run.stats.perfectCombats} 场</strong>
                      </div>
                      <div>
                        <span>单次最高伤害</span>
                        <strong>{run.stats.maxSingleHit}</strong>
                      </div>
                      <div>
                        <span>累计出牌 / 消耗</span>
                        <strong>
                          {run.stats.cardsPlayedTotal} / {run.stats.cardsExhaustedTotal}
                        </strong>
                      </div>
                      <div>
                        <span>终局牌组 / 遗物</span>
                        <strong>
                          {run.deck.length} 牌 · {run.relics.length} 遗物
                        </strong>
                      </div>
                    </div>

                    <div className={styles.summaryActions}>
                      <button
                        type="button"
                        className={styles.primaryBtn}
                        onClick={handleStartFreshRun}
                      >
                        开启下一轮矩阵爬塔
                      </button>
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={() => setActiveOverlay('deck')}
                      >
                        检视终局牌组
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Pending Combat Card Selection Overlay (Exhaust / Discard / Seek) */}
            {run.phase === 'combat' && run.combat && run.combat.pendingSelection && (
              <div className={styles.subOverlay}>
                <div className={styles.subOverlayBox}>
                  <div className={styles.subOverlayHeader}>
                    <h4>
                      {run.combat.pendingSelection.kind === 'exhaust_hand'
                        ? '熔炉回收 · 选择 1 张手牌消耗'
                        : run.combat.pendingSelection.kind === 'discard_hand'
                          ? '战斗专注 · 选择 1 张手牌弃置'
                          : '精密检索 · 从抽牌堆任选 1 张置入手牌'}
                    </h4>
                  </div>
                  <div className={styles.deckGridCompact}>
                    {(run.combat.pendingSelection.kind === 'seek_draw'
                      ? run.combat.drawPile
                      : run.combat.hand
                    ).map((card) => (
                      <CardTile
                        key={card.uid}
                        card={card}
                        compact
                        onClick={() => commitRun(resolvePendingCardSelection(run, card.uid))}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Pile / Deck Overlay */}
            {pileOverlayData && (
              <div className={styles.subOverlay} onClick={() => setActiveOverlay(null)}>
                <div className={styles.subOverlayBox} onClick={(e) => e.stopPropagation()}>
                  <div className={styles.subOverlayHeader}>
                    <h4>{pileOverlayData.title}</h4>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={() => setActiveOverlay(null)}
                    >
                      关闭 (Esc)
                    </button>
                  </div>
                  {pileOverlayData.cards.length === 0 ? (
                    <p className={styles.emptyOverlayText}>当前牌堆为空</p>
                  ) : (
                    <div className={styles.deckGridCompact}>
                      {pileOverlayData.cards.map((card) => (
                        <CardTile key={card.uid} card={card} compact />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Map Preview Overlay */}
            {activeOverlay === 'map_preview' && (
              <div className={styles.subOverlay} onClick={() => setActiveOverlay(null)}>
                <div className={styles.subOverlayBox} onClick={(e) => e.stopPropagation()}>
                  <div className={styles.subOverlayHeader}>
                    <h4>尖塔 12 层全局路线预览</h4>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={() => setActiveOverlay(null)}
                    >
                      关闭 (Esc)
                    </button>
                  </div>
                  <SpireMapBoard run={run} interactive={false} />
                </div>
              </div>
            )}

            {/* Keyword Glossary Overlay */}
            {activeOverlay === 'glossary' && (
              <div className={styles.subOverlay} onClick={() => setActiveOverlay(null)}>
                <div className={styles.subOverlayBox} onClick={(e) => e.stopPropagation()}>
                  <div className={styles.subOverlayHeader}>
                    <h4>深渊尖塔 · 构筑流派与核心词条百科</h4>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={() => setActiveOverlay(null)}
                    >
                      关闭 (Esc)
                    </button>
                  </div>
                  <div className={styles.glossaryGrid}>
                    {Object.values(KEYWORD_GLOSSARY).map((kw) => (
                      <div key={kw.id} className={styles.glossaryItem}>
                        <strong style={{ color: kw.accent }}>{kw.name}</strong>
                        <p>{kw.description}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Shop Remove Card Overlay */}
            {activeOverlay === 'shop_remove' && run.shop && (
              <div className={styles.subOverlay} onClick={() => setActiveOverlay(null)}>
                <div className={styles.subOverlayBox} onClick={(e) => e.stopPropagation()}>
                  <div className={styles.subOverlayHeader}>
                    <h4>数据黑市删牌（花费 {run.shop.removePrice} 金币 · 永久移除 1 张）</h4>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={() => setActiveOverlay(null)}
                    >
                      取消
                    </button>
                  </div>
                  <div className={styles.deckGridCompact}>
                    {run.deck.map((card) => (
                      <CardTile
                        key={card.uid}
                        card={card}
                        compact
                        onClick={() => {
                          commitRun(removeCardAtShop(run, card.uid))
                          setActiveOverlay(null)
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Campfire Upgrade Overlay with Before/After Diff Preview */}
            {activeOverlay === 'campfire_upgrade' && (
              <div
                className={styles.subOverlay}
                onClick={() => {
                  setActiveOverlay(null)
                  setUpgradePreviewUid(null)
                }}
              >
                <div className={styles.subOverlayBox} onClick={(e) => e.stopPropagation()}>
                  <div className={styles.subOverlayHeader}>
                    <h4>锻造质变升级 · 点击预览升级前后差异</h4>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={() => {
                        setActiveOverlay(null)
                        setUpgradePreviewUid(null)
                      }}
                    >
                      取消
                    </button>
                  </div>

                  {upgradePreviewUid &&
                    (() => {
                      const target = run.deck.find((c) => c.uid === upgradePreviewUid)
                      if (!target) return null
                      const def = CARD_DEFS[target.defId] ?? getCardDef(target.defId)
                      if (!def) return null
                      return (
                        <div className={styles.upgradeCompareBox}>
                          <div className={styles.upgradeCompareCards}>
                            <CardTile card={target} />
                            <div className={styles.upgradeArrowCol}>
                              <span>→</span>
                              <small>{def.upgradeNote}</small>
                            </div>
                            <CardTile card={{ ...target, upgraded: true }} />
                          </div>
                          <div className={styles.upgradeCompareActions}>
                            <button
                              type="button"
                              className={styles.primaryBtn}
                              onClick={() => {
                                commitRun(campfireUpgradeCard(run, target.uid))
                                setActiveOverlay(null)
                                setUpgradePreviewUid(null)
                              }}
                            >
                              确认锻造升级为「{def.name}+」
                            </button>
                          </div>
                        </div>
                      )
                    })()}

                  <div className={styles.deckGridCompact}>
                    {run.deck
                      .filter((c) => !c.upgraded)
                      .map((card) => (
                        <CardTile
                          key={card.uid}
                          card={card}
                          compact
                          selected={upgradePreviewUid === card.uid}
                          onClick={() => setUpgradePreviewUid(card.uid)}
                        />
                      ))}
                  </div>
                </div>
              </div>
            )}

            {/* Campfire Purify Overlay */}
            {activeOverlay === 'campfire_purify' && (
              <div className={styles.subOverlay} onClick={() => setActiveOverlay(null)}>
                <div className={styles.subOverlayBox} onClick={(e) => e.stopPropagation()}>
                  <div className={styles.subOverlayHeader}>
                    <h4>维护营火提纯销毁（消耗 6 HP · 永久移除 1 张）</h4>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={() => setActiveOverlay(null)}
                    >
                      取消
                    </button>
                  </div>
                  <div className={styles.deckGridCompact}>
                    {run.deck.map((card) => (
                      <CardTile
                        key={card.uid}
                        card={card}
                        compact
                        onClick={() => {
                          commitRun(campfirePurifyCard(run, card.uid))
                          setActiveOverlay(null)
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </GameModal>
  )
}
