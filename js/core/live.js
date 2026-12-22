// =============================================================
// live.js — ライブ（DESIGN.md 104節・2026-12-01 ユーザーの案）
//   ・英霊のデータに「ライブ.*」か「固有: ライブ」があれば、決断でライブができる（今はカエサル）
//   ・ミニライブ（野外の演壇）：魔力少し・開けた場所か市街地
//   ・劇場のライブ（宝具の大展開）：魔力たくさん・1日1回・地下と路地では開けない。宝具の「場」がその日のあいだ残る
//   ・話題度（すぐ冷める）と人気度（たまる）で観客が増える。観客から魔力（チケット代）
//   ・近くの陣営に居場所が知られる。神秘の秘匿の警告の対象にはしない（ユーザーの決定）
//   ・ライブの後の物販は、よく売れ、お金か魔力を選べる（uniques.js の「物販をする」から goodsBoost を使う）
//   ・② 乱戦を劇場にする（予約の決断。engine.js resolveMeleeInner から meleeStage）・懐柔（tryCharm：友好度・休戦／同盟の申し出）
//   数値は rules.js の LIVE、文章は data/live.js。
//   データの書き方：ライブ.ミニ: 演壇の名前 ／ ライブ.劇場: 宝具の名前 ／ ライブ.台詞.ミニ・劇場・物販: 「台詞」
// =============================================================
import { LIVE as L, SLOTS, PACT } from '../data/rules.js';
import { LIVE_TEXT as TX, LIVE_LINES, LIVE_LABEL } from '../data/live.js';
import { registerDecision, TIME_DECISIONS } from './decisions.js';
import { track } from './drama.js';
import { deployField, fieldKind } from './skillFx.js';
import { frelAdd, pactOf, createPact } from './bond.js';
import { queueDecision } from './choices.js';
import { resolveRelation } from './dialogue.js';
import { isBrave, mindGuard, mindGuardName } from './signature.js';
const gloryResist = (o) => (o?.servant?.skills || []).some((k) => /^(在りし日の栄光|パニックカット)/.test(k.name)); // 精神干渉・動揺に強い
import { hasFounding } from './skillFx.js';

const S = (f) => `{{S:${f.id}}}`;
// 英霊ごとの地の文（データ「ライブ.文.<場面>」。バーナムの興行など）。無ければ data/live.js の文
const T = (state, f, ...path) => { let o = f.servant.live?.文; let d = TX; for (const p of path) { o = o?.[p]; d = d?.[p]; } const v = Array.isArray(o) && o.length ? o : d; return Array.isArray(v) ? state.rng.pick(v) : v; };
// 演出術（バーナム）：ショーの出来映え（観客×1.2・話題度と人気度の伸び×1.5）／閉じるは現実の帳：話題度が冷めにくい
const hasSk = (f, re) => (f?.servant?.skills || []).some((k) => re.test(k.name));
export const SHOWCRAFT = { crowd: 1.2, gain: 1.5, decay: 0.9 };
const craft = (f) => (hasSk(f, /^演出術/) ? SHOWCRAFT.gain : 1);
const one = (v) => (Array.isArray(v) ? v[0] : v) || '';
const r0 = (x) => Math.round(x);
const fill = (t, v) => String(t).replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m));
const dist = (s, a, b) => { const q = [[a, 0]]; const seen = new Set([a]); while (q.length) { const [x, d] = q.shift(); if (x === b) return d; for (const n of s.map.byId[x].neighbors) if (!seen.has(n)) { seen.add(n); q.push([n, d + 1]); } } return 99; };

/** ライブができる英霊か */
export const canLive = (f) => !!f?.alive && (Object.keys(f.servant.live || {}).length > 0 || (f.servant.uniques || []).some((u) => u.includes('ライブ')));
/** ライブの記録（話題度・人気度・回数） */
export const liveOf = (f) => (f.live ||= { buzz: 0, pop: 0, count: 0, day: 0, theaterDay: 0, last: null });

/** 舞台の名前 */
function stageName(f, kind) {
  const D = f.servant.live || {};
  if (kind === 'mini') return one(D.ミニ) || '野外の演壇';
  return one(D.劇場) || one(f.servant.npField?.名前) || theaterNp(f)?.name || '劇場';
}
/** 劇場を作る宝具（ライブ.劇場 → 宝具の場.宝具 → 場を作る宝具の順に探す） */
function theaterNp(f) {
  const nps = f.servant.noblePhantasms || [];
  const want = one(f.servant.live?.劇場) || one(f.servant.npField?.宝具);
  return (want && nps.find((n) => n.name.includes(want.replace(/（.*$/, '')))) || nps.find((n) => fieldKind(n) === 'field') || null;
}

/** 観客の見込み（決断の説明と、実際の人数の元） */
export function expected(state, f, kind) {
  const C = L[kind]; const lv = liveOf(f);
  const area = state.map.byId[f.location];
  const placeMul = Math.max(L.other, ...area.tags.map((t) => L.areaMul[t] || 0));
  const slot = SLOTS[state.slotIdx || 0]?.key;
  const mul = placeMul * (L.slotMul[slot] ?? 1) * (L.fameMul[f.servant.fame] ?? 1);
  const base = C.base * mul;
  const turnMul = f.turn?.sid === f.servant.id ? (f.turn.liveMul || 1) : 1; // 転機の効果「ライブの観客×N」（カエサル：プロデューサー）
  const own = Number(one(f.servant.live?.観客)) || 1; // ライブ.観客: 1.15 ＝ 英霊ごとの客寄せ（バーナムの従業員の亡霊の呼び込み）
  return { base, n: base * (1 + lv.buzz / L.buzzBoost) * (1 + lv.pop / L.popBoost) * turnMul * own, placeMul, slot };
}

/** その場所で開けるか */
function placeOk(state, f, kind) {
  const tags = state.map.byId[f.location].tags;
  if (kind === 'mini') return L.mini.places.some((t) => tags.includes(t));
  return !L.theater.notPlaces.some((t) => tags.includes(t));
}

/** ライブを行う（主人公の決断から。NPCは今は使わない） */
export function doLive(state, f, kind, api) {
  const C = L[kind]; const lv = liveOf(f);
  const area = state.map.byId[f.location];
  f.mana = Math.max(0, f.mana - C.mana);
  const ex = expected(state, f, kind);
  const n = Math.max(3, r0(ex.n * state.rng.range(0.8, 1.2) * (hasSk(f, /^演出術/) ? SHOWCRAFT.crowd : 1)));
  const ratio = n / ex.base;
  const tier = ratio >= L.crowdAt.great ? 'great' : ratio >= L.crowdAt.good ? 'good' : 'few';
  const v = { S: S(f), Am: f.master.name, loc: area.name, stage: stageName(f, kind), n: n.toLocaleString('ja-JP') };
  // 開演（劇場は宝具の場を残す）
  api.log(state, 'decision-done', fill(T(state, f, kind), v), `${kind === 'mini' ? 'ミニライブ' : '劇場のライブ'}：魔力−${C.mana}`, { factions: [f.id], important: kind === 'theater' });
  if (kind === 'theater') { const np = theaterNp(f); if (np) deployField(state, f, area, np, {}, api); lv.theaterDay = state.turn; }
  const own = f.servant.live?.台詞?.[kind === 'mini' ? 'ミニ' : '劇場'];
  api.log(state, 'speech', `${S(f)}：${state.rng.pick(own?.length ? own : LIVE_LINES[kind])}`, '', { factions: [f.id] });
  api.log(state, 'narr', fill(T(state, f, 'crowd', tier), v), `観客${n}人（見込み${r0(ex.n)}人・場所×${ex.placeMul}・${ex.slot}・話題度${r0(lv.buzz)}・人気度${r0(lv.pop)}）`, { factions: [f.id] });
  // 観客から魔力
  const nth = lv.day === state.turn ? (lv.todayN || 1) + 1 : 1; lv.todayN = nth; // 今日、何回目のショーか
  const tired = L.repeat[Math.min(nth, L.repeat.length) - 1]; // 同じ日に何度も開くと、客が飽きる（話題度・人気度・魔力・懐柔）
  const gain = Math.min(C.manaCap, r0(n * C.manaPer * tired));
  const before = f.mana; f.mana = Math.min(f.manaMax, f.mana + gain);
  if (f.mana > before) api.log(state, 'narr', fill(T(state, f, 'mana'), v), `観客から魔力+${r0(f.mana - before)}`, { factions: [f.id] });
  // 話題度・人気度
  const b0 = lv.buzz; const p0 = lv.pop;
  lv.buzz = Math.min(L.buzzMax, lv.buzz + C.buzz * (tier === 'great' ? 1.3 : 1) * craft(f) * tired);
  lv.pop = Math.min(L.popMax, lv.pop + C.pop * L.popGain[tier] * craft(f) * tired);
  lv.count++; lv.day = state.turn; lv.last = { kind, n, tier, at: state.phaseIndex };
  api.log(state, 'system', `${LIVE_LABEL.buzz} ${r0(b0)}→${r0(lv.buzz)}・${LIVE_LABEL.pop} ${r0(p0)}→${r0(lv.pop)}${tired < 1 ? `（今日${nth}回目：客が少し飽きている。伸び×${tired}）` : ''}`, '', { factions: [f.id] });
  api.bondChange(state, f, Math.round(C.bond * tired), 'ライブを任せてもらえた', api); // 同じ日に何度も開くと、英霊も慣れてくる
  // 近くの陣営に居場所が知られる
  const near = state.factions.filter((o) => o !== f && o.alive && !o.hidden && o.masterAlive && dist(state, o.location, f.location) <= C.leakRadius);
  for (const o of near) track(state, o, f, C.leakSlots);
  if (near.length) api.log(state, 'narr', TX.leak, `居場所が${near.length}陣営に知られた（${C.leakSlots}時間帯）`, { factions: [f.id] });
  for (const o of near) tryCharm(state, f, o, L.charm.near[kind] * tired, api, false); // ライブの近くにいた敵も、スターとして認識することがある
}

// ---------- 懐柔（スターとして認識した敵） ----------
/** 懐柔の確率（人気度・劇場に押し込めたか・宿敵か） */
export function charmChance(f, o, mul = 1) {
  const C = L.charm; const lv = liveOf(f);
  let p = (C.base + lv.pop * C.perPop) * mul;
  if (o && resolveRelation(f.servant, o.servant).type === '宿敵') p *= C.rival; // 宿敵は、そう簡単にファンにはならない
  return Math.min(C.max, Math.round(p * 1000) / 1000);
}
function tryCharm(state, f, o, mul, api, inTheater) {
  if (!o?.alive || !o.masterAlive || o === f) return false;
  if (mindGuard(o) || hasFounding(o)) { // 勇猛：魅了が効かない／建国の相：カリスマを打ち消す（一度だけ描写）
    const k = `brave:${o.id}`; const lv = liveOf(f); lv.braveSeen ||= [];
    const why = mindGuard(o) ? `${mindGuardName(o)}：懐柔（魅了）が効かない` : '建国の相：カリスマを打ち消す（懐柔が効かない）';
    if (!lv.braveSeen.includes(k)) { lv.braveSeen.push(k); api.log(state, 'narr', `{{S:${o.id}}}は、劇場の熱狂にも眉ひとつ動かさなかった。`, why, { factions: [f.id, o.id] }); }
    return false;
  }
  const p = (charmChance(f, o, mul) + (inTheater ? L.charm.melee : 0)) * (gloryResist(o) ? 0.5 : 1); // 在りし日の栄光：精神干渉への抵抗（懐柔の確率×0.5）
  if (!state.rng.chance(Math.min(L.charm.max, p))) return false;
  const v = { S: S(f), Am: o.master.name, Bm: o.master.name };
  (f.live.fans ||= []).includes(o.id) || f.live.fans.push(o.id);
  frelAdd(state, f, o, L.charm.frel);
  const tag = `懐柔：${o.master.name}の陣営がスターとして認識（${Math.round(p * 100)}%）・友好度+${L.charm.frel}`;
  if (o.id === state.playerId) { api.log(state, 'narr', fill(T(state, f, 'charmMe'), v), tag, { factions: [o.id, f.id] }); return true; } // 主人公は、気持ちが動くだけ（協定は押しつけない）
  if (f.id === state.playerId) {
    api.log(state, 'narr', fill(T(state, f, inTheater ? 'charm' : 'charmFar'), v), tag, { factions: [f.id, o.id] });
    if (!pactOf(state, f, o)) { const type = f.live.pop >= L.charm.allyPop ? '同盟' : '休戦'; api.log(state, 'narr', fill(T(state, f, 'charmOffer'), v), `懐柔：${type}の申し出`, { factions: [f.id, o.id] }); queueDecision(state, { kind: 'pactOffer', from: o.id, type, target: null }); }
    return true;
  }
  if (!pactOf(state, f, o)) createPact(state, f, o, '休戦', PACT.turns.休戦); // NPCどうし：休戦
  api.log(state, 'narr', fill(T(state, f, 'charm'), v), `${tag}・休戦（NPC陣営）`, { factions: [f.id, o.id] });
  return true;
}

// ---------- ② 乱戦を劇場にする ----------
/** 乱戦の始まりに呼ぶ（engine.js resolveMeleeInner）。劇場にしたら true（その乱戦は刃を交えずに終わる） */
export function meleeStage(state, area, everyone, api) {
  const M = L.melee;
  const f = everyone.find((x) => x.alive && x.masterAlive && canLive(x) && theaterNp(x) && f0ok(state, x));
  if (!f) return false;
  const lv = liveOf(f);
  const isMe = f.id === state.playerId;
  if (isMe ? lv.armed !== state.turn : (f.mana < M.mana + M.npcSpare || !state.rng.chance(M.npcChance))) return false;
  if (f.mana < M.mana) { if (isMe) api.log(state, 'system', '魔力が足りず、劇場は開けなかった', `乱戦の劇場：魔力${M.mana}が要る`, { factions: [f.id] }); return false; }
  f.mana -= M.mana; lv.meleeDay = state.turn; lv.armed = 0;
  const others = everyone.filter((x) => x !== f && x.alive);
  for (const x of others) x.location = area.id; // 途中参戦の陣営も、客席に押し込める
  const v = { S: S(f), loc: area.name, stage: stageName(f, 'theater') };
  const fx = { factions: everyone.map((x) => x.id), area: area.id };
  api.log(state, 'climax', fill(T(state, f, 'meleeOpen'), v), `乱戦の劇場：魔力−${M.mana}（1日1回）`, { ...fx, important: true });
  deployField(state, f, area, theaterNp(f), {}, api);
  const own = f.servant.live?.台詞?.乱戦;
  api.log(state, 'speech', `${S(f)}：${state.rng.pick(own?.length ? own : LIVE_LINES.melee)}`, '', fx);
  api.log(state, 'narr', fill(T(state, f, 'meleeOath'), v), '', fx);
  api.log(state, 'narr', fill(T(state, f, 'meleeShow'), v), '', fx);
  // チケット代：客席の英霊から魔力を少しずつ
  let got = 0;
  for (const x of others) { const t = Math.min(M.ticket, Math.max(0, x.mana), M.manaCap - got); x.mana -= t; got += t; }
  const before = f.mana; f.mana = Math.min(f.manaMax, f.mana + got);
  api.log(state, 'narr', fill(T(state, f, 'meleeTicket'), v), `チケット代：客席の${others.length}騎から魔力${got}（${S(f)}の魔力+${Math.round(f.mana - before)}）`, fx);
  lv.buzz = Math.min(L.buzzMax, lv.buzz + M.buzz * craft(f)); lv.pop = Math.min(L.popMax, lv.pop + M.pop * craft(f)); lv.count++; lv.day = state.turn;
  lv.last = { kind: 'melee', n: others.length, tier: 'great', at: state.phaseIndex };
  api.bondChange(state, f, M.bond, '乱戦を舞台に変えた', api);
  for (const x of others) tryCharm(state, f, x, 1, api, true);
  api.log(state, 'narr', fill(T(state, f, 'meleeEnd'), v), `${LIVE_LABEL.buzz}${Math.round(lv.buzz)}・${LIVE_LABEL.pop}${Math.round(lv.pop)}`, fx);
  return true;
}
const f0ok = (state, f) => (f.live?.meleeDay || 0) !== state.turn; // 1日1回

/** ショーの案内：主人公の英霊がショーを開ける時、1日目の昼に持ちかけ、まだ開いていなければ3日目の朝にもう一度（2026-12-02 作者の決定） */
export const GUIDE = { first: { day: 1, slot: 1 }, again: { day: 3, slot: 0 }, note: '決断の「生活」から「ミニライブをする」「劇場でライブを開く」を選ぶと、ショーを開けます。話題度が上がるほど、英霊は強くなります。' };
export function liveGuide(state, api) {
  const f = state.factions.find((x) => x.id === state.playerId);
  if (!f?.alive || !f.masterAlive || !canLive(f) || liveOf(f).count > 0) return;
  const g = (f.liveGuide ||= {}); const slot = state.slotIdx || 0;
  const step = !g.first && state.turn >= GUIDE.first.day && slot === GUIDE.first.slot ? 'first' : g.first && !g.again && state.turn >= GUIDE.again.day && slot === GUIDE.again.slot ? 'again' : null;
  if (!step) return;
  g[step] = true;
  const own = f.servant.live?.台詞?.[step === 'first' ? '案内' : '案内2'];
  if (own?.length) api.log(state, 'speech', `${S(f)}：${state.rng.pick(own)}`, 'ショーの案内', { factions: [f.id] });
  api.log(state, 'system', GUIDE.note, '', { factions: [f.id] });
}
/** 今日、何回ショーを開いたか */
export const showsToday = (state, f) => (f.live && f.live.day === state.turn ? f.live.todayN || 0 : 0);
/** 毎朝：話題度が冷める・人気度が少し減る */
export function liveMorning(state) {
  for (const f of state.factions) {
    if (!f.live) continue;
    f.live.buzz = Math.round(f.live.buzz * (hasSk(f, /^閉じるは現実の帳/) ? SHOWCRAFT.decay : L.buzzDecay) * 10) / 10; // 閉じるは現実の帳：余韻が残る
    f.live.pop = Math.max(0, f.live.pop - L.popDecay);
  }
}

/** 物販（uniques.js）：今日ライブをした後なら、売上の倍率と、魔力で受け取る量 */
export function goodsBoost(state, f) {
  const lv = f.live; if (!lv || lv.day !== state.turn) return null;
  const G = L.goods;
  return { money: Math.round((1 + lv.buzz / G.moneyBuzz) * 100) / 100, mana: r0(state.rng.int(G.mana[0], G.mana[1]) * (1 + lv.buzz / G.manaBuzz)), text: TX.goodsAfter, manaText: TX.goodsMana, line: f.servant.live?.台詞?.物販 };
}

/** 情報タブの「陣営」（自陣営）に出す行 */
export function liveRows(f) {
  if (!canLive(f)) return [];
  const lv = liveOf(f);
  return [[`${LIVE_LABEL.buzz}・${LIVE_LABEL.pop}`, `${LIVE_LABEL.buzz} ${r0(lv.buzz)}（${LIVE_LABEL.buzzNote}）／${LIVE_LABEL.pop} ${r0(lv.pop)}（${LIVE_LABEL.popNote}）／ライブ${lv.count}回`, '']];
}

// ---------- 決断 ----------
const descOf = (kind) => (s, f) => {
  const C = L[kind];
  const head = kind === 'mini'
    ? `${stageName(f, 'mini')}でミニライブを開く。一般の人が集まり、観客から魔力を少し得る。話題度・人気度が上がるほど人が集まる。開けた場所・市街地だけ`
    : `宝具『${stageName(f, 'theater')}』を大きく展開して、劇場でライブを開く。観客が多いほど魔力を取り返せる。劇場はその日のあいだ残る。1日1回・地下と路地では開けない`;
  if (!f || !canLive(f)) return head;
  const ex = expected(s, f, kind);
  return `${head}（魔力${C.mana}・観客の見込み約${r0(ex.n)}人・取り戻せる魔力は最大${C.manaCap}・近くの陣営に居場所が知られる／近くの敵がスターとして認識する見込み約${Math.round(charmChance(f, null, L.charm.near[kind]) * 100)}%・時間を使う）`;
};
const condOf = (kind) => (s, f) => {
  if (!f.masterAlive || !canLive(f)) return { ok: false, hidden: true };
  if (f.activity === '睡眠') return { ok: false, reason: '眠っている' };
  if (!placeOk(s, f, kind)) return { ok: false, reason: kind === 'mini' ? 'ここでは演壇を立てられない（開けた場所・市街地だけ）' : 'ここでは劇場を開けない（地下・路地）' };
  if (kind === 'theater' && liveOf(f).theaterDay === s.turn) return { ok: false, reason: '今日はもう劇場を開いた' };
  if (showsToday(s, f) >= L.perDay) return { ok: false, reason: `今日はもう${L.perDay}回開いた（客にも休みが要る）` };
  return f.mana >= L[kind].mana ? { ok: true } : { ok: false, reason: '魔力が足りない' };
};
TIME_DECISIONS.add('ミニライブをする');
TIME_DECISIONS.add('劇場でライブを開く');
registerDecision({ key: 'ミニライブをする', cat: '生活', desc: descOf('mini'), cond: condOf('mini'), run: (s, f, api) => doLive(s, f, 'mini', api) }, '物販をする');
registerDecision({ key: '劇場でライブを開く', cat: '生活', desc: descOf('theater'), cond: condOf('theater'), run: (s, f, api) => doLive(s, f, 'theater', api) }, '物販をする');
registerDecision({ key: '乱戦になったら劇場を開く', cat: '戦闘',
  desc: (s, f) => `今日のうちに三つ巴以上の乱戦になったら、宝具『${f ? stageName(f, 'theater') : '劇場'}』を展開して、敵を客席に押し込める。その乱戦は誰も死なずに終わり、客席の英霊から魔力（1騎${L.melee.ticket}・合計${L.melee.manaCap}まで）を取る。押し込めた敵は、スターとして認識すると矛を収めることがある${f && canLive(f) ? `（懐柔の見込み：1陣営あたり約${Math.round(Math.min(L.charm.max, charmChance(f, null) + L.charm.melee) * 100)}%）` : ''}。魔力${L.melee.mana}・1日1回・予約は今日だけ（時間を使わない）`,
  cond: (s, f) => {
    if (!f.masterAlive || !canLive(f) || !theaterNp(f)) return { ok: false, hidden: true };
    const lv = liveOf(f);
    if (lv.meleeDay === s.turn) return { ok: false, reason: '今日はもう乱戦の劇場を開いた' };
    if (lv.armed === s.turn) return { ok: false, reason: '予約済み（今日の乱戦で開く）' };
    return f.mana >= L.melee.mana ? { ok: true } : { ok: false, reason: '魔力が足りない' };
  },
  run: (s, f, api) => { liveOf(f).armed = s.turn; api.log(s, 'decision-done', `${S(f)}は、不敵に笑った。「乱戦か。――いいだろう、その時は私の舞台にしてやる」`, '乱戦の劇場：今日の乱戦で開く（予約）', { factions: [f.id] }); } }, '物販をする');
