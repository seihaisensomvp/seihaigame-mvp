// =============================================================
// talkStage.js — 話し合いの段階（作者 OK 12-22・docs/TALK_DRAFT.md）
//   同じ相手と話すたびに1段進む：1 探り合い（今まで通り）→ 2 相手の事情 → 3 答えを出す（選択）→ その後
//   数えるのは、主人公が加わって話が成り立った回数だけ。段階2・3は、1人の相手に1度だけ。
//   記録：state.talkStage[相手のid] = { n 話した回数, told 段階2を見た, grp 願いの組, asked 段階3を選んだ, deal 'pact'|'trade'|'owe'|'end'|'no', end 話し合いは終わり, strike 先手が残っている }
//   engine.js は import しない（循環を避ける）。
// =============================================================
import { registerChoice, queueDecision, CHOICE_HOOKS } from './choices.js';
import { pactOf, createPact, frelAdd, frelGet, pairKey } from './bond.js';
import { PACT, FACTION_REL, PPD } from '../data/rules.js';
import { MEET as M } from '../data/meet.js';
import { pickScene } from './scenes.js';
import { labelFor } from './intel.js';
import { wishGroup } from './persona.js';
import * as TX from '../data/talkStage.js';

const S = (f) => `{{S:${f.id}}}`;
const meOf = (state) => state.factions.find((f) => f.id === state.playerId);
const fill = (t, v) => String(t).replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m));
const rec = (state, id) => ((state.talkStage ||= {})[id] ||= { n: 0 });
const peek = (state, id) => state.talkStage?.[id] || null;
const vars = (state, me, t, more = {}) => ({ who: me.master.name, other: t.master.name, B: labelFor(state, me.id, t), P: state.map.byId[me.location]?.name || '', ...more });
const warm = (state, me, t) => frelGet(state, me, t) >= FACTION_REL.tiers.find((x) => x.key === '友好').min;
const say = (state, api, key, cards, facts, v, fx) => { const c = pickScene(state, key, cards, facts, v); if (c) api.log(state, 'narr', c.text, '語り部：話し合いの段階', { ...fx, sit: true, card: c.id }); };

/** この相手との話し合いは、もう終わりにしたか（最後まで話せない・作者 12-22） */
export const talkEnded = (state, t) => !!peek(state, t.id)?.end;
/** 次に話が成り立ったら、段階2（相手の事情）になるか */
export const nextIsTold = (state, t) => { const r = peek(state, t.id); return !!r && !r.told && r.n >= 1; };
/** 段階3（答えを出す）が待っているか */
export const readyToDecide = (state, t) => { const r = peek(state, t.id); return !!r && !!r.told && !r.asked && state.factions.filter((f) => f.alive).length > 2; };
/** この時間帯に、段階2（相手の事情）を聞いたか（meet.js の「断られた」の文を出さない） */
export const toldNow = (state, t) => peek(state, t.id)?.toldAt === state.phaseIndex;

/** 段階2の文：入り → 相手の事情 → 主人公の受け止め */
export function tellWhy(state, api, me, t, fx) {
  const r = rec(state, t.id); const v = vars(state, me, t);
  const g = wishGroup(t.master); const dup = Object.values(state.talkStage).some((x) => x.grp === g); // 同じ組の相手が2人いる時：2人目は受け皿の文（同じ文を2度聞かせない）
  Object.assign(r, { told: true, toldAt: state.phaseIndex, grp: g && TX.MEM[g] && !dup ? g : 'どれでもない' });
  say(state, api, 'talk2Open', TX.OPEN, { grp: warm(state, me, t) ? 'warm' : 'cold' }, v, fx);
  say(state, api, 'talk2Wish', TX.WISH, { wish: r.grp }, v, fx);
  say(state, api, 'talk2Take', TX.TAKE, { personality: me.master.personality || '標準' }, v, fx);
}
/** 話が成り立った：1回数えて、必要なら段階を進める（social.js の交流の終わりから。told：段階2の文はもう出した）。段階3は、次に主人公が話し合いを選んだ時に、その場で出す（meet.js） */
export function talked(state, api, me, t, fx, told = false) {
  const r = rec(state, t.id); r.n += 1;
  if (!told && !r.told && r.n >= 2) tellWhy(state, api, me, t, fx);
}
/** 段階3の選択を出す（いつもの話し合いの代わり） */
export function ask(state, me, t) { queueDecision(state, { kind: 'talk3', target: t.id, area: me.location, at: state.phaseIndex }); }

const busy = (state, f, o) => Object.values(state.pacts || {}).some((p) => p.members.includes(f.id) && !p.members.includes(o.id) && pactOf(state, p.members[0], p.members[1]));
/** t が何か知っていて、me がまだ真名を見抜いていない、ほかの陣営（一番差の大きいもの）。取り引きは「確かに手に入る」ので、差が小さくてもよい */
function newsFrom(state, t, me) {
  const sc = (a, b) => state.intel[a.id]?.[b.id]?.score || 0;
  return state.factions.filter((x) => x.alive && !x.hidden && x !== t && x !== me && !state.intel[me.id]?.[x.id]?.revealed && sc(t, x) > 0).sort((x, y) => (sc(t, y) - sc(me, y)) - (sc(t, x) - sc(me, x)))[0] || null;
}
/** 相手の居場所が、しばらく分かる */
const spot = (state, me, x, slots) => { const tr = ((state.track ||= {})[me.id] ||= {}); tr[x.id] = Math.max(tr[x.id] ?? -1, state.phaseIndex + slots); };
const GIVE = 2; // 取り引き・借りで渡る手がかりの量（ふつうの情報交換は 0.3〜2）

/** 選択の登録（meet.js から1度だけ呼ぶ。choices.js と互いに読み込むため、ここでは登録しない） */
export function install() {
registerChoice('talk3', {
  build: (state, d, me) => {
    const t = state.factions.find((f) => f.id === d.target);
    if (!me?.alive || !me.masterAlive || !t?.alive || !t.masterAlive || talkEnded(state, t) || state.factions.filter((f) => f.alive).length <= 2) return null;
    const v = vars(state, me, t, { P: state.map.byId[d.area]?.name || '' });
    const O = (k) => ({ key: k, label: TX.DECIDE.opt[k].label, desc: TX.DECIDE.opt[k].desc });
    const canAlly = pactOf(state, me, t)?.type !== '同盟'; // もう同盟を結んでいる相手には出さない
    return { title: fill(TX.DECIDE.title, v), text: fill(warm(state, me, t) ? TX.DECIDE.warm : TX.DECIDE.cold, v), options: [...(canAlly ? [O('ally')] : []), O('trade'), O('end')] };
  },
  resolve: (state, d, key, api) => {
    const me = meOf(state); const t = state.factions.find((f) => f.id === d.target);
    if (!me || !t) return;
    const r = rec(state, t.id); r.asked = true; if (state.meet?.[t.id]) Object.assign(state.meet[t.id], { n: 0, mode: null });
    const v = vars(state, me, t); const fx = { factions: [me.id, t.id] };
    (t.parted ||= {})[me.id] = state.phaseIndex + M.partSlots; // どの答えでも、今日はここで別れる
    if (key === 'ally') {
      const close = frelGet(state, me, t) >= FACTION_REL.tiers.find((x) => x.key === '親交').min;
      const free = !busy(state, t, me) && !busy(state, me, t); const val = (k) => api.evaluatePact(state, t, me, k).value; const pass = (k) => val(k) + M.allyBonus >= PACT.threshold[k] - PACT.acceptMargin;
      const type = close && free && pass('同盟') ? '同盟' : pass('休戦') ? '休戦' : null;
      const why = `相手の評価 同盟${val('同盟')}／休戦${val('休戦')}（面と向かって+${M.allyBonus}）${free ? '' : '・どちらかに別の協定があるので休戦まで'}`;
      if (type) { r.deal = 'pact'; createPact(state, t, me, type, PACT.turns[type]); frelAdd(state, t, me, FACTION_REL.delta.truce); api.log(state, 'diplo', fill(type === '同盟' ? TX.DECIDE.alliance : TX.DECIDE.truce, v), `手を組む：${type}が成立（${why}）`, { ...fx, pact: type }); }
      else { r.deal = 'no'; api.log(state, 'narr', fill(TX.DECIDE.refused, v), `手を組む：断られた（${why}）`, fx); }
    }
    if (key === 'trade') {
      const x = newsFrom(state, t, me); r.deal = x ? 'trade' : 'owe';
      api.log(state, 'narr', fill(x ? TX.DECIDE.traded : TX.DECIDE.owed, { ...v, got: x ? labelFor(state, me.id, x) : '' }), x ? '一度きりの取り引き：成立' : '一度きりの取り引き：相手に話が無い（借り）', fx);
      if (x) api.intelEvent(state, me, x, 'exchange', { amount: GIVE });
      const y = newsFrom(state, me, t); // こちらの手札：ほかの陣営のこと。無ければ、自分の手の内
      if (y) api.intelEvent(state, t, y, 'exchange', { amount: GIVE }); else api.intelEvent(state, t, me, 'contact', { amount: 1, inPerson: true });
    }
    if (key === 'end') {
      Object.assign(r, { deal: 'end', end: true, strike: true });
      delete state.pacts[pairKey(me.id, t.id)]; state.pactCooldown[pairKey(me.id, t.id)] = Number.MAX_SAFE_INTEGER; // 協定の申し出も、もう来ない
      const low = FACTION_REL.tiers.find((x) => x.key === '警戒').min - 1; const now = frelGet(state, me, t); if (now > low) state.frel[pairKey(me.id, t.id)] = low;
      if (state.meet?.[t.id]) state.meet[t.id].bond = '宿敵';
      api.log(state, 'narr', fill(TX.DECIDE.ended, v), '話し合いを終わりにした（宿敵・次に会った時は先手）', { ...fx, important: true });
    }
  },
});
// 話を終えた相手には、因縁の選択でも手を組む道を出さない
const prevShape = CHOICE_HOOKS.shapeChoice;
CHOICE_HOOKS.shapeChoice = (state, built, d, me) => { prevShape?.(state, built, d, me); if (d.kind === 'rival' && peek(state, d.target)?.end) built.options = built.options.filter((o) => o.key !== 'ally'); };
}

/** 先手：話を終えた相手との最初の戦い（1度だけ） */
export function takeStrike(state, a, b) {
  const o = a.id === state.playerId ? b : b.id === state.playerId ? a : null; const r = o && peek(state, o.id);
  if (!r?.strike) return false;
  r.strike = false; return true;
}
/** 話を終えた相手と、最初にまた会った時の場面の文（1度だけ） */
export function silentScene(state, me, t) {
  const r = peek(state, t.id); if (!r?.end || r.silent) return null;
  r.silent = true; return fill(TX.AFTER.silent, vars(state, me, t));
}
/** 借りを返しに来た：次に会った時、手がかりか、無ければ敵の居場所を教えてくれる。返したら true（その時は戦いにならずに別れる） */
export function repay(state, api, me, t) {
  const r = peek(state, t.id); if (r?.deal !== 'owe') return false;
  const known = newsFrom(state, t, me);
  const x = known || state.factions.filter((f) => f.alive && !f.hidden && f !== me && f !== t && !pactOf(state, me, f)).sort((p, q) => (q.sc?.power?.value || 0) - (p.sc?.power?.value || 0))[0]; if (!x) return false; // 手がかりが無ければ、一番手ごわい敵の居場所
  r.deal = 'trade';
  api.log(state, 'narr', fill(TX.AFTER.repay, vars(state, me, t, { got: labelFor(state, me.id, x) })), known ? '借りを返しに来た' : `借りを返しに来た（${state.map.byId[x.location]?.name || ''}にいる）`, { factions: [me.id, t.id] });
  if (known) api.intelEvent(state, me, x, 'exchange', { amount: GIVE }); else spot(state, me, x, PPD);
  (t.parted ||= {})[me.id] = state.phaseIndex + M.partSlots;
  return true;
}
/** 段階3で手を組んだ相手と会った（いつもの挨拶の代わり）。出したら true */
export function allied(state, api, me, t, fx) {
  if (peek(state, t.id)?.deal !== 'pact') return false;
  const near = state.map.byId[me.location]?.neighbors || [];
  const foes = state.factions.filter((f) => f !== me && f !== t && f.alive && !f.hidden && near.includes(f.location) && !pactOf(state, me, f));
  const c = pickScene(state, 'talkAllied', TX.ALLIED, { oneFoe: foes.length === 1 }, vars(state, me, t)); if (!c) return false;
  api.log(state, 'talk', c.text, '手を組んだ相手と会った', { ...fx, card: c.id });
  if (c.id === 'talk_allied_b') spot(state, me, foes[0], M.trackSlots); // 合図の敵の居場所が分かる
  return true;
}
/** 事情を聞いた相手の英霊が消えた（1度だけ）。byMe：主人公が倒したその場 */
export function lost(state, api, f, byMe) {
  const me = meOf(state); const r = peek(state, f.id);
  if (!r?.told || r.mourned || !me?.masterAlive || me.retired || !f.masterAlive || f === me || byMe !== (f.killedBy === me.id)) return;
  r.mourned = true;
  api.log(state, 'narr', fill(byMe ? TX.AFTER.lostByMe : TX.AFTER.lostByOther, vars(state, me, f, { mem: TX.MEM[r.grp] })), '話し合いで聞いたことを思い出した', { factions: [me.id, f.id], sit: true });
}
