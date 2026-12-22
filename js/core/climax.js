// =============================================================
// climax.js — 最高潮の回収（Ver.0.50.0・docs/CLIMAX_DRAFT.md）
//   主人公の陣営が相手を倒した時：
//     強敵を討つ（格上・宿敵や決戦の相手・最後の一騎）→ 回収を最大2つ＋英霊の一言（絆+7）
//     困難を乗り越える（霊基が4分の1を切ったまま／見込み4割を切る戦い）→ 回収1つ＋英霊の一言（絆+4）
//     ふつうに倒した → 回収なし（絆+3）
//   回収する積み上げ（強い順）：誓い → 修行 → 絆 → 看破 → 流儀。宝具で決めた時は一文を添える。
//   同じ聖杯戦争で、同じ種類の回収は2回まで（絆の上がり方は回数に関わらず種類どおり）。
//   NPC同士の決着も、絆の上がり方だけは同じ決まり。
//   数値と文は data/climax.js。engine.js は import しない（循環を避ける）。ログは api で受け取る。
// =============================================================
import { CLIMAX as C, CLIMAX_OPEN as OPEN, CLIMAX_NP, CLIMAX_RECALL as RC, CLIMAX_LINE } from '../data/climax.js';
import { bondTier } from './bond.js';
import { inferToneTags } from './dialogue.js';
import { resolveRelation } from './dialogue.js';
import { wayOf, WAYS } from './way.js';
import { vowRecall } from './vow.js';

const S = (f) => `{{S:${f.id}}}`;
const fill = (t, v) => String(t).replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m));
const toneKey = (sv) => { const t = inferToneTags(sv); return ['武骨', '尊大', '軽薄', '丁寧'].find((k) => t.includes(k)) || 'その他'; };
const VOW_NAME = { rival: '宿敵', guard: '守護', servant: '英霊のために', survive: '生還', truth: '真実', pride: '誇り' };
/** 宝具名の「名前（よみ）」をルビの書き方「｜名前《よみ》」に（読みが無ければそのまま） */
export const npRuby = (name) => { const m = String(name).match(/^([^（(]+)[（(](.+)[）)]$/); return m ? `｜${m[1]}《${m[2]}》` : String(name); };
const pw = (f) => f.sc?.power?.value || 1;

// ---------- 戦いの始まり：比べるための値を覚えておく ----------
/** 戦いの始まり（一騎打ち・乱戦とも）。ambusher：奇襲した陣営 */
export function climaxStart(state, fs, ambusher = null) {
  state._cx = { at: state.phaseIndex, ambusher: ambusher?.id || null, f: {} };
  for (const f of fs) state._cx.f[f.id] = { pw: pw(f), hpR: f.sMaxHp ? f.sHp / f.sMaxHp : 1 };
}
/** 最後の一撃（engine の攻撃のたびに）。np：宝具の名前か null */
export function lastBlow(state, atk, def, np = null) { state._cxBlow = { atk: atk.id, def: def.id, np }; }

/** 始まりの勝てる見込み（guide.js winOdds と同じ形を、始まりの値で） */
function startOdds(state, w, l) {
  const a = state._cx?.f?.[w.id]; const b = state._cx?.f?.[l.id];
  if (!a || !b) return 0.5;
  const pa = a.pw * (a.hpR + 0.3); const pb = b.pw * (b.hpR + 0.3);
  return Math.max(0.05, Math.min(0.95, pa / (pa + pb)));
}
/** 宿敵・因縁・決戦の相手か（理由の言葉か null） */
export function rivalWhy(state, w, l) {
  const r = resolveRelation(w.servant, l.servant);
  if (r.type === '宿敵' && /因縁/.test(r.source)) return '宿敵';
  if (state.duelTarget && [w.id, l.id].includes(state.playerId) && [w.id, l.id].includes(state.duelTarget)) return '決戦';
  if (w.vow?.type === 'rival' && w.vow.target?.id === l.id) return '宿敵の誓い';
  if ((state.ties || []).some((x) => x.known && [x.a, x.b].includes(w.id) && [x.a, x.b].includes(l.id))) return '因縁';
  return null;
}

/** 種類を決める：{ kind:'big'|'hard'|'normal', open, ratio, odds, hpR } */
export function climaxKind(state, w, l) {
  const st = state._cx?.f || {};
  const ratio = (st[l.id]?.pw || pw(l)) / (st[w.id]?.pw || pw(w));
  const odds = startOdds(state, w, l);
  const hpR = w.sMaxHp ? w.sHp / w.sMaxHp : 1;
  const others = state.factions.filter((x) => x !== w && x.alive && !x.retired).length;
  let open = null; let why = null;
  if (others === 0) open = 'last';
  else if ((why = rivalWhy(state, w, l))) open = 'rival';
  else if (ratio >= C.strongRatio) open = 'strong';
  if (open) return { kind: 'big', open, why, ratio, odds, hpR };
  if (hpR < C.hardHp || odds < C.hardOdds) return { kind: 'hard', open: 'hard', ratio, odds, hpR };
  return { kind: 'normal', open: null, ratio, odds, hpR };
}

/** 回収する積み上げ（強い順に max 個）。[{ key, text }] */
function recalls(state, w, l, k, max) {
  const v = { A: S(w), Am: w.master.name, B: S(l), Bn: l.servant.name };
  const out = [];
  const push = (key, t, more = {}) => { if (out.length < max) out.push({ key, text: fill(t, { ...v, ...more }) }); };
  // 1. 誓い
  const vw = vowRecall(state, w, { foe: l, hard: k.kind === 'hard', ambushed: state._cx?.ambusher === w.id });
  if (vw) push(`誓い（${VOW_NAME[vw.type]}）`, RC.vow[vw.type], { K: vw.K });
  // 2. 修行
  if (w.trainMore) push('修行（もう一本）', RC.trainMore);
  else if ((w.trainCount || 0) >= C.trainMin) push('修行', RC.train);
  // 3. 絆
  const bt = bondTier(w.bond);
  if (RC.bond[bt]) push(`絆（${bt}）`, RC.bond[bt]);
  // 4. 看破
  if (state.intel?.[w.id]?.[l.id]?.revealed) push('看破', RC.reveal);
  // 5. 流儀
  const way = wayOf(w.master);
  if (WAYS[way] && (w.way?.log || []).some((x) => x.fit > 0 && x.at >= state.phaseIndex - C.wayGap)) push(`流儀（${way}）`, RC.way, { way: WAYS[way].short });
  return out;
}
/** 英霊に固有の「勝利」の台詞があるか（あれば、そちらを優先する） */
const ownWin = (sv) => { const dp = sv.dialogueParts || {}; return (Array.isArray(dp.勝利) && dp.勝利.length > 0) || (dp.共通?.勝利?.length > 0); };

/**
 * 決着（engine の決着・handleDefeat から）。勝った側の「勝利」の台詞と絆の変化も、ここでまとめて出す。
 * api：{ log, say, bondChange }。sayWin()：今まで通りの「勝利」の台詞を出す関数
 */
export function climaxDefeat(state, w, l, api, sayWin) {
  if (!w.alive || w.sHp <= 0) { api.bondChange(state, w, C.bond.normal, C.bondWhy.normal, api); return null; }
  const k = climaxKind(state, w, l);
  const mine = w.id === state.playerId && w.masterAlive && !w.retired;
  const cnt = (state.climaxCount ||= { big: 0, hard: 0 });
  let shown = null;
  if (mine && k.kind !== 'normal' && cnt[k.kind] < C.maxPerKind) {
    cnt[k.kind]++;
    const paras = [fill(OPEN[k.open], { A: S(w), B: S(l) })];
    const blow = state._cxBlow;
    if (blow?.np && blow.atk === w.id && blow.def === l.id) paras.push(fill(CLIMAX_NP, { np: npRuby(blow.np) }));
    const rs = recalls(state, w, l, k, C.recalls[k.kind]);
    paras.push(...rs.map((r) => r.text));
    if (rs.some((r) => /^誓い（宿敵）/.test(r.key)) && w.vow) w.vow.recalled = true; // 宿敵の誓いを語った：時間帯の終わりの知らせは詳しいログだけ
    const own = ownWin(w.servant);
    if (!own) paras.push(`${S(w)}：「${CLIMAX_LINE[k.kind][toneKey(w.servant)]}」`);
    const why = `最高潮：${k.kind === 'big' ? '強敵を討つ' : '困難を乗り越える'}（${{ strong: '格上', rival: k.why, last: '最後の一騎', hard: '困難' }[k.open]}・戦力比${Math.round(k.ratio * 100) / 100}・始まりの見込み${Math.round(k.odds * 100)}%・霊基${Math.round(k.hpR * 100)}%）／積み上げ：${rs.map((r) => r.key).join('・') || 'なし'}${blow?.np && blow.atk === w.id ? `／宝具『${blow.np}』で決めた` : ''}／${cnt[k.kind]}回目`;
    api.log(state, 'recall', paras[0], why, { lines: paras.slice(1), factions: [w.id, l.id], important: true, cx: k.kind });
    if (own) sayWin();
    shown = { kind: k.kind, open: k.open, recalls: rs.map((r) => r.key) };
  } else sayWin();
  api.bondChange(state, w, C.bond[k.kind], C.bondWhy[k.kind], api);
  return shown;
}
