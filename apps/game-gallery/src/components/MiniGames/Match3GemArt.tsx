import React from 'react'
import { MATCH3_GEM_VISUALS, getMatch3GemVisual, type Match3GemVisual } from './match3GemData'

function gradId(prefix: string, type: string): string {
  return `${prefix}-gem-${type}`
}

function sheenId(prefix: string): string {
  return `${prefix}-gem-sheen`
}

/**
 * Shared SVG <defs> mounted once per Match3 board so all 80 tiles reuse
 * unique component-scoped gradients without duplicate DOM IDs.
 */
export const Match3GemDefs: React.FC<{ idPrefix: string }> = React.memo(({ idPrefix }) => (
  <svg
    width="0"
    height="0"
    aria-hidden="true"
    focusable="false"
    style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', pointerEvents: 'none' }}
  >
    <defs>
      {MATCH3_GEM_VISUALS.map((gem) => (
        <linearGradient
          key={gem.type}
          id={gradId(idPrefix, gem.type)}
          x1="16%"
          y1="8%"
          x2="86%"
          y2="94%"
        >
          <stop offset="0%" stopColor={gem.light} />
          <stop offset="48%" stopColor={gem.mid} />
          <stop offset="100%" stopColor={gem.dark} />
        </linearGradient>
      ))}
      <linearGradient id={gradId(idPrefix, 'default')} x1="16%" y1="8%" x2="86%" y2="94%">
        <stop offset="0%" stopColor="#fbcfe8" />
        <stop offset="50%" stopColor="#ec4899" />
        <stop offset="100%" stopColor="#831843" />
      </linearGradient>
      <linearGradient id={sheenId(idPrefix)} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#ffffff" stopOpacity="0.82" />
        <stop offset="55%" stopColor="#ffffff" stopOpacity="0.16" />
        <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
      </linearGradient>
    </defs>
  </svg>
))

Match3GemDefs.displayName = 'Match3GemDefs'

function renderGemShape(gem: Match3GemVisual, fillUrl: string, sheenUrl: string) {
  switch (gem.shape) {
    case 'teardrop':
      return (
        <>
          <path
            d="M18 3.2 C21.8 9.6 29.4 16.4 29.4 22.4 C29.4 28.8 24.3 33 18 33 C11.7 33 6.6 28.8 6.6 22.4 C6.6 16.4 14.2 9.6 18 3.2 Z"
            fill={fillUrl}
            stroke={gem.rim}
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          <polygon points="18,9.5 24.4,21.5 18,28.5 11.6,21.5" fill={sheenUrl} opacity="0.58" />
          <path
            d="M18 4.4 L18 28.5 M11.6 21.5 L6.9 22.4 M24.4 21.5 L29.1 22.4"
            stroke={gem.facet}
            strokeWidth="0.9"
            strokeOpacity="0.45"
          />
          <ellipse
            cx="14.5"
            cy="17.5"
            rx="1.9"
            ry="3.6"
            transform="rotate(-18 14.5 17.5)"
            fill="#ffffff"
            opacity="0.72"
          />
        </>
      )

    case 'star4':
      return (
        <>
          <polygon
            points="18,2.8 22.8,13.2 33.2,18 22.8,22.8 18,33.2 13.2,22.8 2.8,18 13.2,13.2"
            fill={fillUrl}
            stroke={gem.rim}
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          <polygon points="18,2.8 22.8,13.2 18,18 13.2,13.2" fill={sheenUrl} opacity="0.7" />
          <polygon points="2.8,18 13.2,13.2 18,18 13.2,22.8" fill={gem.facet} opacity="0.28" />
          <polygon
            points="18,12.8 23.2,18 18,23.2 12.8,18"
            fill={gem.facet}
            fillOpacity="0.48"
            stroke="#ffffff"
            strokeWidth="0.85"
            strokeOpacity="0.75"
          />
          <circle cx="18" cy="18" r="2.1" fill="#ffffff" opacity="0.9" />
        </>
      )

    case 'medallion':
      return (
        <>
          <circle cx="18" cy="18" r="13.6" fill={fillUrl} stroke={gem.rim} strokeWidth="1.45" />
          <circle
            cx="18"
            cy="18"
            r="9.8"
            fill="none"
            stroke={gem.facet}
            strokeWidth="1"
            strokeOpacity="0.55"
          />
          <polygon
            points="18,8.8 24.5,11.5 27.2,18 24.5,24.5 18,27.2 11.5,24.5 8.8,18 11.5,11.5"
            fill={sheenUrl}
            opacity="0.62"
          />
          <circle
            cx="18"
            cy="18"
            r="4.6"
            fill={gem.facet}
            fillOpacity="0.42"
            stroke="#ffffff"
            strokeWidth="0.9"
            strokeOpacity="0.7"
          />
          <path
            d="M10.5 11.5 A10 10 0 0 1 21 8.6"
            fill="none"
            stroke="#ffffff"
            strokeWidth="1.8"
            strokeLinecap="round"
            opacity="0.78"
          />
        </>
      )

    case 'diamond':
      return (
        <>
          <polygon
            points="18,2.8 30.2,18 18,33.2 5.8,18"
            fill={fillUrl}
            stroke={gem.rim}
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          <polygon points="18,2.8 30.2,18 18,18" fill="#000000" opacity="0.16" />
          <polygon points="18,2.8 5.8,18 18,18" fill={sheenUrl} opacity="0.68" />
          <polygon
            points="18,9.8 24.2,18 18,26.2 11.8,18"
            fill={gem.facet}
            fillOpacity="0.4"
            stroke="#ffffff"
            strokeWidth="0.95"
            strokeOpacity="0.7"
          />
          <path
            d="M18 2.8 L18 9.8 M18 26.2 L18 33.2 M5.8 18 L11.8 18 M24.2 18 L30.2 18"
            stroke={gem.facet}
            strokeWidth="0.85"
            strokeOpacity="0.45"
          />
          <circle cx="15.4" cy="13.5" r="1.7" fill="#ffffff" opacity="0.85" />
        </>
      )

    case 'heart':
      return (
        <>
          <path
            d="M18 32 L6.8 21 C3.4 17.6 3.4 12 6.8 8.7 C9.9 5.7 14.9 6.2 18 9.9 C21.1 6.2 26.1 5.7 29.2 8.7 C32.6 12 32.6 17.6 29.2 21 Z"
            fill={fillUrl}
            stroke={gem.rim}
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          <path d="M18 10.6 L11.8 17.6 L18 27.6 L24.2 17.6 Z" fill={sheenUrl} opacity="0.58" />
          <path
            d="M18 10.6 L18 31.2 M6.8 17.2 L11.8 17.6 M29.2 17.2 L24.2 17.6"
            stroke={gem.facet}
            strokeWidth="0.85"
            strokeOpacity="0.42"
          />
          <ellipse
            cx="11.6"
            cy="12.4"
            rx="2.6"
            ry="1.5"
            transform="rotate(-32 11.6 12.4)"
            fill="#ffffff"
            opacity="0.82"
          />
        </>
      )

    case 'triangle':
      return (
        <>
          <polygon
            points="4.2,7.2 31.8,7.2 18,32.4"
            fill={fillUrl}
            stroke={gem.rim}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <polygon points="4.2,7.2 31.8,7.2 18,16.5" fill={sheenUrl} opacity="0.62" />
          <polygon
            points="11.2,11.6 24.8,11.6 18,24"
            fill={gem.facet}
            fillOpacity="0.34"
            stroke="#ffffff"
            strokeWidth="0.95"
            strokeOpacity="0.68"
          />
          <path
            d="M4.2 7.2 L11.2 11.6 M31.8 7.2 L24.8 11.6 M18 24 L18 32.4"
            stroke={gem.facet}
            strokeWidth="0.85"
            strokeOpacity="0.48"
          />
          <line
            x1="11.5"
            y1="9.6"
            x2="21.5"
            y2="9.6"
            stroke="#ffffff"
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.78"
          />
        </>
      )

    case 'hexagon':
      return (
        <>
          <polygon
            points="18,3.4 30.8,10.7 30.8,25.3 18,32.6 5.2,25.3 5.2,10.7"
            fill={fillUrl}
            stroke={gem.rim}
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          <polygon points="18,3.4 30.8,10.7 18,18 5.2,10.7" fill={sheenUrl} opacity="0.58" />
          <polygon
            points="18,9.6 25.4,13.8 25.4,22.2 18,26.4 10.6,22.2 10.6,13.8"
            fill={gem.facet}
            fillOpacity="0.35"
            stroke="#ffffff"
            strokeWidth="0.95"
            strokeOpacity="0.7"
          />
          <path
            d="M18 3.4 L18 9.6 M30.8 10.7 L25.4 13.8 M30.8 25.3 L25.4 22.2 M18 32.6 L18 26.4 M5.2 25.3 L10.6 22.2 M5.2 10.7 L10.6 13.8"
            stroke={gem.facet}
            strokeWidth="0.85"
            strokeOpacity="0.45"
          />
          <circle cx="14.2" cy="13.6" r="1.8" fill="#ffffff" opacity="0.84" />
        </>
      )

    case 'octagon':
      return (
        <>
          <polygon
            points="11.2,4.4 24.8,4.4 31.6,11.2 31.6,24.8 24.8,31.6 11.2,31.6 4.4,24.8 4.4,11.2"
            fill={fillUrl}
            stroke={gem.rim}
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          <polygon
            points="12.4,9.6 23.6,9.6 26.4,12.4 26.4,23.6 23.6,26.4 12.4,26.4 9.6,23.6 9.6,12.4"
            fill={sheenUrl}
            opacity="0.55"
            stroke="#ffffff"
            strokeWidth="0.95"
            strokeOpacity="0.68"
          />
          <rect
            x="13.4"
            y="13.4"
            width="9.2"
            height="9.2"
            rx="1.2"
            fill={gem.facet}
            fillOpacity="0.34"
            stroke={gem.facet}
            strokeWidth="0.8"
            strokeOpacity="0.6"
          />
          <path
            d="M11.2 4.4 L12.4 9.6 M24.8 4.4 L23.6 9.6 M31.6 11.2 L26.4 12.4 M31.6 24.8 L26.4 23.6 M24.8 31.6 L23.6 26.4 M11.2 31.6 L12.4 26.4 M4.4 24.8 L9.6 23.6 M4.4 11.2 L9.6 12.4"
            stroke={gem.facet}
            strokeWidth="0.8"
            strokeOpacity="0.4"
          />
          <line
            x1="12.5"
            y1="7.2"
            x2="22.5"
            y2="7.2"
            stroke="#ffffff"
            strokeWidth="1.4"
            strokeLinecap="round"
            opacity="0.78"
          />
        </>
      )

    case 'crescent':
      return (
        <>
          <path
            d="M24.6 4.6 C15.6 4.2 7.8 10.4 6.8 19.2 C5.8 27.2 12.2 33.4 20.6 32.8 C25.4 32.5 29.2 29.8 31.4 26.2 C25.6 28 19.4 25.2 17.6 19.4 C15.8 13.7 18.7 7.6 24.6 4.6 Z"
            fill={fillUrl}
            stroke={gem.rim}
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          <path
            d="M19.8 7.6 C13.2 9.4 9.6 15.8 11.4 22.4 C12.4 26 15.1 28.6 18.6 29.8"
            fill="none"
            stroke={gem.facet}
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.65"
          />
          <polygon
            points="25.8,10.5 27,13.6 30.1,14.8 27,16 25.8,19.1 24.6,16 21.5,14.8 24.6,13.6"
            fill={gem.facet}
            opacity="0.9"
          />
        </>
      )

    case 'cross':
      return (
        <>
          <polygon
            points="13.2,3.8 22.8,3.8 22.8,13.2 32.2,13.2 32.2,22.8 22.8,22.8 22.8,32.2 13.2,32.2 13.2,22.8 3.8,22.8 3.8,13.2 13.2,13.2"
            fill={fillUrl}
            stroke={gem.rim}
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          <polygon
            points="13.2,3.8 22.8,3.8 22.8,13.2 18,18 13.2,13.2"
            fill={sheenUrl}
            opacity="0.62"
          />
          <polygon
            points="18,11.6 24.4,18 18,24.4 11.6,18"
            fill={gem.facet}
            fillOpacity="0.48"
            stroke="#ffffff"
            strokeWidth="0.95"
            strokeOpacity="0.78"
          />
          <circle cx="18" cy="18" r="2.2" fill="#ffffff" opacity="0.88" />
        </>
      )

    case 'crown':
      return (
        <>
          <polygon
            points="5.4,28.8 3.8,11.2 12,17.4 18,5.8 24,17.4 32.2,11.2 30.6,28.8"
            fill={fillUrl}
            stroke={gem.rim}
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          <polygon points="12,17.4 18,5.8 24,17.4 18,23.6" fill={sheenUrl} opacity="0.65" />
          <line
            x1="6.4"
            y1="24.2"
            x2="29.6"
            y2="24.2"
            stroke={gem.facet}
            strokeWidth="1.35"
            strokeOpacity="0.72"
          />
          <circle cx="18" cy="19.6" r="2.3" fill="#ffffff" opacity="0.88" />
          <circle cx="10.4" cy="21" r="1.4" fill={gem.facet} opacity="0.75" />
          <circle cx="25.6" cy="21" r="1.4" fill={gem.facet} opacity="0.75" />
        </>
      )

    case 'pentagon':
      return (
        <>
          <polygon
            points="18,3.6 32,13.8 26.6,30.6 9.4,30.6 4,13.8"
            fill={fillUrl}
            stroke={gem.rim}
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          <polygon points="18,3.6 32,13.8 18,18 4,13.8" fill={sheenUrl} opacity="0.58" />
          <polygon
            points="18,10 25.8,15.6 22.8,24.8 13.2,24.8 10.2,15.6"
            fill={gem.facet}
            fillOpacity="0.38"
            stroke="#ffffff"
            strokeWidth="0.95"
            strokeOpacity="0.7"
          />
          <path
            d="M18 3.6 L18 10 M32 13.8 L25.8 15.6 M26.6 30.6 L22.8 24.8 M9.4 30.6 L13.2 24.8 M4 13.8 L10.2 15.6"
            stroke={gem.facet}
            strokeWidth="0.85"
            strokeOpacity="0.45"
          />
          <circle cx="15.2" cy="13.8" r="1.7" fill="#ffffff" opacity="0.85" />
        </>
      )

    case 'hourglass':
      return (
        <>
          <polygon
            points="6.2,4.8 29.8,4.8 20.6,18 29.8,31.2 6.2,31.2 15.4,18"
            fill={fillUrl}
            stroke={gem.rim}
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          <polygon points="6.2,4.8 29.8,4.8 18,18" fill={sheenUrl} opacity="0.65" />
          <polygon
            points="11.2,7.8 24.8,7.8 18,16.2"
            fill={gem.facet}
            fillOpacity="0.42"
            stroke="#ffffff"
            strokeWidth="0.8"
            strokeOpacity="0.65"
          />
          <polygon
            points="18,19.8 24.8,28.2 11.2,28.2"
            fill={gem.dark}
            fillOpacity="0.35"
            stroke={gem.facet}
            strokeWidth="0.8"
            strokeOpacity="0.55"
          />
          <circle cx="18" cy="18" r="2.2" fill="#ffffff" opacity="0.92" />
        </>
      )

    case 'star6':
      return (
        <>
          <polygon
            points="18,3 21.8,11.4 31,10.5 25.6,18 31,25.5 21.8,24.6 18,33 14.2,24.6 5,25.5 10.4,18 5,10.5 14.2,11.4"
            fill={fillUrl}
            stroke={gem.rim}
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <polygon
            points="18,9.8 24.8,13.9 24.8,22.1 18,26.2 11.2,22.1 11.2,13.9"
            fill={sheenUrl}
            opacity="0.78"
            stroke="#ffffff"
            strokeWidth="0.9"
            strokeOpacity="0.85"
          />
          <polygon points="18,12.8 22.5,18 18,23.2 13.5,18" fill="#ffffff" opacity="0.88" />
        </>
      )
  }
}

export interface Match3GemArtProps {
  type: string
  idPrefix: string
  className?: string
}

export const Match3GemArt: React.FC<Match3GemArtProps> = React.memo(
  ({ type, idPrefix, className }) => {
    const gem = getMatch3GemVisual(type)
    const fillUrl = `url(#${gradId(idPrefix, gem.type)})`
    const sheenUrl = `url(#${sheenId(idPrefix)})`

    return (
      <svg viewBox="0 0 36 36" className={className} aria-hidden="true" focusable="false">
        {renderGemShape(gem, fillUrl, sheenUrl)}
      </svg>
    )
  }
)

Match3GemArt.displayName = 'Match3GemArt'

export const Match3ConcealedMark: React.FC<{ className?: string }> = React.memo(({ className }) => (
  <svg viewBox="0 0 36 36" className={className} aria-hidden="true" focusable="false">
    <polygon
      points="18,7 27,18 18,29 9,18"
      fill="rgba(236, 72, 153, 0.08)"
      stroke="rgba(148, 163, 184, 0.32)"
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
    <polygon
      points="18,12.5 22.5,18 18,23.5 13.5,18"
      fill="rgba(244, 114, 182, 0.16)"
      stroke="rgba(244, 114, 182, 0.35)"
      strokeWidth="0.9"
    />
  </svg>
))

Match3ConcealedMark.displayName = 'Match3ConcealedMark'
