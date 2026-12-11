import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  ALL_SITE_APPS,
  HOME_PORTAL_APP,
  SITE_APPS,
  getAppById,
  getAppSwitcherSections,
  isSameDevServer,
  resolveAppHref,
  shouldInterceptAppNavigation,
} from '../src/AppHeader/apps.ts'

const CJK_RE = /[\u4e00-\u9fff]/

function parseHexToRelativeLuminance(hex: string): number {
  const normalized = hex.trim().replace(/^#/, '')
  assert.equal(normalized.length, 6, `expected 6-digit hex color, got ${hex}`)
  const channels = [0, 2, 4].map((offset) => {
    const srgb = Number.parseInt(normalized.slice(offset, offset + 2), 16) / 255
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = parseHexToRelativeLuminance(fgHex)
  const l2 = parseHexToRelativeLuminance(bgHex)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

test('SITE_APPS and HOME_PORTAL_APP define complete, unique, English site navigation metadata', () => {
  assert.equal(SITE_APPS.length, 3)
  assert.equal(ALL_SITE_APPS.length, 4)

  const ids = new Set(ALL_SITE_APPS.map((item) => item.id))
  const hrefs = new Set(ALL_SITE_APPS.map((item) => item.href))
  assert.equal(ids.size, 4)
  assert.equal(hrefs.size, 4)

  for (const app of ALL_SITE_APPS) {
    assert.ok(app.name.trim().length > 0)
    assert.ok(app.description.trim().length > 0)
    assert.equal(CJK_RE.test(app.name), false, `app name must be English: ${app.name}`)
    assert.ok(app.href.startsWith('/'), `expected root-relative href: ${app.href}`)
    assert.match(app.accent, /^#[0-9a-f]{6}$/i)
  }

  assert.equal(getAppById('game-gallery').href, '/game-gallery/')
  assert.equal(getAppById('fund').href, '/fund/')
  assert.equal(getAppById('network-tools').href, '/network-tools')
  assert.equal(getAppById('home').href, '/')
  assert.equal(HOME_PORTAL_APP.name, 'Home Portal')
})

test('resolveAppHref returns production paths in prod and cross-port localhost URLs in dev', () => {
  const game = getAppById('game-gallery')
  const fund = getAppById('fund')
  const net = getAppById('network-tools')
  const home = getAppById('home')

  // Production always returns canonical root-relative hrefs
  assert.equal(resolveAppHref(game, { isDev: false, currentApp: 'fund' }), '/game-gallery/')
  assert.equal(resolveAppHref(fund, { isDev: false, currentApp: 'home' }), '/fund/')
  assert.equal(resolveAppHref(net, { isDev: false, currentApp: 'game-gallery' }), '/network-tools')
  assert.equal(resolveAppHref(home, { isDev: false, currentApp: 'fund' }), '/')

  // Dev mode: home and network-tools share port 5175
  assert.equal(isSameDevServer('home', 'network-tools'), true)
  assert.equal(isSameDevServer('fund', 'game-gallery'), false)

  assert.equal(resolveAppHref(net, { isDev: true, currentApp: 'home' }), '/network-tools')
  assert.equal(resolveAppHref(home, { isDev: true, currentApp: 'network-tools' }), '/')
  assert.equal(resolveAppHref(game, { isDev: true, currentApp: 'home' }), 'http://localhost:5173/')
  assert.equal(resolveAppHref(fund, { isDev: true, currentApp: 'home' }), 'http://localhost:5174/')
  assert.equal(
    resolveAppHref(net, { isDev: true, currentApp: 'fund' }),
    'http://localhost:5175/network-tools'
  )
  assert.equal(
    resolveAppHref(home, { isDev: true, currentApp: 'game-gallery' }),
    'http://localhost:5175/'
  )
})

test('shouldInterceptAppNavigation only intercepts unmodified primary clicks', () => {
  const base = {
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
  }

  assert.equal(shouldInterceptAppNavigation(base), true)
  assert.equal(shouldInterceptAppNavigation({ ...base, metaKey: true }), false)
  assert.equal(shouldInterceptAppNavigation({ ...base, ctrlKey: true }), false)
  assert.equal(shouldInterceptAppNavigation({ ...base, shiftKey: true }), false)
  assert.equal(shouldInterceptAppNavigation({ ...base, altKey: true }), false)
  assert.equal(shouldInterceptAppNavigation({ ...base, button: 1 }), false)
  assert.equal(shouldInterceptAppNavigation({ ...base, button: 2 }), false)
  assert.equal(shouldInterceptAppNavigation({ ...base, defaultPrevented: true }), false)
})

test('getAppSwitcherSections marks exactly one active entry matching currentApp', () => {
  const fundSections = getAppSwitcherSections('fund')
  assert.equal(fundSections.apps.filter((item) => item.active).length, 1)
  assert.equal(fundSections.apps.find((item) => item.active)?.id, 'fund')
  assert.equal(fundSections.portal.active, false)

  const homeSections = getAppSwitcherSections('home')
  assert.equal(homeSections.apps.filter((item) => item.active).length, 0)
  assert.equal(homeSections.portal.active, true)
})

test('Design Tokens CSS defines all required --dg-* tokens with WCAG AA text contrast', () => {
  const tokensCss = readFileSync(new URL('../src/tokens.css', import.meta.url), 'utf8')
  const requiredTokens = [
    '--dg-bg-base',
    '--dg-bg-surface',
    '--dg-bg-elevated',
    '--dg-bg-hover',
    '--dg-bg-overlay',
    '--dg-border-subtle',
    '--dg-border-strong',
    '--dg-specular-top',
    '--dg-text-primary',
    '--dg-text-secondary',
    '--dg-text-muted',
    '--dg-brand-accent',
    '--dg-status-online',
    '--dg-font-sans',
    '--dg-font-mono',
    '--dg-radius-sm',
    '--dg-radius-md',
    '--dg-radius-lg',
  ]

  const tokenValues = new Map<string, string>()
  for (const token of requiredTokens) {
    const match = tokensCss.match(new RegExp(`${token}:\\s*([^;]+);`))
    assert.ok(match, `missing token ${token} in packages/ui/src/tokens.css`)
    tokenValues.set(token, match[1].trim())
  }

  const bgBase = tokenValues.get('--dg-bg-base')!
  const bgSurface = tokenValues.get('--dg-bg-surface')!
  for (const textToken of ['--dg-text-primary', '--dg-text-secondary', '--dg-text-muted']) {
    const fg = tokenValues.get(textToken)!
    assert.ok(
      contrastRatio(fg, bgBase) >= 4.5,
      `${textToken} (${fg}) contrast against ${bgBase} must be >= 4.5`
    )
    assert.ok(
      contrastRatio(fg, bgSurface) >= 4.5,
      `${textToken} (${fg}) contrast against ${bgSurface} must be >= 4.5`
    )
  }
})
