// =============================================================
// ruler.js — ルーラー（裁定者）の仕組み（ベータ版 β-1・DESIGN.md 118節）
//   ・出てくる時：主人公が選んだ時（主人公の枠＝そのクラスと入れ替わる）／大アルカナ「審判」の時（NPCの1枠と入れ替わる）
//   ・違反の記録（漏洩・魂喰い・被害・協定破り・不正）→ 裁定（警告・制裁・討伐令・見逃す）→ 権威（0〜100）
//   ・スキルの名前で効く：真名看破（出会った英霊の真名が分かる）・神明裁決（ほかの英霊への令呪：停止・拘束）
//   ・裁定の流儀（データ「裁定.流儀: 厳格／温情／興行」）
//   数値は RULER、文章は RULER_TEXT（このファイルの下）。
// =============================================================
import { RNG } from './rng.js';
import { effLuk } from './skillFx.js';
import { drawArcana } from './arcana.js';

export const isRuler = (f) => f?.servant?.class === 'ルーラー';

/** 大アルカナ「審判」：NPCの1枠をルーラーに入れ替える計画（陣営を作る前に、シードだけで決める） */
export function rulerSwapPlan(data, opt, seed) {
  const ids = drawArcana(seed, opt.arcanaForce).ids;
  if (!ids.includes('judgement')) return null;
  const isNone = (v) => /^(なし|無し|none|-)$/i.test(String(v || '').trim());
  const want = (m) => opt.pairing?.[m.id] || m.servantId;
  const byId = Object.fromEntries(data.servants.map((s) => [s.id, s]));
  const masters = data.masters.filter((m) => !isNone(m.servantId));
  if (masters.some((m) => byId[want(m)]?.class === 'ルーラー')) return null; // もうルーラーがいる（主人公が選んだ等）：その英霊が「審判」の裁定者
  const rulers = data.servants.filter((s) => s.class === 'ルーラー' && s.status !== 'はぐれ');
  if (!rulers.length) return null;
  const fm = /^F(\d+)$/.exec(opt.playerFactionId || '');
  const player = opt.playerMasterId || (fm ? data.masters[+fm[1] - 1]?.id : null) || data.masters[0]?.id;
  const npcs = masters.filter((m) => m.id !== player);
  if (!npcs.length) return null;
  const rng = new RNG(String(seed)).fork('rulerSwap');
  const m = rng.pick(npcs); const s = rng.pick(rulers);
  return { masterId: m.id, servantId: s.id, replaced: want(m) };
}

// ---------- 数値 ----------
import { PPD, OVERSEER } from '../data/rules.js';
import { registerChoice, queueDecision } from './choices.js';
import { frelAdd, pactOf } from './bond.js';
export const RULER = {
  authority: 60, high: 70, low: 30,           // 権威：最初の値・高い／低い
  judgeAt: 2, strictAt: 1,                    // 裁定できる違反の重さ（厳格は1から）
  weight: { 漏洩: 1, 魂喰い: 2, 被害: 1, 協定破り: 1, 不正: 2, 退屈: 1 },
  seals: 2,                                   // 神明裁決：英霊1騎につき
  bind: 0.7, bindWeak: 0.85, haltWill: 40,    // 拘束：その日の攻撃×0.7（権威が低いと×0.85）／停止：戦意−40
  warnFrel: -3, reward: 1,                    // 警告：ほかの陣営からの友好度／討伐令の報酬（令呪）
  fair: 5, light: 2, harsh: -5, overlook: -2, overlookAlly: -8, self: -4, // 権威の増減
  pactNeutral: 5, pactHigh: 10, pactLow: -10, // 同盟の持ちかけやすさ（中立・権威）
  lowFrel: -1, lowTarget: 1.3,                // 権威が低い：毎日ほかの陣営の友好度−1・乱戦で狙われやすい
  detectCorrupt: 0.15,                        // 監督役の不正に気づく（1日あたり）
  concealBase: 0.3, concealPerLuck: 0.1,      // 真名看破：隠す力を持つ英霊への判定（幸運）
};
const SEV = { 見逃す: 0, 警告: 1, 制裁: 2, 拘束: 2, 停止: 2, 討伐令: 3 };

// ---------- 状態 ----------
export const rulerFaction = (state) => state.factions.find((f) => f.id === state.ruler?.fid) || null;
export const rulerActive = (state) => { const r = rulerFaction(state); return !!r && r.alive && r.masterAlive && !state.ruler.abdicated; }; // 特権を捨てた（岐路）後は、もう裁かない
export const styleOf = (f) => String([].concat(f?.servant?.ruling?.流儀 || [])[0] || '').trim();
export const rulerStyle = (state) => styleOf(rulerFaction(state));
const hasSkill = (f, re) => (f?.servant?.skills || []).some((k) => re.test(k.name));
export const canHolyCommand = (f) => hasSkill(f, /^神明裁決/);
const clampA = (v) => Math.max(0, Math.min(100, Math.round(v)));
const S = (f) => `{{S:${f.id}}}`;

/** ゲームの初めに：ルーラーがいれば記録を始め、監督役が告げる */
export function initRuler(state, api) {
  const r = state.factions.find(isRuler);
  if (!r) return;
  state.ruler = { fid: r.id, authority: RULER.authority, viol: {}, judged: {}, seals: {}, history: [] };
  // 聖杯が選んだマスターに、聖杯が与える：令呪のない、依代としての契約（作者の決定 2026-12-02）。真名は知っている
  r.seals = 0; r.summon = '聖杯の選定'; r.selfKnown = true;
  const card = state.arcana?.cards.find((c) => c.id === 'judgement'); if (card) card.target = r.id;
}
/** 開幕の後（前兆の文と同じ頃）に、監督役が告げる */
export function announceRuler(state, api) {
  const r = rulerFaction(state); if (!r) return;
  api.log(state, 'overseer', TX.open, `ルーラー：${r.master.name}の陣営（${r.id === state.playerId ? '主人公' : 'NPC'}）。違反を重ねた陣営に裁定を下す`, {});
}
export const violOf = (state, fid) => (state.ruler.viol[fid] ||= { 漏洩: 0, 魂喰い: 0, 被害: 0, 協定破り: 0, 不正: 0, 退屈: 0, 軽減: 0 });
export const weightOf = (state, fid) => { const v = state.ruler?.viol[fid]; if (!v) return 0; return Math.max(0, Object.entries(RULER.weight).reduce((a, [k, w]) => a + (v[k] || 0) * w, 0) - (v.軽減 || 0)); };
/** 違反を記録する（overseer.js・decisions.js・diplomacy.js・engine.js から） */
export function addViolation(state, f, kind, api) {
  if (!state.ruler || !f || !rulerActive(state)) return;
  if (RULER_HOOKS.violation?.(state, f, kind, api) === false) return; // 流儀「興行」：派手な戦いは違反ではない（signature.js）
  const R = rulerFaction(state);
  violOf(state, f.id)[kind]++;
  if (f.id === R.id) authority(state, RULER.self, `ルーラー自身の違反（${kind}）`, api);
}
/** 流儀ごとの差し込み（バーナムの「興行」など） */
export const RULER_HOOKS = { violation: null, npcJudge: null, phase: null, options: null, apply: null };
export function authority(state, d, why, api) {
  const R = state.ruler; if (!R || !d) return;
  const before = R.authority; R.authority = clampA(R.authority + d);
  R.history.push({ at: state.phaseIndex, d, why });
  const rf = rulerFaction(state);
  if (rf?.id === state.playerId && api) api.log(state, 'system', `権威 ${before}→${R.authority}（${why}）`, '', { factions: [rf.id] });
}
const authLevel = (state) => (state.ruler.authority >= RULER.high ? 'high' : state.ruler.authority < RULER.low ? 'low' : 'mid');

// ---------- 効果（ほかのファイルから） ----------
/** 拘束：攻撃の倍率（drama.js combatMul） */
export const bindMul = (state, f) => ((f?.bindUntil ?? -1) >= state.phaseIndex ? (state.ruler && authLevel(state) === 'low' ? RULER.bindWeak : RULER.bind) : 1);
/** 同盟の持ちかけやすさ（diplomacy.js evaluatePact：相手 b がルーラーの時） */
export function rulerPact(state, b) {
  if (!isRuler(b) || state.ruler?.fid !== b.id || state.ruler.abdicated) return null;
  const lv = authLevel(state);
  return ['裁定者（中立）', RULER.pactNeutral + (lv === 'high' ? RULER.pactHigh : lv === 'low' ? RULER.pactLow : 0)];
}
/** 乱戦で狙われやすさ（権威が低いルーラーは「偽りの裁定者」） */
export const rulerTargetMul = (state, f) => (state.ruler?.fid === f?.id && !state.ruler.abdicated && authLevel(state) === 'low' ? RULER.lowTarget : 1);
/** 真名看破：直接出会った時、真名が分かるか（intel.js gainIntel） */
export function trueNameSight(state, obs, tgt, rec) {
  if (!hasSkill(obs, /^真名看破/) || rec.sightTried || (state.ruler?.abdicated && state.ruler.fid === obs.id)) return false;
  rec.sightTried = true;
  const hidden = !!(tgt.servant.npEffect?.情報遮断 || (tgt.servant.mask && Object.keys(tgt.servant.mask).length));
  if (!hidden) return true;
  return state.rng.chance(Math.min(1, RULER.concealBase + effLuk(obs.servant, obs.servant.stats) * RULER.concealPerLuck));
}

// ---------- 裁定 ----------
const expected = (w) => (w >= 4 ? '討伐令' : w >= 3 ? '制裁' : '警告');
function options(state, R, t) {
  const o = [{ key: '警告', label: '警告する', desc: '違反を咎める。記録が少し軽くなり、ほかの陣営からも白い目で見られる' }];
  if (canHolyCommand(R) && (state.ruler.seals[t.id] ?? RULER.seals) > 0) {
    o.push({ key: '拘束', label: '神明裁決：拘束', desc: `その英霊に令呪を一画。今日一日、攻撃×${authLevel(state) === 'low' ? RULER.bindWeak : RULER.bind}（残り${state.ruler.seals[t.id] ?? RULER.seals}画）` });
    o.push({ key: '停止', label: '神明裁決：停止', desc: `その英霊に令呪を一画。戦意を大きく削ぎ、戦いから退かせる（残り${state.ruler.seals[t.id] ?? RULER.seals}画）` });
  }
  if (state.overseer && !state.overseer.dead && !state.overseer.bounty) o.push({ key: '討伐令', label: '討伐令を出す', desc: `全陣営に討伐を命じる。倒した陣営に令呪+${RULER.reward}` });
  o.push({ key: '見逃す', label: '見逃す', desc: '今回は何もしない。……ほかの陣営は、それをどう見るだろう' });
  return RULER_HOOKS.options?.(state, R, t, o) || o;
}
registerChoice('rulerJudge', {
  build: (state, d) => {
    const R = rulerFaction(state); const t = state.factions.find((f) => f.id === d.target);
    if (!R?.alive || !R.masterAlive || !t?.alive) return null;
    const w = weightOf(state, t.id); const v = violOf(state, t.id);
    const list = Object.keys(RULER.weight).filter((k) => v[k]).map((k) => `${k}${v[k] > 1 ? `×${v[k]}` : ''}`).join('・');
    return { title: TX.judgeTitle, text: `${TX.judgeText.replace('{T}', S(t))}（違反：${list}／重さ${w}。見合う裁定の目安：${expected(w)}／権威 ${state.ruler.authority}）`, options: options(state, R, t) };
  },
  resolve: (state, d, key, api) => judge(state, state.factions.find((f) => f.id === d.target), key, api),
});
/** 裁定を下す（主人公・NPC） */
export function judge(state, t, key, api) {
  const st = state.ruler; const R = rulerFaction(state); if (!st || !R || !t) return;
  const w = weightOf(state, t.id); st.judged[t.id] = Math.max(st.judged[t.id] || 0, w);
  const fx = { factions: [R.id, t.id] };
  // 公平さ → 権威
  const ally = !!pactOf(state, R, t) || t.id === R.id;
  const want = SEV[expected(w)] ?? 1; const got = key === '見逃す' ? 0 : SEV[key] ?? 1;
  if (RULER_HOOKS.apply?.(state, R, t, key, api)) return; // 流儀の独自の裁定（興行への招待など）
  if (key === '見逃す') authority(state, ally ? RULER.overlookAlly : RULER.overlook, ally ? '身内の違反を見逃した' : '違反を見逃した', api);
  else authority(state, got === want ? RULER.fair : got < want ? RULER.light : RULER.harsh, got === want ? '公平な裁定' : got < want ? '軽めの裁定' : '重すぎる裁定（濫用）', api);
  if (key === '警告') {
    violOf(state, t.id).軽減 += 1;
    for (const o of state.factions) if (o.alive && o !== t && o.id !== R.id) frelAdd(state, o, t, RULER.warnFrel);
    api.log(state, 'overseer', TX.warn.replace('{R}', S(R)).replace('{T}', S(t)), `裁定：警告（違反の重さ${w}）／ほかの陣営から${t.master.name}の陣営への友好度${RULER.warnFrel}`, fx);
  } else if (key === '拘束' || key === '停止') {
    st.seals[t.id] = (st.seals[t.id] ?? RULER.seals) - 1;
    if (key === '拘束') t.bindUntil = state.phaseIndex + PPD;
    else if (t.will !== undefined) t.will = Math.max(0, t.will - RULER.haltWill);
    api.log(state, 'climax', (key === '拘束' ? TX.bind : TX.halt).replace('{R}', S(R)).replace('{T}', S(t)), `裁定：神明裁決（${key}）／${key === '拘束' ? `今日一日、攻撃×${bindMul(state, t)}` : `戦意−${RULER.haltWill}`}／残り${st.seals[t.id]}画`, { ...fx, important: true });
  } else if (key === '討伐令') {
    const o = state.overseer;
    if (o && !o.dead) {
      o.bounty = { target: t.id, until: state.phaseIndex + OVERSEER.bountyTurns * PPD, unfair: false, byRuler: true };
      api.log(state, 'overseer', TX.bounty.replace('{R}', S(R)).replace('{T}', `${t.servant.class}`), `裁定：討伐令（ルーラー）／倒した陣営に令呪+${RULER.reward}`, fx);
      const me = state.factions.find((f) => f.id === state.playerId);
      if (me?.alive && me.masterAlive && me.id !== t.id && me.id !== R.id) queueDecision(state, { kind: 'bountyJoin', target: t.id });
    }
  } else if (key === '見逃す') {
    api.log(state, 'narr', TX.overlook.replace('{R}', S(R)).replace('{T}', S(t)), `裁定：見逃す`, fx);
  }
}
/** NPCのルーラーの裁定 */
function npcJudge(state, t, api) {
  const R = rulerFaction(state); const w = weightOf(state, t.id); const style = styleOf(R);
  const own = RULER_HOOKS.npcJudge?.(state, R, t, api); if (own) return judge(state, t, own, api);
  let key = expected(w);
  if (style === '温情') key = key === '討伐令' ? '制裁' : '警告';
  if (key === '制裁') key = canHolyCommand(R) && (state.ruler.seals[t.id] ?? RULER.seals) > 0 ? (state.rng.chance(0.5) ? '拘束' : '停止') : '討伐令';
  if (key === '討伐令' && !(state.overseer && !state.overseer.dead && !state.overseer.bounty)) key = '警告'; // 討伐令は1つずつ
  if (pactOf(state, R, t) && state.rng.chance(0.5)) key = '見逃す'; // 身内びいき（権威が下がる）
  judge(state, t, key, api);
}

/** 毎時間帯：裁定の判断・監督役の不正・権威の低さ */
export function rulerPhase(state, api) {
  const st = state.ruler; if (!st || !rulerActive(state)) return;
  const R = rulerFaction(state);
  crossroads(state, R, api); if (st.abdicated) return; // 終盤：裁定者の岐路
  RULER_HOOKS.phase?.(state, R, api);
  const at = styleOf(R) === '厳格' ? RULER.strictAt : RULER.judgeAt;
  for (const t of state.factions) {
    if (t === R || !t.alive || t.hidden) continue;
    const w = weightOf(state, t.id);
    if (w < at || w <= (st.judged[t.id] || 0)) continue;
    if (R.id === state.playerId) { st.judged[t.id] = w; queueDecision(state, { kind: 'rulerJudge', target: t.id }); }
    else npcJudge(state, t, api);
  }
  // 1日に一度
  if (state.phaseIndex % PPD !== 0) return;
  const o = state.overseer;
  if (o && !o.dead && o.pattern !== '中立' && o.active !== false && !o.exposedByRuler && state.rng.chance(RULER.detectCorrupt)) {
    o.exposedByRuler = true; o.forceReveal = true;
    api.log(state, 'overseer', TX.corrupt.replace('{R}', S(R)).replace('{O}', o.name), `裁定：監督役の不正（${o.pattern}）を暴いた。監督役はもう暗躍できない`, { factions: [R.id], important: R.id === state.playerId });
    const h = state.factions.find((f) => f.id === o.hiddenFid); if (h) violOf(state, h.id).不正++;
    authority(state, RULER.fair, '監督役の不正を暴いた', api);
  }
  if (authLevel(state) === 'low') for (const x of state.factions) if (x.alive && x !== R) frelAdd(state, x, R, RULER.lowFrel);
}
/** 情報タブの「陣営」の表示（主人公がルーラーの時） */
export function rulerLabel(state, f) {
  if (!state.ruler || state.ruler.fid !== f.id) return null;
  const a = state.ruler.authority; const lv = authLevel(state);
  return { head: `権威 ${a}${lv === 'high' ? '（高い：同盟や討伐令が通りやすい）' : lv === 'low' ? '（低い：偽りの裁定者と見られている）' : ''}`, sub: canHolyCommand(f) ? '神明裁決：ほかの英霊1騎につき2画' : '' };
}

// ---------- 文章（2026-12-02 下書き。作者の確認待ち） ----------
export const TX = {
  open: '監督役のもとに、ひとつの報せが届いた。――聖杯みずからが、裁定者を呼んだ。この聖杯戦争には、ルーラーがいる。',
  judgeTitle: '裁定',
  judgeText: '{T}の陣営が、聖杯戦争の決まりを踏み越えている。裁定者として、どう裁く？',
  warn: '{R}が、{T}の陣営に告げた。「これ以上は見過ごせない。――次はない」',
  bind: '{R}が手を掲げた。赤い光が走り、{T}の霊基を縛る。――神明裁決。',
  halt: '{R}が手を掲げた。赤い光が走る。「退きなさい」――{T}の身体が、意思に反して戦いから離れていく。',
  bounty: '裁定者{R}の名のもとに、討伐令が下った。標的は{T}のサーヴァント。',
  overlook: '{R}は、{T}の陣営の振る舞いを知りながら、何も言わなかった。',
  corrupt: '{R}は、監督役{O}の振る舞いに不正の痕跡を見つけた。裁定者の目は、監督役の裏の顔を暴いた。',
};

/** 興行への招待を受けた陣営は、会場に留まる（engine.js chooseDestination） */
export function showPin(state, f) {
  const sh = state.ruler?.show; if (!sh || !sh.came?.[f.id] || state.phaseIndex > sh.until) return null;
  return sh.area;
}
/** 興行の対戦カードの二人（engine.js encounterChance：必ず出会う） */
export const showPair = (state, a, b) => { const sh = state.ruler?.show; return !!sh && sh.came?.[a.id] && sh.came?.[b.id] && [a.id, b.id].includes(sh.a) && [a.id, b.id].includes(sh.b) && a.location === sh.area && b.location === sh.area; };

/** 興行の対戦カードの二組が、同じ戦い（一騎打ち・乱戦）に加わったら印をつける（showman.js の決着の判定） */
export function showFought(state, fs) {
  const sh = state.ruler?.show; if (!sh || !sh.came?.[sh.a] || !sh.came?.[sh.b]) return;
  if ([sh.a, sh.b].every((id) => fs.some((f) => f.id === id))) sh.fought = true;
}

/** 令呪の報酬：ルーラーのマスターは令呪を持てないので、魔力の回復に替える（overseer.js・showman.js） */
export function giveSeals(state, f, n, api) {
  if (!isRuler(f)) { f.seals += n; return `令呪+${n}`; }
  f.mana = f.manaMax; f.svMana = Math.max(f.svMana, f.svManaMax);
  return '令呪の代わりに魔力が満ちた（ルーラーのマスターは令呪を持てない）';
}

// =============================================================
// 裁定者の岐路（終盤・どのルーラーにも共通。作者の決定 2026-12-02）
//   残り3陣営以下になった時、一度だけ。主人公は決断、NPCは自動。
//   裁定者として歩む：権威+10。勝ち残れば「裁定者の勝利」（データ 裁定.岐路.結末.裁定者）
//   聖杯を掴ませる：条件 絆が信頼以上・マスターに願いがある。特権をすべて捨て、マスターに令呪（信頼2画・絆3画）。ほかの陣営は警戒（友好度−10）
//   役目を降りる：特権を捨てる（令呪は来ない）・絆+5。データ「裁定.岐路.降りる.断る: はい」なら、英霊が断る（バーナム：信条にもとる）
//   英霊ごとの文：裁定.岐路.場面／問い／選択.<裁定者|託す|降りる>（選択肢の文）／結果.<…>／結末.<…>
// =============================================================
import { bondTier } from './bond.js';
export const CROSS = { at: 3, authority: 10, seals: { 信頼: 2, 絆: 3 }, wary: -10, dropBond: 5, npcTrust: 0.6 };
const tierOk = (f) => ['信頼', '絆'].includes(bondTier(f.bond));
const hasWish = (m) => !!m && !/^(なし|無し|ない|-)?$/.test(String(m.wish || '').trim()) && !(m.wishTags || []).includes('願いなし');
const XD = (R) => R.servant.ruling?.岐路 || {};
const xt = (R, path, fb) => { let o = XD(R); for (const p of path) o = o?.[p]; const v = Array.isArray(o) ? o : o ? [o] : []; return v.length ? v : [].concat(fb); };
const refuses = (R) => /はい|true|yes/i.test(String([].concat(XD(R).降りる?.断る || [])[0] || ''));
function crossroads(state, R, api) {
  const st = state.ruler;
  if (st.crossDone || st.crossQueued || state.factions.filter((f) => f.alive && !f.hidden).length > CROSS.at) return;
  if (R.id === state.playerId) { st.crossQueued = true; queueDecision(state, { kind: 'rulerCross', target: R.id }); return; }
  st.crossDone = true;
  const key = tierOk(R) && hasWish(R.master) && state.rng.chance(CROSS.npcTrust) ? '託す' : '裁定者';
  applyCross(state, R, key, api, true);
}
registerChoice('rulerCross', {
  build: (state, d) => {
    const R = rulerFaction(state); const st = state.ruler;
    if (!R?.alive || !R.masterAlive || st.crossDone) return null;
    const Am = R.master.name; const fill = (t) => String(t).replace(/\{Am\}/g, Am);
    const o = [{ key: '裁定者', label: fill(xt(R, ['選択', '裁定者'], '裁定者として、最後まで')[0]), desc: `聖杯は望まない。特権はそのまま・権威+${CROSS.authority}。勝ち残れば「裁定者の勝利」` }];
    const ok = tierOk(R) && hasWish(R.master);
    o.push({ key: '託す', label: fill(xt(R, ['選択', '託す'], '聖杯が欲しい。一緒に掴んでくれ')[0]), desc: ok ? `ルーラーは特権をすべて捨て、マスターに令呪${CROSS.seals[bondTier(R.bond)]}画。ほかの陣営は警戒する` : `（絆が「信頼」以上で、マスターに願いがある時だけ）`, disabled: !ok });
    if (!d.refused) o.push({ key: '降りる', label: fill(xt(R, ['選択', '降りる'], '役目を降りてくれ')[0]), desc: '裁定をやめ、ただの一騎として戦う。特権は捨てる（令呪は来ない）' });
    return { title: '裁定者の岐路', text: fill([...xt(R, ['場面'], '終盤の夜。聖杯は、もう目の前にある。'), ...xt(R, ['問い'], '「マスター。聖杯を、どうしますか」')].join('　')), options: o.filter((x) => !x.disabled) };
  },
  resolve: (state, d, key, api) => {
    const R = rulerFaction(state);
    if (key === '降りる' && refuses(R)) { // 信条にもとる：断られて、選び直す
      for (const t of xt(R, ['結果', '降りる'], [])) api.log(state, 'narr', t.replace(/\{Am\}/g, R.master.name), '', { factions: [R.id] });
      api.log(state, 'system', '岐路：英霊が断った（選び直す）', '', { factions: [R.id] });
      state.decQueue ||= []; state.decQueue.unshift({ kind: 'rulerCross', target: R.id, refused: true }); return;
    }
    state.ruler.crossDone = true; applyCross(state, R, key, api, false);
  },
});
function applyCross(state, R, key, api, npc) {
  const st = state.ruler; st.path = key;
  const fx = { factions: [R.id], important: !npc };
  if (!npc) for (const t of xt(R, ['結果', key], [])) api.log(state, 'narr', t.replace(/\{Am\}/g, R.master.name), '', fx);
  if (key === '裁定者') { authority(state, CROSS.authority, '岐路：裁定者として歩む', api); api.log(state, 'system', `岐路：裁定者として歩む（権威+${CROSS.authority}）`, '', { factions: [R.id] }); return; }
  // 特権を捨てる（託す・降りる）
  st.abdicated = true;
  R.servant = { ...R.servant, skills: (R.servant.skills || []).filter((k) => !/^(真名看破|神明裁決)/.test(k.name)), classLost: ['真名看破', '中立', '聖杯の後ろ盾'] };
  if (state.servantById) state.servantById[R.servant.id] = R.servant;
  if (key === '託す') {
    const n = CROSS.seals[bondTier(R.bond)] || CROSS.seals.信頼; R.seals += n;
    for (const o of state.factions) if (o.alive && o !== R) frelAdd(state, o, R, CROSS.wary);
    api.log(state, npc ? 'narr' : 'system', npc ? TX.npcTrust.replace('{R}', S(R)) : `岐路：聖杯を掴ませる（特権を捨てた／マスターに令呪${n}画／ほかの陣営は警戒する）`, npc ? `岐路（NPC）：${R.master.name}に令呪${n}画・特権を捨てた` : '', { factions: [R.id], important: true });
  } else {
    api.bondChange?.(state, R, CROSS.dropBond, '岐路：役目を降りた', api);
    api.log(state, 'system', '岐路：役目を降りた（特権を捨てた）', '', { factions: [R.id] });
  }
}
/** 結末（drama.js masterEnding）：裁定者として歩み、勝ち残った */
export function crossEnding(state, me, api) {
  const st = state.ruler; if (!st || st.fid !== me?.id || !st.path || !me.alive) return;
  const t = xt(me, ['結末', st.path], st.path === '裁定者' ? TX.endRuler : st.path === '託す' ? TX.endTrust : TX.endDrop)[0];
  api.log(state, 'ending', `【裁定者の岐路】 ${t.replace(/\{Am\}/g, me.master.name)}`, `岐路：${st.path}`, { factions: [me.id] });
}
Object.assign(TX, {
  npcTrust: '裁定者{R}が、聖杯を求めて動き出した。――その陣営のマスターの手に、新たな令呪が刻まれたという。',
  endRuler: '裁定者は、最後まで裁定者だった。聖杯は誰の私欲にも使われることなく、儀式は静かに幕を下ろした。',
  endTrust: '裁定者は役目を捨て、ひとりのマスターの夢に賭けた。――その賭けが報われたことを、聖杯だけが知っている。',
  endDrop: '最後の夜、そこにいたのは裁定者ではなく、ただの一騎の英霊だった。',
});
