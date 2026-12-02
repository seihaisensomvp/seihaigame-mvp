// =============================================================
// strategy.js — 戦略タイプ（英霊に向いている戦い方）
//   データにあればそれを、無ければクラス＋スキルから推し量る（最大2つ）
// =============================================================
import { STRATEGY } from '../data/rules.js';

/** → { types: ['迎撃', …], inferred: 推し量ったか } */
export function strategyOf(sv) {
  if (!sv) return { types: [], inferred: true };
  const own = (sv.strategy || []).filter((t) => STRATEGY.types[t]).slice(0, STRATEGY.max);
  if (own.length) return { types: own, inferred: false };
  const out = [...(STRATEGY.byClass[sv.class] || [])];
  for (const [re, t] of STRATEGY.bySkill) if ((sv.skills || []).some((k) => re.test(k.name)) && !out.includes(t)) out.push(t);
  return { types: out.slice(0, STRATEGY.max), inferred: true };
}
/** 向いている方針の一覧 */
export const strategyPolicies = (sv) => [...new Set(strategyOf(sv).types.flatMap((t) => STRATEGY.types[t].policies))];
/** いまの方針が、英霊の得意な戦い方か */
export const fitsStrategy = (sv, policy) => !!policy && strategyPolicies(sv).includes(policy);
/** 表示用：「謀略型・外交型」 */
export const strategyLabel = (sv) => { const s = strategyOf(sv); return s.types.map((t) => `${t}型`).join('・') + (s.inferred && s.types.length ? '（クラス・スキルから推定）' : ''); };
