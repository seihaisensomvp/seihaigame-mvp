// =============================================================
// scenes/situation.js — 時間帯の始まりの状況確認のシーンカード（作者 OK 12-16・docs/NARRATOR_DRAFT.md 第15節 段取り3）
//   その時いちばん大きな変化を1つ選び、つながった1枚で語る。朝は必ず、昼・夕・夜は変わった時だけ。
//   条件に使う状況（facts）：
//     focus       near（敵が同じ場所）／next（すぐ隣）／found（新しく居場所が分かった）／lost（見失った）／all（全員の居場所を掴んでいる）／none（何も掴んでいない）／known（いくつか掴んでいる）
//     lostW       居場所が分からない敵の数：one（一騎）／many（二騎以上）
//     personality 主人公の性格 ／ hurt 英霊の霊基が半分を切っている ／ again 「全員の居場所を掴んでいる」を前に語った
//   差し込む言葉：{who} 主人公 ／ {servant} 英霊 ／ {enemy} 相手 ／ {loc} 場所 ／ {known} 掴んでいること（句） ／ {n} 分からない騎数（漢数字）
// =============================================================
export const VARS = ['who', 'servant', 'enemy', 'loc', 'known', 'n'];

export const CARDS = [
  // ① 敵が同じ場所にいる
  { id: 'sit_near_hurt', priority: 85, conditions: { focus: 'near', hurt: true }, text: ['{enemy}の陣営が、{loc}にいる。', '{who}たちと同じ場所だ。', '{servant}の傷は、まだ癒えていない。'] },
  { id: 'sit_near_a', priority: 80, conditions: { focus: 'near' }, text: ['{enemy}の陣営が、{loc}にいる。', '{who}たちのいる、まさにその場所だ。', '向こうも、もうこちらに気づいているかもしれない。'] },
  { id: 'sit_near_b', priority: 80, conditions: { focus: 'near' }, text: ['{loc}に、{enemy}の気配がある。', '同じ土地に、二組の主従がいる。', '顔を合わせるのは、時間の問題かもしれない。'] },
  // ② すぐ隣
  { id: 'sit_next_a', priority: 60, conditions: { focus: 'next' }, text: ['{enemy}の陣営が、すぐ隣の{loc}にいる。', '{who}たちとの間にあるのは、道一本だけだ。'] },
  { id: 'sit_next_b', priority: 60, conditions: { focus: 'next' }, text: ['隣の{loc}から、{enemy}の魔力がかすかに伝わってくる。', '近い。', 'だが、まだ刃の届く距離ではない。'] },
  // ③ 新しく居場所が分かった
  { id: 'sit_found_scholar', priority: 51, conditions: { focus: 'found', personality: '研究者' }, text: ['{enemy}の陣営の居場所が分かった。', '{loc}だ。', '{who}は地図に印を一つ書き足し、残る空白を数えた。'] },
  { id: 'sit_found', priority: 50, conditions: { focus: 'found' }, text: ['{enemy}の陣営の居場所が分かった。', '{loc}だ。', '闇の中の駒が、また一つ見えた。'] },
  // ④ 見失った
  { id: 'sit_lost', priority: 45, conditions: { focus: 'lost' }, text: ['{enemy}の陣営の足取りが、途切れた。', 'さっきまで掴んでいた居場所は、もう当てにならない。'] },
  // ⑤ 全員の居場所を掴んでいる
  { id: 'sit_all_again', priority: 41, conditions: { focus: 'all', again: true }, text: ['{who}が掴んでいるのは、{known}。', '残る敵の居場所は、変わらず{who}の手の内にある。'] }, // 2回目から（作者 OK 12-16）
  { id: 'sit_all', priority: 40, conditions: { focus: 'all' }, text: ['残る敵の居場所は、すべて{who}の手の内にある。', '見えない相手に怯える時は、もう終わった。', '誰と、いつ向き合うか。', 'それを決めるのは{who}だ。'] },
  // ⑥ 何も掴んでいない
  { id: 'sit_none_careful', priority: 31, conditions: { focus: 'none', personality: '慎重' }, text: ['{who}はまだ、敵の居場所を一つも掴んでいない。', '分からないまま動くのは、危うい。', '{who}は、まず目を増やすことを考えた。'] },
  { id: 'sit_none', priority: 30, conditions: { focus: 'none' }, text: ['{who}はまだ、敵の居場所を一つも掴んでいない。', 'どこから来るのかも、分からない。', '見えない相手の気配だけが、街のあちこちに漂っている。'] },
  // ⑦ いくつか掴んでいる（受け皿）
  { id: 'sit_known_one', priority: 20, conditions: { focus: 'known', lostW: 'one' }, text: ['{who}が掴んでいるのは、{known}。', '居場所が分からないのは、あと一騎だけだ。', '盤面は、ほとんど見えている。'] },
  { id: 'sit_known_a', priority: 10, conditions: {}, text: ['{who}が掴んでいるのは、{known}。', '残る{n}騎は、まだ街の闇に紛れている。'] },
  { id: 'sit_known_b', priority: 10, conditions: { lostW: 'many' }, text: ['今、{who}に分かっているのは、{known}だけだ。', '残る{n}騎がどこに潜んでいるのかは、まだ見えない。'] },
];
