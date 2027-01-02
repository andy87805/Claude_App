'use client'
import { createContext, useContext, type CSSProperties } from 'react'
import { categoryOf, COLORS, DEFAULT, type Color, type Prefs } from '@/lib/prefs'

export const PrefsContext = createContext<Prefs>(DEFAULT)
export const usePrefs = () => useContext(PrefsContext)

/** 底色 --fill 和鮮明色 --mark。配合 class="tone"，淺色和深色模式各用一個 */
export const paint = (color: Color) => ({ '--l': COLORS[color].fill[0], '--d': COLORS[color].fill[1], '--ml': COLORS[color].mark[0], '--md': COLORS[color].mark[1] }) as CSSProperties
/** 小圓點用的鮮明色，一樣配合 class="tone" */
export const dot = (color: Color) => ({ '--l': COLORS[color].mark[0], '--d': COLORS[color].mark[1] }) as CSSProperties
export function usePaint() {
  const { categories } = usePrefs()
  return (category: string) => paint(categoryOf(categories, category).color)
}
