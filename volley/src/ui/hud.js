// 比賽畫面：比分條、球員卡、角色旁與準星旁的量表、喊話、界內界外、公告橫幅、操作提示
import { STAMINA_MAX } from '../sim/constants.js';
import { TEAM_STYLE, playerInfo } from '../data/roster.js';
import { SHOUTS } from '../input/keys.js';
import { scoreSituation } from './announce.js';
import { gauges, hintKey, hintsFor } from './gauges.js';
import { crestIcon } from './crest.js';
import { h } from './dom.js';

/** 圓環量表：用 conic-gradient 填滿 level */
function dial(cls) {
  const el = h('div', `dial ${cls}`);
  let shown = '';
  return (level, state, x, y) => {
    const next = level === null ? 'off' : `${Math.round(level * 100)}|${state}`;
    if (next !== shown) {
      shown = next;
      el.className = `dial ${cls} ${level === null ? '' : `show ${state}`}`;
      if (level !== null) el.style.setProperty('--v', `${level * 360}deg`);
    }
    if (level !== null) el.style.transform = `translate(${x}px, ${y}px)`;
    return el;
  };
}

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

  const jumpDial = dial('jump'), hitDial = dial('hit');
  const judge = h('div', 'judge');
  const bannerTitle = h('strong'), bannerSub = h('span');
  const banner = h('div', 'banner', h('div', 'banner-in', bannerTitle, bannerSub));
  const hint = h('div', 'keys');
  const bubbles = Array.from({ length: 6 }, () => h('div', 'bubble'));
  hud.append(bug, card, jumpDial(null), hitDial(null), judge, banner, hint, ...bubbles);

  let judgeLeft = 0, bannerLeft = 0;
  const shown = {};
  const set = (key, value, apply) => { if (shown[key] !== value) { shown[key] = value; apply(value); } };

  return {
    visible(v) { hud.style.display = v ? '' : 'none'; },
    /** 新比賽開始：重設訊息 */
    start(m) {
      judge.className = 'judge'; banner.classList.remove('show');
      judgeLeft = bannerLeft = 0;
      const me = m.players.find((p) => p.isHuman);
      hint.classList.toggle('show', !!me);
      card.style.display = me ? '' : 'none';
      if (me) {
        const info = playerInfo(me);
        cardNum.textContent = me.number; cardName.textContent = info.name; cardRole.textContent = info.role;
        card.style.setProperty('--team', TEAM_STYLE[me.team].jersey);
        card.style.setProperty('--dark', TEAM_STYLE[me.team].dark);
      }
    },
    /** @param at {project(pos) → {x, y} 畫面座標, pointer 滑鼠位置, positions 每個球員插值後的位置} */
    update(m, dt = 0, at = null) {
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
      if (me && at) {
        const g = gauges(m, me), p = at.project(at.positions[m.players.indexOf(me)], 0.75);
        jumpDial(g.jump ? g.jump.level : null, g.jump?.bam ? 'bam' : '', p.x + 46, p.y);
        hitDial(g.hit ? g.hit.level : null, g.hit?.kind ?? '', at.pointer.x, at.pointer.y);
        set('keys', hintKey(m, me), (k) => hint.replaceChildren(...hintsFor(k).map(([key, v]) => h('span', '', h('kbd', '', key), v))));
      }
      m.players.forEach((p, i) => {
        const c = m.calls[p.id], text = c && m.time - c.time < 1.6 ? SHOUTS[c.shout] : '';
        set(`b${i}`, text, (v) => { bubbles[i].textContent = v; bubbles[i].classList.toggle('show', !!v); });
        if (text && at) { const q = at.project(at.positions[i], 1.55); bubbles[i].style.transform = `translate(${q.x}px, ${q.y}px) translate(-50%, -100%)`; }
      });
      if (judgeLeft > 0 && (judgeLeft -= dt) <= 0) judge.classList.remove('show');
      if (bannerLeft > 0 && (bannerLeft -= dt) <= 0) banner.classList.remove('show');
    },
    /** 畫面中上方的短訊息（界內、界外、BAM、換鏡頭） */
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
