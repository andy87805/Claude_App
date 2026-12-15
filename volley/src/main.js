// 遊戲進入點（此階段：兩支 AI 2v2 對打展示）
import { createView, createBall3D } from './render/scene.js';
import { createCharacter } from './render/characters.js';
import { createFollowCamera } from './render/camera.js';
import { createMatch, stepMatch, takeEvents, advanceFixed } from './sim/match.js';
import { createBrain, brainCommand } from './ai/ai.js';
import { FIXED_DT } from './sim/constants.js';

const canvas = document.getElementById('game');
const ui = document.getElementById('ui');

const view = await createView(canvas);
ui.dataset.backend = view.backend;
window.addEventListener('resize', () => view.resize());

// 原創替代角色的髮色（之後換成 VRoid 模型）
const HAIR = [['#3b2a20', '#c9774a', '#1f1f2e'], ['#e9c46a', '#5a3a7a', '#8a3b2f']];
const HAIR_STYLE = [['ponytail', 'short', 'ponytail'], ['short', 'ponytail', 'short']];

const config = { mode: '2v2', difficulty: 'normal', format: 'quick', humanTeam: null, seed: Date.now() % 100000 };
const match = createMatch(config);
const brains = Object.fromEntries(match.players.map((p) => [p.id, createBrain(p.id, config.difficulty)]));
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
  for (const p of match.players) commands[p.id] = brainCommand(brains[p.id], match);
  stepMatch(match, commands, FIXED_DT);
  for (const e of takeEvents(match)) events.push(e);
  if (events.length > 500) events.splice(0, events.length - 500);
  curr = snap();
}

const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });

function frame(now) {
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  if (match.phase !== 'match-over') acc = advanceFixed(acc, dt, step);
  const alpha = acc / FIXED_DT;

  const bp = mix(prev.ball, curr.ball, alpha);
  ball3D.position.set(bp.x, bp.y, bp.z);
  ball3D.rotation.x += dt * 6;
  actors.forEach(({ p, c }, i) => {
    const pos = mix(prev.players[i], curr.players[i], alpha);
    c.update({ ...p, pos }, dt, match.time, { serving: match.phase === 'serving' && match.serverId === p.id });
  });
  // 展示模式沒有真人：鏡頭跟著隊伍 0 的後排位置，整個場地都看得到
  const p0 = mix(prev.players[0], curr.players[0], alpha);
  follow.update({ pos: { x: -6, y: 0, z: p0.z * 0.3 } }, 0, dt, bp);
  view.render();
  window.__volleyReady = true;
}

view.renderer.setAnimationLoop(frame);
