// =============================================================
// wikiImport.js — 鯖鱒wikiのサーヴァントテンプレート（AA形式）を読み取り、
//   ゲーム用の [サーヴァント] テキストを組み立てる。DOMには触れない。
//   ユーザーはデータを用意するところまで。ゲームへの組み込みは開発側で行う想定。
// =============================================================
import { normRank, splitSkill } from './parser.js';

const clean = (t) => String(t || '')
  .replace(/&bold\(\)\{|&u\(\)\{|#contents\(\)|#divclass\([^)]*\)|#nowiki\(\)|\{+|\}+/g, '')
  .replace(/[┏┓┗┛┣┫┳┻╋━┃]/g, '')
  .replace(/　/g, ' ');

/** テンプレートの本文から、見出し（【…】）ごとの文章を取り出す */
function sections(text) {
  const out = {}; let cur = null;
  for (const raw of clean(text).split('\n')) {
    const line = raw.trim();
    const m = line.match(/^【([^】]+)】\s*[:：]?\s*(.*)$/);
    if (m && !/^(筋力|耐久|敏捷|魔力|幸運|真名|属性)$/.test(m[1])) { cur = m[1]; out[cur] = m[2] ? [m[2]] : []; continue; }
    if (cur && line) out[cur].push(line);
  }
  return out;
}
/** ◆ で始まる項目（スキル・宝具）を { head, body[] } の配列に */
function bullets(lines = []) {
  const out = [];
  for (const l of lines) {
    if (l.startsWith('◆')) out.push({ head: l.replace(/^◆\s*/, ''), body: [] });
    else if (out.length) out[out.length - 1].body.push(l);
  }
  return out.filter((b) => b.head);
}
const one = (lines) => (lines || []).join(' ').trim();

/** 鯖鱒wikiテンプレートを読む */
export function parseWiki(text) {
  const t = clean(text);
  const g = (re) => (t.match(re)?.[1] || '').trim();
  const d = {};
  d.class = g(/≪クラス≫\s*[:：]\s*([^\s≪【]+)/);
  d.name = g(/【真名】\s*[:：]\s*([^【\n]+?)\s*(?:【|$)/m);
  d.alignment = g(/【属性】\s*[:：]\s*([^【\n]+)/);
  d.params = {};
  for (const k of ['筋力', '耐久', '敏捷', '魔力', '幸運', '宝具']) { const v = normRank(g(new RegExp(`【${k}】\\s*[:：]\\s*([^\\s【]*)`))); if (v) d.params[k] = v; }
  const S = sections(text);
  const skills = [...bullets(S.クラススキル), ...bullets(S.保有スキル)].map((b) => {
    const { name, rank } = splitSkill(b.head);
    return { name, rank, desc: b.body.join(' ') };
  }).filter((x) => x.name);
  d.skills = skills;
  d.nps = bullets(S.宝具).map((b) => {
    const name = (b.head.match(/『([^』]+)』/) || [])[1] || b.head;
    const spec = b.body.find((x) => /ランク/.test(x)) || '';
    const pick = (k) => (spec.match(new RegExp(`${k}\\s*[:：]\\s*(?!(?:ランク|種別|レンジ|最大捕捉)\\s*[:：])([^\\s:：]+)`)) || [])[1] || '';
    return { name: name.trim(), rank: normRank(pick('ランク')), type: pick('種別').replace(/宝具$/, ''), range: pick('レンジ'), max: pick('最大捕捉'), desc: b.body.filter((x) => x !== spec).join(' ') };
  }).filter((n) => n.name && !/^[（(]?\s*[）)]?$/.test(n.name));
  d.weapon = one(S.Weapon); d.history = one(S.来歴); d.ability = one(S.能力); d.personality = one(S.性格);
  d.policy = one(S.行動方針); d.wish = one(S.聖杯への願い); d.ts = one(S.TS理由); d.speech = one(S.しゃべり方の特徴); d.concept = one(S.コンセプト);
  const fp = (S['一人称/二人称'] || []).join(' ');
  d.firstPerson = (fp.match(/一人称\s*[:：]\s*(?!二人称)([^\s:：]+)/) || [])[1] || '';
  d.secondPerson = (fp.match(/二人称\s*[:：]\s*([^\s:：]+)/) || [])[1] || '';
  return d;
}

/** 必須項目のチェック（やさしい注意。[項目, 何が困るか]） */
/** アスキーアート（AA）らしき部分があるか（鯖鱒wikiのデータにはAAが付いていることが多い） */
export const AA_RE = /[ヽ‐､￣＿⌒ｨ´ﾐ彡ﾟ＼〉乂ﾛ儿ﾉ㏍癶辷≦〃∠|:：;ﾊﾞｿﾞﾍﾞ'"`\/\\_¨¯]{6,}|(?:[:：]{4,})|(?:[ｰｧ-ﾝﾞﾟ]{2,}[^ｰｧ-ﾝﾞﾟ]{0,2}){4,}/;
export function findAA(d) {
  const fields = Object.entries(d).filter(([, v]) => typeof v === 'string');
  return fields.filter(([, v]) => AA_RE.test(v)).map(([k]) => k);
}
export function checkServant(d) {
  const miss = [];
  const aa = findAA(d);
  if (aa.length) miss.push([`アスキーアート（AA）が混ざっているようです（${aa.join('・')}）`, '鯖鱒wikiのデータにはAAが付いていることがあります。ゲームの文章に混ざると崩れるので、AAの部分は消してから渡してください']);
  if (!d.name) miss.push(['真名', '名前が無いと、看破や図鑑で表示できません']);
  if (!d.class) miss.push(['クラス', 'クラスによって戦い方や得意な決断が決まります']);
  if (!d.alignment) miss.push(['属性', '無くても動きますが、主従の相性が「中立・中庸」扱いになります']);
  const pk = ['筋力', '耐久', '敏捷', '魔力', '幸運', '宝具'].filter((k) => !d.params?.[k]);
  if (pk.length) miss.push([`パラメータ（${pk.join('・')}）`, '空いている分はEランクとして扱われます']);
  if (!d.skills?.length) miss.push(['スキル', 'スキルが無いと、クラスの得意以外の個性が出にくくなります']);
  if (!d.nps?.length) miss.push(['宝具', '宝具が無いと、真名解放や手がかりの演出が出ません']);
  if (!d.firstPerson) miss.push(['一人称', '台詞が「私」になります']);
  if (!d.origin) miss.push(['出典（地域・時代）', '伝承の知識や同郷の判定に使います。「日本・平安」のように']);
  if (!(d.clues?.序盤 && d.clues?.中盤 && d.clues?.終盤)) miss.push(['手がかり（序盤・中盤・終盤）', '無いと自動の手がかりになり、推理が単調になります']);
  return miss;
}

/** ゲーム用の [サーヴァント] テキストを組み立てる */
export function buildServantText(d) {
  const L = [];
  const push = (k, v) => { if (v !== undefined && v !== null && String(v).trim() !== '') L.push(`${k}: ${String(v).replace(/\n/g, ' ')}`); };
  L.push('[サーヴァント]');
  push('ID', d.id || `sv_${Math.abs([...(d.name || 'x')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)).toString(36)}`);
  push('作者', d.author); push('真名', d.name); push('クラス', d.class); push('属性', d.alignment); push('性別', d.gender);
  push('登場', d.debut); push('タグ（振り分け前）', d.tagsAll);
  push('出典', d.origin); push('originTags', d.tags); push('所属タグ', d.affilTags); push('図鑑タグ', d.dexTags); push('特性', d.traits);
  push('パラメータ', ['筋力', '耐久', '敏捷', '魔力', '幸運', '宝具'].map((k) => `${k}${normRank(d.params?.[k]) || 'E'}`).join(' '));
  push('スキル', (d.skills || []).map((s) => (normRank(s.rank) ? `${s.name}:${normRank(s.rank)}` : s.name)).join(', '));
  for (const n of d.nps || []) push('宝具', `${n.name} | ${normRank(n.rank) || '―'} | ${n.type || '対人'} | ${n.desc || ''}${n.range ? `（レンジ${n.range}・最大捕捉${n.max}）` : ''}`);
  push('一人称', d.firstPerson); push('二人称', d.secondPerson); push('語尾', d.endings); push('口調', d.tone);
  push('容姿', d.appearance); push('知名度', d.fame); push('師事', d.disciple); push('隊列', d.formation); push('戦略タイプ', d.strategy);
  push('願い', d.wish); push('願いの台詞', d.wishLine); push('願いタグ', d.wishTags); push('好物', d.likes); push('嫌いなもの', d.hates);
  push('仮称', d.alias); push('呼び名', d.epithet); push('推理難度', d.difficulty); push('誤認候補', d.decoys);
  for (const k of ['序盤', '中盤', '終盤']) push(`手がかり.${k}`, d.clues?.[k]);
  push('召喚台詞.共通', d.summonLine);
  for (const k of ['遭遇', '攻撃', '宝具', '劣勢', '勝利', '脱落', '看破された']) push(`dialogue.共通.${k}`, d[`line_${k}`]);
  for (const k of ['初回', '再訪', '節目', '別れ際']) push(`デート台詞.${k}`, d[`date_${k}`]);
  for (const k of ['構え', '勝った後', '退いた後', '夜', '宝具の前']) push(`場面.${k}`, d[`scene_${k}`]); // 英霊ごとの固有シーン（svUnique.js）
  push('得意技能', d.forte); push('特攻', d.slayer); push('覚醒', d.awaken); push('覚醒.台詞', d.awakenLine); push('覚醒.消滅', d.fadeLine);
  for (const m of d.mechs || []) push('仕組みの希望', m); // 文章で書かれた独自の仕組みの希望（開発者が読んで仕組みにする。ゲームの判定には使わない）
  if (d.adviceTag) push(`召喚進言.${d.adviceTag}`, d.adviceLine || '「ここは良い地だ。陣を張ろう」');
  // 鯖鱒wikiの本文（フレーバーのもと。開発側で台詞・手がかり・ログに落とし込む）
  push('資料.Weapon', d.weapon); push('資料.来歴', d.history); push('資料.能力', d.ability); push('資料.性格', d.personality);
  push('資料.行動方針', d.policy); push('資料.しゃべり方', d.speech); push('資料.コンセプト', d.concept); push('資料.TS理由', d.ts);
  for (const s of d.skills || []) if (s.desc) push(`資料.スキル.${s.name}`, s.desc);
  return L.join('\n');
}
