// =============================================================
// stalemate.js — 膠着を防ぐ（P3-5）
//   ・停滞度 state.stall（0〜100）：英霊どうしの戦いが無い時間帯が続くと上がる
//   ・NPCの方針：停滞度が高いほど、様子見・温存をやめて攻めに出る（policyBias から呼ぶ stallPolicy）
//   ・他陣営からの仕掛け（主人公へ）：武人肌の陣営の果たし状／策謀寄りの陣営の奇襲の企み／劣勢の陣営の休戦の打診
//   数値は rules.js の STALL、文は data/stalemate.js。
//   engine.js / drama.js は import しない（循環を避ける）。ログは api で受け取る。
// =============================================================
import { STALL as T, PACT, PPD } from '../data/rules.js';
import { STALL_TALK as TX } from '../data/stalemate.js';
import { registerChoice, queueDecision } from './choices.js';
import { isProud, thinkingOf, pactOf, frelAdd } from './bond.js';

const byId = (state, id) => state.factions.find((f) => f.id === id);
const meOf = (state) => byId(state, state.playerId);
const fill = (t, v) => String(t).replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m));
const ok = (f) => f && f.alive && f.masterAlive && !f.retired && !f.hidden;
const r2 = (n) => Math.round(n * 100) / 100;

/** 停滞度の効き目（0〜1）：policyFrom を超えた分 */
export const stallLevel = (state) => Math.max(0, Math.min(1, ((state.stall || 0) - T.policyFrom) / (100 - T.policyFrom)));

/** NPCの方針の重みに、停滞度の補正を掛ける。補正の説明を返す（無ければ null） */
export function stallPolicy(state, f, base) {
  const lv = stallLevel(state); if (!lv || f.id === state.playerId) return null;
  const m = {};
  for (const [k, v] of Object.entries(T.policy)) { m[k] = r2(Math.max(0.2, 1 + v * lv)); if (base[k]) base[k] *= m[k]; }
  return `膠着（停滞度${Math.round(state.stall)}：${Object.entries(m).map(([k, v]) => `${k}×${v}`).join('・')}）`;
}

/** この陣営は主人公の存在を知っているか（仕掛けの前提） */
const knowsMe = (state, f) => !!(state.disclosed?.[f.id]?.[state.playerId] || state.intel?.[f.id]?.[state.playerId]?.contacted);

/** 仕掛けの候補（種類ごとに、仕掛けてくる陣営） */
export function overtureCandidates(state) {
  const me = meOf(state);
  const foes = state.factions.filter((f) => f !== me && ok(f) && !pactOf(state, f, me) && knowsMe(state, f));
  const hp = (f) => f.sHp / f.sMaxHp;
  return {
    duel: foes.filter((f) => hp(f) >= 0.6 && (isProud(f.servant) || thinkingOf(f.master).key === '好戦的' || f.master.personality === '好戦')),
    plot: foes.filter((f) => hp(f) >= 0.5 && (f.master.personality === '狡猾' || thinkingOf(f.master).key === '打算的' || f.servant.class === 'アサシン' || f.policy === '暗躍')),
    truce: state.playerDiplomacy === '都度選ぶ' ? foes.filter((f) => hp(f) < 0.5 || f.mana / f.manaMax < 0.3) : [],
  };
}

/**
 * 時間帯の終わりに呼ぶ（監督役の後）：停滞度を動かし、仕掛けを起こす
 */
export function stallPhase(state, api, input = {}) {
  state.playerDiplomacy = input.playerDiplomacy || state.playerDiplomacy || '都度選ぶ';
  const battles = state.factions.reduce((a, f) => a + (f.record?.battles || 0), 0);
  const alive = state.factions.filter((f) => f.alive).length;
  const prev = state.stallRef || { battles, alive };
  const before = state.stall || 0;
  if (alive < prev.alive) state.stall = 0;
  else if (battles > prev.battles) state.stall = Math.max(0, before - T.battleDrop);
  else if (state.turn >= T.fromDay) state.stall = Math.min(T.max, before + T.perPhase);
  state.stallRef = { battles, alive };
  const me = meOf(state);
  // 静けさの一文（主人公に。超えた時に一度）
  if (before <= T.quietAt && state.stall > T.quietAt && me?.masterAlive) api.log(state, 'narr', fill(state.rng.pick(TX.quiet), { Am: me.master.name }), `停滞度${Math.round(state.stall)}（${T.quietAt}超え：他陣営が動きやすくなる）`, { factions: [me.id] });
  // 他陣営からの仕掛け
  state._overtureWhy = '';
  if (!me?.alive || !me.masterAlive || me.retired || state.over) return;
  if ((state.stall || 0) < T.overture.minStall) { state._overtureWhy = `停滞度${Math.round(state.stall || 0)}が${T.overture.minStall}未満`; return; }
  if (state.phaseIndex - (state.overtureAt ?? -99) < T.overture.cooldown) { state._overtureWhy = '前の仕掛けから間がない'; return; }
  const endgame = alive <= 3;
  const p = r2(T.overture.base + T.overture.perStall * (state.stall / 100) + (endgame ? T.overture.endgame : 0));
  const cands = overtureCandidates(state);
  const kinds = Object.entries(T.overture.kinds).filter(([k]) => cands[k]?.length);
  state._overtureWhy = `確率${Math.round(p * 100)}%（停滞度${Math.round(state.stall)}${endgame ? '・終盤' : ''}）／候補：${kinds.map(([k]) => `${{ duel: '果たし状', plot: '奇襲の企み', truce: '休戦の打診' }[k]}${cands[k].length}`).join('・') || 'なし'}`;
  if (!kinds.length || !state.rng.chance(p)) return;
  const [kind] = state.rng.weighted(kinds, ([, w]) => w);
  const from = state.rng.pick(cands[kind]);
  state.overtureAt = state.phaseIndex;
  (state.overtures ||= []).push({ kind, from: from.id, at: state.phaseIndex, stall: Math.round(state.stall) }); // 確認用の記録
  if (kind === 'truce') { queueDecision(state, { kind: 'pactOffer', from: from.id, type: '休戦', target: null }); api.log(state, 'narr', fill(TX.truceNote, { Bm: from.master.name }), `仕掛け：休戦の打診（停滞度${Math.round(state.stall)}）`, { factions: [me.id, from.id] }); return; }
  queueDecision(state, { kind: kind === 'duel' ? 'stallDuel' : 'stallPlot', from: from.id, target: me.id });
}

/** 決闘の地：相手の拠点でも主人公の拠点でもない、いちばん霊地の格の高い場所 */
function duelArea(state, a, b) {
  const homes = new Set([a.home, b.home]);
  const order = ['大霊地', '中霊地', '小霊地', '通常'];
  return state.map.areas.filter((x) => !homes.has(x.id)).sort((x, y) => order.indexOf(x.leyline) - order.indexOf(y.leyline) || (y.visibility || 0) - (x.visibility || 0))[0] || state.map.byId[a.location];
}

// ---------- 選択：果たし状 ----------
registerChoice('stallDuel', {
  build: (state, d, me) => {
    const b = byId(state, d.from);
    if (!ok(b) || !me?.alive || !me.masterAlive || state.duel || pactOf(state, b, me)) return null;
    const area = duelArea(state, b, me); d.area = area.id;
    const vars = { Am: me.master.name, Bm: b.master.name, B: `${b.servant.class}の英霊`, loc: area.name };
    const proud = isProud(me.servant);
    return {
      title: `${b.master.name}からの果たし状`,
      text: `${fill(state.rng.pick(TX.duelLetter), vars)}\n受ければ、次の夜に${area.name}で撤退なしの決戦になる。`,
      options: [
        { key: 'accept', label: '受けて立つ', desc: `次の夜、${area.name}で決着をつける（撤退できない）${proud ? '。誇り高い英霊は喜ぶ' : ''}` },
        { key: 'refuse', label: '黙殺する', desc: `戦わずに済む。${b.master.name}の陣営との関係は悪くなる${proud ? '。誇り高い英霊は不満に思う' : ''}` },
      ],
    };
  },
  resolve: (state, d, key, api) => {
    const me = meOf(state); const b = byId(state, d.from); if (!me || !b) return;
    const area = state.map.byId[d.area] || duelArea(state, b, me);
    const vars = { Am: me.master.name, Bm: b.master.name, loc: area.name };
    const fx = { factions: [me.id, b.id] };
    if (key === 'accept') {
      state.duel = { a: b.id, b: me.id, area: area.id, at: state.phaseIndex };
      api.log(state, 'narr', fill(TX.duelAccept[0], vars), `果たし状を受けた：決戦の地 ${area.name}（次の夜・撤退なし）`, { ...fx, important: true });
      if (isProud(me.servant) && me.alive) { api.log(state, 'speech', TX.proudAccept, '', fx); api.bondChange(state, me, T.duelBond, '果たし状を受けた', api); }
    } else {
      frelAdd(state, b, me, -8);
      api.log(state, 'narr', fill(TX.duelRefuse[0], vars), `果たし状を黙殺（${b.master.name}との友好度−8）`, fx);
      if (isProud(me.servant) && me.alive) { api.log(state, 'speech', TX.proudRefuse, '', fx); api.bondChange(state, me, -T.duelBond, '果たし状から逃げた', api); }
    }
  },
});

// ---------- 選択：奇襲の企み ----------
registerChoice('stallPlot', {
  build: (state, d, me) => {
    const b = byId(state, d.from);
    if (!ok(b) || !me?.masterAlive) return null;
    // 選ぶ前から企みは始まっている
    (state.plots ||= {})[b.id] = { target: me.id, until: state.phaseIndex + T.plotPhases };
    const vars = { Am: me.master.name, Bm: b.master.name };
    return {
      title: '何者かに狙われている',
      text: fill(state.rng.pick(TX.plotSign), vars),
      options: [
        { key: 'alert', label: '警戒する', desc: `しばらく（${Math.round(T.alertPhases / PPD * 10) / 10}日）奇襲を受けにくくなる` },
        ...(me.alive ? [{ key: 'strike', label: '先手を打つ', desc: `${b.master.name}の陣営を追って、こちらから仕掛ける（決戦の相手として追う）` }] : []),
        { key: 'ignore', label: '気にしない', desc: 'いつも通りに動く。奇襲を受けやすいまま' },
      ],
    };
  },
  resolve: (state, d, key, api) => {
    const me = meOf(state); const b = byId(state, d.from); if (!me || !b) return;
    const vars = { Am: me.master.name, Bm: b.master.name };
    const fx = { factions: [me.id] };
    if (key === 'alert') { me.alertUntil = state.phaseIndex + T.alertPhases; api.log(state, 'narr', fill(TX.alert[0], vars), `警戒：相手の奇襲スコア−${T.alertWatch}（${T.alertPhases}フェイズ）`, fx); }
    else if (key === 'strike') { state.duelTarget = b.id; delete state.plots?.[b.id]; api.log(state, 'narr', fill(TX.strike[0], vars), `${b.master.name}の陣営を追う（攻勢・偵察などの方針の時）`, fx); }
    else api.log(state, 'narr', fill(TX.ignore[0], vars), '', fx);
  },
});

/** 奇襲を企んでいる陣営は、主人公を追う（chooseDestination から）。追う相手のIDか null */
export function plotChase(state, f) {
  const p = state.plots?.[f.id];
  if (!p) return null;
  if (p.until < state.phaseIndex || !ok(f)) { delete state.plots[f.id]; return null; }
  return p.target;
}
/** 奇襲スコアの補正（engine の遭遇から）：x が y を奇襲する時に足す値 */
export function plotAmbushMod(state, x, y) {
  let v = 0;
  const p = state.plots?.[x.id];
  if (p && p.target === y.id && p.until >= state.phaseIndex) v += T.plotAmbush;
  if ((y.alertUntil ?? -1) >= state.phaseIndex) v -= T.alertWatch;
  return v;
}
