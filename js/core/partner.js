// =============================================================
// partner.js — 運命「相棒」の同行者を作る（主人公の陣営だけ）
//   表は data/partner.js。engine.js / drama.js は import しない（循環を避ける）
//   作った同行者は、設定データ [同行者] と同じ形（parser.js normalizeCompanion）で f.companion.data に入る
// =============================================================
import { PARTNER_REL, PARTNER_KIN, PARTNER_AGE, PARTNER_NAMES, PARTNER_MOOD, PARTNER_TALENT, PARTNER_TALENT_BIAS, PARTNER_LINES, PARTNER_INTRO, PARTNER_NPC } from '../data/partner.js';
import { COMPANION_DEFAULT } from '../data/rules.js';

const wPick = (rng, pairs) => rng.weighted(pairs, ([, w]) => w)[0];
const SENIOR = ['師匠', '叔父', '叔母'];
const SAME_NAME = ['きょうだい', '親', '配偶者', '兄', '姉', '弟', '妹', '父', '母', '夫', '妻'];

/** 関係のまとまり（台詞の鍵）：恋愛・家族・仲間・師・弟子 */
export const partnerKey = (p) => (p.prel === '師弟' ? (p.senior ? '師' : '弟子') : p.prel);

/** 主人公の運命が「相棒」で、同行者がまだいなければ、同行者を作る */
export function makePartner(state, rng) {
  const f = state.factions.find((x) => x.id === state.playerId);
  const F = f?.master?.sheet?.fate;
  if (!f || !f.masterAlive || f.companion || F?.type !== '相棒') return null;
  return buildPartner(rng, f, F.detail || []);
}

/** 大アルカナ「6 恋人」：運命が「相棒」でなくても、主人公に同行者を付ける（romance の確率で恋愛関係） */
export function arcanaPartner(state, rng, romance = 0.6) {
  const f = state.factions.find((x) => x.id === state.playerId);
  if (!f || !f.masterAlive || f.companion) return null;
  return buildPartner(rng, f, rng.chance(romance) ? ['恋愛関係'] : []);
}

/** 敵（NPC）のマスターにも、確率で相棒が付く（運命が「相棒」なら、ほぼ必ず）。PARTNER_NPC */
export function makeNpcPartners(state, rng) {
  const out = [];
  for (const f of state.factions) {
    if (f.id === state.playerId || !f.masterAlive || !f.alive || f.companion || f.hidden || /^（/.test(f.master.name)) continue;
    const F = f.master.sheet?.fate;
    if (!rng.chance(F?.type === '相棒' ? PARTNER_NPC.fateChance : PARTNER_NPC.chance)) continue;
    out.push(buildPartner(rng, f, F?.type === '相棒' ? F.detail || [] : []));
  }
  return out;
}

function buildPartner(rng, f, det) {
  const m = f.master;
  const relKey = PARTNER_REL[det[0]] ? det[0] : rng.pick(Object.keys(PARTNER_REL));
  const R = PARTNER_REL[relKey];
  let role = wPick(rng, R.roles); let prel = R.prel;
  // 関係のかたより：仲間・師弟でも、親族や結婚相手になりやすい
  if (R.spouse && rng.chance(R.spouse)) { role = '婚約者'; prel = '恋愛'; }
  else if (R.kin && rng.chance(R.kin)) {
    const K = PARTNER_KIN[relKey];
    role = Array.isArray(K) ? wPick(rng, K) : rng.pick(K[role]);
  }
  // 性別：ダイスの2つ目。なければ、恋愛は主人公と違う性別になりやすい
  const mg = /女/.test(m.gender || '') ? '女' : /男/.test(m.gender || '') ? '男' : null;
  const gender = det.includes('女性') ? '女' : det.includes('男性') ? '男'
    : prel === '恋愛' && mg && rng.chance(0.8) ? (mg === '男' ? '女' : '男') : rng.chance(0.5) ? '男' : '女';
  if (['叔父', '叔母'].includes(role)) role = gender === '男' ? '叔父' : '叔母';
  if (['甥', '姪'].includes(role)) role = gender === '男' ? '甥' : '姪';
  // 年齢と続柄の呼び名
  const mAge = m.age || 25;
  let age;
  if (role === 'きょうだい') { const d = rng.int(2, 8) * (rng.chance(0.5) ? 1 : -1); age = mAge + d; role = d > 0 ? (gender === '男' ? '兄' : '姉') : (gender === '男' ? '弟' : '妹'); }
  else { const [lo, hi] = PARTNER_AGE[role] || [-5, 5]; age = mAge + rng.int(lo, hi); }
  if (role === '親') role = gender === '男' ? '父' : '母';
  if (role === '配偶者') role = gender === '男' ? '夫' : '妻';
  age = Math.max(15, Math.min(80, age));
  // 名前：家族は主人公と同じ姓（いとこ・叔父などは半々）。外国のマスターはカタカナの名前
  const [sur0] = String(m.name).split(/[ 　]/);
  const foreign = /[・ァ-ヶー]/.test(sur0) && !/[一-鿿]/.test(sur0);
  const given = rng.pick(PARTNER_NAMES[foreign ? (gender === '男' ? '外男' : '外女') : age >= 45 ? (gender === '男' ? '年配男' : '年配女') : gender]);
  const sameName = SAME_NAME.includes(role) || (['いとこ', '叔父', '叔母', '甥', '姪'].includes(role) && rng.chance(0.5));
  const name = foreign ? given : `${sameName && /^[一-鿿]+$/.test(sur0) ? sur0 : rng.pick(PARTNER_NAMES.surnames)} ${given}`;
  // 気質と得意なこと（2つ）
  const mood = rng.pick(Object.keys(PARTNER_MOOD));
  const bias = PARTNER_TALENT_BIAS[role] || [];
  const t1 = rng.weighted(Object.keys(PARTNER_TALENT), (k) => (bias.includes(k) ? 3 : 1));
  const t2 = rng.weighted(Object.keys(PARTNER_TALENT).filter((k) => k !== t1 && !(PARTNER_TALENT[k].fx.set.intelMul && PARTNER_TALENT[t1].fx.set.intelMul)), (k) => (bias.includes(k) ? 3 : 1));
  const talents = [t1, t2];
  const params = {};
  const prof = { observe: 2, scheme: 1, body: 1 };
  for (const k of talents) {
    const T = PARTNER_TALENT[k];
    for (const [key, v] of Object.entries(T.fx.set || {})) params[key] = v;
    for (const [key, v] of Object.entries(T.fx.mul || {})) params[key] = (params[key] ?? COMPANION_DEFAULT[key]) * v;
    for (const [key, v] of Object.entries(T.prof || {})) prof[key] = Math.max(prof[key], v);
  }
  const p = { prel, rel: role, relKey, mood, talents, senior: SENIOR.includes(role) };
  const key = partnerKey(p);
  const fillAm = (x) => x.replace(/\{Am\}/g, m.name);
  const data = {
    kind: 'companion', id: `partner_${f.id}`, name, masterId: m.id, role, age, gender: gender === '男' ? '男性' : '女性',
    prof, intelMul: params.intelMul ?? null, watch: params.watch ?? null, visibility: params.visibility ?? null, risk: params.risk ?? null,
    ...(params.injuryPhases ? { injuryPhases: params.injuryPhases } : {}),
    personality: PARTNER_MOOD[mood].personality, alignment: m.alignment,
    dialogueParts: { 負傷: PARTNER_LINES.負傷[key].map(fillAm), 情報: PARTNER_LINES.情報[key].map(fillAm) },
    memo: `${det.length ? `運命「相棒」（${det.join('・')}）から生まれた同行者。` : `相棒（${relKey}）の同行者。`}${role}・${age}歳・${PARTNER_MOOD[mood].note}。得意：${talents.map((k) => PARTNER_TALENT[k].short).join('・')}`,
    partner: p,
  };
  f.companion = { data, injured: 0 };
  return data;
}

/** 開幕の紹介：関係のひと言＋得意なこと（1〜2行） */
export function partnerIntro(state, f, api) {
  const d = f.companion.data; const p = d.partner;
  const v = (t) => t.replace(/\{Am\}/g, f.master.name).replace(/\{C\}/g, d.name).replace(/\{rel\}/g, d.rel || d.role);
  const keep = f.id === state.playerId; // 敵の相棒の紹介は、畳まれてもよい
  api.log(state, 'narr', v(PARTNER_INTRO[partnerKey(p)]), d.memo, { factions: [f.id], keep });
  const tx = p.talents.map((k, i) => v(i ? PARTNER_TALENT[k].text.replace(/^\{C\}は/, 'それに、') : PARTNER_TALENT[k].text)); // 2つ目は名前を繰り返さない
  const nums = [`見張り ${d.watch ?? COMPANION_DEFAULT.watch}`, `推理の速さ ×${d.intelMul ?? COMPANION_DEFAULT.intelMul}`, `目立ちやすさ ${d.visibility ?? COMPANION_DEFAULT.visibility}`, `狙われやすさ ${d.risk ?? COMPANION_DEFAULT.risk}`, `負傷の離脱 ${d.injuryPhases ?? COMPANION_DEFAULT.injuryPhases}フェイズ`].join('・');
  api.log(state, 'narr', tx.join(''), `同行者の能力：${nums}`, { factions: [f.id], keep });
}
