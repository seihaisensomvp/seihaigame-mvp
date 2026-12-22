// =============================================================
// bridge.js — 語り部：交流の場面のカードと、つなぎのカード（作者 OK 12-16・NARRATOR_DRAFT 第15節 段取り4）
//   交流（主人公が加わるものだけ）の入り・結び・決裂を、シーンカード1枚ずつで語る。
//   つなぎ：前の時間帯の出来事を1つ覚えておき、昼・夕・夜の始まりに、そこから語り始める。
//   カードの選び方は物語専用の乱数（scenes.js）。戦いの乱数は使わない。
// =============================================================
import { pickScene, saidLately } from './scenes.js';
import { speechSay } from './persona.js';
import * as MEET_IN from '../data/scenes/meetIn.js';
import * as MEET_OUT from '../data/scenes/meetOut.js';
import * as MEET_BREAK from '../data/scenes/meetBreak.js';
import * as BRIDGE from '../data/scenes/bridge.js';
import * as MEET_TALK from '../data/scenes/meetTalk.js';
import * as MEET_REPLY from '../data/scenes/meetReply.js';
import * as MEET_WHO from '../data/scenes/meetWho.js';

const S = (f) => `{{S:${f.id}}}`;
const TIER = { 敵視: 'hostile', 警戒: 'wary', 友好: 'friendly', 親交: 'close', 盟約: 'close' };
const RANK = { down: 5, repelled: 5, weFled: 5, draw: 5, pact: 4, exchange: 3, talkFriendly: 2, talkWary: 2, talkHostile: 2 };
const say = (state, api, key, cards, facts, vars, fx) => {
  const card = pickScene(state, key, cards, facts, vars); if (!card) return null;
  api.log(state, 'narr', card.text, '語り部：交流', { ...fx, sit: true, card: card.id });
  return card;
};
const base = (me, o, area) => ({ who: me.master.name, other: o.master.name, servant: S(me), loc: area?.name || '' });

export const tierKey = (tier) => TIER[tier] || 'wary';

/** ① 入り */
export function meetIn(state, api, me, o, area, tier, again, fx, noTalk = false) { // noTalk：掛け合いは出さない（この後、話し合いの段階2が続く）
  const card = say(state, api, 'meetIn', MEET_IN.CARDS, { again, tier: tierKey(tier), personality: me.master.personality || '標準' }, base(me, o, area), fx);
  // 会話：相手の一言 → 主人公の返し（作者 OK 12-17）。返しは初めて会った時だけ（文が初対面の言い方なので）
  if (noTalk) return card;
  const grp = ['friendly', 'close'].includes(tierKey(tier)) ? 'warm' : 'cold';
  say(state, api, 'meetTalk', MEET_TALK.CARDS, { opers: o.master.personality || '標準', grp, again: !!again }, base(me, o, area), fx);
  if (speechSay(state, api, me, 'talk')) return card; // 話し方の一言（尊大・慇懃・無邪気）が、いつもの返しの代わりになる
  if (!again && !saidLately(state, `mreply:${grp}`)) say(state, api, 'meetReply', MEET_REPLY.CARDS, { personality: me.master.personality || '標準', grp }, base(me, o, area), fx);
  return card;
}

/** 相手マスターの人となり（名乗った直後。見た目＋経歴・人となり。作者 OK 12-17） */
export function meetWho(state, api, me, o, area) {
  const m = o.master; const look = String(m.appearance || '').trim().replace(/[。．]+$/, '');
  if (!look) return null;
  const bp = String(m.birthplace || '');
  const facts = {
    amateur: m.origin === '巻き込まれ',
    merc: /傭兵/.test(`${m.role || ''}${m.affiliation || ''}`),
    elder: (m.age || 0) >= 60,
    student: /高校|中学|学校/.test(m.dailyLife || '') && (m.age || 99) <= 22,
    foreign: !!bp && !/^日本|^不明|この街/.test(bp),
    opers: m.personality || '標準',
  };
  return say(state, api, 'meetWho', MEET_WHO.CARDS, facts, { look, servant: S(me) }, { factions: [me.id] });
}

/** 英霊の陣営の並びを「ランサーとキャスター」に。正体の分からない同じクラスが重なる時は「二騎のキャスター」 */
const KANJI = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
export function joinNames(state, me, list) {
  const out = []; const groups = new Map();
  for (const f of list) {
    if (state.intel?.[me.id]?.[f.id]?.revealed) { out.push(S(f)); continue; }
    const k = f.servant.class; if (!groups.has(k)) { groups.set(k, []); out.push({ k }); }
    groups.get(k).push(f);
  }
  return out.map((x) => (typeof x === 'string' ? x : groups.get(x.k).length > 1 ? `${KANJI[groups.get(x.k).length] || ''}騎の${x.k}` : S(groups.get(x.k)[0]))).join('と');
}

/** ② 結び（kind：tension・parley・exchange ／ got・gave：英霊の陣営の配列） */
export function meetOut(state, api, me, o, kind, fx, got = [], gave = []) {
  const v = { ...base(me, o), got: joinNames(state, me, got), gave: joinNames(state, me, gave) };
  return say(state, api, 'meetOut', MEET_OUT.CARDS, { kind, got: got.length > 0, gave: gave.length > 0 }, v, fx);
}

/** ③ 決裂（戦いの前の情景の代わり） */
export function meetBreak(state, api, me, o, kind, fx) {
  return say(state, api, 'meetBreak', MEET_BREAK.CARDS, { kind }, base(me, o), fx);
}

/** つなぎ：出来事を覚える（同じ時間帯の中では、大きいほうを残す） */
export function setBridge(state, event, o, got = []) {
  if (!o) return;
  const b = state._bridge;
  if (b && b.at === state.phaseIndex && (RANK[b.event] || 0) > (RANK[event] || 0)) return;
  state._bridge = { event, id: o.id, at: state.phaseIndex, got: got.map((x) => x.id) };
}

/** つなぎ：昼・夕・夜の始まりに1枚 */
export function bridgeTalk(state, api) {
  const b = state._bridge; state._bridge = null;
  const me = state.factions.find((f) => f.id === state.playerId);
  if (!b || !me || !me.masterAlive || me.retired || state.over) return;
  if ((state.slotIdx || 0) === 0 || b.at !== state.phaseIndex - 1) return;
  const o = state.factions.find((f) => f.id === b.id); if (!o) return;
  const got = b.got.map((id) => state.factions.find((f) => f.id === id)).filter(Boolean);
  const vars = { who: me.master.name, servant: S(me), other: o.master.name, enemy: S(o), got: joinNames(state, me, got) };
  const card = pickScene(state, 'bridge', BRIDGE.CARDS, { event: b.event, personality: me.master.personality || '標準' }, vars);
  if (card) api.log(state, 'narr', card.text, '語り部：つなぎ', { factions: [me.id], sit: true, card: card.id });
}
