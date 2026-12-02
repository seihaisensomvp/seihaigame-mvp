// =============================================================
// solo.js — 英霊の勝手な単独行動
//   縛られるのを嫌う英霊（自由・奔放・孤高・傲慢…／混沌／願い「自由」／単独行動スキル）は、
//   絆が低い・方針が気に入らない・独自の狙い（因縁）がある・己に自信がある時に、ひとりで動こうとする。
//   ・礼儀のある英霊・絆のある英霊は「提案」してくる（断ると機嫌を損ねることも）。それ以外は勝手に出ていく。
//   ・主の身柄を預けられる相手（同盟者・同行者）がいない時は、よほどクセのある英霊でない限り控える。
//   ・単独行動中、主は拠点で無防備：敵が拠点に来れば襲われる。英霊が隣にいれば駆けつけ、間に合わなければ令呪で呼び戻す。
//   ・戻ってきたら「引き留めて話す」で絆を深める機会。
//   乱数は state.rng（再現できる）
// =============================================================
import { PPD } from '../data/rules.js';
import { registerChoice, queueDecision } from './choices.js';
import { pactOf, parseAlign, bondTier, frelGet } from './bond.js';
import { humanSurviveChance } from './calc.js';

const S = (f) => `{{S:${f.id}}}`;
const meOf = (s) => s.factions.find((f) => f.id === s.playerId);
export const SOLO = {
  freeTones: ['自由', '奔放', '孤高', '気まぐれ', '傲慢', '尊大', '軽薄', '反骨', '豪放', '狂化'],
  politeTones: ['丁寧', '誠実', '実直', '慇懃', '寡黙'],
  minScore: 0.35, perDay: 0.5,     // 1日あたりの確率＝(独立心−0.35)×0.5
  noGuardMul: 0.4, quirky: 0.8,    // 主を預けられる相手がいない時は控える（独立心0.8以上は構わず）
  slots: [2, 4],                   // 単独行動の長さ（時間帯）
  calmDays: 3,                     // 引き留めに成功すると、しばらく出ていかない
  attack: 0.5, wound: [8, 16],     // 主が拠点で襲われる確率・傷
  talk: {
    ask: {
      自由: '「マスター、少しひとりで歩かせてくれ。縛られるのは性に合わない」',
      気に入らない: '「……しばらく、別々に動かないか。今は顔を合わせていたくない」',
      方針: '「今のやり方には付き合えない。俺は俺のやり方で動く。――許してくれるか？」',
      狙い: '「片づけたい相手がいる。ひとりで行かせてくれ」',
      自信: '「私ひとりで十分だ。お前は拠点で待っていろ」',
      不信: '「悪いが、お前の判断には背中を預けられない。ひとりで動く」',
    },
    leave: '{A}は、主の返事を待たずに霊体化して出ていった。（{why}）',
    whyText: { 自由: '縛られるのは性に合わないらしい', 気に入らない: '主のことが気に入らないらしい', 方針: '今の方針が気に入らないらしい', 狙い: '何か独自の狙いがあるらしい', 自信: 'ひとりで十分だという自信があるらしい', 不信: '主を信用していないらしい' },
    advise: '{A}：「危機には令呪を使え。隣にいれば、呼ばずとも駆けつける」',
    refused: ['{A}：「……そうか。お前がそう言うなら、従おう」', '{A}は黙って顔を背けた。不満は隠そうともしない。'],
    back: '{A}が戻ってきた。ひとりで歩いた街の匂いを、まだ纏っている。',
    rush: '拠点に敵の気配――{A}が、隣のエリアから駆け戻った！',
    recall: '{Am}は令呪を掲げた。「来い――{A}！」 光とともに、英霊が拠点に現れる。',
    attacked: '拠点の{Am}が襲われた。英霊は、ここにいない。',
    guarded: '拠点に敵が近づいたが、主の傍らには{G}がいた。敵は手を出さずに去った。',
  },
};

/** 独立心（0〜1）と、その理由 */
export function independence(state, f) {
  const sv = f.servant; const reasons = [];
  let v = 0;
  const tones = sv.tone?.styleTags || [];
  if (tones.some((t) => SOLO.freeTones.includes(t))) { v += 0.25; reasons.push(['自由', 0.25]); }
  if (parseAlign(sv.alignment || '').law < 0) v += 0.1;
  if ((sv.wishTags || []).includes('自由')) { v += 0.15; reasons.push(['自由', 0.15]); }
  const solo = (sv.skills || []).find((k) => /単独行動/.test(k.name)); if (solo) v += (solo.value || 0) * 0.04;
  if (f.bond < 0) { v += 0.3; reasons.push(['不信', 0.3]); } else if (f.bond < 20) { v += 0.12; reasons.push(['気に入らない', 0.12]); } else if (f.bond >= 50) v -= 0.25;
  const like = f._dislikedPolicy === state.turn; if (like) { v += 0.12; reasons.push(['方針', 0.12]); }
  const fix = Object.entries(f.fix || {}).find(([id, r]) => (r.s || 0) >= 40 && state.factions.find((x) => x.id === id)?.alive);
  if (fix) { v += 0.15; reasons.push(['狙い', 0.15]); }
  const alive = state.factions.filter((x) => x.alive && !x.hidden);
  const avg = alive.reduce((a, x) => a + x.sc.power.value, 0) / Math.max(1, alive.length);
  if (f.sc.power.value >= avg * 1.1) { v += 0.1; reasons.push(['自信', 0.1]); }
  if ((f.soloCalm ?? -1) >= state.turn) v -= 0.4; // 引き留められたばかり
  reasons.sort((a, b) => b[1] - a[1]);
  return { score: Math.max(0, Math.min(1, Math.round(v * 100) / 100)), why: reasons[0]?.[0] || '自由', fixId: fix?.[0] || null };
}
/** 主の身柄を預けられる相手（同盟者・同行者） */
function guardOf(state, f) {
  if (f.companion && f.companion.injured <= 0) return f.companion.data.name;
  const ally = state.factions.find((o) => o !== f && o.alive && o.masterAlive && pactOf(state, f, o)?.type === '同盟');
  return ally ? `${ally.master.name}の陣営` : null;
}

function start(state, f, ind, api, asked) {
  f.split = { companion: null, self: true, why: ind.why, until: state.phaseIndex + state.rng.int(SOLO.slots[0], SOLO.slots[1]) };
  if (f.id === state.playerId) api.log(state, 'speech', SOLO.talk.advise.replace('{A}', S(f)), `英霊の単独行動（理由：${ind.why}／独立心${ind.score}）`, { factions: [f.id], important: true });
}

/** 毎朝：単独行動したがるか */
export function soloMorning(state, api) {
  for (const f of state.factions) {
    if (!f.alive || !f.masterAlive || f.split || f.hidden || f.retired) continue;
    const ind = independence(state, f);
    if (ind.score < SOLO.minScore) continue;
    let p = (ind.score - SOLO.minScore) * SOLO.perDay;
    const guard = guardOf(state, f);
    if (!guard && ind.score < SOLO.quirky) p *= SOLO.noGuardMul;
    if (!state.rng.chance(p)) continue;
    if (f.id !== state.playerId) { start(state, f, ind, api, false); continue; }
    const polite = (f.servant.tone?.styleTags || []).some((t) => SOLO.politeTones.includes(t)) || f.bond >= 20;
    if (polite) queueDecision(state, { kind: 'soloAsk', target: ind.why });
    else {
      api.log(state, 'climax', SOLO.talk.leave.replace('{A}', S(f)).replace('{why}', SOLO.talk.whyText[ind.why] || ind.why), `勝手な単独行動（独立心${ind.score}）`, { factions: [f.id], important: true });
      start(state, f, ind, api, false);
    }
  }
}

/** 時間帯の終わり：主が拠点で襲われる／英霊が駆けつける／単独行動の終わり */
export function soloSlotEnd(state, api) {
  const { rng } = state;
  for (const f of state.factions) {
    if (!f.split || !f.masterAlive) continue;
    const atHome = !f.escort; // 同盟者に同行していれば、主は拠点にいない
    // 拠点に敵が来た
    const foes = state.factions.filter((o) => o !== f && o.alive && !o.hidden && o.location === f.home && !pactOf(state, f, o));
    if (foes.length && f.alive && atHome) {
      const map = state.map; const near = !f.split.infil && (f.location === f.home || map.byId[f.home].neighbors.includes(f.location)); // 潜入中の英霊は駆けつけない（令呪なら呼び戻せる）
      const guard = f.split.companion === 'master' || guardOf(state, f);
      const fx = { factions: [f.id], important: f.id === state.playerId };
      if (near) { f.location = f.home; f.split = null; api.log(state, 'climax', SOLO.talk.rush.replace('{A}', S(f)), '単独行動中の英霊が駆けつけた（合流）', fx); continue; }
      if (guard) { api.log(state, 'narr', SOLO.talk.guarded.replace('{Am}', f.master.name).replace('{G}', guard === true ? '同行者' : guard), '主の身柄を預けていた', fx); }
      else if (rng.chance(SOLO.attack * (f.split.attackMul ?? 1))) { // 潜入中：英霊を連れていないマスターは目立たない
        const attacker = foes[0];
        if (f.seals > 0 && (f.id === state.playerId || rng.chance(0.7))) { // 令呪で呼び戻す
          f.seals--; f.location = f.home; f.split = null; api.sealMana?.(state, f);
          api.log(state, 'climax', SOLO.talk.recall.replace('{Am}', f.master.name).replace('{A}', S(f)), `令呪（転移）で呼び戻した（残り${f.seals}画）`, fx);
          continue;
        }
        const surv = humanSurviveChance(f.master, { guarded: false });
        if (rng.chance(surv)) { const w = rng.int(SOLO.wound[0], SOLO.wound[1]); f.mHp = Math.max(1, f.mHp - w); api.log(state, 'climax', SOLO.talk.attacked.replace('{Am}', f.master.name), `${attacker.master.name}の陣営に襲われた：生命−${w}（${f.mHp}/${f.mMaxHp}）`, fx); }
        else { f.mHp = 0; f.masterAlive = false; api.log(state, 'climax', `${SOLO.talk.attacked.replace('{Am}', f.master.name)}――そして、${f.master.name}は帰らぬ人となった。`, `マスター死亡（英霊の単独行動中）`, fx); api.becomeStray(state, f); continue; }
      }
    }
    // 単独行動の終わり
    if (f.split?.self && state.phaseIndex >= f.split.until) {
      f.split = null; f.location = f.alive ? f.location : f.home;
      if (f.id === state.playerId && f.alive) { api.log(state, 'narr', SOLO.talk.back.replace('{A}', S(f)), '単独行動の終わり', { factions: [f.id] }); queueDecision(state, { kind: 'soloReturn', target: 'back' }); }
    }
  }
}

// ---------- 選択：単独行動の提案／戻ってきた英霊 ----------
registerChoice('soloAsk', {
  build: (state, d, me) => {
    if (!me?.alive || !me.masterAlive || me.split) return null;
    const line = SOLO.talk.ask[d.target] || SOLO.talk.ask.自由;
    const guard = guardOf(state, me);
    return { title: '英霊が、ひとりで動きたいと言っている', text: `${me.servant.class}：${line}`, options: [
      { key: 'ok', label: '許す', desc: '数時間帯、英霊はひとりで動く。主は拠点で待つ（敵が来ると危ない。英霊が隣にいれば駆けつける）' },
      ...(guard ? [{ key: 'guard', label: `${guard}に身を預けて、行かせる`, desc: '主は守られる。英霊は信頼を感じる' }] : []),
      { key: 'no', label: '断る', desc: '英霊は機嫌を損ねるかもしれない' }] };
  },
  resolve: (state, d, key, api) => {
    const me = meOf(state); const ind = independence(state, me);
    if (key === 'ok' || key === 'guard') { api.bondChange(state, me, key === 'guard' ? 3 : 2, '単独行動を許された', api); start(state, me, ind, api, true); return; }
    const drop = -Math.max(1, Math.round(1 + ind.score * 5));
    api.log(state, 'speech', state.rng.pick(SOLO.talk.refused).replace('{A}', S(me)), '単独行動の申し出を断った', { factions: [me.id] });
    api.bondChange(state, me, drop, '単独行動の申し出を断られた', api);
  },
});
registerChoice('soloReturn', {
  build: (state, d, me) => {
    if (!me?.alive || !me.masterAlive) return null;
    const p = persuadeOdds(me);
    return { title: `${me.servant.class}が戻ってきた`, text: 'ひとりで動いていた英霊が、拠点に戻ってきた。どうする？', options: [
      { key: 'talk', label: '引き留めて、腹を割って話す', desc: `うまくいけば絆が深まり、しばらく出ていかなくなる（見込み${Math.round(p * 100)}%）` },
      { key: 'thank', label: '労う', desc: '絆が少し上がる' },
      { key: 'scold', label: '勝手な行動を叱る', desc: '絆は下がるが、しばらく大人しくなる（誇り高い英霊は特に嫌がる）' },
      { key: 'none', label: '何も言わない', desc: '' }] };
  },
  resolve: (state, d, key, api) => {
    const me = meOf(state); const v = { A: S(me) };
    if (key === 'talk') {
      if (state.rng.chance(persuadeOdds(me))) { api.bondChange(state, me, 6, '引き留めて腹を割って話した', api); me.soloCalm = state.turn + SOLO.calmDays; api.log(state, 'speech', `${v.A}：「……分かった。お前の傍にいよう。――しばらくは、な」`, `引き留めに成功（${SOLO.calmDays}日は単独行動しない）`, { factions: [me.id], important: true }); }
      else { api.bondChange(state, me, -2, '話がかみ合わなかった', api); api.log(state, 'speech', `${v.A}：「説教なら、聞き飽きた」`, '引き留めに失敗', { factions: [me.id] }); }
    }
    if (key === 'thank') api.bondChange(state, me, 2, '戻ったことを労われた', api);
    if (key === 'scold') { const proud = (me.servant.tone?.styleTags || []).some((t) => ['傲慢', '尊大', '誇り'].includes(t)); api.bondChange(state, me, proud ? -5 : -3, '勝手な行動を叱られた', api); me.soloCalm = state.turn + 1; }
  },
});
function persuadeOdds(f) {
  const charm = ((f.master.sheet?.params?.魅 ?? 3) - 3) * 0.05;
  return Math.max(0.15, Math.min(0.9, 0.4 + f.bond / 150 + charm + (bondTier(f.bond) === '信頼' ? 0.1 : 0)));
}
