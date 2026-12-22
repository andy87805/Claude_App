// 方向盤面板：標籤、旋鈕刻度與按鍵色塊畫在一張 canvas 上（載入時畫一次）。
// 位置要和 blender/car_cockpit.py 的 BUTTONS、ROTARIES、FACE_* 一致。
const N = 1024, FX = 0.112, Z0 = -0.086, Z1 = 0.082;
const SWATCHES = ['#050505', '#c01818', '#129a48', '#1f5fd0', '#e8b010', '#d8d8d4', '#e06010', '#55585c'];
const LABELS = [
  [-0.090, 0.058, 'PIT', '#ff5a4a'], [0.090, 0.058, 'DRS', '#4be07e'], [-0.088, 0.036, 'RADIO', '#7db2ff'], [0.088, 0.036, 'OT', '#ffd24a'],
  [-0.072, 0.010, 'BB+', '#fff'], [0.072, 0.010, 'BB−', '#ffa35a'], [-0.052, -0.012, 'MARK', '#ffd24a'], [0.052, -0.012, 'CHG', '#7db2ff'],
  [-0.026, -0.016, 'ACK', '#ccc'], [0.026, -0.016, 'N', '#ff5a4a'], [-0.030, -0.066, 'P1', '#4be07e'], [0.030, -0.066, 'DRK', '#fff'],
];
const ROTARY = [[-0.056, -0.043, 0.0135, 'DIFF', 12], [0, -0.043, 0.015, 'STRAT', 12], [0.056, -0.043, 0.0135, 'TYRE', 10]];

export function drawWheelFace(makeCanvas) {
  const cv = makeCanvas(N, N), c = cv.getContext('2d');
  const X = (x) => (x / (2 * FX) + 0.5) * N, Y = (z) => 0.75 * N * (1 - (z - Z0) / (Z1 - Z0)), S = N / (2 * FX);
  c.fillStyle = '#0b0c0e'; c.fillRect(0, 0, N, N);
  // 面板的霧面碳纖維底
  for (let y = 0; y < 768; y += 8) for (let x = 0; x < N; x += 8) { c.fillStyle = ((x - y) / 8 & 3) < 2 ? '#101215' : '#08090b'; c.fillRect(x, y, 8, 8); }
  c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const [x, z, t, col] of LABELS) {
    c.strokeStyle = col; c.lineWidth = 4; c.beginPath(); c.arc(X(x), Y(z), 0.0095 * S, 0, 7); c.stroke();
    c.fillStyle = '#eceff2'; c.font = '700 21px sans-serif'; c.fillText(t, X(x), Y(z) + 0.0132 * S);
  }
  for (const [x, z, r, t, n] of ROTARY) {
    c.fillStyle = '#e6e9ec';
    for (let i = 0; i < n; i++) {
      const a = Math.PI * (0.75 + 1.5 * i / (n - 1)), R = (r + 0.0048) * S;
      c.font = '700 15px sans-serif'; c.fillText(String(i + 1), X(x) + Math.cos(a) * R, Y(z) + Math.sin(a) * R);
    }
    c.font = '800 20px sans-serif'; c.fillStyle = '#ffb347'; c.fillText(t, X(x), Y(z) + (r + 0.0062) * S);
  }
  c.fillStyle = '#eceff2'; c.font = 'italic 900 26px sans-serif'; c.fillText('AF-26', X(0), Y(-0.0745));
  SWATCHES.forEach((s, i) => { c.fillStyle = s; c.fillRect(i * N / 8, 768, N / 8, 256); });
  return cv;
}
