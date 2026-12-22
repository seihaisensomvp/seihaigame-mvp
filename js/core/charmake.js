// =============================================================
// charmake.js — キャラメイク（主人公マスターの作成）の手順とダイス。DOMには触れない。
//   TRPGのキャラシートのように、順番にダイスを振って埋めていく。
//   ダイスの目は d100 → ランク（E:1〜20 D:21〜40 C:41〜60 B:61〜80 A:81〜100）。
//   振り直しは全体で3回まで（運がB以上なら+1）。どこにもAが無ければ1つだけAにできる（救済）。
// =============================================================
import { RNG, randomSeedString } from './rng.js';
import { WISH_GROUPS } from '../data/wishGroups.js';
import { PARAMS, EXTRA_ROLES, ROLE_BONUS_CAP, FATES, BIG5, ARCHETYPES, DESIRES, FEARS, PERKS, RAW_SKILLS } from '../data/masterSheet.js';
import { ELEMENTS, ELEMENT_ROLL, MAGECRAFT_FX, ORIGINS, ABILITIES } from '../data/mystic.js';
import { SEALED, BACKSTORY } from '../data/fate.js';
import { RACES } from '../data/race.js';
import { ROLE_DETAIL, WEAPON_SETS } from '../data/roleDetail.js';
import { artFromSkills, artLabel, aptFromParams } from './arts.js';
import { ART_APT } from '../data/arts.js';
import { ITEMS } from '../data/equipment.js';
import { BASES, BASE_NAMES, BASE_WEIGHT, FAMILY_MAGIC, INHERIT, SYSTEM_TRAITS, TRAIT_FIT, TRAIT_NAMES, TRAIT_COUNT, ELEMENT_ROLL2, AVERAGE_ONE, CREST } from '../data/magecraft.js';
import { pointParts } from './skills.js';

export const rankOf100 = (n) => (n >= 81 ? 'A' : n >= 61 ? 'B' : n >= 41 ? 'C' : n >= 21 ? 'D' : 'E');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ---------- 表 ----------
export const FAMILIES = [
  { key: '名門の魔術家', mod: { 家: 30, 金: 15, 回路質: 20, 回路量: 15, 役割: 30 }, note: '代々続く魔術の家。期待と重圧を背負って育った' },
  { key: '魔術家の傍流', mod: { 家: 10, 回路質: 10, 回路量: 5, 役割: 15 }, note: '本家の陰に隠れた分家筋' },
  { key: '魔術使いの家系', mod: { 巧: 10, 金: -10, 回路質: 5, 役割: 5 }, note: '魔術を「道具」として使う、実利の家' },
  { key: '一般家庭', mod: { 回路質: -20, 回路量: -15, 役割: -30, 魅: 5, 心: 5 }, note: '魔術とは無縁のはずの、普通の家' },
  { key: '没落した名家', mod: { 家: 15, 金: -25, 回路質: 5, 心: 5, 役割: 10 }, note: 'かつての栄光と、今の貧しさ' },
  { key: '出自不明', mod: { 運: 10 }, note: '自分の生まれを、誰も教えてくれなかった' },
];
export const BIRTHPLACES = ['日本・この街', '日本・京都', '日本・東北の山村', '日本・九州の港町', '日本・東京', 'イギリス・ロンドン', 'ドイツ・ミュンヘン', 'イタリア・ローマ', '中国・上海', 'アメリカ・ボストン', '北欧・ノルウェー', 'インド・ベナレス', '不明（気づけば日本にいた）'];
export const AGES = [
  { key: '少年少女', min: 15, max: 17 }, { key: '少年少女', min: 15, max: 17 },
  { key: '若者', min: 18, max: 29 }, { key: '若者', min: 18, max: 29 },
  { key: '壮年', min: 30, max: 49 }, { key: '老練', min: 50, max: 72 },
];
export const MAGECRAFT = {
  魔術師: ['錬金術', '宝石魔術', '結界術', '降霊術', 'ルーン魔術', '風水術', '陰陽道', '強化魔術', '変化の魔術', '死霊術'],
  魔術使い: ['強化魔術', '魔術使い（銃器・爆薬併用）', '使い魔の術', '呪符術'],
  非魔術師: ['なし'],
};
export const NAMES = { // 名前の表（作者 12-21：同じ姓が重なりやすかったので広げた）
  sei: ['桐生', '御影', '神楽坂', '朝霧', '真壁', '久世', '有栖川', '白石', '早瀬', '綾瀬', '鷹宮', '水城', '黒川', '藤堂', '柊木', '九条', '天城', '日向',
    '雨宮', '一ノ瀬', '如月', '東雲', '氷室', '月岡', '小鳥遊', '宗像', '結城', '榊', '鳴海', '皆川', '若宮', '水無瀬', '高峰', '佐伯', '宮代', '篠原', '葛城', '七瀬',
    '千堂', '伊吹', '真田', '鏑木', '望月', '三条', '秋月', '橘', '芹沢', '北条', '楠', '鈴鹿', '瀬名', '五十嵐', '南雲', '相楽', '倉橋', '桜庭', '不破', '蓮見', '神崎', '御剣'],
  男: ['蒼真', '迅', '湊', '玲', '律', '隼人', '恭介', '仁', '透', '慧', '颯',
    '悠真', '蓮', '陸', '大和', '誠', '樹', '朔', '奏太', '拓海', '航', '晴臣', '征士郎', '尚', '宗一郎', '碧', '譲', '昴', '鷹臣', '和真'],
  女: ['紗夜', '澪', '詩織', '千尋', '朱音', '凛', '雫', '葵', '琴音', '遥', '真白',
    '結衣', '美月', '沙織', '楓', '菫', '小夜子', '千景', '環', '玲奈', 'すず', '椿', '茜', '花音', '唯', '灯', '美琴', '綾乃', '紬', '咲良'],
  その他: ['ユウ', 'ミナト', 'アオイ', 'ヒカル', 'レイ', 'カナタ', 'ナギ', 'ソラ', 'ハル', 'ミコト', 'チアキ', 'ユキ'],
};
export const FIRST_PERSON = { 男: ['俺', '僕', '私'], 女: ['私', 'わたし', 'あたし'], その他: ['私', '僕', '自分'] };
const ALIGN_LAW = ['秩序', '中立', '混沌']; const ALIGN_GOOD = ['善', '中庸', '悪'];
/** パークのもとになる能力（パークのランクに少し乗る） */
const PERK_PARAM = { 武器術: '力', 銃火器: '巧', 隠密: '巧', 変装: '魅', 医術: '知', 生存術: '心', 工作: '巧', 情報処理: '知', 学識: '知', 話術: '魅', 騎乗: '力', 西洋魔術: '魔', 東洋魔術: '魔', 異能: '魔', 生活: '巧', 測量: '知' };
export const perkOfSkill = (skill) => Object.entries(PERKS).find(([, p]) => p.from.some((x) => skill.startsWith(x.replace(/（.*$/, '')) || x.startsWith(skill.replace(/（.*$/, ''))))?.[0] || '生活';

// ---------- 状態 ----------
export const STEPS = ['生まれ', '魔術回路', '能力', '役割', '魔術', '追加ロール', '特技', '運命', '内面', '仕上げ']; // 2026-12-07：魔術の画面を足し、スキル→特技（MAGECRAFT_DRAFT 11-1）
export function newSheet(seed = randomSeedString()) {
  return { seed, rng: new RNG(`charmake::${seed}`), step: 0, rerolls: 3, log: [], d: { params: {}, paramRolls: {}, skills: [], big5: {}, archetypes: [], desires: [], fears: [], extraRoles: [] } };
}
const d100 = (cs) => cs.rng.int(1, 100);
const dN = (cs, n) => cs.rng.int(1, n);
const note = (cs, t) => { cs.log.push(t); };
export const rerollsMax = (cs) => 3 + ((cs.d.params.運 ?? 0) >= 61 ? 1 : 0);
export function useReroll(cs) { if (cs.rerolls <= 0) return false; cs.rerolls--; return true; }
const raceMod = (cs, k) => { const R = RACES[cs.d.race]; return (k === '回路質' ? R?.circuit?.質 : k === '回路量' ? R?.circuit?.量 : R?.params?.[k]) || 0; };
const famMod = (cs, k) => (FAMILIES.find((f) => f.key === cs.d.family)?.mod?.[k] || 0) + raceMod(cs, k); // 種族の上乗せも

// ---------- 各段階のダイス ----------
export function rollBirth(cs) {
  const D = cs.d; const r = cs.rng;
  D.family = FAMILIES[dN(cs, 6) - 1].key;
  const a = AGES[dN(cs, 6) - 1]; D.age = r.int(a.min, a.max); D.ageGroup = a.key;
  D.birthplace = r.pick(BIRTHPLACES);
  D.gender ||= r.pick(['男', '女', '男', '女', 'その他']);
  D.law = ALIGN_LAW[dN(cs, 3) - 1]; D.good = ALIGN_GOOD[dN(cs, 3) - 1];
  const R = RACES[D.race]; if (R?.realAge) D.realAge = r.int(R.realAge[0], R.realAge[1]); else D.realAge = null;
  if (D.race === 'ホムンクルス' && D.age > 29) { D.age = r.int(15, 29); D.ageGroup = D.age <= 17 ? '少年少女' : '若者'; } // 造られた身体は若い姿
  if (D.race === 'ホムンクルス' && ['一般家庭', '魔術使いの家系'].includes(D.family)) D.family = r.pick(['名門の魔術家', '魔術家の傍流', '出自不明']); // 造られた命は、魔術の家が造る
  note(cs, `生まれ：${D.family}（1d6）／ ${D.age}歳 ／ ${D.birthplace} ／ 属性 ${D.law}・${D.good}`);
}
export function randomName(cs) {
  const g = cs.d.gender || 'その他';
  return `${cs.rng.pick(NAMES.sei)} ${cs.rng.pick(NAMES[g] || NAMES.その他)}`;
}
export function rollCircuits(cs) {
  const D = cs.d;
  D.qRoll = clamp(d100(cs) + famMod(cs, '回路質'), 1, 100); D.nRoll = clamp(d100(cs) + famMod(cs, '回路量'), 1, 100);
  D.quality = rankOf100(D.qRoll); D.quantity = rankOf100(D.nRoll);
  note(cs, `魔術回路：質 ${D.qRoll}→${D.quality} ／ 量 ${D.nRoll}→${D.quantity}`);
}
export function rollParam(cs, k) {
  const D = cs.d;
  let v = d100(cs) + famMod(cs, k);
  if (k === '魔') v += Math.round((D.qRoll - 50) * 0.3); // 魔術回路が良いほど魔も伸びやすい
  v = clamp(v, 1, 100); D.paramRolls[k] = v; D.params[k] = v;
}
export function rollParams(cs) { for (const k of Object.keys(PARAMS)) rollParam(cs, k); note(cs, `能力：${Object.entries(cs.d.params).map(([k, v]) => `${k}${rankOf100(v)}`).join(' ')}`); }
/** 役割（魔術師・魔術使い・非魔術師）。magic:true なら魔術（家系の魔術・基盤・系統・属性・特性・刻印・起源）も続けて振る */
export function rollRole(cs, { magic = true } = {}) {
  const D = cs.d;
  const v = clamp(d100(cs) + famMod(cs, '役割') + Math.round((D.qRoll - 50) * 0.4), 1, 100);
  D.roleRoll = v; D.role = v >= 61 ? '魔術師' : v >= 31 ? '魔術使い' : '非魔術師';
  note(cs, `役割：${v}→${D.role}`);
  if (magic) rollMagic(cs);
}
export const FIVE = ['地', '水', '火', '風', '空'];
// ---------- 魔術（MAGECRAFT_DRAFT 第11節）。ダイスは魔術用の乱数（ほかの段階の目を変えない） ----------
const mr = (cs) => (cs.mrng ||= new RNG(`charmake-magic::${cs.seed}`));
const wpick = (rng, w) => { const ks = Object.keys(w).filter((k) => w[k] > 0); let t = rng.float() * ks.reduce((a, k) => a + w[k], 0); for (const k of ks) { t -= w[k]; if (t <= 0) return k; } return ks[ks.length - 1]; };
/** 基盤のダイスの重み（出身地・家系・役割に寄る） */
export function baseWeights(D, withRole = true) {
  const w = Object.fromEntries(BASE_NAMES.map((b) => [b, 1]));
  const add = (o) => { for (const [k, v] of Object.entries(o || {})) w[k] += v; };
  add(BASE_WEIGHT.birthplace.find(([re]) => re.test(D.birthplace || ''))?.[1]);
  add(BASE_WEIGHT.family[D.family]);
  if (withRole) add(BASE_WEIGHT.role[D.role]);
  return w;
}
const isMagusD = (D) => D.role !== '非魔術師';
/** 家系の魔術（名門・傍流・没落・魔術使いの家系＝ある。一般家庭・出自不明＝ない） */
export function rollFamilyMagic(cs) {
  const D = cs.d; const r = mr(cs);
  if (!FAMILY_MAGIC.always.includes(D.family)) { D.familyMagic = null; return; }
  const base = wpick(r, baseWeights(D, false));
  D.familyMagic = { base, system: r.pick(BASES[base].systems) };
}
/** 自分の基盤と専攻（家の系統が7割） */
export function rollOwnMagic(cs) {
  const D = cs.d; const r = mr(cs);
  if (!isMagusD(D)) { D.magicBase = null; D.magecraft = 'なし'; return; }
  if (D.familyMagic && r.chance(INHERIT)) { D.magicBase = D.familyMagic.base; D.magecraft = D.familyMagic.system; return; }
  D.magicBase = wpick(r, baseWeights(D));
  D.magecraft = r.pick(BASES[D.magicBase].systems);
}
/** 基盤を選び直す（専攻がその基盤に無ければ、その基盤の最初の系統へ） */
export function setBase(cs, base) {
  const D = cs.d; if (!BASES[base] || !isMagusD(D)) return;
  D.magicBase = base; if (!BASES[base].systems.includes(D.magecraft)) D.magecraft = BASES[base].systems[0];
}
/** 魔術属性：d100（1〜84 五大元素・85〜91 二重属性・92 アベレージ・ワン・93〜97 架空元素・98〜100 虚数）。系統に合う属性に寄る。非魔術師は回路の質がB以上なら「眠っている」属性を持つ */
export function rollElement(cs) {
  const D = cs.d; const r = mr(cs); const n = r.int(1, 100);
  D.elementRoll = n;
  const kind = ELEMENT_ROLL2.find(([max]) => n <= max)[1];
  const pref = MAGECRAFT_FX[D.magecraft]?.element;
  const five = () => (pref && FIVE.includes(pref) && r.chance(0.5) ? pref : FIVE[r.int(0, 4)]);
  if (!kind) { D.element = five(); if (pref === '虚数' && r.chance(0.3)) D.element = '虚数'; }
  else if (kind === '二重') { const a = five(); let b; do { b = FIVE[r.int(0, 4)]; } while (b === a); D.element = `${a}・${b}`; }
  else D.element = kind;
  D.elementDormant = !isMagusD(D);
  if (D.elementDormant && !['A', 'B'].includes(D.quality)) D.element = null; // 素質の無い一般人は属性を持たない
  D.sealed = !D.elementDormant && ['架空元素', '虚数'].includes(D.element) && r.chance(SEALED.chanceRare); // 稀な属性：封印指定
  D.rolledElement = D.element;
}
export const elementLabel = (D) => (D.element ? `${D.element}${D.elementDormant ? '（眠っている）' : ''}` : 'なし');
/** 稀な人（特性が3つ）：名門の魔術家・アベレージ・ワン・架空元素・虚数・封印指定 */
export const isRare = (D) => D.family === '名門の魔術家' || [AVERAGE_ONE, '架空元素', '虚数'].includes(D.rolledElement) || !!D.sealed;
/** 魔術特性（2つ。稀な人は3つ）。系統に合う特性が出やすい */
export function rollTraits(cs) {
  const D = cs.d; const r = mr(cs);
  const n = isRare(D) ? TRAIT_COUNT.rare : TRAIT_COUNT.normal;
  const fit = SYSTEM_TRAITS[D.magecraft] || [];
  D.traits = []; D.traitRerolled = false;
  while (D.traits.length < n) {
    const pool = (fit.length && r.chance(TRAIT_FIT) ? fit : TRAIT_NAMES).filter((t) => !D.traits.includes(t));
    D.traits.push(r.pick(pool.length ? pool : TRAIT_NAMES.filter((t) => !D.traits.includes(t))));
  }
}
/** 特性を1つだけ選び直す（1回まで） */
export function rerollTrait(cs, i) {
  const D = cs.d; if (D.traitRerolled || !D.traits?.[i]) return false;
  const pool = TRAIT_NAMES.filter((t) => !D.traits.includes(t));
  D.traits[i] = mr(cs).pick(pool); D.traitRerolled = true; return true;
}
/** 魔術刻印：名門の魔術家＝必ず／傍流・没落した名家＝半分。家の系統の刻印 */
export function rollCrest(cs) {
  const D = cs.d; const r = mr(cs);
  const can = isMagusD(D) && D.familyMagic && (CREST.always.includes(D.family) || (CREST.half.includes(D.family) && r.chance(0.5)));
  D.crest = can ? D.familyMagic.system : null;
  D.crestMissed = !D.crest && isMagusD(D) && CREST.half.includes(D.family);
}
/** 起源：魂の根にある性質（1d12） */
export function rollOrigin(cs) { const keys = Object.keys(ORIGINS); cs.d.soulOrigin = keys[mr(cs).int(0, keys.length - 1)]; }
/** 魔術の画面のダイスをまとめて振る */
export function rollMagic(cs) {
  const D = cs.d;
  rollFamilyMagic(cs); rollOwnMagic(cs); rollElement(cs); rollTraits(cs); rollCrest(cs); rollOrigin(cs);
  D.magicRolled = true;
  note(cs, `魔術：${D.familyMagic ? `家系 ${D.familyMagic.system}／` : ''}${D.magicBase ? `${D.magicBase}・${D.magecraft}／` : ''}属性 ${elementLabel(D)}／特性 ${D.traits.join('・')}${D.crest ? '／刻印あり' : ''}`);
}
/** 家名（刻印の文）：「桐生 湊」→ 桐生、「アーサー・グレイ」→ グレイ */
export const familyName = (D) => { const n = String(D.name || ''); return n.includes('・') ? n.split('・').pop() : n.split(/\s+/)[0] || ''; };
/** 技能のポイント（3＋家柄の機会・暮らしの余裕・巡り合わせ・余暇。上限6） */
export const skillPoints = (D) => { const p = effParams(D); return pointParts((k) => (p[k] ?? 0) >= 61, D.extraRoles || []); };
/** スキルに「超能力」「任意の能力」があるか（異能の詳細を決める） */
export const hasAbilitySkill = (cs) => cs.d.skills.some((s) => /^(超能力|任意の能力)/.test(skillName(s)));
export function rollAbility(cs) { const keys = Object.keys(ABILITIES); cs.d.ability = keys[dN(cs, keys.length) - 1]; }
export function syncAbility(cs) {
  if (hasAbilitySkill(cs)) { if (!cs.d.ability) { rollAbility(cs); if (cs.d.role !== '非魔術師' && !cs.d.sealed && cs.rng.chance(SEALED.chanceAbility)) { cs.d.sealed = true; cs.d.sealedByAbility = true; } } }
  else { cs.d.ability = null; if (cs.d.sealedByAbility) { cs.d.sealed = false; cs.d.sealedByAbility = false; } }
}
/** 職業（追加ロール）の能力値の補正の合計。1つの能力値は+15まで（マイナスはそのまま） */
export function roleBonus(roles) {
  const out = {};
  for (const r of roles || []) for (const [k, v] of Object.entries(EXTRA_ROLES[r]?.bonus || {})) out[k] = (out[k] || 0) + v;
  for (const k of Object.keys(out)) out[k] = Math.min(ROLE_BONUS_CAP, out[k]);
  return out;
}
/** 補正を足した能力値（振った値 D.params はそのまま残す） */
export function effParams(D) {
  const b = roleBonus(D.extraRoles); const out = {};
  for (const [k, v] of Object.entries(D.params || {})) out[k] = clamp(v + (b[k] || 0), 1, 100);
  return out;
}
export function rollExtraRole(cs) {
  const keys = Object.keys(EXTRA_ROLES); let k;
  do { k = keys[dN(cs, keys.length) - 1]; } while (cs.d.extraRoles.includes(k));
  cs.d.rolledRole = k; note(cs, `追加ロール（1d18）：${k}`);
}
export function rollSkills(cs) {
  cs.d.skills = [0, 1, 2].map(() => ({ idx: dN(cs, RAW_SKILLS.length) - 1, shift: 0, rank: 0 }));
  for (const s of cs.d.skills) rankSkill(cs, s);
  cs.d.ability = null; syncAbility(cs);
  note(cs, `スキル（1d46×3）：${cs.d.skills.map((s) => skillName(s)).join('・')}${cs.d.ability ? ` ／ 異能：${cs.d.ability}` : ''}`);
}
export const skillName = (s) => RAW_SKILLS[(s.idx + s.shift + RAW_SKILLS.length) % RAW_SKILLS.length];
function rankSkill(cs, s) {
  const perk = perkOfSkill(skillName(s));
  const p = effParams(cs.d)[PERK_PARAM[perk]] ?? 50;
  s.rank = clamp(d100(cs) + Math.round((p - 50) * 0.3), 1, 100);
}
/** 指示書の付記：ダイス目のスキルを上か下に1つずらせる */
export function shiftSkill(cs, i, dir) { const s = cs.d.skills[i]; if (Math.abs(s.shift + dir) <= 1) s.shift += dir; syncAbility(cs); }
export function rollFate(cs) {
  const keys = Object.keys(FATES); const k = keys[dN(cs, keys.length) - 1];
  const sub = (FATES[k].sub || []).map((opts) => opts[dN(cs, opts.length) - 1]);
  cs.d.fate = k; cs.d.fateDetail = sub;
  note(cs, `運命（1d16）：${k}${sub.length ? `（${sub.join('・')}）` : ''}`);
}
export function rollInner(cs) {
  const D = cs.d;
  for (const k of Object.keys(BIG5)) D.big5[k] = dN(cs, 5);
  D.archetypes = [ARCHETYPES[dN(cs, ARCHETYPES.length) - 1]];
  if (dN(cs, 2) === 2) D.archetypes.push(ARCHETYPES[dN(cs, ARCHETYPES.length) - 1]);
  D.desires = [DESIRES[dN(cs, DESIRES.length) - 1]];
  const od = ORIGINS[D.soulOrigin]?.desire?.filter((x) => DESIRES.includes(x)) || [];
  if (od.length && cs.rng.chance(0.4)) { D.desires = [cs.rng.pick(od)]; D.desireFromOrigin = true; } else D.desireFromOrigin = false; // 起源に引かれる
  D.fears = [FEARS[dN(cs, FEARS.length) - 1]];
  if (dN(cs, 6) >= 4) D.fears.push(FEARS[dN(cs, FEARS.length) - 1]);
  D.archetypes = [...new Set(D.archetypes)]; D.fears = [...new Set(D.fears)];
  note(cs, `内面：${D.archetypes.join('・')} ／ 求めるもの：${D.desires.join('・')} ／ 苦手：${D.fears.join('・')}`);
}
export function rerollOne(cs, kind) {
  const D = cs.d;
  if (kind === 'archetype') D.archetypes = [ARCHETYPES[dN(cs, ARCHETYPES.length) - 1]];
  if (kind === 'desire') D.desires = [DESIRES[dN(cs, DESIRES.length) - 1]];
  if (kind === 'fear') D.fears = [FEARS[dN(cs, FEARS.length) - 1]];
}

// ---------- Aの救済 ----------
export function hasA(cs) {
  const D = cs.d;
  return D.quality === 'A' || D.quantity === 'A' || Object.values(effParams(D)).some((v) => v >= 81) || D.skills.some((s) => s.rank >= 81);
}
/** 救済：いずれか1つをAにする（target：'質' / '量' / 能力名 / 'skill:0' など） */
export function rescueA(cs, target) {
  const D = cs.d;
  if (target === '質') { D.qRoll = 85; D.quality = 'A'; } else if (target === '量') { D.nRoll = 85; D.quantity = 'A'; } else if (target.startsWith('skill:')) D.skills[Number(target.slice(6))].rank = 85;
  else D.params[target] = 85;
  D.rescued = target; note(cs, `救済：${target.replace('skill:', 'スキル')}をAに`);
}

/** 隠れた願い（かけら③「表と違う本音」に使う。画面には見せない）：シードから決めるので、同じキャラなら毎回同じ。ほかの賽の目は動かさない（12-22） */
function hiddenDesire(cs) {
  const own = Object.values(WISH_GROUPS).find((g) => g.desires.includes(cs.d.desires[0]));
  const groups = Object.values(WISH_GROUPS).filter((g) => g !== own); const r = new RNG(`hidden::${cs.seed}`);
  return r.pick(r.pick(groups).desires.filter((x) => x.length >= 2));
}

// ---------- 仕上げ：設定テキスト（[マスター]）に書き出す ----------
export function toMasterText(cs) {
  ensureRoleDetails(cs);
  const D = cs.d; const R = (v) => rankOf100(v);
  const perks = {};
  for (const s of D.skills) { const p = perkOfSkill(skillName(s)); perks[p] = Math.max(perks[p] ?? 0, s.rank); }
  // 戦闘術：パーク「武器術」の元のスキル（剣術・槍術・格闘術）から。格闘術の流派はシードで決める（同じキャラなら毎回同じ）
  const hash = [...String(cs.seed)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const art = artFromSkills(D.skills.map((s) => ({ name: skillName(s), rank: s.rank })), (list) => list[hash % list.length]);
  const big = Object.entries(D.big5).map(([k, v]) => `${k.replace(/性|傾向/, '')}${'EDCBA'[v - 1]}`).join(' ');
  const sei = (D.name || '').split(/\s+/)[0];
  const affil = D.role === '非魔術師' ? '一般人' : D.family === '名門の魔術家' ? `魔術協会（${sei}家）` : D.family === '没落した名家' ? `${sei}家（没落）` : D.role === '魔術使い' ? 'フリーランスの魔術使い' : '魔術協会';
  const tags = D.family === '名門の魔術家' ? '魔術協会, 名門魔術家' : D.role === '非魔術師' ? '一般人' : D.role === '魔術使い' ? '魔術使い' : '魔術協会';
  const lines = [
    '[マスター]', `ID: ${D.id || `pc_${cs.seed.toLowerCase()}`}`, `名前: ${D.name || '名無しのマスター'}`, `性別: ${D.gender}`, `年齢: ${D.age}`, `出身地: ${D.birthplace}`,
    D.appearance ? `容姿: ${D.appearance}` : null, `属性: ${D.law}・${D.good}`, `所属: ${affil}`, `所属タグ: ${tags}`,
    D.magicBase ? `魔術基盤: ${D.magicBase}` : null, `魔術系統: ${D.magecraft}`, D.element ? `魔術属性: ${elementLabel(D)}` : null, D.traits?.length ? `魔術特性: ${D.traits.join(', ')}` : null, D.crest ? `魔術刻印: ${D.crest}` : null, D.familyMagic ? `家系の魔術: ${D.familyMagic.base}／${D.familyMagic.system}` : null, D.soulOrigin ? `起源: ${D.soulOrigin}` : null, D.ability ? `異能: ${D.ability}` : null, D.sealed ? '封印指定: はい' : null, D.race && D.race !== '人間' ? `種族: ${D.race}` : null, D.realAge ? `稼働年数: ${D.realAge}` : null, Object.keys(D.roleDetail || {}).length ? `追加ロールの詳細: ${Object.entries(D.roleDetail).map(([k, v]) => `${k}=${v}`).join(', ')}` : null, D.weapon ? `得物: ${ITEMS[D.weapon]?.name || D.weapon}` : null, `魔術回路: 質${D.quality} 量${D.quantity}`,
    `能力: ${Object.entries(effParams(D)).map(([k, v]) => `${k}${R(v)}`).join(' ')}`,
    `役割: ${D.role}`, `追加ロール: ${D.extraRoles.join(', ')}`, `運命: ${D.fate}${D.fateDetail?.length ? `（${D.fateDetail.join('・')}）` : ''}`,
    `ビッグファイブ: ${big}`, `類型: ${D.archetypes.join(', ')}`, `求めるもの: ${D.desires.join(', ')}`, `恐怖症: ${D.fears.join(', ')}`, `本当の願い: ${hiddenDesire(cs)}`,
    `パーク: ${Object.entries(perks).map(([k, v]) => `${k}:${R(v)}`).join(', ')}`,
    `特技: ${D.skills.map((s) => `${skillName(s)}:${R(s.rank)}`).join(', ')}`, // 技能の元（core/skills.js）
    D.skillPts ? `技能ポイント: ${Object.entries(D.skillPts).filter(([, v]) => v > 0).map(([k, v]) => `${k}+${v}`).join(', ') || 'なし'}` : null, // 技能に割り振ったポイント（無ければ自動）
    art ? `戦闘術: ${artLabel(art)}` : null,
    `武術の素養: ${ART_APT.names[aptFromParams(effParams(D), hash, art)]}`, // 隠れた武術の才（DESIGN.md 86節）
    D.wish ? `願い: ${D.wish}` : null, `一人称: ${D.firstPerson || '私'}`, D.speech ? `話し方: ${D.speech}` : null, '令呪: 3',
    D.servantId ? `サーヴァント: ${D.servantId}` : null, D.summon ? `召喚: ${D.summon}` : null,
    D.origin === '巻き込まれ' ? '出自: 巻き込まれ' : null,
    `メモ: ${D.memo || `${D.family}の出身。${FAMILIES.find((f) => f.key === D.family)?.note || ''}`}`,
  ];
  return lines.filter(Boolean).join('\n');
}

// =============================================================
// 名前（日本人風／出身地に合わせる）と、自由記入欄の下書き
// =============================================================
import { REGION_OF_BIRTHPLACE, REGION_NAMES, LOOKS, WISH_TEXT } from '../data/charmakeText.js';
/** 名前を振る。style：'日本' か '出身地' */
export function rollName(cs, style = '日本') {
  const D = cs.d; const g = D.gender || cs.rng.pick(['男', '女']);
  if (style === 'ハーフ') return halfName(cs, g);
  const region = style === '出身地' ? REGION_OF_BIRTHPLACE(D.birthplace) : '日本';
  const T = REGION_NAMES[region];
  if (!T) return `${cs.rng.pick(NAMES.sei)} ${cs.rng.pick(NAMES[g] || NAMES.その他)}`;
  const given = cs.rng.pick(T[g] || T.その他); const fam = cs.rng.pick(T.family);
  return T.order === 'family' ? `${fam} ${given}` : `${given}・${fam}`;
}
/** ハーフの名前（作者 12-21）：外国の名＋日本の姓、または日本の名＋外国の姓。出身地が外国ならその国、日本なら国を1つ選ぶ */
function halfName(cs, g) {
  const bp = REGION_OF_BIRTHPLACE(cs.d.birthplace);
  const T = REGION_NAMES[bp] || REGION_NAMES[cs.rng.pick(Object.keys(REGION_NAMES).filter((k) => REGION_NAMES[k]))];
  if (cs.rng.chance(0.5)) return `${cs.rng.pick(NAMES.sei)} ${cs.rng.pick(T[g] || T.その他)}`;
  const jp = cs.rng.pick(NAMES[g] || NAMES.その他); const fam = cs.rng.pick(T.family);
  return T.order === 'family' ? `${fam} ${jp}` : `${jp}・${fam}`;
}
/** 名前から姓を取り出す（「姓 名」は前、「名・姓」は後ろ） */
export const familyOf = (name = '') => (name.includes('・') ? name.split('・').pop() : name.split(/\s+/)[0]).trim();
export function draftLook(cs) {
  const D = cs.d; const r = cs.rng;
  const hair = RACES[D.race]?.look || r.pick(LOOKS.hair[D.gender] || LOOKS.hair.その他);
  const role = (D.extraRoles || []).find((x) => LOOKS.clothes[x]);
  const money = effParams(D).金 ?? 50;
  const cloth = role ? LOOKS.clothes[role] : money >= 70 ? LOOKS.rich : money <= 25 ? LOOKS.poor : LOOKS.clothes.default;
  const extra = (D.archetypes || []).includes('笑っている人') ? '。いつも口元に笑みを浮かべている' : (D.archetypes || []).includes('風格ある人') ? '。立ち姿に不思議な風格がある' : '';
  return `${hair}に${r.pick(LOOKS.eyes)}。${cloth}を身につけている${extra}`;
}
export function draftWish(cs) {
  const R = RACES[cs.d.race]; if (R?.wish && cs.rng.chance(0.6)) return cs.rng.pick(R.wish);
  const d = cs.d.desires?.[0] || '生き残り';
  return (WISH_TEXT[d] || WISH_TEXT.default).replace('{d}', d);
}
// ---------- 追加ロールの詳細・得物 ----------
/** 詳細のある追加ロールに、まだ決まっていなければダイスで詳細を決める */
export function ensureRoleDetails(cs) {
  const D = cs.d; D.roleDetail ||= {};
  for (const r of D.extraRoles || []) if (ROLE_DETAIL[r] && !ROLE_DETAIL[r][D.roleDetail[r]]) { const ks = Object.keys(ROLE_DETAIL[r]); D.roleDetail[r] = ks[dN(cs, ks.length) - 1]; }
  for (const r of Object.keys(D.roleDetail)) if (!(D.extraRoles || []).includes(r)) delete D.roleDetail[r];
  const kind = fighterKind(D);
  if (kind && !WEAPON_SETS[kind].includes(D.weapon)) D.weapon = WEAPON_SETS[kind][0]; else if (!kind) D.weapon = null;
}
/** 戦う人の種類（得物を選べる）：追加ロールの詳細か、運命「特務」の依頼主から */
export function fighterKind(D) {
  for (const [r, k] of Object.entries(D.roleDetail || {})) { const x = ROLE_DETAIL[r]?.[k]; if (x?.fighter) return x.fighter; }
  const det = (D.fateDetail || []).join('');
  if (D.fate === '特務' && det.includes('執行者')) return '執行者';
  if (D.fate === '特務' && det.includes('教会')) return '代行者';
  return null;
}
/** 追加ロール → 来歴の一文 */
const ROLE_MEMO = { 学生: '学生として学業に励んでいる', 公務員: '公職についている', アウトロー: '法の外に居場所がある', 宗教家: '宗教に身を置いている', 雇われ: '誰かに雇われて働いている', 田舎育ち: '人の少ない土地で育った', 旅人: '旅暮らしをしている', 市民: 'この街に根を下ろして暮らしている', 隠者: '表舞台から姿を消している', 軍人: '軍に籍を置いている', 商人: '商いで生計を立てている', 移民: '他の国からこの国へ移ってきた', 脱獄者: 'かつては囚われの身だった', 遊び人: '楽しいことには目がない', 冒険家: '危険を楽しみ、新しいことに挑むのが好きだ', 門外漢: '属していた輪から外れている', 犯罪者: '人に言えない罪を抱えている', その他: 'どこか普通ではない' };
export function draftMemo(cs) {
  const D = cs.d;
  const fam = FAMILIES.find((f) => f.key === D.family);
  ensureRoleDetails(cs);
  const roles = (D.extraRoles || []).map((r) => ROLE_DETAIL[r]?.[D.roleDetail?.[r]]?.note || ROLE_MEMO[r] || EXTRA_ROLES[r]?.note).filter(Boolean);
  const fate = D.fate ? `${FATES[D.fate].note}${D.fateDetail?.length ? `（${D.fateDetail.join('・')}）` : ''}` : '';
  const combo = backstoryLine(D);
  const R = RACES[D.race];
  return [R?.memo ? R.memo.replace('{family}', D.family).replace('{realAge}', D.realAge || '数') : `${D.family}の出身。${fam?.note || ''}。`, roles.length ? `${roles.join('。')}。` : '', fate ? `そして――${fate}。` : '', combo, D.role === '非魔術師' && !combo.includes('魔術') && !combo.includes('協会') ? '魔術のことは、ほとんど何も知らない。' : ''].filter(Boolean).join('').replace(/。。/g, '。');
}
/** 家系・運命・役割・追加ロール・求めるものの組み合わせで変わる一文 */
export function backstoryLine(D) {
  const det = D.fateDetail || [];
  const ok = (w) => Object.entries(w).every(([k, v]) => (k === 'family' ? D.family === v : k === 'fate' ? D.fate === v : k === 'role' ? D.role === v : k === 'xrole' ? (D.extraRoles || []).includes(v) : k === 'desire' ? (D.desires || []).includes(v) : k === 'sealed' ? !!D.sealed === v : /^d\d$/.test(k) ? det[Number(k[1])] === v : false));
  return BACKSTORY.find((b) => ok(b.when))?.text || '';
}

/**
 * 全部おまかせで作る（作者 12-16）：すべての段階をダイスで決めて、仕上げの画面まで進めたシートを返す。
 * 何度でも作り直せる（振り直しの回数は使わない）。名前の付け方・性別・種族の指定は引き継ぐ
 */
export function autoSheet(keep = {}) {
  const cs = newSheet();
  const D = cs.d;
  cs.nameStyle = keep.nameStyle || '日本';
  if (keep.gender) D.gender = keep.gender;
  if (keep.race) D.race = keep.race;
  rollBirth(cs);
  D.name = rollName(cs, cs.nameStyle); D.nameAuto = true;
  D.firstPerson = (FIRST_PERSON[D.gender] || FIRST_PERSON.その他)[0];
  rollCircuits(cs);
  rollParams(cs); if (D.params.運 >= 61) { cs.rerolls++; cs.luckBonus = true; }
  rollRole(cs, { magic: false }); rollMagic(cs);
  const keys = Object.keys(EXTRA_ROLES); D.chosenRole = keys[dN(cs, keys.length) - 1]; D.extraRoles = [D.chosenRole];
  rollExtraRole(cs); D.extraRoles = [D.chosenRole, D.rolledRole];
  rollSkills(cs); rollFate(cs); rollInner(cs);
  cs.step = STEPS.length - 1;
  D.appearance = draftLook(cs); D.wish = draftWish(cs); D.memo = draftMemo(cs);
  cs.auto = true;
  return cs;
}
