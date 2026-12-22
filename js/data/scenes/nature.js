// =============================================================
// scenes/nature.js — 追い詰められた時の本性（作者 OK 12-17）
//   本性の型（取り乱す・冷え切る・牙をむく・意地を張る・すがる）は、キャラシートから自動で決まり、プレイヤーには見せない。
//   出す場面（それぞれ1回の聖杯戦争で1度まで）：hurt 主人公が初めて深手（体力3割以下）／ lost 英霊を失った ／ seal 最後の令呪が残った
//   条件に使う状況（facts）：trigger hurt・lost・seal ／ core 本性の型
//   差し込む言葉：{who} 主人公 ／ {servant} 英霊
// =============================================================
export const VARS = ['who', 'servant'];

const LEAD = {
  hurt: ['{who}の脇腹から、温かいものが流れ続けている。'],
  lost: ['光の粒が、{who}の指の間をすり抜けていった。', '{servant}は、もうどこにもいない。'],
  seal: ['手の甲に残る令呪は、あと一画。'],
};
const CORE = {
  取り乱す: ['「嫌だ、嫌だ……！」。', '声が裏返った。', 'いつもの言葉づかいは、どこにも残っていなかった。'],
  冷え切る: ['恐怖は、途中から消えた。', '代わりに、ひどく冷たいものが頭の芯に座った。'],
  牙をむく: ['「……殺してやる」。', 'それは、初めて聞く声だった。'],
  意地を張る: ['膝が笑っていた。', 'それでも、口から出たのは「まだだ」の一言だった。'],
  すがる: ['気づけば、{servant}の外套の裾を握りしめていた。'],
};
const CORE_LOST = { すがる: ['気づけば、{servant}がいた場所の空気を、手探りでつかもうとしていた。'] };
const KEY = { 取り乱す: 'panic', 冷え切る: 'cold', 牙をむく: 'fang', 意地を張る: 'stub', すがる: 'cling' };

export const CARDS = [];
for (const [trigger, lead] of Object.entries(LEAD)) {
  for (const [core, body] of Object.entries(CORE)) {
    const text = [...lead, ...((trigger === 'lost' && CORE_LOST[core]) || body)];
    // 英霊を失った時の「取り乱す」は5文になる（作者 OK の文をそのまま使うため、文の数の決まりの外）
    CARDS.push({ id: `nature_${trigger}_${KEY[core]}`, priority: 10, conditions: { trigger, core }, text, ...(text.length > 4 ? { original: true } : {}) });
  }
}
// ---- 受け皿（使われないはず） ----
CARDS.push({ id: 'nature_any', priority: 0, conditions: {}, text: ['膝が笑っていた。', 'それでも、口から出たのは「まだだ」の一言だった。'] });
