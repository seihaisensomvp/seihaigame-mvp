// =============================================================
// scenes/deduce.js — 推理のシーンカード（作者 OK 12-16・NARRATOR_DRAFT §13）
//   主人公の推理が進んだ時、集めた手がかりそのもので語る（ほかの陣営の推理は見えないので、今のまま）。
//   条件に使う状況（facts）：stage mid（判明度が中に届いた）・high（あと一歩：80%） ／ two 手がかりが二つ以上 ／ personality
//   差し込む言葉：{who} 主人公 ／ {enemy} 相手の英霊 ／ {c1}{c2}{c3} 手がかり（新しいものから）
//   あと一歩のカードは、手がかりが三つ以上ある時だけ使う（足りない時は今の文）
// =============================================================
export const VARS = ['who', 'enemy', 'c1', 'c2', 'c3'];

export const CARDS = [
  { id: 'ded_high', priority: 20, conditions: { stage: 'high' }, text: ['{c1}。', '{c2}。', '{c3}。', '候補は、もう数えるほどしかない。'] },
  { id: 'ded_mid_scholar', priority: 12, conditions: { stage: 'mid', two: true, personality: '研究者' }, text: ['{c1}。', '{c2}。', '{who}は、二つの手がかりに合う伝承を、記憶の中から探し始めた。'] },
  { id: 'ded_mid_a', priority: 10, conditions: { stage: 'mid', two: true }, text: ['{c1}。', 'そして、{c2}。', '二つの手がかりを並べた時、{enemy}の輪郭が、少しだけ見えた。'] },
  { id: 'ded_mid_b', priority: 10, conditions: { stage: 'mid', two: true }, text: ['{who}は、これまでに見たものを並べてみた。', '{c1}。', '{c2}。', '{enemy}は、もうただの影ではない。'] },
  { id: 'ded_one', priority: 0, conditions: {}, text: ['{c1}。', 'その手がかりが、{enemy}の輪郭を、少しだけ浮かび上がらせた。'] },
];
