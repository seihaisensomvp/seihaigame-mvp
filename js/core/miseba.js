// =============================================================
// miseba.js — 戦闘の見せ場（DESIGN.md 128節・docs/MISEBA_DRAFT.md）
//   戦いは自動で進み、決まった見せ場でだけ止まって主人公に選ばせる（1戦2回まで）。
//   ① 敵が宝具を構えた（engine.js servantAction） ② 霊基が危うい（ラウンドの終わり）
//   止める仕組み：戦いの処理はジェネレーター。ask() が選択を出して yield し、
//   選んだら（resolveDecision → stepPhase）同じ所から続く。セーブは操作の記録の再生なのでそのまま使える。
//   engine.js は import しない（循環を避ける）。ログなどは api で受け取る。
// =============================================================
import { MISEBA as M, MISEBA_HINT, MISEBA_STILL, MISEBA_OPT, MISEBA_MIE, MISEBA_RESULT, SEAL_LINES, SEAL_HEAD, MISEBA_REPLY, sealSpeech } from '../data/miseba.js';
import { registerChoice, activateDecision } from './choices.js';
import { bondTier, parseAlign } from './bond.js';
import { inferToneTags } from './dialogue.js';
import { wayOf } from './way.js';
import { skillValue, skillRank, effLuk } from './skillFx.js';
import { linkLv } from './command.js';
import { traceGuardFree } from './signature.js';

const r2 = (x) => Math.round(x * 100) / 100;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const S = (f) => `{{S:${f.id}}}`;
const HIGH = ['信頼', '絆'];

/** 戦いの始め：見せ場を数え直す。on＝この戦いで見せ場を出すか（設定・一括進行でないこと） */
export function battleOpen(state) { state._miseba = { n: 0, crisis: {} }; }
export const isOn = (state) => !!state.misebaOn;
/** 主人公の陣営 f で、いま見せ場を出せるか */
export function canAsk(state, f) {
  return isOn(state) && f && f.id === state.playerId && f.alive && f.sHp > 0 && f.masterAlive && !f.split && !f.retired
    && (state._miseba?.n || 0) < M.perBattle;
}

/** 連携：マスターの指揮の「連携」（0〜4。command.js）。前は絆の段階（0〜3）で代わりにしていたので、最大が今と同じになるよう×3/4 */
export const linkOf = (f) => linkLv(f) * 0.75;
const heartOf = (f) => Number(f.master?.sheet?.params?.心 ?? 3) || 3; // マスターの能力値「心」（masterSheet.js paramOf と同じ）
export const personalityKey = (f) => (SEAL_LINES[f.master?.personality] ? f.master.personality : '標準');
export function toneKey(f) {
  const tones = inferToneTags(f.servant);
  return ['狂気', '武骨', '尊大', '軽薄', '丁寧'].find((t) => tones.includes(t)) || '既定';
}

/** 文の記号を埋める */
export function fill(t, state, f, foe, area) {
  return String(t).replace(/\{Am\}/g, f.master.name).replace(/\{A\}/g, S(f)).replace(/\{B\}/g, foe ? S(foe) : '敵の英霊')
    .replace(/\{loc\}/g, area?.name || 'その場').replace(/\{真名\}/g, f.servant.name);
}
/** 令呪の台詞（マスターの性格で変える） */
export const sealLine = (f, kind) => sealSpeech(f.master, kind, '{A}');
/** 英霊の応え（口調の型 × 絆）。データに 見得.<場面> があれば優先 */
export function replyOf(state, f, key) {
  const own = f.servant.dialogueParts?.見得?.[key === 'endure' ? '受けて立つ' : key === 'trust' ? '信じて任せる' : '真名を叫ぶ'];
  if (own?.length) { const l = state.rng.pick(own); return /^「/.test(l) ? l : `「${l}」`; }
  const T = MISEBA_REPLY[key][toneKey(f)] || MISEBA_REPLY[key].既定;
  return (HIGH.includes(bondTier(f.bond)) && T.high) || T.low;
}

/**
 * 見せ場を出して止まる（ジェネレーター）。選んだ選択肢の key を返す。出せなければ null（自動で判断）
 * scene：'np'（①）／'crisis'（②）。options：[{ key, label, desc }]
 */
export function* ask(state, scene, f, foe, area, options, api) {
  if (!canAsk(state, f) || !options.length) return null;
  state._miseba.n++;
  if (!state.hints?.miseba) { (state.hints ||= {}).miseba = true; api.log(state, 'tutorial', `【ヒント】${MISEBA_HINT}`, '', { factions: [f.id] }); }
  api.log(state, 'climax', fill(state.rng.pick(MISEBA_STILL[scene]), state, f, foe, area), `${scene === 'np' ? '敵が宝具を構えた' : '霊基が危うい'}：どうするかを選ぶ（この戦い ${state._miseba.n}/${M.perBattle}回目）`, { factions: [f.id, ...(foe ? [foe.id] : [])], important: true });
  (state.decQueue ||= []).unshift({ kind: 'miseba', scene, opts: options, title: scene === 'np' ? '敵が宝具を構えた' : '霊基が危うい', text: 'どうする？' });
  activateDecision(state, api);
  if (state.pendingDecision?.kind !== 'miseba') return null;
  yield 'miseba';
  const key = state._misebaAnswer; state._misebaAnswer = null;
  return key || options[0].key;
}
registerChoice('miseba', {
  build: (state, d) => ({ title: d.title, text: d.text, options: d.opts }),
  resolve: (state, d, key) => { state._misebaAnswer = key; },
});
export const opt = (key) => ({ key, label: MISEBA_OPT[key].label, desc: MISEBA_OPT[key].desc });

// ---------- ① 敵が宝具を構えた ----------
/** 宝具の出力の種別（対界＞対城＞対軍＞対人） */
export function npKind(np) {
  const t = `${np?.type || ''}${np?.desc || ''}`;
  return /対界/.test(t) ? '対界' : /対城/.test(t) ? '対城' : /対軍|対陣/.test(t) ? '対軍' : '対人';
}
/** 範囲の広い宝具：そばにいるマスターをかばう分の下げ（マスターが倒れている・別行動なら0） */
export const guardPenalty = (f, np) => (f.masterAlive === false || f.split || traceGuardFree(f) ? 0 : (M.guardMaster[npKind(np)] || 0)); // 臣下の技：趙雲を宿していれば下がらない
/** 受けて立つ：耐える見込み（こちらの耐久＋幸運 と 相手の宝具の出力・マスターをかばう分） */
export function endureChance(f, np) {
  const E = M.endure; const st = f.servant.combatStats || f.servant.stats || {};
  const v = E.base + ((st.end || 0) + effLuk(f.servant, st) - 6) * E.perStat - ((np?.value || 3) - 3) * E.perRank - (E.type[npKind(np)] || 0) + (HIGH.includes(bondTier(f.bond)) ? E.bond : 0) - guardPenalty(f, np);
  return r2(clamp(v, E.min, E.max));
}
/** 回避する：躱す見込み（敏捷＋幸運＋スキル と 相手の宝具の出力・範囲）。{ p, skill }（skill＝効いたスキルの名前） */
const DODGE_SKILL = /矢避け|直感|心眼|見切り|仕切り直し|パニックカット|千里眼/;
export function dodgeChance(f, np, foe = null) {
  const E = M.dodge; const st = f.servant.combatStats || f.servant.stats || {};
  const sk = (f.servant.skills || []).filter((k) => DODGE_SKILL.test(k.name)).map((k) => ({ name: k.name, v: Math.max(0, skillValue(f.servant, k) - (foe ? skillRank(foe, 'sowa') : 0)) })).sort((a, b) => b.v - a.v)[0]; // 宗和の心得：見切りを打ち消す（150節）
  const v = E.base + ((st.agi || 0) - 3) * E.perAgi + (effLuk(f.servant, st) - 3) * E.perLuk + (sk ? sk.v * E.perSkill : 0) - ((np?.value || 3) - 3) * E.perRank - (E.type[npKind(np)] || 0) - guardPenalty(f, np);
  return { p: r2(clamp(v, E.min, E.max)), skill: sk?.v ? sk.name : '', guard: guardPenalty(f, np) };
}
/** 宝具の激突：押し合いの強さ */
export function clashPower(state, f, np, kw) {
  const C = M.clash; const luck = f.sc.combat.luck || 0;
  return r2((np?.value || 1) * kw * (1 + linkOf(f) * C.perLink) * (1 + (luck - 3) * C.perLuck) * state.rng.range(...C.vary));
}
/** 身を挺して前に出る：(a) 敵の英霊が手を緩める (b) 敵のマスターが止める */
export function shieldChances(state, f, foe) {
  const H = M.shield;
  const al = parseAlign(foe.servant.alignment || '');
  const mad = inferToneTags(foe.servant).includes('狂気') || foe.servant.class === 'バーサーカー';
  let a = mad ? 0 : al.good > 0 ? H.servant.善 : al.good < 0 ? H.servant.悪 : H.servant.中立;
  if (a > 0 && al.law > 0) a += H.lawful;
  if (a > 0) a += heartOf(f) * H.heart;
  let b = 0;
  if (foe.masterAlive && !foe.split) {
    b = H.master[wayOf(foe.master)] ?? 0;
    if (parseAlign(foe.master.alignment || '').good > 0) b += H.masterGood;
  }
  return { a: r2(a), b: r2(b), any: r2(Math.min(H.max, 1 - (1 - a) * (1 - b))) };
}

// ---------- ② 霊基が危うい ----------
export function nameChance(f) {
  const N = M.name;
  return r2(Math.min(N.max, N.base + linkOf(f) * N.perLink + heartOf(f) * N.perHeart + N.weight));
}
/** 霊基が尽きた時に、一度だけ踏みとどまる（真名を叫ぶ・信じて任せる）。踏みとどまれば true */
export function lastStand(state, f, api) {
  if (!f || f.sHp > 0 || !f.alive) return false;
  const ls = state._miseba?.stand?.[f.id]; if (!ls || ls.used) return false;
  ls.used = true;
  if (!state.rng.chance(ls.p)) return false;
  f.sHp = 1;
  api.log(state, 'climax', fill(MISEBA_RESULT.lastStand, state, f, null, null), `踏みとどまる（${ls.why}・見込み${Math.round(ls.p * 100)}%）→ 霊基1`, { factions: [f.id], important: true, ...api.cutin(state, f, 'endure', ls.why === '真名を叫ぶ' ? '真名' : '信頼', '――まだ、倒れない') });
  return true;
}
export function setStand(state, f, p, why) {
  if (p <= 0) return;
  ((state._miseba ||= { n: 0 }).stand ||= {})[f.id] = { p, why, used: false };
}

/** 次のラウンドだけ効く倍率（攻撃）。round は engine が state._round に入れる */
export function setRoundMul(state, f, mul, why) {
  (state._miseba.rm ||= {})[f.id] = { mul, round: (state._round || 0) + 1, why };
}
export function roundMul(state, f) {
  const x = state._miseba?.rm?.[f.id];
  return x && x.round === state._round ? x.mul : 1;
}

export { M as MISEBA_RULES, MISEBA_MIE as MIE, MISEBA_RESULT as RESULT, HIGH };
