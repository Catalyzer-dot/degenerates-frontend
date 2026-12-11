import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveTowerDefenseUrl } from '../src/utils/towerDefense.ts'

test('uses site-root /godot-tower-defense/index.html in production regardless of BASE_URL', () => {
  assert.equal(
    resolveTowerDefenseUrl({
      isDev: false,
      baseUrl: '/game-gallery/',
    }),
    '/godot-tower-defense/index.html'
  )
})

test('preserves Vite baseUrl prefix in local development', () => {
  assert.equal(
    resolveTowerDefenseUrl({
      isDev: true,
      baseUrl: '/',
    }),
    '/godot-tower-defense/index.html'
  )
  assert.equal(
    resolveTowerDefenseUrl({
      isDev: true,
      baseUrl: '/game-gallery/',
    }),
    '/game-gallery/godot-tower-defense/index.html'
  )
})

test('allows explicit VITE_TOWER_DEFENSE_URL override', () => {
  assert.equal(
    resolveTowerDefenseUrl({
      customUrl: ' https://cdn.example.com/td/index.html ',
      isDev: false,
      baseUrl: '/game-gallery/',
    }),
    'https://cdn.example.com/td/index.html'
  )
})
