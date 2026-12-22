// =============================================================
// chat.js — フキダシボタン：サーヴァントへの相談（状況に応じた助言）・日常会話・独り言
//   ゲームの進行用の乱数（state.rng）は使わず、会話専用の乱数を使う
//   （ボタンを何回押しても乱数はずれない。変わるのは、その日最初の会話でもらえる絆+1だけ）
//   1日に話してくれる回数には上限があり、超えるとツッコミが入る
// =============================================================
import { ADVICE, CHATS, CHAT_TOPICS, MUTTER, TOO_MUCH, RAPID, BERSERK_CHAT, CALL, CHAT_RULES } from '../data/chat.js';
import { RNG } from './rng.js';
import { inferToneTags, pickTemplate, render, secondOf } from './dialogue.js';
import { bondTier, frelGet } from './bond.js';
import { LEYLINE } from '../data/rules.js';
import { fatiguePenalty, fatigueOf } from './life.js';
import { discipleNeed, tracked } from './drama.js';
import { decisionStatus } from './decisions.js';

const me = (s) => s.factions.find((f) => f.id === s.playerId);
const S = (f) => `{{S:${f.id}}}`;

function vars(state, f, rng, more = {}) {
  const tones = inferToneTags(f.servant);
  const call = CALL[tones.find((t) => CALL[t] !== undefined)] ?? CALL.default;
  const fav = f.know?.fav?.[0] || f.servant.hobbies?.[0] || '好きなもの';
  return { A: S(f), Am: f.master.name, '1st': f.servant.tone.firstPerson, '2nd': secondOf(f.servant, rng), end: rng.pick(f.servant.tone.endings), call, fav, ...more };
}

/** いまの状況から、助言の候補を優先度順に（[key, 差し込み]） */
function adviceKeys(state, f) {
  const out = []; const area = state.map.byId[f.location];
  const foes = state.factions.filter((o) => o !== f && o.alive && !o.hidden);
  // 噂・前触れの読み解き（作者OK 12-15）：出てから2日のあいだ、新しいものから先に
  const clues = Object.entries(state.chatClues || {}).filter(([, d]) => state.turn - d <= 2).sort((x, y) => y[1] - x[1]);
  for (const [k] of clues) {
    if (!ADVICE[k]) continue;
    if (k === 'clueName') { const t = foes.find((o) => o.id === state.clueNameFoe && !state.intel[f.id]?.[o.id]?.revealed); if (t) out.push([k, { foe: S(t) }]); continue; }
    if (k === 'clueVessel' && state.vessel?.saved) continue;
    out.push([k]);
  }
  if (f.masterAlive && f.mHp / f.mMaxHp < 0.5) out.push(['masterHurt']);
  if (f.alive && f.sHp / f.sMaxHp < 0.4) out.push(['lowHp']);
  if (fatigueOf(f) >= 60 || fatiguePenalty(f).label) out.push(['sleep']);
  const b = state.overseer?.bounty;
  if (b?.target === f.id) out.push(['bounty']);
  if (f.svManaMax && (f.svMana / f.svManaMax < 0.3 || f.mana / f.manaMax < 0.25)) out.push(['lowMana']);
  const near = foes.filter((o) => o.location === f.location || area.neighbors.includes(o.location) || tracked(state, f.id, o.id));
  if (near.length) {
    const o = near.sort((x, y) => y.sc.power.value - x.sc.power.value)[0];
    out.push([o.sc.power.value > f.sc.power.value * 1.2 && f.alive ? 'foeNearWeak' : 'foeNear', { foe: S(o) }]);
  }
  if (b && b.target !== f.id) { const t = foes.find((o) => o.id === b.target); if (t) out.push(['bountyOther', { foe: S(t) }]); }
  const rev = foes.find((o) => state.intel[f.id]?.[o.id]?.revealed);
  if (rev) out.push(['revealed', { foe: S(rev) }]);
  const entrusted = f.npEntrusted === f.servant.id;
  if (f.alive && entrusted && !((f.npOrder ?? -1) >= state.phaseIndex)) out.push(['np']);
  else if (f.alive && !entrusted && f.selfKnown === false && f.servant.noblePhantasms?.length) out.push(['npNotYet']);
  if (f.alive && f.discipleOf !== f.servant.id && discipleNeed(state, f).v >= 0.2) out.push(['disciple']);
  const ley = [area, ...area.neighbors.map((id) => state.map.byId[id])].find((a) => LEYLINE[a.leyline].grade > 0 && !a.owner);
  if (ley) out.push(['leyline', { loc: ley.name }]);
  const unknown = foes.filter((o) => !state.intel[f.id]?.[o.id]?.revealed).length;
  if (unknown >= Math.max(2, foes.length / 2)) out.push(['unknown']);
  if (foes.length <= 2) out.push(['late']);
  if (decisionStatus(state).some((d) => d.available && !d.unlocked)) out.push(['decision']);
  out.push(['calm']);
  return out;
}

/** 相談で読み解ける噂・前触れがあるか（フキダシを強調する。作者の要望 12-15） */
export function hasClue(state) {
  const f = me(state); if (!f?.alive || !f.masterAlive) return false;
  return adviceKeys(state, f).some(([k]) => k.startsWith('clue'));
}

/**
 * サーヴァントに話しかける。mode：'advice'（相談）／'chat'（日常会話）／'mutter'（様子を見る＝独り言）
 * opt.rapid：短い間隔で押した。戻り値：書いたログの件数
 */
export function servantTalk(state, mode, opt, api) {
  const f = me(state);
  if (!f?.alive || !f.masterAlive) {
    api.log(state, 'narr', f?.alive ? '今は話しかけられる状況ではない。' : 'そばには、もう誰もいない。', '', { factions: [state.playerId], chat: true });
    return 1;
  }
  state.chatRng ||= new RNG(`${state.seed}::chat`);
  const rng = state.chatRng;
  const day = state.turn;
  const C = state.chat && state.chat.day === day ? state.chat : (state.chat = { day, count: 0, tooMuch: 0, used: [] });
  const tones = inferToneTags(f.servant);
  const berserk = tones.includes('狂気');
  const put = (list, ctx = {}, more = {}, detail = '') => {
    const tp = pickTemplate(rng, list, { tone: tones, bond: bondTier(f.bond), climate: state.map.stage?.climate, ...ctx });
    if (!tp) return;
    const text = render(tp.t, vars(state, f, rng, more));
    api.log(state, text.startsWith('「') ? 'speech' : 'narr', text.startsWith('「') ? `${S(f)}：${text}` : text, detail, { factions: [f.id], chat: true });
  };
  if (opt?.rapid) { put(berserk ? BERSERK_CHAT : RAPID, {}, {}, '押しすぎ'); return 1; }
  if (C.count >= CHAT_RULES.perDay) {
    const i = Math.min(TOO_MUCH.length - 1, C.tooMuch++);
    put(berserk ? [TOO_MUCH[Math.max(3, i)]] : [TOO_MUCH[i]], {}, {}, `今日はもう話してくれない（1日${CHAT_RULES.perDay}回まで）`);
    return 1;
  }
  C.count++;
  if (C.count === 1) api.bondChange(state, f, CHAT_RULES.bondFirst, '話しかけてくれた', api);
  const left = CHAT_RULES.perDay - C.count;
  const detail = `今日あと${left}回`;
  if (mode === 'advice') {
    const keys = adviceKeys(state, f);
    const pick = keys.find(([k]) => !C.used.includes(k)) || keys[keys.length - 1];
    C.used.push(pick[0]);
    if (pick[0].startsWith('clue')) state.chatClues[pick[0]] = -99; // 読み解いた噂は、もう言わない
    if (berserk) {
      const hintText = { sleep: '――休め、と言いたいらしい。', lowHp: '――退け、と言いたいらしい。', foeNear: '――その方角に敵がいる。', foeNearWeak: '――その方角に、強い何かがいる。', lowMana: '――腹が減った、と言いたいらしい。' }[pick[0]] || '';
      put(ADVICE.berserk, {}, { ...(pick[1] || {}), hint: hintText }, `相談：${pick[0]} ／ ${detail}`);
    } else put(ADVICE[pick[0]], {}, pick[1] || {}, `相談：${pick[0]} ／ ${detail}`);
  } else if (mode === 'chat') {
    if (berserk) { put(BERSERK_CHAT, {}, {}, detail); return 1; }
    const topics = CHAT_TOPICS.filter((t) => !C.used.includes(`topic:${t}`));
    const topic = rng.pick(topics.length ? topics : CHAT_TOPICS);
    C.used.push(`topic:${topic}`);
    put(CHATS.filter((x) => x.when?.topic === topic), { topic }, {}, `日常会話：${topic} ／ ${detail}`);
  } else {
    put(berserk ? BERSERK_CHAT : MUTTER, {}, {}, `独り言 ／ ${detail}`);
  }
  void frelGet;
  return 1;
}
