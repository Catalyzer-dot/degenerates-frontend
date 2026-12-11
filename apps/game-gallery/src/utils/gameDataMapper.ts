import type {
  BackendGame,
  CreateGameRequest,
  UserGame,
  UserGameWithDetails,
  UpdateUserGameResult,
  Game,
  GameStatus,
  Genre,
} from '../types'

// ==================== Helper Functions ====================

/**
 * 兼容后端返回 release_date_text / release_date 双字段
 */
function resolveReleaseDate(source: {
  release_date?: string | null
  release_date_text?: string | null
}): string | undefined {
  return source.release_date_text || source.release_date || undefined
}

/**
 * 规范化发往后端的游戏创建/更新 payload 中的发售日字段：
 * 统一收口为后端原生字段 `release_date_text` 且不再附带 `release_date`，
 * 避免与后端 `#[serde(alias = "release_date")]` 触发 serde_json duplicate field (422)。
 */
function withAlignedReleaseDate<T extends { release_date?: string; release_date_text?: string }>(
  payload: T
): Omit<T, 'release_date'> & { release_date_text?: string } {
  const releaseDate = resolveReleaseDate(payload)
  const { release_date: _legacyReleaseDate, ...rest } = payload
  if (!releaseDate) {
    return rest
  }

  return {
    ...rest,
    release_date_text: releaseDate,
  }
}

const VALID_GAME_STATUSES = new Set<string>(['playing', 'queueing', 'completion'])

function isUserGamePayload(value: unknown): value is UserGame {
  if (!value || typeof value !== 'object') {
    return false
  }
  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.game_id === 'string' &&
    typeof candidate.status === 'string' &&
    VALID_GAME_STATUSES.has(candidate.status)
  )
}

function isMessagePayload(value: unknown): value is { message: string } {
  if (!value || typeof value !== 'object') {
    return false
  }
  const candidate = value as Record<string, unknown>
  return typeof candidate.message === 'string'
}

/**
 * 解析 PATCH /api/users/me/games/:game_id/status 返回结果：
 * - 兼容后端返回 `{ data: { message } }` 或 `{ message }`
 * - 兼容后端返回 `{ data: UserGame }` 或 `UserGame`
 * - 避免将 `{ message }` 误当成 UserGame 实体覆盖本地字段
 */
function parseUpdateUserGameResponse(payload: unknown): UpdateUserGameResult | null {
  if (!payload || typeof payload !== 'object') {
    return null
  }

  const record = payload as Record<string, unknown>
  const inner = 'data' in record ? record.data : payload

  if (isUserGamePayload(inner)) {
    return {
      userGame: inner,
      message: isMessagePayload(inner) ? inner.message : undefined,
    }
  }

  if (isMessagePayload(inner)) {
    return {
      userGame: null,
      message: inner.message,
    }
  }

  return null
}

/**
 * 合并后端游戏数据和用户游戏数据为前端 Game 类型
 * @param backendGames - 后端游戏列表
 * @param userGames - 用户游戏关系列表（可选，如果后端已包含用户数据则可为 null）
 * @returns 合并后的前端游戏列表
 */
function mergeGameData(
  backendGames: BackendGame[] | UserGameWithDetails[],
  userGames: UserGame[] | null
): Game[] {
  // Happy Path: 后端已包含用户游戏数据（新 API 架构）
  if (!userGames) {
    return (backendGames as UserGameWithDetails[])
      .filter((backendGame) => backendGame.status !== undefined)
      .map((backendGame) => ({
        id: backendGame.id,
        name: backendGame.name,
        status: backendGame.status!,
        isPinned: backendGame.is_pinned ?? false,
        sortOrder: backendGame.sort_order ?? 0,
        // 用户游戏列表接口会返回用户入库时间 added_at，优先用它保证分页排序稳定
        addedAt: backendGame.added_at ?? backendGame.created_at,
        lastUpdated: backendGame.updated_at,
        steamUrl: backendGame.steam_url,
        coverImage: backendGame.capsule_image,
        // 优先使用后端返回的数据（如果有）
        positivePercentage: backendGame.positive_percentage ?? undefined,
        totalReviews: backendGame.total_reviews ?? undefined,
        chinesePositivePercentage: undefined,
        chineseTotalReviews: undefined,
        releaseDate: resolveReleaseDate(backendGame),
        lastUpdatePublishedAt: backendGame.last_update_published_at,
        comingSoon: backendGame.categories?.includes('Coming Soon'),
        isEarlyAccess:
          backendGame.is_early_access ?? backendGame.categories?.includes('Early Access'),
        genres: (backendGame.genres as string[] | undefined)?.map(
          (name: string): Genre => ({ id: name, description: name })
        ),
      }))
  }

  // 旧 API 架构：创建用户游戏映射表并合并
  const userGameMap = new Map<string, UserGame>()
  for (const userGame of userGames) {
    userGameMap.set(userGame.game_id, userGame)
  }

  // 合并数据
  const games: Game[] = []
  for (const backendGame of backendGames) {
    const userGame = userGameMap.get(backendGame.id)

    // Happy Path: 后端游戏不在用户库中，跳过
    if (!userGame) {
      continue
    }

    const game: Game = {
      id: backendGame.id,
      name: backendGame.name,
      status: userGame.status,
      isPinned: userGame.is_pinned,
      sortOrder: userGame.sort_order ?? 0,
      addedAt: userGame.added_at ?? userGame.created_at ?? backendGame.created_at,
      lastUpdated: backendGame.updated_at,
      steamUrl: backendGame.steam_url,
      coverImage: backendGame.capsule_image,
      // 优先使用后端返回的数据（如果有）
      positivePercentage: backendGame.positive_percentage ?? undefined,
      totalReviews: backendGame.total_reviews ?? undefined,
      chinesePositivePercentage: undefined,
      chineseTotalReviews: undefined,
      releaseDate: resolveReleaseDate(backendGame),
      lastUpdatePublishedAt: backendGame.last_update_published_at,
      comingSoon: backendGame.categories?.includes('Coming Soon'),
      isEarlyAccess:
        backendGame.is_early_access ?? backendGame.categories?.includes('Early Access'),
      genres: (backendGame.genres as string[] | undefined)?.map(
        (name: string): Genre => ({ id: name, description: name })
      ),
    }

    games.push(game)
  }

  return games
}

/**
 * 从 Steam URL 提取 App ID
 * @param steamUrl - Steam 商店链接
 * @returns App ID 或 null
 */
function extractAppIdFromSteamUrl(steamUrl: string): number | null {
  const match = steamUrl.match(/\/app\/(\d+)/)
  if (!match) {
    return null
  }

  return parseInt(match[1])
}

/**
 * 将前端 Game 对象转换为后端 CreateGameRequest 参数
 * @param game - 前端游戏对象（部分字段）
 * @returns 后端创建游戏请求参数
 */
function toCreateGameRequest(game: {
  appId: number
  name: string
  steamUrl?: string
  coverImage?: string
  type?: string
  status?: GameStatus
  positivePercentage?: number
  totalReviews?: number
  chinesePositivePercentage?: number
  chineseTotalReviews?: number
  releaseDate?: string
  comingSoon?: boolean
  isEarlyAccess?: boolean
}): CreateGameRequest {
  return withAlignedReleaseDate({
    app_id: game.appId,
    name: game.name,
    type: game.type || 'game',
    steam_url: game.steamUrl,
    capsule_image: game.coverImage,
    status: game.status || 'queueing',
    positive_percentage: game.positivePercentage,
    total_reviews: game.totalReviews,
    chinese_positive_percentage: game.chinesePositivePercentage,
    chinese_total_reviews: game.chineseTotalReviews,
    release_date_text: game.releaseDate,
    coming_soon: game.comingSoon,
    is_early_access: game.isEarlyAccess,
  })
}

// ==================== Exports ====================

export {
  mergeGameData,
  extractAppIdFromSteamUrl,
  toCreateGameRequest,
  resolveReleaseDate,
  withAlignedReleaseDate,
  parseUpdateUserGameResponse,
}
