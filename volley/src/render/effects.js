// 擊球特效：落點圈、速度線、效果字、慢動作、瞄準點、真人標記
import * as THREE from 'three';
import { predictLanding } from '../sim/ball.js';

function dashedRingTexture(color) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  // 白色底環＋紅色虛線，木地板上才看得清楚
  g.strokeStyle = '#ffffff';
  g.lineWidth = 30;
  g.beginPath(); g.arc(128, 128, 108, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = color;
  g.lineWidth = 18;
  g.setLineDash([30, 14]);
  g.beginPath(); g.arc(128, 128, 108, 0, Math.PI * 2); g.stroke();
  g.setLineDash([]);
  g.fillStyle = color;
  g.beginPath(); g.arc(128, 128, 16, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function flatDisc(tex, size) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 2;
  return m;
}

export function createEffects(scene, overlay) {
  const ring = flatDisc(dashedRingTexture('#ff2a40'), 1.5);
  ring.position.y = 0.012;
  ring.visible = false;
  scene.add(ring);

  const aimTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.strokeStyle = '#ffffff';
    g.lineWidth = 10;
    g.beginPath(); g.arc(64, 64, 40, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(64, 8); g.lineTo(64, 36); g.moveTo(64, 92); g.lineTo(64, 120);
    g.moveTo(8, 64); g.lineTo(36, 64); g.moveTo(92, 64); g.lineTo(120, 64); g.stroke();
    return new THREE.CanvasTexture(c);
  })();
  const aim = flatDisc(aimTex, 0.7);
  aim.position.y = 0.014;
  aim.visible = false;
  scene.add(aim);

  // 真人頭上的倒三角
  const marker = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.18, 3), new THREE.MeshBasicMaterial({ color: '#ffd23d', toneMapped: false }));
  marker.rotation.x = Math.PI;
  marker.visible = false;
  scene.add(marker);

  // 速度線：從擊球點往外放射的線段
  const LINES = 24;
  const linePos = new Float32Array(LINES * 6);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
  const lineMat = new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, toneMapped: false });
  const lines = new THREE.LineSegments(lineGeo, lineMat);
  lines.frustumCulled = false;
  scene.add(lines);
  let lineAge = 1;

  const fx = {
    ring,
    timeScale: 1,
    slowLeft: 0, // 真實秒數
    onEvent(e, m) {
      if (e.type !== 'hit') return;
      const p = m.players.find((q) => q.id === e.playerId);
      if (e.kind === 'spike' || (e.kind === 'serve' && m.jumpServe)) {
        const b = m.ball.pos;
        const v = m.ball.vel;
        const vl = Math.hypot(v.x, v.y, v.z) || 1;
        for (let i = 0; i < LINES; i++) {
          // 沿球的反方向散開
          const a = (i / LINES) * Math.PI * 2;
          const r1 = 0.25, r2 = 0.9 + 0.6 * ((i * 7) % 5) / 5;
          const ox = Math.cos(a), oy = Math.sin(a);
          const bx = -v.x / vl, by = -v.y / vl, bz = -v.z / vl;
          linePos.set([
            b.x + ox * r1 * 0.5, b.y + oy * r1, b.z + ox * r1,
            b.x + bx * r2 + ox * r2 * 0.4, b.y + by * r2 + oy * r2 * 0.6, b.z + bz * r2 + ox * r2 * 0.4,
          ], i * 6);
        }
        lineGeo.attributes.position.needsUpdate = true;
        lineAge = 0;
      }
      if (e.kind === 'spike' && e.quality >= 0.8) fx.pop('咚！');
      if (e.kind === 'spike' && p?.isHuman && e.quality >= 0.9) {
        fx.timeScale = 0.3;
        fx.slowLeft = 0.4;
      }
    },
    pop(text) {
      const d = document.createElement('div');
      d.className = 'fx-pop';
      d.textContent = text;
      overlay.appendChild(d);
      setTimeout(() => d.remove(), 900);
    },
    /** @param realDt 真實影格時間（不受慢動作影響） */
    update(m, realDt, human) {
      if (fx.slowLeft > 0) {
        fx.slowLeft -= realDt;
        if (fx.slowLeft <= 0) fx.timeScale = 1;
      }
      const land = m.phase === 'rally' ? predictLanding(m.ball) : null;
      ring.visible = !!land;
      if (land) {
        ring.position.x = land.x;
        ring.position.z = land.z;
        const s = 0.6 + Math.min(1.4, m.ball.pos.y * 0.18);
        ring.scale.set(s, s, s);
      }
      if (human) {
        marker.visible = true;
        marker.position.set(human.pos.x, human.pos.y + 2.05 + Math.sin(m.time * 4) * 0.05, human.pos.z);
        aim.visible = !!human.aim;
        if (human.aim) aim.position.set(human.aim.x, 0.014, human.aim.z);
      } else {
        marker.visible = aim.visible = false;
      }
      lineAge += realDt;
      lineMat.opacity = Math.max(0, 1 - lineAge / 0.3);
      lines.visible = lineMat.opacity > 0;
    },
  };
  return fx;
}
