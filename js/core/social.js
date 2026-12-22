// =============================================================
// social.js — 日常会話（幕間）・主従の関係イベント・陣営間の交流
// ログの出力は engine.js から渡される api（emit/log/say/intelEvent など）経由で行う。
// DOMには触れない。
// =============================================================
import { seeArt } from './arts.js';
import { personaDaily, personaLead } from './reminisce.js';
import { TALK_SCENE, TALK_TOPICS, BOND_GROUP, BOND_EVENTS, FACTION_TALK, SERVANT_PARLEY, PREF_TALK, AFFIL_MEET, DIPLO } from '../data/talk.js';
import { BOND, FACTION_REL, POLICIES, PREF, PACT, TURN } from '../data/rules.js';
import * as EG from './endgame.js';
import * as WM from './warmth.js';
import { inferToneTags, pickTemplate, render, resolveRelation, secondOf, wishSpeech, isBerserkServant, freshLine } from './dialogue.js';
import {
  bondTier, changeBond, wishCompat, servantTaste, isProud, factionTier, frelGet, frelAdd, pairKey,
  pactOf, createPact, affilCompat, hatePolicies, BOND_HOOKS,
} from './bond.js';
import { companionActive } from './intel.js';
import * as BR from './bridge.js'; // 交流の場面のカード（語り部 段取り4）
import { saidLately } from './scenes.js';
import * as TS from './talkStage.js'; // 話し合いの段階（12-22）
import * as PER from './persona.js'; // 人物のにじみ 段階B
import { partnerKey } from './partner.js';
import * as MY from './mystic.js';
import { pollutionBondMul, grumpyBondMul, sakeDrunk } from './skillFx.js';
import { bondCapOf } from './act.js'; // 物語の背骨（S1）：「絆」の段階は試練の幕から

// ---------- 主従の絆の変化 ----------
/** 絆を変化させてログを出す（段階が変われば進展／破綻イベント） */
/** 時間帯の終わり：主人公の絆の上下を、理由つきで1行にまとめて見せる */
export function flushBond(state, api) {
  const acc = state._bondAcc; state._bondAcc = null;
  const me = state.factions.find((f) => f.id === state.playerId);
  if (!acc || !me?.alive || !acc.items.length) return;
  const sum = {}; for (const [r, d] of acc.items) sum[r] = Math.round(((sum[r] || 0) + d) * 10) / 10;
  const parts = Object.entries(sum).filter(([, d]) => d).map(([r, d]) => `${r} ${d > 0 ? '+' : ''}${d}`);
  if (!parts.length || Math.round(acc.before) === Math.round(acc.after) && parts.length === 0) return;
  const up = acc.after >= acc.before;
  api.log(state, 'bondsum', `主従の絆 ${Math.round(acc.before)}→${Math.round(acc.after)}（${parts.join('／')}）`, '絆の上下とその理由', { factions: [me.id], up });
}

export function bondChange(state, f, delta, reason, api) {
  if (!delta || !f.masterAlive || !f.alive) return null;
  if (delta > 0) { const bm = MY.bondMul(f.master); if (bm !== 1) delta = Math.max(1, Math.round(delta * bm)); }
  if (delta > 0 && f.turn?.bondMul && f.turn.bondMul !== 1) delta = Math.max(1, Math.round(delta * f.turn.bondMul)); // 転機の効果「絆の伸び×N」（管仲：王者） // 降霊術・献身の起源・呪いの体質など
  if (delta > 0) { const pm = pollutionBondMul(f) * grumpyBondMul(f); if (pm !== 1) delta = Math.max(1, Math.round(delta * pm)); } // 酒豪：精神汚染・酒切れ（153節）
  const cap = bondCapOf(state, f); // 試練の幕に入るまでは「信頼」の上限（S1_DRAFT 第7節）
  if (cap !== null && delta > 0) { const room = Math.max(0, cap - f.bond); if (room <= 0) { state.act.capped = (state.act.capped || 0) + delta; return null; } if (delta > room) { state.act.capped = (state.act.capped || 0) + delta - room; delta = room; } }
  const res = changeBond(f, delta);
  if (f.id === state.playerId && res.delta) { const acc = (state._bondAcc ||= { before: res.before, items: [] }); acc.items.push([reason, res.delta]); acc.after = res.after; }
  api.log(state, 'system', `主従の絆：${f.master.name}×${api.S(f)} ${res.before}→${res.after}（${res.delta > 0 ? '+' : ''}${res.delta} ${reason}）`, `段階 ${res.tierBefore}→${res.tierAfter}`, { factions: [f.id] });
  if (res.tierAfter !== res.tierBefore) {
    const order = BOND.tiers.map((t) => t.key);
    const up = order.indexOf(res.tierAfter) > order.indexOf(res.tierBefore);
    const list = (up ? BOND_EVENTS.up : BOND_EVENTS.down)[res.tierAfter];
    if (list) api.emit(state, list, {}, api.varsOf(state, f, null, state.map.byId[f.location]), 'bond', `絆の段階：${res.tierBefore}→${res.tierAfter}`, { factions: [f.id], up });
    if (up) WM.bondMilestone(state, f, res.tierAfter, api); // 信頼・絆に上がった時の振り返り
  }
  return res;
}

/** 方針の好き嫌いと不服従（方針決定の直後に呼ぶ） */
export function policyTaste(state, f, api) {
  if (!f.masterAlive || !f.alive) return;
  const { rng } = state;
  const tier = bondTier(f.bond);
  const taste = servantTaste(f.servant);
  const tone = inferToneTags(f.servant);
  // 不服従：絆が低いと、サーヴァントが勝手に好みの方針へ
  const disobey = state.phaseIndex < (f.obeyUntil ?? -1) ? 0 : Math.min(0.9, BOND.effect[tier].disobey + (BOND_HOOKS.disobeyAdd?.(f) || 0)); // 令呪で従わせた間は不服従なし。願いの溝で増える（wish.js）
  if (disobey > 0 && rng.chance(disobey) && taste.like.length && !taste.like.includes(f.policy)) {
    const prev = f.policy;
    f.policy = rng.pick(taste.like.filter((p) => POLICIES[p]));
    f.policySource = '不服従';
    api.emit(state, BOND_EVENTS.disobey, {}, api.varsOf(state, f, null, state.map.byId[f.location]), 'bond', `不服従 ${prev}→${f.policy}（絆:${tier} 確率${disobey}）`, { factions: [f.id] });
    return;
  }
  // 同じ方針への好き嫌いは1日1回まで（毎時間帯くり返し上下しない）
  f._tasteDay ||= {};
  if (f._tasteDay[f.policy] === state.turn) return;
  f._tasteDay[f.policy] = state.turn;
  const auto = String(f.policySource || '').startsWith('AI'); // 方針「自動」で選ばれた方針は、主の落ち度は小さい
  if (taste.like.includes(f.policy)) {
    f.respect = (f.respect || 0) + 1; // 英霊の主への評価（師事の受け入れに使う）
    bondChange(state, f, BOND.policyLike, `方針「${f.policy}」が気に入った`, api);
    if (rng.chance(0.3)) { if (f.id === state.playerId && !saidLately(state, `policy:${f.policy}`)) api.log(state, 'narr', `${api.S(f)}は、方針「${f.policy}」が気に入っているようだ。`, '', { factions: [f.id] }); api.sayList(state, f, BOND_EVENTS.like, { tone }); }
  } else if (taste.dislike.includes(f.policy)) {
    f.respect = (f.respect || 0) - 1; f._dislikedPolicy = state.turn; // 単独行動の理由にもなる
    bondChange(state, f, auto ? Math.round(BOND.policyDislike / 2) || -1 : BOND.policyDislike, `方針「${f.policy}」が気に入らない${auto ? '（自動の方針）' : ''}`, api);
    const hate = hatePolicies(f.servant)[f.policy];
    if (hate && f.know.hate.includes(hate)) bondChange(state, f, PREF.knownDislikePolicy, `「${hate}」が嫌いと知っていながら`, api);
    if (rng.chance(0.5)) { if (f.id === state.playerId) api.log(state, 'narr', `${api.S(f)}は、方針「${f.policy}」が気に入らないらしい。${auto ? '（方針「自動」で選ばれた方針）' : ''}`, '', { factions: [f.id] }); api.sayList(state, f, BOND_EVENTS.dislike, { tone, policy: f.policy }); } // 何への不満か、地の文で先に示す
  }
}

// ---------- 日常会話（幕間） ----------
/**
 * ゲームの進行と関係のない日常会話。マスター→サーヴァント（→同行者）→締め。
 * 話題・関係の段階・口調・性格・願いの相性で台詞が変わり、絆が上下する。
 */
export function dailyTalk(state, f, api) {
  const { rng, map } = state;
  const area = map.byId[f.location];
  const tier = bondTier(f.bond); const group = BOND_GROUP[tier];
  const tone = inferToneTags(f.servant);
  const ctx = { phase: state.phase, slot: state.slot, tags: area.tags, tone, personality: f.master.personality, bond: tier, age: f.master.ageGroup, climate: state.map.stage?.climate, origin: f.master.origin, religion: f.servant.religion, ideology: f.servant.ideology };
  const comp = companionActive(f);
  const P = f.companion?.data?.partner; if (P) { ctx.pkey = partnerKey(P); ctx.pmood = P.mood; } // 運命「相棒」の同行者
  const topics = Object.entries(TALK_TOPICS).filter(([, t]) => (!t.needCompanion || comp) && (!t.needDaily || (f.master.dailyLife && f.master.dailyLife !== 'なし')) && (!t.when?.phase || t.when.phase === state.phase));
  const [topicName, topic] = rng.weighted(topics, ([, t]) => (t.w ?? 1) * (P && t.needCompanion ? 2 : 1)); // 運命「相棒」の同行者は話題に上りやすい
  const vars = {
    ...api.varsOf(state, f, null, area), Acls: f.servant.class,
    m1st: f.master.tone.firstPerson, '1st': f.servant.tone.firstPerson, '2nd': secondOf(f.servant, state.rng),
    end: rng.pick(f.servant.tone.endings), mwish: f.master.wish || '……まだ決めていない',
    // 真名を明かしていない英霊は、願いも語らない
    wish: f.selfKnown === false ? '……それは、名を明かす時に話そう' : wishSpeech(f.servant, rng).phrase, // 長い願いは短く（dialogue.wishSpeech）
    maffil: f.master.affiliation || '無所属', mhobby: f.master.hobbies[0] || '散歩',
    birth: f.master.birthplace || 'この街', sorigin: String(f.servant.origin || '遠い国').split(/[・（(]/)[0] || '遠い国', // 「ドイツ・グリム童話」→「ドイツ」（出典の作品名は空の話に入れない）
    religion: f.servant.religion || '己の信じる道', ideology: f.servant.ideology || '己の流儀',
    era: f.servant.originTags.find((t) => ['飛鳥', '平安', '源平', '戦国', '安土桃山', '三国', '明'].includes(t)) || '遠い昔', job: f.master.dailyLife || '日常',
    climateLabel: { 霧: '霧', 豪雪: '雪', 長雨: '雨', 猛暑: '暑さ', 晴天: '晴れ', 月夜: '月夜' }[state.map.stage?.climate] || '天気',
  };
  const fx = { factions: [f.id], keep: f.id === state.playerId }; // 主人公の日常会話は、静かな時間帯でも畳まない

  api.log(state, 'interlude', `幕間 ―― ${topicName}`, `絆 ${f.bond}（${tier}）`, fx);
  api.emit(state, TALK_SCENE, ctx, vars, 'talk', '', fx);
  const ml = pickTemplate(rng, topic.master, ctx);
  if (ml) api.log(state, 'talk', `${f.master.name}：${render(ml.t, vars)}`, '', { ...fx, speaker: 'master' });

  // サーヴァントの返答：固有台詞（日常.段階名 / 日常.話題名）があれば優先
  const d0 = f.servant.daily || {}; // 日常.真名後.<話題>：真名を明かした後だけ足す（真名に触れる台詞のネタバレ防止）
  const own = f.selfKnown === false || !d0.真名後 ? d0 : Object.fromEntries([...new Set([...Object.keys(d0), ...Object.keys(d0.真名後)])].filter((k) => k !== '真名後').map((k) => [k, [...(d0[k] || []), ...(d0.真名後[k] || [])]]));
  // 最近言った台詞は避ける（freshLine）。最近ぜんぶ言っていたら、汎用の台詞に回す
  const key = `${f.id}:${f.servant.id}`;
  const tl = BOND_HOOKS.turnLines?.(f) || []; // 転機の後の台詞（P5-2）
  const ownLine = (tl.length && rng.chance(TURN.afterLine) ? freshLine(state, key, tl, rng) : null) || (own[tier]?.length && rng.chance(0.6) ? freshLine(state, key, own[tier], rng) : null) || (own[topicName]?.length && rng.chance(0.7) ? freshLine(state, key, own[topicName], rng) : null);
  const wFull = topic.special === 'wish' && f.selfKnown !== false ? wishSpeech(f.servant, rng).full : ''; // 願いの台詞があれば、そのまま言わせる
  const sl = wFull ? { t: wFull } : ownLine ? { t: ownLine } : pickTemplate(rng, topic.servant[group], ctx);
  const alt = wFull ? null : personaDaily(state, f, topicName, tier); // 交代人格（もう一人）が答えることがある
  if (alt) api.log(state, 'talk', `${personaLead(api.S(f), f.servant.persona)}${render(alt, vars)}`, `台詞ソース: 固有(交代人格・日常)`, { ...fx, speaker: 'servant' });
  else if (sl) api.log(state, 'talk', `${api.S(f)}：${render(sl.t, vars)}`, ownLine ? '台詞ソース: 固有(日常)' : `台詞ソース: 汎用(${topicName}/${group})`, { ...fx, speaker: 'servant' });

  // 好み・趣味・所属の判明と、それに応じた会話の差分
  const prefDelta = prefEvents(state, f, topicName, topic, group, vars, ctx, api);

  if (topic.companionLine && comp) {
    const cl = pickTemplate(rng, P ? topic.companionLine.filter((x) => x.when) : topic.companionLine, ctx);
    if (cl) api.log(state, 'talk', `${f.companion.data.name}：${render(cl.t, vars)}`, '', { ...fx, speaker: 'companion' });
  }

  // 絆の変化：段階の傾き＋相性＋願いの話題
  let delta = BOND.dailyDelta[group] + (f.bondCompat || 0) / BOND.compatDiv + rng.range(-1, 1);
  let closeList = topic.close?.[group];
  if (topic.special === 'wish') {
    const wc = wishCompat(f.master.wishTags, f.servant.wishTags);
    delta += BOND.wishDelta[wc.kind];
    closeList = topic.closeBy[wc.kind];
  }
  // 言葉を失った英霊（狂化・偽装が解ける前）とは「会話」にならない／筆談の英霊は手帳で
  const mutedNow = f.beast || (isBerserkServant(f.servant) && !f.voiceFound);
  if (closeList && mutedNow) closeList = { low: [{ t: '唸り声が返ってくるだけだった。' }], mid: [{ t: '言葉は返ってこない。それでも、唸り声の調子が少しだけ柔らかくなった気がした。' }], high: [{ t: '言葉はなかった。それでも、隣にいるだけで、なぜか落ち着いた。' }] }[group] || closeList;
  else if (closeList && f.voiceFound && f.servant.mask?.筆談) closeList = closeList.map((x) => ({ ...x, t: String(x.t).replace('他愛のない話が', '手帳を挟んだ他愛のないやりとりが').replace('話は弾まなかった', '手帳のやりとりは、あまり続かなかった') }));
  if (closeList) api.emit(state, closeList, ctx, vars, 'talk', '', fx);
  bondChange(state, f, Math.round((delta + prefDelta) * 10) / 10, `日常会話「${topicName}」${prefDelta ? `（好み${prefDelta > 0 ? '+' : ''}${prefDelta}）` : ''}`, api);
}

// ---------- 好み・趣味・所属 ----------
/** 判明したことを、フレーバーを省略しても残る短いログにする */
function noteKnown(state, f, text, api) {
  api.log(state, 'pref', `《判明》${text}`, '', { factions: [f.id] });
}
const learn = (arr, x) => { if (x && !arr.includes(x)) { arr.push(x); return true; } return false; };

/**
 * 日常会話の話題ごとの「好み」イベント。絆の変化量（加算分）を返す。
 * 食事：判明済みの好物を用意すると喜ぶ／知らずに嫌いなものを出すと怒る
 * 趣味：判明済みの趣味に付き合うと喜ぶ／英霊がマスターの趣味を知ろうとする
 * 好み・所属・生前：好き嫌いや所属が判明する（所属が噛み合うと絆が動く）
 */
/** 食べ物・飲み物か（「卑怯な振る舞い」などを、食事として出したように言わない） */
const isFood = (x) => /酒|茶|水|菓子|肉|魚|貝|卵|豆|飯|米|麺|パン|料理|野菜|果物|甘|辛|苦|酸|珈琲|コーヒー|ワイン|ミルク|乳|薬膳|香辛料|食/.test(String(x)) && !/食い逃げ|水辺|酒場/.test(String(x));
function prefEvents(state, f, topicName, topic, group, base, ctx, api) {
  const { rng } = state; const s = f.servant; const k = f.know;
  const fx = { factions: [f.id] };
  const say = (list, vars, speaker = 'servant') => {
    const tpl = pickTemplate(rng, list, ctx);
    if (!tpl) return;
    // 「」で始まらない行は地の文として扱う（話者名を付けない）
    const isLine = tpl.t.startsWith('「') || tpl.t.startsWith('（');
    const who = !isLine || speaker === 'narr' ? '' : speaker === 'master' ? `${f.master.name}：` : `${api.S(f)}：`;
    api.log(state, 'talk', `${who}${render(tpl.t, vars)}`, '', { ...fx, speaker });
  };
  const disc = PREF.discoverChance[group];
  let d = 0;
  const unknownFav = s.favorites.filter((x) => !k.fav.includes(x));
  const unknownHate = s.hates.filter((x) => !k.hate.includes(x));
  const unknownHobby = s.hobbies.filter((x) => !k.hobby.includes(x));

  if (topicName === '食事') {
    if (k.fav.length && rng.chance(0.6)) {
      const fav = rng.pick(k.fav); const v = { ...base, fav };
      say(PREF_TALK.favPrepared.master, v, 'master'); say(PREF_TALK.favPrepared.servant[group], v);
      return PREF.likeHit + (/酒/.test(fav) ? sakeDrunk(state, f, api) : 0); // 酒豪：酒が出た（153節）
    }
    if (k.hate.length && rng.chance(0.3)) {
      const hate = rng.pick(k.hate); const v = { ...base, hate };
      say(PREF_TALK.hateAvoided.filter((x) => !x.food || isFood(hate)), v, rng.chance(0.5) ? 'master' : 'servant');
      return PREF.dislikeKnownAvoid;
    }
    if (unknownHate.length && rng.chance(0.15)) {
      const hate = rng.pick(unknownHate); learn(k.hate, hate);
      say(PREF_TALK.hateHit.filter((x) => !x.food || isFood(hate)), { ...base, hate });
      noteKnown(state, f, `${s.class}の嫌いなもの：${hate}`, api);
      return PREF.dislikeHit;
    }
    if (unknownFav.length && rng.chance(disc)) {
      const fav = rng.pick(unknownFav); learn(k.fav, fav);
      say(PREF_TALK.favFound, { ...base, fav });
      noteKnown(state, f, `${s.class}の好物：${fav}`, api);
      return PREF.likeFound;
    }
    return 0;
  }
  if (topicName === '趣味') {
    if (k.hobby.length && rng.chance(0.5)) {
      const hobby = rng.pick(k.hobby); const v = { ...base, hobby };
      say(PREF_TALK.hobbyShare.master, v, 'master'); say(PREF_TALK.hobbyShare.servant[group], v);
      return PREF.hobbyShare;
    }
    if (unknownHobby.length && rng.chance(disc + 0.2)) {
      const hobby = rng.pick(unknownHobby); learn(k.hobby, hobby);
      say(PREF_TALK.hobbyFound, { ...base, hobby });
      noteKnown(state, f, `${s.class}の趣味：${hobby}`, api);
      d += PREF.likeFound;
    }
    // 英霊の側も、マスターのことを知ろうとする（信頼以上）
    if (group === 'high' && f.master.hobbies.length) {
      if (!f.svKnow.hobby) {
        f.svKnow.hobby = true;
        say(PREF_TALK.servantAsksHobby, base); say(PREF_TALK.masterAnswersHobby, base, 'master');
      } else if (rng.chance(0.5)) {
        say(PREF_TALK.servantSharesMasterHobby, base);
        d += PREF.hobbyShare;
      }
    }
    return d;
  }
  if (topic.pref === 'ask') {
    if (group === 'low' && rng.chance(0.6)) return 0; // 教えてくれない
    if (unknownFav.length && rng.chance(disc + 0.3)) {
      const fav = rng.pick(unknownFav); learn(k.fav, fav);
      say(PREF_TALK.favFound, { ...base, fav });
      noteKnown(state, f, `${s.class}の好物：${fav}`, api); d += PREF.likeFound;
    }
    if (unknownHate.length && rng.chance(disc + 0.2)) {
      const hate = rng.pick(unknownHate); learn(k.hate, hate);
      say([{ t: '「嫌いなものは……{hate}{end:だ}」' }], { ...base, hate });
      noteKnown(state, f, `${s.class}の嫌いなもの：${hate}`, api);
    }
    return d;
  }
  if ((topic.pref === 'affil' || topicName === '生前') && !k.affil && s.affiliation && (group !== 'low' || rng.chance(0.2)) && rng.chance(topic.pref === 'affil' ? 0.8 : disc)) {
    k.affil = true; f.svKnow.affil = true;
    const v = { ...base, affil: s.affiliation };
    say(PREF_TALK.affilFound, v);
    noteKnown(state, f, `${s.class}の生前の所属：${s.affiliation}`, api);
    const ac = affilCompat(f.master.affilTags, s.affilTags);
    if (ac.kind === 'same' || ac.kind === 'ally') { say(PREF_TALK.affilMatch, v, rng.chance(0.5) ? 'servant' : 'narr'); return PREF.affilMatch; }
    if (ac.kind === 'rival') { say(PREF_TALK.affilRival, v, rng.chance(0.5) ? 'servant' : 'narr'); return PREF.affilRival; }
    return 1;
  }
  return 0;
}

// ---------- 陣営間の交流 ----------
export function talkChance(state, a, b) {
  const rel = frelGet(state, a, b);
  const v = FACTION_REL.talkBase + (rel + 20) * FACTION_REL.talkPerRel
    + (POLICIES[a.policy].talk || 0) + (POLICIES[b.policy].talk || 0)
    + (FACTION_REL.talkPersonality[a.master.personality] ?? 0) + (FACTION_REL.talkPersonality[b.master.personality] ?? 0)
    + (state.phase === 'day' ? FACTION_REL.talkDay : 0);
  return Math.round(Math.max(0, Math.min(0.85, v)) * 100) / 100;
}

/** 友好度の変化をログに */
function frelChange(state, a, b, d, reason, api) {
  const r = frelAdd(state, a, b, d);
  api.log(state, 'system', `陣営の友好度：${a.master.name}⇔${b.master.name} ${r.before}→${r.after}（${d > 0 ? '+' : ''}${d} ${reason}）`, `段階 ${r.tierBefore}→${r.tierAfter}`, { factions: [a.id, b.id] });
  return r;
}

/** 互いの持つ第三陣営の情報を交換 */
export function exchangeIntel(state, a, b, api) {
  const shared = [];
  for (const [me, other] of [[a, b], [b, a]]) {
    const cands = state.factions.filter((t) => t.alive && t !== a && t !== b)
      .map((t) => ({ t, diff: (state.intel[other.id][t.id]?.score || 0) - (state.intel[me.id][t.id]?.score || 0) }))
      .filter((x) => x.diff > 2).sort((x, y) => y.diff - x.diff).slice(0, 2);
    for (const { t, diff } of cands) {
      const res = api.intelEvent(state, me, t, 'exchange', { amount: Math.max(0.3, Math.min(2, diff / 8)) });
      if (res) { shared.push(`${me.master.name}←${t.servant.class}(+${res.gain})`); (shared.got ||= []).push({ to: me.id, t }); }
    }
  }
  return shared;
}

/**
 * 同じエリアに居合わせた2陣営の交流。
 * 戻り値: 'battle'（交流せず通常の遭遇判定へ） / 'talked'（今回は戦わない） / 'betrayal'（休戦破り＝必ず戦う）
 */
export function factionMeet(state, area, a, b, api) {
  const { rng } = state;
  if (b.id === state.playerId) [a, b] = [b, a]; // 文の「自分」側はいつも主人公（自分から自分へ知らせが届かないように）
  const vars = api.varsOf(state, a, b, area);
  const fx = { factions: [a.id, b.id], area: area.id };
  const ctx = { phase: state.phase, tags: area.tags };

  // 最後の二騎は話し合わない
  if (state.factions.filter((f) => f.alive).length <= 2) return 'battle';
  // 興行の対戦カード（バーナム）：大テントの舞台に上がった二組は、話し合わずに戦う（2026-12-05）
  const sh = state.ruler?.show;
  if (sh?.came?.[a.id] && sh?.came?.[b.id] && [a.id, b.id].includes(sh.a) && [a.id, b.id].includes(sh.b) && a.location === sh.area) return 'battle';
  // 裏切った側と裏切られた側が出会えば、必ず戦いになる
  if (state.betrayal[a.id] === b.id || state.betrayal[b.id] === a.id) return 'betrayal';
  const pact = pactOf(state, a, b);
  if (pact) {
    // 協定中の相手とはすれ違うだけ（挨拶は1日1回）。ほかの陣営との戦いは妨げない
    const key = [a.id, b.id].sort().join('-'); state._pactGreet ||= {};
    if (state._pactGreet[key] !== state.turn) {
      state._pactGreet[key] = state.turn;
      const n = state.log.length;
      api.emit(state, pact.type === '休戦' ? FACTION_TALK.truceMeet : DIPLO.allyMeet, ctx, vars, 'talk', `${pact.type}中`, fx);
      if (a.id === state.playerId && b.masterAlive) { const kept = state.log.splice(n); if (!TS.allied(state, api, a, b, fx)) state.log.push(...kept); } // 段階3で手を組んだ相手：その後の場面
      frelChange(state, a, b, FACTION_REL.delta.truceTalk, `${pact.type}中の交流`, api);
    }
    return 'passed';
  }

  if (a.id === state.playerId && TS.talkEnded(state, b)) return 'battle'; // 話を終えた相手とは、もう話し合えない
  // 主人公が「話し合う」を選んだ時は、ほぼ必ず話し合いになる
  const p = state.forceTalk && [a.id, b.id].includes(state.playerId) ? 0.9 : talkChance(state, a, b);
  const pl = a.id === state.playerId; // 主人公が加わる交流（a がいつも主人公）：語り部のカードで語る
  const quiet = (list) => { const n = state.log.length; api.emit(state, list, ctx, vars, 'talk', '', fx); state.log.length = n; }; // 乱数の使い方を変えないように、元の文も選ぶだけ選んで流さない
  if (!rng.chance(p)) { if (pl && state.forceTalk) state._meetBreak = { kind: 'refused', id: b.id }; return 'battle'; }
  const rel = frelGet(state, a, b); const tier = factionTier(rel);
  state._meetTier = tier; // 断られたかどうか（meet.js の「はい、でも…」）
  const pk = [a.id, b.id].sort().join('|'); const again = !!(state.talkedPairs ||= {})[pk]; const seen = again || !!(state.facedPairs ||= {})[pk]; state.facedPairs[pk] = true; // seen：終盤の睨み合いも含めて、前に向き合ったか（語りだけに使う）。again：この2陣営は前にも話したか（覚えるのは、終盤の睨み合いの後。今まで通り）
  const why = pl && ['敵視', '警戒'].includes(tier) && TS.nextIsTold(state, b); // 段階2（警戒・敵視）：いつもの掛け合いと結びの代わりに、相手の事情
  api.log(state, 'interlude', `交流 ―― ${a.master.name} と ${b.master.name}`, `交流率${p} ／ 友好度${rel}（${tier}）`, fx);
  if (pl) { quiet(FACTION_TALK.approach); BR.meetIn(state, api, a, b, area, tier, seen, fx, why); }
  else api.emit(state, FACTION_TALK.approach, ctx, vars, 'talk', '', fx);
  // 終盤（残り3陣営以下）：情報交換はせず、睨み合い・挑発・最後通告（同盟相手なら盟約の確認）
  const eg = EG.endgameMeet(state, a, b, pactOf(state, a, b)?.type === '同盟', api);
  if (eg) { if (pl) state._farewellAt = state.phaseIndex; return eg; } // 別れの言葉はもう済んだ（meet.js の『また会おう』を重ねない）
  revealAffiliations(state, area, a, b, api);
  state.talkedPairs[pk] = true;
  let saidParley = null; // 二騎が同じ汎用台詞を続けて言わないように（2026-12-03 不具合報告）
  for (const [f, o] of [[a, b], [b, a]]) {
    const rt = resolveRelation(f.servant, o.servant).type;
    const own = f.servant.dialogueParts?.[rt]?.交流 || f.servant.dialogueParts?.共通?.交流;
    const ownT = own?.length ? freshLine(state, `${f.id}:${f.servant.id}`, own, rng) : null;
    const pool = SERVANT_PARLEY.filter((x) => x !== saidParley);
    if (!ownT && again) continue; // 2度目からの交流では、汎用の掛け合いは省く（同じ台詞を何度も見る・作者 12-15）。英霊の固有の台詞は出す
    const line = ownT ? { t: ownT } : pickTemplate(rng, pool.length ? pool : SERVANT_PARLEY, { rel: rt });
    if (!ownT) saidParley = line;
    if (line?.generic) { rng.pick(f.servant.tone.foe?.endings || f.servant.tone.endings); continue; } // 汎用の2つは、選ぶだけ選んで流さない（中身のない定型文・作者 12-16。乱数の使い方は変えない）
    const fv = f.servant.tone.foe; // 相手の英霊に話す：敵への話し方が決まっていれば、それで
    if (line) api.log(state, 'talk', `${api.S(f)}：${render(line.t, { '1st': f.servant.tone.firstPerson, end: rng.pick(fv?.endings || f.servant.tone.endings) }).replace(/お前(?!たち|ら)/g, fv?.secondPerson || 'お前')}`, '', { ...fx, speaker: 'servant', voice: 'foe' });
  }

  if (tier === '敵視') {
    if (pl) { quiet(FACTION_TALK.tension); if (!why) BR.meetOut(state, api, a, b, 'tension', fx); } else api.emit(state, FACTION_TALK.tension, ctx, vars, 'talk', '', fx);
    frelChange(state, a, b, FACTION_REL.delta.tension, '舌戦', api);
    const broke = rng.chance(0.5);
    if (pl) { if (broke) state._meetBreak = { kind: 'tension', id: b.id }; else BR.setBridge(state, 'talkHostile', b); }
    if (pl && broke && why) BR.meetOut(state, api, a, b, 'tension', fx); // 決裂した：事情は聞けなかった
    if (pl && !broke) { if (why) TS.tellWhy(state, api, a, b, fx); TS.talked(state, api, a, b, fx, why); }
    return broke ? 'battle' : 'talked';
  }
  if (tier === '警戒') {
    if (pl) { quiet(FACTION_TALK.parley); if (why) TS.tellWhy(state, api, a, b, fx); else BR.meetOut(state, api, a, b, 'parley', fx); BR.setBridge(state, 'talkWary', b); } else api.emit(state, FACTION_TALK.parley, ctx, vars, 'talk', '', fx);
    api.intelEvent(state, a, b, 'contact', { amount: 0.8, inPerson: true });
    api.intelEvent(state, b, a, 'contact', { amount: 0.8, inPerson: true });
    frelChange(state, a, b, FACTION_REL.delta.parley, '牽制の会話', api);
    if (pl) TS.talked(state, api, a, b, fx, why);
    return 'talked';
  }
  // 友好以上：情報交換
  if (!pl) api.emit(state, FACTION_TALK.exchange, ctx, vars, 'talk', '', fx); else quiet(FACTION_TALK.exchange);
  const shared = exchangeIntel(state, a, b, api);
  if (pl) {
    const got = (shared.got || []).filter((x) => x.to === a.id).map((x) => x.t); const gave = (shared.got || []).filter((x) => x.to === b.id).map((x) => x.t);
    BR.meetOut(state, api, a, b, 'exchange', fx, got, gave);
    if (gave.length) PER.letGo(state, api, a); // 人物のにじみ：あっさり手放すもの（段階B）
    BR.setBridge(state, got.length ? 'exchange' : 'talkFriendly', b, got);
  } else if (!shared.length) api.log(state, 'talk', '……もっとも、互いに差し出せる情報はまだ少なかった。', '', fx);
  frelChange(state, a, b, FACTION_REL.delta.exchange, '情報交換', api);
  if (tier === '親交' || tier === '盟約') {
    // 拠点の開示
    if (!state.disclosed[a.id][b.id] || !state.disclosed[b.id][a.id]) {
      api.emit(state, FACTION_TALK.disclose, ctx, vars, 'talk', '拠点を開示（地図に位置が表示される）', fx);
      state.disclosed[a.id][b.id] = true; state.disclosed[b.id][a.id] = true;
      frelChange(state, a, b, FACTION_REL.delta.disclose, '拠点の開示', api);
    }
  }
  if (tier === '盟約') {
    const busy = (f) => Object.values(state.pacts).some((p) => p.members.includes(f.id) && pactOf(state, p.members[0], p.members[1]));
    if (!busy(a) && !busy(b)) createPact(state, a, b, '休戦', FACTION_REL.truceTurns);
    api.emit(state, FACTION_TALK.truce, ctx, vars, 'talk', `休戦 ${FACTION_REL.truceTurns}ターン`, fx);
    frelChange(state, a, b, FACTION_REL.delta.truce, '休戦協定', api);
    // 信頼の証として真名を明かし合う（隠したがる英霊がいなければ）
    const bothKnown = state.intel[a.id]?.[b.id]?.revealed && state.intel[b.id]?.[a.id]?.revealed; // もう互いに知っていれば、明かし合いの場面は出さない
    if (!bothKnown && ([a, b].every((f) => f.servant.deduction.nameDeclare !== '秘匿') || frelGet(state, a, b) >= 85)) {
      api.emit(state, FACTION_TALK.trueNameShare, ctx, vars, 'talk', '', fx);
      api.intelEvent(state, a, b, 'declare', { amount: 3, inPerson: true, friendly: true, full: true }); // 打ち明けたので、確実に看破
      api.intelEvent(state, b, a, 'declare', { amount: 3, inPerson: true, friendly: true, full: true });
    }
  }
  if (pl) TS.talked(state, api, a, b, fx);
  return 'talked';
}

/** 初めて話した相手のマスターの所属が判明する（所属同士の因縁で友好度が動く） */
function revealAffiliations(state, area, a, b, api) {
  for (const [x, y] of [[a, b], [b, a]]) {
    if (state.affilKnown[x.id][y.id] || !y.master.affiliation) continue;
    state.affilKnown[x.id][y.id] = true;
    { const al = seeArt(state, x.id, y); if (al && x.id === state.playerId) api.log(state, 'pref', `《判明》${y.master.name}の武術：${al}`, '', { factions: [x.id] }); } // 身の上を知れば、武術の心得も分かる
    const ac = affilCompat(x.master.affilTags, y.master.affilTags);
    const list = { rival: AFFIL_MEET.rival, same: AFFIL_MEET.same, ally: AFFIL_MEET.ally, neutral: AFFIL_MEET.neutral }[ac.kind];
    api.emit(state, list, {}, { ...api.varsOf(state, x, y, area), baffil: y.master.affiliation }, 'talk', '', { factions: [x.id] });
    if (x.id === state.playerId) BR.meetWho(state, api, x, y, area); // 名乗った相手の人となり（作者 OK 12-17）
    api.log(state, 'pref', `《判明》${y.master.name}の所属：${y.master.affiliation}`, '', { factions: [x.id] });
    if (ac.value) frelChange(state, x, y, Math.round(ac.value / 2), `所属の相性（${ac.kind === 'rival' ? '因縁' : '縁'}）`, api);
  }
}
