// =============================================================
// talkStage.js（データ） — 話し合いの段階のシーンカード（作者 OK 12-22・全文は docs/TALK_DRAFT.md）
//   差し込む言葉：{who} 主人公 ／ {other} 相手のマスター ／ {B} 相手の英霊 ／ {P} 場所 ／ {got} 情報の相手 ／ {mem} 段階2で見た様子
// =============================================================
export const VARS = ['who', 'other', 'B', 'P', 'got', 'mem'];

/** 段階2の入り（warm：友好より上） */
export const OPEN = [
  { id: 'talk2_open_cold_a', priority: 0, conditions: {}, text: ['{other}は、前と同じ間合いで足を止めた。', '違ったのは、先に口を開いたのが向こうだったことだ。'] },
  { id: 'talk2_open_cold_b', priority: 0, conditions: {}, text: ['「また来たのか」。', '{other}はそう言ったが、背は向けなかった。'] },
  { id: 'talk2_open_warm_a', priority: 10, conditions: { grp: 'warm' }, text: ['用件は、すぐに済んだ。', 'それでも{other}は、立ち去ろうとしない。'] },
  { id: 'talk2_open_warm_b', priority: 10, conditions: { grp: 'warm' }, text: ['話の切れ目に、{other}が黙った。', '言葉を探している間の、短い沈黙だった。'] },
];

/** 段階2：相手の事情（願いの組ごと） */
export const WISH = [
  { id: 'talk2_wish_right', priority: 10, conditions: { wish: '正す' }, text: ['「誰も裁かれなかったことがある。皆、もう忘れた」。', '{other}の言葉が、そこで一度途切れた。', '「覚えている者が、一人くらい残っていないと」'] },
  { id: 'talk2_wish_regain', priority: 10, conditions: { wish: '取り戻す' }, text: ['{other}の手が、上着の内側へ伸びた。', '何かを確かめるように触れて、すぐに離れる。', '「待たせている人がいる」。', 'どこで、とは言わなかった。'] },
  { id: 'talk2_wish_avenge', priority: 10, conditions: { wish: '討つ' }, text: ['「探している相手がいる」。', '{other}の声は、天気の話でもするように平らだった。', '握った拳だけが、最後までほどけなかった。'] },
  { id: 'talk2_wish_prove', priority: 10, conditions: { wish: '認めさせる' }, text: ['「名前を覚えてもらえたことが、あまりない」。', '{other}は冗談のように言った。', 'それから自分の名を、もう一度はっきりと告げた。'] },
  { id: 'talk2_wish_know', priority: 10, conditions: { wish: '知る' }, text: ['「一つだけ、どうしても解けない問いがある」。', '{other}の指が、宙に何かを書きかけて止まった。', '「答えを見た後のことは、考えていない」'] },
  { id: 'talk2_wish_home', priority: 10, conditions: { wish: '帰る' }, text: ['「これが終わったら、まず眠る。それから、湯を沸かす」。', '{other}が挙げたのは、そんなことばかりだった。', '聖杯の話は、最後まで出てこなかった。'] },
  { id: 'talk2_wish_free', priority: 10, conditions: { wish: '解き放つ' }, text: ['{other}は、片方の手首をさすっていた。', 'そこには何の跡もない。', '「自分で決めて来た場所は、ここが初めてだ」'] },
  { id: 'talk2_wish_gain', priority: 10, conditions: { wish: '手に入れる' }, text: ['「空の皿を数えたことはあるか」。', '{other}は答えを待たなかった。', '「一度でいい。数えなくて済む側に回りたい」'] },
  { id: 'talk2_wish_lay', priority: 10, conditions: { wish: '下ろす' }, text: ['「勝った後のことを聞かれると、困る」。', '{other}は、荷物を持ち直すように肩を動かした。', '手には、何も持っていなかった。'] },
  { id: 'talk2_wish_leave', priority: 10, conditions: { wish: '遺す' }, text: ['{other}は足元の石を一つ拾い、目立つ所に置き直した。', '「誰かがいたと、これで分かる」。', 'それだけのことを、ずいぶん丁寧にやった。'] },
  { id: 'talk2_wish_none', priority: 10, conditions: { wish: '無い' }, text: ['「願い？」。', '{other}は首をかしげた。', '「聞かれるたびに考えるが、まだ出てこない」。', '嘘をついている顔ではなかった。'] },
  { id: 'talk2_wish_other', priority: 0, conditions: {}, text: ['「聖杯が要る理由は、誰にでもある」。', '{other}は続きを言いかけて、傍らの英霊を見た。', '「……話しすぎたな」'] },
];

/** 段階2：主人公の受け止め（性格ごとに2つ） */
export const TAKE = [
  { id: 'talk2_take_bold_a', priority: 10, conditions: { personality: '好戦' }, text: ['「聞いても、手加減はしない」。', '{who}は、それだけは先に伝えた。'] },
  { id: 'talk2_take_bold_b', priority: 10, conditions: { personality: '好戦' }, text: ['{who}は黙って頷いた。', 'いつか戦う相手の顔を、もう一度よく見ておく。'] },
  { id: 'talk2_take_careful_a', priority: 10, conditions: { personality: '慎重' }, text: ['{who}は、聞いたことを胸の内でなぞった。', '信じるかどうかは、まだ決めない。'] },
  { id: 'talk2_take_careful_b', priority: 10, conditions: { personality: '慎重' }, text: ['{who}は問い返さなかった。', '踏み込めば、こちらも何かを差し出すことになる。'] },
  { id: 'talk2_take_sly_a', priority: 10, conditions: { personality: '狡猾' }, text: ['弱みを一つ握った。', 'そう数えてから、{who}は次の言葉を選び直した。'] },
  { id: 'talk2_take_sly_b', priority: 10, conditions: { personality: '狡猾' }, text: ['{who}は、用意していた相槌を引っ込めた。', 'ここで笑えば、続きは二度と聞けない。'] },
  { id: 'talk2_take_scholar_a', priority: 10, conditions: { personality: '研究者' }, text: ['なぜ今、それを話したのか。', '{who}には、話の中身と同じくらい、そちらが気になった。'] },
  { id: 'talk2_take_scholar_b', priority: 10, conditions: { personality: '研究者' }, text: ['{who}は何かを書き留めかけて、手を止めた。', 'これは、記録に残す話ではない。'] },
  { id: 'talk2_take_plain_a', priority: 0, conditions: {}, text: ['{who}は、すぐには返事ができなかった。', '敵の顔が、少し前とは違って見える。'] },
  { id: 'talk2_take_plain_b', priority: 0, conditions: {}, text: ['「……話してくれて、よかった」。', '{who}の口から出たのは、それだけだった。'] },
];

/** 段階3：場面の文 */
export const DECIDE = {
  title: '答えを出す時 ― {other}',
  cold: '「これで何度目だ」。{P}の真ん中で、{other}が立ち止まった。「互いの話は、もう聞いた」。残っているのは、どうするかを決めることだけだ。',
  warm: '{P}で、先に足を止めたのは{other}だった。「そろそろ、はっきりさせないか」。その声に急かす響きはない。だが、冗談で返せる声でもなかった。',
  opt: {
    ally: { label: '手を組む', desc: '約束を申し出る。受けてもらえれば、しばらく刃を向け合わない。断られることもある' },
    trade: { label: '一度きりの取り引き', desc: '互いの知っていることを交換する。こちらの手札も渡る。約束は残らない' },
    end: { label: 'ここまでにする', desc: '話し合いを終わりにする。次に会えば敵同士。先手は取れるが、もう言葉は通じない' },
  },
  // 選んだ後
  truce: '{other}は長く黙ってから、右手を下ろした。「しばらくは、そちらに刃を向けない」。{B}の構えが、わずかに緩んだ。', // 手を組む：成立（休戦）
  alliance: '{other}が手を差し出した。{who}がその手を取る。二騎の英霊は、互いから目を離さないまま、一歩ずつ下がった。', // 手を組む：成立（同盟）
  refused: '「それはできない」。{other}は目を逸らさずに言った。「だが、今日は追わない。話を聞いてくれた分だ」', // 手を組む：断られた
  traded: '{other}は、{got}について知っていることを残らず並べた。{who}も、手札を一枚切る。貸し借りは、これで無しだ。', // 取り引き：成立
  owed: '{other}は首を振った。「今は、渡せるものがない」。それから少し考えて、付け足した。「借りにしておく。忘れはしない」', // 取り引き：相手に話が無い
  ended: '「次は、話さない」。{who}がそう告げると、{other}は小さく頷いた。引き止める言葉は、どちらからも出なかった。', // ここまでにする
};

/** その後：手を組んだ相手と会う（oneFoe：すぐ隣に敵がちょうど一騎いる時だけ） */
export const ALLIED = [
  { id: 'talk_allied_a', priority: 0, conditions: {}, text: ['{P}に、{other}がいた。', '{B}は{who}を見ても、得物に手をかけない。', '短い言葉を交わし、同じ方角の闇を確かめてから別れた。'] },
  { id: 'talk_allied_b', priority: 0, conditions: { oneFoe: true }, text: ['{other}が、すれ違いざまに指を一本立てた。', 'この先に敵が一騎、という合図だ。'] },
  { id: 'talk_allied_c', priority: 0, conditions: {}, text: ['「まだ生きていたか」。', '{other}の挨拶は、それだった。', '{who}も、同じ言葉を返した。'] },
];
export const AFTER = {
  repay: '{P}で、{other}が待っていた。「借りを返す」。それだけ言って、{got}のことを話し始めた。', // 借りを返しに来た
  silent: '{other}は、もう口を開かなかった。約束どおりだ。{B}が、静かに前へ出る。', // 話を終えた相手とまた会う
  // 事情を聞いた相手の英霊が消えた時（1度）
  lostByMe: '{other}は、英霊を失った。立ち尽くす姿に、{who}は{mem}を思い出した。倒したのは、その相手だ。',
  lostByOther: '{other}の英霊が消えたと、報せが届いた。{who}の頭に浮かんだのは、{mem}だった。',
};
/** {mem} に入る言葉（願いの組ごと） */
export const MEM = {
  正す: '言葉が途切れた時の、あの横顔',
  取り戻す: '上着の内側を確かめる手',
  討つ: '最後までほどけなかった拳',
  認めさせる: 'はっきりと告げ直された名前',
  知る: '宙に書きかけて止まった指',
  帰る: '湯を沸かす、というあの話',
  解き放つ: '跡のない手首をさする仕草',
  手に入れる: '空の皿の話',
  下ろす: '見えない荷物を持ち直す肩',
  遺す: '丁寧に置き直された石',
  無い: '願いを聞かれて、首をかしげた顔',
  どれでもない: '言いかけて、のみ込まれた言葉',
};
