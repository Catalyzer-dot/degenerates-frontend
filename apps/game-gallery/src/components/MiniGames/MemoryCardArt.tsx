import React, { useId } from 'react'
import { getCardArtTheme } from './memoryCardTheme'

interface MemoryCardBackArtProps {
  className?: string
}

/**
 * Bespoke Arcane Violet obsidian lattice crest for face-down memory cards.
 */
const MemoryCardBackArt: React.FC<MemoryCardBackArtProps> = ({ className }) => {
  const uid = useId().replace(/:/g, '')
  const crystalGradId = `mc-back-crystal-${uid}`
  const glowGradId = `mc-back-glow-${uid}`
  const rimGradId = `mc-back-rim-${uid}`

  return (
    <svg
      viewBox="0 0 100 100"
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id={glowGradId} cx="50%" cy="50%" r="48%">
          <stop offset="0%" stopColor="#a78bfa" stopOpacity="0.34" />
          <stop offset="55%" stopColor="#7c3aed" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#4c1d95" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={crystalGradId} x1="20%" y1="15%" x2="80%" y2="85%">
          <stop offset="0%" stopColor="#ede9fe" />
          <stop offset="48%" stopColor="#a78bfa" />
          <stop offset="100%" stopColor="#6d28d9" />
        </linearGradient>
        <linearGradient id={rimGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ddd6fe" stopOpacity="0.45" />
          <stop offset="50%" stopColor="#8b5cf6" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#c4b5fd" stopOpacity="0.4" />
        </linearGradient>
      </defs>

      {/* Ambient violet aura */}
      <circle cx="50" cy="50" r="42" fill={`url(#${glowGradId})`} />

      {/* Outer arcane octagonal hairline frame */}
      <path
        d="M22 10H78L90 22V78L78 90H22L10 78V22L22 10Z"
        stroke={`url(#${rimGradId})`}
        strokeWidth="1.2"
      />

      {/* Subtle geometric lattice lines */}
      <path
        d="M50 14L86 50L50 86L14 50L50 14Z"
        stroke="#a78bfa"
        strokeOpacity="0.18"
        strokeWidth="1"
      />
      <path
        d="M50 24L76 50L50 76L24 50L50 24Z"
        stroke="#c4b5fd"
        strokeOpacity="0.24"
        strokeWidth="1"
      />

      {/* Four corner crystal studs */}
      <path d="M18 18L21 15L24 18L21 21Z" fill="#c4b5fd" fillOpacity="0.45" />
      <path d="M76 18L79 15L82 18L79 21Z" fill="#c4b5fd" fillOpacity="0.45" />
      <path d="M18 82L21 79L24 82L21 85Z" fill="#c4b5fd" fillOpacity="0.45" />
      <path d="M76 82L79 79L82 82L79 85Z" fill="#c4b5fd" fillOpacity="0.45" />

      {/* Cardinal filigree ticks */}
      <path
        d="M50 10V17M50 83V90M10 50H17M83 50H90"
        stroke="#c4b5fd"
        strokeOpacity="0.38"
        strokeWidth="1.2"
        strokeLinecap="round"
      />

      {/* Central four-point arcane crystal star */}
      <path
        d="M50 27L56.2 43.8L73 50L56.2 56.2L50 73L43.8 56.2L27 50L43.8 43.8L50 27Z"
        fill={`url(#${crystalGradId})`}
      />
      {/* Inner faceted specular diamond */}
      <path d="M50 38L55 50L50 62L45 50L50 38Z" fill="#f5f3ff" fillOpacity="0.48" />
      <circle cx="50" cy="50" r="2.6" fill="#ffffff" fillOpacity="0.92" />
    </svg>
  )
}

interface MemoryCardEmblemProps {
  symbol: string
  className?: string
}

function renderSymbolGlyph(symbol: string, mainId: string, subId: string, hi: string) {
  switch (symbol) {
    // 手柄 Gamepad
    case '🎮':
      return (
        <>
          <path
            d="M21 22H43C48.5 22 52.8 26.2 54.4 31.8L56.4 39.2C57.6 43.7 54.3 48 49.7 48C47.3 48 45.1 46.8 43.8 44.8L41.4 41H22.6L20.2 44.8C18.9 46.8 16.7 48 14.3 48C9.7 48 6.4 43.7 7.6 39.2L9.6 31.8C11.2 26.2 15.5 22 21 22Z"
            fill={`url(#${mainId})`}
            stroke={hi}
            strokeOpacity="0.42"
            strokeWidth="1.4"
          />
          {/* D-pad */}
          <path
            d="M20.5 28.5V36.5M16.5 32.5H24.5"
            stroke="#131122"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            d="M20.5 28.5V36.5M16.5 32.5H24.5"
            stroke={hi}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          {/* Action buttons */}
          <circle cx="44.5" cy="29.5" r="2.4" fill="#38bdf8" />
          <circle cx="48.5" cy="33.5" r="2.4" fill="#f472b6" />
          <circle cx="40.5" cy="33.5" r="2.4" fill="#fbbf24" />
          <circle cx="44.5" cy="37.5" r="2.4" fill="#34d399" />
          {/* Center micro ridge */}
          <rect x="29" y="31.5" width="6" height="2.4" rx="1.2" fill={`url(#${subId})`} />
        </>
      )

    // 靶心 Bullseye
    case '🎯':
      return (
        <>
          <circle
            cx="30"
            cy="34"
            r="20"
            fill={`url(#${mainId})`}
            stroke={hi}
            strokeOpacity="0.45"
            strokeWidth="1.4"
          />
          <circle cx="30" cy="34" r="14" fill="#141226" />
          <circle cx="30" cy="34" r="9.5" fill={`url(#${mainId})`} />
          <circle cx="30" cy="34" r="4.6" fill={hi} />
          {/* Precision dart */}
          <path d="M32 32L51 13" stroke={hi} strokeWidth="2.6" strokeLinecap="round" />
          <path d="M47 11L53 11L53 17L47 17Z" fill={`url(#${subId})`} />
          <path d="M44 14L49 9L55 9L50 14ZM50 14L55 14L55 20L50 15Z" fill="#fbbf24" />
          <circle cx="30" cy="34" r="2.1" fill="#e11d48" />
        </>
      )

    // 骰子 Isometric Crystal Die
    case '🎲':
      return (
        <>
          {/* Top face */}
          <path
            d="M32 10L53 21.5L32 33L11 21.5L32 10Z"
            fill={`url(#${mainId})`}
            stroke={hi}
            strokeOpacity="0.55"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          {/* Left face */}
          <path
            d="M11 21.5L32 33V54.5L11 43V21.5Z"
            fill={`url(#${subId})`}
            stroke={hi}
            strokeOpacity="0.35"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          {/* Right face */}
          <path
            d="M53 21.5L32 33V54.5L53 43V21.5Z"
            fill="#0c4a6e"
            fillOpacity="0.9"
            stroke={hi}
            strokeOpacity="0.35"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          {/* Top pip (1) */}
          <ellipse cx="32" cy="21.5" rx="3.3" ry="2.2" fill="#0f172a" />
          <ellipse cx="32" cy="21.2" rx="1.8" ry="1.1" fill={hi} />
          {/* Left pips (2) */}
          <circle cx="17.5" cy="31.5" r="2.2" fill={hi} />
          <circle cx="25.5" cy="43.5" r="2.2" fill={hi} />
          {/* Right pips (3) */}
          <circle cx="46.5" cy="31" r="2" fill="#7dd3fc" />
          <circle cx="42.5" cy="37.5" r="2" fill="#7dd3fc" />
          <circle cx="38.5" cy="44" r="2" fill="#7dd3fc" />
        </>
      )

    // 吉他 Electric Guitar
    case '🎸':
      return (
        <>
          {/* Guitar neck & headstock */}
          <path d="M36 28L51 13" stroke="#fed7aa" strokeWidth="4.2" strokeLinecap="round" />
          <path
            d="M48.5 10.5L55 9.5L54 16L49 15.5Z"
            fill={`url(#${mainId})`}
            stroke={hi}
            strokeOpacity="0.5"
            strokeWidth="1.1"
          />
          {/* Sculpted guitar body */}
          <path
            d="M28.5 23.5C32.5 22.5 36.2 25.5 39 28.5C41.8 31.5 42.6 35.8 39.2 39.2C36.6 41.8 34.4 42.6 33.4 45.6C32.3 49 29.6 52.8 25.2 53.6C19.8 54.6 13.5 50.4 11.4 45C9.3 39.6 11.8 33.6 16.4 31.6C19.6 30.2 21.8 30.6 24.1 28.2C25.9 26.3 26.2 24.1 28.5 23.5Z"
            fill={`url(#${mainId})`}
            stroke={hi}
            strokeOpacity="0.45"
            strokeWidth="1.4"
          />
          {/* Soundhole / pickup detail */}
          <circle
            cx="23.5"
            cy="41.5"
            r="5.2"
            fill="#181226"
            stroke={hi}
            strokeOpacity="0.6"
            strokeWidth="1.3"
          />
          <path d="M27.5 37.5L32.5 32.5" stroke={hi} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M17.5 45.5L21 49" stroke="#181226" strokeWidth="2.5" strokeLinecap="round" />
        </>
      )

    // 调色板 Artist Palette
    case '🎨':
      return (
        <>
          <path
            d="M32 12C19.8 12 10 21.2 10 32.5C10 43.8 19.6 52 31.5 52C35.8 52 38.4 49.4 38.4 46.2C38.4 44.3 37.3 42.9 37.3 41.4C37.3 39.4 39.1 37.8 41.5 37.8H46.5C51.2 37.8 54.5 34.5 54.5 30C54.5 20 44.4 12 32 12Z"
            fill={`url(#${mainId})`}
            stroke={hi}
            strokeOpacity="0.48"
            strokeWidth="1.4"
          />
          {/* Thumb cutout */}
          <circle
            cx="44"
            cy="30"
            r="3.8"
            fill="#121022"
            stroke={hi}
            strokeOpacity="0.32"
            strokeWidth="1"
          />
          {/* Luminous jewel paint dots */}
          <circle cx="21" cy="27" r="3.4" fill="#fb7185" />
          <circle cx="29" cy="19.5" r="3.4" fill="#fbbf24" />
          <circle cx="39.5" cy="20.5" r="3.2" fill="#c084fc" />
          <circle cx="20.5" cy="37.5" r="3.4" fill="#38bdf8" />
          <circle cx="29.5" cy="44" r="3.1" fill="#f472b6" />
        </>
      )

    // 面具 Theatrical Masks
    case '🎭':
      return (
        <>
          {/* Back mysterious mask */}
          <path
            d="M31 19C39.5 19 49.5 22.5 53 26.5V36C53 45.2 46 52.5 37.5 53.5C34.5 53.8 32 52.8 30 51.4"
            fill={`url(#${subId})`}
            stroke={hi}
            strokeOpacity="0.35"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <path
            d="M37 32.5C38.8 31 41.2 31 43 32.5M45 32.5C46.5 31.3 48.3 31.3 49.5 32.5"
            stroke={hi}
            strokeOpacity="0.7"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M39 43.5C41.2 41.4 44.4 41.4 46.5 43.5"
            stroke={hi}
            strokeOpacity="0.7"
            strokeWidth="1.8"
            strokeLinecap="round"
          />

          {/* Foreground joyous mask */}
          <path
            d="M11 19.5C15.5 15.2 28.5 15.2 35 19.5V30.5C35 40.2 29.8 48 23 48C16.2 48 11 40.2 11 30.5V19.5Z"
            fill={`url(#${mainId})`}
            stroke={hi}
            strokeOpacity="0.52"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          {/* Eyes & smile */}
          <path
            d="M16.2 28.5C17.4 26.5 19.8 26.5 21 28.5M25 28.5C26.2 26.5 28.6 26.5 29.8 28.5"
            stroke="#1a0d26"
            strokeWidth="2.3"
            strokeLinecap="round"
          />
          <path d="M17.5 35.8C19.5 39.2 26.5 39.2 28.5 35.8Z" fill="#1a0d26" />
        </>
      )

    // 马戏团 Grand-top Circus Tent
    case '🎪':
      return (
        <>
          {/* Apex pennant flag */}
          <path d="M32 10V18" stroke={hi} strokeWidth="2" strokeLinecap="round" />
          <path d="M32 10.5L42 13.5L32 16.5Z" fill="#fbbf24" />
          {/* Striped dome canopy */}
          <path
            d="M32 17L52 33H12L32 17Z"
            fill={`url(#${mainId})`}
            stroke={hi}
            strokeOpacity="0.48"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <path d="M32 17L24 33H40L32 17Z" fill={hi} fillOpacity="0.24" />
          {/* Tent body */}
          <path
            d="M15 33H49L52 52H12L15 33Z"
            fill={`url(#${subId})`}
            stroke={hi}
            strokeOpacity="0.38"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          {/* Scalloped trim */}
          <path
            d="M12 33C15 36.5 19 36.5 22 33C25 36.5 29 36.5 32 33C35 36.5 39 36.5 42 33C45 36.5 49 36.5 52 33"
            stroke={hi}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Arched glowing stage entrance */}
          <path
            d="M25.5 52V42C25.5 38.4 28.4 35.5 32 35.5C35.6 35.5 38.5 38.4 38.5 42V52H25.5Z"
            fill="#151024"
            stroke="#fef08a"
            strokeOpacity="0.7"
            strokeWidth="1.3"
          />
        </>
      )

    // 场记板 Clapperboard
    case '🎬':
      return (
        <>
          {/* Hinged clapper top bar */}
          <g transform="rotate(-11 14 25)">
            <rect
              x="12"
              y="16"
              width="40"
              height="8.5"
              rx="2.4"
              fill={`url(#${mainId})`}
              stroke={hi}
              strokeOpacity="0.5"
              strokeWidth="1.2"
            />
            <path
              d="M20 16L16.5 24.5H21.5L25 16H20ZM30.5 16L27 24.5H32L35.5 16H30.5ZM41 16L37.5 24.5H42.5L46 16H41Z"
              fill="#1e1b4b"
              fillOpacity="0.82"
            />
          </g>
          {/* Slate body */}
          <rect
            x="12"
            y="26"
            width="40"
            height="26"
            rx="4"
            fill={`url(#${subId})`}
            stroke={hi}
            strokeOpacity="0.45"
            strokeWidth="1.3"
          />
          {/* Top divider & play triangle */}
          <path d="M12 32.5H52" stroke={hi} strokeOpacity="0.38" strokeWidth="1.2" />
          <path d="M28 37L39 42.5L28 48V37Z" fill={hi} />
        </>
      )

    // 火箭 Starship Rocket
    case '🚀':
      return (
        <>
          {/* Exhaust plasma flame */}
          <path d="M19 45C15 46.5 12 50 11.5 53.5C15 53 18.5 50 20 46Z" fill="#fbbf24" />
          <path
            d="M22.5 42.5C17.5 44 14 48.5 13.5 52C17 51.5 21.5 48 23 43Z"
            fill="#f43f5e"
            fillOpacity="0.85"
          />
          {/* Swept fins */}
          <path
            d="M25 28L14 31L18 39L26 36Z"
            fill={`url(#${subId})`}
            stroke={hi}
            strokeOpacity="0.4"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M36 39L33 50L25 46L28 38Z"
            fill={`url(#${subId})`}
            stroke={hi}
            strokeOpacity="0.4"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          {/* Fuselage */}
          <path
            d="M52 12C43 13 33.5 17.5 27.5 24L20 35.5L28.5 44L40 36.5C46.5 30.5 51 21 52 12Z"
            fill={`url(#${mainId})`}
            stroke={hi}
            strokeOpacity="0.55"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          {/* Porthole window */}
          <circle cx="37.5" cy="26.5" r="4.8" fill="#131122" stroke={hi} strokeWidth="1.8" />
          <circle cx="38.8" cy="25.2" r="1.6" fill="#7dd3fc" />
        </>
      )

    // 奖杯 Radiant Trophy
    case '🏆':
      return (
        <>
          {/* Left & right sweeping handles */}
          <path
            d="M20 19H14C13.5 26 16.5 31.5 22.5 32.5M44 19H50C50.5 26 47.5 31.5 41.5 32.5"
            stroke={`url(#${mainId})`}
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Chalice cup */}
          <path
            d="M19 14H45V25C45 32.5 39.4 38.5 32 38.5C24.6 38.5 19 32.5 19 25V14Z"
            fill={`url(#${mainId})`}
            stroke={hi}
            strokeOpacity="0.58"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          {/* Stem & tiered pedestal */}
          <path d="M29 38.5H35V45.5H29V38.5Z" fill={`url(#${subId})`} />
          <rect
            x="21.5"
            y="45.5"
            width="21"
            height="5.5"
            rx="2.4"
            fill={`url(#${mainId})`}
            stroke={hi}
            strokeOpacity="0.45"
            strokeWidth="1.2"
          />
          {/* Embossed star crest */}
          <path
            d="M32 19.5L33.7 23.2L37.8 23.6L34.7 26.3L35.6 30.2L32 28.1L28.4 30.2L29.3 26.3L26.2 23.6L30.3 23.2L32 19.5Z"
            fill="#451a03"
            fillOpacity="0.72"
          />
        </>
      )

    // Fallback Arcane Crystal
    default:
      return (
        <>
          <path
            d="M32 10L41 25L54 32L41 39L32 54L23 39L10 32L23 25L32 10Z"
            fill={`url(#${mainId})`}
            stroke={hi}
            strokeOpacity="0.55"
            strokeWidth="1.4"
          />
          <circle cx="32" cy="32" r="5" fill={hi} />
        </>
      )
  }
}

/**
 * Custom dual-tone gradient vector SVG emblem for face-up memory cards.
 * Uses unique per-instance gradient IDs to prevent SVG defs collisions across pairs.
 */
const MemoryCardEmblem: React.FC<MemoryCardEmblemProps> = ({ symbol, className }) => {
  const uid = useId().replace(/:/g, '')
  const theme = getCardArtTheme(symbol)
  const mainGradId = `mc-emblem-main-${uid}`
  const subGradId = `mc-emblem-sub-${uid}`
  const auraGradId = `mc-emblem-aura-${uid}`

  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id={auraGradId} cx="50%" cy="50%" r="48%">
          <stop offset="0%" stopColor={theme.primary} stopOpacity="0.34" />
          <stop offset="60%" stopColor={theme.secondary} stopOpacity="0.12" />
          <stop offset="100%" stopColor={theme.secondary} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={mainGradId} x1="12%" y1="10%" x2="88%" y2="90%">
          <stop offset="0%" stopColor={theme.highlight} />
          <stop offset="32%" stopColor={theme.primary} />
          <stop offset="100%" stopColor={theme.secondary} />
        </linearGradient>
        <linearGradient id={subGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={theme.primary} stopOpacity="0.72" />
          <stop offset="100%" stopColor={theme.secondary} stopOpacity="0.95" />
        </linearGradient>
      </defs>

      {/* Soft radial backlight halo */}
      <circle cx="32" cy="32" r="29" fill={`url(#${auraGradId})`} />

      {renderSymbolGlyph(symbol, mainGradId, subGradId, theme.highlight)}
    </svg>
  )
}

interface VictoryStarIconProps {
  filled: boolean
  className?: string
}

/**
 * Custom golden gradient star icon for victory settlement & star slots.
 */
const VictoryStarIcon: React.FC<VictoryStarIconProps> = ({ filled, className }) => {
  const uid = useId().replace(/:/g, '')
  const starGradId = `mc-star-grad-${uid}`

  return (
    <svg
      viewBox="0 0 36 36"
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      {filled && (
        <defs>
          <linearGradient id={starGradId} x1="20%" y1="8%" x2="80%" y2="92%">
            <stop offset="0%" stopColor="#fef9c3" />
            <stop offset="45%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#d97706" />
          </linearGradient>
        </defs>
      )}
      <path
        d="M18 3.2L22.3 12L32 13.4L25 20.2L26.7 29.8L18 25.3L9.3 29.8L11 20.2L4 13.4L13.7 12L18 3.2Z"
        fill={filled ? `url(#${starGradId})` : 'rgba(148, 163, 184, 0.14)'}
        stroke={filled ? '#fef08a' : 'rgba(167, 139, 250, 0.25)'}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export { MemoryCardBackArt, MemoryCardEmblem, VictoryStarIcon }
