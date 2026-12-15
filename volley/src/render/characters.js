// 替代角色：由膠囊與球體組成的原創女生球員（之後會換成 VRoid 模型）
import * as THREE from 'three';
import { toonMaterial, addOutline } from './toon.js';

export const TEAM_STYLE = [
  { name: '朝霧', jersey: '#2f9e6b', trim: '#ffffff', shorts: '#1d5e41', number: '#ffffff' },
  { name: '紫電', jersey: '#7a46c2', trim: '#ffd23d', shorts: '#3d2366', number: '#ffd23d' },
];
const SKIN = '#ffd9c2';

function part(geo, color, parent, { x = 0, y = 0, z = 0, outline = 0.012 } = {}) {
  const m = new THREE.Mesh(geo, typeof color === 'string' ? toonMaterial(color) : color);
  m.position.set(x, y, z);
  m.castShadow = true;
  if (outline) addOutline(m, outline);
  parent.add(m);
  return m;
}

function pivot(parent, x, y, z) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

function numberTexture(n, color) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.font = 'bold 96px "Arial Black", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(n), 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 肢體：從關節往下長的膠囊
function limb(parent, len, r, color, outline = 0.01) {
  const geo = new THREE.CapsuleGeometry(r, len - 2 * r, 6, 12);
  return part(geo, color, parent, { y: -len / 2, outline });
}

/**
 * 角色面向本地 +x；root 位置＝腳底。
 * @param {{team:number, number:number, hairColor:string, hairStyle?:'ponytail'|'short'}} opt
 */
export function createCharacter({ team, number, hairColor, hairStyle = 'ponytail' }) {
  const style = TEAM_STYLE[team];
  const root = new THREE.Group();
  const body = pivot(root, 0, 0, 0); // 魚躍時整個身體旋轉
  const hips = pivot(body, 0, 0.92, 0);

  // 軀幹與球衣
  const torso = part(new THREE.CapsuleGeometry(0.15, 0.3, 6, 16), style.jersey, hips, { y: 0.27, outline: 0.012 });
  torso.scale.set(0.85, 1, 1.15);
  part(new THREE.CylinderGeometry(0.175, 0.18, 0.18, 16), style.shorts, hips, { y: 0.02 });
  part(new THREE.TorusGeometry(0.085, 0.018, 6, 16), style.trim, hips, { y: 0.5, outline: 0 }).rotation.x = Math.PI / 2;
  const numMat = new THREE.MeshBasicMaterial({ map: numberTexture(number, style.number), transparent: true, depthWrite: false });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), numMat);
  back.position.set(-0.135, 0.3, 0);
  back.rotation.y = -Math.PI / 2;
  hips.add(back);
  const front = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.12), numMat);
  front.position.set(0.135, 0.36, 0.06);
  front.rotation.y = Math.PI / 2;
  hips.add(front);

  // 頭與頭髮
  const neck = pivot(hips, 0, 0.5, 0);
  part(new THREE.CylinderGeometry(0.045, 0.05, 0.08, 10), SKIN, neck, { y: 0.03, outline: 0 });
  const head = pivot(neck, 0, 0.17, 0);
  part(new THREE.SphereGeometry(0.115, 24, 16), SKIN, head, { outline: 0.01 });
  const hair = part(new THREE.SphereGeometry(0.128, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.62), hairColor, head, { y: 0.012, x: -0.012, outline: 0.01 });
  hair.rotation.z = 0.25;
  // 瀏海
  part(new THREE.BoxGeometry(0.04, 0.05, 0.2), hairColor, head, { x: 0.1, y: 0.075, outline: 0 }).rotation.z = -0.4;
  // 眼睛
  for (const z of [-0.042, 0.042]) {
    part(new THREE.CapsuleGeometry(0.014, 0.018, 4, 8), '#2b2140', head, { x: 0.105, y: 0.0, z, outline: 0 });
  }
  if (hairStyle === 'ponytail') {
    part(new THREE.SphereGeometry(0.03, 10, 8), style.trim, head, { x: -0.11, y: 0.06, outline: 0 });
    const tail = pivot(head, -0.13, 0.05, 0);
    limb(tail, 0.24, 0.045, hairColor).rotation.z = -0.35;
    root.userData.tail = tail;
  } else {
    part(new THREE.SphereGeometry(0.13, 20, 12, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.25), hairColor, head, { x: -0.02, y: -0.02, outline: 0.008 });
  }

  // 手臂（肩關節）
  const arms = [];
  for (const side of [-1, 1]) {
    const shoulder = pivot(hips, 0, 0.44, side * 0.2);
    const upper = limb(shoulder, 0.27, 0.042, SKIN);
    part(new THREE.SphereGeometry(0.055, 12, 8), style.jersey, shoulder, { outline: 0.008 });
    const elbow = pivot(shoulder, 0, -0.27, 0);
    limb(elbow, 0.25, 0.036, SKIN);
    upper.userData.side = side;
    arms.push({ shoulder, elbow, side });
  }
  // 腿（髖關節）
  const legs = [];
  for (const side of [-1, 1]) {
    const hip = pivot(hips, 0, -0.02, side * 0.085);
    limb(hip, 0.44, 0.06, SKIN);
    const knee = pivot(hip, 0, -0.44, 0);
    part(new THREE.CylinderGeometry(0.068, 0.068, 0.09, 12), '#f4f4f4', knee, { outline: 0.008 });
    limb(knee, 0.42, 0.05, SKIN);
    part(new THREE.CylinderGeometry(0.056, 0.05, 0.1, 10), '#ffffff', knee, { y: -0.36, outline: 0 });
    const shoe = part(new THREE.CapsuleGeometry(0.045, 0.1, 4, 8), style.trim === '#ffffff' ? '#e9eef2' : '#ffd23d', knee, { x: 0.04, y: -0.44, outline: 0.008 });
    shoe.rotation.z = Math.PI / 2;
    legs.push({ hip, knee, side });
  }

  let runPhase = 0;
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (obj, key, target, k) => { obj[key] = lerp(obj[key], target, k); };

  /**
   * @param {object} p 球員狀態（位置已插值）
   * @param {number} dt 影格時間
   * @param {number} time 比賽時間（判斷擊球動作）
   * @param {object} [extra] { serving: bool }
   */
  function update(p, dt, time, extra = {}) {
    root.position.set(p.pos.x, p.pos.y, p.pos.z);
    root.rotation.y = -p.facing;
    const k = Math.min(1, dt * 14);
    const speed = Math.hypot(p.vel.x, p.vel.z);
    const sinceHit = time - p.hitTime;
    const hitting = p.hitKind && sinceHit >= 0 && sinceHit < 0.4 ? p.hitKind : null;

    // 預設：準備姿勢
    let pose = {
      bodyZ: 0, bodyY: 0, crouch: 0.05,
      arm: [0.35, 0.35], elbow: [-0.5, -0.5], armOut: 0.1,
      hip: [0.2, 0.2], knee: [-0.35, -0.35],
    };

    if (p.state === 'dive' || p.state === 'down') {
      const t = p.state === 'dive' ? Math.min(1, p.stateTime / 0.2) : 1;
      pose = { bodyZ: -Math.PI / 2 * 0.92 * t, bodyY: 0, crouch: 0.75 * t, arm: [Math.PI * 0.95, Math.PI * 0.95], elbow: [0, 0], armOut: 0.15, hip: [0, 0], knee: [-0.3, -0.5] };
    } else if (!p.onGround) {
      pose.hip = [0.5, 0.1]; pose.knee = [-0.9, -0.4];
      pose.arm = [Math.PI * 0.9, Math.PI * 0.9]; pose.elbow = [-0.2, -0.2]; pose.crouch = 0;
    } else if (speed > 0.4) {
      runPhase += dt * (4 + speed * 1.6);
      const s = Math.sin(runPhase), amp = Math.min(1, speed / 6);
      pose.hip = [s * 0.9 * amp + 0.1, -s * 0.9 * amp + 0.1];
      pose.knee = [-0.3 - Math.max(0, -s) * 1.1 * amp, -0.3 - Math.max(0, s) * 1.1 * amp];
      pose.arm = [-s * 0.8 * amp + 0.2, s * 0.8 * amp + 0.2];
      pose.elbow = [-1.2, -1.2];
      pose.bodyZ = -0.15 * amp;
      pose.crouch = 0.03;
    }

    if (extra.serving) {
      pose.arm = [Math.PI * 0.55, Math.PI * 0.2 + p.serveCharge * 0.6 * Math.PI];
      pose.elbow = [-0.2, -1.4];
    }

    if (hitting) {
      const t = sinceHit / 0.4;
      if (hitting === 'receive') {
        pose.arm = [1.1, 1.1]; pose.elbow = [0, 0]; pose.armOut = -0.25; pose.crouch = 0.22; pose.knee = [-0.9, -0.9]; pose.hip = [0.7, 0.7];
      } else if (hitting === 'set') {
        pose.arm = [2.7, 2.7]; pose.elbow = [-0.9 + t * 0.8, -0.9 + t * 0.8]; pose.armOut = 0.2;
      } else if (hitting === 'spike' || hitting === 'serve') {
        const swing = Math.PI * (1 - Math.min(1, t * 2.5) * 0.65);
        pose.arm = [Math.PI * 0.4, swing]; pose.elbow = [-0.3, 0];
      } else if (hitting === 'block') {
        pose.arm = [Math.PI * 0.95, Math.PI * 0.95]; pose.elbow = [0, 0]; pose.armOut = 0.05;
      }
    }

    ease(body.rotation, 'z', pose.bodyZ, k);
    ease(hips.position, 'y', 0.92 - pose.crouch, k);
    arms.forEach((a, i) => {
      ease(a.shoulder.rotation, 'z', pose.arm[i], k);
      ease(a.shoulder.rotation, 'x', a.side * pose.armOut, k);
      ease(a.elbow.rotation, 'z', -pose.elbow[i], k);
    });
    legs.forEach((l, i) => {
      ease(l.hip.rotation, 'z', pose.hip[i], k);
      ease(l.knee.rotation, 'z', pose.knee[i], k);
    });
    if (root.userData.tail) root.userData.tail.rotation.z = -0.2 - Math.min(0.6, speed * 0.08) + Math.sin(runPhase * 0.5) * 0.1;
  }

  return { root, update };
}
