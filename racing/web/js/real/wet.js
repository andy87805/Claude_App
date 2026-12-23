// 濕地反射與水霧合成：路面材質把「有多濕」寫在 alpha，這裡沿著反射方向在畫面裡找倒影，再依粗糙度往上下拉長
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { noise } from './noise.js';
import { rainTime } from './rain.js';
import { MIST_CAP } from '../math.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
export class WetPass {
  constructor(rt, spray, quality) {
    this.rt = rt; this.spray = spray; this.scale = quality > 1 ? 0.5 : 0.4;
    const hf = { type: THREE.HalfFloatType, depthBuffer: false };
    this.mist = new THREE.WebGLRenderTarget(4, 4, hf);
    this.mini = new THREE.WebGLRenderTarget(4, 4, { ...hf, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.out = new THREE.WebGLRenderTarget(4, 4, hf);
    const mk = (uniforms, fragmentShader) => new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS, uniforms, fragmentShader }));
    // 倒影的來源：場景加上水霧的縮圖（帶 mipmap，糊的反射直接取小圖）
    this.down = mk({ tC: { value: rt.texture }, tM: { value: this.mist.texture } },
      'varying vec2 vUv; uniform sampler2D tC, tM; void main(){ vec4 m = texture2D( tM, vUv ); gl_FragColor = vec4( min( texture2D( tC, vUv ).rgb, vec3( 24.0 ) ) * ( 1.0 - m.a ) + m.rgb, 1.0 ); }');
    this.comp = mk({ tC: { value: rt.texture }, tM: { value: this.mist.texture }, tS: { value: this.mini.texture }, tZ: { value: rt.depthTexture }, tNoise: { value: noise() },
      uP: { value: new THREE.Matrix4() }, iP: { value: new THREE.Matrix4() }, uV: { value: new THREE.Matrix4() }, iV: { value: new THREE.Matrix4() }, uT: rainTime, uF: { value: 0 }, uCap: { value: new THREE.Vector2(...MIST_CAP.tv) } }, /* glsl */`
      varying vec2 vUv; uniform sampler2D tC, tM, tS, tZ, tNoise; uniform mat4 uP, iP, uV, iV; uniform float uT, uF; uniform vec2 uCap;
      vec3 vp( vec2 uv ) { vec4 p = iP * vec4( vec3( uv, texture2D( tZ, uv ).r ) * 2.0 - 1.0, 1.0 ); return p.xyz / p.w; }
      vec2 proj( vec3 p ) { vec4 c = uP * vec4( p, 1.0 ); return c.xy / c.w * 0.5 + 0.5; }
      void main() {
        vec4 c = texture2D( tC, vUv ), m = texture2D( tM, vUv );
        // 水霧疊再多層，擋住路面與前車的比例也不超過 uCap.x；高過車頂之後才慢慢放寬到 uCap.y
        vec3 Q = vp( vUv ); float far = length( Q ), high = ( mat3( iV ) * Q ).y * min( 1.0, 45.0 / far ), // 遠處只看仰角，樹葉邊緣才不會變雜點
           cap = mix( uCap.x, uCap.y, smoothstep( 1.0, 8.0, high ) );
        m *= cap * ( 1.0 - exp( - m.a / cap ) ) / max( m.a, 1e-3 );
        float wet = clamp( 1.0 - c.a, 0.0, 1.0 );
        c.rgb = min( c.rgb, vec3( wet > 0.02 ? 5.0 : 40.0 ) ); // 水面上的單點亮斑會閃，先壓住
        if ( wet > 0.02 ) {
          vec3 P = vp( vUv ), V = normalize( P ), W = ( iV * vec4( P, 1.0 ) ).xyz;
          vec3 g = normalize( cross( dFdx( P ), dFdy( P ) ) ), up = mat3( uV ) * vec3( 0.0, 1.0, 0.0 );
          // 地平線以上、又不是平面的，是樹葉與鐵網的半透明邊緣，不是濕路面
          float keep = 1.0 - step( 0.0, W.y - iV[ 3 ].y ) * step( dot( g, up ), 0.8 );
          if ( dot( g, up ) < 0.93 ) g = up;
          float d = -P.z, fine = exp( - d * 0.018 );
          vec2 w = ( texture2D( tNoise, W.xz * 0.23 + uT * 0.02 ).rg + texture2D( tNoise, W.xz * 0.9 - uT * 0.035 ).gb * 0.6 - 0.8 ) * ( 0.012 + 0.05 * fine ) * mix( 1.5, 0.7, wet );
          vec3 N = normalize( g + mat3( uV ) * vec3( w.x, 0.0, w.y ) );
          float nv = clamp( - dot( N, V ), 0.0, 1.0 ), F = mix( 0.05, 1.0, pow( 1.0 - nv, 4.0 ) );
          vec3 R = reflect( V, N ); R = normalize( R + up * max( 0.0, 0.01 - dot( R, up ) ) * 1.5 );
          float j = fract( 52.9829189 * fract( dot( gl_FragCoord.xy + uF * 5.588, vec2( 0.06711056, 0.00583715 ) ) ) );
          float t = 0.0, dt = 0.10 + d * 0.012; vec2 uv = proj( P + R * 600.0 ); float hit = 0.0, len = 60.0;
          t = dt * ( 0.3 + j );
          for ( int i = 0; i < 30; i ++ ) {
            vec3 S = P + R * t; if ( S.z > -0.12 ) break; vec2 q = proj( S );
            if ( q.x < 0.0 || q.x > 1.0 || q.y > 1.0 || q.y < 0.0 ) break;
            float z = vp( q ).z, gap = z - S.z;
            if ( gap > 0.02 && gap < dt * 2.2 + 0.35 ) {
              float a = t - dt, b = t; for ( int k = 0; k < 4; k ++ ) { float h = 0.5 * ( a + b ); vec3 H = P + R * h; if ( vp( proj( H ) ).z > H.z ) b = h; else a = h; }
              uv = proj( P + R * b ); len = b; hit = 1.0; break;
            }
            dt *= 1.17; t += dt;
          }
          // 走出畫面上緣的光線逐漸淡掉
          float edge = smoothstep( 1.06, 0.86, uv.y ) * smoothstep( -0.06, 0.05, uv.x ) * smoothstep( 1.06, 0.95, uv.x ) * step( 0.0, uv.y ); if ( dot( R, vec3( 0.0, 0.0, -1.0 ) ) < 0.0 && hit < 0.5 ) edge = 0.0;
          float rough = mix( 0.95, 0.30, wet ), sp = rough * ( hit > 0.5 ? min( len / ( len + d ), 1.0 ) : 1.0 ) * 0.17, lod = 1.0 + 3.2 * rough * smoothstep( 0.0, 12.0, len );
          vec3 s = vec3( 0.0 ); float ws = 0.0;
          for ( int i = 0; i < 7; i ++ ) { float a = ( float( i ) + j ) / 7.0 * 2.0 - 1.0, k = exp( - a * a * 2.2 ); s += textureLod( tS, clamp( uv + vec2( 0.0, a * sp ), 0.001, 0.999 ), lod ).rgb * k; ws += k; }
          s /= ws; float sl = dot( s, vec3( 0.2126, 0.7152, 0.0722 ) ); s *= mix( 0.42, 1.25, smoothstep( 0.12, 1.1, sl ) ); // 灰霧的倒影壓暗，燈和車的倒影留亮
          F *= keep; c.rgb = c.rgb * ( 1.0 - 0.45 * F * wet ) + s * F * edge * mix( 0.45, 1.0, wet );
        }
        gl_FragColor = vec4( c.rgb * ( 1.0 - m.a ) + m.rgb, 1.0 );
      }`);
  }

  setSize(w, h) {
    const mw = Math.ceil(w * this.scale), mh = Math.ceil(h * this.scale);
    this.mist.setSize(mw, mh); this.mini.setSize(Math.ceil(w / 2), Math.ceil(h / 2)); this.out.setSize(w, h);
    this.spray.mat.uniforms.uRes.value.set(mw, mh);
  }

  render(r, cam) {
    this.comp.material.uniforms.uCap.value.set(...MIST_CAP[this.spray.driving ? 'drive' : 'tv']);
    const u = this.comp.material.uniforms, a = r.getClearAlpha();
    this.spray.mat.uniforms.tZ.value = this.rt.depthTexture;
    r.setRenderTarget(this.mist); r.setClearAlpha(0); r.clear(); r.render(this.spray.scene, cam); r.setClearAlpha(a);
    r.setRenderTarget(this.mini); this.down.render(r);
    u.uP.value.copy(cam.projectionMatrix); u.iP.value.copy(cam.projectionMatrixInverse); u.uV.value.copy(cam.matrixWorldInverse); u.iV.value.copy(cam.matrixWorld); u.uF.value = (u.uF.value + 1) % 64;
    r.setRenderTarget(this.out); this.comp.render(r);
  }

  dispose() { for (const o of [this.mist, this.mini, this.out, this.down, this.comp]) o.dispose(); }
}
