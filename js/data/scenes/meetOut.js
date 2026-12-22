// =============================================================
// scenes/meetOut.js — 交流の結びのシーンカード（作者 OK 12-16・段取り4。情報交換の4枚は会話の入った文に書き直し＝作者 OK 12-17）
//   何を話し、何を得たか。情報交換は、実際に得た・渡した相手を書く。
//   条件に使う状況（facts）：kind tension（舌戦）・parley（牽制）・exchange（情報交換） ／ got 得た情報がある ／ gave 渡した情報がある
//   差し込む言葉：{who} 主人公 ／ {other} 相手のマスター ／ {got} 得た相手（「ランサーとキャスター」） ／ {gave} 渡した相手
// =============================================================
export const VARS = ['who', 'other', 'got', 'gave'];

export const CARDS = [
  { id: 'meetout_ex_both', priority: 30, conditions: { kind: 'exchange', got: true, gave: true }, text: ['「{got}のことなら、少しは知っている」。', '{other}がそう切り出し、{who}も手持ちの話を差し出した。', '{who}が渡したのは、{gave}のこと。', '互いの手札が、少しずつ卓に並んでいく。'] },
  { id: 'meetout_ex_got', priority: 20, conditions: { kind: 'exchange', got: true }, text: ['{other}は、{got}について知っていることを、ぽつりぽつりと語った。', '「……代わりに何か、とは言わない。今はね」。', '{who}から返せるものは、まだ多くなかった。'] },
  { id: 'meetout_ex_gave', priority: 20, conditions: { kind: 'exchange', gave: true }, text: ['「{gave}について、気づいたことがある」。', '{who}が話し始めると、{other}は黙って耳を傾けた。', '聞き終えた{other}は、少し申し訳なさそうに首を振った。', '「悪い。こっちには、まだ返せる話がない」'] },
  { id: 'meetout_ex_none', priority: 15, conditions: { kind: 'exchange' }, text: ['「何か知っているか」「そっちこそ」。', '探り合いの言葉だけが、何度か行き交った。', 'どちらにも、差し出せる手札はまだ少なかった。'] },
  { id: 'meetout_tension_a', priority: 11, conditions: { kind: 'tension' }, text: ['言葉は、ほとんど交わされなかった。', '互いに一歩も譲らないまま、{who}と{other}は背を向けた。', '今日のところは、刃は抜かれなかった。'] },
  { id: 'meetout_tension_b', priority: 11, conditions: { kind: 'tension' }, text: ['「話すことなどない」。', '{other}の答えは、それだけだった。', 'それでも、刃は抜かれなかった。'] },
  { id: 'meetout_parley_a', priority: 10, conditions: {}, text: ['当たり障りのない言葉だけが行き交った。', '互いの腹の内は読めない。', '決まったのは、今は刃を交えないことだけだ。'] },
  { id: 'meetout_parley_b', priority: 10, conditions: { kind: 'parley' }, text: ['短い会話だった。', '{other}が何を考えているのかは、最後まで分からなかった。', 'それでも、互いの顔と声は覚えた。'] },
];
