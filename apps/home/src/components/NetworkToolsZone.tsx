import type { CSSProperties } from 'react'
import {
  NETWORK_TOOLS_SECTION,
  networkTools,
  type NetworkTool,
  type NetworkToolIconKind,
} from '../data/networkTools'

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
      strokeWidth="1.75"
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

function ExternalArrowIcon() {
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
      <path d="M7 17 17 7" />
      <path d="M8 7h9v9" />
    </svg>
  )
}

interface NetworkToolCardProps {
  tool: NetworkTool
}

function NetworkToolCard({ tool }: NetworkToolCardProps) {
  return (
    <article
      className="tool-card"
      style={{ '--accent': tool.accent } as CSSProperties}
      aria-label={`${tool.name} (${tool.repoSlug})`}
    >
      <div className="tool-identity">
        <div className="tool-icon">
          <ToolIcon kind={tool.icon} />
        </div>
        <div className="tool-title-block">
          <div className="tool-title-row">
            <h2>{tool.name}</h2>
            <code className="tool-repo-slug">{tool.repoSlug}</code>
            <span className="tool-version-pill">{tool.latestVersion}</span>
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

      <p className="tool-summary">{tool.summary}</p>

      {tool.highlights && tool.highlights.length > 0 && (
        <dl className="tool-highlights" aria-label="核心特性">
          {tool.highlights.map((item) => (
            <div key={item.label} className="tool-highlight-row">
              <dt className="tool-highlight-label">{item.label}</dt>
              <dd className="tool-highlight-detail">{item.detail}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="tool-downloads">
        {tool.downloads.map((download) => (
          <a
            key={download.id}
            href={download.href}
            target="_blank"
            rel="noopener noreferrer"
            title={download.size ? `${download.filename} (${download.size})` : download.filename}
            className={`tool-action-btn${
              download.recommended ? ' tool-action-btn-primary' : ' tool-action-btn-secondary'
            }`}
          >
            <DownloadIcon />
            <span>{download.label}</span>
            {download.size && <span className="tool-download-size">{download.size}</span>}
            {download.recommended && <span className="tool-recommended-badge">推荐</span>}
          </a>
        ))}
      </div>

      <div className="tool-meta-footer">
        <div className="tool-doc-links">
          {tool.repoLinks.map((link) => (
            <a
              key={link.id}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="tool-doc-link"
            >
              <span>{link.label}</span>
              {link.badge && (
                <>
                  <span className="tool-doc-dot" aria-hidden="true">
                    ·
                  </span>
                  <span className="tool-version-badge">{link.badge}</span>
                </>
              )}
              <ExternalArrowIcon />
            </a>
          ))}
        </div>

        <p className="tool-footnote">
          <LockIcon />
          <span>{tool.privateRepoNotice}</span>
        </p>
      </div>
    </article>
  )
}

export function NetworkToolsZone() {
  return (
    <section className="network-zone" lang="zh-CN" aria-labelledby="network-tools-heading">
      <header className="zone-header">
        <span className="zone-eyebrow">{NETWORK_TOOLS_SECTION.eyebrow}</span>
        <h1 id="network-tools-heading" className="zone-title">
          {NETWORK_TOOLS_SECTION.title}
        </h1>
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
