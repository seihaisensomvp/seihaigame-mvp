// =============================================================
// scenes/svStance.js — 遭遇の構え（英霊の姿を描く・作者 OK 12-16・英霊の描写 段階1）
//   戦いの汎用の台詞の代わりに出す。主人公の英霊は最初の戦いだけ、相手の英霊は主人公の陣営と初めて戦う時だけ。
//   英霊固有の台詞がある時は、固有の台詞を優先する（このカードは出ない）。
//   差し込む言葉：{servant} 英霊 ／ {look} 見た目の最初の一文 ／ {enemy} 向き合う相手の英霊 ／ {loc} 場所
// =============================================================
export const VARS = ['servant', 'look', 'enemy', 'loc'];

export const CARDS = [
  { id: 'stance_a', priority: 0, conditions: {}, text: ['{look}。', '{servant}は、ゆっくりと{enemy}に向き直った。'] },
  { id: 'stance_b', priority: 0, conditions: {}, text: ['{servant}が一歩前に出る。', '{look}。', 'その姿だけで、{loc}の空気が張り詰めた。'] },
  { id: 'stance_c', priority: 0, conditions: {}, text: ['{look}。', '{servant}の目が、{enemy}だけを捉えている。'] },
];
