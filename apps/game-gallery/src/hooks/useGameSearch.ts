import { useMemo } from 'react'
import type { Game } from '../types'
import type { SearchResult } from '../components/SearchBar'
import {
  GODOT_TOWER_DEFENSE_META,
  MINI_GAMES,
} from '../components/MiniGames/shared/miniGameMeta.ts'

/** Bilingual alias keywords per mini-game / standalone game ID */
const MINI_GAME_SEARCH_ALIASES: Readonly<Record<string, readonly string[]>> = {
  snake: ['snake', '贪吃蛇', '街机', 'arcade'],
  '2048': ['2048', '数字', '合成', '益智', 'puzzle'],
  memory: ['memory', '翻牌', '记忆', '配对', '益智', 'puzzle'],
  tower: ['tower', 'td', 'towerdefense', 'tower-defense', '塔防', '防御塔', '策略', 'strategy'],
  breakout: ['breakout', '打砖块', '弹球', '砖块', '街机', 'arcade'],
  flappy: ['flappy', 'bird', 'flappybird', '小鸟', '飞鸟', '街机', 'arcade'],
  match3: ['match3', 'match', '连连看', '消消乐', '益智', 'puzzle'],
  jump: ['jump', 'jumpjump', '跳一跳', '跳跃', '敏捷', 'reflex'],
  fruit: ['fruit', 'fruitcatcher', '接水果', '水果', '敏捷', 'reflex'],
  sokoban: ['sokoban', '推箱子', '仓库', '策略', 'strategy'],
  spire: [
    'cyberspire',
    'cyber spire',
    'spire',
    'roguelike',
    'deckbuilder',
    'deck',
    'slay',
    '卡牌',
    '爬塔',
    '肉鸽',
    '构筑',
    '尖塔',
    '策略',
    'strategy',
  ],
  'godot-tower-defense': [
    'godot',
    'wasm',
    'webgl',
    'tower',
    'td',
    'towerdefense',
    'tower-defense',
    '塔防',
    '策略',
    'strategy',
  ],
}

interface SearchableMiniGameEntry {
  id: string
  name: string
  searchText: string
}

const SEARCHABLE_MINI_GAMES: readonly SearchableMiniGameEntry[] = [
  ...MINI_GAMES,
  GODOT_TOWER_DEFENSE_META,
].map((meta) => {
  const aliases = MINI_GAME_SEARCH_ALIASES[meta.id] ?? []
  const engineBadge = 'engineBadge' in meta ? meta.engineBadge : ''
  const searchText = [
    meta.id,
    meta.name,
    meta.category,
    meta.categoryLabel,
    meta.description,
    engineBadge,
    ...aliases,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()

  return {
    id: meta.id,
    name: meta.name,
    searchText,
  }
})

/**
 * 纯函数搜索核心：支持 Steam 游戏名称搜索，以及基于 miniGameMeta 动态源的小游戏/独立引擎游戏
 * （匹配 ID、名称、分类、简介及中英文别名关键词）。
 */
export function searchGamesAndMiniGames(
  games: readonly Game[],
  searchTerm: string
): SearchResult[] {
  const lowerSearch = searchTerm.trim().toLowerCase()
  if (!lowerSearch) return []

  const results: SearchResult[] = []

  // 搜索 Steam 游戏
  games.forEach((game) => {
    if (game.name.toLowerCase().includes(lowerSearch)) {
      results.push({
        id: game.id,
        name: game.name,
        type: 'steam-game',
        status: game.status,
        mainTab: 'steamgames',
      })
    }
  })

  // 动态搜索小游戏与独立引擎游戏（单一数据源：MINI_GAMES + GODOT_TOWER_DEFENSE_META）
  SEARCHABLE_MINI_GAMES.forEach((game) => {
    if (game.searchText.includes(lowerSearch)) {
      results.push({
        id: game.id,
        name: game.name,
        type: 'mini-game',
        mainTab: 'playground',
      })
    }
  })

  return results
}

/**
 * 游戏搜索 Hook
 *
 * 功能：
 * - 搜索 Steam 游戏（按名称）
 * - 搜索小游戏与独立引擎游戏（动态读取 miniGameMeta，支持 ID/名称/分类/简介/中英文别名）
 * - 返回统一的搜索结果格式
 */
function useGameSearch(games: Game[], searchTerm: string): SearchResult[] {
  return useMemo(() => searchGamesAndMiniGames(games, searchTerm), [games, searchTerm])
}

// ==================== Exports ====================

export { useGameSearch }
