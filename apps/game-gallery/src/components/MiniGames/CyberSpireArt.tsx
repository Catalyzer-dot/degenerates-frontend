import React, { useId } from 'react'
import type {
  CardArchetype,
  CardType,
  EnemyIntentKind,
  MapNodeType,
  RelicRarity,
} from './cyberSpireEngine'

function cleanUid(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '')
}

// ==================== Card Archetype Palettes ====================

interface ArtPalette {
  bg0: string
  bg1: string
  p0: string
  p1: string
  accent: string
  glow: string
}

const ARCHETYPE_PALETTES: Record<CardArchetype, ArtPalette> = {
  overclock: {
    bg0: '#2d0c1a',
    bg1: '#0e0914',
    p0: '#fb7185',
    p1: '#e11d48',
    accent: '#fde047',
    glow: '#f43f5e',
  },
  fortress: {
    bg0: '#0a2540',
    bg1: '#070f1d',
    p0: '#7dd3fc',
    p1: '#0284c7',
    accent: '#2dd4bf',
    glow: '#38bdf8',
  },
  virus: {
    bg0: '#0a2b1d',
    bg1: '#06120e',
    p0: '#86efac',
    p1: '#16a34a',
    accent: '#bef264',
    glow: '#4ade80',
  },
  neutral: {
    bg0: '#241242',
    bg1: '#0c0918',
    p0: '#d8b4fe',
    p1: '#7c3aed',
    accent: '#38bdf8',
    glow: '#a855f7',
  },
}

const STATUS_PALETTE: ArtPalette = {
  bg0: '#231624',
  bg1: '#0b0a10',
  p0: '#94a3b8',
  p1: '#475569',
  accent: '#fb7185',
  glow: '#64748b',
}

// ==================== 1. Custom Card Art (All 34 Collectible + 2 Status = 36 Cards) ====================

export interface CardIllustrationProps {
  cardId: string
  cardType: CardType
  archetype: CardArchetype
  upgraded?: boolean
  className?: string
}

export const CardIllustration: React.FC<CardIllustrationProps> = ({
  cardId,
  cardType,
  archetype,
  upgraded = false,
  className,
}) => {
  const uid = `ca-${cleanUid(useId())}`
  const pal = cardType === 'status' ? STATUS_PALETTE : ARCHETYPE_PALETTES[archetype]
  const primaryFill = `url(#${uid}-pri)`
  const accentFill = `url(#${uid}-acc)`

  const renderArtwork = () => {
    switch (cardId) {
      // --- Starter (4) ---
      case 'pulse_strike':
        return (
          <g>
            <path d="M18 52 L96 12 L84 28 L104 20 L38 56 Z" fill={primaryFill} />
            <path d="M26 50 L92 16" stroke="#fff1f2" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M44 18 L58 26 L48 30" fill="none" stroke={pal.accent} strokeWidth="1.6" />
            <circle cx="94" cy="14" r="4" fill="#ffffff" opacity="0.9" />
          </g>
        )
      case 'phase_shield':
        return (
          <g>
            <path
              d="M60 8 L84 18 V35 C84 47 73 54 60 58 C47 54 36 47 36 35 V18 Z"
              fill={primaryFill}
              fillOpacity="0.28"
              stroke={primaryFill}
              strokeWidth="2.2"
            />
            <polygon
              points="60,15 76,22 76,36 60,48 44,36 44,22"
              fill={accentFill}
              fillOpacity="0.35"
              stroke="#e0f2fe"
              strokeWidth="1.2"
            />
            <line
              x1="60"
              y1="15"
              x2="60"
              y2="48"
              stroke="#e0f2fe"
              strokeWidth="1.2"
              opacity="0.7"
            />
          </g>
        )
      case 'armor_breaker':
        return (
          <g>
            {/* Shattered shield halves */}
            <path
              d="M56 14 L38 20 V38 L52 50 L57 34 Z"
              fill="#475569"
              stroke="#94a3b8"
              strokeWidth="1.3"
            />
            <path
              d="M64 14 L82 20 V38 L68 50 L63 34 Z"
              fill="#334155"
              stroke="#94a3b8"
              strokeWidth="1.3"
            />
            {/* Heavy crimson impact wedge */}
            <path d="M58 6 L66 6 L64 32 L72 34 L60 58 L48 34 L56 32 Z" fill={primaryFill} />
            <path
              d="M44 26 L30 22 M76 26 L90 22 M46 42 L34 48 M74 42 L86 48"
              stroke={pal.accent}
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </g>
        )
      case 'overclock_warmup':
        return (
          <g>
            <circle
              cx="60"
              cy="34"
              r="21"
              fill="none"
              stroke={primaryFill}
              strokeWidth="2.2"
              strokeDasharray="16 5"
            />
            <circle
              cx="60"
              cy="34"
              r="13"
              fill={primaryFill}
              fillOpacity="0.22"
              stroke={pal.accent}
              strokeWidth="1.4"
            />
            <path d="M62 18 L52 35 H61 L57 50 L70 31 H61 Z" fill={pal.accent} />
            <path
              d="M24 34 H36 M84 34 H96"
              stroke={primaryFill}
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </g>
        )

      // --- Overclock (10) ---
      case 'swift_thrust':
        return (
          <g>
            <path d="M16 42 L94 24 L82 32 L106 28 L26 48 Z" fill={primaryFill} />
            <path
              d="M22 28 L66 18 M30 52 L78 40"
              stroke={pal.accent}
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeDasharray="8 4"
            />
            <polygon points="104,26 86,20 90,28 84,35" fill="#fff1f2" />
          </g>
        )
      case 'pulse_burst':
        return (
          <g>
            <path d="M18 18 L92 16 L84 22 L18 24 Z" fill={primaryFill} />
            <path d="M28 31 L104 29 L96 35 L28 37 Z" fill={accentFill} />
            <path d="M18 44 L92 42 L84 48 L18 50 Z" fill={primaryFill} />
            <circle cx="94" cy="19" r="3" fill="#ffffff" />
            <circle cx="104" cy="32" r="3.4" fill="#fef08a" />
            <circle cx="94" cy="45" r="3" fill="#ffffff" />
          </g>
        )
      case 'tactical_slide':
        return (
          <g>
            <path
              d="M20 48 Q52 46 76 22 L94 22 Q70 50 28 54 Z"
              fill={primaryFill}
              fillOpacity="0.85"
            />
            <path
              d="M36 16 L54 16 L46 28 H64 L40 42"
              fill="none"
              stroke={pal.accent}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M78 14 L96 14 L90 22"
              fill="none"
              stroke="#fff1f2"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </g>
        )
      case 'combat_focus':
        return (
          <g>
            <circle cx="60" cy="32" r="20" fill="none" stroke={primaryFill} strokeWidth="1.8" />
            <circle
              cx="60"
              cy="32"
              r="11"
              fill="none"
              stroke={pal.accent}
              strokeWidth="1.6"
              strokeDasharray="6 3"
            />
            <circle cx="60" cy="32" r="4" fill="#ffffff" />
            <path
              d="M60 6 V16 M60 48 V58 M34 32 H44 M76 32 H86"
              stroke={primaryFill}
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
        )
      case 'echo_blade':
        return (
          <g>
            <path d="M22 50 L62 12 L56 30 L28 54 Z" fill={primaryFill} opacity="0.32" />
            <path d="M36 52 L78 10 L72 30 L42 56 Z" fill={primaryFill} opacity="0.62" />
            <path d="M52 54 L96 8 L88 32 L58 56 Z" fill={accentFill} />
            <path d="M56 50 L92 12" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" />
          </g>
        )
      case 'overclock_loop':
        return (
          <g>
            <path
              d="M34 32 C34 18 52 18 60 32 C68 46 86 46 86 32 C86 18 68 18 60 32 C52 46 34 46 34 32 Z"
              fill="none"
              stroke={primaryFill}
              strokeWidth="4"
            />
            <path
              d="M34 32 C34 18 52 18 60 32 C68 46 86 46 86 32"
              fill="none"
              stroke={pal.accent}
              strokeWidth="1.6"
              strokeDasharray="6 4"
            />
            <circle cx="60" cy="32" r="4.5" fill="#ffffff" />
          </g>
        )
      case 'neural_surge':
        return (
          <g>
            <polygon
              points="60,8 78,24 72,54 48,54 42,24"
              fill={primaryFill}
              fillOpacity="0.25"
              stroke={primaryFill}
              strokeWidth="2"
            />
            <path
              d="M60 12 V52 M48 26 L60 18 L72 26 M48 40 L60 32 L72 40"
              stroke={pal.accent}
              strokeWidth="2"
              strokeLinecap="round"
              fill="none"
            />
            <circle cx="60" cy="18" r="3" fill="#ffffff" />
            <circle cx="60" cy="32" r="3" fill="#ffffff" />
          </g>
        )
      case 'blade_storm':
        return (
          <g>
            <ellipse
              cx="60"
              cy="34"
              rx="34"
              ry="12"
              fill="none"
              stroke={primaryFill}
              strokeWidth="2.2"
              transform="rotate(-12 60 34)"
            />
            <ellipse
              cx="60"
              cy="34"
              rx="26"
              ry="9"
              fill="none"
              stroke={pal.accent}
              strokeWidth="1.6"
              transform="rotate(14 60 34)"
            />
            <path
              d="M36 14 L60 32 L84 14 L66 34 L90 50 L60 38 L30 50 L54 34 Z"
              fill={primaryFill}
            />
            <circle cx="60" cy="34" r="4.5" fill="#ffffff" />
          </g>
        )
      case 'max_compute':
        return (
          <g>
            <rect
              x="40"
              y="14"
              width="40"
              height="36"
              rx="6"
              fill={primaryFill}
              fillOpacity="0.22"
              stroke={primaryFill}
              strokeWidth="2"
            />
            <path
              d="M48 8 V14 M60 8 V14 M72 8 V14 M48 50 V56 M60 50 V56 M72 50 V56 M32 24 H40 M32 40 H40 M80 24 H88 M80 40 H88"
              stroke={pal.accent}
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path d="M62 20 L53 34 H61 L58 45 L69 30 H61 Z" fill="#fef08a" />
          </g>
        )
      case 'hyper_execution':
        return (
          <g>
            <path
              d="M22 10 L98 54 M98 10 L22 54"
              stroke={primaryFill}
              strokeWidth="4.2"
              strokeLinecap="round"
            />
            <path
              d="M22 10 L98 54 M98 10 L22 54"
              stroke="#ffffff"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
            <polygon
              points="60,12 72,32 60,52 48,32"
              fill={accentFill}
              stroke="#ffffff"
              strokeWidth="1.2"
            />
            <circle cx="60" cy="32" r="4.5" fill="#0f0714" />
          </g>
        )

      // --- Fortress (9) ---
      case 'iron_bastion':
        return (
          <g>
            <path
              d="M26 52 V22 L42 14 V24 L60 12 L78 24 V14 L94 22 V52 Z"
              fill={primaryFill}
              fillOpacity="0.3"
              stroke={primaryFill}
              strokeWidth="2.2"
            />
            <rect
              x="46"
              y="30"
              width="28"
              height="22"
              rx="3"
              fill={accentFill}
              fillOpacity="0.45"
              stroke="#e0f2fe"
              strokeWidth="1.4"
            />
            <line x1="60" y1="30" x2="60" y2="52" stroke="#e0f2fe" strokeWidth="1.4" />
          </g>
        )
      case 'shield_slam':
        return (
          <g>
            <path
              d="M30 14 L64 10 L76 32 L64 54 L30 50 L40 32 Z"
              fill={primaryFill}
              stroke="#e0f2fe"
              strokeWidth="1.8"
            />
            <path
              d="M78 20 L98 14 M82 32 L106 32 M78 44 L98 50"
              stroke={pal.accent}
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <circle cx="52" cy="32" r="6" fill="#0c192c" stroke="#bae6fd" strokeWidth="1.5" />
          </g>
        )
      case 'furnace_recycle':
        return (
          <g>
            <polygon
              points="60,10 84,26 76,52 44,52 36,26"
              fill={primaryFill}
              fillOpacity="0.22"
              stroke={primaryFill}
              strokeWidth="2"
            />
            <path d="M60 20 C68 28 70 36 60 46 C50 36 52 28 60 20 Z" fill="#fb923c" />
            <path d="M60 27 C64 32 65 37 60 42 C55 37 56 32 60 27 Z" fill="#fef08a" />
            <path
              d="M30 22 A28 28 0 0 1 88 22"
              fill="none"
              stroke={pal.accent}
              strokeWidth="1.6"
              strokeDasharray="5 3"
            />
          </g>
        )
      case 'pulse_thorns':
        return (
          <g>
            <polygon
              points="60,6 68,22 86,16 76,32 92,42 72,44 68,58 60,44 52,58 48,44 28,42 44,32 34,16 52,22"
              fill={primaryFill}
              fillOpacity="0.32"
              stroke={primaryFill}
              strokeWidth="1.8"
            />
            <polygon points="60,20 70,32 60,44 50,32" fill="#fbbf24" />
          </g>
        )
      case 'stabilize_frame':
        return (
          <g>
            <polygon
              points="60,8 84,22 84,42 60,56 36,42 36,22"
              fill="none"
              stroke={primaryFill}
              strokeWidth="2.2"
            />
            <polygon
              points="60,16 76,26 76,38 60,48 44,38 44,26"
              fill={accentFill}
              fillOpacity="0.28"
              stroke={pal.accent}
              strokeWidth="1.5"
            />
            <circle cx="60" cy="32" r="5" fill="#e0f2fe" />
            <line x1="60" y1="8" x2="60" y2="56" stroke="#7dd3fc" strokeWidth="1" opacity="0.55" />
            <line x1="36" y1="22" x2="84" y2="42" stroke="#7dd3fc" strokeWidth="1" opacity="0.55" />
            <line x1="84" y1="22" x2="36" y2="42" stroke="#7dd3fc" strokeWidth="1" opacity="0.55" />
          </g>
        )
      case 'armor_double':
        return (
          <g>
            <path
              d="M46 12 L64 20 V36 C64 46 55 52 46 56 C37 52 28 46 28 36 V20 Z"
              fill={primaryFill}
              fillOpacity="0.32"
              stroke={primaryFill}
              strokeWidth="1.8"
            />
            <path
              d="M74 10 L92 18 V34 C92 44 83 50 74 54 C65 50 56 44 56 34 V18 Z"
              fill={accentFill}
              fillOpacity="0.45"
              stroke="#e0f2fe"
              strokeWidth="1.8"
            />
            <text
              x="74"
              y="37"
              textAnchor="middle"
              fill="#ffffff"
              fontSize="13"
              fontWeight="800"
              fontFamily="monospace"
            >
              ×2
            </text>
          </g>
        )
      case 'phase_barricade':
        return (
          <g>
            <rect
              x="20"
              y="14"
              width="16"
              height="38"
              rx="3"
              fill={primaryFill}
              fillOpacity="0.4"
              stroke={primaryFill}
              strokeWidth="1.6"
            />
            <rect
              x="42"
              y="10"
              width="36"
              height="44"
              rx="4"
              fill={accentFill}
              fillOpacity="0.35"
              stroke="#e0f2fe"
              strokeWidth="2"
            />
            <rect
              x="84"
              y="14"
              width="16"
              height="38"
              rx="3"
              fill={primaryFill}
              fillOpacity="0.4"
              stroke={primaryFill}
              strokeWidth="1.6"
            />
            <path
              d="M48 24 H72 M48 32 H72 M48 40 H72"
              stroke="#ffffff"
              strokeWidth="2"
              strokeLinecap="round"
              opacity="0.8"
            />
          </g>
        )
      case 'ash_protocol':
        return (
          <g>
            <path
              d="M36 52 L60 12 L84 52 Z"
              fill={primaryFill}
              fillOpacity="0.25"
              stroke={primaryFill}
              strokeWidth="2"
            />
            <path d="M48 52 L60 28 L72 52 Z" fill="#fb923c" fillOpacity="0.7" />
            <circle cx="44" cy="18" r="2.2" fill="#fde047" />
            <circle cx="78" cy="16" r="2.6" fill="#fb923c" />
            <circle cx="30" cy="34" r="2" fill="#7dd3fc" />
            <circle cx="90" cy="32" r="2.2" fill="#fde047" />
          </g>
        )
      case 'orbital_aegis':
        return (
          <g>
            <circle
              cx="60"
              cy="32"
              r="20"
              fill={primaryFill}
              fillOpacity="0.22"
              stroke={primaryFill}
              strokeWidth="2"
            />
            <ellipse
              cx="60"
              cy="32"
              rx="38"
              ry="11"
              fill="none"
              stroke={pal.accent}
              strokeWidth="2"
              transform="rotate(-18 60 32)"
            />
            <ellipse
              cx="60"
              cy="32"
              rx="38"
              ry="11"
              fill="none"
              stroke="#e0f2fe"
              strokeWidth="1.2"
              transform="rotate(18 60 32)"
              opacity="0.75"
            />
            <polygon points="60,20 70,27 66,40 54,40 50,27" fill="#e0f2fe" />
          </g>
        )

      // --- Virus (8) ---
      case 'trojan_inject':
        return (
          <g>
            <path
              d="M24 48 L44 38 L78 16 L88 26 L54 48 Z"
              fill={primaryFill}
              fillOpacity="0.38"
              stroke={primaryFill}
              strokeWidth="1.8"
            />
            <line
              x1="83"
              y1="21"
              x2="98"
              y2="10"
              stroke="#ecfccb"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <circle cx="32" cy="46" r="4" fill={pal.accent} />
            <circle cx="44" cy="52" r="2.5" fill={primaryFill} />
          </g>
        )
      case 'corrupt_strike':
        return (
          <g>
            <path d="M20 50 Q56 38 96 12 L86 30 Q58 46 28 54 Z" fill={primaryFill} />
            <circle cx="76" cy="40" r="5" fill={pal.accent} fillOpacity="0.75" />
            <circle cx="88" cy="46" r="3" fill={primaryFill} />
            <circle cx="64" cy="48" r="2.6" fill="#ecfccb" />
          </g>
        )
      case 'firewall_blur':
        return (
          <g>
            <rect
              x="26"
              y="14"
              width="68"
              height="36"
              rx="8"
              fill={primaryFill}
              fillOpacity="0.16"
              stroke={primaryFill}
              strokeWidth="1.6"
              strokeDasharray="6 3"
            />
            <path
              d="M34 26 Q47 18 60 26 T86 26"
              fill="none"
              stroke={pal.accent}
              strokeWidth="2.2"
            />
            <path d="M34 38 Q47 30 60 38 T86 38" fill="none" stroke="#38bdf8" strokeWidth="2.2" />
          </g>
        )
      case 'bouncing_worm':
        return (
          <g>
            <path
              d="M18 46 L42 18 L64 46 L86 16 L102 36"
              fill="none"
              stroke={primaryFill}
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="42" cy="18" r="5" fill={pal.accent} />
            <circle cx="64" cy="46" r="5" fill={primaryFill} />
            <circle cx="86" cy="16" r="5.5" fill="#ecfccb" />
          </g>
        )
      case 'neural_paralysis':
        return (
          <g>
            <circle
              cx="60"
              cy="32"
              r="19"
              fill="none"
              stroke={primaryFill}
              strokeWidth="1.8"
              strokeDasharray="4 4"
            />
            <path
              d="M40 24 L54 32 L40 40 M80 24 L66 32 L80 40"
              fill="none"
              stroke={pal.accent}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <line
              x1="48"
              y1="14"
              x2="72"
              y2="50"
              stroke="#fb7185"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <circle cx="60" cy="32" r="5" fill="#a855f7" />
          </g>
        )
      case 'latent_plague':
        return (
          <g>
            <circle
              cx="60"
              cy="32"
              r="11"
              fill={primaryFill}
              fillOpacity="0.35"
              stroke={primaryFill}
              strokeWidth="2"
            />
            <circle cx="60" cy="14" r="5.5" fill={pal.accent} />
            <circle cx="44" cy="42" r="5.5" fill={primaryFill} />
            <circle cx="76" cy="42" r="5.5" fill={primaryFill} />
            <circle cx="60" cy="32" r="3.5" fill="#ecfccb" />
          </g>
        )
      case 'malicious_catalyst':
        return (
          <g>
            <path
              d="M52 10 H68 V22 L84 48 C86 52 83 56 78 56 H42 C37 56 34 52 36 48 L52 22 Z"
              fill={primaryFill}
              fillOpacity="0.28"
              stroke={primaryFill}
              strokeWidth="2"
            />
            <path d="M44 46 H76 L72 52 H48 Z" fill={pal.accent} />
            <circle cx="56" cy="36" r="3" fill="#ecfccb" />
            <circle cx="65" cy="30" r="2.2" fill={pal.accent} />
            <circle cx="60" cy="18" r="2.5" fill={pal.accent} />
          </g>
        )
      case 'kernel_detonate':
        return (
          <g>
            <polygon
              points="60,6 68,20 86,14 78,28 96,34 78,40 84,54 66,46 60,58 54,46 36,54 42,40 24,34 42,28 34,14 52,20"
              fill={primaryFill}
              fillOpacity="0.4"
              stroke={pal.accent}
              strokeWidth="1.8"
            />
            <circle cx="60" cy="32" r="9" fill="#052e16" stroke="#ecfccb" strokeWidth="2" />
            <circle cx="60" cy="32" r="4" fill="#bef264" />
          </g>
        )

      // --- Neutral Tactical (3) ---
      case 'holo_mirror':
        return (
          <g>
            <rect
              x="28"
              y="14"
              width="28"
              height="38"
              rx="5"
              fill={primaryFill}
              fillOpacity="0.28"
              stroke={primaryFill}
              strokeWidth="1.8"
            />
            <rect
              x="64"
              y="14"
              width="28"
              height="38"
              rx="5"
              fill={accentFill}
              fillOpacity="0.32"
              stroke="#e0f2fe"
              strokeWidth="1.8"
            />
            <line
              x1="60"
              y1="8"
              x2="60"
              y2="56"
              stroke="#ffffff"
              strokeWidth="1.6"
              strokeDasharray="3 3"
            />
            <polygon points="42,25 48,33 42,41 36,33" fill="#d8b4fe" />
            <polygon points="78,25 84,33 78,41 72,33" fill="#7dd3fc" />
          </g>
        )
      case 'precision_seek':
        return (
          <g>
            <circle
              cx="56"
              cy="30"
              r="16"
              fill={primaryFill}
              fillOpacity="0.18"
              stroke={primaryFill}
              strokeWidth="2.2"
            />
            <line
              x1="68"
              y1="42"
              x2="86"
              y2="56"
              stroke={pal.accent}
              strokeWidth="4"
              strokeLinecap="round"
            />
            <polygon points="56,21 63,30 56,39 49,30" fill="#e9d5ff" />
            <path
              d="M30 16 H40 M30 22 H36 M80 16 H92"
              stroke="#7dd3fc"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </g>
        )
      case 'compute_overload':
        return (
          <g>
            <circle
              cx="60"
              cy="32"
              r="18"
              fill={primaryFill}
              fillOpacity="0.24"
              stroke="#fb7185"
              strokeWidth="2"
            />
            <path
              d="M63 10 L48 34 H59 L55 54 L73 28 H61 Z"
              fill="#fde047"
              stroke="#fb7185"
              strokeWidth="1.1"
            />
            <path
              d="M24 22 L38 26 M24 42 L38 38 M96 22 L82 26 M96 42 L82 38"
              stroke={primaryFill}
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </g>
        )

      // --- Status (2) ---
      case 'status_dazed':
        return (
          <g>
            <path
              d="M20 22 H96 M28 32 H102 M16 42 H88"
              stroke="#64748b"
              strokeWidth="2.5"
              strokeDasharray="10 4 4 4"
            />
            <path d="M46 14 L56 28 L44 34 L62 52 L54 34 L68 26 Z" fill="#94a3b8" opacity="0.78" />
            <rect x="68" y="16" width="16" height="8" fill="#fb7185" opacity="0.42" />
            <rect x="34" y="42" width="18" height="6" fill="#a855f7" opacity="0.38" />
          </g>
        )
      case 'status_burn':
        return (
          <g>
            <path
              d="M60 10 C74 22 80 34 74 48 C68 56 52 56 46 48 C40 36 46 24 60 10 Z"
              fill="#f97316"
              fillOpacity="0.72"
            />
            <path
              d="M60 22 C68 30 70 39 65 47 C61 51 57 51 54 47 C50 40 53 31 60 22 Z"
              fill="#fef08a"
            />
            <path
              d="M28 50 L44 36 M92 50 L76 36"
              stroke="#fb7185"
              strokeWidth="1.6"
              strokeDasharray="4 3"
            />
          </g>
        )
      default:
        return (
          <g>
            <polygon points="60,12 80,32 60,52 40,32" fill={primaryFill} />
          </g>
        )
    }
  }

  return (
    <svg
      className={className}
      viewBox="0 0 120 64"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`${uid}-bg`} cx="50%" cy="42%" r="72%">
          <stop offset="0%" stopColor={pal.bg0} />
          <stop offset="100%" stopColor={pal.bg1} />
        </radialGradient>
        <linearGradient id={`${uid}-pri`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={upgraded ? '#6ee7b7' : pal.p0} />
          <stop offset="100%" stopColor={pal.p1} />
        </linearGradient>
        <linearGradient id={`${uid}-acc`} x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor={pal.p1} />
          <stop offset="100%" stopColor={pal.accent} />
        </linearGradient>
        <radialGradient id={`${uid}-halo`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={upgraded ? '#34d399' : pal.glow} stopOpacity="0.34" />
          <stop offset="100%" stopColor={pal.glow} stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="120" height="64" fill={`url(#${uid}-bg)`} />
      {/* Precision circuit backdrop grid */}
      <g stroke={pal.glow} strokeOpacity="0.11" strokeWidth="0.8">
        <line x1="0" y1="16" x2="120" y2="16" />
        <line x1="0" y1="32" x2="120" y2="32" />
        <line x1="0" y1="48" x2="120" y2="48" />
        <line x1="30" y1="0" x2="30" y2="64" />
        <line x1="60" y1="0" x2="60" y2="64" />
        <line x1="90" y1="0" x2="90" y2="64" />
      </g>
      <circle cx="60" cy="32" r="34" fill={`url(#${uid}-halo)`} />

      {renderArtwork()}

      {/* Upgraded emerald corner star crest */}
      {upgraded && (
        <path
          d="M108 8 L110 12 L114 14 L110 16 L108 20 L106 16 L102 14 L106 12 Z"
          fill="#34d399"
          opacity="0.95"
        />
      )}
    </svg>
  )
}

// ==================== 2. Custom Relic Badges (All 18 Relics) ====================

const RELIC_RARITY_COLORS: Record<
  RelicRarity,
  { ring: string; glow: string; fill0: string; fill1: string }
> = {
  starter: { ring: '#94a3b8', glow: '#64748b', fill0: '#e2e8f0', fill1: '#475569' },
  common: { ring: '#cbd5e1', glow: '#94a3b8', fill0: '#f8fafc', fill1: '#64748b' },
  uncommon: { ring: '#38bdf8', glow: '#0ea5e9', fill0: '#bae6fd', fill1: '#0284c7' },
  rare: { ring: '#fbbf24', glow: '#f59e0b', fill0: '#fef08a', fill1: '#d97706' },
  boss: { ring: '#fb7185', glow: '#e11d48', fill0: '#fecdd3', fill1: '#be123c' },
}

export interface RelicBadgeArtProps {
  relicId: string
  rarity: RelicRarity
  size?: number
  className?: string
}

export const RelicBadgeArt: React.FC<RelicBadgeArtProps> = ({
  relicId,
  rarity,
  size = 18,
  className,
}) => {
  const uid = `rb-${cleanUid(useId())}`
  const rc = RELIC_RARITY_COLORS[rarity]
  const gFill = `url(#${uid}-g)`

  const renderGlyph = () => {
    switch (relicId) {
      case 'nano_reflow':
        return (
          <g>
            <path d="M16 7 C21 11 23 16 16 25 C9 16 11 11 16 7 Z" fill={gFill} />
            <path
              d="M16 12 V20 M12 16 H20"
              stroke="#0f172a"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </g>
        )
      case 'shuriken_chip':
        return (
          <path
            d="M16 5 L19 13 L27 16 L19 19 L16 27 L13 19 L5 16 L13 13 Z"
            fill={gFill}
            stroke="#0f172a"
            strokeWidth="0.8"
          />
        )
      case 'fan_shield':
        return (
          <g>
            <path d="M7 22 A11 11 0 0 1 25 22 L16 12 Z" fill={gFill} />
            <line x1="16" y1="12" x2="16" y2="23" stroke="#0f172a" strokeWidth="1.2" />
            <line x1="16" y1="12" x2="11" y2="22" stroke="#0f172a" strokeWidth="1" />
            <line x1="16" y1="12" x2="21" y2="22" stroke="#0f172a" strokeWidth="1" />
          </g>
        )
      case 'zero_anchor':
        return (
          <g fill="none" stroke={gFill} strokeWidth="2" strokeLinecap="round">
            <circle cx="16" cy="10" r="2.5" />
            <line x1="16" y1="13" x2="16" y2="24" />
            <path d="M9 19 C9 23 12 25 16 25 C20 25 23 23 23 19" />
            <line x1="11" y1="16" x2="21" y2="16" />
          </g>
        )
      case 'venom_funnel':
        return (
          <g>
            <path d="M8 8 H24 L18 17 V24 L14 22 V17 Z" fill={gFill} />
            <circle cx="16" cy="26.5" r="1.8" fill="#4ade80" />
          </g>
        )
      case 'capacitor_bank':
        return (
          <g>
            <rect x="9" y="8" width="5" height="16" rx="1.5" fill={gFill} />
            <rect x="18" y="8" width="5" height="16" rx="1.5" fill={gFill} />
            <path d="M14 14 H18 M14 18 H18" stroke="#38bdf8" strokeWidth="1.6" />
          </g>
        )
      case 'overclock_battery':
        return (
          <g>
            <rect
              x="9"
              y="9"
              width="14"
              height="16"
              rx="2"
              fill="none"
              stroke={gFill}
              strokeWidth="1.8"
            />
            <rect x="13" y="6" width="6" height="3" rx="1" fill={gFill} />
            <path d="M17 11 L13 17 H16 L15 23 L19 16 H16 Z" fill="#fde047" />
          </g>
        )
      case 'cryo_core':
        return (
          <g stroke={gFill} strokeWidth="1.8" strokeLinecap="round">
            <line x1="16" y1="6" x2="16" y2="26" />
            <line x1="7.5" y1="11" x2="24.5" y2="21" />
            <line x1="24.5" y1="11" x2="7.5" y2="21" />
            <circle cx="16" cy="16" r="3.5" fill="#e0f2fe" stroke="none" />
          </g>
        )
      case 'data_voucher':
        return (
          <g>
            <rect x="7" y="10" width="18" height="12" rx="2" fill={gFill} />
            <line x1="11" y1="14" x2="21" y2="14" stroke="#0f172a" strokeWidth="1.4" />
            <line x1="11" y1="18" x2="17" y2="18" stroke="#0f172a" strokeWidth="1.4" />
          </g>
        )
      case 'vampiric_siphon':
        return (
          <g>
            <path d="M16 6 L23 18 C23 22 20 25 16 25 C12 25 9 22 9 18 Z" fill="#f43f5e" />
            <path d="M16 10 L19 17 L16 20 L13 17 Z" fill="#ffe4e6" />
          </g>
        )
      case 'ember_core':
        return (
          <g>
            <circle
              cx="16"
              cy="16"
              r="8"
              fill={gFill}
              fillOpacity="0.3"
              stroke={gFill}
              strokeWidth="1.6"
            />
            <path d="M16 9 C20 13 21 17 16 23 C11 17 12 13 16 9 Z" fill="#fb923c" />
            <circle cx="16" cy="17" r="2.5" fill="#fef08a" />
          </g>
        )
      case 'titan_plating':
        return (
          <g>
            <polygon points="16,6 25,11 23,22 16,26 9,22 7,11" fill={gFill} />
            <polygon points="16,10 21,13 20,20 16,22 12,20 11,13" fill="#0f172a" />
            <circle cx="16" cy="16" r="2.2" fill="#fde047" />
          </g>
        )
      case 'bio_amplifier':
        return (
          <g>
            <circle cx="16" cy="11" r="4" fill="#4ade80" />
            <circle cx="11" cy="20" r="4" fill="#22c55e" />
            <circle cx="21" cy="20" r="4" fill="#22c55e" />
            <circle cx="16" cy="16.5" r="2.5" fill="#0f172a" />
          </g>
        )
      case 'neural_tuner':
        return (
          <g fill="none" stroke={gFill} strokeWidth="1.9" strokeLinecap="round">
            <path d="M11 8 V16 C11 19 13 21 16 21 C19 21 21 19 21 16 V8" />
            <line x1="16" y1="21" x2="16" y2="26" />
            <circle cx="16" cy="12" r="2" fill="#4ade80" stroke="none" />
          </g>
        )
      case 'lucky_chip':
        return (
          <g>
            <polygon points="16,6 25,16 16,26 7,16" fill={gFill} />
            <circle cx="16" cy="13" r="1.4" fill="#0f172a" />
            <circle cx="13" cy="18" r="1.4" fill="#0f172a" />
            <circle cx="19" cy="18" r="1.4" fill="#0f172a" />
          </g>
        )
      case 'holo_prism':
        return (
          <g>
            <polygon
              points="16,5 26,23 6,23"
              fill={gFill}
              fillOpacity="0.88"
              stroke="#ffffff"
              strokeWidth="1"
            />
            <polygon points="16,9 21,21 11,21" fill="#38bdf8" fillOpacity="0.65" />
          </g>
        )
      case 'quantum_pyramid':
        return (
          <g>
            <polygon points="16,5 26,22 16,26 6,22" fill={gFill} />
            <line x1="16" y1="5" x2="16" y2="26" stroke="#0f172a" strokeWidth="1.2" />
            <polygon points="16,12 20,16 16,20 12,16" fill="#fef08a" />
          </g>
        )
      case 'dual_coprocessor':
        return (
          <g>
            <rect x="7" y="9" width="8" height="14" rx="2" fill={gFill} />
            <rect x="17" y="9" width="8" height="14" rx="2" fill="#38bdf8" />
            <line x1="15" y1="13" x2="17" y2="13" stroke="#ffffff" strokeWidth="1.8" />
            <line x1="15" y1="19" x2="17" y2="19" stroke="#ffffff" strokeWidth="1.8" />
          </g>
        )
      default:
        return <circle cx="16" cy="16" r="7" fill={gFill} />
    }
  }

  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden="true">
      <defs>
        <radialGradient id={`${uid}-bg`} cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor={rc.glow} stopOpacity="0.32" />
          <stop offset="100%" stopColor="#0b0e17" stopOpacity="0.95" />
        </radialGradient>
        <linearGradient id={`${uid}-g`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={rc.fill0} />
          <stop offset="100%" stopColor={rc.fill1} />
        </linearGradient>
      </defs>
      <circle
        cx="16"
        cy="16"
        r="14.5"
        fill={`url(#${uid}-bg)`}
        stroke={rc.ring}
        strokeWidth="1.5"
      />
      {renderGlyph()}
    </svg>
  )
}

// ==================== 3. Player Operator Armored Portrait ====================

export interface PlayerOperatorArtProps {
  hasBlock: boolean
  isBuffed?: boolean
  className?: string
}

export const PlayerOperatorArt: React.FC<PlayerOperatorArtProps> = ({
  hasBlock,
  isBuffed = false,
  className,
}) => {
  const uid = `op-${cleanUid(useId())}`
  return (
    <svg viewBox="0 0 96 76" className={className} aria-hidden="true">
      <defs>
        <radialGradient id={`${uid}-aura`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={isBuffed ? '#a855f7' : '#38bdf8'} stopOpacity="0.34" />
          <stop offset="100%" stopColor="#090b12" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}-armor`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#334155" />
          <stop offset="50%" stopColor="#1e293b" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
        <linearGradient id={`${uid}-visor`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#a855f7" />
        </linearGradient>
      </defs>

      <circle cx="48" cy="40" r="34" fill={`url(#${uid}-aura)`} />
      {/* Floating cyber wings / holo projectors */}
      <path
        d="M18 30 L32 36 L26 48 L12 42 Z"
        fill="#0ea5e9"
        fillOpacity="0.24"
        stroke="#38bdf8"
        strokeWidth="1.1"
      />
      <path
        d="M78 30 L64 36 L70 48 L84 42 Z"
        fill="#a855f7"
        fillOpacity="0.24"
        stroke="#c084fc"
        strokeWidth="1.1"
      />

      {/* Armored shoulders & torso */}
      <path
        d="M24 68 L30 44 L48 38 L66 44 L72 68 Z"
        fill={`url(#${uid}-armor)`}
        stroke="#7dd3fc"
        strokeWidth="1.5"
      />
      {/* Chest reactor core */}
      <polygon points="48,46 54,53 48,60 42,53" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="1" />
      {/* Tactical helmet */}
      <polygon
        points="48,12 61,20 59,36 48,41 37,36 35,20"
        fill={`url(#${uid}-armor)`}
        stroke="#bae6fd"
        strokeWidth="1.6"
      />
      {/* Neon visor */}
      <polygon points="38,24 58,24 55,30 41,30" fill={`url(#${uid}-visor)`} />
      <line x1="41" y1="26.5" x2="55" y2="26.5" stroke="#ffffff" strokeWidth="1" opacity="0.85" />

      {/* Translucent Hexagonal Energy Shield Dome when Block > 0 */}
      {hasBlock && (
        <g>
          <polygon
            points="48,4 82,22 82,56 48,72 14,56 14,22"
            fill="rgba(56, 189, 248, 0.14)"
            stroke="#38bdf8"
            strokeWidth="1.8"
            strokeDasharray="6 3"
          />
          <polygon
            points="48,10 76,25 76,53 48,66 20,53 20,25"
            fill="none"
            stroke="#bae6fd"
            strokeOpacity="0.45"
            strokeWidth="1"
          />
        </g>
      )}
    </svg>
  )
}

// ==================== 4. Custom Layered Mech / Boss Enemy Sprites (All 20 Templates) ====================

export interface EnemySpriteArtProps {
  templateId: string
  isBoss: boolean
  isElite: boolean
  hasBlock: boolean
  isDead?: boolean
  className?: string
}

export const EnemySpriteArt: React.FC<EnemySpriteArtProps> = ({
  templateId,
  isBoss,
  isElite,
  hasBlock,
  isDead = false,
  className,
}) => {
  const uid = `en-${cleanUid(useId())}`
  const primary = isBoss ? '#f43f5e' : isElite ? '#c084fc' : '#fb7185'
  const secondary = isBoss ? '#fbbf24' : isElite ? '#fbbf24' : '#38bdf8'

  const renderMech = () => {
    switch (templateId) {
      // --- Act 1 ---
      case 'patrol_drone':
        return (
          <g>
            <ellipse
              cx="56"
              cy="40"
              rx="22"
              ry="14"
              fill={`url(#${uid}-hull)`}
              stroke={primary}
              strokeWidth="1.8"
            />
            <path
              d="M22 36 L34 40 L22 44 M90 36 L78 40 L90 44"
              stroke="#7dd3fc"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <circle cx="56" cy="40" r="7" fill="#0f172a" stroke="#fb7185" strokeWidth="1.6" />
            <circle cx="56" cy="40" r="3" fill="#ffe4e6" />
            <path d="M46 22 L56 26 L66 22" fill="none" stroke="#94a3b8" strokeWidth="1.6" />
          </g>
        )
      case 'shield_sentinel':
        return (
          <g>
            <path
              d="M32 22 L56 14 L80 22 V52 L56 68 L32 52 Z"
              fill={`url(#${uid}-hull)`}
              stroke="#38bdf8"
              strokeWidth="2"
            />
            <path
              d="M38 28 L56 22 L74 28 V48 L56 59 L38 48 Z"
              fill="#0c243c"
              stroke="#7dd3fc"
              strokeWidth="1.2"
            />
            <rect x="46" y="34" width="20" height="5" rx="2" fill="#f43f5e" />
          </g>
        )
      case 'charge_cannon':
        return (
          <g>
            <rect
              x="34"
              y="24"
              width="44"
              height="30"
              rx="6"
              fill={`url(#${uid}-hull)`}
              stroke="#fb923c"
              strokeWidth="1.8"
            />
            <rect
              x="16"
              y="33"
              width="26"
              height="12"
              rx="3"
              fill="#1e293b"
              stroke="#fbbf24"
              strokeWidth="1.6"
            />
            <circle cx="20" cy="39" r="4" fill="#fef08a" />
            <circle cx="62" cy="39" r="8" fill="#431407" stroke="#fb923c" strokeWidth="1.8" />
            <circle cx="62" cy="39" r="3.5" fill="#fde047" />
          </g>
        )
      case 'worm_crawler':
        return (
          <g>
            <path
              d="M24 54 Q40 24 56 40 T88 30"
              fill="none"
              stroke="#166534"
              strokeWidth="14"
              strokeLinecap="round"
            />
            <path
              d="M24 54 Q40 24 56 40 T88 30"
              fill="none"
              stroke="#4ade80"
              strokeWidth="4"
              strokeLinecap="round"
              strokeDasharray="6 6"
            />
            <circle cx="30" cy="48" r="7" fill="#052e16" stroke="#bef264" strokeWidth="1.6" />
            <circle cx="28" cy="47" r="2.2" fill="#bef264" />
          </g>
        )
      case 'toxin_wasp':
        return (
          <g>
            <ellipse
              cx="44"
              cy="24"
              rx="14"
              ry="7"
              fill="#4ade80"
              fillOpacity="0.28"
              stroke="#86efac"
              strokeWidth="1.2"
              transform="rotate(-24 44 24)"
            />
            <ellipse
              cx="68"
              cy="24"
              rx="14"
              ry="7"
              fill="#4ade80"
              fillOpacity="0.28"
              stroke="#86efac"
              strokeWidth="1.2"
              transform="rotate(24 68 24)"
            />
            <polygon
              points="56,22 68,38 56,64 44,38"
              fill={`url(#${uid}-hull)`}
              stroke="#bef264"
              strokeWidth="1.8"
            />
            <line x1="48" y1="42" x2="64" y2="42" stroke="#4ade80" strokeWidth="2.5" />
            <line x1="51" y1="50" x2="61" y2="50" stroke="#bef264" strokeWidth="2.2" />
          </g>
        )
      case 'hunter_mk2':
        return (
          <g>
            <polygon
              points="56,10 82,28 74,62 56,54 38,62 30,28"
              fill={`url(#${uid}-hull)`}
              stroke="#fbbf24"
              strokeWidth="2"
            />
            <path
              d="M24 22 L38 36 M88 22 L74 36"
              stroke="#f43f5e"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <polygon points="44,32 54,36 44,40" fill="#fb7185" />
            <polygon points="68,32 58,36 68,40" fill="#fb7185" />
            <polygon points="56,42 62,50 56,56 50,50" fill="#fde047" />
          </g>
        )
      case 'ironclad_core':
        return (
          <g>
            <polygon
              points="56,8 88,24 84,58 56,72 28,58 24,24"
              fill={`url(#${uid}-hull)`}
              stroke="#f43f5e"
              strokeWidth="2.4"
            />
            <polygon
              points="56,18 76,30 72,52 56,62 40,52 36,30"
              fill="#1f1020"
              stroke="#fbbf24"
              strokeWidth="1.6"
            />
            <circle cx="56" cy="40" r="10" fill="#e11d48" stroke="#fef08a" strokeWidth="1.8" />
            <circle cx="56" cy="40" r="4" fill="#ffffff" />
            <path
              d="M18 32 H28 M84 32 H94 M18 48 H28 M84 48 H94"
              stroke="#fbbf24"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </g>
        )

      // --- Act 2 ---
      case 'laser_turret':
        return (
          <g>
            <polygon
              points="40,62 72,62 66,34 46,34"
              fill={`url(#${uid}-hull)`}
              stroke="#38bdf8"
              strokeWidth="1.8"
            />
            <rect
              x="26"
              y="24"
              width="60"
              height="12"
              rx="4"
              fill="#1e293b"
              stroke="#fb7185"
              strokeWidth="1.6"
            />
            <circle cx="34" cy="30" r="3" fill="#fda4af" />
            <circle cx="78" cy="30" r="3" fill="#fda4af" />
            <circle cx="56" cy="30" r="4.5" fill="#38bdf8" />
          </g>
        )
      case 'matrix_mender':
        return (
          <g>
            <circle
              cx="56"
              cy="40"
              r="20"
              fill={`url(#${uid}-hull)`}
              stroke="#2dd4bf"
              strokeWidth="1.8"
            />
            <path
              d="M56 28 V52 M44 40 H68"
              stroke="#5eead4"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <circle
              cx="56"
              cy="40"
              r="28"
              fill="none"
              stroke="#2dd4bf"
              strokeOpacity="0.45"
              strokeWidth="1.2"
              strokeDasharray="6 4"
            />
          </g>
        )
      case 'jammer_unit':
        return (
          <g>
            <polygon
              points="56,12 76,58 36,58"
              fill={`url(#${uid}-hull)`}
              stroke="#c084fc"
              strokeWidth="2"
            />
            <path d="M32 24 A28 28 0 0 1 80 24" fill="none" stroke="#a855f7" strokeWidth="2" />
            <path d="M40 32 A18 18 0 0 1 72 32" fill="none" stroke="#e9d5ff" strokeWidth="1.6" />
            <circle cx="56" cy="42" r="6" fill="#c084fc" />
          </g>
        )
      case 'overclock_assassin':
        return (
          <g>
            <polygon
              points="56,14 78,42 56,64 34,42"
              fill={`url(#${uid}-hull)`}
              stroke="#f43f5e"
              strokeWidth="1.8"
            />
            <path
              d="M20 50 L44 26 M92 50 L68 26"
              stroke="#fde047"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <polygon points="46,38 66,38 56,45" fill="#fb7185" />
          </g>
        )
      case 'darknet_puppet':
        return (
          <g>
            <line
              x1="36"
              y1="10"
              x2="44"
              y2="32"
              stroke="#a855f7"
              strokeWidth="1.2"
              strokeDasharray="3 2"
            />
            <line
              x1="76"
              y1="10"
              x2="68"
              y2="32"
              stroke="#a855f7"
              strokeWidth="1.2"
              strokeDasharray="3 2"
            />
            <polygon
              points="56,22 72,38 64,62 48,62 40,38"
              fill={`url(#${uid}-hull)`}
              stroke="#c084fc"
              strokeWidth="1.8"
            />
            <circle cx="50" cy="38" r="2.8" fill="#e9d5ff" />
            <circle cx="62" cy="38" r="2.8" fill="#e9d5ff" />
          </g>
        )
      case 'executor_zero':
        return (
          <g>
            <polygon
              points="56,8 84,26 78,64 56,56 34,64 28,26"
              fill={`url(#${uid}-hull)`}
              stroke="#c084fc"
              strokeWidth="2.2"
            />
            <path
              d="M22 16 L46 44 M90 16 L66 44"
              stroke="#f43f5e"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <circle cx="56" cy="34" r="9" fill="#0f071a" stroke="#fbbf24" strokeWidth="2" />
            <circle cx="56" cy="34" r="3.5" fill="#f43f5e" />
          </g>
        )
      case 'firewall_arbiter':
        return (
          <g>
            <polygon
              points="56,6 90,26 90,54 56,74 22,54 22,26"
              fill={`url(#${uid}-hull)`}
              stroke="#f43f5e"
              strokeWidth="2.4"
            />
            <rect
              x="34"
              y="24"
              width="44"
              height="32"
              rx="4"
              fill="#140e24"
              stroke="#38bdf8"
              strokeWidth="1.8"
            />
            <path d="M40 34 H72 M40 42 H72 M40 50 H72" stroke="#fb7185" strokeWidth="2" />
            <circle cx="56" cy="40" r="7" fill="#fef08a" stroke="#e11d48" strokeWidth="2" />
          </g>
        )

      // --- Act 3 ---
      case 'void_reaper':
        return (
          <g>
            <path
              d="M22 20 Q56 4 90 20 L68 38 L56 66 L44 38 Z"
              fill={`url(#${uid}-hull)`}
              stroke="#a855f7"
              strokeWidth="2"
            />
            <path d="M26 24 Q56 14 86 24" fill="none" stroke="#f43f5e" strokeWidth="2.4" />
            <circle cx="56" cy="36" r="6" fill="#f43f5e" />
          </g>
        )
      case 'phase_guardian':
        return (
          <g>
            <polygon
              points="56,10 82,26 76,58 56,68 36,58 30,26"
              fill={`url(#${uid}-hull)`}
              stroke="#fbbf24"
              strokeWidth="2"
            />
            <polygon
              points="56,22 70,36 56,52 42,36"
              fill="#0c1d30"
              stroke="#38bdf8"
              strokeWidth="1.8"
            />
            <path
              d="M24 36 L34 32 M88 36 L78 32 M56 4 L56 14"
              stroke="#fbbf24"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </g>
        )
      case 'runaway_core':
        return (
          <g>
            <circle
              cx="56"
              cy="40"
              r="22"
              fill={`url(#${uid}-hull)`}
              stroke="#fb923c"
              strokeWidth="2.2"
              strokeDasharray="10 4"
            />
            <circle cx="56" cy="40" r="12" fill="#e11d48" stroke="#fef08a" strokeWidth="2" />
            <path
              d="M56 10 V22 M56 58 V70 M26 40 H38 M74 40 H86"
              stroke="#fde047"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </g>
        )
      case 'abyss_twin_alpha':
        return (
          <g>
            <polygon
              points="56,10 84,38 56,66 28,38"
              fill={`url(#${uid}-hull)`}
              stroke="#38bdf8"
              strokeWidth="2.2"
            />
            <polygon
              points="56,20 72,38 56,56 40,38"
              fill="#0c2640"
              stroke="#fbbf24"
              strokeWidth="1.6"
            />
            <text
              x="56"
              y="42"
              textAnchor="middle"
              fill="#e0f2fe"
              fontSize="13"
              fontWeight="800"
              fontFamily="monospace"
            >
              α
            </text>
          </g>
        )
      case 'abyss_twin_beta':
        return (
          <g>
            <polygon
              points="56,10 84,38 56,66 28,38"
              fill={`url(#${uid}-hull)`}
              stroke="#f43f5e"
              strokeWidth="2.2"
            />
            <polygon
              points="56,20 72,38 56,56 40,38"
              fill="#2e0c1a"
              stroke="#c084fc"
              strokeWidth="1.6"
            />
            <text
              x="56"
              y="42"
              textAnchor="middle"
              fill="#fecdd3"
              fontSize="13"
              fontWeight="800"
              fontFamily="monospace"
            >
              β
            </text>
          </g>
        )
      case 'singularity_nexus':
        return (
          <g>
            <ellipse
              cx="56"
              cy="40"
              rx="44"
              ry="15"
              fill="none"
              stroke="#c084fc"
              strokeWidth="2"
              transform="rotate(-16 56 40)"
            />
            <ellipse
              cx="56"
              cy="40"
              rx="44"
              ry="15"
              fill="none"
              stroke="#f43f5e"
              strokeWidth="2"
              transform="rotate(16 56 40)"
            />
            <polygon
              points="56,8 80,26 74,60 56,72 38,60 32,26"
              fill={`url(#${uid}-hull)`}
              stroke="#fbbf24"
              strokeWidth="2.4"
            />
            <circle cx="56" cy="40" r="12" fill="#090512" stroke="#f43f5e" strokeWidth="2.5" />
            <circle cx="56" cy="40" r="5.5" fill="#fef08a" />
          </g>
        )
      default:
        return (
          <polygon
            points="56,14 80,40 56,66 32,40"
            fill={`url(#${uid}-hull)`}
            stroke={primary}
            strokeWidth="2"
          />
        )
    }
  }

  return (
    <svg viewBox="0 0 112 80" className={className} aria-hidden="true">
      <defs>
        <radialGradient id={`${uid}-aura`} cx="50%" cy="50%" r="50%">
          <stop
            offset="0%"
            stopColor={primary}
            stopOpacity={isBoss ? '0.42' : isElite ? '0.32' : '0.2'}
          />
          <stop offset="100%" stopColor="#090b12" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}-hull`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={isBoss ? '#3b1024' : isElite ? '#2a1642' : '#1e2638'} />
          <stop offset="100%" stopColor="#0d111b" />
        </linearGradient>
      </defs>

      {!isDead && <circle cx="56" cy="40" r={isBoss ? 38 : 32} fill={`url(#${uid}-aura)`} />}

      {/* Elite Violet-Gold Intimidation Ring */}
      {isElite && !isDead && (
        <circle
          cx="56"
          cy="40"
          r="33"
          fill="none"
          stroke={secondary}
          strokeOpacity="0.55"
          strokeWidth="1.4"
          strokeDasharray="8 4"
        />
      )}

      {/* Boss Pulsing Core Halo */}
      {isBoss && !isDead && (
        <g>
          <circle
            cx="56"
            cy="40"
            r="36"
            fill="none"
            stroke="#f43f5e"
            strokeOpacity="0.6"
            strokeWidth="1.6"
            strokeDasharray="12 5"
          />
          <circle
            cx="56"
            cy="40"
            r="28"
            fill="none"
            stroke="#fbbf24"
            strokeOpacity="0.45"
            strokeWidth="1.2"
          />
        </g>
      )}

      {renderMech()}

      {/* Hexagonal Energy Shield Overlay when Enemy has Block */}
      {hasBlock && !isDead && (
        <polygon
          points="56,4 94,22 94,58 56,76 18,58 18,22"
          fill="rgba(56, 189, 248, 0.14)"
          stroke="#38bdf8"
          strokeWidth="1.8"
          strokeDasharray="6 3"
        />
      )}
    </svg>
  )
}

// ==================== 5. Semantic Intent Vector Icons ====================

export interface IntentVectorIconProps {
  kind: EnemyIntentKind
  lethal?: boolean
  size?: number
}

export const IntentVectorIcon: React.FC<IntentVectorIconProps> = ({
  kind,
  lethal = false,
  size = 15,
}) => {
  const stroke = lethal ? '#ffffff' : undefined
  switch (kind) {
    case 'attack':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
          <path
            d="M4 16 L15 4 M11 4 H16 V9 M6 12 L8 14"
            stroke={stroke ?? '#fb7185'}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </svg>
      )
    case 'multi_attack':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
          <path
            d="M3 15 L13 4 M7 17 L17 6 M10 4 H14 V8 M14 6 H17 V9"
            stroke={stroke ?? '#fda4af'}
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </svg>
      )
    case 'defend':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
          <path
            d="M10 2.5 L16.5 5.5 V10.5 C16.5 14.5 13.6 16.8 10 18 C6.4 16.8 3.5 14.5 3.5 10.5 V5.5 Z"
            fill="rgba(56,189,248,0.28)"
            stroke="#7dd3fc"
            strokeWidth="1.7"
          />
        </svg>
      )
    case 'buff':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
          <path
            d="M5 13 L10 7 L15 13 M5 17 L10 11 L15 17"
            stroke="#fde047"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </svg>
      )
    case 'debuff':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="7" r="2.8" fill="#c084fc" />
          <circle cx="6.5" cy="13.5" r="2.8" fill="#a855f7" />
          <circle cx="13.5" cy="13.5" r="2.8" fill="#a855f7" />
        </svg>
      )
    case 'mixed':
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
          <path
            d="M4 15 L12 5"
            stroke={stroke ?? '#fb7185'}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M13 8 L17 10 V13.5 C17 15.8 15.2 17 13 17.8 C10.8 17 9 15.8 9 13.5 V10 Z"
            fill="rgba(56,189,248,0.3)"
            stroke="#7dd3fc"
            strokeWidth="1.4"
          />
        </svg>
      )
  }
}

// ==================== 6. Custom 6-Type Map Node Dual-Tone Vector Emblems ====================

export interface MapNodeEmblemProps {
  type: MapNodeType
  size?: number
}

export const MapNodeEmblem: React.FC<MapNodeEmblemProps> = ({ type, size = 18 }) => {
  switch (type) {
    case 'combat':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M5 19 L18 6 M13 6 H18 V11"
            stroke="#fda4af"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <path
            d="M19 19 L6 6 M11 6 H6 V11"
            stroke="#f43f5e"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </svg>
      )
    case 'elite':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
          <polygon
            points="12,3 20,9 17,20 12,17 7,20 4,9"
            fill="rgba(251,191,36,0.22)"
            stroke="#fbbf24"
            strokeWidth="1.8"
          />
          <circle cx="9.2" cy="11" r="1.6" fill="#fef08a" />
          <circle cx="14.8" cy="11" r="1.6" fill="#fef08a" />
        </svg>
      )
    case 'shop':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
          <polygon
            points="12,3 21,12 12,21 3,12"
            fill="rgba(56,189,248,0.2)"
            stroke="#38bdf8"
            strokeWidth="1.8"
          />
          <circle cx="12" cy="12" r="3.2" fill="#fde047" />
        </svg>
      )
    case 'campfire':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 3 C16.5 8 18 12.5 16 17 C14.5 19.5 9.5 19.5 8 17 C6 12.5 7.5 8 12 3 Z"
            fill="rgba(74,222,128,0.28)"
            stroke="#4ade80"
            strokeWidth="1.8"
          />
          <path d="M12 9 C14 12 14.5 14.5 12 17 C9.5 14.5 10 12 12 9 Z" fill="#fef08a" />
        </svg>
      )
    case 'event':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 3 L14.5 9.5 L21 12 L14.5 14.5 L12 21 L9.5 14.5 L3 12 L9.5 9.5 Z"
            fill="rgba(192,132,252,0.3)"
            stroke="#c084fc"
            strokeWidth="1.6"
          />
          <circle cx="12" cy="12" r="2.2" fill="#f5d0fe" />
        </svg>
      )
    case 'boss':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
          <polygon
            points="12,2 21,7 21,17 12,22 3,17 3,7"
            fill="rgba(225,29,72,0.28)"
            stroke="#fb7185"
            strokeWidth="2"
          />
          <circle cx="12" cy="12" r="4.5" fill="#fbbf24" stroke="#ffe4e6" strokeWidth="1.2" />
        </svg>
      )
  }
}

export const CYBER_SPIRE_ART_COVERAGE = {
  cards: 36,
  collectibleCards: 34,
  statusCards: 2,
  relics: 18,
  enemies: 20,
  intentIcons: 6,
  mapNodeEmblems: 6,
} as const
