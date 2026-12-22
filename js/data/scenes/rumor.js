// =============================================================
// scenes/rumor.js — 噂のシーンカード（作者 OK 12-16・段取り3）
//   主人公が加わっていない、よその陣営どうしの戦いがあった時、状況確認とは別の1枚として出す。
//   条件に使う状況（facts）：kind  np（宝具が使われた）／night（夜の戦い）／plain（ふつう）
//   差し込む言葉：{who} 主人公 ／ {rloc} 噂の場所（二か所なら「AとB」）
// =============================================================
export const VARS = ['who', 'rloc'];

export const CARDS = [
  { id: 'rumor_np', priority: 20, conditions: { kind: 'np' }, text: ['{rloc}が騒がしい。', '誰かが、宝具まで使って派手にやり合ったらしい。', 'どちらかが、手傷を負っているかもしれない。'] },
  { id: 'rumor_night', priority: 10, conditions: { kind: 'night' }, text: ['{rloc}の方角で、夜半に魔力が爆ぜたらしい。', '{who}の知らない所で、誰かが刃を交えた。', 'どちらかが、手傷を負っているかもしれない。'] },
  { id: 'rumor_plain', priority: 0, conditions: {}, text: ['{rloc}で英霊どうしがぶつかった、という噂が流れてきた。', '{who}の知らない所でも、戦いは進んでいる。', 'どちらかが、手傷を負っているかもしれない。'] },
  // 作者 OK 12-22：使い切るまで同じ文は出さない
  { id: 'rumor_np_2', priority: 20, conditions: { kind: 'np' }, text: ['{rloc}の空が、一瞬だけ昼のように光ったという。', 'あれは雷ではない。', '誰かが、切り札を一枚切った。'] },
  { id: 'rumor_np_3', priority: 20, conditions: { kind: 'np' }, text: ['{rloc}で、地面が大きく抉れているらしい。', '人の手でできる壊れ方ではない。', '宝具を抜いた英霊が、この街にいる。'] },
  { id: 'rumor_night_4', priority: 10, conditions: { kind: 'night' }, text: ['{rloc}で、夜通し鋼の音が続いたという。', '朝には、誰の姿も無かった。', '勝敗を知る者は、まだいない。'] },
  { id: 'rumor_night_5', priority: 10, conditions: { kind: 'night' }, text: ['{rloc}に、焦げたような魔力の匂いが残っているらしい。', '昨夜、そこに二騎がいた。', '{who}の行かなかった夜にも、戦いはあった。'] },
  { id: 'rumor_night_6', priority: 10, conditions: { kind: 'night' }, text: ['眠れなかった者たちが、{rloc}の物音の話をしている。', '獣だと言う者も、事故だと言う者もいた。', '{who}だけは、別の答えを思い浮かべた。'] },
  { id: 'rumor_plain_7', priority: 0, conditions: {}, text: ['{rloc}に、人が近づかなくなったという。', '理由を聞いても、皆、言葉を濁す。', '英霊の戦いを見た者がいるのかもしれない。'] },
  { id: 'rumor_plain_8', priority: 0, conditions: {}, text: ['{rloc}で、二つの影がぶつかるのを見た者がいるらしい。', '話は途中から、誰も信じなくなったという。', '{who}は、最後まで聞いた。'] },
  { id: 'rumor_plain_9', priority: 0, conditions: {}, text: ['{rloc}に、真新しい刃の跡が残っているという。', '深く、迷いのない跡だ。', '使い手は、まだ街のどこかにいる。'] },
];
/** 使い切った後の、短い一文 */
export const TIRED = [
  { id: 'rumor_tired_1', text: '{rloc}で、また英霊どうしの戦いがあったらしい。' },
  { id: 'rumor_tired_2', text: '{rloc}からも、戦いの噂が届いた。' },
];
