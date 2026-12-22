// 幽靈車的畫面：遠距離版的整台車網格、淡色半透明，不投影子。整場只建一個，換車隊只改顏色。
import * as THREE from 'three';
import { ghostOpacity } from './ghost.js';
import { TEAMS } from './race.js';

export class GhostView {
  /** template：optimizeCarTemplate 整理過的範本 */
  constructor(template) {
    this.root = new THREE.Group();
    this.root.name = 'Ghost';
    this.root.visible = false;
    const lod = template.getObjectByName('CarLOD'), src = lod.isMesh ? lod : lod.getObjectByProperty('isMesh', true);
    // 先只寫深度、再畫顏色：半透明時才不會看到車子裡面和後面的零件疊在一起
    const depth = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true });
    this.mat = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, depthFunc: THREE.LessEqualDepth, roughness: 0.6, metalness: 0 });
    [depth, this.mat].forEach((mat, i) => {
      const m = new THREE.Mesh(src.geometry, mat);
      m.position.copy(lod.position); m.quaternion.copy(lod.quaternion); m.scale.copy(lod.scale);
      m.renderOrder = 5 + i;
      this.root.add(m);
    });
  }

  setTeam(team) {
    this.mat.color.setRGB(...(TEAMS[team] || TEAMS[0]).primary, THREE.SRGBColorSpace).lerp(new THREE.Color(1, 1, 1), 0.25);
    this.mat.emissive.copy(this.mat.color).multiplyScalar(0.25);
  }

  /** pose：poseAt 的結果，null 就不顯示；player、cam：玩家車與鏡頭的位置，太近就淡出 */
  update(pose, player, cam) {
    let o = 0;
    if (pose) {
      this.root.position.copy(pose.p);
      this.root.quaternion.copy(pose.q);
      o = ghostOpacity(Math.min(this.root.position.distanceTo(player), this.root.position.distanceTo(cam)));
    }
    this.root.visible = o > 0.01;
    this.mat.opacity = o;
  }
}
