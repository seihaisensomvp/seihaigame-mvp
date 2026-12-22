// =============================================================
// extraClass.js — エクストラクラス（アヴェンジャー・シールダー・フェイカー）と大アルカナ「21 世界」
//   docs/ARCANA_DRAFT.md 第6節（6-1〜6-4。2026-12-14 作者OK）
//   ・世界：聖杯戦争に出る英霊の1騎が、エクストラクラスの霊基で喚ばれる（worldPlan → createGame の最初で、データの写しを書き換える）
//   ・アヴェンジャー：復讐者（signature.js）・自己回復（英霊の蓄えが時間帯ごとに戻る）・忘却補正と怨敵・協調が苦手
//   ・シールダー：守護（rules.js CLASS_PROFILE）・同じ場所の同盟の英霊も少し守る・守りの誓い（マスターが狙われると割って入る）
//   ・フェイカー：単独行動・偽装工作（ほかのクラスに見える。一度戦うと割れる。痕跡が残りにくい）・不和（偽の噂で仲たがい）
//   ・グラップラー：格闘技（英霊ごと）のランクで白兵×・頑健・間合い（狙撃）・組み討ち（最初の一合で傷を負わせた相手は退きにくい）
//   ・フォーリナー：狂気（心を乱す効果が効かない＝signature.js mindGuard）・領域外の生命（推理難度×）・異質（痕跡・監督役の疑い）・侵食
//   ・アルターエゴ（分離型）：側面（怒り・哀しみ・悪・理想）・欠けた霊基（スキル1つ）・本体への想い（真名を見抜かれると側面×1.5・絆が下がる）
//   ・プリテンダー：羽織った役（推理は最初その役にたどり着く＝intel.js）・語り・虚飾・仮面の剣劇
//   クラス・スキルの名前で効くので、投稿されたエクストラクラスの英霊にも効く
// =============================================================
import { RNG } from './rng.js';
import { drawArcana } from './arcana.js';
import { splitSkill } from './parser.js';
import { frelAdd, pactOf } from './bond.js';
import { willChange } from './drama.js';
import { registerDecision, TIME_DECISIONS, HOOKS as DEC_HOOKS } from './decisions.js';
import { EXTRA_CLASS as X, EXTRA_TEXT as T } from '../data/extraClass.js';

const clsOf = (f) => f?.servant?.trueClass || f?.servant?.class || '';
const skillOf = (f, re) => (f?.servant?.skills || []).find((k) => re.test(k.name));
const fill = (t, v) => String(t).replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));
const S = (f) => `{{S:${f.id}}}`;
export const isAvengerClass = (f) => clsOf(f) === 'アヴェンジャー';
export const isShielder = (f) => clsOf(f) === 'シールダー';
export const isFaker = (f) => clsOf(f) === 'フェイカー';
export const isGrappler = (f) => clsOf(f) === 'グラップラー';
export const isForeigner = (f) => clsOf(f) === 'フォーリナー';
export const isAlterEgo = (f) => clsOf(f) === 'アルターエゴ';
export const isPretender = (f) => clsOf(f) === 'プリテンダー';
const rankKey = (v) => (v >= 5 ? 'A' : v >= 4 ? 'B' : 'C');

// ---------- 世界：どの英霊が、どのクラスになるか ----------
/** createGame の最初に：data.servants の写しを返す（書き換えた英霊だけ別の物にする）。世界でなければ null */
export function worldPlan(data, opt, seed, rulerSwap) {
  if (!drawArcana(seed, opt.arcanaForce).ids.includes('world')) return null;
  const isNone = (v) => /^(なし|無し|none|-)$/i.test(String(v || '').trim());
  const want = (m) => (rulerSwap?.masterId === m.id ? rulerSwap.servantId : opt.pairing?.[m.id] || m.servantId);
  const ids = new Set(data.masters.filter((m) => !isNone(m.servantId)).map(want));
  const pool = data.servants.filter((s) => ids.has(s.id) && s.status !== 'はぐれ' && !['ルーラー', ...Object.keys(X.classes)].includes(s.class));
  if (!pool.length) return null;
  const rng = new RNG(String(seed)).fork('world');
  const cands = [];
  for (const s of pool) {
    const text = JSON.stringify({ ...s, scenes: undefined }); // 英霊ごとの固有シーン（地の文）は、クラスの向き不向きの判定に数えない
    for (const [cls, C] of Object.entries(X.classes)) { const hits = (text.match(new RegExp(C.fit, 'g')) || []).length; cands.push({ s, cls, w: 1 + X.fitWeight * Math.min(X.fitCap, hits) }); }
  }
  const pick = rng.weighted(cands, (c) => c.w);
  const C = X.classes[pick.cls];
  const sv = { ...pick.s, origClass: pick.s.class, worldClass: true, skills: [...(pick.s.skills || [])] };
  for (const k of C.skills) { const sk = splitSkill(k); if (!sv.skills.some((x) => x.name === sk.name || (sk.name === '復讐者' && /復讐者/.test(x.name)))) sv.skills.push({ ...sk, classSkill: true }); }
  if (pick.cls === 'フェイカー') { sv.trueClass = 'フェイカー'; sv.class = rng.pick(X.fakerLooks.filter((c) => c !== pick.s.class).length ? X.fakerLooks.filter((c) => c !== pick.s.class) : X.fakerLooks); }
  else sv.class = pick.cls;
  const text = JSON.stringify({ ...pick.s, scenes: undefined });
  const harder = (m) => { if (sv.deduction) sv.deduction = { ...sv.deduction, difficulty: Math.round((sv.deduction.difficulty || 0) * m) }; };
  if (pick.cls === 'グラップラー') {
    const has = sv.skills.find((k) => new RegExp(X.grappler.known).test(k.name));
    if (has) sv.grapple = has.name;
    else { const reg = X.grappler.byRegion.find(([r]) => new RegExp(r).test(`${pick.s.origin || ''}${(pick.s.originTags || []).join('')}`)); const sk = splitSkill(`${reg ? reg[1] : X.grappler.other}:C`); sv.skills.push({ ...sk, classSkill: true }); sv.grapple = sk.name; }
  }
  if (pick.cls === 'フォーリナー') { sv.mindGuard = true; sv.extraMods = { trace: X.foreigner.trace }; harder(X.foreigner.intelHard); }
  if (pick.cls === 'アルターエゴ') {
    const A = X.alterEgo.aspects;
    const key = rng.weighted(Object.keys(A), (k) => 1 + X.fitWeight * Math.min(X.fitCap, (text.match(new RegExp(A[k].fit, 'g')) || []).length));
    sv.aspect = key; sv.extraMods = { ...A[key].mods };
    const pool2 = sv.skills.filter((k) => !k.classSkill);
    const lose = pool2.find((k) => new RegExp(A[key].lose).test(k.name)) || pool2.filter((k) => !new RegExp(A[key].fit).test(k.name)).sort((p, q) => (p.value || 0) - (q.value || 0))[0];
    if (lose) { sv.lostSkill = lose.name; sv.skills = sv.skills.filter((k) => k !== lose); }
    harder(X.alterEgo.intelHard);
  }
  if (pick.cls === 'プリテンダー') {
    const R = X.pretender.roles;
    const key = rng.weighted(Object.keys(R), (k) => 1 + X.fitWeight * Math.min(X.fitCap, (text.match(new RegExp(R[k].fit, 'g')) || []).length));
    const decoy = pick.s.deduction?.decoys?.[0];
    sv.roleType = key; sv.role = decoy || R[key].name; sv.extraMods = { ...R[key].mods };
    if (sv.extraMods.mind) { sv.mindGuard = true; delete sv.extraMods.mind; }
  }
  return { servants: data.servants.map((s) => (s === pick.s ? sv : s)), servantId: sv.id, cls: pick.cls };
}

/** 開幕：主人公の英霊なら場面の文、NPCなら噂（createGame から） */
export function worldIntro(state, api) {
  const f = state.factions.find((x) => x.servant?.worldClass && x.alive); if (!f) return;
  state.worldClass = { fid: f.id, cls: clsOf(f) };
  const me = state.factions.find((x) => x.id === state.playerId);
  if (f.id === state.playerId) api.log(state, 'narr', fill(T.introPlayer, { S: S(f), cls: clsOf(f) }), `世界：英霊が${clsOf(f)}の霊基で喚ばれた${isFaker(f) ? `（ほかの陣営には${f.servant.class}に見える）` : ''}${f.servant.grapple ? `（格闘技：${f.servant.grapple}）` : ''}`, { factions: [f.id], keep: true });
  if (f.id === state.playerId && f.servant.aspect) api.log(state, 'narr', fill(T.aspect, { S: S(f), aspect: f.servant.aspect }), `アルターエゴの側面：${f.servant.aspect}${f.servant.lostSkill ? `（欠けた霊基：${f.servant.lostSkill}は使えない）` : ''}`, { factions: [f.id], keep: true });
  if (f.id === state.playerId && f.servant.role) api.log(state, 'narr', fill(T.role, { S: S(f), role: f.servant.role }), `プリテンダーの役：${f.servant.role}（${f.servant.roleType}の型）`, { factions: [f.id], keep: true });
  if (f.id !== state.playerId && me?.masterAlive) api.log(state, 'narr', T.introNpc, `世界：陣営${f.id}の英霊が${clsOf(f)}`, { factions: [me.id] });
}

// ---------- 戦いの中の倍率 ----------
const forgetCap = (f) => { const k = skillOf(f, /忘却補正/); const v = k?.value || 0; return v >= 5 ? X.forget.capA : v >= 4 ? X.forget.capB : X.forget.cap; };
const grudgeOf = (state, f) => (state.grudge ||= {})[f.id] ||= {};
/** 攻める側：忘却補正（自分を傷つけた陣営への恨み） */
export function atkMul(state, atk, def) {
  let m = 1;
  if (skillOf(atk, /忘却補正/)) { const n = state.grudge?.[atk.id]?.[def.id] || 0; if (n) m *= Math.min(forgetCap(atk), 1 + X.forget.per * n); }
  if (isGrappler(atk)) m *= X.grappler.atk[rankKey(grappleRank(atk))]; // 白兵：格闘技のランク
  if (isPretender(atk) && !atk.servant.unmasked && (state._round || 1) === 1 && !(atk.metOnce || {})[def.id]) m *= X.pretender.masque; // 仮面の剣劇：役が信じられている間、初めての相手に最初の一合
  if (isPretender(atk) && atk.servant.unmasked) m *= X.pretender.vainAtk; // 虚飾
  return m;
}
const grappleRank = (f) => (f.servant.grapple ? skillOf(f, new RegExp(`^${f.servant.grapple.replace(/[()（）]/g, '.')}`))?.value || 3 : 3);
/** 狙撃を受けた時（グラップラーの不得意「間合い」） */
export const snipeTakenMul = (t) => (isGrappler(t) ? X.grappler.snipeTaken : 1);
/** 撤退：グラップラーに組み付かれた相手は退きにくい（resolveBattle の used） */
export function retreatAdj(state, f, foe, used) {
  const g = used?.[f.id]?.grabbedBy; if (!g) return 0;
  const gf = state.factions.find((x) => x.id === g); return gf ? -X.grappler.grab[rankKey(grappleRank(gf))] : 0;
}
/** 受ける側：恨みを積む（1戦に1回）・シールダーの守り（同じ場所の同盟の英霊） */
export function takenMul(state, atk, def, used, api) {
  if (isGrappler(atk) && used?.[def.id] && !used[def.id].grabbedBy && (state._round || 1) === 1) { // 組み討ち：最初の一合で傷を負わせた
    used[def.id].grabbedBy = atk.id;
    api?.log(state, 'narr', fill(T.grab, { S: S(atk), T: S(def) }), `組み討ち：${S(def)}は退きにくい（撤退−${X.grappler.grab[rankKey(grappleRank(atk))]}）`, { factions: [atk.id, def.id] });
  }
  if (skillOf(def, /忘却補正/) && used?.[def.id]) {
    const u = used[def.id]; u.grudged ||= {};
    if (!u.grudged[atk.id]) { u.grudged[atk.id] = true; const g = grudgeOf(state, def); g[atk.id] = (g[atk.id] || 0) + 1; }
  }
  if (isShielder(def)) return 1;
  const guard = state.factions.some((o) => o !== def && o.alive && isShielder(o) && o.location === def.location && pactOf(state, o, def)?.type === '同盟');
  return guard ? X.shield.allyTaken : 1;
}
/** 怨敵（いちばん恨みの積もった陣営）を倒した */
export function onDefeat(state, winner, loser, api) {
  const g = state.grudge?.[winner.id]; if (!g || !g[loser.id]) return;
  const top = Math.max(...Object.values(g));
  if (g[loser.id] < top) return;
  willChange(winner, X.forget.will);
  api.log(state, 'narr', fill(T.foeDown, { S: S(winner) }), `忘却補正：怨敵を倒した（戦意+${X.forget.will}）`, { factions: [winner.id, loser.id] });
}

// ---------- シールダー：守りの誓い ----------
/** マスターが狙われた（戦いの中・暗殺・マスター同士の戦い）。英霊がいれば割って入る：true なら、マスターは傷を受けない */
export function vowGuard(state, f, foe, api, dmg = 0) {
  if (!f?.alive || !f.masterAlive || !isShielder(f)) return false;
  if (typeof dmg === 'function') dmg = dmg(); // 乱数はシールダーの時だけ引く（ほかの回の乱数の流れを変えない）
  if (dmg > 0) f.sHp = Math.max(1, f.sHp - Math.round(dmg));
  api.log(state, 'narr', fill(T.vow, { S: S(f), Am: f.master.name }), `守りの誓い：マスターへの攻撃を英霊が受けた${dmg ? `（霊基−${Math.round(dmg)}）` : ''}`, { factions: [f.id, foe?.id].filter(Boolean) });
  return true;
}

DEC_HOOKS.vowGuard = vowGuard; // 暗殺（decisions.js）から
DEC_HOOKS.snipeTakenMul = (t) => snipeTakenMul(t); // 狙撃（decisions.js）から：グラップラーの間合い

// ---------- フェイカー：偽装が割れる・痕跡・不和 ----------
/** 戦いが始まった：フェイカーの偽装は、刃を交えると割れる */
export function battleStart(state, list, api) {
  for (const f of list) for (const o of list) if (f !== o && isPretender(f)) { (f._metNext ||= {})[o.id] = true; } // 仮面の剣劇は「初めて戦う相手」だけ（次の戦いから外す：extraPhase）
  for (const f of list) {
    if (!f?.servant?.trueClass || f.servant.trueClass !== 'フェイカー') continue;
    const fake = f.servant.class;
    f.servant = { ...f.servant, class: 'フェイカー', fakeClass: fake }; delete f.servant.trueClass;
    if (state.servantById) state.servantById[f.servant.id] = f.servant;
    api.log(state, 'narr', fill(T.fakerOut, { fake }), `偽装工作：${fake}に見せていた英霊は、フェイカーだった`, { factions: list.map((x) => x.id) });
  }
}
export const traceMul = (f) => (skillOf(f, /偽装工作/) ? X.faker.trace : 1);
/** 二つの陣営の間に偽の噂を流す */
export function sowDiscord(state, f, b, c, api) {
  frelAdd(state, b, c, X.faker.frel); frelAdd(state, c, b, X.faker.frel);
  api.log(state, 'narr', fill(T.discord, { Bm: b.master.name, Cm: c.master.name }), `不和：${b.master.name}と${c.master.name}の友好度${X.faker.frel}${f.id === state.playerId ? '' : `（仕掛けたのは陣営${f.id}）`}`, { factions: [state.playerId, f.id] });
}
const discordPairs = (state, f) => {
  const vis = state.factions.filter((o) => o !== f && o.alive && o.masterAlive && !o.hidden);
  const out = [];
  for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) out.push([vis[i], vis[j]]);
  return out;
};
registerDecision({ key: '不和の噂を流す', cat: '謀略',
  desc: `二つの陣営の間に、偽の噂を流して仲たがいさせる（その2陣営の友好度${X.faker.frel}・同盟が崩れやすくなる）。フェイカーの英霊だけ`,
  cond: (s, f) => {
    if (!skillOf(f, /偽装工作/) || !isFaker(f)) return { ok: false, hidden: true };
    if (!f.alive) return { ok: false, reason: '英霊がいない' };
    if (f._discordDay === s.turn) return { ok: false, reason: '今日はもう流した' };
    if (!discordPairs(s, f).length) return { ok: false, reason: '仲たがいさせる相手がいない' };
    return { ok: true };
  },
  choose: (s, f) => discordPairs(s, f).slice(0, 8).map(([b, c]) => ({ key: `${b.id}|${c.id}`, label: `${b.master.name}と${c.master.name}`, desc: pactOf(s, b, c) ? `いまは${pactOf(s, b, c).type}を結んでいる` : '' })),
  run: (s, f, api, target) => {
    const [bi, ci] = String(target || '').split('|'); const b = s.factions.find((x) => x.id === bi); const c = s.factions.find((x) => x.id === ci);
    if (!b || !c) return; f._discordDay = s.turn; sowDiscord(s, f, b, c, api);
  } });
TIME_DECISIONS.add('不和の噂を流す');

// ---------- 時間帯ごと ----------
export function extraPhase(state, api) {
  for (const f of state.factions) {
    if (f._metNext) { f.metOnce = { ...(f.metOnce || {}), ...f._metNext }; delete f._metNext; }
    if (!f.alive) continue;
    // フォーリナー：侵食（夜ごとに、いる場所の霊地が少しずつ蝕まれる）
    if (isForeigner(f) && state.phase === 'night' && f._erodeDay !== state.turn) {
      f._erodeDay = state.turn;
      const a = state.map.byId[f.location];
      if (a && a.owner && a.owner !== f.id && (a.eroded || 0) < X.foreigner.erodeMax) {
        a.eroded = (a.eroded || 0) + 1;
        f.svMana = Math.min(f.svManaMax, Math.round((f.svMana + X.foreigner.regen) * 100) / 100);
        const P = state.playerId;
        if (a.eroded === 1) api.log(state, 'narr', fill(T.erode, { place: a.name }), `侵食：${a.name}の霊地の恵み−${Math.round(X.foreigner.erodeStep * 100)}%（陣営${a.owner}の霊地）`, { factions: [a.owner === P || f.id === P ? P : a.owner] });
      }
    }
    // アルターエゴ：本体への想い（真名を見抜かれた後、日ごとに絆が下がる）
    if (isAlterEgo(f) && f.servant.unmasked && state.slotIdx === 0 && f._egoDay !== state.turn) { f._egoDay = state.turn; f.bond = Math.max(-100, Math.round((f.bond + X.alterEgo.bondDaily) * 10) / 10); }
    // 自己回復：英霊の魔力の蓄えが少しずつ戻る
    if (skillOf(f, /自己回復/) && f.svMana < f.svManaMax) f.svMana = Math.min(f.svManaMax, Math.round((f.svMana + X.avenger.regen) * 100) / 100);
    // NPCのフェイカー：朝に、ときどき不和の噂を流す
    if (state.slotIdx === 0 && f.id !== state.playerId && f.masterAlive && isFaker(f) && skillOf(f, /偽装工作/) && f._discordDay !== state.turn && state.rng.chance(X.faker.npcChance)) {
      const pairs = discordPairs(state, f).filter(([b, c]) => b.id !== state.playerId || c.id !== state.playerId);
      if (pairs.length) { const best = pairs.sort((p, q) => (pactOf(state, q[0], q[1]) ? 1 : 0) - (pactOf(state, p[0], p[1]) ? 1 : 0))[0]; f._discordDay = state.turn; sowDiscord(state, f, best[0], best[1], api); }
    }
  }
}

// ---------- 霊地の侵食・監督役の疑い（engine.js・overseer.js から） ----------
export const erodeMul = (a) => Math.max(0, 1 - (a.eroded || 0) * X.foreigner.erodeStep);
export const suspicionMul = (f) => (isForeigner(f) ? X.foreigner.suspicion : 1);
/** 絆の伸び（理想の側面・王の役） */
export const bondMul = (f) => f?.servant?.extraMods?.bond || 1;
/** 交渉・同盟の持ちかけ（プリテンダーの語り・王の役） */
export const pactAdd = (f) => (isPretender(f) ? X.pretender.talk + (f.servant.extraMods?.pact || 0) : 0);

// ---------- 真名を見抜かれた（engine.js の intelEvent から） ----------
export function onRevealed(state, obs, tgt, api) {
  const sv = tgt.servant;
  if (sv.unmasked || !(isAlterEgo(tgt) || isPretender(tgt))) return;
  const nsv = { ...sv, unmasked: true };
  const P = state.playerId; const fx = { factions: [...new Set([tgt.id, obs.id])] };
  if (isAlterEgo(tgt)) {
    const m = X.alterEgo.revealMul; nsv.extraMods = Object.fromEntries(Object.entries(sv.extraMods || {}).map(([k, v]) => [k, k === 'ambush' ? v * m : 1 + (v - 1) * m]));
    tgt.servant = nsv; if (state.servantById) state.servantById[nsv.id] = nsv;
    api.log(state, 'narr', fill(T.egoOut, { S: S(tgt) }), `本体への想い：${sv.aspect}の効き目×${m}・絆が日ごとに${X.alterEgo.bondDaily}`, fx);
  } else {
    tgt.servant = nsv; if (state.servantById) state.servantById[nsv.id] = nsv;
    const allies = state.factions.filter((o) => o !== tgt && o.alive && state.pactHist?.[[o.id, tgt.id].sort().join('|')]);
    for (const o of allies) frelAdd(state, o, tgt, X.pretender.vainFrel);
    api.log(state, 'narr', fill(T.vain, { role: sv.role, S: S(tgt) }), `虚飾：攻撃×${X.pretender.vainAtk}${allies.length ? `・協定を結んだ陣営との友好度${X.pretender.vainFrel}（${allies.length}陣営）` : ''}`, fx);
  }
  void P;
}
