import { albumProblem, tidyAlbum } from '@/lib/album'

test('只收 Google 相簿、iCloud 和綠聯 NAS 的分享連結', () => {
  for (const ok of ['', ' https://photos.app.goo.gl/AbC123 ', 'https://photos.google.com/share/AF1Q?key=x', 'https://www.icloud.com/sharedalbum/#B0abc', 'https://share.icloud.com/photos/0abc', 'https://ug.link/my-nas/photo/share/?id=0a1b', 'http://ug.link/my-nas/photo/share/?id=0a1b', 'https://www.ug.link/x']) expect(albumProblem(ok), ok).toBe('')
  for (const bad of ['相簿', 'http://photos.app.goo.gl/x', 'https://photos.app.goo.gl/', 'https://ug.link/', 'https://ug.link.evil.com/x', 'https://evil.com/ug.link/x', 'https://evil.com/photos.google.com/x', 'https://photos.google.com.evil.com/x', 'https://a@photos.google.com/x', 'https://photos.google.com/a b', `https://photos.google.com/${'x'.repeat(401)}`]) expect(albumProblem(bad), bad).not.toBe('')
})

test('綠聯給的連結可能是 http，存的時候改成 https', () => {
  expect(tidyAlbum(' http://ug.link/my-nas/photo/share/?id=0a1b ')).toBe('https://ug.link/my-nas/photo/share/?id=0a1b')
  expect(tidyAlbum(' https://photos.app.goo.gl/AbC123 ')).toBe('https://photos.app.goo.gl/AbC123')
})
