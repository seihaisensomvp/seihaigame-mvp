// =============================================================
// siege.js — 籠城する陣営の攻略／同盟者の同行者になる
//   ・強固な陣地（陣地の段階2以上で拠点にこもる）や大きな霊地（中霊地以上を確保してとどまる）に
//     2日以上こもっている陣営があると、他の陣営が一時的な共闘を組んで攻め込んでくる。主人公も誘われる。
//   ・攻略後の霊地は、勝った側が「取る／同盟を結んで分け合う／譲る」で決める（AI同士は自動）。
//   ・英霊を失った・別行動中のマスターは、同盟者の同行者になれる（拠点で無防備にならず、情報も分け合う）。
//   乱数は state.rng（再現できる）
// =============================================================
import { PPD, LEYLINE } from '../data/rules.js';
import { registerDecision } from './decisions.js';
import { registerChoice, queueDecision } from './choices.js';
import { createPact, pactOf, frelGet, frelAdd, pairKey } from './bond.js';
import { threatOf } from './diplomacy.js';
import { exchangeIntel } from './social.js';
import { affGain } from './drama.js';

const meOf = (s) => s.factions.find((f) => f.id === s.playerId);
const byId = (s, id) => s.factions.find((f) => f.id === id);
const S = (f) => `{{S:${f.id}}}`;
export const SIEGE = { chance: 0.5, campDays: 2, fortLv: 1, leyGrade: 1, invitePlayer: 0.5, days: 3, nearForNews: 3, aggressive: ['好戦', '狡猾'] };

const dist = (s, a, b) => { const q = [[a, 0]]; const seen = new Set([a]); while (q.length) { const [x, d] = q.shift(); if (x === b) return d; for (const n of s.map.byId[x].neighbors) if (!seen.has(n)) { seen.add(n); q.push([n, d + 1]); } } return 99; };
const able = (f) => f.alive && f.masterAlive && !f.hidden && !f.retired;
const ownedLeys = (s, f) => s.map.areas.filter((a) => a.owner === f.id && LEYLINE[a.leyline].grade > 0);
/** 籠城しているか（強固な陣地、または大きな霊地にこもって2日以上） */
function fortified(s, f) {
  if (!able(f) || (f.campDays || 0) < SIEGE.campDays) return false;
  const here = s.map.byId[f.location];
  return (f.location === f.home && ((f.fort || 0) >= SIEGE.fortLv || f.workshop)) || (here.owner === f.id && LEYLINE[here.leyline].grade >= SIEGE.leyGrade);
}
/** 主人公に知らせるか（標的・参加者、または近く） */
const newsFor = (s, ids, area) => { const me = meOf(s); return me && (ids.includes(me.id) || dist(s, me.location, area) <= SIEGE.nearForNews); };

export function siegeMorning(state, api) {
  const { rng } = state;
  // こもっている日数
  for (const f of state.factions) { if (f._campLoc === f.location) f.campDays = (f.campDays || 0) + 1; else { f._campLoc = f.location; f.campDays = 0; } }
  resolveSieges(state, api);
  if ((state.sieges || []).some((x) => !x.done) || !rng.chance(SIEGE.chance)) return;
  const targets = state.factions.filter((f) => fortified(state, f)).sort((a, b) => threatOf(state, b) - threatOf(state, a));
  const t = targets[0]; if (!t) return;
  const cand = state.factions.filter((f) => f !== t && able(f) && !f.split && !pactOf(state, f, t))
    .sort((a, b) => (SIEGE.aggressive.includes(b.master.personality) ? 5 : 0) + threatOf(state, b) - (SIEGE.aggressive.includes(a.master.personality) ? 5 : 0) - threatOf(state, a));
  const a = cand.find((f) => f.id !== state.playerId); if (!a) return;
  const ok = (f) => f !== a && !(f.id === state.playerId && state.talkStage?.[a.id]?.end) && frelGet(state, a, f) > -30 && !pactOf(state, a, f);
  const me = meOf(state);
  // 主人公が組める立場なら、半分は主人公を誘う
  const b = me && me !== t && able(me) && !me.split && ok(me) && !pactOf(state, me, t) && rng.chance(SIEGE.invitePlayer) ? me : cand.find(ok); if (!b) return;
  const leys = ownedLeys(state, t).map((x) => x.id);
  if (b.id === state.playerId) { queueDecision(state, { kind: 'siegeInvite', target: t.id, from: a.id, leys }); return; }
  beginSiege(state, t, [a, b], leys, api);
}
function beginSiege(state, t, members, leys, api) {
  createPact(state, members[0], members[1], '共闘', SIEGE.days, t.id);
  for (const m of members) frelAdd(state, m, t, -10);
  (state.sieges ||= []).push({ target: t.id, members: members.map((m) => m.id), leys, area: t.location, until: state.phaseIndex + SIEGE.days * PPD });
  const me = meOf(state); const where = state.map.byId[t.location].name;
  if (t.id === me?.id) api.log(state, 'climax', `${members[0].master.name}と${members[1].master.name}が手を組んだ。――狙いは、${where}にこもる${me.master.name}だ。包囲網が敷かれようとしている。`, `籠城への攻略：${SIEGE.days}日間の共闘（強固な陣地・霊地にこもっていたため）`, { factions: [me.id], important: true });
  else if (newsFor(state, members.map((m) => m.id), t.location)) api.log(state, 'narr', `噂：${members.map((m) => m.master.name).join('と')}が手を組み、${where}にこもる${S(t)}の陣営を攻めるらしい。`, `籠城への攻略（${SIEGE.days}日間の共闘）`, { factions: [me.id] });
  if (t.id === me?.id) api.recall?.(state, me, '包囲された'); else if (members.some((m) => m.id === me?.id)) api.recall?.(state, me, '包囲する'); // 追憶
}
/** 攻め手のAIは攻勢に出る */
export function siegePolicy(state, f) {
  if (f.id === state.playerId) return null;
  const s = (state.sieges || []).find((x) => !x.done && x.members.includes(f.id) && byId(state, x.target)?.alive);
  return s ? '攻勢' : null;
}
function resolveSieges(state, api) {
  for (const s of state.sieges || []) {
    if (s.done) continue;
    const t = byId(state, s.target);
    const members = s.members.map((id) => byId(state, id)).filter((m) => m && able(m));
    if (!t?.alive || !t.masterAlive) { s.done = true; spoils(state, s, members, api); continue; }
    if (state.phaseIndex > s.until || members.length < 2) {
      s.done = true;
      if (newsFor(state, s.members.concat(t.id), t.location)) api.log(state, 'narr', `${state.map.byId[t.location].name}の包囲は解かれた。${S(t)}の陣営は持ちこたえた。`, '籠城の攻略：失敗（共闘の期限切れ）', { factions: [meOf(state)?.id] });
    }
  }
}
/** 攻略の後：霊地の行方 */
function spoils(state, s, members, api) {
  const areas = s.leys.map((id) => state.map.byId[id]).filter(Boolean);
  if (!areas.length || !members.length) return;
  for (const a of areas) { a.owner = null; a.shared = null; }
  const me = meOf(state);
  const names = areas.map((a) => `${a.name}（${a.leyline}）`).join('・');
  if (members.some((m) => m.id === me?.id)) { const other = members.find((m) => m.id !== me.id); queueDecision(state, { kind: 'siegeSpoils', target: s.target, from: other?.id || null, leys: s.leys }); return; }
  if (members.length === 1 || state.rng.chance(0.5)) {
    const w = [...members].sort((x, y) => threatOf(state, y) - threatOf(state, x))[0];
    for (const a of areas) a.owner = w.id;
    for (const m of members) if (m !== w) { frelAdd(state, w, m, -10); delete state.pacts[pairKey(w.id, m.id)]; }
    if (newsFor(state, s.members, s.area)) api.log(state, 'narr', `噂：籠城していた陣営が落ちた。霊地 ${names} は、${w.master.name}が独り占めにしたらしい。共闘は終わった。`, '攻略後：霊地の独占', { factions: [me?.id] });
  } else {
    const [x, y] = members;
    createPact(state, x, y, '同盟', 6);
    for (const a of areas) { a.owner = x.id; a.shared = [y.id]; }
    if (newsFor(state, s.members, s.area)) api.log(state, 'narr', `噂：籠城していた陣営が落ちた。${x.master.name}と${y.master.name}は同盟を結び、霊地 ${names} を分け合うことにしたらしい。`, '攻略後：同盟を結んで霊地を共有', { factions: [me?.id] });
  }
}

// ---------- 選択：攻略への誘い／攻略後の霊地 ----------
registerChoice('siegeInvite', {
  build: (state, d, me) => {
    const t = byId(state, d.target); const a = byId(state, d.from);
    if (!t?.alive || !a?.alive || !me?.masterAlive || pactOf(state, me, t)) return null;
    return { title: `${a.master.name}からの誘い：${state.map.byId[t.location].name}の攻略`, text: `「${state.map.byId[t.location].name}にこもっている${t.master.name}の陣営を、ふたりで落とさないか。霊地の分け前は、落とした後に話そう」――${SIEGE.days}日間の共闘の誘いだ。`, options: [
      { key: 'join', label: '共闘して攻め込む', desc: `${SIEGE.days}日間、${a.master.name}と共闘（標的の陣営に攻撃が通りやすい）。落としたら霊地の分け前を決める` },
      { key: 'no', label: '断る', desc: `${a.master.name}は別の相手と組むかもしれない` }] };
  },
  resolve: (state, d, key, api) => {
    const me = meOf(state); const t = byId(state, d.target); const a = byId(state, d.from);
    if (key === 'join' && t && a) { beginSiege(state, t, [a, me], d.leys || [], api); api.log(state, 'decided', `${a.master.name}と共闘し、${state.map.byId[t.location].name}を攻める。`, '籠城への攻略に参加（標的を追うには方針「攻勢」「偵察」など）', { factions: [me.id] }); }
  },
});
registerChoice('siegeSpoils', {
  build: (state, d, me) => {
    if (!me?.masterAlive) return null;
    const p = byId(state, d.from); const names = d.leys.map((id) => state.map.byId[id]).filter(Boolean).map((a) => `${a.name}（${a.leyline}）`).join('・');
    return { title: '攻略の後：霊地をどうする', text: `籠城していた陣営は落ちた。残された霊地は ${names}。${p ? `共に攻めた${p.master.name}が、こちらの出方を見ている。` : ''}`, options: [
      { key: 'take', label: '霊地を取る', desc: p ? `${p.master.name}との友好度が大きく下がり、共闘は終わる` : 'すべて自分のものに' },
      ...(p && p.alive && p.masterAlive ? [
        { key: 'share', label: '同盟を結んで分け合う', desc: '同盟（6日）。霊地は双方に恵みをもたらす（相手は半分）' },
        { key: 'give', label: `${p.master.name}に譲る`, desc: '友好度が上がる' }] : []),
    ] };
  },
  resolve: (state, d, key, api) => {
    const me = meOf(state); const p = byId(state, d.from); const areas = d.leys.map((id) => state.map.byId[id]).filter(Boolean);
    if (key === 'take' || !p) { for (const a of areas) a.owner = me.id; if (p) { frelAdd(state, me, p, -20); delete state.pacts[pairKey(me.id, p.id)]; } api.log(state, 'narr', `${me.master.name}は霊地を手中に収めた。${p ? `${p.master.name}の視線が冷たい。` : ''}`, '攻略後：霊地を独占', { factions: [me.id] }); }
    if (key === 'share') { createPact(state, me, p, '同盟', 6); for (const a of areas) { a.owner = me.id; a.shared = [p.id]; } api.log(state, 'narr', `${me.master.name}と${p.master.name}は同盟を結び、霊地を分け合うことにした。`, '攻略後：同盟（霊地の共有）', { factions: [me.id, p.id] }); }
    if (key === 'give') { for (const a of areas) a.owner = p.id; frelAdd(state, me, p, 12); api.log(state, 'narr', `${me.master.name}は霊地を${p.master.name}に譲った。「借りにしておく」――相手はそう言って笑った。`, '攻略後：霊地を譲った（友好度+12）', { factions: [me.id, p.id] }); }
  },
});

// =============================================================
// 同盟者の同行者になる（英霊を失った・別行動中のマスター）
// =============================================================
const allies = (s, f) => s.factions.filter((o) => o !== f && able(o) && pactOf(s, f, o)?.type === '同盟');
registerDecision({ key: '同盟者の同行者になる', cat: '外交', desc: '英霊を失った、または英霊が別行動中の時に、同盟相手のマスターに同行する。拠点で無防備にならず、毎朝情報を分け合える（親愛・友好度も深まる）',
  cond: (s, f) => {
    if (!f.masterAlive || f.retired || f.escort) return { ok: false, hidden: true };
    if (f.alive && !f.split) return { ok: false, hidden: true };
    return allies(s, f).length ? { ok: true } : { ok: false, reason: '同盟を結んでいる相手がいない' };
  },
  choose: (s, f) => allies(s, f).map((o) => ({ key: o.id, label: `${o.master.name}に同行する`, desc: `${s.map.byId[o.location].name}にいる` })),
  run: (s, f, api, id) => {
    const o = byId(s, id); if (!o) return;
    f.escort = { ally: o.id };
    api.log(s, 'decision-done', `${f.master.name}は${o.master.name}の陣営に身を寄せた。「しばらく、世話になる」`, '同盟者の同行者になった（主は同盟者と共に動く）', { factions: [f.id, o.id] });
  } });
registerDecision({ key: '同行をやめる', cat: '外交', desc: '同盟者への同行をやめ、拠点に戻る',
  cond: (s, f) => (f.escort ? { ok: true } : { ok: false, hidden: true }),
  run: (s, f, api) => { endEscort(s, f, api, '同行をやめて、拠点へ戻った。'); } });
function endEscort(s, f, api, why) {
  const o = byId(s, f.escort?.ally); f.escort = null;
  if (!f.alive) f.location = f.home;
  if (f.id === s.playerId) api.log(s, 'narr', `${f.master.name}は${o ? `${o.master.name}の陣営を離れ、` : ''}${why}`, '同行の終わり', { factions: [f.id] });
}
/** 移動の後：同行中のマスターは同盟者についていく */
export function escortFollow(s, api) {
  for (const f of s.factions) {
    if (!f.escort) continue;
    const o = byId(s, f.escort.ally);
    if (!f.masterAlive || !o || !able(o) || pactOf(s, f, o)?.type !== '同盟') { endEscort(s, f, api, '同盟が切れたため、拠点へ戻った。'); continue; }
    if (f.alive && !f.split) { endEscort(s, f, api, '英霊と合流したので、同行を終えた。'); continue; }
    if (!f.alive) f.location = o.location; // 英霊のいないマスターは、同盟者と同じ場所に
  }
}
/** 毎朝：同行の恵み（情報の共有・親愛） */
export function escortMorning(s, api) {
  for (const f of s.factions) {
    if (!f.escort) continue;
    const o = byId(s, f.escort.ally); if (!o) continue;
    const shared = exchangeIntel(s, f, o, api);
    frelAdd(s, f, o, 1);
    if (f.id === s.playerId) { affGain(s, `M:${o.id}`, 2, '同行して過ごした', api); if (shared.length) api.log(s, 'narr', `${o.master.name}と、互いの得た情報を突き合わせた。`, `同行：情報の共有（${shared.join(' ')}）`, { factions: [f.id] }); }
  }
}
