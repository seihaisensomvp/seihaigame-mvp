// =============================================================
// life.js — マスターの活動時間（睡眠・日常生活・聖杯戦争）と眠気
//
//  一日は 朝・昼・夕・夜 の4つの時間帯。マスターは時間帯ごとに
//    聖杯戦争（移動・情報収集・戦闘）／睡眠（眠気を回復、動かない）／日常生活（仕事・学校。動かず目立たない）
//  のどれかをする。起きていると眠気が溜まり、寝不足は推理・魔力回復・マスターの立ち回りを鈍らせる。
//  魔術師は魔術で不眠を軽減できる。日常生活ばかりで聖杯戦争をおろそかにすると、英霊が愛想を尽かす。
//  DOMには触れない。
// =============================================================
import { ACTIVITY, SLOTS } from '../data/rules.js';
import { LIFE_TALK } from '../data/talk.js';
import { inferToneTags, pickTemplate, render } from './dialogue.js';

/** 魔術師か（魔術で眠気を抑えられる） */
export const isMagus = (m) => m.magecraft && !/^なし/.test(m.magecraft) && (m.circuits?.quality ?? 0) >= 3;
/** 仕事や学校など、日常生活があるか */
export const hasDailyLife = (m) => !!m.dailyLife && m.dailyLife !== 'なし';

/** 眠気（眠気の仕組みを切っている時は常に0。DESIGN.md 127節） */
export const fatigueOf = (f) => (ACTIVITY.useFatigue ? f.fatigue || 0 : 0);

/** 寝不足のペナルティ（無ければ全部1） */
export function fatiguePenalty(f) {
  const fat = fatigueOf(f);
  return ACTIVITY.penalty.find((p) => fat >= p.at) || { label: null, insight: 1, regen: 1, master: 1, ambushDef: 0 };
}

/** 戦い好きの英霊か（日常にかまけるマスターに不満を持ちやすい） */
export function warLoving(s) {
  const tones = inferToneTags(s);
  return ['セイバー', 'ランサー', 'バーサーカー'].includes(s.class) || tones.some((t) => ['武骨', '尊大', '狂気'].includes(t));
}

/**
 * この時間帯の活動を決める。
 * 主人公は「生活」の設定（自動／聖杯戦争に専念／日常を優先）に従う。眠気が限界なら強制的に眠る。
 */
export function decideActivity(state, f, input = {}) {
  const m = f.master; const slot = SLOTS[state.slotIdx || 0].key;
  const me = f.id === state.playerId;
  const mode = me ? (input.playerLife || '自動') : (m.origin === '巻き込まれ' || m.keepDaily ? '日常優先' : '自動');
  const fat = fatigueOf(f);
  const daily = hasDailyLife(m) && (!f.dailyOff || (me && mode === '日常優先')); // 設定で「日常を優先」を選べば、休んでいても日常へ（Ver.0.50.0）
  let act = '戦争';
  if (fat >= ACTIVITY.collapseAt || f.sleepPlan > 0) act = '睡眠'; // 決断「眠る」
  else if (f.busySlot === state.phaseIndex) act = '決断'; // 時間を使う決断をした（移動・戦闘には出ない）
  else if (fat >= ACTIVITY.sleepAt + (mode === '専念' ? 10 : 0)) act = '睡眠';
  else if (daily && mode !== '専念' && (slot === '昼' || (mode === '日常優先' && slot === '朝'))) act = '日常';
  else if (!isMagus(m) && slot === '朝' && fat >= 45) act = '睡眠'; // 一般人は夜通し動いた朝に眠る
  // 英霊がいない（脱落マスター）は戦わない
  if (!f.alive && act === '戦争') act = fat >= 50 ? '睡眠' : '戦争';
  f.activity = act;
  return act;
}

/** 時間帯の終わり：眠気の増減・日常生活の記録・ログ・1日の終わりの英霊の反応 */
export function endOfSlot(state, SL, api) {
  const { rng } = state;
  for (const f of state.factions) {
    if (!f.masterAlive || f.retired) continue;
    const before = f.fatigue || 0;
    const d = f.activity === '睡眠' ? ACTIVITY.fatigueSleep : f.activity === '日常' ? ACTIVITY.fatigueDaily : (isMagus(f.master) ? ACTIVITY.fatigueAwakeMagus : ACTIVITY.fatigueAwake);
    const kokoro = d > 0 ? 1 - ((f.master.sheet?.params?.心 ?? 3) - 3) * 0.08 : 1; // 心が強いほど疲れにくい（マスク）
    f.fatigue = ACTIVITY.useFatigue ? Math.max(0, Math.min(100, before + d * kokoro)) : 0; // 眠気を切っている時は、決断などで足された分も毎回0に戻す
    if (f.activity === '日常') f.neglectToday = (f.neglectToday || 0) + ACTIVITY.neglectPerDaily;
    const me = f.id === state.playerId;
    const vars = { Am: f.master.name, A: api.S(f), job: f.master.dailyLife || '日常' };
    if (me && f.activity === '睡眠') api.emit(state, LIFE_TALK.sleep, { slot: SL.key }, vars, 'life', ACTIVITY.useFatigue ? `眠気 ${before}→${f.fatigue}` : '', { factions: [f.id], flavor: true });
    if (me && f.activity === '日常') api.emit(state, LIFE_TALK.daily, { slot: SL.key }, vars, 'life', `日常生活（${f.master.dailyLife}）${ACTIVITY.useFatigue ? `／ 眠気 ${before}→${f.fatigue}` : ''}`, { factions: [f.id], flavor: true });
    const pen = fatiguePenalty(f);
    if (me && pen.label && f.activity !== '睡眠' && (fatiguePenalty({ fatigue: before }).label !== pen.label)) {
      api.emit(state, LIFE_TALK.tired[pen.label], {}, vars, 'life', `眠気${f.fatigue}：推理×${pen.insight}・魔力回復×${pen.regen}・マスターの立ち回り×${pen.master}`, { factions: [f.id] });
    }
  }
  // 1日の終わり：聖杯戦争をおろそかにしたか
  if (SL.key !== '夜') return;
  for (const f of state.factions) {
    if (!f.alive || !f.masterAlive) { f.neglectToday = 0; continue; }
    const n = f.neglectToday || 0;
    const lover = warLoving(f.servant);
    if (n >= ACTIVITY.neglectLimit) {
      const tpl = pickTemplate(rng, LIFE_TALK.neglect, { tone: inferToneTags(f.servant) });
      if (tpl) api.log(state, 'speech', `${api.S(f)}：${render(tpl.t, { '1st': f.servant.tone.firstPerson, end: rng.pick(f.servant.tone.endings) })}`, '', { factions: [f.id] });
      api.bondChange(state, f, ACTIVITY.neglectBond * (lover ? 2 : 1), `聖杯戦争をおろそかにした（日常生活${n}回）`, api);
      if (f.lifeStance) f.lifeStance.clash = (f.lifeStance.clash || 0) + 1; // 日常の転機「英霊との衝突」（stance.js）
    } else if (n === 0 && hasDailyLife(f.master) && f.dailyOff && lover) {
      api.bondChange(state, f, ACTIVITY.warFocusBond, '日常を捨てて戦いに専念した', api);
    }
    f.neglectToday = 0;
  }
}
