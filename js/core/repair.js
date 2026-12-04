// =============================================================
// repair.js — 霊基の修復に専念する（2026-12-04 ユーザーの決定。DESIGN.md 123節）
//   ・決断「霊基の修復に専念する」：1時間帯に+15（陣地×1.5・霊地×1.3）、英霊の蓄え−4。
//     そのあいだ陣営はその場から動けない。満タン・最長2日・「修復をやめる」・見つかるまで続く
//   ・見つかると修復は中断。逃げる成功率×0.5、最初の一合の守り×0.85。身を潜めるので、ぶつかりにくい（−0.1）
//   ・敵の陣営も使う（霊基が4割を切り、近くに敵がいない時）
//   engine.js から呼ぶ。drama.js / engine.js は import しない（循環を避ける）
// =============================================================
import { registerDecision } from './decisions.js';
import { pactOf } from './bond.js';
import { render, pickTemplate, inferToneTags } from './dialogue.js';
import { REPAIR, PPD, LEYLINE } from '../data/rules.js';
import { REPAIR_TEXT, REPAIR_LINES } from '../data/repair.js';

const S = (f) => `{{S:${f.id}}}`;
export const isRepairing = (state, f) => !!f?.repair && f.alive;
const foesNear = (state, f, adj = false) => state.factions.some((o) => o !== f && o.alive && !o.hidden && !pactOf(state, f, o)
  && (o.location === f.location || (adj && state.map.byId[f.location].neighbors.includes(o.location))));

function canStart(state, f) {
  if (!f.alive || !f.masterAlive) return { ok: false, reason: '英霊がいない' };
  if (f.split || f.infil) return { ok: false, reason: '英霊が別行動・潜入中' };
  if (f.repair) return { ok: false, reason: 'すでに修復している' };
  if (f.sHp >= f.sMaxHp) return { ok: false, reason: '霊基は満ちている' };
  if (foesNear(state, f)) return { ok: false, reason: '敵が同じ場所にいる時は始められない' };
  if (f.svMana < REPAIR.cost) return { ok: false, reason: '英霊の蓄えが足りない' };
  return { ok: true };
}
/** 1時間帯の回復量（陣地・霊地の倍率つき） */
export function healOf(state, f) {
  const area = state.map.byId[f.location];
  const ws = f.location === f.home && (f.workshop || f.fort) ? REPAIR.workshopMul : 1;
  const ley = (LEYLINE[area.leyline]?.grade || 0) > 0 ? REPAIR.leyMul : 1;
  return Math.round(REPAIR.heal * Math.max(ws, ley));
}
const vars = (state, f, o) => ({ S: S(f), Am: f.master.name, loc: state.map.byId[f.location].name, B: o ? S(o) : '', Bm: o?.master.name || '' });

// 狂気の英霊はしゃべらない：汎用の一言（話す）は使わず、しぐさの文だけ
function linesFor(f) {
  if (!inferToneTags(f.servant).includes('狂気')) return REPAIR_LINES;
  const own = REPAIR_LINES.filter((x) => x.when?.tone?.includes('狂気'));
  return own.length ? own : REPAIR_LINES;
}
export function startRepair(state, f, api, npc = false) {
  f.repair = { from: state.phaseIndex, until: state.phaseIndex + REPAIR.maxDays * PPD };
  const fx = { factions: [f.id] };
  if (npc) { api.log(state, 'system', `${S(f)}の陣営が修復に入った`, `霊基${Math.round(f.sHp)}/${f.sMaxHp}・最長${REPAIR.maxDays}日（敵の陣営の修復）`, { ...fx, flavor: true }); return; }
  api.log(state, 'decision-done', render(REPAIR_TEXT.start, vars(state, f)), `1時間帯に霊基+${healOf(state, f)}・英霊の蓄え−${REPAIR.cost}・最長${REPAIR.maxDays}日・動けない`, fx);
  // 英霊の一言：固有の台詞（台詞.共通.修復）があればそれ、なければ口調に合う汎用の一言
  const own = f.servant.dialogueParts?.共通?.修復;
  const line = own?.length ? { t: state.rng.pick(own) } : REPAIR_LINES.length ? pickTemplate(state.rng, linesFor(f), { tone: inferToneTags(f.servant) }) : null;
  if (line) api.log(state, 'speech', `${S(f)}：${render(line.t, { '1st': f.servant.tone.firstPerson, end: state.rng.pick(f.servant.tone.endings) })}`, '修復の一言', { ...fx, speaker: 'servant' });
}
function endRepair(state, f, why, api) {
  f.repair = null;
  if (f.id === state.playerId && why) api.log(state, 'narr', render(REPAIR_TEXT[why], vars(state, f)), `修復の終わり（${why}）`, { factions: [f.id], important: why === 'done' });
}

/** 霊基の回復（engine の自然回復の代わり）。修復中でなければ null */
export function repairTick(state, f, api) {
  if (!f.repair) return null;
  if (!f.alive || !f.masterAlive || f.split) { f.repair = null; return null; }
  if (state.phaseIndex > f.repair.until) { endRepair(state, f, 'timeout', api); return null; }
  if (f.svMana < REPAIR.cost) { if (f.id === state.playerId) api.log(state, 'status', REPAIR_TEXT.short, `英霊の蓄え${Math.round(f.svMana)}（${REPAIR.cost}要る）`, { factions: [f.id] }); return 0; }
  const h = healOf(state, f);
  f.sHp = Math.min(f.sMaxHp, f.sHp + h); f.svMana = Math.round((f.svMana - REPAIR.cost) * 100) / 100;
  if (f.sHp >= f.sMaxHp) endRepair(state, f, 'done', api);
  return h;
}
/** 修復中の陣営が戦いに巻き込まれた：中断し、この時間帯は「不意を突かれた」扱い */
export function repairCaught(state, f, foe, api) {
  if (!f?.repair) return;
  f.repair = null; f.repairCaught = state.phaseIndex; f._repairFirstHit = true;
  if ([f.id, foe?.id].includes(state.playerId)) api.log(state, 'narr', render(REPAIR_TEXT.caught, vars(state, f, foe)), `修復の中断：逃げる成功率×${REPAIR.caughtFlee}・最初の一合の守り×${REPAIR.caughtDef}`, { factions: [f.id, foe?.id].filter(Boolean) });
}
export const fleeMul = (state, f) => (f.repair || f.repairCaught === state.phaseIndex ? REPAIR.caughtFlee : 1);
/** 最初の一合の守り（一度だけ） */
export function firstHitDef(state, f) {
  if (f._repairFirstHit && f.repairCaught === state.phaseIndex) { f._repairFirstHit = false; return REPAIR.caughtDef; }
  return 1;
}
export const encMod = (f) => (f.repair ? REPAIR.encounter : 0);

/** 敵の陣営：霊基が4割を切り、近くに敵がいない時に修復に入る */
export function npcRepair(state, api) {
  const N = REPAIR.npc;
  for (const f of state.factions) {
    if (f.id === state.playerId || f.repair || !f.alive || !f.masterAlive || f.split || f.infil || f.hidden) continue;
    if (f.sHp >= f.sMaxHp * N.hpBelow || f.svMana < REPAIR.cost * N.manaTimes || foesNear(state, f, true)) continue;
    if (state.rng.chance(N.chance)) startRepair(state, f, api, true);
  }
}

registerDecision({ key: '霊基の修復に専念する', cat: '戦略',
  desc: (s, f) => `英霊の傷を癒すことに専念する。1時間帯に霊基+${f ? healOf(s, f) : REPAIR.heal}（拠点の陣地×${REPAIR.workshopMul}・霊地×${REPAIR.leyMul}）、英霊の蓄え−${REPAIR.cost}。満タンになるか最長${REPAIR.maxDays}日まで、その場から動けない。敵に見つかると修復は止まり、逃げにくく（×${REPAIR.caughtFlee}）、最初の一合は守りが落ちる（×${REPAIR.caughtDef}）。身を潜めるので、敵とはぶつかりにくい（時間を使わない）`,
  cond: (s, f) => canStart(s, f),
  run: (s, f, api) => startRepair(s, f, api) }, '拠点を移す');
registerDecision({ key: '霊基の修復をやめる', cat: '戦略', desc: '修復を切り上げて、また動けるようにする（時間を使わない）',
  cond: (s, f) => (f.repair ? { ok: true } : { ok: false, hidden: true }),
  run: (s, f, api) => endRepair(s, f, 'stop', api) }, '拠点を移す');
