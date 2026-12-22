// =============================================================
// detour.js — 日常の寄り道（作者 OK 12-17。文は js/data/scenes/detour.js）
//   静かな昼・夕・夜に、主人公と英霊が一緒にいる時、1日に1回くらい、英霊が現代の街で何かをする小さな場面を出す。
//   物語専用の乱数だけを使う（戦いのサイコロ・絆などのゲームの数値は動かさない）。
// =============================================================
import { RNG } from './rng.js';
import { pickScene, matches } from './scenes.js';
import { inferToneTags, isBerserkServant } from './dialogue.js';
import * as DT from '../data/scenes/detour.js';

const S = (f) => `{{S:${f.id}}}`;
const PLACE = { 市街地: ['コンビニ', '商店街', '駅', '図書館', 'ゲームセンター', 'ファミレス'], 開けた場所: ['公園'], 路地: ['銭湯', 'コンビニ'], 水辺: ['川べり'], 神社: ['境内'], 港湾: ['港'] };
const TONES = ['狂気', '武骨', '尊大', '軽薄', '丁寧'];
export const DETOUR = { chance: 0.45, slots: ['昼', '夕', '夜'] };

export function detourSlot(state, SL, api) {
  const f = state.factions.find((x) => x.id === state.playerId);
  if (!f?.alive || !f.masterAlive || f.split || f.retired || state.over || state.pendingDecision) return;
  if (!DETOUR.slots.includes(SL.key) || f.activity === '睡眠' || f.lastBattleAt === state.phaseIndex) return;
  if (state._detourDay === state.turn) return; // 1日に1回まで
  if (state.log.slice(state._slotLog ?? state.log.length).some((e) => e.kind === 'interlude' && /ひととき/.test(e.text || ''))) return; // 心温まる幕間が出た時間帯は出さない
  const rng = new RNG(`detour::${state.seed ?? ''}::${state.phaseIndex ?? 0}`);
  if (rng.float() >= DETOUR.chance) return;
  const area = state.map.byId[f.location];
  const mute = isBerserkServant(f.servant);
  const tags = inferToneTags(f.servant);
  const tone = mute ? '狂気' : TONES.find((t) => tags.includes(t)) || '他';
  const used = (state._detourUsed ||= []);
  const cards = DT.CARDS.filter((c) => !(mute && c.talk) && !used.includes(c.id)); // 同じ寄り道は、1回の聖杯戦争で1度まで
  const places = [...new Set([...(area?.tags || []).flatMap((t) => PLACE[t] || []), 'コンビニ', '自販機'])]
    .filter((p) => cards.some((c) => (c.priority ?? 0) > 0 && matches(c, { place: p, tone, slot: SL.key })));
  const place = places.length ? places[Math.floor(rng.float() * places.length)] : '商店街';
  if (!places.length && !cards.some((c) => !Object.keys(c.conditions || {}).length)) return; // 使える寄り道が残っていない
  const card = pickScene(state, 'detour', cards, { place, tone, slot: SL.key }, { servant: S(f), who: f.master.name });
  if (!card) return;
  state._detourDay = state.turn; used.push(card.id);
  api.log(state, 'interlude', '幕間 ―― 寄り道', `日常の寄り道：${place}`, { factions: [f.id], keep: true });
  api.log(state, 'talk', card.text, '日常の寄り道', { factions: [f.id], keep: true, card: card.id });
}
