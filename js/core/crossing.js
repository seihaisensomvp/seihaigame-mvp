// =============================================================
// crossing.js — 監督役との三幕の交錯（監督役の拡張 段階③・docs/OVERSEER_DRAFT.md 4。2026-12-12 作者OK）
//   序：教会からの招き（第二幕・2日目以降）
//   中：表向き公正＝監督役の頼み／裏で動く＝監督役の取引（夜更け）（中間点か試練の幕）
//   終：表向き公正＝最後の見届け（最後の夜）
//   主人公だけ・各1回。教会の扉が閉ざされた・監督役が倒れた／正体を現した後は出ない
//   選んだものは流儀に数える（way.js の 'ch:ovXxx:key'）。o.tie＝向き合い方（協力・探る・対立・取引）は ④⑤で使う
//   engine.js から import する（motive.js の後）
// =============================================================
import { registerChoice, queueDecision } from './choices.js';
import { actIdx } from './act.js';
import { actsDark, darkActive, suspect, forceBounty, revealIfEndgame } from './overseer.js';
import { frelAdd } from './bond.js';
import { ensureMotive } from './motive.js';
import { grailInsight } from './decisions.js';
import { render } from './dialogue.js';
import { fillO, motiveClue, registerOf, leadOf } from './motive.js';
import { CROSSING as C, CROSSING_RULES as R, TIE_LABEL, ACCOMPLICE as A, ACCOMPLICE_RULES as AR } from '../data/crossing.js';
import { OVERSEER_TALK } from '../data/talk.js';
import { OVERSEER as OVR, PPD, GRAIL } from '../data/rules.js';

const meOf = (state) => state.factions.find((f) => f.id === state.playerId);
const r2 = (x) => Math.round(x * 100) / 100;
const txt = (t, o, v = {}) => fillO(render(t, v), o);
const relAdd = (o, f, d) => { o.rel ||= {}; o.rel[f.id] = (o.rel[f.id] || 0) + d; return o.rel[f.id]; };
/** 場面を出せるか（共通） */
const open = (o, me) => !!o && !o.dead && !o.revealed && !o.churchClosed && !!me?.masterAlive && !me.retired;

/** 情報タブ：「あなたとの関係：…」（まだ交錯していなければ null） */
export function tieLabel(state) {
  const o = state.overseer; const me = meOf(state);
  if (!o?.tie || !me) return null;
  const rel = o.rel?.[me.id] || 0;
  let t = o.tie;
  if (t === '協力' && rel <= -10) t = '対立';
  return TIE_LABEL[t];
}

/** 取引の標的：監督役にとって邪魔な、いちばん強い陣営 */
function dealTarget(state, o, me) {
  const xs = state.factions.filter((f) => f !== me && f.alive && f.masterAlive && !f.hidden && !f.retired && f.id !== o.hiddenFid);
  const pw = (f) => (f.sc?.power?.value || 0) * (f.sHp / (f.sMaxHp || 1)) - (o.rel?.[f.id] || 0) * 0.5;
  return xs.sort((a, b) => pw(b) - pw(a))[0] || null;
}
/** 見抜かれる確率（40% から策謀の練度で下がる・最低15%） */
const feignRisk = (me) => Math.max(R.feignMin, R.feignBase - (me.master.prof?.scheme || 0) * R.feignPerScheme);

/** 時間帯ごと（motive.js の後）：その幕の場面を順番待ちに積む */
export function crossingPhase(state, api) {
  const o = state.overseer; const me = meOf(state);
  if (api) accomplicePhase(state, api);
  if (!open(o, me)) return;
  const cr = (o.cross ||= {});
  const ai = actIdx(state);
  if (!cr.invite) { if (ai >= 1 && state.turn >= 2) { cr.invite = true; queueDecision(state, { kind: 'ovInvite', target: 'overseer' }); } return; }
  if (!cr.mid && ai >= 2) {
    if (darkActive(o)) {
      if (state.slot !== '夜' || !me.alive) return; // 夜更けの密書
      const B = dealTarget(state, o, me); if (!B) return;
      cr.mid = true; queueDecision(state, { kind: 'ovDeal', target: B.id, slot: state.slot, act: actIdx(state) });
    } else if (!actsDark(o)) {
      cr.mid = true; queueDecision(state, { kind: 'ovRequest', target: 'overseer', act: actIdx(state) });
    } else cr.mid = true; // 暴かれた監督役は、取引も頼みもしない
    return;
  }
  if (cr.mid && !cr.farewell && ai >= 4 && !actsDark(o)) { cr.farewell = true; queueDecision(state, { kind: 'ovFarewell', target: 'overseer' }); }
}

const vars = (state, me, extra = {}) => ({ Am: me.master.name, O: state.overseer.name, ...extra });
const lead = (o) => fillO(leadOf(o, 'visit'), o);
const fx = (me) => ({ factions: [me.id] });

// ---------- 序：教会からの招き ----------
registerChoice('ovInvite', {
  build: (state, d, me) => {
    const o = state.overseer; if (!open(o, me)) return null;
    const v = vars(state, me);
    const text = `${txt(C.invite.text, o, v)}${lead(o)}${txt(C.invite.talk[registerOf(o)], o, v)}${actsDark(o) ? C.invite.dark : ''}`;
    return { title: C.invite.title, text, options: ['respect', 'probe', 'spurn'].map((k) => ({ key: k, ...C.invite.opts[k] })) };
  },
  resolve: (state, d, key, api) => {
    const o = state.overseer; const me = meOf(state); if (!o || !me) return; const v = vars(state, me);
    if (key === 'respect') { const r = relAdd(o, me, R.inviteRel); o.tie = '協力'; api.log(state, 'narr', txt(C.invite.done.respect, o, v), `監督役との関係+${R.inviteRel}（${r}）`, fx(me)); }
    if (key === 'probe') {
      const dark = actsDark(o); o.tie = '探る';
      api.log(state, 'narr', txt(dark ? C.invite.done.probeDark : C.invite.done.probeFair, o, v), '言葉の裏を探った', fx(me));
      motiveClue(state, api, '教会からの招き');
      if (dark) suspect(state, me.id, 'crossProbe');
    }
    if (key === 'spurn') { const r = relAdd(o, me, R.spurnRel); o.tie = '対立'; api.log(state, 'narr', txt(C.invite.done.spurn, o, v), `監督役との関係${R.spurnRel}（${r}）`, fx(me)); }
  },
});

// ---------- 中（表向き公正）：監督役の頼み ----------
const hurtArea = (state, me) => state.map.areas.slice().sort((x, y) => (y.disturbance || 0) - (x.disturbance || 0))[0] || state.map.byId[me.location];
registerChoice('ovRequest', {
  build: (state, d, me) => {
    const o = state.overseer; if (!open(o, me)) return null;
    const a = hurtArea(state, me); d.area = a.id;
    const v = vars(state, me, { loc: a.name });
    return { title: C.request.title, text: `${txt(C.request.text, o, v)}${txt(C.request.talk[registerOf(o)], o, v)}`, options: ['help', 'bargain', 'refuse'].map((k) => ({ key: k, ...C.request.opts[k] })) };
  },
  resolve: (state, d, key, api) => {
    const o = state.overseer; const me = meOf(state); if (!o || !me) return;
    const a = state.map.byId[d.area] || hurtArea(state, me); const v = vars(state, me, { loc: a.name });
    if (key === 'help' || key === 'bargain') {
      me.busySlot = (state.turn - 1) * PPD + (state.slotIdx || 0); me.busyLabel = C.request.title; // 次の時間帯を使う
      a.disturbance = r2(Math.max(0, (a.disturbance || 0) - R.calm));
    }
    if (key === 'help') { const r = relAdd(o, me, R.helpRel); o.tie = '協力'; api.log(state, 'narr', txt(C.request.done.help, o, v), `${a.name}の騒乱度−${R.calm}・監督役との関係+${R.helpRel}（${r}）`, fx(me)); }
    if (key === 'bargain') {
      const r = relAdd(o, me, R.bargainRel);
      api.log(state, 'narr', txt(C.request.done.bargain, o, v), `${a.name}の騒乱度−${R.calm}・監督役との関係+${R.bargainRel}（${r}）`, fx(me));
      const foes = state.factions.filter((f) => f !== me && f.alive && !f.hidden && f.id !== o.hiddenFid);
      for (const t of state.rng.shuffle(foes).slice(0, R.bargainIntel)) api.intelEvent(state, me, t, 'rumor', { amount: 1 });
    }
    if (key === 'refuse') { const r = relAdd(o, me, R.refuseRel); o.tie = '対立'; api.log(state, 'narr', txt(C.request.done.refuse, o, v), `監督役との関係${R.refuseRel}（${r}）`, fx(me)); }
  },
});

// ---------- 中（裏で動く）：監督役の取引 ----------
registerChoice('ovDeal', {
  build: (state, d, me) => {
    const o = state.overseer; if (!open(o, me) || !darkActive(o) || !me.alive) return null;
    const B = state.factions.find((x) => x.id === d.target); if (!B?.alive) return null;
    const v = vars(state, me, { B: B.master.name, pct: Math.round(feignRisk(me) * 100) });
    return { title: C.deal.title, text: txt(C.deal.text[registerOf(o)], o, v), options: ['accept', 'refuse', 'feign'].map((k) => ({ key: k, label: txt(C.deal.opts[k].label, o, v), desc: txt(C.deal.opts[k].desc, o, v) })) };
  },
  resolve: (state, d, key, api) => {
    const o = state.overseer; const me = meOf(state); if (!o || !me) return;
    const B = state.factions.find((x) => x.id === d.target); const v = vars(state, me, { B: B?.master.name || '' });
    if (key === 'accept') {
      if ((o.deposit || 0) > 0) o.deposit -= 1; else if ((o.seals || 0) > 0) o.seals -= 1;
      me.seals = (me.seals || 0) + 1;
      o.deal = { target: d.target, at: state.phaseIndex }; o.tie = '取引';
      api.log(state, 'narr', txt(C.deal.done.accept, o, v), `監督役の共犯：令呪+1（${me.seals}画）・${B?.master.name || ''}の陣営を追う`, { ...fx(me), important: true });
    }
    if (key === 'refuse') {
      const r = relAdd(o, me, R.dealRefuseRel); o.tie = '対立';
      suspect(state, me.id, 'dealOffer');
      api.log(state, 'narr', txt(C.deal.done.refuse, o, v), `監督役との関係${R.dealRefuseRel}（${r}）・監督役への疑念+${OVR.suspicion.dealOffer}`, fx(me));
    }
    if (key === 'feign') {
      if (!state.rng.chance(feignRisk(me))) {
        o.tie = '探る';
        api.log(state, 'narr', txt(C.deal.done.feignOk, o, v), '乗ったふりをして探った（見抜かれなかった）', fx(me));
        motiveClue(state, api, '乗ったふり');
        suspect(state, me.id, 'dealFeign');
      } else {
        o.tie = '対立'; o.hostile = true;
        api.log(state, 'overseer', `${txt(C.deal.done.feignNg[registerOf(o)], o, v)}${txt(C.deal.done.feignNgTail, o, v)}`, '乗ったふりを見抜かれた：監督役が敵に回った', { ...fx(me), important: true });
        if (!o.bounty) {
          o.bounty = { target: me.id, until: state.phaseIndex + OVR.bountyTurns * PPD, unfair: true };
          api.emit(state, OVERSEER_TALK.bounty, {}, { O: o.name, T: o.title || '', A: me.servant.class, Am: me.master.name }, 'overseer', '報復の討伐令（主人公が標的）', {});
        }
      }
    }
  },
});

// ---------- 終（表向き公正）：最後の見届け ----------
registerChoice('ovFarewell', {
  build: (state, d, me) => {
    const o = state.overseer; if (!open(o, me) || actsDark(o)) return null;
    const v = vars(state, me);
    return { title: C.farewell.title, text: `${txt(C.farewell.text, o, v)}${txt(C.farewell.talk[registerOf(o)], o, v)}`, options: ['thank', 'ask'].map((k) => ({ key: k, ...C.farewell.opts[k] })) };
  },
  resolve: (state, d, key, api) => {
    const o = state.overseer; const me = meOf(state); if (!o || !me) return; const v = vars(state, me);
    if (key === 'thank') { const r = relAdd(o, me, R.thankRel); o.tie = '協力'; o.thanked = true; api.log(state, 'narr', txt(C.farewell.done.thank, o, v), `監督役との関係+${R.thankRel}（${r}）`, fx(me)); }
    if (key === 'ask') { api.log(state, 'narr', txt(C.farewell.done.ask, o, v), '聖杯の真実を問うた', fx(me)); grailInsight(state, me, GRAIL.insightNeed, api, '監督役の見届け'); }
  },
});


// =============================================================
// 段階④ 共犯（OVERSEER_DRAFT 5）：取引に乗った主人公だけ
//   ① 仕事の後（選択肢なし）→ ② 二つ目の頼み（試練の幕以降の夜）→ ③ 最後の密書（最後の夜）
// =============================================================
const isAccomplice = (o, me) => !!o && !o.dead && o.tie === '取引' && !!o.deal && darkActive(o) && !!me?.masterAlive && !me.retired;
/** 監督役にとって次に邪魔な陣営（取引の標的・自分・隠れた陣営を除く） */
function nextTarget(state, o, me, skip = []) {
  const xs = state.factions.filter((f) => f !== me && f.alive && f.masterAlive && !f.hidden && !f.retired && f.id !== o.hiddenFid && !skip.includes(f.id));
  const pw = (f) => (f.sc?.power?.value || 0) * (f.sHp / (f.sMaxHp || 1));
  return xs.sort((a, b) => pw(b) - pw(a))[0] || null;
}
function accomplicePhase(state, api) {
  const o = state.overseer; const me = meOf(state);
  if (!isAccomplice(o, me)) return;
  const ac = (o.acc ||= {});
  // ① 仕事の後：取引の標的が倒れた
  if (!o.deal.done) {
    const t = state.factions.find((x) => x.id === o.deal.target);
    if (t?.alive) return;
    o.deal.done = state.phaseIndex;
    const v = vars(state, me, { B: t?.master.name || '' });
    if (t?.killedBy === me.id) {
      o.deal.paid = true; const r = relAdd(o, me, AR.paidRel);
      api.log(state, 'overseer', txt(A.paid[registerOf(o)], o, v), `共犯の報酬：2陣営の手がかり・監督役との関係+${AR.paidRel}（${r}）・不審な討伐令の標的にならない`, { ...fx(me), important: true });
      const foes = state.factions.filter((f) => f !== me && f.alive && !f.hidden && f.id !== o.hiddenFid);
      for (const x of state.rng.shuffle(foes).slice(0, AR.paidIntel)) api.intelEvent(state, me, x, 'rumor', { amount: 1 });
    } else {
      o.debt = true;
      api.log(state, 'overseer', txt(A.debt[registerOf(o)], o, v), '取引の標的は別の誰かが討った：監督役への「貸し」が残った', fx(me));
    }
    return;
  }
  const ai = actIdx(state);
  // ② 二つ目の頼み
  if (!ac.second && ai >= 3 && ai < 4 && state.slot === '夜' && me.alive) {
    const Cf = nextTarget(state, o, me, [o.deal.target]); if (!Cf) return;
    ac.second = true; queueDecision(state, { kind: 'ovSecond', target: Cf.id }); return;
  }
  // ③ 最後の密書
  if (!ac.last && ai >= 4) { ac.last = true; queueDecision(state, { kind: 'ovLast', target: 'overseer' }); }
}

registerChoice('ovSecond', {
  build: (state, d, me) => {
    const o = state.overseer; if (!isAccomplice(o, me)) return null;
    const Cf = state.factions.find((x) => x.id === d.target); if (!Cf?.alive) return null;
    const v = vars(state, me, { C: Cf.master.name });
    return { title: A.second.title, text: txt(A.second.text[registerOf(o)], o, v), options: ['leak', 'balk'].map((k) => ({ key: k, label: txt(A.second.opts[k].label, o, v), desc: txt(A.second.opts[k].desc, o, v) })) };
  },
  resolve: (state, d, key, api) => {
    const o = state.overseer; const me = meOf(state); if (!o || !me) return;
    const Cf = state.factions.find((x) => x.id === d.target); const v = vars(state, me, { C: Cf?.master.name || '' });
    if (key === 'leak') {
      const r = relAdd(o, me, AR.leakRel); o.acc.leaked = d.target;
      api.log(state, 'narr', txt(A.second.done.leak, o, v), `監督役との関係+${AR.leakRel}（${r}）`, fx(me));
      if (Cf?.alive) forceBounty(state, api, Cf, true, `討伐令（主人公が流した居場所：${Cf.servant.class}）`);
      if (Cf?.alive && state.rng.chance(AR.leakFound)) { frelAdd(state, me, Cf, AR.leakFoundFrel); api.log(state, 'narr', txt(A.second.done.found, o, v), `${Cf.master.name}との友好度${AR.leakFoundFrel}`, { factions: [me.id, Cf.id] }); }
    }
    if (key === 'balk') { const r = relAdd(o, me, AR.balkRel); o.acc.balked = true; api.log(state, 'narr', txt(A.second.done.balk, o, v), `監督役との関係${AR.balkRel}（${r}）`, fx(me)); }
  },
});

registerChoice('ovLast', {
  build: (state, d, me) => {
    const o = state.overseer; if (!isAccomplice(o, me)) return null;
    const v = vars(state, me);
    const keys = ['follow', 'betray', ...(o.motiveKnown && A.last.lean[ensureMotive(state)] ? ['lean'] : [])];
    return { title: A.last.title, text: txt(A.last.text[registerOf(o)], o, v), options: keys.map((k) => ({ key: k, label: txt(A.last.opts[k].label, o, v), desc: txt(A.last.opts[k].desc, o, v) })) };
  },
  resolve: (state, d, key, api) => {
    const o = state.overseer; const me = meOf(state); if (!o || !me) return; const v = vars(state, me);
    const others = state.factions.filter((x) => x !== me && x.alive && x.masterAlive && !x.hidden);
    if (key === 'follow') {
      o.follow = true; let got = '';
      if ((o.deposit || 0) > 0) { o.deposit -= 1; me.seals = (me.seals || 0) + 1; got = `令呪+1（${me.seals}画）・`; }
      api.log(state, 'narr', txt(A.last.done.follow, o, v), `${got}他の陣営との友好度${AR.followFrel}`, { ...fx(me), important: true });
      for (const x of others) frelAdd(state, x, me, AR.followFrel);
      const t = nextTarget(state, o, me); if (t) forceBounty(state, api, t, true, `討伐令（共犯への手助け：${t.servant.class}）`);
    }
    if (key === 'betray') {
      o.betrayed = true; o.accused = true; o.accuseRight = true; o.churchClosed = true; o.exposedByAccuse = true; o.hostile = true; o.tie = '対立';
      api.log(state, 'narr', txt(A.last.done.betray, o, v), `監督役の企みを暴いた：暗躍が止まった・他の陣営との友好度+${AR.betrayFrel}`, { ...fx(me), important: true });
      api.log(state, 'overseer', txt(A.last.done.betrayO[registerOf(o)], o, v), '監督役が敵に回った', fx(me));
      for (const x of others) frelAdd(state, x, me, AR.betrayFrel);
      o.forceReveal = !!o.hiddenFid;
      revealIfEndgame(state, api);
      if (me.alive) forceBounty(state, api, me, true, '報復の討伐令（主人公が標的）');
    }
    if (key === 'lean') {
      o.withdrawn = true; o.tie = '協力'; const r = relAdd(o, me, AR.leanRel);
      api.log(state, 'narr', `${txt(A.last.lean[ensureMotive(state)], o, v)}${txt(A.last.done.leanTail, o, v)}`, `監督役が手を引いた（暗躍が止まる）・監督役との関係+${AR.leanRel}（${r}）`, { ...fx(me), important: true });
      if (o.bounty?.unfair && o.bounty.target !== me.id) { o.bounty = null; o.bountyEnded = state.phaseIndex; }
    }
  },
});
