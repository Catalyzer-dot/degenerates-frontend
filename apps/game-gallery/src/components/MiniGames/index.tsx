import React, { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import classNames from 'classnames'
import { SnakeGame } from './SnakeGame'
import { Game2048 } from './Game2048'
import { MemoryGame } from './MemoryGame'
import { TowerDefense } from './TowerDefense'
import { Breakout } from './Breakout'
import { FlappyBird } from './FlappyBird'
import { Match3 } from './Match3'
import { JumpJump } from './JumpJump'
import { FruitCatcher } from './FruitCatcher'
import { Sokoban } from './Sokoban'
import { GameCover } from './GameCover'
import {
  CATEGORY_OPTIONS,
  MINI_GAMES,
  isMiniGameId,
  readAllMiniGameHighScores,
  type MiniGameFilter,
  type MiniGameId,
} from './shared'
import { Play } from '../icons/Icons'
import styles from './index.module.scss'

export interface TargetMiniGameRequest {
  id: string
  nonce: number
}

interface MiniGamesProps {
  onClose: () => void
  /** Optional target mini-game dispatched from top-bar search to focus & launch directly. */
  targetGameRequest?: TargetMiniGameRequest | null
  /** Called once targetGameRequest has been consumed. */
  onTargetGameHandled?: () => void
}

const TrophyMiniIcon: React.FC = () => (
  <svg
    className={styles.trophyIcon}
    width="12"
    height="12"
    viewBox="0 0 16 16"
    fill="none"
    aria-hidden="true"
  >
    <path
      d="M5 2.5H11V6.5C11 8.15685 9.65685 9.5 8 9.5C6.34315 9.5 5 8.15685 5 6.5V2.5Z"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <path
      d="M5 3.75H3V5.25C3 6.2165 3.7835 7 4.75 7H5M11 3.75H13V5.25C13 6.2165 12.2165 7 11.25 7H11"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M8 9.5V12.5M5.5 13H10.5"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
  </svg>
)

export const MiniGames: React.FC<MiniGamesProps> = ({
  onClose: _onClose,
  targetGameRequest,
  onTargetGameHandled,
}) => {
  const [activeGame, setActiveGame] = useState<MiniGameId | null>(null)
  const [selectedCategory, setSelectedCategory] = useState<MiniGameFilter>('all')
  const [highlightedGameId, setHighlightedGameId] = useState<MiniGameId | null>(null)
  const [highScores, setHighScores] = useState<Partial<Record<MiniGameId, number>>>(() =>
    readAllMiniGameHighScores()
  )

  const prefersReducedMotion = useReducedMotion()
  const cardRefs = useRef<Partial<Record<MiniGameId, HTMLElement | null>>>({})
  const highlightTimerRef = useRef<number | null>(null)
  const handledNonceRef = useRef<number | null>(null)

  const refreshHighScores = useCallback(() => {
    setHighScores(readAllMiniGameHighScores())
  }, [])

  // Sync high scores when tab regains focus or another tab updates localStorage
  useEffect(() => {
    window.addEventListener('storage', refreshHighScores)
    window.addEventListener('focus', refreshHighScores)
    return () => {
      window.removeEventListener('storage', refreshHighScores)
      window.removeEventListener('focus', refreshHighScores)
    }
  }, [refreshHighScores])

  // Clear highlight timer on unmount
  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current)
      }
    }
  }, [])

  // Handle top-bar search jump -> reset filter, scroll/highlight card, and open the target game
  useEffect(() => {
    if (!targetGameRequest) return
    if (handledNonceRef.current === targetGameRequest.nonce) return

    const { id, nonce } = targetGameRequest
    if (!isMiniGameId(id)) {
      handledNonceRef.current = nonce
      onTargetGameHandled?.()
      return
    }

    let scrollRafId: number | null = null
    const launchRafId = window.requestAnimationFrame(() => {
      handledNonceRef.current = nonce
      setSelectedCategory('all')
      setHighlightedGameId(id)
      setActiveGame(id)

      scrollRafId = window.requestAnimationFrame(() => {
        const cardEl = cardRefs.current[id]
        if (cardEl) {
          cardEl.scrollIntoView({
            behavior: prefersReducedMotion ? 'auto' : 'smooth',
            block: 'center',
          })
        }
      })

      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current)
      }
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedGameId((prev) => (prev === id ? null : prev))
      }, 2400)

      onTargetGameHandled?.()
    })

    return () => {
      window.cancelAnimationFrame(launchRafId)
      if (scrollRafId !== null) {
        window.cancelAnimationFrame(scrollRafId)
      }
    }
  }, [targetGameRequest, onTargetGameHandled, prefersReducedMotion])

  const categoryCounts = useMemo<Record<MiniGameFilter, number>>(() => {
    const counts: Record<MiniGameFilter, number> = {
      all: MINI_GAMES.length,
      arcade: 0,
      puzzle: 0,
      reflex: 0,
      strategy: 0,
    }
    for (const game of MINI_GAMES) {
      counts[game.category] += 1
    }
    return counts
  }, [])

  const filteredGames = useMemo(() => {
    if (selectedCategory === 'all') return MINI_GAMES
    return MINI_GAMES.filter((game) => game.category === selectedCategory)
  }, [selectedCategory])

  const recordedScoreCount = useMemo(() => Object.keys(highScores).length, [highScores])

  const handlePlayGame = (gameId: MiniGameId) => {
    setActiveGame(gameId)
  }

  const handleCloseGame = () => {
    setActiveGame(null)
    refreshHighScores()
  }

  return (
    <>
      <div className={styles.playgroundContainer}>
        {/* Category Filter Capsule Bar */}
        <div className={styles.toolbar}>
          <div className={styles.filterCapsules} role="tablist" aria-label="小游戏分类筛选">
            {CATEGORY_OPTIONS.map((option) => {
              const isActive = selectedCategory === option.id
              const pillStyle = {
                '--pill-accent': option.accent,
                '--pill-accent-rgb': option.accentRgb,
              } as CSSProperties

              return (
                <button
                  key={option.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  style={pillStyle}
                  onClick={() => setSelectedCategory(option.id)}
                  className={classNames(styles.filterPill, {
                    [styles.filterPillActive]: isActive,
                  })}
                >
                  {isActive && (
                    <motion.span
                      layoutId="playground-category-pill"
                      className={styles.filterPillBg}
                      transition={
                        prefersReducedMotion
                          ? { duration: 0.05 }
                          : { type: 'spring', stiffness: 460, damping: 34 }
                      }
                    />
                  )}
                  <span className={styles.filterPillDot} aria-hidden="true" />
                  <span>{option.label}</span>
                  <span className={styles.filterCount}>{categoryCounts[option.id]}</span>
                </button>
              )
            })}
          </div>

          <div className={styles.lobbySummary} aria-label="游乐场概览">
            <span>
              共 <span className={styles.summaryNumber}>{filteredGames.length}</span> 款精选小游戏
            </span>
            {recordedScoreCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  已留榜 <span className={styles.summaryNumber}>{recordedScoreCount}</span> 项纪录
                </span>
              </>
            )}
          </div>
        </div>

        {/* 16:9 Theme Cover Gallery */}
        <div className={styles.gamesSection}>
          {filteredGames.length === 0 ? (
            <div className={styles.emptyState}>当前分类暂无小游戏</div>
          ) : (
            <motion.div layout={!prefersReducedMotion} className={styles.gamesGrid}>
              {filteredGames.map((game, index) => {
                const highScore = highScores[game.id]
                const isHighlighted = highlightedGameId === game.id
                const cardStyle = {
                  '--game-accent': game.accent,
                  '--game-accent-rgb': game.accentRgb,
                } as CSSProperties

                return (
                  <motion.article
                    key={game.id}
                    ref={(el) => {
                      cardRefs.current[game.id] = el
                    }}
                    layout={!prefersReducedMotion ? 'position' : false}
                    initial={
                      prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }
                    }
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0.1 }
                        : {
                            duration: 0.24,
                            delay: Math.min(index * 0.032, 0.24),
                            ease: [0.22, 1, 0.36, 1],
                            layout: { duration: 0.24, ease: [0.22, 1, 0.36, 1] },
                          }
                    }
                    style={cardStyle}
                    className={classNames(styles.gameCard, {
                      [styles.gameCardHighlighted]: isHighlighted,
                    })}
                    onClick={() => handlePlayGame(game.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        handlePlayGame(game.id)
                      }
                    }}
                    tabIndex={0}
                    role="button"
                    aria-label={`开始游玩 ${game.name}（${game.categoryLabel}）`}
                  >
                    {/* 16:9 Illustrated Cover */}
                    <div className={styles.coverWrap}>
                      <GameCover
                        gameId={game.id}
                        accent={game.accent}
                        className={styles.coverArtwork}
                      />
                      <div className={styles.coverBadges}>
                        <span className={styles.categoryBadge}>
                          <span className={styles.categoryDot} aria-hidden="true" />
                          {game.categoryLabel}
                        </span>
                        {highScore !== undefined && (
                          <span
                            className={styles.scoreBadge}
                            title={`${game.name} 个人最高分：${highScore}`}
                          >
                            <TrophyMiniIcon />
                            <span>最高 {highScore.toLocaleString()}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Info & Primary CTA */}
                    <div className={styles.cardBody}>
                      <div className={styles.gameInfo}>
                        <div className={styles.titleRow}>
                          <h3 className={styles.gameName}>{game.name}</h3>
                        </div>
                        <p className={styles.gameDescription}>{game.description}</p>
                      </div>

                      <div className={styles.cardFooter}>
                        <button
                          type="button"
                          className={styles.playBtn}
                          onClick={(e) => {
                            e.stopPropagation()
                            handlePlayGame(game.id)
                          }}
                        >
                          <span>开始游戏</span>
                          <span className={styles.playBtnIcon} aria-hidden="true">
                            <Play size={12} />
                          </span>
                        </button>
                      </div>
                    </div>
                  </motion.article>
                )
              })}
            </motion.div>
          )}
        </div>
      </div>

      {activeGame === 'snake' && <SnakeGame onClose={handleCloseGame} />}
      {activeGame === '2048' && <Game2048 onClose={handleCloseGame} />}
      {activeGame === 'memory' && <MemoryGame onClose={handleCloseGame} />}
      {activeGame === 'tower' && <TowerDefense onClose={handleCloseGame} />}
      {activeGame === 'breakout' && <Breakout onClose={handleCloseGame} />}
      {activeGame === 'flappy' && <FlappyBird onClose={handleCloseGame} />}
      {activeGame === 'match3' && <Match3 onClose={handleCloseGame} />}
      {activeGame === 'jump' && <JumpJump onClose={handleCloseGame} />}
      {activeGame === 'fruit' && <FruitCatcher onClose={handleCloseGame} />}
      {activeGame === 'sokoban' && <Sokoban onClose={handleCloseGame} />}
    </>
  )
}
