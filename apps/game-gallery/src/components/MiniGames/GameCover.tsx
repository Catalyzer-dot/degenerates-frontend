import React, { useId } from 'react'
import classNames from 'classnames'
import { useIconStyle, type IconStyle } from '../icons/useIconStyle'
import type { MiniGameId } from './shared'
import styles from './GameCover.module.scss'

export type GameCoverId = MiniGameId | 'godot-tower-defense'

interface GameCoverProps {
  gameId: GameCoverId
  accent?: string
  className?: string
}

interface SceneProps {
  uid: string
  iconStyle?: IconStyle
}

/** 1. 贪吃蛇 — Emerald Neon Arena */
const SnakeScene: React.FC<SceneProps> = ({ uid }) => (
  <>
    <defs>
      <radialGradient id={`${uid}-bg`} cx="58%" cy="46%" r="65%">
        <stop offset="0%" stopColor="#14532d" stopOpacity="0.6" />
        <stop offset="55%" stopColor="#0b1512" stopOpacity="0.92" />
        <stop offset="100%" stopColor="#080a0f" />
      </radialGradient>
      <linearGradient id={`${uid}-snake`} x1="0%" y1="100%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#15803d" />
        <stop offset="55%" stopColor="#22c55e" />
        <stop offset="100%" stopColor="#86efac" />
      </linearGradient>
      <radialGradient id={`${uid}-apple`} cx="35%" cy="35%" r="65%">
        <stop offset="0%" stopColor="#fda4af" />
        <stop offset="45%" stopColor="#f43f5e" />
        <stop offset="100%" stopColor="#9f1239" />
      </radialGradient>
      <radialGradient id={`${uid}-apple-glow`} cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#fb7185" stopOpacity="0.55" />
        <stop offset="100%" stopColor="#f43f5e" stopOpacity="0" />
      </radialGradient>
    </defs>

    <rect width="320" height="180" fill={`url(#${uid}-bg)`} />

    {/* Arena subtle grid */}
    <g stroke="rgba(74, 222, 128, 0.1)" strokeWidth="1">
      {[40, 80, 120, 160, 200, 240, 280].map((x) => (
        <line key={x} x1={x} y1="0" x2={x} y2="180" />
      ))}
      {[36, 72, 108, 144].map((y) => (
        <line key={y} x1="0" y1={y} x2="320" y2={y} />
      ))}
    </g>

    {/* Energy food aura + radar rings */}
    <circle cx="242" cy="70" r="44" fill={`url(#${uid}-apple-glow)`} />
    <circle
      cx="242"
      cy="70"
      r="24"
      fill="none"
      stroke="rgba(251,113,133,0.28)"
      strokeWidth="1.2"
      strokeDasharray="3 4"
    />
    <circle cx="242" cy="70" r="15" fill="none" stroke="rgba(251,113,133,0.45)" strokeWidth="1.2" />

    {/* Glowing apple */}
    <circle cx="242" cy="70" r="10.5" fill={`url(#${uid}-apple)`} />
    <ellipse
      cx="238.5"
      cy="66"
      rx="3"
      ry="1.8"
      fill="#ffe4e6"
      opacity="0.85"
      transform="rotate(-25 238.5 66)"
    />
    <path
      d="M242 59.5 C244 54 248 53 250 55"
      stroke="#4ade80"
      strokeWidth="2.2"
      strokeLinecap="round"
      fill="none"
    />

    {/* Snake shadow */}
    <path
      d="M54 146 H112 A16 16 0 0 0 128 130 V98 A16 16 0 0 1 144 82 H198"
      fill="none"
      stroke="rgba(0,0,0,0.45)"
      strokeWidth="22"
      strokeLinecap="round"
      transform="translate(0 6)"
    />

    {/* Snake glowing body */}
    <path
      d="M54 146 H112 A16 16 0 0 0 128 130 V98 A16 16 0 0 1 144 82 H198"
      fill="none"
      stroke={`url(#${uid}-snake)`}
      strokeWidth="19"
      strokeLinecap="round"
    />

    {/* Dorsal scale chevrons */}
    <g stroke="#dcfce7" strokeOpacity="0.45" strokeWidth="1.6" strokeLinecap="round" fill="none">
      <path d="M74 142 L80 146 L74 150" />
      <path d="M96 142 L102 146 L96 150" />
      <path d="M124 120 L128 114 L132 120" />
      <path d="M156 78 L162 82 L156 86" />
      <path d="M178 78 L184 82 L178 86" />
    </g>

    {/* Snake head */}
    <rect x="186" y="70" width="28" height="24" rx="11" fill="#4ade80" />
    <rect x="188" y="72" width="24" height="8" rx="4" fill="#bbf7d0" opacity="0.45" />
    <circle cx="204" cy="77" r="2.7" fill="#052e16" />
    <circle cx="204" cy="87" r="2.7" fill="#052e16" />
    <circle cx="204.8" cy="76.2" r="1" fill="#ffffff" />
    <circle cx="204.8" cy="86.2" r="1" fill="#ffffff" />
    {/* Forked tongue */}
    <path
      d="M214 82 H222 L226 78.5 M222 82 L226 85.5"
      stroke="#fb7185"
      strokeWidth="1.8"
      strokeLinecap="round"
      fill="none"
    />
  </>
)

/** 2. 2048 — Molten Gold Vault Grid */
const Game2048Scene: React.FC<SceneProps> = ({ uid }) => (
  <>
    <defs>
      <radialGradient id={`${uid}-bg`} cx="60%" cy="48%" r="68%">
        <stop offset="0%" stopColor="#78350f" stopOpacity="0.58" />
        <stop offset="55%" stopColor="#14110e" stopOpacity="0.94" />
        <stop offset="100%" stopColor="#08090d" />
      </radialGradient>
      <linearGradient id={`${uid}-gold`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#fef08a" />
        <stop offset="45%" stopColor="#f59e0b" />
        <stop offset="100%" stopColor="#b45309" />
      </linearGradient>
      <radialGradient id={`${uid}-halo`} cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.5" />
        <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
      </radialGradient>
    </defs>

    <rect width="320" height="180" fill={`url(#${uid}-bg)`} />
    <circle cx="196" cy="94" r="72" fill={`url(#${uid}-halo)`} />

    {/* Tilted board frame */}
    <g transform="translate(160 92) rotate(-8) translate(-112 -68)">
      <rect
        x="0"
        y="0"
        width="224"
        height="136"
        rx="14"
        fill="#12141c"
        stroke="rgba(251,191,36,0.28)"
        strokeWidth="1.5"
      />

      {/* Row 1 */}
      <rect x="10" y="10" width="46" height="34" rx="7" fill="#1e2230" />
      <text
        x="33"
        y="32"
        textAnchor="middle"
        fill="#94a3b8"
        fontSize="14"
        fontWeight="700"
        fontFamily="monospace"
      >
        2
      </text>

      <rect
        x="62"
        y="10"
        width="46"
        height="34"
        rx="7"
        fill="#2c2419"
        stroke="rgba(251,191,36,0.22)"
      />
      <text
        x="85"
        y="32"
        textAnchor="middle"
        fill="#fde68a"
        fontSize="14"
        fontWeight="700"
        fontFamily="monospace"
      >
        16
      </text>

      <rect
        x="114"
        y="10"
        width="46"
        height="34"
        rx="7"
        fill="#452714"
        stroke="rgba(251,146,60,0.35)"
      />
      <text
        x="137"
        y="32"
        textAnchor="middle"
        fill="#fdba74"
        fontSize="14"
        fontWeight="700"
        fontFamily="monospace"
      >
        64
      </text>

      <rect x="166" y="10" width="48" height="34" rx="7" fill="#1b1f2b" />
      <text
        x="190"
        y="32"
        textAnchor="middle"
        fill="#64748b"
        fontSize="13"
        fontWeight="700"
        fontFamily="monospace"
      >
        4
      </text>

      {/* Row 2 */}
      <rect x="10" y="50" width="46" height="34" rx="7" fill="#2b211a" />
      <text
        x="33"
        y="72"
        textAnchor="middle"
        fill="#fcd34d"
        fontSize="14"
        fontWeight="700"
        fontFamily="monospace"
      >
        32
      </text>

      <rect
        x="62"
        y="50"
        width="46"
        height="34"
        rx="7"
        fill="#7c2d12"
        stroke="rgba(251,146,60,0.45)"
      />
      <text
        x="85"
        y="72"
        textAnchor="middle"
        fill="#ffedd5"
        fontSize="13"
        fontWeight="700"
        fontFamily="monospace"
      >
        128
      </text>

      {/* Hero 2048 Tile */}
      <rect
        x="114"
        y="50"
        width="100"
        height="74"
        rx="10"
        fill={`url(#${uid}-gold)`}
        stroke="#fef9c3"
        strokeWidth="1.6"
      />
      <rect x="118" y="53" width="92" height="16" rx="6" fill="#ffffff" opacity="0.24" />
      <text
        x="164"
        y="97"
        textAnchor="middle"
        fill="#1c1104"
        fontSize="28"
        fontWeight="800"
        fontFamily="monospace"
      >
        2048
      </text>

      {/* Row 3 left */}
      <rect x="10" y="90" width="46" height="34" rx="7" fill="#181c26" />
      <text
        x="33"
        y="112"
        textAnchor="middle"
        fill="#94a3b8"
        fontSize="14"
        fontWeight="700"
        fontFamily="monospace"
      >
        8
      </text>

      <rect
        x="62"
        y="90"
        width="46"
        height="34"
        rx="7"
        fill="#92400e"
        stroke="rgba(253,224,71,0.45)"
      />
      <text
        x="85"
        y="112"
        textAnchor="middle"
        fill="#fef3c7"
        fontSize="13"
        fontWeight="700"
        fontFamily="monospace"
      >
        512
      </text>
    </g>

    {/* Sparkles */}
    <g fill="#fef08a" opacity="0.85">
      <path d="M268 38 L270.5 44 L276.5 46.5 L270.5 49 L268 55 L265.5 49 L259.5 46.5 L265.5 44 Z" />
      <circle cx="52" cy="40" r="2.2" />
      <circle cx="282" cy="134" r="1.8" />
    </g>
  </>
)

/** 3. 记忆翻牌 — Arcane Violet Card Pair */
const MemoryScene: React.FC<SceneProps> = ({ uid }) => (
  <>
    <defs>
      <radialGradient id={`${uid}-bg`} cx="50%" cy="48%" r="65%">
        <stop offset="0%" stopColor="#4c1d95" stopOpacity="0.6" />
        <stop offset="55%" stopColor="#121024" stopOpacity="0.94" />
        <stop offset="100%" stopColor="#08090f" />
      </radialGradient>
      <linearGradient id={`${uid}-card-face`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#2e1f5e" />
        <stop offset="100%" stopColor="#17132c" />
      </linearGradient>
      <linearGradient id={`${uid}-gem`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#e9d5ff" />
        <stop offset="50%" stopColor="#a855f7" />
        <stop offset="100%" stopColor="#6366f1" />
      </linearGradient>
    </defs>

    <rect width="320" height="180" fill={`url(#${uid}-bg)`} />

    {/* Background floating card backs */}
    <g transform="translate(46 42) rotate(-14)">
      <rect
        width="58"
        height="82"
        rx="9"
        fill="#151729"
        stroke="rgba(167,139,250,0.28)"
        strokeWidth="1.4"
      />
      <rect
        x="7"
        y="7"
        width="44"
        height="68"
        rx="5"
        fill="none"
        stroke="rgba(167,139,250,0.18)"
        strokeDasharray="3 3"
      />
      <path d="M29 28 L39 41 L29 54 L19 41 Z" fill="rgba(139,92,246,0.32)" />
    </g>

    <g transform="translate(222 46) rotate(15)">
      <rect
        width="58"
        height="82"
        rx="9"
        fill="#151729"
        stroke="rgba(167,139,250,0.28)"
        strokeWidth="1.4"
      />
      <rect
        x="7"
        y="7"
        width="44"
        height="68"
        rx="5"
        fill="none"
        stroke="rgba(167,139,250,0.18)"
        strokeDasharray="3 3"
      />
      <path d="M29 28 L39 41 L29 54 L19 41 Z" fill="rgba(139,92,246,0.32)" />
    </g>

    {/* Connecting match arc */}
    <path
      d="M126 52 Q160 22 194 52"
      fill="none"
      stroke="#c084fc"
      strokeWidth="2.2"
      strokeDasharray="4 4"
      opacity="0.85"
    />

    {/* Matched Hero Card Left */}
    <g transform="translate(86 44) rotate(-6)">
      <rect
        width="70"
        height="98"
        rx="11"
        fill={`url(#${uid}-card-face)`}
        stroke="#c084fc"
        strokeWidth="1.8"
      />
      <rect x="5" y="5" width="60" height="88" rx="7" fill="none" stroke="rgba(233,213,255,0.2)" />
      <path d="M35 28 L49 49 L35 70 L21 49 Z" fill={`url(#${uid}-gem)`} />
      <path d="M35 28 L49 49 L35 49 Z" fill="#f3e8ff" opacity="0.45" />
    </g>

    {/* Matched Hero Card Right */}
    <g transform="translate(166 42) rotate(7)">
      <rect
        width="70"
        height="98"
        rx="11"
        fill={`url(#${uid}-card-face)`}
        stroke="#c084fc"
        strokeWidth="1.8"
      />
      <rect x="5" y="5" width="60" height="88" rx="7" fill="none" stroke="rgba(233,213,255,0.2)" />
      <path d="M35 28 L49 49 L35 70 L21 49 Z" fill={`url(#${uid}-gem)`} />
      <path d="M35 28 L49 49 L35 49 Z" fill="#f3e8ff" opacity="0.45" />
    </g>

    {/* Match burst star */}
    <path d="M160 28 L163 36 L171 39 L163 42 L160 50 L157 42 L149 39 L157 36 Z" fill="#f5d0fe" />
  </>
)

/** 4. 塔防 — Tactical Sci-Fi Bastion */
const TowerScene: React.FC<SceneProps> = ({ uid }) => (
  <>
    <defs>
      <radialGradient id={`${uid}-bg`} cx="45%" cy="45%" r="70%">
        <stop offset="0%" stopColor="#0c4a6e" stopOpacity="0.58" />
        <stop offset="58%" stopColor="#0b1220" stopOpacity="0.94" />
        <stop offset="100%" stopColor="#07090e" />
      </radialGradient>
      <linearGradient id={`${uid}-beam`} x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#7dd3fc" />
        <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.1" />
      </linearGradient>
    </defs>

    <rect width="320" height="180" fill={`url(#${uid}-bg)`} />

    {/* Tactical grid */}
    <g stroke="rgba(56,189,248,0.09)" strokeWidth="1">
      {[32, 64, 96, 128, 160, 192, 224, 256, 288].map((x) => (
        <line key={x} x1={x} y1="0" x2={x} y2="180" />
      ))}
      {[36, 72, 108, 144].map((y) => (
        <line key={y} x1="0" y1={y} x2="320" y2={y} />
      ))}
    </g>

    {/* Winding canyon lane */}
    <path
      d="M-10 138 H92 Q112 138 112 118 V70 Q112 50 132 50 H212 Q232 50 232 70 V116 Q232 134 252 134 H330"
      fill="none"
      stroke="#162133"
      strokeWidth="30"
      strokeLinecap="round"
    />
    <path
      d="M-10 138 H92 Q112 138 112 118 V70 Q112 50 132 50 H212 Q232 50 232 70 V116 Q232 134 252 134 H330"
      fill="none"
      stroke="rgba(56,189,248,0.22)"
      strokeWidth="2"
      strokeDasharray="6 6"
    />

    {/* Radar range rings */}
    <circle
      cx="170"
      cy="108"
      r="56"
      fill="rgba(56,189,248,0.06)"
      stroke="rgba(56,189,248,0.34)"
      strokeWidth="1.2"
      strokeDasharray="4 4"
    />
    <circle
      cx="62"
      cy="78"
      r="36"
      fill="rgba(56,189,248,0.04)"
      stroke="rgba(125,211,252,0.22)"
      strokeWidth="1"
    />

    {/* Laser beams */}
    <line
      x1="170"
      y1="108"
      x2="182"
      y2="50"
      stroke="#7dd3fc"
      strokeWidth="3.2"
      strokeLinecap="round"
    />
    <line
      x1="170"
      y1="108"
      x2="182"
      y2="50"
      stroke="#e0f2fe"
      strokeWidth="1.2"
      strokeLinecap="round"
    />
    <line
      x1="62"
      y1="78"
      x2="112"
      y2="108"
      stroke={`url(#${uid}-beam)`}
      strokeWidth="2.4"
      strokeLinecap="round"
    />

    {/* Main Defense Turret */}
    <g transform="translate(170 108)">
      <polygon
        points="0,-19 17,-9 17,9 0,19 -17,9 -17,-9"
        fill="#0f172a"
        stroke="#38bdf8"
        strokeWidth="2"
      />
      <circle r="9" fill="#0ea5e9" />
      <circle r="4" fill="#e0f2fe" />
    </g>

    {/* Secondary Turret */}
    <g transform="translate(62 78)">
      <polygon
        points="0,-13 12,-6 12,6 0,13 -12,6 -12,-6"
        fill="#0f172a"
        stroke="#7dd3fc"
        strokeWidth="1.6"
      />
      <circle r="5.5" fill="#38bdf8" />
    </g>

    {/* Approaching enemy wave nodes */}
    <g>
      <circle cx="182" cy="50" r="8" fill="#f43f5e" stroke="#fecdd3" strokeWidth="1.5" />
      <circle
        cx="182"
        cy="50"
        r="14"
        fill="none"
        stroke="#7dd3fc"
        strokeWidth="1.5"
        opacity="0.7"
      />
      <circle cx="144" cy="50" r="6.5" fill="#fb7185" />
      <circle cx="112" cy="108" r="7" fill="#f43f5e" />
      <circle cx="272" cy="134" r="6" fill="#fb923c" />
    </g>
  </>
)

/** 5. 打砖块 — Neon Prism Wall */
const BreakoutScene: React.FC<SceneProps> = ({ uid }) => (
  <>
    <defs>
      <radialGradient id={`${uid}-bg`} cx="50%" cy="62%" r="68%">
        <stop offset="0%" stopColor="#3730a3" stopOpacity="0.62" />
        <stop offset="56%" stopColor="#0f1024" stopOpacity="0.95" />
        <stop offset="100%" stopColor="#08090e" />
      </radialGradient>
      <linearGradient id={`${uid}-paddle`} x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#38bdf8" />
        <stop offset="50%" stopColor="#818cf8" />
        <stop offset="100%" stopColor="#c084fc" />
      </linearGradient>
      <linearGradient id={`${uid}-trail`} x1="0%" y1="100%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#38bdf8" stopOpacity="0" />
        <stop offset="100%" stopColor="#e0f2fe" stopOpacity="0.9" />
      </linearGradient>
    </defs>

    <rect width="320" height="180" fill={`url(#${uid}-bg)`} />

    {/* Brick rows */}
    <g>
      {/* Row 1 */}
      {[42, 91, 140, 189, 238].map((x, i) => (
        <rect
          key={`r1-${x}`}
          x={x}
          y="36"
          width="42"
          height="13"
          rx="4"
          fill={i % 2 === 0 ? '#a855f7' : '#8b5cf6'}
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1"
        />
      ))}
      {/* Row 2 (one shattered gap at index 3) */}
      {[42, 91, 140, 238].map((x) => (
        <rect
          key={`r2-${x}`}
          x={x}
          y="54"
          width="42"
          height="13"
          rx="4"
          fill="#6366f1"
          stroke="rgba(255,255,255,0.2)"
          strokeWidth="1"
        />
      ))}
      {/* Row 3 */}
      {[42, 91, 238].map((x) => (
        <rect
          key={`r3-${x}`}
          x={x}
          y="72"
          width="42"
          height="13"
          rx="4"
          fill="#38bdf8"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1"
        />
      ))}
    </g>

    {/* Shattered brick shards */}
    <g fill="#c084fc">
      <rect x="195" y="52" width="10" height="7" rx="1.5" transform="rotate(-18 195 52)" />
      <rect
        x="212"
        y="61"
        width="9"
        height="6"
        rx="1.5"
        transform="rotate(24 212 61)"
        fill="#38bdf8"
      />
      <rect
        x="184"
        y="69"
        width="7"
        height="6"
        rx="1.5"
        transform="rotate(14 184 69)"
        fill="#818cf8"
      />
      <rect
        x="223"
        y="50"
        width="6"
        height="5"
        rx="1"
        transform="rotate(-30 223 50)"
        fill="#e879f9"
      />
    </g>

    {/* Ball motion trail + orb */}
    <path
      d="M138 144 L201 72"
      stroke={`url(#${uid}-trail)`}
      strokeWidth="7"
      strokeLinecap="round"
    />
    <circle cx="203" cy="70" r="14" fill="rgba(125,211,252,0.28)" />
    <circle cx="203" cy="70" r="7.5" fill="#f8fafc" stroke="#38bdf8" strokeWidth="2" />

    {/* Glowing paddle */}
    <rect x="96" y="145" width="96" height="12" rx="6" fill={`url(#${uid}-paddle)`} />
    <rect x="108" y="147.5" width="72" height="3.5" rx="1.75" fill="#ffffff" opacity="0.55" />
    <ellipse cx="144" cy="162" rx="46" ry="5" fill="#6366f1" opacity="0.35" />
  </>
)

/** 6. Flappy Bird — Twilight Sky Pipes */
const FlappyScene: React.FC<SceneProps> = ({ uid }) => (
  <>
    <defs>
      <linearGradient id={`${uid}-sky`} x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#082f49" />
        <stop offset="60%" stopColor="#0e3a52" />
        <stop offset="100%" stopColor="#09131d" />
      </linearGradient>
      <linearGradient id={`${uid}-pipe`} x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#0e7490" />
        <stop offset="35%" stopColor="#22d3ee" />
        <stop offset="100%" stopColor="#155e75" />
      </linearGradient>
      <radialGradient id={`${uid}-moon`} cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#bae6fd" stopOpacity="0.45" />
        <stop offset="100%" stopColor="#0ea5e9" stopOpacity="0" />
      </radialGradient>
    </defs>

    <rect width="320" height="180" fill={`url(#${uid}-sky)`} />
    <circle cx="76" cy="54" r="54" fill={`url(#${uid}-moon)`} />

    {/* Distant skyline & clouds */}
    <g fill="#0c2233" opacity="0.7">
      <rect x="0" y="144" width="320" height="36" />
      <rect x="20" y="124" width="22" height="24" rx="2" />
      <rect x="48" y="114" width="18" height="34" rx="2" />
      <rect x="256" y="120" width="24" height="28" rx="2" />
      <rect x="284" y="110" width="20" height="38" rx="2" />
    </g>
    <g fill="rgba(186,230,253,0.12)">
      <ellipse cx="64" cy="48" rx="34" ry="10" />
      <ellipse cx="268" cy="36" rx="28" ry="9" />
    </g>

    {/* Top & Bottom Warp Pipes */}
    <g>
      {/* Front pair */}
      <rect x="196" y="0" width="38" height="48" fill={`url(#${uid}-pipe)`} />
      <rect
        x="190"
        y="42"
        width="50"
        height="14"
        rx="4"
        fill={`url(#${uid}-pipe)`}
        stroke="#67e8f9"
        strokeWidth="1.2"
      />

      <rect x="196" y="126" width="38" height="54" fill={`url(#${uid}-pipe)`} />
      <rect
        x="190"
        y="116"
        width="50"
        height="14"
        rx="4"
        fill={`url(#${uid}-pipe)`}
        stroke="#67e8f9"
        strokeWidth="1.2"
      />

      {/* Back pipe */}
      <rect x="272" y="0" width="30" height="66" fill="#0f3d52" opacity="0.7" />
      <rect x="268" y="60" width="38" height="11" rx="3" fill="#155e75" opacity="0.8" />
    </g>

    {/* Flight path arcs */}
    <path
      d="M46 112 Q78 122 104 94"
      fill="none"
      stroke="rgba(103,232,249,0.45)"
      strokeWidth="2"
      strokeDasharray="4 4"
    />

    {/* Hero Bird */}
    <g transform="translate(124 88) rotate(-10)">
      <ellipse cx="0" cy="0" rx="20" ry="15" fill="#fbbf24" stroke="#fef3c7" strokeWidth="1.5" />
      <ellipse cx="-2" cy="5" rx="13" ry="7" fill="#f59e0b" />
      {/* Wing */}
      <path d="M-12 -1 Q-4 -14 6 -2 Q-4 4 -12 -1 Z" fill="#fef9c3" />
      {/* Eye */}
      <circle cx="9" cy="-4" r="5" fill="#ffffff" />
      <circle cx="10.8" cy="-4" r="2.4" fill="#0f172a" />
      <circle cx="11.5" cy="-5" r="0.9" fill="#ffffff" />
      {/* Beak */}
      <path d="M18 -1 L29 3 L18 7 Z" fill="#fb7185" />
    </g>
  </>
)

/** 7. 连连看 — Luminous Gem Link */
const Match3Scene: React.FC<SceneProps> = ({ uid }) => (
  <>
    <defs>
      <radialGradient id={`${uid}-bg`} cx="52%" cy="50%" r="68%">
        <stop offset="0%" stopColor="#831843" stopOpacity="0.58" />
        <stop offset="58%" stopColor="#160d1c" stopOpacity="0.94" />
        <stop offset="100%" stopColor="#08090e" />
      </radialGradient>
      <linearGradient id={`${uid}-pink`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#fbcfe8" />
        <stop offset="50%" stopColor="#ec4899" />
        <stop offset="100%" stopColor="#9d174d" />
      </linearGradient>
    </defs>

    <rect width="320" height="180" fill={`url(#${uid}-bg)`} />

    {/* Frosted tile board */}
    <rect
      x="48"
      y="22"
      width="224"
      height="136"
      rx="14"
      fill="rgba(15, 17, 26, 0.85)"
      stroke="rgba(244,114,182,0.24)"
      strokeWidth="1.4"
    />

    {/* Subtle tile slots */}
    {[0, 1, 2, 3].map((col) =>
      [0, 1, 2].map((row) => (
        <rect
          key={`${col}-${row}`}
          x={62 + col * 50}
          y={32 + row * 40}
          width="42"
          height="34"
          rx="8"
          fill="rgba(255,255,255,0.035)"
          stroke="rgba(255,255,255,0.06)"
        />
      ))
    )}

    {/* Non-selected gems */}
    <circle cx="133" cy="49" r="10" fill="#38bdf8" opacity="0.72" />
    <rect
      x="174"
      y="40"
      width="18"
      height="18"
      rx="4"
      fill="#fbbf24"
      opacity="0.72"
      transform="rotate(45 183 49)"
    />
    <polygon points="83,80 94,97 72,97" fill="#34d399" opacity="0.72" />
    <circle cx="183" cy="89" r="9.5" fill="#a78bfa" opacity="0.65" />
    <rect x="124" y="120" width="18" height="18" rx="4" fill="#38bdf8" opacity="0.65" />
    <polygon points="233,80 244,97 222,97" fill="#fbbf24" opacity="0.68" />

    {/* Orthogonal electric connector line between two matched gems */}
    <path
      d="M83 49 V129 H233"
      fill="none"
      stroke="#f472b6"
      strokeWidth="5"
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity="0.35"
    />
    <path
      d="M83 49 V129 H233"
      fill="none"
      stroke="#fbcfe8"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />

    {/* Matched Gem 1 (Top-Left) */}
    <rect
      x="62"
      y="32"
      width="42"
      height="34"
      rx="8"
      fill="rgba(236,72,153,0.2)"
      stroke="#f472b6"
      strokeWidth="1.6"
    />
    <path d="M83 37 L95 49 L83 61 L71 49 Z" fill={`url(#${uid}-pink)`} />
    <path d="M83 37 L95 49 L83 49 Z" fill="#ffffff" opacity="0.45" />

    {/* Matched Gem 2 (Bottom-Right) */}
    <rect
      x="212"
      y="112"
      width="42"
      height="34"
      rx="8"
      fill="rgba(236,72,153,0.2)"
      stroke="#f472b6"
      strokeWidth="1.6"
    />
    <path d="M233 117 L245 129 L233 141 L221 129 Z" fill={`url(#${uid}-pink)`} />
    <path d="M233 117 L245 129 L233 129 Z" fill="#ffffff" opacity="0.45" />
  </>
)

/** 8. 跳一跳 — Isometric Pillar Leap */
const JumpScene: React.FC<SceneProps> = ({ uid }) => (
  <>
    <defs>
      <radialGradient id={`${uid}-bg`} cx="55%" cy="40%" r="68%">
        <stop offset="0%" stopColor="#581c87" stopOpacity="0.6" />
        <stop offset="56%" stopColor="#110e20" stopOpacity="0.94" />
        <stop offset="100%" stopColor="#08090e" />
      </radialGradient>
      <linearGradient id={`${uid}-top`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#c4b5fd" />
        <stop offset="100%" stopColor="#7c3aed" />
      </linearGradient>
      <linearGradient id={`${uid}-pawn`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#f8fafc" />
        <stop offset="55%" stopColor="#c084fc" />
        <stop offset="100%" stopColor="#6366f1" />
      </linearGradient>
    </defs>

    <rect width="320" height="180" fill={`url(#${uid}-bg)`} />

    {/* Far background isometric platform */}
    <g opacity="0.45">
      <polygon points="262,56 294,72 262,88 230,72" fill="#4c1d95" />
      <polygon points="230,72 262,88 262,118 230,102" fill="#2e1065" />
      <polygon points="294,72 262,88 262,118 294,102" fill="#1e1b4b" />
    </g>

    {/* Origin Platform (Bottom-Left) */}
    <g>
      <polygon
        points="88,110 134,132 88,154 42,132"
        fill="#312e81"
        stroke="rgba(165,180,252,0.4)"
        strokeWidth="1.2"
      />
      <polygon points="42,132 88,154 88,184 42,162" fill="#1e1b4b" />
      <polygon points="134,132 88,154 88,184 134,162" fill="#141332" />
    </g>

    {/* Target Platform (Center-Right) */}
    <g>
      <polygon
        points="208,82 258,106 208,130 158,106"
        fill={`url(#${uid}-top)`}
        stroke="#ede9fe"
        strokeWidth="1.3"
      />
      <polygon points="158,106 208,130 208,176 158,152" fill="#4c1d95" />
      <polygon points="258,106 208,130 208,176 258,152" fill="#2e1065" />
      {/* Center bullseye ripple */}
      <ellipse
        cx="208"
        cy="106"
        rx="18"
        ry="9"
        fill="none"
        stroke="#fef08a"
        strokeWidth="1.6"
        opacity="0.85"
      />
      <ellipse cx="208" cy="106" rx="6" ry="3" fill="#fef08a" />
    </g>

    {/* Parabolic jump arc */}
    <path
      d="M88 128 Q148 22 208 104"
      fill="none"
      stroke="#e9d5ff"
      strokeWidth="2.4"
      strokeDasharray="5 5"
      strokeLinecap="round"
    />

    {/* Mid-air Jumper Pawn */}
    <g transform="translate(148 64) rotate(14)">
      <ellipse cx="0" cy="16" rx="11" ry="4" fill="#c084fc" opacity="0.35" />
      <path
        d="M-11 14 L-6 -4 H6 L11 14 Z"
        fill={`url(#${uid}-pawn)`}
        stroke="#ffffff"
        strokeWidth="1.2"
      />
      <circle cx="0" cy="-11" r="8" fill="#f5f3ff" stroke="#a855f7" strokeWidth="1.5" />
    </g>
  </>
)

/** 9. 接水果 — Neon Harvest Catch */
const FruitScene: React.FC<SceneProps> = ({ uid }) => (
  <>
    <defs>
      <radialGradient id={`${uid}-bg`} cx="50%" cy="55%" r="68%">
        <stop offset="0%" stopColor="#881337" stopOpacity="0.58" />
        <stop offset="58%" stopColor="#170c13" stopOpacity="0.95" />
        <stop offset="100%" stopColor="#08090e" />
      </radialGradient>
      <linearGradient id={`${uid}-basket`} x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#f59e0b" />
        <stop offset="50%" stopColor="#fbbf24" />
        <stop offset="100%" stopColor="#d97706" />
      </linearGradient>
    </defs>

    <rect width="320" height="180" fill={`url(#${uid}-bg)`} />

    {/* Falling speed streaks */}
    <g stroke="rgba(255,255,255,0.16)" strokeWidth="1.5" strokeLinecap="round">
      <line x1="94" y1="16" x2="94" y2="42" />
      <line x1="166" y1="12" x2="166" y2="44" />
      <line x1="234" y1="22" x2="234" y2="54" />
    </g>

    {/* Falling Berry / Apple (Left) */}
    <g transform="translate(94 64)">
      <circle r="15" fill="#f43f5e" stroke="#fecdd3" strokeWidth="1.4" />
      <ellipse
        cx="-4.5"
        cy="-5"
        rx="4"
        ry="2.2"
        fill="#ffe4e6"
        opacity="0.8"
        transform="rotate(-25 -4.5 -5)"
      />
      <path
        d="M0 -15 Q4 -23 10 -20"
        stroke="#4ade80"
        strokeWidth="2.4"
        strokeLinecap="round"
        fill="none"
      />
    </g>

    {/* Falling Citrus Slice (Center Hero) */}
    <g transform="translate(166 78)">
      <circle r="18" fill="#fb923c" stroke="#fef3c7" strokeWidth="1.8" />
      <circle r="13.5" fill="#fed7aa" />
      <circle r="11" fill="#f97316" />
      <g stroke="#fff7ed" strokeWidth="1.4">
        <line x1="-11" y1="0" x2="11" y2="0" />
        <line x1="0" y1="-11" x2="0" y2="11" />
        <line x1="-8" y1="-8" x2="8" y2="8" />
        <line x1="8" y1="-8" x2="-8" y2="8" />
      </g>
    </g>

    {/* Falling Bomb (Right danger contrast) */}
    <g transform="translate(234 76)">
      <circle r="14" fill="#1e293b" stroke="#64748b" strokeWidth="1.5" />
      <rect x="-4" y="-17" width="8" height="5" rx="1.5" fill="#475569" />
      <path d="M0 -17 Q6 -25 13 -22" stroke="#cbd5e1" strokeWidth="1.8" fill="none" />
      <circle cx="14" cy="-22" r="4" fill="#fbbf24" />
      <circle cx="14" cy="-22" r="2" fill="#ffffff" />
      <circle cx="-4" cy="-4" r="3" fill="#475569" opacity="0.6" />
    </g>

    {/* Catch Basket */}
    <g transform="translate(160 144)">
      <ellipse cx="0" cy="14" rx="52" ry="7" fill="#f43f5e" opacity="0.28" />
      <path
        d="M-46 -10 H46 L36 16 H-36 Z"
        fill={`url(#${uid}-basket)`}
        stroke="#fef3c7"
        strokeWidth="1.4"
      />
      <rect x="-50" y="-15" width="100" height="8" rx="4" fill="#fde68a" />
      <g stroke="rgba(120,53,15,0.45)" strokeWidth="1.6">
        <line x1="-22" y1="-7" x2="-18" y2="15" />
        <line x1="0" y1="-7" x2="0" y2="15" />
        <line x1="22" y1="-7" x2="18" y2="15" />
      </g>
    </g>
  </>
)

/** 10. 推箱子 — Isometric Crate Puzzle */
const SokobanScene: React.FC<SceneProps> = ({ uid }) => (
  <>
    <defs>
      <radialGradient id={`${uid}-bg`} cx="52%" cy="50%" r="68%">
        <stop offset="0%" stopColor="#115e59" stopOpacity="0.6" />
        <stop offset="56%" stopColor="#0b1517" stopOpacity="0.95" />
        <stop offset="100%" stopColor="#080a0e" />
      </radialGradient>
      <linearGradient id={`${uid}-crate`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#5eead4" />
        <stop offset="100%" stopColor="#0d9488" />
      </linearGradient>
      <linearGradient id={`${uid}-crate-gold`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#fde68a" />
        <stop offset="100%" stopColor="#d97706" />
      </linearGradient>
    </defs>

    <rect width="320" height="180" fill={`url(#${uid}-bg)`} />

    {/* Isometric warehouse floor */}
    <g stroke="rgba(45,212,191,0.22)" strokeWidth="1.2">
      <polygon points="160,36 276,94 160,152 44,94" fill="#0f1b20" />
      <line x1="102" y1="65" x2="218" y2="123" />
      <line x1="218" y1="65" x2="102" y2="123" />
    </g>

    {/* Goal Target Socket (Right) */}
    <g transform="translate(210 96)">
      <polygon
        points="0,-16 32,0 0,16 -32,0"
        fill="rgba(45,212,191,0.18)"
        stroke="#2dd4bf"
        strokeWidth="1.6"
      />
      <path
        d="M-10 -5 L10 5 M10 -5 L-10 5"
        stroke="#99f6e4"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </g>

    {/* Docked Glowing Crate (Top) */}
    <g transform="translate(158 64)">
      <polygon
        points="0,-20 26,-7 0,6 -26,-7"
        fill={`url(#${uid}-crate)`}
        stroke="#ccfbf1"
        strokeWidth="1.2"
      />
      <polygon points="-26,-7 0,6 0,28 -26,15" fill="#0f766e" stroke="rgba(204,251,241,0.3)" />
      <polygon points="26,-7 0,6 0,28 26,15" fill="#115e59" stroke="rgba(204,251,241,0.25)" />
      <path
        d="M-10 -7 L10 -7"
        stroke="#f0fdfa"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.7"
      />
    </g>

    {/* Active Crate being pushed */}
    <g transform="translate(142 104)">
      <polygon
        points="0,-20 26,-7 0,6 -26,-7"
        fill={`url(#${uid}-crate-gold)`}
        stroke="#fef3c7"
        strokeWidth="1.2"
      />
      <polygon points="-26,-7 0,6 0,28 -26,15" fill="#b45309" stroke="rgba(254,243,199,0.3)" />
      <polygon points="26,-7 0,6 0,28 26,15" fill="#92400e" stroke="rgba(254,243,199,0.25)" />
      <path d="M-18 4 L-6 18 M-6 4 L-18 18" stroke="#fef3c7" strokeWidth="1.6" opacity="0.55" />
    </g>

    {/* Push arrow toward goal */}
    <path d="M174 106 L192 99" stroke="#5eead4" strokeWidth="2.5" strokeLinecap="round" />
    <path
      d="M186 95 L194 98.5 L189 105"
      stroke="#5eead4"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />

    {/* Worker Drone Avatar (Left) */}
    <g transform="translate(94 114)">
      <ellipse cx="0" cy="10" rx="13" ry="6" fill="rgba(45,212,191,0.3)" />
      <circle cx="0" cy="-2" r="11" fill="#14b8a6" stroke="#ccfbf1" strokeWidth="1.6" />
      <rect x="-5" y="-5" width="12" height="5" rx="2.5" fill="#042f2e" />
      <circle cx="3" cy="-2.5" r="1.5" fill="#5eead4" />
    </g>
  </>
)

/** 11. 塔防 · Godot 4.3 引擎版 — Heavy Obsidian Bastion & Energy Core */
const GodotTowerScene: React.FC<SceneProps> = ({ uid }) => (
  <>
    <defs>
      <radialGradient id={`${uid}-bg`} cx="48%" cy="46%" r="74%">
        <stop offset="0%" stopColor="#13294b" stopOpacity="0.72" />
        <stop offset="52%" stopColor="#0b1020" stopOpacity="0.96" />
        <stop offset="100%" stopColor="#06080e" />
      </radialGradient>
      <radialGradient id={`${uid}-portal-glow`} cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#fb7185" stopOpacity="0.65" />
        <stop offset="55%" stopColor="#f43f5e" stopOpacity="0.2" />
        <stop offset="100%" stopColor="#f43f5e" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${uid}-core-glow`} cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#5eead4" stopOpacity="0.72" />
        <stop offset="55%" stopColor="#2dd4bf" stopOpacity="0.22" />
        <stop offset="100%" stopColor="#0ea5e9" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${uid}-rail-beam`} x1="0%" y1="100%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#e0f2fe" />
        <stop offset="45%" stopColor="#38bdf8" />
        <stop offset="100%" stopColor="#5e6ad2" stopOpacity="0.2" />
      </linearGradient>
      <linearGradient id={`${uid}-rapid-beam`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#fef3c7" />
        <stop offset="55%" stopColor="#fbbf24" />
        <stop offset="100%" stopColor="#f97316" stopOpacity="0.15" />
      </linearGradient>
      <linearGradient id={`${uid}-armor`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#1e293b" />
        <stop offset="100%" stopColor="#0b1220" />
      </linearGradient>
    </defs>

    {/* Deep Obsidian Space Backdrop */}
    <rect width="320" height="180" fill={`url(#${uid}-bg)`} />

    {/* Precision Tactical Coordinate Grid */}
    <g stroke="rgba(56, 189, 248, 0.085)" strokeWidth="1">
      {[32, 64, 96, 128, 160, 192, 224, 256, 288].map((x) => (
        <line key={x} x1={x} y1="0" x2={x} y2="180" />
      ))}
      {[30, 60, 90, 120, 150].map((y) => (
        <line key={y} x1="0" y1={y} x2="320" y2={y} />
      ))}
    </g>

    {/* Dual-Layer Neon Indigo-Cyan Energy Track */}
    <path
      d="M28 50 H114 Q130 50 130 66 V118 Q130 134 146 134 H214 Q230 134 230 118 V86 Q230 70 246 70 H282"
      fill="none"
      stroke="rgba(56, 189, 248, 0.16)"
      strokeWidth="34"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M28 50 H114 Q130 50 130 66 V118 Q130 134 146 134 H214 Q230 134 230 118 V86 Q230 70 246 70 H282"
      fill="none"
      stroke="#38bdf8"
      strokeOpacity="0.58"
      strokeWidth="26"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M28 50 H114 Q130 50 130 66 V118 Q130 134 146 134 H214 Q230 134 230 118 V86 Q230 70 246 70 H282"
      fill="none"
      stroke="#132635"
      strokeWidth="22"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M28 50 H114 Q130 50 130 66 V118 Q130 134 146 134 H214 Q230 134 230 118 V86 Q230 70 246 70 H282"
      fill="none"
      stroke="rgba(125, 211, 252, 0.45)"
      strokeWidth="1.6"
      strokeDasharray="6 8"
      strokeLinecap="round"
    />

    {/* Left: Dimensional Cyan-Crimson Spawn Portal */}
    <circle cx="34" cy="50" r="28" fill={`url(#${uid}-portal-glow)`} />
    <g transform="translate(34 50)">
      <circle r="15" fill="#070b14" stroke="#fb7185" strokeWidth="2.2" strokeDasharray="11 5" />
      <circle r="10.5" fill="none" stroke="#38bdf8" strokeWidth="1.8" strokeDasharray="8 6" />
      <circle r="4.2" fill="#f0f9ff" />
    </g>

    {/* Right: Deep-Sea Cyan Base Energy Shield Core */}
    <circle cx="280" cy="70" r="36" fill={`url(#${uid}-core-glow)`} />
    <g transform="translate(280 70)">
      <circle
        r="24"
        fill="none"
        stroke="rgba(45, 212, 191, 0.35)"
        strokeWidth="1.3"
        strokeDasharray="4 4"
      />
      <polygon
        points="0,-18 16,-9 16,9 0,18 -16,9 -16,-9"
        fill="rgba(45, 212, 191, 0.16)"
        stroke="#2dd4bf"
        strokeWidth="2"
      />
      <polygon
        points="0,-11 9.5,-5.5 9.5,5.5 0,11 -9.5,5.5 -9.5,-5.5"
        fill="#0b1f2a"
        stroke="#67e8f9"
        strokeWidth="1.4"
      />
      <polygon points="0,-6.5 5.2,0 0,6.5 -5.2,0" fill="#a5f3fc" />
    </g>

    {/* Tactical Dashed Range Ring around Main Heavy Bastion */}
    <circle
      cx="180"
      cy="86"
      r="60"
      fill="rgba(56, 189, 248, 0.05)"
      stroke="rgba(56, 189, 248, 0.42)"
      strokeWidth="1.2"
      strokeDasharray="5 4"
    />

    {/* High-Energy Plasma & Amber Fire Lines */}
    <line
      x1="180"
      y1="86"
      x2="130"
      y2="92"
      stroke={`url(#${uid}-rail-beam)`}
      strokeWidth="4.6"
      strokeLinecap="round"
    />
    <line
      x1="180"
      y1="86"
      x2="130"
      y2="92"
      stroke="#f0f9ff"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
    <line
      x1="82"
      y1="102"
      x2="112"
      y2="50"
      stroke={`url(#${uid}-rapid-beam)`}
      strokeWidth="2.6"
      strokeLinecap="round"
    />

    {/* Hero Heavy Armored Railgun Bastion (Center) */}
    <g transform="translate(180 86)">
      <circle r="25" fill="none" stroke="rgba(56, 189, 248, 0.32)" strokeWidth="1.5" />
      <polygon
        points="-12,-20 12,-20 20,-12 20,12 12,20 -12,20 -20,12 -20,-12"
        fill={`url(#${uid}-armor)`}
        stroke="#38bdf8"
        strokeWidth="2"
      />
      <polygon
        points="-8,-14 8,-14 14,-8 14,8 8,14 -8,14 -14,8 -14,-8"
        fill="#132238"
        stroke="rgba(186, 230, 253, 0.4)"
        strokeWidth="1"
      />
      {/* Heavy Railgun Barrel aimed left-slightly-down */}
      <g transform="rotate(173)">
        <rect
          x="2"
          y="-5"
          width="24"
          height="10"
          rx="2"
          fill="#1e3a5f"
          stroke="#38bdf8"
          strokeWidth="1.4"
        />
        <line x1="5" y1="0" x2="24" y2="0" stroke="#bae6fd" strokeWidth="2.2" />
        <rect x="23" y="-6.2" width="3.5" height="12.4" rx="1" fill="#38bdf8" />
        <circle cx="-1" cy="0" r="6" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.6" />
        <circle cx="-1" cy="0" r="3" fill="#e0f2fe" />
      </g>
    </g>

    {/* Secondary Amber Rapid Autocannon Turret (Bottom-Left) */}
    <g transform="translate(82 102)">
      <polygon
        points="0,-15 13,-7.5 13,7.5 0,15 -13,7.5 -13,-7.5"
        fill="#1c1917"
        stroke="#fbbf24"
        strokeWidth="1.7"
      />
      <g transform="rotate(-60)">
        <rect x="2" y="-4.5" width="16" height="3" rx="1" fill="#fbbf24" />
        <rect x="2" y="1.5" width="16" height="3" rx="1" fill="#fbbf24" />
        <circle cx="-1" cy="0" r="4.5" fill="#fef3c7" />
      </g>
    </g>

    {/* Cryo-Violet Slow Prism Tower (Bottom-Right) */}
    <g transform="translate(248 128)">
      <polygon
        points="0,-13 11.5,-6.5 11.5,6.5 0,13 -11.5,6.5 -11.5,-6.5"
        fill="#151428"
        stroke="#a78bfa"
        strokeWidth="1.6"
      />
      <polygon points="0,-6.5 5.5,0 0,6.5 -5.5,0" fill="#67e8f9" />
    </g>

    {/* Enemy Squad: Heavy Hex Boss + Diamond Raider + Assault Drone */}
    {/* Impact Burst on Heavy Boss */}
    <g transform="translate(130 92)">
      <circle r="16" fill="rgba(56, 189, 248, 0.24)" />
      <polygon
        points="0,-11 9.5,-5.5 9.5,5.5 0,11 -9.5,5.5 -9.5,-5.5"
        fill="#f43f5e"
        stroke="#fecdd3"
        strokeWidth="1.6"
      />
      <circle cx="4" cy="0" r="4" fill="#ffffff" opacity="0.92" />
    </g>
    {/* Diamond Raider */}
    <g transform="translate(112 50)">
      <polygon points="10,0 0,-6 -9,0 0,6" fill="#fb923c" stroke="#fed7aa" strokeWidth="1.3" />
    </g>
    {/* Assault Drone */}
    <g transform="translate(76 50)">
      <polygon points="8,0 -6,-6 -3,0 -6,6" fill="#fb7185" stroke="#ffe4e6" strokeWidth="1.2" />
    </g>

    {/* Bottom-Right Holographic Godot Engine Emblem Strip */}
    <g transform="translate(206 154)">
      <rect
        x="0"
        y="0"
        width="104"
        height="18"
        rx="5"
        fill="rgba(8, 11, 20, 0.84)"
        stroke="rgba(45, 212, 191, 0.45)"
        strokeWidth="1"
      />
      <circle cx="10" cy="9" r="3" fill="#2dd4bf" />
      <text
        x="18"
        y="12.2"
        fill="#ccfbf1"
        fontSize="8.2"
        fontWeight="700"
        fontFamily="monospace"
        letterSpacing="0.5"
      >
        GODOT 4 · WEBGL2
      </text>
    </g>
  </>
)

/** 12. 深渊尖塔 — CyberSpire Monolith, Foil Card Fan & Neon Aiming Arc */
const SpireScene: React.FC<SceneProps> = ({ uid, iconStyle = 'cyberpunk' }) => (
  <>
    <defs>
      <radialGradient id={`${uid}-bg`} cx="52%" cy="38%" r="74%">
        <stop offset="0%" stopColor="#881337" stopOpacity="0.68" />
        <stop offset="46%" stopColor="#2e1065" stopOpacity="0.78" />
        <stop offset="100%" stopColor="#07080f" />
      </radialGradient>
      <linearGradient id={`${uid}-spire`} x1="50%" y1="0%" x2="50%" y2="100%">
        <stop offset="0%" stopColor="#fb7185" stopOpacity="0.95" />
        <stop offset="45%" stopColor="#7c3aed" stopOpacity="0.72" />
        <stop offset="100%" stopColor="#0f172a" stopOpacity="0.96" />
      </linearGradient>
      <radialGradient id={`${uid}-apex`} cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#fef08a" stopOpacity="0.82" />
        <stop offset="45%" stopColor="#f43f5e" stopOpacity="0.42" />
        <stop offset="100%" stopColor="#e11d48" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${uid}-card-red`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#420f24" />
        <stop offset="55%" stopColor="#210c1c" />
        <stop offset="100%" stopColor="#120916" />
      </linearGradient>
      <linearGradient id={`${uid}-card-blue`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#0f2d4a" />
        <stop offset="100%" stopColor="#091220" />
      </linearGradient>
      <linearGradient id={`${uid}-card-green`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#0d3826" />
        <stop offset="100%" stopColor="#071512" />
      </linearGradient>
      <linearGradient id={`${uid}-foil`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#fef08a" stopOpacity="0" />
        <stop offset="45%" stopColor="#fef08a" stopOpacity="0.32" />
        <stop offset="55%" stopColor="#34d399" stopOpacity="0.34" />
        <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
      </linearGradient>
      <linearGradient id={`${uid}-arc`} x1="0%" y1="100%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#fb7185" />
        <stop offset="55%" stopColor="#fbbf24" />
        <stop offset="100%" stopColor="#ffffff" />
      </linearGradient>
    </defs>

    <rect width="320" height="180" fill={`url(#${uid}-bg)`} />

    {/* Subtle Perspective Cyber Matrix Floor Grid */}
    <g stroke="rgba(168, 85, 247, 0.13)" strokeWidth="0.9">
      {[32, 64, 96, 128, 160, 192, 224, 256, 288].map((x) => (
        <line key={x} x1={x} y1="0" x2={x} y2="180" />
      ))}
      {[36, 72, 108, 144].map((y) => (
        <line key={y} x1="0" y1={y} x2="320" y2={y} />
      ))}
    </g>

    {/* Towering Abyssal Matrix Spire Monolith */}
    <circle cx="152" cy="30" r="46" fill={`url(#${uid}-apex)`} />
    <polygon points="152,10 198,176 106,176" fill={`url(#${uid}-spire)`} opacity="0.44" />
    <polygon
      points="152,14 184,176 120,176"
      fill="none"
      stroke="rgba(251,113,133,0.48)"
      strokeWidth="1.2"
    />
    {/* Spire architectural horizontal rib tiers */}
    <g stroke="rgba(192,132,252,0.34)" strokeWidth="1">
      <line x1="138" y1="56" x2="166" y2="56" />
      <line x1="132" y1="84" x2="172" y2="84" />
      <line x1="126" y1="112" x2="178" y2="112" />
    </g>

    {/* Branching 12-Floor Luminous DAG Topology on Left Flank */}
    <g fill="none">
      <path d="M28 148 C44 148, 44 114, 62 114" stroke="rgba(168,85,247,0.75)" strokeWidth="1.8" />
      <path d="M62 114 C78 114, 72 78, 52 74" stroke="rgba(56,189,248,0.52)" strokeWidth="1.4" />
      <path d="M62 114 C78 114, 82 72, 96 66" stroke="#fb7185" strokeWidth="2.2" />
      <path
        d="M96 66 C116 66, 122 34, 152 30"
        stroke="#fbbf24"
        strokeWidth="2.2"
        strokeDasharray="5 3"
      />
      <path d="M52 74 C92 52, 114 34, 152 30" stroke="rgba(148,163,184,0.32)" strokeWidth="1.1" />
    </g>
    <g>
      <circle cx="28" cy="148" r="4.5" fill="#1e1b4b" stroke="#c084fc" strokeWidth="1.5" />
      <circle cx="62" cy="114" r="5.2" fill="#4c1d95" stroke="#e9d5ff" strokeWidth="1.5" />
      <circle cx="52" cy="74" r="4.2" fill="#0c2842" stroke="#38bdf8" strokeWidth="1.4" />
      <circle cx="96" cy="66" r="5.6" fill="#e11d48" stroke="#fecdd3" strokeWidth="1.6" />
      {/* Apex Boss Singularity Core + Rotating Reticle */}
      <circle
        cx="152"
        cy="30"
        r="16"
        fill="none"
        stroke="#fb7185"
        strokeWidth="1.4"
        strokeDasharray="5 4"
        opacity="0.85"
      />
      <circle cx="152" cy="30" r="9.5" fill="#4c0519" stroke="#fbbf24" strokeWidth="1.9" />
      <circle cx="152" cy="30" r="4" fill="#fef08a" />
    </g>

    {/* Neon Bézier Energy Aiming Arc from Hero Card to Spire Apex Boss */}
    <path
      d="M190 66 Q188 30 164 30"
      fill="none"
      stroke="rgba(251, 113, 133, 0.32)"
      strokeWidth="6.5"
      strokeLinecap="round"
    />
    <path
      d="M190 66 Q188 30 164 30"
      fill="none"
      stroke={`url(#${uid}-arc)`}
      strokeWidth="2.3"
      strokeDasharray="6 4"
      strokeLinecap="round"
    />
    <polygon points="159,30 169,25.5 166.5,30 169,34.5" fill="#ffffff" />

    {/* Three-Archetype Luminous Foil Card Fan */}
    {/* Left Card: Fortress Ice-Cyan */}
    <g transform="translate(132 108) rotate(-17)">
      <rect
        x="-30"
        y="-42"
        width="60"
        height="84"
        rx="8"
        fill={`url(#${uid}-card-blue)`}
        stroke="#38bdf8"
        strokeWidth="1.8"
      />
      <rect
        x="-25"
        y="-24"
        width="50"
        height="34"
        rx="4"
        fill="#07182a"
        stroke="rgba(125,211,252,0.28)"
      />
      <circle cx="-18" cy="-32" r="6.8" fill="#0284c7" stroke="#e0f2fe" strokeWidth="1.1" />
      <path
        d="M0 -18 L12 -12 V-1 C12 5 6 9 0 11 C-6 9 -12 5 -12 -1 V-12 Z"
        fill="#38bdf8"
        opacity="0.88"
      />
      <rect x="-20" y="18" width="40" height="3.5" rx="1.7" fill="#7dd3fc" opacity="0.55" />
      <rect x="-14" y="25" width="28" height="3" rx="1.5" fill="#38bdf8" opacity="0.38" />
    </g>

    {/* Right Card: Darknet Virus Emerald */}
    <g transform="translate(248 110) rotate(17)">
      <rect
        x="-30"
        y="-42"
        width="60"
        height="84"
        rx="8"
        fill={`url(#${uid}-card-green)`}
        stroke="#4ade80"
        strokeWidth="1.8"
      />
      <rect
        x="-25"
        y="-24"
        width="50"
        height="34"
        rx="4"
        fill="#051a12"
        stroke="rgba(134,239,172,0.28)"
      />
      <circle cx="-18" cy="-32" r="6.8" fill="#16a34a" stroke="#dcfce7" strokeWidth="1.1" />
      <circle cx="0" cy="-7" r="10.5" fill="none" stroke="#4ade80" strokeWidth="1.9" />
      <circle cx="0" cy="-12" r="3.4" fill="#bef264" />
      <circle cx="-5" cy="-3" r="3.4" fill="#4ade80" />
      <circle cx="5" cy="-3" r="3.4" fill="#4ade80" />
      <rect x="-20" y="18" width="40" height="3.5" rx="1.7" fill="#86efac" opacity="0.55" />
      <rect x="-14" y="25" width="28" height="3" rx="1.5" fill="#4ade80" opacity="0.38" />
    </g>

    {/* Center Hero Card: Rare+ Gilded Overclock Foil Shimmer Card */}
    <g transform="translate(190 106) rotate(-2)">
      <rect
        x="-36"
        y="-50"
        width="72"
        height="100"
        rx="10"
        fill={`url(#${uid}-card-red)`}
        stroke="#fbbf24"
        strokeWidth="2.2"
      />
      <rect
        x="-31"
        y="-45"
        width="62"
        height="90"
        rx="7"
        fill="none"
        stroke="rgba(254, 240, 138, 0.36)"
        strokeWidth="1.1"
      />
      {/* Diagonal Holographic Foil Sweep */}
      <polygon points="-32,-12 18,-48 34,-48 -18,48 -34,48" fill={`url(#${uid}-foil)`} />

      {/* Art window */}
      <rect
        x="-27"
        y="-26"
        width="54"
        height="38"
        rx="5"
        fill="#160812"
        stroke="rgba(251,113,133,0.42)"
      />
      {/* Cost orb */}
      <circle cx="-21" cy="-36" r="8.2" fill="#e11d48" stroke="#fef08a" strokeWidth="1.3" />
      <text
        x="-21"
        y="-32.5"
        textAnchor="middle"
        fill="#ffffff"
        fontSize="10"
        fontWeight="800"
        fontFamily="monospace"
      >
        0
      </text>
      {/* Upgraded emerald + title bar */}
      <rect x="-8" y="-39" width="28" height="4.5" rx="2" fill="#34d399" opacity="0.92" />
      {/* Rare starburst corner */}
      <path
        d="M26 -43 L27.5 -39 L31.5 -37.5 L27.5 -36 L26 -32 L24.5 -36 L20.5 -37.5 L24.5 -39 Z"
        fill="#fef08a"
      />
      {/* Overclock lightning plasma blade emblem */}
      <path
        d="M5 -22 L-11 -4 H1 L-4 10 L13 -10 H1 Z"
        fill="#fb7185"
        stroke="#fef08a"
        strokeWidth="1.1"
      />
      <rect x="-22" y="20" width="44" height="4" rx="2" fill="#34d399" opacity="0.8" />
      <rect x="-18" y="28" width="36" height="3.2" rx="1.6" fill="#fda4af" opacity="0.6" />
      <rect x="-12" y="35" width="24" height="3" rx="1.5" fill="#fbbf24" opacity="0.5" />
    </g>

    {/* IconStyle-Linked Atmospheric Details (cyberpunk / pixel / anime) */}
    {iconStyle === 'cyberpunk' && (
      <g stroke="#38bdf8" strokeOpacity="0.58" strokeWidth="1.2" fill="none">
        <path d="M242 22 H274 M262 27 H274" />
        <path d="M18 32 L26 24 L34 32" stroke="#fb7185" />
        <circle cx="294" cy="48" r="7" strokeDasharray="3 3" stroke="#c084fc" />
      </g>
    )}

    {iconStyle === 'pixel' && (
      <g fill="#fef08a" opacity="0.85">
        <rect x="272" y="28" width="5" height="5" />
        <rect x="278" y="34" width="5" height="5" fill="#fb7185" />
        <rect x="266" y="34" width="5" height="5" fill="#38bdf8" />
        <rect x="272" y="40" width="5" height="5" />
        <rect x="26" y="38" width="4" height="4" fill="#c084fc" />
        <rect x="32" y="44" width="4" height="4" fill="#34d399" />
      </g>
    )}

    {iconStyle === 'anime' && (
      <g>
        <g stroke="#fef08a" strokeOpacity="0.45" strokeWidth="1.3" strokeLinecap="round">
          <line x1="256" y1="20" x2="296" y2="54" />
          <line x1="274" y1="16" x2="306" y2="44" />
          <line x1="22" y1="22" x2="54" y2="48" stroke="#f472b6" />
        </g>
        <path
          d="M282 32 L284.5 39 L291.5 41.5 L284.5 44 L282 51 L279.5 44 L272.5 41.5 L279.5 39 Z"
          fill="#fef9c3"
        />
        <path
          d="M112 28 L113.8 33 L118.8 34.8 L113.8 36.6 L112 41.6 L110.2 36.6 L105.2 34.8 L110.2 33 Z"
          fill="#fbcfe8"
        />
      </g>
    )}
  </>
)

/** Subtle frame decoration linked to IconStyle (cyberpunk / pixel / anime) */
const StyleFrameOverlay: React.FC<{ iconStyle: IconStyle; accent: string }> = ({
  iconStyle,
  accent,
}) => {
  if (iconStyle === 'cyberpunk') {
    return (
      <svg
        className={styles.styleFrame}
        viewBox="0 0 320 180"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <g stroke={accent} strokeOpacity="0.55" strokeWidth="1.5" fill="none">
          <path d="M8 22 V8 H22" />
          <path d="M298 8 H312 V22" />
          <path d="M8 158 V172 H22" />
          <path d="M298 172 H312 V158" />
        </g>
      </svg>
    )
  }

  if (iconStyle === 'pixel') {
    return (
      <svg
        className={styles.styleFrame}
        viewBox="0 0 320 180"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <g fill={accent} fillOpacity="0.55">
          <rect x="8" y="8" width="4" height="4" />
          <rect x="14" y="8" width="4" height="4" />
          <rect x="8" y="14" width="4" height="4" />
          <rect x="308" y="8" width="4" height="4" />
          <rect x="302" y="8" width="4" height="4" />
          <rect x="308" y="14" width="4" height="4" />
          <rect x="8" y="168" width="4" height="4" />
          <rect x="308" y="168" width="4" height="4" />
        </g>
      </svg>
    )
  }

  // anime
  return (
    <svg
      className={styles.styleFrame}
      viewBox="0 0 320 180"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <g fill="#ffffff" fillOpacity="0.55">
        <path d="M294 22 L295.5 26.5 L300 28 L295.5 29.5 L294 34 L292.5 29.5 L288 28 L292.5 26.5 Z" />
        <circle cx="28" cy="154" r="1.5" opacity="0.65" />
      </g>
    </svg>
  )
}

const SCENE_MAP: Record<GameCoverId, React.FC<SceneProps>> = {
  snake: SnakeScene,
  '2048': Game2048Scene,
  memory: MemoryScene,
  tower: TowerScene,
  'godot-tower-defense': GodotTowerScene,
  breakout: BreakoutScene,
  flappy: FlappyScene,
  match3: Match3Scene,
  jump: JumpScene,
  fruit: FruitScene,
  sokoban: SokobanScene,
  spire: SpireScene,
}

export const GameCover: React.FC<GameCoverProps> = ({ gameId, accent = '#8b5cf6', className }) => {
  const { style: iconStyle } = useIconStyle()
  const rawId = useId()
  const uid = `gc-${gameId}-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const Scene = SCENE_MAP[gameId]

  return (
    <div
      className={classNames(
        styles.coverRoot,
        {
          [styles.styleCyberpunk]: iconStyle === 'cyberpunk',
          [styles.stylePixel]: iconStyle === 'pixel',
          [styles.styleAnime]: iconStyle === 'anime',
        },
        className
      )}
    >
      <svg
        className={styles.svg}
        viewBox="0 0 320 180"
        preserveAspectRatio="xMidYMid slice"
        role="img"
        aria-hidden="true"
      >
        <Scene uid={uid} iconStyle={iconStyle} />
      </svg>
      <div className={styles.overlayTexture} aria-hidden="true" />
      <StyleFrameOverlay iconStyle={iconStyle} accent={accent} />
      <div className={styles.vignette} aria-hidden="true" />
    </div>
  )
}
