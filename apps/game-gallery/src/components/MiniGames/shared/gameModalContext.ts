import { createContext, useContext } from 'react'

export const GameModalExpandedContext = createContext<boolean>(false)

export function useGameModalExpanded(): boolean {
  return useContext(GameModalExpandedContext)
}
