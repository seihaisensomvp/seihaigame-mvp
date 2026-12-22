// =============================================================
// sniper.js — 狙撃（決断「狙撃する」と、見張り中の横槍）
//   ・結果は本文にはっきり書く（効き具合・霊基の変化）
//   ・狙撃された陣営は怒る：狙撃手に執着し（因縁）、1日のあいだ居場所を追い、出会えば「あの矢の主か」
//   ・同じ場所から続けて撃つと読まれる：威力が落ち、外れやすくなる
//   ・拠点から撃つと、拠点の位置を悟られる。撃った場所は騒がしくなる（騒乱度）
//   ・高所から見張っている時：近く（3区画）の戦いを目撃する。構えが「強い側を削る／弱った側を仕留める」なら、
//     その戦いの1ラウンド目の終わりに横槍の一矢を放つ（戦いの中なので、倒しきることもある）
// =============================================================
import { DECISION_RULES as DR } from '../data/rules.js';
import { PPD } from '../data/rules.js';
import { classMod } from './classes.js';
import { frelAdd, pactOf } from './bond.js';
import { addFix, track } from './drama.js';
import { shortestPath } from './mapgen.js';
import { arrowMul, arrowCostMul, SK155 } from './skillFx.js';

const S = (f) => `{{S:${f.id}}}`;
export const SNIPE = {
  readStep: 0.2, readMin: 0.4,   // 同じ場所から続けて撃つと、威力が1発ごとに−20%（最低40%）
  missStep: 0.15, missMax: 0.5,  // 外れやすさ：2発目から+15%ずつ（最大50%）
  sameSpotSlots: PPD * 2,        // 「同じ場所から続けて」とみなす間隔（2日）
  fix: 25, fixHeavy: 15,         // 狙撃された側の執着（深手なら上乗せ）
  battleMul: 1.2,                // 戦いの最中の横槍（相手は隙だらけ）
  watchRange: 3,
};
const dist = (s, a, b) => { const p = shortestPath(s.map, a, b); return p ? p.length - 1 : 99; };
const r1 = (n) => Math.round(n);

/** 狙撃の本体。opt.inBattle：戦いの最中（霊基0まで削れる）。戻り値 { dmg, missed } */
export function snipeAt(s, f, t, api, opt = {}) {
  const area = s.map.byId[t.location]; const spot = f.location;
  // 同じ場所から続けて撃つと、読まれる
  const prev = f.snipeSpot;
  const n = opt.np ? 1 : prev && prev.area === spot && s.phaseIndex - prev.at <= SNIPE.sameSpotSlots ? prev.n + 1 : 1; // 宝具の狙撃は必中：読まれない
  if (!opt.np) f.snipeSpot = { area: spot, n, at: s.phaseIndex };
  const read = Math.max(SNIPE.readMin, 1 - SNIPE.readStep * (n - 1));
  const miss = Math.min(SNIPE.missMax, SNIPE.missStep * (n - 1));
  const cost = Math.round((opt.np ? f.sc.mana.costs.np : f.sc.mana.costs.attack * arrowCostMul(f)) * 100) / 100; api.spendMana(s, f, cost); // 八幡の加護：魔力で矢を作る（155節）
  const before = r1(t.sHp);
  const fx = { factions: [f.id, t.id] };
  let dmg = 0; let missed = false;
  if (s.rng.chance(miss)) {
    missed = true;
    api.log(s, 'narr', `矢は読まれていた。${S(t)}は寸前で身をかわした。――同じ場所から撃ちすぎたのだ。`, `狙撃が外れた（同じ場所から${n}発目：外れやすさ${Math.round(miss * 100)}%）`, fx);
  } else {
    dmg = Math.max(3, Math.round(f.sc.combat.atk * 1.6 * DR.snipeDmg * classMod(f, 'snipe') * (1 + area.visibility * 0.05) * s.rng.range(0.85, 1.15) * read * (opt.mul || 1) * arrowMul(f, 'snipe') * (opt.np ? SK155.npSnipeMul : 1) - t.sc.combat.def * 0.3 * classMod(t, 'snipeDef')) * (t.servant?.class === 'グラップラー' ? 1.15 : 1)); // グラップラー：間合い（ARCANA_DRAFT 6-6）
    t.sHp = opt.inBattle ? Math.max(0, t.sHp - dmg) : Math.max(1, t.sHp - dmg);
    const r = dmg / t.sMaxHp;
    const how = t.sHp <= 0 ? '致命の一矢だった' : r >= 0.3 ? '深手を負わせた' : r >= 0.15 ? '確かな手応えがあった' : 'かすめただけだった';
    api.log(s, 'narr', opt.np ? `矢は、${area.name}の${S(t)}を正確に射抜いた。――${how}。（霊基 ${before}→${r1(t.sHp)}、−${dmg}）` : `矢は${area.name}の${S(t)}を捉えた。――${how}。（霊基 ${before}→${r1(t.sHp)}、−${dmg}）`, `狙撃の結果${n > 1 ? `（同じ場所から${n}発目：威力×${Math.round(read * 100) / 100}）` : ''}／ 魔力−${cost}`, fx);
  }
  // 狙撃された側の反応：怒り・追跡・執着
  api.intelEvent(s, t, f, opt.np ? 'np' : 'sense', { amount: opt.np ? SK155.npIntel : 0.8 }); // 宝具の狙撃：宝具を見られる（真名の手がかり）
  frelAdd(s, f, t, -6);
  track(s, t, f, PPD);
  addFix(s, t, f, 'servant', SNIPE.fix + (dmg / t.sMaxHp >= 0.15 ? SNIPE.fixHeavy : 0), '狙撃された', api);
  (s.snipedBy ||= {})[t.id] = f.id;
  const notes = [`${t.master?.name || '相手'}の陣営は怒り、1日のあいだこちらの居場所を追う`];
  if (spot === f.home && f.masterAlive) { s.disclosed[t.id] ||= {}; if (!s.disclosed[t.id][f.id]) { s.disclosed[t.id][f.id] = true; notes.push('拠点の位置を悟られた'); } }
  const here = s.map.byId[spot]; here.disturbance = Math.min(5, Math.round(((here.disturbance || 0) + 0.5) * 10) / 10);
  if (f.id === s.playerId) api.log(s, 'system', `狙撃の代償：${notes.join('・')}。撃った場所が少し騒がしくなった`, '', { factions: [f.id] });
  return { dmg, missed };
}

/** 見張り中：近くの戦いを目撃し、構えによっては横槍の一矢（一騎打ちの1ラウンド目の終わり） */
export function battleWatch(s, area, parts, api, { canSnipe = false } = {}) {
  const me = s.factions.find((f) => f.id === s.playerId);
  if (!me?.alive || !me.masterAlive || parts.includes(me) || me.split) return;
  if (!((me.watchUntil ?? -1) >= s.phaseIndex)) return;
  if (dist(s, me.location, area.id) > SNIPE.watchRange) return;
  const key = `${s.phaseIndex}:${area.id}`;
  if (s._witnessed !== key) {
    s._witnessed = key;
    api.log(s, 'narr', `${S(me)}の目が、${area.name}での戦いを捉えた。――${parts.map((x) => S(x)).join('と')}が刃を交えている。`, '見張り：近くの戦いを目撃した（手がかりを得る）', { factions: [me.id] });
    for (const x of parts) api.intelEvent(s, me, x, 'contact', { amount: 0.6 });
  }
  const stance = me.watchStance;
  if (!canSnipe || !['strong', 'weak'].includes(stance) || me.snipeBattleAt === s.phaseIndex) return;
  if (me.sHp < me.sMaxHp * 0.3) return;
  const foes = parts.filter((x) => x.alive && x.sHp > 0 && !['同盟', '共闘'].includes(pactOf(s, me, x)?.type));
  if (!foes.length) return;
  const t = stance === 'strong' ? [...foes].sort((a, b) => b.sc.power.value - a.sc.power.value)[0] : [...foes].sort((a, b) => a.sHp / a.sMaxHp - b.sHp / b.sMaxHp)[0];
  me.snipeBattleAt = s.phaseIndex;
  api.log(s, 'climax', `その時、${area.name}の外から一矢が飛来した。――${S(me)}の横槍だ。`, `見張りの構え：${stance === 'strong' ? '強い側を削る' : '弱った側を仕留める'}`, { factions: [me.id, t.id], important: true });
  snipeAt(s, me, t, api, { inBattle: true, mul: SNIPE.battleMul });
}

/** 狙撃された陣営と、狙撃手が出会った時（一度だけ）：「あの矢の主か」 */
export function snipedMeet(s, a, b, api) {
  for (const [x, y] of [[a, b], [b, a]]) {
    if (s.snipedBy?.[x.id] !== y.id || !x.alive) continue;
    s.snipedSaid ||= {}; const k = `${x.id}:${y.id}`; if (s.snipedSaid[k]) continue; s.snipedSaid[k] = true;
    api.log(s, 'speech', `${S(x)}：「その弓――あの矢の主か！ ……ようやく顔を見せたな」`, '狙撃された恨み', { factions: [x.id, y.id] });
  }
}
