// =============================================================
// situation.js — 語り部 段階2：時間帯の始まりの状況説明（docs/NARRATOR_DRAFT.md・作者 OK 12-15）
//   ゲームマスターの語り口で「今、揃っている状況」と「主人公が何を分かっていて、何が分からないか」を語る。
//   段取り3（作者 OK 12-16）からシーンカード方式：その時いちばん大きな変化を1つ選び、カード1枚で語る（js/data/scenes/situation.js）。
//   噂（主人公が加わっていない、よその陣営どうしの戦い）は別の1枚（js/data/scenes/rumor.js）。
//   下の SITUATION は、掴んでいることの句（where・home）にだけ使う。
//   朝は必ず。昼・夕・夜は、前の説明から何か変わった時だけ。乱数は使わない（戦いの道筋を変えない）
// =============================================================
import { visibleEnemies } from './decisions.js';
import { tracked } from './drama.js';
import { SLOTS, PPD } from '../data/rules.js';
import { pickScene, pickUnused, soloName } from './scenes.js';
import * as SIT_CARDS from '../data/scenes/situation.js';
import * as RUMOR_CARDS from '../data/scenes/rumor.js';

const S = (f) => `{{S:${f.id}}}`;
const KAN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const kan = (n) => (n <= 10 ? KAN[n] : String(n));
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m));

export const SITUATION = {
  where: '{B}の陣営が{loc}にいること。',
  home: '{B}の拠点が{loc}にあること。',
};

/** 状況確認の材料：カードの facts・vars、噂、変わったかどうかを見る印 */
export function situationFacts(state, me) {
  const st = (state._sit ||= { seen: {}, last: -1, sig: '' });
  const foes = visibleEnemies(state, me);
  const here = me.location; const nb = state.map.byId[here]?.neighbors || [];
  const known = []; // { o, t（句）, home }
  for (const o of foes) if (tracked(state, me.id, o.id)) known.push({ o, t: fill(SITUATION.where, { B: S(o), loc: state.map.byId[o.location]?.name || '' }).replace(/。$/, '') });
  for (const o of foes) if (!known.some((x) => x.o === o) && state.disclosed?.[me.id]?.[o.id] && o.home && o.location === o.home) known.push({ o, t: fill(SITUATION.home, { B: S(o), loc: state.map.byId[o.home]?.name || '' }).replace(/。$/, '') });
  const ids = known.map((x) => x.o.id);
  const prev = st.known || [];
  const lostW = foes.length - known.length;
  // 近さは、新しく近づいた時だけ語る（同じ近さが続く間は、繰り返さない）
  const pr = st.prox || {}; const prox = {};
  for (const x of known) if (x.o.location === here) prox[x.o.id] = 'near'; else if (nb.includes(x.o.location)) prox[x.o.id] = 'next';
  const near = known.find((x) => prox[x.o.id] === 'near' && pr[x.o.id] !== 'near');
  const next = known.find((x) => prox[x.o.id] === 'next' && !pr[x.o.id]);
  const fresh = known.find((x) => !prev.includes(x.o.id));
  const lostF = prev.map((id) => foes.find((o) => o.id === id)).find((o) => o && !ids.includes(o.id));
  let focus; let f = null;
  if (near) { focus = 'near'; f = near.o; }
  else if (next) { focus = 'next'; f = next.o; }
  else if (fresh) { focus = 'found'; f = fresh.o; }
  else if (lostF) { focus = 'lost'; f = lostF; }
  else if (!known.length) focus = 'none';
  else if (!lostW) focus = 'all';
  else focus = 'known';
  const facts = { focus, lostW: lostW === 1 ? 'one' : lostW ? 'many' : 'zero', personality: me.master.personality || '標準', hurt: !!(me.alive && me.sMaxHp && me.sHp / me.sMaxHp < 0.5), again: !!st.allSaid };
  const vars = { who: me.master.name, servant: S(me), enemy: f ? S(f) : '', loc: f ? (state.map.byId[f.location]?.name || '') : '', known: known.slice(0, 2).map((x) => x.t).join('と、'), n: kan(lostW) };
  // 噂：前の説明の後に、主人公が加わっていない戦いがあった場所
  const rum = [];
  for (const a of state.map.areas) {
    const L = a.lastFight; if (!L || L.at <= st.last || L.at >= state.phaseIndex || L.ids.includes(me.id)) continue;
    rum.push({ k: `r${a.id}${L.at}`, loc: a.name, kind: L.np ? 'np' : SLOTS[L.at % PPD]?.key === '夜' ? 'night' : 'plain' });
  }
  const rumor = rum.length ? { facts: { kind: rum.find((x) => x.kind === 'np') ? 'np' : rum.every((x) => x.kind === 'night') ? 'night' : 'plain' }, vars: { who: me.master.name, rloc: rum.slice(0, 2).map((x) => x.loc).join('と') } } : null;
  const sig = [focus, f?.id || '', ...ids.sort(), `W${lostW}`].join(',');
  return { facts, vars, rumor, sig, ids, prox };
}

/** 時間帯の始まり（見出しの後）に語る */
export function situationTalk(state, api) {
  const me = state.factions.find((f) => f.id === state.playerId);
  if (!me || !me.masterAlive || me.retired || state.over) return;
  const st = (state._sit ||= { seen: {}, last: -1, sig: '' });
  const { facts, vars, rumor, sig, ids, prox } = situationFacts(state, me);
  const morning = (state.slotIdx || 0) === 0;
  const changed = sig !== st.sig;
  st.sig = sig; st.known = ids; st.prox = prox; st.last = state.phaseIndex - 1; // 噂は、この説明までの分を語り終えた
  if (morning || changed) {
    const card = pickScene(state, 'situation', SIT_CARDS.CARDS, facts, vars);
    if (card) api.log(state, 'narr', soloName(card.text, me), '語り部：状況説明', { factions: [me.id], sit: true, card: card.id });
    if (card?.id === 'sit_all') st.allSaid = true;
  }
  if (rumor) {
    const card = pickUnused(state, 'rumor', RUMOR_CARDS.CARDS, RUMOR_CARDS.TIRED, { kind: rumor.facts.kind === 'np' || rumor.facts.kind === 'night' ? rumor.facts.kind : 'plain' }, rumor.vars);
    if (card) api.log(state, 'narr', soloName(card.text, me), '語り部：状況説明', { factions: [me.id], sit: true, card: card.id });
  }
}
