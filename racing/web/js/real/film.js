// 攝影機後製：環境遮蔽、依深度的動態模糊、自動曝光、泛光、AgX 色調、面罩暗角、顆粒
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { vegTime } from './plants.js';
import { WetPass } from './wet.js';
import { rainTime } from './rain.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
export class FilmComposer {
  /** spray：雨夜的水霧（Spray），晴天是 null */
  constructor(renderer, scene, camera, quality, spray = null) {
    Object.assign(this, { renderer, scene, camera, quality, spray });
    const hf = { type: THREE.HalfFloatType };
    this.rt = new THREE.WebGLRenderTarget(4, 4, { ...hf, samples: Math.min(4, renderer.capabilities.maxSamples || 4) });
    this.rt.depthTexture = new THREE.DepthTexture(4, 4); this.rt.depthTexture.type = THREE.UnsignedIntType;
    this.a = new THREE.WebGLRenderTarget(4, 4, { ...hf, depthBuffer: false });
    this.ex = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
    this.exI = 0; this.first = true;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), spray ? 0.16 : 0.07, spray ? 0.75 : 0.6, spray ? 1.5 : 2.6);
    this.wet = spray ? new WetPass(this.rt, spray, quality) : null;
    this.prevVP = new THREE.Matrix4(); this.vp = new THREE.Matrix4(); this.carW = new THREE.Matrix4(); this.carPrev = new THREE.Matrix4();
    this.blur = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS,
      uniforms: { tC: { value: this.wet ? this.wet.out.texture : this.rt.texture }, tZ: { value: this.rt.depthTexture }, iVP: { value: new THREE.Matrix4() }, pVP: { value: this.prevVP }, cInv: { value: new THREE.Matrix4() }, cPrev: { value: this.carPrev }, uK: { value: 0 }, uF: { value: 0 } },
      fragmentShader: /* glsl */`
        varying vec2 vUv; uniform sampler2D tC, tZ, tAO; uniform mat4 iVP, pVP, cInv, cPrev; uniform float uK, uF;
        vec3 smp( vec2 u ) { vec3 c = min( texture2D( tC, u ).rgb, vec3( 60.0 ) ); float a = texture2D( tAO, u ).r, l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
          return c * mix( a * a, 1.0, 0.55 * smoothstep( 0.06, 0.6, l ) ); }
        bool inCar( vec2 uv, out vec4 w ) {
          vec4 p = iVP * vec4( vec3( uv, texture2D( tZ, uv ).r ) * 2.0 - 1.0, 1.0 ); w = vec4( p.xyz / p.w, 1.0 );
          vec3 l = ( cInv * w ).xyz; return abs( l.x ) < 1.15 && abs( l.z ) < 3.1 && l.y > 0.05 && l.y < 1.35;
        }
        void main() {
          vec4 w; bool car = inCar( vUv, w );
          vec4 pw = car ? cPrev * ( cInv * w ) : w;
          vec4 q = pVP * vec4( pw.xyz, 1.0 ); vec2 vel = ( vUv - ( q.xy / q.w * 0.5 + 0.5 ) ) * uK;
          float len = length( vel ); vel *= min( 1.0, 0.06 / max( len, 1e-5 ) );
          vec3 c = smp( vUv );
          if ( len < 0.0008 ) { gl_FragColor = vec4( min( c, vec3( 60.0 ) ), 1.0 ); return; }
          float j = fract( 52.9829189 * fract( dot( gl_FragCoord.xy + uF * 5.588, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5;
          float n = 1.0; vec4 t;
          for ( int i = 0; i < 9; i ++ ) {
            vec2 u = vUv + vel * ( ( float( i ) + 0.5 + j ) / 9.0 - 0.5 );
            if ( ! car && inCar( u, t ) ) continue;
            c += smp( u ); n += 1.0;
          }
          gl_FragColor = vec4( c / n, 1.0 );
        }` }));
    this.ao = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }); this.ao2 = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
    this.aoQ = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS, uniforms: { tZ: { value: this.rt.depthTexture }, iP: { value: new THREE.Matrix4() }, uS: { value: 1 }, uAsp: { value: 1 }, uF: { value: 0 } },
      fragmentShader: /* glsl */`
        varying vec2 vUv; uniform sampler2D tZ; uniform mat4 iP; uniform float uS, uAsp, uF;
        vec3 vp( vec2 uv ) { vec4 p = iP * vec4( vec3( uv, texture2D( tZ, uv ).r ) * 2.0 - 1.0, 1.0 ); return p.xyz / p.w; }
        void main() {
          vec3 C = vp( vUv ); float z = -C.z; if ( z > 70.0 ) { gl_FragColor = vec4( 1.0 ); return; }
          vec3 n = normalize( cross( dFdx( C ), dFdy( C ) ) );
          float R = clamp( z * 0.11, 0.16, 1.6 ), r2 = R * R, px = min( R * uS / z, 0.16 ), sum = 0.0;
          vec2 g = mod( floor( gl_FragCoord.xy ), 4.0 ), h = mod( g, 2.0 ), k2 = floor( g * 0.5 ); float ph = ( 4.0 * ( 2.0 * h.x + 3.0 * h.y - 4.0 * h.x * h.y ) + ( 2.0 * k2.x + 3.0 * k2.y - 4.0 * k2.x * k2.y ) + 0.5 ) / 16.0 * 6.2831853;
          for ( int i = 0; i < 14; i ++ ) {
            float a = ( float( i ) + 0.5 ) / 14.0, t = a * 6.2831853 * 5.0 + ph;
            vec3 v = vp( vUv + vec2( cos( t ) / uAsp, sin( t ) ) * a * px ) - C; float vv = dot( v, v ), vn = dot( v, n ) - 0.005 * z - 0.006;
            float f = max( r2 - vv, 0.0 ); sum += f * f * f * max( vn / ( 0.0004 + vv ), 0.0 );
          }
          float ao = max( 0.0, 1.0 - sum * 5.0 * 0.9 * R / ( r2 * r2 * r2 * 14.0 ) );
          gl_FragColor = vec4( mix( ao, 1.0, smoothstep( 30.0, 70.0, z ) ), clamp( z / 200.0, 0.0, 1.0 ), 0.0, 1.0 );
        }` }));
    this.aoB = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS, uniforms: { tA: { value: this.ao.texture }, uPx: { value: new THREE.Vector2() } },
      fragmentShader: `varying vec2 vUv; uniform sampler2D tA; uniform vec2 uPx; void main(){ vec2 c = texture2D( tA, vUv ).rg; float s = 0.0, w = 0.0;
        for ( int y = -2; y <= 1; y ++ ) for ( int x = -2; x <= 1; x ++ ) { vec2 t = texture2D( tA, vUv + vec2( float( x ), float( y ) ) * uPx ).rg; float k = exp( - abs( t.g - c.g ) * 200.0 / ( 0.15 + c.g * 12.0 ) ); s += t.r * k; w += k; }
        gl_FragColor = vec4( s / w ); }` }));
    this.blur.material.uniforms.tAO = { value: this.ao2.texture };
    this.meter = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS, uniforms: { tC: { value: this.a.texture }, tP: { value: null }, uA: { value: 1 } },
      fragmentShader: /* glsl */`
        varying vec2 vUv; uniform sampler2D tC, tP; uniform float uA;
        void main() { float s = 0.0;
          for ( int y = 0; y < 10; y ++ ) for ( int x = 0; x < 14; x ++ ) s += log( 0.02 + dot( min( texture2D( tC, vec2( ( float( x ) + 0.5 ) / 14.0, 0.34 + 0.62 * ( float( y ) + 0.5 ) / 10.0 ) ).rgb, vec3( 3.0 ) ), vec3( 0.2126, 0.7152, 0.0722 ) ) );
          gl_FragColor = vec4( mix( texture2D( tP, vec2( 0.5 ) ).r, exp( s / 140.0 ), uA ), 0.0, 0.0, 1.0 ); }` }));
    this.film = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, vertexShader: VS,
      defines: spray ? { RAIN: '', CONTRAST: '1.78' } : { CONTRAST: '1.5' }, uniforms: { tC: { value: this.a.texture }, tE: { value: null }, uT: { value: 0 }, uRainT: rainTime, uLens: { value: 0 }, uAsp: { value: 1.78 }, uVisor: { value: 0 }, uPx: { value: new THREE.Vector2() }, uEV: { value: 1 } },
      fragmentShader: /* glsl */`
        varying vec2 vUv; uniform sampler2D tC, tE; uniform float uT, uVisor, uEV, uRainT, uLens, uAsp; uniform vec2 uPx;
        vec3 agx( vec3 c ) {
          const mat3 r2020 = mat3( 0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956 );
          const mat3 r709 = mat3( 1.6605, - 0.1246, - 0.0182, - 0.5876, 1.1329, - 0.1006, - 0.0728, - 0.0083, 1.1187 );
          const mat3 ins = mat3( 0.856627153315983, 0.137318972929847, 0.11189821299995, 0.0951212405381588, 0.761241990602591, 0.0767994186031903, 0.0482516061458583, 0.101439036467562, 0.811302368396859 );
          const mat3 outs = mat3( 1.1271005818144368, - 0.1413297634984383, - 0.14132976349843826, - 0.11060664309660323, 1.157823702216272, - 0.11060664309660294, - 0.016493938717834573, - 0.016493938717834257, 1.2519364065950405 );
          c = ins * ( r2020 * c ); c = clamp( ( log2( max( c, 1e-10 ) ) + 12.47393 ) / 16.5, 0.0, 1.0 );
          vec3 x2 = c * c, x4 = x2 * x2;
          c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232;
          float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
          c = pow( max( c, 0.0 ), vec3( CONTRAST ) ); l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); c = l + 1.3 * ( c - l ); // 對比與飽和
          return clamp( r709 * pow( max( outs * c, 0.0 ), vec3( 2.2 ) ), 0.0, 1.0 );
        }
        float h( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
        // 鏡頭上的水珠：一格一顆，慢慢出現、被風吹走；回傳折射的位移
        vec2 drops( vec2 uv, float n, float s ) {
          vec2 g = uv * vec2( n * uAsp, n ), c = floor( g ); float a = h( c + s ), b = h( c * 1.7 + s + 9.1 ), t = fract( uRainT * ( 0.10 + 0.12 * b ) + a );
          vec2 p = fract( g ) - 0.5 - ( vec2( b, a ) - 0.5 ) * 0.55; p.y *= 0.86; float R = ( 0.05 + 0.17 * b * b ) * smoothstep( 1.0, 0.75, t ) * step( 0.62, a );
          float l = length( p ); return l < R ? -p * ( 0.6 + 0.8 * l / R ) * smoothstep( R, R * 0.7, l ) : vec2( 0.0 );
        }
        void main() {
          vec2 d = vUv - 0.5; float r2 = dot( d, d );
          vec2 ca = d * r2 * 0.0045;
          #ifdef RAIN
            vec2 lens = ( drops( vUv, 9.0, 1.0 ) * 0.34 + drops( vUv + 0.13, 17.0, 31.0 ) * 0.2 ) * uLens;
            vec2 vUv = clamp( vUv + lens, 0.002, 0.998 );
          #endif
          vec3 c = vec3( texture2D( tC, vUv + ca ).r, texture2D( tC, vUv ).g, texture2D( tC, vUv - ca ).b );
          vec3 b = ( texture2D( tC, vUv + vec2( uPx.x, 0. ) ).rgb + texture2D( tC, vUv - vec2( uPx.x, 0. ) ).rgb + texture2D( tC, vUv + vec2( 0., uPx.y ) ).rgb + texture2D( tC, vUv - vec2( 0., uPx.y ) ).rgb ) * 0.25;
          c = max( c + clamp( ( c - b ) * 0.22, -0.12, 0.12 ), 0.0 );
          #ifdef RAIN
            float e = clamp( 0.205 / max( texture2D( tE, vec2( 0.5 ) ).r, 0.02 ), 0.8, 1.9 ) * uEV; // 夜裡不把暗部硬拉亮
          #else
            float e = clamp( 0.43 / max( texture2D( tE, vec2( 0.5 ) ).r, 0.02 ), 0.75, 2.1 ) * uEV;
          #endif
          c *= e * ( 1.0 - 0.75 * r2 );
          // 安全帽面罩開口：上下邊緣失焦的暗邊
          vec2 q = vec2( d.x * 1.72, ( d.y + 0.02 ) * 1.93 );
          float v = pow( abs( q.x ), 4.0 ) + pow( abs( q.y ), 4.0 );
          c *= 1.0 - uVisor * smoothstep( 0.55, 1.25, v ) * 0.94;
          c = agx( c );
          float g = h( gl_FragCoord.xy + fract( uT ) * 731.0 ) + h( gl_FragCoord.xy * 0.7 + fract( uT * 1.7 ) * 317.0 ) - 1.0;
          c = pow( c, vec3( 1.0 / 2.2 ) );
          c += g * 0.018 * ( 1.0 - 0.6 * dot( c, vec3( 0.333 ) ) );
          gl_FragColor = vec4( c, 1.0 );
        }` }));
  }

  setSize() {
    const s = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.rt.setSize(s.x, s.y); this.a.setSize(s.x, s.y); this.bloom.setSize(s.x / 2, s.y / 2);
    const hx = Math.ceil(s.x / 2), hy = Math.ceil(s.y / 2); this.ao.setSize(hx, hy); this.ao2.setSize(hx, hy); this.aoB.material.uniforms.uPx.value.set(1 / hx, 1 / hy);
    this.film.material.uniforms.uPx.value.set(1 / s.x, 1 / s.y); this.film.material.uniforms.uAsp.value = s.x / s.y;
    if (this.wet) this.wet.setSize(s.x, s.y);
  }

  dispose() { if (this.wet) this.wet.dispose(); for (const o of [this.rt, this.a, this.ao, this.ao2, this.aoQ, this.aoB, ...this.ex, this.bloom, this.blur, this.meter, this.film]) o.dispose(); }

  /** carRoot：玩家車（和攝影機一起動，不能被世界的速度模糊）；cockpit：座艙視角 */
  frame(dt, carRoot, cockpit, cut, lens = 0) { this.lens = lens; this.dt = Math.max(dt, 1e-3); this.car = carRoot; this.cockpit = cockpit; this.cut = cut; }

  render() {
    const r = this.renderer, cam = this.camera, dt = this.dt || 0.016;
    cam.updateMatrixWorld();
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (this.car) { this.car.updateMatrixWorld(); this.carW.copy(this.car.matrixWorld); }
    if (this.first) { this.prevVP.copy(this.vp); this.carPrev.copy(this.carW); }
    vegTime.value += dt;
    r.setRenderTarget(this.rt); r.render(this.scene, cam);
    if (this.wet) this.wet.render(r, cam);
    const u = this.blur.material.uniforms;
    u.iVP.value.copy(this.vp).invert(); u.cInv.value.copy(this.carW).invert(); u.uF.value = (u.uF.value + 1) % 64;
    u.uK.value = this.cut || this.first ? 0 : Math.min(1, (1 / 100) / dt); // 快門約 1/100 秒，跟幀率無關
    const ou = this.aoQ.material.uniforms; ou.iP.value.copy(cam.projectionMatrixInverse); ou.uAsp.value = cam.aspect; ou.uS.value = cam.projectionMatrix.elements[5] * 0.5;
    r.setRenderTarget(this.ao); this.aoQ.render(r); r.setRenderTarget(this.ao2); this.aoB.render(r);
    r.setRenderTarget(this.a); this.blur.render(r);
    const m = this.meter.material.uniforms, next = this.ex[1 - this.exI];
    m.tP.value = this.ex[this.exI].texture; m.uA.value = this.first ? 1 : 1 - Math.exp(-dt / 0.6);
    r.setRenderTarget(next); this.meter.render(r); this.exI = 1 - this.exI;
    this.bloom.render(r, null, this.a, dt, false);
    const f = this.film.material.uniforms; f.tE.value = next.texture; f.uT.value += dt; f.uVisor.value = this.cockpit ? 1 : 0; f.uLens.value = this.lens || 0;
    r.setRenderTarget(null); this.film.render(r);
    this.prevVP.copy(this.vp); this.carPrev.copy(this.carW); this.first = false;
  }
}
