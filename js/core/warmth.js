// =============================================================
// warmth.js — 情緒と日常（第3段階）
//   ・好きなものの種類（食べ物・品物・趣味・話題）：データの「好物.食べ物」などで書ける。書いていなければ言葉から推定
//   ・想いを告げる場面：前置き → 思い出（お出かけ・召喚の夜）→ 告白 → 返事 → 余韻
//   ・絆の節目（信頼・絆に上がった時）：これまでを振り返る場面
//   ・心温まる幕間：静かな時間帯に、食事・手当て・夜更け・天気・親族・同行者の小さな場面
// =============================================================
import { partnerKey } from './partner.js';
import { pickTemplate, render, inferToneTags, isBerserkServant } from './dialogue.js';

const S = (f) => `{{S:${f.id}}}`;

// ---------- 好きなものの種類 ----------
const KIND_RE = {
  食べ物: /酒|茶|菓子|肉|魚|果|料理|団子|甘|パン|飯|麺|スープ|焼き|煮|餅|ワイン|蜜|チーズ|野菜|米|鍋|カレー|ケーキ|チョコ|饅頭|寿司|蕎麦|うどん|ラーメン|豆|乳|卵|粥|汁|葡萄|林檎|柿|梨|桃|蜜柑|味噌|醤|塩|酢|漬物|おにぎり|弁当|たい焼き|クレープ|おでん|天ぷら|かき氷|プリン|アイス|珈琲|コーヒー|紅茶|ジュース|水菓子/,
  品物: /剣|刀|槍|弓|書物|古書|本$|花|宝石|宝|衣|着物|装飾|髪飾|指輪|首飾|鏡|笛|楽器|絵|器|硝子|香|扇|兜|鎧|馬具|地図|硯|筆|万年筆|人形|御守|手袋|帽子|靴|酒器|壺|貨幣|金貨|カメオ/,
  趣味: /散歩|読書|釣り|狩|歌|舞|踊|遊び|将棋|囲碁|賭|宴|祭|観劇|演説|旅|航海|乗馬|修行|鍛錬|昼寝|月見|花見|星を|料理を|昼寝|喧嘩|勝負|遠乗り|水浴/,
};
/** 好きなもの x の種類。英霊・人物データの favKinds（好物.食べ物 など）を優先 */
export function favKind(ch, x) {
  for (const [k, list] of Object.entries(ch?.favKinds || {})) if ((Array.isArray(list) ? list : [list]).some((v) => String(v).split(/[,、，|]/).map((y) => y.trim()).includes(x))) return k;
  for (const [k, re] of Object.entries(KIND_RE)) if (re.test(x)) return k;
  return '話題';
}
/** お出かけで「好きなものを知っている」時の一文（種類ごと） */
export function favOutingLine(ch, x, T) {
  return {
    食べ物: `${T}の好きな「${x}」を、一緒に味わった。`,
    品物: `${T}の好きな「${x}」を扱う店を、一緒に見て回った。`,
    趣味: `${T}と一緒に、「${x}」を楽しんだ。`,
    話題: `「${x}」の話になると、${T}はいつになく饒舌になった。`,
  }[favKind(ch, x)];
}
/** 好物の台詞（「〇〇じゃねえか！」など）が自然に言える種類か */
export const favSayable = (ch, x) => ['食べ物', '品物'].includes(favKind(ch, x));

// ---------- 想いを告げる ----------
const CONFESS = {
  prelude: [
    { t: '{Am}は、何度も言葉を飲み込んだ。聖杯戦争の最中に、こんなことを言うべきではないのかもしれない。それでも――' },
    { t: '夜風が、二人の間を通り抜けていった。{Am}は意を決して、{T}の名を呼んだ。' },
  ],
  memoryOuting: [
    { t: '思い出すのは、{place}で過ごした時間のこと。{memo}' },
    { t: 'いつか一緒に歩いた{place}。{memo}――あの日から、ずっと気づいていた。' },
  ],
  memorySummon: [
    { t: '思い出すのは、初めて会った夜のこと。魔法陣の光の中に立つ姿を、{Am}は今も覚えている。' },
  ],
  memoryBattle: [
    { t: '幾度も、背中を預けて戦った。倒れそうな夜も、隣には{T}がいた。' },
  ],
  words: [
    { t: '「――あなたのことが、好きだ」' },
    { t: '「この戦いが終わっても、隣にいてほしい」' },
  ],
  yes: {
    default: [{ t: '「……{1st}も、同じ気持ちだ」' }],
    武骨: [{ t: '「……{1st}は口下手だ。だから、一度しか言わん。――{1st}も、同じだ」' }],
    尊大: [{ t: '「ふん、ようやく言ったか。……待たせすぎ{end:だ}」' }],
    軽薄: [{ t: '「やっと言ってくれた。……ずるいなあ、先に言おうと思ってたのに」' }],
    丁寧: [{ t: '「……はい。{1st}も、ずっと同じ想いでした」' }],
  },
  yesNarr: [
    { t: '{T}は長い沈黙のあと、そっと手を重ねた。' },
    { t: '{T}は少しだけ目を見開いて、それから、困ったように笑った。' },
  ],
  after: [
    { t: '――二人は恋人になった。聖杯戦争の夜は、まだ続く。それでも今夜だけは、少しだけ温かかった。' },
    { t: '――二人は恋人になった。繋いだ手を、どちらも離そうとはしなかった。' },
  ],
  no: [
    { t: '{T}は困ったように目を伏せた。「……ごめん。今はまだ、答えられない」' },
    { t: '{T}は静かに首を振った。「その言葉は、この戦いが終わるまで預かっておく」' },
  ],
  noAfter: [{ t: '気まずい沈黙のあと、{Am}は笑ってごまかした。――胸の奥が、少しだけ痛かった。' }],
};
const pick = (state, list, ctx = {}) => pickTemplate(state.rng, list, ctx);
/** 想いを告げる場面。c は drama.charOf の結果、ok は成就したか */
export function confessionScene(s, f, c, key, ok, api) {
  const fx = { factions: [f.id, c.f.id] };
  const T = c.name; const v = { Am: f.master.name, T };
  const L = (list, more = {}, kind = 'affection') => { const tp = pick(s, list); if (tp) api.log(s, kind, render(tp.t, { ...v, ...more }), '', fx); };
  L(CONFESS.prelude);
  // 思い出：お出かけ（場所・食べたもの・贈り物）→ なければ召喚の夜／共に戦った夜
  const hist = s.outingLog?.[key] || [];
  const h = hist.length ? hist[Math.floor(s.rng.float() * hist.length)] : null;
  if (h) L(CONFESS.memoryOuting, { place: h.areaName || '街', memo: h.gift ? `贈った${h.gift}を、${T}は大事にしてくれていた。` : h.food ? `二人で分けた${h.food}の味を、まだ覚えている。` : '他愛のない話で、二人で笑った。' });
  else if (c.own) L(c.f.lastBattleAt != null && s.rng.chance(0.5) ? CONFESS.memoryBattle : CONFESS.memorySummon);
  L(CONFESS.words, {}, 'affection');
  if (ok) {
    L(CONFESS.yesNarr);
    const ch = c.ch; const tone = ch?.tone ? inferToneTags(ch) : [];
    const own = ch?.dialogueParts?.告白?.成就;
    const list = own?.length ? own.map((t) => ({ t })) : (CONFESS.yes[tone.find((t) => CONFESS.yes[t])] || CONFESS.yes.default);
    const tp = pick(s, list);
    if (tp) {
      const text = render(tp.t, { '1st': ch?.tone?.firstPerson || '私', end: ch?.tone?.endings ? s.rng.pick(ch.tone.endings) : 'だ' });
      api.log(s, c.kind === 'S' ? 'speech' : 'affection', `${c.kind === 'S' ? S(c.f) : T}：${text}`, '', fx);
    }
    L(CONFESS.after);
  } else {
    const own = c.ch?.dialogueParts?.告白?.保留;
    if (own?.length) api.log(s, 'affection', `${c.kind === 'S' ? S(c.f) : T}：${s.rng.pick(own)}`, '', fx); else L(CONFESS.no);
    L(CONFESS.noAfter);
  }
}

// ---------- 絆の節目 ----------
const MILESTONE = {
  信頼: [
    { t: 'ふと、{A}が{Am}の名を呼んだ。いつからだろう。その呼び方に、警戒の色が無くなったのは。' },
    { t: '並んで歩く距離が、いつの間にか近くなっていた。{Am}はそれに気づいて、少しだけ笑った。' },
  ],
  信頼Line: [{ t: '「……背中は任せる。{2nd}になら、預けられる」' }],
  絆: [
    { t: '思えば、長い夜をいくつも越えてきた。{memo}{A}は、もうただの使い魔ではない。' },
  ],
  絆Line: [{ t: '「たとえ聖杯が何を選ぼうと――{1st}は、{2nd}のサーヴァントだ」' }],
};
/** 主従の絆が「信頼」「絆」に上がった時の場面（主人公だけ・一度ずつ） */
export function bondMilestone(state, f, tier, api) {
  if (f.id !== state.playerId || !MILESTONE[tier]) return;
  // 交代人格：絆が「信頼」になった時、隠れていたもう一人が初めて姿を見せる
  const P = f.servant.persona;
  if (tier === '信頼' && P?.name && !state.personaShown) {
    state.personaShown = true;
    const intro = (Array.isArray(P.名乗り) ? P.名乗り : P.名乗り ? [P.名乗り] : []);
    const look = [].concat(P.容姿 || [])[0];
    api.log(state, 'affection', `ふとした拍子に、${S(f)}の口調が変わった。表情も、声の温度も違う。${look ? `目の前にいるのは、${look}だった。` : ''}――同じ霊基の中に、もう一人いる。`, `交代人格：${P.name}が姿を見せた`, { factions: [f.id], important: true });
    if (intro.length) api.log(state, 'speech', `${S(f)}：${state.rng.pick(intro)}`, `${P.name}の人格`, { factions: [f.id] });
  }
  state.milestones ||= {}; if (state.milestones[tier]) return; state.milestones[tier] = true;
  const fx = { factions: [f.id] };
  const hist = state.outingLog?.[`S:${f.id}`] || [];
  const memo = hist.length ? `${hist[hist.length - 1].areaName || '街'}で過ごした時間も、${f.record?.kills ? `共に勝ち抜いた${f.record.kills}つの戦いも、` : ''}みんな覚えている。` : f.record?.kills ? `共に勝ち抜いた${f.record.kills}つの戦いを、{Am}は覚えている。` : '';
  const v = { A: S(f), Am: f.master.name, memo, '1st': f.servant.tone.firstPerson, '2nd': f.servant.tone.secondPerson, end: state.rng.pick(f.servant.tone.endings) };
  const tp = pick(state, MILESTONE[tier]); if (tp) api.log(state, 'affection', render(render(tp.t, v), v), `絆の節目：${tier}`, fx);
  const own = f.servant.dialogueParts?.絆?.[tier];
  const lp = own?.length ? { t: state.rng.pick(own) } : pick(state, MILESTONE[`${tier}Line`]);
  if (lp) api.log(state, 'speech', `${S(f)}：${render(lp.t, v)}`, '', fx);
}

// ---------- 心温まる幕間 ----------
const WARM = {
  食事: [
    { t: '{Am}が作った簡単な食事を、{A}は黙って平らげた。「……悪くない」――それが最大の褒め言葉らしい。', when: { slot: ['朝', '夕'] } },
    { t: 'コンビニの袋を提げて戻ると、{A}が物珍しそうに中身を覗き込んだ。二人で分け合った夜食は、妙においしかった。', when: { slot: '夜' } },
  ],
  手当て: [
    { t: '{A}が、{Am}の腕の傷に包帯を巻いた。思いのほか丁寧な手つきだった。「無茶をするな」' },
    { t: '傷が痛んで眠れない{Am}の隣で、{A}は何も言わずに座っていた。それだけで、少し楽になった。' },
  ],
  夜更け: [
    { t: '眠れない夜。窓辺に立つ{A}の影に、{Am}は声をかけた。他愛のない話が、夜明け近くまで続いた。', when: { slot: '夜' } },
    { t: '見張りをする{A}の横で、{Am}は毛布にくるまっていた。「寝ていろ」と言われたのに、なぜか眠るのが惜しかった。', when: { slot: '夜' } },
  ],
  天気: [
    { t: '雨音が窓を叩いていた。{A}は、生前にも似た音を聞いたと、ぽつりと話した。', when: { climate: '長雨' } },
    { t: '霧の朝。{A}が淹れた――というより、淹れようとして失敗した茶を、{Am}は笑いながら飲み干した。', when: { climate: '霧' } },
    { t: '雪がちらついていた。{A}は手のひらに落ちた雪片を、不思議そうに眺めていた。', when: { climate: '豪雪' } },
    { t: '月が明るい夜だった。{A}は珍しく、昔の歌を口ずさんでいた。', when: { climate: '月夜' } },
    { t: '晴れた空の下、{A}は少しだけ目を細めた。「こういう日は、戦いを忘れそうになる」', fair: true },
  ],
  親族: [
    { t: '{K}（{rel}）から短いメッセージが届いた。「ちゃんとご飯食べてる？」――{Am}は、少しだけ泣きそうになった。' },
    { t: '{K}（{rel}）と電話で話した。何でもない近況を聞くだけで、戦いの夜が少し遠くなった。' },
    { t: '{K}（{rel}）が、{A}を「{Am}の知り合いの人」だと思い込んで、お茶に誘っていたらしい。{A}は困ったように笑っていた。' },
    { t: '{K}（{rel}）が「最近、顔色が悪いよ」と心配していた。――この戦いが終わったら、ちゃんと話そう。{Am}はそう決めた。' },
  ],
  同行者: [
    { t: '{C}が持ってきた差し入れを、三人で囲んだ。ほんのひととき、戦いのことを忘れた。' },
    { t: '{C}と{A}が、どちらが先に起きるかで言い争っていた。{Am}は苦笑しながら、二人分のお茶を淹れた。' },
    // 運命「相棒」の同行者（when: { pkey }）
    { t: '{C}が、うたた寝する{Am}の肩にそっと毛布を掛けた。{A}は気づかないふりをして、窓の外を見ていた。', when: { pkey: '恋愛' } },
    { t: '{C}と並んで、夜の台所でインスタントのスープを作った。こんな時間がずっと続けばいいのに、と{Am}は思った。', when: { pkey: '恋愛', slot: '夜' } },
    { t: '{C}（{Crel}）が、子どもの頃の{Am}の失敗談を{A}に話していた。{Am}は慌てて止めに入った。', when: { pkey: '家族' } },
    { t: '{C}（{Crel}）が、昔と同じ味付けの卵焼きを作ってくれた。{A}も一切れ、つまんでいた。', when: { pkey: '家族', slot: ['朝', '昼'] } },
    { t: '{C}が昔話を始めた。二人で無茶をしたあの頃の話に、{A}まで珍しく耳を傾けていた。', when: { pkey: '仲間' } },
    { t: '{C}が、{Am}の構えを黙って直した。昔と同じ手つきだった。', when: { pkey: '師' } },
    { t: '{C}が、{A}に稽古をせがんでいた。{A}は呆れながらも、少しだけ相手をしてやっていた。', when: { pkey: '弟子' } },
  ],
};
export const WARM_RULES = { chance: 0.22, cooldown: 3, bond: 1 };
/** 時間帯の終わり：静かだった時間帯に、心温まる小さな場面（主人公だけ） */
export function warmSlot(state, api) {
  const f = state.factions.find((x) => x.id === state.playerId);
  if (!f?.alive || !f.masterAlive || f.split || state.over) return;
  if (f.lastBattleAt === state.phaseIndex) return; // 戦った時間帯は出さない
  if ((state.warmNext ?? 0) > state.phaseIndex || !state.rng.chance(WARM_RULES.chance)) return;
  state.warmNext = state.phaseIndex + WARM_RULES.cooldown;
  const kin = (state.kin || []).filter((k) => k.fid === f.id && k.status === '平穏');
  const cats = ['食事', '夜更け', '天気'];
  if (f.mHp / f.mMaxHp < 0.7) cats.push('手当て', '手当て');
  if (kin.length) cats.push('親族', '親族');
  if (f.companion && f.companion.injured <= 0) cats.push('同行者');
  const ctx = { slot: state.slot, climate: state.map.stage?.climate };
  const P = f.companion?.data?.partner; if (P) ctx.pkey = partnerKey(P); // 運命「相棒」の同行者
  let tp = null; let cat = null;
  const mute = isBerserkServant(f.servant); // 言葉を失った英霊は、台詞のある場面を使わない
  for (let i = 0; i < 4 && !tp; i++) { cat = state.rng.pick(cats); tp = pickTemplate(state.rng, WARM[cat].filter((x) => (!x.when || Object.entries(x.when).every(([k, w]) => [].concat(w).includes(ctx[k]))) && !(mute && /「|話|声をかけ|口ずさ|笑っ|言い争/.test(x.t))), ctx); } // 言葉を失った英霊：台詞も会話もない場面だけ
  if (!tp) return;
  // 雨・霧・雪の街や夜に「晴れた空の下」と言わない。選び直しに乱数は使わない（戦いの道筋を変えない）。合う文が無ければ、語らずに済ませる
  let silent = false;
  if (tp.fair && (['霧', '長雨', '豪雪'].includes(ctx.climate) || !['朝', '昼'].includes(ctx.slot))) {
    const alt = [...WARM.天気, ...WARM.食事, ...WARM.夜更け].filter((x) => x.when && Object.entries(x.when).every(([a, w]) => [].concat(w).includes(ctx[a])) && !(mute && /「|話|声をかけ|口ずさ|笑っ|言い争/.test(x.t)) && !(/の朝。/.test(x.t) && ctx.slot !== '朝') && !(/夜だった/.test(x.t) && ctx.slot !== '夜'));
    if (alt.length) tp = alt[state.phaseIndex % alt.length]; else silent = true;
  }
  const k = cat === '親族' ? state.rng.pick(kin) : null;
  let text = render(tp.t, { A: S(f), Am: f.master.name, K: k?.name || '', rel: k?.rel || '', C: f.companion?.data?.name || '', Crel: f.companion?.data?.role || '' });
  if (f.voiceFound && f.servant.mask?.筆談) text = text.replace('他愛のない話が', '手帳を挟んだ他愛のないやりとりが').replace('と、ぽつりと話した', 'と、手帳に小さく書いた').replace('昔の歌を口ずさんでいた', '外套の中で、昔の歌の調子を指でなぞっていた').replace('困ったように笑っていた', 'フードの奥で、困ったように目を細めていた'); // 筆談の英霊
  if (!silent) api.log(state, 'interlude', '幕間 ―― ひととき', '', { factions: [f.id], keep: true });
  if (!silent) api.log(state, 'talk', text, '心温まる幕間', { factions: [f.id], flavor: true, keep: true });
  if (cat !== '親族') api.bondChange(state, f, WARM_RULES.bond, '何気ないひととき', api);
}
