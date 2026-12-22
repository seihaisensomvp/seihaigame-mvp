// =============================================================
// parser.js — テキスト設定 / JSON → ゲームデータ
//
// 2種類の入力に対応する：
//  (A) 鯖鱒wiki風の「キー: 値」テキスト（[サーヴァント] などの見出しで区切る）
//  (B) JSON（AIで一括生成した構造化データをそのまま貼れる）
// どちらも最後は normalize*() で同じ内部形式にそろえる。
// =============================================================
import { parseSheet, applySheet } from './masterSheet.js';
import * as MY from './mystic.js';
import { raceOf } from '../data/race.js';
import { ITEMS } from '../data/equipment.js';
import { RANK_VALUE, RANK_PLUS, RANK_MINUS } from '../data/rules.js';
import { parseArt, parseApt } from './arts.js';
import { parseTokugi } from './skills.js';

// ---------- ランク解析 ----------
/** 'A+' → 5.5 / 'EX' → 7 / '4' → 4 / 解析不能 → null */
export function parseRank(input) {
  if (input === undefined || input === null) return null;
  if (typeof input === 'number') return input;
  const s = normRank(input);
  if (s === '') return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  const m = s.match(/^(EX|[A-E])([+\-]*)$/);
  if (!m) return null;
  let v = RANK_VALUE[m[1]];
  for (const c of m[2]) v += c === '+' ? RANK_PLUS : RANK_MINUS;
  return Math.round(v * 100) / 100;
}

const RANK_RE = '(EX|[A-EＡ-Ｅ][+\\-＋－]*|\\d+(?:\\.\\d+)?)';

/**
 * ランク表記の統一（人の手で書かれたデータの表記揺れを吸収する）
 *   全角→半角、小文字→大文字、＋・﹢→「+」、－・−・‐・–・—・ー（ランク直後）→「-」、空白除去
 *   ランクなし（空・「-」「–」「―」「─」「なし」「？」など）→ ''（画面では「―」）
 *   例：「Ａ－」→「A-」 「b＋＋」→「B++」 「ＥＸ」→「EX」 「–」→''
 */
export function normRank(input) {
  if (input === undefined || input === null) return '';
  let t = String(input).normalize('NFKC').trim().toUpperCase()
    .replace(/[\s　]/g, '').replace(/[＋﹢]/g, '+')
    .replace(/^([A-E+]+?)[ー―─]+$/, (m, a) => a + '-'.repeat(m.length - a.length))
    .replace(/[－−‐‑‒–—―─ー]/g, '-');
  if (/^(-+|なし|無し|ナシ|\?+|？+|不明|N\/A)?$/.test(t)) return '';
  const m = t.match(/^(EX|[A-E])([+\-]*)$/);
  return m ? m[1] + m[2] : t; // 「A~B」「B(A)」など特殊な書き方はそのまま
}

/** 全角英字を半角に */
function toHalf(s) {
  return String(s).replace(/[Ａ-Ｚａ-ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
}

/** 「筋力A 耐久:B 敏捷B+」のような文字列から指定ラベルのランクを抜き出す */
function extractLabeledRanks(text, labels) {
  const out = {};
  const t = toHalf(text || '');
  for (const [key, names] of Object.entries(labels)) {
    for (const name of names) {
      const re = new RegExp(`${name}\\s*[:：]?\\s*${RANK_RE}`, 'i');
      const m = t.match(re);
      if (m) { out[key] = m[1].toUpperCase(); break; }
    }
  }
  return out;
}

/** カンマ・読点・スラッシュ区切りの一覧 */
export function splitList(v) {
  if (Array.isArray(v)) return v.flatMap((x) => splitList(String(x)));
  if (v === undefined || v === null) return [];
  return String(v).split(/[,、，\/／;；]/).map((x) => x.trim()).filter(Boolean);
}

/** 「|」区切りのバリエーション */
/**
 * 語尾の出やすさ：台詞ごとにこの中から1つ選ばれる（重なりは出やすさ）。
 * 1つ目の語尾を基本に4つ分、ほかの言い切りの語尾は2つ分、同意を求める語尾（だろ・だな・じゃねえか…）は1つ分。
 * 表示する時は、重なりを除いて見せる（uniqEndings）。
 */
const CONFIRM_END = /^(だろ|だろう|だな|だね|だよね|でしょう?|じゃねえか|じゃないか|かな|よね|な|ね)[！!？?]?$/;
export function weightEndings(list) {
  const base = list.filter(Boolean); if (base.length <= 1) return base;
  const out = [];
  base.forEach((e, i) => { const n = i === 0 ? 4 : CONFIRM_END.test(e) ? 1 : 2; for (let k = 0; k < n; k++) out.push(e); });
  return out;
}
export const uniqEndings = (list) => [...new Set(list || [])];
function splitVariants(v) {
  if (Array.isArray(v)) return v.flatMap(splitVariants);
  return String(v).split('|').map((x) => x.trim()).filter(Boolean);
}

// ---------- (A) テキスト形式の分解 ----------
const SECTION_ALIASES = {
  サーヴァント: 'servant', servant: 'servant', 英霊: 'servant',
  サーヴァント差分: 'servantPatch', servantPatch: 'servantPatch', 英霊差分: 'servantPatch',
  マスター差分: 'masterPatch', masterPatch: 'masterPatch',
  マスター: 'master', master: 'master',
  ロケーション: 'location', location: 'location', 場所: 'location',
  同行者: 'companion', companion: 'companion',
  監督役: 'overseer', overseer: 'overseer',
};

/**
 * テキスト全体をブロック（見出し単位）に分割し、
 * 各ブロックを { _type, key: [値, 値...] } の生オブジェクトにする。
 */
export function parseTextBlocks(text, defaultType = null) {
  const blocks = [];
  let cur = null;
  let lastKey = null;
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');

  const startBlock = (type) => {
    cur = { _type: type, _line: 0 };
    blocks.push(cur);
    lastKey = null;
  };

  lines.forEach((raw, idx) => {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) return;

    // 見出し: [サーヴァント] / 【マスター】 / === ロケーション ===
    const head = line.match(/^(?:\[|【|=+\s*)([^\]】=]+?)(?:\]|】|\s*=+)$/);
    if (head && SECTION_ALIASES[head[1].trim()]) {
      startBlock(SECTION_ALIASES[head[1].trim()]);
      cur._line = idx + 1;
      return;
    }
    // 区切り線 --- で同じ種類の次ブロック
    if (/^-{3,}$/.test(line)) {
      startBlock(cur ? cur._type : defaultType);
      cur._line = idx + 1;
      return;
    }
    if (!cur) { startBlock(defaultType); cur._line = idx + 1; }

    const kv = line.match(/^([^\s:：「『][^:：「『]{0,40}?)\s*[:：]\s*(.*)$/);
    if (kv) {
      const key = kv[1].trim();
      (cur[key] ||= []).push(kv[2].trim());
      lastKey = key;
    } else if (lastKey) {
      // キーのない行は直前の値の続き（長い説明文など）
      const arr = cur[lastKey];
      arr[arr.length - 1] += '\n' + line;
    }
  });
  return blocks.filter((b) => Object.keys(b).some((k) => !k.startsWith('_')));
}

// ---------- 生オブジェクトからの値取得 ----------
function first(raw, keys) {
  for (const k of keys) {
    const v = raw[k];
    if (v === undefined || v === null) continue;
    if (Array.isArray(v)) { if (v.length) return v[0]; continue; }
    return v;
  }
  return undefined;
}
function all(raw, keys) {
  const out = [];
  for (const k of keys) {
    const v = raw[k];
    if (v === undefined || v === null) continue;
    if (Array.isArray(v)) out.push(...v); else out.push(v);
  }
  return out;
}

/** "dialogue.宿敵.遭遇" のようなドット付きキーを入れ子オブジェクトに集める */
function collectDotted(raw, prefixes) {
  const result = {};
  for (const [key, vals] of Object.entries(raw)) {
    const p = prefixes.find((pre) => key.startsWith(pre + '.'));
    if (!p) continue;
    const path = key.slice(p.length + 1).split('.');
    let node = result;
    path.slice(0, -1).forEach((seg) => { node = node[seg] ||= {}; });
    const leaf = path[path.length - 1];
    node[leaf] = (node[leaf] || []).concat(splitVariants(vals));
  }
  return result;
}

/** JSON側の入れ子オブジェクト（値が文字列 or 配列）を「配列の入れ子」に正規化 */
function normalizeNestedLines(obj) {
  if (!obj || typeof obj !== 'object') return {};
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string' || Array.isArray(v)) out[k] = splitVariants(v);
    else out[k] = normalizeNestedLines(v);
  }
  return out;
}

function mergeDeep(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (Array.isArray(v)) out[k] = (Array.isArray(out[k]) ? out[k] : []).concat(v);
    else if (v && typeof v === 'object') out[k] = mergeDeep(out[k] || {}, v);
    else out[k] = v;
  }
  return out;
}

const slug = (s, i) => (String(s || '').trim() || `id_${i}`).replace(/\s+/g, '_');

// ---------- サーヴァント ----------
const STAT_LABELS = {
  str: ['筋力', 'STR'], end: ['耐久', 'END'], agi: ['敏捷', 'AGI'],
  mag: ['魔力', 'MAG'], luk: ['幸運', 'LUK'], np: ['宝具', 'NP'],
};

/** 「対魔力:B」「対魔力（Ａ－）」「騎乗：–」「騎乗」→ { name, rank }（ランクは normRank で統一） */
export function splitSkill(src) {
  const t = String(src).trim();
  const m = t.match(/^(.+?)\s*(?:[:：]\s*([^:：]*?)|[（(]\s*([^（()）]*?)\s*[)）])\s*$/);
  let name = t; let rank = '';
  if (m) {
    const r = normRank(m[2] ?? m[3]);
    // 「魔力放出（炎）」のように括弧の中がランクでなければ名前の一部
    if (m[2] !== undefined || /^(EX|[A-E][+\-]*)?$/.test(r)) { name = m[1].trim(); rank = r; }
  } else {
    const k = toHalf(t).match(/^(.+?)\s+(EX|[A-Ea-e][+\-＋－]*)$/);
    if (k) { name = k[1].trim(); rank = normRank(k[2]); }
  }
  return { name, rank, value: parseRank(rank) ?? 0, desc: '' };
}

function parseSkills(list) {
  // 「対魔力:B」「対魔力(B)」「対魔力 B」 / JSON {name, rank}
  return list.flatMap((item) => {
    if (item && typeof item === 'object') return [{ name: item.name, rank: normRank(item.rank), value: parseRank(item.rank) ?? 0, desc: item.desc || '' }];
    return splitList(item).map((s) => splitSkill(s));
  });
}

function parseNPs(list) {
  // テキスト: 「名前 | ランク | 種別 | 説明」 / JSON {name, rank, type, desc}
  return list.map((item) => {
    if (item && typeof item === 'object') {
      return { name: item.name || '名称不明', rank: normRank(item.rank), value: parseRank(item.rank) ?? 0, type: item.type || '', desc: item.desc || item.description || '' };
    }
    const parts = String(item).split('|').map((x) => x.trim());
    return { name: parts[0] || '名称不明', rank: normRank(parts[1]), value: parseRank(parts[1]) ?? 0, type: parts[2] || '', desc: parts.slice(3).join(' | ') };
  });
}

/** 因縁: 「goemon=宿敵(盗人は斬る), ozunu=敬意」 / JSON {goemon:{type,note}} */
function parseBonds(raw) {
  const bonds = {};
  const obj = raw.bonds && typeof raw.bonds === 'object' && !Array.isArray(raw.bonds) ? raw.bonds : null;
  if (obj) {
    for (const [id, v] of Object.entries(obj)) bonds[id] = typeof v === 'string' ? { type: v, note: '' } : { type: v.type || '因縁', note: v.note || '' };
    return bonds;
  }
  for (const line of all(raw, ['因縁', 'bonds'])) {
    for (const part of String(line).split(/[,、，](?![^(（]*[)）])/)) { // かっこの中の「、」では区切らない
      const m = part.trim().match(/^([^=＝]+)[=＝]\s*([^(（]+)(?:[(（](.*)[)）])?$/);
      if (m) bonds[m[1].trim()] = { type: m[2].trim(), note: (m[3] || '').trim() };
    }
  }
  return bonds;
}

export function normalizeServant(raw, i = 0, warnings = []) {
  const name = first(raw, ['name', '真名', '名前']) || `名もなき英霊${i + 1}`;
  const id = slug(first(raw, ['id', 'ID']) || name, i);

  // 能力値: JSON の stats オブジェクト or テキストの「パラメータ」行 or 個別キー
  let statSrc = {};
  if (raw.stats && typeof raw.stats === 'object') statSrc = raw.stats;
  else {
    const joined = [...all(raw, ['パラメータ', 'ステータス', 'params'])];
    for (const [key, names] of Object.entries(STAT_LABELS)) {
      for (const n of names) if (raw[n] && !(key === 'np' && n === '宝具')) joined.push(`${n}${first(raw, [n])}`);
    }
    statSrc = extractLabeledRanks(joined.join(' '), STAT_LABELS);
  }
  const stats = {}; const statRanks = {};
  for (const key of Object.keys(STAT_LABELS)) {
    const r = statSrc[key];
    const v = parseRank(r);
    statRanks[key] = normRank(r) || '-';
    stats[key] = v ?? 0;
    if (v === null && key !== 'np') warnings.push(`[${name}] 能力値「${STAT_LABELS[key][0]}」が読めません → 0 扱い`);
  }

  // 戦闘時パラメータ（筋力B 耐久A など）：スキルや宝具の常在効果で、戦闘中だけ実質この値で扱う（図鑑の表示は元のまま）
  const cbSrc = extractLabeledRanks(all(raw, ['戦闘時パラメータ']).join(' '), STAT_LABELS);
  const combatStats = Object.keys(cbSrc).length ? { ...stats, ...Object.fromEntries(Object.entries(cbSrc).map(([k, r]) => [k, parseRank(r) ?? stats[k]])) } : null;
  const noblePhantasms = parseNPs(raw.noblePhantasms || all(raw, ['宝具']).filter((v) => String(v).includes('|') || typeof v === 'object'));
  if (!stats.np && noblePhantasms.length) { stats.np = noblePhantasms[0].value; statRanks.np = noblePhantasms[0].rank || '-'; }

  const dialogueParts = mergeDeep(normalizeNestedLines(raw.dialogueParts), collectDotted(raw, ['dialogue', '台詞', '掛け合い']));
  const logs = mergeDeep(normalizeNestedLines(raw.logs), collectDotted(raw, ['log', 'ログ']));

  const tone = raw.tone && typeof raw.tone === 'object' ? raw.tone : {};
  // 相手で話し方を変える（2026-12-04 作者の決定・関羽から）：「二人称.マスター」「語尾.マスター」はマスターに話す時（ふだんの台詞）、
  // 「二人称.敵」「語尾.敵」は戦いの場面で敵に話す時。書いてあれば、ふつうの「二人称」「語尾」より優先する
  const toMaster = { second: first(raw, ['二人称.マスター']), end: first(raw, ['語尾.マスター']) };
  const toFoe = { second: first(raw, ['二人称.敵']), end: first(raw, ['語尾.敵']) };
  const seconds = (v) => String(v).split(/[、,，|／/]/).map((x) => x.trim()).filter(Boolean);
  const sec = toMaster.second || tone.secondPerson || first(raw, ['二人称']) || 'お前';
  return withRaw(raw, {
    kind: 'servant',
    id, name,
    class: first(raw, ['class', 'クラス']) || 'エクストラ',
    alignment: first(raw, ['alignment', '属性']) || '',
    origin: first(raw, ['origin', '出典']) || '',
    originTags: splitList(raw.originTags ?? all(raw, ['originTags', '出典タグ'])),
    traits: splitList(raw.traits ?? all(raw, ['特性', 'traits', 'タグ'])),
    stats, statRanks, combatStats,
    skills: parseSkills(raw.skills || all(raw, ['スキル', 'skills'])),
    noblePhantasms,
    tone: {
      firstPerson: tone.firstPerson || first(raw, ['一人称']) || '私',
      secondPerson: seconds(sec)[0],
      secondPersons: seconds(sec), // 二人称が複数ある時は、台詞ごとにどれか
      endings: weightEndings(splitVariants(toMaster.end || tone.endings || first(raw, ['語尾']) || 'だ')), // 1つ目を基本に、同意を求める語尾（だろ・だな…）は出にくく
      ...(toMaster.second || toMaster.end ? { toMaster: true } : {}), // マスターへの話し方が決まっている（汎用の台詞の「お前」などを直す）
      ...(toFoe.second || toFoe.end ? { foe: { secondPerson: toFoe.second ? seconds(toFoe.second)[0] : null, endings: toFoe.end ? weightEndings(splitVariants(toFoe.end)) : null } } : {}),
      styleTags: splitList(tone.styleTags || all(raw, ['口調'])),
    },
    bonds: parseBonds(raw),
    dialogueParts, logs,
    deduction: parseDeduction(raw),
    status: first(raw, ['status', '出自']) || '正規',               // 正規 / はぐれ（マスター不在で始まる）
    contractTalk: parseContractTalk(raw),
    summonLines: mergeDeep(normalizeNestedLines(raw.summonLines), collectDotted(raw, ['召喚台詞', 'summonLines'])), // 召喚された瞬間の第一声（状況別）
    dateLines: mergeDeep(normalizeNestedLines(raw.dateLines), collectDotted(raw, ['デート台詞', 'dateLines'])), // お出かけの台詞（初回・再訪・節目・好物・贈り物・別れ際）
    religion: first(raw, ['religion', '信仰']) || '',
    ideology: first(raw, ['ideology', '思想']) || '',
    classExceptions: splitList(raw.classExceptions ?? all(raw, ['クラス例外', 'classExceptions'])),
    npFuel: first(raw, ['npFuel', '宝具燃費']) || null,
    ...parsePersona(raw),
    memo: all(raw, ['memo', 'メモ', '概要', 'プロフィール']).join('\n'),
    dexTags: splitList(raw.dexTags ?? all(raw, ['図鑑タグ', '分類', 'dexTags'])), // 図鑑のグループ分け（将軍・反英雄・日本出身…）
    lore: parseLore(raw), // 鯖鱒wikiの本文（資料.来歴 など）。ステータス画面で表示
    uniques: splitList(raw.uniques ?? all(raw, ['固有', '固有能力', 'uniques'])),
    debut: first(raw, ['登場', 'debut']) || '', // 鯖鱒wikiの創作体系での登場歴（既出／未出）
    slayer: splitList(raw.slayer ?? all(raw, ['特攻'])).flatMap((x) => String(x).split(/[|｜│┃]/)).map((x) => x.trim()).filter(Boolean), // 「┃」「|」区切りでも分ける // 特攻：「ローマ=1.2」＝そのタグを持つ相手への攻撃×1.2
    awaken: { name: first(raw, ['覚醒']) || '', ...collectDotted(raw, ['覚醒']) }, // 覚醒：一度だけ踏みとどまって大幅に強くなり、戦いの後に消える
    summonAdvice: collectDotted(raw, ['召喚進言']),
    persona: { name: first(raw, ['交代人格']) || '', ...collectDotted(raw, ['交代人格']) }, // 交代人格（二心同体）
    wishLines: splitVariants(all(raw, ['願いの台詞', 'wishLine'])), // 願いを聞かれた時の台詞（長い【聖杯への願い】の代わりに使う）
    aiMade: /^(はい|yes|true|1)/i.test(String(first(raw, ['aiMade', 'AI作成']) || '').trim()), // AIがすべて作ったサンプルデータ（図鑑に「AI作」）
    author: first(raw, ['author', '作者', 'クレジット']) || null, // データ提供者（図鑑・クレジットに表示）
    mask: collectDotted(raw, ['偽装']),
    noModern: /着ない|不可|いいえ|no/i.test(String(first(raw, ['現代の服', 'noModern']) || '')),
    npSpeech: String(first(raw, ['宝具口上', 'npSpeech']) || '').split(/[|｜]/).map((x) => x.trim()).filter(Boolean), // 宝具を解き放つ前の独白・口上（主人公の英霊の、その日の最初の宝具で。DESIGN.md 131節）
    dreamScenes: String(first(raw, ['夢', 'dreams']) || '').split(/[|｜]/).map((x) => x.trim()).filter(Boolean), // マスターが夢で見る英霊の記憶（順に） // 現代の服に着替えない（変装もしない） // 狂化の偽装：本当の口調（偽装.一人称／二人称／語尾／口調／台詞）
    skillParts: collectDotted(raw, ['スキル内訳']), // スキル内訳.鬼種の魔: 天性の魔=A, 怪力=C …（複合スキルの内包スキルを個別に。DESIGN 150節）
    npEffect: collectDotted(raw, ['宝具効果']), // 宝具効果.継続ダメージ: 5% // 召喚進言.森: 台詞 ＝ 召喚場所がその地形なら、陣地を構えるよう進言
    ruling: collectDotted(raw, ['裁定']), // 裁定.流儀: 厳格／温情／興行 ＝ ルーラーの裁定の癖（ruler.js）
    scenes: collectDotted(raw, ['場面']), // 場面.構え／勝った後／退いた後／夜／宝具の前：英霊ごとの固有シーン（svUnique.js・作者 OK 12-16）
    stage: collectDotted(raw, ['演出']), // 演出.<場面>: 地の文（ペルディッカスの装甲が砕ける・在りし日の栄光 など。signature.js）
    npField: collectDotted(raw, ['宝具の場', 'npField']), // 場を作る宝具（名前・日数・追加タグ・除くタグ・誓約） // 英霊固有の仕組み（英雄議事録・カメオ物販など）
    live: collectDotted(raw, ['ライブ']), // ライブ.ミニ／ライブ.劇場／ライブ.台詞.*（live.js）
    turn: parseTurn(raw), // 転機（P5-2）：中盤に一度だけ、英霊の問いに主が答える（turn.js）
    recall: collectDotted(raw, ['追憶', 'recall']), // 追憶.<きっかけ>: 「台詞」 ＝ 生前の出来事に似た状況で、一度だけ語る（reminisce.js）
    gestures: collectDotted(raw, ['仕草', 'gestures']), // 仕草.遭遇: 無言で槍を構えた ＝ 合う台詞が無い時の、言葉でない反応（P2）
    genericLines: !/使わない|なし|no/i.test(String(first(raw, ['汎用台詞', 'genericLines']) || '')), // 汎用台詞: 使わない ＝ 固有の台詞が無い場面は仕草で返す
    patchSources: [...new Set(raw._patchSrc || [])], // 差分を足した人（図鑑のデータ提供とは別）
  });
}

/**
 * 転機（P5-2）の欄を読む。
 *   転機.テーマ／転機.問い／転機.きっかけ（| 区切り・すべて満たした時）／転機.場面（| 区切りで段落）
 *   転機.選択.<名>: 選択肢の文 ／ .説明 ／ .結果 ／ .効果（| 区切り）／ .条件 ／ .成功率 ／ .失敗.結果 ／ .失敗.効果
 *   転機後.台詞.<印>: 転機の後の日常会話の台詞 ／ 転機後.結末.<印>: 結末の文（<印> は「共通」も可）
 */
const TURN_FIELD = { テーマ: 'theme', 問い: 'ask', きっかけ: 'when', 場面: 'scene' };
const TURN_OPT = { 説明: 'desc', 結果: 'result', 効果: 'fx', 条件: 'need', 成功率: 'odds', '失敗.結果': 'failResult', '失敗.効果': 'failFx' };
function parseTurn(raw) {
  const t = { options: {}, after: { lines: {}, ending: {} } }; let any = false;
  for (const [key, vals] of Object.entries(raw)) {
    let m;
    if ((m = key.match(/^転機\.(テーマ|問い|きっかけ|場面)$/))) { t[TURN_FIELD[m[1]]] = splitVariants(vals); any = true; }
    else if ((m = key.match(/^転機\.選択\.([^.]+)(?:\.(.+))?$/))) {
      const o = (t.options[m[1]] ||= { key: m[1] }); const k = m[2] ? TURN_OPT[m[2]] || m[2] : 'label';
      o[k] = splitVariants(vals); any = true;
    } else if ((m = key.match(/^転機後\.(台詞|結末)\.(.+)$/))) { t.after[m[1] === '台詞' ? 'lines' : 'ending'][m[2]] = splitVariants(vals); any = true; }
  }
  return any ? t : null;
}

/** 「資料.来歴: …」「資料.スキル.対魔力: …」→ { 来歴: '…', スキル: { 対魔力: '…' } } */
function parseLore(raw) {
  const src = { ...(raw.lore && typeof raw.lore === 'object' ? raw.lore : {}), ...collectDotted(raw, ['資料', 'lore']) };
  const flat = (v) => (Array.isArray(v) ? v.join('｜') : typeof v === 'object' && v ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, flat(x)])) : String(v ?? ''));
  return flat(src);
}

// ---------- 人物像（願い・属性・好き嫌い・日常会話） ----------
/** サーヴァント・マスター共通：願い／願いタグ／方針の好き嫌い／日常会話の固有台詞 */
function parsePersona(raw) {
  const daily = mergeDeep(normalizeNestedLines(raw.daily), collectDotted(raw, ['日常', 'daily']));
  return {
    wish: first(raw, ['wish', '願い']) || '',
    wishTags: splitList(raw.wishTags ?? all(raw, ['願いタグ', 'wishTags'])),
    likes: splitList(raw.likes ?? all(raw, ['好む方針', 'likes'])),
    dislikes: splitList(raw.dislikes ?? all(raw, ['嫌う方針', 'dislikes'])),
    daily, // { 信頼: [...], 食事: [...], ... }（段階名 or 話題名）
    ...parseProfile(raw),
  };
}

/** 好物・嫌いなもの・趣味・所属・思考回路（全キャラ共通） */
function parseProfile(raw) {
  return {
    favorites: [...new Set([...splitList(raw.favorites ?? all(raw, ['好物', '好きなもの', 'favorites'])), ...Object.values(collectDotted(raw, ['好物'])).flat().flatMap((x) => splitList(x))])],
    favKinds: collectDotted(raw, ['好物']), // 好物.食べ物／好物.品物／好物.趣味／好物.話題（好きなものの種類）
    hates: splitList(raw.hates ?? all(raw, ['嫌いなもの', '苦手', 'hates'])),
    hobbies: splitList(raw.hobbies ?? all(raw, ['趣味', 'hobbies'])),
    affiliation: first(raw, ['affiliation', '所属']) || '',
    affilTags: splitList(raw.affilTags ?? all(raw, ['所属タグ', 'affilTags'])),
    thinking: first(raw, ['thinking', '思考', '思考回路']) || null,
    way: first(raw, ['way', '流儀']) || null, // マスターの流儀（正々堂々／冷徹／良心／復讐／探究／生存。無ければ内面などから決まる）
    // ---- 人物描写・親愛・地の利・成長（全キャラ共通） ----
    appearance: first(raw, ['appearance', '容姿', '外見']) || '',
    gender: first(raw, ['gender', '性別']) || '',
    favTerrain: splitList(raw.favTerrain ?? all(raw, ['得意地形'])),
    favWeather: splitList(raw.favWeather ?? all(raw, ['得意天候'])),
    aptitude: splitList(raw.aptitude ?? all(raw, ['素質'])),        // マスターの素質：魔術／武術／策謀／隠密
    teach: splitList(raw.teach ?? all(raw, ['指導'])),               // 英霊の指導できる分野
    forte: splitList(raw.forte ?? all(raw, ['得意技能'])),          // マスターの技能を手伝える技能（空なら core/skills.js forteOf が自動で決める）
    obsession: first(raw, ['obsession', '執着']) || null,           // 強い／普通／弱い
    romance: first(raw, ['romance', '恋愛']) || null,               // 可／不可（未設定なら年齢などから）
    fame: first(raw, ['fame', '知名度']) || null,
    disciple: first(raw, ['disciple', '師事']) || null,           // 歓迎／普通／厳しい／拒否（弟子入りの受け入れ）                   // 低／中／高／極（外見・得物の知られ方）
    formation: first(raw, ['formation', '隊列']) || null,          // マスター前衛 ／ 英霊前衛（英霊の好み）
    strategy: splitList(raw.strategy ?? all(raw, ['戦略タイプ', 'strategy'])), // 正面決戦／迎撃／遠距離／奇襲／情報戦／外交／持久／謀略（最大2つ）
    support: parseRank(first(raw, ['support', '支援']) ?? '') ?? null, // マスターを強化する力（ランク）
  };
}

// ---------- 召喚・契約時の応答 ----------
/** 「契約応答.願いは: +6|「…」|「…」」 → { 願いは: { delta: 6, lines: [...] } } */
function parseContractTalk(raw) {
  const out = {};
  const src = { ...normalizeNestedLines(raw.contractTalk), ...collectDotted(raw, ['契約応答', 'contractTalk']) };
  for (const [q, arr] of Object.entries(src)) {
    const list = Array.isArray(arr) ? arr : [];
    const num = list.find((x) => /^[+\-－＋]?\d+$/.test(toHalf(x).replace('－', '-').replace('＋', '+')));
    out[q] = { delta: num !== undefined ? Number(toHalf(num).replace('－', '-').replace('＋', '+')) : null, lines: list.filter((x) => x !== num) };
  }
  return out;
}

// ---------- 真名推理（看破）データ ----------
const WEIGHT_LABELS = { contact: ['接触'], battle: ['交戦'], np: ['宝具'], trace: ['痕跡'], rumor: ['噂'], sense: ['気配'], declare: ['名乗り'] };
const CLUE_TIERS = { early: ['序盤', 'early'], mid: ['中盤', 'mid'], late: ['終盤', 'late'] };
/**
 * 仮称・雰囲気・推理難度・推理重み・手がかり（段階別）・弱点・対策・看破ボーナス・名乗り傾向。
 * 書かれていない項目は null / 空のまま（intel.js が既定値で補う）。
 */
function parseDeduction(raw) {
  const d = raw.deduction && typeof raw.deduction === 'object' ? raw.deduction : {};
  // 推理重み: 「接触1.0 交戦1.2 宝具1.6」
  let weights = d.weights || null;
  const wLine = all(raw, ['推理重み']).join(' ');
  if (!weights && wLine) {
    weights = {};
    for (const [k, names] of Object.entries(WEIGHT_LABELS)) {
      const m = toHalf(wLine).match(new RegExp(`${names[0]}\\s*[:：]?\\s*(\\d+(?:\\.\\d+)?)`));
      if (m) weights[k] = Number(m[1]);
    }
  }
  // 手がかり: 「手がかり.序盤: …|…」 / JSON clues:{early:[],mid:[],late:[]}
  const dotted = collectDotted(raw, ['手がかり', 'clues']);
  const jsonClues = d.clues || raw.clues || {};
  const clues = {};
  for (const [tier, names] of Object.entries(CLUE_TIERS)) {
    clues[tier] = [
      ...splitVariants(jsonClues[tier] || []),
      ...names.flatMap((n) => dotted[n] || []),
    ].flatMap((x) => String(x).split(/[,，]/)).map((x) => x.trim()).filter(Boolean); // 「,」区切りの手がかりも1つずつに
  }
  // 看破ボーナス: 「宝具対策30 弱点攻撃10」
  let revealBonus = d.revealBonus || null;
  const bLine = toHalf(all(raw, ['看破ボーナス']).join(' '));
  if (!revealBonus && bLine) {
    revealBonus = {};
    const g = bLine.match(/宝具対策\s*[:：]?\s*(\d+)/); if (g) revealBonus.npGuard = Number(g[1]);
    const c = bLine.match(/弱点攻撃\s*[:：]?\s*(\d+)/); if (c) revealBonus.counter = Number(c[1]);
  }
  const diff = d.difficulty ?? first(raw, ['推理難度', 'difficulty']);
  return {
    alias: d.alias || first(raw, ['仮称', '通り名', 'alias']) || null,
    epithet: (d.epithet || first(raw, ['呼び名', '接頭辞', 'epithet']) || '').replace(/の?(セイバー|ランサー|アーチャー|ライダー|キャスター|アサシン|バーサーカー|ルーラー|アヴェンジャー|シールダー|ムーンキャンサー|アルターエゴ|フォーリナー|プリテンダー)$/, '').trim() || null, // 「黒炎のセイバー」→「黒炎」（後ろにクラス名を付けて呼ぶので）
    aura: d.aura || first(raw, ['雰囲気', 'aura']) || null,
    difficulty: diff !== undefined && diff !== null && diff !== '' ? Number(diff) : null,
    weights,
    clues,
    weakness: d.weakness || first(raw, ['弱点', 'weakness']) || null,
    counter: d.counter || first(raw, ['対策', 'counterplay']) || null,
    weakTags: splitList(d.weakTags ?? all(raw, ['弱点タグ', 'weakTags'])),
    revealBonus,
    nameDeclare: d.nameDeclare || first(raw, ['名乗り', 'nameDeclare']) || null,
    revealScene: splitVariants(d.revealScene || all(raw, ['看破演出', 'revealScene'])),
    decoys: [].concat(d.decoys ?? all(raw, ['誤認候補', 'decoys'])).flatMap((x) => String(x).split(/[|,、，]/)).map((x) => x.trim()).filter(Boolean),
  };
}

// ---------- マスター ----------
const PROF_LABELS = {
  magic: ['魔術'], scheme: ['策謀'], ambush: ['奇襲'], terrain: ['環境利用'], body: ['体術'], observe: ['観察'],
};
export function normalizeMaster(raw, i = 0, warnings = []) {
  const name = first(raw, ['name', '名前', '氏名']) || `マスター${i + 1}`;
  const id = slug(first(raw, ['id', 'ID']) || name, i);
  const circuitSrc = raw.circuits && typeof raw.circuits === 'object'
    ? raw.circuits
    : extractLabeledRanks(all(raw, ['魔術回路', 'circuits']).join(' '), { quality: ['質'], quantity: ['量'] });
  const profSrc = raw.proficiency && typeof raw.proficiency === 'object'
    ? raw.proficiency
    : extractLabeledRanks(all(raw, ['練度', 'proficiency']).join(' '), PROF_LABELS);

  const prof = {}; const profRanks = {};
  for (const k of Object.keys(PROF_LABELS)) {
    const def = k === 'observe' ? 2 : 1; // 観察は未記入なら D 扱い
    prof[k] = parseRank(profSrc[k]) ?? def; profRanks[k] = profSrc[k] || (k === 'observe' ? 'D' : 'E');
  }
  const circuits = {
    quality: parseRank(circuitSrc.quality) ?? 2, quantity: parseRank(circuitSrc.quantity) ?? 2,
    qualityRank: circuitSrc.quality || 'D', quantityRank: circuitSrc.quantity || 'D',
  };
  if (!raw.circuits && !all(raw, ['魔術回路']).length) warnings.push(`[${name}] 魔術回路が未設定 → 質D 量D 扱い`);

  const tone = raw.tone && typeof raw.tone === 'object' ? raw.tone : {};
  const master = {
    kind: 'master',
    id, name,
    servantId: first(raw, ['servantId', 'サーヴァント', '契約']) || null,
    magecraft: first(raw, ['magecraft', '魔術系統']) || '不明',
    element: first(raw, ['element', '魔術属性']) || null,             // 地／水／火／風／空／架空元素／虚数（「水（眠っている）」は素質のある一般人）
    soulOrigin: first(raw, ['soulOrigin', '起源']) || null, // 断絶／守護／探求…（魂の性質）
    magicBase: first(raw, ['magicBase', '魔術基盤']) || null,       // 西洋の理論魔術／東洋の思想魔術／信仰と祈り／土着のまじない／実用の魔術（無ければ系統から。core/mystic.js）
    traits: Array.isArray(raw.traits) ? raw.traits : splitList(first(raw, ['traits', '魔術特性']) || ''), // 魔術特性（強化・流動…）
    crest: first(raw, ['crest', '魔術刻印']) || null,                // 刻印の系統（無ければ刻印なし）
    familyMagic: first(raw, ['familyMagic', '家系の魔術']) || null,  // 「西洋の理論魔術／錬金術」
    skillPts: raw.skillPts && typeof raw.skillPts === 'object' ? raw.skillPts : first(raw, ['skillPts', '技能ポイント']) == null ? null : Object.fromEntries(splitList(first(raw, ['skillPts', '技能ポイント']) || '').map((x) => x.match(/^(.+?)\s*[+＋]\s*(\d+)$/)).filter(Boolean).map((m) => [m[1].trim(), Number(m[2])])), // 技能に割り振ったポイント（無ければ null＝キャラシートから自動）
    ability: first(raw, ['ability', '異能']) || null,
    tokugi: Array.isArray(raw.tokugi) ? raw.tokugi : parseTokugi(first(raw, ['tokugi', '特技'])), // 特技（キャラメイクの46スキルから。技能の元。core/skills.js）
    sealed: /^(はい|yes|true|1)/i.test(String(first(raw, ['sealed', '封印指定']) || '')), // 協会の封印指定を受けている
    race: first(raw, ['race', '種族']) || '人間',                  // 人間／ホムンクルス
    roleDetail: Object.fromEntries(splitList(first(raw, ['roleDetail', '追加ロールの詳細']) || '').map((x) => x.split(/[=＝]/).map((y) => y.trim())).filter((x) => x.length === 2)), // 学生=高校・運動部 など
    art: parseArt(first(raw, ['art', '戦闘術', '流派'])), // 戦闘術（core/arts.js）
    artApt: parseApt(first(raw, ['artApt', '武術の素養'])), // 武術の素養（0〜3。無ければ createGame で体術から）
    artXp: Number(first(raw, ['artXp', '武術の経験']) || 0) || 0, // 武術の経験（引き継ぎ）
    weapon: (() => { const w = first(raw, ['weapon', '得物']); if (!w) return null; return ITEMS[w] ? w : Object.keys(ITEMS).find((k) => ITEMS[k].name === w) || null; })(), // 最初の武器
    realAge: Number(first(raw, ['realAge', '稼働年数']) || 0) || null,                // 魔眼（未来視）／念動／特異体質（再生）…
    circuits, prof, profRanks,
    terrainTags: splitList(raw.terrainTags ?? all(raw, ['得意地形'])),
    personality: first(raw, ['personality', '性格']) || '標準',
    speech: first(raw, ['話し方']) || null, // 話し方の型（作者 OK 12-17。無ければキャラシートから：masterSheet.speechOf）
    speechTrue: first(raw, ['素の話し方']) || null, // 話し方の二面性（絆が深まると、こちらに変わる）
    core: first(raw, ['本性']) || null, // 本性（無ければキャラシートから：masterSheet.coreOf）
    core2: first(raw, ['本性の二段目']) || null, // 本性の二段目（一部の主人公だけ）
    body: first(raw, ['体の状態']) || null, // なし／傷／病／欠け
    trueWish: first(raw, ['本当の願い']) || null, // 隠れた願い（無ければ、求めるものの2つ目）
    seals: Number(first(raw, ['seals', '令呪']) ?? 3) || 3,
    homeId: first(raw, ['homeId', '拠点']) || null,
    alignment: first(raw, ['alignment', '属性']) || '中立・中庸',
    age: Number(String(first(raw, ['age', '年齢']) ?? '').replace(/[^0-9]/g, '')) || null,
    origin: first(raw, ['origin', '出自']) || '正規',              // 正規 / 巻き込まれ
    summon: first(raw, ['summon', '召喚', '召喚形式']) || null,    // 触媒召喚 / 縁召喚 / 偶発召喚（未設定なら自動）
    catalyst: first(raw, ['catalyst', '触媒']) || '',
    dailyLife: first(raw, ['dailyLife', '生活', '仕事']) || null,     // 学生 / 会社員 / なし（昼に日常生活がある）
    keepDaily: /^(はい|yes|true|続ける)/i.test(String(first(raw, ['keepDaily', '日常を続ける']) || '')), // あえて日常を続ける
    role: first(raw, ['role', '役職']) || null,                      // 土地の管理者 / 傭兵 / 名門の当主 …
    birthplace: first(raw, ['birthplace', '出身地']) || '',
    ...parsePersona(raw),
    tone: {
      firstPerson: tone.firstPerson || first(raw, ['一人称']) || '私',
      secondPerson: tone.secondPerson || first(raw, ['二人称']) || 'あなた',
      endings: splitVariants(tone.endings || first(raw, ['語尾']) || 'だ'),
      styleTags: splitList(tone.styleTags || all(raw, ['口調'])),
    },
    dialogueParts: mergeDeep(normalizeNestedLines(raw.dialogueParts), collectDotted(raw, ['dialogue', '台詞'])),
    // 引き継いだマスター（前の聖杯戦争の記録から）：持ち物・成長・経験・前の英霊・記憶
    carryItems: splitList(all(raw, ['持ち物', 'carryItems']).join(',')),
    carryGrowth: Object.fromEntries(splitList(first(raw, ['成長', 'carryGrowth']) || '').map((x) => x.match(/^(\w+)\s*\+?\s*([\d.]+)$/)).filter(Boolean).map((m) => [m[1], Number(m[2])])),
    veteran: first(raw, ['経験', 'wars']) ? {
      wars: Number(first(raw, ['経験', 'wars'])) || 0,
      prev: (() => { const p = String(first(raw, ['前の英霊']) || '').split('|'); return p[0] ? { id: p[0].trim(), name: p[1] || '', cls: p[2] || '', bond: Number(p[3]) || 0, lover: /はい|true/.test(p[4] || '') } : null; })(),
      memories: splitVariants(all(raw, ['記憶']).join('|')),
      vetId: first(raw, ['記録ID']) || null,
    } : null,
    memo: all(raw, ['memo', 'メモ', '概要']).join('\n'),
  };
  // キャラシート（能力10項目・役割・追加ロール・運命・ビッグファイブ・類型・求めるもの・恐怖症・パーク）があれば、
  // そこからゲームの値を裏で計算する（直接書いた練度・性格・思考・生活はそのまま）
  const sheet = parseSheet(raw, first, all);
  const out = applySheet(master, sheet, { prof: all(raw, ['練度', 'proficiency']).length ? profSrc : {}, personality: first(raw, ['personality', '性格']), thinking: first(raw, ['thinking', '思考', '思考回路']), dailyLife: first(raw, ['dailyLife', '生活', '仕事']) });
  for (const [key, v] of Object.entries(raceOf(out)?.prof || {})) if (out.prof[key] != null) out.prof[key] = Math.round(Math.max(1, Math.min(5.5, out.prof[key] + v)) * 100) / 100; // 種族
  out.elementDormant = /眠/.test(out.element || ''); // 素質のある一般人：属性はまだ眠っている
  for (const [key, v] of Object.entries(MY.profBonus(out))) if (out.prof[key] != null) out.prof[key] = Math.round(Math.min(5.5, out.prof[key] + v) * 100) / 100; // 魔術属性・系統・起源・異能
  for (const [key, v] of Object.entries(out.carryGrowth || {})) if (out.prof[key] != null) out.prof[key] = Math.round(Math.min(5.5, out.prof[key] + v) * 100) / 100; // 前の聖杯戦争での成長
  out.patchSources = [...new Set(raw._patchSrc || [])];
  return withRaw(raw, out);
}

// ---------- 同行者（NPC） ----------
export function normalizeCompanion(raw, i = 0, warnings = []) {
  const name = first(raw, ['name', '名前']) || `同行者${i + 1}`;
  const id = slug(first(raw, ['id', 'ID']) || name, i);
  const profSrc = raw.proficiency && typeof raw.proficiency === 'object'
    ? raw.proficiency : extractLabeledRanks(all(raw, ['練度']).join(' '), PROF_LABELS);
  const num = (keys) => { const v = first(raw, keys); return v === undefined || v === '' ? null : Number(v); };
  const masterId = first(raw, ['masterId', '同行', '同行先']) || null;
  if (!masterId) warnings.push(`[${name}] 同行先（マスターID）が未設定です`);
  return {
    kind: 'companion', id, name, masterId,
    role: first(raw, ['role', '役割']) || '同行者',
    age: Number(String(first(raw, ['age', '年齢']) ?? '').replace(/[^0-9]/g, '')) || null,
    prof: { observe: parseRank(profSrc.observe) ?? 2, scheme: parseRank(profSrc.scheme) ?? 1, body: parseRank(profSrc.body) ?? 1 },
    intelMul: num(['intelMul', '情報倍率']),
    watch: num(['watch', '見張り']),
    visibility: num(['visibility', '目立ちやすさ']),
    risk: num(['risk', '被弾リスク']),
    dialogueParts: mergeDeep(normalizeNestedLines(raw.dialogueParts), collectDotted(raw, ['台詞', 'dialogue'])),
    ...parseProfile(raw),
    memo: all(raw, ['memo', 'メモ']).join('\n'),
  };
}

// ---------- 監督役 ----------
export function normalizeOverseer(raw, i = 0) {
  const tone = raw.tone && typeof raw.tone === 'object' ? raw.tone : {};
  return {
    kind: 'overseer',
    id: slug(first(raw, ['id', 'ID']) || `overseer_${i}`, i),
    name: first(raw, ['name', '名前']) || '監督役',
    age: Number(String(first(raw, ['age', '年齢']) ?? '').replace(/[^0-9]/g, '')) || null,
    pattern: first(raw, ['pattern', '暗躍', '裏の顔']) || '自動', // 中立 / 裏マスター / 聖杯狙い / 自動
    stance: first(raw, ['stance', 'スタンス', '人柄']) || null,   // 厳格 / 策謀家 / 苛烈 / 傍観（無ければ性格から）
    title: first(raw, ['title', '肩書き']) || null,              // 神父 / シスター …
    gender: first(raw, ['gender', '性別']) || '',
    affiliation: first(raw, ['affiliation', '所属']) || '聖堂教会',
    affilTags: splitList(raw.affilTags ?? all(raw, ['所属タグ'])),
    personality: first(raw, ['personality', '性格']) || '慎重',
    alignment: first(raw, ['alignment', '属性']) || '秩序・中庸',
    prof: (() => { const ps = extractLabeledRanks(all(raw, ['練度']).join(' '), PROF_LABELS); return Object.fromEntries(Object.keys(PROF_LABELS).map((k) => [k, parseRank(ps[k]) ?? 3])); })(),
    circuits: (() => { const c = extractLabeledRanks(all(raw, ['魔術回路']).join(' '), { quality: ['質'], quantity: ['量'] }); return { quality: parseRank(c.quality) ?? 3, quantity: parseRank(c.quantity) ?? 3, qualityRank: c.quality || 'C', quantityRank: c.quantity || 'C' }; })(),
    tone: { firstPerson: tone.firstPerson || first(raw, ['一人称']) || '私', endings: splitVariants(tone.endings || first(raw, ['語尾']) || 'だ') },
    homeId: first(raw, ['homeId', '拠点']) || null,
    memo: all(raw, ['memo', 'メモ']).join('\n'),
  };
}

// ---------- ロケーション ----------
export function normalizeLocation(raw, i = 0, warnings = []) {
  const name = first(raw, ['name', '名前', '名称']) || `無名の地${i + 1}`;
  const id = slug(first(raw, ['id', 'ID']) || name, i);
  // 霊地: 「中霊地」 or 「通常〜中霊地」（範囲指定ならマップ生成時に抽選）
  const ley = String(first(raw, ['leyline', '霊地', '霊地の格']) || '通常');
  const range = ley.split(/[〜~\-－]/).map((x) => normalizeLeyline(x.trim()));
  const spawn = String(first(raw, ['spawn', '出現']) || '');
  return {
    kind: 'location',
    id, name,
    tags: splitList(raw.tags ?? all(raw, ['タグ', 'tags'])),
    leylineRange: range.length > 1 ? range : [range[0], range[0]],
    required: /必須/.test(spawn) || raw.required === true,
    weight: Number((spawn.match(/重み\s*(\d+(?:\.\d+)?)/) || [])[1] ?? raw.weight ?? 1),
    descriptions: splitVariants(raw.descriptions || all(raw, ['描写', 'descriptions'])),
    memo: all(raw, ['memo', 'メモ']).join('\n'),
  };
}
function normalizeLeyline(s) {
  if (/大/.test(s)) return '大霊地';
  if (/中/.test(s)) return '中霊地';
  if (/小/.test(s)) return '小霊地';
  return '通常';
}

// ---------- 差分データ（[サーヴァント差分]）（P2） ----------
// ID が同じ元のデータに、差分に書いた項目だけを足す・上書きする。元の文章（資料.*）は差分では変えられない。
//   台詞の欄（dialogue.* 日常.* 追憶.* 仕草.* 召喚台詞.* デート台詞.* 願いの台詞・夢）…… 追加（元の台詞に足す）
//   「上書き.<項目>: …」…… その項目を差し替える（台詞もこれで置き換えられる）
//   そのほかの項目 …… 上書き
//   「差分の出どころ: ユーザー追加」…… 誰が足したか（図鑑のデータ提供とは別に記録）
const PATCH_APPEND = /^(dialogue|台詞|掛け合い|場面|日常|daily|追憶|仕草|gestures|召喚台詞|summonLines|デート台詞|dateLines|契約応答|log|ログ|転機後)\.|^交代人格\.(日常|追憶|台詞|名乗り)(\.|$)|^(願いの台詞|wishLine)$/;
const PATCH_JOIN = new Set(['夢', 'dreams', '宝具口上', 'npSpeech']); // 「|」区切りの1行で書く欄は、つないで足す
const PATCH_LOCKED = /^(資料|lore)(\.|$)|^(ID|id|_type|_line)$/;
const PATCH_META = ['差分の出どころ', 'patchSource'];
/** 生のデータ（キー: [値…]）に差分を重ねた、新しい生のデータを返す（元は変えない） */
export function mergePatchRaw(base, patch, warnings = [], label = '') {
  const out = { ...base, _patchSrc: [...(base._patchSrc || [])] };
  const src = first(patch, PATCH_META);
  if (src) out._patchSrc.push(String(src).trim());
  for (const [key0, vals] of Object.entries(patch)) {
    if (key0.startsWith('_') || PATCH_META.includes(key0)) continue;
    const over = key0.startsWith('上書き.');
    const key = over ? key0.slice(4) : key0;
    if (PATCH_LOCKED.test(key)) { if (!/^(ID|id)$/.test(key)) warnings.push(`[差分 ${label}] 「${key}」は元の文章なので、差分では変えません`); continue; }
    const add = [].concat(vals);
    if (over) out[key] = add;
    else if (PATCH_JOIN.has(key) && out[key]) out[key] = [[...[].concat(out[key]), ...add].join('|')];
    else if (PATCH_APPEND.test(key)) out[key] = [...[].concat(out[key] ?? []), ...add];
    else out[key] = add;
  }
  return out;
}
const rawOf = (x) => x?._raw;
const withRaw = (raw, obj) => Object.defineProperty(obj, '_raw', { value: raw, enumerable: false }); // セーブ（JSON）には入らない
/**
 * 差分を、すでに読み込んだサーヴァントに当てる（別のテキスト欄に書いた差分にも効くように）。
 * 当たらなかった差分（元が無いID）は警告にする。返り値：当てた件数
 */
export function applyPatches(data, patches = [], warnings = data.warnings || []) {
  let n = 0;
  for (const p of patches) {
    const list = p.type === 'master' ? data.masters : data.servants;
    const id = slug(first(p.raw, ['ID', 'id']), 0);
    const idx = (list || []).findIndex((x) => x.id === id);
    if (!id || idx < 0 || !rawOf(list[idx])) { warnings.push(`差分：ID「${id || '（なし）'}」の${p.type === 'master' ? 'マスター' : 'サーヴァント'}が見つからないので、無視しました`); continue; }
    const raw = mergePatchRaw(rawOf(list[idx]), p.raw, warnings, id);
    list[idx] = p.type === 'master' ? normalizeMaster(raw, idx, warnings) : normalizeServant(raw, idx, warnings);
    n++;
  }
  return n;
}

// ---------- 入口 ----------
/**
 * テキスト（またはJSON文字列）を読み込み、種類ごとに分類して返す。
 * @param {string} text
 * @param {'servant'|'master'|'location'|null} defaultType 見出しが無いときの種類
 */
export function parseSettings(text, defaultType = null) {
  const result = { servants: [], masters: [], locations: [], companions: [], overseers: [], patches: [], warnings: [], errors: [] };
  // 区切りの表記揺れ：「┃」「｜」（全角）も「|」として読む
  const trimmed = String(text || '').replace(/[┃｜│]/g, '|').trim();
  if (!trimmed) return result;

  let raws = [];
  // 「[サーヴァント]」のような見出しで始まるテキストをJSONと誤認しないよう、「{」か「[{」「[]」で始まる時だけJSON扱い
  if (trimmed.startsWith('{') || /^\[\s*[{\]]/.test(trimmed)) {
    try {
      const json = JSON.parse(trimmed);
      if (Array.isArray(json)) raws = json.map((x) => ({ ...x, _type: x.type || x.kind || defaultType }));
      else {
        for (const [key, type] of [['servants', 'servant'], ['masters', 'master'], ['locations', 'location'], ['companions', 'companion'], ['overseers', 'overseer']]) {
          (json[key] || []).forEach((x) => raws.push({ ...x, _type: type }));
        }
      }
    } catch (e) {
      result.errors.push(`JSONの読み込みに失敗: ${e.message}`);
      return result;
    }
  } else {
    raws = parseTextBlocks(trimmed, defaultType);
  }

  raws.forEach((raw, i) => {
    const type = SECTION_ALIASES[raw._type] || raw._type;
    if (type === 'servant') result.servants.push(normalizeServant(raw, result.servants.length, result.warnings));
    else if (type === 'master') result.masters.push(normalizeMaster(raw, result.masters.length, result.warnings));
    else if (type === 'location') result.locations.push(normalizeLocation(raw, result.locations.length, result.warnings));
    else if (type === 'companion') result.companions.push(normalizeCompanion(raw, result.companions.length, result.warnings));
    else if (type === 'overseer') result.overseers.push(normalizeOverseer(raw, result.overseers.length));
    else if (type === 'servantPatch' || type === 'masterPatch') result.patches.push({ type: type === 'masterPatch' ? 'master' : 'servant', raw });
    else result.warnings.push(`種類の分からないブロックを無視しました（${raw._line ? raw._line + '行目付近' : i + 1 + '件目'}）`);
  });
  // 同じテキストの中の差分は、ここで当てる（当たらないものは patches に残し、呼ぶ側で他の欄のデータに当てる）
  if (result.patches.length) {
    const rest = [];
    for (const p of result.patches) {
      const list = p.type === 'master' ? result.masters : result.servants;
      const id = slug(first(p.raw, ['ID', 'id']), 0);
      if (list.some((x) => x.id === id)) applyPatches(result, [p], result.warnings); else rest.push(p);
    }
    result.patches = rest;
  }
  return result;
}
