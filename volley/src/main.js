// 遊戲進入點：選單（體育館裡的選角）→ 比賽 → 結算
// 網址參數：?demo 只看 AI 對打；?quickstart 直接用預設設定開打（真人先發），&pick=0–3 指定球員；?quality=low|medium|high；?debug 提供測試用掛鉤
import * as THREE from 'three';
import { createView, createBall3D } from './render/scene.js';
import { buildArena } from './render/arena.js';
import { QUALITY } from './render/quality.js';
import { loadPlayerModel } from './render/player-model.js';
import { createCast, prop } from './render/cast.js';
import { loadHero } from './render/hero.js';
import { poseCue } from './render/cues.js';
import { createDirector, CAMERA_NAMES } from './render/camera.js';
import { createEffects } from './render/effects.js';
import { createAudio } from './audio/audio.js';
import { createInput } from './input/keyboard-mouse.js';
import { createHud } from './ui/hud.js';
import { announce } from './ui/announce.js';
import { showMenu, showResult, showPause } from './ui/menu.js';
import { DEFAULT_CONFIG, validCharacter } from './ui/choice.js';
import { loadSettings, saveSettings } from './settings.js';
import { createMatch, stepMatch, takeEvents, advanceFixed } from './sim/match.js';
import { predictLanding } from './sim/ball.js';
import { createBrain, brainCommand } from './ai/ai.js';
import { FIXED_DT, BALL_RADIUS, CHAR_SCALE } from './sim/constants.js';
import { ROSTER } from './data/roster.js';

const canvas = document.getElementById('game');
const ui = document.getElementById('ui');
const boot = document.getElementById('boot');
const params = new URLSearchParams(location.search);
const settings = loadSettings(params.get('quality'));
const quality = QUALITY[settings.quality];
const progress = (v, text) => {
  boot.querySelector('.bar i').style.transform = `scaleX(${v})`;
  boot.querySelector('p').textContent = text;
};
const LOBBY_BALL = 0.105 / BALL_RADIUS; // 選單裡的人是真人尺寸，球也縮回真實大小
const BENCH_LIFT = 0.12; // 比賽裡的人比較小，坐在同一張板凳上要墊高一點
const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });

async function start() {
  progress(0.1, '準備繪圖…');
  const view = await createView(canvas, quality).catch((e) => { throw Object.assign(new Error('graphics'), { cause: e }); });
  ui.dataset.backend = view.backend;
  window.addEventListener('resize', () => view.resize());
  progress(0.3, '載入體育館與球員…');
  const [arena, model, aoi, mione, dmon] = await Promise.all([buildArena(view.scene, quality), loadPlayerModel(), loadHero('aoi'), loadHero('mione'), loadHero('dmon')])
    .catch((e) => { throw Object.assign(new Error('assets'), { cause: e }); });
  progress(0.7, '球員進場…');
  const cast = createCast(view.scene, model, { aoi, mione, dmon }, quality.detail);
  const ball3D = createBall3D();
  view.scene.add(ball3D);
  const effects = createEffects(view.scene, document.getElementById('fx'), quality);
  const audio = createAudio(settings.volume);
  const hud = createHud(ui);
  hud.visible(false);
  const director = createDirector(view.camera);
  const events = [];
  window.__volleyEvents = events;

  const app = {
    settings,
    click: () => audio.play('click', { gain: 0.5 }),
    setVolume(v) { settings.volume = v; audio.volume = v; saveSettings(settings); },
    setQuality(q) {
      settings.quality = q;
      saveSettings(settings);
      // 畫質牽涉材質與後製的組成，重新載入最乾淨
      const u = new URL(location.href);
      u.searchParams.delete('quality');
      location.replace(u);
    },
    onSelect: () => {},
  };

  /** 沒上場的人坐板凳；裁判站上裁判台 */
  function createExtras(playing) {
    const bench = [];
    for (const t of [0, 1]) {
      let k = 0;
      for (const c of cast.members[t]) {
        const on = playing.has(c);
        c.root.visible = true;
        if (!on) bench.push({ c, p: prop(t, (t === 0 ? -1 : 1) * (4.2 + 0.95 * k++), BENCH_LIFT, 7.02) });
      }
    }
    const ref = prop(0, 0, 1.2, -6.35);
    let signal = null, left = 0;
    return {
      signal(team) { signal = team === 0 ? 'ref_right' : 'ref_left'; left = 1.9; },
      update(dt, time, ball, mood) {
        for (const { c, p } of bench) c.update(p, dt, time, { clip: 'bench', yaw: -Math.PI / 2, lookAt: ball, mood: mood?.(p.team) });
        left -= dt;
        cast.referee.update(ref, dt, time, { clip: left > 0 ? signal : 'stand', yaw: Math.PI / 2, lookAt: ball });
      },
    };
  }

  /** 選單背景：選中的隊伍站在場上，被選的人往前一步 */
  function createLobby() {
    let team = 0, pick = 0, t = 0;
    const ps = [0, 1].map((k) => ROSTER[k].map(() => prop(k, 0, 0, 0)));
    const extras = createExtras(new Set(cast.all));
    cast.setScale(1);
    effects.reset();
    ball3D.visible = true;
    ball3D.scale.setScalar(LOBBY_BALL);
    return {
      select(a, b) { if (a !== team) director.cut(); team = a; pick = b; },
      update(dt) {
        t += dt;
        for (const k of [0, 1]) cast.members[k].forEach((c, i) => {
          c.root.visible = k === team;
          if (k !== team) return;
          const p = ps[k][i], on = i === pick;
          const n = ROSTER[k].length, mid = (n - 1) / 2, gap = Math.max(0.68, 1.84 / (n - 1)), shift = n > 3 ? -0.3 : 0; // 人多就往右移，別被選單蓋住
          const slide = Math.min(0, (innerWidth < 1200 ? 0.15 : 0.72) - ((pick - mid) * gap + shift)); // 選到的人會被選單蓋住時，整排往右滑
          const want = { x: on ? -4.25 : -5.0 - Math.abs(i - mid) * 0.1, z: (i - mid) * gap + shift + slide };
          const kx = p.pos.x === 0 ? 1 : 1 - Math.exp(-dt * 6);
          p.pos.x += (want.x - p.pos.x) * kx;
          p.pos.z += (want.z - p.pos.z) * kx;
          c.update(p, dt, t + i, { clip: 'idle', yaw: 0.12, lookAt: { x: -1, y: 1.55, z: 0.6 }, mood: on ? 'cheer' : undefined });
        });
        extras.update(dt, t, { x: -4, y: 1.5, z: 0 });
        ball3D.position.set(-3.6, 0.11, 0.42);
        arena.updateScore(null);
        director.still({ pos: { x: -0.5 + Math.sin(t * 0.25) * 0.08, y: 1.35, z: 1.0 }, look: { x: -4.7, y: 1.04, z: 0.86 }, fov: 41 });
        effects.idle();
      },
      dispose() {},
    };
  }

  /** 一場比賽（或展示）：模擬、AI、角色、輸入 */
  function createSession(config) {
    const match = createMatch({ firstServe: 0, ...config, seed: Date.now() % 1000000 });
    const brains = Object.fromEntries(match.players.filter((p) => !p.isHuman).map((p) => [p.id, createBrain(p.id, config.difficulty)]));
    const actors = match.players.map((p) => ({ p, c: cast.find(p), wasDown: false, air: false, bam: false, v: { x: 0, z: 0 }, contact: null }));
    const extras = createExtras(new Set(actors.map((a) => a.c)));
    const human = match.players.find((p) => p.isHuman) ?? null;
    cast.setScale(CHAR_SCALE);
    ball3D.scale.setScalar(1);
    const input = human ? createInput(canvas, {
      cycle: () => hud.flash(`${CAMERA_NAMES[director.cycle()]}視角`, 'note'),
      zoom: (step) => director.zoom(step),
    }) : null;
    const viewSide = human?.team === 1 ? -1 : 1; // 鏡頭右方對應的 z 正負
    let humanAim = null, pointTeam = null, squeakWait = 0;
    let ballOffset = { x: 0, y: 0, z: 0 }; // 球從手上交接給模擬時，用來抹平位置差
    let onEnd;
    const ended = new Promise((r) => { onEnd = r; });
    const snap = () => ({ ball: { ...match.ball.pos }, players: match.players.map((p) => ({ ...p.pos })) });
    let prev = snap(), curr = prev, acc = 0;
    events.length = 0;
    window.__volleyMatch = match;
    effects.reset();
    director.cut();
    hud.start(match);
    const _p = new THREE.Vector3();
    /** 世界座標 → 畫面像素 */
    const project = (pos, up) => {
      _p.set(pos.x, pos.y + up, pos.z).project(view.camera);
      return { x: (_p.x * 0.5 + 0.5) * innerWidth, y: (0.5 - _p.y * 0.5) * innerHeight };
    };
    const pan = (pos) => (pos.z / 9) * viewSide;

    function handle(e) {
      events.push(e);
      effects.onEvent(e, match);
      const who = match.players.find((p) => p.id === e.playerId);
      audio.event(e, who ? pan(who.pos) : 0);
      if (e.type === 'toss') ballOffset = { x: ball3D.position.x - match.ball.pos.x, y: ball3D.position.y - match.ball.pos.y, z: ball3D.position.z - match.ball.pos.z };
      if (e.type === 'hit') {
        actors.find((a) => a.p === who).contact = { ...match.ball.pos };
        if (match.hitStop > 0) director.shake(0.4 + e.power * 0.6);
        if (e.power >= 0.75) arena.crowd.cheer(who.team, 1.1);
      }
      if (e.type === 'landed') hud.flash(e.in ? '界內' : '界外', e.in ? 'in' : 'out');
      if (e.type === 'net-touch') arena.net.hit(e.pos.z, Math.min(1.4, Math.hypot(match.ball.vel.x, match.ball.vel.z) * 0.12 + 0.5));
      if (e.type === 'point') {
        pointTeam = e.team;
        arena.crowd.cheer(e.team, 2.6);
        extras.signal(e.team);
        if (e.reason === 'in' || e.reason === 'out') effects.dust(match.ball.pos.x, match.ball.pos.z, 1.1);
      }
      const a = announce(e, match);
      if (a) hud.banner(a);
    }

    function step() {
      prev = curr;
      const commands = {};
      for (const p of match.players) {
        commands[p.id] = p.isHuman ? input.sample(view.camera) : brainCommand(brains[p.id], match);
      }
      if (human) humanAim = commands[human.id].aim;
      stepMatch(match, commands, FIXED_DT);
      for (const e of takeEvents(match)) handle(e);
      if (events.length > 50) events.splice(0, events.length - 50);
      curr = snap();
      if (match.phase === 'match-over') onEnd();
    }

    // 落地灰塵、急停的鞋底聲、魚躍滑行聲
    function footwork(dt) {
      squeakWait -= dt;
      for (const a of actors) {
        const p = a.p;
        if (p.bam && !a.bam) { effects.dust(p.pos.x, p.pos.z, 2); audio.play('perfect', { gain: 0.4, pan: pan(p.pos) }); if (p === human) hud.flash('BAM!', 'bam'); }
        a.bam = p.bam;
        if (a.air && p.onGround) effects.dust(p.pos.x, p.pos.z, 0.9);
        a.air = !p.onGround;
        if (p.state === 'dive' && !a.wasDown) { audio.play('slide', { gain: 0.7, pan: pan(p.pos) }); effects.dust(p.pos.x, p.pos.z, 1.4); }
        a.wasDown = p.state === 'dive';
        const jerk = Math.hypot(p.vel.x - a.v.x, p.vel.z - a.v.z);
        if (squeakWait <= 0 && p.onGround && jerk > 0.55 && Math.hypot(a.v.x, a.v.z) > 2.8 && p.state !== 'dive' && p.state !== 'down') {
          audio.play('squeak', { gain: 0.35, rate: 0.85 + Math.random() * 0.4, pan: pan(p.pos) });
          squeakWait = 0.45;
        }
        a.v = { x: p.vel.x, z: p.vel.z };
      }
    }

    return {
      match, human, ended, input,
      update(realDt, paused) {
        const dt = paused ? 0 : realDt;
        if (!paused && match.phase !== 'match-over') acc = advanceFixed(acc, dt, step);
        const alpha = acc / FIXED_DT;
        const bp = mix(prev.ball, curr.ball, alpha);
        const holding = match.phase === 'serving' || match.phase === 'pre-serve';
        const landing = match.phase === 'rally' ? predictLanding(match.ball) : null;
        const positions = prev.players.map((q, i) => mix(q, curr.players[i], alpha));
        const humanPos = human && positions[match.players.indexOf(human)];
        actors.forEach(({ p, c, contact }, i) => {
          const pos = positions[i];
          const serving = holding && match.serverId === p.id;
          c.update({ ...p, pos }, dt, match.time, { serving, lookAt: serving ? null : bp, contact, ...poseCue(match, p, landing, { pointTeam }) });
          if (serving) {
            // 發球前球拿在左手上
            const hand = c.bones.LeftHand.matrixWorld.elements;
            const s = p.team === 0 ? 1 : -1;
            Object.assign(bp, { x: hand[12] + s * 0.05, y: hand[13] + BALL_RADIUS + 0.03, z: hand[14] });
          }
        });
        const k = Math.exp(-dt * 22);
        for (const a of ['x', 'y', 'z']) { ballOffset[a] *= k; if (!holding) bp[a] += ballOffset[a]; }
        ball3D.position.set(bp.x, bp.y, bp.z);
        if (!holding) {
          const v = match.ball.vel;
          const spin = match.hitStop > 0 ? 0 : dt * 1.2;
          ball3D.rotation.x += v.z * spin; ball3D.rotation.z -= v.x * spin;
        }
        if (dt > 0) footwork(dt);
        extras.update(dt, match.time, bp, (t) => (pointTeam === null || match.phase !== 'point-pause' ? undefined : t === pointTeam ? 'cheer' : 'sad'));
        arena.updateScore(match);
        const live = paused ? 0 : realDt;
        if (human) director.follow({ target: humanPos, team: human.team, ball: bp, turn: input.ndc, serving: match.serverId === human.id && (holding || match.phase === 'toss') }, live);
        else director.cinematic(realDt, bp);
        view.camera.updateMatrixWorld();
        effects.update(match, live, human && { p: human, pos: humanPos, aim: humanAim }, bp, view.camera, dt > 0);
        hud.update(match, live, { project, pointer: input?.pointer, positions });
      },
      dispose() { input?.dispose(); },
    };
  }

  let current = null, paused = false, held = null;
  const enter = (s) => { current?.dispose(); paused = false; current = s; return s; };

  let last = performance.now();
  function frame(now) {
    // debug 時可固定每幀的時間，慢電腦上截圖才會停在同一刻
    const realDt = window.__volleyStep ?? Math.max(0, Math.min(0.25, (now - last) / 1000));
    last = now;
    current.update(realDt, paused);
    arena.update(paused ? 0 : realDt);
    if (held) director.still(held);
    cast.updateReflections(view.camera);
    view.impact.value = current.match?.hitStop > 0 ? 0.7 : view.impact.value * Math.exp(-realDt * 8);
    view.render(realDt);
    window.__volleyReady = true;
  }

  // Esc 暫停（只在真人比賽中）；切走視窗也自動暫停
  let toMenu = null;
  async function pause() {
    const s = current;
    if (paused || !s.human || s.match.phase === 'match-over' || !toMenu) return;
    paused = true;
    s.input.release();
    const choice = await showPause(ui, app);
    s.input.release();
    paused = false;
    if (choice === 'menu') toMenu?.();
  }
  window.addEventListener('keydown', (e) => { if (e.code === 'Escape' && !e.repeat) pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  if (params.has('debug')) {
    window.__volleyDebug = {
      view, arena, effects, director, cast, audio,
      get session() { return current; },
      hold(shot) { held = shot; },
      /** 停在這一刻（截圖用） */
      freeze() { paused = true; },
      info: () => ({ calls: view.renderer.info.render.drawCalls, tris: view.renderer.info.render.triangles, geometries: view.renderer.info.memory.geometries, textures: view.renderer.info.memory.textures }),
      /** 把 team 設成賽末點並讓一球落在對方場地 → team 拿下比賽 */
      setMatchPoint(team) {
        const m = current.match, s = m.score, std = s.format === 'standard';
        s.history = std ? [team === 0 ? [25, 20] : [20, 25]] : [];
        s.sets = [0, 0];
        s.sets[team] = s.setIndex = std ? 1 : 0;
        s.points = [0, 0];
        s.points[team] = std ? 24 : 14;
        m.phase = 'rally';
        m.phaseTime = m.hitStop = 0;
        m.rally.possession = 1 - team;
        m.rally.lastTeam = team;
        // 貼著地面放在對方場內離對手最遠的點，下一步就落地，保證這球直接得分
        const sx = team === 0 ? 1 : -1;
        const spots = [[2, -3.5], [2, 3.5], [7.5, -3.5], [7.5, 3.5]].map(([x, z]) => ({ x: sx * x, z }));
        const opp = m.players.filter((p) => p.team !== team);
        const far = (q) => Math.min(...opp.map((p) => Math.hypot(p.pos.x - q.x, p.pos.z - q.z)));
        const spot = spots.reduce((a, b) => (far(a) >= far(b) ? a : b));
        Object.assign(m.ball, { pos: { x: spot.x, y: BALL_RADIUS + 0.01, z: spot.z }, vel: { x: 0, y: -3, z: 0 }, spin: null, wobble: null });
      },
    };
  }

  const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));

  async function gameLoop() {
    if (params.has('demo')) {
      hud.visible(true);
      for (;;) {
        await enter(createSession({ ...DEFAULT_CONFIG, mode: params.get('mode') ?? '2v2', humanTeam: null })).ended;
        await wait(4);
      }
    }
    let config = params.has('quickstart') ? { ...DEFAULT_CONFIG, character: validCharacter(0, Number(params.get('pick') ?? 0)) } : null;
    for (;;) {
      if (!config) {
        hud.visible(false);
        const lobby = enter(createLobby());
        app.onSelect = (t, c) => lobby.select(t, c);
        config = await showMenu(ui, app);
      }
      hud.visible(true);
      const s = enter(createSession({ ...config, firstServe: config.humanTeam }));
      const left = new Promise((resolve) => { toMenu = () => resolve('menu'); });
      const outcome = await Promise.race([s.ended, left]);
      toMenu = null;
      if (outcome === 'menu') { config = null; continue; }
      await wait(1.4);
      hud.visible(false);
      if (await showResult(ui, s.match, app) === 'menu') config = null;
    }
  }

  gameLoop().catch((e) => { console.error(e); window.bootFail('遊戲發生錯誤，請重新整理再試一次。'); });
  progress(0.85, '編譯畫面…（第一次開會久一點）');
  await new Promise((r) => setTimeout(r)); // 先讓 gameLoop 建立第一個畫面
  const people = [...cast.all, cast.referee];
  const pose = (near) => () => {
    for (const c of people) { c.root.visible = true; c.setDistance(near ? 0 : 99, near ? 1 : 0); c.setReflected(true); }
    for (const o of effects.hidden) o.visible = true;
  };
  await view.warmUp(people.flatMap((c) => c.faceMaps), [pose(true), pose(false)]);
  view.renderer.setAnimationLoop(frame);
  progress(1, '準備完成');
  boot.classList.add('done');
}

start().catch((e) => {
  console.error(e.cause ?? e);
  window.bootFail(e.message === 'graphics'
    ? '這台電腦的瀏覽器無法啟動 3D 繪圖。\n請用最新版的 Chrome 或 Edge，並確認瀏覽器設定裡的「硬體加速」有開啟。'
    : e.message === 'assets' ? '球員或體育館的檔案載入失敗。\n請確認整個 volley 資料夾都在，再重新整理。'
      : '遊戲啟動失敗，請重新整理再試一次。');
});
