// =============================================================
// hermit.js — 大アルカナ「9 隠者」：身を隠した陣営がもう1つ加わる（docs/ARCANA_DRAFT.md 第1節。2026-12-13 作者OK）
//   ・マスターはNPCをいつもの作り方で1人作る。英霊は今回出ていない英霊から（クラスが被らないものを先に）
//   ・初めは隠れている（f.hidden）：戦いにも名前の一覧にも出ず、拠点でじっとしている（engine.js の hidden の扱い）
//   ・姿を現す：①同じ場所を探った陣営が見つける（偵察・気配探り・痕跡調査）②表の陣営が残り3つになった
//   ・前触れ：2日目ごろと、初めての脱落の後に1回ずつ（主人公だけに）
//   engine.js の createGame（hermitPlan）と、時間帯ごとの処理（hermitPhase）から呼ぶ
// =============================================================
import { parseSettings } from './parser.js';
import { randomMasterText } from './npcgen.js';
import { ARCANA_FX, HERMIT_TEXT as T } from '../data/arcana.js';
import { hasArcana } from './arcana.js';

const FX = ARCANA_FX.hermit;
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));

/** createGame で使う：隠者の陣営のマスター（テキストから作る）と英霊を選ぶ。英霊が余っていなければ null */
export function hermitPick(seed, servantsLeft, usedClasses, sCalcById) {
  const pool = servantsLeft.filter((x) => x.class !== 'ルーラー' && sCalcById[x.id]);
  const s = pool.find((x) => !usedClasses.has(x.class)) || pool[0];
  if (!s) return null;
  const r = parseSettings(randomMasterText(`${seed}::hermit`, 90, s.id, { type: '縁召喚' }), 'master');
  const m = r.masters[0];
  if (!m) return null;
  m.id = `hermit_${m.id}`;
  return { m, s };
}

export const isHermit = (f) => !!f?.hermit;
export const hermitOf = (state) => state.factions.find((f) => f.hermit) || null;
const visible = (state) => state.factions.filter((f) => f.alive && !f.hidden);

/** 姿を現す。finder＝見つけた陣営（無ければ自ら現した） */
export function revealHermit(state, api, finder = null) {
  const h = hermitOf(state);
  if (!h || !h.hidden) return false;
  h.hidden = false;
  h.tags = h.tags.filter((t) => t !== '潜伏中').concat('隠者の陣営');
  state.hermitRevealed = { day: state.turn, by: finder?.id || null };
  const area = state.map.byId[h.location];
  const v = { loc: area?.name || '街の外れ', cls: h.servant.class };
  if (finder && finder.id === state.playerId) api.log(state, 'narr', fill(T.foundByPlayer, v), `隠者：隠れていた陣営を見つけた（陣営${h.id}・${h.servant.class}）`, { factions: [finder.id, h.id], area: area?.id });
  else api.log(state, 'narr', fill(T.revealed, v), `隠者：隠れていた陣営が姿を現した（陣営${h.id}・${h.servant.class}${finder ? `・見つけたのは陣営${finder.id}` : ''}）`, { factions: [h.id], area: area?.id });
  return true;
}

/** 時間帯ごと：前触れ・見つかるか・残り3つで姿を現す */
export function hermitPhase(state, api) {
  if (!hasArcana(state, 'hermit')) return;
  const h = hermitOf(state);
  if (!h || !h.hidden) return;
  if (!h.alive) { h.hidden = false; return; }
  state.hermitOmen ||= {};
  const me = state.factions.find((f) => f.id === state.playerId);
  const meOk = me && me.masterAlive;
  if (meOk && !state.hermitOmen[1] && state.turn >= FX.omenDay) { state.hermitOmen[1] = true; (state.chatClues ||= {}).clueHermit = state.turn; api.log(state, 'narr', T.omen1, '隠者の前触れ①', { factions: [me.id] }); }
  else if (meOk && !state.hermitOmen[2] && state.hermitOmen[1] && state.factions.some((f) => !f.hidden && !f.alive && f.servant.class !== '未契約')) { state.hermitOmen[2] = true; (state.chatClues ||= {}).clueHermit = state.turn; api.log(state, 'narr', T.omen2, '隠者の前触れ②', { factions: [me.id] }); }
  // 同じ場所を探った陣営が見つける
  for (const f of state.factions) {
    if (f === h || !f.alive || !f.masterAlive || f.hidden || f.location !== h.location) continue;
    if (!FX.findPolicies.includes(f.policy)) continue;
    if (!state.rng.chance(FX.findChance)) continue;
    revealHermit(state, api, f);
    return;
  }
  if (visible(state).length <= FX.revealAlive) revealHermit(state, api, null);
}
