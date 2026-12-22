// =============================================================
// scenes/meetReply.js — 交流の会話：主人公の返し（作者 OK 12-17・NARRATOR_DRAFT 第17節）
//   相手の一言（meetTalk.js）のすぐ後に出す。主人公の性格 × 仲（cold＝敵視・警戒／warm＝友好・親交・盟約）。
//   条件に使う状況（facts）：personality 主人公の性格 ／ grp cold・warm
//   差し込む言葉：{who} 主人公 ／ {other} 相手のマスター
// =============================================================
export const VARS = ['who', 'other'];

const P = 20;
export const CARDS = [
  { id: 'mreply_bold_cold', priority: P, conditions: { personality: '好戦', grp: 'cold' }, text: ['{who}は一歩も引かなかった。', '「用があるなら、早く言え。こっちも暇じゃない」'] },
  { id: 'mreply_bold_warm', priority: P, conditions: { personality: '好戦', grp: 'warm' }, text: ['{who}は短く笑った。', '「話が早いのは嫌いじゃない。聞こう」'] },
  { id: 'mreply_care_cold', priority: P, conditions: { personality: '慎重', grp: 'cold' }, text: ['{who}は英霊を半歩前に出させてから、答えた。', '「聞くだけなら、聞く」'] },
  { id: 'mreply_care_warm', priority: P, conditions: { personality: '慎重', grp: 'warm' }, text: ['{who}は少し考えてから、頷いた。', '「……分かった。ただし、手短に」'] },
  { id: 'mreply_sly_cold', priority: P, conditions: { personality: '狡猾', grp: 'cold' }, text: ['{who}は肩をすくめてみせた。', '「そんな怖い顔をしなくても。今日は、話をしに来ただけだ」'] },
  { id: 'mreply_sly_warm', priority: P, conditions: { personality: '狡猾', grp: 'warm' }, text: ['{who}は愛想よく笑い返した。', '腹の内は、まだ見せない。'] },
  { id: 'mreply_sch_cold', priority: P, conditions: { personality: '研究者', grp: 'cold' }, text: ['{who}は相手の英霊の立ち姿を、じっと見ていた。', '「……答える前に、一つ聞かせてほしい」'] },
  { id: 'mreply_sch_warm', priority: P, conditions: { personality: '研究者', grp: 'warm' }, text: ['{who}は思わず身を乗り出した。', '「奇遇だな。こちらも、聞きたいことが山ほどある」'] },
  { id: 'mreply_std_warm', priority: P, conditions: { personality: '標準', grp: 'warm' }, text: ['{who}の肩から、少しだけ力が抜けた。', '「こちらこそ。話ができて、助かる」'] },
  // ---- 受け皿（標準・仲が悪い） ----
  { id: 'mreply_std_cold', priority: 0, conditions: {}, text: ['{who}は小さく息を吸ってから、まっすぐに相手を見た。', '「戦うつもりはない。……今は、まだ」'] },
];
