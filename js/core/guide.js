// =============================================================
// guide.js — プレイの導線
//   ・聖杯戦争の心得（開幕）・道具を手に入れた時の使い方・支持者のメリット（一度だけのヒント）
//   ・時間帯の終わりに、英霊（情報なら同行者）が「成功しやすい行動」を数値の見込みつきで助言
//   ・陣営の状況に合わせた「おすすめの決断」
//   ・指南タブ用の状況分析（戦力比・奇襲・撤退・魔力の持ち・眠気）
// =============================================================
import { ITEMS } from '../data/equipment.js';
import { playerOf, visibleEnemies, decisionStatus, DEC_GROUP, memberStatus } from './decisions.js';
import { inferToneTags } from './dialogue.js';
import { ambushOdds, willVs, tracked } from './drama.js';
import { LEYLINE, ACTIVITY, MANA2, REPAIR } from '../data/rules.js';
import { fatigueOf } from './life.js';
const manaPerfOf = (f) => MANA2.perf.find((p) => (f.svManaMax ? f.svMana / f.svManaMax : 1) >= p.at)?.label || '';

const S = (f) => `{{S:${f.id}}}`;
const pct = (p) => `${Math.round(p * 100)}%`;
export const wari = (p) => `${Math.round(p * 10)}割`;

// ---------- 一度だけのヒント ----------
export function hintOnce(state, key, text, api) {
  const me = playerOf(state); if (!me) return;
  state.hints ||= {};
  if (state.hints[key]) return;
  state.hints[key] = true;
  api.log(state, 'tutorial', `【ヒント】${text}`, '', { factions: [me.id] });
}
const ITEM_HINT = {
  武器: '武器はマスターの攻撃を上げる。霊体特効の武器なら、英霊にも傷が届く。決断「支度を整える」の【装備】で付け替えられる。',
  防具: '防具はマスターが受けるダメージを減らし、英霊に狙われた時の生存率を上げる。',
  礼装: '礼装は身につけている間ずっと効く（魔力・情報・隠密など）。2つまで装備できる。',
  魔力: '魔力の宝石は決断「支度を整える」の【道具】で魔力を補充できる。宝具の前や、魔力が尽きそうな時に。時間は使わない。',
  回復: '回復の道具は決断「支度を整える」の【道具】で傷を癒せる。マスターの生命が半分を切ったら使おう。',
  撤退: '発煙弾は決断「支度を整える」の【道具】で、次の戦いで退きやすくなる。格上と鉢合わせしそうな時に。',
};
export function itemHint(state, f, id, api) {
  if (f.id !== state.playerId) return;
  const it = ITEMS[id]; if (!it) return;
  const tag = it.slot === '道具' ? (it.tags.includes('魔力') ? '魔力' : it.tags.includes('回復') ? '回復' : it.tags.includes('撤退') ? '撤退' : null) : it.slot;
  if (tag && ITEM_HINT[tag]) hintOnce(state, `item:${tag}`, ITEM_HINT[tag], api);
}
/** 聖杯戦争の心得（開幕に一度） */
export const THEORY = [
  '【聖杯戦争の心得 一】真名は弱点。自分の英霊の真名は隠し、敵の真名を探れ。看破すれば戦いが有利になる（方針「偵察」・使い魔・情報網）。',
  '【聖杯戦争の心得 二】序盤は無理に戦わない。霊地を押さえて魔力を蓄え、敵の正体と居場所を探るのが定石。',
  ACTIVITY.useFatigue ? '【聖杯戦争の心得 三】魔力と眠気を見張れ。英霊の蓄えが赤字になるとマスターの命を削り、寝不足は奇襲を招く。' : '【聖杯戦争の心得 三】魔力を見張れ。英霊の蓄えが赤字になると、マスターの命を削る。',
  '【聖杯戦争の心得 四】騒ぎを起こしすぎると監督役に睨まれ、討伐令で狙われる。街中での宝具は控えめに。',
  '【聖杯戦争の心得 五】同盟は便利だが、残りが少なくなれば崩れる。誰を最後の敵にするかを考えておけ。',
];
export function openingGuide(state, api) {
  const me = playerOf(state); if (!me) return;
  for (const t of THEORY) api.log(state, 'tutorial', t, '', { factions: [me.id] });
  if (state.factions.some((o) => o.fan)) hintOnce(state, 'fans', '慕ってくれる陣営（支持者）は、協定を受けてくれやすく、夕方に自分から訪ねてきて差し入れ（魔力）や他陣営の情報をくれる。敵対する前に、決断「会いに行く」で親しくなっておくと心強い。', api);
}

// ---------- 見込みの計算（戦力・撤退・魔力の持ち） ----------
export function winOdds(a, b) {
  const pa = a.sc.power.value * (a.sHp / a.sMaxHp + 0.3); const pb = b.sc.power.value * (b.sHp / b.sMaxHp + 0.3);
  return Math.max(0.05, Math.min(0.95, pa / (pa + pb)));
}
export const retreatOdds = (f) => Math.max(0.1, Math.min(0.95, 0.35 + f.sc.combat.spd * 0.06));
export function manaDays(f) {
  const upkeep = f.sc.mana.costs.upkeep * 4 * 0.95; // 1日あたりの維持費（目安）
  const total = Math.max(0, f.mana) + Math.max(0, f.svMana || 0);
  return upkeep > 0 ? total / upkeep : 99;
}

// ---------- 時間帯の終わりの助言（英霊・同行者のセリフ） ----------
const CALL = { 武骨: '主よ、', 尊大: '聞け、', 軽薄: 'なあ、', 丁寧: 'マスター、' };
export function slotAdvice(state, api) {
  const f = playerOf(state); if (!f?.alive || !f.masterAlive || state.over) return;
  const area = state.map.byId[f.location];
  const foes = visibleEnemies(state, f);
  const near = foes.filter((o) => o.location === f.location || area.neighbors.includes(o.location) || tracked(state, f.id, o.id));
  const out = []; // [key, 台詞, 話し手('sv'|'comp'), 進行の帯の数値]
  if (fatigueOf(f) >= ACTIVITY.penalty[1].at - 5) out.push(['sleep', '眠気が限界に近い。眠っている所を襲われれば、ひとたまりもない。休め', 'sv', `眠気 ${Math.round(f.fatigue)} ｜ 奇襲を受けやすい ｜ 決断「眠る」で休める`]);
  if (f.mHp / f.mMaxHp < 0.5) out.push(['hp', '傷が深い。しばらく前に出るな', 'sv', `生命 ${f.mHp}/${f.mMaxHp} ｜ 回復の道具があれば使える`]);
  const days = manaDays(f);
  if (days < 1.5) { const left = days < 0.5 ? '半日' : '一日'; out.push(['mana', `魔力が細っている。このままでは${left}と持たない`, 'sv', `魔力の残り 約${left} ｜ 方針「温存」か霊地の確保で回復`]); }
  for (const o of near.slice(0, 1)) {
    const w = winOdds(f, o); const am = ambushOdds(state, f, o); const rt = retreatOdds(f) * (f.repair ? REPAIR.caughtFlee : 1); // 修復中は逃げにくい
    if (w >= 0.55) out.push(['fight', `${S(o)}が近くにいる。${am >= 0.5 ? '不意を突く' : '挑む'}なら今だ`, 'sv', `勝てる見込み ${wari(w)}${am >= 0.5 ? ` ｜ 奇襲の成功 ${pct(am)}` : ''}`]);
    else out.push(['avoid', `${S(o)}が近い。正面からでは分が悪い。今は避けろ`, 'sv', `勝てる見込み ${wari(w)} ｜ 退けば逃げ切れる見込み ${pct(rt)}`]);
  }
  const unknown = foes.filter((o) => !state.intel[f.id]?.[o.id]?.revealed).length;
  if (!near.length && unknown >= 2) out.push(['scout', `正体の分からない敵が、まだ${unknown}騎いる。先に探りを入れたほうがいいと思う`, 'comp', `正体不明 ${unknown}騎 ｜ 方針「偵察」か使い魔で探れる`]);
  const ley = [area, ...area.neighbors.map((id) => state.map.byId[id])].find((a) => LEYLINE[a.leyline].grade > 0 && !a.owner);
  if (ley && days < 3) out.push(['ley', `${ley.name}の霊脈が空いてる。押さえておけば、魔力の心配が減るよ`, 'comp', `${ley.name}の霊脈：空き ｜ 方針「霊地確保」で魔力の回復が上がる`]);
  if (!out.length) return;
  const last = state.lastAdvice || {};
  const pick = out.find(([k]) => last.key !== k || state.phaseIndex - (last.at ?? -99) >= 4);
  if (!pick) return;
  state.lastAdvice = { key: pick[0], at: state.phaseIndex };
  const comp = f.companion && f.companion.injured <= 0 && pick[2] === 'comp' ? f.companion.data : null;
  if (comp) api.log(state, 'speech', `${comp.name}：「${pick[1]}」`, '同行者の助言', { factions: [f.id], chat: true });
  else {
    const call = CALL[inferToneTags(f.servant).find((t) => CALL[t])] || '';
    api.log(state, 'speech', `${S(f)}：「${call}${pick[1]}」`, '英霊の助言', { factions: [f.id], chat: true });
  }
  if (pick[3]) api.log(state, 'status', pick[3], '助言の数値（進行）', { factions: [f.id], chat: true }); // 台詞から数値を外し、進行の帯に（語り部 段階1b・作者 OK 12-15）
}

// ---------- おすすめの決断 ----------
export function recommendDecisions(state) {
  const f = playerOf(state); if (!f?.masterAlive) return {};
  const av = new Set(decisionStatus(state).filter((d) => d.available).map((d) => d.key));
  for (const k of Object.keys(DEC_GROUP)) if (memberStatus(state, f, k).ok) av.add(k); // まとめた決断の中のもの（支度を整える・拠点を固める）
  const rec = {};
  const add = (k, why) => { if (av.has(k) && !rec[k]) rec[k] = why; };
  const area = state.map.byId[f.location];
  const foes = visibleEnemies(state, f);
  const near = foes.filter((o) => o.location === f.location || area.neighbors.includes(o.location));
  const bag = (f.gear?.bag || []).map((u) => ITEMS[f.items[u]?.id]).filter(Boolean);
  if (f.alive && f.sHp / f.sMaxHp < 0.5 && !near.length) add('霊基の修復に専念する', `霊基が半分を切った（${Math.round(f.sHp)}/${f.sMaxHp}）：敵が近くにいない今のうちに`);
  if (fatigueOf(f) >= 55) add('眠る', `眠気${Math.round(f.fatigue)}：寝不足になる前に`);
  if (f.mana / f.manaMax < 0.4 && bag.some((it) => it.fx.use?.mana)) add('道具を使う', '魔力が4割を切った：宝石で補充');
  if (f.mHp / f.mMaxHp < 0.5 && bag.some((it) => it.fx.use?.heal)) add('道具を使う', '生命が半分を切った：回復の道具を');
  if (bag.some((it) => it.slot !== '道具')) add('装備を整える', '道具袋に装備できる品がある');
  if (near.length) { add('宝具の真名解放を命じる', f.servant?.npEffect?.獣化 ? '敵が近い：ただし、この宝具を使うと戦いの後に霊基が崩壊する' : '敵が近い：切り札の準備を'); add('狙撃する', '射程に敵がいる'); add('暗殺を試みる', '近くに敵のマスターがいる'); add('騎乗で駆け抜ける', '敵が近い：追うにも逃げるにも'); }
  else { add('英霊に師事する', '敵が近くにいない今のうちに'); add('サーヴァントと修行する', '敵が近くにいない今のうちに'); }
  const unknown = foes.filter((o) => !state.intel[f.id]?.[o.id]?.revealed).length;
  if (unknown >= 2) { add('使い魔を放つ', `正体不明の敵が${unknown}騎`); add('気配を消して偵察', `正体不明の敵が${unknown}騎`); add('高所から見張る', '敵を先に見つけるために'); add('真名を推測する', '手がかりが揃ってきた'); }
  if (f.location === f.home) { add('陣地を作成する', '拠点にいる：守りを固める好機'); add('魔術工房を構える', '拠点にいる：守りを固める好機'); add('陣地を強化する', '拠点にいる：守りを固める好機'); add('英霊に道具を作らせる', '拠点にいる：道具を整える好機'); }
  if (state.overseer && (state.overseer.warnings?.[f.id] || 0) >= 1) add('監督役に会いに行く', '警告を受けている：後始末を手伝って関係改善');
  if (state.factions.some((o) => o.fan && o.masterAlive)) add('会いに行く', '慕ってくれる陣営がいる');
  if (foes.length <= 2) add('決戦を申し込む', '残りわずか：決着をつける時');
  if (!near.length && f.alive && (f.bond ?? 0) < 40) add('英霊と語らう', '敵が近くにいない今：英霊と話して絆を深める');
  return rec;
}

// ---------- 指南タブ：今の状況の分析 ----------
export function analysis(state) {
  const f = playerOf(state); if (!f) return null;
  const area = state.map.byId[f.location];
  const foes = visibleEnemies(state, f).map((o) => {
    const known = o.location === f.location || area.neighbors.includes(o.location) || tracked(state, f.id, o.id);
    return { f: o, known, win: f.alive ? winOdds(f, o) : 0, ambush: f.alive ? ambushOdds(state, f, o) : 0, will: f.alive ? willVs(state, f, o).v : 0, revealed: !!state.intel[f.id]?.[o.id]?.revealed, pct: state.intel[f.id]?.[o.id]?.pct || 0 };
  });
  return { f, mana: manaDays(f), retreat: f.alive ? retreatOdds(f) : 0, fatigue: fatigueOf(f), perf: manaPerfOf(f), foes, rec: recommendDecisions(state) };
}
