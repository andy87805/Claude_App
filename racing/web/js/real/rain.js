// 雨絲：鏡頭四周的一個方盒裡循環落下，速度越快越斜（相對於鏡頭的運動）
import * as THREE from 'three';
import { lampUniform, MAX_LAMPS } from './lamps.js';

export const rainTime = { value: 0 }; // 路面漣漪、雨絲、水霧共用的時鐘；暫停時停住

export class RainField {
  constructor(quality) {
    const n = [700, 2600, 5200][quality], seed = new Float32Array(n * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('iS', new THREE.InstancedBufferAttribute(seed, 4)); g.instanceCount = n;
    this.vel = new THREE.Vector3(); this.last = null;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uT: rainTime, uL: lampUniform, uV: { value: this.vel }, uPx: { value: 0.001 }, uTele: { value: 1 } },
      vertexShader: /* glsl */`
        attribute vec4 iS; uniform float uT, uPx, uTele; uniform vec4 uL[ ${MAX_LAMPS} ]; uniform vec3 uV; varying float vA; varying vec2 vQ;
        void main() {
          vec3 box = vec3( 30.0, 14.0, 30.0 ), fall = vec3( 1.6, -9.5 - 2.0 * iS.w, 0.7 );
          vec3 p = mod( iS.xyz * box + fall * uT - cameraPosition, box ) - box * 0.5 + cameraPosition;
          vec3 rel = fall - uV; vec3 s = rel * min( 0.016, 1.1 / length( rel ) ); // 快門時間內拉出的線
          vec4 a = viewMatrix * vec4( p, 1.0 ), b = viewMatrix * vec4( p + s, 1.0 );
          vec2 d = b.xy / min( b.z, -0.1 ) - a.xy / min( a.z, -0.1 ); vec2 nrm = normalize( vec2( -d.y, d.x ) + 1e-6 );
          vec4 v = mix( a, b, position.y ); float w = max( 0.0016, uPx * -v.z * 0.6 );
          v.xy += nrm * position.x * w; vQ = position.xy;
          float e = 0.03; for ( int i = 0; i < ${MAX_LAMPS}; i ++ ) { vec3 l = uL[ i ].xyz - p; e += uL[ i ].w / ( dot( l, l ) + 60.0 ) * ( 0.05 + 0.5 * pow( max( dot( normalize( l ), normalize( p - cameraPosition ) ), 0.0 ), 6.0 ) ); }
          float z = -v.z; vA = min( e, 1.4 ) * smoothstep( 0.8, 2.6, z ) * smoothstep( 15.0, 9.0, z ) * 0.0016 / w * ( 0.4 + iS.w ) * uTele;
          gl_Position = projectionMatrix * v;
          if ( a.z > -0.4 || b.z > -0.4 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
        }`,
      fragmentShader: `varying float vA; varying vec2 vQ; void main(){ gl_FragColor = vec4( vec3( 0.86, 0.93, 1.0 ), clamp( vA * ( 1.0 - vQ.x * vQ.x ) * sin( 3.1416 * vQ.y ), 0.0, 0.6 ) );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.name = 'Rain';
  }

  update(dt, camera, height, cut) {
    const p = camera.position;
    if (this.last && dt > 0 && !cut) {
      const v = new THREE.Vector3().subVectors(p, this.last).divideScalar(dt);
      if (v.length() < 120) this.vel.lerp(v, 1 - Math.exp(-dt * 12)); // 切鏡頭的瞬間不算速度
    } else if (cut) this.vel.set(0, 0, 0);
    this.last = (this.last || new THREE.Vector3()).copy(p);
    this.mat.uniforms.uTele.value = Math.min(1, Math.tan(camera.fov * Math.PI / 360) / 0.36); // 長鏡頭會把眼前的雨絲放得很大
    this.mat.uniforms.uPx.value = 2 * Math.tan(camera.fov * Math.PI / 360) / height;
  }

  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); }
}
