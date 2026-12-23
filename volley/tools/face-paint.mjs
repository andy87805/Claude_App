// 畫汐暮 澪音的五官貼圖：node tools/face-paint.mjs [預覽.png]
// 座標：立繪畫布上 (372,138) 起 120×120 的方塊，放大成 640×640 來畫。
// 臉橫排：平常、眨眼、開心、專注、難過；直排：底層（膚色、腮紅、鼻、嘴、眼白）、上層（睫毛、眉）、完整的臉、虹膜（只有第一格）
// 遮罩橫排同上：R＝上層、G＝眼白、B＝虹膜
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch(), p = await b.newPage();
p.on('pageerror', (e) => { process.exitCode = 1; console.log('錯誤', e.message); });
const [face, mask] = await p.evaluate(() => {
  const C = 640, SKIN = '#fddccb', INK = '#4a2230', BROW = '#a85f50';
  const mk = (w, h) => { const o = document.createElement('canvas'); o.width = w; o.height = h; return [o, o.getContext('2d')]; };
  // 兩眼不完全對稱：照立繪各自的位置。s＝-1 是畫面左邊那隻；x 以內眼角為 0、往外為正
  const EYES = [{ s: -1, x: 226 }, { s: 1, x: 414 }];
  const MOODS = [
    { open: 1 },
    { open: 0 },
    { open: 0, joy: 1, mouth: 'laugh', blush: 1.7, brow: -6 },
    { open: 0.9, brow: 7, tilt: 7, mouth: 'firm' },
    { open: 0.86, brow: -5, tilt: -12, mouth: 'sad' },
  ];
  const at = (g, e, f) => { g.save(); g.translate(e.x, 0); g.scale(e.s, 1); f(g); g.restore(); };
  // 上眼皮：內眼角 → 最高點 → 外眼角。open 越小越低
  const lid = (m) => { const y = (v) => 268 - (268 - v) * m.open; return { in: [2, y(243)], a: [14, y(212)], b: [44, y(200)], top: [70, y(200)], c: [112, y(200)], d: [136, y(232)], out: [152, y(258)] }; };
  const upper = (g, L) => { g.moveTo(...L.in); g.bezierCurveTo(...L.a, ...L.b, ...L.top); g.bezierCurveTo(...L.c, ...L.d, ...L.out); };
  function white(g, m) { // 眼白的範圍
    if (m.open < 0.2) return;
    at(g, m.e, () => { const L = lid(m); g.beginPath(); upper(g, L); g.bezierCurveTo(146, 292, 122, 318, 92, 323); g.bezierCurveTo(56, 329, 20, 326, 8, 298); g.bezierCurveTo(2, 280, 0, 262, ...L.in); g.fill(); });
  }
  function lash(g, m) {
    at(g, m.e, () => {
      g.fillStyle = g.strokeStyle = INK; g.lineCap = g.lineJoin = 'round';
      if (m.open < 0.2) { // 閉眼：開心往上彎，眨眼往下彎
        const k = m.joy ? -1 : 1, y = m.joy ? 286 : 282;
        g.beginPath(); g.moveTo(4, y); g.bezierCurveTo(34, y + k * 34, 104, y + k * 38, 152, y - (m.joy ? 2 : 14)); g.bezierCurveTo(106, y + k * (m.joy ? 23 : 53), 34, y + k * (m.joy ? 22 : 46), 4, y); g.fill();
        g.lineWidth = 5; for (const [x, dy, l] of [[136, k * 12, 16], [120, k * 22, 12]]) { g.beginPath(); g.moveTo(x, y + dy); g.quadraticCurveTo(x + 8, y + dy + 5, x + l, y + dy + (m.joy ? 2 : 9)); g.stroke(); }
        return;
      }
      const L = lid(m), grad = g.createLinearGradient(0, 0, 160, 0); grad.addColorStop(0, '#6b3340'); grad.addColorStop(0.35, INK); grad.addColorStop(1, '#3a1826'); g.fillStyle = grad;
      // 內眼角細、中間略粗、往外收成眼尾
      g.beginPath(); upper(g, L); g.lineTo(L.out[0] + 14, L.out[1] + 3);
      g.bezierCurveTo(L.out[0] - 2, L.out[1] - 16, L.d[0] - 4, L.d[1] - 34, L.top[0] + 34, L.top[1] - 12); g.bezierCurveTo(L.top[0] + 6, L.top[1] - 21, L.b[0] - 6, L.b[1] - 15, L.a[0] + 2, L.a[1] - 3); g.bezierCurveTo(8, L.a[1] + 6, 3, L.in[1] - 10, ...L.in); g.fill();
      for (const [x, y, dx, dy, w] of [[L.out[0] - 8, L.out[1] - 16, 16, -8, 5], [L.out[0] - 20, L.out[1] - 31, 13, -11, 5]]) { g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x + dx * 0.6, y + dy * 0.2, x + dx, y + dy); g.quadraticCurveTo(x + dx * 0.3, y + dy * 0.8, x - w - 2, y - 6); g.fill(); }
      g.strokeStyle = '#8b5450'; g.lineWidth = 3; g.beginPath(); g.moveTo(L.out[0] - 2, L.out[1] + 5); g.quadraticCurveTo(142, 284, 128, 302); g.stroke();
      g.strokeStyle = '#7a4648'; g.lineWidth = 3.4; g.beginPath(); g.moveTo(96, 324); g.quadraticCurveTo(66, 330, 34, 326); g.stroke();
      g.strokeStyle = '#c98a78'; g.lineWidth = 3; g.beginPath(); g.moveTo(16, L.a[1] - 26); g.bezierCurveTo(40, L.top[1] - 35, 84, L.top[1] - 36, 116, L.top[1] - 19); g.stroke();
    });
  }
  function brow(g, m) {
    at(g, m.e, () => {
      const d = m.brow ?? 0, t = m.tilt ?? 0, yi = 124 + d + t, yo = 137 + d - t * 0.6; // tilt 正＝眉頭壓低
      g.fillStyle = BROW; g.beginPath(); g.moveTo(-4, yi - 3); g.bezierCurveTo(34, yi - 8, 88, yo - 22, 140, yo); g.bezierCurveTo(90, yo - 12, 36, yi + 2, -3, yi + 4); g.closePath(); g.fill();
    });
  }
  function iris(g) {
    for (const [cx, hx] of [[172, 146], [474, 450]]) {
      const cy = 262, rx = 47, ry = 64, el = (x, y, a, b) => { g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); };
      g.save(); el(cx, cy, rx, ry); g.clip();
      let q = g.createLinearGradient(0, cy - ry, 0, cy + ry); [[0, '#1f3f5c'], [0.3, '#2a6680'], [0.55, '#3f97a6'], [0.8, '#74cbc0'], [1, '#a9ead2']].forEach((s) => q.addColorStop(...s)); g.fillStyle = q; g.fillRect(cx - 80, cy - 80, 160, 160);
      // 下半部的亮弧與放射細紋
      q = g.createRadialGradient(cx, cy + 34, 4, cx, cy + 30, 40); q.addColorStop(0, 'rgba(208,250,226,.75)'); q.addColorStop(1, 'rgba(208,250,226,0)'); g.fillStyle = q; g.fillRect(cx - 80, cy - 10, 160, 90);
      g.strokeStyle = 'rgba(28,84,104,.22)'; g.lineWidth = 2; for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2; g.beginPath(); g.moveTo(cx + Math.cos(a) * 24, cy + 6 + Math.sin(a) * 30); g.lineTo(cx + Math.cos(a) * 43, cy + Math.sin(a) * 59); g.stroke(); }
      q = g.createRadialGradient(cx + 2, cy + 6, 6, cx + 2, cy + 6, 25); q.addColorStop(0, '#12293f'); q.addColorStop(0.62, '#183a52'); q.addColorStop(1, 'rgba(24,58,82,0)'); g.fillStyle = q; g.save(); g.translate(0, cy * -0.22); g.scale(1, 1.22); g.fillRect(cx - 40, cy - 60, 90, 120); g.restore();
      q = g.createLinearGradient(0, cy - ry, 0, cy - 14); q.addColorStop(0, 'rgba(20,34,56,.8)'); q.addColorStop(1, 'rgba(20,34,56,0)'); g.fillStyle = q; g.fillRect(cx - 80, cy - 80, 160, 80); // 上眼皮的影子
      g.restore();
      el(cx, cy, rx - 2.5, ry - 2.5); g.strokeStyle = '#1f4a60'; g.lineWidth = 5; g.stroke();
      g.fillStyle = '#fff'; el(hx, cy - 22, 13, 15); g.fill(); g.fillStyle = 'rgba(255,255,255,.85)'; el(cx + 20, cy + 32, 6.5, 8); g.fill(); g.fillStyle = 'rgba(190,232,240,.55)'; el(cx + 20, cy - 26, 10, 7); g.fill();
    }
  }
  function base(g, m) {
    for (const [x, y] of [[106, 384], [538, 384]]) { const r = 74, q = g.createRadialGradient(x, y, 6, x, y, r), a = 0.24 * (m.blush ?? 1); q.addColorStop(0, `rgba(250,150,132,${a})`); q.addColorStop(1, 'rgba(250,150,132,0)'); g.fillStyle = q; g.save(); g.translate(0, y * 0.4); g.scale(1, 0.6); g.fillRect(x - r, y - r, r * 2, r * 2); g.restore(); }
    // 鼻子只點一下
    g.strokeStyle = '#b06a5c'; g.lineWidth = 4.5; g.lineCap = 'round'; g.beginPath(); g.moveTo(320, 386); g.lineTo(318, 396); g.stroke();
    g.strokeStyle = 'rgba(255,248,240,.9)'; g.lineWidth = 6; g.beginPath(); g.moveTo(313, 352); g.lineTo(312, 370); g.stroke();
    const ink = '#a4534d';
    g.strokeStyle = g.fillStyle = ink;
    const line = (pts, w0) => { g.beginPath(); const [a, c1, c2, z] = pts; g.moveTo(...a); g.bezierCurveTo(...c1, ...c2, ...z); g.bezierCurveTo(c2[0], c2[1] + w0, c1[0], c1[1] + w0, ...a); g.fill(); };
    if (m.mouth === 'laugh') {
      const path = () => { g.beginPath(); g.moveTo(254, 462); g.bezierCurveTo(290, 474, 354, 474, 390, 462); g.bezierCurveTo(392, 506, 360, 548, 322, 548); g.bezierCurveTo(284, 548, 252, 506, 254, 462); g.closePath(); };
      g.fillStyle = '#a23a45'; path(); g.fill(); g.save(); path(); g.clip(); g.fillStyle = '#f0878a'; g.beginPath(); g.ellipse(322, 548, 46, 30, 0, 0, 7); g.fill(); g.fillStyle = '#fffaf5'; g.beginPath(); g.moveTo(250, 455); g.lineTo(394, 455); g.lineTo(384, 482); g.bezierCurveTo(350, 490, 294, 490, 260, 482); g.fill(); g.restore();
      g.strokeStyle = '#7f3340'; g.lineWidth = 4; g.lineJoin = 'round'; path(); g.stroke();
    } else if (m.mouth === 'firm') line([[270, 482], [300, 477], [346, 477], [376, 482]], 7);
    else if (m.mouth === 'sad') line([[276, 490], [300, 476], [344, 476], [370, 490]], 7);
    else line([[258, 470], [290, 488], [354, 488], [388, 470]], 7);
    g.fillStyle = 'rgba(214,120,110,.20)'; if (m.mouth !== 'laugh') { g.beginPath(); g.ellipse(322, 504, 26, 5, 0, 0, 7); g.fill(); } // 下唇的影子
    for (const e of EYES) { const m2 = { ...m, e }, [t, h] = mk(C, C); h.fillStyle = '#fffdfb'; white(h, m2); h.globalCompositeOperation = 'source-atop'; const q = h.createLinearGradient(0, 200, 0, 262); q.addColorStop(0, 'rgba(176,158,186,.85)'); q.addColorStop(1, 'rgba(214,204,220,0)'); h.fillStyle = q; h.fillRect(0, 0, C, C); g.drawImage(t, 0, 0); }
  }
  const n = MOODS.length, [f, F] = mk(C * n, C * 4), [k, K] = mk(C * n, C), layer = (d) => { const [o, g] = mk(C, C); d(g); return o; };
  F.fillStyle = SKIN; F.fillRect(0, 0, C * n, C * 4); F.fillStyle = INK; F.fillRect(0, C, C * n, C); F.fillStyle = '#1f3f5c'; F.fillRect(0, C * 3, C, C);
  const eye = layer(iris), a = (o) => o.getContext('2d').getImageData(0, 0, C, C).data; F.drawImage(eye, 0, C * 3);
  MOODS.forEach((m, i) => {
    const low = layer((g) => base(g, m)), up = layer((g) => EYES.forEach((e) => { lash(g, { ...m, e }); brow(g, { ...m, e }); })), wh = layer((g) => { g.fillStyle = '#fff'; EYES.forEach((e) => white(g, { ...m, e })); });
    const cut = layer((g) => { g.drawImage(eye, 0, 0); g.globalCompositeOperation = 'destination-in'; g.drawImage(wh, 0, 0); });
    F.drawImage(low, i * C, 0); F.drawImage(up, i * C, C); for (const o of [low, cut, up]) F.drawImage(o, i * C, C * 2);
    // 上層的底色跟著最近的筆觸：眉毛區用眉色，避免邊緣滲出深色
    F.globalCompositeOperation = 'destination-over'; F.globalCompositeOperation = 'source-over';
    const [R, G, B, D] = [a(up), a(wh), a(eye), K.createImageData(C, C)]; for (let q = 0; q < R.length; q += 4) { D.data[q] = R[q + 3]; D.data[q + 1] = G[q + 3]; D.data[q + 2] = B[q + 3]; D.data[q + 3] = 255; } K.putImageData(D, i * C, 0);
  });
  // 眉毛所在的橫帶底色改成眉色
  const [f1, F1] = mk(C * n, C); F1.fillStyle = BROW; F1.fillRect(0, 0, C * n, 158); F1.fillStyle = INK; F1.fillRect(0, 158, C * n, C); MOODS.forEach((m, i) => F1.drawImage(layer((g) => EYES.forEach((e) => { lash(g, { ...m, e }); brow(g, { ...m, e }); })), i * C, 0)); F.drawImage(f1, 0, C);
  return [f.toDataURL('image/webp', 0.95), k.toDataURL('image/webp', 1)];
});
const out = (n, u) => writeFileSync(new URL(`../assets/textures/${n}`, import.meta.url), Buffer.from(u.split(',')[1], 'base64'));
out('mione_face.webp', face); out('mione_mask.webp', mask);
await b.close();
