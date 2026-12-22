// =============================================================
// vessel.js — 大アルカナ「2 女教皇」：小聖杯（聖杯の器）のホムンクルス（docs/ARCANA_DRAFT.md 第5節。2026-12-14 作者OK）
//   ・器の少女は、主人公（3割）かNPCの陣営に連れられて始まる。連れた陣営に得は無い
//   ・英霊が1騎脱落するごとに弱り、4騎で動けなくなる（主人公が連れている時だけ文が出る）
//   ・連れた陣営が敗れると、少女はその場に残る → 次に来た陣営が連れて行く（主人公は選ぶ）
//   ・救い方：①心臓の切除（決断）②大聖杯を壊す（決断・聖杯戦争が終わる）③勝った時に「委ねる」
//     ①②は脱落2騎までに行えば、失われた働きが戻る
//   ・勝った時：願いを叶える＝自壊／器のまま眠らせる＝働きを失う／委ねる＝救われる
//   状態は state.vessel。無ければ何もしない（古いセーブ・女教皇の出ない回）
// =============================================================
import { hasArcana } from './arcana.js';
import { registerDecision, TIME_DECISIONS } from './decisions.js';
import { EPI_HOOK } from './epilogue.js';
import { registerChoice, queueDecision, CHOICE_HOOKS } from './choices.js';
import { pactOf } from './bond.js';
import { VESSEL as V, VESSEL_TEXT as T } from '../data/vessel.js';
import { LEYLINE_ORDER } from '../data/rules.js';

const meOf = (state) => state.factions.find((f) => f.id === state.playerId);
const fill = (t, v) => String(t).replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));
const vOf = (state) => state.vessel || null;
const holderOf = (state) => { const v = vOf(state); return v?.holder ? state.factions.find((f) => f.id === v.holder) || null : null; };
const alive = (v) => v && !v.dead && !v.gone;
const mine = (state) => { const v = vOf(state); return alive(v) && v.holder === state.playerId; };
/** 脱落した英霊の数（隠れた陣営・英霊のいない枠は数えない） */
export const fallenCount = (state) => state.factions.filter((f) => !f.alive && !f.hidden && f.servant?.class !== '未契約').length;
const nameV = (state, extra = {}) => { const v = vOf(state); const h = holderOf(state); return { P: v?.name || '', Am: h?.master.name || '', ...extra }; };
const fx = (state) => ({ factions: [state.playerId] });

/** createGame から：器の少女を用意する（専用の乱数） */
export function setupVessel(state, rng, api) {
  if (!hasArcana(state, 'priestess')) return null;
  const me = meOf(state);
  const npcs = state.factions.filter((f) => f.id !== state.playerId && f.alive && f.masterAlive && !f.hidden && !/^（/.test(f.master.name));
  const toMe = me?.alive && me.masterAlive && (rng.chance(V.playerChance) || !npcs.length);
  const holder = toMe ? me : npcs.length ? rng.pick(npcs) : null;
  if (!holder) return null;
  const ley = (a) => LEYLINE_ORDER.indexOf(a.leyline);
  const top = Math.max(...state.map.areas.map(ley));
  const site = rng.pick(state.map.areas.filter((a) => ley(a) === top)).id;
  state.vessel = { name: rng.pick(V.names), holder: holder.id, loc: null, stage: 0, shown: 0, site, heldSince: holder.id === state.playerId ? 0 : null, heldDays: 0, saved: null, recovered: false, dead: false, gone: false, asked: {} };
  if (holder.id === state.playerId) api.log(state, 'narr', fill(T.introPlayer, nameV(state)), `女教皇：器の少女${state.vessel.name}を連れて始まる（大聖杯は${state.map.byId[site].name}）`, { ...fx(state), keep: true });
  else if (me?.masterAlive) api.log(state, 'narr', fill(T.introNpc, nameV(state)), `女教皇：器の少女は陣営${holder.id}が連れている`, fx(state));
  return state.vessel;
}

/** 時間帯ごと：弱り・残される・拾われる・連れていた日数 */
export function vesselPhase(state, api) {
  const v = vOf(state); if (!alive(v) || state.over) return;
  // 弱り（救われた後は進まない）
  const n = Math.min(V.maxStage, fallenCount(state));
  if (!v.saved && n > v.stage) {
    v.stage = n;
    if (mine(state)) { for (let i = v.shown; i < n; i++) api.log(state, 'narr', fill(T.weaken[i], nameV(state)), `女教皇：器が弱る（脱落${i + 1}騎）`, { ...fx(state), keep: true }); }
    if (mine(state)) { v.shown = n; (state.chatClues ||= {}).clueVessel = state.turn; } // 相談のヒント
  }
  if (!mine(state)) v.shown = v.stage; // 連れていない間の弱りは、後から語らない
  // 連れた陣営が敗れた → その場に残る
  const h = holderOf(state);
  if (h && (!h.alive || !h.masterAlive || h.retired)) {
    if (v.holder === state.playerId && v.heldSince != null) { v.heldDays += Math.max(0, state.turn - v.heldSince); v.heldSince = null; }
    v.holder = null; v.loc = h.location;
  }
  // 残された少女を、次に来た陣営が連れて行く
  if (!v.holder && v.loc) {
    const here = state.factions.filter((f) => f.alive && f.masterAlive && !f.hidden && !f.retired && f.location === v.loc);
    const me = here.find((f) => f.id === state.playerId);
    if (me && !v.asked[state.turn + ':' + v.loc]) { v.asked[state.turn + ':' + v.loc] = true; queueDecision(state, { kind: 'vesselFound', target: v.loc }); return; }
    const npc = here.filter((f) => f.id !== state.playerId);
    if (npc.length && state.rng.chance(V.npcPickup)) { v.holder = state.rng.pick(npc).id; v.loc = null; }
  }
}

registerChoice('vesselFound', {
  build: (state, d, me) => {
    const v = vOf(state); if (!alive(v) || v.holder || v.loc !== d.target || me?.location !== v.loc || !me.masterAlive) return null;
    const loc = state.map.byId[v.loc]?.name || '';
    return { title: T.leftTitle, text: fill(T.left, { P: v.name, loc }), options: [{ key: 'take', ...T.leftOpt.take }, { key: 'leave', ...T.leftOpt.leave }] };
  },
  resolve: (state, d, key, api) => {
    const v = vOf(state); if (!v || key !== 'take') return;
    v.holder = state.playerId; v.loc = null; v.heldSince = state.turn; v.shown = v.stage;
    api.log(state, 'narr', `${meOf(state).master.name}は、${v.name}を連れて行くことにした。`, '女教皇：器の少女を連れて行く', fx(state));
  },
});

// ---------- ① 心臓の切除 ----------
/** 手を貸せる魔術師（主人公・同盟の相手）の中で、いちばん腕の立つ練度 */
const bestMagic = (state, f) => Math.max(f.master.prof.magic || 0, ...state.factions.filter((o) => o !== f && o.masterAlive && pactOf(state, f, o)?.type === '同盟').map((o) => o.master.prof.magic || 0));
export const heartOdds = (state, f) => {
  const m = bestMagic(state, f);
  const p = V.heartBase + (m - V.heartMagic) * V.heartPerMagic + (f.servant?.class === 'キャスター' && f.alive ? V.heartCaster : 0) + (f.location === f.home ? V.heartHome : 0);
  return Math.max(V.heartMin, Math.min(V.heartMax, p));
};
const early = (state) => fallenCount(state) <= V.earlyFallen;
registerDecision({ key: '器の心臓を取り出す', cat: '戦略',
  desc: (s, f) => `${fill(T.heartDesc, { P: vOf(s)?.name || '器の少女' })}（見込み${f && vOf(s) ? Math.round(heartOdds(s, f) * 100) : '—'}%）`,
  cond: (s, f) => {
    if (!mine(s) || s.vessel.saved) return { ok: false, hidden: true };
    if (bestMagic(s, f) < V.heartMagic) return { ok: false, reason: `魔術の練度${V.heartMagic}以上の腕が要る（主人公か、同盟の相手）` };
    return { ok: true };
  },
  run: (s, f, api) => {
    const v = vOf(s); const vv = { P: v.name };
    if (!s.rng.chance(heartOdds(s, f))) { v.dead = true; api.log(s, 'climax', fill(T.heartFail, vv), '女教皇：心臓の切除に失敗した', { ...fx(s), important: true }); return; }
    v.saved = 'heart'; v.recovered = early(s);
    api.log(s, 'climax', fill(v.recovered ? T.heartEarly : T.heartLate, vv), `女教皇：心臓の切除に成功（${v.recovered ? '働きが戻る' : '失われた働きは戻らない'}）`, { ...fx(s), important: true });
  } });
TIME_DECISIONS.add('器の心臓を取り出す');

// ---------- ② 大聖杯を壊す ----------
registerDecision({ key: '大聖杯を壊す', cat: '戦略',
  desc: (s) => `${T.breakDesc}（大聖杯は${s.vessel ? s.map.byId[s.vessel.site]?.name : '街でいちばん強い霊地'}の地の底）`,
  cond: (s, f) => {
    if (!mine(s)) return { ok: false, hidden: true };
    if (!f.alive) return { ok: false, reason: '英霊の力が要る' };
    if (f.location !== s.vessel.site) return { ok: false, reason: `${s.map.byId[s.vessel.site]?.name}にいる時だけ` };
    return { ok: true };
  },
  run: (s, f, api) => {
    const v = vOf(s); v.recovered = !v.saved ? early(s) : v.recovered; v.saved ||= 'break'; s.vesselBroke = true;
    api.log(s, 'climax', fill(v.recovered ? T.breakEarly : T.breakLate, { P: v.name, loc: s.map.byId[v.site]?.name || '' }), `女教皇：大聖杯を壊した（${v.recovered ? '働きが戻る' : '失われた働きは戻らない'}）・聖杯戦争の終わり`, { ...fx(s), important: true });
    s.grailPreset = 'vesselBreak';
    EPI_HOOK.finishWar?.(s, null);
  } });
TIME_DECISIONS.add('大聖杯を壊す');

// ---------- 勝った時 ----------
/** 聖杯の選択の前に：心臓を取り出していれば、聖杯は満ちない（true を返すと聖杯の選択は出さない） */
export function vesselGrailOverride(state, api) {
  const v = vOf(state); if (!v) return false;
  if (state.grailPreset === 'vesselBreak') { state.grailResult = 'destroy'; return true; }
  if (mine(state) && v.saved === 'heart' && state.winner === state.playerId) {
    state.grailResult = 'destroy';
    api.log(state, 'ending', fill(T.heartWin, { P: v.name }), '結末：器を失った聖杯は満ちなかった（女教皇）', {});
    return true;
  }
  const h = holderOf(state);
  if (alive(v) && h && state.winner === h.id && h.id !== state.playerId) api.log(state, 'ending', T.npcWins, '結末：器の少女のその後は分からない（女教皇）', {});
  return false;
}
export const canEntrust = (state) => {
  const v = vOf(state); if (!mine(state) || v.saved) return false;
  const days = v.heldDays + Math.max(0, state.turn - (v.heldSince ?? state.turn));
  return v.heldSince === 0 && !v.heldDays ? true : days >= state.turn * V.entrustShare;
};
{
  const prevShape = CHOICE_HOOKS.shapeChoice;
  CHOICE_HOOKS.shapeChoice = (state, built, d, me) => {
    prevShape?.(state, built, d, me);
    if (d.kind !== 'grailEnd' || !mine(state) || state.vessel.saved) return;
    const P = state.vessel.name;
    built.text = `${fill(T.grail, { P })}${built.text}`;
    const at = Math.max(0, built.options.findIndex((o) => o.key === 'destroy'));
    const add = [{ key: 'vessel.sleep', ...T.optSleep }, ...(canEntrust(state) ? [{ key: 'vessel.entrust', label: fill(T.optEntrust.label, { P }), desc: T.optEntrust.desc }] : [])];
    built.options.splice(at, 0, ...add);
  };
  const prevRewrite = CHOICE_HOOKS.rewriteChoice;
  CHOICE_HOOKS.rewriteChoice = (state, d, key, api) => {
    if (d.kind === 'grailEnd' && (key === 'vessel.sleep' || key === 'vessel.entrust')) {
      const v = vOf(state); state.grailResult = 'destroy';
      if (key === 'vessel.entrust') { v.saved = 'entrust'; v.recovered = true; }
      else v.saved = 'sleep';
      api.log(state, 'ending', fill(key === 'vessel.sleep' ? T.sleep : T.entrust, { P: v.name }), `結末：${key === 'vessel.sleep' ? '器のまま眠らせた（女教皇）' : '器の少女に委ねた（女教皇）'}`, {});
      return null;
    }
    return prevRewrite ? prevRewrite(state, d, key, api) : false;
  };
  const prevAfter = CHOICE_HOOKS.afterChoice;
  CHOICE_HOOKS.afterChoice = (state, d, key, label, api) => {
    prevAfter?.(state, d, key, label, api);
    if (d.kind !== 'grailEnd' || !mine(state) || state.vessel.saved) return;
    const v = vOf(state);
    if (['wish', 'incarnate', 'wish.both'].includes(key)) { v.gone = true; api.log(state, 'ending', fill(T.selfDestruct, { P: v.name }), '結末：器の少女は役目を終えた（女教皇）', {}); }
    else if (key === 'destroy') { v.saved = 'break'; api.log(state, 'ending', fill(T.breakLate, { P: v.name, loc: state.map.byId[v.site]?.name || '' }), '結末：聖杯を壊した・器の少女は生き残った（女教皇）', {}); }
  };
}
