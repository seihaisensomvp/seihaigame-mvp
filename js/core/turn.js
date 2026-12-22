// =============================================================
// turn.js — 英霊ごとの転機（P5-2 ①）
//   ・中盤に一度だけ、英霊の問いに主が答える場面（主人公だけ。NPC陣営は ② で）
//   ・英霊データに「転機.*」があればそれを（parser.js parseTurn）、無ければ共通の型（data/turn.js TURN_TYPES）
//   ・きっかけ・効果は決まった言葉で書く（下の TURN_WHEN_HELP・TURN_FX_HELP）。読めない言葉は内部表示で知らせる
//   ・転機の後：印（f.turn.marks）で、日常会話の台詞（転機後.台詞.<印>）と結末の文（転機後.結末.<印>）が変わる
//   ・ルートの点（f.route：盟約・孤高・破壊・絆）をためる（P5-3 で使う）
//   数値は rules.js の TURN。engine.js / drama.js は import しない（循環を避ける）。ログは api で受け取る。
// =============================================================
import { TURN as T, BOND } from '../data/rules.js';
import { TURN_TYPES, TURN_LINES, TURN_TEXT as TX } from '../data/turn.js';
import { GENERIC_DIALOGUE } from '../data/templates.js';
import { registerChoice, queueDecision } from './choices.js';
import { bondTier, wishCompat, isProud, BOND_HOOKS } from './bond.js';
import { reactLine } from './way.js';
import { actIdx, actTurns } from './act.js'; // 物語の背骨（S1）
import { ACT_RULES } from '../data/act.js';
import { isBerserkServant, secondOf } from './dialogue.js';

const meOf = (state) => state.factions.find((f) => f.id === state.playerId);
const TIERS = BOND.tiers.map((x) => x.key);
const first = (v) => (Array.isArray(v) ? v[0] : v) || '';
const num = (s) => Number(String(s).replace('−', '-'));
Object.assign(GENERIC_DIALOGUE, TURN_LINES);

/** データを書く人向け：使える「きっかけ」と「効果」の言葉 */
export const TURN_WHEN_HELP = ['N日目以降', '絆:<段階>（協調・信頼・絆…以上）', '真名の後', '筆談のあと（言葉を交わせるようになった後）', '霊基半分以下', '願いの衝突の後', '共に戦った後（一度でも戦いがあった後）', 'マスターが戦った後（マスター自身が一度でも戦いに加わった後）', 'マスターの戦闘力:N以上', 'ライブの後（一度でもライブをした後）', '先の人格が健在（交代人格がまだ表に出ていない）', 'A または B（どちらかを満たせばよい）'];
/** drama.js から受け取る（循環を避ける）：masterPower(f, area) */
export const TURN_HOOKS = { masterPower: null };
export const TURN_FX_HELP = ['絆+N／絆-N', '令呪-N', '攻撃×N／防御×N', 'スキル.<名>+N／-N', 'スキル.<名>=A（ランクを変える）', 'スキル.<名>:失う', '宝具効果:失う（宝具の固有の仕組みをすべて失う）', '偽装.<項目>:なし（筆談・結末など）', '固有台詞:使わない（戦いの台詞などを汎用に。転機後.台詞 は使う）', '宝具:使えない／宝具:使える', '覚醒:使える（覚醒.条件: 転機 の英霊が覚醒できるようになる）', '切り札:使える（宝具効果.切り札 の一度きりの宝具が使えるようになる）', '印:<名>', 'ルート.<盟約|孤高|破壊|絆>+N', '願いの溝+N／-N', '人気度+N／話題度+N（ライブ）', 'ライブの観客×N（これからのライブ）', '友好の伸び×N（他陣営との友好度の上がり方）', '絆の伸び×N（英霊との絆の上がり方）', '練度.<魔術|策謀|奇襲|環境利用|体術|観察>+N（マスターの練度。最大5.5）'];

const vars = (state, f) => ({ Am: f.master.name, m1st: f.master.tone?.firstPerson || '私', '1st': f.servant.tone.firstPerson, '2nd': secondOf(f.servant, state.rng) });
const fill = (t, v) => String(t).replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m));

// ---------- きっかけ ----------
/** 1つのきっかけを満たすか（読めない言葉は null） */
function condOne(state, f, c) {
  const s = String(c).trim(); let m;
  if (/\s*または\s*/.test(s)) { // どちらかを満たせばよい（読めない言葉が混じれば、読めない扱い）
    const rs = s.split(/\s*または\s*/).map((x) => condOne(state, f, x));
    return rs.includes(null) ? null : rs.some(Boolean);
  }
  if (s === '共に戦った後') return (f.record?.battles || 0) >= 1;
  if (s === 'マスターが戦った後') return (f.record?.mFights || 0) >= 1;
  if (s === 'ライブの後') return (f.live?.count || 0) >= 1;
  if (s === '先の人格が健在') return !f.personaUsed; // 管鮑の交わり：鮑叔と交代する前（管仲が表に立っている）
  if ((m = s.match(/^マスターの戦闘力[:：](\d+(?:\.\d+)?)以上$/))) return TURN_HOOKS.masterPower ? TURN_HOOKS.masterPower(f, null) >= +m[1] : null;
  if ((m = s.match(/^(\d+)日目以降$/))) return state.act && f.id === state.playerId ? actIdx(state) >= 2 : state.turn >= +m[1]; // S1：主人公は「何日目」でなく「中間点まで物語が進んだか」で見る
  if ((m = s.match(/^絆[:：](.+)$/))) { const i = TIERS.indexOf(m[1].trim()); return i < 0 ? null : TIERS.indexOf(bondTier(f.bond)) >= i; }
  if (s === '真名の後') return f.selfKnown !== false;
  if (/^(筆談のあと|言葉を交わせる)/.test(s)) return !(f.servant.mask && Object.keys(f.servant.mask).length) || !!f.voiceFound;
  if (s === '霊基半分以下') return f.sHp / f.sMaxHp <= 0.5;
  if (s === '願いの衝突の後') return (f.wish?.stage || 0) >= 2;
  return null;
}
/** きっかけの一覧をすべて満たすか（読めない言葉は bad に入れて、満たさない扱い） */
export function condAll(state, f, list = []) {
  const bad = []; let ok = true;
  for (const c of list) { const r = condOne(state, f, c); if (r === null) { bad.push(c); ok = false; } else if (!r) ok = false; }
  return { ok, bad };
}

// ---------- 転機のデータ ----------
/** 共通の型を選ぶ（英霊の性格・願い・主との関係から） */
export function genericType(f) {
  const sc = { wish: 0, pride: 0, trust: 0, lonely: 0, regret: 1 };
  if (wishCompat(f.master.wishTags, f.servant.wishTags).kind === 'conflict' || (f.wish?.stage || 0) >= 1) sc.wish += 2;
  if (isProud(f.servant)) sc.pride += 2;
  if (['冷淡', '反目', '破綻'].includes(bondTier(f.bond))) sc.trust += 2;
  if (['アサシン', 'バーサーカー', 'アヴェンジャー'].includes(f.servant.class) || /混沌/.test(f.servant.alignment || '')) sc.lonely += 1;
  return T.order.reduce((best, k) => (sc[k] > sc[best] ? k : best), T.order[0]);
}
/** この英霊の転機（{ src: 'own'|'generic', type, data }） */
export function turnOf(f) {
  const own = f.servant.turn;
  if (own && Object.keys(own.options || {}).length && !f.turn?.generic) return { src: 'own', type: null, data: own }; // generic：中間点で固有の条件が合わず、共通の型にした（S1）
  const type = f.turn?.type || genericType(f);
  const G = TURN_TYPES[type];
  return { src: 'generic', type, data: { ...G, options: Object.fromEntries(Object.entries(G.options).map(([k, o]) => [k, { key: k, ...o }])), after: { lines: {}, ending: G.ending || {} } } };
}
const canSpeak = (f) => f.alive && !f.beast && !(isBerserkServant(f.servant) && !f.voiceFound) && !(f.servant.mask && Object.keys(f.servant.mask).length && !f.voiceFound);

// ---------- 時間帯の終わり（engine から） ----------
export function turnPhase(state, api) {
  if (state.over) return;
  for (const f of state.factions) tick(state, f, api, f.id === state.playerId);
}
function tick(state, f, api, isMe) {
  if (!f.alive || !f.masterAlive || f.retired || f.split || f.hidden) return;
  const t = (f.turn ||= { done: false, marks: [], log: [] });
  if (t.sid !== f.servant.id) { f.turn = { done: false, marks: [], log: [], sid: f.servant.id }; return; } // 再契約した英霊とは、また一から
  const ai = isMe ? actIdx(state) : -1; // 物語の背骨（S1）：主人公の転機は中間点で必ず1回（幕を持たない古い状態は今まで通り）
  if (t.done || t.queued || (ai < 0 && state.turn > T.maxDay)) return;
  if (ai >= 0 && ai < 2) return; // 中間点より前には来ない
  const own = !!f.servant.turn && !t.generic;
  if (!own && !canSpeak(f)) return; // 共通の型は、言葉を交わせる英霊だけ
  const tv = turnOf(f); const when = tv.data.when || [];
  if (ai < 0 && !when.some((c) => /日目以降$/.test(c)) && state.turn < T.minDay) return;
  if (!condAll(state, f, when).ok) {
    // 中間点で、英霊固有の転機の条件が合わないまま1手番：共通の型で転機を迎える
    if (ai >= 2 && own && (ai > 2 || actTurns(state) >= ACT_RULES.mid.maxTurns - 1) && canSpeak(f)) { t.generic = true; t.type = genericType(f); } // 中間点の終わりまで固有の条件を待つ
    else return;
  } else if (ai < 0 && !state.rng.chance(T.chance)) return;
  if (!t.generic) t.type = tv.type;
  if (isMe) { t.queued = true; queueDecision(state, { kind: 'servantTurn' }); return; }
  // NPC陣営：令呪を使う選択は選ばない。絆がいちばん深まる選択を（同じなら先に書いたもの）
  const opts = shownOptions(state, f, tv.data).filter((o) => ![].concat(o.fx || []).some((x) => /^令呪/.test(String(x))));
  const gain = (o) => [].concat(o.fx || []).reduce((sum, x) => { const m = String(x).replace(/−/g, '-').match(/^絆([+-]\d+)$/); return sum + (m ? +m[1] : 0); }, 0);
  const o = opts.reduce((best, x) => (!best || gain(x) > gain(best) ? x : best), null);
  if (o) resolveTurn(state, f, o.key, api, true);
}

// ---------- 効果 ----------
const PROF_KEY = { 魔術: 'magic', 策謀: 'scheme', 奇襲: 'ambush', 環境利用: 'terrain', 体術: 'body', 観察: 'observe' };
const RANK_V = { EX: 6, A: 5, B: 4, C: 3, D: 2, E: 1 };
/** この陣営だけの英霊データの写し（元のデータは変えない。スキル・宝具効果・偽装を変える効果で使う） */
function own(state, f) {
  if (!f.turn.ownSv) { f.servant = { ...f.servant, skills: [...(f.servant.skills || [])], npEffect: { ...(f.servant.npEffect || {}) } }; f.turn.ownSv = true; if (state.servantById) state.servantById[f.servant.id] = f.servant; }
  return f.servant;
}
/** 効果の言葉を反映する。返り値：内部表示の文 */
export function applyFx(state, f, list = [], api, why = '転機') {
  const out = []; const bad = [];
  const t = f.turn; t.mul ||= { atk: 1, def: 1 }; t.skill ||= {};
  for (const raw0 of list) {
    const s = String(raw0).trim().replace(/−/g, '-'); let m;
    if ((m = s.match(/^絆([+-]\d+)$/))) { api.bondChange(state, f, num(m[1]), why, api); out.push(s); }
    else if ((m = s.match(/^令呪-(\d+)$/))) { const n = Math.min(f.seals, +m[1]); if (n > 0) { f.seals -= n; for (let i = 0; i < n; i++) api.sealMana(state, f); } out.push(`令呪−${n}`); }
    else if ((m = s.match(/^(攻撃|防御)[×xX*]([\d.]+)$/))) { const k = m[1] === '攻撃' ? 'atk' : 'def'; t.mul[k] = Math.max(T.mulMin, Math.min(T.mulMax, Math.round(t.mul[k] * +m[2] * 1000) / 1000)); out.push(s); }
    else if ((m = s.match(/^スキル\.(.+?)([+-]\d+)$/))) { t.skill[m[1]] = (t.skill[m[1]] || 0) + num(m[2]); out.push(s); }
    else if ((m = s.match(/^宝具[:：](使えない|使える)$/))) { t.npSealed = m[1] === '使えない'; out.push(s); }
    else if (/^覚醒[:：]使える$/.test(s)) { t.awakenOpen = true; out.push(s); }
    else if (/^切り札[:：]使える$/.test(s)) { t.trumpOpen = true; out.push(s); } // 宝具効果.切り札 の一度きりの宝具が使えるようになる
    else if ((m = s.match(/^印[:：](.+)$/))) { if (!t.marks.includes(m[1].trim())) t.marks.push(m[1].trim()); out.push(s); }
    else if ((m = s.match(/^ルート\.(盟約|孤高|破壊|絆)([+-]\d+)$/))) { f.route ||= { 盟約: 0, 孤高: 0, 破壊: 0, 絆: 0 }; f.route[m[1]] += num(m[2]); out.push(s); }
    else if ((m = s.match(/^スキル\.(.+?)[:：]失う$/))) { const sv = own(state, f); const n = sv.skills.length + (sv.uniques || []).length; sv.skills = sv.skills.filter((k) => !k.name.startsWith(m[1])); if (sv.uniques) sv.uniques = sv.uniques.filter((u) => !u.includes(m[1])); out.push(n !== sv.skills.length + (sv.uniques || []).length ? s : `${s}（そのスキルは無い）`); } // 同じ名前の「固有:」も失う（マリウスの在りし日の栄光）
    else if ((m = s.match(/^スキル\.(.+?)[=＝]([A-EＡ-Ｅ]|EX)$/))) { const sv = own(state, f); const r = m[2].normalize('NFKC'); const k = sv.skills.find((x) => x.name.startsWith(m[1])); if (k) { sv.skills = sv.skills.map((x) => (x === k ? { ...x, rank: r, value: RANK_V[r] ?? x.value } : x)); out.push(s); } else bad.push(s); }
    else if (/^固有台詞[:：]使わない$/.test(s)) { const sv = own(state, f); sv.dialogueParts = {}; sv.logs = {}; out.push(s); }
    else if (/^宝具効果[:：]失う$/.test(s)) { own(state, f).npEffect = {}; out.push(s); }
    else if ((m = s.match(/^偽装\.(.+?)[:：]なし$/))) { const sv = own(state, f); sv.mask = { ...(sv.mask || {}) }; delete sv.mask[m[1]]; out.push(s); }
    else if ((m = s.match(/^(人気度|話題度)([+-]\d+)$/))) { const lv = (f.live ||= { buzz: 0, pop: 0, count: 0, day: 0, theaterDay: 0, last: null }); const k = m[1] === '人気度' ? 'pop' : 'buzz'; lv[k] = Math.max(0, Math.min(100, (lv[k] || 0) + num(m[2]))); out.push(s); } // live.js を import しない（循環を避ける）
    else if ((m = s.match(/^(友好|絆)の伸び[×xX*]([\d.]+)$/))) { const k = m[1] === '友好' ? 'frelMul' : 'bondMul'; t[k] = Math.max(0.5, Math.min(2, Math.round((t[k] || 1) * +m[2] * 1000) / 1000)); out.push(s); }
    else if ((m = s.match(/^練度\.(魔術|策謀|奇襲|環境利用|体術|観察)([+-][\d.]+)$/))) { const k = PROF_KEY[m[1]]; for (const p of [f.master.prof, f.master._profNoGear].filter(Boolean)) if (p[k] != null) p[k] = Math.round(Math.max(1, Math.min(5.5, p[k] + num(m[2]))) * 100) / 100; out.push(s); }
    else if ((m = s.match(/^ライブの観客[×xX*]([\d.]+)$/))) { t.liveMul = Math.max(0.5, Math.min(2, Math.round((t.liveMul || 1) * +m[1] * 1000) / 1000)); out.push(s); }
    else if ((m = s.match(/^願いの溝([+-]\d+)$/))) { if (f.wish) f.wish.rift = Math.max(0, Math.min(100, (f.wish.rift || 0) + num(m[1]))); out.push(s); }
    else bad.push(s);
  }
  if (bad.length) (t.bad ||= []).push(...bad);
  return out.join('・') + (bad.length ? `（読めない効果：${bad.join('・')}）` : '');
}
/** 戦いの補正（drama.js combatMul から） */
export const turnAtk = (f) => f?.turn?.mul?.atk ?? 1;
export const turnDef = (f) => f?.turn?.mul?.def ?? 1;
/** 宝具を封じられたか（engine の宝具の選択から） */
export const turnNpSealed = (f) => !!f?.turn?.npSealed;

// ---------- 場面 ----------
const oddsOf = (f, o) => { const s = first(o.odds); if (!s) return null; if (/^絆$/.test(s)) return T.odds[bondTier(f.bond)] ?? 0.3; const n = parseFloat(s); return Number.isFinite(n) ? Math.max(0, Math.min(1, n > 1 ? n / 100 : n)) : null; };
/** 選べる選択肢（条件・令呪の数） */
function shownOptions(state, f, data) {
  return Object.values(data.options || {}).filter((o) => {
    if (o.need && !condAll(state, f, o.need).ok) return false;
    const seal = [].concat(o.fx || []).map((x) => String(x).replace(/−/g, '-').match(/^令呪-(\d+)$/)).find(Boolean);
    return !(seal && f.seals < +seal[1]);
  });
}
registerChoice('servantTurn', {
  build: (state, d, me) => {
    if (!me?.alive || !me.masterAlive || me.turn?.done) return null;
    const tv = turnOf(me); const D = tv.data; const vv = vars(state, me);
    const opts = shownOptions(state, me, D);
    if (!opts.length) return null;
    const scene = [].concat(D.scene || []).map((x) => fill(x, vv)).join('');
    const ask = [].concat(D.ask || []); const q = ask.length ? fill(state.rng.pick(ask), vv) : '';
    return { title: `${TX.title}――${fill(first(D.theme) || TURN_TYPES[tv.type]?.name || '', vv)}`, text: `${scene}${q ? `${scene ? '　' : ''}${q}` : ''}`,
      options: opts.map((o) => { const p = oddsOf(me, o); return { key: o.key, label: fill(first(o.label) || o.key, vv), desc: fill([].concat(o.desc || []).join(''), vv) + (p != null ? fill(TX.oddsNote, { pct: Math.round(p * 100) }) : '') }; }) };
  },
  resolve: (state, d, key, api) => resolveTurn(state, meOf(state), key, api, false),
});

/** 転機の答えを反映する（主人公・NPC） */
function resolveTurn(state, me, key, api, npc) {
  const tv = turnOf(me); const D = tv.data; const vv = vars(state, me); const fx = { factions: [me.id], important: !npc };
  const o = D.options[key]; const t = me.turn;
  t.done = true; t.queued = false; t.choice = key; t.at = state.phaseIndex; t.src = tv.src; t.type = tv.type;
  if (!o) return;
  const p = oddsOf(me, o); const ok = p == null || state.rng.chance(p);
  t.ok = ok;
  const res = ok ? o.result : (o.failResult || []);
  const det = applyFx(state, me, ok ? o.fx : (o.failFx || []), api, `転機：${first(o.label) || key}${ok ? '' : TX.fail}`);
  if (npc) { api.log(state, 'narr', `${me.master.name}と英霊は、転機を迎えた――「${fill(first(D.theme) || '', vv)}」。${me.master.name}の答えは、${fill(first(o.label) || key, vv)}`, `転機（NPC陣営）：${det}`, { factions: [me.id] }); return; }
  for (const para of [].concat(res)) api.log(state, 'narr', fill(para, vv), '', fx);
  api.log(state, 'system', `転機：${first(D.theme) || ''} → ${first(o.label) || key}${p != null ? `（${ok ? '成功' : '失敗'}・${Math.round(p * 100)}%）` : ''}`, det, { factions: [me.id] });
  // 英霊のひとこと（固有の「台詞.転機・<印>」→ 共通の台詞）。英霊固有の転機は、結果の文に台詞を書いてもらう
  if (ok && tv.src === 'generic') {
    const mark = t.marks.at(-1); const sit = `転機・${mark}`;
    const line = mark && reactLine(state, me, sit, TURN_LINES);
    if (line) api.log(state, 'speech', `{{S:${me.id}}}：${line}`, '台詞ソース: 汎用(転機)', { factions: [me.id] });
    else if (mark) api.say(state, me, sit, {}, {});
  }
}

// ---------- 転機の後 ----------
/** 日常会話で使う台詞（social.js dailyTalk から）。印に合う「転機後.台詞.<印>」と「共通」 */
export function turnLines(f) {
  const t = f?.turn; if (!t?.done || (!t.ok && !t.marks.length) || f.servant.id !== t.sid) return []; // 失敗でも、失敗の効果で印が付いていれば使う
  const L = f.servant.turn?.after?.lines || {};
  return [...(L.共通 || []), ...t.marks.flatMap((m) => L[m] || [])];
}
BOND_HOOKS.turnLines = turnLines;
/** 結末（drama.js masterEnding から） */
export function turnEnding(state, me, api) {
  const t = me?.turn; if (!t?.done || (!t.ok && !t.marks.length)) return; // 失敗でも、失敗の効果で印が付いていれば結末を出す
  const tv = turnOf(me); const E = tv.data.after?.ending || {};
  const mark = [...t.marks].reverse().find((m) => E[m]) || (E.共通 ? '共通' : null);
  if (!mark) return;
  api.log(state, 'ending', `【${TX.endTitle}】 ${fill(first([].concat(E[mark])), vars(state, me))}`, `転機の結末：${mark}`, { factions: [me.id] });
}

// ---------- 表示 ----------
/** 情報タブの「陣営」（主人公の英霊） */
export function turnLabel(state, f) {
  const t = f?.turn; if (!f?.alive || !t) return null;
  const tv = turnOf(f); const theme = first(tv.data.theme) || TURN_TYPES[tv.type]?.name || '';
  if (!t.done) return { head: 'まだ訪れていない', sub: '' };
  const o = tv.data.options?.[t.choice];
  return { head: `${theme} ― ${first(o?.label) || t.choice}${t.ok === false ? '（届かなかった）' : ''}`, sub: Object.entries(t.skill || {}).map(([k, v]) => `${k} ${v > 0 ? '+' : ''}${v}段階`).join('・') };
}
/** デバッグ表示 */
export function turnDebug(state) {
  const me = meOf(state); if (!me) return null;
  const tv = turnOf(me);
  return { npcs: state.factions.filter((f) => f !== me && f.turn?.done).map((f) => ({ name: f.master.name, cls: f.servant.class, choice: f.turn.choice, marks: f.turn.marks })), t: me.turn || null, src: tv.src, type: tv.type, theme: first(tv.data.theme), when: tv.data.when || [], cond: condAll(state, me, tv.data.when || []), options: Object.keys(tv.data.options || {}), route: me.route || null, req: T };
}
