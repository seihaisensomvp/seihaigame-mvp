// =============================================================
// persona.js — 主人公の人物のにじみ 段階B（作者 OK 12-17。文は js/data/scenes/persona.js）
//   息つく間・手放せないもの・あっさり手放すもの・行動のクセ。主人公だけ。
//   物語専用の乱数だけを使う（戦いのサイコロ・絆などのゲームの数値は動かさない）。
// =============================================================
import { RNG } from './rng.js';
import { pickScene } from './scenes.js';
import { speechNow, bodyOf } from './masterSheet.js';
import { isBerserkServant } from './dialogue.js';
import * as DY from '../data/persona/daily.js';
import { personaFacts, planPersona, test, tempOf } from './personaPlan.js';
import * as PS from '../data/scenes/persona.js';
import { WISH_GROUPS, WISH_WORDS, NO_WISH } from '../data/wishGroups.js';
import { WISH_TEXT } from '../data/charmakeText.js';

const S = (f) => `{{S:${f.id}}}`;
export const HABIT = { chance: 0.5, slots: ['朝', '夜'] };
const meOf = (state) => state.factions.find((x) => x.id === state.playerId);
/** 主人公の願いの組（10の組のどれか。決まらなければ null）
 *  キャラメイクの決まった願いの文 → その「求めるもの」／ 願いの文の言葉 → 願いタグ → 求めるもの の順 */
export function wishGroup(m) {
  if (!m) return null;
  const w = String(m.wish || '');
  if (NO_WISH.test(w)) return '無い'; // ⑪ 願いが無い
  const G = Object.entries(WISH_GROUPS);
  const byDesire = (d) => G.find(([, v]) => v.desires.includes(d))?.[0];
  const d0 = m.sheet?.desires?.[0];
  if (d0 && WISH_TEXT[d0] && w.startsWith(WISH_TEXT[d0])) return byDesire(d0) || null;
  for (const [re, g] of WISH_WORDS) if (re.test(w)) return g;
  for (const t of m.wishTags || []) { const hit = G.find(([, v]) => v.tags.includes(t)); if (hit) return hit[0]; }
  for (const d of m.sheet?.desires || []) { const g = byDesire(d); if (g) return g; }
  return null;
}
export const wishKey = wishGroup;
/** 隠れた願いの組（本当の願いの文 → 求めるものの2つ目。表と同じ組なら null） */
export function hiddenGroupOf(m) {
  if (!m) return null;
  const surface = wishGroup(m);
  let g = null;
  if (m.trueWish) {
    g = wishGroup({ wish: m.trueWish, wishTags: [] });
    if (!g || g === '無い') g = Object.entries(WISH_GROUPS).find(([, v]) => [...v.desires, ...v.tags].some((d) => d.length >= 2 && m.trueWish.includes(d)))?.[0] || null; // 本当の願いの文に、求めるもの・タグの言葉があれば
  }
  else { const d1 = m.sheet?.desires?.[1]; if (d1) g = Object.entries(WISH_GROUPS).find(([, v]) => v.desires.includes(d1))?.[0] || null; }
  return g && g !== surface ? g : null;
}
const vars = (f, state) => ({ who: f.master.name, servant: S(f), keep: state ? planPersona(state, f).keep : '' });
const used = (state) => (state._persona ||= { used: [] });

// ---- 重複防止（1回の聖杯戦争で1度 ／ 1日に1度） ----
/** 1回の聖杯戦争で1度まで：まだなら true を返して印をつける */
export function oncePerRun(state, key) { const o = ((used(state).once ||= {}).run ||= {}); if (o[key]) return false; o[key] = true; return true; }
/** 1日に1度まで：まだなら true を返して印をつける（日付は state.turn） */
export function oncePerDay(state, key) { const o = ((used(state).once ||= {}).day ||= {}); if (o[key] === state.turn) return false; o[key] = state.turn; return true; }
const doneToday = (state, key) => used(state).once?.day?.[key] === state.turn;
const doneRun = (state, key) => !!used(state).once?.run?.[key];

/** 判定に使う状況：願いの組・温度・生い立ちの型・本性・体の状態 */
function factsOf(state, f, extra = {}) {
  const F = personaFacts(state, f);
  const plan = planPersona(state, f);
  return { F, facts: { wish: F.group, temp: tempOf(F), ptype: plan.main, core: F.core, body: F.body, ...extra } };
}
/** 外す条件（ブラックリスト）に当たるカードか */
export const banned = (c, F) => (PS.BAN[c.id] || []).some((b) => test(b, F));
/** 条件に合うカードのうち、まだ使っていない・仮文でない・外す条件に当たらないものから1枚（物語の乱数）。受け皿のカードは使わない */
function pick(state, key, cards, facts, f, F) {
  const u = used(state).used;
  const mute = isBerserkServant(f.servant); // 言葉を失った英霊：mute の書き分けがあれば使い、英霊が喋るだけの文（talk）は使わない
  const pool = cards.filter((c) => Object.keys(c.conditions).length && !c.draft && !u.includes(c.id) && !banned(c, F) && !(mute && c.talk && !c.mute) && !(!f.alive && [].concat(c.text).join('').includes('{servant}'))) // 英霊を失った後は、英霊が出てくる文を使わない（12-22）
    .map((c) => (mute && c.mute ? { ...c, text: c.mute } : c));
  const card = pickScene(state, key, pool, facts, vars(f, state));
  if (!card) return null;
  u.push(card.id);
  return card;
}

// 息つく間の文の中身と、その戦いの食い違いを防ぐ（総点検 12-22）：夜の言葉は夕・夜だけ／「倒れた相手・勝った」は敵の英霊が倒れた時だけ
const NIGHT_WORDS = /今夜|この夜|夜風|夜空|月の光/; const DOWN_WORDS = /倒れた相手|勝った。/;
export const breathFits = (cards, state, kind) => cards.filter((c) => { const t = c.text.join('');
  return !(NIGHT_WORDS.test(t) && state.phase !== 'night') && !(DOWN_WORDS.test(t) && !['foeDown', 'meleeDown'].includes(kind)); });
/** 息つく間：自分の戦いの結びの後（1日1回）。組の文（温かい版・冷たい版）と、生い立ちの型の文から */
export function breathAfterBattle(state, api, f, kind = null) {
  if (!f?.masterAlive || f.retired || state.over) return;
  if (doneToday(state, 'breath')) return;
  const { F, facts } = factsOf(state, f); if (!F.group) return;
  const card = pick(state, 'personaBreath', breathFits([...PS.BREATH, ...DY.BREATH], state, kind), facts, f, F); if (!card) return;
  oncePerDay(state, 'breath');
  api.log(state, 'narr', card.text, `人物：息つく間（${F.group}）`, { factions: [f.id], keep: true, card: card.id });
}

/** 話し方の一言（尊大・慇懃・無邪気）：場面ごとに1度まで。言ったら true */
export function speechSay(state, api, f, key) {
  if (!f || f.id !== state.playerId || !f.masterAlive || f.retired || state.over) return false;
  const t = PS.SPEECH_SAY[speechNow(f)]?.[key];
  if (!t || !oncePerRun(state, `say_${key}`)) return false;
  api.log(state, 'speech', `${f.master.name}：${t}`, `人物：話し方の一言（${speechNow(f)}・${key}）`, { factions: [f.id], speaker: 'master', keep: true });
  return true;
}
/** 自分の戦いの後の一言：1つの戦いに1つだけ（討った → 退いた → 深手）。主従が離れている時は言わない */
export const HURT_AT = 0.35;
export function speechAfterBattle(state, api, f, ck) {
  if (!f?.alive || f.split || !ck) return false;
  const down = ['foeDown', 'meleeDown'].includes(ck.kind);
  if (down) return ck.foe?.killedBy === f.id && speechSay(state, api, f, 'win'); // 討ったのが自分の英霊の時だけ
  if (ck.kind === 'weFled' && speechSay(state, api, f, 'flee')) return true;
  return !!f.sMaxHp && f.sHp / f.sMaxHp < HURT_AT && speechSay(state, api, f, 'hurt');
}

/** 手放せないもの：格上に挑む・拠点で迎え撃つ応答の代わりの文（1度まで。合わなければ null） */
export function holdOnText(state, f, situ) {
  if (!f?.master || doneRun(state, 'hold')) return null;
  const { F, facts } = factsOf(state, f, { situ }); if (!F.group) return null;
  const card = pick(state, 'personaHold', [...PS.HOLD, ...DY.HOLD], facts, f, F); if (!card) return null;
  oncePerRun(state, 'hold'); used(state).hold = card.id;
  return card.text;
}

/** あっさり手放すもの：情報交換でこちらが差し出した時（1度まで）。後ろに今の話し方の一言 */
export function letGo(state, api, f) {
  if (!f?.masterAlive || doneRun(state, 'letgo')) return;
  const { F, facts } = factsOf(state, f); if (!F.group) return;
  const card = pick(state, 'personaLetGo', [...PS.LETGO, ...DY.LETGO], facts, f, F); if (!card) return;
  oncePerRun(state, 'letgo'); used(state).letgo = true;
  const say = PS.LETGO_REFUSE.includes(card.id) ? '' : PS.LETGO_SAY[speechNow(f)] || '';
  api.log(state, 'narr', card.text, `人物：あっさり手放すもの（${F.group}）`, { factions: [f.id], keep: true, card: card.id });
  if (say) api.log(state, 'narr', `${f.master.name}：${say}`, '人物：話し方の型', { factions: [f.id], keep: true });
}

/** 行動のクセ：静かな朝・夜（1日1回・同じ文は1度まで）。アーキタイプのクセと、体の状態のクセ */
export function habitSlot(state, SL, api) {
  const f = meOf(state);
  if (!f?.masterAlive || f.retired || state.over || state.pendingDecision) return;
  if (!HABIT.slots.includes(SL.key) || f.activity === '睡眠' || f.lastBattleAt === state.phaseIndex) return;
  if (doneToday(state, 'habit')) return;
  const all = [...PS.HABIT, ...DY.HABIT];
  const live = (c) => !c.draft && !used(state).used.includes(c.id);
  const arches = (f.master.sheet?.archetypes || []).filter((a) => all.some((c) => c.conditions.arche === a && live(c)));
  const body = bodyOf(f.master); const bodyOk = all.some((c) => c.conditions.body === body && live(c));
  const keys = [...arches.map((a) => ({ arche: a })), ...(bodyOk ? [{ body }] : [])]; if (!keys.length) return;
  const rng = new RNG(`habit::${state.seed ?? ''}::${state.phaseIndex ?? 0}`);
  if (rng.float() >= HABIT.chance) return;
  const k = keys[Math.floor(rng.float() * keys.length)];
  const F = personaFacts(state, f);
  const card = pick(state, 'personaHabit', all, k, f, F); if (!card) return;
  oncePerDay(state, 'habit');
  api.log(state, 'narr', card.text, `人物：行動のクセ（${k.arche || `体：${k.body}`}）`, { factions: [f.id], keep: true, card: card.id });
}
