export interface NetworkToolHighlight {
  readonly title: string
  readonly detail: string
}

export interface NetworkToolDownload {
  readonly id: string
  readonly label: string
  readonly filename: string
  readonly size: string
  readonly description: string
  readonly href: string
  readonly recommended?: boolean
}

export interface NetworkToolLink {
  readonly id: string
  readonly label: string
  readonly href: string
  readonly badge?: string
}

export interface NetworkToolQuickInstall {
  readonly prefix: string
  readonly packageName: string
  readonly middle: string
  readonly consoleUrl: string
  readonly suffix: string
}

export type NetworkToolIconKind = 'router' | 'network'

export interface NetworkTool {
  readonly id: string
  readonly name: string
  readonly repoSlug: string
  readonly latestVersion: string
  readonly icon: NetworkToolIconKind
  readonly accent: string
  readonly summary: string
  readonly environmentTags: readonly string[]
  readonly privateRepoNotice: string
  readonly highlights: readonly NetworkToolHighlight[]
  readonly quickInstall: NetworkToolQuickInstall
  readonly downloads: readonly NetworkToolDownload[]
  readonly checksumLink: NetworkToolLink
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

export const NROUTER_LATEST_VERSION = 'v0.1.1-merlin'

const NROUTER_REPO_URL = 'https://github.com/YBoomer/merlin-anyconnect-router'
const NROUTER_LATEST_DOWNLOAD_BASE = `${NROUTER_REPO_URL}/releases/latest/download`
const LATEST_RELEASE_DOWNLOAD_PATH_RE = /^\/[^/]+\/[^/]+\/releases\/latest\/download\/[^/]+$/

export const networkTools: readonly NetworkTool[] = [
  {
    id: 'nrouter',
    name: 'NRouter',
    repoSlug: 'merlin-anyconnect-router',
    latestVersion: NROUTER_LATEST_VERSION,
    icon: 'router',
    accent: '#38bdf8',
    summary:
      '面向华硕梅林 ARM64 路由器（如 RT-AX86U）的轻量化单二进制全屋透明代理与智能分流网关插件，内嵌 AnyConnect SSL VPN 引擎、订阅代理内核与局域网 :9090 Web 控制台，无需额外安装其他代理依赖。',
    environmentTags: [
      'Asuswrt-Merlin ARM64',
      'RT-AX86U',
      'Go 单二进制 (~3.2 MB)',
      'Web 控制台 :9090',
    ],
    privateRepoNotice:
      '仓库为 GitHub Private，下载或查看源码需登录已授权的 GitHub 账号，未登录或无权限时将显示 404。',
    highlights: [
      {
        title: '三档模式一键热切换',
        detail:
          '支持「全屋双引擎分流 / 仅订阅代理（全局 · 智能分流 · 直连，内置离线 CN GeoIP） / 仅规则分流」按需即时切换。',
      },
      {
        title: 'AnyConnect SSL VPN 与订阅代理双引擎',
        detail:
          '单二进制集成双代理内核与局域网 :9090 Web 控制台，零额外依赖即可完成全屋透明代理与分流管理。',
      },
      {
        title: '硬件加速协同与 Fail-Open 保护',
        detail:
          '具备 Broadcom Flow Cache 自动协同、设备白名单（IP / CIDR / MAC）、:443 真实 TLS 握手连通性探测与异常自动恢复直连保护。',
      },
    ],
    quickInstall: {
      prefix: '在梅林 KoolCenter 软件中心进入「离线安装」上传',
      packageName: 'nrouter_koolcenter_arm64.tar.gz',
      middle: '，安装完成后访问',
      consoleUrl: 'http://<路由器LAN_IP>:9090/',
      suffix: '即可完成配置。',
    },
    downloads: [
      {
        id: 'koolcenter-arm64',
        label: 'KoolCenter 离线安装包',
        filename: 'nrouter_koolcenter_arm64.tar.gz',
        size: '约 3.18 MB',
        description: '梅林软件中心 → 离线安装直接上传',
        href: `${NROUTER_LATEST_DOWNLOAD_BASE}/nrouter_koolcenter_arm64.tar.gz`,
        recommended: true,
      },
      {
        id: 'merlin-entware-arm64',
        label: '通用梅林 / Entware 安装包',
        filename: 'nrouter-merlin-arm64.tar.gz',
        size: '约 3.17 MB',
        description: '解压执行 sh nrouter-merlin/install-merlin.sh',
        href: `${NROUTER_LATEST_DOWNLOAD_BASE}/nrouter-merlin-arm64.tar.gz`,
      },
      {
        id: 'static-binary-arm64',
        label: 'ARM64 静态二进制',
        filename: 'nrouter-linux-arm64',
        size: '约 3.15 MB',
        description: '独立静态可执行文件，适合自定义脚本部署',
        href: `${NROUTER_LATEST_DOWNLOAD_BASE}/nrouter-linux-arm64`,
      },
    ],
    checksumLink: {
      id: 'sha256sums',
      label: 'SHA256SUMS 校验文件',
      href: `${NROUTER_LATEST_DOWNLOAD_BASE}/SHA256SUMS`,
    },
    repoLinks: [
      {
        id: 'github-repo',
        label: 'GitHub 仓库主页',
        href: NROUTER_REPO_URL,
      },
      {
        id: 'github-releases',
        label: '全部版本 / Release Notes',
        href: `${NROUTER_REPO_URL}/releases`,
        badge: `latest · ${NROUTER_LATEST_VERSION}`,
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
      LATEST_RELEASE_DOWNLOAD_PATH_RE.test(parsed.pathname)
    )
  } catch {
    return false
  }
}

export function collectToolExternalUrls(tool: NetworkTool): string[] {
  return [
    ...tool.downloads.map((item) => item.href),
    tool.checksumLink.href,
    ...tool.repoLinks.map((item) => item.href),
  ]
}
