import nrouterRelease from './nrouterRelease.json' with { type: 'json' }

export type NetworkToolIconKind = 'router' | 'network'

export interface NetworkToolDownload {
  readonly id: string
  readonly label: string
  readonly filename: string
  readonly href: string
  readonly size?: string
  readonly recommended?: boolean
}

export interface NetworkToolHighlight {
  readonly label: string
  readonly detail: string
}

export interface NetworkToolLink {
  readonly id: string
  readonly label: string
  readonly href: string
  readonly badge?: string
}

export interface NetworkTool {
  readonly id: string
  readonly name: string
  readonly repoSlug: string
  readonly latestVersion: string
  readonly icon: NetworkToolIconKind
  readonly accent: string
  readonly summary: string
  readonly highlights?: readonly NetworkToolHighlight[]
  readonly environmentTags: readonly string[]
  readonly distributionNotice: string
  readonly downloads: readonly NetworkToolDownload[]
  readonly repoLinks: readonly NetworkToolLink[]
}

export interface NetworkToolsSectionMeta {
  readonly eyebrow: string
  readonly title: string
  readonly cardTitle: string
  readonly cardDescription: string
  readonly subtitle: string
  readonly accent: string
}

export const NETWORK_TOOLS_SECTION: NetworkToolsSectionMeta = {
  eyebrow: 'NETWORK TOOLS',
  title: '网络工具专区',
  cardTitle: 'Network Tools',
  cardDescription: 'Curated networking, connectivity, and traffic utilities with direct downloads.',
  subtitle: '实用网络连通、流量分流与诊断工具合集，直链同步最新稳定版本。',
  accent: '#38bdf8',
}

export const NROUTER_LATEST_VERSION = nrouterRelease.latestVersion

const PUBLIC_RELEASES_REPO_URL = 'https://github.com/echo-valley/releases'
const NROUTER_DOCS_URL = `${PUBLIC_RELEASES_REPO_URL}/tree/main/nrouter`
const NROUTER_LATEST_DOWNLOAD_BASE = `${PUBLIC_RELEASES_REPO_URL}/releases/download/nrouter-latest`
const PUBLIC_LATEST_DOWNLOAD_PATH_RE =
  /^\/echo-valley\/releases\/releases\/download\/[a-z0-9-]+-latest\/[^/]+$/

export const networkTools: readonly NetworkTool[] = [
  {
    id: 'nrouter',
    name: 'NRouter',
    repoSlug: 'releases/nrouter',
    latestVersion: NROUTER_LATEST_VERSION,
    icon: 'router',
    accent: '#38bdf8',
    summary:
      '面向华硕梅林 ARM64 路由器的轻量化单二进制透明代理与智能分流插件，原生支持 AnyConnect、Shadowsocks（含 obfs 混淆）与 Trojan，集成三模式订阅分流与离线极简黑白 Web 控制台。',
    highlights: [
      {
        label: '协议与订阅',
        detail: '原生支持 AnyConnect、Shadowsocks（含 obfs 混淆）与 Trojan 订阅及单节点导入',
      },
      {
        label: '三模式分流',
        detail: '企业优先 · VPN订阅优先（支持自定义规则走 AnyConnect 与企业 DNS）· 仅分流',
      },
      {
        label: '自定义分流',
        detail: '支持单条与 Clash YAML 规则批量导入、设备直连白名单与路由连通测速',
      },
      {
        label: '极简控制台',
        detail:
          '极简黑白离线界面，默认直连模式，右上角 AnyConnect 登录门禁与按登录态显隐，统一自定义下拉框及前后端输入格式校验',
      },
    ],
    environmentTags: ['Asuswrt-Merlin ARM64', 'RT-AX86U'],
    distributionNotice: '公开产物分发仓，免登录直接下载；源码托管于私有仓库。',
    downloads: [
      {
        id: 'koolcenter-arm64',
        label: 'KoolCenter 安装包',
        filename: 'nrouter_koolcenter_arm64.tar.gz',
        href: `${NROUTER_LATEST_DOWNLOAD_BASE}/nrouter_koolcenter_arm64.tar.gz`,
        size: nrouterRelease.koolcenterSize,
        recommended: true,
      },
      {
        id: 'merlin-entware-arm64',
        label: '通用梅林安装包',
        filename: 'nrouter-merlin-arm64.tar.gz',
        href: `${NROUTER_LATEST_DOWNLOAD_BASE}/nrouter-merlin-arm64.tar.gz`,
        size: nrouterRelease.merlinSize,
      },
    ],
    repoLinks: [
      {
        id: 'github-docs',
        label: '安装说明与校验清单',
        href: NROUTER_DOCS_URL,
      },
      {
        id: 'github-releases',
        label: '版本发布与更新日志',
        href: `${PUBLIC_RELEASES_REPO_URL}/releases/tag/nrouter-${NROUTER_LATEST_VERSION}`,
        badge: NROUTER_LATEST_VERSION,
      },
    ],
  },
]

export function isLatestReleaseDownloadUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'github.com' &&
      PUBLIC_LATEST_DOWNLOAD_PATH_RE.test(parsed.pathname)
    )
  } catch {
    return false
  }
}

export function collectToolExternalUrls(tool: NetworkTool): string[] {
  return [...tool.downloads.map((item) => item.href), ...tool.repoLinks.map((item) => item.href)]
}
