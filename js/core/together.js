// =============================================================
// together.js — 決断「英霊と語らう」（自分の英霊と過ごして仲良くなる）
//   話題を選んで、同じ時間を過ごす。絆が上がり、英霊のことが少しずつ分かる。
//   ・生前の話：データの「資料.来歴」から一節ずつ聞ける（真名を明かす前は、ぼかした話）
//   ・願いの話：願いを打ち明け合う（願いの相性で絆が大きく動く）
//   ・好きなもの：好物・苦手なものが分かる（お出かけで役立つ）
//   ・今日の戦い：戦った日は労い合って、絆が上がりやすい
//   ・ただ一緒にいる：何も話さず過ごす（絆が高いほど効く）
//   英霊固有の台詞は「語らい.生前／語らい.願い／語らい.好み／語らい.戦い／語らい.静か」（dialogue.語らい.〇〇）で書ける。
// =============================================================
import { registerDecision, TIME_DECISIONS } from './decisions.js';
import { bondTier, wishCompat } from './bond.js';
import { pickTemplate, render, inferToneTags, secondOf, wishSpeech, freshLine } from './dialogue.js';

TIME_DECISIONS.add('英霊と語らう');
const S = (f) => `{{S:${f.id}}}`;
const T = {
  bond: { 生前: 4, 願い: 3, 好み: 3, 戦い: 3, 静か: 2 },
  quietByTier: { 破綻: 0, 反目: 0, 冷淡: 1, 協調: 2, 信頼: 4, 絆: 6 },
  battleBonus: 3, // 今日戦っていれば
  cooldown: 2,    // 次に語らえるまでの時間帯
};
const TOPICS = [
  ['生前', '生前の話を聞く', '英霊の生きた時代や伝承の話を、一節ずつ聞ける（真名を明かす前は、ぼかした話になる）'],
  ['願い', '願いについて話す', '聖杯に託す願いを打ち明け合う（願いの相性で、絆が大きく上がることも、下がることもある）'],
  ['好み', '好きなものを聞く', '好物・苦手なものが分かる（お出かけで役立つ）'],
  ['戦い', '今日の戦いを振り返る', '戦いを振り返って労い合う（今日戦っていれば、絆が上がりやすい）'],
  ['静か', 'ただ一緒にいる', '何も話さず、同じ時間を過ごす（絆が高いほど効く）'],
];
// 汎用の台詞（英霊固有の台詞が無い時）
const LINES = {
  生前: [
    { t: '「昔の話か。……面白いものではないが、聞きたいなら話そう」' },
    { t: '「{1st}の生きた頃は、もっと空が広かった」', when: { tone: '武骨' } },
    { t: '「ふむ、{1st}の武勇伝を聞きたいと？ 良い心がけ{end:だ}」', when: { tone: '尊大' } },
    { t: '「いいよ、少しだけね。退屈だったら言って」', when: { tone: '軽薄' } },
    { t: '「わたくしの昔話など、お耳汚しかもしれませんが」', when: { tone: '丁寧' } },
  ],
  生前Hidden: [
    { t: '「……名を明かせぬ以上、詳しくは話せん。だが、遠い昔、多くの者と共に戦ったことだけは言える」' },
    { t: '「今はまだ、名に繋がる話はできない。……すまないな」' },
  ],
  好み: [
    { t: '「{fav}……か。笑うなよ。あれには目がない」' },
    { t: '「強いて言えば、{fav}{end:だ}。……覚えておいて損はないぞ」' },
  ],
  好みNone: [{ t: '「好きなもの？ ……考えたこともなかった」' }],
  苦手: [{ t: '「{hate}だけは、どうも苦手{end:だ}」' }],
  戦い: [
    { t: '「今日の{2nd}の判断は悪くなかった。……次も頼む」' },
    { t: '「よく持ちこたえた。{1st}も、少しは{2nd}を見直した」' },
  ],
  戦いNone: [{ t: '「今日は静かだった。……こういう日も、悪くない」' }],
  静か: [
    { t: '{A}は何も言わず、{Am}の隣に座っていた。言葉はなくても、不思議と居心地は悪くなかった。' },
    { t: '並んで夜の街を眺めた。{A}の横顔は、ほんの少しだけ穏やかに見えた。' },
    { t: '{Am}がうたた寝している間、{A}はずっと見張っていてくれたらしい。' },
  ],
};

const foughtRecently = (s, f) => f.lastBattleAt != null && s.phaseIndex - f.lastBattleAt <= 3;
const loreSentences = (sv) => {
  const parts = String(sv.lore?.来歴 || '').split(/[｜]/).flatMap((x) => x.split(/(?<=。)/)).map((x) => x.trim()).filter(Boolean);
  const out = []; let buf = '';
  for (const p of parts) { buf += p; if (buf.length >= 24) { out.push(buf); buf = ''; } } // 短い一文（「ガイウス・マリウス。」など）は次とつなげる
  if (buf) { if (out.length) out[out.length - 1] += buf; else out.push(buf); }
  return out;
};

registerDecision({
  key: '英霊と語らう', cat: '親愛',
  desc: '自分の英霊と、話題を選んで同じ時間を過ごす。絆が上がり、英霊のことが少しずつ分かる（時間を使う）',
  cond: (s, f) => {
    if (!f.masterAlive || f.retired) return { ok: false, hidden: true };
    if (!f.alive) return { ok: false, reason: '英霊がいない' };
    if (f.split) return { ok: false, reason: '英霊と別行動中' };
    if (s.phaseIndex < (f.talkReady || 0)) return { ok: false, reason: '少し間を置こう' };
    return { ok: true };
  },
  choose: (s, f) => TOPICS.map(([key, label, desc]) => {
    let note = '';
    if (key === '生前') { const all = loreSentences(f.servant); const n = (f.loreHeard || []).length; note = f.selfKnown === false ? '（真名を明かす前）' : all.length ? `（聞いた話 ${Math.min(n, all.length)}/${all.length}）` : ''; }
    if (key === '好み') { const k = (s.likes?.[`S:${f.id}`]?.fav || []).length + (f.know?.fav?.length || 0); note = k ? '（もう少し知っている）' : ''; }
    if (key === '戦い' && foughtRecently(s, f)) note = '（さっき戦った）';
    return { key, label: `${label}${note}`, desc };
  }),
  run: (s, f, api, key) => togetherTalk(s, f, key, api),
});

export function togetherTalk(s, f, key, api) {
  const { rng } = s; const sv = f.servant;
  const tone = inferToneTags(sv); const tier = bondTier(f.bond);
  const vars = { A: S(f), Am: f.master.name, '1st': sv.tone.firstPerson, '2nd': secondOf(sv, rng), end: rng.pick(sv.tone.endings) };
  const fx = { factions: [f.id] };
  const own = sv.dialogueParts?.語らい?.[key];
  const say = (list, more = {}) => {
    const ownT = own?.length ? freshLine(s, `${f.id}:${sv.id}`, own, rng, { always: !list?.length }) : null; // 最近言った台詞は避ける
    const tp = ownT ? { t: ownT } : pickTemplate(rng, list, { tone, bond: tier });
    if (!tp) return;
    const text = render(tp.t, { ...vars, ...more });
    api.log(s, text.startsWith('「') ? 'talk' : 'narr', text.startsWith('「') ? `${S(f)}：${text}` : text, '', { ...fx, speaker: 'servant' });
  };
  f.talkReady = s.phaseIndex + T.cooldown;
  api.log(s, 'interlude', `語らい ―― ${TOPICS.find((t) => t[0] === key)?.[1] || key}`, '', fx);
  let delta = T.bond[key] || 2; let why = '一緒に過ごした';

  if (key === '生前') {
    if (f.selfKnown === false) { say(LINES.生前Hidden); delta = 2; }
    else {
      say(LINES.生前);
      const all = loreSentences(sv); f.loreHeard ||= [];
      const next = all.find((x) => !f.loreHeard.includes(x));
      if (next) {
        f.loreHeard.push(next);
        api.log(s, 'pref', `${S(f)}の昔語り`, '聞いた話は「記録」に残ります', { ...fx, lines: [next] });
      } else if (all.length) api.log(s, 'narr', `${S(f)}は、もう話せることは話し尽くした、と笑った。`, '', fx);
      why = '生前の話を聞いた';
    }
  } else if (key === '願い') {
    const w = wishSpeech(sv, rng);
    api.log(s, 'talk', `${f.master.name}：「${f.master.wish ? `わたしの願いは――${f.master.wish}。あなたは？` : '聖杯を手に入れたら、何を願う？'}」`, '', { ...fx, speaker: 'master' });
    if (f.selfKnown === false) say([{ t: '「……それは、名を明かす時に話そう」' }]);
    else if (w.full) api.log(s, 'talk', `${S(f)}：${w.full}`, '', { ...fx, speaker: 'servant' });
    else say([{ t: '「{1st}の願いは、{wish}。……それだけ{end:だ}」' }], { wish: w.phrase });
    if (f.selfKnown !== false) {
      f.wishKnown = true;
      const wc = wishCompat(f.master.wishTags, sv.wishTags);
      delta += { synergy: 4, conflict: -5 }[wc.kind] || 0;
      why = wc.kind === 'conflict' ? '願いがぶつかった' : '願いを打ち明け合った';
      api.log(s, 'narr', wc.kind === 'conflict' ? '沈黙が落ちた。聖杯は、二つの願いを同時には叶えない。' : wc.kind === 'neutral' ? `${f.master.name}は英霊の願いを、静かに胸にしまった。` : '目指す場所は違っても、向かう方角は同じだ。', '', fx);
    }
  } else if (key === '好み') {
    const lk = ((s.likes ||= {})[`S:${f.id}`] ||= { fav: [], hate: [] });
    f.know ||= { fav: [], hate: [], hobby: [], affil: false };
    const real = (x) => x && !/^(不明|なし|無し|特になし|特にない|[？?]+)$/.test(String(x).trim()); // 「不明」などは好みではない
    const fav = (sv.favorites || []).filter(real).find((x) => !lk.fav.includes(x));
    if (fav) { lk.fav.push(fav); if (!f.know.fav.includes(fav)) f.know.fav.push(fav); say(LINES.好み, { fav }); api.log(s, 'pref', `《判明》${S(f)}の好物：${fav}`, 'お出かけで一緒に楽しめる', fx); why = '好きなものを教えてくれた'; }
    else {
      const hate = (sv.hates || []).filter(real).find((x) => !lk.hate.includes(x));
      if (hate) { lk.hate.push(hate); f.know.hate.push(hate); say(LINES.苦手, { hate }); api.log(s, 'pref', `《判明》${S(f)}の苦手なもの：${hate}`, '', fx); }
      else say(LINES.好みNone);
    }
  } else if (key === '戦い') {
    const fought = foughtRecently(s, f);
    if (fought) { say(LINES.戦い); delta += T.battleBonus; why = '戦いを労い合った'; } else { say(LINES.戦いNone); delta = 1; }
  } else {
    say(LINES.静か);
    delta = T.quietByTier[tier] ?? 2; why = '何も言わず、同じ時間を過ごした';
  }
  if (delta) api.bondChange(s, f, delta, why, api);
}
