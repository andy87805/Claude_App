import { noteLinks } from '@/lib/links'

/** 備註裡的網址和電話，點了就打開或撥出 */
export function NoteLinks({ note }: { note: string }) {
  const links = noteLinks(note)
  return links.length > 0 && (
    <div className="links">{links.slice(0, 6).map((l) => <a key={l.href} href={l.href} {...(l.href.startsWith('http') && { target: '_blank', rel: 'noreferrer' })}>{l.text}</a>)}</div>
  )
}
