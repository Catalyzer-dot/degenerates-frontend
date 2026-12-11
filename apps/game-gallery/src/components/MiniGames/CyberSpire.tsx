import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import classNames from 'classnames'
import {
  Activity,
  Award,
  Biohazard,
  Coins,
  Cpu,
  Flame,
  FlaskConical,
  Heart,
  HelpCircle,
  Layers,
  Map as MapIcon,
  RotateCcw,
  Shield,
  ShoppingBag,
  Skull,
  Sparkles,
  Swords,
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
  buyShopCard,
  buyShopPotion,
  buyShopRelic,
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
  activatePotion,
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

const GAME_HINTS: readonly GameModalHint[] = [
  { keys: ['1-9'], label: '选牌/双击出牌' },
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

interface CardTileProps {
  card: CardInstance
  combat?: CombatState | null
  targetEnemy?: EnemyState | null
  playable?: boolean
  selected?: boolean
  hotkey?: number
  compact?: boolean
  price?: number
  canAfford?: boolean
  onClick?: () => void
  onKeywordClick?: (kw: KeywordId) => void
}

const CardTile: React.FC<CardTileProps> = ({
  card,
  combat,
  targetEnemy,
  playable = true,
  selected = false,
  hotkey,
  compact = false,
  price,
  canAfford = true,
  onClick,
  onKeywordClick,
}) => {
  const def = getCardDef(card.defId)
  const cost = getEffectiveCardCost(card)
  const desc = formatCardLiveDescription(card, combat, targetEnemy)
  const flags: string[] = []
  if (isCardInnate(card)) flags.push('固有')
  if (isCardRetain(card)) flags.push('保留')
  if (isCardExhaust(card) && def.type !== 'status') flags.push('消耗')

  return (
    <button
      type="button"
      className={classNames(styles.cardTile, {
        [styles.cardTileSelected]: selected,
        [styles.cardTileUnplayable]: !playable,
        [styles.cardTileCompact]: compact,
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
    >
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

      <div className={styles.cardMetaRow}>
        <span className={styles.cardTypeTag}>{TYPE_LABEL[def.type]}</span>
        <span className={styles.cardArchetypeTag}>{ARCHETYPE_LABEL[def.archetype]}</span>
        <span className={styles.cardRarityTag}>{RARITY_LABEL[def.rarity]}</span>
      </div>

      <p className={styles.cardDesc}>{desc}</p>

      {(flags.length > 0 || def.keywords.length > 0) && !compact && (
        <div className={styles.cardFooterTags}>
          {flags.map((flag) => (
            <span key={flag} className={styles.cardFlagPill}>
              {flag}
            </span>
          ))}
          {onKeywordClick &&
            def.keywords.slice(0, 2).map((kw) => (
              <span
                key={kw}
                role="button"
                tabIndex={-1}
                className={styles.cardKeywordPill}
                onClick={(e) => {
                  e.stopPropagation()
                  onKeywordClick(kw)
                }}
              >
                {KEYWORD_GLOSSARY[kw].short}
              </span>
            ))}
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

  const renderNodeIcon = (type: MapNodeType) => {
    switch (type) {
      case 'combat':
        return <Swords size={14} />
      case 'elite':
        return <Skull size={14} />
      case 'shop':
        return <ShoppingBag size={14} />
      case 'campfire':
        return <Flame size={14} />
      case 'event':
        return <Sparkles size={14} />
      case 'boss':
        return <Cpu size={16} />
    }
  }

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
            {/* Act divider lines */}
            <line
              x1={padX + 3.5 * floorStepX}
              y1={12}
              x2={padX + 3.5 * floorStepX}
              y2={svgHeight - 12}
              stroke="rgba(168, 85, 247, 0.2)"
              strokeDasharray="4 4"
            />
            <line
              x1={padX + 7.5 * floorStepX}
              y1={12}
              x2={padX + 7.5 * floorStepX}
              y2={svgHeight - 12}
              stroke="rgba(225, 29, 72, 0.25)"
              strokeDasharray="4 4"
            />

            {run.map.map((node) => {
              const from = nodePos.get(node.id)
              if (!from) return null
              return node.nextIds.map((nextId) => {
                const to = nodePos.get(nextId)
                if (!to) return null
                const isActiveEdge = node.id === run.currentNodeId && reachableIds.has(nextId)
                const isVisitedPath = node.visited && run.map.find((m) => m.id === nextId)?.visited
                return (
                  <line
                    key={`${node.id}->${nextId}`}
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                    stroke={
                      isActiveEdge
                        ? '#f43f5e'
                        : isVisitedPath
                          ? 'rgba(168, 85, 247, 0.65)'
                          : 'rgba(148, 163, 184, 0.22)'
                    }
                    strokeWidth={isActiveEdge ? 2.4 : isVisitedPath ? 2 : 1.3}
                    strokeDasharray={isActiveEdge ? '5 3' : undefined}
                  />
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
                {renderNodeIcon(node.type)}
                <span className={styles.mapNodeFloor}>F{node.floor}</span>
                <span className={styles.mapNodeLabel}>{NODE_TYPE_META[node.type].short}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className={styles.mapLegend}>
        <span>
          <Swords size={12} /> 战斗
        </span>
        <span>
          <Skull size={12} /> 精英（掉遗物）
        </span>
        <span>
          <ShoppingBag size={12} /> 数据黑市
        </span>
        <span>
          <Flame size={12} /> 维护营火
        </span>
        <span>
          <Sparkles size={12} /> 暗网奇遇
        </span>
        <span>
          <Cpu size={12} /> 主脑 BOSS
        </span>
      </div>
    </div>
  )
}

export const CyberSpire: React.FC<CyberSpireProps> = ({ onClose }) => {
  const [savedPromptRun, setSavedPromptRun] = useState<RunState | null>(() => loadSavedRunState())
  const [run, setRun] = useState<RunState>(() => savedPromptRun ?? createNewRun())
  const [showResumeGate, setShowResumeGate] = useState<boolean>(() => savedPromptRun !== null)
  const [highScore, setHighScore] = useState<number>(() => readMiniGameHighScore('spire') ?? 0)

  const [selectedCardUid, setSelectedCardUid] = useState<string | null>(null)
  const [selectedEnemyUid, setSelectedEnemyUid] = useState<string | null>(null)
  const [activeOverlay, setActiveOverlay] = useState<OverlayKind>(null)
  const [inspectedKeyword, setInspectedKeyword] = useState<KeywordId | null>(null)
  const [inspectedRelicId, setInspectedRelicId] = useState<string | null>(null)
  const [upgradePreviewUid, setUpgradePreviewUid] = useState<string | null>(null)

  const lastRecordedScoreRef = useRef<number>(highScore)

  // Commit state transition + persist auto-save & update high score safely
  const commitRun = useCallback((nextRun: RunState) => {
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
  }, [])

  const handleStartFreshRun = useCallback(() => {
    clearSavedRunState()
    const fresh = createNewRun()
    setSavedPromptRun(null)
    setShowResumeGate(false)
    setSelectedCardUid(null)
    setSelectedEnemyUid(null)
    setActiveOverlay(null)
    setInspectedKeyword(null)
    setInspectedRelicId(null)
    setUpgradePreviewUid(null)
    commitRun(fresh)
  }, [commitRun])

  const handleResumeSavedRun = useCallback(() => {
    if (savedPromptRun) {
      setRun(savedPromptRun)
    }
    setShowResumeGate(false)
  }, [savedPromptRun])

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

  const selectedCard = useMemo(() => {
    if (!run.combat || !effectiveSelectedCardUid) return null
    return run.combat.hand.find((c) => c.uid === effectiveSelectedCardUid) ?? null
  }, [run.combat, effectiveSelectedCardUid])

  const targetedEnemy = useMemo(() => {
    if (!run.combat || !effectiveEnemyUid) return null
    return run.combat.enemies.find((e) => e.uid === effectiveEnemyUid) ?? null
  }, [run.combat, effectiveEnemyUid])

  const handlePlaySelectedOrCard = useCallback(
    (cardUid: string, explicitEnemyUid?: string | null) => {
      if (run.phase !== 'combat' || !run.combat) return
      const card = run.combat.hand.find((c) => c.uid === cardUid)
      if (!card || !isCardPlayable(card, run.combat)) return
      const targetUid = explicitEnemyUid ?? effectiveEnemyUid
      const next = playCard(run, cardUid, targetUid)
      setSelectedCardUid(null)
      commitRun(next)
    },
    [run, effectiveEnemyUid, commitRun]
  )

  const handleCardClick = useCallback(
    (card: CardInstance) => {
      if (run.phase !== 'combat' || !run.combat) return
      const playable = isCardPlayable(card, run.combat)
      if (!playable) {
        setSelectedCardUid((prev) => (prev === card.uid ? null : card.uid))
        return
      }
      // Two-step confirmation: 1st tap selects & inspects, 2nd tap plays!
      if (effectiveSelectedCardUid === card.uid) {
        handlePlaySelectedOrCard(card.uid)
      } else {
        setSelectedCardUid(card.uid)
      }
    },
    [run.phase, run.combat, effectiveSelectedCardUid, handlePlaySelectedOrCard]
  )

  const handleEnemyClick = useCallback(
    (enemy: EnemyState) => {
      if (enemy.hp <= 0) return
      setSelectedEnemyUid(enemy.uid)
      if (selectedCard && run.combat) {
        const def = getCardDef(selectedCard.defId)
        if (def.target === 'enemy' && isCardPlayable(selectedCard, run.combat)) {
          handlePlaySelectedOrCard(selectedCard.uid, enemy.uid)
        }
      }
    },
    [selectedCard, run.combat, handlePlaySelectedOrCard]
  )

  const handleEndTurn = useCallback(() => {
    if (run.phase !== 'combat' || !run.combat) return
    if (run.combat.pendingSelection !== null) return
    setSelectedCardUid(null)
    commitRun(endPlayerTurn(run))
  }, [run, commitRun])

  // Keyboard shortcuts (1-9, Enter, Tab, E/Space, M, D, Esc priority)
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
        if (effectiveSelectedCardUid) {
          setSelectedCardUid(null)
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

      if (e.key >= '1' && e.key <= '9') {
        const idx = Number.parseInt(e.key, 10) - 1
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
        }
        return
      }

      if ((lower === 'e' || e.key === ' ') && !e.repeat) {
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
    inspectedKeyword,
    inspectedRelicId,
    onClose,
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
        className={styles.headerToolBtn}
        onClick={handleStartFreshRun}
        title="开启新征程"
      >
        <RotateCcw size={14} />
        <span>重开</span>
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
      hints={GAME_HINTS}
      className={styles.spireModal}
      bodyClassName={styles.spireModalBody}
      onClose={onClose}
    >
      <div className={styles.spireShell} data-phase={run.phase} data-act={run.act}>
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
                      <Sparkles size={11} />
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
                {inspectedKeyword && (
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
                <div className={styles.combatStage}>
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
                  <div className={styles.arenaRow}>
                    {/* Player Unit Panel */}
                    <div className={styles.playerUnitCard}>
                      <div className={styles.unitHeader}>
                        <div>
                          <span className={styles.unitRole}>潜行终端 · OPERATOR</span>
                          <h4 className={styles.unitName}>矩阵构筑者</h4>
                        </div>
                        <div className={styles.energyOrb} aria-label="当前算力">
                          <Zap size={14} />
                          <span className={styles.energyVal}>{run.combat.player.energy}</span>
                          <span className={styles.energyMax}>/{run.combat.player.maxEnergy}</span>
                        </div>
                      </div>

                      <div className={styles.hpBarWrap}>
                        <div className={styles.hpTrack}>
                          <div
                            className={styles.hpFillPlayer}
                            style={{
                              width: `${Math.max(0, Math.min(100, (run.hp / run.maxHp) * 100))}%`,
                            }}
                          />
                        </div>
                        <span className={styles.hpText}>
                          HP {run.hp} / {run.maxHp}
                        </span>
                      </div>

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

                        return (
                          <div
                            key={enemy.uid}
                            role="button"
                            tabIndex={alive ? 0 : -1}
                            className={classNames(styles.enemyCard, {
                              [styles.enemyCardTargeted]: isTarget,
                              [styles.enemyCardDead]: !alive,
                              [styles.enemyCardBoss]: enemy.isBoss,
                              [styles.enemyCardElite]: enemy.isElite,
                            })}
                            data-enemy-id={enemy.templateId}
                            data-enemy-boss={enemy.isBoss ? 'true' : 'false'}
                            data-enemy-elite={enemy.isElite ? 'true' : 'false'}
                            data-targeted={isTarget ? 'true' : 'false'}
                            onClick={() => handleEnemyClick(enemy)}
                            onKeyDown={(e) => {
                              if ((e.key === 'Enter' || e.key === ' ') && alive) {
                                e.preventDefault()
                                handleEnemyClick(enemy)
                              }
                            }}
                          >
                            {/* Transparent Real-Time Dynamic Intent Capsule */}
                            {alive ? (
                              <div
                                className={classNames(styles.intentCapsule, {
                                  [styles.intentAttack]: intent.totalDamage > 0,
                                  [styles.intentDefend]:
                                    intent.totalDamage === 0 && intent.blockGain > 0,
                                  [styles.intentDebuff]:
                                    intent.totalDamage === 0 && intent.blockGain === 0,
                                })}
                                data-intent-kind={intent.kind}
                                data-intent-lethal={isLethal ? 'true' : 'false'}
                              >
                                <span className={styles.intentLabel}>{intent.label}</span>
                                {intent.totalDamage > 0 && (
                                  <span className={styles.intentDmg}>
                                    <Swords size={12} />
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

                            <div className={styles.enemyHeader}>
                              <div>
                                <span className={styles.unitRole}>{enemy.role}</span>
                                <h4 className={styles.unitName}>{enemy.name}</h4>
                              </div>
                              {isTarget && <span className={styles.targetBadge}>目标</span>}
                            </div>

                            <div className={styles.hpBarWrap}>
                              <div className={styles.hpTrack}>
                                <div
                                  className={styles.hpFillEnemy}
                                  style={{
                                    width: `${Math.max(0, Math.min(100, (enemy.hp / enemy.maxHp) * 100))}%`,
                                  }}
                                />
                              </div>
                              <span className={styles.hpText}>
                                HP {enemy.hp} / {enemy.maxHp}
                              </span>
                            </div>

                            <div className={styles.statusPillRow}>
                              {enemy.block > 0 && (
                                <button
                                  type="button"
                                  className={classNames(styles.statusPill, styles.statusBlock)}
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
                  {selectedCard && (
                    <div className={styles.selectedCardBar}>
                      <div className={styles.selectedCardInfo}>
                        <strong>
                          {getCardDef(selectedCard.defId).name}
                          {selectedCard.upgraded ? '+' : ''}
                        </strong>
                        <span>
                          {formatCardLiveDescription(selectedCard, run.combat, targetedEnemy)}
                        </span>
                      </div>
                      <div className={styles.selectedCardActions}>
                        {isCardPlayable(selectedCard, run.combat) ? (
                          <button
                            type="button"
                            className={styles.playConfirmBtn}
                            onClick={() => handlePlaySelectedOrCard(selectedCard.uid)}
                          >
                            {getCardDef(selectedCard.defId).target === 'enemy' && targetedEnemy
                              ? `对「${targetedEnemy.name}」打出`
                              : '确认打出'}
                          </button>
                        ) : (
                          <span className={styles.cannotPlayNote}>
                            {getCardDef(selectedCard.defId).type === 'status'
                              ? '状态废牌不可打出'
                              : '算力不足'}
                          </span>
                        )}
                        <button
                          type="button"
                          className={styles.cancelSelectBtn}
                          onClick={() => setSelectedCardUid(null)}
                        >
                          取消
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Hand Dock + Piles + End Turn */}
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

                    <div className={styles.handTray} aria-label="当前手牌">
                      {run.combat.hand.length === 0 ? (
                        <div className={styles.emptyHandMsg}>手牌已打空 · 点击结束回合</div>
                      ) : (
                        run.combat.hand.map((card, idx) => (
                          <CardTile
                            key={card.uid}
                            card={card}
                            combat={run.combat}
                            targetEnemy={targetedEnemy}
                            playable={isCardPlayable(card, run.combat!)}
                            selected={effectiveSelectedCardUid === card.uid}
                            hotkey={idx < 9 ? idx + 1 : undefined}
                            onClick={() => handleCardClick(card)}
                            onKeywordClick={(kw) => setInspectedKeyword(kw)}
                          />
                        ))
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
                          className={styles.pileMiniBtn}
                          onClick={() => setActiveOverlay('discard')}
                        >
                          弃牌 {run.combat.discardPile.length}
                        </button>
                        <button
                          type="button"
                          className={styles.pileMiniBtn}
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
                          onClick={() => commitRun(claimRewardRelic(run))}
                        >
                          <Sparkles size={15} />
                          <span>
                            {run.reward.relicClaimed
                              ? `已装备：${run.reward.relicOffer.name}`
                              : `领取遗物：${run.reward.relicOffer.name}（${run.reward.relicOffer.shortEffect}）`}
                          </span>
                        </button>
                      )}

                      {run.reward.potionOffer && (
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
                              <strong>{relic.name}</strong>
                              <span className={styles.bossRelicShort}>{relic.shortEffect}</span>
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
                              onKeywordClick={(kw) => setInspectedKeyword(kw)}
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
                            onKeywordClick={(kw) => setInspectedKeyword(kw)}
                          />
                        </div>
                      ))}
                    </div>

                    <div className={styles.shopSideShelf}>
                      <div className={styles.shelfBlock}>
                        <h4 className={styles.sectionTitle}>黑市遗物</h4>
                        {run.shop.relics.map((ro) => {
                          const relic = RELIC_DEFS[ro.relicId]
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
                              <div>
                                <strong>{relic.name}</strong>
                                <span>{relic.shortEffect}</span>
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
                        <CardTile
                          key={card.uid}
                          card={card}
                          compact
                          onKeywordClick={(kw) => setInspectedKeyword(kw)}
                        />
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
                      const def = CARD_DEFS[target.defId]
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
