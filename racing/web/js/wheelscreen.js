// 方向盤螢幕：檔位、速度、與最佳圈的差距、ERS 電量。畫在小 canvas 上當發光貼圖，最多每 100 ms 重畫一次。
import * as THREE from 'three';

const W = 256, H = 144; // 螢幕實際比例約 0.10 × 0.056 m
const INTERVAL = 100;

export class WheelScreen {
  constructor(makeCanvas) {
    this.canvas = makeCanvas(W, H);
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.flipY = false; // 螢幕網格的 v 方向和 canvas 一致
    this.last = -Infinity;
    this.key = '';
  }

  /** delta：與最佳圈的即時差距（秒），沒有就傳 NaN */
  update(car, now, delta = NaN) {
    if (now - this.last < INTERVAL) return;
    this.last = now;
    const pt = car.powertrain;
    const gear = pt.gear < 0 ? 'R' : pt.gear === 0 ? 'N' : String(pt.gear);
    const speed = Math.round(car.speedKmh);
    const ers = Math.round(car.ersFraction * 100);
    const dTxt = Number.isFinite(delta) ? (delta >= 0 ? '+' : '−') + Math.abs(delta).toFixed(2) : '--.--';
    const mode = pt.ersDeploying ? 1 : pt.ersHarvesting ? 2 : 0;
    const max = (pt.spec && pt.spec.maxRpm) || 12500;
    const rpm = Math.min(1, Math.max(0, (pt.rpm - 4000) / (max - 4000)));
    const key = `${gear}|${speed}|${ers}|${dTxt}|${mode}|${Math.round(rpm * 12)}`;
    if (key === this.key) return; // 內容沒變就不重新上傳貼圖
    this.key = key;
    const c = this.ctx;
    c.fillStyle = '#02060a';
    c.fillRect(0, 0, W, H);
    // 上方轉速燈條
    for (let i = 0; i < 12; i++) {
      const on = rpm * 12 > i;
      c.fillStyle = on ? (i < 4 ? '#22e07a' : i < 8 ? '#ff3b3b' : '#4aa8ff') : '#0d1820';
      c.fillRect(8 + i * 20, 6, 16, 8);
    }
    c.textBaseline = 'middle';
    // 中央檔位
    c.textAlign = 'center';
    c.fillStyle = '#ffffff';
    c.font = '800 76px sans-serif';
    c.fillText(gear, W / 2, 70);
    // 左：速度
    c.textAlign = 'left';
    c.font = '700 30px sans-serif';
    c.fillText(String(speed), 10, 52);
    c.font = '600 14px sans-serif';
    c.fillStyle = '#7fa3b8';
    c.fillText('KM/H', 12, 76);
    // 右：與最佳圈差距
    c.textAlign = 'right';
    c.font = '700 24px sans-serif';
    c.fillStyle = !Number.isFinite(delta) ? '#7fa3b8' : delta >= 0 ? '#ffb020' : '#30e070';
    c.fillText(dTxt, W - 10, 52);
    c.font = '600 14px sans-serif';
    c.fillStyle = '#7fa3b8';
    c.fillText('DELTA', W - 12, 76);
    // 下方 ERS 電量
    c.fillStyle = '#0d1820';
    c.fillRect(10, 112, W - 20, 18);
    c.fillStyle = mode === 1 ? '#ffd23a' : mode === 2 ? '#3ad1ff' : '#d8e6ee';
    c.fillRect(10, 112, (W - 20) * car.ersFraction, 18);
    c.textAlign = 'left';
    c.font = '700 13px sans-serif';
    c.fillStyle = '#02060a';
    c.fillText(`ERS ${ers}%`, 14, 122);
    this.texture.needsUpdate = true;
  }
}
