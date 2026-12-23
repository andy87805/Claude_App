// 實拍天空、環境光、太陽與霧
import * as THREE from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { sunDir, U_SUN, SUN_INTENSITY, SUN_COLOR, HAZE, FOG_DENSITY, RAIN } from './sun.js';
import { nightEnvironment, KEY_DIR } from './lamps.js';
// 分層陰影：近處（車身、座艙）約 1 公分一格，遠處約 10 公分一格；兩層的法線偏移要分開，不然不是有斑點就是影子脫離物體
export const NEAR_SHADOW = 12, FAR_SHADOW = 130;
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace(
  'sunShadowMatrix[ cascadeOffset + i ] * shadowWorldPosition',
  'sunShadowMatrix[ cascadeOffset + i ] * vec4( vSunShadowWorldPosition.xyz + vSunShadowWorldNormal * sunLightShadow.shadowNormalBias * ( i == 0 ? 1.0 : 5.0 ), 1.0 )');

function skyMaterial(tex, opts = {}) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { tSky: { value: tex }, uSun: { value: sunDir }, uDisc: { value: opts.disc ? 1 : 0 }, uHaze: { value: HAZE } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); gl_Position = p.xyww; }',
    fragmentShader: /* glsl */`
      varying vec3 vD; uniform sampler2D tSky; uniform vec3 uSun, uHaze; uniform float uDisc;
      void main() {
        vec3 d = normalize( vD );
        float th = atan( d.z, d.x ), ts = atan( uSun.z, uSun.x );
        float u = fract( ( th - ts ) / 6.2831853 + ${U_SUN.toFixed(4)} );
        float v = acos( clamp( d.y, -1.0, 1.0 ) ) / 3.14159265 * 2048.0 / 1040.0;
        vec3 e = textureLod( tSky, vec2( u, min( v, 0.985 ) ), 0.0 ).rgb;
        vec3 c = e * e * e * 12.0;
        ${RAIN ? 'c = vec3( 0.011, 0.0125, 0.0155 ) * ( 0.35 + 0.75 * pow( dot( e, vec3( 0.333 ) ), 2.0 ) ); // 雨雲：只留雲的明暗，被賽道燈照亮一點' : ''}
        c = mix( c, uHaze, smoothstep( 0.10, -0.01, d.y ) * 0.85 );
        float s = max( dot( d, uSun ), 0.0 );
        c += uDisc * vec3( 1.0, 0.93, 0.8 ) * ( 60.0 * smoothstep( 0.99990, 0.99996, s ) + 1.6 * pow( s, 900.0 ) + 0.35 * pow( s, 60.0 ) );
        gl_FragColor = vec4( c, 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function photorealSky(renderer, scene, quality, T) {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(5000, 48, 24), skyMaterial(T.sky, { disc: !RAIN }));
  sky.frustumCulled = false; sky.renderOrder = -10;
  sky.onBeforeRender = (r, s, cam) => { sky.matrixWorld.setPosition(cam.position); sky.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, sky.matrixWorld); };
  scene.add(sky);
  // 環境光：同一張實拍天空（不含太陽）＋地面與樹林
  const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene();
  es.add(new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), skyMaterial(T.sky)));
  const floor = new THREE.Mesh(new THREE.CircleGeometry(900, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.2, 0.155), side: THREE.DoubleSide }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -8; es.add(floor);
  if (RAIN) floor.material.color.setRGB(0.012, 0.0125, 0.014);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(880, 880, 130, 24, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.05, 0.065, 0.03), side: THREE.DoubleSide }));
  band.position.y = 50; es.add(band);
  if (RAIN) { band.material.color.setRGB(0.012, 0.013, 0.015); nightEnvironment(es); }
  scene.environment = pm.fromScene(es, 0.01, 1, 3000).texture;
  pm.dispose();

  const sun = new SunLight(new THREE.Color(...SUN_COLOR), SUN_INTENSITY);
  sun.position.copy(RAIN ? KEY_DIR : sunDir);
  sun.castShadow = quality > 0;
  sun.shadow.camera.far = FAR_SHADOW;
  sun.shadow.radius = 1.6; sun.shadow.bias = -0.00006; sun.shadow.normalBias = 0.018;
  // 內建的分層位置是依遠近平均算的，這裡固定在車子剛好放得進近層的距離
  Object.defineProperty(sun.shadow._cascadeSplits, 1, { get: () => NEAR_SHADOW, set() {} });
  scene.add(sun);
  scene.fog = new THREE.FogExp2(HAZE, FOG_DENSITY);
  return { sun };
}
