'use client'
import { useEffect, useState } from 'react'
import { api, explain, giveFile, type KeyKind } from '@/lib/client'
import type { CalEvent } from '@/lib/events'
import { toIcs } from '@/lib/ics'
import type { Prefs } from '@/lib/prefs'
import { Options } from './kit'
import { Categories, DefaultReminders, Look } from './Look'
import { PushSwitch } from './PushSwitch'
import { Sheet } from './Sheet'
import { Trash } from './Trash'

function Copy({ text, children }: { text: string; children: React.ReactNode }) {
  const [done, setDone] = useState(false)
  return (
    <button type="button" className="copy" onClick={async () => {
      try {
        await navigator.clipboard.writeText(text)
        setDone(true)
        setTimeout(() => setDone(false), 2000)
      } catch {
        window.prompt('請長按全選後拷貝', text)
      }
    }}>{done ? '已複製' : children}</button>
  )
}

/** 簽署好的捷徑，用 scripts/shortcut.mjs 產生。檔名就是捷徑的名字 */
const SHORTCUT = `/${encodeURIComponent('加行程')}.shortcut`

/** 產生一把新金鑰。已經有的話先說明舊的會失效 */
function NewKey({ kind, used, label, onKey }: { kind: KeyKind; used: boolean; label: string; onKey: (key: string) => void }) {
  const [sure, setSure] = useState(false)
  const [error, setError] = useState('')
  const make = () => api.newKey(kind).then((k) => { setSure(false); onKey(k) }).catch((e) => setError(explain(e)))
  return (
    <>
      <button type="button" className="main" onClick={() => (used && !sure ? setSure(true) : make())}>{sure ? '確定，重新產生' : label}</button>
      {sure && <p className="note">重新產生後，現在用的那一份會失效，要換成新的。</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </>
  )
}

/** 平常用不到的步驟先收起來 */
function Guide({ title, done, children }: { title: string; done?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(false) // 打開才載入裡面的東西
  return <details className="guide" onToggle={(e) => { if (e.target === e.currentTarget) setOpen(e.currentTarget.open) }}><summary><h3>{title}</h3>{done && <small>已設定</small>}</summary>{open && children}</details>
}

type Props = {
  events: CalEvent[]; prefs: Prefs; photo: string | null
  onPrefs: (p: Prefs) => Promise<void>; onPhoto: (url: string | null) => void; onRestore: (e: CalEvent) => Promise<void>
  onClose: () => void; onSignedOut: () => void
}
export function Settings({ events, prefs, photo, onPrefs, onPhoto, onRestore, onClose, onSignedOut }: Props) {
  const [have, setHave] = useState<string[]>([])
  const [code, setCode] = useState('')
  const [siri, setSiri] = useState('')
  const [claude, setClaude] = useState('')
  const [feed, setFeed] = useState('')
  const [open, setOpen] = useState<'app' | 'safari'>('app')
  const [message, setMessage] = useState('')
  const [failed, setFailed] = useState(false)
  const [standalone, setStandalone] = useState(true)
  const site = location.origin
  const fresh = () => api.keys().then((l) => setHave(l.map((k) => k.kind))).catch(() => {})
  useEffect(() => {
    fresh()
    setStandalone(matchMedia('(display-mode: standalone)').matches)
  }, [])

  async function fillWidget(key: string) {
    const text = await fetch('/widget.js', { cache: 'no-cache' }).then((r) => r.text())
    setCode(text.replace('__SITE__', site).replace('__KEY__', key).replace('__OPEN__', open))
    fresh()
  }
  async function changePassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const data = new FormData(form)
    try {
      await api.changePassword(String(data.get('old')), String(data.get('new')))
      form.reset()
      setMessage('密碼已更換，其他裝置要重新登入。')
    } catch (err) { setMessage(explain(err)) }
  }

  /** 先複製再開檔案，捷徑 App 問網址時直接貼上 */
  const addShortcut = async () => {
    await navigator.clipboard.writeText(siri).catch(() => window.prompt('請長按全選後拷貝', siri))
    location.href = SHORTCUT
  }
  const backUp = () => {
    const now = new Date()
    const day = new Date(now.getTime() + 8 * 3_600_000).toISOString().slice(0, 10)
    setFailed(false)
    giveFile(new File([toIcs(events, now, prefs.categories)], `每週行程-${day}.ics`, { type: 'text/calendar' })).catch(() => setFailed(true))
  }

  return (
    <Sheet label="設定" tall onClose={onClose}>
      <header className="bar-top"><span /><h2>設定</h2><button onClick={onClose} className="strong">完成</button></header>

      {!standalone && (
        <section className="guide">
          <h3>加到主畫面</h3>
          <p>用 Safari 打開這個網頁，按「分享」→「加入主畫面」，並保持「以網頁 App 打開」開啟。主畫面的 App 要另外登入一次。</p>
        </section>
      )}

      <section className="guide">
        <h3>行程提醒</h3>
        <DefaultReminders prefs={prefs} onSave={onPrefs} />
        <PushSwitch />
      </section>

      <Guide title="外觀"><Look prefs={prefs} photo={photo} onSave={onPrefs} onPhoto={onPhoto} /></Guide>
      <Guide title="分類"><Categories prefs={prefs} events={events} onSave={onPrefs} /></Guide>
      <Guide title="最近刪除"><Trash onRestore={onRestore} /></Guide>

      <Guide title="Claude：桌面小工具和新增行程" done={have.includes('claude')}>
        <p>連接一次，就能在桌面放小工具，也能把海報、課表截圖或一段訊息傳給 Claude，說「加進行事曆」。</p>
        <p className="note">小工具需要 iOS 26.4 以上，以及 Claude 的 Pro、Max 或 Ultra 方案。</p>
        <ol>
          <li>{claude ? <span>金鑰已產生，第 4 步會用到。離開這個畫面就看不到了。<Copy text={claude}>複製連接金鑰</Copy></span> : <NewKey kind="claude" used={have.includes('claude')} label="產生連接金鑰" onKey={(k) => { setClaude(k); fresh() }} />}</li>
          <li>打開 <a href="https://claude.ai/customize/connectors" target="_blank" rel="noreferrer">Claude 的連接器頁面</a>，按「＋新增」→「新增自訂連接器」。</li>
          <li><span>貼上連接器網址，按「繼續」，名稱改成 <code>Schedule</code>。</span><Copy text={`${site}/api/mcp`}>複製連接器網址</Copy></li>
          <li>「登入方法」選「API 金鑰」，貼上連接金鑰；「傳送為」選「授權：Bearer」，再按「新增」。</li>
          <li>在 Claude 的對話裡說「用 Schedule 連接器幫我做月曆小工具」，或傳一張海報說「用 Schedule 加進行事曆」。</li>
        </ol>
        <p className="note">Claude 可以看行程的名稱、時間和分類，也可以新增；可以看提醒事項和打勾。不能修改或刪除，也看不到備註。以前就連好的，到連接器頁面打開 Schedule，確認有「打勾或取消」這個工具；沒有的話，中斷連接再連一次。</p>
      </Guide>

      <Guide title="桌面小工具：用 Scriptable" done={have.includes('widget')}>
        <p>點小工具可以直接打開這個 App。</p>
        <ol>
          <li>安裝免費的 <a href="https://apps.apple.com/tw/app/scriptable/id1405459188" target="_blank" rel="noreferrer">Scriptable</a>。</li>
          <li>
            <span>點小工具時打開：</span>
            <Options label="點小工具時打開" items={[['app', '主畫面的 App'], ['safari', 'Safari']]} value={open} onPick={(v) => { setOpen(v as 'app' | 'safari'); setCode('') }} />
            {code ? <Copy text={code}>複製小工具程式碼</Copy> : <NewKey kind="widget" used={have.includes('widget')} label="產生小工具程式碼" onKey={fillWidget} />}
          </li>
          <li>打開 Scriptable，按右上角「＋」，貼上程式碼。點上方的名稱改成「每週行程」，按「Done」。</li>
          <li>回主畫面長按空白處 →「編輯」→「加入小工具」→ Scriptable。大尺寸顯示一個月，中尺寸顯示一個禮拜。</li>
          <li>長按剛加的小工具 →「編輯小工具」，Script 選「每週行程」。想用大尺寸看一個禮拜，就在 Parameter 填「週」。</li>
          {open === 'app' && (
            <li>
              打開「捷徑」App，按「＋」，加入動作「打開 URL」，貼上下面的網址，名稱改成「打開行程」。
              <Copy text={`webapp://${location.host}/`}>複製網址</Copy>
              <small>這不是 Apple 正式支援的做法。如果點了沒反應或開錯 App，把上面改成 Safari，重新產生程式碼。</small>
            </li>
          )}
        </ol>
      </Guide>

      <Guide title="用 Siri 新增" done={have.includes('siri')}>
        <p>捷徑已經做好，加進 iPhone 就能用。</p>
        <ol>
          <li>{siri
            ? <button type="button" className="main" onClick={addShortcut}>複製網址並加入捷徑</button>
            : <NewKey kind="siri" used={have.includes('siri')} label="準備捷徑" onKey={(k) => { setSiri(`${site}/api/siri?key=${k}`); fresh() }} />}</li>
          <li>捷徑 App 打開後，按「設定捷徑」，在空格貼上，再按「加入捷徑」。如果先看到「下載」，按下載，再點下載好的檔案。</li>
          <li>說「嘿 Siri，加行程」，等它開始聽，再說「下週一下午三點看牙醫」。第一次會問能不能使用聽寫和連線，選允許。</li>
        </ol>
        <p className="note">日期、時間、名稱和分類會自動分好。沒有適合的分類就建一個，也可以自己說「放到寵物分類」。網址等於鑰匙，只能用來新增行程，不要傳給別人。</p>
        {siri && (
          <details className="help">
            <summary>沒有反應，或沒有問網址</summary>
            <ul>
              <li>捷徑 App 沒有打開：把檔案網址貼到 Safari。<Copy text={`${site}${SHORTCUT}`}>複製檔案網址</Copy></li>
              <li>沒有問網址：在捷徑 App 按「加行程」右上角的「⋯」，貼到最上面的 URL。<Copy text={siri}>複製我的網址</Copy></li>
            </ul>
          </details>
        )}
      </Guide>

      <Guide title="在 iPhone 內建行事曆看" done={have.includes('feed')}>
        <p>內建行事曆會自動更新，只能看，不能從那邊改。</p>
        {feed
          ? <>
              <p className="note">離開這個畫面就看不到網址了。</p>
              <div className="pair"><a className="copy" href={`webcal://${location.host}/api/calendar/${feed}.ics`}>加到行事曆</a><Copy text={`${site}/api/calendar/${feed}.ics`}>複製網址</Copy></div>
            </>
          : <NewKey kind="feed" used={have.includes('feed')} label={have.includes('feed') ? '換一個新網址' : '產生訂閱網址'} onKey={(k) => { setFeed(k); fresh() }} />}
        <p className="note">知道網址的人就看得到行程的名稱和時間，不要傳給別人。備註不會放進去，通知也還是由這個 App 送。多久更新一次由 iPhone 決定，可以在「設定」→「App」→「行事曆」→「行事曆帳號」→「擷取新資料」改。</p>
        {have.includes('feed') && <button type="button" className="copy" onClick={() => api.revokeKey('feed').then(() => { setFeed(''); setHave(have.filter((k) => k !== 'feed')) }).catch((e) => setMessage(explain(e)))}>停用網址</button>}
      </Guide>

      <Guide title="備份">
        <p>把全部 {events.length} 個行程存成一個檔案，iPhone、Google 和 Outlook 的行事曆都打得開。</p>
        <button type="button" className="main" disabled={!events.length} onClick={backUp}>匯出行程</button>
        {failed && <p className="error" role="alert">沒有匯出成功，請再試一次。</p>}
      </Guide>

      <section className="guide">
        <h3>帳號</h3>
        <details><summary>更換密碼</summary>
        <form onSubmit={changePassword}>
          <input type="text" name="username" autoComplete="username" defaultValue="每週行程" hidden readOnly />
          <input type="password" name="old" autoComplete="current-password" placeholder="目前的密碼" aria-label="目前的密碼" required />
          <input type="password" name="new" autoComplete="new-password" placeholder="新密碼，至少 8 個字" aria-label="新密碼" minLength={8} required />
          <button className="main">更換密碼</button>
        </form>
        </details>
        {message && <p className="note" role="status">{message}</p>}
        <button type="button" className="delete" onClick={() => api.signOut().then(onSignedOut).catch((e) => setMessage(explain(e)))}>登出這個裝置</button>
      </section>
    </Sheet>
  )
}
