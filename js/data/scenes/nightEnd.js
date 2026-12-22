// =============================================================
// scenes/nightEnd.js — 1日の終わり（夜の締めくくり）のシーンカード（作者 OK 12-16・docs/NARRATOR_DRAFT.md 第15節）
//   1日の終わりに、主人公の陣営の「今日いちばん大きかった出来事」と性格から、つながった1枚を選ぶ。
//   条件に使う状況（facts）：
//     event       今日いちばん大きかった出来事：down（討った）／name（正体を掴んだ）／repelled（相手が退いた）／weFled（こちらが退いた）／draw（決着がつかなかった）／pact（手を組んだ）／none（なし）
//     personality 主人公の性格：好戦・慎重・狡猾・研究者・標準
//     lastTwo     最後の二騎になった（初めての夜だけ）／ lastThree 残り三騎になった（初めての夜だけ）
//     hurt        英霊の霊基が半分を切っている ／ rivalAlive 英霊の宿敵が生きている ／ hasWish 主人公に願いがある
//     lost        今日、自分の英霊を失った ／ alone 今、英霊がいない ／ had 失う前は英霊がいた ／ seals 令呪が残っている（作者 OK 12-22・docs/LOST_DRAFT.md）
//   差し込む言葉：{who} 主人公 ／ {servant} 英霊 ／ {enemy} 今日の相手 ／ {ally} 今日手を組んだ相手 ／ {wish} 願い
// =============================================================
export const VARS = ['who', 'servant', 'enemy', 'ally', 'wish'];
const P = (p) => ({ personality: p });

export const CARDS = [
  // ---- 節目（一番優先） ----
  { id: 'end_lasttwo_01', priority: 100, conditions: { lastTwo: true }, text: ['残る英霊は、{servant}ともう一騎だけになった。', '{who}は、手の甲の令呪に目を落とした。', 'この戦争の終わりが、もう手の届く所にある。'] },
  { id: 'end_lasttwo_02', priority: 100, conditions: { lastTwo: true, hasWish: true }, text: ['最後の二騎。', 'その一つが、{servant}だ。', '{wish}。', 'その願いに、手が届くところまで来た。'] },
  { id: 'end_lastthree_01', priority: 90, conditions: { lastThree: true }, text: ['残る英霊は三騎になった。', '{who}たちも、その一つだ。', 'ここから先、やり直せる夜は多くない。'] },

  // ---- 今日、自分の英霊を失った（作者 OK 12-22） ----
  { id: 'end_lost_bold', priority: 96, conditions: { lost: true, ...P('好戦') }, text: ['{servant}は、もういない。', '{who}は、空いた手を何度も握り直した。', '明日戦う相手のことを、いつもの癖で考えかけていた。'] },
  { id: 'end_lost_careful', priority: 96, conditions: { lost: true, ...P('慎重') }, text: ['今日、{servant}を失った。', '{who}は、朝からの道順を地図の上でたどり直した。', 'どこで曲がっていれば違ったのか、印は三つになった。'] },
  { id: 'end_lost_sly', priority: 96, conditions: { lost: true, ...P('狡猾') }, text: ['今日、{servant}を失った。', 'いちばん強い駒が、盤から消えた。', '{who}は残った手札を机に並べ、しばらく動かさなかった。'] },
  { id: 'end_lost_scholar', priority: 96, conditions: { lost: true, ...P('研究者') }, text: ['今日、{servant}を失った。', '{who}は手帳を開き、最後に聞いた言葉を一字ずつ書き留めた。', '聞きそびれたことの方が、ずっと多かった。'] },
  { id: 'end_lost_plain', priority: 95, conditions: { lost: true }, text: ['今日、{servant}を失った。', '{who}は二人分の湯を沸かしてから、それに気づいた。', '湯気が消えるまで、火の前に立っていた。'] },

  // ---- 英霊がいないまま迎える夜（作者 OK 12-22） ----
  { id: 'end_alone_fled', priority: 41, conditions: { alone: true, event: 'weFled' }, text: ['今日、{enemy}から逃げ延びた。', '間に立ってくれる英霊はいない。', '{who}は、扉の鍵を二度確かめた。'] },
  { id: 'end_alone_quiet', priority: 5, conditions: { alone: true, had: true, event: 'none' }, text: ['静かな一日だった。', '{who}は、早めに灯りを消した。', '窓辺の椅子は、{servant}が座っていた向きのままだ。'] },
  { id: 'end_alone_seals', priority: 5, conditions: { alone: true, seals: true, event: 'none' }, text: ['何も起きない一日だった。', '{who}の手の甲には、まだ令呪が残っている。', '契約の相手だけがいない。'] },
  { id: 'end_alone_noseals', priority: 5, conditions: { alone: true, seals: false, event: 'none' }, text: ['何も起きない一日だった。', '{who}は手の甲をさすった。', '令呪のあった場所は、もうただの皮膚だ。'] },

  // ---- 今日、敵を討った ----
  { id: 'end_down_bold', priority: 50, conditions: { event: 'down', hasWish: true, ...P('好戦') }, text: ['今日、{enemy}を討った。', '{who}の手には、まだ戦いの熱が残っている。', '{wish}。', 'その願いに、一歩近づいた。'] },
  { id: 'end_down_bold_b', priority: 50, conditions: { event: 'down', hasWish: true, ...P('好戦') }, text: ['今日、{enemy}を討った。', 'それでも{who}の目は、もう次の相手を探している。', '{wish}。', 'その願いに、一歩近づいた。'] }, // 別の言い方（作者 OK 12-16）
  { id: 'end_down_careful', priority: 50, conditions: { event: 'down', hasWish: true, ...P('慎重') }, text: ['今日、{enemy}を討った。', 'それでも{who}は、勝てた理由を一つずつ確かめてから床についた。', '{wish}。', 'その願いに、一歩近づいた。'] },
  { id: 'end_down_sly', priority: 50, conditions: { event: 'down', hasWish: true, ...P('狡猾') }, text: ['{enemy}が消え、盤上から駒が一つ減った。', '{who}は、明日動かす駒のことを、もう考えていた。', '{wish}。', 'その願いに、一歩近づいた。'] },
  { id: 'end_down_scholar', priority: 50, conditions: { event: 'down', hasWish: true, ...P('研究者') }, text: ['今日、{enemy}を討った。', '最期の瞬間の{enemy}の姿を、{who}は何度も思い返していた。', '{wish}。', 'その願いに、一歩近づいた。'] },
  { id: 'end_down_plain', priority: 49, conditions: { event: 'down', hasWish: true }, text: ['今日、{enemy}を討った。', '{who}は、自分の手が震えていることに、ようやく気づいた。', '{wish}。', 'その願いに、一歩近づいた。'] },
  { id: 'end_down_plain_b', priority: 49, conditions: { event: 'down', hasWish: true }, text: ['今日、{enemy}を討った。', '一騎が消えるたび、この戦争の終わりが近づいてくる。', '{wish}。', 'その願いに、一歩近づいた。'] },
  { id: 'end_down_nowish', priority: 48, conditions: { event: 'down' }, text: ['今日、{enemy}を討った。', '{who}は、自分の手が震えていることに、ようやく気づいた。'] },

  // ---- 今日、正体を掴んだ ----
  { id: 'end_name_scholar', priority: 45, conditions: { event: 'name', ...P('研究者') }, text: ['{enemy}の真名が分かった。', '{who}は眠る前に、その伝承をもう一度最初から読み直した。', '弱みは、きっとその中にある。'] },
  { id: 'end_name_plain', priority: 44, conditions: { event: 'name' }, text: ['今日、{enemy}の正体を掴んだ。', '名前が分かれば、伝承が分かる。', '伝承が分かれば、弱みも見えてくる。'] },

  // ---- 今日、相手を退けた ----
  { id: 'end_repelled_bold', priority: 40, conditions: { event: 'repelled', ...P('好戦') }, text: ['{enemy}を逃がした。', '{who}には、それが勝ちだとは思えなかった。', '次に会えば、今度こそ決着をつける。'] },
  { id: 'end_repelled_plain', priority: 39, conditions: { event: 'repelled' }, text: ['今日、{enemy}を退けた。', 'だが、討ち取れたわけではない。', '{enemy}の傷は、夜のうちにも少しずつ癒えていく。'] },

  // ---- 今日、こちらが退いた（作者 OK の性格の文を、つながった形に） ----
  { id: 'end_wefled_bold', priority: 40, conditions: { event: 'weFled', ...P('好戦') }, text: ['今日、{enemy}に背を向けた。', '生き延びたことより、背を向けた自分のほうが、{who}には許せなかった。'] },
  { id: 'end_wefled_careful', priority: 40, conditions: { alone: false, event: 'weFled', ...P('慎重') }, text: ['今日、{enemy}から退いた。', '{servant}は生きている。', '退いたのは正しかったのか、{who}は何度も考え直した。'] },
  { id: 'end_wefled_sly', priority: 40, conditions: { event: 'weFled', ...P('狡猾') }, text: ['今日、{enemy}から退いた。', '次は、正面から会わなければいい。', '{who}は、もう別の手を考えていた。'] },
  { id: 'end_wefled_scholar', priority: 40, conditions: { event: 'weFled', ...P('研究者') }, text: ['今日、{enemy}から退いた。', 'あの英霊は何者なのか。', '{who}は、記憶を何度もたどった。'] },
  { id: 'end_wefled_plain', priority: 39, conditions: { event: 'weFled' }, text: ['今日、{enemy}から退いた。', '{enemy}の影が、まだ頭から離れない。'] },

  // ---- 決着がつかなかった・手を組んだ ----
  { id: 'end_draw', priority: 35, conditions: { alone: false, event: 'draw' }, text: ['今日、{enemy}と刃を交え、決着はつかなかった。', '{servant}と打ち合ったあの英霊の動きを、{who}は寝床で思い返していた。'] },
  { id: 'end_pact', priority: 30, conditions: { event: 'pact' }, text: ['今日、{ally}と手を組んだ。', '差し出された手の温かさを、{who}はまだ覚えている。', '協定がいつまで続くかは、誰にも分からない。'] },

  // ---- 大きな出来事がなかった ----
  { id: 'end_quiet_hurt', priority: 20, conditions: { event: 'none', hurt: true, hasWish: true }, text: ['大きな動きのない一日だった。', 'それでも{servant}の霊基は、まだ癒えきっていない。', '{wish}。', 'その願いが、少し遠のいた気がした。'] },
  { id: 'end_quiet_rival', priority: 15, conditions: { event: 'none', rivalAlive: true }, text: ['静かな一日だった。', 'だが{servant}は、宿敵がまだこの街にいることを忘れていない。'] },
  { id: 'end_quiet_wish', priority: 5, conditions: { hasWish: true }, text: ['大きな動きのない一日だった。', '{wish}。', 'その願いは、まだ胸の奥で燻っている。'] },
  { id: 'end_quiet_talk', priority: 5, conditions: { alone: false }, text: ['静かな一日だった。', '{who}は{servant}と短く言葉を交わし、早めに灯りを消した。'] },
  { id: 'end_quiet_nowish', priority: 0, conditions: {}, text: ['大きな動きのない一日だった。', '{who}は、早めに灯りを消した。'] },
];
