// =============================================================
// wish.js — 願いの衝突（P5-1 ①：主人公側）
//   ・わだかまり me.wish.rift（0〜100）：願いの相性（bond.js wishCompat）・戦況（英霊の深手・聖杯が近い）でたまり、
//     絆が深いと自然にほどける。約束の種類（英霊の願い／説得／押し切る／令呪／両方）で、その後のたまり方が変わる
//   ・兆し（英霊のひとこと）→ 衝突（既存の「願いの衝突」の場面を広げる）→ 決裂寸前（wishBreak）→ 決裂
//   ・衝突の場面：説得する／歩み寄る（=傾向の選択肢 tend.both を、誰でも選べるように）／英霊の願いを優先／押し通す／距離を置く
//   ・聖杯の前で：約束に合わせて注意書き。「両方を叶える」約束なら、その選択肢が増える
//   ・結末：約束と、聖杯をどう使ったかで「願いの行方」
//   ・わだかまりが高いと戦いの連携が乱れる（drama.js combatMul から riftMul）
//   数値は rules.js の WISH_RIFT、文は data/wish.js。既存の wishConflict（choices.js）は作り替えず、フックで広げる。
//   engine.js / drama.js は import しない（循環を避ける）。ログは api で受け取る。
// =============================================================
import { WISH_RIFT as R, CONTRACT_TALK, WAY } from '../data/rules.js';
import { WISH_TEXT as TX, WISH_LINES } from '../data/wish.js';
import { GENERIC_DIALOGUE } from '../data/templates.js';
import { registerChoice, queueDecision, CHOICE_HOOKS } from './choices.js';
import { bondTier, wishCompat, BOND_HOOKS } from './bond.js';
import { hasArcana } from './arcana.js';
import { wayOf, wayAffinity, reactLine } from './way.js'; // way.js・vow.js が先にフックを登録する
import './vow.js';
import { secondOf } from './dialogue.js';
import { actIdx, actTurns } from './act.js'; // 物語の背骨（S1）
import { ACT_RULES } from '../data/act.js';

const fill = (t, v) => String(t).replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m));
const meOf = (state) => state.factions.find((f) => f.id === state.playerId);
const r1 = (v) => Math.round(v * 10) / 10;
const clampR = (v) => Math.max(0, Math.min(R.max, r1(v)));
Object.assign(GENERIC_DIALOGUE, WISH_LINES); // 汎用の台詞に足す（英霊の固有の台詞が優先）

/** 英霊は聖杯に願いを持つか */
const hasWish = (sv) => (sv.wishTags || []).length > 0 && !(sv.wishTags || []).every((t) => t === '願いなし');
/** 主人公は英霊の願いを知っているか */
const known = (me) => !!(me.selfKnown || me.wishKnown) && !(me.servant.mask && Object.keys(me.servant.mask).length && !me.voiceFound);
const compatOf = (me) => wishCompat(me.master.wishTags, me.servant.wishTags).kind;
function ws(me) { return (me.wish ||= { rift: 0, stage: 0, promise: null, distance: false, broken: false, why: {}, log: [] }); }
function note(me, what) { const w = ws(me); w.log.push(what); if (w.log.length > 8) w.log.shift(); }
const vars = (state, me) => ({ Am: me.master.name, '1st': me.servant.tone.firstPerson, '2nd': secondOf(me.servant, state.rng), mw: me.master.wish ? `「${me.master.wish}」` : '自分の願い', sw: me.servant.wish ? `「${me.servant.wish}」` : '自分の願い' });

/** 英霊の台詞（固有 → 汎用 → 言葉を話さない英霊は仕草） */
function line(state, me, sit, api) {
  if (!me.alive || me.split) return;
  const t = reactLine(state, me, sit, WISH_LINES);
  if (t) api.log(state, 'speech', `{{S:${me.id}}}：${t}`, '台詞ソース: 汎用(願い)', { factions: [me.id] });
  else api.say(state, me, sit, {}, {});
}

// ---------- わだかまりのたまり方 ----------
/** 聖杯の性質（0 愚者＝不完全／15 悪魔＝汚染）による増え方 */
function grailParts(state, f, parts) {
  const g = state.grail || {}; const G = R.grail; const knows = !!g.known?.[f.id];
  if (g.incomplete) { if (knows) parts['叶う願いは一つだけ'] = G.foolKnown; else parts.不完全な聖杯 = G.fool; }
  if (hasArcana(state, 'devil')) parts.令呪の黒い疼き = G.devil;
  if (g.contaminated && knows) parts.聖杯の汚染 = G.dirtyKnown;
}
/** この時間帯のわだかまりの増減（内訳つき） */
export function riftDelta(state, me) {
  const w = ws(me); const parts = {};
  if (!hasWish(me.servant)) return { d: 0, parts };
  const base = R.gain[compatOf(me)] || 0; if (base) parts.願いの相性 = base;
  if (me.sHp / me.sMaxHp < R.hurtAt) parts.英霊の深手 = R.hurt;
  if (state.factions.filter((f) => f.alive && !f.hidden).length <= R.lateAt) parts.聖杯が近い = R.late;
  grailParts(state, me, parts);
  let up = Object.values(parts).reduce((s, v) => s + v, 0);
  if (w.promise) { const m = R.promiseMul[w.promise] ?? 1; up *= m; if (m !== 1) parts[`約束×${m}`] = 0; }
  if (w.distance) { parts.距離を置いた = R.distance; up += R.distance; }
  const calm = R.calm[bondTier(me.bond)] || 0; if (calm) parts.絆 = calm;
  return { d: r1(up + calm), parts };
}

/** 時間帯の終わり（engine から。誓いの後）：すべての陣営 */
export function wishPhase(state, api) {
  if (state.over) return;
  const me = meOf(state);
  state.decFlags ||= {};
  if (me) state.decFlags[`wish_${me.servant.id}`] = true; // 既存の「願いの衝突」の呼び出し（choices.js scanDecisions）は、ここが代わりに出す
  for (const f of state.factions) tick(state, f, api, f === me);
}
function tick(state, f, api, isMe) {
  if (!f.alive || !f.masterAlive || f.retired || f.hidden) return;
  const w = ws(f);
  if (w.sid !== f.servant.id) { f.wish = null; ws(f).sid = f.servant.id; return; } // 再契約したら、わだかまりは新しい英霊と始め直す
  const { d, parts } = riftDelta(state, f);
  const before = w.rift;
  w.rift = clampR(w.rift + d);
  for (const [k, v] of Object.entries(parts)) if (v) w.why[k] = r1((w.why[k] || 0) + v * (k === '絆' || k === '距離を置いた' ? 1 : (R.promiseMul[w.promise] ?? 1)));
  // 聖杯の真実を知った瞬間（不完全・汚染）
  const g = state.grail || {};
  if (hasWish(f.servant) && g.known?.[f.id] && (g.incomplete || g.contaminated) && !w.grailSeen) {
    w.grailSeen = true; w.rift = clampR(w.rift + R.grail.jump); note(f, '聖杯の真実を知った');
    if (isMe) api.log(state, 'narr', fill(g.incomplete ? TX.grailOne : TX.grailDirty, vars(state, f)), `わだかまり+${R.grail.jump}（聖杯の性質）`, { factions: [f.id] });
  }
  if (w.broken) { sealBound(state, f, api, isMe); return; }
  // 兆し
  if (w.stage === 0 && w.rift >= R.signAt && before < R.signAt) { w.stage = 1; note(f, '兆し'); if (isMe) line(state, f, '願い・兆し', api); return; }
  // 試練の幕で、まだ衝突が来ていなければ起こす（物語の背骨 S1。英霊に願いがあり、相性が衝突か、わだかまりの兆しがある時だけ）
  if (isMe && actIdx(state) === 3 && actTurns(state) >= ACT_RULES.wishAfterTurns && w.stage <= 1 && !w.clashQueued && hasWish(f.servant) && (compatOf(f) === 'conflict' || w.stage >= 1)) {
    if (!known(f)) { f.wishKnown = true; note(f, '英霊が願いを打ち明けた'); }
    w.clashQueued = true; queueDecision(state, { kind: 'wishConflict' }); return;
  }
  // 衝突（主人公は英霊の願いを知っている時。NPCは流儀で選ぶ）
  if (w.stage <= 1 && w.rift >= R.clashAt && !w.clashQueued && (!isMe || known(f))) {
    w.clashQueued = true;
    if (isMe) queueDecision(state, { kind: 'wishConflict' });
    else { const k = R.npcClash[wayOf(f.master)] || 'persuade'; clash(state, f, k === 'meet' ? 'tend.both' : k, api, true); }
    return;
  }
  // 決裂寸前
  if (w.stage === 2 && w.rift >= R.breakAt && !w.breakQueued) {
    w.breakQueued = true;
    if (isMe) { line(state, f, '願い・決裂寸前', api); queueDecision(state, { kind: 'wishBreak' }); }
    else { let k = R.npcBreak[wayOf(f.master)] || 'persuade'; if (k === 'seal' && !(f.seals > 0)) k = 'leave'; breakChoice(state, f, k, api, true); }
    return;
  }
  // 決裂
  if (w.stage >= 3 && w.rift >= R.max) rupture(state, f, api, isMe);
}
function rupture(state, me, api, isMe = me.id === state.playerId) {
  const w = ws(me); if (w.broken) return;
  w.broken = true; note(me, '決裂');
  api.log(state, 'narr', fill(isMe ? TX.rupture : TX.npc.rupture, vars(state, me)), `願いの決裂：以後、攻撃×${R.mul.broken}・不服従+${R.disobey.broken}・令呪が尽きると去ることがある`, { factions: [me.id], important: isMe });
  api.bondChange(state, me, R.breakBond, '願いが決裂した', api);
}
/** 決裂の後：令呪がある限り、英霊は離れない。令呪が尽きると、主を見限って去ることがある */
function sealBound(state, f, api, isMe) {
  const w = ws(f);
  if (f.seals > 0 || f.servant.class === 'ルーラー') return; // ルーラーは私欲で主を切り捨てない（令呪がなくても去らない）
  if (isMe && !w.warned) { w.warned = true; api.log(state, 'narr', fill(TX.sealGone, vars(state, f)), `令呪が尽きた：毎時間帯${Math.round(R.defect * 100)}%で英霊が去る`, { factions: [f.id], important: true }); return; }
  if (state.phaseIndex < (f.obeyUntil ?? -1) || !state.rng.chance(R.defect)) return;
  note(f, '英霊が去った');
  api.log(state, 'climax', fill(isMe ? TX.defect : TX.npc.defect, vars(state, f)), '願いの決裂：令呪の尽きた主を、英霊が見限った', { factions: [f.id], important: isMe });
  f.alive = false; f.defected = true;
  if (!f.tags.includes('英霊の離反')) f.tags.push('英霊の離反');
  state.map.areas.forEach((a) => { if (a.owner === f.id) a.owner = null; });
  api.becomeLone(state, f);
}

/** 不服従の確率に足す（social.js policyTaste から。令呪で従わせている間は呼ばれない） */
export function riftDisobey(f) {
  const w = f?.wish; if (!w) return 0;
  return w.broken ? R.disobey.broken : w.rift >= R.mul.at ? R.disobey.rift : 0;
}
BOND_HOOKS.disobeyAdd = riftDisobey;

/** 戦いの連携（drama.js combatMul から） */
export function riftMul(f) {
  const w = f?.wish; if (!w || !f.masterAlive) return 1;
  return w.broken ? R.mul.broken : w.rift >= R.mul.at ? R.mul.rift : 1;
}

/** 説得の成功率 */
export function persuadeOdds(me, harder = false) {
  const aff = wayAffinity(me.servant, wayOf(me.master));
  const p = (R.persuade[bondTier(me.bond)] ?? 0.2) + aff * R.persuadeAff + ((me.master.prof?.scheme ?? 3) - 3) * R.persuadeScheme - (harder ? R.breakHarder : 0);
  return Math.max(R.persuadeMin, Math.min(R.persuadeMax, Math.round(p * 100) / 100));
}
/** NPC陣営の出来事（主人公には「他陣営も表示」の時だけ見える） */
const npcLog = (state, f, k, api, det = '') => api.log(state, 'narr', fill(TX.npc[k], vars(state, f)), det, { factions: [f.id] });
function tryPersuade(state, me, harder, api, npc = false) {
  const w = ws(me); const p = persuadeOdds(me, harder); const fx = { factions: [me.id] }; const vv = vars(state, me);
  if (state.rng.chance(p)) {
    w.promise = 'persuaded'; w.rift = Math.min(w.rift, R.yieldTo + 10); note(me, '説得できた');
    if (npc) npcLog(state, me, 'persuadeOk', api, `説得：成功（${Math.round(p * 100)}%）`);
    else { api.log(state, 'narr', fill(TX.done.persuadeOk, vv), `説得：成功（${Math.round(p * 100)}%）`, fx); line(state, me, '願い・説得に応じる', api); }
    api.bondChange(state, me, R.persuadeOkBond, '言葉を尽くしてくれた', api);
  } else {
    w.rift = clampR(w.rift + R.persuadeFail); note(me, '説得できなかった');
    if (npc) npcLog(state, me, 'persuadeNg', api, `説得：失敗（${Math.round(p * 100)}%）`);
    else { api.log(state, 'narr', fill(TX.done.persuadeNg, vv), `説得：失敗（${Math.round(p * 100)}%）・わだかまり+${R.persuadeFail}`, fx); line(state, me, '願い・説得を拒む', api); }
    api.bondChange(state, me, R.persuadeFailBond, '願いを曲げろと迫られた', api);
  }
}
/** 衝突の場面の結果（主人公：選択の後。絆の増減の一部は choices.js・way.js がすでに済ませている／NPC：ここで全部） */
function clash(state, f, key, api, npc) {
  const w = ws(f); const vv = vars(state, f); const fx = { factions: [f.id] };
  w.stage = Math.max(w.stage, 2); w.clashQueued = true; w.distance = false;
  if (key === 'persuade') tryPersuade(state, f, false, api, npc);
  if (key === 'tend.both') { w.promise = 'both'; f.promisedBoth = true; w.rift = clampR(w.rift * R.meetMul); note(f, '歩み寄った'); if (npc) { npcLog(state, f, 'meet', api); api.bondChange(state, f, WAY.bothGain, '二人の願いを両方叶える道を探す', api); } else line(state, f, '願い・歩み寄り', api); }
  if (key === 'yield') { w.promise = 'servant'; f.promisedWish = true; w.rift = R.yieldTo; note(f, '英霊の願いを優先'); if (npc) { npcLog(state, f, 'yield', api); api.bondChange(state, f, 12, '英霊の願いを優先すると約束した', api); } else line(state, f, '願い・譲られる', api); }
  if (key === 'keep') { w.promise = 'pushed'; w.rift = clampR(w.rift + R.push); note(f, '押し通した'); if (npc) { npcLog(state, f, 'keep', api); api.bondChange(state, f, -6, '願いを譲らなかった', api); } } // 主人公：英霊は背を向けるだけ（talk.js wishKeep）
  if (key === 'hold') { w.distance = true; note(f, '距離を置いた'); api.log(state, 'narr', fill(TX.done.hold, vv), `以後、わだかまり+${R.distance}/時間帯`, fx); }
}
/** 決裂寸前の結果（主人公・NPC） */
function breakChoice(state, me, key, api, npc) {
  const w = ws(me); const vv = vars(state, me); const fx = { factions: [me.id] };
  const say = (k, det = '') => (npc ? npcLog(state, me, k, api, det) : api.log(state, 'narr', fill(TX.done[k], vv), det, fx));
  w.stage = 3; w.distance = false;
  if (key === 'persuade') tryPersuade(state, me, true, api, npc);
  if (key === 'meet') { w.promise = 'both'; me.promisedBoth = true; w.rift = clampR(w.rift * R.meetMul); note(me, '歩み寄った（決裂寸前）'); say('meet', `わだかまり×${R.meetMul}`); if (!npc) line(state, me, '願い・歩み寄り', api); api.bondChange(state, me, R.meetBond, '二人の願いを両方叶える道を探すと言った', api); }
  if (key === 'yield') { w.promise = 'servant'; me.promisedWish = true; w.rift = R.yieldTo; note(me, '譲った（決裂寸前）'); say(npc ? 'yield' : 'yieldBreak'); if (!npc) line(state, me, '願い・譲られる', api); api.bondChange(state, me, R.yieldBreakBond, '願いを譲ってくれた', api); }
  if (key === 'seal' && me.seals > 0) { me.seals--; api.sealMana(state, me); me.obeyUntil = Math.max(me.obeyUntil ?? -1, state.phaseIndex + CONTRACT_TALK.sealObeyPhases); w.promise = 'sealed'; w.rift = Math.min(w.rift, R.sealTo); note(me, '令呪で押し切った'); say('seal', '令呪−1・しばらく不服従なし'); api.bondChange(state, me, R.sealBond, '令呪で願いを押し切られた', api); }
  if (key === 'leave') { note(me, '突き放した'); say('leave'); api.bondChange(state, me, R.leaveBond, '願いを突き放された', api); w.rift = clampR(w.rift + R.push); if (w.rift >= R.max) rupture(state, me, api, !npc); }
}

// ---------- 衝突：既存の「願いの衝突」の場面を広げる ----------
const prevShape = CHOICE_HOOKS.shapeChoice;
CHOICE_HOOKS.shapeChoice = (state, built, d, me) => {
  prevShape?.(state, built, d, me);
  if (!me || me.id !== state.playerId) return;
  if (d.kind === 'wishConflict') {
    const vv = vars(state, me); const pct = Math.round(persuadeOdds(me) * 100);
    built.text = fill(compatOf(me) === 'conflict' ? TX.clashCompat : TX.clash, vv);
    const O = (k) => ({ label: fill(TX.opt[k].label, { ...vv, pct }), desc: fill(TX.opt[k].desc, { ...vv, pct }) });
    const both = built.options.find((o) => o.key === 'tend.both'); // 【良心的】の選択肢があれば、そのまま使う
    const get = (k) => ({ key: k, ...O(k) });
    built.options = [get('persuade'), both ? { ...both, desc: O('meet').desc } : { key: 'tend.both', ...O('meet') }, get('yield'), get('keep'), get('hold')];
  }
  if (d.kind === 'grailEnd') {
    const w = me.wish; const p = w?.promise;
    if (p && TX.grailNote[p]) for (const o of built.options) if (['wish', 'incarnate'].includes(o.key)) o.desc = `${o.desc ? `${o.desc} ` : ''}${TX.grailNote[p]}`;
    if (p === 'both' && me.alive) {
      if (state.grail?.incomplete) { for (const o of built.options) if (['wish', 'incarnate'].includes(o.key)) o.desc = `${o.desc} ${TX.grailNote.foolBoth}`; } // 0 愚者：叶う願いは一つだけ
      else built.options.splice(1, 0, { key: 'wish.both', label: TX.grailBoth.label, desc: TX.grailBoth.desc });
    }
  }
};

// ---------- 決裂寸前 ----------
registerChoice('wishBreak', {
  build: (state, d, me) => {
    const w = me?.wish; if (!me?.alive || !me.masterAlive || !w || w.broken || w.stage !== 2) return null;
    const vv = vars(state, me); const pct = Math.round(persuadeOdds(me, true) * 100);
    const O = (k) => ({ key: k, label: fill(TX.bopt[k].label, vv), desc: fill(TX.bopt[k].desc, { ...vv, pct }) });
    return { title: TX.breakTitle, text: fill(TX.break, vv), options: [O('persuade'), O('meet'), O('yield'), ...(me.seals > 0 ? [O('seal')] : []), O('leave')] };
  },
  resolve: (state, d, key, api) => breakChoice(state, meOf(state), key, api, false),
});

// ---------- 選んだ後（衝突の場面・聖杯の前で） ----------
const prevRewrite = CHOICE_HOOKS.rewriteChoice;
CHOICE_HOOKS.rewriteChoice = (state, d, key, api) => {
  if (d.kind === 'grailEnd' && key === 'wish.both') {
    const me = meOf(state); const g = state.grail;
    state.grailResult = 'wish'; state.wishBoth = true; me.promisedWish = true;
    api.log(state, 'ending', fill(g?.contaminated ? TX.grailBothDone.dirty : TX.grailBothDone.clean, vars(state, me)), `結末：二人の願いを両方叶えた（聖杯は${g?.contaminated ? '汚染されていた' : '正常だった'}）`, {});
    return null;
  }
  return prevRewrite ? prevRewrite(state, d, key, api) : false;
};
const prevAfter = CHOICE_HOOKS.afterChoice;
CHOICE_HOOKS.afterChoice = (state, d, key, label, api) => {
  prevAfter?.(state, d, key, label, api);
  if (d.kind !== 'wishConflict') return;
  const me = meOf(state); if (me) clash(state, me, key, api, false);
};

// ---------- 結末 ----------
/** マスターの結末の後（drama.js masterEnding から） */
export function wishEnding(state, me, api) {
  const w = me?.wish; if (!w || w.stage < 2 || me.retired) return;
  const g = state.grailResult; const won = state.winner === me.id && me.masterAlive;
  let k;
  if (w.broken) k = 'ruptured';
  else if (!won) k = ['信頼', '絆', '協調'].includes(bondTier(me.bond)) ? 'lostWarm' : 'lostCold';
  else if (g === 'destroy') k = 'shattered';
  else if (w.promise === 'servant') k = g === 'incarnate' || state.wishBoth ? 'keptServant' : 'brokeServant';
  else if (w.promise === 'both') k = state.wishBoth ? 'keptBoth' : 'missedBoth';
  else if (['persuaded', 'pushed', 'sealed'].includes(w.promise)) k = g === 'incarnate' ? 'turnedServant' : w.promise === 'persuaded' ? 'keptPersuaded' : 'keptPushed';
  else k = 'unspoken';
  api.log(state, 'ending', `【${TX.endTitle}】 ${fill(TX.end[k], vars(state, me))}`, `願いの衝突：${k}（約束：${w.promise || 'なし'}・わだかまり${w.rift}）`, { factions: [me.id] });
}

// ---------- 表示 ----------
/** 情報タブの「陣営」の言葉（主人公だけ） */
export function wishLabel(state, me) {
  if (!me?.alive) return null;
  if (!hasWish(me.servant)) return { head: TX.state.none, sub: '' };
  if (!known(me)) return { head: TX.state.unknown, sub: '' };
  const w = me.wish || { rift: 0 };
  const head = w.broken ? TX.state.broken : w.rift >= R.clashAt ? TX.state.clash : w.rift >= R.signAt ? TX.state.drift : TX.state.close;
  const sub = [w.promise ? TX.promise[w.promise] : w.distance ? TX.promise.distance : '', w.broken ? TX.boundNote[me.seals > 0 ? 'seals' : 'none'] : ''].filter(Boolean).join('／');
  return { head, sub };
}
/** デバッグ表示用 */
export function wishDebug(state) {
  const me = meOf(state); if (!me) return null;
  return { npcs: state.factions.filter((f) => f !== me && f.wish && f.servant).map((f) => ({ id: f.id, name: f.master.name, cls: f.servant.class, alive: f.alive, rift: f.wish.rift, stage: f.wish.stage, promise: f.wish.promise, broken: f.wish.broken, defected: !!f.defected, compat: compatOf(f) })), w: me.wish || null, compat: compatOf(me), known: known(me), hasWish: hasWish(me.servant), next: me.alive && me.masterAlive ? riftDelta(state, me) : null, odds: me.alive ? persuadeOdds(me) : null, mul: riftMul(me), req: R };
}
