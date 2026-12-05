// =============================================================
// showman.js — 裁定の流儀「興行」（バーナム。DESIGN.md 119節）
//   ・派手な戦い（神秘の漏洩・街への被害・協定破りのどんでん返し）は違反ではなく「良い演目」：ルーラーの話題度が上がる
//   ・「退屈」が違反：2日以上戦っていない陣営に、毎日 退屈+1
//   ・退屈な陣営への裁定＝「興行への招待」：その陣営と強い陣営を対戦カードとして、大テントの場所に呼ぶ。
//     受けて戦えば、勝った方に令呪+1。断れば「退屈な陣営」として白い目で見られる
//   ・監督役の警告は、興行として上書きされる（監督役の胃痛）
//   ・NPCのバーナムは、ときどき自分でショーを開く
//   数値は SHOW、文章は TXS（このファイルの下。2026-12-02 下書き・作者の確認待ち）。
// =============================================================
import { PPD, LIVE } from '../data/rules.js';
import { RULER_HOOKS, rulerFaction, rulerActive, styleOf, violOf, authority, RULER, giveSeals } from './ruler.js';
import { liveOf, doLive, canLive, showsToday } from './live.js';
import { registerChoice, queueDecision } from './choices.js';
import { frelAdd } from './bond.js';

export const SHOW = { praiseBuzz: 3, boredDays: 2, boredFrom: 2, accept: 0.7, reward: 1, winBuzz: 10, refuseFrel: -3, refuseBuzz: 2, ulcer: 0.3, npcShow: 0.35, npcSpare: 20 };
const S = (f) => `{{S:${f.id}}}`;
const isShow = (state) => rulerActive(state) && styleOf(rulerFaction(state)) === '興行';
const fx = (...fs) => ({ factions: fs.filter(Boolean).map((f) => f.id) });
/** 興行の告知・成立・決着は町じゅうの見世物：主人公にも見せる（2026-12-05 作者の指摘「成立したか分かりづらい」） */
const pub = (state, ...fs) => ({ factions: [...new Set([...fs.filter(Boolean).map((f) => f.id), state.playerId])] });

// 派手な戦いは「良い演目」
RULER_HOOKS.violation = (state, f, kind, api) => {
  if (!isShow(state) || !['漏洩', '被害', '協定破り'].includes(kind)) return undefined;
  const R = rulerFaction(state); const lv = liveOf(R);
  lv.buzz = Math.min(LIVE.buzzMax, lv.buzz + SHOW.praiseBuzz);
  const st = state.ruler;
  if (st.praisedDay !== state.turn) { st.praisedDay = state.turn; api?.log(state, 'narr', TXS.praise.replace('{R}', S(R)).replace('{T}', S(f)), `流儀「興行」：${kind}は違反ではなく「良い演目」（${R.master.name}の陣営の話題度+${SHOW.praiseBuzz}）`, fx(R, f)); }
  if (kind === '漏洩' && state.overseer && !state.overseer.dead && state.rng.chance(SHOW.ulcer)) api?.log(state, 'overseer', TXS.ulcer.replace('{O}', state.overseer.name), '監督役の胃痛（裁定者が神秘の漏洩を「興行」として上書きした）', {});
  return false;
};

// 毎時間帯：退屈の記録・興行の決着・NPCのショー
RULER_HOOKS.phase = (state, R, api) => {
  if (styleOf(R) !== '興行') return;
  const st = state.ruler;
  if (st.show) settleShow(state, R, api);
  if (state.phaseIndex % PPD !== 0 || state.turn < SHOW.boredFrom) return;
  for (const f of state.factions) {
    if (f === R || !f.alive || f.hidden || !f.masterAlive) continue;
    if (state.phaseIndex - (f.lastBattleAt ?? -99) > SHOW.boredDays * PPD) violOf(state, f.id).退屈++;
  }
  if (R.id !== state.playerId && canLive(R) && R.mana >= LIVE.theater.mana + SHOW.npcSpare && state.rng.chance(SHOW.npcShow)) {
    const tags = state.map.byId[R.location]?.tags || [];
    if (!LIVE.theater.notPlaces.some((t) => tags.includes(t)) && liveOf(R).theaterDay !== state.turn && showsToday(state, R) < LIVE.perDay) doLive(state, R, 'theater', api);
  }
};
// 裁定の選択肢：退屈な陣営には「興行への招待」
RULER_HOOKS.options = (state, R, t, o) => {
  if (styleOf(R) !== '興行' || !(violOf(state, t.id).退屈 > 0) || state.ruler.show) return o;
  return [{ key: '招待', label: '興行に招待する', desc: `退屈な陣営を「対戦カード」に。大テントの舞台で、強い陣営と戦わせる。勝った方に令呪+${SHOW.reward}（断れば、退屈な陣営として白い目で見られる）` }, ...o];
};
RULER_HOOKS.npcJudge = (state, R, t) => {
  if (styleOf(R) !== '興行' || state.ruler.show) return null;
  const v = violOf(state, t.id);
  return v.退屈 > 0 && v.退屈 * 2 >= v.魂喰い * 2 + v.不正 * 2 + v.退屈 ? '招待' : null;
};
RULER_HOOKS.apply = (state, R, t, key, api) => {
  if (key !== '招待') return false;
  authority(state, RULER.fair, '興行への招待（流儀「興行」では公平な裁定）', api);
  invite(state, R, t, api);
  return true;
};

/** 興行への招待：対戦カードを組む */
function invite(state, R, t, api) {
  const cands = state.factions.filter((f) => f !== R && f !== t && f.alive && !f.hidden && f.masterAlive);
  const opp = cands.sort((x, y) => y.sc.power.value - x.sc.power.value)[0];
  violOf(state, t.id).退屈 = 0;
  if (!opp) return;
  const tags = state.map.byId[R.location]?.tags || [];
  const area = !LIVE.theater.notPlaces.some((x) => tags.includes(x)) ? state.map.byId[R.location] : state.rng.pick(state.map.areas.filter((a) => !LIVE.theater.notPlaces.some((x) => a.tags.includes(x))));
  state.ruler.show = { a: t.id, b: opp.id, area: area.id, at: state.phaseIndex, until: state.phaseIndex + PPD, came: {} };
  api.log(state, 'climax', TXS.invite.replace('{R}', S(R)).replace('{A}', S(t)).replace('{B}', S(opp)).replace('{loc}', area.name), `裁定（興行）：対戦カード ${t.master.name}×${opp.master.name}／場所 ${area.name}／勝った方に令呪+${SHOW.reward}（両方が受ければ成立）`, { ...pub(state, R, t, opp), important: true });
  for (const f of [t, opp]) {
    if (f.id === state.playerId) queueDecision(state, { kind: 'showInvite', target: f.id });
    else if (state.rng.chance(SHOW.accept)) come(state, f, api); else refuse(state, f, api);
  }
}
function come(state, f, api) {
  const sh = state.ruler.show; if (!sh) return;
  f.location = sh.area; sh.came[f.id] = true;
  api.log(state, 'narr', TXS.come.replace('{A}', S(f)).replace('{loc}', state.map.byId[sh.area].name), '興行への招待を受けた（会場へ移動）', pub(state, rulerFaction(state), f));
  cardDecided(state, api);
}
function refuse(state, f, api) {
  const R = rulerFaction(state); const sh = state.ruler.show;
  if (sh) sh.came[f.id] = false;
  for (const o of state.factions) if (o.alive && o !== f && o !== R) frelAdd(state, o, f, SHOW.refuseFrel);
  const lv = liveOf(R); lv.buzz = Math.min(LIVE.buzzMax, lv.buzz + SHOW.refuseBuzz);
  api.log(state, 'narr', TXS.refuse.replace('{R}', S(R)).replace('{A}', S(f)), `興行への招待を断った：ほかの陣営からの友好度${SHOW.refuseFrel}`, pub(state, R, f));
  cardDecided(state, api);
}
/** 両方の返事がそろったら、対戦カードの成立・不成立をはっきり告げる。不成立なら興行はそこで終わり */
function cardDecided(state, api) {
  const sh = state.ruler?.show; if (!sh || sh.decided) return;
  const ids = [sh.a, sh.b]; if (ids.some((id) => !(id in sh.came))) return;
  sh.decided = true;
  const R = rulerFaction(state); const [A, B] = ids.map((id) => state.factions.find((f) => f.id === id)); const loc = state.map.byId[sh.area].name;
  if (ids.every((id) => sh.came[id])) {
    api.log(state, 'climax', TXS.cardOk.replace('{A}', S(A)).replace('{B}', S(B)).replace('{loc}', loc), `興行：対戦カード成立（両陣営が会場の${loc}へ。決着がつけば、勝った方に令呪+${SHOW.reward}）`, { ...pub(state, R, A, B), important: true });
    return;
  }
  const no = [A, B].filter((f) => !sh.came[f.id]);
  api.log(state, 'narr', TXS.cardNg.replace('{X}', no.map((f) => S(f)).join('と')), `興行：対戦カード不成立（${no.map((f) => f.master.name).join('・')}の陣営が断った）→ 興行は中止`, pub(state, R, A, B));
  state.ruler.show = null;
}
/** 興行の決着 */
function settleShow(state, R, api) {
  const sh = state.ruler.show;
  const A = state.factions.find((f) => f.id === sh.a); const B = state.factions.find((f) => f.id === sh.b);
  let win = null;
  if (A && B) {
    if (!A.alive && A.killedBy === B.id) win = B;
    else if (!B.alive && B.killedBy === A.id) win = A;
    else if (A.alive && B.alive && sh.fought) win = A.sHp / A.sMaxHp >= B.sHp / B.sMaxHp ? A : B; // 刃を交えた（どちらかが退いても）：霊基の残りで勝者を決める
  }
  if (win) {
    if (win.masterAlive) giveSeals(state, win, SHOW.reward);
    const lv = liveOf(R); lv.buzz = Math.min(LIVE.buzzMax, lv.buzz + SHOW.winBuzz);
    api.log(state, 'climax', TXS.win.replace('{R}', S(R)).replace('{W}', S(win)), `興行の勝者：${win.master.name}の陣営に令呪+${SHOW.reward}／${R.master.name}の陣営の話題度+${SHOW.winBuzz}`, { ...pub(state, R, win, A, B), important: true });
    state.ruler.show = null; return;
  }
  if (state.phaseIndex > sh.until || !A?.alive || !B?.alive) {
    api.log(state, 'narr', TXS.close.replace('{R}', S(R)), '興行の幕（決着つかず）', pub(state, R, A, B));
    state.ruler.show = null;
  }
}
registerChoice('showInvite', {
  build: (state, d) => {
    const sh = state.ruler?.show; const R = rulerFaction(state); const me = state.factions.find((f) => f.id === d.target);
    if (!sh || !R || !me?.alive) return null;
    const opp = state.factions.find((f) => f.id === (sh.a === me.id ? sh.b : sh.a));
    return { title: TXS.inviteTitle, text: TXS.inviteAsk.replace('{R}', S(R)).replace('{B}', S(opp)).replace('{loc}', state.map.byId[sh.area].name),
      options: [{ key: '受ける', label: '招待を受ける', desc: `会場（${state.map.byId[sh.area].name}）へ向かう。勝てば令呪+${SHOW.reward}` }, { key: '断る', label: '断る', desc: `行かない。ほかの陣営からの友好度${SHOW.refuseFrel}` }] };
  },
  resolve: (state, d, key, api) => { const me = state.factions.find((f) => f.id === d.target); if (key === '受ける') come(state, me, api); else refuse(state, me, api); },
});

// ---------- 文章（2026-12-02 下書き・作者の確認待ち） ----------
export const TXS = {
  praise: '{R}が手を叩いた。「素晴らしい！ 今のは実に良い演目だった！」――{T}の戦いぶりは、どうやら裁定者のお気に召したらしい。',
  ulcer: '教会で、監督役{O}は胃のあたりを押さえた。……神秘の漏洩を「興行」と言い張る裁定者など、聞いたことがない。',
  invite: '{loc}に、蒸気が立ちこめた。汽笛とともに現れた列車から、亡霊の従業員たちが怒涛のように荷物を降ろしていく。大テントが建ち、看板が掲げられた。――「本日の対戦カード：{A} 対 {B}」。{R}が高らかに告げる。「皆さま、退屈な夜はもうおしまいです！」',
  inviteTitle: '興行への招待',
  inviteAsk: '{R}から、招待状が届いた。今宵、{loc}の大テントで、{B}との「対戦カード」が組まれている。行くか？',
  come: '{A}の陣営は、{loc}の大テントへ向かった。迎えの列車の汽笛が、夜に長く響いた。',
  refuse: '{A}の陣営は、招待に応じなかった。{R}は肩をすくめた。「やれやれ、もったいない！ 観客はがっかりですよ」',
  win: '大テントが歓声に揺れた。{R}がシルクハットを掲げる。「勝者、{W}！ 皆さま、盛大な拍手を！」――賞品の令呪が、勝者の手に刻まれた。',
  cardOk: '――対戦カード成立。{A} 対 {B}。今宵、{loc}の大テントで幕が上がる。',
  cardNg: '――対戦カードは不成立に終わった。{X}の陣営が招待を断ったのだ。大テントの灯りが、ひとつ、またひとつと消えていく。',
  close: '大テントの幕が下りた。今宵の対戦カードは、決着を見ないまま終わった。{R}は少し残念そうだった。',
};
