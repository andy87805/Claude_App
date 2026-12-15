// 遊戲進入點：真人（朝霧第 1 位）＋AI，2v2 普通快速賽；?demo 為兩支 AI 對打展示
import { createView, createBall3D } from './render/scene.js';
import { createCharacter } from './render/characters.js';
import { createFollowCamera } from './render/camera.js';
import { createEffects } from './render/effects.js';
import { createInput } from './input/keyboard-mouse.js';
import { createHud, rating } from './ui/hud.js';
import { createMatch, stepMatch, takeEvents, advanceFixed } from './sim/match.js';
import { createBrain, brainCommand } from './ai/ai.js';
import { FIXED_DT } from './sim/constants.js';

const canvas = document.getElementById('game');
const ui = document.getElementById('ui');
const fxLayer = document.getElementById('fx');
const params = new URLSearchParams(location.search);
const demo = params.has('demo');

const view = await createView(canvas);
ui.dataset.backend = view.backend;
window.addEventListener('resize', () => view.resize());

// 原創替代角色的髮色（之後換成 VRoid 模型）
const HAIR = [['#3b2a20', '#c9774a', '#1f1f2e'], ['#e9c46a', '#5a3a7a', '#8a3b2f']];
const HAIR_STYLE = [['ponytail', 'short', 'ponytail'], ['short', 'ponytail', 'short']];

const config = {
  mode: '2v2', difficulty: 'normal', format: 'quick',
  humanTeam: demo ? null : 0, firstServe: 0, seed: Date.now() % 100000,
};
const match = createMatch(config);
const brains = Object.fromEntries(match.players.filter((p) => !p.isHuman).map((p) => [p.id, createBrain(p.id, config.difficulty)]));
const events = [];
window.__volleyMatch = match;
window.__volleyEvents = events;

const actors = match.players.map((p) => {
  const i = Number(p.id.at(-1));
  const c = createCharacter({ team: p.team, number: p.number, hairColor: HAIR[p.team][i], hairStyle: HAIR_STYLE[p.team][i] });
  view.scene.add(c.root);
  return { p, c };
});
const ball3D = createBall3D();
view.scene.add(ball3D);
const follow = createFollowCamera(view.camera);
const effects = createEffects(view.scene, fxLayer);
window.__volleyFx = effects;
const hud = createHud(ui);
const input = match.humanId ? createInput(canvas) : null;
const human = match.players.find((p) => p.isHuman) ?? null;
let humanAim = null;

// 插值用：記錄上一步與這一步的位置
const snap = () => ({
  ball: { ...match.ball.pos },
  players: match.players.map((p) => ({ ...p.pos })),
});
let prev = snap();
let curr = prev;
let acc = 0;
let last = performance.now();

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
    if (e.type === 'hit' && e.playerId === match.humanId && e.kind !== 'serve') {
      const r = rating(e.quality);
      hud.flash(r.text, r.cls);
    }
    if (e.type === 'point') hud.flash(e.team === config.humanTeam ? '得分！' : e.team === 0 || e.team === 1 ? `${['朝霧', '紫電'][e.team]} 得分` : '', 'point');
  }
  if (events.length > 50) events.splice(0, events.length - 50);
  curr = snap();
}

const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });

function frame(now) {
  const realDt = Math.min(0.25, (now - last) / 1000);
  last = now;
  const dt = realDt * effects.timeScale;
  if (match.phase !== 'match-over') acc = advanceFixed(acc, dt, step);
  const alpha = acc / FIXED_DT;

  const bp = mix(prev.ball, curr.ball, alpha);
  ball3D.position.set(bp.x, bp.y, bp.z);
  ball3D.rotation.x += dt * 6;
  const shown = actors.map(({ p, c }, i) => {
    const pos = mix(prev.players[i], curr.players[i], alpha);
    c.update({ ...p, pos }, dt, match.time, { serving: match.phase === 'serving' && match.serverId === p.id });
    return pos;
  });
  if (human) {
    const i = match.players.indexOf(human);
    follow.update({ pos: shown[i] }, human.team, realDt, bp);
    effects.update(match, realDt, { pos: shown[i], aim: humanAim });
  } else {
    // 展示模式沒有真人：鏡頭跟著隊伍 0 的後排位置，整個場地都看得到
    follow.update({ pos: { x: -6, y: 0, z: shown[0].z * 0.3 } }, 0, realDt, bp);
    effects.update(match, realDt, null);
  }
  hud.update(match, realDt);
  view.render();
  window.__volleyReady = true;
}

view.renderer.setAnimationLoop(frame);
