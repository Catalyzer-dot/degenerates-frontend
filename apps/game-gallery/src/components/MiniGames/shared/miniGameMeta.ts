export type MiniGameId =
  | 'snake'
  | '2048'
  | 'memory'
  | 'tower'
  | 'breakout'
  | 'flappy'
  | 'match3'
  | 'jump'
  | 'fruit'
  | 'sokoban'
  | 'spire'

export type MiniGameCategory = 'arcade' | 'puzzle' | 'reflex' | 'strategy'

export type MiniGameFilter = 'all' | MiniGameCategory

export interface MiniGameMeta {
  id: MiniGameId
  name: string
  description: string
  category: MiniGameCategory
  categoryLabel: string
  accent: string
  accentSecondary: string
  accentRgb: string
  gradient: string
  scoreKeys: readonly string[]
  scoreUnit?: string
}

export interface CategoryOption {
  id: MiniGameFilter
  label: string
  accent: string
  accentRgb: string
}

export const CATEGORY_OPTIONS: readonly CategoryOption[] = [
  { id: 'all', label: '全部', accent: '#a78bfa', accentRgb: '167, 139, 250' },
  { id: 'arcade', label: '街机', accent: '#38bdf8', accentRgb: '56, 189, 248' },
  { id: 'puzzle', label: '益智', accent: '#fbbf24', accentRgb: '251, 191, 36' },
  { id: 'reflex', label: '敏捷', accent: '#fb7185', accentRgb: '251, 113, 133' },
  { id: 'strategy', label: '策略', accent: '#2dd4bf', accentRgb: '45, 212, 191' },
]

export const MINI_GAMES: readonly MiniGameMeta[] = [
  {
    id: 'snake',
    name: '贪吃蛇',
    description: '经典贪吃蛇游戏，控制蛇吃食物并避免撞墙',
    category: 'arcade',
    categoryLabel: '街机',
    accent: '#22c55e',
    accentSecondary: '#4ade80',
    accentRgb: '34, 197, 94',
    gradient: 'linear-gradient(135deg, #4ade80 0%, #22c55e 100%)',
    scoreKeys: [
      'degenerates:snake:highScore',
      'minigame_highscore_snake',
      'snake_highscore',
      'snake-best-score',
    ],
  },
  {
    id: '2048',
    name: '2048',
    description: '滑动方块合并相同数字，挑战达到 2048',
    category: 'puzzle',
    categoryLabel: '益智',
    accent: '#f59e0b',
    accentSecondary: '#fbbf24',
    accentRgb: '245, 158, 11',
    gradient: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
    scoreKeys: [
      'game2048:bestScore:v1',
      'minigame_highscore_2048',
      'game2048_highscore',
      '2048_highscore',
      '2048-best-score',
    ],
  },
  {
    id: 'memory',
    name: '记忆翻牌',
    description: '翻开卡片找出所有配对，挑战你的记忆力',
    category: 'puzzle',
    categoryLabel: '益智',
    accent: '#8b5cf6',
    accentSecondary: '#c084fc',
    accentRgb: '139, 92, 246',
    gradient: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    scoreKeys: ['minigame_highscore_memory', 'memory_highscore', 'memory-best-score'],
  },
  {
    id: 'tower',
    name: '塔防',
    description: '建造防御塔抵御敌人，通过三个关卡',
    category: 'strategy',
    categoryLabel: '策略',
    accent: '#38bdf8',
    accentSecondary: '#0ea5e9',
    accentRgb: '56, 189, 248',
    gradient: 'linear-gradient(135deg, #1e293b 0%, #334155 100%)',
    scoreKeys: ['minigame_highscore_tower', 'towerdefense_highscore', 'tower-best-score'],
  },
  {
    id: 'breakout',
    name: '打砖块',
    description: '经典街机游戏，用挡板接球打碎砖块',
    category: 'arcade',
    categoryLabel: '街机',
    accent: '#6366f1',
    accentSecondary: '#a855f7',
    accentRgb: '99, 102, 241',
    gradient: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)',
    scoreKeys: ['minigame_highscore_breakout', 'breakout_highscore', 'breakout-best-score'],
  },
  {
    id: 'flappy',
    name: 'Flappy Bird',
    description: '点击屏幕控制小鸟飞行，躲避管道障碍',
    category: 'arcade',
    categoryLabel: '街机',
    accent: '#06b6d4',
    accentSecondary: '#38bdf8',
    accentRgb: '6, 182, 212',
    gradient: 'linear-gradient(135deg, #06b6d4 0%, #0891b2 100%)',
    scoreKeys: ['flappybird-best-score', 'flappybird_highscore', 'minigame_highscore_flappy'],
  },
  {
    id: 'match3',
    name: '连连看',
    description: '找到相同图案配对消除，挑战你的眼力',
    category: 'puzzle',
    categoryLabel: '益智',
    accent: '#ec4899',
    accentSecondary: '#f472b6',
    accentRgb: '236, 72, 153',
    gradient: 'linear-gradient(135deg, #ec4899 0%, #d946ef 100%)',
    scoreKeys: ['minigame_highscore_match3', 'match3_highscore', 'match3-best-score'],
  },
  {
    id: 'jump',
    name: '跳一跳',
    description: '长按蓄力跳跃，落在中心获得连击加分',
    category: 'reflex',
    categoryLabel: '敏捷',
    accent: '#a855f7',
    accentSecondary: '#818cf8',
    accentRgb: '168, 85, 247',
    gradient: 'linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%)',
    scoreKeys: ['jumpjump-best-score', 'jumpjump_highscore', 'minigame_highscore_jump'],
  },
  {
    id: 'fruit',
    name: '接水果',
    description: '控制篮子接住水果得分，躲避炸弹',
    category: 'reflex',
    categoryLabel: '敏捷',
    accent: '#f43f5e',
    accentSecondary: '#fb7185',
    accentRgb: '244, 63, 94',
    gradient: 'linear-gradient(135deg, #f43f5e 0%, #e11d48 100%)',
    scoreKeys: ['fruitcatcher-best-score', 'fruitcatcher_highscore', 'minigame_highscore_fruit'],
  },
  {
    id: 'sokoban',
    name: '推箱子',
    description: '经典益智游戏，推动箱子到目标位置',
    category: 'strategy',
    categoryLabel: '策略',
    accent: '#14b8a6',
    accentSecondary: '#2dd4bf',
    accentRgb: '20, 184, 166',
    gradient: 'linear-gradient(135deg, #14b8a6 0%, #0d9488 100%)',
    scoreKeys: ['minigame_highscore_sokoban', 'sokoban_highscore', 'sokoban-best-score'],
  },
  {
    id: 'spire',
    name: '深渊尖塔',
    description:
      '高构筑深度肉鸽爬塔卡牌：超频连击、黑曜铁壁、暗网病毒三大流派，34张质变升级卡牌与18件遗物',
    category: 'strategy',
    categoryLabel: '策略',
    accent: '#e11d48',
    accentSecondary: '#a855f7',
    accentRgb: '225, 29, 72',
    gradient: 'linear-gradient(135deg, #e11d48 0%, #a855f7 100%)',
    scoreKeys: ['minigame_highscore_spire', 'cyberspire_highscore', 'spire-best-score'],
  },
]

const MINI_GAME_MAP = new Map<string, MiniGameMeta>(MINI_GAMES.map((game) => [game.id, game]))

export function isMiniGameId(id: string): id is MiniGameId {
  return MINI_GAME_MAP.has(id)
}

export function getMiniGameMeta(id: string): MiniGameMeta | undefined {
  return MINI_GAME_MAP.get(id)
}

function parsePositiveScore(raw: string | null): number | null {
  if (!raw) return null
  const parsed = Number.parseInt(raw.trim(), 10)
  if (!Number.isFinite(parsed) || parsed <= 0) return null
  return parsed
}

/**
 * Safely reads the highest recorded localStorage score for a mini-game.
 * Checks both unified keys and existing legacy keys; returns null when unavailable or <= 0.
 */
export function readMiniGameHighScore(gameId: MiniGameId): number | null {
  if (typeof window === 'undefined') return null
  const meta = MINI_GAME_MAP.get(gameId)
  if (!meta) return null

  let best: number | null = null
  for (const key of meta.scoreKeys) {
    try {
      const value = parsePositiveScore(window.localStorage.getItem(key))
      if (value !== null && (best === null || value > best)) {
        best = value
      }
    } catch {
      // Ignore storage access errors (private mode / blocked storage)
      return best
    }
  }

  return best
}

/**
 * Reads high scores for all mini-games into a map keyed by MiniGameId.
 */
export function readAllMiniGameHighScores(): Partial<Record<MiniGameId, number>> {
  const scores: Partial<Record<MiniGameId, number>> = {}
  for (const game of MINI_GAMES) {
    const score = readMiniGameHighScore(game.id)
    if (score !== null) {
      scores[game.id] = score
    }
  }
  return scores
}

/**
 * Safely writes a new high score using the primary key for that mini-game
 * when it exceeds the previously recorded value.
 */
export function writeMiniGameHighScore(gameId: MiniGameId, score: number): number | null {
  if (typeof window === 'undefined' || !Number.isFinite(score) || score <= 0) return null
  const normalized = Math.floor(score)
  const current = readMiniGameHighScore(gameId)
  if (current !== null && normalized <= current) {
    return current
  }

  const meta = MINI_GAME_MAP.get(gameId)
  const primaryKey = meta?.scoreKeys[0] ?? `minigame_highscore_${gameId}`
  try {
    window.localStorage.setItem(primaryKey, String(normalized))
    return normalized
  } catch {
    return current
  }
}

export interface StandaloneGameMeta {
  id: 'godot-tower-defense'
  route: '/tower-defense'
  name: string
  description: string
  category: MiniGameCategory
  categoryLabel: string
  engineBadge: string
  accent: string
  accentSecondary: string
  accentRgb: string
  scoreKeys: readonly string[]
}

export const GODOT_TOWER_DEFENSE_META: StandaloneGameMeta = {
  id: 'godot-tower-defense',
  route: '/tower-defense',
  name: '塔防 · Godot 引擎版',
  description: 'Godot 4.3 Web/WASM 引擎驱动：3 类防御塔三阶升级、10 波攻防与倍速战术推演',
  category: 'strategy',
  categoryLabel: '策略',
  engineBadge: 'Godot 4.3 · WebGL',
  accent: '#2dd4bf',
  accentSecondary: '#38bdf8',
  accentRgb: '45, 212, 191',
  scoreKeys: ['minigame_highscore_godot_tower', 'godot_tower_defense_highscore'],
}

export function readGodotTowerDefenseHighScore(): number | null {
  if (typeof window === 'undefined') return null
  let best: number | null = null
  for (const key of GODOT_TOWER_DEFENSE_META.scoreKeys) {
    try {
      const value = parsePositiveScore(window.localStorage.getItem(key))
      if (value !== null && (best === null || value > best)) {
        best = value
      }
    } catch {
      return best
    }
  }
  return best
}

export function writeGodotTowerDefenseHighScore(score: number): number | null {
  if (typeof window === 'undefined' || !Number.isFinite(score) || score <= 0) return null
  const normalized = Math.floor(score)
  const current = readGodotTowerDefenseHighScore()
  if (current !== null && normalized <= current) {
    return current
  }
  const primaryKey = GODOT_TOWER_DEFENSE_META.scoreKeys[0]
  try {
    window.localStorage.setItem(primaryKey, String(normalized))
    return normalized
  } catch {
    return current
  }
}
