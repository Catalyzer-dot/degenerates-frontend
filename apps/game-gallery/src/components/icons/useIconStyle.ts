import { createContext, useContext } from 'react'

type IconStyle = 'pixel' | 'cyberpunk' | 'anime'

interface IconStyleContextValue {
  style: IconStyle
  setStyle: (s: IconStyle) => void
  toggle: () => void
}

const IconStyleContext = createContext<IconStyleContextValue>({
  style: 'cyberpunk',
  setStyle: () => {},
  toggle: () => {},
})

function useIconStyle() {
  return useContext(IconStyleContext)
}

export { IconStyleContext, useIconStyle }
export type { IconStyle, IconStyleContextValue }
