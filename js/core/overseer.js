// =============================================================
// overseer.js — 監督役（聖杯戦争の運営を担うNPC）
//
//  表の仕事：脱落の通達、神秘の秘匿の警告、討伐令（倒した陣営に令呪の報酬）、脱落マスターの保護
//  裏の顔（pattern）：
//    中立      … 公正。騒ぎを起こした陣営にだけ警告・討伐令を出す
//    裏マスター … 主を失ったはぐれサーヴァントと密かに契約し、隠れた陣営として潜伏。終盤に正体を現す
//    聖杯狙い  … 都合のいい陣営を討伐令の標的にし、情報を横流しし、保護したマスターの令呪を回収する。
//                はぐれと契約できれば、裏マスターと同じく参戦する
//  主人公は不審な兆候を見るたびに「疑念」が溜まり、一定を超えると重大な決断（告発・取引）が起きる。
//  DOMには触れない。ログは engine から渡される api 経由で出す。
// =============================================================
import * as RL from './ruler.js';
import { OVERSEER, LEYLINE, PPD } from '../data/rules.js';
import { OVERSEER_TALK, OVERSEER_STANCE_TALK } from '../data/talk.js';
import { OVERSEER_GEN as G } from '../data/overseer.js';
import { OVERSEER_FIRST } from '../data/motive.js';
import { RNG } from './rng.js';
import { normalizeMaster } from './parser.js';
import { computeMaster } from './calc.js';
import { threatOf } from './diplomacy.js';
export const OVERSEER_HOOKS = { news: null };

const r2 = (n) => Math.round(n * 100) / 100;
const wpick = (rng, pairs) => rng.weighted(pairs, (x) => x[x.length - 1]);

/**
 * 監督役をシードから作る（P3-3）。名前・肩書き・所属・年齢・スタンス・練度・話し方。
 * 裏の顔（pattern）は '自動' のまま（createOverseer でスタンスに合わせて引く）。
 */
/** ランダムの監督役の一人称（6割は「私」。OVERSEER_DRAFT 3-4） */
function firstOf(rng, stance, gender) {
  const alt = OVERSEER_FIRST.alt[stance]?.[gender] || [];
  return !alt.length || rng.chance(OVERSEER_FIRST.base) ? '私' : rng.pick(alt);
}
export function randomOverseer(seed) {
  const rng = new RNG(`overseer-gen::${seed}`);
  const gender = rng.chance(G.femaleChance) ? '女' : '男';
  const stance = wpick(rng, Object.entries(G.stances).map(([k, v]) => [k, v.weight]))[0];
  const S = G.stances[stance];
  const [affiliation, affilTags] = wpick(rng, G.affiliations);
  const prof = Object.fromEntries(['magic', 'scheme', 'ambush', 'terrain', 'body', 'observe'].map((k) => [k, r2(Math.min(5.5, rng.range(...G.prof) + (S.prof[k] || 0)))]));
  const [cq, q] = wpick(rng, G.circuits); const [cv, v] = wpick(rng, G.circuits);
  return {
    kind: 'overseer', id: 'overseer_rand', generated: true,
    name: rng.pick(G.names[gender]), gender, title: wpick(rng, G.titles[gender])[0], age: rng.int(...G.age),
    pattern: '自動', stance, affiliation, affilTags: [...affilTags], personality: S.personality, alignment: rng.pick(G.alignments),
    prof, circuits: { quality: q, quantity: v, qualityRank: cq, quantityRank: cv }, tone: { ...S.tone, endings: [...S.tone.endings], firstPerson: firstOf(rng, stance, gender) },
  };
}

/** スタンスの数値（無ければ厳格） */
export const stanceOf = (o) => OVERSEER.stances[o?.stance] || OVERSEER.stances.厳格;
/** スタンスに合った台詞（無ければ共通のもの） */
export const overseerTalk = (o, key) => OVERSEER_STANCE_TALK[o?.stance]?.[key] || OVERSEER_TALK[key];

/**
 * 監督役を用意する（データが無ければシードから作る）
 * opt.homes：陣営の拠点の区画（教会の代わりの場所に選ばない）
 * opt.hierophant：大アルカナ「5 教皇」→ 裏の顔は必ず裏マスターか聖杯狙い（監督役が裏でマスターになる）
 */
export function createOverseer(data, rng, map, opt = {}) {
  const o = data ? { ...data } : randomOverseer(rng.seed);
  if (!o.stance || !G.stances[o.stance]) o.stance = G.stanceByPersonality[o.personality] || '厳格';
  if (!o.title) o.title = o.gender === '女' ? 'シスター' : '神父';
  const weights = Object.entries(stanceOf(o).patternWeights || OVERSEER.patternWeights);
  const fixed = o.pattern && o.pattern !== '自動' && OVERSEER.patternWeights[o.pattern] !== undefined;
  let pattern = fixed ? o.pattern : rng.weighted(weights, ([, w]) => w)[0];
  if (opt.hierophant && pattern === '中立') pattern = rng.weighted(weights.filter(([k]) => k !== '中立'), ([, w]) => w)[0];
  // 暗躍するか（裏の顔とは別の判定）：裏の顔を持っていても、今回は様子を見るだけのことがある。5 教皇・設定で裏の顔を決めた時は必ず動く
  const active = pattern !== '中立' && (opt.hierophant || fixed || rng.chance(stanceOf(o).activeChance ?? OVERSEER.activeChance));
  const homes = new Set(opt.homes || []); const free = map.areas.filter((a) => !homes.has(a.id)).length ? map.areas.filter((a) => !homes.has(a.id)) : map.areas; // 誰かの拠点は避ける
  // 教会（監督役の居場所）：区画タイプ「教会」→ 設定の church → 高所の市街地 → 中央に近い区画
  const church = map.areas.find((a) => a.type === '教会') || map.areas.find((a) => a.locId === 'church' || (o.homeId && a.locId === o.homeId))
    || free.find((a) => a.tags.includes('市街地') && a.tags.includes('高所'))
    || free.slice().sort((a, b) => Math.hypot(a.x - 0.5, a.y - 0.5) - Math.hypot(b.x - 0.5, b.y - 0.5))[0];
  return {
    ...o, pattern, active, churchId: church.id, hierophant: !!opt.hierophant,
    warnings: {}, bounty: null, bountyCount: 0, deposit: OVERSEER.depositSeals ?? 5, suspicion: {}, seals: 0, favored: null, hiddenFid: null, revealed: false,
    lastManip: -99, strayWatch: {}, harvested: {}, announced: {}, accused: false, dealt: false,
  };
}

/** 監督役を「マスター」として扱うためのデータ（裏で契約した時に使う） */
function overseerAsMaster(o) {
  const m = normalizeMaster({ ID: `overseer_${o.id || 'npc'}`, 名前: o.name, 性格: o.personality, 属性: o.alignment, 思考: '打算的' });
  Object.assign(m, {
    age: o.age, affiliation: `監督役（${o.affiliation}）`, affilTags: o.affilTags || ['聖堂教会'], origin: '監督役',
    prof: { ...o.prof }, profBase: { ...o.prof }, circuits: { ...o.circuits }, tone: { ...m.tone, ...o.tone }, seals: 3,
  });
  return m;
}

const vis = (state) => state.factions.filter((f) => f.alive && !f.hidden);
/** 疑念を足し、根拠を記録する（情報タブの「疑念の根拠」。OVERSEER_DRAFT 2-1） */
export function suspect(state, fid, key, note = '') {
  const o = state.overseer; const sf = state.factions.find((x) => x.id === fid); const xm = sf?.alive && (sf.servant?.trueClass || sf.servant?.class) === 'フォーリナー' ? 1.5 : 1; // フォーリナー：異質（監督役に疑われやすい。ARCANA_DRAFT 6-7）
  o.suspicion[fid] = (o.suspicion[fid] || 0) + (OVERSEER.suspicion[key] ?? 1) * xm;
  if (fid === state.playerId) { (o.signs ||= []).push({ at: state.phaseIndex, key, note }); if (o.signs.length > 12) o.signs.shift(); }
}
/** 告発で暗躍が止まった（ルーラーに暴かれた時と同じ） */
/** 今回、裏で動いている監督役か（裏の顔があり、暗躍の判定に当たった。古いセーブは動いていたものとする） */
export const actsDark = (o) => !!o && o.pattern !== '中立' && o.active !== false;
export const darkActive = (o) => actsDark(o) && !o.exposedByRuler && !o.exposedByAccuse && !o.withdrawn; // withdrawn＝共犯の主人公が寄り添い、手を引いた（段階④）
/** 表向き公正にふるまう監督役（公正な監督役と、裏の顔を持ちながら今回は動かない監督役） */
const playsFair = (o) => !actsDark(o);

/**
 * 監督役のフェイズ処理（戦闘・消滅判定の後に呼ぶ）
 */
export function overseerPhase(state, api) {
  const o = state.overseer; if (!o || o.dead) return; // 暗殺された監督役は何もしない
  const { rng, map } = state;
  const church = map.byId[o.churchId];
  const ov = (more = {}) => ({ O: o.name, O1st: o.tone?.firstPerson || '私', T: o.title || '', loc: church.name, ...more });
  const S = stanceOf(o);
  const P = state.playerId;
  const dark = darkActive(o); // ルーラーに不正を暴かれた・告発された監督役は、もう暗躍できない

  // 0) 監督役の人柄の噂（2日目に一度だけ。主人公に）
  if (!o.rumored && state.turn >= 2 && OVERSEER_STANCE_TALK[o.stance]?.rumor) {
    o.rumored = true; (state.chatClues ||= {})[`clueStance${o.stance}`] = state.turn; // 相談のヒント（chat.js）
    if (state.factions.find((f) => f.id === P)?.masterAlive) api.emit(state, overseerTalk(o, 'rumor'), {}, ov(), 'narr', `監督役の人柄：${o.stance}（${G.stances[o.stance]?.label || ''}）`, { factions: [P] });
  }

  // 1) 脱落の通達（全陣営に公開。クラスだけが伝わる）
  for (const f of state.factions) {
    if (f.alive || f.merged || o.announced[f.id] || f.servant.class === '未契約' || f.hidden) continue;
    if (f.masterAlive && !f.retired && f.sHp > 0) continue;
    o.announced[f.id] = true;
    api.emit(state, OVERSEER_TALK.eliminated, {}, ov({ A: `${f.servant.class}のサーヴァント`, Am: f.master.name }), 'overseer', '監督役通達（公開）', {});
    OVERSEER_HOOKS.news?.(state, f, api); // 語り部 段階5：知らせを受け止める（engine.js が入れる）
  }

  // 2) 討伐令の決着・期限
  if (o.bounty) {
    const t = state.factions.find((f) => f.id === o.bounty.target);
    if (!t.alive) {
      const k = state.factions.find((f) => f.id === t.killedBy);
      const reward = o.bounty.byRuler ? RL.RULER.reward : Math.min(OVERSEER.bountyReward + (o.bounty.extra || 0), o.deposit ?? OVERSEER.bountyReward + (o.bounty.extra || 0)); // ルーラーの討伐令は、預託令呪に関係なく
      if (k && k.alive && k.masterAlive && !k.hidden && reward > 0) {
        RL.giveSeals(state, k, reward); if (!o.bounty.byRuler) o.deposit = (o.deposit ?? reward) - reward;
        api.emit(state, OVERSEER_TALK.bountyReward, {}, ov({ Am: k.master.name }), 'overseer', `討伐の報酬：預託令呪から令呪+${reward}（${k.master.name}）／ 預託令呪 残り${o.deposit}画`, { factions: [k.id] });
      }
      o.bounty = null; o.bountyEnded = state.phaseIndex;
    } else if (state.phaseIndex > o.bounty.until) {
      api.emit(state, OVERSEER_TALK.bountyExpire, {}, ov({ A: `${t.servant.class}陣営` }), 'overseer', '討伐令の取り下げ', {});
      o.bounty = null; o.bountyEnded = state.phaseIndex;
    }
  }

  // 3) 神秘の秘匿：騒ぎの大きかった戦いの当事者に警告（中立は警告が重なった陣営に討伐令）
  for (const a of map.areas) {
    if (!a.lastFight || a.lastFight.at !== state.phaseIndex || (a.disturbance || 0) < OVERSEER.warnDisturbance + S.warnAdd) continue;
    for (const id of a.lastFight.ids) {
      const f = state.factions.find((x) => x.id === id);
      if (!f.alive || !f.masterAlive || f.hidden) continue;
      RL.addViolation(state, f, '漏洩', api); // ルーラーの裁定：神秘の漏洩（監督役の警告とは別に記録）
      if (S.warnSkip && rng.chance(S.warnSkip)) continue; // 傍観の監督役は、いちいち警告しない
      if ((o.rel?.[id] || 0) >= 20 && S.lookAway > 0 && rng.chance(S.lookAway)) continue; // 関係の良い陣営には目をつぶる（厳格な監督役は、つぶらない）
      o.warnings[id] = (o.warnings[id] || 0) + 1;
      api.emit(state, overseerTalk(o, 'warning'), {}, ov({ Am: f.master.name, loc: a.name }), 'overseer', `警告${o.warnings[id]}回目（騒乱度${a.disturbance}・監督役：${o.stance}）`, { factions: [id] });
    }
  }
  if (!o.bounty && playsFair(o) && !RL.rulerActive(state)) { // ルーラーがいる回は、裁定はルーラーの仕事
    const worst = vis(state).filter((f) => (o.warnings[f.id] || 0) > (S.bountyAfter ?? OVERSEER.bountyAfterWarnings)).sort((x, y) => o.warnings[y.id] - o.warnings[x.id])[0];
    if (worst && vis(state).length > 2) issueBounty(state, api, worst, false);
  }

  // 4) 暗躍：都合のいい討伐令・情報の横流し
  if (dark && state.phaseIndex - o.lastManip >= Math.round(OVERSEER.manipulateEvery * S.manipMul) && vis(state).length > 2) {
    o.lastManip = state.phaseIndex;
    const hidden = state.factions.find((f) => f.id === o.hiddenFid);
    if (!o.favored || !state.factions.find((f) => f.id === o.favored)?.alive) {
      const cands = vis(state).filter((f) => f.masterAlive && f.id !== P);
      o.favored = rng.pick(cands)?.id || null;
    }
    // 自分の陣営（または贔屓）にとって邪魔な、一番強い陣営を討伐令の標的に
    if (!o.bounty) {
      const spare = o.deal?.paid && o.tie === '取引' ? P : null; // 仕事を果たした共犯の主人公は、不審な討伐令の標的にしない（段階④）
      const target = vis(state).filter((f) => f.id !== o.favored && f.id !== spare).sort((x, y) => threatOf(state, y) - threatOf(state, x))[0];
      if (target) issueBounty(state, api, target, !(o.warnings[target.id] > 0));
    }
    const fav = hidden?.alive ? hidden : state.factions.find((f) => f.id === o.favored);
    if (fav && fav.masterAlive) {
      api.emit(state, OVERSEER_TALK.leak, {}, ov({ Am: fav.master.name }), 'overseer', '情報の横流し', { factions: [fav.id] });
      for (const t of rng.shuffle(vis(state).filter((x) => x !== fav)).slice(0, 2)) api.intelEvent(state, fav, t, 'exchange', { amount: r2(OVERSEER.leakAmount * S.leakMul) });
      const me = state.factions.find((f) => f.id === P);
      if (me?.masterAlive && fav.id !== P && rng.chance(0.35)) {
        suspect(state, P, 'leakSeen', fav.master.name);
        api.emit(state, OVERSEER_TALK.leakSign, {}, ov({ Am: me.master.name }), 'overseer', `監督役への疑念+${OVERSEER.suspicion.leakSeen}`, { factions: [P] });
      }
    }
  }

  // 5) 脱落したマスター（死亡・教会の保護・降りた）の残りの令呪は、大聖杯が回収して監督役に刻む（預託令呪。2026-12-12 作者）
  //    英霊を失っても生きて再契約を探すマスターは、令呪を持ったまま。聖杯狙いの監督役は、通達せずに自分のものにする
  for (const f of state.factions) {
    if (o.harvested[f.id] || !(f.seals > 0) || f.id === o.hiddenFid) continue;
    if (!(f.retired || (!f.masterAlive && f.master && !String(f.master.id || '').startsWith('nomaster_')))) continue;
    const n = f.seals; o.harvested[f.id] = true; f.seals = 0;
    if (o.pattern === '聖杯狙い' && dark) {
      o.seals += n;
      api.log(state, 'overseer', `（監督役は、${f.retired ? '保護した' : '脱落した'}マスター${f.master.name}の令呪を密かに回収した）`, `回収した令呪 計${o.seals}画（預託令呪には入れない）`, { factions: ['__overseer__'] });
      const me = state.factions.find((x) => x.id === P);
      if (f.retired && me?.masterAlive && f.id !== P) {
        suspect(state, P, 'sealHarvest', f.master.name);
        api.emit(state, OVERSEER_TALK.sealHarvestSign, {}, ov(), 'overseer', `監督役への疑念+${OVERSEER.suspicion.sealHarvest}`, { factions: [P] });
      }
    } else {
      o.deposit = (o.deposit ?? 0) + n;
      api.log(state, 'overseer', OVERSEER_TALK.sealCustody.replace('{O}', o.name).replace('{Am}', f.master.name).replace('{n}', n), `預託令呪+${n}（残り${o.deposit}画）`, {});
    }
  }

  // 6) 裏で契約：主を失ったはぐれサーヴァントを、監督役が密かに拾う
  if (dark && !o.hiddenFid) {
    for (const f of state.factions) {
      // 主人公の陣営の英霊は拾わない（拾うと主人公の陣営そのものが監督役のものになり、結末が監督役の勝利として記録されてしまう）
      if (!(f.alive && !f.masterAlive && !f.hidden) || f.id === state.playerId) { delete o.strayWatch[f.id]; continue; }
      o.strayWatch[f.id] ??= state.phaseIndex;
      if (state.phaseIndex - o.strayWatch[f.id] < (o.hierophant ? OVERSEER.hierophantDelay : OVERSEER.secretContractDelay)) continue; // 5 教皇：すぐに拾う
      secretContract(state, api, f);
      break;
    }
  }
  // 隠れた陣営がいる夜、教会の近くにいれば気配に気づくことがある
  const me = state.factions.find((x) => x.id === P);
  // 公正な監督役でも、夜の教会の気配は、紛らわしく見えることがある（OVERSEER_DRAFT 2-1）
  if (!o.hiddenFid && playsFair(o) && me?.masterAlive && state.phase === 'night') { // 教会そのものの魔術・保護したマスターの気配
    const d = (api.path(state.map, me.location, o.churchId) || []).length - 1;
    if (d >= 0 && d <= 1 && rng.chance(OVERSEER.falseSign.churchNight)) {
      suspect(state, P, 'nearChurchNight');
      api.emit(state, OVERSEER_TALK.churchNightSign, {}, ov(), 'overseer', `監督役への疑念+${OVERSEER.suspicion.nearChurchNight}`, { factions: [P] });
    }
  }
  if (o.hiddenFid && !o.revealed && me?.masterAlive && state.phase === 'night') {
    const d = (api.path(state.map, me.location, o.churchId) || []).length - 1;
    if (d >= 0 && d <= 1 && rng.chance(0.5)) {
      suspect(state, P, 'nearChurchNight');
      api.emit(state, OVERSEER_TALK.churchNightSign, {}, ov(), 'overseer', `監督役への疑念+${OVERSEER.suspicion.nearChurchNight}`, { factions: [P] });
    }
  }

  // 7) 正体を現す：表の陣営が少なくなったら、隠れていた監督役の陣営が参戦
  revealIfEndgame(state, api);
}

export function revealIfEndgame(state, api) {
  const o = state.overseer;
  const h = o && state.factions.find((f) => f.id === o.hiddenFid);
  if (!h || !h.alive || !h.hidden) return false;
  if (vis(state).length > OVERSEER.revealWhenAlive && !o.forceReveal) return false;
  h.hidden = false; o.revealed = true;
  h.tags = h.tags.filter((t) => t !== '潜伏中').concat('監督役の陣営');
  api.emit(state, OVERSEER_TALK.reveal, {}, { O: o.name, O1st: o.tone?.firstPerson || '私', loc: state.map.byId[o.churchId].name }, 'overseer', `監督役の正体：${o.pattern}（陣営${h.id}・英霊${h.servant.class}）`, {});
  return true;
}

/** 監督役が、間を置かずに討伐令を出す（共犯の頼み・最後の密書・報復。段階④）。出ている討伐令は置き換える */
export function forceBounty(state, api, target, unfair, note = '') {
  const o = state.overseer; if (!o || !target?.alive) return false;
  o.bountyCount = (o.bountyCount || 0) + 1;
  o.bounty = { target: target.id, until: state.phaseIndex + OVERSEER.bountyTurns * PPD, unfair };
  api.emit(state, overseerTalk(o, 'bounty'), {}, { O: o.name, T: o.title || '', A: `${target.servant.class}`, Am: target.master.name }, 'overseer', note || `討伐令（${unfair ? '不審な標的' : '秘匿違反'}）`, {});
  const me = state.factions.find((f) => f.id === state.playerId);
  if (me?.alive && me.masterAlive && target.id !== me.id) api.queueDecision(state, { kind: 'bountyJoin', target: target.id });
  return true;
}

/** 討伐令の上限（スタンスで増減） */
export const bountyMaxOf = (o) => Math.max(1, (OVERSEER.bountyMax ?? 3) + (stanceOf(o).bountyMaxAdd || 0));

function issueBounty(state, api, target, unfair) {
  const o = state.overseer;
  const S = stanceOf(o);
  if (state.phaseIndex - (o.bountyEnded ?? -99) < Math.round(OVERSEER.bountyCooldown * S.cooldownMul)) return; // 討伐令を乱発しない
  if ((o.bountyCount || 0) >= bountyMaxOf(o)) return; // 1回の聖杯戦争での上限（ふだん3回。スタンスで増減）
  o.bountyCount = (o.bountyCount || 0) + 1;
  o.bounty = { target: target.id, until: state.phaseIndex + OVERSEER.bountyTurns * PPD, unfair };
  api.emit(state, overseerTalk(o, 'bounty'), {}, { O: o.name, T: o.title || '', A: `${target.servant.class}`, Am: target.master.name }, 'overseer', `討伐令（${unfair ? '不審な標的' : '秘匿違反'}）`, {});
  const me = state.factions.find((f) => f.id === state.playerId);
  // 公正な討伐令でも、主人公がその陣営の騒ぎを見ていなければ、不審に見えることがある（OVERSEER_DRAFT 2-1）
  const looksUnfair = unfair || (playsFair(o) && me?.masterAlive && target.id !== me.id && !sawFight(state, me, target) && state.rng.chance(OVERSEER.falseSign.bounty));
  if (looksUnfair && me?.masterAlive && target.id !== me.id) {
    suspect(state, me.id, 'unfairBounty', target.servant.class);
    api.emit(state, OVERSEER_TALK.unfairSign, {}, { O: o.name, A: target.servant.class, Am: me.master.name }, 'overseer', `監督役への疑念+${OVERSEER.suspicion.unfairBounty}`, { factions: [me.id] });
  }
  if (me?.alive && me.masterAlive && target.id !== me.id) api.queueDecision(state, { kind: 'bountyJoin', target: target.id });
}

/** 主人公は、その陣営の騒ぎの場に居合わせたか */
function sawFight(state, me, t) {
  const a = state.map.areas.filter((x) => x.lastFight?.ids?.includes(t.id)).sort((x, y) => y.lastFight.at - x.lastFight.at)[0];
  return !!a && (a.lastFight.ids.includes(me.id) || a.id === me.location);
}
function secretContract(state, api, f) {
  const o = state.overseer;
  const m = overseerAsMaster(o);
  const mc = computeMaster(m);
  Object.assign(f, {
    master: m, mc, masterAlive: true, mHp: mc.maxHp, mMaxHp: mc.maxHp, mana: mc.manaMax, manaMax: mc.manaMax,
    seals: 3, hidden: true, location: o.churchId, summon: '再契約', selfKnown: true, // 令呪は自分の3画だけ。預託令呪は魔力としてだけ使う（OVERSEER_DRAFT 6-7a・作者 12-13）
    tags: f.tags.filter((t) => !['はぐれ', 'マスター喪失', '枯渇'].includes(t)).concat('潜伏中'),
  });
  o.hiddenFid = f.id;
  api.emit(state, OVERSEER_TALK.secretContract, {}, { O: o.name, O1st: o.tone?.firstPerson || '私' }, 'overseer', `裏の契約：監督役×${f.servant.name}（隠れた陣営 ${f.id}）`, { factions: ['__overseer__'] });
}

/** 大アルカナ「5 教皇」：監督役が初めから、隠れた陣営のマスター（engine.js createGame。ログは出さない） */
export function hierophantContract(state, f) {
  const o = state.overseer; if (!o) return;
  const m = overseerAsMaster(o); const mc = computeMaster(m);
  Object.assign(f, { master: m, mc, masterAlive: true, mHp: mc.maxHp, mMaxHp: mc.maxHp, mana: mc.manaMax, manaMax: mc.manaMax, seals: 3, hidden: true, location: o.churchId, home: o.churchId, visited: [o.churchId], selfKnown: true });
  delete f.ovReserve;
  o.hiddenFid = f.id;
}

/** 討伐令の標的（AIが追う） */
export function bountyTarget(state) {
  const b = state.overseer?.bounty;
  return b ? state.factions.find((f) => f.id === b.target && f.alive) : null;
}
export { LEYLINE };
