// =============================================================
// scenes.js — シーンカード（ストーリーレット）を選ぶ仕組み（作者 12-16・docs/NARRATOR_DRAFT.md 第15節）
//   1つの場面ごとに「最初からつながった2〜4文のまとまり（カード）」を1枚選んで出す。
//   文と出る条件は js/data/scenes/ に置く。ここは選ぶだけ（文を触らずに書き直し・差し替えができる）。
//
//   カードの形：
//     { id: 'night_fled_01', priority: 10, conditions: { lastOutcome: 'foeFled', personality: ['好戦', '慎重'] }, text: ['一文目。', '二文目。'] }
//   conditions の読み方（すべて満たす時だけ選ばれる）：
//     値が配列 → その中のどれか ／ { min, max } → 数の範囲 ／ true・false・文字・数 → 等しい ／ 空の {} → いつでも（受け皿）
//   選び方：条件を満たすカードのうち priority が一番高いものから1枚。同じ priority が複数あれば、
//     直前に出したカードを避けて、物語専用の乱数で選ぶ（戦いのサイコロは使わない＝勝敗や流れを変えない）
// =============================================================
import { RNG } from './rng.js';
import { PPD } from '../data/rules.js';

export const REST_DAYS = 3; // 同じ一言を休ませる日数（作者 OK 12-22「繰り返しを減らす」）
/** この一言を最近（REST_DAYS 日以内に）言ったか。言っていなければ「今言った」と覚える。気持ち・受け止め方の行だけに使う（起きたこと・知らせは休ませない） */
export function saidLately(state, key) {
  const m = (state._oneLiners ||= {}); const now = state.phaseIndex ?? 0;
  if (m[key] != null && now - m[key] < REST_DAYS * PPD) return true;
  m[key] = now; return false;
}

/** 条件を1つ確かめる */
function match1(want, have) {
  if (Array.isArray(want)) return want.includes(have);
  if (want && typeof want === 'object') return (want.min == null || (have ?? -Infinity) >= want.min) && (want.max == null || (have ?? Infinity) <= want.max);
  return want === have;
}
export const matches = (card, facts) => Object.entries(card.conditions || {}).every(([k, v]) => match1(v, facts[k]));

const fill = (t, vars) => t.replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m));

/**
 * カードを1枚選ぶ。
 * @param state  ゲームの状態（直前のカードの記録と、物語専用の乱数の種に使う）
 * @param key    場面の名前（'nightEnd' など。直前のカードは場面ごとに覚える）
 * @param cards  その場面のカードの一覧
 * @param facts  条件に使う今の状況（{ lastOutcome: 'foeFled', personality: '好戦', ... }）
 * @param vars   差し込む名前・句（{ enemy: '〈ランサー〉', wish: '…' }）
 * @returns { id, text（つながった1つの段落）} か null（当てはまるカードが無い）
 */
export function pickScene(state, key, cards, facts = {}, vars = {}) {
  const ok = cards.filter((c) => matches(c, facts));
  if (!ok.length) return null;
  const top = Math.max(...ok.map((c) => c.priority ?? 0));
  let group = ok.filter((c) => (c.priority ?? 0) === top);
  const seen = ((state._scenes ||= {})[key] ||= []);
  const recent = seen.slice(-(group.length - 1) || seen.length); // このグループの枚数より1つ少ないだけ、最近のカードを避ける（最低でも直前の1枚）
  const fresh = group.filter((c) => !recent.includes(c.id));
  if (fresh.length) group = fresh;
  const rng = new RNG(`scene::${state.seed ?? ''}::${key}::${state.phaseIndex ?? 0}::${seen.length}`); // 物語専用の乱数
  const card = group[Math.floor(rng.float() * group.length)];
  seen.push(card.id); if (seen.length > 12) seen.shift(); // 覚えておくのは最近の12枚まで（セーブを重くしない）
  return { id: card.id, text: [].concat(card.text).map((t) => fill(t, vars)).join('') };
}

/**
 * 使い切るまで同じカードを出さない選び方（噂・再会。作者 OK 12-22）。使い切った後は tired（短い一文）を順に出す。
 * ほかのカードと同じく、物語専用の乱数だけを使う。
 */
export function pickUnused(state, key, cards, tired, facts = {}, vars = {}) {
  const used = ((state._usedCards ||= {})[key] ||= []);
  const ok = cards.filter((c) => matches(c, facts) && !used.includes(c.id));
  if (!ok.length) { const m = (state._tired ||= {}); const n = m[key] = (m[key] || 0) + 1; const c = tired[(n - 1) % tired.length]; return { id: c.id, text: fill([].concat(c.text).join(''), vars) }; }
  const rng = new RNG(`unused::${state.seed ?? ''}::${key}::${state.phaseIndex ?? 0}`);
  const top = Math.max(...ok.map((c) => c.priority ?? 0)); const group = ok.filter((c) => (c.priority ?? 0) === top); // 状況に合うものから。使い切ったら、いつでも合う文へ
  const c = group[Math.floor(rng.float() * group.length)]; used.push(c.id);
  return { id: c.id, text: fill([].concat(c.text).join(''), vars) };
}

/** 英霊を失って、同行者もいない時は「○○たち」と呼ばない（12-22） */
export const soloName = (text, me) => (me && !me.alive && !me.companion ? String(text).split(`${me.master.name}たち`).join(me.master.name) : text);

/** 文の数（。！？ で終わる文。」の中の句点は数えない） */
export function sentenceCount(t) {
  const s = String(t).replace(/「[^」]*」/g, '「」');
  return (s.match(/[。！？](?!」)/g) || []).length + (/[^。！？」\s]$/.test(s.trim()) ? 1 : 0) + (/」$/.test(s.trim()) ? 1 : 0); // 台詞で終わるカードは、その台詞も1文に数える
}

/**
 * カードの一覧を確かめる（テスト用）。見つけた問題の一覧を返す（空なら問題なし）
 * @param allowVars 差し込んでよい名前の一覧
 */
export function checkCards(cards, allowVars = []) {
  const errs = []; const ids = new Set();
  if (!cards.some((c) => !Object.keys(c.conditions || {}).length)) errs.push('条件なしの受け皿のカードがない');
  for (const c of cards) {
    if (!c.id) errs.push('id のないカード');
    else if (ids.has(c.id)) errs.push(`id が重なっている：${c.id}`); else ids.add(c.id);
    const t = [].concat(c.text || []).join('');
    const n = sentenceCount(t);
    // original：今ある文をそのまま受け皿に使うカード（文の数の決まりの外。英霊の描写 段階1）
    if (!c.original && (n < 2 || n > 4)) errs.push(`${c.id}：文の数が${n}（2〜4文に）`);
    if (/[0-9０-９]/.test(t.replace(/\{\w+\}/g, ''))) errs.push(`${c.id}：数字が入っている`);
    for (const [, k] of t.matchAll(/\{(\w+)\}/g)) if (!allowVars.includes(k)) errs.push(`${c.id}：差し込みの名前「${k}」は使えない`);
  }
  return errs;
}
