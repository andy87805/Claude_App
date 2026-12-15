// 遊戲進入點：選單（背景是 AI 對打展示）→ 比賽 → 結算
// 網址參數：?demo 只看 AI 對打；?quickstart 直接用預設設定開打（真人先發）；?debug 提供測試用掛鉤
import { createView, createBall3D } from './render/scene.js';
import { createCharacter } from './render/characters.js';
import { createFollowCamera } from './render/camera.js';
import { createEffects } from './render/effects.js';
import { createInput } from './input/keyboard-mouse.js';
import { createHud, rating } from './ui/hud.js';
import { showMenu, showResult, showPause, DEFAULT_CONFIG } from './ui/menu.js';
import { createMatch, stepMatch, takeEvents, advanceFixed } from './sim/match.js';
import { createBrain, brainCommand } from './ai/ai.js';
import { FIXED_DT } from './sim/constants.js';
import { TEAM_STYLE } from './render/characters.js';

const canvas = document.getElementById('game');
const ui = document.getElementById('ui');
const fxLayer = document.getElementById('fx');
const params = new URLSearchParams(location.search);

const view = await createView(canvas);
ui.dataset.backend = view.backend;
window.addEventListener('resize', () => view.resize());

const effects = createEffects(view.scene, fxLayer);
window.__volleyFx = effects;
const hud = createHud(ui);
const hudRoot = ui.querySelector('.hud');
const follow = createFollowCamera(view.camera);
const ball3D = createBall3D();
view.scene.add(ball3D);
const events = [];
window.__volleyEvents = events;

// 原創替代角色的髮色與髮型（之後換成 VRoid 模型）
const HAIR = [['#3b2a20', '#c9774a', '#1f1f2e'], ['#e9c46a', '#5a3a7a', '#8a3b2f']];
const HAIR_STYLE = [['ponytail', 'short', 'ponytail'], ['short', 'ponytail', 'short']];

const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });

/** 一場比賽（或展示）：模擬、AI、角色、輸入 */
function createSession(config) {
  const match = createMatch({ firstServe: 0, ...config, seed: Date.now() % 1000000 });
  const brains = Object.fromEntries(match.players.filter((p) => !p.isHuman).map((p) => [p.id, createBrain(p.id, config.difficulty)]));
  const actors = match.players.map((p) => {
    const i = Number(p.id.at(-1));
    const c = createCharacter({ team: p.team, number: p.number, hairColor: HAIR[p.team][i], hairStyle: HAIR_STYLE[p.team][i] });
    view.scene.add(c.root);
    return { p, c };
  });
  const human = match.players.find((p) => p.isHuman) ?? null;
  const input = human ? createInput(canvas) : null;
  let humanAim = null;
  const snap = () => ({ ball: { ...match.ball.pos }, players: match.players.map((p) => ({ ...p.pos })) });
  let prev = snap();
  let curr = prev;
  let acc = 0;
  events.length = 0;
  window.__volleyMatch = match;

  function step() {
    prev = curr;
    const commands = {};
    for (const p of match.players) {
      commands[p.id] = p.isHuman ? input.sample(view.camera) : brainCommand(brains[p.id], match);
    }
    if (human) humanAim = commands[human.id].aim;
    stepMatch(match, commands, FIXED_DT);
    for (const e of takeEvents(match)) {
      events.push(e);
      effects.onEvent(e, match);
      if (!human) continue;
      if (e.type === 'hit' && e.playerId === human.id && e.kind !== 'serve') {
        const r = rating(e.quality);
        hud.flash(r.text, r.cls);
      }
      if (e.type === 'point') hud.flash(e.team === human.team ? '得分！' : `${TEAM_STYLE[e.team].name} 得分`, 'point');
    }
    if (events.length > 50) events.splice(0, events.length - 50);
    curr = snap();
  }

  return {
    match, human,
    update(realDt, paused) {
      const dt = realDt * effects.timeScale;
      if (!paused && match.phase !== 'match-over') acc = advanceFixed(acc, dt, step);
      const alpha = acc / FIXED_DT;
      const bp = mix(prev.ball, curr.ball, alpha);
      ball3D.position.set(bp.x, bp.y, bp.z);
      if (!paused) ball3D.rotation.x += dt * 6;
      const shown = actors.map(({ p, c }, i) => {
        const pos = mix(prev.players[i], curr.players[i], alpha);
        c.update({ ...p, pos }, paused ? 0 : dt, match.time, { serving: match.phase === 'serving' && match.serverId === p.id });
        return pos;
      });
      if (human) {
        const i = match.players.indexOf(human);
        follow.update({ pos: shown[i] }, human.team, realDt, bp);
        effects.update(match, realDt, { pos: shown[i], aim: humanAim });
      } else {
        // 展示模式沒有真人：鏡頭放在隊伍 0 的底線附近（發球員在鏡頭後方），整個場地都看得到
        follow.update({ pos: { x: -2.5, y: 0, z: shown[0].z * 0.3 } }, 0, realDt, bp);
        effects.update(match, realDt, null);
      }
      hud.update(match, realDt);
    },
    dispose() {
      for (const { c } of actors) view.scene.remove(c.root);
      input?.dispose();
    },
  };
}

let session = null;
let paused = false;
let last = performance.now();

function startSession(config) {
  session?.dispose();
  paused = false;
  effects.timeScale = 1;
  session = createSession(config);
  return session;
}

view.renderer.setAnimationLoop((now) => {
  const realDt = Math.min(0.25, (now - last) / 1000);
  last = now;
  session?.update(realDt, paused);
  view.render();
  window.__volleyReady = true;
});

const waitForMatchEnd = (s) => new Promise((resolve) => {
  const check = () => (s.match.phase === 'match-over' ? resolve() : setTimeout(check, 200));
  check();
});

// Esc 暫停（只在真人比賽中）
let onPauseMenu = null;
window.addEventListener('keydown', async (e) => {
  if (e.key !== 'Escape' || paused || !session?.human || session.match.phase === 'match-over') return;
  paused = true;
  const choice = await showPause(ui);
  paused = false;
  if (choice === 'menu') onPauseMenu?.();
});

if (params.has('debug')) {
  window.__volleyDebug = {
    /** 把 team 設成賽末點並讓一球落在對方場地 → team 拿下比賽 */
    setMatchPoint(team) {
      const m = session.match;
      const s = m.score;
      const need = s.format === 'standard' ? 2 : 1;
      s.history = [];
      for (let i = 0; i < need - 1; i++) s.history.push(team === 0 ? [25, 20] : [20, 25]);
      s.sets = [0, 0];
      s.sets[team] = need - 1;
      s.setIndex = need - 1;
      const target = s.format === 'standard' && s.setIndex >= 2 ? 15 : s.format === 'standard' ? 25 : 15;
      s.points = [0, 0];
      s.points[team] = target - 1;
      m.phase = 'rally';
      m.phaseTime = 0;
      m.rally.possession = 1 - team;
      m.rally.lastTeam = team;
      // 落在對方場內離對手最遠的點，高度低於任何人碰得到的 0.2 m，保證這球直接得分
      const sx = team === 0 ? 1 : -1;
      const spots = [[2, -3.5], [2, 3.5], [7.5, -3.5], [7.5, 3.5]].map(([x, z]) => ({ x: sx * x, z }));
      const opp = m.players.filter((p) => p.team !== team);
      const far = (q) => Math.min(...opp.map((p) => Math.hypot(p.pos.x - q.x, p.pos.z - q.z)));
      const spot = spots.reduce((a, b) => (far(a) >= far(b) ? a : b));
      m.ball.pos = { x: spot.x, y: 0.15, z: spot.z };
      m.ball.vel = { x: 0, y: -3, z: 0 };
    },
  };
}

async function gameLoop() {
  if (params.has('demo')) {
    hudRoot.style.display = '';
    startSession({ ...DEFAULT_CONFIG, humanTeam: null });
    return;
  }
  let config = params.has('quickstart') ? { ...DEFAULT_CONFIG } : null;
  for (;;) {
    if (!config) {
      hudRoot.style.display = 'none';
      startSession({ mode: '2v2', difficulty: 'normal', format: 'quick', humanTeam: null });
      config = await showMenu(ui);
    }
    hudRoot.style.display = '';
    const s = startSession({ ...config, firstServe: config.humanTeam });
    const backToMenu = new Promise((resolve) => { onPauseMenu = () => resolve('menu'); });
    const outcome = await Promise.race([waitForMatchEnd(s).then(() => 'ended'), backToMenu]);
    onPauseMenu = null;
    if (outcome === 'menu') { config = null; continue; }
    await new Promise((r) => setTimeout(r, 1200));
    hudRoot.style.display = 'none';
    const next = await showResult(ui, s.match);
    if (next === 'menu') config = null;
  }
}

gameLoop();
