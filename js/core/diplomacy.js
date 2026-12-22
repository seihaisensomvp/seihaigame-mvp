// =============================================================
// diplomacy.js — 外交（休戦・同盟・一時共闘・裏切り）
//
// 毎フェイズ、各陣営のマスターは「思考回路」と友好度・戦況から
// 他陣営への申し出を考え、受けた側も同じように損得を計算して返事をする。
// 申し出は使い魔や通信礼装で行う想定なので、同じ場所にいなくてもよい
// （ただし一度でも接触したことのある相手に限る）。DOMには触れない。
// =============================================================
import * as RL from './ruler.js';
import { envoyBonus } from './skillFx.js';
import { ARCANA_FX } from '../data/arcana.js';
import { DIFFICULTY } from '../data/drama.js';
import { PACT, FACTION_REL, BOND } from '../data/rules.js';
import { DIPLO } from '../data/talk.js';
import { resolveRelation } from './dialogue.js';
import { frelGet, frelAdd, pactOf, createPact, pairKey, thinkingOf, parseAlign, isProud, sankoRei } from './bond.js';
import { bondChange, exchangeIntel } from './social.js';
import { LEYLINE } from '../data/rules.js';

const r1 = (n) => Math.round(n * 10) / 10;

/** 陣営の脅威度（強さ×残り霊基＋撃破数＋霊脈） */
export function threatOf(state, f) {
  const ley = state.map.areas.filter((a) => a.owner === f.id).reduce((s, a) => s + LEYLINE[a.leyline].grade, 0);
  return r1(f.sc.power.value * (f.sHp / f.sMaxHp) + f.record.kills * 6 + ley * 2);
}

/** 親密さによる裏切りにくさ（主人公との親愛・恋人・友好度）。mul が小さいほど裏切らない */
export function intimacyMul(state, x, y) {
  const P = state.playerId; const other = x.id === P ? y : y.id === P ? x : null;
  let mul = 1; const notes = [];
  const rel = frelGet(state, x, y);
  if (rel >= 40) { mul *= Math.max(0.3, 1 - (rel - 40) / 80); notes.push(`友好度${Math.round(rel)}`); }
  if (other) {
    const aff = Math.max(state.aff?.[`M:${other.id}`] || 0, state.aff?.[`S:${other.id}`] || 0);
    if (aff > 0) { mul *= Math.max(0.15, 1 - aff / 90); notes.push(`親愛${Math.round(aff)}`); }
    if (state.lover === `M:${other.id}` || state.lover === `S:${other.id}`) { mul = 0; notes.push('恋人'); }
  }
  return { mul: Math.round(mul * 100) / 100, notes };
}
/** 同盟を結んだ時：主人公に同盟の恵みを知らせる */
export function logAllianceMerits(state, a, b, api) {
  const P = state.playerId; if (![a.id, b.id].includes(P)) return;
  const me = a.id === P ? a : b; const o = me === a ? b : a;
  const im = intimacyMul(state, o, me);
  const lines = [
    '戦いの加勢：同じ場所にいれば高い確率で、隣のエリアからも駆けつけて加勢してくれる',
    '情報の共有：2時間帯ごとに、互いの得た手がかりを突き合わせる',
    '友好度が毎日少しずつ上がる（同盟の更新もしやすくなる）',
    '籠城した陣営を共に攻略すれば、霊地を分け合える',
    '英霊を失っても、同盟者の同行者として身を寄せられる',
    `親しい間柄ほど裏切られにくい（今の裏切りやすさ×${im.mul}${im.notes.length ? `：${im.notes.join('・')}` : ''}。会いに行く・出かけるで親愛を深めよう）`,
    '生き残りが同盟だけになれば、盟約を守ったまま聖杯戦争を終えられる',
  ];
  api.log(state, 'diplo', `${o.master.name}との同盟で得られるもの`, '同盟の恵み', { factions: [me.id], lines });
}

const canTalk = (state, a, b) => !PACT.needContact || state.intel[a.id][b.id]?.contacted || state.intel[b.id][a.id]?.contacted || state.disclosed[a.id]?.[b.id];

/**
 * a から見た、b と type の協定を結ぶ評価値（内訳つき）。
 * 共闘は target（第三陣営）が必要。
 */
export function evaluatePact(state, a, b, type, target = null) {
  const th = thinkingOf(a.master);
  const W = PACT.thinkingWeight;
  const rel = frelGet(state, a, b);
  const parts = [['友好度', rel]];
  const alive = state.factions.filter((f) => f.alive).length;
  if (type === '同盟') {
    parts.push([`思考:${th.key}`, th.ally * W]);
    if (alive <= 3) parts.push(['終盤', -PACT.lateGameAllyPenalty]);
  } else if (type === '休戦') {
    parts.push([`思考:${th.key}`, th.peace * W]);
    if (a.sHp / a.sMaxHp < 0.5) parts.push(['霊基の消耗', PACT.lowHpPeace]);
    if (alive <= 3) parts.push(['終盤', -PACT.lateGamePeacePenalty]);
  } else if (type === '共闘') {
    parts.push([`思考:${th.key}`, th.coop * W], ['強敵への危機感', 15]);
    if (target && frelGet(state, a, target) < 0) parts.push(['標的への敵意', 10]);
  }
  // 自分の英霊の宿敵と手を組むのは嫌
  const rt = resolveRelation(a.servant, b.servant).type;
  if (rt === '宿敵') parts.push(['英霊の宿敵', -PACT.rivalServantPenalty]);
  // 主従の絆が低いと、英霊が外交に口を出す余地が減る（＝勝手に組めない）
  if (a.bond < -20) parts.push(['英霊が従わない', -10]);
  if (type === '同盟' && [a, b].some((x) => (x.servant?.trueClass || x.servant?.class) === 'アヴェンジャー')) parts.push(['アヴェンジャー（協調が苦手）', -12]); // ARCANA_DRAFT 6-1
  if (b.servant?.class === 'プリテンダー') parts.push(['プリテンダー（語り）', 8 + (b.servant.extraMods?.pact || 0)]); // ARCANA_DRAFT 6-9
  if (sankoRei(b)) parts.push(['三顧の礼', PACT.sankoRei ?? 15]); // 劉備：手を組みたくなる人徳
  const rp = RL.rulerPact(state, b); if (rp) parts.push(rp);
  const ev = envoyBonus(b); if (ev) parts.push(ev); // 皇帝の使節：交渉の名手（150節） // ルーラー：中立の裁定者・権威
  // 相手の話術・魅力（キャラシートのマスクデータ）
  const talk = (b.master?.sheet?.perks?.話術 || 0) * 2 + ((b.master?.sheet?.params?.魅 ?? 3) - 3) * 2;
  if (talk) parts.push(['相手の話術・魅力', talk]);
  // 難易度：主人公との協定は結びやすい／結びにくい
  const dp = (DIFFICULTY[state.config?.difficulty] || DIFFICULTY.普通).pact;
  if (dp && [a.id, b.id].includes(state.playerId)) parts.push([`難易度(${state.config.difficulty})`, dp]);
  const value = r1(parts.reduce((s, [, v]) => s + v, 0));
  return { value, parts, thinking: th.key };
}

/** 共闘の標的：自分たちより明らかに強い第三陣営 */
function coopTarget(state, a, b) {
  const others = state.factions.filter((f) => f.alive && f !== a && f !== b);
  if (others.length < 2) return null;
  const top = others.map((f) => ({ f, t: threatOf(state, f) })).sort((x, y) => y.t - x.t)[0];
  const mine = Math.max(threatOf(state, a), threatOf(state, b));
  return top && top.t >= mine * PACT.threatRatio ? top.f : null;
}

const varsFor = (api, state, a, b, t) => ({
  ...api.varsOf(state, a, b, state.map.byId[a.location]),
  T: t ? api.S(t) : '', Tm: t?.master.name || '', '1st': a.servant.tone.firstPerson,
});

/**
 * 外交フェイズ（毎フェイズ、方針決定の後に呼ぶ）
 * @param input { playerDiplomacy: '自動'|'受ける'|'断る' }
 */
export function diplomacyPhase(state, api, input = {}) {
  const { rng } = state;
  const alive = state.factions.filter((f) => f.alive && !f.hidden);
  // 残り2騎：聖杯は一つ。協定はすべて解消し、交渉もしない
  if (alive.length <= 2) {
    // 主人公と同盟者だけが残った：盟約の果てを選ぶまで、協定は残す（epilogue.js）
    const P = state.playerId;
    if (!state.allianceAsked && alive.some((f) => f.id === P) && alive.length === 2 && pactOf(state, alive[0], alive[1])?.type === '同盟') return;
    for (const [k, p] of Object.entries(state.pacts)) {
      const [x, y] = p.members.map((id) => state.factions.find((f) => f.id === id));
      if (x.alive && y.alive) api.emit(state, DIPLO.finalBreak, {}, varsFor(api, state, x, y), 'diplo', '最終局面：協定の解消', { factions: [x.id, y.id] });
      delete state.pacts[k];
    }
    return;
  }

  // 1) 期限切れ・標的の脱落で協定が終わる（同盟は友好度が高ければ更新）
  for (const [k, p] of Object.entries(state.pacts)) {
    let [a, b] = p.members.map((id) => state.factions.find((f) => f.id === id));
    if (b?.id === state.playerId) [a, b] = [b, a]; // 「自分」側を主人公に
    if ((!a.alive && !a.masterAlive) || (!b.alive && !b.masterAlive) || (!a.alive && !b.alive)) { delete state.pacts[k]; continue; } // 英霊を失っても、マスターが生きていれば協定は残る（同行者になれる）
    if (!pactOf(state, a, b)) {
      const canRenew = p.type === '同盟' && frelGet(state, a, b) >= 40 && (p.bound || (thinkingOf(a.master).betray < 0.5 && thinkingOf(b.master).betray < 0.5)); // 固い同盟（吊るされた男）は思考回路によらず更新
      // 主人公の同盟は、黙って更新しない（2026-12-03 ユーザーの決定：同盟相手が分かりづらいので、期限のたびに聞く）。
      // 「都度選ぶ」なら決断で聞き、「断る」なら更新しない。返事を待つ間は、協定を1時間帯だけ延ばしておく
      const mine = a.id === state.playerId && a.masterAlive;
      if (canRenew && mine && !p.asked && input.playerDiplomacy === '都度選ぶ') {
        p.asked = true; p.until = state.phaseIndex + 1;
        api.queueDecision(state, { kind: 'pactRenew', with: b.id });
        continue;
      }
      if (canRenew && !(mine && input.playerDiplomacy === '断る')) {
        createPact(state, a, b, '同盟', PACT.turns.同盟);
        api.emit(state, DIPLO.renew, {}, varsFor(api, state, a, b), 'diplo', `同盟の更新${mine ? `（設定「${input.playerDiplomacy || '自動'}」なので自動で更新）` : ''}`, { factions: [a.id, b.id], ...(mine ? { important: true, pact: '同盟' } : {}) });
        continue;
      }
      api.emit(state, DIPLO.expire[p.type], {}, varsFor(api, state, a, b), 'diplo', `${p.type}の終了`, { factions: [a.id, b.id] });
      delete state.pacts[k];
      state.pactCooldown[k] = state.phaseIndex + PACT.cooldownPhases;
    }
  }

  // 2) 裏切り：思考回路が打算的・好戦的なほど、終盤・友好度が低いほど起きやすい
  for (const [k, p] of Object.entries(state.pacts)) {
    const ms = p.members.map((id) => state.factions.find((f) => f.id === id));
    for (const x of rng.shuffle(ms)) {
      const y = ms.find((m) => m !== x);
      if (!x.masterAlive || !state.pacts[k]) continue;
      if (x.id === state.playerId && input.playerDiplomacy && input.playerDiplomacy !== '自動') continue; // プレイヤーは勝手に裏切らない
      const th = thinkingOf(x.master);
      const rel = frelGet(state, x, y);
      const intimacy = intimacyMul(state, x, y); // 親しいほど裏切りにくい
      const ch = Math.round(PACT.betrayBase * th.betray * (alive.length <= 3 ? PACT.betrayLateMul : 1) * (rel < 20 ? 1.5 : 0.6) * intimacy.mul * (p.bound ? ARCANA_FX.hanged.betrayMul : 1) * 1000) / 1000; // 大アルカナ「吊るされた男」の同盟は裏切りにくい
      if (ch > 0 && rng.chance(ch)) {
        delete state.pacts[k];
        state.betrayal[x.id] = y.id; // 次に会った時、必ず奇襲
        if (y.id === state.playerId) ((state._hist ||= {})[x.id] ||= []).push({ k: 'betray', at: state.phaseIndex }); // 物語の糸（語り部 段階4）
        RL.addViolation(state, x, '協定破り', api); // ルーラーの裁定
        const r = frelAdd(state, x, y, FACTION_REL.delta.betrayal);
        api.emit(state, DIPLO.betrayal, {}, varsFor(api, state, x, y), 'diplo', `裏切り（思考:${th.key} 確率${ch}・親密さ×${intimacy.mul}）友好度 ${r.before}→${r.after}`, { factions: [x.id] });
        api.emit(state, DIPLO.betrayedReact, {}, varsFor(api, state, x, y), 'diplo', '', { factions: [y.id] });
        api.recall?.(state, y, '裏切られた'); // 追憶（裏切られたのが主人公の時だけ語る）
        // 秩序・誇り高い英霊は、主の裏切りを嫌う
        if (parseAlign(x.servant.alignment).law > 0 || isProud(x.servant)) {
          api.emit(state, DIPLO.servantDislikesBetrayal, {}, varsFor(api, state, x, y), 'bond', '', { factions: [x.id], up: false });
          bondChange(state, x, -6, '主の裏切りへの失望', api);
        }
        break;
      }
    }
  }

  // 3) 同盟の維持：情報の共有と友好度の上昇
  for (const p of Object.values(state.pacts)) {
    if (p.type !== '同盟') continue;
    let [a, b] = p.members.map((id) => state.factions.find((f) => f.id === id));
    if (b?.id === state.playerId) [a, b] = [b, a]; // 「自分」側を主人公に（自分から自分へ情報が届かないように）
    frelAdd(state, a, b, PACT.allyDailyFrel);
    if ((state.phaseIndex - p.since) % 2 === 1) {
      const shared = exchangeIntel(state, a, b, api);
      if (shared.length) api.emit(state, DIPLO.allianceShare, {}, varsFor(api, state, a, b), 'diplo', `共有: ${shared.join(' ')}`, { factions: [a.id, b.id] });
    }
  }

  // 4) 申し出
  const proposed = new Set();
  const pactCount = (f) => Object.values(state.pacts).filter((p) => p.members.includes(f.id) && pactOf(state, p.members[0], p.members[1])).length;
  for (const a of rng.shuffle(alive)) {
    if (!a.masterAlive || proposed.has(a.id) || pactCount(a) >= PACT.maxPacts) continue;
    if (a.id === state.playerId && input.playerDiplomacy === '断る') continue;
    for (const b of rng.shuffle(alive)) {
      if (b === a || !b.masterAlive || proposed.has(b.id) || pactOf(state, a, b) || !canTalk(state, a, b) || pactCount(b) >= PACT.maxPacts) continue;
      if ((state.pactCooldown[pairKey(a.id, b.id)] ?? -1) >= state.phaseIndex) continue;
      if (state.betrayal[a.id] === b.id || state.betrayal[b.id] === a.id) continue;
      const target = coopTarget(state, a, b);
      const cands = [
        { type: '同盟', ev: evaluatePact(state, a, b, '同盟') },
        { type: '休戦', ev: evaluatePact(state, a, b, '休戦') },
        ...(target ? [{ type: '共闘', ev: evaluatePact(state, a, b, '共闘', target) }] : []),
      ].filter((c) => c.ev.value >= PACT.threshold[c.type]).sort((x, y) => (y.ev.value - PACT.threshold[y.type]) - (x.ev.value - PACT.threshold[x.type]));
      if (!cands.length) continue;
      const ch = PACT.proposeChance * (a.policy === '交渉' ? PACT.proposeTalkMul : 1);
      if (!rng.chance(ch)) continue;
      const { type, ev } = cands[0];
      const t = type === '共闘' ? target : null;
      proposed.add(a.id); proposed.add(b.id);
      const vars = varsFor(api, state, a, b, t);
      const fx = { factions: [a.id, b.id] };
      api.emit(state, DIPLO.propose[type], {}, vars, 'diplo', `申し出の評価 ${ev.value} ≥ ${PACT.threshold[type]}（${ev.parts.map(([k, v]) => `${k}${v >= 0 ? '+' : ''}${v}`).join(' ')}）`, fx);

      // 主人公への申し出は、「都度選ぶ」なら重大な決断として提示
      if (b.id === state.playerId && input.playerDiplomacy === '都度選ぶ') {
        api.queueDecision(state, { kind: 'pactOffer', from: a.id, type, target: t?.id || null });
        break;
      }
      // 受ける側の判断
      const evB = evaluatePact(state, b, a, type, t);
      let accept = evB.value >= PACT.threshold[type] - PACT.acceptMargin;
      let why = `評価 ${evB.value}（${evB.parts.map(([k, v]) => `${k}${v >= 0 ? '+' : ''}${v}`).join(' ')}）`;
      if (b.id === state.playerId && input.playerDiplomacy === '受ける') { accept = true; why = 'プレイヤー設定：申し出は受ける'; }
      if (b.id === state.playerId && input.playerDiplomacy === '断る') { accept = false; why = 'プレイヤー設定：申し出は断る'; }
      if (accept) {
        createPact(state, a, b, type, PACT.turns[type], t?.id || null);
        api.emit(state, DIPLO.accept[type], {}, vars, 'diplo', `受諾 ${why}`, { ...fx, pact: type });
        if (type === '同盟') logAllianceMerits(state, a, b, api);
        frelAdd(state, a, b, FACTION_REL.delta.truce);
        // 英霊の宿敵と組まされた
        for (const [f, o] of [[a, b], [b, a]]) {
          if (resolveRelation(f.servant, o.servant).type === '宿敵') {
            api.emit(state, DIPLO.servantObjects, {}, { ...varsFor(api, state, f, o), '1st': f.servant.tone.firstPerson }, 'bond', '', { factions: [f.id], up: false });
            bondChange(state, f, -5, '宿敵との協定', api);
          }
        }
      } else {
        api.emit(state, DIPLO.refuse, {}, vars, 'diplo', `拒否 ${why}`, fx);
        frelAdd(state, a, b, -3);
        state.pactCooldown[pairKey(a.id, b.id)] = state.phaseIndex + PACT.cooldownPhases;
      }
      break;
    }
  }
}

/**
 * 戦闘の援軍：同盟・共闘の相手が同じエリア（高確率）や隣（低確率）にいれば加勢する。
 * @returns 援軍に来た陣営の一覧
 */
export function assistantsFor(state, f, foe) {
  const out = [];
  for (const o of state.factions) {
    if (o === f || o === foe || !o.alive || o.sHp <= o.sMaxHp * 0.25) continue;
    const p = pactOf(state, f, o);
    if (!p || !(p.type === '同盟' || (p.type === '共闘' && p.target === foe.id))) continue;
    if (pactOf(state, o, foe)) continue; // 相手側とも協定があるなら手を出さない
    const same = o.location === f.location;
    const adj = state.map.byId[f.location].neighbors.includes(o.location);
    const ch = same ? PACT.assistChance.same : adj ? PACT.assistChance.adjacent * state.map.edgeInfo(o.location, f.location).reinforce : 0;
    if (ch && state.rng.chance(ch)) out.push({ f: o, arrived: !same });
  }
  return out;
}

/** 共闘の標的への攻撃補正 */
export function coopMul(state, atk, def) {
  for (const p of Object.values(state.pacts)) {
    if (p.type === '共闘' && p.target === def.id && p.members.includes(atk.id) && pactOf(state, p.members[0], p.members[1])) return PACT.coopTargetMul;
  }
  return 1;
}

export { pairKey };
