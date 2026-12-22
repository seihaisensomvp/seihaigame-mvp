// =============================================================
// bond.js — 関係値（好感度）の計算（DOMに触れない純粋関数）
//  - 主従の絆：マスター ↔ 自分のサーヴァント
//  - 陣営の友好度：陣営 ↔ 陣営
// 属性（アライメント）・願いタグ・性格×口調・因縁の組み合わせで初期値と変化が決まる。
// =============================================================
import { ALIGN, WISH, TEMPER, BOND, FACTION_REL, POLICY_TASTE, AFFILIATION, THINKING, AGE, ageGroupOf, PPD } from '../data/rules.js';
import { inferToneTags, resolveRelation } from './dialogue.js';
import { setBridge } from './bridge.js';

const r1 = (n) => Math.round(n * 10) / 10;
/** 他のファイルから足す計算（disobeyAdd：不服従の確率に足す。wish.js） */
export const BOND_HOOKS = { disobeyAdd: null, turnLines: null }; // turnLines：転機の後の日常会話の台詞（turn.js）
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ---------- 属性 ----------
/** 「秩序・善」→ { law:1, good:1, words:['秩序','善'] } */
export function parseAlign(str = '') {
  const words = String(str).split(/[・･\/／\s]+/).filter(Boolean);
  let law = 0; let good = 0;
  for (const w of words) {
    if (ALIGN.law[w] !== undefined) law = ALIGN.law[w];
    if (ALIGN.good[w] !== undefined && w !== '中立') good = ALIGN.good[w];
  }
  return { law, good, words };
}
export function alignCompat(a, b) {
  const A = parseAlign(a); const B = parseAlign(b);
  const v = ALIGN.best - ALIGN.perLawGap * Math.abs(A.law - B.law) - ALIGN.perGoodGap * Math.abs(A.good - B.good);
  return { value: v, note: `${a || '?'}×${b || '?'}` };
}

// ---------- 願い ----------
const hasPair = (pairs, x, y) => pairs.some(([p, q]) => (p === x && q === y) || (p === y && q === x));
export function wishCompat(tagsA = [], tagsB = []) {
  let v = 0; const notes = []; let kind = 'neutral';
  // 聖杯を壊したい側と、聖杯を使いたい側
  for (const [p, q] of [[tagsA, tagsB], [tagsB, tagsA]]) {
    if (p.includes('聖杯破壊')) {
      const want = q.filter((t) => !WISH.grailBreakOk.includes(t));
      if (want.length) { v += WISH.conflict.penalty; notes.push(`聖杯破壊と${want[0]}は衝突`); kind = 'conflict'; }
    }
  }
  for (const x of tagsA) for (const y of tagsB) {
    if (x === y) { v += WISH.same; notes.push(`同じ願い(${x})`); kind = 'synergy'; }
    else if (hasPair(WISH.synergy.pairs, x, y)) { v += WISH.synergy.bonus; notes.push(`${x}と${y}は両立`); if (kind !== 'conflict') kind = 'synergy'; }
    else if (hasPair(WISH.conflict.pairs, x, y)) { v += WISH.conflict.penalty; notes.push(`${x}と${y}は衝突`); kind = 'conflict'; }
  }
  return { value: v, kind, notes };
}

// ---------- 性格×口調 ----------
export function temperCompat(master, servant) {
  const tones = inferToneTags(servant);
  const row = TEMPER[master.personality] || TEMPER.標準;
  const ag = ageGroupOf(master.age);
  const arow = (ag && AGE.temper[ag]) || {};
  const v = tones.reduce((s, t) => s + (row[t] || 0) + (arow[t] || 0), 0);
  return { value: v, note: `${master.personality}${ag ? `(${ag})` : ''}×${tones.join('・') || '標準'}` };
}

/** 主従の絆の初期値（内訳つき） */
export function initialBond(master, servant, rng) {
  const al = alignCompat(master.alignment, servant.alignment);
  const wi = wishCompat(master.wishTags, servant.wishTags);
  const te = temperCompat(master, servant);
  const noise = Math.round(rng.range(-5, 5));
  const value = clamp(BOND.base + al.value + wi.value + te.value + noise, -60, 60);
  return {
    value,
    compat: al.value + wi.value + te.value, // 相性（日常会話の結果の傾きに使う）
    wishKind: wi.kind,
    breakdown: [['基礎', BOND.base], [`属性 ${al.note}`, al.value], [`願い ${wi.notes.join('・') || '関係なし'}`, wi.value], [`性格 ${te.note}`, te.value], ['ゆらぎ', noise]],
  };
}

export function tierOf(tiers, v) {
  let t = tiers[0].key;
  for (const x of tiers) if (v >= x.min) t = x.key;
  return t;
}
export const bondTier = (v) => tierOf(BOND.tiers, v);
export const factionTier = (v) => tierOf(FACTION_REL.tiers, v);

/** 絆を変化させ、前後の値と段階を返す */
export function changeBond(f, delta) {
  if (delta > 0 && (f.servant?.trueClass || f.servant?.class) === 'アヴェンジャー') delta *= 0.8;
  if (delta > 0 && f.servant?.extraMods?.bond) delta *= f.servant.extraMods.bond; // アルターエゴ「理想」・プリテンダー「王」：絆が伸びやすい // アヴェンジャーの不得意「協調」：絆が伸びにくい（ARCANA_DRAFT 6-1）
  const before = f.bond; const tb = bondTier(before);
  f.bond = r1(clamp(f.bond + delta, -100, 100));
  return { before, after: f.bond, delta: r1(delta), tierBefore: tb, tierAfter: bondTier(f.bond) };
}

// ---------- 方針の好き嫌い ----------
/** 嫌いなもの（言葉）→ 嫌う方針。たとえば「卑怯」が嫌いなら暗躍を嫌う */
export const HATE_POLICY = { 卑怯: ['暗躍'], 小賢しい: ['暗躍', '使い魔偵察'], 争い: ['攻勢'], 役人: ['交渉'], 権力: ['交渉'], 騒がし: ['攻勢'], 臆病: ['温存', '防衛'], 退屈: ['防衛', '温存'] };
export function hatePolicies(s) {
  const out = {};
  for (const h of s.hates || []) for (const [k, ps] of Object.entries(HATE_POLICY)) if (h.includes(k)) ps.forEach((p) => { out[p] = h; });
  return out; // { 方針: 由来の嫌いなもの }
}

export function servantTaste(s) {
  const like = new Set(s.likes || []); const dislike = new Set(s.dislikes || []);
  Object.keys(hatePolicies(s)).forEach((p) => dislike.add(p));
  const add = (src) => { (src?.like || []).forEach((x) => like.add(x)); (src?.dislike || []).forEach((x) => dislike.add(x)); };
  add(POLICY_TASTE.class[s.class]);
  inferToneTags(s).forEach((t) => add(POLICY_TASTE.tone[t]));
  parseAlign(s.alignment).words.forEach((w) => add(POLICY_TASTE.align[w]));
  for (const x of like) dislike.delete(x); // 明示の「好む」を優先
  return { like: [...like], dislike: [...dislike] };
}
/** 誇り高い（令呪での撤退を屈辱と感じやすい） */
export const isProud = (s) => inferToneTags(s).some((t) => ['尊大', '武骨'].includes(t));

// ---------- 陣営の友好度 ----------
export const pairKey = (a, b) => [a, b].sort().join('|');
export function initFactionRel(factions, rng) {
  const rel = {}; const why = {};
  for (let i = 0; i < factions.length; i++) for (let j = i + 1; j < factions.length; j++) {
    const a = factions[i]; const b = factions[j];
    const al = alignCompat(a.master.alignment, b.master.alignment).value * 0.5;
    const ra = resolveRelation(a.servant, b.servant).type; const rb = resolveRelation(b.servant, a.servant).type;
    const sr = ((FACTION_REL.relationInit[ra] ?? 0) + (FACTION_REL.relationInit[rb] ?? 0)) / 2;
    const pe = (FACTION_REL.personality[a.master.personality] ?? 0) + (FACTION_REL.personality[b.master.personality] ?? 0);
    const wi = wishCompat(a.master.wishTags, b.master.wishTags).value * 0.5;
    const noise = Math.round(rng.range(-5, 5));
    const k = pairKey(a.id, b.id);
    rel[k] = Math.round(clamp(al + sr + pe + wi + noise, -60, 60));
    why[k] = `属性${r1(al)} 英霊の因縁${r1(sr)}(${ra}/${rb}) 性格${pe} 願い${r1(wi)} ゆらぎ${noise}`;
  }
  return { rel, why };
}
export const frelGet = (state, a, b) => state.frel[pairKey(a.id || a, b.id || b)] ?? 0;
/** 三顧の礼（劉備）：目下の者にも心を尽くす人徳。同盟を組みやすく、敵対されにくい（ランクなし・固定の効果） */
export const sankoRei = (f) => (f?.servant?.skills || []).some((k) => /^三顧の礼/.test(k.name));
export function frelAdd(state, a, b, d) {
  const k = pairKey(a.id, b.id);
  const before = state.frel[k] ?? 0;
  if (d < 0 && [a, b].some(sankoRei)) d *= 0.5; // 三顧の礼（劉備）：敵対されにくい（友好度の下がり方が半分）
  if (d > 0) { const mul = Math.max(a.turn?.frelMul || 1, b.turn?.frelMul || 1); if (mul !== 1) d *= mul; } // 転機の効果「友好の伸び×N」（管仲：王者）
  state.frel[k] = Math.round(clamp(before + d, -100, 100));
  return { before, after: state.frel[k], tierBefore: factionTier(before), tierAfter: factionTier(state.frel[k]) };
}
// ---------- 協定（休戦・同盟・一時共闘） ----------
/** 有効な協定を返す（期限切れ・共闘の標的が脱落済みなら null） */
export function pactOf(state, a, b) {
  const p = state.pacts?.[pairKey(a.id || a, b.id || b)];
  if (!p || p.until < state.phaseIndex) return null;
  if (p.type === '共闘' && !state.factions.find((f) => f.id === p.target)?.alive) return null;
  return p;
}
export const truceActive = (state, a, b) => !!pactOf(state, a, b);
export const PACT_HOOK = { on: null }; // 協定を結んだ時（追憶のきっかけなど。engine.js が入れる）
export function createPact(state, a, b, type, turns, target = null) {
  const prev = state.pacts[pairKey(a.id, b.id)];
  state.pacts[pairKey(a.id, b.id)] = { type, since: state.phaseIndex, until: state.phaseIndex + turns * PPD, target, members: [a.id, b.id], ...(prev?.bound && type === '同盟' ? { bound: true } : {}) }; // bound：大アルカナ「吊るされた男」の固い同盟（更新しても残る）
  (state.pactHist ||= {})[pairKey(a.id, b.id)] = type; // 前に協定を結んだことがある（元の盟友）
  for (const [x, y] of [[a, b], [b, a]]) if (x.id === state.playerId) ((state._hist ||= {})[y.id] ||= []).push({ k: 'pact', at: state.phaseIndex }); // 物語の糸（語り部 段階4）
  for (const [x, y] of [[a, b], [b, a]]) if (x.id === state.playerId) setBridge(state, 'pact', y); // つなぎ（段取り4）
  PACT_HOOK.on?.(state, a, b, type);
}
/** f の協定相手（同盟・共闘）の一覧 */
export function alliesOf(state, f) {
  return state.factions.filter((o) => o !== f && o.alive && ['同盟', '共闘'].includes(pactOf(state, f, o)?.type));
}

// ---------- 所属の相性 ----------
export function affilCompat(tagsA = [], tagsB = []) {
  let v = 0; let kind = 'neutral';
  for (const x of tagsA) for (const y of tagsB) {
    if (x === y) { v += AFFILIATION.same; kind = 'same'; }
    else if (hasPair(AFFILIATION.rivals, x, y)) { v += AFFILIATION.rivalPenalty; kind = 'rival'; }
    else if (hasPair(AFFILIATION.allies, x, y)) { v += AFFILIATION.allyBonus; if (kind === 'neutral') kind = 'ally'; }
  }
  return { value: v, kind };
}

/** マスターの思考回路（未設定なら性格から） */
export function thinkingOf(master) {
  const key = master.thinking && THINKING.types[master.thinking] ? master.thinking : THINKING.personalityDefault[master.personality] || '義理堅い';
  return { key, ...THINKING.types[key] };
}
