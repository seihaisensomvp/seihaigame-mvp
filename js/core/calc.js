// =============================================================
// calc.js — 数値計算パイプライン（DOMに触れない純粋関数）
//  - 強さ重み（Power Weight）
//  - 魔力消費重み（Mana Cost Weight）
//  - マスターの練度・魔力
//  - 人間と英霊の格差補正
// 各関数は「値」と「内訳（breakdown）」を返し、検証表示に使う。
// =============================================================
import { effLuk } from './skillFx.js';
import { POWER, MANA, COMBAT, EXISTENCE_TIER } from '../data/rules.js';
import { raceOf } from '../data/race.js';
import { techMystery } from './arts.js';
import { MYSTERY } from '../data/arts.js';
import { manaMaxPlus, regenPlus, hpPlus, isCurse } from './mystic.js';

const r2 = (n) => Math.round(n * 100) / 100;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** 宝具の名前・種別・説明文をまとめた文字列（キーワード検索用） */
function npText(s) {
  return s.noblePhantasms.map((n) => `${n.name} ${n.type} ${n.desc}`).join(' ');
}
const hasSkill = (s, name) => s.skills.find((k) => k.name.includes(name));
const hasTrait = (s, name) => s.traits.includes(name) || s.skills.some((k) => k.name === name);

// ---------- 強さ重み ----------
export function computePowerWeight(s) {
  const bd = [];
  const st = s.stats;
  let stat = 0;
  for (const [k, coef] of Object.entries(POWER.stat)) stat += (k === 'luk' ? effLuk(s, st) : (st[k] || 0)) * coef;
  bd.push(['能力値', r2(stat)]);

  const skill = Math.min(POWER.skillCap, s.skills.reduce((a, k) => a + k.value * POWER.skillPerRank, 0));
  bd.push(['スキル', r2(skill)]);

  const text = npText(s);
  let kw = 0; const hits = [];
  for (const { k, v } of POWER.npKeywords) if (text.includes(k)) { kw += v; hits.push(k); }
  if (kw) bd.push([`宝具キーワード(${hits.join('/')})`, r2(kw)]);

  let trait = 0; const th = [];
  for (const [k, v] of Object.entries(POWER.traitBonus)) if (hasTrait(s, k)) { trait += v; th.push(k); }
  if (trait) bd.push([`特性(${th.join('/')})`, r2(trait)]);

  const cls = POWER.classBonus[s.trueClass || s.class] ?? 0; // フェイカーの偽装：本当のクラスで
  if (cls) bd.push([`クラス(${s.trueClass || s.class})`, cls]);

  const raw = stat + skill + kw + trait + cls;
  return { raw: r2(raw), value: r2(raw), breakdown: bd };
}

/**
 * バランス補正（全サーヴァントまとめて）
 * mode: 'raw'（補正なし）/ 'soft'（基準超過分を半減）/ 'normalize'（平均を基準値へ寄せて差を圧縮）
 */
export function applyBalance(servantCalcs, mode = 'soft') {
  const T = POWER.balanceTarget;
  const vals = servantCalcs.map((c) => c.power.raw);
  const mean = vals.reduce((a, b) => a + b, 0) / (vals.length || 1);
  for (const c of servantCalcs) {
    const raw = c.power.raw;
    let v = raw;
    if (mode === 'soft' && raw > T) v = T + (raw - T) * 0.5;
    if (mode === 'normalize') v = T + (raw - mean) * 0.6;
    c.power.value = r2(Math.max(5, v));
    c.power.balanceMode = mode;
    if (v !== raw) c.power.breakdown = [...c.power.breakdown.filter((b) => b[0] !== 'バランス補正'), ['バランス補正', r2(c.power.value - raw)]];
  }
  return servantCalcs;
}

// ---------- 魔力消費重み ----------
export function computeManaCostWeight(s) {
  const bd = [['基礎', MANA.base]];
  let v = MANA.base;
  const np = (s.stats.np || 0) * MANA.perNpRank; v += np; bd.push(['宝具ランク', r2(np)]);

  const text = npText(s); const hits = []; let kw = 0;
  for (const { k, v: add } of MANA.npKeywords) if (text.includes(k)) { kw += add; hits.push(k); }
  if (kw) { v += kw; bd.push([`宝具キーワード(${hits.join('/')})`, r2(kw)]); }

  const cls = MANA.classMod[s.class] ?? 0;
  if (cls) { v += cls; bd.push([`クラス(${s.class})`, cls]); }

  let tr = 0; const th = [];
  for (const [k, add] of Object.entries(MANA.traitMod)) if (hasTrait(s, k)) { tr += add; th.push(k); }
  if (tr) { v += tr; bd.push([`特性(${th.join('/')})`, r2(tr)]); }

  const solo = hasSkill(s, '単独行動');
  if (solo) { const d = solo.value * MANA.soloActionPerRank; v += d; bd.push(['単独行動', r2(d)]); }

  const mag = ((s.stats.mag || 3) - 3) * MANA.magStatMod;
  if (mag) { v += mag; bd.push(['魔力ステータス', r2(mag)]); }

  const value = r2(clamp(v, MANA.min, MANA.max));
  const costs = {
    upkeep: r2(MANA.upkeepPerPhase * value),
    attack: r2(MANA.attack * value),
    np: r2((MANA.npBase + (s.stats.np || 0) * MANA.npPerRank) * value),
  };
  return { value, breakdown: bd, costs };
}

// ---------- サーヴァントの実効能力値 ----------
export function computeServantCombat(s) {
  const st = s.combatStats || s.stats; // 戦闘時パラメータがあれば、戦闘ではそちら
  const antiMagic = hasSkill(s, '対魔力')?.value || 0;
  const presence = hasSkill(s, '気配遮断')?.value || 0;
  const divine = hasTrait(s, '神性');
  return {
    maxHp: Math.round(COMBAT.hpBase + (st.end || 0) * COMBAT.hpPerEnd),
    atk: r2((st.str || 0) * 1.2 + (st.agi || 0) * 0.5 + (st.mag || 0) * 0.5),
    def: r2((st.end || 0) * 1.0 + effLuk(s, st) * 0.3), // 毘沙門の加護：幸運を1ランク上として（154節）
    spd: r2(st.agi || 0),
    luck: effLuk(s, st),
    antiMagic, presence,
    tier: EXISTENCE_TIER.servant.tier + (divine ? EXISTENCE_TIER.divineBonus : 0),
  };
}

export function computeServant(s) {
  return {
    id: s.id,
    power: computePowerWeight(s),
    mana: computeManaCostWeight(s),
    combat: computeServantCombat(s),
  };
}

// ---------- マスター ----------
export function computeMaster(m) {
  const p = m.prof;
  const proficiency = r2(p.magic * 1.0 + p.scheme * 0.9 + p.ambush * 0.8 + p.terrain * 0.7 + p.body * 0.6);
  return {
    id: m.id,
    manaMax: Math.round((40 + m.circuits.quantity * 15) * (raceOf(m)?.manaMul || 1)) + manaMaxPlus(m), // 種族・魔術特性「転換」
    manaRegen: r2(3 + m.circuits.quality * 1.5 + regenPlus(m)), // 魔術特性「吸収」
    maxHp: Math.round((20 + p.body * 4) * (raceOf(m)?.hpMul || 1)) + hpPlus(m), // 属性の向き「地」
    proficiency,
    proficiencyBreakdown: [['魔術', p.magic], ['策謀', p.scheme], ['奇襲', p.ambush], ['環境利用', p.terrain], ['体術', p.body]],
    tier: EXISTENCE_TIER.human.tier,
  };
}

// ---------- 格差補正 ----------
/**
 * 人間（マスター）が英霊に攻撃するときの「通り具合」倍率。
 * 生身の人間は基本 0.08 倍しか通らないが、練度と状況が噛み合うと 1.0 まで近づく。
 * @param {object} master 正規化済みマスター
 * @param {object} target 戦闘中の英霊ユニット { hp, maxHp, manaShort, combat }
 * @param {object} ctx { ambush:boolean, terrainMatch:boolean }
 */
export function humanVsServantGap(master, target, ctx = {}) {
  const g = COMBAT.gap; const p = master.prof;
  const bd = [['基礎（存在の格差）', g.base]];
  let v = g.base;
  const curse = isCurse(master); // 呪術：術者の肉体を組み替えて起こす現象なので、対魔力で減らない（2026-12-07 作者）
  const magicEff = curse ? p.magic : Math.max(0, p.magic - (target.combat.antiMagic || 0));
  if (magicEff) { const d = magicEff * g.perMagic; v += d; bd.push([curse ? '呪術（対魔力で減らない）' : `魔術(対魔力${target.combat.antiMagic}で減衰)`, r2(d)]); }
  if (ctx.ambush) { const d = p.ambush * g.perAmbush; v += d; bd.push(['奇襲成立', r2(d)]); }
  if (ctx.terrainMatch) { const d = p.terrain * g.perTerrain; v += d; bd.push(['地の利', r2(d)]); }
  const sc = p.scheme * g.perScheme; v += sc; bd.push(['策謀・下準備', r2(sc)]);
  if (ctx.support) { const d = ctx.support * g.perSupport; v += d; bd.push([`英霊の強化(支援${ctx.support})`, r2(d)]); }
  for (const [k, d] of techMystery(master).atkNotes) { v += d; bd.push([k, d]); } // 技に宿る神秘（熟達した武術・魔術。core/arts.js）
  const hpLoss = 1 - target.hp / target.maxHp;
  if (hpLoss > 0) { const d = hpLoss * g.fatigue; v += d; bd.push(['英霊の消耗', r2(d)]); }
  if (target.manaShort) { v += g.manaShort; bd.push(['英霊の魔力不足', g.manaShort]); }
  const tierGap = (target.combat.tier - EXISTENCE_TIER.human.tier);
  const value = r2(clamp(v / Math.max(1, tierGap / 2), g.min, g.max));
  bd.push([`階層差(${tierGap})で除算`, `÷${r2(Math.max(1, tierGap / 2))}`]);
  return { value, breakdown: bd };
}

/** 英霊に狙われたマスターが生き延びる確率 */
export function humanSurviveChance(master, ctx = {}) {
  const h = COMBAT.humanSurvive; const p = master.prof;
  let v = h.base + p.body * h.perBody + p.scheme * h.perScheme + p.magic * h.perMagic;
  v += ((master.sheet?.params?.運 ?? 3) - 3) * 0.04; // キャラシートの「運」（マスク）
  v += master._gearSurvive || 0; // 防具・お守り
  if (ctx.terrainMatch) v += p.terrain * h.perTerrain;
  if (ctx.guarded) v += 0.35; // 自陣の英霊が庇える
  v += techMystery(master).def * MYSTERY.def.surviveMul; // 達人の防戦：英霊との差を少し埋める
  return r2(clamp(v, 0.05, 0.9));
}

export { r2, clamp };
