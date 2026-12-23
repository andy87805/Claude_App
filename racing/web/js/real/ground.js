// 地面與護牆材質：實拍素材用世界座標取樣（兩種比例混合，看不出重複）
import * as THREE from 'three';
import { noise } from './noise.js';
import { sunDir, RAIN } from './sun.js';
import { rainTime } from './rain.js';
const COMMON = /* glsl */`
varying vec3 vWPos;
uniform sampler2D tD, tN, tD2, tNoise;
uniform vec3 uMean, uMean2;
// 兩種角度與比例的取樣依雜訊混合，看不出磁磚重複
vec3 noTile( sampler2D t, vec2 uv, float k ) {
  vec3 a = texture2D( t, uv ).rgb;
  vec3 b = texture2D( t, mat2( 0.7986, 0.6018, -0.6018, 0.7986 ) * uv * 0.83 + 0.37 ).rgb;
  return mix( a, b, k );
}
vec3 gNrm; float gRough;
`;
// 濕路面：gWet 寫進畫面的 alpha（1 = 不反射），後製的濕地反射靠它知道哪裡是水
const WET = /* glsl */`
float gWet = 0.0; uniform float uRainT;
vec3 h3( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) ); q += dot( q, q.yxz + 33.33 ); return fract( ( q.xxy + q.yzz ) * q.zyx ); }
// 雨滴打在水面的一圈圈漣漪
vec2 ripple( vec2 p, float size, float seed ) {
  vec2 g = p / size, c = floor( g ); vec3 r = h3( c + seed ); float t = fract( uRainT * ( 1.1 + r.z ) + r.x * 7.0 );
  vec2 d = fract( g ) - 0.25 - r.yz * 0.5; float l = length( d ), w = l - t * 0.42;
  return d / max( l, 1e-3 ) * sin( w * 55.0 ) * smoothstep( 0.09, 0.0, abs( w ) ) * ( 1.0 - t ) * smoothstep( 0.42, 0.3, l );
}
vec2 ripples( vec2 p ) { return ripple( p, 0.42, 3.0 ) + ripple( p + 0.31, 0.27, 17.0 ) + ripple( p * 1.07 + 5.7, 0.61, 41.0 ); }`;
const wetBody = {
  Road: /* glsl */`
    { vec2 q = vWPos.xz; float far = length( vViewPosition );
      vec4 w1 = texture2D( tNoise, q * 0.017 ), w2 = texture2D( tNoise, q * 0.083 ), w3 = texture2D( tNoise, vec2( vUv.x * 2.1, vUv.y * 0.02 ) );
      float side = min( vUv.x, 1.0 - vUv.x );
      float pool = smoothstep( 0.47, 0.66, w1.g * 0.45 + w2.r * 0.25 + w3.b * 0.3 + 0.10 * smoothstep( 0.16, 0.0, side ) ); // 積水：路邊與拖痕裡比較多
      diffuseColor.rgb *= mix( 0.34, 0.16, pool );
      vec2 rp = ripples( q ) * exp( -far * 0.075 );
      vec2 wind = ( texture2D( tNoise, q * 0.31 + uRainT * vec2( 0.021, 0.013 ) ).rg + texture2D( tNoise, q * 0.77 - uRainT * vec2( 0.017, 0.031 ) ).gb - 1.0 ) * exp( -far * 0.012 );
      gNrm = mix( gNrm * 0.55, gNrm * 0.04, pool ) + vec3( rp.x, 0.0, rp.y ) * mix( 0.05, 0.22, pool ) + vec3( wind.x, 0.0, wind.y ) * 0.045;
      gRough = mix( 0.34, 0.12, pool ) + 0.05 * w2.g; gWet = mix( 0.62, 1.0, pool ); }`,
  Apron: 'diffuseColor.rgb *= 0.24; gRough = 0.62; gWet = 0.22;',
  Kerb: 'diffuseColor.rgb *= 0.72; gRough = 0.24; gWet = 0.5;',
  Grass: 'diffuseColor.rgb *= 0.55; gRough = 1.0;', Terrain: 'diffuseColor.rgb *= 0.55; gRough = 1.0;',
  Gravel: 'diffuseColor.rgb *= 0.45; gRough = 0.55;', Concrete: 'diffuseColor.rgb *= 0.6; gRough = 0.4;',
};
const BODY = {
  // 柏油：深灰、骨材顆粒、沿行車方向的拖痕、鋪設接縫、邊緣積塵
  Road: /* glsl */`
    vec2 p = vWPos.xz;
    vec4 n1 = texture2D( tNoise, p * 0.012 ), n2 = texture2D( tNoise, p * 0.09 ), n3 = texture2D( tNoise, p * 0.55 );
    vec4 st = texture2D( tNoise, vec2( vUv.x * 2.6, vUv.y * 0.09 ) );
    vec4 st2 = texture2D( tNoise, vec2( vUv.x * 9.0, vUv.y * 0.22 ) );
    float k = smoothstep( 0.4, 0.6, n2.r );
    vec3 d = noTile( tD, p * 0.5, k ) / uMean;
    float agg = clamp( dot( d, vec3( 0.333 ) ), 0.0, 5.0 );
    float dist = length( vViewPosition );
    agg = mix( agg, 1.0, 0.1 );
    vec3 d2 = noTile( tD2, p * 0.09, k ) / uMean2;
    vec3 col = vec3( 0.058, 0.057, 0.056 ) * agg * mix( 1.0, d2.g, 0.55 );
    col *= mix( 0.68, 1.26, st.r ) * mix( 0.84, 1.16, st2.g ) * mix( 0.86, 1.12, n1.g );
    float line = smoothstep( 0.30, 0.08, abs( vUv.x - 0.5 + ( n1.b - 0.5 ) * 0.3 ) ); col *= mix( 1.08, 0.74, line * mix( 0.55, 1.0, st2.r ) );
    float edge = min( vUv.x, 1.0 - vUv.x );
    float seam = smoothstep( 0.0016, 0.0004, abs( vUv.x - 0.5 + ( n3.r - 0.5 ) * 0.0012 ) ) * 0.35;
    col *= 1.0 - seam;
    float dust = smoothstep( 0.045, 0.0, edge + ( n2.b - 0.5 ) * 0.035 + ( n3.a - 0.5 ) * 0.03 ) * clamp( agg, 0.4, 1.6 );
    col = mix( col, vec3( 0.135, 0.122, 0.095 ), dust * 0.28 );
    float wear = smoothstep( 0.62, 0.86, n2.g ) * 0.3; col = mix( col, col * 0.72, wear );
    diffuseColor.rgb = col;
    vec3 tn = noTile( tN, p * 0.5, k ) * 2.0 - 1.0;
    gNrm = vec3( tn.x, 0.0, -tn.y ) * 1.0 * exp( -dist * 0.05 ) + vec3( n3.g - 0.5, 0.0, n3.b - 0.5 ) * 0.035;
    gRough = mix( 0.70, 0.9, st.g ) - 0.1 * wear + 0.1 * dust;`,
  Apron: /* glsl */`
    vec2 p = vWPos.xz;
    vec4 n1 = texture2D( tNoise, p * 0.02 ), n2 = texture2D( tNoise, p * 0.13 ), n3 = texture2D( tNoise, p * 0.7 );
    float k = smoothstep( 0.4, 0.6, n2.r );
    vec3 d = noTile( tD, p * 0.42, k ) / uMean; vec3 d2 = noTile( tD2, p * 0.13, k ) / uMean2;
    diffuseColor.rgb = vec3( 0.088, 0.085, 0.08 ) * mix( vec3( 1.0 ), clamp( d, 0.0, 4.0 ), 0.65 ) * mix( 1.0, d2.g, 0.8 ) * mix( 0.8, 1.15, n1.r );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.12, 0.11, 0.075 ), smoothstep( 0.6, 0.8, n2.b ) * 0.4 );
    vec3 tn = noTile( tN, p * 0.42, k ) * 2.0 - 1.0;
    gNrm = vec3( tn.x, 0.0, -tn.y ) * exp( -length( vViewPosition ) * 0.05 );
    gRough = 0.88;`,
  Grass: /* glsl */`
    vec2 p = vWPos.xz;
    vec4 n0 = texture2D( tNoise, p * 0.0043 ), n1 = texture2D( tNoise, p * 0.021 ), n2 = texture2D( tNoise, p * 0.17 ), n3 = texture2D( tNoise, p * 0.9 );
    float k = smoothstep( 0.35, 0.65, n2.r );
    vec3 a = noTile( tD, p * 0.55, k ) / uMean, m = noTile( tD2, p * 0.31, k ) / uMean2;
    vec3 a2 = noTile( tD, p * 0.137, n1.a ) / uMean;
    a = mix( a, a * a2, 0.35 );
    float dry = smoothstep( 0.52, 0.86, n1.r * 0.55 + n2.g * 0.3 + n0.b * 0.25 );
    vec3 green = mix( vec3( 0.032, 0.046, 0.010 ), vec3( 0.056, 0.067, 0.016 ), n1.g );
    vec3 straw = vec3( 0.105, 0.092, 0.040 );
    vec3 col = green * a;
    col = mix( col, straw * mix( a, m, 0.6 ), dry * 0.6 );
    col = mix( col, vec3( 0.07, 0.054, 0.033 ) * m, smoothstep( 0.72, 0.9, n2.b * 0.7 + n1.b * 0.35 ) * 0.8 );
    col *= mix( 0.55, 1.35, n2.a ) * mix( 0.62, 1.4, n3.r ) * mix( 0.8, 1.2, texture2D( tNoise, p * 2.7 ).g );
    // 斜看草地時看到的是草葉側面與背光透光：掠射角偏亮偏黃
    vec3 vd = normalize( cameraPosition - vWPos );
    float graz = pow( 1.0 - clamp( vd.y, 0.0, 1.0 ), 5.0 );
    float back = pow( clamp( dot( -vd, uSun ) * 0.5 + 0.5, 0.0, 1.0 ), 3.0 );
    col *= 1.0 + graz * ( 0.05 + 0.5 * back ) * vec3( 1.0, 0.95, 0.5 );
    diffuseColor.rgb = col;
    vec3 tn = noTile( tN, p * 0.55, k ) * 2.0 - 1.0;
    gNrm = vec3( tn.x, 0.0, -tn.y ) * 1.1 * exp( -length( vViewPosition ) * 0.03 ) + vec3( n2.g - 0.5, 0.0, n2.b - 0.5 ) * 0.5;
    gRough = 1.0;`,
  Gravel: /* glsl */`
    vec2 p = vWPos.xz;
    vec4 n1 = texture2D( tNoise, p * 0.03 ), n2 = texture2D( tNoise, p * 0.21 );
    float k = smoothstep( 0.4, 0.6, n2.r );
    vec3 d = noTile( tD, p * 0.8, k ) / uMean;
    diffuseColor.rgb = vec3( 0.23, 0.2, 0.15 ) * mix( vec3( 1.0 ), clamp( d, 0.0, 4.0 ), 0.75 ) * mix( 0.72, 1.18, n1.r ) * mix( 0.8, 1.12, n2.g );
    vec3 dL = noTile( tD, p * 0.21, 1.0 - k ) / uMean; vec4 n3 = texture2D( tNoise, p * 0.62 );
    diffuseColor.rgb *= mix( 0.72, 1.18, smoothstep( 0.2, 1.7, dL.g ) ) * mix( 0.7, 1.2, n3.r );
    float rake = sin( dot( p, vec2( 0.94, 0.34 ) ) * 17.0 + n2.b * 5.0 + n1.g * 9.0 ); diffuseColor.rgb *= 1.0 + 0.05 * rake * exp( -length( vViewPosition ) * 0.012 );
    vec3 tn = noTile( tN, p * 0.8, k ) * 2.0 - 1.0;
    gNrm = vec3( rake * 0.10, 0.0, rake * 0.04 ) * exp( -length( vViewPosition ) * 0.03 ) + vec3( tn.x, 0.0, -tn.y ) * 1.5 * exp( -length( vViewPosition ) * 0.02 ) + vec3( n2.g - 0.5, 0.0, n2.b - 0.5 ) * 0.55;
    gRough = 1.0;`,
  // 混凝土護牆：接縫、雨痕、底部潮濕發綠、輪胎擦痕
  Concrete: /* glsl */`
    vec4 n1 = texture2D( tNoise, vec2( vUv.x * 0.11, vUv.y * 0.12 ) ), n2 = texture2D( tNoise, vec2( vUv.x * 0.83, vUv.y * 0.10 ) ); n2.g = mix( 1.0, n2.g * 0.6 + texture2D( tNoise, vec2( vUv.x * 3.1, vUv.y * 0.07 ) ).r * 0.4, smoothstep( 0.35, 0.65, n1.b ) );
    vec4 n4 = texture2D( tNoise, vUv * vec2( 0.9, 1.6 ) );
    vec3 d = texture2D( tD, vUv * vec2( 1.0, 1.4 ) ).rgb / uMean;
    float lum = dot( d, vec3( 0.333 ) );
    vec3 col = vec3( 0.29, 0.28, 0.26 ) * mix( 1.0, lum, 0.9 ) * mix( 0.8, 1.1, n1.r );
    float f = abs( fract( vUv.x ) - 0.5 ) * 2.0; col *= 1.0 - 0.7 * smoothstep( 0.988, 0.995, f );
    col *= mix( 0.58, 1.0, smoothstep( 0.15, 0.6, n2.g ) );
    float low = smoothstep( 0.55, 0.18, vUv.y + ( n4.r - 0.5 ) * 0.25 );
    col = mix( col, vec3( 0.12, 0.125, 0.08 ), low * 0.6 );
    float scuff = smoothstep( 0.68, 0.8, texture2D( tNoise, vec2( vUv.x * 0.35, vUv.y * 4.0 ) ).b ) * smoothstep( 0.15, 0.3, vUv.y ) * smoothstep( 0.5, 0.4, vUv.y );
    col = mix( col, vec3( 0.03 ), scuff * 0.55 );
    diffuseColor.rgb = col;
    gNrm = vec3( 0.0 ); gRough = 0.92;`,
  // 路緣石：保留原本的紅白條紋貼圖，加上褪色、胎痕與灰塵
  Kerb: /* glsl */`
    vec2 p = vWPos.xz;
    vec4 n2 = texture2D( tNoise, p * 0.19 ), n3 = texture2D( tNoise, p * 0.8 );
    vec3 b = texture2D( map, vMapUv ).rgb;
    vec3 d2 = texture2D( tD2, p * 0.4 ).rgb / uMean2, d = texture2D( tD, p * 0.8 ).rgb / uMean;
    b = mix( b, vec3( dot( b, vec3( 0.333 ) ) ), 0.12 ) * vec3( 0.58, 0.55, 0.52 );
    b *= mix( 1.0, d2.g, 0.6 ) * mix( 1.0, clamp( dot( d, vec3( 0.333 ) ), 0.2, 2.0 ), 0.25 );
    float chip = smoothstep( 0.66, 0.76, n3.r * 0.6 + n2.b * 0.4 ); b = mix( b, vec3( 0.15, 0.145, 0.135 ), chip * 0.75 );
    float rub = smoothstep( 0.45, 0.8, texture2D( tNoise, vec2( vMapUv.x * 1.7, vMapUv.y * 0.035 ) ).r );
    b = mix( b, vec3( 0.03 ), rub * 0.62 );
    diffuseColor.rgb = b;
    gNrm = vec3( n3.g - 0.5, 0.0, n3.b - 0.5 ) * 0.12; gRough = mix( 0.62, 0.9, n2.g );`,
};
BODY.Terrain = BODY.Grass;

const MEANS = { asphalt_d: [0.013, 0.010, 0.009], asphalt2_d: [0.246, 0.228, 0.217], grass_d: [0.127, 0.163, 0.033], meadow_d: [0.326, 0.24, 0.106], gravel_d: [0.079, 0.078, 0.073], concrete_d: [0.272, 0.241, 0.165] };
const SETS = {
  Road: ['asphalt_d', 'asphalt_n', 'asphalt2_d'], Apron: ['asphalt_d', 'asphalt_n', 'asphalt2_d'], Kerb: ['asphalt_d', 'asphalt_n', 'asphalt2_d'],
  Grass: ['grass_d', 'grass_n', 'meadow_d'], Terrain: ['grass_d', 'grass_n', 'meadow_d'], Gravel: ['gravel_d', 'gravel_n', 'gravel_d'], Concrete: ['concrete_d', 'concrete_n', 'concrete_d'],
};

export function photorealMaterials(mats, T) {
  for (const [name, [d, n, d2]] of Object.entries(SETS)) {
    const old = mats[name];
    const m = new THREE.MeshStandardMaterial({ name, color: 0xffffff, roughness: 1, metalness: 0 });
    if (name === 'Kerb') m.map = old.map;
    m.defines = { ...m.defines, USE_UV: '' };
    m.polygonOffset = old.polygonOffset; m.polygonOffsetFactor = old.polygonOffsetFactor; m.polygonOffsetUnits = old.polygonOffsetUnits;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { tD: { value: T[d] }, tN: { value: T[n] }, tD2: { value: T[d2] }, tNoise: { value: noise() }, uSun: { value: sunDir },
        uRainT: rainTime, uMean: { value: new THREE.Vector3(...MEANS[d]) }, uMean2: { value: new THREE.Vector3(...MEANS[d2]) } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uSun;\n' + COMMON + (RAIN ? WET : ''))
        .replace('#include <map_fragment>', '{' + BODY[name] + (RAIN ? wetBody[name] : '') + '}')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( gRough, 0.05, 1.0 );')
        .replace('#include <normal_fragment_maps>', `{ vec3 nw = inverseTransformDirection( normal, viewMatrix );
          normal = normalize( ( viewMatrix * vec4( normalize( nw + gNrm ), 0.0 ) ).xyz ); }`);
      if (RAIN) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = 1.0 - gWet;');
    };
    m.customProgramCacheKey = () => 'real-' + name + (RAIN ? '-wet' : '');
    mats[name] = m;
  }
  if (RAIN) { mats.LinePaint.roughness = 0.2; mats.Road.envMapIntensity = 0.35; mats.Apron.envMapIntensity = 0.35; mats.Grass.envMapIntensity = mats.Terrain.envMapIntensity = 0.1; }
  // 圍網：遠處 alphaTest 會變成閃爍的黑點，改成半透明混合
  const f = mats.Fence;
  f.forceSinglePass = true; // 不然引擎每格都把這個材質重設好幾次（先畫背面再畫正面）
  f.alphaTest = 0; f.transparent = true; f.depthWrite = false; f.color.setRGB(0.42, 0.43, 0.42); f.metalness = 0.2; f.roughness = 0.6; f.opacity = 0.6;
  mats.Tyre.color.setRGB(0.62, 0.61, 0.6); mats.Tyre.roughness = 1.25;
  mats.LinePaint.color.setRGB(0.55, 0.55, 0.52); mats.LinePaint.roughness = 0.75;
  mats.TecProBlue.color.setRGB(0.035, 0.095, 0.26); mats.TecProBlue.roughness = 0.75;
  mats.MarshalOrange.color.setRGB(0.55, 0.17, 0.025);
  mats.KerbYellow.color.setRGB(0.6, 0.42, 0.03); mats.KerbYellow.roughness = 0.7;
}

/** 建築與設施的塗裝面：雨痕、褪色、接縫（世界座標，不需要 UV）。mode：0 一般塗裝、1 浪板、2 玻璃帷幕 */
function weathered(m, mode, dirt) {
  if (!m) return;
  m.onBeforeCompile = (s) => {
    s.uniforms.tNoise = { value: noise() };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNrm;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wq = vec4( transformed, 1.0 ); vec3 wn = objectNormal;
        #ifdef USE_INSTANCING
          wq = instanceMatrix * wq; wn = mat3( instanceMatrix ) * wn;
        #endif
        vWPos = ( modelMatrix * wq ).xyz; vWNrm = mat3( modelMatrix ) * wn;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNrm; uniform sampler2D tNoise; float wRough = 0.0; vec3 wBump = vec3( 0.0 );')
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 wn = normalize( vWNrm ); float h = abs( wn.x ) > abs( wn.z ) ? vWPos.z : vWPos.x, wall = 1.0 - smoothstep( 0.5, 0.8, abs( wn.y ) );
          vec4 a = texture2D( tNoise, vWPos.xz * 0.07 + vWPos.y * 0.05 ), st = texture2D( tNoise, vec2( h * 0.55, vWPos.y * 0.045 ) ), f = texture2D( tNoise, vec2( h, vWPos.y ) * 0.6 + vWPos.zx * 0.3 );
          float streak = wall * smoothstep( 0.52, 0.85, st.r * 0.7 + st.b * 0.3 );
          diffuseColor.rgb *= mix( 1.0, mix( 0.90, 1.05, a.r ), ${dirt.toFixed(2)} * 2.0 ) * mix( 1.0, 0.9 + 0.2 * f.g, ${dirt.toFixed(2)} );
          diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.42, 0.39, 0.33 ), ( streak * 0.38 + ( 1.0 - wall ) * step( 0.0, wn.y ) * smoothstep( 0.4, 0.75, a.g ) * 0.4 ) * ${dirt.toFixed(2)} );
          wRough = ( streak * 0.25 + ( f.r - 0.5 ) * 0.2 ) * ${dirt.toFixed(2)};
          ${mode === 1 ? `float r = h * 5.0, fd = 1.0 - smoothstep( 0.15, 0.5, fwidth( r ) ), t = fract( r ); // 浪板：每 20 公分一道
          float slope = smoothstep( 0.30, 0.36, t ) * ( 1.0 - smoothstep( 0.42, 0.48, t ) ) - smoothstep( 0.72, 0.78, t ) * ( 1.0 - smoothstep( 0.84, 0.90, t ) );
          wBump = ( abs( wn.x ) > abs( wn.z ) ? vec3( 0.0, 0.0, 1.0 ) : vec3( 1.0, 0.0, 0.0 ) ) * slope * 0.7 * fd; diffuseColor.rgb *= 1.0 - 0.12 * step( 0.45, t ) * fd;` : ''}
          ${mode === 2 ? 'float pane = texture2D( tNoise, floor( vec2( h / 2.4, vWPos.y / 1.6 ) ) * 0.13 ).r; wBump = ( texture2D( tNoise, floor( vec2( h / 2.4, vWPos.y / 1.6 ) ) * 0.137 ).rgb - 0.5 ) * 0.035; diffuseColor.rgb *= mix( 0.6, 1.8, pane );' : ''}
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp( roughnessFactor + wRough, 0.03, 1.0 );')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize( normal + ( viewMatrix * vec4( wBump, 0.0 ) ).xyz );');
  };
  m.customProgramCacheKey = () => `weathered-${mode}-${dirt}`;
}

/** 建築材質：真實的反照率（不是純白純黑）＋風化 */
export function weatherBuildings(mats) {
  const set = (n, c, rough, metal, mode, dirt) => { const m = mats[n]; if (!m) return; if (c) m.color.setRGB(...c); m.roughness = rough; m.metalness = metal; weathered(m, mode, dirt); };
  set('BuildingWhite', [0.62, 0.615, 0.59], 0.6, 0, 0, 0.6);
  set('Roof', [0.42, 0.435, 0.45], 0.5, 0.35, 1, 0.7);
  set('Gantry', [0.10, 0.11, 0.12], 0.55, 0.3, 0, 0.8);
  set('Metal', [0.42, 0.43, 0.44], 0.45, 0.85, 0, 0.6);
  set('Glass', [0.025, 0.032, 0.036], 0.06, 0, 2, 0.3);
  set('GarageWall', [0.55, 0.56, 0.57], 0.5, 0, 0, 0.12);
  set('GarageFloor', [0.20, 0.205, 0.21], 0.32, 0, 0, 0.7);
  set('AdBoard', null, 0.55, 0, 0, 0.6);
  set('ArchBanner', null, 0.6, 0, 0, 0.6);
  if (mats.Glass) mats.Glass.envMapIntensity = 1;
}
