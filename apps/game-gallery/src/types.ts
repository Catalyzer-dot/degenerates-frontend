// ==================== Types ====================

// Game Types
type GameStatus = 'playing' | 'queueing' | 'completion'

interface Genre {
  id: string
  description: string
}

interface Game {
  id: string
  name: string
  status: GameStatus
  addedAt: string
  sortOrder?: number
  lastUpdated: string
  steamUrl?: string
  coverImage?: string
  positivePercentage?: number // 全球好评率
  totalReviews?: number // 全球评论数
  chinesePositivePercentage?: number // 中文区好评率
  chineseTotalReviews?: number // 中文区评论数
  releaseDate?: string
  lastUpdatePublishedAt?: string
  comingSoon?: boolean
  isEarlyAccess?: boolean
  genres?: Genre[]
  isPinned?: boolean
}

interface GameQueueData {
  games: Game[]
}

// Backend API Types
interface BackendGame {
  id: string
  app_id: number
  name: string
  description?: string
  short_description?: string
  header_image?: string
  capsule_image?: string
  steam_url?: string
  type: string
  is_free: boolean
  price_info?: {
    currency: string
    initial: number
    final: number
    discount_percent: number
  }
  platforms?: {
    windows: boolean
    mac: boolean
    linux: boolean
  }
  categories?: string[]
  genres?: string[]
  release_date?: string
  release_date_text?: string
  last_update_published_at?: string
  developers?: string[]
  publishers?: string[]
  metacritic_score?: number
  positive_percentage?: number // Steam 好评率
  total_reviews?: number // Steam 总评价数
  is_early_access?: boolean // 是否抢先体验
  created_at: string
  updated_at: string
}

// Pagination Types
interface Pagination {
  page: number
  page_size: number
  total_count: number
  total_pages: number
  has_next: boolean
  has_prev: boolean
}

// 用户游戏基础关系（POST/PATCH/DELETE 返回）
interface UserGame {
  id: string
  user_id: string
  game_id: string
  status: GameStatus
  is_pinned: boolean
  sort_order?: number
  added_at?: string
  created_at?: string
  updated_at: string
}

// 用户游戏列表项（GET /api/users/me/games 返回，包含完整游戏信息）
interface UserGameWithDetails extends BackendGame {
  status: GameStatus
  is_pinned: boolean
  sort_order: number
  added_at?: string
}

// Game API Request/Response Types
interface CreateGameRequest {
  app_id: number
  name: string
  type: string
  description?: string
  short_description?: string
  header_image?: string
  capsule_image?: string
  steam_url?: string
  status?: GameStatus
  is_free?: boolean
  categories?: string[]
  genres?: string[]
  developers?: string[]
  publishers?: string[]
  positive_percentage?: number
  total_reviews?: number
  chinese_positive_percentage?: number
  chinese_total_reviews?: number
  release_date?: string
  release_date_text?: string
  coming_soon?: boolean
  is_early_access?: boolean
}

interface CreateGameResponse {
  data: {
    id: string
    app_id: number
    name: string
    created_at: string
  }
}

interface UpdateGameRequest {
  name?: string
  description?: string
  short_description?: string
  header_image?: string
  capsule_image?: string
  categories?: string[]
  genres?: string[]
  is_free?: boolean
  release_date?: string
  release_date_text?: string
  coming_soon?: boolean
  is_early_access?: boolean
  positive_percentage?: number
  total_reviews?: number
}

interface UpdateGameResponse {
  data: {
    message: string
    id: string
  }
}

interface GetGamesResponse {
  data: BackendGame[]
  pagination: Pagination
}

interface GetGameResponse {
  data: BackendGame
}

interface DeleteGameResponse {
  data: {
    message: string
    id: string
  }
}

// User Game API Request/Response Types
interface AddUserGameRequest {
  game_id?: string
  app_id?: number
  status?: GameStatus
  is_pinned?: boolean
  sort_order?: number
}

interface AddUserGameResponse {
  data: UserGame
}

interface AddUserGameErrorResponse {
  error: 'game_not_found'
  app_id?: number
}

interface MessageResponse {
  message: string
}

interface UpdateUserGameRequest {
  status?: GameStatus
  is_pinned?: boolean
}

type UpdateUserGameResponse =
  | {
      data: UserGame | MessageResponse
    }
  | MessageResponse
  | UserGame

interface UpdateUserGameResult {
  userGame: UserGame | null
  message?: string
}

interface GetUserGamesResponse {
  data: UserGameWithDetails[]
  pagination: Pagination
}

// ==================== Exports ====================

export type {
  GameStatus,
  Genre,
  Game,
  GameQueueData,
  BackendGame,
  Pagination,
  UserGame,
  UserGameWithDetails,
  CreateGameRequest,
  CreateGameResponse,
  UpdateGameRequest,
  UpdateGameResponse,
  DeleteGameResponse,
  GetGamesResponse,
  GetGameResponse,
  AddUserGameRequest,
  AddUserGameResponse,
  AddUserGameErrorResponse,
  MessageResponse,
  UpdateUserGameRequest,
  UpdateUserGameResponse,
  UpdateUserGameResult,
  GetUserGamesResponse,
}
