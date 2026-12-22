// =============================================================
// scenes/meetBreak.js — 交流の決裂のシーンカード（作者 OK 12-16・段取り4）
//   話し合いの後に戦いになる時、戦いの前の情景の代わりに出す。
//   条件に使う状況（facts）：kind tension（舌戦の後）・refused（「話し合う」を選んだが、相手が応じなかった）
//   差し込む言葉：{who} 主人公 ／ {other} 相手のマスター ／ {servant} 英霊
// =============================================================
export const VARS = ['who', 'other', 'servant'];

export const CARDS = [
  { id: 'meetbreak_refused', priority: 10, conditions: { kind: 'refused' }, text: ['{who}の申し出に、{other}は答えなかった。', '返事の代わりに、英霊が前に出る。'] },
  { id: 'meetbreak_tension', priority: 0, conditions: {}, text: ['話し合いは、そこまでだった。', '{other}の英霊が、一歩前に出る。', '{servant}も、それに応えた。'] },
];
