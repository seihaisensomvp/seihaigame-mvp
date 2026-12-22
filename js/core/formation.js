// =============================================================
// formation.js — 隊列（前衛・後衛）
//   ふつうは英霊が前衛で戦い、マスターはときどき割り込むだけ。
//   「マスターを強化して戦わせる」英霊（支援スキル持ち）と組むと、
//   マスターが前衛に立ち、英霊は後衛から強化・援護射撃をする。
//   敵の攻撃はまず前衛のマスターに向かう（素早い敵は回り込んで後衛を狙う）。
//   DOMには触れない。engine.js から api を受け取って動く。
// =============================================================
import { FORMATION as FM, FORT, TACTICS } from '../data/drama.js';
import * as ART from './arts.js';
import { COMBAT, PHASE } from '../data/rules.js';
import { humanVsServantGap } from './calc.js';
import { payCurse } from './mystic.js';
import * as EQ from './equipment.js';
import * as SIG from './signature.js';
import { terrainOk, diffOf, tacticOf, TACTIC_FILTER } from './drama.js';

const r2 = (n) => Math.round(n * 100) / 100;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** 英霊の「支援」の強さ（マスターを強化する力）。0 なら前衛交代はできない */
export function supportOf(s) {
  if (s.support) return s.support;
  const sk = s.skills.find((k) => FM.supportSkills.some((n) => k.name.includes(n)));
  return sk ? sk.value || 3 : 0;
}
/** マスターが前衛に立てるか */
export function canFront(f) {
  const sp = supportOf(f.servant);
  return sp > 0 && f.alive && f.masterAlive && !f.split && f.activity === '戦争' && (f.master.prof.body >= FM.frontMinBody || sp >= 4);
}
/** いまの隊列：'master'（マスター前衛）か 'servant'（英霊前衛） */
export function formationOf(state, f) {
  if (!canFront(f) || f._fellBack) return 'servant';
  if (f.id === state.playerId) {
    const t = tacticOf(state, f);
    if (t === TACTICS.マスター前衛) return 'master';
    if (t === TACTICS.英霊前衛) return 'servant';
  }
  return f.servant.formation === '英霊前衛' ? 'servant' : 'master';
}
const fortMul = (f) => (f.location === f.home && f.fort ? 1 + f.fort * FM.fortAtkPer : 1);
export { fortMul as masterFortMul };

/** 前衛マスターの攻撃力（体術も効く） */
export const frontPower = (m) => r2(Object.entries(FM.pow).reduce((s, [k, w]) => s + (m.prof[k] || 0) * w, 0) + ART.artPow(m)); // 戦闘術
const unitOf = (f) => ({ hp: f.sHp, maxHp: f.sMaxHp, manaShort: f.tags.includes('魔力不足') || f.tags.includes('枯渇'), combat: f.sc.combat });

/** 戦闘の始め：隊列をログに出す */
export function formationStart(state, area, a, b, api) {
  for (const f of [a, b]) {
    f._fellBack = false;
    if (formationOf(state, f) !== 'master') continue;
    const sp = supportOf(f.servant);
    api.emit(state, FM.talk.form, {}, api.varsOf(state, f, f === a ? b : a, area), 'narr',
      `隊列：マスター前衛（支援${sp}）／ 前衛マスターの攻撃力${frontPower(f.master)}×強化${r2(1 + sp * FM.powPerSupport)} ／ 受けるダメージ×${r2(Math.max(FM.guardMin, FM.guardBase - sp * FM.guardPerSupport))}`,
      { factions: [a.id, b.id] });
  }
}

/** マスター前衛の手番：マスターが攻撃し、後衛の英霊が強化・援護射撃 */
export function masterFrontAction(state, area, f, def, used, isAmbush, api) {
  const { rng } = state;
  const sp = supportOf(f.servant);
  const vars = api.varsOf(state, f, def, area);
  // 後衛の宝具：マスターを英霊の域へ引き上げる
  const np = f.servant.noblePhantasms[0];
  const npCost = r2((f.sc.mana.costs.np || 20) * FM.npManaMul);
  if (np && !used[f.id].np && !used[f.id].frontNP && f.mana + Math.max(0, f.svMana) >= npCost && (rng.chance(FM.npChance) || f.mHp / f.mMaxHp < 0.4)) {
    used[f.id].np = true; used[f.id].frontNP = true; state._npUsed = true;
    api.spendMana(state, f, npCost);
    api.emit(state, FM.talk.np, {}, { ...vars, np: np.name }, 'narr', `宝具：前衛マスターの攻撃×${FM.npBoost}（この戦いの間）／ 魔力−${npCost}`, { factions: [f.id, def.id], important: true });
    api.intelEvent(state, def, f, 'np', { inPerson: true });
  }
  // マスターの攻撃
  const gap = humanVsServantGap(f.master, unitOf(def), { ambush: isAmbush, terrainMatch: terrainOk(f.master, area), support: sp });
  gap.value = r2(Math.min(1, gap.value + EQ.gearFx(f, 'spirit'))); // 霊体に効く武器
  const DF = diffOf(state);
  const dm = f.id === state.playerId ? DF.playerAtk : def.id === state.playerId ? DF.enemyAtk : 1;
  const mul = r2((1 + sp * FM.powPerSupport) * (used[f.id].frontNP ? FM.npBoost : 1) * fortMul(f) * PHASE[state.phase].combatMul * dm * (used[f.id].boost || 1));
  const pow = r2(frontPower(f.master) + EQ.gearFx(f, 'atk')); // 装備の武器
  const v = r2(rng.range(...COMBAT.dmgVariance));
  const dmg = Math.max(1, Math.round((pow * gap.value * mul * v - def.sc.combat.def * FM.defMul) * SIG.bindMasterDealt(state, f))); // 呪縛：縛られたマスター（156節）
  const curse = payCurse(f); // 呪術：使うたびに身体を削る
  def.sHp = Math.max(0, def.sHp - dmg);
  api.emit(state, FM.talk.hit, {}, vars, 'narr',
    `${curse ? `呪術の代償：マスターの生命−${curse} / ` : ''}前衛マスターの攻撃 ${dmg} = 攻撃力${pow}×通り具合${gap.value}[${gap.breakdown.map(([k, x]) => `${k}${typeof x === 'number' && x >= 0 ? '+' : ''}${x}`).join(' ')}]×倍率${mul}×乱数${v} − 防${def.sc.combat.def}×${FM.defMul} / ${def.servant.class} 残霊基${def.sHp}`,
    { factions: [f.id, def.id] });
  if (def.sHp <= 0) return;
  // 後衛の英霊の援護射撃
  if (rng.chance(FM.backShotChance)) {
    const d2 = Math.max(1, Math.round(f.sc.combat.atk * 1.6 * FM.backShot * rng.range(0.8, 1.2) - def.sc.combat.def * 0.5));
    def.sHp = Math.max(0, def.sHp - d2);
    api.emit(state, FM.talk.shot, {}, vars, 'narr', `後衛の援護 ${d2}ダメージ / ${def.servant.class} 残霊基${def.sHp}`, { factions: [f.id, def.id] });
  }
}

/** 前衛マスターへの攻撃：英霊が受けたダメージを、前衛のマスターが（軽減して）受け止める */
export function redirectToFront(state, area, def, atk, lost, api) {
  if (lost <= 0 || formationOf(state, def) !== 'master') return;
  const { rng } = state;
  const vars = api.varsOf(state, def, atk, area);
  if (atk._npWide) { // 範囲の宝具：後衛の英霊も、前衛のマスターも巻き込まれる
    const g0 = Math.max(FM.guardMin, FM.guardBase - supportOf(def.servant) * FM.guardPerSupport);
    const md0 = Math.max(1, Math.round(lost * g0));
    def.mHp = Math.max(0, def.mHp - md0);
    api.log(state, 'narr', `宝具の奔流は隊列ごと呑み込んだ。前衛の${def.master.name}も巻き込まれる。`, `範囲宝具：英霊${lost}・マスター${md0}（生命${def.mHp}/${def.mMaxHp}）`, { factions: [def.id, atk.id] });
    if (def.mHp <= 0) { def.masterAlive = false; api.emit(state, FM.talk.down, {}, vars, 'narr', `${def.master.name} 死亡`, { factions: [def.id, atk.id], important: true }); api.becomeStray(state, def); }
    else if (def.mHp / def.mMaxHp < FM.fallBackAt) def._fellBack = true;
    return;
  }
  const by = clamp(FM.bypass + (atk.sc.combat.spd - def.sc.combat.spd) * FM.bypassPerSpd + (FM.bypassClass[atk.servant.class] || 0), 0.05, 0.7);
  if (rng.chance(by)) { api.emit(state, FM.talk.bypass, {}, vars, 'narr', `回り込み（${r2(by)}）：後衛の英霊が${lost}ダメージ`, { factions: [def.id, atk.id] }); return; }
  def.sHp += lost; // 英霊は無傷、代わりにマスターが受ける
  const g = Math.max(FM.guardMin, FM.guardBase - supportOf(def.servant) * FM.guardPerSupport);
  const md = Math.max(1, Math.round(lost * g * EQ.gearFx(def, 'guard') * SIG.humanSlayer(atk) * (1 - ART.techMystery(def.master).def) * SIG.bindMasterTaken(state, def))); // 防具・生身の人間への特攻・達人の防戦
  def.mHp = Math.max(0, def.mHp - md);
  api.emit(state, FM.talk.guard, {}, vars, 'narr', `前衛のマスターが受けた：${lost}×${r2(g)} = ${md} ／ ${def.master.name} 生命${def.mHp}/${def.mMaxHp}`, { factions: [def.id, atk.id] });
  if (def.mHp <= 0) {
    def.masterAlive = false;
    api.emit(state, FM.talk.down, {}, vars, 'narr', `${def.master.name} 死亡`, { factions: [def.id, atk.id], important: true });
    api.becomeStray(state, def);
  } else if (def.mHp / def.mMaxHp < FM.fallBackAt) {
    def._fellBack = true;
    api.emit(state, FM.talk.fallBack, {}, vars, 'narr', '隊列：英霊前衛に交代', { factions: [def.id, atk.id] });
  }
}

// 戦い方の選択肢：前衛交代できる時だけ「マスターが前衛に立つ／英霊を前に出す」を出す
TACTIC_FILTER.fn = (state, f, k) => {
  if (k !== 'マスター前衛' && k !== '英霊前衛') return true;
  if (!canFront(f)) return false;
  const def = f.servant.formation === '英霊前衛' ? 'servant' : 'master';
  return k === 'マスター前衛' ? def === 'servant' : def === 'master';
};
