// =============================================================
// skillcheck.js — 技能チェック「逃げる」（遭遇して戦わずに退く）。SKILLCHECK_DRAFT 第4〜6節・DESIGN.md 147節
//   難しさ（1〜5）と技能の段階をくらべる：段階≧難しさ＝確実／1足りない＝60%／2足りない＝30%（危ない橋）
//   英霊の援助は得意技能にだけ（+1。師弟なら+2）。代償：相手に手がかりが1つ渡る
//   魔術・異能の選択肢はこの版では出さない（後の版）
//   drama.js / engine.js を import しない
// =============================================================
import { skillLv, forteOf } from './skills.js';
import { FORTE_BY_SKILL } from '../data/skills.js';

export const ESCAPE = {
  base: 2, min: 1, max: 5,
  hunterClass: ['ライダー', 'アサシン', 'アーチャー'], // 追う・見つけるのが得意（+1）
  hunterSkill: /千里眼|気配感知/,                     // このスキルを持つ英霊も（+1）
  watchAt: 2,                                         // 相手のマスターの「気づく」がこれ以上（+1）
  odds: [1, 0.6, 0.3],                                // 足りない段階 0／1／2
  maxOptions: 2,
};
// 選択肢の文（SKILLCHECK_DRAFT 第6節・2026-12-06 作者OK）。when＝出る場所
export const ESCAPE_TEXT = {
  '跳ぶ・登る': { t: '塀を蹴って屋根へ上がり、{相手}の視界から消える' },
  '走る・泳ぐ': { t: '全力で駆け、{場所}の人波の向こうへ抜ける', water: '水に飛び込み、流れに乗って離れる' },
  騎乗: { t: '手近な乗り物に跳び乗り、{場所}を一気に駆け抜ける' },
  運転: { t: '近くの車を奪い、{場所}を一気に走り去る', when: 'town' },
  忍び足: { t: '足音を殺し、物陰から物陰へと退く' },
  変装: { t: '上着を裏返し、髪を崩して、通行人のひとりになる' },
  '演技・嘘': { t: '怯えた一般人を装い、{相手}の注意の外へ逃れる', when: 'crowd' },
  '手品・すり': { t: '閃光の小道具で目をくらませ、その隙に消える' },
  '土地勘・地図': { t: '知っている抜け道へ駆け込む' },
  野外で生き抜く: { t: '藪と斜面を伝い、獣道で姿をくらます', when: 'nature' },
  はったり: { t: '「援軍が来る」と言い放ち、相手が迷った一瞬で退く' },
};
const tagsOf = (area) => [...(area?.tags || []), area?.name || ''].join(' ');
const PLACE = {
  crowd: (a) => /市街地|商店|繁華|駅|学園|住宅|街/.test(tagsOf(a)),
  town: (a) => /市街地|商店|繁華|駅|学園|住宅|街|路地|港湾/.test(tagsOf(a)),
  water: (a) => /水辺|港|川|海|湖/.test(tagsOf(a)),
  nature: (a) => /森|山|開けた場所|神社|林|野/.test(tagsOf(a)),
  open: (a) => /開けた場所/.test(tagsOf(a)),
};
const hunter = (f) => ESCAPE.hunterClass.includes(f.servant.class) || (f.servant.skills || []).some((k) => ESCAPE.hunterSkill.test(k.name || ''));
/** 同じ相手から同じ技能で逃げたことがあるか（2026-12-07 作者：同じ技能の時だけ +1） */
const usedOn = (me, foes, name) => !!name && foes.some((f) => (me?.escapedFrom?.[f.id] || []).includes(name));
/** 逃げ切った時に覚えておく */
export function rememberEscape(me, foes, name) {
  me.escapedFrom ||= {};
  for (const f of foes) me.escapedFrom[f.id] = [...new Set([...(me.escapedFrom[f.id] || []), name])];
}

/** 難しさ（1〜5）。me・name があれば「一度見せた手」も見る */
export function escapeDiff(state, area, foes, me, name) {
  let d = ESCAPE.base; const notes = [];
  if (foes.some(hunter)) { d++; notes.push('追うのが得意な相手 +1'); }
  if (foes.some((f) => f.masterAlive && !f.split && skillLv(f.master, '気づく') >= ESCAPE.watchAt)) { d++; notes.push('相手のマスターが目ざとい +1'); }
  if (state.phase !== 'night' && PLACE.open(area)) { d++; notes.push('隠れる所がない +1'); }
  if (new Set(foes.map((f) => f.id)).size >= 2) { d++; notes.push('相手が多い +1'); }
  if (usedOn(me, foes, name)) { d++; notes.push('一度見せた手 +1'); }
  if (state.phase === 'night' || PLACE.crowd(area)) { d--; notes.push(state.phase === 'night' ? '夜 −1' : '人が多い −1'); }
  return { d: Math.max(ESCAPE.min, Math.min(ESCAPE.max, d)), notes };
}
export const oddsOf = (lv, d) => (lv >= d ? 1 : ESCAPE.odds[d - lv] || 0);
export const oddsText = (p) => (p >= 1 ? '確実' : p >= 0.6 ? '成功60%' : '成功30%・危ない橋');

/** 英霊の援助：得意技能なら+1（師弟なら+2）。src＝表示（もとになったスキル名か、クラス名） */
export function helpOf(f, name) {
  if (!f?.alive || f.split || !forteOf(f.servant).includes(name)) return null;
  const sk = (f.servant.skills || []).map((k) => k.name || '').find((k) => FORTE_BY_SKILL.some(([re, xs]) => xs.includes(name) && re.test(k)));
  const master = f.discipleOf === f.servant.id;
  return { add: master ? 2 : 1, src: `${master ? '師・' : ''}${sk || f.servant.class}`, master };
}
const fill = (t, state, me, foes, area, S) => t.replaceAll('{相手}', foes.length === 1 ? S(foes[0]) : '敵').replaceAll('{場所}', area?.name || 'この場所');
/** 1つの退き方の見込み（手伝いを使うかも決める） */
export function escapeOne(state, me, foes, area, name) {
  const T = ESCAPE_TEXT[name]; if (!T) return null;
  if (T.when && !PLACE[T.when](area)) return null;
  const lv = skillLv(me.master, name); const D = escapeDiff(state, area, foes, me, name);
  const own = oddsOf(lv, D.d);
  const h = helpOf(me, name);
  const hp = h ? oddsOf(Math.min(4, lv + h.add), D.d) : 0;
  const useHelp = !!h && hp > own; // 手伝いで成功しやすくなる時だけ借りる（2026-12-07 作者OK：手伝いなしの選択肢は並べない）
  const p = useHelp ? hp : own;
  if (p <= 0) return null;
  const text = T.water && PLACE.water(area) ? T.water : T.t;
  return { name, lv, d: D.d, notes: D.notes, p, help: useHelp ? h : null, text };
}
/** 遭遇の選択肢に足す退き方（成功しやすい順・同じなら段階の高い順に2つまで） */
export function escapeOptions(state, me, foes, S) {
  if (!me?.alive || !me.masterAlive || me.split || !foes.length) return [];
  const area = state.map.byId[me.location];
  const list = Object.keys(ESCAPE_TEXT).map((n) => escapeOne(state, me, foes, area, n)).filter(Boolean).sort((a, b) => b.p - a.p || b.lv - a.lv).slice(0, ESCAPE.maxOptions);
  return list.map((x) => ({
    key: `skill:${x.name}`,
    label: `【${x.name}${x.help ? `＋${x.help.src}` : ''}】${fill(x.text, state, me, foes, area, S)}（${oddsText(x.p)}${x.help ? '・手の内を1つ見せる' : ''}）`,
    desc: `技能 ${x.name}${'●'.repeat(x.lv)}${'○'.repeat(4 - x.lv)}${x.help ? `＋英霊の手伝い${x.help.add}` : ''} ／ 難しさ${x.d}${x.notes.length ? `（${x.notes.join('・')}）` : ''}。成功すれば必ず隣の場所へ逃れる。失敗すると相手が先手で戦いになる`,
  }));
}

/** 主人公が技能で逃げる。戻り値 { ok, text, detail, help } */
export function escapeRun(state, me, foes, name, S) {
  const area = state.map.byId[me.location];
  const x = escapeOne(state, me, foes, area, name);
  if (!x) return null;
  const ok = x.p >= 1 || state.rng.chance(x.p);
  if (ok) rememberEscape(me, foes, name);
  const head = x.help ? (x.help.master ? `師である${S(me)}は、弟子の動きを一歩先に読んでいた。` : `${S(me)}が、${me.master.name}の動きに合わせた。`) : '';
  const text = ok
    ? `${head}――${fill(x.text, state, me, foes, area, S)}。${foes.length === 1 ? S(foes[0]) : '敵'}が気づいた時には、${me.master.name}と${S(me)}の姿は、もう${area.name}のどこにもなかった。`
    : `${head}――しくじった。${foes.length === 1 ? S(foes[0]) : '敵'}は、その一瞬の迷いを見逃さない。`;
  return { ok, text, detail: `技能チェック【${name}】段階${x.lv}${x.help ? `＋手伝い${x.help.add}` : ''} 対 難しさ${x.d}：${oddsText(x.p)}${x.p < 1 ? ` → ${ok ? '成功' : '失敗'}` : ''}`, help: x.help };
}

/** NPCが主人公から退く時：いちばん成功しやすい技能（無ければ null）。英霊の手伝いも使う */
export function npcEscape(state, f, foe, S) {
  if (!f?.masterAlive || f.split) return null;
  const area = state.map.byId[f.location];
  const best = Object.keys(ESCAPE_TEXT).map((n) => escapeOne(state, f, [foe], area, n)).filter(Boolean).sort((a, b) => b.p - a.p || b.lv - a.lv)[0];
  if (!best) return null;
  const ok = best.p >= 1 || state.rng.chance(best.p);
  if (ok) rememberEscape(f, [foe], best.name);
  return { ...best, ok, line: `${f.master.name}の陣営は、【${best.name}】で退いた。――${fill(best.text, state, f, [foe], area, S).replace(/^/, '')}。` };
}
/** 主人公が見た相手の技能（陣営ページの「技能：変装（見た）」） */
export function markSeen(f, name) { f.skillSeen = [...new Set([...(f.skillSeen || []), name])]; }
