// =============================================================
// classes.js — クラスの得意・不得意（例外の英霊は不得意を打ち消す）
// =============================================================
import { CLASS_PROFILE } from '../data/rules.js';

/**
 * そのクラスの補正値。key は CLASS_PROFILE の mods の項目名（atk, def, retreat, upkeep …）。
 * dflt=1 なら掛け算、dflt=0 なら足し算でまとめる。例外で消された不得意の補正は使わない。
 */
export function classMod(f, key, dflt = 1) {
  const s = f.servant || f;
  const xm = s.extraMods?.[key]; // アルターエゴの側面・プリテンダーの役（extraClass.js。英霊ごとの補正）
  const P = CLASS_PROFILE[s.trueClass || s.class]; if (!P) return xm === undefined ? dflt : dflt === 0 ? dflt + xm : dflt * xm; // フェイカーの偽装：見た目のクラスではなく本当のクラスで
  const ex = s.classExceptions || [];
  let v = xm === undefined ? dflt : dflt === 0 ? dflt + xm : dflt * xm;
  for (const [trait, mods] of Object.entries(P.mods)) {
    if (mods[key] === undefined) continue;
    if (P.weaknesses.includes(trait) && ex.includes(trait)) continue;
    if ((s.classLost || []).includes(trait)) continue; // 失った得意（ルーラーが特権を捨てた：ruler.js）
    v = dflt === 0 ? v + mods[key] : v * mods[key];
  }
  return v;
}
/** 表示用：得意・不得意・例外 */
export function classProfileText(s) {
  const P = CLASS_PROFILE[s.trueClass || s.class]; if (!P) return null;
  const ex = s.classExceptions || [];
  return { strengths: P.strengths, weaknesses: P.weaknesses.filter((w) => !ex.includes(w)), exceptions: ex.filter((w) => P.weaknesses.includes(w)) };
}
