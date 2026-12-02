// =============================================================
// compGear.js — 同行者の装備（武器・防具・礼装を1つずつ）と、装備による同行者の数値の変化
//   c.gear = { 武器: uid|null, 防具: uid|null, 礼装: uid|null }。品物そのものは陣営の f.items に残る（uid で指す）
//   数値の式は data/equipment.js の COMP_GEAR。intel.js の companionParam がこの補正を掛ける
//   data だけを import する（循環を避ける）
// =============================================================
import { ITEMS, COMP_GEAR } from '../data/equipment.js';

const r3 = (n) => Math.round(n * 1000) / 1000;
export const compSlots = ['武器', '防具', '礼装'];
export const compGearIds = (f) => (f.companion?.gear ? compSlots.map((k) => f.companion.gear[k]).filter(Boolean) : []);
const itemOf = (f, uid) => ITEMS[f.items?.[uid]?.id];

/** 同行者の数値に、装備の補正を掛ける（key：watch / risk / visibility / intelMul / injuryPhases / coverChance） */
export function compGearMod(f, key, v) {
  const ids = compGearIds(f); if (!ids.length || typeof v !== 'number') return v;
  const G = COMP_GEAR;
  let out = v;
  for (const uid of ids) {
    const fx = itemOf(f, uid)?.fx || {};
    if (key === 'watch') out += Math.min(G.watchCap, (fx.atk || 0) * G.watchPerAtk) + (fx.prof?.observe || 0) * G.watchPerObserve;
    if (key === 'risk') out *= (fx.guard ?? 1) * (1 - Math.min(G.surviveCap, (fx.survive || 0) * G.riskPerSurvive)) * (1 - (fx.retreat || 0) * G.riskPerRetreat);
    if (key === 'visibility') out -= (fx.prof?.ambush || 0) * G.visPerAmbush;
    if (key === 'intelMul') out += (fx.prof?.observe || 0) * G.intelPerObserve + (fx.familiar || 0) * G.intelPerFamiliar + (fx.prof?.scheme || 0) * G.intelPerScheme;
    if (key === 'injuryPhases' && fx.guard && fx.guard < 1) out -= G.injuryArmor;
  }
  if (key === 'risk') out = Math.max(G.riskMin, out);
  if (key === 'visibility') out = Math.max(0, out);
  if (key === 'injuryPhases') out = Math.max(G.injuryMin, Math.round(out));
  return r3(out);
}

/** 品物を同行者に持たせた時に、何が変わるか（決断の説明文） */
export function compGearNote(id) {
  const fx = ITEMS[id]?.fx || {}; const G = COMP_GEAR; const out = [];
  if (fx.atk) out.push(`見張り+${r3(Math.min(G.watchCap, fx.atk * G.watchPerAtk))}`);
  if (fx.prof?.observe) out.push(`見張り+${r3(fx.prof.observe * G.watchPerObserve)}・推理+${r3(fx.prof.observe * G.intelPerObserve)}`);
  if (fx.guard && fx.guard < 1) out.push(`狙われた時の被弾×${fx.guard}・負傷の離脱−${G.injuryArmor}`);
  if (fx.survive) out.push(`被弾×${r3(1 - Math.min(G.surviveCap, fx.survive * G.riskPerSurvive))}`);
  if (fx.retreat) out.push(`被弾×${r3(1 - fx.retreat * G.riskPerRetreat)}`);
  if (fx.prof?.ambush) out.push(`目立ちやすさ−${r3(fx.prof.ambush * G.visPerAmbush)}`);
  if (fx.familiar) out.push(`推理+${r3(fx.familiar * G.intelPerFamiliar)}`);
  if (fx.prof?.scheme) out.push(`推理+${r3(fx.prof.scheme * G.intelPerScheme)}`);
  return out.length ? out.join('・') : '同行者には効果がない（魔術の品は魔術師でないと使えない）';
}

/** 同行者が倒れた・離脱した・契約を引き継いだ時：装備は主の道具袋に戻る */
export function returnCompanionGear(f) {
  const ids = compGearIds(f); if (!ids.length) return [];
  f.gear ||= { 武器: null, 防具: null, 礼装: [], bag: [] };
  for (const uid of ids) f.gear.bag.push(uid);
  f.companion.gear = { 武器: null, 防具: null, 礼装: null };
  return ids.map((u) => itemOf(f, u)?.name).filter(Boolean);
}

/** 同行者に持たせた武器（なければ null） */
export const compWeapon = (f) => { const u = f.companion?.gear?.武器; return u ? ITEMS[f.items?.[u]?.id] || null : null; };
