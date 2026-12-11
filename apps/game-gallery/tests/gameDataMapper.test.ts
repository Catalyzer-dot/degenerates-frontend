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

test('toCreateGameRequest sends only release_date_text without duplicate release_date', () => {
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
  assert.equal('release_date' in payload, false)
})

test('withAlignedReleaseDate normalizes to release_date_text only and strips release_date', () => {
  const fromLegacy = withAlignedReleaseDate({ release_date: '2025-01-01' })
  assert.deepEqual(fromLegacy, { release_date_text: '2025-01-01' })
  assert.equal('release_date' in fromLegacy, false)

  const fromBoth = withAlignedReleaseDate({
    release_date: '2025-01-01',
    release_date_text: '2026 Q2',
  })
  assert.deepEqual(fromBoth, { release_date_text: '2026 Q2' })
  assert.equal('release_date' in fromBoth, false)

  const noDatePayload: { name: string; release_date?: string; release_date_text?: string } = {
    name: 'No Date',
  }
  const normalizedNoDate = withAlignedReleaseDate(noDatePayload)
  assert.deepEqual(normalizedNoDate, { name: 'No Date' })
  assert.equal('release_date' in normalizedNoDate, false)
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
  assert.equal(
    parseUpdateUserGameResponse({
      data: { ...userGame, status: 'invalid_status' },
    }),
    null
  )
})

test('extractAppIdFromSteamUrl extracts numeric Steam app ID', () => {
  assert.equal(extractAppIdFromSteamUrl('https://store.steampowered.com/app/570/Dota_2/'), 570)
  assert.equal(extractAppIdFromSteamUrl('https://example.com/no-app'), null)
})
