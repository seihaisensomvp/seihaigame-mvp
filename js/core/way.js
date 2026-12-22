// =============================================================
// way.js — マスターの「流儀」と、決断の傾向（P4-1・2・6）
//   ・流儀（正々堂々／冷徹／良心／復讐／探究／生存）：願い・思考・性格・役割・内面（5因子）から決まる。
//     マスターの設定に「流儀:」があればそれが優先。
//   ・傾向：主人公の決断・選択をためる（積極的⇔慎重、冷徹⇔良心的）。傾向がはっきりすると、選択肢が増える。
//   ・流儀に沿った決断・選択で絆が上がり、英霊がその流儀を好めばさらに上がる。背くと、好む英霊は失望する。
//   ・流儀を貫いてきたマスターは、追い詰められた戦いで踏みとどまる（土壇場の補正）。
//   数値は rules.js の WAY、文と表は data/way.js。
//   engine.js / drama.js は import しない（循環を避ける）。ログは api で受け取る。
// =============================================================
import { WAY as W, DECISION, PACT, FACTION_REL, REACT, PRESSURE } from '../data/rules.js';
import { WAYS, WAY_ORDER, WAY_FROM, WAY_ACTS, TEND_LABELS, TEND_TEXT, WAY_REASON, WAY_TEXT, REACT_LINES, REACT_REPLY } from '../data/way.js';
import { GENERIC_DIALOGUE } from '../data/templates.js';
import { parseAlign, isProud, thinkingOf, createPact, frelAdd, pactOf, servantTaste } from './bond.js';
import { CHOICE_HOOKS } from './choices.js';
import { HOOKS as DEC_HOOKS } from './decisions.js';
import { labelFor } from './intel.js';
import { inferToneTags, freshLine, render, secondOf } from './dialogue.js';
import { bondTier } from './bond.js';
import { saidLately } from './scenes.js';

const fill = (t, v) => String(t).replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m));
const clamp = (v) => Math.max(-W.tendMax, Math.min(W.tendMax, v));
const meOf = (state) => state.factions.find((f) => f.id === state.playerId);
const addTo = (sc, tbl) => { for (const [k, v] of Object.entries(tbl || {})) sc[k] = (sc[k] || 0) + v; };

// ---------- 流儀 ----------
/** マスターの流儀の点数（説明つき） */
export function wayScores(master) {
  const sc = {}; const why = [];
  const add = (tbl, note) => { if (tbl && Object.keys(tbl).length) { addTo(sc, tbl); why.push(note); } };
  for (const w of master.wishTags || []) add(WAY_FROM.wish[w], `願い:${w}`);
  const th = thinkingOf(master).key; add(WAY_FROM.thinking[th], `思考:${th}`);
  add(WAY_FROM.personality[master.personality], `性格:${master.personality}`);
  for (const r of [master.role, master.sheet?.role].filter(Boolean)) add(WAY_FROM.role[r], `役割:${r}`);
  const b5 = master.sheet?.big5 || {};
  for (const [k, [hi, lo]] of Object.entries(WAY_FROM.big5)) {
    if ((b5[k] ?? 3) >= 4) add(hi, `${k}高`); else if ((b5[k] ?? 3) <= 2) add(lo, `${k}低`);
  }
  if (master.obsession === '強い' || master.sheet?.fate?.type === '執着') add(WAY_FROM.obsession, '執着');
  return { sc, why };
}
/** マスターの流儀（名前） */
export function wayOf(master) {
  if (!master) return '正々堂々';
  if (master.way && WAYS[master.way]) return master.way;
  const { sc } = wayScores(master);
  let best = WAY_ORDER[0]; let v = -1;
  for (const k of WAY_ORDER) if ((sc[k] || 0) > v) { best = k; v = sc[k] || 0; }
  return best;
}
/** 英霊はこの流儀をどう思うか（+1 好む／0／-1 嫌う） */
export function wayAffinity(sv, way) {
  const al = parseAlign(sv.alignment); const proud = isProud(sv); const wt = sv.wishTags || [];
  switch (way) {
    case '正々堂々': return proud || (al.law > 0 && al.good >= 0) ? 1 : al.good < 0 && al.law < 0 ? -1 : 0;
    case '冷徹': return al.good < 0 ? 1 : al.good > 0 && proud ? -1 : 0;
    case '良心': return al.good > 0 ? 1 : al.good < 0 ? -1 : 0;
    case '復讐': return wt.includes('復讐') || sv.class === 'バーサーカー' ? 1 : al.good > 0 && al.law > 0 ? -1 : 0;
    case '探究': return wt.includes('探究') || sv.class === 'キャスター' ? 1 : 0;
    case '生存': return wt.includes('生存') ? 1 : proud ? -1 : 0;
    default: return 0;
  }
}

// ---------- 傾向 ----------
const wayState = (f) => (f.way ||= { bold: 0, cold: 0, keep: 0, broke: 0, n: 0, log: [], lastBond: -99 });
/** 傾向の名前（はっきりしていなければ空） */
export function tendencyOf(f) {
  const w = f.way || {}; const out = [];
  if ((w.bold || 0) >= W.tendAt) out.push(TEND_LABELS.bold[1]); else if ((w.bold || 0) <= -W.tendAt) out.push(TEND_LABELS.bold[0]);
  if ((w.cold || 0) >= W.tendAt) out.push(TEND_LABELS.cold[1]); else if ((w.cold || 0) <= -W.tendAt) out.push(TEND_LABELS.cold[0]);
  return out;
}
const hasTend = (f, label) => tendencyOf(f).includes(label);
/** 流儀を貫いてきた度合い（0〜1。まだ少ないうちは控えめ） */
export const wayRatio = (f) => { const w = f.way || {}; return ((w.keep || 0) + 1) / ((w.keep || 0) + (w.broke || 0) + 2); };

/** 主人公の行動を記録する（決断・選択の直後） */
export function recordAct(state, f, key, label, api) {
  const A = WAY_ACTS[key]; if (!A || !f || f.id !== state.playerId) return;
  const w = wayState(f);
  w.bold = clamp(w.bold + (A.b || 0)); w.cold = clamp(w.cold + (A.c || 0)); w.n++;
  if (A.b) w.passive = Math.max(0, Math.min(PRESSURE.max, (w.passive || 0) + (A.b < 0 ? PRESSURE.actPassive : PRESSURE.actActive))); // 消極度（P4-4）
  const way = wayOf(f.master); const fit = A.fit?.[way] || 0;
  if (fit > 0) w.keep++; else if (fit < 0) w.broke++;
  w.log.push({ at: state.phaseIndex, act: label || key, b: A.b || 0, c: A.c || 0, fit });
  if (w.log.length > 12) w.log.shift();
  react(state, f, key, A, fit, api); // 決断の後の掛け合い（P4-3）
  // 流儀と英霊の反応（絆）
  if (!fit || !f.alive || !f.masterAlive || !api?.bondChange) return;
  const aff = wayAffinity(f.servant, way);
  if (fit > 0 && state.phaseIndex - w.lastBond >= W.bondGap) {
    w.lastBond = state.phaseIndex;
    api.bondChange(state, f, W.bondKeep + (aff > 0 ? W.bondLiked : 0), aff > 0 ? WAY_REASON.keepLiked : WAY_REASON.keep, api);
  } else if (fit < 0 && aff > 0) api.bondChange(state, f, W.bondBreakLiked, WAY_REASON.breakLiked, api);
}

/** 土壇場の補正（drama.js の fieldInfo から呼ぶ）。{ atk, def, note } か null */
export function wayClutch(state, f) {
  if (f.id !== state.playerId || !f.way || !f.masterAlive) return null;
  const C = W.clutch;
  if (f.way.keep < C.keep || wayRatio(f) < C.ratio) return null;
  const low = f.mHp / f.mMaxHp < C.masterHp || f.sHp / f.sMaxHp < C.servantHp;
  return low ? { atk: C.atk, def: C.def, note: WAY_TEXT.clutch } : null;
}
/** 【積極的】正面から押し切る：この戦いの攻撃 */
export const wayPress = (state, f) => (f.wayPress != null && state.phaseIndex <= f.wayPress ? W.press.mul : 1);
/** 【慎重】静かに離れる：回避の成功率の上乗せ */
export const waySlip = (state, f) => (f.waySlip === state.phaseIndex ? W.slip : 0);

// ---------- 決断の後の掛け合い（P4-3） ----------
Object.assign(GENERIC_DIALOGUE, REACT_LINES); // 汎用の台詞に「反応・<軸>・<賛否>」を足す（英霊の固有の台詞が優先）
/** 行動のいちばん強い軸（積極／慎重／冷徹／良心）。どちらも0なら null。冷徹の軸を先に見る */
export function reactAxis(A) {
  const b = A.b || 0; const c = A.c || 0;
  if (!b && !c) return null;
  if (Math.abs(c) >= Math.abs(b)) return c > 0 ? '冷徹' : '良心';
  return b > 0 ? '積極' : '慎重';
}
/** 英霊はこの軸の行動をどう思うか（賛／否／並） */
export function reactMood(sv, axis) {
  const al = parseAlign(sv.alignment); const proud = isProud(sv); const t = servantTaste(sv);
  const likes = (p) => t.like.includes(p); const hates = (p) => t.dislike.includes(p);
  switch (axis) {
    case '積極': return proud || likes('攻勢') ? '賛' : hates('攻勢') ? '否' : '並';
    case '慎重': return proud || likes('攻勢') ? '否' : likes('防衛') || likes('温存') || likes('偵察') ? '賛' : '並';
    case '冷徹': return al.good > 0 ? '否' : al.good < 0 ? '賛' : '並';
    case '良心': return al.good > 0 ? '賛' : al.good < 0 ? '否' : '並';
    default: return '並';
  }
}
/**
 * 汎用の反応の台詞を、くり返さないように選ぶ（固有の台詞がある英霊・言葉を話さない英霊は null → api.say に任せる）
 * 口調の合う台詞 → 口調の指定の無い台詞 の順に、まだ言っていないものから。絆の段階の条件が合わない台詞は使わない。
 * 丁寧な口調の英霊は、丁寧な台詞を言い尽くすまで、ほかの台詞を使わない（自動の言い換えが不自然になりやすい）
 */
export function reactLine(state, f, sit, table = REACT_LINES) {
  const sv = f.servant; const tone = inferToneTags(sv);
  if (sv.dialogueParts?.[sit]?.length || sv.dialogueParts?.共通?.[sit]?.length || tone.includes('狂気') || sv.genericLines === false) return null;
  const bond = bondTier(f.bond);
  const okBond = (x) => !x.when?.bond || [].concat(x.when.bond).includes(bond);
  const list = (table[sit] || []).filter(okBond);
  const toned = list.filter((x) => x.when?.tone && [].concat(x.when.tone).some((t) => tone.includes(t))).map((x) => x.t);
  const plain = list.filter((x) => !x.when?.tone).map((x) => x.t);
  const key = `${f.id}:${sv.id}:react`;
  const polite = tone.includes('丁寧') && toned.length; // 丁寧な英霊は、丁寧な台詞だけを（言い尽くしたら、いちばん前に言ったものから）
  const t = freshLine(state, key, toned, state.rng) || (polite ? freshLine(state, key, toned, state.rng, { always: true }) : freshLine(state, key, plain, state.rng, { always: true }));
  return t ? render(t, { '1st': sv.tone.firstPerson, '2nd': secondOf(sv, state.rng), end: state.rng.pick(sv.tone.endings) }) : null;
}
/** 重要な決断・選択の直後：英霊の一言 → マスターの受け止め方 */
function react(state, f, key, A, fit, api) {
  if (!api?.say || !f.alive || !f.masterAlive || f.split || f.retired) return;
  if (REACT.skip.some((k) => key.startsWith(k)) || /^ch:\w+:tend\.(bow|reason|both)$/.test(key)) return;
  const weight = Math.abs(A.b || 0) + Math.abs(A.c || 0);
  if (weight < REACT.minWeight && !(fit && weight >= 1)) return;
  const w = f.way; if (state.phaseIndex - (w.lastReact ?? -99) < REACT.gap) return;
  const axis = reactAxis(A); if (!axis) return;
  w.lastReact = state.phaseIndex;
  const mood = reactMood(f.servant, axis);
  const sit = `反応・${axis}・${mood}`;
  const line = reactLine(state, f, sit);
  const again = !!line && saidLately(state, `react:${line}`); // 言い尽くして同じ台詞に戻った時は、黙っている（受け止め方の行も、流儀に触れる時だけ残す）
  if (line && !again) api.log(state, 'speech', `{{S:${f.id}}}：${line}`, '台詞ソース: 汎用(反応)', { factions: [f.id], react: `${axis}・${mood}` });
  else if (!line) api.say(state, f, sit, {}, {}, { react: `${axis}・${mood}` }); // 固有の台詞・言葉を話さない英霊（仕草）は、ふつうの台詞の仕組みで
  // 流儀に沿う・背く時は、2回に1回「流儀」の言葉を入れた文に（流儀だと分かるように。2026-12-04 ユーザーの決定）
  let list = fit > 0 ? REACT_REPLY.keep : fit < 0 ? REACT_REPLY.break : REACT_REPLY.none[mood];
  if (fit) { w.fitN = (w.fitN || 0) + 1; if (w.fitN % 2 === 1) list = [fit > 0 ? REACT_REPLY.keepWay : REACT_REPLY.breakWay]; }
  const short = WAYS[wayOf(f.master)]?.short.replace(/（[^）]*）/g, '') || '';
  const reply = list?.length ? fill(state.rng.pick(list), { Am: f.master.name, short }) : null;
  if (reply && !(again && !fit) && !saidLately(state, `reply:${reply}`)) api.log(state, 'narr', reply, fit ? `流儀「${wayOf(f.master)}」に${fit > 0 ? '沿う' : '背く'}` : '', { factions: [f.id] });
}

// ---------- 傾向で増える選択肢 ----------
const opt = (k, v, key) => ({ key, label: fill(TEND_TEXT[k].label, v), desc: fill(TEND_TEXT[k].desc, v), way: true });
function extraOptions(state, d, me) {
  if (!me || me.id !== state.playerId) return [];
  const out = [];
  if (d.kind === 'encounter') {
    const fightOpt = (d.options || []).find((o) => /^fight:/.test(o.key));
    if (fightOpt && hasTend(me, '積極的')) {
      const t = state.factions.find((x) => x.id === fightOpt.key.split(':')[1]);
      if (t) out.push(opt('press', { T: labelFor(state, me.id, t), mul: W.press.mul }, `tend.press:${t.id}`));
    }
    if (hasTend(me, '慎重')) out.push(opt('slip', { pct: Math.round(W.slip * 100) }, 'tend.slip'));
  }
  if (d.kind === 'bondCrisis') {
    if (hasTend(me, '良心的')) out.push(opt('bow', { pct: Math.round(Math.min(0.95, DECISION.talkSuccess + W.bow) * 100) }, 'tend.bow'));
    if (hasTend(me, '冷徹')) out.push(opt('reason', {}, 'tend.reason'));
  }
  if (d.kind === 'wishConflict' && hasTend(me, '良心的')) out.push(opt('both', {}, 'tend.both'));
  if (d.kind === 'pactOffer') {
    if (hasTend(me, '冷徹')) out.push(opt('spy', {}, 'tend.spy'));
    if (hasTend(me, '慎重')) out.push(opt('short', { n: Math.max(1, (PACT.turns[d.type] || 3) - W.shortCut) }, 'tend.short'));
  }
  return out;
}

/** 傾向の選択肢を反映。文字列を返すと、その選択肢として通常の処理を続ける。null なら処理済み。false なら関係なし */
function resolveTend(state, d, key, api) {
  if (!String(key).startsWith('tend.')) return false;
  const me = meOf(state); const [k, tid] = key.slice(5).split(':');
  const V = { Am: me.master.name };
  const fx = { factions: [me.id] };
  switch (k) {
    case 'press':
      me.wayPress = state.phaseIndex + W.press.phases;
      api.log(state, 'narr', fill(state.phase === 'night' ? WAY_TEXT.press : WAY_TEXT.press.replace('夜気', 'あたりの空気'), V), `この戦いは攻撃×${W.press.mul}`, fx);
      return `fight:${tid}`;
    case 'slip':
      me.waySlip = state.phaseIndex;
      api.log(state, 'narr', WAY_TEXT.slipNote, `回避の成功率+${Math.round(W.slip * 100)}%`, fx);
      return 'avoid';
    case 'bow': {
      const p = Math.min(0.95, DECISION.talkSuccess + W.bow);
      if (state.rng.chance(p)) { api.log(state, 'narr', fill(WAY_TEXT.bowOk, V), '', fx); api.bondChange(state, me, W.bowGain, '非を認めて頭を下げた', api); }
      else { api.log(state, 'narr', fill(WAY_TEXT.bowNg, V), '', fx); api.bondChange(state, me, -2, '言葉が届かなかった', api); }
      return null;
    }
    case 'reason':
      me.obeyUntil = Math.max(me.obeyUntil ?? -1, state.phaseIndex + W.reasonObey);
      api.log(state, 'narr', fill(WAY_TEXT.reason, V), 'しばらく不服従なし', fx);
      api.bondChange(state, me, W.reasonGain, '利害を説いた', api);
      return null;
    case 'both':
      me.promisedBoth = true;
      api.log(state, 'narr', fill(WAY_TEXT.both, V), '', fx);
      api.bondChange(state, me, W.bothGain, '二人の願いを両方叶えると誓った', api);
      return null;
    case 'spy': {
      const a = state.factions.find((x) => x.id === d.from);
      api.log(state, 'narr', fill(WAY_TEXT.spy, V), '', fx);
      if (a) api.intelEvent(state, me, a, 'exchange', { amount: W.spyAmount });
      return 'accept';
    }
    case 'short': {
      const a = state.factions.find((x) => x.id === d.from);
      if (a?.alive && !pactOf(state, a, me)) {
        const n = Math.max(1, (PACT.turns[d.type] || 3) - W.shortCut);
        createPact(state, a, me, d.type, n, d.target || null); frelAdd(state, a, me, FACTION_REL.delta.truce);
        api.log(state, 'diplo', fill(WAY_TEXT.short, V), `${d.type}（${n}ターン）`, { factions: [a.id, me.id], pact: d.type });
      }
      return null;
    }
    default: return false;
  }
}

// ---------- フックに登録 ----------
CHOICE_HOOKS.extraOptions = extraOptions;
CHOICE_HOOKS.rewriteChoice = resolveTend;
CHOICE_HOOKS.afterChoice = (state, d, key, label, api) => {
  recordAct(state, meOf(state), `ch:${d.kind}:${String(key).split(':')[0]}`, label, api);
  if (d.kind === 'summonTalk') wayIntro(state, api); // 自分の英霊との最初の言葉の直後に、流儀を紹介する（2026-12-04 ユーザーの決定）
};
DEC_HOOKS.afterDecision = (state, f, key, api) => recordAct(state, f, `dec:${key}`, key, api);

/** ゲーム開始時：主人公の流儀を一度だけ地の文で紹介する */
export function wayIntro(state, api) {
  const me = meOf(state); if (!me || me.wayIntro) return;
  me.wayIntro = true;
  const k = wayOf(me.master); const W2 = WAYS[k];
  api.log(state, 'narr', fill(WAY_TEXT.intro, { Am: me.master.name, short: W2.short, text: W2.text }), `流儀：${k}`, { factions: [me.id], important: true });
}

/** デバッグ表示用（P4-6） */
export function wayDebug(state) {
  const me = meOf(state); if (!me) return null;
  const k = wayOf(me.master); const { sc, why } = wayScores(me.master);
  const w = me.way || { bold: 0, cold: 0, keep: 0, broke: 0, n: 0, log: [] };
  return { way: k, explicit: !!(me.master.way && WAYS[me.master.way]), scores: sc, why, aff: wayAffinity(me.servant, k), w, tend: tendencyOf(me), ratio: Math.round(wayRatio(me) * 100), clutch: wayClutch(state, me), clutchReq: W.clutch };
}
export { WAYS };
