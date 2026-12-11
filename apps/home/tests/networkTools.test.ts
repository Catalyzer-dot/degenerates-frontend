import assert from 'node:assert/strict'
import test from 'node:test'
import {
  NETWORK_TOOLS_SECTION,
  collectToolExternalUrls,
  isLatestReleaseDownloadUrl,
  networkTools,
} from '../src/data/networkTools.ts'

test('network tools section has required metadata and at least one tool', () => {
  assert.equal(NETWORK_TOOLS_SECTION.title, '网络工具专区')
  assert.ok(NETWORK_TOOLS_SECTION.subtitle.length > 0)
  assert.ok(networkTools.length >= 1)
})

test('every network tool uses permanent latest GitHub release download links and sanitized copy', () => {
  const disallowedTerms = ['公司']

  for (const tool of networkTools) {
    assert.ok(tool.name.trim().length > 0)
    assert.ok(tool.repoSlug.trim().length > 0)
    assert.ok(tool.environmentTags.length > 0)
    assert.ok(tool.highlights.length > 0)
    assert.ok(tool.privateRepoNotice.includes('GitHub Private'))

    for (const download of tool.downloads) {
      assert.equal(
        isLatestReleaseDownloadUrl(download.href),
        true,
        `expected permanent latest download URL for ${download.id}: ${download.href}`
      )
    }

    assert.equal(
      isLatestReleaseDownloadUrl(tool.checksumLink.href),
      true,
      `expected permanent latest download URL for checksum: ${tool.checksumLink.href}`
    )

    for (const url of collectToolExternalUrls(tool)) {
      assert.ok(url.startsWith('https://github.com/'), `expected https GitHub URL: ${url}`)
    }

    const combinedCopy = [
      tool.name,
      tool.summary,
      tool.privateRepoNotice,
      ...tool.environmentTags,
      ...tool.highlights.flatMap((h) => [h.title, h.detail]),
      tool.quickInstall.prefix,
      tool.quickInstall.middle,
      tool.quickInstall.suffix,
      ...tool.downloads.flatMap((d) => [d.label, d.description]),
    ].join(' ')

    for (const term of disallowedTerms) {
      assert.equal(combinedCopy.includes(term), false, `disallowed term "${term}" found in copy`)
    }
  }
})

test('NRouter entry exposes all required download packages and repository links', () => {
  const nrouter = networkTools.find((tool) => tool.id === 'nrouter')
  assert.ok(nrouter, 'expected NRouter entry in networkTools')
  assert.equal(nrouter.name, 'NRouter')
  assert.equal(nrouter.repoSlug, 'merlin-anyconnect-router')
  assert.equal(nrouter.latestVersion, 'v0.1.1-merlin')

  const downloadHrefs = new Map(nrouter.downloads.map((d) => [d.filename, d]))
  assert.equal(
    downloadHrefs.get('nrouter_koolcenter_arm64.tar.gz')?.href,
    'https://github.com/YBoomer/merlin-anyconnect-router/releases/latest/download/nrouter_koolcenter_arm64.tar.gz'
  )
  assert.equal(downloadHrefs.get('nrouter_koolcenter_arm64.tar.gz')?.recommended, true)
  assert.equal(
    downloadHrefs.get('nrouter-merlin-arm64.tar.gz')?.href,
    'https://github.com/YBoomer/merlin-anyconnect-router/releases/latest/download/nrouter-merlin-arm64.tar.gz'
  )
  assert.equal(
    downloadHrefs.get('nrouter-linux-arm64')?.href,
    'https://github.com/YBoomer/merlin-anyconnect-router/releases/latest/download/nrouter-linux-arm64'
  )
  assert.equal(
    nrouter.checksumLink.href,
    'https://github.com/YBoomer/merlin-anyconnect-router/releases/latest/download/SHA256SUMS'
  )

  const repoHrefs = new Set(nrouter.repoLinks.map((link) => link.href))
  assert.ok(repoHrefs.has('https://github.com/YBoomer/merlin-anyconnect-router'))
  assert.ok(repoHrefs.has('https://github.com/YBoomer/merlin-anyconnect-router/releases'))
})

test('isLatestReleaseDownloadUrl validates GitHub permanent download links strictly', () => {
  assert.equal(
    isLatestReleaseDownloadUrl(
      'https://github.com/YBoomer/merlin-anyconnect-router/releases/latest/download/SHA256SUMS'
    ),
    true
  )
  assert.equal(
    isLatestReleaseDownloadUrl(
      'https://github.com/YBoomer/merlin-anyconnect-router/releases/download/v0.1.1-merlin/SHA256SUMS'
    ),
    false
  )
  assert.equal(
    isLatestReleaseDownloadUrl(
      'http://github.com/YBoomer/merlin-anyconnect-router/releases/latest/download/SHA256SUMS'
    ),
    false
  )
  assert.equal(isLatestReleaseDownloadUrl('not-a-url'), false)
})
