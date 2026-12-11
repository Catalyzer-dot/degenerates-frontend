import assert from 'node:assert/strict'
import test from 'node:test'
import nrouterRelease from '../src/data/nrouterRelease.json' with { type: 'json' }
import {
  NETWORK_TOOLS_SECTION,
  NROUTER_LATEST_VERSION,
  collectToolExternalUrls,
  isLatestReleaseDownloadUrl,
  networkTools,
} from '../src/data/networkTools.ts'
import {
  HOME_PATH,
  NETWORK_TOOLS_PATH,
  normalizePathname,
  resolveHomeRoute,
  shouldInterceptNavigation,
} from '../src/routes.ts'

const RFC1918_IPV4_RE =
  /\b(?:10(?:\.\d{1,3}){3}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|192\.168(?:\.\d{1,3}){2})\b/
const CJK_RE = /[\u4e00-\u9fff]/

test('network tools section has broad English home card metadata and subpage metadata', () => {
  assert.equal(NETWORK_TOOLS_SECTION.cardTitle, 'Network Tools')
  assert.ok(NETWORK_TOOLS_SECTION.cardDescription.length > 0)
  assert.equal(CJK_RE.test(NETWORK_TOOLS_SECTION.cardTitle), false)
  assert.equal(CJK_RE.test(NETWORK_TOOLS_SECTION.cardDescription), false)
  assert.equal(/\b(?:router|firmware)\b/i.test(NETWORK_TOOLS_SECTION.cardDescription), false)
  assert.equal(NETWORK_TOOLS_SECTION.title, '网络工具专区')
  assert.ok(NETWORK_TOOLS_SECTION.subtitle.length > 0)
  assert.equal(NETWORK_TOOLS_SECTION.subtitle.includes('路由'), false)
  assert.ok(networkTools.length >= 1)
})

test('every network tool uses permanent latest GitHub release download links and sanitized copy', () => {
  const disallowedTerms = ['公司']

  for (const tool of networkTools) {
    assert.ok(tool.name.trim().length > 0)
    assert.ok(tool.repoSlug.trim().length > 0)
    assert.ok(tool.environmentTags.length > 0)
    assert.ok(tool.distributionNotice.includes('公开'))
    assert.ok(tool.distributionNotice.includes('免登录'))
    assert.equal(tool.distributionNotice.includes('404'), false)
    assert.equal(tool.distributionNotice.includes('需登录'), false)

    for (const download of tool.downloads) {
      assert.equal(
        isLatestReleaseDownloadUrl(download.href),
        true,
        `expected permanent latest download URL for ${download.id}: ${download.href}`
      )
      assert.equal(
        download.href.endsWith(`/${download.filename}`),
        true,
        `expected download URL to end with /${download.filename}: ${download.href}`
      )
    }

    for (const url of collectToolExternalUrls(tool)) {
      assert.ok(url.startsWith('https://github.com/'), `expected https GitHub URL: ${url}`)
    }

    const combinedCopy = [
      NETWORK_TOOLS_SECTION.eyebrow,
      NETWORK_TOOLS_SECTION.title,
      NETWORK_TOOLS_SECTION.cardTitle,
      NETWORK_TOOLS_SECTION.cardDescription,
      NETWORK_TOOLS_SECTION.subtitle,
      tool.name,
      tool.repoSlug,
      tool.latestVersion,
      tool.summary,
      ...(tool.highlights?.flatMap((item) => [item.label, item.detail]) ?? []),
      tool.distributionNotice,
      ...tool.environmentTags,
      ...tool.downloads.flatMap((d) => [d.label, d.filename, d.size ?? '']),
      ...tool.repoLinks.flatMap((link) => [link.label, link.badge ?? '']),
    ].join(' ')

    for (const term of disallowedTerms) {
      assert.equal(combinedCopy.includes(term), false, `disallowed term "${term}" found in copy`)
    }
    assert.equal(
      RFC1918_IPV4_RE.test(combinedCopy),
      false,
      'RFC1918 private IP address must not appear in public copy'
    )
  }
})

const NROUTER_VERSION_RE = /^v\d+\.\d+\.\d+-merlin$/
const PACKAGE_SIZE_MB_RE = /^\d+\.\d{2} MB$/

test('NRouter entry exposes concise download packages and GitHub documentation/releases links', () => {
  const nrouter = networkTools.find((tool) => tool.id === 'nrouter')
  assert.ok(nrouter, 'expected NRouter entry in networkTools')
  assert.equal(nrouter.name, 'NRouter')
  assert.equal(nrouter.repoSlug, 'releases/nrouter')
  assert.equal(NROUTER_LATEST_VERSION, nrouterRelease.latestVersion)
  assert.match(NROUTER_LATEST_VERSION, NROUTER_VERSION_RE)
  assert.equal(nrouter.latestVersion, NROUTER_LATEST_VERSION)
  assert.match(nrouterRelease.koolcenterSize, PACKAGE_SIZE_MB_RE)
  assert.match(nrouterRelease.merlinSize, PACKAGE_SIZE_MB_RE)
  assert.match(nrouterRelease.binarySize, PACKAGE_SIZE_MB_RE)

  const highlightText = [
    nrouter.summary,
    ...(nrouter.highlights?.flatMap((item) => [item.label, item.detail]) ?? []),
  ].join(' ')
  assert.ok(highlightText.includes('企业优先'))
  assert.ok(highlightText.includes('VPN订阅优先'))
  assert.ok(highlightText.includes('仅分流'))
  assert.ok(highlightText.includes('AnyConnect'))
  assert.ok(highlightText.includes('Shadowsocks'))
  assert.ok(highlightText.includes('obfs'))
  assert.ok(highlightText.includes('Trojan'))
  assert.ok(highlightText.includes('Clash YAML'))
  assert.ok(highlightText.includes('极简黑白'))
  assert.ok(highlightText.includes('默认直连模式'))
  assert.ok(highlightText.includes('登录门禁'))
  assert.ok(highlightText.includes('自定义下拉框'))
  assert.ok(highlightText.includes('前后端输入格式校验'))
  assert.equal(highlightText.includes('完全跳过 AnyConnect'), false)

  const downloadHrefs = new Map(nrouter.downloads.map((d) => [d.filename, d]))
  assert.equal(
    downloadHrefs.get('nrouter_koolcenter_arm64.tar.gz')?.href,
    'https://github.com/echo-valley/releases/releases/download/nrouter-latest/nrouter_koolcenter_arm64.tar.gz'
  )
  assert.equal(
    downloadHrefs.get('nrouter_koolcenter_arm64.tar.gz')?.size,
    nrouterRelease.koolcenterSize
  )
  assert.equal(downloadHrefs.get('nrouter_koolcenter_arm64.tar.gz')?.recommended, true)
  assert.equal(
    downloadHrefs.get('nrouter-merlin-arm64.tar.gz')?.href,
    'https://github.com/echo-valley/releases/releases/download/nrouter-latest/nrouter-merlin-arm64.tar.gz'
  )
  assert.equal(downloadHrefs.get('nrouter-merlin-arm64.tar.gz')?.size, nrouterRelease.merlinSize)

  const repoHrefs = new Set(nrouter.repoLinks.map((link) => link.href))
  assert.ok(repoHrefs.has('https://github.com/echo-valley/releases/tree/main/nrouter'))
  assert.ok(
    repoHrefs.has(
      `https://github.com/echo-valley/releases/releases/tag/nrouter-${NROUTER_LATEST_VERSION}`
    )
  )

  const releasesLink = nrouter.repoLinks.find((link) => link.id === 'github-releases')
  assert.ok(releasesLink?.badge?.includes(NROUTER_LATEST_VERSION))
})

test('isLatestReleaseDownloadUrl validates public echo-valley/releases permanent download links strictly', () => {
  assert.equal(
    isLatestReleaseDownloadUrl(
      'https://github.com/echo-valley/releases/releases/download/nrouter-latest/nrouter_koolcenter_arm64.tar.gz'
    ),
    true
  )
  assert.equal(
    isLatestReleaseDownloadUrl(
      'https://github.com/echo-valley/releases/releases/download/nrouter-latest/nrouter-merlin-arm64.tar.gz'
    ),
    true
  )
  assert.equal(
    isLatestReleaseDownloadUrl(
      'https://github.com/echo-valley/releases/releases/download/nrouter-latest/SHA256SUMS'
    ),
    true
  )
  assert.equal(
    isLatestReleaseDownloadUrl(
      `https://github.com/echo-valley/releases/releases/download/nrouter-${NROUTER_LATEST_VERSION}/SHA256SUMS`
    ),
    false
  )
  assert.equal(
    isLatestReleaseDownloadUrl(
      'https://github.com/echo-valley/merlin-anyconnect-router/releases/latest/download/SHA256SUMS'
    ),
    false
  )
  assert.equal(
    isLatestReleaseDownloadUrl(
      'https://github.com/echo-valley/releases/releases/download/nrouter-latest/nested/SHA256SUMS'
    ),
    false
  )
  assert.equal(
    isLatestReleaseDownloadUrl(
      'https://github.com/echo-valley/releases/releases/download/nrouter-latest/'
    ),
    false
  )
  assert.equal(
    isLatestReleaseDownloadUrl(
      'http://github.com/echo-valley/releases/releases/download/nrouter-latest/SHA256SUMS'
    ),
    false
  )
  assert.equal(
    isLatestReleaseDownloadUrl(
      'https://example.com/echo-valley/releases/releases/download/nrouter-latest/SHA256SUMS'
    ),
    false
  )
  assert.equal(isLatestReleaseDownloadUrl('not-a-url'), false)
})

test('home and subpage route resolution handles trailing slashes, queries, and fallback', () => {
  assert.equal(normalizePathname('/'), HOME_PATH)
  assert.equal(normalizePathname(''), HOME_PATH)
  assert.equal(normalizePathname('/network-tools'), NETWORK_TOOLS_PATH)
  assert.equal(normalizePathname('/network-tools/'), NETWORK_TOOLS_PATH)
  assert.equal(normalizePathname('/network-tools///?ref=home#top'), NETWORK_TOOLS_PATH)

  assert.equal(resolveHomeRoute('/'), 'home')
  assert.equal(resolveHomeRoute('/network-tools'), 'network-tools')
  assert.equal(resolveHomeRoute('/network-tools/'), 'network-tools')
  assert.equal(resolveHomeRoute('/network-tools?tab=downloads'), 'network-tools')
  assert.equal(resolveHomeRoute('/unknown-path'), 'home')
})

test('shouldInterceptNavigation only intercepts plain unmodified left clicks', () => {
  const baseEvent = {
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
  }

  assert.equal(shouldInterceptNavigation(baseEvent), true)
  assert.equal(shouldInterceptNavigation({ ...baseEvent, metaKey: true }), false)
  assert.equal(shouldInterceptNavigation({ ...baseEvent, ctrlKey: true }), false)
  assert.equal(shouldInterceptNavigation({ ...baseEvent, shiftKey: true }), false)
  assert.equal(shouldInterceptNavigation({ ...baseEvent, altKey: true }), false)
  assert.equal(shouldInterceptNavigation({ ...baseEvent, button: 1 }), false)
  assert.equal(shouldInterceptNavigation({ ...baseEvent, defaultPrevented: true }), false)
})
