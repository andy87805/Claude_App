// 遊戲進入點：主選單 → 比賽或自由練習 → 結算
// 網址參數：?demo 只看 AI 對打；?quickstart 直接用預設設定開打（真人先發），&pick=0–4 指定球員；?free 自由練習；
// ?quality=low|medium|high、?stage=場地、?lang=en|zh 只影響這一次；?debug 提供測試用掛鉤
import * as THREE from 'three';
import { createView, createBall3D } from './render/scene.js';
import { createStage } from './render/stages/index.js';
import { QUALITY, tuned, gpuName, isIntegrated } from './render/quality.js';
import { loadPlayerModel } from './render/player-model.js';
import { createCast, prop } from './render/cast.js';
import { loadHero } from './render/hero.js';
import { poseCue } from './render/cues.js';
import { createDirector } from './render/camera.js';
import { createEffects } from './render/effects.js';
import { createPads } from './render/pads.js';
import { createAudio } from './audio/audio.js';
import { createInput } from './input/keyboard-mouse.js';
import { has } from './input/bindings.js';
import { createHud } from './ui/hud.js';
import { createWipe, WIPE } from './ui/wipe.js';
import { createFps } from './ui/fps.js';
import { scoreSituation } from './ui/announce.js';
import { showMenu, showResult, showPause } from './ui/menu.js';
import { DEFAULT_CONFIG, validCharacter } from './ui/choice.js';
import { t as word, setLang } from './ui/text.js';
import { loadSettings, saveSettings } from './settings.js';
import { createAppWindow } from './app-window.js';
import { loadStats, saveStats, countEvent } from './stats.js';
import { createMatch, stepMatch, takeEvents, advanceFixed, pace, POINT_PAUSE } from './sim/match.js';
import { createTape } from './sim/replay.js';
import { setTarget, setsToWin } from './sim/rules.js';
import { predictLanding } from './sim/ball.js';
import { createBrain, brainCommand } from './ai/ai.js';
import { FIXED_DT, BALL_RADIUS, CHAR_SCALE, STAMINA_LOW } from './sim/constants.js';
import { ROSTER } from './data/roster.js';
import { HOME, sideOf, homeTeam } from './data/sides.js';

const canvas = document.getElementById('game');
const ui = document.getElementById('ui');
const boot = document.getElementById('boot');
const params = new URLSearchParams(location.search);
const settings = loadSettings({ quality: params.get('quality'), stage: params.get('stage'), lang: params.get('lang') });
const gpu = gpuName();
const quality = params.has('quality') ? QUALITY[settings.quality] : tuned(QUALITY[settings.quality], gpu); // 網址指定的就照畫（測試用）
const appWindow = createAppWindow({ exe: params.has('app'), auto: !params.has('debug'), mode: () => settings.display });
setLang(settings.lang);
const progress = (v, text) => {
  boot.querySelector('.bar i').style.transform = `scaleX(${v})`;
  boot.querySelector('p').textContent = text;
};
const SET_PAUSE = 1.55; // 量測：拿下一局之後到轉場（另外加上慢動作）
const REPLAY_EVENTS = new Set(['hit', 'net-touch', 'landed', 'barrier', 'knockdown', 'concussed']);
const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });

async function start() {
  progress(0.1, word('bootDraw'));
  const view = await createView(canvas, quality).catch((e) => { throw Object.assign(new Error('graphics'), { cause: e }); });
  ui.dataset.backend = view.backend;
  window.addEventListener('resize', () => view.resize());
  progress(0.3, word('bootPlayers'));
  const [model, aoi, mione, dmon] = await Promise.all([loadPlayerModel(), loadHero('aoi'), loadHero('mione'), loadHero('dmon')])
    .catch((e) => { throw Object.assign(new Error('assets'), { cause: e }); });
  progress(0.7, word('bootStage'));
  const stage = createStage(view.scene, quality);
  stage.set(settings.stage);
  const cast = createCast(view.scene, model, { aoi, mione, dmon }, quality.detail);
  const ball3D = createBall3D();
  view.scene.add(ball3D);
  const effects = createEffects(view.scene, quality, settings);
  const audio = createAudio(settings.volume);
  const hud = createHud(ui, settings);
  hud.visible(false);
  const wipe = createWipe(ui), fps = createFps(ui, canvas, gpu);
  const director = createDirector(view.camera, settings);
  const stats = loadStats();
  const events = [];
  window.__volleyEvents = events;

  const people = cast.all;
  const pose = (near) => () => {
    for (const c of people) { c.root.visible = true; c.halo.visible = c.tint.visible = near; c.setDistance(near ? 0 : 99, near ? 1 : 0); c.setReflected(true); }
    for (const o of [...effects.hidden, ...stage.hidden]) o.visible = true;
  };
  /** 換了場地之後，把新出現的材質先編譯好 */
  const warm = () => view.warmUp(people.flatMap((c) => c.faceMaps), [pose(true), pose(false)]);

  const app = {
    settings, portraits: {},
    slowGpu: isIntegrated(gpu),
    quit: appWindow.quit, displayModes: appWindow.modes,
    click: () => audio.play('click', { gain: 0.5 }),
    set(k, v) {
      settings[k] = v;
      if (k === 'volume') audio.volume = v;
      if (k === 'camera') director.mode = v;
      if (k === 'display') appWindow.show();
      saveSettings(settings);
    },
    setQuality(q) {
      settings.quality = q;
      saveSettings(settings);
      // 畫質牽涉影子與觀眾的組成，重新載入最乾淨
      const u = new URL(location.href);
      u.searchParams.delete('quality');
      location.replace(u);
    },
    setLang(v) { this.set('lang', v); setLang(v); document.documentElement.lang = v === 'zh' ? 'zh-Hant' : 'en'; this.redraw(); },
    async setStage(id) {
      this.set('stage', id);
      if (!stage.set(id)) return;
      stage.setFestive(false);
      frozen = true;
      await warm();
      frozen = false;
    },
    redraw: () => {},
    onSelect: () => {},
  };
  let frozen = false; // 換場地編譯時先停在上一個畫面

  /** 選單背景：選中的球員站在場上，腳邊放著球 */
  function createLobby() {
    let team = 0, pick = 0, t = 0;
    const p = prop(0, -4.75, 0, 1.0);
    cast.setScale(CHAR_SCALE);
    for (const c of cast.all) { c.setTouch(null); c.setTint('#fff', 0); }
    effects.reset();
    effects.idle();
    stage.setFestive(false);
    audio.setRoom(stage.room);
    ball3D.visible = true;
    ball3D.setTint(HOME.color);
    ball3D.body.rotation.set(0.5, 0.9, 0.4);
    return {
      select(a, b) { team = a; pick = b; },
      update(dt) {
        t += dt;
        for (const k of [0, 1]) cast.members[k].forEach((c, i) => {
          c.root.visible = k === team && i === pick;
          if (c.root.visible) c.update(p, dt, t, { clip: 'idle', yaw: Math.PI + 0.24, lookAt: { x: -7.3, y: 1.0, z: 0.35 } });
        });
        ball3D.position.set(-4.95, BALL_RADIUS, 0.36);
        director.still({ pos: { x: -7.35, y: 0.86 + Math.sin(t * 0.5) * 0.012, z: 0.28 }, look: { x: -4.8, y: 0.66, z: 0.3 }, fov: 41 });
        ball3D.face(view.camera);
      },
      dispose() {},
    };
  }

  /** 一場比賽、展示或自由練習：模擬、AI、角色、輸入 */
  function createSession(config) {
    const real = createMatch({ firstServe: 0, ...config, seed: Date.now() % 1000000 });
    let match = real; // 重播時暫時換成重播的那一份
    const brains = Object.fromEntries(match.players.filter((p) => !p.isHuman).map((p) => [p.id, createBrain(p.id, config.difficulty)]));
    const actors = match.players.map((p) => ({ p, c: cast.find(p), wasDown: false, low: false, back: 9, air: false, stride: 0, v: { x: 0, z: 0 }, contact: null }));
    const human = match.players.find((p) => p.isHuman) ?? null, home = homeTeam(match);
    for (const c of cast.all) { c.root.visible = actors.some((a) => a.c === c); c.setTouch(null); c.setTint('#fff', 0); }
    cast.setScale(CHAR_SCALE);
    ball3D.setTint(sideOf(match.servingTeam, home).color);
    stage.setCourt(match.court);
    stage.setFestive(!config.free);
    audio.setRoom(stage.room);
    if (human) director.mode = settings.camera;
    const input = human ? createInput(canvas, {
      cycle: () => hud.note(`${word('kCamera')}: ${word(director.cycle())}`),
      zoom: (step) => director.zoom(step),
    }, settings) : null;
    const viewSide = human?.team === 1 ? -1 : 1; // 鏡頭右方對應的 z 正負
    let humanAim = null, pointTeam = null, squeakWait = 0;
    let ballOffset = { x: 0, y: 0, z: 0 }; // 球從手上交接給模擬時，用來抹平位置差
    let onEnd;
    const ended = new Promise((r) => { onEnd = r; });
    const snap = () => ({ ball: { ...match.ball.pos }, players: match.players.map((p) => ({ ...p.pos })) });
    let prev = snap(), curr = prev, acc = 0;
    const tape = createTape();
    let playback = null, cut = null, setOver = false, replaySide = 1;
    events.length = 0;
    window.__volleyMatch = match;
    effects.reset();
    director.cut();
    hud.start(match);
    const pads = config.free && human ? createPads(view.scene, [
      ...['1v1', '2v2', '3v3'].map((mode) => ({ id: mode, color: '#a49cff', label: () => mode, action: () => onEnd(mode) })),
      { id: 'stamina', color: '#5fd8f5', label: () => `${word('stamina')}: ${word(match.endless ? 'on' : 'off')}`, action: () => { match.endless = !match.endless; app.click(); } },
      { id: 'hints', color: '#7df58c', label: () => `${word('hints')}: ${word(settings.reach ? 'on' : 'off')}`, action: () => { app.set('reach', !settings.reach); app.click(); } },
    ], human.team === 0 ? -1 : 1) : null;
    const _p = new THREE.Vector3();
    /** 世界座標 → 畫面像素 */
    const project = (pos, up) => {
      _p.set(pos.x, pos.y + up, pos.z).project(view.camera);
      if (_p.z > 1) return { x: -999, y: -999 }; // 在鏡頭後面
      return { x: (_p.x * 0.5 + 0.5) * innerWidth, y: (0.5 - _p.y * 0.5) * innerHeight };
    };
    const pan = (pos) => (pos.z / 9) * viewSide;

    /** 畫面與聲音：比賽和重播共用 */
    function show(e) {
      effects.onEvent(e, match);
      const who = match.players.find((p) => p.id === e.playerId);
      audio.event(e, who ? pan(who.pos) : 0);
      if (e.type === 'toss') ballOffset = { x: ball3D.position.x - match.ball.pos.x, y: ball3D.position.y - match.ball.pos.y, z: ball3D.position.z - match.ball.pos.z };
      if (e.type === 'hit') {
        actors.find((a) => a.p === who).contact = { ...match.ball.pos };
        const side = sideOf(who.team, home).color;
        ball3D.setTint(side);
        for (const a of actors) a.c.setTouch(a.p === who && settings.touchOutline && !playback ? side : null);
        if (match.hitStop > 0) director.shake(0.4 + e.power * 0.6);
        if (e.power >= 0.75 && !playback) stage.crowd.cheer(who.team, 1.1);
      }
      if (e.type === 'net-touch') stage.net.hit(e.pos.z, Math.min(1.4, Math.hypot(match.ball.vel.x, match.ball.vel.z) * 0.12 + 0.5));
      if (e.type === 'landed') effects.dust(e.x, e.z, 1.1);
    }

    function handle(e) {
      events.push(e);
      show(e);
      const credit = hud.onEvent(e, match);
      if (human && !config.free) countEvent(stats, e, human, credit);
      if (e.type === 'landed') replaySide = e.z < 0 ? -1 : 1;
      if (e.type === 'set-end') setOver = true;
      if (e.type === 'serve-ready') { ball3D.setTint(sideOf(match.servingTeam, home).color); for (const a of actors) a.c.setTouch(null); }
      if (e.type === 'point') {
        pointTeam = e.team;
        stage.crowd.cheer(e.team, 2.6);
      }
      if (e.type === 'match-end' && human) saveStats(stats);
    }

    // ── 得分之後：斜紋轉場 → 即時重播 → 斜紋轉場 → 下一球（量測：發球就結束的球直接接下一球）──
    function swap(m) {
      match = m;
      actors.forEach((a, i) => { a.p = m.players[i]; a.contact = null; a.air = !a.p.onGround; a.wasDown = false; a.c.setTouch(null); });
      prev = curr = snap(); acc = 0;
      ballOffset = { x: 0, y: 0, z: 0 };
      effects.reset();
      director.cut(m === real);
    }
    function enterReplay() {
      playback = tape.play();
      swap(playback.match);
      hud.replay(true); wipe.replay(true);
    }
    function nextPoint() {
      playback = null; setOver = false;
      real.phaseTime = POINT_PAUSE;
      swap(real);
      hud.replay(false); wipe.replay(false);
      step(); // 大家回到位置上
      prev = curr;
    }
    function startCut(action) { cut = { t: 0, action }; wipe.run(); audio.play('slide', { gain: 0.45, rate: 0.75 }); }
    const skip = (e) => { if ((e.code === 'Space' || has(settings.keys, 'jump', e.code)) && !e.repeat && playback && !cut) startCut(nextPoint); };
    window.addEventListener('keydown', skip);
    function updateCut(dt) {
      if (cut) {
        cut.t += dt;
        if (cut.action && cut.t >= WIPE.swap) { cut.action(); cut.action = null; }
        if (cut.t >= WIPE.end) cut = null;
      } else if (playback) { if (playback.done) startCut(nextPoint); } else if (!config.free && real.phase === 'point-pause' && real.winner === null) {
        if (setOver ? real.phaseTime >= SET_PAUSE : tape.worth && real.phaseTime >= POINT_PAUSE - 0.05) startCut(setOver ? nextPoint : enterReplay);
      }
    }

    function step() {
      prev = curr;
      if (playback) {
        if (playback.done) return;
        playback.next();
        for (const e of takeEvents(match)) if (REPLAY_EVENTS.has(e.type)) show(e);
        curr = snap();
        return;
      }
      // 轉場還沒蓋滿之前，人可以繼續走，但先不要回位
      if (cut?.action && real.phase === 'point-pause') real.phaseTime = Math.min(real.phaseTime, POINT_PAUSE - 0.05);
      const commands = {};
      for (const p of match.players) {
        commands[p.id] = p.isHuman ? input.sample(view.camera) : brainCommand(brains[p.id], match);
      }
      if (human) humanAim = commands[human.id].aim;
      tape.record(match, commands);
      stepMatch(match, commands, FIXED_DT);
      if (human && !config.free) stats.seconds += FIXED_DT;
      for (const e of takeEvents(match)) handle(e);
      if (events.length > 50) events.splice(0, events.length - 50);
      curr = snap();
      if (match.phase === 'match-over') onEnd('over');
    }

    // 起跳白柱、落地與衝刺的煙、急停的鞋底聲、魚躍滑行聲
    function footwork(dt) {
      squeakWait -= dt;
      for (const a of actors) {
        const p = a.p, speed = Math.hypot(p.vel.x, p.vel.z);
        if (!a.air && !p.onGround) {
          effects.jump(p, p.bam);
          effects.dust(p.pos.x, p.pos.z, p.bam ? 1.8 : 0.8);
          if (p.bam) audio.play('perfect', { gain: 0.4, pan: pan(p.pos) });
          if (p === human && !config.free && !playback) stats.jumps++;
        }
        if (a.air && p.onGround) effects.dust(p.pos.x, p.pos.z, 0.9);
        a.air = !p.onGround;
        if (p.onGround && speed > 4.2 && (a.stride += dt) > 0.14) { a.stride = 0; effects.dust(p.pos.x, p.pos.z, 0.55, 2); }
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
      match: real, human, ended, input, config,
      get shown() { return match; },
      get replaying() { return !!playback; },
      update(realDt, paused) {
        if (!paused) updateCut(realDt);
        const dt = paused ? 0 : realDt * pace(match), me = playback ? null : human;
        if (!paused && match.phase !== 'match-over') acc = advanceFixed(acc, dt, step);
        const alpha = acc / FIXED_DT, late = match.hitStop > 0 ? 0 : acc - FIXED_DT; // 模擬每秒 60 步，螢幕可能更快：動作的時間也要補到這一格
        const bp = mix(prev.ball, curr.ball, alpha);
        const holding = match.phase === 'serving' || match.phase === 'pre-serve';
        const landing = match.phase === 'rally' ? predictLanding(match.ball) : null;
        const positions = prev.players.map((q, i) => mix(q, curr.players[i], alpha));
        const humanPos = human && positions[match.players.indexOf(human)];
        actors.forEach((a, i) => {
          const { p, c, contact } = a, low = p.stamina < STAMINA_LOW;
          // 體力不夠：全身一直閃紅；回到門檻時閃一下藍
          if (a.low && !low) a.back = 0;
          a.low = low; a.back += dt;
          c.setTint(low ? '#ff5a4e' : '#7d9bff', low ? 0.14 + 0.14 * Math.sin(match.time * 12) : Math.max(0, 0.5 * (1 - a.back / 0.35)));
          const pos = positions[i];
          const serving = holding && match.serverId === p.id;
          c.update({ ...p, pos, stateTime: Math.max(0, p.stateTime + late) }, dt, match.time + late, { serving, lookAt: serving ? null : bp, contact, ...poseCue(match, p, landing, { pointTeam }) });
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
          ball3D.body.rotation.x += v.z * spin; ball3D.body.rotation.z -= v.x * spin;
        }
        if (dt > 0) footwork(dt);
        const live = paused ? 0 : realDt;
        if (playback) director.replay(bp, playback.close, replaySide, live);
        else if (human) {
          // 自己這隊發球時，鏡頭跟著發球的人（量測：隊友發球也一樣）
          const server = match.players.findIndex((p) => p.id === match.serverId), ours = match.players[server].team === human.team;
          const serving = ours && (holding || match.phase === 'toss');
          director.follow({ target: serving ? positions[server] : humanPos, team: human.team, ball: bp, turn: input.ndc, serving, waiting: !ours && holding }, live);
        }
        else director.cinematic(realDt, bp);
        view.camera.updateMatrixWorld();
        ball3D.face(view.camera);
        effects.update(match, dt, me && { p: human, pos: humanPos, aim: humanAim }, bp, view.camera, dt > 0, !!playback);
        pads?.update(live, humanPos, view.camera);
        if (!playback) hud.update(match, live, { project, pointer: input?.pointer, positions, aim: humanAim });
        const tense = me && (match.phase === 'serving' || match.phase === 'toss' || match.phase === 'rally') && scoreSituation(match.score);
        view.danger.value += ((tense ? 1 : 0) - view.danger.value) * (1 - Math.exp(-live * 3));
      },
      dispose() { window.removeEventListener('keydown', skip); wipe.stop(); hud.replay(false); input?.dispose(); pads?.dispose(); view.danger.value = 0; },
    };
  }

  let current = null, paused = false, held = null;
  const enter = (s) => { current?.dispose(); paused = false; current = s; return s; };

  let last = performance.now();
  function frame(now) {
    // debug 時可固定每幀的時間，慢電腦上截圖才會停在同一刻
    const realDt = window.__volleyStep ?? Math.max(0, Math.min(0.25, (now - last) / 1000));
    fps.update((now - last) / 1000, settings.fps);
    last = now;
    if (frozen) return;
    current.update(realDt, paused);
    stage.update(paused ? 0 : realDt);
    if (held) director.still(held);
    cast.updateReflections(view.camera);
    view.impact.value = current.shown?.hitStop > 0 ? 0.7 : view.impact.value * Math.exp(-realDt * 8);
    view.render(realDt);
    window.__volleyReady = true;
  }

  // Esc 暫停（只在真人比賽中）；切走視窗也自動暫停
  let toMenu = null;
  window.addEventListener('click', () => appWindow.enter());
  async function pause() {
    const s = current;
    if (paused || !s.human || s.match.phase === 'match-over' || !toMenu) return;
    paused = true;
    s.input.enable(false);
    appWindow.playing(false);
    const choice = await showPause(ui, app);
    s.input.enable(true);
    paused = false;
    if (choice === 'menu') toMenu?.(); else appWindow.playing(true);
  }
  appWindow.onPause(() => pause());
  let full = settings.display === 'window' ? 'fullscreen' : settings.display; // F11 從視窗切回來時用哪一種
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && !e.repeat) pause();
    if (e.code === 'F11' || (e.altKey && e.code === 'Enter')) {
      e.preventDefault();
      if (e.repeat) return;
      if (settings.display !== 'window') full = settings.display;
      app.set('display', settings.display === 'window' ? full : 'window');
      app.refreshSettings?.();
    }
    if (e.code === 'F3') { e.preventDefault(); if (!e.repeat) app.set('fps', !settings.fps); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  if (params.has('debug')) {
    window.__volleyDebug = {
      view, stage, effects, director, cast, audio, hud,
      get session() { return current; },
      hold(shot) { held = shot; },
      /** 停在這一刻（截圖用） */
      freeze() { paused = true; },
      info: () => ({ calls: view.renderer.info.render.drawCalls, tris: view.renderer.info.render.triangles, geometries: view.renderer.info.memory.geometries, textures: view.renderer.info.memory.textures }),
      /** 把 team 設成賽末點並讓一球落在對方場地 → team 拿下比賽 */
      setMatchPoint(team) {
        const m = current.match, s = m.score, need = setTarget(s), won = setsToWin(s) - 1;
        s.history = Array.from({ length: won }, () => (team === 0 ? [need, need - 5] : [need - 5, need]));
        s.sets = [0, 0];
        s.sets[team] = s.setIndex = won;
        s.points = [0, 0];
        s.points[team] = need - 1;
        m.phase = 'rally';
        m.phaseTime = m.hitStop = 0;
        m.rally.possession = 1 - team;
        m.rally.lastTeam = team;
        // 貼著地面放在對方場內離對手最遠的點，下一步就落地，保證這球直接得分
        const sx = team === 0 ? 1 : -1;
        const spots = [[2, -3.5], [2, 3.5], [7.5, -3.5], [7.5, 3.5]].map(([x, z]) => ({ x: sx * x * m.court.k, z: z * m.court.k }));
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
    const quick = params.has('quickstart') || params.has('free');
    let config = quick ? { ...DEFAULT_CONFIG, free: params.has('free'), character: validCharacter(0, Number(params.get('pick') ?? 0)) } : null;
    for (;;) {
      if (!config) {
        hud.visible(false);
        const lobby = enter(createLobby());
        app.onSelect = (t, c) => lobby.select(t, c);
        config = await showMenu(ui, app);
        appWindow.enter(true);
      }
      hud.visible(true);
      const s = enter(createSession({ ...config, firstServe: config.humanTeam }));
      const left = new Promise((resolve) => { toMenu = () => resolve('menu'); });
      appWindow.playing(!!s.human);
      const outcome = await Promise.race([s.ended, left]);
      toMenu = null;
      if (outcome === 'menu') { appWindow.playing(false); config = null; continue; }
      if (config.free) { config = { ...config, free: false, mode: outcome }; continue; } // 踩了 1v1、2v2… 的圓圈
      await wait(2.2);
      appWindow.playing(false);
      hud.visible(false);
      if (await showResult(ui, s.match, app) === 'menu') config = null;
    }
  }

  // 大頭照：得分卡、選角與個人檔案用
  function takePortraits() {
    const before = view.scene.background;
    view.scene.background = new THREE.Color('#ffffff');
    stage.show(false); ball3D.visible = false;
    for (const o of effects.hidden) o.visible = false;
    for (const c of people) c.root.visible = false;
    cast.setScale(1);
    cast.members.forEach((list, k) => list.forEach((c, i) => {
      const info = ROSTER[k][i];
      c.root.visible = true;
      c.setTouch(null); c.setReflected(true); c.setDistance(0, 1);
      for (let n = 0; n < 40; n++) c.update(prop(k, 0, 0, 0), 1 / 30, n / 30, { clip: 'idle', yaw: 0, lookAt: { x: 3, y: 1.5, z: 0 } }); // 讓頭髮靜下來
      c.root.updateMatrixWorld(true);
      const h = c.bones.Head.matrixWorld.elements;
      app.portraits[`${k}-${info.number}`] = view.snapshot({ pos: new THREE.Vector3(h[12] + 1.55, h[13] + 0.12, h[14] + 0.12), look: { x: h[12], y: h[13] + 0.08, z: h[14] }, fov: 19 }).toDataURL();
      c.root.visible = false;
    }));
    view.scene.background = before;
    stage.show(true); ball3D.visible = true;
    hud.portraits = app.portraits;
  }

  progress(0.8, word('bootFaces'));
  await new Promise((r) => setTimeout(r));
  takePortraits();
  gameLoop().catch((e) => { console.error(e); window.bootFail('遊戲發生錯誤，請重新整理再試一次。'); });
  progress(0.85, word('bootCompile'));
  await new Promise((r) => setTimeout(r)); // 先讓 gameLoop 建立第一個畫面
  await warm();
  view.renderer.setAnimationLoop(frame);
  progress(1, word('bootDone'));
  boot.classList.add('done');
}

start().catch((e) => {
  console.error(e.cause ?? e);
  window.bootFail(e.message === 'graphics'
    ? '這台電腦的瀏覽器無法啟動 3D 繪圖。\n請用最新版的 Chrome 或 Edge，並確認瀏覽器設定裡的「硬體加速」有開啟。'
    : e.message === 'assets' ? '球員的檔案載入失敗。\n請確認整個 volley 資料夾都在，再重新整理。'
      : '遊戲啟動失敗，請重新整理再試一次。');
});
