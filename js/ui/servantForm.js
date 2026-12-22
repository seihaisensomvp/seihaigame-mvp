// =============================================================
// servantForm.js — ≡ メニューの「検証」「サーヴァントデータ作成」
//   鯖鱒wikiのテンプレートを貼り付け → 読み取り → 足りない項目を埋める
//   → タグは候補から選べる・台詞の見え方をその場で確かめられる
//   → 「このサーヴァントで遊ぶ」でそのブラウザの中だけで試せる／テキストをコピー・保存して開発者に渡す
// =============================================================
import { parseWiki, checkServant, buildServantText } from '../core/wikiImport.js';
import { askConfirm } from './dialog.js';
import { parseSettings, normRank, splitSkill } from '../core/parser.js';
import { openSheet } from './statusSheet.js';
import { speak, secondOf, muteSpeech, isBerserkServant, inferToneTags } from '../core/dialogue.js';
import { RNG } from '../core/rng.js';
import { DEX_TAG_NOTES } from '../data/dexTags.js';
import { WISH, STRATEGY } from '../data/rules.js';
import { SAMPLE_SERVANTS, SAMPLE_JSON } from '../data/sampleData.js';
import { SLOTS } from '../core/svUnique.js';
const SCENE_EX = {
  構え: '坂上田村麻呂は太刀の柄に手を置き、まず相手の目を見た。「名乗られよ。名も知らぬ者と刃を交えるのは、性に合わぬ」',
  勝った後: '討った相手に、坂上田村麻呂は短く手を合わせた。降った者を許した将は、討った者も弔う。',
  退いた後: '坂上田村麻呂は、退く道を最後まで殿で守った。拠点に着くと、ようやく鎧の紐を緩め、「生きて戻れば、次がある」とだけ言った。',
  夜: '坂上田村麻呂は縁側で、月を肴に盃を傾けていた。{主人公}が隣に座ると、黙って盃をもう一つ差し出した。',
  宝具の前: '坂上田村麻呂の背後に、三振りの剣の気配が立ち上がる。「主よ、命じられよ。この剣は、守るために抜く」',
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KEY = 'seihai-svform-v1';
const PARAMS = ['筋力', '耐久', '敏捷', '魔力', '幸運', '宝具'];

// 選ぶ項目（必須の土台）
const SELECTS = [
  ['class', 'クラス', ['', 'セイバー', 'ランサー', 'アーチャー', 'ライダー', 'キャスター', 'バーサーカー', 'アサシン', 'ルーラー', 'アヴェンジャー', 'シールダー', 'ムーンキャンサー', 'アルターエゴ', 'フォーリナー', 'プリテンダー'], '戦い方と得意な決断が決まります'],
  ['alignment', '属性', ['', '秩序・善', '秩序・中庸', '秩序・悪', '中立・善', '中立・中庸', '中立・悪', '混沌・善', '混沌・中庸', '混沌・悪', '混沌・狂'], '主従の相性に使います'],
  ['gender', '性別', ['', '男', '女', '不明'], '台詞や恋愛の判定に使います'],
  ['fame', '知名度', ['', '高', '中', '低', '極'], '高いほど見た目や得物から正体がばれやすい'],
  ['disciple', '師事', ['', '歓迎', '普通', '厳しい', '拒否'], 'マスターの弟子入りを受け入れるか'],
  ['formation', '隊列', ['', '英霊前衛', 'マスター前衛'], '戦闘でどちらが前に出たがるか'],
  ['debut', '登場歴', ['', '未出', '既出'], '鯖鱒wikiの創作体系で登場したことがあるか（既出／未出）'],
];
// 書く項目（wikiから入るもの＋ゲーム用に足すもの）
const TEXTS = [
  ['#', '基本'],
  ['name', '真名', 'wikiの【真名】から入ります'],
  ['author', 'クレジット（作者名）', 'ゲーム内で「データ提供：〇〇さん」と表示する名前（ハンドルネーム可）。空なら表示しません'],
  ['origin', '出典', '「日本・平安時代」のように 地域・時代'],
  ['#', 'タグ（下の候補を押すと入ります。★は資料の文章に出てくる言葉）'],
  ['tagsAll', 'タグ（まとめて）', '迷ったら、思いつくタグをここに「,」区切りでまとめて書いてOK。開発者が下の欄に振り分けます'],
  ['dexTags', '図鑑タグ', '図鑑での分類。ひと目で特徴がわかる言葉（ゲームの判定には使いません）'],
  ['tags', '出典タグ', '地域・時代・身分など。同じタグが2つ以上あると「同郷」になります'],
  ['affilTags', '所属タグ', '属していた国・組織・一族など'],
  ['traits', '特性タグ', '英霊の性質。「狂化」は言葉を失う（台詞が唸り声の表現になる）、「燃費悪」は魔力を多く使う'],
  ['wishTags', '願いタグ', '主従の願いの相性に使います（同じ願いは相性◎、ぶつかる願いは相性×）'],
  ['#', '口調（下の「台詞の見え方」で、その場で確かめられます）'],
  ['firstPerson', '一人称', '例：我・私・拙僧'],
  ['secondPerson', '二人称', '例：貴殿・お前・マスター。「お前|貴様」のように複数書くと、台詞ごとにどれかが使われます'],
  ['endings', '語尾', '名詞のあとに付く形を「|」区切りで。下の「語尾の見本」を押すと入ります'],
  ['tone', '口調', '下の候補から選ぶと、汎用の台詞の雰囲気が変わります'],
  ['#', '人物'],
  ['appearance', '容姿', '見た目のひとこと。遭遇時の描写に使います'],
  ['wish', '聖杯への願い', 'wikiの【聖杯への願い】から入ります'],
  ['wishLine', '願いの台詞', '願いを聞かれた時の答え（例：「願い？ ……もう一度、仲間と酒を飲むことよ」）。【聖杯への願い】が長い・解説文の時は、ここに書くと自然になります'],
  ['likes', '好物', '「,」区切り'],
  ['hates', '嫌いなもの', '「,」区切り'],
  ['#', '推理（真名を見破るまで）'],
  ['alias', '仮称', '正体がわかる前の呼び方。例：山の老行者'],
  ['epithet', '呼び名', 'クラス名は書かない短い言葉。ゲームが後ろに「の＋クラス」を付けて呼びます。例：「山伏」と書く →「山伏のキャスター」（「山伏のキャスター」と書くと「山伏のキャスターのキャスター」になってしまいます）'],
  ['difficulty', '推理難度', '35〜100。高いほど看破しにくい（空なら自動）'],
  ['decoys', '誤認候補', '間違えやすい別の英霊を「|」区切りで'],
  ['clue1', '手がかり（序盤）', '会ってすぐ気づけること。複数あるときは「|」か「,」で区切る（1つずつ別の手がかりになります）'],
  ['clue2', '手がかり（中盤）', '戦えばわかること'],
  ['clue3', '手がかり（終盤）', 'ほぼ答えになる決め手'],
  ['#', '台詞（書いた所は汎用の台詞の代わりに使われます。空なら汎用の台詞。「|」で複数）'],
  ['summonLine', '召喚台詞', '召喚された瞬間の第一声'],
  ['line_遭遇', '戦いの始まり', '敵と向き合った時'],
  ['line_攻撃', '攻撃', '攻撃する時のかけ声'],
  ['line_宝具', '宝具', '真名解放の時。{np} と書くと宝具の名前になります'],
  ['line_劣勢', '追い詰められた時', '霊基が少なくなった時'],
  ['line_勝利', '勝利', '敵を倒した時'],
  ['line_脱落', '脱落', '倒れる時の最期のひとこと'],
  ['line_看破された', '真名を見破られた時', '正体を言い当てられた時'],
  ['date_初回', 'デート台詞（初回）', '初めて一緒に出かけた時のひとこと'],
  ['date_再訪', 'デート台詞（同じ場所にまた来た）', '{loc}＝場所、{prev}＝前回食べたもの などが使えます'],
  ['date_節目', 'デート台詞（3・5・8回目など）', '{n}＝回数'],
  ['date_別れ際', 'デート台詞（別れ際）', '帰り際のひとこと'],
  ['#', 'この英霊だけの場面（なくてもOK。書いた場面では、汎用の文の代わりにこの文が出ます。問いかけに答えるつもりで、2〜4文で。「台詞」を入れてもよい。{主人公}＝マスターの名前、{場所}＝今いる場所。「|」で区切ると、順番に使います）'],
  ...Object.values(SLOTS).map(({ key, ask }) => [`scene_${key}`, key, `${ask}（例は坂上田村麻呂：${SCENE_EX[key]}）`]),
  ['#', '固有の仕組み：決まった書き方で、すぐ効くもの（なくてもOK。文章で書きたい仕組みは、この下の「独自の仕組みの希望」へ）'],
  ['forte', '得意技能', 'マスターの技能を手伝える技能（2〜4つ）。空欄なら英霊のスキルから自動で決まる'],
  ['slayer', '特攻', '特定の相手に強くなる。「ローマ=1.3」＝出典やタグに「ローマ」を含む相手への攻撃×1.3（倍率を省くと×1.2）。「生身の人間=1.5」はマスターに強い。<b>「タグ=倍率」の形だけ</b>を書いてください（「乱戦に強い」のような文章は、下の「独自の仕組みの希望」へ）'],
  ['awaken', '覚醒するスキル・宝具の名前', '霊基が尽きた時に一度だけ踏みとどまり、大幅に強くなって宝具をもう一度放つ。その戦いの後に消滅する（例：可能性の光）'],
  ['awakenLine', '覚醒の台詞', '踏みとどまった瞬間のひとこと'],
  ['fadeLine', '消滅の台詞', '覚醒の後、消えていく時のひとこと'],
  ['strategy', '戦略タイプ', '向いている戦い方（最大2つ）。下の候補から選ぶ。その戦い方に合う方針をとると少し強くなり、AIもその方針を選びやすい。空ならクラスとスキルから推し量ります'],
  ['adviceTag', '陣地を進言する地形', '召喚した場所（またはその隣）がこの地形なら、陣地を構えるよう進言する（例：森／水辺／高所／神社）'],
  ['adviceLine', '進言の台詞', '進言する時のひとこと'],
];
const FIELDS = TEXTS.filter(([k]) => k !== '#');

// ---------- タグの候補（今いる英霊のデータと、ゲームの決まりから集める） ----------
const TONE_HELP = [
  ['武骨', '硬く短い台詞（実直・寡黙・武人・古風も同じ系統）'], ['実直', '武骨の系統'], ['古風', '武骨の系統'],
  ['尊大', '上から目線の台詞（傲慢・王・不遜も同じ系統）'], ['王', '尊大の系統'],
  ['軽薄', '軽い・おどけた台詞（陽気・気さく・飄々も同じ系統）'], ['陽気', '軽薄の系統'], ['気さく', '軽薄の系統'],
  ['丁寧', '敬語の台詞（語尾が「です・ます」でも自動でこの系統）'],
  ['狂化', '言葉を失う。普通の言葉の台詞は「唸り声から、そう言っている気がした」の表現になる'],
  ['ヤンキー', '雰囲気のメモ（台詞の選び方には使いません）'], ['ツンデレ', '雰囲気のメモ（台詞の選び方には使いません）'], ['不器用', '雰囲気のメモ（台詞の選び方には使いません）'],
];
const TRAIT_HELP = { 狂化: '言葉を失う（台詞が唸り声の表現に）', 燃費悪: '魔力を多く使う', 魔性: '人ならざるもの', 神性: '神の血を引く' };
let VOCAB = null;
function vocab() {
  if (VOCAB) return VOCAB;
  const all = [...parseSettings(SAMPLE_SERVANTS, 'servant').servants, ...parseSettings(SAMPLE_JSON).servants];
  const uni = (f) => [...new Set(all.flatMap(f).filter(Boolean))];
  const wishAll = [...new Set([...WISH.synergy.pairs.flat(), ...WISH.conflict.pairs.flat(), ...WISH.grailBreakOk, ...uni((x) => x.wishTags || [])])];
  const wishNote = (w) => {
    const good = WISH.synergy.pairs.filter((p) => p.includes(w)).map((p) => p.find((x) => x !== w));
    const bad = WISH.conflict.pairs.filter((p) => p.includes(w)).map((p) => p.find((x) => x !== w));
    return [good.length ? `相性◎：${good.join('・')}` : '', bad.length ? `ぶつかる：${bad.join('・')}` : ''].filter(Boolean).join('／') || '同じ願いの相手と相性◎';
  };
  VOCAB = {
    dexTags: [...new Set([...Object.keys(DEX_TAG_NOTES), ...uni((x) => x.dexTags || [])])].map((t) => [t, DEX_TAG_NOTES[t] || '']),
    tags: uni((x) => x.originTags || []).map((t) => [t, '']),
    affilTags: uni((x) => x.affilTags || []).map((t) => [t, '']),
    traits: [...new Set([...Object.keys(TRAIT_HELP), ...uni((x) => x.traits || [])])].map((t) => [t, TRAIT_HELP[t] || '']),
    wishTags: wishAll.map((t) => [t, wishNote(t)]),
    tone: TONE_HELP,
    strategy: Object.entries(STRATEGY.types).map(([t, v]) => [t, `${v.note}（向いている方針：${v.policies.join('・')}）`]),
  };
  return VOCAB;
}
const splitTags = (v) => String(v || '').split(/[,、，|｜]/).map((x) => x.trim()).filter(Boolean);
/** 資料（貼り付けたwiki・出典・来歴など）に出てくる言葉 */
const sourceText = () => [draft.wiki, draft.origin, draft.name, draft.tagsAll, draft.parsed?.history, draft.parsed?.personality].join(' ');
function chipsHtml(k) {
  const V = vocab()[k]; if (!V) return '';
  const cur = splitTags(draft[k]); const src = sourceText();
  const hit = (t) => t.length >= 2 && src.includes(t); // 1文字のタグ（明・宋など）は、ほかの言葉の一部に入りやすいので印を付けない
  const list = [...V].sort((a, b) => (hit(b[0]) ? 1 : 0) - (hit(a[0]) ? 1 : 0));
  return `<div class="sf-tagpick">${list.map(([t, note]) => `<button type="button" class="sf-chip sf-tag${cur.includes(t) ? ' on' : ''}${hit(t) ? ' hit' : ''}" data-field="${k}" data-tag="${esc(t)}" data-note="${esc(note)}">${hit(t) ? '★' : ''}${esc(t)}</button>`).join('')}</div><small class="sf-tagdesc" id="sfDesc_${k}"></small>`;
}

// ---------- 台詞の見え方（ゲームと同じ仕組みで台詞を作って見せる） ----------
const PREVIEW_SITS = [['遭遇', '戦いの始まり'], ['攻撃', '攻撃'], ['宝具', '宝具'], ['劣勢', '追い詰められた時'], ['勝利', '勝利'], ['脱落', '脱落'], ['看破された', '真名を見破られた時']];
let previewSeed = 1;
function previewHtml(text) {
  const sv = parseSettings(text, 'servant').servants[0];
  if (!sv || !sv.name || !sv.class) return '<div class="hint">真名とクラスが入ると、ここにゲームでの台詞の見え方が出ます。</div>';
  const rng = new RNG(`preview::${previewSeed}`);
  const who = sv.deduction?.alias || `${sv.class}`;
  const mute = isBerserkServant(sv);
  const show = (q) => muteSpeech(`{{S:F1}}：${q}`, () => mute).replace(/\{\{S:F1\}\}/g, `<b>${esc(who)}</b>`);
  const vars = { np: sv.noblePhantasms?.[0]?.name || '宝具', target: 'ランサー', third: 'アーチャー', trueName: sv.name, myName: sv.name, fav: sv.hobbies?.[0] || sv.favorites?.[0] || '好物', loc: '駅前の商店街', n: 3, prev: '団子' };
  const rows = [];
  const sum = sv.summonLines?.共通;
  rows.push(['召喚', sum?.length ? show(rng.pick(sum)) : '<span class="hint">（書かれていません。召喚の場面は地の文だけになります）</span>', sum?.length ? '自作' : '']);
  for (const [sit, label] of PREVIEW_SITS) {
    const line = speak(rng, sv, sit, { tone: inferToneTags(sv), bond: 'mid' }, { ...vars, '2nd': secondOf(sv, rng) });
    rows.push([label, line ? esc('').concat(show(line.text)) : '<span class="hint">（この場面の台詞はありません）</span>', line ? (line.source.startsWith('固有') ? '自作' : '汎用') : '']);
  }
  const ct = Object.entries(sv.contractTalk || {})[0];
  if (ct) rows.push([`契約の問いかけ「${ct[0]}」`, show(rng.pick(ct[1].lines)), '自作']);
  const dl = sv.dateLines?.初回;
  if (dl?.length) rows.push(['デート（初回）', show(rng.pick(dl)), '自作']);
  const tones = inferToneTags(sv);
  return `<div class="sf-prevmeta">口調の系統：${tones.length ? tones.join('・') : '標準'}${mute ? '（狂化：普通の言葉の台詞は唸り声の表現になります）' : ''}／ 一人称「${esc(sv.tone.firstPerson)}」・二人称「${esc((sv.tone.secondPersons || [sv.tone.secondPerson]).join('／'))}」・語尾「${esc([...new Set(sv.tone.endings)].join('／'))}」</div>`
    + rows.map(([label, html, src]) => `<div class="sf-prevrow"><span class="sf-prevlabel">${esc(label)}${src ? `<em class="${src === '自作' ? 'own' : 'gen'}">${src}</em>` : ''}</span><div class="sf-prevline">${html}</div></div>`).join('')
    + '<p class="hint">「汎用」は、まだ自分の台詞が書かれていない場面です。上の「台詞」の欄に書くと、その場面は自作の台詞に変わります。</p>';
}

// 語尾の見本（押すと語尾の欄に足される）
const END_PRESETS = [
  ['武人・古風', 'である|だ'], ['尊大', 'だ|であろう'], ['丁寧', 'です|でございます'], ['老人', 'じゃ|じゃな'],
  ['荒っぽい', 'だ|だぜ|だろうが'], ['ヤンキー', 'だ|だろ|じゃねえか'], ['気さく', 'だよ|だね'], ['お嬢様', 'ですわ|ですの'],
  ['女性的', 'よ|だわ'], ['後輩', 'っす|っすね'], ['無口', '……|だ'], ['叫ぶ', '！|だ！'],
];
// 例文（ゲームでは「名詞＋語尾」の形で使われる）
const END_SAMPLES = ['今夜は良い月{end}', '相手は手強い敵{end}', '{1st}の出番{end}', 'それが{2nd}の答え{end}'];
let draft = {};
const load = () => { try { draft = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { draft = {}; } };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(draft)); } catch { /* 保存できなくても動く */ } };

function formHtml() {
  const sel = SELECTS.map(([k, label, opts, hint]) => `<label class="sf-field"><span>${label}<em>必須</em></span><select data-k="${k}">${opts.map((o) => `<option value="${esc(o)}"${draft[k] === o ? ' selected' : ''}>${o || '― 選ぶ ―'}</option>`).join('')}</select><small>${hint}</small></label>`).join('');
  const prm = PARAMS.map((p) => `<label class="sf-param"><span>${p}</span><input type="text" data-p="${p}" value="${esc(draft.params?.[p] || '')}" placeholder="E〜A/EX" maxlength="4"></label>`).join('');
  const txt = TEXTS.map(([k, label, hint]) => (k === '#' ? `<h4 class="sf-sub">${esc(label)}</h4>` : `<label class="sf-field"><span>${label}</span><input type="text" data-k="${k}" value="${esc(draft[k] || '')}"><small>${hint}</small></label>${chipsHtml(k)}`)).join('');
  return `
    <p class="hint">鯖鱒wikiのサーヴァントのページから、テンプレート部分（≪クラス≫や【真名】が並んでいるところ）をまるごとコピーして、下に貼り付けてください。読み取れなかった所や、ゲームで使う追加の項目は手で埋められます。完成したテキストを開発者に渡すと、ゲームに組み込みます。</p>
    <p class="sf-aa-note">⚠ 鯖鱒wikiのデータには<b>アスキーアート（AA）</b>が付いていることがよくあります。AAはゲームの文章に混ざると崩れるので、<b>貼り付けたあと、AAの部分は消してください</b>（「資料」欄の最後などに残りやすいです）。</p>
    <textarea id="sfWiki" class="sf-wiki" spellcheck="false" placeholder="ここに鯖鱒wikiのテンプレートを貼り付け">${esc(draft.wiki || '')}</textarea>
    <div class="pairing-btns"><button id="sfRead" class="primary">貼り付けた内容を読み取る</button><button id="sfClear">すべて消す</button></div>
    <p class="hint" id="sfReadInfo"></p>
    <h3 class="sf-h">選ぶ項目</h3><div class="sf-grid">${sel}</div>
    <h3 class="sf-h">パラメータ</h3><div class="sf-params">${prm}</div>
    <h3 class="sf-h">スキル <small>1行に1つ「名前:ランク」。ランクが無ければ名前だけ。全角・半角や「A－」などの書き方は自動でそろえます</small></h3>
    <textarea id="sfSkills" class="sf-list" spellcheck="false" placeholder="対魔力:B&#10;騎乗:B">${esc(draft.skillText || '')}</textarea>
    <h3 class="sf-h">宝具 <small>1行に1つ「名前 | ランク | 種別 | 説明」</small></h3>
    <textarea id="sfNps" class="sf-list" spellcheck="false" placeholder="三明の剣・大通連 | A+ | 対軍 | 鬼神を討った三振りの神剣">${esc(draft.npText || '')}</textarea>
    <h3 class="sf-h">書く項目</h3><div class="sf-list-fields">${txt}</div>
    <h3 class="sf-h">独自の仕組みの希望 <small>なくてもOK。文章で書いてください</small></h3>
    <p class="hint">スキルや宝具に「ゲームの中でこう効いてほしい」という希望があれば、<b>1行に1つ</b>、ふつうの文章で書いてください。開発者が読んで、ゲームの仕組みに作り直します（決める時に、もう一度相談します）。<br>書き方の例：<br>・万人敵：敵の数が多い乱戦ほど強くなる<br>・宝具「〇〇」：使うと霊基が回復するが、次の日は宝具が使えない<br>・森の中では見つかりにくい<br>・マスターの令呪を1画使うと、狂化が解けて話せるようになる</p>
    <textarea id="sfMech" class="sf-list" spellcheck="false" placeholder="万人敵：敵の数が多い乱戦ほど強くなる&#10;騎乗している時は戦いで有利">${esc(draft.mechText || '')}</textarea>
    <h3 class="sf-h">語尾の見本と例文 <small>押すと語尾の欄に入ります（「|」で複数。ゲームでは毎回どれか1つが使われます）</small></h3>
    <div class="sf-chips">${END_PRESETS.map(([k, v]) => `<button type="button" class="sf-chip" data-end="${esc(v)}">${esc(k)}：${esc(v.split('|').join('／'))}</button>`).join('')}</div>
    <div id="sfEndPreview" class="sf-endprev"></div>
    <h3 class="sf-h">台詞の見え方 <small>ゲームと同じ仕組みで作った例です（台詞は毎回この中から選ばれます）</small></h3>
    <div id="sfPreview" class="sf-preview"></div>
    <div class="pairing-btns"><button id="sfReroll">別の例を見る</button></div>
    <h3 class="sf-h">できあがり</h3>
    <div id="sfWarn"></div>
    <pre id="sfOut" class="sf-out"></pre>
    <div class="pairing-btns"><button id="sfPlay" class="primary">このサーヴァントで遊ぶ</button><button id="sfView">ステータス画面で見る</button></div>
    <p class="hint">「このサーヴァントで遊ぶ」は、<b>このブラウザの中だけ</b>で、主人公の相棒にして新しい聖杯戦争を始めます（ほかの人には見えません）。気に入ったら、下のボタンでテキストをコピー（または保存）して、開発者に提出してください。</p>
    <div class="pairing-btns"><button id="sfCopy">テキストをコピー</button><button id="sfSave">.txt で保存</button></div>
    <p class="hint" id="sfDone"></p>`;
}

/** 下書き → buildServantText に渡す形 */
function toData() {
  const d = { ...(draft.parsed || {}) };
  for (const [k] of [...SELECTS, ...FIELDS]) if (draft[k]) d[k] = draft[k];
  d.params = Object.fromEntries(Object.entries(draft.params || {}).map(([k, v]) => [k, normRank(v)]).filter(([, v]) => v));
  d.skills = String(draft.skillText || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const { name, rank } = splitSkill(l); const old = (draft.parsed?.skills || []).find((s) => s.name === name);
    return { name, rank, desc: old?.desc || '' };
  });
  d.nps = String(draft.npText || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const [name, rank, type, ...desc] = l.split('|').map((x) => x.trim()); const old = (draft.parsed?.nps || []).find((n) => n.name === name);
    return { name, rank: normRank(rank), type, desc: desc.join('|') || old?.desc || '', range: old?.range || '', max: old?.max || '' };
  });
  d.clues = { 序盤: draft.clue1, 中盤: draft.clue2, 終盤: draft.clue3 };
  d.mechs = String(draft.mechText || '').split('\n').map((l) => l.replace(/^[・\-\s]+/, '').trim()).filter(Boolean);
  return d;
}

function refresh() {
  const d = toData();
  const miss = checkServant(d);
  // 特攻の欄に文章（「タグ=倍率」の形でないもの）が入っていたら、希望の欄へ案内する
  const odd = String(draft.slayer || '').split(/[,，、|｜│┃]/).map((x) => x.trim()).filter((x) => x && !/^[^=＝:：]{1,12}([=＝:：]\s*[\d.]+)?$/.test(x));
  const slayerNote = odd.length ? `<div class="sf-warn"><b>特攻の欄に、文章が入っているようです。</b>特攻は「タグ=倍率」の形だけが効きます。次の内容は「独自の仕組みの希望」の欄に移すと、開発者に希望として伝わります：<ul>${odd.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '';
  $('sfWarn').innerHTML = slayerNote + (miss.length
    ? `<div class="sf-warn"><b>あと少しです。</b>次の項目が空いています。空いたままでも書き出せますが、埋めるとゲームでの個性がはっきりします。<ul>${miss.map(([k, why]) => `<li><b>${esc(k)}</b>：${esc(why)}</li>`).join('')}</ul></div>`
    : '<div class="sf-ok">必要な項目はそろっています。このままコピーして渡せます。</div>');
  $('sfOut').textContent = buildServantText(d);
  $('sfPreview').innerHTML = previewHtml($('sfOut').textContent);
  // 語尾の例文
  const ends = String(draft.endings || '').split(/[|｜│┃]/).map((x) => x.trim()).filter(Boolean);
  const fp = draft.firstPerson || '私'; const sp = (draft.secondPerson || 'お前').split(/[、,，|]/)[0];
  $('sfEndPreview').innerHTML = ends.length
    ? ends.map((e) => `<div><b>語尾「${esc(e)}」</b>：${END_SAMPLES.map((t) => `「${esc(t.replace('{end}', e).replace('{1st}', fp).replace('{2nd}', sp))}」`).join(' ')}</div>`).join('')
    : '<div class="hint">語尾を入れると、ここに例文が出ます。不自然なら別の語尾を試してみてください。</div>';
}

function readWiki() {
  const wiki = $('sfWiki').value;
  if (!wiki.trim()) { $('sfReadInfo').textContent = 'まだ何も貼り付けられていないようです。'; return; }
  const p = parseWiki(wiki);
  const prev = draft.parsed || {};
  // 前と違うサーヴァント（真名が変わった）なら、前の入力をすべて消して読み直す
  const curName = draft.name || prev.name || '';
  const isNew = !!p.name && !!curName && p.name !== curName;
  if (isNew) draft = {};
  draft.wiki = wiki;
  draft.parsed = p;
  // 同じサーヴァントの読み直し：空いている欄と、前回wikiから入ったまま手で直していない欄を上書き（手で書いた内容は消さない）
  const fill = (k, v, old) => { if (v && (!draft[k] || draft[k] === old)) draft[k] = v; };
  fill('class', p.class, prev.class); fill('alignment', p.alignment, prev.alignment); fill('name', p.name, prev.name); fill('wish', p.wish, prev.wish);
  fill('firstPerson', p.firstPerson, prev.firstPerson); fill('secondPerson', p.secondPerson, prev.secondPerson);
  draft.params ||= {}; for (const k of PARAMS) if (p.params[k] && (!draft.params[k] || draft.params[k] === prev.params?.[k])) draft.params[k] = p.params[k];
  const skillOf = (q) => (q?.skills || []).map((x) => (x.rank ? `${x.name}:${x.rank}` : x.name)).join('\n');
  const npOf = (q) => (q?.nps || []).map((n) => `${n.name} | ${n.rank || '―'} | ${n.type} | ${n.desc}`).join('\n');
  if (p.skills.length && (!draft.skillText || draft.skillText === skillOf(prev))) draft.skillText = skillOf(p);
  if (p.nps.length && (!draft.npText || draft.npText === npOf(prev))) draft.npText = npOf(p);
  save(); render();
  const got = [p.name && '真名', p.class && 'クラス', p.alignment && '属性', Object.keys(p.params).length && `パラメータ${Object.keys(p.params).length}つ`, p.skills.length && `スキル${p.skills.length}つ`, p.nps.length && `宝具${p.nps.length}つ`, p.history && '来歴', p.personality && '性格'].filter(Boolean);
  $('sfReadInfo').textContent = got.length
    ? `${isNew ? `前のサーヴァント（${curName}）の入力を消して、新しく読み取りました。` : ''}読み取れたもの：${got.join('・')}`
    : 'うまく読み取れませんでした。≪クラス≫や【真名】の行が含まれているか確かめてみてください。';
}

function render() {
  const box = $('svFormBox'); if (!box) return;
  box.innerHTML = formHtml();
  box.querySelectorAll('[data-k]').forEach((el) => el.addEventListener('input', () => { draft[el.dataset.k] = el.value; save(); refresh(); }));
  box.querySelectorAll('[data-p]').forEach((el) => el.addEventListener('input', () => { (draft.params ||= {})[el.dataset.p] = el.value.trim().toUpperCase(); save(); refresh(); }));
  $('sfSkills').addEventListener('input', (e) => { draft.skillText = e.target.value; save(); refresh(); });
  $('sfNps').addEventListener('input', (e) => { draft.npText = e.target.value; save(); refresh(); });
  $('sfMech').addEventListener('input', (e) => { draft.mechText = e.target.value; save(); refresh(); });
  $('sfWiki').addEventListener('input', (e) => { draft.wiki = e.target.value; save(); });
  $('sfRead').addEventListener('click', readWiki);
  box.querySelectorAll('[data-end]').forEach((b) => b.addEventListener('click', () => {
    const cur = String(draft.endings || '').split('|').map((x) => x.trim()).filter(Boolean);
    for (const e of b.dataset.end.split('|')) if (!cur.includes(e)) cur.push(e);
    draft.endings = cur.join('|'); save(); render();
  }));
  $('sfClear').addEventListener('click', async () => { if (!(await askConfirm('入力した内容をすべて消しますか？', { ok: 'すべて消す' }))) return; draft = {}; save(); render(); $('sfReadInfo').textContent = 'すべて消しました。'; });
  $('sfView').addEventListener('click', () => {
    const r = parseSettings($('sfOut').textContent, 'servant');
    if (!r.servants[0]) { doneMsg('うまく読み込めませんでした。真名とクラスが入っているか確かめてみてください。'); return; }
    openSheet([{ s: r.servants[0], lv: 3, preview: true }]);
  });
  box.querySelectorAll('.sf-tag').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.field; const t = b.dataset.tag; const cur = splitTags(draft[k]);
    draft[k] = (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]).join(', ');
    save();
    const inp = box.querySelector(`input[data-k="${k}"]`); if (inp) inp.value = draft[k];
    b.classList.toggle('on', !cur.includes(t));
    const desc = $(`sfDesc_${k}`); if (desc) desc.textContent = b.dataset.note ? `${t}：${b.dataset.note}` : '';
    refresh();
  }));
  $('sfReroll').addEventListener('click', () => { previewSeed++; refresh(); });
  $('sfPlay').addEventListener('click', async () => {
    const text = $('sfOut').textContent; const r = parseSettings(text, 'servant'); const sv = r.servants[0];
    if (!sv?.name || !sv.class) { doneMsg('真名とクラスを入れてから試してください。'); return; }
    if (!(await askConfirm(`「${sv.name}」を相棒にして、新しい聖杯戦争を始めますか？（いま遊んでいる聖杯戦争は終わります。セーブしたデータは残ります）`, { ok: '始める' }))) return;
    document.dispatchEvent(new CustomEvent('sf-play', { detail: { text, id: sv.id, name: sv.name } }));
  });
  $('sfCopy').addEventListener('click', copyOut);
  $('sfSave').addEventListener('click', saveOut);
  refresh();
}

function doneMsg(t) { $('sfDone').textContent = t; }
function missNote() { const n = checkServant(toData()).length; return n ? `（空いている項目が${n}つあります。あとから埋めても大丈夫です）` : ''; }
async function copyOut() {
  const t = $('sfOut').textContent;
  try { await navigator.clipboard.writeText(t); doneMsg(`コピーしました${missNote()}`); }
  catch {
    const r = document.createRange(); r.selectNodeContents($('sfOut')); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    doneMsg('自動でコピーできなかったので、テキストを選択しました。長押し（または Ctrl+C）でコピーしてください。');
  }
}
function saveOut() {
  const t = $('sfOut').textContent;
  const id = (t.match(/^ID: (\S+)/m) || [])[1] || 'servant'; // ブラウザによっては日本語のファイル名が使えないので英数字に
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([t], { type: 'text/plain;charset=utf-8' }));
  a.download = `servant_${id}.txt`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  doneMsg(`.txt を保存しました${missNote()}`);
}

export function bindServantForm() { load(); render(); }
