// =============================================================
// drama.js — 戦意・因縁・マスター戦・別行動・地の利・陣地・使い魔・情報網・
//   睡眠・成長・監督役との関係・親愛（恋愛／友情）・容姿・プロローグ・エンディング
//   engine.js から「api」（ログを書く道具一式）を受け取って動く。DOMには触れない。
// =============================================================
import { RNG } from './rng.js';
import { pickScene } from './scenes.js';
import * as WHINT from '../data/scenes/wishHint.js'; // 召喚の前の願い（にじませる・作者 OK 12-17）
import { uniqueScene } from './svUnique.js';
import * as SB from './sealBoost.js';
import * as EC from './extraClass.js';
import { sealSpeech } from '../data/miseba.js';
import * as RL from './ruler.js';
import { WILL, WILL_TIERS, FIX, FIX_TALK, MDUEL, SPLIT, FIELD, FORT, FAMILIAR, NETWORK, SLEEP, GROWTH, OVREL, AFFECTION, PROLOGUE, ENDINGS, DIFFICULTY, FANS, TUTORIAL, TAKEOVER, TACTICS, FAME, DISCIPLE, DISCIPLE_NEED, MCOMBAT, NP_DRAMA } from '../data/drama.js';
import { PPD, BOND, OVERSEER, LOCATION_TAG_RULES, POLICIES, COMBAT, STRATEGY, ACTIVITY } from '../data/rules.js';
import { fitsStrategy } from './strategy.js';
import * as MY from './mystic.js';
import * as FT from './fate.js';
import * as SIG from './signature.js';
import { registerChoice, queueDecision, activateDecision, CHOICE_HOOKS } from './choices.js';
import { PROLOGUE_NOVEL, CHAPTER, NIGHT_THOUGHT, SUMMON_FIRST, SUMMON_KEYS } from '../data/novel.js';
import { NP_TALK } from '../data/chat.js';
import * as MS from './masterSheet.js';
import * as EQ from './equipment.js';
import { returnCompanionGear, compWeapon } from './compGear.js';
import * as ART from './arts.js';
import * as CA from './classActs.js';
import { EXTRA_ROLES as MS_ROLES } from '../data/masterSheet.js';
import { ageGroupOf } from '../data/rules.js';
import { normalizeMaster } from './parser.js';
import { computeMaster } from './calc.js';
import { companionParam, companionActive, fameOf, knowsLegend } from './intel.js';
import { parseAlign, frelAdd, frelGet, pactOf, bondTier, tierOf, thinkingOf } from './bond.js';
import { inferToneTags, pickTemplate, render, muteSpeech, isBerserkServant, safeLook, whoNote, loreSentences, masterSpeech, isMasterVoiceServant, politeSpeech, isPoliteServant } from './dialogue.js';
// 話し手を後から付けた台詞にも、マスターへの話し方・丁寧な口調の直しを（ふだんは log() の中で行う）
const voiceFix = (t, f) => politeSpeech(masterSpeech(t, () => (isMasterVoiceServant(f.servant) ? f.servant : null)), () => (isPoliteServant(f.servant) ? f.servant : null));
import * as WM from './warmth.js';
import { isMagus, fatiguePenalty, fatigueOf, warLoving } from './life.js';
import { registerDecision, HOOKS, playerOf, bondAtLeast, hasSkill, isGood, isEvil, visibleEnemies, labelOf } from './decisions.js';
import { shortestPath } from './mapgen.js';
import * as AR from './arcana.js';
import { wayClutch, wayPress } from './way.js';
import { vowEnding } from './vow.js';
import { wishEnding, riftMul } from './wish.js';
import { turnEnding, turnAtk, turnDef, turnNpSealed, TURN_HOOKS } from './turn.js';
import { forteOf, learnFromMaster, dots4 } from './skills.js';
import { npcEscape, markSeen } from './skillcheck.js'; // 技能チェック「逃げる」：NPCも使う // 技能：英霊の得意技能・師から教わる
import { cmdAtk, cmdDef, tacticsLv, dots, tacOk, tacOptions, tacBegin, tacAtk, tacDef, CMD_TACTICS } from './command.js'; // 指揮（戦術・連携）
import * as NT from './night.js'; // 眠る夜の場面（Ver.0.50.0 S4-A）
/** 兵法・統率を授けられる英霊（スキルに兵法・カリスマ・建国・軍略・使節、または教える分野に統率） */
export const commanderServant = (sv) => (sv?.skills || []).some((k) => /兵法|カリスマ|建国|軍略|使節/.test(k.name)) || (sv?.teach || []).includes('統率');

const r2 = (n) => Math.round(n * 100) / 100;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const toneOf = (f) => inferToneTags(f.servant);
const distOf = (state, a, b) => { const p = shortestPath(state.map, a, b); return p ? p.length - 1 : 99; };
const areaOf = (state, f) => state.map.byId[f.location];
/** 台詞用の差し込み（英霊の一人称・語尾つき） */
function V(state, api, a, b = null, area = null, more = {}) {
  return { ...api.varsOf(state, a, b, area || (a && areaOf(state, a))), '1st': a?.servant.tone.firstPerson, end: a ? state.rng.pick(a.servant.tone.endings) : '', ...more };
}
function say(state, api, list, f, vars, kind = 'narr', detail = '', extra = {}) {
  return api.emit(state, list, { tone: f ? toneOf(f) : [] }, vars, kind, detail, extra);
}

// =============================================================
// 戦意
// =============================================================
export function initWill(f) {
  const m = f.master; const s = f.servant;
  let mv = WILL.personality[m.personality] ?? 55;
  mv += (m.sheet?.extraRoles || []).reduce((a, r) => a + (MS_ROLES[r]?.will || 0), 0) + (m.sheet?.fate?.type === '復讐' ? 5 : 0) + (MS.paramOf(m, '心') - 3) * 3; // 追加ロール・運命・心（マスク）
  if (m.origin === '巻き込まれ') mv += WILL.involved;
  const sv = 55 + inferToneTags(s).reduce((a, t) => a + (WILL.tone[t] || 0), 0) + (s.class === 'バーサーカー' ? WILL.berserker : 0);
  f.will = f.willBase = Math.round(clamp(f.masterAlive ? (mv + sv) / 2 : sv, 10, 95));
}
export const willTier = (v) => tierOf(WILL_TIERS, v ?? 50);
export function willChange(f, d) { if (f.will !== undefined) f.will = Math.round(clamp(f.will + d, 0, 100)); }

/** 相手を前にした時の戦意（属性・クラス相性・強さの雰囲気・霊基・因縁） */
export function willVs(state, f, foe) {
  let v = f.will ?? 55; const notes = [];
  const A = parseAlign(f.servant.alignment); const B = parseAlign(foe.servant.alignment);
  if ((A.good > 0 && B.good < 0) || (A.good < 0 && B.good > 0)) { v += WILL.goodVsEvil; notes.push('属性が相容れない'); }
  else if (A.law * B.law < 0) { v += WILL.lawVsChaos; notes.push('秩序と混沌'); }
  const ce = WILL.classEdge[f.servant.class]?.[foe.servant.class] || 0;
  if (ce) { v += ce; notes.push(`クラス相性${ce > 0 ? '+' : ''}${ce}`); }
  const ratio = (foe.sc.power.value * (foe.sc.spirit || 1)) / (f.sc.power.value * (f.sc.spirit || 1));
  const brave = toneOf(f).includes('狂気') || f.master.personality === '好戦' || SIG.mindGuard(f); // 勇猛・仏門の加護のスキルも（精神への干渉に強い。150節）
  if (ratio > 1.15) { const d = Math.round((ratio - 1) * WILL.strongerPer * (brave ? 0.5 : 1)); v -= d; notes.push(`格上の気配−${d}`); }
  else if (ratio < 0.85) { v += WILL.weakerBonus; notes.push(`格下の気配+${WILL.weakerBonus}`); }
  if (f._grumpy) { v += SIG.SK153.grumpyWill; notes.push(`酒が切れて荒れている+${SIG.SK153.grumpyWill}`); } // 酒豪（153節）
  const hpR = f.sHp / f.sMaxHp;
  if (hpR < 0.7) { const d = Math.round((1 - hpR) * WILL.lowHp); v -= d; notes.push(`消耗−${d}`); }
  const fx = fixOn(f, foe.id);
  if (fx > 0) { const d = Math.round(fx * WILL.fixPer); v += d; notes.push(`因縁+${d}`); }
  return { v: Math.round(clamp(v, 0, 100)), notes };
}
/** 遭遇率への上乗せ（戦意が高い同士はぶつかりやすく、低い同士はすれ違う） */
export function willEncounter(state, a, b) {
  const w = willVs(state, a, b).v + willVs(state, b, a).v - 100;
  const fx = fixOn(a, b.id) >= FIX.huntAt || fixOn(b, a.id) >= FIX.huntAt ? FIX.encounter : 0;
  return r2(w * WILL.encounterPer + fx);
}

/** 戦闘の始まり：戦意・地の利を計算してログに出す。戦意が低い側は戦わずに退くことがある（退いた陣営を返す） */
export function battleStart(state, area, a, b, ambusher, api) {
  const wa = willVs(state, a, b); const wb = willVs(state, b, a);
  state._will = { [a.id]: wa.v, [b.id]: wb.v };
  const fa = fieldInfo(state, a, area); const fb = fieldInfo(state, b, area);
  api.log(state, 'system', `戦意：${api.S(a)} ${wa.v}（${willTier(wa.v)}）／ ${api.S(b)} ${wb.v}（${willTier(wb.v)}）`,
    `${a.servant.class}：${wa.notes.join('・') || '特になし'}｜${b.servant.class}：${wb.notes.join('・') || '特になし'}${fa.notes.length || fb.notes.length ? ` ／ 地の利 ${a.servant.class}[${fa.notes.join('・') || 'なし'}] ${b.servant.class}[${fb.notes.join('・') || 'なし'}]` : ''}`,
    { factions: [a.id, b.id] });
  // 要塞以上の陣地：踏み込んだ敵に自動の罠
  for (const [x, y] of [[a, b], [b, a]]) {
    if (x.location === x.home && FORT.levels[x.fort || 0].trap && y.sHp > 0) {
      y.sHp = Math.max(1, y.sHp - FORT.trapDmg);
      api.log(state, 'narr', `${api.S(y)}が踏み込んだ瞬間、陣地に張り巡らされた仕掛けが牙をむいた。`, `陣地（${FORT.levels[x.fort].name}）の罠：${FORT.trapDmg}ダメージ`, { factions: [x.id, y.id] });
    }
  }
  // 戦意が低すぎる側は、戦わずに退こうとする（奇襲された側は逃げる暇がない）
  const cands = [[a, wa.v, b], [b, wb.v, a]].filter(([x, v]) => v < WILL.fleeAt && x !== (ambusher === a ? b : ambusher === b ? a : null) && x !== ambusher)
    .sort((p, q) => p[1] - q[1]);
  if (!cands.length || state._toEnd || state.duel && [a.id, b.id].includes(state.duel.a) && [a.id, b.id].includes(state.duel.b)) return null;
  const [x, , y] = cands[0];
  if (x.id === state.playerId && state.encOrder?.at === state.phaseIndex && ['fight', 'ambush'].includes(state.encOrder.mode)) return null; // 主人公が挑んだ
  // NPCが主人公から退く時：いちばん成功しやすい技能を使う（SKILLCHECK_DRAFT 第5節）。失敗すれば戦いになる
  if (x.id !== state.playerId && y.id === state.playerId) {
    const ne = npcEscape(state, x, y, api.S);
    if (ne) {
      if (!ne.ok) { api.log(state, 'system', `${x.master.name}の陣営は退こうとしたが、果たせなかった。`, `技能チェック【${ne.name}】段階${ne.lv} 対 難しさ${ne.d}：失敗`, { factions: [x.id, y.id] }); return null; }
      markSeen(x, ne.name);
      if (ne.help) api.intelEvent(state, y, x, 'contact', { amount: 0.8, inPerson: true }); // 相手の英霊が手を貸した：手の内が見える
      api.log(state, 'narr', ne.line, `技能チェック【${ne.name}】段階${ne.lv}${ne.help ? `＋手伝い${ne.help.add}` : ''} 対 難しさ${ne.d}`, { factions: [x.id, y.id] });
      api.retreat(state, x); willChange(x, WILL.delta.retreat / 2);
      return x;
    }
  }
  const p = r2(clamp(clamp(0.5 + x.sc.combat.spd * 0.04, 0.2, 0.9) * SIG.npcFleeMul(state, x) + SIG.aweFlee(x, y), 0, 0.95)); // 征夷の将：威光に怯えて逃げる（154節） // 傍若無人：逃げを嫌う（153節）
  if (!state.rng.chance(p)) return null;
  say(state, api, FIX_TALK.flee, x, V(state, api, x, y, area), 'narr', `戦意${state._will[x.id]}＜${WILL.fleeAt}：戦わずに離脱（${p}）`, { factions: [x.id, y.id] });
  api.retreat(state, x);
  willChange(x, WILL.delta.retreat / 2);
  return x;
}

/** 撤退する相手を追いかける（戦意が高い・因縁がある） */
export function pursuit(state, fromArea, fled, foe, api) {
  if (!foe.alive || foe.sHp <= 0 || !fled.alive || fled.sHp <= 0) return;
  if (foe.sHp / foe.sMaxHp < 0.3) return;
  const w = willVs(state, foe, fled).v; const fx = fixOn(foe, fled.id) >= FIX.huntAt;
  if (w < WILL.pursueAt && !fx) return;
  const ma = SIG.tracePursue(state, foe, fled, api); // 臣下の技：追うと決めた時に馬超の追い足（+20%）
  const p = r2(clamp((w - 50) / WILL.pursueDiv + (fx ? 0.2 : 0) + ma, 0.05, 0.85));
  const vars = V(state, api, foe, fled, fromArea);
  if (!state.rng.chance(p)) { if ([foe.id, fled.id].includes(state.playerId)) say(state, api, FIX_TALK.pursueFail, foe, vars, 'narr', `追撃失敗（${p}）`, { factions: [foe.id, fled.id] }); return; }
  foe.location = fled.location;
  const dmg = Math.max(1, Math.round(foe.sc.combat.atk * 1.6 * WILL.pursueDmg * state.rng.range(0.8, 1.2) * SIG.tracePursuedDmg(fled) - fled.sc.combat.def * 0.5)); // 臣下の技：張飛の殿
  fled.sHp = Math.max(0, fled.sHp - dmg);
  if (fled.sHp <= 0) fled.killedBy = foe.id;
  say(state, api, FIX_TALK.pursue, foe, vars, 'narr', `追撃（戦意${w}${fx ? '・因縁' : ''} / ${p}）：${dmg}ダメージ → ${fled.servant.class} 残霊基${fled.sHp}`, { factions: [foe.id, fled.id] });
}

/** 戦闘の後：大きな傷・撤退・勝利で戦意と因縁が動く。hpBefore は { id: 戦闘前の霊基 } */
export function afterBattle(state, area, a, b, hpBefore, api) {
  for (const [x, y] of [[a, b], [b, a]]) {
    const dr = (hpBefore[x.id] - Math.max(0, x.sHp)) / x.sMaxHp;
    if (x.alive && x.sHp > 0 && dr >= FIX.hitAt) {
      willChange(x, WILL.delta.heavyHit);
      addFix(state, x, y, 'servant', FIX.hitGain * (dr / 0.5), `霊基の${Math.round(dr * 100)}%を削られた`, api);
    }
    if (x.alive && x.sHp > 0 && x.location !== area.id) {
      willChange(x, WILL.delta.retreat);
      if (toneOf(x).some((t) => ['尊大', '武骨'].includes(t))) addFix(state, x, y, 'servant', FIX.retreatProud, '退かされた屈辱', api);
    }
    if (y.sHp <= 0 && x.alive && x.sHp > 0) { willChange(x, WILL.delta.win); x.respect = (x.respect || 0) + DISCIPLE.respect.kill; }
    else if (x.alive && x.sHp > 0 && y.sHp > 0 && y.location !== area.id && x.location === area.id) x.respect = (x.respect || 0) + DISCIPLE.respect.win; // 相手を退けた
    if (x.alive && y.alive && x.sHp > 0 && y.sHp > 0 && x.location === y.location) willChange(x, WILL.delta.draw);
  }
  // 主人公と戦った相手への親愛は下がる（因縁が「好敵手」なら少し上がる）
  const me = [a, b].find((f) => f.id === state.playerId); const other = me && (me === a ? b : a);
  if (me && other) {
    const respect = fixOn(other, me.id) >= FIX.logAt;
    affGain(state, `S:${other.id}`, respect ? 2 : AFFECTION.fight, respect ? '好敵手' : '刃を交えた', api);
    affGain(state, `M:${other.id}`, AFFECTION.fight, '刃を交えた', api);
  }
}

// =============================================================
// 因縁（執着）
// =============================================================
export const FIX_TALK_CHASE = FIX_TALK.chaseLog;
export const fixOn = (f, id) => { const r = f.fix?.[id]; return r ? Math.max(r.s || 0, r.m || 0) : 0; };
function fixTendency(f, who) {
  if (who === 'servant') {
    const o = f.servant.obsession; if (o && FIX.tendency[o]) return FIX.tendency[o];
    return Math.max(1, ...toneOf(f).map((t) => FIX.toneMul[t] || 1));
  }
  const o = f.master.obsession; if (o && FIX.tendency[o]) return FIX.tendency[o];
  return FIX.personalityMul[f.master.personality] ?? 1;
}
FT.FATE_HOOK.addFix = (...a) => addFix(...a); FT.FATE_HOOK.giveItem = (...a) => EQ.giveItem(...a);
export function addFix(state, f, target, who, amount, why, api) {
  if (!target || target === f) return;
  f.fix ||= {};
  const rec = f.fix[target.id] ||= { s: 0, m: 0, why: '' };
  const key = who === 'servant' ? 's' : 'm';
  const before = fixOn(f, target.id);
  const gain = Math.round(amount * fixTendency(f, who));
  if (gain <= 0) return;
  rec[key] = clamp((rec[key] || 0) + gain, 0, 100); rec.why = why;
  const after = fixOn(f, target.id);
  if (before < FIX.logAt && after >= FIX.logAt) {
    const list = who === 'servant' ? FIX_TALK.servant : amount === FIX.talkRival ? FIX_TALK.interest : FIX_TALK.master;
    say(state, api, list, f, V(state, api, f, target), 'fix', `因縁：${who === 'servant' ? f.servant.class : f.master.name}→${target.servant.class}陣営 ${before}→${after}（${why}）`, { factions: [f.id, target.id] });
  }
}
/** 執着している相手（追いかける対象） */
export function fixTarget(state, f) {
  if (!f.fix) return null;
  const list = Object.entries(f.fix).map(([id, r]) => ({ t: state.factions.find((x) => x.id === id), v: Math.max(r.s || 0, r.m || 0) }))
    .filter((x) => x.t?.alive && !x.t.hidden && x.v >= FIX.huntAt).sort((p, q) => q.v - p.v);
  return list[0]?.t || null;
}

// =============================================================
// マスター戦
// =============================================================
export function masterPower(f, area) {
  const p = f.master.prof;
  let v = p.magic * 1.5 + p.body * 1.3 + p.scheme * 0.6 + p.ambush * 0.4 + (f.master.circuits?.quality ?? 2) * 0.8
    + MS.perkLv(f.master, '銃火器') * 0.8 + MS.perkLv(f.master, '武器術') * 0.5 // パーク（マスク）
    + EQ.gearFx(f, 'atk') + EQ.gearFx(f, 'human') // 装備（銃は人間に強い）
    + ART.artPow(f.master, f); // 戦闘術（得物が合うと×1.3）
  if (area && terrainOk(f.master, area)) v += MDUEL.terrainBonus;
  v += MY.masterPower(f, area).v; // 魔術属性・系統・起源・異能
  return r2(v * fatiguePenalty(f).master);
}
export const canMasterDuel = (state, a, b) => a.masterAlive && b.masterAlive && a.alive && b.alive && !a.split && !b.split
  && a.activity === '戦争' && b.activity === '戦争' && a.location === b.location && !a.retired && !b.retired;
/**
 * マスターの戦う機会の倍率（MCOMBAT）：戦闘力が平均より高いほど前に出て、弱いほど英霊の後ろに下がる
 *   1（平均 ref）→ 強いと最大 maxMul、weakAt 以下で weakMul
 */
export function masterFightMul(f, area = null) {
  const M = MCOMBAT; const pow = masterPower(f, area);
  if (pow >= M.ref) return r2(Math.min(M.maxMul, 1 + (pow - M.ref) * M.perPow));
  return r2(Math.max(M.weakMul, 1 - ((M.ref - pow) / (M.ref - M.weakAt)) * (1 - M.weakMul)));
}
/** AIのマスターがマスター戦を仕掛けるか（自分の方が強い時。好戦的なら仕掛けやすく、強いマスターは好戦でなくても仕掛ける） */
export function aiMasterDuel(state, a, b) {
  if (!canMasterDuel(state, a, b)) return null;
  for (const [x, y] of [[a, b], [b, a]]) {
    if (x.id === state.playerId) continue;
    const px = masterPower(x);
    if (px / Math.max(1, masterPower(y)) < MDUEL.aiRatio) continue;
    const ch = x.master.personality === '好戦' ? MDUEL.aiChance * masterFightMul(x)
      : x.master.personality === '慎重' ? 0 : Math.min(MCOMBAT.duelMax, Math.max(0, (px - MCOMBAT.strongAt) * MCOMBAT.duelPer));
    if (ch > 0 && state.rng.chance(ch)) return [x, y];
  }
  return null;
}
/** 弱いマスターは英霊の後ろに下がる（主人公に一度だけ） */
export function sayWeak(state, f, area, api) { say(state, api, MCOMBAT.talk.weak, f, V(state, api, f, null, area), 'narr', `戦闘力${masterPower(f, area)}：弱いマスターは前に出にくい（介入率×${masterFightMul(f, area)}）`, { factions: [f.id] }); }
/** 戦闘の最中に、強いマスターが敵のマスターを直接狙う（engine.js の介入から呼ぶ）。狙ったら true */
export function masterAim(state, area, f, foe, api) {
  const M = MCOMBAT; const { rng } = state;
  if (!foe.masterAlive || foe.split || foe.activity !== '戦争' || foe.location !== f.location) return false;
  const pow = masterPower(f, area);
  if (pow < M.strongAt) return false;
  const ch = r2(Math.min(M.aimMax, (pow - M.strongAt + 1) * M.aimPer));
  if (!rng.chance(ch)) return false;
  const v = V(state, api, f, foe, area);
  say(state, api, M.talk.aim, f, v, 'narr', `マスター狙い（戦闘力${pow}・確率${ch}）`, { factions: [f.id, foe.id], area: area.id });
  if (foe.alive && rng.chance(M.aimGuard)) { say(state, api, M.talk.aimGuard, f, v, 'narr', `${foe.servant.class}が主を庇った（${M.aimGuard * 100}%）`, { factions: [f.id, foe.id] }); return true; }
  const dmg = Math.max(1, Math.round((pow * rng.range(M.aimDmg[0], M.aimDmg[1]) - foe.master.prof.body * MDUEL.bodyDef) * EQ.gearFx(foe, 'guard') * ART.artGuard(foe.master)));
  foe.mHp = Math.max(1, foe.mHp - dmg); // 乱戦の中の一撃なので、これだけでは倒れない
  noticeArt(state, foe.id, f, api); artGrow(state, f, ART.ART_XP.aimHit, '敵のマスターを狙った', api); // 技を見られる・武術の経験
  say(state, api, M.talk.aimHit, f, v, 'narr', `${dmg}ダメージ → ${foe.master.name} 生命${foe.mHp}/${foe.mMaxHp}（この一撃では倒れない）`, { factions: [f.id, foe.id] });
  addFix(state, foe, f, 'master', FIX.masterHit / 2, 'マスターを狙われた', api);
  return true;
}
/** 敵のマスターの武術を見た（主人公が新しく知った時は《判明》の行） */
export function noticeArt(state, obsId, f, api) {
  const label = ART.seeArt(state, obsId, f);
  if (label && obsId === state.playerId) api.log(state, 'pref', `《判明》${f.master.name}の武術：${label}`, ART.artNote(f.master), { factions: [obsId] });
}
/** 武術の経験を足す（開花・段位が上がればログ。core/arts.js gainArtXp） */
export function artGrow(state, f, amount, why, api) {
  return ART.gainArtXp(state, f, amount, why, (list, vars, detail) => api.emit(state, list, {}, { ...V(state, api, f), ...vars }, 'growth', detail, { factions: [f.id], important: true }));
}
/** マスター戦の描写の選び分け：銃を持つ→hitGun／戦闘術か、魔術より体術が上→hitBody／それ以外→hit（魔術） */
function duelStyle(f) {
  const u = f.gear?.武器; const tags = (u && EQ.itemOf(f, u)?.tags) || [];
  if (tags.includes('銃')) return 'hitGun';
  if (f.master.art || f.master.prof.body > f.master.prof.magic || (tags.includes('近接') && !tags.includes('魔術'))) return 'hitBody';
  return 'hit';
}
export function masterDuel(state, area, a, b, api) {
  const { rng } = state;
  for (const x of [a, b]) x.record.mFights = (x.record.mFights || 0) + 1; // マスター自身が戦った（転機のきっかけ「マスターが戦った後」）
  const pa = r2(masterPower(a, area) + MY.duelPlus(a.master)); const pb = r2(masterPower(b, area) + MY.duelPlus(b.master)); // 魔術特性「束縛」：縫い止めて有利に
  say(state, api, MDUEL.talk.start, a, V(state, api, a, b, area), 'narr', `マスター戦：${a.master.name} 力${pa} vs ${b.master.name} 力${pb}`, { factions: [a.id, b.id], area: area.id });
  let result = null;
  for (let round = 1; round <= MDUEL.rounds && !result; round++) {
    const order = rng.chance(Math.min(0.95, Math.max(0.05, pa / (pa + pb) + ART.artReach(a) - ART.artReach(b)))) ? [[a, b, pa], [b, a, pb]] : [[b, a, pb], [a, b, pa]]; // 戦闘術の間合い（刀・槍は先手を取りやすい）
    for (const [x, y, px] of order) {
      if (y.alive && EC.isShielder(y) && EC.vowGuard(state, y, x, api)) { result = 'intervene'; break; } // シールダー：守りの誓い（必ず割って入る）
      if (rng.chance(MDUEL.interveneChance) && y.alive) { say(state, api, MDUEL.talk.intervene, y, V(state, api, y, x, area), 'narr', `${y.servant.class}が主を庇った`, { factions: [x.id, y.id] }); result = 'intervene'; break; }
      // 戦闘術：受け流して打ち返す（カウンター）
      if (rng.chance(ART.artCounter(y.master))) {
        const cd = Math.max(1, Math.round((masterPower(y, area) * rng.range(0.4, 0.8) - x.master.prof.body * MDUEL.bodyDef) * EQ.gearFx(x, 'guard') * ART.artGuard(x.master)));
        x.mHp = Math.max(0, x.mHp - cd);
        say(state, api, ART.artLines('counter', y.master), y, V(state, api, y, x, area, { art: y.master.art.name }), 'narr', `戦闘術「${ART.artLabel(y.master.art)}」の返し技：${cd}ダメージ → ${x.master.name} 生命${x.mHp}/${x.mMaxHp}`, { factions: [x.id, y.id] });
        if (x.mHp <= 0) { x.mHp = 1; } // 返し技だけでは倒れない（次の手で決まる）
        continue;
      }
      const brk = rng.chance(ART.artBreak(x.master)); // 戦闘術：構えを崩して一撃を重くする
      const dmg = Math.max(1, Math.round((px * rng.range(0.6, 1.3) * MDUEL.dmgMul - y.master.prof.body * MDUEL.bodyDef) * (brk ? 1.4 : 1)));
      y.mHp = Math.max(0, y.mHp - Math.max(1, Math.round(dmg * EQ.gearFx(y, 'guard') * ART.artGuard(y.master)))); // 防具・戦闘術の守り
      if (brk) say(state, api, ART.artLines('brk', x.master), x, V(state, api, x, y, area, { art: x.master.art.name }), 'narr', `戦闘術「${ART.artLabel(x.master.art)}」の崩し：一撃×1.4`, { factions: [x.id, y.id] });
      say(state, api, MDUEL.talk[duelStyle(x)], x, V(state, api, x, y, area), 'narr', `${dmg}ダメージ → ${y.master.name} 生命${y.mHp}/${y.mMaxHp}`, { factions: [x.id, y.id] });
      // 武器を持たせた同行者の加勢（core/compGear.js）
      const cw = y.mHp > 0 && companionActive(x) ? compWeapon(x) : null;
      if (cw && rng.chance(MCOMBAT.compChance)) {
        const cd = Math.max(1, Math.round(((cw.fx.atk || 0) + (cw.fx.human || 0) * 0.5) * MCOMBAT.compDmg * rng.range(0.8, 1.2) * EQ.gearFx(y, 'guard')));
        y.mHp = Math.max(0, y.mHp - cd);
        say(state, api, MCOMBAT.talk.comp, x, V(state, api, x, y, area, { item: cw.name }), 'narr', `同行者の加勢：${cd}ダメージ → ${y.master.name} 生命${y.mHp}/${y.mMaxHp}`, { factions: [x.id, y.id] });
      }
      if (y.mHp <= 0) {
        y.masterAlive = false;
        say(state, api, MDUEL.talk.kill, x, V(state, api, x, y, area), 'narr', `${y.master.name} 死亡`, { factions: [x.id, y.id], important: true });
        api.becomeStray(state, y);
        addFix(state, y, x, 'servant', 70, '主を討たれた', api);
        willChange(x, WILL.delta.duelWin); result = 'kill'; if (x.id === state.playerId) (state.achFlags ||= {}).duelWin = true; break;
      }
      if (y.mHp / y.mMaxHp < MDUEL.surrenderAt) {
        say(state, api, MDUEL.talk.surrender, x, V(state, api, x, y, area), 'narr', `${y.master.name}が退いた`, { factions: [x.id, y.id] });
        api.retreat(state, y); willChange(y, WILL.delta.duelLose); willChange(x, WILL.delta.duelWin); if (x.id === state.playerId) (state.achFlags ||= {}).duelWin = true;
        addFix(state, y, x, 'master', FIX.masterHit, 'マスター戦で敗れた', api); result = 'surrender'; break;
      }
    }
  }
  if (!result || result === 'intervene') { addFix(state, a, b, 'master', FIX.duelGain / 2, 'マスター戦', api); addFix(state, b, a, 'master', FIX.duelGain / 2, 'マスター戦', api); }
  noticeArt(state, a.id, b, api); noticeArt(state, b.id, a, api); // 拳を交えれば、相手の武術が分かる
  for (const x of [a, b]) artGrow(state, x, ART.ART_XP.duel, 'マスター戦', api); // 武術の経験
  frelAdd(state, a, b, -15);
  return result;
}

// =============================================================
// 別行動・地の利・陣地
// =============================================================
const supportOfServant = (sv) => (sv.support || sv.skills.find((k) => ['兵法指南', 'マスター強化', '強化付与'].some((n) => k.name.includes(n)))?.value || 0);
const soloOk = (f) => hasSkill(f.servant, '単独行動') || f.servant.class === 'アーチャー';
const tagsOf = (list) => list.flatMap((t) => FIELD.terrainAlias[t] || [t]);
export const terrainOk = (ch, area) => tagsOf([...(ch.favTerrain || []), ...(ch.terrainTags || [])]).some((t) => area.tags.includes(t));
export const weatherOk = (ch, state) => (ch.favWeather || []).includes(SIG.battleClimate(state)); // 天候操作で戦いの間だけ変わる（150節）
export function fieldInfo(state, f, area) {
  let atk = 1; let def = 1; const notes = [];
  if (terrainOk(f.servant, area)) { atk *= FIELD.terrainMul; notes.push('得意地形'); }
  if (weatherOk(f.servant, state)) { atk *= FIELD.weatherMul; notes.push('得意な天候'); }
  const wx = SIG.weatherFx(state, f); if (wx) { atk *= wx.atk; def *= wx.def; notes.push(wx.note); }
  if (area.owner === f.id) { atk *= FIELD.ownLeyMul; notes.push('押さえた霊地'); }
  if (f.location === f.home) {
    def *= FIELD.homeDef; notes.push('拠点');
    const hd = f.masterAlive ? MY.homeDef(f.master) : 1; if (hd !== 1) { def *= hd; notes.push('マスターの守りの術'); }
    const L = FORT.levels[f.fort || 0];
    if (f.fort) { def *= L.def; if (L.atk) atk *= L.atk; notes.push(`陣地（${L.name}）`); }
  }
  if (f.split && f.masterAlive && !soloOk(f)) { atk *= SPLIT.atkMul; def *= SPLIT.defMul; notes.push('マスター不在'); }
  if (fitsStrategy(f.servant, f.policy)) { atk *= STRATEGY.fitMul; def *= STRATEGY.fitMul; notes.push('得意な戦い方'); }
  const wc = wayClutch(state, f); if (wc) { atk *= wc.atk; def *= wc.def; notes.push(wc.note); } // 流儀を貫く覚悟（P4）
  const wp = wayPress(state, f); if (wp !== 1) { atk *= wp; notes.push('正面から押し切る'); }
  return { atk: r2(atk), def: r2(def), notes };
}
/** 1回の攻撃のダメージ倍率（攻め手の地の利×戦意 ÷ 守り手の地の利） */
export function combatMul(state, atk, def, area) {
  const A = fieldInfo(state, atk, area); const D = fieldInfo(state, def, area);
  const w = state._will?.[atk.id];
  const wm = w === undefined ? 1 : w >= WILL.atkHigh.at ? WILL.atkHigh.mul : w < WILL.atkLow.at ? WILL.atkLow.mul : 1;
  const fm = fixOn(atk, def.id) >= FIX.huntAt ? 1.05 : 1;
  const DF = diffOf(state);
  const dm = atk.id === state.playerId ? DF.playerAtk : def.id === state.playerId ? DF.enemyAtk : 1; // 難易度
  const gr = atk.id === state.playerId && state.intel[atk.id]?.[def.id]?.guess === def.servant.name ? FAME.guessAtk : 1; // 真名の推測が当たっている
  const ta = (tacticOf(state, atk).atk || 1) * gr * CA.frenzyMul(state, atk) * riftMul(atk) * turnAtk(atk) * SIG.loyalMul(atk) * RL.bindMul(state, atk) * SIG.enchantMul(state, atk) * cmdAtk(atk) * tacAtk(state, atk); // 指揮：戦術・戦い方（陣形・癖読み） // エンチャント（バーナム） // 絆の強化（ペルディッカス）・狂化・願いの溝（P5-1）・転機（P5-2）
  const td = (tacticOf(state, def).def || 1) * cmdDef(def) * tacDef(state, def) * turnDef(def) * SIG.loyalMul(def) * SIG.enchantMul(state, def); // 戦い方・転機（P5-2）
  return r2((A.atk * wm * fm * dm * ta * NT.planMul(state, atk)) / (D.def * td)); // 昨夜の作戦（最初の一合・S4-A）
}
export const fortRegen = (f) => (f.location === f.home && f.fort ? FORT.levels[f.fort].regen : 0);
const maxFort = (f) => (f.servant.class === 'キャスター' || hasSkill(f.servant, '陣地作成') ? 4 : isMagus(f.master) && f.master.prof.magic >= 4 ? 3 : 2);
const canBuildWorkshop = (f) => MS.perkLv(f.master, '工作') >= 3 || f.servant.class === 'キャスター' || hasSkill(f.servant, '陣地作成') || hasSkill(f.servant, '道具作成') || (isMagus(f.master) && f.master.prof.magic >= 3) || f.master.role === '土地の管理者';

// =============================================================
// 使い魔・情報網（敵の動向）
// =============================================================
export function track(state, owner, target, slots) {
  state.track ||= {};
  (state.track[owner.id] ||= {})[target.id] = Math.max(state.track[owner.id][target.id] ?? -1, state.phaseIndex + slots);
}
export const tracked = (state, ownerId, fid) => (state.track?.[ownerId]?.[fid] ?? -1) >= state.phaseIndex;
const famMax = (f) => MY.famPlus(f.master) + (isMagus(f.master) ? (f.master.prof.magic >= 4 ? FAMILIAR.max.strong : FAMILIAR.max.magus) : f.master.magecraft && !/^なし/.test(f.master.magecraft) ? 1 : FAMILIAR.max.other) + EQ.gearFx(f, 'familiar') + (CA.isCaster(f) ? 1 : 0) + SIG.shadowFam(f) + (f.arcanaFam || 0); // 装備・キャスター・影の使い魔（カッサンドロス）
function sendFamiliar(state, f, areaId, api, quiet = false) {
  f.familiars ||= [];
  f.familiars.push({ area: areaId, until: state.phaseIndex + FAMILIAR.days * PPD });
  f.mana = r2(Math.max(0, f.mana - FAMILIAR.mana));
  if (!quiet) api.emit(state, FAMILIAR.talk.send, {}, V(state, api, f, null, state.map.byId[areaId]), 'decision-done', `使い魔：${state.map.byId[areaId].name}（${FAMILIAR.days}日間）／ 魔力−${FAMILIAR.mana}`, { factions: [f.id] });
}
function detectChance(e) {
  const D = FAMILIAR.detect;
  return r2(D.base + (D.class[e.servant.class] || 0) + (hasSkill(e.servant, '千里眼') || hasSkill(e.servant, '気配感知') ? D.skill : 0) + (e.masterAlive ? e.master.prof.observe * D.observe : 0));
}
function familiarPhase(state, api) {
  const { rng } = state;
  for (const f of state.factions) {
    if (!f.masterAlive || f.retired) { f.familiars = []; continue; }
    // AI：使い魔偵察の方針なら、自分で放つ
    if (f.id !== state.playerId && (f.policy === '使い魔偵察' || SIG.shadowFam(f) > 0) && (f.familiars?.length || 0) < famMax(f) && f.mana >= FAMILIAR.mana * 2 && rng.chance(0.4)) {
      const foes = visibleEnemies(state, f).filter((e) => !tracked(state, f.id, e.id));
      if (foes.length) sendFamiliar(state, f, rng.pick(foes).location, api, true);
    }
    for (const fam of [...(f.familiars || [])]) {
      const area = state.map.byId[fam.area];
      if (fam.until < state.phaseIndex) {
        f.familiars = f.familiars.filter((x) => x !== fam);
        if (f.id === state.playerId) api.emit(state, FAMILIAR.talk.expire, {}, V(state, api, f, null, area), 'narr', '', { factions: [f.id], flavor: true });
        continue;
      }
      for (const e of visibleEnemies(state, f).filter((x) => x.location === fam.area)) {
        if (rng.chance(detectChance(e) * CA.familiarStealth(f) * (SIG.shadowFam(f) > 0 ? 0.5 : 1))) { // キャスターの使い魔・影の使い魔は見つかりにくい
          f.familiars = f.familiars.filter((x) => x !== fam);
          f.mana = r2(Math.max(0, f.mana - FAMILIAR.feedback));
          api.emit(state, FAMILIAR.talk.caught, {}, V(state, api, f, e, area), 'narr', `使い魔が破壊された（察知${detectChance(e)}）／ 魔力−${FAMILIAR.feedback}`, { factions: [f.id] });
          say(state, api, FAMILIAR.talk.caughtOther, e, V(state, api, e, f, area), 'narr', '使い魔を落とした', { factions: [e.id], flavor: true });
          if (f.id === state.playerId) ((state._hist ||= {})[e.id] ||= []).push({ k: 'familiar', at: state.phaseIndex }); // 物語の糸（語り部 段階4）
          api.intelEvent(state, e, f, 'sense', { amount: 0.6 });
          frelAdd(state, e, f, -3);
          break;
        }
        api.emit(state, FAMILIAR.talk.spot, {}, V(state, api, f, e, area), 'narr', '使い魔の視界', { factions: [f.id] });
        api.intelEvent(state, f, e, 'rumor', { amount: FAMILIAR.amount * (SIG.shadowFam(f) > 0 ? 1.3 : 1) }); // 影は手がかりを多く拾う
        track(state, f, e, FAMILIAR.track);
      }
    }
  }
}
function networkPhase(state, api) {
  const { rng } = state;
  for (const f of state.factions) {
    if (!f.masterAlive || f.retired || f.activity === '睡眠') continue;
    const score = f.master.prof.observe + f.master.prof.scheme + (NETWORK.role[f.master.role] || 0) + (f.companion && f.companion.injured <= 0 ? 1 : 0)
      + MS.perkLv(f.master, '情報処理') * 0.5 + (f.master.sheet?.extraRoles || []).reduce((s, r) => s + (MS_ROLES[r]?.network || 0), 0); // パーク・追加ロール（マスク）
    if (score < NETWORK.minScore) continue;
    const p = Math.min(NETWORK.max, (score - NETWORK.minScore + 1) * NETWORK.per);
    if (!rng.chance(p)) continue;
    const cands = visibleEnemies(state, f).filter((e) => !tracked(state, f.id, e.id));
    if (!cands.length) continue;
    const t = rng.pick(cands);
    track(state, f, t, NETWORK.track);
    if (f.id === state.playerId) api.emit(state, NETWORK.talk, {}, V(state, api, f, t, areaOf(state, t)), 'narr', `情報網（観察+策謀+役職 ${score} / ${r2(p)}）：居場所が分かった`, { factions: [f.id] });
  }
}
/** 索敵に固執する陣営（好戦・自信過剰）や、動向をつかんだ陣営が向かう先 */
export const ASSAULT = { chance: 0.7, minCamp: 1, sense: 2 }; // sense：これだけ陣地にこもると、近く（3区画）の好戦的な陣営に気配が伝わる
export function searchTarget(state, f) {
  const obsessive = NETWORK.seekPersonality.includes(f.master.personality) || toneOf(f).some((t) => NETWORK.seekTone.includes(t));
  // 好戦的な陣営は、拠点の分かっている相手が陣地にこもっていれば、自分から攻め込む（籠城の攻略を待たずに）
  const warlike = f.master.personality === '好戦' || thinkingOf(f.master).key === '好戦的' || (f.will ?? 50) >= 70 || (f.master.personality === '狡猾' && visibleEnemies(state, f).some((e) => e.location === e.home && e.sHp / e.sMaxHp < 0.5)); // 狡猾な陣営は、弱った相手の陣地を狙う // 陣地を構えた拠点は魔力の気配で分かる（3区画以内）
  if (warlike && f.alive && f.sHp / f.sMaxHp >= 0.5) {
    const homes = visibleEnemies(state, f).filter((e) => e.masterAlive && e.location === e.home && ((e.fort || 0) > 0 || e.workshop || (e.campDays || 0) >= ASSAULT.sense) && (state.disclosed?.[f.id]?.[e.id] || tracked(state, f.id, e.id) || distOf(state, f.location, e.location) <= 3) && !pactOf(state, f, e));
    if (homes.length && state.rng.chance(ASSAULT.chance)) {
      const t = homes.map((e) => ({ e, d: distOf(state, f.location, e.location) })).sort((p, q) => p.d - q.d)[0];
      f._moveWhy = `${t.e.master.name}の陣地へ攻め込む`; f._assault = t.e.id;
      (state.assaults ||= []).push({ by: f.id, target: t.e.id, at: state.phaseIndex, d: t.d }); // 確認用の記録（tests/probe_assault.mjs）
      return { area: t.e.home, obsessive: true, d: t.d, assault: t.e.id };
    }
  }
  const foes = visibleEnemies(state, f).filter((e) => tracked(state, f.id, e.id) || (obsessive && distOf(state, f.location, e.location) <= 3));
  if (!foes.length) return null;
  const t = foes.map((e) => ({ e, d: distOf(state, f.location, e.location) })).sort((p, q) => p.d - q.d)[0];
  return { area: t.e.location, obsessive, d: t.d };
}

// =============================================================
// 成長（マスターの素質 × 英霊の指導）
// =============================================================
// ---------- 鑑識眼（人の将来の有用さを見抜く目）：弟子入り・修行に効く ----------
//   弟子入りを認めてもらいやすい（ランク×3%）・修行の伸び×(1＋ランク×5%)・弟子入りの時に「隠れた素質」を見抜く
export const EYE = { re: /鑑識眼|人間観察/, chancePer: 0.03, growthPer: 0.05 };
const eyeRank = (sv) => Math.max(0, ...(sv?.skills || []).filter((k) => EYE.re.test(k.name)).map((k) => k.value || 0));
// ---------- 英雄作成（人を英雄に育てる力）：マスターの指導に効く ----------
//   スキル名が「英雄作成」か、スキルの資料に「英雄作成」が混ざっている（管鮑の交わりなど）とき、そのスキルのランクで効く
//   ・噛み合わない分野もよく伸びる（伸び×2）・どの分野も伸び×(1＋ランク×4%)・成長の上限 +1
export const HERO = { re: /英雄作成/, mismatchMul: 2, growthPer: 0.04, capPlus: 1 };
export function heroSkill(sv) {
  const k = (sv?.skills || []).find((x) => HERO.re.test(x.name) || HERO.re.test(sv.lore?.スキル?.[x.name] || ''));
  return k ? { name: k.name, value: k.value || 0, inner: !HERO.re.test(k.name) } : null;
}
export const growthCap = (f) => GROWTH.cap + (heroSkill(f.servant) ? HERO.capPlus : 0);
/** 弟子入りの時：主のまだ伸ばしていない分野から、いちばん見込みのあるものを見抜く */
function revealTalent(s, f, api) {
  if (!eyeRank(f.servant)) return;
  const apt = aptitudeOf(f.master).map((a) => GROWTH.field[a]);
  const cands = ['magic', 'body', 'observe', 'scheme', 'ambush'].filter((k) => !apt.includes(k) && f.master.prof[k] != null);
  if (!cands.length) return;
  const key = cands.sort((a, b) => (f.master.prof[b] || 0) - (f.master.prof[a] || 0))[0];
  f.hiddenTalent = key;
  const label = GROWTH.label[key];
  api.log(s, 'growth', `${api_S(f)}は、しばらく${f.master.name}をじっと見つめていた。`, '', { factions: [f.id] });
  api.log(s, 'speech', `${api_S(f)}：「……やはりな。${f.master.name}、お前には${label}の才がある。まだ眠っているだけだ。――${f.servant.tone.firstPerson}が起こしてやる」`, `鑑識眼：隠れた素質「${label}」を見抜いた（以後の修行で、この分野も素質と噛み合う）`, { factions: [f.id], important: true });
}
function aptitudeOf(m) {
  if (m.aptitude?.length) return m.aptitude;
  const best = Object.entries(m.prof).filter(([k]) => ['magic', 'body', 'scheme', 'ambush'].includes(k)).sort((p, q) => q[1] - p[1])[0][0];
  return [{ magic: '魔術', body: '武術', scheme: '策謀', ambush: '隠密' }[best]];
}
const rankOf = (v) => ['E', 'E', 'D', 'C', 'B', 'A', 'A+'][Math.max(0, Math.min(6, Math.floor(v)))];
const teachOf = (s) => (s.teach?.length ? s.teach : GROWTH.classTeach[s.class] || ['武術']);
export function growth(state, f, api, mul = 1) {
  const apt = aptitudeOf(f.master); const eyeR = eyeRank(f.servant);
  const hero = heroSkill(f.servant); const cap = growthCap(f);
  // 鑑識眼で見抜いた「隠れた素質」は、英霊が教える分野にも加わり、素質と噛み合う
  const talentLabel = f.hiddenTalent && f.discipleOf === f.servant.id ? Object.entries(GROWTH.field).find(([, v]) => v === f.hiddenTalent)?.[0] : null;
  const teach = [...new Set([...teachOf(f.servant), ...(talentLabel ? [talentLabel] : [])])];
  f.growth ||= {};
  const got = []; let matched = false;
  for (const t of teach) {
    const key = GROWTH.field[t]; if (!key) continue;
    const ok = apt.some((a) => a === t || GROWTH.field[a] === key) || (!!talentLabel && key === f.hiddenTalent);
    matched ||= ok;
    const bondMul = (bondAtLeast(f, '信頼') ? 1.2 : 1) * (f.master.sheet?.fate?.type === '成長' ? 1.2 : 1) * (1 + eyeR * EYE.growthPer); // 運命「成長」（マスク）・鑑識眼（修行の成果が良くなる）
    const heroMul = hero ? (1 + hero.value * HERO.growthPer) * (ok ? 1 : HERO.mismatchMul) : 1; // 英雄作成：噛み合わない分野もよく伸びる
    const g = r2(Math.min(cap - (f.growth[key] || 0), (ok ? GROWTH.match : GROWTH.mismatch) * mul * bondMul * heroMul));
    if (g <= 0) continue;
    const before = f.master.prof[key];
    f.master.prof[key] = r2(f.master.prof[key] + g); f.growth[key] = r2((f.growth[key] || 0) + g);
    got.push(`${GROWTH.label[key]} ${rankOf(before)}(${before})→${rankOf(f.master.prof[key])}(${f.master.prof[key]})${ok ? '【噛み合い】' : ''}`);
  }
  // 戦闘術：指導「武術」のある英霊との修行で、流派を身につける・段位が上がる（core/arts.js）
  if (teach.includes('武術')) ART.trainArt(state, f, (list, vars, detail) => api.emit(state, list, {}, { ...V(state, api, f), ...vars }, 'growth', detail, { factions: [f.id], important: true }));
  artGrow(state, f, ART.ART_XP.train * (f.discipleOf === f.servant.id ? ART.ART_XP.disciple : 1) * (teach.includes('武術') ? 2 : 1), f.discipleOf === f.servant.id ? '師事しての修行' : '修行', api); // 武術の経験（武術を教える英霊なら×2）
  if (!got.length) return;
  api.emit(state, matched ? GROWTH.talk.good : GROWTH.talk.poor, {}, V(state, api, f), 'decision-done', '', { factions: [f.id] });
  api.log(state, 'growth', `【マスターの成長】${f.master.name}：${got.join('、')}`, '', { factions: [f.id], lines: [`素質：${apt.join('・')} × 英霊の指導：${teach.join('・')}${matched ? ' → 噛み合った！（伸び×3）' : hero ? ' → 噛み合わない（でも英雄作成の導きで、よく伸びる）' : ' → 噛み合わない（伸びは小さい）'}`, ...(hero ? [`英雄作成（${hero.inner ? `「${hero.name}」に混ざった力` : hero.name}）：噛み合わない分野も伸び×${HERO.mismatchMul}・どの分野も伸び×${r2(1 + hero.value * HERO.growthPer)}・上限+${HERO.capPlus}`] : []), `成長の上限：各分野 +${cap}${hero ? '（英雄作成で+1）' : ''}（ここまでの合計：${Object.entries(f.growth).map(([k, v]) => `${GROWTH.label[k]}+${v}`).join('・')}）`] });
}

// =============================================================
// 親愛（恋愛・友情）と容姿
// =============================================================
const adult = (m) => (m.age ?? 20) >= AFFECTION.adultAge;
function charOf(state, key) {
  const [kind, fid] = key.split(':'); const f = state.factions.find((x) => x.id === fid);
  if (!f) return null;
  const me = playerOf(state);
  const ch = kind === 'M' ? f.master : f.servant;
  const name = kind === 'M' ? f.master.name : f.id === state.playerId ? api_S(f) : labelOf(state, me, f);
  return { kind, f, ch, name, alive: kind === 'M' ? f.masterAlive : f.alive, own: f.id === state.playerId };
}
const api_S = (f) => `{{S:${f.id}}}`;
export function romanceOk(state, key) {
  const me = playerOf(state); const c = charOf(state, key);
  if (!me || !c) return false;
  if (!adult(me.master) || me.master.romance === '不可' || c.ch.romance === '不可') return false;
  return c.kind === 'S' ? true : adult(c.ch);
}
export const affOf = (state, key) => (key === `S:${state.playerId}` ? (playerOf(state)?.bond ?? 0) : state.aff?.[key] ?? 0);
export function affStage(state, key) {
  if (state.lover === key) return AFFECTION.loverKey;
  const v = affOf(state, key);
  if (v >= 60 && romanceOk(state, key)) return AFFECTION.romanceStage;
  return tierOf(AFFECTION.stages, v);
}
export function affGain(state, key, d, why, api) {
  if (!d || key === `S:${state.playerId}`) return;
  const c = charOf(state, key); if (!c || !c.alive) return;
  state.aff ||= {};
  const before = affStage(state, key);
  if (d > 0) { const pm = playerOf(state)?.master; d = r2(d * (1 + (MS.paramOf(pm, '魅') - 3) * 0.1) * (MS.perkLv(pm, '話術') ? 1.25 : 1)); } // 魅・話術（マスク）
  state.aff[key] = clamp((state.aff[key] || 0) + d, -50, 100);
  const after = affStage(state, key);
  if (after !== before && d > 0) api.log(state, 'affection', `親愛：${c.name}との関係が「${after}」になった。`, `${before}→${after}（${why}）`, { factions: [state.playerId, c.f.id] });
}
const shared = (a, b) => [...(a.favorites || []), ...(a.hobbies || [])].some((x) => [...(b.favorites || []), ...(b.hobbies || [])].includes(x));
/** 初めて間近で会った相手の容姿（主人公だけ） */
export function firstSight(state, a, b, api) {
  const me = [a, b].find((f) => f.id === state.playerId); if (!me || !me.masterAlive) return;
  const o = me === a ? b : a;
  state.seen ||= {};
  if (state.seen[o.id]) return;
  state.seen[o.id] = true;
  const lines = [];
  if (o.alive) lines.push(`${api_S(o)}${whoNote(o.servant.gender)}――${o.servant.appearance ? safeLook(o.servant) : fallbackLook(o.servant)}`); // 真名の手がかりは外す
  if (o.masterAlive && o.activity !== '睡眠') lines.push(`マスターの${o.master.name}${whoNote(o.master.gender, o.master.age)}――${o.master.appearance || '人目を避けるような地味な装いで、表情は読めない。'}`);
  for (const l of lines) api.log(state, 'appear', l, '初対面の印象', { factions: [me.id, o.id] });
}
function fallbackLook(s) {
  const by = { セイバー: '剣を佩いた堂々たる戦士', ランサー: '長柄の得物を携えた俊敏な武人', アーチャー: '鋭い眼差しの射手', ライダー: '風格をまとった騎乗の英雄', キャスター: '古い装束に身を包んだ術者', アサシン: '輪郭の定まらない影のような者', バーサーカー: '理性の光を失った巨躯' };
  return `${by[s.class] || '得体の知れない英霊'}。放つ圧だけで、人ではないと分かる。`;
}
/** 交渉・会話が成立した時：親愛と（敵対的なら）因縁 */
export function onTalk(state, a, b, api) {
  const me = [a, b].find((f) => f.id === state.playerId);
  if (me) {
    const o = me === a ? b : a;
    if (o.masterAlive) affGain(state, `M:${o.id}`, AFFECTION.talk + (shared(me.master, o.master) ? AFFECTION.sharedLike : 0), '言葉を交わした', api);
    if (o.alive) affGain(state, `S:${o.id}`, AFFECTION.talkServant, '言葉を交わした', api);
  }
  for (const [x, y] of [[a, b], [b, a]]) if (x.masterAlive && frelGet(state, x, y) < -20) addFix(state, x, y, 'master', FIX.talkRival, '言葉を交わして、気に食わなかった', api);
}

// =============================================================
// プロローグ・エンディング
// =============================================================
export function prologue(state, f, api) {
  const m = f.master; const a = areaOf(state, f);
  const P = PROLOGUE; const N = PROLOGUE_NOVEL;
  const climate = state.map.stage?.climate;
  const vv = { Am: m.name, catalyst: m.catalyst || '古びた聖遺物', city: state.map.stage?.name || 'この街' };
  const L = (t, kind = 'prologue', d = '') => api.log(state, kind, render(t, vv), d, { factions: [f.id], area: a?.id });
  const pick = (list, ctx = {}) => { const tp = pickTemplate(state.rng, list, ctx); return tp ? tp.t : null; };
  // 一章：その夜
  // 言い方の差分は物語専用の乱数で選ぶ（作者 OK 12-17）。ゲームの乱数（state.rng）は、今まで通りの回数だけ使う
  const sr = new RNG(`prologue::${state.seed ?? ''}::${f.id}`);
  const sp = (list) => list[Math.floor(sr.float() * list.length)];
  if (!state.act) api.log(state, 'chapter', '序章　召喚', '', { factions: [f.id] }); // 幕がある時は「第一幕　召喚」が代わり（act.js）
  const night1 = pick(N.night.filter((x) => x.when), { climate }) || pick(N.night.filter((x) => !x.when));
  L(sr.float() < 0.5 ? sp(N.nightAny) : night1);
  L(N.night.find((x) => !x.when).t);
  // 主人公という人間
  L(`${m.name}${m.age ? `、${m.age}歳` : ''}。${m.birthplace ? `${m.birthplace.replace(/（.*?）/g, '')}の生まれ。` : ''}${m.role ? `${m.role}。` : ''}`, 'prologue', 'プロローグ');
  if (m.appearance) L(m.appearance + '。');
  if (m.dailyLife && m.dailyLife !== 'なし') L(P.life[m.dailyLife] || P.life.default);
  L(P.origin[m.origin] || P.origin.正規);
  if (m.memo) L(m.memo);
  const heart0 = state.rng.pick(N.heart[m.personality] || N.heart.標準);
  L(sp([heart0, ...(N.heartMore[m.personality] || N.heartMore.標準)]));
  if (m.wish && f.masterAlive) { // 願いの言葉は言わずに、にじませる（言葉そのものは、英霊に話した時に初めて出る。作者 OK 12-17）
    const card = pickScene(state, 'wishHint', WHINT.CARDS, { wish: WHINT.WISH_KEYS.find((k) => (m.wishTags || []).includes(k)) || 'other' }, { who: m.name });
    if (card) api.log(state, 'prologue', card.text, '召喚の前：願い（にじませる）', { factions: [f.id], area: a?.id, card: card.id });
  }
  // 儀式
  const rit = [...(N.ritual[f.summon] || N.ritual.縁召喚)];
  rit[0] = sp([rit[0], ...(N.ritualFirst[f.summon] || N.ritualFirst.縁召喚)]);
  for (const t of rit) L(t);
  if (f.summon === '偶発召喚') L(N.chantAccident); else for (const t of sp([N.chant, ...N.chantSets])) L(t, 'chant');
  for (const t of sp([N.arrival, ...N.arrivalSets])) L(t);
  if (f.alive) {
    L(sp([N.firstWords, ...N.firstWordsMore]));
    api.log(state, 'appear', `${api_S(f)}${whoNote(f.servant.gender)}――${f.servant.appearance ? safeLook(f.servant) : fallbackLook(f.servant)}`, '召喚された英霊', { factions: [f.id] });
    const fl = summonFirstLine(state, f);
    api.log(state, 'firstline', fl.text, `召喚の第一声（${fl.key}）`, { factions: [f.id] });
  }
}
/** 召喚された瞬間の第一声。英霊ごとの「召喚台詞」から、状況（巻き込まれ・年齢・天気・召喚形式）に合うものを選ぶ */
export function summonFirstLine(state, f) {
  const sl = f.servant.summonLines || {};
  const m = f.master;
  const sit = new Set([m.origin, ageGroupOf(m.age), state.map.stage?.climate, '夜', f.summon, '共通'].filter(Boolean));
  const keys = SUMMON_KEYS.filter((k) => sit.has(k) && sl[k]?.length);
  // いちばん具体的な状況の台詞を、7割の確率で優先（残りは共通から）
  const key = keys.length > 1 && keys[0] !== '共通' && !state.rng.chance(0.7) && sl.共通?.length ? '共通' : keys[0];
  const vv = { '1st': f.servant.tone.firstPerson, end: state.rng.pick(f.servant.tone.endings), Am: m.name };
  if (key) return { key, text: render(state.rng.pick(sl[key]), vv) };
  const tp = pickTemplate(state.rng, SUMMON_FIRST, { tone: toneOf(f) });
  return { key: '汎用', text: render(tp.t, vv) };
}
/** 毎朝の章扉 */
export function chapterHeader(state, api) {
  const me = playerOf(state); if (!me) return;
  const n = state.factions.filter((x) => x.alive && !x.hidden).length;
  const title = CHAPTER.titles[Math.min(CHAPTER.titles.length - 1, state.turn - 1)];
  const mood = n <= 2 ? 'end' : state.turn >= 4 ? 'late' : null;
  const tp = pickTemplate(state.rng, CHAPTER.epigraph, { mood });
  // 残り2騎の章：「最後の夜」は一度だけ。長引いたら別の題に（毎日「最後の夜」にならないように）
  const FINAL = [CHAPTER.titles[CHAPTER.titles.length - 1], '決着の前夜', '夜明けを待つ', '終わらない夜', '二騎の夜'];
  const t = n <= 2 ? FINAL[Math.min(FINAL.length - 1, (state.finalChapters = (state.finalChapters || 0) + 1) - 1)] : title;
  state._chapterTitle = t;
  api.log(state, 'chapter', `第${state.turn}章　${t}`, `第${state.turn}日`, { lines: tp ? [render(tp.t, { n })] : [], day: state.turn });
}
/** 1日の終わりの、主人公の心の声 */
export function nightThought(state, api) {
  const me = playerOf(state); if (!me?.masterAlive || me.retired || me.activity === '睡眠') return;
  const moods = [];
  if (fatigueOf(me) >= 55) moods.push('tired');
  if (state.lover && charOf(state, state.lover)?.alive) moods.push(state.lover === `S:${me.id}` ? 'loveOwn' : 'love'); // 恋人が自分の英霊なら「敵なのに」ではない
  if (Object.values(me.fix || {}).some((r) => Math.max(r.s || 0, r.m || 0) >= FIX.huntAt)) moods.push('fix');
  if (me.alive && state.log.slice(-80).some((l) => /脱落/.test(l.detail || ''))) moods.push('loss');
  if (me.alive) moods.push(bondAtLeast(me, '信頼') ? 'bond' : me.bond < 0 ? 'cold' : 'calm');
  if (visibleEnemies(state, me).some((o) => o.location === me.location || areaOf(state, me).neighbors.includes(o.location))) moods.push('tense');
  const loverC = state.lover && charOf(state, state.lover);
  const tp = pickTemplate(state.rng, NIGHT_THOUGHT, { mood: moods });
  if (tp && !tp.when) return; // 誰にでも当てはまる独白は出さない：1日の終わりの語り部のカードが語る（作者 OK 12-16）。状況から出る独白は残す
  if (tp) api.log(state, 'thought', render(tp.t, { A: api_S(me), T: loverC?.name || '' }), '夜の独白', { factions: [me.id] });
}
export function masterEnding(state, api) {
  if (state.endingDone || !state.over) return;
  const me = playerOf(state); if (!me) return;
  state.endingDone = true;
  const loverC = state.lover && charOf(state, state.lover);
  const vars = { Am: me.master.name, A: api_S(me), T: loverC?.name || '' };
  let key;
  if (me.retired) key = 'retire';
  else if (!me.masterAlive) key = 'dead';
  else if (state.winner === me.id) {
    const g = state.grailResult;
    key = g === 'yield' ? 'survive' : g === 'incarnate' ? (state.lover === `S:${me.id}` ? 'incarnateLove' : 'incarnate') : g === 'destroy' ? 'destroy' : state.grail?.contaminated ? 'wishDirty' : 'wish';
  } else key = me.alive ? 'defeat' : 'survive';
  if (state.winner === me.id && state.allianceWin?.length && state.grailResult !== 'incarnate') key = state.grailResult === 'destroy' ? 'allianceDestroy' : 'alliance';
  const E = ENDINGS[key];
  api.log(state, 'ending', `【エンディング：${E.title}】 ${render(E.text, vars)}`, 'マスターとしての結末', { factions: [me.id] });
  const sub = [];
  if (state.svEpilogue === 'keep') sub.push(state.lover === `S:${me.id}` ? 'contractLove' : 'contract');
  if (state.svEpilogue === 'farewell') sub.push('farewell');
  for (const id of state.allianceWin || []) { const o = state.factions.find((f) => f.id === id); if (o?.masterAlive) sub.push(['allyAfter', o.master.name]); }
  if (loverC && state.lover !== `S:${me.id}`) sub.push(loverC.alive && me.masterAlive ? 'lover' : 'loverLost');
  const friend = Object.keys(state.aff || {}).filter((k) => k !== state.lover && (state.aff[k] || 0) >= 60 && charOf(state, k)?.alive).sort((p, q) => state.aff[q] - state.aff[p])[0];
  if (friend && me.masterAlive) sub.push(['friend', charOf(state, friend).name]);
  const fx = Object.entries(me.fix || {}).filter(([, r]) => Math.max(r.s || 0, r.m || 0) >= FIX.huntAt).map(([id]) => state.factions.find((x) => x.id === id)).find((t) => t && (t.alive || t.masterAlive));
  if (fx && me.masterAlive) sub.push(['fixation', null, fx]);
  for (const s of sub) {
    const [k, name, t] = Array.isArray(s) ? s : [s];
    const E2 = ENDINGS[k];
    api.log(state, 'ending', `【${E2.title}】 ${render(E2.text, { ...vars, T: name || vars.T, B: t ? api_S(t) : '' })}`, '後日談', { factions: [me.id] });
  }
  FT.fateEnding(state, me, api); // キャラメイクの伏線の回収
  vowEnding(state, me, api); // 個人的な誓いの結末（P4-5）
  wishEnding(state, me, api); // 願いの行方（P5-1）
  turnEnding(state, me, api); // 転機の果て（P5-2）
  RL.crossEnding(state, me, api); // 裁定者の岐路（ルーラー）
  SIG.maskEnding(state, me, api); // 偽装の英霊と結ばれた時の「幸せな結末」
  AR.arcanaEnding(state, api); // この聖杯戦争の大アルカナを明かす
  api.log(state, 'system', '遊んでくれてありがとうございました。よかったら感想を聞かせてください――「セーブ」→「感想を送る」（または「このゲームについて」タブ）から。一言だけでも嬉しいです。', 'ベータ版の感想', { factions: [state.playerId] }); // ベータ版（2026-12-02）
}

// =============================================================
// 時間帯ごとのフック（engine.js から呼ぶ）
// =============================================================
/** 準備の後：使い魔・情報網・別行動中のマスターの調べもの・陣地の察知・監督役の密書 */
export function prepHooks(state, api) {
  familiarPhase(state, api);
  networkPhase(state, api);
  const { rng } = state;
  for (const f of state.factions) {
    if (!f.alive || !f.masterAlive) continue;
    // 別行動：拠点に残ったマスターが情報を整理する
    if (f.split && f.activity !== '睡眠' && rng.chance(SPLIT.studyChance)) {
      const t = rng.pick(visibleEnemies(state, f).filter((e) => !state.intel[f.id][e.id].revealed));
      if (t) {
        const mul = f.split.companion === 'master' && f.companion?.injured <= 0 ? SPLIT.companionMul : 1;
        if (f.id === state.playerId) api.emit(state, SPLIT.talk.study, {}, V(state, api, f), 'narr', `別行動中の調べもの（×${mul}）`, { factions: [f.id], flavor: true });
        api.intelEvent(state, f, t, 'rumor', { amount: SPLIT.studyAmount * mul });
      }
    }
    // 工房以上の陣地：拠点と隣のエリアに入った敵を察知
    if (FORT.levels[f.fort || 0].sense) {
      const home = state.map.byId[f.home];
      for (const e of visibleEnemies(state, f).filter((x) => x.location === f.home || home.neighbors.includes(x.location))) {
        if (!tracked(state, f.id, e.id) && f.id === state.playerId) api.log(state, 'narr', `陣地の結界が震えた。${api_S(e)}が拠点の近くにいる。`, `陣地（${FORT.levels[f.fort].name}）の察知`, { factions: [f.id] });
        track(state, f, e, 1);
        api.intelEvent(state, f, e, 'sense', { amount: 0.5 });
      }
    }
  }
  // 監督役と協力関係：朝に密書（他陣営の動向）
  const o = state.overseer; const me = playerOf(state);
  if (o && !o.dead && me && o.coop === me.id && me.masterAlive && state.slot === '朝') {
    const t = rng.pick(visibleEnemies(state, me).filter((e) => e.id !== o.hiddenFid));
    if (t) { track(state, me, t, PPD); api.emit(state, OVREL.talk.coopInfo, {}, { O: o.name, B: api_S(t), loc: areaOf(state, t).name }, 'overseer', '監督役との協力：密書', { factions: [me.id] }); }
    // 裏のある監督役は、主人公の情報も他に流している
    if (o.pattern !== '中立') { const other = rng.pick(visibleEnemies(state, me)); if (other) api.intelEvent(state, other, me, 'rumor', { amount: 0.6 }); }
  }
}

// ---------- 夢：マスターが見る英霊の記憶 ----------
//   データ「夢: 場面1|場面2|…」があれば順に。無ければ来歴から、名前を含まない文を2つずつ（毎回続きを）
const DREAM_INTRO = ['{Am}は夢を見た。――それは、{A}が生きた記憶だった。', '眠りの底で、{Am}は誰かの目を通して世界を見ていた。{A}の、遠い日の記憶だ。', 'パスを通じて、{A}の記憶が流れ込んでくる。{Am}は、夢の中でそれを見ていた。'];
const DREAM_WAKE = ['――目を覚ますと、まだ夜は明けていなかった。胸の奥に、誰かの感情の名残があった。', '目覚めた{Am}の頬が、なぜか濡れていた。', '夢はそこで途切れた。傍らの{A}は、何も言わずにこちらを見ていた。'];
function dreamScene(state, f, api, lead = null) {
  const n = f.dreams || 0; const sv = f.servant;
  const fill = (t) => t.replace(/\{Am\}/g, f.master.name).replace(/\{A\}/g, api_S(f));
  // 夜明けの夢の入り：1つ目は「――」で、いつもの入りの文へ続ける。2つ目はそれだけで入る（作者の決定：2つを交互に）
  const intro = () => (NT.dreamLead(f) && lead === null ? NT.dreamLead(f) : lead === null ? state.rng.pick(DREAM_INTRO) : SLEEP.dawn.lead[lead].endsWith('――') ? SLEEP.dawn.lead[lead] + state.rng.pick(DREAM_INTRO) : SLEEP.dawn.lead[lead]);
  let scene = sv.dreamScenes?.[n] || '';
  if (!scene) {
    const sents = loreSentences(sv, 12, 110); // 名前・メタ的な文・資料の見出しを除く（dialogue.js）
    const k = n - (sv.dreamScenes?.length || 0);
    scene = sents.length ? sents.slice((k * 2) % sents.length, (k * 2) % sents.length + 2).join('') : '';
  }
  const text = scene ? `${fill(intro())}⟪L⟫${fill(scene)}⟪/L⟫${fill(state.rng.pick(DREAM_WAKE))}` : null;
  const why = `夢：英霊の記憶（絆+2）${lead === null ? '' : lead === 0 ? '・夜明けの夢' : '・1日の終わりの夢'}`;
  if (text) api.log(state, 'narr', text, why, { factions: [f.id], keep: true });
  else { if (lead !== null) api.log(state, 'narr', fill(SLEEP.dawn.lead[lead]), '', { factions: [f.id] }); api.emit(state, SLEEP.talk.dream, {}, V(state, api, f), 'narr', why, { factions: [f.id] }); }
}
/** 主人公の英霊の宝具解放の前置き：その日の最初の宝具だけ、溜め → 独白（DESIGN.md 131節・外連味①） */
export function npPrelude(state, f, area, api) {
  if (f.id !== state.playerId || !f.alive) return false;
  if (f.npDramaDay === state.turn) return false; // 2回目からはいつもどおり
  f.npDramaDay = state.turn;
  const npn = f.servant.noblePhantasms?.[0]?.name || '';
  const fill = (t) => (npn ? t : t.replace(/『\{np\}』が、目を覚まそうとしている。/, '')).replace(/\{Am\}/g, f.master.name).replace(/\{A\}/g, api_S(f)).replace(/\{loc\}/g, area?.name || 'その場').replace(/\{np\}/g, npn);
  const tpl = pickTemplate(state.rng, NP_DRAMA.build, { phase: state.phase });
  const uniq = uniqueScene(state, f, 'np', area?.name); // 英霊ごとの固有シーン：宝具の前（段階3）。乱数は今まで通り使う
  if (tpl && !uniq) api.log(state, 'narr', fill(tpl.t), '宝具の溜め', { factions: [f.id], npDrama: true });
  const own = f.servant.npSpeech || [];
  const tones = inferToneTags(f.servant);
  const tone = ['狂気', '武骨', '尊大', '軽薄', '丁寧'].find((t) => tones.includes(t)) || '既定';
  const line = own.length ? state.rng.pick(own) : NP_DRAMA.mono[tone][NP_DRAMA.highTiers.includes(bondTier(f.bond)) ? 'high' : 'low'];
  const said = /^「/.test(line) ? line : `「${line}」`;
  if (uniq) { api.log(state, 'narr', uniq, '英霊の固有シーン：宝具の前', { factions: [f.id], npDrama: true, keep: true, sv: f.servant.id }); return true; }
  api.log(state, 'speech', `${api_S(f)}：${fill(said)}`, own.length ? '宝具の独白（英霊固有）' : `宝具の独白（汎用・${tone}・絆${bondTier(f.bond)}）`, { factions: [f.id], npDrama: true });
  return true;
}
/** 夢を見る（決断「眠る」・夜明け）：場面・絆+2・数える・2回目で英霊が自分の名を思い出す */
function haveDream(state, f, api, lead = null) {
  dreamScene(state, f, api, lead);
  api.bondChange(state, f, 2, '夢で英霊の記憶を見た', api);
  f.dreams = (f.dreams || 0) + 1; f.dreamJustNow = true; // 次の夜明け・1日の終わりの判定は休み
  if (f.selfKnown === false && f.dreams >= 2) api.selfReveal(state, f, 'bond');
}
/** 夜明け（when='dawn'：朝の始まり）と1日の終わり（when='night'：夜の終わり）の夢。主人公だけ（DESIGN.md 127節） */
export function dawnDream(state, api, when = 'night') {
  const f = playerOf(state); const D = SLEEP.dawn;
  if (!f?.alive || !f.masterAlive || f.retired || f.split || state.over) return;
  if (f.dreamJustNow) { f.dreamJustNow = false; return; } // 直前に見たので、今回は休み
  const fought = state.phaseIndex - (f.lastBattleAt ?? -99) < PPD;
  let p = D.base + (fought ? D.fought : 0) + (D.bond[bondTier(f.bond)] || 0);
  if (!f.dreams) p = Math.max(p, D.first); // 最初の夢は、絆が浅くても見やすい
  if (!state.rng.chance(p)) return;
  haveDream(state, f, api, when === 'dawn' ? 0 : 1);
}
/** 時間帯の終わり：睡眠の効果・寝すぎ・戦意の回復・因縁の減衰と決着・恋人の安否・監督役のイベント */
export function slotEnd(state, SL, api) {
  const { rng } = state;
  for (const f of state.factions) {
    if (!f.masterAlive || f.retired) continue;
    if (f.activity === '睡眠') {
      f.sleptToday = (f.sleptToday || 0) + 1;
      if (f.sleepPlan > 0) {
        f.sleepPlan--;
        f.fatigue = Math.max(0, (f.fatigue || 0) - SLEEP.extraRecover);
        f.mHp = Math.min(f.mMaxHp, f.mHp + SLEEP.hpPer);
        willChange(f, WILL.delta.sleep);
        if (f.alive && rng.chance(SLEEP.dreamChance + NT.dreamBonus(f))) haveDream(state, f, api);
        if (f.sleepPlan === 0 && f.id === state.playerId) f.wakeNote = true; // 目を覚ます（時間を飛ばすまとまりの終わり・S4-A）
      }
    }
    // 戦意は平常値へゆっくり戻る
    if (f.will !== undefined && f.willBase !== undefined) f.will += Math.sign(f.willBase - f.will) * Math.min(WILL.delta.drift, Math.abs(f.willBase - f.will));
  }
  if (SL.key === '夜') {
    dawnDream(state, api, 'night'); // 1日の終わりの夢
    for (const f of state.factions) {
      // 寝すぎ：英霊のつっこみ
      if (f.id === state.playerId && f.alive && f.masterAlive && (f.sleptToday || 0) >= SLEEP.oversleep) {
        say(state, api, SLEEP.talk.oversleep, f, V(state, api, f), 'speech', `この日${f.sleptToday}回眠った`, { factions: [f.id] });
        if (warLoving(f.servant)) api.bondChange(state, f, -1, '寝すぎる主に呆れた', api);
      }
      f.sleptToday = 0;
      // 因縁：時間と共に薄れる／相手の脱落
      for (const [id, r] of Object.entries(f.fix || {})) {
        const t = state.factions.find((x) => x.id === id);
        if (t && !t.alive && !t.masterAlive) {
          if (Math.max(r.s, r.m) >= FIX.logAt && f.alive && f.id === state.playerId) say(state, api, t.killedBy === f.id ? FIX_TALK.avenged : FIX_TALK.lost, f, V(state, api, f, t), 'fix', '因縁の終わり', { factions: [f.id] });
          delete f.fix[id]; continue;
        }
        r.s = Math.max(0, (r.s || 0) - FIX.decayPerDay); r.m = Math.max(0, (r.m || 0) - FIX.decayPerDay);
      }
    }
    // 協定を結んでいる相手との親愛
    const me = playerOf(state);
    if (me) for (const o of state.factions) if (o !== me && pactOf(state, me, o)) affGain(state, `M:${o.id}`, AFFECTION.pactDay, '協定の相手', api);
  }
  if (SL.key === '夕') npcBefriend(state, api);
  if (SL.key === '夜') discipleHint(state, api);
  npEntrustCheck(state, api);
  SIG.sanguoUnlockScene(state, api); // 劉備：絆で対国が解禁（一度だけ）
  // 恋人の安否
  if (state.lover && !state.loverLost) {
    const c = charOf(state, state.lover);
    if (c && !c.alive && !c.own) { state.loverLost = true; api.emit(state, AFFECTION.talkText.lost, {}, { Am: playerOf(state).master.name, T: c.name }, 'affection', '恋人を失った', { factions: [state.playerId] }); const me = playerOf(state); willChange(me, -20); }
  }
  // 監督役との交流イベント（朝）
  const o = state.overseer; const me = playerOf(state);
  if (SL.key === '朝' && o && !o.dead && !o.revealed && me?.masterAlive && !me.retired && (o.rel?.[me.id] ?? 0) >= 0 && rng.chance(OVREL.eventChance)) {
    o.rel ||= {}; o.rel[me.id] = (o.rel[me.id] || 0) + OVREL.gift;
    api.emit(state, OVREL.talk.event, {}, { O: o.name, Am: me.master.name }, 'overseer', `監督役との関係+${OVREL.gift}（${o.rel[me.id]}）`, { factions: [me.id] });
  }
}

// =============================================================
// 決断の追加
// =============================================================
const V2 = (s, f, api) => V(s, api, f);
registerDecision({ key: '眠る', cat: '生活', desc: '時間を決めて眠る。魔力がよく回復し、マスターの生命と戦意も戻る。英霊の記憶を夢に見ることも。寝すぎると英霊に呆れられる',
  cond: (s, f) => (!f.masterAlive ? { ok: false, hidden: true } : f.sleepPlan > 0 ? { ok: false, reason: 'もう眠る予定だ' } : { ok: true }),
  choose: () => Object.entries(SLEEP.plans).map(([k, p]) => ({ key: k, label: p.label, desc: '' })),
  run: (s, f, api, k) => { f.sleepPlan = SLEEP.plans[k].slots; say(s, api, SLEEP.talk.start, f, V2(s, f, api), 'decision-done', `この先${f.sleepPlan}時間帯は眠る`, { factions: [f.id] }); NT.onSleep(s, f); } }, '仕事を休む');
registerDecision({ key: '別行動する', cat: '戦略', desc: 'マスターは拠点に残り、英霊だけで動く。マスターが眠っていても英霊は動ける。単独行動を持たない英霊はやや弱る（攻撃×0.9）',
  cond: (s, f) => (!f.alive || !f.masterAlive ? { ok: false, hidden: true } : f.split ? { ok: false, reason: 'すでに別行動中' } : { ok: true }),
  choose: (s, f) => (f.companion ? [{ key: 'cm', label: '同行者はマスターと残る', desc: '拠点での調べものが捗る（×1.6）。同行者の見張りは英霊に付かない' }, { key: 'cs', label: '同行者は英霊と行く', desc: '同行者の見張り・情報収集を英霊側で使う' }] : [{ key: 'solo', label: '英霊を送り出す', desc: soloOk(f) ? '単独行動があるので弱らない' : '攻撃×0.9・防御×0.95' }]),
  run: (s, f, api, k) => { f.split = { companion: k === 'cm' ? 'master' : k === 'cs' ? 'servant' : null }; f.location = f.location; say(s, api, SPLIT.talk.start, f, V2(s, f, api), 'decision-done', `別行動：英霊は単独で行動${soloOk(f) ? '（単独行動）' : '（攻撃×0.9）'}`, { factions: [f.id] }); } }, '拠点を移す');
registerDecision({ key: '合流する', cat: '戦略', desc: '別行動をやめ、英霊とマスターが再び一緒に動く',
  cond: (s, f) => (f.split ? { ok: true } : { ok: false, hidden: true }),
  run: (s, f, api) => { f.split = null; say(s, api, SPLIT.talk.join, f, V2(s, f, api), 'decision-done', '合流', { factions: [f.id] }); } }, '拠点を移す');
registerDecision({ key: '英霊に師事する', cat: '強化', desc: (s, f) => { const st = discipleStance(f.servant); const R = discipleReq(s, f); return `【一度きり】英霊に弟子入りを願い出る（魔力${GROWTH.mana}${ACTIVITY.useFatigue ? `・眠気${GROWTH.fatigue}` : ''}）。認められればその場で大きく成長し、以後の修行の効率が大きく上がる。英霊の構え：${st}（${R.label}）${R.bond ? `／ 必要：絆「${R.bond}」以上・主への評価${R.respect}以上${R.eased ? '（状況により緩和）' : ''} ／ 受け入れられる見込み：${Math.round(discipleChance(f, s) * 100)}%` : ''}${R.need.why.length ? ` ／ 英霊の思い：${R.need.why.join('・')}` : ''}`; },
  cond: (s, f) => {
    if (!f.alive || !f.masterAlive) return { ok: false, reason: '英霊がいない' };
    if (f.discipleOf === f.servant.id) return { ok: false, hidden: true };
    const st = discipleStance(f.servant); const S = discipleReq(s, f);
    if (st === '拒否') return { ok: false, sealed: true, reason: 'この英霊は弟子を取らない' };
    if (!bondAtLeast(f, S.bond)) return { ok: false, sealed: true, reason: `絆が「${S.bond}」以上で解禁（英霊の構え：${st}）` };
    if ((f.respect || 0) < S.respect) return { ok: false, sealed: true, reason: `主への評価が足りない（${f.respect || 0}／${S.respect}）。英霊の好む方針をとる・戦いに勝つと上がる` };
    if (s.phaseIndex < (f.studyReady || 0)) return { ok: false, reason: '断られたばかりだ。少し時間を置こう' };
    if (f.mana < GROWTH.mana) return { ok: false, reason: '魔力が足りない' };
    return { ok: true };
  },
  run: (s, f, api) => {
    f.mana -= GROWTH.mana; f.fatigue = Math.min(100, (f.fatigue || 0) + GROWTH.fatigue);
    const p = discipleChance(f, s); const st = discipleStance(f.servant);
    if (!s.rng.chance(p)) {
      f.studyReady = s.phaseIndex + DISCIPLE.failCooldownDays * PPD;
      api.emit(s, DISCIPLE.talk.refuse, { tone: toneOf(f) }, V(s, api, f), 'decision-done', `弟子入りを断られた（見込み${Math.round(p * 100)}%）`, { factions: [f.id] });
      api.bondChange(s, f, DISCIPLE.failBond, '弟子入りを断った', api);
      return;
    }
    f.discipleOf = f.servant.id;
    revealTalent(s, f, api); // 鑑識眼：隠れた素質を見抜く
    api.emit(s, DISCIPLE.talk.accept, { tone: toneOf(f) }, V(s, api, f), 'decision-done', `弟子入りを認められた（見込み${Math.round(p * 100)}%・英霊の構え：${st}）`, { factions: [f.id], important: true });
    growth(s, f, api, DISCIPLE.oneTimeMul * DISCIPLE.stances[st].bonus); api.bondChange(s, f, 6, '弟子入り', api);
    if (f.id === s.playerId && forteOf(f.servant).length) api.log(s, 'growth', `（師弟になった。${api.S(f)}の得意技能――${forteOf(f.servant).join('・')}――は、手を借りると2段上がる。修行で教わることもある）`, '', { factions: [f.id] }); // 一度だけの案内（師事は一度きり）
    // 兵法・統率の英霊に師事が認められた：戦術+1（案C。MASTER_TEXT_DRAFT K）
    if (!f.tacticsGift && commanderServant(f.servant)) {
      const before = tacticsLv(f); f.tacticsGift = true; const after = tacticsLv(f);
      api.log(s, 'growth', `${api.S(f)}は、卓の上に石を並べてみせた。――どこに立ち、どこを捨て、いつ退くか。${f.master.name}は、${api.S(f)}から兵法を授かった。`, `戦術 ${dots(before)} → ${dots(after)}`, { factions: [f.id], important: true });
    }
  } }, '陣地を作成する');
registerDecision({ key: '魔術工房を構える', cat: '強化', desc: `拠点に魔術工房（陣地「結界」）を構える。魔力${FORT.manaPer}を使う。段階的に強化できる`,
  cond: (s, f) => {
    if (!canBuildWorkshop(f)) return { ok: false, hidden: true };
    if (f.fort) return { ok: false, reason: '陣地はすでにある' };
    if (f.location !== f.home) return { ok: false, reason: '拠点にいる時だけ' };
    if (f.mana < FORT.manaPer) return { ok: false, reason: '魔力が足りない' };
    return { ok: true };
  },
  run: (s, f, api) => { f.mana -= FORT.manaPer; f.fort = 1; f.workshop = true; api.log(s, 'decision-done', `${f.master.name}は拠点に魔術工房を構えた。結界が静かに張り巡らされる。`, `陣地：${FORT.levels[1].name}（${FORT.levels[1].desc}）`, { factions: [f.id] }); afterWorkshop(s, f, api); } }, '陣地を作成する');
registerDecision({ key: '陣地を強化する', cat: '強化', desc: '拠点の陣地を一段階強化する（結界→工房→要塞→神殿）。キャスター・陣地作成なら神殿まで',
  cond: (s, f) => {
    if (!canBuildWorkshop(f)) return { ok: false, hidden: true };
    if (!f.fort) return { ok: false, reason: 'まず陣地（工房）が必要' };
    if (f.fort >= maxFort(f)) return { ok: false, reason: `これ以上は強化できない（最大：${FORT.levels[maxFort(f)].name}）` };
    if (f.location !== f.home) return { ok: false, reason: '拠点にいる時だけ' };
    if (s.phaseIndex < (f.fortReady || 0)) return { ok: false, reason: '前の強化が馴染むまで待つ' };
    if (f.mana < FORT.manaPer * f.fort) return { ok: false, reason: `魔力が足りない（${FORT.manaPer * f.fort}必要）` };
    return { ok: true };
  },
  run: (s, f, api) => {
    f.mana -= FORT.manaPer * f.fort; f.fatigue = Math.min(100, (f.fatigue || 0) + FORT.fatigue); f.fort++; f.fortReady = s.phaseIndex + FORT.cooldownDays * PPD;
    api.log(s, 'decision-done', `拠点の陣地が「${FORT.levels[f.fort].name}」へと強化された。`, FORT.levels[f.fort].desc, { factions: [f.id] });
  } }, '罠を仕掛ける');
registerDecision({ key: '使い魔を放つ', cat: '情報', desc: `選んだエリアに使い魔を放つ（${FAMILIAR.days}日間・魔力${FAMILIAR.mana}）。そこにいる敵の居場所と手がかりが分かる。ただし敵に勘付かれると破壊される`,
  cond: (s, f) => {
    if (!f.masterAlive) return { ok: false, hidden: true };
    if (famMax(f) <= 0) return { ok: false, reason: '魔術の心得がなく、使い魔を扱えない（キャスターの英霊か、使い魔の装備があれば放てる）' };
    if ((f.familiars?.length || 0) >= famMax(f)) return { ok: false, reason: `放てる使い魔は${famMax(f)}体まで` };
    if (f.mana < FAMILIAR.mana) return { ok: false, reason: '魔力が足りない' };
    return { ok: true };
  },
  choose: (s, f) => s.map.areas.filter((a) => a.id !== f.location && !(f.familiars || []).some((x) => x.area === a.id))
    .map((a) => ({ a, d: distOf(s, f.location, a.id), seen: visibleEnemies(s, f).some((e) => e.location === a.id && tracked(s, f.id, e.id)) }))
    .sort((p, q) => q.seen - p.seen || p.d - q.d).slice(0, 10)
    .map(({ a, d, seen }) => ({ key: a.id, label: `${a.name}${seen ? '（敵の目撃あり）' : ''}`, desc: `距離${d}・${a.tags.join('・')}` })),
  run: (s, f, api, areaId) => sendFamiliar(s, f, areaId, api) });
registerDecision({ key: '会いに行く', cat: '親愛', desc: '他陣営のマスターや英霊に会いに行き、言葉を交わす。親愛が深まる。成人同士なら恋愛に発展することも',
  cond: (s, f) => {
    if (!f.masterAlive) return { ok: false, hidden: true };
    if (s.phaseIndex < (f.visitReady || 0)) return { ok: false, reason: '少し間を置こう' };
    return visitTargets(s, f).length ? { ok: true } : { ok: false, reason: '会ったことのある相手がいない（敵対的な陣営は除く）' };
  },
  choose: (s, f) => visitTargets(s, f).map((k) => { const c = charOf(s, k); return { key: k, label: `${c.name}`, desc: `${c.kind === 'M' ? 'マスター' : '英霊'}・${affStage(s, k)}（${Math.round(affOf(s, k))}）` }; }),
  run: (s, f, api, key) => visit(s, f, key, api) });
registerDecision({ key: '想いを告げる', cat: '親愛', desc: `「惹かれ合う」相手に想いを告げる（親愛${AFFECTION.confessAt}以上で成就）。恋人がいるとエンディングが変わる`,
  cond: (s, f) => {
    if (!f.masterAlive || s.lover) return { ok: false, hidden: true };
    return confessTargets(s).length ? { ok: true } : { ok: false, hidden: true };
  },
  choose: (s) => confessTargets(s).map((k) => ({ key: k, label: charOf(s, k).name, desc: affStage(s, k) })),
  run: (s, f, api, key) => {
    const c = charOf(s, key); const v = affOf(s, key);
    const need = c.own ? 55 : AFFECTION.confessAt;
    if (v >= need) {
      s.lover = key;
      WM.confessionScene(s, f, c, key, true, api); // 前置き→思い出→告白→返事→余韻
      api.log(s, 'system', `恋人になった（親愛${Math.round(v)}）`, '', { factions: [f.id, c.f.id] });
      if (!c.own) { frelAdd(s, f, c.f, 30); } else api.bondChange(s, f, 8, '想いが通じた', api);
    } else {
      WM.confessionScene(s, f, c, key, false, api);
      api.log(s, 'system', `まだ届かない（親愛${Math.round(v)}／${need}）`, '', { factions: [f.id, c.f.id] });
      if (!c.own) s.aff[key] = (s.aff[key] || 0) - 5; else api.bondChange(s, f, -2, '気まずい空気', api);
    }
  } });
registerDecision({ key: '監督役を暗殺する', cat: '監督役', desc: (s, f) => `教会を襲い、監督役を消す。成功すれば討伐令も警告もなくなり、預託令呪を奪える。失敗すれば討伐令の標的になる。他陣営からは非難される ／ 成否：${oddsLabel(overseerOdds(s, f))}`,
  cond: (s, f) => {
    const o = s.overseer;
    if (!o || o.dead || !f.alive || !f.masterAlive) return { ok: false, hidden: true };
    const able = f.servant.class === 'アサシン' || hasSkill(f.servant, '気配遮断') || f.master.role === '傭兵' || parseAlign(f.master.alignment).good < 0 || (o.suspicion?.[f.id] || 0) >= 3;
    if (!able) return { ok: false, hidden: true };
    if (isGood(f.servant) && bondAtLeast(f, '信頼') && !(o.suspicion?.[f.id] >= 3)) return { ok: false, sealed: true, reason: '英霊が聖職者殺しを拒む（監督役への疑念が3以上なら別）' };
    return { ok: true };
  },
  run: (s, f, api) => assassinateOverseer(s, f, api) });

function visitTargets(s, f) {
  const out = [];
  for (const o of s.factions) {
    if (o === f || o.hidden || !s.seen?.[o.id] || frelGet(s, f, o) < -20) continue;
    if (o.masterAlive && !o.retired) out.push(`M:${o.id}`);
    if (o.alive) out.push(`S:${o.id}`);
  }
  return out;
}
function confessTargets(s) {
  const me = playerOf(s);
  const list = Object.keys(s.aff || {}).filter((k) => charOf(s, k)?.alive && romanceOk(s, k) && affOf(s, k) >= 60);
  if (me?.alive && romanceOk(s, `S:${me.id}`) && me.bond >= 40) list.push(`S:${me.id}`);
  return list;
}
function visit(s, f, key, api) {
  const c = charOf(s, key); if (!c) return;
  f.fatigue = Math.min(100, (f.fatigue || 0) + AFFECTION.visitFatigue); f.visitReady = s.phaseIndex + AFFECTION.visitCooldown;
  const d = Math.round(s.rng.range(...AFFECTION.visit)) + (shared(f.master, c.ch) ? AFFECTION.sharedLike : 0);
  const v = affOf(s, key);
  const mixed = c.kind === 'M' && adult(f.master) !== adult(c.ch);
  const list = mixed ? AFFECTION.talkText.visitFamily : v >= 50 && romanceOk(s, key) ? AFFECTION.talkText.visitClose : AFFECTION.talkText.visitFriend;
  api.emit(s, list, {}, { Am: f.master.name, T: c.name, fav: c.ch.favorites?.[0] || c.ch.hobbies?.[0] || '好きなもの', loc: areaOf(s, c.f).name, rel: 'きょうだい' }, 'affection', `親愛+${d}${shared(f.master, c.ch) ? '（好みが合う）' : ''}`, { factions: [f.id, c.f.id] });
  affGain(s, key, d, '会いに行った', api);
  frelAdd(s, f, c.f, 4);
  // 会えば相手の好みも少し分かる
  api.intelEvent(s, f, c.f, 'exchange', { amount: 0.3 });
}
export function overseerOdds(s, f) {
  const o = s.overseer; const A = OVREL.assassin; if (!o) return 0;
  const guard = o.hiddenFid && s.factions.find((x) => x.id === o.hiddenFid)?.alive ? A.guard : 0;
  return r2(clamp(A.base + f.sc.combat.presence * A.presence + f.master.prof.ambush * A.ambush - guard, 0.05, 0.85));
}
function assassinateOverseer(s, f, api) {
  const o = s.overseer;
  const p = overseerOdds(s, f);
  if (s.rng.chance(p)) {
    o.dead = true; o.bounty = null;
    api.emit(s, OVREL.talk.assassinOk, {}, { O: o.name }, 'overseer', `監督役の暗殺に成功（${p}）／ 預託令呪${o.deposit || 0}画を奪った`, { factions: [f.id], important: true });
    f.seals += o.deposit || 0; o.deposit = 0;
    const hf = o.hiddenFid && s.factions.find((x) => x.id === o.hiddenFid);
    if (hf?.masterAlive) { hf.masterAlive = false; hf.hidden = false; api.log(s, 'overseer', `監督役と密かに契約していた${api_S(hf)}が、主を失って姿を現した。`, '裏の契約が露見', { factions: [hf.id] }); api.becomeStray(s, hf); }
    for (const x of s.factions) if (x !== f && x.masterAlive) frelAdd(s, f, x, -10);
    if (isGood(f.servant)) api.bondChange(s, f, -6, '聖職者を手にかけた', api);
  } else {
    o.rel ||= {}; o.rel[f.id] = (o.rel[f.id] || 0) - 50;
    o.bounty = { target: f.id, until: s.phaseIndex + OVERSEER.bountyTurns * PPD, unfair: false }; o.bountyCount = (o.bountyCount || 0) + 1;
    api.emit(s, OVREL.talk.assassinNg, {}, { O: o.name }, 'overseer', `暗殺失敗（${p}）→ 主人公陣営に討伐令`, { factions: [f.id], important: true });
  }
}

// ---------- 既存の選択・決断への追加 ----------
// 陣地の大展開（宝具効果.陣地の大展開。バーナムの大テント：作者 2026-12-10）：陣地を作成すると、段階を踏まずに最大まで一気に展開する
export const grandDeploy = (f) => /^(はい|する|true|yes|○|〇)/i.test(String([].concat(f?.servant?.npEffect?.陣地の大展開 || '')[0] || '').trim());
export function afterWorkshop(s, f, api) {
  if (!grandDeploy(f) || !f.fort) return;
  const top = maxFort(f); if (f.fort >= top) return;
  f.fort = top; f.workshop = true; f.fortReady = s.phaseIndex;
  api.log(s, 'narr', `${api.S(f)}が指を鳴らした。――次の瞬間、拠点は巨大なテントと色とりどりの旗に覆われていた。設営は一夜どころか、一瞬だった。`, `陣地の大展開：段階を踏まずに「${FORT.levels[top].name}」まで展開`, { factions: [f.id], important: true });
}
HOOKS.afterWorkshop = afterWorkshop;
HOOKS.afterTrain = (s, f, api, mul) => {
  growth(s, f, api, mul);
  // 師事している英霊との修行：得意技能を教わることがある（30%×教わってからの修行の回数。1騎から2つまで。MASTER_TEXT_DRAFT K）
  const L = learnFromMaster(s, f);
  if (L) api.log(s, 'growth', `――稽古の終わりに、${api.S(f)}はもうひとつ、手ほどきをした。${f.master.name}は【${L.name}】${L.first ? 'を、初めて身につけた。' : 'のこつを掴んだ。'}`, `得意技能を教わった：${L.name} ${dots4(L.before)} → ${dots4(L.after)}（${api.S(f)}から教わった技能 ${L.n}/2）`, { factions: [f.id], important: true });
};
HOOKS.overseerOptions = (state, f) => [
  ...(state.overseer.coop === f.id ? [] : [{ key: 'coop', label: '協力を申し出る', desc: '監督役との関係が深まり、毎朝ほかの陣営の動向を教えてもらえる（裏があるかもしれない）' }]),
  { key: 'cleanup', label: '後始末を手伝う', desc: 'いちばん騒がしいエリアの騒乱度−1.5、警告が1つ減り、監督役との関係が深まる' },
];
HOOKS.overseerResolve = (state, f, key, api) => {
  const o = state.overseer; o.rel ||= {};
  o.rel[f.id] = (o.rel[f.id] || 0) + OVREL.visit;
  if (key === 'coop') {
    o.coop = f.id; o.rel[f.id] += OVREL.coop;
    api.emit(state, o.pattern === '中立' ? OVREL.talk.coop : OVREL.talk.coopDark, {}, { O: o.name }, 'overseer', `監督役と協力関係（関係${o.rel[f.id]}）`, { factions: [f.id] });
  }
  if (key === 'cleanup') {
    f.fatigue = Math.min(100, (f.fatigue || 0) + 15);
    const a = state.map.areas.slice().sort((x, y) => (y.disturbance || 0) - (x.disturbance || 0))[0];
    if (a) a.disturbance = r2(Math.max(0, (a.disturbance || 0) - 1.5));
    o.warnings[f.id] = Math.max(0, (o.warnings[f.id] || 0) - 1); o.rel[f.id] += OVREL.cleanup;
    api.emit(state, OVREL.talk.cleanup, {}, { O: o.name, Am: f.master.name }, 'overseer', `後始末：${a?.name}の騒乱度−1.5・警告−1（関係${o.rel[f.id]}）`, { factions: [f.id] });
  }
};

// =============================================================
// 難易度・支持者（NPCからの交友）・操作のヒント
// =============================================================
export const diffOf = (state) => DIFFICULTY[state.config?.difficulty] || DIFFICULTY.普通;
/** 開幕：難易度の友好度補正・高名なマスターへの支持・操作のヒント */
export function openingHooks(state, api) {
  const me = playerOf(state); if (!me) return;
  const DF = diffOf(state);
  const famous = MS.paramOf(me.master, '家') >= 4 || FANS.famousRoles.includes(me.master.role) || (me.master.affilTags || []).some((t) => FANS.famousTags.includes(t)) || me.sc.spirit >= 1.3;
  const fame = FANS.famousRoles.includes(me.master.role) ? `${me.master.role}としての名声` : me.sc.spirit >= 1.3 ? '従える英霊の格' : '家名';
  for (const o of state.factions) {
    if (o === me || !o.masterAlive) continue;
    if (DF.frel) frelAdd(state, me, o, DF.frel);
    if (o.hidden) continue; // 隠れた陣営（教皇・隠者）の噂は流れない
    const p = FANS.base + (famous ? FANS.famous : 0) + (parseAlign(o.master.alignment).good > 0 ? FANS.good : 0) + (o.master.personality === '好戦' ? FANS.warlike : 0) + DF.fan;
    if (!state.rng.chance(Math.max(0, p))) continue;
    o.fan = true; frelAdd(state, me, o, FANS.frel);
    state.aff[`M:${o.id}`] = (state.aff[`M:${o.id}`] || 0) + FANS.aff;
    api.emit(state, FANS.rumor, {}, { Am: me.master.name, Bm: o.master.name, fame }, 'affection', `支持者：友好度+${FANS.frel}・親愛+${FANS.aff}`, { factions: [me.id] });
    state.log[state.log.length - 1].text += `（情報源：${infoSource(me)}）`;
  }
  // 知名度：有名な英霊は一目置かれ（友好度）、マスターも誇らしい（絆）。ただし正体は隠しにくい
  for (const f of state.factions) {
    const T = FAME.tiers[fameOf(f.servant)];
    if (f.alive && f.masterAlive && T.bond) f.bond = Math.min(100, f.bond + T.bond);
    if (T.frel) for (const o of state.factions) if (o !== f && o.masterAlive) frelAdd(state, f, o, T.frel);
  }
  { const fm = fameOf(me.servant); if (me.alive) api.log(state, 'fuel', `${api_S(me)}の知名度：${fm}。${fm === '極' || fm === '高' ? '名高い英霊だ。他陣営から一目置かれるが、姿や得物から正体を見抜かれやすい。' : fm === '低' ? '知る人の少ない英霊だ。正体を隠して立ち回りやすい。' : '程よく知られた英霊だ。'}`, `知名度${fm}：他陣営の推理×${FAME.tiers[fm].intel}・友好度${FAME.tiers[fm].frel >= 0 ? '+' : ''}${FAME.tiers[fm].frel}・絆+${FAME.tiers[fm].bond}`, { factions: [me.id] }); }
}
export function tutorialHints(state, api) {
  const me = playerOf(state); if (!me) return;
  for (const t of TUTORIAL) api.log(state, 'tutorial', t, '', { factions: [me.id] });
}
/** 追加ロールによる、監督役との最初の関係（宗教家は近く、アウトロー・犯罪者は警戒される。マスク） */
export function sheetOpening(state) {
  const o = state.overseer; if (!o) return;
  o.rel ||= {};
  for (const f of state.factions) for (const r of f.master.sheet?.extraRoles || []) if (MS_ROLES[r]?.overseer) o.rel[f.id] = (o.rel[f.id] || 0) + MS_ROLES[r].overseer;
  for (const f of state.factions) if (MY.overseerFriend(f.master)) o.rel[f.id] = (o.rel[f.id] || 0) + 6; // 教会の神父・修道女：監督役と同じ教会
}
/** 友好的なNPCが、自分から主人公に会いに来る（夕方） */
function npcBefriend(state, api) {
  const me = playerOf(state); if (!me?.masterAlive || me.retired) return;
  for (const o of state.factions) {
    if (o === me || !o.masterAlive || o.hidden || o.retired) continue;
    const ok = o.fan || frelGet(state, me, o) >= FANS.needFrel || affOf(state, `M:${o.id}`) >= FANS.needAff;
    if (!ok || !state.rng.chance(FANS.visitChance)) continue;
    const kind = state.rng.weighted([['visit', 3], ['gift', 1], ['info', 1.5]], ([, w]) => w)[0];
    const others = visibleEnemies(state, me).filter((x) => x !== o);
    const tgt = kind === 'info' ? state.rng.pick(others) : null;
    if (kind === 'info' && !tgt) continue;
    state.seen ||= {}; state.seen[o.id] = true;
    const vv = { Am: me.master.name, Bm: o.master.name, C: tgt ? api_S(tgt) : '', loc: tgt ? areaOf(state, tgt).name : '' };
    let detail = '';
    if (kind === 'visit') { affGain(state, `M:${o.id}`, 5, '向こうから会いに来た', api); frelAdd(state, me, o, 3); detail = '親愛+5・友好度+3'; }
    if (kind === 'gift') { me.mana = Math.min(me.manaMax, me.mana + 12); frelAdd(state, me, o, 2); detail = '魔力+12'; }
    if (kind === 'info') { track(state, me, tgt, PPD); detail = '居場所が分かった'; }
    api.emit(state, FANS.events[kind], {}, vv, 'affection', `${o.master.name}からの交友：${detail}`, { factions: [me.id, o.id] });
  }
}

// =============================================================
// 主人公のマスターが倒れた時：同行者が引き継ぐか、観戦へ
// =============================================================
export function onPlayerMasterDown(state, f, api) {
  if (f.id !== state.playerId || state.takeoverAsked) return;
  state.takeoverAsked = true;
  if (f.alive && f.companion && !f.retired) { queueDecision(state, { kind: 'takeover' }); activateDecision(state, api); return; }
  api.log(state, 'status', `${f.master.name}は倒れた。主人公の物語はここで終わり、以降は観戦モードで聖杯戦争の行方を見届ける。`, '', { important: true });
}
registerChoice('takeover', {
  build: (state) => {
    const f = playerOf(state); const c = f.companion?.data;
    if (!c || !f.alive) return null;
    return { title: 'マスターが倒れた', text: `${f.master.name}は倒れた。主を失った英霊の前に、同行者の${c.name}がいる。契約を引き継げば、${c.name}を主人公として戦いを続けられる。`,
      options: [{ key: 'take', label: `${c.name}が契約を引き継ぐ`, desc: `令呪${TAKEOVER.seals}画を受け継ぎ、${c.name}が新しいマスターになる` }, { key: 'watch', label: '引き継がない（観戦する）', desc: '英霊ははぐれになり、以降は観戦モード' }] };
  },
  resolve: (state, d, key, api) => {
    const f = playerOf(state); const c = f.companion?.data;
    if (key !== 'take' || !c || !f.alive) { api.log(state, 'status', '主人公の物語はここで終わった。以降は観戦モード。', '', {}); return; }
    const old = f.master;
    const m = normalizeMaster({ ID: `${c.id}_m`, 名前: c.name, 性格: c.personality || '慎重', 属性: c.alignment || old.alignment, 年齢: c.age });
    Object.assign(m, { prof: { magic: 1, scheme: 1, ambush: 1, terrain: 1, ...c.prof }, appearance: c.appearance || '', birthplace: c.birthplace || '', favorites: c.favorites || [], hobbies: c.hobbies || [], affiliation: c.affiliation || '', dailyLife: null, role: null, origin: '巻き込まれ' });
    const mc = computeMaster(m);
    const back = returnCompanionGear(f); // 同行者に預けていた装備は、新しい主（同行者本人）の道具袋へ
    api.emit(state, TAKEOVER.text, {}, { Am: old.name, C: c.name, A: api_S(f) }, 'reveal', `新しいマスター：${c.name}（令呪${TAKEOVER.seals}画）`, { factions: [f.id], important: true });
    Object.assign(f, { master: m, mc, masterAlive: true, mHp: mc.maxHp, mMaxHp: mc.maxHp, mana: Math.round(mc.manaMax * 0.5), manaMax: mc.manaMax, seals: TAKEOVER.seals, companion: null, fatigue: ACTIVITY.useFatigue ? 30 : 0, split: null,
      tags: f.tags.filter((t) => !['はぐれ', 'マスター喪失'].includes(t)) });
    state.takeoverAsked = false;
    if (back.length) api.log(state, 'status', `${c.name}は、預かっていた${back.join('・')}を手に取った。`, '同行者の装備は道具袋に戻った（決断「支度を整える」の【装備】で身につけられる）', { factions: [f.id] });
    api.bondChange(state, f, TAKEOVER.bond - f.bond * 0.5, '主の遺志を継ぐ者', api);
  },
});

// =============================================================
// 成功率の目安（奇襲・暗殺）と、戦い方の指示
// =============================================================
const tagSum = (area, key) => area.tags.reduce((s, t) => { const v = LOCATION_TAG_RULES[t]?.[key]; return s + (typeof v === 'number' ? v : 0); }, 0);
/** 三角分布（一様乱数2つの差）で「差がしきい値を超える」確率 */
function triP(diff, th = 0.15, w = 0.3) {
  const c = th - diff;
  if (c >= w) return 0; if (c <= -w) return 1;
  return c >= 0 ? ((w - c) ** 2) / (2 * w * w) : 1 - ((w + c) ** 2) / (2 * w * w);
}
export function ambushOdds(state, a, b) {
  if (b.masterAlive && b.activity === '睡眠' && !b.split) return 0.95;
  const area = areaOf(state, a);
  const base = (f) => f.master.prof.ambush * 0.05 + f.sc.combat.presence * 0.06 + tagSum(area, 'ambush') + (POLICIES[f.policy]?.ambush || 0) - area.visibility * 0.03;
  const diff = (base(a) + 0.05 - (companionActive(b) ? companionParam(b, 'watch') : 0) - fatiguePenalty(b).ambushDef) - (base(b) - (companionActive(a) ? companionParam(a, 'watch') : 0) - fatiguePenalty(a).ambushDef);
  return r2(clamp(triP(diff), 0.03, 0.95));
}
export const oddsLabel = (p) => `${p >= 0.7 ? '成功しやすい' : p >= 0.45 ? '五分五分' : p >= 0.2 ? '難しい' : '無謀'}（目安${Math.round(p * 100)}%）`;
CHOICE_HOOKS.ambushOdds = (state, a, b) => oddsLabel(ambushOdds(state, a, b));
CHOICE_HOOKS.afterEncounter = (state, mode, api) => {
  if (['fight', 'ambush'].includes(mode) && state.battleMode === '都度指示する') {
    const f = playerOf(state);
    queueDecision(state, { kind: 'tactics', at: state.phaseIndex, battles: f?.record?.battles ?? 0 }); // 戦いが先に済んでいたら出さない（build で確かめる） // 一度だけの案内（MASTER_TEXT_DRAFT H）：指揮で戦い方が増えた
    if (f?.alive && tacOptions(f).length && !(state.hints ||= {}).cmdTac) { state.hints.cmdTac = true; api?.log(state, 'narr', `――${f.master.name}の指揮の力で、戦い方の選択肢が増えている。`, `使える戦い方：${tacOptions(f).map((k) => TACTICS[k].label).join('・')}`, { factions: [f.id] }); }
  }
};
registerChoice('tactics', {
  build: (state, q) => {
    const f = playerOf(state); if (!f?.alive) return null;
    if (q && q.at != null && (q.at !== state.phaseIndex || (f.record?.battles ?? 0) > q.battles)) return null; // 戦いがもう終わっている（作者の指摘：戦闘後に「戦い方」が出る）
    return { title: '戦い方', text: 'どう戦う？（この戦いの間だけ有効）', options: Object.entries(TACTICS).filter(([k]) => k !== '令呪' || f.seals > 0).filter(([k]) => k !== '援護' || f.masterAlive).filter(([k]) => !TACTIC_FILTER.fn || TACTIC_FILTER.fn(state, f, k)).filter(([k]) => k !== '宝具' || canOrderNP(f)).filter(([k]) => !TACTICS[k].cmd || tacOk(f, k)).map(([k, t]) => ({ key: k, label: t.label, desc: t.desc })) };
  },
  resolve: (state, d, key) => { state.playerTactic = { key, at: state.phaseIndex }; },
});
/** 主人公の戦い方（その時間帯だけ有効） */
/** 隊列の選択肢を出すかどうか（formation.js が差し込む） */
export const TACTIC_FILTER = { fn: null };
export function tacticOf(state, f) {
  if (f.id !== state.playerId) return TACTICS.標準;
  const t = state.playerTactic; return t && t.at === state.phaseIndex ? TACTICS[t.key] || TACTICS.標準 : TACTICS.標準;
}
/** 戦闘開始時：令呪で強化して挑む */
export function tacticStart(state, f, used, api, foe) {
  const t = tacticOf(state, f);
  // 指揮の戦い方（陣形・癖・息・見せかけ）。NPC と、戦闘が「自動」の主人公は、使える時に自分で選ぶ
  const me = f.id === state.playerId;
  const pk = me && state.playerTactic?.at === state.phaseIndex ? state.playerTactic.key : null;
  if (foe && f.masterAlive) tacBegin(state, f, foe, CMD_TACTICS.includes(pk) ? pk : null, !me || state.battleMode !== '都度指示する', api);
  if (t.seal && f.seals > 0) {
    f.seals--; const sb = SB.sealBoost(state, f); api.sealMana(state, f);
    api.log(state, 'narr', `${f.master.name}は令呪を掲げた。${sealSpeech(f.master, 'boost', api_S(f))}`, `${SB.sealNote(sb)} ／ 残り${f.seals}画`, { factions: [f.id] }); // 言い回しはマスターの性格で
    state.playerTactic = { ...state.playerTactic, key: '全力' };
  }
}

// =============================================================
// 情報の出どころ・開幕時に分かっていること
// =============================================================
/** 主人公の情報源：同行者／役職や所属の伝手／街の噂 */
export function infoSource(f) {
  if (f.companion && f.companion.injured <= 0) return `同行者の${f.companion.data.name}が調べてきた`;
  if (f.master.role && !['学生'].includes(f.master.role)) return `${f.master.role}としての伝手`;
  if (f.master.affiliation) return `${f.master.affiliation.replace(/（.*?）/g, '')}の伝手`;
  return '街で耳にした噂';
}
export function openingIntel(state, api) {
  const me = playerOf(state); if (!me?.masterAlive) return;
  const n = state.factions.filter((f) => f.alive && !f.hidden).length;
  const known = state.factions.filter((o) => o !== me && state.intel[me.id]?.[o.id]?.points > 0).length;
  api.log(state, 'status', `【開幕時に分かっていること】参加する英霊は${n}騎（情報源：監督役の通達・霊器盤）。${known ? `うち${known}騎については、すでに噂を掴んでいる（情報源：${infoSource(me)}）。` : '他陣営の正体については、まだ何も分からない。'}`, '', { factions: [me.id] });
}

// =============================================================
// 真名の推測・正体の隠匿
// =============================================================
const guessable = (state, me, t) => {
  const rec = state.intel[me.id]?.[t.id];
  if (!rec || rec.revealed || !rec.contacted || rec.guess) return false;
  const easy = knowsLegend(me, t) || ['高', '極'].includes(fameOf(t.servant));
  return rec.stage >= (easy ? 1 : FAME.guessStage);
};
function guessOptions(state, me) {
  const out = [];
  for (const t of visibleEnemies(state, me).filter((x) => guessable(state, me, x))) {
    const d = t.servant.deduction;
    let names = [t.servant.name, ...(d.decoys || [])].filter((v, i, a) => v && a.indexOf(v) === i);
    if (names.length < 4) { // 誤認候補が少ない英霊は、同じクラスや他の英霊の名前で補う（正解が1つだけにならないように）
      const pool = state.factions.filter((x) => x !== t).flatMap((x) => [x.servant.name, ...(x.servant.deduction.decoys || [])]).filter((n) => n && !names.includes(n));
      const h = [...t.id + t.servant.class].reduce((s2, c) => s2 + c.charCodeAt(0), 0);
      for (let k = 0; names.length < 4 && pool.length; k++) names.push(pool.splice((h + k * 7) % pool.length, 1)[0]);
    }
    names = names.sort();
    for (const nm of names) out.push({ key: `${t.id}|${nm}`, label: `${labelOf(state, me, t)}は「${nm}」だ`, desc: knowsLegend(me, t) ? '伝承をよく知っている相手' : '' });
  }
  return out;
}
registerDecision({ key: '真名を推測する', cat: '情報', desc: `看破する前に、真名に当たりをつける。当たっていれば推理が進みやすく（×${FAME.guessRightMul}）、攻撃も通りやすい（×${FAME.guessAtk}）。看破した時にボーナス。外れていると推理が鈍る（いずれ気づく）。伝承をよく知っている相手・有名な英霊は早くから推測できる`,
  cond: (s, f) => (!f.masterAlive ? { ok: false, hidden: true } : guessOptions(s, f).length ? { ok: true } : { ok: false, reason: '推測できるほどの手がかりがない（判明度 中 以上。伝承を知っている／有名な英霊なら 低 から）' }),
  choose: (s, f) => guessOptions(s, f),
  run: (s, f, api, key) => {
    const [tid, name] = key.split('|'); const t = s.factions.find((x) => x.id === tid);
    const rec = s.intel[f.id][tid];
    rec.guess = name;
    if (name !== t.servant.name) { rec.hypothesis = name; rec.hypothesisDone = true; } // 外れ：誤った仮説として推理が鈍る（いずれ崩れる）
    api.emit(s, FAME.talk.guess, {}, { Am: f.master.name, name }, 'decision-done', '推測（当たっているかどうかは、看破するまで分からない）', { factions: [f.id] });
  } });
/** 看破した時、推測が当たっていたらボーナス */
export function onGuessRight(state, obs, tgt, api) {
  if (obs.id !== state.playerId) return;
  willChange(obs, FAME.guessRevealWill);
  api.emit(state, FAME.talk.guessRight, {}, { Am: obs.master.name }, 'growth', `推測的中：戦意+${FAME.guessRevealWill}・絆+${FAME.guessRevealBond}`, { factions: [obs.id] });
  api.bondChange(state, obs, FAME.guessRevealBond, '主の慧眼', api);
}
const svDisguise = (f) => (f.servant.skills || []).some((k) => /^変装/.test(k.name)); // 英霊自身が変装の名手
const canDisguise = (f) => svDisguise(f) || MS.perkLv(f.master, '変装') > 0 || f.master.prof.scheme >= 3 || ['傭兵', '名門の当主', '土地の管理者', '情報屋'].includes(f.master.role) || !!f.companion;
registerDecision({ key: '正体を隠す', cat: '戦略', desc: `変装させ、得物を持ち替えさせて、${FAME.disguiseDays}日間 外見や得物から正体を見抜かれにくくする（他陣営の推理×${FAME.disguiseMul}）。誇り高い英霊や名乗りたがりの英霊は嫌がる`,
  cond: (s, f) => {
    if (f.servant.noModern) return { ok: false, hidden: true }; // 現代の服に着替えない英霊
    if (!f.alive || !f.masterAlive) return { ok: false, hidden: true };
    if (!canDisguise(f) || !(f.record?.battles >= 1 || svDisguise(f))) return { ok: false, hidden: true }; // 変装の英霊は最初から // 策謀C以上・伝手・同行者があり、一度戦った後に解禁
    if (f.servant.deduction.nameDeclare === '積極' && isProudS(f) && !bondAtLeast(f, '信頼')) return { ok: false, sealed: true, reason: 'この英霊は姿を偽ることを拒む（絆が「信頼」以上なら説得できる）' };
    if ((f.disguise ?? -1) >= s.phaseIndex) return { ok: false, reason: 'すでに正体を隠している' };
    return { ok: true };
  },
  run: (s, f, api) => {
    f.disguise = s.phaseIndex + FAME.disguiseDays * PPD;
    const unhappy = f.servant.deduction.nameDeclare === '積極' || isProudS(f);
    api.emit(s, unhappy ? FAME.talk.disguiseProud : FAME.talk.disguise, {}, V(s, api, f), 'decision-done', `正体の隠匿：${FAME.disguiseDays}日間 他陣営の推理（外見・得物）×${FAME.disguiseMul}`, { factions: [f.id] });
    if (unhappy) { api.bondChange(s, f, -4, '姿を偽らされた', api); willChange(f, -8); }
  } }, '拠点を移す');
const isProudS = (f) => toneOf(f).some((t) => ['尊大', '武骨'].includes(t));

HOOKS.growthRoom = (f) => ['magic', 'body', 'observe', 'scheme', 'ambush'].some((k) => (f.growth?.[k] || 0) < growthCap(f));

// =============================================================
// 師事の受け入れ基準・修行の出来
// =============================================================
/** 英霊の「弟子を取る」構え */
export function discipleStance(s) {
  if (s.disciple && DISCIPLE.stances[s.disciple]) return s.disciple;
  if (s.class === 'バーサーカー') return '拒否';
  if (s.skills.some((k) => DISCIPLE.teacherSkills.some((n) => k.name.includes(n)))) return '歓迎';
  return inferToneTags(s).some((t) => ['尊大', '武骨'].includes(t)) ? '厳しい' : '普通';
}
/** 弟子入りが認められる見込み（絆が条件より高いほど・主への評価が高いほど上がる） */
/** 英霊の性格（師事の判断に使う） */
export function discipleTemper(sv) {
  const tones = inferToneTags(sv);
  if (tones.includes('狂気')) return '狂気';
  if (tones.includes('尊大')) return '誇り';
  if (tones.includes('武骨')) return '武人';
  if (tones.includes('軽薄')) return '気まぐれ';
  if (parseAlign(sv.alignment).good > 0 || tones.some((t) => ['丁寧', '温厚'].includes(t))) return '守護';
  return '標準';
}
/** 英霊が「主を強くすべきだ」と感じている度合い（性格×戦況）。理由つき */
export function discipleNeed(state, f) {
  const N = DISCIPLE_NEED; const tp = discipleTemper(f.servant); const T = N.temper[tp];
  let v = T.flat || 0; const why = [];
  if (!state) return { v, why, temper: tp };
  const hp = f.mMaxHp ? f.mHp / f.mMaxHp : 1;
  if (hp < N.danger.at && T.danger) { v += N.danger.bonus * T.danger; why.push('主が傷ついている'); }
  const foes = visibleEnemies(state, f).filter((o) => o.masterAlive);
  const strongest = Math.max(0, ...foes.map((o) => masterPower(o)));
  if (foes.length && strongest / Math.max(1, masterPower(f)) >= N.threat.ratio && T.danger) { v += N.threat.bonus * T.danger; why.push('敵のマスターの方が強い'); }
  const left = state.factions.filter((o) => o.alive && !o.hidden).length;
  const late = N.late.find((x) => left <= x.left);
  if (late && T.war) { v += late.bonus * T.war; why.push(`戦いが煮詰まっている（残り${left}騎）`); }
  if (supportOfServant(f.servant) > 0 && tp !== '狂気') { v += N.front; why.push('主を前衛に立たせる戦い方'); }
  if ((f.master.origin === '巻き込まれ' || ageGroupOf(f.master.age) === '少年少女') && T.danger) { v += N.young * T.danger; why.push('身を守る術が要る'); }
  if (T.flat) why.push(T.label);
  return { v: r2(v), why, temper: tp };
}
/** 状況しだいで緩む条件（必要な絆・評価） */
export function discipleReq(state, f) {
  const S = DISCIPLE.stances[discipleStance(f.servant)];
  const nd = discipleNeed(state, f);
  if (!S.bond) return { ...S, need: nd };
  const eased = nd.v >= DISCIPLE_NEED.lowered;
  const idx = BOND.tiers.findIndex((t) => t.key === S.bond);
  const bond = eased && idx > 3 ? BOND.tiers[idx - 1].key : S.bond; // 信頼→協調（協調より下には下げない）
  return { ...S, bond, respect: eased ? Math.max(0, S.respect - DISCIPLE_NEED.respectCut) : S.respect, eased, need: nd };
}
/** 弟子入りが認められる見込み（絆が条件より高いほど・主への評価が高いほど・英霊が主を強くすべきと感じているほど上がる） */
export function discipleChance(f, state = null) {
  const R = discipleReq(state, f); if (!R.base) return 0;
  const need = BOND.tiers.find((t) => t.key === R.bond)?.min ?? 0;
  return r2(clamp(eyeRank(f.servant) * EYE.chancePer + R.base + Math.max(0, f.bond - need) * DISCIPLE.perBondOver + Math.max(0, (f.respect || 0) - R.respect) * DISCIPLE.perRespect + R.need.v, 0.05, DISCIPLE.maxChance));
}
/** 英霊の側から師事を持ちかけてくる（1日の終わり。条件が十分そろった時に一度だけ） */
export function discipleHint(state, api) {
  const f = playerOf(state);
  if (!f?.alive || !f.masterAlive || f.discipleOf === f.servant.id || f.discipleHinted === f.servant.id) return;
  if (discipleStance(f.servant) === '拒否') return;
  const nd = discipleNeed(state, f);
  if (nd.v < DISCIPLE_NEED.lowered) return;
  f.discipleHinted = f.servant.id;
  api.emit(state, DISCIPLE_NEED.hint, { temper: nd.temper }, V(state, api, f), 'speech', `英霊が主を鍛えるべきと感じている：${nd.why.join('・')}（決断「英霊に師事する」の条件が緩む）`, { factions: [f.id] });
  const last = state.log[state.log.length - 1]; if (last?.text.startsWith('「')) { last.text = voiceFix(muteSpeech(`${api_S(f)}：${last.text}`, () => isBerserkServant(f.servant)), f); nameStage(state, last, f); } // 誰の台詞か分かるように
}
/** 修行の出来：調子（霊基・英霊の蓄え・戦意。眠気を使う時は眠気も）が良いほど良い結果が出やすい */
HOOKS.trainResult = (s, f) => {
  const hp = f.sHp / f.sMaxHp; const sv = Math.min(1, Math.max(0, f.svMana) / (f.svManaMax || 1)); const wl = (f.will ?? 50) / 100;
  const q = r2(clamp(ACTIVITY.useFatigue ? (1 - fatigueOf(f) / 100) * 0.5 + hp * 0.2 + sv * 0.15 + wl * 0.15 : hp * 0.35 + sv * 0.3 + wl * 0.35, 0, 1)); // 眠気をなくした分は割り振り直した（DESIGN.md 127節）
  const roll = r2(s.rng.range(0.6, 1.4) * (0.4 + q));
  const R = DISCIPLE.results.find((x) => roll >= x.at);
  const dis = f.discipleOf === f.servant.id; const bonus = dis ? DISCIPLE.stances[discipleStance(f.servant)]?.bonus || 1 : 1;
  const cond = q >= 0.8 ? '万全' : q >= 0.6 ? 'まずまず' : q >= 0.4 ? '疲れ気味' : 'ぼろぼろ';
  return { key: R.key, mul: R.mul, fatigue: ACTIVITY.useFatigue ? R.fatigue || 0 : 0, q, sv: dis ? DISCIPLE.trainServant * bonus : 1, ms: dis ? DISCIPLE.trainMaster * bonus : DISCIPLE.trainMasterNoDisciple,
    text: `調子：${cond}（${ACTIVITY.useFatigue ? `眠気${Math.round(fatigueOf(f))}・` : ''}霊基${Math.round((f.sHp / f.sMaxHp) * 100)}%・戦意${f.will ?? '-'}）→ 出来：${R.key}（×${R.mul}）` };
};
HOOKS.trainScene = (s, f) => NT.onTrain(s, f); // 稽古の終わりの場面（S4-B）
HOOKS.trainTalk = (s, f, api, R) => api.emit(s, DISCIPLE.talk.result[R.key], {}, V(s, api, f), 'decision-done', '', { factions: [f.id] });

// =============================================================
// 宝具の真名解放（主人公が命じる）
//   命じるには、真名を知っている（英霊が明かしている）か、英霊が宝具の使いどころを主に委ねていること。
//   委ねた後の英霊は、主の命令（または追い詰められた時）でしか宝具を使わない。
//   宝具の種別で使いどころが違う：対人は一騎打ち、対軍・対城は乱戦向き（街中では騒ぎになる）
// =============================================================
const npOf = (f) => f.servant.noblePhantasms?.[0];
export function npKind(np) {
  const t = `${np?.type || ''}${np?.desc || ''}`;
  return /対界/.test(t) ? '対界' : /対城/.test(t) ? '対城' : /対軍/.test(t) ? '対軍' : /支援|結界/.test(t) ? '支援' : /対人/.test(t) ? '対人' : 'default';
}
export const canOrderNP = (f) => !!npOf(f) && f.alive && f.masterAlive && (f.selfKnown !== false || f.npEntrusted === f.servant.id);
/** 主の命令が有効か（決断で命じた・戦い方で指示した） */
export function npOrdered(state, f) {
  if (f.id !== state.playerId || !canOrderNP(f)) return false;
  return (f.npOrder ?? -1) >= state.phaseIndex || !!tacticOf(state, f).npNow;
}
/** 英霊が自分の判断で宝具を使ってよいか（委ねた後は、追い詰められた時だけ） */
export const npAutoAllowed = (state, f, hpR) => !(f.id === state.playerId && f.npEntrusted === f.servant.id && f.masterAlive) || hpR < 0.3;
/** 宝具の使いどころによる威力の倍率 */
export function npContextMul(state, atk, np) {
  const k = npKind(np);
  const melee = !!state._inMelee;
  if (k === '対人') return melee ? 0.9 : 1.15;
  if (['対軍', '対城', '対界'].includes(k)) return melee ? 1.25 : 0.95;
  return 1;
}
/** 宝具を使った後（主の命令なら記録を消し、街中の範囲宝具は騒ぎを大きくする） */
export function afterNP(state, atk, area, np, ordered, api) {
  if (ordered) { atk.npOrder = -1; atk._npOrderUsedAt = state.phaseIndex; api.emit(state, NP_TALK.release, {}, V(state, api, atk, null, area, { np: np?.name || atk.servant.noblePhantasms?.[0]?.name || '' }), 'narr', '主の命令による真名解放', { factions: [atk.id] }); }
  const k = npKind(np);
  if (['対軍', '対城', '対界'].includes(k) && area.tags.includes('市街地')) {
    area.disturbance = r2(Math.min(5, (area.disturbance || 0) + (k === '対軍' ? 0.8 : 1.5)));
    api.emit(state, NP_TALK.wrongPlace, {}, V(state, api, atk, null, area), 'narr', `街中での${k}宝具：騒乱度+${k === '対軍' ? 0.8 : 1.5}`, { factions: [atk.id] });
  }
}
/** 後から話し手の名前を足したログに、名前の見え方（真名を明かしているか）を付ける */
function nameStage(state, e, f) {
  e.stg ||= {}; e.svid ||= {};
  e.stg[f.id] = Object.fromEntries(state.factions.map((o) => [o.id, o.id === f.id ? (f.selfKnown === false ? 1 : 3) : (state.intel?.[o.id]?.[f.id]?.stage ?? 0)]));
  e.svid[f.id] = f.servant.id;
}
/** 英霊が宝具の性質を語り、使いどころを主に委ねる（絆が深まった時に一度） */
export function npEntrustCheck(state, api) {
  const f = playerOf(state); const np = f && npOf(f);
  if (!np || !f.alive || !f.masterAlive || f.npEntrusted === f.servant.id) return;
  if (f.servant.mask && Object.keys(f.servant.mask).length && !f.voiceFound) return; // 狂化の偽装：言葉を交わせるまでは、宝具の話もできない
  const ok = f.selfKnown !== false ? bondAtLeast(f, '協調') : bondAtLeast(f, '信頼');
  if (!ok) return;
  f.npEntrusted = f.servant.id;
  const k = npKind(np);
  const turncoat = /はい|する|true|yes/i.test(String([].concat(f.servant.npEffect?.鞍替え || [])[0] || '')); // 鞍替えの宝具（傷つけずに契約を結ぶ）
  const beast = SIG.isBeastNP(f); // 獣化の宝具：使えば、戦いの後に霊基が崩壊する
  const vv = { ...V(state, api, f), np: np.name, nature: turncoat ? '誰も傷つけず、契約を結ぶ矢だ。戦いには使わない。使い道は、主を失った時の鞍替えと――口裏を合わせての潜入だ' : beast ? '纏えば、獣になる。強くなる。……でも、戦いが終われば、この霊基は崩れて消える。最後の一度きり' : NP_TALK.nature[k] || NP_TALK.nature.default, call: '' };
  api.emit(state, f.selfKnown !== false ? NP_TALK.entrust : NP_TALK.entrustHidden, {}, vv, 'growth', `宝具の使いどころを委ねられた（${k}）。以後、英霊は主の命令か、追い詰められた時にだけ宝具を使う${beast ? '。⚠ この宝具を使うと、戦いの後に英霊の霊基が崩壊する（脱落する）' : ''}`, { factions: [f.id], important: true });
  const last = state.log[state.log.length - 1]; if (last?.text.startsWith('「')) { last.text = voiceFix(muteSpeech(`${api_S(f)}：${last.text}`, () => isBerserkServant(f.servant)), f); nameStage(state, last, f); }
}
const NP_TIMING = { 対人: '一騎打ちで威力×1.15（乱戦では×0.9）', 対軍: '乱戦で威力×1.25（一騎打ちでは×0.95）。市街地では騒乱度+0.8', 対城: '乱戦で威力×1.25（一騎打ちでは×0.95）。市街地では騒乱度+1.5', 対界: '乱戦で威力×1.25。市街地では騒乱度+1.5', 支援: '状況を選ばない', default: '' };
registerDecision({ key: '宝具の真名解放を命じる', cat: '宝具', desc: (s, f) => { const np = npOf(f); if (!np) return '宝具がない'; const k = npKind(np); const nm = f.selfKnown !== false ? `『${np.name}』` : '（真名を明かしていない英霊の切り札）'; return `${SIG.isBeastNP(f) ? '⚠ 使えば、その戦いの後に英霊の霊基が崩壊する（脱落する）。最後の切り札。' : ''}次の戦い（この先1日以内）で、英霊に宝具${nm}を使わせる。魔力${r2(f.sc.mana.costs.np)}前後を使う。種別：${k === 'default' ? '不明' : k} ／ 使いどころ：${NP_TIMING[k] || ''}`; },
  cond: (s, f) => {
    if (!npOf(f) || !f.alive || !f.masterAlive || turnNpSealed(f)) return { ok: false, hidden: true }; // 転機で宝具を封じた（P5-2）
    if (/はい|する|true|yes/i.test(String([].concat(f.servant.npEffect?.鞍替え || [])[0] || ''))) return { ok: false, hidden: true }; // 鞍替えの宝具は戦いで使わない（潜入工作で使う）
    if (f.servant.mask && Object.keys(f.servant.mask).length && !f.voiceFound) return { ok: false, sealed: true, reason: 'この英霊とは、まだ言葉を交わせない（絆を深めると通じ合える。令呪でなら命じられる）' };
    if (!canOrderNP(f)) return { ok: false, sealed: true, reason: '英霊の真名を知るか、英霊が宝具の使いどころを委ねてくれる（絆が深まる）まで命じられない' };
    if ((f.npOrder ?? -1) >= s.phaseIndex + 1) return { ok: false, reason: 'すでに命じてある' };
    return { ok: true };
  },
  run: (s, f, api) => { f.npOrder = (s.turn - 1) * PPD + (s.slotIdx || 0) + PPD; api.emit(s, NP_TALK.order, {}, V(s, api, f, null, null, { np: f.servant.noblePhantasms?.[0]?.name || '' }), 'decision-done', '宝具の解放：次の戦いで使う（1日以内）', { factions: [f.id] }); } }, '令呪を使う');
TURN_HOOKS.masterPower = masterPower; // 転機のきっかけ「マスターの戦闘力:N以上」
