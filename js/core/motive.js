// =============================================================
// motive.js — 監督役の真意（監督役の拡張 段階②・docs/OVERSEER_DRAFT.md 3-1・3-4。2026-12-12 作者OK）
//   ・真意は裏の顔ごとに3つから1つ（人柄で出やすさ2倍・汚れた聖杯なら「汚染の始末」2倍）。最初に使う時に引く（古いセーブも同じ）
//   ・手がかり：①第二幕の噂（一度だけ）②面会の選択肢「{O}自身のことを尋ねる」（1回目）
//   ・明かされる：裏で動く監督役＝告発が当たった・正体を現した／表向き公正な監督役（公正）＝面会の2回目（別の日）・黙って見続けて疑いが晴れた
//     裏の顔を持ちながら今回動かない監督役は、2回目もはぐらかす（明かされるのは段階③⑤で）
//   ・段階②では数値を変えない。o.motiveKnown は段階③〜⑤で使う
//   engine.js から import する（決断の HOOKS を、drama.js の後に包む）
// =============================================================
import { RNG } from './rng.js';
import { HOOKS } from './decisions.js';
import { CHOICE_HOOKS } from './choices.js';
import { actIdx } from './act.js';
import { MOTIVE, MOTIVE_RULES as R, MOTIVE_LEAD, MOTIVE_EVADE, MOTIVE_ASK } from '../data/motive.js';

const meOf = (state) => state.factions.find((f) => f.id === state.playerId);
/** 監督役の一人称（設定の「一人称：」。無ければ私） */
export const o1st = (o) => o?.tone?.firstPerson || '私';
export const fillO = (t, o) => String(t).replace(/\{O1st\}/g, o1st(o)).replace(/\{O\}/g, o.name);
const register = (o) => (o.stance === '苛烈' ? 'rough' : 'polite');
const lead = (o, k) => MOTIVE_LEAD[k][o.stance] || MOTIVE_LEAD[k].厳格;

/** 真意を引く（まだなら） */
export function ensureMotive(state) {
  const o = state.overseer; if (!o) return null;
  if (o.motive && MOTIVE[o.motive]) return o.motive;
  const keys = R.byFace[o.pattern] || R.byFace.中立;
  const fav = R.byStance[o.stance] || [];
  const rng = new RNG(`motive::${state.seed}`);
  o.motive = rng.weighted(keys, (k) => (fav.includes(k) ? R.stanceMul : 1) * (k === 'cleanse' && state.grail?.contaminated ? R.cleanseDirtyMul : 1));
  return o.motive;
}
/** 情報タブの1行 */
export function motiveLabel(state) {
  const o = state.overseer; if (!o) return null;
  if (o.motiveKnown) return `真意：${MOTIVE[ensureMotive(state)].name}`;
  const n = (o.clueRumor ? 1 : 0) + (o.clueVisit ? 1 : 0);
  return n ? `真意：手がかり ${n}/2` : '真意：不明';
}
/** 真意が明かされる（監督役の独白）。why は詳しいログ用 */
export function revealMotive(state, api, why) {
  const o = state.overseer; if (!o || o.motiveKnown || o.dead) return false;
  const k = ensureMotive(state); o.motiveKnown = true;
  api.log(state, 'overseer', `${fillO(lead(o, 'reveal'), o)}${fillO(MOTIVE[k].reveal[register(o)], o)}`, `監督役の真意：${MOTIVE[k].name}（${why}）`, { factions: [state.playerId], important: true });
  return true;
}

/** 真意の手がかり（面会の1回目と同じ台詞。段階③の「言葉の裏を探る」「乗ったふりをして探る」でも） */
export function motiveClue(state, api, src) {
  const o = state.overseer; if (!o || o.motiveKnown) return false;
  const k = ensureMotive(state); o.clueVisit = true;
  o.motiveAsked = Math.max(1, o.motiveAsked || 0); // 次に面会で尋ねるのは「2回目」
  api.log(state, 'overseer', `${fillO(lead(o, 'visit'), o)}${fillO(MOTIVE[k].visit[register(o)], o)}`, `監督役の真意の手がかり（${src}）`, { factions: [state.playerId] });
  return true;
}
export const registerOf = register;
export const leadOf = lead;

/** 時間帯ごと（overseer.js の後）：第二幕の噂・正体を現した／疑いが晴れた時の独白 */
export function motivePhase(state, api) {
  const o = state.overseer; const me = meOf(state);
  if (!o || o.dead || !me?.masterAlive) return;
  if (!o.motiveKnown && o.revealed && o.pattern !== '中立' && o.active !== false) { revealMotive(state, api, '正体を現した'); return; }
  if (!o.motiveKnown && o.silentCleared && o.pattern === '中立') { revealMotive(state, api, '黙って見続けて、疑いが晴れた'); return; }
  if (o.clueRumor || actIdx(state) < R.rumorAct) return;
  const k = ensureMotive(state); o.clueRumor = true; (state.chatClues ||= {}).clueMotive = state.turn; // 相談のヒント
  api.log(state, 'narr', fillO(MOTIVE[k].rumor, o), '監督役の真意の手がかり（噂）', { factions: [me.id] });
}
// 告発が当たった時（「確信」の告発も）
const prevAfter = CHOICE_HOOKS.afterChoice;
CHOICE_HOOKS.afterChoice = (state, d, key, label, api) => {
  prevAfter?.(state, d, key, label, api);
  if (d.kind === 'overseerSuspicion' && key === 'accuse' && state.overseer?.accuseRight) revealMotive(state, api, '告発が当たった');
};

// ---------- 面会：「{O}自身のことを尋ねる」 ----------
const prevOpt = HOOKS.overseerOptions;
HOOKS.overseerOptions = (state, f) => {
  const base = prevOpt ? prevOpt(state, f) : [];
  const o = state.overseer;
  if (!o || o.motiveKnown || (o.motiveAsked || 0) >= 2 || o.motiveAskedDay === state.turn) return base; // 2回目は別の日に・3回目以降は出さない
  return [...base, { key: 'motive', label: fillO(MOTIVE_ASK.label, o), desc: MOTIVE_ASK.desc }];
};
const prevRes = HOOKS.overseerResolve;
HOOKS.overseerResolve = (state, f, key, api) => {
  prevRes?.(state, f, key, api);
  if (key !== 'motive') return;
  const o = state.overseer; const k = ensureMotive(state);
  o.motiveAsked = (o.motiveAsked || 0) + 1; o.motiveAskedDay = state.turn;
  if (o.motiveAsked === 1) { motiveClue(state, api, '面会'); return; }
  if (o.pattern === '中立') { revealMotive(state, api, '面会で二度尋ねた'); return; }
  api.log(state, 'overseer', fillO(MOTIVE_EVADE[register(o)], o), '監督役ははぐらかした（裏の顔を持つ監督役）', { factions: [f.id] });
};
