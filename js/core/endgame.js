// =============================================================
// endgame.js — 終盤の緊張感（残りが少なくなった聖杯戦争）
//   ・残り3陣営以下：他陣営との「情報交換」はほぼ無くし、にらみ合い・挑発・最後通告に
//   ・決戦に近い戦いほど撤退しにくい（残りの数・宿敵・決戦の相手）
//   ・終盤の戦いの演出：「残る英霊は、あと〇騎」・主従の覚悟・退路を断たれた描写・霊基が軋む描写
//   ・残り2陣営の夜：「最後の夜」の語り
// =============================================================
import { pickTemplate, render, secondOf } from './dialogue.js';
import { pactOf, pairKey } from './bond.js';
import { shortestPath } from './mapgen.js';

const S = (f) => `{{S:${f.id}}}`;
export const ENDGAME = {
  at: 3,                 // 残りがこれ以下で「終盤」
  retreatPenalty: { 3: 0.12, 2: 0.25 }, // 残りの数ごとの撤退しにくさ
  duelPenalty: 0.2,      // 決戦の相手
  lowHpAt: 0.3,          // 霊基がこれを切ると「軋む」描写
};
const alive = (state) => state.factions.filter((f) => f.alive && !f.hidden);
export const isEndgame = (state) => alive(state).length <= ENDGAME.at;

/** 撤退のしにくさ（撤退の確率から引く）と、その理由 */
export function retreatPenalty(state, a, b, rel) {
  const n = alive(state).length; let v = 0; const why = [];
  const base = ENDGAME.retreatPenalty[Math.max(2, n)] || 0;
  if (base) { v += base; why.push(`残り${n}騎`); }
  if (rel === '宿敵') why.push('宿敵'); // 宿敵の分は、もとの撤退判定で引いている
  if (state.duelTarget && [a.id, b.id].includes(state.playerId) && [a.id, b.id].includes(state.duelTarget)) { v += ENDGAME.duelPenalty; why.push('決戦'); }
  // 気配遮断を持つ英霊（アサシンなど）は、闇に紛れて退くのが本分：しにくさは半分
  if (v && (a.servant.class === 'アサシン' || (a.servant.skills || []).some((k) => /気配遮断/.test(k.name)))) { v /= 2; why.push('気配遮断で半減'); }
  return { v: Math.round(v * 100) / 100, why };
}

// ---------- 最後の二騎：決着がつくまで（作者 12-22「戦って撤退だけで終わったり、何も起こらずに日が過ぎている」） ----------
//   ・残り2騎（同盟でない）になった、次の時間帯から、その2騎の戦いは、どちらかが倒れるまで終わらない（撤退なし）
//   ・1日たっても決着がつかなければ、次の夜に落ち合う場所が決まり、必ず戦う（避ける・話すは選べない）
export const LAST_TWO = { settleAfter: 4, maxRounds: 14, heatFrom: 4, heat: 0.12 }; // settleAfter：時間帯の数／heat：4合目から、1合ごとに互いの攻撃が上がる
/** 残っている2騎（同盟なら null） */
export function lastTwo(state) { const L = alive(state); return L.length === 2 && pactOf(state, L[0], L[1])?.type !== '同盟' ? L : null; }
const keyOf = (L) => L.map((f) => f.id).sort().join('|');
/** この2騎の戦いは、決着がつくまで続くか */
export function toTheEnd(state, a, b) { const L = lastTwo(state); return !!L && L.includes(a) && L.includes(b) && state.lastTwo?.key === keyOf(L); }
/** 約束の夜が決まった後か（避けられない） */
export const mustSettle = (state, a, b) => !!state.duel?.final && toTheEnd(state, a, b);
/** 時間帯の始まり：2騎になったことを知らせ、1日たったら落ち合う場所を決める */
export function lastTwoPhase(state, api) {
  if (state.over) return;
  const L = lastTwo(state); if (!L) { if (state.duel?.final) state.duel = null; return; }
  const [a, b] = L; const mine = L.some((f) => f.id === state.playerId); const fx = { factions: L.map((f) => f.id), important: true, keep: true };
  if (state.lastTwo?.key !== keyOf(L)) {
    state.lastTwo = { key: keyOf(L), at: state.phaseIndex };
    if (mine) api.log(state, 'system', '残るは二騎。ここから先の戦いは、どちらかが倒れるまで終わらない（撤退なし）。', '', fx);
    return;
  }
  if (state.duel?.final || state.phaseIndex - state.lastTwo.at < LAST_TWO.settleAfter) return; // 前からの決戦の約束が果たされずに残っていても、ここで結び直す
  const p = shortestPath(state.map, a.location, b.location) || [a.location];
  const area = state.map.byId[p[p.length >> 1]] || state.map.byId[a.location];
  delete state.pacts?.[pairKey(a.id, b.id)]; // 休戦も、ここまで
  state.duel = { a: a.id, b: b.id, area: area.id, at: state.phaseIndex, final: true };
  if (mine) api.log(state, 'system', `次の夜、${area.name}で最後の決着をつける（撤退なし。それまでに備えを）。`, `残り2騎のまま${LAST_TWO.settleAfter}時間帯：決着の夜を決める`, fx);
}

const T = {
  header: [
    { t: '――残る英霊は、あと{n}騎。この戦いの勝敗が、聖杯の行方を決めかねない。' },
    { t: '――もう、退いてやり直せる夜は残っていない。残る英霊は{n}騎。' },
  ],
  headerFinal: [
    { t: '――最後の二騎。聖杯は、この戦いの先にしかない。' },
    { t: '――残るは二騎。どちらかが倒れた時、聖杯戦争は終わる。' },
  ],
  masterResolve: [
    { t: '{Am}は手の甲の令呪を握りしめた。ここまで来て、引き返す道はない。' },
    { t: '{Am}の喉が鳴った。怖くないと言えば嘘になる。それでも、目は逸らさなかった。' },
    { t: '「――行こう」。{Am}の声は、驚くほど静かだった。' },
  ],
  servantResolve: [
    { t: '「ここが正念場{end:だ}。{2nd}は、{1st}の背中だけ見ていろ」' },
    { t: '「決着をつけよう。……{1st}たちの戦いは、ここで終わらせる」' },
    { t: '「退く理由は、もうどこにもない」' },
  ],
  noEscape: [
    { t: '{A}は退こうとした。だが、{B}の殺気が背中に張りついて離れない。――退路は、ない。' },
    { t: '一歩、下がる。その一歩を{B}は許さなかった。この戦いから、逃げ場はない。' },
  ],
  lowHp: [
    { t: '{A}の霊基が軋んだ。輪郭がわずかに揺らぐ。それでも、構えは崩れない。' },
    { t: '血が、光の粒になって零れていく。{A}は膝をつきかけ――踏みとどまった。' },
  ],
  standoff: [
    { t: '{Am}と{Bm}は、言葉もなく睨み合った。もう、手を取り合う余地は残っていない。' },
    { t: '「最後に残るのは、どちらか一方だけだ」――{Bm}の言葉に、{Am}は頷くしかなかった。' },
  ],
  taunt: [
    { t: '{B}が嗤った。「残りわずか。……次に会う時が、{Am}、貴様の最期だ」' },
    { t: '「首を洗って待っていろ」――それだけ言い残して、{Bm}たちは夜に消えた。' },
  ],
  ultimatum: [
    { t: '「次に会ったら、容赦はしない」。{Am}と{Bm}は、互いにそう告げて背を向けた。' },
    { t: '交わす情報など、もう無い。あるのは、最後に剣を交える約束だけだった。' },
  ],
  alliance: [
    { t: '{Am}と{Bm}は、短く無事を確かめ合った。「最後まで、盟約は守る」――その言葉に、嘘はなかった。' },
    { t: '残る敵は、もうわずか。{Am}と{Bm}は、肩を並べて夜の街を見下ろした。' },
  ],
  finalNight: [
    { t: '――最後の夜が来る。街は静まり返り、聖杯の気配だけが、ひどく近い。' },
    { t: '――残るは二騎。この夜が明ける頃には、きっと全てが終わっている。' },
  ],
};
const vv = (state, f, o, more = {}) => ({ A: f ? S(f) : '', Am: f?.master.name, B: o ? S(o) : '', Bm: o?.master.name, '1st': f?.servant.tone.firstPerson, '2nd': o?.master.name || 'お前', end: f ? state.rng.pick(f.servant.tone.endings) : '', ...more });
const say = (state, api, list, kind, vars, extra, ctx = {}) => { const tp = pickTemplate(state.rng, list, ctx); if (tp) api.log(state, kind, render(tp.t, vars), '', extra); };

/** 終盤の戦いの始まり：残りの数の見出しと、主従の覚悟（主人公が関わる戦いだけ） */
export function battleOpen(state, area, a, b, api) {
  if (!isEndgame(state)) return;
  const n = alive(state).length;
  const me = [a, b].find((f) => f.id === state.playerId); if (!me) return;
  // 同じ「残りの数」では一度だけ（毎回の戦いで繰り返さない）
  state.egIntro ||= {}; if (state.egIntro[n]) return; state.egIntro[n] = true;
  const fx = { factions: [a.id, b.id], important: true };
  say(state, api, n <= 2 ? T.headerFinal : T.header, 'climax', { n }, fx);
  const foe = me === a ? b : a;
  if (me.masterAlive) say(state, api, T.masterResolve, 'narr', vv(state, me, foe), { factions: [me.id] });
  if (me.alive) { const v = vv(state, me, foe); const tp = pickTemplate(state.rng, T.servantResolve, {}); if (tp) api.log(state, 'speech', `${S(me)}：${render(tp.t, { ...v, '2nd': secondOf(me.servant, state.rng) })}`, '', { factions: [me.id] }); }
}
/** 撤退に失敗した時（終盤・決戦）：退路を断たれた描写 */
export function noEscape(state, f, foe, api) {
  if (!isEndgame(state) && !(state.duelTarget && [f.id, foe.id].includes(state.duelTarget))) return;
  say(state, api, T.noEscape, 'narr', vv(state, f, foe), { factions: [f.id, foe.id] });
}
/** 霊基が少なくなった時（その戦いで一度だけ） */
export function lowHp(state, f, used, api) {
  if (!f.alive || f.sHp <= 0 || f.sHp / f.sMaxHp >= ENDGAME.lowHpAt || used?.[f.id]?.lowHpNoted) return;
  if (!isEndgame(state) && f.id !== state.playerId) return;
  if (used?.[f.id]) used[f.id].lowHpNoted = true;
  say(state, api, T.lowHp, 'narr', vv(state, f, null), { factions: [f.id] });
}
/** 終盤の陣営どうしの出会い：情報交換の代わり。'battle' / 'talked' を返す。終盤でなければ null */
export function endgameMeet(state, a, b, allied, api) {
  if (!isEndgame(state)) return null;
  const fx = { factions: [a.id, b.id] };
  if (allied) { say(state, api, T.alliance, 'talk', vv(state, a, b), fx); return 'talked'; }
  say(state, api, T.standoff, 'talk', vv(state, a, b), fx);
  if (state.rng.chance(0.6)) return 'battle'; // 睨み合いのまま、戦いになる
  say(state, api, state.rng.chance(0.5) ? T.taunt : T.ultimatum, 'talk', vv(state, a, b), fx);
  return 'talked';
}
/** 残り2陣営になった最初の夜：「最後の夜」 */
export function finalNight(state, api) {
  if (state.finalNightTold || state.phase !== 'night' || alive(state).length > 2 || state.over) return;
  state.finalNightTold = true;
  say(state, api, T.finalNight, 'climax', {}, { important: true });
}
