'use client'
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Check, Options, Roll, Seg } from '@/components/kit'
import { paint } from '@/components/prefs'
import { Calendar, Clock, When } from '@/components/When'
import type { CalEvent, Draft } from '@/lib/events'
import { HOLIDAYS } from '@/lib/holidays'
import { DEFAULT, type Color } from '@/lib/prefs'
import './wall.css'

/** 每隔 ms 往前一步，n 步一輪。late 讓每一格錯開 */
function useStep(n: number, ms: number, late = 0): number {
  const [i, setI] = useState(0)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let every = 0
    const first = window.setTimeout(() => {
      setI((x) => (x + 1) % n)
      every = window.setInterval(() => setI((x) => (x + 1) % n), ms)
    }, late + ms)
    return () => { clearTimeout(first); clearInterval(every) }
  }, [n, ms, late])
  return i
}
const noop = () => {}

/** 每一格佔幾列；一列 44px，間隔 12px */
function Tile({ name, rows, wide, look = '', children }: { name: string; rows: number; wide?: boolean; look?: string; children: ReactNode }) {
  return <figure aria-label={name} className={`tile ${wide ? 'wide' : ''} ${look}`} style={{ '--rows': rows } as CSSProperties}><div inert>{children}</div></figure>
}
const Pair = ({ left, right }: { left: ReactNode; right: ReactNode }) => <div className="duo"><div>{left}</div><div>{right}</div></div>
const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d={d} /></svg>
const BELL = 'M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4'
const FIND = 'M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.5 15.5L20 20'
const MIC = 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4'

// 以下都是示範用的假資料
const TODAY = '2027-01-06'
const event = (title: string, start_date: string, category: string, start_time: string | null = null, o: Partial<CalEvent> = {}): CalEvent => ({
  id: title, title, start_date, end_date: start_date, start_time, end_time: null, category, note: '', repeat: null, repeat_every: 1, repeat_days: null, repeat_until: null, skips: [], remind: null, mark: null, since: null, ...o,
})
const EVENTS = [
  event('部門週會', '2027-01-04', 'work', '09:30', { repeat: 'week', repeat_days: [1] }), event('看牙醫', '2027-01-07', 'life', '15:00'), event('瑜珈課', '2027-01-07', 'sport', '19:00'),
  event('台南旅行', '2027-01-15', 'life', null, { end_date: '2027-01-17' }), event('客戶簡報', '2027-01-20', 'work', '14:00'), event('登山', '2027-01-30', 'sport', '07:00'),
]
const DAYS = { events: EVENTS, holidays: HOLIDAYS, today: TODAY }

function CalendarTile() {
  const picks: [string, string][] = [['2027-01-07', '看牙醫，週四 15:00'], ['2027-01-15', '台南旅行，週五到週日'], ['2027-01-20', '客戶簡報，週三 14:00'], ['2027-01-30', '登山，週六 07:00']]
  const [day, text] = picks[useStep(4, 2600)]
  return <Tile name="選日期的月曆" rows={8} wide look="white"><Calendar {...DAYS} value={day} onPick={noop} /><p className="note-line"><Icon d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" /><span key={text}>{text}</span></p></Tile>
}
function ClockTile() {
  const time = ['09:00', '14:30', '19:45', '07:15'][useStep(4, 2300, 700)]
  return <Tile name="選時間" rows={8} wide><div className="big"><Roll text={time} /></div><Clock value={time} onPick={noop} /></Tile>
}
function WhenTile() {
  const all: [string, string, string, Color][] = [['15:00', '16:00', TODAY, 'blue'], ['15:30', '17:00', TODAY, 'blue'], ['19:00', '21:30', '2027-01-08', 'green'], ['09:15', '10:00', '2027-01-08', 'red']]
  const [start_time, end_time, day, color] = all[useStep(4, 2700, 1400)]
  const v: Draft = { ...event('', day, 'work', start_time), end_time }
  return <Tile name="開始和結束" rows={4} wide look="flat"><When {...DAYS} v={v} open={null} onOpen={noop} color={color} onStart={noop} onEnd={noop} onFrom={noop} onTo={noop} onTimed={noop} onLength={noop} /></Tile>
}
function ViewTile() {
  return <Tile name="分頁切換" rows={2} wide><Seg label="顯示方式" items={[['d', '日'], ['w', '週'], ['m', '月']]} value={['m', 'w', 'd'][useStep(3, 1900, 300)]} /></Tile>
}
function RemindTile() {
  const i = useStep(4, 1700, 900)
  const n = [10, 30, 60, 30][i]
  return (
    <Tile name="數字加減" rows={3} wide look="white"><small>提前提醒</small>
      <div className="adjust"><b className={i === 3 ? 'hit' : ''}>−</b><strong><Roll text={String(n)} /><em>分鐘</em></strong><b className={i && i < 3 ? 'hit' : ''}>+</b></div>
      <small>會在 {['14:50', '14:30', '14:00', '14:30'][i]} 通知你</small>
    </Tile>
  )
}
/** 一個字一個字打出來，打完停 rest 步 */
const useTyping = (text: string, rest: number, late = 0) => {
  const i = useStep(text.length + rest, 130, late)
  return { text: text.slice(0, i), done: i >= text.length }
}
function SearchTile() {
  const { text, done } = useTyping('牙醫', 22, 500)
  return <Tile name="搜尋框" rows={2} wide><div className="input"><Icon d={FIND} />{text ? <span>{text}</span> : <span className="ghosted">搜尋行程</span>}<i className="caret" /><em className={done ? 'badge show' : 'badge'}>3 個</em></div></Tile>
}
function NameTile() {
  const { text, done } = useTyping('下週一下午三點看牙醫', 20, 1200)
  return <Tile name="打一句話新增" rows={2} wide><div className="input"><span>{text}</span><i className="caret" /><em className={done ? 'badge dot show' : 'badge dot'}>{done && <Check />}</em></div></Tile>
}
function LookTile() {
  const dark = useStep(2, 2500, 1100) === 1
  return <Tile name="深淺外觀" rows={3} look={dark ? 'ink center' : 'center'}><b>外觀</b><small>{dark ? '深色' : '淺色'}</small><div className={dark ? 'sun on' : 'sun'}><Icon d="M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM12 3v1M12 20v1M3 12h1M20 12h1M5.6 5.6l.7.7M17.7 17.7l.7.7M5.6 18.4l.7-.7M17.7 6.3l.7-.7" /><Icon d="M19 14.5A7.5 7.5 0 0 1 9.5 5 7.5 7.5 0 1 0 19 14.5z" /></div></Tile>
}
function TodayTile() {
  return <Tile name="回到今天" rows={3} look="center"><div className="leaf"><small>1月</small><strong><Roll text={['06', '07', '08', '09'][useStep(4, 1800, 400)]} /></strong></div></Tile>
}
function KindsTile() {
  const on = [[0], [0, 2], [2], [1, 2], [1]][useStep(5, 1300, 200)]
  return <Tile name="分類多選" rows={2} wide><div className="tags">{DEFAULT.categories.map((c, i) => <span key={c.id} className={on.includes(i) ? 'chip tone on' : 'chip tone'} style={paint(c.color)}><i>{on.includes(i) && <Check />}</i>{c.name}</span>)}</div></Tile>
}
function CodeTile() {
  const i = useStep(11, 420, 600)
  return <Tile name="開通碼" rows={2} wide>{i > 7 ? <div className="bubble-check" key="ok"><Check /></div> : <div className="code">{[...'481729'].map((c, n) => <span key={n} className={n === i ? 'now' : ''}>{n < i && <b>{c}</b>}{n === i && <i className="caret" />}</span>)}</div>}</Tile>
}
function WeekdaysTile() {
  const i = useStep(8, 900, 800)
  const on = [[1], [1, 3], [1, 3, 5], [1, 3, 5], [3, 5], [5], [2, 5], [1, 2, 5]][i]
  return <Tile name="每週哪幾天" rows={6} look="tall"><b>每週重複</b><small>{on.length} 天</small><ul className="ticks">{[1, 2, 3, 4, 5].map((n) => <li key={n}><em>{'日一二三四五'[n]}</em>週{'日一二三四五'[n]}<i className={on.includes(n) ? 'tick on' : 'tick'}>{on.includes(n) && <Check />}</i></li>)}</ul></Tile>
}
function RingTile() {
  const i = useStep(5, 1500, 300)
  return <Tile name="今天的進度" rows={3} look="ink center"><div className="ring"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" /><circle cx="50" cy="50" r="42" pathLength="1" stroke="url(#pop)" style={{ strokeDashoffset: 1 - i / 4 }} /><defs><linearGradient id="pop"><stop stopColor="#22c55e" /><stop offset="1" stopColor="#a3e635" /></linearGradient></defs></svg><strong><Roll text={`${i}/4`} /></strong></div><small>今天的行程</small></Tile>
}
function IconsTile() {
  const i = useStep(4, 1200, 1500)
  return <Tile name="圓形按鈕" rows={3} look="center"><div className="icons"><b className={i % 2 ? 'dark turn' : 'dark'}><Icon d="M12 5v14M5 12h14" /></b><b><Icon d={FIND} /></b><b className={i === 2 ? 'ring-bell' : ''}><Icon d={BELL} /><em key={i >> 1}>{i > 1 ? 3 : 2}</em></b><b><Icon d="M6 12h.01M12 12h.01M18 12h.01" /></b></div></Tile>
}
function ConfirmTile() {
  const i = useStep(8, 900, 1000)
  const [title, when, kind, color] = i < 4 ? ['看牙醫', '1月11日 週一 15:00', '生活', 'blue' as Color] : ['瑜珈課', '1月14日 週四 19:00', '運動', 'green' as Color]
  const at = i % 4
  return (
    <Tile name="確認新增" rows={5} wide><div className={at === 3 ? 'card leave' : 'card'} key={title}>
      <header><b>新增行程</b><i><Icon d="M7 7l10 10M17 7L7 17" /></i></header>
      <p><i className="tone swatchy" style={paint(color)} /><b>{title}</b><em>{kind}</em></p>
      <p><i className="gray"><Icon d="M12 7v5l3 2M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z" /></i><b>時間</b><em>{when}</em></p>
      <p><i className="gray"><Icon d={BELL} /></i><b>提醒</b><em>30 分鐘前</em></p>
      <footer className={at > 1 ? 'sent' : ''}><span>取消</span><strong className={at === 1 ? 'press' : ''}>{at > 1 ? <><Check />已儲存</> : '儲存'}</strong></footer>
    </div></Tile>
  )
}
function VoiceTile() {
  const i = useStep(36, 160, 200)
  const said = '明天下午三點看牙醫'
  return <Tile name="Siri 聽寫" rows={3} wide look="ink"><div className="voice"><b><Icon d={MIC} /></b><span><strong>加行程</strong><small>{i < 3 ? '正在聽' : i > 30 ? '已新增，分類是健康' : said.slice(0, Math.ceil(i / 2.6))}</small></span></div><div className="wave">{Array.from({ length: 40 }, (_, n) => <i key={n} className={n < i * 1.25 ? 'on' : ''} style={{ height: `${18 + 82 * Math.abs(Math.sin(n * 1.7) * Math.cos(n * .45))}%`, animationDelay: `${-n * 130}ms` }} />)}</div></Tile>
}
function MenuTile() {
  const names = ['開始時', '10 分鐘前', '30 分鐘前', '1 小時前', '1 天前']
  const i = useStep(6, 1100, 600)
  const at = [1, 2, 2, 3, 0, 0][i]
  const open = i !== 2 && i !== 5
  return <Tile name="下拉選單" rows={6} look="tall"><b>提醒</b><div className="menu-top"><span key={at}>{names[at]}</span><i className={open ? 'up' : ''} /></div><div className={open ? 'menu' : 'menu shut'}><i style={{ transform: `translateY(${at * 100}%)` }} />{names.map((n, k) => <span key={n}>{n}{k === at && <Check />}</span>)}</div></Tile>
}
function BackupTile() {
  const i = useStep(9, 480, 1300)
  const done = i > 5
  return <Tile name="備份進度" rows={3}><div className={done ? 'file-icon done' : 'file-icon'} key={String(done)}>{done ? <Check /> : <Icon d="M12 4v11M7 10l5 5 5-5M5 20h14" />}</div><b>行程備份.ics</b><small>{done ? '已存好' : `${i * 24} / 120 個`}</small><div className="meter"><i style={{ width: `${Math.min(100, i * 20)}%` }} /></div></Tile>
}
function PaletteTile() {
  const colors: Color[] = ['red', 'blue', 'green', 'amber', 'purple']
  const n = [3, 4, 5, 4][useStep(4, 1400, 900)]
  return <Tile name="自動建分類" rows={3} look="center"><div className="stack">{colors.slice(0, n).map((c) => <i key={c} className="tone" style={paint(c)} />)}<i className="plus-one">+</i></div><b>我的分類</b><small>{n} 個</small></Tile>
}
function ToastTile() {
  const i = useStep(4, 1300, 700)
  return <Tile name="通知" rows={2} wide><div className={i === 3 ? 'toasty small' : 'toasty'}><i className="done"><Check /></i><b>{i === 3 ? '' : '看牙醫，30 分鐘後'}</b><small>{i === 3 ? '' : '現在'}</small></div></Tile>
}
function SavedTile() {
  const done = useStep(2, 1600, 500) === 1
  return <Tile name="儲存狀態" rows={2} look="center"><div className="saved">{done ? <i className="done" key="a"><Check /></i> : <i className="spin" key="b" />}<b>{done ? '已儲存' : '儲存中'}</b></div></Tile>
}
function BarsTile() {
  const i = useStep(5, 1500, 1000)
  const data = [3, 5, 2, 6, 4]
  return <Tile name="這週的行程" rows={4}><small>週{'一二三四五'[i]}</small><strong className="count"><Roll text={String(data[i])} /><em>個行程</em></strong><div className="bars-chart">{data.map((n, k) => <i key={k} className={k === i ? 'on' : ''} style={{ height: `${(n + (k === i ? .6 : 0)) * 14}%` }} />)}</div></Tile>
}
function CountTile() {
  const i = useStep(60, 1000, 100)
  return <Tile name="倒數" rows={3} look="center"><small>離下一個行程</small><strong className="count"><Roll text={`47:${String((72 - i) % 60).padStart(2, '0')}`} /></strong><div className="meter"><i style={{ width: `${30 + i}%` }} /></div></Tile>
}
function StepsTile() {
  const i = useStep(5, 1200, 800)
  return <Tile name="設定步驟" rows={3}><b>{i > 2 ? '都好了' : `第 ${i + 1} 步，共 3 步`}</b><ul className="steps">{['產生金鑰', '建立捷徑', '跟 Siri 說'].map((t, n) => <li key={t} className={n <= i ? 'on' : ''}><i>{n < i ? <Check /> : null}</i>{t}</li>)}</ul></Tile>
}
function SaveTile() {
  const i = useStep(5, 1100, 1900)
  return <Tile name="儲存按鈕" rows={2} wide look="center"><div className={`go ${['', '', 'load', 'ok', 'ok'][i]}`}>{i < 2 ? <span key="t">儲存行程</span> : i === 2 ? <i className="spin" /> : <Check />}</div></Tile>
}
function SwitchTile() {
  const i = useStep(4, 1300, 200)
  const Row = ({ icon, name, sub, on }: { icon: string; name: string; sub: string; on: boolean }) => <div className="set"><i><Icon d={icon} /></i><span><b>{name}</b><small>{sub}</small></span><input type="checkbox" className="switch" checked={on} readOnly /></div>
  return <Tile name="開關" rows={3} wide><div className="card">{Row({ icon: BELL, name: '行程提醒', sub: '開始前 30 分鐘', on: i === 1 || i === 2 })}{Row({ icon: 'M12 7v5l3 2M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z', name: '全天', sub: '不用選時間', on: i === 2 || i === 3 })}</div></Tile>
}
function RepeatTile() {
  return <Tile name="單選清單" rows={4} wide><Options label="重複" items={[['', '不重複'], ['d', '每天'], ['w', '每週'], ['w2', '每兩週'], ['m', '每月'], ['y', '每年']]} value={['w', 'm', '', 'w2', 'y'][useStep(5, 1500, 1100)]} /></Tile>
}
function ChatTile() {
  const i = useStep(7, 1100, 300)
  return <Tile name="請 Claude 加行程" rows={4} wide look="chat">{i > 0 && <p className="me">週五晚上七點聚餐</p>}{i > 1 && <p key={i > 2 ? 'b' : 'a'}>{i > 2 ? '加好了，分類是聚會' : <span className="typing"><i /><i /><i /></span>}</p>}{i > 3 && <p className="me">再加週日登山</p>}{i > 4 && i < 7 && <p key={i > 5 ? 'd' : 'c'}>{i > 5 ? '好，週日 07:00' : <span className="typing"><i /><i /><i /></span>}</p>}</Tile>
}
function SendTile() {
  const { text, done } = useTyping('把聚餐改到八點', 14, 900)
  return <Tile name="輸入訊息" rows={2} wide><div className="input">{text ? <span>{text}</span> : <span className="ghosted">跟 Claude 說</span>}<i className="caret" /><em className={done ? 'send ready' : 'send'}><Icon d="M12 19V6M6 11l6-6 6 6" /></em></div></Tile>
}
function TipTile() {
  const on = useStep(2, 1700, 600) === 1
  return <Tile name="小提示" rows={3} look="center"><div className="tip"><span className={on ? 'show' : ''}>按住行程<br />可以拖到別天</span><b>i</b></div></Tile>
}
function TimesTile() {
  const i = useStep(4, 1400, 1200)
  return <Tile name="每幾週" rows={3} look="center"><b>每隔</b><small>重複一次</small><div className="adjust small"><b className={i === 3 ? 'hit' : ''}>−</b><strong><Roll text={String([1, 2, 3, 2][i])} /><em>週</em></strong><b className={i && i < 3 ? 'hit' : ''}>+</b></div></Tile>
}
function SliderTile() {
  const i = useStep(5, 1500, 800)
  const at = [25, 50, 75, 40, 60][i]
  return <Tile name="行程多長" rows={2} wide><div className="slider"><p><b>多久</b><em>{['30 分', '1 小時', '1.5 小時', '45 分', '1 小時 15 分'][i]}</em></p><div className="track"><i style={{ width: `${at}%` }} /><b style={{ left: `${at}%` }} /></div></div></Tile>
}
function HelpTile() {
  const i = useStep(3, 2400, 500)
  return <Tile name="收合說明" rows={4} wide><div className="card faq">{[['怎麼用 Siri 新增？', '說「嘿 Siri，加行程」，再說時間和名稱。'], ['分類會自動選嗎？', '會。沒有適合的就幫你建一個。'], ['沒有網路可以用嗎？', '可以，連上後會自動補傳。']].map(([q, a], n) => <div key={q} className={n === i ? 'on' : ''}><b>{q}<i /></b><div><p>{a}</p></div></div>)}</div></Tile>
}

export default function Wall() {
  return (
    <div className="wall">
      <header><h1>元件展示牆</h1><a href="/">回到行程</a></header>
      <main>
        <section><CalendarTile /><ViewTile /><RemindTile /><SearchTile /><Pair left={<LookTile />} right={<TodayTile />} /><KindsTile /><CodeTile /></section>
        <section><ClockTile /><ToastTile /><WhenTile /><Pair left={<><SavedTile /><BarsTile /></>} right={<><CountTile /><StepsTile /></>} /><SaveTile /></section>
        <section><Pair left={<WeekdaysTile />} right={<><RingTile /><IconsTile /></>} /><ConfirmTile /><NameTile /><VoiceTile /><Pair left={<MenuTile />} right={<><BackupTile /><PaletteTile /></>} /></section>
        <section><SwitchTile /><RepeatTile /><ChatTile /><SendTile /><Pair left={<TipTile />} right={<TimesTile />} /><SliderTile /><HelpTile /></section>
      </main>
    </div>
  )
}
