// =============================================================
// finale.js — 監督役の終盤の出方と結末（監督役の拡張 段階⑤・docs/OVERSEER_DRAFT.md 6・6-7。2026-12-13 作者OK）
//   6-1 関係の段階（情報タブ）／6-2 因縁（恩義・宿怨）と匿う／6-3 終盤の出方（立ちはだかる・手を引く・裏で糸を引く・一時的な味方）
//   6-4a 英霊を持つ監督役の正体と決戦／6-4b・c・6-7 聖杯の前の対峙（汚れた聖杯への態度・共に壊す）／6-5 後日談の一行
//   預託令呪は魔力としてだけ使う（英霊への命令には使えない。6-7a）
//   engine.js から import する（crossing.js の後）
// =============================================================
import { registerChoice, queueDecision, CHOICE_HOOKS } from './choices.js';
import { HOOKS, grailApply, isGood } from './decisions.js';
import { actIdx } from './act.js';
import { actsDark, darkActive, revealIfEndgame } from './overseer.js';
import { overseerOdds } from './drama.js';
import { fillO, registerOf, ensureMotive } from './motive.js';
import { render } from './dialogue.js';
import { FINALE as F, FINALE_RULES as R } from '../data/crossing.js';
import { MOTIVE } from '../data/motive.js';
import { DECISION, PPD } from '../data/rules.js';

const meOf = (state) => state.factions.find((f) => f.id === state.playerId);
const txt = (t, o, v = {}) => fillO(render(t, v), o);
const reg = (o) => registerOf(o);
const relOf = (o, me) => (o?.rel?.[me?.id] || 0);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const r2 = (x) => Math.round(x * 100) / 100;
const vars = (state, me, extra = {}) => ({ Am: me.master.name, O: state.overseer.name, A: me.servant?.class || '', ...extra });
const fx = (me) => ({ factions: [me.id] });
const hiddenOf = (state, o) => (o?.hiddenFid ? state.factions.find((f) => f.id === o.hiddenFid) : null);

// ---------- 6-1 関係の段階 ----------
export function relStage(state) {
  const o = state.overseer; const me = meOf(state); if (!o || !me) return null;
  const r = relOf(o, me);
  return R.stages.find(([lim]) => r < lim)[1];
}

// ---------- 6-2 因縁 ----------
function feudCheck(state, api, o, me) {
  const hate = relOf(o, me) <= R.feudAt || o.accuseRight || o.betrayed || o.hostile;
  if (o.feud === '宿怨') return;
  if (hate && (o.feud || actIdx(state) >= 3)) { o.feud = '宿怨'; api.log(state, 'narr', txt(F.feud, o, vars(state, me)), '監督役との因縁：宿怨', { ...fx(me), important: true }); return; }
  if (o.feud || actIdx(state) < 3) return;
  if (relOf(o, me) >= R.favorAt || o.helped || o.thanked || o.withdrawn) { o.feud = '恩義'; api.log(state, 'narr', txt(F.favor, o, vars(state, me)), '監督役との因縁：恩義', fx(me)); }
  else o.feud = 'なし';
}
function shelter(state, api, o, me) {
  if (o.feud !== '恩義' || o.sheltered || o.churchClosed || !me.masterAlive || me.mHp > me.mMaxHp * R.shelterHp) return;
  o.sheltered = true;
  me.mHp = Math.max(me.mHp, Math.round(me.mMaxHp * R.shelterTo));
  me.shelterSlot = state.phaseIndex + 1; // 次の時間帯は、敵に見つかりにくい（engine.js encounterChance）
  api.log(state, 'narr', txt(F.shelter[reg(o)], o, vars(state, me)), `監督役が匿った：マスターの傷を半分まで手当て（${me.mHp}/${me.mMaxHp}）・次の時間帯は敵に見つかりにくい`, { ...fx(me), important: true });
}

// ---------- 6-3 終盤の出方 ----------
function pickMode(state, o, me) {
  if (o.withdrawn) return 'withdraw';
  const w = { ...R.weights };
  const add = (m) => { for (const [k, v] of Object.entries(m || {})) w[k] += v; };
  const mk = ensureMotive(state);
  const dirtyKnown = state.grail?.contaminated && state.grail.known?.[me.id];
  if (mk === 'cleanse') { if (dirtyKnown) add(R.motive.cleanse); } else add(R.motive[mk]);
  add(hiddenOf(state, o)?.alive ? R.hidden : R.noHidden);
  if (o.feud === '宿怨') add(R.feud);
  if (o.feud === '恩義') add(R.favor);
  if (o.motiveKnown && relOf(o, me) >= 20) add(R.knownWarm);
  if (o.follow) add(R.follow);
  if (o.betrayed) add(R.betray);
  return state.rng.weighted(Object.keys(w).filter((k) => w[k] > 0), (k) => w[k]);
}
function dismiss(h) { h.alive = false; h.sHp = 0; h.dismissed = true; h.hidden = false; }
function decideMode(state, api, o, me) {
  if (o.endMode || actIdx(state) < 4) return;
  if (!actsDark(o) || o.exposedByRuler) { // 表向き公正：汚れた聖杯を知っていて、関係が良ければ一時的な味方
    if (state.grail?.contaminated && state.grail.known?.[me.id] && relOf(o, me) >= R.allyRelFair) o.endMode = 'ally'; else o.endMode = 'fair';
  } else o.endMode = pickMode(state, o, me);
  const h = hiddenOf(state, o);
  if (o.endMode === 'withdraw') {
    o.withdrawn = true;
    if (h?.alive && h.hidden) { dismiss(h); api.log(state, 'overseer', txt(F.dismissQuiet, o, vars(state, me)), '監督役が手を引いた：隠れていた英霊を退かせた', fx(me)); }
  }
  if (o.endMode === 'ally' && me.alive) {
    me.sHp = Math.min(me.sMaxHp, Math.round(me.sHp + me.sMaxHp * R.allyHeal));
    api.log(state, 'overseer', txt(F.allyHelp, o, vars(state, me)), `監督役の手助け：英霊の霊基+${R.allyHeal * 100}%（${me.sHp}/${me.sMaxHp}）`, fx(me));
  }
  if (o.endMode === 'stand' && h?.alive && h.hidden) { o.forceReveal = true; revealIfEndgame(state, api); }
}

/** 時間帯ごと（crossing.js の後） */
export function finalePhase(state, api) {
  const o = state.overseer; const me = meOf(state);
  if (!o || o.dead || !me?.masterAlive || me.retired) return;
  feudCheck(state, api, o, me);
  shelter(state, api, o, me);
  decideMode(state, api, o, me);
  // 6-4a 英霊を持つ監督役が正体を現した：決戦の申し入れ（立ちはだかる時。出方が決まる前に現れても）
  const h = hiddenOf(state, o);
  if (o.revealed && h?.alive && !o.showdownAsked && me.alive && actsDark(o) && !o.withdrawn && (o.endMode === 'stand' || !o.endMode || o.feud === '宿怨')) {
    o.showdownAsked = true; queueDecision(state, { kind: 'ovShowdown', target: h.id });
  }
}

const speakPct = (o, me) => clamp(R.speakBase + relOf(o, me) * R.speakPerRel + (o.feud === '恩義' ? R.speakFavor : 0) + (o.feud === '宿怨' ? R.speakFeud : 0), R.speakMin, R.speakMax);

registerChoice('ovShowdown', {
  build: (state, d, me) => {
    const o = state.overseer; const h = state.factions.find((x) => x.id === d.target);
    if (!o || o.dead || !h?.alive || !me?.alive || !me.masterAlive) return null;
    const v = vars(state, me, { pct: Math.round(speakPct(o, me) * 100) });
    const keys = ['accept', ...(o.motiveKnown ? ['speak'] : [])];
    return { title: F.showdown.title, text: txt(F.showdown.text[reg(o)], o, v), options: keys.map((k) => ({ key: k, label: txt(F.showdown.opts[k].label, o, v), desc: txt(F.showdown.opts[k].desc, o, v) })) };
  },
  resolve: (state, d, key, api) => {
    const o = state.overseer; const me = meOf(state); const h = state.factions.find((x) => x.id === d.target); if (!o || !me || !h) return;
    const v = vars(state, me);
    if (key === 'speak' && state.rng.chance(speakPct(o, me))) {
      dismiss(h); o.withdrawn = true; o.endMode = 'withdraw';
      api.log(state, 'overseer', txt(F.showdown.reached[reg(o)], o, v), '言葉が届いた：監督役は自分の令呪で英霊を退去させた（その陣営は脱落）', { ...fx(me), important: true });
      return;
    }
    if (key === 'speak') api.log(state, 'overseer', txt(F.showdown.missed[reg(o)], o, v), '言葉は届かなかった：決戦へ', fx(me));
    o.endMode = 'stand';
    state.duelTarget = h.id;
    api.log(state, 'narr', `${me.master.name}は、${o.name}の陣営を決戦の相手と定めた。`, `決戦の相手：${h.servant.class}（攻撃×${DECISION.duelMorale}）`, fx(me));
  },
});

// ---------- 6-4b・c・6-7 聖杯の前の対峙 ----------
/** 汚れた聖杯への態度（真意で決まる）：wish／carry／destroy */
const dirtyAim = (state) => R.dirty[ensureMotive(state)] || 'destroy';
/** 主人公の選択（wish・incarnate・destroy）に対して、監督役がどう出るか。null＝何もしない */
function grailStance(state, key) {
  const o = state.overseer; const me = meOf(state);
  if (!o || o.dead || o.gone || o.withdrawn || !me?.masterAlive) return null;
  const g = state.grail;
  if (g?.contaminated) {
    const aim = dirtyAim(state);
    const pWish = key !== 'destroy';
    if (aim === 'destroy') return pWish ? 'dirtyGuard' : 'together';
    if (aim === 'carry') return 'carry';
    return pWish ? (o.follow ? 'follow' : 'stand') : 'dirtyWish'; // 監督役も願う
  }
  if (!darkActive(o) && !(actsDark(o) && o.follow)) return null; // きれいな聖杯：公正な監督役は見届けるだけ
  if (o.follow && ['shadow', 'stand'].includes(o.endMode)) return 'follow';
  if (o.endMode === 'stand') return 'stand';
  return null;
}
HOOKS.grailConfront = (state, key, api) => {
  const s = grailStance(state, key); if (!s) return false;
  const o = state.overseer; const me = meOf(state);
  if (s === 'together') {
    o.together = true;
    api.log(state, 'climax', txt(F.grail.together, o, vars(state, me)), `${o.name}と共に、汚れた聖杯を壊した`, { ...fx(me), important: true });
    return false; // そのまま「聖杯を破壊する」の結末へ
  }
  queueDecision(state, { kind: 'ovGrail', target: 'overseer', stance: s, pick: key });
  return true;
};
registerChoice('ovGrail', {
  build: (state, d, me) => {
    const o = state.overseer; if (!o || !me?.masterAlive) return null;
    const odds = selfOdds(state, o, me);
    const v = vars(state, me, { pct: Math.round(odds * 100) });
    const keys = [...(d.stance === 'follow' ? ['yield'] : []), ...(me.alive ? ['kill'] : []), 'self', ...(o.motiveKnown ? ['speak'] : [])];
    return { title: F.grail.title, text: txt(F.grail[d.stance][reg(o)], o, v), options: keys.map((k) => ({ key: k, label: txt(F.grail.opts[k].label, o, v), desc: txt(F.grail.opts[k].desc, o, v) })) };
  },
  resolve: (state, d, key, api) => {
    const o = state.overseer; const me = meOf(state); const v = vars(state, me);
    o.grailStance = d.stance;
    if (key === 'yield') {
      o.yielded = true; state.grailResult = 'yield';
      api.log(state, 'ending', txt(F.epi.yielded, o, v), '結末：聖杯を監督役に譲った', { ...fx(me), important: true });
      return;
    }
    if (key === 'kill') {
      o.dead = true; o.fellAtGrail = true;
      api.log(state, 'climax', txt(F.grail.done.kill, o, v), '監督役は倒れた', { ...fx(me), important: true });
      if (me.alive && isGood(me.servant)) api.bondChange(state, me, R.killBond, '聖職者を手にかけた', api);
    }
    if (key === 'self') {
      const p = selfOdds(state, o, me);
      const burn = Math.min(R.depositMax, o.deposit || 0);
      if (burn > 0) { o.deposit -= burn; api.log(state, 'overseer', txt(F.grail.deposit, o, v), `監督役は預託令呪${burn}画を魔力に変えた（成否−${burn * R.depositMana * 100}%）`, fx(me)); }
      if (state.rng.chance(p)) {
        o.dead = true; o.fellAtGrail = true;
        api.log(state, 'climax', txt(F.grail.done.selfWin, o, v), `自ら決着をつけた（${Math.round(p * 100)}%）`, { ...fx(me), important: true });
        if (me.alive) api.bondChange(state, me, R.selfWinBond, '自らの手で決着をつけた', api);
      } else {
        o.gone = true;
        me.mHp = Math.max(1, Math.round(me.mHp - me.mMaxHp * 0.4));
        api.log(state, 'climax', txt(F.grail.done.selfLose, o, v), `深手を負った（生命 ${me.mHp}/${me.mMaxHp}）・監督役は姿を消した`, { ...fx(me), important: true });
      }
    }
    if (key === 'speak') { o.withdrawn = true; o.speakAtGrail = true; api.log(state, 'narr', txt(F.grail.done.speak, o, v), '監督役は去った', { ...fx(me), important: true }); }
    grailApply(state, d.pick, api);
  },
});
/** 自ら決着をつける成否（監督役の暗殺と同じ計算から、預託令呪の魔力の分を引く） */
function selfOdds(state, o, me) {
  const burn = Math.min(R.depositMax, o.deposit || 0);
  return r2(clamp(overseerOdds(state, me) - burn * R.depositMana, 0.05, 0.9));
}

// ---------- 6-5 後日談の一行 ----------
export function overseerEpilogue(state, api) {
  const o = state.overseer; const me = meOf(state);
  if (!o || !me || state.ovEpilogue) return;
  state.ovEpilogue = true;
  const v = vars(state, me);
  const dirtyFight = ['dirtyGuard', 'dirtyWish', 'carry'].includes(o.grailStance);
  let t = null;
  if (o.together) t = F.epi.together;
  else if (o.yielded) return; // 結末の文で語った
  else if (dirtyFight && (o.fellAtGrail || o.gone || o.speakAtGrail)) t = F.epi.repelled;
  else if (o.fellAtGrail || (o.endMode === 'stand' && (o.dead || (hiddenOf(state, o) && !hiddenOf(state, o).alive)))) t = F.epi.fell;
  else if (o.withdrawn && !o.dead) {
    t = `${F.epi.withdrew[reg(o)]}${o.motive && MOTIVE[o.motive] ? F.epi.why.replace('{M}', MOTIVE[o.motive].name) : ''}`;
  } else if (o.endMode === 'shadow' && !o.dead) t = F.epi.shadow;
  else if (o.endMode === 'ally' && !o.dead) t = F.epi.ally;
  else if (o.thanked && !o.dead) t = F.epi.thanked[reg(o)];
  else if (o.feud === '恩義' && !o.dead) t = F.epi.favor;
  if (t) api.log(state, 'ending', txt(t, o, v), '監督役の後日談', { ...fx(me), important: true });
}

// 頼みを助けた（恩義の材料）
const prevAfter = CHOICE_HOOKS.afterChoice;
CHOICE_HOOKS.afterChoice = (state, d, key, label, api) => {
  prevAfter?.(state, d, key, label, api);
  if (d.kind === 'ovRequest' && key === 'help' && state.overseer) state.overseer.helped = true;
};
export { PPD };
