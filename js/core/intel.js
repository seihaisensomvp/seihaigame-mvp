// =============================================================
// intel.js — 真名看破（推理）システム
//
//  各陣営は、他の陣営のサーヴァントごとに「推理記録」を持つ。
//    判明度(%) = (手がかり点 + 因縁の補正 + マスターの洞察) ÷ 推理難度 × 100
//  100% に達する（＝推理難度を上回る）と真名看破。
//
//  段階（stage）: 0=未接触 / 1=判明度 低 / 2=判明度 中(40〜) / 3=看破(真名判明)
//  DOMには触れない。
// =============================================================
import * as RL from './ruler.js';
import { STANCE } from '../data/stance.js';
import { FAME } from '../data/drama.js';
import { INTEL, COMPANION_DEFAULT } from '../data/rules.js';
import { resolveRelation, safeLook } from './dialogue.js';
import { fatiguePenalty } from './life.js';
import { classMod } from './classes.js';
import * as MY from './mystic.js';
import { compGearMod } from './compGear.js';

const r2 = (n) => Math.round(n * 100) / 100;

// ---------- サーヴァントの推理データに既定値を補う ----------
const CLASS_KANJI = { セイバー: '剣士', アーチャー: '弓兵', ランサー: '槍兵', ライダー: '騎兵', キャスター: '術師', アサシン: '暗殺者', バーサーカー: '狂戦士' };
const CLASS_TENDENCY = {
  セイバー: '正面からの白兵戦を得意とする、正統派の前衛', アーチャー: '距離を取った狙撃・射撃を好む後衛',
  ランサー: '長い間合いを活かす白兵戦型', ライダー: '騎乗物を駆る高機動型', キャスター: '陣地と魔術に拠る後衛型',
  アサシン: '気配を断っての奇襲を狙う隠密型', バーサーカー: '理性を捨てた暴威で押し潰す狂戦士型',
};

function tacticHint(st) {
  const cand = [['str', '膂力で押し切る戦い方'], ['agi', '速さで翻弄する戦い方'], ['mag', '魔力量にものを言わせる戦い方'], ['end', '打たれ強く粘る戦い方']];
  cand.sort((a, b) => (st[b[0]] || 0) - (st[a[0]] || 0));
  return cand[0][1];
}
function manaHint(mcw) {
  if (mcw >= 1.9) return '燃費が悪い。長期戦では息切れしやすい';
  if (mcw <= 1.2) return '燃費が良い。長期戦に強い';
  return '魔力消費は並';
}

/**
 * servant.deduction の空欄を既定値で埋め、自動生成の手がかりを足す。
 * sc は calc.js の計算結果（魔力傾向ヒントに使う）。
 */
export function ensureDeduction(s, sc) {
  const d = (s.deduction ||= {});
  const presence = s.skills.find((k) => k.name.includes('気配遮断'))?.value || 0;
  if (d.difficulty == null || Number.isNaN(d.difficulty)) {
    d.difficulty = Math.max(35, Math.min(100, INTEL.defaultDifficulty + presence * 4 + (s.class === 'アサシン' ? 10 : 0)));
  }
  d.weights = { ...INTEL.defaultWeights, ...(d.weights || {}) };
  d.revealBonus = { ...INTEL.defaultRevealBonus, ...(d.revealBonus || {}) };
  d.alias ||= `${s.originTags[0] || '異邦'}の${CLASS_KANJI[s.class] || '英霊'}`;
  d.epithet ||= d.alias; // 呼び名（「山伏のキャスター」の「山伏」）
  d.aura ||= `${s.class}の英霊。${s.tone.styleTags.length ? `${s.tone.styleTags.join('・')}。そんな気配を纏う` : '底の知れない気配を纏う'}`; // 「実直気配」にならないように（2026-12-04 作者の指摘）
  d.nameDeclare ||= '通常';
  d.weakTags ||= [];
  d.revealScene ||= [];
  d.clues ||= { early: [], mid: [], late: [] };

  // 自動の手がかり（データに書かれた手がかりが少ない段階だけ補う）
  const np = s.noblePhantasms[0];
  const auto = {
    early: [d.aura, `戦い方は${CLASS_TENDENCY[s.class] || '不明'}`, `一人称は「${s.tone.firstPerson}」`],
    mid: [
      s.originTags.length ? `出典を思わせる気配：${s.originTags.slice(0, 2).join('・')}` : null,
      s.alignment ? `属性は${s.alignment}と見える` : null,
      tacticHint(s.stats), manaHint(sc.mana.value),
    ].filter(Boolean),
    late: [np ? `宝具は『${np.name}』（${np.type || '種別不明'}）` : null, s.origin ? `伝承の出どころは${s.origin}` : null].filter(Boolean),
  };
  d.cluePool = {};
  for (const tier of ['early', 'mid', 'late']) {
    const own = (d.clues[tier] || []).map((text) => ({ tier, text: safeLook(s, text), source: 'データ' })); // 手がかりに真名・人格の名前が入っていたら外す
    const extra = own.length >= 2 ? [] : auto[tier].slice(0, 3 - own.length).map((text) => ({ tier, text, source: '自動' }));
    d.cluePool[tier] = [...own, ...extra];
  }
  return d;
}

/**
 * 段階ごとに見える情報（表示用データ）。stage 以下の行をすべて返す。
 * 低: クラス・雰囲気・おおまかな傾向 / 中: 出典・属性の一部・得意戦法・魔力傾向 / 高: 真名・宝具・弱点・対策
 */
export function stageInfo(s, sc, stage, ownServant = null) {
  const d = s.deduction; const rows = [];
  const np = s.noblePhantasms[0];
  if (stage >= 1) {
    rows.push({ tier: '低', label: '雰囲気', text: d.aura });
    rows.push({ tier: '低', label: '傾向', text: CLASS_TENDENCY[s.class] || '不明' });
  }
  if (stage >= 2) {
    rows.push({ tier: '中', label: '出典の気配', text: s.originTags.slice(0, 2).join('・') || '不明' });
    rows.push({ tier: '中', label: '属性', text: s.alignment || '不明' });
    rows.push({ tier: '中', label: '得意戦法', text: tacticHint(s.stats) });
    rows.push({ tier: '中', label: '魔力傾向', text: manaHint(sc.mana.value) });
  }
  if (stage >= 3) {
    rows.push({ tier: '高', label: '真名', text: s.name });
    if (np) rows.push({ tier: '高', label: '宝具', text: `『${np.name}』${np.rank} ／ ${np.type}` });
    if (d.weakness) rows.push({ tier: '高', label: '弱点', text: d.weakness });
    if (d.counter) rows.push({ tier: '高', label: '対策', text: d.counter });
    rows.push({ tier: '高', label: '看破補正', text: `相手の宝具ダメージ−${d.revealBonus.npGuard}% ／ こちらの攻撃+${d.revealBonus.counter}%${d.weakTags.length ? ` ／ 弱点タグ:${d.weakTags.join('・')}(該当で+${d.revealBonus.weakTag}%)` : ''}` });
    if (ownServant) {
      const rel = resolveRelation(ownServant, s);
      if (rel.type !== '初対面') rows.push({ tier: '高', label: '因縁', text: `${rel.type}（${rel.source}${rel.note ? '：' + rel.note : ''}）` });
    }
  }
  return rows;
}

// ---------- 推理記録 ----------
const newRecord = () => ({
  points: 0, flat: 0, score: 0, pct: 0, stage: 0,
  contacted: false, revealed: false, announced: false,
  clues: [], counts: {},
  decisive: false,       // 決め手（終盤の手がかり・宝具の目撃・名乗り）を得たか
  hypothesis: null,      // 誤った仮説（誤認候補の名前）
  hypothesisDone: false, // 仮説の判定を済ませたか
  stuckLogged: false,
});

export function initIntel(factions) {
  const intel = {};
  for (const o of factions) {
    intel[o.id] = {};
    for (const t of factions) if (t !== o) intel[o.id][t.id] = newRecord();
  }
  return intel;
}

/** 同行者が今働けるか */
export function companionActive(f) {
  return !!(f.companion && f.companion.injured <= 0 && f.masterAlive && f.split?.companion !== 'master'); // 別行動で同行者がマスターと残ると、英霊側では使えない
}
export function companionParam(f, key) {
  const v = f.companion?.data?.[key];
  return compGearMod(f, key, v == null ? COMPANION_DEFAULT[key] : v); // 同行者の装備（compGear.js）
}

/** マスターの洞察（観察・策謀・魔術） */
export function insightOf(f) {
  const p = f.master.prof; const im = INTEL.insightMul; const fl = INTEL.insightFlat;
  let mul = (1 + p.observe * im.observe + p.scheme * im.scheme + p.magic * im.magic) * (f.master.origin === '巻き込まれ' ? 0.85 : 1) // 巻き込まれは聖杯戦争の常識を知らない
    * fatiguePenalty(f).insight * (f.alive ? classMod(f, 'insight') : 1); // 寝不足・キャスターの見立て
  const comp = companionActive(f) ? companionParam(f, 'intelMul') : 1;
  mul *= MY.intelMul(f.master); // 陰陽道・探求の起源・遠見の魔眼など
  if (f.alive && (f.servant.skills || []).some((k) => k.name.startsWith('蔵知の司書'))) mul *= 1.2; // 蔵知の司書（カッサンドロス）：情報面に有利
  return { mul: r2(mul * comp), baseMul: r2(mul), comp, flat: r2(p.observe * fl.observe + p.magic * fl.magic) };
}

/** 観測側サーヴァントと対象サーヴァントの因縁 → 補正キー */
export function bondKeyOf(obsS, tgtS) {
  const own = obsS.bonds[tgtS.id] || tgtS.bonds[obsS.id];
  if (own) return { key: '因縁設定', label: own.type };
  const rel = resolveRelation(obsS, tgtS);
  return { key: INTEL.bondMul[rel.type] !== undefined ? rel.type : '初対面', label: rel.type };
}

function recompute(rec, obs, tgt) {
  const ins = insightOf(obs);
  const bond = bondKeyOf(obs.servant, tgt.servant);
  rec.flat = rec.contacted ? r2(ins.flat + (INTEL.bondFlat[bond.key] || 0)) : 0;
  rec.score = r2(rec.points + rec.flat);
  const diff = effDifficulty(rec, tgt);
  const cap = rec.score >= diff ? INTEL.stuckPct : 99; // 点は足りても決め手が無ければ95%で止まる
  rec.pct = rec.revealed ? 100 : Math.min(cap, Math.floor((rec.score / diff) * 100));
  rec.stage = rec.revealed ? 3 : rec.pct >= INTEL.stageThresholds.mid ? 2 : rec.contacted ? 1 : 0;
}

/** 文献調査で下がった推理難度 */
export const effDifficulty = (rec, tgt) => Math.round(tgt.servant.deduction.difficulty * (1 - (rec.diffReduce || 0)));

/** 判明度に応じて、次に見つかる手がかり */
function nextClue(rec, tgt) {
  const pool = tgt.servant.deduction.cluePool;
  const shown = new Set(rec.clues.map((c) => c.text));
  const tierNow = rec.pct >= INTEL.stageThresholds.high || rec.revealed ? 'late' : rec.pct >= INTEL.stageThresholds.mid ? 'mid' : 'early';
  const order = { early: ['early'], mid: ['mid', 'early'], late: ['late', 'mid', 'early'] }[tierNow];
  for (const t of order) {
    const c = pool[t].find((x) => !shown.has(x.text));
    if (c) return c;
  }
  return null;
}

/**
 * 手がかりを得る（推理を進める）。
 * @param {'contact'|'battle'|'np'|'trace'|'rumor'|'sense'|'declare'} type
 * @param {{amount?:number}} opt amount=量の倍率（痕跡の濃さなど）
 * @returns 結果（ログ用）。看破済み・自分自身なら null
 */
export function gainIntel(state, obs, tgt, type, opt = {}) {
  if (obs === tgt || !obs.alive) return null;
  const rec = state.intel[obs.id]?.[tgt.id];
  if (!rec || rec.revealed) return null;
  const d = tgt.servant.deduction;
  const ins = insightOf(obs);
  const bond = bondKeyOf(obs.servant, tgt.servant);
  const w = d.weights[type] ?? 1;
  const bm = INTEL.bondMul[bond.key] ?? 1;
  const v = r2(state.rng.range(...INTEL.variance));
  const amount = opt.amount ?? 1;
  const hypMul = rec.hypothesis ? INTEL.hypothesisMul : 1; // 誤った仮説に囚われている間は推理が鈍る
  const vm = visualMul(state, obs, tgt, type, rec);
  const cm = concealMul(state, obs, tgt, type); // 情報遮断の宝具（出会うたびに薄れる）
  // 情報の操作（英雄議事録の検閲など）：対象についての手がかりが入りにくい
  const dmp = state.intelDamp?.[tgt.id]; const pi = state.phaseIndex ?? 0;
  const damp = (dmp?.all && dmp.all.until >= pi ? dmp.all.mul : 1) * (dmp?.by?.[obs.id] && dmp.by[obs.id].until >= pi ? dmp.by[obs.id].mul : 1);
  const cov = tgt.activity === '日常' && tgt.lifeStance?.type === 'cover' && !tgt.dailyOff ? STANCE.coverIntelMul : 1; // 日常を目隠しにしている（Ver.0.50.0）
  const gain = r2(INTEL.base[type] * amount * w * bm * ins.mul * v * hypMul * vm.m * cm.m * cov * (type === 'np' || type === 'declare' ? 1 : damp));
  const before = rec.pct;
  rec.points = r2(rec.points + gain);
  rec.contacted = true;
  rec.counts[type] = (rec.counts[type] || 0) + 1;
  if (type === 'np' || type === 'declare') rec.decisive = true;
  recompute(rec, obs, tgt);

  // 手がかりの発見
  let clue = null;
  if (state.rng.chance(INTEL.clueChance) || (rec.score >= effDifficulty(rec, tgt) && !rec.decisive)) {
    clue = nextClue(rec, tgt);
    if (clue) { rec.clues.push(clue); if (clue.tier === 'late') rec.decisive = true; }
  }
  // プリテンダー：羽織った役（推理は、最初はその役にたどり着く。ARCANA_DRAFT 6-9）
  let roleNew = null;
  if (tgt.servant.role && !tgt.servant.unmasked && !rec.roleSet && !opt.full) { rec.roleSet = true; rec.hypothesis = tgt.servant.role; roleNew = rec.hypothesis; }
  // 仮説が崩れる（中盤以降の手がかりで）
  let hypothesisBroken = null;
  if (rec.hypothesis && ((clue && clue.tier !== 'early') || (rec.score >= effDifficulty(rec, tgt) && state.rng.chance(0.5)))) {
    hypothesisBroken = rec.hypothesis; rec.hypothesis = null; roleNew = null;
    rec.points = r2(rec.points + INTEL.hypothesisClearBonus);
    recompute(rec, obs, tgt);
  }
  // 誤った仮説を立てる（判明度 中 に入った時に一度だけ判定）
  let hypothesisNew = null;
  if (!rec.hypothesisDone && rec.pct >= INTEL.stageThresholds.mid && d.decoys?.length) {
    rec.hypothesisDone = true;
    if (state.rng.chance(INTEL.hypothesisChance)) { rec.hypothesis = state.rng.pick(d.decoys); hypothesisNew = rec.hypothesis; }
  }
  // 真名を直接打ち明けられた（opt.full）：推理の点に関係なく看破する
  if (!opt.full && opt.inPerson && RL.trueNameSight(state, obs, tgt, rec)) { opt = { ...opt, full: true, sight: true }; } // ルーラーの真名看破：直接出会えば真名が分かる
  if (opt.full) { rec.hypothesis = null; hypothesisNew = null; rec.decisive = true; rec.points = Math.max(rec.points, effDifficulty(rec, tgt)); recompute(rec, obs, tgt); }
  // 看破：点が推理難度を上回り、決め手があり、誤った仮説に囚われていないこと
  let revealedNow = false; let stuck = false;
  if (rec.score >= effDifficulty(rec, tgt)) {
    if ((!INTEL.needDecisive || rec.decisive) && !rec.hypothesis) { rec.revealed = true; revealedNow = true; }
    else if (!rec.stuckLogged) { rec.stuckLogged = true; stuck = true; }
  }
  recompute(rec, obs, tgt);
  const stageUp = before < INTEL.stageThresholds.high && rec.pct >= INTEL.stageThresholds.high && !revealedNow ? 'high'
    : before < INTEL.stageThresholds.mid && rec.pct >= INTEL.stageThresholds.mid ? 'mid' : null;
  return {
    gain, before, after: rec.pct, revealedNow, guessRight: revealedNow && rec.guess === tgt.servant.name, clue, stuck, stageUp, hypothesisNew: hypothesisNew || roleNew, hypothesisBroken,
    detail: `${INTEL.typeLabel[type]}${INTEL.base[type]}×量${r2(amount)}×推理重み${w}×因縁${bm}(${bond.label})×洞察${ins.baseMul}${ins.comp !== 1 ? `×同行者${ins.comp}` : ''}${hypMul !== 1 ? `×仮説の迷走${hypMul}` : ''}${vm.notes.length ? `×${vm.notes.join('×')}` : ''}${cm.note ? `×${cm.note}` : ''}×乱数${v} = +${gain}点 ／ 点${rec.points}+補正${rec.flat}=${rec.score} ÷ 推理難度${effDifficulty(rec, tgt)}${rec.diffReduce ? `（調査で−${Math.round(rec.diffReduce * 100)}%）` : ''}${rec.decisive ? ' ／ 決め手あり' : ' ／ 決め手なし'}`,
  };
}

/** 英霊の知名度（低／中／高／極）。設定が無ければ霊格から */
export function fameOf(s) {
  if (s.fame && FAME.tiers[s.fame]) return s.fame;
  const sp = s._spirit ?? 1;
  return sp >= 1.35 ? '高' : sp <= 0.9 ? '低' : '中';
}
/** 地域（日本・中国 など） */
export const regionOf = (text = '') => FAME.regions.find((r) => String(text).includes(r)) || String(text).split(/[・（(]/)[0] || '';
/** 推理する側が、その英霊の伝承をよく知っているか（出身地と英霊の地域が同じ） */
export function knowsLegend(obs, tgt) {
  if (obs.master.sheet?.perks?.学識) return true; // パーク「学識」：伝承に詳しい（マスク）
  const mr = regionOf(obs.master.birthplace); const sr = regionOf(tgt.servant.origin || (tgt.servant.originTags || []).join('・'));
  return !!mr && !!sr && mr === sr;
}
/** 情報遮断の宝具：1度目の遭遇まで「全情報遮断」、2度目「ステータス隠匿」、3度目「姿の認識阻害」、4度目以降は効かない。宝具・名乗りは別 */
export const CONCEAL = [0.15, 0.15, 0.4, 0.7];
function concealMul(state, obs, tgt, type) {
  // 英霊の変装：平時を知らない相手（まだ戦っていない相手）には、戦うまで正体を見抜かれにくい
  const dsg = Math.max(0, ...(tgt.servant.skills || []).filter((k) => /^変装/.test(k.name)).map((k) => k.value || 0));
  const fought = (state.intel?.[obs.id]?.[tgt.id]?.counts?.battle || 0) > 0;
  const dsgMul = dsg && !fought && !['battle', 'np', 'declare'].includes(type) ? Math.max(0.4, 1 - dsg * 0.08) : 1;
  const r0 = concealMulCore(state, obs, tgt, type);
  return dsgMul === 1 ? r0 : { m: Math.round(r0.m * dsgMul * 100) / 100, note: [r0.note, `変装${dsgMul}`].filter(Boolean).join('×') };
}
function concealMulCore(state, obs, tgt, type) {
  if (/はい|する|true|yes/i.test(String([].concat(tgt.servant.npEffect?.森の隠形 || [])[0] || '')) && state.map?.byId?.[tgt.location]?.tags?.includes('森') && !['np', 'declare'].includes(type)) return { m: 0.3, note: '森の隠形0.3' }; // 森の中では捕捉できない
  if (!/はい|する|true|yes/i.test(String([].concat(tgt.servant.npEffect?.情報遮断 || [])[0] || '')) || type === 'np' || type === 'declare') return { m: 1, note: '' };
  const n = state.conceal?.[obs.id]?.[tgt.id] || 0;
  if (n >= CONCEAL.length) return { m: 1, note: '' };
  return { m: CONCEAL[n], note: `情報遮断（${['全情報遮断', '全情報遮断', 'ステータス隠匿', '姿の認識阻害'][n]}）${CONCEAL[n]}` };
}
/** 知名度・知識・変装・推測による推理の倍率 */
function visualMul(state, obs, tgt, type, rec) {
  let m = 1; const notes = [];
  if (FAME.visualTypes.includes(type)) {
    const disguised = (tgt.disguise ?? -1) >= state.phaseIndex;
    const fm = disguised ? FAME.disguiseMul : FAME.tiers[fameOf(tgt.servant)].intel;
    if (fm !== 1) { m *= fm; notes.push(disguised ? `変装×${fm}` : `知名度${fameOf(tgt.servant)}×${fm}`); }
    if (knowsLegend(obs, tgt)) { m *= FAME.knowMul; notes.push(`伝承を知る×${FAME.knowMul}`); }
  }
  if (['sense', 'trace'].includes(type) && (obs.servant.class === 'アサシン' || obs.servant.skills?.some((k) => k.name.includes('気配遮断')))) { m *= 1.4; notes.push('アサシンの偵察×1.4'); }
  if (rec.guess && rec.guess === tgt.servant.name) { m *= FAME.guessRightMul; notes.push(`推測的中×${FAME.guessRightMul}`); }
  return { m: r2(m), notes };
}

/** 観測者から見た段階（自分のサーヴァントは常に3） */
export function stageOf(state, obsId, tgtId) {
  if (obsId === tgtId) return 3;
  return state.intel?.[obsId]?.[tgtId]?.stage ?? 0;
}

/**
 * 看破による戦闘補正。atk が def を看破していれば攻撃が通りやすく、
 * def が atk を看破していれば宝具・攻撃を読んで被害を抑える。
 */
export function revealMods(state, atk, def, isNP) {
  const notes = []; let mul = 1;
  const kAtk = state.intel[atk.id]?.[def.id];
  const kDef = state.intel[def.id]?.[atk.id];
  if (kAtk?.revealed) {
    const rb = def.servant.deduction.revealBonus;
    mul *= 1 + rb.counter / 100; notes.push(`弱点を突く+${rb.counter}%`);
    const mine = [...atk.servant.originTags, ...atk.servant.traits];
    const hit = def.servant.deduction.weakTags.filter((t) => mine.includes(t));
    if (hit.length) { mul *= 1 + rb.weakTag / 100; notes.push(`弱点タグ(${hit.join('・')})+${rb.weakTag}%`); }
  }
  if (kDef?.revealed) {
    const rb = atk.servant.deduction.revealBonus;
    const g = isNP ? rb.npGuard : 5;
    mul *= 1 - g / 100; notes.push(`${isNP ? '宝具を読まれた' : '太刀筋を読まれた'}−${g}%`);
  }
  return { mul: r2(mul), notes };
}

/** 同じクラスが並んでも区別できる呼び方。stage≥3 真名／≥1「呼び名のクラス」／0「クラス（未判明・甲）」 */
export function labelFor(state, viewerId, t, stage = state.intel[viewerId]?.[t.id]?.stage ?? 0) {
  const s = t.servant;
  if (s.class === '未契約') return 'サーヴァント不在';
  if (stage >= 3) return `${s.name}（${s.class}）`;
  if (stage >= 1) return `${String(s.deduction?.epithet || s.deduction?.alias || '謎').replace(/の?(セイバー|ランサー|アーチャー|ライダー|キャスター|アサシン|バーサーカー|ルーラー|アヴェンジャー|シールダー|ムーンキャンサー|アルターエゴ|フォーリナー|プリテンダー)$/, '') || '謎'}の${s.class}`; // 古いセーブの「〇〇のバーサーカー」も二重にしない
  const same = state.factions.filter((o) => o.id !== viewerId && o.servant.class === s.class);
  return same.length > 1 ? `${s.class}（未判明・${'甲乙丙丁戊己'[same.indexOf(t)] || '他'}）` : `${s.class}（未判明）`;
}
