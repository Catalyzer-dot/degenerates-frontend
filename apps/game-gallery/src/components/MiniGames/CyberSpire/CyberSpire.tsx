import React, { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import classNames from 'classnames'
import {
  AlertTriangle,
  ArrowUpCircle,
  Award,
  Biohazard,
  BookOpen,
  Check,
  ChevronRight,
  Clock,
  Coins,
  Cpu,
  Crosshair,
  Flame,
  Heart,
  HelpCircle,
  Layers,
  Play,
  RefreshCw,
  RotateCcw,
  Shield,
  ShoppingBag,
  Skull,
  Sparkles,
  Swords,
  Trash2,
  X,
  Zap,
} from 'lucide-react'
import {
  GameModal,
  readMiniGameHighScore,
  writeMiniGameHighScore,
  type GameModalHint,
} from '../shared'
import {
  CARDS,
  CHIPS,
  FINAL_BOSS_BRIEF,
  KEYWORD_GLOSSARY,
  PROTOCOLS,
  PROTOCOL_LIST,
  RELICS,
  SPIRE_MAX_CHIP_SLOTS,
  SPIRE_TOTAL_FLOORS,
  getCardVariant,
} from './data.ts'
import {
  buyShopCard,
  buyShopChip,
  buyShopRelic,
  campfireRest,
  campfireUpgradeCard,
  claimRewardBossRelic,
  claimRewardCard,
  claimRewardChip,
  claimRewardRelic,
  clearRunSave,
  computeCardPreview,
  computeEnemyIntentDamage,
  computeRunScore,
  computeRunScoreBreakdown,
  discardChip,
  endPlayerTurn,
  enterMapNode,
  finishMystery,
  finishMysteryDeckPick,
  getAvailableMapNodeIds,
  getLivingEnemies,
  leaveShop,
  loadRunSave,
  playCard,
  proceedFromReward,
  purgeCardInShop,
  resolveHandChoice,
  resolveMysteryChoice,
  resolveMysteryDeckPick,
  saveRunState,
  shuffleDeterministic,
  skipRewardCard,
  skipRewardChip,
  startNewRun,
  activateChip,
} from './engine.ts'
import type {
  CardInstance,
  CardType,
  EnemyState,
  KeywordMeta,
  MapNode,
  MapNodeType,
  ProtocolId,
  RunState,
} from './types.ts'
import styles from './CyberSpire.module.scss'

interface CyberSpireProps {
  onClose: () => void
}

type PileInspectorKind = 'deck' | 'draw' | 'discard' | 'exhaust' | null

const MODAL_HINTS: readonly GameModalHint[] = [
  { keys: ['1-9'], label: '选牌 / 出牌' },
  { keys: ['E', 'Space'], label: '结束回合' },
  { keys: ['Esc'], label: '取消选定' },
]

const CARD_TYPE_LABEL: Record<CardType, string> = {
  attack: '攻击',
  skill: '技能',
  power: '能力',
  status: '状态',
}

const NODE_META: Record<MapNodeType, { label: string; short: string }> = {
  combat: { label: '常规遭遇', short: '战斗' },
  elite: { label: '精英拦截', short: '精英' },
  campfire: { label: '营火终端', short: '营火' },
  shop: { label: '暗网黑市', short: '黑市' },
  mystery: { label: '未知契约', short: '事件' },
  boss: { label: '主脑守关', short: 'BOSS' },
}

const CardEmblemSvg: React.FC<{ cardType: CardType; archetype: string }> = ({
  cardType,
  archetype,
}) => {
  if (cardType === 'attack') {
    return (
      <svg className={styles.cardEmblemSvg} viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <polygon
          points="18,3 31,18 18,33 5,18"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeOpacity="0.4"
        />
        <path
          d="M11 25L25 11M25 11H16.5M25 11V19.5"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }
  if (cardType === 'skill') {
    return (
      <svg className={styles.cardEmblemSvg} viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path
          d="M18 4L29 9V17.5C29 24.5 24 29.8 18 32C12 29.8 7 24.5 7 17.5V9L18 4Z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeOpacity="0.85"
        />
        <circle
          cx="18"
          cy="17.5"
          r={archetype === 'malware' ? 5 : 4}
          stroke="currentColor"
          strokeWidth="1.6"
        />
      </svg>
    )
  }
  if (cardType === 'power') {
    return (
      <svg className={styles.cardEmblemSvg} viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <polygon
          points="18,3 30,10 30,26 18,33 6,26 6,10"
          stroke="currentColor"
          strokeWidth="1.8"
        />
        <polygon points="18,10 24,18 18,26 12,18" fill="currentColor" fillOpacity="0.45" />
      </svg>
    )
  }
  return (
    <svg className={styles.cardEmblemSvg} viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <rect x="7" y="7" width="22" height="22" rx="4" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M13 13L23 23M23 13L13 23"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}

const NodeTypeIcon: React.FC<{ type: MapNodeType; size?: number }> = ({ type, size = 15 }) => {
  switch (type) {
    case 'combat':
      return <Swords size={size} />
    case 'elite':
      return <Skull size={size} />
    case 'campfire':
      return <Flame size={size} />
    case 'shop':
      return <ShoppingBag size={size} />
    case 'mystery':
      return <HelpCircle size={size} />
    case 'boss':
      return <Award size={size} />
  }
}

interface CardTileProps {
  card: CardInstance
  runState?: RunState
  targetEnemyId?: string | null
  selected?: boolean
  disabled?: boolean
  compact?: boolean
  hotkey?: number
  price?: number
  onSale?: boolean
  onClick?: () => void
  onKeywordClick?: (keywordId: KeywordMeta['id']) => void
}

const CardTile: React.FC<CardTileProps> = ({
  card,
  runState,
  targetEnemyId,
  selected = false,
  disabled = false,
  compact = false,
  hotkey,
  price,
  onSale = false,
  onClick,
  onKeywordClick,
}) => {
  const def = CARDS[card.cardId]
  const variant = getCardVariant(card.cardId, card.upgraded)
  const preview = useMemo(
    () => (runState?.combat ? computeCardPreview(runState, card, targetEnemyId) : null),
    [runState, card, targetEnemyId]
  )

  const playable = preview ? preview.playable && !disabled : !disabled
  const dmgTrend =
    preview && preview.damage !== null && preview.baseDamage !== null
      ? preview.damage > preview.baseDamage
        ? 'boosted'
        : preview.damage < preview.baseDamage
          ? 'weakened'
          : 'normal'
      : 'normal'

  const blockTrend =
    preview && preview.block !== null && preview.baseBlock !== null
      ? preview.block > preview.baseBlock
        ? 'boosted'
        : preview.block < preview.baseBlock
          ? 'weakened'
          : 'normal'
      : 'normal'

  const isUnplayableCard = variant.keywords.includes('unplayable')

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      onClick={() => {
        if (!disabled && onClick) onClick()
      }}
      onKeyDown={(e) => {
        if (!disabled && onClick && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          onClick()
        }
      }}
      data-card-id={card.cardId}
      data-card-type={def.type}
      data-rarity={def.rarity}
      data-upgraded={String(card.upgraded)}
      data-playable={String(playable)}
      className={classNames(styles.cardTile, styles[`cardType_${def.type}`], {
        [styles.cardTileUpgraded]: card.upgraded,
        [styles.cardTileSelected]: selected,
        [styles.cardTilePlayable]: runState?.combat && playable,
        [styles.cardTileDisabled]: disabled || (runState?.combat && !playable),
        [styles.cardTileCompact]: compact,
        [styles.cardTileOverclockReady]: preview?.overclockActive,
      })}
    >
      <div className={styles.cardHeader}>
        <span
          className={classNames(styles.cardCost, { [styles.cardCostUnplayable]: isUnplayableCard })}
        >
          {isUnplayableCard ? '—' : variant.cost}
        </span>
        <span className={styles.cardName}>
          {def.name}
          {card.upgraded && <span className={styles.upgradePlus}>+</span>}
        </span>
        {hotkey !== undefined && <span className={styles.cardHotkey}>{hotkey}</span>}
      </div>

      <div className={styles.cardArtBand}>
        <CardEmblemSvg cardType={def.type} archetype={def.archetype} />
        <span className={styles.cardTypeTag}>{CARD_TYPE_LABEL[def.type]}</span>
        {preview?.overclockActive && (
          <span className={styles.overclockPill}>
            <Zap size={10} />
            超频
          </span>
        )}
      </div>

      {/* Live dynamic damage / block preview badges in combat */}
      {preview && (preview.damage !== null || preview.block !== null) && (
        <div className={styles.cardLiveStats}>
          {preview.damage !== null && (
            <span className={classNames(styles.liveStatChip, styles[`trend_${dmgTrend}`])}>
              <Swords size={11} />
              {preview.hits > 1 ? `${preview.damage}×${preview.hits}` : preview.damage}
            </span>
          )}
          {preview.block !== null && (
            <span className={classNames(styles.liveStatChip, styles[`trend_${blockTrend}`])}>
              <Shield size={11} />
              {preview.block}
            </span>
          )}
        </div>
      )}

      <p className={styles.cardDesc}>{variant.description}</p>

      {variant.keywords.length > 0 && (
        <div className={styles.cardKeywords}>
          {variant.keywords.map((kw) => (
            <button
              key={kw}
              type="button"
              className={styles.keywordChip}
              onClick={(e) => {
                e.stopPropagation()
                onKeywordClick?.(kw)
              }}
            >
              {KEYWORD_GLOSSARY[kw]?.label ?? kw}
            </button>
          ))}
        </div>
      )}

      {price !== undefined && (
        <div className={styles.cardPriceBar}>
          {onSale && <span className={styles.saleBadge}>50% OFF</span>}
          <span className={styles.priceValue}>
            <Coins size={11} />
            {price}
          </span>
        </div>
      )}
    </div>
  )
}

export const CyberSpire: React.FC<CyberSpireProps> = ({ onClose }) => {
  const [savedRun, setSavedRun] = useState<RunState | null>(() => loadRunSave())
  const [run, setRun] = useState<RunState | null>(null)
  const [highScore, setHighScore] = useState<number | null>(() => readMiniGameHighScore('spire'))

  // Interactive UI sub-states
  const [selectedCardUid, setSelectedCardUid] = useState<string | null>(null)
  const [selectedChipSlot, setSelectedChipSlot] = useState<number | null>(null)
  const [focusedEnemyUid, setFocusedEnemyUid] = useState<string | null>(null)
  const [inspectorPile, setInspectorPile] = useState<PileInspectorKind>(null)
  const [activeKeyword, setActiveKeyword] = useState<KeywordMeta['id'] | null>(null)
  const [activeRelicId, setActiveRelicId] = useState<string | null>(null)
  const [campfireMode, setCampfireMode] = useState<'menu' | 'upgrade'>('menu')
  const [upgradePreviewUid, setUpgradePreviewUid] = useState<string | null>(null)
  const [shopPurgeOpen, setShopPurgeOpen] = useState(false)

  const recordedEndRunRef = useRef<string | null>(null)

  const commitRunState = useCallback((next: RunState | null) => {
    setRun((prev) => {
      if (next && (!prev || prev.phase !== next.phase || prev.combat?.turn !== next.combat?.turn)) {
        setSelectedCardUid(null)
        setSelectedChipSlot(null)
        setShopPurgeOpen(false)
        setCampfireMode('menu')
        setUpgradePreviewUid(null)
      }
      return next
    })
    if (!next) return
    saveRunState(next)
    if (next.phase === 'victory' || next.phase === 'defeat') {
      const endKey = `${next.seed}_${next.floor}_${next.phase}`
      if (recordedEndRunRef.current !== endKey) {
        recordedEndRunRef.current = endKey
        const finalScore = computeRunScore(next)
        const updated = writeMiniGameHighScore('spire', finalScore)
        if (updated !== null) setHighScore(updated)
      }
      setSavedRun(null)
    } else {
      setSavedRun(next)
    }
  }, [])

  const updateRun = useCallback((updater: (prev: RunState) => RunState) => {
    setRun((prev) => {
      if (!prev) return prev
      const next = updater(prev)
      if (next === prev) return prev
      if (prev.phase !== next.phase || prev.combat?.turn !== next.combat?.turn) {
        setSelectedCardUid(null)
        setSelectedChipSlot(null)
        setShopPurgeOpen(false)
        setCampfireMode('menu')
        setUpgradePreviewUid(null)
      }
      saveRunState(next)
      if (next.phase === 'victory' || next.phase === 'defeat') {
        const endKey = `${next.seed}_${next.floor}_${next.phase}`
        if (recordedEndRunRef.current !== endKey) {
          recordedEndRunRef.current = endKey
          const finalScore = computeRunScore(next)
          const updated = writeMiniGameHighScore('spire', finalScore)
          if (updated !== null) setHighScore(updated)
        }
        setSavedRun(null)
      } else {
        setSavedRun(next)
      }
      return next
    })
  }, [])

  const activeTargetEnemyUid = useMemo(() => {
    if (!run?.combat) return null
    const living = getLivingEnemies(run.combat)
    if (living.length === 0) return null
    if (focusedEnemyUid && living.some((e) => e.uid === focusedEnemyUid)) {
      return focusedEnemyUid
    }
    return living[0].uid
  }, [run, focusedEnemyUid])

  const handleStartNewRun = useCallback(
    (protocolId: ProtocolId) => {
      recordedEndRunRef.current = null
      clearRunSave()
      const fresh = startNewRun(protocolId)
      commitRunState(fresh)
      setInspectorPile(null)
      setActiveKeyword(null)
      setActiveRelicId(null)
    },
    [commitRunState]
  )

  const handleResumeSavedRun = useCallback(() => {
    if (!savedRun) return
    recordedEndRunRef.current = null
    commitRunState(savedRun)
  }, [savedRun, commitRunState])

  const handleReturnToTitle = useCallback(() => {
    commitRunState(null)
    setSelectedCardUid(null)
    setSelectedChipSlot(null)
    setInspectorPile(null)
  }, [commitRunState])

  const handleCardClick = useCallback(
    (card: CardInstance) => {
      if (!run?.combat || run.combat.outcome !== 'ongoing') return

      // If waiting on discard/exhaust hand choice, clicking any hand card resolves it
      if (run.combat.pendingChoice) {
        updateRun((prev) => resolveHandChoice(prev, card.uid))
        return
      }

      const def = CARDS[card.cardId]
      const preview = computeCardPreview(run, card, activeTargetEnemyUid)
      if (!preview.playable) return

      setSelectedChipSlot(null)
      const living = getLivingEnemies(run.combat)

      if (def.target === 'single' && living.length > 1) {
        if (selectedCardUid === card.uid) {
          // Second click on already-armed card fires at focused target
          updateRun((prev) => playCard(prev, card.uid, activeTargetEnemyUid))
          setSelectedCardUid(null)
        } else {
          setSelectedCardUid(card.uid)
        }
        return
      }

      // Single enemy or non-targeted card: play immediately!
      setSelectedCardUid(null)
      updateRun((prev) => playCard(prev, card.uid, living[0]?.uid ?? null))
    },
    [run, activeTargetEnemyUid, selectedCardUid, updateRun]
  )

  const handleEnemyClick = useCallback(
    (enemy: EnemyState) => {
      if (!run?.combat || enemy.hp <= 0 || run.combat.outcome !== 'ongoing') return
      setFocusedEnemyUid(enemy.uid)

      if (selectedChipSlot !== null) {
        updateRun((prev) => activateChip(prev, selectedChipSlot, enemy.uid))
        setSelectedChipSlot(null)
        return
      }

      if (selectedCardUid) {
        updateRun((prev) => playCard(prev, selectedCardUid, enemy.uid))
        setSelectedCardUid(null)
      }
    },
    [run, selectedCardUid, selectedChipSlot, updateRun]
  )

  const handleChipClick = useCallback(
    (slotIdx: number) => {
      if (!run?.combat || run.combat.outcome !== 'ongoing' || run.combat.pendingChoice) return
      const chipId = run.chips[slotIdx]
      if (!chipId) return
      const chip = CHIPS[chipId]
      const living = getLivingEnemies(run.combat)

      setSelectedCardUid(null)
      if (chip.target === 'single' && living.length > 1) {
        setSelectedChipSlot((prev) => (prev === slotIdx ? null : slotIdx))
        return
      }
      updateRun((prev) => activateChip(prev, slotIdx, living[0]?.uid ?? null))
    },
    [run, updateRun]
  )

  const handleEndTurn = useCallback(() => {
    if (!run?.combat || run.combat.outcome !== 'ongoing' || run.combat.pendingChoice) return
    setSelectedCardUid(null)
    setSelectedChipSlot(null)
    updateRun((prev) => endPlayerTurn(prev))
  }, [run, updateRun])

  // Keyboard shortcuts during combat (1-9 cards, E / Space end turn, Esc cancel selection/inspector)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return

      if (e.key === 'Escape') {
        if (inspectorPile) {
          e.preventDefault()
          e.stopPropagation()
          setInspectorPile(null)
          return
        }
        if (activeRelicId) {
          e.preventDefault()
          e.stopPropagation()
          setActiveRelicId(null)
          return
        }
        if (activeKeyword) {
          e.preventDefault()
          e.stopPropagation()
          setActiveKeyword(null)
          return
        }
        if (selectedCardUid || selectedChipSlot !== null) {
          e.preventDefault()
          e.stopPropagation()
          setSelectedCardUid(null)
          setSelectedChipSlot(null)
          return
        }
        return
      }

      if (!run?.combat || run.phase !== 'combat' || run.combat.outcome !== 'ongoing') return
      if (inspectorPile) return

      if (e.key >= '1' && e.key <= '9') {
        const idx = Number.parseInt(e.key, 10) - 1
        const card = run.combat.hand[idx]
        if (card) {
          e.preventDefault()
          handleCardClick(card)
        }
      } else if (e.key === 'e' || e.key === 'E' || e.key === ' ') {
        if (!run.combat.pendingChoice) {
          e.preventDefault()
          handleEndTurn()
        }
      }
    }

    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [
    run,
    inspectorPile,
    activeRelicId,
    activeKeyword,
    selectedCardUid,
    selectedChipSlot,
    handleCardClick,
    handleEndTurn,
  ])

  // Shuffled draw pile view (never spoils exact draw order)
  const inspectedCards = useMemo(() => {
    if (!run || !inspectorPile) return []
    if (inspectorPile === 'deck') return run.deck
    if (!run.combat) return []
    if (inspectorPile === 'draw') {
      return shuffleDeterministic(
        run.combat.drawPile,
        run.seed + run.combat.turn * 97 + run.combat.drawPile.length
      ).result
    }
    if (inspectorPile === 'discard') return run.combat.discardPile
    return run.combat.exhaustPile
  }, [run, inspectorPile])

  const hasPlayableCardLeft = useMemo(() => {
    if (!run?.combat || run.combat.outcome !== 'ongoing') return false
    return run.combat.hand.some((c) => computeCardPreview(run, c, activeTargetEnemyUid).playable)
  }, [run, activeTargetEnemyUid])

  const availableMapIds = useMemo(() => (run ? getAvailableMapNodeIds(run) : []), [run])

  const hasSubOverlayOpen = Boolean(
    inspectorPile || activeRelicId || activeKeyword || selectedCardUid || selectedChipSlot !== null
  )

  const headerActions = (
    <div className={styles.headerMetaActions}>
      {highScore !== null && (
        <span className={styles.highScorePill}>
          <Award size={13} />
          最高 {highScore.toLocaleString()}
        </span>
      )}
      {run && (
        <button
          type="button"
          className={styles.headerGhostBtn}
          onClick={handleReturnToTitle}
          title="返回职业协议选择"
        >
          <RotateCcw size={13} />
          <span>主菜单</span>
        </button>
      )}
    </div>
  )

  // ==========================================================================
  // Render Helpers
  // ==========================================================================

  const renderTitleScreen = () => (
    <div className={styles.titleScreen}>
      <div className={styles.heroBanner}>
        <div className={styles.heroBadge}>
          <Sparkles size={13} />
          <span>ROGUELIKE DECKBUILDER · 12 FLOOR DAG · 4 SYNERGIES</span>
        </div>
        <h3 className={styles.heroTitle}>矩阵尖塔 · Cyber Spire</h3>
        <p className={styles.heroSubtitle}>
          选择你的初始战术协议，在两幕 12 层分支尖塔中构筑跨流派化学反应，击溃终局主脑。
        </p>
      </div>

      {savedRun && (
        <div className={styles.resumeCard}>
          <div className={styles.resumeInfo}>
            <span className={styles.resumeLabel}>检测到未完成的远征存档</span>
            <div className={styles.resumeMeta}>
              <span>{PROTOCOLS[savedRun.protocolId].name}</span>
              <span>·</span>
              <span>
                第 {savedRun.floor}/{SPIRE_TOTAL_FLOORS} 层
              </span>
              <span>·</span>
              <span>
                HP {savedRun.hp}/{savedRun.maxHp}
              </span>
              <span>·</span>
              <span>{savedRun.deck.length} 张牌</span>
            </div>
          </div>
          <button type="button" className={styles.resumeBtn} onClick={handleResumeSavedRun}>
            <Play size={14} />
            <span>继续上次远征</span>
          </button>
        </div>
      )}

      <div className={styles.protocolGrid}>
        {PROTOCOL_LIST.map((proto) => {
          const relic = RELICS[proto.starterRelicId]
          const sigCards = proto.starterDeck.slice(8).map((id) => CARDS[id]?.name ?? id)
          const protoStyle = {
            '--proto-accent': proto.accent,
            '--proto-rgb': proto.accentRgb,
          } as CSSProperties

          return (
            <div
              key={proto.id}
              style={protoStyle}
              className={styles.protocolCard}
              data-protocol-id={proto.id}
            >
              <div className={styles.protocolTop}>
                <div>
                  <h4 className={styles.protocolName}>{proto.name}</h4>
                  <span className={styles.protocolSub}>{proto.subtitle}</span>
                </div>
                <span className={styles.protocolHp}>
                  <Heart size={13} />
                  {proto.maxHp} HP
                </span>
              </div>

              <p className={styles.protocolSummary}>{proto.signatureSummary}</p>

              <div className={styles.protocolRelicBox}>
                <span className={styles.protocolRelicTag}>
                  <Cpu size={12} />
                  起始遗物：{relic.name}
                </span>
                <p className={styles.protocolRelicDesc}>{relic.description}</p>
              </div>

              <div className={styles.protocolCardsRow}>
                <span className={styles.protocolCardsLabel}>核心起手：</span>
                {sigCards.map((name) => (
                  <span key={name} className={styles.miniCardPill}>
                    {name}
                  </span>
                ))}
              </div>

              <button
                type="button"
                className={styles.startProtocolBtn}
                onClick={() => handleStartNewRun(proto.id)}
              >
                <span>以此协议开启远征</span>
                <ChevronRight size={15} />
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )

  const renderTopHud = (currentRun: RunState) => (
    <div className={styles.topHud}>
      <div className={styles.hudPrimary}>
        <span className={styles.hudProtocol}>{PROTOCOLS[currentRun.protocolId].name}</span>
        <span className={styles.hudFloor}>
          第 {currentRun.act} 幕 · {currentRun.floor}/{SPIRE_TOTAL_FLOORS} 层
        </span>
        <span className={classNames(styles.hudStat, styles.hudHp)}>
          <Heart size={13} />
          {currentRun.hp}/{currentRun.maxHp}
        </span>
        <span className={classNames(styles.hudStat, styles.hudGold)}>
          <Coins size={13} />
          {currentRun.gold}
        </span>
        <button
          type="button"
          className={styles.hudDeckBtn}
          onClick={() => setInspectorPile('deck')}
        >
          <Layers size={13} />
          <span>牌库 {currentRun.deck.length}</span>
        </button>
      </div>

      <div className={styles.hudSecondary}>
        {/* Relics Strip */}
        <div className={styles.relicStrip} aria-label="已拥有遗物">
          {currentRun.relics.map((relicId) => {
            const relic = RELICS[relicId]
            const count = currentRun.relicTriggerCounts[relicId] ?? 0
            return (
              <button
                key={relicId}
                type="button"
                data-relic-id={relicId}
                className={classNames(styles.relicBadge, {
                  [styles.relicBadgeActive]: activeRelicId === relicId,
                  [styles.relicBadgeBoss]: relic?.rarity === 'boss',
                })}
                onClick={() => setActiveRelicId((prev) => (prev === relicId ? null : relicId))}
                title={`${relic?.name ?? relicId}：${relic?.description ?? ''}`}
              >
                <Cpu size={12} />
                <span>{relic?.name ?? relicId}</span>
                {count > 0 && <em className={styles.relicCount}>{count}</em>}
              </button>
            )
          })}
        </div>

        {/* 2-Slot Tactical Chips */}
        <div className={styles.chipTray} aria-label="战术消耗芯片槽">
          {Array.from({ length: SPIRE_MAX_CHIP_SLOTS }).map((_, slotIdx) => {
            const chipId = currentRun.chips[slotIdx]
            if (!chipId) {
              return (
                <span key={`empty-${slotIdx}`} className={styles.chipSlotEmpty}>
                  空芯片槽
                </span>
              )
            }
            const chip = CHIPS[chipId]
            const canUse = currentRun.phase === 'combat' && !currentRun.combat?.pendingChoice
            return (
              <div
                key={`${chipId}-${slotIdx}`}
                data-chip-id={chipId}
                className={classNames(styles.chipSlot, {
                  [styles.chipSlotUsable]: canUse,
                  [styles.chipSlotSelected]: selectedChipSlot === slotIdx,
                })}
              >
                <button
                  type="button"
                  className={styles.chipUseBtn}
                  disabled={!canUse}
                  onClick={() => handleChipClick(slotIdx)}
                  title={`${chip.name}：${chip.description}`}
                >
                  <Zap size={11} />
                  <span>{chip.name}</span>
                </button>
                <button
                  type="button"
                  className={styles.chipDiscardBtn}
                  onClick={() => updateRun((prev) => discardChip(prev, slotIdx))}
                  title="丢弃芯片腾出槽位"
                  aria-label={`丢弃${chip.name}`}
                >
                  <X size={10} />
                </button>
              </div>
            )
          })}
        </div>
      </div>

      {/* Relic detail bar when clicked */}
      {activeRelicId && RELICS[activeRelicId] && (
        <div className={styles.infoDrawer}>
          <div className={styles.infoDrawerContent}>
            <Cpu size={14} />
            <strong>{RELICS[activeRelicId].name}</strong>
            <span>{RELICS[activeRelicId].description}</span>
            {(currentRun.relicTriggerCounts[activeRelicId] ?? 0) > 0 && (
              <em>本局累计触发 {currentRun.relicTriggerCounts[activeRelicId]} 次</em>
            )}
          </div>
          <button
            type="button"
            className={styles.infoCloseBtn}
            onClick={() => setActiveRelicId(null)}
          >
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  )

  const renderMapView = (currentRun: RunState) => {
    const showFinalBossBrief = currentRun.act === 2 || currentRun.floor >= 6
    const bossBrief = FINAL_BOSS_BRIEF[currentRun.finalBossId]
    const floors = Array.from({ length: SPIRE_TOTAL_FLOORS }, (_, idx) => SPIRE_TOTAL_FLOORS - idx)

    // Precompute SVG lines for DAG edges (viewBox 0 0 300 1200, each floor row is 100 units)
    const nodePos = new Map<string, { x: number; y: number }>()
    for (const node of currentRun.map) {
      const x = node.col === 0 ? 55 : node.col === 1 ? 150 : 245
      const y = (SPIRE_TOTAL_FLOORS - node.floor) * 76 + 38
      nodePos.set(node.id, { x, y })
    }
    const svgHeight = SPIRE_TOTAL_FLOORS * 76

    return (
      <div className={styles.mapContainer}>
        <div className={styles.mapHeaderRow}>
          <div>
            <h4 className={styles.sectionTitle}>
              {currentRun.act === 1
                ? '第一幕 · 外围防火墙（1-6 层）'
                : '第二幕 · 深渊内核（7-12 层）'}
            </h4>
            <p className={styles.sectionSub}>
              选择高亮可达节点继续攀塔；营火可休眠或锻造升级，黑市可删牌精简牌库。
            </p>
          </div>
          {showFinalBossBrief ? (
            <div className={styles.bossWarningBanner}>
              <div className={styles.bossWarningTitle}>
                <AlertTriangle size={14} />
                <span>终局主脑明牌预警：{bossBrief.name}</span>
                <em>{bossBrief.tag}</em>
              </div>
              <p>{bossBrief.mechanic}</p>
            </div>
          ) : (
            <div className={styles.bossHiddenBanner}>
              <Award size={14} />
              <span>击败第 6 层防火墙守卫后，将揭晓第 12 层终局主脑并解锁 Boss 核心遗物！</span>
            </div>
          )}
        </div>

        <div className={styles.mapScrollFrame}>
          <div className={styles.mapCanvas} style={{ height: `${svgHeight}px` }}>
            <svg
              className={styles.mapEdgesSvg}
              viewBox={`0 0 300 ${svgHeight}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {currentRun.map.map((from) =>
                from.nextIds.map((toId) => {
                  const p1 = nodePos.get(from.id)
                  const p2 = nodePos.get(toId)
                  if (!p1 || !p2) return null
                  const isActiveEdge =
                    from.id === currentRun.currentNodeId && availableMapIds.includes(toId)
                  const isVisitedEdge =
                    from.visited && currentRun.map.find((n) => n.id === toId)?.visited
                  return (
                    <line
                      key={`${from.id}-${toId}`}
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      className={classNames(styles.mapEdge, {
                        [styles.mapEdgeActive]: isActiveEdge,
                        [styles.mapEdgeVisited]: isVisitedEdge,
                      })}
                    />
                  )
                })
              )}
            </svg>

            {floors.map((floorNum) => {
              const rowNodes = currentRun.map.filter((n) => n.floor === floorNum)
              const topPx = (SPIRE_TOTAL_FLOORS - floorNum) * 76
              return (
                <div key={floorNum} className={styles.mapFloorRow} style={{ top: `${topPx}px` }}>
                  <span className={styles.mapFloorLabel}>F{floorNum}</span>
                  {rowNodes.map((node: MapNode) => {
                    const isCurrent = currentRun.currentNodeId === node.id
                    const isAvailable = availableMapIds.includes(node.id)
                    const nodeState = isCurrent
                      ? 'current'
                      : isAvailable
                        ? 'available'
                        : node.visited
                          ? 'visited'
                          : 'locked'
                    const leftPct = node.col === 0 ? 18.3 : node.col === 1 ? 50 : 81.7
                    const bossSubLabel =
                      node.floor === 6
                        ? '防火墙守卫'
                        : node.floor === 12
                          ? showFinalBossBrief
                            ? bossBrief.name.split('·')[0]
                            : '终局主脑'
                          : NODE_META[node.type].short

                    return (
                      <button
                        key={node.id}
                        type="button"
                        disabled={!isAvailable}
                        onClick={() => updateRun((prev) => enterMapNode(prev, node.id))}
                        data-node-id={node.id}
                        data-node-type={node.type}
                        data-node-state={nodeState}
                        style={{ left: `${leftPct}%` }}
                        className={classNames(
                          styles.mapNodeBtn,
                          styles[`mapNode_${node.type}`],
                          styles[`mapNodeState_${nodeState}`]
                        )}
                        title={`第 ${node.floor} 层 · ${NODE_META[node.type].label}`}
                      >
                        <NodeTypeIcon type={node.type} size={node.type === 'boss' ? 17 : 14} />
                        <span>{bossSubLabel}</span>
                      </button>
                    )
                  })}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    )
  }

  const renderCombatView = (currentRun: RunState) => {
    const combat = currentRun.combat
    if (!combat) return null
    const living = getLivingEnemies(combat)
    const isTargeting = Boolean(selectedCardUid || selectedChipSlot !== null)

    const playerStatusPills: Array<{ id: KeywordMeta['id']; label: string; tone: string }> = []
    if (combat.statuses.strength !== 0) {
      playerStatusPills.push({
        id: 'strength',
        label: `算力 ${combat.statuses.strength}`,
        tone: 'buff',
      })
    }
    if (combat.statuses.dexterity !== 0) {
      playerStatusPills.push({
        id: 'dexterity',
        label: `防火墙 ${combat.statuses.dexterity}`,
        tone: 'buff',
      })
    }
    if (combat.statuses.thorns > 0) {
      playerStatusPills.push({
        id: 'thorns',
        label: `反伤 ${combat.statuses.thorns}`,
        tone: 'buff',
      })
    }
    if (combat.statuses.barricade) {
      playerStatusPills.push({ id: 'barricade', label: '护盾永固', tone: 'buff' })
    }
    if (combat.statuses.thousandBlades > 0) {
      playerStatusPills.push({
        id: 'overclock',
        label: `千刃 ${combat.statuses.thousandBlades}`,
        tone: 'power',
      })
    }
    if (combat.statuses.reactionFurnace > 0) {
      playerStatusPills.push({
        id: 'exhaust',
        label: `熔炉 +${combat.statuses.reactionFurnace}甲`,
        tone: 'power',
      })
    }
    if (combat.statuses.garbageCollector > 0) {
      playerStatusPills.push({
        id: 'exhaust',
        label: `垃圾回收 ${combat.statuses.garbageCollector}`,
        tone: 'power',
      })
    }
    if (combat.statuses.ashProtocolDamage > 0) {
      playerStatusPills.push({
        id: 'exhaust',
        label: `灰烬 ${combat.statuses.ashProtocolDamage}`,
        tone: 'power',
      })
    }
    if (combat.statuses.toxicFumes > 0) {
      playerStatusPills.push({
        id: 'virus',
        label: `毒雾 +${combat.statuses.toxicFumes}`,
        tone: 'power',
      })
    }
    if (combat.statuses.vulnerable > 0) {
      playerStatusPills.push({
        id: 'vulnerable',
        label: `易伤 ${combat.statuses.vulnerable}`,
        tone: 'debuff',
      })
    }
    if (combat.statuses.weak > 0) {
      playerStatusPills.push({ id: 'weak', label: `虚弱 ${combat.statuses.weak}`, tone: 'debuff' })
    }

    return (
      <div className={styles.combatRoot}>
        {/* Battlefield Arena */}
        <div className={styles.arena}>
          {/* Player Tactical Unit */}
          <div className={styles.playerUnit}>
            <div className={styles.unitHeader}>
              <span className={styles.unitRoleTag}>我方终端</span>
              <span className={styles.turnBadge}>回合 {combat.turn}</span>
            </div>
            <div className={styles.unitTitleRow}>
              <strong>{PROTOCOLS[currentRun.protocolId].name}</strong>
              {combat.block > 0 && (
                <span className={styles.blockBadge}>
                  <Shield size={13} />
                  {combat.block}
                </span>
              )}
            </div>
            <div className={styles.hpBarWrap}>
              <div
                className={styles.hpBarFillPlayer}
                style={{
                  width: `${Math.max(0, Math.min(100, (currentRun.hp / currentRun.maxHp) * 100))}%`,
                }}
              />
              <span className={styles.hpBarText}>
                {currentRun.hp} / {currentRun.maxHp}
              </span>
            </div>

            {playerStatusPills.length > 0 && (
              <div className={styles.statusRow}>
                {playerStatusPills.map((st, idx) => (
                  <button
                    key={`${st.label}-${idx}`}
                    type="button"
                    className={classNames(styles.statusPill, styles[`status_${st.tone}`])}
                    onClick={() => setActiveKeyword(st.id)}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            )}

            {/* Latest player floats */}
            <div className={styles.floatRow}>
              {combat.floatEvents
                .filter((f) => f.target === 'player')
                .slice(-3)
                .map((f) => (
                  <span
                    key={f.id}
                    className={classNames(styles.floatChip, styles[`float_${f.tone}`])}
                  >
                    {f.text}
                  </span>
                ))}
            </div>
          </div>

          {/* Enemies Zone */}
          <div className={styles.enemiesZone}>
            {combat.enemies.map((enemy) => {
              const isDead = enemy.hp <= 0
              const isFocused = activeTargetEnemyUid === enemy.uid && !isDead
              const liveIntentDmg = computeEnemyIntentDamage(enemy, combat.statuses)
              const baseIntentDmg = enemy.intent.damage ?? 0
              const intentTrend =
                liveIntentDmg > baseIntentDmg
                  ? 'boosted'
                  : liveIntentDmg < baseIntentDmg
                    ? 'weakened'
                    : 'normal'

              return (
                <div
                  key={enemy.uid}
                  role="button"
                  tabIndex={isDead ? -1 : 0}
                  onClick={() => handleEnemyClick(enemy)}
                  onKeyDown={(e) => {
                    if (!isDead && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault()
                      handleEnemyClick(enemy)
                    }
                  }}
                  data-enemy-id={enemy.enemyId}
                  data-intent-type={enemy.intent.type}
                  data-targeted={String(isFocused)}
                  className={classNames(styles.enemyCard, {
                    [styles.enemyCardDead]: isDead,
                    [styles.enemyCardFocused]: isFocused,
                    [styles.enemyCardTargeting]: isTargeting && !isDead,
                    [styles.enemyCardBoss]: enemy.tier === 'boss',
                  })}
                >
                  {!isDead && (
                    <div className={styles.intentBar}>
                      <span className={styles.intentName}>{enemy.intent.label}</span>
                      <span
                        className={classNames(styles.intentValue, styles[`trend_${intentTrend}`])}
                      >
                        {enemy.intent.damage ? (
                          <>
                            <Swords size={12} />
                            {enemy.intent.hits && enemy.intent.hits > 1
                              ? `${liveIntentDmg}×${enemy.intent.hits}`
                              : liveIntentDmg}
                          </>
                        ) : enemy.intent.block ? (
                          <>
                            <Shield size={12} />+{enemy.intent.block}
                          </>
                        ) : (
                          <>
                            <Sparkles size={12} />
                            强化
                          </>
                        )}
                      </span>
                    </div>
                  )}

                  <div className={styles.unitTitleRow}>
                    <span className={styles.enemyName}>
                      {isFocused && living.length > 1 && <Crosshair size={12} />}
                      {enemy.name}
                    </span>
                    {enemy.block > 0 && !isDead && (
                      <span className={styles.blockBadge}>
                        <Shield size={12} />
                        {enemy.block}
                      </span>
                    )}
                  </div>

                  <div className={styles.hpBarWrap}>
                    <div
                      className={styles.hpBarFillEnemy}
                      style={{
                        width: `${Math.max(0, Math.min(100, (enemy.hp / enemy.maxHp) * 100))}%`,
                      }}
                    />
                    <span className={styles.hpBarText}>
                      {isDead ? '已击毁' : `${enemy.hp} / ${enemy.maxHp}`}
                    </span>
                  </div>

                  {enemy.clockLimit > 0 && !isDead && (
                    <div className={styles.chronosBar}>
                      <Clock size={11} />
                      <span>
                        时钟计数 {enemy.clockCounter}/{enemy.clockLimit}
                      </span>
                    </div>
                  )}

                  {!isDead && (
                    <div className={styles.statusRow}>
                      {enemy.statuses.virus > 0 && (
                        <button
                          type="button"
                          className={classNames(styles.statusPill, styles.status_virus)}
                          onClick={(e) => {
                            e.stopPropagation()
                            setActiveKeyword('virus')
                          }}
                        >
                          <Biohazard size={10} />
                          病毒 {enemy.statuses.virus}
                        </button>
                      )}
                      {enemy.statuses.contagion && (
                        <button
                          type="button"
                          className={classNames(styles.statusPill, styles.status_virus)}
                          onClick={(e) => {
                            e.stopPropagation()
                            setActiveKeyword('contagion')
                          }}
                        >
                          死亡传染
                        </button>
                      )}
                      {enemy.statuses.vulnerable > 0 && (
                        <button
                          type="button"
                          className={classNames(styles.statusPill, styles.status_debuff)}
                          onClick={(e) => {
                            e.stopPropagation()
                            setActiveKeyword('vulnerable')
                          }}
                        >
                          易伤 {enemy.statuses.vulnerable}
                        </button>
                      )}
                      {enemy.statuses.weak > 0 && (
                        <button
                          type="button"
                          className={classNames(styles.statusPill, styles.status_debuff)}
                          onClick={(e) => {
                            e.stopPropagation()
                            setActiveKeyword('weak')
                          }}
                        >
                          虚弱 {enemy.statuses.weak}
                        </button>
                      )}
                      {enemy.statuses.strength > 0 && (
                        <span className={classNames(styles.statusPill, styles.status_buff)}>
                          算力 +{enemy.statuses.strength}
                        </span>
                      )}
                      {enemy.statuses.metallicize > 0 && (
                        <span className={classNames(styles.statusPill, styles.status_buff)}>
                          金属化 {enemy.statuses.metallicize}
                        </span>
                      )}
                      {enemy.statuses.thorns > 0 && (
                        <span className={classNames(styles.statusPill, styles.status_debuff)}>
                          反伤 {enemy.statuses.thorns}
                        </span>
                      )}
                    </div>
                  )}

                  <div className={styles.floatRow}>
                    {combat.floatEvents
                      .filter((f) => f.target === enemy.uid)
                      .slice(-2)
                      .map((f) => (
                        <span
                          key={f.id}
                          className={classNames(styles.floatChip, styles[`float_${f.tone}`])}
                        >
                          {f.text}
                        </span>
                      ))}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Interactive Prompt Bar (Hand Choice or Target Lock) */}
        {combat.pendingChoice && (
          <div className={styles.actionBanner}>
            <Sparkles size={14} />
            <span>
              「{combat.pendingChoice.sourceCardName}」：请点击手牌选择 1 张牌进行
              <strong>{combat.pendingChoice.mode === 'discard' ? '弃置' : '消耗'}</strong>
            </span>
          </div>
        )}
        {!combat.pendingChoice && isTargeting && (
          <div className={styles.actionBanner}>
            <Crosshair size={14} />
            <span>已锁定出牌，请点击上方任意目标敌人释放（或按 Esc 取消）</span>
            <button
              type="button"
              className={styles.bannerCancelBtn}
              onClick={() => {
                setSelectedCardUid(null)
                setSelectedChipSlot(null)
              }}
            >
              取消
            </button>
          </div>
        )}

        {/* Energy, Piles & End Turn Control Bar */}
        <div className={styles.controlStrip}>
          <div className={styles.energyGroup}>
            <div
              className={classNames(styles.energyOrb, {
                [styles.energyOrbPulse]: combat.energy > 0 && hasPlayableCardLeft,
              })}
            >
              <Zap size={14} />
              <strong>
                {combat.energy}/{combat.maxEnergy}
              </strong>
            </div>
            <span className={styles.playedCounter}>本回合已出 {combat.cardsPlayedThisTurn} 张</span>
          </div>

          <div className={styles.pileButtons}>
            <button
              type="button"
              className={styles.pileBtn}
              onClick={() => setInspectorPile('draw')}
            >
              <span>抽牌</span>
              <strong>{combat.drawPile.length}</strong>
            </button>
            <button
              type="button"
              className={styles.pileBtn}
              onClick={() => setInspectorPile('discard')}
            >
              <span>弃牌</span>
              <strong>{combat.discardPile.length}</strong>
            </button>
            <button
              type="button"
              className={styles.pileBtn}
              onClick={() => setInspectorPile('exhaust')}
            >
              <span>消耗</span>
              <strong>{combat.exhaustPile.length}</strong>
            </button>
          </div>

          <button
            type="button"
            disabled={Boolean(combat.pendingChoice)}
            onClick={handleEndTurn}
            className={classNames(styles.endTurnBtn, {
              [styles.endTurnBtnReady]: !hasPlayableCardLeft && !combat.pendingChoice,
            })}
          >
            <span>结束回合</span>
            <kbd>E</kbd>
          </button>
        </div>

        {/* Hand Tray */}
        <div className={styles.handTray}>
          {combat.hand.length === 0 ? (
            <div className={styles.emptyHandNotice}>
              当前手牌为空，按 E 或点击“结束回合”抽取下一轮指令
            </div>
          ) : (
            combat.hand.map((card, idx) => (
              <CardTile
                key={card.uid}
                card={card}
                runState={currentRun}
                targetEnemyId={activeTargetEnemyUid}
                selected={selectedCardUid === card.uid}
                hotkey={idx < 9 ? idx + 1 : undefined}
                onClick={() => handleCardClick(card)}
                onKeywordClick={(kw) => setActiveKeyword(kw)}
              />
            ))
          )}
        </div>

        {/* Combat Log + Keyword Glossary Strip */}
        <div className={styles.combatFooterStrip}>
          <div className={styles.combatLogBox}>
            <BookOpen size={12} />
            <span>{combat.log[combat.log.length - 1] ?? '战斗进行中'}</span>
          </div>
          {activeKeyword && KEYWORD_GLOSSARY[activeKeyword] && (
            <div className={styles.keywordTooltipBar}>
              <strong>{KEYWORD_GLOSSARY[activeKeyword].label}：</strong>
              <span>{KEYWORD_GLOSSARY[activeKeyword].description}</span>
              <button
                type="button"
                className={styles.infoCloseBtn}
                onClick={() => setActiveKeyword(null)}
              >
                <X size={12} />
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }

  const renderRewardView = (currentRun: RunState) => {
    const reward = currentRun.reward
    if (!reward) return null

    return (
      <div className={styles.panelStage}>
        <div className={styles.stageHeader}>
          <h4 className={styles.sectionTitle}>
            {reward.isAct1Boss ? '第一幕通关战利品（已恢复 50% 已损生命）' : '战斗胜利战利品'}
          </h4>
          <span className={styles.goldGainPill}>
            <Coins size={13} />+{reward.gold} 金币已入账
          </span>
        </div>

        {/* Act 1 Boss Core Relic 3-Pick */}
        {!reward.bossRelicResolved && reward.bossRelicChoices.length > 0 && (
          <div className={styles.rewardSection}>
            <h5 className={styles.subSectionTitle}>选择 1 件 Boss 核心规则遗物</h5>
            <div className={styles.bossRelicGrid}>
              {reward.bossRelicChoices.map((relicId) => {
                const relic = RELICS[relicId]
                return (
                  <button
                    key={relicId}
                    type="button"
                    data-relic-id={relicId}
                    className={styles.bossRelicCard}
                    onClick={() => updateRun((prev) => claimRewardBossRelic(prev, relicId))}
                  >
                    <div className={styles.bossRelicHead}>
                      <Cpu size={15} />
                      <strong>{relic.name}</strong>
                    </div>
                    <p>{relic.description}</p>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* Elite Relic Drop */}
        {!reward.relicResolved && reward.relicReward && (
          <div className={styles.rewardInlineBanner}>
            <div>
              <strong>精英遗物：{RELICS[reward.relicReward].name}</strong>
              <p>{RELICS[reward.relicReward].description}</p>
            </div>
            <button
              type="button"
              className={styles.primaryActionBtn}
              onClick={() => updateRun((prev) => claimRewardRelic(prev))}
            >
              收入囊中
            </button>
          </div>
        )}

        {/* Chip Drop */}
        {!reward.chipResolved && reward.chipReward && (
          <div className={styles.rewardInlineBanner}>
            <div>
              <strong>战术芯片：{CHIPS[reward.chipReward].name}</strong>
              <p>{CHIPS[reward.chipReward].description}</p>
            </div>
            <div className={styles.inlineBtnGroup}>
              <button
                type="button"
                disabled={currentRun.chips.length >= SPIRE_MAX_CHIP_SLOTS}
                className={styles.primaryActionBtn}
                onClick={() => updateRun((prev) => claimRewardChip(prev))}
              >
                {currentRun.chips.length >= SPIRE_MAX_CHIP_SLOTS
                  ? '槽位已满（可先丢弃）'
                  : '装配芯片'}
              </button>
              <button
                type="button"
                className={styles.secondaryActionBtn}
                onClick={() => updateRun((prev) => skipRewardChip(prev))}
              >
                放弃
              </button>
            </div>
          </div>
        )}

        {/* 3-Card Reward Picker */}
        {!reward.cardResolved && (
          <div className={styles.rewardSection}>
            <div className={styles.rewardCardHeader}>
              <h5 className={styles.subSectionTitle}>选择 1 张协议加入牌库</h5>
              <button
                type="button"
                className={styles.skipCardBtn}
                onClick={() => updateRun((prev) => skipRewardCard(prev))}
              >
                <Coins size={13} />
                <span>跳过抓牌（+{reward.skipGoldBonus} 金币）</span>
              </button>
            </div>
            <div className={styles.cardChoiceRow}>
              {reward.cardChoices.map((card) => (
                <CardTile
                  key={card.uid}
                  card={card}
                  onClick={() => updateRun((prev) => claimRewardCard(prev, card.uid))}
                  onKeywordClick={(kw) => setActiveKeyword(kw)}
                />
              ))}
            </div>
          </div>
        )}

        <div className={styles.stageFooter}>
          <button
            type="button"
            className={styles.proceedMapBtn}
            onClick={() => updateRun((prev) => proceedFromReward(prev))}
          >
            <span>返回尖塔路线图</span>
            <ChevronRight size={15} />
          </button>
        </div>
      </div>
    )
  }

  const renderCampfireView = (currentRun: RunState) => {
    const healAmount = Math.max(1, Math.floor(currentRun.maxHp * 0.3))
    const upgradable = currentRun.deck.filter(
      (c) => !c.upgraded && CARDS[c.cardId]?.type !== 'status'
    )
    const selectedUpgradeCard =
      upgradable.find((c) => c.uid === upgradePreviewUid) ?? upgradable[0] ?? null

    return (
      <div className={styles.panelStage}>
        <div className={styles.stageHeader}>
          <h4 className={styles.sectionTitle}>营火终端 · 休整或代码锻造</h4>
          <span className={styles.sectionSub}>二选一：恢复状态或精进核心协议</span>
        </div>

        {campfireMode === 'menu' ? (
          <div className={styles.campfireGrid}>
            <button
              type="button"
              className={styles.campfireOption}
              onClick={() => updateRun((prev) => campfireRest(prev))}
            >
              <Heart size={26} />
              <strong>休眠修复</strong>
              <p>回复 30% 最大生命（+{healAmount} HP）</p>
            </button>

            <button
              type="button"
              disabled={upgradable.length === 0}
              className={styles.campfireOption}
              onClick={() => {
                setCampfireMode('upgrade')
                setUpgradePreviewUid(upgradable[0]?.uid ?? null)
              }}
            >
              <ArrowUpCircle size={26} />
              <strong>代码锻造（升级）</strong>
              <p>从牌库任选 1 张牌升级为 + 版（并排预览前后质变）</p>
            </button>
          </div>
        ) : (
          <div className={styles.upgradeWorkbench}>
            {selectedUpgradeCard && (
              <div className={styles.upgradeComparePanel}>
                <div className={styles.compareColumn}>
                  <span className={styles.compareTag}>当前形态</span>
                  <CardTile card={selectedUpgradeCard} compact />
                </div>
                <div className={styles.compareArrow}>
                  <ChevronRight size={22} />
                </div>
                <div className={styles.compareColumn}>
                  <span className={classNames(styles.compareTag, styles.compareTagPlus)}>
                    锻造升级后 (+)
                  </span>
                  <CardTile card={{ ...selectedUpgradeCard, upgraded: true }} compact />
                </div>
                <div className={styles.compareActions}>
                  <button
                    type="button"
                    className={styles.primaryActionBtn}
                    onClick={() =>
                      updateRun((prev) => campfireUpgradeCard(prev, selectedUpgradeCard.uid))
                    }
                  >
                    <Check size={14} />
                    <span>确认锻造升级</span>
                  </button>
                  <button
                    type="button"
                    className={styles.secondaryActionBtn}
                    onClick={() => setCampfireMode('menu')}
                  >
                    返回选项
                  </button>
                </div>
              </div>
            )}

            <div className={styles.deckPickGrid}>
              {upgradable.map((card) => (
                <CardTile
                  key={card.uid}
                  card={card}
                  compact
                  selected={selectedUpgradeCard?.uid === card.uid}
                  onClick={() => setUpgradePreviewUid(card.uid)}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    )
  }

  const renderShopView = (currentRun: RunState) => {
    const shop = currentRun.shop
    if (!shop) return null

    return (
      <div className={styles.panelStage}>
        <div className={styles.stageHeader}>
          <div>
            <h4 className={styles.sectionTitle}>暗网黑市</h4>
            <p className={styles.sectionSub}>
              5 张精选协议（含 1 张半价促销）、2 件遗物、2 枚芯片与内存删牌服务。
            </p>
          </div>
          <button
            type="button"
            className={styles.proceedMapBtn}
            onClick={() => updateRun((prev) => leaveShop(prev))}
          >
            <span>离开黑市</span>
            <ChevronRight size={14} />
          </button>
        </div>

        {/* Shop Cards */}
        <div className={styles.shopCardsGrid}>
          {shop.cards.map((offer) => (
            <div key={offer.offerId} className={styles.shopCardWrap}>
              {offer.sold ? (
                <div className={styles.soldPlaceholder}>已购入</div>
              ) : (
                <CardTile
                  card={{ uid: offer.offerId, cardId: offer.cardId, upgraded: offer.upgraded }}
                  compact
                  price={offer.price}
                  onSale={offer.onSale}
                  disabled={currentRun.gold < offer.price}
                  onClick={() => updateRun((prev) => buyShopCard(prev, offer.offerId))}
                />
              )}
            </div>
          ))}
        </div>

        {/* Relics, Chips & Purge Row */}
        <div className={styles.shopLowerGrid}>
          <div className={styles.shopColumn}>
            <h5 className={styles.subSectionTitle}>黑市遗物</h5>
            {shop.relics.map((offer) => {
              const relic = RELICS[offer.relicId]
              return (
                <button
                  key={offer.offerId}
                  type="button"
                  disabled={offer.sold || currentRun.gold < offer.price}
                  className={styles.shopItemBtn}
                  onClick={() => updateRun((prev) => buyShopRelic(prev, offer.offerId))}
                >
                  <div className={styles.shopItemText}>
                    <strong>{relic.name}</strong>
                    <span>{relic.description}</span>
                  </div>
                  <span className={styles.priceValue}>
                    {offer.sold ? '已售' : `${offer.price}G`}
                  </span>
                </button>
              )
            })}
          </div>

          <div className={styles.shopColumn}>
            <h5 className={styles.subSectionTitle}>战术芯片 & 内存擦除</h5>
            {shop.chips.map((offer) => {
              const chip = CHIPS[offer.chipId]
              const full = currentRun.chips.length >= SPIRE_MAX_CHIP_SLOTS
              return (
                <button
                  key={offer.offerId}
                  type="button"
                  disabled={offer.sold || full || currentRun.gold < offer.price}
                  className={styles.shopItemBtn}
                  onClick={() => updateRun((prev) => buyShopChip(prev, offer.offerId))}
                >
                  <div className={styles.shopItemText}>
                    <strong>{chip.name}</strong>
                    <span>{chip.description}</span>
                  </div>
                  <span className={styles.priceValue}>
                    {offer.sold ? '已售' : full ? '槽满' : `${offer.price}G`}
                  </span>
                </button>
              )
            })}

            <button
              type="button"
              disabled={
                shop.purgedHere || currentRun.gold < shop.purgePrice || currentRun.deck.length <= 3
              }
              className={classNames(styles.shopItemBtn, styles.purgeServiceBtn)}
              onClick={() => setShopPurgeOpen((prev) => !prev)}
            >
              <div className={styles.shopItemText}>
                <strong>
                  <Trash2 size={13} /> 内存擦除（永久删 1 张牌）
                </strong>
                <span>精简初始打击/防御或清除诅咒，大幅提高核心组合上手率</span>
              </div>
              <span className={styles.priceValue}>
                {shop.purgedHere ? '已用' : `${shop.purgePrice}G`}
              </span>
            </button>
          </div>
        </div>

        {shopPurgeOpen && !shop.purgedHere && (
          <div className={styles.purgeDrawer}>
            <div className={styles.purgeHeader}>
              <strong>选择 1 张牌永久删除（花费 {shop.purgePrice} 金币）</strong>
              <button
                type="button"
                className={styles.secondaryActionBtn}
                onClick={() => setShopPurgeOpen(false)}
              >
                取消
              </button>
            </div>
            <div className={styles.deckPickGrid}>
              {currentRun.deck.map((card) => (
                <CardTile
                  key={card.uid}
                  card={card}
                  compact
                  onClick={() => {
                    updateRun((prev) => purgeCardInShop(prev, card.uid))
                    setShopPurgeOpen(false)
                  }}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    )
  }

  const renderMysteryView = (currentRun: RunState) => {
    const mystery = currentRun.mystery
    if (!mystery) return null

    const deckCandidates = mystery.pendingDeckPick
      ? mystery.pendingDeckPick.action === 'upgrade'
        ? currentRun.deck.filter((c) => !c.upgraded && CARDS[c.cardId]?.type !== 'status')
        : currentRun.deck
      : []

    return (
      <div className={styles.panelStage}>
        <div className={styles.mysteryHero}>
          <span className={styles.mysterySub}>{mystery.subtitle}</span>
          <h4 className={styles.sectionTitle}>{mystery.title}</h4>
          <p className={styles.mysteryDesc}>{mystery.description}</p>
        </div>

        {mystery.pendingDeckPick ? (
          <div className={styles.purgeDrawer}>
            <div className={styles.purgeHeader}>
              <strong>
                {mystery.pendingDeckPick.prompt}（剩余 {mystery.pendingDeckPick.remaining} 次）
              </strong>
              {mystery.pendingDeckPick.action === 'remove' && (
                <button
                  type="button"
                  className={styles.secondaryActionBtn}
                  onClick={() => updateRun((prev) => finishMysteryDeckPick(prev))}
                >
                  完成擦除
                </button>
              )}
            </div>
            <div className={styles.deckPickGrid}>
              {deckCandidates.map((card) => (
                <CardTile
                  key={card.uid}
                  card={card}
                  compact
                  onClick={() => updateRun((prev) => resolveMysteryDeckPick(prev, card.uid))}
                />
              ))}
            </div>
          </div>
        ) : mystery.resolvedText ? (
          <div className={styles.mysteryResultBox}>
            <p>{mystery.resolvedText}</p>
            <button
              type="button"
              className={styles.proceedMapBtn}
              onClick={() => updateRun((prev) => finishMystery(prev))}
            >
              <span>继续攀塔</span>
              <ChevronRight size={14} />
            </button>
          </div>
        ) : (
          <div className={styles.mysteryChoices}>
            {mystery.choices.map((ch) => (
              <button
                key={ch.id}
                type="button"
                disabled={ch.disabled}
                className={styles.mysteryChoiceBtn}
                onClick={() => updateRun((prev) => resolveMysteryChoice(prev, ch.id))}
              >
                <strong>{ch.label}</strong>
                <span>{ch.detail}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    )
  }

  const renderEndScreen = (currentRun: RunState) => {
    const isVictory = currentRun.phase === 'victory'
    const breakdown = computeRunScoreBreakdown(currentRun)

    return (
      <div className={styles.endScreen}>
        <div
          className={classNames(styles.endBadge, isVictory ? styles.endVictory : styles.endDefeat)}
        >
          {isVictory ? <Award size={28} /> : <Skull size={28} />}
        </div>
        <h3 className={styles.endTitle}>
          {isVictory ? '矩阵尖塔已攻克！' : '连接中断 · 远征终止'}
        </h3>
        <p className={styles.endSubtitle}>
          {PROTOCOLS[currentRun.protocolId].name} · 抵达第 {currentRun.floor}/{SPIRE_TOTAL_FLOORS}{' '}
          层 · 最终牌库 {currentRun.deck.length} 张
        </p>

        <div className={styles.scoreBreakdownCard}>
          <div className={styles.scoreRow}>
            <span>攀塔层数积分</span>
            <strong>+{breakdown.floorScore}</strong>
          </div>
          <div className={styles.scoreRow}>
            <span>精英击破（{currentRun.stats.elitesWon}）</span>
            <strong>+{breakdown.eliteScore}</strong>
          </div>
          <div className={styles.scoreRow}>
            <span>主脑 Boss 击破（{currentRun.stats.bossesWon}）</span>
            <strong>+{breakdown.bossScore}</strong>
          </div>
          <div className={styles.scoreRow}>
            <span>最高单回合爆发（{currentRun.stats.peakTurnDamage} 伤）</span>
            <strong>+{breakdown.burstScore}</strong>
          </div>
          {breakdown.hpScore > 0 && (
            <div className={styles.scoreRow}>
              <span>剩余生命保全</span>
              <strong>+{breakdown.hpScore}</strong>
            </div>
          )}
          {breakdown.minimalistBonus > 0 && (
            <div className={styles.scoreRow}>
              <span>精简大师加分（牌库 ≤15 张）</span>
              <strong>+{breakdown.minimalistBonus}</strong>
            </div>
          )}
          {breakdown.victoryBonus > 0 && (
            <div className={styles.scoreRow}>
              <span>终局通关奖励</span>
              <strong>+{breakdown.victoryBonus}</strong>
            </div>
          )}
          <div className={classNames(styles.scoreRow, styles.scoreTotalRow)}>
            <span>总积分</span>
            <strong>{breakdown.total.toLocaleString()}</strong>
          </div>
        </div>

        <div className={styles.endActions}>
          <button
            type="button"
            className={styles.primaryActionBtn}
            onClick={() => handleStartNewRun(currentRun.protocolId)}
          >
            <RefreshCw size={14} />
            <span>同协议再战一局</span>
          </button>
          <button type="button" className={styles.secondaryActionBtn} onClick={handleReturnToTitle}>
            切换职业协议
          </button>
        </div>
      </div>
    )
  }

  return (
    <GameModal
      title="矩阵尖塔 · Cyber Spire"
      categoryLabel="策略"
      accentColor="#a855f7"
      accentRgb="168, 85, 247"
      maxWidth="980px"
      compactBody
      closeOnEsc={!hasSubOverlayOpen}
      headerActions={headerActions}
      hints={MODAL_HINTS}
      onClose={onClose}
    >
      <div className={styles.spireRoot}>
        {!run ? (
          renderTitleScreen()
        ) : (
          <>
            {renderTopHud(run)}
            {run.phase === 'map' && renderMapView(run)}
            {run.phase === 'combat' && renderCombatView(run)}
            {run.phase === 'reward' && renderRewardView(run)}
            {run.phase === 'campfire' && renderCampfireView(run)}
            {run.phase === 'shop' && renderShopView(run)}
            {run.phase === 'mystery' && renderMysteryView(run)}
            {(run.phase === 'victory' || run.phase === 'defeat') && renderEndScreen(run)}
          </>
        )}

        {/* Pile / Deck Inspector Overlay */}
        {run && inspectorPile && (
          <div
            className={styles.inspectorBackdrop}
            onClick={() => setInspectorPile(null)}
            role="dialog"
            aria-label="牌堆检视器"
          >
            <div className={styles.inspectorModal} onClick={(e) => e.stopPropagation()}>
              <div className={styles.inspectorHeader}>
                <div>
                  <strong>
                    {inspectorPile === 'deck'
                      ? `完整牌库（${inspectedCards.length} 张）`
                      : inspectorPile === 'draw'
                        ? `抽牌堆（${inspectedCards.length} 张 · 乱序展示）`
                        : inspectorPile === 'discard'
                          ? `弃牌堆（${inspectedCards.length} 张）`
                          : `消耗堆（${inspectedCards.length} 张）`}
                  </strong>
                </div>
                <button
                  type="button"
                  className={styles.infoCloseBtn}
                  onClick={() => setInspectorPile(null)}
                >
                  <X size={15} />
                </button>
              </div>
              <div className={styles.inspectorGrid}>
                {inspectedCards.length === 0 ? (
                  <p className={styles.emptyInspectorText}>当前牌堆为空</p>
                ) : (
                  inspectedCards.map((card) => <CardTile key={card.uid} card={card} compact />)
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </GameModal>
  )
}
