// =============================================================
// veteran.js — 前の聖杯戦争を生き延びたマスター（引き継ぎ）
//   ・プロローグで「これが〇度目の聖杯戦争」と、これまでの記憶を語る
//   ・前の英霊と再会：もう一度相棒として召喚される（絆が高いほど、恋人なら起きやすい：UI側で決める）
//     → 再会の場面と、最初の絆の上乗せ
//   ・前の英霊が敵として参加している時：初めて出会った時に「かつての相棒」の場面（真名は知っている）
//   持ち物・成長は parser（持ち物・成長）と equipment.initGear で反映する。お金は引き継がない。
// =============================================================
import { pickTemplate, render, inferToneTags, secondOf } from './dialogue.js';

const S = (f) => `{{S:${f.id}}}`;
export const VETERAN = { reunionBond: 12, loverBond: 10 };
const T = {
  opening: [{ t: '{Am}にとって、これが{n}度目の聖杯戦争だ。手の甲に再び浮かんだ令呪を見つめて、{Am}は小さく息を吐いた。' }],
  memories: [{ t: '――忘れられない夜が、いくつもある。' }],
  reunionNarr: [
    { t: '光が収まる。陣の中心に立つ姿に、{Am}は息を呑んだ。――見間違えるはずがない。{prev}だ。' },
    { t: '呼び声に応えた影が、ゆっくりと顔を上げる。{Am}の喉から、声にならない声が漏れた。――{prev}。' },
  ],
  reunionLine: {
    default: [{ t: '「……妙な縁もあったもの{end:だ}。また、{2nd}か」' }],
    武骨: [{ t: '「……記憶は座に置いてきたはずなのだがな。{2nd}の顔だけは、なぜか覚えている」' }],
    尊大: [{ t: '「ふん、また{1st}を呼ぶとは。……よほど{1st}が恋しかったと見える」' }],
    軽薄: [{ t: '「あれ、また会ったね。……なんでだろう、初めてって気がしないや」' }],
    丁寧: [{ t: '「――お久しぶりでございます、とお呼びすべきでしょうか。不思議と、懐かしい気がいたします」' }],
  },
  reunionLover: [{ t: '――言葉よりも先に、伸ばした手が重なった。「……待たせたな」' }],
  rumor: [{ t: 'この街のどこかに、ひどく懐かしい気配がある。{Am}は、胸のざわめきを押し殺した。' }],
  foe: [
    { t: '見覚えのある姿――{B}。かつて背中を預けた英霊が、今は敵として立っていた。{Am}の胸が、軋んだ。' },
    { t: '{B}の構えを、{Am}は知っている。誰よりも近くで見てきたのだから。――今度は、その刃がこちらを向いている。' },
  ],
};
const pick = (state, list, ctx = {}) => pickTemplate(state.rng, list, ctx);

/** 開幕：これまでの聖杯戦争の記憶と、前の英霊との再会（主人公だけ） */
export function veteranOpening(state, api) {
  const f = state.factions.find((x) => x.id === state.playerId);
  const V = f?.master?.veteran; if (!V) return;
  const fx = { factions: [f.id] };
  const v = { Am: f.master.name, n: (V.wars || 0) + 1 };
  const tp = pick(state, T.opening); if (tp) api.log(state, 'prologue', render(tp.t, v), `引き継いだマスター（${V.wars}回の聖杯戦争を生き延びた）`, fx);
  if (V.memories?.length) api.log(state, 'prologue', render(pick(state, T.memories).t, v), '', { ...fx, lines: V.memories.slice(-4) });
  const P = V.prev; if (!P?.id) return;
  if (f.servant.id === P.id && f.alive) {
    // 再会：もう一度、相棒として
    f.reunion = true;
    api.log(state, 'climax', render(pick(state, T.reunionNarr).t, { ...v, prev: S(f) }), `前の英霊（${P.name}）と再会`, { ...fx, important: true });
    const sv = f.servant; const tone = inferToneTags(sv);
    const own = sv.dialogueParts?.共通?.再会;
    const lp = own?.length ? { t: state.rng.pick(own) } : pick(state, T.reunionLine[tone.find((t) => T.reunionLine[t])] || T.reunionLine.default);
    if (lp) api.log(state, 'speech', `${S(f)}：${render(lp.t, { '1st': sv.tone.firstPerson, '2nd': secondOf(sv, state.rng), end: state.rng.pick(sv.tone.endings) })}`, '', fx);
    if (P.lover) { api.log(state, 'affection', pick(state, T.reunionLover).t, '', fx); state.lover = `S:${f.id}`; }
    api.bondChange(state, f, VETERAN.reunionBond + (P.lover ? VETERAN.loverBond : 0) + Math.round((P.bond || 0) / 10), '再会', api);
    f.selfKnown = true; // 名前は、もう知っている
    return;
  }
  const foe = state.factions.find((o) => o !== f && o.servant?.id === P.id && o.alive);
  if (foe) { state.oldPartner = foe.id; api.log(state, 'prologue', render(pick(state, T.rumor).t, v), '前の英霊が、この聖杯戦争のどこかにいる', fx); }
}
/** 戦いの始まり：前の英霊と敵として出会った（一度だけ）。真名はもう知っている */
export function veteranMeet(state, a, b, api) {
  if (!state.oldPartner || state.oldPartnerMet) return;
  const me = [a, b].find((x) => x.id === state.playerId); const foe = [a, b].find((x) => x.id === state.oldPartner);
  if (!me || !foe || !me.masterAlive) return;
  state.oldPartnerMet = true;
  api.log(state, 'climax', render(pick(state, T.foe).t, { Am: me.master.name, B: S(foe) }), 'かつての相棒（真名を知っている）', { factions: [me.id, foe.id], important: true });
  api.intelEvent(state, me, foe, 'declare', { amount: 3, inPerson: true, friendly: true, full: true });
}
