// =============================================================
// engine.js — 聖杯戦争コアエンジン（昼夜進行・行動・遭遇・戦闘・魔力）
// DOMには一切触れない。state（ただのオブジェクト）を受け取り、書き換えるだけ。
// =============================================================
import { RNG } from './rng.js';
import { normalizeMaster, normalizeServant } from './parser.js';
import { generateStage } from './stagegen.js';
import { createOverseer, overseerPhase, revealIfEndgame, bountyTarget, overseerTalk, hierophantContract, OVERSEER_HOOKS } from './overseer.js';
import { queueDecision, activateDecision, registerChoice, scanDecisions, resolveDecision as resolveDecisionCore, npcContractTalk, maybeRivalDecision, CHOICE_HOOKS } from './choices.js';
import { evaluatePact } from './diplomacy.js';
import { CLIMATES } from '../data/geo.js';
import { generateMap, shortestPath, assignHomes } from './mapgen.js';
import { computeServant, computeMaster, applyBalance, humanVsServantGap, humanSurviveChance, r2, clamp } from './calc.js';
import { pickTemplate, render, resolveRelation, speak, servantLog, describeArea, inferToneTags, secondOf, muteSpeech, writeSpeech, politeSpeech, isPoliteServant, isBerserkServant, masterSpeech, isMasterVoiceServant } from './dialogue.js';
import { NARRATION, COMPANION_DIALOGUE } from '../data/templates.js';
import { PHASE, LEYLINE, LOCATION_TAG_RULES, POLICIES, PERSONALITY_POLICY_WEIGHTS, COMBAT, INTEL, INTEL_POLICIES, STRATEGY } from '../data/rules.js';
import { strategyPolicies } from './strategy.js';
import * as MY from './mystic.js';
import * as FT from './fate.js';
import { makePartner, makeNpcPartners, partnerIntro } from './partner.js';
import * as ART from './arts.js';
import { ensureDeduction, initIntel, gainIntel, stageOf, revealMods, companionActive, companionParam } from './intel.js';
import { initialBond, bondTier, initFactionRel, frelAdd, frelGet, isProud, factionTier, pactOf, servantTaste, sankoRei } from './bond.js';
import { bondChange, policyTaste, dailyTalk, factionMeet, flushBond } from './social.js';
import { diplomacyPhase, assistantsFor, coopMul, threatOf } from './diplomacy.js';
import { DIPLO, SUMMON_TALK } from '../data/talk.js';
import { DEDUCE } from '../data/talk.js';
import { BOND, FACTION_REL, FREL_COMBAT, PACT, MELEE, AGE, ageGroupOf, SPIRIT, DISTURB, SUMMON, ORIGIN, OVERSEER, DECISION, SLOTS, PPD, ENCOUNTER_CHOICE, ACTIVITY, MANA2, NP_FUEL, FUEL_GRADE, ROLES, DECISION_RULES } from '../data/rules.js';
import { decideActivity, endOfSlot as lifeEndOfSlot, fatiguePenalty, hasDailyLife } from './life.js';
import { unlockDecisions as unlockDecisionsCore, isSpecialPolicyAllowed, specialPolicyActions as specialPolicyCore, duelGathering as duelGatheringCore, grailEnding as grailEndingCore, isDuelPair, initGrail, grailDaily, executeDecision as executeDecisionCore, decisionStatus, decisionTargets, TIME_DECISIONS, groupOf } from './decisions.js';
import { ITEMS } from '../data/equipment.js';
import { classMod, classProfileText } from './classes.js';
import { MONOLOGUE, ENCOUNTER_BANTER, ROLE_TALK, DECISION_TALK } from '../data/talk.js';
import { OVERSEER_TALK } from '../data/talk.js';
import { pairKey } from './bond.js';
import * as D from './drama.js';
import * as FMN from './formation.js';
import * as CHAT from './chat.js';
import * as MSH from './masterSheet.js';
import * as EQ from './equipment.js';
import * as CA from './classActs.js';
import * as GD from './guide.js';
import * as CH from './chapter.js';
import { closingLines, closingKind } from './closing.js';
import * as NR from './narrator.js';
import { situationTalk } from './situation.js';
import * as BR from './bridge.js';
import { svSceneTalk } from './svScene.js';
import { pickScene } from './scenes.js';
import * as DEDUCE_CARDS from '../data/scenes/deduce.js';
import * as SV_STANCE from '../data/scenes/svStance.js';
import { uniqueScene } from './svUnique.js';
import * as SV_SENSE from '../data/scenes/svSense.js';
import * as W from './world.js';
import './together.js'; // 決断「英霊と語らう」
import * as LU from './lure.js';
import * as SF from './skillFx.js';
import * as SB from './sealBoost.js';
import * as MB from './miseba.js';
import * as CMD from './command.js'; // 指揮（戦術・連携）
import * as SIG from './signature.js';
import * as EG from './endgame.js';
import * as WM from './warmth.js';
import * as DTR from './detour.js';
import * as NAT from './nature.js'; // 日常の寄り道（作者 OK 12-17）
import * as PER from './persona.js'; // 人物のにじみ 段階B
import * as PPL from './personaPlan.js'; // 人物のにじみ 段階C（生い立ちのかけら）
import * as VET from './veteran.js';
import * as INF from './infiltrate.js';
import * as SN from './sniper.js';
import { HOOKS as DEC_HOOKS } from './decisions.js';
DEC_HOOKS.canSabotage = (f) => SIG.canSabotage(f);
DEC_HOOKS.snipeAt = (...a) => SN.snipeAt(...a); // 狙撃（決断）の本体は sniper.js
import * as UQ from './uniques.js';
import * as LV from './live.js';
import * as SO from './solo.js';
import * as SG from './siege.js';
import * as RM from './reminisce.js';
import { PACT_HOOK } from './bond.js';
import * as EP from './epilogue.js';
import { initArcana, hasArcana, drawArcana } from './arcana.js';
import * as RL from './ruler.js';
import './showman.js'; // 裁定の流儀「興行」（バーナム）
import * as AX from './arcanaFx.js';
import { policyBias, recordPolicyWeights } from './policyBias.js';
import * as ST from './stalemate.js';
import * as WY from './way.js';
import * as PR from './pressure.js';
import * as VW from './vow.js';
import * as WI from './wish.js';
import * as TN from './turn.js';
import * as SC from './skillcheck.js'; // 技能チェック「逃げる」
import * as RP from './repair.js'; // 霊基の修復に専念する（DESIGN.md 123節）
import { CROSSING } from '../data/rules.js';
import * as ACT from './act.js'; // 物語の背骨：幕（Ver.0.50.0 S1）
import * as NT from './night.js'; // 眠る夜の場面（Ver.0.50.0 S4-A）
import * as TALK3 from './talkStage.js'; // 話し合いの段階（12-22）
import * as MEET from './meet.js'; // 遭遇を出来事に（Ver.0.50.0 S4-B）
import * as CX from './climax.js'; // 最高潮の回収（Ver.0.50.0・CLIMAX_DRAFT）
import * as STC from './stance.js'; // 日常の構えと転機（Ver.0.50.0・AUTO_LIFE_DRAFT）
import * as EC from './extraClass.js'; // エクストラクラスと大アルカナ「21 世界」（ARCANA_DRAFT 第6節）
import * as VS from './vessel.js'; // 大アルカナ「2 女教皇」（ARCANA_DRAFT 第5節）
import * as HM from './hermit.js'; // 大アルカナ「9 隠者」（ARCANA_DRAFT 第1節）
import * as MOT from './motive.js'; // 監督役の真意（監督役の拡張 段階②。drama.js の HOOKS の後に包む）
import * as CRS from './crossing.js'; // 監督役との三幕の交錯（段階③）
import * as FIN from './finale.js'; // 監督役の終盤の出方と結末（段階⑤）
import './bountyTalk.js'; // 討伐令の交渉（段階⑥）
import './prep.js'; // 決断をまとめる：支度を整える・拠点を固める（Ver.0.50.0・PREP_DRAFT。決断を登録した後に）
import * as INV from './invite.js';
import { MEET as MEET_RULES } from '../data/meet.js';
import { CROSSING_TEXT } from '../data/repair.js';
import { FAMILIAR as FAMILIAR_RULES } from '../data/drama.js';
const FAMILIAR_BOOST = FAMILIAR_RULES.policyBoost;

// ---------- ゲーム生成 ----------
/**
 * @param {{servants, masters, locations}} data 正規化済みデータ
 * @param {{seed, balance, areaCount, playerFactionId}} opt
 */
export function createGame(data, opt = {}) {
  const seed = String(opt.seed ?? 'MIDNIGHT');
  const root = new RNG(seed);
  const warnings = [];
  { const wp = EC.worldPlan(data, opt, seed, RL.rulerSwapPlan(data, opt, seed)); if (wp) data = { ...data, servants: wp.servants }; } // 21 世界：1騎がエクストラクラスの霊基で（データの写しを書き換える）

  // 1) サーヴァントの数値計算（＋バランス補正）
  const sCalcs = data.servants.map(computeServant);
  applyBalance(sCalcs, opt.balance || 'soft');
  const sCalcById = Object.fromEntries(sCalcs.map((c) => [c.id, c]));
  // 真名推理データの既定値を補う（仮称・推理難度・手がかり など）
  data.servants.forEach((s) => ensureDeduction(s, sCalcById[s.id]));
  // 霊格（存在の格）：強さ重み・宝具ランク・神性などから。騒乱の起こしやすさに効く
  for (const s of data.servants) {
    const c = sCalcById[s.id]; const has = (t) => s.traits.includes(t);
    c.spirit = r2(c.power.value * SPIRIT.perPower + (s.stats.np || 0) * SPIRIT.perNpRank + (has('神性') ? SPIRIT.divine : 0) + (has('魔性') ? SPIRIT.demonic : 0) + (has('竜種') ? SPIRIT.dragon : 0));
    s._spirit = c.spirit; // 知名度の自動判定に使う
  }
  // 年齢層による練度の補正（元データは書き換えず、基準値から毎回計算し直す）
  const prepMaster = (m) => {
    m.profBase ||= { ...m.prof };
    m.ageGroup = ageGroupOf(m.age);
    const mods = (m.ageGroup && AGE.mods[m.ageGroup]) || {};
    const rmods = ROLES[m.role]?.prof || {}; // 役職のボーナス
    m.prof = Object.fromEntries(Object.entries(m.profBase).map(([k, v]) => [k, Math.max(0.5, v + (mods[k] || 0) + (rmods[k] || 0))]));
    m.artBase ||= { art: m.art || null, apt: m.artApt ?? null, xp: m.artXp || 0 }; // 武術は遊ぶたびに元のデータから（戦いで開花・上達しても元データは変えない）
    m.art = m.artBase.art ? { ...m.artBase.art } : null; m.artApt = m.artBase.apt; m.artXp = m.artBase.xp; m._artHint = false;
    ART.ensureArtApt(m); // 武術の素養（書いていなければ体術から）
  };
  for (const m of data.masters) prepMaster(m);

  // 2) 陣営 = マスター×サーヴァント の組
  //    出自「はぐれ」の英霊はマスター不在で、「サーヴァント: なし」のマスターは英霊不在で参加する
  const isNone = (v) => /^(なし|無し|none|-)$/i.test(String(v || '').trim());
  const servantsLeft = data.servants.filter((s) => s.status !== 'はぐれ');
  const rulerSwap = RL.rulerSwapPlan(data, opt, seed); // 大アルカナ「審判」：NPCの1枠がルーラーに（主人公がルーラーなら入れ替えない）
  const factions = [];
  const makeFaction = (m, s, sc) => {
    const mc = computeMaster(m);
    factions.push({
      id: `F${factions.length + 1}`,
      master: m, servant: s, mc, sc,
      sHp: sc.combat.maxHp, sMaxHp: sc.combat.maxHp,
      mHp: mc.maxHp, mMaxHp: mc.maxHp,
      mana: mc.manaMax, manaMax: mc.manaMax,
      seals: m.seals,
      alive: true, masterAlive: true,
      location: null, home: null, visited: [],
      policy: '偵察', policySource: 'AI',
      tags: [],
      record: { battles: 0, kills: 0 },
      lastBattleAt: -99,
      companion: null,
      fatigue: ACTIVITY.useFatigue ? 20 : 0, activity: '戦争', neglectToday: 0,
    });
    const nf = factions[factions.length - 1];
    // 英霊の魔力の蓄え（魔力ステータス・単独行動で増える）
    const solo = s.skills.find((k) => k.name.includes('単独行動'))?.value || 0;
    nf.svManaMax = Math.round(MANA2.reserveBase + (s.stats.mag || 0) * MANA2.reservePerMag + solo * MANA2.reserveSolo);
    nf.svMana = nf.svManaMax;
    // 役職のボーナス（最大魔力）
    const R = ROLES[m.role];
    if (R?.mana) { nf.manaMax += R.mana; nf.mana += R.mana; }
    return nf;
  };
  // 契約者不在を表すための空のデータ（表示や計算が壊れないように）
  const stubServant = () => { const sv = normalizeServant({ 真名: '（未契約）', クラス: '未契約', パラメータ: '筋力E 耐久E 敏捷E 魔力E 幸運E 宝具E' }); ensureDeduction(sv, computeServant(sv)); return sv; };
  data.masters.forEach((m) => {
    if (isNone(m.servantId)) {
      const sv = stubServant(); const sc = computeServant(sv); sc.spirit = 0;
      const f = makeFaction(m, sv, sc);
      f.alive = false; f.sHp = 0; f.tags.push('脱落マスター'); f.loneSince = 0; f.summon = null;
      return;
    }
    // 検証用：組み合わせの入れ替え（opt.pairing = { マスターID: サーヴァントID }）
    const want = rulerSwap?.masterId === m.id ? rulerSwap.servantId : opt.pairing?.[m.id] || m.servantId; // 大アルカナ「審判」：この枠がルーラーに入れ替わる
    let s = servantsLeft.find((x) => x.id === want);
    if (!s) {
      s = servantsLeft.find((x) => x.class !== 'ルーラー'); // ルーラーは、選んだ時か「審判」の時だけ
      if (s && m.servantId) warnings.push(`${m.name} の契約先「${m.servantId}」が見つからず、${s.name} と組ませました`);
    }
    if (!s) { warnings.push(`${m.name} に割り当てるサーヴァントがいません（陣営から除外）`); return; }
    servantsLeft.splice(servantsLeft.indexOf(s), 1);
    makeFaction(m, s, sCalcById[s.id]);
  });
  // はぐれサーヴァント（マスター不在で始まる）
  data.servants.filter((s) => s.status === 'はぐれ').forEach((s) => {
    const m = normalizeMaster({ ID: `nomaster_${s.id}`, 名前: '（契約者なし）', 性格: '標準', 魔術回路: '質E 量E' });
    m.prof = { ...m.prof }; m.profBase = { ...m.prof };
    const f = makeFaction(m, s, sCalcById[s.id]);
    f.masterAlive = false; f.mHp = 0; f.mana = 0; f.seals = 0; f.tags.push('はぐれ'); f.summon = null;
  });
  // 大アルカナ「5 教皇」：監督役が初めから英霊を1騎隠し持つマスター（OVERSEER_DRAFT 6-10。2026-12-13 作者OK）
  //   今回出ていない英霊から（クラスが被らないものを先に）。監督役が決まった後に、監督役をマスターにする（hierophantContract）
  if (drawArcana(seed, opt.arcanaForce).ids.includes('hierophant')) {
    const usedCls = new Set(factions.map((f) => f.servant.class));
    const pool = servantsLeft.filter((x) => x.class !== 'ルーラー' && sCalcById[x.id]);
    const s = pool.find((x) => !usedCls.has(x.class)) || pool[0];
    if (s) {
      servantsLeft.splice(servantsLeft.indexOf(s), 1);
      const m = normalizeMaster({ ID: 'overseer_master', 名前: '（監督役）', 性格: '標準', 魔術回路: '質C 量C' });
      m.prof = { ...m.prof }; m.profBase = { ...m.prof };
      const f = makeFaction(m, s, sCalcById[s.id]);
      f.hidden = true; f.ovReserve = true; f.summon = null; f.tags.push('潜伏中');
    }
  }
  // 大アルカナ「9 隠者」：身を隠した陣営がもう1つ（ARCANA_DRAFT 第1節。2026-12-13 作者OK）。教皇とは同じ回に出ない
  if (drawArcana(seed, opt.arcanaForce).ids.includes('hermit')) {
    const hp = HM.hermitPick(seed, servantsLeft, new Set(factions.map((f) => f.servant.class)), sCalcById);
    if (hp) {
      servantsLeft.splice(servantsLeft.indexOf(hp.s), 1);
      prepMaster(hp.m);
      const f = makeFaction(hp.m, hp.s, sCalcById[hp.s.id]);
      f.hidden = true; f.hermit = true; f.tags.push('潜伏中');
    }
  }
  // 同行者（NPC）をマスターに付ける
  (data.companions || []).forEach((c) => {
    const f = factions.find((x) => x.master.id === c.masterId);
    if (!f) { warnings.push(`同行者「${c.name}」の同行先「${c.masterId}」が見つかりません`); return; }
    f.companion = { data: c, injured: 0 };
  });
  if (servantsLeft.length) warnings.push(`マスターのいないサーヴァント: ${servantsLeft.map((s) => s.name).join('、')}（今回は不参加）`);

  // 3) マップ生成と初期配置（マップ用の乱数は戦闘用と分ける）
  // 舞台：ランダム生成（既定）か、設定テキストのロケーションか
  const mapMode = opt.mapMode || 'random';
  const landmarkIds = new Set(data.masters.map((m) => m.homeId).filter(Boolean));
  // マスターの家名が入った拠点（「霧島邸」など）は名前を残し、それ以外はこの街の地名で付け直す
  const surnames = data.masters.map((m) => m.name.split(/\s/)[0]).filter((x) => x.length >= 2);
  const landmarks = data.locations.filter((l) => landmarkIds.has(l.id) || l.required)
    .map((l) => ({ ...l, keepName: surnames.some((sn) => l.name.includes(sn)) }));
  const map = mapMode === 'preset' || !data.locations
    ? generateMap(root.fork('map'), data.locations, { areaCount: opt.areaCount })
    : generateStage(root.fork('stage'), { areaCount: opt.areaCount, landmarks });
  const homes = assignHomes(root.fork('placement'), map, factions);
  // 土地の管理者は、拠点の霊地が一段強い
  for (const f of factions) {
    const R = ROLES[f.master.role];
    const h = map.byId[homes[f.id]];
    if (R?.homeLey && h && h.leyline !== '大霊地') { h.leyline = ['通常', '小霊地', '中霊地', '大霊地'][Math.min(3, ['通常', '小霊地', '中霊地', '大霊地'].indexOf(h.leyline) + R.homeLey)]; }
  }
  factions.forEach((f) => { f.home = homes[f.id]; f.location = homes[f.id]; f.visited = [f.location]; });
  map.areas.forEach((a) => { a.traces = []; }); // 戦場の痕跡
  // 主従の絆（属性・願い・性格×口調の相性から）
  const bondRng = root.fork('bond');
  const summonRng = root.fork('summon');
  factions.forEach((f) => {
    const b = initialBond(f.master, f.servant, bondRng);
    // 召喚形式：設定が無ければ、巻き込まれ→偶発、名門・研究者は触媒が多め
    if (f.summon === undefined) {
      const st = f.master.summon && SUMMON.types[f.master.summon] ? f.master.summon
        : f.master.origin === '巻き込まれ' ? '偶発召喚'
          : (() => { const w = f.master.affilTags?.includes('名門魔術家') ? SUMMON.autoWeights.名門魔術家 : SUMMON.autoWeights[f.master.personality] || SUMMON.autoWeights.default; return summonRng.weighted(Object.entries(w), ([, v]) => v)[0]; })();
      f.summon = st;
    }
    const ST = SUMMON.types[f.summon];
    if (ST) {
      const extra = ST.bond + (ST.rand ? Math.round(summonRng.range(-ST.rand, ST.rand)) : 0);
      if (extra) { b.value += extra; b.breakdown.push([`召喚(${f.summon})`, extra]); }
    }
    if (f.master.origin === '巻き込まれ') { b.value += ORIGIN.巻き込まれ.bondTemper; b.breakdown.push(['巻き込まれ（守ってやらねば）', ORIGIN.巻き込まれ.bondTemper]); }
    f.selfKnown = !ST || ST.knowName || f.servant.deduction.nameDeclare === '積極' && f.summon !== '偶発召喚';
    f.bond = b.value; f.bondCompat = b.compat; f.bondInit = b.breakdown; f.wishKind = b.wishKind;
    f.know = { fav: [], hate: [], hobby: [], affil: false }; // マスターが知っている英霊の好み
    f.svKnow = { hobby: false, affil: false };               // 英霊が知っているマスターのこと
  });
  const fr = initFactionRel(factions, root.fork('relation'));

  const state = {
    seed, turn: 1, phase: 'day', over: false, winner: null,
    map, factions, log: [], warnings,
    rng: root.fork('sim'),
    playerId: (opt.playerMasterId && factions.find((f) => f.master.id === opt.playerMasterId)?.id) || (opt.playerFactionId && factions.find((f) => f.id === opt.playerFactionId) ? opt.playerFactionId : factions[0]?.id),
    config: { balance: opt.balance || 'soft', mapMode, difficulty: opt.difficulty || '普通' },
    climate: CLIMATES[map.stage.climate] || {},
    intel: initIntel(factions),
    frel: fr.rel, frelWhy: fr.why,               // 陣営の友好度
    disclosed: Object.fromEntries(factions.map((f) => [f.id, {}])), // 拠点の開示
    pacts: {},                                    // 協定（休戦・同盟・共闘）：ペア → { type, until, target }
    betrayal: {},                                 // 裏切り：裏切った陣営 → 狙う相手（次の戦闘で奇襲）
    pactCooldown: {},                             // 協定の再交渉までの待ち
    affilKnown: Object.fromEntries(factions.map((f) => [f.id, {}])), // 他陣営マスターの所属を知っているか
    phaseIndex: 0, slotIdx: 0, slot: SLOTS[0].key, stage: 'A',
    grail: initGrail(root.fork('grail')),
    servantById: Object.fromEntries(factions.map((f) => [f.servant.id, f.servant])), // 再契約後も過去ログの名前を正しく出すため
  };
  for (const f of factions) { D.initWill(f); f.fix = {}; f.familiars = []; f.fort = 0; }
  state.aff = {}; state.seen = {}; state.track = {};
  initArcana(state, opt.arcanaForce); // 大アルカナの抽選と対象（専用の乱数なので、ほかの展開は変わらない）
  RL.initRuler(state, api); // ルーラー（裁定者）がいれば、違反の記録を始める（β-1）。令呪のない依代の契約
  makePartner(state, root.fork('partner')); // 運命「相棒」：主人公に同行者を作る（専用の乱数なので、ほかの展開は変わらない）
  makeNpcPartners(state, root.fork('partnerNpc')); // 敵のマスターにも確率で相棒（data/partner.js PARTNER_NPC）
  AX.arcanaSetup(state, root.fork('arcanaFx')); // 大アルカナの効果：強さ・友好度・同盟・聖杯・同行者（P3-2）
  VS.setupVessel(state, root.fork('vessel'), api); // 2 女教皇：器の少女（専用の乱数）
  EC.worldIntro(state, api); // 21 世界：エクストラクラスの英霊（主人公なら場面、NPCなら噂）
  ACT.initAct(state, api); // 第一幕の見出し（プロローグの前に）
  { const pf = factions.find((f) => f.id === state.playerId); if (pf?.masterAlive) D.prologue(state, pf, api); }
  log(state, 'header', `聖杯戦争、開幕 ― シード「${seed}」`, `エリア数 ${map.areas.length} / 陣営数 ${factions.length} / バランス補正 ${state.config.balance} / 舞台 ${map.stage.archetype}・${map.stage.climate}`);
  log(state, 'stage', map.stage.desc, `接続 ${map.edges.length}本：${Object.entries(map.edges.reduce((o, e) => ({ ...o, [e.type]: (o[e.type] || 0) + 1 }), {})).map(([k, v]) => `${k}${v}`).join(' ')}`);
  factions.forEach((f) => {
    if (f.ovReserve || f.hermit) return; // 教皇：監督役の隠れた陣営／隠者の陣営は、開幕では語らない
    const a = map.byId[f.location];
    if (!f.alive) { log(state, 'narr', `${f.master.name}は、サーヴァントを持たないまま聖杯戦争に身を投じた。手の甲には令呪が${f.seals}画。`, '出自：英霊を失ったマスター（再契約を探す）', { factions: [f.id], area: a.id }); return; }
    if (!f.masterAlive) { log(state, 'narr', `主を持たない英霊――${S(f)}が、${a.name}を彷徨っている。`, '出自：はぐれサーヴァント（契約者を探す）', { factions: [f.id], area: a.id }); return; }
    if (SUMMON_TALK.scene[f.summon] && (f.id !== state.playerId || f.summon === '聖杯の選定')) emit(state, SUMMON_TALK.scene[f.summon], {}, { ...varsOf(state, f, null, a), catalyst: f.master.catalyst || '古びた聖遺物' }, 'narr', `召喚形式：${f.summon}（${SUMMON.types[f.summon].label}）／真名を${f.selfKnown ? '知っている' : 'まだ知らない'}${f.master.origin !== '正規' ? ` ／ 出自：${f.master.origin}` : ''}`, { factions: [f.id], area: a.id });
    log(state, 'narr', `${f.master.name}は${a.name}に拠点を構えた。傍らには${f.servant.class}の英霊。`,
      `強さ重み ${f.sc.power.value} / 魔力消費重み ${f.sc.mana.value} / 練度 ${f.mc.proficiency}`, { factions: [f.id], area: a.id });
    if (f.master.role && ROLES[f.master.role]) {
      const R = ROLES[f.master.role];
      const bonus = [...Object.entries(R.prof || {}).map(([k, v]) => `${{ magic: '魔術', scheme: '策謀', ambush: '奇襲', terrain: '環境利用', body: '体術', observe: '観察' }[k]}+${v}`), R.mana ? `最大魔力+${R.mana}` : '', R.regen ? `魔力回復+${R.regen}` : '', R.homeLey ? '拠点の霊地+1段' : '', R.research ? `文献調査×${R.research}` : '', R.rumor ? `噂集め×${R.rumor}` : ''].filter(Boolean).join('・');
      emit(state, ROLE_TALK, {}, { Am: f.master.name, role: f.master.role, note: R.note }, 'role', `役職のボーナス：${bonus || 'なし'}`, { factions: [f.id] });
    }
    {
      const fu = fuelInfo(f); const cp = classProfileText(f.servant);
      log(state, 'fuel', `${S(f)}の魔力事情：${fu.grade}。宝具の燃費は「${fu.tier}」（1回あたり魔力${fu.npCost}）。`, `維持費（時間帯ごと）${r2(f.sc.mana.costs.upkeep * MANA2.upkeepSlotMul * classMod(f, 'upkeep'))} ／ 英霊の蓄え${f.svManaMax} ／ 理由：${fu.reasons.join('・') || '特になし'}${cp ? ` ／ クラスの得意：${cp.strengths.join('・')}・不得意：${cp.weaknesses.join('・') || 'なし'}${cp.exceptions.length ? `（例外：${cp.exceptions.join('・')}を克服）` : ''}` : ''}`, { factions: [f.id] });
    }
    if (!f.selfKnown) sayList(state, f, SUMMON_TALK.unknownNameNote, { tone: inferToneTagsSafe(f.servant) });
    if (f.companion?.data.partner) partnerIntro(state, f, api);
    else if (f.companion) log(state, 'narr', `${f.master.name}には同行者がいる。${f.companion.data.role}の${f.companion.data.name}だ。`, f.companion.data.memo, { factions: [f.id] });
    log(state, 'system', `主従の絆：${f.master.name}×${S(f)} ${f.bond}（${bondTier(f.bond)}）`, f.bondInit.map(([k, v]) => `${k} ${v >= 0 ? '+' : ''}${v}`).join(' ／ '), { factions: [f.id] });
  });
  // 触媒召喚は、聖遺物の入手経路が噂になる（他陣営の手がかりに）
  const heard = {}; // 陣営ごとに、いくつ目の話か（同じ文を並べない）
  for (const f of factions) {
    if (f.summon !== '触媒召喚') continue;
    for (const o of factions) {
      if (o === f || !o.masterAlive || o.hermit) continue; // 隠者の陣営は、開幕では動かない（ログに名前を出さない）
      if (o.master.prof.observe + o.master.prof.scheme < 6 && state.rng.chance(0.5)) continue;
      const known = !!f.master.catalyst; const rumors = SUMMON_TALK.catalystRumor;
      if (known) { emit(state, [rumors[Math.min(heard[o.id] || 0, rumors.length - 1)]], {}, { ...varsOf(state, o, f, null), catalyst: f.master.catalyst }, 'narr', '触媒の噂', { factions: [o.id] }); heard[o.id] = (heard[o.id] || 0) + 1; }
      else state.rng.float(); // 品の名前が無ければ語らない（乱数の使い方は変えない）
      if (known && o.id === state.playerId) state.log[state.log.length - 1].text += `（情報源：${D.infoSource(o)}）`;
      intelEvent(state, o, f, 'rumor', { amount: SUMMON.types.触媒召喚.rumor });
    }
  }
  // 監督役
  state.overseer = createOverseer((data.overseers || [])[0], root.fork('overseer'), map, { hierophant: hasArcana(state, 'hierophant'), homes: factions.map((f) => f.home) }); // 5 教皇：監督役が裏でマスターに
  state.decQueue = []; state.decFlags = {}; state.pendingDecision = null;
  emit(state, overseerTalk(state.overseer, 'intro'), {}, { O1st: state.overseer.tone?.firstPerson || '私', O: state.overseer.name, T: state.overseer.title || '', loc: map.byId[state.overseer.churchId].name }, 'overseer', `監督役：${state.overseer.name}（${state.overseer.title || ''}・${state.overseer.age || '?'}歳・${state.overseer.affiliation}・${state.overseer.stance}）`, {});
  // 召喚直後の最初の問いかけ：NPCはマスターの性格で、主人公は自分で選ぶ
  { const rf = factions.find((f) => f.ovReserve); if (rf) hierophantContract(state, rf); } // 5 教皇：監督役が隠れた陣営のマスターに
  for (const f of factions) if (f.alive && f.masterAlive && f.id !== state.playerId && !f.hidden) npcContractTalk(state, f, api);
  const me = factions.find((f) => f.id === state.playerId);
  if (me?.alive && me.masterAlive) queueDecision(state, { kind: 'summonTalk' });
  if (me?.masterAlive && !(me.alive && me.masterAlive)) WY.wayIntro(state, api); // 主人公の流儀（P4）。英霊がいれば、召喚の問いかけに答えた後に出す（way.js afterChoice。2026-12-04）
  for (const f of factions) SIG.summonAdviceCheck(state, f, api); // 召喚進言（得意地形に陣地を）
  D.openingHooks(state, api); // 難易度・知名度・支持者・操作のヒント
  D.sheetOpening(state);
  EQ.initGear(state, api); // 最初の持ち物
  VET.veteranOpening(state, api); // 引き継いだマスター：これまでの記憶・前の英霊との再会
  W.initWorld(state, api);   // 所持金・最初の因縁・縁者
  AX.arcanaOpening(state, api); // 大アルカナの因縁（血縁・宿怨）・縁者・前兆
  RL.announceRuler(state, api); // ルーラーがいる回：監督役が告げる（開幕の後）
  D.openingIntel(state, api); // 開幕時に分かっていること（情報の出どころ）
  W.openingWorld(state, api); // 知っている因縁・縁者
  FT.fateOpening(state, api); // キャラメイクの運命：伏線・運命の相手・封印指定／執行者
  D.tutorialHints(state, api);
  GD.openingGuide(state, api); // 聖杯戦争の心得・支持者のヒント
  separator(state, 'phase', '【開幕 ― 全陣営、配置完了】', null);
  activateDecision(state, api);
  return state;
}
const inferToneTagsSafe = (s) => { try { return inferToneTags(s); } catch { return []; } };

// ---------- ログ ----------
/**
 * ログ本文のサーヴァント名は {{S:F3}} という目印で書く。
 * その時点で「各陣営がその英霊をどこまで見抜いていたか（段階）」を stg に記録し、
 * 画面側が見る人（主人公陣営）の段階に合わせて表示名を差し替える。
 */
/** 現代の服を着ない英霊（データ「現代の服: 着ない」）：服を着替えて街に溶け込む描写を差し替える */
function noModern(state, t) {
  if (!t || !t.includes('現代の服')) return t;
  return t.replace(/現代の服に身を包んだ(\{\{S:(F\d+)\}\})は、街の雑踏にすっかり溶け込んでいる。/g, (m, s, fid) => (state.factions.find((x) => x.id === fid)?.servant.noModern ? `${s}は霊体となり、雑踏の中を音もなくついてくる。` : m))
    .replace(/現代の服をまとった(\{\{S:(F\d+)\}\})が歩いている/g, (m, s, fid) => (state.factions.find((x) => x.id === fid)?.servant.noModern ? `フードを目深にかぶった${s}が、少し離れて歩いている` : m));
}
/**
 * カットイン（DESIGN.md 131節・外連味②）：主人公の英霊・マスターなら金、主人公と戦っている相手なら赤（foe）。それ以外は出さない
 * kind：'np'（宝具）・'seal'（令呪）・'endure'（踏みとどまり）。text は大きく出す文字、sub は添える一行
 */
function cutinOf(state, f, kind, text, sub = '') {
  if (!f) return null;
  if (f.id === state.playerId) return { kind, text, sub };
  if (state._fightIds?.includes(f.id) && state._fightIds.includes(state.playerId)) return { kind, text, sub, foe: true };
  return null;
}
function log(state, kind, text, detail = '', extra = {}) {
  // 令呪のカットインは、令呪を使った後の最初の場面の文に付ける（魔力の行・区切りには付けない）
  if (state._pendingCutin && !extra.cutin && !['status', 'sep', 'system', 'header'].includes(kind)) { extra = { ...extra, cutin: state._pendingCutin }; state._pendingCutin = null; }
  // 狂化して言葉を失った英霊の台詞は「唸り声から、そう言っている気がした」に
  const mute = (fid) => SIG.isMuteNow(state.factions.find((x) => x.id === fid), isBerserkServant, state); // 獣化中も
  const writer = (fid) => SIG.isWriterNow(state.factions.find((x) => x.id === fid), state); // 筆談（理性はあるが、外套を纏う限り声は出ない）
  const polite = (fid) => { const f = state.factions.find((x) => x.id === fid); return f && !f.beast && isPoliteServant(f.servant) ? f.servant : null; }; // 丁寧な口調の英霊：汎用の台詞の荒い語尾を直す
  const master = (fid) => { const f = state.factions.find((x) => x.id === fid); return f && !f.beast && isMasterVoiceServant(f.servant) ? f.servant : null; }; // マスターへの話し方が決まっている英霊（敵に向けた台詞は除く）
  const toMaster = (t) => (extra.voice === 'foe' ? t : masterSpeech(t, master));
  const fix = (t) => noModern(state, writeSpeech(politeSpeech(toMaster(muteSpeech(t, mute)), polite), writer));
  text = fix(text);
  if (extra.lines) extra = { ...extra, lines: extra.lines.map(fix) };
  const e = { turn: state.turn, phase: state.phase, kind, text, detail, ...extra };
  if (state._fightIds && !['sep', 'status', 'system', 'header'].includes(kind)) e.fight = state._fightKey || 1; // 戦いの中の行（画面ではしまわない・遠見の要点を拾う）
  if (state._fold && CH.FOLD_KINDS.has(kind)) e.fold = state._fold; // 今日の二人にまとめる場面（⑤）
  if (state._rdKey && (kind === 'narr' || kind === 'speech') && !e.important && !e.cutin && !e.keep && !e.lines && !e.decisionId && !/宝具|真名|令呪|『/.test(text)) e.rd = state._rdKey; // 戦いの1合の地の文：画面では1合ごとに続けて出す（④）
  const ids = [...new Set([...`${text}\n${(extra.lines || []).join('\n')}`.matchAll(/\{\{S:(F\d+)\}\}/g)].map((m) => m[1]))]; // 本文と行（lines）の両方
  if (ids.length && state.intel) {
    e.stg = {}; e.svid = {};
    for (const t of ids) {
      e.stg[t] = {}; for (const o of state.factions) e.stg[t][o.id] = o.id === t ? (state.factions.find((x) => x.id === t).selfKnown === false ? 1 : 3) : stageOf(state, o.id, t);
      e.svid[t] = state.factions.find((x) => x.id === t)?.servant.id; // その時点の英霊（再契約で入れ替わっても正しく表示）
    }
  }
  state.log.push(e);
}
const S = (f) => `{{S:${f.id}}}`; // サーヴァント名の目印
// ---------- 状況の区切り ----------
/**
 * その時点の陣営状態（表示に必要な最小限）を写し取る。
 * 画面側は「表示済みの最後の区切り」のスナップショットで陣営カードやマップを描くので、
 * ログを順番に読んでいる途中で結果が先にバレない。
 */
export function snapshotOf(state) {
  return {
    turn: state.turn, phase: state.phase, slot: state.slot, over: state.over, winner: state.winner,
    factions: state.factions.map((f) => ({
      id: f.id, sHp: f.sHp, mana: f.mana, mHp: f.mHp, fatigue: f.fatigue, will: f.will, svMana: f.svMana, activity: f.activity, seals: f.seals, alive: f.alive, masterAlive: f.masterAlive,
      location: f.location, tags: f.tags.slice(), policy: f.policy, record: { ...f.record }, bond: f.bond, selfKnown: f.selfKnown,
    })),
    frel: { ...state.frel }, pacts: JSON.parse(JSON.stringify(state.pacts || {})), phaseIndex: state.phaseIndex,
    know: Object.fromEntries(state.factions.map((f) => [f.id, JSON.parse(JSON.stringify(f.know || {}))])),
    disclosed: Object.fromEntries(Object.entries(state.disclosed || {}).map(([k, v]) => [k, { ...v }])),
    owners: Object.fromEntries(state.map.areas.map((a) => [a.id, a.owner])),
    disturb: Object.fromEntries(state.map.areas.map((a) => [a.id, a.disturbance || 0])),
    intel: Object.fromEntries(Object.entries(state.intel || {}).map(([o, row]) => [o, Object.fromEntries(Object.entries(row).map(([t, r]) => [t, {
      pct: r.pct, stage: r.stage, revealed: r.revealed, contacted: r.contacted, announced: r.announced, score: r.score, clues: r.clues.map((c) => c.text),
    }]))])),
    companions: Object.fromEntries(state.factions.filter((f) => f.companion).map((f) => [f.id, f.companion.injured])),
  };
}

const sign = (n) => (n > 0 ? `+${r2(n)}` : `${r2(n)}`);
/** 2つのスナップショットの差分を、陣営ごとの短い文にする */
export function diffSummary(state, before, after, ids = null) {
  const lines = [];
  for (const a of after.factions) {
    if (ids && !ids.includes(a.id)) continue;
    const b = before.factions.find((x) => x.id === a.id);
    if (!b || (!b.alive && !a.alive)) continue;
    const f = state.factions.find((x) => x.id === a.id);
    const parts = [];
    if (b.location !== a.location) parts.push(`移動 ${state.map.byId[b.location].name}→${state.map.byId[a.location].name}`);
    if (b.sHp !== a.sHp) parts.push(`霊基 ${Math.round(b.sHp)}→${Math.round(a.sHp)}(${sign(a.sHp - b.sHp)})`);
    if (b.mana !== a.mana) parts.push(`魔力 ${Math.round(b.mana)}→${Math.round(a.mana)}(${sign(a.mana - b.mana)})`);
    if (b.mHp !== a.mHp) parts.push(`マスター生命 ${b.mHp}→${a.mHp}`);
    if (b.seals !== a.seals) parts.push(`令呪 ${b.seals}→${a.seals}`);
    if (b.bond !== undefined && b.bond !== a.bond) parts.push(`絆 ${b.bond}→${a.bond}`);
    if (b.alive && !a.alive) parts.push(f.merged ? '再契約で合流' : '脱落');
    if (b.masterAlive && !a.masterAlive) parts.push('マスター死亡');
    const newTags = a.tags.filter((t) => !b.tags.includes(t));
    if (newTags.length) parts.push(`状態+${newTags.join('・')}`);
    const gained = Object.keys(after.owners).filter((k) => after.owners[k] === a.id && before.owners[k] !== a.id);
    const lost = Object.keys(after.owners).filter((k) => before.owners[k] === a.id && after.owners[k] !== a.id);
    if (gained.length) parts.push(`霊脈確保 ${gained.map((k) => state.map.byId[k].name).join('・')}`);
    if (lost.length) parts.push(`霊脈喪失 ${lost.map((k) => state.map.byId[k].name).join('・')}`);
    // 看破ゲージの変化（この陣営が他の英霊をどれだけ見抜いたか）
    for (const [t, ra] of Object.entries(after.intel?.[a.id] || {})) {
      const rb = before.intel?.[a.id]?.[t];
      if (rb && ra.pct !== rb.pct) {
        const tc = state.factions.find((x) => x.id === t).servant.class;
        parts.push(`看破 ${tc} ${rb.pct}→${ra.pct}%${ra.revealed && !rb.revealed ? '（真名看破）' : ''}`);
      }
    }
    if ((before.companions?.[a.id] ?? 0) <= 0 && (after.companions?.[a.id] ?? 0) > 0) parts.push('同行者 負傷');
    if (parts.length) lines.push({ fid: a.id, text: `${f.servant.class}：${parts.join(' ／ ')}` });
  }
  return lines;
}

/**
 * 区切りログを入れる。level: 'situation'（1つの状況の終わり） / 'phase'（昼夜の終わり） / 'end'（終結）
 * summary（数値の増減まとめ）は「内部数値」ON時に画面で表示する。
 */
function separator(state, level, text, before, ids = null, extra = {}) {
  const snap = snapshotOf(state);
  const summary = before ? diffSummary(state, before, snap, ids) : [];
  log(state, 'sep', text, '', { level, summary, snap, ...extra });
  return snap;
}

/** テンプレートを抽選して地の文ログを出す */
/** 現代の服を着る英霊か（テンプレートの when.modern で、着替えて街に溶け込む場面を選び分ける） */
const modernCtx = (state, extra, ctx) => ({ modern: !(extra?.factions || []).some((id) => state.factions.find((x) => x.id === id)?.servant?.noModern), ...ctx });
// 2026-12-05 不具合報告（TADVJ4UJ）：マスターが倒れた（暗殺など）英霊の場面で、死んだマスターが歩いたり令呪を使ったりする文を選ばない。
//   varsOf が _noAm／_noBm（その側のマスターがもういない）を付ける。マスター名の無い文が残っていればそちらだけから選ぶ（無ければ元のまま）。
//   ctx.stray：はぐれの英霊だけの文（when: { stray: true }）を選べるようにする
function aliveMasterList(list, vars) {
  if (!list || !(vars?._noAm || vars?._noBm)) return list;
  const ok = list.filter((x) => { const t = typeof x === 'string' ? x : x.t; return !(vars._noAm && t.includes('{Am}')) && !(vars._noBm && t.includes('{Bm}')); });
  return ok.length ? ok : list;
}
const strayCtx = (vars, ctx) => (vars?._noAm ? { stray: true, ...ctx } : ctx);
function narrate(state, key, ctx, vars, detail = '', extra = {}) {
  const base = key === 'phaseOpen' ? NARRATION[key].filter((x) => x.t !== state._lastOpen) : NARRATION[key]; // 時間帯の書き出しは、同じ文を続けない
  const tpl = pickTemplate(state.rng, aliveMasterList(base, vars), modernCtx(state, extra, strayCtx(vars, ctx)));
  if (key === 'phaseOpen' && tpl) state._lastOpen = tpl.t;
  if (key === 'encounter' && state._skipEncounter) { state._skipEncounter = false; return; } // 決裂のカードの直後：遭遇の情景は選ぶだけ選んで流さない（乱数の使い方は変えない・段取り4）
  if (tpl) log(state, 'narr', render(tpl.t, vars), detail, extra);
}
/** テンプレート一覧から1つ選んでログに出す（kind 指定可） */
function emit(state, list, ctx, vars, kind = 'narr', detail = '', extra = {}) {
  const tpl = pickTemplate(state.rng, aliveMasterList(list, vars), modernCtx(state, extra, strayCtx(vars, ctx)));
  if (tpl) log(state, kind, render(tpl.t, vars), detail, extra);
  return tpl;
}
/** サーヴァントに一覧の中から台詞を言わせる */
function sayList(state, f, list, ctx = {}) {
  const tpl = pickTemplate(state.rng, list, { ...ctx, bond: bondTier(f.bond) });
  if (tpl) log(state, 'speech', `${S(f)}：${render(tpl.t, { '1st': f.servant.tone.firstPerson, '2nd': secondOf(f.servant, state.rng), end: state.rng.pick(f.servant.tone.endings) })}`, '', { factions: [f.id] });
}
// social.js に渡す道具一式
const api = {
  recall: (state, f, key, opts) => RM.recall(state, f, key, api, opts), // 追憶の台詞（reminisce.js）
  log: (...a) => log(...a), emit: (...a) => emit(...a), sayList: (...a) => sayList(...a),
  intelEvent: (...a) => intelEvent(...a), varsOf: (...a) => varsOf(...a), S: (f) => S(f),
  bondChange: (...a) => bondChange(...a), selfReveal: (...a) => selfReveal(...a), recontract: (...a) => recontract(...a),
  queueDecision: (...a) => queueDecision(...a), evaluatePact: (...a) => evaluatePact(...a), path: (...a) => shortestPath(...a),
  spendMana: (...a) => spendMana(...a), sealMana: (...a) => sealMana(...a), becomeStray: (...a) => becomeStray(...a), becomeLone: (...a) => becomeLone(...a),
  retreat: (...a) => retreat(...a), say: (...a) => say(...a), // say：英霊の台詞（決断の後の掛け合いなど）
  cutin: (state, f, kind, text, sub) => { const c = cutinOf(state, f, kind, text, sub); return c ? { cutin: c } : {}; }, // カットインの印（log の extra に混ぜる）
};
NT.setApi(api); MEET.setApi(api); // 眠る夜の場面：戦いの中の一言（S4-A）
CHOICE_HOOKS.beforeDecision = (s) => { CH.foldNotes(s, api); CH.flushSkip(s, api, s._slotLog ?? s.log.length); }; // 選択を出す前に、飛ばした時間帯のまとまりを置く（S4-A）
CHOICE_HOOKS.odds = (s, me, t) => `勝てる見込み ${GD.wari(GD.winOdds(me, t))}`; // 進行の帯を減らす：見込みは選択の画面に（作者 OK 12-16）
CHOICE_HOOKS.respond = NR.respond; CHOICE_HOOKS.recall = NR.encounterRecall; // 段階4：遭遇の入りに前の出来事を添える
// ↑ 語り部 段階3：遭遇で選んだ直後の応答
OVERSEER_HOOKS.news = (state, f, a) => { NR.newsTalk(state, f, a); TALK3.lost(state, a, f, false); }; // 段階5：脱落の知らせを語り部が受け止める
const unlockDecisions = (state) => unlockDecisionsCore(state, api);
const specialPolicyActions = (state, list) => specialPolicyCore(state, list, api);
const duelGathering = (state) => duelGatheringCore(state, api);
const grailEnding = (state) => VS.vesselGrailOverride(state, api) || grailEndingCore(state, api); // 女教皇：器を失った聖杯・大聖杯を壊した時は、聖杯の選択を出さない
/** 決断の実行（画面の確認ウインドウから呼ぶ） */
export function executeDecision(state, key, target) {
  state._callStart = state.log.length;
  const r = executeDecisionCore(state, key, target, api);
  if (r.ok) { CH.remember(state, key); activateDecision(state, api); unlockDecisions(state); }
  return r;
}
export { decisionStatus, decisionTargets };

// ---------- 方針「自動」のときは、おすすめの決断も自動で使う ----------
// 取り返しのつかない決断・賭けの大きい決断は使わない（プレイヤーが自分で選ぶ）
const AUTO_SKIP = new Set(['霊基の修復に専念する', '聖杯戦争を降りる', '魂喰い', '監督役を暗殺する', '同盟相手を裏切る', '想いを告げる', '決戦を申し込む', '真名を推測する', '正体を隠す', '別行動する', '狂化を解き放つ']);
function autoTarget(state, key, why) {
  const opts = decisionTargets(state, key);
  if (!opts) return undefined;
  if (!opts.length) return null;
  if (key === '眠る') return opts.find((o) => o.key === 'long')?.key || opts[0].key;
  if (key === '道具を使う') {
    const f = state.factions.find((x) => x.id === state.playerId);
    const want = /魔力/.test(why) ? 'mana' : 'heal';
    const hit = opts.find((o) => ITEMS[f.items[o.key]?.id]?.fx?.use?.[want]);
    return hit ? hit.key : null;
  }
  return opts[0].key;
}
function autoDecisions(state) {
  const f = state.factions.find((x) => x.id === state.playerId);
  if (!f?.masterAlive || f.retired) return;
  let timeUsed = false;
  for (const [key, why] of Object.entries(GD.recommendDecisions(state))) {
    if (AUTO_SKIP.has(key)) continue;
    if (key === '宝具の真名解放を命じる' && SIG.isBeastNP(f) && !SIG.beastNpOk(state, f)) continue;
    if (VW.vowForbids(state, key)) continue; // 誇りの誓いを立てていれば、卑怯な決断は自動では選ばない（P4-5） // 獣化の宝具（使えば霊基が崩壊する）は、自動では命じない
    // 同じ決断は1日1回まで（監督役との面会は3日に1回）。毎時間帯同じことを繰り返さない
    const last = state.autoUsed?.[key];
    if (last !== undefined && state.turn - last < (key === '監督役に会いに行く' || key === '会いに行く' ? 3 : 1)) continue;
    const time = TIME_DECISIONS.has(key);
    if (time && timeUsed) continue;
    const t = autoTarget(state, key, why);
    if (t === null) continue;
    const r = executeDecision(state, key, t);
    if (!r.ok) continue;
    (state.autoUsed ||= {})[key] = state.turn;
    log(state, 'system', `（方針：自動）「${groupOf(key) ? `${groupOf(key)}：` : ''}${key}」を自動で選んだ ― ${why}`, null, { factions: [f.id] });
    if (time) timeUsed = true;
    if (state.pendingDecision || state.over) return;
  }
}
/** 時間帯の終わり：眠気・日常・1日の終わりの処理・英霊の独白 */
function endOfSlot(state, SL) {
  lifeEndOfSlot(state, SL, api);
  STC.stanceSlot(state, SL, api); // 日常の構えと転機
  CH.foldBegin(state); WM.warmSlot(state, api); CH.foldEnd(state); // 静かな時間帯の、心温まる幕間（今日の二人にまとめる・⑤）
  CH.foldBegin(state); DTR.detourSlot(state, SL, api); PER.habitSlot(state, SL, api); PPL.fragmentSlot(state, SL, api); CH.foldEnd(state); // 日常の寄り道（作者 OK 12-17）
  INV.inviteSlot(state, api); // 気づきにくい決断への誘い（作者 OK 12-22）
  NAT.natureSlot(state, api); // 追い詰められた時の本性（作者 OK 12-17）
  FT.fateSlot(state, api); // 眠っている属性の目覚め・起源の覚醒
  SIG.maskReveal(state, api); // 狂化の偽装が剥がれる
  W.slotTick(state, SL, api); // 所持金・縁者（恩恵・狙われる）
  INF.infilSync(state, api); // 潜入先が退いた・脱落した後も、英霊の居場所を合わせる
  SO.soloSlotEnd(state, api); // 英霊の単独行動：主が拠点で襲われる・駆けつける・戻ってくる
  if (SL.key === '昼') LU.lureMorning(state, api); // 仕掛け役からの誘い
  D.slotEnd(state, SL, api);
  AX.arcanaSlot(state, SL, api); // 大アルカナ：霊脈の暴走・霊地が痩せる・一般人を狙う凶事
  if (state.turn === 1 && SL.key === '夕') CA.classIntro(state, api); // 英霊が自分の得意を語る
  MSH.sheetSlotEnd(state, SL, api, state._foughtSet); // キャラシート：恐怖症の発作・医術
  const me = state.factions.find((f) => f.id === state.playerId);
  if (SL.key === '夜') {
    D.nightThought(state, api); // 主人公の夜の独白
    grailDaily(state, api);
    if (me?.alive && me.masterAlive && state.rng.chance(0.35)) {
      const sv = me.servant;
      emit(state, MONOLOGUE.filter((x) => !x.abroad || !/^日本/.test(String(sv.origin || ''))), { religion: sv.religion, ideology: sv.ideology }, { sorigin: String(sv.origin || '故郷').split(/[・（(]/)[0] || '故郷', era: eraOf(sv), '1st': sv.tone.firstPerson, end: state.rng.pick(sv.tone.endings) }, 'thought', '英霊の独白', { factions: [me.id] });
    }
  }
}
const ERAS = ['飛鳥', '奈良', '平安', '源平', '鎌倉', '室町', '戦国', '安土桃山', '江戸', '三国', '明', '古代'];
export const eraOf = (s) => s.originTags.find((t) => ERAS.includes(t)) || (s.origin || '').split('・').pop() || '遠い昔';
/** 魔力を払う：まずマスターの魔力、足りない分は英霊の蓄えから（蓄えはマイナスにもなる） */
function spendMana(state, f, cost) {
  if (!f.masterAlive) { f.svMana = r2(f.svMana - cost); return; }
  const fromMaster = Math.min(f.mana, cost);
  f.mana = r2(f.mana - fromMaster);
  if (cost > fromMaster) f.svMana = r2(f.svMana - (cost - fromMaster));
}
/** 魔力の充足度（英霊の蓄え／上限）→ 能力の倍率 */
export function manaPerf(f) {
  const ratio = f.svManaMax ? f.svMana / f.svManaMax : 1;
  return MANA2.perf.find((p) => ratio >= p.at);
}
/** 宝具の燃費段階と、燃費の評価（文章） */
export function fuelInfo(f) {
  const npCost = f.sc.mana.costs.np * classMod(f, 'npCost');
  const tier = f.servant.npFuel || NP_FUEL.find((t) => npCost <= t.max).key;
  const grade = FUEL_GRADE.find((g) => f.sc.mana.value * classMod(f, 'upkeep') <= g.max).label;
  const reasons = f.sc.mana.breakdown.filter(([k, v]) => typeof v === 'number' && v > 0.05 && k !== '基礎').sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k.replace(/\(.*\)/, (m) => m));
  if (f.sc.spirit >= 1.3) reasons.push(`霊格の高さ（${f.sc.spirit}）`);
  if (classMod(f, 'upkeep') > 1) reasons.push(`${f.servant.class}の燃費`);
  return { npCost: r2(npCost), tier, grade, reasons };
}
/** 主人公の決断を反映（画面から呼ぶ） */
export function resolveDecision(state, key) {
  const d = state.pendingDecision;
  state._callStart = state.log.length;
  resolveDecisionCore(state, key, api);
  if (d?.label === '重大な選択' && !state.over) RM.recall(state, state.factions.find((x) => x.id === state.playerId), '重大な決断', api); // 重大な決断の直後の追憶
  if (state.over) endingFlow(state);
  return state;
}
/** 終結後の流れ：聖杯の選択 → 英霊のエピローグ → マスターの結末 */
function endingFlow(state) {
  if (state.pendingDecision) return;
  if (EP.servantEpilogue(state, api)) return;
  FIN.overseerEpilogue(state, api); // 監督役の後日談の一行（段階⑤）
  D.masterEnding(state, api);
}
/** 聖杯戦争を終わらせる（同盟で勝ち抜いた時など、選択から呼ぶ） */
function finishWar(state, winnerId) {
  if (state.over) return;
  CH.todayCard(state, api); // まだ出していない今日の二人（⑤）
  state.over = true; state.winner = winnerId;
  const w = state.factions.find((f) => f.id === winnerId); const area = w ? state.map.byId[w.location] : null;
  if (w) narrate(state, 'victory', {}, varsOf(state, w, null, area));
  separator(state, 'end', `【聖杯戦争 終結 ・ 第${state.turn}日 ${slotOf(state).label}】`, snapshotOf(state));
  ACT.actEnd(state, api); // 終幕の見出し
  if (state.grailPreset === 'vesselBreak') state.grailResult = 'destroy'; // 女教皇：大聖杯を壊した（文は vessel.js で出した）
  else if (state.grailPreset) { state.grailResult = state.grailPreset; log(state, 'ending', '聖杯は、盟約を結んだ者たちの手で砕かれた。破片は朝日に溶け、街に静けさが戻る。', '結末：聖杯の破壊（同盟）', {}); }
  else grailEnding(state);
  endingFlow(state);
}
EP.EPI_HOOK.finishWar = finishWar;

const KANJI_NUM = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const SAY_RECALL = { 劣勢: '劣勢', 勝利: '勝利', 脱落: '脱落の間際' }; // この場面の台詞の代わりに、追憶を語ることがある
/** 英霊の見た目の最初の一文（遭遇の構え・英霊の描写 段階1） */
const lookOf = (s) => String(s?.appearance || '').split(/[。．]/)[0].trim();
function say(state, f, situation, ctx, vars, extra = {}) {
  const { _foe: sayFoe, _area: sayArea, ...ext } = extra; extra = ext;
  if (SAY_RECALL[situation] && RM.recall(state, f, SAY_RECALL[situation], api)) return;
  const away = !!f.split && f.masterAlive && f.location !== f.home; // 別行動中：マスターはその場にいない（作者 12-16「別行動しているのに英霊が喋る」）
  if (away && situation === '勝利') return; // 勝利の台詞はマスターに向けて話す。その場にいないので言わない
  ctx = { ...ctx, bond: bondTier(f.bond), knowFav: f.know?.fav.length ? 'あり' : 'なし', ...(f.masterAlive === false || away ? { noMaster: true } : {}) }; // 絆の段階・好物の判明で台詞が変わる／主のいない英霊は「マスター」に呼びかけない
  if (f.know?.fav.length) vars = { fav: state.rng.pick(f.know.fav), ...vars };
  const line = speak(state.rng, f.servant, situation, ctx, vars, { state, key: `${f.id}:${f.servant.id}` });
  // 遭遇の構え（作者 OK 12-16）：汎用の台詞の代わりに、英霊の姿を描く。主人公の英霊は最初の戦いだけ、相手の英霊は主人公の陣営と初めて戦う時だけ
  if (line && situation === '遭遇' && sayFoe && !away) { // 英霊ごとの固有シーン：構え（段階3）
    const u = uniqueScene(state, f, 'stance', sayArea?.name);
    if (u) { log(state, 'narr', u, '英霊の固有シーン：構え', { factions: [f.id], keep: true, sv: f.servant.id, ...extra }); return; }
  }
  if (line && situation === '遭遇' && sayFoe && /^汎用/.test(line.source || '') && lookOf(f.servant) && [f.id, sayFoe.id].includes(state.playerId)) {
    const seen = (state._stance ||= {}); const k = f.id === state.playerId ? f.id : `${f.id}>${state.playerId}`;
    if (!seen[k]) {
      seen[k] = true;
      const card = pickScene(state, 'svStance', SV_STANCE.CARDS, {}, { servant: S(f), look: lookOf(f.servant), enemy: S(sayFoe), loc: sayArea?.name || '' });
      if (card) { log(state, 'narr', card.text, '英霊の描写：構え', { factions: [f.id], card: card.id, ...extra }); return; }
    }
  }
  if (line) log(state, 'speech', line.gesture ? line.text.split('{who}').join(S(f)) : `${S(f)}：${line.text}`, `台詞ソース: ${line.source}`, { factions: [f.id], ...(line.foe ? { voice: 'foe' } : {}), ...extra });
}
/** 英霊ごとの固有シーン：夜（段階3）。主従が一緒にいて、今日は戦っていない夜だけ */
function nightUnique(state) {
  const me = state.factions.find((f) => f.id === state.playerId);
  if (!me?.alive || !me.masterAlive || me.retired || me.split || state.over) return;
  if (state.phaseIndex - (me.lastBattleAt ?? -99) < PPD) return;
  const u = uniqueScene(state, me, 'night', state.map.byId[me.location]?.name);
  if (u) log(state, 'narr', u, '英霊の固有シーン：夜', { factions: [me.id], keep: true, sv: me.servant.id });
}
/** 戦いの始まりの追憶（主人公の英霊）：奇襲された／決戦／元の盟友と。戦ったことも記録する（かつての敵と手を組む） */
function encounterRecall(state, a, b, ambusher, duel) {
  (state.foughtPairs ||= {})[pairKey(a.id, b.id)] = true;
  const me = [a, b].find((x) => x.id === state.playerId); if (!me) return;
  const foe = me === a ? b : a;
  if (ambusher && ambusher.id === foe.id && RM.recall(state, me, '奇襲を受けた', api)) return;
  if (duel && RM.recall(state, me, '決戦の前', api)) return;
  if (state.pactHist?.[pairKey(a.id, b.id)] && !pactOf(state, a, b)) RM.recall(state, me, '元の盟友と戦う', api);
}
// 協定を結んだ時：前に戦った相手なら「かつての敵と手を組む」、そうでなければ同盟・共闘で「同盟した」
PACT_HOOK.on = (state, a, b, type) => {
  const me = [a, b].find((x) => x?.id === state.playerId); if (!me) return;
  const other = me === a ? b : a;
  if (state.foughtPairs?.[pairKey(a.id, b.id)] && RM.recall(state, me, 'かつての敵と手を組む', api)) return;
  if (['同盟', '共闘'].includes(type)) RM.recall(state, me, '同盟した', api);
  void other;
};
{ const prev = DEC_HOOKS.afterTrain; DEC_HOOKS.afterTrain = (s, f, a2, mul) => { prev?.(s, f, a2, mul); RM.recall(s, f, '修行', api); }; } // 修行の後の追憶
const varsOf = (state, a, b, area, more = {}) => ({
  A: a ? S(a) : '', Am: a?.master.name,
  B: b ? S(b) : '', Bm: b?.master.name,
  C: a?.companion?.data.name || '', loc: area?.name,
  _noAm: !!a && a.masterAlive === false, _noBm: !!b && b.masterAlive === false, // マスターがもういない（文の選び分けに使う。本文には出ない）
  ...more,
});
/** 関係の種類と、その出どころ（因縁設定か、タグからの推定か）。固有の関係台詞は、因縁設定の相手にだけ使う */
const relCtx = (r) => ({ rel: r.type, relSrc: r.source, foeId: r.foe }); // foeId：相手ごとの台詞（dialogue.相手.<ID>.遭遇）
const ctxOf = (state, area, more = {}) => ({ phase: state.phase, slot: slotOf(state).key, tags: area?.tags || [], leyline: area?.leyline, climate: state.map.stage?.climate, ...more });
const traceLife = (state) => Math.max(1, INTEL.trace.life + (state.climate.traceLife || 0)); // 雨は痕跡を流し、雪は閉じ込める

// ---------- 補正値 ----------
function tagRule(area, key, phase) {
  return area.tags.reduce((sum, t) => {
    const r = LOCATION_TAG_RULES[t]; if (!r) return sum;
    const v = r[key];
    return sum + (typeof v === 'object' && v !== null ? (v[phase] || 0) : (v || 0));
  }, 0);
}
function locClassMul(area, cls) {
  let m = 1;
  for (const t of area.tags) m *= LOCATION_TAG_RULES[t]?.classMul?.[cls] ?? 1;
  if (cls === 'キャスター') m *= LEYLINE[area.leyline].casterMul;
  return r2(m);
}
const terrainMatch = (f, area) => f.master.terrainTags.some((t) => area.tags.includes(t));
const addTag = (f, t) => { if (!f.tags.includes(t)) f.tags.push(t); };
const removeTag = (f, t) => { f.tags = f.tags.filter((x) => x !== t); };

// ---------- 行動方針 ----------
function decidePolicy(state, f) {
  const base = { ...(PERSONALITY_POLICY_WEIGHTS[f.master.personality] || PERSONALITY_POLICY_WEIGHTS.標準) };
  const hpR = f.sHp / f.sMaxHp; const mR = f.mana / f.manaMax;
  if (mR < 0.3) base.温存 *= 4;
  if (hpR < 0.4) { base.防衛 *= 3; base.攻勢 *= 0.3; }
  if (state.phase === 'day') { base.攻勢 *= 0.5; base.偵察 *= 1.5; }
  // 拠点を離れている時は、わざわざ戻って守るより、その場で動く（出ては戻るの往復を減らす）
  if (f.location !== f.home && hpR >= 0.4) { base.防衛 = (base.防衛 || 0) * 0.35; if (base.陣地構築) base.陣地構築 *= 0.35; }
  if (!f.masterAlive) { base.攻勢 *= 2; base.温存 = 0; }
  // 終盤ほど陣営は焦り、攻勢に出やすくなる（膠着の防止）
  const aliveCount = state.factions.filter((x) => x.alive).length;
  if (state.turn > 5) base.攻勢 *= 1 + (state.turn - 5) * 0.25;
  if (aliveCount <= 3) { base.攻勢 *= 2; base.温存 *= 0.5; }
  if (aliveCount <= 2) { base.攻勢 *= 3; base.交渉 = 0; base.温存 *= 0.3; }
  // 正体の分からない敵が多いほど、昼ほど、同行者がいるほど情報収集を選びやすい
  const enemies = state.factions.filter((x) => x !== f && x.alive);
  const unknown = enemies.filter((e) => !state.intel[f.id][e.id].revealed).length / Math.max(1, enemies.length);
  for (const k of INTEL_POLICIES) {
    base[k] = (base[k] || 0) * (state.phase === 'day' ? 1.6 : 0.7) * (0.3 + unknown) * (companionActive(f) ? 1.3 : 1) * (aliveCount <= 3 ? 0.5 : 1);
  }
  // 巻き込まれマスターは戦いに慣れていない
  if (f.master.origin === '巻き込まれ') for (const [k, m] of Object.entries(ORIGIN.巻き込まれ.policyMul)) if (base[k] !== undefined) base[k] *= m;
  // 特別な方針（クラスで解禁）と文献調査
  for (const k of ['狙撃', '暗殺', '陣地構築']) base[k] = isSpecialPolicyAllowed(state, f, k) ? 1.5 : 0;
  base.文献調査 = (f.master.personality === '研究者' ? 2 : 0.6) * (state.phase === 'day' ? 1.5 : 0.5);
  if (f.hidden) return '温存'; // 潜伏中は教会でじっとしている
  const sieging = SG.siegePolicy(state, f); if (sieging && state.rng.chance(0.8)) return sieging; // 籠城の攻略に加わっている
  if (aliveCount <= 2) return '攻勢'; // 最後の二騎は、どんな陣営でも決着をつけにいく
  if (state.overseer?.revealed && f.id === state.overseer.hiddenFid) { base.攻勢 *= 3; base.交渉 = 0; }
  // 戦意：高ければ攻めに、低ければ守りに
  if ((f.will ?? 50) >= 70) base.攻勢 *= 1.5;
  if ((f.will ?? 50) < 35) { base.攻勢 *= 0.4; base.温存 = (base.温存 || 0) * 1.5; base.防衛 = (base.防衛 || 0) * 1.3; }
  // 主人公の方針「自動」は、英霊の好き嫌いを考えて選ぶ
  if (f.id === state.playerId && f.alive) { const t = servantTaste(f.servant); for (const k of t.dislike) if (base[k]) base[k] *= 0.15; for (const k of t.like) if (base[k]) base[k] *= 1.6; }
  // 戦略タイプ：英霊に向いている戦い方の方針を選びやすい
  if (f.alive) for (const k of strategyPolicies(f.servant)) if (base[k]) base[k] *= STRATEGY.pickMul;
  policyBias(state, f, base); // NPC陣営：役職・思考・練度・クラス・英霊の強さ・魔力で重みを変える（P3-4）
  AX.arcanaPolicy(state, f, base); // 大アルカナ（11 正義：勝利に貪欲）
  const items = Object.entries(base).filter(([k]) => POLICIES[k]).map(([k, w]) => ({ k, w }));
  recordPolicyWeights(f, items);
  // 方針はしばらく続ける（毎時間帯ころころ変えると、出ては戻るの往復になる）。傷・魔力・終盤で状況が変われば選び直す
  const urgent = hpR < 0.4 || mR < 0.3 || aliveCount <= 3;
  const prev = f.policy;
  if (prev && POLICIES[prev] && !urgent && (base[prev] || 0) > 0 && f.policyKept < 4 && state.rng.chance(0.65)) { f.policyKept = (f.policyKept || 0) + 1; return prev; }
  f.policyKept = 0;
  return state.rng.weighted(items, (x) => x.w).k;
}

/** 主人公の移動先（地図のタップで指定。null で解除） */
export function setDestination(state, areaId) {
  const me = state.factions.find((f) => f.id === state.playerId);
  if (!me) return;
  const area = areaId && state.map.byId[areaId];
  state.playerDest = area ? areaId : null;
  if (area && me.repair) RP.stopRepair(state, me, api); // 移動先を指定した：修復を自動で切り上げる（Ver.0.50.0）
  if (!area) { log(state, 'status', '移動先の指定を解除した。方針に従って動く。', '', { factions: [me.id] }); return; }
  const steps = (shortestPath(state.map, me.location, areaId) || []).length - 1;
  log(state, 'status', steps <= 0 ? `${me.master.name}は${area.name}に留まることにした。` : `${me.master.name}は${area.name}へ向かうことにした（あと${steps}区画）。`, '移動先の指定：方針より優先して動く', { factions: [me.id] });
}

function chooseDestination(state, f) { return MEET.partAdjust(state, f, chooseDestinationCore(state, f)); } // 別れた相手の所へは行かない（S4-B）
function chooseDestinationCore(state, f) {
  f._moveWhy = ''; f._assault = null;
  const go = (why, dest) => { f._moveWhy = why; return dest; };
  if (f.hidden) return f.location;
  const pin = RL.showPin(state, f); if (pin) return go('興行の会場で待つ', pin); // 興行への招待を受けた（バーナム）
  // 決戦の約束：当事者は決戦の地へ向かう（いつもの移動で引き返すと、約束の地に着けないまま膠着する）。地図で指定した移動先より先：約束が済んでから、指定した所へ向かう（12-22。同じ2か所を往復して終わらなくなっていた）
  const du = state.duel;
  if (du && [du.a, du.b].includes(f.id)) { if (f.location === du.area) return f.location; const p = shortestPath(state.map, f.location, du.area); if (p && p.length > 1) return go('決戦の地へ', p[1]); }
  // 主人公が地図で指定した移動先（方針より優先）
  if (f.id === state.playerId && state.playerDest) {
    if (f.location === state.playerDest) return f.location;
    const p = shortestPath(state.map, f.location, state.playerDest);
    if (p && p.length > 1) return go('指定した移動先へ', p[1]);
  }
  // 決戦の相手・討伐令の標的を追う（主人公の決断／AIは確率で討伐令に乗る）
  const chase = (id) => { const t = state.factions.find((x) => x.id === id && x.alive && !x.hidden); const p = t && shortestPath(state.map, f.location, t.location); return p && p.length > 1 ? p[1] : null; };
  if (f.id === state.playerId && state.duelTarget && ['攻勢', '偵察', '気配探り', '暗躍'].includes(f.policy)) { const n = chase(state.duelTarget); if (n) return go('決戦の相手を追って', n); }
  const dl = f.id === state.playerId && state.overseer?.deal && !state.overseer.deal.done ? state.overseer.deal.target : null; // 監督役との取引：標的を追う（段階③）
  if (dl && ['攻勢', '偵察', '気配探り', '暗躍', '霊地確保'].includes(f.policy)) { const n = chase(dl); if (n) return go('取引の標的を追って', n); }
  const bt = bountyTarget(state);
  if (bt && bt !== f && f.masterAlive && ['攻勢', '偵察', '気配探り', '暗躍', '霊地確保'].includes(f.policy)) {
    const join = f.id === state.playerId ? state.bountyJoin === bt.id : state.rng.chance(OVERSEER.bountyHuntChance);
    if (join) { const n = chase(bt.id); if (n) return go('討伐令の標的を追って', n); }
  }
  // 奇襲を企んでいる陣営は、狙った相手を追う（P3-5）
  if (f.id !== state.playerId) { const pl = ST.plotChase(state, f); if (pl) { const n = chase(pl); if (n) return go('奇襲を狙って', n); } }
  // はぐれサーヴァントは、再契約できるマスターを探す
  if (!f.masterAlive) {
    const lone = loneMasters(state);
    if (lone.length && state.rng.chance(ORIGIN.strayMoveChance)) {
      const t = lone.map((l) => ({ l, p: shortestPath(state.map, f.location, l.location) || [] })).sort((x, y) => x.p.length - y.p.length)[0];
      if (t && t.p.length > 1) return go('新たな主を探して', t.p[1]);
      if (t) return f.location;
    }
  }
  const { map } = state; const here = map.byId[f.location];
  const mode = POLICIES[f.policy].move;
  const enemies = state.factions.filter((e) => e !== f && e.alive);
  const stepToward = (target) => { const p = shortestPath(map, f.location, target); return p && p.length > 1 ? p[1] : f.location; };

  // 裏切った相手・共闘の標的を追う
  const huntId = state.betrayal[f.id] || Object.values(state.pacts).find((p) => p.type === '共闘' && p.members.includes(f.id) && pactOf(state, p.members[0], p.members[1]))?.target;
  const huntT = huntId && state.factions.find((x) => x.id === huntId && x.alive);
  if (huntT && ['攻勢', '偵察', '気配探り', '暗躍', '痕跡調査', '霊地確保'].includes(f.policy) && (state.phase === 'night' || state.rng.chance(0.5))) return go(state.betrayal[f.id] ? '裏切り者を追って' : '共闘の標的を追って', stepToward(huntT.location));
  // 因縁：執着している相手を追う（主人公は攻勢・偵察・暗躍の時だけ）
  const fixT = D.fixTarget(state, f);
  if (fixT && !['温存', '防衛'].includes(f.policy) && (f.id !== state.playerId || ['攻勢', '偵察', '暗躍'].includes(f.policy)) && (state.phase === 'night' || state.rng.chance(0.4))) {
    if (f.id === state.playerId && fixT.location !== f.location) emit(state, D.FIX_TALK_CHASE, {}, varsOf(state, f, fixT, map.byId[fixT.location]), 'narr', '因縁の相手を追う', { factions: [f.id], flavor: true });
    return go('因縁の相手を追って', stepToward(fixT.location));
  }
  // 索敵：動向をつかんだ敵、または好戦・自信過剰な陣営は近くの敵へ
  const st = ['hunt', 'explore', 'scout'].includes(mode) ? D.searchTarget(state, f) : null;
  if (st?.assault) { const t = state.factions.find((x) => x.id === st.assault); (state.disclosed[f.id] ||= {})[t.id] = true; return go(`${t.master.name}の陣地へ攻め込む`, stepToward(st.area)); } // 好戦的な陣営が、陣地にこもる相手を攻める
  if (st && (mode === 'hunt' || st.obsessive)) return go('敵の動きをつかんで', stepToward(st.area));
  if (st && st.d > 1) return go('敵の動きをつかんで', stepToward(st.area));
  // 騒乱に引き寄せられる（近くで戦いがあった）
  const att = MELEE.attract[f.policy];
  if (att && f.sHp / f.sMaxHp >= 0.4) {
    const cand = map.areas.filter((a) => (a.disturbance || 0) > 0 && a.id !== f.location)
      .map((a) => ({ a, p: shortestPath(map, f.location, a.id) })).filter((x) => x.p && x.p.length - 1 <= MELEE.disturbance.radius)
      .sort((x, y) => y.a.disturbance - x.a.disturbance || x.p.length - y.p.length)[0];
    const pm = MELEE.attractPersonality[f.master.personality] ?? 1;
    if (cand && state.rng.chance(Math.min(0.9, att * (cand.a.disturbance / 3) * pm))) { f._drawnTo = cand.a.id; return go('戦いの気配に引き寄せられて', cand.p[1]); }
  }
  if (mode === 'stay') return f.location;
  if (mode === 'library') {
    const lib = map.areas.filter((a) => a.type === '図書館' || a.tags.includes('学園')).map((a) => ({ a, p: shortestPath(map, f.location, a.id) || [] })).sort((x, y) => x.p.length - y.p.length)[0];
    return lib && lib.p.length > 1 ? go('文献を調べに', lib.p[1]) : f.location; // 図書館が無ければ、その場でネット検索
  }
  if (mode === 'snipe') {
    if (enemies.some((e) => e.location === f.location && !e.hidden)) return go('狙撃の間合いを取るため', state.rng.pick(here.neighbors) || f.location); // 近すぎる：距離を取る
    const near = enemies.filter((e) => !e.hidden).map((e) => ({ e, p: shortestPath(map, f.location, e.location) || [] })).sort((a, b) => a.p.length - b.p.length)[0];
    return near && near.p.length > 3 ? go('狙撃の位置を探して', near.p[1]) : f.location;
  }
  if (mode === 'assassin') {
    const t = enemies.filter((e) => e.masterAlive && !e.hidden).map((e) => ({ e, p: shortestPath(map, f.location, e.location) || [] })).sort((a, b) => a.p.length - b.p.length)[0];
    return t && t.p.length > 2 ? go('敵のマスターに近づくため', t.p[1]) : f.location;
  }
  if (mode === 'home') return go('拠点へ戻るため', stepToward(f.home));
  if (mode === 'hunt') {
    if (!enemies.length) return f.location;
    const near = enemies.map((e) => ({ e, d: (shortestPath(map, f.location, e.location) || []).length }))
      .sort((a, b) => a.d - b.d)[0];
    if (state.phase === 'day' && state.turn <= 2 && state.rng.chance(0.5)) return f.location;
    return go('敵を探して', stepToward(near.e.location));
  }
  if (mode === 'leyline') {
    const best = map.areas.filter((a) => LEYLINE[a.leyline].grade > 0 && a.owner !== f.id)
      .map((a) => ({ a, s: LEYLINE[a.leyline].grade * 3 - (shortestPath(map, f.location, a.id) || []).length }))
      .sort((x, y) => y.s - x.s)[0];
    return best ? go('霊脈を押さえに', stepToward(best.a.id)) : f.location;
  }
  if (mode === 'trace') {
    // 他陣営の痕跡が残るエリアへ（すでに居ればとどまって調べる）
    const cand = map.areas.filter((a) => a.traces.some((t) => t.fid !== f.id && !state.intel[f.id][t.fid]?.revealed))
      .map((a) => ({ a, d: (shortestPath(map, f.location, a.id) || []).length })).sort((x, y) => x.d - y.d)[0];
    if (cand) return go('痕跡を調べに', stepToward(cand.a.id));
  }
  if (mode === 'scout') {
    // 偵察：近くに未解明の痕跡があれば調べに行き、無ければ近くの敵の隣まで寄って気配を探る
    const tr = map.areas.filter((a) => a.traces.some((t) => t.fid !== f.id && !state.intel[f.id][t.fid]?.revealed))
      .map((a) => ({ a, d: (shortestPath(map, f.location, a.id) || []).length })).filter((x) => x.d <= 3).sort((x, y) => x.d - y.d)[0];
    if (tr && state.rng.chance(0.6)) return go('痕跡を調べに', stepToward(tr.a.id));
    const near = enemies.filter((e) => !e.hidden).map((e) => ({ e, p: shortestPath(map, f.location, e.location) || [] })).filter((x) => x.p.length && x.p.length <= 4).sort((a, b) => a.p.length - b.p.length)[0];
    if (near) return near.p.length <= 2 ? f.location : go('敵の気配を探りに', near.p[1]);
  }
  if (mode === 'sense') {
    // 近くの敵の隣まで寄って、気配を探る（同じエリアには踏み込まない）
    const near = enemies.map((e) => ({ e, p: shortestPath(map, f.location, e.location) || [] })).sort((a, b) => a.p.length - b.p.length)[0];
    if (!near) return f.location;
    return near.p.length <= 2 ? f.location : go('敵の気配を探りに', near.p[1]);
  }
  // explore: 目的地を決めて、着くまで向かい続ける（隣を行ったり来たりしない）
  if (f.goal && (f.goal === f.location || state.phaseIndex - (f.goalAt ?? 0) > 8)) f.goal = null;
  if (!f.goal) {
    const far = map.areas.filter((a) => a.id !== f.location).map((a) => ({ a, d: (shortestPath(map, f.location, a.id) || []).length - 1 }))
      .filter((x) => x.d >= 2).map((x) => ({ ...x, w: (f.visited.includes(x.a.id) ? 1 : 4) * (x.d <= 4 ? 2 : 1) }));
    const pick = far.length ? state.rng.weighted(far, (x) => x.w) : null;
    if (pick) { f.goal = pick.a.id; f.goalAt = state.phaseIndex; }
  }
  if (f.goal) return go(`${map.byId[f.goal].name}を目指して`, stepToward(f.goal));
  const unvisited = here.neighbors.filter((n) => !f.visited.includes(n));
  return go('まだ見ぬ場所へ', state.rng.pick(unvisited.length ? unvisited : here.neighbors) || f.location);
}

// ---------- 魔力 ----------
/** 令呪は魔力の塊：1画使うと、マスターの魔力が戻る（最大の frac 割） */
const SEAL_MANA = 0.3;
function sealMana(state, f, frac = SEAL_MANA) {
  if (!f.masterAlive) return;
  const add = Math.round(f.manaMax * frac); const before = f.mana;
  f.mana = r2(Math.min(f.manaMax, f.mana + add));
  const ci = cutinOf(state, f, 'seal', '令呪をもって命ずる', f.id === state.playerId ? `残り${f.seals}画` : '――敵のマスターが、令呪を切った');
  if (ci) state._pendingCutin = ci;
  if (f.id === state.playerId) log(state, 'status', `令呪の魔力が流れ込んだ。マスターの魔力 ${Math.round(before)}→${Math.round(f.mana)}（+${Math.round(f.mana - before)}）`, `令呪1画＝魔力の最大の${Math.round(frac * 100)}%`, { factions: [f.id] });
}
/** 眠ると魔力が大きく戻る（霊地・拠点ならさらに） */
export const SLEEP_REST = { baseMul: 2.5, leyMul: 4, home: 6, workshop: 4 };
function manaPhase(state, f) {
  if (!f.alive) return;
  const area = state.map.byId[f.location];
  const pol = POLICIES[f.policy] || POLICIES.偵察;
  // 維持費（時間帯ごと）：魔力消費重み×クラスの燃費
  const upkeep = r2(f.sc.mana.costs.upkeep * MANA2.upkeepSlotMul * classMod(f, 'upkeep') * SIG.upkeepMul(f));
  const svBefore = f.svMana;
  if (!f.masterAlive) {
    // マスター不在：維持費は英霊の蓄えから。尽きれば霊基が崩れていく（単独行動で軽減）
    f.svMana = r2(f.svMana - upkeep);
    if (f.svMana < 0) {
      const solo = f.servant.skills.find((k) => k.name.includes('単独行動'))?.value || 0;
      const drain = Math.max(1, Math.round(COMBAT.dryHpDrainPerPhase - solo));
      f.sHp = Math.max(0, f.sHp - drain);
      addTag(f, '枯渇');
      narrate(state, 'manaDry', ctxOf(state, area), varsOf(state, f, null, area), `マスター不在・蓄え${f.svMana}：霊基減衰 −${drain}（単独行動ランク${solo}で軽減）`, { factions: [f.id] });
    }
    return;
  }
  const pen = fatiguePenalty(f);
  const owned = state.map.areas.reduce((s, a) => s + (a.owner === f.id ? LEYLINE[a.leyline].grade * EC.erodeMul(a) : a.shared?.includes(f.id) ? LEYLINE[a.leyline].grade * 0.5 * EC.erodeMul(a) : 0), 0); // 同盟で分け合った霊地は半分
  const role = ROLES[f.master.role]?.regen || 0;
  const workshop = f.location === f.home ? (f.fort ? D.fortRegen(f) : f.workshop ? DECISION_RULES.workshopRegen : 0) : 0;
  const sleep = f.activity === '睡眠' ? ACTIVITY.sleepRegen : 1;
  const costMul = !ACTIVITY.useFatigue && f.masterAlive && MY.fatiguePerSlot(f.master) > 0 ? ACTIVITY.costRegenMul : 1; // 異能・起源の代償（眠気をなくした代わり。DESIGN.md 127節）
  const regen = r2((f.mc.manaRegen * PHASE[state.phase].regenMul * pol.regenMul * (state.climate.regen || 1) * pen.regen * sleep * costMul + LEYLINE[area.leyline].regen + (LEYLINE[area.leyline].grade > 0 ? (state.climate.leyRegen || 0) : 0) + tagRule(area, 'regen') + owned + role + workshop + (f.masterAlive ? EQ.gearFx(f, 'regen') : 0)) * MANA2.regenSlotMul); // 装備（魔力炉の指輪など）
  // 眠り：いつもの回復に加えて、霊地・拠点で眠るほど大きく戻る
  let rest = 0; const restNotes = [];
  if (f.masterAlive && f.activity === '睡眠') {
    const b0 = f.mc.manaRegen * (SLEEP_REST.baseMul - 1); rest += b0; restNotes.push(`眠り+${r2(b0 * MANA2.regenSlotMul)}`);
    const ley = LEYLINE[area.leyline].regen * (SLEEP_REST.leyMul - 1); if (ley) { rest += ley; restNotes.push(`霊地（${area.leyline}）+${r2(ley * MANA2.regenSlotMul)}`); }
    if (f.location === f.home) { const h = SLEEP_REST.home + (f.workshop || f.fort ? SLEEP_REST.workshop : 0); rest += h; restNotes.push(`拠点${f.workshop || f.fort ? '（陣地）' : ''}+${r2(h * MANA2.regenSlotMul)}`); }
    rest = r2(rest * MANA2.regenSlotMul);
  }
  const before = f.mana;
  f.mana = r2(clamp(f.mana + regen + rest, 0, f.manaMax));
  if (rest && f.id === state.playerId) log(state, 'status', `眠りの間に魔力が戻った。マスターの魔力 ${Math.round(before)}→${Math.round(f.mana)}（いつもの回復+${regen}・${restNotes.join('・')}）`, '霊地（地図で太く縁取られたエリア。タップで霊脈の大きさが分かる）や拠点で眠るほど、大きく回復する', { factions: [f.id] });
  spendMana(state, f, upkeep);
  // マスターに余裕があれば、英霊の蓄えへ魔力を送る
  if (f.mana > f.manaMax * 0.3 && f.svMana < f.svManaMax) {
    const give = r2(Math.min(f.svManaMax - f.svMana, f.mana * MANA2.supplyRate));
    f.mana = r2(f.mana - give); f.svMana = r2(f.svMana + give);
  }
  // 霊基の自然回復（魔力を使う。防衛・温存・睡眠は多め）
  const heal = ['防衛', '温存', '陣地構築'].includes(f.policy) || f.activity === '睡眠' ? 6 : 2;
  const rep = RP.repairTick(state, f, api); // 霊基の修復に専念している時は、こちらで回復する
  if (rep === null && f.sHp < f.sMaxHp && f.svMana > 4) { f.sHp = Math.min(f.sMaxHp, f.sHp + heal); f.svMana = r2(f.svMana - 1.5); }
  // 蓄えが赤字：閾値を超えるとマスターから生命を吸い上げる。限界を超えると英霊の霊基も崩れる
  if (f.svMana < MANA2.drainAt) {
    const dmg = Math.max(1, Math.ceil(-f.svMana / MANA2.drainPer));
    f.mHp = Math.max(0, f.mHp - dmg);
    if (!f.tags.includes('魔力不足')) bondChange(state, f, BOND.event.manaShort, '魔力供給が途絶えた', api);
    addTag(f, '魔力不足');
    narrate(state, 'manaShort', ctxOf(state, area), varsOf(state, f, null, area), `英霊の蓄え${f.svMana}：マスターの生命を吸い上げた −${dmg}（残${f.mHp}）`, { factions: [f.id] });
    if (f.svMana < MANA2.collapseAt * f.svManaMax) f.sHp = Math.max(0, f.sHp - COMBAT.manaShortSelfDrain);
    if (f.mHp <= 0) {
      f.masterAlive = false; addTag(f, 'マスター喪失');
      log(state, 'narr', `${f.master.name}は魔力を吸い尽くされ、倒れた。――魔力枯渇による死。`, '枯渇死', { factions: [f.id] });
      becomeStray(state, f);
    }
  } else if (f.svMana > f.svManaMax * 0.3) removeTag(f, '魔力不足');
  f._manaDetail = `マスター魔力 ${before}→${f.mana}（回復+${regen}${sleep > 1 ? '・睡眠' : ''}${pen.label ? `・${pen.label}×${pen.regen}` : ''}${role ? `・役職+${role}` : ''}${workshop ? `・陣地+${workshop}` : ''}） ／ 英霊の蓄え ${svBefore}→${f.svMana}/${f.svManaMax}（維持−${upkeep}・${manaPerf(f).label}）`;
}

// ---------- フェイズ進行（公開API） ----------
/**
 * 1フェイズ（1つの時間帯：朝・昼・夕・夜）を進める。
 * 準備（方針・移動・魔力・情報収集）→ 主人公が敵と居合わせたら「遭遇時の選択」で一旦止まる →
 * 遭遇と戦闘 → 監督役・勝敗・会話 → 次の時間帯へ。
 * @param {{playerPolicy?, playerDiplomacy?, playerLife?, encounterMode?}} input
 */
export function stepPhase(state, input = {}) {
  if (state.over || state.pendingDecision) return state; // 選択待ちの間は進まない
  state._callStart = state.log.length; // ここより前は、もう画面に出ている（時間を飛ばすまとまりは、これより前に置かない）
  state.battleMode = input.battleMode || '自動';
  state.foldDaily = input.foldDaily === true; // 日常の場面を「今日の二人」にまとめる（⑤。設定で「その場で流す」に）
  if (state._phaseGen) { if (runPhaseGen(state)) state.stage = 'A'; return state; } // 見せ場の続き（選んだ後）
  state.askInFight = !!input.miseba && !input.autoDecide; // 乱戦の一時共闘を選ぶ（見せ場の設定と同じ。一括で進める時は自動）
  state.misebaOn = !!input.miseba && !input.autoDecide; // 戦いの見せ場で選ぶ（設定。一括で進める時は自動）
  if (state.stage !== 'B') {
    if (input.playerPolicy === '自動') { autoDecisions(state); if (state.pendingDecision || state.over) return state; }
    prepPhase(state, input);
    state.stage = 'B';
    NT.meet(state, api); // 夜中の物音の相手と、また出会った（S4-A）
    if (offerEncounterChoice(state, input)) return state;
  }
  setPhaseGen(state, resolvePhase(state, input));
  if (runPhaseGen(state)) state.stage = 'A';
  return state;
}
/** 後半（遭遇と戦闘）はジェネレーター：見せ場（miseba.js）で止まり、選んだら同じ所から続く。状態の写しには入れない */
function setPhaseGen(state, g) { Object.defineProperty(state, '_phaseGen', { value: g, writable: true, enumerable: false, configurable: true }); }
function runPhaseGen(state) { const r = state._phaseGen.next(); if (r.done) { state._phaseGen = null; return true; } return false; }

const slotOf = (state) => SLOTS[state.slotIdx || 0];

/** 前半：方針・活動・移動・霊地・魔力・情報収集 */
function prepPhase(state, input) {
  const { rng, map } = state;
  const SL = slotOf(state);
  state.phase = SL.phase; state.slot = SL.key;
  state.phaseIndex = (state.turn - 1) * PPD + (state.slotIdx || 0);
  if ((state.slotIdx || 0) === 0) { D.chapterHeader(state, api); CH.dayStart(state, snapshotOf(state)); } // 毎朝の章扉（1日＝1章）
  if ((state.slotIdx || 0) === 0 && state.turn > 1) D.dawnDream(state, api, 'dawn'); // 夜明けの夢（DESIGN.md 127節）
  if ((state.slotIdx || 0) === 0) { UQ.morning(state, api); UQ.richMorning(state, api); LV.liveMorning(state); SO.soloMorning(state, api); SG.siegeMorning(state, api); SG.escortMorning(state, api); INF.infilMorning(state, api); FT.fateMorning(state, api); SIG.druidSense(state, api); SIG.sakeMorning(state, api); } // 英霊固有：朝刊（英雄議事録）／金銭に恵まれた英霊
  CH.slotStart(state);
  SF.tickFields(state, api); // 場の宝具の期限切れ
  for (const f of state.factions) SIG.tickBleed(state, f, api, false); // 継続ダメージ（戦闘の外）
  const restN = state.factions.filter((f) => f.alive && !f.hidden).length;
  log(state, 'header', `第${state.turn}日 ・ ${SL.label} ／ 残り${KANJI_NUM[restN] || restN}騎`, '', { slot: SL.key }); // 日数と残りの騎数は見出しに（シーンカード方式・作者 OK 12-16）
  CMD.linkCheck(state, api); // 連携が上がったら一言
  EG.lastTwoPhase(state, api); // 最後の二騎：決着がつくまで（作者 12-22）
  EG.finalNight(state, api); // 残り2騎の夜：「最後の夜」
  narrate(state, 'phaseOpen', { phase: state.phase, slot: SL.key, climate: state.map.stage?.climate }, {}, '', { flavor: true });
  BR.bridgeTalk(state, api); // つなぎ（段取り4）：前の時間帯の出来事から語り始める
  situationTalk(state, api); // 語り部 段階2：状況説明（分かっていること・分からないこと・噂）
  svSceneTalk(state, api); // 英霊シーンカード（英霊の描写 段階2）：状況×英霊の設定がそろった時だけ
  state._phaseStart = snapshotOf(state);
  for (const a of map.areas) {
    a.traces = a.traces.map((t) => ({ ...t, life: t.life - 1 })).filter((t) => t.life > 0);
    // 騒乱は少しずつ静まる（見晴らし・霊地・気候で静まりやすさが違い、霊格の高い英霊が居座ると静まりにくい）
    const held = state.factions.filter((f) => f.alive && f.location === a.id).reduce((s, f) => s + f.sc.spirit, 0);
    const hold = 1 - Math.min(0.6, held * SPIRIT.holdPer);
    a.disturbance = r2(Math.max(0, (a.disturbance || 0) - DISTURB.decay * a.riotDecay * hold));
  }

  const alive = state.factions.filter((f) => f.alive);

  // 0) 活動：睡眠・日常生活（仕事や学校）・聖杯戦争
  for (const f of state.factions) if (f.masterAlive && !f.retired) decideActivity(state, f, input);
  CA.sleepWatch(state, api); // マスターが眠る間、見張りのできる英霊は見張りに立つ

  // 1) 方針決定
  for (const f of alive) {
    if (f.id === state.playerId && input.playerPolicy && input.playerPolicy !== '自動') { f.policy = input.playerPolicy; f.policySource = 'プレイヤー'; }
    else { f.policy = decidePolicy(state, f); f.policySource = 'AI'; }
    if (!isSpecialPolicyAllowed(state, f, f.policy)) { f.policy = '偵察'; f.policySource += '（使えない方針のため偵察）'; }
  }
  // 方針の好き嫌い・不服従（絆に影響）
  for (const f of alive) if (f.activity === '戦争') policyTaste(state, f, api);
  // 外交：休戦・同盟・一時共闘の申し出と、協定の更新・裏切り
  diplomacyPhase(state, api, input);
  log(state, 'system', '各陣営の方針が定まった。', alive.map((f) => `${f.servant.class}:${f.activity === '戦争' ? f.policy : f.activity}(${f.policySource})`).join(' / '));

  // 2) 移動（眠っている・日常生活中の陣営は動かない）
  RP.npcRepair(state, api); // 敵の陣営：弱っていて、近くに敵がいなければ修復に入る
  for (const f of rng.shuffle(alive)) {
    f._drawnTo = null; f._step = null;
    if (f.repair) continue; // 霊基の修復中は、その場から動けない
    if (f.masterAlive && f.activity !== '戦争' && !f.split) continue; // 別行動中の英霊は、マスターが眠っていても動ける
    if (f.svBusySlot === state.phaseIndex) continue; // 英霊が道具作り・鍛冶の最中
    if (INF.isInfiltrating(f)) continue; // 潜入中の英霊は、潜入先と一緒に動く（infilSync）
    const dest = chooseDestination(state, f);
    const area = map.byId[dest];
    const from = f.location;
    if (dest !== f.location) {
      f._step = { from, to: dest }; // すれ違いの判定（最初の1区画）
      f.location = dest; if (!f.visited.includes(dest)) f.visited.push(dest);
      // ライダー：もう1区画進める
      if (CA.riderExtraStep(state, f)) { const d2 = chooseDestination(state, f); if (d2 !== f.location) { f.location = d2; if (!f.visited.includes(d2)) f.visited.push(d2); if (f.id === state.playerId) log(state, 'narr', `${S(f)}の駆ける足は止まらない。さらに${map.byId[d2].name}まで。`, 'ライダー：2区画移動', { factions: [f.id] }); } }
      if (f._drawnTo) {
        const to = map.byId[f._drawnTo];
        narrate(state, 'drawn', ctxOf(state, to), varsOf(state, f, null, to), `騒乱度${to.disturbance}に引き寄せられた → ${area.name}`, { factions: [f.id], area: dest });
      } else narrate(state, 'move', ctxOf(state, area), varsOf(state, f, null, area), `${f.policy} → ${area.name}`, { factions: [f.id], area: dest });
      // 主人公陣営の移動は、どこからどこへ・なぜ、を一目でわかるように
      if (f.id === state.playerId) {
        const who = f.split ? `${S(f)}（単独）` : f.alive ? `${f.master.name}と${S(f)}` : f.master.name;
        state._recallMove = from; // 移動のログの後に、追憶（着いた場所・橋）
        log(state, 'move', `【移動】${who}：${map.byId[from].name} → ${map.byId[f.location].name}${f._moveWhy ? `（${f._moveWhy}）` : ''}`, `方針：${f.policy}`, { factions: [f.id], area: f.location });
      }
      // 敵が主人公の陣地へ攻め込んできた（敵の移動はログに出ないので、着いた時だけ知らせる）
      const pl = state.factions.find((x) => x.id === state.playerId);
      if (f._assault && f._assault === pl?.id && f.location === pl.home && pl.location === pl.home && pl.masterAlive) log(state, 'narr', `拠点の守りが震えた。――${S(f)}の陣営が、こちらの陣地へ攻め込んできた！`, '攻め込み：好戦的な陣営が、陣地にこもる相手を狙った（drama.js ASSAULT）', { factions: [pl.id, f.id], area: f.location, important: true });
    } else if (f.id === state.playerId) {
      narrate(state, 'stay', ctxOf(state, area), varsOf(state, f, null, area), '', { factions: [f.id], area: dest, flavor: true });
    }
  }

  crossingPhase(state); // すれ違い：同じ道を逆向きに通った2陣営は、道の途中で鉢合わせることがある（DESIGN.md 124節）
  if (state._recallMove != null) { const pf = state.factions.find((x) => x.id === state.playerId); if (pf && !pf.split) RM.recallOnMove(state, pf, state._recallMove, api); state._recallMove = null; }
  INF.infilSync(state, api); // 潜入中の英霊の居場所を、潜入先に合わせる
  // 2.2) 英霊を失ったマスターは、はぐれサーヴァントを探して動く。出会えば再契約
  recontractPhase(state);
  SG.escortFollow(state, api); // 同盟者に同行しているマスターは、ついていく
  // 2.3) 決戦の約束：示し合わせた場所へ向かう
  duelGathering(state);

  // 2.5) 霊格の高い英霊は、居るだけで騒乱がじわりと溜まる
  for (const f of alive) {
    if (f.sc.spirit < SPIRIT.presenceMin) continue;
    const a = map.byId[f.location];
    a.disturbance = r2(Math.min(DISTURB.max, (a.disturbance || 0) + (f.sc.spirit - 1.2) * SPIRIT.presenceGain * a.riotSens));
  }

  // 3) 霊地確保
  for (const f of alive) {
    const area = map.byId[f.location];
    const others = alive.filter((e) => e !== f && e.location === f.location);
    if (f.activity === '戦争' && f.policy === '霊地確保' && LEYLINE[area.leyline].grade > 0 && area.owner !== f.id && !others.length && f.masterAlive) {
      const prev = area.owner; area.owner = f.id;
      narrate(state, 'claim', ctxOf(state, area), varsOf(state, f, null, area), `${area.name}（${area.leyline}）を確保${prev ? `（${prev}から奪取）` : ''}`, { factions: [f.id], area: area.id });
      log(state, 'narr', describeArea(rng, area), '', { area: area.id, factions: [f.id], flavor: true });
    }
  }

  // 4) 魔力の回復と維持（英霊の蓄え＋マスターの供給）
  for (const f of alive) manaPhase(state, f);
  const me = state.factions.find((f) => f.id === state.playerId);
  if (me?.alive && me._manaDetail) log(state, 'system', `${me.master.name}の魔力を確認。`, me._manaDetail, { factions: [me.id] });
  if (me && state.playerDest === me.location) { log(state, 'status', `移動先の${state.map.byId[me.location].name}に着いた。`, '', { factions: [me.id] }); state.playerDest = null; }

  // 4.5) 情報収集（痕跡調査・使い魔偵察・気配探り・文献調査）・特殊な方針・同行者の回復
  intelActions(state, alive.filter((f) => !f.masterAlive || f.activity === '戦争'));
  specialPolicyActions(state, alive.filter((f) => f.masterAlive && f.activity === '戦争'));
  D.prepHooks(state, api); // 使い魔・情報網・別行動中の調べもの・陣地の察知
  CA.classPassives(state, api, D.track); // アーチャーの目 など
  CA.baseAlert(state, api); // 拠点・確保した霊地に、別の陣営が入り込んでいる
  separator(state, 'situation', '―― 各陣営が、それぞれに動いた ――', state._phaseStart);
}

/** 主人公の現状を1行でログに出す（タブを開かなくても分かるように） */
function statusLog(state, me, SL) {
  const area = state.map.byId[me.location];
  const parts = [];
  if (me.alive) parts.push(`霊基 ${Math.round(me.sHp)}/${me.sMaxHp}`, `英霊の蓄え ${manaPerf(me).label}`);
  const fat = Math.round(ACTIVITY.useFatigue ? me.fatigue || 0 : 0);
  const sleepy = !ACTIVITY.useFatigue ? '' : fat >= ACTIVITY.penalty[0].at ? '（限界！ 眠らないと倒れる）' : fat >= ACTIVITY.penalty[1].at ? '（寝不足。決断「眠る」を考えよう）' : fat >= ACTIVITY.penalty[1].at - 15 ? `（あと${ACTIVITY.penalty[1].at - fat}で寝不足）` : '';
  parts.push(`魔力 ${Math.round(me.mana)}/${me.manaMax}`, `生命 ${me.mHp}/${me.mMaxHp}`, ...(ACTIVITY.useFatigue ? [`眠気 ${fat}${sleepy}`] : []));
  if (me.alive && me.will !== undefined) parts.push(`戦意 ${D.willTier(me.will)}`);
  if (me.repair) parts.push(`修復中（霊基+${RP.healOf(state, me)}／時間帯・動けない）`);
  parts.push(`令呪 ${me.seals}画`);
  parts.push(`所持金 ${Math.round(me.money || 0).toLocaleString('ja-JP')}円`);
  if (me.masterAlive && me.mana < me.manaMax * 0.3) parts.push('魔力が少ない：霊地か拠点で「眠る」と大きく回復（令呪1画でも3割戻る）');
  // 居場所が分かっている敵（同じ場所・隣・情報網や使い魔で追跡中）
  const seenAll = state.factions.filter((o) => o !== me && o.alive && !o.hidden).map((o) => {
    const here = o.location === me.location; const adj = area.neighbors.includes(o.location);
    if (!here && !adj && !D.tracked(state, me.id, o.id) && !state.disclosed[me.id]?.[o.id]) return null;
    return { o, t: `${S(o)}（${here ? 'ここ' : `${adj ? '隣の' : ''}${state.map.byId[o.location].name}`}）` };
  }).filter(Boolean);
  const seen = seenAll.filter((x) => !pactOf(state, me, x.o)).map((x) => x.t); // 協定中の相手は「敵の気配」に入れない
  // 協定（同盟・休戦・共闘）は、いつも見えるように（2026-12-03 ユーザーの決定：同盟相手が分かりづらい）
  const pacts = state.factions.filter((o) => o !== me && o.alive && pactOf(state, me, o)).map((o) => {
    const p = pactOf(state, me, o); const days = Math.max(1, Math.ceil((p.until - state.phaseIndex + 1) / PPD));
    return `${o.master.name}と${p.type}（残り${days}日）`;
  });
  const dest = state.playerDest && state.playerDest !== me.location ? `・移動先 ${state.map.byId[state.playerDest].name}` : '';
  const next = slotOf(state);
  // 前回から大きく変わっていなければ短く（全文は1日の終わりと、変化があった時だけ）
  const near = state.factions.filter((o) => o !== me && o.alive && !o.hidden && (o.location === me.location || area.neighbors.includes(o.location))).map((o) => o.id).join();
  const sig = { loc: me.location, seals: me.seals, near, pacts: pacts.map((x) => x.split('（')[0]).join(), sleepy: !!sleepy, dest, alive: me.alive, low: me.mana < me.manaMax * 0.3 || me.mHp < me.mMaxHp * 0.5 };
  const prev = me._statusSig;
  me._statusSig = sig;
  const same = prev && !sleepy && SL.key !== '夜' && Object.keys(sig).every((k) => prev[k] === sig[k]);
  if (same) {
    const nums = [me.alive ? `霊基${Math.round(me.sHp)}` : '', `魔力${Math.round(me.mana)}`, `生命${me.mHp}`, ACTIVITY.useFatigue ? `眠気${fat}` : ''].filter(Boolean).join('・');
    log(state, 'status', `【${SL.label}を終えて】${area.name}｜${nums}｜次は${next.label}`, '', { factions: [me.id], brief: true }); return;
  }
  log(state, 'status', `【${SL.label}を終えて】${me.master.name}：${area.name}${dest}｜${parts.join('・')}${seen.length ? `｜敵の気配：${seen.join('、')}` : ''}${pacts.length ? `｜協定：${pacts.join('、')}` : ''}｜次は${next.label}`, '', { factions: [me.id] });
}

/** 主人公が敵と同じ場所に居合わせたら、遭遇時の選択を出す（true＝選択待ちで止める） */
function offerEncounterChoice(state, input) {
  if (input.encounterMode === '自動') return false;
  const me = state.factions.find((f) => f.id === state.playerId);
  if (!me?.alive || !me.masterAlive || me.activity === '睡眠' || me.hidden) return false;
  const foes = state.factions.filter((f) => f !== me && f.alive && !f.hidden && f.location === me.location && !pactOf(state, me, f) && (!MEET.partedPair(state, me, f) || EG.mustSettle(state, me, f))); // 別れたばかりの相手とは、しばらく会わない（S4-B）
  if (!foes.length) return false;
  const last = foes.length === 1 && EG.mustSettle(state, me, foes[0]); // 決着の夜が決まった後：避ける・話すは選べない
  const st = last ? { stage: 'reunion', main: foes[0] } : MEET.preEncounter(state, me, foes); // 会うたびに話が1段進む（S4-B）
  if (st.auto) return false; // 続けて2度目：前の続きを流した（選択なし）
  if (!st.third) queueDecision(state, { kind: 'encounter', foes: foes.map((f) => f.id), at: state.phaseIndex, stage: st.stage, main: st.main.id, ...(last ? { last: true } : {}) });
  activateDecision(state, api);
  return !!state.pendingDecision;
}

/** すれ違い：同じ道を逆向きに通った2陣営が、道の途中で鉢合わせる。鉢合わせたら同じ場所に置き、あとはいつもの遭遇の判定 */
function crossingPhase(state) {
  const { rng, map } = state;
  const movers = state.factions.filter((f) => f.alive && f._step && !f.hidden && !INF.isInfiltrating(f));
  for (let i = 0; i < movers.length; i++) for (let j = i + 1; j < movers.length; j++) {
    const x = movers[i]; const y = movers[j];
    if (!x._step || !y._step || x._step.from !== y._step.to || x._step.to !== y._step.from) continue;
    const edge = map.edgeInfo ? map.edgeInfo(x._step.from, x._step.to) : { reinforce: 1 };
    const etype = map.edgeType ? map.edgeType(x._step.from, x._step.to) : '道';
    const p = r2(Math.min(CROSSING.max, CROSSING.base * (edge.reinforce ?? 1)));
    const hit = rng.chance(p);
    const stay = x.id === state.playerId ? x : y.id === state.playerId ? y : rng.pick([x, y]); const other = stay === x ? y : x;
    x._step = null; y._step = null;
    if (!hit) continue;
    other.location = stay.location; if (!other.visited.includes(stay.location)) other.visited.push(stay.location);
    const area = map.byId[stay.location];
    const P = state.playerId;
    if (stay.id === P || other.id === P) {
      const me = stay.id === P ? stay : other; const o = me === stay ? other : stay;
      log(state, 'narr', render(CROSSING_TEXT.me, { to: area.name, Bm: o.master.name }), `すれ違い（${etype}・${p}）→ ${area.name}で遭遇の判定`, { factions: [me.id, o.id], area: area.id, important: true });
    } else log(state, 'system', `${S(x)}の陣営と${S(y)}の陣営が、道の途中で鉢合わせた`, `すれ違い（${etype}・${p}）→ ${area.name}`, { factions: [x.id, y.id], area: area.id, flavor: true });
  }
}

/** 後半：遭遇と戦闘 → 消滅・監督役・勝敗 → 会話 → 次の時間帯へ */
function* resolvePhase(state, input) {
  const { rng, map } = state;
  const SL = slotOf(state);
  const phaseStart = state._phaseStart || snapshotOf(state);
  const alive = state.factions.filter((f) => f.alive);
  // 主人公の「回避」：成功すれば隣のエリアへ逃れる。失敗すれば追いつかれて戦いになる
  const me = state.factions.find((f) => f.id === state.playerId);
  const ord = state.encOrder && state.encOrder.at === state.phaseIndex ? state.encOrder : null;
  if (ord?.mode === 'avoid' && me?.alive) {
    const foes = state.factions.filter((f) => f !== me && f.alive && !f.hidden && f.location === me.location);
    const maxSpd = Math.max(0, ...foes.map((f) => f.sc.combat.spd));
    const p = r2(Math.max(0.1, Math.min(0.95, ENCOUNTER_CHOICE.avoidBase + CMD.cmdRetreat(me) + me.sc.combat.spd * ENCOUNTER_CHOICE.avoidPerSpd + maxSpd * ENCOUNTER_CHOICE.avoidPerEnemySpd + (state.climate.retreat || 0) + WY.waySlip(state, me) - (ord.again ? MEET_RULES.againAvoid : 0)) * RP.fleeMul(state, me)));
    if (rng.chance(p)) { retreat(state, me); log(state, 'narr', `${me.master.name}は敵との接触を避け、${map.byId[me.location].name}へと身を隠した。`, `回避成功（${p}）`, { factions: [me.id] }); MEET.afterAvoid(state, me, foes); }
    else {
      const chaser = foes.sort((x, y) => y.sc.combat.spd - x.sc.combat.spd)[0];
      log(state, 'narr', `逃げ切れなかった。${S(chaser)}が行く手を塞ぐ。`, `回避失敗（${p}）`, { factions: [me.id, chaser.id], keep: true }); // 「くわしく読む」にしまわない（避けたのに黙って戦いが始まったように見える）
      state.encOrder = { ...ord, mode: 'fight', target: chaser.id };
    }
  }
  // 主人公が技能で退く（SKILLCHECK_DRAFT 第5〜6節）：成功すれば必ず隣へ。失敗すると相手が先手で戦いになる
  if (ord?.mode === 'skill' && me?.alive) {
    const foes = state.factions.filter((f) => f !== me && f.alive && !f.hidden && f.location === me.location);
    const r = foes.length ? SC.escapeRun(state, me, foes, ord.skill, S) : null;
    if (r) {
      log(state, 'narr', r.text, r.detail, { factions: [me.id, ...foes.map((f) => f.id)] });
      if (r.help) for (const o of foes) intelEvent(state, o, me, 'contact', { amount: 0.8, inPerson: true }); // 英霊の手伝い：手の内を1つ見せる
      if (r.ok) retreat(state, me);
      else { const chaser = foes.sort((x, y) => y.sc.combat.spd - x.sc.combat.spd)[0]; state.encOrder = { ...ord, mode: 'fight', target: chaser.id }; state.forceAmbusher = chaser.id; }
    }
  }

  // 5) 遭遇と戦闘（同じエリアにいる陣営の組ごと。1フェイズに1陣営1戦まで）
  const fought = new Set();
  for (const area of map.areas) {
    const here = rng.shuffle(alive.filter((f) => f.alive && !f.hidden && !INF.isInfiltrating(f) && f.location === area.id)); // 潜伏中の監督役陣営・潜入中の英霊は表に出ない
    // 主人公が遭遇時に相手を選んでいたら、その組を最初に処理する（他の組に先に巻き込まれないように）
    const eo = state.encOrder && state.encOrder.at === state.phaseIndex ? state.encOrder : null;
    if (eo?.target) {
      const pi = here.findIndex((f) => f.id === state.playerId); const ti = here.findIndex((f) => f.id === eo.target);
      if (pi >= 0 && ti >= 0) { const p = here[pi]; const t = here[ti]; here.splice(0, here.length, p, t, ...here.filter((f) => f !== p && f !== t)); }
    }
    for (let i = 0; i < here.length; i++) for (let j = i + 1; j < here.length; j++) {
      const a = here[i]; const b = here[j];
      if (fought.has(a.id) || fought.has(b.id) || !a.alive || !b.alive) continue;
      // 主人公の遭遇時の選択（戦いを挑む／奇襲／交渉）
      const ord = state.encOrder && state.encOrder.at === state.phaseIndex && [a.id, b.id].includes(state.playerId) && [a.id, b.id].includes(state.encOrder.target) ? state.encOrder : null;
      if (!ord && MEET.partedPair(state, a, b) && !EG.mustSettle(state, a, b)) continue; // 別れたばかり：すれ違うだけ（S4-B）
      D.firstSight(state, a, b, api);
      W.onMeet(state, a, b, api); // 隠れていた因縁が判明する
      // マスター戦（主人公が選んだ／好戦的なAIマスターが仕掛けた）
      const md = ord?.mode === 'master' && D.canMasterDuel(state, a, b) ? (a.id === state.playerId ? [a, b] : [b, a]) : (!ord && !EG.mustSettle(state, a, b) ? D.aiMasterDuel(state, a, b) : null);
      if (ord?.mode === 'master' && !md) {
        const t = a.id === state.playerId ? b : a; const me2 = t === a ? b : a;
        const why = !t.masterAlive ? '相手のマスターはもういない' : t.split ? '相手のマスターはこの場にいない（英霊だけが動いている）' : t.activity !== '戦争' ? '相手のマスターはこの場にいない' : me2.split ? '自分は別行動中だ' : '条件が合わなかった';
        log(state, 'narr', `${t.master.name}とのマスター戦は成立しなかった――${why}。英霊同士の睨み合いになる。`, 'マスター戦 不成立', { factions: [me2.id, t.id] });
        state.encOrder = { ...ord, mode: 'fight' };
      }
      if (md) {
        const before = snapshotOf(state);
        fought.add(a.id); fought.add(b.id);
        D.masterDuel(state, area, md[0], md[1], api);
        separator(state, 'situation', `―― ${area.name}でのマスター戦が終わった ――`, before, [a.id, b.id], { factions: [a.id, b.id], area: area.id });
        continue;
      }
      if (ord?.mode === 'probe') { // 牽制して探る：刃は交えず、互いの手の内を少し見る
        const me2 = a.id === state.playerId ? a : b; const t2 = me2 === a ? b : a;
        const before = snapshotOf(state);
        fought.add(a.id); fought.add(b.id);
        log(state, 'narr', `${me2.master.name}と${S(me2)}は、${t2.master.name}の陣営と距離を保ったまま睨み合った。得物の構え、足運び、魔力の質――刃を交えずに、相手の手の内を探る。`, '牽制して探る：手がかり（自分多め・相手少し）／友好度−2', { factions: [a.id, b.id] });
        intelEvent(state, me2, t2, 'contact', { amount: 1.2, inPerson: true });
        intelEvent(state, t2, me2, 'contact', { amount: 0.5, inPerson: true });
        frelAdd(state, me2, t2, -2);
        MEET.afterMeet(state, a, b, 'probe'); // 別れ（S4-B）
        separator(state, 'situation', `―― ${area.name}での睨み合いが終わった ――`, before, [a.id, b.id], { factions: [a.id, b.id], area: area.id });
        continue;
      }
      const forceFight = ord && ['fight', 'ambush'].includes(ord.mode) && !pactOf(state, a, b);
      if (ord?.mode === 'ambush') state.forceAmbusher = state.playerId;
      state.forceTalk = ord?.mode === 'talk';
      // まず交流（話し合い）を試みる。休戦中なら戦わない／休戦破りなら必ず戦う
      const meetBefore = snapshotOf(state);
      const fid = !forceFight && !state.forceTalk && [a.id, b.id].includes(state.playerId) ? CH.foldBegin(state) : null; // 自分から起こしたのではない交流は、今日の二人に（⑤・作者 12-15）
      state._meetBreak = null; state._skipEncounter = false;
      const meet = forceFight || EG.mustSettle(state, a, b) ? 'battle' : factionMeet(state, area, a, b, api);
      CH.foldEnd(state);
      if (fid && meet !== 'talked') CH.unfold(state, fid); // 戦いになった・すれ違っただけ：その場で見せる
      state.forceTalk = false;
      if (meet === 'passed') continue; // 協定中の相手とすれ違っただけ：この2陣営はほかの相手と戦える
      if (meet === 'talked') {
        fought.add(a.id); fought.add(b.id);
        const nAfter = state.log.length;
        D.onTalk(state, a, b, api);
        if ([a.id, b.id].includes(state.playerId)) NR.threadAdd(state, a.id === state.playerId ? b.id : a.id, 'talk'); // 物語の糸（段階4）
        MEET.afterMeet(state, a, b, 'talked'); // はい、でも…と、別れ（S4-B）
        if (fid && (state.decQueue?.length || state.pendingDecision || state.log.slice(nAfter).some((e) => !e.factions || e.factions.includes(state.playerId)))) CH.unfold(state, fid); // 続きの文や選択がある：その場で見せる
        if (fid && state.log.some((e) => e.fold === fid)) state._fold = fid; // 区切り線もまとめる
        separator(state, 'situation', `―― ${area.name}での交流が終わった ――`, meetBefore, [a.id, b.id], { factions: [a.id, b.id], area: area.id });
        CH.foldEnd(state);
        continue;
      }
      const enc = encounterChance(state, area, a, b);
      if (meet === 'betrayal') { enc.value = 1; enc.detail = '休戦破り'; }
      if (forceFight) { enc.value = 1; enc.detail = ord.mode === 'ambush' ? '主人公が奇襲を仕掛けた' : '主人公が戦いを挑んだ'; }
      if (rng.chance(enc.value)) {
        fought.add(a.id); fought.add(b.id);
        // 乱入：同じエリアの第三陣営／途中参戦：隣のエリアから
        const joiners = here.filter((x) => x !== a && x !== b && x.alive && !fought.has(x.id) && wantsToJoin(state, x, a, b));
        joiners.forEach((x) => fought.add(x.id));
        const arrivals = adjacentArrivals(state, area, fought);
        arrivals.forEach((x) => fought.add(x.id));
        const parts = [a, b, ...joiners];
        if (!joiners.length && !arrivals.length && !state.forceAmbusher && TALK3.takeStrike(state, a, b)) state.forceAmbusher = state.playerId; // 話を終えた相手：最初の戦いは先手
        const ids = [...parts, ...arrivals].map((f) => f.id);
        const before = snapshotOf(state); const logStart = state.log.length;
        { const scene = describeArea(rng, area); const mb = state._meetBreak; // 話し合いが決裂した時は、戦いの前の情景の代わりに決裂のカード（段取り4）
          const pf = state.factions.find((f) => f.id === state.playerId);
          if (mb && pf && ids.includes(pf.id) && ids.includes(mb.id)) { BR.meetBreak(state, api, pf, state.factions.find((f) => f.id === mb.id), mb.kind, { area: area.id, factions: ids }); state._skipEncounter = true; }
          else log(state, 'narr', scene, '', { area: area.id, factions: ids, flavor: true }); }
        state._npUsed = false;
        const melee = joiners.length + arrivals.length > 0;
        state._fightKey = (state._fightKey || 0) + 1; const fightN0 = state.log.length; // 遠見：この戦いの行の始まり
        if (melee) yield* resolveMelee(state, area, parts, arrivals, enc);
        else { yield* resolveBattle(state, area, a, b, enc); frelAdd(state, a, b, FACTION_REL.delta.battle); }
        // 居合わせたが乱入しなかった陣営
        for (const x of here) if (x.alive && !ids.includes(x.id) && x.location === area.id) narrate(state, 'stayOut', ctxOf(state, area, { tone: [] }), varsOf(state, x, null, area), '', { factions: [x.id], flavor: true });
        // 騒乱度が上がり、周りの陣営が戦いを察知する
        // 騒乱度の上昇：基礎×騒乱感度（見晴らし・霊地）×参加英霊の平均霊格 ＋ 宝具・乱戦
        const all = [...parts, ...arrivals];
        const avgSpirit = all.reduce((s, f) => s + f.sc.spirit, 0) / all.length;
        const gain = r2(DISTURB.battle * area.riotSens * avgSpirit + (state._npUsed ? DISTURB.np * area.riotSens : 0) + (melee ? DISTURB.melee : 0));
        area.disturbance = r2(Math.min(DISTURB.max, (area.disturbance || 0) + gain));
        log(state, 'system', `騒乱度：${area.name} +${gain} → ${area.disturbance}`, `基礎${DISTURB.battle}×感度${area.riotSens}（見晴らし${area.visibility}・${area.leyline}）×平均霊格${r2(avgSpirit)}${state._npUsed ? ` ＋宝具${DISTURB.np}×感度` : ''}${melee ? ` ＋乱戦${DISTURB.melee}` : ''}`, { factions: all.map((f) => f.id) });
        watchBattle(state, area, [...parts, ...arrivals], fightN0);
        area.lastFight = { at: state.phaseIndex, ids: [...parts, ...arrivals].map((f) => f.id), np: !!state._npUsed };
        const down = [...parts, ...arrivals].filter((f) => !f.alive).map((f) => f.servant.class);
        const what = melee ? `${parts.length + arrivals.length}陣営の乱戦` : '交戦';
        if (ids.includes(state.playerId)) { // 場面の結び（C）
          const me = state.factions.find((f) => f.id === state.playerId);
          const foes = [...parts, ...arrivals].filter((f) => f !== me);
          const cl = closingLines(state, me, foes, area.id, melee, (foe) => NR.causeLine(state, me, foe, before, logStart), (kind, foe) => NR.closingRecall(state, me, foe, kind));
          const ck = closingKind(me, foes, area.id, melee);
          const mine = !ck?.others; // 倒れた相手を、自分の陣営が討ったか
          const uSlot = ck && mine && !me.split ? { foeDown: 'win', meleeDown: 'win', weFled: 'flee' }[ck.kind] : null; // 英霊ごとの固有シーン（段階3）：結末の後・こちらの様子の前
          const uText = uSlot && uniqueScene(state, me, uSlot, area.name);
          cl.forEach((t, n) => { if (uText && n === cl.length - 1) log(state, 'narr', uText, `英霊の固有シーン：${uSlot === 'win' ? '勝った後' : '退いた後'}`, { factions: [me.id], area: area.id, keep: true, sv: me.servant.id }); log(state, 'narr', t, '場面の結び', { factions: ids, area: area.id, keep: true }); });
          if (me.alive && !PER.speechAfterBattle(state, api, me, ck)) PER.breathAfterBattle(state, api, me, mine ? ck?.kind : null); // 人物のにじみ：息つく間（段階B）
          if (ck && { weFled: 1, foeFled: 1, draw: 1 }[ck.kind]) NR.threadAdd(state, ck.foe.id, { weFled: 'weFled', foeFled: 'fled', draw: 'draw' }[ck.kind]); // 物語の糸（段階4）
          if (ck) { const dk = !mine ? null : { foeDown: 'down', meleeDown: 'down', foeFled: 'repelled', draw: 'draw', weFled: 'weFled' }[ck.kind]; if (dk) NR.dayEvent(state, dk, ck.foe); if (dk) BR.setBridge(state, dk, ck.foe); state._closedAt = state.phaseIndex; }
        }
        separator(state, 'situation',
          down.length ? `―― ${area.name}での${what}、決着（${down.join('・')} 脱落） ――` : `―― ${area.name}での${what}が収まった ――`,
          before, ids, { factions: ids, area: area.id });
      } else {
        narrate(state, 'avoid', ctxOf(state, area), varsOf(state, a, b, area), `遭遇判定 ${enc.value} 不成立（${enc.detail}）`, { factions: [a.id, b.id], area: area.id });
        intelEvent(state, a, b, 'contact', { amount: 0.6, inPerson: true });
        intelEvent(state, b, a, 'contact', { amount: 0.6, inPerson: true });
        frelAdd(state, a, b, FACTION_REL.delta.avoid);
      }
    }
  }

  state._foughtSet = fought;
  // 6) 消滅判定
  for (const f of state.factions) {
    if (f.alive && f.sHp <= 0) {
      f.alive = false;
      const area = map.byId[f.location];
      narrate(state, 'vanish', ctxOf(state, area), varsOf(state, f, null, area), '', { factions: [f.id] });
      releaseLeylines(state, f);
    }
  }

  // 6.5) 監督役（通達・警告・討伐令・暗躍・正体）
  overseerPhase(state, api);
  MOT.motivePhase(state, api); // 監督役の真意：噂・独白
  CRS.crossingPhase(state, api); // 監督役との三幕の交錯：招き・頼み／取引・見届け
  EC.extraPhase(state, api); // エクストラクラス：自己回復・不和
  VS.vesselPhase(state, api); // 大アルカナ「女教皇」：器の弱り・残される・拾われる
  HM.hermitPhase(state, api); // 大アルカナ「隠者」：隠れた陣営の前触れ・見つかる・姿を現す
  FIN.finalePhase(state, api); // 監督役との因縁・終盤の出方・正体を現した時の決戦
  RL.rulerPhase(state, api); // ルーラーの裁定（β-1）
  LV.liveGuide(state, api); // ショーの案内（バーナム・カエサル）
  ST.stallPhase(state, api, input); // 膠着を防ぐ：停滞度と、他陣営からの仕掛け（P3-5）
  PR.pressurePhase(state, api); // 消極的すぎる時の圧力（P4-4）
  VW.vowPhase(state, api); // 個人的な誓い（P4-5）
  WI.wishPhase(state, api); // 願いの衝突（P5-1）
  TN.turnPhase(state, api); // 英霊ごとの転機（P5-2）

  // 7) 勝敗（潜伏中の監督役陣営がいれば、先に正体を現す）
  if (state.factions.filter((f) => f.alive && !f.hidden).length <= 1 && state.overseer?.hiddenFid) {
    state.overseer.forceReveal = true; revealIfEndgame(state, api);
  }
  if (state.factions.filter((f) => f.alive && !f.hidden).length <= 1) HM.revealHermit(state, api, null); // 念のため：隠者の陣営を残したまま終わらない
  EP.checkAllianceFinale(state, api); // 生き残りが同盟だけになったら、盟約の果てを選ぶ
  const rest = state.factions.filter((f) => f.alive);
  if (rest.length <= 1) {
    CH.todayCard(state, api); // まだ出していない今日の二人（⑤）
    state.over = true; state.winner = rest[0]?.id || null;
    const w = rest[0]; const area = w ? map.byId[w.location] : null;
    if (w) {
      narrate(state, 'victory', {}, varsOf(state, w, null, area));
      const own = servantLog(rng, w.servant, '勝利', varsOf(state, w, null, area));
      if (own) log(state, 'narr', own, '固有ログ: 勝利');
    } else narrate(state, 'noWinner', {}, {});
    separator(state, 'end', `【聖杯戦争 終結 ・ 第${state.turn}日 ${SL.label}】`, phaseStart);
    ACT.actEnd(state, api); // 終幕の見出し
    grailEnding(state);
    endingFlow(state);
    return state;
  }

  // 7.4) 真名を知らないマスターに、英霊が名を明かす（絆が召喚形式ごとのしきい値を超えたら）
  for (const f of state.factions) {
    if (!f.alive || !f.masterAlive || f.selfKnown !== false) continue;
    const th = SUMMON.types[f.summon]?.reveal?.[f.servant.deduction.nameDeclare] ?? 20;
    if (f.bond >= th) selfReveal(state, f, 'bond');
  }
  // 7.5) 幕間：日常会話（進行とは関係のない会話。絆が動く）
  for (const f of state.factions.filter((x) => x.alive && x.masterAlive)) {
    if (f.activity === '睡眠') continue; // 眠っている間は会話しない
    const p = f.id === state.playerId ? SL.dailyChance : BOND.dailyNpcChance * 0.5;
    if (rng.chance(p)) { if (f.id === state.playerId) CH.foldBegin(state); dailyTalk(state, f, api); CH.foldEnd(state); } // 主人公の日常会話は今日の二人に（⑤）
  }

  // 8) 時間帯の締めくくり → 次の時間帯へ（夜が終われば次の日）
  endOfSlot(state, SL);
  CH.slotEnd(state, SL, phaseStart, snapshotOf(state), api); // 静かなら畳んで1行／事件なら余韻
  flushBond(state, api); // 主人公の絆の上下を、理由つきで
  if (SL.key === '夜') CH.memoryTalk(state, api);             // 英霊の回想
  const endSnap = separator(state, 'phase', SL.key === '夜' ? `【第${state.turn}日 終了】` : `【${SL.label}の終わり ・ 第${state.turn}日】`, phaseStart);
  if (SL.key === '夜') { NR.dayHook(state, state._day?.snap, api); nightUnique(state); CH.todayCard(state, api); CH.chapterEnd(state, endSnap, api); } // 語り部の引き（段階3）→ // 今日の二人（⑤）→ 章の終わり    // 章の終わり：今日のまとめと次の日への引き
  state.slotIdx = ((state.slotIdx || 0) + 1) % PPD;
  if (state.slotIdx === 0) state.turn++;
  state.phase = slotOf(state).phase; state.slot = slotOf(state).key;
  ACT.actPhase(state, api); // 幕の進行：条件がそろえば、次の時間帯の最初に幕の見出し（S1）
  // 重大な選択（あれば、ここで進行を止めて主人公に選ばせる）
  scanDecisions(state, api);
  activateDecision(state, api);
  unlockDecisions(state, api);
  // 最後に（他の通知のあと、再生が止まる直前に）主人公の状態をまとめて出す
  const me2 = state.factions.find((f) => f.id === state.playerId);
  if (me2?.masterAlive && !me2.retired) { GD.slotAdvice(state, api); statusLog(state, me2, SL); } // 英霊・同行者の助言 → 状態
  CH.foldNotes(state, api); // 情報だけの行は1行にまとめる（S4-B）
  CH.afterSlot(state, api); // 飛ばした時間帯：区切り・状態の行も畳む／見せるものが続けば、まとまりを先に（S4-A）
}

/** 1ターン（＝1日：朝・昼・夕・夜） */
export function stepTurn(state, input) {
  const day = state.turn;
  let guard = 0;
  while (!state.over && !state.pendingDecision && state.turn === day && guard++ < PPD + 1) stepPhase(state, input);
  return state;
}
/** 複数日の一括（選択が来たら止まる。input.autoDecide=true なら自動で最初の選択肢を選ぶ＝検証用） */
export function stepTurns(state, n, input = {}) {
  const target = state.turn + n;
  let guard = 0;
  while (!state.over && state.turn < target && guard++ < n * PPD * 3) {
    while (input.autoDecide && state.pendingDecision) resolveDecision(state, state.pendingDecision.options[0].key);
    if (state.pendingDecision) break;
    stepPhase(state, { ...input, miseba: false }); // 一括で進める時は、見せ場で止めない
  }
  while (input.autoDecide && state.pendingDecision) resolveDecision(state, state.pendingDecision.options[0].key);
  return state;
}

function releaseLeylines(state, f) {
  state.map.areas.forEach((a) => { if (a.owner === f.id) a.owner = null; });
}

// ---------- 遭遇判定 ----------
const ENCOUNTER_ESCALATION = { from: 2, perDay: 0.03, max: 0.2 };
function encounterChance(state, area, a, b) {
  const P = PHASE[state.phase];
  let v = P.encounter + tagRule(area, 'encounter', state.phase) + LEYLINE[area.leyline].encounter + (state.climate.encounter?.[state.phase] || 0)
    + POLICIES[a.policy].encounter + POLICIES[b.policy].encounter
    + (companionActive(a) ? companionParam(a, 'visibility') : 0) + (companionActive(b) ? companionParam(b, 'visibility') : 0);
  let hide = 0;
  if (state.phase === 'day') hide = Math.max(0, ...area.tags.map((t) => LOCATION_TAG_RULES[t]?.dayHide || 0));
  v *= 1 - hide;
  v *= SLOTS[state.slotIdx || 0].encMul; // 時間帯（朝は少なく、夜は多い）
  if ([a, b].some((f) => f.masterAlive && f.activity === '日常')) v += ACTIVITY.dailyEncounter; // 日常生活中は人目がある
  if ([a, b].some((f) => f.id === state.playerId) && (state.avoidTargets || []).some((id) => id === a.id || id === b.id)) v += DECISION.avoidEncounter; // 主人公が避けると決めた相手
  if (state.overseer?.bounty && [a.id, b.id].includes(state.overseer.bounty.target)) v += 0.1;
  v += D.willEncounter(state, a, b); // 戦意・因縁
  v += RP.encMod(a) + RP.encMod(b); // 霊基の修復中は身を潜めている
  if ([a, b].some((f) => f.shelterSlot === state.phaseIndex)) v *= 0.1; // 監督役に匿われた次の時間帯（段階⑤）
  if ([a, b].some(sankoRei) && state.factions.filter((f) => f.alive).length > 3) v *= 0.85; // 三顧の礼（劉備）：敵対されにくい（ぶつかりにくい）。残り3陣営以下では効かない（作者の決定） // 討伐令の標的は狙われやすい
  v += Math.min(ENCOUNTER_ESCALATION.max, Math.max(0, state.turn - ENCOUNTER_ESCALATION.from) * ENCOUNTER_ESCALATION.perDay); // 日が進むほど、ぶつかりやすくなる（膠着の防止）
  if (state.factions.filter((f) => f.alive).length <= 2) v = Math.max(v, 0.85); // 最後の二騎は必ずと言っていいほどぶつかる
  if ((isDuelPair(state, a, b) && state.phase === 'night') || EG.mustSettle(state, a, b)) v = 1; // 示し合わせた決戦・最後の二騎
  if (RL.showPair(state, a, b)) v = 1; // 興行の対戦カード：大テントの中で必ず出会う
  const value = r2(clamp(v, 0.02, 0.95));
  return { value, detail: `基礎${P.encounter} 地形${r2(tagRule(area, 'encounter', state.phase))} 霊地${LEYLINE[area.leyline].encounter} 方針${POLICIES[a.policy].encounter}/${POLICIES[b.policy].encounter}${hide ? ` 昼の秘匿×${1 - hide}` : ''}` };
}

// ---------- 戦闘 ----------
function unitOf(f) {
  return { hp: f.sHp, maxHp: f.sMaxHp, manaShort: f.tags.includes('魔力不足') || f.tags.includes('枯渇'), combat: f.sc.combat };
}

/** 戦いの最中か（筆談の英霊は、戦いの中では手帳を使えない） */
function* resolveBattle(state, area, a, b, enc) { state._battling = true; state._fightIds = [a.id, b.id]; try { MB.battleOpen(state); SIG.weatherStart(state, [a.id, b.id], api); return yield* resolveBattleCore(state, area, a, b, enc); } finally { SIG.weatherClear(state); SIG.traceClear(state); SB.sealClear(state); CMD.tacClear(state); state._battling = false; state._fightIds = null; state._rdKey = null; } }
function* resolveBattleCore(state, area, a, b, enc) {
  const { rng } = state;
  RP.repairCaught(state, a, b, api); RP.repairCaught(state, b, a, api); // 修復の最中を見つかった
  a.record.battles++; b.record.battles++;
  EC.battleStart(state, [a, b], api); // フェイカーの偽装が割れる
  const relA = resolveRelation(a.servant, b.servant);
  const relB = resolveRelation(b.servant, a.servant);
  const met = state.foughtPairs?.[pairKey(a.id, b.id)] ? 'again' : 'first'; // 再戦の相手に「お初に」と言わない
  const ctxA = ctxOf(state, area, { ...relCtx(relA), cls: a.servant.class, met });
  const ctxB = ctxOf(state, area, { ...relCtx(relB), cls: b.servant.class, met });

  // 奇襲判定
  const ambushScore = (f) => r2(f.master.prof.ambush * 0.05 + (SIG.conspicuous(state, f) ? 0 : f.sc.combat.presence * 0.06) + // 蛇姫の契りで目立った日は気配遮断が効かない
    tagRule(area, 'ambush') + (POLICIES[f.policy].ambush || 0) + (state.climate.ambush || 0) - area.visibility * 0.03 + classMod(f, 'ambush', 0) + rng.float() * 0.3);
  // 同行者の見張りがいると奇襲されにくい
  // 寝不足の相手は奇襲されやすい（ambushDef はマイナス値）
  const sa = r2(ambushScore(a) - (companionActive(b) ? companionParam(b, 'watch') : 0) - fatiguePenalty(b).ambushDef + ST.plotAmbushMod(state, a, b)); // 奇襲の企み・警戒（P3-5）
  const sb = r2(ambushScore(b) - (companionActive(a) ? companionParam(a, 'watch') : 0) - fatiguePenalty(a).ambushDef + ST.plotAmbushMod(state, b, a));
  let ambusher = Math.abs(sa - sb) > 0.15 ? (sa > sb ? a : b) : null;
  let sleepAmbush = false;
  // 裏切った側は必ず奇襲
  for (const [x, y] of [[a, b], [b, a]]) if (state.betrayal[x.id] === y.id) { ambusher = x; delete state.betrayal[x.id]; }
  // 主人公が奇襲を選んだ／相手が眠っている（寝込みを襲う）
  if (state.forceAmbusher && [a.id, b.id].includes(state.forceAmbusher)) { ambusher = state.forceAmbusher === a.id ? a : b; state.forceAmbusher = null; }
  for (const [x, y] of [[a, b], [b, a]]) if (y.masterAlive && y.activity === '睡眠' && !y.split && !(y.alive && (y.watchUntil ?? -1) >= state.phaseIndex) && !(x.masterAlive && x.activity === '睡眠')) { ambusher = x; sleepAmbush = true; narrate(state, 'ambush', ctxOf(state, area, { cls: x.servant.class }), varsOf(state, x, y, area), `寝込みを襲った（${y.master.name}は眠っていた）`, { factions: [a.id, b.id], area: area.id }); }
  // 仕掛けられた罠
  if (area.trap && [a.id, b.id].includes(area.trap.owner)) {
    const owner = area.trap.owner === a.id ? a : b; const victim = owner === a ? b : a;
    const trapDmg = Math.round(DECISION_RULES.trapDamage * SIG.trapMul(state, owner)); // 破壊工作：罠が強い（森ならさらに）
    victim.sHp = Math.max(1, victim.sHp - trapDmg); ambusher = owner; delete area.trap;
    emit(state, DECISION_TALK.trapHit, {}, varsOf(state, owner, victim, area), 'narr', `罠：${victim.servant.class}に${trapDmg}ダメージ・奇襲`, { factions: [owner.id, victim.id] });
  }
  // 戦術3以上：相手の奇襲を見抜く（MASTER_SYSTEM_DRAFT 3-2）
  if (ambusher && !sleepAmbush) { const victim = ambusher === a ? b : a; if (CMD.seesAmbush(state, victim)) { log(state, 'narr', `――${victim.master.name}が先に気づいた。「来るぞ！」　奇襲は、奇襲にならなかった。`, `指揮：戦術${CMD.tacticsLv(victim)}で奇襲を見抜いた`, { factions: [a.id, b.id], area: area.id }); ambusher = null; } }
  const toEnd = EG.toTheEnd(state, a, b); state._toEnd = toEnd; // 最後の二騎：どちらかが倒れるまで
  if (state.duel?.final && toEnd) { ambusher = null; sleepAmbush = false; } // 落ち合った決戦に、奇襲は無い
  const noRetreat = toEnd || isDuelPair(state, a, b);

  narrate(state, 'encounter', ctxA, varsOf(state, a, b, area),
    `遭遇率 ${enc.value}（${enc.detail}）/ 関係: ${a.servant.class}→${relA.type}[${relA.source}${relA.note ? ':' + relA.note : ''}] ${b.servant.class}→${relB.type}[${relB.source}]`,
    { factions: [a.id, b.id], area: area.id });
  VET.veteranMeet(state, a, b, api); FT.fateMeet(state, a, b, api); SIG.concealMeet(state, a, b); // 前の英霊と、敵として／運命の相手との対面
  SN.snipedMeet(state, a, b, api); // 狙撃された恨み
  say(state, a, '遭遇', ctxA, { target: b.servant.class }, { _foe: b, _area: area });
  say(state, b, '遭遇', ctxB, { target: a.servant.class }, { _foe: a, _area: area });
  encounterRecall(state, a, b, ambusher, noRetreat);
  const morale = { [a.id]: 1, [b.id]: 1 };
  encounterBanter(state, area, a, b);
  encounterPsychology(state, area, a, b, ctxA, ctxB, morale);
  const hpBefore = { [a.id]: a.sHp, [b.id]: b.sHp };
  CX.climaxStart(state, [a, b], ambusher); // 最高潮の回収：始まりの戦力と見込み
  const fled = D.battleStart(state, area, a, b, ambusher, api); // 戦意・地の利。戦意が低すぎる側は戦わずに退く
  if (fled) { state._will = null; return; }
  if (ambusher && !sleepAmbush) {
    const victim = ambusher === a ? b : a;
    narrate(state, 'ambush', ctxOf(state, area, { cls: ambusher.servant.class }), varsOf(state, ambusher, victim, area), `奇襲スコア ${sa} vs ${sb}`, { factions: [a.id, b.id], area: area.id });
  }

  const used = { [a.id]: { np: false, seal: false, boost: morale[a.id] }, [b.id]: { np: false, seal: false, boost: morale[b.id] } };
  for (const f of [a, b]) if (f.sealBoost) { const sb = SB.sealBoost(state, f); f.sealBoost = false; log(state, 'narr', `${f.master.name}の令呪の命が、${S(f)}の霊基に満ちている。`, SB.sealNote(sb), { factions: [f.id] }); } // 決断の令呪「全力で戦え」
  for (const f of [a, b]) D.tacticStart(state, f, used, api, f === a ? b : a); // 主人公の戦い方（令呪で強化して挑む）
  FMN.formationStart(state, area, a, b, api); // 隊列（マスター前衛・英霊後衛）
  EG.battleOpen(state, area, a, b, api); // 終盤：残りの数・主従の覚悟
  SIG.forestOpen(state, area, a, b, api); // 森の隠形
  const relOf = (f) => (f === a ? relA : relB);
  let ended = false;
  // 援軍：同盟・共闘の相手が加勢する
  const helpers = [...assistantsFor(state, a, b).map((h) => ({ ...h, side: a, foe: b })), ...assistantsFor(state, b, a).map((h) => ({ ...h, side: b, foe: a }))];
  for (const h of helpers) {
    if (h.arrived) emit(state, DIPLO.assistArrive, {}, varsOf(state, h.f, h.foe, area), 'diplo', `援軍（隣のエリアから）`, { factions: [h.f.id, h.side.id] });
  }

  for (let round = 1; round <= (toEnd ? EG.LAST_TWO.maxRounds : COMBAT.roundsPerBattle) && !ended; round++) {
    state._round = round;
    if (toEnd && round >= EG.LAST_TWO.heatFrom) for (const f of [a, b]) used[f.id].boost *= 1 + EG.LAST_TWO.heat; // 長引くほど、互いに捨て身になる
    state._rdKey = `${state.log.length}:${round}`; // この合の地の文の印（④）
    for (const [x, y] of [[a, b], [b, a]]) SIG.bindRound(state, x, y, api, FMN.formationOf(state, y) === 'master'); // 呪縛：ラウンドの始めに縛り上げる（156節）
    const order = [a, b].sort((x, y) => (y.sc.combat.spd + rng.float() * 2 + (y === ambusher && round === 1 ? 5 : 0))
      - (x.sc.combat.spd + rng.float() * 2 + (x === ambusher && round === 1 ? 5 : 0)));
    for (const atk of order) {
      const def = atk === a ? b : a;
      if (!atk.alive || !def.alive || atk.sHp <= 0 || def.sHp <= 0) { ended = true; break; }
      const defHp = def.sHp;
      if (FMN.formationOf(state, atk) === 'master') FMN.masterFrontAction(state, area, atk, def, used, ambusher === atk && round === 1, api);
      else yield* servantAction(state, area, atk, def, used, relOf(atk), ambusher === atk && round === 1);
      if (used._end) { ended = true; break; } // 見せ場①で退いた
      if (defHp > 0 && def.alive) FMN.redirectToFront(state, area, def, atk, defHp - def.sHp, api); // 前衛のマスターが受け止める
      if (def.sHp < defHp) CMD.tacGuardHit(state, def, atk, api); // 陣形が逸らした（1度だけ）
      atk._npWide = false;
      awakenX(state, def, api, used); awakenX(state, atk, api, used); // 覚醒：一度だけ踏みとどまる
      if (def.sHp <= 0 || atk.sHp <= 0) { ended = true; break; }
      if (FMN.formationOf(state, atk) !== 'master') masterIntervention(state, area, atk, def, ambusher === atk);
      awakenX(state, def, api, used);
      if (def.sHp <= 0) { ended = true; break; }
    }
    // 援軍の攻撃
    for (const h of helpers) {
      if (ended || !h.f.alive || !h.foe.alive || h.foe.sHp <= 0) continue;
      const dmg = Math.max(1, Math.round(h.f.sc.combat.atk * 1.6 * PACT.assistDmgMul * rng.range(0.8, 1.2) - h.foe.sc.combat.def * 0.5));
      h.foe.sHp = Math.max(0, h.foe.sHp - dmg);
      awakenX(state, h.foe, api, used);
      emit(state, DIPLO.assist, ctxOf(state, area), varsOf(state, h.f, h.foe, area), 'narr', `援護 ${dmg}ダメージ（${h.f.servant.class}の攻撃${h.f.sc.combat.atk}×1.6×${PACT.assistDmgMul}）/ ${h.foe.servant.class} 残霊基${h.foe.sHp}`, { factions: [h.f.id, h.side.id, h.foe.id] });
      if (h.foe.sHp <= 0) ended = true;
    }
    for (const f of [a, b]) { SIG.tickBleed(state, f, api, true); awakenX(state, f, api, used); SIG.beastRound(state, f, api); if (f.sHp <= 0) ended = true; } // 継続ダメージ・獣化の再生
    if (round === 1 && !ended) { SN.battleWatch(state, area, [a, b], api, { canSnipe: true }); for (const f of [a, b]) { awakenX(state, f, api, used); if (f.sHp <= 0) ended = true; } } // 見張り中の主人公：目撃・横槍
    SB.sealTick(state, [a, b]); // 令呪の強化：残りのラウンドを減らす
    if (!ended) CMD.tacRoundEnd(state, round, [a, b], api); // 敵の癖を読む
    state._rdKey = null; // 令呪・撤退は1行ずつ（④）
    // ラウンド終了時：令呪・撤退
    for (const f of [a, b]) {
      if (ended) break;
      const foe = f === a ? b : a;
      const hpR = f.sHp / f.sMaxHp;
      EG.lowHp(state, f, used, api); // 霊基が軋む
      if (hpR < MB.MISEBA_RULES.crisisHp && f.sHp > 0 && f.id === state.playerId && !state._miseba?.crisis?.[f.id] && MB.canAsk(state, f)) { // 見せ場②
        state._miseba.crisis[f.id] = true;
        const r = yield* crisisScene(state, area, f, [foe], used, !noRetreat);
        if (r === 'end') { ended = true; break; }
        if (r) continue;
      }
      if (hpR < 0.25 && f.seals > 0 && f.masterAlive && !used[f.id].seal && f.sHp > 0) {
        used[f.id].seal = true; f.seals--; sealMana(state, f);
        const foeR = foe.sHp / foe.sMaxHp;
        const boost = toEnd ? true : foeR < 0.35 || f.master.personality === '好戦' ? rng.chance(0.8) : rng.chance(0.35);
        if (boost) {
          const sb = SB.sealBoost(state, f); f.sHp = Math.min(f.sMaxHp, f.sHp + COMBAT.seal.boostHeal);
          const extraHeal = BOND.effect[bondTier(f.bond)].sealHeal || 0;
          f.sHp = Math.min(f.sMaxHp, f.sHp + extraHeal);
          narrate(state, 'seal', ctxOf(state, area), varsOf(state, f, foe, area), `${SB.sealNote(sb)}・霊基+${COMBAT.seal.boostHeal}${extraHeal ? `+絆${extraHeal}` : ''} / 残り令呪${f.seals}`, { factions: [f.id] });
          bondChange(state, f, isProud(f.servant) ? BOND.event.sealBoostProud : BOND.event.sealBoost, '令呪による強化', api);
          say(state, f, '劣勢', ctxOf(state, area, relCtx(relOf(f))), {});
        } else {
          narrate(state, 'sealRetreat', ctxOf(state, area), varsOf(state, f, foe, area), `令呪(撤退) / 残り令呪${f.seals}`, { factions: [f.id] });
          bondChange(state, f, isProud(f.servant) ? BOND.event.sealRetreatProud : BOND.event.sealRetreat, isProud(f.servant) ? '令呪で撤退させられた屈辱' : '令呪で救われた', api);
          retreat(state, f); D.pursuit(state, area, f, foe, api); ended = true; break;
        }
      } else if (hpR < (D.tacticOf(state, f).retreatAt || COMBAT.retreatHpRatio) && f.sHp > 0 && !noRetreat && !D.tacticOf(state, f).noRetreat) {
        const ft = factionTier(frelGet(state, f, foe)); // 友好的な相手なら見逃してもらいやすい
        const msr = (f.masterAlive ? (MSH.perkLv(f.master, '生存術') * 0.06 + MSH.perkLv(f.master, '騎乗') * 0.04) / 3 + EQ.gearFx(f, 'retreat') : 0) // パーク・装備
          + ((f.smokeReady ?? -1) >= state.phaseIndex ? 0.25 : 0) + ((f.rideUntil ?? -1) >= state.phaseIndex ? 0.1 : 0); // 発煙弾・騎乗
        const eg = EG.retreatPenalty(state, f, foe, relOf(f).type); // 終盤・決戦は退きにくい
        const p = r2(SIG.traceRetreat(state, f, api, foe) + msr + CMD.cmdRetreat(f) + (D.tacticOf(state, f).retreat || 0) + 0.35 + f.sc.combat.spd * 0.06 + (POLICIES[f.policy].retreatBonus || 0) + (relOf(f).type === '同郷' ? 0.1 : 0) - (relOf(f).type === '宿敵' ? 0.15 : 0) + FREL_COMBAT.retreatBonus[ft] + (state.climate.retreat || 0) + classMod(f, 'retreat', 0) + EC.retreatAdj(state, f, foe, used) - eg.v + SF.skillRank(f, 'reset') * 0.04 + SIG.curtainRetreat(state, f) - SIG.fleeHate(f) + SIG.aweFlee(f, foe) + (f.masterAlive ? MY.retreatBonus(f.master) : 0) + SIG.dangerSense(f, foe) + SIG.forestRetreat(state, f)) * RP.fleeMul(state, f); // 修復の最中を見つかった（×0.5）・仕切り直し・マスターの神秘（未来視・風など）・窮地の智啓
        if (rng.chance(p)) {
          narrate(state, 'retreat', ctxOf(state, area), varsOf(state, f, foe, area), `撤退判定 ${p} 成功（敏捷${f.sc.combat.spd}${eg.v ? `・${eg.why.join('・')}で−${eg.v}` : ''}）`, { factions: [f.id] });
          retreat(state, f); D.pursuit(state, area, f, foe, api); ended = true; break;
        } else if (eg.v > 0) EG.noEscape(state, f, foe, api); // 退路を断たれた
      }
    }
    if (toEnd && ended && a.alive && b.alive) { for (const f of [a, b]) SF.endure(state, f, api); if (a.sHp > 0 && b.sHp > 0) ended = false; } // 踏みとどまったら、戦いは続く
  }

  state._rdKey = null; // 決着の文は1行ずつ（④）
  for (const h of helpers) frelAdd(state, h.f, h.side, 3); // 加勢してもらった恩
  // 共に戦った経験（主従の絆）
  for (const f of [a, b]) if (f.alive && f.sHp > 0) bondChange(state, f, BOND.event.battleTogether, '共に戦った', api);
  // 交戦で得た手がかり・戦場に残る痕跡
  a.lastBattleAt = state.phaseIndex; b.lastBattleAt = state.phaseIndex;
  RL.showFought(state, [a, b]); // 興行の対戦カードの二組が刃を交えた（決着の判定に使う）
  for (const [o, t] of [[a, b], [b, a]]) {
    if (t.alive) intelEvent(state, o, t, 'battle', { inPerson: true });
    area.traces.push({ fid: t.id, life: traceLife(state), strength: (used[t.id].np ? 1.5 : 1) * EC.traceMul(t), turn: state.turn }); // 偽装工作：痕跡が残りにくい
  }

  for (const f of [a, b]) SF.endure(state, f, api); // 続行系スキル：倒れても踏みとどまる
  D.afterBattle(state, area, a, b, hpBefore, api);
  SIG.traceSpare(state, area, a, b, api); // 臣下の技：諸葛亮の七縦七擒
  state._will = null;
  // 決着
  for (const [loser, winner] of [[a, b], [b, a]]) {
    if (loser.alive && loser.sHp <= 0) {
      loser.alive = false; winner.record.kills++; loser.killedBy = winner.id; EC.onDefeat(state, winner, loser, api);
      say(state, loser, '脱落', ctxOf(state, area, relCtx(relOf(loser))), {});
      narrate(state, 'defeat', ctxOf(state, area), varsOf(state, winner, loser, area), `${loser.servant.name}（${loser.servant.class}）脱落`, { factions: [loser.id, winner.id] });
      const own = servantLog(rng, loser.servant, '脱落', varsOf(state, loser, winner, area));
      if (own) log(state, 'narr', own, '固有ログ: 脱落', { factions: [loser.id, winner.id] });
      CX.climaxDefeat(state, winner, loser, api, () => say(state, winner, '勝利', ctxOf(state, area, relCtx(relOf(winner))), {})); // 最高潮の回収・勝利の台詞・絆
      releaseLeylines(state, loser);
      becomeLone(state, loser);
      break;
    }
  }
  if (a.alive && b.alive && a.location === b.location) {
    narrate(state, 'disengage', ctxOf(state, area), varsOf(state, a, b, area), `残霊基 ${a.servant.class} ${a.sHp}/${a.sMaxHp}・${b.servant.class} ${b.sHp}/${b.sMaxHp}`, { factions: [a.id, b.id], area: area.id });
  }
  for (const f of [a, b]) if (SIG.awakenFade(state, f, api)) { releaseLeylines(state, f); becomeLone(state, f); } // 覚醒の代償
  battleModeHint(state, [a, b]);
}

/** 戦い方が自動のまま、主人公が初めて戦った後：自分で選べる設定があることを一度だけ教える（ベータ版の感想から・2026-12-05） */
const BATTLE_MODE_HINT = 'この戦いは自動で進みました。決断タブの「戦闘」を「戦い方を都度指示する」にすると、全力・慎重・マスター援護・令呪で強化 から、戦い方を自分で選べます。';
function battleModeHint(state, fs) {
  if (state.battleMode === '都度指示する' || !fs.some((f) => f.id === state.playerId)) return;
  GD.hintOnce(state, 'battleMode', BATTLE_MODE_HINT, api);
}


/** 覚醒の前に、見せ場で得た「一度だけ踏みとどまる」を確かめる */
function awakenX(state, f, a, used) { if (MB.lastStand(state, f, api)) return true; return SIG.awaken(state, f, a, used); }
const KW = (np) => (/対界/.test(np.type + np.desc) ? 1.6 : /対城/.test(np.type + np.desc) ? 1.35 : /対軍|対陣/.test(np.type + np.desc) ? 1.15 : 1);
/** マスターの台詞（見得） */
const masterSay = (state, f, foe, area, t, detail = '見得') => log(state, 'speech', `${f.master.name}：${MB.fill(t, state, f, foe, area)}`, detail, { factions: [f.id], speaker: 'master' });
const servantReply = (state, f, key) => log(state, 'speech', `${S(f)}：${MB.replyOf(state, f, key)}`, `見得の応え（${MB.toneKey(f)}）`, { factions: [f.id] });
/** 見せ場の「退く」：いつもの撤退の見込み（簡単な形） */
function misebaFleeChance(state, f, foe = null) {
  return r2(Math.min(0.9, (state._inMelee ? 0.45 : 0.35) + SIG.traceRetreat(state, f, api) + CMD.cmdRetreat(f) + f.sc.combat.spd * 0.06 + (POLICIES[f.policy]?.retreatBonus || 0) + (state.climate.retreat || 0) + SIG.curtainRetreat(state, f) - SIG.fleeHate(f) + SIG.aweFlee(f, foe) + (f.masterAlive ? MY.retreatBonus(f.master) : 0)));
}
/** 身を挺して前に出る：失敗したマスターは宝具の余波を受ける（命を落とすことがある） */
function masterHurt(state, area, f, foe) {
  if (!f.masterAlive) return;
  const R = MB.MISEBA_RULES.shield;
  const home = f.workshop && f.location === f.home ? 0.8 : 1;
  const cut = Math.max(0.5, 1 - f.master.prof.body * 0.05);
  const dmg = Math.max(1, Math.round(f.mMaxHp * R.hurt * home * cut * EQ.gearFx(f, 'guard') * ART.artGuard(f.master) * SIG.traceMasterDmg(state, f, api, foe))); // 臣下の技：趙雲の守り
  f.mHp = Math.max(0, f.mHp - dmg);
  log(state, 'narr', `${f.master.name}は宝具の余波を受けた。`, `身を挺した代償：マスターの生命−${dmg}（最大${f.mMaxHp}の${Math.round(R.hurt * 100)}%×陣地${home}×体術${r2(cut)}×防具・戦闘術）→ ${f.mHp}`, { factions: [f.id], important: true });
  if (f.mHp <= 0) {
    f.masterAlive = false; addTag(f, 'マスター喪失');
    narrate(state, 'masterDown', ctxOf(state, area), varsOf(state, foe, f, area), `身を挺して前に出た${f.master.name}は、帰らなかった`, { factions: [f.id] });
    becomeStray(state, f); releaseLeylines(state, f);
  }
}
/** 見せ場①：敵が宝具を構えた。戻り値 { cancel }（宝具は放たれない）／{ mul, result, detail, after } */
function* npScene(state, area, atk, def, used, np, npCost) {
  const { rng } = state; const me = def; const foe = atk; const R = MB.MISEBA_RULES;
  const dPick = INF.npUsable(me) && SIG.beastNpOk(state, me) && !TN.turnNpSealed(me) && !used[me.id].np ? SF.pickNP(state, me, foe, true) : { np: null };
  const dCost = dPick.np ? r2(me.sc.mana.costs.np * classMod(me, 'npCost') * (dPick.trump ? SF.SKILL_FX.trumpCost : 1) * SIG.npCostMul(me)) : 0;
  const opts = [];
  if (dPick.np && (me.forceNP || me.mana + Math.max(0, me.svMana) >= dCost * 0.8)) opts.push(MB.opt('clash'));
  opts.push(MB.opt('endure'), MB.opt('dodge'));
  if (me.seals > 0) opts.push(MB.opt('sealGuard'));
  opts.push(MB.opt('shield'));
  if (state._inMelee || (!isDuelPair(state, atk, def) && !EG.toTheEnd(state, atk, def))) opts.push(MB.opt('flee'));
  const key = yield* MB.ask(state, 'np', me, foe, area, opts, api);
  if (!key) return { mul: 1 };
  const fx = { factions: [me.id, foe.id] };
  const F = (t) => MB.fill(t, state, me, foe, area);
  const payNP = (f, cost) => { if (f.forceNP) f.forceNP = false; else spendMana(state, f, r2(cost * classMod(f === me ? foe : me, 'foeCost'))); }; // ルーラーの裁定：相手の魔力消費が増える
  switch (key) {
    case 'clash': {
      masterSay(state, me, foe, area, MB.MIE.clash);
      D.npPrelude(state, me, area, api);
      const meSay = () => say(state, me, '宝具', ctxOf(state, area), { np: dPick.np.name }); // 押し勝った時は、続く宝具の処理の中で言う
      const pa = MB.clashPower(state, foe, np, KW(np)); const dK = SIG.sanguoAsKind(state, me, foe, dPick.np); const pd = MB.clashPower(state, me, dK, KW(dK)); // 劉備の虹色：激突の押しも格上げ
      const C = R.clash; const gap = r2(Math.abs(pa - pd) / Math.max(pa, pd));
      const det = `宝具の激突：『${np.name}』${pa} vs 『${dPick.np.name}』${pd}（ランク×種別×連携×幸運×揺れ）・差${Math.round(gap * 100)}%`;
      state._npUsed = true; used[foe.id].np = true;
      const seen = () => { intelEvent(state, me, foe, 'np', { inPerson: true }); intelEvent(state, foe, me, 'np', { inPerson: true }); }; // 結果の後に、互いの宝具を見た手がかり
      if (gap < C.tie) {
        meSay(); used[me.id].np = true; payNP(foe, npCost); payNP(me, dCost);
        for (const x of [me, foe]) x.sHp = Math.max(0, x.sHp - C.tieDmg);
        log(state, 'climax', F(MB.RESULT.clashTie), `${det} → 相殺（どちらも霊基−${C.tieDmg}）`, { ...fx, important: true, cutin: { kind: 'np', np: dPick.np.name } });
        seen(); return { cancel: true };
      }
      if (pd > pa) {
        payNP(foe, npCost);
        log(state, 'climax', F(MB.RESULT.clashWin), `${det} → 押し勝った（相手の宝具は消える・こちらの宝具×${C.winMul}）`, { ...fx, important: true });
        intelEvent(state, me, foe, 'np', { inPerson: true });
        yield* servantAction(state, area, me, foe, used, resolveRelation(me.servant, foe.servant), false, { forceNP: dPick.np, trump: dPick.trump, npMul: C.winMul, noMiseba: true });
        return { cancel: true };
      }
      meSay(); used[me.id].np = true; payNP(me, dCost);
      const mul = r2(Math.max(0.05, 1 - (pd / pa) * C.loseCut));
      log(state, 'climax', F(MB.RESULT.clashLose), `${det} → 押し負けた（受ける被害×${mul}）`, { ...fx, important: true, cutin: { kind: 'np', np: dPick.np.name } });
      intelEvent(state, foe, me, 'np', { inPerson: true });
      return { mul };
    }
    case 'endure': {
      masterSay(state, me, foe, area, MB.MIE.endure); servantReply(state, me, 'endure');
      const p = MB.endureChance(me, np); const ok = rng.chance(p);
      if (ok) MB.setRoundMul(state, me, R.endure.rally, '相手の動揺');
      return { mul: ok ? R.endure.okMul : R.endure.ngMul, result: ok ? MB.RESULT.endureOk : MB.RESULT.endureNg, detail: `受けて立つ：耐える見込み${Math.round(p * 100)}%（耐久＋幸運と、相手の宝具『${np.name}』${np.rank}・${MB.npKind(np)}${MB.guardPenalty(me, np) ? `・マスターをかばう−${Math.round(MB.guardPenalty(me, np) * 100)}%` : ''}）→ ${ok ? `耐えた（被害×${R.endure.okMul}・次のラウンドの攻撃×${R.endure.rally}）` : `耐えきれない（被害×${R.endure.ngMul}）`}` };
    }
    case 'dodge': {
      masterSay(state, me, foe, area, MB.MIE.dodge);
      const d = MB.dodgeChance(me, np, foe); const ok = rng.chance(d.p); const st = me.servant.combatStats || me.servant.stats || {};
      return { mul: ok ? R.dodge.okMul : R.dodge.ngMul, result: ok ? MB.RESULT.dodgeOk : MB.RESULT.dodgeNg, detail: `回避：躱す見込み${Math.round(d.p * 100)}%（敏捷${st.agi ?? '?'}・幸運${st.luk ?? '?'}${d.skill ? `・${d.skill}` : ''}と、相手の宝具『${np.name}』${np.rank}・${MB.npKind(np)}${d.guard ? `・マスターをかばう−${Math.round(d.guard * 100)}%` : ''}）→ ${ok ? '躱した（被害0）' : `躱しきれない（被害×${R.dodge.ngMul}）`}` };
    }
    case 'sealGuard': {
      me.seals--; sealMana(state, me); const sb = SB.sealBoost(state, me);
      log(state, 'narr', `${me.master.name}は令呪を掲げた。${F(MB.sealLine(me, 'guard'))}`, `${SB.sealNote(sb)} ／ 残り${me.seals}画`, { factions: [me.id] });
      bondChange(state, me, isProud(me.servant) ? BOND.event.sealBoostProud : BOND.event.sealBoost, '令呪による強化', api);
      used[me.id].seal = true;
      return { mul: R.sealGuard, result: MB.RESULT.sealGuard, detail: `令呪で耐えさせる：被害×${R.sealGuard}` };
    }
    case 'shield': {
      log(state, 'narr', F(MB.MIE.shield), '見得', fx);
      const c = MB.shieldChances(state, me, foe); const ok = rng.chance(c.any);
      const how = ok ? (rng.chance(c.a / Math.max(0.001, c.a + c.b)) ? 'servant' : 'master') : null;
      const det = `身を挺して前に出る：敵の英霊が手を緩める${Math.round(c.a * 100)}%・敵のマスターが止める${Math.round(c.b * 100)}%（合わせて${Math.round(c.any * 100)}%）→ ${how === 'servant' ? '英霊が手を緩めた' : how === 'master' ? 'マスターが止めた' : '失敗'}`;
      if (how === 'master') { log(state, 'climax', F(MB.RESULT.shieldMaster), `${det}（宝具は放たれない）`, { ...fx, important: true }); bondChange(state, me, R.shield.bond, '身を挺して前に出た', api); return { cancel: true }; }
      if (how === 'servant') return { mul: 0, result: MB.RESULT.shieldServant, detail: `${det}（宝具が逸れた・被害0）`, bond: R.shield.bond };
      return { mul: 1, result: MB.RESULT.shieldNg, detail: det, after: 'shieldNg' };
    }
    case 'flee': {
      masterSay(state, me, foe, area, MB.MIE.flee);
      const p = misebaFleeChance(state, me, foe);
      if (rng.chance(p)) {
        log(state, 'narr', F(MB.RESULT.fleeOk), `退く：見込み${Math.round(p * 100)}% → 成功（宝具が放たれる前に離脱）`, fx);
        retreat(state, me); if (state._inMelee) used._out = me.id; else { D.pursuit(state, area, me, foe, api); used._end = true; }
        return { cancel: true };
      }
      return { mul: 1, result: MB.RESULT.fleeNg, detail: `退く：見込み${Math.round(p * 100)}% → 失敗（背中に宝具を受ける）` };
    }
  }
  return { mul: 1 };
}
/** 見せ場②：霊基が危うい。'end'（退いた）／true（選んだ）／null（出さなかった＝いつもの自動） */
function* crisisScene(state, area, f, foes, used, canRetreat) {
  const { rng } = state; const R = MB.MISEBA_RULES; const foe = foes[0] || null;
  const opts = [];
  if (f.seals > 0) { opts.push(MB.opt('hold')); if (!(foe && !state._inMelee && EG.toTheEnd(state, f, foe))) opts.push(MB.opt('sealRetreat')); }
  if (f.seals === 3 && !f.gambleUsed) opts.push(MB.opt('gamble'));
  if (f.selfKnown !== false && foes.some((o) => !state.intel?.[o.id]?.[f.id]?.revealed)) opts.push(MB.opt('name'));
  opts.push(MB.opt('trust'));
  if (!f.seals && canRetreat) opts.push(MB.opt('crisisFlee'));
  const key = yield* MB.ask(state, 'crisis', f, foe, area, opts, api);
  if (!key) return null;
  used[f.id].seal = true; // この戦いでは、もう自動の令呪は使わない
  const fx = { factions: [f.id, ...(foe ? [foe.id] : [])] };
  const F = (t) => MB.fill(t, state, f, foe, area);
  switch (key) {
    case 'hold': {
      f.seals--; sealMana(state, f); const sb = SB.sealBoost(state, f);
      const extra = BOND.effect[bondTier(f.bond)].sealHeal || 0;
      f.sHp = Math.min(f.sMaxHp, f.sHp + COMBAT.seal.boostHeal + extra);
      log(state, 'narr', `${f.master.name}は令呪を掲げた。${F(MB.sealLine(f, 'hold'))}`, `${SB.sealNote(sb)}・霊基+${COMBAT.seal.boostHeal}${extra ? `+絆${extra}` : ''} ／ 残り${f.seals}画`, { factions: [f.id] });
      log(state, 'narr', F(MB.RESULT.hold), '', fx);
      bondChange(state, f, isProud(f.servant) ? BOND.event.sealBoostProud : BOND.event.sealBoost, '令呪による強化', api);
      return true;
    }
    case 'sealRetreat': {
      f.seals--; sealMana(state, f);
      log(state, 'narr', `${f.master.name}は令呪を掲げた。${F(MB.sealLine(f, 'retreat'))}`, `令呪（撤退） ／ 残り${f.seals}画`, { factions: [f.id] });
      log(state, 'narr', F(MB.RESULT.sealRetreat), '', fx);
      bondChange(state, f, isProud(f.servant) ? BOND.event.sealRetreatProud : BOND.event.sealRetreat, isProud(f.servant) ? '令呪で撤退させられた屈辱' : '令呪で救われた', api);
      retreat(state, f); if (!state._inMelee && foe) D.pursuit(state, area, f, foe, api);
      return 'end';
    }
    case 'gamble': {
      f.gambleUsed = true; f.seals = 0; sealMana(state, f, SEAL_MANA * 3);
      log(state, 'narr', `${F(MB.MIE.gambleLead)}${F(MB.sealLine(f, 'gamble'))}`, '令呪三画の大博打（令呪は0に）', { factions: [f.id], important: true });
      f.sHp = f.sMaxHp; SB.sealBoost(state, f); const sb = SB.sealBoost(state, f);
      if (f.servant.noblePhantasms?.length) { f.forceNP = true; used[f.id].np = false; }
      log(state, 'climax', F(MB.RESULT.gamble), `霊基が全部戻る・宝具をもう一度（魔力不要）・${SB.sealNote(sb)}`, { ...fx, important: true });
      log(state, 'narr', F(MB.RESULT.gambleBond), '', { factions: [f.id] });
      bondChange(state, f, R.gamble.bond, 'すべての令呪を賭けてくれた', api);
      return true;
    }
    case 'name': {
      log(state, 'narr', F(MB.MIE.name), '見得', { factions: [f.id], important: true });
      for (const o of foes) if (o.alive) intelEvent(state, o, f, 'declare', { full: true, inPerson: true }); // 真名は相手に知られる
      const p = MB.nameChance(f); const ok = rng.chance(p);
      if (ok) {
        servantReply(state, f, 'name');
        const sb = SB.sealBoost(state, f); MB.setStand(state, f, 1, '真名を叫ぶ');
        log(state, 'narr', `${S(f)}の霊基に、名の重みが満ちていく。`, `真名を叫ぶ：見込み${Math.round(p * 100)}% → 成功（令呪なしの強化：${SB.sealNote(sb).replace(/^令呪の強化/, '')}・この戦いで一度だけ踏みとどまる）`, fx);
      } else {
        for (const o of foes) MB.setRoundMul(state, o, R.name.foeMul, '勢いづく');
        log(state, 'narr', F(MB.RESULT.nameNg), `真名を叫ぶ：見込み${Math.round(p * 100)}% → 失敗（次のラウンドの相手の攻撃×${R.name.foeMul}）`, fx);
      }
      return true;
    }
    case 'trust': {
      log(state, 'narr', F(MB.MIE.trust), '見得', { factions: [f.id] });
      servantReply(state, f, 'trust');
      MB.setRoundMul(state, f, R.trust.mul, '奮い立つ');
      const p = R.trust.endure[bondTier(f.bond)] || 0; MB.setStand(state, f, p, '信じて任せる');
      bondChange(state, f, R.trust.bond, '令呪に頼らず信じてくれた', api);
      log(state, 'system', `英霊を信じて任せる：次のラウンドの攻撃×${R.trust.mul}・霊基が尽きた時に踏みとどまる見込み${Math.round(p * 100)}%`, '', { factions: [f.id], flavor: true });
      return true;
    }
    case 'crisisFlee': {
      masterSay(state, f, foe, area, MB.MIE.flee);
      const p = misebaFleeChance(state, f, foe);
      if (rng.chance(p)) { narrate(state, 'retreat', ctxOf(state, area), varsOf(state, f, foe, area), `退く：見込み${Math.round(p * 100)}% → 成功`, { factions: [f.id] }); retreat(state, f); if (!state._inMelee && foe) D.pursuit(state, area, f, foe, api); return 'end'; }
      log(state, 'narr', foe ? `逃げ切れなかった。${S(foe)}が行く手を塞ぐ。` : '逃げ切れなかった。', `退く：見込み${Math.round(p * 100)}% → 失敗`, fx);
      return true;
    }
  }
  return true;
}


/** 撤退：路地・地下道など逃げやすい道が選ばれやすい */
function retreat(state, f) {
  const area = state.map.byId[f.location];
  const n = state.rng.weighted(area.neighbors, (id) => state.map.edgeInfo(area.id, id).escape);
  f.location = n || f.location;
}

function* servantAction(state, area, atk, def, used, rel, isAmbush, opt = {}) { // opt.forceNP：宝具の激突で押し勝った側の宝具（必ず撃つ・npMul を掛ける・見せ場は出さない）
  const { rng } = state;
  const vars = varsOf(state, atk, def, area);
  const ctx = ctxOf(state, area, { cls: atk.servant.class, ...relCtx(rel) });

  // マスター狙い
  const hs = SIG.humanSlayer(atk); // 生身の人間への特攻
  const tm = r2((COMBAT.servantTargetsMasterBase + (atk.servant.class === 'アサシン' ? 0.08 : 0) + (atk.policy === '暗躍' ? 0.05 : 0) + (isAmbush ? 0.05 : 0)) * hs);
  if (!opt.forceNP && def.masterAlive && rng.chance(tm) && !EC.vowGuard(state, def, atk, api, () => rng.int(3, 8))) { // シールダー：守りの誓い（英霊が割って入る）
    narrate(state, 'masterTargeted', ctx, vars, `マスター狙い確率 ${r2(tm)}`, { factions: [atk.id, def.id] });
    const surv = r2(Math.min(0.95, humanSurviveChance(def.master, { terrainMatch: terrainMatch(def, area), guarded: !isAmbush }) / hs + SIG.dangerSense(def, atk) + ART.artEvade(def.master))); // 戦闘術の身のこなし // 窮地の智啓：マスターの危機にも幸運を呼び込む
    if (SF.oathNonlethal(state, area) || rng.chance(surv)) { // 誓約「殺さない」の場では、マスターも死なない
      def.mHp = Math.max(1, def.mHp - Math.round(rng.int(3, 8) * hs * SIG.traceMasterDmg(state, def, api, atk))); // 臣下の技：趙雲の守り
      narrate(state, 'masterSurvive', ctx, vars, `生存確率 ${surv}（体術${def.master.prof.body} 策謀${def.master.prof.scheme} 庇護${!isAmbush}）→ 生存 / マスターHP ${def.mHp}/${def.mMaxHp}`, { factions: [atk.id, def.id] });
      if (!isAmbush) bondChange(state, def, BOND.event.guardedMaster, '身を挺してマスターを守った', api);
    } else {
      def.mHp = 0; def.masterAlive = false; addTag(def, 'マスター喪失');
      narrate(state, 'masterDown', ctx, vars, `生存確率 ${surv} → 失敗。${def.servant.class}は魔力供給を失った`, { factions: [def.id] });
      becomeStray(state, def);
      releaseLeylines(state, def);
    }
    return;
  }

  const costs = atk.sc.mana.costs;
  const pol = POLICIES[atk.policy];
  const atkR = atk.sHp / atk.sMaxHp; const defR = def.sHp / def.sMaxHp;
  const pwRatio = r2((atk.sc.power.value / def.sc.power.value) ** COMBAT.pwRatioExp);
  const lm = locClassMul(area, atk.servant.class);
  const pm = PHASE[state.phase].combatMul;
  const relMul = rel.type === '宿敵' ? 1.1 : 1;
  const bondMul = atk.masterAlive ? BOND.effect[bondTier(atk.bond)].atkMul : 1; // 絆が高いほど力を発揮
  const frelMul = FREL_COMBAT.dmgMul[factionTier(frelGet(state, atk, def))];    // 友好的な相手には手加減、敵視なら容赦しない
  const duel = atk.id === state.playerId && def.id === state.duelTarget ? DECISION.duelMorale : 1; // 主人公が決戦を挑んだ相手
  const perf = manaPerf(atk); // 魔力の充足度
  const away = atk.location !== atk.home;
  const cls = classMod(atk, 'atk') * EC.atkMul(state, atk, def) * (1 + (atk.trainBonus || 0)); // 忘却補正 // クラスの得意不得意・修行の成果
  const boost = r2(used[atk.id].boost * MB.roundMul(state, atk) * bondMul * frelMul * coopMul(state, atk, def) * duel * perf.mul * cls * D.combatMul(state, atk, def, area)); // 地の利・陣地・戦意・別行動 // 共闘の標的には上乗せ
  const npMods = revealMods(state, atk, def, true);
  const hitMods = revealMods(state, atk, def, false);

  // 宝具を使うか
  const npChance = (D.tacticOf(state, atk).np || 1) * (COMBAT.npUseChanceBase * (state.phase === 'night' ? 1 : 0.5) * (rel.type === '敬意' ? 0.6 : rel.type === '義兄弟' ? 0.4 : 1) + (atkR < 0.5 ? 0.35 : 0))
    * (atk.masterAlive && atk.selfKnown === false ? SUMMON.unknownNpMul : 1); // 真名を知らないマスターは、宝具の支援に踏み切れない
  const ordered = !atk.forceNP && D.npOrdered(state, atk); // 主の命令による真名解放
  const pk = opt.forceNP ? { np: opt.forceNP, trump: !!opt.trump } : INF.npUsable(atk) && SIG.beastNpOk(state, atk) && !TN.turnNpSealed(atk) ? SF.pickNP(state, atk, def, ordered || atk.forceNP) : { np: null, trump: false }; // 鞍替えの宝具は戦闘で使わない // 宝具が複数なら、ふだんは1つ目・いざという時は奥の手
  const np = pk.np;
  const npK = SIG.sanguoAsKind(state, atk, def, np); // 劉備の虹色の煌めき：扱いだけ対軍〜対界に（威力は sanguoNP）
  const npCost = r2(costs.np * classMod(atk, 'npCost') * (pk.trump ? SF.SKILL_FX.trumpCost : 1) * SIG.npCostMul(atk)); // 宝具の燃費
  const canPay = atk.forceNP || atk.mana + Math.max(0, atk.svMana) >= npCost * 0.8;
  if (opt.forceNP || (np && (!pol.noNP || ordered) && !used[atk.id].np && canPay && (atk.forceNP || ordered || (D.npAutoAllowed(state, atk, atkR) && defR > 0.3 && rng.chance(npChance))))) {
    // 見せ場①：敵が宝具を構えた（主人公の英霊に向けて）。選んだ一手で、宝具が止まる・逸れる・削られる
    SIG.traceGuardNP(state, def, atk, npK, api); // 臣下の技：範囲の宝具を向けられ、マスターがそば＝趙雲
    const mb = !opt.noMiseba && def.id === state.playerId && MB.canAsk(state, def) ? yield* npScene(state, area, atk, def, used, npK, npCost) : { mul: 1 };
    if (mb.cancel) return;
    used[atk.id].np = true; state._npUsed = true;
    D.afterNP(state, atk, area, npK, ordered, api);
    if (atk.forceNP) atk.forceNP = false; // 令呪で賄う
    else spendMana(state, atk, r2(npCost * classMod(def, 'foeCost'))); // ルーラーの裁定：相手の魔力消費が増える
    atk._npWide = /対界|対城|対軍|対陣/.test(npK.type + npK.desc); // 範囲の宝具は前衛・後衛の両方に届く
    const kw = r2((/対界/.test(np.type + np.desc) ? 1.6 : /対城/.test(np.type + np.desc) ? 1.35 : /対軍|対陣/.test(np.type + np.desc) ? 1.15 : 1) * D.npContextMul(state, atk, np)); // 種別×使いどころ
    const v = r2(rng.range(...COMBAT.dmgVariance));
    const evade = r2(Math.max(0, Math.max(0, def.sc.combat.luck - SIG.unluck(atk, def)) * 0.03 - SF.skillRank(atk, 'sowa') * 0.02)); // 無辜の怪物：相手の幸運が下がる／宗和の心得：躱されにくい（150節）
    D.npPrelude(state, atk, area, api); // 主人公の英霊：その日の最初の宝具は、溜め → 独白（外連味①）
    say(state, atk, pk.trump && atk.servant.dialogueParts?.共通?.奥の手?.length ? '奥の手' : '宝具', ctx, { np: np.name });
    SIG.beastTransform(state, atk, api); // 獣化の宝具：異形の獣へ（戦いの後に崩壊）
    if (pk.trump) log(state, 'climax', `――奥の手。${S(atk)}が、もうひとつの宝具を解き放つ。`, `奥の手：『${np.name}』（${np.rank}）／ 魔力×${SF.SKILL_FX.trumpCost}`, { factions: [atk.id, def.id], important: true });
    if (atk.masterAlive && atk.selfKnown === false && rng.chance(SUMMON.npRevealChance)) selfReveal(state, atk, 'np');
    const evaded = rng.chance(evade);
    SF.deployField(state, atk, area, np, used, api); // 固有結界・結界宝具：場を作る
    SIG.shadowRelease(state, atk, np, used, api); // 巨影の解放（カッサンドロス）
    if (atk._npWide && (area.tags || []).some((t) => /市街地|住宅|商店|繁華/.test(t))) RL.addViolation(state, atk, '被害', api); // 街中で範囲の宝具：一般人への被害（ルーラーの裁定）
    const fm = SF.fieldAtk(state, area, atk) * SF.fieldDef(state, area, def, atk) * SF.unionMul(state, atk).mul * SIG.slayerMul(state, atk, def, used, api) * SIG.crowdMul(state, atk, used, api) * SIG.rideMul(state, atk, area, used, api) * SIG.awakenAtk(atk) * SIG.awakenGuard(def) * SIG.sanguoGuard(used, def) * SIG.concealGuard(state, atk, def) * SIG.forestGuard(state, atk, def) * SIG.avengerMul(state, atk, used, api) * SF.fortGuard(state, def) * SIG.shadowMul(state, atk, def, used, api) * SIG.snakeMul(state, atk, def, used, api) * SIG.monsterMul(atk) * SIG.scholarMul(atk, def) * INF.infilMul(atk); // 巨影・蛇姫の契り・無辜の怪物・蔵知の司書（カッサンドロス）
    const sg = SIG.sanguoNP(state, atk, def, np, used, api); // 劉備の双股剣：虹色の煌めき／臣下の一軍
    let dmg = evaded ? Math.round(np.value * 2) : Math.max(5, Math.round(np.value * COMBAT.npDmgPerRank * kw * v * lm * pwRatio * boost * CMD.cmdNp(atk) * npMods.mul * classMod(atk, 'np') * fm * sg * SIG.brokenMul(atk, np) * SB.sealNpMul(state, atk) * CMD.tacBreath(state, atk) - def.sc.combat.def * 0.3)); // 切り札は壊れた幻想として威力×1.5
    if ((opt.npMul || 1) !== 1 || mb.mul !== 1) dmg = mb.mul === 0 ? 0 : Math.max(1, Math.round(dmg * mb.mul * (opt.npMul || 1))); // 見せ場・宝具の激突
    dmg = Math.max(1, Math.round(dmg * classMod(def, 'dmgTaken') * EC.takenMul(state, atk, def, used, api) * SIG.valorTaken(state, def) * SIG.aweTaken(state, def, atk, used, api) * SIG.subjugateMul(state, atk, def, api, false) * SF.arrowMul(atk, 'np', np) * SIG.bindDealt(state, atk) * SIG.bindTaken(state, def))); // ルーラーの裁定：受けるダメージが減る
    def.sHp = Math.max(0, def.sHp - dmg); CX.lastBlow(state, atk, def, np.name);
    SIG.luckSurvive(state, atk, def, used, api); // 幸運：九死に一生（152節）
    SIG.releaseArmor(state, atk, np, api); // 切り札を放つと、装甲が砕けて生身になる（ペルディッカス）
    SF.applyOath(state, area, def, api); // 誓約「殺さない」
    if (!evaded) SIG.applyBleed(state, atk, def, api); // 継続ダメージ
    narrate(state, 'np', ctx, { ...vars, np: np.name },
      `宝具『${np.name}』(${np.rank}) 与ダメ${dmg}${evaded ? '（幸運で直撃回避）' : ''} = ランク${np.value}×${COMBAT.npDmgPerRank}×種別${kw}×乱数${v}×地形${lm}×PW比${pwRatio}×補正${boost}${SB.sealLv(state, atk) ? `×令呪${SB.sealNpMul(state, atk)}` : ''}${npMods.notes.length ? `×看破${npMods.mul}[${npMods.notes.join(' ')}]` : ''} / 魔力−${npCost}（マスター残${atk.mana}・英霊の蓄え${atk.svMana}）・${perf.label} / ${def.servant.class} 残霊基${def.sHp}`,
      { factions: [atk.id, def.id], ...(atk.id === state.playerId ? { cutin: { kind: 'np', np: np.name } } : def.id === state.playerId ? { cutin: { kind: 'np', np: np.name, foe: true } } : {}) }); // 宝具のカットイン：主人公の英霊の宝具と、主人公に向けられた敵の宝具（設定で切れる）
    if (mb.result) log(state, 'narr', MB.fill(mb.result, state, def, atk, area), mb.detail || '', { factions: [def.id, atk.id] }); // 見せ場の「動」
    if (mb.after === 'shieldNg') masterHurt(state, area, def, atk);
    if (mb.bond) bondChange(state, def, mb.bond, '身を挺して前に出た', api);
    // 宝具の片鱗を見た → 大きな手がかり
    intelEvent(state, def, atk, 'np', { inPerson: true });
    return;
  }

  // 通常攻撃
  // 攻撃の魔力：マスター→英霊の蓄えの順に払う。蓄えが赤字なら力が出ない
  spendMana(state, atk, r2(costs.attack * SIG.fightCostMul(state, atk) * classMod(def, 'foeCost'))); // 森で十全に戦うと燃費が悪くなる英霊／ルーラーの裁定：相手の魔力消費が増える
  const short = atk.svMana < 0;
  if (short) addTag(atk, '魔力不足');
  if (short && rng.chance(0.4)) narrate(state, 'manaShort', ctx, vars, `英霊の蓄えが赤字（${atk.svMana}）→ 能力×${perf.mul}`, { factions: [atk.id] });
  // 同行者が攻撃に巻き込まれる（デメリット）
  let coverMul = 1;
  if (companionActive(def) && rng.chance(companionParam(def, 'risk'))) {
    const cv = { ...vars, C: def.companion.data.name, A: S(def), B: S(atk) };
    narrate(state, 'companionTargeted', ctx, cv, `同行者被弾リスク ${companionParam(def, 'risk')}`, { factions: [atk.id, def.id] });
    if (rng.chance(companionParam(def, 'coverChance'))) {
      coverMul = companionParam(def, 'coverDmgMul');
      bondChange(state, def, BOND.event.companionCovered, '同行者を庇った', api);
      narrate(state, 'companionCovered', ctx, cv, `庇う → 被ダメージ×${coverMul}`, { factions: [def.id] });
    } else {
      def.companion.injured = companionParam(def, 'injuryPhases');
      narrate(state, 'companionHurt', ctx, { ...cv, Am: def.master.name }, `同行者 ${def.companion.injured}フェイズ離脱`, { factions: [def.id] });
      log(state, 'speech', `${def.companion.data.name}：${rng.pick(def.companion.data.dialogueParts?.負傷 || COMPANION_DIALOGUE.負傷)}`, '', { factions: [def.id] });
      return;
    }
  }
  const v = r2(rng.range(...COMBAT.dmgVariance));
  const defMul = RP.firstHitDef(state, def) * (POLICIES[def.policy].defMul || 1) * classMod(def, 'def') * (def.workshop && def.location === def.home && !SF.breaksWards(atk) ? DECISION_RULES.workshopDef * classMod(def, 'homeDef') : 1); // 陣地・クラス（陣地破りの英霊には効かない）
  const amb = (isAmbush ? 1.3 : 1) * SIG.traceAtk(state, atk, def, isAmbush, api); // 臣下の技：関羽の一閃・黄忠の逆落とし
  // スキルの系統（魔力放出は本気の時だけ・カリスマ・直感／心眼）
  const av = SF.attackValue(state, atk, def, used);
  if (av.first) {
    const own = atk.servant.dialogueParts?.共通?.本気;
    log(state, own?.length ? 'speech' : 'narr', own?.length ? `${S(atk)}：${rng.pick(own)}` : `${S(atk)}の全身から魔力が噴き上がった。――ここからが本気だ。`, `魔力放出：本気（攻撃+魔力×ランク×${SF.SKILL_FX.releasePerRank}・魔力消費×${1 + SF.SKILL_FX.releaseMana}）`, { factions: [atk.id, def.id] });
  }
  if (av.releasing) spendMana(state, atk, r2(costs.attack * SF.SKILL_FX.releaseMana));
  const skDef = SF.defenseMul(def, atk);
  const raw = av.value * 1.6 * v * lm * pm * relMul * pwRatio * boost * amb * hitMods.mul * coverMul * skDef * SF.fieldAtk(state, area, atk) * SF.fieldDef(state, area, def, atk) * SF.unionMul(state, atk).mul * SIG.slayerMul(state, atk, def, used, api) * SIG.crowdMul(state, atk, used, api) * SIG.rideMul(state, atk, area, used, api) * SIG.awakenAtk(atk) * SIG.awakenGuard(def) * SIG.sanguoGuard(used, def) * SIG.concealGuard(state, atk, def) * SIG.forestGuard(state, atk, def) * SIG.avengerMul(state, atk, used, api) * SIG.gloryMul(state, atk, SF.isSerious(state, atk, def), used, api) * SF.fortGuard(state, def) * SIG.shadowMul(state, atk, def, used, api) * SIG.snakeMul(state, atk, def, used, api) * SIG.monsterMul(atk) * SIG.scholarMul(atk, def) * INF.infilMul(atk);
  const dmg = Math.max(1, Math.round((raw - def.sc.combat.def * 0.5 * defMul) * classMod(def, 'dmgTaken') * EC.takenMul(state, atk, def, used, api) * SIG.luckGraze(state, atk, def, api) * SIG.critMul(state, atk, def, api) * SIG.valorAtk(state, atk, api) * SIG.valorTaken(state, def) * SIG.aweTaken(state, def, atk, used, api) * SIG.subjugateMul(state, atk, def, api) * SF.arrowMul(atk, 'attack') * SIG.bindDealt(state, atk) * SIG.bindTaken(state, def))); // 征夷の将（154節）／八幡の加護（155節）／呪縛（156節） // ルーラーの裁定／会心・血濡れの蛮勇（153節）：受けるダメージが減る／幸運：かすり傷（152節）
  def.sHp = Math.max(0, def.sHp - dmg); CX.lastBlow(state, atk, def);
  SIG.luckSurvive(state, atk, def, used, api); // 幸運：九死に一生（152節）
  SF.applyOath(state, area, def, api); // 誓約「殺さない」
  if (rng.chance(0.3)) say(state, atk, '攻撃', ctx, {});
  SIG.snakeFollow(state, atk, def, dmg, used, api); // 蛇姫の契り：水流の追撃と毒
  narrate(state, 'clash', ctx, vars,
    `与ダメ${dmg} = 攻${av.value}${av.notes.length ? `[${av.notes.join('・')}]` : ''}×1.6×乱数${v}×地形${lm}×昼夜${pm}×因縁${relMul}×PW比${pwRatio}×補正${boost}[魔力${perf.label}${perf.mul}・クラス/修行${r2(cls)}]${isAmbush ? '×奇襲1.3' : ''}${hitMods.notes.length ? `×看破${hitMods.mul}[${hitMods.notes.join(' ')}]` : ''}${coverMul !== 1 ? `×庇う${coverMul}` : ''}${skDef !== 1 ? `×受け手のスキル${r2(skDef)}` : ''} − 防${def.sc.combat.def}×0.5×${defMul} / 魔力−${costs.attack}（マスター残${atk.mana}・英霊の蓄え${atk.svMana}）/ ${def.servant.class} 残霊基${def.sHp}/${def.sMaxHp}`,
    { factions: [atk.id, def.id] });
}

/** マスター自身の介入（人間が英霊に挑む＝格差補正が効く場面） */
function masterIntervention(state, area, f, foe, isAmbush) {
  if (!f.masterAlive || !foe.alive || f.split) return; // 別行動中のマスターはその場にいない
  const { rng } = state;
  const fm = D.masterFightMul(f, area); // 戦闘力が高いマスターほど前に出る・弱いほど下がる（MCOMBAT）
  const p = r2(Math.min(0.6, (COMBAT.masterInterveneBase + f.master.prof.scheme * 0.02 + (POLICIES[f.policy].masterAct || 0) + (D.tacticOf(state, f).master || 0)) * fm * fatiguePenalty(f).master * (f.activity === '睡眠' ? 0 : 1))); // 寝不足・睡眠中は立ち回れない
  if (f.id === state.playerId && fm < 0.8 && !state._weakSaid) { state._weakSaid = true; D.sayWeak(state, f, area, api); } // 弱いマスターは後ろに下がる（一度だけ説明）
  if (!rng.chance(p)) return;
  f.record.mFights = (f.record.mFights || 0) + 1; // マスター自身が戦った（転機のきっかけ「マスターが戦った後」）
  D.noticeArt(state, foe.id, f, api); // 戦いの中で技を見られる（敵のマスターの武術）
  D.artGrow(state, f, ART.ART_XP_INTERVENE, '介入', api); // 武術の経験
  if (D.masterAim(state, area, f, foe, api)) return; // 強いマスター：英霊ではなく敵のマスターを狙う
  const tMatch = terrainMatch(f, area);
  const gap = humanVsServantGap(f.master, unitOf(foe), { ambush: isAmbush || f.policy === '暗躍', terrainMatch: tMatch });
  const pr = f.master.prof;
  const rawPow = pr.magic * 1.5 + pr.scheme + pr.ambush + pr.terrain + EQ.gearFx(f, 'atk') + MY.masterPower(f, area, state.map.stage?.climate).v + ART.artPow(f.master, f); // 装備の武器・魔術属性/系統/起源/異能・戦闘術
  gap.value = r2(Math.min(1, gap.value + EQ.gearFx(f, 'spirit'))); // 霊体に効く武器（黒鍵など）。気を通す武術・技の神秘は格差補正の中（calc.js）
  const success = rng.chance(0.4 + gap.value * 0.6);
  const vars = varsOf(state, f, foe, area);
  const ctx = ctxOf(state, area);
  const curse = MY.payCurse(f); // 呪術：使うたびに身体を削る
  const detail = `${curse ? `呪術の代償：マスターの生命−${curse} / ` : ''}介入率${p}（戦闘力の倍率×${fm}） / 格差補正 ${gap.value} [${gap.breakdown.map(([k, v]) => `${k}${typeof v === 'number' && v >= 0 ? '+' : ''}${v}`).join(' ')}]`;
  if (success) {
    const dmg = Math.max(1, Math.round(rawPow * gap.value * FMN.masterFortMul(f) * rng.range(0.8, 1.2))); // 拠点の陣地ならマスターも強い
    foe.sHp = Math.max(0, foe.sHp - dmg);
    narrate(state, 'masterSupport', ctx, vars, `${detail} / 人間の攻撃力${r2(rawPow)}×補正 → ${dmg}ダメージ / ${foe.servant.class} 残霊基${foe.sHp}`, { factions: [f.id, foe.id] });
  } else {
    narrate(state, 'masterSupportFail', ctx, vars, `${detail} / 失敗`, { factions: [f.id, foe.id] });
  }
}

/** 遭遇時の掛け合い：同じ時代・信仰、遠い時代、異国の英霊 */
function encounterBanter(state, area, a, b) {
  if (!state.rng.chance(0.45)) return;
  const ea = eraOf(a.servant); const eb = eraOf(b.servant);
  const ra = a.servant.religion; const rb = b.servant.religion;
  const ca = a.servant.originTags[0]; const cb = b.servant.originTags[0];
  const key = ra && ra === rb && ra !== 'なし' ? 'sameFaith' : ea === eb ? 'sameEra' : ca && cb && ca !== cb ? 'foreign' : 'farEra';
  const tpl = pickTemplate(state.rng, ENCOUNTER_BANTER[key], { religion: ra });
  if (tpl) log(state, 'speech', `${S(a)}：${render(tpl.t, { era: ea, bOrigin: cb || '異国', '1st': a.servant.tone.firstPerson, end: state.rng.pick(a.servant.tone.endings) })}`, `掛け合い（${{ sameFaith: '同じ信仰', sameEra: '同じ時代', foreign: '異国', farEra: '遠い時代' }[key]}）`, { factions: [a.id, b.id], voice: 'foe' });
}

// ---------- 召喚・真名の開示・はぐれ・再契約 ----------
/** 自分の英霊の真名を、マスターが知る。cause: 'bond'（英霊が明かす）/'np'（宝具の真名解放）/'enemy'（敵に突きつけられた） */
function selfReveal(state, f, cause) {
  if (f.selfKnown !== false) return;
  if (['bond', 'ask', 'seal'].includes(cause) && f.servant.mask && Object.keys(f.servant.mask).length && !f.voiceFound) return; // 狂化の偽装：言葉を交わせるまでは名乗れない（宝具の真名解放・敵の看破では知れる）
  f.selfKnown = true;
  const area = state.map.byId[f.location];
  const vars = { ...varsOf(state, f, null, area), myName: f.servant.name, '1st': f.servant.tone.firstPerson, end: state.rng.pick(f.servant.tone.endings) };
  if (cause === 'np') emit(state, SUMMON_TALK.selfRevealByNp, {}, vars, 'narr', '', { factions: [f.id] });
  if (cause === 'enemy') emit(state, SUMMON_TALK.selfRevealByEnemy, {}, vars, 'narr', '', { factions: [f.id] });
  if (cause === 'bond') say(state, f, '真名開示', { tone: inferToneTagsSafe(f.servant) }, { myName: f.servant.name }, { factions: [f.id], important: true });
  log(state, 'reveal', `真名開示 ――「${f.servant.class}」の真名は、${f.servant.name}。`, `召喚形式:${f.summon} ／ きっかけ:${{ bond: '絆', np: '宝具の真名解放', enemy: '敵の看破', ask: '問いかけ', seal: '令呪' }[cause]} ／ 絆+${SUMMON.revealBond}`, {
    factions: [f.id], self: true, lines: [f.servant.wish ? `英霊の願い：${f.servant.wish}` : null, f.servant.noblePhantasms[0] ? `宝具『${f.servant.noblePhantasms[0].name}』` : null].filter(Boolean),
  });
  bondChange(state, f, SUMMON.revealBond, '真名を明かし合った', api);
}

const loneMasters = (state) => state.factions.filter((f) => !f.alive && f.masterAlive && !f.retired && !f.merged && f.seals >= ORIGIN.recontract.needSeals);
const strays = (state) => state.factions.filter((f) => f.alive && !f.masterAlive);

/** 英霊を失った（マスターは生きている）→ 脱落マスターとして再契約を探す */
function becomeLone(state, f) {
  if (!f.masterAlive || f.alive) return;
  TALK3.lost(state, api, f, true); // 事情を聞いた相手を、主人公が倒した
  f.loneSince = state.phaseIndex; f.lostServant = true;
  if (!f.tags.includes('脱落マスター')) f.tags.push('脱落マスター');
  emit(state, f.seals > 0 ? SUMMON_TALK.becameLone : SUMMON_TALK.becameLoneNoSeal, {}, { ...varsOf(state, f, null, state.map.byId[f.location]), seals: f.seals }, 'narr', `令呪${f.seals}画 ／ ${f.seals >= ORIGIN.recontract.needSeals ? 'はぐれサーヴァントと再契約できる' : '令呪が無く、再契約できない'}`, { factions: [f.id] });
}
/** マスターを失った（英霊は残っている）→ はぐれサーヴァント */
/** マスターが倒れた：生命・魔力・眠気・使い魔などを片付ける（どの死に方でも必ず通る） */
function clearMaster(f) {
  f.mHp = 0; f.mana = 0; f.fatigue = 0; f.sleepPlan = 0; f.familiars = []; f.split = null; f.busySlot = null;
  if (!f.retired) f.seals = 0;
}
function becomeStray(state, f) {
  if (!f.masterAlive && !f.retired) clearMaster(f);
  if (!f.alive || f.masterAlive) return;
  if (!f.tags.includes('はぐれ')) f.tags.push('はぐれ');
  emit(state, SUMMON_TALK.becameStray, {}, varsOf(state, f, null, state.map.byId[f.location]), 'narr', 'はぐれサーヴァント（再契約しなければ消滅する）', { factions: [f.id] });
  D.onPlayerMasterDown(state, f, api); // 主人公のマスターが倒れた：同行者が引き継ぐか、観戦へ
}

/** 脱落マスターの移動と、はぐれサーヴァントとの再契約 */
function recontractPhase(state) {
  INF.turncoatStrays(state, api, recontract); // 宝具「鞍替え」：主を失っても、別のマスターと契約し直す
  INF.turncoatDefect(state, api, recontract); // 絆が破綻した主を見限る
  const { rng, map } = state;
  const R = ORIGIN.recontract;
  for (const L of loneMasters(state)) {
    // 長く再契約できなければ、教会に保護を求めて退場
    if (L.id !== state.playerId && state.phaseIndex - (L.loneSince ?? 0) >= ORIGIN.retirePhases && !strays(state).length) {
      L.retired = true;
      emit(state, SUMMON_TALK.retire, {}, varsOf(state, L, null, map.byId[L.location]), 'narr', '退場（教会の保護下へ）', { factions: [L.id] });
      continue;
    }
    const ss = strays(state);
    if (!ss.length || !rng.chance(ORIGIN.loneMoveChance)) continue;
    const t = ss.map((x) => ({ x, p: shortestPath(map, L.location, x.location) || [] })).sort((a, b) => a.p.length - b.p.length)[0];
    if (t.p.length > 1) {
      L.location = t.p[1];
      emit(state, SUMMON_TALK.seekServant, {}, varsOf(state, L, null, map.byId[L.location]), 'narr', `再契約を探して ${map.byId[L.location].name} へ`, { factions: [L.id], flavor: true });
    }
  }
  for (const sv of strays(state)) {
    for (const L of loneMasters(state)) {
      const d = (shortestPath(map, L.location, sv.location) || []).length - 1;
      if (d < 0 || d > 1) continue;
      const compat = initialBond(L.master, sv.servant, { range: () => 0 }).compat;
      const p = (d === 0 ? R.same : R.adjacent) + compat / R.compatDiv + (sv.sHp / sv.sMaxHp < 0.5 ? R.desperate : 0) - (L.master.origin === '巻き込まれ' ? R.involvedPenalty : 0);
      if (!rng.chance(Math.max(0.05, Math.min(0.9, p)))) continue;
      if (L.id === state.playerId) { // 主人公は自分で決める
        if (!state.decFlags?.[`pass_${sv.id}_${state.phaseIndex}`]) queueDecision(state, { kind: 'recontractChance', target: sv.id, compat });
        continue;
      }
      recontract(state, L, sv, compat, p);
      break;
    }
  }
}

/** 再契約：脱落マスター L の陣営に、はぐれサーヴァント S が加わる */
function recontract(state, L, sv, compat, p) {
  const area = state.map.byId[sv.location];
  L.location = sv.location;
  emit(state, SUMMON_TALK.recontract, {}, { ...varsOf(state, sv, null, area), Am: L.master.name }, 'narr', `再契約（成立率${r2(p)}・相性${compat}）`, { factions: [L.id, sv.id] });
  // 他陣営がこの英霊について知っていたことは、新しい陣営に引き継がれる
  for (const o of state.factions) {
    if (o === L || o === sv || !state.intel[o.id]?.[sv.id]) continue;
    state.intel[o.id][L.id] = JSON.parse(JSON.stringify(state.intel[o.id][sv.id]));
  }
  if (state.intel[L.id][sv.id]) state.intel[L.id][sv.id] = { ...state.intel[L.id][sv.id] };
  Object.assign(L, {
    servant: sv.servant, sc: sv.sc, sHp: sv.sHp, sMaxHp: sv.sMaxHp, alive: true,
    tags: L.tags.filter((t) => t !== '脱落マスター' && t !== '再契約').concat('再契約'), summon: '再契約', // 二度目の再契約で「再契約」が二つ並ばないように
    selfKnown: sv.servant.deduction.nameDeclare === '積極', lastBattleAt: sv.lastBattleAt, loneSince: null,
    know: { fav: [], hate: [], hobby: [], affil: false }, svKnow: { hobby: false, affil: false },
  });
  const b = initialBond(L.master, sv.servant, state.rng);
  const ST = SUMMON.types.再契約;
  L.bond = b.value + ST.bond; L.bondCompat = b.compat; L.bondInit = [...b.breakdown, ['再契約', ST.bond]];
  state.servantById[sv.servant.id] = sv.servant;
  // 元のはぐれ陣営は吸収されて消える（脱落ではない）
  sv.alive = false; sv.merged = L.id; sv.tags = sv.tags.filter((t) => t !== 'はぐれ').concat(`再契約→${L.master.name}`);
  for (const [k, pc] of Object.entries(state.pacts)) if (pc.members.includes(sv.id)) delete state.pacts[k];
  delete state.betrayal[sv.id];
  for (const [k, v] of Object.entries(state.betrayal)) if (v === sv.id) delete state.betrayal[k];
  say(state, L, '再契約', { tone: inferToneTagsSafe(sv.servant) }, {}, { factions: [L.id] });
  log(state, 'system', `主従の絆（再契約）：${L.master.name}×${S(L)} ${L.bond}（${bondTier(L.bond)}）`, L.bondInit.map(([k, v]) => `${k} ${v >= 0 ? '+' : ''}${v}`).join(' ／ '), { factions: [L.id] });
}

// ---------- 乱戦 ----------
/** 居合わせた第三陣営が乱入するか */
function wantsToJoin(state, x, a, b) {
  if (!x.alive || x.sHp <= 0) return false;
  if (pactOf(state, x, a) && pactOf(state, x, b)) return false; // 両方と協定中なら手を出さない
  if ([a, b].some((t) => pactOf(state, x, t)?.type === '同盟')) return false; // 同盟相手の戦いに、第三陣営として横槍は入れない（2026-12-03 不具合報告：同盟の英霊が「漁夫の利」と乱入し、主人公の一騎打ちを潰した）
  let p = MELEE.joinBase + (MELEE.joinPersonality[x.master.personality] ?? 0) + (MELEE.joinPolicy[x.policy] ?? 0);
  if (x.sHp / x.sMaxHp < 0.4) p += MELEE.joinLowHp;
  if ([a, b].some((t) => resolveRelation(x.servant, t.servant).type === '宿敵')) p += MELEE.joinRival;
  return state.rng.chance(Math.max(0, Math.min(0.9, p)));
}
/** 隣のエリアから駆けつける陣営 */
function adjacentArrivals(state, area, fought) {
  const out = [];
  for (const y of state.factions) {
    if (!y.alive || fought.has(y.id) || INF.isInfiltrating(y) || y.sHp / y.sMaxHp < 0.4) continue;
    if ([state.playerId, state.encOrder?.target].includes(y.id) && state.encOrder?.at === state.phaseIndex && state.encOrder.target) continue; // 主人公と、主人公が選んだ相手は向き合っている
    if (!area.neighbors.includes(y.location)) continue;
    const ch = (MELEE.arriveChance[y.policy] || 0) * state.map.edgeInfo(y.location, area.id).reinforce; // 大通り・橋は駆けつけやすく、山道・海路は遅れる
    if (ch && state.rng.chance(ch)) out.push(y);
  }
  return out;
}
/** 乱戦で狙う相手：弱った相手・強敵・宿敵・敵視している相手、そして直前の相手 */
function pickTarget(state, atk, foes, last) {
  const T = MELEE.target;
  const maxThreat = Math.max(...foes.map((f) => threatOf(state, f)), 1);
  return state.rng.weighted(foes, (d) => (sankoRei(d) ? 0.7 : 1) * RL.rulerTargetMul(state, d) * (SIG.conspicuous(state, d) ? SIG.SNAKE.target : 1) * (T.base + T.lowHp * (1 - d.sHp / d.sMaxHp) + T.threat * (threatOf(state, d) / maxThreat)
    + (resolveRelation(atk.servant, d.servant).type === '宿敵' ? T.rival : 0) + T.hostilityPer * Math.max(0, -frelGet(state, atk, d)) + (d.id === last ? T.stick : 0) + (SIG.isAvenger(d) ? T.rival * 0.5 : 0))); // 復讐者は敵意を向けられやすい・三顧の礼（劉備）は狙われにくい（×0.7）
}
/** 主人公が選ぶ一時共闘（作者 OK 12-20）：3騎以上の乱戦で、1回の乱戦に1回だけ。候補は仲の良い順に2つまで */
const MP_TEXT = {
  title: '乱戦――誰と手を組む？',
  still: '三つ以上の陣営が、同じ場所でぶつかった。誰もが、誰かの背中を狙っている。――今なら、ひとときだけ手を組める相手がいるかもしれない。',
  pick: '{B}と組み、{C}を先に叩く', pickDesc: 'その場限りの共闘。受けるかどうかは、相手との仲しだい。',
  none: '誰とも組まない', noneDesc: '全員を相手にする。ほかの陣営同士が組むこともある。',
  yes: '{B}の陣営が、短く頷いた。狙いは一つ――{C}だ。この場限りの、刃の盟約。',
  no: '{B}の陣営は、答えなかった。差し出した手は、宙に浮いたまま。――乱戦は、このまま続く。',
};
function* askMeleePact(state, area, active, allies) {
  const me = active.find((f) => f.id === state.playerId);
  if (!me || !state.askInFight || !me.masterAlive || me.split || me.retired || state._meleeAsked || active.length < 3 || allies.size) return;
  const others = active.filter((f) => f !== me);
  const target = (o) => others.filter((x) => x !== o).map((x) => ({ x, t: threatOf(state, x) })).sort((p, q) => q.t - p.t)[0].x;
  const cands = others.slice().sort((x, y) => frelGet(state, me, y) - frelGet(state, me, x)).slice(0, MELEE.pickMax);
  state._meleeAsked = true;
  const opts = [...cands.map((o) => ({ key: `mp_${o.id}`, label: MP_TEXT.pick.replace('{B}', S(o)).replace('{C}', S(target(o))), desc: MP_TEXT.pickDesc })), { key: 'mp_none', label: MP_TEXT.none, desc: MP_TEXT.noneDesc }];
  log(state, 'climax', MP_TEXT.still, `乱戦の一時共闘：候補 ${cands.map((o) => `${o.servant.class}（仲${Math.round(frelGet(state, me, o))}）`).join('・')}`, { factions: active.map((f) => f.id), area: area.id });
  (state.decQueue ||= []).unshift({ kind: 'meleePact', opts, title: MP_TEXT.title, text: 'どうする？' });
  activateDecision(state, api);
  if (state.pendingDecision?.kind !== 'meleePact') return;
  yield 'meleePact';
  const key = state._meleePactAnswer || 'mp_none'; state._meleePactAnswer = null;
  const o = cands.find((x) => `mp_${x.id}` === key);
  if (!o) return;
  const C = target(o); const v = { B: S(o), C: S(C) }; const fx = { factions: [me.id, o.id, C.id], area: area.id };
  const rel = frelGet(state, me, o);
  const p = ['同盟', '休戦', '共闘'].includes(pactOf(state, me, o)?.type) ? 1 : Math.min(MELEE.pickMaxP, Math.max(MELEE.pickMin, MELEE.pickBase + rel * MELEE.pickPerRel));
  const yes = state.rng.chance(p);
  if (!yes) { log(state, 'narr', fill(MP_TEXT.no, v), `一時共闘：断られた（受ける確率${Math.round(p * 100)}%）`, fx); return; }
  allies.add(pairKey(me.id, o.id)); frelAdd(state, me, o, MELEE.pickRelAfter);
  log(state, 'narr', fill(MP_TEXT.yes, v), `一時共闘：受けた（受ける確率${Math.round(p * 100)}%）→ 標的 ${C.servant.class}`, fx);
  say(state, me, '即席共闘', ctxOf(state, area), { target: o.servant.class, third: C.servant.class }, fx);
  say(state, o, '即席共闘受諾', ctxOf(state, area), {}, fx);
}
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');
registerChoice('meleePact', {
  build: (state, d) => ({ title: d.title, text: d.text, options: d.opts }),
  resolve: (state, d, key) => { state._meleePactAnswer = key; },
});

/** その場限りの即席共闘（強い相手を先に潰す） */
function tryGangUp(state, area, active, allies) {
  if (active.length < 3 || allies.size) return;
  const { rng } = state;
  const strongest = active.map((f) => ({ f, t: threatOf(state, f) })).sort((x, y) => y.t - x.t)[0].f;
  const rest = active.filter((f) => f !== strongest);
  for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) {
    const x = rest[i]; const y = rest[j];
    if (frelGet(state, x, y) < MELEE.gangUpMinRel || !rng.chance(MELEE.gangUpChance)) continue;
    allies.add(pairKey(x.id, y.id));
    const fx = { factions: [x.id, y.id, strongest.id] };
    narrate(state, 'gangUp', ctxOf(state, area), { ...varsOf(state, x, y, area), C: S(strongest) }, `即席共闘：${x.servant.class}＋${y.servant.class} → 標的 ${strongest.servant.class}（脅威度${threatOf(state, strongest)}）`, fx);
    say(state, x, '即席共闘', ctxOf(state, area), { target: y.servant.class, third: strongest.servant.class }, fx);
    say(state, y, '即席共闘受諾', ctxOf(state, area), {}, fx);
    return;
  }
}
/** 脱落の処理（乱戦用） */
/** 脱落の文は1行ずつ（④：戦いの合のまとまりに入れない） */
function handleDefeat(state, area, loser, winner) { const rk = state._rdKey; state._rdKey = null; try { return handleDefeat0(state, area, loser, winner); } finally { state._rdKey = rk; } }
function handleDefeat0(state, area, loser, winner) {
  if (!loser.alive) return;
  if (awakenX(state, loser, api)) return; // 覚醒
  if (SF.endure(state, loser, api)) return; // 続行系スキル
  loser.alive = false; winner.record.kills++; loser.killedBy = winner.id; EC.onDefeat(state, winner, loser, api);
  const rel = resolveRelation(loser.servant, winner.servant).type;
  say(state, loser, '脱落', ctxOf(state, area, { rel }), {});
  narrate(state, 'defeat', ctxOf(state, area), varsOf(state, winner, loser, area), `${loser.servant.name}（${loser.servant.class}）脱落`, { factions: [loser.id, winner.id] });
  const own = servantLog(state.rng, loser.servant, '脱落', varsOf(state, loser, winner, area));
  if (own) log(state, 'narr', own, '固有ログ: 脱落', { factions: [loser.id] });
  CX.climaxDefeat(state, winner, loser, api, () => say(state, winner, '勝利', ctxOf(state, area, relCtx(resolveRelation(winner.servant, loser.servant))), {})); // 最高潮の回収・勝利の台詞・絆
  releaseLeylines(state, loser);
  becomeLone(state, loser);
}

/**
 * 三つ巴以上の乱戦。
 * parts：最初から戦場にいる陣営（最初の2陣営＋乱入者） / arrivals：2ラウンド目に隣から駆けつける陣営
 */
function* resolveMelee(state, area, parts, arrivals, enc) {
  state._inMelee = true; state._meleeAsked = false; // 宝具の使いどころ（乱戦では範囲宝具が効く）・一時共闘は乱戦ごとに1回
  state._fightIds = [...(parts || []), ...(arrivals || [])].map((x) => x?.id).filter(Boolean); // カットイン：主人公と戦っている相手か
  try { MB.battleOpen(state); SIG.weatherStart(state, state._fightIds, api); return yield* resolveMeleeInner(state, area, parts, arrivals, enc); } finally { SIG.weatherClear(state); SIG.traceClear(state); SB.sealClear(state); CMD.tacClear(state); state._inMelee = false; state._fightIds = null; state._rdKey = null; }
}
function* resolveMeleeInner(state, area, parts, arrivals, enc) {
  const { rng } = state;
  const [a, b] = parts;
  const everyone = [...parts, ...arrivals];
  EC.battleStart(state, everyone, api); everyone.forEach((f) => { f.record.battles++; RP.repairCaught(state, f, everyone.find((o) => o !== f && !pactOf(state, f, o)), api); });
  const fxAll = { factions: everyone.map((f) => f.id), area: area.id };

  // 最初の二騎の遭遇
  const relA = resolveRelation(a.servant, b.servant); const relB = resolveRelation(b.servant, a.servant);
  const met = state.foughtPairs?.[pairKey(a.id, b.id)] ? 'again' : 'first'; // 再戦の相手に「お初に」と言わない
  const ctxA = ctxOf(state, area, { ...relCtx(relA), cls: a.servant.class, met });
  const ctxB = ctxOf(state, area, { ...relCtx(relB), cls: b.servant.class, met });
  narrate(state, 'encounter', ctxA, varsOf(state, a, b, area), `遭遇率 ${enc.value}（${enc.detail}）`, { factions: [a.id, b.id], area: area.id });
  VET.veteranMeet(state, a, b, api); FT.fateMeet(state, a, b, api); SIG.concealMeet(state, a, b); // 前の英霊と、敵として／運命の相手との対面
  SN.snipedMeet(state, a, b, api); // 狙撃された恨み
  say(state, a, '遭遇', ctxA, { target: b.servant.class }, { _foe: b, _area: area });
  say(state, b, '遭遇', ctxB, { target: a.servant.class }, { _foe: a, _area: area });
  for (const x of everyone) for (const y of everyone) if (x !== y) (state.foughtPairs ||= {})[pairKey(x.id, y.id)] = true; // 乱戦も「戦ったことがある」
  const morale = Object.fromEntries(everyone.map((f) => [f.id, 1]));
  CX.climaxStart(state, everyone); // 最高潮の回収：始まりの戦力と見込み
  encounterPsychology(state, area, a, b, ctxA, ctxB, morale);

  // 乱入者の口上と、横槍への反応
  const present = new Set([a.id, b.id]);
  const intro = (x, mode) => {
    const others = everyone.filter((o) => present.has(o.id) && o !== x);
    const foes = others.filter((o) => !pactOf(state, x, o)); // 口上・横槍は、協定中の相手には向けない
    const t = rng.pick(foes.length ? foes : others);
    const rel = resolveRelation(x.servant, t.servant).type;
    narrate(state, mode, ctxOf(state, area, { cls: x.servant.class }), { ...varsOf(state, x, others[0], area), C: others[1] ? S(others[1]) : '' }, mode === 'arrive' ? '隣のエリアから途中参戦' : '乱入', fxAll);
    say(state, x, '乱入', ctxOf(state, area, { rel }), { target: t.servant.class }, fxAll);
    const reactor = rng.pick(foes.length ? foes : others);
    say(state, reactor, '横槍', ctxOf(state, area, relCtx(resolveRelation(reactor.servant, x.servant))), { target: x.servant.class }, fxAll);
    for (const o of others) { intelEvent(state, x, o, 'contact', { inPerson: true }); intelEvent(state, o, x, 'contact', { inPerson: true }); }
    present.add(x.id);
  };
  parts.slice(2).forEach((x) => intro(x, 'intrude'));
  narrate(state, 'meleeOpen', ctxOf(state, area), varsOf(state, a, b, area), `乱戦：${parts.map((f) => f.servant.class).join('・')}${arrivals.length ? ` ＋途中参戦 ${arrivals.map((f) => f.servant.class).join('・')}` : ''}`, fxAll);

  const used = Object.fromEntries(everyone.map((f) => [f.id, { np: false, seal: false, boost: morale[f.id] }]));
  for (const f of everyone) if (f.sealBoost) { const sb = SB.sealBoost(state, f); f.sealBoost = false; log(state, 'narr', `${f.master.name}の令呪の命が、${S(f)}の霊基に満ちている。`, SB.sealNote(sb), { factions: [f.id] }); } // 決断の令呪「全力で戦え」
  const allies = new Set(); const hits = new Set(); const out = new Set(); const last = {};
  const activeNow = () => everyone.filter((f) => present.has(f.id) && !out.has(f.id) && f.alive && f.sHp > 0);
  const staged = LV.meleeStage(state, area, everyone, api); // ライブ②：乱戦を劇場にする（刃を交えずに終わる）
  if (staged) arrivals.forEach((y) => present.add(y.id));
  else { yield* askMeleePact(state, area, activeNow(), allies); tryGangUp(state, area, activeNow(), allies); }

  for (let round = 1; round <= (staged ? 0 : MELEE.rounds); round++) {
    state._round = round;
    state._rdKey = `${state.log.length}:${round}`; // この合の地の文の印（④）
    if (round === 2) { arrivals.forEach((y) => { y.location = area.id; intro(y, 'arrive'); }); yield* askMeleePact(state, area, activeNow(), allies); tryGangUp(state, area, activeNow(), allies); }
    const active = activeNow();
    if (active.length < 2) break;
    for (const x of active) { const fs = active.filter((d) => d !== x && !allies.has(pairKey(x.id, d.id)) && !pactOf(state, x, d)); if (fs.length) SIG.bindRound(state, x, fs.find((d) => d.id === last[x.id]) || fs[0], api); } // 呪縛（乱戦：狙っている相手）
    const order = active.slice().sort((x, y) => (y.sc.combat.spd + rng.float() * 2) - (x.sc.combat.spd + rng.float() * 2));
    for (const atk of order) {
      if (!atk.alive || atk.sHp <= 0 || out.has(atk.id)) continue;
      const foes = activeNow().filter((d) => d !== atk && !allies.has(pairKey(atk.id, d.id)) && !pactOf(state, atk, d));
      if (!foes.length) continue;
      const def = pickTarget(state, atk, foes, last[atk.id]);
      if (last[atk.id] && last[atk.id] !== def.id && rng.chance(MELEE.switchSpeechChance)) {
        const prev = everyone.find((f) => f.id === last[atk.id]);
        const vulture = def.sHp / def.sMaxHp < 0.4;
        narrate(state, vulture ? 'vulture' : 'switchTarget', ctxOf(state, area, { tone: [] }), { ...varsOf(state, atk, def, area), C: prev ? S(prev) : '' }, '狙いの切り替え', fxAll);
        say(state, atk, vulture ? '漁夫の利' : '標的変更', ctxOf(state, area), { target: prev?.servant.class || '' }, fxAll);
      }
      last[atk.id] = def.id;
      hits.add(pairKey(atk.id, def.id));
      yield* servantAction(state, area, atk, def, used, resolveRelation(atk.servant, def.servant), false);
      if (used._out) { out.add(used._out); used._out = null; } // 見せ場①で退いた
      if (def.sHp > 0) masterIntervention(state, area, atk, def, false);
      if (def.sHp <= 0) handleDefeat(state, area, def, atk);
      if (atk.sHp <= 0) handleDefeat(state, area, atk, def);
    }
    state._rdKey = null; // 令呪・離脱は1行ずつ（④）
    SB.sealTick(state, everyone); // 令呪の強化：残りのラウンドを減らす
    // ラウンド終了：令呪・離脱（乱戦は混乱に紛れて逃げやすい）
    for (const f of activeNow()) {
      const hpR = f.sHp / f.sMaxHp;
      if (hpR < MB.MISEBA_RULES.crisisHp && f.sHp > 0 && f.id === state.playerId && !state._miseba?.crisis?.[f.id] && MB.canAsk(state, f)) { // 見せ場②
        state._miseba.crisis[f.id] = true;
        const r = yield* crisisScene(state, area, f, activeNow().filter((x) => x !== f), used, true);
        if (r === 'end') { out.add(f.id); continue; }
        if (r) continue;
      }
      if (hpR < 0.25 && f.seals > 0 && f.masterAlive && !used[f.id].seal) {
        used[f.id].seal = true; f.seals--; sealMana(state, f);
        if (rng.chance(0.5)) {
          const sb = SB.sealBoost(state, f); f.sHp = Math.min(f.sMaxHp, f.sHp + COMBAT.seal.boostHeal + (BOND.effect[bondTier(f.bond)].sealHeal || 0));
          narrate(state, 'seal', ctxOf(state, area), varsOf(state, f, null, area), `${SB.sealNote(sb)}・霊基+${COMBAT.seal.boostHeal} / 残り令呪${f.seals}`, { factions: [f.id] });
          bondChange(state, f, isProud(f.servant) ? BOND.event.sealBoostProud : BOND.event.sealBoost, '令呪による強化', api);
        } else {
          narrate(state, 'sealRetreat', ctxOf(state, area), varsOf(state, f, null, area), `令呪(撤退) / 残り令呪${f.seals}`, { factions: [f.id] });
          bondChange(state, f, isProud(f.servant) ? BOND.event.sealRetreatProud : BOND.event.sealRetreat, '令呪で乱戦から離脱', api);
          retreat(state, f); out.add(f.id);
        }
      } else if (hpR < COMBAT.retreatHpRatio) {
        const p = r2(0.45 + CMD.cmdRetreat(f) + f.sc.combat.spd * 0.06 + (POLICIES[f.policy].retreatBonus || 0) + (state.climate.retreat || 0));
        if (rng.chance(p)) {
          narrate(state, 'retreat', ctxOf(state, area), varsOf(state, f, null, area), `乱戦から離脱 ${p}`, { factions: [f.id] });
          say(state, f, '乱戦離脱', ctxOf(state, area), {}, { factions: [f.id] });
          retreat(state, f); out.add(f.id);
        }
      }
    }
  }

  state._rdKey = null; // 決着の文は1行ずつ（④）
  // 後始末：友好度・絆・手がかり・痕跡
  for (const k of hits) { const [x, y] = k.split('|').map((id) => state.factions.find((f) => f.id === id)); frelAdd(state, x, y, MELEE.frelHit); }
  for (const k of allies) { const [x, y] = k.split('|').map((id) => state.factions.find((f) => f.id === id)); frelAdd(state, x, y, MELEE.frelGangUp); }
  RL.showFought(state, everyone);
  for (const f of everyone) {
    f.lastBattleAt = state.phaseIndex;
    if (f.alive && f.sHp > 0) bondChange(state, f, BOND.event.battleTogether, '乱戦を共に生き延びた', api);
    area.traces.push({ fid: f.id, life: traceLife(state), strength: (used[f.id].np ? 1.5 : 1) * EC.traceMul(f), turn: state.turn }); // 偽装工作：痕跡が残りにくい
  }
  for (const o of everyone) for (const t of everyone) if (o !== t && t.alive && present.has(o.id) && present.has(t.id)) intelEvent(state, o, t, 'battle', { amount: 0.8, inPerson: true });
  if (!staged) narrate(state, 'meleeEnd', ctxOf(state, area), varsOf(state, a, b, area), `残霊基 ${everyone.map((f) => `${f.servant.class}${f.alive ? Math.round(f.sHp) : '×'}`).join(' ')}`, fxAll);
  SN.battleWatch(state, area, everyone, api); // 見張り中の主人公：乱戦を目撃（横槍は一騎打ちだけ）
  for (const f of everyone) if (SIG.awakenFade(state, f, api)) { releaseLeylines(state, f); becomeLone(state, f); } // 覚醒の代償
  if (!staged) battleModeHint(state, everyone);
}

/** 戦闘の近くにいる陣営（見物人）は、剣戟や使い魔で手がかりを得る */
function watchBattle(state, area, participants, n0 = null) {
  const ids = participants.map((f) => f.id);
  for (const w of state.factions) {
    if (!w.alive || ids.includes(w.id)) continue;
    const d = (shortestPath(state.map, w.location, area.id) || []).length - 1;
    if (d < 0) continue;
    // 見晴らしの良い場所の戦いは遠くからでも見える。隣なら道の種類で聞こえやすさが変わる
    const sight = MELEE.watchRadius + (area.visibility >= 2 ? 1 : 0);
    const near = d <= sight;
    const fam = w.policy === '使い魔偵察' && d <= MELEE.familiarRadius + (area.visibility >= 2 ? 1 : 0);
    if (!near && !fam) continue;
    const hear = d === 1 ? state.map.edgeInfo(w.location, area.id).hear : d === 0 ? 1.2 : 0.8;
    const amount = r2((near ? MELEE.watchAmount : MELEE.familiarAmount) * hear);
    const seen = participants.filter((p) => p.alive);
    if (!seen.length) continue;
    const loud = seen.map((p) => ({ p, t: threatOf(state, p) })).sort((x, y) => y.t - x.t)[0].p;
    narrate(state, 'watch', ctxOf(state, area), varsOf(state, w, loud, area), `見物：距離${d}${fam && !near ? '（使い魔）' : ''} 手がかり量${amount}`, { factions: [w.id], flavor: true });
    if (w.id === state.playerId && n0 != null && participants.length >= 3) farSight(state, n0, w); // 遠見：ほかの陣営の乱戦を、要点だけ見る（作者 OK 12-21）
    for (const p of seen) intelEvent(state, w, p, 'sense', { amount });
  }
}

/** 遠見：主人公が見たほかの陣営の乱戦から、要点（宝具・脱落・決着）を3〜4行だけ主人公にも見せる */
function farSight(state, n0, w) {
  const masters = state.factions.filter((f) => f !== w).map((f) => f.master?.name).filter(Boolean); // 遠くからは、マスターの胸の内までは見えない
  const seg = state.log.slice(n0).filter((e) => e.fight && ['narr', 'climax', 'speech'].includes(e.kind) && !(e.factions || []).includes(w.id) && !masters.some((m) => e.text.includes(m)));
  const key = (e) => /宝具|『/.test(e.text) ? 2 : /脱落|消えた|倒れ|息絶え/.test(e.text) || e.kind === 'climax' ? 3 : 0;
  const first = seg.find((e) => e.kind === 'narr');
  const picks = [...new Set([first, ...seg.filter((e) => key(e) >= 2).slice(0, 2), seg.filter((e) => e.kind === 'narr').pop()].filter(Boolean))].slice(0, 4).sort((x, y) => seg.indexOf(x) - seg.indexOf(y));
  for (const e of picks) log(state, e.kind === 'speech' ? 'speech' : 'narr', e.text, '遠見：ほかの陣営の乱戦の要点', { factions: [w.id], farSight: true });
}

// ---------- 真名推理 ----------
/**
 * 手がかりを得て、ログ（手がかり／看破ゲージ／真名看破）を出す。
 * opt.inPerson=true は対面中（看破した瞬間に掛け合いが起きる）
 */
function intelEvent(state, obs, tgt, type, opt = {}) {
  if (!tgt.alive) return null;
  const res = gainIntel(state, obs, tgt, type, opt);
  if (!res) return null;
  const extra = { factions: [obs.id] };
  const dv = varsOf(state, obs, tgt, null);
  const dctx = { personality: obs.master.personality };
  if (res.hypothesisBroken) emit(state, DEDUCE.hypothesisBroken, dctx, { ...dv, decoy: res.hypothesisBroken }, 'thought', `仮説の解消 +${INTEL.hypothesisClearBonus}点`, extra);
  if (res.clue && !res.revealedNow) {
    log(state, 'clue', `《${INTEL.sourceLabel[type] || '手がかり'}》${S(tgt)}――${res.clue.text}`, `判明度 ${res.before}→${res.after}% ／ ${res.detail}`, extra);
    if (state.rng.chance(0.3)) emit(state, DEDUCE.monologue, dctx, dv, 'thought', '', extra);
  } else if (!res.revealedNow) {
    log(state, 'system', `看破ゲージ：${S(tgt)} ${res.before}→${res.after}%`, res.detail, extra);
  }
  if (res.stageUp === 'mid') deduceCard(state, obs, tgt, 'mid', () => emit(state, DEDUCE.stageMid, dctx, dv, 'thought', '判明度 中 に到達', extra));
  if (res.stageUp === 'high' && obs.id === state.playerId) { (state.chatClues ||= {}).clueName = state.turn; state.clueNameFoe = tgt.id; } // 相談のヒント（真名の手がかりが揃ってきた）
  if (res.stageUp === 'high') deduceCard(state, obs, tgt, 'high', () => emit(state, DEDUCE.stageHigh, dctx, dv, 'thought', '判明度 80% に到達', extra));
  if (res.hypothesisNew) emit(state, DEDUCE.hypothesis, dctx, { ...dv, decoy: res.hypothesisNew }, 'thought', `誤った仮説（推理×${INTEL.hypothesisMul}）`, extra);
  if (res.stuck) emit(state, DEDUCE.stuck, dctx, dv, 'thought', '点は推理難度に達したが、決め手（終盤の手がかり・宝具の目撃・名乗り）が無い', extra);
  if (res.revealedNow) { announceReveal(state, obs, tgt, res, opt.inPerson && !opt.friendly); EC.onRevealed(state, obs, tgt, api); maybeRivalDecision(state, obs, tgt); if (res.guessRight) D.onGuessRight(state, obs, tgt, api); }
  return res;
}

function announceReveal(state, obs, tgt, res, inPerson) {
  const d = tgt.servant.deduction;
  if (!inPerson) narrate(state, 'revealOffscreen', {}, varsOf(state, obs, tgt, null), '', { factions: [obs.id] });
  if (res.clue) log(state, 'clue', `《決定的な手がかり》${res.clue.text}`, `判明度 ${res.before}→100% ／ ${res.detail}`, { factions: [obs.id] });
  const scene = d.revealScene.length ? state.rng.pick(d.revealScene) : '';
  const np = tgt.servant.noblePhantasms[0];
  log(state, 'reveal', `真名看破 ――「${tgt.servant.class}」の正体は、${tgt.servant.name}。`, `看破補正: 相手の宝具−${d.revealBonus.npGuard}% ／ こちらの攻撃+${d.revealBonus.counter}%`, {
    factions: [obs.id], scene,
    lines: [np ? `宝具『${np.name}』（${np.type}）` : null, d.weakness ? `弱点：${d.weakness}` : null, d.counter ? `対策：${d.counter}` : null].filter(Boolean),
  });
  if (inPerson) {
    // 対面中に見抜いた → その場で突きつける（相手も「正体が割れた」と知る）
    say(state, obs, '看破後遭遇', relCtx(resolveRelation(obs.servant, tgt.servant)), { trueName: tgt.servant.name }, { factions: [obs.id, tgt.id], important: true });
    say(state, tgt, '看破された', {}, {}, { factions: [obs.id, tgt.id], important: true });
    state.intel[obs.id][tgt.id].announced = true;
    if (tgt.selfKnown === false && tgt.masterAlive) selfReveal(state, tgt, 'enemy');
  } else {
    say(state, obs, '看破した', {}, { trueName: tgt.servant.name });
  }
}

/** 遭遇時の駆け引き：看破済みの宣告・名乗り・接触の手がかり */
function encounterPsychology(state, area, a, b, ctxA, ctxB, morale) {
  const { rng } = state;
  for (const [f, foe, ctx] of [[a, b, ctxA], [b, a, ctxB]]) {
    const k = state.intel[f.id][foe.id];
    if (k.revealed && !k.announced) {
      say(state, f, '看破後遭遇', ctx, { trueName: foe.servant.name }, { factions: [f.id, foe.id], important: true });
      say(state, foe, '看破された', ctx, {}, { factions: [f.id, foe.id], important: true });
      k.announced = true;
      if (foe.selfKnown === false && foe.masterAlive) selfReveal(state, foe, 'enemy');
    }
  }
  for (const [f, foe, ctx] of [[a, b, ctxA], [b, a, ctxB]]) {
    if (f.servant.mask && Object.keys(f.servant.mask).length) continue; // 狂化の偽装（声を出せない英霊）は戦場で名乗らない
    const exposed = state.intel[foe.id][f.id].announced; // 自分の正体が割れていると知っている
    const ch = (INTEL.declareChance[f.servant.deduction.nameDeclare] || INTEL.declareChance.通常)[exposed ? 1 : 0];
    if (ch > 0 && !state.intel[foe.id][f.id].revealed && rng.chance(ch)) { // もう真名を知られている相手には、名乗り直さない
      narrate(state, 'declare', ctx, varsOf(state, f, foe, area), `名乗り確率 ${ch}（傾向:${f.servant.deduction.nameDeclare} 正体露見:${exposed}）→ 士気×${INTEL.declareMorale}`, { factions: [f.id, foe.id] });
      say(state, f, '名乗り', ctx, { myName: f.servant.name }, { important: true });
      morale[f.id] = INTEL.declareMorale;
      if (!state.intel[foe.id][f.id].revealed) intelEvent(state, foe, f, 'declare', { inPerson: true, full: true }); // 名乗った＝真名を聞いた
      state.intel[foe.id][f.id].announced = true;
    }
  }
  intelEvent(state, a, b, 'contact', { inPerson: true });
  intelEvent(state, b, a, 'contact', { inPerson: true });
}

/** 方針に応じた情報収集（戦闘を避けつつ推理を進める） */
function intelActions(state, alive) {
  const { rng, map } = state;
  for (const f of alive) {
    if (!f.alive) continue;
    const area = map.byId[f.location];
    const pol = POLICIES[f.policy];
    // 同行者の回復
    if (f.companion && f.companion.injured > 0) {
      f.companion.injured--;
      if (f.companion.injured === 0) narrate(state, 'companionBack', {}, varsOf(state, f, null, area), '', { factions: [f.id] });
    }
    const enemies = state.factions.filter((e) => e !== f && e.alive && !e.hidden);
    // 痕跡：調査なら本格的に、偵察・気配探りで通りがかっただけなら少し
    const traces = area.traces.filter((t) => t.fid !== f.id && state.factions.find((x) => x.id === t.fid).alive);
    const tagMul = area.tags.length ? area.tags.reduce((m, t) => m + (INTEL.trace.tagMul[t] ?? 1), 0) / area.tags.length : 1;
    const leyMul = 1 + LEYLINE[area.leyline].grade * INTEL.trace.leylineMul;
    if (pol.intel === 'trace' || (pol.intel === 'scout' && traces.length) || (f.policy === '暗躍' && traces.length)) {
      const full = pol.intel === 'trace' || pol.intel === 'scout';
      if (!traces.length) narrate(state, 'traceNone', ctxOf(state, area), varsOf(state, f, null, area), '', { factions: [f.id] });
      const byTarget = {};
      for (const t of traces) byTarget[t.fid] = Math.max(byTarget[t.fid] || 0, t.strength * (t.life / INTEL.trace.life));
      for (const [fid, str] of Object.entries(byTarget)) {
        const tgt = state.factions.find((x) => x.id === fid);
        if (state.intel[f.id][fid].revealed) continue;
        const amount = r2(str * tagMul * leyMul * (full ? 1 : INTEL.trace.passMul));
        if (full) narrate(state, 'traceFound', ctxOf(state, area), varsOf(state, f, tgt, area), `痕跡の濃さ${r2(str)} ×地形${r2(tagMul)} ×霊地${r2(leyMul)}`, { factions: [f.id] });
        intelEvent(state, f, tgt, 'trace', { amount });
      }
    }
    if (pol.intel === 'rumor' && f.masterAlive) {
      f.mana = r2(Math.max(0, f.mana - (pol.manaCost || 0)));
      // 最近戦った敵・近くにいる敵ほど噂になりやすい
      const cands = enemies.filter((e) => !state.intel[f.id][e.id].revealed &&
        (state.phaseIndex - e.lastBattleAt <= 4 || (shortestPath(map, f.location, e.location) || []).length <= 3));
      const picks = rng.shuffle(cands).slice(0, companionActive(f) ? 4 : 3); // 使い魔の優位：3騎まで
      for (const tgt of picks) {
        narrate(state, 'rumor', ctxOf(state, area), varsOf(state, f, tgt, area), `使い魔の維持 魔力−${pol.manaCost}`, { factions: [f.id] });
        // 直前に戦った英霊ほど噂になりやすい（戦場の騒ぎは隠せない）
        intelEvent(state, f, tgt, 'rumor', { amount: (state.phaseIndex - tgt.lastBattleAt <= 2 ? MELEE.recentRumorMul : 1) * FAMILIAR_BOOST });
        D.track(state, f, tgt, 1); // 使い魔の目：居場所も分かる
      }
      if (picks.length && companionActive(f)) {
        narrate(state, 'companionInfo', {}, varsOf(state, f, null, area), `同行者ボーナス：調べる相手+1・推理倍率×${companionParam(f, 'intelMul')}`, { factions: [f.id] });
        log(state, 'speech', `${f.companion.data.name}：${rng.pick(f.companion.data.dialogueParts?.情報 || COMPANION_DIALOGUE.情報)}`, '', { factions: [f.id] });
      }
    }
    if (pol.intel === 'sense' || pol.intel === 'scout') {
      const near = enemies.filter((e) => !state.intel[f.id][e.id].revealed && (shortestPath(map, f.location, e.location) || []).length <= 2);
      for (const tgt of rng.shuffle(near).slice(0, pol.intel === 'scout' ? 1 : 2)) {
        { const n0 = state.log.length; narrate(state, 'sense', ctxOf(state, area), varsOf(state, f, tgt, area), '', { factions: [f.id] });
          const e0 = state.log[n0]; // 「目を閉じ、風に混じる…」が選ばれた時は、クラスに合わせて書き分ける（英霊の描写 段階1）
          if (e0 && /目を閉じ、風に混じる/.test(e0.text)) { const card = pickScene(state, 'svSense', SV_SENSE.CARDS, { cls: f.servant.class }, { servant: S(f), enemy: S(tgt), loc: area.name }); if (card) { e0.text = card.text; e0.card = card.id; } } }
        intelEvent(state, f, tgt, 'sense');
      }
    }
  }
}

export { log as _log };
/** フキダシボタン：サーヴァントへの相談・日常会話・独り言（画面から呼ぶ） */
export function servantTalk(state, mode, opt = {}) { return CHAT.servantTalk(state, mode, opt, api); }
export const hasClue = (state) => CHAT.hasClue(state);
export const ENGINE_API = api; // テストから、エンジンの api をそのまま使う（probe_hachiman155 など）

/** 推理のカード（主人公だけ・作者 OK 12-16）：集めた手がかりそのもので語る。元の文は選ぶだけ選んで流さない（乱数の使い方は変えない） */
function deduceCard(state, obs, tgt, stage, old) {
  const clues = (state.intel[obs.id]?.[tgt.id]?.clues || []).map((c) => String(c.text || '').replace(/[。．]$/, '')).filter(Boolean).reverse();
  if (obs.id !== state.playerId || !clues.length || (stage === 'high' && clues.length < 3)) { old(); return; }
  const n = state.log.length; old(); state.log.length = n;
  const card = pickScene(state, 'deduce', DEDUCE_CARDS.CARDS, { stage, two: clues.length >= 2, personality: obs.master.personality || '標準' }, { who: obs.master.name, enemy: S(tgt), c1: clues[0], c2: clues[1] || '', c3: clues[2] || '' });
  if (card) log(state, 'thought', card.text, stage === 'mid' ? '判明度 中 に到達' : '判明度 80% に到達', { factions: [obs.id], card: card.id });
}
