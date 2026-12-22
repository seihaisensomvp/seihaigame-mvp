// =============================================================
// scenes/kinFoiled.js — 縁者を守り切った時のシーンカード（作者 OK 12-16・NARRATOR_DRAFT §13）
//   守った様子＋主人公の性格での受け止め。
//   条件に使う状況（facts）：personality 主人公の性格
//   差し込む言葉：{who} 主人公 ／ {kin} 縁者 ／ {rel} 間柄 ／ {how} 守り（「〇〇が見張っていると気づき」「〇〇がそばにいると気づき」）
// =============================================================
export const VARS = ['who', 'kin', 'rel', 'how'];
const P = (p) => ({ personality: p });

export const CARDS = [
  { id: 'kin_foiled_bold', priority: 10, conditions: P('好戦'), text: ['{kin}（{rel}）を狙った者は、{how}、手を出せずに去っていった。', '{who}は、去っていく背中を追いたい気持ちを、どうにか抑えた。'] },
  { id: 'kin_foiled_careful', priority: 10, conditions: P('慎重'), text: ['{kin}（{rel}）を狙った者は、{how}、手を出せずに去っていった。', '{kin}は何も知らずに眠っている。', '{who}は、それでも夜明けまで見張りを解かなかった。'] },
  { id: 'kin_foiled_sly', priority: 10, conditions: P('狡猾'), text: ['{kin}（{rel}）を狙った者は、{how}、手を出せずに去っていった。', '誰が差し向けたのか。', '{who}は、その答えを探し始めていた。'] },
  { id: 'kin_foiled_scholar', priority: 10, conditions: P('研究者'), text: ['{kin}（{rel}）を狙った者は、{how}、手を出せずに去っていった。', '足跡と、残された魔力の跡。', '{who}は、それを一つずつ書き留めた。'] },
  { id: 'kin_foiled_plain', priority: 0, conditions: {}, text: ['{kin}（{rel}）を狙った者は、{how}、手を出せずに去っていった。', '{kin}は何も知らずに眠っている。', 'その寝顔を確かめて、{who}はようやく息をついた。'] },
];
