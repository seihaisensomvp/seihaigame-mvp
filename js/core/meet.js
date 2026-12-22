// =============================================================
// meet.js — 遭遇を出来事に（Ver.0.50.0 S4-B。docs/S4B_DRAFT.md）
//   ・会うたびに話が1段進む：初めて／続けて2度目（前の続き・選択なし）／続けて3度目（決める）／再会
//   ・遭遇の選択肢は4つまで（「様子を見る」は無くす）。場面の文から始める
//   ・はい、でも…：話し合いを断られても、離れても、何かが動く
//   ・別れ：戦い以外で終わったら、NPCはしばらくその相手から離れる（同じ場所に居座らない）
//   engine.js は import しない（循環を避ける）。ログは setApi で受け取った api で書く。
// =============================================================
import { MEET as M, MEET_TEXT as T } from '../data/meet.js';
import { registerChoice, queueDecision, CHOICE_HOOKS } from './choices.js';
import { labelFor } from './intel.js';
import { pactOf, frelAdd, createPact } from './bond.js';
import { shortestPath } from './mapgen.js';
import { winOdds } from './guide.js';
import { PACT } from '../data/rules.js';
import { saidLately, pickUnused } from './scenes.js';
import { speechSay } from './persona.js';
import * as TS from './talkStage.js';
import './wish.js'; // way.js・vow.js・wish.js が先にフックを登録する（ここで重ねる）

TS.install(); // 話し合いの段階3の選択
let API = null;
export function setApi(api) { API = api; }

const meOf = (state) => state.factions.find((f) => f.id === state.playerId);
const S = (f) => `{{S:${f.id}}}`;
const fill = (t, v) => String(t).replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m));
const vars = (state, me, t, extra = {}) => ({ P: state.map.byId[me.location]?.name || '', B: t ? labelFor(state, me.id, t) : '', Bm: t?.master?.name || '', A: S(me), Am: me.master.name, ...extra });
const threat = (f) => f.sc?.power?.value || 0;
const disp = (state, me, t) => (CHOICE_HOOKS.disposition ? CHOICE_HOOKS.disposition(state, me, t) : '中立');
const half = (f) => (f.sHp / f.sMaxHp < 0.5 ? 1 : 0);
/** 状況が大きく変わったら数え直す：協定・霊基が半分を切った・真名 */
const sigOf = (state, me, t) => `${pactOf(state, me, t) ? 1 : 0}${half(me)}${half(t)}${state.intel[me.id]?.[t.id]?.revealed ? 1 : 0}`;
const recOf = (state, id) => ((state.meet ||= {})[id] ||= { last: -99, n: 0, mode: null, sig: null, seen: false });

/** 遭遇の前：段階を決める。戻り値 { stage, main } または { auto:true }（前の続きを流した） */
export function preEncounter(state, me, foes) {
  const main = [...foes].sort((x, y) => threat(y) - threat(x))[0];
  const stageOf = (t) => {
    const r = recOf(state, t.id); const sig = sigOf(state, me, t); const gap = state.phaseIndex - r.last;
    if (gap === 0) return r.stage || 'first';
    let stage;
    if (!r.seen) { stage = 'first'; r.n = 1; }
    else if (r.sig !== sig) { stage = 'reunion'; r.n = 1; r.mode = null; }
    else if (gap <= M.contGap && r.n > 0) { r.n += 1; stage = r.n >= 3 ? 'third' : 'second'; }
    else { stage = 'reunion'; r.n = 1; r.mode = null; }
    Object.assign(r, { last: state.phaseIndex, sig, seen: true, stage });
    return stage;
  };
  const stages = Object.fromEntries(foes.map((t) => [t.id, stageOf(t)]));
  const stage = stages[main.id];
  if (foes.length === 1 && main.masterAlive) {
    const r = recOf(state, main.id);
    if (API && TS.repay(state, API, me, main)) return { auto: true }; // 借りを返しに来た（話し合いの段階）
    if (API && (stage === 'third' || (stage === 'second' && r.mode === 'talk')) && TS.readyToDecide(state, main)) { TS.ask(state, me, main); return { stage, main, third: true }; } // 話し合いの段階3が重なったら、そちらが先（作者 12-22）
    if (stage === 'second' && T.cont[r.mode]) return continueMeet(state, me, main, r.mode);
    if (stage === 'third' && API) { queueDecision(state, { kind: 'meet3', target: main.id, at: state.phaseIndex }); return { stage, main, third: true }; }
  }
  return { stage: stage === 'second' || stage === 'third' ? 'reunion' : stage, main };
}

/** 続けて2度目：前に選んだことの続きを流す（選択なし） */
function continueMeet(state, me, t, mode) {
  API.log(state, 'narr', fill(T.cont[mode], vars(state, me, t)), `続けて2度目：前の「${mode}」の続き`, { factions: [me.id, t.id] });
  state.encOrder = { at: state.phaseIndex, mode, target: mode === 'avoid' ? null : t.id, again: true };
  if (mode === 'talk') frelAdd(state, me, t, M.talkAgain);
  toWar(state, me, mode);
  return { auto: true };
}

/** 自分から動くと決めたら、日常生活の途中でも聖杯戦争に切り替える（choices.js の遭遇と同じ） */
function toWar(state, me, mode) {
  CHOICE_HOOKS.afterEncounter?.(state, mode, API);
  if (['fight', 'ambush', 'master', 'talk', 'probe'].includes(mode) && me.activity === '日常') { me.activity = '戦争'; API.log(state, 'narr', `${me.master.name}は${me.master.dailyLife || '日常'}を抜け出した。`, '日常生活→聖杯戦争', { factions: [me.id] }); }
}

/** 再会の場面の文。同じ遭遇の間は、選択を作り直しても同じ文のまま */
function reunionText(state, t, dp, v) {
  const c = state._reunion;
  if (c && c.at === state.phaseIndex && c.id === t.id) return c.text;
  const { text } = pickUnused(state, 'reunion', T.reunion, T.reunionTired, { dp }, v);
  state._reunion = { at: state.phaseIndex, id: t.id, text }; return text;
}

// ---------- 遭遇の選択：場面の文と、4つまでの選択肢 ----------
const ORDER = {
  敵対: ['fight', 'ambush', 'master', 'leave'],
  中立: ['fight', 'talk', 'probe', 'leave'],
  友好: ['talk', 'probe', 'fight', 'leave'],
  はぐれ: ['fight', 'ambush', 'leave'],
};
const prevShape = CHOICE_HOOKS.shapeChoice;
CHOICE_HOOKS.shapeChoice = (state, built, d, me) => {
  prevShape?.(state, built, d, me);
  if (d.kind !== 'encounter' || !me || me.id !== state.playerId) return;
  const foes = (d.foes || []).map((id) => state.factions.find((f) => f.id === id)).filter((f) => f?.alive && f.location === me.location);
  if (!foes.length) return;
  const main = foes.find((f) => f.id === d.main) || [...foes].sort((x, y) => threat(y) - threat(x))[0];
  const dp = main.masterAlive ? disp(state, me, main) : 'はぐれ';
  const v = vars(state, me, main);
  const reunion = d.stage === 'reunion' && main.masterAlive;
  const others = foes.filter((f) => f !== main).map((f) => labelFor(state, me.id, f));
  built.title = fill(d.stage === 'reunion' && main.masterAlive ? T.title.再会 : dp === 'はぐれ' ? T.title.はぐれ : T.title.first, v);
  built.text = (main.masterAlive && TS.silentScene(state, me, main) || (reunion ? reunionText(state, main, dp, v) : fill(T.scene[dp], v))) + (others.length ? fill(T.others, { list: others.join('、') }) : '');
  built.options = built.options.filter((o) => o.key !== 'watch');
  // 主な相手は態度ごとの3つまで、ほかの相手は1つずつ、最後に「離れる」（相手が複数でも6つ前後に収める）
  const byMode = (m, t) => built.options.find((o) => String(o.key).split(':')[0] === m && String(o.key).endsWith(`:${t.id}`));
  const skills = built.options.filter((o) => String(o.key).startsWith('skill:'));
  const weak = Math.min(...foes.map((t) => winOdds(me, t))) < M.weakOdds;
  const pick = [];
  for (const t of [main, ...foes.filter((f) => f !== main)]) {
    const modes = ORDER[t.masterAlive ? disp(state, me, t) : 'はぐれ'].filter((m) => m !== 'leave');
    for (const m of t === main ? modes : modes.slice(0, 1)) { const o = byMode(m, t); if (o) pick.push(o); }
  }
  if (weak && skills.length) pick.push(skills[0]); else { const a = built.options.find((o) => o.key === 'avoid'); if (a) pick.push(a); }
  const tend = built.options.filter((o) => String(o.key).startsWith('tend.')); // 決断の傾向で増える選択肢（あなたらしい動き）は残す
  built.options = [...pick, ...tend];
};

// ---------- 続けて3度目：決める場面 ----------
registerChoice('meet3', {
  build: (state, d, me) => {
    const t = state.factions.find((f) => f.id === d.target);
    if (!me?.alive || !me.masterAlive || !t?.alive || t.location !== me.location || pactOf(state, me, t)) return null;
    const v = vars(state, me, t);
    const O = (k) => ({ key: k, label: T.opt[k].label, desc: T.opt[k].desc });
    const canAlly = t.masterAlive && disp(state, me, t) !== '敵対';
    return { title: fill(T.title.third, v), text: fill(T.third, v), options: [O('settle'), ...(canAlly ? [O('ally')] : []), O('leave')] };
  },
  resolve: (state, d, key, api) => {
    const me = meOf(state); const t = state.factions.find((f) => f.id === d.target);
    const r = recOf(state, d.target); r.n = 0; r.mode = null;
    if (!me || !t?.alive) return;
    const v = vars(state, me, t); const fx = { factions: [me.id, t.id] };
    if (key === 'settle') {
      api.log(state, 'narr', fill(T.settled, v), '三度目：決着をつける（先手・宿敵）', fx);
      state.encOrder = { at: d.at ?? state.phaseIndex, mode: 'ambush', target: t.id };
      frelAdd(state, me, t, -4); r.bond = '宿敵';
      toWar(state, me, 'ambush');
    }
    if (key === 'ally') {
      const ev = api.evaluatePact(state, t, me, '休戦');
      const ok = ev.value + M.allyBonus >= PACT.threshold.休戦 - PACT.acceptMargin;
      if (ok) { createPact(state, t, me, '休戦', PACT.turns.休戦); frelAdd(state, t, me, 4); api.log(state, 'diplo', fill(T.allyOk, v), `三度目：休戦が成立（相手の評価${ev.value}+${M.allyBonus}）`, { ...fx, pact: '休戦' }); r.bond = '休戦'; }
      else { api.log(state, 'narr', fill(T.allyNg, v), `三度目：休戦を断られた（相手の評価${ev.value}+${M.allyBonus}）→ 戦い`, fx); state.encOrder = { at: d.at ?? state.phaseIndex, mode: 'fight', target: t.id }; r.bond = '宿敵'; toWar(state, me, 'fight'); }
    }
    if (key === 'leave') {
      const to = farArea(state, me, t);
      if (to) { me.location = to; if (!me.visited.includes(to)) me.visited.push(to); }
      api.log(state, 'narr', fill(T.left, { ...v, to: state.map.byId[me.location].name }), `三度目：この場所を捨てる（${M.leaveSlots}時間帯、相手はこちらを避ける）`, fx);
      (t.parted ||= {})[me.id] = state.phaseIndex + M.leaveSlots; r.bond = '遠ざかる';
    }
  },
});

/** 2つ先の場所（相手から遠い方） */
function farArea(state, me, t) {
  const map = state.map; const here = map.byId[me.location];
  const two = new Set();
  for (const n of here.neighbors) for (const m of map.byId[n].neighbors) if (m !== here.id && !here.neighbors.includes(m)) two.add(m);
  const cand = [...(two.size ? two : new Set(here.neighbors))];
  if (!cand.length) return null;
  const dist = (a) => (shortestPath(map, a, t.location) || []).length;
  return cand.sort((a, b) => dist(b) - dist(a))[0];
}

// ---------- 選んだことを覚える（続けて2度目に使う） ----------
const prevAfter = CHOICE_HOOKS.afterChoice;
CHOICE_HOOKS.afterChoice = (state, d, key, label, api) => {
  prevAfter?.(state, d, key, label, api);
  if (d.kind !== 'encounter') return;
  const [m0, tid] = String(key).split(':');
  const mode = { fight: 'fight', ambush: 'fight', master: 'fight', talk: 'talk', probe: 'probe', avoid: 'avoid', skill: 'avoid', 'tend.press': 'fight', 'tend.slip': 'avoid' }[m0] || null;
  for (const id of d.foes || []) if (!tid || tid === id) recOf(state, id).mode = mode;
  if (['fight', 'master', 'tend.press'].includes(m0)) speechSay(state, api || API, meOf(state), 'fight'); // 正面から挑む時の、話し方の一言（奇襲では言わない）
  const t = m0 === 'talk' && state.factions.find((f) => f.id === tid); // 話し合いの段階3：話し合いを選んだその場で、答えを出す
  if (t?.masterAlive && TS.readyToDecide(state, t)) { state.encOrder = null; TS.ask(state, meOf(state), t); }
};

// ---------- 遭遇の後（engine.js の resolvePhase から） ----------
/** 戦い以外で終わった：はい、でも…と、別れ */
export function afterMeet(state, a, b, how) {
  if (!API || ![a.id, b.id].includes(state.playerId)) return;
  const me = a.id === state.playerId ? a : b; const t = me === a ? b : a;
  if (!t.alive) return;
  const v = vars(state, me, t); const fx = { factions: [me.id, t.id] };
  const ord = state.encOrder?.at === state.phaseIndex ? state.encOrder : null;
  if (how === 'talked' && ord?.mode === 'talk' && ['敵視', '警戒'].includes(state._meetTier) && !TS.toldNow(state, t)) { // 話し合いを断られた：相手の人となりが1つ分かる
    API.log(state, 'narr', fill(T.refused, v), '話し合いは断られた → 相手の願いが覗いた', fx);
    const k = ((me.foeWish ||= {})[t.id]);
    if (!k) { me.foeWish[t.id] = true; API.log(state, 'narr', fill(t.master.wish ? T.refusedWish : T.refusedNoWish, { ...v, wish: t.master.wish }), '', { ...fx, keep: true }); }
  }
  if (!pactOf(state, me, t) && t.id !== state.playerId) {
    const line = how === 'talked' ? T.part.talk : how === 'probe' ? T.part.probe : null;
    if (line && !(how === 'talked' && (state._farewellAt === state.phaseIndex || saidLately(state, 'part:talk')))) API.log(state, 'narr', fill(line, v), `別れ：${t.master.name}の陣営は${M.partSlots}時間帯、こちらを避ける`, fx);
    (t.parted ||= {})[me.id] = state.phaseIndex + M.partSlots;
  }
}
/** 主人公が「離れる」に成功した：相手はこちらの去った方角を知る */
export function afterAvoid(state, me, foes) {
  if (!API || !foes.length) return;
  const t = [...foes].sort((x, y) => threat(y) - threat(x))[0];
  API.log(state, 'narr', fill(T.avoided, vars(state, me, t)), `相手はこちらの去った方角を知る（${M.trackSlots}時間帯）`, { factions: [me.id, t.id] });
  state.track ||= {};
  for (const o of foes) { const tr = (state.track[o.id] ||= {}); tr[me.id] = Math.max(tr[me.id] ?? -1, state.phaseIndex + M.trackSlots); }
}

/** 別れたばかりの2陣営か（しばらくは同じ場所にいても、すれ違うだけ） */
export const partedPair = (state, a, b) => (a.parted?.[b.id] ?? -1) >= state.phaseIndex || (b.parted?.[a.id] ?? -1) >= state.phaseIndex;

/** NPCの移動先を直す：別れた相手のいる場所には行かない（離れられるなら離れる） */
export function partAdjust(state, f, dest) {
  if (f.id === state.playerId || !f.parted || state.duel?.final) return dest; // 最後の二騎は、もう離れない
  const away = Object.entries(f.parted).filter(([, until]) => until >= state.phaseIndex).map(([id]) => state.factions.find((x) => x.id === id && x.alive)).filter(Boolean);
  if (!away.length) return dest;
  const bad = new Set(away.map((x) => x.location));
  if (!bad.has(dest)) return dest;
  const map = state.map; const here = map.byId[f.location];
  const dist = (a) => Math.min(...away.map((x) => (shortestPath(map, a, x.location) || []).length));
  const alt = here.neighbors.filter((n) => !bad.has(n)).sort((x, y) => dist(y) - dist(x))[0];
  if (!alt) return dest;
  f._moveWhy = '別れた相手から離れて';
  return alt;
}
