// =============================================================
// vow.js — 個人的な誓い（P4-5 ①：守護／英霊のために／生還 ②：宿敵／真実／誇り）
//   ・2日目に「誓いの場面」。マスターの流儀・縁者や相棒の有無・英霊との相性から、誓いの候補を並べる
//   ・誓う → 試練 → 岐路 → 成就 の4段階。試練と岐路は条件を満たすと場面が来て、主人公が選ぶ
//     誓いに沿えば次の段階へ。背くと誓いが揺らぎ（VOW.shakeMax 回で破れる）
//   ・既存の場面も試練になる：守護＝縁者が狙われた（kinThreat）、英霊のために＝願いの衝突（wishConflict）、
//     宿敵＝宿敵との遭遇（encounter・rival）、真実＝監督役への疑念（overseerSuspicion）
//   ・誇り：卑怯な決断・選択（WAY_ACTS で正々堂々に背くもの）をするたびに揺らぐ
//   ・結末：負けても誓いを果たしていれば専用の結末。勝って果たせば、さらに一場面。果たせなければ「果たせなかった誓い」
//   数値は rules.js の VOW、文は data/vow.js。
//   engine.js / drama.js は import しない（循環を避ける）。ログは api で受け取る。
// =============================================================
import { VOW as V, WAY as W, DECISION } from '../data/rules.js';
import { VOW_TYPES, VOW_STAGES, VOW_TEXT as TX, VOW_LINES } from '../data/vow.js';
import { actIdx, actTurns } from './act.js'; // 物語の背骨（S1）：誓いの時期を幕で
import { ACT_RULES } from '../data/act.js';
import { WAY_ACTS } from '../data/way.js';
import { NO_WISH } from '../data/wishGroups.js';
import { GENERIC_DIALOGUE } from '../data/templates.js';
import { registerChoice, queueDecision, CHOICE_HOOKS } from './choices.js';
import { bondTier, wishCompat } from './bond.js';
import { wayOf, reactLine } from './way.js'; // way.js が先に CHOICE_HOOKS.afterChoice・DEC_HOOKS.afterDecision を登録する
import { HOOKS as DEC_HOOKS, grailInsight } from './decisions.js';

const fill = (t, v) => String(t).replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m));
const meOf = (state) => state.factions.find((f) => f.id === state.playerId);
const pct = (v) => Math.round(v * 100);
Object.assign(GENERIC_DIALOGUE, VOW_LINES); // 汎用の台詞に足す（英霊の固有の台詞が優先）

// ---------- 守る人（縁者・相棒） ----------
/** 主人公が守る人の候補：縁者（平穏）→ 同行者 */
function guardTarget(state, me) {
  const k = (state.kin || []).find((x) => x.fid === me.id && x.status === '平穏');
  if (k) return { kind: 'kin', id: k.id, name: k.name, rel: k.rel };
  const c = me.companion?.data;
  if (c) return { kind: 'comp', id: c.id, name: c.name, rel: c.partner?.rel || c.role || '同行者' };
  return null;
}
const kinOf = (state, t) => (t?.kind === 'kin' ? (state.kin || []).find((x) => x.id === t.id) : null);
/** 守る人は無事か（最後の判定） */
function targetSafe(state, me, t) {
  if (!t) return false;
  if (t.kind === 'kin') return V.safeKin.includes(kinOf(state, t)?.status);
  return me.companion?.data?.name === t.name || me.master.name === t.name; // 同行者は、主を継いでいても無事
}
// ---------- 宿敵 ----------
/** 主人公が知っている執着（因縁は、判明しているものだけ）の、いちばん強い相手 */
function rivalTarget(state, me) {
  let best = null; let bv = -1;
  for (const [id, r] of Object.entries(me.fix || {})) {
    const t = state.factions.find((x) => x.id === id);
    if (!t?.alive || t.hidden || t.retired) continue;
    if (/^因縁/.test(r.why || '') && !(state.ties || []).some((x) => x.known && [x.a, x.b].includes(me.id) && [x.a, x.b].includes(id))) continue;
    const v = Math.max(r.s || 0, r.m || 0);
    if (v >= V.rivalFix && v > bv) { bv = v; best = { kind: 'foe', id, name: t.master.name, rel: r.why || '執着' }; }
  }
  return best;
}
const foeOf = (state, v) => (v?.target?.kind === 'foe' ? state.factions.find((x) => x.id === v.target.id) : null);
const hasWish = (me) => !!me.master.wish && !NO_WISH.test(me.master.wish); // 願いの誓い：願いの無い主人公には出さない
const mwOf = (me) => (hasWish(me) ? `「${me.master.wish}」` : '自分の願い');
const vars = (state, me) => { const v = me.vow; return { Am: me.master.name, K: v?.target?.name || '', R: v?.target?.rel || '', '1st': me.servant.tone.firstPerson, mw: mwOf(me) }; };

// ---------- 段階の進み方 ----------
function note(me, what) { (me.vow.log ||= []).push(what); if (me.vow.log.length > 8) me.vow.log.shift(); }
/** 試練・岐路を終える（沿う＝true／背く＝false） */
function pass(state, me, ok, api, what) {
  const v = me.vow; v.stage = Math.min(3, v.stage + 1);
  note(me, `${what}：${ok ? '沿う' : '背く'}`);
  if (!ok) shake(state, me, api);
}
function shake(state, me, api) {
  const v = me.vow; v.shaken = (v.shaken || 0) + 1;
  if (v.shaken >= V.shakeMax && !v.broken) { v.broken = true; api.log(state, 'narr', fill(TX.broken, vars(state, me)), `誓い「${VOW_TYPES[v.type].name}」が破れた`, { factions: [me.id], important: true }); }
  else if (!v.broken) api.log(state, 'narr', fill(TX.shaken, vars(state, me)), `誓いが揺らいだ（${v.shaken}/${V.shakeMax}）`, { factions: [me.id] });
}
const live = (v) => v && v.type !== 'none' && !v.broken;

// ---------- 時間帯の終わり（engine から） ----------
export function vowPhase(state, api) {
  const me = meOf(state); if (!me || state.over) return;
  const v = me.vow;
  // 守る人を失った（縁者の死）
  if (live(v) && v.type === 'guard' && kinOf(state, v.target)?.status === '死亡') {
    v.broken = true; note(me, '守る人を失った');
    api.log(state, 'narr', fill(TX.kinLost, vars(state, me)), '誓い「守護」が破れた', { factions: [me.id], important: true });
  }
  // 宿敵が倒れた（自分たちの手で／ほかの誰かに）
  if (live(v) && v.type === 'rival' && !v.settled) {
    const t = foeOf(state, v);
    if (t && !t.alive) {
      v.settled = true;
      if (t.killedBy === me.id) { v.avenged = true; v.stage = Math.max(v.stage, 3); note(me, '宿敵を討った'); api.log(state, v.recalled ? 'system' : 'narr', fill(TX.rivalAvenged, vars(state, me)), '宿敵の誓い：討った', { factions: [me.id], important: true }); } // 最高潮の回収で語った時は、詳しいログだけ
      else { v.broken = true; note(me, '先を越された'); api.log(state, 'narr', fill(TX.rivalMissed, vars(state, me)), '宿敵の誓い：果たせなくなった', { factions: [me.id], important: true }); }
    }
  }
  if (!me.masterAlive || me.retired) return;
  // 誓いの場面
  const oathReady = actIdx(state) >= 0 ? (actIdx(state) > 0 || actTurns(state) >= ACT_RULES.vowAfterTurns || state.turn >= V.oathDay) : state.turn >= V.oathDay; // 幕がある時は第一幕の終わりに
  if (!state.vowAsked && oathReady) { state.vowAsked = true; queueDecision(state, { kind: 'vowOath' }); return; }
  if (!live(v)) return;
  // 試練
  if (v.stage === 1 && !v.trialQueued) {
    const mode = trialMode(state, me);
    if (mode) {
      v.trialQueued = true;
      const d = { kind: 'vowTrial', mode };
      if (mode === 'prideBait') { const foes = state.factions.filter((x) => x !== me && x.alive && !x.hidden); if (!foes.length) { v.trialQueued = false; return; } d.target = state.rng.pick(foes).id; }
      queueDecision(state, d);
    }
  }
  // 岐路（残りわずか）
  if (v.stage === 2 && !v.crossQueued && (me.alive || !['servant', 'survive', 'pride'].includes(v.type)) /* 英霊が出てくる岐路は、英霊がいる時だけ（12-22） */ && !(v.type === 'rival' && v.settled) && state.factions.filter((f) => f.alive && !f.hidden).length <= V.crossAt) {
    v.crossQueued = true; queueDecision(state, { kind: 'vowCross' });
  }
}
/** 試練の場面の種類（まだ来ないなら null） */
function trialMode(state, me) {
  const v = me.vow; const late = state.turn >= V.trialDay || actIdx(state) >= 3; // 試練の幕に入ったら、きっかけが無くても試練の場面
  if (v.type === 'guard') return late ? 'guard' : null; // 縁者が狙われれば、それが試練（afterChoice）
  if (v.type === 'servant') {
    if (!me.alive) return null;
    if (me.sHp / me.sMaxHp < V.trialServantHp) return 'servantHurt';
    return late || V.trialBondTier.includes(bondTier(me.bond)) ? 'servantTalk' : null;
  }
  if (v.type === 'survive') {
    if (me.mHp / me.mMaxHp < V.trialMasterHp) return 'surviveHurt';
    return late ? 'surviveFear' : null;
  }
  if (v.type === 'rival') { const t = foeOf(state, v); return late && t?.alive && !t.hidden ? 'rivalChase' : null; } // 宿敵と出会えば、それが試練（afterChoice）
  if (v.type === 'truth') return late ? 'truthDig' : null; // 監督役への疑念も試練（afterChoice）
  if (v.type === 'pride') return state.turn >= V.prideDay || actIdx(state) >= 3 ? 'prideBait' : null; // 卑怯な決断・選択は、いつでも揺らぐ
  if (v.type === 'wish') return me.alive && (me.sHp / me.sMaxHp < V.trialServantHp || late) ? 'wishDoubt' : null; // 願いの衝突も試練（afterChoice）
  return null;
}

// ---------- 誓いの場面 ----------
/** 誓いの候補（点数の高い順）。[{ type, score, fit }] */
export function vowCandidates(state, me) {
  const way = wayOf(me.master); const S = V.score; const out = [];
  const tg = guardTarget(state, me);
  if (tg) out.push({ type: 'guard', score: S.guardHasTarget, target: tg });
  const wc = wishCompat(me.master.wishTags, me.servant.wishTags).kind;
  if (me.alive) out.push({ type: 'servant', score: (wc === 'conflict' ? S.servantConflict : S.servantCompat) + (bondTier(me.bond) === '協調' || V.trialBondTier.includes(bondTier(me.bond)) ? S.servantBond : 0) });
  out.push({ type: 'survive', score: 0 });
  const rv = rivalTarget(state, me);
  if (rv) out.push({ type: 'rival', score: S.rivalHasTarget, target: rv });
  const hint = (state.grail?.insight?.[me.id] || 0) > 0 || (state.overseer?.suspicion?.[me.id] || 0) > 0;
  out.push({ type: 'truth', score: hint ? S.truthHint : 0 });
  out.push({ type: 'pride', score: 0 });
  if (hasWish(me)) out.push({ type: 'wish', score: S.wishHas ?? 1 });
  for (const c of out) { c.fit = (V.fit[c.type]?.[way] || 0) > 0; if (c.fit) c.score += S.fit; }
  return out.sort((a, b) => b.score - a.score || V.order.indexOf(a.type) - V.order.indexOf(b.type));
}
registerChoice('vowOath', {
  build: (state, d, me) => {
    if (!me?.masterAlive || me.vow) return null;
    const cands = vowCandidates(state, me).slice(0, V.show);
    const options = cands.map((c) => { const vv = { Am: me.master.name, K: c.target?.name || '', R: c.target?.rel || '', mw: mwOf(me) }; return { key: c.type, label: fill(TX.oathOpt[c.type].label, vv), desc: fill(TX.oathOpt[c.type].desc, vv) + (c.fit ? TX.fitNote : '') }; });
    options.push({ key: 'none', label: TX.oathOpt.none.label, desc: TX.oathOpt.none.desc });
    return { title: TX.oathTitle, text: fill(TX.oath, { Am: me.master.name }), options };
  },
  resolve: (state, d, key, api) => {
    const me = meOf(state);
    me.vow = { type: key, stage: key === 'none' ? 0 : 1, shaken: 0, broken: false, at: state.phaseIndex, log: [] };
    if (key === 'guard') me.vow.target = guardTarget(state, me);
    if (key === 'rival') me.vow.target = rivalTarget(state, me);
    const vv = vars(state, me);
    api.log(state, 'narr', fill(TX.oathDone[key], vv), key === 'none' ? '誓いは立てない' : `誓い：${VOW_TYPES[key].name}`, { factions: [me.id], important: key !== 'none' });
    if (key === 'none' || !me.alive) return;
    const sit = `誓い・${VOW_TYPES[key].name}`;
    const line = reactLine(state, me, sit, VOW_LINES);
    if (line) api.log(state, 'speech', `{{S:${me.id}}}：${line}`, '台詞ソース: 汎用(誓い)', { factions: [me.id] });
    else api.say(state, me, sit, {}, {});
    if (key === 'servant') api.bondChange(state, me, V.oathBond, '願いを叶えると誓ってくれた', api);
  },
});

// ---------- 試練 ----------
const TRIAL_KEY = { guard: 'guard', servantHurt: 'servantHurt', servantTalk: 'servantTalk', surviveHurt: 'surviveHurt', surviveFear: 'surviveFear', rivalChase: 'rivalChase', truthDig: 'truthDig', prideBait: 'prideBait', wishDoubt: 'wishDoubt' };
const fOf = (state, id) => state.factions.find((x) => x.id === id);
registerChoice('vowTrial', {
  build: (state, d, me) => {
    const v = me?.vow; if (!me?.masterAlive || !live(v) || v.stage !== 1) return null;
    if (v.type === 'guard' && !targetSafe(state, me, v.target)) return null;
    if (d.mode.startsWith('servant') && !me.alive) return null;
    const rt = foeOf(state, v); const bt = d.target && fOf(state, d.target);
    if (d.mode === 'rivalChase' && (!rt?.alive || rt.hidden)) return null;
    if (d.mode === 'prideBait' && (!bt?.alive || !me.alive)) return null;
    const T = TX.trial[TRIAL_KEY[d.mode]];
    const vv = { ...vars(state, me), pct: pct(d.mode === 'servantHurt' ? V.restServant : d.mode === 'prideBait' ? V.prideStrike : V.restMaster), mul: W.press.mul,
      loc: rt ? state.map.byId[rt.location]?.name : '', T: bt ? `${bt.master.name}` : '' };
    const tx = d.mode === 'wishDoubt' && me.sHp / me.sMaxHp >= V.trialServantHp ? T.textLate : T.text;
    return { title: `${TX.trialTitle}――${VOW_TYPES[v.type].name}`, text: fill(tx, vv),
      options: Object.entries(T.opts).map(([key, o]) => ({ key, label: fill(o.label, vv), desc: fill(o.desc, vv) })) };
  },
  resolve: (state, d, key, api) => {
    const me = meOf(state); const T = TX.trial[TRIAL_KEY[d.mode]]; const fx = { factions: [me.id] };
    const rt = foeOf(state, me.vow); const bt = d.target && fOf(state, d.target);
    const vv = { ...vars(state, me), loc: rt ? state.map.byId[rt.location]?.name : '', T: bt ? bt.master.name : '' };
    const ok = ['stay', 'rest', 'listen', 'retreat', 'plan', 'chase', 'dig', 'spare'].includes(key) || (d.mode === 'wishDoubt' && key === 'keep');
    let det = '';
    if (key === 'rest') { const h = Math.round(me.sMaxHp * V.restServant); me.sHp = Math.min(me.sMaxHp, me.sHp + h); det = `霊基+${h}`; }
    if (key === 'retreat') { const h = Math.round(me.mMaxHp * V.restMaster); me.mHp = Math.min(me.mMaxHp, me.mHp + h); det = `生命+${h}`; }
    if (key === 'press') { me.wayPress = state.phaseIndex + W.press.phases; det = `この戦いは攻撃×${W.press.mul}`; }
    if (key === 'listen') api.bondChange(state, me, V.listenBond, '悔いを最後まで聞いてくれた', api);
    if (key === 'brush') api.bondChange(state, me, V.brushBond, '話を遮られた', api);
    if (key === 'chase' && rt) { state.playerDest = rt.location; det = '移動先の指定'; }
    if (key === 'strike' && bt?.alive) { const h = Math.min(bt.sHp - 1, Math.round(bt.sMaxHp * V.prideStrike)); if (h > 0) bt.sHp -= h; det = `${bt.master.name}の英霊の霊基−${Math.max(0, h)}`; }
    if (key === 'dig') grailInsight(state, me, V.truthInsight, api, '誓い：真実を追う');
    api.log(state, 'narr', fill(T.done[key], vv), det, fx);
    pass(state, me, ok, api, `試練（${d.mode}）`);
  },
});

// ---------- 岐路 ----------
const crossKey = (v) => (v.type === 'guard' ? (v.target?.kind === 'kin' ? 'guardKin' : 'guardComp') : v.type);
const CROSS_OK = ['protect', 'give', 'stayBack', 'duel', 'see', 'declare', 'still'];
registerChoice('vowCross', {
  build: (state, d, me) => {
    const v = me?.vow; if (!me?.masterAlive || !live(v) || v.stage !== 2) return null;
    if (v.type === 'guard' && !targetSafe(state, me, v.target)) return null;
    if (v.type === 'rival' && !foeOf(state, v)?.alive) return null;
    const T = TX.cross[crossKey(v)]; const vv = { ...vars(state, me), mul: W.press.mul, duel: DECISION.duelMorale };
    return { title: `${TX.crossTitle}――${VOW_TYPES[v.type].name}`, text: fill(T.text, vv),
      options: Object.entries(T.opts).map(([key, o]) => ({ key, label: fill(o.label, vv), desc: fill(o.desc, vv) })) };
  },
  resolve: (state, d, key, api) => {
    const me = meOf(state); const v = me.vow; const T = TX.cross[crossKey(v)]; const vv = vars(state, me); const fx = { factions: [me.id] };
    const ok = CROSS_OK.includes(key);
    let det = '';
    if (key === 'protect' && v.target?.kind === 'kin') { const k = kinOf(state, v.target); if (k?.status === '平穏') { k.status = '疎開'; k.threat = null; det = `${k.name}は疎開した`; } }
    if (key === 'give') { me.promisedWish = true; api.bondChange(state, me, V.giveBond, '願いを譲ると改めて約束した', api); }
    if (key === 'front' || key === 'trap') { me.wayPress = state.phaseIndex + V.pressPhases; det = `しばらく攻撃×${W.press.mul}`; }
    if (key === 'duel') { const t = foeOf(state, v); if (t?.alive) { state.duelTarget = t.id; det = `決戦の相手：${t.master.name}（攻撃×${DECISION.duelMorale}）`; } }
    if (key === 'see') grailInsight(state, me, 99, api, '誓い：聖杯の正体を確かめた');
    if (key === 'declare') api.bondChange(state, me, V.prideBond, '名乗りを上げて正面から挑む', api);
    api.log(state, 'narr', fill(T.done[key], vv), det, fx);
    pass(state, me, ok, api, '岐路');
  },
});

// ---------- 既存の場面を試練として数える ----------
const prevAfter = CHOICE_HOOKS.afterChoice;
CHOICE_HOOKS.afterChoice = (state, d, key, label, api) => {
  prevAfter?.(state, d, key, label, api);
  const me = meOf(state); const v = me?.vow;
  if (!live(v)) return;
  const k = String(key).split(':')[0];
  if (v.type === 'pride' && !String(d.kind).startsWith('vow')) dishonor(state, me, `ch:${d.kind}:${k}`, api);
  if (!live(v) || v.stage !== 1) return;
  if (v.type === 'rival' && ((d.kind === 'encounter' && (d.foes || []).includes(v.target?.id)) || (d.kind === 'rival' && d.target === v.target?.id))) {
    const tid = String(key).split(':')[1];
    const ok = ['fight', 'ambush', 'master', 'tend.press', 'duel'].includes(k) && (d.kind === 'rival' || tid === v.target.id);
    const ng = ['avoid', 'tend.slip'].includes(k);
    if (ok || ng) { api.log(state, 'narr', fill(ok ? TX.trial.rivalMeet.pass : TX.trial.rivalMeet.fail, vars(state, me)), '', { factions: [me.id] }); v.trialQueued = true; pass(state, me, ok, api, '試練（宿敵と出会った）'); }
  }
  if (v.type === 'truth' && d.kind === 'overseerSuspicion') {
    const ok = k !== 'silent';
    api.log(state, 'narr', fill(ok ? TX.trial.truthSuspect.pass : TX.trial.truthSuspect.fail, vars(state, me)), '', { factions: [me.id] });
    v.trialQueued = true; pass(state, me, ok, api, '試練（監督役への疑念）');
  }
  if (v.type === 'guard' && d.kind === 'kinThreat' && d.target === v.target?.id) {
    const ok = k !== 'ignore';
    api.log(state, 'narr', fill(ok ? TX.trial.guardThreat.pass : TX.trial.guardThreat.fail, vars(state, me)), '', { factions: [me.id] });
    v.trialQueued = true; pass(state, me, ok, api, '試練（縁者が狙われた）');
  }
  if (v.type === 'servant' && d.kind === 'wishConflict' && k !== 'hold') {
    const ok = k === 'yield' || k === 'tend.both';
    api.log(state, 'narr', fill(ok ? TX.trial.servantWish.pass : TX.trial.servantWish.fail, vars(state, me)), '', { factions: [me.id] });
    v.trialQueued = true; pass(state, me, ok, api, '試練（願いの衝突）');
  }
  if (v.type === 'wish' && d.kind === 'wishConflict' && k !== 'hold') {
    const ok = k !== 'yield'; // 英霊の願いに譲った時だけ揺らぐ
    api.log(state, 'narr', fill(ok ? TX.trial.wishClash.pass : TX.trial.wishClash.fail, vars(state, me)), '', { factions: [me.id] });
    v.trialQueued = true; pass(state, me, ok, api, '試練（願いの衝突）');
  }
};

// ---------- 誇り：卑怯な行動で揺らぐ ----------
function dishonor(state, me, actKey, api) {
  const v = me.vow; if (!live(v) || v.type !== 'pride') return;
  if (!((WAY_ACTS[actKey]?.fit?.正々堂々 || 0) < 0)) return;
  note(me, `卑怯な手：${actKey.replace(/^(ch|dec):/, '')}`);
  api.log(state, 'narr', fill(TX.trial.prideBreak, vars(state, me)), '', { factions: [me.id] });
  shake(state, me, api);
}
/** 自動の方針：この決断は誓いに背くか（誇りの誓いで、卑怯な決断） */
export function vowForbids(state, key) {
  const v = meOf(state)?.vow;
  return !!(live(v) && v.type === 'pride' && (WAY_ACTS[`dec:${key}`]?.fit?.正々堂々 || 0) < 0);
}
const prevDec = DEC_HOOKS.afterDecision;
DEC_HOOKS.afterDecision = (state, f, key, api) => {
  prevDec?.(state, f, key, api);
  if (f?.id === state.playerId) dishonor(state, f, `dec:${key}`, api);
};

// ---------- 結末 ----------
/** 誓いは果たされたか（最後の判定） */
export function vowFulfilled(state, me) {
  const v = me?.vow; if (!live(v)) return false;
  if (v.type === 'guard') return targetSafe(state, me, v.target);
  if (v.type === 'servant') {
    const won = state.winner === me.id && (state.grailResult === 'incarnate' || (state.grailResult === 'wish' && me.promisedWish));
    return won || bondTier(me.bond) === V.fulfillBond;
  }
  if (v.type === 'survive') return !!me.masterAlive;
  if (v.type === 'rival') return !!v.avenged;
  if (v.type === 'truth') return !!(me.masterAlive && state.grail?.known?.[me.id]);
  if (v.type === 'pride') return v.stage >= 2;
  if (v.type === 'wish') return v.stage >= 2 && (state.winner !== me.id || (state.grailResult === 'wish' && (!me.promisedWish || !!state.wishBoth))); // 勝った時は、聖杯を自分の願いに使えば
  return false;
}
/** マスターの結末の後（drama.js masterEnding から） */
export function vowEnding(state, me, api) {
  const v = me?.vow; if (!v || v.type === 'none') return;
  const vv = vars(state, me); const fx = { factions: [me.id] };
  if (!vowFulfilled(state, me)) {
    api.log(state, 'ending', `【${TX.end.failed.title}】 ${fill(TX.end.failed[v.type], vv)}`, `誓い「${VOW_TYPES[v.type].name}」：${v.broken ? '破れた' : '果たせなかった'}`, fx);
    return;
  }
  v.stage = 4;
  const won = state.winner === me.id;
  const E = TX.end[v.type];
  const text = !me.masterAlive && E.dead ? E.dead : won ? E.win : E.lose;
  const grail = state.grail?.contaminated ? TX.end.grailDirty : TX.end.grailClean;
  api.log(state, 'ending', `【${won ? TX.end.title.win : TX.end.title.lose}――${VOW_TYPES[v.type].name}】 ${fill(text, { ...vv, grail })}${v.shaken ? ` ${TX.end.shakenNote}` : ''}`, `誓い「${VOW_TYPES[v.type].name}」を果たした（${won ? '勝利' : '敗北'}・揺らいだ回数${v.shaken || 0}）`, fx);
  // 誓いを果たした主に、英霊がひとこと（英霊がまだそばにいる時）
  if (me.alive && me.masterAlive) {
    const line = reactLine(state, me, '誓い・成就', VOW_LINES);
    if (line) api.log(state, 'speech', `{{S:${me.id}}}：${line}`, '台詞ソース: 汎用(誓いの成就)', fx);
    else api.say(state, me, '誓い・成就', {}, {});
  }
}

// ---------- 最高潮の回収（climax.js から） ----------
/** この勝ち方に関わる誓い。{ type, K } か null。opt：{ foe, hard, ambushed }（ambushed＝こちらが奇襲した） */
export function vowRecall(state, me, opt = {}) {
  const v = me?.vow; if (!live(v) || !me.masterAlive) return null;
  const K = v.target?.name || '';
  if (v.type === 'rival') return v.target?.kind === 'foe' && v.target.id === opt.foe?.id ? { type: 'rival', K } : null;
  if (v.type === 'guard') return targetSafe(state, me, v.target) ? { type: 'guard', K } : null;
  if (v.type === 'servant') return { type: 'servant', K };
  if (v.type === 'survive') return opt.hard ? { type: 'survive', K } : null;
  if (v.type === 'truth') return !state.grail?.known?.[me.id] ? { type: 'truth', K } : null;
  if (v.type === 'pride') return !v.shaken && !opt.ambushed ? { type: 'pride', K } : null;
  return null;
}

// ---------- 表示 ----------
/** 情報タブの「陣営」・手帳の言葉（誓いが無ければ null） */
export function vowLabel(state, me) {
  const v = me?.vow; if (!v) return null;
  if (v.type === 'none') return { head: '誓いは立てていない', sub: '' };
  const name = VOW_TYPES[v.type].name; const short = fill(VOW_TYPES[v.type].short, vars(state, me));
  const now = v.broken ? '誓いは破れた' : `${VOW_STAGES[v.stage]}${v.shaken ? '（一度、揺らいだ）' : ''}`;
  return { head: `${name} ― ${now}`, sub: `「${short}」 誓う → 試練 → 岐路 → 成就` };
}
/** デバッグ表示用 */
export function vowDebug(state) {
  const me = meOf(state); if (!me) return null;
  return { vow: me.vow || null, asked: !!state.vowAsked, cands: me.masterAlive ? vowCandidates(state, me) : [], fulfilled: me.vow ? vowFulfilled(state, me) : null, trialNext: me.vow && live(me.vow) && me.vow.stage === 1 ? trialMode(state, me) : null, req: V };
}
export { VOW_TYPES, VOW_STAGES };
