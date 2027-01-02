/** 做出「加行程」捷徑：node scripts/shortcut.mjs
 *  iPhone 只收簽署過的捷徑，而簽署的工具只有 Mac 才有，所以交給 Shortcuty 簽（https://sign.shortcuty.app）。
 *  送出去的是空白樣板，裡面不能放金鑰或網址；那個網址在使用者加入捷徑時才貼上。 */
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'

const LINK = 'A1000000-0000-4000-8000-000000000001'
const HEARD = 'A1000000-0000-4000-8000-000000000002'
const REPLY = 'A1000000-0000-4000-8000-000000000003'

const action = (name, params) => ({ WFWorkflowActionIdentifier: `is.workflow.actions.${name}`, WFWorkflowActionParameters: params })
const text = (string, attachmentsByRange = {}) => ({ Value: { string, attachmentsByRange }, WFSerializationType: 'WFTextTokenString' })
/** 前面某個動作的結果 */
const result = (id, name) => text('\ufffc', { '{0, 1}': { OutputUUID: id, OutputName: name, Type: 'ActionOutput' } })

export const workflow = {
  WFWorkflowClientVersion: '2605.0.5',
  WFWorkflowMinimumClientVersion: 900,
  WFWorkflowMinimumClientVersionString: '900',
  WFWorkflowIcon: { WFWorkflowIconStartColor: 463140863, WFWorkflowIconGlyphNumber: 59681 },
  WFWorkflowTypes: [],
  WFWorkflowInputContentItemClasses: ['WFStringContentItem'],
  WFWorkflowImportQuestions: [
    { ActionIndex: 0, Category: 'Parameter', ParameterKey: 'WFURLActionURL', DefaultValue: '', Text: '貼上剛剛在行程 App 複製的網址' },
  ],
  WFWorkflowActions: [
    action('url', { UUID: LINK, WFURLActionURL: '' }),
    action('dictatetext', { UUID: HEARD, WFSpeechLanguage: 'zh-TW', WFDictateTextStopListening: 'After Pause' }),
    action('downloadurl', {
      UUID: REPLY, WFURL: result(LINK, 'URL'), WFHTTPMethod: 'POST', WFHTTPBodyType: 'JSON',
      WFJSONValues: { Value: { WFDictionaryFieldValueItems: [{ WFItemType: 0, WFKey: text('text'), WFValue: result(HEARD, 'Dictated Text') }] }, WFSerializationType: 'WFDictionaryFieldValue' },
    }),
    action('speaktext', { WFText: result(REPLY, 'Contents of URL'), WFSpeakTextWait: true }),
  ],
}

const safe = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const tag = (v) =>
  Array.isArray(v) ? `<array>${v.map(tag).join('')}</array>`
    : typeof v === 'object' ? `<dict>${Object.entries(v).map(([k, x]) => `<key>${safe(k)}</key>${tag(x)}`).join('')}</dict>`
      : typeof v === 'boolean' ? `<${v}/>` : typeof v === 'number' ? `<integer>${v}</integer>` : `<string>${safe(v)}</string>`
export const plist = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">${tag(workflow)}</plist>\n`

if (process.argv[1]?.endsWith('shortcut.mjs')) {
  const res = await fetch('https://sign.shortcuty.app/api/v1/sign', { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-filename': 'template.shortcut' }, body: plist })
  const signed = Buffer.from(await res.arrayBuffer())
  if (!res.ok || signed.subarray(0, 4).toString() !== 'AEA1') throw new Error(`沒有簽成功：${res.status} ${signed.toString().slice(0, 300)}`)
  const sum = (b) => createHash('sha256').update(b).digest('hex')
  if (res.headers.get('x-shortcut-signed-sha256') !== sum(signed)) throw new Error('下載的檔案不完整')
  // 檔名就是捷徑的名字，也是對 Siri 說的話
  writeFileSync(new URL('../public/加行程.shortcut', import.meta.url), signed)
  console.log('已存到 public/加行程.shortcut', signed.length, '位元組')
}
