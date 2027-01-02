'use client'
import { createContext, useContext, type CSSProperties } from 'react'
import { categoryOf, COLORS, DEFAULT, type Color, type Prefs } from '@/lib/prefs'

export const PrefsContext = createContext<Prefs>(DEFAULT)
export const usePrefs = () => useContext(PrefsContext)

/** 底色。配合 class="tone"，淺色和深色模式各用一個 */
export const paint = (color: Color) => ({ '--l': COLORS[color].fill[0], '--d': COLORS[color].fill[1] }) as CSSProperties
export function usePaint() {
  const { categories } = usePrefs()
  return (category: string) => paint(categoryOf(categories, category).color)
}
