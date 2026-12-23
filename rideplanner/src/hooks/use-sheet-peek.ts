import { createContext, useContext } from 'react'

/**
 * The phone ride sheet's "drop to peek", for things inside the profile that point at the map
 * (a descent block): null on the desktop dock, which has no sheet
 */
export const SheetPeekContext = createContext<(() => void) | null>(null)

export function useSheetPeek(): (() => void) | null {
  return useContext(SheetPeekContext)
}
