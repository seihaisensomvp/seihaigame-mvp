// =============================================================
// world.js — 戦争の外側の人間関係
//   ・最初の因縁（マスター同士の確執。知っているものと、出会って判明するもの）
//   ・遭遇時の相手の態度（敵対的／中立的／友好的）→ 遭遇の選択肢が変わる
//   ・所持金（日常生活・家柄で増え、お出かけや疎開に使う）
//   ・お出かけ・デート（自分の英霊・他陣営のマスターや英霊。好みが少しずつ分かる）
//   ・縁者（家族や近しい人）：ふだんは支えになり、悪辣な陣営に狙われる。疎開させる・守る・逆に狙う
//   DOMには触れない。乱数は state.rng（進行と同じ。再現できる）
// =============================================================
import { pickScene } from './scenes.js';
import * as KIN_FOILED from '../data/scenes/kinFoiled.js';
import { hasArcana } from './arcana.js';
import { ARCANA_FX } from '../data/arcana.js';
import { TIES, KIN, DIRTY, MONEY, OUTING, DISPOSITION } from '../data/world.js';
import { PPD } from '../data/rules.js';
import { registerDecision, TIME_DECISIONS } from './decisions.js';
import { registerChoice, queueDecision, CHOICE_HOOKS } from './choices.js';
import { frelGet, frelAdd, factionTier, thinkingOf, parseAlign, createPact, pactOf } from './bond.js';
import { affGain, affOf, track } from './drama.js';
import { labelFor } from './intel.js';
import { secondOf, isBerserkServant, loreSentences } from './dialogue.js';
import * as WM from './warmth.js';
import { sakeDrunk } from './skillFx.js';
import { DATE_LINES, MOURN, LURE } from '../data/lure.js';

/** 他のファイル（lure.js）から、お出かけの後に処理を差し込む */
export const OUTING_HOOK = { after: null };
/** 最近使った台詞はしばらく選ばない（くり返し防止） */
export function fresh(state, id, list) {
  if (!list?.length) return '';
  const used = ((state.recentLines ||= {})[id] ||= []);
  const cand = list.map((t, i) => i).filter((i) => !used.includes(i));
  const i = state.rng.pick(cand.length ? cand : list.map((t, j) => j));
  used.push(i); while (used.length > Math.max(0, list.length - 1)) used.shift();
  return list[i];
}

const S = (f) => `{{S:${f.id}}}`;
const fill = (t, v) => String(t).replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m));
const meOf = (state) => state.factions.find((f) => f.id === state.playerId);
const byId = (state, id) => state.factions.find((f) => f.id === id);
const yen = (n) => `${Math.round(n).toLocaleString('ja-JP')}`;
const isEvil = (x) => parseAlign(x?.alignment || '').good < 0;
const isGoodSv = (sv) => parseAlign(sv?.alignment || '').good > 0;

// =============================================================
// 始まり：所持金・因縁・縁者
// =============================================================
export function initWorld(state, api) {
  const { rng } = state;
  for (const f of state.factions) f.money = (MONEY.role[f.master.role] ?? MONEY.start) + rng.int(0, 10) * 1000;
  // --- 因縁 ---
  state.ties = [];
  const masters = state.factions.filter((f) => !f.hidden && f.master);
  const me = meOf(state);
  const n = rng.int(TIES.count[0], TIES.count[1]);
  const used = new Set();
  for (let i = 0; i < n && masters.length >= 2; i++) {
    let a = i === 0 && me && rng.chance(TIES.playerChance) ? me : rng.pick(masters.filter((f) => !used.has(f.id)));
    const pool = masters.filter((f) => f !== a && !used.has(f.id));
    if (!a || !pool.length) break;
    const b = rng.pick(pool);
    used.add(a.id); used.add(b.id);
    const type = rng.pick(TIES.types.filter((t) => !t.special)); // 大アルカナの因縁（special）は抽選に出さない
    state.ties.push({ a: a.id, b: b.id, key: type.key, known: rng.chance(TIES.knownChance) });
    frelAdd(state, a, b, type.frel);
    for (const [x, y] of [[a, b], [b, a]]) { const r = (x.fix ||= {})[y.id] ||= { s: 0, m: 0, why: '' }; r.m = Math.max(r.m, type.fix); r.why = `因縁：${type.key}`; }
  }
  // --- 縁者 ---
  state.kin = [];
  let kid = 0;
  for (const f of state.factions) {
    if (f.hidden || !f.master) continue;
    const cnt = rng.weighted(KIN.count, ([, w]) => w)[0];
    for (let i = 0; i < cnt; i++) {
      const foreign = /[・ァ-ヶー]/.test(f.master.name.split(/[ 　]/)[0]); // 外国のマスターの家族は街にいない（近しい人だけ）
      const family = !foreign && rng.chance(0.65);
      const rel = rng.pick(family ? KIN.family : KIN.close);
      const elder = KIN.elder.includes(rel);
      const male = KIN.male.includes(rel) || (!family && rng.chance(0.5));
      const given = rng.pick(KIN.given[elder ? (male ? '年配男' : '年配女') : (male ? '男' : '女')]);
      const sur = family ? (f.master.name.split(/[ 　・]/)[0]) : rng.pick(KIN.surnames);
      const area = rng.chance(0.6) ? f.home : rng.pick(state.map.areas).id;
      state.kin.push({ id: `K${++kid}`, fid: f.id, name: /^[぀-ヿ一-鿿]+$/.test(sur) ? `${sur} ${given}` : given, rel, area, status: '平穏' });
    }
  }
}

/** 因縁の文の差し込み：{Bg}＝相手の下の名前（「有栖川 玲」→玲、「リーゼロッテ・シュタイナー」→リーゼロッテ） */
function tieVars(me, o) {
  const n = String(o.master.name || '');
  const Bg = /\s/.test(n) ? n.split(/\s+/).pop() : n.includes('・') ? n.split('・')[0] : n;
  return { A: me.master.name, B: o.master.name, Bg };
}
/** 開幕時に主人公が知っていること（因縁・縁者） */
export function openingWorld(state, api) {
  const me = meOf(state); if (!me) return;
  for (const t of state.ties) {
    if (!t.known || ![t.a, t.b].includes(me.id)) continue;
    const o = byId(state, t.a === me.id ? t.b : t.a);
    const ty = TIES.types.find((x) => x.key === t.key);
    api.log(state, 'narr', fill(ty.start || ty.text, tieVars(me, o)), `因縁：${t.key}（友好度${ty.frel}・執着${ty.fix}）`, { factions: [me.id], important: true }); // 答えではなく、にじませる始まりの文（作者 OK 12-17）
  }
  const mine = state.kin.filter((k) => k.fid === me.id);
  if (mine.length) api.log(state, 'narr', `${me.master.name}には、守りたい人がいる。${mine.map((k) => `${k.name}（${k.rel}）`).join('、')}――この街で、普段どおりに暮らしている。`, '縁者：ふだんは支えになるが、狙われることもある（決断「縁者を疎開させる」）', { factions: [me.id] });
}

/** 出会った時：隠れていた因縁が判明する */
export function onMeet(state, a, b, api) {
  const me = [a, b].find((f) => f.id === state.playerId); if (!me?.masterAlive) return;
  const o = me === a ? b : a;
  for (const t of state.ties) {
    if (![t.a, t.b].includes(me.id) || ![t.a, t.b].includes(o.id) || !o.masterAlive) continue;
    const ty = TIES.types.find((x) => x.key === t.key);
    // 初めて会った時：過去の場面（隠れていた因縁もここで判明）／2度目（別の時間帯）：呼び方ににじむ（作者 OK 12-17）
    if (!t.metAt) {
      t.known = true; t.metAt = state.phaseIndex || 1;
      api.log(state, 'climax', fill(ty.meet || ty.text, tieVars(me, o)), `因縁：${t.key}（${fill(ty.text, { A: me.master.name, B: o.master.name })}）`, { factions: [me.id], important: true });
    } else if (!t.againDone && (state.phaseIndex || 1) > t.metAt && ty.again) {
      t.againDone = true;
      api.log(state, 'narr', fill(ty.again, tieVars(me, o)), `因縁：${t.key}（2度目）`, { factions: [me.id], keep: true });
    }
  }
}

// =============================================================
// 遭遇時の態度
// =============================================================
export function dispositionOf(state, me, t) {
  if (state.talkStage?.[t.id]?.end && me.id === state.playerId) return '敵対'; // 話し合いを終えた相手（talkStage.js）
  const rel = frelGet(state, me, t); const tier = factionTier(rel);
  const fix = Math.max(me.fix?.[t.id]?.m || 0, t.fix?.[me.id]?.m || 0, me.fix?.[t.id]?.s || 0, t.fix?.[me.id]?.s || 0);
  const tie = state.ties?.find((x) => x.known && [x.a, x.b].includes(me.id) && [x.a, x.b].includes(t.id));
  if (state.betrayal?.[t.id] === me.id || tier === '敵視' || fix >= DISPOSITION.hostileFix || (tie && TIES.types.find((y) => y.key === tie.key).frel < 0)) return '敵対';
  if (['友好', '親交', '盟約'].includes(tier) || pactOf(state, me, t)) return '友好';
  return '中立';
}
CHOICE_HOOKS.disposition = dispositionOf;

// =============================================================
// 時間帯の終わり：所持金・縁者
// =============================================================
export function slotTick(state, SL, api) {
  const { rng } = state;
  const me = meOf(state);
  // 所持金：日常生活（仕事・学校）と家柄
  for (const f of state.factions) {
    if (!f.masterAlive) continue;
    if (f.activity === '日常') f.money = (f.money || 0) + MONEY.dailyWork;
    if (SL.key === '朝') f.money = (f.money || 0) + (MONEY.roleDaily[f.master.role] || 0);
  }
  if (SL.key === '朝') kinMorning(state, api);
  // 一緒に出かけた相手がいなくなった（2回以上）
  for (const [key, hist] of Object.entries(state.outingLog || {})) {
    if (hist.length < 2 || hist.mourned || !me?.masterAlive) continue;
    const [kind, fid] = key.split(':'); const o = byId(state, fid); if (!o || o.id === me.id) continue;
    if (kind === 'S' ? o.alive : o.masterAlive) continue;
    hist.mourned = true;
    const last = hist[hist.length - 1];
    api.log(state, 'thought', fill(rng.pick(MOURN), { T: kind === 'M' ? o.master.name : S(o), A: me.master.name, loc: last.areaName, prev: last.food || last.spot }), `思い出（${hist.length}回出かけた相手）`, { factions: [me.id], important: true });
  }
  // 縁者を狙う企ての決着
  for (const k of state.kin || []) if (k.threat && k.threat.due <= state.phaseIndex) resolveThreat(state, k, api);
  // 人質：捕らえた陣営が倒れたら、縁者は戻ってくる
  for (const k of state.kin || []) {
    if (k.status !== '囚われ') continue;
    const c = byId(state, k.captor);
    if (!c?.alive || !c.masterAlive || c.retired) {
      k.status = '平穏'; k.captor = null;
      if (k.fid === me?.id) api.log(state, 'narr', fill(KIN.talk.returned[0], { K: k.name, R: k.rel }), '縁者の解放', { factions: [me.id], important: true });
    }
  }
}

function kinMorning(state, api) {
  const { rng } = state; const me = meOf(state);
  // ふだんの恩恵（主人公の縁者）
  if (me?.masterAlive && !me.retired) {
    for (const k of state.kin.filter((x) => x.fid === me.id && x.status === '平穏')) {
      if (me.will !== undefined) me.will = Math.min(100, me.will + KIN.benefit.will);
      const foes = state.factions.filter((o) => o !== me && o.alive && !o.hidden);
      if (foes.length && rng.chance(KIN.benefit.info)) {
        const t = rng.pick(foes); track(state, me, t, PPD);
        api.log(state, 'narr', fill(KIN.talk.info[0], { K: k.name, R: k.rel, T: S(t), loc: state.map.byId[t.location].name }), '縁者からの知らせ：居場所が分かった', { factions: [me.id] });
      } else if (rng.chance(KIN.benefit.money)) {
        const amt = rng.int(KIN.benefit.moneyAmount[0] / 1000, KIN.benefit.moneyAmount[1] / 1000) * 1000;
        me.money += amt;
        api.log(state, 'narr', fill(KIN.talk.money[0], { K: k.name, R: k.rel }), `所持金+${yen(amt)}円`, { factions: [me.id] });
      }
    }
  }
  // 悪辣な陣営が、敵の縁者に目を付ける
  const tower = hasArcana(state, 'tower');
  for (const x of state.factions) {
    if (x.id === state.playerId || !x.alive || !x.masterAlive || x.retired || x.hidden) continue;
    const dirty = thinkingOf(x.master).betray >= 0.5 || x.master.personality === '狡猾' || isEvil(x.master);
    if (!dirty || !rng.chance(KIN.threatChance * (tower ? ARCANA_FX.tower.threatMul : 1))) continue; // 大アルカナ「塔」：縁者が狙われやすい
    const cands = state.kin.filter((k) => k.fid !== x.id && k.status === '平穏' && !k.threat && byId(state, k.fid)?.masterAlive && knowsKin(state, x, k) && !pactOf(state, x, byId(state, k.fid)));
    if (!cands.length) continue;
    const k = rng.weighted(cands, (c) => (c.fid === state.playerId ? 3 * (tower ? ARCANA_FX.tower.playerWeight : 1) : 1)); // 主人公の縁者が狙われやすい
    k.threat = { by: x.id, due: state.phaseIndex + KIN.threatDelay };
    const owner = byId(state, k.fid);
    if (owner.id === state.playerId) {
      api.log(state, 'climax', fill(KIN.talk.threat[0], { K: k.name, R: k.rel, A: owner.master.name }), '縁者が狙われている', { factions: [owner.id], important: true });
      queueDecision(state, { kind: 'kinThreat', target: k.id });
    } else if (rng.chance(0.5)) k.guard = 'self'; // AIは半々で守りを固める
  }
}

/** 相手の縁者を知っているか（看破の判明度・開示・接触から） */
export function knowsKin(state, x, k) {
  if (k.fid === x.id) return true;
  const r = state.intel?.[x.id]?.[k.fid];
  return (r?.stage ?? 0) >= 2 || !!r?.contacted || !!state.disclosed?.[x.id]?.[k.fid] || !!(state.kinKnown?.[x.id]?.[k.id]);
}

function resolveThreat(state, k, api) {
  const { rng } = state;
  const by = byId(state, k.threat.by); const owner = byId(state, k.fid);
  const guard = k.guard;
  const watched = (guard === 'servant' && owner.alive) || guard === 'self' || (guard === 'master' && owner.location === k.area);
  k.threat = null; k.guard = undefined;
  if (k.status !== '平穏' || !by?.alive || !by.masterAlive || !owner) return;
  const fx = { factions: [owner.id] };
  if (watched) {
    k.foiledDay = state.turn; // 翌日、英霊が疎開を口にする（invite.js）
    if (owner.id === state.playerId) { // 守った様子＋主人公の性格での受け止め（シーンカード・作者 OK 12-16）
      const how = guard === 'servant' ? `{{S:${owner.id}}}が見張っていると気づき` : `${owner.master.name}がそばにいると気づき`;
      const card = pickScene(state, 'kinFoiled', KIN_FOILED.CARDS, { personality: owner.master.personality || '標準' }, { who: owner.master.name, kin: k.name, rel: k.rel, how });
      api.log(state, 'narr', card ? card.text : fill(KIN.talk.foiled[0], { K: k.name, R: k.rel }), '縁者を守り切った', { ...fx, important: true, sit: true, ...(card ? { card: card.id } : {}) });
    }
    frelAdd(state, owner, by, -10);
    return;
  }
  const roll = rng.weighted(Object.entries(KIN.outcome), ([, w]) => w)[0];
  harmKin(state, k, by, roll, api);
  // 囚われたら、相手は要求を突きつけてくる
  if (roll === 'kidnap' && owner.id === state.playerId) queueDecision(state, { kind: 'hostageDemand', target: k.id });
}

/** 縁者に害が及ぶ（誘拐・負傷・死亡）。actor＝手を下した陣営 */
export function harmKin(state, k, actor, mode, api) {
  const owner = byId(state, k.fid); if (!owner) return;
  k.status = mode === 'kidnap' ? '囚われ' : mode === 'hurt' ? '負傷' : '死亡';
  if (mode === 'kidnap') k.captor = actor.id;
  owner.will = Math.max(0, (owner.will ?? 50) + DIRTY.willHit[mode]);
  const r = (owner.fix ||= {})[actor.id] ||= { s: 0, m: 0, why: '' }; r.m = Math.min(100, r.m + DIRTY.fixVictim); r.why = `縁者（${k.name}）の仇`;
  frelAdd(state, owner, actor, -30);
  const text = fill(KIN.talk[mode][0], { K: k.name, R: k.rel, A: owner.master.name, B: actor.master.name });
  api.log(state, owner.id === state.playerId ? 'climax' : 'narr', text, `縁者：${k.status}（戦意${DIRTY.willHit[mode]}・${actor.master.name}への執着+${DIRTY.fixVictim}）`, { factions: [owner.id, actor.id], important: owner.id === state.playerId });
}

// =============================================================
// 選択：縁者が狙われている／人質の要求
// =============================================================
registerChoice('kinThreat', {
  build: (state, d, me) => {
    const k = state.kin.find((x) => x.id === d.target);
    if (!k || k.status !== '平穏' || !k.threat || !me?.masterAlive) return null;
    const area = state.map.byId[k.area]; const by = byId(state, k.threat.by);
    const opts = [
      { key: 'go', label: `${area.name}へ守りに行く`, desc: '移動先に指定する。間に合えば守れる（相手と鉢合わせることも）' },
      ...(me.alive ? [{ key: 'servant', label: '英霊を護衛に付ける', desc: '確実に守れるが、英霊は次の時間帯、護衛に付きっきりになる' }] : []),
      ...(me.money >= KIN.evacuateCost ? [{ key: 'evacuate', label: '今すぐ街の外へ疎開させる', desc: `${yen(KIN.evacuateCost)}円。以後は狙われないが、縁者の支えもなくなる` }] : []),
      { key: 'ignore', label: '何もしない', desc: '縁者が連れ去られたり、傷つけられたりするかもしれない' },
    ];
    return { title: `${k.name}（${k.rel}）が狙われている`, text: `${k.name}が暮らす${area.name}の近くで、不審な人影が目撃された。${by ? `${by.master.name}の陣営の差し金らしい。` : ''}どうする？`, options: opts };
  },
  resolve: (state, d, key, api) => {
    const me = meOf(state); const k = state.kin.find((x) => x.id === d.target); if (!k) return;
    if (key === 'go') { state.playerDest = k.area; k.guard = 'master'; api.log(state, 'status', `${me.master.name}は${state.map.byId[k.area].name}へ急ぐことにした。`, '移動先の指定', { factions: [me.id] }); }
    if (key === 'servant') { k.guard = 'servant'; me.svBusySlot = state.phaseIndex + 1; if (isGoodSv(me.servant)) api.bondChange(state, me, 3, '縁者を守らせてくれた', api); }
    if (key === 'evacuate') evacuate(state, me, k, api);
    if (key === 'ignore' && isGoodSv(me.servant) && me.alive) api.bondChange(state, me, -3, '縁者を見捨てた', api);
  },
});

registerChoice('hostageDemand', {
  build: (state, d, me) => {
    const k = state.kin.find((x) => x.id === d.target); const c = k && byId(state, k.captor);
    if (!k || k.status !== '囚われ' || !c?.alive || !me?.masterAlive) return null;
    return { title: `${c.master.name}からの要求`, text: `「${k.name}を返してほしければ、刃を収めろ」――${c.master.name}から、そう伝えてきた。`, options: [
      { key: 'truce', label: '休戦に応じる', desc: '休戦の間は戦えない。縁者は返ってくる' },
      { key: 'refuse', label: '要求を拒む', desc: `${k.name}の身が危ない。${c.master.name}への執着が増す` },
    ] };
  },
  resolve: (state, d, key, api) => {
    const me = meOf(state); const k = state.kin.find((x) => x.id === d.target); const c = k && byId(state, k.captor); if (!k || !c) return;
    if (key === 'truce') {
      createPact(state, me, c, '休戦', 3); k.status = '平穏'; k.captor = null;
      api.log(state, 'narr', fill(KIN.talk.returned[0], { K: k.name, R: k.rel }), `${c.master.name}と休戦（縁者と引き換え）`, { factions: [me.id, c.id], important: true });
    } else if (state.rng.chance(0.4)) harmKin(state, k, c, 'kill', api);
    else api.log(state, 'narr', `${me.master.name}は要求を突っぱねた。${k.name}は、まだ${c.master.name}の手の中にいる。`, '人質の要求を拒否', { factions: [me.id] });
  },
});

function evacuate(state, f, k, api) {
  f.money -= KIN.evacuateCost; k.status = '疎開'; k.threat = null;
  api.log(state, 'narr', fill(KIN.talk.evacuate[0], { A: f.master.name, K: k.name, R: k.rel }), `疎開（所持金−${yen(KIN.evacuateCost)}円）`, { factions: [f.id] });
}

// =============================================================
// 決断：縁者を疎開させる／敵の縁者を狙う／人質を使う
// =============================================================
registerDecision({ key: '縁者を疎開させる', cat: '生活', desc: `家族や近しい人を、街の外へ逃がす（${yen(KIN.evacuateCost)}円）。以後は狙われないが、その人の支えもなくなる`,
  cond: (s, f) => {
    if (!f.masterAlive) return { ok: false, hidden: true };
    const ks = (s.kin || []).filter((k) => k.fid === f.id && k.status === '平穏');
    if (!ks.length) return { ok: false, hidden: true };
    return f.money >= KIN.evacuateCost ? { ok: true } : { ok: false, reason: `所持金が足りない（${yen(f.money)}円／${yen(KIN.evacuateCost)}円）` };
  },
  choose: (s, f) => s.kin.filter((k) => k.fid === f.id && k.status === '平穏').map((k) => ({ key: k.id, label: `${k.name}（${k.rel}）`, desc: `${s.map.byId[k.area].name}で暮らしている${k.threat ? '・狙われている！' : ''}` })),
  run: (s, f, api, id) => { const k = s.kin.find((x) => x.id === id); if (k) evacuate(s, f, k, api); } });

function dirtyTargets(s, f) {
  return (s.kin || []).filter((k) => k.fid !== f.id && k.status === '平穏' && knowsKin(s, f, k) && byId(s, k.fid)?.masterAlive && !byId(s, k.fid)?.retired);
}
export function dirtyOdds(s, f, k) {
  const guarded = k.guard ? DIRTY.guarded : 0;
  return Math.max(0.05, Math.min(0.9, DIRTY.base + (f.sc?.combat?.presence || 0) * DIRTY.presence + (f.master.prof?.ambush || 0) * DIRTY.ambush + guarded));
}
registerDecision({ key: '敵の縁者を狙う', cat: '謀略', desc: '敵マスターの家族や近しい人に手を出す。連れ去れば脅しの材料に、傷つければ相手の戦意を折れる。ただし監督役の警告・他陣営の非難・英霊の失望を招き、相手は仇として執着する',
  cond: (s, f) => {
    if (!f.masterAlive) return { ok: false, hidden: true };
    return dirtyTargets(s, f).length ? { ok: true } : { ok: false, hidden: true };
  },
  choose: (s, f) => dirtyTargets(s, f).flatMap((k) => {
    const o = byId(s, k.fid); const p = Math.round(dirtyOdds(s, f, k) * 100);
    return [['kidnap', '連れ去る（人質にする）'], ['hurt', '襲わせる（傷つける）'], ['kill', '手にかける']].map(([m, l]) => ({ key: `${k.id}:${m}`, label: `${o.master.name}の${k.rel}・${k.name}を${l}`, desc: `成功の見込み ${p}%` }));
  }),
  run: (s, f, api, key) => {
    const [id, mode] = String(key).split(':'); const k = s.kin.find((x) => x.id === id); if (!k) return;
    const o = byId(s, k.fid); const v = { A: f.master.name, B: o.master.name, K: k.name, R: k.rel, S: S(f) };
    // 監督役の警告と、ほかの陣営の非難（成否にかかわらず噂は立つ）
    if (s.overseer && !s.overseer.dead) { s.overseer.warnings ||= {}; s.overseer.warnings[f.id] = (s.overseer.warnings[f.id] || 0) + DIRTY.warn; api.log(s, 'overseer', `監督役${s.overseer.name}から警告が届いた。「一般人に手を出すことは、聖杯戦争の掟に背く」`, `警告${s.overseer.warnings[f.id]}回目（一般人への手出し）`, { factions: [f.id] }); }
    for (const x of s.factions) if (x !== f && x !== o && x.masterAlive) frelAdd(s, f, x, DIRTY.frelOthers);
    if (!s.rng.chance(dirtyOdds(s, f, k))) {
      api.log(s, 'narr', fill(DIRTY.talk.fail[0], v), '失敗：相手に知られた', { factions: [f.id], important: true });
      frelAdd(s, f, o, -20); const r = (o.fix ||= {})[f.id] ||= { s: 0, m: 0, why: '' }; r.m = Math.min(100, r.m + 40); r.why = '縁者を狙われた';
      return;
    }
    api.log(s, 'climax', fill(DIRTY.talk[`${mode}Ok`][0], v), `縁者：${mode === 'kidnap' ? '人質' : mode === 'hurt' ? '負傷' : '死亡'}`, { factions: [f.id], important: true });
    harmKin(s, k, f, mode, api);
    // 英霊の反応
    if (f.alive) {
      if (isGoodSv(f.servant)) { api.log(s, 'speech', fill(DIRTY.talk.servantGood[0], v), '英霊の失望', { factions: [f.id] }); api.bondChange(s, f, DIRTY.bondGood[mode], '一般人に手を出した', api); }
      else if (parseAlign(f.servant.alignment || '').good < 0) { api.log(s, 'speech', fill(DIRTY.talk.servantEvil[0], v), '', { factions: [f.id] }); api.bondChange(s, f, DIRTY.bondEvil[mode], '手段を選ばぬ主', api); }
    }
  } });

registerDecision({ key: '人質を使う', cat: '謀略', desc: '捕らえている縁者を使って、相手に要求を突きつける（降りろ／休戦しろ）。解放すれば恨みは少し和らぐ',
  cond: (s, f) => ((s.kin || []).some((k) => k.status === '囚われ' && k.captor === f.id) ? { ok: true } : { ok: false, hidden: true }),
  choose: (s, f) => s.kin.filter((k) => k.status === '囚われ' && k.captor === f.id).flatMap((k) => {
    const o = byId(s, k.fid);
    return [['retire', `${o.master.name}に「降りろ」と迫る`, `相手が聖杯戦争を降りるかもしれない（見込み${Math.round(DIRTY.retireChance * 100)}%）`], ['truce', `${o.master.name}に休戦を呑ませる`, '3日間、戦わずに済む'], ['release', `${k.name}を解放する`, '相手の恨みが和らぐ']].map(([m, l, d]) => ({ key: `${k.id}:${m}`, label: l, desc: d }));
  }),
  run: (s, f, api, key) => {
    const [id, mode] = String(key).split(':'); const k = s.kin.find((x) => x.id === id); if (!k) return;
    const o = byId(s, k.fid); const v = { A: f.master.name, B: o.master.name, K: k.name };
    if (mode === 'retire') {
      if (s.rng.chance(DIRTY.retireChance)) {
        o.retired = true; o.masterAlive = false; k.status = '平穏'; k.captor = null; // マスターは戦いを離れ、英霊は主を失う
        api.log(s, 'climax', fill(DIRTY.talk.retire[0], v), '相手が聖杯戦争を降りた', { factions: [f.id, o.id], important: true });
        if (o.alive) api.becomeStray(s, o);
      } else api.log(s, 'narr', fill(DIRTY.talk.refuse[0], v), '要求は拒まれた', { factions: [f.id], important: true });
    }
    if (mode === 'truce') { createPact(s, f, o, '休戦', 3); api.log(s, 'narr', fill(DIRTY.talk.truce[0], v), `${o.master.name}と休戦（人質）`, { factions: [f.id, o.id] }); }
    if (mode === 'release') { k.status = '平穏'; k.captor = null; frelAdd(s, f, o, 10); const r = o.fix?.[f.id]; if (r) r.m = Math.max(0, r.m - 30); api.log(s, 'narr', fill(DIRTY.talk.release[0], v), '人質を解放（友好度+10）', { factions: [f.id, o.id] }); }
  } });

// =============================================================
// 決断：出かける（お出かけ・デート）
// =============================================================
TIME_DECISIONS.add('出かける');
TIME_DECISIONS.add('敵の縁者を狙う');

function partnerName(s, me, key) {
  const [kind, fid] = key.split(':'); const f = byId(s, fid);
  if (!f) return '';
  return kind === 'M' ? f.master.name : S(f);
}
function outingPartners(s, f) {
  const out = [];
  if (f.alive && !f.split) out.push(`S:${f.id}`);
  for (const o of s.factions) {
    if (o === f || o.hidden || !s.seen?.[o.id] || frelGet(s, f, o) < -20) continue;
    if (o.masterAlive && !o.retired) out.push(`M:${o.id}`);
    if (o.alive) out.push(`S:${o.id}`);
  }
  return out;
}
registerDecision({ key: '出かける', cat: '親愛', desc: '仲の良い相手（自分の英霊・他陣営のマスターや英霊）と出かける。今いる場所で一緒に食べたり、贈り物をしたり。好物が分かるほど仲良くなれる（所持金を使う・時間を使う）',
  cond: (s, f) => {
    if (!f.masterAlive || f.retired) return { ok: false, hidden: true };
    if (s.phaseIndex < (f.outReady || 0)) return { ok: false, reason: '少し間を置こう' };
    return outingPartners(s, f).length ? { ok: true } : { ok: false, reason: '一緒に出かけられる相手がいない' };
  },
  choose: (s, f) => outingPartners(s, f).map((key) => {
    const [kind, fid] = key.split(':'); const o = byId(s, fid); const own = fid === f.id;
    const known = s.likes?.[key]?.fav?.length ? `好物：${s.likes[key].fav.join('・')}` : '好みはまだ分からない';
    const label = own ? `自分の英霊（${f.selfKnown === false ? `${o.servant.class}・真名未開示` : `${o.servant.name}・${o.servant.class}`}）` : kind === 'M' ? `${o.master.name}（マスター）` : `${labelFor(s, f.id, o)}（敵の英霊）`;
    const L = s.lure?.[key]; const heart = L?.on ? ` ／ あなたの心：${[...LURE.tiers].reverse().find((t) => L.on >= t.min).key}${L.known ? '（罠かもしれない）' : ''}` : '';
    const times = s.outingLog?.[key]?.length ? ` ／ ${s.outingLog[key].length}回出かけた` : '';
    return { key, label, desc: `${own ? `絆${Math.round(f.bond)}` : `親愛${Math.round(affOf(s, key))}`} ／ ${known}${times}${heart}` };
  }),
  run: (s, f, api, key) => outing(s, f, key, api) });

export function outing(s, f, key, api) {
  const { rng } = s;
  const [kind, fid] = key.split(':'); const o = byId(s, fid); if (!o) return;
  const own = fid === f.id; const ch = kind === 'M' ? o.master : o.servant;
  const area = s.map.byId[f.location];
  const spot = (OUTING.spots.find(([t]) => area.tags.includes(t)) || OUTING.spots[OUTING.spots.length - 1])[1];
  const night = (s.slotIdx || 0) >= 2;
  const T = partnerName(s, f, key);
  const v = { A: f.master.name, T, loc: area.name, spot };
  const lines = [fill(fresh(s, 'go', OUTING.talk.go), v)];
  // デートの思い出（回数・同じ場所・前の贈り物）
  const hist = ((s.outingLog ||= {})[key] ||= []);
  const n = hist.length + 1;
  const prevSame = [...hist].reverse().find((h) => h.area === f.location);
  const tone = ch.tone || {};
  const dv = { ...v, '1st': tone.firstPerson || '私', '2nd': (kind === 'S' ? secondOf(o.servant, rng) : tone.secondPerson) || 'あなた', n, prev: prevSame?.food || prevSame?.spot || '', gift: [...hist].reverse().find((h) => h.gift)?.gift || '' };
  const say = (sit) => { const own2 = ch.dateLines?.[sit]; const list = own2?.length ? own2 : DATE_LINES[sit]; const t = fresh(s, `date:${key}:${sit}`, list); return t ? `${T}：「${fill(t.replace(/^「|」$/g, ''), dv)}」` : ''; };
  const sit = n === 1 ? '初回' : prevSame ? '再訪' : [3, 5, 8, 12].includes(n) ? '節目' : null;
  if (sit) lines.push(say(sit));
  if (dv.gift && rng.chance(0.3)) lines.push(say('贈り物'));
  const rec = { day: s.turn, area: f.location, areaName: area.name, spot };
  const know = ((s.likes ||= {})[key] ||= { fav: [], hate: [] });
  const favs = (ch.favorites || []).filter(Boolean); const hates = (ch.hates || []).filter(Boolean);
  let gain = rng.int(OUTING.gain.base[0], OUTING.gain.base[1]);
  let spent = 0;
  // 食べる・楽しむ：好物を知っていれば選べる。知らなければ、たまたま当たる／外れることも
  const food = rng.pick(OUTING.foods); const price = rng.int(OUTING.foodPrice[0] / 500, OUTING.foodPrice[1] / 500) * 500;
  if (f.money >= price) {
    spent += price;
    if (know.fav.length) { const x = rng.pick(know.fav); rec.food = x; lines.push(WM.favOutingLine(ch, x, T)); if (WM.favSayable(ch, x)) lines.push(say('好物').replace(/\{fav\}/g, x)); dv.fav = x; gain += OUTING.gain.fav; } // 好きなものの種類で楽しみ方を変える
    else if (favs.length && rng.chance(OUTING.favHit)) { const x = rng.pick(favs); know.fav.push(x); rec.food = x; lines.push(fill(`「{fav}」の話になった途端、{T}の顔がぱっと明るくなった。――どうやら、好きなものらしい。`, { ...v, fav: x })); gain += OUTING.gain.fav; }
    else if (hates.length && rng.chance(OUTING.hateHit)) { const x = rng.pick(hates); if (!know.hate.includes(x)) know.hate.push(x); lines.push(fill(`「{h}」の話題を出したら、{T}の表情が曇った。……苦手らしい。`, { ...v, h: x })); gain += OUTING.gain.hate; }
    else { rec.food = food; lines.push(fill(fresh(s, 'eat', OUTING.talk.eat), { ...v, food })); }
  } else lines.push(OUTING.talk.poor[0]);
  if (own && /酒/.test(rec.food || '')) gain += sakeDrunk(s, f, api); // 酒豪：酒にありついた（153節）
  // 贈り物（所持金に余裕があれば）
  const gp = rng.int(OUTING.giftPrice[0] / 1000, OUTING.giftPrice[1] / 1000) * 1000;
  if (f.money - spent >= gp + 10000) {
    const gift = rng.pick(OUTING.gifts); spent += gp; gain += OUTING.gain.gift; rec.gift = gift;
    lines.push(fill(OUTING.talk.gift[0], { ...v, gift, price: yen(gp) }));
  }
  // 英霊の昔話（自分の英霊・真名を知っている英霊のみ。鯖鱒wikiの来歴から）
  if (kind === 'S' && (own ? f.selfKnown !== false : s.intel[f.id]?.[o.id]?.revealed)) {
    // 来歴から、名前を含まない程よい長さの一文を選ぶ（毎回少しずつ違う話を）
    const sents = loreSentences(ch, 15, 90); // 名前・メタ的な文・資料の見出し・文の切れ端を除く（dialogue.js）
    const lore = sents.length ? fresh(s, `lore:${key}`, sents) : '';
    const ownF = o?.id === f.id ? o : null; const mutedNow = ownF && (ownF.beast || (isBerserkServant(ownF.servant) && !ownF.voiceFound));
    if (lore && !mutedNow) lines.push(fill(ownF?.voiceFound && ownF.servant.mask?.筆談 ? '{T}は、昔のことを少しだけ手帳に書いてくれた。――{lore}' : OUTING.talk.lore[0], { ...v, lore: `⟪L⟫${lore}⟪/L⟫` })); // 言葉を失った英霊は昔話をしない／筆談なら手帳に
  }
  if (night) { lines.push(fill(OUTING.talk.night[0], v)); gain += OUTING.gain.night; }
  if (!own) lines.push(fill(OUTING.talk.enemy[0], v));
  if (rng.chance(0.4)) lines.push(say('別れ際'));
  hist.push(rec);
  f.money -= spent;
  f.fatigue = Math.min(100, (f.fatigue || 0) + OUTING.fatigue); f.outReady = s.phaseIndex + OUTING.cooldown;
  // 効果
  if (own) api.bondChange(s, f, gain, 'お出かけ', api);
  else { affGain(s, key, gain, '一緒に出かけた', api); frelAdd(s, f, o, 4); }
  if (kind === 'S' && !own) { // 敵の英霊と過ごせば、互いに手がかりが漏れる
    api.intelEvent(s, f, o, 'contact', { amount: OUTING.enemyIntel, inPerson: true });
    api.intelEvent(s, o, f, 'contact', { amount: OUTING.exposed, inPerson: true });
  }
  // 誰かに見られていたかも
  if (rng.chance(OUTING.seenChance + (night ? 0.05 : 0))) {
    const w = rng.pick(s.factions.filter((x) => x !== f && x !== o && x.alive && !x.hidden));
    if (w) { api.intelEvent(s, w, f, 'rumor', { amount: 0.6 }); track(s, w, f, PPD); lines.push(OUTING.talk.seen[0]); }
  }
  // ↓ 1文ずつ改行して読みやすく（表示側で改行を<br>にする）
  api.log(s, 'affection', lines.filter(Boolean).join('\n'), `お出かけ（${n}回目）：${own ? '絆' : '親愛'}+${gain}${spent ? `・所持金−${yen(spent)}円` : ''}`, { factions: [f.id, o.id], important: true });
  if (OUTING_HOOK.after) OUTING_HOOK.after(s, f, key, api); // ハニートラップ
}

// =============================================================
// 表示用
// =============================================================
/** 主人公の縁者（情報タブの「陣営」などに出す） */
export function kinOf(state, fid) { return (state.kin || []).filter((k) => k.fid === fid); }
export const yenText = yen;
