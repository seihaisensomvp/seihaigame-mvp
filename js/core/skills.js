// =============================================================
// skills.js — マスターの技能の段階（0〜4）と、英霊の得意技能・師から教わる技能
//   DESIGN.md 134節・147節・SKILLCHECK_DRAFT 第2〜3節・MASTER_TEXT_DRAFT A・B・G・I・J・K
//   drama.js / engine.js を import しない（循環を避ける）
// =============================================================
import { SKILLS, PERK_FALLBACK, MAGIC_SKILLS, ABILITY_LV, LEARN, FORTE_MAX, FORTE_BY_SKILL, FORTE_BY_TEACH, FORTE_BY_CLASS, SKILL_POINTS } from '../data/skills.js';
import { PERKS } from '../data/masterSheet.js';

const cap4 = (v) => Math.max(0, Math.min(4, v));
const RANK = { E: 1, D: 2, C: 3, B: 4, A: 5, EX: 6 };
const rankV = (s) => { const m = String(s || '').toUpperCase().match(/(EX|[A-E])(\+*)/); return m ? RANK[m[1]] + m[2].length * 0.5 : 3; };
/** 練度の段階：E・D＝0／C＝1／B＝2／A＝3／A+＝4 */
export const profLv = (v) => (v >= 5.5 ? 4 : Math.max(0, Math.floor(v || 0) - 2));
/** 特技のランクの段階：E・D＝1／C＝2／B＝3／A以上＝4 */
export const rankLv = (v) => (v >= 4.75 ? 4 : v >= 3.75 ? 3 : v >= 2.75 ? 2 : 1);

/** 「特技: 料理:B, 盗人の技術:C」を読む → [{ name, rank }] */
export function parseTokugi(text) {
  return String(text || '').split(/[,、，]/).map((x) => x.trim()).filter(Boolean).map((x) => {
    const m = x.match(/^(.+?)\s*[:：]\s*(EX|[A-EＡ-Ｅ][+＋]*)$/i);
    return m ? { name: m[1].trim(), rank: rankV(m[2].replace(/[Ａ-Ｅ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/＋/g, '+')) } : { name: x, rank: 3 };
  });
}
/** マスターの特技。行が無ければ、パークから代わりを1つずつ（前に記録したマスター。MASTER_TEXT_DRAFT B） */
export function tokugiOf(m) {
  if (!m) return [];
  if (m.tokugi?.length) return m.tokugi;
  const perks = m.sheet?.perks || {};
  return Object.entries(perks).map(([p, v]) => {
    let name = PERK_FALLBACK[p];
    if (p === '武器術' && m.art) name = /剣/.test(m.art.name + (m.art.kind || '')) ? '剣術' : /槍|棒|薙/.test(m.art.name) ? '槍・薙刀・その他棒術' : name; // 戦闘術の流派に合わせる
    return name ? { name, rank: v } : null;
  }).filter(Boolean);
}
const isMagusM = (m) => ['魔術師', '魔術使い'].includes(m?.sheet?.role) || (!m?.sheet?.role && m?.magecraft && !/^(なし|不明)/.test(m.magecraft) && (m.circuits?.quality ?? 0) >= 3);
const rolesOf = (m) => [...(m?.sheet?.extraRoles || []), m?.sheet?.role].filter(Boolean);

// ---------- 技能のポイント（人生の前提：機会と余暇） ----------
/** ポイントの内訳。ge(能力名)＝その能力がB以上か、roles＝追加ロール。戻り値 { total, parts:[{key,text}] } */
export function pointParts(ge, roles = []) {
  const parts = SKILL_POINTS.parts.filter((p) => (p.param ? ge(p.param) : p.roles.some((r) => roles.includes(r))));
  return { total: Math.min(SKILL_POINTS.max, SKILL_POINTS.base + parts.length), parts };
}
/** 振れる技能（誰でも使える技能だけ） */
export const pointable = (name) => SKILLS[name]?.kind === 'any';
const hashOf = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
/** 自動で振る（NPC・前に作ったマスター）：もう段階のある技能を伸ばし、残りは名前から決まる技能へ。戻り値 { 技能: 点 } */
export function autoPoints(m, total, seed = m?.name || m?.id || '') {
  const any = Object.keys(SKILLS).filter(pointable);
  const has = any.filter((n) => baseLv(m, n) > 0 && baseLv(m, n) < 4).sort((a, b) => baseLv(m, b) - baseLv(m, a) || hashOf(seed + a) - hashOf(seed + b));
  const rest = any.filter((n) => !has.includes(n)).sort((a, b) => hashOf(seed + a) - hashOf(seed + b));
  const out = {}; const order = [...has.slice(0, 2), ...rest.slice(0, 2)];
  const room = (n) => baseLv(m, n) + (out[n] || 0) < 4;
  for (let left = total, i = 0; left > 0; i++) { // 段階4になった技能は飛ばす
    const open = [...order, ...rest].filter(room); if (!open.length) break;
    const pool = order.filter(room); const n = (pool.length ? pool : open)[i % (pool.length || open.length)];
    out[n] = (out[n] || 0) + 1; left--;
  }
  return out;
}
/** マスターの技能のポイント：設定テキストの「技能ポイント:」。無ければキャラシートから自動で（一度だけ計算して覚える） */
export function pointsOf(m) {
  if (!m) return {};
  if (m.skillPts) return m.skillPts;
  if (!m.sheet) return {};
  const p = m.sheet.params || {}; const roles = m.sheet.extraRoles || [];
  const { total } = pointParts((k) => (p[k] || 0) >= 4, roles);
  m.skillPts = autoPoints(m, total);
  return m.skillPts;
}
/** ポイントを除いた段階 */
const baseLv = (m, name) => skillLvCore(m, name, false);

/** 1つの技能の段階（0〜4）。learned＝師から教わった技能（+1。要スキルでも段階1で使える）。誰でも使える技能には技能のポイントも足す */
export function skillLv(m, name) { return skillLvCore(m, name, true); }
function skillLvCore(m, name, withPts) {
  const S = SKILLS[name];
  if (!m) return 0;
  const learned = (m.learned?.[name] || 0) + (withPts && S?.kind === 'any' ? pointsOf(m)[name] || 0 : 0);
  if (!S) return name === m.ability ? ABILITY_LV : 0; // 異能
  const tk = tokugiOf(m);
  const own = tk.filter((t) => S.from?.includes(t.name));
  const best = own.length ? Math.max(...own.map((t) => t.rank)) : 0;
  const role = (S.roles || []).some((r) => rolesOf(m).includes(r)) ? 1 : 0;
  const pv = S.prof ? m.prof?.[S.prof] || 0 : 0;
  if (S.kind === 'magus') {
    if (!isMagusM(m)) return 0;
    const full = tk.some((t) => MAGIC_SKILLS.includes(t.name)) || Object.keys(m.sheet?.perks || {}).some((p) => /魔術/.test(p)) || (S.near || []).some((w) => String(m.magecraft || '').includes(w));
    return cap4(profLv(m.prof?.magic || 0) - (full ? 0 : 1) + learned);
  }
  if (S.kind === 'any') {
    if (!S.prof) return cap4((best ? rankLv(best) : 0) + role + learned); // 練度と結びつかない（応急手当など）
    return cap4(profLv(pv) + (best ? 1 : 0) + role + learned);
  }
  // 要スキル：その特技を持つ人だけ（合う役割・教わった技能なら段階1から）
  if (!best) return cap4(role + learned);
  return cap4(rankLv(best) + (pv >= 5 ? 1 : 0) + learned);
}
/** 段階1以上の技能を、段階の高い順に [{ name, lv }] */
export function skillList(m) {
  const names = [...Object.keys(SKILLS), ...(m?.ability ? [m.ability] : [])];
  return names.map((name) => ({ name, lv: skillLv(m, name) })).filter((x) => x.lv > 0).sort((a, b) => b.lv - a.lv);
}
export const dots4 = (n) => '●'.repeat(n) + '○'.repeat(4 - n);
/** 陣営ページの1行：「忍び足●●●○ ・ 土地勘・地図●●○○ … ほか N」（上位8つ） */
export function skillLine(m, max = 8) {
  const L = skillList(m); if (!L.length) return 'なし';
  return `${L.slice(0, max).map((x) => `${x.name}${dots4(x.lv)}`).join(' ・ ')}${L.length > max ? ` … ほか ${L.length - max}` : ''}`;
}
/** 特技の行（陣営ページ・設定テキスト）：「料理:B, 盗人の技術:C」 */
export const tokugiLine = (m) => tokugiOf(m).map((t) => `${t.name}:${t.rank >= 6 ? 'EX' : t.rank >= 4.75 ? 'A' : t.rank >= 3.75 ? 'B' : t.rank >= 2.75 ? 'C' : t.rank >= 1.75 ? 'D' : 'E'}`).join(', ');

// ---------- 英霊の得意技能 ----------
/** 英霊の得意技能（2〜4つ）。設定テキストの「得意技能:」があればそれを使う */
export function forteOf(sv) {
  if (!sv) return [];
  if (sv.forte?.length) return sv.forte.filter((x) => SKILLS[x]).slice(0, FORTE_MAX);
  const out = [];
  const add = (xs) => { for (const x of xs) if (out.length < FORTE_MAX && SKILLS[x] && !out.includes(x)) out.push(x); };
  const sk = (sv.skills || []).map((k) => k.name || '');
  for (const common of [false, true]) for (const k of sk) for (const [re, xs, c] of FORTE_BY_SKILL) if (!!c === common && re.test(k)) add(xs); // スキルの順（その英霊らしいスキル → よくあるスキル）
  for (const t of sv.teach || []) add(FORTE_BY_TEACH[t] || []); // データに書いた「指導:」だけ（MASTER_TEXT_DRAFT J の表と同じ）
  add(FORTE_BY_CLASS[sv.class] || []);
  return out;
}
/** 魔術の技能（人払い・魔力感知など）は、魔術師・魔術使いのマスターにだけ教えられる */
const teachable = (m, name) => SKILLS[name] && (SKILLS[name].kind !== 'magus' || isMagusM(m));

/**
 * 師事している英霊との修行のあと：得意技能を教わるか（30%×教わってからの修行の回数。1騎から2つまで）。
 * 戻り値 { name, before, after, n, first } か null
 */
export function learnFromMaster(state, f) {
  const m = f?.master; const sv = f?.servant;
  if (!m || !sv || f.discipleOf !== sv.id) return null;
  m.learnedFrom ||= {};
  const got = m.learnedFrom[sv.id] || [];
  if (got.length >= LEARN.perServant) return null;
  const pool = forteOf(sv).filter((x) => !got.includes(x) && teachable(m, x) && skillLv(m, x) < 4);
  if (!pool.length) return null;
  f.learnTries = (f.learnTries || 0) + 1;
  if (!state.rng.chance(Math.min(1, LEARN.chance * f.learnTries))) return null;
  f.learnTries = 0;
  const name = state.rng.pick(pool);
  const before = skillLv(m, name);
  m.learned ||= {}; m.learned[name] = (m.learned[name] || 0) + 1;
  m.learnedFrom[sv.id] = [...got, name];
  return { name, before, after: skillLv(m, name), n: got.length + 1, first: before === 0 };
}
