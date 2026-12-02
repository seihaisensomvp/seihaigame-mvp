// =============================================================
// pressure.js — 消極的すぎる時の圧力（P4-4）
//   ・消極度 f.way.passive：消極的な方針・日常生活の時間帯、慎重な決断で上がり、積極的な方針・決断と戦いで下がる
//   ・英霊の気質（血気／ふつう／守勢）で効き方が変わる。守勢の英霊と組んでいれば、待つことは不利にならない
//   ・血気の英霊は問いかけてくる（約束する／説く／突き放す）。ふつうの英霊はぼやく
//   ・消極度が高いまま続くと、1日ごとに敵がひとつ力をつける（陣地・霊地・修行）＝主導権を奪われる
//   数値は rules.js の PRESSURE、文は data/way.js の PRESSURE_LINES・PRESSURE_TEXT。
//   engine.js / drama.js は import しない（循環を避ける）。ログは api で受け取る。
// =============================================================
import { PRESSURE as P, LEYLINE } from '../data/rules.js';
import { PRESSURE_LINES, PRESSURE_TEXT as TX } from '../data/way.js';
import { GENERIC_DIALOGUE } from '../data/templates.js';
import { registerChoice, queueDecision } from './choices.js';
import { isProud, servantTaste, bondTier } from './bond.js';
import { labelFor } from './intel.js';
import { reactLine } from './way.js';

const fill = (t, v) => String(t).replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m));
const meOf = (state) => state.factions.find((f) => f.id === state.playerId);
const days = (slots) => Math.round((slots / 4) * 10) / 10;
Object.assign(GENERIC_DIALOGUE, PRESSURE_LINES); // 汎用の台詞に足す（英霊の固有の台詞が優先）

/**
 * 英霊の気質：血気／ふつう／守勢（攻めの点 − 守りの点）
 *   攻め：攻勢を好む+2・温存を嫌う+1・防衛を嫌う+1・狂戦士+2・誇り高い+1
 *   守り：守り・温存・陣地・偵察を好む（1つ+1、最大2）・攻勢を嫌う+2・キャスター／アサシン+1
 */
export function temperScore(sv) {
  const t = servantTaste(sv); const likes = (p) => t.like.includes(p); const hates = (p) => t.dislike.includes(p);
  const hot = (likes('攻勢') ? 2 : 0) + (hates('温存') ? 1 : 0) + (hates('防衛') ? 1 : 0) + (sv.class === 'バーサーカー' ? 2 : 0) + (isProud(sv) ? 1 : 0);
  const calm = Math.min(2, ['防衛', '温存', '陣地構築', '偵察', '使い魔偵察'].filter(likes).length) + (hates('攻勢') ? 2 : 0) + (['キャスター', 'アサシン'].includes(sv.class) ? 1 : 0);
  return hot - calm;
}
export function temperOf(sv) {
  const v = temperScore(sv);
  return v >= P.temper.hot ? '血気' : v <= P.temper.calm ? '守勢' : 'ふつう';
}
/** 主導権（プレイヤーに見せる言葉）。守勢の英霊なら null */
export function initiativeOf(f) {
  if (!f?.alive) return null;
  const tp = temperOf(f.servant); if (tp === '守勢') return null;
  const v = f.way?.passive || 0; const g = P.growAt[tp];
  return v >= g ? '奪われつつある' : v >= g / 2 ? '揺らいでいる' : '保っている';
}

/** 英霊の台詞（固有 → 汎用をくり返さずに → 言葉を話さない英霊は仕草） */
function line(state, f, sit, api) {
  const t = reactLine(state, f, sit, PRESSURE_LINES);
  if (t) api.log(state, 'speech', `{{S:${f.id}}}：${t}`, '台詞ソース: 汎用(圧力)', { factions: [f.id] });
  else api.say(state, f, sit, {}, {});
}

/** 敵が力をつける（陣地／霊地／修行のうち、できるもの） */
function grow(state, me, api) {
  const foes = state.factions.filter((x) => x !== me && x.alive && x.masterAlive && !x.hidden && !x.retired);
  if (!foes.length) return null;
  const t = state.rng.pick(foes);
  const opts = [];
  if ((t.fort || 0) < P.grow.fortMax) opts.push('fort');
  const ley = state.map.areas.filter((a) => !a.owner && !state.factions.some((x) => x.home === a.id) && LEYLINE[a.leyline]?.grade > 0 && (a.id === t.location || (state.map.byId[t.location]?.neighbors || []).includes(a.id)));
  if (ley.length) opts.push('ley');
  if ((t.trainBonus || 0) < P.grow.trainMax) opts.push('train');
  if (!opts.length) return null;
  const k = state.rng.pick(opts);
  let area = null; let note = '';
  if (k === 'fort') { t.fort = (t.fort || 0) + 1; note = `${t.master.name}の陣地が一段強化`; }
  if (k === 'ley') { area = state.rng.pick(ley); area.owner = t.id; note = `${area.name}（${area.leyline}）を${t.master.name}が確保`; }
  if (k === 'train') { t.trainBonus = Math.min(P.grow.trainMax, (t.trainBonus || 0) + P.grow.train); note = `${t.master.name}の英霊の攻撃+${Math.round(P.grow.train * 100)}%`; }
  const known = state.intel?.[me.id]?.[t.id]?.contacted || state.disclosed?.[me.id]?.[t.id];
  const T = known ? labelFor(state, me.id, t) : TX.unknown;
  api.log(state, 'narr', `${fill(TX.growHead, { Am: me.master.name })}${fill(state.rng.pick(TX.grow[k]), { T, loc: area?.name || '' })}`, `主導権を握られた：${note}`, { factions: [me.id], area: area?.id });
  (me.way.grows ||= []).push({ at: state.phaseIndex, kind: k, who: t.id });
  return k;
}

/** 時間帯の終わり（engine から。膠着の判定の後） */
export function pressurePhase(state, api) {
  const me = meOf(state); if (!me) return;
  if (!me.alive || !me.masterAlive || me.retired || state.over) return;
  const w = (me.way ||= { bold: 0, cold: 0, keep: 0, broke: 0, n: 0, log: [], lastBond: -99 });
  // 消極度：この時間帯の方針と戦い
  const battles = me.record?.battles || 0; const fought = battles > (w.battleRef ?? battles); w.battleRef = battles;
  let d = 0;
  if (fought) d += P.battle;
  else if (me.activity === '日常' || P.passivePolicies.includes(me.policy)) d += P.perPassive;
  else if (P.activePolicies.includes(me.policy)) d += P.perActive;
  w.passive = Math.max(0, Math.min(P.max, (w.passive || 0) + d));
  // 約束
  if (w.promise != null) {
    if (fought) { w.promise = null; api.log(state, 'narr', TX.kept, '約束を守った', { factions: [me.id] }); api.bondChange(state, me, P.keptGain, '約束を守った', api); }
    else if (state.phaseIndex > w.promise) { w.promise = null; api.log(state, 'narr', TX.broken, '約束を破った', { factions: [me.id] }); api.bondChange(state, me, P.brokenLoss, '約束を破った', api); }
  }
  const tp = temperOf(me.servant); if (tp === '守勢' || me.split) return;
  // 問いかけ・ぼやき
  if (w.passive >= P.askAt[tp] && w.promise == null && state.phaseIndex >= (w.askReady ?? 0) && !state.pendingDecision) {
    w.askReady = state.phaseIndex + P.askGap;
    if (tp === '血気') { line(state, me, '問いかけ・消極', api); queueDecision(state, { kind: 'passiveAsk' }); }
    else line(state, me, 'ぼやき・消極', api);
  }
  // 敵が力をつける（1日に1回まで）
  if (w.passive >= P.growAt[tp] && state.phaseIndex - (w.lastGrow ?? -99) >= P.growEvery) {
    w.lastGrow = state.phaseIndex; grow(state, me, api);
  }
}

registerChoice('passiveAsk', {
  build: (state) => {
    const me = meOf(state); if (!me?.alive || !me.masterAlive) return null;
    const pct = Math.round((P.persuade[bondTier(me.bond)] ?? 0.3) * 100);
    return { title: TX.askTitle, text: fill(TX.ask, { Am: me.master.name }), options: [
      { key: 'promise', label: TX.promise.label, desc: fill(TX.promise.desc, { n: days(P.promise) }) },
      { key: 'persuade', label: TX.persuade.label, desc: fill(TX.persuade.desc, { pct }) },
      { key: 'silence', label: TX.silence.label, desc: TX.silence.desc }] };
  },
  resolve: (state, d, key, api) => {
    const me = meOf(state); const w = me.way; const V = { Am: me.master.name }; const fx = { factions: [me.id] };
    if (key === 'promise') { w.promise = state.phaseIndex + P.promise; api.log(state, 'narr', fill(TX.promiseDone, V), `期限：${days(P.promise)}日`, fx); api.bondChange(state, me, P.promiseGain, '次は攻めると約束した', api); }
    if (key === 'persuade') {
      const p = P.persuade[bondTier(me.bond)] ?? 0.3;
      if (state.rng.chance(p)) { w.passive = 0; w.askReady = state.phaseIndex + P.persuadeGrace; api.log(state, 'narr', fill(TX.persuadeOk, V), `成功（${Math.round(p * 100)}%）：しばらく問いかけない`, fx); api.bondChange(state, me, P.persuadeGain, '待つ理由を説いた', api); }
      else { api.log(state, 'narr', fill(TX.persuadeNg, V), `失敗（${Math.round(p * 100)}%）`, fx); api.bondChange(state, me, P.persuadeFail, '言い訳にしか聞こえなかった', api); }
    }
    if (key === 'silence') { api.log(state, 'narr', fill(TX.silenceDone, V), '', fx); api.bondChange(state, me, P.silenceLoss, '口を出すなと突き放された', api); }
  },
});
