// =============================================================
// fate.js — 運命の回収・封印指定と執行者・眠っている属性の目覚め・起源の覚醒（主人公のマスター）
//   台本は data/fate.js。drama.js には依存しない（addFix は HOOK で受け取る）
// =============================================================
import { FATE_ARC, SEALED, AWAKEN } from '../data/fate.js';
import { ELEMENTS, ORIGINS, term } from '../data/mystic.js';
import { frelAdd, frelGet } from './bond.js';
import { raceOf } from '../data/race.js';
import { ACTIVITY } from '../data/rules.js';

export const FATE_HOOK = { addFix: null, giveItem: null };
const giveItem = (...a) => FATE_HOOK.giveItem?.(...a);
const S = (f) => `{{S:${f.id}}}`;
const meOf = (s) => s.factions.find((f) => f.id === s.playerId);
/** 運命の細目が書かれていない主人公の、言葉の抜けを防ぐ（総点検 12-22） */
const FATE_BLANK = { 相棒: ['相棒', '人'], 離別: ['人'], 復讐: ['仇'], 背信: ['仲間'], 友情: ['友'], 特務: ['依頼主'], 服従: ['主'], 責任: ['大切なもの'] };
function fill(t, s, me, arc) {
  const d = arc?.detail || []; const t2 = arc?.target ? s.factions.find((f) => f.id === arc.target) : null;
  const C = arc?.partnerName || me.companion?.data?.name || '';
  return String(t || '').replace(/\{Am0\}/g, arc?.masterName || me.master.name).replace(/\{C\}/g, C).replace(/\{Am\}/g, me.master.name).replace(/\{A\}/g, S(me)).replace(/\{d(\d)\}/g, (m, i) => d[i] || FATE_BLANK[arc?.type]?.[i] || '')
    .replace(/\{Tm\}/g, t2?.master.name || '').replace(/\{T\}/g, t2 ? S(t2) : '').replace(/\{exec\}/g, term('執行者')).replace(/\{origin\}/g, term('起源'));
}
/** 運命の台本。相棒が同行者として来ている時は、partner の文に差し替える */
const arcOf = (arc) => { const A = arc && FATE_ARC[arc.type]; return A && arc.partnerName && A.partner ? { ...A, ...A.partner } : A; };
const pick = (v, key) => (v && typeof v === 'object' ? v[key] : v);
const isEnforcer = (arc) => arc?.type === '特務' && (arc.detail || []).join('').includes('執行者');

/** 開幕：運命の伏線と、運命の相手（NPCの陣営）を決める */
export function fateOpening(state, api) {
  const me = meOf(state); if (!me?.masterAlive) return;
  const m = me.master; const F = m.sheet?.fate;
  if (F && FATE_ARC[F.type]) {
    const P = me.companion?.data?.partner ? me.companion.data : null; // 運命「相棒」の同行者（core/partner.js）
    const arc = state.fateArc = { type: F.type, detail: F.detail || [], target: null, midDone: false, taskDone: false, meetDone: false, ...(P ? { partnerName: P.name, masterName: m.name } : {}) };
    const A = arcOf(arc);
    if (A.target === 'enemy') {
      const cands = state.factions.filter((f) => f.id !== me.id && f.masterAlive && !/^（/.test(f.master.name));
      const sealedOnes = cands.filter((f) => f.master.sealed);
      const t = isEnforcer(arc) && sealedOnes.length ? state.rng.pick(sealedOnes) : cands.length ? state.rng.pick(cands) : null;
      if (t) {
        arc.target = t.id;
        if (A.rel) { frelAdd(state, me, t, A.rel); }
        if (A.fix && FATE_HOOK.addFix) FATE_HOOK.addFix(state, me, t, 'master', A.fix, `運命：${F.type}`, api);
        if (A.fixBy && FATE_HOOK.addFix) FATE_HOOK.addFix(state, t, me, 'master', A.fixBy, `運命：${F.type}`, api);
      } else arc.noTarget = true;
    }
    if (isEnforcer(arc)) {
      for (const id of SEALED.enforcer.items) if (!(m.weapon && id === 'enchantedBlade')) giveItem(state, me, id); // 得物を選んでいれば、刀は渡さない
      api.log(state, 'thought', fill(SEALED.enforcer.intro, state, me, arc), `運命：特務（${term('協会')}の${term('執行者')}）。${term('協会')}の礼装（${m.weapon ? '' : '魔力を通した刀・'}魔術防護の外套）を持って参戦した`, { factions: [me.id], keep: true });
    } else if (arc.type === '特務' && arc.detail.join('').includes('教会')) {
      if (!m.weapon) for (const id of SEALED.church.items) giveItem(state, me, id);
      api.log(state, 'thought', fill(m.weapon && m.weapon !== 'kokuken' ? '（{Am}は教会の密命を帯びている。懐には、教会から預かった得物がある）' : SEALED.church.intro, state, me, arc), `運命：特務（教会の密命）。${m.weapon ? '教会の得物' : '黒鍵'}を預かって参戦した`, { factions: [me.id], keep: true });
    }
    const intro = arc.noTarget ? null : A.intro;
    if (intro) api.log(state, 'thought', fill(isEnforcer(arc) && state.factions.find((f) => f.id === arc.target)?.master.sealed ? `（指令：${term('封印指定')}の{Tm}の身柄を確保せよ。まずは、その英霊の正体を暴く）` : intro, state, me, arc), `運命「${F.type}」の伏線${arc.target ? `：運命の相手は ${state.factions.find((f) => f.id === arc.target).master.name}` : ''}`, { factions: [me.id, arc.target].filter(Boolean), keep: true });
  }
  const R = raceOf(m); if (R?.talk?.intro) api.log(state, 'thought', fill(R.talk.intro, state, me, null), `種族：${m.race}（${R.note}）`, { factions: [me.id], keep: true });
  if (m.sealed) api.log(state, 'thought', fill(SEALED.talk.intro, state, me, null), `${term('封印指定')}：${term('協会')}の${term('執行者')}に狙われる（戦争の途中で襲われることがある）`, { factions: [me.id], keep: true });
}

function applyFx(f, fx) {
  if (!fx) return [];
  const out = [];
  if (fx.will) { f.will = Math.max(0, Math.min(100, (f.will ?? 50) + fx.will)); out.push(`戦意${fx.will > 0 ? '+' : ''}${fx.will}`); }
  if (fx.fatigue && ACTIVITY.useFatigue) { f.fatigue = Math.min(100, (f.fatigue || 0) + fx.fatigue); out.push(`眠気+${fx.fatigue}`); }
  if (fx.money) { f.money = (f.money || 0) + fx.money; out.push(`所持金${fx.money > 0 ? '+' : ''}${fx.money.toLocaleString()}円`); }
  return out;
}

/** 朝：戦争の途中の出来事・指令の達成・執行者の襲撃 */
export function fateMorning(state, api) {
  const me = meOf(state); if (!me?.masterAlive || state.over) return;
  const arc = state.fateArc; const A = arcOf(arc);
  if (A?.mid && !arc.midDone && state.turn >= A.mid.day) {
    const home = state.map.byId[me.home];
    if (!A.mid.needUnrest || (home && (home.disturbance || 0) >= 1.5) || state.turn >= A.mid.day + 3) {
      arc.midDone = true;
      const key = arc.detail[0];
      const fx = A.mid.fx && (A.mid.fx[key] || A.mid.fx);
      const got = applyFx(me, fx && (fx.will !== undefined || fx.fatigue !== undefined || fx.money !== undefined) ? fx : null);
      api.log(state, 'thought', fill(pick(A.mid.text, key), state, me, arc), `運命「${arc.type}」${got.length ? `：${got.join('・')}` : ''}`, { factions: [me.id], keep: true });
    }
  }
  // 特務：対象の英霊の正体を暴いたら、報酬
  if (A?.task === 'reveal' && arc.target && !arc.taskDone && state.intel[me.id]?.[arc.target]?.revealed) {
    arc.taskDone = true;
    giveItem(state, me, 'manaRing'); me.money = (me.money || 0) + 50000;
    api.log(state, 'climax', fill(A.done, state, me, arc), '運命「特務」の指令を果たした：魔力炉の指輪・所持金+50,000円', { factions: [me.id], important: true });
  }
  // 種族の寿命：この日から毎朝、生命の最大値が少しずつ減る
  const R = raceOf(me.master);
  if (R?.lifespan && state.turn >= R.lifespan.fromDay) {
    me._mMaxHp0 ??= me.mMaxHp;
    const floor = Math.round(me._mMaxHp0 * R.lifespan.minRatio);
    if (me.mMaxHp > floor) {
      me.mMaxHp = Math.max(floor, me.mMaxHp - R.lifespan.hpLoss); me.mHp = Math.min(me.mHp, me.mMaxHp);
      const first = !me.lifespanSaid; me.lifespanSaid = true;
      api.log(state, first ? 'thought' : 'status', first ? fill(R.talk.limit, state, me, null) : `${me.master.name}の身体が、また少し衰えた。`, `寿命：生命の最大値−${R.lifespan.hpLoss}（${me.mMaxHp}/${me._mMaxHp0}。最低${floor}まで）`, { factions: [me.id], quiet: !first });
    }
  }
  // 封印指定：執行者の襲撃（一度だけ）
  if (me.master.sealed && !state.sealedHunted && state.turn >= SEALED.hunterDay && (state.rng.chance(SEALED.hunterChance) || state.turn >= SEALED.hunterDay + 2)) {
    state.sealedHunted = true;
    api.log(state, 'climax', fill(SEALED.talk.come, state, me, null), `${term('封印指定')}：${term('協会')}の${term('執行者')}が現れた`, { factions: [me.id], important: true });
    if (me.alive && !me.split) {
      me.sHp = Math.max(1, Math.round(me.sHp - me.sMaxHp * 0.1)); me.will = Math.min(100, (me.will ?? 50) + 5);
      api.log(state, 'narr', fill(SEALED.talk.guard, state, me, null), `英霊が退けた：霊基−10%・戦意+5`, { factions: [me.id] });
    } else {
      me.mHp = Math.max(1, Math.round(me.mHp - me.mMaxHp * 0.35));
      api.log(state, 'narr', fill(SEALED.talk.hurt, state, me, null), `マスターが深手：生命 ${me.mHp}/${me.mMaxHp}`, { factions: [me.id] });
    }
  }
}

/** 出会った時：運命の相手との対面（一度だけ） */
export function fateMeet(state, a, b, api) {
  const arc = state.fateArc; if (!arc?.target || arc.meetDone) return;
  const me = [a, b].find((f) => f.id === state.playerId); const t = [a, b].find((f) => f.id === arc.target);
  if (!me || !t || !me.masterAlive || !t.masterAlive) return;
  const A = FATE_ARC[arc.type]; if (!A.meet) return;
  arc.meetDone = true;
  api.log(state, 'speech', fill(A.meet, state, me, arc), `運命「${arc.type}」の相手と出会った`, { factions: [me.id, t.id], important: true });
}

/** 時間帯の終わり：眠っている属性の目覚め・起源の覚醒 */
export function fateSlot(state, api) {
  const me = meOf(state); if (!me?.masterAlive || state.over) return;
  const m = me.master; const hpR = me.mHp / Math.max(1, me.mMaxHp);
  const addProf = (obj) => { for (const [k, v] of Object.entries(obj || {})) for (const p of [m.prof, m._profNoGear].filter(Boolean)) if (p[k] != null) p[k] = Math.round(Math.min(5.5, p[k] + v) * 100) / 100; };
  // 素質のある一般人：属性が目覚める（ピンチか、3日目以降の朝に）
  if (m.elementDormant && m.element && !m.elementWoke) {
    const el = String(m.element).replace(/（.*$/, '');
    if (hpR < AWAKEN.dormant.hpAt || ((state.slotIdx || 0) === 0 && state.turn >= 3 && state.rng.chance(AWAKEN.dormant.chanceDay))) {
      m.elementWoke = true; m.elementDormant = false; m.element = el;
      addProf({ magic: AWAKEN.dormant.magic, ...(ELEMENTS[el]?.prof || {}) });
      if (/^なし/.test(m.magecraft || '')) m.magecraft = '目覚めたばかりの魔術';
      const t = (x) => x.replace(/\{Am\}/g, m.name).replace(/\{el\}/g, el);
      api.log(state, 'climax', t(AWAKEN.dormant.text), t(AWAKEN.dormant.detail), { factions: [me.id], important: true });
    }
  }
  // 種族：絆が深まると、英霊が身体のことに気づく
  const R = raceOf(m);
  if (R?.talk?.bond && !me.raceBondSaid && me.alive && state.turn >= 3 && (me.bond || 0) >= 40) { me.raceBondSaid = true; api.log(state, 'narr', fill(R.talk.bond, state, me, null), `種族：${m.race}`, { factions: [me.id], keep: true }); }
  // 起源の覚醒：生命が尽きかけた時に一度だけ
  if (m.soulOrigin && ORIGINS[m.soulOrigin] && !m.originAwake && hpR <= AWAKEN.origin.hpAt && !m.originTried) {
    m.originTried = true;
    if (state.rng.chance(AWAKEN.origin.chance)) {
      m.originAwake = true; addProf(ORIGINS[m.soulOrigin].prof);
      const t = (x) => x.replace(/\{Am\}/g, m.name).replace(/\{origin\}/g, term('起源')).replace(/\{name\}/g, m.soulOrigin);
      api.log(state, 'climax', t(AWAKEN.originText[m.soulOrigin] || ''), t(AWAKEN.origin.detail), { factions: [me.id], important: true });
    }
  }
  if (hpR > 0.5) m.originTried = false; // 持ち直したら、次のピンチでまた機会がある
}

/** 結末：運命の後日談 */
export function fateEnding(state, me, api) {
  const out = [];
  const arc = state.fateArc; const A = arcOf(arc);
  if (A?.end && !arc.noTarget) {
    const alive = me.masterAlive; const t = arc.target ? state.factions.find((f) => f.id === arc.target) : null;
    const growth = Object.values(me.growth || {}).reduce((a, b) => a + b, 0);
    let k;
    switch (arc.type) {
      case '復讐': k = !alive ? 'dead' : t && !t.alive && t.killedBy === me.id ? 'done' : t && !t.alive ? 'other' : 'alive'; break;
      case '背信': k = !alive ? 'dead' : t && frelGet(state, me, t) >= 8 ? 'reconciled' : t && !t.masterAlive ? 'lost' : 'cold'; break;
      case '友情': k = !alive ? 'dead' : t?.masterAlive ? 'both' : 'lost'; break;
      case '特務': k = !alive ? 'dead' : arc.taskDone ? 'done' : 'fail'; break;
      case '名声': k = !alive ? 'dead' : (me.record?.kills || 0) >= 2 ? 'done' : 'fail'; break;
      case '愛': k = !alive ? 'dead' : (me.bond >= 70 || state.lover) ? 'done' : 'alive'; break;
      case '成長': k = !alive ? 'dead' : growth >= 3 ? 'done' : 'fail'; break;
      case '勝利/敗北': case '服従': k = !alive ? 'dead' : state.winner === me.id ? 'win' : 'alive'; break;
      case '相棒': k = arc.partnerName && me.master.name !== arc.masterName ? (alive ? 'took' : 'tookDead') : alive ? 'alive' : 'dead'; break; // 相棒が契約を引き継いだ
      default: k = alive ? 'alive' : 'dead';
    }
    const text = pick(A.end[k], arc.detail[0]);
    if (text) out.push([`運命：${arc.type}`, fill(text, state, me, arc)]);
  }
  const R = raceOf(me.master);
  if (R?.talk?.end) out.push([me.master.race, fill(R.talk.end[!me.masterAlive ? 'dead' : state.winner === me.id && state.grailResult !== 'destroy' ? 'wish' : 'alive'], state, me, null)]);
  if (me.master.sealed) out.push([term('封印指定'), fill(SEALED.talk.end[me.masterAlive ? 'alive' : 'dead'], state, me, null)]);
  for (const [title, text] of out) api.log(state, 'ending', `【${title}】 ${text}`, '後日談（キャラメイクの伏線）', { factions: [me.id] });
}
