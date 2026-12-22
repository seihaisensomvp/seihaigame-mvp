// =============================================================
// scenes/svSense.js — 気配を探る（クラスごと・作者 OK 12-16・英霊の描写 段階1）
//   「{英霊}は目を閉じ、風に混じる{敵}の気配を探った。」が選ばれた時、クラスに合わせて書き分ける。
//   条件に使う状況（facts）：cls 英霊のクラス
//   差し込む言葉：{servant} 英霊 ／ {enemy} 探る相手 ／ {loc} 場所
// =============================================================
export const VARS = ['servant', 'enemy', 'loc'];
const C = (c) => ({ cls: c });

export const CARDS = [
  { id: 'sense_archer', priority: 10, conditions: C('アーチャー'), text: ['{servant}は高みに立ち、{loc}を見渡した。', 'その目が、{enemy}の気配を拾う。'] },
  { id: 'sense_assassin', priority: 10, conditions: C('アサシン'), text: ['{servant}の姿が、ふっと影に溶けた。', '戻ってきた時には、{enemy}の居場所を掴んでいた。'] },
  { id: 'sense_caster', priority: 10, conditions: C('キャスター'), text: ['{servant}が指先で小さく印を結ぶ。', '{loc}に満ちる魔力の流れから、{enemy}の気配が浮かび上がった。'] },
  { id: 'sense_rider', priority: 10, conditions: C('ライダー'), text: ['{servant}は{loc}を一巡りして戻ってきた。', '「{enemy}がいる」。', '短い報せだった。'] },
  { id: 'sense_lancer', priority: 10, conditions: C('ランサー'), text: ['{servant}は得物を立て、じっと耳を澄ませた。', '風の向こうに、{enemy}の気配がある。'] },
  { id: 'sense_saber', priority: 10, conditions: C('セイバー'), text: ['{servant}は剣の柄に手を添えたまま、目を閉じた。', '{enemy}の気配を、肌で感じ取る。'] },
  { id: 'sense_berserker', priority: 10, conditions: C('バーサーカー'), text: ['{servant}が低く唸った。', 'その目は、{enemy}のいる方角から動かない。'] },
  { id: 'sense_plain', priority: 0, conditions: {}, original: true, text: ['{servant}は目を閉じ、風に混じる{enemy}の気配を探った。'] }, // 今の文（original：文の数の決まりの外）
];
