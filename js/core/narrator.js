// =============================================================
// narrator.js — 語り部 段階3：応答・結びの「勝負を分けたもの」・1日の終わりの引き（docs/NARRATOR_DRAFT.md 第7節・作者 OK 12-16）
//   主人公の性格・拠点・宿敵・霊基・絆・願いを組み合わせて、ゲームマスターの語り口で語る。乱数は使わない（戦いの道筋を変えない）
// =============================================================
import { visibleEnemies, bondAtLeast } from './decisions.js';
import { rivalWhy } from './climax.js';
import { resolveRelation } from './dialogue.js';
import { SLOTS, PPD } from '../data/rules.js';
import { pickScene, saidLately } from './scenes.js';
import { holdOnText } from './persona.js';
import * as NIGHT_END from '../data/scenes/nightEnd.js';

const S = (f) => `{{S:${f.id}}}`;
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m));
const KAN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const kan = (n) => (n <= 10 ? KAN[n] : n < 20 ? `十${KAN[n - 10]}` : String(n));
const meOf = (state) => state.factions.find((f) => f.id === state.playerId);
const pw = (f) => f.sc?.power?.value || 1;

export const RESPONSE = {
  好戦: { fight: '考えるより先に、{Am}の口はそう命じていた。', flee: '退く。{Am}には、それが何より苦かった。', talk: '刃を収めるのは性に合わない。それでも{Am}は、言葉を選んだ。' },
  慎重: { fight: '勝算は測った。{Am}は、ようやく前に出ることを選んだ。', flee: '無理はしない。{Am}は、生きて次に繋ぐ道を選んだ。', talk: '刃を交える前に、まず言葉で探る。{Am}らしい選択だった。' },
  狡猾: { fight: '正面からの勝負は、{Am}の好みではない。それでも、ここは引けなかった。', flee: 'ここで張り合っても、得るものはない。{Am}はあっさりと退いた。', talk: '刃よりも、言葉のほうが安くつく。{Am}は笑みを作った。' },
  研究者: { fight: '戦うしかないなら、せめて相手を見極める。{Am}は目を凝らした。', flee: 'まだ分からないことが多すぎる。{Am}は、今は退くことにした。', talk: '話せば、相手のことが分かる。{Am}にとって、それは何よりの収穫だ。' },
  標準: { fight: '{Am}は、腹を括った。', flee: '今は退く。{Am}は、そう決めた。', talk: 'まずは話をしよう。{Am}は、そう決めた。' },
};
export const RESPONSE_SITU = {
  rival: '相手は{B}。因縁の相手だ。',
  homeFight: 'ここは{Am}の拠点だ。踏み込まれて、黙っているわけにはいかない。',
  homeFlee: '拠点を離れることになる。それでも、命には代えられない。',
  strongFight: '相手は格上だ。分かっていて、挑む。',
  strongFlee: '相手は格上だ。ここで命を賭ける理由は、なかった。',
  hurtFight: '{A}の霊基は、まだ癒えていない。',
};
export const CAUSE = {
  seal: '令呪の一画が、勝負を分けた。',
  npOrder: '先に下した宝具の命令が、勝負を分けた。',
  home: '拠点に張った仕掛けが、勝負を分けた。',
  name: '真名を見抜いていたことが、勝負を分けた。',
  upset: '見込みを覆したのは、{A}の意地だった。',
  bond: '背中を預け合う主従の呼吸が、勝負を分けた。',
};

/** 遭遇の選択の行動：fight / flee / talk / null */
export function actOf(key) {
  const k = String(key).split(':')[0];
  if (['fight', 'ambush', 'master'].includes(k)) return 'fight';
  if (k === 'avoid' || k === 'skill') return 'flee';
  if (k === 'talk' || k === 'probe') return 'talk';
  return null;
}
const isRival = (state, me, o) => !!o && (!!rivalWhy(state, me, o) || !!rivalWhy(state, o, me));

/** ① 応答：遭遇で選んだ直後（文字列の配列） */
export function responseLines(state, key, foes = [], rest = null) { // rest(言い方の名前)：最近言った受け止め方なら true（省く）
  const me = meOf(state); if (!me || !me.masterAlive) return [];
  const act = actOf(key); if (!act) return [];
  const id = String(key).split(':')[1];
  const t = state.factions.find((f) => f.id === id) || foes[0] || null;
  const v = { Am: me.master.name, A: S(me), B: t ? S(t) : '' };
  const home = me.location === me.home;
  const strong = t && pw(t) >= pw(me) * 1.1;
  const hurt = me.alive && me.sMaxHp && me.sHp / me.sMaxHp < 0.5;
  let situ = null;
  if (t && isRival(state, me, t)) situ = 'rival';
  else if (home && act === 'fight') situ = 'homeFight';
  else if (home && act === 'flee') situ = 'homeFlee';
  else if (strong && act === 'fight') situ = 'strongFight';
  else if (strong && act === 'flee') situ = 'strongFlee';
  else if (hurt && act === 'fight') situ = 'hurtFight';
  const row = RESPONSE[me.master.personality] || RESPONSE.標準;
  const hold = (situ === 'strongFight' || situ === 'homeFight') ? holdOnText(state, me, situ) : null; // 人物のにじみ：手放せないもの（段階B）
  const tail = hold || (rest?.(`resp:${act}`) ? '' : fill(row[act], v));
  const line = `${situ ? fill(RESPONSE_SITU[situ], v) : ''}${tail}`;
  return line ? [line] : [];
}
export function respond(state, d, key, api) {
  if (!['encounter', 'meet3'].includes(d?.kind)) return;
  const me = meOf(state); if (!me) return;
  const foes = (d.foes || []).map((id) => state.factions.find((f) => f.id === id)).filter(Boolean);
  for (const t of responseLines(state, key, foes, (k) => saidLately(state, k))) api.log(state, 'narr', t, '語り部：応答', { factions: [me.id], sit: true });
}

/** ② 結びの「勝負を分けたもの」：勝った時だけ（文字列か null） */
export function causeLine(state, me, foe, before, logStart) {
  if (state.log.slice(logStart).some((e) => e.kind === 'recall')) return null; // 最高潮の回収と重ねない
  const b = before?.factions?.find((x) => x.id === me.id);
  const v = { A: S(me) };
  if (b && me.seals < b.seals) return CAUSE.seal;
  if (me._npOrderUsedAt === state.phaseIndex) return CAUSE.npOrder;
  if (me.location === me.home && ((me.fort || 0) > 0 || me.workshop)) return CAUSE.home;
  if (foe && state.intel[me.id]?.[foe.id]?.revealed) return CAUSE.name;
  if (foe && pw(foe) >= pw(me) * 1.1) return fill(CAUSE.upset, v);
  if (bondAtLeast(me, '信頼')) return CAUSE.bond;
  return null;
}

/** 1日の出来事を覚えておく（結び・協定・看破から） */
export function dayEvent(state, k, foe) { const d = state._day; if (d) (d.ev ||= []).push({ k, id: foe?.id }); }

/**
 * ③ 1日の終わり：シーンカード1枚（js/data/scenes/nightEnd.js・作者 OK 12-16）。
 *   今日いちばん大きかった出来事と性格から、つながった2〜4文を選ぶ。日数・残りの騎数は時間帯の見出しに出す
 */
export function nightEndFacts(state, ds) {
  const me = meOf(state); if (!me || !me.masterAlive || me.retired) return null;
  const d = state._day || {};
  const ev = [...(d.ev || [])];
  for (const o of state.factions) if (o !== me && state.intel[me.id]?.[o.id]?.revealed && !(d.rev0 || []).includes(o.id)) ev.push({ k: 'name', id: o.id });
  for (const [k, p] of Object.entries(state.pacts || {})) if (p.members?.includes(me.id) && !ds?.pacts?.[k] && p.since >= (state.turn - 1) * PPD) ev.push({ k: 'pact', id: p.members.find((x) => x !== me.id) });
  const ORDER = ['down', 'name', 'repelled', 'weFled', 'draw', 'pact'];
  const top = ORDER.map((k) => ev.find((e) => e.k === k)).find(Boolean);
  const other = top && state.factions.find((x) => x.id === top.id);
  const rest = state.factions.filter((f) => f.alive && !f.hidden).length;
  const ms = (state._milestone ||= {});
  const lastTwo = me.alive && rest === 2 && !ms.two; const lastThree = me.alive && rest === 3 && !ms.three;
  const rivalAlive = me.alive && visibleEnemies(state, me).some((o) => { const r = resolveRelation(me.servant, o.servant); return (r.type === '宿敵' && /因縁/.test(r.source)) || (me.vow?.type === 'rival' && me.vow.target?.id === o.id); });
  const lost = !me.alive && !!me.lostServant && me.loneSince >= (state.phaseIndex ?? 0) - (PPD - 1); // 今日、英霊を失った（作者 OK 12-22）
  const facts = { lost, alone: !me.alive, had: !!me.lostServant, seals: me.seals > 0, event: top && other ? top.k : 'none', personality: me.master.personality || '標準', lastTwo, lastThree, hurt: !!(me.alive && me.sMaxHp && me.sHp / me.sMaxHp < 0.5), rivalAlive, hasWish: !!me.master.wish };
  const vars = { who: me.master.name, servant: S(me), wish: wishSpoken(state, me) ? String(me.master.wish || '').replace(/[。．]$/, '') : 'まだ誰にも話していない、あの願い', enemy: other ? (top.k === 'name' ? other.servant.class : S(other)) : '', ally: other?.master?.name || '' };
  return { facts, vars };
}
/** 主人公が願いを言葉にしたか（作者 OK 12-17：願いの言葉は、英霊に話した時に初めて出す）。召喚の前の行は数えない */
export function wishSpoken(state, me) {
  if (state._wishSpoken) return true;
  const w = String(me?.master?.wish || '').replace(/[。．]$/, ''); if (!w) return false;
  const from = state._wishScan || 0; state._wishScan = state.log.length;
  for (let i = from; i < state.log.length; i++) {
    const e = state.log[i];
    if (e.kind !== 'prologue' && (!e.factions || e.factions.includes(me.id)) && String(e.text || '').includes(w)) { state._wishSpoken = true; return true; }
  }
  return false;
}
export function dayHook(state, ds, api) {
  const me = meOf(state); if (!me) return;
  const fv = nightEndFacts(state, ds); if (!fv) return;
  const card = pickScene(state, 'nightEnd', NIGHT_END.CARDS, fv.facts, fv.vars); if (!card) return;
  if (fv.facts.lastTwo) state._milestone.two = true;
  if (fv.facts.lastThree) state._milestone.three = true;
  api.log(state, 'narr', card.text, '語り部：引き', { factions: [me.id], sit: true, card: card.id });
  state._hooked = state.turn;
}

// =============================================================
// 段階4：物語の糸（前の出来事を呼び戻す・docs/NARRATOR_DRAFT.md 第8節・作者 OK 12-16。STYLE.md 第5-4節に沿って書き直したもの）
//   state._hist[相手の陣営id] = [{ k, at }]（主人公との出来事）
//   k：weFled（こちらが退いた）／fled（相手が退いた）／draw（決着がつかなかった）／betray（協定を破られた）／familiar（使い魔を落とされた）／pact（協定を結んだ）／talk（話し合った）
// =============================================================
export const THREAD = {
  enc: {
    weFled: '{when}、{Am}が背を向けた相手だ。あの時の背筋の冷たさを、身体がまだ覚えている。',
    fled: '{whenNi}退けた相手だ。傷は、まだ癒えきっていないはず。だが、手負いの獣ほど牙は鋭い。',
    draw: '{when}、刃を交えた相手だ。手の内は、互いに半分ずつ知れている。',
    betray: '{when}、協定を破った相手だ。差し出した手を、背中から斬られた。あの痛みは、まだ消えていない。',
    familiar: '{when}、{Am}の使い魔を落としたのは、この陣営だ。こちらが探っていることは、もう知られている。',
    pact: '{when}、手を組んだ相手だ。協定は、まだ生きている。',
    talk: '{when}、言葉を交わした相手だ。',
  },
  downChased: '{when}から追ってきた{B}を、ここで討った。張り詰めていた糸が、ようやく切れた。',
  downAfterFlee: '{whenNi}背を向けた{B}を、今度は討った。',
  fledAgain: '{B}にまた逃げられた。これで{n}度目だ。',
};
const ENC_ORDER = ['weFled', 'fled', 'draw', 'betray', 'familiar', 'pact', 'talk'];
const SAME_DAY = { 朝: '今朝', 昼: '昼間', 夕: '夕刻', 夜: '今夜' };
/** 「いつ」の言い方 */
export function whenOf(state, at) {
  const now = state.phaseIndex; const d0 = Math.floor(at / PPD); const d1 = Math.floor(now / PPD);
  if (at >= now) return '先ほど';
  if (d0 === d1) return SAME_DAY[SLOTS[at % PPD].key];
  if (d1 - d0 === 1) return SLOTS[at % PPD].key === '夜' ? '昨夜' : '昨日';
  return `${kan(d1 - d0)}日前`;
}
/** 「〜に」：「二日前に」「昨日」「今朝」（今朝に・昨日に とは言わない） */
const ni = (w) => (/前$/.test(w) ? `${w}に` : `${w}、`);
export function threadAdd(state, id, k) { ((state._hist ||= {})[id] ||= []).push({ k, at: state.phaseIndex, sv: state.factions.find((f) => f.id === id)?.servant.id }); }
/** 相手との出来事。戦いの記憶（sv つき）は、その時と同じ英霊の間だけ（契約し直した新しい英霊に、前の英霊との戦いを語らない） */
const histOf = (state, id) => { const now = state.factions.find((f) => f.id === id)?.servant.id; return ((state._hist || {})[id] || []).filter((x) => !x.sv || x.sv === now); };

/** ① 遭遇の入りに添える1行（選択の画面の文の後ろ） */
export function encounterRecall(state, d) {
  if (!['encounter', 'meet3'].includes(d?.kind)) return null;
  const me = meOf(state); if (!me?.masterAlive) return null;
  // 目の前の相手（画面の文に出る、主な相手）のことだけを思い出す。居合わせたほかの陣営のことは言わない
  const here = (d.foes || []).map((id) => state.factions.find((f) => f.id === id)).filter((f) => f?.alive);
  const main = here.find((f) => f.id === (d.main ?? d.target)) || here.sort((x, y) => (y.sc?.power?.value || 0) - (x.sc?.power?.value || 0))[0];
  const id = main?.id ?? d.target; if (!id) return null;
  for (const k of ENC_ORDER) {
    {
      const h = histOf(state, id).filter((x) => x.k === k && x.at < state.phaseIndex);
      if (!h.length) continue;
      if (k === 'pact' && !state.pacts?.[Object.keys(state.pacts || {}).find((key) => state.pacts[key].members?.includes(me.id) && state.pacts[key].members?.includes(id))]) continue; // 協定がもう切れている
      const w = whenOf(state, h[h.length - 1].at);
      return fill(THREAD.enc[k], { when: w, whenNi: ni(w), Am: me.master.name });
    }
  }
  return null;
}
/** ② 結びの1行目を置き換える（文字列か null）。kind は closing.js の結末の種類 */
export function closingRecall(state, me, foe, kind) {
  if (!foe) return null;
  const fights = histOf(state, foe.id).filter((x) => ['weFled', 'fled', 'draw'].includes(x.k) && x.at < state.phaseIndex);
  if (!fights.length) return null;
  const v = { B: S(foe) };
  if (kind === 'foeDown' || kind === 'meleeDown') {
    const wf = fights.filter((x) => x.k === 'weFled');
    if (wf.length) { const w = whenOf(state, wf[wf.length - 1].at); return fill(THREAD.downAfterFlee, { ...v, when: w, whenNi: ni(w) }); }
    return fill(THREAD.downChased, { ...v, when: whenOf(state, fights[0].at) });
  }
  if (kind === 'foeFled') {
    const n = fights.filter((x) => x.k === 'fled').length;
    if (n >= 1) return fill(THREAD.fledAgain, { ...v, n: kan(n + 1) });
  }
  return null;
}

// =============================================================
// 段階5：脱落の知らせを語り部が受け止める（docs/NARRATOR_DRAFT.md 第10節・作者 OK 12-16。STYLE.md 第5-4節「語りの中身の決まり」）
//   主人公が倒したのでない脱落の通達の直後に、［何が変わったか］＋［主人公の性格での受け止め］（＋残り三騎以下なら残りの数）
// =============================================================
export const NEWS = {
  ally: '手を組んでいた{B}が討たれた。この先は、{B}の力を当てにできない。',
  rival: '{A}の宿敵、{B}が、ほかの誰かに討たれた。決着をつける相手は、もういない。',
  weFled: '{whenNi}{Am}が背を向けた{B}が、討たれた。',
  weFledKiller: '{B}を討つだけの力を持つ者が、まだ残っている。',
  fought: '{whenNi}刃を交えた{B}が、討たれた。決着は、ほかの誰かがつけた。',
  where: '居場所を掴んでいた{B}が、先に討たれた。集めた手がかりは、もう使い道がない。',
  name: '正体を掴んでいた{B}が、先に討たれた。集めた手がかりは、もう使い道がない。',
  none: '顔も知らないまま、{B}が一騎、消えた。',
  feel: {
    好戦: { foe: '先を越された。{Am}の胸に残ったのは、それだけだった。', ally: '仇の名は、まだ分からない。{Am}は、拳を握りしめた。' },
    慎重: { foe: '誰が、どうやって。{Am}は、まずそれを知りたいと思った。', ally: '{Am}は、まず己の守りを思った。' },
    狡猾: { foe: '手を汚さずに、敵が一騎減った。悪くない。{Am}はそう計算した。', ally: '盟友を失った。だが、聖杯を分ける相手も一人減った。{Am}は、そう考えずにはいられなかった。' },
    研究者: { foe: '討ったのは誰か。どんな宝具を使ったのか。{Am}の頭は、もうそちらへ向いていた。', ally: '誰が、どうやって{B}を討ったのか。{Am}は、それを確かめずにはいられなかった。' },
    標準: { foe: '聖杯戦争は、{Am}の知らない所でも進んでいる。', ally: '手を組んだ相手の最期を、{Am}は見届けることもできなかった。' },
  },
  rest: '残る英霊は{n}騎。{Am}たちも、その一つだ。',
};
const allyOf = (state, me, f) => Object.values(state.pacts || {}).some((p) => p.members?.includes(me.id) && p.members?.includes(f.id) && p.until >= state.phaseIndex - 1);
/** 脱落の知らせへの語り（文字列の配列） */
export function newsLines(state, f) {
  const me = meOf(state);
  if (!me || f === me || !me.masterAlive || me.retired || f.killedBy === me.id) return [];
  const v = { B: S(f), A: S(me), Am: me.master.name };
  const h = histOf(state, f.id).filter((x) => x.at < state.phaseIndex);
  const last = (k) => { const xs = h.filter((x) => k.includes(x.k)); return xs.length ? xs[xs.length - 1] : null; };
  const ally = allyOf(state, me, f);
  const killer = state.factions.find((x) => x.id === f.killedBy && x.alive);
  let l1;
  if (ally) l1 = fill(NEWS.ally, v);
  else if (me.alive && isRival(state, me, f)) l1 = fill(NEWS.rival, v);
  else if (last(['weFled'])) { const w = whenOf(state, last(['weFled']).at); l1 = fill(NEWS.weFled, { ...v, whenNi: ni(w) }) + (killer ? NEWS.weFledKiller.replace(/\{B\}/g, v.B) : ''); }
  else if (last(['fled', 'draw'])) { const w = whenOf(state, last(['fled', 'draw']).at); l1 = fill(NEWS.fought, { ...v, whenNi: ni(w) }); }
  else if ((state.track?.[me.id]?.[f.id] ?? -99) >= state.phaseIndex - 1 || state.disclosed?.[me.id]?.[f.id]) l1 = fill(NEWS.where, v);
  else if (state.intel[me.id]?.[f.id]?.revealed) l1 = fill(NEWS.name, v);
  else l1 = fill(NEWS.none, v);
  const row = NEWS.feel[me.master.personality] || NEWS.feel.標準;
  const out = [l1, fill(ally ? row.ally : row.foe, v)];
  const rest = state.factions.filter((x) => x.alive && !x.hidden).length;
  if (rest <= 3 && me.alive) out.push(fill(NEWS.rest, { ...v, n: kan(rest) }));
  return out;
}
export function newsTalk(state, f, api) {
  const me = meOf(state);
  for (const t of newsLines(state, f)) api.log(state, 'narr', t, '語り部：知らせ', { factions: [me.id], sit: true });
}
