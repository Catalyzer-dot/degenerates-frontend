import assert from 'node:assert/strict'
import test from 'node:test'
import {
  extractAppIdFromSteamUrl,
  mergeGameData,
  parseUpdateUserGameResponse,
  resolveReleaseDate,
  toCreateGameRequest,
  withAlignedReleaseDate,
} from '../src/utils/gameDataMapper.ts'

test('toCreateGameRequest populates both release_date_text and release_date', () => {
  const payload = toCreateGameRequest({
    appId: 1245620,
    name: 'Elden Ring',
    steamUrl: 'https://store.steampowered.com/app/1245620/ELDEN_RING/',
    releaseDate: '2022 年 2 月 25 日',
    comingSoon: false,
    isEarlyAccess: false,
  })

  assert.equal(payload.app_id, 1245620)
  assert.equal(payload.release_date_text, '2022 年 2 月 25 日')
  assert.equal(payload.release_date, '2022 年 2 月 25 日')
})

test('withAlignedReleaseDate mirrors either release_date or release_date_text', () => {
  assert.deepEqual(withAlignedReleaseDate({ release_date: '2025-01-01' }), {
    release_date: '2025-01-01',
    release_date_text: '2025-01-01',
  })
  assert.deepEqual(withAlignedReleaseDate({ release_date_text: '2026 Q2' }), {
    release_date: '2026 Q2',
    release_date_text: '2026 Q2',
  })
  const noDatePayload: { name: string; release_date?: string; release_date_text?: string } = {
    name: 'No Date',
  }
  assert.deepEqual(withAlignedReleaseDate(noDatePayload), { name: 'No Date' })
})

test('resolveReleaseDate and mergeGameData read both release_date_text and release_date', () => {
  assert.equal(resolveReleaseDate({ release_date_text: '2024-08-20' }), '2024-08-20')
  assert.equal(resolveReleaseDate({ release_date: '2024-08-20' }), '2024-08-20')
  assert.equal(
    resolveReleaseDate({ release_date: '', release_date_text: '2024-08-20' }),
    '2024-08-20'
  )
  assert.equal(resolveReleaseDate({}), undefined)

  const merged = mergeGameData(
    [
      {
        id: 'game-1',
        app_id: 2358720,
        name: 'Black Myth: Wukong',
        type: 'game',
        is_free: false,
        release_date_text: '2024 年 8 月 20 日',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-02T00:00:00Z',
        status: 'playing',
        is_pinned: true,
        sort_order: 1,
      },
    ],
    null
  )

  assert.equal(merged.length, 1)
  assert.equal(merged[0].releaseDate, '2024 年 8 月 20 日')
  assert.equal(merged[0].status, 'playing')
  assert.equal(merged[0].isPinned, true)
})

test('parseUpdateUserGameResponse supports MessageResponse without clobbering UserGame', () => {
  const wrappedMessage = parseUpdateUserGameResponse({
    data: { message: 'game status updated successfully' },
  })
  assert.deepEqual(wrappedMessage, {
    userGame: null,
    message: 'game status updated successfully',
  })

  const bareMessage = parseUpdateUserGameResponse({
    message: 'updated',
  })
  assert.deepEqual(bareMessage, {
    userGame: null,
    message: 'updated',
  })
})

test('parseUpdateUserGameResponse supports full UserGame payload and rejects malformed payloads', () => {
  const userGame = {
    id: 'ug-1',
    user_id: 'user-1',
    game_id: 'game-1',
    status: 'completion',
    is_pinned: false,
    updated_at: '2026-05-01T08:00:00Z',
  }

  assert.deepEqual(parseUpdateUserGameResponse({ data: userGame }), {
    userGame,
    message: undefined,
  })
  assert.deepEqual(parseUpdateUserGameResponse(userGame), {
    userGame,
    message: undefined,
  })
  assert.equal(parseUpdateUserGameResponse(null), null)
  assert.equal(parseUpdateUserGameResponse({ data: {} }), null)
})

test('extractAppIdFromSteamUrl extracts numeric Steam app ID', () => {
  assert.equal(extractAppIdFromSteamUrl('https://store.steampowered.com/app/570/Dota_2/'), 570)
  assert.equal(extractAppIdFromSteamUrl('https://example.com/no-app'), null)
})
