// =============================================================
// decisions.js — 「決断」（解禁 → 決断タブ → 確認して実行）と、特別な方針・令呪・決戦・聖杯
//
//  選択（choices.js）……状況に迫られて、その場で選ぶもの（遭遇時・申し出・危機…）
//  決断（このファイル）……条件を満たすと解禁され、主人公が好きな時に実行できる大きな行動
//     仕事を休む／日常に戻る／拠点を移す／修行／陣地作成／罠／狙撃／暗殺／魂喰い／
//     監督役に会いに行く／令呪を使う／決戦を申し込む／同盟相手を裏切る／聖杯戦争を降りる
//  解禁・封印の条件は、英霊のクラスや能力、絆、マスターの練度・役職などで決まる。
//  DOMには触れない。
// =============================================================
import { sealSpeech } from '../data/miseba.js';
import * as RL from './ruler.js';
import { DECISION_RULES as DR, SEAL_ORDERS, GRAIL, ROLES, OVERSEER, PACT, FACTION_REL, POLICIES, PPD, LEYLINE, COMBAT, BOND, ACTIVITY } from '../data/rules.js';
import { DECISION_TALK, DECISION_TEXT, GRAIL_TALK, OVERSEER_TALK } from '../data/talk.js';
import { bondTier, frelAdd, frelGet, pactOf, pairKey, parseAlign, isProud, thinkingOf } from './bond.js';
import { inferToneTags, render } from './dialogue.js';
import { hasDailyLife } from './life.js';
import { threatOf } from './diplomacy.js';
import { registerChoice, queueDecision, activateDecision } from './choices.js';
import { shortestPath } from './mapgen.js';
import { canNpSnipe, SK155 } from './skillFx.js';
import { classMod, classProfileText } from './classes.js';
import { labelFor } from './intel.js';
import { artSeenOf } from './arts.js';
import { bountyMaxOf, overseerTalk } from './overseer.js';

const r2 = (n) => Math.round(n * 100) / 100;
const me = (state) => state.factions.find((f) => f.id === state.playerId);
const tierIdx = (t) => BOND.tiers.findIndex((x) => x.key === t);
const bondAtLeast = (f, t) => tierIdx(bondTier(f.bond)) >= tierIdx(t);
const hasSkill = (s, name) => s.skills.some((k) => k.name.includes(name));
const isGood = (s) => parseAlign(s.alignment).good > 0;
const isEvil = (s) => parseAlign(s.alignment).good < 0;
const visibleEnemies = (state, f) => state.factions.filter((o) => o !== f && o.alive && !o.hidden);
export { me as playerOf, bondAtLeast, hasSkill, isGood, isEvil, visibleEnemies, labelOf };
/** 他のファイル（drama.js）から決断を追加する。before を指定すると、その決断の前に入れる */
export function registerDecision(def, before = null) {
  const i = before ? DEFS.findIndex((d) => d.key === before) : -1;
  if (i >= 0) DEFS.splice(i, 0, def); else DEFS.push(def);
}
/** まとめた決断（prep.js）：中の決断 → まとめた決断の名前。中の決断は一覧に並ばず、まとめた決断の中から選ぶ */
export const DEC_GROUP = {};
export const groupOf = (key) => DEC_GROUP[key] || null;
/** 中の決断を、今選べるか（条件・一時的に止める理由・時間の予約）。{ ok, reason, hidden } */
export function memberStatus(state, f, key) {
  const d = DEFS.find((x) => x.key === key); if (!d) return { ok: false, hidden: true };
  let c = d.cond(state, f) || { ok: false };
  if (c.ok) { const g = guardReason(state, f, d); if (g) c = { ok: false, reason: g }; }
  if (c.ok && TIME_DECISIONS.has(key)) { const r = reserved(state, f, key); if (r) c = { ok: false, reason: r }; }
  return c;
}
export const defOf = (key) => DEFS.find((x) => x.key === key) || null;
/** 既存の選択に、他のファイルから選択肢を足すためのフック */
/** 決断を状況で一時的に止めるフック（例：英霊が潜入中）。(state, f, def) → 止める理由の文字列 か null */
export const DEC_GUARDS = [];
const guardReason = (state, f, d) => { for (const g of DEC_GUARDS) { const r = g(state, f, d); if (r) return r; } return null; };
export const HOOKS = { overseerOptions: null, overseerResolve: null, afterTrain: null, growthRoom: null, afterDecision: null, afterWorkshop: null }; // afterWorkshop は drama.js（陣地の大展開） // afterDecision は way.js（流儀と傾向）
/** 今の英霊に師事しているか（再契約で英霊が替わると、師弟関係もリセット） */
export const isDisciple = (f) => f.discipleOf && f.discipleOf === f.servant.id;
/** 時間を使う決断（実行すると、次の時間帯はその行動に費やす）。それ以外はすぐ終わる */
export const TIME_DECISIONS = new Set(['眠る', 'サーヴァントと修行する', '英霊に師事する', '魔術工房を構える', '陣地を作成する', '陣地を強化する', '罠を仕掛ける', '狙撃する', '宝具で狙撃する', '暗殺を試みる', '魂喰い', '監督役に会いに行く', '会いに行く', '監督役を暗殺する']);
const SLOT_NAME = (s) => `次の時間帯（${['朝', '昼', '夕', '夜'][s.slotIdx || 0]}）`;
const nextSlotIndex = (s) => (s.turn - 1) * PPD + (s.slotIdx || 0);
/** 次の時間帯に、もう行動の予約が入っているか（入っていれば理由の文） */
function reserved(s, f, key) {
  if (f.busySlot === nextSlotIndex(s)) return `次の時間帯は、もう「${f.busyLabel || '別の決断'}」の予定がある`;
  if (key !== '眠る' && f.sleepPlan > 0) return '次の時間帯は、眠る予定がある';
  return '';
}
/** 暗殺の成功率（決断の対象選びに目安として出す） */
export function assassinOdds(s, f, t) {
  const watch = t.companion && t.companion.injured <= 0 ? 0.1 : 0;
  return r2(Math.max(0.05, Math.min(0.85, DR.assassinBase + f.sc.combat.presence * 0.06 + f.master.prof.ambush * 0.03 + classMod(f, 'masterTarget', 0) - t.master.prof.body * 0.03 - watch - (t.location === t.home && t.workshop ? 0.2 : 0))));
}
const oddsText = (p) => `${p >= 0.7 ? '成功しやすい' : p >= 0.45 ? '五分五分' : p >= 0.2 ? '難しい' : '無謀'}（目安${Math.round(p * 100)}%）`;

export { classMod, classProfileText };

// ---------- 特別な方針（狙撃・暗殺・陣地構築）の可否 ----------
export function isSpecialPolicyAllowed(state, f, policy) {
  const P = POLICIES[policy]; if (!P?.special) return true;
  const sp = P.special;
  const ok = (sp.classes || []).includes(f.servant.class) || (sp.skill && hasSkill(f.servant, sp.skill));
  if (!ok) return false;
  // 封印：誇り高い・善の英霊は、絆が高いと暗殺を拒む
  if (policy === '暗殺' && isGood(f.servant) && isProud(f.servant)) return false;
  return true;
}

// ---------- 決断の定義 ----------
// cond は { ok, reason }。sealed=true は「封印中（条件はあるが今は使えない）」
const DEFS = [
  // 「仕事を休む」「日常に戻る」は自動に（Ver.0.50.0・stance.js 日常の構えと転機）
  { key: '拠点を移す', cat: '戦略', desc: '今いるエリアを新しい拠点にする（霊地なら魔力回復が上がる）',
    cond: (s, f) => (f.alive && f.location !== f.home && !visibleEnemies(s, f).some((o) => o.location === f.location) ? { ok: true } : { ok: false, reason: '拠点の外で、敵のいない場所にいる時だけ' }),
    run: (s, f, api) => { f.home = f.location; f.workshop = false; f.fort = 0; api.emit(s, DECISION_TALK.moveHome, {}, vars(s, f, api), 'decision-done', `拠点：${s.map.byId[f.home].name}（${s.map.byId[f.home].leyline}）`, { factions: [f.id] }); } },
  { key: 'サーヴァントと修行する', cat: '強化', desc: (s, f) => `魔力${DR.trainMana}${ACTIVITY.useFatigue ? `と眠気${DR.trainFatigue}` : ''}を使い、英霊と稽古する。英霊の攻撃が上がり（最大+${DR.trainBonusMax * 100}%）、マスターも成長する。調子（${ACTIVITY.useFatigue ? '眠気・' : ''}霊基・魔力・戦意）が良いほど良い出来になりやすい（会心／上々／今ひとつ／空回り）${isDisciple(f) ? ' ／ 師事している：英霊の伸び・マスターの成長が大きい' : ' ／ 英霊に師事すると効率が大きく上がる'}`,
    cond: (s, f) => {
      if (!f.alive) return { ok: false, reason: '英霊がいない' };
      if (!bondAtLeast(f, '協調')) return { ok: false, sealed: true, reason: '絆が「協調」以上で解禁' };
      if ((f.trainBonus || 0) >= DR.trainBonusMax && !(isDisciple(f) && HOOKS.growthRoom?.(f))) return { ok: false, reason: '修行の成果は頭打ち' };
      if (s.phaseIndex < (f.trainReady || 0)) return { ok: false, reason: 'しばらく休む必要がある' };
      if (f.mana < DR.trainMana) return { ok: false, reason: '魔力が足りない' };
      return { ok: true };
    },
    run: (s, f, api) => {
      const R = HOOKS.trainResult ? HOOKS.trainResult(s, f) : { key: '上々', mul: 1, q: 1, sv: 1, ms: 1, text: '' }; // 修行の出来（始める前の調子しだいでムラが出る）
      f.mana -= DR.trainMana; f.fatigue = Math.min(100, (f.fatigue || 0) + DR.trainFatigue);
      const per = r2(DR.trainBonusPer * R.mul * R.sv);
      const before = f.trainBonus || 0;
      f.trainBonus = r2(Math.min(DR.trainBonusMax, before + per)); f.trainReady = s.phaseIndex + DR.trainCooldown;
      f.trainCount = (f.trainCount || 0) + 1; // 指揮：連携は修行2回＝共に戦った1回（案A）
      if (R.fatigue) f.fatigue = Math.min(100, (f.fatigue || 0) + R.fatigue);
      if (HOOKS.trainTalk) HOOKS.trainTalk(s, f, api, R); else api.emit(s, DECISION_TALK.train, {}, vars(s, f, api), 'decision-done', '', { factions: [f.id] });
      api.log(s, 'growth', `【修行：${R.key}】英霊の攻撃 +${Math.round(before * 100)}% → +${Math.round(f.trainBonus * 100)}%`, '', { factions: [f.id], lines: [R.text, isDisciple(f) ? '師事している：英霊の伸びとマスターの成長が大きい' : '師事していない：マスターの成長は控えめ'].filter(Boolean) });
      api.bondChange(s, f, R.mul >= 1 ? 4 : 2, '共に修行した', api);
      if (HOOKS.afterTrain) HOOKS.afterTrain(s, f, api, R.mul * R.ms);
      HOOKS.trainScene?.(s, f); // 稽古の終わりの場面（S4-B）
    } },
  { key: '陣地を作成する', cat: '特殊', desc: '拠点に結界と罠の陣地を築く。拠点での防御×1.25、魔力回復+3（キャスター／陣地作成スキル）',
    cond: (s, f) => {
      if (!(f.servant.class === 'キャスター' || hasSkill(f.servant, '陣地作成'))) return { ok: false, hidden: true };
      if (f.workshop) return { ok: false, reason: '陣地はすでにある' };
      if (f.location !== f.home) return { ok: false, reason: '拠点にいる時だけ' };
      return { ok: true };
    },
    run: (s, f, api) => { f.workshop = true; f.fort = Math.max(1, f.fort || 0); api.emit(s, DECISION_TALK.workshop, {}, vars(s, f, api), 'decision-done', '陣地：拠点の防御×1.25・魔力回復+3', { factions: [f.id] }); HOOKS.afterWorkshop?.(s, f, api); } },
  { key: '罠を仕掛ける', cat: '特殊', desc: '今いるエリアに罠を仕掛ける。次に踏み込んだ敵に奇襲とダメージ（策謀B以上／傭兵）',
    cond: (s, f) => {
      if (!(f.master.prof.scheme >= 4 || f.master.role === '傭兵' || f.master.sheet?.perks?.工作 >= 3 || HOOKS.canSabotage?.(f))) return { ok: false, hidden: true }; // 破壊工作の英霊も仕掛けられる
      if (s.map.byId[f.location].trap?.owner === f.id) return { ok: false, reason: 'ここにはもう罠がある' };
      return { ok: true };
    },
    run: (s, f, api) => { s.map.byId[f.location].trap = { owner: f.id }; api.emit(s, DECISION_TALK.trap, {}, vars(s, f, api), 'decision-done', `罠：${s.map.byId[f.location].name}`, { factions: [f.id] }); } },
  { key: '狙撃する', cat: '特殊', desc: '2マス以内の敵英霊を遠くから狙い撃つ（アーチャー）。反撃は受けないが、居場所を悟られる',
    cond: (s, f) => {
      if (!(f.servant.class === 'アーチャー' || hasSkill(f.servant, '千里眼'))) return { ok: false, hidden: true };
      if (!f.alive || f.sHp < f.sMaxHp * 0.3) return { ok: false, reason: '霊基が弱っている' };
      if (!snipeTargets(s, f).length) return { ok: false, reason: '射程内（2マス）に、居場所の分かる敵がいない' };
      return { ok: true };
    },
    choose: (s, f) => snipeTargets(s, f).map((t) => ({ key: t.id, label: `${labelOf(s, f, t)}を狙う`, desc: `距離${(shortestPath(s.map, f.location, t.location) || []).length - 1}` })),
    run: (s, f, api, tid) => snipe(s, f, s.factions.find((x) => x.id === tid), api) },
  { key: '宝具で狙撃する', cat: '特殊', desc: '宝具の一矢で、3マス以内の敵英霊を狙い撃つ（必中・1日1回・宝具の魔力）。威力は大きいが、宝具を見られる',
    cond: (s, f) => {
      if (!canNpSnipe(f)) return { ok: false, hidden: true };
      if (!f.alive || f.sHp < f.sMaxHp * 0.3) return { ok: false, reason: '霊基が弱っている' };
      if (f._npSnipeDay === s.turn) return { ok: false, reason: '今日はもう放った（1日1回）' };
      if (f.mana < f.sc.mana.costs.np) return { ok: false, reason: '魔力が足りない' };
      if (!snipeTargets(s, f, SK155.npSnipeRange).length) return { ok: false, reason: '射程内（3マス）に、居場所の分かる敵がいない' };
      return { ok: true };
    },
    choose: (s, f) => snipeTargets(s, f, SK155.npSnipeRange).map((t) => ({ key: t.id, label: `${labelOf(s, f, t)}を狙う`, desc: `距離${(shortestPath(s.map, f.location, t.location) || []).length - 1}` })),
    run: (s, f, api, tid) => npSnipe(s, f, s.factions.find((x) => x.id === tid), api) },
  { key: '暗殺を試みる', cat: '特殊', desc: '隣接または同じエリアの敵マスターを暗殺する（アサシン／気配遮断）。成功すれば相手の英霊ははぐれになる',
    cond: (s, f) => {
      if (!(f.servant.class === 'アサシン' || hasSkill(f.servant, '気配遮断'))) return { ok: false, hidden: true };
      if (!f.alive) return { ok: false, reason: '英霊がいない' }; // 消えた英霊には頼めない（総点検 12-22）
      if (isGood(f.servant) && isProud(f.servant)) return { ok: false, sealed: true, reason: 'この英霊は暗殺を拒む' };
      if (!assassinTargets(s, f).length) return { ok: false, reason: '近くに狙えるマスターがいない' };
      return { ok: true };
    },
    choose: (s, f) => assassinTargets(s, f).map((t) => ({ key: t.id, label: `${t.master.name}を狙う`, desc: `${labelOf(s, f, t)}のマスター ／ 成否：${oddsText(assassinOdds(s, f, t))}` })),
    run: (s, f, api, tid) => assassinate(s, f, s.factions.find((x) => x.id === tid), api) },
  { key: '魂喰い', cat: '犯罪', desc: `街の人々の魂を喰らい、魔力を大量に得る（+${DR.soulEatMana}）。騒乱度が跳ね上がり、監督役に睨まれる。善の英霊は深く傷つく`,
    cond: (s, f) => {
      if (!f.alive) return { ok: false, hidden: true };
      if (isGood(f.servant) && bondAtLeast(f, '信頼')) return { ok: false, sealed: true, reason: '英霊が強く拒んでいる（善・絆が信頼以上）' };
      return { ok: true };
    },
    run: (s, f, api) => {
      f.mana = Math.min(f.manaMax, f.mana + DR.soulEatMana); f.svMana = f.svManaMax;
      const a = s.map.byId[f.location]; a.disturbance = Math.min(5, (a.disturbance || 0) + DR.soulEatDisturb);
      api.emit(s, DECISION_TALK.soulEat, {}, vars(s, f, api), 'decision-done', `魔力+${DR.soulEatMana}・英霊の蓄え満タン・騒乱度+${DR.soulEatDisturb}`, { factions: [f.id] });
      if (isGood(f.servant)) { api.emit(s, DECISION_TALK.soulEatObjection, {}, vars(s, f, api), 'speech', '', { factions: [f.id] }); api.bondChange(s, f, -12, '魂喰いをさせられた', api); }
      else if (isEvil(f.servant)) api.bondChange(s, f, 3, '久方ぶりの馳走', api);
      if (s.overseer) { s.overseer.warnings[f.id] = (s.overseer.warnings[f.id] || 0) + 2; }
      RL.addViolation(s, f, '魂喰い', api); // ルーラーの裁定
    } },
  { key: '監督役に会いに行く', cat: '監督役', desc: '教会を訪ね、監督役と話す（情報を買う・聖杯について尋ねる・討伐令を申請する・保護を求める）',
    cond: (s, f) => (s.overseer?.churchClosed && !s.overseer.dead && !s.overseer.revealed ? { ok: false, reason: DECISION_TEXT.churchClosed } : s.overseer && !s.overseer.dead && f.masterAlive && !s.overseer.revealed ? { ok: true } : { ok: false, reason: s.overseer?.revealed ? '監督役はもう敵だ' : '会えない' }),
    run: (s, f, api) => { api.emit(s, DECISION_TALK.overseerVisit, {}, { ...vars(s, f, api), O: s.overseer.name }, 'decision-done', '', { factions: [f.id] }); queueDecision(s, { kind: 'overseerVisit' }); activateDecision(s, api); } },
  { key: '令呪を使う', cat: '令呪', desc: '令呪で英霊に命じる（強化・回復・魔力供給・転移・宝具解放・服従・真名・自害）',
    cond: (s, f) => (f.seals > 0 && f.alive && f.masterAlive ? { ok: true } : { ok: false, reason: '令呪がない／英霊がいない' }),
    run: (s, f, api) => { queueDecision(s, { kind: 'sealOrder' }); activateDecision(s, api); } },
  { key: '決戦を申し込む', cat: '終盤', desc: '残る陣営に果たし状を送り、示し合わせた場所で決着をつける（残り3陣営以下で解禁）',
    cond: (s, f) => (f.alive && visibleEnemies(s, f).length <= 2 && visibleEnemies(s, f).length >= 1 && !s.duel ? { ok: true } : { ok: false, reason: '残り3陣営以下で解禁' }),
    choose: (s, f) => visibleEnemies(s, f).filter((t) => t.masterAlive && !t.retired).flatMap((t) => { const ak = artSeenOf(s, f.id, t.id); const art = ` ／ 相手のマスターの武術：${ak || '不明'}`; return [ // 主を失った陣営には、果たし状を受け取る者がいない
      { key: `${t.id}|ley`, label: `${t.master.name}（${labelOf(s, f, t)}）に、霊地での決戦を申し込む`, desc: `友好度${frelGet(s, f, t)} ／ 示し合わせた大霊地で、撤退なしで決着をつける${art}` },
      ...(f.masterAlive && f.home ? [{ key: `${t.id}|home`, label: `${t.master.name}（${labelOf(s, f, t)}）を、自分の陣地に呼びつける`, desc: `友好度${frelGet(s, f, t)} ／ ${s.map.byId[f.home].name}で迎え撃つ（陣地の守りが効く）。相手は受けにくい${art}` }] : [])]; }),
    run: (s, f, api, key) => { const [tid, where] = String(key).split('|'); offerDuel(s, f, s.factions.find((x) => x.id === tid), api, where === 'home' ? s.map.byId[f.home] : null); } },
  { key: '同盟相手を裏切る', cat: '外交', desc: '協定を破棄し、次に会った時に必ず奇襲する。友好度は大きく下がり、秩序の英霊は失望する',
    cond: (s, f) => (Object.values(s.pacts).some((p) => p.members.includes(f.id) && pactOf(s, p.members[0], p.members[1])) ? { ok: true } : { ok: false, reason: '協定を結んでいる相手がいない' }),
    choose: (s, f) => Object.values(s.pacts).filter((p) => p.members.includes(f.id) && pactOf(s, p.members[0], p.members[1])).map((p) => { const o = s.factions.find((x) => x.id === p.members.find((m) => m !== f.id)); return { key: o.id, label: `${o.master.name}との${p.type}を破る`, desc: '' }; }),
    run: (s, f, api, tid) => {
      const o = s.factions.find((x) => x.id === tid);
      delete s.pacts[pairKey(f.id, o.id)]; s.betrayal[f.id] = o.id; frelAdd(s, f, o, FACTION_REL.delta.betrayal);
      RL.addViolation(s, f, '協定破り', api); // ルーラーの裁定
      api.log(s, 'decision-done', `${f.master.name}は${o.master.name}との約定を破り捨てた。次に会えば、奇襲する。`, '裏切り：友好度−40', { factions: [f.id] });
      if (parseAlign(f.servant.alignment).law > 0 || isProud(f.servant)) api.bondChange(s, f, -6, '主の裏切りへの失望', api);
    } },
  { key: '聖杯戦争を降りる', cat: '退場', desc: '令呪を放棄して教会の保護を求める。英霊ははぐれになる（ゲームは観戦になる）',
    cond: (s, f) => (f.masterAlive && !f.retired ? { ok: true } : { ok: false, reason: '' }),
    run: (s, f, api) => {
      api.emit(s, DECISION_TALK.quitWar, {}, vars(s, f, api), 'decision-done', '聖杯戦争から退場', { factions: [f.id] });
      if (f.alive) { f.masterAlive = false; api.becomeStray(s, f); }
      f.retired = true; // 残りの令呪は、監督役が預かる（overseer.js）
    } },
];

// ---------- 状態・解禁・実行 ----------
export function decisionStatus(state) {
  const f = me(state); if (!f) return [];
  state.decUnlocked ||= {};
  return DEFS.map((d) => {
    let c = d.cond(state, f) || { ok: false };
    if (c.ok) { const g = guardReason(state, f, d); if (g) c = { ok: false, reason: g }; }
    const time = TIME_DECISIONS.has(d.key);
    if (c.ok && time) { const r = reserved(state, f, d.key); if (r) c = { ok: false, reason: r }; } // 行動の予約が入っている時は、時間を使う決断を選べない
    return { key: d.key, cat: d.cat, desc: typeof d.desc === 'function' ? d.desc(state, f) : d.desc, ...(d.ask ? { ask: d.ask } : {}), time, available: !!c.ok, reason: c.reason || '', sealed: !!c.sealed, hidden: !!c.hidden && !state.decUnlocked[d.key], unlocked: !!state.decUnlocked[d.key], needsTarget: !!d.choose };
  }).filter((x) => !x.hidden && !DEC_GROUP[x.key]); // まとめた決断の中のものは並べない
}
/** 新しく条件を満たした決断を解禁し、特別なログで知らせる */
export function unlockDecisions(state, api) {
  const f = me(state); if (!f || state.over) return;
  state.decUnlocked ||= {};
  // 2026-12-05 作者の要望：聖杯戦争の始まりにまとめて使えるようになる決断（20件ほど）は、1件のログにまとめる（中身は決断タブで見る）。そのあと解禁されるものは今までどおり1件ずつ
  const opening = !Object.keys(state.decUnlocked).length; const first = [];
  for (const d of DEFS) {
    if (state.decUnlocked[d.key]) continue;
    const c = d.cond(state, f) || {};
    if (!c.ok) continue;
    state.decUnlocked[d.key] = true;
    if (DEC_GROUP[d.key]) continue; // まとめた決断の中のもの：知らせはまとめた決断の名前で
    if (opening) { first.push(d); continue; }
    api.log(state, 'unlock', render(DECISION_TALK.unlock[0].t, { label: `${d.key}${TIME_DECISIONS.has(d.key) ? '［時間を使う］' : '［時間を使わない］'}`, desc: typeof d.desc === 'function' ? d.desc(state, f) : d.desc }), `決断「${d.key}」（${d.cat}）`, { factions: [f.id] });
  }
  if (first.length === 1) { const d = first[0]; api.log(state, 'unlock', render(DECISION_TALK.unlock[0].t, { label: `${d.key}${TIME_DECISIONS.has(d.key) ? '［時間を使う］' : '［時間を使わない］'}`, desc: typeof d.desc === 'function' ? d.desc(state, f) : d.desc }), `決断「${d.key}」（${d.cat}）`, { factions: [f.id] }); }
  else if (first.length) api.log(state, 'unlock', render(DECISION_TALK.unlockOpening[0].t, { n: first.length, names: first.map((d) => d.key).join('・') }), `開幕で使えるようになった決断 ${first.length}件`, { factions: [f.id] });
}
/** 決断の実行（画面の確認ウインドウで「実行する」を押したら呼ぶ）。target は対象の陣営ID */
export function executeDecision(state, key, target, api, via = null) {
  // まとめた決断：選んだ「中の決断::その対象」を、中の決断として実行する
  if (DEFS.find((x) => x.key === key)?.members && target) {
    const i = String(target).indexOf('::'); const m = i < 0 ? String(target) : String(target).slice(0, i); const sub = i < 0 ? '' : String(target).slice(i + 2);
    if (DEC_GROUP[m] === key) return executeDecision(state, m, sub || undefined, api, key);
    return { ok: false, reason: '不明な決断' };
  }
  const f = me(state); const d = DEFS.find((x) => x.key === key);
  if (!f || !d) return { ok: false, reason: '不明な決断' };
  const c = d.cond(state, f);
  if (!c.ok) return { ok: false, reason: c.reason };
  const g = guardReason(state, f, d); if (g) return { ok: false, reason: g };
  if (d.choose && !target) return { ok: false, reason: '対象を選んでください', choices: d.choose(state, f) };
  const time = TIME_DECISIONS.has(key);
  if (time) { const r = reserved(state, f, key); if (r) return { ok: false, reason: r }; }
  api.log(state, 'decision-head', `【決断】${via || DEC_GROUP[key] ? `${via || DEC_GROUP[key]}：` : ''}${key}${time ? `（${SLOT_NAME(state)}を使う）` : '（時間を使わない）'}`, typeof d.desc === 'function' ? d.desc(state, f) : d.desc, { factions: [f.id] });
  if (time && f.repair) HOOKS.stopRepair?.(state, f, api); // 時間を使う決断をした：修復を自動で切り上げる（Ver.0.50.0）
  if (time && key !== '眠る') { f.busySlot = nextSlotIndex(state); f.busyLabel = key; }
  d.run(state, f, api, target);
  HOOKS.afterDecision?.(state, f, key, api);
  return { ok: true };
}
export function decisionTargets(state, key) {
  const f = me(state); const d = DEFS.find((x) => x.key === key);
  return d?.choose ? d.choose(state, f) : null;
}

// ---------- 行動の中身 ----------
function vars(s, f, api) {
  return { ...api.varsOf(s, f, null, s.map.byId[f.location]), job: f.master.dailyLife || '日常', '1st': f.servant.tone.firstPerson, end: s.rng.pick(f.servant.tone.endings) };
}
function labelOf(s, f, t) {
  return labelFor(s, f.id, t);
}
function snipeTargets(s, f, range = DR.snipeRange) {
  return visibleEnemies(s, f).filter((t) => {
    const d = (shortestPath(s.map, f.location, t.location) || []).length - 1;
    const known = s.intel[f.id]?.[t.id]?.contacted || s.disclosed[f.id]?.[t.id] || d <= 1;
    return d >= 1 && d <= range && known;
  });
}
function assassinTargets(s, f) {
  return visibleEnemies(s, f).filter((t) => t.masterAlive && ((shortestPath(s.map, f.location, t.location) || []).length - 1) <= 1);
}
export function snipe(s, f, t, api) {
  if (HOOKS.snipeAt) { api.log(s, 'narr', `${api.S(f)}は遥か彼方から、${api.S(t)}に狙いを定めた。――放たれた一矢が、夜を裂く。`, '', { factions: [f.id, t.id] }); HOOKS.snipeAt(s, f, t, api); return; } // sniper.js（結果・怒り・読まれ）
  const area = s.map.byId[t.location];
  const before = Math.round(t.sHp);
  const dmg = Math.max(3, Math.round(f.sc.combat.atk * 1.6 * DR.snipeDmg * classMod(f, 'snipe') * (1 + area.visibility * 0.05) * s.rng.range(0.85, 1.15) - t.sc.combat.def * 0.3 * classMod(t, 'snipeDef')) * (HOOKS.snipeTakenMul?.(t) || 1)); // グラップラー：間合い
  t.sHp = Math.max(1, t.sHp - dmg);
  const cost = f.sc.mana.costs.attack; api.spendMana(s, f, cost);
  api.emit(s, DECISION_TALK.snipe, {}, { ...api.varsOf(s, f, t, area) }, 'narr', `狙撃（見晴らし${area.visibility}）／ 魔力−${cost}`, { factions: [f.id, t.id] });
  // 結果を、はっきり書く（どのくらい効いたか・何が起きるか）
  const r = dmg / t.sMaxHp;
  const how = r >= 0.3 ? '深手を負わせた' : r >= 0.15 ? '確かな手応えがあった' : 'かすめただけだった';
  api.log(s, 'narr', `矢は${area.name}の{{S:${t.id}}}を捉えた。――${how}。（霊基 ${before}→${Math.round(t.sHp)}、−${dmg}）`, `狙撃の結果：反撃は受けない。ただし相手にこちらの気配を悟られ、関係が悪くなる（友好度−6）。霊基は1より下がらない`, { factions: [f.id, t.id] });
  api.intelEvent(s, t, f, 'sense', { amount: 0.8 });
  frelAdd(s, f, t, -6);
}
/** 宝具で狙撃（与一。155節）：必中・1日1回・宝具の魔力・宝具を見られる */
export function npSnipe(s, f, t, api) {
  f._npSnipeDay = s.turn;
  const d = (shortestPath(s.map, f.location, t.location) || []).length - 1;
  api.log(s, 'narr', `${api.S(f)}が弓を引き絞り、祈るように目を閉じた。――南無八幡大菩薩。放たれた一矢は、${d}つ先の闇を一直線に裂いた。`, '宝具で狙撃（必中・1日1回）', { factions: [f.id, t.id] });
  HOOKS.snipeAt?.(s, f, t, api, { np: true });
}
export function assassinate(s, f, t, api) {
  const presence = f.sc.combat.presence;
  const watch = t.companion && t.companion.injured <= 0 ? 0.1 : 0;
  const p = HOOKS.vowGuard?.(s, t, f, api) ? 0 : assassinOdds(s, f, t); void presence; void watch; // シールダー：守りの誓い（英霊が割って入る＝暗殺は成らない）
  const vv = { ...api.varsOf(s, f, t, s.map.byId[t.location]) };
  if (s.rng.chance(p)) {
    t.masterAlive = false; t.mHp = 0;
    api.emit(s, DECISION_TALK.assassinOk, {}, vv, 'narr', `暗殺成功（${p}）`, { factions: [f.id, t.id] });
    api.becomeStray(s, t);
    if (isGood(f.servant)) api.bondChange(s, f, -4, '暗殺を命じられた', api);
  } else {
    api.emit(s, DECISION_TALK.assassinNg, {}, vv, 'narr', `暗殺失敗（${p}）`, { factions: [f.id, t.id] });
    api.intelEvent(s, t, f, 'sense', { amount: 1 });
    frelAdd(s, f, t, -10);
  }
}

// ---------- 特別な方針の行動（狙撃・暗殺・陣地構築・文献調査）：毎時間帯 ----------
export function specialPolicyActions(state, factions, api) {
  for (const f of factions) {
    if (!f.alive) continue;
    const P = state.phase === 'night';
    if (f.policy === '狙撃' && P) {
      const tn = canNpSnipe(f) && f._npSnipeDay !== state.turn && f.mana >= f.sc.mana.costs.np * 1.5 && f.sHp >= f.sMaxHp * 0.3 ? snipeTargets(state, f, SK155.npSnipeRange).find((x) => x.sc.power.value >= f.sc.power.value) : null; // NPCの与一：魔力に余裕があり、強い相手なら宝具で
      if (tn && state.rng.chance(0.6)) npSnipe(state, f, tn, api);
      else { const t = snipeTargets(state, f)[0]; if (t && state.rng.chance(0.6)) snipe(state, f, t, api); }
    }
    if (f.policy === '暗殺' && P) { const t = assassinTargets(state, f)[0]; if (t && state.rng.chance(0.35)) assassinate(state, f, t, api); }
    if (f.policy === '陣地構築' && f.location === f.home && !f.workshop) {
      f.workshop = true; f.fort = Math.max(1, f.fort || 0);
      api.emit(state, DECISION_TALK.workshop, {}, { ...api.varsOf(state, f, null, state.map.byId[f.location]) }, 'narr', '陣地：拠点の防御×1.25・魔力回復+3', { factions: [f.id] });
    }
    if (f.policy === '文献調査' && f.masterAlive) research(state, f, api);
  }
}
/** 文献調査：図書館（学園・図書館の区画）ならしっかり、それ以外はネットで。推理難度が下がる */
export function research(state, f, api) {
  const area = state.map.byId[f.location];
  const lib = area.type === '図書館' || area.tags.includes('学園');
  const roleMul = ROLES[f.master.role]?.research || 1;
  const amount = r2((lib ? DR.researchLibrary : DR.researchNet) * roleMul * (1 + f.master.prof.observe * 0.05));
  const targets = visibleEnemies(state, f).filter((t) => { const r = state.intel[f.id]?.[t.id]; return r && r.contacted && r.clues.length && !r.revealed; });
  api.emit(state, DECISION_TALK.research, { place: lib ? 'library' : 'net' }, { ...api.varsOf(state, f, null, area) }, 'narr', `文献調査（${lib ? '図書館' : 'ネット'}）：推理難度−${Math.round(amount * 100)}%（手がかりのある${targets.length}騎）`, { factions: [f.id] });
  for (const t of targets) {
    const r = state.intel[f.id][t.id];
    r.diffReduce = r2(Math.min(DR.researchMax, (r.diffReduce || 0) + amount));
    api.intelEvent(state, f, t, 'trace', { amount: 0.3 }); // 再計算を兼ねて少しだけ進む
  }
  if (lib && f.id === state.playerId) grailInsight(state, f, GRAIL.insight.libraryResearch, api, '図書館の古文書');
}

// ---------- 令呪 ----------
export function applySeal(state, f, order, api) {
  if (f.seals <= 0) return;
  f.seals--;
  api.sealMana(state, f, order === '魔力供給' ? 0.6 : undefined); // 令呪は魔力の塊：使えばマスターの魔力も戻る
  const vv = { ...api.varsOf(state, f, null, state.map.byId[f.location]), order: SEAL_ORDERS[order].label.replace(/（.*）/, '') };
  if (order === '強化') vv.order = sealSpeech(f.master, 'boost', `{{S:${f.id}}}`).replace(/^「令呪をもって命ずる――|」$/g, ''); // 言い回しはマスターの性格で（見せ場と同じ表）
  if (order === '自害') {
    api.emit(state, DECISION_TALK.sealSuicide, {}, vv, 'decision-done', '令呪：自害', { factions: [f.id] });
    f.sHp = 0; f.alive = false; api.becomeLone(state, f);
    return;
  }
  api.emit(state, DECISION_TALK.seal, {}, vv, 'decision-done', `令呪：${order}（残り${f.seals}画）`, { factions: [f.id] });
  if (order === '強化') { f.sealBoost = true; f.sHp = Math.min(f.sMaxHp, f.sHp + 25); }
  if (order === '回復') f.sHp = Math.min(f.sMaxHp, f.sHp + Math.round(f.sMaxHp * 0.5));
  if (order === '魔力供給') f.svMana = f.svManaMax; // 英霊の蓄えは満タン、マスターにも6割
  if (order === '転移') { f.location = f.home; f.split = null; } // 単独行動・別行動も終わる
  if (order === '宝具解放') f.forceNP = true;
  if (order === '服従') { f.obeyUntil = state.phaseIndex + 16; api.bondChange(state, f, -4, '令呪で服従させた', api); }
  if (order === '真名') { if (f.selfKnown === false) api.selfReveal(state, f, 'seal'); api.bondChange(state, f, -5, '令呪で名を言わせた', api); }
}

// ---------- 決戦 ----------
function offerDuel(s, f, t, api, venue = null) {
  if (!t?.masterAlive) return; // 主のいない陣営とは、決戦の約束を交わせない
  const area = venue || s.map.areas.slice().sort((a, b) => (LEYLINE[b.leyline].grade * 2 + b.visibility) - (LEYLINE[a.leyline].grade * 2 + a.visibility))[0];
  const vv = { ...api.varsOf(s, f, t, area) };
  api.emit(s, DECISION_TALK.duelOffer, {}, vv, 'decision-done', '', { factions: [f.id, t.id] });
  const th = thinkingOf(t.master);
  // 相手の陣地に乗り込むのは不利：誇り高い英霊・好戦的なマスターでも受けるとは限らない
  const atHome = !!venue && venue.id === f.home;
  const bold = isProud(t.servant) || th.key === '好戦的';
  const accept = t.masterAlive && (atHome ? s.rng.chance(bold ? 0.55 : th.key === '義理堅い' ? 0.3 : 0.15) : (bold || th.key === '義理堅い' || s.rng.chance(0.5)));
  if (atHome) api.log(s, 'narr', `決戦の地として、${f.master.name}は自らの陣地――${area.name}を指定した。`, `自分の陣地での決戦：相手は受けにくい（見込み${Math.round((bold ? 0.55 : th.key === '義理堅い' ? 0.3 : 0.15) * 100)}%）`, { factions: [f.id, t.id] });
  if (accept) {
    s.duel = { a: f.id, b: t.id, area: area.id, at: s.phaseIndex };
    api.emit(s, DECISION_TALK.duelAccept, {}, vv, 'narr', `決戦の地：${area.name}（次の夜に、撤退なしで戦う）`, { factions: [f.id, t.id] });
  } else api.emit(s, DECISION_TALK.duelRefuse, {}, vv, 'narr', '', { factions: [f.id, t.id] });
}
/** 決戦の約束：当事者は決戦の地へ向かう（夜に同じ場所にいれば必ず戦う） */
export function duelGathering(state, api) {
  const d = state.duel; if (!d) return;
  const a = state.factions.find((x) => x.id === d.a); const b = state.factions.find((x) => x.id === d.b);
  if (!a?.alive || !b?.alive) { state.duel = null; return; }
  for (const f of [a, b]) {
    if (f.location === d.area) continue;
    const p = shortestPath(state.map, f.location, d.area);
    if (p && p.length > 1) f.location = p[1];
  }
  if (d.final && state.phase === 'night') for (const f of [a, b]) { f.location = d.area; if (f.activity === '睡眠') f.activity = '戦争'; } // 最後の二騎：この夜、必ず落ち合う
  if (a.location === d.area && b.location === d.area && state.phase === 'night' && !d.announced) {
    d.announced = true;
    api.emit(state, DECISION_TALK.duelStart, {}, { ...api.varsOf(state, a, b, state.map.byId[d.area]) }, 'narr', '決戦：撤退なし', { factions: [a.id, b.id] });
  }
}
export const isDuelPair = (state, a, b) => !!state.duel && [a.id, b.id].includes(state.duel.a) && [a.id, b.id].includes(state.duel.b) && a.location === state.duel.area;

// ---------- 聖杯 ----------
export function initGrail(rng) {
  return { contaminated: rng.chance(GRAIL.contaminatedChance), insight: {}, known: {} };
}
/** 主人公が聖杯の真実に近づく（手がかりが溜まると汚染の有無が判明） */
export function grailInsight(state, f, amount, api, src = '') {
  const g = state.grail; if (!g || g.known[f.id]) return;
  g.insight[f.id] = r2((g.insight[f.id] || 0) + amount);
  if (f.id === state.playerId) (state.chatClues ||= {}).clueGrail = state.turn; // 相談のヒント
  if (f.id === state.playerId) api.log(state, 'system', `聖杯の真実への手がかり：${src} +${amount}（${g.insight[f.id]}/${GRAIL.insightNeed}）`, '', { factions: [f.id] });
  if (g.insight[f.id] >= GRAIL.insightNeed) {
    g.known[f.id] = true;
    api.emit(state, g.contaminated ? GRAIL_TALK.truthDirty : GRAIL_TALK.truthClean, {}, { Am: f.master.name }, 'unlock', `聖杯の真実：${g.contaminated ? '汚染されている' : '正常'}`, { factions: [f.id] });
  }
}
/** 1日ごと：キャスターや観察に長けた役職は、聖杯の歪みに気づきやすい */
export function grailDaily(state, api) {
  const f = me(state); if (!f?.masterAlive) return;
  if (f.alive && f.servant.class === 'キャスター') grailInsight(state, f, GRAIL.insight.casterPerDay, api, 'キャスターの見立て');
  if (['魔術協会の研究者', '土地の管理者'].includes(f.master.role)) grailInsight(state, f, GRAIL.insight.observeRole, api, '役職の知見');
}
/** 終結時：主人公が勝ったら聖杯の扱いを選ぶ。他陣営が勝って聖杯が汚染されていれば災厄 */
export function grailEnding(state, api) {
  const g = state.grail; if (!g) return;
  const f = me(state);
  if (f && state.winner === f.id && f.masterAlive) { state.pendingDecision = null; state.decQueue = [{ kind: 'grailEnd' }]; activateDecision(state, api); }
  else if (state.winner && g.contaminated) api.emit(state, GRAIL_TALK.otherWinsDirty, {}, {}, 'narr', '聖杯は汚染されていた', {});
}

// ---------- 選択（サブメニュー）の登録 ----------
registerChoice('sealOrder', {
  build: (state) => {
    const f = me(state);
    return { title: '令呪を使う', text: `令呪は残り${f.seals}画。何を命じる？`, options: [...Object.entries(SEAL_ORDERS).map(([k, o]) => ({ key: k, label: o.label, desc: o.desc })), { key: 'cancel', label: 'やめておく', desc: '' }] };
  },
  resolve: (state, d, key, api) => { if (key !== 'cancel') applySeal(state, me(state), key, api); },
});
registerChoice('overseerVisit', {
  build: (state) => {
    const f = me(state); const o = state.overseer;
    return { title: `監督役 ${o.name}との面会`, text: '何を話す？', options: [
      { key: 'info', label: `情報を買う（魔力−${DR.overseerInfoCost}）`, desc: '霊器盤の情報：他陣営の居場所と、英霊の手がかり' },
      { key: 'grail', label: '聖杯について尋ねる', desc: '聖杯の状態について手がかりが得られる（監督役が正直とは限らない）' },
      { key: 'bounty', label: '討伐令を申請する', desc: '騒ぎを起こしている陣営への討伐令を求める' },
      ...(f.alive ? [] : [{ key: 'protect', label: '保護を求める', desc: '教会に保護され、聖杯戦争から退場する' }]),
      ...(HOOKS.overseerOptions ? HOOKS.overseerOptions(state, f) : []),
      { key: 'leave', label: '何も言わずに帰る', desc: '' }] };
  },
  resolve: (state, d, key, api) => {
    const f = me(state); const o = state.overseer;
    if (key === 'info' && f.mana >= DR.overseerInfoCost) {
      f.mana -= DR.overseerInfoCost;
      const ts = state.rng.shuffle(visibleEnemies(state, f)).slice(0, 2);
      for (const t of ts) { state.disclosed[f.id][t.id] = true; api.intelEvent(state, f, t, 'exchange', { amount: 1 }); }
      api.log(state, 'overseer', `${o.name}は霊器盤を一瞥し、${ts.map((t) => t.servant.class).join('と')}の陣営の居場所を教えた。`, '霊器盤：居場所の開示＋手がかり', { factions: [f.id] });
      if (o.pattern !== '中立' && o.active !== false) { o.suspicion[f.id] = (o.suspicion[f.id] || 0) + 1; (o.signs ||= []).push({ at: state.phaseIndex, key: 'visit', note: '' }); }
    }
    if (key === 'grail') {
      const honest = o.pattern === '中立';
      api.log(state, 'overseer', honest ? `「聖杯の状態ですか。……正直に申し上げましょう。${state.grail.contaminated ? '近年の記録には、不穏な歪みが見られます' : '歪みは確認されていません'}」` : '「聖杯は万能の願望機です。何も心配はいりませんよ」――その笑みは、どこか作り物めいていた。', honest ? '監督役は正直に答えた' : '監督役ははぐらかした', { factions: [f.id] });
      grailInsight(state, f, honest ? GRAIL.insight.overseerAsk : 1, api, '監督役の言葉');
    }
    if (key === 'bounty') {
      const worst = visibleEnemies(state, f).sort((x, y) => (o.warnings[y.id] || 0) - (o.warnings[x.id] || 0))[0];
      const okToIssue = worst && (o.warnings[worst.id] || 0) >= 1 && (o.bountyCount || 0) < bountyMaxOf(o) && !o.bounty;
      if (okToIssue) {
        o.bounty = { target: worst.id, until: state.phaseIndex + OVERSEER.bountyTurns * PPD, unfair: false }; o.bountyCount = (o.bountyCount || 0) + 1;
        api.emit(state, overseerTalk(o, 'bounty'), {}, { O: o.name, T: o.title || '', A: worst.servant.class, Am: worst.master.name }, 'overseer', '討伐令（主人公の申請）', {});
      } else api.log(state, 'overseer', `「申し訳ありませんが、今は討伐令を出す理由がありません」`, '申請は退けられた', { factions: [f.id] });
    }
    if (HOOKS.overseerResolve) HOOKS.overseerResolve(state, f, key, api);
    if (key === 'protect') { f.retired = true; api.emit(state, OVERSEER_TALK.protect, {}, { O: o.name, Am: f.master.name }, 'overseer', '退場（教会の保護下へ）', { factions: [f.id] }); }
  },
});
registerChoice('grailEnd', {
  build: (state) => {
    const f = me(state); const g = state.grail;
    return { title: '聖杯の前で', text: `黄金の杯が、${f.master.name}の前に降りてきた。${g.known[f.id] ? (g.contaminated ? 'この聖杯は汚染されている――あなたはそれを知っている。' : 'この聖杯は正常だ。') : '聖杯の状態は分からない。'}どうする？`,
      options: [{ key: 'wish', label: '願いを叶える', desc: f.master.wish || '' }, ...(f.alive ? [{ key: 'incarnate', label: 'サーヴァントを受肉させる', desc: f.servant.wish ? `英霊の願い：${f.servant.wish}` : '' }] : []), { key: 'destroy', label: '聖杯を破壊する', desc: '誰の願いも叶わない' }] };
  },
  resolve: (state, d, key, api) => {
    if (HOOKS.grailConfront?.(state, key, api)) return; // 監督役が聖杯の前に立ちはだかる（finale.js。対峙の後に grailApply）
    grailApply(state, key, api);
  },
});
/** 聖杯の扱いを決める（結末の文） */
export function grailApply(state, key, api) {
    const f = me(state); const g = state.grail; const vv = { ...api.varsOf(state, f, null, state.map.byId[f.location]) };
    const T = key === 'wish' ? (g.contaminated ? GRAIL_TALK.wishDirty : GRAIL_TALK.wishClean) : key === 'incarnate' ? (g.contaminated ? GRAIL_TALK.incarnateDirty : GRAIL_TALK.incarnate) : (g.contaminated ? GRAIL_TALK.destroyDirty : GRAIL_TALK.destroyClean);
    state.grailResult = key;
    api.emit(state, T, {}, vv, 'ending', `結末：${{ wish: '願いを叶えた', incarnate: '受肉', destroy: '聖杯の破壊' }[key]}（聖杯は${g.contaminated ? '汚染されていた' : '正常だった'}）`, {});
}
registerChoice('endgame', {
  build: (state) => {
    const f = me(state); const foes = visibleEnemies(state, f);
    return { title: '残る陣営はわずか', text: `残る敵は${foes.length}陣営。最後の局面をどう迎える？`, options: [
      ...foes.filter((t) => t.masterAlive && !t.retired).map((t) => ({ key: `duel:${t.id}`, label: `${t.master.name}に決戦を申し込む`, desc: '示し合わせた場所で、撤退なしで決着をつける' })),
      { key: 'wait', label: '他の陣営が潰し合うのを待つ', desc: 'しばらく温存' },
      { key: 'later', label: '今は決めない', desc: '「決断」タブからいつでも決戦を申し込める' }] };
  },
  resolve: (state, d, key, api) => {
    const f = me(state);
    if (key.startsWith('duel:')) offerDuel(state, f, state.factions.find((x) => x.id === key.slice(5)), api);
    if (key === 'wait') state.waitUntil = state.phaseIndex + PPD;
  },
});

export { COMBAT };
