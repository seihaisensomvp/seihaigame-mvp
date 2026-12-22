// =============================================================
// scenes/meetWho.js — 出会った相手マスターの人となり（作者 OK 12-17）
//   「〇〇は、△△の者だと名乗った。」のすぐ後に、見た目の1文＋経歴・人となりがにじむ1文。
//   マスターのデータ（見た目・年齢・生まれ・ふだんの暮らし・役職・性格）から組み立てる。願いや秘密は使わない。
//   条件に使う状況（facts）：amateur 巻き込まれた一般人 ／ merc 傭兵 ／ elder 六十歳以上 ／ student 学生 ／ foreign 海外の生まれ ／ opers 相手の性格
//   差し込む言葉：{look} 相手の見た目 ／ {servant} 主人公の英霊
// =============================================================
export const VARS = ['look', 'servant'];

export const CARDS = [
  { id: 'mwho_amateur', priority: 30, conditions: { amateur: true }, text: ['{look}。', '魔術師の気配が、ほとんどしない。', 'ここにいること自体が、何かの間違いのように見えた。'] },
  { id: 'mwho_merc', priority: 25, conditions: { merc: true }, text: ['{look}。', '立つ位置が、いつも逃げ道を背にしている。', '戦場で身についた癖だ。'] },
  { id: 'mwho_elder', priority: 25, conditions: { elder: true }, text: ['{look}。', '皺の一本一本に、くぐってきた修羅場が刻まれている。', 'この戦争も、初めてではないのかもしれない。'] },
  { id: 'mwho_student', priority: 20, conditions: { student: true }, text: ['{look}。', '鞄の口から、教科書の角がのぞいている。', '昼間は、どこにでもいる学生なのだ。'] },
  { id: 'mwho_foreign', priority: 20, conditions: { foreign: true }, text: ['{look}。', '言葉の端に、遠い国の響きが残っている。', 'この街には、聖杯のためだけに来たのだろう。'] },
  { id: 'mwho_bold', priority: 10, conditions: { opers: '好戦' }, text: ['{look}。', '値踏みする目が、{servant}の上で止まった。', '戦う相手として、測っている。'] },
  { id: 'mwho_care', priority: 10, conditions: { opers: '慎重' }, text: ['{look}。', '笑顔のまま、間合いだけは一歩も詰めてこない。'] },
  { id: 'mwho_sly', priority: 10, conditions: { opers: '狡猾' }, text: ['{look}。', '口元は笑っている。', '目だけが、少しも笑っていなかった。'] },
  { id: 'mwho_sch', priority: 10, conditions: { opers: '研究者' }, text: ['{look}。', '挨拶もそこそこに、視線は{servant}へ向いていた。', '敵というより、珍しい標本を見る目だった。'] },
  // ---- 受け皿（標準） ----
  { id: 'mwho_std', priority: 0, conditions: {}, text: ['{look}。', '平静を装っているが、指先がかすかに強張っている。'] },
];
