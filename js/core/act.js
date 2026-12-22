// =============================================================
// act.js — 物語の背骨：幕の進行（Ver.0.50.0 S1。docs/S1_DRAFT.md・EVENT_DESIGN 第12節）
//   ・state.act = { idx, turns, via, hist, flags, scan }
//   ・幕は日数ではなく、物語の出来事（フラグ）がそろった時に進む。最短・最長の安全弁つき。戻らない。1手番に1幕まで。
//   ・幕が変わったら、次の時間帯の最初に見出しと語りを流す（kind 'act'）。
//   ・誓い・転機・願いの衝突・絆の上限は、ここの actKey / actTurns を見る（vow.js・turn.js・wish.js・social.js）。
//   engine.js / drama.js は import しない（循環を避ける）。ログは api で受け取る。
// =============================================================
import { ACTS, ACT_RULES as R, ACT_VIA, SUMMON_OPEN, ACT_CAUSE, ACT_CHANGE, actLines } from '../data/act.js';

const meOf = (state) => state.factions.find((f) => f.id === state.playerId);
const fill = (t, v) => String(t).replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m));

/** 今の幕の key（幕を持たない古い状態なら null） */
export const actKey = (state) => (state.act ? ACTS[state.act.idx].key : null);
/** 今の幕で経た手番の数 */
export const actTurns = (state) => state.act?.turns || 0;
/** 今の幕の番号（0〜5。無ければ -1） */
export const actIdx = (state) => (state.act ? state.act.idx : -1);
/** 表示用：「第二幕　接触」 */
export function actTitle(state, idx = state.act?.idx) {
  if (idx === undefined || idx === null || idx < 0) return '';
  const a = ACTS[idx]; return `${a.label}　${a.name}`;
}

/** 開幕：第一幕の見出し（プロローグの前に） */
export function initAct(state, api) {
  state.act = { idx: 0, turns: 0, via: null, hist: [{ key: ACTS[0].key, day: state.turn || 1, slot: state.slotIdx || 0, via: null }], flags: {}, scan: state.log.length };
  head(state, 0, api);
}

function head(state, idx, api) {
  const me = meOf(state); const a = ACTS[idx];
  const v = { Am: me?.master.name || '', A: me ? `{{S:${me.id}}}` : '英霊' };
  const open = a.key === 'summon' && SUMMON_OPEN[state.map?.stage?.climate]; // 天気に合う一文目
  const via = state.act.via;
  const sit = !me || !me.masterAlive ? 'dead' : me.retired ? 'gone' : !me.alive ? 'lone' : 'pair';
  const text = [...actLines(a, sit, via)]; if (open) text[0] = open; const moved = idx > 0 && via && via !== 'over';
  // きっかけの一文。出さない時：露見で真名が明かされた（語りと似る）／誓いは、英霊がいて本当に誓った時だけ（12-22）
  const swore = me?.alive && me.vow && me.vow.type !== 'none';
  const cause = moved && ACT_CAUSE[via] && !(a.key === 'mid' && via === 'reveal') && !(via === 'vow' && !swore) ? fill(ACT_CAUSE[via], v) : null;
  if (moved) foldChapterEnd(state); // 幕が変わる夜は、章の終わりを出さずに幕の見出しだけ
  api.log(state, 'act', actTitle(state, idx), `幕：${a.key}${via ? `（${ACT_VIA[via] || via}）` : ''}`, { lines: [...(cause ? [cause] : []), ...text.map((t) => fill(t, v))], important: true, act: idx });
  if (moved) {
    api.log(state, 'sep', `―― 幕が進んだ（きっかけ：${ACT_VIA[via] || via}） ――`, '', { level: 'situation', summary: [] });
    if (ACT_CHANGE[a.key]) api.log(state, 'sep', `―― ${ACT_CHANGE[a.key]} ――`, '', { level: 'situation', summary: [] });
  }
}
/** 直前の章の終わりを、幕の見出しに譲る（間に物語の行が無い時だけ） */
const QUIET = new Set(['sep', 'status', 'notes', 'system', 'header', 'bondsum', 'decision-head']);
function foldChapterEnd(state) {
  for (let i = state.log.length - 1; i >= Math.max(0, state.log.length - 40); i--) {
    const e = state.log[i];
    if (e.kind === 'chapterEnd') { e.byAct = true; return; }
    if (!QUIET.has(e.kind) && !(e.kind === 'narr' && e.detail === '語り部：引き')) return;
  }
}

function go(state, via, api) {
  const A = state.act;
  A.idx = Math.min(ACTS.length - 1, A.idx + 1); A.turns = 0; A.via = via;
  A.hist.push({ key: ACTS[A.idx].key, day: state.turn, slot: state.slotIdx || 0, via });
  head(state, A.idx, api);
}

const reached = (state, r) => r.maxDay !== undefined && (state.turn > r.maxDay || (state.turn === r.maxDay && (state.slotIdx || 0) >= (r.maxSlot || 0)));
const pending = (state, kind) => state.pendingDecision?.kind === kind || (state.decQueue || []).some((d) => d.kind === kind);

/** 主人公にまつわる出来事を拾う（一度立ったら消えない。最初に立った順を覚える） */
function scanFlags(state) {
  const A = state.act; const F = A.flags; const P = state.playerId; const me = meOf(state);
  const set = (k) => { if (!F[k]) F[k] = state.phaseIndex ?? 1; };
  for (let i = A.scan; i < state.log.length; i++) {
    const e = state.log[i];
    if (e.kind === 'reveal' && (e.factions || []).includes(P)) set('reveal');
  }
  A.scan = state.log.length;
  if (state.factions.some((f) => !f.alive && !f.hidden)) set('loss');
  if (Object.entries(state.betrayal || {}).some(([a, b]) => a === P || b === P)) set('betrayal');
  if (state.duelTarget) set('rival');
  if (me?.vow?.trialQueued) set('trial');
}
const firstOf = (F, keys) => keys.filter((k) => F[k]).sort((a, b) => F[a] - F[b])[0] || null;

/** 時間帯の終わり（次の時間帯に入った所。engine から）：手番を数え、条件がそろえば次の幕へ */
export function actPhase(state, api) {
  if (!state.act || state.over) return;
  const A = state.act; const me = meOf(state);
  A.turns++;
  scanFlags(state);
  const key = ACTS[A.idx].key; const r = R[key] || {};
  const lone = !me || !me.masterAlive || me.retired; // 主人公が退場した後は、世界の進みと安全弁で進む
  const minOk = A.turns >= (r.minTurns || 0);
  if (key === 'summon') {
    const vowDone = (state.vowAsked && !pending(state, 'vowOath')) || lone;
    if ((vowDone && minOk) || reached(state, r)) go(state, vowDone ? 'vow' : 'time', api);
  } else if (key === 'contact') {
    const via = firstOf(A.flags, ['reveal', 'loss', 'betrayal', 'rival', 'trial']);
    if ((via && minOk) || reached(state, r)) go(state, via && minOk ? via : 'time', api);
  } else if (key === 'mid') {
    const done = !!(me?.turn?.done && me.turn.sid === me.servant.id);
    const waiting = !!me?.turn?.queued || pending(state, 'servantTurn'); // 転機の場面を待っている間は進まない
    if ((done && minOk) || (A.turns >= r.maxTurns && !waiting) || lone) go(state, done ? 'turn' : 'turnless', api);
  } else if (key === 'trial') {
    const few = state.factions.filter((f) => f.alive && !f.hidden).length <= r.few;
    const cross = !!me?.vow?.crossQueued;
    const wish = !!(me?.wish && (me.wish.stage >= 2 || me.wish.promise));
    const via = few ? 'few' : cross ? 'cross' : wish ? 'wish' : null;
    if ((via && minOk) || reached(state, r)) go(state, via && minOk ? via : 'time', api);
  }
}

/** 聖杯戦争が終わった時（engine の勝敗から）：終幕へ（途中の幕は飛ばす） */
export function actEnd(state, api) {
  if (!state.act || state.act.idx === ACTS.length - 1) return;
  const A = state.act; A.idx = ACTS.length - 1; A.turns = 0; A.via = 'over';
  A.hist.push({ key: 'end', day: state.turn, slot: state.slotIdx || 0, via: 'over' });
  head(state, A.idx, api);
}

/** 絆の上限：試練の幕に入るまでは「信頼」の上限で止まる（主人公だけ。S1_DRAFT 第7節） */
export function bondCapOf(state, f) {
  if (!state.act || f.id !== state.playerId) return null;
  return state.act.idx < 3 ? R.bondCap : null;
}

/** 内部数値ONの表示用 */
export function actDebug(state) {
  const A = state.act; if (!A) return null;
  const key = ACTS[A.idx].key; const r = R[key] || {};
  return { title: actTitle(state), turns: A.turns, via: A.via ? ACT_VIA[A.via] || A.via : '', flags: Object.keys(A.flags).map((k) => ACT_VIA[k] || k), rule: r, hist: A.hist.map((h) => `${actTitle(state, ACTS.findIndex((x) => x.key === h.key))}（第${h.day}日${h.via ? `・${ACT_VIA[h.via] || h.via}` : ''}）`) };
}
