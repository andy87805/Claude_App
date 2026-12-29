import { PAGE } from './theme'

/** 首頁的天空：看這支手機現在幾點 */
export type Time = 'dawn' | 'day' | 'dusk' | 'night'

/** x：從左到右 0–1；y：離地平線多高 0–1。白天是太陽，晚上是月亮 */
export function skyAt(now: Date): { time: Time; x: number; y: number } {
  const h = now.getHours() + now.getMinutes() / 60
  const time: Time = h < 5 ? 'night' : h < 7 ? 'dawn' : h < 16.5 ? 'day' : h < 18.5 ? 'dusk' : 'night'
  const rise = time === 'night' ? 18 : 6
  const x = Math.min(0.96, Math.max(0.04, ((h - rise + 24) % 24) / 12))
  // 五點多太陽還沒過 6 點，別繞到右邊去
  const path = time === 'dawn' && h < rise ? 0.04 : x
  return { time, x: path, y: Math.sin(path * Math.PI) }
}

const MONTH = 29.530588853
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14)

/** 月齡：0 新月、0.25 上弦、0.5 滿月、0.75 下弦 */
export function moonAge(now: Date): number {
  const months = (now.getTime() - NEW_MOON) / 86_400_000 / MONTH
  return months - Math.floor(months)
}

/** 月亮亮的那一塊，圓心在 0,0 */
export function moonPath(age: number, r: number): string {
  const waxing = age < 0.5
  const wide = r * Math.abs(Math.cos(age * 2 * Math.PI))
  // 外圈是亮的那半邊，內圈往暗的那邊凸出去（凸月）或縮回來（眉月）
  const gibbous = age > 0.25 && age < 0.75
  return `M0 ${-r}A${r} ${r} 0 0 ${waxing ? 1 : 0} 0 ${r}A${wide.toFixed(2)} ${r} 0 0 ${waxing === gibbous ? 1 : 0} 0 ${-r}z`
}

/** 天空最上面的顏色，狀態列也用這個。晚上不能太深：狀態列的字可能是黑的 */
export const TOP: Record<Time, string> = { dawn: '#b9c6ff', day: '#8fcfff', dusk: '#9a8fe6', night: '#6f7ac4' }

/** 畫面出來之前就先塗好，晚上打開才不會先閃一下白天。寫在網頁最前面，所以是一段文字。狀態列的顏色（theme-color）整個網頁只有這一個 */
export const EARLY_SKY = `(function(){var m=document.createElement('meta'),e=document.documentElement;m.name='theme-color';m.content=e.dataset.theme==='dark'?'${PAGE.dark}':'${PAGE.light}';if(location.pathname==='/'){var d=new Date(),h=d.getHours()+d.getMinutes()/60,t=h<5?'night':h<7?'dawn':h<16.5?'day':h<18.5?'dusk':'night';e.dataset.sky=t;m.content=e.style.background=${JSON.stringify(TOP)}[t]}document.head.appendChild(m)})()`
