import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_API_BASE_URL, normalizeApiBaseUrl } from '../src/url.ts'

test('falls back to default base URL only when VITE_API_URL is undefined', () => {
  assert.equal(normalizeApiBaseUrl(undefined), DEFAULT_API_BASE_URL)
  assert.equal(normalizeApiBaseUrl(undefined, ''), '')
  assert.equal(
    normalizeApiBaseUrl(undefined, 'http://localhost:8080/api/'),
    'http://localhost:8080'
  )
})

test('preserves empty string for same-origin and Vite local proxy', () => {
  assert.equal(normalizeApiBaseUrl(''), '')
  assert.equal(normalizeApiBaseUrl('   '), '')
  assert.equal(normalizeApiBaseUrl('', 'https://degenerates.site'), '')
})

test('strips trailing slashes and accidental trailing /api segments', () => {
  assert.equal(normalizeApiBaseUrl('http://localhost:8080'), 'http://localhost:8080')
  assert.equal(normalizeApiBaseUrl('http://localhost:8080/'), 'http://localhost:8080')
  assert.equal(normalizeApiBaseUrl('http://localhost:8080///'), 'http://localhost:8080')
  assert.equal(normalizeApiBaseUrl('http://localhost:8080/api'), 'http://localhost:8080')
  assert.equal(normalizeApiBaseUrl('http://localhost:8080/api/'), 'http://localhost:8080')
  assert.equal(normalizeApiBaseUrl('http://localhost:8080/API///'), 'http://localhost:8080')
  assert.equal(normalizeApiBaseUrl('/api'), '')
  assert.equal(normalizeApiBaseUrl('/api/'), '')
  assert.equal(normalizeApiBaseUrl('/'), '')
})

test('does not strip non-trailing /api hostnames or other path suffixes', () => {
  assert.equal(normalizeApiBaseUrl('https://api.degenerates.site/'), 'https://api.degenerates.site')
  assert.equal(
    normalizeApiBaseUrl('https://degenerates.site/myapi/'),
    'https://degenerates.site/myapi'
  )
})
