import type { Turn, V } from '@/lib/globe'

export type View = {
  /** 圓心（從左上角算）和半徑，CSS 像素 */
  x: number; y: number; r: number
  turn: Turn; sun: V; time: number
  /** 這一段航線：起點、和航線垂直的方向、飛了多遠、全長 */
  from: V; axis: V; gone: number; far: number
  /** 飛機正下方，畫影子 */
  at: V
}

const VERTEX = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'
const FRAGMENT = `
precision highp float;
uniform vec2 uC; uniform float uR, uT, uGone, uFar; uniform mat3 uW; uniform vec3 uSun, uFrom, uAxis, uAt; uniform sampler2D uMap;
const float PI = 3.14159265;
const float TOP = 1.028;  // 陸地比海高
const vec3 LIGHT = vec3(-.49, .59, .64);

vec2 place(vec3 q) { return vec2(atan(q.x, q.z) / (2. * PI) + .5, acos(clamp(q.y, -1., 1.)) / PI); }
float coast(vec3 q) { vec2 u = place(q); return texture2D(uMap, vec2(u.x, (u.y * 511. + .5) / 1024.)).r * 2. - 1.; }
float part(vec2 u, vec2 corner) { return texture2D(uMap, (corner + .5 + vec2(fract(u.x), clamp(u.y, 0., 1.)) * vec2(511., 255.)) / 1024.).r; }
float cloud(vec3 q) { return part(place(q) + vec2(uT * .0022, 0.), vec2(512., 512.)); }

void main() {
  vec2 v = (gl_FragCoord.xy - uC) / uR;
  float d = dot(v, v), rim = sqrt(d), px = 1.2 / uR;

  // 大氣的光
  float lit = .45 + .55 * smoothstep(-.5, .5, dot(uW * vec3(v / max(rim, .001), 0.), uSun));
  float glow = (exp(-max(rim - 1., 0.) * 15.) * .75 + exp(-max(rim - 1., 0.) * 5.) * .2) * lit * smoothstep(1.45, 1.1, rim);
  vec4 c = vec4(vec3(.72, .89, 1.) * glow, glow);

  if (d < 1.) {
    float s = -1., r = 1.; bool top = false, hit = false; vec3 n, w;
    // 從陸地的高度一步一步往下走，先碰到陸地就是陸地，走到底就是海
    float high = sqrt(TOP * TOP - d), low = sqrt(1. - d);
    for (int i = 0; i < 12; i++) {
      n = vec3(v, mix(high, low, float(i) / 11.));
      r = length(n); n /= r; w = uW * n; s = coast(w); hit = i == 11;
      if (s > 0.) { hit = true; top = i == 0; break; }
    }
    if (hit) {
      vec2 u = place(w);
      vec3 L = uW * LIGHT, k;
      float cold = part(u, vec2(512., 768.));
      if (s > 0.) {
        float sand = part(u, vec2(0., 768.)), wood = part(u * vec2(1., .9) + vec2(.31, .05), vec2(512., 512.));
        k = mix(vec3(.38, .82, .55), vec3(.24, .70, .47), smoothstep(.52, .56, wood));
        k = mix(k, vec3(.97, .82, .53), smoothstep(.30, .36, sand));
        k = mix(k, vec3(1., .93, .74), smoothstep(.085, .06, s));
        k = mix(k, vec3(.97, .99, 1.), smoothstep(.36, .42, cold));
        if (!top) k = mix(vec3(.80, .55, .32), vec3(.70, .84, .96), step(.4, cold)) * (.82 + .3 * (r - 1.) / (TOP - 1.));
      } else {
        k = mix(vec3(.16, .47, .90), vec3(.22, .60, .96), smoothstep(-.95, -.55, s));
        k = mix(k, vec3(.40, .78, .99), smoothstep(-.34, -.30, s));
        // 從海岸往外推的浪
        float wave = abs(fract(s * 5.5 + uT * .22) - .5);
        k = mix(k, vec3(1.), smoothstep(.43, .48, wave) * smoothstep(-.75, -.1, s) * .55);
        k *= 1. - .22 * step(0., coast(normalize(w + L * .034)));
      }
      k *= 1. - .2 * smoothstep(.70, .76, cloud(normalize(w + L * .06)))
        - .24 * smoothstep(.0032, .0022, 1. - dot(w, normalize(uAt - L * .1)));
      k *= .84 + .2 * smoothstep(.12, .3, dot(n, LIGHT));
      float day = smoothstep(-.12, .16, dot(w, uSun));
      vec3 dark = k * vec3(.34, .45, .66) + vec3(.05, .07, .17);
      k = mix(dark, k, day) + vec3(1., .42, .16) * day * (1. - day) * .55;
      float lamp = part(u, vec2(0., 512.)), blink = .85 + .15 * sin(uT * 2.3 + u.x * 900. + u.y * 700.);
      k += (vec3(1., .80, .38) * smoothstep(.25, .8, lamp) * .9 + vec3(1., .48, .12) * lamp * .5) * (1. - day) * blink;
      k = mix(k, vec3(.70, .88, 1.), pow(1. - n.z, 3.) * .55 * lit);
      c = mix(c, vec4(k, 1.), smoothstep(1., 1. - px * 1.6, rim));
    }
  }

  const float HIGH = 1.065;
  if (d < HIGH * HIGH) {
    vec3 n = vec3(v, sqrt(HIGH * HIGH - d)) / HIGH, w = uW * n;
    float puff = smoothstep(.72, .77, cloud(w)) * smoothstep(.3, .46, n.z);
    float under = smoothstep(.74, .84, cloud(normalize(w + uW * LIGHT * .035)));
    vec3 k = mix(vec3(1.), vec3(.80, .88, .98), under * .8);
    k = mix(k * vec3(.46, .52, .80), k, smoothstep(-.12, .16, dot(w, uSun)));
    c = mix(c, vec4(k, 1.), puff * .88);
    // 航線：飛過的是實線，還沒飛的是虛線
    float along = atan(dot(w, cross(uAxis, uFrom)), dot(w, uFrom));
    float line = smoothstep(.0125 + px, .0125, abs(dot(w, uAxis))) * step(0., along) * step(along, uFar);
    float dash = smoothstep(.22, .3, abs(fract(along * 17. - uT * .5) - .5));
    c = mix(c, along < uGone ? vec4(1., .83, .25, 1.) : vec4(1.), line * (along < uGone ? 1. : dash * .85));
  }
  gl_FragColor = c;
}`

export type Globe = { canvas: HTMLCanvasElement; size(width: number, height: number): void; draw(view: View): void; stop(): void }

/** 地球。手機不能畫 3D、或圖片拿不到時回傳 null */
export async function makeGlobe(): Promise<Globe | null> {
  const picture = new Image()
  picture.src = '/world.webp'
  try {
    await picture.decode()
  } catch {
    return null
  }
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, powerPreference: 'low-power' })
  if (!gl) return null
  let at: Record<string, WebGLUniformLocation | null> = {}

  function build(): boolean {
    const program = gl!.createProgram()!
    for (const [type, source] of [[gl!.VERTEX_SHADER, VERTEX], [gl!.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl!.createShader(type)!
      gl!.shaderSource(shader, source.replace(/\/\/.*/g, '')) // 有些手機不收中文註解
      gl!.compileShader(shader)
      gl!.attachShader(program, shader)
    }
    gl!.linkProgram(program)
    if (!gl!.getProgramParameter(program, gl!.LINK_STATUS)) return false
    gl!.useProgram(program)
    gl!.bindBuffer(gl!.ARRAY_BUFFER, gl!.createBuffer())
    gl!.bufferData(gl!.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl!.STATIC_DRAW)
    const corner = gl!.getAttribLocation(program, 'p')
    gl!.enableVertexAttribArray(corner)
    gl!.vertexAttribPointer(corner, 2, gl!.FLOAT, false, 0, 0)
    gl!.pixelStorei(gl!.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl!.NONE)
    gl!.bindTexture(gl!.TEXTURE_2D, gl!.createTexture())
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.LUMINANCE, gl!.LUMINANCE, gl!.UNSIGNED_BYTE, picture)
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR)
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.REPEAT)
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE)
    at = Object.fromEntries(['uC', 'uR', 'uT', 'uGone', 'uFar', 'uW', 'uSun', 'uFrom', 'uAxis', 'uAt'].map((n) => [n, gl!.getUniformLocation(program, n)]))
    return true
  }
  if (!build()) return null
  // iPhone 切到別的 APP 久了會把畫布收走，回來時重做
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault())
  canvas.addEventListener('webglcontextrestored', build)

  let sharp = 1
  return {
    canvas,
    size(width, height) {
      sharp = Math.min(2, devicePixelRatio)
      canvas.width = Math.round(width * sharp)
      canvas.height = Math.round(height * sharp)
      gl.viewport(0, 0, canvas.width, canvas.height)
    },
    draw(v) {
      gl.uniform2f(at.uC!, v.x * sharp, canvas.height - v.y * sharp)
      gl.uniform1f(at.uR!, v.r * sharp)
      gl.uniform1f(at.uT!, v.time)
      gl.uniform1f(at.uGone!, v.gone)
      gl.uniform1f(at.uFar!, v.far)
      gl.uniformMatrix3fv(at.uW!, false, v.turn.flat())
      gl.uniform3fv(at.uSun!, v.sun)
      gl.uniform3fv(at.uFrom!, v.from)
      gl.uniform3fv(at.uAxis!, v.axis)
      gl.uniform3fv(at.uAt!, v.at)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    stop() {
      gl.getExtension('WEBGL_lose_context')?.loseContext()
      canvas.remove()
    },
  }
}
