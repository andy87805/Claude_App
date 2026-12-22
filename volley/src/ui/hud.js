// 轉播風格的比賽畫面：比分條、球員卡、發球蓄力、時機評價、公告橫幅
import { STAMINA_MAX, JUMP_SERVE_SWEET, JUMP_SERVE_WINDOW } from '../sim/constants.js';
import { TEAM_STYLE, playerInfo } from '../data/roster.js';
import { scoreSituation } from './announce.js';
import { crestIcon } from './crest.js';
import { h } from './dom.js';

export function rating(quality) {
  if (quality >= 0.8) return { text: '完美！', cls: 'perfect' };
  if (quality >= 0.5) return { text: '不錯', cls: 'good' };
  return { text: '勉強', cls: 'poor' };
}

const KEYS = [['W A S D', '移動'], ['滑鼠', '瞄準'], ['左鍵', '擊球・按住蓄力發球'], ['空白鍵', '起跳'], ['右鍵', '魚躍'], ['Shift', '衝刺'], ['Esc', '暫停']];

export function createHud(root) {
  const hud = h('div', 'hud');
  root.append(hud);

  // 比分條
  const bug = h('div', 'bug');
  const teams = [0, 1].map((t) => {
    const st = TEAM_STYLE[t];
    const pts = h('b', 'bug-pts', '0');
    const sets = h('span', 'bug-sets');
    const el = h('div', `bug-team t${t}`, crestIcon(st, 30), h('span', 'bug-name', st.name), sets, pts);
    el.style.setProperty('--team', st.jersey);
    el.style.setProperty('--dark', st.dark);
    return { el, pts, sets };
  });
  const setNo = h('span', 'bug-set', '第 1 局');
  const point = h('span', 'bug-point');
  bug.append(teams[0].el, h('div', 'bug-mid', setNo, point), teams[1].el);

  // 自己的球員卡
  const cardNum = h('b', 'card-num'), cardName = h('span', 'card-name'), cardRole = h('span', 'card-role');
  const stamina = h('i');
  const card = h('div', 'card', cardNum, h('div', 'card-body', h('div', 'card-top', cardName, cardRole), h('div', 'card-bar', stamina), h('small', '', '體力')));

  // 發球蓄力：跳發要在亮區放開
  const chargeFill = h('i'), sweet = h('em');
  const chargeText = h('small');
  const charge = h('div', 'charge', h('div', 'charge-bar', chargeFill, sweet), chargeText);
  sweet.style.left = `${(JUMP_SERVE_SWEET - JUMP_SERVE_WINDOW / 4) * 100}%`;
  sweet.style.width = `${Math.min(1 - (JUMP_SERVE_SWEET - JUMP_SERVE_WINDOW / 4), JUMP_SERVE_WINDOW / 2) * 100}%`;

  const judge = h('div', 'judge');
  const bannerTitle = h('strong'), bannerSub = h('span');
  const banner = h('div', 'banner', h('div', 'banner-in', bannerTitle, bannerSub));
  const hint = h('div', 'keys', ...KEYS.map(([k, v]) => h('span', '', h('kbd', '', k), v)));
  hud.append(bug, card, charge, judge, banner, hint);

  let judgeLeft = 0, bannerLeft = 0, hintLeft = 0;
  const shown = {};
  const set = (key, value, apply) => { if (shown[key] !== value) { shown[key] = value; apply(value); } };

  return {
    /** 特寫時收起球員卡與操作提示 */
    cinema(v) { set('cinema', v, (x) => hud.classList.toggle('cinema', x)); },
    visible(v) { hud.style.display = v ? '' : 'none'; },
    /** 新比賽開始：重設訊息、顯示操作提示 */
    start(m) {
      judge.className = 'judge'; banner.classList.remove('show');
      judgeLeft = bannerLeft = 0;
      const me = m.players.find((p) => p.isHuman);
      hintLeft = me ? 14 : 0;
      card.style.display = me ? '' : 'none';
      if (me) {
        const info = playerInfo(me);
        cardNum.textContent = me.number; cardName.textContent = info.name; cardRole.textContent = info.role;
        card.style.setProperty('--team', TEAM_STYLE[me.team].jersey);
        card.style.setProperty('--dark', TEAM_STYLE[me.team].dark);
      }
    },
    update(m, dt = 0) {
      for (const t of [0, 1]) {
        set(`p${t}`, m.score.points[t], (v) => {
          teams[t].pts.textContent = String(v);
          teams[t].pts.classList.remove('bump');
          void teams[t].pts.offsetWidth; // 重新觸發動畫
          teams[t].pts.classList.add('bump');
        });
        set(`s${t}`, m.score.sets[t], (v) => { teams[t].sets.textContent = '●'.repeat(v); });
        set(`v${t}`, m.servingTeam === t, (v) => teams[t].el.classList.toggle('serving', v));
      }
      set('set', m.winner !== null ? '終場' : `第 ${m.score.setIndex + 1} 局`, (v) => { setNo.textContent = v; });
      const s = m.winner === null ? scoreSituation(m.score) : null;
      set('sit', s ? `${s.kind}${s.team}` : '', () => {
        point.textContent = s ? (s.kind === 'match' ? '賽末點' : '局點') : '';
        if (s) point.style.background = TEAM_STYLE[s.team].jersey;
        point.style.display = s ? '' : 'none';
      });
      const me = m.humanId ? m.players.find((p) => p.id === m.humanId) : null;
      if (me) {
        stamina.style.transform = `scaleX(${me.stamina / STAMINA_MAX})`;
        set('winded', me.winded, (v) => card.classList.toggle('winded', v));
      }
      const serving = !!me && m.phase === 'serving' && m.serverId === me.id;
      set('charge', serving, (v) => charge.classList.toggle('show', v));
      if (serving) {
        chargeFill.style.transform = `scaleX(${me.serveCharge})`;
        set('jump', m.jumpServe, (v) => charge.classList.toggle('jump', v));
        set('ct', me.serveCharge === 0 ? '按住左鍵蓄力，放開發球' : m.jumpServe ? '跳發：在亮區放開' : '蓄力中按空白鍵可以跳發', (v) => { chargeText.textContent = v; });
      }
      if (judgeLeft > 0 && (judgeLeft -= dt) <= 0) judge.classList.remove('show');
      if (bannerLeft > 0 && (bannerLeft -= dt) <= 0) banner.classList.remove('show');
      if (hintLeft > 0) hintLeft -= dt;
      set('hint', hintLeft > 0, (v) => hint.classList.toggle('show', v));
    },
    /** 觸球時機評價 */
    flash(text, cls = '') {
      judge.textContent = text;
      judge.className = 'judge';
      void judge.offsetWidth;
      judge.className = `judge show ${cls}`;
      judgeLeft = 0.8;
    },
    /** 公告橫幅（announce() 的結果） */
    banner({ title, sub, team, kind }) {
      if (kind === 'point' && bannerLeft > 1.9) return; // 局末公告優先
      bannerTitle.textContent = title;
      bannerSub.textContent = sub;
      banner.style.setProperty('--team', TEAM_STYLE[team].jersey);
      banner.style.setProperty('--dark', TEAM_STYLE[team].dark);
      banner.className = `banner ${kind}`;
      void banner.offsetWidth;
      banner.classList.add('show');
      bannerLeft = kind === 'point' ? 1.7 : 3.2;
    },
  };
}
