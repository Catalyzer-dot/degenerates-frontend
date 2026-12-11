import React, { useId } from 'react'

export type SokobanCrateVisualState = 'normal' | 'locked' | 'deadlocked'

interface SokobanTargetSocketArtProps {
  className?: string
}

/**
 * Recessed emerald-teal energy socket for Sokoban goal tiles.
 * Rendered strictly in the static terrain layer (z-index: 1) so entities glide above it.
 */
export const SokobanTargetSocketArt: React.FC<SokobanTargetSocketArtProps> = ({ className }) => {
  const uid = useId().replace(/:/g, '')
  const glowId = `sk-tgt-glow-${uid}`
  const ringId = `sk-tgt-ring-${uid}`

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
        <radialGradient id={glowId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.48" />
          <stop offset="52%" stopColor="#14b8a6" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#0f766e" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={ringId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#5eead4" />
          <stop offset="50%" stopColor="#14b8a6" />
          <stop offset="100%" stopColor="#0d9488" />
        </linearGradient>
      </defs>

      {/* Ambient teal energy floor bleed */}
      <circle cx="32" cy="32" r="27" fill={`url(#${glowId})`} />

      {/* Recessed octagonal socket bay */}
      <path
        d="M21 9H43L55 21V43L43 55H21L9 43V21L21 9Z"
        fill="#071317"
        fillOpacity="0.88"
        stroke={`url(#${ringId})`}
        strokeOpacity="0.52"
        strokeWidth="1.6"
      />

      {/* Four industrial power conduit ticks */}
      <path
        d="M32 6V13M32 51V58M6 32H13M51 32H58"
        stroke="#2dd4bf"
        strokeOpacity="0.58"
        strokeWidth="1.8"
        strokeLinecap="round"
      />

      {/* Inner diamond energy receptor */}
      <path
        d="M32 15L49 32L32 49L15 32L32 15Z"
        fill="rgba(20, 184, 166, 0.14)"
        stroke="#2dd4bf"
        strokeOpacity="0.82"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />

      {/* Central crosshairs matching lobby SokobanScene */}
      <path
        d="M25.5 25.5L38.5 38.5M38.5 25.5L25.5 38.5"
        stroke="#99f6e4"
        strokeOpacity="0.82"
        strokeWidth="2.1"
        strokeLinecap="round"
      />

      {/* Luminous center core */}
      <circle cx="32" cy="32" r="3.4" fill="#ccfbf1" />
    </svg>
  )
}

interface SokobanCrateArtProps {
  state: SokobanCrateVisualState
  className?: string
}

/**
 * Tri-state Cyber Industrial Cargo Energy Crate:
 * - normal: reinforced amber-gold steel cargo crate with X-bracing & amber telemetry bar
 * - locked: emerald-teal × gilded-gold energized crate with inline vector lock emblem
 * - deadlocked: crimson-obsidian fault crate with hazard stripes & warning corner badge
 */
export const SokobanCrateArt: React.FC<SokobanCrateArtProps> = ({ state, className }) => {
  const uid = useId().replace(/:/g, '')
  const bodyId = `sk-crate-body-${uid}`
  const innerId = `sk-crate-inner-${uid}`
  const coreId = `sk-crate-core-${uid}`

  if (state === 'locked') {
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
          <linearGradient id={bodyId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#5eead4" />
            <stop offset="48%" stopColor="#14b8a6" />
            <stop offset="100%" stopColor="#0f766e" />
          </linearGradient>
          <linearGradient id={innerId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0d3b38" />
            <stop offset="100%" stopColor="#071f22" />
          </linearGradient>
          <linearGradient id={coreId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="55%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#d97706" />
          </linearGradient>
        </defs>

        {/* Outer emerald-armored chassis */}
        <rect
          x="4"
          y="4"
          width="56"
          height="56"
          rx="10"
          fill={`url(#${bodyId})`}
          stroke="#ccfbf1"
          strokeWidth="2"
        />

        {/* Top bevel specular sheen */}
        <path
          d="M14 7.5H50"
          stroke="#f0fdfa"
          strokeOpacity="0.65"
          strokeWidth="2"
          strokeLinecap="round"
        />

        {/* Gilded gold corner locks */}
        <path
          d="M7 16V10.5C7 8.6 8.6 7 10.5 7H16M48 7H53.5C55.4 7 57 8.6 57 10.5V16M57 48V53.5C57 55.4 55.4 57 53.5 57H48M16 57H10.5C8.6 57 7 55.4 7 53.5V48"
          stroke={`url(#${coreId})`}
          strokeWidth="3.2"
          strokeLinecap="round"
        />

        {/* Recessed dark energy core chamber */}
        <rect
          x="12"
          y="12"
          width="40"
          height="40"
          rx="7"
          fill={`url(#${innerId})`}
          stroke="#5eead4"
          strokeOpacity="0.55"
          strokeWidth="1.5"
        />

        {/* Diagonal conduit traces */}
        <path
          d="M15 15L22 22M49 15L42 22M15 49L22 42M49 49L42 42"
          stroke="#2dd4bf"
          strokeOpacity="0.45"
          strokeWidth="1.6"
          strokeLinecap="round"
        />

        {/* Hexagonal energy lock crest */}
        <polygon
          points="32,16.5 45.5,24.2 45.5,39.8 32,47.5 18.5,39.8 18.5,24.2"
          fill="rgba(20, 184, 166, 0.28)"
          stroke={`url(#${coreId})`}
          strokeWidth="2"
          strokeLinejoin="round"
        />

        {/* Clean inline vector energy lock checkmark */}
        <path
          d="M24.2 32.4L29.6 37.8L40.4 26.6"
          stroke="#fef9c3"
          strokeWidth="3.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }

  if (state === 'deadlocked') {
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
          <linearGradient id={bodyId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#9f1239" />
            <stop offset="52%" stopColor="#4c0519" />
            <stop offset="100%" stopColor="#260711" />
          </linearGradient>
          <linearGradient id={innerId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#3b0816" />
            <stop offset="100%" stopColor="#1b050b" />
          </linearGradient>
        </defs>

        {/* Outer crimson-armored shell */}
        <rect
          x="4"
          y="4"
          width="56"
          height="56"
          rx="10"
          fill={`url(#${bodyId})`}
          stroke="#f43f5e"
          strokeWidth="2.4"
        />

        {/* Recessed core bay */}
        <rect
          x="12"
          y="12"
          width="40"
          height="40"
          rx="6"
          fill={`url(#${innerId})`}
          stroke="rgba(251, 113, 133, 0.55)"
          strokeWidth="1.5"
        />

        {/* Crossed hazard ribs */}
        <path
          d="M16 16L48 48M48 16L16 48"
          stroke="#f43f5e"
          strokeOpacity="0.42"
          strokeWidth="3.2"
          strokeLinecap="round"
        />

        {/* Central lock-fault exclamation diamond */}
        <path
          d="M32 18L46 32L32 46L18 32L32 18Z"
          fill="rgba(244, 63, 94, 0.24)"
          stroke="#fb7185"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path d="M32 25.5V33.2" stroke="#ffe4e6" strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="32" cy="38.5" r="2" fill="#ffe4e6" />

        {/* Corner fault badge indicator */}
        <circle cx="52" cy="12" r="7.5" fill="#f43f5e" stroke="#ffe4e6" strokeWidth="1.6" />
        <path
          d="M49.2 9.2L54.8 14.8M54.8 9.2L49.2 14.8"
          stroke="#ffffff"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    )
  }

  // Default: Industrial amber-gold reinforced cargo crate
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
        <linearGradient id={bodyId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="42%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>
        <linearGradient id={innerId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#78350f" />
          <stop offset="100%" stopColor="#451a03" />
        </linearGradient>
      </defs>

      {/* Outer reinforced frame */}
      <rect
        x="4"
        y="4"
        width="56"
        height="56"
        rx="10"
        fill={`url(#${bodyId})`}
        stroke="#fef3c7"
        strokeOpacity="0.8"
        strokeWidth="1.8"
      />

      {/* Top specular chamfer */}
      <path
        d="M15 7.5H49"
        stroke="#fffbeb"
        strokeOpacity="0.65"
        strokeWidth="2"
        strokeLinecap="round"
      />

      {/* Corner metallic rivets */}
      <circle cx="10.5" cy="10.5" r="2.1" fill="#78350f" stroke="#fef3c7" strokeWidth="0.9" />
      <circle cx="53.5" cy="10.5" r="2.1" fill="#78350f" stroke="#fef3c7" strokeWidth="0.9" />
      <circle cx="10.5" cy="53.5" r="2.1" fill="#78350f" stroke="#fef3c7" strokeWidth="0.9" />
      <circle cx="53.5" cy="53.5" r="2.1" fill="#78350f" stroke="#fef3c7" strokeWidth="0.9" />

      {/* Recessed cargo face */}
      <rect
        x="13"
        y="13"
        width="38"
        height="38"
        rx="5.5"
        fill={`url(#${innerId})`}
        stroke="#fbbf24"
        strokeOpacity="0.5"
        strokeWidth="1.5"
      />

      {/* Industrial X cross-reinforcement ribs */}
      <path
        d="M17 17L47 47M47 17L17 47"
        stroke="#f59e0b"
        strokeOpacity="0.58"
        strokeWidth="3.8"
        strokeLinecap="round"
      />
      <path
        d="M17 17L47 47M47 17L17 47"
        stroke="#fde68a"
        strokeOpacity="0.48"
        strokeWidth="1.2"
        strokeLinecap="round"
      />

      {/* Central metallic cargo hub */}
      <rect
        x="24.5"
        y="24.5"
        width="15"
        height="15"
        rx="3.5"
        fill="#92400e"
        stroke="#fde68a"
        strokeWidth="1.5"
      />

      {/* Amber telemetry status light bars */}
      <rect x="27.5" y="29.5" width="9" height="5" rx="2.5" fill="#fef08a" />
      <rect x="22" y="8" width="20" height="2.4" rx="1.2" fill="#fffbeb" fillOpacity="0.72" />
    </svg>
  )
}

interface SokobanDroneArtProps {
  isPushing: boolean
  onTarget: boolean
  className?: string
}

/**
 * Emerald-Teal Cyber Warehouse Worker Drone (aligned with lobby SokobanScene).
 * Drawn facing DOWN (positive Y) by default; parent container rotates for up/down/left/right.
 */
export const SokobanDroneArt: React.FC<SokobanDroneArtProps> = ({
  isPushing,
  onTarget,
  className,
}) => {
  const uid = useId().replace(/:/g, '')
  const shellId = `sk-drone-shell-${uid}`
  const auraId = `sk-drone-aura-${uid}`
  const visorId = `sk-drone-visor-${uid}`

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
        <radialGradient id={auraId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={isPushing ? '#fde68a' : '#2dd4bf'} stopOpacity="0.45" />
          <stop offset="65%" stopColor="#14b8a6" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#14b8a6" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={shellId} cx="38%" cy="30%" r="72%">
          <stop offset="0%" stopColor="#99f6e4" />
          <stop offset="38%" stopColor="#14b8a6" />
          <stop offset="82%" stopColor="#0f766e" />
          <stop offset="100%" stopColor="#115e59" />
        </radialGradient>
        <linearGradient id={visorId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#022c22" />
          <stop offset="50%" stopColor="#042f2e" />
          <stop offset="100%" stopColor="#022c22" />
        </linearGradient>
      </defs>

      {/* Hover field aura */}
      <circle cx="32" cy="32" r="30" fill={`url(#${auraId})`} />

      {/* Rear thruster exhaust vents (top edge since drone faces down) */}
      <rect
        x="22"
        y="7.5"
        width="6.5"
        height="6"
        rx="2.5"
        fill={isPushing ? '#fde68a' : '#5eead4'}
        fillOpacity={isPushing ? '0.95' : '0.72'}
      />
      <rect
        x="35.5"
        y="7.5"
        width="6.5"
        height="6"
        rx="2.5"
        fill={isPushing ? '#fde68a' : '#5eead4'}
        fillOpacity={isPushing ? '0.95' : '0.72'}
      />

      {/* Left & Right Armored Thruster Shoulder Pads */}
      <rect
        x="5"
        y="20"
        width="10"
        height="22"
        rx="4.5"
        fill="#0f172a"
        stroke={isPushing ? '#fde68a' : '#5eead4'}
        strokeOpacity="0.72"
        strokeWidth="1.6"
      />
      <rect x="7.5" y="24" width="3" height="10" rx="1.5" fill="#2dd4bf" fillOpacity="0.65" />

      <rect
        x="49"
        y="20"
        width="10"
        height="22"
        rx="4.5"
        fill="#0f172a"
        stroke={isPushing ? '#fde68a' : '#5eead4'}
        strokeOpacity="0.72"
        strokeWidth="1.6"
      />
      <rect x="53.5" y="24" width="3" height="10" rx="1.5" fill="#2dd4bf" fillOpacity="0.65" />

      {/* Front hydraulic push bumper prongs (bottom edge = forward direction) */}
      <path
        d="M21 51.5V56.5H27.5M43 51.5V56.5H36.5"
        stroke={isPushing ? '#fef08a' : '#99f6e4'}
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Main Rounded Armored Drone Chassis */}
      <circle
        cx="32"
        cy="32"
        r="20.5"
        fill={`url(#${shellId})`}
        stroke={onTarget ? '#fef08a' : '#ccfbf1'}
        strokeWidth="2"
      />

      {/* Top armor plate seam & dorsal power core */}
      <path
        d="M20 23.5C23.5 18.5 40.5 18.5 44 23.5"
        stroke="#ccfbf1"
        strokeOpacity="0.42"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle
        cx="32"
        cy="22"
        r="3.2"
        fill={isPushing ? '#fef08a' : '#042f2e'}
        stroke="#99f6e4"
        strokeWidth="1.3"
      />

      {/* Forward-facing dark armored visor */}
      <rect
        x="17.5"
        y="32"
        width="29"
        height="13"
        rx="6.5"
        fill={`url(#${visorId})`}
        stroke="#5eead4"
        strokeOpacity="0.65"
        strokeWidth="1.4"
      />

      {/* Luminous cyan optic strip & twin scanner eyes */}
      <rect
        x="22"
        y="36.2"
        width="20"
        height="4.8"
        rx="2.4"
        fill={isPushing ? '#fef08a' : '#2dd4bf'}
        fillOpacity="0.35"
      />
      <circle cx="26.5" cy="38.6" r="2.6" fill={isPushing ? '#fef08a' : '#5eead4'} />
      <circle cx="37.5" cy="38.6" r="2.6" fill={isPushing ? '#fef08a' : '#5eead4'} />
      <circle cx="26.9" cy="37.9" r="0.9" fill="#ffffff" />
      <circle cx="37.9" cy="37.9" r="0.9" fill="#ffffff" />
    </svg>
  )
}
