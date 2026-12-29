import { albumProblem } from '@/lib/album'

test('只收 Google 相簿和 iCloud 的分享連結', () => {
  for (const ok of ['', ' https://photos.app.goo.gl/AbC123 ', 'https://photos.google.com/share/AF1Q?key=x', 'https://www.icloud.com/sharedalbum/#B0abc', 'https://share.icloud.com/photos/0abc']) expect(albumProblem(ok), ok).toBe('')
  for (const bad of ['相簿', 'http://photos.app.goo.gl/x', 'https://photos.app.goo.gl/', 'https://evil.com/photos.google.com/x', 'https://photos.google.com.evil.com/x', 'https://a@photos.google.com/x', 'https://photos.google.com/a b', `https://photos.google.com/${'x'.repeat(401)}`]) expect(albumProblem(bad), bad).not.toBe('')
})
