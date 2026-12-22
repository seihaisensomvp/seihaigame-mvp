// =============================================================
// night.js — 眠る夜の場面（Ver.0.50.0 S4-A。docs/S4A_DRAFT.md 第2節）
//   決断「眠る」の直後に、A 寝る前の語らい／B 夜中の物音 を1つ（主人公だけ）。
//   選んだことは後で返ってくる（伏線）：夢の入り・翌日の最初の一合・「あの夜の主」。
//   engine.js / drama.js は import しない（循環を避ける）。ログは setApi で受け取った api で書く。
// =============================================================
import { NIGHT as N, TRAIN as TR } from '../data/night.js';
import { DECISION_RULES as DR } from '../data/rules.js';
import { registerChoice, queueDecision } from './choices.js';
import { loreSentences, inferToneTags, wishSpeech } from './dialogue.js';
import { CHOICE_HOOKS } from './choices.js';
import { bondTier, pactOf } from './bond.js';
import { PPD } from '../data/rules.js';
import { temperOf } from './pressure.js';

let API = null;
/** engine.js から api を受け取る（戦いの中の一言に使う） */
export function setApi(api) { API = api; }

const meOf = (state) => state.factions.find((f) => f.id === state.playerId);
const S = (f) => `{{S:${f.id}}}`;
const fill = (t, f) => String(t).replace(/\{Am\}/g, f.master.name).replace(/\{A\}/g, S(f));
const toneKey = (sv) => { const t = inferToneTags(sv); return ['武骨', '尊大', '軽薄', '丁寧'].find((k) => t.includes(k)) || 'その他'; };
const say = (state, f, line, why = '') => API?.log(state, 'speech', `${S(f)}：${line}`, why, { factions: [f.id] });
function track(state, ownerId, targetId, slots) {
  state.track ||= {};
  (state.track[ownerId] ||= {})[targetId] = Math.max(state.track[ownerId][targetId] ?? -1, state.phaseIndex + slots);
}

/** 近くにいる、まだ正体の分からない敵（同じエリアか隣） */
function noiseFoe(state, me) {
  const area = state.map.byId[me.location];
  const near = state.factions.filter((o) => o !== me && o.alive && !o.hidden && !o.retired
    && (o.location === me.location || area?.neighbors.includes(o.location))
    && !state.intel[me.id]?.[o.id]?.revealed && !pactOf(state, me, o));
  return near.length ? state.rng.pick(near) : null;
}

/** 決断「眠る」を選んだ直後：場面を1つ積む */
export function onSleep(state, f) {
  if (f.id !== state.playerId || !f.alive || !f.masterAlive) return;
  const foe = noiseFoe(state, f);
  if (foe && state.rng.chance(N.noiseChance)) queueDecision(state, { kind: 'nightNoise', target: foe.id });
  else queueDecision(state, { kind: 'nightTalk' });
}

const canPast = (f) => f.selfKnown === false || loreSentences(f.servant).length > 0;

registerChoice('nightTalk', {
  build: (state) => {
    const me = meOf(state); if (!me?.alive || !me.masterAlive) return null;
    const T = N.talk;
    return { title: T.title, text: fill(T.ask, me), options: [
      ...(canPast(me) ? [{ key: 'past', label: T.past.label, desc: T.past.desc }] : []),
      { key: 'plan', label: T.plan.label, desc: T.plan.desc },
      { key: 'sleep', label: T.sleep.label, desc: T.sleep.desc }] };
  },
  resolve: (state, d, key, api) => {
    const me = meOf(state); const T = N.talk; const fx = { factions: [me.id] };
    if (key === 'past') {
      if (me.selfKnown === false) api.log(state, 'narr', fill(T.pastUnknown, me), '英霊は、まだ自分の名を思い出していない', fx);
      else {
        const sents = loreSentences(me.servant); const k = me.nightLore || 0; me.nightLore = k + 1;
        const i = (k * 2) % sents.length; const scene = sents.slice(i, i + 2).join('');
        api.log(state, 'narr', `${fill(T.pastOpen, me)}⟪L⟫${fill(scene, me)}⟪/L⟫`, '英霊の昔語り', { ...fx, keep: true });
        say(state, me, T.pastClose[toneKey(me.servant)]);
      }
      me.nightDream = true; // この眠りで見る夢は「昨夜の話の続き」から（見やすくなる）
    }
    if (key === 'plan') {
      api.log(state, 'narr', fill(T.planDone, me), `翌日の最初の一合で攻撃×${N.planMul}`, fx);
      say(state, me, T.planLine[toneKey(me.servant)]);
      me.nightPlanFrom = state.turn * PPD; me.nightPlan = me.nightPlanFrom + PPD - 1; // 翌日のあいだ（その日の最初の戦い）
    }
    if (key === 'sleep') {
      api.log(state, 'narr', fill(T.sleepDone, me), '', fx);
      say(state, me, T.sleepLine[bondTier(me.bond)] || T.sleepLine.協調);
      api.bondChange(state, me, 1, '「おやすみ」とだけ言った', api);
    }
  },
});

registerChoice('nightNoise', {
  build: (state, d) => {
    const me = meOf(state); const foe = state.factions.find((x) => x.id === d.target);
    if (!me?.alive || !me.masterAlive || !foe?.alive) return null;
    const T = N.noise;
    return { title: T.title, text: fill(T.ask, me), options: [
      { key: 'look', label: T.look.label, desc: T.look.desc },
      { key: 'servant', label: fill(T.servant.label, me), desc: T.servant.desc },
      { key: 'feign', label: T.feign.label, desc: T.feign.desc }] };
  },
  resolve: (state, d, key, api) => {
    const me = meOf(state); const foe = state.factions.find((x) => x.id === d.target); const T = N.noise; const fx = { factions: [me.id] };
    if (key === 'look') {
      api.log(state, 'narr', fill(T.lookDone, me), `${foe.master.name}の陣営にも、こちらの居場所が知られた（1日）`, fx);
      api.intelEvent(state, me, foe, 'trace');
      track(state, foe.id, me.id, N.trackSlots);
      me.nightFoe = { fid: foe.id, mode: 'look' };
    }
    if (key === 'servant') {
      api.log(state, 'narr', fill(T.servantDone, me), `${foe.master.name}の陣営の居場所が分かる（1日）`, fx);
      say(state, me, T.servantLine[toneKey(me.servant)]);
      track(state, me.id, foe.id, N.trackSlots);
      me.nightFoe = { fid: foe.id, mode: 'servant' };
    }
    if (key === 'feign') {
      api.log(state, 'narr', fill(T.feignDone, me), '', fx);
      me.nightFeign = true; // 目を覚ました時に、足跡と英霊の一言
    }
  },
});

/** 目を覚ました時に添える文（眠ったふりをした夜の翌朝）。[{kind, text}] */
export function wakeNotes(state, me) {
  const out = [];
  if (me.nightFeign) {
    me.nightFeign = false;
    out.push({ kind: 'narr', text: N.noise.feignMorning });
    if (me.alive) out.push({ kind: 'speech', text: `${S(me)}：${N.noise.feignLine[temperOf(me.servant) === '血気' ? '好戦' : 'その他']}` });
  }
  me.nightDream = false;
  return out;
}

/** 夢：「昨夜の話」を聞いた眠りなら、見やすく・入りが変わる */
export const dreamBonus = (f) => (f.nightDream ? N.pastDreamBonus : 0);
export const dreamLead = (f) => (f.nightDream ? fill(N.talk.pastDreamLead, f) : null);

/** 戦いの最初の一合：昨夜の作戦（攻撃×1.05・一度だけ） */
export function planMul(state, atk) {
  if (atk.id !== state.playerId || atk.nightPlan == null) return 1;
  if (atk.nightPlan < state.phaseIndex) { atk.nightPlan = null; return 1; }
  if (state.phaseIndex < (atk.nightPlanFrom ?? 0)) return 1;
  atk.nightPlan = null;
  API?.log(state, 'narr', fill(N.talk.planBattle, atk), `昨夜の作戦：攻撃×${N.planMul}（最初の一合）`, { factions: [atk.id] });
  return N.planMul;
}

/** 夜中の物音の相手と、また出会った（同じエリア）：一言 */
export function meet(state, api) {
  const me = meOf(state); const nf = me?.nightFoe; if (!nf || !me.masterAlive) return;
  const foe = state.factions.find((x) => x.id === nf.fid);
  if (!foe?.alive) { me.nightFoe = null; return; }
  if (foe.location !== me.location || me.activity === '睡眠') return;
  me.nightFoe = null;
  api.log(state, 'narr', fill(nf.mode === 'servant' && me.alive ? N.noise.servantMeet : N.noise.lookMeet, me), '夜中の物音の相手', { factions: [me.id], keep: true });
}

// =============================================================
// 修行の場面（S4-B。docs/S4B_DRAFT.md 第5節）：決断「サーヴァントと修行する」の後に1つ
// =============================================================
const fillV = (t, f, v = {}) => fill(String(t).replace(/\{(1st|phrase)\}/g, (m, k) => v[k] ?? m), f);
const hasSvWish = (sv) => (sv.wishTags || []).length > 0 && !(sv.wishTags || []).every((t) => t === '願いなし');
export function onTrain(state, f) {
  if (f.id !== state.playerId || !f.alive || !f.masterAlive) return;
  queueDecision(state, { kind: 'trainTalk' });
}
registerChoice('trainTalk', {
  build: (state) => {
    const me = meOf(state); if (!me?.alive || !me.masterAlive) return null;
    const more = me.mana >= TR.moreMana && (me.trainBonus || 0) < DR.trainBonusMax;
    return { title: TR.title, text: fill(TR.ask, me), options: [
      ...(more ? [{ key: 'more', label: TR.more.label, desc: TR.more.desc }] : []),
      { key: 'rest', label: TR.rest.label, desc: TR.rest.desc },
      { key: 'why', label: TR.why.label, desc: TR.why.desc }] };
  },
  resolve: (state, d, key, api) => {
    const me = meOf(state); const fx = { factions: [me.id] }; const tk = toneKey(me.servant);
    if (key === 'more') {
      me.mana -= TR.moreMana; me.trainMore = true; // 最高潮の回収：「もう一本」と食い下がった夜
      const b0 = me.trainBonus || 0; me.trainBonus = Math.round(Math.min(DR.trainBonusMax, b0 + DR.trainBonusPer * TR.moreMul) * 100) / 100;
      api.log(state, 'narr', fill(TR.moreDone, me), `もう一本：英霊の攻撃 +${Math.round(b0 * 100)}% → +${Math.round(me.trainBonus * 100)}%（魔力−${TR.moreMana}）`, fx);
      api.bondChange(state, me, 1, '「もう一本！」と食い下がった', api);
    }
    if (key === 'rest') {
      api.log(state, 'narr', fill(TR.restDone, me), '', fx);
      say(state, me, TR.restLine[tk]);
      api.bondChange(state, me, 1, '稽古の後、並んで休んだ', api);
    }
    if (key === 'why') {
      api.log(state, 'narr', fill(TR.whyDone, me), '', fx);
      const masked = me.servant.mask && Object.keys(me.servant.mask).length && !me.voiceFound;
      if (hasSvWish(me.servant) && !masked && me.selfKnown !== false) {
        const w = wishSpeech(me.servant, state.rng);
        say(state, me, w.full || fillV(TR.whyWish, me, { '1st': me.servant.tone.firstPerson, phrase: w.phrase }), '英霊が願いを打ち明けた');
        if (!me.wishKnown) { me.wishKnown = true; api.log(state, 'pref', `《判明》${S(me)}の願い`, '', fx); }
      } else say(state, me, TR.whyLine[tk]);
      me.trainAsked = true; // 伏線：願いの衝突の場面で「あの稽古の夜に聞いた答え」
    }
  },
});
// 願いの衝突の場面に、あの稽古の夜の答えを一言添える
{
  const prev = CHOICE_HOOKS.shapeChoice;
  CHOICE_HOOKS.shapeChoice = (state, built, d, me) => {
    prev?.(state, built, d, me);
    if (d.kind === 'wishConflict' && me?.trainAsked && !me.trainLeadUsed) { me.trainLeadUsed = true; built.text = `${fill(TR.clashLead, me)}${built.text}`; }
  };
}
