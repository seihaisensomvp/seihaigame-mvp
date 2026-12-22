// =============================================================
// scenes/bridge.js — つなぎのシーンカード（作者 OK 12-16・段取り4）
//   昼・夕・夜の始まりに、前の時間帯の出来事から次の時間帯へつなぐ（朝は1日の終わりのカードがあるので出さない）。
//   条件に使う状況（facts）：event talkFriendly・talkWary・talkHostile・exchange・pact・down・repelled・weFled・draw ／ personality
//   差し込む言葉：{who} 主人公 ／ {servant} 英霊 ／ {other} 相手のマスター ／ {enemy} 相手の英霊 ／ {got} 聞いた相手
// =============================================================
export const VARS = ['who', 'servant', 'other', 'enemy', 'got'];

export const CARDS = [
  { id: 'bridge_down', priority: 10, conditions: { event: 'down' }, text: ['{enemy}を討ってから、まだ一刻。', '{servant}の呼吸は、ようやく落ち着いてきた。'] },
  { id: 'bridge_down_b', priority: 10, conditions: { event: 'down' }, text: ['{enemy}の気配が消えて、まだ一刻。', '{who}は、ようやく自分の手のひらを見下ろした。'] }, // 別の言い方（作者 OK 12-16）
  { id: 'bridge_down_c', priority: 10, conditions: { event: 'down' }, text: ['{enemy}は、もういない。', '{servant}は黙って得物を収め、{who}の隣に戻ってきた。'] },
  { id: 'bridge_repelled', priority: 10, conditions: { event: 'repelled' }, text: ['{enemy}を退けてから、まだ一刻。', '{enemy}が今どこで傷を癒やしているのか、{who}には分からない。'] },
  { id: 'bridge_wefled_bold', priority: 11, conditions: { event: 'weFled', personality: '好戦' }, text: ['{enemy}に背を向けて、まだ一刻。', '{who}は、握った拳をまだ解けずにいた。'] },
  { id: 'bridge_wefled', priority: 10, conditions: { event: 'weFled' }, text: ['{enemy}から逃れて、まだ一刻。', '{who}は、何度も背後を振り返っていた。'] },
  { id: 'bridge_draw', priority: 10, conditions: { event: 'draw' }, text: ['{enemy}と刃を交えてから、まだ一刻。', '{servant}の身体には、あの打ち合いの熱が残っている。'] },
  { id: 'bridge_draw_b', priority: 10, conditions: { event: 'draw' }, text: ['{enemy}との決着は、持ち越しになった。', '{servant}は、あの一撃の重さを確かめるように、腕を回していた。'] },
  { id: 'bridge_draw_c', priority: 10, conditions: { event: 'draw' }, text: ['刃を交えた{enemy}の動きが、まだ{who}の目に焼きついている。', '次に会う時、同じ手は通じないかもしれない。'] },
  { id: 'bridge_pact_sly', priority: 11, conditions: { event: 'pact', personality: '狡猾' }, text: ['{other}と手を組んで、まだ一刻。', 'この協定をどこまで使えるか、{who}はもう計算を始めていた。'] },
  { id: 'bridge_pact', priority: 10, conditions: { event: 'pact' }, text: ['{other}と手を組んで、まだ一刻。', '協定の約束事を、{who}はもう一度思い返していた。'] },
  { id: 'bridge_exchange', priority: 10, conditions: { event: 'exchange' }, text: ['{other}から聞いた{got}の話を、{who}は歩きながら思い返していた。', '{other}が、すべてを話したとは限らない。'] },
  { id: 'bridge_talk_hostile', priority: 10, conditions: { event: 'talkHostile' }, text: ['{other}の冷たい目が、まだ{who}の背中に残っている。', '次に会う時も、刃が抜かれずに済むとは限らない。'] },
  { id: 'bridge_talk_friendly', priority: 10, conditions: { event: 'talkFriendly' }, text: ['{other}と別れて、まだ一刻。', '交わした言葉のいくつかが、{who}の耳に残っている。', 'この戦争で、あの陣営とはどこまで歩けるのか。'] },
  { id: 'bridge_talk_wary', priority: 0, conditions: {}, text: ['{other}と別れて、まだ一刻。', 'あの陣営が何を考えているのか、{who}にはまだ読めない。'] },
];
