interface CardArtTheme {
  accentRgb: string
  primary: string
  secondary: string
  highlight: string
}

const DEFAULT_THEME: CardArtTheme = {
  accentRgb: '139, 92, 246',
  primary: '#c4b5fd',
  secondary: '#7c3aed',
  highlight: '#ede9fe',
}

const SYMBOL_THEMES: Readonly<Record<string, CardArtTheme>> = {
  '🎮': {
    accentRgb: '168, 85, 247',
    primary: '#d8b4fe',
    secondary: '#6366f1',
    highlight: '#f5f3ff',
  },
  '🎯': {
    accentRgb: '244, 63, 94',
    primary: '#fda4af',
    secondary: '#e11d48',
    highlight: '#fff1f2',
  },
  '🎲': {
    accentRgb: '56, 189, 248',
    primary: '#a5f3fc',
    secondary: '#0284c7',
    highlight: '#ecfeff',
  },
  '🎸': {
    accentRgb: '249, 115, 22',
    primary: '#fed7aa',
    secondary: '#ea580c',
    highlight: '#fff7ed',
  },
  '🎨': {
    accentRgb: '45, 212, 191',
    primary: '#99f6e4',
    secondary: '#0d9488',
    highlight: '#f0fdfa',
  },
  '🎭': {
    accentRgb: '217, 70, 239',
    primary: '#f5d0fe',
    secondary: '#a21caf',
    highlight: '#fdf4ff',
  },
  '🎪': {
    accentRgb: '251, 146, 60',
    primary: '#fecdd3',
    secondary: '#f59e0b',
    highlight: '#fffbeb',
  },
  '🎬': {
    accentRgb: '129, 140, 248',
    primary: '#e0e7ff',
    secondary: '#4f46e5',
    highlight: '#eef2ff',
  },
  '🚀': {
    accentRgb: '99, 102, 241',
    primary: '#7dd3fc',
    secondary: '#7c3aed',
    highlight: '#f0f9ff',
  },
  '🏆': {
    accentRgb: '251, 191, 36',
    primary: '#fef08a',
    secondary: '#d97706',
    highlight: '#fefce8',
  },
}

function getCardArtTheme(symbol: string): CardArtTheme {
  return SYMBOL_THEMES[symbol] ?? DEFAULT_THEME
}

export { getCardArtTheme }
export type { CardArtTheme }
