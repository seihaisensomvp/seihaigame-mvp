// =============================================================
// mystic.js — 魔術属性・魔術系統・起源・異能の効果をまとめる（データは data/mystic.js・data/magecraft.js）
//   2026-12-07 魔術の体系（MAGECRAFT_DRAFT 第11節）：魔術基盤・魔術特性・属性の向き・名前のある組み合わせ・噛み合い・魔術刻印・
//   二重属性・アベレージ・ワン・呪術（対魔力で減らない）
// =============================================================
import { ELEMENTS, MAGECRAFT_FX, ORIGINS, ABILITIES, AREA_POW } from '../data/mystic.js';
import { ROLE_DETAIL } from '../data/roleDetail.js';
import { BASES, baseOfSystem, TRAITS, SYSTEM_TRAITS, ELEMENT_DIR, NAMED, NAMED_MUL, MESH_FX, AVERAGE_ONE, DUAL_MUL, AO_MUL, AO_FX, CREST, CURSE_COST } from '../data/magecraft.js';

const FIVE = ['地', '水', '火', '風', '空'];
const baseCraft = (mc) => String(mc || '').replace(/（(?!銃器|占星|ウィッチ).*?）$/, '').trim();
const MUL_KEYS = ['homeDef', 'bondMul', 'intelMul'];
/** 効き目を k 倍（足す値は×k、掛ける値は 1+(x−1)×k。地形の冴えも×k） */
export function scaleFx(fx, k) {
  const out = {};
  for (const [key, v] of Object.entries(fx || {})) {
    if (key === 'prof') out.prof = Object.fromEntries(Object.entries(v).map(([a, b]) => [a, b * k]));
    else if (MUL_KEYS.includes(key)) out[key] = 1 + (v - 1) * k;
    else if (typeof v === 'number') out[key] = v * k;
    else out[key] = v;
  }
  if (fx?.areaTags || fx?.climate) out.areaW = (fx.areaW ?? 1) * k;
  return out;
}
/** 効き目を足し合わせる（足す値は足し、掛ける値は掛け、地形・天候は合わせる） */
export function mergeFx(...list) {
  const out = {};
  for (const fx of list) for (const [key, v] of Object.entries(fx || {})) {
    if (key === 'prof') { out.prof ||= {}; for (const [a, b] of Object.entries(v)) out.prof[a] = (out.prof[a] || 0) + b; }
    else if (MUL_KEYS.includes(key)) out[key] = (out[key] ?? 1) * v;
    else if (Array.isArray(v)) out[key] = [...new Set([...(out[key] || []), ...v])];
    else if (typeof v === 'number' && key !== 'areaW') out[key] = (out[key] || 0) + v;
    else if (key !== 'areaW' && key !== 'note' && key !== 'element') out[key] = out[key] || v;
  }
  return out;
}
/** 魔術属性を [元素] に読む：「火」「火・風」（二重属性）「アベレージ・ワン」 */
export function elementsOf(m) {
  const el = m?.element && !/^なし/.test(m.element) ? String(m.element).replace(/（.*$/, '').trim() : null;
  if (!el) return [];
  if (el === AVERAGE_ONE) return [...FIVE];
  return el.split(/[・,、]/).map((x) => x.trim()).filter((x) => ELEMENTS[x]);
}
const isMagus = (m) => !!m && !/^(なし|不明)?$/.test(String(m.magecraft || '').trim()) && !/^なし/.test(m.magecraft || '');
/** 魔術基盤（書いてなければ系統から） */
export const baseOf = (m) => (isMagus(m) ? (BASES[m.magicBase] ? m.magicBase : baseOfSystem(m.magecraft)) : null);
/** 呪術（対魔力で減らない）：系統が呪術、または前の役職「呪術師」 */
export const isCurse = (m) => !!m && (baseCraft(m.magecraft) === '呪術' || m.role === '呪術師');
const systemOf = (m) => (MAGECRAFT_FX[m.magecraft] ? m.magecraft : MAGECRAFT_FX[baseCraft(m.magecraft)] ? baseCraft(m.magecraft) : null);
/** 呪術の代償：魔術で英霊を攻めるたびに、マスターの生命が削れる（1は残す）。戻り値＝削れた量 */
export function payCurse(f) {
  if (!f?.masterAlive || !isCurse(f.master) || !(f.master.prof?.magic > 0)) return 0;
  const c = Math.max(0, Math.min(CURSE_COST, Math.floor(f.mHp - 1)));
  f.mHp -= c; return c;
}
/** 魔術特性（効くのは魔術師・魔術使いだけ） */
export const traitsOf = (m) => (m?.traits || []).filter((t) => TRAITS[t]);

/** マスターの神秘の設定から、効く表を集める。[種類, 名前, 効き目] */
export function sources(m) {
  if (!m) return [];
  const out = [];
  const els = m.elementDormant ? [] : elementsOf(m);
  const elName = m.element ? String(m.element).replace(/（.*$/, '') : '';
  if (els.length === 1) out.push(['魔術属性', els[0], ELEMENTS[els[0]]]);
  else if (els.length > 1) {
    const ao = els.length === 5;
    const fx = mergeFx(...els.map((e) => scaleFx(ELEMENTS[e], ao ? AO_MUL : DUAL_MUL)), ao ? AO_FX : {});
    out.push(['魔術属性', elName, { ...fx, note: ao ? '五大元素のすべてを持つ。どの地でも、少しずつ冴える' : '二つの元素を併せ持つ。どちらの向きも、半分ずつ' }]);
  }
  const mc = systemOf(m);
  if (mc && isMagus(m)) out.push(['魔術系統', mc, MAGECRAFT_FX[mc]]);
  if (isMagus(m)) {
    const base = baseOf(m);
    if (base) out.push(['魔術基盤', base, { ...BASES[base].fx, note: BASES[base].note }]);
    const tr = traitsOf(m);
    for (const t of tr) {
      const named = els.map((e) => NAMED[`${e}×${t}`]).find(Boolean);
      const fx = named ? scaleFx(TRAITS[t].fx, NAMED_MUL) : TRAITS[t].fx;
      out.push(['魔術特性', named ? `${t}（${named}）` : t, { ...fx, note: `${TRAITS[t].note}${named ? `。――${named}` : ''}` }]);
    }
    if (tr.length && els.length) { // 属性の向き（特性の効き目に乗る。二重・アベレージ・ワンは分け合う）
      const k = 1 / els.length;
      out.push(['属性の向き', els.length > 2 ? '五大元素' : els.join('・'), { ...mergeFx(...els.map((e) => scaleFx(ELEMENT_DIR[e]?.fx, k))), note: els.map((e) => ELEMENT_DIR[e]?.note).filter(Boolean).join('／') }]);
    }
    const fit = SYSTEM_TRAITS[mc] || [];
    if (mc && tr.some((t) => fit.includes(t)) && els.includes(MAGECRAFT_FX[mc]?.element)) out.push(['噛み合い', mc, { ...MESH_FX, note: '系統・属性・特性が噛み合っている。魔術がよく冴える' }]);
    if (m.crest) out.push(['魔術刻印', m.crest, { ...CREST.fx, note: '代々の魔術が、その腕に刻まれている' }]);
  }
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
    const w = AREA_POW * (x.areaW ?? 1);
    if (area && (x.areaTags || []).some((t) => area.tags.includes(t))) { v += w; notes.push(`${name}（${kind}）が冴える地`); }
    else if (climate && (x.climate || []).includes(climate)) { v += w; notes.push(`${name}（${kind}）に合う天候`); }
  }
  return { v: Math.round(v * 100) / 100, notes };
}
export const famPlus = (m) => sum(m, 'famPlus');
export const craftPlus = (m) => sum(m, 'craftPlus');
export const homeDef = (m) => prod(m, 'homeDef');
export const bondMul = (m) => prod(m, 'bondMul');
export const intelMul = (m) => prod(m, 'intelMul');
export const retreatBonus = (m) => sum(m, 'retreat');
export const healPerSlot = (m) => Math.round(sum(m, 'heal')); // 二重属性などで端数になるので整数に
export const fatiguePerSlot = (m) => sum(m, 'fatigue');
export const manaMaxPlus = (m) => Math.round(sum(m, 'manaMax'));
export const regenPlus = (m) => Math.round(sum(m, 'regen') * 100) / 100;
export const hpPlus = (m) => Math.round(sum(m, 'mHp'));
export const duelPlus = (m) => Math.round(sum(m, 'duel') * 100) / 100; // 束縛：マスター戦で少し有利
export const fearGuard = (m) => sources(m).some(([, , x]) => x.fearGuard);
export const overseerFriend = (m) => sources(m).some(([, , x]) => x.overseer);
/** 表示用：「魔術属性：水（流れと癒やし…）」などの行（起源はマスクデータ。覚醒するまで見せない） */
export const describe = (m) => sources(m).filter(([kind, name], i, a) => (kind !== '起源' || m.originAwake) && a.findIndex((x) => x[0] === kind && x[1] === name) === i).map(([kind, name, x]) => ({ kind, name, note: x.note, cost: x.cost || '' }));
