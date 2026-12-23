// 衝線：起終點兩側揮動的方格旗，由 main.js 決定什麼時候出現
import * as THREE from 'three';

export class FinishFlags {
  constructor(track, bright) {
    const i = track.startIndex, c = track.center[i], L = track.left[i], n = track.center[track.wrap(i + 1)];
    this.group = new THREE.Group(); this.group.name = 'FinishFlags'; this.group.visible = false;
    this.t = { value: 0 };
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { uT: this.t, uB: { value: bright } },
      vertexShader: `uniform float uT; varying vec2 vQ; varying float vS;
        void main() { vQ = uv; float x = uv.x, ph = x * 7.0 - uT * 9.0 + uv.y * 1.3; vec3 p = position;
          p.z += sin( ph ) * 0.20 * x + sin( ph * 0.53 + 1.0 ) * 0.16 * x; p.y -= x * x * 0.22; p.x *= 0.93; vS = 0.72 + 0.36 * cos( ph );
          gl_Position = projectionMatrix * modelViewMatrix * vec4( p, 1.0 ); }`,
      fragmentShader: `varying vec2 vQ; varying float vS; uniform float uB; void main() { vec2 k = floor( vQ * vec2( 8.0, 6.0 ) ); float w = mod( k.x + k.y, 2.0 );
          gl_FragColor = vec4( vec3( mix( 0.012, 0.82, w ) ) * vS * uB, 1.0 );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const flag = new THREE.PlaneGeometry(2.3, 1.6, 28, 8).translate(1.15, 0, 0), stick = new THREE.CylinderGeometry(0.025, 0.025, 2.9, 8).translate(0, -0.6, 0);
    const wood = new THREE.MeshStandardMaterial({ color: 0x9a9a98, roughness: 0.5 });
    this.poles = [1, -1].map((s) => {
      const g = new THREE.Group(); g.add(new THREE.Mesh(flag, mat), new THREE.Mesh(stick, wood));
      const d = s * (track.halfWidth + 1.5), f = { x: n.x - c.x, z: n.z - c.z }, l = Math.hypot(f.x, f.z);
      g.position.set(c.x + L.x * d + (f.x / l) * 1.6, c.y + 3.9, c.z + L.z * d + (f.z / l) * 1.6);
      g.rotation.order = 'YXZ'; g.rotation.y = Math.atan2(L.z * s, -L.x * s); // 旗面朝賽道內伸
      g.userData.s = s; this.group.add(g); return g;
    });
  }

  update(dt, show) {
    this.group.visible = show; if (!show) return;
    this.t.value += dt;
    for (const g of this.poles) g.rotation.z = 0.25 + Math.sin(this.t.value * 4.6 + g.userData.s) * 0.42; // 揮旗
  }
}
