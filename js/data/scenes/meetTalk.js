// =============================================================
// scenes/meetTalk.js — 交流の会話：相手マスターの一言（作者 OK 12-17・NARRATOR_DRAFT 第17節）
//   交流の入りのすぐ後に出す。相手の性格 × 仲（cold＝敵視・警戒／warm＝友好・親交・盟約）× 初めてか、また会えたか。
//   条件に使う状況（facts）：opers 相手の性格 ／ grp cold・warm ／ again 前にも話した
//   差し込む言葉：{who} 主人公 ／ {other} 相手のマスター
// =============================================================
export const VARS = ['who', 'other'];

const P = 20;
export const CARDS = [
  // ---- 初めて会う ----
  { id: 'mtalk_bold_cold', priority: P, conditions: { opers: '好戦', grp: 'cold', again: false }, text: ['{other}は値踏みするように{who}を見た。', '「前に出てきたのは、度胸か、それとも考えなしか。どっちだ？」'] },
  { id: 'mtalk_bold_warm', priority: P, conditions: { opers: '好戦', grp: 'warm', again: false }, text: ['{other}は遠慮なく距離を詰めてきた。', '「話が早そうな顔をしてるな。回りくどいのは嫌いなんだ。何が欲しい？」'] },
  { id: 'mtalk_care_cold', priority: P, conditions: { opers: '慎重', grp: 'cold', again: false }, text: ['{other}は間合いを保ったまま、口を開いた。', '「……そこで止まって。話すなら、その距離で」'] },
  { id: 'mtalk_care_warm', priority: P, conditions: { opers: '慎重', grp: 'warm', again: false }, text: ['{other}は周りを一度見回してから、声を落とした。', '「ここで立ち話は目立つ。手短に済ませましょう」'] },
  { id: 'mtalk_sly_cold', priority: P, conditions: { opers: '狡猾', grp: 'cold', again: false }, text: ['{other}は薄く笑った。', '「おや、こんな所で。偶然……ということにしておきましょうか」'] },
  { id: 'mtalk_sly_warm', priority: P, conditions: { opers: '狡猾', grp: 'warm', again: false }, text: ['{other}はにこやかに手を広げた。', '「ちょうど、あなたと話したいと思っていたところです。損はさせませんよ」'] },
  { id: 'mtalk_sch_cold', priority: P, conditions: { opers: '研究者', grp: 'cold', again: false }, text: ['{other}の視線は、{who}ではなく、その後ろの英霊に向いていた。', '「……興味深い。その霊基、どこの時代のものだ？」'] },
  { id: 'mtalk_sch_warm', priority: P, conditions: { opers: '研究者', grp: 'warm', again: false }, text: ['{other}は手帳を開いたまま、顔を上げた。', '「ああ、ちょうどよかった。確かめたいことがあるんだ」'] },
  { id: 'mtalk_std_warm', priority: P, conditions: { opers: '標準', grp: 'warm', again: false }, text: ['{other}は少しほっとしたように息をついた。', '「話ができる相手でよかった。……正直、少し疲れていたんだ」'] },
  // ---- また会えた ----
  { id: 'mtalk_bold_cold_again', priority: P, conditions: { opers: '好戦', grp: 'cold', again: true }, text: ['{other}が鼻を鳴らした。', '「また、お前か。……いいだろう。今日は、口で相手をしてやる」'] },
  { id: 'mtalk_bold_warm_again', priority: P, conditions: { opers: '好戦', grp: 'warm', again: true }, text: ['{other}が、にやりと笑った。', '「おう、生きてたか。そうこなくちゃな」'] },
  { id: 'mtalk_care_cold_again', priority: P, conditions: { opers: '慎重', grp: 'cold', again: true }, text: ['{other}が、わずかに眉をひそめた。', '「……また、あなた。こうも会うと、偶然とは思えない」'] },
  { id: 'mtalk_care_warm_again', priority: P, conditions: { opers: '慎重', grp: 'warm', again: true }, text: ['{other}の表情が、ほんの少しだけゆるんだ。', '「無事だったのね。……少しだけ、安心した」'] },
  { id: 'mtalk_sly_cold_again', priority: P, conditions: { opers: '狡猾', grp: 'cold', again: true }, text: ['{other}が、わざとらしく目を丸くした。', '「おや、またお会いしましたね。私を追ってでもいるのですか？」'] },
  { id: 'mtalk_sly_warm_again', priority: P, conditions: { opers: '狡猾', grp: 'warm', again: true }, text: ['{other}は、楽しそうに目を細めた。', '「おや、またお会いしましたね。縁というのは、面白いものです」'] },
  { id: 'mtalk_sch_cold_again', priority: P, conditions: { opers: '研究者', grp: 'cold', again: true }, text: ['{other}は、挨拶もそこそこに切り出した。', '「前回のあなたの英霊の動き、まだ説明がつかない。……今日は、それを確かめに来た」'] },
  { id: 'mtalk_sch_warm_again', priority: P, conditions: { opers: '研究者', grp: 'warm', again: true }, text: ['{other}は、待ちかねたように身を乗り出した。', '「前に会った時から、考えていたことがある。聞いてくれるか」'] },
  { id: 'mtalk_std_cold_again', priority: P, conditions: { opers: '標準', grp: 'cold', again: true }, text: ['{other}は、両手を軽く上げてみせた。', '「また会ったな。……今日は、やり合うつもりはない」'] },
  { id: 'mtalk_std_warm_again', priority: P, conditions: { opers: '標準', grp: 'warm', again: true }, text: ['{other}が、小さく笑った。', '「また会えたな。……無事で、よかった」'] },
  // ---- 受け皿（標準・仲が悪い・初めて） ----
  { id: 'mtalk_std_cold', priority: 0, conditions: {}, text: ['{other}は硬い声で言った。', '「戦いに来たんじゃないなら、用件を聞く」'] },
];
