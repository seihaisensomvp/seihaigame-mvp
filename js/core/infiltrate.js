// =============================================================
// infiltrate.js — 宝具「鞍替え」（データ：宝具効果.鞍替え: はい）
//   相手を傷つけずに契約を結ぶ宝具。戦闘では使わない。使い道は二つ。
//   ① 鞍替え：主を失った時、宝具で別の（英霊を失った）マスターと確実に契約し直す。距離も関係ない。
//      主との絆が「破綻」すると、自分から主を見限って鞍替えすることもある。
//   ② 潜入（主人公との口裏合わせ）：決断「潜入工作を命じる」。宝具で敵のマスターと偽りの契約を結び、
//      その陣営に潜り込む（その間は休戦扱い・英霊の力は少し落ちる）。毎朝、密書で敵の情報が届く。
//      幕引きは「内側から崩す」（敵の英霊に大きな傷・真名を看破・相手は激怒）か「何食わぬ顔で戻る」。
//      毎朝、見破られる危険がある（相手のマスターの観察眼しだい）。見破られると、英霊は傷を負って戻る。
// =============================================================
import { registerDecision, TIME_DECISIONS, visibleEnemies, DEC_GUARDS } from './decisions.js';
import { registerChoice, queueDecision, activateDecision } from './choices.js';
import { createPact, pairKey, frelAdd, bondTier, alignCompat, wishCompat, temperCompat, parseAlign } from './bond.js';
import { track } from './drama.js';
import { harmKin, knowsKin } from './world.js';
import { PPD, PHASE } from '../data/rules.js';

const S = (f) => `{{S:${f.id}}}`;
export const INFIL = {
  days: 2,              // 潜入の長さ（日）
  atkMul: 0.85,         // 潜入中、主の傍らで戦う英霊の力
  intel: 2.5,           // 毎朝の密書で得る手がかりの量
  exposeBase: 0.2, exposePerObserve: 0.03, // 見破られる確率（毎朝）
  // ---- リスク（見破られた時） ----
  sealUse: 0.6,         // 見破った相手が、偽りの契約の令呪を使う確率（令呪が残っている時）
  suicide: 0.35,        // 令呪を使う時、自害を命じる確率（残りは「目的を吐かせる」）。絆が高いほど抗える
  suicideBondResist: 0.006, // 絆1につき、自害の確率を下げる割合（絆50で−30%）
  exposeDmg: 0.25,      // 包囲を斬り抜けて戻る時の霊基の傷（割合）
  // ---- リスク（英霊の心変わり） ----
  betrayBase: 0.02,     // 毎朝、本当に寝返る確率の基本
  betrayCompat: 0.01,   // 潜入先のマスターとの相性が主より1高いごとに足す
  betrayBondLow: 2, betrayBondHigh: 0.3, // 絆「協調」未満は×2、絆40以上は×0.3
  betrayMax: 0.12,
  aidMul: 1.1,          // 寝返った英霊が付いた陣営の英霊の力（陰から援護する）
  // ---- 見返り ----
  shareMul: 0.6,        // 定時連絡：潜入先が他陣営について知っている手がかりの何割を受け取るか
  hideMul: 0.4,
  // ---- 縁者・同行者への潜入（P1-1b）：令呪の危険は無いが、得るものも少ない ----
  via: {
    exposeMul: 0.7,     // 見破られる率の倍率（疑い深いマスター本人ではなく、身内を騙す）
    intelMul: 0.5,      // 毎朝の密書・定時連絡の量の倍率（身内が聞かされていることだけ）
    rageRel: -20,       // 見破られた時、相手マスターの友好度をさらに下げる
    rageFix: 30,        // 見破られた時、相手マスターのこちらへの執着
    hostageTruce: 3,    // 人質に取った時に迫る休戦（日）
    compOut: 3,         // 同行者を人質に取ると、相手の同行者は何日働けないか
    betrayMul: 0.3,     // 縁者に情が移る：基本の寝返り率の倍率（相手マスターとの相性は関係しない）
    betrayGood: 0.005,  // 善の英霊は情が移りやすい（毎朝の寝返り率に足す）
  },         // 潜入中、拠点のマスターが襲われる確率の倍率（英霊を連れていないので目立たない）
  sabotage: 0.45,       // 内側から崩す：敵の英霊の霊基の何割を削るか
  mana: 15,             // 宝具の魔力
  defectChance: 0.25,   // 絆「破綻」の時、毎朝主を見限る確率
  recallRel: -20,       // 令呪などで途中で呼び戻した時の、潜入先との友好度
  // 潜入中（英霊は潜入先にいる）は選べない決断：英霊が要るもの
  servantCats: ['クラス', '宝具'],
  servantKeys: ['サーヴァントと修行する', '狙撃する', '宝具で狙撃する', '暗殺を試みる', '魂喰い', '決戦を申し込む', '陣地を作成する', '英霊に師事する', '英霊に道具を作らせる', '武器を鍛えてもらう', 'カメオを作らせる', '英霊と語らう', '物販をする', '議事録を検閲・配布する', '監督役を暗殺する', '別行動する', '合流する', '正体を隠す', '同盟相手を裏切る'],
};
/** 潜入中か（英霊は潜入先の陣営と一緒にいる） */
export const isInfiltrating = (f) => !!f?.infil;
DEC_GUARDS.push((s, f, d) => (f.infil && (INFIL.servantCats.includes(d.cat) || INFIL.servantKeys.includes(d.key)) ? `英霊は潜入中（${byId(s, f.infil.target)?.master.name || '敵'}の陣営にいる）。マスターだけでできることしか選べない` : null));
export const hasTurncoat = (f) => /はい|する|true|yes/i.test(String([].concat(f?.servant?.npEffect?.鞍替え || [])[0] || ''));
const byId = (s, id) => s.factions.find((f) => f.id === id);
const npName = (f) => f.servant.noblePhantasms?.[0]?.name || '宝具';
const lone = (s) => s.factions.filter((f) => !f.alive && f.masterAlive && !f.retired && !f.merged && f.seals >= 1);

/** 戦闘で宝具（鞍替え）は使わない */
export const npUsable = (f) => !hasTurncoat(f);
/** 潜入中は、主の傍らで戦う力が少し落ちる／寝返った英霊が陰から援護する陣営は少し強い */
export const infilMul = (f) => (f?.infil && f.infil.until >= 0 ? INFIL.atkMul : 1) * (f?.turncoatAid ? INFIL.aidMul : 1);

// ---------- ① 鞍替え ----------
/** 主を失った英霊：宝具で、英霊を失ったマスターと確実に契約し直す（recontract は engine から） */
export function turncoatStrays(state, api, recontract) {
  for (const sv of state.factions.filter((f) => f.alive && !f.masterAlive && hasTurncoat(f))) {
    const cands = lone(state);
    if (!cands.length) continue;
    // 選ぶのは、いちばん「勝てそうな」主（練度の合計が高い）。主人公なら、主人公が受けるかを選ぶ
    const L = cands.sort((a, b) => Object.values(b.master.prof).reduce((x, y) => x + y, 0) - Object.values(a.master.prof).reduce((x, y) => x + y, 0))[0];
    api.log(state, 'climax', `${S(sv)}は、最後の魔力で一本の矢を放った。『${npName(sv)}』――矢は誰も傷つけず、${L.master.name}の手の甲へと吸い込まれていく。`, `宝具（鞍替え）：${L.master.name}と契約を結ぶ`, { factions: [sv.id, L.id], important: true });
    if (L.id === state.playerId) { queueDecision(state, { kind: 'recontractChance', target: sv.id, compat: 10 }); continue; }
    recontract(state, L, sv, 10, 1);
  }
}
/** 絆が「破綻」した主を見限る（英霊を失ったマスターがいる時だけ） */
export function turncoatDefect(state, api, recontract) {
  for (const f of state.factions.filter((x) => x.alive && x.masterAlive && hasTurncoat(x) && bondTier(x.bond) === '破綻' && !x.infil)) {
    const cands = lone(state).filter((L) => L !== f);
    if (!cands.length || !state.rng.chance(INFIL.defectChance)) continue;
    const L = state.rng.pick(cands);
    api.log(state, 'climax', `${S(f)}は、何も言わずに弓を引いた。矢は${L.master.name}へ――『${npName(f)}』。${f.master.name}の手の甲から、令呪の熱が消えていく。`, `宝具（鞍替え）：絆が破綻した主を見限った`, { factions: [f.id, L.id], important: true });
    const oldId = f.id;
    recontract(state, L, f, 0, 1);
    // 見限られた主は、英霊を失ったマスターとして残る
    const old = byId(state, oldId);
    if (old) { old.merged = null; old.alive = false; old.loneSince = state.phaseIndex; old.lostServant = true; if (!old.tags.includes('脱落マスター')) old.tags.push('脱落マスター'); }
  }
}

// ---------- ② 潜入 ----------
TIME_DECISIONS.add('潜入工作を命じる');
const infilTargets = (s, f) => visibleEnemies(s, f).filter((o) => o.alive && o.masterAlive && !o.hidden && (s.intel[f.id]?.[o.id]?.contacted || s.seen?.[o.id]));
registerDecision({
  key: '潜入工作を命じる', cat: '謀略',
  desc: `【宝具の口裏合わせ】英霊が宝具で敵のマスターと偽りの契約を結び、その陣営に潜り込む（${INFIL.days}日・魔力${INFIL.mana}）。その間は休戦になり、毎朝、密書で敵の情報が届く。英霊の力は少し落ちる（×${INFIL.atkMul}）。毎朝、見破られる危険がある（見破られると、偽りの契約の令呪で自害や白状を命じられることも）。絆が低いと、英霊が本当に寝返ることもある。見返り：潜入先が知っている他陣営の情報も届き、マスターは狙われにくくなる。幕引きは「内側から崩す」か「何食わぬ顔で戻る」。マスター本人ではなく縁者・同行者と契約すれば、令呪の危険は無く見破られにくいが、届く情報は少なく、幕引きは「人質に取る」になる`,
  cond: (s, f) => {
    if (!hasTurncoat(f) || !f.masterAlive) return { ok: false, hidden: true };
    if (!f.alive) return { ok: false, reason: '英霊がいない' };
    if (f.infil) return { ok: false, reason: '潜入中' };
    if ((f.bond ?? 0) < 10) return { ok: false, sealed: true, reason: '口裏を合わせるには、絆が「協調」以上必要' };
    if (f.mana < INFIL.mana) return { ok: false, reason: '魔力が足りない' };
    return infilTargets(s, f).length ? { ok: true } : { ok: false, reason: '潜り込める相手（出会ったことのある敵）がいない' };
  },
  choose: (s, f) => infilTargets(s, f).flatMap((o) => [
    { key: o.id, label: `{{S:${o.id}}}の陣営（${o.master.name}本人）`, desc: `見破られる危険：2日目の朝からおよそ${Math.round(exposeChance(o, f) * 100)}%ずつ（相手の令呪${o.seals}画：見破られると自害・白状を命じられることも）／寝返りの危険：${Math.round(betrayChance(o, f) * 100)}%ずつ。幕引きに「内側から崩す」` },
    ...viaTargets(s, f, o).map((v) => ({ key: `${o.id}|${v.kind}:${v.id}`, label: `{{S:${o.id}}}の陣営の${v.label}`, desc: `令呪の危険なし・見破られる危険：およそ${Math.round(exposeChance(o, f, v) * 100)}%ずつ（見破られると${o.master.name}は激怒する）／届く情報は少なめ／寝返りの危険：${Math.round(betrayChance(o, f, v) * 100)}%ずつ。幕引きに「人質に取る」` })),
  ]),
  run: (s, f, api, key) => { const [oid, vk] = String(key).split('|'); const o = byId(s, oid); startInfil(s, f, o, api, vk ? viaTargets(s, f, o).find((v) => `${v.kind}:${v.id}` === vk) : null); },
});
/** 縁者・同行者への潜入の相手（こちらが知っている縁者・働ける同行者） */
function viaTargets(s, f, o) {
  if (!o) return [];
  const kin = (s.kin || []).filter((k) => k.fid === o.id && k.status === '平穏' && knowsKin(s, f, k)).map((k) => ({ kind: 'kin', id: k.id, name: k.name, label: `${k.rel}の${k.name}（${o.master.name}の縁者）` }));
  const c = o.companion && o.companion.injured <= 0 ? [{ kind: 'comp', id: 'c', name: o.companion.data.name, label: `${o.companion.data.role || '同行者'}の${o.companion.data.name}（同行者）` }] : [];
  return [...kin, ...c];
}
/** 見破られる確率：相手の観察眼が高いほど上がり、主の策謀（口裏合わせの巧さ）と英霊の鑑識眼・カリスマで下がる */
const skillV = (f, re) => Math.max(0, ...(f?.servant?.skills || []).filter((k) => re.test(k.name)).map((k) => k.value || 0));
function exposeChance(o, f = null, via = f?.infil?.via) {
  const guard = f ? (f.master.prof.scheme || 2) * 0.02 + skillV(f, /鑑識眼|話術|カリスマ/) * 0.01 : 0;
  return Math.max(0.03, Math.min(0.5, (INFIL.exposeBase + (o.master.prof.observe || 2) * INFIL.exposePerObserve - guard) * (via ? INFIL.via.exposeMul : 1)));
}
function startInfil(s, f, o, api, via = null) {
  if (!o) return;
  f.mana = Math.max(0, f.mana - INFIL.mana);
  f.infil = { target: o.id, start: s.phaseIndex, until: s.phaseIndex + INFIL.days * PPD, via: via ? { kind: via.kind, id: via.id, name: via.name } : null };
  f.split = { companion: null, infil: true, attackMul: INFIL.hideMul }; f.location = o.location; // 別行動：英霊は潜入先へ。マスターは拠点に残る
  createPact(s, f, o, '休戦', INFIL.days);
  const fx = { factions: [f.id] };
  api.log(s, 'talk', `「――段取りは、さっき話した通りだ。俺が向こうに付いたふりをする。……信じて待っていてくれ」`, '口裏合わせ', { ...fx, speaker: 'servant' });
  if (via) api.log(s, 'climax', `夜陰に紛れて、${S(f)}は${via.name}の前に姿を見せた。『${npName(f)}』――矢は傷ひとつ付けず、偽りの契約を結ぶ。${o.master.name}の身内を守る、もう一騎の英霊として。${o.master.name}は、思わぬ味方を得たと胸をなで下ろしている。`, `潜入開始（${via.name}と契約）：${INFIL.days}日・休戦（見破られる危険：2日目の朝から${Math.round(exposeChance(o, f) * 100)}%ずつ・令呪の危険なし）`, { ...fx, important: true });
  else api.log(s, 'climax', `夜陰に紛れて、${S(f)}は${o.master.name}の前に姿を見せた。『${npName(f)}』――矢は傷ひとつ付けず、偽りの契約を結ぶ。${o.master.name}は、新たな英霊を得たと信じている。`, `潜入開始：${INFIL.days}日・休戦（見破られる危険：2日目の朝から${Math.round(exposeChance(o, f) * 100)}%ずつ）`, { ...fx, important: true });
  api.log(s, 'narr', `ここからは別行動だ。${S(f)}は${o.master.name}の陣営と共に動き、${f.master.name}は拠点でひとり、密書を待つ。`, `潜入中：英霊は戦いに出ない（潜入先に紛れている）。マスターだけでできる決断しか選べない。令呪で呼び戻すと潜入は終わる`, fx);
}
/** 英霊と、あるマスターとの相性（属性・願い・性格×口調） */
const compatOf = (master, sv) => alignCompat(master.alignment, sv.alignment).value + wishCompat(master.wishTags, sv.wishTags).value + temperCompat(master, sv).value;
/** 見破られた時、相手が令呪で自害を命じる確率（相手に令呪がある時の全体の確率） */
function suicideChance(o, f) {
  if (!(o.seals >= 1) || f.infil?.via) return 0; // 縁者・同行者は令呪を持たない
  return Math.max(0, INFIL.sealUse * INFIL.suicide * (1 - Math.min(0.8, Math.max(0, f.bond ?? 0) * INFIL.suicideBondResist)));
}
/** 毎朝、英霊が本当に寝返る確率（絆が低い・潜入先のマスターと相性が良いほど高い） */
function betrayChance(o, f, via = f.infil?.via) {
  const gap = via ? 0 : compatOf(o.master, f.servant) - compatOf(f.master, f.servant); // 縁者：相手マスターとの相性ではなく、身内に情が移るか
  const good = via && parseAlign(f.servant.alignment || '').good > 0 ? INFIL.via.betrayGood : 0;
  const b = f.bond ?? 0;
  const bm = b < 10 ? INFIL.betrayBondLow : b >= 40 ? INFIL.betrayBondHigh : 1;
  return Math.min(INFIL.betrayMax, Math.max(0, (INFIL.betrayBase * (via ? INFIL.via.betrayMul : 1) + good + Math.max(0, gap) * INFIL.betrayCompat) * bm));
}
/** 毎朝：密書・見破られる危険・心変わり・期限 */
export function infilMorning(s, api) {
  for (const f of s.factions.filter((x) => x.infil)) {
    const o = byId(s, f.infil.target);
    const fx = { factions: [f.id] };
    if (!o?.alive || !f.alive || !f.masterAlive) { endInfil(s, f, null, api, '潜入先が無くなった'); continue; }
    const watched = s.phaseIndex - f.infil.start >= PPD; // 潜り込んだ翌朝は、まだ疑われない
    const pe = watched ? exposeChance(o, f) : 0; const pb = watched ? betrayChance(o, f) : 0;
    if (f.id === s.playerId) api.log(s, 'system', `潜入${Math.floor((s.phaseIndex - f.infil.start) / PPD) + 1}日目の朝`, `見破られる率${Math.round(pe * 100)}%（相手の観察眼${o.master.prof.observe || 2}・主の策謀${f.master.prof.scheme || 2}）${f.infil.via ? `／ 令呪の危険なし（${f.infil.via.name}と契約している）／ 英霊が本当に寝返る率${Math.round(pb * 100)}%（絆・${f.infil.via.name}に情が移るか）` : `／ 見破られた時に令呪で自害させられる率${Math.round((pe ? suicideChance(o, f) : 0) * 100)}%（相手の令呪${o.seals}画・絆${Math.round(f.bond ?? 0)}で抗う）／ 英霊が本当に寝返る率${Math.round(pb * 100)}%（絆・相手のマスターとの相性）`}`, fx);
    if (pb && s.rng.chance(pb)) { betray(s, f, o, api); continue; }
    if (pe && s.rng.chance(pe)) { exposed(s, f, o, api); continue; }
    const via = f.infil.via;
    api.intelEvent(s, f, o, 'exchange', { amount: INFIL.intel * (via ? INFIL.via.intelMul : 1) });
    track(s, f, o, PPD);
    const home = s.map.byId[o.home]?.name || '不明';
    if (via) api.log(s, 'clue', `《密書》${via.name}の話では、${S(o)}の陣営は${s.map.byId[o.location]?.name || '不明'}にいる。拠点は${home}。方針は「${o.policy || '不明'}」らしい。`, `潜入中の英霊からの報告（${via.name}経由・情報は少なめ×${INFIL.via.intelMul}・居場所は1日追える）`, fx);
    else api.log(s, 'clue', `《密書》${S(o)}の陣営は${s.map.byId[o.location]?.name || '不明'}にいる。拠点は${home}。方針は「${o.policy || '不明'}」。英霊の調子：霊基${Math.round(o.sHp)}/${o.sMaxHp}。`, '潜入中の英霊からの報告（居場所は1日追える）', fx);
    shareIntel(s, f, o, api);
    if (s.phaseIndex >= f.infil.until + PPD || f.id !== s.playerId) { if (s.phaseIndex >= f.infil.until) endInfil(s, f, 'quiet', api, '期限が過ぎた'); continue; } // 返事が無ければ、静かに戻る
    if (s.phaseIndex >= f.infil.until && !f.infil.asked) { f.infil.asked = true; queueDecision(s, { kind: 'infilEnd' }); activateDecision(s, api); }
  }
}
/** 定時連絡：潜入先の陣営が、ほかの陣営について知っていること（推理・居場所・協定）を受け取る */
function shareIntel(s, f, o, api) {
  const got = []; const via = f.infil?.via; const mul = INFIL.shareMul * (via ? INFIL.via.intelMul : 1);
  for (const t of s.factions) {
    if (t === f || t === o || !t.alive) continue;
    const or = s.intel[o.id]?.[t.id]; const mr = s.intel[f.id]?.[t.id];
    if (!or?.contacted || !mr) continue;
    const pact = pactOf2(s, o, t);
    if (or.revealed && !mr.revealed && !via) { api.intelEvent(s, f, t, 'exchange', { amount: 3, friendly: true, full: true }); got.push(`${S(t)}の真名`); }
    else if (or.pct > mr.pct) { const before = mr.pct; api.intelEvent(s, f, t, 'exchange', { amount: Math.max(0.3, ((or.points - (mr.points || 0)) * mul) / 6), friendly: true }); got.push(`${S(t)}の推理（${before}→${s.intel[f.id][t.id].pct}%）`); }
    if (or.contacted) { track(s, f, t, PPD); s.seen ||= {}; if (f.id === s.playerId) s.seen[t.id] = true; }
    if (pact) got.push(`${o.master.name}と${t.master.name}の${pact.type}`);
  }
  if (got.length) api.log(s, 'clue', `《定時連絡》${o.master.name}の陣営が掴んでいる、ほかの陣営の話も届いた――${got.join('、')}。`, `潜入先の情報を受け取った（手がかりの${Math.round(mul * 100)}%${via ? '・身内経由なので真名は届かない' : ''}・居場所は1日追える）`, fx2(f));
}
const fx2 = (f) => ({ factions: [f.id] });
const pactOf2 = (s, a, b) => { const p = s.pacts?.[pairKey(a.id, b.id)]; return p && p.until >= s.phaseIndex ? p : null; };
/** 見破られた：令呪で自害／令呪で目的を吐かされる／包囲を斬り抜けて戻る */
function exposed(s, f, o, api) {
  delete s.pacts[pairKey(f.id, o.id)];
  frelAdd(s, f, o, -40);
  const fx = { factions: [f.id, o.id], important: true };
  api.log(s, 'climax', `見破られた。${o.master.name}の顔色が変わる。「――貴様、最初から！」`, `潜入が露見：休戦は破れ、${o.master.name}は激怒している`, fx);
  if (f.infil?.via) { // 身内を騙していた：令呪は無いが、相手マスターは激怒する
    frelAdd(s, f, o, INFIL.via.rageRel);
    const r = (o.fix ||= {})[f.id] ||= { s: 0, m: 0, why: '' }; r.m = Math.min(100, r.m + INFIL.via.rageFix); r.why = '身内を騙された';
    track(s, o, f, PPD * 2);
    api.log(s, 'climax', `「よくも、${f.infil.via.name}を――！」${o.master.name}の怒りは、英霊を騙された時の比ではない。`, `身内への潜入が露見：令呪の危険は無いが、${o.master.name}は激怒（友好度${INFIL.via.rageRel}・執着+${INFIL.via.rageFix}・2日間こちらを追う）`, fx);
  }
  const useSeal = !f.infil?.via && o.seals >= 1 && s.rng.chance(INFIL.sealUse);
  if (useSeal) {
    o.seals--;
    const pS = INFIL.suicide * (1 - Math.min(0.8, Math.max(0, f.bond ?? 0) * INFIL.suicideBondResist));
    if (s.rng.chance(pS)) {
      api.log(s, 'climax', `${o.master.name}の手の甲で、令呪が赤く灼けた。「偽りでも、契約は契約だ。――令呪をもって命ずる。自害せよ」`, `令呪（偽りの契約）：自害を命じた（確率${Math.round(pS * 100)}%・絆で抗った分を差し引き）`, fx);
      api.log(s, 'climax', `${S(f)}の手が、意思に逆らって動く。${f.master.name}のもとへ届いたのは、最後の密書だけだった。――「すまない。帰れそうにない」`, `英霊を失った（${f.master.name}は英霊を失ったマスターとして続ける）`, fx);
      f.infil = null; f.split = null; f.location = f.home;
      f.sHp = 0; f.alive = false; api.becomeLone(s, f);
      return;
    }
    api.intelEvent(s, o, f, 'declare', { amount: 3, inPerson: true, friendly: true, full: true });
    track(s, o, f, PPD * 2);
    api.log(s, 'climax', `令呪が灼ける。「令呪をもって命ずる。お前の本当の主と、その狙いを話せ」――${S(f)}の口が、意思に逆らって開く。${f.master.name}の拠点、方針、そして自らの真名まで。`, `令呪（偽りの契約）：目的を吐かされた（${o.master.name}は真名・拠点・方針を知り、2日間こちらの居場所を追える）`, fx);
  }
  const dmg = Math.round(f.sMaxHp * INFIL.exposeDmg);
  f.sHp = Math.max(1, f.sHp - dmg);
  backHome(f);
  api.log(s, 'climax', `${S(f)}は包囲を斬り抜け、傷だらけで${f.master.name}のもとへ戻った。`, `英霊の霊基−${dmg}`, fx);
  f.infil = null;
}
/** 英霊の心変わり：偽りの契約を、本物にしてしまう */
function betray(s, f, o, api) {
  const fx = { factions: [f.id, o.id], important: true };
  delete s.pacts[pairKey(f.id, o.id)];
  const via = f.infil?.via;
  if (via) api.log(s, 'climax', `その朝、密書は届かなかった。代わりに届いたのは、一枚の紙切れだけ。――「${via.name}を、騙し続けることはできない。……守ると約束してしまった」`, `英霊の心変わり：${via.name}に情が移り、本当に寝返った（絆${Math.round(f.bond ?? 0)}）`, fx);
  else api.log(s, 'climax', `その朝、密書は届かなかった。代わりに届いたのは、一枚の紙切れだけ。――「あちらのマスターの方が、私の願いに近い。……悪く思うな」`, `英霊の心変わり：本当に寝返った（絆${Math.round(f.bond ?? 0)}・${o.master.name}との相性が良かった）`, fx);
  api.log(s, 'climax', `${f.master.name}の手の甲から、令呪の熱がすっと引いていく。${S(f)}は、${o.master.name}の陣営に付いた。これからは${S(o)}を陰から援護するだろう。`, `英霊を失った（${f.master.name}は英霊を失ったマスターとして続ける）／ ${o.master.name}の陣営：英霊の力×${INFIL.aidMul}・霊基が回復・こちらの拠点と方針を知った`, fx);
  track(s, o, f, PPD * 2);
  o.turncoatAid = { from: f.id, since: s.phaseIndex };
  o.sHp = Math.min(o.sMaxHp, o.sHp + Math.round(o.sMaxHp * 0.3));
  frelAdd(s, f, o, -60);
  f.infil = null; f.split = null; f.location = f.home;
  f.sHp = 0; f.alive = false; f.tags.push(`寝返り→${o.master.name}`); api.becomeLone(s, f);
}
function endInfil(s, f, key, api, why = '') {
  const o = byId(s, f.infil?.target); const fx = { factions: [f.id] };
  if (o) delete s.pacts[pairKey(f.id, o.id)];
  if (key === 'sabotage' && f.infil?.via) key = 'hostage'; // 身内への潜入では、英霊の背後には立てない
  if (key === 'hostage' && o?.alive && f.infil?.via) {
    takeHostage(s, f, o, f.infil.via, api);
  } else if (key === 'sabotage' && o?.alive) {
    const dmg = Math.round(o.sMaxHp * INFIL.sabotage);
    o.sHp = Math.max(1, o.sHp - dmg);
    frelAdd(s, f, o, -50);
    api.intelEvent(s, f, o, 'declare', { amount: 3, inPerson: true, friendly: true, full: true });
    api.log(s, 'climax', `幕引きの夜。${S(f)}は、背を預けてきた${S(o)}に、至近から矢を放った。――内側からの一撃。${o.master.name}が気づいた時には、もう遅い。`, `内側から崩した：${o.servant.class}の霊基−${dmg}・真名を看破・${o.master.name}は激怒`, { factions: [f.id, o.id], important: true });
    api.bondChange(s, f, 3, '潜入をやり遂げた', api);
  } else {
    api.log(s, 'narr', `${S(f)}は何食わぬ顔で${o ? `${o.master.name}のもとを` : '潜入先を'}離れ、${f.master.name}の傍らに戻った。${why ? `（${why}）` : '偽りの契約は、静かにほどけた。'}`, '潜入を終えた（相手には気づかれていない）', fx);
    if (o) frelAdd(s, f, o, -5);
  }
  f.infil = null; backHome(f);
}
/** 人質に取る：縁者（または同行者）を連れ去り、休戦を迫る */
function takeHostage(s, f, o, via, api) {
  const fx = { factions: [f.id, o.id], important: true };
  api.log(s, 'climax', `幕引きの夜。${S(f)}は、何も知らない${via.name}の手を取った。「――しばらく、私と一緒に来てもらう」 偽りの契約の主は、そのまま人質になった。`, `人質に取った：${via.name}`, fx);
  if (via.kind === 'kin') { const k = (s.kin || []).find((x) => x.id === via.id); if (k && k.status === '平穏') harmKin(s, k, f, 'kidnap', api); }
  else if (o.companion) { o.companion.injured = Math.max(o.companion.injured || 0, INFIL.via.compOut * PPD); frelAdd(s, f, o, -30); }
  createPact(s, f, o, '休戦', INFIL.via.hostageTruce);
  api.log(s, 'climax', `「${via.name}を返してほしければ、${INFIL.via.hostageTruce}日、刃を収めろ」――${o.master.name}は、唇を噛んでうなずくしかなかった。`, `${o.master.name}と休戦${INFIL.via.hostageTruce}日（人質と引き換え）${via.kind === 'comp' ? `・相手の同行者は${INFIL.via.compOut}日働けない` : '・人質は相手が倒れると解放される'}。善の英霊は人質を取ることを嫌う`, fx);
  if (parseAlign(f.servant.alignment || '').good > 0) api.bondChange(s, f, -3, '身内を人質に取らせた', api);
  else api.bondChange(s, f, 2, '潜入をやり遂げた', api);
}
/** 潜入の終わり：別行動をやめ、英霊は主のもとへ戻る */
function backHome(f) { if (f.split?.infil) { f.split = null; f.location = f.home; } }
/** 移動の後に毎時間帯：英霊の居場所を潜入先に合わせる／途中で呼び戻されていたら潜入を終える */
export function infilSync(s, api) {
  for (const f of s.factions.filter((x) => x.infil)) {
    const o = byId(s, f.infil.target);
    if (!f.split?.infil) { // 令呪の転移などで、別行動が解かれた
      if (o) { delete s.pacts[pairKey(f.id, o.id)]; frelAdd(s, f, o, INFIL.recallRel); }
      api.log(s, 'climax', `${S(f)}は潜入先から姿を消し、${f.master.name}のもとへ戻った。${o ? `${o.master.name}は、偽りの契約に気づいただろう。` : ''}`, `潜入を途中で打ち切った（友好度${INFIL.recallRel}・休戦は破れた）`, { factions: [f.id], important: true });
      f.infil = null; continue;
    }
    if (!o?.alive || !f.alive || !f.masterAlive) { endInfil(s, f, null, api, '潜入先が無くなった'); continue; }
    f.location = o.location;
  }
}
/** 幕引きの選択肢（マスター本人：内側から崩す／縁者・同行者：人質に取る） */
function endOptions(f) {
  const quiet = { key: 'quiet', label: '何食わぬ顔で戻る', desc: '相手には気づかれない。得た情報はそのまま' };
  if (f?.infil?.via) return [{ key: 'hostage', label: `${f.infil.via.name}を人質に取る`, desc: `${INFIL.via.hostageTruce}日の休戦を迫る。相手は激怒する（善の英霊は嫌がる）` }, quiet];
  return [{ key: 'sabotage', label: '内側から崩す', desc: `敵の英霊の霊基を大きく削り（${Math.round(INFIL.sabotage * 100)}%）、真名を看破する。相手は激怒する` }, quiet];
}
registerDecision({
  key: '潜入を終わらせる', cat: '謀略', desc: '潜入の幕を引く：「内側から崩す」（縁者・同行者への潜入なら「人質に取る」）か「何食わぬ顔で戻る」',
  cond: (s, f) => (f.infil ? { ok: true } : { ok: false, hidden: true }),
  choose: (s, f) => endOptions(f),
  run: (s, f, api, key) => endInfil(s, f, key, api),
});
registerChoice('infilEnd', {
  build: (state, d, me) => (me?.infil ? { title: '潜入の幕引き', text: `潜入の期限が来た。${me.servant.class}から、最後の指示を求める密書が届いている。`, options: endOptions(me) } : null),
  resolve: (state, d, key, api) => { const me = state.factions.find((f) => f.id === state.playerId); if (me?.infil) endInfil(state, me, key, api); },
});
void PHASE;
