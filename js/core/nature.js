// =============================================================
// nature.js — 追い詰められた時の本性（作者 OK 12-17。文は js/data/scenes/nature.js）
//   主人公だけ。時間帯の終わりに確かめて、3つの場面（深手・英霊を失った・最後の令呪）を、それぞれ1度まで出す。
//   1つの時間帯に出すのは1つだけ（英霊を失った → 深手 → 最後の令呪 の順）。物語専用の乱数だけを使う。
// =============================================================
import { pickScene } from './scenes.js';
import { coreOf, core2Of } from './masterSheet.js';
import * as NA from '../data/scenes/nature.js';

const S = (f) => `{{S:${f.id}}}`;
export const NATURE = { hurt: 0.3 };

export function natureSlot(state, api) {
  const f = state.factions.find((x) => x.id === state.playerId);
  if (!f || !f.masterAlive || f.retired || state.over) return;
  const done = (state._nature ||= {});
  const prev = done.sealPrev ?? f.seals; done.sealPrev = f.seals;
  const trig = !done.lost && !f.alive ? 'lost'
    : !done.hurt && f.mMaxHp && f.mHp / f.mMaxHp <= NATURE.hurt ? 'hurt'
      : !done.seal && f.seals === 1 && prev > 1 ? 'seal' : null;
  if (!trig) return;
  done[trig] = true;
  const c2 = core2Of(f.master); // 本性の二段目：最後の場面（英霊を失った・最後の令呪）で、本番の文があれば隠れた本性で語る
  const core = c2 && (trig === 'lost' || trig === 'seal') && NA.CARDS.some((c) => c.conditions.core === c2 && c.conditions.trigger === trig) ? c2 : coreOf(f.master);
  const card = pickScene(state, 'nature', NA.CARDS, { trigger: trig, core }, { who: f.master.name, servant: S(f) });
  if (card) api.log(state, 'narr', card.text, `本性：${core}（${{ lost: '英霊を失った', hurt: '深手', seal: '最後の令呪' }[trig]}）`, { factions: [f.id], important: true, keep: true, card: card.id });
}
