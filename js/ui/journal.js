// =============================================================
// journal.js — セーブ／ロード（記録して再現する方式）
//   このゲームは「同じ設定・同じシード・同じ操作」なら必ず同じ展開になる。
//   そこで、ゲームの状態そのものではなく「始めた時の設定」と「プレイヤーの操作の列」を保存し、
//   ロード時に最初から高速で再現する。状態の中身が変わっても壊れにくい。
//   engine.js の関数を包んで、画面からの呼び出しを記録する（main.js はこちらを import する）。
// =============================================================
import * as E from '../core/engine.js';

export const SAVE_VERSION = 1;
const KEY = 'seihai-saves-v1';
export const SLOTS = ['auto', 'prev', '1', '2', '3']; // prev＝ひとつ前の続き（別のゲームのオートセーブに押し出されたもの）

/** いま遊んでいるゲームの記録 */
export const J = { dataStr: null, opts: null, ops: [], custom: null };
const clone = (x) => (x === undefined ? null : JSON.parse(JSON.stringify(x)));
const rec = (op) => { J.ops.push(clone(op)); };

// ---------- 記録つきの操作（engine と同じ名前・同じ使い方） ----------
export function createGame(data, opts) {
  J.dataStr = JSON.stringify(data); // 遊ぶ前の設定（エンジンが手を加える前に写しを取る）
  const s = E.createGame(data, opts);
  J.opts = clone({ ...opts, seed: s.seed }); // シードを空で始めた時も、決まったシードを残す
  J.ops = [];
  return s;
}
export function stepPhase(s, input) { rec(['p', input]); return E.stepPhase(s, input); }
export function stepTurn(s, input) { rec(['T', input]); return E.stepTurn(s, input); }
export function stepTurns(s, n, input) { rec(['t', n, input]); return E.stepTurns(s, n, input); }
export function resolveDecision(s, key) { rec(['r', key]); return E.resolveDecision(s, key); }
export function executeDecision(s, key, target) { rec(['x', key, target]); return E.executeDecision(s, key, target); }
export function setDestination(s, area) { rec(['d', area]); return E.setDestination(s, area); }
export function servantTalk(s, topic, opt) { rec(['c', topic, opt]); return E.servantTalk(s, topic, opt); }
export const { decisionStatus, decisionTargets, hasClue } = E;

/** 記録から状態を作り直す */
export function rebuild(save) {
  const data = JSON.parse(save.dataStr);
  const s = E.createGame(JSON.parse(save.dataStr), save.opts);
  for (const op of save.ops) {
    const [k, a, b] = op;
    if (k === 'p') E.stepPhase(s, a);
    else if (k === 'T') E.stepTurn(s, a);
    else if (k === 't') E.stepTurns(s, a, b);
    else if (k === 'r') E.resolveDecision(s, a);
    else if (k === 'x') E.executeDecision(s, a, b);
    else if (k === 'd') E.setDestination(s, a);
    else if (k === 'c') E.servantTalk(s, a, b);
  }
  return { state: s, data };
}

// ---------- 保存先（このブラウザの中だけ） ----------
function readAll() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } }
function writeAll(all) { try { localStorage.setItem(KEY, JSON.stringify(all)); return true; } catch { return false; } }

/** スロット一覧の見出し（中身は読まない） */
export function listSlots() {
  const all = readAll();
  return SLOTS.map((id) => ({ id, info: all[id]?.info || null }));
}

const SLOT_NAME = ['朝', '昼', '夕', '夜'];
function summary(s) {
  const me = s.factions.find((f) => f.id === s.playerId);
  return {
    at: Date.now(),
    day: s.turn, slot: SLOT_NAME[s.slotIdx || 0] || '',
    master: me?.master?.name || '', servant: me?.servant ? `${me.servant.class}` : '',
    over: !!s.over, seed: s.seed, difficulty: s.config?.difficulty || '普通',
    check: `${s.log.length}:${s.turn}:${s.slotIdx || 0}`, // ロード時に同じ所まで再現できたかの確かめ
  };
}

/** セーブ。ui には画面側の設定（方針など）を入れる */
export function saveTo(slot, state, ui = {}) {
  if (!J.dataStr) return { ok: false, reason: 'まだゲームが始まっていません' };
  const all = readAll();
  const old = all.auto; const kept = all.prev;
  // 別のゲーム（または前の所からのやり直し）で上書きする時は、今までの続きを「ひとつ前の続き」に残す。1日目だけのゲームでは、残してある続きを押し出さない
  if (slot === 'auto' && old && !old.info?.over && old.ops.length && (old.dataStr !== J.dataStr || old.opts?.seed !== J.opts?.seed || old.ops.length > J.ops.length)
    && (!kept || old.info?.day > 1)) all.prev = old;
  all[slot] = { v: SAVE_VERSION, dataStr: J.dataStr, opts: J.opts, ops: J.ops, ui: clone(ui), info: summary(state) };
  if (!writeAll(all) && !(all.prev !== kept && (kept ? (all.prev = kept) : delete all.prev) && writeAll(all))) return { ok: false, reason: 'ブラウザの保存領域がいっぱいか、保存が許可されていません' };
  return { ok: true };
}

/** ロード。{ ok, state, data, ui, mismatch } */
export function loadFrom(slot) {
  const sv = readAll()[slot];
  if (!sv) return { ok: false, reason: 'このスロットは空です' };
  try {
    const { state, data } = rebuild(sv);
    J.dataStr = sv.dataStr; J.opts = clone(sv.opts); J.ops = clone(sv.ops);
    const now = summary(state);
    // ゲームの更新でルールが変わると、同じ操作でも展開がずれることがある
    const mismatch = sv.info?.check && sv.info.check !== now.check;
    return { ok: true, state, data, ui: sv.ui || {}, mismatch, version: sv.v };
  } catch (e) {
    return { ok: false, reason: `読み込みに失敗しました（${e.message}）` };
  }
}

export function deleteSlot(slot) { const all = readAll(); delete all[slot]; writeAll(all); }

/** 不具合報告用：再現に必要な記録（設定テキストが標準のままなら設定は省く） */
export function reproCode(isSampleData) {
  const payload = { v: SAVE_VERSION, opts: J.opts, ops: J.ops, data: isSampleData ? 'sample' : J.dataStr };
  const json = JSON.stringify(payload);
  return btoa(unescape(encodeURIComponent(json)));
}
