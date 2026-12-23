// 比賽中會造成卡頓的事：單格畫太多、太多記憶體垃圾、臨時編譯著色器、重配顯示卡記憶體、大量上傳、同步等待（真的瀏覽器）
//   node racing/web/test/hitch.cjs [畫質] [weather] [track] [秒數] [drive|watch|finish|trial] [網址]
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const [q = '1', weather = 'rain', track = 'apex', secs = '40', how = 'drive', url = 'http://localhost:8765/index.html'] = process.argv.slice(2);
const LIMIT_TRIS = 2.8e6, LIMIT_KB = 420;
(async () => {
  const b = await chromium.launch({ args: ['--enable-precise-memory-info', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 320, height: 180 } }), errors = [];
  page.setDefaultTimeout(170000); page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(([quality, weather, track]) => {
    localStorage.setItem('apex-formula-settings', JSON.stringify({ quality, weather, track }));
    let now = 0, cb = null; const clock = performance.now.bind(performance); window.__clock = clock; performance.now = () => now; window.requestAnimationFrame = (f) => { cb = f; return 1; };
    const G = WebGL2RenderingContext.prototype, ev = window.__ev = { frame: -1, log: [], up: 0, ups: [] };
    const note = (k, s) => { if (ev.frame >= 0) ev.log.push([ev.frame, k, s, (new Error().stack.match(/js\/[\w/.]+:\d+/g) || []).filter((x) => !/vendor/.test(x)).slice(0, 2).join(' < ')]); };
    const wrap = (n, f) => { const o = G[n]; G[n] = function (...a) { f.apply(this, a); return o.apply(this, a); }; };
    const src = new WeakMap(); wrap('shaderSource', (s, t) => src.set(s, ['TYPE', 'NAME'].map((k) => (t.match(new RegExp('#define SHADER_' + k + ' (\\S*)')) || [])[1]).join('/') + ' ' + (t.match(/#define (USE_\w+|NUM_\w+ \d+)/g) || []).map((x) => x.slice(8)).join(',')));
    const at = new WeakMap(); wrap('attachShader', (p, s) => at.set(p, src.get(s)));
    wrap('linkProgram', (p) => note('編譯', at.get(p) + '（' + ev.who + '）'));
    for (const n of ['renderbufferStorage', 'renderbufferStorageMultisample', 'texStorage2D', 'texStorage3D']) wrap(n, (...a) => note('配置', a.slice(-2).join('x')));
    wrap('bufferData', (t, d) => { const s = typeof d === 'number' ? d : d ? d.byteLength : 0; if (s > 4096) note('新緩衝', s); });
    wrap('bufferSubData', (t, o, d, i, l) => { ev.up += l ? l * d.BYTES_PER_ELEMENT : d.byteLength; });
    for (const n of ['texSubImage2D', 'texImage2D']) wrap(n, (...a) => { const s = a[a.length - 1]; const by = s && s.width ? s.width * s.height * 4 : s && s.byteLength || 0; ev.tex = (ev.tex || 0) + by; if (by > 5e5) note('大貼圖', s.width ? s.width + 'x' + s.height : by); });
    for (const n of ['readPixels', 'finish', 'getBufferSubData']) wrap(n, () => note('同步等待', n));
    ev.calls = ev.tris = 0;
    for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) {
      const o = G[n]; G[n] = function (...a) { ev.calls++; const c = n === 'drawArrays' ? a[2] : n === 'drawRangeElements' ? a[3] : n === 'drawArraysInstanced' ? a[2] * a[3] : a[1] * (n === 'drawElementsInstanced' ? a[4] : 1); ev.tris += c / 3; if (!ev.skip) return o.apply(this, a); };
    }
    window.__step = (ms) => { now += ms; const f = cb; cb = null; f(now); };
  }, [+q, weather, track]);
  await page.goto(url);
  await page.waitForFunction(() => window.__apex && document.querySelector('#menu.show'), null, { polling: 300 });
  const r = await page.evaluate(async ([secs, how]) => {
    __step(16); document.querySelector(how === 'watch' ? '#btn-watch' : how === 'trial' ? '#btn-trial' : '#btn-start').click(); const race = __apex.race, ev = __ev;
    if (how !== 'watch') race.player.driver = new __apex.AIDriver(race, race.player, 0.97, 0.6);
    if (how === 'finish') race.laps = 1; // 一圈就衝線
    const big = [], cpu = [], T = []; let mem = 0, last = performance.memory.usedJSHeapSize; let calls = 0, tris = 0, f = 0, sum = 0;
    const R = __apex.renderer, draw = R.renderBufferDirect; R.renderBufferDirect = function (cam, sc, g, m, o, gr) { ev.who = `${o.parent && o.parent.name}/${o.name}/${m.name}`; draw.call(this, cam, sc, g, m, o, gr); };
    __ev.skip = true; // 只看指令，不真的畫
    const wall = Date.now(); ev.frame = 0;
    for (; f < secs * 60 && Date.now() - wall < 75000; f++) { // 座艙、追車等視角輪著換，和玩家按 C 一樣
      ev.frame = f; ev.up = ev.tex = ev.calls = ev.tris = 0;
      if (how !== 'watch' && f % 240 === 239) __apex.rig.mode = (__apex.rig.mode + 1) % 5;
      const c0 = __clock(); __step(16.667); cpu.push(__clock() - c0); T.push(ev.tris); { const h = performance.memory.usedJSHeapSize; if (h > last) mem += h - last; last = h; } calls = Math.max(calls, ev.calls); tris = Math.max(tris, ev.tris); if (f % 60 === 0) await new Promise((r) => setTimeout(r));
      const mb = (ev.up + ev.tex) / 1048576; sum += mb; if (mb > 1.5) big.push([f, +mb.toFixed(1), +(ev.tex / 1048576).toFixed(1)]);
    }
    const m = {}; for (const [fr, k, s, w] of ev.log) { const key = `${k} ${s} @ ${w}`; (m[key] = m[key] || []).push(fr); }
    return { T, mem: Math.round(mem / f / 1024), m: Object.entries(m).map(([k, v]) => `${k}  ×${v.length} 第 ${[...new Set(v)].slice(0, 6).join(',')} 格`), big: big.length, bigs: big.slice(0, 5), avg: sum / f, f, calls, tris: Math.round(tris), cpu, phase: race.phase };
  }, [+secs, how]);
  console.log(`== 畫質 ${q} ${weather} ${track} ${how}（${r.phase}，${r.f} 格）平均每格上傳 ${r.avg.toFixed(2)} MB；超過 1.5 MB 的格 ${r.big} ${JSON.stringify(r.bigs)}`);
  const c = r.cpu.slice(5), so = [...c].sort((a, b) => a - b), pick = (x) => so[Math.floor(so.length * x)].toFixed(1);
  const big = [...r.T].sort((a, b) => a - b); console.log(`   三角形每格 中位 ${(big[big.length >> 1] / 1e6).toFixed(2)} / 99% ${(big[Math.floor(big.length * 0.99)] / 1e6).toFixed(2)} / 最多 ${(big.at(-1) / 1e6).toFixed(2)} 百萬；產生垃圾約 ${r.mem} KB／格`);
  console.log(`   繪圖指令最多 ${r.calls}、三角形最多 ${r.tris}；CPU 每格 中位 ${pick(0.5)} / 95% ${pick(0.95)} / 99% ${pick(0.99)} / 最久 ${so.at(-1).toFixed(1)} 毫秒；超過 2 倍中位的格：` + c.map((v, i) => [i + 5, +v.toFixed(1)]).filter((x) => x[1] > 2 * pick(0.5)).slice(0, 24).map((x) => x.join('=')).join(' '));
  console.log(r.m.filter((x) => /^編譯/.test(x) || !/第 0(,1)? 格$/.test(x)).slice(0, 40).join('\n') || '開賽後沒有編譯或重配');
  await b.close(); assert.deepEqual(errors, []);
  assert.ok(big.at(-1) < LIMIT_TRIS, `單格三角形 ${(big.at(-1) / 1e6).toFixed(2)} 百萬，超過 ${LIMIT_TRIS / 1e6} 百萬：車一多就會掉格`);
  assert.ok(r.mem < LIMIT_KB, `每格產生 ${r.mem} KB 垃圾，超過 ${LIMIT_KB} KB`);
  assert.ok(!r.m.some((x) => /^(編譯|同步等待)/.test(x)), '比賽中不該臨時編譯著色器'); assert.equal(r.big, 0, '單格上傳太多');
})().catch((e) => { console.error(String(e.message || e).slice(0, 300)); process.exit(1); });
