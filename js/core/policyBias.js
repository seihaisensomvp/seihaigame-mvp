// =============================================================
// policyBias.js — NPC陣営の方針の重み付け（P3-4）
//   性格の表に、マスターの役職・思考回路・練度、英霊のクラス・強さ、魔力の残りの掛け算を重ねる。
//   乱数は引かない（重みを変えるだけ）。理由は f._policyWhy に残し、内部数値の表で見られる。
//   engine.js / drama.js は import しない（循環を避ける）。
// =============================================================
import { POLICY_BIAS as B, THINKING } from '../data/rules.js';
import { arcanaCard } from './arcana.js';
import { stallPolicy } from './stalemate.js';

const PROF_LABEL = { scheme: '策謀', magic: '魔術', observe: '観察', body: '体術', ambush: '奇襲' };
const fmt = (m) => Object.entries(m).map(([k, v]) => `${k}×${v}`).join('・');

/** base（方針→重み）に掛け算を重ねる。主人公の陣営には何もしない */
export function policyBias(state, f, base) {
  f._policyWhy = null;
  if (f.id === state.playerId) return;
  const mul = {}; const notes = [];
  const apply = (label, m) => {
    if (!m || !Object.keys(m).length) return;
    for (const [k, v] of Object.entries(m)) mul[k] = (mul[k] ?? 1) * v;
    notes.push(`${label}（${fmt(m)}）`);
  };
  const M = f.master;
  if (f.masterAlive) {
    if (M.role && B.byRole[M.role]) apply(`役職：${M.role}`, B.byRole[M.role]);
    const def = THINKING.personalityDefault[M.personality] || '義理堅い';
    if (M.thinking && THINKING.types[M.thinking] && M.thinking !== def) apply(`思考：${M.thinking}`, B.byThinking[M.thinking]);
    const prof = M.prof || {};
    const best = Object.keys(B.byProf).filter((k) => (prof[k] ?? 0) >= B.profHigh).sort((a, b) => prof[b] - prof[a])[0]; // いちばんの得意だけ
    if (best) apply(`${PROF_LABEL[best]}に長ける`, B.byProf[best]);
    const vals = Object.values(prof).filter((v) => typeof v === 'number');
    if (vals.length && vals.reduce((a, b) => a + b, 0) / vals.length <= B.profLow) apply('経験の浅いマスター', B.lowProf);
  }
  if (f.alive) {
    apply(`クラス：${f.servant.class}`, B.byClass[f.servant.class]);
    const alive = state.factions.filter((x) => x.alive && x.sc?.power);
    const avg = alive.reduce((a, x) => a + x.sc.power.value, 0) / Math.max(1, alive.length);
    const r = avg > 0 && f.sc?.power ? f.sc.power.value / avg : 1;
    if (r >= B.strongAt) apply('英霊が強い', B.strong);
    else if (r <= B.weakAt) apply('英霊が見劣りする', B.weak);
  }
  const mR = f.manaMax ? f.mana / f.manaMax : 1;
  if (mR >= 0.3 && mR < B.manaLowAt) apply('魔力が心もとない', B.manaLow);
  for (const [k, v] of Object.entries(mul)) {
    const c = Math.max(B.min, Math.min(B.max, v));
    mul[k] = Math.round(c * 100) / 100;
    if (base[k]) base[k] *= c;
  }
  const st = stallPolicy(state, f, base); if (st) notes.push(st); // 膠着（P3-5）：様子見をやめて攻めに出る
  if (state.arcana && arcanaCard(state, 'justice')?.target === f.id) notes.push('大アルカナ「正義」：勝利に貪欲（この後に掛かる）');
  f._policyWhy = { notes, mul };
}

/** 選ぶ直前の重みを割合（％）で残す（内部数値の表示用） */
export function recordPolicyWeights(f, items) {
  const sum = items.reduce((a, x) => a + x.w, 0) || 1;
  f._policyPct = Object.fromEntries(items.filter((x) => x.w > 0).map((x) => [x.k, Math.round((x.w / sum) * 100)]).sort((a, b) => b[1] - a[1]));
}
