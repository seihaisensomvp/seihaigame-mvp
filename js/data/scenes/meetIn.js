// =============================================================
// scenes/meetIn.js — 交流の入りのシーンカード（作者 OK 12-16・NARRATOR_DRAFT 第15節 段取り4）
//   主人公が加わる交流の始まり。初めて会うか・また会えたか × 関係（敵視・警戒・友好・親交）× 性格。
//   条件に使う状況（facts）：again 前にも話した ／ tier hostile（敵視）・wary（警戒）・friendly（友好）・close（親交・盟約） ／ personality
//   差し込む言葉：{who} 主人公 ／ {other} 相手のマスター ／ {servant} 英霊 ／ {loc} 場所
// =============================================================
export const VARS = ['who', 'other', 'servant', 'loc'];

export const CARDS = [
  // ---- また会えた ----
  { id: 'meetin_again_close', priority: 21, conditions: { again: true, tier: 'close' }, text: ['{loc}で、{other}の姿を見つけた。', '{who}が手を挙げるより先に、向こうが笑って手を振った。'] },
  { id: 'meetin_again_close_b', priority: 21, conditions: { again: true, tier: 'close' }, text: ['{loc}で、{other}と行き合った。', '挨拶は短い。', 'それで足りる間柄になっていた。'] }, // 別の言い方（作者 OK 12-16）
  { id: 'meetin_again_close_c', priority: 21, conditions: { again: true, tier: 'close' }, text: ['{loc}に、見慣れた顔があった。', '{other}は{who}を見つけると、肩の力を抜いた。'] },
  { id: 'meetin_again_friendly', priority: 20, conditions: { again: true, tier: ['friendly', 'close'] }, text: ['{loc}で、{other}とまた会えた。', 'この戦争の中で、顔を見て少し安堵できる相手は多くない。', '{who}は、自分から歩み寄った。'] },
  { id: 'meetin_again_wary', priority: 20, conditions: { again: true, tier: 'wary' }, text: ['{loc}で、{other}と再び顔を合わせた。', '前よりは、互いの間合いが分かっている。', 'それでも、気を許せる相手ではない。'] },
  { id: 'meetin_again_hostile', priority: 20, conditions: { again: true, tier: 'hostile' }, text: ['{loc}で、また{other}と鉢合わせた。', '前に会った時の棘は、まだ抜けていない。'] },
  // ---- 初めて会う ----
  { id: 'meetin_first_hostile', priority: 15, conditions: { tier: 'hostile' }, text: ['{loc}で、{who}は{other}と向き合った。', '初めて言葉を交わす相手だ。', 'だが、その目には最初から敵意しかない。'] },
  { id: 'meetin_first_friendly', priority: 15, conditions: { tier: ['friendly', 'close'] }, text: ['{loc}で、{who}は初めて{other}と向き合った。', '敵意は、少なくとも表には見えない。', 'それでも{servant}は、{who}の前から退こうとしなかった。'] },
  { id: 'meetin_first_bold', priority: 12, conditions: { personality: '好戦' }, text: ['{loc}で、{who}は初めて{other}と向き合った。', '言葉より先に手が出そうになるのを、{who}は抑えた。', 'まずは、話を聞く。'] },
  { id: 'meetin_first_careful', priority: 12, conditions: { personality: '慎重' }, text: ['{loc}で、{who}は初めて{other}と向き合った。', '{who}は、相手の英霊の立ち位置と、退く道を先に確かめた。', '話すのは、それからだ。'] },
  { id: 'meetin_first_sly', priority: 12, conditions: { personality: '狡猾' }, text: ['{loc}で、{who}は初めて{other}と向き合った。', '{who}は笑みを作った。', '相手が何を欲しがっているのか、まずはそれを探る。'] },
  { id: 'meetin_first_scholar', priority: 12, conditions: { personality: '研究者' }, text: ['{loc}で、{who}は初めて{other}と向き合った。', '{who}の目は、{other}より先に、その傍らの英霊へ向いていた。'] },
  { id: 'meetin_first_wary', priority: 10, conditions: {}, text: ['{loc}で、{who}は初めて{other}と向き合った。', '互いの英霊は、主の半歩前から動かない。', '一言を誤れば、ここは戦場になりかねない。'] },
];
