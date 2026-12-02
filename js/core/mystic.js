// =============================================================
// mystic.js — 魔術属性・魔術系統・起源・異能の効果をまとめる（データは data/mystic.js）
// =============================================================
import { ELEMENTS, MAGECRAFT_FX, ORIGINS, ABILITIES, AREA_POW } from '../data/mystic.js';
import { ROLE_DETAIL } from '../data/roleDetail.js';

const baseCraft = (mc) => String(mc || '').replace(/（(?!銃器).*?）$/, '').trim();
/** マスターの神秘の設定から、効く表を集める */
export function sources(m) {
  if (!m) return [];
  const out = [];
  const el = m.element && !/^なし/.test(m.element) ? String(m.element).replace(/（.*$/, '') : null;
  if (el && ELEMENTS[el] && !m.elementDormant) out.push(['魔術属性', el, ELEMENTS[el]]);
  const mc = MAGECRAFT_FX[m.magecraft] ? m.magecraft : MAGECRAFT_FX[baseCraft(m.magecraft)] ? baseCraft(m.magecraft) : null;
  if (mc && !/^なし/.test(m.magecraft)) out.push(['魔術系統', mc, MAGECRAFT_FX[mc]]);
  if (m.soulOrigin && ORIGINS[m.soulOrigin]) { out.push(['起源', m.soulOrigin, ORIGINS[m.soulOrigin]]); if (m.originAwake) out.push(['起源', m.soulOrigin, ORIGINS[m.soulOrigin]]); } // 覚醒すると2倍
  if (m.ability && ABILITIES[m.ability]) out.push(['異能', m.ability, ABILITIES[m.ability]]);
  for (const [r, k] of Object.entries(m.roleDetail || {})) if (ROLE_DETAIL[r]?.[k]) out.push([r, k, ROLE_DETAIL[r][k]]); // 追加ロールの詳細
  return out;
}
const sum = (m, k) => sources(m).reduce((s, [, , x]) => s + (x[k] || 0), 0);
const prod = (m, k) => sources(m).reduce((s, [, , x]) => s * (x[k] || 1), 1);
/** 練度への上乗せ（キャラシートを読んだ時に一度だけ足す） */
export function profBonus(m) {
  const out = {};
  for (const [, , x] of sources(m)) for (const [k, v] of Object.entries(x.prof || {})) out[k] = (out[k] || 0) + v;
  return out;
}
/** マスターの攻撃・魔術戦への上乗せ（地形・天候を含む）。notes 付き */
export function masterPower(f, area, climate) {
  const m = f.master; let v = sum(m, 'power'); const notes = [];
  for (const [kind, name, x] of sources(m)) {
    if (area && (x.areaTags || []).some((t) => area.tags.includes(t))) { v += AREA_POW; notes.push(`${name}（${kind}）が冴える地`); }
    else if (climate && (x.climate || []).includes(climate)) { v += AREA_POW; notes.push(`${name}（${kind}）に合う天候`); }
  }
  return { v: Math.round(v * 100) / 100, notes };
}
export const famPlus = (m) => sum(m, 'famPlus');
export const craftPlus = (m) => sum(m, 'craftPlus');
export const homeDef = (m) => prod(m, 'homeDef');
export const bondMul = (m) => prod(m, 'bondMul');
export const intelMul = (m) => prod(m, 'intelMul');
export const retreatBonus = (m) => sum(m, 'retreat');
export const healPerSlot = (m) => sum(m, 'heal');
export const fatiguePerSlot = (m) => sum(m, 'fatigue');
export const fearGuard = (m) => sources(m).some(([, , x]) => x.fearGuard);
export const overseerFriend = (m) => sources(m).some(([, , x]) => x.overseer);
/** 表示用：「魔術属性：水（流れと癒やし…）」などの行（起源はマスクデータ。覚醒するまで見せない） */
export const describe = (m) => sources(m).filter(([kind], i, a) => (kind !== '起源' || m.originAwake) && a.findIndex((x) => x[0] === kind) === i).map(([kind, name, x]) => ({ kind, name, note: x.note, cost: x.cost || '' }));
