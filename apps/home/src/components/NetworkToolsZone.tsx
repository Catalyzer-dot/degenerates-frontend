import type { CSSProperties, MouseEvent } from 'react'
import {
  NETWORK_TOOLS_SECTION,
  networkTools,
  type NetworkTool,
  type NetworkToolDownload,
  type NetworkToolIconKind,
} from '../data/networkTools'
import { HOME_PATH } from '../routes'

function BackArrowIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M19 12H5" />
      <path d="m12 19-7-7 7-7" />
    </svg>
  )
}

function RouterIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2" y="14" width="20" height="7" rx="2" />
      <path d="M6.01 17.5h.01" />
      <path d="M10.01 17.5h.01" />
      <path d="M15 10v4" />
      <path d="M17.84 7.17a4 4 0 0 0-5.66 0" />
      <path d="M20.66 4.34a8 8 0 0 0-11.31 0" />
    </svg>
  )
}

function GlobeNetworkIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <ellipse cx="12" cy="12" rx="4" ry="9" />
      <path d="M3.6 9h16.8" />
      <path d="M3.6 15h16.8" />
    </svg>
  )
}

function ToolIcon({ kind }: { kind: NetworkToolIconKind }) {
  return kind === 'router' ? <RouterIcon /> : <GlobeNetworkIcon />
}

function LockIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  )
}

function DownloadIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  )
}

function ExternalLinkIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  )
}

function ShieldCheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  )
}

function TerminalIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="4 17 10 11 4 5" />
      <line x1="12" y1="19" x2="20" y2="19" />
    </svg>
  )
}

interface DownloadCardProps {
  download: NetworkToolDownload
}

function DownloadCard({ download }: DownloadCardProps) {
  return (
    <a
      href={download.href}
      target="_blank"
      rel="noopener noreferrer"
      className={`tool-download-card${download.recommended ? ' tool-download-card-featured' : ''}`}
    >
      <div className="tool-download-top">
        <div className="tool-download-title-group">
          <span className="tool-download-label">{download.label}</span>
          {download.recommended && <span className="tool-recommended-badge">推荐</span>}
        </div>
        <span className="tool-download-icon">
          <DownloadIcon />
        </span>
      </div>

      <div className="tool-download-meta">
        <code className="tool-filename">{download.filename}</code>
        <span className="tool-filesize">{download.size}</span>
      </div>

      <p className="tool-download-desc">{download.description}</p>
    </a>
  )
}

interface NetworkToolCardProps {
  tool: NetworkTool
}

function NetworkToolCard({ tool }: NetworkToolCardProps) {
  const recommendedDownloads = tool.downloads.filter((item) => item.recommended)
  const secondaryDownloads = tool.downloads.filter((item) => !item.recommended)

  return (
    <article
      className="tool-card"
      style={{ '--accent': tool.accent } as CSSProperties}
      aria-label={`${tool.name} (${tool.repoSlug})`}
    >
      <div className="tool-card-header">
        <div className="tool-identity">
          <div className="tool-icon">
            <ToolIcon kind={tool.icon} />
          </div>
          <div className="tool-title-block">
            <div className="tool-title-row">
              <h2>{tool.name}</h2>
              <code className="tool-repo-slug">{tool.repoSlug}</code>
              <span className="tool-version-badge">latest · {tool.latestVersion}</span>
            </div>
            <ul className="tool-env-tags" aria-label="适用环境">
              {tool.environmentTags.map((tag) => (
                <li key={tag} className="tool-env-tag">
                  {tag}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <p className="tool-summary">{tool.summary}</p>

      <ul className="tool-highlights">
        {tool.highlights.map((item) => (
          <li key={item.title} className="tool-highlight-item">
            <span className="tool-highlight-dot" aria-hidden="true" />
            <span>
              <strong>{item.title}：</strong>
              {item.detail}
            </span>
          </li>
        ))}
      </ul>

      <div className="tool-install-guide">
        <span className="tool-install-icon">
          <TerminalIcon />
        </span>
        <p>
          <strong>快速安装：</strong>
          {tool.quickInstall.prefix} <code>{tool.quickInstall.packageName}</code>
          {tool.quickInstall.middle} <code>{tool.quickInstall.consoleUrl}</code>{' '}
          {tool.quickInstall.suffix}
        </p>
      </div>

      <div className="tool-downloads-section">
        <div className="tool-downloads-header">
          <h3>安装包与二进制下载</h3>
        </div>

        <p className="tool-private-notice">
          <LockIcon />
          <span>{tool.privateRepoNotice}</span>
        </p>

        {recommendedDownloads.length > 0 && (
          <div className="tool-downloads-primary">
            {recommendedDownloads.map((download) => (
              <DownloadCard key={download.id} download={download} />
            ))}
          </div>
        )}

        {secondaryDownloads.length > 0 && (
          <div className="tool-downloads-secondary">
            {secondaryDownloads.map((download) => (
              <DownloadCard key={download.id} download={download} />
            ))}
          </div>
        )}
      </div>

      <div className="tool-links-footer">
        <a
          href={tool.checksumLink.href}
          target="_blank"
          rel="noopener noreferrer"
          className="tool-inline-link"
        >
          <ShieldCheckIcon />
          <span>{tool.checksumLink.label}</span>
        </a>

        <div className="tool-repo-links">
          {tool.repoLinks.map((link) => (
            <a
              key={link.id}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="tool-inline-link"
            >
              <span>{link.label}</span>
              {link.badge && <span className="tool-inline-badge">{link.badge}</span>}
              <ExternalLinkIcon />
            </a>
          ))}
        </div>
      </div>
    </article>
  )
}

export interface NetworkToolsZoneProps {
  onNavigateHome?: (event: MouseEvent<HTMLAnchorElement>) => void
}

export function NetworkToolsZone({ onNavigateHome }: NetworkToolsZoneProps) {
  return (
    <section className="network-zone" aria-labelledby="network-tools-heading">
      <div className="subpage-topbar">
        <a href={HOME_PATH} className="subpage-back-link" onClick={onNavigateHome}>
          <BackArrowIcon />
          <span>返回首页</span>
        </a>
        <span className="subpage-brand">Degenerates</span>
      </div>

      <header className="zone-header">
        <div className="zone-title-group">
          <span className="zone-eyebrow">{NETWORK_TOOLS_SECTION.eyebrow}</span>
          <h1 id="network-tools-heading" className="zone-title">
            {NETWORK_TOOLS_SECTION.title}
          </h1>
        </div>
        <p className="zone-subtitle">{NETWORK_TOOLS_SECTION.subtitle}</p>
      </header>

      <div className="tool-list">
        {networkTools.map((tool) => (
          <NetworkToolCard key={tool.id} tool={tool} />
        ))}
      </div>
    </section>
  )
}
