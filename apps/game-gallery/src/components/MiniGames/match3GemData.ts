export type Match3GemShape =
  | 'teardrop'
  | 'star4'
  | 'medallion'
  | 'diamond'
  | 'heart'
  | 'triangle'
  | 'hexagon'
  | 'octagon'
  | 'crescent'
  | 'cross'
  | 'crown'
  | 'pentagon'
  | 'hourglass'
  | 'star6'

export interface Match3GemVisual {
  type: string
  shape: Match3GemShape
  /** Luminous top-highlight gradient stop */
  light: string
  /** Primary saturated body stop */
  mid: string
  /** Deep shadowed jewel base stop */
  dark: string
  /** Inner specular facet tint */
  facet: string
  /** Crisp rim stroke */
  rim: string
  /** RGB triplet for obsidian keycap ambient underglow & burst particles */
  glowRgb: string
}

const DEFAULT_GEM_VISUAL: Match3GemVisual = {
  type: 'default',
  shape: 'diamond',
  light: '#f9a8d4',
  mid: '#ec4899',
  dark: '#831843',
  facet: '#fdf2f8',
  rim: '#fbcfe8',
  glowRgb: '236, 72, 153',
}

/**
 * 14 high-distinction dual-channel (unique geometric silhouette + separated hue)
 * gem palettes aligned with MATCH3_TILE_TYPES in match3Engine.ts.
 */
export const MATCH3_GEM_VISUALS: readonly Match3GemVisual[] = [
  {
    // 1. Ruby Teardrop — 0° Crimson Red
    type: 'apple',
    shape: 'teardrop',
    light: '#ff8fa3',
    mid: '#e11d48',
    dark: '#7f1d1d',
    facet: '#ffe4e6',
    rim: '#fda4af',
    glowRgb: '244, 63, 94',
  },
  {
    // 2. Solar Amber 4-Point Star — 26° Vibrant Orange
    type: 'orange',
    shape: 'star4',
    light: '#fed7aa',
    mid: '#f97316',
    dark: '#9a3412',
    facet: '#fff7ed',
    rim: '#fdba74',
    glowRgb: '249, 115, 22',
  },
  {
    // 3. Sun Gold Medallion — 48° Pure Gold
    type: 'lemon',
    shape: 'medallion',
    light: '#fef08a',
    mid: '#eab308',
    dark: '#854d0e',
    facet: '#fefce8',
    rim: '#fde047',
    glowRgb: '234, 179, 8',
  },
  {
    // 4. Royal Amethyst Diamond — 276° Violet
    type: 'grape',
    shape: 'diamond',
    light: '#e9d5ff',
    mid: '#9333ea',
    dark: '#4c1d95',
    facet: '#faf5ff',
    rim: '#d8b4fe',
    glowRgb: '168, 85, 247',
  },
  {
    // 5. Neon Magenta Heart — 328° Hot Magenta
    type: 'strawberry',
    shape: 'heart',
    light: '#fbcfe8',
    mid: '#ec4899',
    dark: '#831843',
    facet: '#fdf2f8',
    rim: '#f472b6',
    glowRgb: '236, 72, 153',
  },
  {
    // 6. Electric Indigo Inverted Triangle — 236° Indigo
    type: 'cherry',
    shape: 'triangle',
    light: '#c7d2fe',
    mid: '#4f46e5',
    dark: '#1e1b4b',
    facet: '#eef2ff',
    rim: '#818cf8',
    glowRgb: '99, 102, 241',
  },
  {
    // 7. Glacial Sky Hexagon — 200° Ice Cyan-Blue
    type: 'peach',
    shape: 'hexagon',
    light: '#bae6fd',
    mid: '#0284c7',
    dark: '#0c4a6e',
    facet: '#f0f9ff',
    rim: '#7dd3fc',
    glowRgb: '56, 189, 248',
  },
  {
    // 8. Emerald Octagon — 154° Emerald Green
    type: 'watermelon',
    shape: 'octagon',
    light: '#a7f3d0',
    mid: '#10b981',
    dark: '#064e3b',
    facet: '#ecfdf5',
    rim: '#6ee7b7',
    glowRgb: '16, 185, 129',
  },
  {
    // 9. Aqua Jade Crescent — 174° Luminous Teal
    type: 'banana',
    shape: 'crescent',
    light: '#99f6e4',
    mid: '#14b8a6',
    dark: '#115e59',
    facet: '#f0fdfa',
    rim: '#5eead4',
    glowRgb: '45, 212, 191',
  },
  {
    // 10. Peridot Cross — 84° Acid Lime
    type: 'kiwi',
    shape: 'cross',
    light: '#d9f99d',
    mid: '#84cc16',
    dark: '#365314',
    facet: '#f7fee7',
    rim: '#bef264',
    glowRgb: '132, 204, 22',
  },
  {
    // 11. Topaz 3-Peak Crown — 38° Warm Amber Gold (Level 2+)
    type: 'pineapple',
    shape: 'crown',
    light: '#fde68a',
    mid: '#d97706',
    dark: '#78350f',
    facet: '#fffbeb',
    rim: '#fcd34d',
    glowRgb: '245, 158, 11',
  },
  {
    // 12. Cobalt Pentagon Crest — 218° Electric Blue (Level 2+)
    type: 'blueberry',
    shape: 'pentagon',
    light: '#bfdbfe',
    mid: '#2563eb',
    dark: '#1e3a8a',
    facet: '#eff6ff',
    rim: '#60a5fa',
    glowRgb: '59, 130, 246',
  },
  {
    // 13. Coral Flame Hourglass — 12° Warm Coral-Vermilion (Level 3)
    type: 'mango',
    shape: 'hourglass',
    light: '#fecdd3',
    mid: '#fb7185',
    dark: '#9f1239',
    facet: '#fff1f2',
    rim: '#fda4af',
    glowRgb: '251, 113, 133',
  },
  {
    // 14. Moonstone Frost 6-Point Crystal — Pearl Silver-White (Level 3)
    type: 'coconut',
    shape: 'star6',
    light: '#ffffff',
    mid: '#cbd5e1',
    dark: '#475569',
    facet: '#ffffff',
    rim: '#f1f5f9',
    glowRgb: '226, 232, 240',
  },
] as const

const GEM_VISUAL_MAP = new Map<string, Match3GemVisual>(
  MATCH3_GEM_VISUALS.map((item) => [item.type, item])
)

export function getMatch3GemVisual(type: string): Match3GemVisual {
  return GEM_VISUAL_MAP.get(type) ?? DEFAULT_GEM_VISUAL
}
