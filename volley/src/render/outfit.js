// 執行期用 canvas 畫的角色貼圖：臉（五種表情）、球衣、球褲
import * as THREE from 'three';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function toTexture(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false; // 與 glTF 的 UV 一致
  t.anisotropy = 8;
  return t;
}

const shadeHex = (hex, k) => `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`;

// 臉的 UV：x ∈ [-9, 9] 公分、y ∈ [140.5, 158.5] 公分 → 512×512
const S = 768;
const fx = (cm) => ((cm + 9) / 18) * S;
const fy = (cm) => (1 - (cm - 140.5) / 18) * S;
const cm = (v) => (v / 18) * S;

function eye(g, side, info, mood) {
  const x = fx(side * 3.45), y = fy(149.25);
  const w = cm(1.86), h = cm(1.95);
  const lash = shadeHex(info.hairColor, 0.32);
  g.save();
  g.translate(x, y);
  g.scale(side, 1); // 以左眼為準，另一眼鏡射：+x 為眼尾
  g.lineCap = 'round';
  if (mood === 'blink' || mood === 'happy') {
    const up = mood === 'happy' ? -1 : 1;
    g.strokeStyle = lash;
    g.lineWidth = cm(0.34);
    g.beginPath();
    g.moveTo(-w * 0.95, h * 0.28);
    g.quadraticCurveTo(0, h * (0.28 + 0.62 * up), w * 1.05, h * 0.18);
    g.stroke();
    g.restore();
    return;
  }
  const squint = mood === 'focus' ? 0.8 : mood === 'sad' ? 0.88 : 1;
  const shape = () => {
    g.beginPath();
    g.moveTo(-w, h * 0.12);
    g.bezierCurveTo(-w * 0.8, -h * 1.05 * squint, w * 0.55, -h * 1.25 * squint, w * 1.08, -h * 0.18);
    g.bezierCurveTo(w * 1.0, h * 0.72, w * 0.55, h * 1.02, 0, h * 1.02);
    g.bezierCurveTo(-w * 0.6, h * 1.02, -w * 0.95, h * 0.65, -w, h * 0.12);
    g.closePath();
  };
  // 眼白
  shape();
  g.fillStyle = '#ffffff';
  g.fill();
  g.save();
  shape();
  g.clip();
  // 虹膜：上深下淺
  const iris = g.createLinearGradient(0, -h, 0, h);
  iris.addColorStop(0, shadeHex(info.eye, 0.22));
  iris.addColorStop(0.45, info.eye);
  iris.addColorStop(1, `#${new THREE.Color(info.eye).lerp(new THREE.Color('#ffffff'), 0.55).getHexString()}`);
  g.fillStyle = iris;
  g.beginPath(); g.ellipse(-w * 0.02, h * 0.02, w * 0.74, h * 1.02, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = shadeHex(info.eye, 0.25);
  g.lineWidth = cm(0.1);
  g.stroke();
  // 瞳孔
  g.fillStyle = shadeHex(info.eye, 0.1);
  g.beginPath(); g.ellipse(-w * 0.02, h * 0.0, w * 0.3, h * 0.46, 0, 0, Math.PI * 2); g.fill();
  // 上眼瞼的影子
  g.fillStyle = 'rgba(70, 50, 100, 0.28)';
  g.beginPath(); g.ellipse(0, -h * 1.02 * squint, w * 1.3, h * 0.5, 0, 0, Math.PI * 2); g.fill();
  g.restore();
  // 高光（兩眼同一側，所以要抵消鏡射）
  g.fillStyle = '#ffffff';
  g.beginPath(); g.ellipse(-side * w * 0.3, -h * 0.4, w * 0.24, h * 0.27, 0, 0, Math.PI * 2); g.fill();
  g.globalAlpha = 0.85;
  g.beginPath(); g.ellipse(side * w * 0.28, h * 0.48, w * 0.12, h * 0.13, 0, 0, Math.PI * 2); g.fill();
  g.globalAlpha = 1;
  // 上睫毛：中間粗、眼尾翹
  g.fillStyle = lash;
  g.beginPath();
  g.moveTo(-w * 1.05, h * 0.2);
  g.bezierCurveTo(-w * 0.82, -h * 1.12 * squint, w * 0.55, -h * 1.32 * squint, w * 1.34, -h * 0.34);
  g.lineTo(w * 1.5, -h * 0.62);
  g.bezierCurveTo(w * 0.7, -h * 1.62 * squint, -w * 0.85, -h * 1.48 * squint, -w * 1.05, h * 0.2);
  g.fill();
  // 下睫毛
  g.strokeStyle = lash;
  g.lineWidth = cm(0.09);
  g.beginPath(); g.moveTo(w * 0.2, h * 1.05); g.quadraticCurveTo(w * 0.75, h * 0.98, w * 0.98, h * 0.45); g.stroke();
  // 雙眼皮
  g.globalAlpha = 0.55;
  g.lineWidth = cm(0.08);
  g.beginPath(); g.moveTo(-w * 0.55, -h * 1.32 * squint); g.quadraticCurveTo(w * 0.35, -h * 1.75 * squint, w * 1.05, -h * 0.98); g.stroke();
  g.restore();
}

function brow(g, side, info, mood) {
  g.save();
  g.translate(fx(side * 3.5), fy(152.0));
  g.scale(side, 1);
  g.strokeStyle = shadeHex(info.hairColor, 0.55);
  g.lineCap = 'round';
  g.lineWidth = cm(0.24);
  const tilt = { focus: 0.55, sad: -0.6, happy: -0.12 }[mood] ?? 0.08;
  const lift = { happy: -0.35, focus: 0.35 }[mood] ?? 0;
  g.beginPath();
  g.moveTo(cm(-1.6), cm(0.15 + tilt * 0.6 + lift));
  g.quadraticCurveTo(cm(0.1), cm(-0.42 + lift), cm(1.75), cm(0.1 - tilt * 0.45 + lift));
  g.stroke();
  g.restore();
}

function mouth(g, info, mood) {
  const x = fx(0), y = fy(144.35);
  g.lineCap = 'round';
  g.strokeStyle = '#a8483f';
  g.lineWidth = cm(0.13);
  g.beginPath();
  if (mood === 'happy') {
    g.moveTo(x - cm(1.25), y - cm(0.2));
    g.quadraticCurveTo(x, y - cm(0.02), x + cm(1.25), y - cm(0.2));
    g.quadraticCurveTo(x + cm(0.85), y + cm(1.15), x, y + cm(1.15));
    g.quadraticCurveTo(x - cm(0.85), y + cm(1.15), x - cm(1.25), y - cm(0.2));
    g.closePath();
    g.fillStyle = '#8c2f38'; g.fill();
    g.save(); g.clip();
    g.fillStyle = '#f08a86'; g.beginPath(); g.ellipse(x, y + cm(1.15), cm(0.8), cm(0.5), 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff'; g.fillRect(x - cm(1), y - cm(0.3), cm(2), cm(0.36));
    g.restore();
  } else if (mood === 'focus') {
    g.moveTo(x - cm(0.7), y + cm(0.05)); g.quadraticCurveTo(x, y - cm(0.16), x + cm(0.7), y + cm(0.05));
  } else if (mood === 'sad') {
    g.moveTo(x - cm(0.65), y + cm(0.2)); g.quadraticCurveTo(x, y - cm(0.25), x + cm(0.65), y + cm(0.2));
  } else {
    g.moveTo(x - cm(0.75), y - cm(0.06)); g.quadraticCurveTo(x, y + cm(0.26), x + cm(0.75), y - cm(0.06));
  }
  g.stroke();
}

/** 精細版的臉：五官是立體的，這裡只畫膚色變化。座標與 blender/hero_face.py 一致 */
export function heroFaceTexture(info) {
  const [c, g] = canvas(S, S);
  g.fillStyle = info.skin;
  g.fillRect(0, 0, S, S);
  const glow = (x, y, rx, ry, rgb, a) => {
    g.save();
    g.translate(fx(x), fy(y)); g.scale(1, ry / rx);
    const r = g.createRadialGradient(0, 0, 0, 0, 0, cm(rx));
    r.addColorStop(0, `rgba(${rgb},${a})`); r.addColorStop(0.5, `rgba(${rgb},${a * 0.45})`); r.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = r; g.fillRect(-S, -S, 2 * S, 2 * S);
    g.restore();
  };
  for (const s of [-1, 1]) {
    glow(s * 4.15, 146.4, 1.9, 1.15, '255,120,112', 0.26); // 腮紅
    glow(s * 3.4, 150.0, 2.4, 0.7, '230,130,116', 0.12); // 眼影
    glow(s * 7.6, 149, 1.4, 2.4, '240,120,104', 0.3); // 耳朵透紅
  }
  glow(0, 146.7, 0.55, 0.34, '236,120,104', 0.34); // 鼻頭
  glow(0.05, 147.35, 0.17, 0.22, '255,255,255', 0.7); // 鼻尖高光
  // 嘴唇
  const MW = 1.18, lip = (x) => 144.25 - 0.09 * Math.exp(-((x / MW / 0.22) ** 2)) + 0.10 * (x / MW) ** 2;
  const xs = Array.from({ length: 41 }, (_, i) => (-1 + i / 20) * MW * 0.98);
  const arch = (x) => Math.max(0, 1 - (x / MW) ** 2) ** 0.6;
  g.save();
  g.filter = `blur(${cm(0.07)}px)`;
  g.beginPath();
  xs.forEach((x, i) => g[i ? 'lineTo' : 'moveTo'](fx(x), fy(lip(x) + 0.26 * arch(x) * (1 - 0.35 * Math.exp(-((x / 0.18) ** 2))))));
  for (const x of [...xs].reverse()) g.lineTo(fx(x), fy(lip(x) - 0.42 * arch(x)));
  g.closePath();
  g.fillStyle = 'rgba(228,112,106,0.30)'; g.fill();
  g.restore();
  // 唇縫：中間細、兩端稍重的一筆
  const gap = (x) => 0.17 * Math.sqrt(Math.max(0, 1 - (x / MW) ** 2)) + 0.05; // 貼圖對應的是微張的嘴，要塗到開口外緣才看得到
  g.beginPath();
  xs.forEach((x, i) => g[i ? 'lineTo' : 'moveTo'](fx(x), fy(lip(x) + gap(x))));
  for (const x of [...xs].reverse()) g.lineTo(fx(x), fy(lip(x) - gap(x)));
  g.closePath(); g.fillStyle = 'rgba(150,54,54,0.9)'; g.fill();
  glow(0, 143.93, 0.42, 0.09, '255,244,240', 0.55); // 下唇的光
  return toTexture(c);
}

/** 虹膜：放射狀纖維、外圈深色環、下半部透光。背景透明 */
export function irisTexture(info) {
  const n = 512, [c, g] = canvas(n, n), R = n / 2;
  const eyeColor = new THREE.Color(info.eye), mixTo = (to, k) => `#${eyeColor.clone().lerp(new THREE.Color(to), k).getHexString()}`;
  g.translate(R, R);
  g.beginPath(); g.arc(0, 0, R - 1, 0, Math.PI * 2); g.clip();
  const base = g.createLinearGradient(0, -R, 0, R);
  base.addColorStop(0, shadeHex(info.eye, 0.16)); base.addColorStop(0.42, shadeHex(info.eye, 0.62)); base.addColorStop(0.72, info.eye); base.addColorStop(1, mixTo('#eaffd8', 0.62));
  g.fillStyle = base; g.fillRect(-R, -R, n, n);
  let seed = info.number * 97 + 13;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 260; i++) {
    const a = rnd() * Math.PI * 2, r0 = R * (0.36 + rnd() * 0.12), r1 = R * (0.62 + rnd() * 0.3), light = rnd() > 0.45;
    g.globalAlpha = 0.10 + rnd() * 0.22;
    g.strokeStyle = light ? mixTo('#f4ffe0', 0.7) : shadeHex(info.eye, 0.2);
    g.lineWidth = 1 + rnd() * 2.6;
    g.beginPath(); g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); g.lineTo(Math.cos(a + 0.04) * r1, Math.sin(a + 0.04) * r1); g.stroke();
  }
  g.globalAlpha = 1;
  // 下半圈的光
  const glow = g.createRadialGradient(0, R * 0.62, 0, 0, R * 0.62, R * 0.62);
  glow.addColorStop(0, 'rgba(236,255,214,0.62)'); glow.addColorStop(1, 'rgba(236,255,214,0)');
  g.fillStyle = glow; g.fillRect(-R, -R, n, n);
  // 瞳孔與邊緣
  const pupil = g.createRadialGradient(0, 0, R * 0.26, 0, 0, R * 0.42);
  pupil.addColorStop(0, shadeHex(info.eye, 0.05)); pupil.addColorStop(0.7, shadeHex(info.eye, 0.09)); pupil.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = pupil; g.beginPath(); g.arc(0, 0, R * 0.42, 0, 7); g.fill();
  const ring = g.createRadialGradient(0, 0, R * 0.76, 0, 0, R);
  ring.addColorStop(0, 'rgba(10,26,20,0)'); ring.addColorStop(0.75, 'rgba(10,26,20,0.72)'); ring.addColorStop(1, 'rgba(10,22,18,0.95)');
  g.fillStyle = ring; g.fillRect(-R, -R, n, n);
  return toTexture(c);
}

/** 車縫線：一排虛線，旁邊帶一道淡淡的壓痕 */
function stitch(g, pts, u, tint = 'rgba(255,255,255,0.55)') {
  const path = (dy) => { g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y + dy)); };
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(0,20,10,0.22)'; g.lineWidth = u * 0.22; path(u * 0.14); g.stroke();
  g.strokeStyle = tint; g.lineWidth = u * 0.11; g.setLineDash([u * 0.32, u * 0.20]); path(0); g.stroke();
  g.restore();
}

export const MOODS = ['normal', 'blink', 'happy', 'focus', 'sad'];

export function faceTexture(info, mood) {
  const [c, g] = canvas(S, S);
  g.fillStyle = info.skin;
  g.fillRect(0, 0, S, S);
  for (const s of [-1, 1]) { // 腮紅
    const r = g.createRadialGradient(fx(s * 4.6), fy(146.6), 0, fx(s * 4.6), fy(146.6), cm(1.9));
    r.addColorStop(0, mood === 'happy' ? 'rgba(255,120,110,0.5)' : 'rgba(255,130,115,0.32)');
    r.addColorStop(1, 'rgba(255,130,115,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, S, S);
  }
  for (const s of [-1, 1]) { eye(g, s, info, mood); brow(g, s, info, mood); }
  g.fillStyle = 'rgba(190,95,80,0.55)'; // 鼻影
  g.beginPath(); g.ellipse(fx(0.22), fy(146.25), cm(0.2), cm(0.13), 0.4, 0, Math.PI * 2); g.fill();
  mouth(g, info, mood);
  return toTexture(c);
}

/** 原創隊徽：朝霧＝霧中的山，紫電＝菱形閃電 */
export function drawCrest(g, x, y, r, style) {
  g.save();
  g.translate(x, y);
  if (style.crest === 'mist') {
    g.fillStyle = style.trim;
    g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(0, 0, r * 0.88, 0, Math.PI * 2); g.clip();
    g.fillStyle = '#d6f2e4'; g.fillRect(-r, -r, 2 * r, 2 * r);
    g.fillStyle = style.accent; g.beginPath(); g.arc(r * 0.25, -r * 0.3, r * 0.26, 0, Math.PI * 2); g.fill();
    g.fillStyle = style.jersey; g.beginPath(); g.moveTo(-r, r * 0.6); g.lineTo(-r * 0.2, -r * 0.42); g.lineTo(r * 0.3, r * 0.2); g.lineTo(r * 0.55, -r * 0.06); g.lineTo(r, r * 0.6); g.fill();
    g.fillStyle = style.dark; g.fillRect(-r, r * 0.5, 2 * r, r);
    g.fillStyle = '#ffffff'; g.fillRect(-r * 0.7, r * 0.2, r * 1.0, r * 0.1); g.fillRect(-r * 0.2, r * 0.4, r * 1.1, r * 0.1);
  } else {
    const dia = (k) => { g.beginPath(); g.moveTo(0, -r * k); g.lineTo(r * k * 0.86, 0); g.lineTo(0, r * k); g.lineTo(-r * k * 0.86, 0); g.closePath(); };
    g.fillStyle = style.trim; dia(1.08); g.fill();
    g.fillStyle = style.dark; dia(0.9); g.fill();
    g.fillStyle = style.accent;
    g.beginPath(); g.moveTo(r * 0.2, -r * 0.66); g.lineTo(-r * 0.36, r * 0.1); g.lineTo(-r * 0.04, r * 0.1); g.lineTo(-r * 0.2, r * 0.66); g.lineTo(r * 0.38, -r * 0.12); g.lineTo(r * 0.05, -r * 0.12); g.closePath(); g.fill();
  }
  g.restore();
}

const NUM_FONT = '"Arial Narrow", "Impact", "Haettenschweiler", "Arial Black", sans-serif';
function number(g, n, x, y, size, fill, line) {
  g.save();
  g.translate(x, y);
  g.font = `900 ${size}px ${NUM_FONT}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = size * 0.13;
  g.strokeStyle = line; g.strokeText(String(n), 0, 0);
  g.fillStyle = fill; g.fillText(String(n), 0, 0);
  g.restore();
}

// 球衣 UV：前後各半張，x ∈ [-27, 27]、y ∈ [84, 133] 公分
/** @param fine 精細版：解析度較高、加上車縫線 */
export function jerseyTexture(style, info, fine = false) {
  const W = 1024, H = 930, k = fine ? 1.75 : 1;
  const [c, g] = canvas(W * 2 * k, H * k);
  g.scale(k, k);
  const X = (v) => ((v + 27) / 54) * W;
  const Y = (v) => (1 - (v - 84) / 49) * H;
  const u = W / 54;
  for (const back of [0, 1]) {
    g.save();
    g.translate(back * W, 0);
    g.beginPath(); g.rect(0, 0, W, H); g.clip();
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, style.jersey); grad.addColorStop(0.62, style.jersey); grad.addColorStop(1, style.dark);
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    if (style.plain) { /* 裁判：素色 */ } else if (style.crest === 'mist') {
      // 朝霧：下襬層層的霧與山稜
      for (let i = 0; i < 4; i++) {
        g.globalAlpha = 0.16 + i * 0.07;
        g.fillStyle = i % 2 ? style.trim : style.dark;
        g.beginPath(); g.moveTo(0, H);
        for (let x = 0; x <= W; x += 16) g.lineTo(x, Y(101 - i * 4.2) + Math.sin(x * 0.011 + i * 1.7 + back) * 26 + Math.sin(x * 0.027 + i) * 10);
        g.lineTo(W, H); g.fill();
      }
      g.globalAlpha = 1;
    } else {
      // 紫電：斜切的電光
      g.fillStyle = style.dark;
      g.beginPath(); g.moveTo(X(-27), Y(108)); g.lineTo(X(-3), Y(98)); g.lineTo(X(-6), Y(104)); g.lineTo(X(27), Y(90)); g.lineTo(X(27), Y(80)); g.lineTo(X(-27), Y(80)); g.fill();
      g.strokeStyle = style.accent; g.lineWidth = u * 0.7; g.lineJoin = 'miter';
      g.beginPath(); g.moveTo(X(-27), Y(108)); g.lineTo(X(-3), Y(98)); g.lineTo(X(-6), Y(104)); g.lineTo(X(27), Y(90)); g.stroke();
    }
    // 肩線、側邊與袖口
    g.fillStyle = style.trim;
    for (const s of [-1, 1]) {
      g.fillRect(X(s * 25.6) - u * 1.1, 0, u * 2.2, H);
      g.save(); g.globalAlpha = 0.9;
      g.beginPath(); g.moveTo(X(s * 8), Y(131.5)); g.lineTo(X(s * 24.2), Y(130.2)); g.lineTo(X(s * 24.2), Y(129.2)); g.lineTo(X(s * 8), Y(130.4)); g.fill();
      g.restore();
    }
    if (fine) {
      const hem = (dy) => Array.from({ length: 28 }, (_, i) => { const x = -27 + i * 2; return [X(x), Y(86.2 + 0.010 * x * x + dy)]; });
      stitch(g, hem(1.5), u); stitch(g, hem(1.9), u);
      for (const s of [-1, 1]) {
        for (const d of [23.4, 23.0]) stitch(g, [[X(s * d), Y(134)], [X(s * d), Y(112)]], u, 'rgba(255,255,255,0.5)');
        stitch(g, [[X(s * 12.6), Y(132)], [X(s * 13.4), Y(124)], [X(s * 14.6), Y(117)]], u, 'rgba(210,255,230,0.42)'); // 袖襱
        stitch(g, [[X(s * 12.9), Y(116)], [X(s * 12.4), Y(104)], [X(s * 15.4), Y(88)]], u, 'rgba(210,255,230,0.30)'); // 側片
      }
    }
    const line = style.crest === 'mist' ? style.dark : '#1d1038';
    if (style.plain) { g.restore(); continue; }
    if (!back) {
      number(g, info.number, X(0), Y(110.5), u * 11.5, style.number, line);
      drawCrest(g, X(6.6), Y(121.6), u * 2.1, style);
      g.fillStyle = style.trim;
      g.font = `900 ${u * 2.1}px ${NUM_FONT}`;
      g.textAlign = 'center';
      g.fillText(style.roman, X(-4.4), Y(121));
    } else {
      number(g, info.number, X(0), Y(110), u * 17, style.number, line);
      g.fillStyle = style.trim;
      g.font = `900 ${u * 2.7}px ${NUM_FONT}`;
      g.textAlign = 'center';
      g.fillText(info.roman, X(0), Y(120.4));
    }
    g.restore();
  }
  return toTexture(c);
}

export function shortsTexture(style, info, fine = false) {
  const W = 512, H = 500, k = fine ? 2 : 1;
  const [c, g] = canvas(W * 2 * k, H * k);
  g.scale(k, k);
  g.fillStyle = style.shorts; g.fillRect(0, 0, W * 2, H);
  const u = W / 40;
  for (const back of [0, 1]) {
    for (const s of [-1, 1]) {
      const x = back * W + (s * 15.6 + 20) * u;
      g.fillStyle = style.jersey; g.fillRect(x - u * 1.6, 0, u * 3.2, H);
      g.fillStyle = style.trim; g.fillRect(x - s * u * 2.2 - u * 0.3, 0, u * 0.6, H);
    }
    if (fine) for (const dy of [1.6, 2.0]) {
      const at = (x) => [back * W + (x + 20) * u, (1 - (66 + 0.05 * Math.abs(x) + dy - 62) / 39) * H];
      stitch(g, [at(-19), at(0), at(19)], u, 'rgba(190,230,210,0.5)');
    }
    if (!back && !style.plain) number(g, info.number, (12.2) * u, H * 0.68, u * 4.6, style.number, style.shorts);
  }
  return toTexture(c);
}
