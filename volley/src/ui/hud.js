// 抬頭顯示：比分、體力、蓄力、時機評價
import { STAMINA_MAX } from '../sim/constants.js';
import { TEAM_STYLE } from '../render/characters.js';

const el = (tag, cls, parent, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent.appendChild(e);
  return e;
};

export function rating(quality) {
  if (quality >= 0.8) return { text: '完美！', cls: 'perfect' };
  if (quality >= 0.5) return { text: '不錯', cls: 'good' };
  return { text: '勉強', cls: 'poor' };
}

export function createHud(root) {
  const hud = el('div', 'hud', root);
  const board = el('div', 'hud-score', hud);
  const rows = [0, 1].map((t) => {
    const row = el('div', 'hud-team', board);
    row.style.setProperty('--team', TEAM_STYLE[t].jersey);
    const name = el('span', 'hud-name', row, TEAM_STYLE[t].name);
    const sets = el('span', 'hud-sets', row, '0');
    const pts = el('span', 'hud-pts', row, '0');
    const serve = el('span', 'hud-serve', row, '●');
    return { row, name, sets, pts, serve };
  });
  const bottom = el('div', 'hud-bottom', hud);
  const stamina = el('div', 'hud-bar hud-stamina', bottom);
  el('label', '', stamina, '體力');
  const staminaFill = el('i', '', stamina);
  const charge = el('div', 'hud-bar hud-charge', bottom);
  el('label', '', charge, '蓄力');
  const chargeFill = el('i', '', charge);
  const judge = el('div', 'hud-judge', hud);
  const hint = el('div', 'hud-hint', hud, 'WASD 移動　滑鼠瞄準　左鍵擊球（按住蓄力發球）　空白鍵起跳　右鍵魚躍　Shift 衝刺');
  let judgeTimer = 0;

  return {
    update(m, dt = 0) {
      for (const t of [0, 1]) {
        rows[t].pts.textContent = String(m.score.points[t]);
        rows[t].sets.textContent = String(m.score.sets[t]);
        rows[t].serve.style.visibility = m.servingTeam === t ? 'visible' : 'hidden';
      }
      const me = m.humanId ? m.players.find((p) => p.id === m.humanId) : null;
      stamina.style.display = me ? '' : 'none';
      hint.style.display = me ? '' : 'none';
      if (me) staminaFill.style.width = `${(me.stamina / STAMINA_MAX) * 100}%`;
      const charging = me && m.phase === 'serving' && m.serverId === me.id;
      charge.style.display = charging ? '' : 'none';
      if (charging) chargeFill.style.width = `${me.serveCharge * 100}%`;
      if (judgeTimer > 0) {
        judgeTimer -= dt;
        if (judgeTimer <= 0) judge.classList.remove('show');
      }
    },
    /** 顯示時機評價或其他短訊息 */
    flash(text, cls = '') {
      judge.textContent = text;
      judge.className = `hud-judge show ${cls}`;
      judgeTimer = 0.9;
    },
  };
}
