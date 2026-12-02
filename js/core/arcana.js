// =============================================================
// arcana.js — 大アルカナの抽選と、対象の決定（実装計画 P3-1）
//   ・抽選はシードだけで決まる（drawArcana）。キャラクターや地図を作る前にも呼べるように、
//     エンジンの乱数とは別に `シード::arcana` の乱数を使う（ほかの展開は変わらない）。
//   ・対象（陣営・場所）は、陣営と地図ができた後に `シード::arcanaTarget` の乱数で決める。
//   ・結果は state.arcana に持つ。プレイヤーには見せない（デバッグ表示と、幕引き・図鑑だけ）。
//   ・engine.js / drama.js は import しない（循環を避ける）。ログは api で受け取る。
// =============================================================
import { RNG } from './rng.js';
import { ARCANA, ARCANA_BY_ID, ARCANA_RULES as R, ARCANA_TALK, ROMAN } from '../data/arcana.js';

const excl = (a, b) => (ARCANA_BY_ID[a]?.excludes || []).includes(b) || (ARCANA_BY_ID[b]?.excludes || []).includes(a);
const isAdd = (id) => ARCANA_BY_ID[id]?.group === 'addFaction';

/** いま選ばれているカードに足してよいか（重複・一緒に出ない組・陣営を足すカードの上限） */
function allowed(id, chosen) {
  if (chosen.includes(id)) return false;
  if (chosen.some((c) => excl(c, id))) return false;
  if (isAdd(id) && chosen.filter(isAdd).length >= R.addFactionMax) return false;
  return true;
}

/**
 * シードからカードを選ぶ。
 * @param {string} seed
 * @param {string[]} force 強制指定するカードのID（検証用）。指定は必ず入り、残りを乱数で埋める
 * @returns {{ ids: string[], forced: string[], wheel: boolean, notes: string[] }}
 */
export function drawArcana(seed, force = []) {
  const rng = new RNG(String(seed)).fork('arcana');
  const notes = [];
  const forced = [...new Set((force || []).filter((id) => ARCANA_BY_ID[id]))];
  const chosen = [];
  for (const id of forced) {
    if (!allowed(id, chosen)) notes.push(`強制指定の「${ARCANA_BY_ID[id].name}」は、ほかの指定と一緒には出ない組み合わせ（指定を優先）`);
    chosen.push(id);
  }
  const fill = (n, skip = []) => {
    for (let i = 0; i < n; i++) {
      const pool = ARCANA.map((c) => c.id).filter((id) => !skip.includes(id) && allowed(id, chosen));
      const id = rng.pick(pool);
      if (!id) break;
      chosen.push(id);
    }
  };
  fill(Math.max(0, R.hand - chosen.length));
  const wheel = chosen.includes('wheel');
  if (wheel) fill(R.wheelExtra, ['wheel']); // 運命の輪：さらに2枚（運命の輪そのものは連鎖しない）
  const ids = chosen.sort((a, b) => ARCANA_BY_ID[a].no - ARCANA_BY_ID[b].no);
  return { ids, forced, wheel, notes };
}

/** 対象に選べるNPCの陣営（主人公・はぐれ・英霊のいない陣営・隠れた陣営を除く） */
function npcCandidates(state) {
  return state.factions.filter((f) => f.id !== state.playerId && f.alive && f.masterAlive && !f.hidden);
}

/**
 * 陣営と地図ができた後に呼ぶ：カードを選び、対象を決めて state.arcana に入れる。
 * @param {object} state
 * @param {string[]} force
 */
export function initArcana(state, force = []) {
  const d = drawArcana(state.seed, force);
  const rng = new RNG(String(state.seed)).fork('arcanaTarget');
  const npcs = npcCandidates(state);
  const usedDistinct = new Set();
  const pickNpc = (pool, distinct) => {
    const list = distinct ? pool.filter((f) => !usedDistinct.has(f.id)) : pool;
    const f = rng.pick(list.length ? list : pool);
    if (f && distinct) usedDistinct.add(f.id);
    return f?.id || null;
  };
  const cards = d.ids.map((id) => {
    const c = ARCANA_BY_ID[id];
    const distinct = R.distinctTargets.includes(id);
    let target = null;
    if (c.target === 'npc') target = pickNpc(npcs, distinct);
    else if (c.target === 'npcClass') {
      const pool = npcs.filter((f) => ['キャスター', 'アーチャー', 'アサシン'].includes(f.servant.class));
      target = pickNpc(pool.length ? pool : npcs, distinct);
    } else if (c.target === 'npc2') {
      const a = rng.pick(npcs); const b = rng.pick(npcs.filter((f) => f !== a));
      target = a && b ? [a.id, b.id] : null;
    } else if (c.target === 'area') {
      const homes = new Set(state.factions.map((f) => f.home));
      const ley = state.map.areas.filter((a) => a.leyline && a.leyline !== '通常');
      const pool = ley.filter((a) => !homes.has(a.id));
      target = rng.pick(pool.length ? pool : ley.length ? ley : state.map.areas)?.id || null;
    } else if (c.target === 'player') target = state.playerId;
    return { id, no: c.no, name: c.name, target, forced: d.forced.includes(id) };
  });
  state.arcana = { cards, forced: d.forced, wheel: d.wheel, notes: d.notes };
  return state.arcana;
}

/** そのカードが、この聖杯戦争に出ているか */
export function hasArcana(state, id) { return !!state.arcana?.cards.some((c) => c.id === id); }
/** そのカードの情報（出ていなければ null） */
export function arcanaCard(state, id) { return state.arcana?.cards.find((c) => c.id === id) || null; }

/** 対象を読める言葉にする（デバッグ表示用） */
export function targetLabel(state, card) {
  const t = card.target; if (t == null) return '';
  const fl = (id) => { const f = state.factions.find((x) => x.id === id); return f ? `${f.servant.class}陣営（${f.master.name}）` : id; };
  if (Array.isArray(t)) return t.map(fl).join('と');
  if (state.map.byId[t]) return state.map.byId[t].name;
  return t === state.playerId ? `主人公の陣営（${fl(t)}）` : fl(t);
}

/** 表示用の見出し（例：「XIII 死神」） */
export const cardTitle = (id) => { const c = ARCANA_BY_ID[id]; return c ? `${ROMAN[c.no]} ${c.name}` : id; };

/**
 * 幕引き：この聖杯戦争のカードを明かす（エンディングの後に一度だけ）。
 * まだ効果の入っていないカード（impl: 'flag'）は、起きていない出来事を語らないように、カードの意味だけを読む。
 */
/** 効果が形にならなかったか（幕引きの文を omenMiss に替える） */
const MISSED = {
  hierophant: (state) => !state.overseer?.hiddenFid, // 監督役が裏で契約できなかった
};

export function arcanaEnding(state, api) {
  const A = state.arcana; if (!A || A.revealed) return;
  A.revealed = true;
  api.log(state, 'narr', ARCANA_TALK.reveal.replace('{n}', A.cards.length), `大アルカナ：${A.cards.map((c) => cardTitle(c.id)).join('・')}`, {});
  for (const c of A.cards) {
    const d = ARCANA_BY_ID[c.id];
    const omen = d.impl === 'flag' ? `${d.key}。` : d.omenMiss && MISSED[c.id]?.(state) ? d.omenMiss : d.omen;
    api.log(state, 'narr', ARCANA_TALK.card.replace('{roman}', ROMAN[d.no]).replace('{name}', d.name).replace('{omen}', omen), `大アルカナ：${d.summary}`, { arcana: c.id });
  }
}
