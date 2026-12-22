// =============================================================
// dialogue.js — テンプレート抽選・口調変換・因縁/掛け合い解決
// 実行時にLLMは呼ばない。用意した文章パーツを条件で重み付き抽選するだけ。
// =============================================================
import { GENERIC_DIALOGUE, GENERIC_GESTURE, LOCATION_FLAVOR, LEYLINE_FLAVOR } from '../data/templates.js';
import { ANTAGONIST_TAG_PAIRS, LINES } from '../data/rules.js';

// ---------- テンプレート抽選 ----------
/** 条件が合うか。合わなければ -1、合えば一致した条件の数 */
function matchScore(when = {}, ctx = {}) {
  let score = 0;
  for (const [k, v] of Object.entries(when)) {
    const want = Array.isArray(v) ? v : [v];
    const have = ctx[k] === undefined ? [] : Array.isArray(ctx[k]) ? ctx[k] : [ctx[k]];
    if (!want.some((x) => have.includes(x))) return -1;
    score++;
  }
  return score;
}

/** 条件に合うテンプレートを重み付き抽選（条件が細かく一致するほど選ばれやすい） */
export function pickTemplate(rng, list, ctx = {}) {
  const cands = (list || []).map((x) => (typeof x === 'string' ? { t: x } : x))
    .map((x) => ({ x, s: matchScore(x.when, ctx) })).filter((c) => c.s >= 0);
  const hit = rng.weighted(cands, (c) => (c.x.w ?? 1) * (1 + c.s * 2));
  return hit ? hit.x : null;
}

/** 差し込み記号を置換 */
export function render(text, vars = {}) {
  return String(text)
    .replace(/\{end:([^}]*)\}/g, (_, def, off, str) => {
      const end = vars.end !== undefined ? vars.end : def;
      // 語尾が「！」などで、すぐ後にも「！」「？」が続く時は重ねない（「だ！！」→「だ！」、「！！」→「！」）
      const next = str[off + _.length] || '';
      if (/^[！？!?…]+$/.test(end) && /[ぁ-ゖ]/.test(next)) return def; // 「そう{end:だ}な」の語尾が「！」なら「そうだな」に
      if (/[ぁ-ゖ]/.test(next) && end !== def) return /^です/.test(end) ? 'です' : /^じゃ/.test(end) ? 'じゃ' : /^である/.test(end) ? 'である' : def; // 後ろに「な」「よ」が続く時は、語尾の芯だけ（「ですよな」「だなな」にしない）
      // 2026-12-04：語尾が「！」だけ・「ます」・助詞だけ（のう・ぞ など）の英霊でも、名詞のあとが崩れないように（「駄目！」→「駄目だ！」、「駄目ます」→「駄目です」）
      let e = end;
      if (def && /^[！？!?…]+$/.test(e)) e = def + e;
      else if (/^ます/.test(e)) e = e.replace(/^ます/, 'です');
      else if (def && /^のう/.test(e)) e = (def === 'だ' ? 'じゃ' : def) + e;
      else if (def && /^(ぞ|ね|よ|な|わ)[！？!?]*$/.test(e)) e = def + e;
      return /^[！？!?]/.test(next) ? e.replace(/[！？!?]+$/, '') : e;
    })
    .replace(/\{mend:([^}]*)\}/g, (_, def) => (vars.mend !== undefined ? vars.mend : def))
    .replace(/\{([A-Za-z0-9_.]+)\}/g, (m, key) => (vars[key] !== undefined ? vars[key] : m))
    .replace(/([！？!?…♪])。/g, '$1') // 語尾が「！」などの時、続く「。」を落とす
    .replace(/([！？!?])、/g, '$1　'); // 「無駄！、那須与一」→「無駄！　那須与一」
}

// ---------- 口調 ----------
const TONE_KEYWORDS = {
  武骨: ['武骨', '実直', '寡黙', '武人', '古風'],
  尊大: ['尊大', '傲慢', '王', '高慢', '不遜'],
  軽薄: ['軽薄', '飄々', '陽気', 'おどけ', '気さく'],
  丁寧: ['丁寧', '慇懃', '敬語', '礼儀'],
  狂気: ['狂化', '狂気', '言語不能', '咆哮'],
};
/** 口調メモ・語尾・特性から口調タグを推定 */
export function inferToneTags(s) {
  const src = [...(s.tone.styleTags || []), ...(s.traits || [])].join(' ');
  const tags = Object.entries(TONE_KEYWORDS).filter(([, kws]) => kws.some((k) => src.includes(k))).map(([t]) => t);
  if (s.tone.endings.some((e) => /です|ます/.test(e)) && !tags.includes('丁寧')) tags.push('丁寧');
  return tags;
}

// ---------- 関係タイプ（因縁）の解決 ----------
/**
 * a から見た b との関係。優先順:
 *  1. a の因縁設定  2. b の因縁設定（相手側）  3. 出典タグの対立  4. 出典タグの一致  5. 初対面
 */
export function resolveRelation(a, b) {
  const r = relationCore(a, b); r.foe = b.id; return r; // foe：相手ごとの台詞を選ぶため
}
function relationCore(a, b) {
  if (a.bonds[b.id]) return { type: a.bonds[b.id].type, note: a.bonds[b.id].note, source: '因縁設定' };
  if (b.bonds[a.id]) return { type: b.bonds[a.id].type, note: b.bonds[a.id].note, source: '相手側の因縁' };
  const at = new Set([...a.originTags, ...a.traits]);
  const bt = new Set([...b.originTags, ...b.traits]);
  for (const [x, y] of ANTAGONIST_TAG_PAIRS) {
    if ((at.has(x) && bt.has(y)) || (at.has(y) && bt.has(x))) return { type: '宿敵', note: `${x}×${y}`, source: '出典タグの対立' };
  }
  const common = a.originTags.filter((t) => bt.has(t));
  if (common.length >= 2) return { type: '同郷', note: common.join('・'), source: '出典タグの一致' };
  return { type: '初対面', note: '', source: '既定' };
}

// ---------- 固有の台詞を繰り返さない ----------
/**
 * 固有の台詞の一覧から、最近言っていないものを選ぶ。
 * state.said[key][台詞] ＝ 言った時の phaseIndex。LINES.repeatAfter フェイズより前に言った台詞は、また言える。
 * まだ一度も言っていない台詞を先に使う。最近ぜんぶ言っていたら null（呼ぶ側が汎用の台詞に回す）。
 * opt.always：null の代わりに、いちばん前に言った台詞を返す（汎用の台詞が無い場面）。
 * 乱数は、選ぶ時に1回だけ引く。
 */
export function freshLine(state, key, list, rng, opt = {}) {
  if (!state || !list?.length) return list?.length ? rng.pick(list) : null;
  const said = ((state.said ||= {})[key] ||= {});
  const now = state.phaseIndex ?? 0;
  const items = list.map(String);
  const ok = items.filter((t) => said[t] == null || now - said[t] >= LINES.repeatAfter);
  let t;
  if (ok.length) { const unsaid = ok.filter((x) => said[x] == null); t = rng.pick(unsaid.length ? unsaid : ok); }
  else if (opt.always) t = [...items].sort((a, b) => said[a] - said[b])[0];
  else return null;
  said[t] = now;
  return t;
}

// ---------- 台詞 ----------
/**
 * サーヴァントの台詞を1つ作る。
 * 優先順: 固有(関係タイプ別) → 固有(共通) → 汎用(口調タグで絞り込み)
 */
export function speak(rng, s, situation, ctx = {}, vars = {}, mem = null) { // mem：{ state, key }（固有の台詞を繰り返さない）
  const tone = inferToneTags(s);
  const dp = s.dialogueParts || {};
  const foe = toFoeSituation(situation) ? s.tone.foe : null; // 敵に向けた場面で、敵への話し方が決まっていれば
  const vv = {
    '1st': s.tone.firstPerson, '2nd': foe?.secondPerson || secondOf(s, rng),
    end: rng.pick(foe?.endings || s.tone.endings), ...vars,
  };
  // 関係ごとの固有台詞（dialogue.宿敵.遭遇 など）は、因縁設定で結ばれた相手にだけ使う。
  // タグから推定した「宿敵」（朝廷×反逆者など）の相手に、別の宿敵の名前を呼んでしまわないように
  const relOk = !ctx.relSrc || /因縁/.test(ctx.relSrc);
  const tryList = [
    [relOk && ctx.foeId ? dp.相手?.[ctx.foeId]?.[situation] : null, '固有:相手ごと'], // dialogue.相手.<ID>.遭遇（義兄弟が二人いる時など）
    [relOk ? dp[ctx.rel]?.[situation] : null, `固有:${ctx.rel}`],
    [dp['共通']?.[situation], '固有:共通'],
    [Array.isArray(dp[situation]) ? dp[situation] : null, '固有'],
  ];
  const MASTER_WORDS = /マスター|采配|主よ|主殿|我が主|ご主人/;
  for (let [list, src] of tryList) {
    if (list && ctx.noMaster) list = list.filter((x) => !MASTER_WORDS.test(typeof x === 'string' ? x : x?.t || '')); // 主のいない・その場にいない時は、マスターに呼びかける固有の台詞を使わない
    if (list && list.length) return { text: render(mem ? freshLine(mem.state, mem.key, list, rng, { always: true }) : rng.pick(list), vv), source: src, ...(toFoeSituation(situation) ? { foe: true } : {}) };
  }
  // 汎用の台詞：言葉を話さない英霊（狂気）は、狂気向けの台詞だけ。合うものが無い・汎用台詞を使わない設定なら、仕草に逃がす
  const mute = tone.includes('狂気');
  const gen = (GENERIC_DIALOGUE[situation] || []).filter((x) => (!mute || [].concat(x.when?.tone || []).includes('狂気')) && !(ctx.noMaster && MASTER_WORDS.test(x.t))); // 主を失った英霊は、いないマスターに呼びかけない
  const tpl = s.genericLines === false ? null : pickTemplate(rng, gen, { ...ctx, tone });
  if (tpl) {
    let text = render(tpl.t, vv);
    if (foe?.secondPerson) text = text.replace(/お前(?!たち|ら)/g, foe.secondPerson); // 汎用の台詞の「お前」を、敵への呼び方に
    return { text, source: `汎用(${tone.join('/') || '標準'})`, ...(toFoeSituation(situation) ? { foe: true } : {}) };
  }
  return gestureOf(rng, s, situation, { ...ctx, tone }, vv);
}
/** 敵に向けて話す場面（それ以外の「勝利」「真名開示」「再契約」は、マスターに向けて話す） */
const TO_MASTER_SITUATIONS = new Set(['勝利', '真名開示', '再契約']);
export const toFoeSituation = (situation) => !TO_MASTER_SITUATIONS.has(situation);

/**
 * 台詞の代わりの仕草（P2）。優先順：英霊の「仕草.<状況>」→「仕草.共通」→ 汎用の仕草（状況別）→ 汎用の仕草（共通）。
 * 返り値の text は「{who}は…」の形（呼ぶ側で名前に置き換える）。gesture: true が付く
 */
export function gestureOf(rng, s, situation, ctx = {}, vars = {}) {
  const own = s.gestures || {};
  const mine = own[situation]?.length ? own[situation] : own['共通']?.length ? own['共通'] : null;
  if (mine) { const t = rng.pick(mine).replace(/([^。！？!?…」])$/, '$1。'); return { text: render(/\{who\}/.test(t) ? t : `{who}は${t.replace(/^は/, '')}`, vars), source: '固有:仕草', gesture: true }; }
  const tpl = pickTemplate(rng, GENERIC_GESTURE[situation], ctx) || pickTemplate(rng, GENERIC_GESTURE['共通'], ctx);
  return tpl ? { text: render(tpl.t, vars), source: '汎用:仕草', gesture: true } : null;
}

/** サーヴァント固有の状況ログ（logs.勝利 など）があれば使う */
export function servantLog(rng, s, key, vars) {
  const list = s.logs?.[key];
  return list && list.length ? render(rng.pick(list), vars) : null;
}

/** エリアの状況描写 */
export function describeArea(rng, area) {
  const parts = [];
  if (area.descriptions?.length) parts.push(rng.pick(area.descriptions));
  else {
    const tag = rng.pick(area.tags.filter((t) => LOCATION_FLAVOR[t]));
    if (tag) parts.push(rng.pick(LOCATION_FLAVOR[tag]));
  }
  if (LEYLINE_FLAVOR[area.leyline]) parts.push(rng.pick(LEYLINE_FLAVOR[area.leyline]));
  return parts.join('');
}

/** 二人称（複数書かれていれば、どれか1つ） */
export function secondOf(sv, rng) {
  const list = sv?.tone?.secondPersons;
  return list && list.length > 1 && rng ? rng.pick(list) : sv?.tone?.secondPerson;
}

// ---------- 言葉を失った英霊（狂化） ----------
// 狂気の口調の英霊が、ふつうの言葉でしゃべる台詞（助言・会話・回想など）は、
// 「唸り声から、そう言っている気がした」という書き方に変える。
// 「■」を含む台詞や、ひらがなの無い台詞（「…………」など）は、そのまま唸り声として残す。
const MUTE_FRAMES = [
  (s, q) => `${s}が低く唸った。――${q}。そう言っている気がした。`,
  (s, q) => `${s}は喉の奥で唸り声を上げた。……${q}と、言いたいのかもしれない。`,
  (s, q) => `${s}の唸り声に、ふと${q}という言葉が重なって聞こえた気がした。`,
];
const hashOf = (t) => [...t].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7) >>> 0;
const speaks = (q) => !/■/.test(q) && /[ぁ-ゖ]{2,}/.test(q);
/** text の中の「{{S:Fx}}：「…」」を、狂化した英霊なら書き換える。isMute(fid) が true の英霊だけ */
export function muteSpeech(text, isMute) {
  if (!text || !text.includes('}}：「')) return text;
  return String(text).replace(/(\{\{S:(F\d+)\}\})：(「(?:[^「」]|「[^「」]*」)*」)/g, (m, s, fid, q) => (isMute(fid) && speaks(q) ? MUTE_FRAMES[hashOf(q) % MUTE_FRAMES.length](s, q) : m));
}
/** 筆談：言葉を出せないが理性のある英霊の台詞は、手帳に書いて見せる形に（唸り声の台詞はそのまま） */
const WRITE_FRAMES = [
  (s, q) => `${s}は手帳を開き、丁寧な文字で書きつけた。――『${q.slice(1, -1)}』`,
  (s, q) => `${s}はペンを走らせ、こちらに手帳を向けた。『${q.slice(1, -1)}』`,
  (s, q) => `${s}は少し考えてから、手帳にこう書いた。『${q.slice(1, -1)}』`,
];
const writesWords = (q) => !/■/.test(q) && /[あいうえおか-ぢつ-もやゆよ-ろわをん]{2,}/.test(q); // うめき声（「ゥ……っぁ」など小さな字だけ）は書かない
export function writeSpeech(text, isWriter) {
  if (!text || !text.includes('}}：「')) return text;
  return String(text).replace(/(\{\{S:(F\d+)\}\})：(「(?:[^「」]|「[^「」]*」)*」)/g, (m, s, fid, q) => (isWriter(fid) && writesWords(q) ? WRITE_FRAMES[hashOf(q) % WRITE_FRAMES.length](s, q) : m));
}
// ---------- 丁寧な口調の英霊：汎用の台詞の荒い語尾を直す ----------
// 汎用の台詞には「〜だ」「〜しれん」「お前」のような荒い言い方が多い。口調が「丁寧」の英霊が話す時だけ、
// 文の終わりと呼びかけを、です・ます調に寄せる（固有の台詞はデータを尊重してそのまま）。
const POLITE_WORDS = [
  [/お前たち|お前ら/g, 'あなたたち'], [/お前|貴様|てめえ/g, 'あなた'],
  [/てやりたかった/g, 'てあげたかった'], [/よかろう/g, 'よいでしょう'], [/ありがとう(?!ござ)/g, 'ありがとうございます'], [/言えん/g, '言えません'], [/できん/g, 'できません'], [/させん/g, 'させません'], [/許さん/g, '許しません'], [/してやる/g, 'してさしあげます'], [/相手をしてさしあげます/g, 'お相手します'], [/見せてもらおう/g, '見せていただきます'],
  [/かもしれん/g, 'かもしれません'], [/分からん/g, '分かりません'], [/知らん/g, '知りません'], [/要らん/g, '要りません'], [/構わん/g, '構いません'], [/ならん/g, 'なりません'],
  [/じゃないか/g, 'ではありませんか'], [/ではないか/g, 'ではありませんか'],
];
const POLITE_ENDS = [
  [/する$/, 'します'], [/ていろ$/, 'ていてください'], [/てくれ$/, 'てください'], // 先に（「匂いがする」→「すります」にしない）
  [/だったか$/, 'だったのですね'], [/ないか$/, 'ませんか'],
  [/ったな$/, 'ったのですね'], [/([いきしちにひみりぎじびえけせてねへめれ])たな$/, '$1ましたね'], [/のだな$/, 'のですね'],
  [/([わかさたなまらがばうくすつぬふむゆるおこそとのほもよろごぞどぼ])る$/, '$1ります'], [/([いきしちにみりえけせてねめれべげじびぜで])る$/, '$1ます'],
  [/([くすつぬむぐぶ])$/, (m, c) => `${'くすつぬむぐぶ'.split('').reduce((o, k, i) => (k === c ? 'きしちにみぎび'[i] : o), '')}ます`],
  [/するな$/, 'しないでください'], [/出るな$/, '出ないでください'], [/休め$/, '休んでください'], [/避けろ$/, '避けてください'], [/来い$/, '来てください'], [/使え$/, '使ってください'],
  [/退け$/, '退いてください'], [/下がれ$/, '下がってください'], [/逃げろ$/, '逃げてください'], [/待て$/, '待ってください'], [/見ろ$/, '見てください'], [/気をつけろ$/, '気をつけてください'],
  [/任せろ$/, '任せてください'], [/決めろ$/, '決めてください'], [/命じろ$/, '命じてください'], [/寝ろ$/, '寝てください'], [/押さえろ$/, '押さえてください'], [/しろ$/, 'してください'], [/探れ$/, '探ってください'],
  [/できる$/, 'できます'], [/している$/, 'しています'], [/いる$/, 'います'], [/ある$/, 'あります'], [/なる$/, 'なります'], [/する$/, 'します'],
  [/([えけげせぜてでねへべめれし一-龥])た$/, '$1ました'],
  [/([うくすつぬむぐぶ])ぞ$/, (m, c) => `${'うくすつぬむぐぶ'.split('').reduce((o, k, i) => (k === c ? 'いきしちにみぎび'[i] : o), '')}ますよ`],
  [/だったか$/, 'だったのですね'], [/だったな$/, 'でしたね'], [/だった$/, 'でした'],
  [/らしいな$/, 'らしいですね'], [/らしい$/, 'らしいです'], [/みたいだな$/, 'みたいですね'],
  [/だろうな$/, 'でしょうね'], [/だろう$/, 'でしょう'], [/だろ$/, 'でしょう'],
  [/だな$/, 'ですね'], [/だぞ$/, 'ですよ'], [/だぜ$/, 'ですよ'], [/だよ$/, 'ですよ'], [/だね$/, 'ですね'], [/のだ$/, 'のです'], [/んだ$/, 'んです'], [/だ$/, 'です'],
  [/ではない$/, 'ではありません'], [/じゃない$/, 'ではありません'], [/しかない$/, 'しかありません'], [/くない$/, 'くありません'], [/がない$/, 'がありません'], [/はない$/, 'はありません'], [/もない$/, 'もありません'],
  [/([えけげせぜてでねへべめれ])ない$/, '$1ません'],
  [/([かさたなまらがばわ])ない$/, (m, c) => `${'かさたなまらがばわ'.split('').reduce((o, k, i) => (k === c ? 'きしちにみりぎびい'[i] : o), '')}ません`],
  [/([^ぁ-ゖ])よう$/, '$1ましょう'], [/([めべけせてねれえげぜでへ])よう$/, '$1ましょう'],
  [/([おこそとのほもろごぼ])う$/, (m, c) => `${'おこそとのほもろごぼ'.split('').reduce((o, k, i) => (k === c ? 'いきしちにひみりぎび'[i] : o), '')}ましょう`],
  [/とはな$/, 'とは'], [/ものだな$/, 'ものですね'],
  [/たかった$/, 'たかったです'], [/いいな$/, 'いいですね'], [/ないか$/, 'ませんか'], [/ぞ$/, 'よ'], [/ぜ$/, 'よ'],
];
export function politeLine(q, sv) {
  let t = q;
  for (const [re, to] of POLITE_WORDS) t = t.replace(re, to);
  t = t.replace(/\{2nd\}/g, sv?.tone?.secondPerson || 'あなた').replace(/(^|[^一-龥])俺(?!たち)/g, `$1${sv?.tone?.firstPerson || 'わたし'}`);
  // 文ごとに、終わりを直す（「。」「！」「？」「…」「――」の前、または最後）
  return t.replace(/([^。！？!?…―」』\s]+?)([。！？!?…―]+|$)/g, (m, body, punc) => {
    if (/ありがとう(ございます)?$|(^|[、。！？…―「\s])(そう|こう|どう|もう|ああ|うむ|ふむ|むう|うん|ううむ)$/.test(body)) return m; // 「ありがとう」「そう」「うむ」などは動詞ではない（「うむ」→「うみます」にしない）
    if (/ぬ$/.test(body) && !/死ぬ$/.test(body)) return m; // 古風な打ち消し（「交えぬ」「分からぬ」）は、そのまま
    if (/(だったか|ないか)$/.test(body)) { for (const [re, to] of POLITE_ENDS) if (re.test(body)) return body.replace(re, to) + punc; }
    if (/(です|ます|ません|ました|でした|でしょう|ましょう|ください|ね|よ|わ|か)$/.test(body) && !/(だよ|だね|だわ|ぞよ)$/.test(body)) return m;
    for (const [re, to] of POLITE_ENDS) if (re.test(body)) return body.replace(re, to) + punc;
    return m;
  });
}
/** text の中の「{{S:Fx}}：「…」」を、丁寧な口調の英霊なら直す */
export function politeSpeech(text, svOfPolite) {
  if (!text || !text.includes('{{S:')) return text;
  // 地の文の中の台詞（「{{S:F1}}は小さく頷いた。「――よかろう…」」）も、その英霊の口調で
  text = String(text).replace(/(\{\{S:(F\d+)\}\})(は|が)([^「」{}]{0,40})「((?:[^「」]|「[^「」]*」)*)」/g, (m, s, fid, p, mid, q) => { const sv = svOfPolite(fid); return sv ? `${s}${p}${mid}「${politeLine(q, sv)}」` : m; });
  if (!text.includes('}}：「')) return text;
  return String(text).replace(/(\{\{S:(F\d+)\}\})：「((?:[^「」]|「[^「」]*」)*)」/g, (m, s, fid, q) => { const sv = svOfPolite(fid); return sv ? `${s}：「${politeLine(q, sv)}」` : m; });
}
// ---------- マスターへの話し方が決まっている英霊（「二人称.マスター」「語尾.マスター」） ----------
// 汎用の台詞はマスターを「お前」「貴様」と呼ぶものが多い。マスターに話す台詞（敵に向けた台詞でないもの）だけ、
// 呼び方をマスターへの二人称に。マスターへの語尾が丁寧（です・ます・ございます）なら、文の終わりも丁寧に寄せる
const servesPolitely = (sv) => (sv?.tone?.endings || []).some((e) => /です|ます|ござい/.test(e));
export function masterLine(q, sv) {
  const you = sv.tone.secondPerson || 'あなた';
  let t = q;
  if (servesPolitely(sv)) t = politeLine(t, { ...sv, tone: { ...sv.tone, secondPerson: you } }).replace(/あなた(?![様方])/g, you);
  return t.replace(/お前(?!たち|ら)|貴様|てめえ/g, you);
}
export function masterSpeech(text, svOfMasterVoice) {
  if (!text || !text.includes('{{S:')) return text;
  text = String(text).replace(/(\{\{S:(F\d+)\}\})(は|が)([^「」{}]{0,40})「((?:[^「」]|「[^「」]*」)*)」/g, (m, s, fid, p, mid, q) => { const sv = svOfMasterVoice(fid); return sv ? `${s}${p}${mid}「${masterLine(q, sv)}」` : m; });
  if (!text.includes('}}：「')) return text;
  return text.replace(/(\{\{S:(F\d+)\}\})：「((?:[^「」]|「[^「」]*」)*)」/g, (m, s, fid, q) => { const sv = svOfMasterVoice(fid); return sv ? `${s}：「${masterLine(q, sv)}」` : m; });
}
export const isMasterVoiceServant = (sv) => !!sv?.tone?.toMaster;
export const isPoliteServant = (sv) => !!sv && inferToneTags(sv).includes('丁寧') && !inferToneTags(sv).some((t) => ['狂気', '尊大', '武骨', '軽薄'].includes(t));
export const isBerserkServant = (sv) => !!sv && inferToneTags(sv).includes('狂気') && !/話せる|しゃべれる/.test(String(sv.speech || ''));

// ---------- 英霊が口にする願い ----------
// 鯖鱒wikiの【聖杯への願い】は、解説文や長い文章のことが多い。台詞にそのまま入れると不自然なので、
//   ① 願いの台詞（データ「願いの台詞」）→ ② 召喚時の問いかけ「願いは」への答え → ③ 願いの最初の一文（短く）
//   → ④ 解説のような文なら願いタグ（「復讐」など）  の順に使う。
// full：そのまま台詞として使える一文（あれば）／ phrase：「{1st}の願いは、{wish}。」に入れる短い言葉
const COMMENTARY = /と思う|かも|タイプ|ぶっちゃけ|だろう[。、]|らしい|のではないか|と考えられ|である。.*である。/;
export function wishSpeech(sv, rng) {
  const strip = (t) => String(t || '').trim().replace(/^「|」$/g, '');
  const pickFrom = (list) => (list?.length ? (rng ? rng.pick(list) : list[0]) : '');
  const oneQuote = (t) => /^「[^「」]*」$/.test(String(t).trim()); // 地の文が混ざった答え（「■■」――…）は使わない
  const full = pickFrom(sv.wishLines) || pickFrom((sv.contractTalk?.願いは?.lines || []).filter(oneQuote));
  const raw = String(sv.wish || '').trim();
  const tags = (sv.wishTags || []).filter(Boolean);
  let phrase = '';
  if (raw && !COMMENTARY.test(raw)) {
    const first = raw.split(/(?<=[。！？!?])/)[0].replace(/[。]$/, '').trim();
    if (first.length <= 40) phrase = first;
  }
  if (!phrase) phrase = tags.length ? tags.slice(0, 2).join('と、') : (raw ? '……言葉にするのは難しい' : '……特にない');
  return { full: full ? `「${strip(full)}」` : '', phrase };
}

// ---------- 容姿などの文から、真名の手がかりを外す ----------
// 「（管仲）」のような、真名や交代人格の名前を含むかっこ書きは取り除く。かっこの外に名前があれば伏せ字にする。
/** 性別のことば（「女性」「男性」。それ以外・未設定は空）。2026-12-05 感想「キャラクターの性別が分かりづらかった」から、初対面の文・陣営ページに添える */
export const genderWord = (g) => (/女/.test(g || '') ? '女性' : /男/.test(g || '') ? '男性' : '');
/** 「（女性・17歳）」のような添え書き。中身が無ければ空 */
export function whoNote(g, age) {
  const parts = [genderWord(g), /^\d+$/.test(String(age ?? '').trim()) ? `${String(age).trim()}歳` : ''].filter(Boolean);
  return parts.length ? `（${parts.join('・')}）` : '';
}
export function safeLook(sv, text = sv?.appearance) {
  let t = String(text || '');
  const names = [sv?.name, sv?.persona?.name, ...[].concat(sv?.persona?.先 || [])].filter(Boolean).map(String); // 真名・交代人格の名前（先の人格も）
  t = t.replace(/[（(]([^）)]{1,16})[）)]/g, (m, x) => (names.some((n) => n.includes(x.trim()) || x.includes(n)) ? '' : m));
  for (const n of names) for (const tok of n.split(/[・=＝\s　]/).filter((x) => x.length >= 2)) t = t.split(tok).join('……');
  return t.trim();
}

// ---------- 来歴から、物語に使える文を選ぶ（夢 drama.js・お出かけの昔話 world.js） ----------
//   メタ的な文（EXTRA・ランク・スキル…）、資料の見出し（出典：・地域：）、読み仮名つきの解説（管仲（かんちゅう））、
//   真名を含む文（「管仲夷吾」の「管仲」のような、名前の頭の2〜3文字も見る）、カギカッコの閉じていない文、文の途中の切れ端は使わない
const LORE_META = /ＥＸＴＲＡ|EXTRA|緑茶|舞弥|ランク|スキル|宝具|サーヴァント|英霊化|クラス|マスター|ステータス|参考|コンセプト|出典[:：]|地域[:：]|時代[:：]|（[ぁ-ゖー・]+）/;
export function nameTokens(name) {
  return String(name || '').split(/[（）()・=＝\s　]/).filter((x) => x.length >= 2)
    .flatMap((x) => [x, x.slice(0, 3), ...(/^[\u4e00-\u9fff]{2}/.test(x) ? [x.slice(0, 2)] : [])]);
}
export function loreSentences(sv, min = 12, max = 110) {
  const toks = nameTokens(sv?.name);
  return String(sv?.lore?.来歴 || '').replace(/\*{3}/g, '').split(/(?<=[。！？])|｜/).map((x) => x.replace(/^｜+/, '').trim())
    .filter((x) => !LORE_META.test(x) && x.length >= min && x.length <= max && !toks.some((t) => x.includes(t))
      && (x.match(/「/g) || []).length === (x.match(/」/g) || []).length && !/^[――、。」』]/.test(x));
}

