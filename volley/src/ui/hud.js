// 比賽畫面：計分板、得分卡、大字、甜甜圈量表、名牌與喊話、界內界外、準星、按鍵提示
import { TEAM_STYLE, playerInfo } from '../data/roster.js';
import { sideOf, homeTeam, HOME, AWAY } from '../data/sides.js';
import { setTarget, setsToWin } from '../sim/rules.js';
import { aimZone, ZONE_COLOR } from '../render/aim-zone.js';
import { shoutText } from '../input/keys.js';
import { mainKey, keyName } from '../input/bindings.js';
import { scoreSituation, creditPoint, onLine, faultText } from './announce.js';
import { gauges, hintRows } from './gauges.js';
import { crosshair, keycap } from './icons.js';
import { h, picture } from './dom.js';
import { t, getLang } from './text.js';

/** 甜甜圈量表：黑框粗圓環，從上方順時針填滿 */
function donut(cls) {
  const el = h('div', `dial ${cls}`), C = 2 * Math.PI * 30;
  el.innerHTML = `<svg viewBox="0 0 100 100"><circle class="ink" cx="50" cy="50" r="30"/><circle class="track" cx="50" cy="50" r="30"/><circle class="fill" cx="50" cy="50" r="30" transform="rotate(-90 50 50)" stroke-dasharray="0 ${C}"/></svg>`;
  const fill = el.querySelector('.fill');
  let shown = '';
  return (level, state = '', x = 0, y = 0) => {
    const next = level === null ? 'off' : `${Math.round(level * 120)}|${state}`;
    if (next !== shown) {
      shown = next;
      el.className = `dial ${cls} ${level === null ? '' : `show ${state}`}`;
      if (level !== null) fill.setAttribute('stroke-dasharray', `${level * C} ${C}`);
    }
    if (level !== null) el.style.transform = `translate(${x}px, ${y}px)`;
    return el;
  };
}

/** 按鍵提示上要畫哪個鍵 */
function hintKey(keys, action) {
  if (action === 'pause') return 'Esc';
  if (action !== 'shout') return mainKey(keys, action);
  const all = Array.from({ length: 9 }, (_, i) => mainKey(keys, `shout${i + 1}`));
  return all.every((c, i) => c === `Digit${i + 1}`) ? '1-9' : all[0] && `${keyName(all[0])}…`;
}

/** 重新播放一次 CSS 動畫 */
function pop(el, cls = 'show') { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

export function createHud(root, settings) {
  const hud = h('div', 'hud');
  root.append(hud);

  // 上方計分板：左邊我方、右邊對手，下面三個點是這一邊的觸球數
  const tabs = [h('span', 'bug-side home'), h('span', 'bug-side away')];
  const nums = [h('b'), h('b')], dots = [h('span', 'bug-sets home'), h('span', 'bug-sets away')];
  const setNo = h('span'), target = h('span');
  const touches = h('div', 'touches', h('i'), h('i'), h('i'));
  const bug = h('div', 'bug', h('div', 'bug-plate', tabs[0], h('div', 'bug-score', nums[0], h('em', '', '—'), nums[1]), tabs[1], h('div', 'bug-sub', setNo, dots[0], h('u'), dots[1], target)), touches);

  // 得分卡：蓋在計分板的位置
  const big = h('b', 'pt-big'), small = h('b', 'pt-small'), face = h('span', 'pt-face'), who = h('strong'), title = h('small'), tag = h('span', 'pt-tag');
  const card = h('div', 'pt', h('div', 'pt-score', big, h('i'), small), h('div', 'pt-who', face, h('div', 'pt-name', who, title), tag));

  const head = h('div', 'headline'), sub = h('div', 'subline'), inout = h('div', 'inout'), note = h('div', 'note');
  const jumpDial = donut('jump'), hitDial = donut('hit');
  const hint = h('div', 'keys');
  let cross = null;
  const tags = Array.from({ length: 6 }, () => ({ el: h('div', 'tag'), say: h('div', 'say'), out: h('div', 'groggy') }));
  const badge = h('div', 'badge');
  hud.append(bug, card, head, sub, inout, badge, jumpDial(null), hitDial(null), hint, note, ...tags.flatMap((x) => [x.el, x.say, x.out]));

  let left = { card: 0, head: 0, sub: 0, inout: 0, note: 0, badge: 0 }, flip = null, landAt = null, badgeAt = null, home = 0, portraits = null;
  const els = { card, head, sub, inout, note, badge };
  let shown = {}, hintEls = {};
  const set = (key, value, apply) => { if (shown[key] !== value) { shown[key] = value; apply(value); } };
  const show = (key, seconds) => { left[key] = seconds; pop(els[key]); };
  const place = (el, p) => { el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`; };

  function headline(text, color, seconds = 1.3) {
    head.textContent = text;
    head.style.setProperty('--c', color ?? '#ffffff');
    show('head', seconds);
  }

  return {
    /** 角色的大頭照 {隊伍-背號: 圖片網址} */
    set portraits(v) { portraits = v; },
    visible(v) { hud.style.display = v ? '' : 'none'; document.body.classList.toggle('playing', v); },
    /** 重播時只留準星 */
    replay(on) { hud.classList.toggle('off', on); },
    /** 新比賽開始：重設訊息 */
    start(m) {
      home = homeTeam(m);
      shown = {}; hintEls = {};
      for (const k in els) { els[k].classList.remove('show'); left[k] = 0; }
      const me = m.players.find((p) => p.isHuman);
      hud.classList.toggle('free', !!m.config.free);
      hint.replaceChildren();
      hint.classList.toggle('show', !!me && settings.hints);
      cross?.remove(); cross = null;
      if (me) {
        cross = crosshair(settings.shape);
        cross.style.setProperty('--k', settings.size);
        hud.append(cross);
      }
      hud.classList.toggle('aiming', !!me);
      tabs[0].textContent = t('home'); tabs[1].textContent = t('away');
      m.players.forEach((p, i) => {
        tags[i].el.textContent = playerInfo(p).name;
        tags[i].el.style.setProperty('--c', sideOf(p.team, home).color);
      });
      tags.forEach((x, i) => { x.on = i < m.players.length && settings.names; x.el.style.display = x.on ? '' : 'none'; x.say.classList.remove('show'); x.out.classList.remove('show'); });
      flip = null;
    },
    /** @param at {project(pos, up) → {x, y} 畫面座標, pointer 滑鼠位置, positions 每個球員插值後的位置, aim, ball} */
    update(m, dt = 0, at = null) {
      const order = [home, 1 - home];
      order.forEach((team, i) => {
        set(`p${i}`, m.score.points[team], (v) => { nums[i].textContent = String(v); });
        set(`s${i}`, `${m.score.sets[team]}/${setsToWin(m.score)}`, () => { dots[i].replaceChildren(...Array.from({ length: setsToWin(m.score) }, (_, k) => h('i', k < m.score.sets[team] ? 'on' : ''))); });
      });
      set('set', `${m.score.setIndex}|${getLang()}`, () => {
        const n = m.score.setIndex + 1;
        setNo.textContent = getLang() === 'zh' ? `第 ${n} 局` : `set ${n}`;
        target.textContent = getLang() === 'zh' ? `先得 ${setTarget(m.score)}` : `to ${setTarget(m.score)}`;
      });
      set('touch', m.phase === 'rally' ? Math.min(3, m.rally.touches) : 0, (n) => [...touches.children].forEach((c, i) => c.classList.toggle('on', i < n)));

      const me = m.humanId ? m.players.find((p) => p.id === m.humanId) : null;
      if (me && at) {
        const g = gauges(m, me), p = at.project(at.positions[m.players.indexOf(me)], 0.85), q = at.project(at.positions[m.players.indexOf(me)], 1.85);
        const reach = Math.min(90, Math.max(42, (p.y - q.y) * 0.62)); // 角色在畫面上越大，量表離得越遠
        jumpDial(g.jump ? g.jump.level : null, g.jump?.bam ? 'bam' : g.jump?.over ? 'over' : '', p.x + reach, p.y);
        hitDial(g.hit ? g.hit.level : null, g.hit?.kind ?? '', p.x + reach + (g.jump ? 62 : 0), p.y);
        if (cross) {
          place(cross, at.pointer);
          set('cross', settings.color === 'auto' ? ZONE_COLOR[at.aim ? aimZone(at.aim, me.team, m.court) : 'out'] : settings.color, (c) => cross.style.setProperty('--c', c));
        }
        if (settings.hints) {
          const rows = hintRows(m, me);
          set('hints', rows.map((r) => r[0]).join() + getLang() + JSON.stringify(settings.keys), () => {
            hintEls = {};
            hint.replaceChildren(...rows.map(([k, action]) => (hintEls[k] = h('span', '', t(k), keycap(hintKey(settings.keys, action))))));
          });
          for (const [k, , on] of rows) set(`h${k}${shown.hints}`, on, (v) => hintEls[k].classList.toggle('dim', !v));
        }
      }
      if (at) m.players.forEach((p, i) => {
        const c = m.calls[p.id], text = c && m.time - c.time < 1.4 ? shoutText(c.shout) : '';
        set(`b${i}`, text, (v) => { if (v) { tags[i].say.textContent = v; pop(tags[i].say); } else tags[i].say.classList.remove('show'); });
        const q = at.project(at.positions[i], 1.42);
        if (tags[i].on) place(tags[i].el, q);
        const out = p.groggy && p.state === 'down';
        set(`g${i}`, out ? t('groggy') : '', (v) => { if (v) tags[i].out.textContent = v; tags[i].out.classList.toggle('show', !!v); });
        if (out) place(tags[i].out, q);
        if (text) place(tags[i].say, { x: q.x, y: q.y - 20 });
      });
      if (at && left.inout > 0 && landAt) place(inout, at.project(landAt, 0.15));
      if (at && left.badge > 0 && badgeAt) { const q = at.project(badgeAt, 0.3); place(badge, { x: q.x + 34, y: q.y - 34 }); }
      if (flip && (flip.wait -= dt) <= 0) { big.textContent = flip.to; pop(big, 'pop'); flip = null; }
      for (const k in left) if (left[k] > 0 && (left[k] -= dt) <= 0) els[k].classList.remove('show');
      bug.classList.toggle('under', left.card > 0);
    },
    /** 模擬事件 → 畫面訊息。@returns 這一分算在誰頭上 */
    onEvent(e, m) {
      if (e.type === 'hit' && m.phase === 'rally' && e.kind !== 'block' && m.rally.touches >= 2) {
        badge.textContent = `x${Math.min(3, m.rally.touches)}`;
        badge.style.setProperty('--c', m.rally.touches >= 3 ? '#ffe14a' : HOME.color);
        badgeAt = { ...m.ball.pos };
        show('badge', 0.7);
      }
      if (e.type === 'landed') {
        landAt = { x: e.x, y: 0, z: e.z };
        inout.textContent = t(e.in ? 'in' : 'out');
        inout.className = `inout ${e.in ? 'in' : 'out'}`;
        show('inout', 1.6);
        if (e.in && onLine(e.x, e.z, m.court) && !m.config.free) headline(t('onTheLine'), sideOf(e.x < 0 ? 1 : 0, home).color);
      }
      if (e.type === 'serve-ready') {
        const s = scoreSituation(m.score);
        if (s) headline(t(s.kind === 'match' ? 'matchPoint' : 'setPoint'), '#ffffff', 1.6);
      }
      if (e.type === 'set-end') headline(t('game'), sideOf(e.winner, home).color, 2);
      if (e.type === 'match-end') headline(t('matchWon'), sideOf(e.winner, home).color, 3);
      if (e.type !== 'point') return null;
      const credit = creditPoint(m, e), p = m.players.find((q) => q.id === credit.id), info = playerInfo(p), side = sideOf(e.team, home), owner = sideOf(p.team, home);
      // 這時比分可能已經因為換局歸零，要看剛存進去的紀錄
      const pts = m.score.points[0] + m.score.points[1] === 0 && m.score.history.length ? m.score.history.at(-1) : m.score.points;
      // 先亮出原本的分數，再翻成新的
      big.textContent = pts[e.team] - 1; flip = { to: pts[e.team], wait: 0.3 };
      small.textContent = pts[1 - e.team];
      card.className = `pt ${e.team === home ? 'home' : 'away'}`;
      card.style.setProperty('--c', side.color);
      card.style.setProperty('--w', owner.color); // 失誤時顯示的是另一隊的人
      card.style.setProperty('--o', (side === HOME ? AWAY : HOME).color);
      const img = portraits?.[`${p.team}-${p.number}`];
      face.replaceChildren(picture(img) ?? '');
      who.textContent = info.name; title.textContent = `${TEAM_STYLE[p.team].name} #${p.number}`;
      tag.textContent = t(credit.tag); tag.className = `pt-tag ${credit.tag}`;
      show('card', 1.9);
      const why = faultText(e.reason);
      if (why) { sub.textContent = t(why); show('sub', 1.8); }
      return credit;
    },
    /** 下方的短訊息（換鏡頭等） */
    note(text) { note.textContent = text; show('note', 1.1); },
  };
}
