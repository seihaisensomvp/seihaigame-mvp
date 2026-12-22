// =============================================================
// svScene.js — 英霊シーンカード（作者 OK 12-16・NARRATOR_DRAFT 第16節 英霊の描写 段階2）
//   状況×英霊の設定（好きな地形・好きな天気・好物・時代・宗教）がそろった時、時間帯の始まりに短い場面を1枚。
//   1日に1枚まで・同じカードは1回の聖杯戦争で1度だけ・主人公の英霊だけ（英霊が主人公のそばにいる時）。
//   出すかどうか・どれを出すかは物語専用の乱数（戦いの乱数は使わない）。
// =============================================================
import { RNG } from './rng.js';
import { pickScene } from './scenes.js';
import * as SV_SCENE from '../data/scenes/svScene.js';

const S = (f) => `{{S:${f.id}}}`;
const ERAS = ['飛鳥', '奈良', '平安', '源平', '鎌倉', '室町', '戦国', '安土桃山', '江戸', '三国', '明', '古代'];
const TERRAIN = { 山: 'mountain', 森: 'forest', 水辺: 'water', 港湾: 'water', 海: 'water', 市街地: 'town', 路地: 'town', 街: 'town', 高所: 'high', 神社: 'shrine', 寺社: 'shrine', 開けた場所: 'open', 地下: 'under' };
const ALIAS = { 山: ['高所', '森'], 海: ['水辺', '港湾'], 街: ['市街地', '路地'], 寺社: ['神社', '霊園'] };
const FOOD = /酒|菓子|料理|果物|茶|団子|飯|湧き水|白湯|焼き|山菜|きのこ|甘い物|煙管|葡萄|蜂蜜|肉|魚|パン|チーズ|果実|甘味|饅頭|餅/;
const SHRINE_FAITH = /仏教|神道|修験道|陰陽道|道教/; const CHURCH_FAITH = /キリスト|カトリック|正教|プロテスタント/;
const CHANCE = 0.45; // 時間帯ごとに出る見込み（1日に1枚まで）

/** 英霊の時代（「平安」「三国」「古代ローマ」など）。分からなければ空 */
export function eraName(s) {
  const t = (s.originTags || []).find((x) => ERAS.includes(x)); if (t) return t;
  const p = String(s.origin || '').split('・').map((x) => x.replace(/[？?]/g, '').trim()).filter((x) => /時代|世紀|古代|王国|王朝|帝国/.test(x));
  return p[0] ? p[0].replace(/時代$/, '') : '';
}
const modernEra = (s) => /2[0-9]世紀|現代|近代|昭和|平成|令和|大正/.test(String(s.origin || '') + (s.originTags || []).join(''));

/** 今そろっている候補（facts の配列） */
function candidates(state, me, area) {
  const s = me.servant; const out = [];
  for (const t of s.favTerrain || []) {
    let g = TERRAIN[t]; if (!g || !(ALIAS[t] || [t]).some((x) => area.tags.includes(x))) continue;
    if (g === 'mountain' && !(area.geo || []).includes('山地')) g = area.tags.includes('高所') ? 'high' : area.tags.includes('森') ? 'forest' : null; // 稜線が見えるのは山地だけ（屋敷の「高所」に稜線はない）
    if (g) { out.push({ kind: 'terrain', terrain: g }); break; }
  }
  const wx = state._wx?.key ?? state.map?.stage?.climate;
  if (wx && (s.favWeather || []).includes(wx) && (wx !== '月夜' || state.phase === 'night')) out.push({ kind: 'weather', weather: wx });
  const foods = (s.favorites || []).filter((x) => FOOD.test(x));
  const shops = area.tags.includes('市街地') && !/邸|屋敷|館|学校|高校|学園|病院|教会/.test(area.name) && !state.factions.some((f) => f.home === area.id); // 店のある街なか（拠点の屋敷などは除く）
  if (foods.length && shops) { const known = foods.filter((x) => me.know?.fav?.includes(x)); out.push({ kind: 'fav', favKnown: known.length > 0, _fav: (known.length ? known : foods)[0] }); }
  if (state.turn <= 3 && eraName(s) && !modernEra(s) && (area.tags.includes('市街地') || area.tags.includes('路地'))) out.push({ kind: 'modern' });
  const faith = String(s.religion || '');
  if (SHRINE_FAITH.test(faith) && area.tags.includes('神社')) out.push({ kind: 'pray', pray: 'shrine' });
  if (CHURCH_FAITH.test(faith) && /教会|聖堂/.test(area.name)) out.push({ kind: 'pray', pray: 'church' });
  return out.map((x) => ({ ...x, stage: 'japan' }));
}

/** 時間帯の始まりに1枚（出す時だけ） */
export function svSceneTalk(state, api) {
  const me = state.factions.find((f) => f.id === state.playerId);
  if (!me || !me.alive || !me.masterAlive || me.retired || state.over || me.split) return;
  const st = (state._svScene ||= { day: 0, used: [] });
  if (st.day === state.turn) return;
  const area = state.map.byId[me.location]; if (!area) return;
  const rng = new RNG(`svs::${state.seed}::${state.phaseIndex}`);
  if (!rng.chance(CHANCE)) return;
  const cands = rng.shuffle(candidates(state, me, area));
  for (const facts of cands) {
    const cards = SV_SCENE.CARDS.filter((c) => !st.used.includes(c.id) && c.id.startsWith(`svs_${facts.kind}`));
    if (!cards.length) continue;
    const vars = { who: me.master.name, servant: S(me), loc: area.name, fav: facts._fav || '', era: eraName(me.servant) };
    const card = pickScene(state, 'svScene', cards, facts, vars);
    if (!card || !card.id.startsWith(`svs_${facts.kind}`)) continue;
    st.day = state.turn; st.used.push(card.id);
    api.log(state, 'narr', card.text, '英霊の描写：英霊シーン', { factions: [me.id], card: card.id });
    return;
  }
}
