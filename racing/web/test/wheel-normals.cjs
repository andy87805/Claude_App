// 車輪網格的面要朝外（背面剔除下才不會「透過去」）。需要本機伺服器：cd racing/web && python3 -m http.server 8765
//   node racing/web/test/wheel-normals.cjs [網址]
// 檢查：每顆車輪的輪胎面（胎面、胎壁、胎唇）有 95% 以上的三角形繞序朝外：以輪胎剖面中心環（輪心平面上、半徑 0.30 m）為基準，
// 面的法線要指向遠離這個環的方向。輪蓋混有放射細肋（圓管一半的面本來就朝內），用截圖檢查。
const { chromium } = require('playwright');

const url = process.argv[2] || 'http://localhost:8765/index.html';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await page.addInitScript(() => localStorage.setItem('apex-formula-settings', JSON.stringify({ quality: 1 })));
  await page.goto(url);
  await page.waitForSelector('#menu.show', { timeout: 240000 });
  const rows = await page.evaluate(() => {
    const T = __apex.THREE, out = [];
    const root = __apex.race.cars.length && __apex.scene.children.find((o) => o.getObjectByName && o.getObjectByName('Wheel_FL') && o.getObjectByName('Body'));
    for (const w of ['FL', 'FR', 'RL', 'RR']) {
      const wheel = root.getObjectByName('Wheel_' + w);
      const sx = w[1] === 'L' ? -1 : 1; // 車輪節點自己的座標：外側 = +x（右輪）／−x（左輪）
      let tyreOut = 0, tyreAll = 0;
      wheel.traverse((o) => {
        if (!o.isMesh) return;
        const isTyre = /^Tyre/.test(o.material.name);
        const g = o.geometry, pos = g.attributes.position, idx = g.index;
        const A = new T.Vector3(), B = new T.Vector3(), C = new T.Vector3(), n = new T.Vector3(), m = new T.Vector3();
        // 網格頂點是在車輪節點的座標系（或其子節點），先換到車輪節點座標
        const toWheel = new T.Matrix4().copy(wheel.matrixWorld).invert().multiply(o.matrixWorld);
        const tri = (idx ? idx.count : pos.count) / 3;
        for (let t = 0; t < tri; t++) {
          const i = [0, 1, 2].map((k) => (idx ? idx.getX(3 * t + k) : 3 * t + k));
          A.fromBufferAttribute(pos, i[0]).applyMatrix4(toWheel); B.fromBufferAttribute(pos, i[1]).applyMatrix4(toWheel); C.fromBufferAttribute(pos, i[2]).applyMatrix4(toWheel);
          n.subVectors(B, A).cross(m.subVectors(C, A));
          if (n.lengthSq() < 1e-14) continue;
          m.addVectors(A, B).add(C).multiplyScalar(1 / 3);
          if (!isTyre) continue;
          const rad = Math.hypot(m.y, m.z) || 1;
          const ring = new T.Vector3(0, (m.y / rad) * 0.30, (m.z / rad) * 0.30); // 剖面中心環上最近的點
          tyreAll++; if (n.dot(m.sub(ring)) > 0) tyreOut++;
        }
      });
      out.push({ w, tyre: tyreOut / tyreAll, tyreAll });
    }
    return out;
  });
  let fails = 0;
  for (const r of rows) {
    const ok = r.tyre >= 0.95;
    console.log(`  ${ok ? 'ok  ' : 'FAIL'} Wheel_${r.w} 輪胎面朝外 ${(r.tyre * 100).toFixed(1)}%（${r.tyreAll} 面）`);
    fails += !ok;
  }
  console.log(fails ? `\n${fails} 項失敗` : '\n全部通過');
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
